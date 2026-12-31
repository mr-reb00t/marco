// registry of displays (SSE clients + heartbeats), persisted in data/displays.json.
// See docs/API.md and docs/ARCHITECTURE.md.
import fs from 'node:fs';
import { getConfig, paths, writeFileAtomic } from './store.js';
import { resolveScreen, screenPlaysVideo } from './core/screens.js';
import { MAX_VIDEO_PROBLEMS, VIDEO_PLACES, VIDEO_PROBLEMS } from './core/videoProblems.js';
import { isVideoFile } from './core/videoCore.js';
import { IMMICH_ID_RE } from './core/immichCore.js';
import { FOLDER_PHOTO_RE } from './core/folderCore.js';
import { videoAsset } from './immich.js';
import { folderVideo } from './photoFolders.js';
import { videoVersion } from './videos.js';
import { sessionValid } from './auth.js';
import { listClients, send, matches } from './sse.js';
import { publish, recordIdentify, readSince, trackPoller, isPolling, nextDelay, _resetPoll, MAX_POLLERS_PER_IP } from './pollHub.js';
import { logActivityThrottled } from './activity.js';
import { activeFor } from './announce.js';
import { ringPayloadFor } from './doorbell.js';
import { KIND_PRIORITY } from './core/doorbellCore.js';
import { bareScreenRequest, deviceName, isLoopbackClient, outsideHome, picturesStay, requestScreen } from './displayAccess.js';
import { carouselMembers, findTarget, isCarouselId, isTargetId, targetInfo, targetMembers } from './core/carousels.js';
import { shownInstead } from './showing.js';
import { ipBucket } from './lib/net.js';
import { listsRev } from './lists.js';
import { CARE_SWEEP_MAX_SEC, CARE_SWEEP_MIN_SEC } from './core/careCore.js';

export const MAX_DISPLAYS = 100;
/** Registry rows one credential (or, without one, one address) may hold: its own oldest offline rows make room. */
export const MAX_DISPLAYS_PER_OWNER = MAX_POLLERS_PER_IP;
const PRUNE_OFFLINE_MS = 30 * 24 * 3600_000;
const RECONNECT_LOG_MS = 10 * 60_000;
const SAVE_THROTTLE_MS = 30_000;
const CLIENT_ID_RE = /^[A-Za-z0-9_.-]{1,64}$/;

let serverVersion = '0.0.0';
let registry = null; // Map clientId → entry (DisplayInfo minus derived fields)
let loadedFrom = null;
let anonSeq = 0;
let saveTimer = null;
let dirty = false;

export function setServerVersion(v) { serverVersion = String(v || '0.0.0'); }
export const getServerVersion = () => serverVersion;

function load() {
  if (registry && loadedFrom === paths.displays) return;
  loadedFrom = paths.displays;
  registry = new Map();
  try {
    const list = JSON.parse(fs.readFileSync(paths.displays, 'utf8'));
    for (const d of Array.isArray(list) ? list : list.displays || []) {
      if (d && typeof d.clientId === 'string' && CLIENT_ID_RE.test(d.clientId) && !d.clientId.startsWith('anon-')) {
        registry.set(d.clientId, { ...d, connected: false, streams: 0, connectedAt: null });
      }
    }
  } catch { /* no file yet */ }
  prune();
}

/**
 * Connected: an open stream, or a poll in the last 4 minutes (GET /api/display/poll) by a poller that was not dropped
 * since (credential revoked, pollHub.js dropPollers).
 */
const isLive = (d, now = Date.now()) => (d.streams || 0) > 0 || isPolling(d.clientId, now);

function prune(now = Date.now(), max = MAX_DISPLAYS) {
  for (const [id, d] of registry) {
    if (!isLive(d, now) && now - Date.parse(d.lastSeen || 0) > PRUNE_OFFLINE_MS) registry.delete(id);
  }
  if (registry.size > max) {
    // Drop the oldest offline entries first.
    const offline = [...registry.values()].filter((d) => !isLive(d, now)).sort((a, b) => (a.lastSeen < b.lastSeen ? -1 : 1));
    while (registry.size > max && offline.length) registry.delete(offline.shift().clientId);
  }
}

/**
 * Who a registry row belongs to: the credential the display came in with (a hash of its key or device token), an
 * admin session, or (open mode, no credential) its address. A display id is chosen by the display itself, so a row
 * that is live under one owner is never taken over by another: that request is served but not listed, and commands
 * aimed at the id keep reaching the display that holds it.
 */
const ownerOf = (access, ip) => (access?.credHash ? `c:${String(access.credHash).slice(0, 32)}`
  : access?.via === 'session' ? 'session' : `ip:${ipBucket(String(ip || ''))}`);

/**
 * May a display of `owner` use registry row `clientId`? Not while the row is live under another owner, and not as a
 * new row when that owner already holds MAX_DISPLAYS_PER_OWNER (its own oldest offline rows go first). Makes room
 * in a full registry. Returns true when the row can be used.
 */
