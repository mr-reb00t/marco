// What a touch screen can do besides opening things: the PIN, private mode, Undo, kitchen timers and the week's meals
// (docs/API.md "Touch screens"). The rules are in core/touchCore.js, touchPin.js, undo.js, timers.js and family.js.
//   touchDisplayRouter() mounted at /api (after displayAuth). Every POST: JSON, a display that may tap (family.js
//   trustedDisplay), a screen with touch on.
//     POST /display/pin      { pin } → { ok, pass, seconds } | 403 wrong_pin { left } | 429 pin_locked { seconds }
//                            { lock: true } → { ok }  (the pass stops working)
//     POST /display/privacy  { mode: 'on' | 'off', hours? } → { ok }   this screen, or all of its carousel; its quick menu is on
//     POST /display/undo     { id } → { ok } | 404 not_found | 409 too_late
//                            { id, commit: true } → what became of the change
//     GET  /display/timers   → TimersState                             a screen that shows timers
//     POST /display/timers   { ops } → { ok, results, state }
//     GET  /display/meal?slot= → { items: [text] }
//     POST /display/meal     { date, slot, text } → { ok, undo? } | 409 mealie
//   touchAdminRouter() mounted at /api/admin (session):
//     GET /touch-pin → { set, length, setAt }, PUT { pin } , DELETE
//   timersPhone(r, base): GET and POST /family/timers and /member/timers
//   timersHooks(r): GET and POST /api/hooks/timers (a token with the `timers` scope)
import crypto from 'node:crypto';
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import { requestScreen } from '../displayAccess.js';
import { applyPrivacy, screenPrivacy } from '../privacy.js';
import { logActivity } from '../activity.js';
import { allowDisplayToggle, mealIdeas, setMeal, trustedDisplay } from '../family.js';
import { targetMembers } from '../core/carousels.js';
import { showsTimers, touchMore } from '../core/touchCore.js';
import { cleanTimerName, TIMER_MAX_MS, TIMER_MIN_MS, TIMER_OPS_MAX } from '../core/timersCore.js';
import { changeTimers, timersNow } from '../timers.js';
import { displayOwner, lockNow, pinInfo, refusePin, setPin, tryPin } from '../touchPin.js';
import { commit, revert, undo } from '../undo.js';
import { fold } from '../core/lib/text.js';
import { jsonOnly } from './family.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const noStore = (req, res, next) => { res.set('cache-control', 'private, no-store'); next(); };
const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});
const no = (res, status, code, more = {}) => res.status(status).json({ error: code, code, ...more });
const tooMany = (res) => { res.set('retry-after', '60'); return no(res, 429, 'rate_limited'); };

/** The hours the quick menu offers for private mode. */
export const PRIVATE_HOURS = Object.freeze([1, 3]);
/** Requests with timer changes per minute, per screen or phone. */
export const TIMER_CHANGES_PER_MIN = 60;
const hits = new Map();
function allowTimers(key, now = performance.now()) {
  const l = (hits.get(key) ?? []).filter((x) => now - x < 60_000);
  if (l.length >= TIMER_CHANGES_PER_MIN) return false;
  l.push(now);
  hits.set(key, l);
  if (hits.size > 500) for (const [k, v] of hits) if (now - v.at(-1) > 60_000) hits.delete(k);
  return true;
}

const opsOf = (b) => (Array.isArray(b.ops) && b.ops.length && b.ops.length <= TIMER_OPS_MAX ? b.ops : null);

