// Videos (self-hosted only): the settings of the Vídeos layout and the Vídeo card (core/videoCore.js), Marco Cloud
// refusing both, the library routes (upload, magic bytes, size limit, names, list, poster, delete), the media routes
// with Range requests and their access rules, the Immich playback proxy, and the playlists of the displays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig, videosAllowed } from '../core/validate.js';
import { CANVAS_KINDS, CLOUD_CANVAS_KINDS, canvasDefaults, defaultCanvas, sanitizeCanvas } from '../core/canvasCore.js';
import { displayConfig, screenVideoBlocks } from '../core/screens.js';
import {
  MAX_VIDEO_ALBUMS, MAX_VIDEO_FILES, VIDEO_DEFAULTS, isVideoFile, sanitizeVideoSettings, sniffVideo, videoMatches, videoType, videoUploadName,
} from '../core/videoCore.js';
import { durationSeconds } from '../core/immichCore.js';
import * as immich from '../immich.js';
import { hashPassword, ensurePassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { syncDisplayKeys, displayKeyFor } from '../displayAccess.js';
import { _setMaxVideoBytes } from '../videos.js';
import { selfHostedFeatures } from '../capabilities.js';
import { makeJpeg } from './photoBytes.js';
import { fakeImmich, asset, assetId, albumId, VIDEO } from './fakeImmich.js';

const MP4 = fs.readFileSync(new URL('../../web/public/demo/marco-demo.mp4', import.meta.url));
const WEBM = fs.readFileSync(new URL('../../web/public/demo/marco-demo.webm', import.meta.url));
const KEY = 'test-key-0123456789';
const realFetch = globalThis.fetch;
const collector = () => {
  const errors = [];
  return { errors, err: (path, message) => errors.push({ path, message }), warn: () => {} };
};

// ---------------------------------------------------------------------------------------------------------------
// pure rules

test('videoCore: file names, types from the extension, magic bytes, upload names', () => {
  for (const ok of ['a.mp4', 'clip.M4V', 'x.mov', 'y.webm']) assert.equal(isVideoFile(ok), true, ok);
  for (const bad of ['', '.hidden.mp4', '../a.mp4', 'a/b.mp4', 'a.mkv', 'a.mp4.exe', 'a.jpg', 'x'.repeat(130) + '.mp4', 42, null]) assert.equal(isVideoFile(bad), false, String(bad));
  assert.equal(videoType('a.mp4'), 'video/mp4');
  assert.equal(videoType('a.m4v'), 'video/mp4');
  assert.equal(videoType('a.mov'), 'video/quicktime');
  assert.equal(videoType('a.webm'), 'video/webm');
  assert.equal(videoType('a.html'), '');
  assert.equal(sniffVideo(MP4), 'iso');
  assert.equal(sniffVideo(WEBM), 'webm');
  assert.equal(sniffVideo(Buffer.from('<html><script>alert(1)</script>')), null);
  assert.equal(videoMatches(MP4, 'a.mp4'), true);
  assert.equal(videoMatches(MP4, 'a.mov'), true);
  assert.equal(videoMatches(MP4, 'a.webm'), false, 'an MP4 named .webm is refused');
  assert.equal(videoMatches(WEBM, 'a.mp4'), false);
  assert.equal(videoMatches(WEBM, 'a.webm'), true);
  assert.equal(videoUploadName('Vídeo de Navidad 2024.MP4'), 'video-de-navidad-2024.mp4');
  assert.equal(videoUploadName('../../etc/passwd.mp4'), 'passwd.mp4');
  assert.equal(videoUploadName('C:\\Users\\a\\clip.webm'), 'c-users-a-clip.webm');
  assert.equal(videoUploadName('.mp4'), '', 'a hidden name is refused');
  assert.equal(videoUploadName('evil.html'), '');
  assert.equal(videoUploadName('noext'), '');
  assert.equal(durationSeconds('0:01:05.123456'), 65.1);
  assert.equal(durationSeconds('nope'), 0);
});

test('video settings: defaults, limits, bad values', () => {
  const c = collector();
  assert.deepEqual(sanitizeVideoSettings(undefined, { err: c.err }), { ...VIDEO_DEFAULTS, files: [], immichAlbumIds: [] });
  assert.deepEqual(c.errors, []);
  assert.deepEqual(sanitizeVideoSettings({}, { err: c.err, clock: true }).clock, false);
  const d = collector();
  const many = Array.from({ length: MAX_VIDEO_FILES + 5 }, (_, i) => `v${i}.mp4`);
  const v = sanitizeVideoSettings({
    source: 'tv', files: [...many], immichAlbumIds: [albumId(1).toUpperCase(), albumId(1), 'nope'], order: 'size', sound: 'yes', volume: 101, fit: 'fill',
  }, { err: d.err, path: 'v' });
  assert.equal(v.source, 'local');
  assert.equal(v.files.length, MAX_VIDEO_FILES);
  assert.deepEqual(v.immichAlbumIds, [albumId(1)], 'lower-cased, duplicates dropped, bad ids dropped');
  assert.equal(v.order, 'name');
  assert.equal(v.sound, false);
  assert.equal(v.volume, 60);
  assert.equal(v.fit, 'contain');
  for (const p of ['v.source', 'v.files', 'v.immichAlbumIds', 'v.order', 'v.sound', 'v.volume', 'v.fit']) assert.ok(d.errors.some((e) => e.path === p), p);
  const e = collector();
  assert.equal(sanitizeVideoSettings({ files: ['../x.mp4', 'a.mp4', 'a.mp4'] }, { err: e.err }).files.join(), 'a.mp4');
  assert.equal(e.errors.length, 1);
  const f = collector();
  sanitizeVideoSettings({ immichAlbumIds: Array.from({ length: MAX_VIDEO_ALBUMS + 1 }, (_, i) => albumId(i + 1)) }, { err: f.err });
  assert.match(f.errors[0].message, /too many/);
  const g = collector();
  assert.equal(sanitizeVideoSettings({ source: 'immich' }, { err: g.err, immichAvailable: false }).source, 'local');
  assert.match(g.errors[0].message, /not available/);
  assert.equal(sanitizeVideoSettings({ volume: 0, sound: true }).volume, 0);
  assert.equal(sanitizeVideoSettings({ volume: 33.6 }).volume, 34);
});

test('Vídeos layout: stored only on that layout, old configs unchanged, Cloud refuses it', () => {
  const old = defaultConfig();
  const before = validateConfig(old);
  assert.equal(before.ok, true);
  assert.equal('video' in before.value.screens[0], false, 'no video key on other layouts');
  // a stray screen.video on another layout is dropped
  const stray = defaultConfig();
  stray.screens[0].video = { sound: true };
  assert.equal('video' in validateConfig(stray).value.screens[0], false);
  const c = defaultConfig();
  c.screens[0].layout.preset = 'video';
  const r = validateConfig(c);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.value.screens[0].video, { ...VIDEO_DEFAULTS, files: [], immichAlbumIds: [], clock: false });
  c.screens[0].video = { source: 'local', files: ['a.mp4'], order: 'random', sound: true, volume: 80, fit: 'cover', clock: true };
  const r2 = validateConfig(c);
  assert.equal(r2.ok, true);
  assert.deepEqual(r2.value.screens[0].video, { source: 'local', files: ['a.mp4'], immichAlbumIds: [], order: 'random', sound: true, volume: 80, fit: 'cover', clock: true });
  // the validated value validates the same again
  assert.deepEqual(validateConfig(r2.value).value.screens[0], r2.value.screens[0]);
  // the display config carries the settings only on that layout
  const dc = displayConfig(r2.value, r2.value.screens[0]);
  assert.equal(dc.video.sound, true);
  assert.equal(dc.layout.preset, 'video');
  assert.equal('video' in displayConfig(before.value, before.value.screens[0]), false);
  // Marco Cloud (CLOUD_CANVAS_KINDS, no Immich): refused, the screen falls back to the default layout
  assert.equal(videosAllowed({ canvasKinds: CLOUD_CANVAS_KINDS }), false);
  assert.equal(videosAllowed({}), true);
  assert.equal(videosAllowed({ videos: false }), false);
  const cloud = validateConfig(c, { canvasKinds: CLOUD_CANVAS_KINDS, immichAvailable: false });
  assert.equal(cloud.ok, false);
  assert.ok(cloud.errors.some((e) => e.path === 'screens[0].layout.preset' && /not available/.test(e.message)));
  assert.notEqual(cloud.value.screens[0].layout.preset, 'video');
  assert.equal('video' in cloud.value.screens[0], false);
  // Immich source without Immich on the server
  c.screens[0].video = { source: 'immich', immichAlbumIds: [albumId(1)] };
  assert.ok(validateConfig(c, { immichAvailable: false }).errors.some((e) => e.path === 'screens[0].video.source'));
});

