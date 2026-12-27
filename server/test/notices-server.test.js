// Weather warnings, reminders and the watch on the server: what is asked of whom, what the screens are told, what is
// remembered across a restart, and the admin routes. Real answers cut short: fixtures/notices.
import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { fixture } from './helpers.js';
import * as store from '../store.js';
import { _resetAnnouncements, activeFor, listAnnouncements } from '../announce.js';
import { _resetNoticeState, noticeState } from '../noticeState.js';
import { displayWarnings, setWarningsFetch, tickWarnings, warningsStatus } from '../warnings.js';
import { airAt, setAirFetch } from '../air.js';
import { leaveStatus, setRemindersDeps, tickReminders } from '../reminders.js';
import { saveWebhook, setWatchDeps, testWatch, tickWatch, watchStatus } from '../watch.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { ensurePassword, hashPassword, sessionMiddleware, startSession } from '../auth.js';
import { noticesAdminRouter } from '../routes/notices.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
const T = (s) => Date.parse(s);
const fx = (n) => fixture(`notices/${n}`);
let dir;

/** A fresh data folder with these `notices`; `fn` changes the rest of the config. */
function setup(notices, fn = () => {}) {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-notices-'));
  store.initStore(dir);
  _resetAnnouncements();
  _resetNoticeState();
  const c = structuredClone(store.getConfig());
  c.datetime.timezone = 'Europe/Lisbon';
  Object.assign(c.weather, { lat: 42.24, lon: 3.1, locationName: 'Roses' });
  c.screens[0].screen.language = 'es';
  if (notices) c.notices = notices;
  fn(c);
  const r = store.saveConfig(c, { backup: false });
  assert.deepEqual(r.errors ?? [], []);
  return store.getConfig();
}
const screen = () => store.getConfig().screens[0].id;
const said = () => listAnnouncements().active.map((a) => a.title);

beforeEach(() => { _resetPrivacy(); });
after(() => { setWarningsFetch(null); setAirFetch(null); setRemindersDeps(); setWatchDeps(); });

// ---- warnings

function source() {
  const calls = [];
  const s = { calls, fail: false, xml: fx('meteoalarm-spain.xml') };
  s.ask = async (url, { accept }) => {
    calls.push(url);
    // as the real one: 406 to application/atom+xml and application/cap+xml
    assert.equal(accept, '*/*');
    if (s.fail) throw Object.assign(new Error('down'), { code: 'http_503' });
    return { status: 200, etag: '', text: url.includes('/api/v1/warnings/') ? fx('meteoalarm-spain-cap.xml') : s.xml };
  };
  return s;
}

test('warnings: nothing is asked while nobody uses them', async () => {
  setup(null);
  const s = source();
  setWarningsFetch(s.ask);
  await tickWarnings();
  assert.equal(await displayWarnings('es'), null);
  assert.equal((await warningsStatus('es')).source.id, 'meteoalarm');
  assert.deepEqual(s.calls, []);
});

test('warnings: one request for everybody, announced once, not again after a restart, again when red', async () => {
  setup({ warnings: { enabled: true, areas: ['emma:ES890'] } });
  let now = T('2026-12-27T12:00:00Z');
  const s = source();
  setWarningsFetch(s.ask, () => now);
  const [a, b] = await Promise.all([displayWarnings('es'), displayWarnings('en')]);
  assert.equal(s.calls.filter((u) => u.includes('atom')).length, 1);
  assert.equal(a.pill, true);
  assert.deepEqual(a.items.map((x) => x.level), ['orange', 'yellow']);
  assert.match(a.items[0].text, /^Viento del norte/);
  assert.notEqual(a.items[0].event, b.items[0].event);
  assert.ok(!JSON.stringify(a).includes('feeds.meteoalarm.org'));
  await tickWarnings();
  await tickWarnings();
  assert.equal(said().length, 1);
  assert.equal(said()[0], 'Aviso naranja: costa y mar');
  // restart: only the files remain
  _resetNoticeState();
  setWarningsFetch(s.ask, () => now);
  now += MIN;
  await tickWarnings();
  assert.equal(said().length, 1);
  s.xml = s.xml.replace('<title>Orange Coastal', '<title>Red Coastal');
  now += 10 * MIN;
  await tickWarnings();
  const red = listAnnouncements().active.find((x) => x.style === 'urgent');
  assert.ok(red, 'the red one');
  // the source goes away: what was read stays until it ends
  s.fail = true;
  now += 10 * MIN;
  assert.equal((await displayWarnings('es')).items[0].level, 'red');
  now = T('2026-12-30T12:00:00Z');
  assert.deepEqual((await displayWarnings('es')).items, []);
});

