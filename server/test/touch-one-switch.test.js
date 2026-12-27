// Touch, part 5 (#51, #53): the "Touch screen" switch of the admin turns the screen's other touch switches (ticking
// routines, chores and to-dos, the Custom screen's controls) on and off with it, and the server still asks each; "Back
// after" (screen.touchBack) sets the idle time; the routines' filter on the wall (done, skipped, whose cards). The
// server side, then in headless Chrome on the demo (skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { displayConfig, displayFamilyBlock } from '../core/screens.js';
import { validateConfig } from '../core/validate.js';
import { applyChore, displayFamily, emptyState, sanitizeFamily } from '../core/familyCore.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

test('one switch: Touch screen turns ticking on (the server follows it) and the Custom controls with it in the admin', () => {
  const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  const screen = read('web/admin/components/TouchCard.tsx');
  assert.match(screen, /d\.family\.touch = on;\n\s+if \(d\.canvas\) d\.canvas\.touch = on;/);
  // a Custom screen made later on a touch screen takes taps too
  assert.match(read('web/admin/sections/Layout.tsx'), /d\.canvas \?\?= \{ \.\.\.defaultCanvas\(\), touch: d\.screen\.touch === true \}/);
  // ticking follows Touch screen on the server too (since 0.56.1), so a screen saved before 0.56 ticks at once
  const c = defaultConfig();
  c.family = { ...c.family, enabled: true };
  const s = c.screens[0];
  s.layout = { ...s.layout, preset: 'kidsRoutines' };
  s.screen.touch = true;
  const v = validateConfig(c);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  const block = displayFamilyBlock(v.value, v.value.screens[0], false);
  assert.equal(block.touch, true);
  v.value.screens[0].screen.touch = false;
  assert.equal(displayFamilyBlock(v.value, v.value.screens[0], false).touch, false);
  v.value.screens[0].family.touch = true;
  assert.equal(displayFamilyBlock(v.value, v.value.screens[0], false).touch, true);
});

test('screen.touchBack: 1, 2, 5 or 10 minutes, stored only when not 2; passed to the display', () => {
  for (const [v, want] of [[1, 1], [5, 5], [10, 10], [2, undefined]]) {
    const c = defaultConfig();
    c.screens[0].screen.touch = true;
    c.screens[0].screen.touchBack = v;
    const r = validateConfig(c);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal(r.value.screens[0].screen.touchBack, want);
    assert.equal(displayConfig(r.value, r.value.screens[0]).screen.touchBack, want);
  }
  for (const bad of [3, '5', 0, -1, 60, null]) {
    const c = defaultConfig();
    c.screens[0].screen.touchBack = bad;
    const r = validateConfig(c);
    assert.ok(r.errors.some((e) => e.path === 'screens[0].screen.touchBack'), `${bad}: ${JSON.stringify(r.errors)}`);
    assert.equal('touchBack' in r.value.screens[0].screen, false);
  }
  // a config saved before it is as it was
  const plain = validateConfig(defaultConfig());
  assert.equal('touchBack' in plain.value.screens[0].screen, false);
});

test('the screens hear what a parent skipped today (for the filter), not done and without stars; none: no key', () => {
  const MON = '2026-10-12';
  const at = (h) => `${MON}T${h}:00:00.000Z`;
  const errors = [];
  const f = sanitizeFamily({
    enabled: true,
    showPoints: true,
    members: [{ id: 'm_alex', name: 'Alex', kid: true }, { id: 'm_sam', name: 'Sam', kid: true }],
    chores: [
      { id: 'h_bed', memberId: 'm_alex', title: 'Make your bed', emoji: '🛏️', slot: 'morning', points: 1 },
      { id: 'h_teeth', memberId: 'm_sam', title: 'Brush teeth', slot: 'morning', points: 1 },
      { id: 'h_dish', kind: 'turns', memberIds: ['m_alex', 'm_sam'], memberId: 'm_sam', title: 'Dishwasher', points: 2 },
    ],
  }, (path, message) => errors.push({ path, message }));
  assert.deepEqual(errors, []);
  const screen = defaultScreenProfile({ id: 's', slug: 's', name: 'S' });
  const tv = (s, o = {}) => displayFamily({ family: f }, screen, s, { today: MON, hhmm: '10:00', at: at('10'), ...o });
  let s = emptyState();
  assert.equal('skipped' in tv(s), false);
  for (const choreId of ['h_bed', 'h_dish']) {
    const r = applyChore(f, s, { choreId, action: 'skip', date: MON, today: MON, at: at('09') });
    assert.equal(r.error, undefined);
    s = r.state;
  }
  const d = tv(s);
  assert.deepEqual(d.skipped.map((c) => [c.id, c.memberId, c.skip, c.done, c.points]), [['h_bed', 'm_alex', true, false, 0], ['h_dish', 'm_sam', true, false, 0]]);
  assert.equal(d.chores.some((c) => c.id === 'h_bed' || c.id === 'h_dish'), false, 'not among the ones to do');
  // a screen that shows only Alex hears only Alex's
  const one = displayFamily({ family: f }, { ...screen, family: { ...(screen.family ?? {}), memberIds: ['m_alex'] } }, s, { today: MON, hhmm: '10:00', at: at('10') });
  assert.deepEqual(one.skipped.map((c) => c.id), ['h_bed']);
  // private with 'hide': nothing
  assert.equal('skipped' in displayFamily({ family: { ...f, privacy: 'hide' } }, screen, s, { today: MON, private: true }), false);
});

