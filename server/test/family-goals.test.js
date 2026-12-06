// Goals and asking for a reward (#53): the reward a kid saves for (config family.members[].goal) and a reward asked
// for from a phone that a grown-up approves or declines (state `requests`). The pure rules of familyCore.js, then the
// real app: the admin, the family page (X-Family-Key) and a kid's own page (/api/member, X-Member-Token).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { hashPassword, ensurePassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetAnnouncements } from '../announce.js';
import { _resetActivityThrottle, listActivity } from '../activity.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetFamily, familyState } from '../family.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import {
  sanitizeFamily, sanitizeState, pruneState, emptyState, applyAdjust, applyRedeem, applyAsk, applyAnswer, liveRequests, checkGoal, nextRewards, pointsOf,
  displayFamily, phoneFamily, adminFamily, memberStars, MAX_REQUESTS, REQUEST_DAYS,
} from '../core/familyCore.js';
import { addDays } from '../core/lib/tz.js';
import { validateConfig } from '../core/validate.js';

const DAY = '2026-12-07';
const AT = '2026-12-07T10:00:00.000Z';

function familyBlock() {
  return {
    enabled: true,
    members: [
      { id: 'm_lucia', name: 'Lucía', avatar: '🦊', kid: true },
      { id: 'm_mateo', name: 'Mateo', avatar: '🐻', kid: true },
      { id: 'm_mama', name: 'Mamá', avatar: '🌷', kid: false },
    ],
    chores: [],
    rewards: [{ id: 'w_ice', title: 'Helado', emoji: '🍦', cost: 3 }, { id: 'w_movie', title: 'Peli', emoji: '🎬', cost: 10 }],
  };
}

const fam = (mut = () => {}) => {
  const raw = familyBlock();
  mut(raw);
  const errs = [];
  const f = sanitizeFamily(raw, (p, m) => errs.push(`${p}: ${m}`));
  return { f, errs };
};
const withStars = (f, s, memberId, n) => applyAdjust(f, s, { memberId, delta: n, at: AT }).state;

// ------------------------------------------------------------------------------------------------ core

test('config: a goal is a reward id of a kid, stored only when set; a goal of a reward that is gone drops quietly', () => {
  const { f, errs } = fam((x) => {
    x.members[0].goal = 'w_movie';
    x.members[1].goal = 'w_gone';
    x.members[2].goal = 'w_ice';
  });
  assert.deepEqual(errs, []);
  assert.equal(f.members[0].goal, 'w_movie');
  assert.equal('goal' in f.members[1], false, 'unknown reward');
  assert.equal('goal' in f.members[2], false, 'not a kid');
  assert.equal('goal' in fam().f.members[0], false, 'absent stays absent');
  const bad = fam((x) => { x.members[0].goal = 42; });
  assert.ok(bad.errs.some((e) => e.startsWith('family.members[0].goal')));
  assert.equal('goal' in bad.f.members[0], false);
  // validate.js runs the same rules
  const c = defaultConfig();
  c.family = { ...familyBlock(), members: [{ ...familyBlock().members[0], goal: 'w_ice' }] };
  const v = validateConfig(c);
  assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.equal(v.value.family.members[0].goal, 'w_ice');
});

test('config: asking for rewards is on by default and stored only when off', () => {
  assert.equal('allowRewardRequests' in fam().f, false);
  assert.equal(fam((x) => { x.allowRewardRequests = true; }).f.allowRewardRequests, undefined);
  assert.equal(fam((x) => { x.allowRewardRequests = false; }).f.allowRewardRequests, false);
  assert.ok(fam((x) => { x.allowRewardRequests = 'no'; }).errs.length);
});

test('checkGoal: a kid and a reward, or null', () => {
  const { f } = fam();
  assert.equal(checkGoal(f, { memberId: 'm_lucia', rewardId: 'w_ice' }).rewardId, 'w_ice');
  assert.equal(checkGoal(f, { memberId: 'm_lucia', rewardId: null }).rewardId, null);
  assert.equal(checkGoal(f, { memberId: 'm_mama', rewardId: 'w_ice' }).error, 'not_kid');
  assert.equal(checkGoal(f, { memberId: 'm_nobody', rewardId: 'w_ice' }).error, 'unknown_member');
  assert.equal(checkGoal(f, { memberId: 'm_lucia', rewardId: 'w_gone' }).error, 'unknown_reward');
  assert.equal(checkGoal(f, { memberId: 'm_lucia', rewardId: { id: 'w_ice' } }).error, 'unknown_reward');
});