test('air: one request an hour for a place, the old answer while it fails, null when too old', async () => {
  let now = T('2026-12-27T10:30:00Z');
  let calls = 0;
  let fail = false;
  setAirFetch(async () => { calls++; if (fail) throw new Error('down'); return { status: 200, text: fx('air-lisbon.json') }; }, () => now);
  const at = () => airAt({ lat: 38.7223, lon: -9.1393 }, 'Europe/Lisbon');
  await Promise.all([at(), at()]);
  await at();
  assert.equal(calls, 1);
  fail = true;
  now += 61 * MIN;
  await at();
  assert.equal((await at()).eu, 26);
  now += 13 * HOUR;
  await at();
  assert.equal(await at(), null);
});

// ---- reminders

const dentist = { id: 'e1', itemId: 'e1', sourceId: 'cal', title: 'Dentista', start: '2026-05-04T15:30:00.000Z', end: '2026-05-04T16:00:00.000Z', allDay: false, location: 'Clínica Sonrisa', emoji: '🦷' };
const START = T(dentist.start);
const withCal = (c) => { c.calendar.sources = [{ id: 'cal', type: 'ics', name: 'Casa', url: 'https://x.example/a.ics', color: '#ff0000', enabled: true }]; };

test('reminders: on the screen quietly, once, also after a restart; off = the calendars are not even read', async () => {
  setup(null, withCal);
  let now = START - 15 * MIN;
  let reads = 0;
  const deps = { now: () => now, events: async () => { reads++; return { detailed: [dentist, { ...dentist, id: 'd', title: 'Fiesta', allDay: true }] }; } };
  setRemindersDeps(deps);
  await tickReminders();
  assert.equal(reads, 0);
  setup({ reminders: { enabled: true, minutes: [5, 15] } }, withCal);
  assert.equal(await tickReminders(), START - 5 * MIN);
  const [a] = activeFor(screen());
  assert.equal(a.title, 'En 15 minutos: Dentista');
  assert.equal(a.look, 'quiet');
  assert.deepEqual(a.event, { title: 'Dentista', at: dentist.start });
  assert.ok(!JSON.stringify(a).includes('Sonrisa'));
  _resetNoticeState();
  now += MIN;
  await tickReminders();
  assert.equal(listAnnouncements().active.length, 1);
});

test('reminders: a private screen gets none, and loses the ones it had', async () => {
  setup({ reminders: { enabled: true } }, withCal);
  setRemindersDeps({ now: () => START - 15 * MIN, events: async () => ({ detailed: [dentist] }) });
  await tickReminders();
  assert.equal(activeFor(screen()).length, 1);
  applyPrivacy({ mode: 'on', screenIds: [screen()] });
  assert.deepEqual(activeFor(screen()), []);
  setup({ reminders: { enabled: true } }, withCal);
  applyPrivacy({ mode: 'on', screenIds: [screen()] });
  await tickReminders();
  assert.equal(listAnnouncements().active.length, 0);
});