function mayUse(clientId, owner, now = Date.now()) {
  const d = registry.get(clientId);
  if (d) return !d.owner || d.owner === owner || !isLive(d, now);
  const mine = [...registry.values()].filter((x) => x.owner === owner);
  if (mine.length >= MAX_DISPLAYS_PER_OWNER) {
    const offline = mine.filter((x) => !isLive(x, now)).sort((a, b) => (a.lastSeen < b.lastSeen ? -1 : 1));
    while (mine.length >= MAX_DISPLAYS_PER_OWNER && offline.length) {
      registry.delete(offline.shift().clientId);
      mine.pop();
    }
    if (mine.length >= MAX_DISPLAYS_PER_OWNER) return false;
  }
  if (registry.size >= MAX_DISPLAYS) prune(now, MAX_DISPLAYS - 1);
  return registry.size < MAX_DISPLAYS;
}

/** Persist (throttled). Anonymous entries (old builds) are not persisted. */
function scheduleSave() {
  dirty = true;
  if (saveTimer) return;
  saveTimer = setTimeout(() => { saveTimer = null; flushDisplays(); }, SAVE_THROTTLE_MS);
  saveTimer.unref?.();
}

export function flushDisplays() {
  if (!registry || !dirty) return;
  dirty = false;
  const list = [...registry.values()].filter((d) => !d.clientId.startsWith('anon-'))
    .map(({ streams, connected, connectedAt, ...d }) => d);
  try { writeFileAtomic(paths.displays, JSON.stringify(list, null, 2)); } catch (err) { console.warn('[displays] save failed:', err.message); }
}

/** "Chromium 128 · Linux aarch64" from a user agent string. */
export function shortUserAgent(ua) {
  ua = String(ua || '');
  if (!ua) return '';
  const browsers = [
    ['Edge', /Edg(?:e|A|iOS)?\/(\d+)/], ['Opera', /OPR\/(\d+)/], ['Samsung Internet', /SamsungBrowser\/(\d+)/],
    ['Firefox', /(?:Firefox|FxiOS)\/(\d+)/], ['Chromium', /Chromium\/(\d+)/], ['Chrome', /(?:Chrome|CriOS)\/(\d+)/],
    ['Safari', /Version\/(\d{1,4})[\d.]* (?:Mobile\/\S+ )?Safari/], ['curl', /curl\/(\d+)/],
  ];
  let browser = '';
  for (const [name, re] of browsers) {
    const m = re.exec(ua);
    if (m) { browser = `${name} ${m[1]}`; break; }
  }
  // Chromium on Raspberry Pi OS reports "Chrome/x" with "Raspbian"/"Linux armv7l"/"aarch64" in the platform.
  if (browser.startsWith('Chrome ') && /Linux (?:aarch64|armv\d+l)/.test(ua) && !/Android/.test(ua)) browser = browser.replace('Chrome', 'Chromium');
  let platform = '';
  const lin = /Linux (aarch64|armv\d+l|x86_64|i686)/.exec(ua);
  if (/Android (\d+)/.test(ua)) platform = `Android ${/Android (\d+)/.exec(ua)[1]}`;
  else if (/iPhone|iPad/.test(ua)) platform = /iPad/.test(ua) ? 'iPadOS' : 'iOS';
  else if (/CrOS/.test(ua)) platform = 'ChromeOS';
  else if (/Windows/.test(ua)) platform = 'Windows';
  else if (/Mac OS X/.test(ua)) platform = 'macOS';
  else if (lin) platform = `Linux ${lin[1]}`;
  else if (/Linux/.test(ua)) platform = 'Linux';
  return [browser || ua.split(/[\s/]/)[0].slice(0, 30), platform].filter(Boolean).join(' · ');
}

/** Slug and name of what a display is bound to (a screen or a carousel). */
function screenMeta(cfg, screenId) {
  const s = targetInfo(cfg, screenId);
  return s ? { screenId: s.id, screenSlug: s.slug, screenName: s.name } : { screenId: screenId || '', screenSlug: '', screenName: '' };
}

/**
 * What a display key (?screen= value or bound id) subscribes to: { screenId, memberIds }. A screen: its id, no
 * members. A carousel: the carousel id and its screens, so live events for any of them reach the display. Empty key:
 * the default screen. A key that names nothing: { screenId: '', memberIds: null, notFound: true } (never the default
 * screen, so no screen's live events reach it).
 */
export function subscriptionFor(cfg, key) {
  const t = findTarget(cfg, key);
  if (t?.kind === 'carousel') return { screenId: t.id, memberIds: withInstead(cfg, t.id, carouselMembers(cfg, t.carousel)) };
  const r = resolveScreen(cfg, key);
  if (r.fallback) return { screenId: '', memberIds: null, notFound: true };
  return { screenId: r.screen.id, memberIds: withInstead(cfg, r.screen.id, null) };
}

/** `memberIds` of what a target gets live events for, with the screen it shows instead of its own (showing.js). */
function withInstead(cfg, targetId, memberIds) {
  const s = shownInstead(cfg, targetId);
  return s ? [...new Set([...(memberIds ?? [targetId]), s.id])] : memberIds;
}

/** Screens behind a client: its carousel's screens, or its own screen. */
const membersOf = (c) => (Array.isArray(c.memberIds) && c.memberIds.length ? c.memberIds : [c.screenId]);

