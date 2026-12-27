// Home Assistant calendars as sources and to-do lists on the to-do list (server/haLists.js): what displays get, ticking
// and adding, live changes, a dropped connection and an entity that goes away. Home Assistant is fakeHa.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../store.js';
import { validateConfig } from '../core/validate.js';
import { defaultConfig } from '../core/defaults.js';
import { haEventToRaw, haEvents, haTaskItems } from '../core/haLists.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { refreshSource, sourceStatus } from '../calendars.js';
import { expireTodo, refreshTodo, todoStatus } from '../microsoftTodo.js';
import { listActivity } from '../activity.js';
import { hasWebSocket } from '../haWs.js';
import { until, withHaServer } from './haServer.js';

const TZ = 'Europe/Madrid';
const today = localDate(new Date(), TZ);
const day = (n) => addDays(today, n);
const noWs = hasWebSocket() ? false : 'needs a WebSocket (Node 22)';

const CAL = { entity_id: 'calendar.family_private', state: 'off', attributes: { friendly_name: 'Family' } };
const LIST = { entity_id: 'todo.secret_shopping', state: '2', attributes: { friendly_name: 'Shopping', supported_features: 7 } };
const READ_ONLY = { entity_id: 'todo.chores', state: '1', attributes: { friendly_name: 'Chores', supported_features: 0 } };
const haData = () => ({
  states: [CAL, LIST, READ_ONLY],
  calendars: {
    [CAL.entity_id]: [
      { start: { date: day(1) }, end: { date: day(3) }, summary: 'Trip', uid: 'u1', location: 'Porto', description: 'Bring the tent' },
      { start: { dateTime: `${day(1)}T09:00:00+00:00` }, end: { dateTime: `${day(1)}T10:00:00+00:00` }, summary: 'Dentist', uid: 'u2', recurrence_id: '20261228' },
      { start: { date: day(900) }, end: { date: day(901) }, summary: 'Far away', uid: 'u3' },
    ],
  },
  todos: {
    [LIST.entity_id]: [
      { uid: 'i1', summary: 'Milk', status: 'needs_action' },
      { uid: 'i2', summary: 'Bread', status: 'needs_action', due: day(2) },
      { uid: 'i3', summary: 'Old', status: 'completed' },
    ],
    [READ_ONLY.entity_id]: [{ uid: 'c1', summary: 'Sweep', status: 'needs_action' }],
  },
});
const config = (c) => {
  c.calendar.sources = [{ id: 'c_ha', type: 'ha', haEntity: CAL.entity_id, name: 'Family', color: '#4ea8de', kind: 'generic', enabled: true, refreshMin: 5 }];
  c.todo.lists = [
    { id: 'tl_shop', type: 'ha', haEntity: LIST.entity_id, name: 'Shopping', enabled: true },
    { id: 'tl_chores', type: 'ha', haEntity: READ_ONLY.entity_id, name: 'Chores', enabled: true },
  ];
  c.screens[0].slug = 'kitchen';
  c.screens[0].todo.enabled = true;
  c.screens[0].screen.touch = true;
};
const reread = async () => { expireTodo('ha'); await refreshTodo(); };
const EVENTS = `/api/events?screen=kitchen&from=${day(-1)}&to=${day(5)}`;

test('mapping: events and tasks as Home Assistant writes them', () => {
  const evs = haEvents([
    { start: { date: '2026-12-08' }, end: { date: '2026-12-08' }, summary: 'One day', uid: 'a' },
    { start: { dateTime: '2026-12-08T09:00:00+01:00' }, end: { dateTime: '2026-12-08T08:00:00+01:00' }, summary: 'Ends before it starts' },
    { start: {}, summary: 'No start' }, null, { start: { dateTime: 'tomorrow' } },
  ]);
  assert.equal(evs.length, 2);
  assert.deepEqual(haEventToRaw(evs[0]), { uid: 'a', title: 'One day', description: '', location: '', allDay: true, icalUid: 'a', start: '2026-12-08', end: '2026-12-09' });
  const late = haEventToRaw(evs[1]);
  assert.equal(late.end.getTime(), late.start.getTime());
  const items = haTaskItems([
    { uid: '1', summary: 'Undated' }, { uid: '2', summary: 'Timed', due: '2026-12-08T23:30:00+00:00' }, { uid: '3', summary: 'Day', due: '2026-12-08' },
    { uid: '4', summary: 'Done', status: 'completed' }, { uid: '5', summary: '  ' }, { summary: 'No uid' },
  ], TZ);
  assert.deepEqual(items, [
    { taskId: '3', text: 'Day', due: '2026-12-08' }, { taskId: '2', text: 'Timed', due: '2026-12-09', dueTime: '00:30' },
    { taskId: '1', text: 'Undated' }, { taskId: 'No uid', text: 'No uid' },
  ]);
});

