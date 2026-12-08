// Screen care (screen.care, server/core/careCore.js, web/display/care.ts): against image retention on screens that are
// on all day. The validation (stored only when a part is on, ranges, time format), the schedule math (daily, every
// few hours, black windows that cross midnight, time zones), the pixel shift's cycle, then in headless Chrome on the
// demo (skipped without a browser): the shift moves #app, a sweep shows and ends, the black screen covers everything
// and a tap wakes it, and with care off nothing of it is there.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { defaultConfig } from '../core/defaults.js';
import { displayConfig } from '../core/screens.js';
import { validateConfig } from '../core/validate.js';
import {
  blackoutAt, CARE_SHIFT_MS, CARE_SWEEP_COLORS, CARE_SWEEP_STEP_MS, inWindow, minuteOfDay, sanitizeCare, SHIFT_PATH, shiftMaxPx, shiftOffset,
  sweepColorAt, sweepDueAt, sweepMs,
} from '../core/careCore.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const withCare = (care) => {
  const c = defaultConfig();
  c.screens[0].screen.care = care;
  return validateConfig(c);
};
const hm = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));

test('screen.care: absent, empty or all off stores nothing; a config saved before it is as it was', () => {
  assert.equal('care' in validateConfig(defaultConfig()).value.screens[0].screen, false);
  for (const off of [undefined, null, {}, { shift: 'off', sweep: { mode: 'off', at: '03:00', hours: 2, seconds: 30 }, blackout: { on: false, from: '22:00', to: '07:00' }, dimStatic: false }]) {
    const r = withCare(off);
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    assert.equal('care' in r.value.screens[0].screen, false, JSON.stringify(off));
  }
});

test('screen.care: only the parts that are on are stored, and the display gets them', () => {
  const r = withCare({ shift: 'strong', sweep: { mode: 'every', at: '12:00', hours: 6, seconds: 120 }, blackout: { on: true, from: '23:30', to: '06:15' }, dimStatic: true });
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  const want = { shift: 'strong', sweep: { mode: 'every', at: '12:00', hours: 6, seconds: 120 }, blackout: { on: true, from: '23:30', to: '06:15' }, dimStatic: true };
  assert.deepEqual(r.value.screens[0].screen.care, want);
  assert.deepEqual(displayConfig(r.value, r.value.screens[0]).screen.care, want);
  // one part: the others stay out; missing fields of an on part take the defaults
  assert.deepEqual(withCare({ shift: 'soft' }).value.screens[0].screen.care, { shift: 'soft' });
  assert.deepEqual(withCare({ sweep: { mode: 'daily' } }).value.screens[0].screen.care, { sweep: { mode: 'daily', at: '12:00', hours: 4, seconds: 60 } });
  assert.deepEqual(withCare({ blackout: { on: true } }).value.screens[0].screen.care, { blackout: { on: true, from: '01:00', to: '06:00' } });
  assert.deepEqual(withCare({ dimStatic: true, shift: 'off' }).value.screens[0].screen.care, { dimStatic: true });
  // unknown keys are dropped
  assert.deepEqual(withCare({ shift: 'normal', extra: 1 }).value.screens[0].screen.care, { shift: 'normal' });
});

