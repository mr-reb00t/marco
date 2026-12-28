// Marco's own cameras (#57): pictures from cameras without Home Assistant, for the Cámara cards and the doorbell.
// See core/cameraCore.js for the config and docs/ARCHITECTURE.md ("Cameras").
//
// - Only the addresses saved in config.cameras are ever fetched (a display or a webhook names a camera id, never an
//   address), with a time limit, a size limit, a content-type check and a check of the bytes (JPEG or PNG only, so
//   nothing scriptable is ever served from Marco's origin). A redirect is followed only within the same origin.
// - The user name and password (secrets.cameras) go only to the origin they were saved for, and only when the camera
//   asks for them (401): Basic or Digest, as it says.
// - Still pictures: one fetch per camera shared by every screen and the doorbell, reused while it is fresh (the
//   camera's own "every N seconds"), and requests that come while one is on its way share it. A failure is reused
//   for a few seconds too. Nothing runs in the background: when no screen asks, nothing is fetched. An MJPEG camera
//   gives its still picture by opening the stream, taking the first picture and closing it (or from its running
//   live stream); go2rtc by /api/frame.jpeg.
// - Live MJPEG: one upstream per camera shared by every screen that shows it, read part by part (haCamera.js
//   MultipartReader) and framed again with Marco's own boundary. It closes when the last viewer leaves, stalls or
//   breaks. go2rtc's live picture never goes through this server: the screen plays it from go2rtc itself.
import { createHash, randomBytes } from 'node:crypto';
import { headerText } from './lib/http.js';
import { getConfig, getSecrets, updateSecrets } from './store.js';
import { MultipartReader, livePart } from './haCamera.js';
import { CAMERA_FRAME_MAX, cameraCredentials, cameraFetchUrl, cameraOrigin, cameraUrlError, findCamera, go2rtcFrameUrl, pruneCameraSecrets } from './core/cameraCore.js';
import { imageInfo, sniffImage } from './core/imageInfo.js';

/** A camera must answer within this. */
export const CAMERA_TIMEOUT_MS = 8000;
/** A failed picture is answered from memory for this long. */
export const CAMERA_FAIL_MS = 3000;
const MAX_REDIRECTS = 3;

const LIVE_DEFAULTS = Object.freeze({
  /** MJPEG cameras streamed at once, viewers in all */
  upstreams: 4,
  clients: 8,
  partMaxBytes: 2 * 1024 * 1024,
  headMaxBytes: 8 * 1024,
  stallMs: 15_000,
  connectMs: 8000,
  /** at most one picture to the screens every this many ms (10 a second) */
  minFrameMs: 100,
});
export const CAMERA_LIVE_LIMITS = { ...LIVE_DEFAULTS };
/** Testing helper: other limits, or the defaults again. */
export function _setCameraLimits(over = null) {
  Object.assign(CAMERA_LIVE_LIMITS, LIVE_DEFAULTS, over ?? {});
}

const fail = (message, status, code) => Object.assign(new Error(message), { status, code });

/** Everything that changes what is fetched: a camera edited in the admin starts again. */
const sigOf = (cam) => `${cam.type}|${cam.url}|${cam.stream ?? ''}`;

// ---------------------------------------------------------------------------------------------------- fetching

/** camera id → { scheme: 'basic' | 'digest', challenge, nc } once the camera asked for credentials */
const authState = new Map();

/** The fields of a WWW-Authenticate challenge ('Digest realm="x", nonce="y"…'). */
export function parseChallenge(header) {
  const h = String(header || '');
  const m = /^\s*(\w+)\s*(.*)$/s.exec(h);
  if (!m) return null;
  const out = { scheme: m[1].toLowerCase() };
  const re = /\b(\w+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,]+))/g;
  let x;
  while ((x = re.exec(m[2]))) out[x[1].toLowerCase()] = x[2] !== undefined ? x[2].replace(/\\(.)/g, '$1') : x[3];
  return out;
}

