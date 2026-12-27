// Native display apps (the Tizen app…): `client` and `supports` in the heartbeat (server/displays.js), stored on the
// display and listed by GET /api/admin/displays, and the admin's "cannot show" note (web/admin/nativeSupport.ts,
// loaded through Node's TypeScript type stripping, so those tests are skipped on runtimes older than Node 22.18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { LAYOUT_PRESETS } from '../core/validate.js';
import { CANVAS_KINDS } from '../core/canvasCore.js';
import { sessionMiddleware, csrfGuard, ensurePassword, loginHandler, hashPassword } from '../auth.js';
import { screensAdminRouter, displayPublicRouter } from '../routes/screens.js';
import { closeAll } from '../sse.js';
import {
  sanitizeHeartbeat, recordHeartbeat, listDisplays, flushDisplays, _resetDisplays, setServerVersion, MAX_SUPPORTS, SUPPORT_RE,
} from '../displays.js';

let ns = null;
try {
  ns = await import('../../web/admin/nativeSupport.ts');
} catch {
  ns = null;
}
const ts = { skip: ns ? false : 'TypeScript imports need Node >= 22.18' };

const ALL_SUPPORTS = [...LAYOUT_PRESETS, ...Object.keys(CANVAS_KINDS).map((k) => `canvas:${k}`), 'canvas:group'];
const hb = (extra) => sanitizeHeartbeat({ clientId: 'tv-salon-01', ...extra }).value;

test('heartbeat client: native with platform, app and version; text trimmed and capped', () => {
  assert.deepEqual(hb({ client: { kind: 'native', platform: ' tizen ', app: 'Marco TV', version: '1.2.0', extra: 'x' } }).client,
    { kind: 'native', platform: 'tizen', app: 'Marco TV', version: '1.2.0' });
  const long = hb({ client: { kind: 'native', platform: 'p'.repeat(100), app: 'a'.repeat(100), version: 'v'.repeat(100) } }).client;
  assert.equal(long.platform.length, 40);
  assert.equal(long.app.length, 40);
  assert.equal(long.version.length, 32);
  // control characters and line breaks never reach the admin; an empty text or another type is null
  const odd = hb({ client: { kind: 'native', platform: 'ti\u0000zen\n\tTV', app: '   ', version: 120 } }).client;
  assert.deepEqual(odd, { kind: 'native', platform: 'ti zen TV', app: null, version: null });
});

test('heartbeat client: missing, malformed or unknown kind is the web display', () => {
  const web = { kind: 'web', platform: null, app: null, version: null };
  assert.deepEqual(hb({}).client, web);
  assert.deepEqual(hb({ client: null }).client, web);
  assert.deepEqual(hb({ client: 'native' }).client, web);
  assert.deepEqual(hb({ client: ['native'] }).client, web);
  assert.deepEqual(hb({ client: { kind: 'roku', platform: 'roku', version: '1' } }).client, web);
  assert.deepEqual(hb({ client: { platform: 'tizen' } }).client, web);
  assert.deepEqual(hb({ client: { kind: 'web', platform: 'tizen' } }).client, { kind: 'web', platform: 'tizen', app: null, version: null });
});

test('heartbeat supports: strict entries, each once, capped; absent is null', () => {
  assert.equal(hb({}).supports, null);
  assert.equal(hb({ supports: 'bigCalendar' }).supports, null);
  assert.deepEqual(hb({ supports: [] }).supports, []);
  assert.deepEqual(hb({
    supports: ['bigCalendar', 'canvas', 'canvas:clock.digital', 'bigCalendar', 'canvas:clock.digital', 42, null, {}, ' agenda',
      'Agenda', 'canvas:', 'canvas:Clock', 'canvas:a..b', 'big calendar', 'x'.repeat(33), '<script>', 'canvas:weather.now'],
  }).supports, ['bigCalendar', 'canvas', 'canvas:clock.digital', 'canvas:weather.now']);
  const many = hb({ supports: Array.from({ length: 500 }, (_, i) => `layout${i}`) }).supports;
  assert.equal(many.length, MAX_SUPPORTS);
  assert.equal(many[MAX_SUPPORTS - 1], `layout${MAX_SUPPORTS - 1}`);
});

test('every layout id and card kind of this server can be listed, and all of them fit in a 4 kB heartbeat', () => {
  for (const s of ALL_SUPPORTS) assert.match(s, SUPPORT_RE);
  assert.deepEqual(hb({ supports: ALL_SUPPORTS }).supports, ALL_SUPPORTS);
  const body = {
    clientId: 'tv-salon-0123456789', screen: 'cocina', screenId: 's_cocina', version: '1.2.0', build: '2026-12-01T10:00:00Z',
    viewport: { w: 1920, h: 1080 }, screenRes: { w: 1920, h: 1080 }, dpr: 1, webgl: false, lite: false, night: false,
    nightOverride: 'auto', uptimeSec: 86400, lastError: null,
    client: { kind: 'native', platform: 'tizen', app: 'Marco TV', version: '1.2.0' }, supports: ALL_SUPPORTS,
  };
  assert.ok(Buffer.byteLength(JSON.stringify(body)) < 4096);
});

