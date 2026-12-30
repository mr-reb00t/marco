// Reads a PDF without a library, for "events from a document" (web/import): the text it carries, and for a page that is
// only a scan, the picture on it. The phone or the computer that picked the file runs this, so a PDF never reaches the
// server. Enough for letters printed to PDF and for scans (JPEG or plain pictures); it is no renderer. What it does not
// open is said, not guessed: a PDF with a password ('locked'), and scans in fax formats (counted in `unread`). Pure: the
// caller brings `inflate` (DecompressionStream in a browser, node:zlib in the tests).
//
//   readPdf(bytes, { inflate, maxPages }) → { pages, read, text, images: [PdfImage], unread }
//     inflate(bytes, max) → Promise<Uint8Array>, what could be unpacked (at most `max` bytes)
//     PdfImage: { kind: 'jpeg', bytes } or { kind: 'raw', width, height, channels: 1 | 3, bytes }
//   throws PdfError: code 'not_pdf', 'locked', 'broken'

export const PDF_MAX_BYTES = 15 * 1024 * 1024;
export const PDF_MAX_PAGES = 8;
const STREAM_MAX = 8 * 1024 * 1024;
const IMAGE_MAX = 40 * 1024 * 1024;
/**
 * All that one PDF may unpack, however often it names the same stream: a small file can hold a lot. Text (content,
 * fonts, objects) past it ends with 'broken'; no more pictures are opened past theirs (8 colour scans of 300 dpi fit).
 */
const TEXT_TOTAL = 64 * 1024 * 1024;
const PICTURES_TOTAL = 288 * 1024 * 1024;
const OPS_MAX = 400_000;
/** A page with fewer letters than this is a picture of a page. */
const SCAN_LETTERS = 25;

export class PdfError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}

const latin1 = (b) => {
  let out = '';
  for (let i = 0; i < b.length; i += 0x8000) out += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
  return out;
};
const toBytes = (s) => Uint8Array.from(s, (ch) => ch.charCodeAt(0) & 255);

// ---------------------------------------------------------------- objects

class Name { constructor(n) { this.n = n; } }
class Ref { constructor(n) { this.n = n; } }
class Op { constructor(o) { this.o = o; } }
const isDict = (v) => v !== null && typeof v === 'object' && v.constructor === Object;
const END = Symbol('end');
const WS = /[\0\t\n\f\r ]/;
const DELIM = /[()<>[\]{}/%\0\t\n\f\r ]/;
const ESC = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' };

class Lexer {
  constructor(s, at = 0) { this.s = s; this.i = at; }

  skip() {
    const { s } = this;
    for (;;) {
      while (this.i < s.length && WS.test(s[this.i])) this.i++;
      if (s[this.i] !== '%') return;
      while (this.i < s.length && s[this.i] !== '\n' && s[this.i] !== '\r') this.i++;
    }
  }