/** Announcements still running on any of `ids` (screens with alerts off left out), each once. */
function activeOn(cfg, ids) {
  const out = [];
  const seen = new Set();
  for (const id of ids) {
    const s = cfg.screens.find((x) => x.id === id);
    if (s?.alerts.enabled === false) continue;
    for (const a of activeFor(id)) if (!seen.has(a.id)) { seen.add(a.id); out.push(a); }
  }
  return out;
}

/** A doorbell payload's priority (absent: its kind's default). */
const alertPriority = (p) => (Number.isInteger(p.priority) ? p.priority : KIND_PRIORITY[p.kind === 'motion' ? 'motion' : 'ring']);

/**
 * The alert a display of `ids` shows (a carousel has several member screens): the most important one (#62), then
 * the latest; null when none rings.
 */
export function ringOn(ids) {
  let best = null;
  for (const id of ids) {
    const r = ringPayloadFor(id);
    if (!r) continue;
    const pri = alertPriority(r);
    if (!best || pri > best.pri || (pri === best.pri && (r.updatedAt || '') > (best.r.updatedAt || ''))) best = { r, pri };
  }
  return best ? best.r : null;
}

function blankEntry(clientId, now) {
  return {
    clientId, screenKey: '', screenId: '', ip: '', userAgent: '', firstSeen: now, lastSeen: now,
    viewport: null, screenRes: null, dpr: null, webgl: null, lite: null, version: null, build: null,
    night: null, nightOverride: null, uptimeSec: null, lastError: null, lastConnectAt: null, touch: null,
    streams: 0, connectedAt: null, access: 'open', deviceId: null, outside: '', showingScreenId: null, client: null, supports: null,
  };
}

/** How a request was let in (displayAccess.js), as remembered for a stream / registry entry. */
function accessOf(req) {
  const a = req?.displayAccess;
  if (!a) return { via: 'open', screenId: null, deviceId: null };
  return { via: a.via, screenId: a.screenId || null, deviceId: a.device?.id || null };
}

/** What a stream keeps to re-check its credential later (displayAccess.js revalidateStreams). */
function streamAccess(req) {
  const a = accessOf(req);
  const d = req?.displayAccess;
  if (d?.credHash) a.credHash = d.credHash;
  // this machine itself (all-in-one kiosk): may stay on the default screen (revalidateStreams)
  if (req && isLoopbackClient(req)) a.local = true;
  if (req) a.outside = outsideHome(req);
  // Admin-session streams: the request (its cookie session) is re-checked on logout / epoch rotation / heartbeat.
  if (d?.via === 'session') {
    Object.defineProperty(a, 'authReq', { value: req, enumerable: false });
    a.sid = typeof req.session?.sid === 'string' ? req.session.sid : null;
  }
  return a;
}

/** Screen or carousel id bound to the request's key / device token (null: none, or it no longer exists). */
function boundScreen(cfg, req) {
  const id = req?.displayAccess?.screenId;
  return id && isTargetId(cfg, id) ? id : null;
}

/**
 * The admin's preview gets live updates and is not listed as a connected display. Only with an admin session: anyone
 * else that says so is a display like any other, in sight of the owner.
 */
const isPreview = (req) => req?.query?.preview === '1' && sessionValid(req);

/** Values for sseHandler's `init`: parse ?screen / ?client of the stream request (a key / device decides the screen). */
export function streamInit(req) {
  const bound = boundScreen(getConfig(), req);
  const screenKey = bound || (typeof req.query?.screen === 'string' ? req.query.screen.trim().slice(0, 64) : '');
  const raw = typeof req.query?.client === 'string' ? req.query.client.trim() : '';
  const anonymous = !CLIENT_ID_RE.test(raw) || raw.startsWith('anon-');
  const sub = subscriptionFor(getConfig(), screenKey);
  const preview = isPreview(req);
  const access = streamAccess(req);
  load();
  // an id live under another credential (or full registry): served, but not listed and not reachable by that id
  const unlisted = !anonymous && !preview && !mayUse(raw, ownerOf(access, req.ip));
  const clientId = anonymous ? `anon-${++anonSeq}` : unlisted ? `anon-unlisted-${++anonSeq}` : raw;
  return {
    screenKey, ...sub, clientId: preview ? `anon-preview-${++anonSeq}` : clientId, anonymous: anonymous || preview || unlisted, preview,
    ...(unlisted ? { unlisted: true } : {}), access,
  };
}

/** StreamHello payload for a new SSE client. */
export function streamHello(client) {
  const cfg = getConfig();
  const s = targetInfo(cfg, client.screenId);
  const ids = membersOf(client);
  return {
    revision: cfg.revision,
    // the own lists change without a config save: a display that was away compares this one too
    listsRev: listsRev(),
    screenId: client.screenId,
    // what the display is bound to: a screen, or a carousel (then screenId is the carousel's id)
    targetKind: s?.kind || 'screen',
    slug: s?.slug || '',
    clientId: client.anonymous ? null : client.clientId,
    serverVersion,
    now: new Date().toISOString(),
    // Lets a reconnecting display drop announcements cleared while it was offline (clear events aren't replayed).
    activeAnnouncementIds: activeOn(cfg, ids).map((a) => a.id),
    // The doorbell ring on this screen (null = none): a display that missed `doorbell-end` while offline closes it.
    doorbellId: ringOn(ids)?.id ?? null,
  };
}

