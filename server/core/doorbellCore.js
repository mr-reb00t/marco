// Pure doorbell logic, shared with Marco Cloud: hook validation, the ring state per screen (ring, extend,
// dismiss, expiry) and the payload the displays get. server/doorbell.js keeps the state in memory, broadcasts it and
// proxies the camera frames from Home Assistant. See docs/API.md (POST /api/hooks/doorbell).
import { randomId } from './lib/text.js';
import { CAMERA_ID_RE } from './cameraCore.js';

export const DOORBELL_MIN_SEC = 10;
export const DOORBELL_MAX_SEC = 300;
export const DOORBELL_DEFAULT_SEC = 60;
/** A motion alert (#62) lasts this long when the request does not say (the doorbell setting is for rings). */
export const MOTION_DEFAULT_SEC = 20;
/** What a request may be: a doorbell ring (the chime) or a motion alert (quiet, its own label). */
export const DOORBELL_KINDS = Object.freeze(['ring', 'motion']);
/** Priority of each kind when the request does not set one (0..100): a ring beats a motion alert. */
export const KIND_PRIORITY = Object.freeze({ ring: 10, motion: 5 });
/** How an alert shows: over the whole screen, or the camera in a window in a corner (#85). */
export const DOORBELL_VIEWS = Object.freeze(['full', 'window']);
/** The window's corner; the last one is the default. */
export const DOORBELL_CORNERS = Object.freeze(['tl', 'tr', 'bl', 'br']);
/** Longest `label` a request may send (plain text, shown next to "Motion" or "Door"). */
export const LABEL_MAX = 40;
/** A Home Assistant camera entity id. */
export const CAMERA_RE = /^camera\.[a-z0-9_]{1,200}$/;
/** How often a display asks for a new frame while a ring is on screen. */
export const FRAME_REFRESH_MS = 750;

/** Seconds clamped to 10..300 (non-numbers give `fallback`). */
export function clampSeconds(v, fallback = DOORBELL_DEFAULT_SEC) {
  const n = Number(v);
  if (v === undefined || v === null || v === '' || !Number.isFinite(n)) return fallback;
  return Math.min(DOORBELL_MAX_SEC, Math.max(DOORBELL_MIN_SEC, Math.round(n)));
}

/** Longest camera name or id a request may send (a Marco camera's name is up to 40 characters). */
const CAMERA_ARG_MAX = 255;

/**
 * The camera a doorbell request names (`body.camera`): a Home Assistant camera entity (camera.…), the id of one of
 * Marco's own cameras (cam_…, #57) or, case and spaces at the ends aside, the name of one of them. `opts.cameras`:
 * the Marco cameras ({ id, name }, config.cameras); `opts.cameraIds` (a Set) when only the ids are known. With
 * neither, any well-formed id passes and a name cannot be found. Returns { camera } (an entity or a Marco camera id)
 * or { error }: an unknown camera's error lists the ids and names that would work (nothing else of a camera).
 */
export function resolveDoorbellCamera(value, opts = {}) {
  if (typeof value !== 'string') return { error: 'must be a camera entity id (camera.…), a Marco camera id (cam_…) or a Marco camera name' };
  const c = value.trim();
  if (!c || c.length > CAMERA_ARG_MAX) return { error: 'must be a camera entity id (camera.…), a Marco camera id (cam_…) or a Marco camera name' };
  // a Home Assistant camera entity: never an address
  if (CAMERA_RE.test(c)) return { camera: c };
  const cams = Array.isArray(opts.cameras) ? opts.cameras.filter((x) => x && typeof x.id === 'string') : null;
  const ids = cams ? new Set(cams.map((x) => x.id)) : opts.cameraIds instanceof Set ? opts.cameraIds : null;
  if (CAMERA_ID_RE.test(c) && (!ids || ids.has(c))) return { camera: c };
  // one of Marco's cameras by its name
  const key = c.toLowerCase();
  const byName = (cams ?? []).filter((x) => typeof x.name === 'string' && x.name.trim().toLowerCase() === key);
  if (byName.length === 1) return { camera: byName[0].id };
  if (byName.length > 1) return { error: `more than one Marco camera is called that: use its id (${byName.map((x) => x.id).join(', ')})` };
  const known = cams ? cams.map((x) => `${x.id} (${String(x.name ?? '').trim()})`) : ids ? [...ids] : [];
  return {
    error: known.length
      ? `unknown camera. Use a Home Assistant camera entity (camera.…) or one of these Marco cameras, by id or name: ${known.join(', ')}`
      : 'unknown camera. Use a Home Assistant camera entity (camera.…); there are no Marco cameras',
  };
}

