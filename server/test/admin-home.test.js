// The admin's Home page layout (#58): config.admin.home in core/homeCore.js and validateConfig (stored only when it
// differs from the default, unknown cards dropped, missing ones last and hidden), the rows the page draws, and
// PUT /api/admin/config keeping it (behind the admin session, never in what a screen gets).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig, mergeDefaults } from '../core/validate.js';
import { displayConfig } from '../core/screens.js';
import { defaultHomeCards, homeCards, homeRows, HOME_CARD_IDS, isDefaultHome, MAX_HOME_SHORTCUTS, sanitizeHome } from '../core/homeCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays } from '../displays.js';
import { _resetDisplayAccess } from '../displayAccess.js';

const ids = (cards) => cards.map((c) => c.id);

test('homeCore: the default is the Home page as it was, the new cards hidden', () => {
  const d = defaultHomeCards();
  assert.deepEqual(ids(d.filter((c) => !c.hidden)), ['quick', 'screens', 'weather', 'events', 'health', 'activity', 'alerts']);
  assert.deepEqual(ids(d.filter((c) => c.hidden)), ['shortcuts', 'redeem', 'stars', 'todo', 'requests']);
  assert.equal(d.find((c) => c.id === 'quick').width, 'full');
  assert.ok(isDefaultHome(homeCards(undefined)));
  // two columns as before: screens, events, activity on the left; weather, health, alerts on the right
  const rows = homeRows(d);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].kind, 'full');
  assert.deepEqual(ids(rows[1].left), ['screens', 'events', 'activity']);
  assert.deepEqual(ids(rows[1].right), ['weather', 'health', 'alerts']);
});

test('homeCore: unknown and repeated cards go, missing ones come back hidden at the end, bad values are fixed', () => {
  const out = homeCards({
    cards: [
      { id: 'todo', width: 'full' },
      { id: 'nope', width: 'full' },
      { id: 'todo', width: 'half' },
      { id: 'screens', width: 'huge', hidden: 'yes' },
      'x',
      { id: 'shortcuts', sections: ['family', 'todo', 'family', 'Bad Id', 12, '<script>'] },
    ],
  });
  assert.deepEqual(ids(out).slice(0, 3), ['todo', 'screens', 'shortcuts']);
  assert.deepEqual(out[0], { id: 'todo', width: 'full', hidden: false });
  assert.deepEqual(out[1], { id: 'screens', width: 'half', hidden: false });
  assert.deepEqual(out[2].sections, ['family', 'todo']);
  assert.equal(out.length, HOME_CARD_IDS.length);
  assert.ok(out.slice(3).every((c) => c.hidden));
  const many = homeCards({ cards: [{ id: 'shortcuts', sections: Array.from({ length: 30 }, (_, i) => `page${i}`) }] });
  assert.equal(many[0].sections.length, MAX_HOME_SHORTCUTS);
  // full cards break the two columns
  const rows = homeRows(homeCards({ cards: [{ id: 'screens' }, { id: 'todo', width: 'full' }, { id: 'weather' }, { id: 'events' }] }));
  assert.deepEqual(rows.map((r) => r.kind), ['pair', 'full', 'pair']);
  assert.deepEqual(ids(rows[2].left), ['weather']);
  assert.deepEqual(ids(rows[2].right), ['events']);
  // a card whose feature is off is left out, and the others close up
  const off = homeRows(defaultHomeCards(), (id) => id !== 'weather');
  assert.deepEqual(ids(off[1].left), ['screens', 'health', 'alerts']);
});

