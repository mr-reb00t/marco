// Pocket money (#82): a money balance per kid, next to the stars and apart from them. A notebook, no real money.
// Pure rules, no I/O: familyCore.js keeps the state (family state `money`) and server/family.js saves it.
//
// Amounts are whole hundredths of the currency (250 = 2.50), also for currencies without decimals, so sums are exact.
// An entry says what happened; the balance is `base` (entries dropped after RETENTION_DAYS) plus the entries.
// Turning stars into money is one entry with `amount` and `stars`: familyCore's pointsOf() takes the stars from it,
// so undoing it gives both back.
import { addDays } from './lib/tz.js';

export const MONEY_KINDS = Object.freeze(['allowance', 'stars', 'add', 'payout']);
export const ALLOWANCE_EVERY = Object.freeze(['week', 'month']);
/** The largest amount of one entry (1,000,000.00: enough for pesos too) and of a rate. */
export const MAX_AMOUNT = 100_000_000;
export const MAX_RATE_STARS = 500;
export const MAX_MONEY_NOTE = 80;
/** Stars of one exchange. */
export const MAX_EXCHANGE = 5000;
const MAX_ENTRIES = 500;
/** An allowance missed while Marco was off is added when it is back, up to this many days later. */
export const CATCH_UP_DAYS = 62;
export const REQUEST_DAYS = 7;
/** One per kid, and a family has at most six people. */
const MAX_REQUESTS = 6;
const BY = ['admin', 'phone', 'auto'];
const VIA = ['member', 'phone'];

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CURRENCY = /^[A-Z]{3}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const within = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isoAt = (v) => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
const clean = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : ''); // eslint-disable-line no-control-regex
const newId = () => `mo_${globalThis.crypto.randomUUID().replaceAll('-', '').slice(0, 12)}`;

// ---------------------------------------------------------------- config

/**
 * family.money: { enabled, currency, allowances: { [memberId]: { amount, every, day } }, rate?: { stars, amount },
 * onFamilyPage? }, or null when it was never set up. `day`: 0..6 (0 = Sunday) for a week, 1..31 for a month (the last
 * day in a shorter one). An allowance of somebody who is gone or no longer a kid goes quietly.
 */
export function sanitizeMoney(raw, err, members) {
  if (raw === undefined || raw === null) return null;
  const P = 'family.money';
  if (!isObj(raw)) { err(P, 'expected object'); return null; }
  const flag = (k) => {
    if (raw[k] === undefined || typeof raw[k] === 'boolean') return raw[k] === true;
    err(`${P}.${k}`, 'expected boolean');
    return false;
  };
  let currency = 'EUR';
  if (typeof raw.currency === 'string' && CURRENCY.test(raw.currency)) currency = raw.currency;
  else if (raw.currency !== undefined) err(`${P}.currency`, 'expected a currency code like EUR');

  const kids = new Set(members.filter((m) => m.kid).map((m) => m.id));
  const allowances = {};
  if (raw.allowances !== undefined && !isObj(raw.allowances)) err(`${P}.allowances`, 'expected object');
  for (const [mid, a] of Object.entries(isObj(raw.allowances) ? raw.allowances : {})) {
    if (!kids.has(mid)) continue;
    const p = `${P}.allowances.${mid}`;
    if (!isObj(a)) { err(p, 'expected object'); continue; }
    if (!ALLOWANCE_EVERY.includes(a.every)) { err(`${p}.every`, 'must be week or month'); continue; }
    if (!within(a.amount, 1, MAX_AMOUNT)) { err(`${p}.amount`, `must be between 1 and ${MAX_AMOUNT}`); continue; }
    const [min, max] = a.every === 'week' ? [0, 6] : [1, 31];
    if (!within(a.day, min, max)) { err(`${p}.day`, `must be between ${min} and ${max}`); continue; }
    allowances[mid] = { amount: a.amount, every: a.every, day: a.day };
  }

  let rate = null;
  if (raw.rate !== undefined && raw.rate !== null) {
    if (isObj(raw.rate) && within(raw.rate.stars, 1, MAX_RATE_STARS) && within(raw.rate.amount, 1, MAX_AMOUNT)) rate = { stars: raw.rate.stars, amount: raw.rate.amount };
    else err(`${P}.rate`, 'expected { stars, amount }');
  }
  return {
    enabled: flag('enabled'), currency, allowances, ...(rate ? { rate } : {}),
    // the family page is one link for the whole house, so the amounts are there only when the parents say so
    ...(flag('onFamilyPage') ? { onFamilyPage: true } : {}),
  };
}

