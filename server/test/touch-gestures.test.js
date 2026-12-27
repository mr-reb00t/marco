// Who gets a stroke on a touch screen (web/display/gestures.ts), what a dragged event becomes (calDragCore.ts), the
// quick menu's memory (quickCore.ts) and the timers of a screen whose server comes and goes (timersFeed.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyTimerOps, sanitizeTimers, timersView } from '../core/timersCore.js';
import { loadWebModules } from './webModules.js';

const [g, nav, drag, quick, feed] = await loadWebModules('/web/display/gestures.ts', '/web/display/nav.ts', '/web/display/calDragCore.ts', '/web/display/quickCore.ts', '/web/display/timersFeed.ts');

/** The arbiter and the carousel's own gesture fed with the same finger, as the page does (strokes.ts, main.ts). */
function hand({ takes = () => true, carousel = true } = {}) {
  let now = 0;
  let timers = [];
  const log = [];
  const clock = {
    now: () => now,
    setTimer: (fn, ms) => { const t = { fn, at: now + ms }; timers.push(t); return t; },
    clearTimer: (t) => { timers = timers.filter((x) => x !== t); },
  };
  const wait = (ms) => {
    const end = now + ms;
    for (;;) {
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      now = next.at;
      timers = timers.filter((t) => t !== next);
      next.fn();
    }
    now = end;
  };
  const car = new nav.CarouselGesture({ ...clock, swipe: () => carousel, hold: () => carousel, act: (a) => { if (a.do !== 'press' && a.do !== 'release') log.push(`carousel ${a.do}${a.dir ? ` ${a.dir}` : ''}`); } });
  const arb = new g.StrokeArbiter({
    ...clock,
    press: () => undefined,
    take: (m) => { const ok = takes(m); if (ok) { log.push(`${m.by} takes`); car.cancel(); } return ok; },
    move: () => undefined,
    end: (m) => log.push(`${m.by} ends`),
    drop: (by) => log.push(`${by} dropped`),
  });
  const NONE = { menu: false, swipe: false, lift: false };
  const down = (x, y, offers = {}, id = 1) => { arb.down({ id, x, y }, { ...NONE, ...offers }); car.down({ id, x, y, type: 'touch' }); };
  const move = (x, y, id = 1) => { arb.move({ id, x, y }); car.move({ id, x, y }); };
  const up = (x, y, id = 1) => { arb.up({ id, x, y }); if (arb.owns(id)) car.cancel(); else car.up({ id, x, y }, 1280); arb.forget(id); };
  const stroke = (from, to, offers, ms = 200, hold = 0) => {
    down(...from, offers);
    wait(hold);
    for (let i = 1; i <= 8; i++) { wait(ms / 8); move(from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8); }
    up(...to);
    const out = log.splice(0);
    return out;
  };
  return { arb, stroke, down, move, up, wait, log };
}

test('sideways on the calendar: the calendar with its switch on, the carousel without it', () => {
  const h = hand();
  assert.deepEqual(h.stroke([600, 300], [300, 310], { swipe: true }), ['swipe takes', 'swipe ends']);
  assert.deepEqual(h.stroke([600, 300], [300, 310], {}), ['carousel step 1']);
  assert.deepEqual(h.stroke([600, 300], [900, 310], {}), ['carousel step -1']);
});

test('up and down is a scroll: nobody takes it', () => {
  const h = hand();
  assert.deepEqual(h.stroke([600, 300], [610, 60], { swipe: true, lift: true }), []);
  assert.equal(h.arb.wants(5, -40), false);
});

test('down from the top edge is the menu, over a calendar too; sideways there is still the calendar', () => {
  const h = hand();
  const at = { menu: true, swipe: true, lift: true };
  assert.deepEqual(h.stroke([600, 8], [620, 300], at), ['menu takes', 'menu ends']);
  assert.deepEqual(h.stroke([600, 8], [300, 20], at), ['swipe takes', 'swipe ends']);
  assert.equal(g.inTopEdge(20, 600), true);
  assert.equal(g.inTopEdge(60, 600), false);
});

test('held still it is picked up before the carousel would stop; then the finger moves it, sideways too', () => {
  const h = hand();
  assert.deepEqual(h.stroke([600, 300], [200, 300], { swipe: true, lift: true }, 300, g.LIFT_MS + 5), ['lift takes', 'lift ends']);
  // lifted where nothing can be picked up: the carousel's hold
  assert.deepEqual(h.stroke([600, 300], [601, 300], {}, 50, nav.HOLD_MS + 5), ['carousel hold']);
  // it cannot be picked up after all: the stroke is let go
  const no = hand({ takes: (m) => m.by !== 'lift' });
  no.down(600, 300, { lift: true });
  no.wait(nav.HOLD_MS + 20);
  assert.deepEqual(no.log, ['carousel hold']);
});

