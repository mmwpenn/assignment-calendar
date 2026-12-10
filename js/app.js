/* ---------- Starts the page: tabs, sign-in, opening a group and its live data ---------- */
import { $, errText, showCode, cleanCode } from './util.js';
import { state, myClasses } from './state.js';
import { auth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  query, where, onSnapshot, getDoc, setDoc, groupRef, itemsCol, suggestionsCol, gradesRef, oldGradesRef, prefsRef, cleanItem } from './firebase.js';
import { render, setStatus, cancelEdit, buildClassPickers, checkOldItems, clearOld } from './calendar.js';
import { renderSchedule } from './schedule.js';
import { connect as connectGrades, disconnect as disconnectGrades, setCourses } from './grades.js';
import { initGroups, loadUser, checkMain, moveSet1E, checkPending, pickGroup, saveLast, syncName, dropGroup,
  showWelcome as showWelcomeOnly, renderSwitcher, renderGroupTab, watchAdmin, stopAdmin } from './groups.js';
import { initSetup, resumeInfo, resume, discard } from './setup.js';

/* The welcome screen, plus an offer to finish a setup left part-way */
function showWelcome(msg) {
  $('setup').hidden = true;
  showWelcomeOnly(msg);
  const r = resumeInfo();
  $('resumeBox').hidden = !r;
  if (r) $('resumeName').textContent = String(r.draft.name || (r.draft.private ? 'a private calendar' : 'a group'));
}
$('resumeBtn').addEventListener('click', () => resume());
$('resumeDrop').addEventListener('click', () => { discard(); $('resumeBox').hidden = true; });

/* ---------- Tabs: the address shows #assignments, #schedule, #grades or #group ---------- */
const TABS = ['assignments', 'schedule', 'grades', 'group'];
let last = 'assignments';
try { const t = localStorage.getItem('calendar-tab'); if (TABS.includes(t)) last = t; } catch (e) {}
function show(name) {
  TABS.forEach((t) => {
    $('tab-' + t).hidden = t !== name;
    $('tabbtn-' + t).setAttribute('aria-selected', String(t === name));
  });
  last = name;
  try { localStorage.setItem('calendar-tab', name); } catch (e) {}
}
function route() {
  const h = location.hash.slice(1);
  if (h.startsWith('join-')) { joinFromLink(); return; }
  show(TABS.includes(h) ? h : last);
}
window.addEventListener('hashchange', route);
route();
/* The tabs live in the top bar, so they show only while a group is open */
new MutationObserver(() => { $('tabsNav').hidden = $('groupView').hidden; })
  .observe($('groupView'), { attributes: true, attributeFilter: ['hidden'] });

/* An invite link ends in #join-K7Q4MD: fill the code in, and the person presses Join */
let linkCode = '';
function joinFromLink() {
  const c = cleanCode(location.hash.slice(6));
  if (c.length === 6) linkCode = c;
  location.hash = last;
  if (linkCode && state.user) { showWelcome('Press Join to join with the code from your invite link.'); $('joinCode').value = showCode(linkCode); linkCode = ''; }
}

/* ---------- The open group ---------- */
let unsubs = [];
let sharedMap = new Map(), mineMap = new Map();
let checkedOld = false;

function mergeItems() {
  const all = new Map(sharedMap);
  mineMap.forEach((v, k) => all.set(k, v));
  const list = Array.from(all.values()).filter((i) => /^\d{4}-\d{2}-\d{2}$/.test(i.date) && i.name);
  state.items = list.filter((i) => !i.deleted);
  state.deleted = list.filter((i) => i.deleted);
  render();
}
function closeGroup() {
  unsubs.forEach((u) => u());
  unsubs = [];
  stopAdmin();
  sharedMap = new Map(); mineMap = new Map();
  state.items = []; state.deleted = []; state.suggestions = []; state.hidden = new Set();
  state.gid = null; state.group = null; state.role = ''; state.classes = []; state.members = [];
  disconnectGrades();
  cancelEdit();
  $('migrate').hidden = true;
}

/* Only well-formed classes and weekly times reach the page */
const okTime = (t) => typeof t === 'string' && /^\d{2}:\d{2}$/.test(t);
function cleanClasses(list) {
  return (Array.isArray(list) ? list : [])
    .filter((c) => c && typeof c.id === 'string' && /^[A-Za-z0-9_-]{1,20}$/.test(c.id))
    .slice(0, 8)
    .map((c) => ({
      ...c,
      code: String(c.code || c.id), name: String(c.name || ''),
      colour: Math.abs(Math.round(+c.colour || 0)) % 8,
      blocks: (Array.isArray(c.blocks) ? c.blocks : [])
        .filter((b) => b && Number.isInteger(b.d) && b.d >= 1 && b.d <= 5 && okTime(b.s) && okTime(b.e) && b.s < b.e)
        .map((b) => ({ d: b.d, s: b.s, e: b.e, kind: String(b.kind || 'Class'), room: String(b.room || ''), crn: String(b.crn || '') }))
    }));
}