test('validateConfig: config.admin.home is kept only when it is not the default', () => {
  const c = defaultConfig();
  assert.equal('admin' in validateConfig(c).value, false);
  c.admin = { home: { cards: defaultHomeCards() } };
  const same = validateConfig(c);
  assert.ok(same.ok);
  assert.equal('admin' in same.value, false, 'the default layout is not stored');
  const mine = defaultHomeCards().map((x) => (x.id === 'todo' ? { ...x, hidden: false, width: 'full' } : x.id === 'health' ? { ...x, hidden: true } : x));
  c.admin = { home: { cards: [mine.find((x) => x.id === 'todo'), ...mine.filter((x) => x.id !== 'todo'), { id: 'gone', width: 'half' }] }, other: 1 };
  const r = validateConfig(c);
  assert.ok(r.ok, JSON.stringify(r.errors));
  assert.deepEqual(Object.keys(r.value.admin), ['home']);
  assert.equal(r.value.admin.home.cards[0].id, 'todo');
  assert.equal(r.value.admin.home.cards[0].width, 'full');
  assert.equal(r.value.admin.home.cards.find((x) => x.id === 'health').hidden, true);
  assert.ok(!r.value.admin.home.cards.some((x) => x.id === 'gone'));
  // saved again it stays the same
  assert.deepEqual(validateConfig(r.value).value.admin, r.value.admin);
  assert.deepEqual(mergeDefaults(r.value).admin, r.value.admin);
});

test('validateConfig: values of the wrong type are refused with a path', () => {
  const bad = (admin) => validateConfig({ ...defaultConfig(), admin }).errors.map((e) => e.path);
  assert.deepEqual(bad('x'), ['admin']);
  assert.deepEqual(bad({ home: [] }), ['admin.home']);
  assert.deepEqual(bad({ home: { cards: 'all' } }), ['admin.home.cards']);
  assert.deepEqual(bad({ home: { cards: [{ id: 'todo', width: 'wide' }, 3] } }), ['admin.home.cards[0].width', 'admin.home.cards[1]']);
  assert.deepEqual(sanitizeHome(null), undefined);
});

test('the layout never reaches a screen', () => {
  const c = defaultConfig();
  c.admin = { home: { cards: [{ id: 'todo', width: 'full' }] } };
  const v = validateConfig(c).value;
  assert.ok(v.admin);
  const out = displayConfig(v, v.screens[0]);
  assert.equal(JSON.stringify(out).includes('"admin"'), false);
  assert.equal(JSON.stringify(out).includes('shortcuts'), false);
});

test('PUT /api/admin/config keeps admin.home; it needs the admin session', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-home-'));
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  const realFetch = globalThis.fetch;
  store.initStore(dir);
  _resetDisplays();
  _resetDisplayAccess();
  await ensurePassword();
  const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, cookie = '') => {
    const r = await realFetch(base + url, { method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null), cookie: r.headers.getSetCookie?.().map((x) => x.split(';')[0]).join('; ') };
  };
  try {
    const cookie = (await call('POST', '/api/auth/login', { password: 'secret-pass-123' })).cookie;
    const cur = (await call('GET', '/api/admin/config', null, cookie)).json;
    const cards = [{ id: 'redeem', width: 'half', hidden: false }, { id: 'stars', width: 'half', hidden: false }, ...defaultHomeCards().filter((x) => !['redeem', 'stars'].includes(x.id))];
    const body = { ...cur, admin: { home: { cards } }, baseRevision: cur.revision };
    assert.equal((await call('PUT', '/api/admin/config', body)).status, 401);
    const put = await call('PUT', '/api/admin/config', body, cookie);
    assert.equal(put.status, 200);
    assert.deepEqual(ids(put.json.admin.home.cards).slice(0, 3), ['redeem', 'stars', 'quick']);
    assert.deepEqual((await call('GET', '/api/admin/config', null, cookie)).json.admin, put.json.admin);
    assert.deepEqual(store.getConfig().admin, put.json.admin);
    // a wrong type is a 400 with its path
    const bad = await call('PUT', '/api/admin/config', { ...put.json, admin: { home: { cards: 'x' } }, baseRevision: put.json.revision }, cookie);
    assert.equal(bad.status, 400);
    assert.equal(bad.json.details[0].path, 'admin.home.cards');
    // back to the default: nothing stored
    const reset = await call('PUT', '/api/admin/config', { ...put.json, admin: { home: { cards: defaultHomeCards() } }, baseRevision: put.json.revision }, cookie);
    assert.equal(reset.status, 200);
    assert.equal('admin' in reset.json, false);
  } finally {
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
