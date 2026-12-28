// The admin's frame in headless Chrome, on the real app behind the Vite dev server: every page (and the old links to
// moved cards) opens in its group with its tab marked; validation errors are counted on the tab and in the menu; the
// phone's bottom bar opens the menu with the keyboard and stays clear of the save bar; the first steps are dismissed on
// the server; a key opens in a dialog from Conexiones. Skipped without a browser (set CHROME_PATH).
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
import { loadWebModules } from './webModules.js';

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
const key = async (p, k, code) => {
  for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: code, ...(k === 'Enter' ? { text: '\r' } : {}) });
};

const chrome = findChrome();
describe('admin frame in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser, nav;
  before(async () => {
    [nav] = await loadWebModules('/web/admin/navFilter.ts');
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-shell-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.admin = { firstSteps: { done: ['layout'] } };
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    store.initStore(dir);
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    setServerVersion('test');
    await ensurePassword();
    const hash = await hashPassword('secret-pass-123');
    store.updateSecrets((s) => { s.passwordHash = hash; s.passwordIsDefault = false; });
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
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const open = async (width, height, hash = '#/home') => {
    const p = await browser.page(`${web.url}/admin/`, { width, height });
    await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'es');
      if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
      window.__before = 1;
      location.hash = ${JSON.stringify(hash)};
      location.reload();
    })()`).catch(() => {});
    await until(p, `!window.__before && document.querySelector('main.content')`);
    return p;
  };
  const uncaught = (p) => p.errors().map((e) => e.params?.exceptionDetails?.exception?.description ?? e.params?.exceptionDetails?.text ?? e.params?.args?.[0]?.value).filter((m) => m && !/Failed to load resource/.test(String(m)));
  const goTo = async (p, hash, id) => {
    await p.eval(`location.hash = ${JSON.stringify(hash)}`);
    await until(p, `document.querySelector('main.content--${id}') && document.querySelector('main h1')`);
  };

  test('menus and small panels open whole: inside the page, over everything, on any width', async () => {
    // how much of an open panel cannot be touched: past the window, or under the menu, the bottom bar, another card
    const hidden = (sel) => `(() => {
      const e = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.offsetWidth);
      if (!e) return 'not open';
      const r = e.getBoundingClientRect();
      let n = 0;
      for (let a = 0.05; a < 1; a += 0.1) for (let b = 0.05; b < 1; b += 0.1) if (!e.contains(document.elementFromPoint(r.left + r.width * a, r.top + r.height * b))) n++;
      return n ? n + ' of 100 hidden at ' + [r.left, r.top, r.right, r.bottom].map(Math.round) : 'whole';
    })()`;
    for (const [width, height] of [[1440, 844], [1100, 700], [768, 844], [390, 760]]) {
      const p = await open(width, height, '#/home');
      try {
        const check = async (button, panel, what) => {
          await p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(button)})].find((x) => x.offsetWidth); b.scrollIntoView({ block: 'end' }); b.click(); })()`);
          await until(p, `document.querySelector(${JSON.stringify(panel)})`);
          await wait(250);
          assert.equal(await p.eval(hidden(panel)), 'whole', `${what} at ${width}`);
          await p.eval(`document.querySelector(${JSON.stringify(panel)}) && [...document.querySelectorAll(${JSON.stringify(button)})].find((x) => x.offsetWidth).click()`);
        };
        await check('.scr-switch__btn', '.scr-switch__menu', 'the list of screens');
        await until(p, `document.querySelector('.privacy-menu > button')`);
        await check('.privacy-menu > button', '.privacy-menu__pop', 'private mode');
        await goTo(p, '#/layout', 'layout');
        await check('.swatch-btn', '.pop__panel--color', 'the colours');
        await check('.emoji-btn, .scr-switch__btn', '.pop__panel--emoji, .scr-switch__menu', 'a panel');
        assert.deepEqual(uncaught(p), []);
      } finally {
        await p.close();
      }
    }
  });

  test('every page opens from its address with its tab and its group marked, and one heading', async () => {
    const p = await open(1440, 900);
    try {
      const moved = [['#/homeassistant/ha-doorbell', 'doorbell'], ['#/cameras/ha-doorbell', 'doorbell'], ['#/api/api-doorbell', 'doorbell']];
      const groups = nav.navGroups(nav.NAV_ITEMS, store.getConfig());
      for (const [hash, id] of [...nav.NAV_ITEMS.map((n) => [`#/${n.id}`, n.id]), ...moved]) {
        await goTo(p, hash, id);
        const g = groups.find((x) => x.pages.some((n) => n.id === id));
        const s = await p.eval(`(() => {
          const tab = [...document.querySelectorAll('.tabs [aria-current="page"]')].map((a) => a.getAttribute('href'));
          const menu = [...document.querySelectorAll('.sidebar .nav__item[aria-current]')].map((a) => a.getAttribute('href'));
          return { tab, menu, tabs: document.querySelectorAll('.tabs__tab').length, h1: document.querySelectorAll('h1').length, wide: document.documentElement.scrollWidth > innerWidth };
        })()`);
        assert.deepEqual(s.menu, [`#/${g.pages[0].id}`], hash);
        assert.deepEqual(s.tab, g.pages.length > 1 ? [`#/${id}`] : [], hash);
        assert.equal(s.tabs, g.pages.length > 1 ? g.pages.length : 0, hash);
        assert.equal(s.h1, 1, hash);
        assert.equal(s.wide, false, hash);
      }
      assert.deepEqual(uncaught(p), []);
    } finally {
      await p.close();
    }
  });

  test('a validation error is counted on its tab and in the menu, and the save bar leads to it from another page', async () => {
    const p = await open(1440, 900, '#/homeassistant');
    try {
      await until(p, `document.querySelector('#ha-conn .toggle')`);
      await p.eval(`(() => { document.querySelector('#ha-conn .toggle').click(); })()`);
      await until(p, `document.querySelector('.savebar.is-visible')`);
      await p.eval(`(() => { const i = document.querySelector('#ha-conn input'); i.value = 'not an address'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await until(p, `document.querySelector('.tabs__tab[href="#/homeassistant"] .nav__err')`);
      assert.match(await p.eval(`document.querySelector('.sidebar .nav__item[href="#/homeassistant"] .nav__err').textContent`), /1/);
      await goTo(p, '#/calendars', 'calendars');
      await p.eval(`document.querySelector('.savebar__errs').click()`);
      await until(p, `location.hash === '#/homeassistant'`);
      assert.equal(await p.eval(`document.querySelector('#ha-conn input').value`), 'not an address', 'the edit is still there');
    } finally {
      await p.close();
    }
  });

  test('phone: the bottom bar, the menu with the keyboard, and the save bar above it', async () => {
    const p = await open(390, 844);
    try {
      const bar = await p.eval(`[...document.querySelectorAll('.bottombar__item')].map((x) => [x.textContent, x.getAttribute('aria-current')])`);
      assert.deepEqual(bar, [['Inicio', 'page'], ['Avisos', null], ['Familia', null], ['Más', null]]);
      assert.equal(await p.eval(`getComputedStyle(document.querySelector('.sidebar')).visibility`), 'hidden', 'a closed menu is out of the Tab order');
      await p.eval(`document.querySelector('.bottombar button').focus()`);
      await key(p, 'Enter', 13);
      await until(p, `document.querySelector('.sidebar').contains(document.activeElement)`);
      assert.equal(await p.eval(`document.querySelector('.bottombar button').getAttribute('aria-expanded') + document.querySelector('.main-col').inert`), 'truetrue');
      await key(p, 'Escape', 27);
      await until(p, `document.activeElement === document.querySelector('.bottombar button')`);
      assert.equal(await p.eval(`document.querySelector('.shell').classList.contains('nav-open')`), false);
      // the link of the page that is open closes the menu too
      await p.eval(`document.querySelector('.bottombar button').click()`);
      await until(p, `document.querySelector('.nav-open .nav__item.is-active')`);
      await p.eval(`document.querySelector('.nav__item.is-active').click()`);
      await until(p, `!document.querySelector('.nav-open')`);
      // an unsaved change: the save bar sits above the bottom bar
      await goTo(p, '#/background', 'background');
      await p.eval(`document.querySelector('main .toggle').click()`);
      await until(p, `document.querySelector('.savebar.is-visible')`);
      await wait(600);
      const r = await p.eval(`({ save: document.querySelector('.savebar__inner').getBoundingClientRect().bottom, bar: document.querySelector('.bottombar').getBoundingClientRect().top })`);
      assert.ok(r.save <= r.bar, JSON.stringify(r));
      // a dialog covers the bar
      await goTo(p, '#/connections', 'connections');
      await p.eval(`document.querySelector('#conn-commute button').click()`);
      await until(p, `document.querySelector('[role="dialog"] input')`);
      await until(p, `!!document.elementFromPoint(195, innerHeight - 20).closest('.modal-backdrop')`);
      assert.deepEqual(uncaught(p), []);
    } finally {
      await p.close();
    }
  });

  test('a dialog keeps the keyboard inside it, and closing gives it back to its button', async () => {
    const p = await open(1280, 900);
    const tab = async (shift = false) => {
      for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9, modifiers: shift ? 8 : 0 });
    };
    try {
      await goTo(p, '#/connections', 'connections');
      const button = `document.querySelector('#conn-commute button')`;
      await p.eval(`${button}.focus()`);
      await key(p, 'Enter', 13);
      await until(p, `document.querySelector('[role="dialog"]')?.contains(document.activeElement)`);
      // it is called by its title
      assert.ok(await p.eval(`document.getElementById(document.querySelector('[role="dialog"]').getAttribute('aria-labelledby'))?.textContent.trim().length > 3`));
      const stops = new Set();
      for (let i = 0; i < 25; i++) {
        await tab();
        stops.add(await p.eval(`(() => { const d = document.querySelector('[role="dialog"]'), a = document.activeElement; return d.contains(a) ? [...d.querySelectorAll('*')].indexOf(a) : 'outside ' + a.outerHTML.slice(0, 80); })()`));
      }
      assert.deepEqual([...stops].filter((x) => typeof x === 'string'), []);
      assert.ok(stops.size > 2, 'Tab goes through the dialog');
      for (let i = 0; i < 4; i++) await tab(true);
      assert.ok(await p.eval(`document.querySelector('[role="dialog"]').contains(document.activeElement)`), 'and back');
      await key(p, 'Escape', 27);
      await until(p, `!document.querySelector('[role="dialog"]') && document.activeElement === ${button}`);
      assert.deepEqual(uncaught(p), []);
    } finally {
      await p.close();
    }
  });

  test('first steps: a step is skipped for every device, the rest open their page, and closing ends the list', async () => {
    const p = await open(1280, 900);
    try {
      await until(p, `document.querySelectorAll('.steps__item').length === 4`);
      const state = () => p.eval(`[...document.querySelectorAll('.steps__item')].map((x) => x.dataset.step + (x.classList.contains('is-done') ? '+' : ''))`);
      assert.deepEqual(await state(), ['calendar', 'screen', 'layout+', 'family']);
      assert.equal(await p.eval(`!!document.querySelector('.warn-row--info')`), false, 'no second line asking for a device');
      await p.eval(`document.querySelector('[data-step="family"] button').click()`);
      await until(p, `!document.querySelector('[data-step="family"]')`);
      assert.deepEqual(store.getConfig().admin.firstSteps, { done: ['layout'], skip: ['family'] });
      await p.eval(`document.querySelectorAll('[data-step="calendar"] button')[1].click()`);
      await until(p, `location.hash === '#/calendars'`);
      await goTo(p, '#/home', 'home');
      await until(p, `document.querySelector('.steps__head .icon-btn')`);
      await p.eval(`document.querySelector('.steps__head .icon-btn').click()`);
      await until(p, `!document.querySelector('.steps')`);
      assert.deepEqual(store.getConfig().admin.firstSteps.skip, ['calendar', 'screen', 'family']);
    } finally {
      await p.close();
    }
  });
});
