/* ---------- Groups: your list of groups, joining and creating, the switcher, and the Group tab ---------- */
import { LIMITS, SET1E } from './config.js';
import { $, el, clone, errText, makeCode, showCode, cleanCode, newGroupId } from './util.js';
import { state, isAdmin, archived } from './state.js';
import { openCreate, openEdit } from './setup.js';
import { db, getDoc, getDocs, setDoc, updateDoc, deleteField, writeBatch, onSnapshot,
  groupRef, settingsRef, requestsCol, requestRef, joinRef, joinCodeRef, userRef, oldMembersCol,
  itemsCol, suggestionsCol, joinsCol } from './firebase.js';

/* app.js passes in what to do when a group should open, or when there is none to show */
let hooks = { open: () => {}, welcome: () => {}, hidden: () => {} };
export function initGroups(h) { hooks = h; }

/* ---------- Your own record: users/{uid} ---------- */
const cleanList = (a) => (Array.isArray(a) ? a : [])
  .filter((g) => g && typeof g.id === 'string' && g.id)
  .map((g) => (g.archived ? { id: g.id, name: String(g.name || 'Group').slice(0, LIMITS.groupName), archived: true }
    : { id: g.id, name: String(g.name || 'Group').slice(0, LIMITS.groupName) }));
function cleanUser(u) {
  return {
    name: String(u.name || state.myName).slice(0, LIMITS.displayName),
    groups: cleanList(u.groups),
    pending: cleanList(u.pending),
    last: String(u.last || ''),
    created: Math.max(0, Math.round(+u.created || 0)),
    checkedMain: !!u.checkedMain
  };
}
export async function loadUser() {
  const snap = await getDoc(userRef(state.me));
  if (snap.exists()) { state.user = cleanUser(clone(snap.data())); return; }
  state.user = cleanUser({ name: state.myName });
  await setDoc(userRef(state.me), state.user);
}
async function saveUser(patch) {
  Object.assign(state.user, patch);
  await updateDoc(userRef(state.me), patch);
}
export const saveLast = (gid) => { if (state.user && state.user.last !== gid) saveUser({ last: gid }).catch(() => {}); };
/* Keep the name shown in your list in step with the group's real name */
export function syncName(gid, name, isArchived) {
  const g = state.user && state.user.groups.find((x) => x.id === gid);
  if (g && name && (g.name !== name || !!g.archived !== !!isArchived)) {
    const entry = isArchived ? { id: gid, name: String(name), archived: true } : { id: gid, name: String(name) };
    saveUser({ groups: state.user.groups.map((x) => (x.id === gid ? entry : x)) }).catch(() => {});
  }
}
export async function dropGroup(gid) {
  await saveUser({ groups: state.user.groups.filter((g) => g.id !== gid), last: state.user.last === gid ? '' : state.user.last });
}
export function pickGroup() {
  const g = state.user.groups;
  if (!g.length) return null;
  if (g.some((x) => x.id === state.user.last)) return state.user.last;
  const live = g.find((x) => !x.archived);
  return (live || g[0]).id;
}

/* ---------- Set 1E, from before groups ----------
   The Set 1E calendar already lives at groups/main. Anyone already in it gets it added to their list.
   Until it has been moved over, the first address on its old list (Michael) is offered the move. */