  /** The next value; an operator (or a keyword) as Op. `refs`: "12 0 R" is a reference (never inside a page's content). */
  next(refs = true, depth = 0) {
    this.skip();
    const { s } = this;
    if (this.i >= s.length || depth > 60) return END;
    const c = s[this.i];
    if (c === '/') {
      const a = ++this.i;
      while (this.i < s.length && !DELIM.test(s[this.i])) this.i++;
      return new Name(s.slice(a, this.i).replace(/#([0-9a-fA-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))));
    }
    if (c === '(') return this.string();
    if (c === '<' && s[this.i + 1] === '<') {
      this.i += 2;
      const d = {};
      for (;;) {
        this.skip();
        if (s[this.i] === '>') { this.i += 2; return d; }
        const k = this.next(refs, depth + 1);
        if (k === END) return d;
        if (!(k instanceof Name)) continue;
        const v = this.next(refs, depth + 1);
        if (v === END) return d;
        d[k.n] = v;
      }
    }
    if (c === '<') {
      const e = s.indexOf('>', this.i);
      const hex = s.slice(this.i + 1, e < 0 ? s.length : e).replace(/[^0-9a-fA-F]/g, '');
      this.i = e < 0 ? s.length : e + 1;
      let out = '';
      for (let k = 0; k < hex.length; k += 2) out += String.fromCharCode(parseInt((hex.slice(k, k + 2) + '0').slice(0, 2), 16));
      return out;
    }
    if (c === '[') {
      this.i++;
      const a = [];
      for (;;) {
        this.skip();
        if (s[this.i] === ']') { this.i++; return a; }
        const v = this.next(refs, depth + 1);
        if (v === END) return a;
        a.push(v);
      }
    }
    if (c === ']' || c === '>' || c === '{' || c === '}' || c === ')') { this.i++; return new Op(c); }
    const a = this.i;
    while (this.i < s.length && !DELIM.test(s[this.i])) this.i++;
    const w = s.slice(a, this.i);
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(w)) {
      if (refs && /^\d+$/.test(w)) {
        const m = /^[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R(?![A-Za-z0-9])/.exec(s.slice(this.i, this.i + 24));
        if (m) { this.i += m[0].length; return new Ref(Number(w)); }
      }
      return Number(w);
    }
    return w === 'true' ? true : w === 'false' ? false : w === 'null' ? null : new Op(w);
  }

  string() {
    const { s } = this;
    let out = '';
    let open = 1;
    this.i++;
    while (this.i < s.length) {
      const c = s[this.i++];
      if (c === '\\') {
        const e = s[this.i++];
        if (e >= '0' && e <= '7') {
          let o = e;
          while (o.length < 3 && s[this.i] >= '0' && s[this.i] <= '7') o += s[this.i++];
          out += String.fromCharCode(parseInt(o, 8) & 255);
        } else if (e === '\r') { if (s[this.i] === '\n') this.i++; } else if (e !== '\n') out += ESC[e] ?? e ?? '';
      } else if (c === '(') { open++; out += c; } else if (c === ')') { if (!--open) return out; out += c; } else out += c;
    }
    return out;
  }
}

class Doc {
  constructor(bytes, inflate) {
    this.bytes = bytes;
    this.s = latin1(bytes);
    this.inflate = inflate;
    this.at = new Map(); // object number → where its value starts
    this.packed = new Map(); // object number → { text, at } inside an object stream
    this.cache = new Map();
    this.left = { text: TEXT_TOTAL, pictures: PICTURES_TOTAL };
  }

  /** `n` bytes more were unpacked. */
  spend(n, of) {
    this.left[of] -= n;
    if (this.left[of] < 0) throw new PdfError('broken');
  }

  async open() {
    if (!this.s.slice(0, 1024).includes('%PDF-')) throw new PdfError('not_pdf');
    for (const m of this.s.matchAll(/(\d{1,8})[\0\t\n\f\r ]+\d{1,5}[\0\t\n\f\r ]+obj(?![a-z])/g)) {
      if (!/\d/.test(this.s[m.index - 1] ?? '')) this.at.set(Number(m[1]), m.index + m[0].length); // not the end of a longer number
    }
    if (/\/Encrypt[\0\t\n\f\r ]+(?:\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R|<<)/.test(this.s)) throw new PdfError('locked');
    for (const [n, at] of [...this.at]) {
      if (!this.s.slice(at, at + 600).includes('/ObjStm')) continue;
      const o = this.get(new Ref(n));
      const text = o?.stream && await this.text(o);
      if (!text) continue;
      const lx = new Lexer(text);
      const count = Math.min(5000, Number(this.get(o.dict.N)) || 0);
      for (let i = 0; i < count; i++) {
        const num = lx.next(false);
        const off = lx.next(false);
        if (typeof num !== 'number' || typeof off !== 'number') break;
        this.packed.set(num, { text, at: Number(this.get(o.dict.First)) + off });
      }
    }
  }

  /** The value behind a reference: a stream as { dict, stream: [from, to] }. */
  get(v, hops = 0) {
    if (!(v instanceof Ref) || hops > 20) return v instanceof Ref ? null : v;
    if (this.cache.has(v.n)) return this.cache.get(v.n);
    let out = null;
    if (this.at.has(v.n)) {
      const lx = new Lexer(this.s, this.at.get(v.n));
      out = lx.next();
      if (isDict(out)) {
        const m = /^[\0\t\n\f\r ]*stream(?:\r\n|\n|\r)/.exec(this.s.slice(lx.i, lx.i + 40));
        if (m) {
          const from = lx.i + m[0].length;
          const len = Number(this.get(out.Length, hops + 1));
          let to = from + len;
          if (!(len >= 0) || !/^\s*endstream/.test(this.s.slice(to, to + 20))) {
            to = this.s.indexOf('endstream', from);
            if (to < 0) to = this.s.length;
          }
          out = { dict: out, stream: [from, to] };
        }
      }
    } else if (this.packed.has(v.n)) {
      const p = this.packed.get(v.n);
      out = new Lexer(p.text, p.at).next();
    }
    if (out === END || out instanceof Op) out = null;
    if (out instanceof Ref) out = this.get(out, hops + 1);
    this.cache.set(v.n, out);
    return out;
  }

  /** The filters of a stream: [{ name, parms }]. */
  filters(dict) {
    const f = this.get(dict.Filter);
    const p = this.get(dict.DecodeParms ?? dict.DP);
    const list = f instanceof Name ? [f] : Array.isArray(f) ? f.map((x) => this.get(x)) : [];
    return list.map((x, i) => ({ name: x?.n ?? '', parms: this.get(Array.isArray(p) ? p[i] : p) ?? {} }));
  }

  /** A stream of text with its filters undone, '' for one this file does not know. */
  async text(o) {
    const b = await this.data(o, STREAM_MAX, 'text');
    return b ? latin1(b) : '';
  }

  /** The bytes of a stream with its filters undone, null for one this file does not know. `upTo`: stop before that filter. */
  async data(o, max, of, upTo = '') {
    let b = this.bytes.subarray(o.stream[0], o.stream[1]);
    this.spend(b.length, of);
    for (const { name, parms } of this.filters(o.dict)) {
      if (upTo && name === upTo) return b;
      if (name === 'FlateDecode' || name === 'Fl') b = unpredict(await this.inflate(b, max), parms, max);
      else if (name === 'ASCIIHexDecode' || name === 'AHx') b = toBytes(new Lexer(`<${latin1(b).split('>')[0]}>`).next());
      else if (name === 'ASCII85Decode' || name === 'A85') b = ascii85(latin1(b), max);
      else return null;
      if (!b) return null;
      this.spend(b.length, of);
    }
    return b;
  }
}

function ascii85(s, max) {
  const t = s.replace(/^\s*<~/, '').split('~>')[0].replace(/\s/g, '').replace(/z/g, '!!!!!');
  if (t.length * 0.8 > max) return null;
  const out = [];
  for (let i = 0; i < t.length; i += 5) {
    const g = t.slice(i, i + 5);
    let n = 0;
    for (const ch of g.padEnd(5, 'u')) n = n * 85 + (ch.charCodeAt(0) - 33);
    for (let k = 0; k < g.length - 1; k++) out.push(Math.floor(n / 256 ** (3 - k)) & 255);
  }
  return Uint8Array.from(out);
}

/** PNG and TIFF predictors, for pictures saved with them. */
function unpredict(b, parms, max) {
  const p = Number(parms.Predictor) || 1;
  if (!b || p < 2) return b;
  const bpp = Math.max(1, Math.ceil(((Number(parms.Colors) || 1) * (Number(parms.BitsPerComponent) || 8)) / 8));
  const row = Math.ceil(((Number(parms.Colors) || 1) * (Number(parms.BitsPerComponent) || 8) * (Number(parms.Columns) || 1)) / 8);
  if (row > 200_000) return null;
  if (p === 2) {
    for (let y = 0; y + row <= b.length; y += row) for (let x = bpp; x < row; x++) b[y + x] = (b[y + x] + b[y + x - bpp]) & 255;
    return b;
  }
  const rows = Math.floor(b.length / (row + 1));
  if (rows * row > max) return null;
  const out = new Uint8Array(rows * row);
  for (let y = 0; y < rows; y++) {
    const type = b[y * (row + 1)];
    for (let x = 0; x < row; x++) {
      const at = y * row + x;
      const left = x >= bpp ? out[at - bpp] : 0;
      const up = y ? out[at - row] : 0;
      const corner = y && x >= bpp ? out[at - row - bpp] : 0;
      let add = 0;
      if (type === 1) add = left;
      else if (type === 2) add = up;
      else if (type === 3) add = (left + up) >> 1;
      else if (type === 4) {
        const q = left + up - corner;
        const [a, u, c] = [Math.abs(q - left), Math.abs(q - up), Math.abs(q - corner)];
        add = a <= u && a <= c ? left : u <= c ? up : corner;
      }
      out[at] = (b[y * (row + 1) + 1 + x] + add) & 255;
    }
  }
  return out;
}

// ---------------------------------------------------------------- letters

const WIN = '€\u0081‚ƒ„…†‡ˆ‰Š‹Œ\u008dŽ\u008f\u0090‘’“”•–—˜™š›œ\u009džŸ';
const MAC = 'ÄÅÇÉÑÖÜáàâäãåçéèêëíìîïñóòôöõúùûü†°¢£§•¶ß®©™´¨≠ÆØ∞±≤≥¥µ∂∑∏π∫ªºΩæø¿¡¬√ƒ≈∆«»… ÀÃÕŒœ–—“”‘’÷◊ÿŸ⁄€‹›ﬁﬂ‡·‚„‰ÂÊÁËÈÍÎÏÌÓÔÒÚÛÙıˆ˜¯˘˙˚¸˝˛ˇ';
const winAnsi = (c) => (c >= 0x80 && c <= 0x9f ? WIN[c - 0x80] : String.fromCharCode(c));
const macRoman = (c) => (c >= 0x80 ? MAC[c - 0x80] ?? '' : String.fromCharCode(c));
const ACCENTS = { grave: '\u0300', acute: '\u0301', circumflex: '\u0302', tilde: '\u0303', macron: '\u0304', breve: '\u0306', dotaccent: '\u0307', dieresis: '\u0308', ring: '\u030a', hungarumlaut: '\u030b', caron: '\u030c', cedilla: '\u0327', ogonek: '\u0328' };
const GLYPHS = {
  space: ' ', nbspace: ' ', period: '.', comma: ',', colon: ':', semicolon: ';', hyphen: '-', minus: '-', endash: '–', emdash: '—', slash: '/', backslash: '\\', underscore: '_', bar: '|',
  parenleft: '(', parenright: ')', bracketleft: '[', bracketright: ']', braceleft: '{', braceright: '}', quotesingle: "'", quoteright: '’', quoteleft: '‘', quotedbl: '"', quotedblleft: '“', quotedblright: '”', quotedblbase: '„', quotesinglbase: '‚',
  guillemotleft: '«', guillemotright: '»', exclam: '!', exclamdown: '¡', question: '?', questiondown: '¿', at: '@', percent: '%', ampersand: '&', numbersign: '#', dollar: '$', asterisk: '*', plus: '+', equal: '=', less: '<', greater: '>',
  zero: '0', one: '1', two: '2', three: '3', four: '4', five: '5', six: '6', seven: '7', eight: '8', nine: '9', bullet: '•', periodcentered: '·', ellipsis: '…', degree: '°', ordfeminine: 'ª', ordmasculine: 'º', Euro: '€', euro: '€', sterling: '£',
  germandbls: 'ß', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', oslash: 'ø', Oslash: 'Ø', lslash: 'ł', Lslash: 'Ł', dotlessi: 'ı', eth: 'ð', thorn: 'þ', fi: 'fi', fl: 'fl', ff: 'ff', ffi: 'ffi', ffl: 'ffl', section: '§', copyright: '©',
};
export function glyphText(name) {
  if (name.length === 1) return name;
  const base = name.split('.')[0];
  if (Object.hasOwn(GLYPHS, base)) return GLYPHS[base];
  const u = /^(?:uni([0-9A-F]{4})|u([0-9A-F]{4,6}))$/.exec(base);
  if (u) return codeText(parseInt(u[1] ?? u[2], 16));
  const a = /^([A-Za-z])([a-z]+)$/.exec(base);
  return a && Object.hasOwn(ACCENTS, a[2]) ? (a[1] + ACCENTS[a[2]]).normalize('NFC') : '';
}
const codeText = (n) => (n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '');
const utf16 = (s) => {
  let out = '';
  for (let i = 0; i + 1 < s.length; i += 2) out += String.fromCharCode((s.charCodeAt(i) << 8) | s.charCodeAt(i + 1));
  return out.replace(/\0/g, '');
};
const num = (s) => [...s].reduce((n, ch) => n * 256 + ch.charCodeAt(0), 0);

/** A ToUnicode map: { map: Map(code → text), wide: codes of two bytes }. */
function toUnicode(text) {
  const map = new Map();
  const lx = new Lexer(text);
  let wide = null;
  let args = [];
  for (let n = 0; n < OPS_MAX; n++) {
    const v = lx.next(false);
    if (v === END) break;
    if (!(v instanceof Op)) { args.push(v); continue; }
    if (v.o === 'endcodespacerange') wide = args.some((x) => typeof x === 'string' && x.length > 1);
    else if (v.o === 'endbfchar') for (let i = 0; i + 1 < args.length; i += 2) map.set(num(String(args[i])), utf16(String(args[i + 1])));
    else if (v.o === 'endbfrange') {
      for (let i = 0; i + 2 < args.length; i += 3) {
        const [a, b] = [num(String(args[i])), num(String(args[i + 1]))];
        const to = args[i + 2];
        for (let c = a; c <= b && c - a < 65536; c++) {
          if (Array.isArray(to)) map.set(c, utf16(String(to[c - a] ?? '')));
          else {
            const t = utf16(String(to));
            map.set(c, t.slice(0, -1) + String.fromCharCode(t.charCodeAt(t.length - 1) + (c - a)));
          }
        }
      }
    }
    args = [];
  }
  return { map, wide };
}

async function readFont(doc, f) {
  const font = isDict(f) ? f : {};
  const type0 = font.Subtype?.n === 'Type0';
  const tu = doc.get(font.ToUnicode);
  const uni = tu?.stream ? toUnicode(await doc.text(tu)) : null;
  const widths = new Map();
  let wide = false;
  let missing = 500;
  let plain = winAnsi;
  if (type0) {
    const d = doc.get(doc.get(font.DescendantFonts)?.[0]) ?? {};
    wide = uni?.wide ?? true;
    missing = Number(doc.get(d.DW) ?? 1000);
    const w = doc.get(d.W);
    for (let i = 0; Array.isArray(w) && i < w.length;) {
      const from = Number(doc.get(w[i]));
      const second = doc.get(w[i + 1]);
      if (Array.isArray(second)) { second.forEach((x, k) => widths.set(from + k, Number(doc.get(x)))); i += 2; } else {
        for (let c = from; c <= Number(second) && c - from < 65536; c++) widths.set(c, Number(doc.get(w[i + 2])));
        i += 3;
      }
    }
    // without a map the codes are drawings, not letters
    plain = () => '';
  } else {
    const first = Number(doc.get(font.FirstChar)) || 0;
    (doc.get(font.Widths) ?? []).forEach?.((x, k) => widths.set(first + k, Number(doc.get(x))));
    const enc = doc.get(font.Encoding);
    const base = enc instanceof Name ? enc.n : enc?.BaseEncoding?.n;
    const table = base === 'MacRomanEncoding' ? macRoman : winAnsi;
    const diff = new Map();
    let at = 0;
    for (const x of doc.get(enc?.Differences) ?? []) {
      if (typeof x === 'number') at = x;
      else if (x instanceof Name) diff.set(at++, glyphText(x.n));
    }
    plain = (c) => diff.get(c) || table(c);
    // the units of a Type 3 font are its own
    if (font.Subtype?.n === 'Type3') {
      const k = Math.abs(Number(doc.get(font.FontMatrix)?.[0])) * 1000 || 1;
      for (const [c, x] of widths) widths.set(c, x * k);
    }
  }
  return {
    /** The letters of a string: [{ text, width (in thousandths), space }]. */
    letters(s) {
      const out = [];
      for (let i = 0; i < s.length; i += wide ? 2 : 1) {
        const c = wide ? (s.charCodeAt(i) << 8) | (s.charCodeAt(i + 1) || 0) : s.charCodeAt(i);
        out.push({ text: uni?.map.get(c) ?? plain(c), width: widths.get(c) || missing, space: !wide && c === 32 });
      }
      return out;
    },
  };
}

// ---------------------------------------------------------------- a page

const mul = (a, b) => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]];
const matrix = (v) => (Array.isArray(v) && v.length === 6 && v.every((x) => typeof x === 'number') ? v : [1, 0, 0, 1, 0, 0]);

