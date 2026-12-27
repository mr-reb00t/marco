// Marco as a Home Assistant app (server/haApp.js, server/ingress.js): who gets in through ingress and who does not, the
// path every page and redirect carries, Home Assistant with no token to set up, and the integration's discovery.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { _setSupervisor, announceToHomeAssistant, haAdmin, prepareHaApp, refreshScreensOrigin } from '../haApp.js';
import { defaultConfig } from '../core/defaults.js';
import { ingressHandler } from '../ingress.js';
import { haSettings, listEntities, testConnection } from '../homeassistant.js';
import { listTokens, revokeToken } from '../tokens.js';
import { cameraFrame, watchLive, _resetHaCamera } from '../haCamera.js';
import { listActivity } from '../activity.js';
import { hasWebSocket } from '../haWs.js';
import { FAKE_HA_TOKEN, FAKE_JPEG, fakeHa } from './fakeHa.js';
import { PASSWORD, until, withHaServer } from './haServer.js';
import { findChrome, launchChrome } from './browser.js';

const skip = hasWebSocket() ? false : 'needs a WebSocket (Node 22)';
const BASE = '/api/hassio_ingress/Xs3Vq0_token-abc';
const ANA = 'a'.repeat(32);
const KID = 'b'.repeat(32);
const GONE = 'c'.repeat(32);
const USERS = [
  { id: ANA, name: 'Ana', is_owner: false, is_active: true, group_ids: ['system-admin'] },
  { id: KID, name: 'Kid', is_owner: false, is_active: true, group_ids: ['system-users'] },
  { id: GONE, name: 'Gone', is_owner: false, is_active: false, group_ids: ['system-admin'] },
  { id: 'd'.repeat(32), name: 'Owner', is_owner: true, is_active: true, group_ids: [] },
];
/** What Home Assistant and the Supervisor put on a request of Ana's browser at home. */
const fromAna = (over = {}) => ({
  'x-ingress-path': BASE, 'x-forwarded-prefix': BASE, 'x-remote-user-id': ANA, 'x-remote-user-name': 'ana', 'x-remote-user-display-name': 'Ana',
  'x-forwarded-for': '192.168.1.20, 172.30.32.1', 'x-forwarded-host': 'homeassistant.local:8123', 'x-forwarded-proto': 'http', ...over,
});

async function withApp(fn, { mut = () => {}, supervisor = {}, from = '127.0.0.1', ...opts } = {}) {
  const env = { MARCO_HA_APP: process.env.MARCO_HA_APP, SUPERVISOR_TOKEN: process.env.SUPERVISOR_TOKEN };
  const sup = await fakeHa({ supervisor, users: structuredClone(USERS), states: [{ entity_id: 'light.kitchen', state: 'on', attributes: { friendly_name: 'Kitchen' } }, { entity_id: 'camera.door', state: 'idle' }] });
  process.env.MARCO_HA_APP = '1';
  process.env.SUPERVISOR_TOKEN = FAKE_HA_TOKEN;
  _setSupervisor(sup.url);
  try {
    await withHaServer(async (s) => {
      const ing = http.createServer(ingressHandler(s.app, { from }));
      await new Promise((r) => ing.listen(0, '127.0.0.1', r));
      const url = `http://127.0.0.1:${ing.address().port}`;
      const inside = (method, p, { headers = fromAna(), body } = {}) => s.call(method, url + p, { headers, body });
      try {
        await fn({ ...s, sup, inside, url });
      } finally {
        ing.closeAllConnections?.();
        await new Promise((r) => ing.close(r));
      }
    }, { ...opts, secrets: { homeassistant: {}, ...opts.secrets }, mut: (c) => { c.homeassistant.url = ''; c.security.displayAccess = 'private'; mut(c); } });
  } finally {
    _setSupervisor();
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    await sup.close();
  }
}

