/* ---------- Setup: making a group or private calendar step by step, and editing one later (admins) ----------
   Everything typed here is a draft until Create or Save. A new group's draft is kept in this browser,
   so closing the tab part-way loses nothing. */
import { LIMITS, COLOURS } from './config.js';
import { $, el, clone, errText } from './util.js';
import { state } from './state.js';
import { db, getDoc, writeBatch, groupRef, joinCodeRef } from './firebase.js';
import { createGroup, currentJoinCode, renderSwitcher } from './groups.js';

const MAX = { code: 12, name: 40, room: 30, section: 30, item: 16, note: 300, schedNote: 80, sections: 10, blocks: 6, items: 20, credits: 20 };
const DAYS = [[1, 'Mon'], [2, 'Tue'], [3, 'Wed'], [4, 'Thu'], [5, 'Fri']];
const KINDS = ['Lecture', 'Lab', 'Tutorial', 'Seminar', 'Other'];
const STEPS = ['Group', 'Classes', 'Weekly times', 'Grading', 'Finish'];

let hooks = { done: () => {}, cancel: () => {} };
export function initSetup(h) { hooks = h; }

let draft = null, step = 0;
const draftKey = () => 'setup-draft-' + state.me;
function keep() {
  if (!draft || draft.mode !== 'create') return;
  try { localStorage.setItem(draftKey(), JSON.stringify({ draft, step })); } catch (e) {}
}
function forget() { try { localStorage.removeItem(draftKey()); } catch (e) {} }

/* ---------- Turning stored classes into a draft and back ---------- */
const newId = () => 'c' + Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 5);
function toDraftClass(c) {
  const g = c.grading || {};
  const exams = Array.isArray(g.exams) ? g.exams : [];
  return {
    id: String(c.id), code: String(c.code || ''), name: String(c.name || ''),
    credits: Number.isFinite(+c.credits) ? +c.credits : 3, colour: Math.abs(Math.round(+c.colour || 0)) % 8,
    blocks: (Array.isArray(c.blocks) ? c.blocks : []).map((b) => ({ d: +b.d || 1, s: String(b.s || '09:30'), e: String(b.e || '11:20'),
      kind: String(b.kind || 'Lecture'), room: String(b.room || ''), crn: String(b.crn || '') })),
    pf: !!g.pf, note: String(g.note || ''),
    comps: (Array.isArray(g.comps) ? g.comps : []).map((k, i) => ({ n: String(k.n || ''), w: +k.w || 0, it: String(k.it || 'Item'),
      c: Math.max(1, Math.round(+k.c || 1)), fixed: !!k.fixed, pts: !!k.pts, d: Math.max(0, Math.round(+k.d || 0)), exam: exams.includes(i) }))
  };
}
function toStoredClass(c) {
  const comps = c.pf ? [] : c.comps.map((k) => {
    const o = { n: k.n.trim(), w: Math.round(k.w * 100) / 100, it: (k.it.trim() || 'Item'), c: k.c };
    if (k.fixed) o.fixed = 1;
    if (k.pts) o.pts = 1;
    if (k.d) o.d = k.d;
    return o;
  });
  const grading = { pf: !!c.pf, comps };
  const exams = c.pf ? [] : c.comps.map((k, i) => (k.exam ? i : -1)).filter((i) => i >= 0);
  if (exams.length) grading.exams = exams;
  if (c.note.trim()) grading.note = c.note.trim();
  return {
    id: c.id, code: c.code.trim(), name: c.name.trim(), colour: c.colour, credits: c.credits,
    blocks: c.blocks.map((b) => {
      const o = { d: b.d, s: b.s, e: b.e, kind: b.kind, room: b.room.trim() };
      if (b.crn) o.crn = b.crn;
      return o;
    }),
    grading
  };
}
const blankClass = (used) => ({
  id: newId(), code: '', name: '', credits: 3, colour: [0, 1, 2, 3, 4, 5, 6, 7].find((n) => !used.includes(n)) ?? 0,
  blocks: [], pf: false, note: '', comps: []
});
const blankSection = () => ({ n: '', w: 0, it: 'Item', c: 1, fixed: false, pts: false, d: 0, exam: false });

