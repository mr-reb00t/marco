// Doorbell camera: hook validation and ring state (server/core/doorbellCore.js), config validation, and the real app
// (server/app.js createApp) with a fake Home Assistant on a random port: POST /api/hooks/doorbell, the admin test
// route, delivery over the poll channel, and the frame endpoint's access rules (no ring, wrong screen, invalid key,
// throttle, failures). The Home Assistant token must never reach a display.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import {
  sanitizeDoorbell, ring, ringScreens, dismiss, activeRing, targetScreens, ringPayload, clampSeconds, frameType, DOORBELL_MAX_SEC,
  MOTION_DEFAULT_SEC,
} from '../core/doorbellCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion, resolveScreenList } from '../displays.js';
import { _resetAnnouncements } from '../announce.js';
import { _resetActivityThrottle, listActivity } from '../activity.js';
import { _resetPairing } from '../pairing.js';
import { syncDisplayKeys, listDisplayLinks, _resetDisplayAccess } from '../displayAccess.js';
import { _resetPoll } from '../pollHub.js';
import { createToken } from '../tokens.js';
import { _resetDoorbell, FRAME_CACHE_MS } from '../doorbell.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';

const HA_TOKEN = 'ha-secret-long-lived-token-0123456789';
// A tiny JPEG-looking body (the server checks the content type, never decodes the picture).
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);

const cfgLike = () => {
  const c = defaultConfig();
  c.screens.push(defaultScreenProfile({ id: 's_kitchen', slug: 'kitchen', name: 'Kitchen' }));
  return c;
};

// ------------------------------------------------------------------------------------------------ core

test('sanitizeDoorbell: defaults from the settings, clamping, overrides and errors', () => {
  const cfg = cfgLike();
  const resolve = (keys) => resolveScreenList(cfg, keys);
  const settings = { camera: 'camera.front_door', seconds: 45, screenIds: ['s_kitchen'], sound: true };
  let v = sanitizeDoorbell({}, settings, resolve);
  const base = { kind: 'ring', kindGiven: false, priority: 10, label: '', view: 'full', corner: 'br' };
  assert.deepEqual(v.value, { action: 'ring', seconds: 45, screenIds: ['s_kitchen'], screensGiven: false, camera: 'camera.front_door', sound: true, ...base });
  v = sanitizeDoorbell(undefined, settings, resolve);
  assert.equal(v.ok, true, 'an empty body rings with the settings');
  v = sanitizeDoorbell({ action: 'ring', seconds: 5000, screens: ['S_MAIN'], camera: 'camera.garden', sound: false }, settings, resolve);
  assert.deepEqual(v.value, { action: 'ring', seconds: DOORBELL_MAX_SEC, screenIds: ['s_main'], screensGiven: true, camera: 'camera.garden', sound: false, ...base });
  assert.equal(sanitizeDoorbell({ seconds: 1 }, settings, resolve).value.seconds, 10);
  assert.equal(sanitizeDoorbell({ action: 'dismiss' }, settings, resolve).value.screensGiven, false);

  const bad = sanitizeDoorbell({ action: 'open', seconds: 'soon', camera: 'sensor.door', sound: 'yes', screens: ['nowhere'] }, settings, resolve);
  assert.equal(bad.ok, false);
  assert.deepEqual(bad.details.map((d) => d.path).sort(), ['action', 'camera', 'screens', 'seconds', 'sound']);
  assert.match(bad.details.find((d) => d.path === 'screens').message, /unknown screen: nowhere/);
  for (const camera of ['camera.', 'camera.Front', 'camera.a/b', 'camera.x?y', 'light.x', 42]) {
    assert.equal(sanitizeDoorbell({ camera }, settings, resolve).ok, false, String(camera));
  }
  assert.equal(sanitizeDoorbell([], settings, resolve).ok, false);
  assert.equal(sanitizeDoorbell({ seconds: true }, settings, resolve).ok, false);
  assert.equal(clampSeconds('x'), 60);
});

