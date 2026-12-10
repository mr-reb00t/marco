// Todoist on the to-do list (#56): the mapping (server/core/todoist.js), the token routes, the project picker, the
// tasks in the display config, the tap on a touch screen and the status. Todoist is faked: no real call goes out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { hashPassword, ensurePassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetActivityThrottle, listActivity } from '../activity.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetFamily } from '../family.js';
import { _resetTodo, refreshTodo, todoStatus } from '../microsoftTodo.js';
import { validateConfig } from '../core/validate.js';
import { todoShown } from '../core/todoCore.js';
import { exportSecrets, sanitizeImportedSecrets } from '../core/backupsCore.js';
import {
  TODOIST_API, projectItem, projectsUrl, taskDoneUrl, tasksUrl, todoistDue, todoistTaskItem, todoistTaskItems, todoistTokenStatus,
} from '../core/todoist.js';

const realFetch = globalThis.fetch;
const TOKEN = '0123456789abcdef0123456789abcdef01234567';
const OTHER = 'fedcba9876543210fedcba9876543210fedcba98';

// ---------------------------------------------------------------- pure mapping

test('mapping: due day and time, priority 4 is important, open tasks only, soonest first', () => {
  assert.deepEqual(todoistDue({ date: '2026-12-08' }, 'Europe/Madrid'), { day: '2026-12-08' });
  // floating: the same clock time everywhere
  assert.deepEqual(todoistDue({ date: '2026-12-08T14:30:00' }, 'America/New_York'), { day: '2026-12-08', time: '14:30' });
  // fixed (UTC): shown in the household's zone
  assert.deepEqual(todoistDue({ date: '2026-12-08T23:30:00Z', timezone: 'Europe/Madrid' }, 'Europe/Madrid'), { day: '2026-12-09', time: '00:30' });
  assert.deepEqual(todoistDue({ date: '2026-12-08', datetime: '2026-12-08T09:00:00Z' }, 'UTC'), { day: '2026-12-08', time: '09:00' });
  assert.equal(todoistDue({ date: 'tomorrow' }, 'UTC'), null);
  assert.equal(todoistDue(null, 'UTC'), null);

  assert.deepEqual(todoistTaskItem({ id: '6X7', content: ' Pay\n rent ', priority: 4, due: { date: '2026-12-08T09:00:00' } }, 'UTC'), {
    taskId: '6X7', text: 'Pay rent', due: '2026-12-08', dueTime: '09:00', important: true,
  });
  assert.deepEqual(todoistTaskItem({ id: 'a1', content: 'Milk', priority: 3 }, 'UTC'), { taskId: 'a1', text: 'Milk' });
  assert.equal(todoistTaskItem({ id: 'a2', content: 'Done', checked: true }, 'UTC'), null);
  assert.equal(todoistTaskItem({ id: 'a3', content: 'Gone', is_deleted: true }, 'UTC'), null);
  assert.equal(todoistTaskItem({ id: 'a4', content: '   ' }, 'UTC'), null);
  assert.equal(todoistTaskItem({ id: '../x', content: 'Odd id' }, 'UTC'), null);

  const items = todoistTaskItems([
    { id: 'u', content: 'Undated' },
    { id: 'l', content: 'Later', due: { date: '2026-12-10' } },
    { id: 't2', content: 'Today 18h', due: { date: '2026-12-08T18:00:00' } },
    { id: 't1', content: 'Today 9h', due: { date: '2026-12-08T09:00:00' } },
    { id: 'td', content: 'Today', due: { date: '2026-12-08' } },
    { id: 'u', content: 'Undated again' },
  ], 'UTC');
  assert.deepEqual(items.map((x) => x.taskId), ['t1', 't2', 'td', 'l', 'u']);
  assert.equal(todoistTaskItems(Array.from({ length: 150 }, (_, i) => ({ id: `t${i}`, content: `T${i}` })), 'UTC').length, 100);

  assert.deepEqual(projectItem({ id: 'p1', name: 'Inbox', inbox_project: true }), { id: 'p1', name: 'Inbox', inbox: true });
  assert.deepEqual(projectItem({ id: 'p2', name: 'Family', is_shared: true }), { id: 'p2', name: 'Family', shared: true });
  assert.equal(projectItem({ id: 'p3', name: 'Old', is_archived: true }), null);
  assert.equal(projectItem({ name: 'No id' }), null);

  const u = new URL(tasksUrl('p&1', 'abc.def'));
  assert.equal(`${u.origin}${u.pathname}`, `${TODOIST_API}/tasks`);
  assert.equal(u.searchParams.get('project_id'), 'p&1');
  assert.equal(u.searchParams.get('limit'), '200');
  assert.equal(u.searchParams.get('cursor'), 'abc.def');
  assert.equal(new URL(projectsUrl()).searchParams.has('cursor'), false);
  assert.equal(taskDoneUrl('a/b', true), `${TODOIST_API}/tasks/a%2Fb/close`);
  assert.equal(taskDoneUrl('ab', false), `${TODOIST_API}/tasks/ab/reopen`);
  assert.deepEqual(todoistTokenStatus({ token: TOKEN, name: 'Ana', email: 'ana@x.example' }), { set: true, name: 'Ana', email: 'ana@x.example' });
  assert.deepEqual(todoistTokenStatus(undefined), { set: false, name: '', email: '' });
});

