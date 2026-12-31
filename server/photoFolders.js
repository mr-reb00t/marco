// Photos from a folder of this machine (a mounted NAS, a disk, a Docker volume) or of a WebDAV server (Nextcloud,
// Synology, QNAP), as another photo source next to the gallery and Immich. See docs/ARCHITECTURE.md ("Photo folders").
//
// - Marco only reads: nothing here writes, renames or deletes in a folder.
// - A local folder must be inside a root the owner allows (MARCO_PHOTO_ROOTS, or the folder Marco's data is in). Links
//   are resolved before that check and are not followed while reading the list, so none leads out of it.
// - The list of files (path, size, date) is read every few hours and kept in data/folders/. A photo itself is only read
//   when it is about to be shown: turned upright, made smaller and stored without its metadata (data/folders/cache/, the
//   least recently used go first), with the day it was taken, its light and colour and where its subject is.
// - Displays name a photo by a hash. They never get a path, a host or a password.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { events, getConfig, getSecrets, paths, updateSecrets, writeFileAtomic } from './store.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { VIDEO_KEEP_SEC, mediaCache, mediaScreens } from './displayAccess.js';
import { badSize, loadSharp, parseSize, sendSized, toneStatsOf, withPicture } from './imageOps.js';
import { gate } from './lib/gate.js';
import { FolderError, davClient } from './webdav.js';
import { screenPhotoBlocks } from './core/screens.js';
import { rulesFolderPicks } from './core/photoSource.js';
import { clipFor, wantsLive, wantsStills, wantsVideos } from './core/clipsCore.js';
import { originOf } from './core/lib/url.js';
import { FOLDER_PHOTO_RE, RESCAN_DEFAULT, cleanSub, folderTree, inSub, isClipFile, pairClips, passwordFor, photoKind, skipDir } from './core/folderCore.js';
import { proxyVideo, rangeOf } from './lib/videoProxy.js';
import { exifDateTaken, fileNameDate, jpegDateTaken } from './core/photoDate.js';
import { sniffImage, stripImageMetadata } from './core/imageInfo.js';
import { SALIENCY_SIZE, saliencyPoint } from './core/saliency.js';
import { validStats } from './core/photoTone.js';

export { FolderError };

export const FOLDER_LIMITS = Object.freeze({
  /** photos of one folder, directories read, and how deep */
  files: 50_000, dirs: 10_000, depth: 16,
  /** received for the lists of one WebDAV folder (5000 directories of 100 photos are about 250 MB) */
  listBytes: 1024 * 1024 * 1024,
  /** a larger file is left out */
  fileBytes: 80 * 1024 * 1024,
  /** long side of the photo as it is stored for the screens */
  side: 2560,
});
const FAIL_TTL = 60_000;
const PREPARE_AT_ONCE = 2;
const META_MAX = 20_000;
const CHECK_EVERY = 5 * 60_000;

const dir = (...p) => path.join(paths.data, 'folders', ...p);
const hash = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
const folders = (cfg = getConfig()) => cfg?.photoFolders ?? [];
const findFolder = (id) => folders().find((f) => f.id === id) ?? null;

// ---------------------------------------------------------------- where local folders may be

const real = (p) => { try { return fs.realpathSync(p); } catch { return ''; } };
const within = (p, root) => p === root || p.startsWith(root.endsWith(path.sep) ? root : root + path.sep);

/**
 * The folders a local photo folder may be in or be: MARCO_PHOTO_ROOTS (separated by ":" or ","), and the one that holds
 * Marco's data folder, unless that is the whole disk (as in the Docker image, where it is /data).
 */
export function photoRoots(env = process.env) {
  const listed = String(env.MARCO_PHOTO_ROOTS || '').split(process.platform === 'win32' ? /[;,]/ : /[:,]/).map((s) => s.trim()).filter((s) => path.isAbsolute(s));
  const parent = path.dirname(real(paths.data) || paths.data);
  const all = [...listed.map(real), parent === path.parse(parent).root ? '' : parent].filter((p) => p && p !== path.parse(p).root);
  return [...new Set(all)];
}

