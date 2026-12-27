// The Model Context Protocol server over raw HTTP: the current revision and the older handshake, errors, scopes, what each
// tool does to the household, privacy mode and the limits.
import { describe, test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { createApp } from '../app.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { exportSecrets, sanitizeImportedSecrets } from '../core/backupsCore.js';
import { MCP_TOOLS } from '../core/mcpTools.js';
import { schemaError } from '../core/mcpCore.js';
import { hasScope } from '../core/valuesCore.js';
import { createToken, _resetTokenState } from '../tokens.js';
import { listActivity } from '../activity.js';
import { listAnnouncements, _resetAnnouncements } from '../announce.js';
import { applyPrivacy, _resetPrivacy } from '../privacy.js';
import { _resetDisplays } from '../displays.js';
import { _resetFamily, toggleChore } from '../family.js';
import { _resetLists } from '../lists.js';
import { closeAll } from '../sse.js';
import { MCP_WRITES_PER_MIN, MCP_PER_MIN } from '../routes/mcp.js';

const TZ = 'Europe/Madrid';
const local = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const day = (i) => local(new Date(Date.now() + i * 86_400_000));
const MODERN = '2026-07-28';
const META = { 'io.modelcontextprotocol/protocolVersion': MODERN, 'io.modelcontextprotocol/clientInfo': { name: 'test', version: '1' }, 'io.modelcontextprotocol/clientCapabilities': {} };

let dir;
let server;
let port;
let n;

/** One raw request: Origin and Host can be anything (fetch does not let a program set them). */
function raw({ method = 'POST', url = '/mcp', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), accept: 'application/json, text/event-stream', ...headers } }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text, json: text ? JSON.parse(text) : null }));
    });
    req.on('error', reject);
    req.end(typeof body === 'string' ? body : body === undefined ? undefined : JSON.stringify(body));
  });
}
const token = (scopes) => createToken(`Claude ${++n}`, { scopes }).token;
const auth = (t) => ({ authorization: `Bearer ${t}` });
/** A request of the 2026-07-28 revision. */
const modern = (t, method, params = {}, headers = {}) => raw({
  headers: { ...auth(t), 'mcp-protocol-version': MODERN, 'mcp-method': method, ...(method === 'tools/call' ? { 'mcp-name': params.name } : {}), ...headers },
  body: { jsonrpc: '2.0', id: ++n, method, params: { ...params, _meta: META } },
});
/** A tool's answer: { text, data, isError }. */
async function tool(t, name, args = {}) {
  const r = await modern(t, 'tools/call', { name, arguments: args });
  assert.equal(r.status, 200, r.text);
  assert.ok(r.json.result, r.text);
  const { content, structuredContent, isError } = r.json.result;
  return { text: content[0].text, data: structuredContent, isError: isError === true };
}
const names = (r) => r.json.result.tools.map((x) => x.name);

beforeEach(async () => {
  n = 0;
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-mcp-'));
  const c = defaultConfig();
  c.datetime.timezone = TZ;
  c.calendar.sources = [];
  c.localEvents.name = 'Home';
  c.screens[0].name = 'Living room';
  c.screens.push(defaultScreenProfile({ id: 's_two', slug: 'kitchen', name: 'Kitchen' }));
  c.screens.forEach((s) => { s.screen.language = 'en'; });
  c.localEvents.items = [
    { id: 'l_dentist', title: 'Dentist', date: day(1), allDay: false, startTime: '17:30', endTime: '18:30', location: 'Smile Clinic', notes: 'Bring the X-ray' },
    { id: 'l_swim', title: 'Swimming', date: day(2), allDay: false, startTime: '10:00', endTime: '11:00', repeat: { freq: 'weekly', interval: 1, until: null, weekdays: [] } },
  ];
  c.family = {
    ...c.family, enabled: true, members: [{ id: 'm_lu', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true }, { id: 'm_an', name: 'Ana', color: '#4ea8de', avatar: '', kid: false }],
    chores: [{ id: 'c_bed', memberId: 'm_lu', title: 'Make the bed', emoji: '🛏️', slot: 'morning', days: [], points: 1, enabled: true }],
    meals: { enabled: true, slots: ['lunch', 'dinner'], useTemplate: true, template: Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { dinner: 'Soup' }])), weeks: {} },
  };
  const v = validateConfig(c);
  assert.deepEqual(v.errors, []);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
  store.initStore(dir);
  for (const reset of [_resetTokenState, _resetAnnouncements, _resetPrivacy, _resetDisplays, _resetFamily, _resetLists]) reset();
  server = await new Promise((resolve) => { const s = createApp({ version: '9.9.9', dist: path.join(dir, 'none') }).listen(0, '127.0.0.1', () => resolve(s)); });
  port = server.address().port;
});
afterEach(async () => {
  closeAll();
  await new Promise((r) => server.close(r));
  fs.rmSync(dir, { recursive: true, force: true });
});

