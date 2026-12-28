// Adding, changing and deleting events with a finger (B1), in headless Chrome on the real server behind the Vite dev
// server: the day's sheet offers it only on the screen with the setting, the on-screen keyboard types a title with a
// capital and an accent, the day, time, repeat and person are picked, the event shows; one that repeats asks "only this
// day or all"; the form closes by itself and keeps what was typed for a minute; a change the calendar refuses is taken
// back with the reason. Real touch events (Input.dispatchTouchEvent). Skipped without a browser. With MARCO_SHOT_DIR
// set it leaves screenshots there.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import * as caldav from '../caldav.js';
import { refreshSource } from '../calendars.js';
import { settled } from '../calendarWrite.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';
import { startCaldav } from './fakeCaldav.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = findChrome();

describe('events by touch, in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser, dav, today;
  const realFetch = globalThis.fetch;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-edit-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    dav = await startCaldav();
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'open';
    c.localEvents.name = 'Marco';
    today = localDate(new Date(), c.datetime.timezone);
    c.family.enabled = true;
    c.family.members = [
      { id: 'm_lucia', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null },
      { id: 'm_pablo', name: 'Pablo', color: '#4ea8de', avatar: '🦖', kid: true, calendarId: null },
      { id: 'm_ana', name: 'Ana', color: '#9be3a0', avatar: '👩', kid: false, calendarId: null },
    ];
    const main = c.screens[0];
    Object.assign(main, { id: 's_main', slug: 'cocina', name: 'Cocina' });
    c.defaultScreen = 's_main';
    Object.assign(main.screen, { touch: true, touchEdit: true, language: 'es' });
    main.screen.nightMode.enabled = false;
    Object.assign(main.calendar, { weeks: 5, maxEventsPerDay: 5 });
    main.background.enabled = false;
    const hall = defaultScreenProfile({ id: 's_hall', slug: 'hall', name: 'Hall' });
    Object.assign(hall.screen, { touch: true, language: 'es' });
    hall.background.enabled = false;
    c.screens.push(hall);
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    setServerVersion('test');
    await ensurePassword();
    const { id, calendars } = await caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' });
    store.updateConfig((x) => { x.calendar.sources.push({ id: 'c_uidav', type: 'caldav', name: 'Familia', color: '#2a9d8f', kind: 'generic', caldavAccount: id, caldavUrl: calendars[0].url, write: true }); });
    await refreshSource(store.getConfig().calendar.sources[0], { force: true });
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    await settled();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => { server.close(r); });
    await dav?.close();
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
  const shot = async (p, name) => {
    if (!process.env.MARCO_SHOT_DIR) return;
    fs.mkdirSync(process.env.MARCO_SHOT_DIR, { recursive: true });
    await wait(250);
    fs.writeFileSync(path.join(process.env.MARCO_SHOT_DIR, `${name}.png`), await p.screenshot());
  };
  const open = async (screen, q = '', size = undefined) => {
    const p = await browser.page(`${web.url}/?screen=${screen}&lite=1${q}`, size);
    await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
    assert.ok(await until(p, `document.querySelectorAll('#calendar .cell').length > 0 && !!document.querySelector('#calendar [data-tday]')`), 'the calendar is there');
    return p;
  };
  const at = (p, sel, text = '') => p.eval(`(() => {
    const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.getBoundingClientRect().width > 0 && e.textContent.includes(${JSON.stringify(text)}));
    if (!el) return null;
    el.scrollIntoView({ block: 'nearest' });
    const b = el.getBoundingClientRect();
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  })()`);
  const touch = async (p, pt, hold = 0) => {
    await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pt] });
    if (hold) await wait(hold);
    await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await wait(60);
  };
  const tap = async (p, sel, text = '') => {
    let pt = await at(p, sel, text);
    // (it may be drawn a moment later on a busy machine)
    for (let i = 0; !pt && i < 50; i++) { await wait(100); pt = await at(p, sel, text); }
    assert.ok(pt, `nothing to tap: ${sel} ${text}, on: ${await p.eval(SHEET)}`);
    await touch(p, pt);
    await wait(80);
  };
  const type = async (p, s) => { for (const ch of s) await touch(p, await at(p, ch === ' ' ? '.kb .space' : `.kb b[data-c="${ch}"]`)); };
  const SHEET = `(() => { const s = document.getElementById('cal-sheet'); return s?.classList.contains('show') ? s.querySelector('.cs-body').innerText : ''; })()`;
  const EVENTS = `[...document.querySelectorAll('#calendar .ev')].map((e) => e.textContent.replace(/\\s+/g, ' ').trim())`;
  const openDay = async (p, day) => {
    await tap(p, `#calendar .num[data-tday="${day}"]`);
    assert.ok(await until(p, SHEET), 'the day opened');
  };

  test('a screen without the setting shows the day and nothing more', async () => {
    const p = await open('hall');
    try {
      await openDay(p, today);
      assert.equal(await p.eval(`document.querySelectorAll('#cal-sheet [data-cs-act]').length`), 0);
    } finally { await p.close(); }
  });

  test('a new event with the finger: title, person, time, repeat; then one day, all, and delete', async () => {
    const p = await open('cocina');
    const day = addDays(today, 1);
    try {
      await openDay(p, day);
      await shot(p, 'day');
      await tap(p, '[data-cs-act="add"]');
      assert.ok(await until(p, `!!document.querySelector('.ee .kb b')`));
      // a capital by itself at the start, an accent from a long press, a digit and the accents page
      await type(p, 'M');
      await touch(p, await at(p, '.kb b[data-c="e"]'), 600);
      assert.ok(await p.eval(`!!document.querySelector('.kb-pop')`), 'the accents of the letter');
      await touch(p, await at(p, '.kb-pop b', 'é'));
      await type(p, 'dico 2');
      assert.equal(await p.eval(`document.querySelector('.ee-title input').value`), 'Médico 2');
      await touch(p, await at(p, '.kb [data-k="back"]'));
      // a keyboard plugged in types into the same field
      await p.send('Input.insertText', { text: '3' });
      assert.equal(await p.eval(`document.querySelector('.ee-title input').value`), 'Médico 3');
      await shot(p, 'form-keys');
      await tap(p, '[data-ee="pad:who"]');
      await shot(p, 'form-who');
      await tap(p, '.ee-opt', 'Lucía');
      await tap(p, '[data-ee="pad:start"]');
      await tap(p, '[data-ee="h:17"]');
      await tap(p, '[data-ee="m:30"]');
      await shot(p, 'form-time');
      assert.match(await p.eval(`document.querySelector('.ee-two').innerText`), /17:30[\s\S]*18:30/);
      await tap(p, '[data-ee="pad:repeat"]');
      await tap(p, '[data-ee="rep:weekly"]');
      await shot(p, 'form-repeat');
      await tap(p, '[data-ee="pad:day"]');
      await shot(p, 'form-day');
      await tap(p, '.ee-foot [data-ee="save"]');
      assert.equal(await p.eval(SHEET), '');
      assert.ok(await until(p, `${EVENTS}.some((t) => t.includes('Médico 3'))`), JSON.stringify(await p.eval(EVENTS)));
      const [item] = store.getConfig().localEvents.items;
      assert.deepEqual([item.title, item.date, item.startTime, item.endTime, item.repeat.freq, item.memberId], ['Médico 3', day, '17:30', '18:30', 'weekly', 'm_lucia']);
      await shot(p, 'after');

      const openEvent = async (text) => { await tap(p, '#calendar .ev[data-eid]', text); assert.ok(await until(p, `!!document.querySelector('#cal-sheet [data-cs-act]')`)); };
      await openEvent('Médico 3');
      await shot(p, 'event');
      await tap(p, '[data-cs-act="edit"]');
      await shot(p, 'which');
      await tap(p, '[data-ee="one"]');
      assert.ok(await until(p, `!!document.querySelector('.ee .kb b')`));
      assert.equal(await p.eval(`!!document.querySelector('[data-ee="pad:repeat"]')`), false, 'one day does not repeat by itself');
      await tap(p, '[data-ee="allday"]');
      await tap(p, '.ee-foot [data-ee="save"]');
      await until(p, `!${EVENTS}.some((t) => /17:30.*Médico/.test(t) && t.includes('zzz'))`, 500);
      assert.deepEqual(await (async () => { for (let i = 0; i < 40 && store.getConfig().localEvents.items.length < 2; i++) await wait(100); return store.getConfig().localEvents.items.map((i) => [i.allDay, i.repeat.freq, i.exceptions]); })(), [[false, 'weekly', [day]], [true, 'none', []]]);
      // delete the series: the day that was changed stays
      const next = addDays(day, 7);
      await openDay(p, next);
      await tap(p, '.cs-row', 'Médico');
      await tap(p, '[data-cs-act="delete"]');
      await tap(p, '[data-ee="all"]');
      // gone from the screen at once; from the calendar when Undo is over
      assert.ok(await until(p, `!${EVENTS}.some((t) => /17:30/.test(t))`), JSON.stringify(await p.eval(EVENTS)));
      assert.ok(await until(p, `document.querySelector('#undo-pill.show')`));
      assert.equal(store.getConfig().localEvents.items.length, 2);
      for (let i = 0; i < 100 && store.getConfig().localEvents.items.length > 1; i++) await wait(100);
      assert.deepEqual(store.getConfig().localEvents.items.map((i) => [i.title, i.date]), [['Médico 3', day]]);
      assert.deepEqual(p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite/i.test(s)), []);
    } finally { await p.close(); }
  });

  test('it closes by itself and keeps what was typed; coming back goes on; Cancel forgets it', async () => {
    const p = await open('cocina', '&touchIdle=1500');
    try {
      await openDay(p, today);
      await tap(p, '[data-cs-act="add"]');
      await type(p, 'Pan');
      assert.ok(await until(p, `${SHEET} === ''`, 6000), 'closed by itself');
      assert.match(await p.eval(`document.querySelector('#ee-resume.show')?.textContent ?? ''`), /Pan/);
      await shot(p, 'resume');
      await openDay(p, addDays(today, 2));
      await tap(p, '[data-cs-act="add"]');
      assert.equal(await p.eval(`document.querySelector('.ee-title input').value`), 'Pan');
      await tap(p, '.ee-foot [data-ee="cancel"]');
      assert.equal(await p.eval(`!!document.querySelector('#ee-resume.show')`), false);
      // without a title it is not sent
      await openDay(p, today);
      await tap(p, '[data-cs-act="add"]');
      await tap(p, '.ee-foot [data-ee="save"]');
      assert.ok(await p.eval(`!!document.querySelector('.ee-title.is-bad')`));
      await shot(p, 'no-title');
    } finally { await p.close(); }
  });

  test('another calendar: it shows at once, and a refusal takes it back with the reason and a way to try again', async () => {
    const p = await open('cocina');
    const day = addDays(today, 1);
    try {
      const make = async (title) => {
        await openDay(p, day);
        await tap(p, '[data-cs-act="add"]');
        await type(p, title);
        await tap(p, '[data-ee="pad:cal"]');
        await shot(p, 'form-cal');
        await tap(p, '.ee-opt', 'Familia');
        await tap(p, '.ee-foot [data-ee="save"]');
      };
      await make('Cine');
      assert.ok(await until(p, `${EVENTS}.some((t) => t.includes('Cine'))`));
      await settled();
      assert.equal(dav.objects.size, 1);
      dav.state.readOnly = true;
      await make('Teatro');
      assert.match(await until(p, SHEET), /No se ha guardado «Teatro»[\s\S]*La cuenta no deja escribir/);
      await shot(p, 'failed');
      assert.equal(await until(p, `!${EVENTS}.some((t) => t.includes('Teatro'))`), true);
      dav.state.readOnly = false;
      await tap(p, '[data-ee="again"]');
      assert.equal(await p.eval(`document.querySelector('.ee-title input').value`), 'Teatro');
      await tap(p, '.ee-foot [data-ee="save"]');
      assert.ok(await until(p, `${EVENTS}.some((t) => t.includes('Teatro'))`));
      await settled();
      assert.equal(dav.objects.size, 2);
    } finally { await p.close(); }
  });

  test('every size: the keys and the choices fit the screen, none smaller than a finger', async () => {
    for (const [name, width, height] of [['tall', 1080, 1920], ['tablet', 1280, 800], ['small', 1024, 600], ['pi7', 800, 480]]) {
      const p = await open('cocina', '', { width, height });
      try {
        await openDay(p, today);
        await tap(p, '[data-cs-act="add"]');
        const look = `(() => { const card = document.querySelector('.ee-card').getBoundingClientRect(); const els = [...document.querySelectorAll('.ee button, .ee .kb b')].filter((e) => e.getBoundingClientRect().width > 0); const out = els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < card.left - 1 || r.right > card.right + 1 || r.bottom > card.bottom + 1 || r.top < card.top - 1; }); const min = Math.min(...els.map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))); return { inside: card.left >= 0 && card.top >= 0 && card.right <= innerWidth && card.bottom <= innerHeight, out: out.map((e) => e.dataset.ee || e.dataset.c || e.dataset.k), min: Math.round(min) }; })()`;
        for (const pad of ['keys', 'day', 'start', 'repeat', 'who', 'cal']) {
          if (pad !== 'keys') {
            if (!(await at(p, `[data-ee="pad:${pad}"]`))) await p.eval(`document.querySelector('.ee').classList.remove('is-keys')`);
            await tap(p, `[data-ee="pad:${pad}"]`);
          }
          await shot(p, `${name}-${pad}`);
          const r = await p.eval(look);
          assert.equal(r.inside, true, `${name} ${pad}`);
          assert.deepEqual(r.out, [], `${name} ${pad}`);
          assert.ok(r.min >= 36, `${name} ${pad}: ${r.min}px`);
        }
      } finally { await p.close(); }
    }
  });
});