test('Vídeo card: self-hosted kind with defaults, limits, Cloud refuses it', () => {
  const k = CANVAS_KINDS.video;
  assert.equal(k.edition, 'local');
  assert.equal(k.cat, 'content');
  assert.ok(!CLOUD_CANVAS_KINDS.includes('video'));
  assert.deepEqual(canvasDefaults('video'), { ...VIDEO_DEFAULTS, files: [], immichAlbumIds: [] });
  const item = (props) => ({ id: 'cv_video001', kind: 'video', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, props });
  const c = collector();
  const cv = sanitizeCanvas(c, 'canvas', { ...defaultCanvas(), items: [item({ files: ['a.mp4', '../b.mp4'], volume: 300, sound: true })] }, {}, {});
  assert.equal(cv.items.length, 1);
  assert.deepEqual(cv.items[0].props.files, ['a.mp4']);
  assert.equal(cv.items[0].props.volume, 60);
  assert.equal(cv.items[0].props.sound, true);
  assert.equal('clock' in cv.items[0].props, false);
  assert.ok(c.errors.some((e) => /files/.test(e.path)));
  assert.ok(c.errors.some((e) => /volume/.test(e.path)));
  const cl = collector();
  const cloud = sanitizeCanvas(cl, 'canvas', { ...defaultCanvas(), items: [item({})] }, {}, { canvasKinds: CLOUD_CANVAS_KINDS });
  assert.equal(cloud.items.length, 0);
  assert.ok(cl.errors.some((e) => /not available/.test(e.message)));
  const im = collector();
  sanitizeCanvas(im, 'canvas', { ...defaultCanvas(), items: [item({ source: 'immich' })] }, {}, { immichAvailable: false });
  assert.ok(im.errors.some((e) => /source/.test(e.path)));
  // what the media rules read
  const screen = { id: 's', layout: { preset: 'canvas' }, canvas: { ...defaultCanvas(), items: [item({ files: ['a.mp4'] }), { ...item({}), id: 'cv_video002', hidden: true }] } };
  assert.deepEqual(screenVideoBlocks(screen).map((x) => x.key), ['cv_video001']);
  assert.deepEqual(screenVideoBlocks({ ...screen, layout: { preset: 'bigCalendar' } }), []);
});