test('config: only calendar.* and todo.* entities are accepted', () => {
  const c = defaultConfig();
  config(c);
  assert.equal(validateConfig(c).ok, true);
  for (const bad of ['', 'todo.x', 'calendar.', 'calendar.a/../b', 'light.kitchen']) {
    c.calendar.sources[0].haEntity = bad;
    assert.ok(validateConfig(c).errors.some((e) => e.path === 'calendar.sources[0].haEntity'), bad);
  }
  config(c);
  c.todo.lists[0].haEntity = 'calendar.family';
  assert.ok(validateConfig(c).errors.some((e) => e.path === 'todo.lists[0].haEntity'));
});

test('a calendar is a source like any other, private mode included, and its entity never reaches a display', async () => {
  await withHaServer(async ({ call, ha }) => {
    const r = await call('GET', EVENTS);
    assert.deepEqual(r.json.events.map((e) => [e.title, e.allDay, e.start.slice(0, 10), e.color]), [['Trip', true, day(1), '#4ea8de'], ['Dentist', false, day(1), '#4ea8de']]);
    assert.equal(r.json.events[0].location, 'Porto');
    // asked for a window, read only
    const asked = ha.hits.filter((h) => h.url.startsWith('/api/calendars/'));
    assert.equal(asked.length, 1);
    assert.equal(asked[0].method, 'GET');
    const q = new URL(asked[0].url, 'http://x').searchParams;
    assert.ok(Date.parse(q.get('end')) - Date.parse(q.get('start')) < 480 * 86_400_000);
    const cfg = await call('GET', '/api/display/config?screen=kitchen');
    for (const body of [r.text, cfg.text]) for (const secret of [CAL.entity_id, LIST.entity_id, ha.url, ha.token]) assert.ok(!body.includes(secret), secret);
    // "busy" in private mode
    const cookie = await (await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } })).setCookie.map((x) => x.split(';')[0]).join('; ');
    assert.equal((await call('POST', '/api/admin/privacy', { cookie, body: { mode: 'on' } })).status, 200);
    const priv = await call('GET', EVENTS);
    assert.equal(priv.json.events.length, 2);
    assert.ok(!/Trip|Dentist|Porto|tent/.test(priv.text));
  }, { ha: haData(), mut: config });
});

test('a calendar that goes away, and Home Assistant down: the last events stay and the source says what is wrong', async () => {
  await withHaServer(async ({ call, ha }) => {
    assert.equal((await call('GET', EVENTS)).json.events.length, 2);
    const src = store.getConfig().calendar.sources[0];
    ha.states.delete(CAL.entity_id);
    await refreshSource(src, { force: true });
    let r = await call('GET', EVENTS);
    assert.equal(r.json.events.length, 2);
    assert.deepEqual(r.json.errors, [{ sourceId: 'c_ha', message: 'fetch_failed' }]);
    const st = sourceStatus().find((s) => s.id === 'c_ha');
    assert.equal(st.ok, false);
    assert.ok(!st.error.includes(ha.url) && !st.error.includes(CAL.entity_id));
    ha.states.set(CAL.entity_id, { ...CAL });
    ha.state.restDown = true;
    await refreshSource(src, { force: true });
    r = await call('GET', EVENTS);
    assert.equal(r.json.events.length, 2);
    ha.state.restDown = false;
    ha.calendars[CAL.entity_id].pop();
    ha.calendars[CAL.entity_id].pop();
    await refreshSource(src, { force: true });
    r = await call('GET', EVENTS);
    assert.deepEqual([r.json.events.length, r.json.errors], [1, []]);
  }, { ha: haData(), mut: config });
});

