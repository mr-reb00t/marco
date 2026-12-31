// The video library (self-hosted only): data/videos/ with its .meta.json (length, size of the picture, poster) and
// .posters/ (one frame per video, made by the admin's browser), the uploads, the media routes and the playlists the
// displays ask for. File name rules and settings: core/videoCore.js. Immich videos: server/immich.js.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { getConfig, paths, writeFileAtomic } from './store.js';
import { VIDEO_KEEP_SEC, mediaCache, mediaScreens } from './displayAccess.js';
import { screensPlayVideoFile } from './core/screens.js';
import { isVideoFile, videoListSig, videoMatches, videoType, videoUploadName } from './core/videoCore.js';
import { sniffImage } from './core/imageInfo.js';
import { cleanImage, fixLatin1 } from './photos.js';
import { immichVideoItems } from './immich.js';

/** Largest video the library takes (2 GiB). */
export const MAX_VIDEO_BYTES = 2 * 1024 * 1024 * 1024;
/** Largest poster (a JPEG or WebP frame the admin's browser makes). */
export const MAX_POSTER_BYTES = 2 * 1024 * 1024;
export const VIDEO_CONFLICTS = ['replace', 'rename', 'skip'];
const META_FILE = '.meta.json';
const TMP_PREFIX = '.upload-';
const POSTER_EXT = { 'image/jpeg': '.jpg', 'image/webp': '.webp' };
/** Longest video length kept in the metadata: two days, in seconds. */
const MAX_DURATION = 2 * 86400;
const MAX_SIDE = 16384;

let maxBytes = MAX_VIDEO_BYTES;
/** Tests: a smaller upload limit (null puts the real one back), so a test never writes gigabytes. */
export function _setMaxVideoBytes(n) { maxBytes = Number.isFinite(n) && n > 0 ? n : MAX_VIDEO_BYTES; }

const dir = () => paths.videos;
const postersDir = () => path.join(dir(), '.posters');
const videoPath = (name) => path.join(dir(), name);
const exists = (name) => fs.existsSync(videoPath(name));

// ---------------------------------------------------------------------------------------------------------------
// metadata: { [name]: { duration?, width?, height?, poster?: '.jpg' | '.webp', uploadedAt } }

export function readVideoMeta() {
  try {
    const j = JSON.parse(fs.readFileSync(path.join(dir(), META_FILE), 'utf8'));
    return j && typeof j === 'object' && !Array.isArray(j) ? j : {};
  } catch {
    return {};
  }
}

function writeVideoMeta(m) {
  fs.mkdirSync(dir(), { recursive: true });
  writeFileAtomic(path.join(dir(), META_FILE), JSON.stringify(m));
}

/** Read-modify-write (synchronous, so two requests never interleave). */
function updateVideoMeta(fn) {
  const m = readVideoMeta();
  const r = fn(m);
  writeVideoMeta(m);
  return r;
}

const v36 = (ms) => Math.round(ms).toString(36);
const posterFile = (name, ext) => path.join(postersDir(), `${name}${ext}`);

function entry(name, st, m = {}) {
  const enc = encodeURIComponent(name);
  let poster = null;
  if (m.poster === '.jpg' || m.poster === '.webp') {
    try { poster = `/media/video-posters/${enc}?v=${v36(fs.statSync(posterFile(name, m.poster)).mtimeMs)}`; } catch { /* gone */ }
  }
  return {
    name,
    // (an address that ends in .mp4 goes to the TV's own player on some Samsung screens, which cannot open it)
    url: `/media/videos/${enc}/play?v=${v36(st.mtimeMs)}`,
    size: st.size,
    mtime: st.mtime.toISOString(),
    uploadedAt: typeof m.uploadedAt === 'string' ? m.uploadedAt : st.mtime.toISOString(),
    ...(Number.isFinite(m.duration) ? { duration: m.duration } : {}),
    ...(Number.isInteger(m.width) && Number.isInteger(m.height) ? { width: m.width, height: m.height } : {}),
    ...(poster ? { poster } : {}),
  };
}