test('capabilities: videos on for a self-hosted server', () => {
  assert.equal(selfHostedFeatures().videos, true);
});

// ---------------------------------------------------------------------------------------------------------------
// routes

const ALBUM_V = albumId(7);
const ALBUM_OTHER = albumId(8);

async function withApp(fn, { mutate } = {}) {
  const fake = await fakeImmich({
    key: KEY,
    albums: [
      { id: ALBUM_V, albumName: 'Expo', assets: [asset(1), asset(50, { type: 'VIDEO', duration: '0:00:12.500000', originalFileName: 'b.mp4' }), asset(51, { type: 'VIDEO', originalFileName: 'a.mp4' })] },
      { id: ALBUM_OTHER, albumName: 'Other', assets: [asset(60, { type: 'VIDEO' })] },
    ],
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-videos-'));
  globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'private';
  c.immich = { enabled: true, url: fake.url, insecureTls: false };
  // s_wall: Vídeos with every local video; s_kitchen: a calendar; s_cv: a Vídeo card with b.mp4 only; s_imm: Immich
  c.screens[0] = { ...c.screens[0], id: 's_wall', slug: 'wall', layout: { ...c.screens[0].layout, preset: 'video' }, video: { source: 'local', files: [] } };
  c.screens.push(defaultScreenProfile({ id: 's_kitchen', slug: 'kitchen', name: 'Kitchen' }));
  const cv = defaultScreenProfile({ id: 's_cv', slug: 'cv', name: 'Custom' });
  cv.layout.preset = 'canvas';
  cv.canvas = { ...defaultCanvas(), items: [{ id: 'cv_video001', kind: 'video', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, props: { source: 'local', files: ['b.mp4'], order: 'name' } }] };
  c.screens.push(cv);
  const imm = defaultScreenProfile({ id: 's_imm', slug: 'imm', name: 'Immich' });
  imm.layout.preset = 'video';
  imm.video = { source: 'immich', immichAlbumIds: [ALBUM_V], order: 'name' };
  c.screens.push(imm);
  c.defaultScreen = 's_wall';
  mutate?.(c);
  const v = validateConfig(c);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false, immich: { apiKey: KEY } }));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(path.join(dist, 'admin'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>display</title>');
  fs.writeFileSync(path.join(dist, 'admin', 'index.html'), '<!doctype html><title>admin</title>');
  store.initStore(dir);
  immich._reset();
  _resetDisplays();
  _resetPrivacy();
  syncDisplayKeys();
  setServerVersion('0.6.1');
  await ensurePassword();
  const app = createApp({ version: '0.6.1', dist });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const keys = { wall: displayKeyFor('s_wall'), kitchen: displayKeyFor('s_kitchen'), cv: displayKeyFor('s_cv'), imm: displayKeyFor('s_imm') };
  const call = async (method, url, { body, form, cookie = '', key = '', headers = {} } = {}) => {
    const r = await realFetch(base + url, {
      method,
      headers: {
        ...(cookie ? { cookie } : {}), ...(key ? { 'x-marco-key': key } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(form ? { 'x-requested-with': 'fetch' } : {}), ...headers,
      },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const buf = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buf.toString('utf8')); } catch { /* not json */ }
    return { status: r.status, json, buf, headers: r.headers };
  };
  const r = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
  assert.equal(r.status, 200);
  const cookie = (r.headers.getSetCookie?.() || []).map((x) => x.split(';')[0]).join('; ');
  const upload = (bytes, name, q = '') => {
    const fd = new FormData();
    fd.append('video', new Blob([bytes], { type: 'video/mp4' }), name);
    return call('POST', `/api/admin/videos${q}`, { form: fd, cookie });
  };
  try {
    await fn({ call, cookie, upload, keys, fake, dir, base });
  } finally {
    _setMaxVideoBytes(null);
    closeAll();
    _resetPrivacy();
    server.closeAllConnections?.();
    await new Promise((res) => server.close(res));
    await fake.stop();
    immich._reset();
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}

test('library: upload, magic bytes, size limit, names, conflicts, list, poster, delete', async () => {
  await withApp(async ({ call, cookie, upload, dir }) => {
    // no session: refused
    const fd0 = new FormData();
    fd0.append('video', new Blob([MP4]), 'a.mp4');
    assert.equal((await call('POST', '/api/admin/videos', { form: fd0 })).status, 401);
    const ok = await upload(MP4, 'Mi Vídeo.MP4');
    assert.equal(ok.status, 200, JSON.stringify(ok.json));
    assert.equal(ok.json.name, 'mi-video.mp4');
    assert.equal(ok.json.status, 'created');
    assert.equal(ok.json.size, MP4.length);
    assert.match(ok.json.url, /^\/media\/videos\/mi-video\.mp4\/play\?v=[0-9a-z]+$/, 'never an address that ends in .mp4');
    assert.deepEqual(fs.readFileSync(path.join(dir, 'videos', 'mi-video.mp4')), MP4);
    // the same name again: renamed, or skipped, or replaced
    assert.equal((await upload(MP4, 'mi-video.mp4')).json.name, 'mi-video-2.mp4');
    assert.equal((await upload(MP4, 'mi-video.mp4', '?onConflict=skip')).json.status, 'skipped');
    assert.equal((await upload(MP4, 'mi-video.mp4', '?onConflict=replace')).json.status, 'replaced');
    assert.equal((await upload(MP4, 'x.mp4', '?onConflict=nope')).status, 400);
    // traversal in the name is cut to the base name
    assert.equal((await upload(WEBM, '../../../evil.webm')).json.name, 'evil.webm');
    assert.equal(fs.existsSync(path.join(dir, 'evil.webm')), false);
    // wrong magic bytes, wrong extension, an MP4 named .webm
    const html = await upload(Buffer.from('<html><script>alert(1)</script></html>'.padEnd(64, ' ')), 'page.mp4');
    assert.equal(html.status, 415);
    assert.equal((await upload(MP4, 'clip.mkv')).status, 415);
    assert.equal((await upload(MP4, 'page.html')).status, 415);
    assert.equal((await upload(MP4, 'fake.webm')).status, 415);
    // too large (the limit lowered for the test): 413, nothing left behind
    _setMaxVideoBytes(1000);
    assert.equal((await upload(MP4, 'big.mp4')).status, 413);
    _setMaxVideoBytes(null);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'videos')).filter((f) => f.startsWith('.upload-')), [], 'no temp file left');
    assert.equal(fs.existsSync(path.join(dir, 'videos', 'big.mp4')), false);
    // a wrong field
    const fdx = new FormData();
    fdx.append('photo', new Blob([MP4]), 'a.mp4');
    assert.equal((await call('POST', '/api/admin/videos', { form: fdx, cookie })).status, 400);
    // list
    const list = (await call('GET', '/api/admin/videos', { cookie })).json;
    assert.deepEqual(list.map((v) => v.name).sort(), ['evil.webm', 'mi-video-2.mp4', 'mi-video.mp4']);
    assert.equal((await call('GET', '/api/admin/videos')).status, 401);
    // poster with the length and size
    const jpeg = makeJpeg(32, 18);
    const pf = new FormData();
    pf.append('poster', new Blob([jpeg], { type: 'image/jpeg' }), 'poster.jpg');
    pf.append('duration', '4.04');
    pf.append('width', '640');
    pf.append('height', '360');
    const p = await call('POST', '/api/admin/videos/mi-video.mp4/poster', { form: pf, cookie });
    assert.equal(p.status, 200, JSON.stringify(p.json));
    assert.equal(p.json.duration, 4);
    assert.equal(p.json.width, 640);
    assert.match(p.json.poster, /^\/media\/video-posters\/mi-video\.mp4\?v=/);
    const pimg = await call('GET', p.json.poster, { cookie });
    assert.equal(pimg.status, 200);
    assert.equal(pimg.headers.get('content-type'), 'image/jpeg');
    // a poster that is not an image, numbers out of range, an unknown video
    const bf = new FormData();
    bf.append('poster', new Blob([Buffer.from('<svg onload=alert(1)>')]), 'p.jpg');
    assert.equal((await call('POST', '/api/admin/videos/mi-video.mp4/poster', { form: bf, cookie })).status, 415);
    for (const [k, val] of [['duration', 'NaN'], ['duration', '-1'], ['width', '1e9'], ['width', '12.5']]) {
      const nf = new FormData();
      nf.append(k, val);
      if (k === 'width') nf.append('height', '10');
      assert.equal((await call('POST', '/api/admin/videos/mi-video.mp4/poster', { form: nf, cookie })).status, 400, `${k}=${val}`);
    }
    const big = new FormData();
    big.append('poster', new Blob([Buffer.concat([jpeg, Buffer.alloc(2 * 1024 * 1024)])]), 'p.jpg');
    assert.equal((await call('POST', '/api/admin/videos/mi-video.mp4/poster', { form: big, cookie })).status, 413);
    assert.equal((await call('POST', '/api/admin/videos/nope.mp4/poster', { form: pf, cookie })).status, 404);
    // delete: the file, the poster and the metadata go
    assert.equal((await call('DELETE', '/api/admin/videos/..%2Fconfig.json', { cookie })).status, 404);
    assert.equal((await call('DELETE', '/api/admin/videos/mi-video.mp4')).status, 401);
    assert.equal((await call('DELETE', '/api/admin/videos/mi-video.mp4', { cookie })).status, 200);
    assert.equal(fs.existsSync(path.join(dir, 'videos', 'mi-video.mp4')), false);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'videos', '.posters')), []);
    assert.equal('mi-video.mp4' in JSON.parse(fs.readFileSync(path.join(dir, 'videos', '.meta.json'), 'utf8')), false);
    assert.equal((await call('DELETE', '/api/admin/videos/mi-video.mp4', { cookie })).status, 404);
    assert.equal(fs.existsSync(path.join(dir, 'config.json')), true);
  });
});