export function onStreamOpen(client) {
  load();
  // an unknown screen (only reachable without displayAuth, which answers 404 first) is never registered
  if (client.notFound) return;
  if (client.preview || client.unlisted) {
    for (const a of activeOn(getConfig(), membersOf(client))) send(client, 'announce', a);
    replayDoorbell(client);
    return;
  }
  const nowIso = new Date().toISOString();
  const nowMs = Date.now();
  let d = registry.get(client.clientId);
  const isNew = !d;
  if (!d) {
    // A kiosk restart may come back with a new id: drop offline entries from the same ip + screen.
    for (const [id, x] of registry) {
      if (!isLive(x, nowMs) && x.ip === client.ip && x.screenId === client.screenId) registry.delete(id);
    }
    d = blankEntry(client.clientId, nowIso);
    registry.set(client.clientId, d);
  }
  d.owner = ownerOf(client.access, client.ip);
  const wasLive = isLive(d, nowMs);
  const wasOfflineFor = wasLive ? 0 : nowMs - Date.parse(d.lastSeen || nowIso);
  d.streams = (d.streams || 0) + 1;
  d.connectedAt = wasLive ? d.connectedAt : new Date(client.since).toISOString();
  d.ip = client.ip;
  d.userAgent = client.userAgent;
  d.screenKey = client.screenKey;
  d.screenId = client.screenId;
  d.access = client.access?.via || 'open';
  d.deviceId = client.access?.deviceId || null;
  d.outside = client.access?.outside || '';
  d.lastSeen = nowIso;
  d.lastConnectAt = nowIso;
  prune(nowMs);
  scheduleSave();
  if (isNew || (!wasLive && wasOfflineFor > RECONNECT_LOG_MS)) {
    const m = screenMeta(getConfig(), client.screenId);
    // /api/stream is public: brand-new / anonymous ids are throttled per ip + screen (and globally), so
    // opening thousands of streams can't flush the audit log.
    const key = isNew || client.anonymous ? `new|${client.ip}|${client.screenId}` : `id|${client.clientId}`;
    logActivityThrottled('display.connected', key, { everyMs: RECONNECT_LOG_MS, perMinute: 20 }, {
      actor: 'system', ip: client.ip,
      data: { clientId: client.anonymous ? null : client.clientId, screen: m.screenSlug, ua: shortUserAgent(client.userAgent) },
    });
  }
  // Replay announcements that are still running for this screen (display dedupes by id).
  for (const a of activeOn(getConfig(), membersOf(client))) send(client, 'announce', a);
  replayDoorbell(client);
}

/** A display that connects while its screen rings gets the ring (the display dedupes by id). */
function replayDoorbell(client) {
  const d = ringOn(membersOf(client));
  if (d) send(client, 'doorbell', d);
}

// ---------- poll channel (GET /api/display/poll) ----------
const POLL_SAVE_MS = 5 * 60_000;

/** A display polled: register it like an opened stream, without the 25 s stream bookkeeping. */
function notePoll(client, req, nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const ip = client.ip;
  let d = registry.get(client.clientId);
  const wasLive = Boolean(d) && isLive(d, nowMs);
  // Not tracked (an id live under another credential, too many pollers or client ids from this ip): served, not listed.
  const owner = ownerOf(client.access, ip);
  if (!mayUse(client.clientId, owner, nowMs)) return;
  if (!trackPoller(client, nowMs)) return;
  const isNew = !d;
  if (!d) {
    for (const [id, x] of registry) {
      if (!isLive(x, nowMs) && x.ip === ip && x.screenId === client.screenId) registry.delete(id);
    }
    d = blankEntry(client.clientId, nowIso);
    registry.set(client.clientId, d);
  }
  d.owner = owner;
  const wasOfflineFor = wasLive ? 0 : nowMs - Date.parse(d.lastSeen || nowIso);
  const access = client.access?.via || 'open';
  const changed = isNew || !wasLive || d.screenId !== client.screenId || d.screenKey !== client.screenKey || d.ip !== ip
    || d.access !== access || nowMs - Date.parse(d.lastSeen || 0) > POLL_SAVE_MS;
  if (!wasLive) {
    d.connectedAt = nowIso;
    d.lastConnectAt = nowIso;
  }
  d.ip = ip;
  d.userAgent = String(req?.get?.('user-agent') || d.userAgent || '').slice(0, 300);
  d.screenKey = client.screenKey;
  d.screenId = client.screenId;
  d.access = access;
  d.deviceId = client.access?.deviceId || null;
  d.outside = client.access?.outside || '';
  d.lastSeen = nowIso;
  if (!changed) return;
  prune(nowMs);
  scheduleSave();
  if (isNew || wasOfflineFor > RECONNECT_LOG_MS) {
    const m = screenMeta(getConfig(), client.screenId);
    const key = isNew ? `new|${ip}|${client.screenId}` : `id|${client.clientId}`;
    logActivityThrottled('display.connected', key, { everyMs: RECONNECT_LOG_MS, perMinute: 20 }, {
      actor: 'system', ip,
      data: { clientId: client.clientId, screen: m.screenSlug, ua: shortUserAgent(d.userAgent) },
    });
  }
}