async function lostGroup(gid, err) {
  if (err && err.code !== 'permission-denied') { setStatus('Could not load the group: ' + errText(err)); return; }
  const name = (state.user.groups.find((g) => g.id === gid) || {}).name || 'that group';
  closeGroup();
  await dropGroup(gid).catch(() => {});
  const next = pickGroup();
  if (next) { openGroup(next); notice('You’re no longer in ' + name + '.'); }
  else showWelcome('You’re no longer in ' + name + '.');
}

function openGroup(gid, tab) {
  closeGroup();
  state.gid = gid;
  $('welcome').hidden = true;
  $('setup').hidden = true;
  $('groupView').hidden = false;
  if (tab) location.hash = tab;
  saveLast(gid);
  renderSwitcher();
  render(); renderSchedule();
  let first = true, shapeKey = '';
  unsubs.push(onSnapshot(groupRef(gid), (snap) => {
    if (state.gid !== gid) return;
    const d = snap.exists() ? snap.data() : null;
    if (!d || !d.members || !d.members[state.me]) { lostGroup(gid); return; }
    state.group = d;
    state.role = String(d.members[state.me].role || 'member');
    state.members = Object.keys(d.members)
      .map((id) => ({ id, name: String(d.members[id].name || 'Someone'), role: String(d.members[id].role || 'member') }))
      .sort((a, b) => a.name.localeCompare(b.name));
    // Rebuild class buttons, timetable and grade cards only when the classes actually change
    const key = JSON.stringify([d.classes || [], d.scheduleNote || '', d.name || '']);
    if (key !== shapeKey) {
      shapeKey = key;
      state.classes = cleanClasses(d.classes);
      buildClassPickers();
      renderSchedule();
      setCourses(myClasses(), String(d.name || ''));
    }
    render();
    renderSwitcher();
    watchAdmin();
    renderGroupTab();
    syncName(gid, String(d.name || ''), !!d.archived);
    if (first) { first = false; startGroupData(gid); }
  }, (err) => { if (state.gid === gid) lostGroup(gid, err); }));
}

function startGroupData(gid) {
  const onErr = (err) => setStatus('Could not load: ' + errText(err));
  // Two live queries, because the rules only let you read shared items plus your own
  unsubs.push(onSnapshot(query(itemsCol(gid), where('shared', '==', true)), (snap) => {
    if (state.gid !== gid) return;
    sharedMap = new Map(snap.docs.map((d) => [d.id, cleanItem(d.id, d.data())]));
    mergeItems();
  }, onErr));
  unsubs.push(onSnapshot(query(itemsCol(gid), where('by', '==', state.me)), (snap) => {
    if (state.gid !== gid) return;
    mineMap = new Map(snap.docs.map((d) => [d.id, cleanItem(d.id, d.data())]));
    mergeItems();
  }, onErr));
  // Suggested changes for the whole group, in one live query
  unsubs.push(onSnapshot(suggestionsCol(gid), (snap) => {
    if (state.gid !== gid) return;
    state.suggestions = snap.docs.map((d) => {
      const x = d.data() || {};
      return { id: d.id, aid: String(x.aid || ''), by: String(x.by || ''), byName: String(x.byName || ''), at: +x.at || 0,
        changes: x.changes && typeof x.changes === 'object' ? x.changes : {}, note: typeof x.note === 'string' ? x.note : '' };
    }).sort((a, b) => a.at - b.at);
    render();
  }, onErr));
  if (!checkedOld) { checkedOld = true; checkOldItems(state.me); }

  // My classes: which of this group's classes you've hidden, just for you
  getDoc(prefsRef(state.me, gid)).then((snap) => {
    if (state.gid !== gid || !snap.exists()) return;
    const h = snap.data().hidden;
    state.hidden = new Set(Array.isArray(h) ? h.filter((x) => typeof x === 'string') : []);
    applyHidden();
  }).catch(() => {});

  // Grades are private: users/{uid}/grades/{gid}, which only that person can read or change
  const uid = state.me, ref = gradesRef(uid, gid);
  connectGrades(uid, gid,
    async () => {
      const snap = await getDoc(ref);
      if (snap.exists()) return snap.data();
      // Set 1E marks saved before groups were kept in one place per person
      if (gid === 'main') { try { const old = await getDoc(oldGradesRef(uid)); if (old.exists()) return old.data(); } catch (e) {} }
      return null;
    },
    (data) => setDoc(ref, data));
}

