// Adding, changing and deleting events (B1): drafts, Marco's own calendar, Google and Microsoft behind fakes
// (fakeCalendarApis.js), the permission asked for only when a calendar's switch is turned on, and the routes of a touch
// screen. CalDAV is in caldav.test.js.
import { describe, test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { changedFields, hourLater, mergeDraft, sanitizeDraft } from '../core/eventDraft.js';
import { repeatToRrule, rruleToRepeat } from '../core/icsWrite.js';
import { graphBody, graphRepeat, refreshScopes, windowsZone } from '../core/microsoftGraph.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, googleCallbackHandler, googleConnectHandler, startSession } from '../auth.js';
import { memberEvent } from '../familyAccess.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplayAccess, displayKeyFor, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy, applyPrivacy } from '../privacy.js';
import { getEvents, refreshSource } from '../calendars.js';
import { _resetPending } from '../calendarPending.js';
import { createEvent, deleteEvent, findEvent, readEvent, settled, updateEvent, writableSources, writeState } from '../calendarWrite.js';
import { listActivity } from '../activity.js';
import { fakeGoogle, fakeGraph } from './fakeCalendarApis.js';

const TZ = 'Europe/Madrid';
const day = (i) => new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10);
const plus = (d, k) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
const tuesday = () => { for (let i = 3; ; i++) if (new Date(`${day(i)}T12:00:00Z`).getUTCDay() === 2) return day(i); };

test('drafts: what is refused, the words for a rule, and a change that keeps the length', () => {
  const ok = { title: ' Dentista \n', date: '2026-10-21', allDay: false, startTime: '17:30' };
  const d = sanitizeDraft(ok).value;
  assert.deepEqual([d.title, d.endTime, d.endDate, d.repeat.freq, d.memberId], ['Dentista', '18:30', '2026-10-21', 'none', null]);
  for (const [patch, error] of [
    [{ title: ' ' }, 'title_required'], [{ title: 'x'.repeat(121) }, 'title_too_long'], [{ date: '2026-02-30' }, 'bad_date'], [{ endDate: '2026-10-20' }, 'bad_date'],
    [{ startTime: '25:00' }, 'bad_time'], [{ endTime: '17:00' }, 'bad_time'], [{ repeat: 'hourly' }, 'bad_repeat'], [{ repeat: { freq: 'weekly', until: '2026-10-01' } }, 'bad_repeat'],
  ]) assert.equal(sanitizeDraft({ ...ok, ...patch }).error, error, JSON.stringify(patch));
  assert.equal(sanitizeDraft(ok, { today: '2020-01-01' }).error, 'bad_date');
  assert.equal(sanitizeDraft({ ...ok, startTime: '22:00', endTime: '01:00', endDate: '2026-10-22' }).value.endTime, '01:00');
  assert.deepEqual(sanitizeDraft({ ...ok, repeat: 'daily' }).value.repeat.weekdays, [0, 1, 2, 3, 4, 5, 6]);
  assert.equal(sanitizeDraft({ ...ok, memberId: 'gone' }, { members: ['m_a'] }).value.memberId, null);
  assert.equal(hourLater('23:59'), '');
  const later = mergeDraft(d, { startTime: '19:00' });
  assert.equal(later.endTime, '20:00');
  assert.deepEqual(changedFields(d, later), ['when']);
  // weekly on the day it starts: moving that day moves the rule
  const weekly = sanitizeDraft({ ...ok, repeat: 'weekly' }).value;
  assert.deepEqual(changedFields(weekly, { ...weekly, repeat: { ...weekly.repeat, weekdays: [3] } }), []);
  assert.deepEqual(changedFields(weekly, mergeDraft(weekly, { date: '2026-10-22' })), ['when', 'repeat']);
});