export async function checkMain() {
  if (state.user.checkedMain || state.user.groups.some((g) => g.id === 'main')) return null;
  let snap;
  try { snap = await getDoc(groupRef('main')); }
  catch (e) { if (e.code === 'permission-denied') await saveUser({ checkedMain: true }).catch(() => {}); return null; }
  if (!snap.exists()) { await saveUser({ checkedMain: true }).catch(() => {}); return null; }
  const d = snap.data();
  if (d.members) {
    const patch = { checkedMain: true };
    if (d.members[state.me]) patch.groups = [...state.user.groups, { id: 'main', name: String(d.name || SET1E.name) }];
    await saveUser(patch).catch(() => {});
    return null;
  }
  const first = Array.isArray(d.memberEmails) ? String(d.memberEmails[0] || '').toLowerCase() : '';
  return first && first === state.email.toLowerCase() ? 'mover' : 'waiting';
}
export async function moveSet1E() {
  const snap = await getDocs(oldMembersCol());
  const t = Date.now(), members = {};
  snap.docs.forEach((d) => {
    members[d.id] = { name: String((d.data() || {}).name || 'Someone').slice(0, LIMITS.displayName), role: 'member', joined: t };
  });
  members[state.me] = { name: state.myName, role: 'owner', joined: t };
  const code = makeCode();
  const b = writeBatch(db);
  b.update(groupRef('main'), {
    name: SET1E.name, owner: state.me, private: false, archived: false, created: t,
    scheduleNote: SET1E.scheduleNote, classes: clone(SET1E.classes), members, touched: state.me
  });
  b.set(settingsRef('main'), { joinCode: code, approval: true });
  b.set(joinCodeRef(code), { gid: 'main', name: SET1E.name, approval: true });
  const groups = [...state.user.groups, { id: 'main', name: SET1E.name }];
  b.update(userRef(state.me), { groups, last: 'main', checkedMain: true });
  await b.commit();
  Object.assign(state.user, { groups, last: 'main', checkedMain: true });
  return Object.keys(members).length;
}

/* ---------- Requests you've sent ---------- */
export async function checkPending() {
  const joined = [], declined = [], still = [];
  for (const p of state.user.pending) {
    try {
      const s = await getDoc(groupRef(p.id));
      const d = s.exists() ? s.data() : null;
      if (d && d.members && d.members[state.me]) { joined.push({ id: p.id, name: String(d.name || p.name) }); continue; }
    } catch (e) { /* not in yet: you can't read the group */ }
    try {
      const r = await getDoc(requestRef(p.id, state.me));
      if (r.exists()) still.push(p); else declined.push(p);
    } catch (e) { still.push(p); }
  }
  if (joined.length || declined.length) {
    await saveUser({ pending: still, groups: [...state.user.groups, ...joined.filter((j) => !state.user.groups.some((g) => g.id === j.id))] }).catch(() => {});
  }
  return { joined, declined };
}

/* ---------- Creating (called by the setup steps in setup.js) ---------- */
export async function createGroup({ name, isPrivate, classes, scheduleNote, approval, term, breaks }) {
  name = name.trim().slice(0, LIMITS.groupName);
  if (!name) throw new Error('Give it a name.');
  if (state.user.created >= LIMITS.groupsCreated) throw new Error('You’ve already made ' + LIMITS.groupsCreated + ' groups and calendars, the most anyone can.');
  for (let tries = 0; ; tries++) {
    const gid = newGroupId(), code = isPrivate ? '' : makeCode(), t = Date.now();
    const b = writeBatch(db);
    b.set(groupRef(gid), {
      name, owner: state.me, private: !!isPrivate, archived: false, created: t, scheduleNote, classes,
      term: term || { start: '', end: '' }, breaks: breaks || [],
      members: { [state.me]: { name: state.myName, role: 'owner', joined: t } }, touched: state.me
    });
    b.set(settingsRef(gid), { joinCode: code, approval: !!approval });
    if (code) b.set(joinCodeRef(code), { gid, name, approval: !!approval });
    const groups = [...state.user.groups, { id: gid, name }], created = state.user.created + 1;
    b.update(userRef(state.me), { groups, created, last: gid });
    try {
      await b.commit();
      Object.assign(state.user, { groups, created, last: gid });
      return gid;
    } catch (e) {
      // Two groups can't share a code; on the rare clash, try another
      if (!code || tries >= 2) throw e;
    }
  }
}