test('screen.care: bad values are errors on their own path, and the part stays off', () => {
  const cases = [
    [{ shift: 'huge' }, 'shift'],
    [{ shift: 4 }, 'shift'],
    [{ sweep: { mode: 'weekly' } }, 'sweep.mode'],
    [{ sweep: { mode: 'daily', at: '25:00' } }, 'sweep.at'],
    [{ sweep: { mode: 'daily', at: '9:00' } }, 'sweep.at'],
    [{ sweep: { mode: 'daily', at: '09:60' } }, 'sweep.at'],
    [{ sweep: { mode: 'every', hours: 3 } }, 'sweep.hours'],
    [{ sweep: { mode: 'every', hours: '4' } }, 'sweep.hours'],
    [{ sweep: { mode: 'daily', seconds: 9 } }, 'sweep.seconds'],
    [{ sweep: { mode: 'daily', seconds: 301 } }, 'sweep.seconds'],
    [{ sweep: { mode: 'daily', seconds: 30.5 } }, 'sweep.seconds'],
    [{ sweep: 'daily' }, 'sweep'],
    [{ blackout: { on: 'yes' } }, 'blackout.on'],
    [{ blackout: { on: true, from: '7pm' } }, 'blackout.from'],
    [{ blackout: { on: true, to: '24:00' } }, 'blackout.to'],
    [{ dimStatic: 1 }, 'dimStatic'],
    ['on', ''],
  ];
  for (const [care, path] of cases) {
    const r = withCare(care);
    const p = `screens[0].screen.care${path ? `.${path}` : ''}`;
    assert.ok(r.errors.some((e) => e.path === p), `${JSON.stringify(care)}: ${JSON.stringify(r.errors)}`);
    assert.equal('care' in r.value.screens[0].screen, false, JSON.stringify(care));
  }
  // the edges of the ranges are fine
  for (const seconds of [10, 300]) assert.equal(withCare({ sweep: { mode: 'daily', seconds } }).ok, true);
  for (const at of ['00:00', '23:59']) assert.equal(withCare({ sweep: { mode: 'daily', at } }).ok, true);
  // the same checks without a config around them
  const errs = [];
  assert.equal(sanitizeCare({ shift: 'x' }, (p, m) => errs.push([p, m])), undefined);
  assert.deepEqual(errs.map(([p]) => p), ['screen.care.shift']);
});

test('schedule: a daily sweep at its minute, every few hours from midnight, never when off', () => {
  const daily = { sweep: { mode: 'daily', at: '04:30', hours: 4, seconds: 60 } };
  const due = (care) => Array.from({ length: 1440 }, (_, n) => n).filter((n) => sweepDueAt(care, n));
  assert.deepEqual(due(daily), [hm('04:30')]);
  for (const hours of [2, 4, 6, 12]) {
    const d = due({ sweep: { mode: 'every', at: '04:30', hours, seconds: 60 } });
    assert.equal(d.length, 24 / hours);
    assert.deepEqual(d, Array.from({ length: 24 / hours }, (_, i) => i * hours * 60));
  }
  assert.deepEqual(due({}), []);
  assert.deepEqual(due({ sweep: { mode: 'off', at: '04:30', hours: 4, seconds: 60 } }), []);
  assert.deepEqual(due(undefined), []);
  assert.equal(sweepMs(60), 60_000);
  assert.equal(sweepMs(9999), 300_000);
  assert.equal(sweepMs(undefined), 60_000);
});

test('schedule: black windows within a day, across midnight, and an empty one', () => {
  const b = (from, to) => ({ blackout: { on: true, from, to } });
  const on = (care) => (s) => blackoutAt(care, hm(s));
  const day = on(b('09:00', '17:00'));
  assert.deepEqual(['08:59', '09:00', '12:00', '16:59', '17:00'].map(day), [false, true, true, true, false]);
  const night = on(b('23:00', '06:30'));
  assert.deepEqual(['22:59', '23:00', '00:00', '03:00', '06:29', '06:30', '12:00'].map(night), [false, true, true, true, true, false, false]);
  assert.equal(on(b('07:00', '07:00'))('07:00'), false);
  assert.equal(blackoutAt({}, hm('03:00')), false);
  assert.equal(inWindow('bad', '06:00', 0), false);
});