/** Runs a page's (or a form's) content: the pieces of text with where they are, and the pictures it draws. */
async function run(doc, content, resources, ctm, page, depth = 0) {
  const res = doc.get(resources) ?? {};
  const fonts = doc.get(res.Font) ?? {};
  const xobjects = doc.get(res.XObject) ?? {};
  const lx = new Lexer(content);
  let args = [];
  let st = { ctm, font: null, size: 1, tc: 0, tw: 0, tz: 1, tl: 0, rise: 0 };
  const stack = [];
  let tm = [1, 0, 0, 1, 0, 0];
  let line = tm;
  const n = (i) => (typeof args[i] === 'number' ? args[i] : 0);
  const move = (x, y) => { line = mul([1, 0, 0, 1, x, y], line); tm = line; };
  const show = (s) => {
    if (typeof s !== 'string' || !st.font) return;
    const m = mul(tm, st.ctm);
    let text = '';
    let w = 0;
    for (const l of st.font.letters(s)) {
      text += l.text;
      w += ((l.width / 1000) * st.size + st.tc + (l.space ? st.tw : 0)) * st.tz;
    }
    const scale = Math.hypot(m[0], m[1]);
    if (text) page.runs.push({ x: m[4], y: m[5] + st.rise, x2: m[4] + w * m[0], size: Math.abs(st.size) * (Math.hypot(m[2], m[3]) || scale), text });
    tm = mul([1, 0, 0, 1, w, 0], tm);
  };
  for (;;) {
    if (++page.ops > OPS_MAX) return;
    const v = lx.next(false);
    if (v === END) return;
    if (!(v instanceof Op)) { if (args.length < 64) args.push(v); continue; }
    switch (v.o) {
      case 'q': stack.push({ ...st }); break;
      case 'Q': st = stack.pop() ?? st; break;
      case 'cm': st.ctm = mul(matrix(args), st.ctm); break;
      case 'BT': tm = [1, 0, 0, 1, 0, 0]; line = tm; break;
      case 'Tf': {
        const f = args[0] instanceof Name ? args[0].n : '';
        const ref = fonts[f];
        const key = ref instanceof Ref ? ref.n : ref;
        if (ref && !page.fonts.has(key)) page.fonts.set(key, await readFont(doc, doc.get(ref)));
        st.font = page.fonts.get(key) ?? null;
        st.size = n(1);
        break;
      }
      case 'Tc': st.tc = n(0); break;
      case 'Tw': st.tw = n(0); break;
      case 'Tz': st.tz = n(0) / 100 || 1; break;
      case 'TL': st.tl = n(0); break;
      case 'Ts': st.rise = n(0); break;
      case 'Td': move(n(0), n(1)); break;
      case 'TD': st.tl = -n(1); move(n(0), n(1)); break;
      case 'Tm': tm = matrix(args); line = tm; break;
      case 'T*': move(0, -st.tl); break;
      case 'Tj': show(args[0]); break;
      case "'": move(0, -st.tl); show(args[0]); break;
      case '"': st.tw = n(0); st.tc = n(1); move(0, -st.tl); show(args[2]); break;
      case 'TJ':
        for (const x of Array.isArray(args[0]) ? args[0] : []) {
          if (typeof x === 'number') tm = mul([1, 0, 0, 1, (-x / 1000) * st.size * st.tz, 0], tm);
          else show(x);
        }
        break;
      case 'ID': {
        // a picture written inside the page: over it, to its end mark
        const e = /[\0\t\n\f\r ]EI(?=[\0\t\n\f\r ]|$)/g;
        e.lastIndex = lx.i;
        const m = e.exec(content);
        lx.i = m ? m.index + 3 : content.length;
        break;
      }
      case 'Do': {
        const o = doc.get(xobjects[args[0]?.n]);
        if (!o?.stream) break;
        if (o.dict.Subtype?.n === 'Image') page.images.push({ o, area: Math.abs(st.ctm[0] * st.ctm[3] - st.ctm[1] * st.ctm[2]) });
        else if (o.dict.Subtype?.n === 'Form' && depth < 5) {
          const d = await doc.text(o);
          if (d) await run(doc, d, o.dict.Resources ?? resources, mul(matrix(doc.get(o.dict.Matrix)), st.ctm), page, depth + 1);
        }
        break;
      }
      default:
    }
    args = [];
  }
}

