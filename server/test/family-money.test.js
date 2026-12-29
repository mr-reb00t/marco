// Pocket money (#82): the rules of moneyCore.js inside the family state.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateConfig } from '../core/validate.js';
import { moneyCards } from '../core/houseCore.js';
import { defaultConfig } from '../core/defaults.js';
import {
  adminFamily, displayFamily, emptyState, memberMoney, phoneFamily, pointsOf, pruneState, sanitizeFamily, sanitizeState, applyAdjust,
} from '../core/familyCore.js';
import {
  applyExchange, applyMoney, applyMoneyAnswer, applyMoneyAsk, allowanceOn, liveMoneyRequests, moneyOf, settleAllowances, undoMoney, worthOf,
} from '../core/moneyCore.js';

const DAY = '2026-12-28'; // a Monday
const AT = `${DAY}T10:00:00.000Z`;
const money = (over = {}) => ({ enabled: true, currency: 'EUR', allowances: {}, rate: { stars: 20, amount: 100 }, ...over });
function family(over = {}) {
  const errors = [];
  const f = sanitizeFamily({
    enabled: true, showPoints: true,
    members: [{ id: 'm_ana', name: 'Ana', kid: true }, { id: 'm_leo', name: 'Leo', kid: true }, { id: 'm_mum', name: 'Mum', kid: false }],
    money: money(over),
  }, (p) => errors.push(p));
  return { f, errors };
}
const weekly = (day, amount = 250) => ({ m_ana: { amount, every: 'week', day } });
const stars = (f, s, memberId, delta) => applyAdjust(f, s, { memberId, delta, at: AT }).state;

test('config: absent stays absent, bad values are named, an allowance of a grown-up or of nobody goes', () => {
  assert.equal('money' in sanitizeFamily({ members: [] }), false);
  const { f, errors } = family({
    currency: 'euros', rate: { stars: 0, amount: 5 },
    allowances: { m_ana: { amount: 2.5, every: 'week', day: 1 }, m_leo: { amount: 500, every: 'month', day: 31 }, m_mum: { amount: 100, every: 'week', day: 1 }, m_gone: { amount: 1, every: 'week', day: 1 } },
  });
  assert.deepEqual(errors.sort(), ['family.money.allowances.m_ana.amount', 'family.money.currency', 'family.money.rate']);
  assert.deepEqual(f.money, { enabled: true, currency: 'EUR', allowances: { m_leo: { amount: 500, every: 'month', day: 31 } } });
  const odd = sanitizeFamily({ members: [{ id: 'constructor', name: 'X', kid: true }], money: money() });
  assert.match(odd.members[0].id, /^m_/);
  assert.doesNotThrow(() => settleAllowances({ ...odd, showPoints: true }, emptyState(), { today: DAY, at: AT }));
  const cfg = defaultConfig();
  cfg.family = { ...cfg.family, members: [{ id: 'm_ana', name: 'Ana', kid: true }], money: money({ allowances: weekly(5) }) };
  const r = validateConfig(cfg);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.value.family.money, cfg.family.money);
});

test('allowance: on its day, once, never from before it was set up', () => {
  const { f } = family({ allowances: weekly(1) });
  let r = settleAllowances(f, emptyState(), { today: DAY, at: AT });
  assert.deepEqual(r.entries.map((e) => [e.memberId, e.amount, e.date, e.kind, e.by]), [['m_ana', 250, DAY, 'allowance', 'auto']]);
  const again = settleAllowances(f, sanitizeState(JSON.parse(JSON.stringify(r.state))), { today: DAY, at: AT });
  assert.equal(again.entries.length, 0, 'a restart does not pay again');
  // undone: it stays undone
  const undone = undoMoney(r.state, r.entries[0].id).state;
  assert.equal(settleAllowances(f, undone, { today: DAY, at: AT }).entries.length, 0);
  // Tuesday: nothing until the next Monday
  r = settleAllowances(f, emptyState(), { today: '2026-12-29', at: AT });
  assert.equal(r.entries.length, 0);
  assert.equal(moneyOf(f, r.state).m_ana, 0);
});