test('ring state: a second ring extends (never shortens), dismiss ends, expiry, payload without camera', () => {
  const rings = {};
  let n = 0;
  const id = () => `d_${++n}`;
  const t0 = Date.parse('2026-10-11T10:00:00Z');
  const [a] = ring(rings, { screenIds: ['s_main'], seconds: 60, camera: 'camera.door', sound: true }, t0, id);
  assert.equal(a.id, 'd_1');
  assert.equal(a.expiresAt, '2026-10-11T10:01:00.000Z');
  // 20 s later, 10 s more: the later end time wins
  ring(rings, { screenIds: ['s_main'], seconds: 10, camera: 'camera.door', sound: true }, t0 + 20_000, id);
  assert.equal(rings.s_main.expiresAt, '2026-10-11T10:01:00.000Z', 'a shorter ring does not cut the current one');
  const [b] = ring(rings, { screenIds: ['s_main', 's_kitchen'], seconds: 120, camera: 'camera.side', sound: false }, t0 + 30_000, id);
  assert.equal(b.id, 'd_1', 'same ring');
  assert.equal(b.rings, 3);
  assert.equal(b.camera, 'camera.side');
  assert.equal(rings.s_main.expiresAt, '2026-10-11T10:02:30.000Z');
  assert.equal(rings.s_kitchen.id, 'd_2');
  assert.equal(activeRing(rings, 's_main', t0 + 151_000), null, 'over');
  const p = ringPayload(rings.s_kitchen);
  assert.deepEqual(Object.keys(p).sort(), ['expiresAt', 'frames', 'id', 'refreshMs', 'screenId', 'sound', 'startedAt', 'updatedAt'], 'a doorbell ring: the payload of before #62');
  assert.equal(JSON.stringify(p).includes('camera'), false);
  assert.equal(ringPayload({ ...rings.s_kitchen, camera: '' }).frames, false);
  assert.deepEqual(dismiss(rings, ['s_kitchen'], t0 + 31_000).map((r) => r.id), ['d_2']);
  assert.deepEqual(Object.keys(rings), ['s_main']);
  assert.deepEqual(dismiss(rings, [], t0 + 31_000).map((r) => r.id), ['d_1'], 'no screens = every ring');
  assert.deepEqual(rings, {});
  // an expired ring is replaced by a new one, not extended
  ring(rings, { screenIds: ['s_main'], seconds: 10, camera: '', sound: true }, t0, id);
  assert.equal(ring(rings, { screenIds: ['s_main'], seconds: 10, camera: '', sound: true }, t0 + 60_000, id)[0].id, 'd_4');
});

