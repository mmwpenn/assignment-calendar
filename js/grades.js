/* ---------- Grades tab: marks, GPA and what you need, saved privately per person ---------- */
import { $ } from './util.js';

/* The group's classes, turned into what this tab needs. Everything here comes from the group's record,
   which admins write, so it is checked and every word is escaped before it goes into the page. */
let COURSES = [];
const ID_OK = /^[A-Za-z0-9_-]{1,20}$/;
const esc = (v) => String(v).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
function toCourse(c) {
  const g = (c && c.grading) || {};
  const comps = (Array.isArray(g.comps) ? g.comps : []).map((k) => ({
    n: String(k.n || 'Section'), w: Math.max(0, +k.w || 0), it: String(k.it || 'Item'),
    c: Math.max(1, Math.min(20, Math.round(+k.c || 1))), fixed: k.fixed ? 1 : 0, pts: k.pts ? 1 : 0, d: Math.max(0, Math.round(+k.d || 0))
  }));
  const exams = Array.isArray(g.exams) ? g.exams.map(Number).filter((i) => Number.isInteger(i) && i >= 0 && i < comps.length) : [];
  return { id: c.id, code: String(c.code || ''), name: String(c.name || ''), cr: Math.max(0, +c.credits || 0),
    colour: Math.abs(Math.round(+c.colour || 0)) % 8, pf: !!g.pf, note: typeof g.note === 'string' ? g.note : '',
    exams: exams.length ? exams : null, comps };
}
/* Called by app.js whenever the group's classes change */
export function setCourses(classes, groupName) {
  const all = (classes || []).filter((c) => c && ID_OK.test(String(c.id))).map(toCourse);
  // Pass/fail classes go last: their short cards look out of place first
  COURSES = [...all.filter((c) => !c.pf && c.comps.length), ...all.filter((c) => c.pf)];
  const missing = all.filter((c) => !c.pf && !c.comps.length).map((c) => c.code);
  $('gradesMissing').hidden = !missing.length;
  $('gradesMissing').textContent = missing.length ? 'No grading set up yet for ' + missing.join(', ') + '.' : '';
  $('gradesGroup').textContent = groupName || '';
  $('gradesNone').hidden = COURSES.length > 0;
  buildCards(); update();
}

const PASS = 50;
const SHORT = { Assignment:'A', Activity:'Act', 'Team assignment':'Team', Presentation:'Pres', Report:'Rep', 'Your code':'Code', 'Team project':'Team', Project:'Proj' };
const fmt = (x) => (Math.round(x * 10) / 10).toFixed(1);

/* ---------- saved state ---------- */
let S = { marks:{}, counts:{}, drops:{}, weights:{}, bypts:{}, target:{}, whatif:{}, pf:{} };
/* Category weights: the course outline's, unless you've changed them for yourself (e.g. midterm moved to the final) */
function weights(c) {
  const saved = S.weights[c.id];
  return c.comps.map((k, i) => (saved && saved[i] !== undefined && saved[i] !== null && !isNaN(+saved[i]) ? Math.max(0, +saved[i]) : k.w));
}
const customised = (c) => weights(c).some((w, i) => w !== c.comps[i].w);
function counts(c) {
  const saved = S.counts[c.id] || [];
  return c.comps.map((k, i) => Math.max(1, Math.min(20, +saved[i] || k.c)));
}
/* How many of the lowest marks in each category are dropped (always leaves at least one that counts) */
function drops(c) {
  const saved = S.drops[c.id] || [], n = counts(c);
  return c.comps.map((k, i) => Math.max(0, Math.min(n[i] - 1, saved[i] !== undefined ? +saved[i] || 0 : (k.d || 0))));
}
/* Whether a section adds marks up by points, like Learning Hub (a 14/15 quiz counts more than a 1/2 one),
   or counts every item equally */