export function touchDisplayRouter() {
  const r = Router();
  r.use(['/display/pin', '/display/privacy', '/display/undo', '/display/timers', '/display/meal'], noStore, jsonOnly);

  /** The screen of a tap: { cfg, screen, carousel, isPrivate }, or null (answered). `ok(screen, isPrivate)`: this one may. */
  const tapped = (req, res, ok) => {
    const cfg = getConfig();
    const { screen, carousel, empty } = requestScreen(cfg, req);
    const isPrivate = !empty && screenPrivacy(cfg, screen).active;
    if (!empty && screen.screen?.touch === true && trustedDisplay(req) && ok(screen, isPrivate)) return { cfg, screen, carousel, isPrivate };
    no(res, 403, 'touch_off');
    return null;
  };

  r.post('/display/pin', wrap(async (req, res) => {
    if (!tapped(req, res, () => true)) return;
    const b = body(req);
    if (b.lock === true) {
      lockNow(req);
      return res.json({ ok: true });
    }
    const out = await tryPin(req, b.pin);
    if (out.ok) return res.json(out);
    if (out.error === 'pin_locked') {
      res.set('retry-after', String(out.seconds));
      return no(res, 429, 'pin_locked', { seconds: out.seconds });
    }
    no(res, out.error === 'no_pin' ? 409 : 403, out.error, out.left === undefined ? {} : { left: out.left });
  }));

  r.post('/display/privacy', (req, res) => {
    const at = tapped(req, res, (s) => touchMore(s, 'menu'));
    if (!at) return;
    const b = body(req);
    if (b.mode !== 'on' && b.mode !== 'off') return no(res, 400, 'bad_mode');
    if (b.hours !== undefined && b.hours !== null && !PRIVATE_HOURS.includes(b.hours)) return no(res, 400, 'bad_hours');
    // a carousel brings its other screens on by itself: what one hides, all of them do
    const screenIds = [...new Set([at.screen.id, ...(at.carousel ? targetMembers(at.cfg, at.carousel.id) : [])])];
    // while any of them is private, turning it on again would also set when that one ends
    const ends = at.cfg.screens.some((s) => screenIds.includes(s.id) && screenPrivacy(at.cfg, s).active);
    if (refusePin(req, res, 'menu', ...(b.mode === 'off' || ends ? ['private'] : []))) return;
    if (!allowDisplayToggle(at.screen.id)) return tooMany(res);
    const end = b.mode === 'on' && b.hours ? new Date(Date.now() + b.hours * 3600_000).toISOString() : null;
    const { targets } = applyPrivacy({ mode: b.mode, end, screenIds, by: 'display' });
    logActivity('privacy.changed', {
      req, actor: `display:${at.screen.slug}`,
      data: { mode: b.mode, via: 'display', screens: targets.map((x) => x.slug), active: targets.filter((x) => x.active).map((x) => x.slug), ...(end ? { until: end } : {}) },
    });
    res.json({ ok: true });
  });

  r.post('/display/undo', wrap(async (req, res) => {
    // (also while private: a change made just before can still be taken back, nothing is shown)
    if (!tapped(req, res, () => true)) return;
    const b = body(req);
    const out = await (b.commit === true ? commit : undo)(b.id, displayOwner(req));
    if (!out.error) return res.json({ ok: true });
    no(res, out.status ?? (out.error === 'not_found' ? 404 : 409), out.code ?? out.error);
  }));

  // Timers say nothing of the family, so a private screen keeps them, without their names: what is on the stove still
  // has to ring, and somebody has to be able to stop it.
  const timerScreen = (req, res) => {
    const cfg = getConfig();
    const { screen, empty } = requestScreen(cfg, req);
    if (!empty && showsTimers(screen)) return { screen, names: !screenPrivacy(cfg, screen).active };
    no(res, 404, 'timers_off');
    return null;
  };
  r.get('/display/timers', (req, res) => {
    const at = timerScreen(req, res);
    if (at) res.json(timersNow({ names: at.names }));
  });
  r.post('/display/timers', (req, res) => {
    const at = tapped(req, res, (s) => showsTimers(s));
    if (!at) return;
    const ops = opsOf(body(req));
    if (!ops) return no(res, 400, 'bad_ops');
    if (!allowTimers(displayOwner(req))) return tooMany(res);
    const { results } = changeTimers(ops, { by: `display:${at.screen.slug}`, req });
    res.json({ ok: true, results, state: timersNow({ names: !at.isPrivate }) });
  });

  const mealScreen = (req, res) => tapped(req, res, (s, isPrivate) => getConfig().family.enabled && touchMore(s, 'meals') && !isPrivate);
  r.get('/display/meal', (req, res) => {
    if (mealScreen(req, res)) res.json({ items: mealIdeas(String(req.query.slot || '')) });
  });
  r.post('/display/meal', (req, res) => {
    const at = mealScreen(req, res);
    if (!at) return;
    if (!allowDisplayToggle(at.screen.id)) return tooMany(res);
    const b = body(req);
    const out = setMeal({ date: b.date, slot: b.slot, text: b.text, by: 'display', screen: at.screen, req });
    if (out.error) return no(res, out.error === 'mealie' ? 409 : 400, out.error);
    res.json({ ok: true, ...(out.changed ? { undo: revert({ owner: displayOwner(req), back: out.back }) } : {}) });
  });
  return r;
}