test('config: Todoist projects in todo.lists are validated; backups carry the token only when asked', () => {
  const c = defaultConfig();
  c.todo.lists = [{ type: 'todoist', todoistProjectId: '6Jf8VQXxpwv56VQ7', name: 'Shopping', googleAccount: 'x@y.example' }];
  const r = validateConfig(c);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual({ ...r.value.todo.lists[0], id: 'x' }, { id: 'x', type: 'todoist', todoistProjectId: '6Jf8VQXxpwv56VQ7', name: 'Shopping', enabled: true });
  for (const bad of ['', '..', 'a/b', 'x'.repeat(101)]) {
    c.todo.lists = [{ type: 'todoist', todoistProjectId: bad }];
    assert.ok(validateConfig(c).errors.some((e) => e.path === 'todo.lists[0].todoistProjectId'), bad);
  }
  assert.deepEqual(exportSecrets({ todoist: { token: TOKEN, id: '9', name: 'Ana', email: 'a@x.example' } }).todoist, { token: TOKEN, id: '9', name: 'Ana', email: 'a@x.example' });
  assert.equal(exportSecrets({}).todoist, undefined);
  assert.deepEqual(sanitizeImportedSecrets({ todoist: { token: TOKEN, id: 9, name: 'Ana' } }).todoist, { token: TOKEN, id: '', name: 'Ana', email: '' });
  assert.equal(sanitizeImportedSecrets({ todoist: { token: 'bad token!' } }).todoist, undefined);
});

// ---------------------------------------------------------------- the server

/** A fake Todoist API v1. */
function fakeTodoist() {
  const fake = {
    calls: [],
    closeStatus: 204,
    tasksStatus: 200,
    userStatus: 200,
    // projects the token may not see (a shared project the account was taken out of): 403
    forbidden: new Set(),
    users: { [TOKEN]: { id: '101', full_name: 'Ana García', email: 'ana@todo.example' }, [OTHER]: { id: '202', full_name: 'Luis', email: 'luis@todo.example' } },
    projects: [
      { id: 'pInbox', name: 'Inbox', inbox_project: true },
      { id: 'pShop', name: 'Shopping', is_shared: true },
      { id: 'pOld', name: 'Old', is_archived: true },
    ],
    tasks: {
      pShop: [
        { id: 'tMilk', content: 'Milk', priority: 1, project_id: 'pShop' },
        { id: 'tBread', content: 'Bread', priority: 4, project_id: 'pShop', due: { date: '2026-11-21T18:30:00', is_recurring: false } },
      ],
      pInbox: [{ id: 'tCall', content: 'Call the plumber', priority: 2, project_id: 'pInbox', due: { date: '2026-11-22' } }],
    },
  };
  fake.fetch = async (url, init = {}) => {
    const s = String(url);
    if (/^https?:\/\/127\.0\.0\.1[:/]/.test(s)) return realFetch(url, init);
    if (!s.startsWith(TODOIST_API)) throw new Error(`unexpected fetch ${s}`);
    const u = new URL(s);
    const auth = String(init.headers?.authorization ?? '');
    const token = auth.replace(/^Bearer /, '');
    fake.calls.push({ u, method: init.method || 'GET', token });
    if (!fake.users[token]) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    const p = u.pathname.replace('/api/v1', '');
    if (p === '/user') return fake.userStatus === 200 ? Response.json(fake.users[token]) : Response.json({ error: 'Forbidden' }, { status: fake.userStatus });
    if (p === '/projects') {
      // two pages
      if (!u.searchParams.get('cursor')) return Response.json({ results: fake.projects.slice(0, 1), next_cursor: 'pg.2' });
      return Response.json({ results: fake.projects.slice(1), next_cursor: null });
    }
    if (p === '/tasks') {
      if (fake.forbidden.has(u.searchParams.get('project_id'))) return Response.json({ error: 'Forbidden' }, { status: 403 });
      if (fake.tasksStatus !== 200) return new Response('slow down', { status: fake.tasksStatus, headers: { 'retry-after': '600' } });
      return Response.json({ results: fake.tasks[u.searchParams.get('project_id')] ?? [], next_cursor: null });
    }
    const m = /^\/tasks\/([^/]+)\/(close|reopen)$/.exec(p);
    if (m && init.method === 'POST') {
      if (fake.closeStatus !== 204) return Response.json({ error: 'no' }, { status: fake.closeStatus });
      // like Todoist: a recurring task closed stays open, on its next date
      const task = Object.values(fake.tasks).flat().find((t) => t.id === m[1]);
      if (m[2] === 'close' && task?.due?.is_recurring) task.due = { ...task.due, date: task.due.next };
      return new Response(null, { status: 204 });
    }
    return Response.json({ error: 'not found' }, { status: 404 });
  };
  return fake;
}