test('applyAsk: enough stars, one per kid and reward, a cap for the household; nothing is taken', () => {
  const { f } = fam();
  let s = emptyState();
  assert.equal(applyAsk(f, s, { memberId: 'm_lucia', rewardId: 'w_ice', at: AT, today: DAY }).error, 'not_enough');
  s = withStars(f, s, 'm_lucia', 5);
  const a = applyAsk(f, s, { memberId: 'm_lucia', rewardId: 'w_ice', via: 'member', name: 'Lucía', at: AT, today: DAY });
  assert.equal(a.changed, true);
  assert.equal(a.state.rev, s.rev + 1);
  assert.deepEqual(a.state.requests, [{ id: a.request.id, memberId: 'm_lucia', rewardId: 'w_ice', via: 'member', name: 'Lucía', at: AT }]);
  assert.equal(pointsOf(f, a.state).m_lucia, 5, 'no stars taken');
  // the same again is the same request
  const again = applyAsk(f, a.state, { memberId: 'm_lucia', rewardId: 'w_ice', at: AT, today: DAY });
  assert.equal(again.changed, false);
  assert.equal(again.request.id, a.request.id);
  assert.equal(again.state, a.state);
  assert.equal(applyAsk(f, s, { memberId: 'm_mama', rewardId: 'w_ice', at: AT, today: DAY }).error, 'not_kid');
  assert.equal(applyAsk(f, s, { memberId: 'm_lucia', rewardId: 'w_gone', at: AT, today: DAY }).error, 'unknown_reward');
  // the cap counts the household
  let full = { ...s, requests: Array.from({ length: MAX_REQUESTS }, (_, i) => ({ id: `rq_${i}`, memberId: 'm_mateo', rewardId: i % 2 ? 'w_ice' : 'w_movie', via: 'phone', name: '', at: AT })) };
  full = sanitizeState(full);
  assert.equal(full.requests.length, 2, 'duplicates of a kid and reward are dropped when read');
  const many = { ...s, requests: Array.from({ length: MAX_REQUESTS }, (_, i) => ({ id: `rq_${i}`, memberId: 'm_mateo', rewardId: 'w_ice', via: 'phone', name: '', at: AT })) };
  assert.equal(applyAsk(f, many, { memberId: 'm_lucia', rewardId: 'w_ice', at: AT, today: DAY }).error, 'too_many_requests');
});

test('applyAnswer: approve redeems once (stars never below zero), decline changes nothing, a kid only cancels their own', () => {
  const { f } = fam();
  let s = withStars(f, emptyState(), 'm_lucia', 5);
  s = applyAsk(f, s, { memberId: 'm_lucia', rewardId: 'w_ice', via: 'member', name: 'Lucía', at: AT, today: DAY }).state;
  const id = s.requests[0].id;
  // decline
  const no = applyAnswer(f, s, { id, approve: false, at: AT, today: DAY });
  assert.deepEqual(no.state.requests, []);
  assert.equal(pointsOf(f, no.state).m_lucia, 5);
  assert.equal(no.state.redemptions.length, 0);
  // another kid's page cannot cancel it
  assert.equal(applyAnswer(f, s, { id, approve: false, at: AT, today: DAY, memberId: 'm_mateo' }).error, 'not_found');
  // approve
  const yes = applyAnswer(f, s, { id, approve: true, by: 'phone', at: '2026-12-07T11:00:00.000Z', today: DAY });
  assert.equal(pointsOf(f, yes.state).m_lucia, 2);
  assert.deepEqual(yes.state.requests, []);
  const e = yes.state.redemptions[0];
  assert.equal(e.by, 'phone');
  assert.deepEqual(e.asked, { via: 'member', at: AT, name: 'Lucía' });
  // a second approve of the same request finds nothing (a double tap, two parents at once)
  assert.equal(applyAnswer(f, yes.state, { id, approve: true, at: AT, today: DAY }).error, 'not_found');
  // not enough stars any more (spent meanwhile): the request stays, nothing goes below zero
  const spent = applyRedeem(f, s, { rewardId: 'w_ice', memberId: 'm_lucia', at: AT }).state;
  assert.deepEqual(spent.requests, [], 'redeeming the same reward answers the request');
  const s2 = applyAsk(f, withStars(f, emptyState(), 'm_lucia', 3), { memberId: 'm_lucia', rewardId: 'w_ice', at: AT, today: DAY }).state;
  const low = applyAdjust(f, s2, { memberId: 'm_lucia', delta: -2, at: AT }).state;
  assert.equal(applyAnswer(f, low, { id: s2.requests[0].id, approve: true, at: AT, today: DAY }).error, 'not_enough');
  // the asked part survives a save and a read
  assert.deepEqual(sanitizeState(JSON.parse(JSON.stringify(yes.state))).redemptions[0].asked, { via: 'member', at: AT, name: 'Lucía' });
});

