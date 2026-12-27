// Display carousel controller (web/display/carousel.ts) with a fake clock: it switches at the slot boundary, refreshes
// the next screen before it shows, holds while an alert is on screen and then jumps to the synced step, stays put
// when a screen has no data, follows the schedule and the night hold, and stop() leaves no timer behind.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';

const [{ CarouselController, PREFETCH_LEAD, REST_WAIT_MS }] = await loadWebModules('/web/display/carousel.ts');

/** A virtual clock with timers. */
function fakeClock(start) {
  let now = start;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimer: (id) => timers.delete(id),
    pending: () => timers.size,
    /** Move the clock forward, running every timer that comes due (in order). */
    async advance(ms) {
      const end = now + ms;
      for (;;) {
        let next = null;
        for (const [id, t] of timers) if (t.at <= end && (!next || t.at < next[1].at)) next = [id, t];
        if (!next) break;
        timers.delete(next[0]);
        now = Math.max(now, next[1].at);
        next[1].fn();
        await new Promise((r) => setImmediate(r));
      }
      now = end;
      await new Promise((r) => setImmediate(r));
    },
  };
}

const cfgOf = (screenId, extra = {}) => ({ revision: 1, screenId, screen: { name: screenId, language: 'en', nightMode: { enabled: false, from: '23:00', to: '07:00', dim: 0.3 } }, ...extra });
const BLOCK = {
  id: 'v_loop', slug: 'loop', name: 'Loop', enabled: true, transition: 'fade', holdOnAlert: true, nightRotate: false,
  offScreenId: 'a', schedule: [],
  steps: [{ screenId: 'a', slug: 'aa', name: 'A', seconds: 60 }, { screenId: 'b', slug: 'bb', name: 'B', seconds: 20 }],
};

/** Controller on a fake clock at the start of a loop (epoch multiple of the 80 s cycle). */
function setup({ block = BLOCK, failFor = new Set(), alert = () => false, night = () => false, pin = null, frozen = false, upcoming } = {}) {
  const t0 = 80_000 * 25_000_000; // a slot boundary: step "a" starts
  const clock = fakeClock(t0);
  const shown = [];
  const fetched = [];
  const c = new CarouselController(block, 'Europe/Lisbon', 'a', {
    now: clock.now,
    night,
    alertOn: alert,
    fetch: async (id, parts) => {
      fetched.push([id, [...parts].sort().join(','), clock.now() - t0]);
      if (failFor.has(id)) throw new Error('offline');
      return { config: parts.includes('config') ? cfgOf(id) : undefined, events: { events: [], hash: id }, countdowns: { items: [] }, photos: { photos: [] } };
    },
    show: (id) => shown.push([id, clock.now() - t0]),
    upcoming,
    pin,
    frozen,
    setTimer: clock.setTimer,
    clearTimer: clock.clearTimer,
  });
  c.put('a', 'config', cfgOf('a'));
  c.put('a', 'events', { events: [], hash: 'a' });
  return { c, clock, shown, fetched, t0 };
}

test('switches exactly at the slot boundary, after refreshing the next screen ahead of time', async () => {
  const { c, clock, shown, fetched } = setup();
  c.start();
  await clock.advance(60_000 - PREFETCH_LEAD - 1);
  assert.deepEqual(shown, []);
  assert.equal(fetched.filter(([id]) => id === 'b').length, 0, 'nothing for b yet');
  await clock.advance(1);
  assert.deepEqual(fetched.find(([id]) => id === 'b'), ['b', 'config,countdowns,events,photos', 60_000 - PREFETCH_LEAD]);
  await clock.advance(PREFETCH_LEAD + 100);
  assert.equal(shown.length, 1);
  assert.equal(shown[0][0], 'b');
  assert.ok(shown[0][1] >= 60_000 && shown[0][1] < 60_100, `switched at ${shown[0][1]}`);
  await clock.advance(20_000);
  assert.deepEqual(shown.map((s) => s[0]), ['b', 'a']);
  // a second loop needs no new request for b (fresh data), only events once they are a minute old
  const before = fetched.filter(([id]) => id === 'b').length;
  await clock.advance(60_000);
  const after = fetched.filter(([id]) => id === 'b');
  assert.equal(after.length, before + 1);
  assert.ok(!after.at(-1)[1].includes('config'), 'config is not refetched without a new revision');
  c.stop();
  assert.equal(clock.pending(), 0, 'stop() clears its timers');
});

