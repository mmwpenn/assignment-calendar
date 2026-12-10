/* Small helpers used across the site */
import { state } from './state.js';

export const LOCALE = 'en-CA';
export const $ = (id) => document.getElementById(id);
export const pad = (n) => (n < 10 ? '0' : '') + n;
export const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parse = (s) => { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export const classOf = (id) => state.classes.find((x) => x.id === id) || null;
export const classLabel = (id) => { const c = classOf(id); return c ? c.code : 'Removed class'; };
/* CSS class that gives an element its class colour, e.g. 'k-c2'; grey for a class that no longer exists */
export const kc = (id) => { const c = classOf(id); return c ? 'k-c' + (c.colour % 8) : 'k-none'; };
export function fmtTime(t) {
  const h = +t.slice(0, 2), m = t.slice(3, 5);
  return (h % 12 || 12) + ':' + m + ' ' + (h >= 12 ? 'PM' : 'AM');
}
export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}
export function newId() { return 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
export function newGroupId() { return 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

/* Join codes: 6 characters with no look-alikes (no 0/O, 1/I/L), shown as K7Q-4MD */
const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function makeCode() {
  const r = new Uint32Array(6);
  crypto.getRandomValues(r);
  return Array.from(r, (n) => CODE_CHARS[n % CODE_CHARS.length]).join('');
}
export const showCode = (c) => (c && c.length === 6 ? c.slice(0, 3) + '-' + c.slice(3) : c || '');
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

export const clone = (x) => JSON.parse(JSON.stringify(x));
export const errText = (e) => (e && (e.code || e.message)) || 'unknown error';

/* The group's break (reading week, holiday) on a date, if any */
export function breakOn(ds) {
  const list = state.group && Array.isArray(state.group.breaks) ? state.group.breaks : [];
  return list.find((b) => b && isDate(b.start) && isDate(b.end) && ds >= b.start && ds <= b.end) || null;
}