test('allowance: days missed while Marco was off are added once each; a clock that goes back adds none', () => {
  const { f } = family({ allowances: weekly(1) });
  const first = settleAllowances(f, emptyState(), { today: DAY, at: AT }).state;
  const back = settleAllowances(f, first, { today: '2027-01-20', at: '2027-01-20T08:00:00.000Z' });
  assert.deepEqual(back.entries.map((e) => e.date), ['2027-01-04', '2027-01-11', '2027-01-18']);
  assert.equal(moneyOf(f, back.state).m_ana, 1000);
  // a clock three weeks ahead that is put right: nothing twice, and the next ones are not lost
  const right = settleAllowances(f, back.state, { today: DAY, at: AT });
  assert.equal(right.entries.length, 0);
  const later = settleAllowances(f, right.state, { today: '2027-01-25', at: '2027-01-25T08:00:00.000Z' });
  assert.deepEqual(later.entries.map((e) => e.date), ['2027-01-25']);
  const far = sanitizeState({ money: { paid: { m_ana: '9999-12-31' }, base: { m_ana: 5 } } });
  assert.equal(settleAllowances(f, far, { today: DAY, at: AT }).state.money.paid.m_ana, DAY);
});

test('allowance: turned off and on again, or off for the kid, owes nothing for the time between', () => {
  const on = family({ allowances: weekly(1) }).f;
  const off = family({ enabled: false, allowances: weekly(1) }).f;
  let s = settleAllowances(on, emptyState(), { today: DAY, at: AT }).state;
  s = settleAllowances(off, s, { today: '2026-12-30', at: AT }).state;
  const r = settleAllowances(on, s, { today: '2027-01-20', at: AT });
  assert.equal(r.entries.length, 0);
  assert.equal(moneyOf(on, r.state).m_ana, 250, 'what there was stays');
});

test('allowance: off and on again on its own day is not paid twice', () => {
  const on = family({ allowances: weekly(1) }).f;
  let s = settleAllowances(on, emptyState(), { today: DAY, at: AT }).state;
  const gone = { ...on, members: on.members.filter((m) => m.id !== 'm_ana') };
  for (const off of [family({ enabled: false, allowances: weekly(1) }).f, family({ allowances: {} }).f, gone]) {
    s = settleAllowances(off, s, { today: DAY, at: AT }).state;
    const again = settleAllowances(on, s, { today: DAY, at: AT });
    assert.equal(again.entries.length, 0);
    s = again.state;
  }
  assert.equal(moneyOf(on, s).m_ana, 250);
});

test('monthly on the 31st: the last day of a shorter month', () => {
  const a = { amount: 1, every: 'month', day: 31 };
  assert.deepEqual(['2027-02-27', '2027-02-28', '2027-03-28', '2027-03-31', '2028-02-28', '2028-02-29'].map((d) => allowanceOn(a, d)), [false, true, false, true, false, true]);
});

test('payouts and corrections: not more than there is unless forced; an undo puts it back', () => {
  const { f } = family();
  let s = applyMoney(f, emptyState(), { memberId: 'm_ana', kind: 'add', amount: 500, note: ' Birthday ', at: AT }).state;
  assert.equal(applyMoney(f, s, { memberId: 'm_ana', kind: 'payout', amount: 501, at: AT }).error, 'not_enough');
  const p = applyMoney(f, s, { memberId: 'm_ana', kind: 'payout', amount: 300, at: AT });
  s = p.state;
  assert.equal(moneyOf(f, s).m_ana, 200);
  assert.equal(moneyOf(f, applyMoney(f, s, { memberId: 'm_ana', kind: 'payout', amount: 300, force: true, at: AT }).state).m_ana, -100);
  assert.equal(moneyOf(f, undoMoney(s, p.entry.id).state).m_ana, 500);
  for (const amount of [0, 1.5, -5, '100', NaN, 100_000_001, null]) assert.equal(applyMoney(f, s, { memberId: 'm_ana', kind: 'payout', amount, at: AT }).error, 'bad_amount', String(amount));
  assert.equal(applyMoney(f, s, { memberId: 'm_mum', kind: 'add', amount: 1, at: AT }).error, 'not_kid');
  assert.equal(applyMoney(f, s, { memberId: 'nope', kind: 'add', amount: 1, at: AT }).error, 'unknown_member');
  assert.equal(applyMoney(family({ enabled: false }).f, s, { memberId: 'm_ana', kind: 'add', amount: 1, at: AT }).error, 'money_off');
});