/* ---------- Opening ---------- */
export async function openCreate({ name, isPrivate, fromGid }) {
  let classes = [], scheduleNote = '';
  if (fromGid) {
    const s = await getDoc(groupRef(fromGid));
    if (s.exists()) { classes = clone(s.data().classes || []); scheduleNote = String(s.data().scheduleNote || ''); }
  }
  draft = { mode: 'create', private: !!isPrivate, name: name || '', approval: false, scheduleNote,
    term: { start: '', end: '' }, breaks: [], classes: classes.map(toDraftClass) };
  if (!draft.classes.length) draft.classes.push(blankClass([]));
  step = 0;
  keep();
  show();
}
export function openEdit() {
  const g = state.group;
  if (!g) return;
  draft = { mode: 'edit', gid: state.gid, private: !!g.private, name: String(g.name || ''), approval: false,
    scheduleNote: String(g.scheduleNote || ''), classes: (Array.isArray(g.classes) ? g.classes : []).map(toDraftClass),
    term: { start: String((g.term || {}).start || ''), end: String((g.term || {}).end || '') },
    breaks: (Array.isArray(g.breaks) ? g.breaks : []).map((b) => ({ name: String(b.name || ''), start: String(b.start || ''), end: String(b.end || '') })),
    original: (Array.isArray(g.classes) ? g.classes : []).map((c) => String(c.id)) };
  step = 1;
  show();
}
export function resumeInfo() {
  try {
    const saved = JSON.parse(localStorage.getItem(draftKey()) || 'null');
    return saved && saved.draft ? saved : null;
  } catch (e) { return null; }
}
export function resume() {
  const saved = resumeInfo();
  if (!saved) return;
  draft = saved.draft; step = Math.min(saved.step || 0, STEPS.length - 1);
  draft.term = draft.term || { start: '', end: '' };
  draft.breaks = draft.breaks || [];
  show();
}
export function discard() { forget(); }

function show() {
  $('welcome').hidden = true;
  $('groupView').hidden = true;
  $('setup').hidden = false;
  render();
  renderSwitcher();
  window.scrollTo(0, 0);
}
function close() { $('setup').hidden = true; draft = null; }

/* ---------- Small builders ---------- */
function field(label, input, cls) {
  const f = el('label', 'sf' + (cls ? ' ' + cls : ''));
  f.appendChild(el('span', 'sfl', label));
  f.appendChild(input);
  return f;
}
function textIn(value, max, path, placeholder) {
  const i = document.createElement('input');
  i.type = 'text'; i.value = value; i.maxLength = max; i.autocomplete = 'off'; i.dataset.path = path;
  if (placeholder) i.placeholder = placeholder;
  return i;
}
function numIn(value, min, max, step, path) {
  const i = document.createElement('input');
  i.type = 'number'; i.value = String(value); i.min = String(min); i.max = String(max); i.step = String(step); i.inputMode = 'decimal'; i.dataset.path = path;
  return i;
}
function timeIn(value, path) {
  const i = document.createElement('input');
  i.type = 'time'; i.value = value; i.dataset.path = path;
  return i;
}
function selectIn(options, value, path) {
  const s = document.createElement('select');
  options.forEach(([v, t]) => s.appendChild(new Option(t, String(v))));
  s.value = String(value); s.dataset.path = path;
  return s;
}
function check(labelText, on, path) {
  const l = el('label', 'scheck');
  const i = document.createElement('input');
  i.type = 'checkbox'; i.checked = !!on; i.dataset.path = path;
  l.appendChild(i);
  l.appendChild(el('span', null, labelText));
  return l;
}
function act(text, a, data, cls) {
  const b = el('button', cls || 'mini', text);
  b.type = 'button'; b.dataset.sact = a;
  if (data) Object.assign(b.dataset, data);
  return b;
}
function classHead(c) {
  const h = el('div', 'shead k-c' + c.colour);
  h.appendChild(el('i', 'dot'));
  h.appendChild(el('b', null, c.code.trim() || 'New class'));
  if (c.name.trim()) h.appendChild(el('span', null, c.name.trim()));
  return h;
}

