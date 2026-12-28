// What must not stay in a browser, and what pages may run there, on the built pages from a real server in headless
// Chrome: private mode empties the screens of a carousel also when the next request fails, a display opened with the
// admin session (or with MARCO_OFFLINE=0) keeps nothing, the lists of a phone go with its access, the display does not
// start inside a web widget's frame while every preview of the admin does, and the pages run under their script policy.
import { describe, test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess, displayKeyFor, syncDisplayKeys } from '../displayAccess.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import { _resetLists, addItems, listItems } from '../lists.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { PATIENCE, findChrome, launchChrome } from './browser.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const chrome = findChrome();
const LIST = 'tb_shop';
const [A, B] = ['s_hall', 's_kitchen'];
const PASSWORD = 'secret-pass-123';

// in every page, before anything of it runs: requests that fail while __down says so, and what the policy refused
const PROBE = `(() => {
  const f = window.fetch;
  window.__down = [];
  window.fetch = (u, o) => (window.__down.some((x) => String(u).includes(x)) ? Promise.reject(new TypeError('down')) : f(u, o));
  window.__csp = [];
  addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.effectiveDirective + ' ' + e.blockedURI));
})()`;
const TEXT = 'document.body.innerText';
/** The time and the date alone. */
const COVERED = `document.documentElement.classList.contains('offline-private') && /\\d:\\d\\d/.test(document.querySelector('#boot-shell.show .bs-time')?.textContent) && !!document.querySelector('#boot-shell .bs-date').textContent && getComputedStyle(document.getElementById('app')).visibility === 'hidden'`;
const KEPT = `Object.keys(localStorage).filter((k) => /^(cs\\.cache|marco\\.timers)\\./.test(k))`;
/** A page of one line of text. */
const PDF = (() => {
  const o = (n, dict, data) => Buffer.concat([Buffer.from(`${n} 0 obj\n${data ? `<< ${dict} /Length ${data.length} >>\nstream\n` : dict}`), data ?? Buffer.alloc(0), Buffer.from(`${data ? '\nendstream' : ''}\nendobj\n`)]);
  return Buffer.concat([
    Buffer.from('%PDF-1.7\n'), o(1, '<< /Type /Catalog /Pages 2 0 R >>'), o(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> >> >>'),
    o(3, '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>'), o(4, '/Filter /FlateDecode', zlib.deflateSync(Buffer.from(`BT /F1 12 Tf 60 700 Td (Parents evening on ${new Date(Date.now() + 60 * 86_400_000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })} at 17:30) Tj ET`))),
    o(5, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'), Buffer.from('trailer\n<< /Root 1 0 R >>\n%%EOF'),
  ]);
})();

describe('what stays in a browser and what may run there', { skip: !chrome && 'no Chrome' }, () => {
  let dir, dist, server, port, browser, base;
  /** requests of the display's config, by the address they were for */
  let asked = [];

  const save = (fn) => {
    const c = structuredClone(store.getConfig());
    fn(c);
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    store.saveConfig(v.value, { backup: false });
  };
  const event = (id, title) => {
    const day = localDate(new Date(), store.getConfig()?.datetime.timezone ?? 'Europe/Lisbon');
    return { id, title, emoji: '', location: '', notes: '', allDay: true, date: day, endDate: day, startTime: '', endTime: '', countdown: false };
  };
  async function init({ password = true } = {}) {
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-private-'));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'private';
    c.screens = [[A, 'hall'], [B, 'kitchen']].map(([id, slug]) => defaultScreenProfile({ id, slug, name: slug }));
    for (const s of c.screens) Object.assign(s.screen, { language: 'en' });
    // the kitchen says who it is, in its own words, which private mode does not filter
    Object.assign(c.screens[1].message, { enabled: true, text: 'Kitchen here', emoji: '' });
    c.screens[0].screen.touch = c.screens[1].screen.touch = false;
    c.defaultScreen = A;
    c.localEvents.items = [event('l_1', 'Dentist visit')];
    c.carousels.items = [{ id: 'v_loop', slug: 'loop', name: 'Loop', enabled: true, transition: 'none', steps: [{ screenId: A, seconds: 10 }, { screenId: B, seconds: 10 }] }];
    c.todo.boards = [{ id: LIST, name: 'Shop', kind: 'shopping', emoji: '' }];
    c.todo.familyLists = [LIST];
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    if (password) fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword(PASSWORD), passwordIsDefault: false }));
    store.initStore(dir);
    for (const reset of [_resetDisplays, _resetPoll, _resetDisplayAccess, _resetPrivacy, _resetFamilyAccess, _resetLists, _resetLoginLimits]) reset();
    await ensurePassword();
    syncDisplayKeys();
  }

  before(async () => {
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    dist = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-private-dist-'));
    const { build } = await import('vite');
    await build({ root: path.join(root, 'web'), configFile: path.join(root, 'vite.config.ts'), logLevel: 'error', define: { __APP_VERSION__: '"1.0.0"' }, build: { outDir: dist, emptyOutDir: true } });
    setServerVersion('1.0.0');
    await init();
    const app = createApp({ version: '1.0.0', dist });
    server = http.createServer((req, res) => {
      if (req.url.startsWith('/api/display/config')) asked.push(`${req.headers.host}${req.url}`);
      app(req, res);
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    port = server.address().port;
    base = `http://127.0.0.1:${port}`;
  });
  beforeEach(async () => {
    await browser?.close();
    browser = await launchChrome(chrome);
    delete process.env.MARCO_OFFLINE;
    applyPrivacy({ mode: 'off' });
    _resetLoginLimits();
  });
  after(async () => {
    await browser?.close();
    closeAll();
    server?.closeAllConnections();
    if (server) await new Promise((r) => server.close(r));
    delete process.env.MARCO_OFFLINE;
    globalThis.fetch = realFetch;
    _resetPrivacy();
    for (const d of [dir, dist]) if (d) fs.rmSync(d, { recursive: true, force: true });
  });

  async function open(url, size = { width: 1440, height: 900 }) {
    const p = await browser.page('about:blank', size);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
    await p.send('Page.bringToFront');
    await p.send('Page.navigate', { url: url.startsWith('http') ? url : base + url });
    return p;
  }
  async function until(p, expr, what, ms = 30_000) {
    const end = Date.now() + ms * PATIENCE;
    for (;;) {
      const v = await p.eval(expr).catch(() => null);
      if (v) return v;
      if (Date.now() > end) assert.fail(`${what}: ${await p.eval(`JSON.stringify([location.href, document.documentElement.className, ${TEXT}.slice(0, 500), window.__csp])`).catch((e) => e.message)}`);
      await wait(100);
    }
  }
  /** Every reading of `expr` until it is `last`; fails at once when `never` is on the page. */
  async function watch(p, last, never, what, ms = 30_000) {
    const end = Date.now() + ms;
    for (;;) {
      const [bad, ok] = await p.eval(`[${TEXT}.includes(${JSON.stringify(never)}) && getComputedStyle(document.getElementById('app')).visibility !== 'hidden', Boolean(${last})]`);
      assert.ok(!bad, `${what}: "${never}" is on the screen`);
      if (ok) return;
      if (Date.now() > end) assert.fail(`${what}: ${await p.eval(`JSON.stringify([document.documentElement.className, ${TEXT}.slice(0, 400)])`)}`);
      await wait(50);
    }
  }
  const stored = (p, text) => p.eval(`JSON.stringify(Object.entries(localStorage)).includes(${JSON.stringify(text)})`);
  const signIn = (p) => p.eval(`fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: '${PASSWORD}' }) }).then((r) => r.status)`);
  const call = async (method, url, body, cookie = '') => (await fetch(base + url, { method, headers: { cookie, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined })).json();
  const admin = async () => (await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: PASSWORD }) })).headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
  /** Errors of the console, but for requests that are refused before a sign-in. */
  const errors = (p) => p.errors().map((e) => JSON.stringify(e.params.exceptionDetails ?? e.params.args)).filter((x) => !/Failed to load resource/.test(x));

  // ---- 1. private mode
  for (const [name, down] of [['no request is answered', ['/api/']], ['only the events are not answered', ['/api/events']]]) {
    test(`a carousel screen that goes private while another is on, and ${name}: its turn shows the time and the date`, { timeout: 240_000 }, async () => {
      const p = await open(`/d/${displayKeyFor(store.getConfig().carousels.items[0].id)}`);
      await until(p, `${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist')`, 'the kitchen before', 60_000);
      await until(p, `!${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist')`, 'the hall');
      await p.eval(`(window.__down = ${JSON.stringify(down)}, 1)`);
      applyPrivacy({ mode: 'on', screenIds: [B] });
      await until(p, `!Object.entries(localStorage).some(([k, v]) => k.includes('.m.${B}.') && /Dentist|Kitchen here/.test(v))`, 'nothing of it is kept');
      await until(p, COVERED, 'the kitchen has its turn', 25_000);
      // the whole turn, and the hall after it as always
      const end = Date.now() + 25_000;
      await until(p, `!document.getElementById('app').textContent.includes('Dentist')`, 'not in the page either (its rows are gone in a moment)', 2000);
      while (await p.eval(COVERED)) {
        assert.ok(Date.now() < end);
        await wait(100);
      }
      await until(p, `!${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist')`, 'the hall again');
      assert.equal(await p.eval(`Object.entries(localStorage).some(([k, v]) => k.includes('.m.${B}.') && /Dentist/.test(v))`), false, 'not kept again');
      // asked again: what private mode lets through
      await p.eval('(window.__down = [], 1)');
      await until(p, `document.documentElement.classList.contains('is-private') && ${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Busy')`, 'the kitchen, filtered', 60_000);
      assert.equal(await p.eval(`${TEXT}.includes('Dentist')`), false);
      await p.close();
    });
  }

  test('the settings are saved and the server goes away: the carousel keeps its last data; after a cut of the live events it does not', { timeout: 240_000 }, async () => {
    const p = await open(`/d/${displayKeyFor(store.getConfig().carousels.items[0].id)}`);
    const hall = `!${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist') && !(${COVERED})`;
    const kitchen = `${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist') && !(${COVERED})`;
    await until(p, kitchen, 'the kitchen before', 60_000);
    await until(p, hall, 'the hall');
    await p.eval(`(window.__down = ['/api/'], 1)`);
    save((c) => { c.screens[0].message.text = 'x'; });
    await until(p, `(${kitchen}) || (${COVERED})`, 'its turn', 25_000);
    assert.equal(await p.eval(COVERED), false, 'what it had');
    await until(p, hall, 'the hall again', 25_000);
    // the live events break off and come back (the display asks nothing else of the server)
    closeAll();
    server.closeAllConnections();
    await until(p, COVERED, 'only the time: private mode may have begun', 60_000);
    // the settings say it did not, and the events are still slow, as while a restarted server reads the calendars
    await p.eval(`(window.__down = ['/api/events'], 1)`);
    await until(p, `!(${COVERED}) && ${TEXT}.includes('Dentist')`, 'not private: its last events', 40_000);
    await p.close();
  });

  test('a server that starts again and is slow with the events: a carousel and a plain screen keep their last ones', { timeout: 240_000 }, async () => {
    const HANG = `(() => { const f = window.fetch; window.fetch = (u, o) => (String(u).includes('/api/events') ? new Promise((_, no) => { o?.signal?.addEventListener('abort', () => no(new TypeError('timeout'))); }) : f(u, o)); return 1; })()`;
    const loop = await open(`/d/${displayKeyFor(store.getConfig().carousels.items[0].id)}`);
    const plain = await open(`/d/${displayKeyFor(B)}`);
    await until(plain, `${TEXT}.includes('Dentist')`, 'the plain screen');
    await loop.send('Page.bringToFront');
    await until(loop, `${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist')`, 'the kitchen', 60_000);
    await until(loop, `!${TEXT}.includes('Kitchen here') && ${TEXT}.includes('Dentist')`, 'the hall');
    for (const p of [loop, plain]) await p.eval(HANG);
    closeAll();
    server.closeAllConnections();
    const seen = new Set();
    for (const end = Date.now() + 45_000; Date.now() < end; await wait(200)) {
      for (const p of [loop, plain]) assert.ok(await p.eval(`${TEXT}.includes('Dentist') && !(${COVERED})`), p === loop ? 'the carousel' : 'the plain screen');
      seen.add(await loop.eval(`${TEXT}.includes('Kitchen here')`));
    }
    assert.equal(seen.size, 2, 'and the carousel goes on turning');
    await loop.close();
    await plain.close();
  });

  test('the screen on display goes private and the server does not answer, or only half: the time and the date until it does', { timeout: 180_000 }, async () => {
    for (const down of [['/api/events'], ['/api/']]) {
      applyPrivacy({ mode: 'off' });
      const p = await open(`/d/${displayKeyFor(B)}`);
      await until(p, `${TEXT}.includes('Dentist') && ${TEXT}.includes('Kitchen here')`, 'the screen');
      await p.eval(`(window.__down = ${JSON.stringify(down)}, 1)`);
      applyPrivacy({ mode: 'on', screenIds: [B] });
      await until(p, COVERED, 'only the time', 5000);
      await until(p, `!document.body.textContent.includes('Dentist')`, 'not in the page either', 2000);
      assert.equal(await stored(p, 'Dentist'), false);
      if (down[0] === '/api/') {
        // started again without an answer: nothing from before comes back
        assert.equal(await stored(p, 'Kitchen here'), false);
        // (nor what the server writes into the page itself)
        await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.__down.push('/api/'); new MutationObserver(() => document.getElementById('marco-boot')?.remove()).observe(document, { childList: true, subtree: true })` });
        await p.send('Page.reload');
        await until(p, COVERED, 'only the time after a reload');
      }
      await p.eval('(window.__down = [], 1)');
      await watch(p, `document.documentElement.classList.contains('is-private') && ${TEXT}.includes('Busy') && !(${COVERED})`, 'Dentist', 'filtered', 40_000);
      await p.close();
    }
  });

  test('with the server there, private mode on and off goes straight from one to the other', { timeout: 120_000 }, async () => {
    const p = await open(`/d/${displayKeyFor(B)}`);
    await until(p, `${TEXT}.includes('Dentist') && !document.getElementById('boot-shell')`, 'the screen');
    await p.eval(`(window.__shell = 0, new MutationObserver(() => { if (document.getElementById('boot-shell')) window.__shell++; }).observe(document.body, { childList: true }), 1)`);
    applyPrivacy({ mode: 'on', screenIds: [B] });
    await until(p, `document.documentElement.classList.contains('is-private') && ${TEXT}.includes('Busy') && !${TEXT}.includes('Dentist')`, 'private', 5000);
    applyPrivacy({ mode: 'off', screenIds: [B] });
    await until(p, `!document.documentElement.classList.contains('is-private') && ${TEXT}.includes('Dentist')`, 'and back', 5000);
    assert.equal(await p.eval('window.__shell'), 0);
    assert.deepEqual(errors(p), []);
    await p.close();
  });

  // ---- 2. the admin session, MARCO_OFFLINE=0
  test('a display opened with the admin session keeps nothing, and what was there goes; so does MARCO_OFFLINE=0', { timeout: 180_000 }, async () => {
    const p = await open('/admin/');
    await until(p, `document.querySelector('input[type=password]')`, 'the sign-in');
    assert.equal(await signIn(p), 200);
    await p.eval(`(localStorage.setItem('cs.cache._default.events', '{"events":[{"title":"Old secret"}]}'), localStorage.setItem('marco.timers._default', '{"items":[]}'), 1)`);
    await p.send('Page.navigate', { url: `${base}/?screen=kitchen` });
    await until(p, `${TEXT}.includes('Dentist')`, 'the screen');
    await wait(6000); // (the worker and the other answers come a few seconds later)
    assert.deepEqual(await p.eval(KEPT), []);
    assert.equal(await p.eval(`navigator.serviceWorker.getRegistrations().then(async (r) => r.length + (await caches.keys()).length)`), 0);

    // a private link in the same browser keeps its data, until it may not
    await p.send('Page.navigate', { url: `${base}/d/${displayKeyFor(B)}` });
    await until(p, `${TEXT}.includes('Dentist') && ${KEPT}.some((k) => k.endsWith('.events'))`, 'a display of its own');
    process.env.MARCO_OFFLINE = '0';
    await p.send('Page.reload');
    await until(p, `${TEXT}.includes('Dentist') && !${KEPT}.length`, 'nothing is kept');
    await wait(3000);
    assert.deepEqual(await p.eval(KEPT), []);
    await p.close();
  });

  test('signing out of the admin takes what the screens opened there kept', { timeout: 120_000 }, async () => {
    const p = await open(`/d/${displayKeyFor(B)}`);
    await until(p, `${TEXT}.includes('Dentist') && ${KEPT}.some((k) => k.endsWith('.events'))`, 'the screen');
    await until(p, `navigator.serviceWorker.getRegistrations().then((r) => r.length)`, 'its worker');
    assert.equal(await signIn(p), 200);
    await p.send('Page.navigate', { url: `${base}/admin/` });
    await until(p, `document.querySelector('main h1')`, 'the admin');
    await p.eval(`(document.querySelector('.avatar-btn').click(), 1)`);
    await until(p, `document.querySelector('button.menu__item--danger')`, 'the menu');
    await p.eval(`(document.querySelector('button.menu__item--danger').click(), 1)`);
    await until(p, `document.querySelector('input[type=password]')`, 'signed out');
    assert.deepEqual(await p.eval(KEPT), []);
    assert.equal(await p.eval(`navigator.serviceWorker.getRegistrations().then(async (r) => r.length + (await caches.keys()).filter((k) => k.startsWith('marco-')).length)`), 0);
    await p.close();
  });

  // ---- 3. the lists of a phone
  const LISTS = (page) => `Object.entries(localStorage).filter(([k]) => k.startsWith('marco.${page}.lists.'))`;
  const phone = { width: 390, height: 844 };
  test('a phone whose access, or only its lists, went away keeps none of them; the next person neither sees nor sends them', { timeout: 180_000 }, async () => {
    const cookie = await admin();
    const person = (name) => call('POST', '/api/admin/family-access', { name, perms: { lists: true } }, cookie);
    const ana = await person('Ana');
    const bea = await person('Bea');
    addItems(LIST, ['milk']);
    const p = await open(ana.link.path, phone);
    await until(p, `${LISTS('member')}.some(([, v]) => v.includes('milk'))`, 'the lists are kept');
    // she writes without a connection, and the page is closed
    const queue = async () => {
      await p.eval(`(localStorage.setItem('marco.member.lists.queue', JSON.stringify([{ op: 'add', id: 't_00000000000000aa', list: '${LIST}', text: 'a present for Bea' }])), 1)`);
      await p.send('Page.navigate', { url: 'about:blank' });
    };
    await queue();
    // Bea signs in on that phone
    await p.send('Page.navigate', { url: base + bea.link.path });
    await until(p, `${TEXT}.includes('Bea')`, 'Bea is in');
    await until(p, `${LISTS('member')}.some(([, v]) => v.includes('milk'))`, 'her lists');
    await wait(1500);
    assert.deepEqual(listItems(LIST).map((i) => i.text), ['milk'], 'nothing of Ana was sent');
    assert.equal(await stored(p, 'a present'), false);
    // her own queue does go
    await queue();
    await p.send('Page.navigate', { url: `${base}/my` });
    for (let i = 0; i < 100 && listItems(LIST).length < 2; i++) await wait(100);
    assert.equal(listItems(LIST).length, 2, 'what she wrote herself is sent');
    // the lists alone
    await p.send('Page.navigate', { url: 'about:blank' });
    await call('PATCH', `/api/admin/family-access/${bea.person.id}`, { perms: { lists: false, todo: true } }, cookie);
    await p.send('Page.navigate', { url: `${base}/my` });
    await until(p, `${TEXT}.includes('Bea')`, 'still in');
    await until(p, `!${LISTS('member')}.length`, 'no lists');
    // everything
    await call('PATCH', `/api/admin/family-access/${bea.person.id}`, { perms: { lists: true } }, cookie);
    await p.send('Page.reload');
    await until(p, `${LISTS('member')}.some(([, v]) => v.includes('milk'))`, 'again');
    await p.send('Page.navigate', { url: 'about:blank' });
    await call('DELETE', `/api/admin/family-access/${bea.person.id}`, undefined, cookie);
    await p.send('Page.navigate', { url: `${base}/my` });
    await until(p, `document.querySelector('.m-code')`, 'asks for a code');
    await until(p, `!${LISTS('member')}.length`, 'nothing left');
    await p.close();
  });

  test('a phone that only cannot reach the server keeps its lists and what it wrote', { timeout: 120_000 }, async () => {
    const cookie = await admin();
    const eva = await call('POST', '/api/admin/family-access', { name: 'Eva', perms: { lists: true } }, cookie);
    const p = await open(eva.link.path, phone);
    await until(p, `${LISTS('member')}.some(([, v]) => v.includes('milk'))`, 'the lists');
    await p.eval(`(localStorage.setItem('marco.member.lists.queue', JSON.stringify([{ op: 'add', id: 't_00000000000000bb', list: '${LIST}', text: 'olives' }])), 1)`);
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `if (sessionStorage.getItem('down')) window.__down.push('/api/')` });
    await p.eval(`(sessionStorage.setItem('down', '1'), location.href = '/my', 1)`);
    await until(p, `document.querySelector('.m-code')`, 'no answer');
    assert.equal(await stored(p, 'olives'), true);
    await p.eval(`(sessionStorage.removeItem('down'), location.reload(), 1)`);
    for (let i = 0; i < 100 && !listItems(LIST).some((x) => x.text === 'olives'); i++) await wait(100);
    assert.ok(listItems(LIST).some((x) => x.text === 'olives'));
    await p.close();
  });

  test('the family page forgets the lists when its link stops working and when it shows none', { timeout: 120_000 }, async () => {
    const cookie = await admin();
    save((c) => { c.family.enabled = true; });
    const link = async () => new URL((await call('POST', '/api/admin/family/link', {}, cookie)).link?.path ?? (await call('GET', '/api/admin/family', undefined, cookie)).link.path, base).pathname;
    const first = await link();
    const p = await open(first, phone);
    await until(p, `${LISTS('family')}.some(([, v]) => v.includes('milk'))`, 'the lists are kept');
    await p.send('Page.navigate', { url: 'about:blank' });
    save((c) => { c.todo.familyLists = []; });
    await p.send('Page.navigate', { url: base + first });
    await until(p, `document.querySelector('main, #app > *') && !${LISTS('family')}.length`, 'a page without lists');
    save((c) => { c.todo.familyLists = [LIST]; });
    await p.send('Page.reload');
    await until(p, `${LISTS('family')}.some(([, v]) => v.includes('milk'))`, 'again');
    await p.send('Page.navigate', { url: 'about:blank' });
    await link();
    await p.send('Page.navigate', { url: base + first });
    await until(p, `${TEXT}.includes('🔒')`, 'the link no longer works');
    await until(p, `!${LISTS('family')}.length`, 'nothing left');
    assert.deepEqual(errors(p), []);
    await p.close();
  });

  // ---- 4. frames
  test('over plain http, the page of a web widget cannot start Marco inside its own frame', { timeout: 120_000 }, async () => {
    let to = '';
    const evil = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><p>widget</p><script>setTimeout(() => { location.href = ${JSON.stringify(to)}; }, 300)</script>`));
    await new Promise((r) => evil.listen(0, '127.0.0.1', r));
    const lan = `http://marco.lan:${port}`; // (not a secure context: browsers send no Sec-Fetch-Dest)
    await browser.close();
    browser = await launchChrome(chrome, { online: true, args: ['--host-resolver-rules=MAP *.lan 127.0.0.1, MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    save((c) => {
      c.security.displayAccess = 'open';
      c.widgets = [{ id: 'w_evil', type: 'web', name: 'Evil', options: { url: `http://evil.lan:${evil.address().port}/`, refreshSec: 0, fit: 'cover', bust: false } }];
      c.screens[1].widgets = [{ widgetId: 'w_evil', place: 'corner', corner: 'br', size: 'm' }];
    });
    try {
      for (const q of ['screen=kitchen', 'screen=kitchen&preview=1']) {
        to = `${lan}/?${q}`;
        asked = [];
        const p = await open(`${lan}/?screen=kitchen`);
        await until(p, `[...document.querySelectorAll('iframe.uw-media')].some((f) => { try { return f.contentWindow.location.host === location.host && f.contentDocument.readyState === 'complete'; } catch { return false; } })`, 'the widget sent its frame to Marco');
        await wait(2500);
        assert.deepEqual(await p.eval(`(() => { const d = document.querySelector('iframe.uw-media').contentDocument; return [d.querySelectorAll('#app, iframe').length, d.body.childElementCount]; })()`), [0, 0], q);
        assert.equal(asked.length, 1, `only the screen itself asked: ${asked}`);
        assert.ok(await p.eval(`${TEXT}.includes('Dentist')`), 'the screen goes on');
        await p.close();
      }
    } finally {
      evil.close();
      save((c) => { c.security.displayAccess = 'private'; c.widgets = []; c.screens[1].widgets = []; });
    }
  });

  test('the demo runs in a frame of another site', { timeout: 60_000 }, async () => {
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
    const files = http.createServer((req, res) => {
      const f = path.join(dist, req.url.split('?')[0] === '/' ? 'index.html' : req.url.split('?')[0]);
      if (!fs.existsSync(f)) return res.writeHead(404).end();
      res.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream' }).end(fs.readFileSync(f));
    });
    await new Promise((r) => files.listen(0, '127.0.0.1', r));
    const { port } = files.address(); // (asked for the icon after it closed, it has none)
    const site = http.createServer((req, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><iframe width="1200" height="700" src="http://127.0.0.1:${port}/?demo=1&lang=en&lite=1"></iframe>`));
    await new Promise((r) => site.listen(0, '127.0.0.1', r));
    try {
      // (one process for both, so the page of the frame can be looked into)
      const p = await open(`http://127.0.0.1:${site.address().port}/`);
      const ids = new Set();
      p.on((m) => { if (m.method === 'Runtime.executionContextCreated') ids.add(m.params.context.id); });
      let seen = false;
      for (let i = 0; i < 150 && !seen; i++) {
        await wait(100);
        for (const contextId of ids) {
          const r = await p.send('Runtime.evaluate', { contextId, expression: `window.parent !== window && !!document.querySelector('#app:not(.booting)') && document.body.innerText.length > 100`, returnByValue: true }).catch(() => null);
          seen ||= r?.result?.value === true;
        }
      }
      assert.ok(seen, 'the demo is on');
      await p.close();
    } finally {
      files.close();
      site.close();
    }
  });

  // ---- 5. the policy of the pages, and the previews
  test('the admin runs under its policy: every page, the previews in them, the editor, and a PDF', { timeout: 280_000 }, async () => {
    save((c) => {
      c.screens[1].layout.preset = 'canvas';
      c.screens[1].canvas.items = [{ id: 'cv_agenda01', kind: 'calendar.agenda', pos: { zone: 'main', x: 0, y: 0, size: 'm' }, props: {} }];
    });
    const p = await open('/admin/', { width: 1600, height: 1000 });
    await until(p, `document.querySelector('input[type=password]')`, 'the sign-in');
    assert.equal(await signIn(p), 200);
    await p.eval(`(localStorage.setItem('calendar-admin.lang', 'en'), localStorage.setItem('calendar-admin.screen', '${B}'), location.reload(), 1)`);
    await until(p, `document.querySelector('main h1')`, 'the admin');
    const items = fs.readFileSync(path.join(root, 'web/admin/navFilter.ts'), 'utf8').split('NAV_ITEMS')[1];
    const pages = [...items.matchAll(/^ {2}\{ id: '([a-z]+)'/gm)].map((m) => m[1]);
    const framed = [];
    // every frame of the page that is the display's: started, with something on it
    const FRAMES = `[...document.querySelectorAll('main iframe, .preview iframe, .bld-stage iframe')].filter((f) => f.src)`;
    for (const id of pages) {
      await p.eval(`(location.hash = '#/${id}', 1)`);
      await until(p, `location.hash.startsWith('#/${id}') && document.querySelector('main h1')`, id);
      await wait(500);
      if (!(await p.eval(`${FRAMES}.length`))) continue;
      framed.push(id);
      await until(p, `${FRAMES}.every((f) => f.contentDocument?.querySelector('#app:not(.booting)') && f.contentDocument.body.innerText.length > 5)`, `the preview of ${id}`);
    }
    assert.ok(framed.length >= 3, `previews on ${framed}`);
    await p.eval(`(location.hash = '#/layout', 1)`);
    await until(p, `document.querySelector('.canvas-card__thumb')?.click() ?? document.querySelector('.bld-stage iframe')`, 'the editor');
    await until(p, `document.querySelector('.bld-stage iframe')?.contentDocument?.querySelector('#canvas .cv-item')`, 'the editor with its screen');

    // a PDF: read in the browser, its events ready to look at
    await p.eval(`(location.reload(), 1)`);
    await p.eval(`(location.hash = '#/local', 1)`).catch(() => undefined);
    await until(p, `[...document.querySelectorAll('main button')].find((x) => x.textContent.includes('From a photo'))?.click() === undefined && !!document.querySelector('.i-picks')`, 'the import');
    const pick = (sel, name, type, data) => p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const d = new DataTransfer(); d.items.add(new File([Uint8Array.from(atob('${data.toString('base64')}'), (c) => c.charCodeAt(0))], '${name}', { type: '${type}' })); i.files = d.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
    await pick('input[type=file][multiple]', 'letter.pdf', 'application/pdf', PDF);
    await until(p, `/letter\\.pdf\\s+1 page/.test(document.querySelector('.i-files')?.innerText)`, 'the PDF is read');
    await p.eval(`(document.querySelector('.i-actions .is-main').click(), 1)`);
    await until(p, `/Parents evening/.test(document.querySelector('.modal, dialog, [role="dialog"]')?.innerText + [...document.querySelectorAll('.i-edit input')].map((x) => x.value))`, 'its event');

    // HEIC photos are opened by a worker made from a blob
    assert.equal(await p.eval(`new Promise((r) => { const w = new Worker(URL.createObjectURL(new Blob(['postMessage(1)']))); w.onmessage = () => r('runs'); w.onerror = () => r('refused'); })`), 'runs');
    assert.deepEqual(await p.eval('window.__csp'), []);
    assert.deepEqual(errors(p), []);
    // and what the policy is for
    assert.deepEqual(await p.eval(`(async () => { const s = document.createElement('script'); s.textContent = 'window.__ran = 1'; document.body.append(s); await new Promise((r) => setTimeout(r, 200)); return [window.__ran ?? 0, window.__csp]; })()`), [0, ['script-src-elem inline']]);
    await p.close();
  });

  test('a fresh install: the setup wizard runs under the policy too', { timeout: 60_000 }, async () => {
    const had = dir;
    dir = '';
    await init({ password: false });
    try {
      const p = await open('/admin/');
      await until(p, `document.querySelector('[class^="wz"], [class*=" wz"]')`, 'the wizard');
      await wait(500);
      assert.deepEqual([await p.eval('window.__csp'), errors(p)], [[], []]);
      await p.close();
    } finally {
      fs.rmSync(had, { recursive: true, force: true });
    }
  });

  test('every page says its policy, by its address and by its file name', async () => {
    for (const u of ['/admin', '/admin/', '/admin/index.html', '/f', '/f/x', '/family/index.html', '/my', '/my/x', '/member/index.html']) {
      const r = await fetch(base + u);
      assert.equal(r.headers.get('content-security-policy'), "script-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'self'", u);
      assert.ok(![...(await r.text()).matchAll(/<script\b([^>]*)>([^<]*)/g)].some(([, attrs, code]) => !/\ssrc="/.test(attrs) || code.trim()), `${u}: no script in the page itself`);
    }
  });
});