/** The kind of a stored ring (rings saved before #62 have none: a doorbell ring). */
export const ringKind = (r) => (r?.kind === 'motion' ? 'motion' : 'ring');
/** The priority of a stored ring (older rings: the default of their kind). */
export const ringPriority = (r) => (Number.isInteger(r?.priority) ? r.priority : KIND_PRIORITY[ringKind(r)]);

/**
 * A request's `label`: plain text on one line, spaces at the ends dropped. Returns { label } ('' for none) or
 * { error }. The displays write it as text, never as HTML.
 */
export function cleanLabel(v) {
  if (v === undefined || v === null) return { label: '' };
  if (typeof v !== 'string') return { error: 'expected text' };
  // control characters (new lines included) become spaces, runs of spaces one
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim();
  if ([...t].length > LABEL_MAX) return { error: `at most ${LABEL_MAX} characters` };
  return { label: t };
}

/**
 * Validate a doorbell request (webhook or the admin's test button) against the stored settings
 * (`homeassistant.doorbell`). `resolveScreens(keys)` → { ids } | { error, unknown } (as for announcements).
 * Returns { ok: true, value: { action, seconds, screenIds, screensGiven, camera, sound, kind, kindGiven, priority,
 * label, view, corner } } or { ok: false, error, details }. Omitted fields take the stored settings; `seconds` is clamped to
 * 10..300. `screensGiven` is false when the request named no screens (a dismiss then ends every ring). `opts.cameras`
 * (config.cameras) or `opts.cameraIds` (a Set): the Marco cameras a request may name, by id or name
 * (resolveDoorbellCamera).
 * `kind` (#62): 'ring' (default) or 'motion'. A motion alert is quiet unless the request says `sound: true` and lasts
 * MOTION_DEFAULT_SEC unless it sets `seconds` (the stored sound and time are the doorbell's). `priority` 0..100
 * (default KIND_PRIORITY): a screen showing an alert of a higher priority keeps it (ring()). `kindGiven`: the request
 * named its kind (a dismiss with a kind ends only that kind). `label`: up to 40 characters of plain text.
 * `view` (#85): 'full' or 'window' (default: the setting of its kind, `settings.view[kind]`, else full); `corner`: the
 * window's corner (default: the setting, else 'br').
 * `opts.motion === false` (a server whose doorbell route does not pass them on yet): `kind`, `priority` and `label`
 * are refused with 'not available on this server', and so are `view` and `corner`; `opts.view === false` refuses only
 * those two.
 */
export function sanitizeDoorbell(body, settings, resolveScreens, opts = {}) {
  if (body === undefined || body === null) body = {};
  if (typeof body !== 'object' || Array.isArray(body)) return { ok: false, error: 'invalid body' };
  const s = settings || {};
  const details = [];
  const action = body.action === undefined ? 'ring' : body.action;
  if (action !== 'ring' && action !== 'dismiss') details.push({ path: 'action', message: 'must be ring or dismiss' });
  // a server that does not show motion alerts yet (opts.motion === false): the new fields are refused, never ignored
  // (a dismiss of only motion alerts would otherwise end a doorbell ring)
  // (a server that cannot show windows: full screen, whatever a config from another one says)
  const windows = opts.motion !== false && opts.view !== false;
  const off = [...(opts.motion === false ? ['kind', 'priority', 'label'] : []), ...(windows ? [] : ['view', 'corner'])];
  for (const f of off) {
    if (body[f] !== undefined && body[f] !== null) details.push({ path: f, message: 'not available on this server' });
  }
  const kindGiven = body.kind !== undefined && body.kind !== null;
  const kind = kindGiven ? body.kind : 'ring';
  if (!DOORBELL_KINDS.includes(kind)) details.push({ path: 'kind', message: 'must be ring or motion' });
  const motion = kind === 'motion';
  let seconds = motion ? MOTION_DEFAULT_SEC : clampSeconds(s.seconds);
  if (body.seconds !== undefined && body.seconds !== null) {
    if (!Number.isFinite(Number(body.seconds)) || typeof body.seconds === 'boolean') details.push({ path: 'seconds', message: 'expected number' });
    else seconds = clampSeconds(body.seconds);
  }
  let camera = typeof s.camera === 'string' ? s.camera : '';
  if (body.camera !== undefined && body.camera !== null && body.camera !== '') {
    const c = resolveDoorbellCamera(body.camera, opts);
    if (c.error) details.push({ path: 'camera', message: c.error });
    else camera = c.camera;
  }
  // a motion alert never chimes unless asked to
  let sound = motion ? false : s.sound !== false;
  if (body.sound !== undefined) {
    if (typeof body.sound === 'boolean') sound = body.sound;
    else details.push({ path: 'sound', message: 'expected boolean' });
  }
  let screenIds = Array.isArray(s.screenIds) ? s.screenIds : [];
  const screensGiven = body.screens !== undefined && body.screens !== null;
  if (screensGiven) {
    const scr = resolveScreens(body.screens);
    if (scr.error) details.push({ path: 'screens', message: scr.unknown?.length ? `unknown screen: ${scr.unknown.join(', ')}` : scr.error });
    else screenIds = scr.ids;
  }
  let priority = KIND_PRIORITY[motion ? 'motion' : 'ring'];
  if (body.priority !== undefined && body.priority !== null) {
    const p = body.priority;
    if (typeof p !== 'number' || !Number.isInteger(p) || p < 0 || p > 100) details.push({ path: 'priority', message: 'expected a whole number from 0 to 100' });
    else priority = p;
  }
  const lab = cleanLabel(body.label);
  if (lab.error) details.push({ path: 'label', message: lab.error });
  let view = windows && s.view?.[motion ? 'motion' : 'ring'] === 'window' ? 'window' : 'full';
  if (body.view !== undefined && body.view !== null) {
    if (DOORBELL_VIEWS.includes(body.view)) view = body.view;
    else details.push({ path: 'view', message: 'must be full or window' });
  }
  let corner = windows && DOORBELL_CORNERS.includes(s.corner) ? s.corner : 'br';
  if (body.corner !== undefined && body.corner !== null) {
    if (DOORBELL_CORNERS.includes(body.corner)) corner = body.corner;
    else details.push({ path: 'corner', message: 'must be tl, tr, bl or br' });
  }
  if (details.length) return { ok: false, error: 'invalid', details };
  return { ok: true, value: { action, seconds, screenIds: [...screenIds], screensGiven, camera, sound, kind, kindGiven, priority, label: lab.label ?? '', view, corner } };
}

