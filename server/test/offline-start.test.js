// What a display may keep to start while the server is down: the files of the build and who gets them
// (server/offline.js, scripts/vite-offline.mjs), the coming private periods in its config (core/privacy.js), and what
// the page says it is inside the Android app (web/display/offline/keeper.ts). The behaviour itself, in a browser:
// offline-start-browser.test.js.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import * as store from '../store.js';
import { createApp } from '../app.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { privacyAhead } from '../core/privacy.js';
import { _resetDisplayAccess, displayKeyFor, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { displayFiles, offlineList } from '../../scripts/vite-offline.mjs';
import { loadWebModules } from './webModules.js';

let dir, server, base, cookie;
before(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-offline-files-'));
  const c = defaultConfig();
  c.security.displayAccess = 'private';
  c.datetime.timezone = 'Europe/Lisbon';
  c.calendar.sources = [];
  c.news.feeds = [];
  const v = validateConfig(c);
  assert.deepEqual(v.errors, []);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(dist);
  for (const f of ['index.html', 'sw.js', 'offline.json']) fs.writeFileSync(path.join(dist, f), f === 'offline.json' ? '{"v":1}' : '/* x */');
  store.initStore(dir);
  _resetDisplayAccess();
  _resetPrivacy();
  await ensurePassword();
  syncDisplayKeys();
  const app = createApp({ version: 'test', dist });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', origin: base }, body: JSON.stringify({ password: 'secret-pass-123' }) });
  assert.equal(r.status, 200);
  cookie = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
});
after(async () => {
  delete process.env.MARCO_OFFLINE;
  server?.closeAllConnections();
  if (server) await new Promise((r) => server.close(r));
  _resetPrivacy();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('the worker is always asked for again and only talks to this server; MARCO_OFFLINE=0 takes both files away', async () => {
  const w = await fetch(`${base}/sw.js`);
  assert.equal(w.status, 200);
  assert.match(w.headers.get('content-type'), /javascript/);
  assert.equal(w.headers.get('cache-control'), 'no-cache');
  assert.equal(w.headers.get('content-security-policy'), "default-src 'none'; connect-src 'self'");
  assert.equal((await fetch(`${base}/offline.json`)).status, 200);
  process.env.MARCO_OFFLINE = '0';
  for (const f of ['/sw.js', '/offline.json']) {
    // HEAD is how an installed worker asks
    for (const method of ['GET', 'HEAD']) assert.equal((await fetch(base + f, { method })).status, 404, `${method} ${f}`);
  }
  delete process.env.MARCO_OFFLINE;
});

test('a display with its own key may keep things; one let in by an admin session, or with MARCO_OFFLINE=0, is told not to', async () => {
  const config = async (headers) => (await fetch(`${base}/api/display/config`, { headers })).json();
  const key = { 'x-marco-key': displayKeyFor(store.getConfig().screens[0].id) };
  assert.equal('offline' in (await config(key)), false);
  assert.equal((await config({ cookie })).offline, false);
  process.env.MARCO_OFFLINE = '0';
  assert.equal((await config(key)).offline, false);
  delete process.env.MARCO_OFFLINE;
});

test('the worker answers the display\'s own pages, never a frame inside another page', async () => {
  const on = {};
  const self = { location: new URL('https://marco.example/sw.js'), addEventListener: (k, fn) => { on[k] = fn; }, registration: {} };
  const kept = new Response('kept page');
  const caches = { match: async () => kept, keys: async () => [] };
  const down = async () => { throw new TypeError('down'); };
  vm.runInNewContext(fs.readFileSync(new URL('../../web/display/offline/worker.js', import.meta.url), 'utf8'), { self, caches, clients: {}, fetch: down, Response, Request, URL, URLSearchParams, setTimeout, console });
  const ask = (url, destination, mode = 'navigate') => {
    let answer = null;
    on.fetch({ request: { method: 'GET', url, mode, destination, headers: new Headers() }, respondWith: (p) => { answer = p; }, waitUntil: () => {} });
    return answer;
  };
  for (const p of ['/', '/pair', '/d/x']) {
    assert.equal(await ask(`https://marco.example${p}`, 'document'), kept, p);
    // the browser asks the server itself, whose answer to a frame is 403 (app.js frameGuard)
    for (const frame of ['iframe', 'frame', 'embed', 'object', 'fencedframe']) assert.equal(ask(`https://marco.example${p}`, frame), null, `${p} ${frame}`);
  }
});

const TZ = 'Europe/Lisbon';
const cfg = { datetime: { timezone: TZ } };
const screen = (...schedule) => ({ id: 's_1', privacy: { schedule } });
const evening = { enabled: true, days: [], from: '20:00', to: '22:00' };
const noon = new Date('2026-12-27T12:00:00Z');

test('the coming private periods: every one of two weeks, then nothing is known', () => {
  const a = privacyAhead(cfg, screen(evening), undefined, noon);
  assert.equal(a.length, 15);
  assert.deepEqual(a[0], ['2026-12-27T20:00:00.000Z', '2026-12-27T22:00:00.000Z']);
  assert.deepEqual(a[13], ['2027-01-09T20:00:00.000Z', '2027-01-09T22:00:00.000Z']);
  assert.deepEqual(a[14], ['2027-01-10T12:00:00.000Z', null]);
  assert.equal(privacyAhead(cfg, screen(), undefined, noon), null);
  assert.equal(privacyAhead(cfg, screen({ ...evening, enabled: false }), undefined, noon), null);
});

test('the coming private periods follow the times of the time zone, windows that touch and what was switched by hand', () => {
  // clocks go forward on 28 March 2027: 20:00 in Lisbon is 19:00 UTC from then on
  const spring = privacyAhead(cfg, screen(evening), undefined, new Date('2027-03-27T12:00:00Z'));
  assert.deepEqual(spring.slice(0, 2), [['2027-03-27T20:00:00.000Z', '2027-03-27T22:00:00.000Z'], ['2027-03-28T19:00:00.000Z', '2027-03-28T21:00:00.000Z']]);
  // two windows that touch are one period
  const long = privacyAhead(cfg, screen(evening, { ...evening, from: '22:00', to: '02:00' }), undefined, noon);
  assert.deepEqual(long[0], ['2026-12-27T20:00:00.000Z', '2026-12-28T02:00:00.000Z']);
  // turned off by hand during a period: that one is over, the next one comes
  const off = privacyAhead(cfg, screen(evening), { on: false, until: '2026-12-27T22:00:00Z', by: 'admin', at: '' }, new Date('2026-12-27T21:00:00Z'));
  assert.equal(off[0][0], '2026-12-28T20:00:00.000Z');
});

test('the display config has the coming periods only while the screen has a schedule and is not private', async () => {
  const key = { 'x-marco-key': displayKeyFor(store.getConfig().screens[0].id) };
  const privacy = async () => (await (await fetch(`${base}/api/display/config`, { headers: key })).json()).privacy;
  assert.equal('ahead' in (await privacy()), false);
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', hourCycle: 'h23' }).format(new Date(Date.now() + 3 * 3600_000));
  store.updateConfig((c) => { c.screens[0].privacy.schedule = [{ id: 'p_1', enabled: true, days: [], from: `${hour}:00`, to: `${hour}:30` }]; });
  const p = await privacy();
  assert.equal(p.active, false);
  assert.equal(p.ahead[0][0], p.next);
  applyPrivacy({ mode: 'on' });
  assert.deepEqual(Object.keys(await privacy()).includes('ahead'), false);
  applyPrivacy({ mode: 'off' });
});

const chunk = (fileName, code) => [fileName, { type: 'chunk', fileName, code }];
const asset = (fileName, source) => [fileName, { type: 'asset', fileName, source }];
const BUNDLE = Object.fromEntries([
  asset('index.html', '<script type="module" crossorigin src="/assets/display-a1.js"></script><link rel="stylesheet" href="/assets/display-b2.css">'),
  asset('admin/index.html', '<script type="module" src="/assets/admin-c3.js"></script>'),
  chunk('assets/display-a1.js', 'import{a}from"./core-d4.js";import("./gl-e5.js")'),
  chunk('assets/core-d4.js', 'export const a=1'),
  chunk('assets/gl-e5.js', 'import"./core-d4.js"'),
  chunk('assets/admin-c3.js', 'import"./core-d4.js";import"./builder-f6.js"'),
  chunk('assets/builder-f6.js', ''),
  asset('assets/display-b2.css', '@font-face{src:url(/assets/inter-g7.woff2)}'),
  asset('assets/inter-g7.woff2', new Uint8Array(4)),
]);

test('the list of the display\'s files has what the page leads to, also what loads later, and nothing of the admin\'s own', () => {
  assert.deepEqual(displayFiles(BUNDLE), ['assets/core-d4.js', 'assets/display-a1.js', 'assets/display-b2.css', 'assets/gl-e5.js', 'assets/inter-g7.woff2']);
  const list = offlineList(BUNDLE);
  assert.equal(list.entry, '/assets/display-a1.js');
  assert.ok(list.files.every((f) => f.startsWith('/assets/')));
  // another build, another id
  const other = { ...BUNDLE, 'index.html': { ...BUNDLE['index.html'], source: BUNDLE['index.html'].source.replace('a1', 'a2') } };
  assert.notEqual(offlineList(other).build, list.build);
  assert.equal(offlineList({}), null);
});

test('the app is told to forget with its own key, once the page has it, and nothing is lost on the way', async () => {
  const told = [];
  const stored = new Map();
  const page = async () => {
    const window = Object.assign(new EventTarget(), { MarcoApp: { forget: (...a) => told.push(a) } });
    const fakes = {
      window,
      location: new URL('http://127.0.0.1/pair'),
      navigator: { userAgent: 'Mozilla/5.0 Chrome/120.0.0.0 MarcoApp/1.0.0 (Android TV)' },
      sessionStorage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v), removeItem: (k) => stored.delete(k) },
    };
    for (const [k, value] of Object.entries(fakes)) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true });
    const [m] = await loadWebModules('/web/display/offline/keeper.ts');
    return { ...m, key: (k) => { window.marcoAppKey = k; window.dispatchEvent(new Event('marco:app')); } };
  };
  const before = ['window', 'location', 'navigator', 'sessionStorage'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  try {
    const a = await page();
    await a.leaveNothing();
    a.forgetPhotos();
    assert.deepEqual(told, [], 'the app would not listen yet');
    // the page went to another one before the app gave it the key
    const b = await page();
    b.key('k1');
    assert.deepEqual(told, [['all', 'k1']], 'the photos are part of all of it');
    b.key('k1');
    b.forgetPhotos();
    assert.deepEqual(told, [['all', 'k1'], ['photos', 'k1']]);
    assert.equal(stored.size, 0);
  } finally {
    for (const [k, d] of before) if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k];
  }
});

test('the page inside the Android app says so, and only there', async () => {
  globalThis.window ??= globalThis;
  globalThis.location ??= new URL('http://127.0.0.1/');
  const [{ appClient }] = await loadWebModules('/web/display/offline/keeper.ts');
  const chrome = 'Mozilla/5.0 (Linux; Android 14; AFTKA) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.0.0 Safari/537.36';
  assert.deepEqual(appClient(`${chrome} MarcoApp/1.2.0 (Fire TV)`), { kind: 'native', platform: 'Fire TV', app: 'Marco', version: '1.2.0' });
  assert.equal(appClient(chrome), null);
  assert.equal(appClient(`${chrome} NotMarcoApp/1.0 (x)`), null);
});