function byPts(c) {
  const saved = S.bypts[c.id] || [];
  return c.comps.map((k, i) => (saved[i] !== undefined && saved[i] !== null ? !!+saved[i] : !!k.pts));
}
/* "14/15" -> 14 of 15 points; a plain number like 85 counts as 85 of 100 */
function parseScore(v) {
  v = String(v || '').trim().replace(/%$/, '');
  if (!v) return null;
  const m = v.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (m) return +m[2] > 0 ? { got: +m[1], out: +m[2] } : null;
  if (/^\d+(\.\d+)?$/.test(v)) return { got: +v, out: 100 };
  return null;
}
/* Entered marks for one category, with the ones currently being dropped marked */
function scored(c, i) {
  const n = counts(c)[i], d = drops(c)[i];
  const list = marksFor(c, i).slice(0, n).map((v, j) => ({ j, v: parseMark(v), s: parseScore(v) })).filter((x) => x.v !== null && !isNaN(x.v));
  // Drop the lowest marks so far, but keep at least one so there's always something to average
  const use = Math.min(d, Math.max(0, list.length - 1));
  const low = list.slice().sort((a, b) => a.v - b.v).slice(0, use).map((x) => x.j);
  return { list, dropped: new Set(low), keep: n - d, n, d };
}
function marksFor(c, i) {
  S.marks[c.id] = S.marks[c.id] || [];
  S.marks[c.id][i] = S.marks[c.id][i] || [];
  return S.marks[c.id][i];
}

/* "85", "85%", "17/20" -> 85; empty -> null; anything else -> NaN */
function parseMark(v) {
  v = String(v || '').trim().replace(/%$/, '');
  if (!v) return null;
  let m = v.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)$/);
  if (m) return +m[2] > 0 ? (+m[1] / +m[2]) * 100 : NaN;
  if (/^\d+(\.\d+)?$/.test(v)) return +v;
  return NaN;
}

/* ---------- the maths ---------- */
function calc(c) {
  const n = counts(c), W = weights(c);
  const total = W.reduce((a, b) => a + b, 0) || 100;
  let earned = 0, done = 0;
  const comps = c.comps.map((k, i) => {
    const s = scored(c, i), P = byPts(c)[i];
    const kept = s.list.filter((x) => !s.dropped.has(x.j));
    const vals = kept.map((x) => x.v);
    let avg = null;
    if (kept.length) {
      if (P) {   // total points earned / total points possible
        const got = kept.reduce((a, x) => a + x.s.got, 0), out = kept.reduce((a, x) => a + x.s.out, 0);
        avg = out > 0 ? got / out * 100 : null;
      } else avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    }
    // Each counted mark is worth weight / (items that will count after drops)
    const dw = W[i] * vals.length / s.keep;
    const pts = avg === null ? 0 : dw * avg / 100;
    earned += pts; done += dw;
    return { avg, dw, pts, filled: s.list.length, total: n[i], dropN: s.dropped.size, d: s.d, droppedSet: s.dropped, byPts: P };
  });
  // Normally the weights add to 100; if your changed weights don't, everything is scaled to their total
  const remaining = Math.max(0, total - done);
  const current = done > 0.0001 ? earned / done * 100 : null;
  const need = (t) => remaining > 0.0001 ? (t / 100 * total - earned) / remaining * 100 : null;
  const wi = parseMark(S.whatif[c.id]);
  const assume = wi !== null && !isNaN(wi) ? wi : current;
  const projected = current === null ? null : (earned + remaining * assume / 100) / total * 100;
  let exam = null;
  if (c.exams) {
    let ep = 0, ed = 0, ew = 0;
    c.exams.forEach((i) => { ep += comps[i].pts; ed += comps[i].dw; ew += W[i]; });
    const left = ew - ed;
    exam = ew > 0 ? { avg: ed > 0 ? ep / ed * 100 : null, need: left > 0.0001 ? (PASS / 100 * ew - ep) / left * 100 : null } : null;
  }
  return { comps, earned, done, remaining, current, projected, need, exam, assume, total, W,
           donePct: done / total * 100, leftPct: remaining / total * 100 };
}