/** The screens a ring reaches: `screenIds` that still exist, or every screen when the list is empty. */
export function targetScreens(cfg, screenIds) {
  const all = (cfg?.screens || []).map((x) => x.id);
  if (!screenIds?.length) return all;
  return screenIds.filter((id) => all.includes(id));
}

/** The ring on `screenId` while it lasts, else null. `rings` = { [screenId]: Ring }. */
export function activeRing(rings, screenId, now = Date.now()) {
  const r = rings?.[screenId];
  return r && Date.parse(r.expiresAt) > now ? r : null;
}

/** Drop rings that are over. Returns the screen ids removed. */
export function pruneRings(rings, now = Date.now()) {
  const gone = [];
  for (const id of Object.keys(rings)) if (!activeRing(rings, id, now)) { delete rings[id]; gone.push(id); }
  return gone;
}

/**
 * Ring on `screenIds` and say which screens kept what they show. A screen that already shows an alert of a higher
 * priority keeps it and is listed in `skipped` (#62; nothing is queued for when it ends). Otherwise a screen that
 * already rings keeps its ring id and start time and gets the later end time (a second press extends it, never
 * shortens it); the camera, sound, kind, priority, label, view and corner follow the latest request. `kind`
 * (default 'ring'), `priority` (default: the kind's), `label` (default ''), `view` (default 'full') and `corner`
 * (default 'br') may be left out: every request is then a full screen doorbell ring of priority 10, as before #62.
 * `unnamed`: a motion alert whose request named no screen (it ends on a screen that turns private, endUnnamed).
 * Mutates `rings`, returns { rings: the rings that changed, one per screen, skipped: screen ids }.
 */
export function ringScreens(rings, { screenIds, seconds, camera, sound, kind, priority, label, view, corner, unnamed }, now = Date.now(), newId = () => randomId('d_', 8)) {
  pruneRings(rings, now);
  const until = now + clampSeconds(seconds) * 1000;
  const k = kind === 'motion' ? 'motion' : 'ring';
  const pri = Number.isInteger(priority) && priority >= 0 && priority <= 100 ? priority : KIND_PRIORITY[k];
  const lab = typeof label === 'string' ? label : '';
  const look = { view: view === 'window' ? 'window' : 'full', corner: DOORBELL_CORNERS.includes(corner) ? corner : 'br', unnamed: k === 'motion' && unnamed === true };
  const out = [];
  const skipped = [];
  for (const sid of screenIds) {
    const cur = rings[sid];
    if (cur && ringPriority(cur) > pri) {
      skipped.push(sid);
    } else if (cur) {
      cur.expiresAt = new Date(Math.max(Date.parse(cur.expiresAt), until)).toISOString();
      cur.camera = camera || '';
      cur.sound = Boolean(sound);
      cur.kind = k;
      cur.priority = pri;
      cur.label = lab;
      Object.assign(cur, look);
      cur.updatedAt = new Date(now).toISOString();
      cur.rings = (cur.rings || 1) + 1;
      out.push(cur);
    } else {
      const r = {
        id: newId(), screenId: sid, camera: camera || '', sound: Boolean(sound), kind: k, priority: pri, label: lab, ...look,
        startedAt: new Date(now).toISOString(), updatedAt: new Date(now).toISOString(), expiresAt: new Date(until).toISOString(), rings: 1,
      };
      rings[sid] = r;
      out.push(r);
    }
  }
  return { rings: out, skipped };
}