test('leave: asked a few times, within the day\'s limit, and said once with the time', async () => {
  setup({ reminders: { enabled: true, minutes: [0], leave: { enabled: true, origin: 'Rua A 1, Lisboa', perDay: 10 } } }, withCal);
  let now;
  const asked = [];
  const many = Array.from({ length: 14 }, (_, i) => ({ ...dentist, id: `m${i}`, itemId: `m${i}`, title: `Cita ${i}` }));
  let list = [dentist];
  setRemindersDeps({ now: () => now, events: async () => ({ detailed: list }), trip: async (q) => { asked.push(q); return { asked: true, seconds: 20 * 60 }; } });
  for (now = START - 5 * HOUR; now < START; now += MIN) await tickReminders();
  assert.ok(asked.length >= 2 && asked.length <= 4, String(asked.length));
  assert.equal(asked[0].destination, 'Clínica Sonrisa, Roses');
  const leave = listAnnouncements().active.filter((a) => a.event?.leaveAt);
  assert.equal(leave.length, 1);
  assert.equal(leave[0].event.leaveAt, new Date(START - 25 * MIN).toISOString());
  assert.ok(!JSON.stringify(leave[0]).includes('Rua A'), 'the home address stays on the server');
  asked.length = 0;
  list = many;
  now = START - 3 * HOUR;
  _resetNoticeState();
  fs.rmSync(store.paths.notices, { force: true });
  await tickReminders();
  assert.equal(asked.length, 10);
  assert.equal(leaveStatus().asksToday, 10);
});

// ---- the watch

const WATCH = { watch: { screens: { enabled: true, hours: 'always', minutes: 5 }, webhook: true } };
const addKitchen = (c) => { c.screens.push({ ...structuredClone(c.screens[0]), id: 's_kit', name: 'Cocina', slug: 'cocina' }); };

