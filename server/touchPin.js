// The PIN of the touch screens: 4 to 6 digits the owner sets in the admin, for what security.pinFor names
// (core/touchCore.js PIN_FOR). Only its scrypt hash is kept (secrets.json `touchPin`), and every check is made here: a
// screen that typed it gets a random pass for five minutes, tied to its own credential, that it sends with what it
// asks for (X-Marco-Unlock). Wrong tries lock the screen out, longer each time, and too many in the whole house lock
// every screen, so the few thousand PINs there are cannot be tried one by one. An open screen without a link is known
// only by its address, and a network has many: the house has a limit per day too. Passes and tries are in memory and
// timed with the monotonic clock: setting the machine's clock neither opens nor extends anything. A new PIN, or the
// same one saved again, unlocks everything.
import crypto from 'node:crypto';
import { getConfig, getSecrets, updateSecrets } from './store.js';
import { hashPassword, verifyPassword } from './auth.js';
import { logActivity, logActivityThrottled } from './activity.js';
import { requestScreen } from './displayAccess.js';
import { clientBucket } from './lib/net.js';
import { PIN_RE, PIN_UNLOCK_MS } from './core/touchCore.js';

export const UNLOCK_HEADER = 'x-marco-unlock';
/** Wrong tries before a screen waits, and how long it waits: doubled with every further one. */
export const PIN_TRIES = 5;
export const PIN_LOCK_MS = 60_000;
export const PIN_LOCK_MAX_MS = 60 * 60_000;
/** Wrong tries are forgotten after this long without one. */
export const PIN_FORGET_MS = 6 * 3600_000;
/** Wrong tries of every screen together, per window: a day of guessing gets through one in a hundred of the 4 digit PINs. */
export const PIN_ALL = Object.freeze([{ tries: 25, ms: 15 * 60_000 }, { tries: 100, ms: 24 * 3600_000 }]);

let clock = () => performance.now();
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

/** pass hash → { owner, until } */
const passes = new Map();
/** what tries → { n, at, until } */
const tries = new Map();
let all = [];

const stored = () => {
  const p = getSecrets()?.touchPin;
  return p && typeof p.hash === 'string' && Number.isInteger(p.length) ? p : null;
};

/** What the admin sees: whether there is one, never the PIN. */
export const pinInfo = () => { const p = stored(); return p ? { set: true, length: p.length, setAt: p.setAt ?? null } : { set: false, length: null, setAt: null }; };
/** For the display config: { length }, or null without a PIN. */
export const pinBlock = () => { const p = stored(); return p ? { length: p.length } : null; };

function forgetAll() {
  passes.clear();
  tries.clear();
  all = [];
}

/** Sets the PIN (every screen is locked again) or, with null, removes it. False when it is not 4 to 6 digits. */
export async function setPin(pin, { req = null } = {}) {
  if (pin !== null && !(typeof pin === 'string' && PIN_RE.test(pin))) return false;
  const had = Boolean(stored());
  const next = pin === null ? null : { hash: await hashPassword(pin), length: pin.length, setAt: new Date().toISOString() };
  updateSecrets((s) => { if (next) s.touchPin = next; else delete s.touchPin; });
  forgetAll();
  if (next || had) logActivity('pin.changed', { req, level: 'warn', data: { action: next ? (had ? 'changed' : 'set') : 'removed' } });
  return true;
}

/** Who asks: the credential of the display, else (an admin session, open mode) its address. */
export const displayOwner = (req) => { const a = req.displayAccess; return a?.credHash ? `c:${a.credHash}` : `${a?.via ?? 'open'}:${clientBucket(req)}`; };

/** This request comes from a screen that typed the PIN in the last five minutes. */
export function unlocked(req) {
  const given = req.get?.(UNLOCK_HEADER);
  if (typeof given !== 'string' || !given) return false;
  const p = passes.get(sha(given));
  return Boolean(p && p.owner === displayOwner(req) && p.until > clock());
}

/** `what` (PIN_FOR) needs the PIN and this request does not have it. */
export const pinNeeded = (req, what) => Boolean(stored() && getConfig().security?.pinFor?.includes(what) && !unlocked(req));

/** The first of `list` that asks for the PIN: answered with 403 pin_required. */
export function refusePin(req, res, ...list) {
  if (!list.some((w) => pinNeeded(req, w))) return false;
  res.status(403).json({ error: 'this needs the PIN', code: 'pin_required' });
  return true;
}

/**
 * A PIN typed on a screen: { ok: true, pass, seconds } or { error: 'wrong_pin', left } / { error: 'pin_locked', seconds }.
 * A locked screen is told so before its PIN is looked at, so the right one does not get through either.
 */
export async function tryPin(req, pin) {
  const now = clock();
  const key = displayOwner(req);
  const p = stored();
  if (!p) return { error: 'no_pin' };
  all = all.filter((t) => now - t < PIN_ALL.at(-1).ms);
  let mine = tries.get(key);
  if (mine && now - mine.at > PIN_FORGET_MS) { tries.delete(key); mine = undefined; }
  // (each window is open again once its oldest try that counts is out of it)
  const wait = Math.max(mine?.until ?? 0, ...PIN_ALL.map((w) => (all.length >= w.tries ? all.at(-w.tries) + w.ms : 0))) - now;
  if (wait > 0) return { error: 'pin_locked', seconds: Math.ceil(wait / 1000) };
  // counted before the hash is worked out, so many at once cannot slip through together
  const next = { n: (mine?.n ?? 0) + 1, at: now, until: 0 };
  if (next.n >= PIN_TRIES) next.until = now + Math.min(PIN_LOCK_MAX_MS, PIN_LOCK_MS * 2 ** Math.min(10, next.n - PIN_TRIES));
  tries.set(key, next);
  all.push(now);
  const ok = typeof pin === 'string' && PIN_RE.test(pin) && await verifyPassword(pin, p.hash);
  if (ok && stored() === p) {
    tries.delete(key);
    all.splice(all.indexOf(now), 1);
    const pass = `up_${crypto.randomBytes(24).toString('base64url')}`;
    for (const [k, v] of passes) if (v.until <= now) passes.delete(k);
    passes.set(sha(pass), { owner: displayOwner(req), until: clock() + PIN_UNLOCK_MS });
    return { ok: true, pass, seconds: PIN_UNLOCK_MS / 1000 };
  }
  if (tries.size > 2000) for (const [k, v] of tries) if (now - v.at > PIN_FORGET_MS || v.until < now) tries.delete(k);
  if (!next.until) return { error: 'wrong_pin', left: PIN_TRIES - next.n };
  const { screen } = requestScreen(getConfig(), req);
  logActivityThrottled('pin.locked', key, { everyMs: PIN_LOCK_MS, perMinute: 10 }, { req, actor: `display:${screen?.slug ?? ''}`, level: 'warn', data: { tries: next.n } });
  return { error: 'pin_locked', seconds: Math.ceil((next.until - now) / 1000) };
}

/** "Lock now" on the screen. */
export function lockNow(req) {
  const given = req.get?.(UNLOCK_HEADER);
  if (typeof given === 'string') passes.delete(sha(given));
}

/** Tests only. */
export function _resetPin(now = () => performance.now()) {
  forgetAll();
  clock = now;
}
