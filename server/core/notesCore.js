// Notes (the Nota card): a short text written in the admin and what somebody drew on it with a finger, shared by the
// screens that show it. Kept apart from the config (data/cards.json here), so a finger on a screen never changes it.
//
// A drawing is lines on a sheet of its own size (`w` × `h` units, the shape of the card it was started on; other cards
// show it whole). A line is { id, c: colour, w: thickness, d: points }, the points as steps from the one before in a
// few characters each (the "encoded polyline" idea): some 300 bytes for a word.
import { randomId } from './lib/text.js';

export const MAX_NOTES = 20;
export const NOTE_TEXT_MAX = 600;
export const NOTE_NAME_MAX = 40;
/** The long side of a sheet, in units. */
export const NOTE_UNITS = 1000;
/** Ink colours (index 0 follows the card's text colour) and line thicknesses (units). */
export const NOTE_COLORS = ['ink', '#e5484d', '#f5a524', '#30a46c', '#3b82f6', '#a855f7'];
export const NOTE_WIDTHS = [5, 10, 20];
export const MAX_STROKES = 400;
/** Characters of one line, and of a whole drawing. */
export const MAX_STROKE_CHARS = 6000;
export const MAX_DRAWING_CHARS = 60_000;
export const NOTE_ID_RE = /^nt_[a-z0-9]{6,20}$/;
const STROKE_ID_RE = /^k_[a-z0-9]{6,16}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/** Points [x, y, x, y, ...] (whole units) as text. */
export function packPoints(pts) {
  let out = '';
  let px = 0;
  let py = 0;
  const put = (v) => {
    let n = v < 0 ? ~(v << 1) : v << 1;
    while (n >= 0x20) {
      out += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
      n >>>= 5;
    }
    out += String.fromCharCode(n + 63);
  };
  for (let i = 0; i + 1 < pts.length; i += 2) {
    const x = Math.round(pts[i]);
    const y = Math.round(pts[i + 1]);
    put(x - px);
    put(y - py);
    px = x;
    py = y;
  }
  return out;
}

/** The points of packPoints(), or null when the text is not one (or a point is off any sheet). */
export function unpackPoints(text) {
  if (typeof text !== 'string' || !text || text.length > MAX_STROKE_CHARS) return null;
  const out = [];
  let i = 0;
  const last = [0, 0];
  while (i < text.length) {
    let n = 0;
    let shift = 0;
    for (;;) {
      const b = text.charCodeAt(i++) - 63;
      if (!(b >= 0 && b < 64) || shift > 20) return null;
      n |= (b & 0x1f) << shift;
      shift += 5;
      if (b < 0x20) break;
    }
    const axis = out.length % 2;
    last[axis] += n & 1 ? ~(n >> 1) : n >> 1;
    if (last[axis] < -50 || last[axis] > NOTE_UNITS + 50) return null;
    out.push(last[axis]);
  }
  return out.length >= 2 && out.length % 2 === 0 ? out : null;
}

const sizeOf = (v) => (Number.isFinite(v) ? clamp(Math.round(v), 100, NOTE_UNITS) : 0);
function strokeOf(x) {
  if (!isObj(x) || !Number.isInteger(x.c) || !Number.isInteger(x.w) || !NOTE_COLORS[x.c] || !NOTE_WIDTHS[x.w] || !unpackPoints(x.d)) return null;
  return { id: typeof x.id === 'string' && STROKE_ID_RE.test(x.id) ? x.id : randomId('k_', 5), c: x.c, w: x.w, d: x.d };
}
const cleanText = (v, max, lines) => {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  const s = v.replace(/\r\n?/g, '\n').replace(lines ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, '');
  return (lines ? s.replace(/\n{3,}/g, '\n\n').replace(/\s+$/, '') : s.trim()).slice(0, max);
};