/** The pieces of a page as lines of text, top to bottom; a blank line where the page leaves one. */
function layout(runs) {
  const rows = [];
  for (const r of [...runs].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows.at(-1);
    if (row && Math.abs(row.y - r.y) < Math.max(2, 0.45 * Math.min(row.size, r.size))) {
      row.runs.push(r);
      row.size = Math.max(row.size, r.size);
    } else rows.push({ y: r.y, size: r.size, runs: [r] });
  }
  let out = '';
  let last = null;
  for (const row of rows) {
    row.runs.sort((a, b) => a.x - b.x);
    let text = '';
    let x = null;
    for (const r of row.runs) {
      const gap = x === null ? 0 : r.x - x;
      if (x !== null && gap > 2.5 * row.size) text += '   ';
      else if (x !== null && gap > 0.16 * row.size && !/\s$/.test(text) && !/^\s/.test(r.text)) text += ' ';
      text += r.text;
      x = Math.max(x ?? r.x2, r.x2);
    }
    if (!text.trim()) continue;
    if (last) out += last.y - row.y > 1.9 * Math.max(last.size, row.size) ? '\n\n' : '\n';
    out += text.trimEnd();
    last = row;
  }
  return out;
}

/** The biggest picture of a scanned page, as the browser can use it, or null. */
async function pictureOf(doc, images) {
  for (const { o } of [...images].sort((a, b) => b.area - a.area).slice(0, 3)) {
    if (doc.left.pictures < IMAGE_MAX * 2) return null;
    const width = Number(doc.get(o.dict.Width));
    const height = Number(doc.get(o.dict.Height));
    if (!(width >= 200 && height >= 200) || width * height > 60_000_000) continue;
    const last = doc.filters(o.dict).at(-1)?.name;
    if (last === 'DCTDecode' || last === 'DCT') {
      const bytes = await doc.data(o, IMAGE_MAX, 'pictures', last);
      if (bytes) return { kind: 'jpeg', bytes: bytes.slice() };
      continue;
    }
    const cs = doc.get(o.dict.ColorSpace);
    const icc = Array.isArray(cs) && cs[0]?.n === 'ICCBased' ? Number(doc.get(doc.get(cs[1])?.dict?.N)) : 0;
    const channels = cs?.n === 'DeviceRGB' || icc === 3 || (Array.isArray(cs) && cs[0]?.n === 'CalRGB') ? 3 : cs?.n === 'DeviceGray' || icc === 1 || (Array.isArray(cs) && cs[0]?.n === 'CalGray') || doc.get(o.dict.ImageMask) === true ? 1 : 0;
    const bits = doc.get(o.dict.ImageMask) === true ? 1 : Number(doc.get(o.dict.BitsPerComponent));
    if (!channels || !(bits === 8 || (bits === 1 && channels === 1))) continue;
    const b = await doc.data(o, IMAGE_MAX, 'pictures');
    const row = Math.ceil((width * channels * bits) / 8);
    if (!b || b.length < row * height) continue;
    if (bits === 8) return { kind: 'raw', width, height, channels, bytes: b.slice(0, row * height) };
    const flip = doc.get(doc.get(o.dict.Decode)?.[0]) === 1;
    doc.spend(width * height, 'pictures');
    const out = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) out[y * width + x] = ((b[y * row + (x >> 3)] >> (7 - (x & 7))) & 1) !== Number(flip) ? 255 : 0;
    return { kind: 'raw', width, height, channels: 1, bytes: out };
  }
  return null;
}

