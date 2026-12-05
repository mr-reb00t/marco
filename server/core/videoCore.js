// Videos (self-hosted only): the file name rules of the video library (data/videos/), the magic bytes an upload must
// have, and the settings of the Vídeos screen (screen.video) and of the Vídeo card of Personalizado (canvas kind
// 'video'). Pure: the validator, the canvas code, the server and the admin use it.
import { IMMICH_ID_RE } from './immichCore.js';
import { baseName, extName, sanitizeFilename } from './imageInfo.js';

/** The extensions the library takes, and the Content-Type each one is served with (never from the file itself). */
export const VIDEO_TYPES = Object.freeze({ '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm' });
export const VIDEO_SOURCES = ['local', 'immich'];
export const VIDEO_ORDERS = ['name', 'newest', 'random'];
export const VIDEO_FITS = ['contain', 'cover'];
/** At most this many local videos chosen by name ([] = every video). */
export const MAX_VIDEO_FILES = 200;
/** At most this many Immich albums. */
export const MAX_VIDEO_ALBUMS = 10;
/** Longest file name kept (the sanitizer cuts the stem at 80). */
const MAX_NAME = 120;

/** Settings of a new Vídeos screen or Vídeo card. */
export const VIDEO_DEFAULTS = Object.freeze({
  source: 'local', files: Object.freeze([]), immichAlbumIds: Object.freeze([]), order: 'name', sound: false, volume: 60, fit: 'contain',
});

/** A plain library file name: no folder, not hidden, a video extension. */
export function isVideoFile(name) {
  // eslint-disable-next-line no-control-regex
  return typeof name === 'string' && name.length > 0 && name.length <= MAX_NAME && name === baseName(name) && !name.startsWith('.')
    && !/[\u0000-\u001f\u007f]/.test(name) && Object.hasOwn(VIDEO_TYPES, extName(name).toLowerCase());
}

/** Content-Type of a library file, from its extension only ('' for anything else). */
export const videoType = (name) => (isVideoFile(name) ? VIDEO_TYPES[extName(name).toLowerCase()] : '');

const isBytes = (b) => b && typeof b.length === 'number';

/**
 * What the first bytes of a file say it is: 'iso' (an ISO BMFF file: MP4, M4V, MOV, with `ftyp` at offset 4), 'webm'
 * (EBML, 1A 45 DF A3) or null.
 */
export function sniffVideo(bytes) {
  if (!isBytes(bytes) || bytes.length < 12) return null;
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) return 'iso';
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return 'webm';
  return null;
}

/** The bytes fit the extension: ISO BMFF for .mp4 .m4v .mov, EBML for .webm. */
export function videoMatches(bytes, name) {
  const kind = sniffVideo(bytes);
  const ext = extName(String(name || '')).toLowerCase();
  if (ext === '.webm') return kind === 'webm';
  return kind === 'iso' && Object.hasOwn(VIDEO_TYPES, ext);
}

/** Name an upload gets in the library (the gallery's sanitizer), or '' when its extension is not a video one. */
export function videoUploadName(original) {
  const name = sanitizeFilename(String(original || '')).replace(/^foto(?=\.)/, 'video');
  return isVideoFile(name) ? name : '';
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The settings of a Vídeos screen (`clock`: it has the small clock) or of a Vídeo card. Errors go to
 * `err(path, message)` under `path`. `immichAvailable` false refuses the Immich source.
 * { source, files, immichAlbumIds, order, sound, volume, fit, clock? }
 */
export function sanitizeVideoSettings(raw, { err = () => {}, path = 'video', immichAvailable = true, clock = false } = {}) {
  const D = VIDEO_DEFAULTS;
  let x = raw;
  if (x === undefined || x === null) x = {};
  else if (!isObj(x)) {
    err(path, 'expected object');
    x = {};
  }
  const oneOf = (k, list, d) => {
    if (x[k] === undefined) return d;
    if (list.includes(x[k])) return x[k];
    err(`${path}.${k}`, `must be one of ${list.join(', ')}`);
    return d;
  };
  const bool = (k, d) => {
    if (x[k] === undefined) return d;
    if (typeof x[k] === 'boolean') return x[k];
    err(`${path}.${k}`, 'expected boolean');
    return d;
  };
  const list = (k, max, ok, msg, norm = (s) => s) => {
    const v = x[k];
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) {
      err(`${path}.${k}`, 'expected array');
      return [];
    }
    if (v.length > max) err(`${path}.${k}`, `too many items (max ${max})`);
    const out = [];
    for (const s of v.slice(0, max)) {
      if (!ok(s)) {
        err(`${path}.${k}`, msg);
        continue;
      }
      if (!out.includes(norm(s))) out.push(norm(s));
    }
    return out;
  };
  let source = oneOf('source', VIDEO_SOURCES, D.source);
  if (source === 'immich' && !immichAvailable) {
    err(`${path}.source`, 'not available on this server');
    source = D.source;
  }
  let volume = D.volume;
  if (x.volume !== undefined && x.volume !== null) {
    const n = typeof x.volume === 'string' && x.volume.trim() ? Number(x.volume) : x.volume;
    if (typeof n !== 'number' || !Number.isFinite(n)) err(`${path}.volume`, 'expected number');
    else if (n < 0 || n > 100) err(`${path}.volume`, 'must be between 0 and 100');
    else volume = Math.round(n);
  }
  const out = {
    source,
    files: list('files', MAX_VIDEO_FILES, isVideoFile, 'invalid file name'),
    immichAlbumIds: list('immichAlbumIds', MAX_VIDEO_ALBUMS, (s) => typeof s === 'string' && IMMICH_ID_RE.test(s), 'invalid album id', (s) => s.toLowerCase()),
    order: oneOf('order', VIDEO_ORDERS, D.order),
    sound: bool('sound', D.sound),
    volume,
    fit: oneOf('fit', VIDEO_FITS, D.fit),
  };
  if (clock) out.clock = bool('clock', false);
  return out;
}

/** True when the settings `v` play the local file `file` (every video when no file is chosen). */
export const videoBlockPlaysFile = (v, file) => v?.source === 'local' && (!Array.isArray(v.files) || !v.files.length || v.files.includes(file));

/** Short, stable signature of the settings that change the playlist (FNV-1a, hex). */
export function videoListSig(v) {
  const s = JSON.stringify([v?.source, v?.files ?? [], v?.immichAlbumIds ?? [], v?.order]);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
