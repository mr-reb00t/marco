// What a display may read and change, through the real app: a private screen does not open the ones that are not, the PIN
// of a carousel counts for all its screens, what a private screen is told, who sent an announcement, who is a preview,
// the pictures of the house in open mode, and how many PINs a day can be tried.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { canvasDefaults, defaultCanvas, defaultItemStyle } from '../core/canvasCore.js';
import { reachableScreens } from '../core/carousels.js';
import { validateConfig } from '../core/validate.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { createAnnouncement, _resetAnnouncements } from '../announce.js';
import { listDisplays, _resetDisplays } from '../displays.js';
import { displayKeyFor, mediaScreens, syncDisplayKeys, _resetDisplayAccess } from '../displayAccess.js';
import { applyPrivacy, screenPrivacy, _resetPrivacy } from '../privacy.js';
import { _resetPoll } from '../pollHub.js';
import { _resetShowing } from '../showing.js';
import { _resetTouchRates } from '../routes/touch.js';
import { dataAdminRouter } from '../routes/data.js';
import { PIN_ALL, PIN_TRIES, tryPin, _resetPin } from '../touchPin.js';
import { _setContainerGateway } from '../lib/net.js';

const PIN = '4821';
let houses = 1;

/** Living room, kitchen (its menu goes on to the study), bedroom, study; the living room's menu leads to the kitchen and the bedroom. */
async function house(fn, { mut = () => {}, pin = null, mode = 'private' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-limits-'));
  const c = defaultConfig();
  c.revision = houses++ * 1000 + 1;
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = mode;
  const today = localDate(new Date(), c.datetime.timezone);
  c.localEvents.items = [{ id: 'l_doctor1', title: 'Oncologist', emoji: '', date: addDays(today, 1), endDate: addDays(today, 1), allDay: false, startTime: '17:00', endTime: '18:00', color: null, location: 'Clinic', notes: 'Room 4', repeat: { freq: 'none' }, exceptions: [] }];
  const screen = (id, slug, screens = []) => {
    const s = defaultScreenProfile({ id, slug, name: slug });
    Object.assign(s.screen, { touch: true, touchMore: { menu: true, ...(screens.length ? { screens } : {}) } });
    return s;
  };
  c.screens = [screen('s_living', 'living', ['s_kitchen', 's_bedroom']), screen('s_kitchen', 'kitchen', ['s_study']), screen('s_bedroom', 'bedroom', ['s_study']), screen('s_study', 'study')];
  c.defaultScreen = 's_living';
  mut(c);
  const v = validateConfig(c);
  assert.deepEqual(v.errors, []);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  store.initStore(dir);
  for (const reset of [_resetDisplays, _resetDisplayAccess, _resetAnnouncements, _resetPrivacy, _resetPoll, _resetShowing, _resetTouchRates, _resetLoginLimits]) reset();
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
  /** A display with the link of a screen or a carousel. */
  const at = (id) => {
    const headers = { 'x-marco-key': displayKeyFor(id) };
    return { get: (url) => call('GET', url, { headers }), post: (url, body) => call('POST', url, { headers, body }), headers };
  };
  /** An open stream: { text(): what came so far, close() }. */
  const stream = async (url, headers = {}) => {
    const ctl = new AbortController();
    const r = await fetch(base + url, { headers, signal: ctl.signal });
    let text = '';
    const rd = r.body.getReader();
    void (async () => { try { for (;;) { const { done, value } = await rd.read(); if (done) break; text += Buffer.from(value).toString('utf8'); } } catch { /* closed */ } })();
    return { status: r.status, text: () => text, until: async (re) => { for (let i = 0; i < 100 && !re.test(text); i++) await new Promise((x) => setTimeout(x, 20)); assert.match(text, re); }, close: () => ctl.abort() };
  };
  if (pin) assert.equal((await call('PUT', '/api/admin/touch-pin', { body: { pin }, cookie })).status, 200);
  const priv = (...ids) => applyPrivacy({ mode: 'on', screenIds: ids });
  const open = (...ids) => applyPrivacy({ mode: 'off', screenIds: ids });
  try {
    await fn({ call, cookie, at, stream, clock, priv, open, day: addDays(today, 1) });
  } finally {
    _resetPin();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const carousel = (steps, more = {}) => ({ id: 'v_loop000001', name: 'Loop', slug: 'loop', enabled: true, steps: steps.map((screenId) => ({ screenId, seconds: 60 })), ...more });

test('a private screen opens only private ones: config, events and photos, and its menu offers no other', async () => {
  await house(async ({ at, priv, open, day }) => {
    const living = at('s_living');
    const shown = async (id) => (await living.get(`/api/display/config?screen=${id}`)).json.screenId;
    const menu = async (id = 's_living') => (await living.get(`/api/display/config?screen=${id}`)).json.touchMenu.screens.map((s) => s.id);
    const events = async (id) => (await living.get(`/api/events?from=${day}&to=${day}&screen=${id}`)).text;
    assert.deepEqual([await shown('s_kitchen'), await shown('s_study'), await menu()], ['s_kitchen', 's_study', ['s_kitchen', 's_bedroom']]);
    assert.match(await events('s_kitchen'), /Oncologist/);

    priv('s_living');
    assert.deepEqual([await shown('s_kitchen'), await shown('s_bedroom'), await shown('s_study')], ['s_living', 's_living', 's_living']);
    assert.deepEqual(await menu(), []);
    for (const id of ['s_kitchen', 's_study']) assert.doesNotMatch(await events(id), /Oncologist|Clinic|Room 4/, id);
    assert.deepEqual(mediaScreens(store.getConfig(), { via: 'key', screenId: 's_living' }).map((s) => s.id), ['s_living']);
    // a change asked for on the other screen is one of this screen, and it is private
    assert.equal((await living.post('/api/display/todo/toggle?screen=s_kitchen', { id: 'x', done: true })).code, 'touch_off');

    // the bedroom is private too: it opens, and does not lead on to the study
    priv('s_bedroom');
    assert.deepEqual([await shown('s_bedroom'), await shown('s_kitchen'), await shown('s_study')], ['s_bedroom', 's_living', 's_living']);
    assert.deepEqual([await menu(), await menu('s_bedroom')], [['s_bedroom'], []]);
    assert.doesNotMatch(await events('s_bedroom'), /Oncologist/);

    open('s_living');
    assert.deepEqual([await shown('s_kitchen'), await menu()], ['s_kitchen', ['s_kitchen', 's_bedroom']]);
    assert.match(await events('s_kitchen'), /Oncologist/);
  });
});

test('every route of a display: from a private screen, one that is not answers as the private one', async () => {
  await house(async ({ at, priv, day }) => {
    const living = at('s_living');
    const urls = ['/api/display/config?', `/api/events?from=${day}&to=${day}&`, '/api/countdowns?', '/api/photos?count=1&', '/api/display/family?', '/api/display/house?', '/api/display/timers?', '/api/display/ha?',
      '/api/display/values?', '/api/display/data?', '/api/display/videos?', '/api/display/nowplaying?', '/api/display/commute?item=cv_x0000001&', '/api/display/meal?slot=lunch&', '/api/display/todo/suggest?list=local&',
      '/api/display/camera/cv_x0000001?', '/api/display/ha/camera/cv_x0000001?', '/api/display/ha/art/cv_x0000001?', '/api/display/doorbell/frame?', '/api/display/calendar/event?id=x&start=x&'];
    const read = async (url, id) => {
      const r = await living.get(`${url}screen=${id}`);
      return `${r.status} ${r.text.replace(/"(generatedAt|now|updatedAt)":("[^"]*"|\d+)/g, '')}`;
    };
    assert.match(await read('/api/display/timers?', 's_kitchen'), /^200/);
    assert.match(await read('/api/display/timers?', 's_living'), /^404/);
    priv('s_living');
    for (const url of urls) {
      const own = await read(url, 's_living');
      // (stock photos come in any order)
      if (url.startsWith('/api/photos')) assert.equal((await read(url, 's_kitchen')).slice(0, 3), own.slice(0, 3));
      else assert.equal(await read(url, 's_kitchen'), own, url);
    }
  }, { mut: (c) => {
    c.family.enabled = true;
    c.family.members = [{ id: 'm_lu', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null }];
    Object.assign(c.screens[1].screen, { timers: true, touchMore: { ...c.screens[1].screen.touchMore, meals: true }, touchEdit: true });
    c.screens[1].todo.enabled = true;
  } });
});

test('a private screen of a carousel: the carousel goes on as before, a screen outside it opens only from one that is not private', async () => {
  await house(async ({ at, priv }) => {
    const loop = at('v_loop000001');
    const shown = async (id) => (await loop.get(`/api/display/config?screen=${id}`)).json.screenId;
    const menu = async (id) => (await loop.get(`/api/display/config?screen=${id}`)).json.touchMenu.screens.map((s) => s.id);
    priv('s_living');
    assert.deepEqual([await shown('s_living'), await shown('s_bedroom')], ['s_living', 's_bedroom'], 'its own screens');
    assert.deepEqual(await menu('s_living'), ['s_bedroom'], 'the one of its carousel, not the kitchen');
    assert.notEqual(await shown('s_kitchen'), 's_kitchen');
    // the bedroom is not private: what its own menu leads to still opens
    assert.deepEqual([await shown('s_study'), await menu('s_bedroom')], ['s_study', ['s_study']]);
    priv('s_bedroom');
    assert.notEqual(await shown('s_study'), 's_study');
  }, { mut: (c) => { c.carousels.items = [carousel(['s_living', 's_bedroom'])]; } });
});

test('a private screen: what it was told to show instead, a display without a link, and the admin', async () => {
  await house(async ({ call, cookie, priv, day }) => {
    priv('s_living');
    const id = async (q, o) => (await call('GET', `/api/display/config?${q}`, o)).json.screenId;
    // a display without a link says where it comes from
    assert.equal(await id('screen=s_kitchen&via=living'), 's_living');
    assert.equal(await id('screen=s_kitchen'), 's_kitchen', 'an address of its own');
    assert.doesNotMatch((await call('GET', `/api/events?from=${day}&to=${day}&screen=s_kitchen&via=living`)).text, /Oncologist/);
    assert.equal(await id('screen=s_kitchen&via=living', { cookie }), 's_kitchen', 'the admin sees every screen');
    // told to show the bedroom, which is private: the study does not open from it
    priv('s_bedroom');
    await call('POST', '/api/admin/displays/show', { cookie, body: { target: 'living', screen: 'bedroom' } });
    assert.equal(await id('screen=living'), 's_bedroom');
    assert.equal(await id('screen=s_study&via=living'), 's_bedroom');
  }, { mode: 'open' });
});

test('reachableScreens: without the private rule it is what it was', () => {
  const s = (id, screens) => ({ id, screen: { touch: true, touchMore: { menu: true, screens } } });
  const cfg = { screens: [s('a', ['b', 'c']), s('b', ['d']), s('c', ['d']), s('d', ['a'])] };
  const only = (...ids) => (x) => ids.includes(x.id);
  assert.deepEqual(reachableScreens(cfg, ['a']), ['a', 'b', 'c', 'd']);
  assert.deepEqual(reachableScreens(cfg, ['a'], () => false), ['a', 'b', 'c', 'd']);
  assert.deepEqual(reachableScreens(cfg, ['a'], only('a', 'c')), ['a', 'c']);
  assert.deepEqual(reachableScreens(cfg, ['b'], only('d')), ['b', 'd'], 'a private one on the way does not open the rest');
  assert.deepEqual(reachableScreens(cfg, ['a', 'b'], only('a')), ['a', 'b', 'd'], 'what the one that is not private leads to');
});

test('a screen that turns private or stops being it: the displays that may be showing it by touch are told', async () => {
  await house(async ({ at, stream, priv }) => {
    const living = await stream('/api/stream?client=tv-living', at('s_living').headers);
    const study = await stream('/api/stream?client=tv-study', at('s_study').headers);
    await living.until(/event: hello/);
    await study.until(/event: hello/);
    priv('s_kitchen');
    await living.until(/event: privacy\ndata: \{"active":true,"screenId":"s_kitchen"\}/);
    assert.doesNotMatch(study.text(), /event: privacy/, 'nothing on the study leads there');
    living.close();
    study.close();
  });
});

test('the PIN for private mode: any private screen of the carousel asks for it, whichever is on show', async () => {
  await house(async ({ at, priv }) => {
    const loop = at('v_loop000001');
    const until = (id) => { const c = store.getConfig(); const p = screenPrivacy(c, c.screens.find((s) => s.id === id)); return [p.active, p.until]; };
    const ask = (id, body) => loop.post(`/api/display/privacy?screen=${id}`, body);
    assert.equal((await ask('s_bedroom', { mode: 'on', hours: 1 })).status, 200, 'none is private: it does not ask');
    for (const hidden of ['s_living', 's_study']) {
      applyPrivacy({ mode: 'off' });
      priv(hidden);
      for (const body of [{ mode: 'on', hours: 1 }, { mode: 'on' }, { mode: 'off' }]) {
        const r = await ask('s_bedroom', body);
        assert.deepEqual([r.status, r.code], [403, 'pin_required'], `${hidden} ${JSON.stringify(body)}`);
      }
      assert.deepEqual(until(hidden), [true, null], 'still until it is turned off');
      assert.deepEqual(until('s_bedroom'), [false, null]);
    }
    const pass = (await loop.post('/api/display/pin', { pin: PIN })).json.pass;
    loop.headers['x-marco-unlock'] = pass;
    assert.equal((await ask('s_bedroom', { mode: 'on', hours: 1 })).status, 200);
    assert.notEqual(until('s_study')[1], null);
  }, { pin: PIN, mut: (c) => { c.security.pinFor = ['private']; c.carousels.items = [carousel(['s_living', 's_bedroom'], { offScreenId: 's_study' })]; } });
});

test('a private screen is not told of the calendars it hides, nor the HTML of its overlays', async () => {
  await house(async ({ at, priv }) => {
    const get = async () => (await at('s_living').get('/api/display/config')).json;
    const before = await get();
    assert.deepEqual([before.calendar.sources.map((s) => s.name), before.screen.overlays.length], [["Ana's therapy", 'Work', 'Marco'], 1]);
    priv('s_living');
    const c = await get();
    assert.deepEqual(c.calendar.sources.map((s) => s.name), ['Work', 'Marco'], 'what shows as busy keeps its colour in the legend');
    assert.deepEqual(c.screen.overlays, []);
    assert.doesNotMatch(JSON.stringify(c), /Ana's|wallet code/);
    assert.equal((await at('s_kitchen').get('/api/display/config')).json.calendar.sources.length, 3, 'only that screen');
  }, { mut: (c) => {
    const ics = (id, name, privacy) => ({ id, name, type: 'ics', url: 'https://calendar.invalid/a.ics', color: '#4ea8de', emoji: '', kind: 'generic', enabled: true, privacy });
    c.calendar.sources = [ics('src_ther', "Ana's therapy", 'hide'), ics('src_work', 'Work', 'busy')];
    c.localEvents.name = 'Marco';
    c.screens[0].screen.overlays = [{ name: 'Note', html: '<p>wallet code</p>', when: { type: 'always' } }];
  } });
});

test('announcements reach the screens without who sent them; the admin still sees it', async () => {
  await house(async ({ call, cookie, at, stream }) => {
    const s = await stream('/api/stream?client=tv-1', at('s_living').headers);
    await s.until(/event: hello/);
    const first = (await at('s_living').get('/api/display/poll?client=tv-2')).json;
    createAnnouncement({ title: 'Dinner', body: '', emoji: '', style: 'info', durationSec: 60, sound: false, screenIds: [] }, { via: 'admin', by: 'ana@example.com' });
    await s.until(/event: announce/);
    const late = await stream('/api/stream?client=tv-3', at('s_living').headers);
    await late.until(/event: announce/);
    const texts = [s.text(), late.text(), (await at('s_living').get(`/api/display/poll?client=tv-2&cursor=${encodeURIComponent(first.cursor)}`)).text, (await at('s_living').get('/api/display/poll?client=tv-4')).text];
    s.close();
    late.close();
    for (const t of texts) {
      assert.match(t, /Dinner/);
      assert.doesNotMatch(t, /ana@example\.com|"by"/);
    }
    assert.equal((await call('GET', '/api/admin/announcements', { cookie })).json.active[0].by, 'ana@example.com');
  });
});

test('a preview is the admin\'s: with a session it is not listed, without one it is a display in sight', async () => {
  await house(async ({ cookie, at, stream, call }) => {
    const { headers } = at('s_living');
    const mine = await stream('/api/stream?client=tv-admin&preview=1', { ...headers, cookie });
    await mine.until(/"clientId":null/);
    assert.equal((await call('GET', '/api/display/poll?client=tv-admin&preview=1', { headers, cookie })).status, 200);
    assert.equal(listDisplays().length, 0);
    const { delivered } = createAnnouncement({ title: 'Hi', body: '', emoji: '', style: 'info', durationSec: 60, sound: false, screenIds: [] }, { via: 'admin', by: 'x' });
    assert.equal(delivered, 0, 'not counted as a screen');
    await mine.until(/event: announce/);
    const other = await stream('/api/stream?client=tv-hidden&preview=1', headers);
    await other.until(/event: hello/);
    await call('GET', '/api/display/poll?client=tv-polls&preview=1', { headers });
    assert.deepEqual(listDisplays().map((d) => d.clientId).sort(), ['tv-hidden', 'tv-polls']);
    mine.close();
    other.close();
  });
});

test('open mode from outside: no picture of the house, also with the home network rule off', async () => {
  await house(async ({ call }) => {
    const out = { 'x-forwarded-for': '203.0.113.9' };
    for (const url of ['/api/display/ha/camera/cv_cam00001', '/api/display/ha/camera/cv_cam00001/live', '/api/display/ha/art/cv_med00001', '/api/display/camera/cv_cam00001', '/api/display/doorbell/live', '/api/display/doorbell/frame']) {
      const r = await call('GET', `${url}?screen=living`, { headers: out });
      assert.deepEqual([r.status, r.json?.error], [403, 'lan_only'], url);
      assert.notEqual((await call('GET', `${url}?screen=living`)).json?.error, 'lan_only', `${url} at home`);
    }
    const r = await call('POST', '/api/display/ha/camera/cv_cam00001/webrtc/config?screen=living', { headers: out, body: { streamToken: 'x' } });
    assert.deepEqual([r.status, r.json?.error], [403, 'lan_only']);
  }, { mode: 'open', mut: (c) => {
    Object.assign(c.homeassistant, { enabled: true, url: 'http://127.0.0.1:9', cameraLanOnly: false });
    const card = (id, kind, x, props) => ({ id, kind, pos: { zone: 'main', x, y: 0, size: 'm' }, style: defaultItemStyle(), props: { ...canvasDefaults(kind), ...props } });
    Object.assign(c.screens[0], { layout: { ...c.screens[0].layout, preset: 'canvas' }, canvas: { ...defaultCanvas(), items: [card('cv_cam00001', 'ha.camera', 0, { entity: 'camera.front', mode: 'live' }), card('cv_med00001', 'ha.media', 12, { entity: 'media_player.tv' })] } });
  } });
});

test('a screen that comes from the container\'s gateway or from outside gets no doorbell picture, and the admin is told why until the switch is off', async () => {
  await house(async ({ call, cookie, at, stream }) => {
    const NET = { 'x-forwarded-for': '203.0.113.9' };
    const outside = async () => Object.fromEntries((await call('GET', '/api/admin/displays', { cookie })).json.displays.map((d) => [d.clientId, d.outside]));
    const refused = async (headers) => (await call('GET', '/api/display/doorbell/frame?screen=living', { headers })).json?.error === 'lan_only';
    const beat = (clientId, headers) => call('POST', '/api/display/heartbeat', { headers, body: { clientId, screen: 'living' } });
    const { headers: key } = at('s_living');
    await beat('tv-beats', {});
    assert.deepEqual([await outside(), await refused({})], [{ 'tv-beats': null }, false], 'straight from home');

    // Docker Desktop, rootless Docker, or a screen on the computer that runs Marco in Docker
    _setContainerGateway('127.0.0.1');
    const s = await stream('/api/stream?client=tv-streams&screen=living');
    await s.until(/event: hello/);
    await call('GET', '/api/display/poll?client=tv-polls&screen=living');
    await beat('tv-beats', {});
    await beat('tv-far', NET);
    await beat('tv-far-key', { ...key, ...NET });
    assert.deepEqual(await outside(), { 'tv-streams': 'setting', 'tv-polls': 'setting', 'tv-beats': 'setting', 'tv-far': 'open', 'tv-far-key': 'setting' });
    for (const h of [{}, NET, { ...key, ...NET }]) assert.equal(await refused(h), true);

    store.updateConfig((c) => { c.homeassistant.cameraLanOnly = false; });
    assert.deepEqual(await outside(), { 'tv-streams': null, 'tv-polls': null, 'tv-beats': null, 'tv-far': 'open', 'tv-far-key': null });
    assert.deepEqual([await refused({}), await refused({ ...key, ...NET }), await refused(NET)], [false, false, true]);
    s.close();
  }, { mode: 'open' }).finally(() => _setContainerGateway(undefined));
});

test('PIN: many addresses in open mode share what the house may try in a day; the owner saves the PIN again and it opens', async () => {
  await house(async ({ clock, call, cookie }) => {
    const from = (n) => ({ ip: `192.168.${n >> 8}.${n & 255}`, headers: {}, query: { screen: 'living' }, displayAccess: { via: 'open' } });
    const [short, day] = PIN_ALL;
    let wrong = 0;
    let who = 1;
    const start = clock.now;
    // one below the limit of each quarter of an hour, from new addresses every time
    while (clock.now - start < day.ms) {
      for (let i = 0; i < short.tries - 1; i++) {
        const r = await tryPin(from(who + Math.floor(i / (PIN_TRIES - 1))), 'nope');
        if (r.error === 'wrong_pin') wrong++;
      }
      who += PIN_TRIES + 1;
      clock.now += short.ms + 1;
    }
    assert.equal(wrong, day.tries);
    assert.equal((await tryPin(from(9999), PIN)).ok, true, 'the day is over');
    for (let i = 0; i < short.tries; i++) await tryPin(from(5000 + Math.floor(i / (PIN_TRIES - 1))), 'nope');
    assert.equal((await tryPin(from(6000), PIN)).error, 'pin_locked');
    assert.equal((await call('PUT', '/api/admin/touch-pin', { body: { pin: PIN }, cookie })).status, 200);
    assert.equal((await tryPin(from(6000), PIN)).ok, true);
  }, { pin: PIN, mode: 'open', mut: (c) => { c.security.pinFor = ['private']; } });
});

test('the admin\'s data routes ask for a session by themselves', async () => {
  await house(async () => {
    const app = express().use('/api/admin', dataAdminRouter());
    const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    try {
      for (const p of ['stocks/key', 'sports/leagues']) assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/api/admin/data/${p}`)).status, 401, p);
    } finally {
      await new Promise((r) => server.close(r));
    }
  });
});
