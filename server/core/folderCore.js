// Photos from a folder (server/photoFolders.js): the rules shared by the validator, the server and the tests. The
// folders themselves (config.photoFolders), which of them a screen plays (`folders` of its photo settings) and the
// reading of a WebDAV listing. Pure: no disk and no network here.
import { originOf } from './lib/url.js';
import { XMLParser } from 'fast-xml-parser';

export const FOLDER_ID_RE = /^pf_[A-Za-z0-9_-]{4,32}$/;
/** A photo of a folder, as displays name it: a hash of the folder and the path, never the path. */
export const FOLDER_PHOTO_RE = /^[0-9a-f]{24}$/;
export const FOLDER_TYPES = ['local', 'webdav'];
export const MAX_FOLDERS = 10;
/** Folders or subfolders one screen may play. */
export const MAX_FOLDER_PICKS = 20;
/** Hours between two readings of the list of files. */
export const RESCAN_HOURS = [1, 6, 24];
export const RESCAN_DEFAULT = 6;
const MAX_PATH = 1024;
const MAX_NAME = 255;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;

/** A path inside a folder: "2024/Summer" ('' = all of it), or null when it could lead out of it. */
export function cleanSub(v) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v !== 'string' || v.length > MAX_PATH || CONTROL.test(v)) return null;
  const parts = v.split('/').filter(Boolean);
  return parts.some((p) => p === '.' || p === '..') ? null : parts.join('/');
}

export const inSub = (path, sub) => !sub || path.startsWith(`${sub}/`);

/** A WebDAV address as it is kept: http(s), no user in it, no query, with a slash at the end; '' when it is not one. */
export function davUrl(v) {
  if (typeof v !== 'string' || v.length > 1000) return '';
  let u;
  try { u = new URL(v.trim()); } catch { return ''; }
  if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password) return '';
  u.search = '';
  u.hash = '';
  if (!u.pathname.endsWith('/')) u.pathname += '/';
  return u.href;
}

/** config.photoFolders cleaned. `err(path, message)` records what blocks the save. */
export function sanitizeFolders(raw, err = () => {}, newId = () => '', path = 'photoFolders') {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) { err(path, 'expected array'); return []; }
  if (raw.length > MAX_FOLDERS) err(path, `too many items (max ${MAX_FOLDERS})`);
  const seen = new Set();
  const out = [];
  raw.slice(0, MAX_FOLDERS).forEach((x, i) => {
    const p = `${path}[${i}]`;
    if (!isObj(x)) { err(p, 'expected object'); return; }
    const id = typeof x.id === 'string' && FOLDER_ID_RE.test(x.id) && !seen.has(x.id) ? x.id : newId();
    seen.add(id);
    const type = x.type === undefined ? 'local' : x.type;
    if (!FOLDER_TYPES.includes(type)) { err(`${p}.type`, `must be one of ${FOLDER_TYPES.join(', ')}`); return; }
    const name = typeof x.name === 'string' ? x.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (!name) err(`${p}.name`, 'required');
    let hours = RESCAN_DEFAULT;
    if (x.rescanHours !== undefined) {
      if (RESCAN_HOURS.includes(x.rescanHours)) hours = x.rescanHours;
      else err(`${p}.rescanHours`, `must be one of ${RESCAN_HOURS.join(', ')}`);
    }
    const common = { id, name, type };
    const tail = hours === RESCAN_DEFAULT ? {} : { rescanHours: hours };
    if (type === 'local') {
      const dir = typeof x.path === 'string' ? x.path.trim() : '';
      // whether it is a folder the owner allows is checked where the disk is (photoFolders.js)
      if (!dir || dir.length > MAX_PATH || CONTROL.test(dir) || !/^(?:\/|[A-Za-z]:[\\/])/.test(dir)) err(`${p}.path`, 'must be an absolute path');
      out.push({ ...common, path: dir, ...tail });
      return;
    }
    const url = davUrl(x.url);
    if (!url) err(`${p}.url`, 'invalid URL');
    const user = typeof x.user === 'string' ? x.user.trim() : '';
    if (user.length > 200 || CONTROL.test(user) || user.includes(':')) err(`${p}.user`, 'invalid user name');
    out.push({ ...common, url, user: user.slice(0, 200), ...(x.insecureTls === true ? { insecureTls: true } : {}), ...tail });
  });
  return out;
}

