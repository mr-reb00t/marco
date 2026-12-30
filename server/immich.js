// Immich photo library as a background source (one server per install). Only this server talks to Immich: the
// API key (secrets.json) travels in the x-api-key header and never reaches a display, a URL or a log. Displays get
// the photos through GET /media/immich/<assetId> (immichMedia below), served from a disk cache in data/immich/.
//
// Album lists: cached per album for 30 minutes (stale while revalidating, one fetch at a time), failures for
// 60 seconds, and kept on disk so a restart while Immich is down still has photos (for up to 24 hours).
import fs from 'node:fs';
import path from 'node:path';
import { requestBuffer } from './lib/http.js';
import { gate } from './lib/gate.js';
import { originOf } from './core/lib/url.js';
import { events, getConfig, getSecrets, paths, updateSecrets, writeFileAtomic } from './store.js';
import { publish } from './pollHub.js';
import { VIDEO_KEEP_SEC, mediaCache, mediaScreens } from './displayAccess.js';
import { screenPhotoBlocks, screenVideoBlocks } from './core/screens.js';
import { wantsLive, wantsStills, wantsVideos } from './core/clipsCore.js';
import { proxyVideo } from './lib/videoProxy.js';
import {
  IMMICH_ID_RE, IMMICH_IMAGE_TYPES, MAX_IMMICH_ALBUMS, compactAsset, compactVideo, errorCodeFor, immichKeyStatus, mapAlbum, mergeItems, missingScopes,
  normalizeImmichUrl, parseVersion, showableAsset, sniffImageType, usesSearch, versionText,
} from './core/immichCore.js';
import { validStats } from './core/photoTone.js';
import { jsonArrayPieces } from './core/pieces.js';
import { badSize, parseSize, sendSized, toneStatsOf } from './imageOps.js';

const LIST_TTL = 30 * 60_000;
const FAIL_TTL = 60_000;
const STALE_MAX = 24 * 3600_000;
const VERSION_TTL = 10 * 60_000;
const PAGE_SIZE = 1000;
/** The list of a thousand albums is 1 to 2 MB. */
const ANSWER_MAX_BYTES = 8 * 1024 * 1024;
/** Photos are read one by one as they come: a page of 1000 is 2 to 4 MB, a whole album (servers before 1.135) 60 MB. */
const PAGE_MAX_BYTES = 16 * 1024 * 1024;
const ALBUM_MAX_BYTES = 128 * 1024 * 1024;
const ASSET_MAX = 256 * 1024;
/** Assets kept per album (about 150 bytes each in memory). */
export const MAX_ALBUM_ASSETS = 20_000;
const IMAGE_MAX_BYTES = 8 * 1024 * 1024;
const IMAGE_TIMEOUT = 20_000;
const MAX_CONCURRENT = 3;
/** Album lists read at once: a small computer has no memory for two. */
const reading = gate(1);
const PRUNE_EVERY = 10 * 60_000;

