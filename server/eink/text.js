// The letters of the e-ink image: outlines from font.json (scripts/build-eink-font.py), so the server needs no font
// installed, and exact text widths for the layout. Faces: 'text' (medium), 'bold' and 'display' (large sizes). A
// character none of them has: its emoji as one-colour outline, the letter without its accent, or nothing.
import fs from 'node:fs';

let font = null;
function load() {
  font ??= JSON.parse(fs.readFileSync(new URL('./font.json', import.meta.url), 'utf8'));
  return font;
}

/** An emoji is drawn a little larger than the letters: its lines are thin, and it sits a little under the line. */
const EMOJI_SCALE = 0.95;
const EMOJI_DROP = 0.06;
const EMOJI_RE = /\p{Extended_Pictographic}|\p{Regional_Indicator}|[\u20e3\u200d\ufe0e\ufe0f]|\p{Emoji_Modifier}/u;
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
const baseLetter = (ch) => ch.normalize('NFKD').replace(/\p{M}+/gu, '');

/** What to draw for one written character: [{ face, ch }], [] for one that is left out, null for an unknown letter. */
function resolve(face, cluster) {
  const k = `${face}|${cluster}`;
  let r = known.get(k);
  if (r === undefined) {
    r = find(face, cluster);
    if (known.size > 4000) known.clear();
    known.set(k, r);
  }
  return r;
}
const known = new Map();
function find(face, cluster) {
  const { faces } = load();
  const own = faces[face].glyphs, text = faces.text.glyphs;
  const c = cluster.normalize('NFC');
  if (own[c]) return [{ face, ch: c }];
  if (text[c]) return [{ face: 'text', ch: c }];
  if (/^\s+$/u.test(c)) return [{ face, ch: ' ' }];
  if (EMOJI_RE.test(c)) {
    const ch = [...c][0];
    return faces.emoji.glyphs[ch] ? [{ face: 'emoji', ch }] : [];
  }
  if (/^[\p{C}\p{M}]+$/u.test(c)) return [];
  const base = [...baseLetter(c)];
  if (base.length && base.every((x) => own[x] || text[x])) return base.map((x) => ({ face: own[x] ? face : 'text', ch: x }));
  return /[\p{L}\p{N}]/u.test(c) ? null : [];
}

const PLAIN = /^[\x20-\x7e\u00a0-\u017f]*$/;
/** The written characters of a text (an accent or an emoji of several code points is one). */
const clusters = (s) => (PLAIN.test(s) ? s : Array.from(segmenter.segment(s), (x) => x.segment));

/** The glyphs of `s`, without what cannot be drawn and without the double spaces that leaves. */
function shape(face, s) {
  const out = [];
  for (const segment of clusters(String(s ?? ''))) {
    for (const g of resolve(face, segment) ?? []) {
      if (g.ch === ' ' && (!out.length || out[out.length - 1].ch === ' ')) continue;
      out.push(g);
    }
  }
  while (out.length && out[out.length - 1].ch === ' ') out.pop();
  return out;
}

/** The text as it will be drawn, or '' when most of its letters are of a script the font does not have. */
export function drawable(s, face = 'text') {
  let known = 0, lost = 0;
  for (const segment of clusters(String(s ?? ''))) {
    const r = resolve(face, segment);
    if (r === null) lost++;
    else if (/[\p{L}\p{N}]/u.test(segment)) known++;
  }
  if (lost > known) return '';
  return shape(face, s).map((g) => g.ch).join('');
}

/** The one-colour drawing of an emoji exists. */
export const hasEmoji = (e) => Boolean(e && load().faces.emoji.glyphs[[...e][0]]);

const scaleOf = (g, size) => (size * (g.face === 'emoji' ? EMOJI_SCALE : 1)) / load().upem;

/** [{ g, x }] and the width of `s` at `size` px. */
function place(face, size, s) {
  const { faces, upem } = load();
  const kern = faces[face].kern;
  const glyphs = shape(face, s);
  let x = 0;
  const out = glyphs.map((g, i) => {
    const at = x;
    x += faces[g.face].glyphs[g.ch][0] * scaleOf(g, size);
    const next = glyphs[i + 1];
    if (next && g.face === face && next.face === face) x += ((kern[baseLetter(g.ch) + baseLetter(next.ch)] ?? 0) * size) / upem;
    return { g, x: at };
  });
  return { out, width: x };
}

export const textWidth = (face, size, s) => place(face, size, s).width;

/** `s` cut with "…" so it is at most `max` px wide ('' when not even one letter fits). */
export function fitText(face, size, s, max) {
  const text = shape(face, s).map((g) => g.ch).join('');
  if (textWidth(face, size, text) <= max) return text;
  const chars = [...text];
  let lo = 0, hi = chars.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (textWidth(face, size, `${chars.slice(0, mid).join('').trimEnd()}…`) <= max) lo = mid;
    else hi = mid - 1;
  }
  const cut = chars.slice(0, lo).join('').replace(/[\s,.;:–-]+$/u, '');
  return cut ? `${cut}…` : '';
}

/** `s` in at most `lines` lines of `max` px, the last one cut with "…". */
export function wrapText(face, size, s, max, lines) {
  const words = shape(face, s).map((g) => g.ch).join('').split(' ').filter(Boolean);
  const out = [];
  let line = '';
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (!line || textWidth(face, size, next) <= max) { line = next; continue; }
    if (out.length === lines - 1) { line = `${line} ${words.slice(i).join(' ')}`; break; }
    out.push(line);
    line = words[i];
  }
  if (line) out.push(line);
  return out.map((l) => fitText(face, size, l, max));
}

/** The largest size from `size` down to `min` at which `s` is at most `max` px wide. */
export function shrink(face, size, s, max, min = size * 0.6) {
  const w = textWidth(face, size, s);
  return w <= max ? size : Math.max(min, Math.floor((size * max) / w));
}

/** Height of the capitals and of the small letters of a face, as a part of its size. */
export const capHeight = (face) => load().faces[face].cap / load().upem;
export const xHeight = (face) => load().faces[face].x / load().upem;

/** SVG of `s` with its baseline at (x, y). */
export function textSvg(face, size, s, x, y) {
  const { faces } = load();
  return place(face, size, s).out.map(({ g, x: dx }) => {
    const d = faces[g.face].glyphs[g.ch][1];
    if (!d) return '';
    const k = scaleOf(g, size);
    return `<path d="${d}" transform="translate(${(x + dx).toFixed(2)} ${(y + (g.face === 'emoji' ? size * EMOJI_DROP : 0)).toFixed(2)}) scale(${k.toFixed(5)})"/>`;
  }).join('');
}