test('schedule: the minute of the day follows the screen time zone', () => {
  // 2026-01-15 03:30 UTC
  const ms = Date.UTC(2026, 0, 15, 3, 30);
  assert.equal(minuteOfDay(ms, 'UTC'), hm('03:30'));
  assert.equal(minuteOfDay(ms, 'Europe/Madrid'), hm('04:30'));
  assert.equal(minuteOfDay(ms, 'America/New_York'), hm('22:30'));
  assert.equal(minuteOfDay(ms, 'Asia/Kolkata'), hm('09:00'));
  assert.equal(minuteOfDay(ms, 'Not/AZone'), hm('03:30'));
  // the black window from 23:00 to 06:30 is on in Madrid then and off in Kolkata
  const care = { blackout: { on: true, from: '23:00', to: '06:30' } };
  assert.equal(blackoutAt(care, minuteOfDay(ms, 'Europe/Madrid')), true);
  assert.equal(blackoutAt(care, minuteOfDay(ms, 'Asia/Kolkata')), false);
  assert.equal(blackoutAt(care, minuteOfDay(ms, 'America/New_York')), false);
  // a daily sweep at 04:30 is due at that instant in Madrid only
  assert.equal(sweepDueAt({ sweep: { mode: 'daily', at: '04:30', hours: 4, seconds: 60 } }, minuteOfDay(ms, 'Europe/Madrid')), true);
  assert.equal(sweepDueAt({ sweep: { mode: 'daily', at: '04:30', hours: 4, seconds: 60 } }, minuteOfDay(ms, 'UTC')), false);
});

test('pixel shift: every point of the grid the same time, one small step at a time, within the maximum', () => {
  assert.equal(SHIFT_PATH.length, 50);
  const counts = new Map();
  for (const [x, y] of SHIFT_PATH) counts.set(`${x},${y}`, (counts.get(`${x},${y}`) ?? 0) + 1);
  assert.equal(counts.size, 25);
  assert.ok([...counts.values()].every((n) => n === 2));
  for (let i = 0; i < SHIFT_PATH.length; i++) {
    const [ax, ay] = SHIFT_PATH[i];
    const [bx, by] = SHIFT_PATH[(i + 1) % SHIFT_PATH.length];
    assert.ok(Math.abs(ax - bx) + Math.abs(ay - by) <= 0.5, `step ${i}`);
  }
  // the largest offset: 2 / 4 / 8 px at 1080p, scaled with the shorter side, off: none
  assert.deepEqual(['soft', 'normal', 'strong'].map((l) => shiftMaxPx(l, 1920, 1080)), [2, 4, 8]);
  assert.deepEqual(['soft', 'normal', 'strong'].map((l) => shiftMaxPx(l, 3840, 2160)), [4, 8, 16]);
  assert.deepEqual(['soft', 'normal', 'strong'].map((l) => shiftMaxPx(l, 1280, 720)), [1, 3, 5]);
  assert.equal(shiftMaxPx('off', 1920, 1080), 0);
  assert.deepEqual(shiftOffset(undefined, 123456, 1920, 1080), { x: 0, y: 0 });
  // over one cycle the offsets go from -max to max on each axis, in whole pixels, and change once per interval
  const seen = new Set();
  for (let i = 0; i < 50; i++) {
    const o = shiftOffset('strong', i * CARE_SHIFT_MS + 1000, 1920, 1080);
    assert.ok(Number.isInteger(o.x) && Number.isInteger(o.y) && Math.abs(o.x) <= 8 && Math.abs(o.y) <= 8, JSON.stringify(o));
    assert.deepEqual(shiftOffset('strong', i * CARE_SHIFT_MS + CARE_SHIFT_MS - 1, 1920, 1080), o);
    seen.add(`${o.x},${o.y}`);
  }
  assert.equal(seen.size, 25);
  assert.ok(seen.has('-8,-8') && seen.has('8,8') && seen.has('0,0'));
});

test('sweep colours: black, white, red, green, blue, each for its step, never faster than 3 changes a second', () => {
  assert.deepEqual(CARE_SWEEP_COLORS, ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff']);
  assert.ok(1000 / CARE_SWEEP_STEP_MS < 3);
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => sweepColorAt(i * CARE_SWEEP_STEP_MS + 10)), [...CARE_SWEEP_COLORS, CARE_SWEEP_COLORS[0]]);
  // the fade between two colours (styles.css) is no shorter than half a step
  const css = fs.readFileSync(new URL('../../web/display/styles.css', import.meta.url), 'utf8');
  assert.match(css, /#care-sweep \{[^}]*transition: opacity 1s ease, background-color 1s linear;/);
});