/**
 * GET /api/display/poll?client=&cursor=&rev=&hidden=&preview= → PollResponse. The commands are the SSE events
 * since `cursor`, already filtered to this display; a reset replays the announcements still active on its screen.
 * Preview polls get the commands but are not registered as displays.
 */
export function pollDisplay(req, nowMs = Date.now()) {
  load();
  const cfg = getConfig();
  const q = req.query || {};
  const { screen, carousel } = requestScreen(cfg, req);
  const raw = typeof q.client === 'string' ? q.client.trim() : '';
  const preview = isPreview(req);
  let anonymous = preview || !CLIENT_ID_RE.test(raw) || raw.startsWith('anon-');
  // an id live under another credential: served, but polls as an anonymous display (no commands aimed at that id)
  if (!anonymous && !mayUse(raw, ownerOf(streamAccess(req), req?.ip), nowMs)) anonymous = true;
  const bound = boundScreen(cfg, req);
  // a display on a carousel is registered under the carousel and gets the live events of all its screens
  const key = bound || (typeof q.screen === 'string' ? q.screen.trim().slice(0, 64) : '');
  const home = carousel ? null : subscriptionFor(cfg, key);
  const instead = home && home.screenId !== screen.id && shownInstead(cfg, home.screenId) ? screen.id : '';
  const sub = carousel ? { screenId: carousel.id, memberIds: carouselMembers(cfg, carousel) } : instead ? home : { screenId: screen.id, memberIds: null };
  const client = {
    clientId: anonymous ? '' : raw,
    ...sub,
    screenKey: key,
    anonymous,
    preview,
    ip: req?.ip || '',
    // credential details, re-checked by displayAccess.js revalidateStreams like an open stream's
    access: streamAccess(req),
  };
  if (!anonymous) notePoll(client, req, nowMs);
  const ids = membersOf(client);
  const out = readSince(typeof q.cursor === 'string' ? q.cursor : '', client, (id) => targetInfo(cfg, id), nowMs);
  const active = () => activeOn(cfg, ids);
  const ringing = out.reset ? ringOn(ids) : null;
  const commands = out.reset
    ? [...active().map((a) => ({ ...a, type: 'announce' })), ...(ringing ? [{ ...ringing, type: 'doorbell' }] : [])]
    : out.commands;
  const res = {
    revision: cfg.revision,
    ...(out.reset ? { listsRev: listsRev() } : {}),
    // the screen or carousel this display is bound to, or the screen it shows instead: another one later (device moved,
    // told to show something else) reloads the page
    screenId: instead || client.screenId,
    targetKind: carousel ? 'carousel' : 'screen',
    now: new Date(nowMs).toISOString(),
    serverVersion,
    cursor: out.cursor,
    reset: out.reset,
    commands,
    next: nextDelay(q.hidden === '1', nowMs),
  };
  if (out.reset || commands.some((c) => c.type === 'announce' || c.type === 'announce-clear')) {
    res.activeAnnouncementIds = active().map((a) => a.id);
  }
  if (out.reset) res.doorbellId = ringing?.id ?? null;
  return res;
}

export function onStreamClose(client) {
  load();
  if (client.preview) return;
  const d = registry.get(client.clientId);
  if (!d) return;
  d.streams = Math.max(0, (d.streams || 1) - 1);
  d.lastSeen = new Date().toISOString();
  if (!isLive(d)) d.connectedAt = null;
  scheduleSave();
}

// ---------- heartbeat (§4.3) ----------
const clampStr = (v, max = 200) => (typeof v === 'string' ? v.slice(0, max) : null);
const finite = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : null);
const wh = (v) => {
  if (!v || typeof v !== 'object') return null;
  const w = finite(v.w, 0, 100000);
  const h = finite(v.h, 0, 100000);
  return w === null || h === null ? null : { w: Math.round(w), h: Math.round(h) };
};
const boolOrNull = (v) => (typeof v === 'boolean' ? v : null);

/** What sends heartbeats: Marco's web display, or a native app (the Tizen app, for example). */
export const CLIENT_KINDS = ['web', 'native'];
/** The web display, which sends no `client`. */
const WEB_CLIENT = Object.freeze({ kind: 'web', platform: null, app: null, version: null });
/** Most entries kept from `supports`. */
export const MAX_SUPPORTS = 200;
/**
 * One entry of `supports`: a layout id ("bigCalendar", "canvas") or "canvas:" and a Personalizado card kind
 * ("canvas:clock.digital", "canvas:group" for a group inside a Rotativa).
 */
export const SUPPORT_RE = /^(?:[a-z][A-Za-z0-9]{0,31}|canvas:[a-z][a-z0-9]{0,23}(?:\.[a-z][a-z0-9]{0,23}){0,3})$/;