/* ---------- Joining ---------- */
async function joinByCode(raw) {
  const code = cleanCode(raw);
  if (code.length !== 6) return { msg: 'A join code has 6 letters and numbers, like K7Q-4MD.' };
  const s = await getDoc(joinCodeRef(code));
  if (!s.exists()) return { msg: 'No group has that code. Check it with whoever gave it to you.' };
  const d = s.data(), gid = String(d.gid), name = String(d.name || 'the group');
  if (state.user.groups.some((g) => g.id === gid)) return { open: gid };
  if (state.user.pending.some((g) => g.id === gid)) return { msg: 'You’ve already asked to join ' + name + '. An admin needs to accept you.' };
  const t = Date.now();
  if (d.approval) {
    const b = writeBatch(db);
    b.set(requestRef(gid, state.me), { name: state.myName, email: state.email, code, at: t });
    const pending = [...state.user.pending, { id: gid, name }];
    b.update(userRef(state.me), { pending });
    await b.commit();
    state.user.pending = pending;
    return { msg: 'Request sent to ' + name + '. You’ll get in once an admin accepts it.', sent: true };
  }
  const b = writeBatch(db);
  b.set(joinRef(gid, state.me), { code, at: t });
  b.update(groupRef(gid), { ['members.' + state.me]: { name: state.myName, role: 'member', joined: t }, touched: state.me });
  const groups = [...state.user.groups, { id: gid, name }];
  b.update(userRef(state.me), { groups, last: gid });
  try { await b.commit(); }
  catch (e) {
    if (e.code === 'permission-denied') return { msg: 'Couldn’t join ' + name + '. The group may be full, or its code just changed.' };
    throw e;
  }
  Object.assign(state.user, { groups, last: gid });
  return { open: gid };
}

/* ---------- Welcome screen: join, create, or make a private calendar ---------- */
function fillFromLists() {
  ['createFrom', 'privFrom'].forEach((id) => {
    const sel = $(id), keep = sel.value;
    sel.textContent = '';
    sel.appendChild(new Option('Add manually', ''));
    state.user.groups.forEach((g) => sel.appendChild(new Option('Same classes as ' + g.name, g.id)));
    if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  });
  const left = LIMITS.groupsCreated - state.user.created;
  $('createdNote').textContent = left > 0
    ? 'You can make ' + left + ' more group' + (left === 1 ? '' : 's') + ' or private calendar' + (left === 1 ? '' : 's') + '.'
    : 'You’ve made ' + LIMITS.groupsCreated + ' groups and calendars, the most anyone can. You can still join others.';
  $('createBtn').disabled = left <= 0;
  $('privBtn').disabled = left <= 0;
  const pend = state.user.pending;
  $('pendingBox').hidden = !pend.length;
  $('pendingList').textContent = '';
  pend.forEach((p) => $('pendingList').appendChild(el('li', null, p.name)));
}
export function showWelcome(msg) {
  fillFromLists();
  $('welcomeMsg').textContent = msg || (state.user.groups.length
    ? 'Join another group, or start a new one.'
    : 'Join your class’s group with the code someone gave you, or start your own.');
  $('welcomeBack').hidden = !state.user.groups.length;
  $('groupView').hidden = true;
  $('welcome').hidden = false;
  renderSwitcher();
}
function formStatus(id, msg, bad) { $(id).textContent = msg || ''; $(id).classList.toggle('bad', !!bad); }
async function busy(btn, fn) {
  btn.disabled = true;
  try { await fn(); } finally { btn.disabled = false; fillFromLists(); }
}
$('joinForm').addEventListener('submit', (e) => {
  e.preventDefault();
  busy($('joinBtn'), async () => {
    formStatus('joinStatus', 'Checking the code…');
    try {
      const r = await joinByCode($('joinCode').value);
      if (r.open) { $('joinCode').value = ''; formStatus('joinStatus', ''); hooks.open(r.open); return; }
      formStatus('joinStatus', r.msg, !r.sent);
      if (r.sent) $('joinCode').value = '';
    } catch (err) { formStatus('joinStatus', 'Couldn’t join (' + errText(err) + ').', true); }
  });
});
$('joinCode').addEventListener('input', function () {
  const c = cleanCode(this.value);
  const shown = c.length > 3 ? c.slice(0, 3) + '-' + c.slice(3) : c;
  if (this.value !== shown) this.value = shown;
});
/* Create and Make calendar open the setup steps, starting from the name and classes picked here */
function createHandler(formId, nameId, fromId, btnId, statusId, isPrivate) {
  $(formId).addEventListener('submit', (e) => {
    e.preventDefault();
    busy($(btnId), async () => {
      formStatus(statusId, '');
      try {
        await openCreate({ name: $(nameId).value.trim(), isPrivate, fromGid: $(fromId).value });
        $(nameId).value = isPrivate ? 'My calendar' : '';
      } catch (err) { formStatus(statusId, 'Couldn’t start (' + errText(err) + ').', true); }
    });
  });
}
createHandler('createForm', 'createName', 'createFrom', 'createBtn', 'createStatus', false);
createHandler('privForm', 'privName', 'privFrom', 'privBtn', 'privStatus', true);
$('welcomeBack').addEventListener('click', () => { const g = pickGroup(); if (g) hooks.open(g); });