test('stars into money: both balances move together, and back together', () => {
  const { f } = family();
  let s = stars(f, emptyState(), 'm_ana', 50);
  assert.deepEqual([worthOf(f.money.rate, 40), worthOf(f.money.rate, 30), worthOf(f.money.rate, 0), worthOf(null, 20)], [200, null, null, null]);
  assert.equal(applyExchange(f, s, { memberId: 'm_ana', stars: 60, points: 50, at: AT }).error, 'not_enough');
  assert.equal(applyExchange(f, s, { memberId: 'm_ana', stars: 30, points: 50, at: AT }).error, 'bad_amount');
  const r = applyExchange(f, s, { memberId: 'm_ana', stars: 40, points: 50, at: AT });
  s = r.state;
  assert.deepEqual([pointsOf(f, s).m_ana, moneyOf(f, s).m_ana], [10, 200]);
  const u = undoMoney(s, r.entry.id).state;
  assert.deepEqual([pointsOf(f, u).m_ana, moneyOf(f, u).m_ana], [50, 0]);
});

test('a request moves nothing, one per kid, and is answered once', () => {
  const { f } = family();
  let s = stars(f, emptyState(), 'm_ana', 50);
  s = applyMoneyAsk(f, s, { memberId: 'm_ana', stars: 20, points: 50, via: 'member', name: 'Ana', at: AT }).state;
  s = applyMoneyAsk(f, s, { memberId: 'm_ana', stars: 40, points: 50, via: 'member', name: 'Ana', at: AT }).state;
  const [q, ...more] = liveMoneyRequests(f, s, DAY);
  assert.equal(applyMoneyAsk(f, s, { memberId: 'm_ana', stars: 40, points: 50, via: 'member', at: AT }).state, s, 'the same again changes nothing');
  assert.deepEqual([q.stars, more.length, pointsOf(f, s).m_ana, moneyOf(f, s).m_ana], [40, 0, 50, 0]);
  assert.equal(applyMoneyAnswer(f, s, { id: q.id, approve: false, points: {}, at: AT, today: DAY, memberId: 'm_leo' }).error, 'not_found', 'not somebody else\'s');
  // the stars went on a reward meanwhile: it stays asked
  assert.equal(applyMoneyAnswer(f, s, { id: q.id, approve: true, points: { m_ana: 30 }, at: AT, today: DAY }).error, 'not_enough');
  const done = applyMoneyAnswer(f, s, { id: q.id, approve: true, points: pointsOf(f, s), at: AT, today: DAY }).state;
  assert.deepEqual([pointsOf(f, done).m_ana, moneyOf(f, done).m_ana], [10, 200]);
  assert.equal(applyMoneyAnswer(f, done, { id: q.id, approve: true, points: pointsOf(f, done), at: AT, today: DAY }).error, 'not_found');
  assert.equal(liveMoneyRequests(f, s, '2027-01-10').length, 0, 'gone after a week');
});

test('old and surplus entries fold: neither the money nor the stars change', () => {
  const { f } = family();
  let s = stars(f, emptyState(), 'm_ana', 50);
  s = applyMoney(f, s, { memberId: 'm_ana', kind: 'add', amount: 500, at: AT }).state;
  s = applyExchange(f, s, { memberId: 'm_ana', stars: 40, points: 50, at: AT }).state;
  const pruned = pruneState(s, '2027-06-01');
  assert.equal(pruned.money.entries.length, 0);
  assert.deepEqual([pointsOf(f, pruned).m_ana, moneyOf(f, pruned).m_ana], [10, 700]);
  assert.equal(pruneState(pruned, '2027-06-01'), pruned);
  const many = sanitizeState({ ...s, money: { ...s.money, entries: Array.from({ length: 700 }, (_, i) => ({ id: `e${i}`, memberId: 'm_ana', kind: 'stars', amount: 5, stars: 1, note: '', by: 'admin', at: AT })) } });
  assert.equal(many.money.entries.length, 500);
  assert.deepEqual([pointsOf(f, many).m_ana, moneyOf(f, many).m_ana], [50 - 700, 3500]);
});

