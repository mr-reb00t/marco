// Kitchen timers (server/timers.js, core/timersCore.js): a restart, the machine's clock being set, two screens and a
// phone at once, changes that arrive late or twice, and the hooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { _resetTimers, changeTimers, timersNow } from '../timers.js';
import { applyTimerOps, RING_MS, sanitizeTimers, TIMERS_MAX } from '../core/timersCore.js';

const id = (n) => `tm_${String(n).padStart(8, '0')}`;
const MIN = 60_000;

function withClock(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-timers-'));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(defaultConfig()));
  store.initStore(dir);
  const at = { wall: Date.parse('2026-05-04T10:00:00Z'), mono: 1000 };
  const clocks = { wall: () => at.wall, mono: () => at.mono };
  _resetTimers(clocks);
  const pass = (ms) => { at.wall += ms; at.mono += ms; };
  try {
    fn({ at, pass, restart: () => { at.mono = 5; _resetTimers(clocks); } });
  } finally {
    _resetTimers();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
const left = (t, v) => t.left ?? t.endsAt - v.now;
const lefts = () => { const v = timersNow(); return Object.fromEntries(v.items.map((t) => [t.name, left(t, v)])); };
const start = (n, ms, name, more = {}) => ({ op: 'start', id: id(n), ms, name, ...more });

test('a restart keeps running and paused timers; one that ended meanwhile still rings, and goes after a while', () => {
  withClock(({ at, pass, restart }) => {
    changeTimers([start(1, 10 * MIN, 'Pasta'), start(2, 30 * MIN, 'Horno'), start(3, 2 * MIN, 'Huevos')]);
    pass(MIN);
    changeTimers([{ op: 'pause', id: id(2) }]);
    // the machine is off for four minutes
    at.wall += 4 * MIN;
    restart();
    assert.deepEqual(lefts(), { Pasta: 5 * MIN, Horno: 29 * MIN, Huevos: -3 * MIN });
    changeTimers([{ op: 'resume', id: id(2) }]);
    pass(RING_MS);
    assert.deepEqual(lefts(), { Pasta: -5 * MIN, Horno: 19 * MIN }, 'the eggs rang long enough');
  });
});

test('setting the clock forwards or back does not change what is left, and says so to the screens', () => {
  withClock(({ at, pass }) => {
    changeTimers([start(1, 10 * MIN, 'Pasta'), start(2, 5 * MIN, 'Té')]);
    changeTimers([{ op: 'pause', id: id(2) }]);
    pass(MIN);
    timersNow();
    const { rev } = timersNow();
    // a Pi without a battery finds the time: a year forwards, then an hour back
    at.wall += 365 * 86_400_000;
    assert.deepEqual(lefts(), { Pasta: 9 * MIN, Té: 5 * MIN });
    at.wall -= 3600_000;
    assert.deepEqual(lefts(), { Pasta: 9 * MIN, Té: 5 * MIN });
    assert.ok(timersNow().rev > rev);
  });
});

test('two screens and a phone: the same change twice counts once, a stop beats a late pause, and time away counts', () => {
  withClock(({ pass }) => {
    const oid = 'op_aaaaaa1';
    changeTimers([start(1, 10 * MIN, 'Pasta', { oid })]);
    changeTimers([start(1, 10 * MIN, 'Pasta', { oid })]);
    changeTimers([{ op: 'add', id: id(1), ms: MIN, oid: 'op_aaaaaa2' }]);
    changeTimers([{ op: 'add', id: id(1), ms: MIN, oid: 'op_aaaaaa2' }]);
    assert.deepEqual(lefts(), { Pasta: 11 * MIN });
    // the other screen stopped it: the late pause and +1 of the first one do nothing
    changeTimers([{ op: 'stop', id: id(1) }]);
    const r = changeTimers([{ op: 'pause', id: id(1) }, { op: 'add', id: id(1), ms: MIN }, { op: 'stop', id: id(1) }]);
    assert.ok(r.results.every((x) => x.ok));
    assert.deepEqual(lefts(), {});
    // started two minutes ago by a screen that could not reach the server, paused one minute later
    pass(5 * MIN);
    changeTimers([start(2, 10 * MIN, 'Arroz', { ago: 2 * MIN }), { op: 'pause', id: id(2), ago: MIN }]);
    assert.deepEqual(lefts(), { Arroz: 9 * MIN });
  });
});

test('one that is ringing gets another minute from now, not from when it ended', () => {
  withClock(({ pass }) => {
    changeTimers([start(1, MIN, 'Té')]);
    pass(3 * MIN);
    assert.deepEqual(lefts(), { Té: -2 * MIN });
    changeTimers([{ op: 'add', id: id(1), ms: MIN }]);
    assert.deepEqual(lefts(), { Té: MIN });
  });
});

test('what is not a timer is refused one by one; a broken file is no timers', () => {
  const now = 1_000_000;
  const empty = sanitizeTimers('nonsense');
  const r = applyTimerOps(empty, [
    { op: 'start', id: 'x', ms: MIN }, start(1, 100, 'corto de más', { oid: 7 }), start(2, 'mucho', ''), null, { op: 'explode', id: id(3) },
    start(4, 60_000, '  <b>Sopa</b>\n de   ajo  '),
  ], { now });
  assert.deepEqual(r.results.map((x) => x.error ?? 'ok'), ['bad_id', 'bad_op', 'bad_time', 'bad_op', 'ok', 'ok']);
  assert.equal(r.state.items[0].name, '<b>Sopa</b> de ajo');
  const full = applyTimerOps(empty, Array.from({ length: TIMERS_MAX + 1 }, (_, i) => start(10 + i, MIN, '')), { now });
  assert.equal(full.results.at(-1).error, 'timers_full');
  assert.deepEqual(sanitizeTimers({ items: [{ id: id(1), ms: MIN }, { id: id(1), ms: MIN, endsAt: 5 }, { id: id(1), ms: MIN, endsAt: 9 }] }).items.map((t) => t.endsAt), [5]);
});