/* ---------- Group switcher at the top ---------- */
export function renderSwitcher() {
  const g = state.group;
  $('groupName').textContent = !$('setup').hidden ? 'Setting up' : !$('welcome').hidden ? 'Join or create' : (g ? String(g.name || 'Group') : 'Loading…');
  const menu = $('groupMenu');
  menu.textContent = '';
  const list = state.user ? state.user.groups : [];
  const item = (x) => {
    const b = el('button', 'mi' + (x.id === state.gid && $('welcome').hidden ? ' on' : '') + (x.archived ? ' arch' : ''), x.name);
    b.type = 'button'; b.setAttribute('role', 'menuitem'); b.dataset.gid = x.id;
    menu.appendChild(b);
  };
  list.filter((x) => !x.archived).forEach(item);
  if (list.some((x) => x.archived)) { menu.appendChild(el('div', 'mhead', 'Archived')); list.filter((x) => x.archived).forEach(item); }
  (state.user ? state.user.pending : []).forEach((x) => {
    const p = el('div', 'mi wait', x.name);
    p.appendChild(el('small', null, 'waiting for approval'));
    menu.appendChild(p);
  });
  const j = el('button', 'mi act', 'Join or create a group');
  j.type = 'button'; j.setAttribute('role', 'menuitem'); j.dataset.act = 'welcome';
  menu.appendChild(j);
}
function closeMenu() { $('groupMenu').hidden = true; $('groupBtn').setAttribute('aria-expanded', 'false'); }
$('groupBtn').addEventListener('click', () => {
  const open = $('groupMenu').hidden;
  renderSwitcher();
  $('groupMenu').hidden = !open;
  $('groupBtn').setAttribute('aria-expanded', String(open));
  if (open) { const f = $('groupMenu').querySelector('button'); if (f) f.focus(); }
});
$('groupMenu').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  closeMenu();
  if (b.dataset.act === 'welcome') hooks.welcome();
  else if (b.dataset.gid) hooks.open(b.dataset.gid);
});
document.addEventListener('click', (e) => { if (!e.target.closest('.gsw')) closeMenu(); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('groupMenu').hidden) { closeMenu(); $('groupBtn').focus(); } });

/* ---------- Admin data: the join code and join requests (admins and the owner only) ---------- */
let settings = null, requests = [], adminFor = null, adminUnsubs = [];
export function watchAdmin() {
  const want = isAdmin() ? state.gid : null;
  if (want === adminFor) return;
  stopAdmin();
  adminFor = want;
  if (!want) return;
  adminUnsubs.push(onSnapshot(settingsRef(want), (s) => {
    if (adminFor !== want) return;
    settings = s.exists() ? s.data() : { joinCode: '', approval: false };
    renderGroupTab();
  }, () => {}));
  adminUnsubs.push(onSnapshot(requestsCol(want), (snap) => {
    if (adminFor !== want) return;
    requests = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (+a.at || 0) - (+b.at || 0));
    renderGroupTab();
  }, () => {}));
}
export const currentJoinCode = () => (settings ? String(settings.joinCode || '') : '');
export function stopAdmin() {
  adminUnsubs.forEach((u) => u());
  adminUnsubs = []; adminFor = null; settings = null; requests = [];
  msg = ''; armed = null;
}

