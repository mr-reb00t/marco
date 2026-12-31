// Marco's own cameras (#57): the pure core (addresses, the Cloud rule, what a display learns, credentials tied to an
// address), the config, and the real app with a fake camera (fakeCamera.js): one fetch shared by every screen, only
// the card's own camera, private screens, JPEG/PNG checked by their bytes, size and redirect limits, Basic and Digest
// sign-in with the stored password (never sent back), the Test button, MJPEG live shared by every viewer and closed
// when the last one leaves, and the doorbell with a Marco camera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { canvasDefaults, defaultCanvas, defaultItemStyle, projectCanvas, sanitizeCanvas } from '../core/canvasCore.js';
import { validateConfig } from '../core/validate.js';
import {
  cameraCredentials, cameraFetchUrl, cameraUrlError, credentialsStatus, displayCamera, go2rtcBase, go2rtcFrameUrl, isPrivateHost, pruneCameraSecrets, sanitizeCameras,
} from '../core/cameraCore.js';
import { resolveDoorbellCamera, ringPayload, sanitizeDoorbell } from '../core/doorbellCore.js';
import { exportSecrets, sanitizeImportedSecrets, mergeImport, IMPORT_SECTIONS } from '../core/backupsCore.js';
import { selfHostedFeatures } from '../capabilities.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetActivityThrottle } from '../activity.js';
import { _resetPairing } from '../pairing.js';
import {
  syncDisplayKeys, listDisplayLinks, _resetDisplayAccess, createDevice, updateDevice, revokeDevice, regenerateKey, onDisplayAccessConfig,
} from '../displayAccess.js';
import { _resetPoll } from '../pollHub.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetDoorbell, ringPayloadFor, runDoorbell } from '../doorbell.js';
import { _resetCameraRoutes } from '../routes/cameras.js';
import { collectGarbage } from './garbage.js';
import { _resetCameras, _setCameraLimits, cameraLiveStats, digestAuth, parseChallenge } from '../cameras.js';
import { MultipartReader, LIVE_BOUNDARY } from '../haCamera.js';
import { createToken } from '../tokens.js';
import { fakeCamera, FAKE_JPEG, FAKE_PNG, CAM_USER, CAM_PASS } from './fakeCamera.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 4000, what = 'condition') {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timeout waiting for ${what}`);
    await wait(15);
  }
}

// ------------------------------------------------------------------------------------------------ the core

test('cameraUrlError: http(s) only, no user:password, never metadata; the Cloud rule refuses private and http', () => {
  assert.equal(cameraUrlError('http://192.168.1.20/cgi-bin/snapshot.jpg'), null);
  assert.equal(cameraUrlError('rtsp://192.168.1.20:554/stream'), 'invalid URL');
  assert.equal(cameraUrlError('http://admin:pw@192.168.1.20/snap.jpg'), 'credentials not allowed in URL');
  assert.equal(cameraUrlError('http://169.254.169.254/latest/meta-data'), 'address not allowed');
  assert.equal(cameraUrlError('http://metadata.google.internal/'), 'address not allowed');
  assert.equal(cameraUrlError('javascript:alert(1)'), 'invalid URL');
  assert.equal(cameraUrlError('http://cam/x y'), 'invalid URL');
  const cloud = { lan: false };
  assert.equal(cameraUrlError('https://cams.example.com/front.jpg', cloud), null);
  assert.equal(cameraUrlError('http://cams.example.com/front.jpg', cloud), 'https required');
  for (const u of ['https://192.168.1.2/', 'https://10.1.2.3/', 'https://172.20.0.1/', 'https://127.0.0.1/', 'https://localhost/', 'https://[::1]/',
    'https://[fd12::1]/', 'https://[fe80::1]/', 'https://[::ffff:192.168.1.2]/', 'https://3232235778/', 'https://0x7f.1/', 'https://camera/',
    'https://nvr.local/', 'https://unifi.lan/', 'https://x.home.arpa/', 'https://100.100.1.1/', 'https://0.0.0.0/']) {
    assert.equal(cameraUrlError(u, cloud), 'private address', u);
  }
  assert.equal(isPrivateHost('8.8.8.8'), false);
  assert.equal(isPrivateHost('cams.example.com'), false);
});

test('sanitizeCameras: names, types, go2rtc streams, refresh 2..60, ids; Marco Cloud only takes public https snapshots', () => {
  const errs = [];
  const err = (p, m) => errs.push(`${p}: ${m}`);
  let n = 0;
  const newId = () => `cam_new${++n}`;
  const out = sanitizeCameras([
    { id: 'cam_front', name: ' Front door ', type: 'snapshot', url: 'http://192.168.1.20/snap.jpg', refreshSec: 1 },
    { id: 'cam_front', name: 'Copy', type: 'mjpeg', url: 'http://192.168.1.21/mjpg', refreshSec: 600 },
    { name: 'Door', type: 'go2rtc', url: 'http://192.168.1.5:1984/', stream: 'door' },
  ], err, { newId });
  assert.deepEqual(errs, []);
  assert.deepEqual(out.map((c) => [c.id, c.name, c.type, c.refreshSec]), [['cam_front', 'Front door', 'snapshot', 2], ['cam_new1', 'Copy', 'mjpeg', 60], ['cam_new2', 'Door', 'go2rtc', 5]]);
  assert.equal(out[2].stream, 'door');
  errs.length = 0;
  sanitizeCameras([{ id: 'cam_a', name: 'A', type: 'go2rtc', url: 'http://h:1984', stream: 'bad name!' }, { id: 'cam_b', name: 'B', type: 'rtsp', url: 'rtsp://x' }], err, { newId });
  assert.ok(errs.some((e) => e.startsWith('cameras[0].stream')));
  assert.ok(errs.some((e) => e.startsWith('cameras[1].type')));
  errs.length = 0;
  sanitizeCameras([
    { id: 'cam_a', name: 'A', type: 'mjpeg', url: 'https://cams.example.com/mjpg' },
    { id: 'cam_b', name: 'B', type: 'snapshot', url: 'https://192.168.1.20/snap.jpg' },
    { id: 'cam_c', name: 'C', type: 'snapshot', url: 'https://cams.example.com/c.jpg' },
  ], err, { lan: false, newId });
  assert.deepEqual(errs, ['cameras[0].type: not available on this server', 'cameras[1].url: private address']);
});

test('a password in the query is refused; empty user and password fields are filled in when the server fetches', () => {
  assert.equal(cameraUrlError('http://192.168.1.20/cgi-bin/api.cgi?cmd=Snap&channel=0&user=admin&password=secret'), 'password not allowed in URL');
  assert.equal(cameraUrlError('http://192.168.1.20/snapshot.cgi?usr=admin&PWD=x'), 'password not allowed in URL');
  assert.equal(cameraUrlError('https://cams.example.com/a.jpg?token=abc', { lan: false }), 'password not allowed in URL');
  assert.equal(cameraUrlError('http://192.168.1.20/cgi-bin/api.cgi?cmd=Snap&channel=0&user=admin&password='), null);
  const u = 'http://192.168.1.20/cgi-bin/api.cgi?cmd=Snap&channel=0&user=&password=';
  const creds = { username: 'admin', password: 'p&w d' };
  assert.equal(cameraFetchUrl(u, null), u);
  assert.equal(cameraFetchUrl(u, creds), 'http://192.168.1.20/cgi-bin/api.cgi?cmd=Snap&channel=0&user=admin&password=p%26w+d');
  assert.equal(cameraFetchUrl('http://192.168.1.20/snap.jpg?x=1&channel=', creds), 'http://192.168.1.20/snap.jpg?x=1&channel=', 'other fields untouched');
  assert.equal(cameraFetchUrl('http://192.168.1.20/snap.jpg', creds), 'http://192.168.1.20/snap.jpg');
});