test('motion (#62): kind defaults, quiet, its own time, priority, label', () => {
  const cfg = cfgLike();
  const resolve = (keys) => resolveScreenList(cfg, keys);
  const settings = { camera: 'camera.front_door', seconds: 45, screenIds: [], sound: true };
  let v = sanitizeDoorbell({ kind: 'motion' }, settings, resolve).value;
  assert.equal(v.kind, 'motion');
  assert.equal(v.kindGiven, true);
  assert.equal(v.sound, false, 'motion: no chime by default, whatever the setting says');
  assert.equal(v.seconds, MOTION_DEFAULT_SEC, 'motion: its own time, not the doorbell setting');
  assert.equal(v.priority, 5);
  assert.equal(v.camera, 'camera.front_door', 'the camera still comes from the setting');
  v = sanitizeDoorbell({ kind: 'motion', sound: true, seconds: 15, priority: 50, label: '  Back\n garden  ' }, settings, resolve).value;
  assert.deepEqual([v.sound, v.seconds, v.priority, v.label], [true, 15, 50, 'Back garden']);
  assert.equal(sanitizeDoorbell({ kind: 'ring' }, settings, resolve).value.priority, 10);
  assert.equal(sanitizeDoorbell({ priority: 0 }, settings, resolve).value.priority, 0);
  assert.equal(sanitizeDoorbell({ label: '<b>x</b>' }, settings, resolve).value.label, '<b>x</b>', 'kept as text: the displays never write it as HTML');
  assert.equal(sanitizeDoorbell({ label: 'é'.repeat(40) }, settings, resolve).ok, true);
  for (const [body, path] of [
    [{ kind: 'knock' }, 'kind'], [{ kind: 3 }, 'kind'], [{ priority: 101 }, 'priority'], [{ priority: -1 }, 'priority'],
    [{ priority: 2.5 }, 'priority'], [{ priority: '7' }, 'priority'], [{ label: 'x'.repeat(41) }, 'label'], [{ label: 5 }, 'label'],
  ]) {
    const bad = sanitizeDoorbell(body, settings, resolve);
    assert.equal(bad.ok, false, JSON.stringify(body));
    assert.deepEqual(bad.details.map((d) => d.path), [path]);
  }
  assert.match(sanitizeDoorbell({ label: 'x'.repeat(41) }, settings, resolve).details[0].message, /at most 40/);

  // ring state: a lower priority leaves the screen alone, equal or higher replaces
  const rings = {};
  let n = 0;
  const id = () => `d_${++n}`;
  const t0 = Date.parse('2026-10-11T10:00:00Z');
  let out = ringScreens(rings, { screenIds: ['s_main'], seconds: 20, camera: 'cam_a', sound: false, kind: 'motion', priority: 5, label: '' }, t0, id);
  assert.deepEqual(out.skipped, []);
  assert.equal(rings.s_main.kind, 'motion');
  // a second motion (same priority) replaces and extends
  out = ringScreens(rings, { screenIds: ['s_main'], seconds: 20, camera: 'cam_b', sound: false, kind: 'motion', priority: 5, label: 'Drive' }, t0 + 10_000, id);
  assert.equal(out.rings[0].id, 'd_1');
  assert.equal(rings.s_main.camera, 'cam_b');
  assert.equal(rings.s_main.label, 'Drive');
  assert.equal(rings.s_main.expiresAt, '2026-10-11T10:00:30.000Z');
  // the doorbell (10) takes over the same overlay: camera, kind, sound and label follow it
  out = ringScreens(rings, { screenIds: ['s_main', 's_kitchen'], seconds: 60, camera: 'camera.door', sound: true }, t0 + 12_000, id);
  assert.deepEqual(out.skipped, []);
  assert.equal(rings.s_main.id, 'd_1');
  assert.deepEqual([rings.s_main.kind, rings.s_main.priority, rings.s_main.camera, rings.s_main.sound, rings.s_main.label], ['ring', 10, 'camera.door', true, '']);
  // a motion alert now is skipped on both screens, nothing changes
  const before = JSON.stringify(rings);
  out = ringScreens(rings, { screenIds: ['s_main', 's_kitchen'], seconds: 20, camera: 'cam_a', sound: false, kind: 'motion', priority: 5 }, t0 + 20_000, id);
  assert.deepEqual(out, { rings: [], skipped: ['s_main', 's_kitchen'] });
  assert.equal(JSON.stringify(rings), before);
  // a motion alert with a higher priority than the ring does replace it
  out = ringScreens(rings, { screenIds: ['s_kitchen'], seconds: 20, camera: 'cam_a', sound: false, kind: 'motion', priority: 80 }, t0 + 21_000, id);
  assert.equal(out.rings.length, 1);
  assert.equal(rings.s_kitchen.kind, 'motion');
  // ring() (what Marco Cloud calls) without the new fields: a plain doorbell ring, as before
  assert.equal(ring({}, { screenIds: ['s_main'], seconds: 10, camera: '', sound: true }, t0, id)[0].kind, 'ring');
  // a ring stored before #62 (no kind, no priority) counts as a doorbell ring of priority 10
  const old = { s_main: { id: 'd_old', screenId: 's_main', camera: '', sound: true, startedAt: new Date(t0).toISOString(), updatedAt: new Date(t0).toISOString(), expiresAt: new Date(t0 + 60_000).toISOString(), rings: 1 } };
  assert.deepEqual(ringScreens(old, { screenIds: ['s_main'], seconds: 20, kind: 'motion' }, t0 + 1000, id).skipped, ['s_main']);
  assert.equal(ringPayload(old.s_main).kind, undefined, 'a ring: no kind, as before');

  // dismiss by kind: only that kind ends
  assert.deepEqual(dismiss(rings, [], t0 + 22_000, 'motion').map((r) => r.screenId), ['s_kitchen']);
  assert.deepEqual(Object.keys(rings), ['s_main']);
  assert.deepEqual(dismiss(rings, [], t0 + 22_000, 'motion'), []);
  assert.deepEqual(dismiss(rings, [], t0 + 22_000).map((r) => r.screenId), ['s_main']);

  // payload: kind and label, the camera's name for motion, never the camera itself
  const m = ringScreens({}, { screenIds: ['s_main'], seconds: 20, camera: 'cam_a', kind: 'motion' }, t0, id).rings[0];
  let p = ringPayload(m, { camName: 'Garden' });
  assert.equal(p.kind, 'motion');
  assert.equal(p.label, 'Garden');
  assert.equal(JSON.stringify(p).includes('cam_a'), false);
  assert.equal(ringPayload(m).label, undefined, 'no name, no label');
  p = ringPayload({ ...m, label: 'Drive' }, { camName: 'Garden' });
  assert.equal(p.label, 'Drive', "the request's label wins");
  assert.equal(ringPayload({ ...m, kind: 'ring' }, { camName: 'Garden' }).label, undefined, 'a doorbell ring is not labelled with the camera');
  // priority: only when not its kind's default
  assert.equal(p.priority, undefined);
  assert.equal(ringPayload({ ...m, priority: 80 }).priority, 80);
  assert.equal(ringPayload({ ...m, kind: 'ring', priority: 5 }).priority, 5);
  assert.equal(ringPayload({ ...m, kind: 'ring', priority: 10 }).priority, undefined);
  // labels are cut by characters, never inside one (an emoji is two UTF-16 units)
  const name = ringPayload(m, { camName: '📷'.repeat(45) }).label;
  assert.equal([...name].length, 40);
  assert.equal(name, '📷'.repeat(40));
  assert.equal(sanitizeDoorbell({ label: '📷'.repeat(40) }, settings, resolve).value.label, '📷'.repeat(40), '40 emoji are 40 characters');
});

test('sanitizeDoorbell with opts.motion false (a server that does not pass the new fields on yet): refused', () => {
  const cfg = cfgLike();
  const resolve = (keys) => resolveScreenList(cfg, keys);
  const settings = { camera: '', seconds: 60, screenIds: [], sound: true };
  for (const f of [{ kind: 'motion' }, { kind: 'ring' }, { priority: 50 }, { label: 'x' }, { action: 'dismiss', kind: 'motion' }]) {
    const r = sanitizeDoorbell(f, settings, resolve, { motion: false });
    assert.equal(r.ok, false, JSON.stringify(f));
    const field = Object.keys(f).find((k) => k !== 'action');
    assert.deepEqual(r.details, [{ path: field, message: 'not available on this server' }]);
  }
  const ok = sanitizeDoorbell({ action: 'dismiss', seconds: 30 }, settings, resolve, { motion: false });
  assert.equal(ok.ok, true, 'the fields of before still work');
  assert.equal(ok.value.kindGiven, false);
  assert.equal(sanitizeDoorbell({ kind: 'motion' }, settings, resolve, {}).ok, true, 'on by default');
});