function status(c, r) {
  if (r.current === null) return ['none', 'No marks yet'];
  const np = r.need(PASS);
  if (r.exam && r.exam.avg !== null && r.exam.need === null && r.exam.avg < PASS) return ['bad', 'Exam average below 50%'];
  if (np !== null && np > 100) return ['bad', 'Can’t reach 50% now'];
  if (r.remaining <= 0.0001) return r.current >= PASS ? ['good', 'Final mark'] : ['bad', 'Below 50%'];
  if (np !== null && np <= 0) return ['good', 'Pass locked in'];
  if (r.current < PASS) return ['bad', 'Below 50% so far'];
  if (r.exam && r.exam.avg !== null && r.exam.avg < PASS) return ['warn', 'Exam average under 50%'];
  if (r.current < 60) return ['warn', 'Close to the line'];
  return ['good', 'On track'];
}

/* ---------- your own weights ---------- */
function adjustPanel(c) {
  const opts = (sel) => c.comps.map((k, i) => `<option value="${i}"${i === sel ? ' selected' : ''}>${esc(k.n)}</option>`).join('');
  const mid = c.comps.findIndex((k) => /midterm/i.test(k.n)), fin = c.comps.findIndex((k) => /final/i.test(k.n));
  return `<details class="adjust" id="adj${c.id}"><summary>Change weights for me</summary>` +
    `<p class="adjnote">Only changes your own copy. Use it when your instructor changes the weights for you, for example moving your midterm to the final.</p>` +
    `<div class="moverow"><label for="mf${c.id}">Move</label><select id="mf${c.id}">${opts(mid >= 0 ? mid : 0)}</select>` +
    `<label for="mt${c.id}">to</label><select id="mt${c.id}">${opts(fin >= 0 ? fin : c.comps.length - 1)}</select>` +
    `<button type="button" class="mini" data-move="${c.id}">Move weight</button></div>` +
    `<div class="wgrid">${c.comps.map((k, i) =>
      `<label for="wt${c.id}_${i}">${esc(k.n)}</label><span class="wcell"><input id="wt${c.id}_${i}" data-wt="1" data-c="${c.id}" data-i="${i}" inputmode="decimal" autocomplete="off"><span>%</span><small>outline ${k.w}%</small></span>`).join('')}</div>` +
    `<div class="wfoot"><span class="gnum" id="wsum${c.id}"></span><button type="button" class="mini" data-reset="${c.id}">Reset to course outline</button></div></details>`;
}
function fillWeights(c) {
  const W = weights(c);
  W.forEach((w, i) => { const el = $(`wt${c.id}_${i}`); if (el && document.activeElement !== el) el.value = String(Math.round(w * 100) / 100); });
}