test('repeat rules there and back, for iCalendar, Google and Graph; what Marco cannot say stays custom', () => {
  const base = { title: 'x', allDay: false, date: '2026-10-21', endDate: '2026-10-21', startTime: '17:00', endTime: '18:00', location: '', notes: '', memberId: null };
  const dateOf = (x) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(x);
  for (const repeat of [
    { freq: 'weekly', interval: 1, until: null, weekdays: [] }, { freq: 'weekly', interval: 2, until: '2026-12-31', weekdays: [3, 5] }, { freq: 'weekly', interval: 1, until: null, weekdays: [0, 1, 2, 3, 4, 5, 6] },
    { freq: 'monthly', interval: 3, until: '2027-10-21', weekdays: [] }, { freq: 'yearly', interval: 1, until: null, weekdays: [] },
  ]) {
    const d = { ...base, repeat };
    assert.deepEqual(rruleToRepeat(repeatToRrule(d, TZ), d, dateOf), repeat, repeatToRrule(d, TZ));
    assert.deepEqual(graphRepeat(graphBody(d, { changed: [], tz: TZ }).recurrence, d), repeat);
    const all = { ...d, allDay: true, startTime: '', endTime: '' };
    assert.deepEqual(rruleToRepeat(repeatToRrule(all, TZ), all, dateOf), repeat);
  }
  for (const r of ['FREQ=MONTHLY;BYDAY=2TU', 'FREQ=WEEKLY;COUNT=5', 'FREQ=DAILY;INTERVAL=2', 'FREQ=MONTHLY;BYMONTHDAY=3', 'FREQ=HOURLY', '']) assert.equal(rruleToRepeat(r, base, dateOf).freq, 'custom', r);
  assert.equal(windowsZone('Europe/Madrid'), 'Romance Standard Time');
  assert.equal(windowsZone('Europe/Lisbon'), 'GMT Standard Time');
  // a refresh never asks Microsoft for more than the account gave
  assert.ok(!refreshScopes('Calendars.Read Calendars.Read.Shared').includes('ReadWrite'));
  assert.ok(refreshScopes('Calendars.Read Calendars.ReadWrite Calendars.ReadWrite.Shared').endsWith('Calendars.ReadWrite Calendars.ReadWrite.Shared'));
});

test('config: writing only on calendars that can be written, touchEdit only with touch, a person who is gone is dropped', () => {
  const c = defaultConfig();
  const src = (o) => ({ id: `c_${o.id}`, name: 'x', color: '#4ea8de', kind: 'generic', googleAccount: 'a@b.c', googleCalendarId: 'x', url: 'https://x.example/a.ics', write: true, ...o, type: o.type });
  c.calendar.sources = [src({ id: 'g', type: 'google' }), src({ id: 'i', type: 'ics' }), src({ id: 'h', type: 'google', kind: 'holidays' })];
  c.screens[0].screen.touchEdit = true;
  c.localEvents.items = [{ id: 'l_1', title: 'x', date: '2026-10-21', memberId: 'm_no' }];
  const v = validateConfig(c).value;
  assert.deepEqual(v.calendar.sources.map((s) => s.write), [true, undefined, undefined]);
  assert.equal('touchEdit' in v.screens[0].screen, false);
  assert.equal('memberId' in v.localEvents.items[0], false);
  c.screens[0].screen.touch = true;
  assert.equal(validateConfig(c).value.screens[0].screen.touchEdit, true);
});