/** The folders a photo setting plays: [{ id, sub }], doubles out. */
export function sanitizeFolderPicks(raw, err = () => {}, path = 'folders') {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) { err(path, 'expected array'); return []; }
  if (raw.length > MAX_FOLDER_PICKS) err(path, `too many items (max ${MAX_FOLDER_PICKS})`);
  const seen = new Set();
  const out = [];
  for (const x of raw.slice(0, MAX_FOLDER_PICKS)) {
    const sub = isObj(x) ? cleanSub(x.sub) : null;
    if (sub === null || typeof x.id !== 'string' || !FOLDER_ID_RE.test(x.id)) { err(path, 'invalid folder'); continue; }
    const k = `${x.id}|${sub}`;
    if (!seen.has(k)) { seen.add(k); out.push({ id: x.id, sub }); }
  }
  return out;
}

/** What is stored for a folder's password: it goes only to the address and user it was saved for. */
export const passwordFor = (secret, folder) => (isObj(secret) && typeof secret.password === 'string' && secret.password
  && secret.origin === originOf(folder?.url) && secret.user === (folder?.user ?? '') ? secret.password : '');

// ---------------------------------------------------------------- files

/** Folders a NAS keeps its own things in: thumbnails, the bin. */
const SKIP_DIR = /^(?:\..*|@eaDir|@Recycle|@Recently-Snapshot|#recycle|#snapshot|\$RECYCLE\.BIN|System Volume Information|lost\+found)$/i;
export const skipDir = (name) => SKIP_DIR.test(name);

/** 'image', 'extra' (only with sharp: AVIF, TIFF, GIF), 'heic', or '' for a file that is not a photo. */
export function photoKind(name) {
  if (typeof name !== 'string' || name.startsWith('.')) return '';
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1].toLowerCase() ?? '';
  if (['jpg', 'jpeg', 'jpe', 'png', 'webp'].includes(ext)) return 'image';
  if (['avif', 'tif', 'tiff', 'gif'].includes(ext)) return 'extra';
  return ext === 'heic' || ext === 'heif' ? 'heic' : '';
}

/** A video a browser may play. */
export const isClipFile = (name) => typeof name === 'string' && /^[^.].*\.(?:mov|mp4|m4v|webm)$/i.test(name);

const stem = (rel) => rel.slice(0, rel.lastIndexOf('.')).toLowerCase();
/**
 * The videos of one directory told apart: the clip of a Live Photo has the name of its photo (IMG_1234.HEIC and
 * IMG_1234.MOV) and is never a video of its own. `entries`: what is in it, [{ rel, ... }]. → { live: Map(photo's rel →
 * entry), videos: [entry] }.
 */
export function pairClips(entries) {
  const nameOf = (e) => e.rel.slice(e.rel.lastIndexOf('/') + 1);
  const clips = entries.filter((e) => isClipFile(nameOf(e)));
  if (!clips.length) return { live: new Map(), videos: [] };
  const byStem = new Map();
  for (const e of clips) if (!byStem.has(stem(e.rel)) || /\.mov$/i.test(e.rel)) byStem.set(stem(e.rel), e);
  const live = new Map();
  const paired = new Set();
  for (const e of entries) {
    if (!photoKind(nameOf(e))) continue;
    const clip = byStem.get(stem(e.rel));
    if (clip) { live.set(e.rel, clip); paired.add(stem(e.rel)); }
  }
  return { live, videos: clips.filter((e) => !paired.has(stem(e.rel))) };
}

/**
 * The subfolders of a list of paths with how many photos each has, those inside it included, by path:
 * [{ path, count, videos? }], at most `max`. `videos`: paths of videos, counted on their own.
 */