/* ---------- Drawing the current step ---------- */
function render() {
  const box = $('setupBody');
  box.textContent = '';
  const creating = draft.mode === 'create';
  $('setupTitle').textContent = creating
    ? (draft.private ? 'Set up your private calendar' : 'Set up your group')
    : 'Edit ' + (draft.name || 'group');
  // Step buttons
  const nav = $('setupSteps');
  nav.textContent = '';
  STEPS.forEach((s, i) => {
    const b = el('button', 'sstep' + (i === step ? ' on' : ''), (i + 1) + '. ' + s);
    b.type = 'button'; b.dataset.sact = 'goto'; b.dataset.i = String(i);
    if (i === step) b.setAttribute('aria-current', 'step');
    nav.appendChild(b);
  });
  [stepGroup, stepClasses, stepTimes, stepGrading, stepFinish][step](box);
  $('setupBack').hidden = step === 0;
  $('setupNext').hidden = step === STEPS.length - 1;
  $('setupNext').textContent = 'Next: ' + (STEPS[step + 1] || '');
}

function stepGroup(box) {
  const p = el('section', 'panel spanel');
  p.appendChild(el('h2', null, draft.private ? 'Calendar' : 'Group'));
  p.appendChild(field(draft.private ? 'Name' : 'Group name', textIn(draft.name, LIMITS.groupName, 'name', draft.private ? 'My calendar' : 'e.g. BCIT CST Set 1F 2026')));
  if (draft.mode === 'create' && !draft.private) {
    p.appendChild(check('New people need my approval to join', draft.approval, 'approval'));
    p.appendChild(el('p', 'gnote', 'You can change this any time on the Group tab.'));
  }
  if (draft.private) p.appendChild(el('p', 'gnote', 'Only you will see it. You can share it later with a join code.'));
  box.appendChild(p);

  // Term dates and breaks (optional): days outside the term fade on the calendar, and breaks are marked
  if (!draft.term) draft.term = { start: '', end: '' };
  if (!draft.breaks) draft.breaks = [];
  const t = el('section', 'panel spanel');
  t.appendChild(el('h2', null, 'Term dates'));
  t.appendChild(el('p', 'gnote', 'Optional. Days outside the term fade on the calendar, and breaks are marked so nobody expects class.'));
  const tr = el('div', 'srow');
  tr.appendChild(field('Term starts', dateIn(draft.term.start, 'term.start'), 'w-date'));
  tr.appendChild(field('Term ends', dateIn(draft.term.end, 'term.end'), 'w-date'));
  t.appendChild(tr);
  draft.breaks.forEach((b, i) => {
    const r = el('div', 'srow sblock');
    r.appendChild(field('Break', textIn(b.name, 30, `breaks.${i}.name`, 'Reading week'), 'w-grow'));
    r.appendChild(field('From', dateIn(b.start, `breaks.${i}.start`), 'w-date'));
    r.appendChild(field('To', dateIn(b.end, `breaks.${i}.end`), 'w-date'));
    r.appendChild(act('Remove', 'delBreak', { i: String(i) }, 'mini danger sx'));
    t.appendChild(r);
  });
  const add = act('Add a break or holiday', 'addBreak');
  add.disabled = draft.breaks.length >= LIMITS.breaks;
  t.appendChild(add);
  box.appendChild(t);
}
function dateIn(value, path) {
  const i = document.createElement('input');
  i.type = 'date'; i.value = value; i.dataset.path = path;
  return i;
}