/** The admin and display routes with the production heartbeat limit, a logged-in admin and a Cocina screen. */
async function withApp(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-native-client-'));
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.screens.push(defaultScreenProfile({ id: 's_cocina', slug: 'cocina', name: 'Cocina' }));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret123'), passwordIsDefault: false }));
  store.initStore(dir);
  _resetDisplays();
  setServerVersion('0.2.0');
  await ensurePassword();
  const app = express();
  app.set('trust proxy', 'loopback');
  app.use(sessionMiddleware());
  app.use('/api/display/heartbeat', express.json({ limit: '4kb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(['/api/admin', '/api/auth'], csrfGuard({ multipartPaths: [] }));
  app.post('/api/auth/login', (req, res, next) => loginHandler(req, res).catch(next));
  app.use('/api/admin', screensAdminRouter());
  app.use('/api', displayPublicRouter());
  app.use((err, req, res, next) => res.status(err.status || 500).json({ error: err.message }));
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(base + url, {
      method,
      headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.getSetCookie?.() || [];
    if (set.length) cookie = set.map((x) => x.split(';')[0]).join('; ');
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json };
  };
  try {
    assert.equal((await call('POST', '/api/auth/login', { password: 'secret123' })).status, 200);
    await fn({ call, dir });
  } finally {
    closeAll();
    _resetDisplays();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('admin displays: a native app shows its client and supports, never outdated; a web display is web; both persist', async () => {
  await withApp(async ({ call, dir }) => {
    const tv = {
      clientId: 'tv-salon-01', screen: 'cocina', version: '1.2.0',
      client: { kind: 'native', platform: 'tizen', app: 'Marco TV', version: '1.2.0' }, supports: ['bigCalendar', 'canvas', 'canvas:clock.digital', 'nope nope'],
    };
    assert.equal((await call('POST', '/api/display/heartbeat', tv)).status, 200);
    assert.equal((await call('POST', '/api/display/heartbeat', { clientId: 'kiosk-cocina', screen: 'cocina', version: '0.1.0' })).status, 200);
    // the 4 kB limit stays
    assert.equal((await call('POST', '/api/display/heartbeat', { ...tv, supports: Array.from({ length: 400 }, (_, i) => `layout${i}`) })).status, 413);
    const list = (await call('GET', '/api/admin/displays')).json.displays;
    const n = list.find((d) => d.clientId === 'tv-salon-01');
    assert.deepEqual(n.client, { kind: 'native', platform: 'tizen', app: 'Marco TV', version: '1.2.0' });
    assert.deepEqual(n.supports, ['bigCalendar', 'canvas', 'canvas:clock.digital']);
    assert.equal(n.outdated, false);
    const w = list.find((d) => d.clientId === 'kiosk-cocina');
    assert.deepEqual(w.client, { kind: 'web', platform: null, app: null, version: null });
    assert.equal(w.supports, null);
    assert.equal(w.outdated, true);

    // the latest heartbeat wins: an app that stops sending supports is unknown again
    assert.equal((await call('POST', '/api/display/heartbeat', { ...tv, supports: undefined })).status, 200);
    assert.equal(listDisplays().find((d) => d.clientId === 'tv-salon-01').supports, null);
    assert.equal((await call('POST', '/api/display/heartbeat', tv)).status, 200);

    flushDisplays();
    const saved = JSON.parse(fs.readFileSync(path.join(dir, 'displays.json'), 'utf8'));
    assert.deepEqual(saved.find((d) => d.clientId === 'tv-salon-01').supports, ['bigCalendar', 'canvas', 'canvas:clock.digital']);
    _resetDisplays();
    const again = listDisplays().find((d) => d.clientId === 'tv-salon-01');
    assert.equal(again.client.platform, 'tizen');
    assert.deepEqual(again.supports, ['bigCalendar', 'canvas', 'canvas:clock.digital']);
  });
});

test('a registry row saved before heartbeats had a client is listed as the web display', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-native-old-'));
  try {
    const c = defaultConfig();
    c.calendar.sources = [];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
    const now = new Date().toISOString();
    fs.writeFileSync(path.join(dir, 'displays.json'), JSON.stringify([{ clientId: 'old-kiosk', screenId: 's_main', firstSeen: now, lastSeen: now, version: '0.2.0' }]));
    store.initStore(dir);
    _resetDisplays();
    setServerVersion('0.2.0');
    const [d] = listDisplays();
    assert.deepEqual(d.client, { kind: 'web', platform: null, app: null, version: null });
    assert.equal(d.supports, null);
    assert.equal(recordHeartbeat({ clientId: 'old-kiosk', screen: '' }, null).ok, true);
  } finally {
    _resetDisplays();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// ---- the admin's note (web/admin/nativeSupport.ts) ----

const screen = (id, preset, extra = {}) => ({ id, layout: { preset }, screen: { style: 'modern' }, ...extra });
const native = (screenId, supports, extra = {}) => ({
  clientId: `tv-${screenId}`, screenId, connected: true, deviceName: 'Salón',
  client: { kind: 'native', platform: 'tizen', app: 'Marco TV', version: '1.2.0' }, supports, ...extra,
});
const canvasScreen = screen('s_cv', 'canvas', {
  canvas: {
    items: [
      { kind: 'clock.digital', props: {} },
      { kind: 'ha.chart', hidden: true, props: {} },
      {
        kind: 'rotator',
        props: {
          cards: [
            { id: 'a', kind: 'weather.now', props: {} },
            { id: 'g', kind: 'group', props: { cards: [{ id: 'b', kind: 'ha.tile', props: {} }, { id: 'n', kind: 'rotator', props: { cards: [{ id: 'c', kind: 'news', props: {} }] } }] } },
          ],
        },
      },
    ],
  },
});
const cfg = {
  screens: [screen('s_cocina', 'agenda'), canvasScreen, screen('s_kids', 'kidsFamily', { screen: { style: 'classic' } }), screen('s_off', 'bedside')],
  carousels: { items: [{ id: 'v_loop', offScreenId: 's_off', steps: [{ screenId: 's_cocina' }, { screenId: 's_cv' }] }] },
};

test('screen needs: the layout, every card kind not hidden (inside a Rotativa too), kids on Classic as the big calendar', ts, () => {
  assert.deepEqual(ns.screenNeeds(screen('s', 'agenda')), ['agenda']);
  assert.deepEqual(ns.screenNeeds(canvasScreen), ['canvas', 'canvas:clock.digital', 'canvas:rotator', 'canvas:weather.now', 'canvas:group', 'canvas:ha.tile', 'canvas:news']);
  assert.deepEqual(ns.screenNeeds(cfg.screens[2]), ['bigCalendar']);
  assert.deepEqual(ns.screenNeeds(screen('s', 'kidsFamily')), ['kidsFamily']);
});

test('support gaps: only connected native apps with a list, on the screen or through a carousel', ts, () => {
  const tv = native('s_cocina', ['bigCalendar']);
  assert.deepEqual(ns.supportGaps([tv], cfg, { kind: 'screen', id: 's_cocina' }), [{ clientId: 'tv-s_cocina', device: 'Salón (Tizen · Marco TV 1.2.0)', missing: ['agenda'] }]);
  assert.deepEqual(ns.supportGaps([native('s_cocina', ['agenda'])], cfg, { kind: 'screen', id: 's_cocina' }), []);
  // unknown (no list), web, offline, or showing another screen: no note
  assert.deepEqual(ns.supportGaps([native('s_cocina', null)], cfg, { kind: 'screen', id: 's_cocina' }), []);
  assert.deepEqual(ns.supportGaps([native('s_cocina', [], { client: { kind: 'web' } })], cfg, { kind: 'screen', id: 's_cocina' }), []);
  assert.deepEqual(ns.supportGaps([native('s_cocina', [], { client: undefined })], cfg, { kind: 'screen', id: 's_cocina' }), []);
  assert.deepEqual(ns.supportGaps([native('s_cocina', [], { connected: false })], cfg, { kind: 'screen', id: 's_cocina' }), []);
  assert.deepEqual(ns.supportGaps([native('s_cv', [])], cfg, { kind: 'screen', id: 's_cocina' }), []);

  // a carousel: its steps and its screen outside the schedule; a screen of the carousel: only that screen
  const loop = native('v_loop', ['agenda', 'canvas', 'canvas:clock.digital', 'canvas:rotator', 'canvas:weather.now'], { deviceName: null });
  assert.deepEqual(ns.supportGaps([loop], cfg, { kind: 'carousel', id: 'v_loop' }), [
    { clientId: 'tv-v_loop', device: 'Tizen · Marco TV 1.2.0', missing: ['canvas:group', 'canvas:ha.tile', 'canvas:news', 'bedside'] },
  ]);
  assert.deepEqual(ns.supportGaps([loop], cfg, { kind: 'screen', id: 's_cv' })[0].missing, ['canvas:group', 'canvas:ha.tile', 'canvas:news']);
  assert.deepEqual(ns.supportGaps([loop], cfg, { kind: 'screen', id: 's_cocina' }), []);
  assert.deepEqual(ns.supportGaps([loop], cfg, { kind: 'carousel', id: 'v_other' }), []);
});

test('client label: platform and app for a native app, nothing for the web display', ts, () => {
  assert.equal(ns.clientLabel({ kind: 'native', platform: 'tizen', app: 'Marco TV', version: '1.2.0' }), 'Tizen · Marco TV 1.2.0');
  assert.equal(ns.clientLabel({ kind: 'native', platform: null, app: null, version: '1.2.0' }), '1.2.0');
  assert.equal(ns.clientLabel({ kind: 'web', platform: 'tizen', app: null, version: null }), '');
  assert.equal(ns.clientLabel(undefined), '');
  assert.equal(ns.deviceLabel({ clientId: 'tv-1', client: { kind: 'native', platform: null, app: null, version: null }, deviceName: null }), 'tv-1');
});
