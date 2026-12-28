// A display that starts while the server is down (web/display/offline/, server/offline.js): the built display from a
// real server on 127.0.0.1 (a secure context, as https is), in headless Chrome. After one good visit the server is
// stopped and the page opened again: it starts, shows its last events and photo and says how old they are; it goes on
// by itself when the server is back. Nothing is left once the link is revoked, keeping is turned off or the server no
// longer has the worker; what private mode hides is not shown; a new version is never answered with the old one.
import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess, displayKeyFor, regenerateKey, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { resetPhotoHistory } from '../photos.js';
import { scan } from '../photoFolders.js';
import { PATIENCE, findChrome, launchChrome } from './browser.js';
import { albumId, asset, fakeImmich } from './fakeImmich.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAF0lEQVR42mOMymtiIAUwMZAIRjXQRAMARxYBXP/o5IYAAAAASUVORK5CYII=', 'base64');
const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = findChrome();

/** The display built as version `version` into `out`. */
async function buildWeb(out, version) {
  const { build } = await import('vite');
  await build({ root: path.join(root, 'web'), configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', define: { __APP_VERSION__: JSON.stringify(version) }, build: { outDir: out, emptyOutDir: true } });
}

// in the page: what this origin keeps
const KEPT = `(async () => {
  const urls = [];
  let text = '';
  for (const k of await caches.keys()) {
    const c = await caches.open(k);
    for (const r of await c.keys()) {
      urls.push(k.replace(/-[0-9a-f]{16}$/, '') + ' ' + new URL(r.url).pathname + new URL(r.url).search);
      const a = await c.match(r);
      text += r.url + [...r.headers].join() + [...a.headers].join() + (/html|json/.test(a.headers.get('content-type')) ? await a.text() : '');
    }
  }
  return { urls, text, storage: Object.keys(localStorage).filter((k) => k.startsWith('cs.cache.')), workers: (await navigator.serviceWorker.getRegistrations()).length };
})()`;
const TEXT = `document.getElementById('app').innerText`;
const NOTE = `document.getElementById('offline-note').classList.contains('show') ? document.getElementById('offline-note').textContent : ''`;

describe('a display that starts while the server is down', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, port, browser, dists;
  let tz;

  const start = async (dist = dists.a, version = '1.0.0') => {
    setServerVersion(version);
    const app = createApp({ version, dist });
    server = await new Promise((resolve, reject) => {
      const sv = app.listen(port ?? 0, '127.0.0.1', () => resolve(sv));
      sv.on('error', reject);
    });
    port = server.address().port;
  };
  const stop = async () => {
    if (!server) return;
    closeAll();
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
    server = null;
  };
  const save = (fn) => {
    const c = structuredClone(store.getConfig());
    fn(c);
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    store.saveConfig(v.value, { backup: false });
  };
  const dentist = (title) => {
    const day = localDate(new Date(), tz);
    return { id: 'l_1', title, emoji: '', location: '', notes: '', allDay: true, date: day, endDate: day, startTime: '', endTime: '', countdown: false };
  };

  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-offline-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    dists = { a: path.join(dir, 'dist-a'), b: path.join(dir, 'dist-b') };
    await buildWeb(dists.a, '1.0.0');
    await buildWeb(dists.b, '2.0.0');
    const c = defaultConfig();
    tz = c.datetime.timezone;
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'private';
    c.screens[0].screen.language = 'en';
    Object.assign(c.screens[0].background, { source: 'gallery', order: 'name', intervalSec: 3600 });
    c.localEvents.items = [dentist('Dentist visit')];
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    fs.mkdirSync(path.join(dir, 'photos'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'photos', 'beach.png'), PNG);
    store.initStore(dir);
    resetPhotoHistory();
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    await ensurePassword();
    syncDisplayKeys();
    await start();
  });
  // every case begins with the server up, on the first version, and a browser that never saw it
  beforeEach(async () => {
    await browser?.close();
    browser = await launchChrome(chrome);
    await stop();
    delete process.env.MARCO_OFFLINE;
    applyPrivacy({ mode: 'off' });
    save((c) => {
      c.security.displayAccess = 'private';
      c.localEvents.items = [dentist('Dentist visit')];
      c.screens[0].privacy = { ...c.screens[0].privacy, hidePhotos: true, schedule: [] };
    });
    await start();
  });
  after(async () => {
    await browser?.close();
    await stop();
    delete process.env.MARCO_OFFLINE;
    globalThis.fetch = realFetch;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const link = () => `/d/${displayKeyFor(store.getConfig().screens[0].id)}`;
  // (in front, as a screen is: in a hidden page Chrome runs timers once a minute after a while)
  const open = async (url) => {
    const p = await browser.page('about:blank', { width: 1280, height: 720 });
    await p.send('Page.bringToFront');
    await p.send('Page.navigate', { url: `http://127.0.0.1:${port}${url}` });
    return p;
  };
  /** Wait until `expr` is true in the page. */
  async function until(p, expr, what, ms = 30_000) {
    const end = Date.now() + ms * PATIENCE;
    for (;;) {
      if (await p.eval(`Boolean(${expr})`).catch(() => false)) return;
      if (Date.now() > end) assert.fail(`${what}: ${JSON.stringify(await p.eval(`({ url: location.pathname, note: ${NOTE}, text: document.body.innerText.slice(0, 400) })`).catch((e) => e.message))}`);
      await wait(100);
    }
  }
  /** One good visit: the screen is up and what it needs to start without the server is kept. */
  async function goodVisit(p = '/') {
    const page = await open(p);
    await until(page, `${TEXT}.includes('Dentist')`, 'the screen shows its events');
    for (let i = 0; i < 150; i++) {
      const k = await page.eval(KEPT);
      if (k.urls.includes('marco-shell /pair') && k.urls.some((u) => u.startsWith('marco-photos ')) && k.storage.some((s) => s.includes('.a./api/photos'))) return { page, kept: k };
      await wait(150);
    }
    const { urls, storage } = await page.eval(KEPT);
    assert.fail(`not everything kept: ${JSON.stringify({ urls: urls.filter((u) => !u.includes('/assets/')), storage, media: await page.eval(`performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /media|picsum/.test(n))`) })}`);
  }

  test('it starts with its last events and photo, says how old they are, and goes on by itself when the server is back', { timeout: 180_000 }, async () => {
    const first = await goodVisit(link());
    const key = displayKeyFor(store.getConfig().screens[0].id);
    // the private key is nowhere in what other pages of this server could read, and neither is the family's data
    assert.ok(!first.kept.text.includes(key), 'the key is not in the kept files');
    assert.ok(!first.kept.text.includes('Dentist'), 'the kept page has no data');
    assert.ok(first.kept.urls.every((u) => u.startsWith('marco-shell /assets/') || u === 'marco-shell /pair' || /^marco-photos \/media\/photos\/beach\.png\?v=\w+$/.test(u)), JSON.stringify(first.kept.urls));
    await first.page.close();
    await stop();

    const p = await open(link());
    await until(p, `${TEXT}.includes('Dentist visit')`, 'the last events without the server');
    await until(p, `(${NOTE}).startsWith('Offline · last updated')`, 'how old it is');
    await until(p, `performance.getEntriesByType('resource').some((e) => e.name.includes('/media/photos/beach.png'))`, 'the last photo');
    assert.equal(await p.eval(`(async () => { const s = performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/media/photos/')); const i = new Image(); i.src = s; await i.decode(); return i.naturalWidth; })()`), 16);
    assert.equal(await p.eval(`document.getElementById('app').classList.contains('booting')`), false);

    // back, with something new: no reload needed
    await p.eval('window.__same = true');
    save((c) => { c.localEvents.items = [dentist('Swimming pool')]; });
    await start();
    await until(p, `${TEXT}.includes('Swimming pool')`, 'the new events', 60_000);
    await until(p, `(${NOTE}) === ''`, 'the note goes');
    assert.equal(await p.eval('window.__same'), true);
    await p.close();
  });

  test('a screen with the photos of a folder starts with the ones it showed', { timeout: 120_000 }, async () => {
    const nas = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-nas-')); // (never inside the data folder)
    fs.writeFileSync(path.join(nas, 'lake.png'), PNG);
    save((c) => {
      c.photoFolders = [{ id: 'pf_nas01', name: 'NAS', type: 'local', path: nas }];
      Object.assign(c.screens[0].background, { source: 'folder', folders: [{ id: 'pf_nas01', sub: '' }] });
    });
    process.env.MARCO_PHOTO_ROOTS = nas;
    try {
      await scan(store.getConfig().photoFolders[0]);
      const { page, kept } = await goodVisit(link());
      assert.ok(kept.urls.some((u) => u.startsWith('marco-photos /media/folders/')), JSON.stringify(kept.urls.filter((u) => !u.includes('/assets/'))));
      await page.close();
      await stop();
      const p = await open(link());
      await until(p, `${TEXT}.includes('Dentist visit')`, 'the last events');
      const shown = `performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/media/folders/'))`;
      await until(p, shown, 'the last photo');
      assert.ok(await p.eval(`(async () => { const i = new Image(); i.src = ${shown}; await i.decode(); return i.naturalWidth; })()`) > 0);
      await p.close();
    } finally {
      delete process.env.MARCO_PHOTO_ROOTS;
      fs.rmSync(nas, { recursive: true, force: true });
      save((c) => { Object.assign(c.screens[0].background, { source: 'gallery', folders: [] }); delete c.photoFolders; });
    }
  });

  test('open mode with Immich and a carousel: it starts with its photos while a screen of its menu is private', { timeout: 180_000 }, async () => {
    const fake = await fakeImmich({ version: '3.3.0', key: 'immich-key-0123456789', albums: [{ id: albumId(1), albumName: 'Summer', assets: [asset(1), asset(2)] }], thumb: (req, res) => { res.writeHead(200, { 'content-type': 'image/png' }); res.end(PNG); return true; } });
    const before = structuredClone(store.getConfig());
    store.updateSecrets((s) => { s.immich = { apiKey: 'immich-key-0123456789', origin: fake.url }; });
    save((c) => {
      c.security.displayAccess = 'open';
      c.immich = { enabled: true, url: fake.url, insecureTls: false };
      const [main] = c.screens;
      Object.assign(main.background, { source: 'immich', immich: { albumIds: [albumId(1)], favoritesOnly: false } });
      main.privacy.hidePhotos = false;
      const copy = (id, slug) => ({ ...structuredClone(main), id, slug, name: slug });
      c.screens.push(copy('s_two', 'two'), copy('s_guests', 'guests'));
      Object.assign(main.screen, { touch: true, touchMore: { menu: true, screens: ['s_guests'] } });
      c.carousels.items = [{ id: 'v_loop000001', name: 'Loop', slug: 'loop', enabled: true, steps: [main.id, 's_two'].map((screenId) => ({ screenId, seconds: 600 })) }];
    });
    const photos = (k) => k.urls.filter((u) => u.startsWith('marco-photos '));
    try {
      applyPrivacy({ mode: 'on', screenIds: ['s_guests'] });
      const { page, kept } = await goodVisit('/?screen=loop');
      assert.ok(photos(kept).every((u) => /^marco-photos \/media\/immich\/[-0-9a-f]+\?v=\w+(?:&[wh]=\d+)*$/.test(u)), JSON.stringify(photos(kept)));
      await page.close();
      await stop();
      const p = await open('/?screen=loop');
      await until(p, `${TEXT}.includes('Dentist visit')`, 'the last events without the server');
      const shown = `performance.getEntriesByType('resource').map((e) => e.name).find((n) => n.includes('/media/immich/'))`;
      await until(p, shown, 'the last photo');
      assert.equal(await p.eval(`(async () => { const i = new Image(); i.src = ${shown}; await i.decode(); return i.naturalWidth; })()`), 16);
      await p.close();
    } finally {
      await fake.stop();
      applyPrivacy({ mode: 'off' });
      store.saveConfig({ ...before, revision: store.getConfig().revision }, { backup: false });
    }
  });

  test('a revoked link leaves nothing: no files, no photos, no data, no worker', { timeout: 120_000 }, async () => {
    const old = link();
    const first = await goodVisit(old);
    await first.page.close();
    regenerateKey(store.getConfig().screens[0].id);
    const p = await open(old);
    await until(p, `document.querySelector('.wl--invalid')`, 'the link is no longer valid');
    let k;
    for (let i = 0; i < 50 && (!k || k.urls.length || k.storage.length || k.workers); i++) {
      k = await p.eval(KEPT);
      await wait(100);
    }
    assert.deepEqual({ urls: k.urls, storage: k.storage, workers: k.workers }, { urls: [], storage: [], workers: 0 });
    await p.close();
  });

  test('private mode forgets what it hides, and a period of its schedule that begins without the server shows only the time', { timeout: 180_000 }, async () => {
    const first = await goodVisit(link());
    applyPrivacy({ mode: 'on' });
    await until(first.page, `document.documentElement.classList.contains('is-private') && !${TEXT}.includes('Dentist')`, 'private');
    let k;
    for (let i = 0; i < 50; i++) {
      k = await first.page.eval(KEPT);
      if (!k.urls.some((u) => u.startsWith('marco-photos'))) break;
      await wait(100);
    }
    assert.ok(!k.urls.some((u) => u.startsWith('marco-photos')), JSON.stringify(k.urls));
    await until(first.page, `!JSON.stringify(Object.values(localStorage)).includes('Dentist') && Object.keys(localStorage).some((x) => /\\._?[a-z0-9_]*\\.?events$/i.test(x))`, 'no event kept from before');
    assert.equal(await first.page.eval(`JSON.stringify(Object.values(localStorage)).includes('beach.png')`), false);
    await first.page.close();
    await stop();
    const p = await open(link());
    await until(p, `(${NOTE}).startsWith('Offline')`, 'started without the server');
    assert.equal(await p.eval(`${TEXT}.includes('Dentist')`), false);
    await p.close();

    // a schedule: private from an hour ago for the kept config, which was not private when it was sent
    applyPrivacy({ mode: 'off' });
    save((c) => { c.screens[0].privacy.schedule = [{ id: 'p_1', enabled: true, days: [], from: '03:00', to: '03:01' }]; });
    await start();
    const second = await goodVisit(link());
    const cfgKey = `Object.keys(localStorage).find((k) => /^cs\\.cache\\.k_[^.]+\\.config$/.test(k))`;
    const ahead = await second.page.eval(`JSON.parse(localStorage.getItem(${cfgKey})).privacy.ahead`);
    assert.ok(ahead.length >= 14 && ahead.at(-1)[1] === null, JSON.stringify(ahead));
    await stop();
    await second.page.close();
    const q = await open(link());
    await until(q, `${TEXT}.includes('Dentist')`, 'outside the period the screen shows as always');
    await q.eval(`(() => { const k = ${cfgKey}; const c = JSON.parse(localStorage.getItem(k)); c.privacy.ahead = [[new Date(Date.now() - 3600e3).toISOString(), new Date(Date.now() + 3600e3).toISOString()]]; localStorage.setItem(k, JSON.stringify(c)); })()`);
    await q.send('Page.reload');
    await until(q, `document.documentElement.classList.contains('offline-private') && document.querySelector('#boot-shell.show .bs-time')?.textContent`, 'the clock alone');
    assert.equal(await q.eval(`getComputedStyle(document.getElementById('app')).visibility`), 'hidden');
    await q.close();
  });

  test('a new version is never answered with the old one, and takes its place', { timeout: 300_000 }, async () => {
    const version = (p) => p.eval(`document.querySelector('script[type=module]').src`);
    const first = await goodVisit(link());
    const old = await version(first.page);
    await first.page.close();
    await stop();
    // the old version starts without the server, and moves on to the new one once that is there
    const p = await open(link());
    await until(p, `(${NOTE}).startsWith('Offline')`, 'started without the server');
    assert.equal(await version(p), old);
    await start(dists.b, '2.0.0');
    await until(p, `document.querySelector('script[type=module]')?.src !== ${JSON.stringify(old)} && ${TEXT}.includes('Dentist')`, 'the new version', 90_000);
    const now = await version(p);
    // (on a busy machine Chrome can take a minute to ask for the new worker; until then the old version's files stay
    // whole, and the page itself comes from the server)
    let k;
    for (const end = Date.now() + 120_000; Date.now() < end;) {
      k = await p.eval(KEPT);
      if (k.text.includes(new URL(now).pathname) && !k.text.includes(new URL(old).pathname)) break;
      await wait(150);
    }
    assert.ok(k.text.includes(new URL(now).pathname) && !k.text.includes(new URL(old).pathname), 'only the new version is kept');
    await p.close();
    await stop();
    const q = await open(link());
    await until(q, `(${NOTE}).startsWith('Offline')`, 'started without the server');
    assert.equal(await version(q), now);
    await q.close();
  });

  test('turned off on the server, the worker deletes what it kept and itself', { timeout: 120_000 }, async () => {
    const first = await goodVisit(link());
    await first.page.close();
    process.env.MARCO_OFFLINE = '0';
    const p = await open(link());
    await until(p, `${TEXT}.includes('Dentist')`, 'the screen');
    let k;
    for (let i = 0; i < 100; i++) {
      k = await p.eval(KEPT);
      if (!k.urls.length && !k.workers) break;
      await wait(100);
    }
    assert.deepEqual({ urls: k.urls, workers: k.workers }, { urls: [], workers: 0 });
    await p.close();
  });

  test('a display at "/" keeps nothing of the admin opened in the same browser', { timeout: 120_000 }, async () => {
    save((c) => { c.security.displayAccess = 'open'; });
    const first = await goodVisit(`/?screen=${store.getConfig().screens[0].slug}`);
    await first.page.close();
    const a = await open('/admin/');
    await until(a, `document.querySelector('input[type=password]')`, 'the admin');
    await a.eval(`fetch('/media/photos/beach.png?v=admin').then((r) => r.status)`);
    await wait(500);
    const k = await a.eval(KEPT);
    assert.ok(k.urls.length > 5);
    assert.deepEqual(k.urls.filter((u) => /admin/.test(u)), []);
    await a.close();
    await stop();
    // the admin is not there without the server: the browser's own error page
    const b = await browser.page('about:blank');
    const nav = await b.send('Page.navigate', { url: `http://127.0.0.1:${port}/admin/` });
    assert.equal(nav.errorText, 'net::ERR_CONNECTION_REFUSED');
    await b.close();
  });
});