test('what a display learns: never a camera address, not even go2rtc\'s', () => {
  const snap = { id: 'cam_a', name: 'Front', type: 'snapshot', url: 'http://192.168.1.20/snap.jpg?token=SECRET', refreshSec: 5 };
  assert.deepEqual(displayCamera(snap), { name: 'Front', type: 'snapshot', everySec: 5, live: false });
  const mj = { id: 'cam_b', name: 'Garden', type: 'mjpeg', url: 'http://192.168.1.21/mjpg', refreshSec: 3 };
  assert.deepEqual(displayCamera(mj), { name: 'Garden', type: 'mjpeg', everySec: 3, live: true });
  const g = { id: 'cam_c', name: 'Door', type: 'go2rtc', url: 'http://192.168.1.5:1984/stream.html', stream: 'door', refreshSec: 5 };
  assert.deepEqual(displayCamera(g), { name: 'Door', type: 'go2rtc', everySec: 5, live: true });
  assert.equal(go2rtcBase('http://h:1984/api/streams'), 'http://h:1984');
  assert.equal(go2rtcFrameUrl(g), 'http://192.168.1.5:1984/api/frame.jpeg?src=door');
});

test('credentials: only for the address they were saved for, never a password in the status, gone with the camera', () => {
  const cam = { id: 'cam_a', name: 'A', type: 'snapshot', url: 'http://192.168.1.20/snap.jpg' };
  const secrets = { cameras: { cam_a: { username: 'u', password: 'p', origin: 'http://192.168.1.20' }, cam_gone: { username: 'x', password: 'y', origin: 'http://h' } } };
  assert.deepEqual(cameraCredentials(secrets, cam), { username: 'u', password: 'p' });
  assert.equal(cameraCredentials(secrets, { ...cam, url: 'http://evil.example.com/snap.jpg' }), null, 'another address never gets them');
  assert.equal(cameraCredentials(secrets, { ...cam, url: 'https://192.168.1.20/snap.jpg' }), null, 'nor another scheme');
  const st = credentialsStatus(secrets, [cam, { ...cam, id: 'cam_b' }]);
  assert.deepEqual(st, { cam_a: { set: true, username: 'u', otherUrl: false } });
  assert.equal(JSON.stringify(st).includes('"p"'), false);
  assert.equal(pruneCameraSecrets(secrets, [cam]), true);
  assert.deepEqual(Object.keys(secrets.cameras), ['cam_a']);
  // backups: exported with their address, imported only when well formed
  const exp = exportSecrets(secrets);
  assert.deepEqual(exp.cameras, secrets.cameras);
  const imp = sanitizeImportedSecrets({ cameras: { cam_a: { username: 'u', password: 'p', origin: 'http://192.168.1.20' }, 'bad id': { username: 'u', password: 'p', origin: 'http://h' }, cam_b: { username: 'u', password: 'p', origin: 'not a url' } } });
  assert.deepEqual(Object.keys(imp.cameras), ['cam_a']);
  assert.ok(IMPORT_SECTIONS.includes('cameras'));
});

test('config: cameras validated, a card or the doorbell that names a deleted camera shows none, Cloud options', () => {
  const c = defaultConfig();
  c.cameras = [{ id: 'cam_front', name: 'Front', type: 'mjpeg', url: 'http://192.168.1.20/mjpg', refreshSec: 5 }];
  const s = c.screens[0];
  s.layout.preset = 'canvas';
  s.canvas = { ...defaultCanvas(), items: [
    { id: 'cv_a', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), camera: 'cam_front', entity: 'camera.x', mode: 'live' } },
    { id: 'cv_b', kind: 'ha.camera', pos: { zone: 'main', x: 6, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), camera: 'cam_gone' } },
  ] };
  c.homeassistant.doorbell.camera = 'cam_front';
  let v = validateConfig(structuredClone(c));
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  const [a, b] = v.value.screens[0].canvas.items;
  assert.equal(a.props.camera, 'cam_front');
  assert.equal(a.props.entity, '', 'a Marco camera has no entity');
  assert.equal(a.props.mode, 'live');
  assert.equal('camera' in b.props, false, 'a deleted camera is none');
  assert.equal(v.value.homeassistant.doorbell.camera, 'cam_front');
  // a snapshot camera has no live picture
  c.cameras[0].type = 'snapshot';
  v = validateConfig(structuredClone(c));
  assert.equal(v.value.screens[0].canvas.items[0].props.mode, 'snapshot');
  // the camera deleted: the doorbell has none
  const c2 = structuredClone(c);
  c2.cameras = [];
  assert.equal(validateConfig(c2).value.homeassistant.doorbell.camera, '');
  // a server without cameras refuses them; Marco Cloud: snapshots on public https only, no Home Assistant cameras
  assert.equal(validateConfig(structuredClone(c), { cameras: false }).ok, false);
  const cloud = structuredClone(c);
  cloud.cameras = [{ id: 'cam_front', name: 'Front', type: 'snapshot', url: 'https://cams.example.com/front.jpg', refreshSec: 10 }];
  assert.equal(validateConfig(structuredClone(cloud), { camerasLan: false, haCameras: false }).ok, true);
  cloud.screens[0].canvas.items[1].props = { ...canvasDefaults('ha.camera'), entity: 'camera.porch' };
  const vc = validateConfig(structuredClone(cloud), { camerasLan: false, haCameras: false });
  assert.ok(vc.errors.some((e) => e.message === 'not available on this server'));
  // the imported screens bring their cameras along
  const cur = validateConfig(defaultConfig()).value;
  assert.deepEqual(mergeImport(cur, v.value, ['screens']).cameras, v.value.cameras);
});

test('projectCanvas: the card gets the camera name and type, no address; private screens get none', () => {
  const cams = [{ id: 'cam_s', name: 'Gate', type: 'snapshot', url: 'http://192.168.1.20/snap.jpg?key=SECRETKEY', refreshSec: 4 }];
  const raw = { ...defaultCanvas(), items: [{ id: 'cv_a', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), camera: 'cam_s' } }] };
  const errs = [];
  const canvas = sanitizeCanvas({ err: (p, m) => errs.push(`${p} ${m}`), warn: () => {} }, 'canvas', raw, { cameras: new Map(cams.map((x) => [x.id, x])) });
  assert.deepEqual(errs, []);
  const screen = { layout: { preset: 'canvas' }, canvas };
  const out = projectCanvas(screen, { cameras: cams, haOff: true });
  const it = out.items[0];
  assert.deepEqual(it.props.cam, { name: 'Gate', type: 'snapshot', everySec: 4, live: false });
  assert.equal(JSON.stringify(out).includes('SECRETKEY'), false);
  assert.equal(JSON.stringify(out).includes('192.168'), false);
  assert.equal(out.haOff, undefined, 'a Marco camera needs no Home Assistant');
  assert.equal(projectCanvas(screen, { cameras: cams, isPrivate: true }).items[0].disabled, 'privacy');
  assert.equal(projectCanvas(screen, { cameras: [] }).items[0].props.camera, '', 'a camera that is gone');
});