test('requests go after REQUEST_DAYS days, and when their reward or kid goes', () => {
  const { f } = fam();
  let s = withStars(f, emptyState(), 'm_lucia', 20);
  s = applyAsk(f, s, { memberId: 'm_lucia', rewardId: 'w_movie', at: AT, today: DAY }).state;
  assert.equal(liveRequests(f, s, addDays(DAY, REQUEST_DAYS)).length, 1);
  assert.equal(liveRequests(f, s, addDays(DAY, REQUEST_DAYS + 1)).length, 0);
  assert.equal(pruneState(s, addDays(DAY, REQUEST_DAYS)), s, 'nothing to prune yet');
  assert.deepEqual(pruneState(s, addDays(DAY, REQUEST_DAYS + 1)).requests, []);
  assert.equal(liveRequests({ ...f, rewards: f.rewards.filter((w) => w.id !== 'w_movie') }, s, DAY).length, 0);
  assert.equal(liveRequests({ ...f, members: f.members.map((m) => ({ ...m, kid: false })) }, s, DAY).length, 0);
  // a state from before #53 reads fine
  assert.deepEqual(sanitizeState({ rev: 3, completions: {}, redemptions: [], adjustments: [] }).requests, []);
});

test('projections: the goal on the screens and phones, the next reward is the goal, the TV hears who asked', () => {
  const { f } = fam((x) => { x.members[0].goal = 'w_movie'; });
  const cfg = defaultConfig();
  cfg.family = { ...f, showPoints: true };
  let s = withStars(f, emptyState(), 'm_lucia', 4);
  s = withStars(f, s, 'm_mateo', 4);
  s = applyAsk(f, s, { memberId: 'm_mateo', rewardId: 'w_ice', at: AT, today: DAY }).state;
  const nr = nextRewards(f, pointsOf(f, s));
  assert.deepEqual(nr.m_lucia, { title: 'Peli', emoji: '🎬', cost: 10, missing: 6, goal: true });
  assert.deepEqual(nr.m_mateo, { title: 'Peli', emoji: '🎬', cost: 10, missing: 6 }, 'no goal: as before');
  const d = displayFamily(cfg, cfg.screens[0], s, { today: DAY, at: AT });
  assert.deepEqual(d.members.find((m) => m.id === 'm_lucia').goal, { id: 'w_movie', title: 'Peli', emoji: '🎬', cost: 10, missing: 6 });
  assert.equal('goal' in d.members.find((m) => m.id === 'm_mateo'), false);
  assert.deepEqual(d.asked, [{ memberId: 'm_mateo', rewardId: 'w_ice' }]);
  // a private screen: no goal, no requests
  const priv = displayFamily(cfg, cfg.screens[0], s, { today: DAY, at: AT, private: true });
  assert.ok(priv.members.every((m) => !('goal' in m)));
  assert.equal('asked' in priv, false);
  // a screen that does not show Mateo does not hear his request
  const sc = { ...cfg.screens[0], family: { memberIds: ['m_lucia'], touch: false, showQr: true } };
  assert.equal('asked' in displayFamily(cfg, sc, s, { today: DAY, at: AT }), false);
  const p = phoneFamily(cfg, s, { today: DAY, at: AT });
  assert.equal(p.allowRequests, true);
  assert.equal(p.canApprove, false);
  assert.equal(p.requests.length, 1);
  assert.equal(p.members[0].goal.id, 'w_movie');
  assert.equal(phoneFamily({ ...cfg, family: { ...cfg.family, allowRewardRequests: false } }, s, { today: DAY }).allowRequests, false);
  assert.equal(phoneFamily({ ...cfg, family: { ...cfg.family, allowRedeemFromPhone: true } }, s, { today: DAY }).canApprove, true);
  assert.equal(adminFamily(f, s, { today: DAY }).requests.length, 1);
  const ms = memberStars({ ...cfg, family: { ...cfg.family, enabled: true } }, s, 'm_mateo', { today: DAY });
  assert.deepEqual(ms.asked.map((q) => q.rewardId), ['w_ice']);
  assert.equal(ms.points, 4);
  assert.equal(memberStars({ ...cfg, family: { ...cfg.family, enabled: true } }, s, 'm_mama', { today: DAY }), null, 'not a kid');
  assert.equal(memberStars({ ...cfg, family: { ...cfg.family, enabled: true, showPoints: false } }, s, 'm_mateo', { today: DAY }), null, 'stars off');
});