export const moneyOn = (family) => family?.money?.enabled === true;

// ---------------------------------------------------------------- state

export const emptyMoney = () => ({ base: {}, entries: [], paid: {}, requests: [] });

const add = (map, mid, n) => { if (n) map[mid] = (map[mid] || 0) + n; };

/** Fold entries that go into the money base and, for exchanges, the stars into `starBase`. */
function foldInto(base, starBase, entries) {
  for (const e of entries) {
    add(base, e.memberId, e.amount);
    if (e.stars) add(starBase, e.memberId, -e.stars);
  }
}

/** A stored or imported `money` cleaned, or null when there is none. Entries over the cap fold into the bases. */
export function sanitizeMoneyState(raw, starBase) {
  if (!isObj(raw)) return null;
  const out = emptyMoney();
  for (const [mid, n] of Object.entries(isObj(raw.base) ? raw.base : {})) if (ID.test(mid) && Number.isInteger(n) && Math.abs(n) < 1e12) out.base[mid] = n;
  // `paid`: the last day whose allowance was looked at, per kid
  for (const [mid, d] of Object.entries(isObj(raw.paid) ? raw.paid : {})) if (ID.test(mid) && typeof d === 'string' && DATE.test(d) && Number.isFinite(Date.parse(d))) out.paid[mid] = d;
  const seen = new Set();
  const all = (Array.isArray(raw.entries) ? raw.entries : []).filter((e) => {
    const ok = isObj(e) && typeof e.id === 'string' && ID.test(e.id) && !seen.has(e.id) && typeof e.memberId === 'string' && ID.test(e.memberId)
      && MONEY_KINDS.includes(e.kind) && within(e.amount, -MAX_AMOUNT, MAX_AMOUNT) && e.amount !== 0 && isoAt(e.at)
      && (e.kind === 'stars' ? within(e.stars, 1, MAX_EXCHANGE) : e.stars === undefined);
    if (ok) seen.add(e.id);
    return ok;
  }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).map((e) => ({
    id: e.id, memberId: e.memberId, kind: e.kind, amount: e.amount, ...(e.kind === 'stars' ? { stars: e.stars } : {}),
    note: clean(e.note, MAX_MONEY_NOTE), by: BY.includes(e.by) ? e.by : 'admin', at: e.at,
    ...(typeof e.date === 'string' && DATE.test(e.date) ? { date: e.date } : {}),
  }));
  foldInto(out.base, starBase, all.splice(0, Math.max(0, all.length - MAX_ENTRIES)));
  out.entries = all;
  const asking = new Set();
  for (const q of Array.isArray(raw.requests) ? raw.requests : []) {
    if (!isObj(q) || typeof q.id !== 'string' || !ID.test(q.id) || typeof q.memberId !== 'string' || !ID.test(q.memberId)
      || asking.has(q.memberId) || !within(q.stars, 1, MAX_EXCHANGE) || !isoAt(q.at)) continue;
    asking.add(q.memberId);
    out.requests.push({ id: q.id, memberId: q.memberId, stars: q.stars, via: VIA.includes(q.via) ? q.via : 'phone', name: clean(q.name, 40), at: q.at });
    if (out.requests.length >= MAX_REQUESTS) break;
  }
  return out;
}

/** Asked too long ago, or dated in the future by a file that was edited. */
const expired = (q, today) => q.at.slice(0, 10) < addDays(today, -REQUEST_DAYS) || q.at.slice(0, 10) > addDays(today, 1);

/** `money` without entries made before `cutoff` (folded) and requests that expired; the same object if none. */
export function pruneMoney(money, starBase, cutoff, today) {
  if (!money) return money;
  const old = money.entries.filter((e) => e.at.slice(0, 10) < cutoff);
  if (!old.length && !money.requests.some((q) => expired(q, today))) return money;
  const base = { ...money.base };
  foldInto(base, starBase, old);
  return { ...money, base, entries: money.entries.filter((e) => !old.includes(e)), requests: money.requests.filter((q) => !expired(q, today)) };
}

/** Balance of every kid in hundredths. It may be below zero: an advance. */
export function moneyOf(family, state) {
  const out = {};
  for (const m of family.members) if (m.kid) out[m.id] = state?.money?.base?.[m.id] || 0;
  for (const e of state?.money?.entries || []) if (e.memberId in out) out[e.memberId] += e.amount;
  return out;
}

