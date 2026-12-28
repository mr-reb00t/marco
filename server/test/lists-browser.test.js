// The household's own lists in headless Chrome, on the real app behind the Vite dev server: a phone in a shop whose
// connection drops keeps working and sends everything once when it is back, what one page changes shows on the others at
// once, and a touch screen adds with a suggestion and with its keyboard and ticks. Skipped without a browser.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays } from '../displays.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import { _resetLists, addItems, listItems } from '../lists.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const SHOP = 'tb_shop';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(p, expr, ms = 10_000) {
  const end = Date.now() + ms * PATIENCE;
  for (;;) {
    const v = await p.eval(expr);
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${expr}`);
    await wait(80);
  }
}

const chrome = findChrome();
describe('own lists in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, base, web, browser, cookie;
  const call = async (method, url, body) => (await fetch(base + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-lists-ui-'));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    const s = c.screens[0];
    s.screen.language = 'es';
    s.screen.touch = true;
    s.layout.preset = 'canvas';
    s.canvas.items = [{ id: 'cv_shop0001', kind: 'todo', pos: { zone: 'main', x: 0, y: 0, size: 'custom', w: 14, h: 14 }, props: { listIds: [SHOP] } }];
    c.todo.boards = [{ id: SHOP, name: 'Compra', kind: 'shopping', emoji: '' }];
    const v = validateConfig(c);
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    for (const reset of [_resetDisplays, _resetFamilyAccess, _resetLists, _resetLoginLimits]) reset();
    await ensurePassword();
    server = await new Promise((resolve) => { const x = createApp({ version: 'test', dist: path.join(dir, 'no-dist') }).listen(0, '127.0.0.1', () => resolve(x)); });
    base = `http://127.0.0.1:${server.address().port}`;
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
    cookie = login.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    web = await startWeb({ api: base });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  /** The items of the phone's list by aisle, the ticked ones last: "Lácteos y huevos: leche ×2". */
  const ROWS = `[...document.querySelectorAll('.l-list section')].map((s) => [...s.querySelector('h2').childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('').trim() + ': ' + [...s.querySelectorAll('.l-row')].map((r) => r.querySelector('.l-tick').innerText.replace(/\\s+/g, ' ').trim().toLowerCase()).join(', ')).join(' | ')`;
  const type = (p, text) => p.eval(`(() => { const i = document.querySelector('.l-add .l-input'); i.value = ${JSON.stringify(text)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);

  test('a phone keeps working without a connection and sends everything once; others see it at once', async () => {
    const { link } = await call('POST', '/api/admin/family-access', { name: 'Ana', perms: { lists: true } });
    // the phone already traded its link for a token
    const { token } = await call('POST', '/api/member/redeem', { link: link.path.slice('/my/'.length).replace(/\?.*$/, '') });
    const p = await browser.page(`${web.url}/member/index.html?lang=es`, { width: 390, height: 844 });
    try {
      await p.eval(`localStorage.setItem('marco.member.token', ${JSON.stringify(token)}); location.href = '/member/index.html?lang=es'`);
      await wait(300);
      await until(p, `[...document.querySelectorAll('.l-link')].some((b) => b.textContent.includes('Compra'))`);
      await p.eval(`[...document.querySelectorAll('.l-link')].find((b) => b.textContent.includes('Compra')).click()`);
      await until(p, `!!document.querySelector('.l-add .l-input')`);
      // from somewhere else: here at once, not at the next minute
      addItems(SHOP, ['2 leches', 'pan']);
      assert.match(await until(p, `${ROWS}.includes('pan') && ${ROWS}`), /Panadería: pan \| Lácteos y huevos: leches ×2/);
      // the add box stays under the thumb
      const box = await p.eval(`(() => { const r = document.querySelector('.l-add').getBoundingClientRect(); return [Math.round(r.bottom), innerHeight, document.documentElement.scrollWidth, innerWidth]; })()`);
      assert.ok(Math.abs(box[0] - box[1]) <= 1 && box[2] <= box[3], String(box));

      // the connection drops (the page's own requests fail, and one is taken by the server but its answer is lost)
      await p.eval(`(() => { const f = window.fetch; window.__up = f; let n = 0; window.fetch = (u, o) => (String(u).includes('/ops') && !n++ ? f(u, o).then(() => { throw new TypeError('lost'); }) : Promise.reject(new TypeError('down'))); })()`);
      await type(p, 'leche, tomates');
      await p.eval(`document.querySelector('.l-add .l-plus').click()`);
      await until(p, `${ROWS}.includes('tomates')`);
      await p.eval(`[...document.querySelectorAll('.l-row')].find((r) => r.textContent.includes('pan')).querySelector('.l-tick').click()`);
      const off = await until(p, `document.querySelector('.l-note.is-off')?.textContent`);
      assert.match(off, /Sin conexión/);
      assert.match(await p.eval(ROWS), /tomates.*leches ×3.*En el carro: 1.*pan/i);
      assert.equal(JSON.parse(await p.eval(`localStorage.getItem('marco.member.lists.queue')`)).length > 0, true, 'kept in the phone meanwhile');
      // back
      await p.eval(`(() => { window.fetch = window.__up; dispatchEvent(new Event('online')); })()`);
      await until(p, `!document.querySelector('.l-note.is-off') && localStorage.getItem('marco.member.lists.queue') === '[]'`);
      assert.deepEqual(listItems(SHOP).map((i) => [i.text, i.qty, i.done]), [['leches', 3, false], ['pan', undefined, true], ['tomates', undefined, false]]);
      // the ticked ones go together
      await p.eval(`document.querySelector('.l-text').click()`);
      await until(p, `!document.querySelector('.l-done')`);
      for (let i = 0; i < 50 && listItems(SHOP).length > 2; i++) await wait(50);
      assert.equal(listItems(SHOP).length, 2);
      // the edit sheet: a quantity and another aisle, remembered for the thing
      await p.eval(`[...document.querySelectorAll('.l-row')].find((r) => r.textContent.includes('tomates')).querySelector('.l-icon').click()`);
      await until(p, `!!document.querySelector('.l-sheet')`);
      await p.eval(`document.querySelectorAll('.l-stepper .l-btn')[1].click()`);
      await p.eval(`[...document.querySelectorAll('.l-aisles button')].find((b) => b.textContent.includes('Despensa')).click()`);
      await wait(50);
      await p.eval(`document.querySelector('.l-sheet-f .is-main').click()`);
      assert.match(await until(p, `!document.querySelector('.l-sheet') && ${ROWS}.includes('Despensa') && ${ROWS}`), /Despensa: tomates ×2/);
      // out of the list with the arrow, to the page before
      await p.eval(`document.querySelector('.l-top .l-icon').click()`);
      await until(p, `!!document.querySelector('.m-head')`);
    } finally {
      await p.close();
    }
  });

  test('a to-do list is put in order by the handle, with a finger and with the arrow keys, also while it changes', async () => {
    const names = () => listItems('local').filter((i) => !i.done).map((i) => i.text);
    addItems('local', ['uno', 'dos', 'tres', 'cuatro']);
    const { link } = await call('POST', '/api/admin/family-access', { name: 'Leo', perms: { lists: true } });
    const { token } = await call('POST', '/api/member/redeem', { link: link.path.slice('/my/'.length).replace(/\?.*$/, '') });
    const p = await browser.page(`${web.url}/member/index.html?lang=es`, { width: 390, height: 844 });
    const until1 = async (want) => { for (let i = 0; i < 100 && String(names()) !== String(want); i++) await wait(50); assert.deepEqual(names(), want); };
    const SHOWN = `[...document.querySelectorAll('.l-row:not(.is-done) .l-name')].map((x) => x.textContent).join()`;
    try {
      await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
      await p.eval(`localStorage.setItem('marco.member.token', ${JSON.stringify(token)}); location.href = '/member/index.html?lang=es'`);
      await wait(300);
      await until(p, `[...document.querySelectorAll('.l-link')].some((b) => b.textContent.includes('Tareas'))`);
      await p.eval(`[...document.querySelectorAll('.l-link')].find((b) => b.textContent.includes('Tareas')).click()`);
      await until(p, `${SHOWN} === 'uno,dos,tres,cuatro'`);
      const at = (name) => p.eval(`(() => { const r = [...document.querySelectorAll('.l-row')].find((x) => x.textContent.includes(${JSON.stringify(name)})); const g = r.querySelector('.l-grip').getBoundingClientRect(); return { x: g.x + g.width / 2, y: g.y + g.height / 2, h: r.offsetHeight }; })()`);
      const touch = (type, x, y) => p.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      // the first to the third place; meanwhile somebody ticks the one that would follow it
      const a = await at('uno');
      await touch('touchStart', a.x, a.y);
      for (const d of [0.5, 1, 1.5, 2]) await touch('touchMove', a.x, a.y + a.h * d);
      await until(p, `document.querySelector('.l-rows.is-dragging .l-row.is-held')?.textContent.includes('uno')`);
      const last = listItems('local').find((i) => i.text === 'cuatro').id;
      await call('POST', '/api/admin/lists/ops', { ops: [{ op: 'done', item: last, done: true }] });
      await until(p, `!!document.querySelector('.l-row.is-done')`);
      await touch('touchEnd');
      await until1(['dos', 'tres', 'uno']);
      assert.equal(await until(p, `!document.querySelector('.is-dragging') && ${SHOWN}`), 'dos,tres,uno');
      // Escape and a tap on the handle change nothing
      const b = await at('dos');
      await touch('touchStart', b.x, b.y);
      await touch('touchMove', b.x, b.y + b.h * 2);
      await until(p, `!!document.querySelector('.l-row.is-held')`);
      await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape' });
      await until(p, `!document.querySelector('.l-row.is-held')`);
      await touch('touchEnd');
      await touch('touchStart', b.x, b.y);
      await touch('touchEnd');
      await wait(150);
      assert.deepEqual(names(), ['dos', 'tres', 'uno']);
      // with the keyboard, and the handle keeps the focus
      await p.eval(`[...document.querySelectorAll('.l-row')].find((r) => r.textContent.includes('uno')).querySelector('.l-grip').focus()`);
      for (const want of [['dos', 'uno', 'tres'], ['uno', 'dos', 'tres'], ['uno', 'dos', 'tres']]) {
        await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'ArrowUp', code: 'ArrowUp' });
        await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowUp', code: 'ArrowUp' });
        await until1(want);
        await until(p, `${SHOWN} === ${JSON.stringify(want.join())} && document.activeElement.classList.contains('l-grip') && document.activeElement.closest('.l-row').textContent.includes('uno')`);
      }
    } finally {
      await p.close();
    }
  });

  test('a touch screen: the card by aisle, adding with a suggestion and with the keyboard, ticking', async () => {
    const { links } = await call('GET', '/api/admin/display-links');
    const tv = await browser.page(`${web.url}/d/${links[0].key}?lite=1`, { width: 1920, height: 1080 });
    const tap = (sel) => tv.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); const r = e.getBoundingClientRect(); const o = { bubbles: true, cancelable: true, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2, pointerId: 1, pointerType: 'touch' }; e.dispatchEvent(new PointerEvent('pointerdown', o)); e.dispatchEvent(new PointerEvent('pointerup', o)); })()`);
    const LIST = `[...document.querySelectorAll('.is-shop li')].map((l) => l.innerText.replace(/\\s+/g, ' ').trim().toLowerCase())`;
    try {
      await until(tv, `!!document.querySelector('.is-shop li')`);
      await tap('.td-add');
      const offer = await until(tv, `document.querySelector('[data-la-offer]')?.textContent`);
      assert.equal(offer.toLowerCase(), 'pan', 'bought before, not on the list');
      await tap('[data-la-offer]');
      await until(tv, `${LIST}.some((x) => x.startsWith('pan'))`);
      await tap('[data-la-type]');
      for (const k of ['2', ' ', 'k', 'i', 'w', 'i', 's']) await tap(`#kbd [data-c="${k}"], #kbd [data-c="${k.toUpperCase()}"]`);
      assert.equal((await tv.eval(`document.querySelector('#kbd input').value`)).toLowerCase(), '2 kiwis');
      await tap('#kbd [data-k="enter"]');
      await until(tv, `${LIST}.some((x) => x === 'kiwis ×2')`);
      assert.equal(await tv.eval(`!!document.querySelector('#kbd')`), false);
      await tap('.cs-close');
      await tap('.is-shop li');
      const id = await tv.eval(`document.querySelector('.is-shop li.done')?.dataset.task`);
      for (let i = 0; i < 50 && !listItems(SHOP).some((x) => x.done); i++) await wait(50);
      assert.deepEqual(listItems(SHOP).filter((x) => x.done).map((x) => x.id), [id]);
      const card = await tv.eval(`(() => { const b = document.querySelector('.cv-todo'); return { over: b.scrollHeight > b.clientHeight + 1 || b.scrollWidth > b.clientWidth + 1, size: parseFloat(getComputedStyle(document.querySelector('.is-shop li')).fontSize) }; })()`);
      assert.equal(card.over, false);
      assert.ok(card.size >= 30, `${card.size} px: read from the door`);
    } finally {
      await tv.close();
    }
  });

  test('Family access says who adds to-dos and not to the shopping, and one tap gives it (#79)', async () => {
    const { person } = await call('POST', '/api/admin/family-access', { name: 'Marie', perms: { todo: true } });
    const p = await browser.page(`${web.url}/admin/`, { width: 1100, height: 900 });
    const HINT = `[...document.querySelectorAll('.fa-person')].find((x) => x.textContent.includes('Marie'))?.querySelector('.fa-person__hint')`;
    try {
      await p.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'es');
        await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        history.replaceState(null, '', '/admin/#/family/fam-people');
        location.reload();
      })()`).catch(() => {});
      await wait(300);
      await until(p, `!!(${HINT})`, 20_000);
      assert.equal(await p.eval(`[...document.querySelectorAll('.fa-person__hint')].length`), 1, 'not for those who have the lists');
      await p.eval(`${HINT}.querySelector('button').click()`);
      await until(p, `document.querySelector('.fa-person') && !(${HINT})`);
      const now = (await call('GET', '/api/admin/family-access')).people.find((x) => x.id === person.id);
      assert.deepEqual([now.perms.todo, now.perms.lists, now.perms.events, now.name], [true, true, false, 'Marie']);
    } finally {
      await p.close();
    }
  });
});