/* ---------- Group tab ---------- */
const ROLE_WORD = { owner: 'Owner', admin: 'Admin', member: 'Member' };
function panel(title) { const p = el('section', 'panel gpanel'); p.appendChild(el('h2', null, title)); return p; }
function button(text, act, extra, cls) {
  const b = el('button', cls || 'mini', text);
  b.type = 'button'; b.dataset.act = act;
  if (extra) Object.assign(b.dataset, extra);
  return b;
}
let msg = '';
function say(t) { msg = t || ''; const m = $('groupMsg'); if (m) m.textContent = msg; }

export function renderGroupTab() {
  const box = $('groupPanel');
  if (!box || !state.group) return;
  const g = state.group, me = state.me, mine = state.role;
  box.textContent = '';
  // Two columns on wide screens; on phones the panels stack in the order they're numbered
  const left = el('div', 'gcol'), right = el('div', 'gcol');
  box.appendChild(left); box.appendChild(right);
  let order = 0;
  const put = (col, p) => { p.style.order = String(order++); col.appendChild(p); };

  // About
  const about = panel(String(g.name || 'Group'));
  const n = state.members.length;
  about.appendChild(el('p', 'gline', g.private
    ? 'Your private calendar. Only you can see it.'
    : 'You’re ' + (mine === 'owner' ? 'the owner' : mine === 'admin' ? 'an admin' : 'a member') + '. ' + n + ' of ' + LIMITS.members + ' members.'));
  if (g.archived) about.appendChild(el('p', 'gnote', 'Archived ' + new Date(+g.archivedAt || Date.now()).toLocaleDateString('en-CA', { month: 'long', day: 'numeric', year: 'numeric' }) + '. Nothing can be added or changed.'));
  if (mine !== 'owner') about.appendChild(button('Leave group', 'leave', null, 'mini danger'));
  else if (!g.private) about.appendChild(el('p', 'gnote', 'To leave, first make someone else the owner.'));
  put(left, about);

  // Join code
  if (isAdmin() && !g.archived) {
    const jc = panel(g.private ? 'Share this calendar' : 'Join code');
    const code = settings ? String(settings.joinCode || '') : null;
    if (settings === null) jc.appendChild(el('p', 'gline', 'Loading…'));
    else if (g.private) {
      jc.appendChild(el('p', 'gline', 'Turn on a join code and it becomes a group: anyone with the code can join, and you choose whether you approve them first.'));
      jc.appendChild(button('Turn on a join code', 'share', null, 'btn primary'));
    } else if (!code) {
      jc.appendChild(el('p', 'gline', 'Joining is off. Nobody new can join until you turn a code on.'));
      jc.appendChild(button('Turn on a join code', 'codeOn', null, 'btn primary'));
    } else {
      jc.appendChild(el('p', 'bigcode', showCode(code)));
      const row = el('div', 'row');
      row.appendChild(button('Copy code', 'copyCode', { code }));
      row.appendChild(button('Copy invite link', 'copyLink', { code }));
      row.appendChild(button('New code', 'newCode'));
      row.appendChild(button('Turn off', 'codeOff'));
      jc.appendChild(row);
      const sw = el('label', 'switch');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !!settings.approval; cb.dataset.act = 'approval';
      sw.appendChild(cb);
      sw.appendChild(el('span', null, 'New people need an admin to accept them'));
      jc.appendChild(sw);
      jc.appendChild(el('p', 'gnote', settings.approval
        ? 'Anyone with the code can ask to join. You’ll see each request under Join requests.'
        : 'Anyone with the code joins straight away. A new code stops the old one working.'));
    }
    put(right, jc);

    // Requests
    if (requests.length || (settings && settings.approval)) {
      const rq = panel('Join requests' + (requests.length ? ' (' + requests.length + ')' : ''));
      if (!requests.length) rq.appendChild(el('p', 'gline', 'No one is waiting.'));
      const ul = el('ul', 'plist');
      requests.forEach((r) => {
        const li = el('li', 'prow2');
        const who = el('div', 'pwho');
        who.appendChild(el('b', null, String(r.name || 'Someone')));
        who.appendChild(el('small', null, String(r.email || '')));
        li.appendChild(who);
        const acts = el('div', 'row');
        acts.appendChild(button('Accept', 'accept', { uid: r.id }, 'mini primary'));
        acts.appendChild(button('Decline', 'decline', { uid: r.id }));
        li.appendChild(acts);
        ul.appendChild(li);
      });
      rq.appendChild(ul);
      put(right, rq);
    }
  }

  // Classes, weekly times and grading: admins can change them
  if (isAdmin()) {
    const sp = panel('Classes and setup');
    const k = Array.isArray(g.classes) ? g.classes.length : 0;
    sp.appendChild(el('p', 'gline', k ? k + ' class' + (k === 1 ? '' : 'es') + '. Change classes, weekly times, grading, term dates, or the name.' : 'No classes yet. Add them so people can file assignments.'));
    const row = el('div', 'row');
    if (!g.archived) row.appendChild(button(k ? 'Edit setup' : 'Add classes', 'editSetup', null, 'btn primary'));
    if (k) row.appendChild(button('Start next term', 'nextTerm', null, 'btn'));
    sp.appendChild(row);
    if (k) sp.appendChild(el('p', 'gnote', 'Start next term makes a new ' + (g.private ? 'calendar' : 'group') + ' with these classes for you to adjust. People join it with its own code.'));
    put(left, sp);
  }

  // My classes: hide the ones you don't take, just for you
  if (state.classes.length) {
    const mc = panel('My classes');
    mc.appendChild(el('p', 'gnote', 'Untick classes you don’t take. Their assignments, class times and grades are hidden for you only.'));
    state.classes.forEach((c) => {
      const l = el('label', 'switch');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.checked = !state.hidden.has(c.id); cb.dataset.act = 'myclass'; cb.dataset.cid = c.id;
      l.appendChild(cb);
      l.appendChild(el('span', null, c.code + (c.name ? ' · ' + c.name : '')));
      mc.appendChild(l);
    });
    put(right, mc);
  }

  // Archiving (owner only): read-only, moved down the list, deletable for good after 30 days
  if (mine === 'owner') {
    const ap = panel(g.archived ? 'Archived' : 'Archive');
    if (!g.archived) {
      ap.appendChild(el('p', 'gnote', 'Archiving makes it read-only and moves it to the bottom of everyone’s list. You can undo it. After ' + LIMITS.archiveDays + ' days archived you can delete it for good.'));
      ap.appendChild(button('Archive', 'archive', null, 'mini'));
    } else {
      const ready = Date.now() - (+g.archivedAt || Date.now()) >= LIMITS.archiveDays * 86400000;
      const when = new Date((+g.archivedAt || Date.now()) + LIMITS.archiveDays * 86400000).toLocaleDateString('en-CA', { month: 'long', day: 'numeric' });
      ap.appendChild(el('p', 'gnote', ready ? 'You can now delete it for good: every assignment, suggestion and member goes, and it frees up one of your ' + LIMITS.groupsCreated + ' groups.' : 'You can delete it for good from ' + when + '.'));
      const row = el('div', 'row');
      row.appendChild(button('Unarchive', 'unarchive'));
      const del = button('Delete forever', 'deleteGroup', null, 'mini danger');
      del.disabled = !ready;
      row.appendChild(del);
      ap.appendChild(row);
    }
    put(left, ap);
  }

  // Members
  if (!g.private || n > 1) {
    const mp = panel('Members');
    const ul = el('ul', 'plist');
    state.members.forEach((m) => {
      const li = el('li', 'prow2');
      const who = el('div', 'pwho');
      who.appendChild(el('b', null, m.name + (m.id === me ? ' (you)' : '')));
      who.appendChild(el('span', 'tag', ROLE_WORD[m.role] || 'Member'));
      li.appendChild(who);
      const acts = el('div', 'row');
      if (m.id !== me) {
        if (mine === 'owner') {
          acts.appendChild(m.role === 'admin' ? button('Make member', 'demote', { uid: m.id }) : button('Make admin', 'promote', { uid: m.id }));
          acts.appendChild(button('Make owner', 'handover', { uid: m.id }));
        }
        if (mine === 'owner' || (mine === 'admin' && m.role === 'member')) acts.appendChild(button('Remove', 'remove', { uid: m.id }, 'mini danger'));
      }
      li.appendChild(acts);
      ul.appendChild(li);
    });
    mp.appendChild(ul);
    put(isAdmin() ? left : right, mp);
  }
  const m = el('p', 'status'); m.id = 'groupMsg'; m.setAttribute('role', 'status'); m.textContent = msg;
  m.style.order = '99';
  box.appendChild(m);
}

