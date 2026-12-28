// The e-ink page (layout.js) as a picture: drawn as SVG by sharp, then every pixel becomes one of the panel's own
// colours, in a PNG (1, 2 or 4 bits per pixel) or a BMP (1, 4 or 24). The files are written here and not by sharp, so
// the colours are exactly the panel's, in its order.
import zlib from 'node:zlib';
import { loadSharp } from '../imageOps.js';
import { iconSvg } from './icons.js';
import { textSvg } from './text.js';

const grey = (n) => Array.from({ length: n }, (_, i) => { const v = Math.round((i * 255) / (n - 1)); return [v, v, v]; });
const K = [0, 0, 0], W = [255, 255, 255], G = [0, 255, 0], B = [0, 0, 255], R = [255, 0, 0], Y = [255, 255, 0], O = [255, 128, 0];

/** `colors` of the address → what the panel can show. 6: Spectra 6 (E6); 7: ACeP (Gallery). */
export const PALETTES = Object.freeze({
  2: grey(2), 4: grey(4), 16: grey(16), bwr: [K, W, R], bwry: [K, W, R, Y], 6: [K, W, Y, R, B, G], 7: [K, W, G, B, R, Y, O],
});
export const isColorPalette = (colors) => !['2', '4', '16'].includes(String(colors));
export const FORMATS = Object.freeze({ png: 'image/png', bmp: 'image/bmp', bmp24: 'image/bmp' });

const isHex = (c) => /^#[0-9a-f]{6}$/i.test(c || '');

const hueOf = ([r, g, b]) => {
  const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
  if (!max || d / max < 0.2) return null;
  const h = max === r ? (g - b) / d : max === g ? 2 + (b - r) / d : 4 + (r - g) / d;
  return (h * 60 + 360) % 360;
};

/** The panel's own colour for a calendar's: the nearest hue it has, black for a grey or when it has none near. */
export function inkFor(hex, palette) {
  const hue = isHex(hex) ? hueOf([1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))) : null;
  let best = K, near = 60;
  if (hue !== null) {
    for (const c of palette) {
      const x = hueOf(c);
      if (x === null) continue;
      const d = Math.min(Math.abs(x - hue), 360 - Math.abs(x - hue));
      if (d < near) { near = d; best = c; }
    }
  }
  return `#${best.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/** On yellow and orange, black letters; on every other colour of a panel, white. */
const letters = (hex) => (parseInt(hex.slice(1, 3), 16) > 200 && parseInt(hex.slice(3, 5), 16) > 110 ? '#000' : '#fff');

/**
 * The page as an SVG. Outlines only: no fonts, no links. `ink(color)`: what an event's colour is drawn with; `solid`: the
 * same for a colour with letters on it, always one the panel has. `paper` false: nothing where nothing is drawn.
 */
export function toSvg({ w, h, items }, ink = (c) => c, { solid = ink, paper = true } = {}) {
  const body = items.map((i) => {
    if (i.t === 'photo') return '';
    if (i.t === 'text') {
      const s = textSvg(i.face, i.size, i.text, i.x, i.y);
      return i.on ? `<g fill="${letters(isHex(i.on) ? solid(i.on) : '#000000')}">${s}</g>` : s;
    }
    if (i.t === 'rect') return `<rect x="${i.x}" y="${i.y}" width="${i.w}" height="${i.h}" fill="${i.white ? '#fff' : isHex(i.color) ? (i.solid ? solid : ink)(i.color) : '#000'}"/>`;
    if (i.t === 'icon') return iconSvg(i.name, i.x, i.y, i.size);
    const sw = Math.max(2, Math.round(i.size / 8));
    return `<rect x="${i.x + sw / 2}" y="${i.y + sw / 2}" width="${i.size - sw}" height="${i.size - sw}" rx="${sw}" fill="none" stroke="#000" stroke-width="${sw}"/>`;
  }).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${paper ? `<rect width="${w}" height="${h}" fill="#fff"/>` : ''}${body}</svg>`;
}