test('doorbell: the webhook names a camera id (a known one), never an address', () => {
  const resolve = () => ({ ids: [] });
  const ids = new Set(['cam_door']);
  assert.equal(sanitizeDoorbell({ camera: 'cam_door' }, {}, resolve, { cameraIds: ids }).value.camera, 'cam_door');
  assert.equal(sanitizeDoorbell({ camera: 'camera.front' }, {}, resolve, { cameraIds: ids }).value.camera, 'camera.front');
  assert.equal(sanitizeDoorbell({ camera: 'cam_other' }, {}, resolve, { cameraIds: ids }).ok, false);
  assert.equal(sanitizeDoorbell({ camera: 'http://192.168.1.1/snap.jpg' }, {}, resolve, { cameraIds: ids }).ok, false);
});

test('Digest: the answer RFC 7616 asks for, challenges read with quotes and commas', () => {
  const ch = parseChallenge('Digest realm="Login to \\"cam\\"", qop="auth,auth-int", nonce="n1", opaque="o, x", algorithm=MD5');
  assert.equal(ch.scheme, 'digest');
  assert.equal(ch.realm, 'Login to "cam"');
  assert.equal(ch.opaque, 'o, x');
  // RFC 2617's own example
  const h = digestAuth({ username: 'Mufasa', password: 'Circle Of Life' }, { realm: 'testrealm@host.com', nonce: 'dcd98b7102dd2f0e8b11d0f600bfb0c093', qop: 'auth', opaque: '5ccc069c403ebaf9f0171e9517f40e41' }, 'GET', '/dir/index.html', 1, '0a4f113b');
  assert.match(h, /response="6629fae49393a05397450978507c4ef1"/);
  assert.match(h, /nc=00000001/);
});

test('capabilities: self-hosted has every camera type', () => {
  const f = selfHostedFeatures();
  assert.equal(f.cameras, true);
  assert.equal(f.camerasLan, true);
});
test('doorbell: the webhook names a Marco camera by its name too (any case, spaces at the ends), an unknown one is explained', () => {
  const resolve = () => ({ ids: [] });
  const cameras = [{ id: 'cam_door', name: 'Front door', type: 'go2rtc', url: 'http://192.168.1.5:1984', stream: 'door' }, { id: 'cam_yard', name: 'Yard', type: 'snapshot', url: 'http://192.168.1.6/s.jpg' }];
  const opts = { cameras };
  assert.equal(sanitizeDoorbell({ camera: 'cam_door' }, {}, resolve, opts).value.camera, 'cam_door');
  assert.equal(sanitizeDoorbell({ camera: ' front DOOR ' }, {}, resolve, opts).value.camera, 'cam_door');
  assert.equal(sanitizeDoorbell({ camera: 'yard' }, {}, resolve, opts).value.camera, 'cam_yard');
  assert.equal(sanitizeDoorbell({ camera: 'camera.front' }, {}, resolve, opts).value.camera, 'camera.front', 'Home Assistant entities still work');
  const bad = sanitizeDoorbell({ action: 'ring', seconds: 60, camera: 'cam_cameraname' }, {}, resolve, opts);
  assert.equal(bad.ok, false);
  const msg = bad.details.find((d) => d.path === 'camera').message;
  assert.match(msg, /unknown camera/);
  assert.match(msg, /cam_door \(Front door\)/);
  assert.match(msg, /cam_yard \(Yard\)/);
  assert.equal(msg.includes('192.168'), false, 'no address in the error');
  assert.equal(msg.includes('cam_cameraname'), false, 'what was sent is not echoed');
  // two cameras with the same name: by id only
  const twice = [...cameras, { id: 'cam_door2', name: 'front door', type: 'snapshot', url: 'http://192.168.1.7/s.jpg' }];
  assert.match(sanitizeDoorbell({ camera: 'Front door' }, {}, resolve, { cameras: twice }).details[0].message, /cam_door, cam_door2/);
  // no Marco cameras at all, a value that is not a string, one too long
  assert.match(resolveDoorbellCamera('Front', { cameras: [] }).error, /no Marco cameras/);
  assert.ok(resolveDoorbellCamera(42, opts).error);
  assert.ok(resolveDoorbellCamera('x'.repeat(300), opts).error);
  // the older option (ids only) still takes the ids
  assert.equal(resolveDoorbellCamera('cam_door', { cameraIds: new Set(['cam_door']) }).camera, 'cam_door');
  assert.match(resolveDoorbellCamera('Front door', { cameraIds: new Set(['cam_door']) }).error, /cam_door/);
});

test('ringPayload: `live` only for a camera that moves and has frames (Marco Cloud never passes it)', () => {
  const r = { id: 'd_1', screenId: 's', camera: 'cam_x', sound: true, startedAt: 'a', updatedAt: 'a', expiresAt: 'b' };
  assert.equal(ringPayload(r).live, undefined);
  assert.equal(ringPayload(r, { live: 'mjpeg' }).live, 'mjpeg');
  assert.equal(ringPayload(r, { live: 'mjpeg', liveCam: 'cam_x' }).liveCam, 'cam_x');
  assert.equal(ringPayload(r, { liveCam: 'cam_x' }).liveCam, undefined, 'only with live');
  assert.equal(ringPayload(r, { live: 'go2rtc' }).live, 'go2rtc');
  assert.equal(ringPayload(r, { live: 'snapshot' }).live, undefined);
  assert.equal(ringPayload(r, { frames: false, live: 'mjpeg' }).live, undefined);
});

// ------------------------------------------------------------------------------------------------ the app

const realFetch = globalThis.fetch;
// nothing leaves the machine: only the fake camera and the app on 127.0.0.1
const offlineFetch = (url, opts) => (/^https?:\/\/(127\.0\.0\.1|localhost)[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));

const M = (x, y, size) => ({ zone: 'main', x, y, size });
const item = (id, pos, props = {}) => ({ id, kind: 'ha.camera', pos, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), ...props } });