/** A stored note (a file, an import) checked, or null. */
export function sanitizeNote(x) {
  if (!isObj(x) || typeof x.id !== 'string' || !NOTE_ID_RE.test(x.id)) return null;
  const strokes = [];
  let chars = 0;
  for (const s of (Array.isArray(x.strokes) ? x.strokes : []).slice(0, MAX_STROKES)) {
    const k = strokeOf(s);
    if (!k || strokes.some((o) => o.id === k.id)) continue;
    chars += k.d.length;
    if (chars > MAX_DRAWING_CHARS) break;
    strokes.push(k);
  }
  const w = sizeOf(x.w);
  const h = sizeOf(x.h);
  return {
    id: x.id, name: cleanText(x.name, NOTE_NAME_MAX, false), text: cleanText(x.text, NOTE_TEXT_MAX, true),
    ...(strokes.length && w && h ? { w, h, strokes } : { w: 0, h: 0, strokes: [] }),
    rev: Number.isInteger(x.rev) && x.rev > 0 ? x.rev : 1, at: typeof x.at === 'string' ? x.at.slice(0, 40) : '',
  };
}
/** A list of stored notes, no id twice, at most MAX_NOTES. */
export function sanitizeNotes(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    const n = sanitizeNote(x);
    if (n && !out.some((o) => o.id === n.id)) out.push(n);
  }
  return out.slice(0, MAX_NOTES);
}

/** A new note with a name and a text. */
export const newNote = ({ name = '', text = '' } = {}, at = '') => sanitizeNote({ id: randomId('nt_', 6), name, text, rev: 1, at });

/** `note` with another name or text (undefined keeps what it has), or with its drawing taken out (`clear`). */
export function editNote(note, { name, text, clear = false }, at = '') {
  return {
    ...note, rev: note.rev + 1, at,
    ...(typeof name === 'string' ? { name: cleanText(name, NOTE_NAME_MAX, false) } : {}),
    ...(typeof text === 'string' ? { text: cleanText(text, NOTE_TEXT_MAX, true) } : {}),
    ...(clear ? { w: 0, h: 0, strokes: [] } : {}),
  };
}

/**
 * A finger on a note. `op`:
 *  - { do: 'add', c, w, d, sheet: [w, h] }: one more line. `sheet` is the sheet it was drawn on: a drawing that has
 *    lines already must be of that size (somebody else cleared or began it meanwhile: 'stale', the screen reads it again).
 *  - { do: 'undo', id? }: takes line `id` out, or the last one.
 *  - { do: 'clear' }: takes every line out; the text stays.
 * Returns { note, id? } (the new line's id) or { error: 'bad_op' | 'stale' | 'full' }. `note` is the same object when
 * nothing changed.
 */
export function drawOnNote(note, op, at = '') {
  const next = (x) => ({ ...note, ...x, rev: note.rev + 1, at });
  if (!isObj(op)) return { error: 'bad_op' };
  if (op.do === 'clear') return { note: note.strokes.length ? next({ w: 0, h: 0, strokes: [] }) : note };
  if (op.do === 'undo') {
    const i = typeof op.id === 'string' ? note.strokes.findIndex((s) => s.id === op.id) : note.strokes.length - 1;
    if (i < 0) return { note };
    const strokes = note.strokes.filter((_, j) => j !== i);
    return { note: next(strokes.length ? { strokes } : { w: 0, h: 0, strokes }) };
  }
  if (op.do !== 'add' || !Array.isArray(op.sheet)) return { error: 'bad_op' };
  const s = strokeOf({ c: op.c, w: op.w, d: op.d });
  const w = sizeOf(op.sheet[0]);
  const h = sizeOf(op.sheet[1]);
  if (!s || w !== op.sheet[0] || h !== op.sheet[1] || Math.max(w, h) !== NOTE_UNITS) return { error: 'bad_op' };
  if (note.strokes.length && (note.w !== w || note.h !== h)) return { error: 'stale' };
  if (note.strokes.length >= MAX_STROKES || note.strokes.reduce((n, x) => n + x.d.length, s.d.length) > MAX_DRAWING_CHARS) return { error: 'full' };
  return { note: next({ w, h, strokes: [...note.strokes, s] }), id: s.id };
}

/** What a screen gets of a note (its name is the admin's). */
export const displayNote = (n) => ({ text: n.text, w: n.w, h: n.h, strokes: n.strokes, rev: n.rev });