test('watch: told on the other screens and to the webhook, signed; retried, also after a restart; then given up', async () => {
  setup(WATCH, addKitchen);
  const { secret } = saveWebhook('https://hook.example/marco?token=abc');
  let now = T('2026-06-10T12:00:00Z');
  const t0 = now;
  let status = 503;
  const sent = [];
  let online = true;
  const deps = () => ({
    now: () => now,
    displays: () => [{ screenId: screen(), connected: true, lastSeen: new Date(now).toISOString() }, { screenId: 's_kit', connected: online, lastSeen: new Date(online ? now : t0).toISOString() }],
    sources: () => [],
    post: async (url, o) => { sent.push({ url, ...o }); return { status }; },
  });
  setWatchDeps(deps());
  await tickWatch();
  online = false;
  const run = async (min) => { for (let i = 0; i < min; i++) { now += MIN; await tickWatch(); } };
  await run(7);
  assert.equal(sent.length >= 1, true);
  assert.equal(activeFor(screen()).length, 1);
  assert.equal(activeFor('s_kit').length, 0, 'not on the one that is away');
  const { url, headers, body, guard, redirect } = sent[0];
  assert.equal(url, 'https://hook.example/marco?token=abc');
  assert.deepEqual([guard, redirect], [true, 'error']);
  const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(headers['x-marco-signature']);
  assert.equal(v1, crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex'));
  const p = JSON.parse(body);
  assert.deepEqual([p.event, p.subjects[0].name], ['screen.offline', 'Cocina']);
  // a restart in the middle: it is tried again, the same message
  _resetNoticeState();
  setWatchDeps(deps());
  await run(5 * 60);
  assert.equal(sent.length, 5, 'one try and four more');
  assert.equal(new Set(sent.map((x) => JSON.parse(x.body).id)).size, 1);
  assert.equal(watchStatus().waiting, 0);
  // back
  status = 204;
  online = true;
  await run(5);
  assert.deepEqual(sent.slice(5).map((x) => JSON.parse(x.body).event), ['screen.online']);
});

test('watch: a refusal (404) is not tried again; off forgets everything and sends nothing', async () => {
  setup(WATCH, addKitchen);
  saveWebhook('https://hook.example/x');
  let now = T('2026-06-10T12:00:00Z');
  const t0 = now;
  let n = 0;
  setWatchDeps({ now: () => now, displays: () => [{ screenId: 's_kit', connected: false, lastSeen: new Date(t0).toISOString() }], sources: () => [], post: async () => { n++; return { status: 404 }; } });
  for (let i = 0; i < 90; i++) { await tickWatch(); now += MIN; }
  assert.equal(n, 1);
  const c = structuredClone(store.getConfig());
  delete c.notices;
  store.saveConfig(c, { backup: false });
  await tickWatch();
  assert.deepEqual(noticeState().watch.problems, {});
});

test('watch: calendars, and Home Assistant as a notification or an event', async () => {
  setup({ watch: { calendars: { enabled: true, minutes: 30 }, announce: false, ha: 'event' } }, withCal);
  let now = T('2026-06-10T12:00:00Z');
  const ha = [];
  let ok = true;
  setWatchDeps({
    now: () => now, displays: () => [], haReady: () => true, ha: async (p, b) => { ha.push([p, b]); },
    sources: () => [{ id: 'cal', name: 'Casa', enabled: true, ok, lastSuccess: '2026-06-10T11:55:00Z', error: 'secret detail https://x.example/a.ics' }],
  });
  await tickWatch();
  ok = false;
  for (let i = 0; i < 40; i++) { now += MIN; await tickWatch(); }
  assert.equal(ha.length, 1);
  assert.equal(ha[0][0], '/api/events/marco_watch');
  assert.equal(ha[0][1].event, 'calendar.failing');
  assert.ok(!JSON.stringify(ha).includes('x.example'));
});

test('webhook: an address of this machine is refused when it is used, and nothing arrives', async () => {
  setup(WATCH);
  let hits = 0;
  const srv = http.createServer((q, r) => { hits++; r.end(); }).listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  try {
    saveWebhook(`http://127.0.0.1:${srv.address().port}/`);
    setWatchDeps();
    assert.deepEqual(await testWatch({ webhook: true }), { webhook: 'address_not_allowed' });
    assert.equal(hits, 0);
  } finally {
    srv.close();
  }
});

// ---- admin routes

test('routes: a session is needed; the webhook comes back as its host, the secret once', async () => {
  setup(WATCH);
  await ensurePassword();
  const hash = await hashPassword('secret-1234');
  store.updateSecrets((x) => { x.passwordHash = hash; });
  setWatchDeps();
  const app = express();
  app.use(express.json());
  app.use(sessionMiddleware());
  app.use((req, res, next) => { if (req.headers['x-test-authed'] === '1') startSession(req, { method: 'password', email: null }); next(); });
  app.use('/api/admin', noticesAdminRouter());
  const srv = app.listen(0, '127.0.0.1');
  await new Promise((r) => srv.once('listening', r));
  const call = async (m, p, body, authed = true) => {
    const r = await fetch(`http://127.0.0.1:${srv.address().port}/api/admin/notices/${p}`, { method: m, headers: { 'content-type': 'application/json', ...(authed ? { 'x-test-authed': '1' } : {}) }, body: body && JSON.stringify(body) });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  try {
    assert.equal((await call('GET', 'status', null, false)).status, 401);
    assert.equal((await call('PUT', 'webhook', { url: 'ftp://x' })).status, 400);
    const put = await call('PUT', 'webhook', { url: 'https://hook.example/p/SECRETPATH' });
    assert.match(put.body.secret, /^mw_/);
    assert.equal(put.body.host, 'hook.example');
    const st = await call('GET', 'status');
    assert.deepEqual(st.body.watch.webhook, { set: true, host: 'hook.example' });
    assert.ok(!/SECRETPATH|mw_/.test(JSON.stringify(st.body)));
    assert.ok(!/SECRETPATH/.test(fs.readFileSync(store.paths.config, 'utf8')));
    const areas = await call('GET', 'areas?country=ES');
    assert.ok(areas.body.areas.length > 100);
    assert.equal((await call('GET', 'areas?country=XX')).status, 400);
    assert.equal((await call('POST', 'test', { what: 'nothing' })).status, 400);
    assert.deepEqual((await call('PUT', 'webhook', { url: '' })).body, { set: false, host: '' });
  } finally {
    srv.close();
  }
});