/** Every video of the library, newest first. Metadata of files that are gone is dropped, and their posters. */
export function listVideos() {
  let names = [];
  try { names = fs.readdirSync(dir()); } catch { return []; }
  const meta = readVideoMeta();
  const out = [];
  for (const name of names.filter(isVideoFile)) {
    let st;
    try { st = fs.statSync(videoPath(name)); } catch { continue; }
    if (!st.isFile()) continue;
    out.push(entry(name, st, meta[name]));
  }
  const known = new Set(out.map((v) => v.name));
  let dirty = false;
  for (const k of Object.keys(meta)) if (!known.has(k)) { delete meta[k]; dirty = true; }
  try {
    for (const f of fs.readdirSync(postersDir())) {
      const base = f.replace(/\.(jpg|webp)$/, '');
      if (!known.has(base) || meta[base]?.poster !== path.extname(f)) fs.rmSync(path.join(postersDir(), f), { force: true });
    }
  } catch { /* no posters yet */ }
  if (dirty) { try { writeVideoMeta(meta); } catch (err) { console.warn('[videos] meta write failed:', err.message); } }
  return out.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt) || a.name.localeCompare(b.name));
}

export const getVideo = (name) => (isVideoFile(name) ? listVideos().find((v) => v.name === name) || null : null);

/** First free "stem-2.ext", "stem-3.ext"… */
function freeName(name) {
  if (!exists(name)) return name;
  const ext = path.extname(name);
  const stem = name.slice(0, name.length - ext.length) || 'video';
  for (let i = 2; ; i++) {
    const c = `${stem}-${i}${ext}`;
    if (!exists(c)) return c;
  }
}

function removePosters(name) {
  for (const ext of Object.values(POSTER_EXT)) {
    try { fs.rmSync(posterFile(name, ext), { force: true }); } catch { /* ignore */ }
  }
}

/** Remove a video, its poster and its metadata. Screens that list it skip it (the playlist only has files on disk). */
/** The version of a library file (`?v=` of its address), or null when it is not there. */
export function videoVersion(name) {
  try { return v36(fs.statSync(videoPath(name)).mtimeMs); } catch { return null; }
}

export function deleteVideo(name) {
  if (!isVideoFile(name)) return false;
  const p = videoPath(name);
  if (path.dirname(p) !== dir() || !fs.existsSync(p)) return false;
  fs.unlinkSync(p);
  removePosters(name);
  try { updateVideoMeta((m) => void delete m[name]); } catch { /* the listing prunes it later */ }
  return true;
}

/** Remove abandoned temp uploads (aborted requests) older than an hour. */
export function cleanupVideoTemp(maxAgeMs = 3600_000) {
  let files = [];
  try { files = fs.readdirSync(dir()); } catch { return; }
  for (const f of files) {
    if (!f.startsWith(TMP_PREFIX)) continue;
    try {
      const p = videoPath(f);
      if (Date.now() - fs.statSync(p).mtimeMs > maxAgeMs) fs.rmSync(p, { force: true });
    } catch { /* ignore */ }
  }
}

