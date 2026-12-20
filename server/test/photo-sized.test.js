// Photos for displays that are not a browser (docs/API.md "Photo sizes, light and colour"): GET /media/photos/<file>
// ?w=&h= cut to size around the focal point (server/imageOps.js), and the tone, toneTop and rgb of gallery photos in
// GET /api/photos (server/core/photoTone.js). Real server, offline, real JPEGs made with sharp.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { hashPassword, ensurePassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { syncDisplayKeys, listDisplayLinks, _resetDisplayAccess } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { _setPicsumList, resetPhotoHistory } from '../photos.js';
import { coverCrop, parseSize, pruneSized } from '../imageOps.js';
import { sampleStats, validStats } from '../core/photoTone.js';

const realFetch = globalThis.fetch;
const PASSWORD = 'secret-pass-123';

/** A 400×200 JPEG: the left half red, the right half blue. */
const halves = async () => {
  const red = await sharp({ create: { width: 200, height: 200, channels: 3, background: '#ff0000' } }).png().toBuffer();
  return sharp({ create: { width: 400, height: 200, channels: 3, background: '#0000ff' } }).composite([{ input: red, left: 0, top: 0 }]).jpeg({ quality: 95 }).toBuffer();
};
/** Mean colour of an image. */
const meanRgb = async (buf) => {
  const { channels } = await sharp(buf).stats();
  return channels.slice(0, 3).map((c) => Math.round(c.mean));
};

test('parseSize: none, a size, or bad', () => {
  assert.equal(parseSize({}), null);
  assert.deepEqual(parseSize({ w: '640', h: '360' }), { w: 640, h: 360 });
  assert.deepEqual(parseSize({ w: '64', h: '3840' }), { w: 64, h: 3840 });
  for (const q of [{ w: '640' }, { h: '360' }, { w: '63', h: '100' }, { w: '3841', h: '100' }, { w: '1e3', h: '100' }, { w: '-5', h: '100' }, { w: '100.5', h: '100' }, { w: ['100', '200'], h: '100' }, { w: '', h: '' }]) {
    assert.equal(parseSize(q), 'bad', JSON.stringify(q));
  }
});

test('coverCrop: the cover box around the focal point, inside the photo, never enlarged', () => {
  // a wide photo into a square: full height, the width around the focal point
  assert.deepEqual(coverCrop(4000, 2000, 500, 500), { crop: { left: 1000, top: 0, width: 2000, height: 2000 }, out: { w: 500, h: 500 } });
  assert.deepEqual(coverCrop(4000, 2000, 500, 500, 0.9, 0.5).crop, { left: 2000, top: 0, width: 2000, height: 2000 }, 'moved inside at the right edge');
  assert.deepEqual(coverCrop(4000, 2000, 500, 500, 0, 0.5).crop.left, 0);
  // a tall box out of a wide photo; a wide box out of a tall one
  assert.deepEqual(coverCrop(4000, 3000, 1000, 2000, 0.25, 0.5).crop, { left: 250, top: 0, width: 1500, height: 3000 });
  assert.deepEqual(coverCrop(3000, 4000, 1920, 1080, 0.5, 0.1).crop, { left: 0, top: 0, width: 3000, height: 1688 });
  // smaller than asked: the same shape at the photo's size
  assert.deepEqual(coverCrop(800, 600, 1920, 1080), { crop: { left: 0, top: 75, width: 800, height: 450 }, out: { w: 800, h: 450 } });
});

test('photoTone: dark is 0, bright and busy is high, the colour follows the saturated part', () => {
  const W = 48, H = 32;
  const fill = (f) => {
    const px = new Uint8Array(W * H * 3);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) px.set(f(x, y), (y * W + x) * 3);
    return px;
  };
  const black = sampleStats(fill(() => [0, 0, 0]), W, H, 3);
  assert.equal(black.tone, 0);
  assert.equal(black.toneTop, 0);
  const white = sampleStats(fill(() => [255, 255, 255]), W, H, 3);
  assert.ok(Math.abs(white.tone - 0.75) < 1e-6, String(white.tone));
  // top white, bottom black: the halves are told apart
  const split = sampleStats(fill((x, y) => (y < H / 2 ? [255, 255, 255] : [0, 0, 0])), W, H, 3);
  assert.ok(Math.abs(split.toneTop - 0.75) < 1e-6);
  assert.equal(split.tone, 0);
  // mostly grey with a quarter of red: the colour leans to red, not to the grey average
  const rgb = sampleStats(fill((x) => (x < W / 4 ? [220, 30, 30] : [128, 128, 128])), W, H, 3).rgb;
  assert.ok(rgb[0] > rgb[1] + 40 && rgb[0] > rgb[2] + 40, String(rgb));
  assert.deepEqual(validStats({ tone: 0.2, toneTop: 1, rgb: [1, 2, 3], extra: 1 }), { tone: 0.2, toneTop: 1, rgb: [1, 2, 3] });
  for (const bad of [null, {}, { tone: 2, toneTop: 0, rgb: [0, 0, 0] }, { tone: 0, toneTop: 0, rgb: [0, 0] }, { tone: 0, toneTop: 0, rgb: [0, 0, 256] }]) assert.equal(validStats(bad), null);
});