/** The scheme to answer with, from every WWW-Authenticate header: Digest when offered (MD5 or SHA-256), else Basic. */
function pickChallenge(res) {
  // several challenges come joined with ", " by fetch: split before each scheme name
  const parts = String(res.headers.get('www-authenticate') || '').split(/,\s*(?=(?:Digest|Basic|Bearer|Negotiate|NTLM)\b)/i).map(parseChallenge).filter(Boolean);
  const digest = parts.find((p) => p.scheme === 'digest' && p.nonce && /^(md5|md5-sess|sha-256|sha-256-sess)?$/i.test(p.algorithm || ''));
  if (digest) return digest;
  return parts.find((p) => p.scheme === 'basic') ?? null;
}

const q = (s) => String(s).replace(/\\/g, '\\\\').replace(/"/g, '\\"');

/** An Authorization header answering a Digest challenge (RFC 7616, qop auth or none; the user name in UTF-8, as curl does). */
export function digestAuth({ username, password }, ch, method, uri, nc, cnonce = randomBytes(8).toString('hex')) {
  const alg = String(ch.algorithm || 'MD5').toUpperCase();
  const H = (s) => createHash(alg.startsWith('SHA-256') ? 'sha256' : 'md5').update(s).digest('hex');
  let ha1 = H(`${username}:${ch.realm ?? ''}:${password}`);
  if (alg.endsWith('-SESS')) ha1 = H(`${ha1}:${ch.nonce}:${cnonce}`);
  const ha2 = H(`${method}:${uri}`);
  const qop = ch.qop ? (String(ch.qop).split(',').map((x) => x.trim()).includes('auth') ? 'auth' : null) : null;
  const ncs = nc.toString(16).padStart(8, '0');
  const response = qop ? H(`${ha1}:${ch.nonce}:${ncs}:${cnonce}:${qop}:${ha2}`) : H(`${ha1}:${ch.nonce}:${ha2}`);
  let out = `Digest username="${q(headerText(username))}", realm="${q(ch.realm ?? '')}", nonce="${q(ch.nonce)}", uri="${q(uri)}", response="${response}"`;
  if (ch.algorithm) out += `, algorithm=${ch.algorithm}`;
  if (ch.opaque !== undefined) out += `, opaque="${q(ch.opaque)}"`;
  if (qop) out += `, qop=${qop}, nc=${ncs}, cnonce="${cnonce}"`;
  return out;
}

function authHeader(state, creds, url) {
  if (!state || !creds) return null;
  if (state.scheme === 'basic') return `Basic ${Buffer.from(`${creds.username}:${creds.password}`, 'utf8').toString('base64')}`;
  const u = new URL(url);
  state.nc = (state.nc ?? 0) + 1;
  return digestAuth(creds, state.challenge, 'GET', `${u.pathname}${u.search}`, state.nc);
}

/**
 * GET `url` the safe way: same-origin redirects only (at most 3), the credentials only when the camera asks for them
 * and only to the origin they were saved for. `key` keeps the scheme the camera asked for (no extra round trip on the
 * next picture). Resolves the Response (any status); throws { status, code } when the camera cannot be reached.
 */
async function camFetch(url, { creds, key, accept, signal }) {
  const origin = cameraOrigin(url);
  // a camera that signs in by query gets its stored user and password there (never written in the config)
  let cur = cameraFetchUrl(url, creds);
  let retried = false;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const state = key ? authState.get(key) : null;
    const headers = { accept, 'user-agent': 'Marco' };
    const auth = authHeader(state, creds, cur);
    if (auth) headers.authorization = auth;
    let r;
    try {
      r = await fetch(cur, { headers, signal, redirect: 'manual' });
    } catch (err) {
      throw fail('could not reach the camera', 502, err?.name === 'AbortError' || signal?.aborted ? 'timeout' : 'unreachable');
    }
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) {
      r.body?.cancel().catch(() => {});
      let next;
      try {
        next = new URL(r.headers.get('location'), cur);
      } catch {
        throw fail('bad redirect', 502, 'redirect');
      }
      // never to another host, never to a scheme or a port the admin did not choose
      if (next.origin !== origin) throw fail('redirect to another address', 502, 'redirect');
      cur = next.href;
      continue;
    }
    if (r.status === 401 && creds && !retried) {
      const ch = pickChallenge(r);
      r.body?.cancel().catch(() => {});
      if (!ch) throw fail('the camera refused the credentials', 502, 'auth');
      retried = true;
      if (key) authState.set(key, ch.scheme === 'digest' ? { scheme: 'digest', challenge: ch, nc: 0 } : { scheme: 'basic' });
      if (!key) {
        // a test: one go with the answer
        const once = ch.scheme === 'digest' ? { scheme: 'digest', challenge: ch, nc: 0 } : { scheme: 'basic' };
        const h2 = { accept, 'user-agent': 'Marco', authorization: authHeader(once, creds, cur) };
        try {
          r = await fetch(cur, { headers: h2, signal, redirect: 'manual' });
        } catch (err) {
          throw fail('could not reach the camera', 502, err?.name === 'AbortError' || signal?.aborted ? 'timeout' : 'unreachable');
        }
        if (r.status >= 300 && r.status < 400) {
          r.body?.cancel().catch(() => {});
          throw fail('redirect after sign-in', 502, 'redirect');
        }
        return r;
      }
      hop--;
      continue;
    }
    // a Digest nonce that went stale: asked again next time
    if (r.status === 401 && key) authState.delete(key);
    return r;
  }
  throw fail('too many redirects', 502, 'redirect');
}