test('in a window (#85): the setting of each kind, what a request may change, and the servers that cannot', () => {
  const resolve = (keys) => resolveScreenList(cfgLike(), keys);
  const settings = { camera: '', seconds: 60, screenIds: [], sound: true, view: { motion: 'window' }, corner: 'tl' };
  const look = (body, s = settings) => { const { view, corner } = sanitizeDoorbell(body, s, resolve).value; return [view, corner]; };
  assert.deepEqual(look({}), ['full', 'tl'], 'a ring stays full screen');
  assert.deepEqual(look({ kind: 'motion' }), ['window', 'tl']);
  assert.deepEqual(look({ kind: 'motion' }, { camera: '' }), ['full', 'br'], 'settings from before');
  assert.deepEqual(look({ kind: 'motion', view: 'full' }), ['full', 'tl']);
  assert.deepEqual(look({ view: 'window', corner: 'tr' }), ['window', 'tr']);
  for (const [f, bad] of [['view', 'small'], ['view', ''], ['view', true], ['corner', 'middle'], ['corner', 1]]) {
    assert.deepEqual(sanitizeDoorbell({ [f]: bad }, settings, resolve).details?.map((d) => d.path), [f], `${f}: ${bad}`);
  }
  for (const opts of [{ view: false }, { motion: false }]) {
    assert.deepEqual(sanitizeDoorbell({ view: 'window', corner: 'tl' }, settings, resolve, opts).details, ['view', 'corner'].map((path) => ({ path, message: 'not available on this server' })));
  }
  // … and a config that asks for windows does not give them one
  const all = { ...settings, view: { ring: 'window', motion: 'window' } };
  for (const [body, opts] of [[{}, { view: false }], [{ kind: 'motion' }, { view: false }], [{}, { motion: false }]]) {
    const r = sanitizeDoorbell(body, all, resolve, opts);
    assert.deepEqual([r.ok, r.value?.view, r.value?.corner], [true, 'full', 'br'], JSON.stringify([body, opts]));
  }

  // the size follows the latest alert, on the same overlay; a full screen one is sent as before
  const rings = {};
  const t0 = Date.parse('2026-10-11T10:00:00Z');
  const on = (req) => ringPayload(ringScreens(rings, { screenIds: ['s_main'], seconds: 60, ...req }, t0).rings[0]);
  const motion = on({ kind: 'motion', view: 'window', corner: 'tl' });
  assert.deepEqual([motion.view, motion.corner], ['window', 'tl']);
  const bell = on({ kind: 'ring' });
  assert.equal(bell.id, motion.id);
  assert.equal('view' in bell || 'corner' in bell, false);
  assert.equal('corner' in on({ view: 'window' }), false, 'bottom right is the default');
});

test('targetScreens and frameType', () => {
  const cfg = cfgLike();
  assert.deepEqual(targetScreens(cfg, []), ['s_main', 's_kitchen']);
  assert.deepEqual(targetScreens(cfg, ['s_kitchen', 's_gone']), ['s_kitchen']);
  assert.equal(frameType('image/jpeg; charset=binary'), 'image/jpeg');
  assert.equal(frameType('IMAGE/JPG'), 'image/jpeg');
  assert.equal(frameType('image/png'), 'image/png');
  assert.equal(frameType('text/html'), '');
  assert.equal(frameType('image/svg+xml'), '', 'no SVG (scripts)');
  assert.equal(frameType(undefined), '');
});

test('config: homeassistant.doorbell validation and deleted screens', () => {
  const c = cfgLike();
  let v = validateConfig(c);
  assert.equal(v.ok, true);
  assert.deepEqual(v.value.homeassistant.doorbell, { camera: '', seconds: 60, screenIds: [], sound: true });
  c.homeassistant.doorbell = { camera: 'camera.front_door', seconds: 120, screenIds: ['s_kitchen'], sound: false };
  v = validateConfig(c);
  assert.equal(v.ok, true);
  assert.deepEqual(v.value.homeassistant.doorbell, c.homeassistant.doorbell);
  for (const [k, bad] of [['camera', 'sensor.door'], ['seconds', 5], ['seconds', 301], ['sound', 'yes']]) {
    const x = cfgLike();
    x.homeassistant.doorbell = { ...c.homeassistant.doorbell, [k]: bad };
    const r = validateConfig(x);
    assert.equal(r.ok, false, `${k}=${bad}`);
    assert.ok(r.errors.some((e) => e.path === `homeassistant.doorbell.${k}`), k);
  }
  // #85: only what is not the default is kept
  const view = (more) => {
    const x = cfgLike();
    Object.assign(x.homeassistant.doorbell, more);
    return validateConfig(x);
  };
  assert.deepEqual(view({ view: { ring: 'full', motion: 'window' }, corner: 'tr' }).value.homeassistant.doorbell, { camera: '', seconds: 60, screenIds: [], sound: true, view: { motion: 'window' }, corner: 'tr' });
  assert.deepEqual(view({ view: { ring: 'full', motion: 'full' }, corner: 'br' }).value.homeassistant.doorbell, { camera: '', seconds: 60, screenIds: [], sound: true });
  for (const [more, at] of [[{ view: 'window' }, 'view'], [{ view: { ring: 'big' } }, 'view.ring'], [{ corner: 'top' }, 'corner']]) {
    const r = view(more);
    assert.deepEqual(r.errors.map((e) => e.path), [`homeassistant.doorbell.${at}`]);
  }
  // the only chosen screen was deleted: the default screen, never "every screen"
  const gone = cfgLike();
  gone.homeassistant.doorbell = { camera: '', seconds: 60, screenIds: ['s_kitchen'], sound: true };
  gone.screens = gone.screens.filter((s) => s.id !== 's_kitchen');
  assert.deepEqual(validateConfig(gone).value.homeassistant.doorbell.screenIds, ['s_main']);
  // configs saved before the doorbell existed get the defaults
  const old = cfgLike();
  delete old.homeassistant.doorbell;
  assert.deepEqual(validateConfig(old).value.homeassistant.doorbell.seconds, 60);
});