/** The real path of a local folder, checked against the roots. Throws not_found, not_allowed or denied. */
export function localRoot(p) {
  if (typeof p !== 'string' || !path.isAbsolute(p)) throw new FolderError('not_found');
  const at = real(p);
  // the same answer for a folder that is not there and one that may not be used, so nothing is learnt about the disk
  if (!at || !photoRoots().some((r) => within(at, r)) || within(at, real(paths.data) || paths.data)) throw new FolderError('not_allowed');
  try {
    if (!fs.statSync(at).isDirectory()) throw new FolderError('not_allowed');
    fs.accessSync(at, fs.constants.R_OK | fs.constants.X_OK);
  } catch (err) {
    throw err instanceof FolderError ? err : new FolderError('denied');
  }
  return at;
}

/** The folders one can pick in the admin: the roots, or what is inside `p`. */
export function browse(p) {
  if (!p) return { path: '', parent: null, dirs: photoRoots().map((r) => ({ name: r, path: r })) };
  const at = localRoot(p);
  const data = real(paths.data);
  let list;
  try { list = fs.readdirSync(at, { withFileTypes: true }); } catch { throw new FolderError('denied'); }
  const dirs = list.filter((e) => e.isDirectory() && !skipDir(e.name)).map((e) => ({ name: e.name, path: path.join(at, e.name) }))
    .filter((d) => d.path !== data).sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })).slice(0, 500);
  const up = path.dirname(at);
  return { path: at, parent: photoRoots().some((r) => within(up, r)) ? up : '', dirs, photos: list.filter((e) => e.isFile() && photoKind(e.name)).length };
}

// ---------------------------------------------------------------- reading the list of files

/** Entries directly inside `rel`: { rel, dir, size, mtime }. Links and what is not a file or a folder are left out. */
async function listLocal(root, rel, data) {
  const at = path.join(root, rel);
  let list;
  try { list = await fs.promises.readdir(at, { withFileTypes: true }); } catch (err) {
    if (!rel) throw new FolderError(err.code === 'EACCES' ? 'denied' : 'not_found');
    return []; // one folder that cannot be read does not hide the others
  }
  const out = [];
  const files = [];
  for (const e of list) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) { if (path.join(at, e.name) !== data) out.push({ rel: r, dir: true }); } else if (e.isFile() && (photoKind(e.name) || isClipFile(e.name))) files.push(r);
  }
  for (let i = 0; i < files.length; i += 32) {
    const st = await Promise.all(files.slice(i, i + 32).map((r) => fs.promises.lstat(path.join(root, r)).catch(() => null)));
    st.forEach((s, k) => { if (s?.isFile()) out.push({ rel: files[i + k], dir: false, size: s.size, mtime: Math.round(s.mtimeMs) }); });
  }
  return out;
}

const clientOf = (f, password = passwordFor(getSecrets().photoFolders?.[f.id], f)) => davClient({ url: f.url, user: f.user, password, insecureTls: f.insecureTls === true });

/** A function that lists one directory of the folder. */
function listerOf(f) {
  if (f.type === 'webdav') {
    const c = clientOf(f);
    return Object.assign((rel) => c.list(rel), { received: c.received });
  }
  const root = localRoot(f.path);
  const data = real(paths.data);
  return (rel) => listLocal(root, rel, data);
}

/** This server's sharp opens HEIC (the ready-made one does not: the format is patented). */
export async function heicReadable() {
  const sharp = await loadSharp();
  return Boolean(sharp?.format?.heif?.input?.fileSuffix?.some((s) => /hei[cf]/.test(s)));
}

/**
 * Every photo under a folder: { items: [{ p, s, m, c? }], videos: [{ p, s, m }], skipped: { heic, large, format }, partial }.
 * `c`: the clip of a Live Photo, { p, s, m } (core pairClips). `partial`: a limit was reached, or a directory could not be
 * read.
 */