test('an administrator of Home Assistant is in with no password and no cookie', { skip }, async () => {
  await withApp(async ({ inside }) => {
    const me = await inside('GET', '/api/auth/me');
    assert.deepEqual([me.json.user.name, me.json.user.method, me.json.ingress, me.json.passwordSet], ['Ana', 'ingress', true, true]);
    assert.deepEqual(me.setCookie, []);
    const cfg = await inside('GET', '/api/admin/config');
    assert.equal(cfg.status, 200);
    // a change is Ana's in the activity log, with her device's address
    const saved = await inside('POST', '/api/admin/announce', { headers: fromAna({ origin: 'http://homeassistant.local:8123' }), body: { title: 'Hi' } });
    assert.equal(saved.status, 200, saved.text);
    assert.deepEqual(saved.setCookie, []);
    const entry = listActivity({ limit: 5 }).items.find((x) => x.type === 'announce.sent');
    assert.deepEqual([entry.actor, entry.ip], ['Ana', '192.168.1.20']);
    // the owner is one too
    assert.equal(await haAdmin('d'.repeat(32)), true);
  });
});

test('spoofed: Marco\'s normal port ignores every ingress header', { skip }, async () => {
  await withApp(async ({ call }) => {
    for (const p of ['/api/admin/config', '/api/admin/tokens', '/api/admin/status']) assert.equal((await call('GET', p, { headers: fromAna() })).status, 401, p);
    const me = await call('GET', '/api/auth/me', { headers: fromAna() });
    assert.equal(me.json.user, null);
    assert.equal(me.json.ingress, undefined);
    assert.equal((await call('POST', '/api/admin/announce', { headers: fromAna(), body: { title: 'x' } })).status, 401);
    const page = await call('GET', '/admin/', { headers: fromAna() });
    assert.ok(!page.text.includes('hassio_ingress') && page.text.includes('src="/assets/admin.js"'));
    assert.equal((await call('GET', '/auth/google/connect', { headers: fromAna() })).headers.get('location'), '/admin/?error=google_not_configured');
    assert.equal((await call('GET', '/api/health', { headers: fromAna() })).json.displayOrigin, undefined);
    // in a frame of another page: refused there as always
    assert.equal((await call('GET', '/admin/', { headers: fromAna({ 'sec-fetch-dest': 'iframe', 'sec-fetch-site': 'same-origin' }) })).status, 403);
  });
});

test('refused on the ingress port: another address, no user, no path, a user who is no administrator', { skip }, async () => {
  await withApp(async ({ inside, sup }) => {
    const without = (...keys) => Object.fromEntries(Object.entries(fromAna()).filter(([k]) => !keys.includes(k)));
    for (const [what, headers] of Object.entries({
      'no user': without('x-remote-user-id'), 'no path': without('x-ingress-path', 'x-forwarded-prefix'),
      'a path of its own': fromAna({ 'x-ingress-path': '/evil"><script>' }), 'a path outside': fromAna({ 'x-ingress-path': '//evil.example/x' }),
      'not an administrator': fromAna({ 'x-remote-user-id': KID, 'x-remote-user-groups': 'system-admin' }),
      'an inactive one': fromAna({ 'x-remote-user-id': GONE }), 'an unknown one': fromAna({ 'x-remote-user-id': 'e'.repeat(32) }),
    })) {
      for (const p of ['/api/admin/config', '/admin/', '/api/health']) assert.equal((await inside('GET', p, { headers })).status, 403, `${what} ${p}`);
    }
    // Home Assistant always writes its own header; one a client sent under the newer name is not used
    const page = await inside('GET', '/admin/', { headers: fromAna({ 'x-forwarded-prefix': '/api/hassio_ingress/someone-elses-path' }) });
    assert.ok(page.text.includes(`data-base="${BASE}"`) && !page.text.includes('someone-elses'));
    // from 2027.12 only the newer one is sent
    assert.equal((await inside('GET', '/admin/', { headers: without('x-ingress-path') })).status, 200);
    // no longer an administrator: out within a minute; Home Assistant down: nobody new gets in
    sup.users[0].group_ids = ['system-users'];
    _setSupervisor(sup.url);
    assert.equal((await inside('GET', '/api/admin/config')).status, 403);
    sup.state.wsDown = true;
    _setSupervisor(sup.url);
    assert.equal((await inside('GET', '/api/admin/config')).status, 503);
  });
  await withApp(async ({ inside }) => {
    assert.equal((await inside('GET', '/api/admin/config')).status, 403, 'a socket that is not the Supervisor\'s');
  }, { from: '172.30.32.2' });
});

