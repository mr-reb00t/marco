// Issue #59, a Rotativa swiped on a touch screen. The core keeps "Cambiar solo al deslizar" (props.swipeOnly, absent
// when off) on a Rotativa and on a small Rotativa of a group, and the display gets it. In headless Chrome on the demo's
// 'swipe' screen (mockCanvas.ts; skipped without a browser): with touch on (?touch=1) a sideways stroke goes to the
// next or the previous card, a short or vertical one does not, a tap is no swipe (the card under it gets it, the
// Rotativa stays), the dots say where it is and a tap on one goes there, "only by swiping" never turns on its own,
// and a swipe holds the timer for the touch idle time (?touchIdle=). With touch off nothing of it is there.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { canvasDefaults, defaultCanvas, defaultItemStyle, projectCanvas, sanitizeCanvas } from '../core/canvasCore.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const collector = () => {
  const errors = [];
  return { errors, err: (p, m) => errors.push({ p, m }), warn() {} };
};
const run = (items) => {
  const c = collector();
  const out = sanitizeCanvas(c, 'canvas', { ...defaultCanvas(), items }, {}, {});
  return { c, out };
};
const card = (id, kind) => ({ id, kind, props: canvasDefaults(kind) });
const rotator = (props = {}, cards = null) => ({
  id: 'cv_rot00001', kind: 'rotator', pos: { zone: 'main', x: 0, y: 0, size: 'l', w: 12, h: 12 }, style: defaultItemStyle(),
  props: { ...canvasDefaults('rotator'), cards: cards ?? [card('cv_card0001', 'todo'), card('cv_card0002', 'birthdays'), card('cv_card0003', 'message')], ...props },
});
const screen = (canvas) => ({ id: 's1', layout: { preset: 'canvas' }, screen: { orientation: 'auto' }, canvas });

test('"Cambiar solo al deslizar" is kept when on, left out when off, and anything but a boolean is an error', () => {
  const on = run([rotator({ swipeOnly: true })]);
  assert.deepEqual(on.c.errors, []);
  assert.equal(on.out.items[0].props.swipeOnly, true);
  for (const v of [false, undefined]) {
    const r = run([rotator({ swipeOnly: v })]);
    assert.deepEqual(r.c.errors, []);
    assert.equal('swipeOnly' in r.out.items[0].props, false, String(v));
  }
  const bad = run([rotator({ swipeOnly: 'yes' })]);
  assert.ok(bad.c.errors.some((e) => e.p === 'canvas.items[0].props.swipeOnly'), JSON.stringify(bad.c.errors));
  // a new Rotativa has it off
  assert.equal('swipeOnly' in canvasDefaults('rotator'), false);
  // the display gets it, and turning it on is a new hash
  const p = projectCanvas(screen(on.out));
  assert.equal(p.items[0].props.swipeOnly, true);
  assert.notEqual(p.items[0].v, projectCanvas(screen(run([rotator()]).out)).items[0].v);
});

test('a small Rotativa of a group keeps it too, and the display gets it', () => {
  const nest = (extra) => ({ id: 'cv_nst00001', kind: 'rotator', props: { everySec: 8, dots: true, cards: [card('cv_wx000001', 'weather.forecast'), card('cv_wx000002', 'weather.hourly')], ...extra } });
  const group = (extra) => ({ id: 'cv_grp00001', kind: 'group', props: { dir: 'rows', cards: [card('cv_mem00001', 'date'), nest(extra)] } });
  const r = run([rotator({}, [card('cv_card0001', 'todo'), group({ swipeOnly: true })])]);
  assert.deepEqual(r.c.errors, []);
  assert.equal(r.out.items[0].props.cards[1].props.cards[1].props.swipeOnly, true);
  assert.equal(projectCanvas(screen(r.out)).items[0].props.cards[1].props.cards[1].props.swipeOnly, true);
  const off = run([rotator({}, [card('cv_card0001', 'todo'), group({})])]);
  assert.equal('swipeOnly' in off.out.items[0].props.cards[1].props.cards[1].props, false);
  assert.equal('swipeOnly' in projectCanvas(screen(off.out)).items[0].props.cards[1].props.cards[1].props, false);
  const bad = run([rotator({}, [card('cv_card0001', 'todo'), group({ swipeOnly: 1 })])]);
  assert.ok(bad.c.errors.some((e) => /cards\[1\]\.props\.cards\[1\]\.props\.swipeOnly$/.test(e.p)), JSON.stringify(bad.c.errors));
});