describe('protocol', () => {
  test('2026-07-28: discover, list and call, each request on its own', async () => {
    const t = token(['mcp:read']);
    const d = await modern(t, 'server/discover');
    assert.equal(d.status, 200);
    assert.match(d.headers['content-type'], /^application\/json/);
    assert.equal(d.headers['mcp-session-id'], undefined);
    const r = d.json.result;
    assert.equal(r.resultType, 'complete');
    assert.equal(r.supportedVersions[0], MODERN);
    assert.deepEqual(r.capabilities, { tools: {} });
    assert.equal(r.cacheScope, 'private');
    assert.ok(Number.isInteger(r.ttlMs));
    assert.deepEqual(r._meta['io.modelcontextprotocol/serverInfo'], { name: 'marco', title: 'Marco', version: '9.9.9' });
    const l = await modern(t, 'tools/list');
    assert.equal(l.json.result.resultType, 'complete');
    for (const x of l.json.result.tools) {
      assert.equal(x.inputSchema.type, 'object');
      assert.deepEqual(Object.keys(x).sort(), ['annotations', 'description', 'inputSchema', 'name', 'title']);
    }
    const c = await modern(t, 'tools/call', { name: 'get_agenda', arguments: {} });
    assert.equal(c.json.id, n);
    assert.equal(c.json.result.content[0].type, 'text');
    assert.equal(c.json.result.structuredContent.events.length, 2);
  });

  test('2026-07-28: what is missing, does not match or is not known', async () => {
    const t = token(['mcp:read']);
    const body = (over = {}, meta = META) => ({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: { _meta: meta }, ...over });
    const h = { ...auth(t), 'mcp-protocol-version': MODERN, 'mcp-method': 'tools/list' };
    const code = async (headers, b) => { const r = await raw({ headers, body: b }); return [r.status, r.json.error?.code]; };
    assert.deepEqual(await code({ ...h, 'mcp-method': 'tools/call' }, body()), [400, -32020]);
    assert.deepEqual(await code({ ...h, 'mcp-protocol-version': '2025-11-25' }, body()), [400, -32020]);
    const { 'mcp-protocol-version': _, ...none } = h;
    assert.deepEqual(await code(none, body()), [400, -32020]);
    assert.deepEqual(await code(h, body({ params: {} })), [400, -32602]);
    assert.deepEqual(await code(h, body({}, { 'io.modelcontextprotocol/protocolVersion': MODERN })), [400, -32602]);
    const old = await raw({ headers: { ...h, 'mcp-protocol-version': '1900-01-01' }, body: body({}, { ...META, 'io.modelcontextprotocol/protocolVersion': '1900-01-01' }) });
    assert.equal(old.status, 400);
    assert.equal(old.json.error.code, -32022);
    assert.equal(old.json.error.data.requested, '1900-01-01');
    assert.ok(old.json.error.data.supported.includes(MODERN));
    assert.deepEqual(await code({ ...h, 'mcp-method': 'ping' }, body({ method: 'ping' })), [404, -32601]);
    assert.deepEqual(await code({ ...h, 'mcp-method': 'initialize' }, body({ method: 'initialize' })), [404, -32601]);
    // the name of the tool is in a header too, plain or in base64
    const call = body({ method: 'tools/call', params: { name: 'list_screens', arguments: {}, _meta: META } });
    assert.deepEqual(await code({ ...h, 'mcp-method': 'tools/call' }, call), [400, -32020]);
    assert.deepEqual(await code({ ...h, 'mcp-method': 'tools/call', 'mcp-name': `=?base64?${Buffer.from('list_screens').toString('base64')}?=` }, call), [200, undefined]);
  });

  test('the older handshake: initialize, a notification, list, call and ping', async () => {
    const t = token(['mcp:read']);
    const send = (body, version) => raw({ headers: { ...auth(t), ...(version ? { 'mcp-protocol-version': version } : {}) }, body: { jsonrpc: '2.0', ...body } });
    const init = await send({ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '1' } } });
    assert.equal(init.status, 200);
    assert.equal(init.json.result.protocolVersion, '2025-06-18');
    assert.equal(init.json.result.serverInfo.name, 'marco');
    assert.ok(init.json.result.instructions.includes(TZ));
    assert.equal((await send({ id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } })).json.result.protocolVersion, '2025-11-25');
    const note = await send({ method: 'notifications/initialized' }, '2025-06-18');
    assert.deepEqual([note.status, note.text], [202, '']);
    assert.ok((await send({ id: 'a', method: 'tools/list' }, '2025-06-18')).json.result.tools.length > 3);
    assert.deepEqual((await send({ id: 2, method: 'ping' }, '2025-06-18')).json, { jsonrpc: '2.0', id: 2, result: {} });
    const call = await send({ id: 3, method: 'tools/call', params: { name: 'list_screens', arguments: {} } }, '2025-11-25');
    assert.equal(call.json.result.structuredContent.screens.length, 2);
    assert.equal(call.json.result.resultType, undefined);
    assert.equal((await send({ id: 4, method: 'resources/list' }, '2025-11-25')).json.error.code, -32601);
    assert.equal((await send({ id: 5, method: 'tools/list' }, '2019-01-01')).status, 400);
    // the first revision had batches
    const batch = await raw({ headers: auth(t), body: [{ jsonrpc: '2.0', id: 1, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }, { jsonrpc: '2.0', id: 2, method: 'ping' }] });
    assert.deepEqual(batch.json.map((x) => x.id), [1, 2]);
    assert.equal((await raw({ headers: { ...auth(t), 'mcp-protocol-version': '2025-11-25' }, body: [{ jsonrpc: '2.0', id: 1, method: 'ping' }] })).status, 400);
  });

  test('bodies that are not a message, other methods, too much', async () => {
    const t = token(['mcp:read']);
    const status = async (body, headers = {}) => { const r = await raw({ headers: { ...auth(t), ...headers }, body }); return [r.status, r.json?.error?.code]; };
    assert.deepEqual(await status('{nope'), [400, -32700]);
    assert.deepEqual(await status('"x"'), [400, -32700]);
    assert.deepEqual(await status({ id: 1, method: 'ping' }), [400, -32600]);
    assert.deepEqual(await status({ jsonrpc: '2.0', id: null, method: 'ping' }), [400, -32600]);
    assert.deepEqual(await status({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: [] }), [400, -32602]);
    assert.equal((await status({ jsonrpc: '2.0', id: 1, method: 'ping', params: { x: 'y'.repeat(70_000) } }))[0], 413);
    for (const method of ['GET', 'DELETE', 'PUT']) {
      const r = await raw({ method, headers: auth(t) });
      assert.deepEqual([r.status, r.headers.allow], [405, 'POST'], method);
    }
    assert.equal((await raw({ url: '/mcp/other', headers: auth(t), body: {} })).status, 404);
  });

  test('a tool that does not exist is a protocol error; wrong arguments go back to the assistant in words', async () => {
    const t = token(['mcp:read', 'mcp:write']);
    assert.equal((await modern(t, 'tools/call', { name: 'rm_rf' })).json.error.code, -32602);
    const said = async (name, args) => { const r = await tool(t, name, args); assert.ok(r.isError, r.text); return r.text; };
    assert.match(await said('get_agenda', { from: '13/10/2026' }), /from must be written like 2026-10-13/);
    assert.match(await said('get_agenda', { from: '2026-02-30' }), /does not exist/);
    assert.match(await said('get_agenda', { start: '2026-10-13' }), /no argument called start.*from, to/);
    assert.match(await said('get_agenda', { from: day(0), to: day(200) }), /At most 92 days/);
    assert.match(await said('add_event', { title: 'x' }), /date is required/);
    assert.match(await said('add_event', { title: 'x', date: day(1), start_time: '10:00', end_time: '09:00' }), /end_time must be after/);
    assert.match(await said('add_event', { title: 'x', date: day(1), calendar: 'Work' }), /Calendars: Home/);
    assert.match(await said('add_event', { title: 'x', date: day(1), person: 'Bob' }), /Family: Lucía, Ana/);
    assert.match(await said('get_lists', { list: 'Nope' }), /There is no list called "Nope"/);
    assert.match(await said('update_event', { event_id: 'abc', title: 'x' }), /not an event_id/);
    // null means left out
    assert.equal((await tool(t, 'get_agenda', { from: null, search: null })).isError, false);
  });

  test('input schemas are closed objects whose required fields exist', () => {
    for (const t of MCP_TOOLS) {
      assert.equal(t.inputSchema.additionalProperties, false, t.name);
      for (const k of t.inputSchema.required ?? []) assert.ok(k in t.inputSchema.properties, `${t.name}.${k}`);
      for (const [k, s] of Object.entries(t.inputSchema.properties)) if (s.pattern) assert.equal(schemaError(s.examples[0], s), '', `${t.name}.${k}`);
    }
  });
});