test('the admin: a "Screen care" card in the screen settings, every text in the eight languages, no em dashes', async () => {
  const read = (f) => fs.readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
  const screen = read('web/admin/sections/Screen.tsx');
  assert.match(screen, /<CareCard cfg=\{cfg\} set=\{set\} errors=\{errors\} screenId=\{screenId\} \/>/);
  assert.match(screen, /api\.displayCommand\(\{ action: 'sweep', screens: \[screenId\], seconds: sweep\.seconds \}\)/);
  const dict = read('web/admin/i18n-dict-care.ts');
  for (const f of ['web/admin/i18n-dict-care.ts', 'web/display/care.ts', 'server/core/careCore.js']) assert.equal(read(f).includes('\u2014'), false, f);
  for (const l of ['nl', 'da', 'pl', 'de', 'ca']) assert.match(read(`web/admin/i18n-dict-${l}.ts`), new RegExp(`\\.\\.\\.${l.toUpperCase()}_CARE,`));
  assert.match(read('web/admin/i18n-dict.ts'), /\.\.\.ROWS_CARE[,\]]/);
  assert.ok(dict.includes("'Screen care'"));
});

const chrome = findChrome();
describe('screen care in a browser', { skip: !chrome && 'no Chrome' }, () => {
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
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1200)))');
      const value = await p.eval(expr);
      const errors = p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s));
      return { value, errors };
    } finally {
      await p.close();
    }
  }
  const wait = (ms) => `new Promise((r) => setTimeout(r, ${ms}))`;
  const STATE = `(() => { const r = document.documentElement; const app = document.getElementById('app');
    return { tr: app.style.translate || '', shift: r.classList.contains('care-shift'), dim: r.classList.contains('care-dim'), black: r.classList.contains('care-black'),
      blackShow: !!document.querySelector('#care-black.show'), sweep: !!document.getElementById('care-sweep') }; })()`;

  test('pixel shift: #app moves by the expected offsets, and the layout keeps its size', async () => {
    const { value, errors } = await open('preset=bigCalendar&careShift=strong&careShiftMs=400', `(async () => {
      const app = document.getElementById('app');
      const seen = [];
      for (let i = 0; i < 8; i++) { seen.push(app.style.translate); await ${wait(400)}; }
      const r = app.getBoundingClientRect();
      return { seen, w: app.offsetWidth, h: app.offsetHeight, cls: document.documentElement.classList.contains('care-shift'), size: [Math.round(r.width), Math.round(r.height)] };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.cls, true);
    assert.deepEqual([value.w, value.h], [1920, 1080]);
    assert.deepEqual(value.size, [1920, 1080]);
    // (a zero second value is left out: "-8px" is -8px 0px)
    const offs = value.seen.map((s) => { const [x, y = '0'] = s.split(' '); return [parseFloat(x), parseFloat(y)]; });
    assert.ok(new Set(value.seen).size >= 4, JSON.stringify(value.seen));
    for (const [x, y] of offs) assert.ok([-8, -4, 0, 4, 8].includes(x) && [-8, -4, 0, 4, 8].includes(y), JSON.stringify(value.seen));
  });

  test('pixel shift: the Custom grid still fits (nothing overflows the screen)', async () => {
    const { value, errors } = await open('preset=canvas&careShift=strong', `(() => ({ tr: document.getElementById('app').style.translate,
      over: document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight,
      items: document.querySelectorAll('#canvas .cv-item').length }))()`);
    assert.deepEqual(errors, []);
    assert.ok(value.tr, JSON.stringify(value));
    assert.equal(value.over, false);
    assert.ok(value.items > 0);
  });

  test('refresh sweep: shows over the screen, changes colour slowly, ends by itself', async () => {
    const { value, errors } = await open('preset=bigCalendar&careSweep=3', `(async () => {
      const el = () => document.getElementById('care-sweep');
      await ${wait(300)};
      const a = el() && { bg: getComputedStyle(el()).backgroundColor, z: getComputedStyle(el()).zIndex, text: el().textContent };
      await ${wait(2000)};
      const b = el() && getComputedStyle(el()).backgroundColor;
      await ${wait(2600)};
      return { a, b, gone: !el(), app: getComputedStyle(document.getElementById('app')).visibility };
    })()`);
    assert.deepEqual(errors, []);
    assert.ok(value.a, JSON.stringify(value));
    assert.equal(value.a.z, '49');
    assert.equal(value.a.text, 'Refreshing the screen');
    assert.notEqual(value.b, value.a.bg);
    assert.equal(value.gone, true);
    assert.equal(value.app, 'visible');
  });

  test('refresh sweep: a doorbell ring or an announcement ends it', async () => {
    for (const q of ['doorbell=1', 'announce=info']) {
      const { value } = await open(`preset=bigCalendar&careSweep=30&${q}`, `(async () => {
        await ${wait(1600)};
        return { gone: !document.getElementById('care-sweep'), app: getComputedStyle(document.getElementById('app')).visibility };
      })()`);
      assert.deepEqual(value, { gone: true, app: 'visible' }, q);
    }
  });

  test('refresh sweep: a tap ends it on a touch screen', async () => {
    const tap = await open('preset=bigCalendar&touch=1&careSweep=30', `(async () => {
      await ${wait(600)};
      const el = document.getElementById('care-sweep');
      const text = el?.textContent;
      el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await ${wait(1300)};
      return { text, gone: !document.getElementById('care-sweep') };
    })()`);
    assert.deepEqual(tap.errors, []);
    assert.equal(tap.value.text, 'Refreshing the screenTap to stop');
    assert.equal(tap.value.gone, true);
  });

  test('black at night: covers the screen, a tap wakes it for the idle time, then black again', async () => {
    const { value, errors } = await open('preset=bigCalendar&touch=1&touchIdle=1200&careBlack=1', `(async () => {
      await ${wait(2200)};
      const s0 = ${STATE};
      const cover = getComputedStyle(document.getElementById('care-black'));
      const top = document.elementFromPoint(960, 540)?.id;
      document.getElementById('care-black').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await ${wait(200)};
      const s1 = ${STATE};
      await ${wait(1500)};
      const s2 = ${STATE};
      return { s0, s1, s2, op: cover.opacity, z: cover.zIndex, top, app: getComputedStyle(document.getElementById('app')).visibility };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.s0.blackShow, true);
    assert.equal(value.s0.black, true);
    assert.equal(value.op, '1');
    assert.equal(value.z, '65');
    assert.equal(value.top, 'care-black');
    assert.equal(value.s1.blackShow, false);
    assert.equal(value.s1.black, false);
    assert.equal(value.s2.blackShow, true);
  });

  test('black at night: on a screen without touch a tap does nothing', async () => {
    const { value } = await open('preset=bigCalendar&touch=0&careBlack=1', `(async () => {
      document.getElementById('care-black').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await ${wait(200)};
      return ${STATE};
    })()`);
    assert.equal(value.blackShow, true);
  });

  test('dim fixed parts: the clock a little lower', async () => {
    const { value } = await open('preset=bigCalendar&careDim=1', `(() => ({ dim: document.documentElement.classList.contains('care-dim'), op: getComputedStyle(document.querySelector('.clock')).opacity }))()`);
    assert.equal(value.dim, true);
    assert.equal(value.op, '0.85');
  });

  test('care off: no shift, no sweep, no black screen, nothing dimmed', async () => {
    const { value, errors } = await open('preset=bigCalendar&touch=1', `(async () => { await ${wait(800)}; return { ...${STATE}, op: getComputedStyle(document.querySelector('.clock')).opacity, black: getComputedStyle(document.getElementById('care-black')).opacity }; })()`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value, { tr: '', shift: false, dim: false, black: '0', blackShow: false, sweep: false, op: '1' });
  });

  test('the admin preview: the shift runs, a black window or a due sweep never does', async () => {
    const { value } = await open('preset=bigCalendar&preview=1&careBlack=1&careShift=normal', `(async () => { await ${wait(600)}; return ${STATE}; })()`);
    assert.equal(value.blackShow, false);
    assert.ok(value.tr);
  });
});
