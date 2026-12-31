// Doorbell camera: a ring puts the camera picture on the chosen displays for a while, full screen or in a window in a
// corner (POST /api/hooks/doorbell, the admin's test button). Rings live in memory only: after a restart nothing
// rings. Frames are
// proxied from Home Assistant (/api/camera_proxy/<entity>) with the stored token, only to a display whose screen is
// ringing right now, never written to disk, and shared between displays for FRAME_CACHE_MS so a house full of
// screens asks Home Assistant for at most about two frames a second. The frames come from server/haCamera.js, which
// the Cámara cards of Personalizado screens share. The camera can also be one of Marco's own cameras (#57,
// server/cameras.js): its pictures come from there. See docs/API.md and docs/ARCHITECTURE.md.
import { createHmac, randomBytes } from 'node:crypto';
import { events, getConfig } from './store.js';
import { publish } from './pollHub.js';
import { screenPrivacy } from './privacy.js';
import { CAMERA_RE, activeRing, dismiss, endUnnamed, pruneRings, ringPayload, ringScreens, targetScreens } from './core/doorbellCore.js';
import { cameraFrame, pruneFrames, _resetHaCamera } from './haCamera.js';
import { CAMERA_ID_RE, cameraHasLive, cameraRefreshMs, findCamera } from './core/cameraCore.js';
import { cameraStill, _resetCameras } from './cameras.js';

export { FRAME_CACHE_MS, FRAME_MAX_BYTES, FRAME_TIMEOUT_MS, cameraFrame } from './haCamera.js';

/** { [screenId]: Ring } */
let rings = {};

const TAG_KEY = randomBytes(16);
/** A name for a Home Assistant camera that tells a display one from another, and nothing else (never the entity id). */
const haCameraTag = (entity) => `ha_${createHmac('sha256', TAG_KEY).update(entity).digest('hex').slice(0, 12)}`;

/**
 * A Marco camera (#57) gives a new picture as often as it is set to (a Home Assistant one every 750 ms). One that
 * moves (MJPEG, go2rtc) says so: the display plays it live (GET /api/display/doorbell/live or /go2rtc, routes/
 * cameras.js) with the still pictures until it plays and whenever it cannot. A Home Assistant camera (#74) plays over
 * WebRTC (/api/display/doorbell/webrtc/*, routes/ha.js), else from /api/display/doorbell/live.
 */
const payloadFor = (r) => {
  if (!CAMERA_ID_RE.test(r.camera || '')) return ringPayload(r, CAMERA_RE.test(r.camera || '') ? { live: 'ha', liveCam: haCameraTag(r.camera) } : {});
  const cam = findCamera(getConfig().cameras, r.camera);
  // camName: a motion alert without a label of its own says which camera saw it (#62)
  return ringPayload(r, { frames: !!cam, refreshMs: cameraRefreshMs(cam), live: cameraHasLive(cam) ? cam.type : undefined, liveCam: cam?.id, camName: cam?.name });
};

/** The ring a display of `screenId` should show now (stream replay, poll reset, hello), or null. */
export function ringFor(screenId, now = Date.now()) {
  return activeRing(rings, screenId, now);
}

/** Payload of the ring on `screenId` for replay, or null. */
export function ringPayloadFor(screenId, now = Date.now()) {
  const r = ringFor(screenId, now);
  return r ? payloadFor(r) : null;
}

/**
 * Run a sanitised doorbell request (core/doorbellCore.js sanitizeDoorbell). Returns { action, screenIds, delivered,
 * rings, skipped } where `screenIds` are the screens it reached and `skipped` the screens that kept an alert of a
 * higher priority (#62). A motion alert that names no screen leaves out the screens in private mode: it may show a room
 * of the house to a guest.
 */
export function runDoorbell(value, now = Date.now()) {
  const cfg = getConfig();
  const screenIds = targetScreens(cfg, value.screenIds);
  let delivered = 0;
  if (value.action === 'dismiss') {
    // dismiss with no screens ends every ring, whatever the settings say
    // with a kind, only the alerts of that kind (#62)
    const ended = dismiss(rings, value.screensGiven ? screenIds : [], now, value.kindGiven ? value.kind : undefined);
    for (const r of ended) delivered += publish('doorbell-end', { id: r.id }, { screenIds: [r.screenId] });
    dropUnusedFrames();
    return { action: 'dismiss', screenIds: ended.map((r) => r.screenId), delivered, rings: ended, skipped: [] };
  }
  const unnamed = value.kind === 'motion' && !(value.screensGiven && value.screenIds.length);
  const shown = unnamed ? screenIds.filter((id) => !screenPrivacy(cfg, cfg.screens.find((s) => s.id === id)).active) : screenIds;
  const { rings: changed, skipped } = ringScreens(rings, {
    screenIds: shown, unnamed, seconds: value.seconds, camera: value.camera, sound: value.sound, kind: value.kind, priority: value.priority, label: value.label,
    view: value.view, corner: value.corner,
  }, now);
  for (const r of changed) delivered += publish('doorbell', payloadFor(r), { screenIds: [r.screenId] });
  return { action: 'ring', screenIds: changed.map((r) => r.screenId), delivered, rings: changed, skipped };
}

// A screen turned private: a motion alert it only got because the request named no screen ends there.
events.on('privacy', (changed) => {
  for (const r of endUnnamed(rings, changed.filter((c) => c.active).map((c) => c.id))) publish('doorbell-end', { id: r.id }, { screenIds: [r.screenId] });
});

/** Config saved: rings of deleted screens end. */
export function pruneDoorbellScreens(cfg) {
  const ids = new Set(cfg.screens.map((s) => s.id));
  for (const sid of Object.keys(rings)) if (!ids.has(sid)) delete rings[sid];
}

function dropUnusedFrames(now = Date.now()) {
  pruneRings(rings, now);
  // the frame cache is shared with the Cámara cards: only frames too old to be served again go
  pruneFrames(now);
}

/**
 * GET /api/display/doorbell/frame for the screen `screenId`. Returns [status, { type, body }] or [status, { error,
 * code }]. Only while that screen rings, and only the camera of its ring.
 */
export async function frameFor(screenId, now = Date.now()) {
  const r = ringFor(screenId, now);
  if (!r) return [404, { error: 'no doorbell ring on this screen', code: 'no_ring' }];
  if (!r.camera) return [404, { error: 'no camera chosen', code: 'no_camera' }];
  try {
    // one of Marco's own cameras (server/cameras.js), or a Home Assistant one
    const f = CAMERA_ID_RE.test(r.camera) ? await cameraStill(r.camera, now) : await cameraFrame(r.camera, now);
    // the ring may have been dismissed while Home Assistant answered
    if (!ringFor(screenId)) return [404, { error: 'no doorbell ring on this screen', code: 'no_ring' }];
    return [200, { type: f.type, body: f.body }];
  } catch (err) {
    // a Marco camera: deleted, or it did not answer (its own reason stays on the server)
    if (CAMERA_ID_RE.test(r.camera)) return err.code === 'no_camera' ? [404, { error: 'no camera chosen', code: 'no_camera' }] : [502, { error: 'camera unavailable', code: 'camera_unavailable' }];
    return [err.status || 502, { error: err.code === 'homeassistant_off' ? 'Home Assistant is not set up' : 'camera unavailable', code: err.code || 'camera_unavailable' }];
  }
}

/** Testing helper. */
export function _resetDoorbell() {
  rings = {};
  _resetHaCamera();
  _resetCameras();
}