/** ringScreens without the skipped screens: returns the rings that changed (what Marco Cloud calls). */
export function ring(rings, req, now = Date.now(), newId = undefined) {
  return ringScreens(rings, req, now, newId).rings;
}

/**
 * End the rings on `screenIds` (all screens when empty); with `kind` ('ring' or 'motion') only the alerts of that
 * kind. Mutates `rings`, returns the rings that were active.
 */
export function dismiss(rings, screenIds, now = Date.now(), kind = undefined) {
  pruneRings(rings, now);
  const ids = screenIds?.length ? screenIds : Object.keys(rings);
  const out = [];
  for (const sid of ids) {
    if (!rings[sid]) continue;
    if (kind && ringKind(rings[sid]) !== kind) continue;
    out.push(rings[sid]);
    delete rings[sid];
  }
  return out;
}

/** End the motion alerts nobody asked for on `screenIds` in particular (they turned private). Returns them. */
export function endUnnamed(rings, screenIds, now = Date.now()) {
  const ids = screenIds.filter((id) => rings[id]?.unnamed);
  return ids.length ? dismiss(rings, ids, now) : [];
}

/**
 * What a display gets in the `doorbell` event. No camera entity id and no Home Assistant address: the display asks
 * Marco for frames (GET /api/display/doorbell/frame) and Marco knows which camera to use. `frames: false` means there
 * is no picture to show (no camera chosen); `refreshMs` is how often to ask for a new frame (a server that only has
 * an uploaded snapshot can send a longer one). `live` ('mjpeg', 'go2rtc' or 'ha', a self-hosted server only): the
 * display may also play the camera live, with the frames as the picture until it plays and whenever it cannot.
 */
export function ringPayload(r, { frames = Boolean(r.camera), refreshMs = FRAME_REFRESH_MS, live, liveCam, camName } = {}) {
  // screenId: the screen that rings (a display on a carousel asks for that screen's frames)
  const out = { id: r.id, screenId: r.screenId, startedAt: r.startedAt, updatedAt: r.updatedAt, expiresAt: r.expiresAt, sound: r.sound, frames, refreshMs };
  // #62, only when they say something (a doorbell ring of the default priority is sent as before): kind 'motion';
  // priority when not its kind's default (a display on a carousel keeps the more important alert); label: the
  // request's own, else for a motion alert the name of the Marco camera (`camName`, never an address or an entity id)
  const kind = ringKind(r);
  if (kind === 'motion') out.kind = kind;
  const pri = ringPriority(r);
  if (pri !== KIND_PRIORITY[kind]) out.priority = pri;
  const label = (typeof r.label === 'string' && r.label) || (kind === 'motion' && typeof camName === 'string' ? [...camName.trim()].slice(0, LABEL_MAX).join('').trim() : '');
  if (label) out.label = label;
  // #85: only for a window, and its corner only when it is not the bottom right one
  if (r.view === 'window') {
    out.view = 'window';
    if (r.corner && r.corner !== 'br') out.corner = r.corner;
  }
  // `live` ('mjpeg' | 'go2rtc' | 'ha'): the camera moves and this server can play it (never on Marco Cloud: no LAN
  // cameras). `liveCam`: which camera (a Marco camera id, an opaque tag for a Home Assistant one, never its entity
  // id), so a display restarts its video when a ring names another one
  if (frames && (live === 'mjpeg' || live === 'go2rtc' || live === 'ha')) {
    out.live = live;
    if (typeof liveCam === 'string' && liveCam) out.liveCam = liveCam;
  }
  return out;
}

/** Image types accepted from a camera (anything else is refused, never passed through). */
export const FRAME_TYPES = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

/** The bare image type of a Content-Type header, or '' when it is not one of FRAME_TYPES. */
export function frameType(contentType) {
  const t = String(contentType || '').split(';')[0].trim().toLowerCase();
  return FRAME_TYPES.includes(t === 'image/jpg' ? 'image/jpeg' : t) ? (t === 'image/jpg' ? 'image/jpeg' : t) : '';
}