/** A short one-line text: control and format characters become spaces, spaces fold, at most `max` characters; null when empty. */
const label = (v, max) => {
  if (typeof v !== 'string') return null;
  const s = [...v.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trimEnd();
  return s || null;
};

/** DisplayHeartbeat.client: a kind other than 'web' or 'native', or no object at all, is the web display. */
function sanitizeClient(c) {
  if (!c || typeof c !== 'object' || Array.isArray(c) || !CLIENT_KINDS.includes(c.kind)) return WEB_CLIENT;
  return { kind: c.kind, platform: label(c.platform, 40), app: label(c.app, 40), version: label(c.version, 32) };
}

/** DisplayHeartbeat.supports: the entries that match SUPPORT_RE, each once, at most MAX_SUPPORTS; null when absent. */
function sanitizeSupports(v) {
  if (!Array.isArray(v)) return null;
  const out = new Set();
  for (const x of v) {
    if (out.size >= MAX_SUPPORTS) break;
    if (typeof x === 'string' && SUPPORT_RE.test(x)) out.add(x);
  }
  return [...out];
}

/**
 * Validate/clamp a DisplayHeartbeat body (unknown keys ignored). Returns { ok, value } or { ok: false, error }.
 */
export function sanitizeHeartbeat(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'expected object' };
  const clientId = typeof body.clientId === 'string' ? body.clientId.trim() : '';
  if (!CLIENT_ID_RE.test(clientId) || clientId.startsWith('anon-')) return { ok: false, error: 'invalid clientId' };
  const override = ['on', 'off', 'auto'].includes(body.nightOverride) ? body.nightOverride : null;
  return {
    ok: true,
    value: {
      clientId,
      screen: (clampStr(body.screen, 64) || '').trim(),
      screenId: clampStr(body.screenId, 64),
      version: clampStr(body.version, 40),
      build: clampStr(body.build, 40),
      viewport: wh(body.viewport),
      screenRes: wh(body.screenRes),
      dpr: finite(body.dpr, 0.1, 16),
      webgl: boolOrNull(body.webgl),
      lite: boolOrNull(body.lite),
      night: boolOrNull(body.night),
      nightOverride: override,
      uptimeSec: (() => { const n = finite(body.uptimeSec, 0, 1e9); return n === null ? null : Math.round(n); })(),
      lastError: body.lastError === null ? null : clampStr(body.lastError, 200),
      photoFrame: sanitizePhotoFrame(body.photoFrame),
      client: sanitizeClient(body.client),
      supports: sanitizeSupports(body.supports),
      touch: sanitizeTouch(body.touch),
      videoProblems: sanitizeVideoProblems(body.videoProblems),
    },
  };
}

/** A video by its name: a file of the library, or the id of a video of Immich or of a photo folder. Never an address. */
const isVideoName = (v) => typeof v === 'string' && (isVideoFile(v) || IMMICH_ID_RE.test(v) || FOLDER_PHOTO_RE.test(v));

/** DisplayHeartbeat.videoProblems: the valid entries, each once; [] when there are none. */
function sanitizeVideoProblems(raw) {
  const out = [];
  for (const p of Array.isArray(raw) ? raw.slice(0, 50) : []) {
    if (out.length >= MAX_VIDEO_PROBLEMS) break;
    if (!p || !isVideoName(p.name) || !VIDEO_PLACES.includes(p.where) || !VIDEO_PROBLEMS.includes(p.why)) continue;
    if (typeof p.screenId !== 'string' || !p.screenId || p.screenId.length > 64) continue;
    if (out.some((x) => x.name === p.name && x.where === p.where && x.screenId === p.screenId)) continue;
    out.push({ screenId: p.screenId, name: p.name, where: p.where, why: p.why, ...(typeof p.v === 'string' && /^[\w-]{1,20}$/.test(p.v) ? { v: p.v } : {}) });
  }
  return out;
}

/** What the display knows of its own touch: { points: how many fingers the screen says it takes, used: somebody touched it }. */
function sanitizeTouch(t) {
  if (!t || typeof t !== 'object') return null;
  return { points: Math.round(finite(t.points, 0, 64) ?? 0), used: t.used === true };
}

/** Photo panel geometry measured by the display ({ aspect, targetY, freeTop, freeBottom, blocks }), or null. */
function sanitizePhotoFrame(f) {
  if (!f || typeof f !== 'object') return null;
  const aspect = finite(f.aspect, 0.05, 20);
  const unit = (v) => finite(v, 0, 1);
  const targetY = unit(f.targetY), freeTop = unit(f.freeTop), freeBottom = unit(f.freeBottom);
  if (aspect === null || targetY === null || freeTop === null || freeBottom === null) return null;
  const blocks = (Array.isArray(f.blocks) ? f.blocks : []).slice(0, 8)
    .filter((b) => Array.isArray(b) && unit(b[0]) !== null && unit(b[1]) !== null)
    .map((b) => [unit(b[0]), unit(b[1])]);
  return { aspect, targetY, freeTop, freeBottom, blocks };
}

