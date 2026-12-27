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
import { gate } from './lib/gate.js';
import { clientBucket } from './lib/net.js';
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
const limited = gate(2);
/** Photos waiting to be cut before the next one is told to come back, in all and of one screen's link. */
const MAX_WAITING = 40;
const MAX_WAITING_EACH = 12;
/**
 * Photos cut for one link (those in the cache are free): so many at once, for a screen that is new or an album it has not
 * shown, and then one every CUT_MS, which is more than a screen with several photo cards goes through.
 */
const CUTS_AT_ONCE = 300;
const CUT_MS = 6000;
/** link → { left, at, waiting }: the cuts it had left at that time */
const askers = new Map();
/** Links remembered before those with nothing to remember are dropped. */
const MANY_LINKS = 500;

/** Too many photos to cut: 503, and come back. */
class Busy extends Error {}

/** Runs `cut` in its turn for `who` (a credential or an address), or refuses it. */
async function inTurn(who, cut) {
  const now = Date.now();
  const leftOf = (x) => Math.min(CUTS_AT_ONCE, x.left + (now - x.at) / CUT_MS);
  let a = askers.get(who);
  if (!a) {
    if (askers.size > MANY_LINKS) for (const [k, x] of askers) if (!x.waiting && leftOf(x) >= CUTS_AT_ONCE) askers.delete(k);
    askers.set(who, a = { left: CUTS_AT_ONCE, at: now, waiting: 0 });
  }
  a.left = leftOf(a);
  a.at = now;
  if (a.left < 1 || a.waiting >= MAX_WAITING_EACH || limited.waiting() >= MAX_WAITING) throw new Busy('too many photos to cut');
  a.left--;
  a.waiting++;
  try {
    return await limited(cut);
  } finally {
    a.waiting--;
  }
}

/** Sizes made to the pixel for one link: every box of its screens. Others get the next of STEPS. */
const SIZES_KEPT = 64;
const SIZE_FORGET_MS = 24 * 3600_000;
const STEPS = [64, 96, 128, 192, 256, 320, 400, 480, 640, 800, 960, 1080, 1280, 1440, 1600, 1920, 2160, 2560, 3200, 3840];
const sizes = new Map(); // link → (`${w}x${h}` → last asked)

/** The size to make for one that `who` asks: the same, or a little larger once it asked for too many different ones. */
export function sizeToMake(w, h, who = '', now = Date.now()) {
  const forget = (mine) => { for (const [x, at] of mine) if (now - at > SIZE_FORGET_MS) mine.delete(x); };
  let mine = sizes.get(who);
  if (!mine) {
    if (sizes.size > MANY_LINKS) for (const [x, theirs] of sizes) { forget(theirs); if (!theirs.size) sizes.delete(x); }
    sizes.set(who, mine = new Map());
  }
  const k = `${w}x${h}`;
  if (!mine.has(k) && mine.size >= SIZES_KEPT) forget(mine);
  if (mine.has(k) || mine.size < SIZES_KEPT) {
    mine.set(k, now);
    return { w, h };
  }
  const up = (v) => STEPS.find((x) => x >= v);
  return { w: up(w), h: up(h) };
}

/** Pixels of a picture that has to be whole in memory (3 to 4 bytes each, and more for a progressive JPEG). */
export const WHOLE_MAX_PIXELS = 60_000_000;
const WHOLE_ALONE_PIXELS = 24_000_000;
const alone = gate(1);

/**
 * Runs `work(info)` on a picture (a path or its bytes) once its header says it fits in memory: a file of a few MB may
 * be a picture of 800 MB. The usual JPEG of a camera is read in rows, up to the 268 million pixels sharp takes.
 */
export async function withPicture(sharp, src, work) {
  const info = await sharp(src, { failOn: 'none' }).metadata();
  const pixels = info.width * info.height;
  const inRows = !info.isProgressive && (info.format === 'jpeg' || (['png', 'tiff'].includes(info.format) && (info.orientation ?? 1) === 1));
  if (inRows) return work(info);
  if (pixels > WHOLE_MAX_PIXELS) throw new Error(`picture too large (${info.width}x${info.height})`);
  return pixels > WHOLE_ALONE_PIXELS ? alone(() => work(info)) : work(info);
}

const inflight = new Map();
let pruneTimer = null;

/**
 * The JPEG of `src` cut to w×h around (fx, fy), from the disk cache or made now. `id` names the photo and its version
 * (a new file, a new focal point: another id); `who`: whose turn it takes. Returns the cached file, or null without sharp.
 */
export async function sizedImage(src, id, w, h, fx = 0.5, fy = 0.5, who = '') {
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
    return inTurn(who, async () => {
      const buf = await withPicture(sharp, src, async (meta) => {
        const W = meta.autoOrient?.width ?? meta.width, H = meta.autoOrient?.height ?? meta.height;
        if (!W || !H) throw new Error('no image size');
        const { crop, out } = coverCrop(W, H, w, h, fx, fy);
        // the whole photo made smaller first and cut afterwards, in two steps: a large JPEG is never opened at its full size
        const all = { w: Math.max(out.w, Math.round((W * out.w) / crop.width)), h: Math.max(out.h, Math.round((H * out.h) / crop.height)) };
        const { data, info } = await sharp(src, { failOn: 'none' }).rotate().resize(all.w, all.h, { fit: 'fill' }).raw().toBuffer({ resolveWithObject: true });
        const left = Math.min(all.w - out.w, Math.round((crop.left * out.w) / crop.width)), top = Math.min(all.h - out.h, Math.round((crop.top * out.h) / crop.height));
        return sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } }).extract({ left, top, width: out.w, height: out.h })
          .jpeg({ quality: SIZED_QUALITY, progressive: true }).toBuffer();
      });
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
  // the link, device or, in open mode, the address it comes from
  const who = res.req?.displayAccess?.credHash?.toString('hex') || (res.req ? clientBucket(res.req) : '');
  const { w, h } = sizeToMake(size.w, size.h, who);
  try {
    file = await sizedImage(src, id, w, h, f.focusX, f.focusY, who);
  } catch (err) {
    if (err instanceof Busy) return void res.status(503).set({ 'cache-control': 'no-store', 'retry-after': '5' }).type('text/plain').send('too many photos to cut, try again');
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
    const { data, info } = await limited(() => withPicture(sharp, src, () => sharp(src, { failOn: 'none' }).rotate().resize(TONE_W, TONE_H, { fit: 'fill' })
      .removeAlpha().raw().toBuffer({ resolveWithObject: true })));
    const s = sampleStats(data, info.width, info.height, info.channels);
    const r3 = (v) => Math.round(v * 1000) / 1000;
    return { tone: r3(s.tone), toneTop: r3(s.toneTop), rgb: s.rgb };
  } catch {
    return null;
  }
}

/** Tests only: forget the sizes and who asked for them. */
export const _resetSizes = () => { sizes.clear(); askers.clear(); };
