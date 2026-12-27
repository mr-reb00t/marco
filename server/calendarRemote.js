// The calendars Marco writes to (B1): Google, Microsoft and CalDAV behind the same five steps, used by
// server/calendarWrite.js. Every change starts by reading the event again: its version there says whether somebody
// changed it since the screen showed it, and the change itself carries that version (If-Match), so a change made on a
// phone in between is refused by the calendar's own server and never written over.
//
//   open(source, w, start)   → { one, all, v, … }   the day and the whole series as drafts (all null: a single event)
//   create(source, draft)    → its `w`
//   update(source, opened, { scope, draft, changed })
//   remove(source, opened, scope)
// `w` is what calendars.js says an event is ({ uid, series } or { uid, href, recurring, occ }).
import crypto from 'node:crypto';
import { getConfig } from './store.js';
import * as google from './google.js';
import * as microsoft from './microsoft.js';
import { CaldavError, deleteObject, getObject, newHref, putObject } from './caldav.js';
import { googleToRaw } from './calendars.js';
import { expandEvents, parseIcsText } from './ics.js';
import { hash } from './lib/text.js';
import { HttpError } from './lib/http.js';
import { localDate } from './core/lib/tz.js';
import { draftInstants, fromFirstDay, rawToDraft } from './core/eventDraft.js';
import { rruleToRepeat } from './core/icsWrite.js';
import { dropOne, editAll, editOne, newObject, objectInfo } from './core/icsEdit.js';
import { googleBody, googleEditable, googleId, googleMember, googleRrule } from './core/googleEvents.js';
import { graphBody, graphEditable, graphEtag, graphRepeat, graphToRaw } from './core/microsoftGraph.js';

const DAY = 86_400_000;

/** A change that was not made; `code` is an EventWriteError (web/shared/types.ts). */
export class WriteError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

/** Any failure of the three as a WriteError (a bug stays what it is). */
export function writeError(err) {
  if (err instanceof WriteError) return err;
  const { status = 0, code } = err;
  if (err instanceof CaldavError) {
    return new WriteError({ auth_failed: 'reconnect', redirected: 'reconnect', forbidden: 'no_permission', not_found: 'not_found', conflict: 'conflict' }[code] ?? 'offline', err.message);
  }
  if (code === 'auth_failed' || status === 401 || err.oauth === 'invalid_grant' || /not connected|No refresh token/.test(err.message)) return new WriteError('reconnect', err.message);
  if (!(err instanceof HttpError)) return err;
  const why = err.reasons ?? [];
  if (status === 429 || why.some((r) => /rateLimit|quota/i.test(r))) return new WriteError('rate_limited', err.message);
  if (status === 403) return new WriteError(why.some((r) => /forbiddenForNonOrganizer|eventTypeRestriction/.test(r)) ? 'read_only' : 'no_permission', err.message);
  if (status === 404 || status === 410) return new WriteError('not_found', err.message);
  if (status === 409 || status === 412) return new WriteError('conflict', err.message);
  if (status >= 400 && status < 500) return new WriteError('invalid', err.message);
  return new WriteError('offline', err.message);
}

const zone = () => getConfig().datetime.timezone;
const family = () => getConfig().family?.members ?? [];
const version = (one, all = '') => `${hash(one || 'x', 12)}.${all ? hash(all, 12) : ''}`;