/* Buttons that change something ask once more before doing it */
const CONFIRM = { archive: 'Tap again to archive', deleteGroup: 'Tap again: delete everything', leave: 'Tap again to leave', remove: 'Tap again to remove', handover: 'Tap again: they become owner', newCode: 'Tap again for a new code', codeOff: 'Tap again to turn off' };
let armed = null;
function needsConfirm(b) {
  const act = b.dataset.act;
  if (!CONFIRM[act]) return false;
  const key = act + ':' + (b.dataset.uid || '');
  if (armed && armed.key === key && Date.now() - armed.t < 5000) { armed = null; return false; }
  armed = { key, t: Date.now() };
  b.textContent = CONFIRM[act];
  b.classList.add('armed');
  setTimeout(() => { if (armed && armed.key === key) { armed = null; renderGroupTab(); } }, 5000);
  return true;
}
const memberOf = (uid) => state.members.find((x) => x.id === uid);

async function setCode(gid, oldCode, newCode, approval, extraGroupPatch) {
  const b = writeBatch(db);
  if (oldCode) b.delete(joinCodeRef(oldCode));
  if (newCode) b.set(joinCodeRef(newCode), { gid, name: String(state.group.name || 'Group'), approval: !!approval });
  b.update(settingsRef(gid), { joinCode: newCode || '' });
  if (extraGroupPatch) b.update(groupRef(gid), extraGroupPatch);
  await b.commit();
}

