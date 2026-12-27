// The answers a display keeps for a start without the server (web/display/offline/answers.ts): which ones, when they
// are used, and what is forgotten. In Node with a small localStorage, as the page inside the Android app (a browser
// needs https or localhost for any of it, keeper.ts).
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';

const store = new Map();
globalThis.localStorage = {
  get length() { return store.size; },
  key: (i) => [...store.keys()][i] ?? null,
  getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => void store.set(k, String(v)),
  removeItem: (k) => void store.delete(k),
};
globalThis.location = new URL('http://192.168.1.20:3000/pair');
globalThis.window = globalThis;
globalThis.addEventListener ??= () => {}; // (keeper.ts waits for the app's key)
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'Mozilla/5.0 Chrome/120.0 MarcoApp/1.0.0 (Android TV)', language: 'en' } });
const [a] = await loadWebModules('/web/display/offline/answers.ts');

beforeEach(() => {
  a.useOldAnswers(false);
  a.dropAnswers(Infinity);
  store.clear();
});
const without = (fn) => {
  a.useOldAnswers(true);
  try { return fn(); } finally { a.useOldAnswers(false); }
};

test('an answer stands in only on a page that started without the server, whatever photo the request came after', () => {
  a.keepAnswer('/api/photos?count=20&after=a.jpg&screen=s_1', { photos: [] });
  assert.equal(a.oldAnswer('/api/photos?count=20&screen=s_1'), null);
  without(() => {
    assert.deepEqual(a.oldAnswer('/api/photos?count=20&screen=s_1'), { photos: [] });
    assert.deepEqual(a.oldAnswer('/api/photos?count=20&after=b.jpg&screen=s_1'), { photos: [] });
    assert.equal(a.oldAnswer('/api/photos?count=20&screen=s_2'), null);
  });
});

test('nothing that asks whether the server is there, plays now or is live is kept', () => {
  for (const p of ['/api/health', '/api/display/config', '/api/display/poll?rev=1', '/api/display/nowplaying?accounts=x', '/api/display/doorbell/frame?n=1', '/api/display/power?item=x', '/api/display/ha/action']) {
    a.keepAnswer(p, { ok: true });
  }
  assert.equal(store.size, 0);
});

test('a restarted server counts its changes from the start: a kept state never looks newer than what it says', () => {
  a.keepAnswer('/api/display/ha', { rev: 5120, states: { x: { d: 'light' } } });
  assert.deepEqual(without(() => a.oldAnswer('/api/display/ha')), { rev: 0, states: { x: { d: 'light' } } });
});

test('the household cards are kept, the guest wifi without its code and its password', () => {
  const path = '/api/display/house?screen=s_1';
  const bins = { when: 'eve', items: [], dates: [{ date: '2026-10-16', ids: ['b_1'] }] };
  a.keepAnswer(path, { today: '2026-10-15', bins, wifi: { cv_1: { qr: 'QRQRQR', password: 'hunter2' }, cv_2: { off: 'guests' } } });
  assert.doesNotMatch([...store.values()].join(), /QRQRQR|hunter2/);
  assert.deepEqual(without(() => a.oldAnswer(path)), { today: '2026-10-15', bins, wifi: { cv_1: { off: 'server' }, cv_2: { off: 'guests' } } });
});

test('of a photo list, the photos that were on screen come, the last one first; all of it when none was', () => {
  const photo = (n) => ({ url: `/media/photos/${n}.jpg?v=1`, source: 'gallery' });
  a.keepAnswer('/api/photos?count=20', { photos: [photo('a'), photo('b'), photo('c'), photo('d')], rule: 'x' });
  assert.equal(without(() => a.oldAnswer('/api/photos?count=20')).photos.length, 4);
  for (const n of ['b', 'd', 'b', 'gone', 'c']) a.photoShown(photo(n).url);
  a.photoShown('https://picsum.photos/id/1/800/600');
  assert.deepEqual(without(() => a.oldAnswer('/api/photos?count=20')), { photos: [photo('c'), photo('b'), photo('d')], rule: 'x' });
});

test('what was kept before private mode is forgotten, what came after stays', async () => {
  a.keepAnswer('/api/display/values', { rev: 1, values: { alarm: { v: 'code 1234' } } });
  a.photoShown('/media/photos/a.jpg?v=1');
  await new Promise((r) => setTimeout(r, 5));
  const began = Date.now();
  a.keepAnswer('/api/weather', { current: {} });
  a.dropAnswers(began);
  assert.deepEqual([...store.keys()].map((k) => k.split('.a.')[1]), ['/api/weather']);
  // and the filtered answer is kept at once, not a minute later
  a.keepAnswer('/api/display/values', { rev: 2, values: {} });
  assert.deepEqual(without(() => a.oldAnswer('/api/display/values')).values, {});
});

test('the oldest answers go when they take too much room, and one that is too large is not kept', async () => {
  const big = 'x'.repeat(190_000);
  for (let i = 0; i < 9; i++) {
    a.keepAnswer(`/api/display/data?i=${i}`, { big });
    await new Promise((r) => setTimeout(r, 2));
  }
  const kept = [...store.keys()].map((k) => k.slice(-1)).sort();
  assert.deepEqual(kept, ['3', '4', '5', '6', '7', '8']);
  a.keepAnswer('/api/display/commute?item=x', { big: big + big });
  assert.equal(without(() => a.oldAnswer('/api/display/commute?item=x')), null);
});