async function readTree(f) {
  const list = listerOf(f);
  const [sharp, heic] = await Promise.all([loadSharp(), heicReadable()]);
  const items = [];
  const videos = [];
  const skipped = { heic: 0, large: 0, format: 0 };
  let partial = false;
  let dirs = 1;
  let level = [''];
  for (let depth = 0; level.length; depth++) {
    const next = [];
    for (let i = 0; i < level.length; i += 3) {
      if ((list.received?.() ?? 0) > FOLDER_LIMITS.listBytes) return { items, videos, skipped, partial: true };
      const got = await Promise.all(level.slice(i, i + 3).map((rel) => list(rel).catch((err) => {
        // the folder itself, or the server gone half way: keep the list there was. One closed directory: go on.
        if (!rel || !['denied', 'not_found', 'too_large'].includes(err.code)) throw err;
        partial = true;
        return [];
      })));
      const live = new Map();
      for (const one of got) {
        const pairs = pairClips(one.filter((e) => !e.dir));
        for (const [rel, clip] of pairs.live) live.set(rel, clip);
        for (const e of pairs.videos) if (videos.length < FOLDER_LIMITS.files) videos.push({ p: e.rel, s: e.size, m: e.mtime });
      }
      for (const e of got.flat()) {
        const name = e.rel.slice(e.rel.lastIndexOf('/') + 1);
        if (e.dir) {
          if (skipDir(name)) continue;
          if (dirs >= FOLDER_LIMITS.dirs || depth + 1 >= FOLDER_LIMITS.depth) { partial = true; continue; }
          dirs++;
          next.push(e.rel);
          continue;
        }
        const kind = photoKind(name);
        if (!kind) continue;
        if (kind === 'heic' && !heic) skipped.heic++;
        else if (kind === 'extra' && !sharp) skipped.format++;
        else if (e.size > FOLDER_LIMITS.fileBytes) skipped.large++;
        else if (items.length >= FOLDER_LIMITS.files) partial = true;
        else {
          const c = live.get(e.rel);
          items.push({ p: e.rel, s: e.size, m: e.mtime, ...(c ? { c: { p: c.rel, s: c.size, m: c.mtime } } : {}) });
        }
      }
    }
    level = next;
  }
  return { items, videos, skipped, partial };
}

/** folder id → { sig, items, byId, videos, clips, skipped, partial, at, failAt, error, running } */
const indexes = new Map();
const sigOf = (f) => hash(f.type === 'webdav' ? `webdav|${f.url}|${f.user}` : `local|${f.path}`, 16);
const indexFile = (id) => dir(`${id}.json`);

function setItems(e, f, { items, videos = [], skipped, partial, at }) {
  const item = (x) => {
    const id = hash(`${e.sig}|${f.id}|${x.p}`, 24);
    const v = hash(`${x.s}|${x.m}`, 8);
    // the day in the name of the file, else its date, until the photo itself has been read
    return { id, v, p: x.p, s: x.s, m: x.m, name: x.p, t: fileNameDate(x.p) || new Date(x.m || 0).toISOString() };
  };
  // the videos that may be asked for by their address: those of their own, and the clips of Live Photos
  e.clips = new Map();
  e.videos = videos.map((x) => ({ ...item(x), video: true }));
  for (const it of e.videos) e.clips.set(it.id, it);
  e.items = items.map((x) => {
    const it = item(x);
    if (x.c) {
      it.c = item(x.c);
      e.clips.set(it.c.id, it.c);
    }
    return it;
  });
  e.byId = new Map(e.items.map((x) => [x.id, x]));
  Object.assign(e, { skipped, partial, at });
}

function indexOf(f) {
  const sig = sigOf(f);
  let e = indexes.get(f.id);
  if (e?.sig === sig) return e;
  e = { sig, items: [], byId: new Map(), videos: [], clips: new Map(), skipped: { heic: 0, large: 0, format: 0 }, partial: false, at: 0, failAt: 0, error: null, running: null };
  indexes.set(f.id, e);
  try {
    const d = JSON.parse(fs.readFileSync(indexFile(f.id), 'utf8'));
    if (d?.sig === sig && Array.isArray(d.items)) setItems(e, f, d);
  } catch { /* not read yet */ }
  return e;
}