async function withServer(fn, { mut = () => {}, token = TOKEN } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-todoist-'));
  const fake = fakeTodoist();
  globalThis.fetch = fake.fetch;
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'open';
  c.datetime.timezone = 'Europe/Madrid';
  c.todo.items = [{ id: 't_typed', text: 'Typed here', done: false }];
  c.todo.lists = [
    { id: 'tl_shop', type: 'todoist', todoistProjectId: 'pShop', name: 'Shopping', enabled: true },
    { id: 'tl_inbox', type: 'todoist', todoistProjectId: 'pInbox', name: 'Inbox', enabled: true },
  ];
  c.screens[0].todo.enabled = true;
  mut(c);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({
    passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false,
    ...(token ? { todoist: { token, id: '101', name: 'Ana García', email: 'ana@todo.example' } } : {}),
  }));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>display</title>');
  store.initStore(dir);
  _resetDisplays();
  _resetActivityThrottle();
  _resetPrivacy();
  _resetFamily();
  _resetTodo();
  setServerVersion('0.5.3');
  await ensurePassword();
  const app = createApp({ version: '0.5.3', dist });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, cookie = '', type = 'application/json' } = {}) => {
    const r = await realFetch(base + url, {
      method,
      redirect: 'manual',
      headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': type } : {}) },
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text, setCookie: r.headers.getSetCookie?.() || [] };
  };
  const login = async () => {
    const r = await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } });
    assert.equal(r.status, 200);
    return r.setCookie.map((x) => x.split(';')[0]).join('; ');
  };
  try {
    await fn({ call, login, fake, dir });
  } finally {
    _resetTodo();
    _resetFamily();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}

const setConfig = (fn) => {
  const r = store.updateConfig(fn);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
};