export function folderTree(paths, videos = [], max = 1000) {
  const n = new Map();
  const add = (list, k) => {
    for (const p of list) {
      for (let i = p.lastIndexOf('/'); i > 0; i = p.lastIndexOf('/', i - 1)) {
        const dir = p.slice(0, i);
        if (!n.has(dir)) n.set(dir, { path: dir, count: 0 });
        n.get(dir)[k] = (n.get(dir)[k] ?? 0) + 1;
      }
    }
  };
  add(paths, 'count');
  add(videos, 'videos');
  return [...n.values()].sort((a, b) => a.path.localeCompare(b.path, 'en', { numeric: true })).slice(0, max);
}

// ---------------------------------------------------------------- WebDAV

export const PROPFIND_BODY = '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/><d:getcontentlength/><d:getlastmodified/><d:getetag/></d:prop></d:propfind>';

// entities are not expanded by the parser (a listing cannot blow up in memory); the five of XML are, below
const parser = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false, processEntities: false, trimValues: true, isArray: (name) => name === 'response' || name === 'propstat' });
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unescape = (s) => String(s ?? '').replace(/&(?:(amp|lt|gt|quot|apos)|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi, (m, name, dec, hex) => {
  if (name) return ENTITIES[name.toLowerCase()];
  const cp = parseInt(dec ?? hex, dec ? 10 : 16);
  return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : '';
});

const segments = (pathname) => pathname.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return null; } });
const badSegment = (s) => s === null || s.length > MAX_NAME || s === '.' || s === '..' || s.includes('/') || CONTROL.test(s);

/** The address of `rel` ("2024/Summer", '' = the folder itself) under a davUrl. */
export function davHref(base, rel, dir = false) {
  const path = rel ? rel.split('/').map(encodeURIComponent).join('/') : '';
  return base + path + (dir && path ? '/' : '');
}

/**
 * Entries of a PROPFIND answer about the directory `rel` of the folder at `base`: [{ rel, dir, size, mtime, tag }].
 * An entry whose address is on another host, outside the folder, or not directly inside the directory that was asked
 * for is left out, whatever the server says; `rel` is made of checked, decoded names.
 * Throws when it is not a WebDAV answer.
 */
export function parseListing(xml, base, rel = '') {
  let doc;
  try { doc = parser.parse(xml); } catch { throw new Error('not xml'); }
  const responses = doc?.multistatus?.response;
  if (!doc || !('multistatus' in doc)) throw new Error('not a multistatus');
  const root = new URL(base);
  const from = [...segments(root.pathname), ...(rel ? rel.split('/') : [])];
  const depth = from.length;
  const out = [];
  for (const r of Array.isArray(responses) ? responses : []) {
    const href = unescape(typeof r?.href === 'string' ? r.href : '');
    if (!href || href.length > 9 * MAX_PATH) continue; // (a letter may be 9 characters once encoded)
    let u;
    try { u = new URL(href, davHref(base, rel, true)); } catch { continue; }
    if (u.origin !== root.origin) continue;
    const segs = segments(u.pathname);
    if (segs.length !== depth + 1 || segs.some(badSegment) || from.some((s, i) => s !== segs[i])) continue;
    const props = (r.propstat ?? []).filter((p) => !p?.status || /\s2\d\d(\s|$)/.test(p.status)).map((p) => (isObj(p.prop) ? p.prop : {}));
    const prop = (k) => props.map((p) => p[k]).find((v) => v !== undefined);
    const type = prop('resourcetype');
    const dir = isObj(type) && 'collection' in type;
    const size = Number(prop('getcontentlength'));
    const mtime = Date.parse(unescape(prop('getlastmodified')));
    out.push({
      rel: segs.slice(depth - (rel ? rel.split('/').length : 0)).join('/'), dir,
      size: Number.isSafeInteger(size) && size >= 0 ? size : -1, mtime: Number.isFinite(mtime) ? mtime : 0, tag: unescape(prop('getetag')).slice(0, 200),
    });
  }
  return out;
}