test('multipart upload without X-Requested-With is refused (CSRF)', async () => {
  await withApp(async ({ base, cookie }) => {
    const fd = new FormData();
    fd.append('video', new Blob([MP4]), 'a.mp4');
    const r = await realFetch(`${base}/api/admin/videos`, { method: 'POST', headers: { cookie }, body: fd });
    assert.equal(r.status, 403);
  });
});

test('media: Range requests, types, access per screen, privacy, admin', async () => {
  await withApp(async ({ call, cookie, upload, keys }) => {
    await upload(MP4, 'a.mp4');
    await upload(WEBM, 'b.webm');
    const url = '/media/videos/a.mp4/play';
    assert.equal((await call('GET', `/media/videos/a.mp4?k=${keys.wall}`)).status, 200, 'also by its name');
    // no credential, a wrong one
    assert.equal((await call('GET', url)).status, 401);
    assert.equal((await call('GET', `${url}?k=nope`)).status, 403);
    // the Vídeos screen plays every local video: whole file, then a range
    const all = await call('GET', `${url}?k=${keys.wall}`);
    assert.equal(all.status, 200);
    assert.equal(all.headers.get('content-type'), 'video/mp4');
    assert.equal(all.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(all.headers.get('accept-ranges'), 'bytes');
    assert.match(all.headers.get('cache-control'), /^private/);
    assert.deepEqual(all.buf, MP4);
    const part = await call('GET', `${url}?k=${keys.wall}`, { headers: { range: 'bytes=100-199' } });
    assert.equal(part.status, 206);
    assert.equal(part.headers.get('content-range'), `bytes 100-199/${MP4.length}`);
    assert.deepEqual(part.buf, MP4.subarray(100, 200));
    const tail = await call('GET', `${url}?k=${keys.wall}`, { headers: { range: 'bytes=-10' } });
    assert.deepEqual(tail.buf, MP4.subarray(MP4.length - 10));
    const webm = await call('GET', `/media/videos/b.webm?k=${keys.wall}`);
    assert.equal(webm.headers.get('content-type'), 'video/webm');
    // a screen that plays no video, a card that plays only b.webm... it lists b.mp4, so neither
    assert.equal((await call('GET', `${url}?k=${keys.kitchen}`)).status, 404);
    assert.equal((await call('GET', `${url}?k=${keys.cv}`)).status, 404);
    assert.equal((await call('GET', `${url}?k=${keys.imm}`)).status, 404, 'an Immich screen does not open the library');
    // names that are not library files
    for (const bad of ['/media/videos/..%2Fconfig.json', '/media/videos/.meta.json', '/media/videos/%2E%2E%2Fsecrets.json', '/media/videos/missing.mp4', '/media/videos/missing.mp4/play', '/media/videos/..%2Fconfig.json/play']) {
      assert.equal((await call('GET', `${bad}?k=${keys.wall}`)).status, 404, bad);
    }
    // the admin reads every video
    assert.equal((await call('GET', url, { cookie })).status, 200);
    // privacy with "hide photos" closes the screen's videos
    const cfg = store.getConfig();
    const next = structuredClone(cfg);
    next.screens.find((s) => s.id === 's_wall').privacy.hidePhotos = true;
    store.saveConfig(next, { reason: 'test' });
    applyPrivacy({ mode: 'on', screenIds: ['s_wall'] });
    assert.equal((await call('GET', `${url}?k=${keys.wall}`)).status, 404);
    const pl = await call('GET', '/api/display/videos', { key: keys.wall });
    assert.equal(pl.status, 200);
    assert.deepEqual(pl.json.items, []);
    assert.equal(pl.json.hidden, true);
  });
});

test('playlist: per screen and per card, order, missing files skipped', async () => {
  await withApp(async ({ call, upload, keys, cookie }) => {
    // nothing yet: an empty list
    let r = await call('GET', '/api/display/videos', { key: keys.wall });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.items, []);
    const emptyHash = r.json.hash;
    const tick = () => new Promise((res) => setTimeout(res, 15));
    await upload(MP4, 'c.mp4');
    await tick();
    await upload(MP4, 'b.mp4');
    await tick();
    await upload(WEBM, 'a.webm');
    r = await call('GET', '/api/display/videos', { key: keys.wall });
    assert.deepEqual(r.json.items.map((i) => i.name), ['a.webm', 'b.mp4', 'c.mp4'], 'by name');
    assert.ok(r.json.items.every((i) => /^\/media\/videos\/[a-z0-9.]+\/play\?v=/.test(i.src)));
    assert.notEqual(r.json.hash, emptyHash);
    // the same list again: the same hash
    assert.equal((await call('GET', '/api/display/videos', { key: keys.wall })).json.hash, r.json.hash);
    // the card of the Personalizado screen: only its own file
    const card = await call('GET', '/api/display/videos?item=cv_video001', { key: keys.cv });
    assert.deepEqual(card.json.items.map((i) => i.name), ['b.mp4']);
    // the card's screen may load b.mp4 now
    assert.equal((await call('GET', `${card.json.items[0].src}&k=${keys.cv}`)).status, 200);
    // a card that is not on the requesting display's screen, a bad id, a screen with no videos
    assert.equal((await call('GET', '/api/display/videos?item=cv_video001', { key: keys.wall })).status, 404);
    assert.equal((await call('GET', '/api/display/videos?item=..%2Fx', { key: keys.cv })).status, 404);
    assert.equal((await call('GET', '/api/display/videos', { key: keys.kitchen })).status, 404);
    assert.equal((await call('GET', '/api/display/videos', { key: keys.cv })).status, 404, 'no Vídeos layout on that screen');
    assert.equal((await call('GET', '/api/display/videos')).status, 401);
    // newest first
    const cfg = structuredClone(store.getConfig());
    cfg.screens.find((s) => s.id === 's_wall').video.order = 'newest';
    store.saveConfig(cfg, { reason: 'test' });
    r = await call('GET', '/api/display/videos', { key: keys.wall });
    assert.deepEqual(r.json.items.map((i) => i.name), ['a.webm', 'b.mp4', 'c.mp4'], 'newest upload first');
    cfg.screens.find((s) => s.id === 's_wall').video.order = 'random';
    store.saveConfig(cfg, { reason: 'test' });
    const rnd = await call('GET', '/api/display/videos', { key: keys.wall });
    assert.deepEqual(rnd.json.items.map((i) => i.name).sort(), ['a.webm', 'b.mp4', 'c.mp4']);
    // a file the card lists is deleted: it drops out of the list
    await call('DELETE', '/api/admin/videos/b.mp4', { cookie });
    assert.deepEqual((await call('GET', '/api/display/videos?item=cv_video001', { key: keys.cv })).json.items, []);
  });
});