const adapters = {
  google: {
    async open(s, w) {
      const item = await google.getEvent(s.googleAccount, s.googleCalendarId, w.uid);
      const master = item.recurringEventId ? await google.getEvent(s.googleAccount, s.googleCalendarId, item.recurringEventId) : null;
      const raw = googleToRaw(item);
      if (!raw) throw new WriteError('not_found');
      if (!googleEditable(item)) throw new WriteError('read_only');
      const tz = zone();
      const draft = (it) => {
        const d = rawToDraft(googleToRaw(it), tz, googleMember(it));
        return it.recurrence ? { ...d, repeat: rruleToRepeat(googleRrule(it), d, (x) => localDate(x, tz)) } : d;
      };
      return { item, master, one: draft(item), all: master ? draft(master) : null, v: version(item.etag, master?.etag) };
    },
    async create(s, draft) {
      const id = googleId(crypto.randomBytes(16).toString('hex'));
      await google.insertEvent(s.googleAccount, s.googleCalendarId, { id, ...googleBody(draft, { changed: [], tz: zone() }) });
      return { uid: id, series: '' };
    },
    update(s, { item, master }, { scope, draft, changed }) {
      const it = scope === 'all' && master ? master : item;
      return google.patchEvent(s.googleAccount, s.googleCalendarId, it, googleBody(draft, { changed, tz: zone(), before: it, series: scope === 'all' || !master }));
    },
    remove: (s, { item, master }, scope) => google.deleteEvent(s.googleAccount, s.googleCalendarId, scope === 'all' && master ? master : item),
  },

  microsoft: {
    async open(s, w) {
      const item = await microsoft.getEvent(s.microsoftAccount, s.microsoftCalendarId, w.uid);
      const master = item.seriesMasterId ? await microsoft.getEvent(s.microsoftAccount, s.microsoftCalendarId, item.seriesMasterId) : null;
      if (item.isCancelled === true) throw new WriteError('not_found');
      if (!graphEditable(item)) throw new WriteError('read_only');
      const ids = new Map(family().map((m) => [m.name, m.id]));
      const draft = (it) => {
        const d = rawToDraft(graphToRaw({ ...it, type: '' }), zone(), (it.categories ?? []).map((c) => ids.get(c)).find(Boolean) ?? null);
        return { ...d, repeat: graphRepeat(it.recurrence, d) };
      };
      return { item, master, one: draft(item), all: master ? draft(master) : null, v: version(graphEtag(item) || item.changeKey, master ? graphEtag(master) || master.changeKey : '') };
    },
    async create(s, draft) {
      const it = await microsoft.insertEvent(s.microsoftAccount, s.microsoftCalendarId, this.body(draft, { changed: [] }), crypto.randomUUID());
      return { uid: String(it.id || ''), series: '' };
    },
    body(draft, o) {
      const members = family();
      return graphBody(draft, { ...o, tz: zone(), member: members.find((m) => m.id === draft.memberId)?.name ?? '', names: members.map((m) => m.name) });
    },
    update(s, { item, master }, { scope, draft, changed }) {
      const it = scope === 'all' && master ? master : item;
      return microsoft.patchEvent(s.microsoftAccount, s.microsoftCalendarId, it, this.body(draft, { changed, before: it, series: scope === 'all' || !master }));
    },
    remove: (s, { item, master }, scope) => microsoft.deleteEvent(s.microsoftAccount, s.microsoftCalendarId, scope === 'all' && master ? master : item),
  },

  caldav: {
    async open(s, w, start) {
      const obj = await getObject(s, w.href);
      const tz = zone();
      const at = (x) => Date.parse(x.length === 10 ? `${x}T12:00:00Z` : x);
      const times = [w.occ, start].filter(Boolean).map(at);
      const around = [new Date(Math.min(...times) - 2 * DAY), new Date(Math.max(...times) + 2 * DAY)];
      const events = (await parseIcsText(obj.text)).filter((e) => String(e.uid) === w.uid);
      const day = expandEvents(events, ...around, { occ: true }).find((r) => !w.recurring || r.occ === w.occ);
      if (!day) throw new WriteError('not_found');
      const occ = w.occ.length === 10 ? { day: w.occ } : { at: new Date(w.occ) };
      const info = objectInfo(obj.text, tz, w.recurring ? occ : null);
      if (info?.invited) throw new WriteError('read_only');
      let all = null;
      if (w.recurring) {
        const ev = events[0];
        const from = new Date(ev.start.getTime() - 2 * DAY);
        const [first] = expandEvents([{ ...ev, rrule: undefined, recurrences: undefined, exdate: undefined }], from, new Date(from.getTime() + 4 * DAY));
        const d = rawToDraft(first, tz, objectInfo(obj.text, tz)?.memberId ?? null);
        all = { ...d, repeat: rruleToRepeat(info.rrule, d, (x) => localDate(x, tz)) };
      }
      // one object, one version: a change of any of its days counts for all of them
      const v = obj.etag || obj.text;
      return { obj, w, occ, one: rawToDraft(day, tz, info?.memberId ?? null), all, v: version(v, all ? v : '') };
    },
    async create(s, draft) {
      const uid = `${crypto.randomUUID()}@marco`;
      const href = newHref(s, uid);
      await putObject(s, href, newObject(draft, { uid, tz: zone(), now: new Date() }));
      const first = fromFirstDay(draft);
      return { uid, href, recurring: draft.repeat.freq !== 'none', occ: draft.allDay ? first.date : draftInstants(first, zone()).start.toISOString() };
    },
    update(s, { obj, w, occ }, { scope, draft, changed }) {
      const o = { draft, changed, tz: zone(), now: new Date() };
      return putObject(s, obj.href, scope === 'one' && w.recurring ? editOne(obj.text, { ...o, occ }) : editAll(obj.text, o), { etag: obj.etag });
    },
    remove: (s, { obj, w, occ }, scope) => (scope === 'one' && w.recurring
      ? putObject(s, obj.href, dropOne(obj.text, { occ, tz: zone(), now: new Date() }), { etag: obj.etag })
      : deleteObject(s, obj.href, obj.etag)),
  },
};

export const adapterOf = (source) => adapters[source.type] ?? null;

/** The account behind a source lets Marco write (not asked for, or refused: false). */
export function mayWrite(source) {
  if (source.type === 'google') return google.googleConfigured() && google.accountWritesCalendars(source.googleAccount);
  if (source.type === 'microsoft') return microsoft.microsoftConfigured() && microsoft.accountWritesCalendars(source.microsoftAccount);
  return source.type === 'caldav';
}