const LAND = { width: 1920, height: 1080 };
const wait = (ms) => `new Promise((r) => setTimeout(r, ${ms}))`;

/**
 * In the page: __rot(i) is the i-th Rotativa's state (the card on show, its dots, whether it swipes); __swipe(i, dx,
 * dy) strokes it with pointer events from its middle, in steps (`mouse`: with a mouse); __tapDot(i, n) taps a dot.
 */
const HELPERS = `(() => {
  const rots = () => [...document.querySelectorAll('.cv-item[data-kind="rotator"] .cv-body.cv-rot')];
  window.__rot = (i) => {
    const r = rots()[i];
    const slides = [...r.children].filter((e) => e.classList.contains('cv-rot-slide'));
    const on = slides.find((s) => s.classList.contains('is-on'));
    const dots = r.querySelector(':scope > .cv-rot-dots');
    return {
      on: on ? on.dataset.card : null,
      order: slides.map((s) => s.dataset.card),
      swipe: r.classList.contains('is-swipe'),
      touchAction: getComputedStyle(r).touchAction,
      dots: dots.hidden ? null : [...dots.children].map((d) => d.classList.contains('is-on')),
      dotsTake: getComputedStyle(dots).pointerEvents,
      styled: slides.filter((s) => s.style.transform || s.style.opacity).length,
      // the cards not on show that can be seen now (a fade that runs, say)
      ghosts: slides.filter((s) => s !== on && Number(getComputedStyle(s).opacity) > 0.02).length,
      drag: r.classList.contains('is-drag') || r.classList.contains('is-settle'),
    };
  };
  let pid = 10;
  window.__swipe = async (i, dx, dy = 0, opts = {}) => {
    const r = rots()[i];
    const b = r.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    const at = opts.target ? r.querySelector(opts.target) : document.elementFromPoint(x, y);
    const id = ++pid;
    const type = opts.mouse ? 'mouse' : 'touch';
    const ev = (kind, cx, cy) => new PointerEvent(kind, { bubbles: true, cancelable: true, composed: true, pointerId: id, pointerType: type, isPrimary: true, button: kind === 'pointermove' ? -1 : 0, buttons: kind === 'pointerup' ? 0 : 1, clientX: cx, clientY: cy });
    at.dispatchEvent(ev('pointerdown', x, y));
    const steps = opts.steps ?? 6;
    const mid = [];
    for (let k = 1; k <= steps; k++) {
      at.dispatchEvent(ev('pointermove', x + (dx * k) / steps, y + (dy * k) / steps));
      // (stepMs 0: the whole stroke at once, a flick however busy the machine is)
      if (opts.stepMs !== 0) await new Promise((res) => setTimeout(res, opts.stepMs ?? 30));
      if (k === Math.ceil(steps / 2)) {
        const on = [...r.children].find((e) => e.classList.contains('is-on'));
        // (how far the card on show moved, against how far the finger did)
        mid.push({ styled: window.__rot(i).styled, moved: on.getBoundingClientRect().left - b.left, finger: (dx * k) / steps });
      }
    }
    at.dispatchEvent(ev('pointerup', x + dx, y + dy));
    // (a tap: the click a browser sends after it)
    if (Math.hypot(dx, dy) < 5) at.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, clientX: x + dx, clientY: y + dy }));
    return { mid: mid[0] ?? null, target: at.className };
  };
  /**
   * A pointer down (and up, unless \`up\` is false) on the middle of the i-th Rotativa (or on \`target\` in it, as the
   * screen would find it while the slides move), not moving.
   */
  window.__press = (i, { type = 'touch', up = true, move = 0, target = '' } = {}) => {
    const r = rots()[i];
    const b = r.getBoundingClientRect();
    const x = b.left + b.width / 2;
    const y = b.top + b.height / 2;
    const at = target ? r.querySelector(target) : document.elementFromPoint(x, y);
    const id = ++pid;
    const ev = (kind, cx) => new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: id, pointerType: type, isPrimary: true, button: kind === 'pointermove' ? -1 : 0, buttons: kind === 'pointerup' ? 0 : 1, clientX: cx, clientY: y });
    at.dispatchEvent(ev('pointerdown', x));
    if (move) at.dispatchEvent(ev('pointermove', x + move));
    if (up) at.dispatchEvent(ev('pointerup', x + move));
  };
  window.__tapDot = (i, n) => {
    const d = rots()[i].querySelector(':scope > .cv-rot-dots').children[n];
    const b = d.getBoundingClientRect();
    const id = ++pid;
    const ev = (kind) => new PointerEvent(kind, { bubbles: true, cancelable: true, pointerId: id, pointerType: 'touch', isPrimary: true, button: 0, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 });
    d.dispatchEvent(ev('pointerdown'));
    d.dispatchEvent(ev('pointerup'));
  };
  return true;
})()`;

