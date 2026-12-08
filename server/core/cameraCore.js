// Marco's own cameras (#57), shared with Marco Cloud: config.cameras, the address check, what a display may learn
// of a camera and the credentials tied to an address. Pure: no fetch, no Node APIs. server/cameras.js fetches the
// pictures on a self-hosted server.
//
// A camera is { id, name, type, url, stream?, refreshSec }:
// - 'snapshot': `url` is a JPEG or PNG the server fetches, again every `refreshSec` seconds while a screen shows it.
// - 'mjpeg': `url` is an MJPEG stream (multipart/x-mixed-replace) the server reads once for every screen.
// - 'go2rtc': `url` is a go2rtc server and `stream` the name of one of its streams. The screens play it straight from
//   go2rtc (MSE or WebRTC), with go2rtc's /api/frame.jpeg through the server as the still picture. A screen learns the
//   go2rtc address only from GET /api/display/camera/:item/go2rtc, which applies the same rules as the pictures.
// The user name and password live in the secrets (secrets.cameras[id]) with the origin they were saved for, so they
// are only ever sent to that address. The config never holds a password in a URL's query either: such a field stays
// empty in the URL and cameraFetchUrl fills it in when the server fetches. Displays never get a camera address.

export const CAMERA_TYPES = Object.freeze(['snapshot', 'mjpeg', 'go2rtc']);
/** Types a server without LAN access (Marco Cloud) can show. */
export const CLOUD_CAMERA_TYPES = Object.freeze(['snapshot']);
export const CAMERA_PREFIX = 'cam_';
/** A Marco camera id (a Home Assistant one is camera.xxx, doorbellCore.js CAMERA_RE). */
export const CAMERA_ID_RE = /^cam_[A-Za-z0-9_-]{1,40}$/;
/** A go2rtc stream name. */
export const GO2RTC_STREAM_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
export const MAX_CAMERAS = 12;
export const CAMERA_REFRESH_MIN = 2;
export const CAMERA_REFRESH_MAX = 60;
export const CAMERA_REFRESH_DEFAULT = 5;
/** Biggest still picture accepted from a camera. */
export const CAMERA_FRAME_MAX = 4 * 1024 * 1024;
/** Picture types accepted from a camera (the bytes are checked too). */
export const CAMERA_IMAGE_TYPES = Object.freeze(['image/jpeg', 'image/png']);
export const CAMERA_USER_MAX = 128;
export const CAMERA_PASSWORD_MAX = 256;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const URL_BAD = /[\s"'<>\\^`{|}\u0000-\u001f\u007f]/;
const METADATA_NAMES = new Set(['metadata', 'metadata.google.internal', 'instance-data']);
const LOCAL_SUFFIXES = ['.localhost', '.local', '.lan', '.home', '.internal', '.intranet', '.corp', '.home.arpa', '.localdomain', '.private'];

/** Query fields that carry a camera's password (Reolink password, Foscam pwd and the like) or its user name. */
const QUERY_PASS = new Set(['password', 'passwd', 'pass', 'pwd', 'pw', 'loginpas', 'token', 'access_token', 'api_key', 'apikey', 'secret']);
const QUERY_USER = new Set(['user', 'username', 'usr', 'login', 'loginuse']);

/** The four numbers of an IPv4 address written as a.b.c.d, or null. */
function ipv4(h) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return null;
  const n = m.slice(1).map(Number);
  return n.every((x) => x <= 255) ? n : null;
}

/** An IPv4-mapped IPv6 address (::ffff:7f00:1, how URL() writes ::ffff:127.0.0.1) as IPv4 numbers, or null. */
function mapped4(h) {
  const m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(h);
  if (m) {
    const hi = parseInt(m[1], 16);
    const lo = parseInt(m[2], 16);
    return [hi >> 8, hi & 255, lo >> 8, lo & 255];
  }
  const d = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(h);
  return d ? ipv4(d[1]) : null;
}

function privateV4([a, b]) {
  return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
}

/**
 * True for an address a server on the internet must never fetch for a household: loopback, private (RFC 1918, ULA),
 * link-local, carrier-grade NAT, unspecified, multicast, and names that only mean something at home (localhost,
 * *.local, *.lan, *.home.arpa, a name without a dot). `hostname` as URL() gives it (IPv6 in brackets). Only the
 * written address: a public name that resolves to a private address must be checked again when it is fetched.
 */
export function isPrivateHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!h) return true;
  if (h === 'localhost' || METADATA_NAMES.has(h) || LOCAL_SUFFIXES.some((s) => h.endsWith(s))) return true;
  const v4 = ipv4(h) ?? mapped4(h);
  if (v4) return privateV4(v4);
  if (h.includes(':')) {
    return h === '::' || h === '::1' || /^f[cd][0-9a-f]{0,2}:/.test(h) || /^fe[89ab][0-9a-f]?:/.test(h) || h.startsWith('ff') || h.startsWith('::ffff:')
      || h.startsWith('64:ff9b:') || h.startsWith('100::') || h.startsWith('2001:db8:');
  }
  // a name with no dot only resolves on the home network
  return !h.includes('.');
}

