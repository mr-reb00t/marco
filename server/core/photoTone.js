// How light and busy a photo is and its main colour, from a small sample of it (48×32 pixels, the whole photo
// squeezed in). The display measures it in the browser (web/display/widgets/photos.ts applyTone) and the server once
// per photo for GET /api/photos (server/imageOps.js), with this same code, so both give the same numbers.
// Pure: no DOM, no Node module.

/** Size of the sample, in pixels. */
export const TONE_W = 48;
export const TONE_H = 32;

/**
 * Tone of the rows y0..y1 (fractions of the height) of a sample: 0 = dark and calm, 1 = bright and busy (the
 * --tone-top / --tone-bottom measure of the display). `px` holds `ch` bytes per pixel (3 RGB or 4 RGBA).
 */
export function regionTone(px, w, h, ch, y0, y1) {
  let sum = 0, sq = 0, n = 0;
  for (let y = Math.floor(y0 * h); y < Math.ceil(y1 * h); y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * ch;
      const l = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      sum += l; sq += l * l; n++;
    }
  }
  if (!n) return 0.5;
  const mean = sum / n, std = Math.sqrt(Math.max(0, sq / n - mean * mean));
  const bright = Math.min(1, Math.max(0, (mean - 0.18) / 0.5));
  const busy = Math.min(1, std / 0.22);
  return Math.min(1, bright * 0.75 + busy * 0.35);
}

/** The colour of the whole sample weighted by saturation: the dominant hue, not the grey average of everything. */
export function dominantRgb(px, ch) {
  let wr = 0, wg = 0, wb = 0, ws = 0;
  for (let i = 0; i + 2 < px.length; i += ch) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const w = 0.05 + (mx ? (mx - mn) / mx : 0) * Math.min(1, mx / 96);
    wr += r * w; wg += g * w; wb += b * w; ws += w;
  }
  return ws ? [Math.round(wr / ws), Math.round(wg / ws), Math.round(wb / ws)] : [0, 0, 0];
}

/**
 * Everything the display reads from a sample: `tone` (the bottom half, --tone-bottom), `toneTop` (the top 40 %,
 * --tone-top) and `rgb` (dominantRgb).
 */
export function sampleStats(px, w, h, ch) {
  return { tone: regionTone(px, w, h, ch, 0.5, 1), toneTop: regionTone(px, w, h, ch, 0, 0.4), rgb: dominantRgb(px, ch) };
}

const unit = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const byte = (v) => Number.isInteger(v) && v >= 0 && v <= 255;

/** `{ tone, toneTop, rgb }` when `v` holds all three in range (what a photo of GET /api/photos may carry), else null. */
export function validStats(v) {
  if (!v || typeof v !== 'object') return null;
  const { tone, toneTop, rgb } = v;
  if (!unit(tone) || !unit(toneTop) || !Array.isArray(rgb) || rgb.length !== 3 || !rgb.every(byte)) return null;
  return { tone, toneTop, rgb: [rgb[0], rgb[1], rgb[2]] };
}
