// The WebGL effects on a small GPU (web/display/glTune.ts): the steps down when the frame rate stays low, with a fake
// clock and an in-memory localStorage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadWebModules } from './webModules.js';

const [tune] = await loadWebModules('/web/display/glTune.ts');
const { GlTuner, nextTier, tierFx, parseGlScale, SLOW_MS, SETTLE_MS, KEEP_MS } = tune;

const ALL = { lens: true, rich: true, ambient: true };

function memStore() {
  const m = new Map();
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

/** A tuner on a fake clock; `run(sec, fps, want, live)` feeds one sample a second. */
function rig(opts = {}) {
  let t = 1_000_000;
  const store = opts.store ?? memStore();
  const tuner = new GlTuner({ now: () => t, store, ...opts });
  const steps = [];
  const run = (sec, fps, want = 30, live = ALL) => {
    for (let i = 0; i < sec; i++) {
      t += 1000;
      const s = tuner.sample(fps, want, live);
      if (s !== null) steps.push([Math.round(t / 1000), s]);
    }
  };
  return { tuner, store, steps, run, advance: (ms) => (t += ms), now: () => t };
}

test('nextTier: the next step that takes something off the screen now', () => {
  assert.equal(nextTier(0, ALL), 1);
  assert.equal(nextTier(1, ALL), 2);
  assert.equal(nextTier(2, ALL), 3);
  assert.equal(nextTier(3, ALL), null);
  // sun rays: no lenses to take away, so 'rich' goes straight to 'simple'
  assert.equal(nextTier(0, { lens: false, rich: true, ambient: true }), 2);
  // already 'simple' by config: only the backdrop is left
  assert.equal(nextTier(0, { lens: false, rich: false, ambient: true }), 3);
  assert.equal(nextTier(0, { lens: false, rich: false, ambient: false }), null);
});

test('tierFx: what each step leaves of the settings', () => {
  assert.deepEqual(tierFx('rich', 0), { fx: 'rich', lens: true, ambient: true });
  assert.deepEqual(tierFx('rich', 1), { fx: 'rich', lens: false, ambient: true });
  assert.deepEqual(tierFx('rich', 2), { fx: 'simple', lens: false, ambient: true });
  assert.deepEqual(tierFx('rich', 3), { fx: 'simple', lens: false, ambient: false });
  assert.equal(tierFx('off', 2).fx, 'off', 'off stays off');
  assert.equal(tierFx('simple', 3).fx, 'simple');
});

test('parseGlScale: 0.25 to 1, anything else ignored', () => {
  assert.equal(parseGlScale('0.5'), 0.5);
  assert.equal(parseGlScale('0.1'), 0.25);
  assert.equal(parseGlScale('3'), 1);
  for (const v of [null, undefined, '', 'abc', '0', '-1']) assert.equal(parseGlScale(v), null, String(v));
});

test('more than 10 s under 20 fps steps down once, then measures again from zero', () => {
  const { tuner, run, steps } = rig();
  tuner.setScreen('k', 'rich');
  run(SETTLE_MS / 1000, 5); // settling: not counted
  run(SLOW_MS / 1000, 12);
  assert.deepEqual(steps, [], 'exactly 10 s is not more than 10 s');
  run(1, 12);
  assert.equal(steps.length, 1);
  assert.equal(tuner.tier, 1);
  // after a step the page settles again, then needs another full stretch
  run(SETTLE_MS / 1000 + SLOW_MS / 1000, 12);
  assert.equal(tuner.tier, 1);
  run(1, 12);
  assert.equal(tuner.tier, 2);
  run(60, 12);
  assert.equal(tuner.tier, 3);
  run(120, 1);
  assert.equal(tuner.tier, 3, 'nothing left to take away');
  assert.deepEqual(steps.map((s) => s[1]), [1, 2, 3]);
});

test('one good second resets the count; never goes back up during the session', () => {
  const { tuner, run } = rig();
  tuner.setScreen('k', 'rich');
  run(SETTLE_MS / 1000, 30);
  for (let i = 0; i < 6; i++) {
    run(9, 15);
    run(1, 25);
  }
  assert.equal(tuner.tier, 0, 'never 10 s in a row');
  run(12, 15);
  assert.equal(tuner.tier, 1);
  run(600, 30);
  assert.equal(tuner.tier, 1, 'fast again, still the lower step');
});

test('the idle rate (sun rays, 15 fps) is judged against 80 % of what the engine aims at; a black screen is not judged', () => {
  const { tuner, run } = rig();
  tuner.setScreen('k', 'rich');
  run(30, 14, 15);
  assert.equal(tuner.tier, 0, '14 of 15 is fine');
  run(30, 1.5, 2);
  assert.equal(tuner.tier, 0, 'black at night (2 fps) is no measure');
  run(12, 10, 15);
  assert.equal(tuner.tier, 1);
});

test('a long gap (page hidden, timers stopped) starts the count again', () => {
  const { tuner, run, advance } = rig();
  tuner.setScreen('k', 'rich');
  run(SETTLE_MS / 1000, 30);
  run(8, 10);
  advance(60_000);
  run(1, 10);
  run(8, 10);
  assert.equal(tuner.tier, 0);
  run(3, 10);
  assert.equal(tuner.tier, 1);
});

test('kept per screen with its settings: same settings come back lower, other settings or an old entry start over', () => {
  const store = memStore();
  const a = rig({ store });
  a.tuner.setScreen('marco.gltier.x.s1', 'rich|aurora|webgl');
  a.run(SETTLE_MS / 1000 + 11, 8);
  assert.equal(a.tuner.tier, 1);
  const saved = JSON.parse(store.getItem('marco.gltier.x.s1'));
  assert.equal(saved.tier, 1);
  assert.equal(saved.sig, 'rich|aurora|webgl');

  // the next session (a reload) on the same screen: starts at the kept step
  const b = rig({ store });
  b.tuner.setScreen('marco.gltier.x.s1', 'rich|aurora|webgl');
  assert.equal(b.tuner.tier, 1);
  // another screen of the carousel has its own
  b.tuner.setScreen('marco.gltier.x.s2', 'rich|aurora|webgl');
  assert.equal(b.tuner.tier, 0);
  b.tuner.setScreen('marco.gltier.x.s1', 'rich|aurora|webgl');
  assert.equal(b.tuner.tier, 1, 'and back');

  // the effect settings changed in the admin: from the top, the stale entry gone
  b.tuner.setScreen('marco.gltier.x.s1', 'simple|aurora|webgl');
  assert.equal(b.tuner.tier, 0);
  assert.equal(store.getItem('marco.gltier.x.s1'), null);

  // an entry older than KEEP_MS is tried again
  store.setItem('k3', JSON.stringify({ tier: 2, sig: 's', at: 0 }));
  const c = rig({ store });
  c.advance(KEEP_MS);
  c.tuner.setScreen('k3', 's');
  assert.equal(c.tuner.tier, 0);
  // garbage is ignored
  store.setItem('k4', '{nope');
  c.tuner.setScreen('k4', 's');
  assert.equal(c.tuner.tier, 0);
});

test('no storage, or storage that throws: steps for the session only', () => {
  const bad = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
  for (const store of [null, bad]) {
    const r = rig({ store });
    r.tuner.setScreen('k', 's');
    r.run(SETTLE_MS / 1000 + 11, 5);
    assert.equal(r.tuner.tier, 1);
  }
});

test('the display wires it only for a small GPU, and the engine keeps normal devices on the direct path', () => {
  const main = fs.readFileSync(new URL('../../web/display/main.ts', import.meta.url), 'utf8');
  assert.match(main, /if \(!lowPower \|\| !glTuneOn \|\| tuner\) return;/);
  assert.match(main, /glScaleParam \?\? \(lowPower \? GL_SCALE_LOW : 1\)/);
  const engine = fs.readFileSync(new URL('../../web/display/gl/engine.ts', import.meta.url), 'utf8');
  assert.match(engine, /scale = 1;/);
  assert.match(engine, /if \(this\.scale < 1\) \{/);
});
