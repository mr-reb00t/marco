// "What's new" in headless Chrome, on the real app behind the Vite dev server: it opens by itself after an update and not
// over a dialog or unsaved changes; "See it later" and the cross; the arrows, a swipe and the Tab key; its screen in a
// frame; the three places that open it again. When it is due is in release-news.test.js. Skipped without a browser.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(p, expr, ms = 15000) {
  const end = Date.now() + ms * PATIENCE;
  for (;;) {
    const v = await p.eval(expr).catch((e) => {
      if (/navigated|closed|context|destroyed/i.test(String(e?.message))) return null;
      throw e;
    });
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${expr}`);
    await wait(50);
  }
}
const seen = async (want) => {
  const end = Date.now() + 8000;
  while (store.getConfig().admin?.newsSeen !== want) {
    if (Date.now() > end) throw new Error(`newsSeen is ${store.getConfig().admin?.newsSeen}`);
    await wait(50);
  }
};
const CODES = { Tab: 9, Escape: 27, ArrowLeft: 37, ArrowRight: 39 };
const key = async (p, k, modifiers = 0) => {
  for (const type of ['rawKeyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: CODES[k], modifiers });
};
const swipe = async (p, from, to) => {
  await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] });
  for (let i = 1; i <= 6; i++) await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from[0] + ((to[0] - from[0]) * i) / 6, y: from[1] + ((to[1] - from[1]) * i) / 6 }] });
  await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await wait(150);
};
const OPEN = `!!document.querySelector('.news h2')`;
const AT = `[...document.querySelectorAll('.news__dots button')].findIndex((b) => b.getAttribute('aria-current'))`;

const chrome = findChrome();
describe("what's new, in a browser", { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-news-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    store.initStore(dir, { version: '1.0.0' });
    for (const reset of [_resetDisplays, _resetPoll, _resetDisplayAccess, _resetPrivacy]) reset();
    setServerVersion('1.0.0');
    await ensurePassword();
    const hash = await hashPassword('secret-pass-123');
    store.updateSecrets((s) => { s.passwordHash = hash; s.passwordIsDefault = false; });
    const app = createApp({ version: '1.0.0', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => { server.close(r); });
    globalThis.fetch = realFetch;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const setSeen = (v) => store.updateConfig((c) => {
    const { newsSeen: _old, ...admin } = c.admin ?? {};
    c.admin = v ? { ...admin, newsSeen: v } : admin;
  });
  const load = async (p, hash = '#/home') => {
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'es');
      if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
      window.__before = 1;
      history.replaceState(null, '', location.pathname + ${JSON.stringify(hash)});
      location.reload();
    })()`).catch(() => {});
    await until(p, `!window.__before && document.querySelector('main.content')`);
  };
  const open = async (width, height, hash) => {
    const p = await browser.page(`${web.url}/admin/`, { width, height });
    await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await load(p, hash);
    return p;
  };
  const click = (p, text) => p.eval(`(() => { const b = [...document.querySelectorAll('.news button, .menu button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('no button'); b.click(); })()`);
  const uncaught = (p) => p.errors().map((e) => e.params?.exceptionDetails?.exception?.description ?? e.params?.args?.[0]?.value).filter((m) => m && !/Failed to load resource|vite/i.test(String(m)));

  test('after an update: later, the arrows, the Tab key, a screen in a frame, and the cross', async () => {
    setSeen(null);
    const p = await open(1280, 800);
    try {
      await until(p, OPEN);
      assert.equal(await p.eval(`document.querySelector('.news h2').textContent`), 'Marco 1.0');
      await click(p, 'Ver luego');
      await until(p, `!document.querySelector('.news')`);
      await wait(1200);
      assert.equal(await p.eval(OPEN), false, 'not again on this page');
      assert.equal(store.getConfig().admin?.newsSeen, undefined);

      await load(p);
      await until(p, OPEN);
      await key(p, 'ArrowLeft');
      assert.equal(await p.eval(AT), 0);
      await key(p, 'ArrowRight');
      await key(p, 'ArrowRight');
      await until(p, `${AT} === 2`);
      // one frame, the display's demo, only to look at
      await until(p, `document.querySelector('.news-tv iframe.is-ready')`, 30000);
      assert.deepEqual(await p.eval(`(() => { const f = document.querySelectorAll('.news iframe'); const q = new URL(f[0].src).searchParams; return [f.length, q.get('demo'), q.get('preview'), q.get('lang'), !!f[0].closest('[inert]'), f[0].contentWindow.localStorage.getItem('marco.clientId')]; })()`), [1, '1', '1', 'es', true, null]);
      assert.ok(await p.eval(`!!document.querySelector('.news-tv iframe').contentDocument.querySelector('#calendar .cell')`));
      await key(p, 'ArrowLeft');
      await until(p, `${AT} === 1 && !document.querySelector('.news iframe')`);
      // Tab goes round inside
      for (let i = 0; i < 20; i++) {
        await key(p, 'Tab', i % 5 === 4 ? 8 : 0);
        assert.ok(await p.eval(`document.querySelector('.news').contains(document.activeElement)`), `Tab ${i}`);
      }
      await p.eval(`document.querySelector('.news__x').click()`);
      await until(p, `!document.querySelector('.news')`);
      await seen('1.0.0');
      await load(p);
      await wait(1800);
      assert.equal(await p.eval(OPEN), false, 'seen');
      assert.deepEqual(uncaught(p), []);
    } finally {
      await p.close();
    }
  });

  test('never over a dialog or unsaved changes; Escape is "seen"', async () => {
    setSeen('0.70.0');
    // the QR of a screen that waits to be paired opens its dialog
    const p = await open(1280, 800, '#pair=ABC123');
    try {
      await until(p, `document.querySelector('[aria-modal="true"]')`);
      await wait(1800);
      assert.equal(await p.eval(OPEN), false, 'a dialog is open');
      await p.eval(`location.hash = '#/screens'`);
      await key(p, 'Escape');
      await until(p, OPEN);
      await click(p, 'Ver luego');

      // the change is made at once, before it has the time to open
      await load(p, '#/countdowns');
      await p.eval(`document.querySelector('main .switch input, main input[type=checkbox], main [role=switch]').click()`);
      await until(p, `document.querySelector('.savebar.is-visible')`);
      await wait(1800);
      assert.equal(await p.eval(OPEN), false, 'unsaved changes');
      await p.eval(`document.querySelector('main .switch input, main input[type=checkbox], main [role=switch]').click()`);
      await until(p, `!document.querySelector('.savebar.is-visible')`);
      await until(p, OPEN);
      await key(p, 'Escape');
      await until(p, `!document.querySelector('.news')`);
      await seen('1.0.0');
    } finally {
      await p.close();
    }
  });

  test('again from the menu of the account, Home and Status; a button of a slide goes to its page', async () => {
    setSeen('1.0.0');
    const p = await open(1280, 800);
    try {
      await p.eval(`document.querySelector('.avatar-btn').click()`);
      await until(p, `document.querySelector('.menu')`);
      await click(p, 'Novedades');
      await until(p, OPEN);
      assert.equal(await p.eval(`[...document.querySelectorAll('.news button')].some((b) => b.textContent.trim() === 'Ver luego')`), false);
      await key(p, 'Escape');
      await until(p, `!document.querySelector('.news')`);
      await until(p, `document.querySelector('.hero__version')`);
      await p.eval(`document.querySelector('.hero__version').click()`);
      await until(p, OPEN);
      await key(p, 'ArrowRight');
      await until(p, `document.querySelector('.news__go')`);
      await p.eval(`document.querySelector('.news__go').click()`);
      await until(p, `location.hash === '#/menu' && !document.querySelector('.news') && document.querySelector('.menu-ed')`);
      await p.eval(`location.hash = '#/status'`);
      await until(p, `document.querySelector('#updates .link-btn')`);
      await p.eval(`document.querySelector('#updates .link-btn').click()`);
      await until(p, OPEN);
      await key(p, 'Escape');
      // the address to look at it
      await p.eval(`location.hash = '#/whats-new/1.0.0'`);
      await until(p, `${OPEN} && location.hash === '#/home'`);
      const before = store.getConfig().revision;
      await key(p, 'Escape');
      await wait(400);
      assert.equal(store.getConfig().revision, before, 'nothing to save: it was seen');
    } finally {
      await p.close();
    }
  });

  test('on a phone: a swipe turns the slides, up and down does not, and everything fits', async () => {
    setSeen(null);
    const p = await browser.page(`${web.url}/admin/`, { width: 390, height: 844 });
    try {
      await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await load(p);
      await until(p, OPEN);
      await swipe(p, [320, 420], [90, 430]);
      assert.equal(await p.eval(AT), 1);
      await swipe(p, [300, 160], [80, 170]);
      assert.equal(await p.eval(AT), 2, 'over the picture too');
      await swipe(p, [90, 420], [320, 430]);
      assert.equal(await p.eval(AT), 1);
      await swipe(p, [200, 500], [230, 250]);
      assert.equal(await p.eval(AT), 1);
      const slides = await p.eval(`document.querySelectorAll('.news__dots button').length`);
      for (let i = 0; i < slides; i++) {
        await p.eval(`document.querySelectorAll('.news__dots button')[${i}].click()`);
        await wait(80);
        assert.deepEqual(await p.eval(`(() => { const n = document.querySelector('.news'), r = n.getBoundingClientRect(); const next = document.querySelector('.news__next').getBoundingClientRect(); return [n.scrollWidth > n.clientWidth, r.top >= 0 && r.bottom <= innerHeight + 1, next.bottom <= innerHeight && next.right <= innerWidth]; })()`), [false, true, true], `slide ${i}`);
      }
      await click(p, 'Entendido');
      await seen('1.0.0');
    } finally {
      await p.close();
    }
  });

  test('from 0.70 straight to 1.2: its slides, all of 1.1 and all of 1.0, in one go; from 1.1, only its own', async () => {
    const app = createApp({ version: '1.2.0', dist: path.join(dir, 'no-dist') });
    const later = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    const site = await startWeb({ api: `http://127.0.0.1:${later.address().port}` });
    setSeen(null);
    const p = await browser.page(`${site.url}/admin/`, { width: 1280, height: 800 });
    const TITLE = `document.querySelector('.news h2').textContent`;
    const CHAPTERS = `[...document.querySelectorAll('.news__versions button')].map((b) => b.textContent + (b.getAttribute('aria-current') ? '*' : '')).join()`;
    try {
      await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
      await load(p);
      await until(p, OPEN);
      assert.equal(await p.eval(CHAPTERS), 'Marco 1.2*,Marco 1.1,Marco 1.0');
      const titles = [];
      for (let i = 0; i < 40 && !(await p.eval(`document.querySelector('.news__next').textContent.trim() === 'Entendido'`)); i++) {
        titles.push(await p.eval(TITLE));
        await click(p, 'Siguiente');
        await until(p, `${TITLE} !== ${JSON.stringify(titles.at(-1))}`);
      }
      assert.equal(titles[0], 'Paga para los niños');
      assert.equal(titles[2], 'Un vídeo de fondo');
      assert.equal(titles[3], 'La compra, desde cualquier móvil', 'after the three of 1.2');
      assert.equal(titles[6], 'Marco 1.0', 'after the three of 1.1');
      assert.equal(titles.length, 17);
      assert.equal(await p.eval(TITLE), 'Todo listo');
      assert.equal(await p.eval(CHAPTERS), 'Marco 1.2,Marco 1.1,Marco 1.0*');
      // straight to one of them
      await click(p, 'Marco 1.1');
      await until(p, `${TITLE} === 'La compra, desde cualquier móvil'`);
      // before it is seen, the menu opens the same
      await click(p, 'Ver luego');
      await until(p, `document.querySelector('.hero__version')`);
      await p.eval(`document.querySelector('.hero__version').click()`);
      await until(p, `${OPEN} && ${CHAPTERS} === 'Marco 1.2*,Marco 1.1,Marco 1.0'`);
      await key(p, 'Escape');
      await seen('1.2.0');

      setSeen('1.1.0');
      await load(p);
      await until(p, OPEN);
      assert.equal(await p.eval(`document.querySelector('.news__version').textContent + document.querySelectorAll('.news__versions').length`), 'Marco 1.20');
      assert.equal(await p.eval(`document.querySelectorAll('.news__dots button').length`), 4);
      assert.deepEqual(uncaught(p), []);
    } finally {
      await p.close();
      await site.close();
      later.closeAllConnections?.();
      await new Promise((r) => { later.close(r); });
    }
  });
});
