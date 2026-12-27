// The routes of CalDAV accounts (C4), of adding and changing events from a screen (B1) and of the private iCal link of
// Marco's own calendar (B6). See docs/API.md.
//   calendarsAdminRouter() mounted at /api/admin (session required):
//     GET    /caldav/accounts                → CaldavAccount[]  (never the password)
//     POST   /caldav/connect  CaldavConnectRequest → CaldavConnectResponse | 400 / 409 / 502 { error: caldav_… }
//     GET    /caldav/calendars?account=      → CaldavCalendarItem[]
//     DELETE /caldav/accounts/:id            → { ok }
//     GET    /calendar-write                 → { [sourceId]: CalendarWriteState }  (the calendars with writing on)
//     GET    /calendar-feed                  → CalendarFeedInfo
//     POST   /calendar-feed                  → CalendarFeedInfo  (make the link, or a new one: the old one stops)
//     PATCH  /calendar-feed   { include }    → CalendarFeedInfo
//     DELETE /calendar-feed                  → { ok }
//   calendarsDisplayRouter() mounted at /api (after displayAuth), only for a screen with touch and touchEdit on, not
//   private, from a display that may tap; only the calendars that screen shows:
//     GET    /display/calendar/event?id=&start= → DisplayEventDetail
//     POST   /display/calendar/create  { calendar, draft }            → { ok, id }
//     POST   /display/calendar/update  { id, start, scope, v, draft, hold? } → { ok, undo? }
//     POST   /display/calendar/delete  { id, start, scope, v, hold? }        → { ok, undo? }
//   (the two ask for the PIN when security.pinFor has 'events': 403 pin_required, touchPin.js)
//   A change that was not made answers { error, code }: code is an EventWriteError.
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import { logActivity } from '../activity.js';
import { requestScreen } from '../displayAccess.js';
import { screenPrivacy } from '../privacy.js';
import { allowDisplayToggle, trustedDisplay } from '../family.js';
import { jsonOnly } from './family.js';
import { screenEdits, displayCalendarEdit } from '../core/calendarEditCore.js';
import { createEvent, deleteEvent, findEvent, holdDelete, holdUpdate, readEvent, updateEvent, writableSources, writeState } from '../calendarWrite.js';
import { displayOwner, refusePin } from '../touchPin.js';
import * as caldav from '../caldav.js';
import { feedInfo, revokeFeed, rotateFeed, setFeedInclude } from '../calendarFeed.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const noStore = (req, res, next) => { res.set('cache-control', 'private, no-store'); next(); };
const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});

/** HTTP status and code of a CalDAV failure, for the admin (it says it in words, apiErrors.ts). */
function caldavFail(res, err) {
  if (!(err instanceof caldav.CaldavError)) throw err;
  const code = { auth_failed: 'caldav_credentials', bad_address: 'caldav_address', redirected: 'caldav_redirected', not_caldav: 'caldav_not_found', not_found: 'caldav_not_found', forbidden: 'caldav_credentials', too_many_accounts: 'caldav_too_many' }[err.code] ?? 'caldav_unavailable';
  return res.status(code === 'caldav_unavailable' ? 502 : 400).json({ error: code, ...(err.to ? { to: err.to } : {}), ...(code === 'caldav_unavailable' ? { detail: err.message.slice(0, 120) } : {}) });
}

export function calendarsAdminRouter() {
  const r = Router();
  r.use(['/caldav', '/calendar-write', '/calendar-feed'], requireAuth, noStore);

  r.get('/caldav/accounts', (req, res) => res.json(caldav.listAccounts()));
  r.post('/caldav/connect', wrap(async (req, res) => {
    const b = body(req);
    const text = (v, max) => (typeof v === 'string' && v.length <= max ? v : '');
    const user = text(b.user, 320).trim();
    const password = text(b.password, 1024);
    if (!text(b.url, 2048) || !user || !password) return res.status(400).json({ error: 'caldav_address' });
    try {
      const out = await caldav.connect({ url: b.url, user, password, insecureTls: b.insecureTls === true, id: text(b.id, 64) });
      const account = caldav.listAccounts().find((a) => a.id === out.id);
      logActivity('caldav.connected', { req, data: { account: `${account.user} (${account.host})` } });
      res.json({ account, calendars: out.calendars });
    } catch (err) {
      caldavFail(res, err);
    }
  }));
  r.get('/caldav/calendars', wrap(async (req, res) => {
    const id = String(req.query.account || '');
    if (!caldav.caldavAccount(id)) return res.status(404).json({ error: 'not found' });
    try {
      res.json(await caldav.listCalendars(id));
    } catch (err) {
      caldavFail(res, err);
    }
  }));
  r.delete('/caldav/accounts/:id', (req, res) => {
    const id = String(req.params.id);
    const account = caldav.listAccounts().find((a) => a.id === id);
    if (!account) return res.status(404).json({ error: 'not found' });
    caldav.removeAccount(id);
    // its calendars leave the config when the admin saves, as for Google and Microsoft accounts
    logActivity('caldav.removed', { req, data: { account: `${account.user} (${account.host})` } });
    res.json({ ok: true });
  });

  r.get('/calendar-write', (req, res) => res.json(Object.fromEntries(getConfig().calendar.sources.filter((s) => s.write).map((s) => [s.id, writeState(s)]))));

  r.get('/calendar-feed', (req, res) => res.json(feedInfo()));
  r.post('/calendar-feed', (req, res) => res.json(rotateFeed({ req })));
  r.patch('/calendar-feed', (req, res) => {
    const out = setFeedInclude(body(req).include);
    return out ? res.json(out) : res.status(404).json({ error: 'not found' });
  });
  r.delete('/calendar-feed', (req, res) => (revokeFeed({ req }) ? res.json({ ok: true }) : res.status(404).json({ error: 'not found' })));
  return r;
}