test('to-do lists: open tasks, ticking with the screen\'s touch permission, and only where the entity takes it', async () => {
  await withHaServer(async ({ call, ha }) => {
    await reread();
    const items = async () => (await call('GET', '/api/display/config?screen=kitchen')).json.todo.items;
    let list = await items();
    assert.deepEqual(list.map((i) => [i.text, i.due ?? null, i.tick === true, i.list]), [
      ['Bread', day(2), true, 'tl_shop'], ['Milk', null, true, 'tl_shop'], ['Sweep', null, false, 'tl_chores'],
    ]);
    assert.ok(list.every((i) => /^ht_/.test(i.id)));
    const milk = list[1];
    const tap = (id, done) => call('POST', '/api/display/todo/toggle?screen=kitchen', { body: { id, done } });
    assert.equal((await tap(milk.id, true)).status, 200);
    assert.equal(ha.todos[LIST.entity_id][0].status, 'completed');
    const log = listActivity({ limit: 5 }).items.find((x) => x.type === 'todo.task');
    assert.deepEqual([log.data.task, log.data.list], ['Milk', 'Shopping']);
    // Home Assistant lists it no more, but a wrong tap can still be undone
    await reread();
    list = await items();
    assert.deepEqual(list.map((i) => [i.text, i.done]), [['Bread', false], ['Milk', true], ['Sweep', false]]);
    assert.equal(list[1].id, milk.id);
    assert.equal((await tap(milk.id, false)).status, 200);
    assert.equal(ha.todos[LIST.entity_id][0].status, 'needs_action');
    // a list that only reads, an id that is not on the list, Home Assistant down
    assert.equal((await tap(list[2].id, true)).json.code, 'read_only');
    assert.equal((await tap('i1', true)).status, 404);
    ha.state.restDown = true;
    assert.deepEqual([(await tap(milk.id, true)).status, (await tap(milk.id, true)).json.code], [502, 'ha_unavailable']);
    ha.state.restDown = false;
    // touch off: nothing is asked of Home Assistant
    assert.equal(store.updateConfig((c) => { c.screens[0].screen.touch = false; c.screens[0].family = { ...c.screens[0].family, touch: false }; }).ok, true);
    const before = ha.hits.length;
    assert.equal((await tap(milk.id, true)).json.code, 'touch_off');
    assert.equal(ha.hits.length, before);
  }, { ha: haData(), mut: config });
});

test('each screen gets, and may tick, only the tasks of its lists; the admin\'s preview gets them all', async () => {
  await withHaServer(async ({ call, login }) => {
    await reread();
    const cookie = await login();
    const cfg = async (q, headers = {}) => (await call('GET', `/api/display/config?${q}`, { headers })).json;
    const texts = async (q) => (await cfg(q)).todo.items.map((i) => i.text);
    assert.deepEqual([await texts('screen=kitchen'), await texts('screen=hall'), await texts('screen=guests')], [['Bread', 'Milk'], ['Sweep'], []]);
    // the next screen of a carousel is asked for before it comes on: it brings its own
    assert.deepEqual([await texts('screen=hall&via=loop'), await texts('screen=guests&via=loop')], [['Sweep'], []]);
    const milk = (await cfg('screen=kitchen')).todo.items.find((i) => i.text === 'Milk');
    const tap = (screen, id) => call('POST', `/api/display/todo/toggle?screen=${screen}`, { body: { id, done: true } });
    assert.equal((await tap('hall', milk.id)).json.code, 'not_found');
    assert.equal((await tap('hall', 't_typed')).json.code, 'not_found');
    assert.equal(store.getConfig().todo.items[0].done, false);
    assert.equal((await tap('kitchen', milk.id)).status, 200);
    // what a draft in the admin may still pick
    assert.deepEqual((await cfg('screen=guests&preview=1', { cookie })).previewTasks.map((i) => i.text), ['Bread', 'Milk', 'Sweep']);
    assert.equal((await cfg('screen=guests', { cookie })).previewTasks, undefined);
    assert.equal((await cfg('screen=guests&preview=1')).previewTasks, undefined, 'nobody else');
  }, {
    ha: haData(),
    mut: (c) => {
      config(c);
      c.todo.items = [{ id: 't_typed', text: 'Typed', done: false }];
      const [kitchen] = c.screens;
      kitchen.todo.listIds = ['tl_shop'];
      const hall = Object.assign(structuredClone(kitchen), { id: 's_hall', slug: 'hall', name: 'Hall', todo: { ...kitchen.todo, listIds: ['tl_chores'] } });
      const guests = Object.assign(structuredClone(kitchen), { id: 's_guests', slug: 'guests', name: 'Guests', todo: { ...kitchen.todo, enabled: false } });
      c.screens.push(hall, guests);
      c.carousels = { items: [{ id: 'v_loop', slug: 'loop', name: 'Loop', enabled: true, steps: [{ screenId: kitchen.id, seconds: 30 }, { screenId: 's_hall', seconds: 30 }, { screenId: 's_guests', seconds: 30 }], schedule: [] }] };
    },
  });
});