test('Immich videos: playlist, playback proxy with Range, only allowed ids, poster', async () => {
  await withApp(async ({ call, keys, fake, cookie }) => {
    const r = await call('GET', '/api/display/videos', { key: keys.imm });
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.items.map((i) => i.src), [`/media/immich-video/${assetId(51)}`, `/media/immich-video/${assetId(50)}`], 'videos only, by file name');
    assert.equal(r.json.items[1].duration, 12.5);
    assert.match(r.json.items[0].poster, /^\/media\/immich\/[0-9a-f-]{36}\?v=/);
    const src = r.json.items[0].src;
    // no credential; a screen that does not play the album; an id of another album; a photo of the same album; junk
    assert.equal((await call('GET', src)).status, 401);
    assert.equal((await call('GET', `${src}?k=${keys.wall}`)).status, 404);
    const before = fake.stats.videos || 0;
    assert.equal((await call('GET', `/media/immich-video/${assetId(60)}?k=${keys.imm}`)).status, 404);
    assert.equal((await call('GET', `/media/immich-video/${assetId(1)}?k=${keys.imm}`)).status, 404);
    assert.equal((await call('GET', `/media/immich-video/..%2F..%2Fapi?k=${keys.imm}`)).status, 404);
    assert.equal(fake.stats.videos || 0, before, 'Immich never asked for refused ids');
    // whole video
    const all = await call('GET', `${src}?k=${keys.imm}`);
    assert.equal(all.status, 200);
    assert.equal(all.headers.get('content-type'), 'video/mp4');
    assert.equal(all.headers.get('x-content-type-options'), 'nosniff');
    assert.deepEqual(all.buf, VIDEO);
    assert.equal(fake.stats.lastRange, null);
    // a range goes through, the answer keeps Immich's status and range headers
    const part = await call('GET', `${src}?k=${keys.imm}`, { headers: { range: 'bytes=10-29' } });
    assert.equal(part.status, 206);
    assert.equal(fake.stats.lastRange, 'bytes=10-29');
    assert.equal(part.headers.get('content-range'), `bytes 10-29/${VIDEO.length}`);
    assert.equal(part.headers.get('content-length'), '20');
    assert.deepEqual(part.buf, VIDEO.subarray(10, 30));
    // a range that is not the plain form is dropped, not passed on
    const odd = await call('GET', `${src}?k=${keys.imm}`, { headers: { range: 'bytes=0-1, 5-6' } });
    assert.equal(odd.status, 200);
    assert.equal(fake.stats.lastRange, null);
    // past the end: Immich's 416
    assert.equal((await call('GET', `${src}?k=${keys.imm}`, { headers: { range: 'bytes=999999-' } })).status, 416);
    // the server's key went to Immich, never to the display
    assert.ok(fake.hits.filter((h) => /video\/playback/.test(h.path)).every((h) => h.key === KEY));
    assert.equal(all.buf.includes(Buffer.from(KEY)), false);
    // the poster: Immich's thumbnail of that asset, through the image proxy
    const poster = await call('GET', `${r.json.items[0].poster}&k=${keys.imm}`);
    assert.equal(poster.status, 200);
    assert.equal(poster.headers.get('content-type'), 'image/jpeg');
    assert.equal((await call('GET', `${r.json.items[0].poster}&k=${keys.wall}`)).status, 404);
    // the admin may play it too
    assert.equal((await call('GET', src, { cookie })).status, 200);
  });
});
