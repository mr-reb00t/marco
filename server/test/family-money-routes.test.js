// Pocket money (#82) through the real app: the admin's routes need a session, a kid's own page asks only for itself and
// never answers, the family page has the amounts only when the parents say so, a private screen never.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { describeChanges } from '../core/historyCore.js';
import { hashPassword, ensurePassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetActivityThrottle, listActivity } from '../activity.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetFamily, adjustPoints } from '../family.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import { loadWebModules } from './webModules.js';

const realFetch = globalThis.fetch;

async function withServer(fn, { money = {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-money-'));
  globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'open';
  c.family.enabled = true;
  c.family.members = [
    { id: 'm_ana', name: 'Ana', avatar: '🦊', color: '#ff8fab', kid: true },
    { id: 'm_leo', name: 'Leo', avatar: '🐻', color: '#4ea8de', kid: true },
    { id: 'm_mum', name: 'Mum', avatar: '🌷', color: '#b8f2c8', kid: false },
  ];
  if (money) c.family.money = { enabled: true, currency: 'EUR', allowances: {}, rate: { stars: 10, amount: 100 }, ...money };
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  store.initStore(dir);
  for (const reset of [_resetDisplays, _resetActivityThrottle, _resetPrivacy, _resetFamily, _resetFamilyAccess]) reset();
  setServerVersion('test');
  await ensurePassword();
  const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, body, headers = {}) => {
    const r = await realFetch(base + url, { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null), cookie: r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ') };
  };
  const { cookie } = await call('POST', '/api/auth/login', { password: 'secret-pass-123' });
  const admin = (method, url, body) => call(method, `/api/admin${url}`, body, { cookie });
  /** A person's phone, signed in with their link: calls /api/member. */
  const phoneOf = async (name, memberId) => {
    const add = await admin('POST', '/family-access', { name, memberId, perms: {} });
    assert.equal(add.status, 200);
    const link = add.json.link.path.slice('/my/'.length).replace(/\?.*$/, '');
    const { token } = (await call('POST', '/api/member/redeem', { link })).json;
    return (method, url, body) => call(method, `/api/member${url}`, body, { 'x-member-token': token });
  };
  try {
    await fn({ call, admin, phoneOf });
  } finally {
    for (const reset of [_resetPrivacy, _resetFamily, _resetFamilyAccess]) reset();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}

test('every money route of the admin needs a session, and a phone token is not one', async () => {
  await withServer(async ({ call, admin, phoneOf }) => {
    const ana = await phoneOf('Ana', 'm_ana');
    const { id } = (await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'add', amount: 500 })).json.state.money.entries[0];
    adjustPoints({ memberId: 'm_ana', delta: 10 });
    const request = (await ana('POST', '/money/ask', { stars: 10 })).json.state.money.asked.id;
    for (const [method, url, body] of [
      ['POST', '/family/money', { memberId: 'm_ana', kind: 'add', amount: 100 }], ['POST', '/family/money/exchange', { memberId: 'm_ana', stars: 10 }],
      ['POST', `/family/money/requests/${request}/approve`], ['POST', `/family/money/requests/${request}/decline`], ['DELETE', `/family/money/${id}`],
    ]) assert.equal((await call(method, `/api/admin${url}`, body)).status, 401, `${method} ${url}`);
    assert.equal((await call('POST', '/api/member/money/ask', { stars: 10 })).status, 401);
    const st = (await admin('GET', '/family')).json.money;
    assert.deepEqual([st.balances, st.entries.length, st.requests.length], [{ m_ana: 500, m_leo: 0 }, 1, 1], 'nothing moved');
  });
});

test('paying more than there is needs force; an exchange and its undo move stars and money together', async () => {
  await withServer(async ({ admin }) => {
    assert.equal((await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'add', amount: 250, note: 'Gran' })).status, 200);
    const over = await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'payout', amount: 300 });
    assert.deepEqual([over.status, over.json.code], [409, 'not_enough']);
    const paid = await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'payout', amount: 300, force: true });
    assert.equal(paid.json.state.money.balances.m_ana, -50);
    for (const amount of [0, 2.5, '100', 100_000_001]) assert.equal((await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'add', amount })).status, 400, String(amount));
    assert.equal((await admin('POST', '/family/money', { memberId: 'm_mum', kind: 'add', amount: 100 })).json.code, 'not_kid');

    adjustPoints({ memberId: 'm_leo', delta: 25 });
    assert.equal((await admin('POST', '/family/money/exchange', { memberId: 'm_leo', stars: 15 })).json.code, 'bad_amount');
    assert.equal((await admin('POST', '/family/money/exchange', { memberId: 'm_leo', stars: 30 })).json.code, 'not_enough');
    const ex = (await admin('POST', '/family/money/exchange', { memberId: 'm_leo', stars: 20 })).json.state;
    assert.deepEqual([ex.points.m_leo, ex.money.balances.m_leo], [5, 200]);
    const back = (await admin('DELETE', `/family/money/${ex.money.entries[0].id}`)).json.state;
    assert.deepEqual([back.points.m_leo, back.money.balances.m_leo], [25, 0]);
    assert.equal((await admin('DELETE', `/family/money/${ex.money.entries[0].id}`)).status, 404);
  });
});