describe('who may do what', () => {
  test('no token, a wrong one, one without the scopes, and one in the address', async () => {
    const ping = { jsonrpc: '2.0', id: 1, method: 'ping' };
    const none = await raw({ body: ping });
    assert.equal(none.status, 401);
    assert.match(none.headers['www-authenticate'], /^Bearer/);
    assert.equal((await raw({ headers: auth(`cs_${'x'.repeat(32)}`), body: ping })).status, 401);
    // "everything" is what tokens could do before assistants: it does not open the agenda
    assert.equal(hasScope(undefined, 'mcp:read'), false);
    assert.equal((await raw({ headers: auth(token(['*'])), body: ping })).status, 403);
    assert.equal((await raw({ headers: auth(token(['lists'])), body: ping })).status, 403);
    const t = token(['mcp:read']);
    assert.equal((await raw({ url: `/mcp/${t}`, body: ping })).status, 200);
    assert.ok(!JSON.stringify(listActivity({ limit: 200 })).includes(t));
    // and a token for assistants opens nothing else
    assert.equal((await raw({ url: '/api/hooks/announce', headers: auth(t), body: { title: 'x' } })).status, 403);
  });

  test('a page of another site is refused before anything else', async () => {
    const t = token(['mcp:read']);
    const from = async (origin) => (await raw({ headers: { ...auth(t), origin }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status;
    assert.equal(await from('https://evil.example'), 403);
    assert.equal(await from('null'), 403);
    assert.equal(await from(`http://127.0.0.1:${port}`), 200);
  });

  test('the list has the tools of the token, and only of what the house has on', async () => {
    const read = names(await modern(token(['mcp:read']), 'tools/list'));
    const write = names(await modern(token(['mcp:write']), 'tools/list'));
    assert.ok(read.includes('get_agenda') && !read.includes('add_event'));
    assert.ok(write.includes('add_event') && !write.includes('get_agenda'));
    const all = await modern(token(['mcp:read', 'mcp:write']), 'tools/list');
    assert.deepEqual(names(all), MCP_TOOLS.map((x) => x.name));
    for (const x of all.json.result.tools) {
      assert.equal(x.annotations.readOnlyHint, read.includes(x.name), x.name);
      if (/^(?:delete|update)_|^set_meal$/.test(x.name)) assert.equal(x.annotations.destructiveHint, true, x.name);
    }
    // a tool that is not in the list cannot be called
    assert.equal((await modern(token(['mcp:read']), 'tools/call', { name: 'send_announcement', arguments: { title: 'x' } })).json.error.code, -32602);
    assert.equal(listAnnouncements().active.length, 0);
    store.updateConfig((c) => { c.family.meals.enabled = false; });
    assert.ok(!names(await modern(token(['mcp:read']), 'tools/list')).includes('get_meals'));
    store.updateConfig((c) => { c.family.enabled = false; });
    assert.ok(!names(await modern(token(['mcp:read']), 'tools/list')).includes('get_routines'));
  });

  test('limits: requests in a minute, and changes among them', async () => {
    const t = token(['mcp:write', 'mcp:read']);
    for (let i = 0; i < MCP_WRITES_PER_MIN; i++) assert.equal((await tool(t, 'set_night_mode', { mode: 'auto' })).isError, false);
    assert.match((await tool(t, 'set_night_mode', { mode: 'auto' })).text, /Too many changes/);
    assert.equal((await tool(t, 'list_screens')).isError, false);
    for (let i = MCP_WRITES_PER_MIN + 2; i < MCP_PER_MIN; i++) await modern(t, 'server/discover');
    const r = await modern(t, 'server/discover');
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers['retry-after']) > 0);
  });

  test('a backup keeps what a token may do', () => {
    token(['mcp:read']);
    const back = sanitizeImportedSecrets(JSON.parse(JSON.stringify(exportSecrets(store.getSecrets()))));
    assert.deepEqual(back.apiTokens[0].scopes, ['mcp:read']);
  });
});

describe('tools', () => {
  let t;
  beforeEach(() => { t = token(['mcp:read', 'mcp:write']); });
  const last = (type) => listActivity({ type, limit: 1 }).items[0];

  test('an event: added, found, changed and deleted, with the token in the log', async () => {
    const add = await tool(t, 'add_event', { title: 'Parents meeting', date: day(3), start_time: '18:00', location: 'School', person: 'lucia' });
    assert.equal(add.isError, false, add.text);
    const item = store.getConfig().localEvents.items.find((x) => x.title === 'Parents meeting');
    assert.deepEqual([item.date, item.startTime, item.endTime, item.location, item.memberId], [day(3), '18:00', '19:00', 'School', 'm_lu']);
    assert.equal(last('calendar.event').actor, 'token:Claude 1');
    const found = await tool(t, 'get_agenda', { search: 'PARENTS school' });
    assert.equal(found.data.events.length, 1);
    assert.equal(found.data.events[0].event_id, add.data.event_id);
    assert.equal(found.data.events[0].person, 'Lucía');
    assert.ok(found.text.includes(add.data.event_id));
    const change = await tool(t, 'update_event', { event_id: add.data.event_id, start_time: '19:00', person: 'everyone' });
    assert.equal(change.isError, false, change.text);
    const now = store.getConfig().localEvents.items.find((x) => x.id === item.id);
    assert.deepEqual([now.startTime, now.endTime, now.memberId], ['19:00', '20:00', undefined]);
    const id = (await tool(t, 'get_agenda', { search: 'parents' })).data.events[0].event_id;
    assert.equal((await tool(t, 'delete_event', { event_id: id })).isError, false);
    assert.equal(store.getConfig().localEvents.items.some((x) => x.id === item.id), false);
    assert.match((await tool(t, 'delete_event', { event_id: id })).text, /not there any more/);
  });

  test('an event that repeats asks which days', async () => {
    const [swim] = (await tool(t, 'get_agenda', { search: 'swimming' })).data.events;
    assert.equal(swim.repeats, true);
    assert.match((await tool(t, 'delete_event', { event_id: swim.event_id })).text, /apply_to/);
    assert.equal((await tool(t, 'delete_event', { event_id: swim.event_id, apply_to: 'this_day' })).isError, false);
    assert.deepEqual(store.getConfig().localEvents.items.find((x) => x.id === 'l_swim').exceptions, [day(2)]);
    const [next] = (await tool(t, 'get_agenda', { from: day(5), to: day(12), search: 'swimming' })).data.events;
    assert.equal((await tool(t, 'update_event', { event_id: next.event_id, apply_to: 'all_days', title: 'Pool' })).isError, false);
    assert.equal(store.getConfig().localEvents.items.find((x) => x.id === 'l_swim').title, 'Pool');
  });

  test('lists: added, read, ticked', async () => {
    const list = (await tool(t, 'get_lists')).data.lists[0].name;
    const add = await tool(t, 'add_list_items', { list, items: ['Call the plumber', 'Water the plants'] });
    assert.equal(add.data.items.length, 2, add.text);
    assert.equal(last('list.changed').actor, 'token:Claude 1');
    assert.equal((await tool(t, 'set_list_item_done', { list, item: 'call the plumber' })).isError, false);
    const open = (await tool(t, 'get_lists', { list })).data.lists[0];
    assert.deepEqual([open.open, open.done, open.items.map((i) => i.text)], [1, 1, ['Water the plants']]);
    assert.equal((await tool(t, 'get_lists', { list, include_done: true })).data.lists[0].items.length, 2);
    assert.match((await tool(t, 'set_list_item_done', { list, item: 'nothing' })).text, /is not on/);
  });

  test('meals: a week that shows the template keeps the rest of it', async () => {
    assert.equal((await tool(t, 'set_meal', { date: day(1), meal: 'dinner', text: 'Pizza' })).isError, false);
    const { days } = (await tool(t, 'get_meals')).data;
    assert.equal(days[1].meals.dinner, 'Pizza');
    assert.deepEqual(days.filter((_, i) => i !== 1).map((d) => d.meals.dinner), Array(6).fill('Soup'));
    assert.equal(last('family.meal').data.text, 'Pizza');
    await tool(t, 'set_meal', { date: day(1), meal: 'dinner', text: '' });
    assert.equal((await tool(t, 'get_meals', { from: day(1), days: 1 })).data.days[0].meals.dinner, undefined);
    assert.match((await tool(t, 'set_meal', { date: day(1), meal: 'breakfast', text: 'Toast' })).text, /does not plan breakfast/);
  });

  test('routines, an announcement and night mode', async () => {
    toggleChore({ choreId: 'c_bed', done: true });
    const r = await tool(t, 'get_routines', { person: 'Lucía' });
    assert.deepEqual(r.data.people.map((p) => [p.name, p.done, p.total, p.routines[0].title, p.routines[0].done]), [['Lucía', 1, 1, 'Make the bed', true]]);
    const a = await tool(t, 'send_announcement', { title: 'Dinner!', screens: ['Kitchen'], duration_seconds: 90 });
    assert.equal(a.isError, false, a.text);
    const [sent] = listAnnouncements().active;
    assert.deepEqual([sent.title, sent.screenIds, sent.durationSec, sent.by], ['Dinner!', ['s_two'], 90, 'token:Claude 1']);
    assert.match((await tool(t, 'send_announcement', { title: 'x', screens: ['Attic'] })).text, /Screens: Living room, Kitchen/);
    await tool(t, 'set_night_mode', { mode: 'on', screens: ['kitchen'] });
    assert.deepEqual(last('display.command').data, { action: 'night', mode: 'on', screens: ['s_two'], delivered: 0, via: 'mcp' });
  });

  test('privacy mode decides what is read, and what it covers cannot be changed', async () => {
    const before = (await tool(t, 'get_agenda', { search: 'dentist' })).data.events[0];
    assert.equal(before.notes, 'Bring the X-ray');
    const on = await tool(t, 'set_privacy_mode', { mode: 'on', hours: 2, screens: ['Living room'] });
    assert.deepEqual(on.data.screens.map((s) => s.privacy_mode), [true, false]);
    assert.equal(last('privacy.changed').actor, 'token:Claude 1');
    const r = await tool(t, 'get_agenda');
    assert.equal(r.data.privacy_mode, true);
    assert.deepEqual([...new Set(r.data.events.map((e) => e.title))], ['Busy']);
    for (const secret of ['Dentist', 'Smile', 'X-ray', 'Swimming']) assert.ok(!JSON.stringify(r).includes(secret), secret);
    // a word cannot be used to find out what is behind a busy block
    assert.equal((await tool(t, 'get_agenda', { search: 'dentist' })).data.events.length, 0);
    assert.match((await tool(t, 'update_event', { event_id: before.event_id, title: 'x' })).text, /Privacy mode is on/);
    assert.match((await tool(t, 'delete_event', { event_id: before.event_id })).text, /Privacy mode is on/);
    assert.deepEqual((await tool(t, 'list_calendars')).data.people, []);
    assert.deepEqual((await tool(t, 'get_routines')).data.people.map((p) => p.name), ['L', 'A']);
    // a screen that is not private is read as it shows
    assert.equal((await tool(t, 'get_agenda', { screen: 'Kitchen', search: 'dentist' })).data.events.length, 1);
    applyPrivacy({ mode: 'off' });
    store.updateConfig((c) => { c.localEvents.privacy = 'hide'; });
    applyPrivacy({ mode: 'on' });
    assert.equal((await tool(t, 'get_agenda')).data.events.length, 0);
  });
});