export class ImmichError extends Error {
  constructor(code, message = code, status = 0) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Saved settings, optionally overridden by unsaved values from the admin (test button). The stored key goes only to the
 * server it was saved for (secrets.immich.origin): an address changed in the admin or brought in by an imported file gets
 * no key until it is entered again for it.
 */
export function immichSettings(override = {}) {
  const cfg = getConfig()?.immich || {};
  const url = normalizeImmichUrl(override.url ?? cfg.url ?? '');
  const sec = getSecrets()?.immich || {};
  return {
    enabled: cfg.enabled === true,
    url,
    key: override.key || (sec.apiKey && sec.origin === originOf(url) ? sec.apiKey : ''),
    insecureTls: typeof override.insecureTls === 'boolean' ? override.insecureTls : cfg.insecureTls === true,
  };
}

/** GET /api/admin/immich/key: { set, hint, otherUrl }; `otherUrl`: the stored key is for another address than the saved one. */
export function keyStatus() {
  const { apiKey } = getSecrets()?.immich || {};
  const s = immichSettings();
  return { ...immichKeyStatus(apiKey), otherUrl: Boolean(apiKey && s.url && !s.key) };
}

/** Stores a key for the server at `url` ('' removes it). */
export function saveKey(key, url) {
  const before = immichSettings().key;
  updateSecrets((s) => { s.immich = key ? { apiKey: key, origin: originOf(normalizeImmichUrl(url)) } : {}; });
  if (immichSettings().key !== before) keyChanged();
}

/** Enabled, with a URL and a key. */
export const immichUsable = (s = immichSettings()) => Boolean(s.enabled && s.url && s.key);

// ---------------------------------------------------------------------------------------------------------------
// HTTP

async function call(s, p, { method = 'GET', json, accept = 'application/json', maxBytes = ANSWER_MAX_BYTES, timeout = 15_000, read } = {}) {
  if (!s.url) throw new ImmichError('not_configured');
  const headers = { accept, ...(s.key ? { 'x-api-key': s.key } : {}), ...(json ? { 'content-type': 'application/json' } : {}) };
  let res;
  try {
    res = await requestBuffer(`${s.url}${p}`, { method, headers, body: json ? JSON.stringify(json) : undefined, insecureTls: s.insecureTls, maxBytes, timeout, read });
  } catch (err) {
    throw new ImmichError(/too large/i.test(err.message) ? 'too_large' : 'unreachable', err.message);
  }
  if (res.status < 200 || res.status >= 300) {
    // Only `message` is read from an error body.
    let message = '';
    try {
      const j = JSON.parse(res.buffer.toString('utf8'));
      if (typeof j?.message === 'string') message = j.message;
      else if (Array.isArray(j?.message)) message = j.message.filter((m) => typeof m === 'string').join('; ');
    } catch { /* not JSON */ }
    throw new ImmichError(errorCodeFor(res.status), (message || `HTTP ${res.status}`).slice(0, 200), res.status);
  }
  return res;
}

async function callJson(s, p, opts) {
  const res = await call(s, p, opts);
  try {
    return JSON.parse(res.buffer.toString('utf8'));
  } catch {
    throw new ImmichError('bad_response', 'Invalid JSON');
  }
}

const versions = new Map(); // url → { at, v }

/** Server version: /api/server/version, or /api/server-info/version on servers older than 1.118. Cached 10 min. */
export async function serverVersion(s = immichSettings(), { fresh = false } = {}) {
  const hit = versions.get(s.url);
  if (!fresh && hit && Date.now() - hit.at < VERSION_TTL) return hit.v;
  let j;
  try {
    j = await callJson(s, '/api/server/version');
  } catch (err) {
    if (err.code !== 'not_found') throw err;
    j = await callJson(s, '/api/server-info/version');
  }
  const v = parseVersion(j);
  if (!v) throw new ImmichError('bad_response', 'Unknown version');
  versions.set(s.url, { at: Date.now(), v });
  return v;
}

/**
 * Admin test: version, then the key (`/api/api-keys/me` lists its permissions; servers without it are checked with
 * the album list). Returns { ok, version?, missingScopes?, error? }; `error` is a code, never Immich's text.
 */
export async function testConnection(override = {}) {
  const s = immichSettings(override);
  if (!s.url) return { ok: false, error: 'not_configured' };
  let version = '';
  try {
    version = versionText(await serverVersion(s, { fresh: true }));
    if (!s.key) return { ok: false, version, error: getSecrets()?.immich?.apiKey ? 'key_other_url' : 'key_missing' };
    let missing = [];
    try {
      const me = await callJson(s, '/api/api-keys/me');
      missing = missingScopes(me?.permissions);
    } catch (err) {
      if (err.code !== 'not_found' && err.code !== 'missing_scope') throw err;
      await callJson(s, '/api/albums');
    }
    return { ok: true, version, missingScopes: missing };
  } catch (err) {
    return { ok: false, ...(version ? { version } : {}), error: err instanceof ImmichError ? err.code : 'unreachable' };
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Albums and their assets

const coverIds = new Set();
/** Videos the admin has been shown to choose from (albumVideos): id → version. Only an admin session may load them. */
const offered = new Map();
const MAX_OFFERED = 20_000;
/** Some screen plays videos of the album, among its photos or as videos. */
const inUse = (albumId) => videoSelections().some((x) => x.albumId === albumId) || selections().some((x) => x.albumId === albumId && !x.fav && wantsVideos(x.clips));

/** Albums for the admin picker (owned and shared with the key's user), by name. */
export async function listAlbums() {
  const s = immichSettings();
  if (!immichUsable(s)) throw new ImmichError('not_configured');
  const j = await callJson(s, '/api/albums');
  if (!Array.isArray(j)) throw new ImmichError('bad_response');
  const out = j.map(mapAlbum).filter(Boolean);
  for (const a of out) if (a.cover) coverIds.add(a.cover);
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** The list of videos of an album that the admin only looked at is not kept. */
export function dropUnused(albumId) {
  if (inUse(albumId)) return;
  lists.delete(listKey(albumId, false, 'VIDEO'));
  try { fs.rmSync(albumFile(albumId, false, 'VIDEO'), { force: true }); } catch { /* one small file more */ }
}

/** The videos of an album for the admin to choose one: [{ id, name, takenAt?, duration?, poster }], as the album has them now. */
export async function albumVideos(albumId) {
  const s = immichSettings();
  if (!immichUsable(s)) throw new ImmichError('not_configured');
  const items = await refreshList(s, listEntry(albumId, false, 'VIDEO'), albumId, false, 'VIDEO');
  dropUnused(albumId);
  for (const it of items) {
    offered.delete(it.id);
    offered.set(it.id, it.v);
  }
  for (const id of offered.keys()) {
    if (offered.size <= MAX_OFFERED) break;
    offered.delete(id);
  }
  return items.map((it) => ({
    id: it.id, name: it.name || '', ...(it.t ? { takenAt: it.t.slice(0, 10) } : {}), ...(it.d > 0 ? { duration: it.d } : {}), poster: `/media/immich/${it.id}?v=${it.v}&s=thumb`,
  }));
}

/**
 * One page loop over POST /api/search/metadata. The request shape lives only here (Immich 3.2 added a newer form).
 * `take(photo)` gets each one and says how many came so far: only what it keeps of it stays in memory.
 */
async function searchAssets(s, albumId, favoritesOnly, type, take) {
  let page = 1;
  for (let i = 0; i < Math.ceil(MAX_ALBUM_ASSETS / PAGE_SIZE) + 1; i++) {
    let seen = 0;
    const pieces = jsonArrayPieces(/"assets"\s{0,20}:\s{0,20}\{[^[\]{}]{0,900}"items"\s{0,20}:\s{0,20}\[/, (a) => (seen = take(a)) >= MAX_ALBUM_ASSETS, ASSET_MAX);
    await call(s, '/api/search/metadata', {
      method: 'POST', maxBytes: PAGE_MAX_BYTES, read: pieces.push,
      json: { albumIds: [albumId], type, withExif: true, size: PAGE_SIZE, page, ...(favoritesOnly ? { isFavorite: true } : {}) },
    });
    if (!pieces.found()) throw new ImmichError('bad_response');
    const next = Number(/"nextPage"\s{0,20}:\s{0,20}"?(\d{1,9})/.exec(pieces.around())?.[1]);
    if (seen >= MAX_ALBUM_ASSETS || !Number.isInteger(next) || next <= page) break;
    page = next;
  }
}

/** The photos of an album in one answer; `take` as in searchAssets. */
async function albumRouteAssets(s, albumId, take) {
  const pieces = jsonArrayPieces(/"assets"\s{0,20}:\s{0,20}\[/, (a) => take(a) >= MAX_ALBUM_ASSETS, ASSET_MAX);
  try {
    await call(s, `/api/albums/${albumId}?withoutAssets=false`, { maxBytes: ALBUM_MAX_BYTES, timeout: 60_000, read: pieces.push });
  } catch (err) {
    // Immich answers 400 "Not found or no album.read access" for a deleted album or one the key cannot read
    if (err.status === 400 || err.status === 404) throw new ImmichError('not_found', err.message, err.status);
    throw err;
  }
  if (!pieces.found()) throw new ImmichError('bad_response');
}

async function fetchAlbum(s, albumId, favoritesOnly, type = 'IMAGE') {
  const v = await serverVersion(s);
  const out = [];
  let seen = 0;
  const take = (a) => {
    if (showableAsset(a, { favoritesOnly, type })) out.push(type === 'VIDEO' ? compactVideo(a) : compactAsset(a));
    return ++seen;
  };
  const whole = () => albumRouteAssets(s, albumId, take);
  if (usesSearch(v)) {
    try {
      await searchAssets(s, albumId, favoritesOnly, type, take);
    } catch (err) {
      // 400: the search refused the album (no access, or a server without albumIds): ask the album itself
      if (err.status !== 400) throw err;
      out.length = seen = 0;
      await whole();
    }
  } else await whole();
  if (seen >= MAX_ALBUM_ASSETS) console.warn(`[immich] album ${albumId}: only its first ${MAX_ALBUM_ASSETS} photos are used`);
  return out;
}

/** albumId|fav (|v for the videos of the album) → { items, byId, at, failAt, error, missing, inflight } */
const lists = new Map();
/** Bumped by clearLists: a fetch that started before it is dropped (it belongs to the old server or key). */
let listsGen = 0;
const listKey = (albumId, fav, type = 'IMAGE') => `${albumId}|${fav ? 1 : 0}${type === 'VIDEO' ? '|v' : ''}`;
const albumsDir = () => path.join(paths.data, 'immich', 'albums');
const albumFile = (albumId, fav, type = 'IMAGE') => path.join(albumsDir(), `${albumId}${fav ? '-fav' : ''}${type === 'VIDEO' ? '-video' : ''}.json`);

function setItems(e, items, at) {
  e.items = items;
  e.byId = new Map(items.map((it) => [it.id, it.v]));
  e.live = new Set(items.map((it) => it.l).filter(Boolean));
  e.at = at;
}

function listEntry(albumId, fav, type = 'IMAGE') {
  const k = listKey(albumId, fav, type);
  let e = lists.get(k);
  if (e) return e;
  e = { items: null, byId: new Map(), live: new Set(), at: 0, failAt: 0, error: null, missing: false, inflight: null };
  try {
    const d = JSON.parse(fs.readFileSync(albumFile(albumId, fav, type), 'utf8'));
    if (Array.isArray(d?.items) && Number.isFinite(d.at) && Date.now() - d.at < STALE_MAX) {
      setItems(e, d.items.filter((it) => it && typeof it.id === 'string' && IMMICH_ID_RE.test(it.id)), d.live ? d.at : Math.min(d.at, Date.now() - LIST_TTL)); // (saved before Live Photos were read: again soon)
    }
  } catch { /* nothing on disk yet */ }
  lists.set(k, e);
  return e;
}

function refreshList(s, e, albumId, fav, type = 'IMAGE') {
  if (e.inflight) return e.inflight;
  const gen = listsGen;
  e.inflight = reading(() => fetchAlbum(s, albumId, fav, type))
    .then((items) => {
      if (gen !== listsGen) return [];
      setItems(e, items, Date.now());
      Object.assign(e, { failAt: 0, error: null, missing: false });
      try {
        fs.mkdirSync(albumsDir(), { recursive: true });
        writeFileAtomic(albumFile(albumId, fav, type), JSON.stringify({ at: e.at, live: true, items }));
      } catch (err) {
        console.warn('[immich] album list not saved:', err.message);
      }
      return items;
    }, (err) => {
      if (gen !== listsGen) throw err;
      e.failAt = Date.now();
      e.error = err instanceof ImmichError ? err.code : 'unreachable';
      if (e.error === 'not_found') {
        // deleted or no longer shared: skipped (the other albums still play), flagged in the admin
        e.missing = true;
        setItems(e, [], Date.now());
      }
      console.warn(`[immich] album ${albumId}: ${e.error}`);
      throw err;
    })
    .finally(() => { e.inflight = null; });
  return e.inflight;
}

async function albumItems(s, albumId, fav, type = 'IMAGE') {
  const e = listEntry(albumId, fav, type);
  const age = Date.now() - e.at;
  if (e.items && age < LIST_TTL) return e.items;
  const failedRecently = e.failAt && Date.now() - e.failAt < FAIL_TTL;
  if (e.items && age < STALE_MAX) {
    if (!failedRecently) refreshList(s, e, albumId, fav, type).catch(() => {});
    return e.items;
  }
  if (failedRecently) return [];
  try {
    return await refreshList(s, e, albumId, fav, type);
  } catch {
    return [];
  }
}

/**
 * Photos of a screen's selection ({ albumIds, favoritesOnly }), merged, duplicates removed. [] when unusable. `clips`
 * (core/clipsCore.js): the videos of the albums too, or only them; a video has `d`, its length.
 */
export async function immichItems(sel, clips) {
  const s = immichSettings();
  const ids = Array.isArray(sel?.albumIds) ? sel.albumIds.slice(0, MAX_IMMICH_ALBUMS) : [];
  if (!immichUsable(s) || !ids.length) return [];
  const fav = sel.favoritesOnly === true;
  const of = (type) => Promise.all(ids.map((id) => albumItems(s, id, fav, type))).then(mergeItems);
  const [photos, videos] = await Promise.all([of('IMAGE'), wantsVideos(clips) ? of('VIDEO') : []]);
  // the clip of a Live Photo is no video of its own
  const live = new Set(photos.map((it) => it.l).filter(Boolean));
  return [...(wantsStills(clips) ? photos : []), ...videos.filter((it) => !live.has(it.id))];
}

/**
 * The videos of Immich albums (the Vídeos screen and the Vídeo card, server/videos.js), merged, duplicates removed:
 * [{ id, t, name, v, d }]. [] when unusable.
 */
export async function immichVideoItems(albumIds) {
  const s = immichSettings();
  const ids = Array.isArray(albumIds) ? albumIds.filter((a) => typeof a === 'string' && IMMICH_ID_RE.test(a)).slice(0, MAX_IMMICH_ALBUMS) : [];
  if (!immichUsable(s) || !ids.length) return [];
  return mergeItems(await Promise.all(ids.map((id) => albumItems(s, id, false, 'VIDEO'))));
}

/** Video albums in use: [{ albumId, screenId, only? }] (core/screens.js screenVideoBlocks); `only`: that one video of it. */
function videoSelections(cfg = getConfig()) {
  const out = [];
  for (const sc of cfg?.screens || []) {
    for (const { block } of screenVideoBlocks(sc)) {
      if (block?.source !== 'immich') continue;
      for (const albumId of block.immichAlbumIds || []) out.push({ albumId, screenId: sc.id, ...(block.assetId ? { only: block.assetId } : {}) });
    }
  }
  return out;
}

/**
 * The video asset `id` as a video setting in use has it (of the screens in `screens` only, when given): its compact
 * item, or null. The playback proxy and the poster of a video read it.
 */
export function videoAsset(id, screens = null) {
  // among the photos (core/clipsCore.js)
  for (const sel of selections()) {
    if (!wantsVideos(sel.clips) || (screens && !screens.some((sc) => sc.id === sel.screenId))) continue;
    const e = listEntry(sel.albumId, sel.fav, 'VIDEO');
    if (e.byId.has(id)) return e.items.find((it) => it.id === id) || null;
  }
  for (const sel of videoSelections()) {
    if ((sel.only && sel.only !== id) || (screens && !screens.some((sc) => sc.id === sel.screenId))) continue;
    const e = listEntry(sel.albumId, false, 'VIDEO');
    if (!e.byId.has(id)) continue;
    return e.items.find((it) => it.id === id) || null;
  }
  return null;
}

/**
 * Selections in use: [{ albumId, fav, screenId }]; the albums of special background rules count too (all photos), and
 * those of the photo cards and sidebars with photos of their own (core/screens.js screenPhotoBlocks).
 */
function selections(cfg = getConfig()) {
  const out = [];
  for (const sc of cfg?.screens || []) {
    for (const { block: b } of screenPhotoBlocks(sc)) {
      for (const r of b?.rules || []) if (r?.photos?.source === 'immich' && r.photos.albumId) out.push({ albumId: r.photos.albumId, fav: false, screenId: sc.id, clips: r.photos.clips });
      if (b?.source !== 'immich') continue;
      for (const albumId of b.immich?.albumIds || []) out.push({ albumId, fav: b.immich.favoritesOnly === true, screenId: sc.id, clips: b.clips });
    }
  }
  return out;
}

/** `id` is the clip of a Live Photo that moves on one of `screens` (null: on any). */
function isLiveClip(id, screens) {
  return selections().some((sel) => wantsLive(sel.clips) && (!screens || screens.some((sc) => sc.id === sel.screenId)) && listEntry(sel.albumId, sel.fav).live.has(id));
}

/** Version of an asset that belongs to a selection in use (of the screens in `screens` only, when given), or null. */
function assetVersion(id, screens = null) {
  for (const sel of selections()) {
    if (screens && !screens.some((sc) => sc.id === sel.screenId)) continue;
    // listEntry: after a restart the list comes back from disk (no fetch), so displays keep their current batch
    const v = listEntry(sel.albumId, sel.fav).byId.get(id);
    if (v !== undefined) return v;
  }
  // the poster of a video some screen plays (Vídeos, the Vídeo card)
  return videoAsset(id, screens)?.v ?? null;
}

/** Fetch again every album in use now (admin "Refresh now"). */
export async function refreshAll() {
  const s = immichSettings();
  if (!immichUsable(s)) return;
  const seen = new Set();
  const picked = selections();
  await Promise.all([...picked, ...picked.filter((x) => wantsVideos(x.clips)).map((x) => ({ ...x, type: 'VIDEO' })), ...videoSelections().map((x) => ({ ...x, fav: false, type: 'VIDEO' }))].map(({ albumId, fav, type = 'IMAGE' }) => {
    const k = listKey(albumId, fav, type);
    if (seen.has(k)) return null;
    seen.add(k);
    return refreshList(s, listEntry(albumId, fav, type), albumId, fav, type).catch(() => {});
  }));
}

/** Forget every album list (memory and disk), e.g. when the server URL or the key changes. */
export function clearLists() {
  listsGen++;
  lists.clear();
  coverIds.clear();
  offered.clear();
  versions.clear();
  try { fs.rmSync(albumsDir(), { recursive: true, force: true }); } catch { /* ignore */ }
}

// another Immich server: its album lists and images are not this one's. Any change to the connection settings
// tells the displays to ask for a new batch, so they do not keep asking for photos that are gone.
events.on('config', (cfg, prev) => {
  if (!prev) return;
  const a = prev.immich || {}, b = cfg.immich || {};
  const urlChanged = normalizeImmichUrl(a.url) !== normalizeImmichUrl(b.url);
  if (urlChanged) {
    clearLists();
    clearCache();
  }
  if (urlChanged || (a.enabled === true) !== (b.enabled === true) || (a.insecureTls === true) !== (b.insecureTls === true)) {
    publish('photos', {});
  }
});

/** The stored key changed (admin): the lists were read with the old key, which may see other albums. */
export function keyChanged() {
  clearLists();
  publish('photos', {});
}

/** Admin status: albums in use with their state, and the image cache size. */
export function immichStatus() {
  const albums = [];
  const seen = new Set();
  for (const { albumId, fav } of selections()) {
    const k = listKey(albumId, fav);
    if (seen.has(k)) continue;
    seen.add(k);
    const e = lists.get(k);
    albums.push({
      id: albumId,
      favoritesOnly: fav,
      count: e?.items ? e.items.length : null,
      updatedAt: e?.at ? new Date(e.at).toISOString() : null,
      error: e?.error || null,
      missing: e?.missing === true,
    });
  }
  return { usable: immichUsable(), albums, cache: cacheStats() };
}

// ---------------------------------------------------------------------------------------------------------------
// Image cache and the media route

const cacheDir = () => path.join(paths.data, 'immich', 'cache');
export const cacheLimitBytes = (env = process.env) => {
  const mb = Number(env.MARCO_IMMICH_CACHE_MB);
  return (Number.isFinite(mb) && mb > 0 ? mb : 500) * 1024 * 1024;
};

const imageInflight = new Map();
/** Bumped by clearCache: an image fetch that started before it is not written into the new cache. */
let cacheGen = 0;
const limited = gate(MAX_CONCURRENT);

function cachedFile(base) {
  for (const [type, ext] of Object.entries(IMMICH_IMAGE_TYPES)) {
    const file = path.join(cacheDir(), `${base}.${ext}`);
    if (fs.existsSync(file)) return { file, type };
  }
  return null;
}

let pruneTimer = null;
function schedulePrune() {
  if (pruneTimer) return;
  pruneTimer = setInterval(() => { try { pruneCache(); } catch { /* ignore */ } }, PRUNE_EVERY);
  pruneTimer.unref?.();
}

// The light and colour of each photo (GET /api/photos tone, toneTop, rgb), measured once from its cached preview and
// kept in data/immich/stats.json by asset and version (a few hundred bytes each, at most STATS_MAX).
const STATS_MAX = 5000;
const statsFile = () => path.join(paths.data, 'immich', 'stats.json');
let statsMap = null;
let statsTimer = null;
const statsPending = new Set();

function statsStore() {
  if (statsMap) return statsMap;
  statsMap = new Map();
  try {
    const j = JSON.parse(fs.readFileSync(statsFile(), 'utf8'));
    for (const [k, v] of Object.entries(j && typeof j === 'object' ? j : {})) if (validStats(v)) statsMap.set(k, validStats(v));
  } catch { /* none yet */ }
  return statsMap;
}

/** { tone, toneTop, rgb } of an asset version once measured, else null. */
export function immichStats(id, v) {
  return statsStore().get(`${id}-${v}`) ?? null;
}

/** Measure a cached preview in the background, once. */
function measure(base, file) {
  if (statsPending.has(base) || statsStore().has(base)) return;
  statsPending.add(base);
  void toneStatsOf(file).then((s) => {
    if (!s) return;
    const m = statsStore();
    m.set(base, s);
    while (m.size > STATS_MAX) m.delete(m.keys().next().value);
    if (!statsTimer) {
      statsTimer = setTimeout(() => {
        statsTimer = null;
        try {
          fs.mkdirSync(path.dirname(statsFile()), { recursive: true });
          writeFileAtomic(statsFile(), JSON.stringify(Object.fromEntries(statsStore())));
        } catch (err) { console.warn('[immich] stats write failed:', err.message); }
      }, 5000);
      statsTimer.unref?.();
    }
  }).finally(() => statsPending.delete(base));
}

/** Image of an asset (`size` preview or thumbnail) from the disk cache, fetched from Immich on a miss. */
export async function cachedImage(id, v, size = 'preview') {
  const base = `${id}-${v}${size === 'thumbnail' ? '-t' : ''}`;
  const hit = cachedFile(base);
  if (hit) {
    const now = new Date();
    try { fs.utimesSync(hit.file, now, now); } catch { /* LRU only */ }
    if (size === 'preview') measure(base, hit.file);
    return hit;
  }
  if (imageInflight.has(base)) return imageInflight.get(base);
  const gen = cacheGen;
  const p = limited(async () => {
    const res = await call(immichSettings(), `/api/assets/${id}/thumbnail?size=${size}`, { accept: 'image/*', maxBytes: IMAGE_MAX_BYTES, timeout: IMAGE_TIMEOUT });
    let type = String(res.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
    if (!IMMICH_IMAGE_TYPES[type]) {
      const sniffed = type === '' || type === 'application/octet-stream' ? sniffImageType(res.buffer) : null;
      if (!sniffed) throw new ImmichError('bad_type');
      type = sniffed;
    }
    if (gen !== cacheGen) throw new ImmichError('stale');
    fs.mkdirSync(cacheDir(), { recursive: true });
    const file = path.join(cacheDir(), `${base}.${IMMICH_IMAGE_TYPES[type]}`);
    writeFileAtomic(file, res.buffer);
    schedulePrune();
    if (size === 'preview') measure(base, file);
    return { file, type };
  }).finally(() => { if (imageInflight.get(base) === p) imageInflight.delete(base); });
  imageInflight.set(base, p);
  return p;
}

/** Fetch the first photos of a batch into the cache ahead of the display (fire and forget). */
export function warm(items, n = 3) {
  if (!immichUsable()) return;
  for (const it of items.slice(0, n)) cachedImage(it.id, it.v).catch(() => {});
}

function cacheFiles() {
  let names = [];
  try { names = fs.readdirSync(cacheDir()); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (name.includes('.tmp')) continue;
    try {
      const st = fs.statSync(path.join(cacheDir(), name));
      if (st.isFile()) out.push({ name, size: st.size, mtime: st.mtimeMs });
    } catch { /* removed meanwhile */ }
  }
  return out;
}

export function cacheStats() {
  const f = cacheFiles();
  return { files: f.length, bytes: f.reduce((n, x) => n + x.size, 0) };
}

/** Remove the least recently used images until the cache fits `max` bytes. Returns the bytes removed. */
export function pruneCache(max = cacheLimitBytes()) {
  const files = cacheFiles().sort((a, b) => a.mtime - b.mtime);
  let total = files.reduce((n, x) => n + x.size, 0);
  let freed = 0;
  for (const f of files) {
    if (total <= max) break;
    try {
      fs.rmSync(path.join(cacheDir(), f.name), { force: true });
      total -= f.size;
      freed += f.size;
    } catch { /* ignore */ }
  }
  return freed;
}

export function clearCache() {
  cacheGen++;
  imageInflight.clear();
  const { bytes } = cacheStats();
  try { fs.rmSync(cacheDir(), { recursive: true, force: true }); } catch { /* ignore */ }
  return bytes;
}

/**
 * GET /media/immich/:id (after mediaAuth). Only assets of an album some screen plays are served, so this is never
 * an open door into the library; a display bound to a screen only gets that screen's photos (bound to a carousel:
 * the photos of the carousel's screens), and none of a screen while it is private with "hide photos". ?s=thumb = small album covers for the admin picker (admin session only).
 */
export async function immichMedia(req, res) {
  const id = String(req.params.id || '').toLowerCase();
  res.set('x-content-type-options', 'nosniff');
  const fail = (status, msg) => res.status(status).set('cache-control', 'no-store').type('text/plain').send(msg);
  if (!IMMICH_ID_RE.test(id)) return fail(404, 'not found');
  const access = req.displayAccess || {};
  const thumb = req.query.s === 'thumb';
  // ?w=&h=: the photo cut to that size (imageOps.js), the album covers excepted
  const want = thumb ? null : parseSize(req.query);
  if (want === 'bad') return badSize(res);
  let v;
  if (thumb) {
    if (access.via !== 'session') return fail(404, 'not found');
    v = coverIds.has(id) ? 'c' : assetVersion(id) ?? offered.get(id);
  } else {
    // a credential reads the photos of its screen (or its carousel's screens); open mode, every screen; a screen
    // that is private with "hide photos" serves none of its photos (displayAccess.js mediaScreens)
    const screens = mediaScreens(getConfig(), access);
    if (screens && !screens.length) return fail(404, 'not found');
    v = assetVersion(id, screens) ?? (screens ? null : offered.get(id));
  }
  if (v === null || v === undefined) return fail(404, 'not found');
  if (!immichUsable()) return fail(503, 'immich not configured');
  try {
    const { file, type } = await cachedImage(id, v, thumb ? 'thumbnail' : 'preview');
    res.set('cache-control', mediaCache(req, 2592000));
    const plain = () => {
      res.type(type);
      res.sendFile(file, (err) => { if (err && !res.headersSent) fail(502, 'immich unavailable'); });
    };
    if (want) await sendSized(res, file, `immich|${id}|${v}`, want, null, plain);
    else plain();
  } catch (err) {
    if (!(err instanceof ImmichError)) console.warn('[immich] image failed:', err.message);
    fail(502, 'immich unavailable');
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Video playback (the Vídeos screen and the Vídeo card): streamed from Immich, with no copy on this server

/**
 * GET /media/immich-video/:id (after mediaAuth): the video of an asset a screen's video settings play (the Vídeos layout
 * or a Vídeo card, or among its photos: core/clipsCore.js, the clip of a Live Photo too; of the screens the credential may read; none while a screen is private with "hide photos"),
 * streamed from Immich's /api/assets/{id}/video/playback with the server's key. The display's Range header goes along
 * when it is a plain single range; the answer keeps Immich's status (200, 206 or 416) and its range headers.
 */
export function immichVideoMedia(req, res) {
  const id = String(req.params.id || '').toLowerCase();
  res.set('x-content-type-options', 'nosniff');
  const fail = (status, msg) => {
    if (!res.headersSent) res.status(status).set('cache-control', 'no-store').type('text/plain').send(msg);
    else res.destroy();
  };
  if (!IMMICH_ID_RE.test(id)) return fail(404, 'not found');
  const screens = mediaScreens(getConfig(), req.displayAccess || {});
  if (screens && !screens.length) return fail(404, 'not found');
  if (!videoAsset(id, screens) && !isLiveClip(id, screens) && !(screens === null && offered.has(id))) return fail(404, 'not found');
  const s = immichSettings();
  if (!immichUsable(s)) return fail(503, 'immich not configured');
  let u;
  try { u = new URL(`${s.url}/api/assets/${id}/video/playback`); } catch { return fail(503, 'immich not configured'); }
  proxyVideo(req, res, {
    url: u, insecureTls: s.insecureTls, cache: mediaCache(req, VIDEO_KEEP_SEC), fail, label: 'immich', headers: (challenge) => (challenge ? null : { 'x-api-key': s.key }),
    type: (t) => (/^video\/[a-z0-9.+-]+$/.test(t) ? t : 'video/mp4'),
  });
}

/** Tests: forget every cache in memory. */
export function _reset() {
  lists.clear();
  coverIds.clear();
  offered.clear();
  versions.clear();
  imageInflight.clear();
  statsMap = null;
  statsPending.clear();
}