test('moving before the time is up picks nothing up; a quick tap neither', () => {
  const h = hand();
  assert.deepEqual(h.stroke([600, 300], [300, 300], { lift: true }, 200, 200), ['carousel step 1']);
  h.down(10, 300, { lift: true });
  h.wait(120);
  h.up(12, 300);
  h.wait(2000);
  assert.deepEqual(h.log, []);
});

test('a second finger ends it with nothing done, and the next stroke counts again', () => {
  const h = hand();
  h.down(600, 300, { lift: true });
  h.wait(g.LIFT_MS + 1);
  h.down(200, 300, { lift: true }, 2);
  h.up(200, 300, 2);
  h.up(600, 300);
  assert.deepEqual(h.log.splice(0), ['lift takes', 'lift dropped']);
  // the browser takes the pointer in the middle of a swipe
  h.down(600, 300, { swipe: true });
  h.move(560, 300);
  h.arb.lost(1);
  assert.deepEqual(h.log.splice(0), ['swipe takes', 'swipe dropped']);
  assert.deepEqual(h.stroke([600, 300], [300, 300], { swipe: true }), ['swipe takes', 'swipe ends']);
});

test('a swipe counts far enough or fast enough', () => {
  assert.equal(g.swipeGoes(-200, 900, 1000), 1);
  assert.equal(g.swipeGoes(200, 900, 1000), -1);
  assert.equal(g.swipeGoes(-30, 50, 1000), 1);
  assert.equal(g.swipeGoes(-30, 400, 1000), 0);
});

const draft = (o = {}) => ({ title: 'Piano', allDay: false, date: '2026-05-05', endDate: '2026-05-05', startTime: '17:00', endTime: '18:30', repeat: { freq: 'none', interval: 1, until: null, weekdays: [] }, memberId: null, ...o });

test('a moved event keeps its length and stays inside its day; a night one ends the next morning', () => {
  const m = drag.moveDraft(draft(), 2, 45);
  assert.deepEqual([m.date, m.startTime, m.endDate, m.endTime], ['2026-05-07', '17:45', '2026-05-07', '19:15']);
  const late = drag.moveDraft(draft(), 0, 600);
  assert.deepEqual([late.date, late.startTime, late.endDate, late.endTime], ['2026-05-05', '23:45', '2026-05-06', '01:15']);
  assert.equal(drag.moveDraft(draft(), 0, -5000).startTime, '00:00');
  const trip = drag.moveDraft(draft({ allDay: true, startTime: '', endTime: '', endDate: '2026-05-08' }), -7, 30);
  assert.deepEqual([trip.date, trip.endDate, trip.startTime], ['2026-04-28', '2026-05-01', '']);
});

test('all of a weekly event moved from Tuesday to Thursday: its days of the week go along; its end stays after it', () => {
  const weekly = (weekdays, until = null) => draft({ repeat: { freq: 'weekly', interval: 1, until, weekdays } });
  assert.deepEqual(drag.moveDraft(weekly([2, 5]), 2, 0).repeat.weekdays, [0, 4]);
  assert.deepEqual(drag.moveDraft(weekly([]), -3, 0).repeat.weekdays, []);
  assert.equal(drag.moveDraft(weekly([], '2026-05-06'), 4, 0).repeat.until, null);
  assert.equal(drag.moveDraft(weekly([], '2026-06-30'), 4, 0).repeat.until, '2026-06-30');
  assert.equal(drag.moveDraft(draft({ repeat: { freq: 'custom', text: 'x' } }), 0, 15).repeat.freq, 'custom');
});

test('where the finger is on a day of hours', () => {
  assert.equal(drag.minuteAt(0, 480, [7, 23]), 7 * 60);
  assert.equal(drag.minuteAt(245, 480, [7, 23], 30), 15 * 60);
  assert.equal(drag.minuteAt(9999, 480, [7, 24]), 24 * 60 - 15);
  assert.deepEqual(drag.hourOf(15 * 60 + 30), ['15:30', '16:30']);
  assert.deepEqual(drag.hourOf(23 * 60 + 30), ['23:00', '23:59']);
  assert.equal(drag.weekShift(30), 0);
  assert.equal(drag.weekShift(-(drag.WEEK_STILL_PX + drag.WEEK_STEP_PX * 2 + 1)), -45);
});