test('admin token: tried at Todoist before it is stored, write-only, needs a session and JSON', async () => {
  await withServer(async ({ call, login, fake, dir }) => {
    assert.equal((await call('GET', '/api/admin/todoist')).status, 401);
    assert.equal((await call('PUT', '/api/admin/todoist/token', { body: { token: TOKEN } })).status, 401);
    const cookie = await login();
    assert.deepEqual((await call('GET', '/api/admin/todoist', { cookie })).json, { set: false, name: '', email: '' });
    // not JSON: refused by the CSRF guard
    assert.equal((await call('PUT', '/api/admin/todoist/token', { cookie, body: `token=${TOKEN}`, type: 'application/x-www-form-urlencoded' })).status, 415);
    // malformed and refused tokens are not stored
    assert.equal((await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: 'not a token' } })).json.error, 'invalid_token');
    const refused = await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: 'a'.repeat(40) } });
    assert.equal(refused.status, 400);
    assert.equal(refused.json.error, 'invalid_token');
    assert.equal(store.getSecrets().todoist, undefined);
    const ok = await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: ` ${TOKEN} ` } });
    assert.equal(ok.status, 200, ok.text);
    assert.deepEqual(ok.json, { set: true, name: 'Ana García', email: 'ana@todo.example', replaced: false, accountChanged: false });
    assert.ok(!ok.text.includes(TOKEN));
    assert.ok(fake.calls.some((x) => x.u.pathname === '/api/v1/user' && x.token === TOKEN));
    assert.equal(store.getSecrets().todoist.token, TOKEN);
    assert.ok(fs.readFileSync(path.join(dir, 'secrets.json'), 'utf8').includes(TOKEN));
    assert.ok(!fs.readFileSync(path.join(dir, 'config.json'), 'utf8').includes(TOKEN), 'never in the config');
    assert.ok(!(await call('GET', '/api/admin/config', { cookie })).text.includes(TOKEN));
    assert.ok(!(await call('GET', '/api/admin/todoist', { cookie })).text.includes(TOKEN));
    const replaced = await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: OTHER } });
    assert.equal(replaced.json.replaced, true);
    assert.equal(replaced.json.accountChanged, true, 'another account: the admin drops its old projects');
    assert.equal(replaced.json.name, 'Luis');
    // the same account again (a token reset in Todoist): its projects stay
    assert.equal((await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: OTHER } })).json.accountChanged, false);
    // a token Todoist does not let read the account is refused too
    fake.userStatus = 403;
    assert.equal((await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: TOKEN } })).json.error, 'invalid_token');
    fake.userStatus = 200;
    const entries = listActivity({}).items.filter((e) => e.type.startsWith('todoist.'));
    assert.ok(entries.length >= 2);
    assert.ok(!JSON.stringify(entries).includes(TOKEN) && !JSON.stringify(entries).includes(OTHER));
    const removed = await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: '' } });
    assert.deepEqual(removed.json, { set: false, name: '', email: '', replaced: false, accountChanged: false });
    assert.equal(store.getSecrets().todoist, undefined);
    assert.equal((await call('GET', '/api/admin/todoist/projects', { cookie })).json.error, 'todoist_not_linked');
  }, { token: '' });
});

test('admin projects: every page, archived ones left out; a token Todoist no longer accepts asks for a new one', async () => {
  await withServer(async ({ call, login, fake }) => {
    const cookie = await login();
    const r = await call('GET', '/api/admin/todoist/projects', { cookie });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, [{ id: 'pInbox', name: 'Inbox', inbox: true }, { id: 'pShop', name: 'Shopping', shared: true }]);
    assert.equal(fake.calls.filter((x) => x.u.pathname.endsWith('/projects')).length, 2);
    delete fake.users[TOKEN];
    const gone = await call('GET', '/api/admin/todoist/projects', { cookie });
    assert.equal(gone.status, 409);
    assert.equal(gone.json.error, 'todoist_reconnect');
  });
});

test('display config: open Todoist tasks with day, time and star, opaque ids, nothing of Todoist', async () => {
  await withServer(async ({ call, fake }) => {
    await refreshTodo();
    assert.ok(fake.calls.every((x) => x.token === TOKEN));
    const r = await call('GET', '/api/display/config?screen=living-room');
    assert.equal(r.status, 200);
    const items = r.json.todo.items;
    assert.deepEqual(items.map((i) => i.text), ['Typed here', 'Bread', 'Milk', 'Call the plumber']);
    const bread = items.find((i) => i.text === 'Bread');
    assert.equal(bread.due, '2026-11-21');
    assert.equal(bread.dueTime, '18:30');
    assert.equal(bread.important, true);
    assert.equal(bread.list, 'tl_shop');
    assert.equal(bread.tick, true);
    assert.equal(items.find((i) => i.text === 'Milk').important, undefined);
    assert.ok(items.slice(1).every((i) => /^td_[A-Za-z0-9_-]{22}$/.test(i.id)));
    for (const secret of ['tMilk', 'tBread', 'pShop', 'pInbox', TOKEN, 'ana@todo.example', 'todoistProjectId']) assert.ok(!r.text.includes(secret), secret);
    // the important filter of a surface keeps priority 1 only
    assert.deepEqual(todoShown(items, { listIds: null, filter: 'important' }, '2026-12-08').map((i) => i.text), ['Bread']);
    assert.deepEqual(todoStatus().map((s) => [s.id, s.count, s.error]), [['tl_shop', 2, ''], ['tl_inbox', 1, '']]);
  });
});

