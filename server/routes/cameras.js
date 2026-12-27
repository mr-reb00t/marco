// Marco's own cameras (#57, server/cameras.js, core/cameraCore.js). See docs/API.md.
//   camerasAdminRouter() mounted at /api/admin (session, CSRF, JSON only):
//     GET  /cameras/credentials       → { [id]: { set, username, otherUrl } } (never a password)
//     PUT  /cameras/:id/credentials   → { username, password } of a saved camera ('' and '' remove them)
//     POST /cameras/test              → { type, url, stream?, id?, username?, password? } one picture, now
//     GET  /cameras/:id/frame         → one picture of a saved camera (the admin's previews)
//   camerasDisplayRouter() mounted at /api (displayAuth already ran for /api/display):
//     GET /display/camera/:item       → one picture of the Marco camera of a Cámara card of the requesting screen
//     GET /display/camera/:item/live  → its live picture, for an MJPEG camera (multipart/x-mixed-replace, Marco's own
//                                      boundary)
//     GET /display/camera/:item/go2rtc → { url, src } where a go2rtc camera of a live card plays, under the same rules
//     GET /display/doorbell/live      → the live picture of the MJPEG or Home Assistant camera this screen rings
//                                      with, while it rings
//     GET /display/doorbell/go2rtc    → { url, src } of the go2rtc camera this screen rings with, while it rings
// Displays name a card, never a camera address; the server fetches only the addresses saved in config.cameras.
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig, getSecrets, updateSecrets } from '../store.js';
import { requestScreen } from '../displayAccess.js';
import { screenPrivacy } from '../privacy.js';
import { isLanClient } from '../lib/net.js';
import { logActivity } from '../activity.js';
import { mirroredState } from '../haLive.js';
import { hiddenItems } from '../canvasConditions.js';
import { LIVE_BOUNDARY, watchLive } from '../haCamera.js';
import { CANVAS_ID_RE, canvasCards } from '../core/canvasCore.js';
import { CAMERA_RE } from '../core/doorbellCore.js';
import {
  CAMERA_ID_RE, CAMERA_TYPES, GO2RTC_STREAM_RE, cameraCredentials, cameraOrigin, cameraUrlError, credentialsStatus, findCamera, go2rtcBase,
  sanitizeCameraCredentials,
} from '../core/cameraCore.js';
import { cameraChanged, cameraSig, cameraStill, cameraUnchanged, testCamera, watchCamera } from '../cameras.js';
import { ringFor } from '../doorbell.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** A live picture is opened again by the display after this long (the server ends it). */
export const CAMERA_LIVE_CONN_MS = 10 * 60_000;
const LIVE_CHECK_MS = 5000;
/** Live pictures one display credential may hold open at once. */
const LIVE_PER_CREDENTIAL = 2;
const liveByCred = new Map();
/** The admin's Test button: at most this many in a row. */
const TEST_LIMIT = { n: 30, ms: 60_000 };
let tests = [];

/** Testing helper. */
export function _resetCameraRoutes() {
  liveByCred.clear();
  tests = [];
}

const sendImage = (res, f) => {
  res.set('content-type', f.type);
  res.set('content-length', String(f.body.length));
  res.set('x-content-type-options', 'nosniff');
  res.end(f.body);
};

// ---------------------------------------------------------------------------------------------------- admin

