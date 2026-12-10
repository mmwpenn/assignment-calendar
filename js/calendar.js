/* ---------- Assignments tab: month calendar, day list, add and edit form ---------- */
import { $, el, pad, ymd, parse, isDate, fmtTime, newId, classLabel, kc, LOCALE } from './util.js';
import { state, now, todayStr, visible, isDone, memberName } from './state.js';
import { renderDue } from './schedule.js';
import { db, collection, getDocs, setDoc, updateDoc, deleteDoc, deleteField, writeBatch, itemRef, cleanItem } from './firebase.js';

let editId = null;         // id of the assignment being edited
let oldDocs = [];          // assignments from the old personal calendar

export function setStatus(msg) {
  $('status').textContent = msg || '';
  clearTimeout(setStatus.t);
  if (msg) setStatus.t = setTimeout(() => { $('status').textContent = ''; }, 4000);
}
export function saveError(e) { setStatus('Could not save: ' + (e.code || e.message)); }

/* ---------- Month calendar and day list ---------- */
function sortItems(a, b) {
  return a.date < b.date ? -1 : a.date > b.date ? 1 :
    a.time < b.time ? -1 : a.time > b.time ? 1 :
    a.name.localeCompare(b.name);
}
const monthKey = () => state.view.getFullYear() + '-' + pad(state.view.getMonth() + 1);

