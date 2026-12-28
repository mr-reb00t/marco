// Sistema > Menú in headless Chrome, on the real app behind the Vite dev server: a group moves with the keyboard and by
// dragging, one is hidden, a page of one screen, a card, an action and a link are added, the pin of a page, a deleted
// screen, the phone's bar, and back to the usual menu. Skipped without a browser (set CHROME_PATH).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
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
const CODES = { ArrowUp: 38, ArrowDown: 40, Enter: 13 };
const key = async (p, k) => {
  for (const type of ['keyDown', 'keyUp']) await p.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: CODES[k], ...(k === 'Enter' ? { text: '\r' } : {}) });
};
async function saved(fn) {
  const end = Date.now() + 8000;
  for (;;) {
    const v = fn(store.getConfig().admin?.menu);
    if (v) return v;
    if (Date.now() > end) throw new Error(`not saved: ${fn} ${JSON.stringify(store.getConfig().admin)}`);
    await wait(50);
  }
}

const chrome = findChrome();
describe('the admin menu in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-menu-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.screens.push({ ...defaultScreenProfile({ id: 's_cocina', slug: 'cocina', name: 'Cocina' }), id: 's_cocina', slug: 'cocina', name: 'Cocina' });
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

  const open = async (width, height, hash) => {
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
  const menu = (p) => p.eval(`[...document.querySelectorAll('.sidebar .nav__item .nav__label')].map((x) => x.firstChild.textContent)`);
  const button = (p, root, text) => p.eval(`(() => { const b = [...document.querySelectorAll('${root} button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) throw new Error('no button ' + ${JSON.stringify(text)}); b.click(); })()`);
  const type = (p, sel, text) => p.eval(`(() => { const i = document.querySelector('${sel}'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  const add = async (p) => {
    await button(p, '#menu-list', 'Añadir entrada');
    await until(p, `document.querySelector('[role="dialog"] .menu-pick')`);
  };
  const done = async (p) => {
    await button(p, '[role="dialog"] .modal__actions', 'Añadir');
    await until(p, `!document.querySelector('[role="dialog"]')`);
  };

  test('order, hide, entries of every kind and back to the usual menu', async () => {
    const p = await open(1440, 900, '#/home');
    try {
      const usual = await menu(p);
      assert.deepEqual(usual, ['Inicio', 'Esta pantalla', 'Pantallas', 'Calendario', 'Tareas y listas', 'Familia', 'Menús', 'Fotos y vídeos', 'Avisos', 'Tiempo y noticias', 'Widgets', 'Home Assistant', 'Conexiones', 'Sistema']);
      assert.ok(await p.eval(`(() => { const n = document.querySelector('.sidebar .nav'); return n.scrollHeight <= n.clientHeight; })()`), 'it fits at 1440 by 900');
      await p.eval(`document.querySelector('.sidebar__tools a[href="#/menu"]').click()`);
      await until(p, `document.querySelector('.menu-ed')`);

      // with the keyboard, the handle keeps the focus
      await p.eval(`document.querySelector('[data-row="todo"] .home-tile__grip').focus()`);
      await key(p, 'ArrowUp');
      await key(p, 'ArrowUp');
      await until(p, `document.activeElement === document.querySelector('[data-row="todo"] .home-tile__grip')`);
      assert.deepEqual((await menu(p)).slice(2, 5), ['Tareas y listas', 'Pantallas', 'Calendario']);
      await saved((m) => m?.items.findIndex((it) => it.id === 'todo') === 3);

      // with the mouse: over two rows down
      const box = (id) => p.eval(`(() => { const e = document.querySelector('[data-row="${id}"] .home-tile__grip'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
      const from = await box('todo');
      const step = await p.eval(`document.querySelector('[data-row="screens"]').offsetTop - document.querySelector('[data-row="todo"]').offsetTop`);
      const mouse = (kind, y) => p.send('Input.dispatchMouseEvent', { type: kind, x: from.x, y, button: 'left', buttons: 1, clickCount: 1 });
      await mouse('mousePressed', from.y);
      for (const d of [0.4, 1, 1.6, 2]) await mouse('mouseMoved', from.y + step * d);
      await until(p, `document.querySelector('.menu-ed.is-dragging [data-row="todo"].is-held')`);
      await mouse('mouseReleased', from.y + step * 2);
      await saved((m) => m === undefined);
      assert.deepEqual(await menu(p), usual);

      // hidden: out of the menu, found by its address and marked while it is open
      assert.equal(await p.eval(`document.querySelectorAll('[data-row="home"] .icon-btn, [data-row="system"] .icon-btn').length`), 4, 'only the arrows');
      await p.eval(`document.querySelector('[data-row="media"] [aria-label="Ocultar Fotos y vídeos"]').click()`);
      await saved((m) => m?.items.find((it) => it.id === 'media').hidden);
      assert.ok(!(await menu(p)).includes('Fotos y vídeos'));
      await p.eval(`location.hash = '#/videos'`);
      await until(p, `document.querySelector('.sidebar .nav__item.is-active')?.textContent.startsWith('Fotos y vídeos')`);
      await p.eval(`location.hash = '#/menu'`);
      await until(p, `document.querySelector('.menu-ed')`);
      assert.ok(!(await menu(p)).includes('Fotos y vídeos'));

      // a page of a screen
      await add(p);
      await p.eval(`document.querySelector('[role="dialog"] input').focus()`);
      await type(p, '[role="dialog"] input', 'fondo');
      await key(p, 'Enter');
      await until(p, `document.querySelector('[role="dialog"] .menu-chosen')`);
      await p.eval(`(() => { const s = document.querySelector('[role="dialog"] select'); s.value = 's_cocina'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await until(p, `document.querySelector('.menu-name input').value === 'Fondo · Cocina'`);
      await done(p);
      const back = await saved((m) => m?.items.find((it) => it.page === 'background'));
      assert.deepEqual(back, { kind: 'page', id: back.id, page: 'background', screen: 's_cocina' });
      await p.eval(`[...document.querySelectorAll('.sidebar .nav__item')].find((a) => a.textContent === 'Fondo · Cocina').click()`);
      await until(p, `location.hash === '#/background?screen=cocina' && document.querySelector('.sidebar .nav__item[aria-current]')?.textContent === 'Fondo · Cocina'`);
      assert.equal(await p.eval(`document.querySelectorAll('.sidebar [aria-current]').length`), 1);
      assert.equal(await p.eval(`document.querySelector('.page-head__pin').getAttribute('aria-label')`), 'Quitar del menú');
      await p.eval(`location.hash = '#/menu'`);
      await until(p, `document.querySelector('.menu-ed')`);

      // a link: a dangerous one is refused, one without http:// gets it
      await add(p);
      await button(p, '[role="dialog"] .seg', 'Enlace');
      await until(p, `document.querySelector('[role="dialog"] input[type="url"]')`);
      await type(p, '[role="dialog"] input[type="url"]', 'javascript:alert(1)');
      await button(p, '[role="dialog"] .modal__actions', 'Añadir');
      await until(p, `document.querySelector('[role="dialog"] .field__error')`);
      await type(p, '[role="dialog"] input[type="url"]', '192.168.1.1');
      await until(p, `document.querySelector('.menu-name input')`);
      await type(p, '.menu-name input', 'Router');
      await done(p);
      await saved((m) => m?.items.find((it) => it.kind === 'link' && it.url === 'http://192.168.1.1/' && it.name === 'Router'));
      assert.deepEqual(await p.eval(`(() => { const a = [...document.querySelectorAll('.sidebar a.nav__item')].find((x) => x.textContent === 'Router'); return [a.getAttribute('href'), a.target, a.rel]; })()`), ['http://192.168.1.1/', '_blank', 'noopener noreferrer']);

      // an action runs from the menu
      await add(p);
      await button(p, '[role="dialog"] .seg', 'Acción');
      await until(p, `document.querySelector('[role="dialog"] .menu-pick--actions')`);
      await button(p, '[role="dialog"] .menu-pick--actions', 'Modo privado durante 1 hora');
      await until(p, `document.querySelector('.menu-name input')`);
      await done(p);
      await saved((m) => m?.items.find((it) => it.action === 'private-hour'));
      await button(p, '.sidebar', 'Modo privado durante 1 hora');
      await until(p, `document.querySelector('.privacy-banner')`);

      // the usual menu again
      await button(p, '.page-head__actions', 'Volver al menú de siempre');
      await until(p, `document.querySelector('[role="dialog"], [role="alertdialog"]')`);
      await button(p, '.modal__actions', 'Restablecer');
      await saved((m) => m === undefined);
      assert.deepEqual(await menu(p), usual);
      assert.deepEqual(uncaught(p), []);
    } finally {
      await p.close();
    }
  });

  test('the pin of a tab, undone from its message; the entry of a deleted screen; the phone bar', async () => {
    const p = await open(390, 844, '#/family/fam-routines');
    try {
      await until(p, `document.querySelector('.page-head__pin')`);
      await p.eval(`document.querySelector('.page-head__pin').click()`);
      await saved((m) => m?.items.find((it) => it.page === 'family' && it.anchor === 'fam-routines'));
      await until(p, `document.querySelector('.toast__action')`);
      await p.eval(`document.querySelector('.toast__action').click()`);
      await saved((m) => m === undefined);

      const c = structuredClone(store.getConfig());
      c.admin = { menu: { items: [{ kind: 'page', id: 'm_dead', page: 'layout', screen: 's_gone' }, { kind: 'page', id: 'm_todo', page: 'todo', name: 'Compra', emoji: '🛒' }] } };
      store.saveConfig(c, { reason: 'server' });
      await p.close();
      const q = await open(390, 844, '#/menu');
      try {
        await until(q, `document.querySelector('[data-row="m_dead"].is-dim')`);
        assert.ok(!(await menu(q)).some((x) => /Diseño/.test(x)));
        await button(q, '[data-row="m_dead"]', 'Quitar');
        await saved((m) => m && !m.items.some((it) => it.id === 'm_dead'));
        await q.eval(`(() => { const s = document.querySelectorAll('#menu-bar select')[1]; s.value = 'm_todo'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
        await saved((m) => m?.bar?.join() === 'home,m_todo,family');
        assert.deepEqual(await q.eval(`[...document.querySelectorAll('.bottombar__item > span:last-child')].map((x) => x.textContent)`), ['Inicio', 'Compra', 'Familia', 'Más']);
        assert.deepEqual(uncaught(q), []);
      } finally {
        await q.close();
      }
    } finally {
      await p.close().catch(() => {});
    }
  });

  test('in Home Assistant\'s sidebar a link to Home Assistant itself does not get the path of Marco', async () => {
    const p = await open(1100, 800, '#/menu');
    try {
      const [link, bare, own, other] = await p.eval(`(async () => {
        document.documentElement.dataset.base = '/api/hassio_ingress/abc';
        const { outsideHref } = await import('/shared/base.ts?in-sidebar');
        const href = (v) => { const a = document.createElement('a'); a.setAttribute('href', v); return a.href.replace(location.origin, ''); };
        const ha = location.origin + '/lovelace/0';
        return [href(outsideHref(ha)), href(ha), href('/media/x'), href(outsideHref('http://192.168.1.1/'))];
      })()`);
      assert.deepEqual([link, bare, own, other], ['/lovelace/0', '/api/hassio_ingress/abc/lovelace/0', '/api/hassio_ingress/abc/media/x', 'http://192.168.1.1/']);
    } finally {
      await p.close();
    }
  });
});
