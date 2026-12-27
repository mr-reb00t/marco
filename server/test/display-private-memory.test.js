// Private mode empties what the feeds of the display keep of a screen (web/display/*Feed.ts, ownPhotos.ts), and an answer
// that was on its way when it began never comes back in. In Node, with the few browser parts they use.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';

const kept = new Map();
globalThis.localStorage = {
  get length() { return kept.size; },
  key: (i) => [...kept.keys()][i] ?? null,
  getItem: (k) => kept.get(k) ?? null,
  setItem: (k, v) => void kept.set(k, String(v)),
  removeItem: (k) => void kept.delete(k),
};
globalThis.location = new URL('http://192.168.1.20:3000/d/key');
globalThis.window = globalThis;
globalThis.addEventListener = () => {};
globalThis.document = { hidden: false, addEventListener: () => {}, documentElement: { dataset: {}, classList: { toggle() {}, add() {}, remove() {}, contains: () => false } }, getElementById: () => null, querySelector: () => null };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent: 'test', language: 'en' } });

// (the feeds ask again on timers: they do not keep the test running)
for (const k of ['setTimeout', 'setInterval']) {
  const real = globalThis[k];
  globalThis[k] = (...a) => real(...a).unref();
}

let waiting = [];
globalThis.fetch = (url) => new Promise((resolve) => waiting.push({ url: String(url), answer: (body) => resolve(new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })) }));
const [{ HaFeed }, { ValuesFeed }, { DataFeed }, { NowPlayingFeed }, { CommuteFeed }, { HouseFeed }, { OwnPhotos }, store, identity] = await loadWebModules(
  '/web/display/haFeed.ts', '/web/display/valuesFeed.ts', '/web/display/dataFeed.ts', '/web/display/nowPlayingFeed.ts', '/web/display/commuteFeed.ts', '/web/display/houseFeed.ts', '/web/display/ownPhotos.ts', '/web/display/store.ts', '/web/display/identity.ts',
);
const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };
const cfg = (item) => ({ revision: 1, screenId: 's_1', screen: {}, layout: { preset: 'canvas' }, canvas: { items: [{ id: 'cv_1', v: '1', pos: {}, props: {}, ...item }] }, widgets: [] });

const ACCOUNT = 'sp_0123456789abcdef';
const FEEDS = [
  ['Home Assistant', HaFeed, cfg({ kind: 'ha.entity' }), { rev: 1, conn: 'ok', states: { 'cv_1:0': { d: 'sensor', v: '21', c: [] } } }, (f) => f.state('cv_1:0')?.v],
  ['pushed values', ValuesFeed, cfg({ kind: 'value', props: { key: 'k' } }), { rev: 1, values: { k: { v: 21, at: 1 } } }, (f) => f.get('k')?.v],
  ['data cards', DataFeed, cfg({ kind: 'market' }), { items: { cv_1: { kind: 'market', coins: [] } } }, (f) => f.get('cv_1')?.kind],
  ['what plays', NowPlayingFeed, { ...cfg({ kind: 'clock.digital' }), layout: { preset: 'bigCalendar' }, canvas: null, screen: { nowPlaying: ACCOUNT } }, { items: { [ACCOUNT]: { title: 'Song' } }, next: 60 }, (f) => f.get(ACCOUNT)?.title],
  ['travel times', CommuteFeed, cfg({ kind: 'commute', props: { sig: 'a', routes: [{ id: 'r', mode: 'driving', name: 'Work' }], refreshMin: 10 } }), { keySet: true, fetchedAt: '', routes: [{ id: 'r', name: 'Work' }] }, (f) => f.get('cv_1')?.routes[0].name],
  ['household cards', HouseFeed, cfg({ kind: 'note' }), { today: '2026-10-05', notes: { cv_1: { rev: 1 } } }, (f) => f.data()?.today],
];
for (const [name, Feed, config, answer, read] of FEEDS) {
  test(`${name}: gone when private mode begins, also what was on its way`, async () => {
    waiting = [];
    const f = new Feed(() => {});
    f.config(config);
    waiting.shift().answer(answer);
    await settle();
    assert.ok(read(f), 'shown before');
    // another screen: nothing of this one
    f.forget('s_other');
    f.refresh();
    if (name === 'travel times') f.ask('cv_1');
    const late = waiting.shift();
    assert.ok(read(f), 'still shown');
    f.forget('s_1');
    assert.equal(read(f), undefined);
    late?.answer(answer);
    await settle();
    assert.equal(read(f), undefined, 'the old answer does not come back in');
    for (const w of waiting) assert.ok(w !== late);
  });
}

test('the photos of a card: gone, asked for again, and an old answer does not come back in', async () => {
  waiting = [];
  const p = new OwnPhotos({ screen: () => 's_1', demo: () => false, mock: () => null, fallback: () => null, fondo: () => null, changed: () => {} });
  const block = { source: 'gallery', stockTopic: '', order: 'name' };
  p.want('cv_1', block);
  waiting.shift().answer({ photos: [{ url: '/media/photos/a.jpg' }] });
  await settle();
  assert.equal(p.get('cv_1').photos.length, 1);
  p.refresh();
  const late = waiting.shift();
  p.forget('s_other');
  assert.equal(p.get('cv_1').photos.length, 1);
  p.forget('s_1');
  assert.equal(p.get('cv_1'), null);
  late.answer({ photos: [{ url: '/media/photos/a.jpg' }] });
  await settle();
  assert.equal(p.get('cv_1'), null);
  p.refresh();
  waiting.shift().answer({ photos: [] });
  await settle();
  assert.deepEqual(p.get('cv_1').photos, []);
});

test('a browser that may not keep anything: what was there goes and nothing is written', () => {
  kept.set('cs.clientId', 'd_12345678');
  store.saveCache('events', { hash: 'a' });
  store.saveScreenCache('s_1', 'events', { hash: 'a' });
  kept.set('marco.timers.k_key', '{}');
  assert.equal(kept.size, 4);
  identity.setKeeps(false);
  store.saveCache('events', { hash: 'b' });
  store.saveScreenCache('s_1', 'events', { hash: 'b' });
  assert.deepEqual([...kept.keys()], ['cs.clientId'], 'its own id stays');
  identity.setKeeps(true);
  store.saveCache('events', { hash: 'c' });
  assert.equal(kept.size, 2);
});