/** The pages in order, each with the resources it inherits. */
function pagesOf(doc) {
  const roots = [...doc.s.matchAll(/\/Root[\0\t\n\f\r ]+(\d+)[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+R/g)];
  let cat = roots.length ? doc.get(new Ref(Number(roots.at(-1)[1]))) : null;
  if (!isDict(cat) || !cat.Pages) cat = [...doc.at.keys(), ...doc.packed.keys()].map((k) => doc.get(new Ref(k))).find((o) => isDict(o) && o.Type?.n === 'Catalog');
  const out = [];
  const seen = new Set();
  const walk = (ref, res, depth) => {
    const key = ref instanceof Ref ? ref.n : ref;
    if (seen.has(key) || depth > 40 || out.length >= 2000) return;
    seen.add(key);
    const o = doc.get(ref);
    if (!isDict(o)) return;
    const r = o.Resources ?? res;
    const kids = doc.get(o.Kids);
    if (Array.isArray(kids)) kids.forEach((k) => walk(k, r, depth + 1));
    else out.push({ page: o, resources: r });
  };
  walk(cat?.Pages, null, 0);
  return out;
}

export async function readPdf(bytes, { inflate, maxPages = PDF_MAX_PAGES }) {
  const doc = new Doc(bytes, inflate);
  await doc.open();
  const pages = pagesOf(doc);
  if (!pages.length) throw new PdfError('broken');
  const fonts = new Map();
  const texts = [];
  const images = [];
  let unread = 0;
  for (const { page, resources } of pages.slice(0, maxPages)) {
    const c = doc.get(page.Contents);
    let content = '';
    for (const part of c?.stream ? [c] : Array.isArray(c) ? c.map((x) => doc.get(x)) : []) {
      const d = part?.stream ? await doc.text(part) : '';
      if (d) content += `${d}\n`;
    }
    const out = { runs: [], images: [], fonts, ops: 0 };
    await run(doc, content, resources, [1, 0, 0, 1, 0, 0], out);
    const text = layout(out.runs);
    if ((text.match(/\p{L}/gu) ?? []).length >= SCAN_LETTERS) texts.push(text);
    else {
      const pic = await pictureOf(doc, out.images);
      if (pic) images.push(pic);
      else if (text.trim()) texts.push(text);
      else unread++;
    }
  }
  return { pages: pages.length, read: Math.min(pages.length, maxPages), text: texts.join('\n\n'), images, unread };
}
