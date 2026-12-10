/* Small helpers used across the site */
import { CLASSES } from './config.js';

export const LOCALE = 'en-CA';
export const $ = (id) => document.getElementById(id);
export const pad = (n) => (n < 10 ? '0' : '') + n;
export const ymd = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
export const parse = (s) => { const p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); };
export const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s);
export const classLabel = (id) => { const c = CLASSES.find((x) => x.id === id); return c ? c.label : id; };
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