async function withApp(fn, { mutate = () => {}, secrets = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-cams-'));
  globalThis.fetch = offlineFetch;
  const cam = await fakeCamera();
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'private';
  c.cameras = [
    { id: 'cam_front', name: 'Front', type: 'snapshot', url: `${cam.url}/snap.jpg`, refreshSec: 2 },
    { id: 'cam_garden', name: 'Garden', type: 'mjpeg', url: `${cam.url}/mjpeg`, refreshSec: 5 },
    { id: 'cam_door', name: 'Door', type: 'go2rtc', url: cam.url, stream: 'door', refreshSec: 5 },
    { id: 'cam_basic', name: 'Basic', type: 'snapshot', url: `${cam.url}/basic.jpg`, refreshSec: 2 },
    { id: 'cam_digest', name: 'Digest', type: 'snapshot', url: `${cam.url}/digest.jpg`, refreshSec: 2 },
    { id: 'cam_svg', name: 'Svg', type: 'snapshot', url: `${cam.url}/svg`, refreshSec: 2 },
    { id: 'cam_lies', name: 'Lies', type: 'snapshot', url: `${cam.url}/lies.jpg`, refreshSec: 2 },
    { id: 'cam_big', name: 'Big', type: 'snapshot', url: `${cam.url}/big.jpg`, refreshSec: 2 },
    { id: 'cam_redir', name: 'Redir', type: 'snapshot', url: `${cam.url}/redirect-other`, refreshSec: 2 },
    { id: 'cam_same', name: 'Same', type: 'snapshot', url: `${cam.url}/redirect-same`, refreshSec: 2 },
  ];
  const main = c.screens[0];
  main.layout.preset = 'canvas';
  // at most four Cámara cards per screen: the odd cameras are on screens of their own
  const cards = (ids) => ({
    ...defaultCanvas(),
    items: ids.map((k, i) => item(`cv_${k.padEnd(8, '0')}`, M((i % 2) * 12, Math.floor(i / 2) * 8, 'l'), { camera: `cam_${k}`, ...(k === 'garden' ? { mode: 'live' } : {}) })),
  });
  main.canvas = cards(['front', 'garden', 'door', 'basic']);
  const hall = defaultScreenProfile({ id: 's_hall', slug: 'hall', name: 'Hall' });
  hall.layout.preset = 'canvas';
  hall.canvas = { ...defaultCanvas(), items: [item('cv_hall0001', M(0, 0, 'l'), { camera: 'cam_front' }), item('cv_hall0002', M(12, 0, 'l'), { camera: 'cam_garden', mode: 'live' })] };
  const odd = defaultScreenProfile({ id: 's_odd', slug: 'odd', name: 'Odd' });
  odd.layout.preset = 'canvas';
  odd.canvas = cards(['digest', 'svg', 'lies', 'big']);
  const odd2 = defaultScreenProfile({ id: 's_odd2', slug: 'odd2', name: 'Odd 2' });
  odd2.layout.preset = 'canvas';
  odd2.canvas = cards(['redir', 'same']);
  c.screens.push(hall, odd, odd2);
  mutate(c, cam);
  const v = validateConfig(c);
  if (!v.ok) await cam.close();
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false, ...secrets }));
  store.initStore(dir);
  _resetDisplays();
  _resetPairing();
  _resetActivityThrottle();
  _resetDisplayAccess();
  _resetPoll();
  _resetPrivacy?.();
  _resetDoorbell();
  _resetCameras();
  _resetCameraRoutes();
  _setCameraLimits();
  setServerVersion('0.5.0');
  await ensurePassword();
  syncDisplayKeys();
  const app = createApp({ version: '0.5.0', dist: path.join(dir, 'dist') });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const bodies = [];
  const call = async (method, url, { body, headers = {} } = {}) => {
    const r = await realFetch(base + url, {
      method,
      headers: { ...headers, ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const buf = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buf.toString('utf8')); } catch { /* not json */ }
    // what a display gets, and what the admin gets back except its own config (which holds the addresses by design)
    if (!url.startsWith('/api/admin/config')) bodies.push(buf.toString('latin1') + JSON.stringify([...r.headers.entries()]));
    return { status: r.status, json, buf, text: buf.toString('utf8'), headers: r.headers, setCookie: r.headers.getSetCookie?.() || [] };
  };
  const key = (slug) => listDisplayLinks().find((l) => l.slug === (slug === 'main' ? store.getConfig().screens[0].slug : slug)).key;
  const display = (url, slug = 'main', headers = {}) => call('GET', url, { headers: { 'x-marco-key': key(slug), ...headers } });
  const login = async () => {
    const r = await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } });
    assert.equal(r.status, 200);
    return r.setCookie.map((x) => x.split(';')[0]).join('; ');
  };
  // (`cred`: another credential than the link of `slug`; null: none)
  const live = async (itemId, slug = 'main', cred = key(slug)) => {
    const ctl = new AbortController();
    // (a path: the doorbell's live picture)
    const url = itemId.startsWith('/') ? itemId : `/api/display/camera/${itemId}/live`;
    const r = await realFetch(`${base}${url}`, { headers: cred ? { 'x-marco-key': cred } : {}, signal: ctl.signal });
    const out = { status: r.status, headers: r.headers, parts: [], ended: false, close: () => ctl.abort() };
    if (r.status !== 200) {
      out.json = await r.json().catch(() => null);
      return out;
    }
    const reader = new MultipartReader(LIVE_BOUNDARY, { onPart: (p) => out.parts.push(p), onError: () => undefined, maxPart: 4 * 1024 * 1024 });
    const rd = r.body.getReader();
    void (async () => {
      try {
        for (;;) {
          const { done, value } = await rd.read();
          if (done) break;
          bodies.push(Buffer.from(value).toString('latin1'));
          reader.push(Buffer.from(value));
        }
      } catch { /* aborted */ }
      out.ended = true;
    })();
    return out;
  };
  try {
    await fn({ call, display, key, login, cam, base, live });
    for (const b of bodies) {
      assert.equal(b.includes(CAM_PASS), false, 'a camera password was sent back');
      assert.equal(b.includes('should-not-pass'), false, "a camera's header was passed on");
      assert.equal(b.includes('<svg'), false, 'SVG was served');
      assert.equal(b.includes('<script>'), false, 'a page was served as a picture');
    }
  } finally {
    _setCameraLimits();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    await cam.close();
    _resetCameras();
    _resetDoorbell();
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}

test('snapshot: the card of that screen only, one fetch for every screen, refreshed after its interval', async () => {
  await withApp(async ({ call, display, cam }) => {
    assert.equal((await call('GET', '/api/display/camera/cv_front000')).status, 401, 'a credential is needed');
    const cfg = (await display('/api/display/config')).json;
    const card = cfg.canvas.items.find((i) => i.id === 'cv_front000');
    assert.deepEqual(card.props.cam, { name: 'Front', type: 'snapshot', everySec: 2, live: false });
    for (const a of ['/snap.jpg', '/mjpeg', '/basic.jpg']) assert.equal(JSON.stringify(cfg).includes(a), false, 'no snapshot or MJPEG address in the display config');
    const go = cfg.canvas.items.find((i) => i.id === 'cv_door0000');
    assert.equal(go.props.cam.go2rtc, undefined, 'go2rtc: asked right before playing, never in the config');

    const [a, b, c] = await Promise.all([display('/api/display/camera/cv_front000'), display('/api/display/camera/cv_front000'), display('/api/display/camera/cv_hall0001', 'hall')]);
    for (const r of [a, b, c]) {
      assert.equal(r.status, 200, r.text);
      assert.equal(r.headers.get('content-type'), 'image/jpeg');
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.match(r.headers.get('cache-control'), /no-store/);
      assert.deepEqual(r.buf, FAKE_JPEG);
    }
    assert.equal(cam.count('/snap.jpg'), 1, 'one fetch for three displays of two screens');
    await display('/api/display/camera/cv_front000');
    assert.equal(cam.count('/snap.jpg'), 1, 'still fresh');
    await wait(1800);
    await display('/api/display/camera/cv_front000');
    assert.equal(cam.count('/snap.jpg'), 2, 'a new one after the camera interval');
    // another screen's card, a card id that is not a camera, nonsense
    assert.equal((await display('/api/display/camera/cv_hall0001')).status, 404);
    assert.equal((await display('/api/display/camera/..%2F..%2Fsnap.jpg')).status, 404);
    assert.equal((await display('/api/display/camera/cv_front000?url=http://169.254.169.254/')).status, 200, 'a query never changes what is fetched');
    assert.equal(cam.hits.every((h) => !h.search.includes('169.254')), true);
    // go2rtc: its still picture
    const g = await display('/api/display/camera/cv_door0000');
    assert.equal(g.status, 200);
    assert.equal(cam.hits.find((h) => h.path === '/api/frame.jpeg').search, '?src=door');
    // MJPEG: the first picture of the stream, and the stream closed again
    const m = await display('/api/display/camera/cv_garden00');
    assert.equal(m.status, 200);
    assert.deepEqual(m.buf, FAKE_JPEG);
    await until(() => cam.state.mjpegClients === 0, 2000, 'the stream closed');
  });
});

