// What people do by touch, with real touch events (Input.dispatchTouchEvent) in headless Chrome on the real server
// behind the Vite dev server: the quick menu, a swipe on the calendar with and without a carousel, a new event where
// the finger is, an event moved to another day and hour with Undo, a series that asks, one that does not move, the PIN,
// kitchen timers on two screens and through a cut, and a meal. Skipped without a browser. With MARCO_SHOT_DIR set it
// leaves screenshots of every new surface there.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { canvasDefaults, defaultCanvas, defaultItemStyle } from '../core/canvasCore.js';
import { mealsForDate } from '../core/familyCore.js';
import { validateConfig } from '../core/validate.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, listDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess } from '../displayAccess.js';
import { _resetPrivacy, applyPrivacy, screenPrivacy } from '../privacy.js';
import { _resetFamily } from '../family.js';
import { _resetTimers, timersNow } from '../timers.js';
import { _resetPin, setPin } from '../touchPin.js';
import { flushUndo } from '../undo.js';
import { _resetTouchRates } from '../routes/touch.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = findChrome();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAF0lEQVR42mOMymtiIAUwMZAIRjXQRAMARxYBXP/o5IYAAAAASUVORK5CYII=', 'base64');
const MORE = { menu: true, swipeCalendar: true, swipePhotos: true, hold: true, meals: true, undo: true };
const SIZES = { tablet: { width: 1024, height: 600 }, wide: { width: 1280, height: 800 }, tall: { width: 1080, height: 1920 }, full: { width: 1920, height: 1080 }, tab8: { width: 800, height: 1280 } };