function readHead(file, n = 16) {
  let fd;
  try {
    fd = fs.openSync(file, 'r');
    const buf = Buffer.alloc(n);
    return buf.subarray(0, fs.readSync(fd, buf, 0, n, 0));
  } catch {
    return Buffer.alloc(0);
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const bad = (status, message) => Object.assign(new Error(message), { status });

/**
 * multer for POST /api/admin/videos: one file in field "video", written straight to a hidden temp file in data/videos/
 * (never held in memory), at most 2 GiB. Its name must have a video extension (core/videoCore.js); the bytes are
 * checked after it is on disk (finishUpload).
 */
export function videoUploadMiddleware() {
  return (req, res, next) => multer({
    storage: multer.diskStorage({
      destination: (r, file, cb) => {
        fs.mkdirSync(dir(), { recursive: true });
        cb(null, dir());
      },
      filename: (r, file, cb) => cb(null, `${TMP_PREFIX}${crypto.randomBytes(8).toString('hex')}.tmp`),
    }),
    limits: { fileSize: maxBytes, files: 1, fields: 4, parts: 6 },
    fileFilter: (r, file, cb) => {
      if (file.fieldname !== 'video') return cb(bad(400, `Unexpected field ${file.fieldname}`));
      const name = videoUploadName(fixLatin1(file.originalname || ''));
      if (!name) return cb(bad(415, 'Unsupported file type (only MP4, M4V, MOV or WebM)'));
      file.targetName = name;
      cb(null, true);
    },
  }).single('video')(req, res, (err) => {
    // a file that went over the limit: what multer wrote of it is removed
    if (err && req.file?.path) fs.rmSync(req.file.path, { force: true });
    if (err?.code === 'LIMIT_FILE_SIZE') return next(bad(413, `Video too large (max ${Math.round(maxBytes / 1024 / 1024)} MB)`));
    next(err);
  });
}

/**
 * Move the uploaded temp file into the library: its first bytes must be what its extension says (ISO BMFF for MP4,
 * M4V and MOV; EBML for WebM). `policy`: replace, rename (first free "name-2.mp4") or skip. Returns the listing
 * entry with `status`, or throws { status: 415 }.
 */
export function finishUpload(file, policy = 'rename') {
  const tmp = file.path;
  if (!videoMatches(readHead(tmp), file.targetName)) {
    fs.rmSync(tmp, { force: true });
    throw bad(415, 'Not a video file this server takes (only MP4, M4V, MOV or WebM)');
  }
  let name = file.targetName;
  let status = 'created';
  if (exists(name)) {
    if (policy === 'skip') {
      fs.rmSync(tmp, { force: true });
      return { status: 'skipped', name };
    }
    if (policy === 'replace') status = 'replaced';
    else { name = freeName(name); status = 'renamed'; }
  }
  fs.renameSync(tmp, videoPath(name));
  // a replaced video gets a new poster from the admin, and its old length goes with the old file
  removePosters(name);
  updateVideoMeta((m) => { m[name] = { uploadedAt: new Date().toISOString() }; });
  return { status, ...entry(name, fs.statSync(videoPath(name)), readVideoMeta()[name]) };
}

/** multer for POST /api/admin/videos/:name/poster: one JPEG or WebP in field "poster", ≤ 2 MB, in memory. */
export function posterMiddleware() {
  return multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_POSTER_BYTES, files: 1, fields: 4, parts: 6 },
    fileFilter: (req, file, cb) => {
      if (file.fieldname !== 'poster') return cb(bad(400, `Unexpected field ${file.fieldname}`));
      cb(null, true);
    },
  }).single('poster');
}

/** A finite number in [min, max], from a form field; undefined when absent, NaN when wrong. */
function field(v, min, max, int) {
  if (v === undefined || v === '') return undefined;
  const n = typeof v === 'string' ? Number(v) : NaN;
  if (!Number.isFinite(n) || n < min || n > max || (int && !Number.isInteger(n))) return NaN;
  return n;
}

/**
 * Store the poster (`buf`, a JPEG or WebP, cleaned of metadata) and the length and size of a video. `body` holds the
 * form fields duration (seconds), width and height. Returns the entry, or throws { status }.
 */
export function savePoster(name, buf, body = {}) {
  if (!isVideoFile(name) || !exists(name)) throw bad(404, 'not found');
  const duration = field(body.duration, 0, MAX_DURATION, false);
  const width = field(body.width, 1, MAX_SIDE, true);
  const height = field(body.height, 1, MAX_SIDE, true);
  if ([duration, width, height].some((x) => Number.isNaN(x)) || (width === undefined) !== (height === undefined)) {
    throw bad(400, 'duration, width and height must be numbers in range');
  }
  let ext = null;
  if (buf) {
    const mime = buf.length <= MAX_POSTER_BYTES ? sniffImage(buf) : null;
    ext = POSTER_EXT[mime];
    if (!ext) throw bad(415, 'poster must be a JPEG or WebP of up to 2 MB');
    const clean = cleanImage(buf);
    if (!clean) throw bad(415, 'poster must be a JPEG or WebP of up to 2 MB');
    fs.mkdirSync(postersDir(), { recursive: true });
    removePosters(name);
    writeFileAtomic(posterFile(name, ext), clean);
  }
  updateVideoMeta((m) => {
    const prev = m[name] && typeof m[name] === 'object' ? m[name] : {};
    m[name] = {
      ...prev,
      ...(duration !== undefined ? { duration: Math.round(duration * 10) / 10 } : {}),
      ...(width !== undefined ? { width, height } : {}),
      ...(ext ? { poster: ext } : {}),
    };
  });
  return getVideo(name);
}

// ---------------------------------------------------------------------------------------------------------------
// media routes (after mediaAuth)

const notFound = (res) => res.status(404).set('cache-control', 'private, no-store').type('text/plain').send('not found');