async function withServer(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-sized-'));
  globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
  _setPicsumList([{ id: 7, author: 'Stock Person', width: 1920, height: 1080 }]);
  resetPhotoHistory();
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'private';
  c.screens[0].background.source = 'gallery';
  c.screens[0].background.order = 'name';
  c.screens.push(defaultScreenProfile({ id: 's_guest', slug: 'guest', name: 'Guest' }));
  c.screens[1].background.source = 'stock';
  const v = validateConfig(c);
  assert.deepEqual(v.errors, []);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword(PASSWORD), passwordIsDefault: false }));
  fs.mkdirSync(path.join(dir, 'photos'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'photos', 'halves.jpg'), await halves());
  store.initStore(dir);
  _resetDisplays();
  _resetDisplayAccess();
  _resetLoginLimits();
  _resetPrivacy();
  setServerVersion('0.67.1');
  await ensurePassword();
  syncDisplayKeys();
  const app = createApp({ version: '0.67.1', dist: path.join(dir, 'no-dist') });
  const server = await new Promise((resolve) => { const x = app.listen(0, '127.0.0.1', () => resolve(x)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const keyOf = (slug) => listDisplayLinks().find((l) => l.slug === slug).key;
  const get = async (url, slug = c.screens[0].slug) => {
    const r = await realFetch(base + url, { headers: { 'x-marco-key': keyOf(slug) } });
    return { status: r.status, headers: r.headers, buf: Buffer.from(await r.arrayBuffer()) };
  };
  try {
    await fn({ get, dir });
  } finally {
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
    _resetPrivacy();
    _setPicsumList(null);
  }
}

test('GET /media/photos/<file>?w=&h=: a JPEG of that size around the focal point, cached, same access', async () => {
  await withServer(async ({ get, dir }) => {
    const plain = await get('/media/photos/halves.jpg');
    assert.equal(plain.status, 200);
    assert.deepEqual(plain.buf, fs.readFileSync(path.join(dir, 'photos', 'halves.jpg')), 'no size: the file as it is');

    // no focal point: the centre, half red and half blue
    const mid = await get('/media/photos/halves.jpg?w=100&h=100');
    assert.equal(mid.status, 200);
    assert.equal(mid.headers.get('content-type'), 'image/jpeg');
    assert.equal(mid.headers.get('cache-control'), 'private, max-age=2592000');
    const m = await sharp(mid.buf).metadata();
    assert.deepEqual([m.width, m.height, m.format], [100, 100, 'jpeg']);
    const c = await meanRgb(mid.buf);
    assert.ok(Math.abs(c[0] - c[2]) < 40, `centre: ${c}`);

    // a focal point on the left: red
    const meta = path.join(dir, 'photos', '.meta.json');
    fs.writeFileSync(meta, JSON.stringify({ 'halves.jpg': { focusX: 0.1, focusY: 0.5 } }));
    const left = await meanRgb((await get('/media/photos/halves.jpg?w=100&h=100')).buf);
    assert.ok(left[0] > 200 && left[2] < 60, `left: ${left}`);

    // larger than the photo: its own size, the shape asked
    const big = await sharp((await get('/media/photos/halves.jpg?w=1600&h=900')).buf).metadata();
    assert.deepEqual([big.width, big.height], [356, 200]);

    // kept on disk: one file per size and focal point
    const sized = path.join(dir, 'cache', 'sized');
    assert.equal(fs.readdirSync(sized).length, 3);
    await get('/media/photos/halves.jpg?w=100&h=100');
    assert.equal(fs.readdirSync(sized).length, 3, 'served from the cache');
    assert.ok(pruneSized(0) > 0);
    assert.equal(fs.readdirSync(sized).length, 0);

    // a size that is not one; a screen without the gallery; a missing file
    assert.equal((await get('/media/photos/halves.jpg?w=10&h=100')).status, 400);
    assert.equal((await get('/media/photos/halves.jpg?w=100')).status, 400);
    assert.equal((await get('/media/photos/halves.jpg?w=100&h=100', 'guest')).status, 404);
    assert.equal((await get('/media/photos/none.jpg?w=100&h=100')).status, 404);
  });
});

test('GET /api/photos: gallery photos carry tone, toneTop and rgb once measured', async () => {
  await withServer(async ({ get }) => {
    const batch = async () => JSON.parse((await get('/api/photos?count=1')).buf.toString('utf8')).photos[0];
    // listed once: measured in the background
    let p = await batch();
    for (let i = 0; i < 50 && p.tone === undefined; i++) {
      await new Promise((r) => setTimeout(r, 50));
      p = await batch();
    }
    assert.equal(p.file, 'halves.jpg');
    assert.ok(validStats(p), JSON.stringify(p));
    // red and blue halves: busy and fairly dark, a saturated colour
    assert.ok(p.tone > 0 && p.tone < 1);
    assert.equal(p.tone, p.toneTop, 'the same top and bottom');
    assert.ok(Math.max(p.rgb[0], p.rgb[2]) > 100 && p.rgb[1] < 40, String(p.rgb));
  });
});