/**
 * RGB pixels → one palette index per pixel. `dither`: Floyd-Steinberg, for the colours a panel does not have; else the
 * nearest one. Greys are compared by lightness, colours by the distance the eye sees (weighted RGB).
 */
export function quantize(rgb, w, h, palette, dither = false) {
  const out = new Uint8Array(w * h);
  const n = palette.length;
  const nearest = (r, g, b) => {
    let best = 0, bd = Infinity;
    for (let i = 0; i < n; i++) {
      const p = palette[i];
      const dr = r - p[0], dg = g - p[1], db = b - p[2], rm = (r + p[0]) / 512;
      const d = (2 + rm) * dr * dr + 4 * dg * dg + (3 - rm) * db * db;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  };
  if (!dither) {
    // almost every pixel is black or white: those are looked up once
    const black = nearest(0, 0, 0), white = nearest(255, 255, 255);
    for (let i = 0, o = 0; o < out.length; i += 3, o++) {
      const r = rgb[i], g = rgb[i + 1], b = rgb[i + 2];
      const sum = r + g + b;
      out[o] = sum === 765 ? white : sum === 0 ? black : nearest(r, g, b);
    }
    return out;
  }
  // errors of this row and the next, three channels, one pixel of margin on both sides
  let cur = new Float32Array((w + 2) * 3), next = new Float32Array((w + 2) * 3);
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : v);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3, e = (x + 1) * 3;
      const r = clamp(rgb[i] + cur[e]), g = clamp(rgb[i + 1] + cur[e + 1]), b = clamp(rgb[i + 2] + cur[e + 2]);
      const k = nearest(r, g, b);
      out[y * w + x] = k;
      const err = [r - palette[k][0], g - palette[k][1], b - palette[k][2]];
      for (let c = 0; c < 3; c++) {
        const v = err[c];
        if (!v) continue;
        cur[e + 3 + c] += (v * 7) / 16;
        next[e - 3 + c] += (v * 3) / 16;
        next[e + c] += (v * 5) / 16;
        next[e + 3 + c] += v / 16;
      }
    }
    [cur, next] = [next, cur];
    next.fill(0);
  }
  return out;
}

/** Bits per pixel a palette needs, of those the file format has. */
const depthFor = (n, allowed) => allowed.find((b) => 2 ** b >= n);

/** One row of indexes packed at `bits` per pixel, the first pixel in the high bits. */
function packRow(idx, from, w, bits, row, at) {
  if (bits === 8) { row.set(idx.subarray(from, from + w), at); return; }
  const per = 8 / bits;
  for (let x = 0; x < w; x++) row[at + ((x / per) | 0)] |= idx[from + x] << (8 - bits * ((x % per) + 1));
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

const pngChunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'latin1');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

/** PNG of palette indexes: greyscale (1, 2, 4 bits) when the palette is an even grey ramp, else indexed colour. */
export function encodePng(idx, w, h, palette) {
  const n = palette.length;
  const ramp = [2, 4, 16].includes(n) && palette.every((c, i) => c.every((v) => v === Math.round((i * 255) / (n - 1))));
  const bits = depthFor(n, [1, 2, 4, 8]);
  const stride = Math.ceil((w * bits) / 8);
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) packRow(idx, y * w, w, bits, raw, y * (stride + 1) + 1);
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head[8] = bits;
  head[9] = ramp ? 0 : 3;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), pngChunk('IHDR', head),
    ...(ramp ? [] : [pngChunk('PLTE', Buffer.from(palette.flat()))]),
    pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** BMP of palette indexes: 1 or 4 bits with its colour table, or 24 bits (`full`). Rows from the bottom up. */