/**
 * The screens that may load the local video `name`: an admin session every one (null); a display only one a screen
 * its credential may read plays (the Vídeos layout or a Vídeo card with the local source, that file or every file),
 * never while that screen is private with "hide photos" (displayAccess.js mediaScreens). [] = refused.
 */
function allowedScreens(req, name) {
  const screens = mediaScreens(getConfig(), req.displayAccess);
  if (screens === null) return null;
  return screensPlayVideoFile(screens, name) ? screens : [];
}

function sendLibraryFile(req, res, name, file, type) {
  const screens = allowedScreens(req, name);
  if (screens && !screens.length) return notFound(res);
  res.set('x-content-type-options', 'nosniff');
  res.set('cache-control', mediaCache(req, VIDEO_KEEP_SEC));
  res.type(type);
  // Range requests (206) come from send(); the type is ours, never guessed. The name was checked (isVideoFile: no
  // folder, no leading dot), and the posters live in .posters/, so dot segments are allowed here
  res.sendFile(file, { dotfiles: 'allow', cacheControl: false, acceptRanges: true }, (err) => {
    if (err && !res.headersSent) notFound(res);
  });
}

/** GET /media/videos/:name/play, and /media/videos/:name */
export function videoMedia(req, res) {
  const name = String(req.params.name || '');
  if (!isVideoFile(name)) return notFound(res);
  const file = videoPath(name);
  if (path.dirname(file) !== dir() || !fs.existsSync(file)) return notFound(res);
  sendLibraryFile(req, res, name, file, videoType(name));
}

/** GET /media/video-posters/:name (the video's name): its poster, under the video's own rules. */
export function videoPosterMedia(req, res) {
  const name = String(req.params.name || '');
  if (!isVideoFile(name)) return notFound(res);
  const ext = readVideoMeta()[name]?.poster;
  const type = Object.keys(POSTER_EXT).find((k) => POSTER_EXT[k] === ext);
  if (!type) return notFound(res);
  const file = posterFile(name, ext);
  if (!fs.existsSync(file)) return notFound(res);
  sendLibraryFile(req, res, name, file, type);
}

// ---------------------------------------------------------------------------------------------------------------
// playlists (GET /api/display/videos)

const collator = new Intl.Collator('es', { numeric: true, sensitivity: 'base' });

function shuffle(a) {
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function ordered(list, order, nameOf, whenOf) {
  if (order === 'random') return shuffle(list);
  if (order === 'newest') return list.sort((a, b) => whenOf(b).localeCompare(whenOf(a)) || collator.compare(nameOf(a), nameOf(b)));
  return list.sort((a, b) => collator.compare(nameOf(a), nameOf(b)) || nameOf(a).localeCompare(nameOf(b)));
}

/**
 * The playlist of video settings `block` (the Vídeos layout's or a Vídeo card's): { items: [{ src, poster?, name,
 * duration? }], hash }. Local: the chosen files that are still in the library (every video when none is chosen).
 * Immich: the videos of its albums. `hash` changes when the list changes (not with the random order).
 */
export async function videoPlaylist(block) {
  let items = [];
  if (block?.source === 'immich') {
    const all = await immichVideoItems(block.immichAlbumIds ?? []);
    const list = block.assetId ? all.filter((it) => it.id === block.assetId) : all;
    items = ordered(list.slice(), block.order, (it) => it.name || it.id, (it) => it.t || '').map((it) => ({
      src: `/media/immich-video/${it.id}`,
      poster: `/media/immich/${it.id}?v=${it.v}`,
      name: it.id,
      ...(it.d > 0 ? { duration: it.d } : {}),
    }));
  } else {
    const only = Array.isArray(block?.files) && block.files.length ? new Set(block.files) : null;
    const lib = listVideos().filter((v) => !only || only.has(v.name));
    items = ordered(lib, block?.order, (v) => v.name, (v) => v.uploadedAt).map((v) => ({
      src: v.url,
      ...(v.poster ? { poster: v.poster } : {}),
      name: v.name,
      ...(Number.isFinite(v.duration) ? { duration: v.duration } : {}),
    }));
  }
  const sig = `${videoListSig(block)}|${items.map((i) => i.src).sort().join('|')}`;
  return { items, hash: crypto.createHash('sha256').update(sig).digest('hex').slice(0, 16) };
}