/* ---------- building the page ---------- */
function buildCards() {
  $('bars').innerHTML = COURSES.filter((c) => !c.pf).map((c) =>
    `<button type="button" class="gbar k-c${c.colour}" data-jump="${c.id}"><span class="code">${esc(c.code)}</span>` +
    `<span class="track"><span class="ghost" id="g${c.id}"></span><span class="fill" id="f${c.id}" style="width:0"></span><span class="pass"></span></span>` +
    `<span class="val gnum na" id="v${c.id}">–</span></button>`).join('');

  const cards = COURSES.map((c, idx) => {
    const head = `<div class="chead"><div><h2>${esc(c.code)}</h2><div class="meta">${esc(c.name)} · ${c.cr} credit${c.cr === 1 ? '' : 's'}</div></div>` +
      `<div class="pct gnum na" id="p${c.id}">–</div><span class="gpill none" id="s${c.id}">No marks yet</span></div>`;
    if (c.pf) {
      return `<article class="card k-c${c.colour}" id="c${c.id}" style="order:${idx}">${head}<div class="pf"><div class="opts" role="radiogroup" aria-label="${esc(c.code)} result">` +
        [['', 'Not graded yet'], ['S', 'Satisfactory'], ['U', 'Unsatisfactory']].map(([v, t]) =>
          `<label><input type="radio" name="pf_${c.id}" data-pf="${c.id}" value="${v}"><span>${t}</span></label>`).join('') +
        `</div>${c.note ? `<p class="cnote">${esc(c.note)}</p>` : ''}</div></article>`;
    }
    const strip = `<div class="strip" aria-hidden="true">${c.comps.map((k, i) =>
      `<span id="ss${c.id}_${i}" style="flex:${k.w}"><b id="sb${c.id}_${i}" style="width:0"></b></span>`).join('')}</div>`;
    const comps = c.comps.map((k, i) =>
      `<div class="comp" id="cp${c.id}_${i}"><div class="crow"><span class="cn">${esc(k.n)}</span><span class="w" id="cw${c.id}_${i}">${k.w}%</span>` +
      `<span class="avg gnum" id="a${c.id}_${i}"></span></div><div class="items" id="it${c.id}_${i}"></div></div>`).join('');
    const plan = `<div class="plan">` +
      `<div class="out" id="np${c.id}"></div>` +
      `<div class="prow"><label for="t${c.id}">Aiming for</label><input id="t${c.id}" data-k="target" data-c="${c.id}" inputmode="decimal" placeholder="80" autocomplete="off"><span class="out" id="nt${c.id}"></span></div>` +
      `<div class="prow"><label for="w${c.id}">If I average</label><input id="w${c.id}" data-k="whatif" data-c="${c.id}" inputmode="decimal" placeholder="same" autocomplete="off"><span class="out" id="nw${c.id}"></span></div>` +
      (c.exams ? `<div class="out" id="ne${c.id}"></div>` : '') +
      (c.note ? `<p class="cnote">${esc(c.note)}</p>` : '') + adjustPanel(c) + `</div>`;
    return `<article class="card k-c${c.colour}" id="c${c.id}" style="order:${idx}">${head}${strip}<div class="comps">${comps}</div>${plan}</article>`;
  });
  // Two columns on wide screens, cards placed left, right, left… so each sits right under the one above it.
  // On narrow screens the columns melt away and the order: style puts the cards back in sequence.
  $('courses').innerHTML = `<div class="ccol">${cards.filter((x, i) => i % 2 === 0).join('')}</div>` +
    `<div class="ccol">${cards.filter((x, i) => i % 2 === 1).join('')}</div>`;

  COURSES.filter((c) => !c.pf).forEach((c) => {
    c.comps.forEach((k, i) => buildItems(c, i));
    fillWeights(c);
    $('t' + c.id).value = S.target[c.id] || '';
    $('w' + c.id).value = S.whatif[c.id] || '';
  });
  document.querySelectorAll('input[data-pf]').forEach((r) => { r.checked = r.value === (S.pf[r.dataset.pf] || ''); });
}

function buildItems(c, i) {
  const n = counts(c)[i], k = c.comps[i], m = marksFor(c, i), box = $('it' + c.id + '_' + i);
  box.innerHTML = '';
  for (let j = 0; j < n; j++) {
    const inp = document.createElement('input');
    inp.id = `m${c.id}_${i}_${j}`;
    inp.dataset.c = c.id; inp.dataset.i = i; inp.dataset.j = j;
    inp.inputMode = 'decimal'; inp.autocomplete = 'off';
    inp.placeholder = n > 1 ? `${SHORT[k.it] || k.it} ${j + 1}` : '%';
    inp.setAttribute('aria-label', `${c.code} ${k.it}${n > 1 ? ' ' + (j + 1) : ''}`);
    inp.value = m[j] || '';
    const v = parseMark(inp.value);
    inp.classList.toggle('bad', v !== null && isNaN(v));
    inp.classList.toggle('ok', v !== null && !isNaN(v));
    box.appendChild(inp);
  }
  if (!k.fixed) {
    const ctl = document.createElement('span');
    ctl.className = 'count';
    ctl.innerHTML = `<button type="button" data-c="${c.id}" data-i="${i}" data-d="-1" aria-label="One fewer ${esc(k.it)}">−</button>` +
      `<button type="button" data-c="${c.id}" data-i="${i}" data-d="1" aria-label="One more ${esc(k.it)}">+</button>`;
    box.appendChild(ctl);
    if (n > 1) {
      const d = drops(c)[i];
      const dr = document.createElement('div');
      dr.className = 'droprow';
      dr.innerHTML = `<span>Drop lowest</span>` +
        `<button type="button" data-c="${c.id}" data-i="${i}" data-dd="-1" aria-label="Drop one fewer ${esc(k.it)}"${d <= 0 ? ' disabled' : ''}>−</button>` +
        `<b class="gnum" id="dn${c.id}_${i}">${d}</b>` +
        `<button type="button" data-c="${c.id}" data-i="${i}" data-dd="1" aria-label="Drop one more ${esc(k.it)}"${d >= n - 1 ? ' disabled' : ''}>+</button>` +
        `<label class="ptsbox"><input type="checkbox" data-pts="1" data-c="${c.id}" data-i="${i}"${byPts(c)[i] ? ' checked' : ''}>Count by points</label>`;
      box.appendChild(dr);
    }
  }
}