test('two-step sign-in is turned off in the sidebar without a code (the phone is lost), and not from the app\'s own port', { skip }, async () => {
  await withApp(async ({ inside, call }) => {
    assert.equal((await inside('GET', '/api/admin/2fa')).json.enabled, true);
    assert.equal((await call('POST', '/api/admin/2fa/disable', { headers: fromAna(), body: {} })).status, 401);
    assert.equal((await inside('POST', '/api/admin/2fa/disable', { body: {} })).status, 200);
    assert.equal((await inside('GET', '/api/admin/2fa')).json.enabled, false);
  }, { secrets: { twoFactor: { secret: 'JBSWY3DPEHPK3PXP', enabledAt: 1, recovery: [] } } });
});

test('requests made by another site are refused through ingress too', { skip }, async () => {
  await withApp(async ({ inside }) => {
    const post = (h) => inside('POST', '/api/admin/announce', { headers: fromAna(h), body: { title: 'x' } });
    assert.equal((await post({ origin: 'https://evil.example' })).status, 403);
    assert.equal((await post({ origin: 'null' })).status, 403);
    assert.equal((await post({ 'sec-fetch-site': 'cross-site' })).status, 403);
    // whatever name Home Assistant has
    assert.equal((await post({ origin: 'https://xyz.ui.nabu.casa', 'x-forwarded-host': 'xyz.ui.nabu.casa' })).status, 200);
    const frame = (site) => inside('GET', '/admin/', { headers: fromAna({ 'sec-fetch-dest': 'iframe', 'sec-fetch-site': site }) });
    assert.equal((await frame('same-origin')).status, 200);
    assert.equal((await frame('cross-site')).status, 403);
  });
});

