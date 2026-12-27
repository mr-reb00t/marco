// Kitchen timers of the household: the changes, kept apart from files and clocks. A timer is
// { id, name, ms, endsAt, left, by, at }: `endsAt` (epoch ms, the server's clock) while it runs, `left` (ms) while it is
// paused. One that ended keeps ringing until somebody stops it, or for RING_MS.
//
// Screens keep working while the server does not answer: they make the id of a new timer themselves and send their
// changes later, each with its own `oid` and how long ago it was made (`ago`), so nothing is done twice and the time
// that passed is not lost.

export const TIMERS_MAX = 12;
export const TIMER_MIN_MS = 5_000;
export const TIMER_MAX_MS = 24 * 3600_000;
export const TIMER_NAME_MAX = 40;
/** Minutes offered with one tap. */
export const TIMER_PRESETS = Object.freeze([1, 3, 5, 10, 15, 30]);
/** One that ended and nobody stopped goes by itself after this long. */
export const RING_MS = 10 * 60_000;
/** Changes in one request, and how many ids of changes are remembered. */
export const TIMER_OPS_MAX = 30;
const SEEN_MAX = 300;
/** A change made while the server was away counts from when it was made, at most this long ago. */
const AGO_MAX = 12 * 3600_000;

export const TIMER_ID_RE = /^tm_[a-z0-9]{8,24}$/;
const OID_RE = /^[A-Za-z0-9_-]{6,40}$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const int = (v, min, max) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null);

export const cleanTimerName = (v) => (typeof v === 'string' ? [...v.replace(/\p{C}/gu, ' ').replace(/\s+/g, ' ').trim()].slice(0, TIMER_NAME_MAX).join('').trim() : '');

/** The stored state, whatever the file says: { rev, items, seen }. */
export function sanitizeTimers(raw) {
  const items = [];
  for (const t of isObj(raw) && Array.isArray(raw.items) ? raw.items : []) {
    if (!isObj(t) || !TIMER_ID_RE.test(t.id) || items.some((x) => x.id === t.id)) continue;
    const ms = int(t.ms, TIMER_MIN_MS, TIMER_MAX_MS);
    const endsAt = int(t.endsAt, 0, Number.MAX_SAFE_INTEGER);
    const left = int(t.left, 0, TIMER_MAX_MS);
    if (ms === null || (endsAt === null && left === null)) continue;
    items.push({ id: t.id, name: cleanTimerName(t.name), ms, endsAt: left === null ? endsAt : null, left, by: typeof t.by === 'string' ? t.by.slice(0, 80) : '', at: int(t.at, 0, Number.MAX_SAFE_INTEGER) ?? 0 });
    if (items.length >= TIMERS_MAX) break;
  }
  return {
    rev: isObj(raw) && Number.isSafeInteger(raw.rev) && raw.rev > 0 ? raw.rev : 1,
    items,
    seen: isObj(raw) && Array.isArray(raw.seen) ? raw.seen.filter((x) => typeof x === 'string' && OID_RE.test(x)).slice(-SEEN_MAX) : [],
  };
}

/** Without the ones that have been ringing for RING_MS. The same object when none has. */
export function pruneTimers(state, now) {
  const items = state.items.filter((t) => t.endsAt === null || now - t.endsAt < RING_MS);
  return items.length === state.items.length ? state : { ...state, rev: state.rev + 1, items };
}

/** The clock of the machine jumped by `drift` ms (it was set): the timers that run keep the time they had left. */
export const shiftTimers = (state, drift) => ({ ...state, rev: state.rev + 1, items: state.items.map((t) => (t.endsAt === null ? t : { ...t, endsAt: t.endsAt + drift })) });

/** Milliseconds left (0 when it ended). */
export const timerLeft = (t, now) => (t.left !== null ? t.left : Math.max(0, t.endsAt - now));