const statusError = (r) => {
  r.body?.cancel().catch(() => {});
  if (r.status === 401 || r.status === 403) return fail(`HTTP ${r.status}`, 502, 'auth');
  if (r.status === 404) return fail('HTTP 404', 502, 'not_found');
  return fail(`HTTP ${r.status}`, 502, 'http_error');
};

/** The bare type of a Content-Type header for a still picture: image/jpeg or image/png, else ''. */
export function stillType(ct) {
  const t = String(ct || '').split(';')[0].trim().toLowerCase();
  return t === 'image/jpeg' || t === 'image/jpg' || t === 'image/pjpeg' ? 'image/jpeg' : t === 'image/png' ? 'image/png' : '';
}

/** A picture's bytes must say what its type says (JPEG or PNG). Returns the type, or throws not_image. */
function checkBytes(type, body) {
  const sniffed = sniffImage(body);
  if (!sniffed || sniffed !== type) throw fail('not a JPEG or PNG picture', 502, 'not_image');
  return type;
}

/** Read one still picture (JPEG or PNG, at most CAMERA_FRAME_MAX). */
async function readStill(r) {
  if (!r.ok) throw statusError(r);
  const type = stillType(r.headers.get('content-type'));
  const len = Number(r.headers.get('content-length') || 0);
  if (!type) {
    r.body?.cancel().catch(() => {});
    throw fail('not an image', 502, /multipart\/x-mixed-replace/i.test(r.headers.get('content-type') || '') ? 'is_mjpeg' : 'not_image');
  }
  if (len > CAMERA_FRAME_MAX) {
    r.body?.cancel().catch(() => {});
    throw fail('picture too large', 502, 'too_large');
  }
  const reader = r.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > CAMERA_FRAME_MAX) {
      reader.cancel().catch(() => {});
      throw fail('picture too large', 502, 'too_large');
    }
    chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
  }
  const body = Buffer.concat(chunks);
  return { type: checkBytes(type, body), body };
}

/** The boundary of an MJPEG response, or ''. */
const boundaryOf = (ct) => /^multipart\/x-mixed-replace\s*;.*boundary\s*=\s*"?([^";]+)"?/i.exec(String(ct || ''))?.[1] ?? '';