/** DisplayConfig.calendarEdit of the request's screen, null on a screen that may not change events now. */
export const calendarEditOf = (req, cfg, screen) => displayCalendarEdit(cfg, screen, {
  isPrivate: screenPrivacy(cfg, screen).active, trusted: trustedDisplay(req), writable: screen?.screen?.touchEdit ? writableSources(cfg) : [],
});

export function calendarsDisplayRouter() {
  const r = Router();
  r.use('/display/calendar', noStore, jsonOnly, (req, res, next) => {
    const cfg = getConfig();
    const { screen, empty } = requestScreen(cfg, req);
    if (empty || !screenEdits(screen, { isPrivate: screenPrivacy(cfg, screen).active, trusted: trustedDisplay(req) })) {
      return res.status(403).json({ error: 'this screen may not change events', code: 'not_allowed' });
    }
    req.editScreen = screen;
    next();
  });
  const send = (res, out) => {
    if (!out.error) return res.json({ ok: true, ...(out.id ? { id: out.id } : {}), ...(out.undo ? { undo: out.undo } : {}) });
    if (out.status === 429) res.set('retry-after', '60');
    return res.status(out.status).json({ error: out.error, code: out.code });
  };
  const gone = (res) => res.status(404).json({ error: 'not_found', code: 'not_found' });
  const opts = (req) => ({ by: `display:${req.editScreen.slug}`, req });

  r.get('/display/calendar/event', wrap(async (req, res) => {
    const ref = await findEvent({ id: String(req.query.id || ''), start: String(req.query.start || ''), screen: req.editScreen });
    if (!ref) return gone(res);
    const out = await readEvent(ref);
    if (out.error) return send(res, out);
    // only what the form shows: a place or notes stay on the server
    const form = (d) => { if (!d) return null; const { location, notes, ...rest } = d; return rest; };
    res.json({ sourceId: ref.sourceId, one: form(out.one), all: form(out.all), v: out.v });
  }));

  const change = (fn) => wrap(async (req, res) => {
    if (!allowDisplayToggle(req.editScreen.id)) return send(res, { error: 'rate_limited', code: 'rate_limited', status: 429 });
    const b = body(req);
    const d = b.draft && typeof b.draft === 'object' && !Array.isArray(b.draft) ? b.draft : {};
    // the form has no place and no notes: a screen never changes them
    const { location, notes, ...draft } = d;
    return fn(req, res, b, draft);
  });
  r.post('/display/calendar/create', change(async (req, res, b, draft) => {
    const cfg = getConfig();
    const edit = calendarEditOf(req, cfg, req.editScreen);
    if (!edit?.calendars.some((c) => c.id === b.calendar)) return send(res, { error: 'not_allowed', code: 'not_allowed', status: 403 });
    send(res, await createEvent(b.calendar, draft, opts(req)));
  }));
  const refOf = async (req, b) => {
    const ref = await findEvent({ id: String(b.id || ''), start: String(b.start || ''), screen: req.editScreen });
    return ref && { ...ref, scope: b.scope === 'all' ? 'all' : 'one', v: typeof b.v === 'string' ? b.v.slice(0, 40) : '' };
  };
  // `hold`: the screen offers Undo, so the change is shown now and made a few seconds later (undo.js); the answer has the
  // id for POST /display/undo
  r.post('/display/calendar/update', change(async (req, res, b, draft) => {
    if (refusePin(req, res, 'events')) return undefined;
    const ref = await refOf(req, b);
    if (!ref) return gone(res);
    return send(res, b.hold === true ? await holdUpdate(ref, draft, { ...opts(req), owner: displayOwner(req) }) : await updateEvent(ref, draft, opts(req)));
  }));
  r.post('/display/calendar/delete', change(async (req, res, b) => {
    if (refusePin(req, res, 'events')) return undefined;
    const ref = await refOf(req, b);
    if (!ref) return gone(res);
    return send(res, b.hold === true ? await holdDelete(ref, { ...opts(req), owner: displayOwner(req) }) : await deleteEvent(ref, opts(req)));
  }));
  return r;
}