test('what a camera sends is checked: no SVG, no type that lies, no picture too large, no redirect elsewhere', async () => {
  await withApp(async ({ display, cam }) => {
    for (const id of ['svg', 'lies', 'big', 'redir']) {
      const r = await display(`/api/display/camera/cv_${id.padEnd(8, '0')}`, id === 'redir' ? 'odd2' : 'odd');
      assert.equal(r.status, 502, id);
      assert.equal(r.headers.get('content-type').startsWith('application/json'), true);
    }
    assert.equal(cam.hits.filter((h) => h.path === '/snap.jpg').length, 0, 'the redirect to another address was not followed');
    // the same address: followed
    const s = await display('/api/display/camera/cv_same0000', 'odd2');
    assert.equal(s.status, 200);
    // a failure is answered from memory for a moment
    const n = cam.count('/svg');
    await display('/api/display/camera/cv_svg00000', 'odd');
    assert.equal(cam.count('/svg'), n);
  });
});

test('private screens and hidden cards get no picture; the home network rule', async () => {
  await withApp(async ({ call, display, login }) => {
    const cookie = await login();
    const p = await call('POST', '/api/admin/privacy', { body: { mode: 'on', screens: [store.getConfig().screens[0].id] }, headers: { cookie } });
    assert.equal(p.status, 200, p.text);
    assert.equal((await display('/api/display/camera/cv_front000')).status, 403);
    const cfg = (await display('/api/display/config')).json;
    assert.ok(cfg.canvas.items.every((i) => i.disabled === 'privacy'));
    assert.equal((await display('/api/display/camera/cv_hall0001', 'hall')).status, 200, 'the other screen is not private');
    // from outside the home network (a proxy that says so): refused while the rule is on
    const out = await display('/api/display/camera/cv_hall0001', 'hall', { 'x-forwarded-for': '8.8.8.8' });
    assert.ok([200, 403].includes(out.status));
  });
});

test('credentials: write-only, Basic and Digest when the camera asks, tied to the address', async () => {
  await withApp(async ({ call, display, login, cam }) => {
    assert.equal((await display('/api/display/camera/cv_basic000')).status, 502, 'no credentials yet');
    const cookie = await login();
    assert.equal((await call('PUT', '/api/admin/cameras/cam_basic/credentials', { body: { username: CAM_USER, password: CAM_PASS } })).status, 401, 'admin only');
    assert.equal((await call('PUT', '/api/admin/cameras/cam_nope/credentials', { body: { username: 'a', password: 'b' }, headers: { cookie } })).status, 404);
    for (const id of ['cam_basic', 'cam_digest']) {
      const r = await call('PUT', `/api/admin/cameras/${id}/credentials`, { body: { username: CAM_USER, password: CAM_PASS }, headers: { cookie } });
      assert.equal(r.status, 200, r.text);
      assert.deepEqual(r.json, { set: true, username: CAM_USER, otherUrl: false });
    }
    const st = await call('GET', '/api/admin/cameras/credentials', { headers: { cookie } });
    assert.deepEqual(Object.keys(st.json).sort(), ['cam_basic', 'cam_digest']);
    assert.equal(st.text.includes(CAM_PASS), false);
    assert.equal(store.getSecrets().cameras.cam_basic.password, CAM_PASS, 'stored with the secrets');
    assert.equal(JSON.stringify(store.getConfig()).includes(CAM_PASS), false, 'never in the config');
    const b = await display('/api/display/camera/cv_basic000');
    assert.equal(b.status, 200, b.text);
    const d = await display('/api/display/camera/cv_digest00', 'odd');
    assert.equal(d.status, 200, d.text);
    assert.ok(cam.hits.some((h) => h.path === '/digest.jpg' && h.auth.startsWith('Digest ')));
    assert.equal(cam.hits.some((h) => h.path === '/digest.jpg' && h.auth.startsWith('Basic ')), false, 'never Basic to a Digest camera');
    assert.equal(cam.hits.filter((h) => h.path === '/snap.jpg' && h.auth).length, 0, 'no credentials to other cameras');
    // the address changed: the credentials stay with the old one
    const cfg = (await call('GET', '/api/admin/config', { headers: { cookie } })).json;
    cfg.cameras.find((x) => x.id === 'cam_basic').url = `http://localhost:${new URL(cam.url).port}/basic.jpg`;
    const sv = await call('PUT', '/api/admin/config', { body: cfg, headers: { cookie } });
    assert.equal(sv.status, 200, sv.text);
    const st2 = await call('GET', '/api/admin/cameras/credentials', { headers: { cookie } });
    assert.equal(st2.json.cam_basic.otherUrl, true);
    await wait(50);
    const before = cam.hits.length;
    assert.equal((await display('/api/display/camera/cv_basic000')).status, 502, 'not sent to the new address');
    assert.equal(cam.hits.slice(before).some((h) => h.auth), false);
    // removing a camera removes its credentials
    cfg.cameras = cfg.cameras.filter((x) => x.id !== 'cam_digest');
    const sv2 = await call('PUT', '/api/admin/config', { body: { ...cfg, revision: undefined }, headers: { cookie } });
    assert.equal(sv2.status, 200, sv2.text);
    const st3 = await call('GET', '/api/admin/cameras/credentials', { headers: { cookie } });
    assert.equal('cam_digest' in st3.json, false);
  });
});