export function camerasAdminRouter() {
  const r = Router();
  r.use('/cameras', requireAuth, (req, res, next) => {
    res.set('cache-control', 'private, no-store, max-age=0');
    next();
  });

  r.get('/cameras/credentials', (req, res) => {
    res.json(credentialsStatus(getSecrets(), getConfig().cameras));
  });

  r.put('/cameras/:id/credentials', (req, res) => {
    const cam = findCamera(getConfig().cameras, req.params.id);
    if (!cam) return res.status(404).json({ error: 'not_saved' });
    const v = sanitizeCameraCredentials(req.body);
    if (!v.ok) return res.status(400).json({ error: v.error });
    const { username, password } = v.value;
    updateSecrets((s) => {
      s.cameras = s.cameras && typeof s.cameras === 'object' ? s.cameras : {};
      // tied to the address the camera has now: they are never sent anywhere else
      if (username || password) s.cameras[cam.id] = { username, password, origin: cameraOrigin(cam.url) };
      else delete s.cameras[cam.id];
    });
    cameraChanged(cam.id);
    logActivity('cameras.credentials', { req, data: { camera: cam.name, set: Boolean(username || password) } });
    res.json(credentialsStatus(getSecrets(), getConfig().cameras)[cam.id] ?? { set: false, username: '', otherUrl: false });
  });

  r.post('/cameras/test', wrap(async (req, res) => {
    const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
    if (!CAMERA_TYPES.includes(b.type)) return res.json({ ok: false, error: 'invalid_type' });
    const url = typeof b.url === 'string' ? b.url.trim() : '';
    if (cameraUrlError(url)) return res.json({ ok: false, error: 'invalid_url' });
    const stream = typeof b.stream === 'string' ? b.stream.trim() : '';
    if (b.type === 'go2rtc' && !GO2RTC_STREAM_RE.test(stream)) return res.json({ ok: false, error: 'invalid_stream' });
    const now = Date.now();
    tests = tests.filter((t) => now - t < TEST_LIMIT.ms);
    if (tests.length >= TEST_LIMIT.n) return res.status(429).json({ ok: false, error: 'rate' });
    tests.push(now);
    // typed credentials, or the stored ones of that camera when they were saved for this same address
    let creds = null;
    if (b.username !== undefined || b.password !== undefined) {
      const v = sanitizeCameraCredentials({ username: b.username ?? '', password: b.password ?? '' });
      if (!v.ok) return res.json({ ok: false, error: 'invalid_credentials' });
      creds = v.value.username || v.value.password ? v.value : null;
    }
    if (!creds && typeof b.id === 'string' && CAMERA_ID_RE.test(b.id)) creds = cameraCredentials(getSecrets(), { id: b.id, url });
    res.json(await testCamera({ type: b.type, url, stream, refreshSec: 5 }, creds));
  }));

  r.get('/cameras/:id/frame', wrap(async (req, res) => {
    if (!CAMERA_ID_RE.test(req.params.id)) return res.status(404).json({ error: 'no_camera' });
    try {
      sendImage(res, await cameraStill(req.params.id));
    } catch (err) {
      res.status(err.status || 502).json({ error: err.code || 'camera_unavailable' });
    }
  }));
  return r;
}

// ---------------------------------------------------------------------------------------------------- displays

/** The owner keeps camera pictures to the home network (the default) and this request does not come from it. */
function lanBlocked(req) {
  // open display access (legacy LAN mode) from outside: never, whatever the setting
  if (req.displayAccess?.via === 'open' && !isLanClient(req)) return true;
  if (getConfig().homeassistant?.cameraLanOnly === false) return false;
  return !isLanClient(req, { strict: true });
}

/** The card is shown only while a binary sensor is on and that sensor is not on now. */
function gatedOff(item) {
  const sw = item?.props?.showWhen;
  if (typeof sw !== 'string' || !sw) return false;
  const st = mirroredState(sw);
  return !st || st.state !== 'on';
}

/**
 * The Cámara card `req.params.item` of the requesting screen with a Marco camera, or null (the answer is sent):
 * not on that screen, not a Marco camera, private, hidden by its schedule, condition or sensor.
 */
function cameraItem(req, res) {
  const cfg = getConfig();
  const { screen } = requestScreen(cfg, req);
  const id = String(req.params.item || '');
  // a card inside a Rotativa shows its own camera too
  const item = CANVAS_ID_RE.test(id) && screen.layout?.preset === 'canvas' ? canvasCards(screen.canvas?.items).find((x) => x.id === id && !x.hidden) : null;
  const cam = item?.kind === 'ha.camera' ? findCamera(cfg.cameras, item.props?.camera) : null;
  if (!cam) {
    res.status(404).json({ error: 'not found' });
    return null;
  }
  if (screenPrivacy(cfg, screen).active) {
    res.status(403).json({ error: 'private' });
    return null;
  }
  if (hiddenItems(cfg, screen).has(item.id) || gatedOff(item)) {
    res.status(404).json({ error: 'hidden' });
    return null;
  }
  return { item, cam, screen };
}