/** Cloud metadata addresses: never fetched, whatever the edition. */
function metadataHost(hostname) {
  const h = String(hostname || '').toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  return METADATA_NAMES.has(h) || h === '169.254.169.254' || h.startsWith('fd00:ec2:') || h === '100.100.100.200';
}

/**
 * Why a camera address is refused, or null. http(s) only, written out as scheme://host, no user:password in it (they
 * go in their own fields, stored as secrets), no spaces, quotes or control characters, never a cloud metadata
 * address. `lan` false (Marco Cloud): https only and no private, loopback or link-local address.
 */
export function cameraUrlError(url, { lan = true } = {}) {
  if (typeof url !== 'string' || !url || url.length > 1024 || URL_BAD.test(url)) return 'invalid URL';
  const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]*)/i.exec(url);
  if (!m || !m[1]) return 'invalid URL';
  let u;
  try {
    u = new URL(url);
  } catch {
    return 'invalid URL';
  }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return 'invalid URL';
  if (!u.hostname) return 'invalid URL';
  if (m[1].includes('@') || u.username || u.password) return 'credentials not allowed in URL';
  // a password in the query (?user=admin&password=...) would sit in the config and its backups: the address keeps
  // the name of the field, empty, and the password goes in its own field (cameraFetchUrl fills it in)
  for (const [k, v] of u.searchParams) if (v && QUERY_PASS.has(k.toLowerCase())) return 'password not allowed in URL';
  if (metadataHost(u.hostname)) return 'address not allowed';
  if (!lan) {
    if (u.protocol !== 'https:') return 'https required';
    if (isPrivateHost(u.hostname)) return 'private address';
  }
  return null;
}

/** The origin credentials are tied to ('' for an address that cannot be read). */
export function cameraOrigin(url) {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.origin : '';
  } catch {
    return '';
  }
}

/**
 * The address the server fetches: `url` with its empty user and password query fields (?user=&password=, cameras
 * that sign in by query, like Reolink) filled with the stored `creds`. Anything else is left as it is.
 */
export function cameraFetchUrl(url, creds) {
  if (!creds || !url.includes('?')) return url;
  let u;
  try {
    u = new URL(url);
  } catch {
    return url;
  }
  let changed = false;
  for (const k of [...new Set(u.searchParams.keys())]) {
    if (u.searchParams.get(k) !== '') continue;
    const low = k.toLowerCase();
    const v = QUERY_PASS.has(low) ? creds.password : QUERY_USER.has(low) ? creds.username : null;
    if (v === null) continue;
    u.searchParams.set(k, v);
    changed = true;
  }
  return changed ? u.href : url;
}

/** A go2rtc server's address without the slash at the end (and without a path the admin pasted after it). */
export function go2rtcBase(url) {
  try {
    const u = new URL(url);
    const path = u.pathname.replace(/\/+$/, '').replace(/\/(api|stream\.html|links\.html|index\.html)(\/.*)?$/, '');
    return `${u.origin}${path}`;
  } catch {
    return '';
  }
}

/** Where the server asks go2rtc for one picture of a stream. */
export const go2rtcFrameUrl = (cam) => `${go2rtcBase(cam.url)}/api/frame.jpeg?src=${encodeURIComponent(cam.stream)}`;

/**
 * Validate config.cameras. `err(path, message)` collects errors; `opts.lan` false (Marco Cloud) refuses every type
 * but 'snapshot' and any address a server on the internet must not fetch (cameraUrlError). `newId()` gives a fresh
 * id for a camera that has none. Returns the clean list.
 */
export function sanitizeCameras(raw, err, { lan = true, newId } = {}) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    err('cameras', 'expected array');
    return [];
  }
  if (raw.length > MAX_CAMERAS) err('cameras', `too many items (max ${MAX_CAMERAS})`);
  const types = lan ? CAMERA_TYPES : CLOUD_CAMERA_TYPES;
  const seen = new Set();
  const out = [];
  raw.slice(0, MAX_CAMERAS).forEach((x, i) => {
    const p = `cameras[${i}]`;
    if (!isObj(x)) return err(p, 'expected object');
    let id = typeof x.id === 'string' && CAMERA_ID_RE.test(x.id) ? x.id : '';
    if (!id || seen.has(id)) {
      if (x.id !== undefined && x.id !== '' && !newId) return err(`${p}.id`, 'invalid id');
      do id = newId ? newId() : ''; while (id && seen.has(id));
      if (!id) return err(`${p}.id`, 'invalid id');
    }
    seen.add(id);
    // eslint-disable-next-line no-control-regex
    const name = (typeof x.name === 'string' ? x.name : '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40);
    if (!name) err(`${p}.name`, 'required');
    if (!CAMERA_TYPES.includes(x.type)) return err(`${p}.type`, `must be one of ${CAMERA_TYPES.join(', ')}`);
    if (!types.includes(x.type)) err(`${p}.type`, 'not available on this server');
    const url = typeof x.url === 'string' ? x.url.trim() : '';
    if (!url) err(`${p}.url`, 'URL required');
    else {
      const bad = cameraUrlError(url, { lan });
      if (bad) err(`${p}.url`, bad);
    }
    const cam = { id, name: name || 'Camera', type: x.type, url: cameraUrlError(url, { lan }) ? url : new URL(url).href };
    if (x.type === 'go2rtc') {
      const stream = typeof x.stream === 'string' ? x.stream.trim() : '';
      if (!GO2RTC_STREAM_RE.test(stream)) err(`${p}.stream`, 'stream name required (letters, digits, _ . : -)');
      cam.stream = stream;
    }
    const r = Number(x.refreshSec);
    cam.refreshSec = x.refreshSec === undefined || x.refreshSec === null || x.refreshSec === '' || !Number.isFinite(r)
      ? CAMERA_REFRESH_DEFAULT
      : Math.min(CAMERA_REFRESH_MAX, Math.max(CAMERA_REFRESH_MIN, Math.round(r)));
    if (x.refreshSec !== undefined && x.refreshSec !== null && x.refreshSec !== '' && !Number.isFinite(r)) err(`${p}.refreshSec`, 'expected number');
    out.push(cam);
  });
  return out;
}