/** Record a heartbeat. Returns HeartbeatResponse or { error }. */
export function recordHeartbeat(body, req) {
  load();
  const r = sanitizeHeartbeat(body);
  if (!r.ok) return { error: r.error };
  const hb = r.value;
  const cfg = getConfig();
  const nowIso = new Date().toISOString();
  // The id must not be live under another credential (nor be a new row past the owner's or the registry's limit).
  const access = streamAccess(req);
  const owner = ownerOf(access, req?.ip);
  const existing = registry.get(hb.clientId);
  if (!mayUse(hb.clientId, owner)) return { error: existing ? 'client id in use' : 'too many displays' };
  // Prefer the screen of the open stream; else resolve what the display says it asked for.
  const stream = listClients().find((c) => c.clientId === hb.clientId && ownerOf(c.access, c.ip) === owner);
  const bound = boundScreen(cfg, req);
  const sub = stream || bound ? null : subscriptionFor(cfg, hb.screen);
  // a display on an unknown screen is not listed (and never under the default screen); nor one that names no screen
  // from another machine (displayAccess.js bareScreenRequest)
  if (sub?.notFound || (sub && req && bareScreenRequest(cfg, req, hb.screen))) return { error: 'screen_not_found' };
  let d = registry.get(hb.clientId);
  if (!d) {
    d = blankEntry(hb.clientId, nowIso);
    registry.set(hb.clientId, d);
  }
  const screenId = stream?.screenId || bound || sub.screenId;
  Object.assign(d, {
    owner,
    screenKey: stream ? stream.screenKey : bound || hb.screen,
    screenId,
    // a display on a carousel reports the screen it shows (hb.screenId, one of the carousel's screens)
    showingScreenId: shownInstead(cfg, screenId)?.id ?? (isCarouselId(screenId) && hb.screenId && targetMembers(cfg, screenId).includes(hb.screenId) ? hb.screenId : null),
    ...(req?.displayAccess ? { access: access.via, deviceId: access.deviceId, outside: access.outside } : {}),
    ip: req?.ip || d.ip,
    userAgent: String(req?.get?.('user-agent') || d.userAgent || '').slice(0, 300),
    lastSeen: nowIso,
    viewport: hb.viewport, screenRes: hb.screenRes, dpr: hb.dpr, webgl: hb.webgl, lite: hb.lite,
    version: hb.version, build: hb.build, night: hb.night, nightOverride: hb.nightOverride,
    uptimeSec: hb.uptimeSec, lastError: hb.lastError, photoFrame: hb.photoFrame,
    client: hb.client, supports: hb.supports, videoProblems: hb.videoProblems,
    // once somebody touched it, it is a touch screen: a restart of the page does not forget that
    touch: hb.touch && { points: hb.touch.points, used: hb.touch.used || d.touch?.used === true },
  });
  scheduleSave();
  return { ok: true, now: nowIso, revision: cfg.revision };
}

/** A video as it is now: { v, name? }, or null when it is gone or `screen` has it no more. */
function videoNow(name, screen) {
  if (!isVideoFile(name)) return videoAsset(name, [screen]) ?? folderVideo(name, [screen]);
  const v = videoVersion(name);
  return v === null ? null : { v };
}

/**
 * What a display could not show and still plays: on the screen it is bound to, one of its carousel or the one shown in its place,
 * and the very file it told of. With the name of the screen and, for a video of Immich or a folder, its file name.
 */
function videoProblemsOf(d, cfg) {
  if (!d.videoProblems?.length) return [];
  const mine = new Set([...targetMembers(cfg, d.screenId), shownInstead(cfg, d.screenId)?.id]);
  const out = [];
  for (const p of d.videoProblems) {
    const screen = mine.has(p.screenId) ? cfg.screens.find((s) => s.id === p.screenId) : null;
    if (!screen || !screenPlaysVideo(screen, p)) continue;
    const now = videoNow(p.name, screen);
    if (!now || (p.v && p.v !== now.v)) continue;
    out.push({ ...p, screenName: screen.name, ...(now.name ? { title: now.name } : {}) });
  }
  return out;
}

/** DisplayInfo for one entry. */
function toInfo(d, cfg) {
  const m = screenMeta(cfg, d.screenId);
  const connected = isLive(d);
  const showing = d.showingScreenId ? cfg.screens.find((s) => s.id === d.showingScreenId) : null;
  // a row with no heartbeat yet, or saved before heartbeats had a client: the web display
  const client = d.client ?? WEB_CLIENT;
  return {
    clientId: d.clientId,
    ...m,
    // a screen, or a carousel (screenId is then the carousel's id; showing* = the screen it reported last)
    targetKind: isCarouselId(d.screenId) ? 'carousel' : 'screen',
    showingScreenId: showing?.id ?? null,
    showingScreenName: showing?.name ?? null,
    connected,
    ip: d.ip || '',
    userAgent: d.userAgent || '',
    uaShort: shortUserAgent(d.userAgent),
    connectedAt: connected ? d.connectedAt : null,
    firstSeen: d.firstSeen,
    lastSeen: d.lastSeen,
    viewport: d.viewport ?? null,
    screenRes: d.screenRes ?? null,
    dpr: d.dpr ?? null,
    webgl: d.webgl ?? null,
    lite: d.lite ?? null,
    version: d.version ?? null,
    build: d.build ?? null,
    // Old builds never send a heartbeat (anonymous) → outdated too. A native app has its own versions: never outdated.
    outdated: client.kind === 'native' ? false : d.version ? d.version !== serverVersion : d.clientId.startsWith('anon-'),
    night: d.night ?? null,
    nightOverride: d.nightOverride ?? null,
    uptimeSec: d.uptimeSec ?? null,
    lastError: d.lastError ?? null,
    photoFrame: d.photoFrame ?? null,
    client,
    supports: Array.isArray(d.supports) ? d.supports : null,
    touch: d.touch ?? null,
    videoProblems: videoProblemsOf(d, cfg),
    // How the display got in: private link ('key'), paired device ('device'), admin session or open (no key).
    access: d.access || 'open',
    deviceId: d.deviceId || null,
    deviceName: d.deviceId ? deviceName(d.deviceId) : null,
    outside: picturesStay(cfg, d.outside),
  };
}