test('a list that goes away keeps its last tasks and shows in the status; Home Assistant off: its tasks go', async () => {
  await withHaServer(async ({ call, ha }) => {
    await reread();
    ha.states.delete(LIST.entity_id);
    await reread();
    assert.deepEqual(todoStatus().map((s) => [s.id, s.count, s.error]), [['tl_shop', 2, 'not_found'], ['tl_chores', 1, '']]);
    assert.equal(store.updateConfig((c) => { c.homeassistant.enabled = false; }).ok, true);
    await reread();
    assert.deepEqual((await call('GET', '/api/display/config?screen=kitchen')).json.todo.items, []);
  }, { ha: haData(), mut: config });
});

test('a phone that may add and see the lists adds to one that takes new tasks, and to no other', async () => {
  await withHaServer(async ({ call, login, ha }) => {
    await reread();
    const cookie = await login();
    const person = async (perms) => {
      const p = await call('POST', '/api/admin/family-access', { cookie, body: { name: 'Ana', perms } });
      assert.ok(p.status < 300, p.text);
      const link = JSON.stringify(p.json).match(/fa_[A-Za-z0-9_-]{32}/)[0];
      return (await call('POST', '/api/member/redeem', { body: { link } })).json.token;
    };
    // adding to-dos alone is for Marco's own list, and says nothing of the others
    const only = { 'x-member-token': await person({ todo: true }) };
    assert.equal((await call('GET', '/api/member/state', { headers: only })).json.todoLists, undefined);
    assert.equal((await call('POST', '/api/member/todo', { headers: only, body: { text: 'x', list: 'tl_shop' } })).json.code, 'not_allowed');
    assert.equal((await call('POST', '/api/member/todo', { headers: only, body: { text: 'Own' } })).status, 200);
    const token = await person({ todo: true, lists: true });
    const headers = { 'x-member-token': token };
    const st = await call('GET', '/api/member/state', { headers });
    assert.deepEqual(st.json.todoLists, [{ id: 'tl_shop', name: 'Shopping' }]);
    assert.ok(!st.text.includes('todo.secret'));
    assert.equal((await call('POST', '/api/member/todo', { headers, body: { text: 'Eggs', list: 'tl_shop' } })).status, 200);
    assert.equal(ha.todos[LIST.entity_id].at(-1).summary, 'Eggs');
    assert.ok((await call('GET', '/api/display/config?screen=kitchen')).json.todo.items.some((i) => i.text === 'Eggs'));
    assert.equal((await call('POST', '/api/member/todo', { headers, body: { text: 'Mop', list: 'tl_chores' } })).status, 404);
    ha.state.restDown = true;
    assert.equal((await call('POST', '/api/member/todo', { headers, body: { text: 'Oil', list: 'tl_shop' } })).status, 502);
    ha.state.restDown = false;
    const no = { 'x-member-token': await person({ message: true }) };
    assert.equal((await call('GET', '/api/member/state', { headers: no })).json.todoLists, undefined);
    assert.equal((await call('POST', '/api/member/todo', { headers: no, body: { text: 'x', list: 'tl_shop' } })).status, 403);
  }, { ha: haData(), mut: config });
});

test('live: a change in Home Assistant shows at once, also after the connection drops', { skip: noWs }, async () => {
  await withHaServer(async ({ call, ha }) => {
    const texts = async () => (await call('GET', '/api/display/config?screen=kitchen')).json.todo.items.map((i) => i.text);
    const subscribed = () => ha.wsLog.filter((m) => m.type === 'todo/item/subscribe' && m.entity_id === LIST.entity_id).length;
    await until(() => subscribed() === 1, 'the subscription');
    await until(async () => (await texts()).includes('Milk'), 'the first read');
    ha.editTodo(LIST.entity_id, (l) => l.push({ uid: 'n1', summary: 'Cheese', status: 'needs_action' }));
    await until(async () => (await texts()).includes('Cheese'), 'the new task');
    ha.dropAll();
    // changed while nobody listened: read when the connection is back, and followed again
    ha.todos[LIST.entity_id].push({ uid: 'n2', summary: 'Wine', status: 'needs_action' });
    await until(() => subscribed() === 2, 'the second subscription');
    await until(async () => (await texts()).includes('Wine'), 'the change made meanwhile');
    ha.editTodo(LIST.entity_id, (l) => l.push({ uid: 'n3', summary: 'Ham', status: 'needs_action' }));
    await until(async () => (await texts()).includes('Ham'), 'the task after the drop');
    // taken off the list: no longer followed
    assert.equal(store.updateConfig((c) => { c.todo.lists = []; }).ok, true);
    await until(() => ha.wsLog.some((m) => m.type === 'unsubscribe_events'), 'the unsubscribe');
  }, { ha: haData(), mut: config, live: true });
});