function stepClasses(box) {
  box.appendChild(el('p', 'shelp', 'Add each class: its code, name, credits and a colour. Up to ' + LIMITS.classes + ' classes.'));
  draft.classes.forEach((c, i) => {
    const p = el('section', 'panel spanel scls k-c' + c.colour);
    const top = el('div', 'srow');
    top.appendChild(field('Code', textIn(c.code, MAX.code, `classes.${i}.code`, 'COMP 1510'), 'w-code'));
    top.appendChild(field('Name', textIn(c.name, MAX.name, `classes.${i}.name`, 'Programming Methods'), 'w-grow'));
    top.appendChild(field('Credits', numIn(c.credits, 0, MAX.credits, 0.5, `classes.${i}.credits`), 'w-num'));
    p.appendChild(top);
    const sw = el('div', 'swatches');
    sw.setAttribute('role', 'radiogroup');
    sw.setAttribute('aria-label', 'Colour for ' + (c.code || 'this class'));
    COLOURS.forEach((name, n) => {
      const l = el('label', 'swatch-o k-c' + n);
      const r = document.createElement('input');
      r.type = 'radio'; r.name = 'col' + i; r.checked = c.colour === n; r.dataset.path = `classes.${i}.colour`; r.value = String(n);
      r.setAttribute('aria-label', name);
      l.appendChild(r);
      l.appendChild(el('i'));
      sw.appendChild(l);
    });
    p.appendChild(field('Colour', sw));
    const used = draft.classes.filter((x, j) => j !== i && x.colour === c.colour).length;
    if (used) p.appendChild(el('p', 'gnote', 'Another class has this colour too.'));
    p.appendChild(act('Remove class', 'delClass', { i: String(i) }, 'mini danger'));
    box.appendChild(p);
  });
  const add = act('Add a class', 'addClass', null, 'btn');
  add.disabled = draft.classes.length >= LIMITS.classes;
  box.appendChild(add);
  if (draft.mode === 'edit') box.appendChild(el('p', 'gnote', 'Removing a class doesn’t delete its assignments: they stay, marked “Removed class”.'));
}

function stepTimes(box) {
  box.appendChild(el('p', 'shelp', 'When each class meets, for the Schedule tab. Optional: skip it if you don’t want a timetable.'));
  const n = el('section', 'panel spanel');
  n.appendChild(field('Note above the timetable (optional)', textIn(draft.scheduleNote, MAX.schedNote, 'scheduleNote', 'e.g. From the timetable for the week of Sep 14')));
  box.appendChild(n);
  draft.classes.forEach((c, i) => {
    const p = el('section', 'panel spanel');
    p.appendChild(classHead(c));
    if (!c.blocks.length) p.appendChild(el('p', 'gnote', 'No times yet.'));
    c.blocks.forEach((b, j) => {
      const r = el('div', 'srow sblock');
      r.appendChild(field('Day', selectIn(DAYS, b.d, `classes.${i}.blocks.${j}.d`), 'w-day'));
      r.appendChild(field('Starts', timeIn(b.s, `classes.${i}.blocks.${j}.s`), 'w-time'));
      r.appendChild(field('Ends', timeIn(b.e, `classes.${i}.blocks.${j}.e`), 'w-time'));
      r.appendChild(field('Type', selectIn(KINDS.map((k) => [k, k]), KINDS.includes(b.kind) ? b.kind : 'Other', `classes.${i}.blocks.${j}.kind`), 'w-kind'));
      r.appendChild(field('Location', textIn(b.room, MAX.room, `classes.${i}.blocks.${j}.room`, 'e.g. DTC 645 or Online'), 'w-room'));
      r.appendChild(act('Remove', 'delBlock', { i: String(i), j: String(j) }, 'mini danger sx'));
      p.appendChild(r);
    });
    const add = act('Add a class time', 'addBlock', { i: String(i) });
    add.disabled = c.blocks.length >= MAX.blocks;
    p.appendChild(add);
    box.appendChild(p);
  });
}

