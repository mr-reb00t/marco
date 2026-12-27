// The household cards (server/house.js, core/houseCore.js). Every answer: cache-control private, no-store.
//   houseAdminRouter() mounted at /api/admin (session required):
//     GET    /wifi            → { saved: ssid[] }  (the networks with a password; never the password)
//     PUT    /wifi            { ssid, password } → { saved }  ('' takes it out; 400 invalid_ssid, invalid_password)
//     GET    /notes           → { notes: AdminNote[] }
//     POST   /notes           { name?, text? } → { note }  (409 too_many)
//     PUT    /notes/:id       { name?, text?, clear? } → { note }  (clear: takes the drawing out)
//     DELETE /notes/:id       → { ok }
//     POST   /bins/test       → { ok, delivered }  (the reminder now, with the next bins; 409 no_bins)
//   houseDisplayRouter() mounted at /api (after displayAuth):
//     GET    /display/house   → HouseResponse, only what the cards the screen shows now need
//     POST   /display/note    { note, do: 'add' | 'undo' | 'clear', ... } → { ok, note, id? }: a finger on a note, only
//            one the screen shows now, on a screen with touch on that is not private, from a trusted display
//            (403 touch_off, 404 not_found, 409 stale | full with the note as it is, 429 rate_limited)
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import { requestScreen } from '../displayAccess.js';
import { trustedDisplay } from '../family.js';
import { hiddenItems } from '../canvasConditions.js';
import { screenPrivacy } from '../privacy.js';
import { createAnnouncement } from '../announce.js';
import { houseCards } from '../core/houseCore.js';
import { binDates, binSources } from '../core/binsCore.js';
import { localDate } from '../core/lib/tz.js';
import { binAnnouncement, deleteNote, displayHouse, drawNote, listNotes, mayDraw, putNote, setWifiPassword, wifiSaved } from '../house.js';
import { jsonOnly } from './family.js';

const noStore = (req, res, next) => { res.set('cache-control', 'private, no-store'); next(); };
const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});
const STATUS = { too_many: 409, not_found: 404, invalid_ssid: 400, invalid_password: 400, bad_op: 400, stale: 409, full: 409, rate_limited: 429 };
const fail = (res, code, extra = {}) => res.status(STATUS[code] || 400).json({ error: code, code, ...extra });

export function houseAdminRouter() {
  const r = Router();
  r.use(['/wifi', '/notes', '/bins'], requireAuth, noStore);

  r.get('/wifi', (req, res) => res.json({ saved: wifiSaved() }));
  r.put('/wifi', (req, res) => {
    const out = setWifiPassword(body(req), { req });
    return out.error ? fail(res, out.error) : res.json(out);
  });

  r.get('/notes', (req, res) => res.json({ notes: listNotes() }));
  r.post('/notes', (req, res) => {
    const b = body(req);
    const out = putNote({ name: b.name, text: b.text }, { req });
    return out.error ? fail(res, out.error) : res.json(out);
  });
  r.put('/notes/:id', (req, res) => {
    const b = body(req);
    const out = putNote({ id: String(req.params.id), name: b.name, text: b.text, clear: b.clear === true }, { req });
    return out.error ? fail(res, out.error) : res.json(out);
  });
  r.delete('/notes/:id', (req, res) => (deleteNote(String(req.params.id), { req }) ? res.json({ ok: true }) : fail(res, 'not_found')));

  r.post('/bins/test', (req, res) => {
    const cfg = getConfig();
    const bins = cfg.bins;
    if (!bins?.items.length) return res.status(409).json({ error: 'no_bins', code: 'no_bins' });
    // the next ones by their own days; bins that come from a calendar stand for themselves
    const next = binSources(bins) ? null : binDates(bins, localDate(new Date(), cfg.datetime.timezone))[0];
    const items = next ? bins.items.filter((b) => next.ids.includes(b.id)) : bins.items.slice(0, 1);
    const out = createAnnouncement({ ...binAnnouncement({ ...cfg, bins: { ...bins, remind: bins.remind ?? {} } }, items), durationSec: 30 }, { via: 'admin', by: req.session?.user?.email || 'admin' });
    res.json({ ok: true, delivered: out.delivered });
  });
  return r;
}

export function houseDisplayRouter() {
  const r = Router();
  r.use(['/display/house', '/display/note'], noStore, jsonOnly);

  r.get('/display/house', async (req, res, next) => {
    try {
      const cfg = getConfig();
      const { screen, empty } = requestScreen(cfg, req);
      if (empty) return res.json({ today: localDate(new Date(), cfg.datetime.timezone) });
      res.json(await displayHouse(cfg, screen, { trusted: trustedDisplay(req), preview: req.displayAccess?.via === 'session' && req.query.preview === '1' }));
    } catch (err) {
      next(err);
    }
  });

  r.post('/display/note', (req, res) => {
    const cfg = getConfig();
    const { screen, empty } = requestScreen(cfg, req);
    const isPrivate = empty || screenPrivacy(cfg, screen).active;
    const b = body(req);
    if (empty || !mayDraw(screen, isPrivate, trustedDisplay(req))) return res.status(403).json({ error: 'touch is off on this screen', code: 'touch_off' });
    const cards = houseCards(screen, { tz: cfg.datetime.timezone, hidden: hiddenItems(cfg, screen), isPrivate });
    if (typeof b.note !== 'string' || !b.note || !cards.some((c) => c.kind === 'note' && c.props?.note === b.note)) return fail(res, 'not_found');
    const out = drawNote(screen, b.note, b);
    if (out.error === 'rate_limited') res.set('retry-after', '30');
    if (out.error) return fail(res, out.error, out.note ? { note: out.note } : {});
    res.json({ ok: true, ...out });
  });
  return r;
}