/* ---------- updating the numbers ---------- */
function setOut(el, cls, html) { el.className = 'out ' + cls; el.innerHTML = html; }
function needText(x, what) {
  if (x === null) return ['', ''];
  if (x <= 0) return ['good', `${what}: already guaranteed.`];
  if (x > 100) return ['bad', `${what}: you'd need <b>${fmt(x)}%</b> on what's left, so it's out of reach.`];
  return [x > 85 ? 'warn' : 'good', `${what}: you need <b>${fmt(x)}%</b> on average across what's left.`];
}

function update() {
  let sumNow = 0, crNow = 0, sumProj = 0, crProj = 0;
  COURSES.forEach((c) => {
    if (c.pf) {
      const p = $('p' + c.id), s = $('s' + c.id);
      const pf = S.pf[c.id] || '';
      p.textContent = pf === 'S' ? 'Pass' : pf === 'U' ? 'Fail' : '–';
      p.className = 'pct' + (pf ? '' : ' na');
      const st = pf === 'S' ? ['good', 'Satisfactory'] : pf === 'U' ? ['bad', 'Unsatisfactory'] : ['none', 'Not graded yet'];
      s.className = 'gpill ' + st[0]; s.textContent = st[1];
      return;
    }
    const r = calc(c), st = status(c, r);
    $('p' + c.id).textContent = r.current === null ? '–' : fmt(r.current) + '%';
    $('p' + c.id).className = 'pct gnum' + (r.current === null ? ' na' : '');
    $('s' + c.id).className = 'gpill ' + st[0]; $('s' + c.id).textContent = st[1];
    $('v' + c.id).textContent = r.current === null ? '–' : fmt(r.current) + '%';
    $('v' + c.id).className = 'val gnum' + (r.current === null ? ' na' : '');
    $('f' + c.id).style.width = (r.current === null ? 0 : Math.min(100, r.current)) + '%';
    $('g' + c.id).style.width = (r.projected === null ? 0 : Math.min(100, r.projected)) + '%';

    r.comps.forEach((x, i) => {
      const dropTxt = x.d ? ` · best ${x.total - x.d} of ${x.total} count` : '';
      $('a' + c.id + '_' + i).textContent = x.filled
        ? `${x.filled}/${x.total} in · avg ${fmt(x.avg)}%${x.byPts ? ' by points' : ''}${x.dropN ? ` (${x.dropN} dropped)` : ''}` : (x.d ? `Best ${x.total - x.d} of ${x.total} count` : '');
      const w = r.W[i];
      $('sb' + c.id + '_' + i).style.width = (w > 0 ? x.dw / w * 100 : 0) + '%';
      $('ss' + c.id + '_' + i).style.flex = String(w);
      $('cw' + c.id + '_' + i).textContent = w === c.comps[i].w ? `${w}%` : (w === 0 ? `0% (moved, was ${c.comps[i].w}%)` : `${Number.isInteger(w) ? w : fmt(w)}% (was ${c.comps[i].w}%)`);
      $('cp' + c.id + '_' + i).classList.toggle('off', w === 0);
      for (let j = 0; j < x.total; j++) {
        const inp = $(`m${c.id}_${i}_${j}`);
        if (inp) { inp.classList.toggle('dropped', x.droppedSet.has(j)); inp.title = x.droppedSet.has(j) ? 'Dropped: one of your lowest marks' : ''; }
      }
    });

    const np = $('np' + c.id), nt = $('nt' + c.id), nw = $('nw' + c.id);
    if (r.current === null) {
      setOut(np, '', `Nothing entered yet. ${fmt(r.leftPct)}% of the grade is still to come.`);
      nt.innerHTML = ''; nw.innerHTML = '';
    } else if (r.remaining <= 0.0001) {
      setOut(np, r.current >= PASS ? 'good' : 'bad', `All marks are in. Final mark <b>${fmt(r.current)}%</b>.`);
      nt.innerHTML = ''; nw.innerHTML = '';
    } else {
      const [cls, txt] = needText(r.need(PASS), 'To pass (50%)');
      setOut(np, cls, `${fmt(r.donePct)}% of the grade is marked, ${fmt(r.leftPct)}% is left. ${txt}`);
      const t = parseMark(S.target[c.id]);
      if (t !== null && !isNaN(t)) { const [c2, t2] = needText(r.need(t), `For ${fmt(t)}%`); setOut(nt, c2, t2); } else nt.innerHTML = '';
      setOut(nw, '', `you'd finish at <b>${fmt(r.projected)}%</b>${parseMark(S.whatif[c.id]) === null ? ' (your current average)' : ''}.`);
    }
    const ws = $('wsum' + c.id), tot = r.W.reduce((a, b) => a + b, 0);
    ws.textContent = `Total ${fmt(tot)}%` + (Math.abs(tot - 100) > 0.01 ? ' \u2014 should be 100%' : '');
    ws.style.color = Math.abs(tot - 100) > 0.01 ? 'var(--warn)' : '';
    $('adj' + c.id).querySelector('summary').textContent = customised(c) ? 'Change weights for me (changed)' : 'Change weights for me';
    if (c.exams) {
      const ne = $('ne' + c.id), e = r.exam;
      if (!e) setOut(ne, '', 'Exam rule: both exams have been given 0% weight.');
      else if (e.avg === null) setOut(ne, '', 'Exam rule: no exam marks yet.');
      else if (e.need === null) setOut(ne, e.avg >= PASS ? 'good' : 'bad', `Exam rule: your exam average is <b>${fmt(e.avg)}%</b>.`);
      else { const [c3, t3] = needText(e.need, `Exam rule (exam average ${fmt(e.avg)}% so far)`); setOut(ne, c3, t3.replace('on average across what’s left', 'on the remaining exam').replace("on average across what's left", 'on the remaining exam')); }
    }
    if (r.current !== null) { sumNow += r.current * c.cr; crNow += c.cr; }
    if (r.projected !== null) { sumProj += r.projected * c.cr; crProj += c.cr; }
  });
  const gn = $('gpaNow'), gp = $('gpaProj');
  if (crNow) {
    gn.innerHTML = `${Math.round(sumNow / crNow)}<small>%</small>`;
    const all = COURSES.filter((c) => !c.pf).reduce((a, c) => a + c.cr, 0);
    $('gpaNowSub').textContent = `${fmt(sumNow / crNow)}% exact, from ${crNow} of ${all} credits with marks.`;
  } else { gn.textContent = '–'; $('gpaNowSub').textContent = 'Enter a mark in any class to see it.'; }
  gp.textContent = crProj ? Math.round(sumProj / crProj) + '%' : '–';
}