// ------------------------------------------------------------------------------------------------ the app

const realFetch = globalThis.fetch;
const offlineFetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));

async function withServer(fn, { mut = () => {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-goals-'));
  globalThis.fetch = offlineFetch;
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.revision = 9000 + Math.floor(Math.random() * 1000);
  c.family = familyBlock();
  c.screens.push(defaultScreenProfile({ id: 's_kitchen', slug: 'kitchen', name: 'Kitchen' }));
  mut(c);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(path.join(dist, 'family'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>display</title>');
  store.initStore(dir);
  _resetDisplays();
  _resetAnnouncements();
  _resetActivityThrottle();
  _resetPrivacy();
  _resetFamily();
  _resetFamilyAccess();
  _resetLoginLimits();
  setServerVersion('0.5.3');
  await ensurePassword();
  const app = createApp({ version: '0.5.3', dist });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, headers = {}, cookie = '' } = {}) => {
    const r = await realFetch(base + url, {
      method,
      headers: { ...headers, ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text, setCookie: r.headers.getSetCookie?.() || [] };
  };
  let cookie = '';
  const login = async () => {
    if (cookie) return cookie;
    const r = await call('POST', '/api/auth/login', { body: { password: 'secret-pass-123' } });
    assert.equal(r.status, 200);
    cookie = r.setCookie.map((x) => x.split(';')[0]).join('; ');
    return cookie;
  };
  const familyKey = async () => (await call('POST', '/api/admin/family/link', { cookie: await login() })).json.link.path.slice('/f/'.length);
  /** A family access person linked to `memberId`, signed in on a phone: their headers. */
  const kidPhone = async (name, memberId) => {
    const r = await call('POST', '/api/admin/family-access', { cookie: await login(), body: { name, memberId } });
    assert.equal(r.status, 200, r.text);
    const link = r.json.link.path.slice('/my/'.length).replace(/\?.*$/, '');
    const t = await call('POST', '/api/member/redeem', { body: { link } });
    assert.equal(t.status, 200, t.text);
    return { 'x-member-token': t.json.token };
  };
  const stars = async (memberId, delta) => assert.equal((await call('POST', '/api/admin/family/adjust', { cookie: await login(), body: { memberId, delta } })).status, 200);
  try {
    await fn({ call, login, familyKey, kidPhone, stars });
  } finally {
    _resetPrivacy();
    _resetFamily();
    _resetFamilyAccess();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}

test("a kid's own page: their stars, a goal, asking and taking back, only ever for their own kid", async () => {
  await withServer(async ({ call, kidPhone, stars, login }) => {
    const lucia = await kidPhone('Lucía', 'm_lucia');
    const mama = await kidPhone('Mamá', 'm_mama');
    await stars('m_lucia', 5);
    const st = await call('GET', '/api/member/state', { headers: lucia });
    assert.equal(st.json.stars.points, 5);
    assert.equal(st.json.stars.goal, null);
    assert.equal(st.json.stars.canAsk, true);
    // an adult's page has no stars and cannot use them
    assert.equal((await call('GET', '/api/member/state', { headers: mama })).json.stars, undefined);
    assert.equal((await call('POST', '/api/member/goal', { headers: mama, body: { rewardId: 'w_ice' } })).status, 403);
    assert.equal((await call('POST', '/api/member/ask', { headers: mama, body: { rewardId: 'w_ice' } })).status, 403);
    // no token: nothing
    assert.equal((await call('POST', '/api/member/ask', { body: { rewardId: 'w_ice' } })).status, 401);
    // a goal for themselves; a memberId in the body is ignored (always their own kid)
    const g = await call('POST', '/api/member/goal', { headers: lucia, body: { rewardId: 'w_movie', memberId: 'm_mateo' } });
    assert.equal(g.status, 200, g.text);
    assert.equal(g.json.state.stars.goal, 'w_movie');
    assert.equal(store.getConfig().family.members.find((m) => m.id === 'm_lucia').goal, 'w_movie');
    assert.equal(store.getConfig().family.members.find((m) => m.id === 'm_mateo').goal, undefined);
    assert.equal((await call('POST', '/api/member/goal', { headers: lucia, body: { rewardId: 'w_gone' } })).status, 404);
    // asking: not enough stars for the film, enough for the ice cream
    assert.equal((await call('POST', '/api/member/ask', { headers: lucia, body: { rewardId: 'w_movie' } })).json.code, 'not_enough');
    const a = await call('POST', '/api/member/ask', { headers: lucia, body: { rewardId: 'w_ice', memberId: 'm_mateo' } });
    assert.equal(a.status, 200, a.text);
    assert.equal(a.json.state.stars.asked.length, 1);
    assert.equal(a.json.state.stars.points, 5, 'nothing taken');
    const q = familyState().requests[0];
    assert.equal(q.memberId, 'm_lucia');
    assert.equal(q.via, 'member');
    assert.equal(q.name, 'Lucía');
    // a kid's page has no way to approve: there is no route, and unask never redeems
    assert.equal((await call('POST', '/api/member/approve', { headers: lucia, body: { id: q.id } })).status, 404);
    const u = await call('POST', '/api/member/unask', { headers: lucia, body: { id: q.id, approve: true } });
    assert.equal(u.status, 200, u.text);
    assert.equal(familyState().requests.length, 0);
    assert.equal(familyState().redemptions.length, 0);
    assert.equal((await call('POST', '/api/member/unask', { headers: lucia, body: { id: q.id } })).status, 404);
    // another kid's page cannot take back Lucía's request
    await call('POST', '/api/member/ask', { headers: lucia, body: { rewardId: 'w_ice' } });
    await stars('m_mateo', 1);
    const mateo = await kidPhone('Mateo', 'm_mateo');
    assert.equal((await call('POST', '/api/member/unask', { headers: mateo, body: { id: familyState().requests[0].id } })).status, 404);
    assert.equal(familyState().requests.length, 1);
    // JSON only, same origin
    assert.equal((await call('POST', '/api/member/ask', { headers: { ...lucia, origin: 'https://evil.example' }, body: { rewardId: 'w_ice' } })).status, 403);
    // requests off: no asking (the goal still works)
    store.updateConfig((c) => { c.family.allowRewardRequests = false; });
    assert.equal((await call('GET', '/api/member/state', { headers: lucia })).json.stars.canAsk, false);
    assert.equal((await call('POST', '/api/member/ask', { headers: lucia, body: { rewardId: 'w_movie' } })).json.code, 'requests_off');
    assert.equal((await call('POST', '/api/member/goal', { headers: lucia, body: { rewardId: null } })).status, 200);
    assert.equal(store.getConfig().family.members.find((m) => m.id === 'm_lucia').goal, undefined);
    assert.ok(listActivity({ type: 'family.asked' }).items.length >= 1);
    assert.ok(listActivity({ type: 'family.goal' }).items.length >= 2);
    await login();
  });
});

test('the admin approves (stars come off, the goal clears, history says who asked) or declines; a double approve redeems once', async () => {
  await withServer(async ({ call, login, kidPhone, stars }) => {
    const cookie = await login();
    const lucia = await kidPhone('Lucía', 'm_lucia');
    await stars('m_lucia', 12);
    await call('POST', '/api/member/goal', { headers: lucia, body: { rewardId: 'w_movie' } });
    await call('POST', '/api/member/ask', { headers: lucia, body: { rewardId: 'w_movie' } });
    await call('POST', '/api/member/ask', { headers: lucia, body: { rewardId: 'w_ice' } });
    const st = (await call('GET', '/api/admin/family', { cookie })).json;
    assert.equal(st.requests.length, 2);
    const film = st.requests.find((q) => q.rewardId === 'w_movie');
    const ice = st.requests.find((q) => q.rewardId === 'w_ice');
    // no session: no answer
    assert.equal((await call('POST', `/api/admin/family/requests/${film.id}/approve`, { body: {} })).status, 401);
    const [a, b] = await Promise.all([
      call('POST', `/api/admin/family/requests/${film.id}/approve`, { cookie, body: {} }),
      call('POST', `/api/admin/family/requests/${film.id}/approve`, { cookie, body: {} }),
    ]);
    assert.deepEqual([a.status, b.status].sort(), [200, 404]);
    const after = (await call('GET', '/api/admin/family', { cookie })).json;
    assert.equal(after.points.m_lucia, 2);
    assert.equal(after.redemptions.length, 1);
    assert.equal(after.redemptions[0].by, 'admin');
    assert.equal(after.redemptions[0].asked.via, 'member');
    assert.equal(after.redemptions[0].asked.name, 'Lucía');
    assert.equal(store.getConfig().family.members.find((m) => m.id === 'm_lucia').goal, undefined, 'the goal is reached');
    // the ice cream now costs more than she has: approving fails, nothing goes below zero; declining drops it
    const no = await call('POST', `/api/admin/family/requests/${ice.id}/approve`, { cookie, body: {} });
    assert.equal(no.status, 409);
    assert.equal(no.json.code, 'not_enough');
    const d = await call('POST', `/api/admin/family/requests/${ice.id}/decline`, { cookie, body: {} });
    assert.equal(d.status, 200);
    assert.equal(d.json.state.requests.length, 0);
    assert.equal(d.json.state.points.m_lucia, 2);
    assert.ok(listActivity({ type: 'family.declined' }).items.length === 1);
  });
});

test('the family page: a goal and a request for any kid; approving only when it may redeem', async () => {
  await withServer(async ({ call, familyKey, stars }) => {
    const key = await familyKey();
    const h = { 'x-family-key': key };
    await stars('m_mateo', 4);
    const g = await call('POST', '/api/family/goal', { headers: h, body: { memberId: 'm_mateo', rewardId: 'w_movie' } });
    assert.equal(g.status, 200, g.text);
    assert.equal(g.json.state.members.find((m) => m.id === 'm_mateo').goal.missing, 6);
    assert.equal((await call('POST', '/api/family/goal', { headers: h, body: { memberId: 'm_mama', rewardId: 'w_ice' } })).json.code, 'not_kid');
    const a = await call('POST', '/api/family/ask', { headers: h, body: { memberId: 'm_mateo', rewardId: 'w_ice' } });
    assert.equal(a.status, 200, a.text);
    assert.equal(a.json.state.requests[0].via, 'phone');
    const id = a.json.state.requests[0].id;
    // a wrong key, or no JSON: nothing
    assert.equal((await call('POST', '/api/family/ask', { headers: { 'x-family-key': 'fk_wrongwrongwrongwrongwrongwrongwrong' }, body: { memberId: 'm_mateo', rewardId: 'w_ice' } })).status, 403);
    // the page may not redeem (the default): it may not approve or decline either
    const off = await call('POST', '/api/family/answer', { headers: h, body: { id, approve: true } });
    assert.equal(off.status, 403);
    assert.equal(off.json.code, 'redeem_off');
    assert.equal(familyState().redemptions.length, 0);
    store.updateConfig((c) => { c.family.allowRedeemFromPhone = true; });
    const ok = await call('POST', '/api/family/answer', { headers: h, body: { id, approve: true } });
    assert.equal(ok.status, 200, ok.text);
    assert.equal(ok.json.state.members.find((m) => m.id === 'm_mateo').points, 1);
    assert.equal(familyState().redemptions[0].by, 'phone');
    assert.deepEqual(familyState().redemptions[0].asked.via, 'phone');
    assert.equal((await call('POST', '/api/family/answer', { headers: h, body: { id, approve: true } })).status, 404);
    // a reward deleted in the admin takes the goal with it
    store.updateConfig((c) => { c.family.rewards = c.family.rewards.filter((w) => w.id !== 'w_movie'); });
    assert.equal(store.getConfig().family.members.find((m) => m.id === 'm_mateo').goal, undefined);
  });
});
