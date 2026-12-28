// "Ir a pantalla" on a display that polls (Marco Cloud, or MARCO_LIVE=poll): a tap on Living room's button shows
// Office and stays there until the idle time, and the poll never takes the visit for a moved display (it reloaded
// the page, the memo brought the visit back, the next poll reloaded again: a loop, support email of December 2026).
// A visit memo that keeps coming back right after a reload is dropped, so a reload never turns into a loop. The real
// app on a random port behind the Vite dev server, in headless Chrome (skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { CANVAS_KINDS, canvasDefaults, defaultCanvas, defaultItemStyle } from '../core/canvasCore.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll, markFast } from '../pollHub.js';
import { _resetDisplayAccess, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const realLive = process.env.MARCO_LIVE;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const button = (id, target, label, returnMin = 1) => ({
  id, kind: 'nav.button', pos: { zone: 'main', x: 0, y: 0, size: CANVAS_KINDS['nav.button'].def }, style: defaultItemStyle(),
  props: { ...canvasDefaults('nav.button'), target, label, returnMin },
});

const chrome = findChrome();
describe('a visit to another screen on a display that polls', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser;
  before(async () => {
    process.env.MARCO_LIVE = 'poll';
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-navpoll-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'open';
    const living = c.screens[0];
    living.id = 's_living';
    living.slug = 'living-room';
    living.name = 'Living room';
    c.defaultScreen = 's_living';
    const office = defaultScreenProfile({ id: 's_office', slug: 'office', name: 'Office' });
    c.screens.push(office);
    for (const [s, items] of [[living, [button('cv_navoffic', 's_office', 'Go to Office')]], [office, [button('cv_navhome1', 'home', 'Back home')]]]) {
      Object.assign(s.background, { enabled: false, ambient: 'none' });
      s.layout.preset = 'canvas';
      s.canvas = { ...defaultCanvas(), touch: true, items };
    }
    const v = validateConfig(c);
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    fs.mkdirSync(path.join(dir, 'photos'), { recursive: true });
    store.initStore(dir);
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    setServerVersion('test');
    await ensurePassword();
    syncDisplayKeys();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    globalThis.fetch = realFetch;
    if (realLive === undefined) delete process.env.MARCO_LIVE;
    else process.env.MARCO_LIVE = realLive;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  // which screen is on display (each has one button of its own), how many times the page loaded, the memo
  const STATE = `(() => {
    const btns = [...document.querySelectorAll('.cv-nav-btn')].map((b) => b.textContent.trim());
    const memo = Object.keys(localStorage).filter((k) => k.startsWith('marco.nav.')).map((k) => localStorage.getItem(k))[0] ?? null;
    return {
      on: btns.includes('Go to Office') ? 'living' : btns.includes('Back home') ? 'office' : '',
      loads: Number(sessionStorage.getItem('test.loads') || 0),
      booting: document.getElementById('app')?.classList.contains('booting') ?? true,
      memo,
    };
  })()`;
  const until = async (p, ok, ms = 20000) => {
    const end = Date.now() + ms * PATIENCE;
    let s;
    while (Date.now() < end) {
      try {
        s = await p.eval(STATE);
        if (ok(s)) return s;
      } catch { /* the page is reloading */ }
      await wait(200);
    }
    return s;
  };
  const open = async () => {
    const p = await browser.page('about:blank');
    // counts the page loads of this tab (a reload keeps sessionStorage)
    await p.send('Page.addScriptToEvaluateOnNewDocument', {
      source: `if (location.port) sessionStorage.setItem('test.loads', String(Number(sessionStorage.getItem('test.loads') || 0) + 1));`,
    });
    await p.send('Page.navigate', { url: `${web.url}/?screen=living-room&lite=1&lang=en&photos=0` });
    await p.send('Page.bringToFront').catch(() => undefined);
    await p.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
    return p;
  };
  const tap = (p, text) => p.eval(`[...document.querySelectorAll('.cv-nav-btn')].find((b) => b.textContent.includes(${JSON.stringify(text)}))?.click() ?? 'none'`);

  test('a tap shows Office and it stays there through the polls, with no reload; Back home returns', async () => {
    const p = await open();
    try {
      let s = await until(p, (x) => x.on === 'living' && !x.booting);
      assert.equal(s.on, 'living', JSON.stringify(s));
      assert.equal(s.loads, 1);
      // polls every 5 s from here on
      markFast();
      await tap(p, 'Go to Office');
      s = await until(p, (x) => x.on === 'office');
      assert.equal(s.on, 'office', JSON.stringify(s));
      // the first poll after the tap ran on the 30 s delay; then a few on the fast one
      await wait(40_000);
      s = await until(p, (x) => x.on !== '');
      assert.equal(s.loads, 1, 'the poll never reloads the page for a visit');
      assert.equal(s.on, 'office', 'the visit holds until the idle time (1 min)');
      await tap(p, 'Back home');
      s = await until(p, (x) => x.on === 'living');
      assert.equal(s.on, 'living');
      assert.equal(s.memo, null, 'nothing kept once home');
    } finally {
      await p.close();
    }
  });

  test('a reload during a visit brings it back once; a second reload right after drops it and stays home', async () => {
    const p = await open();
    try {
      let s = await until(p, (x) => x.on === 'living' && !x.booting);
      await tap(p, 'Go to Office');
      s = await until(p, (x) => x.on === 'office');
      assert.equal(s.on, 'office');
      const until0 = JSON.parse(s.memo).until;
      await wait(1500);
      await p.eval('location.reload()').catch(() => undefined);
      s = await until(p, (x) => x.loads === 2 && x.on === 'office' && !x.booting);
      assert.equal(s.on, 'office', `one reload: the visit comes back (${JSON.stringify(s)})`);
      assert.equal(JSON.parse(s.memo).until, until0, 'a reload never starts the idle time again');
      await p.eval('location.reload()').catch(() => undefined);
      s = await until(p, (x) => x.loads === 3 && x.on !== '' && !x.booting);
      await wait(2500);
      s = await until(p, (x) => x.on !== '');
      assert.equal(s.loads, 3);
      assert.equal(s.on, 'living', 'reloaded again at once: the visit is dropped, the display stays home');
      assert.equal(s.memo, null);
    } finally {
      await p.close();
    }
  });
});
