// The admin's Home page in headless Chrome (#58), on the real app behind the Vite dev server: the default layout is
// the one it always had; Customize drags tiles with a mouse and with a finger, moves them with the arrow keys and the
// buttons, makes one a full row, hides one and adds the new cards; Done saves it in the config (the same on every
// device); the new cards redeem a reward, give stars, add and tick a to-do and approve a reward asked for, at once and
// without the save bar; Reset goes back to the default. Skipped without a browser (set CHROME_PATH). With
// MARCO_SHOT_DIR set it also leaves screenshots there.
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
import { askReward, adjustPoints, familyState, askMoney } from '../family.js';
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
    await wait(100);
  }
}

async function shot(p, name, full = false) {
  const dir = process.env.MARCO_SHOT_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await wait(300);
  const params = { format: 'png' };
  if (full) {
    const { w, h } = await p.eval(`({ w: innerWidth, h: document.documentElement.scrollHeight })`);
    Object.assign(params, { captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } });
  }
  fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from((await p.send('Page.captureScreenshot', params)).data, 'base64'));
}

/** Click the first `sel` whose text contains `text`. */
const click = (p, sel, text) => p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.includes(${JSON.stringify(text)})); if (!b) throw new Error('no ' + ${JSON.stringify(text)}); b.click(); return true; })()`);
/** The cards of the page in its columns: [[full], [left], [right]] as ids. */
const layout = (p) => p.eval(`[...document.querySelectorAll('.content > .dash-full, .content > .dash-grid')].map((r) => r.classList.contains('dash-full') ? [r.dataset.homeCard] : [...r.querySelectorAll('.dash-col')].map((c) => [...c.querySelectorAll('[data-home-card]')].map((x) => x.dataset.homeCard)))`);
const tiles = (p) => p.eval(`[...document.querySelectorAll('.home-tiles [data-card]')].map((x) => x.dataset.card)`);
const center = (p, sel) => p.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const setInput = (p, sel, v) => p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

const chrome = findChrome();
describe('admin Home page: Customize and the new cards in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, base, web, browser, cookie;
  const call = async (method, url, body) => {
    const r = await realFetch(base + url, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-home-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.family.enabled = true;
    c.family.members = [
      { id: 'm_lucia', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null },
      { id: 'm_pablo', name: 'Pablo', color: '#4ea8de', avatar: '🦖', kid: true, calendarId: null },
    ];
    c.family.rewards = [
      { id: 'w_ice', title: 'Ice cream', emoji: '🍦', cost: 5 },
      { id: 'w_film', title: 'Pick the film', emoji: '🎬', cost: 8 },
    ];
    c.todo.items = [{ id: 't_milk', text: 'Buy milk', done: false }];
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
    adjustPoints({ memberId: 'm_lucia', delta: 12, note: 'start' });
    adjustPoints({ memberId: 'm_pablo', delta: 9, note: 'start' });
    askReward({ memberId: 'm_pablo', rewardId: 'w_film' });
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    const login = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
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
    globalThis.fetch = realFetch;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const open = async (width, height) => {
    const p = await browser.page(`${web.url}/admin/`, { width, height });
    await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'en');
      localStorage.setItem('marco-admin.welcome-done:admin', '1'); // no first steps card above the cards
      // (only when signed out: a new session ends the one the page's own requests still use, and their 401 clears the cookie)
      if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
      window.__before = 1;
      location.reload();
    })()`).catch(() => {});
    await until(p, `!window.__before && document.querySelector('.content--home .dash-grid')`);
    return p;
  };

  test('the default is the Home page as it was; Customize drags, moves, resizes, hides and adds cards; Done saves it', async () => {
    const p = await open(1280, 900);
    try {
      assert.deepEqual(await layout(p), [['quick'], [['screens', 'events', 'activity'], ['weather', 'health', 'alerts']]]);
      await shot(p, 'home-default', true);
      await click(p, '.home-custom button', 'Customize');
      await until(p, `document.querySelector('.home-edit')`);
      assert.deepEqual(await tiles(p), ['quick', 'screens', 'weather', 'events', 'health', 'activity', 'alerts']);
      const tray = await p.eval(`[...document.querySelectorAll('.home-tray__item strong')].map((x) => x.textContent)`);
      assert.deepEqual(tray, ['Shortcuts', 'Redeem a reward', 'Give or take stars', 'Add a to-do', 'Rewards asked for']);
      // a mouse drags Activity by its grip onto Screens: it takes that place, the others slide along
      const from = await center(p, '[data-card="activity"] .home-tile__grip');
      const to = await center(p, '[data-card="screens"]');
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: from.x, y: from.y, button: 'left', buttons: 1, clickCount: 1 });
      for (let i = 1; i <= 8; i++) {
        await p.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x + ((to.x - from.x) * i) / 8, y: from.y + ((to.y - from.y) * i) / 8, button: 'left', buttons: 1 });
        await wait(30);
      }
      assert.equal(await p.eval(`!!document.querySelector('.home-tile--ghost') && !!document.querySelector('.home-tile.is-placeholder[data-card="activity"]')`), true, 'a ghost follows the pointer over a placeholder');
      await shot(p, 'home-dragging');
      await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: to.x, y: to.y, button: 'left', buttons: 0, clickCount: 1 });
      await until(p, `!document.querySelector('.home-tile--ghost')`);
      assert.deepEqual(await tiles(p), ['quick', 'activity', 'screens', 'weather', 'events', 'health', 'alerts']);
      // the keyboard on the grip: ArrowDown moves it one place, and says where it is
      await p.eval(`document.querySelector('[data-card="activity"] .home-tile__grip').focus()`);
      await Promise.all(['keyDown', 'keyUp'].map((type) => p.send('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 })));
      await until(p, `document.querySelectorAll('.home-tiles [data-card]')[2].dataset.card === 'activity'`);
      assert.equal(await p.eval(`document.activeElement.closest('[data-card]').dataset.card`), 'activity', 'the focus stays on the moved card');
      assert.match(await p.eval(`document.querySelector('.home-edit [aria-live]').textContent`), /Recent activity: position 3 of 7/);
      // the Up button puts it back
      await p.eval(`document.querySelector('[data-card="activity"] .reorder button').click()`);
      await until(p, `document.querySelectorAll('.home-tiles [data-card]')[1].dataset.card === 'activity'`);
      // add the new cards, hide Calendar health, make Give or take stars a full row
      for (const name of ['Shortcuts', 'Redeem a reward', 'Give or take stars', 'Add a to-do', 'Rewards asked for']) {
        await p.eval(`[...document.querySelectorAll('.home-tray__item')].find((x) => x.textContent.includes(${JSON.stringify(name)})).querySelector('button').click()`);
        await wait(60);
      }
      assert.equal(await p.eval(`document.querySelectorAll('.home-tray__item').length`), 0);
      await p.eval(`document.querySelector('[data-card="health"] .home-tile__tools > .icon-btn').click()`);
      await until(p, `!document.querySelector('[data-card="health"]')`);
      await p.eval(`[...document.querySelectorAll('[data-card="stars"] .seg button')].find((b) => b.textContent === 'Full row').click()`);
      await until(p, `document.querySelector('[data-card="stars"]').classList.contains('home-tile--full')`);
      await shot(p, 'home-customize', true);
      // nothing is saved before Done
      assert.equal(store.getConfig().admin, undefined);
      await click(p, '.home-edit__actions button', 'Done');
      await until(p, `!document.querySelector('.home-edit')`);
      const saved = store.getConfig().admin.home.cards;
      assert.deepEqual(saved.filter((c) => !c.hidden).map((c) => c.id), ['quick', 'activity', 'screens', 'weather', 'events', 'alerts', 'shortcuts', 'redeem', 'stars', 'todo', 'requests']);
      assert.equal(saved.find((c) => c.id === 'health').hidden, true);
      assert.equal(saved.find((c) => c.id === 'stars').width, 'full');
      assert.equal(saved.find((c) => c.id === 'shortcuts').width, 'full');
      // the page: Activity first on the left, the full rows on their own
      assert.deepEqual(await layout(p), [
        ['quick'],
        [['activity', 'weather', 'alerts'], ['screens', 'events']],
        ['shortcuts'],
        [['redeem'], []],
        ['stars'],
        [['todo'], ['requests']],
      ]);
      assert.equal(await p.eval(`document.querySelector('.savebar').classList.contains('is-visible')`), false, 'nothing left to save');
      assert.deepEqual(p.errors().map((e) => e.params?.exceptionDetails?.text ?? e.params?.args?.[0]?.value).filter((m) => !/Failed to load resource/.test(String(m))), []);
    } finally {
      await p.close();
    }
  });

  test('the new cards act at once: shortcuts, redeem, stars, a to-do and a reward asked for', async () => {
    const p = await open(1280, 900);
    try {
      await until(p, `document.querySelector('[data-home-card="redeem"] .home-kid')`);
      // Shortcuts: pick Family and To-do, then the button opens the page
      await click(p, '[data-home-card="shortcuts"] button', 'Choose pages');
      await until(p, `document.querySelector('.home-pick')`);
      for (const name of ['Family', 'To-dos']) {
        await p.eval(`[...document.querySelectorAll('.home-pick label')].find((l) => l.textContent.trim() === ${JSON.stringify(name)}).querySelector('input').click()`);
      }
      await click(p, '.modal__actions button', 'Save');
      await until(p, `document.querySelectorAll('.home-shortcut').length === 2`);
      assert.deepEqual(store.getConfig().admin.home.cards.find((c) => c.id === 'shortcuts').sections, ['family', 'todo']);
      // Redeem: Lucía (12 stars) gets the ice cream (5) after the confirmation
      await p.eval(`[...document.querySelectorAll('[data-home-card="redeem"] .home-kid')].find((b) => b.textContent.includes('Lucía')).click()`);
      await p.eval(`(() => { const s = document.querySelector('[data-home-card="redeem"] select'); s.value = 'w_ice'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await click(p, '[data-home-card="redeem"] .btn--primary', 'Redeem');
      await until(p, `document.querySelector('[role="alertdialog"]')`);
      assert.match(await p.eval(`document.querySelector('[role="alertdialog"]').textContent`), /Redeem 🍦 Ice cream for Lucía\?.*5 ⭐ come off and 7 ⭐ are left/);
      await click(p, '[role="alertdialog"] .btn--primary', 'Redeem');
      await until(p, `[...document.querySelectorAll('[data-home-card="redeem"] .home-kid')].find((b) => b.textContent.includes('Lucía')).textContent.includes('7')`);
      assert.ok(familyState().redemptions.some((r) => r.rewardId === 'w_ice' && r.memberId === 'm_lucia'));
      // Stars: take 2 from Pablo with a note
      await p.eval(`[...document.querySelectorAll('[data-home-card="stars"] .home-kid')].find((b) => b.textContent.includes('Pablo')).click()`);
      await p.eval(`[...document.querySelectorAll('[data-home-card="stars"] .seg button')].find((b) => b.textContent === 'Take').click()`);
      await setInput(p, '[data-home-card="stars"] input[type=number]', '2');
      await setInput(p, '[data-home-card="stars"] input[type=text], [data-home-card="stars"] input:not([type])', 'Left the lights on');
      await until(p, `document.querySelector('[data-home-card="stars"] button[type=submit]').textContent.includes('Take 2 ⭐ from Pablo')`);
      await shot(p, 'home-cards', true);
      await p.eval(`document.querySelector('[data-home-card="stars"] button[type=submit]').click()`);
      await until(p, `[...document.querySelectorAll('[data-home-card="stars"] .home-kid')].find((b) => b.textContent.includes('Pablo')).textContent.includes('7')`);
      const adj = familyState().adjustments.find((a) => a.note === 'Left the lights on');
      assert.equal(adj?.delta, -2);
      // A to-do: added and ticked at once, with no save bar
      await setInput(p, '[data-home-card="todo"] input', 'Call the plumber <b>now</b>');
      await p.eval(`document.querySelector('[data-home-card="todo"] button[type=submit]').click()`);
      await until(p, `[...document.querySelectorAll('.home-todo__text')].some((x) => x.textContent === 'Call the plumber <b>now</b>')`);
      // it shows before the server has it
      const saved = async (fn) => { for (let i = 0; i < 60 && !fn(store.getConfig().todo.items); i++) await new Promise((r) => setTimeout(r, 50)); return fn(store.getConfig().todo.items); };
      assert.ok(await saved((l) => l.some((i) => i.text === 'Call the plumber <b>now</b>' && !i.done)));
      assert.equal(await p.eval(`document.querySelector('.home-todo b')`), null, 'the text is shown as text');
      await p.eval(`[...document.querySelectorAll('.home-todo li')].find((li) => li.textContent.includes('Buy milk')).querySelector('input').click()`);
      await until(p, `![...document.querySelectorAll('.home-todo__text')].some((x) => x.textContent === 'Buy milk')`);
      assert.ok(await saved((l) => l.find((i) => i.id === 't_milk').done));
      assert.equal(await p.eval(`document.querySelector('.savebar').classList.contains('is-visible')`), false);
      // Rewards asked for: Pablo's film (8) with 7 stars cannot be approved yet; with 2 more it can
      await until(p, `document.querySelector('[data-home-card="requests"] .fam-balance')`);
      assert.equal(await p.eval(`document.querySelector('[data-home-card="requests"] .btn--primary').disabled`), true);
      await call('POST', '/api/admin/family/adjust', { memberId: 'm_pablo', delta: 2 });
      // the card asks again every 20 s; the stars card's own action updates the state at once
      await p.eval(`[...document.querySelectorAll('[data-home-card="stars"] .seg button')].find((b) => b.textContent === 'Give').click()`);
      await setInput(p, '[data-home-card="stars"] input[type=number]', '1');
      await setInput(p, '[data-home-card="stars"] input:not([type=number])', '');
      await p.eval(`document.querySelector('[data-home-card="stars"] button[type=submit]').click()`);
      await until(p, `!document.querySelector('[data-home-card="requests"] .btn--primary').disabled`);
      await click(p, '[data-home-card="requests"] .btn--primary', 'Approve');
      await until(p, `!document.querySelector('[data-home-card="requests"] .fam-balance')`);
      // stars into money (#82) wait on the same card: Pablo asks from his page, one tap here moves both balances
      store.updateConfig((c) => { c.family.money = { enabled: true, currency: 'EUR', allowances: {}, rate: { stars: 1, amount: 50 } }; });
      adjustPoints({ memberId: 'm_pablo', delta: 4 });
      const had = familyState();
      assert.equal(askMoney({ memberId: 'm_pablo', stars: 4, person: 'Pablo' }).ok, true);
      await p.eval('location.reload()').catch(() => {});
      await until(p, `/4 ⭐ = €2\\.00/.test(document.querySelector('[data-home-card="requests"] .fam-balance')?.textContent ?? '')`);
      await click(p, '[data-home-card="requests"] .btn--primary', 'Approve');
      await until(p, `!document.querySelector('[data-home-card="requests"] .fam-balance')`);
      const [entry] = familyState().money.entries;
      assert.deepEqual([entry.memberId, entry.stars, entry.amount, had.money?.entries?.length ?? 0], ['m_pablo', 4, 200, 0]);
      assert.equal((familyState().requests ?? []).length, 0);
      // the shortcut opens its page
      await click(p, '.home-shortcut', 'To-dos');
      await until(p, `location.hash === '#/todo'`);
      assert.deepEqual(p.errors().map((e) => e.params?.exceptionDetails?.text ?? e.params?.args?.[0]?.value).filter((m) => !/Failed to load resource/.test(String(m))), []);
    } finally {
      await p.close();
    }
  });

  test('a to-do added from Home with unsaved edits elsewhere is saved once; a family load error is shown', async () => {
    const p = await open(1280, 900);
    try {
      // an unsaved edit on the To-dos page brings up the save bar
      await p.eval(`location.hash = '#/todo'`);
      await until(p, `document.querySelector('#todo-lists .l-row')`);
      const shown = store.getConfig().screens[0].todo.enabled;
      await p.eval(`document.querySelector('#todo-lists [role=switch]').click()`);
      await until(p, `document.querySelector('.savebar').classList.contains('is-visible')`);
      await p.eval(`location.hash = '#/home'`);
      await until(p, `document.querySelector('[data-home-card="todo"] input')`);
      await setInput(p, '[data-home-card="todo"] input', 'Fix the tap');
      await p.eval(`document.querySelector('[data-home-card="todo"] button[type=submit]').click()`);
      await until(p, `[...document.querySelectorAll('.home-todo__text')].some((x) => x.textContent === 'Fix the tap')`);
      assert.equal(await p.eval(`document.querySelector('.savebar').classList.contains('is-visible')`), true, 'the other edit still waits');
      // saving the other edit does not bring a second copy of the task
      await click(p, '.savebar .btn--primary', 'Save');
      await until(p, `!document.querySelector('.savebar').classList.contains('is-visible')`);
      const items = store.getConfig().todo.items;
      assert.equal(items.filter((i) => i.text === 'Fix the tap').length, 1, 'one task, not two');
      assert.equal(store.getConfig().screens[0].todo.enabled, !shown, 'the other edit is saved');
      // the family state cannot be loaded: the family cards say so
      await p.eval(`location.hash = '#/todo'`);
      await until(p, `!document.querySelector('.content--home')`);
      await p.eval(`(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).includes('/api/admin/family') ? Promise.reject(new TypeError('down')) : f(u, o)); })()`);
      await p.eval(`location.hash = '#/home'`);
      await until(p, `document.querySelector('[data-home-card="requests"] .callout--error')`);
      for (const id of ['redeem', 'stars', 'requests']) {
        assert.match(await p.eval(`document.querySelector('[data-home-card="${id}"]').textContent`), /No connection to the server\./, id);
      }
      assert.equal(await p.eval(`document.querySelector('[data-home-card="requests"] .skeleton')`), null);
      await shot(p, 'home-family-error', true);
    } finally {
      await p.close();
    }
  });

  test('on a phone: a finger drags a tile by its grip, and Reset goes back to the default', async () => {
    const p = await open(390, 844);
    try {
      await p.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      await shot(p, 'home-phone', true);
      await click(p, '.home-custom button', 'Customize');
      await until(p, `document.querySelector('.home-edit')`);
      const before = await tiles(p);
      assert.equal(before[1], 'activity');
      await p.eval(`document.querySelector('[data-card="screens"]').scrollIntoView({ block: 'center' })`);
      await wait(200);
      const from = await center(p, '[data-card="screens"] .home-tile__grip');
      const to = await center(p, '[data-card="activity"]');
      await p.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from.x, y: from.y }] });
      for (let i = 1; i <= 8; i++) {
        await p.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y + ((to.y - from.y) * i) / 8 }] });
        await wait(30);
      }
      await p.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await until(p, `!document.querySelector('.home-tile--ghost')`);
      assert.deepEqual((await tiles(p)).slice(0, 3), ['quick', 'screens', 'activity']);
      await shot(p, 'home-phone-customize', true);
      await click(p, '.home-edit__actions button', 'Reset');
      assert.deepEqual(await tiles(p), ['quick', 'screens', 'weather', 'events', 'health', 'activity', 'alerts']);
      await click(p, '.home-edit__actions button', 'Done');
      await until(p, `!document.querySelector('.home-edit')`);
      assert.equal(store.getConfig().admin, undefined, 'the default layout is not stored');
      assert.deepEqual(await layout(p), [['quick'], [['screens', 'events', 'activity'], ['weather', 'health', 'alerts']]]);
    } finally {
      await p.close();
    }
  });
});