function weightTotal(c) { return c.comps.reduce((a, k) => a + (+k.w || 0), 0); }
function stepGrading(box) {
  box.appendChild(el('p', 'shelp', 'Copy each class’s grading from its course outline, so nobody else has to work it out. Everyone’s marks stay private. Optional: a class with no sections just won’t appear on Grades.'));
  if (draft.mode === 'edit') box.appendChild(el('p', 'gnote', 'People may already have marks in. Add new sections at the end rather than in between, so their marks stay in the right boxes.'));
  draft.classes.forEach((c, i) => {
    const p = el('section', 'panel spanel');
    p.appendChild(classHead(c));
    p.appendChild(check('Pass/fail (no percentage)', c.pf, `classes.${i}.pf`));
    if (!c.pf) {
      c.comps.forEach((k, j) => {
        const r = el('div', 'ssec');
        const a = el('div', 'srow');
        a.appendChild(field('Section', textIn(k.n, MAX.section, `classes.${i}.comps.${j}.n`, 'Quizzes'), 'w-grow'));
        a.appendChild(field('Weight %', numIn(k.w, 0, 100, 0.5, `classes.${i}.comps.${j}.w`), 'w-num'));
        a.appendChild(field('How many', numIn(k.c, 1, MAX.items, 1, `classes.${i}.comps.${j}.c`), 'w-num'));
        a.appendChild(field('Each one is a', textIn(k.it, MAX.item, `classes.${i}.comps.${j}.it`, 'Quiz'), 'w-item'));
        a.appendChild(field('Drop lowest', numIn(k.d, 0, MAX.items - 1, 1, `classes.${i}.comps.${j}.d`), 'w-num'));
        r.appendChild(a);
        const b = el('div', 'srow schecks');
        b.appendChild(check('Count by points', k.pts, `classes.${i}.comps.${j}.pts`));
        b.appendChild(check('Fixed number (like an exam)', k.fixed, `classes.${i}.comps.${j}.fixed`));
        b.appendChild(check('Counts toward an exam average', k.exam, `classes.${i}.comps.${j}.exam`));
        b.appendChild(act('Remove', 'delSec', { i: String(i), j: String(j) }, 'mini danger sx'));
        r.appendChild(b);
        p.appendChild(r);
      });
      const add = act('Add a section', 'addSec', { i: String(i) });
      add.disabled = c.comps.length >= MAX.sections;
      p.appendChild(add);
      if (c.comps.length) {
        const t = weightTotal(c);
        const tot = el('p', 'stotal' + (Math.abs(t - 100) > 0.01 ? ' bad' : ''), 'Weights add up to ' + (Math.round(t * 100) / 100) + '%' + (Math.abs(t - 100) > 0.01 ? ', which should be 100%.' : '.'));
        tot.id = 'tot' + i;
        p.appendChild(tot);
      }
      if (c.comps.some((k) => k.exam)) p.appendChild(el('p', 'gnote', 'Grades will warn when the average of the ticked sections is below 50%, as some courses require.'));
    }
    const note = document.createElement('textarea');
    note.value = c.note; note.maxLength = MAX.note; note.dataset.path = `classes.${i}.note`; note.rows = 2;
    note.placeholder = 'e.g. No late work is accepted.';
    p.appendChild(field('Note for everyone (optional)', note));
    box.appendChild(p);
  });
}

