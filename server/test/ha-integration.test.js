// What the Home Assistant integration uses: GET /api/hooks/status, POST /api/hooks/show and /identify, each with its
// token scope, and what a display gets while its screen shows another one (server/showing.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createToken } from '../tokens.js';
import { INTEGRATION_SCOPES } from '../core/valuesCore.js';
import { displayKeyFor, createDevice } from '../displayAccess.js';
import { pruneShowing, shownInstead } from '../showing.js';
import * as store from '../store.js';
import { listActivity } from '../activity.js';
import { until, withHaServer } from './haServer.js';

const bearer = (scopes) => {
  const out = createToken('Home Assistant', { scopes });
  assert.ok(out.token, out.error);
  return { authorization: `Bearer ${out.token}` };
};
const config = (c) => {
  const [a] = c.screens;
  Object.assign(a, { id: 's_kitchen', slug: 'kitchen', name: 'Kitchen' });
  const photos = structuredClone(a);
  Object.assign(photos, { id: 's_photos', slug: 'photos', name: 'Photos' });
  const hall = structuredClone(a);
  Object.assign(hall, { id: 's_hall', slug: 'hall', name: 'Hall' });
  c.screens = [a, photos, hall];
  c.defaultScreen = 's_kitchen';
  c.carousels = { items: [{ id: 'v_loop', slug: 'loop', name: 'Loop', enabled: true, steps: [{ screenId: 's_kitchen', seconds: 30 }, { screenId: 's_hall', seconds: 30 }], schedule: [] }] };
  c.calendar.sources = [{ id: 'c_bad', type: 'ics', url: 'http://127.0.0.1:9/private-key.ics', name: 'School', color: '#4ea8de', kind: 'generic', enabled: true, refreshMin: 5 }];
  c.security.displayAccess = 'private';
};

test('each endpoint needs its scope; "all" includes neither the state nor changing what a screen shows; the integration has its own', async () => {
  await withHaServer(async ({ call }) => {
    const show = (headers) => call('POST', '/api/hooks/show', { headers, body: { target: 'kitchen', screen: 'photos' } });
    assert.equal((await call('GET', '/api/hooks/status')).status, 401);
    const all = bearer(['*']);
    assert.deepEqual((await call('GET', '/api/hooks/status', { headers: all })).json, { error: 'scope', scope: 'status' });
    assert.deepEqual((await show(all)).json, { error: 'scope', scope: 'screen' });
    const announce = bearer(['announce']);
    assert.deepEqual((await call('GET', '/api/hooks/status', { headers: announce })).json, { error: 'scope', scope: 'status' });
    assert.deepEqual((await call('POST', '/api/hooks/identify', { headers: announce, body: {} })).json, { error: 'scope', scope: 'commands' });
    assert.equal((await show(bearer(['screen']))).status, 200);
    assert.equal((await call('POST', '/api/hooks/identify', { headers: bearer(['commands']), body: { screens: ['kitchen'] } })).status, 200);
    // what the admin ticks for the integration, and the app gives it, is all that it calls
    const ha = bearer(INTEGRATION_SCOPES);
    assert.equal((await call('GET', '/api/hooks/status', { headers: ha })).status, 200);
    for (const [path, body] of [['show', { target: 'kitchen', screen: null }], ['announce', { title: 'x' }], ['reload', {}], ['identify', {}], ['night', { mode: 'auto' }], ['privacy', { mode: 'off' }]]) {
      assert.equal((await call('POST', `/api/hooks/${path}`, { headers: ha, body })).status, 200, path);
    }
  }, { mut: config });
});

test('status: screens and carousels with their displays, and calendars that fail, with no address or key', async () => {
  await withHaServer(async ({ call }) => {
    const headers = bearer(['status']);
    const key = displayKeyFor('s_kitchen');
    const as = { 'x-marco-key': key };
    await call('GET', '/api/events', { headers: as });
    let st = (await call('GET', '/api/hooks/status', { headers })).json;
    assert.match(st.server.id, /^[0-9a-f-]{36}$/);
    assert.deepEqual(st.targets.map((t) => [t.slug, t.kind, t.online, t.night]), [['kitchen', 'screen', false, null], ['photos', 'screen', false, null], ['hall', 'screen', false, null], ['loop', 'carousel', false, null]]);
    // a display on the kitchen's link, at night
    assert.equal((await call('GET', '/api/display/poll?client=kitchen-tv-1', { headers: as })).status, 200);
    assert.equal((await call('POST', '/api/display/heartbeat', { headers: as, body: { clientId: 'kitchen-tv-1', screen: '', night: true, nightOverride: 'on' } })).status, 200);
    const text = (await call('GET', '/api/hooks/status', { headers })).text;
    st = JSON.parse(text);
    const kitchen = st.targets[0];
    assert.deepEqual([kitchen.online, kitchen.displays, kitchen.night, kitchen.privacy, kitchen.showing, kitchen.current], [true, 1, true, false, null, 's_kitchen']);
    assert.deepEqual(st.calendars.find((c) => c.id === 'c_bad'), { id: 'c_bad', name: 'School', ok: false, lastSuccess: null, problem: 'fetch_failed' });
    for (const secret of ['127.0.0.1', 'private-key', key]) assert.ok(!text.includes(secret), secret);
    // the same install keeps its id
    assert.equal((await call('GET', '/api/hooks/status', { headers })).json.server.id, st.server.id);
  }, { mut: config });
});