export function touchAdminRouter() {
  const r = Router();
  r.use('/touch-pin', requireAuth, noStore);
  r.get('/touch-pin', (req, res) => res.json(pinInfo()));
  r.put('/touch-pin', wrap(async (req, res) => {
    if (!(await setPin(body(req).pin ?? '', { req }))) return no(res, 400, 'bad_pin');
    res.json(pinInfo());
  }));
  r.delete('/touch-pin', wrap(async (req, res) => {
    await setPin(null, { req });
    res.json(pinInfo());
  }));
  return r;
}

/**
 * GET and POST `base` for a phone page. `who(req)`: { key, by, names } (already let in). `names` false: its timers start
 * without a name, which every screen would show.
 */
export function timersPhone(r, base, who) {
  // only where they can be seen and heard: with no screen that shows them the page says nothing of them
  const used = () => getConfig().screens.some(showsTimers) || timersNow().items.length > 0;
  r.get(base, noStore, (req, res) => res.json({ ...timersNow(), ...(used() ? {} : { off: true }) }));
  r.post(base, noStore, (req, res) => {
    const ops = opsOf(body(req));
    if (!ops) return no(res, 400, 'bad_ops');
    if (!used()) return no(res, 404, 'timers_off');
    const w = who(req);
    if (!allowTimers(w.key)) return tooMany(res);
    const { results, view } = changeTimers(w.names === false ? ops.map((op) => (op?.name === undefined ? op : { ...op, name: '' })) : ops, { by: w.by, req });
    res.json({ ok: true, results, state: view });
  });
}

const HOOK_ACTIONS = ['start', 'pause', 'resume', 'add', 'stop'];

/** The hook routes, added to the hooks router `r` (bearerAuth already ran). */
export function timersHooks(r, { scope, jsonOnly: json }) {
  const info = (t, now) => ({ id: t.id, name: t.name, seconds: Math.round(t.ms / 1000), left: Math.ceil((t.left ?? Math.max(0, t.endsAt - now)) / 1000), state: t.left !== undefined ? 'paused' : t.endsAt <= now ? 'ringing' : 'running' });
  const list = () => { const v = timersNow(); return v.items.map((t) => info(t, v.now)); };
  r.get('/timers', scope, (req, res) => {
    const timers = list();
    const next = timers.filter((t) => t.state === 'running').sort((a, b) => a.left - b.left)[0];
    // flat values for a sensor: how many there are, and the next one to end
    res.json({ count: timers.length, ringing: timers.filter((t) => t.state === 'ringing').length, next: next ?? null, timers });
  });
  r.post('/timers', scope, json, (req, res) => {
    const b = body(req);
    const action = b.action ?? 'start';
    if (!HOOK_ACTIONS.includes(action)) return res.status(400).json({ error: `action must be one of ${HOOK_ACTIONS.join(', ')}` });
    const by = `token:${req.apiToken.name}`;
    const secs = b.seconds !== undefined ? Number(b.seconds) : b.minutes !== undefined ? Number(b.minutes) * 60 : NaN;
    if (action === 'start') {
      if (!(secs * 1000 >= TIMER_MIN_MS && secs * 1000 <= TIMER_MAX_MS)) return res.status(400).json({ error: `minutes or seconds is required, from ${TIMER_MIN_MS / 1000} seconds to ${TIMER_MAX_MS / 3600_000} hours` });
      const id = `tm_${crypto.randomBytes(8).toString('hex')}`;
      const out = changeTimers([{ op: 'start', id, ms: secs * 1000, name: b.name }], { by, req });
      if (out.results[0].error) return res.status(409).json({ error: 'there are too many timers' });
      return res.json({ ok: true, timer: list().find((t) => t.id === id) });
    }
    // which one: its id, its name, or all of them
    const timers = list();
    const name = fold(cleanTimerName(b.name));
    const hit = b.all === true ? timers : b.id !== undefined ? timers.filter((t) => t.id === b.id) : name ? timers.filter((t) => fold(t.name) === name) : timers.length === 1 ? timers : [];
    if (!hit.length) return res.status(404).json({ error: timers.length ? 'no such timer: give its name or its id, or all: true' : 'no timer is running', timers });
    if (action === 'add' && !(secs > 0 && secs * 1000 <= TIMER_MAX_MS)) return res.status(400).json({ error: 'minutes or seconds is required' });
    changeTimers(hit.map((t) => ({ op: action, id: t.id, ...(action === 'add' ? { ms: secs * 1000 } : {}) })), { by, req });
    res.json({ ok: true, timers: list() });
  });
}

/** Tests only. */
export const _resetTouchRates = () => hits.clear();