/* ---------- saving: privately, per person ---------- */
let ref = null, saveTimer = null, saving = false, again = false;
const OK_MSG = 'Saved privately. Only you can see your marks.';
function setSave(t, bad) { const el = $('save'); el.textContent = t; el.style.color = bad ? 'var(--bad)' : ''; }

/* The account database can't store lists inside lists, so each class's marks
   are saved as { "0": [...], "1": [...] } (category number -> list of marks). */
function toStore() {
  const marks = {};
  Object.keys(S.marks).forEach((id) => {
    const o = {};
    (S.marks[id] || []).forEach((list, i) => { if (list) o[i] = Array.from(list, (v) => (v == null ? '' : String(v))); });
    marks[id] = o;
  });
  const nums = (obj) => { const o = {}; Object.keys(obj).forEach((k) => { o[k] = Array.from(obj[k] || [], (v) => +v || 0); }); return o; };
  const strs = (obj) => { const o = {}; Object.keys(obj).forEach((k) => { o[k] = String(obj[k] == null ? '' : obj[k]); }); return o; };
  return { v: 2, updated: S.updated || Date.now(), marks, counts: nums(S.counts), drops: nums(S.drops), weights: nums(S.weights), bypts: nums(Object.fromEntries(Object.entries(S.bypts).map(([k, v]) => [k, Array.from(v || [], (x) => (x ? 1 : 0))]))),
           target: strs(S.target), whatif: strs(S.whatif), pf: strs(S.pf) };
}
/* Pass/fail results, one per class. Saved before groups, it was a single value for COMP 1100. */
function readPf(v) {
  if (typeof v === 'string') return v ? { '1100': v } : {};
  const o = {};
  if (v && typeof v === 'object') Object.keys(v).forEach((k) => { if (v[k] === 'S' || v[k] === 'U') o[k] = v[k]; });
  return o;
}
function load(data) {
  if (!data || typeof data !== 'object') return;
  // Saved data can come back read-only, and edits to it are silently ignored, so work on a fresh copy
  data = JSON.parse(JSON.stringify(data));
  const marks = {};
  Object.keys(data.marks || {}).forEach((id) => {
    const m = data.marks[id], arr = [];
    if (Array.isArray(m)) m.forEach((list, i) => { arr[i] = Array.isArray(list) ? list.slice() : []; });
    else if (m && typeof m === 'object') Object.keys(m).forEach((i) => { arr[+i] = Array.isArray(m[i]) ? m[i].slice() : []; });
    marks[id] = arr;
  });
  S = { marks, counts: data.counts || {}, drops: data.drops || {}, weights: data.weights || {}, bypts: data.bypts || {}, target: data.target || {}, whatif: data.whatif || {},
        pf: readPf(data.pf), updated: +data.updated || 0 };
}
function keepLocal() { if (!draftKey) return; try { localStorage.setItem(draftKey, JSON.stringify(toStore())); } catch (e) {} }
function scheduleSave() {
  S.updated = Date.now();
  keepLocal();
  if (!ref) return;
  setSave('Saving…');
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flush, 600);
}
async function flush() {
  if (!ref) return;
  if (saving) { again = true; return; }
  saving = true;
  try { await ref.set(toStore()); setSave(OK_MSG); }
  catch (e) { setSave('Couldn’t save to your account (' + (e && (e.code || e.message) || 'unknown error') + '). Your marks are only in this browser for now.', true); }
  saving = false;
  if (again) { again = false; flush(); }
}

