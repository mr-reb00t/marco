// Image work on the server, with sharp (an optional dependency):
//   - photos cut to a size: GET /media/photos/<file>?w=&h= and GET /media/immich/<id>?w=&h= (a TV or a Raspberry Pi
//     gets a JPEG of the size it shows instead of decoding a 12 MP original), cached on disk in data/cache/sized/
//     up to MARCO_SIZED_CACHE_MB (default 300), least recently used first out;
//   - the light and colour of a photo (core/photoTone.js) for GET /api/photos, measured once per photo.
// Without sharp (not installed for the platform) nothing here runs: ?w=&h= serve the photo as it is and the photos
// carry no tone.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { paths, writeFileAtomic } from './store.js';
import { TONE_H, TONE_W, sampleStats } from './core/photoTone.js';

let sharpLoad = null;
/** sharp, or null when it cannot be loaded here. */
export function loadSharp() {
  sharpLoad ??= import('sharp').then(
    (m) => {
      const s = m.default;
      // a display server: no memory kept for libvips' operation cache
      s.cache(false);
      return s;
    },
    (err) => {
      console.warn('[images] sharp unavailable, photos are served as they are:', err.message);
      return null;
    },
  );
  return sharpLoad;
}

// ---------------------------------------------------------------------------------------------- sizes

export const SIZE_MIN = 64;
export const SIZE_MAX = 3840;
/** JPEG quality of a photo cut to size. */
export const SIZED_QUALITY = 82;

/**
 * The size asked in a query: null when it asks none (no w and no h), { w, h } for two whole numbers from SIZE_MIN to
 * SIZE_MAX, 'bad' for anything else (one of them only, not a number, out of range, given twice).
 */
export function parseSize(q = {}) {
  if (q.w === undefined && q.h === undefined) return null;
  const n = (v) => (typeof v === 'string' && /^\d{1,4}$/.test(v) ? Number(v) : NaN);
  const w = n(q.w), h = n(q.h);
  const ok = (v) => v >= SIZE_MIN && v <= SIZE_MAX;
  return ok(w) && ok(h) ? { w, h } : 'bad';
}

/**
 * The cover crop of a W×H photo for a w×h box, kept around the focal point (fx, fy: 0..1 from the top left; the
 * centre without one) and moved inside the photo at its edges. `out` is w×h, or smaller with the same shape when the
 * photo has fewer pixels than that (never enlarged).
 */
export function coverCrop(W, H, w, h, fx = 0.5, fy = 0.5) {
  let cw, ch;
  if (W / H > w / h) {
    ch = H;
    cw = Math.max(1, Math.min(W, Math.round((H * w) / h)));
  } else {
    cw = W;
    ch = Math.max(1, Math.min(H, Math.round((W * h) / w)));
  }
  const at = (f, size, span) => Math.min(size - span, Math.max(0, Math.round(f * size - span / 2)));
  const crop = { left: at(fx, W, cw), top: at(fy, H, ch), width: cw, height: ch };
  const out = cw >= w ? { w, h } : { w: cw, h: ch };
  return { crop, out };
}

const sizedDir = () => path.join(paths.cache, 'sized');
export const sizedLimitBytes = (env = process.env) => {
  const mb = Number(env.MARCO_SIZED_CACHE_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : 300) * 1024 * 1024;
};

// one photo is cut at a time per request burst: a TV asks for a few at once, a Pi has little memory
const MAX_JOBS = 2;
let jobs = 0;
const queue = [];
async function limited(fn) {
  while (jobs >= MAX_JOBS) await new Promise((r) => queue.push(r));
  jobs++;
  try {
    return await fn();
  } finally {
    jobs--;
    queue.shift()?.();
  }
}

const inflight = new Map();
let pruneTimer = null;

/**
 * The JPEG of `src` cut to w×h around (fx, fy), from the disk cache or made now. `id` names the photo and its version
 * (a new file, a new focal point: another id). Returns the cached file, or null without sharp.
 */