const chrome = findChrome();
describe('touch: back after, the routines filter, in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let web;
  let browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });

  async function open(q, expr, size = { width: 1920, height: 1080 }) {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&style=modern&${q}`, size);
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const value = await p.eval(expr);
      const errors = p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s));
      return { value, errors };
    } finally {
      await p.close();
    }
  }
  const wait = (ms) => `new Promise((r) => setTimeout(r, ${ms}))`;
  const up = (sel) => `document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`;

  test('Routines: the filter shows the skipped ones, hides the done ones, picks whose cards; all back after the idle time', async () => {
    const { value, errors } = await open('preset=kidsRoutines&touch=1&chores=1&now=2026-03-04T18:46&touchIdle=1500', `(async () => {
      const cards = () => document.querySelectorAll('.kr-cards > .k-card[data-member]').length;
      const st = () => ({ cards: cards(), skip: document.querySelectorAll('.k-chore.is-skip').length, done: document.querySelectorAll('.kr-cards .k-chore.is-done').length, on: document.querySelector('.k-filter')?.classList.contains('is-on') ?? null });
      const first = st();
      ${up('[data-kfilter]')};
      await ${wait(150)};
      const sheet = document.querySelector('#cal-sheet');
      const opts = [...sheet.querySelectorAll('[data-kf], [data-kf-person]')].map((b) => b.dataset.kf || b.dataset.kfPerson);
      ${up('#cal-sheet [data-kf="skip"]')};
      await ${wait(100)};
      const skipOn = st();
      ${up('#cal-sheet [data-kf="done"]')};
      await ${wait(100)};
      const doneOff = st();
      ${up('#cal-sheet [data-kf-person="m_mateo"]')};
      await ${wait(100)};
      const mateo = { ...st(), pressed: sheet.querySelector('[data-kf-person="m_mateo"]').getAttribute('aria-pressed'), all: sheet.querySelector('[data-kf="all"]').getAttribute('aria-pressed') };
      const skipRow = document.querySelector('.k-chore.is-skip');
      const tappable = skipRow ? skipRow.tagName + (skipRow.hasAttribute('data-chore') ? ' data-chore' : '') : null;
      await ${wait(2500)};
      return { first, opts, skipOn, doneOff, mateo, tappable, back: st(), closed: !sheet.classList.contains('show') };
    })()`);
    assert.deepEqual(errors, []);
    const v = value;
    assert.equal(v.first.skip, 0);
    assert.equal(v.first.on, false);
    assert.ok(v.first.done > 0);
    assert.ok(v.opts.includes('done') && v.opts.includes('skip') && v.opts.includes('all') && v.opts.includes('m_mateo'), JSON.stringify(v.opts));
    assert.equal(v.skipOn.skip, 1);
    assert.equal(v.skipOn.on, true);
    assert.equal(v.doneOff.done, 0);
    assert.equal(v.mateo.cards, 1);
    assert.equal(v.mateo.pressed, 'true');
    assert.equal(v.mateo.all, 'false');
    assert.equal(v.tappable, 'DIV', 'a skipped row is not a button');
    assert.deepEqual(v.back, v.first);
    assert.equal(v.closed, true);
  });

  test('touch off: no filter button', async () => {
    const { value, errors } = await open('preset=kidsRoutines&touch=0&chores=1&now=2026-03-04T18:46', `document.querySelectorAll('[data-kfilter], .k-chore.is-skip').length`);
    assert.deepEqual(errors, []);
    assert.equal(value, 0);
  });

  test('Custom: a routines card (one person\'s) has its own filter, with no one to pick', async () => {
    const { value, errors } = await open('preset=canvas&shot=family&touch=1&chores=1&now=2026-03-04T18:46', `(async () => {
      const b = document.querySelector('.cv-fam [data-kfilter]');
      if (!b) return { button: false };
      ${up('.cv-fam [data-kfilter]')};
      await ${wait(150)};
      ${up('#cal-sheet [data-kf="skip"]')};
      await ${wait(150)};
      return { button: true, skip: document.querySelectorAll('.cv-fam .k-chore.is-skip').length, who: document.querySelectorAll('#cal-sheet [data-kf-person]').length };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.button, true);
    assert.equal(value.skip, 1);
    assert.equal(value.who, 0);
  });
});