test('upcoming: the next screen is announced with its data before the switch (its first photo loads then)', async () => {
  const ahead = [];
  const { c, clock, shown, t0 } = setup({ upcoming: (id, b) => ahead.push([id, clock.now() - t0, !!b.config]) });
  c.start();
  await clock.advance(60_000 - PREFETCH_LEAD + 10);
  assert.deepEqual(ahead, [['b', 60_000 - PREFETCH_LEAD, true]]);
  assert.deepEqual(shown, []);
  await clock.advance(PREFETCH_LEAD + 100);
  assert.equal(shown[0]?.[0], 'b');
  assert.equal(ahead.length, 1, 'once per switch');
  c.stop();
});

test('a new config revision makes the other screens refresh their config before they show', async () => {
  const { c, clock, fetched } = setup();
  c.start();
  await clock.advance(61_000);
  const n = fetched.length;
  c.revisionSeen(2);
  await clock.advance(80_000);
  const b = fetched.slice(n).filter(([id]) => id === 'b');
  assert.ok(b.some(([, parts]) => parts.includes('config')), JSON.stringify(b));
  c.stop();
});

test('an alert on screen holds the step; when it is gone the display jumps to the synced step', async () => {
  let alert = false;
  const { c, clock, shown } = setup({ alert: () => alert });
  c.start();
  await clock.advance(55_000);
  alert = true;
  await clock.advance(10_000);
  assert.deepEqual(shown, [], 'held on a while the alert is on screen');
  await clock.advance(10_000); // 75 s: still inside b's slot
  alert = false;
  await clock.advance(1_500);
  assert.equal(shown.length, 1);
  assert.equal(shown[0][0], 'b');
  // held past b's whole slot: straight back to a, never a late b
  const r = setup({ alert: () => alert });
  alert = true;
  r.c.start();
  await r.clock.advance(85_000);
  alert = false;
  await r.clock.advance(1_500);
  assert.deepEqual(r.shown, []);
  c.stop();
  r.c.stop();
});

test('no data for the next screen: stays on the current one and tries again at the next step', async () => {
  const { c, clock, shown } = setup({ failFor: new Set(['b']) });
  c.start();
  await clock.advance(200_000);
  assert.deepEqual(shown, []);
  c.stop();
});

test('schedule: outside the window the off screen stays; night mode holds it unless nightRotate', async () => {
  // a window that never runs at this hour: 03:00-03:01 on Sundays only
  const block = { ...BLOCK, offScreenId: 'b', schedule: [{ id: 'p_1', enabled: true, days: [0], from: '03:00', to: '03:01' }] };
  const off = setup({ block });
  assert.equal(off.c.phase().mode, 'off'); // the fake clock starts on a Wednesday
  off.c.start();
  await off.clock.advance(1_000);
  assert.deepEqual(off.shown.map((s) => s[0]), ['b']);
  await off.clock.advance(200_000);
  assert.deepEqual(off.shown.map((s) => s[0]), ['b'], 'no rotation outside the schedule');
  off.c.stop();
  const night = setup({ block: { ...BLOCK, offScreenId: 'b' }, night: () => true });
  night.c.put('b', 'config', cfgOf('b'));
  night.c.put('b', 'events', { events: [], hash: 'b' });
  assert.equal(night.c.phase().mode, 'night');
  night.c.start();
  await night.clock.advance(1_000);
  assert.deepEqual(night.shown.map((s) => s[0]), ['b']);
  await night.clock.advance(200_000);
  assert.deepEqual(night.shown.map((s) => s[0]), ['b']);
  night.c.stop();
  const rotating = setup({ block: { ...BLOCK, nightRotate: true }, night: () => true });
  assert.equal(rotating.c.phase().mode, 'rotate');
  rotating.c.stop();
});