/** A live picture may go on: the card still shows that camera, live, on that screen, and may show it now. */
function liveStillAllowed(screenId, itemId, camId, sig) {
  const cfg = getConfig();
  const screen = cfg.screens.find((x) => x.id === screenId);
  if (!screen || screen.layout?.preset !== 'canvas' || !cameraUnchanged(camId, sig)) return false;
  // a card inside a Rotativa too, as cameraItem finds it
  const it = canvasCards(screen.canvas?.items).find((x) => x.id === itemId && !x.hidden);
  if (!it || it.kind !== 'ha.camera' || it.props?.mode !== 'live' || it.props?.camera !== camId) return false;
  if (gatedOff(it) || hiddenItems(cfg, screen).has(it.id)) return false;
  return !screenPrivacy(cfg, screen).active;
}

/**
 * What the requesting screen rings with now, for its live picture: { ring, screen }, or null (the answer is sent):
 * the home network rule, never the admin's preview, a ring on this screen. Also for its WebRTC video (routes/ha.js).
 */
export function liveRing(req, res) {
  if (lanBlocked(req)) {
    res.status(403).json({ error: 'lan_only' });
    return null;
  }
  if (req.displayAccess?.via === 'session') {
    res.status(403).json({ error: 'preview' });
    return null;
  }
  const { screen } = requestScreen(getConfig(), req);
  const ring = ringFor(screen.id);
  if (!ring) {
    res.status(404).json({ error: 'no_ring' });
    return null;
  }
  return { ring, screen };
}

/** The Marco camera of a ring when it is of type `type`, or null (the answer is sent). */
function ringCamera(res, ring, type) {
  const cam = findCamera(getConfig().cameras, ring.camera);
  if (cam?.type === type) return cam;
  res.status(404).json({ error: 'not_live' });
  return null;
}

/**
 * Send a live picture on `res` (multipart/x-mixed-replace, Marco's own boundary). `watch(sink)`: watchCamera or
 * watchLive of the camera. `slot` and `max`: how many of these one display credential may hold open at once.
 * `allowed()` is asked every few seconds; the picture ends when it says no, after CAMERA_LIVE_CONN_MS, or when the
 * display goes.
 */
function pipeLive(req, res, watch, { slot, max, allowed }) {
  const cred = `${req.displayAccess?.credHash || `${req.displayAccess?.via}:${req.ip}`}|${slot}`;
  if ((liveByCred.get(cred) ?? 0) >= max) return res.status(503).json({ error: 'busy' });
  let ended = false;
  let w = null;
  let counted = false;
  let maxTimer = null;
  let checkTimer = null;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(maxTimer);
    clearInterval(checkTimer);
    w?.leave();
    if (counted) {
      counted = false;
      const n = (liveByCred.get(cred) ?? 1) - 1;
      if (n > 0) liveByCred.set(cred, n);
      else liveByCred.delete(cred);
    }
    if (!res.writableEnded) res.end();
  };
  w = watch({
    frame(bytes) {
      // a viewer that cannot keep up skips pictures instead of piling them up in memory
      if (ended || res.writableNeedDrain) return;
      res.write(bytes);
    },
    end,
  });
  if (!w.ok) {
    ended = true;
    return res.status(503).json({ error: w.error });
  }
  liveByCred.set(cred, (liveByCred.get(cred) ?? 0) + 1);
  counted = true;
  res.status(200);
  res.set('content-type', `multipart/x-mixed-replace; boundary=${LIVE_BOUNDARY}`);
  res.set('x-content-type-options', 'nosniff');
  res.set('x-accel-buffering', 'no');
  res.flushHeaders();
  maxTimer = setTimeout(end, CAMERA_LIVE_CONN_MS);
  checkTimer = setInterval(() => {
    if (!allowed()) end();
  }, LIVE_CHECK_MS);
  res.on('close', end);
}