/** Read the list of files of a folder now (one reading at a time). Resolves its index, also when it failed. */
export function scan(f) {
  const e = indexOf(f);
  if (e.running) return e.running;
  e.running = readTree(f).then((r) => {
    if (indexes.get(f.id) !== e) return e; // another address meanwhile
    const had = e.items.length + e.videos.length;
    setItems(e, f, { ...r, at: Date.now() });
    Object.assign(e, { failAt: 0, error: null });
    try {
      fs.mkdirSync(dir(), { recursive: true });
      writeFileAtomic(indexFile(f.id), JSON.stringify({ sig: e.sig, at: e.at, skipped: e.skipped, partial: e.partial, items: r.items, videos: r.videos }));
    } catch (err) { console.warn('[folders] list not saved:', err.message); }
    if (!had && e.items.length + e.videos.length) publish('photos', {});
    return e;
  }, (err) => {
    // the photos read before keep showing: a NAS that sleeps is not an empty folder
    e.failAt = Date.now();
    e.error = err instanceof FolderError ? err.code : 'unreachable';
    console.warn(`[folders] ${f.id}: ${e.error}`);
    return e;
  }).finally(() => { e.running = null; });
  return e.running;
}

const due = (f, e, now = Date.now()) => now - e.at >= (f.rescanHours ?? RESCAN_DEFAULT) * 3600_000 && now - e.failAt >= FAIL_TTL;

let timer = null;
/** Read again, every few hours, the folders some screen plays. */
export function startPhotoFolders() {
  timer ??= setInterval(() => {
    const used = new Set(picksInUse().map((x) => x.pick.id));
    for (const f of folders()) if (used.has(f.id) && due(f, indexOf(f))) scan(f);
  }, CHECK_EVERY);
  timer.unref?.();
}
export function stopPhotoFolders() {
  if (timer) clearInterval(timer);
  timer = null;
}

// ---------------------------------------------------------------- what a photo is, once read

let meta = null;
let metaTimer = null;
const metaFile = () => dir('meta.json');
const keyOf = (it) => `${it.id}-${it.v}`;

/** `<id>-<v>` → { t?, x?, y?, tone?, bad? } */
function metaStore() {
  if (meta) return meta;
  meta = new Map();
  try {
    for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(metaFile(), 'utf8')))) if (/^[0-9a-f]{24}-[0-9a-f]{8}$/.test(k) && v && typeof v === 'object') meta.set(k, v);
  } catch { /* none yet */ }
  return meta;
}
function remember(it, v) {
  const m = metaStore();
  m.set(keyOf(it), v);
  while (m.size > META_MAX) m.delete(m.keys().next().value);
  if (metaTimer) return;
  metaTimer = setTimeout(() => {
    metaTimer = null;
    try {
      fs.mkdirSync(dir(), { recursive: true });
      writeFileAtomic(metaFile(), JSON.stringify(Object.fromEntries(metaStore())));
    } catch (err) { console.warn('[folders] photo data not saved:', err.message); }
  }, 5000);
  metaTimer.unref?.();
}

// ---------------------------------------------------------------- reading and storing a photo

const cacheDir = () => dir('cache');
export const cacheLimitBytes = (env = process.env) => {
  const mb = Number(env.MARCO_FOLDER_CACHE_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : 500) * 1024 * 1024;
};
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

/** A file of a local folder, opened and checked again: no link, still inside the folder. */
async function openLocal(f, it) {
  const root = localRoot(f.path);
  const file = path.join(root, it.p);
  if (path.dirname(file) !== real(path.dirname(file)) || !within(file, root)) throw new FolderError('not_allowed');
  let fd;
  try {
    fd = await fs.promises.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
    if (!(await fd.stat()).isFile()) throw new FolderError('not_allowed');
    return fd;
  } catch (err) {
    await fd?.close();
    throw err instanceof FolderError ? err : new FolderError(err.code === 'ENOENT' ? 'not_found' : 'denied', err.message);
  }
}
async function readLocal(f, it) {
  const fd = await openLocal(f, it);
  try {
    if ((await fd.stat()).size > FOLDER_LIMITS.fileBytes) throw new FolderError('too_large');
    return await fd.readFile();
  } finally {
    await fd.close();
  }
}

const readPhoto = (f, it) => (f.type === 'webdav' ? clientOf(f).read(it.p, FOLDER_LIMITS.fileBytes) : readLocal(f, it));