test('?step= pins one screen, ?carousel=0 stays on the first step', async () => {
  const pinned = setup({ pin: 'bb' });
  pinned.c.start();
  await pinned.clock.advance(200_000);
  assert.deepEqual(pinned.shown.map((s) => s[0]), ['b']);
  pinned.c.stop();
  const frozen = setup({ frozen: true });
  frozen.c.start();
  await frozen.clock.advance(200_000);
  assert.deepEqual(frozen.shown, []);
  frozen.c.stop();
});

test('show() gets the animation settings and a switch number every TV agrees on', async () => {
  const infos = [];
  const block = { ...BLOCK, transition: 'random', transitionSpeed: 'slow' };
  const { c, clock } = setup({ block });
  // wrap show to see the third argument
  const orig = c['d'].show;
  c['d'].show = (id, b, info) => {
    infos.push([id, info]);
    orig(id, b, info);
  };
  c.start();
  await clock.advance(60_100);
  await clock.advance(20_000);
  assert.deepEqual(infos.map(([id]) => id), ['b', 'a']);
  const [first, second] = infos.map(([, i]) => i);
  assert.equal(first.transition, 'random');
  assert.equal(first.speed, 'slow');
  assert.equal(first.seed, 'v_loop');
  assert.equal(second.n, first.n + 1);
  c.stop();
  const plain = setup({ block: { ...BLOCK, transitionSpeed: undefined } });
  const got = [];
  plain.c['d'].show = (_id, _b, info) => got.push(info);
  plain.c.start();
  await plain.clock.advance(60_100);
  assert.equal(got[0].speed, 'normal', 'a block from an older server');
  plain.c.stop();
});

test('tryNext (the admin "Probar"): next step at once, then the clock no longer moves it', async () => {
  const { c, clock, shown } = setup();
  c.start();
  c.tryNext();
  await clock.advance(10);
  assert.deepEqual(shown.map((s) => s[0]), ['b']);
  await clock.advance(200_000);
  assert.deepEqual(shown.map((s) => s[0]), ['b'], 'stays on the screen it went to');
  c.tryNext();
  await clock.advance(10);
  assert.deepEqual(shown.map((s) => s[0]), ['b', 'a']);
  c.stop();
  assert.equal(clock.pending(), 0);
});

// ---- private mode and what may have changed meanwhile
/** A carousel at A whose answers for B the test gives itself. */
function answered({ now = 0 } = {}) {
  const shown = [];
  const timers = [];
  const asks = [];
  const c = new CarouselController(BLOCK, 'Europe/Lisbon', 'a', {
    now: () => now, night: () => false, alertOn: () => false,
    fetch: (id, parts) => new Promise((resolve) => asks.push({ id, parts, resolve })),
    show: (id, b) => shown.push([id, b.dirty, b.events?.hash ?? null]),
    setTimer: (fn, ms) => timers.push([ms, fn]), clearTimer: () => {},
  });
  const fill = (id, hash, extra) => {
    c.put(id, 'config', cfgOf(id, { todo: { items: ['secret'] }, ...extra }), now);
    c.put(id, 'events', { events: [], hash }, now);
    c.put(id, 'countdowns', { items: [], hash }, now);
    c.put(id, 'photos', { photos: [] }, now);
  };
  fill('a', 'a1');
  fill('b', 'b1');
  return { c, shown, asks, fill, timers };
}
const bare = (c) => ({ revision: c.revision, screenId: c.screenId, bare: true });
const turn = () => new Promise((r) => setImmediate(r));

test('private mode on another screen: what is here of it goes at once, and its turn comes with nothing when nobody answers', async () => {
  const { c, shown, asks } = answered();
  c.hide('b', bare);
  const b = c.bundle('b');
  assert.deepEqual([b.config, b.events, b.countdowns, b.photos, b.dirty], [{ revision: 1, screenId: 'b', bare: true }, null, null, null, true]);
  c.visitScreen('b');
  asks[0].resolve({});
  await turn();
  assert.deepEqual(shown, [['b', true, null]]);
  c.stop();
});

