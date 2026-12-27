// The switches that make a screen easier to read and the options of the Simple day layout: stored only when on (an
// upgraded screen keeps its config as it was), wrong values refused with their path, and sent to the display.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from '../core/validate.js';
import { defaultConfig } from '../core/defaults.js';
import { displayConfig } from '../core/screens.js';

const FLAGS = ['highContrast', 'easyReading', 'lessMotion'];
const withScreen = (edit) => {
  const c = defaultConfig();
  c.family = { ...c.family, enabled: true, members: [{ id: 'ana', name: 'Ana', color: '#ff5a4e' }] };
  edit(c.screens[0], c);
  return validateConfig(c);
};

test('off is not stored: a screen that never used them validates to what it was', () => {
  const plain = withScreen(() => {});
  const off = withScreen((s) => {
    for (const k of FLAGS) s.screen[k] = false;
    s.layout.simpleDay = { face: false, later: false, forId: '' };
  });
  assert.equal(off.ok, true, JSON.stringify(off.errors));
  assert.deepEqual(off.value, plain.value);
});

test('what is on is kept, survives a second save and reaches the display', () => {
  const { ok, value, errors } = withScreen((s) => {
    for (const k of FLAGS) s.screen[k] = true;
    s.layout.preset = 'simpleDay';
    s.layout.simpleDay = { face: true, later: true, forId: 'ana' };
  });
  assert.equal(ok, true, JSON.stringify(errors));
  assert.deepEqual(validateConfig(value).value, value);
  const d = displayConfig(value, value.screens[0]);
  assert.deepEqual(FLAGS.map((k) => d.screen[k]), [true, true, true]);
  assert.equal(d.layout.preset, 'simpleDay');
  assert.deepEqual(d.layout.simpleDay, { face: true, later: true, forId: 'ana' });
});

test('wrong values are refused with their path; a person who left the family is forgotten', () => {
  const bad = withScreen((s) => {
    s.screen.highContrast = 'yes';
    s.layout.simpleDay = { face: 1 };
  });
  assert.equal(bad.ok, false);
  const paths = bad.errors.map((e) => e.path);
  assert.ok(paths.includes('screens[0].screen.highContrast'), paths.join());
  assert.ok(paths.includes('screens[0].layout.simpleDay.face'), paths.join());
  const gone = withScreen((s) => { s.layout.simpleDay = { later: true, forId: 'nobody' }; });
  assert.equal(gone.ok, true, JSON.stringify(gone.errors));
  assert.deepEqual(gone.value.screens[0].layout.simpleDay, { later: true });
});