/** Turned upright and small enough, without metadata: { body, ext, t, x, y }. Throws 'unreadable'. */
async function develop(buf) {
  const sharp = await loadSharp();
  if (!sharp) {
    const mime = sniffImage(buf);
    const out = mime ? stripImageMetadata(buf, mime) : null;
    if (!out) throw new FolderError('unreadable');
    return { body: out, ext: { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[mime], t: jpegDateTaken(buf) };
  }
  try {
    const { side } = FOLDER_LIMITS;
    const [info, body] = await withPicture(sharp, buf, async (meta) => [meta, await sharp(buf, { failOn: 'none' }).rotate()
      .resize(side, side, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: 84, progressive: true }).toBuffer()]);
    const px = await sharp(body).resize(SALIENCY_SIZE, SALIENCY_SIZE, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
    const { focusX, focusY } = saliencyPoint(px, 3);
    return { body, ext: 'jpg', t: info.exif ? exifDateTaken(info.exif) : '', x: focusX, y: focusY };
  } catch {
    throw new FolderError('unreadable');
  }
}

const inflight = new Map();
const limited = gate(PREPARE_AT_ONCE);

function cached(it) {
  for (const ext of Object.keys(TYPES)) {
    const file = path.join(cacheDir(), `${keyOf(it)}.${ext}`);
    if (fs.existsSync(file)) return { file, type: TYPES[ext] };
  }
  return null;
}

let pruneTimer = null;
/** The stored copy of a photo of folder `f`, read from the folder the first time. */
export function prepare(f, it) {
  const hit = cached(it);
  if (hit) {
    const now = new Date();
    try { fs.utimesSync(hit.file, now, now); } catch { /* order of use only */ }
    return Promise.resolve(hit);
  }
  const k = keyOf(it);
  if (inflight.has(k)) return inflight.get(k);
  const p = limited(async () => {
    const buf = await readPhoto(f, it);
    let r;
    try { r = await develop(buf); } catch (err) {
      remember(it, { bad: true }); // not picked again until the file changes
      throw err;
    }
    fs.mkdirSync(cacheDir(), { recursive: true });
    const file = path.join(cacheDir(), `${k}.${r.ext}`);
    writeFileAtomic(file, r.body);
    remember(it, { ...(r.t ? { t: r.t } : {}), ...(r.x !== undefined ? { x: r.x, y: r.y } : {}), ...(await toneStatsOf(file).then((tone) => (tone ? { tone } : {}))) });
    pruneTimer ??= setTimeout(() => { pruneTimer = null; try { pruneCache(); } catch { /* ignore */ } }, 30_000);
    pruneTimer.unref?.();
    return { file, type: TYPES[r.ext] };
  }).finally(() => inflight.delete(k));
  inflight.set(k, p);
  return p;
}

function cacheFiles() {
  let names = [];
  try { names = fs.readdirSync(cacheDir()); } catch { return []; }
  return names.filter((n) => !n.includes('.tmp')).flatMap((name) => {
    try {
      const st = fs.statSync(path.join(cacheDir(), name));
      return st.isFile() ? [{ name, size: st.size, at: st.mtimeMs }] : [];
    } catch { return []; }
  });
}
export const cacheStats = () => { const l = cacheFiles(); return { files: l.length, bytes: l.reduce((n, x) => n + x.size, 0) }; };

/** Delete the stored copies used longest ago until they fit `max` bytes. Returns the bytes freed. */
export function pruneCache(max = cacheLimitBytes()) {
  const list = cacheFiles().sort((a, b) => a.at - b.at);
  let total = list.reduce((n, x) => n + x.size, 0);
  let freed = 0;
  for (const x of list) {
    if (total <= max) break;
    try {
      fs.rmSync(path.join(cacheDir(), x.name), { force: true });
      total -= x.size;
      freed += x.size;
    } catch { /* ignore */ }
  }
  return freed;
}
export function clearCache() {
  const { bytes } = cacheStats();
  fs.rmSync(cacheDir(), { recursive: true, force: true });
  return bytes;
}

// ---------------------------------------------------------------- the photos of a screen

/** The folders in use: [{ pick: { id, sub }, screenId, clips }], those of special backgrounds and of cards included. */
function picksInUse(cfg = getConfig()) {
  const out = [];
  for (const sc of cfg?.screens ?? []) {
    for (const { block: b } of screenPhotoBlocks(sc)) {
      for (const { clips, ...pick } of rulesFolderPicks(b?.rules)) out.push({ pick, screenId: sc.id, clips });
      if (b?.source === 'folder') for (const pick of b.folders ?? []) out.push({ pick, screenId: sc.id, clips: b.clips });
    }
  }
  return out;
}

/**
 * Photos of a selection [{ id, sub }], doubles out: [{ id, v, t, name }]. A folder never read is read now. `clips`
 * (core/clipsCore.js): its videos too, or only them (`video`).
 */
export async function folderItems(picks, clips) {
  const out = new Map();
  const list = (picks ?? []).map((k) => ({ ...k, f: findFolder(k.id) })).filter((k) => k.f);
  await Promise.all([...new Set(list.map((k) => k.f))].map((f) => {
    const e = indexOf(f);
    if (!e.at) return Date.now() - e.failAt >= FAIL_TTL ? scan(f) : null;
    if (due(f, e)) scan(f);
    return null;
  }));
  const m = metaStore();
  for (const { f, sub } of list) {
    const e = indexOf(f);
    if (wantsVideos(clips)) for (const it of e.videos) if (inSub(it.p, sub)) out.set(it.id, it);
    if (!wantsStills(clips)) continue;
    for (const it of e.items) {
      if (!inSub(it.p, sub) || out.has(it.id)) continue;
      const known = m.get(keyOf(it));
      if (known?.bad) continue;
      out.set(it.id, known?.t ? { ...it, t: known.t } : it);
    }
  }
  return [...out.values()];
}

/** The folder and item of a photo that `screens` (null = every folder there is: the admin) may show, or null. */
function find(id, screens) {
  if (screens === null) {
    for (const f of folders()) { const it = indexOf(f).byId.get(id); if (it) return { f, it }; }
    return null;
  }
  const ids = new Set(screens.map((s) => s.id));
  for (const { pick, screenId } of picksInUse()) {
    if (!ids.has(screenId)) continue;
    const f = findFolder(pick.id);
    const it = f ? indexOf(f).byId.get(id) : null;
    if (it && inSub(it.p, pick.sub)) return { f, it };
  }
  return null;
}

/** A photo as the display gets it: an address by hash and what is known of the picture, nothing of the folder. */
export function folderPhoto(it, clips) {
  if (it.video) {
    const src = `/media/folder-clips/${it.id}?v=${it.v}`;
    const day = fileNameDate(it.p);
    // (no picture of a video here: the display takes its first frame)
    return { url: src, source: 'folder', id: it.id, ...(day ? { takenAt: day } : {}), clip: clipFor('video', src, clips, { still: false }) };
  }
  const m = metaStore().get(keyOf(it)) ?? {};
  const day = m.t || fileNameDate(it.p);
  return {
    url: `/media/folders/${it.id}?v=${it.v}`, source: 'folder', id: it.id, ...(day ? { takenAt: day } : {}),
    ...(m.x !== undefined ? { focusX: m.x, focusY: m.y } : {}), ...validStats(m.tone),
    ...(it.c && wantsLive(clips) ? { clip: clipFor('live', `/media/folder-clips/${it.c.id}?v=${it.c.v}`, clips) } : {}),
  };
}

/** Read photos ahead of the display, in the background. Resolves when the first `wait` are ready. */
export async function readAhead(items, wait = 0) {
  const jobs = items.map((it) => {
    const f = folders().find((x) => indexOf(x).byId.has(it.id));
    return f ? prepare(f, it).catch(() => null) : null;
  });
  if (wait) await Promise.all(jobs.slice(0, wait));
}

/** The stored copy of a photo this server chose itself (the e-ink image). */
export async function folderFile(id) {
  const hit = find(id, null);
  if (!hit) throw new FolderError('not_found');
  return prepare(hit.f, hit.it);
}

/** GET /media/folders/:id (after mediaAuth): only photos of the folders a screen of the credential plays. */
export async function folderMedia(req, res) {
  res.set('x-content-type-options', 'nosniff');
  const fail = (status, msg) => { if (!res.headersSent) res.status(status).set('cache-control', 'no-store').type('text/plain').send(msg); };
  const id = String(req.params.id || '');
  if (!FOLDER_PHOTO_RE.test(id)) return fail(404, 'not found');
  const want = parseSize(req.query);
  if (want === 'bad') return badSize(res);
  const screens = mediaScreens(getConfig(), req.displayAccess || {});
  const hit = find(id, screens);
  if (!hit) return fail(404, 'not found');
  try {
    const { file, type } = await prepare(hit.f, hit.it);
    const m = metaStore().get(keyOf(hit.it));
    res.set('cache-control', mediaCache(req, 2592000));
    const plain = () => { res.type(type); res.sendFile(file, (err) => { if (err) fail(502, 'photo unavailable'); }); };
    if (want) await sendSized(res, file, `folder|${keyOf(hit.it)}`, want, m?.x !== undefined ? { focusX: m.x, focusY: m.y } : null, plain);
    else plain();
  } catch (err) {
    if (!(err instanceof FolderError)) console.warn('[folders] photo failed:', err.message);
    fail(502, 'photo unavailable');
  }
}

/** The folder and video of an address, when a screen of `screens` (null: any there is) plays it. */
function findClip(id, screens) {
  for (const { pick, screenId, clips } of picksInUse()) {
    if (screens && !screens.some((s) => s.id === screenId)) continue;
    const f = findFolder(pick.id);
    const it = f ? indexOf(f).clips.get(id) : null;
    if (it && inSub(it.p, pick.sub) && (it.video ? wantsVideos(clips) : wantsLive(clips))) return { f, it };
  }
  return null;
}

/** The video `id` that one of `screens` plays: { name, v }, or null. */
export function folderVideo(id, screens) {
  const it = findClip(id, screens)?.it;
  return it ? { name: path.posix.basename(it.p), v: it.v } : null;
}

/** What a browser is told: a .mov it can play is an MP4 in all but the name, and some refuse "video/quicktime" unseen. */
const clipType = (name) => (/\.webm$/i.test(name) ? 'video/webm' : 'video/mp4');

/** GET /media/folder-clips/:id (after mediaAuth): a video or the clip of a Live Photo, with Range, as it is. */
export async function folderClipMedia(req, res) {
  res.set('x-content-type-options', 'nosniff');
  const fail = (status, msg) => {
    if (!res.headersSent) res.status(status).set('cache-control', 'no-store').type('text/plain').send(msg);
    else res.destroy();
  };
  const id = String(req.params.id || '');
  const hit = FOLDER_PHOTO_RE.test(id) ? findClip(id, mediaScreens(getConfig(), req.displayAccess || {})) : null;
  if (!hit) return fail(404, 'not found');
  const { f, it } = hit;
  if (f.type === 'webdav') {
    const { url, headers, insecureTls } = clientOf(f).file(it.p);
    return proxyVideo(req, res, { url, headers, insecureTls, cache: mediaCache(req, VIDEO_KEEP_SEC), fail, label: 'folder', type: () => clipType(it.p) });
  }
  let fd;
  try {
    fd = await openLocal(f, it);
    const { size, mtimeMs } = await fd.stat();
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeOf(req));
    let start = 0, end = size - 1;
    if (m) {
      start = m[1] === '' ? Math.max(0, size - Number(m[2])) : Number(m[1]);
      if (m[1] !== '' && m[2] !== '') end = Math.min(end, Number(m[2]));
      if (start > end) {
        await fd.close();
        return res.status(416).set('content-range', `bytes */${size}`).end();
      }
      res.status(206).set('content-range', `bytes ${start}-${end}/${size}`);
    }
    res.set({ 'content-type': clipType(it.p), 'content-length': String(Math.max(0, end - start + 1)), 'accept-ranges': 'bytes', etag: `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`, 'cache-control': mediaCache(req, VIDEO_KEEP_SEC) });
    if (req.method === 'HEAD' || !size) {
      await fd.close();
      return res.end();
    }
    const stream = fd.createReadStream({ start, end }); // closes the file at its end
    stream.on('error', () => res.destroy());
    res.on('close', () => stream.destroy());
    stream.pipe(res);
  } catch (err) {
    await fd?.close().catch(() => {});
    if (!(err instanceof FolderError)) console.warn('[folders] video failed:', err.message);
    fail(502, 'video unavailable');
  }
}