let draftKey = null;   // this browser's backup copy, one per signed-in person
const EMPTY = () => ({ marks:{}, counts:{}, drops:{}, weights:{}, bypts:{}, target:{}, whatif:{}, pf:{} });
buildCards(); update();
setSave('Sign in to see your marks.');

/* app.js calls connect() for each person and group, with two functions:
   get() reads this person's grades for the group from Firebase, set(data) saves them. */
export async function connect(uid, gid, get, set) {
    const key = 'gpa-draft-' + uid + '-' + gid;
    clearTimeout(saveTimer); ref = null;
    draftKey = key;
    S = EMPTY();
    try {
      let saved = localStorage.getItem(key);
      // Set 1E's browser copy was kept under the old name, before groups
      if (!saved && gid === 'main') saved = localStorage.getItem('gpa-draft-' + uid);
      load(JSON.parse(saved || 'null'));
    } catch (e) {}
    buildCards(); update();
    setSave('Loading your marks…');
    try {
      const remote = await get();
      if (draftKey !== key) return;   // signed out while loading
      ref = { set };
      // Use whichever copy was changed most recently: this browser's or Firebase's
      if (remote && (+remote.updated || 0) >= (S.updated || 0)) { load(remote); buildCards(); update(); keepLocal(); setSave(OK_MSG); }
      else if (S.updated || Object.keys(S.marks).length) { S.updated = S.updated || Date.now(); await flush(); }
      else setSave(OK_MSG);
    } catch (e) {
      ref = null;
      setSave('Couldn’t load your marks (' + (e && (e.code || e.message) || 'unknown error') + '). Reload to try again.', true);
    }
}
export function disconnect() {
    ref = null; draftKey = null; clearTimeout(saveTimer);
    S = EMPTY();
    buildCards(); update();
    setSave('Sign in to see your marks.');
}