/* ---------- Checking before saving ---------- */
function problems() {
  const out = [];
  if (!draft.name.trim()) out.push([0, 'Give the ' + (draft.private ? 'calendar' : 'group') + ' a name.']);
  if (!draft.classes.length) out.push([1, 'Add at least one class.']);
  const ts = draft.term.start, te = draft.term.end;
  if ((ts && !te) || (!ts && te)) out.push([0, 'Give the term both a start and an end, or neither.']);
  if (ts && te && ts > te) out.push([0, 'The term ends before it starts.']);
  draft.breaks.forEach((b) => {
    if (!b.name.trim() || !b.start || !b.end) out.push([0, 'Every break needs a name and both dates.']);
    else if (b.start > b.end) out.push([0, '“' + b.name.trim() + '” ends before it starts.']);
  });
  draft.classes.forEach((c, i) => {
    const label = c.code.trim() || 'Class ' + (i + 1);
    if (!c.code.trim()) out.push([1, 'Class ' + (i + 1) + ' needs a code, like COMP 1510.']);
    if (!(c.credits >= 0 && c.credits <= MAX.credits)) out.push([1, label + ': credits should be between 0 and ' + MAX.credits + '.']);
    c.blocks.forEach((b) => { if (!b.s || !b.e || b.s >= b.e) out.push([2, label + ': a class time ends before it starts.']); });
    if (!c.pf && c.comps.length) {
      if (c.comps.some((k) => !k.n.trim())) out.push([3, label + ': every section needs a name.']);
      if (Math.abs(weightTotal(c) - 100) > 0.01) out.push([3, label + ': weights add up to ' + (Math.round(weightTotal(c) * 100) / 100) + '%, not 100%.']);
      c.comps.forEach((k) => {
        if (!(k.c >= 1 && k.c <= MAX.items)) out.push([3, label + ': "' + (k.n || 'a section') + '" needs between 1 and ' + MAX.items + ' items.']);
        if (k.d >= k.c) out.push([3, label + ': "' + (k.n || 'a section') + '" drops all its items.']);
      });
    }
  });
  const codes = draft.classes.map((c) => c.code.trim().toUpperCase()).filter(Boolean);
  if (new Set(codes).size !== codes.length) out.push([1, 'Two classes have the same code.']);
  return out;
}

function stepFinish(box) {
  const list = problems();
  const p = el('section', 'panel spanel');
  p.appendChild(el('h2', null, draft.name.trim() || 'Untitled'));
  const ul = el('ul', 'ssum');
  draft.classes.forEach((c) => {
    const li = el('li', 'k-c' + c.colour);
    li.appendChild(el('i', 'dot'));
    const t = el('div');
    t.appendChild(el('b', null, (c.code.trim() || 'New class') + (c.name.trim() ? ' · ' + c.name.trim() : '')));
    const bits = [c.credits + ' credit' + (c.credits === 1 ? '' : 's'),
      c.blocks.length ? c.blocks.length + ' class time' + (c.blocks.length === 1 ? '' : 's') : 'no class times',
      c.pf ? 'pass/fail' : c.comps.length ? c.comps.length + ' grading section' + (c.comps.length === 1 ? '' : 's') : 'no grading yet'];
    t.appendChild(el('small', null, bits.join(' · ')));
    li.appendChild(t);
    ul.appendChild(li);
  });
  p.appendChild(ul);
  if (list.length) {
    p.appendChild(el('h3', 'sprob', 'Fix these first'));
    const pl = el('ul', 'sprobs');
    list.forEach(([s, m]) => {
      const li = el('li');
      li.appendChild(act(m, 'goto', { i: String(s) }, 'linkish'));
      pl.appendChild(li);
    });
    p.appendChild(pl);
  }
  const go = act(draft.mode === 'create' ? (draft.private ? 'Make calendar' : 'Create group') : 'Save changes', 'save', null, 'btn primary');
  go.disabled = !!list.length;
  p.appendChild(go);
  const st = el('p', 'status'); st.id = 'setupStatus'; st.setAttribute('role', 'status');
  p.appendChild(st);
  box.appendChild(p);
}

/* ---------- Saving ---------- */
async function save(btn) {
  if (problems().length) { render(); return; }
  btn.disabled = true;
  $('setupStatus').textContent = draft.mode === 'create' ? 'Making it…' : 'Saving…';
  const classes = draft.classes.map(toStoredClass);
  const scheduleNote = draft.scheduleNote.trim();
  const name = draft.name.trim().slice(0, LIMITS.groupName);
  const term = { start: draft.term.start || '', end: draft.term.end || '' };
  const breaks = draft.breaks.map((b) => ({ name: b.name.trim().slice(0, 30), start: b.start, end: b.end }));
  try {
    if (draft.mode === 'create') {
      const gid = await createGroup({ name, isPrivate: draft.private, classes, scheduleNote, approval: draft.approval, term, breaks });
      const priv = draft.private;
      forget(); close();
      hooks.done(gid, priv ? 'assignments' : 'group');
    } else {
      const gid = draft.gid, code = currentJoinCode();
      const b = writeBatch(db);
      b.update(groupRef(gid), { name, classes, scheduleNote, term, breaks });
      if (code && name !== String((state.group || {}).name || '')) b.update(joinCodeRef(code), { name });
      await b.commit();
      close();
      hooks.done(gid, 'group');
    }
  } catch (e) {
    $('setupStatus').textContent = 'That didn’t work (' + errText(e) + ').';
    btn.disabled = false;
  }
}