// ---------------------------------------------------------------- the admin

const secretsOf = () => getSecrets().photoFolders ?? {};

/** Everything the admin shows about the folders. Never a password. */
export async function folderStatus() {
  const used = new Set(picksInUse().map((x) => x.pick.id));
  return {
    roots: photoRoots(), heic: await heicReadable(), sharp: Boolean(await loadSharp()), cache: cacheStats(),
    folders: folders().map((f) => {
      const e = indexOf(f);
      const s = secretsOf()[f.id];
      return {
        id: f.id, name: f.name, photos: e.items.length, videos: e.videos.length, live: e.items.filter((x) => x.c).length,
        dirs: folderTree(e.items.map((x) => x.p), e.videos.map((x) => x.p)), skipped: e.skipped, partial: e.partial,
        samples: e.items.slice(-4).map((x) => `/media/folders/${x.id}?v=${x.v}`),
        scannedAt: e.at ? new Date(e.at).toISOString() : null, scanning: Boolean(e.running), error: e.error, inUse: used.has(f.id),
        password: { set: Boolean(s?.password), otherUrl: Boolean(s?.password) && !passwordFor(s, f) },
      };
    }),
  };
}

/** Save ('' removes) the password of a folder, for the address and user it is for. */
export function setFolderPassword(id, { password, url, user }, { req } = {}) {
  updateSecrets((s) => {
    s.photoFolders = { ...secretsOf() };
    if (password) s.photoFolders[id] = { password, origin: originOf(url), user, at: Date.now() };
    else delete s.photoFolders[id];
  });
  const f = findFolder(id);
  if (f) indexOf(f).failAt = 0;
  logActivity('photos.folder_password', { req, data: { folder: f?.name ?? '', set: Boolean(password) } });
}