test('show: a display bound to a screen gets the other one, still counts as its own, and goes back', async () => {
  await withHaServer(async ({ call, login }) => {
    const headers = bearer(['screen', 'status']);
    const as = { 'x-marco-key': displayKeyFor('s_kitchen') };
    const poll = (cursor = '') => call('GET', `/api/display/poll?client=kitchen-tv-1&cursor=${cursor}`, { headers: as });
    const shown = async (h = as, q = '') => (await call('GET', `/api/display/config${q}`, { headers: h })).json;
    const first = (await poll()).json;
    assert.equal(first.screenId, 's_kitchen');
    const r = await call('POST', '/api/hooks/show', { headers, body: { target: 'kitchen', screen: 's_photos' } });
    assert.deepEqual(r.json, { ok: true, showing: 's_photos', delivered: 1 });
    const after = (await poll(first.cursor)).json;
    // told to load the page again, and by the screen's id too
    assert.ok(after.commands.some((c) => c.type === 'reload'));
    assert.equal(after.screenId, 's_photos');
    assert.equal((await shown()).screenId, 's_photos');
    assert.equal((await poll(after.cursor)).json.screenId, 's_photos');
    const st = (await call('GET', '/api/hooks/status', { headers })).json;
    assert.deepEqual(st.targets.slice(0, 2).map((t) => [t.slug, t.online, t.showing, t.current]), [['kitchen', true, 's_photos', 's_photos'], ['photos', false, null, 's_photos']]);
    // announcements for the kitchen still reach it
    const cookie = await login();
    const sent = await call('POST', '/api/admin/announce', { cookie, body: { title: 'Dinner', screens: ['kitchen'] } });
    assert.equal(sent.json.delivered, 1);
    // no other screen can be read with its link, and the admin's preview shows the kitchen itself
    assert.equal((await shown(as, '?screen=hall')).screenId, 's_photos');
    assert.equal((await shown({ cookie }, '?screen=kitchen')).screenId, 's_kitchen');
    assert.equal(listActivity({ limit: 20 }).items.find((x) => x.type === 'display.show').data.screen, 'photos');
    // back, from the admin
    assert.equal((await call('POST', '/api/admin/displays/show', { cookie, body: { target: 'kitchen', screen: null } })).json.showing, null);
    assert.equal((await shown()).screenId, 's_kitchen');
    assert.equal((await call('POST', '/api/hooks/show', { headers, body: { target: 'kitchen', screen: 'nowhere' } })).status, 400);
    assert.equal((await call('POST', '/api/hooks/show', { headers, body: { target: 'kitchen', screen: 'loop' } })).status, 400);
    assert.equal((await call('POST', '/api/hooks/show', { headers, body: { target: 'nowhere', screen: 'photos' } })).status, 400);
  }, { mut: config });
});

test('show: a carousel stops on one screen and rotates again; a deleted screen is forgotten', async () => {
  await withHaServer(async ({ call }) => {
    const headers = bearer(['screen', 'status']);
    const device = createDevice({ name: 'TV', screenId: 'v_loop' });
    const as = { 'x-marco-key': device.token };
    assert.equal((await call('GET', '/api/display/config', { headers: as })).json.target.kind, 'carousel');
    const show = (screen) => call('POST', '/api/hooks/show', { headers, body: { target: 'loop', screen } });
    assert.equal((await show('photos')).status, 200);
    const c = (await call('GET', '/api/display/config', { headers: as })).json;
    assert.deepEqual([c.screenId, c.target.kind, c.carousel], ['s_photos', 'screen', null]);
    await show('loop');
    assert.equal((await call('GET', '/api/display/config', { headers: as })).json.target.kind, 'carousel');
    await show('photos');
    assert.equal(store.updateConfig((x) => { x.screens = x.screens.filter((s) => s.id !== 's_photos'); }).ok, true);
    pruneShowing(store.getConfig());
    assert.equal(shownInstead(store.getConfig(), 'v_loop'), null);
    assert.equal((await call('GET', '/api/display/config', { headers: as })).json.target.kind, 'carousel');
  }, { mut: config });
});

test('open address: /?screen=kitchen follows it too, and a stream hears both screens', async () => {
  await withHaServer(async ({ call, base }) => {
    const headers = bearer(['screen']);
    await call('POST', '/api/hooks/show', { headers, body: { target: 'kitchen', screen: 'photos' } });
    assert.equal((await call('GET', '/api/display/config?screen=kitchen')).json.screenId, 's_photos');
    assert.equal((await call('GET', '/api/display/config?screen=hall')).json.screenId, 's_hall');
    const ctl = new AbortController();
    const res = await fetch(`${base}/api/stream?screen=kitchen&client=open-tv-0001`, { signal: ctl.signal });
    let got = '';
    (async () => { for await (const x of res.body) got += Buffer.from(x).toString(); })().catch(() => {});
    await until(() => got.includes('event: hello'), 'hello');
    const night = bearer(['commands']);
    for (const screens of [['kitchen'], ['photos']]) assert.equal((await call('POST', '/api/hooks/night', { headers: night, body: { mode: 'on', screens } })).json.delivered, 1);
    ctl.abort();
  }, { mut: (c) => { config(c); c.security.displayAccess = 'open'; } });
});