/* ---------- Small notices at the top ---------- */
function notice(text) { $('noticeText').textContent = text; $('notice').hidden = !text; }
$('noticeClose').addEventListener('click', () => notice(''));

function applyHidden() {
  buildClassPickers();
  renderSchedule();
  setCourses(myClasses(), String((state.group || {}).name || ''));
  render();
  renderGroupTab();
}
initGroups({
  open: (gid, tab) => openGroup(gid, tab),
  welcome: (msg) => { closeGroup(); showWelcome(msg); },
  hidden: (cid, hide) => {
    if (hide) state.hidden.add(cid); else state.hidden.delete(cid);
    applyHidden();
    setDoc(prefsRef(state.me, state.gid), { hidden: [...state.hidden] }).catch((e) => setStatus('Could not save My classes: ' + errText(e)));
  }
});
initSetup({
  // After creating, open the new group; after editing, go back to it
  done: (gid, tab) => { if (gid === state.gid) { $('groupView').hidden = false; location.hash = tab; renderSwitcher(); } else openGroup(gid, tab); },
  // Cancel keeps a new group's draft (the welcome screen offers to carry on); an edit just goes back
  cancel: (mode) => {
    if (mode === 'edit' && state.gid) { $('groupView').hidden = false; renderSwitcher(); }
    else { closeGroup(); showWelcome(); }
  }
});

/* ---------- Sign in ---------- */
function showGate(msg, signedIn) {
  $('appShell').hidden = true;
  $('gate').hidden = false;
  $('gateMsg').textContent = msg;
  $('signIn').hidden = !!signedIn;
  $('gateSignOut').hidden = !signedIn;
}
function firstName(user) {
  const full = (user.displayName || (user.email || 'Someone').split('@')[0]).trim();
  return full.split(/\s+/)[0].slice(0, 30);
}
$('signIn').addEventListener('click', async () => {
  try { await signInWithPopup(auth, new GoogleAuthProvider()); }
  catch (e) { $('gateMsg').textContent = 'Sign-in failed (' + errText(e) + ').'; }
});
['signOut', 'signOut2', 'gateSignOut'].forEach((id) => $(id).addEventListener('click', () => signOut(auth)));

$('setupMainBtn').addEventListener('click', async () => {
  $('setupMainBtn').disabled = true;
  $('setupMainStatus').textContent = 'Moving Set 1E…';
  try {
    const n = await moveSet1E();
    $('setupMain').hidden = true;
    openGroup('main', 'group');
    notice('Set 1E is now a group with ' + n + ' member' + (n === 1 ? '' : 's') + '. Its join code is on the Group tab; new people need you to accept them.');
  } catch (e) {
    $('setupMainStatus').textContent = 'That didn’t work (' + errText(e) + '). Nothing changed; try again.';
  }
  $('setupMainBtn').disabled = false;
});

onAuthStateChanged(auth, async (user) => {
  closeGroup();
  $('setup').hidden = true;
  notice('');
  checkedOld = false;
  clearOld();
  if (!user) {
    state.me = null; state.user = null;
    showGate('Sign in with Google to see your calendars.', false);
    return;
  }
  state.me = user.uid;
  state.myName = firstName(user);
  state.email = String(user.email || '');
  showGate('Loading your groups…', true);
  try { await loadUser(); }
  catch (e) {
    if (state.me === user.uid) showGate('Could not reach the calendar (' + errText(e) + '). Check your connection and reload.', true);
    return;
  }
  if (state.me !== user.uid) return;
  const signedAs = 'Signed in as ' + state.myName + ' (' + state.email + ')';
  $('who').textContent = signedAs; $('who2').textContent = signedAs;
  $('gate').hidden = true;
  $('appShell').hidden = false;

  const main = await checkMain().catch(() => null);
  if (state.me !== user.uid) return;
  $('setupMain').hidden = main !== 'mover';
  $('mainWaiting').hidden = main !== 'waiting';
  const { joined, declined } = await checkPending().catch(() => ({ joined: [], declined: [] }));
  if (state.me !== user.uid) return;
  if (joined.length) notice('You’re in: ' + joined.map((g) => g.name).join(', ') + '.');
  else if (declined.length) notice('Your request to join ' + declined.map((g) => g.name).join(', ') + ' wasn’t accepted.');

  if (linkCode) { showWelcome('Press Join to join with the code from your invite link.'); $('joinCode').value = showCode(linkCode); linkCode = ''; return; }
  const gid = joined.length ? joined[0].id : pickGroup();
  if (gid) openGroup(gid);
  else showWelcome();
});