/**
 * The admin's Test button: what is directly inside a folder with settings that may not be saved yet. `password`: typed
 * now, else the stored one, only for the address and user it was saved for.
 */
export async function testFolder(f, password) {
  try {
    const sub = cleanSub(f.sub) ?? '';
    let list;
    if (f.type === 'webdav') list = await clientOf(f, password || passwordFor(secretsOf()[f.id], f)).list(sub);
    else list = await listLocal(localRoot(f.path), sub, real(paths.data));
    const photos = list.filter((e) => !e.dir && photoKind(e.rel.slice(e.rel.lastIndexOf('/') + 1)));
    const heic = photos.filter((e) => photoKind(e.rel) === 'heic').length;
    return { ok: true, photos: photos.length, dirs: list.filter((e) => e.dir && !skipDir(e.rel)).length, heic: (await heicReadable()) ? 0 : heic };
  } catch (err) {
    return { ok: false, error: err instanceof FolderError ? err.code : 'unreachable' };
  }
}

// a folder that is gone takes its list and its password with it; one with another address is read again
events.on('config', (cfg, prev) => {
  const now = new Map(folders(cfg).map((f) => [f.id, f]));
  for (const f of folders(prev)) {
    if (now.has(f.id) && sigOf(now.get(f.id)) === sigOf(f)) continue;
    indexes.delete(f.id);
    if (!now.has(f.id)) fs.rmSync(indexFile(f.id), { force: true });
  }
  // (a password is saved a moment before its new folder is)
  const gone = Object.entries(secretsOf()).filter(([id, s]) => !now.has(id) && Date.now() - (s?.at ?? 0) > 3600_000).map(([id]) => id);
  if (gone.length) updateSecrets((s) => { s.photoFolders = { ...secretsOf() }; for (const id of gone) delete s.photoFolders[id]; });
  // a new folder, or one whose settings may now let it be read
  const before = new Map(folders(prev).map((f) => [f.id, JSON.stringify(f)]));
  for (const f of now.values()) if (before.get(f.id) !== JSON.stringify(f) && (!indexOf(f).at || indexOf(f).error)) scan(f);
  if (JSON.stringify(folders(prev)) !== JSON.stringify(folders(cfg))) publish('photos', {});
});

/** Tests: forget everything in memory. */
export function _resetPhotoFolders() {
  stopPhotoFolders();
  indexes.clear();
  meta = null;
  if (metaTimer) clearTimeout(metaTimer);
  metaTimer = null;
  inflight.clear();
}