/* ---------- Typing and clicking ---------- */
function setPath(path, value) {
  const parts = path.split('.');
  let o = draft;
  for (let i = 0; i < parts.length - 1; i++) o = o[parts[i]];
  o[parts[parts.length - 1]] = value;
}
function readInput(t) {
  const path = t.dataset.path;
  if (t.type === 'checkbox') return t.checked;
  if (t.type === 'radio') return +t.value;
  if (t.type === 'number' || /\.(d|c|w|credits)$/.test(path)) {
    const v = parseFloat(t.value);
    return isNaN(v) ? 0 : v;
  }
  return t.value;
}
$('setupBody').addEventListener('input', (e) => {
  const t = e.target;
  if (!t.dataset || !t.dataset.path || !draft) return;
  let v = readInput(t);
  if (/\.(c|d)$/.test(t.dataset.path)) v = Math.max(0, Math.round(v));
  setPath(t.dataset.path, v);
  keep();
  // Live touches that don't need a full redraw
  const m = t.dataset.path.match(/^classes\.(\d+)\.comps\.\d+\.w$/);
  if (m) {
    const c = draft.classes[+m[1]], tot = $('tot' + m[1]), sum = Math.round(weightTotal(c) * 100) / 100;
    if (tot) { tot.textContent = 'Weights add up to ' + sum + '%' + (Math.abs(sum - 100) > 0.01 ? ', which should be 100%.' : '.'); tot.classList.toggle('bad', Math.abs(sum - 100) > 0.01); }
  }
});
$('setupBody').addEventListener('change', (e) => {
  const t = e.target;
  if (!t.dataset || !t.dataset.path || !draft) return;
  // Choices that change what the step shows
  if (t.type === 'checkbox' || t.type === 'radio') { setPath(t.dataset.path, readInput(t)); keep(); render(); }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sact]');
  if (!b || !draft || b.disabled || $('setup').hidden) return;
  const a = b.dataset.sact, i = +b.dataset.i, j = +b.dataset.j;
  if (a === 'goto') { step = i; render(); window.scrollTo(0, 0); return; }
  if (a === 'save') { save(b); return; }
  if (a === 'addClass' && draft.classes.length < LIMITS.classes) draft.classes.push(blankClass(draft.classes.map((c) => c.colour)));
  else if (a === 'delClass') draft.classes.splice(i, 1);
  else if (a === 'addBlock') {
    const c = draft.classes[i], last = c.blocks[c.blocks.length - 1];
    c.blocks.push(last ? { ...last, d: Math.min(5, last.d + 1), crn: '' } : { d: 1, s: '09:30', e: '11:20', kind: 'Lecture', room: '', crn: '' });
  } else if (a === 'delBlock') draft.classes[i].blocks.splice(j, 1);
  else if (a === 'addSec') draft.classes[i].comps.push(blankSection());
  else if (a === 'delSec') draft.classes[i].comps.splice(j, 1);
  else if (a === 'addBreak' && draft.breaks.length < LIMITS.breaks) draft.breaks.push({ name: '', start: '', end: '' });
  else if (a === 'delBreak') draft.breaks.splice(i, 1);
  else return;
  keep();
  render();
});
$('setupNext').addEventListener('click', () => { step = Math.min(STEPS.length - 1, step + 1); keep(); render(); window.scrollTo(0, 0); });
$('setupBack').addEventListener('click', () => { step = Math.max(0, step - 1); keep(); render(); window.scrollTo(0, 0); });
$('setupCancel').addEventListener('click', () => {
  const mode = draft ? draft.mode : 'create';
  close();
  hooks.cancel(mode);
});