/* ---------- events ---------- */
document.addEventListener('input', (e) => {
  const t = e.target, d = t.dataset;
  if (d.j !== undefined) {
    const c = COURSES.find((x) => x.id === d.c);
    marksFor(c, +d.i)[+d.j] = t.value;
    const v = parseMark(t.value);
    t.classList.toggle('bad', v !== null && isNaN(v));
    t.classList.toggle('ok', v !== null && !isNaN(v));
  } else if (d.wt) {
    const c = COURSES.find((x) => x.id === d.c), W = weights(c), v = parseFloat(t.value);
    W[+d.i] = isNaN(v) ? c.comps[+d.i].w : Math.max(0, Math.min(100, v));
    S.weights[c.id] = W;
  } else if (d.k) {
    S[d.k][d.c] = t.value;
  } else if (d.pf) {
    S.pf[d.pf] = t.value;
  } else return;
  update(); scheduleSave();
});
document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset && t.dataset.pts) {
    const c = COURSES.find((x) => x.id === t.dataset.c), P = byPts(c);
    P[+t.dataset.i] = t.checked;
    S.bypts[c.id] = P.map((x) => (x ? 1 : 0));
    update(); scheduleSave();
  }
});
document.addEventListener('change', (e) => { const d = e.target.dataset; if (d && d.pf) { S.pf[d.pf] = e.target.value; update(); scheduleSave(); } });
document.addEventListener('click', (e) => {
  const jump = e.target.closest('[data-jump]');
  if (jump) { const card = $('c' + jump.dataset.jump); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
  const mv = e.target.closest('[data-move], [data-reset]');
  if (mv) {
    const c = COURSES.find((x) => x.id === (mv.dataset.move || mv.dataset.reset));
    if (mv.dataset.reset) delete S.weights[c.id];
    else {
      const from = +$('mf' + c.id).value, to = +$('mt' + c.id).value;
      if (from === to) return;
      const W = weights(c);
      W[to] += W[from]; W[from] = 0;
      S.weights[c.id] = W;
    }
    fillWeights(c); update(); scheduleSave();
    return;
  }
  const b = e.target.closest('.count button, .droprow button');
  if (!b || b.disabled) return;
  const c = COURSES.find((x) => x.id === b.dataset.c), i = +b.dataset.i;
  const n = counts(c), d = drops(c);
  if (b.dataset.dd) {
    d[i] = Math.max(0, Math.min(n[i] - 1, d[i] + +b.dataset.dd));
  } else {
    n[i] = Math.max(1, Math.min(20, n[i] + +b.dataset.d));
    d[i] = Math.min(d[i], n[i] - 1);   // can't drop more than you have
    S.counts[c.id] = n;
  }
  S.drops[c.id] = d;
  buildItems(c, i); update(); scheduleSave();
  const again = document.querySelector(`[data-c="${c.id}"][data-i="${i}"][${b.dataset.dd ? 'data-dd' : 'data-d'}="${b.dataset.dd || b.dataset.d}"]`);
  if (again && !again.disabled) again.focus();
});