export function camerasDisplayRouter() {
  const r = Router();

  r.get('/display/camera/:item', wrap(async (req, res) => {
    res.set('cache-control', 'private, no-store, max-age=0');
    if (lanBlocked(req)) return res.status(403).json({ error: 'lan_only' });
    const hit = cameraItem(req, res);
    if (!hit) return;
    try {
      sendImage(res, await cameraStill(hit.cam.id));
    } catch (err) {
      res.status(err.status === 404 ? 404 : 502).json({ error: err.code || 'camera_unavailable' });
    }
  }));

  // where a go2rtc camera plays (its go2rtc server and stream name), asked by the display right before it opens the
  // video: never in the display config, so the home network rule, the card's sensor, its schedule and privacy decide
  // here as they do for the pictures. A go2rtc with its own sign-in cannot play on a screen (it sends no password).
  r.get('/display/camera/:item/go2rtc', (req, res) => {
    res.set('cache-control', 'private, no-store, max-age=0');
    if (lanBlocked(req)) return res.status(403).json({ error: 'lan_only' });
    if (req.displayAccess?.via === 'session') return res.status(403).json({ error: 'preview' });
    const hit = cameraItem(req, res);
    if (!hit) return;
    const { item, cam } = hit;
    if (item.props?.mode !== 'live' || cam.type !== 'go2rtc') return res.status(404).json({ error: 'not_live' });
    if (cameraCredentials(getSecrets(), cam)) return res.status(409).json({ error: 'go2rtc_auth' });
    res.json({ url: go2rtcBase(cam.url), src: cam.stream });
  });

  // the live picture of an MJPEG camera: one upstream per camera shared by every screen, at most 4 cameras and 8
  // viewers per server, never for the admin's preview, ended after 10 minutes (the display opens it again) or as soon
  // as the card may not show it any more. go2rtc cameras play from go2rtc itself.
  r.get('/display/camera/:item/live', (req, res) => {
    res.set('cache-control', 'private, no-store, max-age=0');
    if (lanBlocked(req)) return res.status(403).json({ error: 'lan_only' });
    if (req.displayAccess?.via === 'session') return res.status(403).json({ error: 'preview' });
    const hit = cameraItem(req, res);
    if (!hit) return;
    const { item, cam, screen } = hit;
    if (item.props?.mode !== 'live' || cam.type !== 'mjpeg') return res.status(404).json({ error: 'not_live' });
    const sig = cameraSig(cam.id);
    pipeLive(req, res, (sink) => watchCamera(cam.id, sink), { slot: 'card', max: LIVE_PER_CREDENTIAL, allowed: () => liveStillAllowed(screen.id, item.id, cam.id, sig) });
  });

  // The doorbell (#57): while this screen rings with a camera that moves (one of Marco's, or a Home Assistant one that
  // does not play over WebRTC, #74), its live picture, under the same rules as a live card (the home network rule,
  // never the admin's preview, the server's limits), and only for as long as the ring lasts with that camera. Without
  // it (or when it fails) the overlay keeps the still pictures of GET /display/doorbell/frame.
  r.get('/display/doorbell/live', (req, res) => {
    res.set('cache-control', 'private, no-store, max-age=0');
    const hit = liveRing(req, res);
    if (!hit) return;
    const { ring, screen } = hit;
    const camera = ring.camera;
    // its own slot per screen: a ring plays even when the screen's cards use theirs; two (two devices on one key, a
    // proxy in open mode, a reconnect before the old one has closed)
    const slot = { slot: `doorbell:${screen.id}`, max: 2 };
    const still = () => ringFor(screen.id)?.camera === camera;
    if (CAMERA_RE.test(camera)) return pipeLive(req, res, (sink) => watchLive(camera, sink), { ...slot, allowed: still });
    const cam = ringCamera(res, ring, 'mjpeg');
    if (!cam) return;
    const sig = cameraSig(cam.id);
    pipeLive(req, res, (sink) => watchCamera(cam.id, sink), { ...slot, allowed: () => still() && cameraUnchanged(cam.id, sig) });
  });

  // where the go2rtc camera of the ring on this screen plays, under the same rules (see /display/camera/:item/go2rtc)
  r.get('/display/doorbell/go2rtc', (req, res) => {
    res.set('cache-control', 'private, no-store, max-age=0');
    const hit = liveRing(req, res);
    const cam = hit && ringCamera(res, hit.ring, 'go2rtc');
    if (!cam) return;
    if (cameraCredentials(getSecrets(), cam)) return res.status(409).json({ error: 'go2rtc_auth' });
    res.json({ url: go2rtcBase(cam.url), src: cam.stream });
  });
  return r;
}