describe('writing events', () => {
  let dir;
  let realFetch;
  let google;
  let graph;
  let n = 0;
  const env = { GOOGLE_CLIENT_ID: 'gid', GOOGLE_CLIENT_SECRET: 'gsec', MICROSOFT_CLIENT_ID: 'mid', MICROSOFT_CLIENT_SECRET: 'msec', TZ };
  let prev;
  before(() => { prev = Object.fromEntries(Object.keys(env).map((k) => [k, process.env[k]])); Object.assign(process.env, env); });
  after(() => { for (const [k, v] of Object.entries(prev)) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  let run = 0;
  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-write-'));
    const c = defaultConfig();
    c.datetime.timezone = TZ;
    c.calendar.sources = [];
    c.family.enabled = true;
    c.family.members = [{ id: 'm_lu', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null }, { id: 'm_an', name: 'Ana', color: '#4ea8de', avatar: '', kid: false, calendarId: null }];
    // (a revision of its own: the events of a day are kept by it, and two tests may use the same day)
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify({ ...validateConfig(c).value, revision: (run += 1000) }));
    store.initStore(dir);
    _resetPending();
    google = fakeGoogle();
    graph = fakeGraph();
    realFetch = globalThis.fetch;
    globalThis.fetch = async (url, init) => {
      if (/^http:\/\/127\.0\.0\.1/.test(String(url))) return realFetch(url, init);
      const r = google.handle(String(url), init) ?? graph.handle(String(url), init);
      if (!r) throw new Error(`unexpected fetch ${url}`);
      return r;
    };
  });
  afterEach(async () => {
    await settled();
    globalThis.fetch = realFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  });

  /** A calendar of an account that lets Marco write (or not yet, `scope` false). */
  async function add(type, { scope = true, write = true } = {}) {
    const id = `c_w${++n}`;
    if (scope && type === 'google') google.scope += ' https://www.googleapis.com/auth/calendar.events';
    store.updateSecrets((s) => {
      if (type === 'google') s.google.accounts['ana@gmail.com'] = { access_token: 'AT', refresh_token: 'RT', expiry: Date.now() + 3600_000, scope: google.scope };
      else s.microsoft.accounts['ana@outlook.com'] = { access_token: 'AT', refresh_token: 'RT', expiry: Date.now() + 3600_000, scope: `Calendars.Read Calendars.Read.Shared${scope ? ' Calendars.ReadWrite Calendars.ReadWrite.Shared' : ''}` };
    });
    const who = type === 'google' ? { googleAccount: 'ana@gmail.com', googleCalendarId: 'fam@group' } : { microsoftAccount: 'ana@outlook.com', microsoftCalendarId: 'cal-1' };
    const r = store.updateConfig((c) => { c.calendar.sources.push({ id, type, name: 'Familia', color: '#4ea8de', kind: 'generic', ...who, ...(write ? { write: true } : {}) }); });
    assert.deepEqual(r.errors, []);
    const src = store.getConfig().calendar.sources.find((s) => s.id === id);
    await refreshSource(src, { force: true });
    return src;
  }
  const shown = async (from, to = from) => (await getEvents({ from, to })).events.map((e) => `${e.start.slice(0, 16)} ${e.title}`);
  const refOf = async (date) => { const [e] = (await getEvents({ from: date, to: date })).events; return findEvent({ id: e.id, start: e.start }); };
  const draft = (o = {}) => ({ title: 'Dentista', allDay: false, date: day(4), startTime: '17:00', endTime: '18:00', ...o });

  test('Marco\'s own calendar: create, one day, all, delete, and a change from somewhere else', async () => {
    const t = tuesday();
    const made = await createEvent('local', draft({ title: 'Piano', date: t, repeat: 'weekly', memberId: 'm_lu' }), { by: 'display:cocina' });
    assert.equal(made.ok, true);
    store.updateConfig((c) => { Object.assign(c.localEvents.items[0], { emoji: '🎹', color: '#123456' }); });
    const ref = await refOf(plus(t, 7));
    const now = await readEvent(ref);
    assert.equal(now.one.date, plus(t, 7));
    assert.equal(now.all.date, t);
    await updateEvent({ ...ref, scope: 'one', v: now.v }, { ...now.one, startTime: '19:00', endTime: '20:00' }, { by: 'x' });
    assert.deepEqual(await shown(t, plus(t, 14)), [`${t}T17:00 Piano`, `${plus(t, 7)}T19:00 Piano`, `${plus(t, 14)}T17:00 Piano`]);
    const items = store.getConfig().localEvents.items;
    assert.deepEqual(items.map((i) => [i.emoji, i.color, i.memberId, i.repeat.freq]), [['🎹', '#123456', 'm_lu', 'weekly'], ['🎹', '#123456', 'm_lu', 'none']]);
    // seen before that change: refused
    assert.equal((await updateEvent({ ...ref, w: { ...ref.w, occ: t }, scope: 'all', v: now.v }, { title: 'Tarde' }, { by: 'x' })).code, 'conflict');
    const all = await refOf(t);
    await updateEvent({ ...all, scope: 'all' }, { title: 'Guitarra', memberId: null }, { by: 'x' });
    assert.deepEqual(await shown(t, plus(t, 14)), [`${t}T17:00 Guitarra`, `${plus(t, 7)}T19:00 Piano`, `${plus(t, 14)}T17:00 Guitarra`]);
    await deleteEvent({ ...await refOf(plus(t, 14)), scope: 'one' }, { by: 'x' });
    assert.deepEqual(await shown(plus(t, 14), plus(t, 21)), [`${plus(t, 21)}T17:00 Guitarra`]);
    await deleteEvent({ ...await refOf(t), scope: 'all' }, { by: 'x' });
    assert.deepEqual(await shown(t, plus(t, 28)), [`${plus(t, 7)}T19:00 Piano`]);
    const acts = listActivity({ type: 'calendar' }).items.map((a) => `${a.data.action}${a.data.scope ? ` ${a.data.scope}` : ''}`);
    assert.deepEqual(acts.reverse(), ['created', 'updated one', 'failed', 'updated all', 'deleted one', 'deleted all']);
    store.updateConfig((c) => { c.localEvents.enabled = false; });
    assert.equal((await createEvent('local', draft(), { by: 'x' })).code, 'calendar_off');
    assert.deepEqual(writableSources(), []);
  });

  for (const type of ['google', 'microsoft']) {
    const api = () => (type === 'google' ? google : graph);
    const lastWrite = () => api().log.filter((l) => l.method !== 'GET').at(-1);

    test(`${type}: create shows at once and once; whose it is comes back; the zone and the rule are the household's`, async () => {
      const src = await add(type);
      const t = tuesday();
      let seen = null;
      api().onWrite = () => { seen ??= shown(t, plus(t, 7)); };
      const out = await createEvent(src.id, draft({ title: 'Natación', date: t, repeat: 'weekly', memberId: 'm_lu' }), { by: 'x' });
      assert.equal(out.ok, true, out.code);
      const both = [`${t}T17:00 Natación`, `${plus(t, 7)}T17:00 Natación`];
      assert.deepEqual(await seen, both);
      await settled();
      assert.deepEqual(await shown(t, plus(t, 7)), both);
      const [e] = (await getEvents({ from: t, to: t })).events;
      assert.equal(e.who.name, 'Lucía');
      const { body } = lastWrite();
      if (type === 'google') {
        assert.deepEqual(body.start, { dateTime: `${t}T17:00:00`, timeZone: TZ });
        assert.deepEqual(body.recurrence, ['RRULE:FREQ=WEEKLY;BYDAY=TU']);
        assert.match(body.id, /^[a-v0-9]{5,}$/);
      } else {
        assert.equal(body.start.timeZone, 'Romance Standard Time');
        assert.equal(body.recurrence.pattern.type, 'weekly');
        assert.deepEqual(body.categories, ['Lucía']);
      }
    });

    test(`${type}: one day, all of them, and delete; only what changed is sent, with the version`, async () => {
      const src = await add(type);
      const t = tuesday();
      await createEvent(src.id, draft({ title: 'Natación', date: t, repeat: 'weekly' }), { by: 'x' });
      await settled();
      const ref = await refOf(plus(t, 7));
      const now = await readEvent(ref);
      assert.deepEqual([now.one.date, now.one.startTime, now.one.repeat.freq], [plus(t, 7), '17:00', 'none']);
      assert.deepEqual([now.all.date, now.all.repeat.freq], [t, 'weekly']);
      assert.equal((await updateEvent({ ...ref, scope: 'one', v: now.v }, { ...now.one, startTime: '19:00', endTime: '20:00' }, { by: 'x' })).ok, true);
      assert.ok(lastWrite().ifMatch);
      assert.equal(Object.keys(lastWrite().body).some((k) => ['summary', 'subject', 'recurrence', 'categories'].includes(k)), false);
      await settled();
      assert.deepEqual(await shown(t, plus(t, 14)), [`${t}T17:00 Natación`, `${plus(t, 7)}T19:00 Natación`, `${plus(t, 14)}T17:00 Natación`]);
      const all = await refOf(plus(t, 14));
      assert.equal((await updateEvent({ ...all, scope: 'all' }, { title: 'Piscina' }, { by: 'x' })).ok, true);
      assert.deepEqual(Object.keys(lastWrite().body), [type === 'google' ? 'summary' : 'subject']);
      await settled();
      assert.ok((await shown(plus(t, 14))).includes(`${plus(t, 14)}T17:00 Piscina`));
      assert.equal((await deleteEvent({ ...await refOf(plus(t, 14)), scope: 'one' }, { by: 'x' })).ok, true);
      await settled();
      assert.deepEqual(await shown(plus(t, 14)), []);
      assert.equal((await deleteEvent({ ...await refOf(t), scope: 'all' }, { by: 'x' })).ok, true);
      await settled();
      assert.deepEqual(await shown(t, plus(t, 28)), []);
    });

    test(`${type}: a change made on a phone meanwhile is never written over`, async () => {
      const src = await add(type);
      await createEvent(src.id, draft(), { by: 'x' });
      await settled();
      const ref = await refOf(day(4));
      const now = await readEvent(ref);
      const id = [...api().events.keys()][0];
      const name = type === 'google' ? 'summary' : 'subject';
      api().touch(id, { [name]: 'Del móvil' });
      assert.equal((await updateEvent({ ...ref, scope: 'one', v: now.v }, { title: 'Mía' }, { by: 'x' })).code, 'conflict');
      const fresh = await readEvent(ref);
      api().onWrite = () => { api().onWrite = null; api().touch(id, { [name]: 'Otra vez' }); };
      assert.equal((await updateEvent({ ...ref, scope: 'one', v: fresh.v }, { title: 'Mía' }, { by: 'x' })).code, 'conflict');
      assert.equal(api().events.get(id)[name], 'Otra vez');
      assert.ok(!(await shown(day(4))).join().includes('Mía'));
      assert.equal((await deleteEvent({ ...ref, scope: 'one', v: now.v }, { by: 'x' })).code, 'conflict');
      assert.equal(api().events.size, 1);
    });

    test(`${type}: no permission yet, taken away, no answer, and an event of somebody else`, async () => {
      const src = await add(type, { scope: false });
      assert.equal(writeState(src), 'needs_permission');
      assert.equal((await createEvent(src.id, draft(), { by: 'x' })).code, 'not_allowed');
      assert.equal(api().log.some((l) => l.method !== 'GET'), false);
      const ok = await add(type);
      assert.equal(writeState(ok), 'ok');
      api().status = 503;
      assert.equal((await createEvent(ok.id, draft(), { by: 'x' })).code, 'offline');
      assert.deepEqual(await shown(day(4)), []);
      api().status = 0;
      // access removed at Google or Microsoft: the token no longer renews
      api().tokenError = 'invalid_grant';
      store.updateSecrets((s) => { for (const a of [...Object.values(s.google.accounts), ...Object.values(s.microsoft.accounts)]) a.expiry = 0; });
      assert.equal((await createEvent(ok.id, draft(), { by: 'x' })).code, 'reconnect');
      assert.equal(listActivity({ type: 'calendar' }).items[0].data.error, 'reconnect');
    });
  }

  test('an invitation, a locked event, a birthday and a read-only calendar offer nothing; a change in one of them is refused', async () => {
    const at = { start: { dateTime: `${day(4)}T10:00:00+01:00` }, end: { dateTime: `${day(4)}T11:00:00+01:00` } };
    google.add({ id: 'mine', summary: 'Mía', ...at });
    google.add({ id: 'inv', summary: 'Invitación', organizer: { email: 'otro@x.com' }, ...at });
    google.add({ id: 'open', summary: 'Editable', organizer: { email: 'otro@x.com' }, guestsCanModify: true, attendees: [{ email: 'a' }], ...at });
    google.add({ id: 'lock', summary: 'Fija', locked: true, ...at });
    const src = await add('google');
    const can = async () => { const out = []; for (const e of (await getEvents({ from: day(4), to: day(4) })).events) if (await findEvent({ id: e.id, start: e.start })) out.push(e.title); return out.sort(); };
    assert.deepEqual(await can(), ['Editable', 'Mía']);
    const ref = { sourceId: src.id, w: { uid: 'inv', series: '' }, start: at.start.dateTime };
    assert.equal((await updateEvent(ref, { title: 'x' }, { by: 'x' })).code, 'read_only');
    // guests outside Google hear about it, Google's own see it anyway
    assert.equal((await updateEvent({ sourceId: src.id, w: { uid: 'open', series: '' }, start: at.start.dateTime }, { title: 'Nueva hora' }, { by: 'x' })).ok, true);
    assert.equal(google.log.filter((l) => l.method === 'PATCH').at(-1).search.get('sendUpdates'), 'externalOnly');
    await settled();
    google.role = 'reader';
    await refreshSource(src, { force: true });
    assert.equal(writeState(src), 'read_only');
    assert.deepEqual(await can(), []);
  });

  test('Google is asked for more only from the switch; leaving the box unticked keeps the account reading', async () => {
    const src = await add('google', { scope: false });
    assert.equal(await writeState(src), 'needs_permission');
    store.updateSecrets((s) => { Object.assign(s, { passwordHash: 'scrypt$aaaa$bbbb', passwordIsDefault: false, sessionEpoch: 'epoch-1' }); });
    const admin = { session: {} };
    startSession(admin, { method: 'password', email: 'admin', name: 'Admin' });
    const req = (query) => ({ query, session: admin.session, ip: '192.168.1.10', protocol: 'http', get: () => 'localhost:3000', headers: {}, socket: {} });
    const redirectOf = async (handler, r) => { let to = ''; await handler(r, { redirect: (u) => { to = u; } }); return to; };
    const asks = async (query) => new URL(await redirectOf(googleConnectHandler, req(query)));
    const read = 'https://www.googleapis.com/auth/calendar.readonly', write = 'https://www.googleapis.com/auth/calendar.events';
    assert.ok(!(await asks({})).searchParams.get('scope').includes(write));
    const finish = async (scope) => {
      const to = await asks({ write: '1', account: 'ana@gmail.com' });
      assert.ok(to.searchParams.get('scope').split(' ').includes(write));
      assert.equal(to.searchParams.get('login_hint'), 'ana@gmail.com');
      const through = globalThis.fetch;
      globalThis.fetch = async (url, init) => {
        if (String(url).startsWith('https://oauth2.googleapis.com/token')) return Response.json({ access_token: 'AT2', expires_in: 3600, scope });
        if (String(url).includes('userinfo')) return Response.json({ email: 'ana@gmail.com', email_verified: true, name: 'Ana' });
        return through(url, init);
      };
      try { return await redirectOf(googleCallbackHandler, req({ state: to.searchParams.get('state'), code: 'c' })); } finally { globalThis.fetch = through; }
    };
    assert.equal(await finish(`openid ${read}`), '/admin/?error=google_write_denied#/calendars/cal-sources');
    assert.equal(store.getSecrets().google.accounts['ana@gmail.com'].refresh_token, 'RT');
    assert.equal(await finish(`openid ${read} ${write}`), '/admin/?connected=ana%40gmail.com#/calendars/cal-sources');
    assert.equal(await writeState(src), 'ok');
  });

  test('a phone of the family adds to a calendar Marco can write, for a person and repeating, and to no other', async () => {
    const src = await add('google');
    const off = await add('google', { write: false });
    const person = { id: 'fp_write', name: 'Ana', memberId: 'm_an', perms: { events: true } };
    const body = { title: 'Piscina', date: day(5), allDay: false, startTime: '17:00', endTime: '18:00', memberId: 'm_lu', repeat: { freq: 'weekly', interval: 2, until: null, weekdays: [] } };
    const out = await memberEvent({ person }, { ...body, calendar: src.id });
    assert.equal(out.ok, true, JSON.stringify(out));
    const sent = google.log.findLast((l) => l.method === 'POST').body;
    assert.equal(sent.summary, 'Piscina');
    assert.match(sent.recurrence[0], /FREQ=WEEKLY;INTERVAL=2/);
    assert.equal(sent.extendedProperties.private.marcoMember, 'm_lu');
    const [entry] = listActivity({ type: 'family.event' }).items;
    assert.deepEqual([entry.data.person, entry.data.title, entry.data.calendar], ['Ana', 'Piscina', 'Familia']);
    const before = google.log.length;
    assert.equal((await memberEvent({ person }, { ...body, calendar: off.id })).code, 'not_allowed');
    assert.equal(google.log.length, before);
    assert.equal(store.getConfig().localEvents.items.length, 0);
  });

  describe('from a touch screen', () => {
    let server;
    let base;
    const keys = (id) => displayKeyFor(id);
    const call = async (method, url, { key, body } = {}) => {
      const r = await realFetch(base + url, { method, headers: { ...(key ? { 'x-marco-key': key } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      return { status: r.status, json: await r.json().catch(() => null) };
    };
    beforeEach(async () => {
      _resetDisplayAccess();
      _resetPrivacy();
      store.updateConfig((c) => {
        const hall = { ...defaultScreenProfile(), id: 's_hall', slug: 'hall', name: 'Hall' };
        const kitchen = structuredClone(c.screens[0]);
        Object.assign(kitchen, { id: 's_kitchen', slug: 'cocina', name: 'Cocina' });
        Object.assign(kitchen.screen, { touch: true, touchEdit: true });
        hall.screen.touch = true;
        c.screens = [kitchen, hall];
        c.defaultScreen = 's_kitchen';
        c.security.displayAccess = 'private';
      });
      await ensurePassword();
      syncDisplayKeys();
      const app = createApp({ version: '0.0.0' });
      await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
      base = `http://127.0.0.1:${server.address().port}`;
    });
    afterEach(async () => {
      closeAll();
      _resetPrivacy();
      await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
    });

    test('only the screen with the setting: where to, whose, and which events; nothing of ids or accounts', async () => {
      const src = await add('google');
      store.updateConfig((c) => { c.family.members[1].calendarId = src.id; });
      const cfg = (await call('GET', '/api/display/config', { key: keys('s_kitchen') })).json;
      assert.deepEqual(cfg.calendarEdit.calendars.map((c) => c.id), ['local', src.id]);
      assert.deepEqual(cfg.calendarEdit.members.map((m) => [m.name, m.calendarId]), [['Lucía', undefined], ['Ana', src.id]]);
      assert.ok(!JSON.stringify(cfg).includes('ana@gmail.com'));
      const made = await call('POST', '/api/display/calendar/create', { key: keys('s_kitchen'), body: { calendar: 'local', draft: { ...draft(), notes: 'x', location: 'y' } } });
      assert.equal(made.status, 200);
      assert.deepEqual([store.getConfig().localEvents.items[0].notes, store.getConfig().localEvents.items[0].location], ['', '']);
      const q = `/api/events?from=${day(4)}&to=${day(4)}`;
      assert.equal((await call('GET', q, { key: keys('s_kitchen') })).json.events[0].edit, 'single');
      const hall = await call('GET', '/api/display/config', { key: keys('s_hall') });
      assert.equal('calendarEdit' in hall.json, false);
      const plain = (await call('GET', q, { key: keys('s_hall') })).json.events[0];
      assert.equal('edit' in plain, false);
      assert.equal((await call('POST', '/api/display/calendar/create', { key: keys('s_hall'), body: { calendar: 'local', draft: draft() } })).status, 403);
      assert.equal((await call('POST', '/api/display/calendar/create', { body: { calendar: 'local', draft: draft() } })).status, 401);
    });

    test('read, change and delete by what the screen shows; a private screen, a hidden calendar and an unknown event do nothing', async () => {
      const key = keys('s_kitchen');
      await call('POST', '/api/display/calendar/create', { key, body: { calendar: 'local', draft: draft({ repeat: 'weekly' }) } });
      const q = `/api/events?from=${day(4)}&to=${day(4)}`;
      const [e] = (await call('GET', q, { key })).json.events;
      assert.equal(e.edit, 'series');
      const at = `/api/display/calendar/event?id=${e.id}&start=${encodeURIComponent(e.start)}`;
      const detail = (await call('GET', at, { key })).json;
      assert.deepEqual([detail.sourceId, detail.one.title, detail.all.repeat.freq, 'notes' in detail.one], ['local', 'Dentista', 'weekly', false]);
      const ref = { id: e.id, start: e.start, scope: 'all', v: detail.v };
      assert.equal((await call('POST', '/api/display/calendar/update', { key, body: { ...ref, draft: { ...detail.all, title: 'Médico' } } })).status, 200);
      assert.equal((await call('POST', '/api/display/calendar/update', { key, body: { ...ref, draft: { title: 'Tarde' } } })).json.code, 'conflict');
      applyPrivacy({ mode: 'on', screenIds: ['s_kitchen'] });
      assert.equal((await call('GET', at, { key })).status, 403);
      assert.equal('edit' in (await call('GET', q, { key })).json.events[0], false);
      applyPrivacy({ mode: 'off', screenIds: ['s_kitchen'] });
      assert.equal((await call('POST', '/api/display/calendar/delete', { key, body: { id: 'nope', start: e.start } })).status, 404);
      assert.equal((await call('POST', '/api/display/calendar/delete', { key, body: { id: e.id, start: e.start, scope: 'all' } })).status, 200);
      assert.equal(store.getConfig().localEvents.items.length, 0);
      store.updateConfig((c) => { c.screens[0].calendar.sourceIds = ['birthdays']; });
      assert.equal((await call('POST', '/api/display/calendar/create', { key, body: { calendar: 'local', draft: draft() } })).json.code, 'not_allowed');
    });
  });
});
