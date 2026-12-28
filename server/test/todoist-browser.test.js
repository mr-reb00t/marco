// Todoist (#56) in headless Chrome, on the real app behind the Vite dev server with a fake Todoist: the To-do page's
// card (the how-to, linking with a token, the projects to pick), the to-do lists on the status page, and a screen that
// shows the tasks with their time and star and ticks one by touch. No call leaves this machine. Skipped without
// Chrome. MARCO_SHOTS=<dir> keeps screenshots.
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
import { _resetTodo, refreshTodo } from '../microsoftTodo.js';
import { localDate, addDays } from '../core/lib/tz.js';
import { TODOIST_API } from '../core/todoist.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const TOKEN = '0123456789abcdef0123456789abcdef01234567';
const SHOTS = process.env.MARCO_SHOTS || '';

async function until(p, expr, ms = 15000) {
  const end = Date.now() + ms * PATIENCE;
  for (;;) {
    const v = await p.eval(expr).catch((e) => {
      if (/navigated|closed|context|destroyed/i.test(String(e?.message))) return null;
      throw e;
    });
    if (v) return v;
    if (Date.now() > end) {
      const seen = await p.eval(`location.href + ' | ' + document.body.innerText.slice(0, 1500).replace(/\\s+/g, ' ')`).catch(() => '');
      if (SHOTS) await shot(p, `fail-${Date.now()}`);
      throw new Error(`timed out waiting for ${expr} (page: ${seen})`);
    }
    await wait(100);
  }
}

const shot = async (p, name) => {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.writeFileSync(path.join(SHOTS, `${name}.png`), await p.screenshot());
};