test('a kid sees and asks only for themselves: not for a sibling, not with an approval, and a grown-up has none', async () => {
  await withServer(async ({ admin, phoneOf }) => {
    adjustPoints({ memberId: 'm_ana', delta: 20 });
    adjustPoints({ memberId: 'm_leo', delta: 20 });
    await admin('POST', '/family/money', { memberId: 'm_leo', kind: 'add', amount: 777 });
    const ana = await phoneOf('Ana', 'm_ana');
    const leo = await phoneOf('Leo', 'm_leo');
    const mum = await phoneOf('Mum', 'm_mum');
    const mine = (await ana('GET', '/state')).json;
    assert.deepEqual([mine.money.memberId, mine.money.balance, mine.money.last], ['m_ana', 0, []]);
    assert.ok(!JSON.stringify(mine).includes('777'), "nothing of the sibling's");

    // a memberId in the body changes nothing: it is always the kid of the phone
    const asked = await ana('POST', '/money/ask', { stars: 20, memberId: 'm_leo', approve: true });
    assert.equal(asked.status, 200);
    assert.equal(asked.json.state.money.asked.stars, 20);
    let st = (await admin('GET', '/family')).json;
    assert.deepEqual(st.money.requests.map((q) => [q.memberId, q.stars]), [['m_ana', 20]]);
    assert.deepEqual([st.points.m_ana, st.money.balances.m_ana], [20, 0], 'nothing moves yet');
    const { id } = asked.json.state.money.asked;
    assert.equal((await leo('POST', '/money/unask', { id })).status, 404, "not a sibling's request");
    assert.equal((await ana('POST', '/money/ask', { stars: 5 })).json.code, 'bad_amount');
    assert.equal((await ana('POST', '/money/unask', { id, approve: true })).json.state.money.asked, undefined);
    st = (await admin('GET', '/family')).json;
    assert.deepEqual([st.money.requests, st.points.m_ana, st.money.balances.m_ana], [[], 20, 0]);

    // approved in the admin: both move
    const again = (await ana('POST', '/money/ask', { stars: 10 })).json.state.money.asked.id;
    st = (await admin('POST', `/family/money/requests/${again}/approve`)).json.state;
    assert.deepEqual([st.points.m_ana, st.money.balances.m_ana, st.money.requests], [10, 100, []]);

    assert.equal((await mum('GET', '/state')).json.money, undefined);
    assert.equal((await mum('POST', '/money/ask', { stars: 10 })).status, 403);
  });
});

test('the screens and the family page: no amount on a private screen, nor on the page unless asked for', async () => {
  await withServer(async ({ call, admin }) => {
    await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'add', amount: 4321 });
    const screen = store.getConfig().screens[0];
    const display = async () => (await call('GET', `/api/display/family?screen=${screen.slug}`)).json;
    // only a screen with the card gets the amounts, and only of the card's kids
    assert.ok(!JSON.stringify(await display()).includes('4321'), 'a screen without the card');
    const put = (props) => store.updateConfig((c) => {
      const [scr] = c.screens;
      scr.layout.preset = 'canvas';
      scr.canvas = { ...scr.canvas, items: [{ kind: 'family.money', pos: { zone: 'main', x: 0, y: 0, w: 6, h: 4, size: 'm' }, props }] };
    });
    assert.equal(put({ memberIds: ['m_leo'] }).ok, true);
    assert.deepEqual(Object.keys((await display()).money.kids), ['m_leo']);
    assert.equal(put({ memberIds: null }).ok, true);
    // the kid of a card leaves the family: the card does not turn to the others
    assert.equal(put({ memberIds: ['m_gone'] }).ok, true);
    assert.deepEqual((await display()).money.kids, {});
    assert.equal(put({ memberIds: null }).ok, true);
    const shown = (await display()).money.kids.m_ana;
    assert.deepEqual([shown.balance, shown.last], [4321, []]);
    assert.equal((await admin('POST', '/privacy', { screens: [screen.id], mode: 'on' })).status, 200);
    const hidden = await display();
    assert.equal(hidden.private, true);
    assert.ok(!('money' in hidden) && !JSON.stringify(hidden).includes('4321'));

    const key = (await admin('POST', '/family/link', {})).json.link.path.slice('/f/'.length);
    const page = async () => (await call('GET', '/api/family/state', undefined, { 'x-family-key': key })).json;
    assert.equal((await page()).money, undefined);
    assert.equal(store.updateConfig((c) => void (c.family.money.onFamilyPage = true)).ok, true);
    assert.equal((await page()).money.kids.m_ana.balance, 4321);
  });
});