/** The camera `id` of `cameras` (config.cameras), or null. */
export const findCamera = (cameras, id) => (typeof id === 'string' && CAMERA_ID_RE.test(id) ? (cameras ?? []).find((c) => c.id === id) ?? null : null);

/** Whether a camera can show a moving picture: an MJPEG stream, or go2rtc. */
export const cameraHasLive = (cam) => cam?.type === 'mjpeg' || cam?.type === 'go2rtc';

/** How often a screen asks for a new still picture of `cam` (ms). */
export function cameraRefreshMs(cam) {
  if (!cam) return 5000;
  if (cam.type === 'snapshot') return cam.refreshSec * 1000;
  // MJPEG: the server keeps the newest picture of the stream; go2rtc makes each still picture (ffmpeg), so less often
  return cam.type === 'go2rtc' ? Math.max(1000, cam.refreshSec * 1000) : Math.max(750, cam.refreshSec * 1000);
}

/**
 * What a display learns of a camera (the Cámara card's `cam`): its name, type, how often to ask for a picture and
 * whether it moves. Never an address: a go2rtc card asks GET /api/display/camera/:item/go2rtc for its server and
 * stream name right before it plays, and gets them only when the home network rule, the card's sensor and privacy
 * allow it (routes/cameras.js).
 */
export function displayCamera(cam) {
  if (!cam) return null;
  return { name: cam.name, type: cam.type, everySec: cam.refreshSec, live: cameraHasLive(cam) };
}

/**
 * The stored credentials of `cam` from `secrets.cameras`, only when they were saved for the address the camera has
 * now (an address changed by hand or by an import never gets the password of another one). { username, password }
 * or null.
 */
export function cameraCredentials(secrets, cam) {
  const s = cam && isObj(secrets?.cameras) ? secrets.cameras[cam.id] : null;
  if (!isObj(s) || typeof s.username !== 'string' || typeof s.password !== 'string') return null;
  if (!s.origin || s.origin !== cameraOrigin(cam.url)) return null;
  if (!s.username && !s.password) return null;
  return { username: s.username, password: s.password };
}

/** Clean credentials typed in the admin: { ok, value: { username, password } } or { ok: false, error }. */
export function sanitizeCameraCredentials(body) {
  if (!isObj(body)) return { ok: false, error: 'invalid body' };
  const { username = '', password = '' } = body;
  if (typeof username !== 'string' || typeof password !== 'string') return { ok: false, error: 'expected strings' };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(username) || /[\u0000-\u001f\u007f]/.test(password)) return { ok: false, error: 'invalid characters' };
  if (username.includes(':')) return { ok: false, error: 'the user name cannot have ":"' };
  if (username.length > CAMERA_USER_MAX || password.length > CAMERA_PASSWORD_MAX) return { ok: false, error: 'too long' };
  return { ok: true, value: { username, password } };
}

/** The admin's view of the stored credentials: { [id]: { set, username, otherUrl } }, never a password. */
export function credentialsStatus(secrets, cameras) {
  const out = {};
  for (const cam of cameras ?? []) {
    const s = isObj(secrets?.cameras) ? secrets.cameras[cam.id] : null;
    if (!isObj(s) || (!s.username && !s.password)) continue;
    out[cam.id] = { set: true, username: String(s.username || ''), otherUrl: s.origin !== cameraOrigin(cam.url) };
  }
  return out;
}

/** The secrets of cameras that are not in `cameras` any more are dropped (mutates `secrets`). True when any went. */
export function pruneCameraSecrets(secrets, cameras) {
  if (!isObj(secrets?.cameras)) return false;
  const ids = new Set((cameras ?? []).map((c) => c.id));
  let gone = false;
  for (const id of Object.keys(secrets.cameras)) {
    if (!ids.has(id)) {
      delete secrets.cameras[id];
      gone = true;
    }
  }
  return gone;
}