export async function sizedImage(src, id, w, h, fx = 0.5, fy = 0.5) {
  const key = crypto.createHash('sha256').update(`${id}|${w}x${h}|${fx},${fy}`).digest('hex').slice(0, 32);
  const file = path.join(sizedDir(), `${key}.jpg`);
  if (fs.existsSync(file)) {
    const now = new Date();
    try { fs.utimesSync(file, now, now); } catch { /* LRU only */ }
    return file;
  }
  if (inflight.has(key)) return inflight.get(key);
  const p = (async () => {
    const sharp = await loadSharp();
    if (!sharp) return null;
    return limited(async () => {
      const meta = await sharp(src, { failOn: 'none' }).metadata();
      const W = meta.autoOrient?.width ?? meta.width, H = meta.autoOrient?.height ?? meta.height;
      if (!W || !H) throw new Error('no image size');
      const { crop, out } = coverCrop(W, H, w, h, fx, fy);
      const buf = await sharp(src, { failOn: 'none' }).rotate().extract(crop).resize(out.w, out.h, { fit: 'fill' })
        .jpeg({ quality: SIZED_QUALITY, progressive: true }).toBuffer();
      fs.mkdirSync(sizedDir(), { recursive: true });
      writeFileAtomic(file, buf);
      if (!pruneTimer) {
        pruneTimer = setTimeout(() => {
          pruneTimer = null;
          try { pruneSized(); } catch { /* ignore */ }
        }, 30_000);
        pruneTimer.unref?.();
      }
      return file;
    });
  })().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

function sizedFiles() {
  let names = [];
  try { names = fs.readdirSync(sizedDir()); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!name.endsWith('.jpg')) continue;
    try {
      const st = fs.statSync(path.join(sizedDir(), name));
      if (st.isFile()) out.push({ name, size: st.size, mtime: st.mtimeMs });
    } catch { /* removed meanwhile */ }
  }
  return out;
}

/** Remove the least recently used cut photos until the cache fits `max` bytes. Returns the bytes removed. */
export function pruneSized(max = sizedLimitBytes()) {
  const files = sizedFiles().sort((a, b) => a.mtime - b.mtime);
  let total = files.reduce((n, f) => n + f.size, 0);
  let freed = 0;
  for (const f of files) {
    if (total <= max) break;
    try {
      fs.rmSync(path.join(sizedDir(), f.name), { force: true });
      total -= f.size;
      freed += f.size;
    } catch { /* ignore */ }
  }
  return freed;
}

/** The 400 answer to a ?w=&h= that is not a size (parseSize 'bad'). */
export function badSize(res) {
  return res.status(400).set('cache-control', 'no-store').type('text/plain').send(`w and h: whole numbers from ${SIZE_MIN} to ${SIZE_MAX}`);
}

/**
 * Serve `src` cut to `size` (parseSize), or call `plain()` (the photo as it is) when sharp is missing or cannot read
 * it. `id`: the photo and its version; `focus`: { focusX, focusY } or null. Cache-Control is the caller's.
 */
export async function sendSized(res, src, id, size, focus, plain) {
  const unit = (v) => typeof v === 'number' && v >= 0 && v <= 1;
  const f = focus && unit(focus.focusX) && unit(focus.focusY) ? focus : { focusX: 0.5, focusY: 0.5 };
  let file = null;
  try {
    file = await sizedImage(src, id, size.w, size.h, f.focusX, f.focusY);
  } catch (err) {
    console.warn('[images] cut to size failed:', err.message);
  }
  if (!file) return plain();
  res.type('image/jpeg');
  res.sendFile(file, (err) => { if (err && !res.headersSent) plain(); });
}

// ---------------------------------------------------------------------------------------------- light and colour

/** { tone, toneTop, rgb } of an image file (core/photoTone.js, rounded), or null without sharp or when unreadable. */
export async function toneStatsOf(src) {
  const sharp = await loadSharp();
  if (!sharp) return null;
  try {
    const { data, info } = await limited(() => sharp(src, { failOn: 'none' }).rotate().resize(TONE_W, TONE_H, { fit: 'fill' })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true }));
    const s = sampleStats(data, info.width, info.height, info.channels);
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return { tone: r3(s.tone), toneTop: r3(s.toneTop), rgb: s.rgb };
  } catch {
    return null;
  }
}