// ------------------------------------------------------------------------------------------------ app

const realFetch = globalThis.fetch;
const offlineFetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));

/** Fake Home Assistant: GET /api/camera_proxy/<entity> with the bearer token answers JPEG. */
async function fakeHa() {
  const hits = [];
  const state = { mode: 'ok', delay: 0 };
  const server = http.createServer((req, res) => {
    hits.push({ url: req.url, auth: req.headers.authorization });
    const send = () => {
      if (req.headers.authorization !== `Bearer ${HA_TOKEN}`) { res.writeHead(401); return res.end('unauthorized'); }
      if (!req.url.startsWith('/api/camera_proxy/camera.')) { res.writeHead(404); return res.end(); }
      if (state.mode === 'down') { res.writeHead(500); return res.end('boom'); }
      if (state.mode === 'html') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<script>alert(1)</script>'); }
      if (state.mode === 'huge') { res.writeHead(200, { 'content-type': 'image/jpeg', 'content-length': String(5 * 1024 * 1024) }); return res.end(); }
      res.writeHead(200, { 'content-type': 'image/jpeg', 'x-ha-secret': 'should-not-pass' });
      res.end(JPEG);
    };
    if (state.delay) setTimeout(send, state.delay); else send();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, hits, state, close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }) };
}

async function withServer(fn, { mode = 'private' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-doorbell-'));
  globalThis.fetch = offlineFetch;
  const ha = await fakeHa();
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = mode;
  c.screens.push(defaultScreenProfile({ id: 's_kitchen', slug: 'kitchen', name: 'Kitchen' }));
  c.homeassistant = { enabled: true, url: ha.url, doorbell: { camera: 'camera.front_door', seconds: 60, screenIds: [], sound: true } };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({
    passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false, homeassistant: { token: HA_TOKEN },
  }));
  store.initStore(dir);
  _resetDisplays();
  _resetAnnouncements();
  _resetPairing();
  _resetActivityThrottle();
  _resetDisplayAccess();
  _resetPoll();
  _resetDoorbell();
  _resetPrivacy();
  setServerVersion('0.5.0');
  await ensurePassword();
  syncDisplayKeys();
  const { token } = createToken('Home Assistant');
  const app = createApp({ version: '0.5.0', dist: path.join(dir, 'dist') });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, headers = {}, raw } = {}) => {
    const r = await realFetch(base + url, {
      method,
      headers: { ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buf.toString('utf8')); } catch { /* not json */ }
    return { status: r.status, json, buf, text: buf.toString('utf8'), headers: r.headers, setCookie: r.headers.getSetCookie?.() || [] };
  };
  const hook = (body, headers = {}) => call('POST', '/api/hooks/doorbell', { body, headers: { authorization: `Bearer ${token}`, ...headers } });
  const key = (slug) => listDisplayLinks().find((l) => l.slug === slug).key;
  const frame = (slug, n = 1) => call('GET', `/api/display/doorbell/frame?n=${n}`, { headers: slug ? { 'x-marco-key': key(slug) } : {} });
  const poll = async (slug, q = {}) => {
    const r = await call('GET', `/api/display/poll?${new URLSearchParams(q)}`, { headers: { 'x-marco-key': key(slug) } });
    assert.equal(r.status, 200, r.text);
    return r.json;
  };
  const login = async () => {
    const r = await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } });
    assert.equal(r.status, 200);
    return r.setCookie.map((x) => x.split(';')[0]).join('; ');
  };
  try {
    await fn({ call, hook, frame, poll, key, ha, login, token });
  } finally {
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    await ha.close();
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}

const noToken = (r) => {
  const all = r.text + JSON.stringify([...r.headers.entries()]);
  assert.equal(all.includes(HA_TOKEN), false, 'the Home Assistant token never reaches a display');
  assert.equal(all.includes('should-not-pass'), false, 'Home Assistant headers are not passed through');
};

