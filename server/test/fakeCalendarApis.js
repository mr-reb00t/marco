// Google Calendar and Microsoft Graph for the tests of writing events: enough of both to list a week of events with the
// series opened out, and to create, change and delete with versions (ETag, If-Match) and permissions. `handle(url, init)`
// answers a fetch, or null when it is for somebody else.
import { zonedTime } from '../core/localEvents.js';
import { addDays, isoWithOffset } from '../core/lib/tz.js';

const TZ = 'Europe/Madrid';
const json = (body, status = 200) => Response.json(body, { status });
const DAY = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 0 };
const weekday = (d) => new Date(`${d}T12:00:00Z`).getUTCDay();

export function fakeGoogle() {
  const g = { events: new Map(), exceptions: new Map(), log: [], role: 'owner', scope: 'https://www.googleapis.com/auth/calendar.readonly', status: 0, reason: '', onWrite: null, tokenError: '', tick: 1 };
  const etag = () => `"${++g.tick}"`;
  g.add = (e) => { g.events.set(e.id, { status: 'confirmed', etag: etag(), organizer: { self: true }, ...e }); };
  g.touch = (id, patch) => { Object.assign(g.events.get(id), patch, { etag: etag() }); };
  /** A weekly series as its days, six weeks of them, each an event of its own as Google lists them. */
  const instances = (m) => {
    const rule = m.recurrence?.find((r) => r.startsWith('RRULE:'));
    if (!rule) return [m];
    const by = /BYDAY=([A-Z,]+)/.exec(rule)?.[1].split(',').map((d) => DAY[d]) ?? [weekday((m.start.date ?? m.start.dateTime).slice(0, 10))];
    const out = [];
    const first = (m.start.date ?? m.start.dateTime).slice(0, 10);
    for (let i = 0; i < 42; i++) {
      const d = addDays(first, i);
      if (!by.includes(weekday(d))) continue;
      const id = `${m.id}_${d.replace(/-/g, '')}`;
      const x = g.exceptions.get(id);
      if (x?.status === 'cancelled') continue;
      const at = (t) => (t.date ? { date: addDays(t.date, i) } : { dateTime: isoWithOffset(zonedTime(d, t.dateTime.slice(11, 16), TZ), TZ), timeZone: TZ });
      const { recurrence, ...rest } = m;
      out.push({ ...rest, id, recurringEventId: m.id, start: at(m.start), end: at(m.end), etag: m.etag, ...(x ?? {}) });
    }
    return out;
  };
  const find = (id) => g.events.get(id) ?? [...g.events.values()].flatMap(instances).find((e) => e.id === id);
  g.handle = (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === 'oauth2.googleapis.com') return g.tokenError ? json({ error: g.tokenError }, 400) : json({ access_token: 'AT', expires_in: 3600 });
    const m = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(u.pathname);
    if (u.hostname !== 'www.googleapis.com' || !m) return null;
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    const id = m[2] ? decodeURIComponent(m[2]) : '';
    g.log.push({ method, id, body, ifMatch: init.headers?.['if-match'], search: u.searchParams });
    if (g.status && method !== 'GET') return json({ error: { message: 'x', errors: [{ reason: g.reason }] } }, g.status);
    if (method === 'GET' && !id) return json({ accessRole: g.role, items: [...g.events.values()].flatMap(instances) });
    if (method === 'GET') { const e = find(id); return e ? json(e) : json({ error: { message: 'Not Found' } }, 404); }
    if (!g.scope.includes('calendar.events')) return json({ error: { message: 'scope', details: [{ reason: 'ACCESS_TOKEN_SCOPE_INSUFFICIENT' }] } }, 403);
    g.onWrite?.(id);
    if (method === 'POST') { g.add(body); return json(g.events.get(body.id)); }
    const cur = find(id);
    if (!cur) return json({ error: { message: 'gone' } }, 410);
    if (init.headers['if-match'] && init.headers['if-match'] !== cur.etag) return json({ error: { message: 'Precondition Failed' } }, 412);
    if (method === 'DELETE') {
      if (g.events.has(id)) g.events.delete(id);
      else g.exceptions.set(id, { status: 'cancelled' });
      return new Response(null, { status: 204 });
    }
    // PATCH: null takes a field away
    const merged = { ...cur, ...body, etag: etag() };
    for (const k of ['start', 'end']) if (body[k]) merged[k] = Object.fromEntries(Object.entries({ ...cur[k], ...body[k] }).filter(([, v]) => v !== null));
    if (body.recurrence === null) delete merged.recurrence;
    if (g.events.has(id)) g.events.set(id, merged);
    else g.exceptions.set(id, merged);
    return json(merged);
  };
  return g;
}