const chrome = findChrome();
describe('Todoist in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, base, web, browser;
  const calls = [];
  let tasksStatus = 200;
  // a recurring task, on the list only for its own test: closing it moves it a week on, as Todoist does
  let bins = null;
  const tomorrow = addDays(localDate(new Date(), 'Europe/Madrid'), 1);
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-todoist-ui-'));
    globalThis.fetch = async (url, opts = {}) => {
      const s = String(url);
      if (/^https?:\/\/127\.0\.0\.1[:/]/.test(s)) return realFetch(url, opts);
      if (!s.startsWith(TODOIST_API)) throw new Error('offline test');
      const u = new URL(s);
      calls.push(`${opts.method || 'GET'} ${u.pathname}`);
      if (opts.headers?.authorization !== `Bearer ${TOKEN}`) return Response.json({ error: 'Unauthorized' }, { status: 401 });
      if (u.pathname.endsWith('/user')) return Response.json({ id: '7', full_name: 'Ana García', email: 'ana@todo.example' });
      if (u.pathname.endsWith('/projects')) {
        return Response.json({ results: [{ id: 'pInbox', name: 'Inbox', inbox_project: true }, { id: 'pShop', name: 'Shopping', is_shared: true }, { id: 'pWork', name: 'Work' }], next_cursor: null });
      }
      if (u.pathname.endsWith('/tasks')) {
        if (tasksStatus !== 200) return new Response('', { status: tasksStatus });
        const shop = [
          { id: 'tMilk', content: 'Milk', priority: 1 },
          { id: 'tBread', content: 'Bread <b>fresh</b>', priority: 4, due: { date: `${tomorrow}T18:30:00` } },
        ];
        if (bins) shop.push({ id: 'tBins', content: 'Bins', priority: 1, due: { date: bins, is_recurring: true } });
        return Response.json({ results: u.searchParams.get('project_id') === 'pShop' ? shop : [], next_cursor: null });
      }
      if (bins && u.pathname.endsWith('/tasks/tBins/close')) bins = addDays(bins, 7);
      if (/\/tasks\/[^/]+\/(close|reopen)$/.test(u.pathname)) return new Response(null, { status: 204 });
      return Response.json({}, { status: 404 });
    };
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'open';
    c.datetime.timezone = 'Europe/Madrid';
    c.screens[0].todo.enabled = true;
    c.screens[0].family = { ...c.screens[0].family, touch: true };
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    _resetTodo();
    setServerVersion('test');
    await ensurePassword();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    web = await startWeb({ api: base });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    _resetTodo();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    globalThis.fetch = realFetch;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  async function admin(hash) {
    const p = await browser.page(`${web.url}/admin/`, { width: 1280, height: 1000 });
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'en');
      await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
      location.hash = ${JSON.stringify(hash)};
      location.reload();
    })()`).catch(() => {});
    await wait(300);
    await until(p, `document.querySelector('.sidebar')`);
    return p;
  }

  test('the To-do page: the how-to, a token linked after Todoist accepts it, projects to pick', async () => {
    const p = await admin('#/todo');
    try {
      const card = '#todo-todoist';
      await until(p, `document.querySelector('${card} form input')`);
      const howto = await p.eval(`({ text: document.querySelector('${card} .todoist-steps').textContent, href: document.querySelector('${card} .todoist-steps a').href })`);
      assert.match(howto.text, /Settings > Integrations > Developer/);
      assert.match(howto.text, /Copy API token/);
      assert.equal(howto.href, 'https://app.todoist.com/app/settings/integrations/developer');
      await shot(p, 'admin-todoist-howto');
      // a token Todoist refuses: an error, nothing stored
      const type = (v) => p.eval(`(() => {
        const i = document.querySelector('${card} form input');
        i.value = ${JSON.stringify(v)};
        i.dispatchEvent(new Event('input', { bubbles: true }));
      })()`);
      await type('f'.repeat(40));
      await p.eval(`document.querySelector('${card} button[type="submit"]').click()`);
      await until(p, `[...document.querySelectorAll('.toast')].some((t) => /does not accept this token/.test(t.textContent))`);
      assert.equal(store.getSecrets().todoist, undefined);
      await type(TOKEN);
      await p.eval(`document.querySelector('${card} button[type="submit"]').click()`);
      await until(p, `document.querySelector('${card} .gaccount__who')?.textContent.includes('Ana García')`);
      await until(p, `document.querySelectorAll('${card} .gcal').length === 3`);
      const names = await p.eval(`[...document.querySelectorAll('${card} .gcal')].map((l) => l.textContent.trim())`);
      assert.deepEqual(names, ['Inbox', 'ShoppingShared', 'Work']);
      assert.ok(!(await p.eval('document.body.innerHTML')).includes(TOKEN), 'the token never comes back');
      // pick Shopping (into the draft, saved with the save bar)
      await p.eval(`[...document.querySelectorAll('${card} .gcal')].find((l) => l.textContent.includes('Shopping')).querySelector('input').click()`);
      await until(p, `document.querySelector('${card} .gcal.is-on')`);
      await shot(p, 'admin-todoist-linked');
      assert.equal(store.getSecrets().todoist.token, TOKEN);
    } finally {
      await p.close();
    }
  });

  test('a screen: the Todoist tasks with time and star, escaped; a tap closes the task at Todoist', async () => {
    const r = store.updateConfig((c) => {
      c.todo.lists = [{ id: 'tl_shop', type: 'todoist', todoistProjectId: 'pShop', name: 'Shopping', enabled: true }];
    });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    _resetTodo();
    await refreshTodo();
    const p = await browser.page(`${web.url}/?screen=living-room&lite=1`, { width: 1920, height: 1080 });
    try {
      await until(p, `document.querySelectorAll('#todo li').length === 2`);
      const rows = await p.eval(`[...document.querySelectorAll('#todo li')].map((li) => ({ text: li.querySelector('span').textContent, due: li.querySelector('.td-due')?.textContent ?? '', star: !!li.querySelector('.td-star'), tap: li.hasAttribute('data-task') }))`);
      assert.deepEqual(rows, [
        { text: 'Bread <b>fresh</b>', due: 'Tomorrow 18:30', star: true, tap: true },
        { text: 'Milk', due: '', star: false, tap: true },
      ]);
      if (SHOTS) await wait(5000);
      await shot(p, 'display-todoist');
      const pt = await p.eval(`(() => { const b = [...document.querySelectorAll('#todo li')].find((li) => li.textContent.includes('Milk')).getBoundingClientRect(); return { x: b.left + 40, y: b.top + b.height / 2 }; })()`);
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      const end = Date.now() + 5000;
      while (!calls.includes('POST /api/v1/tasks/tMilk/close') && Date.now() < end) await wait(100);
      assert.ok(calls.includes('POST /api/v1/tasks/tMilk/close'), calls.join(', '));
      await until(p, `[...document.querySelectorAll('#todo li.done')].some((li) => li.textContent.includes('Milk'))`);
    } finally {
      await p.close();
    }
  });

  test('the status page: the to-do lists with their last error', async () => {
    tasksStatus = 429;
    _resetTodo();
    await refreshTodo();
    const p = await admin('#/status');
    try {
      await until(p, `[...document.querySelectorAll('.card')].some((c) => c.textContent.includes('To-do lists') && c.textContent.includes('Shopping'))`);
      await until(p, `document.querySelector('.card thead')`);
      const row = await p.eval(`[...document.querySelectorAll('.card')].find((c) => c.textContent.includes('To-do lists')).querySelector('tbody tr').textContent`);
      assert.match(row, /Shopping/);
      assert.match(row, /Todoist/);
      assert.match(row, /Too many requests/);
      await shot(p, 'admin-status-todo');
    } finally {
      tasksStatus = 200;
      await p.close();
    }
  });

  test('a recurring task tapped on the screen moves to its next date, not struck through', async () => {
    bins = tomorrow;
    _resetTodo();
    await refreshTodo();
    const p = await browser.page(`${web.url}/?screen=living-room&lite=1`, { width: 1920, height: 1080 });
    try {
      await until(p, `[...document.querySelectorAll('#todo li')].some((li) => li.textContent.includes('Bins'))`);
      const row = `[...document.querySelectorAll('#todo li')].find((li) => li.textContent.includes('Bins'))`;
      assert.match(await p.eval(`${row}.querySelector('.td-due')?.textContent ?? ''`), /Tomorrow/);
      const pt = await p.eval(`(() => { const b = ${row}.getBoundingClientRect(); return { x: b.left + 40, y: b.top + b.height / 2 }; })()`);
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pt.x, y: pt.y, button: 'left', clickCount: 1 });
      await until(p, `!/Tomorrow/.test(${row}?.querySelector('.td-due')?.textContent ?? 'Tomorrow')`);
      assert.ok(calls.includes('POST /api/v1/tasks/tBins/close'));
      // a moment later it is still there, on its new date, not done
      await wait(600);
      assert.equal(await p.eval(`${row}.classList.contains('done')`), false);
      await shot(p, 'display-todoist-recurring');
    } finally {
      bins = null;
      await p.close();
    }
  });

  test('the To-do page: a picked project the account no longer lists can be unticked; the touch setting is here', async () => {
    const r = store.updateConfig((c) => {
      c.todo.lists = [
        { id: 'tl_shop', type: 'todoist', todoistProjectId: 'pShop', name: 'Shopping', enabled: true },
        { id: 'tl_gone', type: 'todoist', todoistProjectId: 'pGone', name: 'Old trip', enabled: true },
      ];
    });
    assert.equal(r.ok, true, JSON.stringify(r.errors));
    const p = await admin('#/todo');
    try {
      const card = '#todo-todoist';
      await until(p, `document.querySelectorAll('${card} .gcal').length === 4`);
      const gone = `[...document.querySelectorAll('${card} .gcal')].find((l) => l.textContent.includes('Old trip'))`;
      assert.match(await p.eval(`${gone}.textContent`), /No longer in this account/);
      assert.match(await p.eval(`document.querySelector('${card}').textContent`), /Allow ticking by touching this screen/);
      await shot(p, 'admin-todoist-missing');
      await p.eval(`${gone}.querySelector('input').click()`);
      await until(p, `document.querySelectorAll('${card} .gcal').length === 3`);
      assert.deepEqual(await p.eval(`[...document.querySelectorAll('${card} .gcal.is-on')].map((l) => l.textContent.trim())`), ['ShoppingShared']);
    } finally {
      await p.close();
    }
  });
});