test('hook: auth, validation, ring, extend, dismiss, activity', async () => {
  await withServer(async ({ call, hook, token }) => {
    assert.equal((await call('POST', '/api/hooks/doorbell', { body: {} })).status, 401);
    assert.equal((await call('POST', '/api/hooks/doorbell', { raw: 'ring', headers: { authorization: `Bearer ${token}`, 'content-type': 'text/plain' } })).status, 415);
    let r = await hook({ action: 'knock' });
    assert.equal(r.status, 400);
    assert.equal(r.json.details[0].path, 'action');
    r = await hook({ camera: '../../api/states' });
    assert.equal(r.status, 400, 'only camera.* entity ids');
    r = await hook({ screens: ['attic'] });
    assert.equal(r.status, 400);

    r = await hook({ action: 'ring', seconds: 30, screens: ['kitchen'] });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.ok, true);
    assert.equal(r.json.action, 'ring');
    assert.deepEqual(r.json.screens, ['kitchen']);
    const first = Date.parse(r.json.expiresAt);
    assert.ok(first > Date.now() + 25_000 && first <= Date.now() + 31_000);
    r = await hook({ seconds: 120, screens: ['kitchen'] });
    assert.ok(Date.parse(r.json.expiresAt) > first + 80_000, 'ringing again extends');
    // no screens = the configured ones (all here)
    r = await hook({});
    assert.deepEqual(r.json.screens.sort(), ['kitchen', 'living-room']);

    r = await hook({ action: 'dismiss', screens: ['kitchen'] });
    assert.deepEqual(r.json, { ok: true, action: 'dismiss', delivered: 0, screens: ['kitchen'] });
    r = await hook({ action: 'dismiss' });
    assert.deepEqual(r.json.screens, ['living-room'], 'dismiss without screens ends every ring');

    const log = listActivity({ type: 'display.doorbell' }).items;
    assert.equal(log.length, 5);
    assert.equal(log.at(-1).data.action, 'ring');
    assert.equal(log.at(-1).data.via, 'hook');
    assert.equal(log.at(-1).data.kind, 'ring');
    assert.equal(log.at(-1).actor, 'token:Home Assistant');
    assert.equal(log.at(-2).data.extended, true);
    assert.equal(log[0].data.action, 'dismiss');
  });
});

test('hook (#62): motion then ring replaces it; ring then motion is skipped; dismiss by kind', async () => {
  await withServer(async ({ hook, poll }) => {
    await poll('kitchen');
    let r = await hook({ kind: 'motion', screens: ['kitchen'], label: 'Garden' });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.kind, 'motion');
    assert.deepEqual(r.json.screens, ['kitchen']);
    assert.equal(r.json.skipped, undefined);
    const motionEnd = Date.parse(r.json.expiresAt);
    assert.ok(motionEnd <= Date.now() + 21_000, 'motion: 20 s by default');
    let cmds = (await poll('kitchen')).commands.filter((c) => c.type === 'doorbell');
    assert.equal(cmds.length, 1);
    assert.deepEqual([cmds[0].kind, cmds[0].label, cmds[0].sound], ['motion', 'Garden', false]);
    const id = cmds[0].id;

    r = await hook({ screens: ['kitchen'] });
    assert.equal(r.json.kind, 'ring');
    assert.deepEqual(r.json.screens, ['kitchen']);
    assert.equal(r.json.skipped, undefined, 'a ring replaces a motion alert');
    assert.ok(Date.parse(r.json.expiresAt) > motionEnd + 30_000, 'the time extends');
    cmds = (await poll('kitchen')).commands.filter((c) => c.type === 'doorbell');
    assert.equal(cmds.at(-1).id, id, 'the same overlay');
    assert.deepEqual([cmds.at(-1).kind, cmds.at(-1).label, cmds.at(-1).sound], [undefined, undefined, true], 'a ring: no kind');

    r = await hook({ kind: 'motion', screens: ['kitchen', 'living-room'] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.skipped, ['kitchen'], 'the ring stays');
    assert.deepEqual(r.json.screens, ['living-room']);
    assert.equal(r.json.delivered, 0);
    const log = listActivity({ type: 'display.doorbell' }).items;
    assert.equal(log[0].data.kind, 'motion');
    assert.deepEqual(log[0].data.skipped, ['kitchen']);

    r = await hook({ kind: 'motion', priority: 10, screens: ['kitchen'] });
    assert.deepEqual(r.json.screens, ['kitchen'], 'the same priority replaces');
    r = await hook({ screens: ['kitchen'], priority: 50 });
    assert.equal((await hook({ kind: 'motion', priority: 20, screens: ['kitchen'] })).json.skipped[0], 'kitchen');

    r = await hook({ kind: 'knock' });
    assert.equal(r.status, 400);
    assert.equal(r.json.details[0].path, 'kind');

    // dismiss with a kind ends only that kind
    r = await hook({ action: 'dismiss', kind: 'motion' });
    assert.deepEqual(r.json.screens, ['living-room']);
    r = await hook({ action: 'dismiss', kind: 'ring' });
    assert.deepEqual(r.json.screens, ['kitchen']);
    assert.equal(listActivity({ type: 'display.doorbell' }).items[0].data.kind, 'ring');
  });
});