test('pages, previews and redirects carry the path Marco is served under', { skip }, async () => {
  await withApp(async ({ inside, login }) => {
    for (const p of ['/admin/', '/admin/index.html', '/', '/index.html?preview=1', '/?screen=x&preview=1']) {
      const r = await inside('GET', p);
      assert.equal(r.status, 200, p);
      assert.match(r.text, new RegExp(`<html data-base="${BASE}"`), p);
      assert.ok(!/(?:src|href)="\/(?!api\/hassio_ingress\/)/.test(r.text), `${p}: ${r.text}`);
      assert.equal(r.headers.get('cache-control'), 'no-store');
    }
    const cookie = await login();
    assert.ok(cookie);
    const link = (await inside('GET', '/api/admin/display-links')).json.links[0];
    const preview = await inside('GET', `${link.path}?preview=1`);
    assert.ok(preview.text.includes(`data-base="${BASE}"`) && preview.text.includes(`src="${BASE}/assets/display.js"`));
    assert.equal((await inside('GET', '/auth/google/connect')).headers.get('location'), `${BASE}/admin/?error=google_not_configured`);
    // the address of the screens is the app's own port, never Home Assistant's
    await refreshScreensOrigin();
    assert.equal((await inside('GET', '/api/health')).json.displayOrigin, 'http://192.168.1.50:3000');
  });
});

test('fresh install: the wizard needs no code in the sidebar, and a password only for the other address', { skip }, async () => {
  await withApp(async ({ inside, call }) => {
    const st = (await inside('GET', '/api/setup/status')).json;
    assert.deepEqual([st.needsSetup, st.tokenRequired, st.ingress], [true, false, true]);
    assert.equal((await inside('GET', '/api/admin/config')).status, 401);
    const outside = { ...fromAna(), 'x-forwarded-for': '203.0.113.9' };
    assert.equal((await call('POST', '/api/setup/complete', { headers: outside, body: { language: 'es' } })).status, 403);
    assert.equal((await inside('POST', '/api/setup/complete', { body: { language: 'es', password: 'short', passwordConfirm: 'short' } })).status, 400);
    const done = await inside('POST', '/api/setup/complete', { body: { language: 'es', screenName: 'Cocina' } });
    assert.equal(done.status, 200, done.text);
    assert.deepEqual(done.setCookie, []);
    assert.equal((await inside('GET', '/api/admin/config')).status, 200);
    assert.equal((await inside('GET', '/api/auth/me')).json.passwordSet, false);
    // nothing opens Marco's own address until a password is set
    for (const password of ['', 'none', undefined]) assert.equal((await call('POST', '/api/auth/login', { body: { password } })).status, 401);
    assert.equal((await inside('PUT', '/api/admin/password', { body: { next: PASSWORD } })).status, 200);
    assert.equal((await call('POST', '/api/auth/login', { body: { password: PASSWORD } })).status, 200);
    assert.equal((await inside('GET', '/api/auth/me')).json.passwordSet, true);
  }, { password: false });
});

test('Home Assistant is connected on its own; its token is never stored or shown', { skip }, async () => {
  await withApp(async ({ inside, sup, dir }) => {
    assert.equal(haSettings().url, `${sup.url}/core`);
    assert.equal((await testConnection()).ok, true);
    assert.ok((await listEntities('light')).some((e) => e.entity_id === 'light.kitchen'));
    const seen = [];
    for (const p of ['/api/admin/config', '/api/admin/homeassistant/status', '/api/admin/status', '/api/admin/activity', '/api/health', '/api/auth/me']) seen.push((await inside('GET', p)).text);
    seen.push((await inside('POST', '/api/admin/export', { body: { includeSecrets: true } })).text);
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) seen.push(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.ok(seen.every((x) => !x.includes(FAKE_HA_TOKEN)));
    // an address typed in the admin never gets it
    assert.deepEqual(await testConnection({ url: 'http://127.0.0.1:1' }), { ok: false, error: 'new_url_needs_token' });
    assert.equal(store.updateConfig((c) => { c.homeassistant.url = 'http://127.0.0.1:1'; }).ok, true);
    assert.deepEqual([haSettings().url, haSettings().token], ['http://127.0.0.1:1', '']);
  });
});

test('a live camera is snapshots one after another (the Supervisor passes no endless stream on)', { skip }, async () => {
  await withApp(async ({ sup }) => {
    assert.equal((await cameraFrame('camera.door')).body.length, FAKE_JPEG.length);
    let frames = 0;
    const w = watchLive('camera.door', { frame: () => { frames++; }, end() {} });
    await until(() => frames >= 2, 'two pictures');
    w.leave();
    assert.equal(sup.hits.filter((h) => h.url.includes('camera_proxy_stream')).length, 0);
    _resetHaCamera();
  });
});

test('the integration is told once, with a token of its own; revoked, it is told again', { skip }, async () => {
  await withApp(async ({ sup, call }) => {
    assert.equal(await announceToHomeAssistant(), true);
    assert.equal(await announceToHomeAssistant(), false);
    const [msg] = [...sup.discovery.values()];
    assert.deepEqual([msg.service, msg.config.host, msg.config.port], ['marco', 'abc123-marco', 3000]);
    const auth = { authorization: `Bearer ${msg.config.token}` };
    assert.equal((await call('GET', '/api/hooks/status', { headers: auth })).status, 200);
    assert.equal((await call('GET', '/api/hooks/values', { headers: auth })).status, 403);
    assert.ok(!JSON.stringify(store.getSecrets()).includes(msg.config.token));
    revokeToken(listTokens()[0].id);
    assert.equal(await announceToHomeAssistant(), true);
    assert.equal(sup.discovery.size, 1);
    assert.equal(listTokens().length, 1);
  });
});

test('at startup the example address gives way to the Home Assistant it runs on, and an address typed by the owner stays', { skip }, async () => {
  const example = defaultConfig().homeassistant.url;
  assert.ok(example);
  await withApp(async () => {
    prepareHaApp({ fresh: true });
    assert.deepEqual([store.getConfig().homeassistant.url, store.getConfig().homeassistant.enabled], ['', true]);
    assert.equal(store.updateConfig((c) => { c.homeassistant.enabled = false; }).ok, true);
    prepareHaApp({ fresh: false });
    assert.equal(store.getConfig().homeassistant.enabled, false, 'switched off by the owner: it stays off');
  }, { mut: (c) => { c.homeassistant.url = example; c.homeassistant.enabled = false; } });
  await withApp(async () => {
    prepareHaApp({ fresh: false });
    assert.equal(store.getConfig().homeassistant.url, example);
    assert.equal(haSettings().token, 'typed-by-hand');
  }, { mut: (c) => { c.homeassistant.url = example; }, secrets: { homeassistant: { token: 'typed-by-hand', url: example } } });
});

test('in the browser no address of the admin or its preview leaves the ingress path', { skip: skip || (findChrome() ? false : 'no Chrome') }, async () => {
  const { build } = await import('vite');
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-dist-'));
  await build({ configFile: path.resolve('vite.config.ts'), logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
  const chrome = await launchChrome();
  try {
    await withApp(async ({ url }) => {
      // Home Assistant: the app is under its ingress path, and whatever is asked for outside it is noted
      const outside = [];
      const inPath = [];
      const front = http.createServer((req, res) => {
        // its own page, with the sidebar's frame
        if (req.url === '/app/marco') return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><iframe style="width:1440px;height:880px" src="${BASE}/admin/"></iframe>`);
        if (!req.url.startsWith(`${BASE}/`)) {
          outside.push(req.url);
          res.writeHead(404).end();
          return;
        }
        const p = req.url.slice(BASE.length);
        inPath.push(p);
        const up = http.request(url + p, { method: req.method, headers: { ...req.headers, ...fromAna({ 'x-forwarded-host': req.headers.host }) } }, (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        });
        up.on('error', () => res.destroy());
        res.on('close', () => up.destroy());
        req.pipe(up);
      });
      await new Promise((r) => front.listen(0, '127.0.0.1', r));
      const at = `http://127.0.0.1:${front.address().port}${BASE}`;
      try {
        const page = await chrome.page(`${at}/admin/`, { width: 1440, height: 900 });
        await until(() => page.eval("!!document.querySelector('main h1')"), 'the admin', 20_000);
// every page of the menu (navFilter.ts, which imports without extensions, as Vite resolves them)
        const items = fs.readFileSync(path.resolve('web/admin/navFilter.ts'), 'utf8').split('NAV_ITEMS')[1];
        const pages = [...items.matchAll(/^ {2}\{ id: '([a-z]+)'/gm)].map((m) => m[1]);
        assert.ok(pages.length > 20, `only ${pages.length} pages in the menu`);
        for (const id of pages) {
          await page.eval(`location.hash = '#/${id}'`);
          await until(() => page.eval(`location.hash.startsWith('#/${id}') && !!document.querySelector('main h1')`), id, 10_000);
          await new Promise((r) => setTimeout(r, 150));
        }
        // "What's new": its own chunks and styles, and the display in a frame
        await page.eval("location.hash = '#/whats-new/1.0.0'");
        await until(() => page.eval("getComputedStyle(document.querySelector('.news') ?? document.body).display === 'grid' && !!document.querySelector('.news__dots')"), "what's new", 10_000);
        await page.eval("document.querySelectorAll('.news__dots button')[2].click()");
        await until(() => page.eval("!!document.querySelector('.news-tv iframe.is-ready')?.contentDocument.querySelector('#calendar .cell')"), 'the screen of a slide', 20_000);
        assert.deepEqual(await page.eval("document.cookie"), '');
        await page.close();
        // as Home Assistant shows it: the admin in its frame, and the preview of a screen in a frame of the admin
        const ha = await chrome.page(`http://127.0.0.1:${front.address().port}/app/marco`, { width: 1440, height: 900 });
        const adminDoc = "document.querySelector('iframe').contentDocument";
        await until(() => ha.eval(`!!${adminDoc}.querySelector('main h1')`), 'the admin in the sidebar', 20_000);
        await ha.eval("(document.querySelector('iframe').contentWindow.location.hash = '#/layout', 1)");
        await until(() => ha.eval(`!!${adminDoc}.querySelector('.preview iframe, .preview-col iframe')?.contentDocument?.querySelector('#app:not(.booting)')`), 'its preview', 20_000);
        await ha.close();
        const before = inPath.length;
        const screen = await chrome.page(`${at}/?preview=1&screen=${store.getConfig().screens[0].slug}`);
        await until(() => inPath.slice(before).some((p) => p.startsWith('/api/events')), 'the events of the preview', 20_000);
        await until(() => inPath.slice(before).some((p) => p.startsWith('/api/stream') || p.startsWith('/api/display/poll')), 'the live channel of the preview', 20_000);
        await screen.close();
        assert.deepEqual(outside.filter((p) => p !== '/favicon.ico'), []);
      } finally {
        front.closeAllConnections?.();
        await new Promise((r) => front.close(r));
      }
    }, { dist });
  } finally {
    await chrome.close();
    fs.rmSync(dist, { recursive: true, force: true });
  }
});