test('a broken or hostile state file loses only what is wrong', () => {
  const good = { id: 'a', memberId: 'm_ana', kind: 'add', amount: 5, note: 'x', by: 'admin', at: AT };
  const s = sanitizeState({ money: {
    base: { m_ana: 7, m_leo: 1.5, '__proto__x y': 3 }, paid: { m_ana: DAY, m_leo: '2026-99-99' }, requests: [null, { id: 'q' }],
    entries: [good, good, { ...good, id: 'b', amount: 0 }, { ...good, id: 'c', kind: 'gift' }, { ...good, id: 'd', stars: 3 }, { ...good, id: 'e', at: 'soon' }, 7],
  } });
  assert.deepEqual(s.money, { base: { m_ana: 7 }, paid: { m_ana: DAY }, requests: [], entries: [good] });
  assert.equal('money' in sanitizeState({}), false);
});

test('who sees it: not a private screen, the family page only when asked, a kid only their own', () => {
  const cfg = defaultConfig();
  cfg.family = { ...cfg.family, ...family({ allowances: weekly(5) }).f };
  let s = applyMoney(cfg.family, emptyState(), { memberId: 'm_ana', kind: 'add', amount: 500, note: 'Tooth', at: AT }).state;
  s = applyMoney(cfg.family, s, { memberId: 'm_leo', kind: 'add', amount: 900, at: AT }).state;
  const [screen] = cfg.screens;
  const on = (scr, o = {}) => displayFamily(cfg, scr, s, { today: DAY, money: moneyCards(scr), ...o });
  const card = (props, more = {}) => ({ id: 'c1', kind: 'family.money', props, ...more });
  const canvas = (...items) => ({ ...screen, layout: { ...screen.layout, preset: 'canvas' }, canvas: { items } });
  assert.equal('money' in on(screen), false, 'a screen without the card');
  assert.equal('money' in on({ ...canvas(card({ memberIds: null })), layout: screen.layout }), false, 'the card of a design that is not shown');
  assert.equal('money' in on(canvas(card({ memberIds: null }, { hidden: true }))), false);
  const all = on(canvas(card({ memberIds: null })));
  assert.deepEqual([Object.keys(all.money.kids), all.money.kids.m_ana.last], [['m_ana', 'm_leo'], []]);
  assert.ok(!JSON.stringify(all).includes('Tooth'), 'no movements unless the card shows them');
  const one = on(canvas(card({ memberIds: ['m_ana'], showLast: true })));
  assert.deepEqual([Object.keys(one.money.kids), one.money.kids.m_ana.last[0].note], [['m_ana'], 'Tooth']);
  const two = on(canvas(card({ memberIds: ['m_leo'], showLast: true, showNext: false }), { ...card({ memberIds: ['m_ana'] }), id: 'c2' })).money.kids;
  assert.deepEqual([two.m_leo.last.length, two.m_ana.last.length, 'next' in two.m_ana], [1, 0, true], 'each kid only what their card shows');
  assert.equal('next' in on(canvas(card({ memberIds: ['m_ana'], showNext: false }))).money.kids.m_ana, false);
  assert.deepEqual(on(canvas(card({ memberIds: [] }))).money.kids, {}, 'a card of somebody who left');
  assert.equal('money' in on(canvas(card({ memberIds: null })), { private: true }), false);
  assert.deepEqual(Object.keys(on({ ...canvas(card({ memberIds: null })), family: { ...screen.family, memberIds: ['m_leo'] } }).money.kids), ['m_leo']);
  assert.equal('money' in phoneFamily(cfg, s, { today: DAY }), false);
  const mine = memberMoney(cfg, s, 'm_ana', { today: DAY });
  assert.equal(mine.balance, 500);
  assert.deepEqual(mine.next, { date: '2027-01-01', amount: 250 });
  assert.ok(!JSON.stringify(mine).includes('m_leo'));
  assert.equal(memberMoney(cfg, s, 'm_mum', { today: DAY }), null);
  cfg.family.money.onFamilyPage = true;
  assert.equal(phoneFamily(cfg, s, { today: DAY }).money.kids.m_leo.balance, 900);
  assert.equal(adminFamily(cfg.family, s, { today: DAY }).money.balances.m_ana, 500);
  cfg.family.money.enabled = false;
  assert.equal('money' in adminFamily(cfg.family, s, { today: DAY }), false);
});
