// What a touch screen may do through the real app (routes/touch.js): the PIN (wrong, locked out, run out, and the
// routes called without it), private mode from the quick menu, Undo in every order, timers with their permissions,
// and the week's meals.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { canvasDefaults, defaultCanvas, defaultItemStyle } from '../core/canvasCore.js';
import { touchFound } from '../core/homeCore.js';
import { validateConfig } from '../core/validate.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays } from '../displays.js';
import { displayKeyFor, syncDisplayKeys, _resetDisplayAccess } from '../displayAccess.js';
import { _resetFamily } from '../family.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import { _resetPrivacy, applyPrivacy, screenPrivacy } from '../privacy.js';
import { _resetPending } from '../calendarPending.js';
import { getEvents } from '../calendars.js';
import { _resetTimers } from '../timers.js';
import { _resetTouchRates } from '../routes/touch.js';
import { _resetHaRoutes } from '../routes/ha.js';
import { _resetPin, PIN_LOCK_MS, PIN_TRIES } from '../touchPin.js';
import { PIN_UNLOCK_MS } from '../core/touchCore.js';
import { _resetUndo, flushUndo } from '../undo.js';
import { createToken, _resetTokenState } from '../tokens.js';
import { listActivity } from '../activity.js';

const PIN = '4821';
const ALL = { menu: true, hold: true, meals: true, undo: true };