describe('what people do by touch, in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser, today;
  const realFetch = globalThis.fetch;
  const item = (id, title, date, more = {}) => ({ id, title, emoji: '', color: '#4ea8de', location: '', notes: '', allDay: false, date, endDate: date, startTime: '17:00', endTime: '18:00', repeat: { freq: 'none', interval: 1, until: null, weekdays: [] }, exceptions: [], countdown: false, ...more });
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-touch-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'open';
    c.localEvents.name = 'Marco';
    today = localDate(new Date(), c.datetime.timezone);
    c.family.enabled = true;
    c.family.members = [{ id: 'm_lucia', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null }];
    Object.assign(c.family.meals, { enabled: true, slots: ['lunch', 'dinner'], useTemplate: true, template: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { lunch: ['Lentejas', 'Paella', 'Pollo asado', 'Macarrones', 'Merluza', 'Tortilla', 'Cocido'][d], dinner: 'Crema de calabaza' }])) });
    c.birthdays.items = [{ id: 'b_abuela1', name: 'Abuela', month: +addDays(today, 2).slice(5, 7), day: +addDays(today, 2).slice(8), year: null }];
    c.localEvents.items = [item('l_dentista', 'Dentista', today), item('l_piano0001', 'Piano', addDays(today, 1), { repeat: { freq: 'weekly', interval: 1, until: null, weekdays: [] } })];
    c.family.chores = [{ id: 'r_dientes', title: 'Dientes', emoji: '🪥', memberId: 'm_lucia', days: [0, 1, 2, 3, 4, 5, 6], slot: 'any', points: 2 }];
    const base = (id, slug, name, mut = () => {}) => {
      const s = defaultScreenProfile({ id, slug, name });
      Object.assign(s.screen, { touch: true, touchEdit: true, touchMore: { ...MORE }, timers: true, language: 'es' });
      s.screen.nightMode.enabled = false;
      Object.assign(s.calendar, { weeks: 4, maxEventsPerDay: 4, startOn: 'today' });
      s.background.enabled = false;
      mut(s);
      return s;
    };
    const card = (id, kind, x, y, w, h, props = {}) => ({ id, kind, pos: { zone: 'main', x, y, size: 'm', w, h }, style: defaultItemStyle(), props: { ...canvasDefaults(kind), ...props } });
    c.screens = [
      base('s_main', 'cocina', 'Cocina', (s) => { s.screen.touchMore.screens = ['s_today']; }),
      base('s_today', 'hoy', 'Hoy', (s) => { s.layout.preset = 'today'; }),
      base('s_week', 'semana', 'Semana', (s) => { s.calendar.view = 'week'; }),
      base('s_plain', 'normal', 'Normal', (s) => { delete s.screen.touchMore.swipeCalendar; }),
      base('s_meals', 'comidas', 'Comidas', (s) => { s.layout.preset = 'kidsMeals'; s.screen.style = 'modern'; }),
      base('s_kids', 'rutinas', 'Rutinas', (s) => { s.layout.preset = 'kidsRoutines'; s.screen.style = 'modern'; s.family.touch = true; }),
      base('s_rot', 'rotativa', 'Rotativa', (s) => {
        s.layout.preset = 'canvas';
        const inside = (id, kind) => ({ id, kind, props: canvasDefaults(kind), style: defaultItemStyle() });
        s.canvas = { ...defaultCanvas(), touch: true, items: [{ ...card('cv_rot0001', 'rotator', 0, 0, 24, 16), props: { ...canvasDefaults('rotator'), everySec: 600, cards: [inside('cv_rmon001', 'calendar.month'), inside('cv_rclk001', 'clock.digital')] } }] };
      }),
      base('s_free', 'libre', 'Libre', (s) => {
        s.layout.preset = 'canvas';
        s.screen.style = 'modern';
        s.canvas = { ...defaultCanvas(), touch: true, items: [
          card('cv_clock001', 'clock.digital', 0, 0, 8, 4), card('cv_timers01', 'timers', 0, 4, 8, 8), card('cv_month001', 'calendar.month', 8, 0, 16, 12), card('cv_timers02', 'timers', 0, 12, 4, 2), card('cv_meals001', 'meals.week', 8, 12, 16, 4),
        ] };
      }),
    ];
    // (at the end: the tests name the first ones by their place)
    c.screens.push(
      base('s_tv', 'tele', 'Tele', (s) => { s.screen.touch = false; delete s.screen.touchMore; delete s.screen.touchEdit; }),
      base('s_photo', 'fotos', 'Fotos', (s) => {
        s.layout.preset = 'canvas';
        s.background.source = 'gallery';
        s.canvas = { ...defaultCanvas(), touch: true, items: [card('cv_photo009', 'photo', 0, 0, 20, 14)] };
      }),
    );
    c.defaultScreen = 's_main';
    c.carousels.items = [{ id: 'v_mixta00001', name: 'Mixta', slug: 'mixta', enabled: true, steps: [{ screenId: 's_meals', seconds: 600 }, { screenId: 's_tv', seconds: 600 }], transition: 'none', swipe: true, dots: 'always' }, { id: 'car_1', name: 'Vuelta', slug: 'vuelta', enabled: true, steps: [{ screenId: 's_plain', seconds: 600 }, { screenId: 's_main', seconds: 600 }], transition: 'none', swipe: true, holdPause: true, dots: 'always' }];
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.mkdirSync(path.join(dir, 'photos'));
    for (const n of 'abcdefghijkl') fs.writeFileSync(path.join(dir, 'photos', `${n}.png`), PNG);
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    for (const reset of [_resetDisplays, _resetPoll, _resetDisplayAccess, _resetPrivacy, _resetFamily, _resetTimers, _resetPin]) reset();
    setServerVersion('test');
    await ensurePassword();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    await flushUndo();
    _resetTimers();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => { server.close(r); });
    globalThis.fetch = realFetch;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const until = async (p, expr, ms = 15000) => {
    const end = Date.now() + ms * PATIENCE;
    for (;;) {
      const v = await p.eval(expr);
      if (v || Date.now() > end) return v;
      await wait(100);
    }
  };
  const settle = async (fn, ms = 12000) => {
    const end = Date.now() + ms;
    for (;;) {
      const v = await fn();
      if (v || Date.now() > end) return v;
      await wait(100);
    }
  };
  const shot = async (p, name) => {
    if (!process.env.MARCO_SHOT_DIR) return;
    fs.mkdirSync(process.env.MARCO_SHOT_DIR, { recursive: true });
    await toFront(p);
    await wait(350);
    fs.writeFileSync(path.join(process.env.MARCO_SHOT_DIR, `${name}.png`), await p.screenshot());
  };
  const open = async (screen, q = '', size = SIZES.wide, ready = '#app:not(.booting)') => {
    const p = await browser.page(`${web.url}/?screen=${screen}&lite=1${q}`, size);
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    assert.ok(await until(p, `!!document.querySelector(${JSON.stringify(ready)}) && !document.querySelector('#app.booting')`), `${screen} is there`);
    await wait(400);
    return p;
  };
  const at = (p, sel, text = '') => p.eval(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width > 0 && e.textContent.includes(${JSON.stringify(text)}));
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2, w: b.width, h: b.height };
  })()`);
  const pt = ({ x, y }) => ({ x, y });
  // (two pages in the timers' test: only the one in front draws and hears a finger)
  let front = null;
  const toFront = async (p) => { if (front !== p) { front = p; await p.send('Page.bringToFront'); await wait(100); } };
  const down = async (p, a) => { await toFront(p); await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt(a)] }); };
  const move = (p, a) => p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pt(a)] });
  const up = async (p) => { await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await wait(80); };
  /** From `a` to `b`, held first for `hold` ms; `mid` runs before the finger lifts. */
  const drag = async (p, a, b, { hold = 0, lifts = true, steps = 8, mid = null } = {}) => {
    await down(p, a);
    if (hold) await wait(hold);
    // (a busy machine picks it up later; moving before that would be a scroll)
    if (hold && lifts) assert.ok(await until(p, `document.documentElement.classList.contains('is-dragging')`), 'picked up');
    for (let i = 1; i <= steps; i++) {
      await move(p, { x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps });
      await wait(16);
    }
    if (mid) await mid();
    await up(p);
  };
  const tap = async (p, sel, text = '') => {
    let a = await at(p, sel, text);
    // (what was just asked for, or came to another screen first, takes a moment on a busy machine)
    for (let i = 0; !a && i < 50; i++) { await wait(100); a = await at(p, sel, text); }
    assert.ok(a, `nothing to tap: ${sel} ${text}`);
    await down(p, a);
    await up(p);
    await wait(120);
  };
  const TITLE = `document.querySelector('#calendar .cal-title')?.textContent ?? ''`;
  const SHEET = `(() => { const s = document.getElementById('cal-sheet'); return s?.classList.contains('show') ? s.innerText : ''; })()`;
  const TOAST = `document.querySelector('#nav-toast.show')?.textContent ?? ''`;
  const UNDO = `document.querySelector('#undo-pill.show')?.textContent ?? ''`;
  const MENU = `document.getElementById('qm')?.classList.contains('show') ?? false`;
  const items = () => store.getConfig().localEvents.items;
  const clean = (p) => assert.deepEqual(p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|favicon/i.test(s)), []);
  /** Buttons inside the screen and no smaller than a finger. */
  const fits = async (p, box, name, min = 56) => {
    const r = await p.eval(`(() => { const c = document.querySelector(${JSON.stringify(box)}).getBoundingClientRect(); const bs = [...document.querySelectorAll(${JSON.stringify(`${box} button`)})].map((e) => ({ t: e.textContent, r: e.getBoundingClientRect() })).filter((x) => x.r.width > 0); return { card: [c.left, c.top, innerWidth - c.right, innerHeight - c.bottom].map(Math.round), out: bs.filter((x) => x.r.left < -1 || x.r.right > innerWidth + 1 || x.r.top < -1 || x.r.bottom > innerHeight + 1).map((x) => x.t), small: bs.filter((x) => Math.min(x.r.width, x.r.height) < ${min}).map((x) => x.t + ' ' + Math.round(x.r.width) + 'x' + Math.round(x.r.height)) }; })()`);
    assert.ok(r.card.every((x) => x >= -1), `${name}: ${r.card}`);
    assert.deepEqual([r.out, r.small], [[], []], name);
  };

  test('the calendar follows a sideways finger; without its switch it stays; in a carousel its switch decides', async () => {
    const p = await open('cocina');
    try {
      const now = await p.eval(TITLE);
      const a = await at(p, '#calendar .cal-weeks');
      await drag(p, a, { x: a.x - 300, y: a.y + 10 });
      assert.ok(await until(p, `${TITLE} !== ${JSON.stringify(now)}`), 'the next ones');
      assert.equal(await p.eval(SHEET), '', 'a swipe opens no day');
      await drag(p, a, { x: a.x + 300, y: a.y });
      assert.ok(await until(p, `${TITLE} === ${JSON.stringify(now)}`), 'and back');
      await drag(p, a, { x: a.x + 6, y: a.y - 200 });
      await wait(300);
      assert.equal(await p.eval(TITLE), now, 'up and down changes nothing');
      clean(p);
    } finally { await p.close(); }
    const q = await open('vuelta');
    try {
      const where = `[...document.querySelectorAll('#car-dots i')].findIndex((e) => e.classList.contains('is-on'))`;
      assert.equal(await until(q, `document.querySelectorAll('#car-dots i').length`), 2);
      // the wall clock picks the step a carousel opens on: go to the first one, beside the calendar
      if (await q.eval(where) === 1) {
        const c = await at(q, '#clock');
        await drag(q, { x: c.x + 100, y: c.y }, { x: c.x - 100, y: c.y });
        await until(q, `${where} === 0`);
        await wait(900);
      }
      assert.equal(await q.eval(where), 0);
      const a = await at(q, '#calendar .cal-weeks');
      await drag(q, a, { x: a.x - 300, y: a.y });
      assert.ok(await until(q, `${where} === 1`), 'a screen that leaves the calendar alone: the carousel goes on');
      await wait(900);
      const now = await q.eval(TITLE);
      await drag(q, a, { x: a.x - 300, y: a.y });
      assert.ok(await until(q, `${TITLE} !== ${JSON.stringify(now)}`), 'one that swipes the calendar: the calendar moves');
      assert.equal(await q.eval(where), 1);
      // beside the calendar it is still the carousel's
      const clock = await at(q, '#clock');
      await drag(q, { x: clock.x + 100, y: clock.y }, { x: clock.x - 100, y: clock.y });
      assert.ok(await until(q, `${where} === 0`));
      clean(q);
    } finally { await q.close(); }
  });

  test('hold an empty day: the form with that day; hold an hour of Today: with that hour', async () => {
    const p = await open('cocina');
    try {
      const day = addDays(today, 10);
      const a = await at(p, `#calendar .cell[data-tday="${day}"]`);
      const b = await at(p, `#calendar .cell[data-tday="${addDays(day, 1)}"]`);
      const low = (x) => ({ x: x.x, y: x.y + x.h * 0.3 });
      await drag(p, low(a), low(b), { hold: 600, mid: async () => {
        assert.match(await p.eval(`document.querySelector('.dg-ghost').textContent`), new RegExp(`${+addDays(day, 1).slice(8)} `));
        await shot(p, 'hold-new-month');
      } });
      assert.ok(await until(p, `!!document.querySelector('.ee .kb b')`), 'the form');
      assert.match(await p.eval(`document.querySelector('[data-ee="pad:day"]').textContent`), new RegExp(`${+addDays(day, 1).slice(8)} de`));
      await tap(p, '.ee-foot [data-ee="cancel"]');
      clean(p);
    } finally { await p.close(); }
    const q = await open('hoy');
    try {
      const r = await q.eval(`(() => { const b = document.querySelector('.td-evs').getBoundingClientRect(); return { x: b.left + b.width * 0.8, top: b.top, h: b.height }; })()`);
      const y = r.top + r.h * 0.2;
      // (which hour is there depends on what time it is: the day starts near now)
      let held = '';
      await drag(q, { x: r.x, y }, { x: r.x, y: y + 2 }, { hold: 600, mid: async () => {
        held = /\d\d:(?:00|30)/.exec(await q.eval(`document.querySelector('.dg-ghost').textContent`))?.[0];
        await shot(q, 'hold-new-today');
      } });
      assert.ok(held, 'the hour under the finger');
      assert.ok(await until(q, `!!document.querySelector('.ee .kb b')`));
      const h = await q.eval(`document.querySelector('[data-ee="pad:start"]').textContent`);
      assert.ok(h.includes(held), `${h}, held at ${held}`);
      await tap(q, '.ee-foot [data-ee="cancel"]');
      clean(q);
    } finally { await q.close(); }
  });

  test('drag an event to another day, undo it, then for good; its hour in Today and in the week', async () => {
    const p = await open('cocina', '&undoMs=2500');
    try {
      const to = addDays(today, 3);
      const go = async () => drag(p, await at(p, '#calendar .ev[data-eid]', 'Dentista'), await at(p, `#calendar .cell[data-tday="${to}"]`), { hold: 600, mid: () => shot(p, 'drag-month') });
      const on = (d) => `[...document.querySelectorAll('#calendar .ev')].some((e) => { if (!e.textContent.includes('Dentista')) return false; const r = e.getBoundingClientRect(); const c = document.querySelector('#calendar .cell[data-tday="${d}"]').getBoundingClientRect(); return r.left >= c.left - 4 && r.right <= c.right + 4 && r.top >= c.top && r.bottom <= c.bottom + 4; })`;
      await go();
      assert.ok(await until(p, on(to)), 'it shows there at once');
      assert.match(await until(p, UNDO), /Dentista: movido/);
      await shot(p, 'undo');
      assert.equal(items().find((x) => x.id === 'l_dentista').date, today, 'nothing was written yet');
      await tap(p, '#undo-pill button');
      assert.ok(await until(p, on(today)), 'back');
      await go();
      assert.ok(await settle(() => items().find((x) => x.id === 'l_dentista').date === to), 'written once the button went');
      clean(p);
    } finally { await p.close(); }
    store.updateConfig((c) => { c.localEvents.items.find((x) => x.id === 'l_dentista').date = today; c.localEvents.items.find((x) => x.id === 'l_dentista').endDate = today; });
    const q = await open('hoy', '&undoMs=600');
    try {
      const a = await at(q, '.td-ev[data-eid]', 'Dentista');
      const px = await q.eval(`document.querySelector('.td-evs').getBoundingClientRect().height / (document.querySelectorAll('.td-hr').length - 1)`);
      await drag(q, a, { x: a.x, y: a.y - px * 2 }, { hold: 600, mid: () => shot(q, 'drag-today') });
      assert.ok(await settle(() => items().find((x) => x.id === 'l_dentista').startTime === '15:00'), JSON.stringify(items()[0]));
      assert.equal(items().find((x) => x.id === 'l_dentista').endTime, '16:00');
      clean(q);
    } finally { await q.close(); }
    const w = await open('semana', '&undoMs=600');
    try {
      const a = await at(w, '#calendar .ev[data-eid]', 'Dentista');
      const b = await at(w, `#calendar .cell[data-tday="${addDays(today, 2)}"]`);
      await drag(w, a, { x: b.x, y: a.y + 36 + 14 + 5 }, { hold: 600, mid: () => shot(w, 'drag-week') });
      assert.ok(await settle(() => items().find((x) => x.id === 'l_dentista').date === addDays(today, 2)), JSON.stringify(items()[0]));
      assert.equal(items().find((x) => x.id === 'l_dentista').startTime, '15:30');
      const e = await at(w, `#calendar .cell[data-tday="${addDays(today, 4)}"]`);
      await drag(w, { x: e.x, y: e.y }, { x: e.x, y: e.y + 3 }, { hold: 600, mid: () => shot(w, 'hold-new-week') });
      assert.ok(await until(w, `!!document.querySelector('.ee .kb b')`));
      clean(w);
    } finally { await w.close(); }
  });

  test('a series asks; a birthday says why it stays', async () => {
    const p = await open('cocina', '&undoMs=600');
    try {
      const day = addDays(today, 1);
      const piano = () => at(p, '#calendar .ev[data-eid]', 'Piano');
      await drag(p, await piano(), await at(p, `#calendar .cell[data-tday="${addDays(today, 4)}"]`), { hold: 600 });
      assert.match(await until(p, SHEET), /Solo este día[\s\S]*Todas las veces/);
      await shot(p, 'drag-series');
      await tap(p, '[data-ee="one"]');
      assert.ok(await settle(() => items().some((x) => x.title === 'Piano' && x.date === addDays(today, 4) && x.repeat.freq === 'none')), JSON.stringify(items()));
      assert.deepEqual(items().find((x) => x.id === 'l_piano0001').exceptions, [day]);
      const cake = await at(p, '#calendar .ev[data-eid]', 'Abuela');
      await drag(p, cake, { x: cake.x + 120, y: cake.y }, { hold: 600, lifts: false });
      assert.match(await p.eval(TOAST), /cumpleaños no se mueven/);
      assert.equal(await p.eval(`!!document.querySelector('.dg-ghost')`), false);
      assert.equal(await p.eval(SHEET), '', 'and it does not open either');
      clean(p);
    } finally { await p.close(); }
  });

  test('the quick menu: from the top edge or its handle, every size; dim, night, black and private', async () => {
    for (const [name, size] of Object.entries(SIZES)) {
      const p = await open('cocina', '', size);
      try {
        await drag(p, { x: size.width / 3, y: 4 }, { x: size.width / 3, y: 260 }, { mid: name === 'wide' ? () => shot(p, 'menu-pull') : null });
        assert.ok(await until(p, MENU), name);
        await shot(p, `menu-${name}`);
        await fits(p, '.qm-card', `menu ${name}`);
      } finally { await p.close(); }
    }
    const p = await open('cocina');
    try {
      // a tap somewhere shows the handle; it goes by itself
      const clock = await at(p, '#clock');
      await down(p, clock);
      await up(p);
      assert.ok(await until(p, `!!document.querySelector('#q-grip.show')`));
      await shot(p, 'menu-handle');
      await tap(p, '#q-grip');
      assert.ok(await until(p, MENU));
      const b = await at(p, '[data-qs="b"]');
      await drag(p, { x: b.x, y: b.y }, { x: b.x - b.w / 2 + 2, y: b.y });
      assert.equal(await p.eval(`Number(document.getElementById('q-dim').style.getPropertyValue('--d'))`), 0.8);
      await shot(p, 'menu-dim');
      await tap(p, '[data-q="night:on"]');
      assert.ok(await p.eval(`document.documentElement.classList.contains('night')`));
      await tap(p, '[data-q="night:off"]');
      await tap(p, '[data-q="priv:1"]');
      assert.ok(await settle(() => screenPrivacy(store.getConfig(), store.getConfig().screens[0]).active));
      assert.equal(screenPrivacy(store.getConfig(), store.getConfig().screens[1]).active, false);
      assert.ok(await until(p, `document.documentElement.classList.contains('is-private')`));
      assert.equal(await p.eval(MENU), false);
      await p.eval('location.reload()');
      await wait(500);
      assert.ok(await until(p, `!!document.querySelector('#app:not(.booting)') && document.getElementById('q-dim')?.style.getPropertyValue('--d') === '0.8'`), 'still dim after a reload');
      await wait(400);
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      assert.ok(await until(p, MENU));
      await tap(p, '[data-q="priv:off"]');
      assert.ok(await until(p, `!document.documentElement.classList.contains('is-private')`));
      await tap(p, '[data-q="black"]');
      assert.ok(await until(p, `!!document.querySelector('#care-black.show')`));
      await wait(200);
      await down(p, { x: 500, y: 500 });
      await up(p);
      assert.equal(await p.eval(`!!document.querySelector('#care-black.show')`), false);
      assert.equal(await p.eval(SHEET), '', 'the touch that wakes it opens nothing');
      await p.eval(`localStorage.removeItem('marco.quick.cocina')`);
      // another screen of the house, and back from its menu
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      await until(p, MENU);
      await tap(p, '[data-q="go:s_today"]');
      assert.ok(await until(p, `!!document.querySelector('#app.preset-today')`));
      await wait(500);
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      await until(p, MENU);
      await tap(p, '[data-q="home"]');
      assert.ok(await until(p, `!document.querySelector('#app.preset-today')`));
      clean(p);
      assert.ok(listDisplays().displays?.some((d) => d.touch?.used) ?? listDisplays().some((d) => d.touch?.used), 'the admin hears that somebody touched it');
    } finally { await p.close(); }
  });

  /** On step `n` of the carousel on `p`, by swiping beside the calendar when the wall clock opened it on another. */
  const STEP = `[...document.querySelectorAll('#car-dots i')].findIndex((e) => e.classList.contains('is-on'))`;
  const goStep = async (p, n, y) => {
    await until(p, `${STEP} >= 0`);
    if (await p.eval(STEP) !== n) await drag(p, { x: 700, y }, { x: 500, y });
    assert.ok(await until(p, `${STEP} === ${n}`), `step ${n}`);
    await wait(900);
  };

  test('the quick menu on a carousel: it stays on its screen while the menu is open, and private mode covers all of it', async () => {
    const p = await open('vuelta');
    const PAUSED = `document.getElementById('car-dots').classList.contains('is-paused')`;
    const swipeDown = () => drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
    try {
      await until(p, `${STEP} >= 0`);
      assert.equal(await p.eval(PAUSED), false);
      await swipeDown();
      assert.ok(await until(p, MENU));
      assert.equal(await p.eval(PAUSED), true, 'held');
      await tap(p, '#qm .qm-grip');
      assert.ok(await until(p, `!(${MENU})`));
      assert.equal(await p.eval(PAUSED), false, 'and it goes on');
      await swipeDown();
      await until(p, MENU);
      _resetTouchRates();
      await tap(p, '[data-q="priv:1"]');
      const on = () => store.getConfig().screens.filter((s) => screenPrivacy(store.getConfig(), s).active).map((s) => s.id);
      assert.ok(await settle(() => on().length), 'private');
      assert.deepEqual(on(), ['s_main', 's_plain']);
      assert.ok(await until(p, `document.documentElement.classList.contains('is-private')`));
      await swipeDown();
      await until(p, MENU);
      await tap(p, '[data-q="priv:off"]');
      assert.ok(await settle(() => !on().length));
      clean(p);
    } finally { await p.close(); }
  });

  test('a private screen does not lead to one that is not: its menu, the screen it was sent to, a reload', async () => {
    const TODAY = `!!document.querySelector('#app.preset-today')`;
    const PRIVATE = `document.documentElement.classList.contains('is-private')`;
    const menu = async (p) => {
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      assert.ok(await until(p, MENU));
      return p.eval(`[...document.querySelectorAll('#qm [data-q^="go:"]')].map((b) => b.dataset.q.slice(3))`);
    };
    const visit = async (p) => {
      assert.ok((await menu(p)).includes('s_today'));
      await tap(p, '[data-q="go:s_today"]');
      assert.ok(await until(p, TODAY));
      await wait(500);
    };
    // ('': the bare address of the kiosk on the server itself, whose own screen is the default one)
    for (const [slug, ids] of [['cocina', ['s_main']], ['vuelta', ['s_main', 's_plain']], ['', ['s_main']]]) {
      const p = await open(slug);
      try {
        if (slug === 'vuelta') await goStep(p, 1, 760);
        await visit(p);
        applyPrivacy({ mode: 'on', screenIds: ids });
        assert.ok(await until(p, `!(${TODAY}) && ${PRIVATE}`), `${slug}: back on its own screen, private`);
        await wait(900);
        assert.equal((await menu(p)).includes('s_today'), false, `${slug}: not offered`);
        await shot(p, `menu-private-${slug}`);
        await tap(p, '#qm .qm-grip');
        // the screen next to it is private as well: it may be opened, and stays
        applyPrivacy({ mode: 'on', screenIds: [...ids, 's_today'] });
        if (slug === 'cocina') {
          await until(p, `!(${MENU})`);
          await p.eval('location.reload()');
          await wait(500);
          assert.ok(await until(p, `!!document.querySelector('#app:not(.booting)')`));
          await wait(400);
          await visit(p);
          assert.equal(await p.eval(PRIVATE), true);
          // not private any more by itself: a reload does not bring it back
          applyPrivacy({ mode: 'off', screenIds: ['s_today'] });
          assert.ok(await until(p, `!(${TODAY})`), 'back again');
          await p.eval('location.reload()');
          await wait(500);
          assert.ok(await until(p, `!!document.querySelector('#app:not(.booting)')`));
          assert.equal(await p.eval(TODAY), false);
          await settle(() => listDisplays().some((d) => d.connected && d.screenId === 's_main'));
          await wait(400);
        }
        applyPrivacy({ mode: 'off' });
        assert.ok(await until(p, `!(${PRIVATE})`));
        clean(p);
      } finally {
        applyPrivacy({ mode: 'off' });
        await p.eval('localStorage.clear()');
        await p.close();
      }
    }
  });

  test('the quick menu at night: the first tap on a screen goes there', async () => {
    const p = await open('cocina');
    try {
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      await until(p, MENU);
      await tap(p, '[data-q="night:on"]');
      assert.ok(await until(p, `document.documentElement.classList.contains('night')`));
      await tap(p, '[data-q="go:s_today"]');
      assert.ok(await until(p, `!!document.querySelector('#app.preset-today')`, 5000));
      assert.equal(await p.eval(`document.documentElement.classList.contains('night')`), false, 'awake to be read');
      clean(p);
    } finally {
      // (the next tests open the same screen in this browser)
      await p.eval('localStorage.clear()');
      await p.close();
    }
  });

  test('Undo after the carousel went on to a screen without touch', async () => {
    const p = await open('mixta', '&undoMs=7000');
    const lunch = () => mealsForDate(store.getConfig().family.meals, today).lunch;
    const was = lunch();
    try {
      await goStep(p, 0, 760);
      await until(p, `!!document.querySelector('.km-cell[data-meal]')`);
      await tap(p, `[data-meal="${today}|lunch"]`);
      assert.ok(await until(p, `document.querySelectorAll('.me-ideas button').length > 2`));
      const other = await p.eval(`[...document.querySelectorAll('.me-ideas button')].map((b) => b.textContent).find((t) => t !== ${JSON.stringify(was)})`);
      await tap(p, '.me-ideas button', other);
      assert.ok(await settle(() => lunch() === other));
      await until(p, UNDO);
      await drag(p, { x: 1000, y: 60 }, { x: 700, y: 60 });
      assert.ok(await until(p, `${STEP} === 1`, 3000), 'the screen without touch');
      await tap(p, '#undo-pill button');
      assert.ok(await settle(() => lunch() === was, 5000), `${lunch()}, was ${was}`);
      assert.equal(await p.eval(TOAST), '');
      clean(p);
    } finally { await p.close(); }
  });

  test('a photo card: back from the second photo of the list is the first', async () => {
    const p = await open('fotos', '', SIZES.wide, '.cv-photo .cv-ph');
    try {
      const SHOWN = `[...document.querySelectorAll('.cv-photo .cv-ph')].pop()?.style.backgroundImage ?? ''`;
      const y = 300;
      const step = async (dir) => {
        const now = await p.eval(SHOWN);
        await drag(p, { x: 500 + dir * 150, y }, { x: 500 - dir * 150, y });
        assert.ok(await until(p, `${SHOWN} !== ${JSON.stringify(now)}`, 5000), 'another photo');
        return p.eval(SHOWN);
      };
      // (its id makes this card begin with the last of the twelve)
      const seen = [await p.eval(SHOWN), await step(1), await step(1)];
      assert.equal(await step(-1), seen[1], 'the first');
      assert.equal(await step(-1), seen[0], 'and round to the last');
      clean(p);
    } finally { await p.close(); }
  });

  test('the PIN pad: before moving an event, wrong and right, and then five minutes without asking', async () => {
    await setPin('4821');
    store.updateConfig((c) => { c.security.pinFor = ['events', 'menu']; });
    const p = await open('cocina', '&undoMs=400');
    const key = async (digits) => { for (const d of digits) await tap(p, `#pin-pad [data-k="${d}"]`); };
    try {
      const at0 = items().find((x) => x.id === 'l_dentista').date;
      const to = addDays(at0, 1);
      await drag(p, await at(p, '#calendar .ev[data-eid]', 'Dentista'), await at(p, `#calendar .cell[data-tday="${to}"]`), { hold: 600 });
      assert.ok(await until(p, `!!document.getElementById('pin-pad')`));
      await fits(p, '#pin-pad', 'pin');
      await key('48');
      await shot(p, 'pin-wide');
      await key('99');
      assert.match(await until(p, `document.querySelector('#pin-pad .is-bad')?.textContent ?? ''`), /Quedan 4 intentos/);
      await shot(p, 'pin-wrong');
      await key('4821');
      assert.ok(await until(p, `!document.getElementById('pin-pad')`));
      assert.ok(await settle(() => items().find((x) => x.id === 'l_dentista').date === to), JSON.stringify(items()));
      // unlocked: the quick menu opens at once and has a lock
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      assert.ok(await until(p, MENU));
      await tap(p, '[data-q="lock"]');
      await drag(p, { x: 300, y: 4 }, { x: 300, y: 260 });
      assert.ok(await until(p, `!!document.getElementById('pin-pad')`), 'locked again');
      await tap(p, '#pin-pad .pk-no');
      clean(p);
    } finally { await p.close(); }
    for (const name of ['tablet', 'tall', 'tab8']) {
      const q = await open('cocina', '', SIZES[name]);
      try {
        await drag(q, { x: 300, y: 4 }, { x: 300, y: 260 });
        await until(q, `!!document.getElementById('pin-pad')`);
        await shot(q, `pin-${name}`);
        await fits(q, '#pin-pad', `pin ${name}`);
      } finally { await q.close(); }
    }
    await setPin(null);
  });

  test('kitchen timers: set on one screen, stopped on another; a cut and a reload in between; the end rings', async () => {
    const a = await open('cocina');
    const b = await open('libre', '', SIZES.full);
    try {
      await drag(a, { x: 300, y: 4 }, { x: 300, y: 260 });
      await until(a, MENU);
      await tap(a, '[data-q="timers"]');
      assert.ok(await until(a, `!!document.querySelector('.tm-presets')`));
      await shot(a, 'timers-new');
      await fits(a, '#cal-sheet .tm-sheet', 'timers');
      await tap(a, '[data-tm-min="10"]');
      const PILL = `[...document.querySelectorAll('#tm-pills .tm-pill')].map((e) => e.textContent).join('|')`;
      assert.match(await until(a, PILL), /10 min\s*(10:00|9:5\d)/);
      assert.ok(await until(b, `!!document.querySelector('.cv-tm .tm-row')`), 'the card of the other screen');
      await shot(b, 'timers-card-full');
      await shot(a, 'timers-pill');
      const hit = await a.eval(`(() => { const p = document.querySelector('#tm-pills').getBoundingClientRect(); const c = document.querySelector('#clock').getBoundingClientRect(); return p.left < c.right && p.right > c.left && p.top < c.bottom && p.bottom > c.top; })()`);
      assert.equal(hit, false, 'not over the clock');
      await tap(a, '#tm-pills .tm-pill');
      await tap(a, '[data-tm-act="other"]');
      for (const n of ['30', '5', '-1']) await tap(a, `[data-tm-step="${n}"]`);
      await tap(a, '[data-tm-name]');
      await until(a, `!!document.querySelector('#kbd .kb b')`);
      for (const ch of 'Pan') await tap(a, `#kbd .kb b[data-c="${ch}"]`);
      await tap(a, '#kbd .kb .ok');
      await shot(a, 'timers-other');
      await tap(a, '[data-tm-go]');
      assert.ok(await settle(() => timersNow().items.some((t) => t.name === 'Pan' && t.ms === 34 * 60_000)), JSON.stringify(timersNow()));
      // the server goes away: pausing and a reload still work, and it hears about it later
      await a.send('Network.enable');
      const pan = timersNow().items.find((t) => t.name === 'Pan').id;
      await a.eval(`(() => { const f = window.fetch; window.__up = f; window.fetch = (u, o) => (String(u).includes('/timers') ? Promise.reject(new Error('cut')) : f(u, o)); })()`);
      await tap(a, '#tm-pills .tm-pill');
      await shot(a, 'timers-list');
      await tap(a, `[data-tm-act="pause"][data-tm-id="${pan}"]`);
      assert.match(await until(a, PILL), /⏸ Pan/);
      assert.equal(timersNow().items.find((t) => t.name === 'Pan').left, undefined);
      await a.eval('location.reload()');
      assert.ok(await settle(() => timersNow().items.find((t) => t.name === 'Pan')?.left > 0), 'sent once there was a server');
      await until(a, `!!document.querySelector('#app:not(.booting)')`);
      // stopped on the card of the other screen
      await tap(b, `.cv-tm [data-tm-act="stop"][data-tm-id="${pan}"]`);
      assert.ok(await until(a, `!${PILL}.includes('Pan')`), 'gone from the first');
      // the end, on both
      const { changeTimers } = await import('../timers.js');
      changeTimers([{ op: 'start', id: 'tm_huevos0001', ms: 5000, name: 'Huevos' }]);
      assert.ok(await until(a, `!!document.querySelector('#alerts .an-acts')`, 12000));
      await shot(a, 'timers-end');
      await shot(b, 'timers-end-full');
      assert.match(await a.eval(`document.querySelector('#alerts .an').innerText`), /Huevos[\s\S]*¡Tiempo!/);
      await tap(b, '[data-an-act="add"]');
      assert.ok(await until(a, `!document.querySelector('#alerts .an:not(.leaving)')`), 'more time on one: the other goes quiet too');
      assert.ok(await settle(() => { const v = timersNow(); const t = v.items.find((x) => x.name === 'Huevos'); return t && t.endsAt - v.now > 50_000; }));
      clean(b);
    } finally { await a.close(); await b.close(); }
  });

  test('a Rotativa keeps its strokes, the calendar inside it lifts its events', async () => {
    const p = await open('rotativa', '', SIZES.wide, '.cv-rot-slide.is-on .cal-weeks');
    const on = `document.querySelector('.cv-rot-slide.is-on .cal-weeks') ? 'calendar' : 'clock'`;
    try {
      const title = `document.querySelector('.cv-rot .cal-title').textContent`;
      const was = await p.eval(title);
      const a = await at(p, '.cv-rot-slide.is-on .cal-weeks');
      const cell = await at(p, `.cv-rot-slide.is-on .cell[data-tday="${addDays(today, 6)}"]`);
      await drag(p, { x: cell.x, y: cell.y + cell.h * 0.3 }, { x: cell.x - 150, y: cell.y + cell.h * 0.3 }, { hold: 600, mid: async () => assert.equal(await p.eval(`!!document.querySelector('.dg-ghost')`), true) });
      assert.equal(await p.eval(on), 'calendar', 'what was held is not the Rotativa\'s');
      await until(p, `!!document.querySelector('.ee .kb b')`);
      await tap(p, '.ee-foot [data-ee="cancel"]');
      await until(p, `!document.getElementById('cal-sheet').classList.contains('show') && !document.elementFromPoint(${a.x}, ${a.y})?.closest('#cal-sheet')`);
      await drag(p, a, { x: a.x - 300, y: a.y });
      assert.ok(await until(p, `(${on}) === 'clock'`), 'sideways is the Rotativa\'s');
      assert.equal(await p.eval(title), was, 'the calendar did not move');
      clean(p);
    } finally { await p.close(); }
  });

  test('photos: the next and the one before, on Photo frame', async () => {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&preset=photoFrame&touch=1&touchMore=swipePhotos`, SIZES.wide);
    try {
      await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      const SHOWN = `[...document.querySelectorAll('.photo-area .ph')].at(-1)?.style.backgroundImage ?? ''`;
      const first = await until(p, SHOWN);
      assert.ok(first);
      await wait(800);
      const mid = { x: 640, y: 300 };
      await drag(p, mid, { x: 300, y: 300 });
      assert.ok(await until(p, `${SHOWN} !== ${JSON.stringify(first)}`), 'the next one');
      await wait(1500);
      await drag(p, { x: 400, y: 300 }, { x: 800, y: 300 });
      assert.ok(await until(p, `${SHOWN} === ${JSON.stringify(first)}`), 'and back');
      assert.equal(await p.eval(SHEET), '', 'a swipe does not open the photo');
    } finally { await p.close(); }
  });

  test('a routine ticked and undone at once ends as it was, whatever answers first', async () => {
    const p = await open('rutinas', '&undoMs=4000', SIZES.wide, '[data-chore]');
    const done = async () => (await (await realFetch(`http://127.0.0.1:${server.address().port}/api/display/family?screen=rutinas`)).json()).chores[0].done;
    try {
      await tap(p, '[data-chore]');
      await tap(p, '#undo-pill button');
      await wait(1200);
      assert.equal(await done(), false);
      await tap(p, '[data-chore]');
      assert.ok(await settle(done), 'and it can be ticked again');
      assert.match(await p.eval(UNDO), /Dientes: hecho/);
      await shot(p, 'undo-tick');
      clean(p);
    } finally { await p.close(); }
  });

  test('a meal: tapped in the week, changed with a dish of before, and taken back', async () => {
    const p = await open('comidas', '&undoMs=5000', SIZES.wide, '.km-cell[data-meal]');
    const lunch = () => mealsForDate(store.getConfig().family.meals, today).lunch;
    const was = lunch();
    try {
      await tap(p, `[data-meal="${today}|lunch"]`);
      assert.ok(await until(p, `document.querySelectorAll('.me-ideas button').length > 2`));
      await shot(p, 'meal');
      const other = await p.eval(`[...document.querySelectorAll('.me-ideas button')].map((b) => b.textContent).find((t) => t !== ${JSON.stringify(was)})`);
      await tap(p, '.me-ideas button', other);
      assert.ok(await settle(() => lunch() === other), `${lunch()} ${other}`);
      assert.ok(await until(p, `document.querySelector('[data-meal="${today}|lunch"]').textContent.includes(${JSON.stringify(other)})`));
      await shot(p, 'meal-undo');
      await tap(p, '#undo-pill button');
      assert.ok(await settle(() => lunch() === was));
      clean(p);
    } finally { await p.close(); }
    const q = await open('comidas', '', SIZES.tall, '.km-cell[data-meal]');
    try {
      await tap(q, `[data-meal="${today}|dinner"]`);
      await until(q, `document.querySelectorAll('.me-ideas button').length > 2`);
      await shot(q, 'meal-tall');
    } finally { await q.close(); }
  });
});
