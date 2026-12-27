// "Events from a photo, a PDF or a text" (server/eventImport.js; docs/API.md "Events from a document").
//   eventImportAdminRouter() mounted at /api/admin (session required):
//     GET  /event-import        → { info, key, calendars, members }
//     PUT  /event-import/key    { key, provider, url? } → { set, hint, otherUrl }   (write-only, tied to its address)
//     POST /event-import/test   { provider, model, url?, key? } → { ok, vision?, name?, error?, models? }
//     POST /event-import/save   { calendar, memberId?, events } → { ok, results }
//   importReadRoutes(app), before the body parsers of app.js because a picture is larger than what they take (the
//   caller is checked first, then the body is read):
//     POST /api/admin/event-import/read   { text } or { images: [base64 JPEG] }, local? → { events, with, dropped }
//     POST /api/member/import/read        the same, with the phone's token and the permission to add events
//   The member's save is in routes/familyAccess.js with the other actions.
import express, { Router } from 'express';
import { csrfGuard, requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import { memberAuth, memberMayImport } from '../familyAccess.js';
import { writableSources } from '../calendarWrite.js';
import { ImportError, importInfo, keyStatus, readDocument, readSaveBody, saveEvents, saveKey, testImport } from '../eventImport.js';
import { IMPORT_LIMITS, readImportBody } from '../core/eventImportCore.js';

const noStore = (req, res, next) => { res.set('cache-control', 'private, no-store'); next(); };
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const fail = (res, code, status) => res.status(status).json({ error: code, code });

/** Reads the body and answers with the events. `who(req)`: { who, by }. */
const readHandler = (who) => wrap(async (req, res) => {
  const doc = readImportBody(req.body);
  if (doc.error) return fail(res, doc.error, doc.error === 'too_large' ? 413 : 400);
  // the person closed the page: the provider is not waited for
  const gone = new AbortController();
  res.on('close', () => { if (!res.writableEnded) gone.abort(); });
  try {
    res.json(await readDocument(doc.value, { ...who(req), req, signal: gone.signal }));
  } catch (err) {
    if (!(err instanceof ImportError)) throw err;
    if (!res.destroyed) fail(res, err.code, err.status);
  }
});

export function importReadRoutes(app) {
  const body = [
    express.json({ limit: IMPORT_LIMITS.bodyBytes }),
    // too large or cut short: said like any other reason, and never with the document in a log
    (err, req, res, next) => (err ? fail(res, err.status === 413 ? 'too_large' : 'empty', err.status === 413 ? 413 : 400) : next()),
  ];
  app.post('/api/admin/event-import/read', noStore, csrfGuard(), requireAuth, body, readHandler(() => ({ who: 'admin' })));
  app.post('/api/member/import/read', noStore, csrfGuard(), memberAuth, (req, res, next) => (memberMayImport(req.member) ? next() : fail(res, 'not_allowed', 403)), body,
    readHandler((req) => ({ who: `person:${req.member.person.id}`, by: `family:${req.member.person.name}` })));
}

export function eventImportAdminRouter() {
  const r = Router();
  r.use('/event-import', requireAuth, noStore);

  r.get('/event-import', (req, res) => {
    const cfg = getConfig();
    res.json({
      info: importInfo(), key: keyStatus(), calendars: writableSources(cfg).map(({ id, name, color, emoji }) => ({ id, name, color, emoji })),
      members: (cfg.family?.enabled ? cfg.family.members : []).map((m) => ({ id: m.id, name: m.name, avatar: m.avatar || '', color: m.color })),
    });
  });

  r.put('/event-import/key', (req, res) => {
    const { key, provider, url, model } = req.body ?? {};
    if (typeof key !== 'string' || key.length > 600) return fail(res, 'invalid_key', 400);
    if (!saveKey(key.trim(), { provider, url, model })) return fail(res, 'invalid_key', 400);
    res.json(keyStatus());
  });

  r.post('/event-import/test', wrap(async (req, res) => {
    const { key, provider, url, model } = req.body ?? {};
    res.json(await testImport({ ai: { provider, url, model }, key: typeof key === 'string' ? key.trim() : '' }));
  }));

  r.post('/event-import/save', wrap(async (req, res) => {
    const b = readSaveBody(req.body);
    if (b.error) return fail(res, b.error, 400);
    res.json({ ok: true, results: await saveEvents(b.value.events, { ...b.value, req }) });
  }));
  return r;
}