let houses = 1;
async function house(fn, { mut = () => {}, pin = null } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-touch-'));
  const c = defaultConfig();
  // (built event lists are kept by revision, and every house here starts from the same day)
  c.revision = houses++ * 1000 + 1;
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'private';
  Object.assign(c.screens[0].screen, { touch: true, touchEdit: true, touchMore: { ...ALL }, timers: true });
  const hall = defaultScreenProfile({ id: 's_hall', slug: 'hall', name: 'Hall' });
  Object.assign(hall.screen, { touch: true, timers: true });
  const tv = defaultScreenProfile({ id: 's_tv', slug: 'tv', name: 'TV' });
  tv.screen.timers = true;
  c.screens.push(hall, tv);
  const today = localDate(new Date(), c.datetime.timezone);
  c.family.enabled = true;
  c.family.touch = true;
  c.family.members = [{ id: 'm_lu', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null }];
  Object.assign(c.family, { allowRedeemOnScreen: true, rewards: [{ id: 'r_cine', title: 'Cine', icon: '🎬', cost: 3, memberIds: [] }] });
  c.family.meals = { ...c.family.meals, enabled: true, slots: ['lunch', 'dinner'], useTemplate: false, weeks: {} };
  c.localEvents.items = [
    { id: 'l_piano1', title: 'Piano', emoji: '🎻', date: addDays(today, 2), endDate: addDays(today, 2), allDay: false, startTime: '17:00', endTime: '18:00', color: null, location: '', notes: '', repeat: { freq: 'none' }, exceptions: [] },
  ];
  mut(c, today);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  store.initStore(dir);
  for (const reset of [_resetDisplays, _resetDisplayAccess, _resetFamily, _resetFamilyAccess, _resetPrivacy, _resetPending, _resetTimers, _resetTouchRates, _resetHaRoutes, _resetTokenState, _resetLoginLimits, _resetUndo]) reset();
  const clock = { now: 1000 };
  _resetPin(() => clock.now);
  await ensurePassword();
  syncDisplayKeys();
  const server = await new Promise((resolve) => { const s = createApp({ version: '0.0.0', dist: path.join(dir, 'dist') }).listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, headers = {}, cookie = '' } = {}) => {
    const r = await fetch(base + url, { method, headers: { ...headers, ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, code: json?.code, json, text, headers: r.headers, cookies: r.headers.getSetCookie?.() || [] };
  };
  const cookie = (await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } })).cookies.map((x) => x.split(';')[0]).join('; ');
  const admin = (method, url, body) => call(method, `/api/admin${url}`, { body, cookie });
  /** A wall screen with its private link; `pass`: what the PIN gave it. */
  const wall = (screenId) => {
    const me = { pass: '' };
    const headers = () => ({ 'x-marco-key': displayKeyFor(screenId), ...(me.pass ? { 'x-marco-unlock': me.pass } : {}) });
    me.post = (url, body) => call('POST', `/api/display${url}`, { body, headers: headers() });
    me.get = (url) => call('GET', `/api/display${url}`, { headers: headers() });
    me.unlock = async (p = PIN) => { const r = await me.post('/pin', { pin: p }); if (r.json?.pass) me.pass = r.json.pass; return r; };
    return me;
  };
  if (pin) assert.equal((await admin('PUT', '/touch-pin', { pin })).status, 200);
  try {
    await fn({ call, admin, wall, clock, today, kitchen: wall(store.getConfig().screens[0].id), hall: wall('s_hall'), tv: wall('s_tv') });
  } finally {
    _resetUndo();
    _resetPin();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const titles = async (day) => (await getEvents({ from: day, to: day })).events.map((e) => `${e.start.slice(11, 16)} ${e.title}`);
const eventOn = async (day) => (await getEvents({ from: day, to: day })).events[0];
const asks = (list, pin = PIN) => ({ pin, mut: (c) => { c.security.pinFor = list; } });

test('config: what is off is not stored, a screen that is gone leaves the menu, and nothing without touch', () => {
  const c = defaultConfig();
  const before = JSON.stringify(validateConfig(c).value);
  const at = (screen, more = {}) => { const x = structuredClone(c); Object.assign(x.screens[0].screen, screen); Object.assign(x, more); return validateConfig(x); };
  assert.equal(JSON.stringify(at({ touchMore: { menu: false, hold: false }, timers: false }).value), before);
  assert.equal(at({ touchMore: { menu: true } }).value.screens[0].screen.touchMore, undefined, 'without touch');
  assert.deepEqual(at({ touch: true, touchMore: { menu: true, meals: true, screens: ['s_gone', c.screens[0].id], other: 1 } }).value.screens[0].screen.touchMore, { menu: true, meals: true });
  assert.equal(at({ touch: true, touchMore: { menu: 'yes' } }).ok, false);
  assert.deepEqual(at({}, { security: { ...c.security, pinFor: ['ha', 'nonsense', 'events'] } }).value.security.pinFor, ['events', 'ha']);
});

test('PIN: the routes called directly ask for it; the right one opens this screen only, for five minutes', async () => {
  await house(async ({ kitchen, hall, call, clock, today, admin }) => {
    const day = addDays(today, 2);
    const e = await eventOn(day);
    const del = { id: e.id, start: e.start, scope: 'one' };
    const refused = async (who) => {
      for (const [url, body] of [['/calendar/delete', del], ['/calendar/update', { ...del, draft: { startTime: '19:00', endTime: '20:00' } }], ['/calendar/delete', { ...del, hold: true }], ['/redeem', { rewardId: 'r_cine', memberId: 'm_lu' }], ['/privacy', { mode: 'on' }]]) {
        const r = await who.post(url, body);
        assert.deepEqual([r.status, r.code], [403, 'pin_required'], url);
      }
    };
    await refused(kitchen);
    // a made up pass, and the pass of another screen
    kitchen.pass = 'up_AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';
    await refused(kitchen);
    assert.equal((await hall.unlock()).status, 200);
    kitchen.pass = hall.pass;
    await refused(kitchen);
    // adding is not changing: it does not ask
    assert.equal((await kitchen.post('/calendar/create', { calendar: 'local', draft: { title: 'Nuevo', date: day, allDay: true } })).status, 200);
    kitchen.pass = '';
    assert.equal((await kitchen.unlock()).json.seconds, 300);
    clock.now += PIN_UNLOCK_MS - 1;
    assert.notEqual((await kitchen.post('/calendar/update', { ...del, draft: { startTime: '19:00', endTime: '20:00' } })).code, 'pin_required');
    clock.now += 2;
    assert.equal((await kitchen.post('/calendar/delete', del)).code, 'pin_required', 'five minutes are over, however much it was used');
    // locked by hand
    await kitchen.unlock();
    await kitchen.post('/pin', { lock: true });
    assert.equal((await kitchen.post('/calendar/delete', del)).code, 'pin_required');
    // a new PIN locks every screen; without one nothing asks
    await kitchen.unlock();
    await admin('PUT', '/touch-pin', { pin: '000000' });
    assert.equal((await kitchen.post('/calendar/delete', del)).code, 'pin_required');
    const cfg = (await kitchen.get('/config')).json;
    assert.deepEqual(cfg.pin, { for: ['events', 'redeem', 'private', 'menu'], length: 6 });
    // it is nowhere to be read: not in the config, the export or the display's answer
    for (const r of [await admin('GET', '/config'), await admin('GET', '/config/export'), await admin('GET', '/touch-pin'), await kitchen.get('/config')]) assert.ok(!/scrypt|touchPin/.test(r.text), r.text.slice(0, 80));
    assert.equal((await call('GET', '/api/admin/touch-pin')).status, 401);
    assert.equal((await kitchen.get('/../admin/touch-pin')).status, 401);
    await admin('DELETE', '/touch-pin');
    const now = (await getEvents({ from: day, to: day })).events.find((x) => x.title === 'Piano');
    assert.equal((await kitchen.post('/calendar/delete', { id: now.id, start: now.start, scope: 'one' })).status, 200);
    assert.equal((await kitchen.get('/config')).json.pin, undefined);
  }, asks(['events', 'redeem', 'private', 'menu']));
});

test('PIN: wrong ones lock the screen out, the right one too while it lasts, longer each time; other screens go on', async () => {
  await house(async ({ kitchen, hall, clock }) => {
    for (let i = 1; i < PIN_TRIES; i++) {
      const r = await kitchen.unlock('0000');
      assert.deepEqual([r.status, r.code, r.json.left], [403, 'wrong_pin', PIN_TRIES - i]);
    }
    const last = await kitchen.unlock('0000');
    assert.deepEqual([last.status, last.code, last.json.seconds, last.headers.get('retry-after')], [429, 'pin_locked', 60, '60']);
    assert.equal((await kitchen.unlock()).code, 'pin_locked', 'even the right one');
    assert.equal((await hall.unlock()).status, 200);
    clock.now += PIN_LOCK_MS + 1;
    assert.equal((await kitchen.unlock('0000')).json.seconds, 120, 'one wrong try after the wait');
    clock.now += 2 * PIN_LOCK_MS + 1;
    assert.equal((await kitchen.unlock()).status, 200);
    assert.equal((await kitchen.unlock('0000')).json.left, PIN_TRIES - 1, 'the right one starts the count again');
    assert.equal(listActivity({ type: 'pin.locked' }).items.length, 1);
    assert.ok(!JSON.stringify(listActivity({}).items).includes(PIN));
  }, asks(['events']));
});

test('PIN: many tries at once get no more than one after another', async () => {
  await house(async ({ kitchen }) => {
    const rs = await Promise.all(Array.from({ length: 12 }, (_, i) => kitchen.post('/pin', { pin: String(1000 + i) })));
    assert.equal(rs.filter((r) => r.code === 'wrong_pin').length, PIN_TRIES - 1);
    assert.equal(rs.filter((r) => r.code === 'pin_locked').length, 12 - PIN_TRIES + 1);
    assert.equal((await kitchen.unlock()).code, 'pin_locked');
  }, asks(['events']));
});

test('PIN: the admin sets 4 to 6 digits, nothing else', async () => {
  await house(async ({ admin }) => {
    for (const pin of ['123', '1234567', '12a4', 1234, '', null, '١٢٣٤']) assert.equal((await admin('PUT', '/touch-pin', { pin })).status, 400, String(pin));
    assert.deepEqual((await admin('GET', '/touch-pin')).json, { set: false, length: null, setAt: null });
  });
});

test('PIN: Home Assistant controls', async () => {
  await house(async ({ kitchen }) => {
    const act = () => kitchen.post('/ha/action', { item: 'cv_luz00001', slot: 0, control: 'toggle', seq: 1 });
    assert.deepEqual([(await act()).status, (await act()).code ?? (await act()).json.error], [403, 'pin_required']);
    await kitchen.unlock();
    assert.notEqual((await act()).json.error, 'pin_required');
  }, {
    pin: PIN,
    mut: (c) => {
      c.security.pinFor = ['ha'];
      Object.assign(c.homeassistant, { enabled: true, url: 'http://127.0.0.1:9' });
      Object.assign(c.screens[0], { layout: { ...c.screens[0].layout, preset: 'canvas' }, canvas: { ...defaultCanvas(), touch: true, items: [{ id: 'cv_luz00001', kind: 'ha.light', pos: { zone: 'main', x: 0, y: 0, size: 's' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.light'), entity: 'light.kitchen', interactive: true } }] } });
    },
  });
});

test('private mode from the quick menu: this screen only, for one or three hours or until turned off', async () => {
  await house(async ({ kitchen, hall, admin }) => {
    const cfg = store.getConfig();
    const state = () => screenPrivacy(store.getConfig(), store.getConfig().screens[0]);
    assert.equal((await kitchen.post('/privacy', { mode: 'on', hours: 3 })).status, 200);
    const h = (Date.parse(state().until) - Date.now()) / 3600_000;
    assert.ok(state().active && h > 2.9 && h <= 3, String(h));
    assert.equal(screenPrivacy(store.getConfig(), store.getConfig().screens[1]).active, false);
    assert.equal((await kitchen.post('/privacy', { mode: 'on', hours: 50 })).status, 400);
    assert.equal((await hall.post('/privacy', { mode: 'on' })).status, 403, 'its quick menu is off');
    // what is shown nowhere cannot be changed either
    assert.equal((await kitchen.post('/meal', { date: localDate(new Date(), cfg.datetime.timezone), slot: 'lunch', text: 'x' })).status, 403);
    // with the PIN for private mode, going private is free and nothing changes it after that
    await admin('PUT', '/touch-pin', { pin: PIN });
    store.updateConfig((c) => { c.security.pinFor = ['private']; });
    applyPrivacy({ mode: 'off', screenIds: [cfg.screens[0].id] });
    assert.equal((await kitchen.post('/privacy', { mode: 'on' })).status, 200);
    for (const body of [{ mode: 'off' }, { mode: 'on', hours: 1 }, { mode: 'on', hours: 3 }, { mode: 'on' }]) assert.equal((await kitchen.post('/privacy', body)).code, 'pin_required', JSON.stringify(body));
    assert.deepEqual([state().active, state().until], [true, null], 'it does not end by itself in an hour');
    // the same while a schedule makes it private
    applyPrivacy({ mode: 'off', screenIds: [cfg.screens[0].id] });
    store.updateConfig((c) => { c.screens[0].privacy = { ...c.screens[0].privacy, schedule: [['00:00', '12:00'], ['12:00', '00:00']].map(([from, to], i) => ({ id: `pv_half000${i}`, enabled: true, days: [], from, to })) }; });
    applyPrivacy({ mode: 'on', end: new Date(Date.now() + 1000).toISOString(), screenIds: [cfg.screens[0].id] });
    assert.equal(state().active, true);
    assert.equal((await kitchen.post('/privacy', { mode: 'on', hours: 1 })).code, 'pin_required');
    store.updateConfig((c) => { c.screens[0].privacy.schedule = []; });
    applyPrivacy({ mode: 'on', screenIds: [cfg.screens[0].id] });
    await kitchen.unlock();
    assert.equal((await kitchen.post('/privacy', { mode: 'on', hours: 1 })).status, 200);
    assert.equal((await kitchen.post('/privacy', { mode: 'off' })).status, 200);
    assert.equal(state().active, false);
  });
});

test('private mode from the quick menu of a carousel: all its screens, and no other', async () => {
  await house(async ({ wall }) => {
    const car = wall('v_car000001');
    const on = () => store.getConfig().screens.filter((s) => screenPrivacy(store.getConfig(), s).active).map((s) => s.id);
    const main = store.getConfig().screens[0].id;
    assert.equal((await car.post(`/privacy?screen=${main}`, { mode: 'on', hours: 1 })).status, 200);
    assert.deepEqual(on(), [main, 's_tv', 's_off']);
    assert.deepEqual(listActivity({ type: 'privacy.changed' }).items[0].data.active.length, 3);
    assert.equal((await car.post(`/privacy?screen=${main}`, { mode: 'off' })).status, 200);
    assert.deepEqual(on(), []);
  }, { mut: (c) => {
    c.screens.push(defaultScreenProfile({ id: 's_off', slug: 'off', name: 'Off' }));
    c.carousels.items = [{ id: 'v_car000001', name: 'Vuelta', slug: 'vuelta', enabled: true, steps: [{ screenId: c.screens[0].id, seconds: 60 }, { screenId: 's_tv', seconds: 60 }], offScreenId: 's_off' }];
  } });
});

test('an event moved to another day can be changed again while the move can still be undone', async () => {
  await house(async ({ call, kitchen, today }) => {
    const [d2, d3, d4] = [2, 3, 4].map((n) => addDays(today, n));
    const move = async (from, to, scope) => {
      const e = await eventOn(from);
      const read = await kitchen.get(`/calendar/event?id=${encodeURIComponent(e.id)}&start=${encodeURIComponent(e.start)}`);
      assert.equal(read.status, 200, `${from}: ${read.text}`);
      const r = await kitchen.post('/calendar/update', { id: e.id, start: e.start, scope, draft: { date: to }, hold: true });
      assert.ok(r.json.undo, r.text);
      return r.json.undo;
    };
    const first = await move(d2, d3, 'one');
    const shown = (await call('GET', `/api/events?from=${d3}&to=${d3}`, { headers: { 'x-marco-key': displayKeyFor(store.getConfig().screens[0].id) } })).json.events[0];
    assert.equal(shown.edit, 'single', 'the screen offers to change it');
    // (what a screen does: the first is final before the second goes)
    const second = await eventOn(d3);
    assert.equal((await kitchen.post('/undo', { id: first, commit: true })).status, 200);
    assert.equal((await kitchen.get(`/calendar/event?id=${encodeURIComponent(second.id)}&start=${encodeURIComponent(second.start)}`)).status, 200, 'the same event once it was made');
    await kitchen.post('/undo', { id: await move(d3, d4, 'one'), commit: true });
    assert.equal(store.getConfig().localEvents.items[0].date, d4);
    // every day of a series says which one it is
    store.updateConfig((c) => { c.localEvents.items[0].repeat = { freq: 'weekly', interval: 1, until: null, weekdays: [0, 1, 2, 3, 4, 5, 6] }; });
    const e = await eventOn(addDays(today, 5));
    await kitchen.post('/calendar/update', { id: e.id, start: e.start, scope: 'all', draft: { date: addDays(today, 3) }, hold: true });
    const day = await eventOn(addDays(today, 6));
    const read = await kitchen.get(`/calendar/event?id=${encodeURIComponent(day.id)}&start=${encodeURIComponent(day.start)}`);
    assert.equal(read.json.one.date, addDays(today, 6), read.text);
  });
});

test('undo of a move: every screen sees it at once, undoing never reaches the calendar, and it happens once', async () => {
  await house(async ({ kitchen, hall, today }) => {
    const [d2, d4] = [addDays(today, 2), addDays(today, 4)];
    const stored = () => store.getConfig().localEvents.items[0].date;
    const move = async (to) => {
      const e = await eventOn(stored());
      return (await kitchen.post('/calendar/update', { id: e.id, start: e.start, scope: 'one', draft: { date: to }, hold: true })).json;
    };
    const first = await move(d4);
    assert.ok(first.undo, JSON.stringify(first));
    assert.equal((await eventOn(d4)).emoji, '🎻', 'it keeps its looks while it can be undone');
    assert.deepEqual([await titles(d2), await titles(d4), stored()], [[], ['17:00 Piano'], d2]);
    assert.equal((await hall.post('/undo', { id: first.undo })).code, 'not_found', 'only the screen that did it');
    // two taps on Undo, and a commit that arrives late
    const both = await Promise.all([kitchen.post('/undo', { id: first.undo }), kitchen.post('/undo', { id: first.undo })]);
    assert.deepEqual(both.map((r) => r.status), [200, 200]);
    assert.equal((await kitchen.post('/undo', { id: first.undo, commit: true })).code, 'not_found');
    assert.deepEqual([await titles(d2), await titles(d4), stored()], [['17:00 Piano'], [], d2]);
    // the other way round: the time is up first
    const second = await move(d4);
    const done = await Promise.all([kitchen.post('/undo', { id: second.undo, commit: true }), kitchen.post('/undo', { id: second.undo, commit: true })]);
    assert.deepEqual(done.map((r) => r.status), [200, 200]);
    assert.equal((await kitchen.post('/undo', { id: second.undo })).code, 'too_late');
    assert.deepEqual([await titles(d2), await titles(d4), stored()], [[], ['17:00 Piano'], d4]);
    assert.equal(listActivity({ type: 'calendar' }).items.filter((a) => a.data.action === 'updated').length, 1);
    // the server stops with one held: it is made, not lost
    await move(d2);
    await flushUndo();
    assert.equal(stored(), d2);
  });
});

test('undo of a delete, and one that changed meanwhile is not deleted', async () => {
  await house(async ({ kitchen, today }) => {
    const day = addDays(today, 2);
    const e = await eventOn(day);
    const v = (await kitchen.get(`/calendar/event?id=${encodeURIComponent(e.id)}&start=${encodeURIComponent(e.start)}`)).json.v;
    const del = async () => (await kitchen.post('/calendar/delete', { id: e.id, start: e.start, scope: 'one', v, hold: true })).json;
    const a = await del();
    assert.deepEqual(await titles(day), []);
    await kitchen.post('/undo', { id: a.undo });
    assert.deepEqual(await titles(day), ['17:00 Piano']);
    const b = await del();
    store.updateConfig((c) => { c.localEvents.items[0].title = 'Piano con Ana'; });
    const r = await kitchen.post('/undo', { id: b.undo, commit: true });
    assert.deepEqual([r.status, r.code], [409, 'conflict']);
    assert.deepEqual(await titles(day), ['17:00 Piano con Ana']);
  });
});

test('undo of a reward gives the stars back once', async () => {
  await house(async ({ kitchen, admin }) => {
    await admin('POST', '/family/adjust', { memberId: 'm_lu', delta: 5 });
    const balance = async () => (await kitchen.get('/family')).json.members.find((m) => m.id === 'm_lu').points;
    const had = await balance();
    const r = await kitchen.post('/redeem', { rewardId: 'r_cine', memberId: 'm_lu' });
    assert.equal(r.status, 200, r.text);
    assert.equal(await balance(), had - 3);
    await Promise.all([kitchen.post('/undo', { id: r.json.undo }), kitchen.post('/undo', { id: r.json.undo })]);
    assert.equal(await balance(), had);
  });
});

test('meals: changed from the screen, offered again, taken back; not a screen without the switch', async () => {
  await house(async ({ kitchen, hall, today }) => {
    const put = (text, date = today, slot = 'lunch') => kitchen.post('/meal', { date, slot, text });
    const lunch = async (date = today) => (await kitchen.get('/family')).json.meals.days.find((d) => d.date === date)?.meals.lunch ?? '';
    assert.equal((await kitchen.get('/family')).json.meals.edit, true);
    assert.equal((await hall.get('/family')).json.meals.edit, undefined);
    assert.equal((await put('Lentejas\n<b>')).status, 200);
    assert.equal(await lunch(), 'Lentejas <b>');
    const next = await put('Paella');
    assert.deepEqual((await kitchen.get('/meal?slot=lunch')).json.items, ['Paella']);
    assert.equal((await kitchen.post('/undo', { id: next.json.undo })).status, 200);
    assert.equal(await lunch(), 'Lentejas <b>');
    // changed again meanwhile: the late undo leaves it
    const mine = await put('Sopa');
    await put('Tortilla');
    assert.equal((await kitchen.post('/undo', { id: mine.json.undo })).code, 'too_late');
    assert.equal(await lunch(), 'Tortilla');
    assert.equal((await put('')).status, 200);
    assert.equal(await lunch(), '');
    for (const [args, code] of [[['x', addDays(today, 60)], 'bad_date'], [['x', 'mañana'], 'bad_date'], [['x', today, 'snack'], 'meals_off']]) assert.equal((await put(...args)).code, code);
    assert.equal((await hall.post('/meal', { date: today, slot: 'lunch', text: 'x' })).status, 403);
    assert.equal((await hall.get('/meal?slot=lunch')).status, 403);
  });
});

test('timers: two screens and a phone share them; a TV only shows them; a private screen hides what they are for', async () => {
  await house(async ({ kitchen, hall, tv, admin, call }) => {
    const id = 'tm_pasta0001';
    assert.equal((await kitchen.post('/timers', { ops: [{ op: 'start', id, ms: 600_000, name: 'Pasta' }] })).json.state.items.length, 1);
    assert.equal((await hall.get('/timers')).json.items[0].name, 'Pasta');
    assert.equal((await tv.get('/timers')).json.items[0].name, 'Pasta');
    assert.equal((await tv.post('/timers', { ops: [{ op: 'stop', id }] })).status, 403, 'no touch, no changes');
    applyPrivacy({ mode: 'on', end: null, screenIds: ['s_hall'] });
    assert.equal((await hall.get('/timers')).json.items[0].name, '');
    assert.equal((await hall.post('/timers', { ops: [{ op: 'pause', id }] })).status, 200, 'the stove does not wait for privacy');
    assert.ok((await kitchen.get('/timers')).json.items[0].left > 0);
    store.updateConfig((c) => { delete c.screens[2].screen.timers; });
    assert.equal((await tv.get('/timers')).status, 404);
    for (const ops of [[], 'x', Array(31).fill({ op: 'stop', id })]) assert.equal((await kitchen.post('/timers', { ops })).status, 400);
    // a person's phone stops it
    const link = (await admin('POST', '/family-access', { name: 'Ana', perms: {} })).json.link.path.slice('/my/'.length).replace(/\?.*$/, '');
    const { token } = (await call('POST', '/api/member/redeem', { body: { link } })).json;
    assert.equal((await call('POST', '/api/member/timers', { body: { ops: [{ op: 'stop', id }] }, headers: { 'x-member-token': token } })).json.state.items.length, 0);
    assert.equal((await call('GET', '/api/member/timers')).status, 401);
    assert.deepEqual((await kitchen.get('/timers')).json.items, []);
    // no screen of the house uses them any more: the phone says nothing of them
    store.updateConfig((c) => { for (const s of c.screens) delete s.screen.timers; });
    assert.equal((await call('GET', '/api/member/timers', { headers: { 'x-member-token': token } })).json.off, true);
  });
});

test('timers of a phone: without the permission to send messages they start without its words; the family page names them', async () => {
  await house(async ({ kitchen, admin, call }) => {
    const phone = async (perms) => {
      const link = (await admin('POST', '/family-access', { name: 'Ana', perms })).json.link.path.slice('/my/'.length).replace(/\?.*$/, '');
      const { token } = (await call('POST', '/api/member/redeem', { body: { link } })).json;
      return (id) => call('POST', '/api/member/timers', { body: { ops: [{ op: 'start', id, ms: 60_000, name: 'Hola a todos' }] }, headers: { 'x-member-token': token } });
    };
    assert.equal((await (await phone({ todo: true, lists: true, events: true }))('tm_nowords01')).status, 200);
    assert.equal((await (await phone({ message: true }))('tm_words0001')).status, 200);
    const key = (await admin('POST', '/family/link', {})).json.link.path.slice('/f/'.length);
    await call('POST', '/api/family/timers', { body: { ops: [{ op: 'start', id: 'tm_family001', ms: 60_000, name: 'Pasta' }] }, headers: { 'x-family-key': key } });
    assert.deepEqual((await kitchen.get('/timers')).json.items.map((t) => [t.id, t.name]), [['tm_nowords01', ''], ['tm_words0001', 'Hola a todos'], ['tm_family001', 'Pasta']]);
  });
});

test('hooks: timers by name with the timers scope only', async () => {
  await house(async ({ call }) => {
    const key = createToken('HA', { scopes: ['timers'] }).token;
    const other = createToken('Otro', { scopes: ['announce'] }).token;
    const hook = (method, body, t = key) => call(method, '/api/hooks/timers', { body, headers: { authorization: `Bearer ${t}` } });
    assert.equal((await hook('POST', { minutes: 5 }, other)).status, 403);
    assert.deepEqual((await hook('GET')).json, { count: 0, ringing: 0, next: null, timers: [] });
    assert.equal((await hook('POST', { minutes: 8, name: 'Jamón' })).json.timer.seconds, 480);
    await hook('POST', { seconds: 90 });
    assert.equal((await hook('GET')).json.next.seconds, 90);
    assert.equal((await hook('POST', { action: 'stop' })).status, 404, 'two: which one?');
    assert.equal((await hook('POST', { action: 'add', name: 'jamon', minutes: 1 })).json.timers.find((t) => t.name).seconds, 540);
    assert.equal((await hook('POST', { action: 'stop', all: true })).json.timers.length, 0);
    for (const body of [{}, { minutes: -1 }, { minutes: 'x' }, { minutes: 5000 }, { action: 'boom' }]) assert.equal((await hook('POST', body)).status, 400, JSON.stringify(body));
  });
});

test('a screen that takes fingers with its touch off is asked about once, until the owner says no', async () => {
  await house(async ({ admin, call }) => {
    const beat = (screenId, clientId, touch) => call('POST', '/api/display/heartbeat', { body: { clientId, screen: screenId, touch }, headers: { 'x-marco-key': displayKeyFor(screenId) } });
    const found = async () => touchFound(store.getConfig(), (await admin('GET', '/displays')).json.displays).map((x) => x.id);
    await beat('s_tv', 'kiosk-tv-1', { points: 0, used: false });
    assert.deepEqual(await found(), [], 'a TV');
    // (a panel whose browser says it takes none, touched all the same)
    await beat('s_tv', 'kiosk-tv-1', { points: 0, used: true });
    assert.deepEqual(await found(), ['s_tv']);
    await beat('s_tv', 'kiosk-tv-1', { points: 0, used: false });
    assert.deepEqual(await found(), ['s_tv'], 'a reload does not forget it');
    await beat('s_hall', 'kiosk-hall-1', { points: 10, used: true });
    assert.deepEqual(await found(), ['s_tv'], 'its touch is on already');
    await beat('s_tv', 'kiosk-tv-1', 'nonsense');
    assert.deepEqual(await found(), [], 'an old display says nothing');
    await beat('s_tv', 'kiosk-tv-1', { points: 5, used: false });
    store.updateConfig((c) => { c.admin = { noTouchAsk: ['s_tv'] }; });
    assert.deepEqual(validateConfig(store.getConfig()).value.admin, { noTouchAsk: ['s_tv'] });
    assert.deepEqual(await found(), []);
  });
});