test('never set up: nothing anywhere, and the routes say it is off', async () => {
  await withServer(async ({ admin, phoneOf }) => {
    assert.equal(store.getConfig().family.money, undefined);
    assert.equal((await admin('GET', '/family')).json.money, undefined);
    assert.equal((await (await phoneOf('Ana', 'm_ana'))('GET', '/state')).json.money, undefined);
    const r = await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'add', amount: 100 });
    assert.deepEqual([r.status, r.json.code], [403, 'money_off']);
  }, { money: null });
});

test('amounts typed with a comma or a point, the activity log and the change history in words', async () => {
  globalThis.document ??= { documentElement: {} };
  const [money, activity, history, i18n, currencies] = await loadWebModules('/web/shared/money.ts', '/web/admin/activityText.ts', '/web/admin/historyText.ts', '/web/admin/i18n.ts', '/web/admin/currencies.ts');
  for (const [typed, n] of [['2,5', 250], ['2.50', 250], ['3', 300], [' 1 000,05 ', 100005], ['5,', 500], [',5', 50], ['0.29', 29]]) assert.equal(money.parseAmount(typed), n, typed);
  for (const bad of ['', ',', '1.000', '1.000,50', '-5', '5€', '1e3']) assert.ok(Number.isNaN(money.parseAmount(bad)), bad);
  assert.deepEqual([money.amountOk(250, 'EUR'), money.amountOk(250, 'JPY'), money.amountOk(300, 'JPY'), money.amountOk(0, 'EUR'), money.amountOk(NaN, 'EUR')], [true, false, true, false, false]);
  assert.deepEqual(money.moneySteps({ stars: 10, amount: 100 }, 25), [{ stars: 10, amount: 100 }, { stars: 20, amount: 200 }]);
  assert.deepEqual([['Europe/Madrid', 'es'], ['Europe/Copenhagen', 'en'], ['UTC', 'pl'], ['Europe/Berlin', 'da'], ['Australia/Perth', 'en'], ['America/Bogota', 'es']].map((x) => currencies.householdCurrency(...x)), ['EUR', 'DKK', 'PLN', 'EUR', 'AUD', 'COP']);

  await withServer(async ({ admin, phoneOf }) => {
    i18n.setLang('en');
    const ana = await phoneOf('Ana', 'm_ana');
    adjustPoints({ memberId: 'm_ana', delta: 20 });
    await admin('POST', '/family/money', { memberId: 'm_ana', kind: 'payout', amount: 250, note: 'Cinema', force: true });
    const first = (await ana('POST', '/money/ask', { stars: 10 })).json.state.money.asked.id;
    await ana('POST', '/money/unask', { id: first });
    const second = (await ana('POST', '/money/ask', { stars: 10 })).json.state.money.asked.id;
    const st = (await admin('POST', `/family/money/requests/${second}/approve`)).json.state;
    await admin('DELETE', `/family/money/${st.money.entries[0].id}`);
    assert.deepEqual(listActivity({ type: 'family.money' }).items.map((e) => activity.describeActivity(e).text), [
      'Undone: Stars into money: 10 ⭐, €1.00 (Ana)', 'Stars into money: 10 ⭐, €1.00 (Ana) · asked from a phone', 'Ana asks to turn 10 ⭐ into money',
      'Ana no longer asks to turn 10 ⭐ into money', 'Ana asks to turn 10 ⭐ into money', 'Paid out to Ana: €2.50 · «Cinema»',
    ]);
    const now = store.getConfig();
    const before = structuredClone(now);
    delete before.family.money;
    const [block] = history.historyBlocks(describeChanges(before, now).changes, (k) => k);
    assert.deepEqual(block.lines.map((l) => [l.text, l.from, l.to]), [['Pocket money', 'no', 'yes'], ['Currency', '–', 'EUR'], ['Stars into money', undefined, undefined]]);
    assert.equal(block.more, 0);
  });
});