/** Stars spent on money, per kid: for familyCore's pointsOf(). */
export function starsExchanged(state, visit) {
  for (const e of state?.money?.entries || []) if (e.stars) visit(e.memberId, e.stars);
}

/** `state` with `entries` added, the oldest over the cap folded. */
function withEntries(state, entries, patch = {}) {
  const money = { ...(state.money || emptyMoney()), ...patch };
  const all = [...money.entries, ...entries];
  const base = { ...money.base };
  const starBase = { ...state.base };
  foldInto(base, starBase, all.splice(0, Math.max(0, all.length - MAX_ENTRIES)));
  return { ...state, rev: state.rev + 1, base: starBase, money: { ...money, base, entries: all } };
}

const kidOf = (family, memberId) => {
  if (!moneyOn(family)) return { error: 'money_off' };
  const member = family.members.find((m) => m.id === memberId);
  if (!member) return { error: 'unknown_member' };
  return member.kid ? { member } : { error: 'not_kid' };
};

// ---------------------------------------------------------------- allowances

/** Whether an allowance falls on `date`. */
export function allowanceOn(a, date) {
  const d = new Date(`${date}T00:00:00Z`);
  if (a.every === 'week') return d.getUTCDay() === a.day;
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return d.getUTCDate() === Math.min(a.day, last);
}

/** The next day of an allowance, from `today` (today included unless it was already looked at). */
export function nextAllowance(a, today, paid = null) {
  for (let i = paid && paid >= today ? 1 : 0; i <= 62; i++) {
    const d = addDays(today, i);
    if (allowanceOn(a, d)) return d;
  }
  return null;
}

/**
 * Add the allowances that fell due since the last time, once each: `paid` moves to today for every kid with one, so
 * neither a restart nor undoing an entry adds it again. A new allowance starts today, never in the past; one that is
 * taken away, or money turned off, forgets its day once that day is over (off and on again on the same day is not
 * paid twice). The same state when nothing changed.
 * @returns {{ state, entries }}
 */
export function settleAllowances(family, state, { today, at }) {
  const wanted = moneyOn(family) ? family.money.allowances : {};
  const before = state.money?.paid || {};
  // today stays looked at for everyone, also for a kid taken out of the family and put back. A day far ahead comes from a
  // clock that was wrong: it counts as today, or nothing would be added until then
  const tomorrow = addDays(today, 1);
  const paid = Object.fromEntries(Object.entries(before).filter(([, d]) => d >= today).map(([k, d]) => [k, d > tomorrow ? today : d]));
  const has = new Set((state.money?.entries || []).filter((e) => e.kind === 'allowance').map((e) => `${e.memberId}|${e.date}`));
  const entries = [];
  for (const m of family.members) {
    const a = m.kid ? wanted[m.id] : null;
    if (!a) continue;
    if (m.id in paid) continue;
    const from = before[m.id] ?? addDays(today, -1);
    paid[m.id] = today;
    const oldest = addDays(today, -CATCH_UP_DAYS);
    for (let d = addDays(from < oldest ? oldest : from, 1); d <= today; d = addDays(d, 1)) {
      if (allowanceOn(a, d) && !has.has(`${m.id}|${d}`)) entries.push({ id: newId(), memberId: m.id, kind: 'allowance', amount: a.amount, note: '', by: 'auto', at, date: d });
    }
  }
  const keys = Object.keys(paid);
  if (!entries.length && keys.length === Object.keys(before).length && keys.every((k) => paid[k] === before[k])) return { state, entries };
  return { state: withEntries(state, entries, { paid }), entries };
}

// ---------------------------------------------------------------- changes

/**
 * Money added or taken by hand ('add', either sign) or paid out ('payout', `amount` above zero; more than there is
 * only with `force`: an advance).
 */
export function applyMoney(family, state, { memberId, kind, amount, note = '', at, force = false, id = newId() }) {
  const k = kidOf(family, memberId);
  if (k.error) return k;
  if (kind !== 'add' && kind !== 'payout') return { error: 'bad_action' };
  if (!within(amount, kind === 'payout' ? 1 : -MAX_AMOUNT, MAX_AMOUNT) || amount === 0) return { error: 'bad_amount' };
  if (kind === 'payout' && !force && moneyOf(family, state)[memberId] < amount) return { error: 'not_enough' };
  const entry = { id, memberId, kind, amount: kind === 'payout' ? -amount : amount, note: clean(note, MAX_MONEY_NOTE), by: 'admin', at };
  return { state: withEntries(state, [entry]), entry, member: k.member };
}