export function fakeGraph() {
  const g = { events: new Map(), log: [], canEdit: true, status: 0, onWrite: null, tick: 1, tokenError: '' };
  const tag = () => `W/"${++g.tick}"`;
  const iso = (d) => d.toISOString().slice(0, 19);
  g.add = (e) => { const id = e.id ?? `ms${++g.tick}`; g.events.set(id, { type: 'singleInstance', isOrganizer: true, categories: [], ...e, id, '@odata.etag': tag() }); return g.events.get(id); };
  g.touch = (id, patch) => { Object.assign(g.events.get(id), patch, { '@odata.etag': tag() }); };
  // what Graph hands back is in UTC (the Prefer header), an all-day event at its own midnight
  const utc = (t, allDay) => (allDay || t.timeZone === 'UTC' ? { dateTime: `${t.dateTime.slice(0, 19)}.0000000`, timeZone: 'UTC' } : { dateTime: `${iso(zonedTime(t.dateTime.slice(0, 10), t.dateTime.slice(11, 16), TZ))}.0000000`, timeZone: 'UTC' });
  const out = (e) => ({ ...e, start: utc(e.start, e.isAllDay), end: utc(e.end, e.isAllDay), bodyPreview: e.body?.content ?? '' });
  const NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  const instances = (m) => {
    if (!m.recurrence) return [out(m)];
    const list = [];
    for (let i = 0; i < 42; i++) {
      const d = addDays(m.recurrence.range.startDate, i);
      if (!m.recurrence.pattern.daysOfWeek.includes(NAMES[weekday(d)])) continue;
      const id = `${m.id}.${d}`;
      const x = g.events.get(id);
      if (x === 'gone') continue;
      const { recurrence, ...rest } = m;
      list.push(out(x ?? { ...rest, id, type: 'occurrence', seriesMasterId: m.id, start: { dateTime: `${d}${m.start.dateTime.slice(10)}`, timeZone: m.start.timeZone }, end: { dateTime: `${d}${m.end.dateTime.slice(10)}`, timeZone: m.end.timeZone } }));
    }
    return list;
  };
  const masters = () => [...g.events.values()].filter((e) => e !== 'gone' && !e.seriesMasterId);
  const find = (id) => { const e = g.events.get(id); return e && e !== 'gone' ? out(e) : masters().flatMap(instances).find((x) => x.id === id); };
  g.handle = (url, init = {}) => {
    const u = new URL(url);
    if (u.hostname === 'login.microsoftonline.com') return g.tokenError ? json({ error: g.tokenError }, 400) : json({ access_token: 'AT', refresh_token: 'RT2', expires_in: 3600, scope: 'Calendars.ReadWrite' });
    const m = /^\/v1\.0\/me\/calendars\/([^/]+)(?:\/(calendarView|events)(?:\/([^/]+))?)?$/.exec(u.pathname);
    if (u.hostname !== 'graph.microsoft.com' || !m) return null;
    const method = init.method || 'GET';
    const body = init.body ? JSON.parse(init.body) : null;
    const id = m[3] ? decodeURIComponent(m[3]) : '';
    g.log.push({ method, what: m[2] ?? 'calendar', id, body, ifMatch: init.headers?.['If-Match'], search: u.searchParams });
    if (!m[2]) return json({ id: 'cal-1', canEdit: g.canEdit });
    if (m[2] === 'calendarView') return json({ value: masters().flatMap(instances) });
    if (g.status && method !== 'GET') return json({ error: { code: 'x' } }, g.status);
    if (method === 'GET') { const e = find(id); return e ? json(e) : json({ error: { code: 'ErrorItemNotFound' } }, 404); }
    g.onWrite?.(id);
    if (method === 'POST') return json(out(g.add({ ...body, ...(body.recurrence ? { type: 'seriesMaster' } : {}) })), 201);
    const cur = find(id);
    if (!cur) return json({ error: { code: 'ErrorItemNotFound' } }, 404);
    if (init.headers['If-Match'] && init.headers['If-Match'] !== cur['@odata.etag']) return json({ error: { code: 'ErrorIrresolvableConflict' } }, 412);
    if (method === 'DELETE') {
      if (g.events.has(id) && !cur.seriesMasterId) g.events.delete(id);
      else g.events.set(id, 'gone');
      return new Response(null, { status: 204 });
    }
    const stored = g.events.get(id) ?? cur;
    g.events.set(id, { ...stored, ...body, ...(stored.seriesMasterId ? { type: 'exception' } : {}), '@odata.etag': tag() });
    return json(out(g.events.get(id)));
  };
  return g;
}