test('a changed screen is shown as changed when its config, or the events for it, do not come', async () => {
  for (const got of [{}, { config: cfgOf('b', { privacy: { active: true } }) }]) {
    const { c, shown, asks } = answered();
    c.invalidate('b');
    c.visitScreen('b');
    assert.deepEqual(asks[0].parts, ['config'], 'the settings first');
    asks[0].resolve(got);
    await turn();
    asks[1]?.resolve({});
    await turn();
    assert.deepEqual(shown.map((x) => x[1]), [true], 'main.ts shows only the time');
    c.stop();
  }
});

test('an answer asked for before private mode began is not used: it is asked again', async () => {
  const { c, shown, asks } = answered();
  c.invalidate('b');
  c.visitScreen('b');
  c.hide('b', bare);
  asks[0].resolve({ config: cfgOf('b'), events: { events: [], hash: 'open' }, countdowns: { items: [] } });
  await turn();
  assert.deepEqual([shown, asks.length, c.bundle('b').events], [[], 2, null]);
  asks[1].resolve({ config: cfgOf('b', { privacy: { active: true } }), events: { events: [], hash: 'busy' }, countdowns: { items: [] } });
  await turn();
  assert.deepEqual(shown, [['b', false, 'busy']]);
  c.stop();
});

test('after a save every other screen is asked for before its turn; without an answer it shows what there is', async () => {
  for (const got of [{}, { config: cfgOf('b', { revision: 2 }) }]) {
    const { c, shown, asks } = answered();
    c.revisionSeen(2);
    c.visitScreen('b');
    assert.deepEqual([shown.length, asks[0].parts.includes('config')], [0, true]);
    asks[0].resolve(got);
    await turn();
    asks[1]?.resolve({});
    await turn();
    assert.deepEqual(shown, [['b', false, 'b1']]);
    c.stop();
  }
});

test('after a save a screen that is private does not show what it had: the save may hide more', async () => {
  const { c, shown, asks, fill } = answered();
  fill('b', 'busy', { privacy: { active: true } });
  c.revisionSeen(2);
  c.visitScreen('b');
  asks[0].resolve({});
  await turn();
  assert.deepEqual(shown.map((x) => x[1]), [true]);
  c.stop();
});

test('a screen whose privacy schedule began is asked for before its turn', async () => {
  const at = (ms) => new Date(ms).toISOString();
  const now = 1_800_000_000_000;
  const { c, shown, asks, fill } = answered({ now });
  fill('b', 'b1', { privacy: { active: false, next: at(now - 1000), ahead: [[at(now - 1000), at(now + 3600_000)]] } });
  c.visitScreen('b');
  assert.deepEqual([shown.length, asks.length], [0, 1]);
  c.stop();
});

test('after a cut, a screen that is not private shows its last events when the new ones fail or are slow', async () => {
  for (const slow of [false, true]) {
    const { c, shown, asks, timers } = answered();
    c.invalidate();
    c.visitScreen('b');
    asks[0].resolve({ config: cfgOf('b', { privacy: { active: false } }) });
    await turn();
    assert.deepEqual([shown, asks[1].parts.includes('events')], [[], true], 'the new events have a moment');
    if (slow) timers.find(([ms]) => ms === REST_WAIT_MS)[1]();
    else asks[1].resolve({});
    await turn();
    assert.deepEqual(shown, [['b', false, 'b1']], slow ? 'slow' : 'failed');
    // its next turn does not wait for them again
    c.visitScreen('a');
    asks.find((x) => x.id === 'a').resolve({ config: cfgOf('a') });
    await turn();
    timers.filter(([ms]) => ms === REST_WAIT_MS).at(-1)[1]();
    await turn();
    c.visitScreen('b');
    assert.deepEqual(shown.map((x) => x[0]), ['b', 'a', 'b']);
    c.stop();
  }
});

test('events that private mode took away are not back without an answer, also once it ended', async () => {
  const { c, shown, asks } = answered();
  c.hide('b', bare);
  c.visitScreen('b');
  asks[0].resolve({ config: cfgOf('b', { privacy: { active: false } }) });
  await turn();
  assert.deepEqual(shown, [['b', true, null]]);
  c.stop();
});