test('quick menu: a dimming until the morning ends by itself, never darker than one can read', () => {
  const now = Date.parse('2026-05-05T22:30:00Z');
  const until = quick.morningAt(now, 22 * 60 + 30);
  assert.equal(new Date(until).toISOString(), '2026-05-06T06:00:00.000Z');
  assert.equal(quick.morningAt(now, 6 * 60) - now, 24 * 3600_000);
  const kept = JSON.stringify({ b: 0.4, until, v: 0.3 });
  assert.deepEqual(quick.readQuick(kept, now), { b: 0.4, until, v: 0.3 });
  assert.deepEqual(quick.readQuick(kept, until), { b: 1, until: null, v: 0.3 });
  assert.equal(quick.readQuick(JSON.stringify({ b: 0, until: null }), now).b, quick.DIM_MIN);
  // the clock was a year ahead when it was set
  assert.equal(quick.readQuick(JSON.stringify({ b: 0.4, until: now + 365 * 86_400_000 }), now).b, 1);
  for (const bad of [null, 'x', '[]', '{"b":"dark"}']) assert.equal(quick.readQuick(bad, now).b, 1);
});

/** A server with its clock and screens that reach it or not. */
function kitchen() {
  const t = { wall: Date.parse('2026-05-05T10:00:00Z'), mono: 100 };
  let store = sanitizeTimers(null);
  const SKEW = 3_600_000;
  let n = 0;
  const srv = () => t.wall + SKEW;
  const screen = (disk = { v: null }) => {
    const s = { up: true, disk, sent: 0, lose: false };
    s.feed = new feed.TimersFeed({
      mono: () => t.mono, wall: () => t.wall, id: () => `abcdefgh${String(++n).padStart(3, '0')}`,
      read: async () => { if (!s.up) throw new Error('down'); return timersView(store, srv()); },
      send: async (ops) => {
        if (!s.up) return { state: null, gone: false };
        s.sent += ops.length;
        store = applyTimerOps(store, ops, { now: srv() }).state;
        // it arrived, the answer did not
        if (s.lose) { s.lose = false; return { state: null, gone: false }; }
        return { state: timersView(store, srv()), gone: false };
      },
      load: () => disk.v, save: (v) => { disk.v = v; }, changed: () => undefined,
    });
    return s;
  };
  return { t, screen, pass: (ms) => { t.wall += ms; t.mono += ms; }, server: () => timersView(store, srv()).items };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
const MIN = 60_000;

test('timers without the server: set, paused and stopped here, then told with the time that passed', async () => {
  const k = kitchen();
  const a = k.screen();
  const b = k.screen();
  await a.feed.refresh();
  a.up = false;
  a.feed.start(10 * MIN, 'Pasta');
  await settle();
  assert.equal(a.feed.items.length, 1);
  assert.equal(a.feed.waiting, true);
  k.pass(4 * MIN);
  assert.equal(a.feed.left(a.feed.items[0]), 6 * MIN);
  a.up = true;
  await a.feed.refresh();
  await b.feed.refresh();
  assert.equal(b.feed.left(b.feed.items[0]), 6 * MIN, 'the other screen has the time that was left');
  assert.equal(a.feed.waiting, false);
  // both at once: +1 here, stopped there; the stop wins and nothing comes back
  b.feed.do({ op: 'stop', id: b.feed.items[0].id });
  a.feed.do({ op: 'add', id: a.feed.items[0].id, ms: MIN });
  await settle();
  await a.feed.refresh();
  assert.deepEqual([a.feed.items, b.feed.items, k.server()], [[], [], []]);
});

test('timers: an answer that got lost is asked again and counts once', async () => {
  const k = kitchen();
  const a = k.screen();
  a.feed.start(5 * MIN);
  await settle();
  a.lose = true;
  a.feed.do({ op: 'add', id: a.feed.items[0].id, ms: MIN });
  await settle();
  assert.equal(a.feed.waiting, true);
  await a.feed.refresh();
  assert.equal(a.sent, 3);
  assert.equal(a.feed.left(a.feed.items[0]), 6 * MIN);
});

test('timers: a reload during a cut goes on, and setting the clock of the screen changes nothing', async () => {
  const k = kitchen();
  const disk = { v: null };
  const a = k.screen(disk);
  a.feed.start(10 * MIN, 'Horno');
  await settle();
  a.up = false;
  a.feed.do({ op: 'add', id: a.feed.items[0].id, ms: MIN });
  await settle();
  k.pass(MIN);
  const again = k.screen(disk);
  again.up = false;
  again.feed.restore();
  assert.equal(again.feed.left(again.feed.items[0]), 10 * MIN);
  k.t.wall -= 50 * MIN;
  assert.equal(again.feed.left(again.feed.items[0]), 10 * MIN);
  k.t.wall += 50 * MIN;
  again.up = true;
  await again.feed.refresh();
  assert.equal(again.feed.left(again.feed.items[0]), 10 * MIN, 'what waited was sent once');
  assert.equal(k.server().length, 1);
});