/**
 * One change over the list: { items, done } or { error }. `done`: what to write in the log (null: nothing changed).
 *   start  { id, ms, name? }    pause, resume, stop  { id }    add  { id, ms }
 */
function applyOp(items, op, at, by) {
  const i = items.findIndex((t) => t.id === op.id);
  const t = items[i];
  const put = (next) => items.map((x, k) => (k === i ? next : x));
  if (op.op === 'start') {
    if (!TIMER_ID_RE.test(op.id)) return { error: 'bad_id' };
    // sent twice, or started here and there with the same id: the first one stays
    if (t) return { items, done: null };
    const ms = int(op.ms, TIMER_MIN_MS, TIMER_MAX_MS);
    if (ms === null) return { error: 'bad_time' };
    if (items.length >= TIMERS_MAX) return { error: 'timers_full' };
    const made = { id: op.id, name: cleanTimerName(op.name), ms, endsAt: at + ms, left: null, by, at };
    return { items: [...items, made], done: made };
  }
  // somebody stopped it meanwhile: a late pause or stop has nothing left to do
  if (!t) return { items, done: null };
  switch (op.op) {
    case 'stop': return { items: items.filter((x) => x !== t), done: t };
    case 'pause': return t.left !== null || t.endsAt <= at ? { items, done: null } : { items: put({ ...t, left: t.endsAt - at, endsAt: null }), done: t };
    case 'resume': return t.left === null ? { items, done: null } : { items: put({ ...t, endsAt: at + t.left, left: null }), done: t };
    case 'add': {
      const ms = int(op.ms, 1000, TIMER_MAX_MS);
      if (ms === null) return { error: 'bad_time' };
      // one that is ringing starts again with that time
      const next = t.left !== null ? { ...t, left: Math.min(TIMER_MAX_MS, t.left + ms) } : { ...t, endsAt: Math.min(at + TIMER_MAX_MS, Math.max(at, t.endsAt) + ms) };
      return { items: put({ ...next, ms: Math.max(t.ms, timerLeft(next, at)) }), done: t };
    }
    default: return { error: 'bad_op' };
  }
}

/**
 * Applies changes in order. A change with an `oid` already seen is skipped. Returns { state, results, log }:
 * `results[i]` = { ok: true } or { error }, `log` = the changes that did something [{ op, timer }].
 */
export function applyTimerOps(state, ops, { now, by = '' }) {
  let { items } = state;
  const seen = [...state.seen];
  const known = new Set(seen);
  const results = [];
  const log = [];
  for (const op of ops) {
    if (!isObj(op) || typeof op.op !== 'string' || typeof op.id !== 'string') { results.push({ error: 'bad_op' }); continue; }
    if (op.oid !== undefined) {
      if (typeof op.oid !== 'string' || !OID_RE.test(op.oid)) { results.push({ error: 'bad_op' }); continue; }
      if (known.has(op.oid)) { results.push({ ok: true }); continue; }
    }
    const at = now - (int(op.ago, 0, AGO_MAX) ?? 0);
    const r = applyOp(items, op, at, by);
    if (r.error) { results.push({ error: r.error }); continue; }
    if (op.oid) { seen.push(op.oid); known.add(op.oid); }
    items = r.items;
    if (r.done) log.push({ op: op.op, timer: r.done });
    results.push({ ok: true });
  }
  const changed = log.length > 0;
  return { state: changed || seen.length !== state.seen.length ? { rev: state.rev + (changed ? 1 : 0), items, seen: seen.slice(-SEEN_MAX) } : state, results, log };
}

/** What screens and phones get. `names` false (a private screen): the timers without what they are for. */
export function timersView(state, now, { names = true } = {}) {
  return {
    rev: state.rev,
    now,
    items: state.items.map((t) => ({ id: t.id, name: names ? t.name : '', ms: t.ms, ...(t.left !== null ? { left: t.left } : { endsAt: t.endsAt }) })),
  };
}