test('hook (#85): view and corner win over the setting for that alert, and wrong ones are refused', async () => {
  await withServer(async ({ hook, poll }) => {
    const c = structuredClone(store.getConfig());
    c.homeassistant.doorbell.view = { motion: 'window' };
    store.saveConfig(c);
    await poll('kitchen');
    const last = async (body) => {
      assert.equal((await hook({ screens: ['kitchen'], ...body })).status, 200);
      const { view, corner } = (await poll('kitchen')).commands.filter((x) => x.type === 'doorbell').at(-1);
      return [view, corner];
    };
    assert.deepEqual(await last({ kind: 'motion' }), ['window', undefined]);
    assert.deepEqual(await last({ kind: 'motion', view: 'full' }), [undefined, undefined]);
    assert.deepEqual(await last({ kind: 'motion', corner: 'tl' }), ['window', 'tl']);
    assert.deepEqual(await last({}), [undefined, undefined], 'a ring: full screen, as set');
    assert.deepEqual(await last({ view: 'window' }), ['window', undefined]);
    const r = await hook({ view: 'tiny' });
    assert.equal(r.status, 400);
    assert.deepEqual(r.json.details, [{ path: 'view', message: 'must be full or window' }]);
  });
});

test('private mode: motion that names no screen stays off a private one and ends when it turns private; named motion and rings do not', async () => {
  await withServer(async ({ hook, frame, poll }) => {
    const priv = (mode) => applyPrivacy({ mode, screenIds: ['s_kitchen'], by: 'test' });
    const shows = async () => [(await frame('living-room')).status, (await frame('kitchen')).status];
    const ring = async (body) => (await hook(body)).json.screens.sort();
    const clear = () => hook({ action: 'dismiss' });
    priv('on');
    for (const body of [{ kind: 'motion' }, { kind: 'motion', screens: [] }]) {
      assert.deepEqual(await ring(body), ['living-room'], JSON.stringify(body));
      assert.deepEqual(await shows(), [200, 404]);
    }
    await clear();
    assert.deepEqual(await ring({ kind: 'motion', screens: ['kitchen'] }), ['kitchen'], 'named');
    assert.deepEqual(await shows(), [404, 200]);
    await clear();
    assert.deepEqual(await ring({}), ['kitchen', 'living-room'], 'a doorbell ring');
    await clear();

    // it turns private while they show
    for (const [body, stays] of [[{ kind: 'motion' }, false], [{ kind: 'motion', screens: ['kitchen', 'living-room'] }, true], [{}, true]]) {
      priv('off');
      assert.deepEqual(await ring(body), ['kitchen', 'living-room']);
      const { cursor } = await poll('kitchen');
      priv('on');
      assert.deepEqual(await shows(), [200, stays ? 200 : 404], JSON.stringify(body));
      const told = (await poll('kitchen', { cursor })).commands.some((c) => c.type === 'doorbell-end');
      assert.equal(told, !stays, 'the display is told');
      await clear();
    }

    // the same alert, asked for again for that screen in particular
    priv('off');
    await ring({ kind: 'motion' });
    await ring({ kind: 'motion', screens: ['kitchen'] });
    priv('on');
    assert.deepEqual(await shows(), [200, 200]);
  });
});

test('frame: refused without a ring, for another screen and with a bad key; served while ringing, token kept on the server', async () => {
  await withServer(async ({ hook, frame, ha, call }) => {
    let r = await frame('kitchen');
    assert.equal(r.status, 404);
    assert.equal(r.json.code, 'no_ring');
    assert.equal(ha.hits.length, 0, 'Home Assistant is not asked without a ring');
    assert.equal((await frame(null)).status, 401, 'private mode: a credential is required');
    assert.equal((await call('GET', '/api/display/doorbell/frame', { headers: { 'x-marco-key': '3f6c0a52-9d1e-4b7a-a2c4-0e5b8f1d2c37' } })).status, 403);

    await hook({ screens: ['kitchen'] });
    r = await frame('kitchen');
    assert.equal(r.status, 200, r.text);
    assert.equal(r.headers.get('content-type'), 'image/jpeg');
    assert.match(r.headers.get('cache-control'), /no-store/);
    assert.deepEqual(r.buf, JPEG);
    noToken(r);
    assert.equal(ha.hits[0].url, '/api/camera_proxy/camera.front_door');
    assert.equal(ha.hits[0].auth, `Bearer ${HA_TOKEN}`);

    r = await frame('living-room');
    assert.equal(r.status, 404, 'a screen that is not ringing gets nothing');
    noToken(r);

    // the display payload carries no camera id, Home Assistant address or token
    await hook({ action: 'dismiss' });
    assert.equal((await frame('kitchen')).status, 404, 'dismissed: no more frames');
  });
});