/** Open an MJPEG stream, take its first picture and close it. */
async function grabMjpeg(r, ctl) {
  if (!r.ok) throw statusError(r);
  const boundary = boundaryOf(r.headers.get('content-type'));
  if (!boundary) {
    r.body?.cancel().catch(() => {});
    throw fail('not an MJPEG stream', 502, 'not_mjpeg');
  }
  return await new Promise((resolve, reject) => {
    let done = false;
    const finish = (fn, v) => {
      if (done) return;
      done = true;
      ctl.abort();
      fn(v);
    };
    const reader = new MultipartReader(boundary, {
      onPart: (part) => {
        if (part.type !== 'image/jpeg' && part.type !== 'image/png') return;
        try {
          finish(resolve, { type: checkBytes(part.type, part.body), body: part.body });
        } catch (err) {
          finish(reject, err);
        }
      },
      onError: () => finish(reject, fail('bad MJPEG stream', 502, 'not_mjpeg')),
      maxPart: CAMERA_FRAME_MAX,
      maxHead: CAMERA_LIVE_LIMITS.headMaxBytes,
    });
    (async () => {
      try {
        for await (const chunk of r.body) {
          if (done) break;
          reader.push(Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength));
        }
        finish(reject, fail('the stream ended before a picture', 502, 'not_mjpeg'));
      } catch {
        finish(reject, fail('could not read the stream', 502, ctl.signal.aborted ? 'timeout' : 'unreachable'));
      }
    })();
  });
}

/**
 * One still picture of `cam` (a camera of config.cameras, or the admin's draft for the test), fetched now. `creds`:
 * { username, password } or null. `key`: where the camera's sign-in scheme is remembered (null for a test).
 */