test('the Test button: admin only, any type, a typed password or the stored one for the same address', async () => {
  await withApp(async ({ call, login, cam }) => {
    assert.equal((await call('POST', '/api/admin/cameras/test', { body: { type: 'snapshot', url: `${cam.url}/snap.jpg` } })).status, 401);
    const cookie = await login();
    const t = (body) => call('POST', '/api/admin/cameras/test', { body, headers: { cookie } });
    let r = await t({ type: 'snapshot', url: `${cam.url}/snap.png` });
    assert.deepEqual({ ok: r.json.ok, type: r.json.type, width: r.json.width, height: r.json.height }, { ok: true, type: 'image/png', width: 2, height: 3 });
    assert.equal((await t({ type: 'mjpeg', url: `${cam.url}/mjpeg` })).json.ok, true);
    assert.equal((await t({ type: 'go2rtc', url: cam.url, stream: 'door' })).json.ok, true);
    assert.equal((await t({ type: 'go2rtc', url: cam.url, stream: 'nope' })).json.error, 'not_found');
    assert.equal((await t({ type: 'snapshot', url: `${cam.url}/mjpeg` })).json.error, 'is_mjpeg');
    assert.equal((await t({ type: 'mjpeg', url: `${cam.url}/snap.jpg` })).json.error, 'not_mjpeg');
    assert.equal((await t({ type: 'snapshot', url: `${cam.url}/basic.jpg` })).json.error, 'auth');
    assert.equal((await t({ type: 'snapshot', url: `${cam.url}/basic.jpg`, username: CAM_USER, password: CAM_PASS })).json.ok, true);
    assert.equal((await t({ type: 'snapshot', url: `${cam.url}/digest.jpg`, username: CAM_USER, password: 'wrong' })).json.error, 'auth');
    assert.equal((await t({ type: 'snapshot', url: 'rtsp://192.168.1.2/' })).json.error, 'invalid_url');
    assert.equal((await t({ type: 'snapshot', url: 'http://169.254.169.254/latest' })).json.error, 'invalid_url');
    // the stored password of a saved camera, only for its own address
    await call('PUT', '/api/admin/cameras/cam_basic/credentials', { body: { username: CAM_USER, password: CAM_PASS }, headers: { cookie } });
    assert.equal((await t({ type: 'snapshot', url: `${cam.url}/basic.jpg`, id: 'cam_basic' })).json.ok, true);
    // JSON only (CSRF)
    const form = await call('POST', '/api/admin/cameras/test', { headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' } });
    assert.ok([403, 415].includes(form.status));
    r = await t({ type: 'snapshot', url: `${cam.url}/lies.jpg` });
    assert.equal(r.json.error, 'not_image');
  });
});

test('MJPEG live: one upstream for every viewer, Marco\'s own boundary, closed when the last one leaves', async () => {
  await withApp(async ({ display, live, cam }) => {
    const a = await live('cv_garden00');
    assert.equal(a.status, 200, JSON.stringify(a.json));
    assert.match(a.headers.get('content-type'), new RegExp(`boundary=${LIVE_BOUNDARY}`));
    const b = await live('cv_hall0002', 'hall');
    assert.equal(b.status, 200);
    await until(() => a.parts.length >= 3 && b.parts.length >= 3, 3000, 'pictures');
    assert.equal(cam.state.mjpegOpened, 1, 'one upstream for two screens');
    assert.ok(a.parts.every((p) => p.type === 'image/jpeg'), 'the HTML part was dropped');
    assert.deepEqual(cameraLiveStats().clients, 2);
    // a card in snapshot mode, or a snapshot camera, has no live picture
    assert.equal((await live('cv_front000')).status, 404);
    a.close();
    b.close();
    await until(() => cameraLiveStats().upstreams === 0 && cam.state.mjpegClients === 0, 3000, 'upstream closed');
    void display;
  });
});

test('MJPEG live: a camera that goes silent is let go, and so is one whose last viewer leaves', async () => {
  await withApp(async ({ live, cam }) => {
    cam.state.frameMs = 600_000; // one picture, then nothing
    const a = await live('cv_garden00');
    await until(() => a.parts.length === 1, 2000, 'the one picture');
    await collectGarbage();
    a.close();
    await until(() => cam.state.mjpegClients === 0, 2000, 'closed after the last viewer');

    _setCameraLimits({ stallMs: 500 });
    const b = await live('cv_garden00');
    await until(() => b.parts.length === 1, 2000, 'the one picture');
    await collectGarbage();
    await until(() => b.ended, 3000, 'the viewer is told');
    await until(() => cam.state.mjpegClients === 0, 2000, 'closed after the silence');
    assert.equal(cameraLiveStats().upstreams, 0);
  });
});

test('doorbell: a Marco camera on the ring, its pictures only while ringing', async () => {
  await withApp(async ({ call, display, cam }) => {
    const { token } = createToken('Doorbell test');
    const auth = { authorization: `Bearer ${token}` };
    assert.equal((await call('POST', '/api/hooks/doorbell', { body: { camera: 'cam_unknown' }, headers: auth })).status, 400);
    assert.equal((await call('POST', '/api/hooks/doorbell', { body: { camera: `${cam.url}/snap.jpg` }, headers: auth })).status, 400, 'never an address');
    assert.equal((await display('/api/display/doorbell/frame')).status, 404, 'not ringing');
    const r = await call('POST', '/api/hooks/doorbell', { body: { camera: 'cam_door', screens: ['hall'] }, headers: auth });
    assert.equal(r.status, 200, r.text);
    const f = await display('/api/display/doorbell/frame', 'hall');
    assert.equal(f.status, 200, f.text);
    assert.deepEqual(f.buf, FAKE_JPEG);
    assert.equal((await display('/api/display/doorbell/frame')).status, 404, 'the screen that does not ring');
    // the home network rule is the one of every camera picture, while it rings too
    const outside = () => display('/api/display/doorbell/frame', 'hall', { 'x-forwarded-for': '203.0.113.9' });
    const out = await outside();
    assert.deepEqual([out.status, out.json?.error], [403, 'lan_only']);
    store.updateConfig((c) => { c.homeassistant.cameraLanOnly = false; });
    assert.equal((await outside()).status, 200, 'the owner lifted it');
  }, { mutate: (c) => { c.homeassistant.doorbell.camera = 'cam_front'; } });
});

test('doorbell webhook: a Marco camera by name; an unknown one lists the ones it could use', async () => {
  await withApp(async ({ call }) => {
    const { token } = createToken('Doorbell test');
    const auth = { authorization: `Bearer ${token}` };
    const r = await call('POST', '/api/hooks/doorbell', { body: { action: 'ring', seconds: 60, screens: ['hall'], camera: ' door ' }, headers: auth });
    assert.equal(r.status, 200, r.text);
    assert.equal(ringPayloadFor('s_hall').frames, true);
    const bad = await call('POST', '/api/hooks/doorbell', { body: { action: 'ring', seconds: 60, screens: ['hall'], camera: 'cam_cameraname' }, headers: auth });
    assert.equal(bad.status, 400);
    const msg = bad.json.details.find((d) => d.path === 'camera').message;
    assert.match(msg, /cam_door \(Door\)/);
    assert.equal(msg.includes('127.0.0.1'), false, 'no camera address');
  });
});

test('doorbell live: MJPEG and go2rtc only for the screen that rings, only while it rings, under the home network rule', async () => {
  await withApp(async ({ call, display, login, live, cam }) => {
    const { token } = createToken('Doorbell test');
    const auth = { authorization: `Bearer ${token}` };
    const ringWith = (camera) => call('POST', '/api/hooks/doorbell', { body: { action: 'ring', seconds: 60, screens: ['hall'], camera }, headers: auth });
    // nothing rings: nothing plays
    assert.equal((await display('/api/display/doorbell/go2rtc', 'hall')).json.error, 'no_ring');
    assert.equal((await live('/api/display/doorbell/live', 'hall')).status, 404);

    // MJPEG
    assert.equal((await ringWith('cam_garden')).status, 200);
    assert.equal(ringPayloadFor('s_hall').live, 'mjpeg');
    assert.equal(ringPayloadFor('s_hall').liveCam, 'cam_garden');
    const a = await live('/api/display/doorbell/live', 'hall');
    assert.equal(a.status, 200, JSON.stringify(a.json));
    assert.match(a.headers.get('content-type'), new RegExp(`boundary=${LIVE_BOUNDARY}`));
    await until(() => a.parts.length >= 2, 3000, 'pictures');
    // a second viewer on the same key (two devices, a reconnect): still served; a third is busy
    const a2 = await live('/api/display/doorbell/live', 'hall');
    assert.equal(a2.status, 200);
    const a3 = await live('/api/display/doorbell/live', 'hall');
    assert.equal(a3.status, 503);
    a2.close();
    const other = await live('/api/display/doorbell/live', 'main');
    assert.equal(other.status, 404, 'a screen that does not ring');
    assert.equal(other.json.error, 'no_ring');
    assert.equal((await display('/api/display/doorbell/go2rtc', 'hall')).json.error, 'not_live', 'not a go2rtc camera');
    // the ring ends: so does its live picture
    assert.equal((await call('POST', '/api/hooks/doorbell', { body: { action: 'dismiss' }, headers: auth })).status, 200);
    await until(() => a.ended, 8000, 'live picture ended');
    await until(() => cameraLiveStats().clients === 0, 3000, 'no viewer left');

    // go2rtc
    assert.equal((await ringWith('cam_door')).status, 200);
    assert.equal(ringPayloadFor('s_hall').live, 'go2rtc');
    const g = await display('/api/display/doorbell/go2rtc', 'hall');
    assert.equal(g.status, 200, g.text);
    assert.deepEqual(g.json, { url: cam.url, src: 'door' });
    assert.match(g.headers.get('cache-control'), /no-store/);
    assert.equal((await display('/api/display/doorbell/go2rtc', 'main')).status, 404, 'a screen that does not ring');
    const out = await display('/api/display/doorbell/go2rtc', 'hall', { 'x-forwarded-for': '203.0.113.9' });
    assert.equal(out.status, 403);
    assert.equal(out.json.error, 'lan_only');
    assert.equal((await live('/api/display/doorbell/live', 'hall')).status, 404, 'not an MJPEG camera');
    const cookie = await login();
    assert.equal((await call('GET', '/api/display/doorbell/go2rtc?screen=hall', { headers: { cookie } })).status, 403, 'never the admin preview');
    // a go2rtc with its own sign-in cannot play on a screen
    await call('PUT', '/api/admin/cameras/cam_door/credentials', { body: { username: CAM_USER, password: CAM_PASS }, headers: { cookie } });
    assert.equal((await display('/api/display/doorbell/go2rtc', 'hall')).json.error, 'go2rtc_auth');
    await call('PUT', '/api/admin/cameras/cam_door/credentials', { body: { username: '', password: '' }, headers: { cookie } });

    // a snapshot camera: stills only, no live; a Home Assistant one has its own (ha-camera.test.js)
    assert.equal((await ringWith('cam_front')).status, 200);
    assert.equal(ringPayloadFor('s_hall').live, undefined);
    assert.equal((await display('/api/display/doorbell/go2rtc', 'hall')).json.error, 'not_live');
    assert.equal((await ringWith('camera.front_door')).status, 200);
    assert.equal(ringPayloadFor('s_hall').live, 'ha');
    assert.equal((await display('/api/display/doorbell/go2rtc', 'hall')).json.error, 'not_live');
    // over: nothing
    await call('POST', '/api/hooks/doorbell', { body: { action: 'dismiss' }, headers: auth });
    assert.equal((await display('/api/display/doorbell/go2rtc', 'hall')).json.error, 'no_ring');
  });
});

// the go2rtc address is asked right before playing, under the rules of the pictures (#57 review)
const goLive = (c) => {
  // one live camera per screen: the door instead of the garden
  c.screens[0].canvas.items.find((x) => x.id === 'cv_garden00').props.mode = 'snapshot';
  c.screens[0].canvas.items.find((x) => x.id === 'cv_door0000').props.mode = 'live';
  const hall = c.screens.find((x) => x.slug === 'hall');
  hall.canvas.items.push(item('cv_hall0003', M(0, 8, 'l'), { camera: 'cam_door', mode: 'live', showWhen: 'binary_sensor.motion' }));
};

/** Every live picture in `list` ends well before the check every 5 s. */
const cut = (list, what) => until(() => list.every((x) => x.ended), 1500, what);

test('live pictures end when their link is made anew, their device is revoked or moved, or the house stops being open', async () => {
  await withApp(async ({ live }) => {
    const doorbell = '/api/display/doorbell/live';
    runDoorbell({ action: 'ring', screenIds: [], screensGiven: false, seconds: 120, camera: 'cam_garden', sound: false });
    const open = async (...a) => {
      const x = await live(...a);
      assert.equal(x.status, 200, JSON.stringify([a, x.json]));
      await until(() => x.parts.length, 3000, 'a picture');
      return x;
    };
    const hall = await open('cv_hall0002', 'hall');

    let two = [await open('cv_garden00'), await open(doorbell)];
    regenerateKey(store.getConfig().screens[0].id);
    await cut(two, 'the old link');
    two = [await open('cv_garden00'), await open(doorbell)];
    assert.equal(two.some((x) => x.ended), false, 'the new one works');

    const main = store.getConfig().screens[0].id;
    const { token, device } = createDevice({ name: 'Tablet', screenId: main });
    let tablet = [await open('cv_garden00', 'main', token), await open(doorbell, 'main', token)];
    updateDevice(device.id, { screenId: 's_hall' });
    await cut(tablet, 'moved');
    tablet = [await open('cv_hall0002', 'hall', token), await open(doorbell, 'hall', token)];
    updateDevice(device.id, { name: 'Tablet 2' });
    await wait(300);
    assert.equal(tablet.some((x) => x.ended), false, 'a new name changes nothing');
    revokeDevice(device.id);
    await cut(tablet, 'revoked');

    // (secrets changed with nobody told: the check every 5 s)
    const late = createDevice({ name: 'Late', screenId: main });
    const x = await open('cv_garden00', 'main', late.token);
    store.updateSecrets((s) => { s.devices = []; });
    await until(() => x.ended, 8000, 'found by the check');
    assert.equal(hall.ended || two.some((y) => y.ended), false, 'the others go on');

    // open: with no key, until only links and devices may read
    const save = (edit) => {
      const c = structuredClone(store.getConfig());
      edit(c);
      store.saveConfig(c);
      onDisplayAccessConfig(store.getConfig());
    };
    save((c) => { c.security.displayAccess = 'open'; });
    const slug = store.getConfig().screens[0].slug;
    const none = [await open(`/api/display/camera/cv_garden00/live?screen=${slug}`, '', null), await open(`${doorbell}?screen=${slug}`, '', null)];
    save((c) => { c.news.enabled = !c.news.enabled; });
    await wait(300);
    assert.equal(none.some((y) => y.ended), false, 'any other save changes nothing');
    save((c) => { c.security.displayAccess = 'private'; });
    await cut(none, 'no longer open');
    assert.equal(hall.ended || two.some((y) => y.ended), false, 'those with a link go on');
    for (const y of [hall, ...two]) y.close();
    await until(() => cameraLiveStats().clients === 0, 3000, 'nobody left');
  });
});

test('live pictures of a carousel end for a screen that leaves it; two alerts at once per credential, whatever the screens', async () => {
  const loop = (ids) => [{ id: 'v_loop', name: 'Loop', slug: 'loop', steps: ids.map((screenId) => ({ screenId, seconds: 60 })) }];
  await withApp(async ({ live, key }) => {
    const ids = store.getConfig().screens.slice(0, 3);
    const url = (s) => `/api/display/doorbell/live?screen=${s.slug}`;
    const all = () => runDoorbell({ action: 'ring', screenIds: [], screensGiven: false, seconds: 120, camera: 'cam_garden', sound: false });
    all();
    const got = [];
    for (const s of ids) got.push(await live(url(s), 'loop'));
    assert.deepEqual(got.map((x) => x.status), [200, 200, 503]);
    const other = await live('/api/display/doorbell/live', 'hall');
    assert.equal(other.status, 200, 'another credential has its own');
    const c = structuredClone(store.getConfig());
    c.carousels.items = loop([ids[0].id, ids[2].id]);
    store.saveConfig(c);
    onDisplayAccessConfig(store.getConfig());
    await cut([got[1]], 'not of that carousel any more');
    assert.equal(got[0].ended || other.ended, false);
    assert.equal((await live(url(ids[2]), 'loop')).status, 200, 'its place is free');

    // open: by address
    _resetDoorbell();
    await until(() => cameraLiveStats().clients === 0, 8000, 'over');
    c.security.displayAccess = 'open';
    store.saveConfig({ ...c, revision: store.getConfig().revision });
    all();
    const open = [];
    for (const s of ids) open.push(await live(url(s), '', null));
    assert.deepEqual(open.map((x) => x.status), [200, 200, 503]);
    void key;
  }, { mutate: (c) => { c.carousels = { items: loop(c.screens.slice(0, 3).map((s) => s.id)) }; } });
});

test('go2rtc: the address is never in the display config, only from its route, and only when the card may show it', async () => {
  await withApp(async ({ call, display, login, cam }) => {
    const port = new URL(cam.url).port;
    const cfg = await display('/api/display/config');
    assert.equal(cfg.status, 200);
    const door = cfg.json.canvas.items.find((i) => i.id === 'cv_door0000');
    assert.deepEqual(door.props.cam, { name: 'Door', type: 'go2rtc', everySec: 5, live: true });
    assert.equal(cfg.text.includes(`:${port}`), false, 'no go2rtc address in the config');
    const ok = await display('/api/display/camera/cv_door0000/go2rtc');
    assert.equal(ok.status, 200, ok.text);
    assert.deepEqual(ok.json, { url: cam.url, src: 'door' });
    assert.match(ok.headers.get('cache-control'), /no-store/);
    // from outside the home network (any forwarding header with the rule on): no address
    const out = await display('/api/display/camera/cv_door0000/go2rtc', 'main', { 'x-forwarded-for': '203.0.113.9' });
    assert.equal(out.status, 403);
    assert.deepEqual(out.json, { error: 'lan_only' });
    // a card that is not live, a camera that is not go2rtc, a card of another screen
    assert.equal((await display('/api/display/camera/cv_front000/go2rtc')).json.error, 'not_live');
    assert.equal((await display('/api/display/camera/cv_basic000/go2rtc')).json.error, 'not_live');
    assert.equal((await display('/api/display/camera/cv_hall0003/go2rtc')).status, 404, 'not this screen');
    // its showWhen sensor is not on (Home Assistant off: never)
    const gated = await display('/api/display/camera/cv_hall0003/go2rtc', 'hall');
    assert.equal(gated.status, 404);
    assert.equal(gated.json.error, 'hidden');
    // the admin's preview never plays
    const cookie = await login();
    assert.equal((await call('GET', `/api/display/camera/cv_door0000/go2rtc?screen=${store.getConfig().screens[0].slug}`, { headers: { cookie } })).status, 403);
    // a go2rtc with its own sign-in: a screen cannot send it, stills only
    const cr = await call('PUT', '/api/admin/cameras/cam_door/credentials', { body: { username: CAM_USER, password: CAM_PASS }, headers: { cookie } });
    assert.equal(cr.status, 200, cr.text);
    const auth = await display('/api/display/camera/cv_door0000/go2rtc');
    assert.equal(auth.status, 409);
    assert.equal(auth.json.error, 'go2rtc_auth');
    await call('PUT', '/api/admin/cameras/cam_door/credentials', { body: { username: '', password: '' }, headers: { cookie } });
    // a private screen: no address
    const p = await call('POST', '/api/admin/privacy', { body: { mode: 'on', screens: [store.getConfig().screens[0].id] }, headers: { cookie } });
    assert.equal(p.status, 200, p.text);
    assert.equal((await display('/api/display/camera/cv_door0000/go2rtc')).status, 403);
  }, { mutate: goLive });
});

test('a camera that signs in by query gets the stored user and password there, never in the config', async () => {
  await withApp(async ({ call, display, login, cam }) => {
    assert.equal((await display('/api/display/camera/cv_query000', 'odd2')).status, 502, 'no credentials yet');
    const cookie = await login();
    const r = await call('PUT', '/api/admin/cameras/cam_query/credentials', { body: { username: CAM_USER, password: CAM_PASS }, headers: { cookie } });
    assert.equal(r.status, 200, r.text);
    const f = await display('/api/display/camera/cv_query000', 'odd2');
    assert.equal(f.status, 200, f.text);
    assert.deepEqual(f.buf, FAKE_JPEG);
    assert.equal(JSON.stringify(store.getConfig()).includes(CAM_PASS), false);
    // the password typed into the address is refused on save
    const cfg = (await call('GET', '/api/admin/config', { headers: { cookie } })).json;
    cfg.cameras.find((x) => x.id === 'cam_query').url = `${cam.url}/query.jpg?user=${CAM_USER}&password=${CAM_PASS}`;
    const sv = await call('PUT', '/api/admin/config', { body: cfg, headers: { cookie } });
    assert.equal(sv.status, 400);
    assert.match(sv.text, /cameras\[\d+\]\.url/);
  }, {
    mutate: (c, cam) => {
      c.cameras.push({ id: 'cam_query', name: 'Query', type: 'snapshot', url: `${cam.url}/query.jpg?cmd=Snap&user=&password=`, refreshSec: 2 });
      c.screens.find((x) => x.slug === 'odd2').canvas.items.push(item('cv_query000', M(0, 8, 'l'), { camera: 'cam_query' }));
    },
  });
});

test('a live camera inside a Rotativa: its live picture, cut and refused once the Rotativa is hidden', async () => {
  await withApp(async ({ display, live, call, login }) => {
    assert.equal((await display('/api/display/camera/cv_rotcam01', 'odd2')).status, 200, 'its pictures');
    const a = await live('cv_rotcam01', 'odd2');
    assert.equal(a.status, 200);
    await until(() => a.parts.length >= 2, 3000, 'frames');
    const cookie = await login();
    const cfg = (await call('GET', '/api/admin/config', { headers: { cookie } })).json;
    cfg.screens.find((x) => x.slug === 'odd2').canvas.items.find((x) => x.id === 'cv_rot00001').hidden = true;
    assert.equal((await call('PUT', '/api/admin/config', { body: cfg, headers: { cookie } })).status, 200);
    await until(() => a.ended, 8000, 'cut');
    assert.equal(cameraLiveStats().clients, 0);
    assert.equal((await live('cv_rotcam01', 'odd2')).status, 404);
  }, {
    mutate: (c) => {
      c.screens.find((x) => x.slug === 'odd2').canvas.items.push({
        id: 'cv_rot00001', kind: 'rotator', pos: M(12, 8, 'l'), style: defaultItemStyle(),
        props: { everySec: 10, dots: true, cards: [{ id: 'cv_rotcam01', kind: 'ha.camera', props: { ...canvasDefaults('ha.camera'), camera: 'cam_garden', mode: 'live' } }] },
      });
    },
  });
});

test('FAKE_PNG is a PNG', () => {
  assert.equal(FAKE_PNG[1], 0x50);
});