test('frame: shared between displays for a moment, camera override, failures', async () => {
  await withServer(async ({ hook, frame, ha }) => {
    await hook({ camera: 'camera.garden' });
    ha.state.delay = 80;
    const all = await Promise.all([frame('kitchen', 1), frame('living-room', 1), frame('kitchen', 2), frame('living-room', 2)]);
    assert.deepEqual(all.map((r) => r.status), [200, 200, 200, 200]);
    assert.equal(ha.hits.length, 1, 'one request to Home Assistant for four displays');
    assert.equal(ha.hits[0].url, '/api/camera_proxy/camera.garden');
    ha.state.delay = 0;
    await new Promise((r) => setTimeout(r, FRAME_CACHE_MS + 50));
    await frame('kitchen', 3);
    assert.equal(ha.hits.length, 2, 'a new frame after the cache time');

    for (const mode of ['down', 'html', 'huge']) {
      ha.state.mode = mode;
      await new Promise((r) => setTimeout(r, FRAME_CACHE_MS + 20));
      const r = await frame('kitchen', 9);
      assert.equal(r.status, 502, mode);
      assert.equal(r.json.code, 'camera_unavailable');
      noToken(r);
    }
  });
});

test('frame: no camera chosen, Home Assistant turned off', async () => {
  await withServer(async ({ hook, frame, login, call, poll }) => {
    const cookie = await login();
    const cfg = (await call('GET', '/api/admin/config', { headers: { cookie } })).json;
    cfg.homeassistant.doorbell.camera = '';
    const saved = await call('PUT', '/api/admin/config', { body: cfg, headers: { cookie } });
    assert.equal(saved.status, 200, saved.text);
    await hook({ screens: ['kitchen'] });
    const p = await poll('kitchen', { client: 'kiosk-k1' });
    assert.equal(p.commands.find((c) => c.type === 'doorbell').frames, false);
    assert.equal((await frame('kitchen')).json.code, 'no_camera');
    cfg.homeassistant.enabled = false;
    cfg.homeassistant.doorbell.camera = 'camera.front_door';
    const again = (await call('GET', '/api/admin/config', { headers: { cookie } })).json;
    again.homeassistant.enabled = false;
    assert.equal((await call('PUT', '/api/admin/config', { body: again, headers: { cookie } })).status, 200);
    await hook({ screens: ['kitchen'], camera: 'camera.front_door' });
    const r = await frame('kitchen');
    assert.equal(r.status, 503);
    assert.equal(r.json.code, 'homeassistant_off');
  });
});

test('delivery: poll reset and commands reach only the ringing screen, without secrets', async () => {
  await withServer(async ({ hook, poll }) => {
    const k0 = await poll('kitchen', { client: 'kiosk-k1' });
    const m0 = await poll('living-room', { client: 'kiosk-m1' });
    assert.equal(k0.doorbellId, null);
    await hook({ screens: ['kitchen'], seconds: 45 });
    const k1 = await poll('kitchen', { client: 'kiosk-k1', cursor: k0.cursor });
    const db = k1.commands.find((c) => c.type === 'doorbell');
    assert.ok(db, JSON.stringify(k1.commands));
    assert.deepEqual(Object.keys(db).sort(), ['expiresAt', 'frames', 'id', 'live', 'liveCam', 'refreshMs', 'screenId', 'sound', 'startedAt', 'type', 'updatedAt']);
    assert.equal(db.frames, true);
    const text = JSON.stringify(k1);
    for (const secret of [HA_TOKEN, 'camera.front_door', '127.0.0.1']) assert.equal(text.includes(secret), false, secret);
    const m1 = await poll('living-room', { client: 'kiosk-m1', cursor: m0.cursor });
    assert.equal(m1.commands.some((c) => c.type === 'doorbell'), false);
    // a display that starts now gets the ring in its reset
    const fresh = await poll('kitchen', { client: 'kiosk-k2' });
    assert.equal(fresh.doorbellId, db.id);
    assert.equal(fresh.commands.find((c) => c.type === 'doorbell').id, db.id);
    await hook({ action: 'dismiss' });
    const k2 = await poll('kitchen', { client: 'kiosk-k1', cursor: k1.cursor });
    assert.deepEqual(k2.commands.map((c) => [c.type, c.id]), [['doorbell-end', db.id]]);
    assert.equal((await poll('kitchen', { client: 'kiosk-k3' })).doorbellId, null);
  });
});

test('admin: the test button needs a session; health lists the features', async () => {
  await withServer(async ({ call, login }) => {
    const health = (await call('GET', '/api/health')).json;
    assert.equal(health.features.doorbell, true);
    assert.equal(health.features.doorbellLive, true);
    assert.equal((await call('POST', '/api/admin/doorbell', { body: {} })).status, 401);
    const cookie = await login();
    const r = await call('POST', '/api/admin/doorbell', { body: { action: 'ring', seconds: 20, screens: ['s_kitchen'] }, headers: { cookie } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.screens, ['kitchen']);
    assert.equal(listActivity({ type: 'display.doorbell' }).items[0].data.via, 'admin');
    assert.equal((await call('POST', '/api/admin/doorbell', { body: { action: 'dismiss' }, headers: { cookie } })).json.action, 'dismiss');
  });
});

test('open display access: frames only for LAN clients (loopback counts as LAN here)', async () => {
  await withServer(async ({ hook, call }) => {
    await hook({});
    const r = await call('GET', '/api/display/doorbell/frame?screen=kitchen');
    assert.equal(r.status, 200);
    noToken(r);
  }, { mode: 'open' });
});