const chrome = findChrome();
describe('a Rotativa swiped on a touch screen (#59), in a browser', { skip: !chrome && 'no Chrome' }, () => {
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

  async function open(q) {
    const p = await browser.page(`${web.url}/?demo=1&lang=en&style=modern&preset=canvas&shot=swipe&${q}`, LAND);
    await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
    await p.eval(HELPERS);
    return p;
  }
  const errorsOf = (p) => p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s));

  test('touch on: a swipe goes to the next or the previous card, following the finger; the dots follow; a short or vertical stroke does not', { timeout: 60_000 }, async () => {
    const p = await open('touch=1&touchIdle=60000');
    try {
      let s = await p.eval('__rot(0)');
      assert.equal(s.swipe, true);
      assert.equal(s.touchAction, 'pan-y');
      assert.equal(s.dotsTake, 'auto');
      assert.equal(s.order.length, 3);
      assert.equal(s.on, s.order[0]);
      assert.deepEqual(s.dots, [true, false, false]);
      // to the left: the next card; the card and the next one follow the finger while it moves
      const st = await p.eval('__swipe(0, -220)');
      assert.equal(st.mid.styled, 2, 'two slides follow the finger');
      assert.ok(Math.abs(st.mid.moved - st.mid.finger) < 2, JSON.stringify(st.mid));
      // settled (0.26 s) and 0.1 s later: with the fade (the default) the card that went out does not come back to
      // fade out over the new one
      await p.eval(wait(360));
      s = await p.eval('__rot(0)');
      assert.equal(s.on, s.order[1]);
      assert.equal(s.ghosts, 0, 'no card but the one on show can be seen');
      assert.equal(s.drag, false);
      assert.deepEqual(s.dots, [false, true, false]);
      assert.equal(s.styled, 0, 'at rest again');
      // to the right: back
      await p.eval('__swipe(0, 220)');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[0]);
      // to the right from the first: round to the last
      await p.eval('__swipe(0, 220)');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[2]);
      // a short stroke snaps back; a vertical one is a scroll
      await p.eval('__swipe(0, -16, 0, { steps: 2, stepMs: 120 })');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[2]);
      await p.eval('__swipe(0, -40, 260)');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[2]);
      // a quick flick goes, even if short
      await p.eval('__swipe(0, -36, 0, { steps: 2, stepMs: 0 })');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[0]);
      // a mouse drags it too
      await p.eval('__swipe(0, -240, 0, { mouse: true })');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[1]);
      // a tap while a swipe settles: the swipe ends where it went and nothing stays in the drag state (the timer's
      // changes keep their fade). The tap only stops the slides: what was under the finger when it went down (a row
      // of the card going out, a birthday that opens a sheet; on a slow device the slides have hardly moved yet) does
      // not get it. (In one go in the page, so the tap comes 80 ms after the lift whatever the machine, inside the
      // 260 ms settle.)
      const before = (await p.eval('__rot(0)')).on;
      const outRow = JSON.stringify(`.cv-rot-slide[data-card="${before}"] [data-tcd], .cv-rot-slide[data-card="${before}"] [data-eid]`);
      assert.ok(await p.eval(`!!document.querySelector(${outRow})`), 'a row on the card going out');
      await p.eval(`__swipe(0, -220).then(() => ${wait(80)}).then(() => __press(0, { target: ${outRow} }))`);
      await p.eval(wait(100));
      s = await p.eval('__rot(0)');
      assert.notEqual(s.on, before);
      assert.deepEqual([s.drag, s.styled, s.ghosts], [false, 0, 0]);
      assert.equal(await p.eval('!!document.querySelector("#cal-sheet.show, #cal-sheet.open")'), false, 'the tap opened nothing');
      // a mouse pressed and let go outside before it decided: the next stroke still swipes
      await p.eval("__press(0, { type: 'mouse', up: false, move: 4 })");
      await p.eval('__swipe(0, -220)');
      await p.eval(wait(450));
      assert.notEqual((await p.eval('__rot(0)')).on, s.on);
      // touch-action: pan-y on the Rotativa, not forced on what is in it: a slider keeps its own 'none', a list that
      // scrolls says pan-y itself
      assert.deepEqual(await p.eval(`(() => {
        const slide = document.querySelector('.cv-item[data-kind="rotator"] .cv-rot-slide.is-on');
        const add = (cls) => { const e = document.createElement('div'); e.className = cls; slide.appendChild(e); const v = getComputedStyle(e).touchAction; e.remove(); return v; };
        return [add('cv-slider'), add('cv-ha-shutter'), add('t-scroll'), add('plain')];
      })()`), ['none', 'none', 'pan-y', 'auto']);
      // a tap on a dot goes to that card
      await p.eval('__tapDot(0, 2)');
      await p.eval(wait(100));
      s = await p.eval('__rot(0)');
      assert.equal(s.on, s.order[2]);
      assert.deepEqual(s.dots, [false, false, true]);
      // (the screen's carousel is not there: nothing else moved, and no sheet opened)
      assert.equal(await p.eval('!!document.querySelector("#cal-sheet.show, #cal-sheet.open")'), false);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.close();
    }
  });

  test('a tap is not a swipe: the card under it gets it and the Rotativa stays; a swipe that starts on a row opens nothing', { timeout: 60_000 }, async () => {
    const p = await open('touch=1&touchIdle=60000');
    try {
      const s = await p.eval('__rot(0)');
      // the birthdays (the second card): its rows open a sheet when tapped
      await p.eval('__swipe(0, -220)');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[1]);
      const row = `.cv-rot-slide[data-card="${s.order[1]}"] [data-tcd], .cv-rot-slide[data-card="${s.order[1]}"] [data-eid]`;
      assert.ok(await p.eval(`!!document.querySelector(${JSON.stringify(row)})`), 'a row to tap');
      const open = 'document.getElementById("cal-sheet")?.classList.contains("show") === true';
      // a swipe that starts on a row: the next card, no sheet
      await p.eval(`__swipe(0, -220, 0, { target: ${JSON.stringify(row)} })`);
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[2]);
      assert.equal(await p.eval(open), false);
      await p.eval(`__swipe(0, 220)`);
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, s.order[1]);
      // a tap on it: its sheet, and the Rotativa stays on the birthdays
      await p.eval(`__swipe(0, 0, 0, { target: ${JSON.stringify(row)}, steps: 1 })`);
      await p.eval(wait(400));
      assert.equal(await p.eval(open), true);
      assert.equal((await p.eval('__rot(0)')).on, s.order[1]);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.close();
    }
  });

  test('"only by swiping" never turns on its own; a swipe holds the timer of the other for the idle time, then it carries on', { timeout: 60_000 }, async () => {
    const p = await open('touch=1&touchIdle=10000');
    try {
      const a = await p.eval('__rot(0)');
      const b = await p.eval('__rot(1)');
      assert.equal(b.swipe, true);
      // the first one (every 8 s) is swiped: its timer is held for the idle time (10 s here), longer than its 8 s
      await p.eval('__swipe(0, -220)');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(0)')).on, a.order[1]);
      // past 6 s (the second one's 5 s): the second never turns
      await p.eval(wait(6000));
      assert.equal((await p.eval('__rot(0)')).on, a.order[1]);
      assert.equal((await p.eval('__rot(1)')).on, b.on);
      // past 9 s: its 8 s are over, but the swipe holds it
      await p.eval(wait(2800));
      assert.equal((await p.eval('__rot(0)')).on, a.order[1]);
      // past the idle time it carries on by itself; the second is still on its first card
      await p.eval(wait(2600));
      assert.equal((await p.eval('__rot(0)')).on, a.order[2]);
      assert.equal((await p.eval('__rot(1)')).on, b.on);
      // it goes by a swipe
      await p.eval('__swipe(1, -200)');
      await p.eval(wait(450));
      assert.equal((await p.eval('__rot(1)')).on, b.order[1]);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.close();
    }
  });

  test('touch off: no swipe, no dots that take taps, and "only by swiping" keeps its timer', { timeout: 60_000 }, async () => {
    const p = await open('touch=0');
    try {
      const a = await p.eval('__rot(0)');
      const b = await p.eval('__rot(1)');
      assert.equal(a.swipe, false);
      assert.notEqual(a.touchAction, 'pan-y');
      assert.equal(a.dotsTake, 'none');
      await p.eval('__swipe(0, -220)');
      await p.eval(wait(450));
      a.after = (await p.eval('__rot(0)')).on;
      assert.equal(a.after, a.order[0]);
      assert.equal((await p.eval('__rot(0)')).styled, 0);
      // the second one ("only by swiping") turns every 5 s here
      await p.eval(wait(5200));
      assert.notEqual((await p.eval('__rot(1)')).on, b.on);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.close();
    }
  });
});