export function encodeBmp(idx, w, h, palette, { full = false } = {}) {
  const bits = full ? 24 : depthFor(palette.length, [1, 4, 8]);
  const table = full ? 0 : 2 ** bits;
  const stride = Math.ceil((w * bits) / 32) * 4;
  const offset = 54 + table * 4;
  const out = Buffer.alloc(offset + stride * h);
  out.write('BM', 0, 'latin1');
  out.writeUInt32LE(out.length, 2);
  out.writeUInt32LE(offset, 10);
  out.writeUInt32LE(40, 14);
  out.writeInt32LE(w, 18);
  out.writeInt32LE(h, 22);
  out.writeUInt16LE(1, 26);
  out.writeUInt16LE(bits, 28);
  out.writeUInt32LE(stride * h, 34);
  out.writeInt32LE(2835, 38); // 72 dpi
  out.writeInt32LE(2835, 42);
  out.writeUInt32LE(table, 46);
  for (let i = 0; i < table; i++) {
    const c = palette[i] ?? W;
    out.set([c[2], c[1], c[0], 0], 54 + i * 4);
  }
  for (let y = 0; y < h; y++) {
    const at = offset + (h - 1 - y) * stride;
    if (!full) { packRow(idx, y * w, w, bits, out, at); continue; }
    for (let x = 0; x < w; x++) {
      const c = palette[idx[y * w + x]];
      out[at + x * 3] = c[2];
      out[at + x * 3 + 1] = c[1];
      out[at + x * 3 + 2] = c[0];
    }
  }
  return out;
}

/** A photo as the panel can show it: its light spread over the whole range, then dots of the colours there are. */
async function photoPixels(sharp, file, w, h, rotate, palette) {
  let img = sharp(file).resize(w, h, { fit: 'fill' });
  img = isGrey(palette) ? img.greyscale().normalise({ lower: 1, upper: 99 }) : img.normalise({ lower: 1, upper: 99 }).modulate({ saturation: 1.35 });
  if (rotate) img = sharp(await img.png({ compressionLevel: 1 }).toBuffer()).rotate(rotate);
  const { data, info } = await img.removeAlpha().raw().toBuffer({ resolveWithObject: true });
  // (a photo with no colour has one number per pixel)
  const n = info.width * info.height;
  let rgb = data;
  if (info.channels === 1) {
    rgb = Buffer.alloc(n * 3);
    for (let i = 0; i < n; i++) rgb.fill(data[i], i * 3, i * 3 + 3);
  }
  return quantize(rgb, info.width, info.height, palette, true);
}
const isGrey = (palette) => palette.every(([r, g, b]) => r === g && g === b);

/**
 * The picture of a page. `rotate`: degrees clockwise the page is turned, so its size here is already the turned one's.
 * `photo`: the file of the page's photo, cut to its size. Null when sharp is not installed on this server.
 */
export async function renderEink(page, { colors = '2', format = 'png', dither = false, rotate = 0 } = {}, { photo = '' } = {}) {
  const sharp = await loadSharp();
  if (!sharp) return null;
  const palette = PALETTES[colors];
  const solid = (c) => inkFor(c, palette);
  // the drawing is this server's own and its size is checked: nothing for librsvg to refuse
  let img = sharp(Buffer.from(toSvg(page, dither ? undefined : solid, { solid, paper: !photo })), { density: 72 });
  if (!photo) img = img.flatten({ background: '#fff' });
  if (rotate) img = img.rotate(rotate);
  const { data, info } = await (photo ? img.ensureAlpha() : img.removeAlpha()).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
  let idx;
  if (photo) {
    idx = await photoPixels(sharp, photo, page.w, page.h, rotate, palette);
    // the card on the photo keeps its clean letters: a pixel is of one or of the other
    const rgb = Buffer.alloc(info.width * info.height * 3);
    for (let i = 0, o = 0; i < data.length; i += 4, o += 3) { rgb[o] = data[i]; rgb[o + 1] = data[i + 1]; rgb[o + 2] = data[i + 2]; }
    const over = quantize(rgb, info.width, info.height, palette, false);
    for (let i = 0; i < idx.length; i++) if (data[i * 4 + 3] >= 128) idx[i] = over[i];
  } else idx = quantize(data, info.width, info.height, palette, dither);
  const body = format === 'png' ? encodePng(idx, info.width, info.height, palette) : encodeBmp(idx, info.width, info.height, palette, { full: format === 'bmp24' });
  return { body, type: FORMATS[format], width: info.width, height: info.height };
}