export async function fetchStill(cam, creds, key = null) {
  const bad = cameraUrlError(cam.url);
  if (bad) throw fail(bad, 400, 'invalid_url');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CAMERA_TIMEOUT_MS);
  try {
    if (cam.type === 'mjpeg') {
      const r = await camFetch(cam.url, { creds, key, accept: 'multipart/x-mixed-replace, image/jpeg', signal: ctl.signal });
      return await grabMjpeg(r, ctl);
    }
    const url = cam.type === 'go2rtc' ? go2rtcFrameUrl(cam) : cam.url;
    const r = await camFetch(url, { creds, key, accept: 'image/jpeg, image/png', signal: ctl.signal });
    return await readStill(r);
  } catch (err) {
    if (err.status) throw err;
    throw fail('could not read the camera', 502, ctl.signal.aborted ? 'timeout' : 'unreachable');
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------------------------------- stills

/** camera id → { at, sig, ttl, type, body } | { at, sig, ttl, error } */
const stills = new Map();
/** camera id → { sig, promise } */
const pendingStills = new Map();

/** How long a still picture of `cam` is reused (a little less than how often the screens ask). */
const stillTtl = (cam) => Math.max(1000, cam.refreshSec * 1000 - 250);

/** The camera `id` of the saved config, or throws no_camera. */
function savedCamera(id) {
  const cam = findCamera(getConfig().cameras, id);
  if (!cam) throw fail('no such camera', 404, 'no_camera');
  return cam;
}

/**
 * The latest still picture of the saved camera `id`: { type, body, at }. The cached one while it is fresh, the running
 * live stream's newest picture, else one fetch shared by everyone who asks.
 */
export async function cameraStill(id, now = Date.now()) {
  const cam = savedCamera(id);
  const sig = sigOf(cam);
  const hub = hubs.get(id);
  if (hub && hub.sig === sig && hub.last && now - hub.last.at < 5000) return hub.last;
  const c = stills.get(id);
  if (c && c.sig === sig && now - c.at < (c.error ? CAMERA_FAIL_MS : c.ttl)) {
    if (c.error) throw c.error;
    return c;
  }
  const p = pendingStills.get(id);
  if (p && p.sig === sig) return p.promise;
  const promise = (async () => {
    try {
      const f = await fetchStill(cam, cameraCredentials(getSecrets(), cam), `${id}|${cameraOrigin(cam.url)}`);
      const entry = { at: Date.now(), sig, ttl: stillTtl(cam), ...f };
      stills.set(id, entry);
      forgetLater(id, entry);
      return entry;
    } catch (err) {
      const entry = { at: Date.now(), sig, ttl: CAMERA_FAIL_MS, error: err };
      stills.set(id, entry);
      forgetLater(id, entry);
      throw err;
    } finally {
      if (pendingStills.get(id)?.promise === promise) pendingStills.delete(id);
    }
  })();
  pendingStills.set(id, { sig, promise });
  return promise;
}

/** A picture is dropped once it is too old to be served, so pictures (up to 4 MB each) are not kept for nothing. */
function forgetLater(id, entry) {
  const t = setTimeout(() => {
    if (stills.get(id) === entry) stills.delete(id);
  }, entry.ttl + 100);
  t.unref?.();
}

// ---------------------------------------------------------------------------------------------------- live MJPEG

/** camera id → { id, sig, ctl, body (its reader), sinks: Set, last, stall, held, sentAt } */
const hubs = new Map();
let viewers = 0;

/** How many MJPEG cameras are streamed and how many viewers watch them (tests). */
export function cameraLiveStats() {
  return { upstreams: hubs.size, clients: viewers, cameras: [...hubs.values()].map((h) => ({ id: h.id, clients: h.sinks.size })) };
}

function closeHub(h, reason) {
  if (hubs.get(h.id) !== h) return;
  hubs.delete(h.id);
  clearTimeout(h.stall);
  clearTimeout(h.held);
  h.ctl.abort();
  h.body?.cancel().catch(() => {}); // (the signal alone is not enough: see closeStream in haCamera.js)
  const sinks = [...h.sinks];
  h.sinks.clear();
  viewers -= sinks.length;
  for (const k of sinks) {
    try {
      k.end(reason);
    } catch { /* a viewer that went away */ }
  }
}

function sendLast(h) {
  clearTimeout(h.held);
  h.held = null;
  if (hubs.get(h.id) !== h || !h.last) return;
  h.sentAt = Date.now();
  const bytes = livePart(h.last);
  for (const k of h.sinks) k.frame(bytes);
}

function armStall(h) {
  clearTimeout(h.stall);
  h.stall = setTimeout(() => closeHub(h, 'stall'), CAMERA_LIVE_LIMITS.stallMs);
  h.stall.unref?.();
}

async function runHub(h, cam) {
  // never close a hub before watchCamera() has added its first viewer
  await null;
  const connect = setTimeout(() => h.ctl.abort(), CAMERA_LIVE_LIMITS.connectMs);
  try {
    const r = await camFetch(cam.url, { creds: cameraCredentials(getSecrets(), cam), key: `${cam.id}|${cameraOrigin(cam.url)}`, accept: 'multipart/x-mixed-replace', signal: h.ctl.signal });
    clearTimeout(connect);
    const boundary = boundaryOf(r.headers.get('content-type'));
    if (!r.ok || !boundary) {
      r.body?.cancel().catch(() => {});
      return closeHub(h, 'camera_unavailable');
    }
    const reader = new MultipartReader(boundary, {
      onPart: (part) => {
        armStall(h);
        // anything that is not a JPEG or PNG picture is dropped, never passed on
        if ((part.type !== 'image/jpeg' && part.type !== 'image/png') || sniffImage(part.body) !== part.type) return;
        h.last = { type: part.type, body: part.body, at: Date.now() };
        const wait = h.sentAt + CAMERA_LIVE_LIMITS.minFrameMs - Date.now();
        if (wait > 0) {
          if (!h.held) {
            h.held = setTimeout(() => sendLast(h), wait);
            h.held.unref?.();
          }
          return;
        }
        sendLast(h);
      },
      onError: () => closeHub(h, 'camera_unavailable'),
      maxPart: CAMERA_LIVE_LIMITS.partMaxBytes,
      maxHead: CAMERA_LIVE_LIMITS.headMaxBytes,
    });
    armStall(h);
    h.body = r.body.getReader();
    for (;;) {
      const { done, value } = await h.body.read();
      if (done || hubs.get(h.id) !== h) break;
      reader.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
    }
    closeHub(h, 'ended');
  } catch {
    closeHub(h, 'camera_unavailable');
  } finally {
    clearTimeout(connect);
  }
}

/**
 * Watch the live picture of the saved MJPEG camera `id`. `sink` = { frame(bytes), end(reason) } as haCamera.js
 * watchLive. Returns { ok: true, leave() } or { ok: false, error: 'busy' | 'no_camera' | 'not_live' }.
 */
export function watchCamera(id, sink) {
  const cam = findCamera(getConfig().cameras, id);
  if (!cam) return { ok: false, error: 'no_camera' };
  if (cam.type !== 'mjpeg') return { ok: false, error: 'not_live' };
  const sig = sigOf(cam);
  let h = hubs.get(id);
  // the camera was edited: its old stream ends and a new one starts
  if (h && h.sig !== sig) {
    closeHub(h, 'changed');
    h = null;
  }
  if (viewers >= CAMERA_LIVE_LIMITS.clients || (!h && hubs.size >= CAMERA_LIVE_LIMITS.upstreams)) return { ok: false, error: 'busy' };
  if (!h) {
    h = { id, sig, ctl: new AbortController(), body: null, sinks: new Set(), last: null, stall: null, held: null, sentAt: 0 };
    hubs.set(id, h);
    void runHub(h, cam);
  }
  const hub = h;
  hub.sinks.add(sink);
  viewers++;
  let gone = false;
  setImmediate(() => {
    if (!gone && hub.sinks.has(sink) && hub.last && Date.now() - hub.last.at < 5000) sink.frame(livePart(hub.last));
  });
  return {
    ok: true,
    leave() {
      if (gone) return;
      gone = true;
      if (!hub.sinks.delete(sink)) return;
      viewers--;
      if (!hub.sinks.size) closeHub(hub, 'idle');
    },
  };
}

/** Whether the saved camera `id` still is what a live viewer opened (not deleted, not edited). */
export function cameraUnchanged(id, sig) {
  const cam = findCamera(getConfig().cameras, id);
  return !!cam && sigOf(cam) === sig;
}
export const cameraSig = (id) => {
  const cam = findCamera(getConfig().cameras, id);
  return cam ? sigOf(cam) : '';
};

/** A camera's credentials changed: what was fetched with the old ones goes, its stream starts again. */
export function cameraChanged(id) {
  stills.delete(id);
  pendingStills.delete(id);
  for (const k of [...authState.keys()]) if (k.startsWith(`${id}|`)) authState.delete(k);
  const h = hubs.get(id);
  if (h) closeHub(h, 'changed');
}

/**
 * Config saved: the user names and passwords of deleted cameras go, and so does what was fetched for cameras that
 * were deleted or changed (their streams end; the next picture is fetched from the new address).
 */
export function onCamerasConfig(cfg) {
  if (pruneCameraSecrets(getSecrets(), cfg.cameras)) updateSecrets(() => {});
  const sigs = new Map((cfg.cameras ?? []).map((c) => [c.id, sigOf(c)]));
  for (const [id, e] of stills) if (sigs.get(id) !== e.sig) stills.delete(id);
  for (const h of [...hubs.values()]) if (sigs.get(h.id) !== h.sig) closeHub(h, 'changed');
}

// ---------------------------------------------------------------------------------------------------- the test

/** Text-free result of the admin's Test button: { ok, type, bytes, width, height } or { ok: false, error }. */
export async function testCamera(cam, creds) {
  try {
    const f = await fetchStill(cam, creds, null);
    const info = imageInfo(f.body);
    return { ok: true, type: f.type, bytes: f.body.length, width: info?.w ?? null, height: info?.h ?? null };
  } catch (err) {
    return { ok: false, error: err.code || 'unreachable' };
  }
}

/** Testing helper: forget every picture and close every stream. */
export function _resetCameras() {
  stills.clear();
  pendingStills.clear();
  authState.clear();
  for (const h of [...hubs.values()]) closeHub(h, 'reset');
  viewers = 0;
}