test('tap on a Todoist task: closed and reopened at Todoist, logged; failures say Todoist', async () => {
  await withServer(async ({ call, fake }) => {
    await refreshTodo();
    const cfgOf = async () => (await call('GET', '/api/display/config?screen=living-room')).json;
    const milk = (await cfgOf()).todo.items.find((i) => i.text === 'Milk');
    assert.equal((await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: milk.id, done: true } })).json.code, 'touch_off');
    setConfig((c) => { c.screens[0].family = { ...c.screens[0].family, touch: true }; });
    const ok = await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: milk.id, done: true } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(fake.calls.at(-1).method, 'POST');
    assert.equal(fake.calls.at(-1).u.pathname, '/api/v1/tasks/tMilk/close');
    assert.equal((await cfgOf()).todo.items.find((i) => i.id === milk.id).done, true);
    const entry = listActivity({ type: 'todo.task' }).items[0];
    assert.deepEqual(entry.data, { task: 'Milk', list: 'Shopping', done: true, screen: 'living-room' });
    assert.equal((await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: milk.id, done: false } })).status, 200);
    assert.equal(fake.calls.at(-1).u.pathname, '/api/v1/tasks/tMilk/reopen');
    assert.equal((await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: 'td_unknown', done: true } })).status, 404);

    fake.closeStatus = 500;
    const bread = (await cfgOf()).todo.items.find((i) => i.text === 'Bread');
    const failed = await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: bread.id, done: true } });
    assert.equal(failed.status, 502);
    assert.equal(failed.json.code, 'todoist_unavailable');
    assert.equal((await cfgOf()).todo.items.find((i) => i.id === bread.id).done, false);
    delete fake.users[TOKEN];
    const gone = await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: bread.id, done: true } });
    assert.equal(gone.status, 409);
    assert.equal(gone.json.code, 'todoist_reconnect');
  });
});

test('refresh: a rate limit waits what Todoist asks and shows in the admin status', async () => {
  await withServer(async ({ call, login, fake }) => {
    await refreshTodo();
    const reads = () => fake.calls.filter((x) => x.u.pathname.endsWith('/tasks')).length;
    const before = reads();
    // a second refresh right away reads nothing (each list at most every 5 minutes)
    await refreshTodo();
    assert.equal(reads(), before);
    // force the next read: the cache is due again
    _resetTodo();
    fake.tasksStatus = 429;
    await refreshTodo();
    const cookie = await login();
    const st = (await call('GET', '/api/admin/status', { cookie })).json;
    assert.deepEqual(st.todo.map((s) => [s.id, s.error]), [['tl_shop', 'rate_limited'], ['tl_inbox', 'rate_limited']]);
    assert.ok(!JSON.stringify(st).includes(TOKEN));
    const n = reads();
    fake.tasksStatus = 200;
    await refreshTodo();
    assert.equal(reads(), n, 'not asked again before Retry-After');
    // no token: nothing is read, nothing shown
    store.updateSecrets((s) => { delete s.todoist; });
    assert.deepEqual(todoStatus(), []);
  });
});

test('tap on a recurring Todoist task: it moves to its next date at once, never struck through, nothing to undo', async () => {
  await withServer(async ({ call, fake }) => {
    fake.tasks.pShop.push({ id: 'tBins', content: 'Bins', project_id: 'pShop', due: { date: '2026-12-08', is_recurring: true, next: '2026-12-15' } });
    await refreshTodo();
    setConfig((c) => { c.screens[0].family = { ...c.screens[0].family, touch: true }; });
    const cfgOf = async () => (await call('GET', '/api/display/config?screen=living-room'));
    const first = await cfgOf();
    assert.ok(!first.text.includes('recurring'), 'stays on the server');
    const bins = first.json.todo.items.find((i) => i.text === 'Bins');
    assert.equal(bins.due, '2026-12-08');
    const r = await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: bins.id, done: true } });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json, { ok: true, moved: true });
    assert.ok(fake.calls.some((x) => x.u.pathname === '/api/v1/tasks/tBins/close'));
    // its list was read again: the same task on its next date, not done
    const after = (await cfgOf()).json.todo.items.find((i) => i.id === bins.id);
    assert.equal(after.due, '2026-12-15');
    assert.equal(after.done, false);
    assert.equal(listActivity({ type: 'todo.task' }).items[0].data.task, 'Bins');
    // a second tap does not reopen it at Todoist
    const n = fake.calls.length;
    const undo = await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: bins.id, done: false } });
    assert.deepEqual(undo.json, { ok: true, moved: true });
    assert.equal(fake.calls.length, n);
    // a task that does not repeat is still struck through and can be put back
    const milk = (await cfgOf()).json.todo.items.find((i) => i.text === 'Milk');
    assert.deepEqual((await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: milk.id, done: true } })).json, { ok: true });
  });
});

