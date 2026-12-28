// The photo of the "Photo frame" design: one of the screen's own (its background, with the special ones of the day), the
// same until the panel is due to ask again, so an image asked twice is the same image.
import fs from 'node:fs';
import path from 'node:path';
import { paths } from '../store.js';
import { photoBatch, readMeta } from '../photos.js';
import { activeBackgroundRule } from '../photoRules.js';
import { cachedImage } from '../immich.js';
import { folderFile } from '../photoFolders.js';
import { requestBuffer } from '../lib/http.js';
import { hash } from '../lib/text.js';

const STOCK_MAX = 12 * 1024 * 1024;
/** Tried when a photo cannot be read (deleted meanwhile, a server that is off). */
const TRIES = 3;
/** screen id → { slot, sig, photo: Promise }: one each, a stock photo with its bytes */
const chosen = new Map();

/** Where the picture of one photo of a batch is: { id, src: file or bytes, fx, fy }. Throws when it cannot be read. */
async function open(photo) {
  const focus = { fx: photo.focusX ?? 0.5, fy: photo.focusY ?? 0.5 };
  if (photo.source === 'gallery') {
    const file = path.join(paths.photos, photo.file);
    const st = fs.statSync(file);
    const m = readMeta()[photo.file] ?? {};
    return { id: hash(['gallery', photo.file, st.size, Math.round(st.mtimeMs)], 16), src: file, fx: m.focusX ?? 0.5, fy: m.focusY ?? 0.5 };
  }
  if (photo.source === 'immich') {
    const v = new URL(photo.url, 'http://x').searchParams.get('v');
    return { id: hash(['immich', photo.id, v], 16), src: (await cachedImage(photo.id, v)).file, ...focus };
  }
  if (photo.source === 'folder') return { id: hash(['folder', photo.url], 16), src: (await folderFile(photo.id)).file, ...focus };
  const src = await getStock(photo.url);
  return { id: hash(['stock', photo.url], 16), src, ...focus };
}

/** A stock photo's bytes. Its server answers with the address of the file, on its own domain. */
async function stock(url) {
  let at = new URL(url);
  for (let hop = 0; hop < 3; hop++) {
    if (at.protocol !== 'https:' || !(at.hostname === 'picsum.photos' || at.hostname.endsWith('.picsum.photos'))) break;
    const r = await requestBuffer(at.href, { maxBytes: STOCK_MAX, timeout: 10_000 });
    if (r.status === 200) return r.buffer;
    if (r.status < 300 || r.status >= 400 || !r.headers.location) break;
    at = new URL(r.headers.location, at);
  }
  throw new Error('no stock photo');
}

let getStock = stock;
/** Tests: stock photos without the network. */
export const _setStock = (fn) => { getStock = fn ?? stock; };

/** The photo `screen` shows now, or null. `everyMs`: how long it stays; `hide`: stock photos only (private mode). */
export async function einkPhoto(cfg, screen, { now = new Date(), everyMs, hide = false }) {
  const slot = Math.floor(now.getTime() / everyMs);
  const rule = hide ? null : await activeBackgroundRule(cfg, screen, now, screen.background.rules);
  const sig = hash([screen.background, rule?.id ?? '', hide], 16);
  const was = chosen.get(screen.id);
  if (was?.slot === slot && was.sig === sig) return was.photo;
  const photo = pick(screen, rule, hide);
  chosen.set(screen.id, { slot, sig, photo });
  if (!(await photo)) chosen.delete(screen.id);
  return photo;
}

async function pick(screen, rule, hide) {
  const bg = hide ? { ...screen.background, source: 'stock' } : screen.background;
  try {
    // one at a time, so photos in order are not skipped
    for (let i = 0; i < TRIES; i++) {
      const { photos } = await photoBatch(1, bg, { key: `${screen.id}|eink${hide ? '|private' : ''}`, rule, stills: true });
      const p = photos.find((x) => x.source !== 'folder' || x.url.startsWith('/media/folders/'));
      if (!p) return null;
      try { return await open(p); } catch (err) { console.warn('[eink] photo failed:', err.message); }
    }
  } catch (err) { console.warn('[eink] no photo:', err.message); }
  return null;
}

/** Forget the photo of a screen that is gone, or of all (tests). */
export const forgetEinkPhoto = (id) => (id ? chosen.delete(id) : chosen.clear());