/** The amount `stars` are worth: only whole times the rate, so nothing is rounded. Null when it does not fit. */
export function worthOf(rate, stars) {
  if (!rate || !within(stars, 1, MAX_EXCHANGE) || stars % rate.stars) return null;
  const amount = (stars / rate.stars) * rate.amount;
  return amount <= MAX_AMOUNT ? amount : null;
}

/** Turn stars into money. `points`: the kid's stars now (familyCore pointsOf). */
export function applyExchange(family, state, { memberId, stars, points, by = 'admin', at, id = newId() }) {
  const k = kidOf(family, memberId);
  if (k.error) return k;
  if (!family.money.rate || !family.showPoints) return { error: 'exchange_off' };
  const amount = worthOf(family.money.rate, stars);
  if (amount === null) return { error: 'bad_amount' };
  if ((points || 0) < stars) return { error: 'not_enough' };
  const entry = { id, memberId, kind: 'stars', amount, stars, note: '', by: by === 'phone' ? 'phone' : 'admin', at };
  // the kid's request is answered by this: it never counts twice
  const requests = (state.money?.requests || []).filter((q) => q.memberId !== memberId);
  return { state: withEntries(state, [entry], { requests }), entry, member: k.member };
}

/** Requests that wait for a grown-up. */
export function liveMoneyRequests(family, state, today) {
  if (!moneyOn(family) || !family.money.rate || !family.showPoints) return [];
  const kids = new Set(family.members.filter((m) => m.kid).map((m) => m.id));
  return (state.money?.requests || []).filter((q) => kids.has(q.memberId) && !expired(q, today));
}

/** A kid asks to turn stars into money: nothing moves yet. One at a time; asking again replaces it. */
export function applyMoneyAsk(family, state, { memberId, stars, points, via = 'phone', name = '', at, id = newId() }) {
  // same checks as the exchange itself
  const r = applyExchange(family, state, { memberId, stars, points, at });
  if (r.error) return r;
  // the same again is the same request
  const same = (state.money?.requests || []).find((q) => q.memberId === memberId && q.stars === stars && !expired(q, at.slice(0, 10)));
  if (same) return { state, request: same, changed: false, member: r.member, amount: r.entry.amount };
  const request = { id, memberId, stars, via: VIA.includes(via) ? via : 'phone', name: clean(name, 40), at };
  const requests = [...(state.money?.requests || []).filter((q) => q.memberId !== memberId), request];
  return { state: withEntries(state, [], { requests }), request, changed: true, member: r.member, amount: r.entry.amount };
}

/** Approve (the exchange happens, at today's rate) or decline a request. `memberId`: only one of this kid. */
export function applyMoneyAnswer(family, state, { id, approve, points, by = 'admin', at, today, memberId = null }) {
  const request = liveMoneyRequests(family, state, today).find((q) => q.id === id && (!memberId || q.memberId === memberId));
  if (!request) return { error: 'not_found' };
  if (approve) {
    const r = applyExchange(family, state, { memberId: request.memberId, stars: request.stars, points: points[request.memberId], by, at });
    return r.error ? r : { ...r, request };
  }
  return { state: withEntries(state, [], { requests: state.money.requests.filter((q) => q.id !== id) }), request };
}

/** Take an entry back; an exchange gives the stars back too. */
export function undoMoney(state, id) {
  const entry = state.money?.entries.find((e) => e.id === id);
  if (!entry) return { error: 'not_found' };
  return { state: { ...state, rev: state.rev + 1, money: { ...state.money, entries: state.money.entries.filter((e) => e !== entry) } }, entry };
}

// ---------------------------------------------------------------- views

/** What a kid's money looks like on a screen or a phone. */
export function moneyView(family, state, memberId, today, max = 5) {
  const a = family.money.allowances[memberId];
  const next = a ? nextAllowance(a, today, state.money?.paid?.[memberId]) : null;
  return {
    balance: moneyOf(family, state)[memberId] ?? 0,
    ...(next ? { next: { date: next, amount: a.amount } } : {}),
    last: (max ? (state.money?.entries || []).filter((e) => e.memberId === memberId).slice(-max) : []).reverse()
      .map(({ id, kind, amount, stars, note, at, date }) => ({ id, kind, amount, ...(stars ? { stars } : {}), ...(note ? { note } : {}), at, ...(date ? { date } : {}) })),
  };
}