test('a new token reads the failed lists again at once; a project the token may not see is "no longer exists"', async () => {
  await withServer(async ({ call, login, fake }) => {
    fake.tasksStatus = 429;
    await refreshTodo();
    assert.deepEqual(todoStatus().map((s) => s.error), ['rate_limited', 'rate_limited']);
    fake.tasksStatus = 200;
    fake.forbidden.add('pInbox');
    const cookie = await login();
    // the same account with a new token (same cache keys): not left waiting for Retry-After
    fake.users[OTHER] = fake.users[TOKEN];
    assert.equal((await call('PUT', '/api/admin/todoist/token', { cookie, body: { token: OTHER } })).json.accountChanged, false);
    await refreshTodo();
    assert.deepEqual(todoStatus().map((s) => [s.id, s.count, s.error]), [['tl_shop', 2, ''], ['tl_inbox', 0, 'not_found']]);
    // a 403 on a task is not "link the account again"
    const milk = (await call('GET', '/api/display/config?screen=living-room')).json.todo.items.find((i) => i.text === 'Milk');
    setConfig((c) => { c.screens[0].family = { ...c.screens[0].family, touch: true }; });
    fake.closeStatus = 403;
    const tap = await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: milk.id, done: true } });
    assert.equal(tap.json.code, 'todoist_unavailable');
  });
});

test('subtasks (#60): under their parent with its opaque id; closing the parent strikes them, reopening one its parents', async () => {
  await withServer(async ({ call, fake }) => {
    fake.tasks.pShop.push(
      { id: 'tSell', content: 'Sell:', project_id: 'pShop', child_order: 3 },
      { id: 'tSeat', content: 'Booster Seat', project_id: 'pShop', parent_id: 'tSell', child_order: 2 },
      { id: 'tBike', content: 'Bike', project_id: 'pShop', parent_id: 'tSell', child_order: 1 },
      { id: 'tBell', content: 'Bell', project_id: 'pShop', parent_id: 'tBike', child_order: 1 },
      { id: 'tLone', content: 'Lone', project_id: 'pShop', parent_id: 'tClosed', child_order: 1 },
    );
    await refreshTodo();
    setConfig((c) => { c.screens[0].family = { ...c.screens[0].family, touch: true }; });
    const cfgOf = async () => (await call('GET', '/api/display/config?screen=living-room'));
    const first = await cfgOf();
    for (const secret of ['tSell', 'tSeat', 'tClosed', 'child_order', 'parentTaskId']) assert.ok(!first.text.includes(secret), secret);
    const items = first.json.todo.items.filter((i) => i.list === 'tl_shop');
    assert.deepEqual(items.map((i) => i.text), ['Bread', 'Milk', 'Sell:', 'Bike', 'Bell', 'Booster Seat', 'Lone']);
    const by = (t) => items.find((i) => i.text === t);
    assert.equal(by('Bike').parent, by('Sell:').id);
    assert.equal(by('Booster Seat').parent, by('Sell:').id);
    assert.equal(by('Bell').parent, by('Bike').id);
    assert.equal(by('Sell:').parent, undefined);
    assert.equal(by('Lone').parent, undefined, 'its parent is not in the list');

    // ticking the parent: Todoist closes the subtasks with it, and so does the cache until the next read
    assert.equal((await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: by('Sell:').id, done: true } })).status, 200);
    let now = (await cfgOf()).json.todo.items;
    assert.deepEqual(now.filter((i) => ['Sell:', 'Bike', 'Bell', 'Booster Seat'].includes(i.text)).map((i) => i.done), [true, true, true, true]);
    assert.equal(now.find((i) => i.text === 'Milk').done, false);
    // reopening a subtask reopens its parents at Todoist: here too
    assert.equal((await call('POST', '/api/display/todo/toggle?screen=living-room', { body: { id: by('Bell').id, done: false } })).status, 200);
    assert.equal(fake.calls.at(-1).u.pathname, '/api/v1/tasks/tBell/reopen');
    now = (await cfgOf()).json.todo.items;
    assert.deepEqual(['Sell:', 'Bike', 'Bell', 'Booster Seat'].map((t) => now.find((i) => i.text === t).done), [false, false, false, true]);
  });
});
