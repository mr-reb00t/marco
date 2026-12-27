// The household's own lists through the real app (server/lists.js, routes/lists.js): two people at once and an admin
// with an old copy never lose an item, who may do what (admin, a person, the family page, a touch screen, a token),
// changes sent twice, waiting for news, the ingredients of the week's meals from a fake Mealie, and the hooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { hashPassword, ensurePassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays } from '../displays.js';
import { _resetFamily } from '../family.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import { _resetMealie, refreshMealie } from '../mealie.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { itemKey } from '../core/listsCore.js';
import { _resetLists, addItems, listBoards, listsRev, setDone } from '../lists.js';
import { _resetListRates } from '../routes/lists.js';
import { createToken, _resetTokenState } from '../tokens.js';
import { listActivity } from '../activity.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { isoWeekKey } from '../core/familyCore.js';
import { entry, fakeMealie, recipeId } from './fakeMealie.js';

const SHOP = 'tb_shop';
const HOME = 'tb_home';
const today = () => localDate(new Date(), store.getConfig().datetime.timezone);

async function withServer(fn, { mut = () => {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-lists-'));
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'open';
  c.screens[0].screen.language = 'es';
  c.screens[0].screen.touch = true;
  c.screens[0].todo = { ...c.screens[0].todo, enabled: true, listIds: [SHOP] };
  c.screens.push(defaultScreenProfile({ id: 's_hall', slug: 'hall', name: 'Hall' }));
  c.family.enabled = true;
  c.todo.boards = [{ id: SHOP, name: 'Compra', kind: 'shopping', emoji: '🛒' }, { id: HOME, name: 'Casa', kind: 'todo', emoji: '' }];
  c.todo.items = [{ id: 't_old', text: 'Llamar al fontanero', done: false }];
  mut(c);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  store.initStore(dir);
  for (const reset of [_resetDisplays, _resetFamily, _resetFamilyAccess, _resetMealie, _resetPrivacy, _resetLists, _resetListRates, _resetTokenState, _resetLoginLimits]) reset();
  await ensurePassword();
  const server = await new Promise((resolve) => { const s = createApp({ version: '0.0.0', dist: path.join(dir, 'dist') }).listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, headers = {}, cookie = '', signal } = {}) => {
    const r = await fetch(base + url, {
      method, signal, headers: { ...headers, ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text, cookies: r.headers.getSetCookie?.() || [] };
  };
  const login = await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } });
  const cookie = login.cookies.map((x) => x.split(';')[0]).join('; ');
  /** A person's phone: a caller with its token. */
  const person = async (perms) => {
    const r = await call('POST', '/api/admin/family-access', { cookie, body: { name: 'Ana', perms } });
    const link = r.json.link.path.slice('/my/'.length).replace(/\?.*$/, '');
    const { token } = (await call('POST', '/api/member/redeem', { body: { link } })).json;
    return { id: r.json.person.id, call: (method, url, body) => call(method, url, { body, headers: { 'x-member-token': token } }) };
  };
  try {
    await fn({ call, cookie, person, admin: (method, url, body) => call(method, url, { body, cookie }) });
  } finally {
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const itemsOf = (list) => store.getConfig().todo.items.filter((i) => (i.board ?? 'local') === list);
const texts = (list) => itemsOf(list).map((i) => i.text);

test('an admin with an old copy of the config, and two phones at once: nothing is lost', async () => {
  await withServer(async ({ admin, person }) => {
    const old = (await admin('GET', '/api/admin/config')).json;
    const ana = await person({ lists: true });
    const add = (who, text) => who.call('POST', '/api/member/lists/ops', { ops: [{ op: 'add', list: SHOP, text }] });
    const rs = await Promise.all(Array.from({ length: 30 }, (_, i) => add(ana, `cosa ${String.fromCharCode(97 + (i % 26))}${i}`)));
    assert.ok(rs.every((r) => r.status === 200), rs.find((r) => r.status !== 200)?.text);
    assert.equal(itemsOf(SHOP).length, 30);
    const id = itemsOf(SHOP)[0].id;
    await ana.call('POST', '/api/member/lists/ops', { ops: [{ op: 'done', item: id, done: true }, { op: 'remove', item: 't_old' }] });
    // the admin saves the config it loaded before all that, with its own (old) lists in it
    old.screens[0].name = 'Salón nuevo';
    const saved = await admin('PUT', '/api/admin/config', { ...old, baseRevision: old.revision });
    assert.equal(saved.status, 200, saved.text);
    assert.equal(store.getConfig().screens[0].name, 'Salón nuevo');
    assert.equal(itemsOf(SHOP).length, 30);
    assert.equal(itemsOf(SHOP)[0].done, true);
    assert.deepEqual(texts('local'), [], 'what a phone took off does not come back');
    assert.deepEqual(saved.json.todo.items, store.getConfig().todo.items, 'the admin gets the lists of now');
    // and it is all on disk
    assert.deepEqual(JSON.parse(fs.readFileSync(store.paths.config, 'utf8')).todo, store.getConfig().todo);
    // the other way round: a change after the save keeps the save
    await add(ana, 'pan');
    assert.equal(store.getConfig().screens[0].name, 'Salón nuevo');
  });
});

test('a batch sent again after a lost answer changes nothing, also after a restart', async () => {
  await withServer(async ({ person }) => {
    const ana = await person({ lists: true });
    const ops = [{ op: 'add', id: 't_0123456789ab', list: SHOP, text: '2 leches' }, { op: 'add', id: 't_ba9876543210', list: SHOP, text: 'leche' }];
    await ana.call('POST', '/api/member/lists/ops', { ops });
    const rev = listsRev();
    const again = await ana.call('POST', '/api/member/lists/ops', { ops });
    assert.deepEqual(again.json.results.map((r) => r.same), [true, true]);
    assert.equal(listsRev(), rev, 'nobody is told');
    _resetLists();
    await ana.call('POST', '/api/member/lists/ops', { ops });
    assert.deepEqual(itemsOf(SHOP), [{ id: 't_0123456789ab', text: 'leches', done: false, board: SHOP, qty: 3 }]);
  });
});

test('waiting for news: the answer comes with the change, a permission taken away ends it', async () => {
  await withServer(async ({ admin, person }) => {
    const ana = await person({ lists: true });
    const first = (await ana.call('GET', '/api/member/lists')).json;
    assert.deepEqual(first.lists.map((l) => [l.id, l.name, l.kind]), [['local', 'Tareas', 'todo'], [SHOP, 'Compra', 'shopping'], [HOME, 'Casa', 'todo']]);
    let got = null;
    const wait = ana.call('GET', `/api/member/lists?rev=${first.rev}`).then((r) => { got = r; });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(got, null, 'nothing new yet');
    await admin('POST', '/api/admin/lists/ops', { ops: [{ op: 'add', list: SHOP, text: 'huevos' }] });
    await wait;
    assert.deepEqual(got.json.lists[1].items.map((i) => [i.text, i.aisle]), [['huevos', 'dairy']]);
    const late = ana.call('GET', `/api/member/lists?rev=${got.json.rev}`);
    await new Promise((r) => setTimeout(r, 50));
    await admin('PATCH', `/api/admin/family-access/${ana.id}`, { perms: { lists: false } });
    addItems(SHOP, ['pan']);
    assert.equal((await late).status, 403);
    assert.equal((await ana.call('POST', '/api/member/lists/ops', { ops: [{ op: 'add', list: SHOP, text: 'x' }] })).json.code, 'not_allowed');
  });
});

test('who may: no session, no permission, the family page only its lists, a deleted person', async () => {
  await withServer(async ({ call, admin, person }) => {
    const add = { ops: [{ op: 'add', list: SHOP, text: 'pan' }] };
    assert.equal((await call('GET', '/api/admin/lists')).status, 401);
    assert.equal((await call('POST', '/api/admin/lists/ops', { body: add })).status, 401);
    assert.equal((await call('GET', '/api/member/lists')).status, 401);
    // adding to-dos (all that this permission did when it was given) neither shows a list nor changes what is on one
    const leo = await person({ message: true, todo: true });
    const all = [['GET', '/api/member/lists'], ['GET', '/api/member/lists/meals'], ['POST', '/api/member/lists/meals/items', { list: SHOP, meals: [] }], ['POST', '/api/member/lists/meals/add', {}],
      ...[{ op: 'add', list: SHOP, text: 'x' }, { op: 'done', item: 't_old', done: true }, { op: 'edit', item: 't_old', text: 'x' }, { op: 'remove', item: 't_old' }, { op: 'clear', list: 'local' }].map((op) => ['POST', '/api/member/lists/ops', { ops: [op] }])];
    for (const [m, u, b] of all) assert.deepEqual([(await leo.call(m, u, b)).status, u], [403, u]);
    assert.equal((await leo.call('GET', '/api/member/state')).json.can.lists, false);
    const added = await leo.call('POST', '/api/member/todo', { text: 'Regar' });
    assert.deepEqual(Object.keys(added.json).sort(), ['id', 'ok']);
    assert.deepEqual(texts('local'), ['Llamar al fontanero', 'Regar']);
    // a person never changes the lists themselves
    const ana = await person({ lists: true });
    assert.equal((await ana.call('GET', '/api/member/lists')).status, 200);
    assert.equal((await ana.call('POST', '/api/member/lists/boards', { name: 'x', kind: 'todo' })).status, 404);

    const key = (await admin('POST', '/api/admin/family/link', {})).json.link.path.slice('/f/'.length);
    const fam = (method, url, body) => call(method, url, { body, headers: { 'x-family-key': key } });
    assert.equal((await fam('GET', '/api/family/state')).json.lists, undefined);
    assert.equal((await fam('GET', '/api/family/lists')).status, 403, 'no list on the family page until the owner says so');
    await admin('PATCH', `/api/admin/lists/boards/${SHOP}`, { family: true });
    assert.equal((await fam('GET', '/api/family/state')).json.lists, true);
    assert.deepEqual((await fam('GET', '/api/family/lists')).json.lists.map((l) => l.id), [SHOP]);
    const r = await fam('POST', '/api/family/lists/ops', { ops: [...add.ops, { op: 'done', item: 't_old', done: true }, { op: 'add', list: HOME, text: 'x' }] });
    assert.deepEqual(r.json.results.map((x) => x.error ?? 'ok'), ['ok', 'not_found', 'unknown_list']);
    assert.equal(r.json.state.config, undefined);
    assert.equal((await fam('POST', '/api/family/lists/meals/items', { list: HOME, meals: [] })).status, 404);
    for (const ops of [undefined, [], Array(51).fill({ op: 'x' })]) assert.equal((await fam('POST', '/api/family/lists/ops', { ops })).status, 400);
    // the aisles somebody corrected: those of the items of its lists, not of the others
    const [bread] = itemsOf(SHOP);
    store.updateConfig((c) => { c.todo.aisles = { [itemKey(bread.text)]: 'other', [itemKey('pregnancy test')]: 'care' }; });
    assert.deepEqual((await fam('GET', '/api/family/lists')).json.aisles, { [itemKey(bread.text)]: 'other' });
    assert.equal(Object.keys((await admin('GET', '/api/admin/lists')).json.aisles).length, 2);
  });
});

test('the lists themselves: create, rename, delete with its items and off the screens; at most twelve', async () => {
  await withServer(async ({ admin }) => {
    const made = await admin('POST', '/api/admin/lists/boards', { name: ' Ferretería ', kind: 'shopping', emoji: '🔩', family: true });
    assert.equal(made.status, 200, made.text);
    const { id } = made.json.board;
    assert.match(id, /^tb_/);
    assert.deepEqual(store.getConfig().todo.familyLists, [id]);
    assert.equal((await admin('PATCH', `/api/admin/lists/boards/${id}`, { name: 'Bricolaje' })).json.state.lists.at(-1).name, 'Bricolaje');
    assert.equal((await admin('PATCH', `/api/admin/lists/boards/${id}`, { name: ' ' })).status, 400);
    assert.equal((await admin('POST', '/api/admin/lists/boards', { name: 'x', kind: 'nope' })).status, 400);
    addItems(SHOP, ['pan', 'leche']);
    const rev = store.getConfig().revision;
    assert.equal((await admin('DELETE', `/api/admin/lists/boards/${SHOP}`)).status, 200);
    assert.deepEqual(itemsOf(SHOP), []);
    assert.equal(store.getConfig().screens[0].todo.listIds, null);
    assert.equal(store.getConfig().revision, rev);
    assert.equal((await admin('DELETE', '/api/admin/lists/boards/local')).status, 404);
    while (listBoards().length < 12) await admin('POST', '/api/admin/lists/boards', { name: 'otra', kind: 'todo' });
    assert.equal((await admin('POST', '/api/admin/lists/boards', { name: 'una más', kind: 'todo' })).json.code, 'too_many_lists');
  });
});

test('a touch screen: adds to the shopping list it shows, with suggestions; not another list, not private, not without touch', async () => {
  await withServer(async ({ call }) => {
    const slug = store.getConfig().screens[0].slug;
    const add = (body, screen = slug) => call('POST', `/api/display/todo/add?screen=${screen}`, { body });
    assert.equal((await add({ list: SHOP, text: '2 leches, pan' })).status, 200);
    assert.deepEqual(itemsOf(SHOP).map((i) => [i.text, i.qty]), [['leches', 2], ['pan', undefined]]);
    const cfg = (await call('GET', `/api/display/config?screen=${slug}`)).json;
    assert.deepEqual([cfg.todo.addTo, cfg.todo.shopping, cfg.todo.rev], [[SHOP], [SHOP], listsRev()]);
    const milk = cfg.todo.items.find((i) => i.text === 'leches');
    assert.equal((await call('POST', `/api/display/todo/toggle?screen=${slug}`, { body: { id: milk.id, done: true } })).status, 200);
    assert.equal(itemsOf(SHOP)[0].done, true);
    const offers = (await call('GET', `/api/display/todo/suggest?screen=${slug}&list=${SHOP}`)).json.items;
    assert.equal(offers[0], 'leches', 'bought before and not on the list now');
    assert.ok(!offers.some((s) => /^pan$/i.test(s)));
    assert.equal((await add({ list: SHOP, text: ' ' })).json.code, 'text_required');
    for (const list of ['local', HOME, 'tb_gone', undefined]) assert.equal((await add({ list, text: 'x' })).status, 404, String(list));
    assert.equal((await add({ list: SHOP, text: 'x' }, 'hall')).json.code, 'touch_off');
    applyPrivacy({ mode: 'on', end: null, screenIds: [], by: 'admin' });
    assert.equal((await add({ list: SHOP, text: 'x' })).status, 403);
    assert.equal((await call('GET', `/api/display/todo/suggest?screen=${slug}&list=${SHOP}`)).status, 403);
    assert.equal(itemsOf(SHOP).length, 2);
  });
});

test('hooks: by the name of a list, with the lists scope only', async () => {
  await withServer(async ({ call }) => {
    const only = createToken('HA', { scopes: ['lists'] }).token;
    const other = createToken('Otro', { scopes: ['announce'] }).token;
    const hook = (method, url, body, token = only) => call(method, `/api/hooks${url}`, { body, headers: { authorization: `Bearer ${token}` } });
    assert.deepEqual([(await hook('GET', '/lists', undefined, other)).json.error, (await hook('POST', '/lists/add', { list: 'Compra', items: 'x' }, other)).status], ['scope', 403]);
    assert.equal((await hook('POST', '/announce', { title: 'x' })).status, 403);
    const r = await hook('POST', '/lists/add', { list: 'compra', items: ['2 leches', 'Pan'] });
    assert.deepEqual(r.json.items.map((i) => [i.text, i.merged]), [['leches', false], ['Pan', false]]);
    assert.equal((await hook('POST', '/lists/add', { list: 'Tareas', item: 'Regar' })).status, 200);
    assert.deepEqual(texts('local'), ['Llamar al fontanero', 'Regar']);
    const done = await hook('POST', '/lists/done', { list: 'Compra', item: 'leche' });
    assert.deepEqual([done.json.item.text, done.json.item.done], ['leches', true]);
    assert.deepEqual((await hook('GET', '/lists?list=COMPRA')).json.items.map((i) => [i.text, i.done]), [['leches', true], ['Pan', false]]);
    assert.equal((await hook('POST', '/lists/done', { list: 'Compra', item: 'leche', done: false })).json.item.done, false);
    await hook('POST', '/lists/done', { list: SHOP, item: 'Pan' });
    assert.equal((await hook('POST', '/lists/clear', { list: 'Compra' })).json.removed, 1);
    assert.deepEqual((await hook('GET', '/lists')).json.lists.map((l) => [l.name, l.open, l.done]), [['Tareas', 2, 0], ['Compra', 1, 0], ['Casa', 0, 0]]);
    const unknown = await hook('POST', '/lists/add', { list: 'Nada', items: ['x'] });
    assert.deepEqual([unknown.status, unknown.json.lists], [404, ['Tareas', 'Compra', 'Casa']]);
    for (const items of [undefined, [], [1], Array(51).fill('x')]) assert.equal((await hook('POST', '/lists/add', { list: 'Compra', items })).status, 400);
    assert.equal((await hook('POST', '/lists/done', { list: 'Compra', item: 'caviar' })).status, 404);
    assert.equal(listActivity({ type: 'list' }).items.at(-1).actor, 'token:HA');
    // what other modules use
    assert.equal(setDone(itemsOf(SHOP)[0].id, true, { by: 'x' }), true);
    assert.equal(setDone('t_gone', true), false);
    assert.equal(addItems('tb_gone', ['x']).error, 'unknown_list');
  });
});

test('a meal or an item called like a part of every object is only a word', async () => {
  await withServer(async ({ person }) => {
    const d = today();
    const put = store.updateConfig((c) => {
      c.family.meals = { ...c.family.meals, enabled: true, slots: ['lunch', 'dinner'] };
      c.family.meals.weeks[isoWeekKey(d)] = { [new Date(`${d}T12:00:00Z`).getUTCDay()]: { lunch: 'Constructor', dinner: 'Pollo' } };
    });
    assert.equal(put.ok, true, JSON.stringify(put.errors));
    const ana = await person({ lists: true });
    const r = await ana.call('POST', '/api/member/lists/meals/items', { list: SHOP, meals: [`${d}|lunch`, `${d}|dinner`] });
    assert.equal(r.status, 200, r.text);
    assert.deepEqual(r.json.meals.map((m) => m.items.map((i) => i.text)), [[], ['Pollo']]);
    const ops = await ana.call('POST', '/api/member/lists/ops', { ops: [
      { op: 'done', item: 'constructor', done: true }, { op: 'move', item: 't_old', before: '__proto__' }, { op: 'clear', list: 'local', ids: [{ toString: 1, valueOf: 1 }, 'constructor'] },
      { op: 'add', list: SHOP, text: 'constructor' }, { op: 'add', list: SHOP, text: '2 constructor' },
    ] });
    assert.equal(ops.status, 200, ops.text);
    assert.deepEqual(ops.json.results.map((x) => x.error ?? 'ok'), ['not_found', 'ok', 'ok', 'ok', 'ok']);
    assert.deepEqual(itemsOf(SHOP).map((i) => [i.text, i.qty]), [['constructor', 3]]);
  });
});

test('meals: Mealie recipes and typed meals on the shopping list, never twice without asking', async () => {
  const mealie = await fakeMealie();
  try {
    await withServer(async ({ person }) => {
      const d = today();
      const tomorrow = addDays(d, 1);
      mealie.state.items = [entry(d, 'dinner', { recipe: { n: 1, name: 'Lentejas estofadas' } })];
      mealie.state.recipes = { [recipeId(1)]: [{ quantity: 400, unit: { abbreviation: 'g' }, food: { name: 'lentejas' } }, { quantity: 2, unit: null, food: { name: 'zanahoria' } }, { quantity: 1, unit: null, food: { name: 'pan' } }] };
      store.updateSecrets((s) => { s.mealie = { token: mealie.state.token, url: mealie.url }; });
      const put = store.updateConfig((c) => {
        c.family.meals = { ...c.family.meals, enabled: true, slots: ['lunch', 'dinner'], mealie: { url: mealie.url, photo: true } };
        const day = (date, slot, text) => { ((c.family.meals.weeks[isoWeekKey(date)] ??= {})[new Date(`${date}T12:00:00Z`).getUTCDay()] ??= {})[slot] = text; };
        day(tomorrow, 'dinner', 'Pollo con patatas');
      });
      assert.equal(put.ok, true, JSON.stringify(put.errors));
      await refreshMealie();
      const ana = await person({ lists: true });
      addItems(SHOP, ['pan']);
      const meals = (await ana.call('GET', '/api/member/lists/meals')).json.meals;
      assert.deepEqual(meals.map((m) => [m.key, m.text, m.added]), [[`${d}|dinner`, 'Lentejas estofadas', null], [`${tomorrow}|dinner`, 'Pollo con patatas', null]]);
      const keys = meals.map((m) => m.key);
      const items = (await ana.call('POST', '/api/member/lists/meals/items', { list: SHOP, meals: [...keys, 'x', `${addDays(d, 40)}|dinner`] })).json.meals;
      assert.deepEqual(items.map((m) => [m.own, m.items.map((i) => [i.text, i.qty, i.have])]), [
        [false, [['lentejas', 400, false], ['zanahoria', 2, false], ['pan', undefined, true]]], [true, [['Pollo', undefined, false], ['Patatas', undefined, false]]],
      ]);
      const chosen = [{ key: keys[0], items: items[0].items.slice(0, 2) }, { key: keys[1], items: [...items[1].items, { text: 'Romero' }] }];
      const add = (extra) => ana.call('POST', '/api/member/lists/meals/add', { list: SHOP, meals: chosen, ...extra });
      assert.equal((await add()).json.n, 5);
      assert.deepEqual(itemsOf(SHOP).map((i) => [i.text, i.qty, i.unit]), [['pan', undefined, undefined], ['lentejas', 400, 'g'], ['zanahoria', 2, undefined], ['Pollo', undefined, undefined], ['Patatas', undefined, undefined], ['Romero', undefined, undefined]]);
      const twice = await add();
      assert.deepEqual([twice.status, twice.json.code, twice.json.meals], [409, 'already_added', ['Lentejas estofadas', 'Pollo con patatas']]);
      assert.equal(itemsOf(SHOP).length, 6);
      assert.equal((await add({ again: true })).status, 200);
      assert.equal(itemsOf(SHOP)[1].qty, 800);
      assert.ok((await ana.call('GET', '/api/member/lists/meals')).json.meals.every((m) => m.added));
      // what was chosen for the typed meal is offered the next time, whenever it is on the menu
      const next = (await ana.call('POST', '/api/member/lists/meals/items', { list: SHOP, meals: [keys[1]] })).json.meals[0];
      assert.deepEqual(next.items.map((i) => i.text), ['Pollo', 'Patatas', 'Romero']);
      // Mealie gone, a recipe not read yet: the meal says so, the others are there
      _resetMealie();
      await refreshMealie();
      mealie.state.recipes = {};
      const broken = (await ana.call('POST', '/api/member/lists/meals/items', { list: SHOP, meals: keys })).json.meals;
      assert.deepEqual(broken.map((m) => [m.error, m.items.length]), [['not_found', 0], [undefined, 3]]);
      assert.ok(mealie.hits.filter((h) => h.path.startsWith('/api/recipes/')).every((h) => h.auth === `Bearer ${mealie.state.token}`));
      assert.equal((await add({ list: 'tb_gone' })).status, 404);
    });
  } finally {
    await mealie.stop();
  }
});