function setView(d) {
  state.view = new Date(d.getFullYear(), d.getMonth(), 1);
  const inMonth = now.getFullYear() === d.getFullYear() && now.getMonth() === d.getMonth();
  state.sel = inMonth ? todayStr : ymd(state.view);
  $('date').value = state.sel;
  render();
}
export function select(dateStr) {
  state.sel = dateStr;
  $('date').value = dateStr;
  const d = parse(dateStr);
  if (d.getMonth() !== state.view.getMonth() || d.getFullYear() !== state.view.getFullYear()) {
    state.view = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  render();
}

/* Initials for each group member, filled in when they have finished */
function whoRow(i) {
  const row = el('div', 'who');
  let n = 0;
  // Past 12 people the initials no longer fit, so only the count shows
  const few = state.members.length <= 12;
  state.members.forEach((m) => {
    const on = !!i.doneBy[m.id];
    if (on) n++;
    if (!few) return;
    const a = el('span', 'av' + (on ? ' on' : ''), m.name.charAt(0).toUpperCase());
    a.title = m.name + (m.id === state.me ? ' (you)' : '') + (on ? ': done' : ': not done yet');
    row.appendChild(a);
  });
  row.appendChild(el('small', null, n + ' of ' + state.members.length + ' done'));
  return row;
}

export function render() {
  const key = monthKey();
  $('monthTitle').textContent = state.view.toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });

  const items = state.items.filter(visible);
  const byDate = {};
  items.slice().sort(sortItems).forEach((i) => { (byDate[i.date] = byDate[i.date] || []).push(i); });

  const monthItems = items.filter((i) => i.date.slice(0, 7) === key);
  const open = monthItems.filter((i) => !isDone(i)).length;
  $('summary').textContent = monthItems.length
    ? monthItems.length + (monthItems.length === 1 ? ' assignment' : ' assignments') + ' this month, ' + open + ' still open for you'
    : 'No assignments this month';

  const grid = $('grid');
  grid.textContent = '';
  const first = state.view;
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
  const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const weeks = Math.ceil((first.getDay() + daysInMonth) / 7);

  for (let n = 0; n < weeks * 7; n++) {
    const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + n);
    const ds = ymd(d);
    const list = byDate[ds] || [];
    const cell = el('button', 'cell');
    cell.type = 'button';
    cell.setAttribute('data-date', ds);
    if (d.getMonth() !== first.getMonth()) cell.classList.add('out');
    if (ds === todayStr) cell.classList.add('today');
    if (ds === state.sel) { cell.classList.add('sel'); cell.setAttribute('aria-current', 'date'); }
    cell.setAttribute('aria-label', d.toLocaleDateString(LOCALE, { month: 'long', day: 'numeric' }) + ', ' +
      (list.length === 1 ? '1 assignment' : list.length + ' assignments'));
    cell.appendChild(el('span', 'num', String(d.getDate())));

    const chips = el('span', 'chips');
    list.slice(0, 3).forEach((i) => {
      const c = el('span', 'chip ' + kc(i.cls) + (isDone(i) ? ' done' : '') + (i.shared ? '' : ' priv'));
      c.appendChild(el('i', 'dot'));
      c.appendChild(el('span', 'n', i.name));
      c.title = classLabel(i.cls) + ': ' + i.name + ' at ' + fmtTime(i.time) + (i.shared ? '' : ' (just you)');
      chips.appendChild(c);
    });
    if (list.length > 3) chips.appendChild(el('span', 'more', '+' + (list.length - 3) + ' more'));
    cell.appendChild(chips);

    const dots = el('span', 'dots');
    list.slice(0, 6).forEach((i) => dots.appendChild(el('i', 'dot ' + kc(i.cls) + (isDone(i) ? ' done' : ''))));
    if (list.length > 6) dots.appendChild(el('small', null, '+'));
    cell.appendChild(dots);
    grid.appendChild(cell);
  }

  // selected day
  $('dayTitle').textContent = parse(state.sel).toLocaleDateString(LOCALE, { weekday: 'long', month: 'long', day: 'numeric' });
  const ul = $('dayList');
  ul.textContent = '';
  const dayItems = byDate[state.sel] || [];
  $('dayEmpty').hidden = dayItems.length > 0;
  dayItems.forEach((i) => {
    const li = el('li', 'item ' + kc(i.cls) + (isDone(i) ? ' done' : '') + (i.shared ? '' : ' priv'));
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = isDone(i);
    cb.setAttribute('data-id', i.id);
    cb.setAttribute('aria-label', 'Mark ' + i.name + ' as done');
    li.appendChild(cb);

    const body = el('div');
    body.appendChild(el('div', 'name', i.name));
    const meta = el('div', 'meta');
    meta.appendChild(el('b', null, classLabel(i.cls)));
    meta.appendChild(el('span', 't', 'Due ' + fmtTime(i.time)));
    if (!i.shared) meta.appendChild(el('span', 'tag', 'Just me'));
    else meta.appendChild(el('span', null, 'Added by ' + (i.by === state.me ? 'you' : memberName(i.by, i.byName))));
    body.appendChild(meta);
    if (i.shared) body.appendChild(whoRow(i));
    if (i.desc) body.appendChild(el('p', 'desc', i.desc));
    if (i.link && /^https?:\/\//i.test(i.link)) {
      const a = el('a', 'link', i.link.replace(/^https?:\/\//i, '').replace(/\/$/, ''));
      a.href = i.link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      body.appendChild(a);
    }
    li.appendChild(body);

    const btns = el('div', 'btns');
    const ed = el('button', 'del edit', 'Edit');
    ed.type = 'button';
    ed.setAttribute('data-edit', i.id);
    ed.setAttribute('aria-label', 'Edit ' + i.name);
    btns.appendChild(ed);
    const del = el('button', 'del', 'Delete');
    del.type = 'button';
    del.setAttribute('data-del', i.id);
    del.setAttribute('aria-label', 'Delete ' + i.name);
    btns.appendChild(del);
    li.appendChild(btns);
    ul.appendChild(li);
  });
  renderDue();
}

/* ---------- Class colour key and class buttons, rebuilt whenever the group's classes change ---------- */
export function buildClassPickers() {
  const picked = document.querySelector('input[name="cls"]:checked');
  const keep = picked ? picked.value : '';
  $('legend').textContent = '';
  $('classPills').textContent = '';
  state.classes.forEach((c, idx) => {
    const s = el('span', kc(c.id));
    s.appendChild(el('i', 'dot'));
    s.appendChild(document.createTextNode(c.code));
    $('legend').appendChild(s);

    const lab = el('label', 'pill ' + kc(c.id));
    const r = document.createElement('input');
    r.type = 'radio'; r.name = 'cls'; r.value = c.id;
    if (idx === 0) r.required = true;
    if (c.id === keep) r.checked = true;
    lab.appendChild(r);
    const sp = el('span');
    sp.appendChild(el('i', 'dot'));
    sp.appendChild(document.createTextNode(c.code));
    lab.appendChild(sp);
    $('classPills').appendChild(lab);
  });
  const pv = el('span');
  pv.appendChild(el('i', 'swatch'));
  pv.appendChild(document.createTextNode('Just you'));
  $('legend').appendChild(pv);
  $('noClasses').hidden = state.classes.length > 0;
}

/* ---------- Events ---------- */
$('grid').addEventListener('click', (e) => {
  const b = e.target.closest('.cell');
  if (b) select(b.getAttribute('data-date'));
});
$('prev').addEventListener('click', () => setView(new Date(state.view.getFullYear(), state.view.getMonth() - 1, 1)));
$('next').addEventListener('click', () => setView(new Date(state.view.getFullYear(), state.view.getMonth() + 1, 1)));
$('today').addEventListener('click', () => setView(new Date(now.getFullYear(), now.getMonth(), 1)));

// Tick or untick: only changes your own entry in doneBy
$('dayList').addEventListener('change', (e) => {
  const id = e.target.getAttribute('data-id');
  if (!id || !state.me) return;
  updateDoc(itemRef(state.gid, id), { ['doneBy.' + state.me]: e.target.checked ? true : deleteField() }).catch(saveError);
});
$('dayList').addEventListener('click', (e) => {
  const eb = e.target.closest('[data-edit]');
  if (eb) { startEdit(eb.getAttribute('data-edit')); return; }
  const b = e.target.closest('[data-del]');
  if (!b) return;
  const id = b.getAttribute('data-del');
  if (editId === id) cancelEdit();
  deleteDoc(itemRef(state.gid, id)).catch(saveError);
});

$('date').addEventListener('change', function () {
  if (isDate(this.value)) select(this.value);
});
function syncTime() {
  const custom = document.querySelector('input[name="tmode"]:checked').value === 'custom';
  $('customWrap').hidden = !custom;
  $('customTime').required = custom;
  if (custom) $('customTime').focus();
}
document.querySelectorAll('input[name="tmode"]').forEach((r) => r.addEventListener('change', syncTime));

function normalizeLink(v) {
  v = (v || '').trim();
  if (!v) return '';
  if (!/^https?:\/\//i.test(v)) v = 'https://' + v;
  try {
    const u = new URL(v);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.indexOf('.') > 0 ? u.href : '';
  } catch (e) { return ''; }
}
function setTimeMode(time) {
  let matched = false;
  document.querySelectorAll('input[name="tmode"]').forEach((r) => {
    if (r.value === time) { r.checked = true; matched = true; }
  });
  if (!matched) {
    document.querySelector('input[name="tmode"][value="custom"]').checked = true;
    $('customTime').value = time;
  }
  $('customWrap').hidden = matched;
  $('customTime').required = !matched;
}
function startEdit(id) {
  const item = state.items.find((i) => i.id === id);
  if (!item) return;
  editId = id;
  $('formTitle').textContent = 'Edit assignment';
  $('submitBtn').textContent = 'Save changes';
  $('cancelEdit').hidden = false;
  $('name').value = item.name;
  const r = document.querySelector('input[name="cls"][value="' + item.cls + '"]');
  if (r) r.checked = true;
  setTimeMode(item.time);
  $('desc').value = item.desc;
  $('link').value = item.link;
  $('moreFields').open = !!(item.desc || item.link);
  // Only the person who added it can change who sees it
  $('visField').hidden = item.by !== state.me;
  const vr = document.querySelector('input[name="vis"][value="' + (item.shared ? 'shared' : 'private') + '"]');
  if (vr) vr.checked = true;
  select(item.date);
  $('addForm').scrollIntoView({ block: 'nearest' });
  $('name').focus();
}
export function cancelEdit() {
  editId = null;
  $('formTitle').textContent = 'Add an assignment';
  $('submitBtn').textContent = 'Add assignment';
  $('cancelEdit').hidden = true;
  $('name').value = '';
  $('desc').value = '';
  $('link').value = '';
  $('moreFields').open = false;
  const cls = document.querySelector('input[name="cls"]:checked');
  if (cls) cls.checked = false;
  document.querySelector('input[name="tmode"][value="23:59"]').checked = true;
  $('customWrap').hidden = true;
  $('customTime').required = false;
  $('customTime').value = '';
  $('visField').hidden = false;
  document.querySelector('input[name="vis"][value="shared"]').checked = true;
}
$('cancelEdit').addEventListener('click', cancelEdit);

$('addForm').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!state.me) return;
  const name = $('name').value.trim();
  const clsEl = document.querySelector('input[name="cls"]:checked');
  const date = $('date').value;
  const mode = document.querySelector('input[name="tmode"]:checked').value;
  const time = mode === 'custom' ? $('customTime').value : mode;
  const shared = document.querySelector('input[name="vis"]:checked').value === 'shared';
  if (!name) { setStatus('Type a name for the assignment.'); $('name').focus(); return; }
  if (!clsEl) { setStatus(state.classes.length ? 'Pick a class.' : 'This group has no classes yet.'); return; }
  if (!isDate(date)) { setStatus('Pick a due date.'); $('date').focus(); return; }
  if (!time) { setStatus('Pick a custom time.'); $('customTime').focus(); return; }
  const desc = $('desc').value.trim();
  const rawLink = $('link').value.trim();
  const link = normalizeLink(rawLink);
  if (rawLink && !link) { $('moreFields').open = true; setStatus('That link does not look right.'); $('link').focus(); return; }
  if (link.length > 500) { setStatus('That link is too long.'); return; }

  const shortDate = parse(date).toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' });
  const base = { name, cls: clsEl.value, date, time, desc, link };

  if (editId) {
    const item = state.items.find((i) => i.id === editId);
    const patch = { ...base };
    if (item && item.by === state.me) patch.shared = shared;
    updateDoc(itemRef(state.gid, editId), patch).catch(saveError);
    cancelEdit();
    select(date);
    setStatus('Saved changes for ' + shortDate + '.');
    return;
  }
  setDoc(itemRef(state.gid, newId()), { ...base, shared, by: state.me, byName: state.myName, doneBy: {} }).catch(saveError);
  $('name').value = '';
  $('desc').value = '';
  $('link').value = '';
  $('moreFields').open = false;
  select(date);
  setStatus('Added to ' + shortDate + ' at ' + fmtTime(time) + (shared ? ' for everyone.' : ', just for you.'));
  $('name').focus();
});

