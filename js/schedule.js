/* ---------- Schedule tab: weekly timetable, with a bar at each assignment's due time ---------- */
import { $, el, ymd, fmtTime, classLabel, kc, breakOn } from './util.js';
import { state, now, visible, isDone, myClasses } from './state.js';

const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const T0 = 8 * 60, T1 = 18 * 60, SCALE = 1.15;  // class hours, 8:00 to 18:00
const EVE_SCALE = 0.3;                          // 18:00 to 24:00, squeezed
const CLASS_H = (T1 - T0) * SCALE;
const EVE_H = (24 * 60 - T1) * EVE_SCALE;
const TOTAL_H = CLASS_H + EVE_H;
const BAR_H = 16, BAR_GAP = 2;
/* Every weekly class time in the group, from each class's blocks */
const allBlocks = () => myClasses().flatMap((c) => (c.blocks || []).map((b) => ({ ...b, cls: c.id, name: c.name })));
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const shortTime = (t) => ((+t.slice(0, 2)) % 12 || 12) + ':' + t.slice(3, 5);
/* Minutes since midnight to a pixel offset down a day column */
function timeToY(m) {
  if (m <= T1) return Math.max(0, (m - T0) * SCALE);
  return CLASS_H + (Math.min(m, 24 * 60) - T1) * EVE_SCALE;
}
/* Monday of the week to show: this week on weekdays, next week on weekends */
function weekMonday() {
  const t = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const w = t.getDay();
  const offset = w === 0 ? 1 : w === 6 ? 2 : 1 - w;
  return new Date(t.getFullYear(), t.getMonth(), t.getDate() + offset);
}

export function renderSchedule() {
  const note = state.group && typeof state.group.scheduleNote === 'string' ? state.group.scheduleNote : '';
  $('schedNoteText').textContent = note ? note + ' ' : '';
  $('schedEmpty').hidden = allBlocks().length > 0;
  const tt = $('tt');
  tt.textContent = '';
  tt.style.setProperty('--hour', (60 * SCALE) + 'px');

  const axis = el('div', 'tt-col tt-axis');
  axis.setAttribute('aria-hidden', 'true');
  axis.appendChild(el('div', 'tt-head'));
  const ab = el('div', 'tt-body');
  ab.style.height = TOTAL_H + 'px';
  const ticks = [];
  for (let hr = T0 / 60; hr <= T1 / 60; hr++) {
    ticks.push([(hr % 12 || 12) + (hr < 12 ? 'a' : 'p'), (hr * 60 - T0) * SCALE]);
  }
  ticks.push(['9p', CLASS_H + 3 * 60 * EVE_SCALE]);
  ticks.push(['12a', TOTAL_H]);
  ticks.forEach((tk) => {
    const lb = el('span', 'hr', tk[0]);
    lb.style.top = tk[1] + 'px';
    ab.appendChild(lb);
  });
  axis.appendChild(ab);
  tt.appendChild(axis);

  const dow = now.getDay();
  const monday = weekMonday();
  DAY_NAMES.forEach((name, idx) => {
    const d = idx + 1;
    const dayDate = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + idx);
    const col = el('div', 'tt-col' + (dow === d ? ' today' : ''));
    col.setAttribute('role', 'group');
    col.setAttribute('aria-label', name);
    const head = el('div', 'tt-head');
    head.appendChild(el('span', null, name + ' ' + dayDate.getDate()));
    col.appendChild(head);
    const body = el('div', 'tt-body');
    body.setAttribute('data-date', ymd(dayDate));
    body.style.height = TOTAL_H + 'px';
    const eve = el('div', 'eve');
    eve.style.top = CLASS_H + 'px';
    eve.style.height = EVE_H + 'px';
    body.appendChild(eve);
    // On a break day the column says so instead of showing classes
    const brk = breakOn(ymd(dayDate));
    if (brk) { col.classList.add('brkday'); const n = el('div', 'brklabel', brk.name); body.appendChild(n); }
    allBlocks().filter((c) => c.d === d && !brk).forEach((c) => {
      const b = el('div', 'blk ' + kc(c.cls));
      b.style.top = ((mins(c.s) - T0) * SCALE) + 'px';
      b.style.height = ((mins(c.e) - mins(c.s)) * SCALE - 2) + 'px';
      b.title = classLabel(c.cls) + ' ' + c.name + ' (' + c.kind + ')' + (c.crn ? ', CRN ' + c.crn : '');
      b.appendChild(el('div', 't1', classLabel(c.cls) + ' ' + c.kind));
      b.appendChild(el('div', 't2', (c.room ? c.room + ' · ' : '') + shortTime(c.s) + '–' + shortTime(c.e)));
      b.appendChild(el('div', 'extra', c.name + (c.crn ? ' · CRN ' + c.crn : '')));
      body.appendChild(b);
    });
    col.appendChild(body);
    tt.appendChild(col);
  });
}

/* Draw a small bar at each assignment's due time. The bar's bottom edge sits on the
   due time. Bars due at nearly the same time stack upward so they stay readable. */
export function renderDue() {
  document.querySelectorAll('.tt-body[data-date]').forEach((body) => {
    body.querySelectorAll('.dueb,.dueline').forEach((n) => n.remove());
    const date = body.getAttribute('data-date');
    const list = state.items.filter((i) => i.date === date && visible(i) && !state.hidden.has(i.cls)).sort((a, b) =>
      a.time < b.time ? 1 : a.time > b.time ? -1 : a.name.localeCompare(b.name));
    let prevTop = Infinity, lastBar = null;
    const hidden = [], seen = {};
    list.forEach((i) => {
      const y = timeToY(mins(i.time));
      const key = Math.round(y);
      if (!seen[key]) {
        seen[key] = true;
        const ln = el('div', 'dueline');
        ln.style.top = y + 'px';
        body.appendChild(ln);
      }
      let top = Math.min(y - BAR_H, prevTop - BAR_H - BAR_GAP);
      if (top < 0) {
        if (lastBar) { hidden.push(i); return; }
        top = 0;
      }
      prevTop = top;
      const bar = el('div', 'dueb ' + kc(i.cls) + (isDone(i) ? ' done' : '') + (i.shared ? '' : ' priv'));
      bar.style.top = top + 'px';
      bar.appendChild(el('i', 'dot'));
      bar.appendChild(el('span', 'n', i.name));
      bar.title = classLabel(i.cls) + ': ' + i.name + ', due ' + fmtTime(i.time);
      body.appendChild(bar);
      lastBar = bar;
    });
    if (hidden.length && lastBar) {
      lastBar.appendChild(el('span', 'more', '+' + hidden.length));
      lastBar.title += ' (and ' + hidden.length + ' more: ' + hidden.map((i) => i.name).join(', ') + ')';
    }
  });
}