/** DisplayInfo[]: connected first, then by lastSeen desc. */
export function listDisplays() {
  load();
  const cfg = getConfig();
  return [...registry.values()].map((d) => toInfo(d, cfg))
    .sort((a, b) => (a.connected !== b.connected ? (a.connected ? -1 : 1) : a.lastSeen < b.lastSeen ? 1 : a.lastSeen > b.lastSeen ? -1 : 0));
}

/** Forget an offline display. Returns 'ok' | 'not_found' | 'connected'. */
export function forgetDisplay(clientId) {
  load();
  const d = registry.get(clientId);
  if (!d) return 'not_found';
  if (isLive(d)) return 'connected';
  registry.delete(clientId);
  scheduleSave();
  return 'ok';
}

/**
 * Screen ids for a list of ids/slugs. Returns { ids } or { error: 'unknown screen', unknown }. With `carousels`,
 * carousel ids/slugs are accepted too (display commands: they reach the displays that run that carousel).
 */
export function resolveScreenList(cfg, keys, { carousels = false } = {}) {
  if (keys === undefined || keys === null) return { ids: [] };
  if (!Array.isArray(keys)) return { error: 'screens must be an array' };
  const ids = [];
  const unknown = [];
  for (const k of keys.slice(0, 50)) {
    const key = typeof k === 'string' ? k.trim().toLowerCase() : '';
    const t = key ? findTarget(cfg, key) : null;
    const s = t && (t.kind === 'screen' || carousels) ? t : null;
    if (s) { if (!ids.includes(s.id)) ids.push(s.id); } else unknown.push(String(k).slice(0, 64));
  }
  return unknown.length ? { error: 'unknown screen', unknown } : { ids };
}

/**
 * Run a display command (§4.2). `cmd` = DisplayCommandRequest. Returns { ok, delivered } or { error, status }.
 */
export function runCommand(cmd) {
  const cfg = getConfig();
  if (!cmd || typeof cmd !== 'object') return { error: 'invalid body', status: 400 };
  const { action } = cmd;
  if (!['reload', 'identify', 'night', 'sweep'].includes(action)) return { error: 'action must be reload, identify, night or sweep', status: 400 };
  if (action === 'night' && !['on', 'off', 'auto'].includes(cmd.mode)) return { error: 'mode must be on, off or auto', status: 400 };
  // screen care's "Try now": a refresh sweep for `seconds` (absent: each screen's own setting)
  const sec = cmd.seconds;
  if (action === 'sweep' && sec !== undefined && !(Number.isInteger(sec) && sec >= CARE_SWEEP_MIN_SEC && sec <= CARE_SWEEP_MAX_SEC)) {
    return { error: `seconds must be a whole number from ${CARE_SWEEP_MIN_SEC} to ${CARE_SWEEP_MAX_SEC}`, status: 400 };
  }
  const scr = resolveScreenList(cfg, cmd.screens, { carousels: true });
  if (scr.error) return { error: scr.error, unknown: scr.unknown, status: 400 };
  let clientIds = [];
  if (cmd.clientIds !== undefined) {
    if (!Array.isArray(cmd.clientIds)) return { error: 'clientIds must be an array', status: 400 };
    clientIds = cmd.clientIds.filter((x) => typeof x === 'string').slice(0, 100);
    if (cmd.clientIds.length && !clientIds.length) return { error: 'invalid clientIds', status: 400 };
  }
  const target = { screenIds: scr.ids, clientIds };
  let delivered = 0;
  if (action === 'reload') delivered = publish('reload', {}, target);
  else if (action === 'night') delivered = publish('night', { mode: cmd.mode }, target);
  else if (action === 'sweep') delivered = publish('sweep', sec === undefined ? {} : { seconds: sec }, target);
  else {
    // identify: each client gets its own screen name + clientId (pollers get theirs when they read it).
    delivered = recordIdentify(target);
    for (const c of listClients()) {
      if (!matches(c, target)) continue;
      const s = targetInfo(cfg, c.screenId);
      if (send(c, 'identify', { name: s?.name || '', slug: s?.slug || '', clientId: c.anonymous ? null : c.clientId, durationSec: 10 })) delivered++;
    }
  }
  return { ok: true, delivered, target };
}

/** Config saved: re-resolve every known display's screen from the key it asked for (renamed slug / deleted screen). */
export function reresolveDisplays(cfg) {
  load();
  let changed = false;
  for (const d of registry.values()) {
    const sub = subscriptionFor(cfg, d.screenKey || '');
    // its screen is gone: keep the old id (shown as unknown), never move it to the default screen
    if (sub.notFound) continue;
    if (sub.screenId !== d.screenId) { d.screenId = sub.screenId; changed = true; }
  }
  if (changed) scheduleSave();
}

/** Testing helper: forget the in-memory registry (next call reloads from disk) and the poll channel state. */
export function _resetDisplays() {
  _resetPoll();
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  dirty = false;
  registry = null;
  loadedFrom = null;
}