/* ---------- Moving assignments from the old personal calendar ---------- */
export async function checkOldItems(uid) {
  try {
    const snap = await getDocs(collection(db, 'users', uid, 'assignments'));
    if (uid !== state.me || snap.empty) return;
    oldDocs = snap.docs;
    const n = oldDocs.length;
    $('migrateText').textContent = 'You have ' + n + (n === 1 ? ' assignment' : ' assignments') +
      ' from your old personal calendar. Move ' + (n === 1 ? 'it' : 'them') + ' into this one?';
    $('migrateStatus').textContent = '';
    $('migrate').hidden = false;
  } catch (e) {
    // No old data, or no access to it: nothing to move.
  }
}
async function moveOld(shared) {
  if (!oldDocs.length || !state.me) return;
  $('moveShared').disabled = true;
  $('movePrivate').disabled = true;
  $('migrateStatus').textContent = 'Moving…';
  try {
    // Save in small groups: each group is one request, and the security rules
    // limit how many lookups a single request can make
    for (let i = 0; i < oldDocs.length; i += 10) {
      const batch = writeBatch(db);
      oldDocs.slice(i, i + 10).forEach((d) => {
        const raw = d.data();
        const it = cleanItem(d.id, raw);
        if (isDate(it.date) && it.name) {
          batch.set(itemRef(state.gid, d.id), {
            name: it.name.slice(0, 80), cls: it.cls, date: it.date, time: it.time,
            desc: it.desc.slice(0, 500), link: it.link.slice(0, 500),
            shared, by: state.me, byName: state.myName,
            doneBy: raw.done ? { [state.me]: true } : {}
          });
        }
        batch.delete(d.ref);
      });
      await batch.commit();
    }
    const n = oldDocs.length;
    oldDocs = [];
    $('migrate').hidden = true;
    setStatus('Moved ' + n + (n === 1 ? ' assignment.' : ' assignments.'));
  } catch (e) {
    $('migrateStatus').textContent = 'Could not move them (' + (e.code || e.message) + '). Nothing was lost; try again.';
  }
  $('moveShared').disabled = false;
  $('movePrivate').disabled = false;
}
$('moveShared').addEventListener('click', () => moveOld(true));
$('movePrivate').addEventListener('click', () => moveOld(false));
export function clearOld() { oldDocs = []; }