$('groupPanel').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b || b.disabled) return;
  if (b.dataset.act === 'editSetup') { openEdit(); return; }
  if (b.dataset.act === 'nextTerm') {
    const g = state.group;
    openCreate({ name: (String(g.name || 'Group') + ' (next term)').slice(0, LIMITS.groupName), isPrivate: !!g.private, fromGid: state.gid })
      .catch((err) => say('That didn’t work (' + errText(err) + ').'));
    return;
  }
  if (needsConfirm(b)) return;
  const act = b.dataset.act, uid = b.dataset.uid, gid = state.gid, me = state.me;
  const code = settings ? String(settings.joinCode || '') : '';
  b.disabled = true;
  try {
    if (act === 'copyCode' || act === 'copyLink') {
      const text = act === 'copyCode' ? showCode(b.dataset.code) : location.origin + location.pathname + '#join-' + b.dataset.code;
      try { await navigator.clipboard.writeText(text); say('Copied: ' + text); }
      catch (err) { say('Couldn’t copy here. ' + (act === 'copyCode' ? 'The code is ' : 'The link is ') + text); }
    } else if (act === 'leave') {
      const b2 = writeBatch(db);
      b2.update(groupRef(gid), { ['members.' + me]: deleteField(), touched: me });
      b2.update(userRef(me), { groups: state.user.groups.filter((g) => g.id !== gid), last: '' });
      await b2.commit();
      state.user.groups = state.user.groups.filter((g) => g.id !== gid);
      state.user.last = '';
      say('');
      const next = pickGroup();
      if (next) hooks.open(next); else hooks.welcome('You left ' + String(state.group ? state.group.name : 'the group') + '.');
      return;
    } else if (act === 'remove') {
      const m = memberOf(uid);
      await updateDoc(groupRef(gid), { ['members.' + uid]: deleteField(), touched: uid });
      say((m ? m.name : 'They') + ' was removed.');
    } else if (act === 'promote' || act === 'demote') {
      await updateDoc(groupRef(gid), { ['members.' + uid + '.role']: act === 'promote' ? 'admin' : 'member', touched: uid });
      say('');
    } else if (act === 'handover') {
      const m = memberOf(uid);
      await updateDoc(groupRef(gid), { owner: uid, ['members.' + uid + '.role']: 'owner', ['members.' + me + '.role']: 'admin', touched: uid });
      say((m ? m.name : 'They') + ' is now the owner. You’re an admin.');
    } else if (act === 'accept') {
      const r = requests.find((x) => x.id === uid);
      if (state.members.length >= LIMITS.members) { say('The group is full (' + LIMITS.members + ' members).'); return; }
      const b2 = writeBatch(db);
      b2.update(groupRef(gid), { ['members.' + uid]: { name: String((r && r.name) || 'Someone').slice(0, LIMITS.displayName), role: 'member', joined: Date.now() }, touched: uid });
      b2.delete(requestRef(gid, uid));
      await b2.commit();
      say((r ? r.name : 'They') + ' can now see the group.');
    } else if (act === 'decline') {
      const b2 = writeBatch(db);
      b2.delete(requestRef(gid, uid));
      await b2.commit();
      say('Request declined.');
    } else if (act === 'archive') {
      await updateDoc(groupRef(gid), { archived: true, archivedAt: Date.now() });
      say('Archived. It’s read-only now.');
    } else if (act === 'unarchive') {
      await updateDoc(groupRef(gid), { archived: false, archivedAt: deleteField() });
      say('Back in use.');
    } else if (act === 'deleteGroup') {
      say('Deleting…');
      await deleteForever(gid, code);
      say('');
      const next = pickGroup();
      if (next) hooks.open(next); else hooks.welcome('Deleted for good.');
      return;
    } else if (act === 'share') {
      await setCode(gid, '', makeCode(), settings && settings.approval, { private: false });
      say('Your calendar is now a group. Share the code with people you want in it.');
    } else if (act === 'codeOn') {
      await setCode(gid, '', makeCode(), settings && settings.approval);
      say('');
    } else if (act === 'newCode') {
      await setCode(gid, code, makeCode(), settings && settings.approval);
      say('New code made. The old one no longer works.');
    } else if (act === 'codeOff') {
      await setCode(gid, code, '', false);
      say('Joining is off.');
    }
  } catch (err) {
    say('That didn’t work (' + errText(err) + ').');
  } finally {
    b.disabled = false;
  }
});
$('groupPanel').addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.act === 'myclass') { hooks.hidden(t.dataset.cid, !t.checked); return; }
  if (t.dataset.act !== 'approval' || !settings) return;
  const on = t.checked, code = String(settings.joinCode || ''), gid = state.gid;
  try {
    const b = writeBatch(db);
    b.update(settingsRef(gid), { approval: on });
    if (code) b.update(joinCodeRef(code), { approval: on });
    await b.commit();
    say(on ? 'New people now need to be accepted.' : 'Anyone with the code now joins straight away.');
  } catch (err) { t.checked = !on; say('That didn’t work (' + errText(err) + ').'); }
});

/* ---------- Deleting a group for good (owner, after 30 days archived) ----------
   Everything under the group goes first, in batches; the group itself goes last, together with
   the owner's own record, which gives back one of their groups to create. */
async function deleteForever(gid, code) {
  const snaps = await Promise.all([getDocs(itemsCol(gid)), getDocs(suggestionsCol(gid)), getDocs(requestsCol(gid)), getDocs(joinsCol(gid))]);
  const refs = snaps.flatMap((s) => s.docs.map((d) => d.ref));
  refs.push(settingsRef(gid));
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
  const groups = state.user.groups.filter((g) => g.id !== gid);
  const created = Math.max(0, state.user.created - 1);
  const b = writeBatch(db);
  if (code) b.delete(joinCodeRef(code));
  b.delete(groupRef(gid));
  b.update(userRef(state.me), { groups, created, last: '', lastDeleted: gid });
  await b.commit();
  Object.assign(state.user, { groups, created, last: '' });
}
