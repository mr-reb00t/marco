// CalDAV calendars (C4) against a fake server (fakeCaldav.js): finding the calendars, where the password may go, one
// request for an unchanged calendar, the same events as from an iCal link, and writing (B1): one day, the whole series,
// delete, a change made elsewhere, no permission, no answer.
import { describe, test, before, after, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { mayFollow, caldavAddress, readMultistatus } from '../core/caldavCore.js';
import { parseIcs } from '../core/icsEdit.js';
import * as caldav from '../caldav.js';
import { getEvents, refreshSource, sourceStatus } from '../calendars.js';
import { parseIcsText, expandEvents } from '../ics.js';
import { _resetPending } from '../calendarPending.js';
import { createEvent, deleteEvent, findEvent, readEvent, settled, updateEvent, writableSources } from '../calendarWrite.js';
import { listActivity } from '../activity.js';
import { fixture } from './helpers.js';
import { ics, startCaldav } from './fakeCaldav.js';

test('the password goes to its own server only: https of the same name, and iCloud\'s numbered servers', () => {
  assert.ok(mayFollow('https://cloud.example.com', 'https://cloud.example.com/remote.php/dav'));
  assert.ok(mayFollow('http://nas.lan', 'https://nas.lan/dav'));
  assert.ok(mayFollow('https://caldav.icloud.com', 'https://p42-caldav.icloud.com:443/123/calendars/'));
  for (const [a, b] of [
    ['https://cloud.example.com', 'http://cloud.example.com/dav'], ['https://cloud.example.com', 'https://evil.example.com/'], ['https://cloud.example.com', 'https://cloud.example.com:8443/'],
    ['https://caldav.icloud.com', 'https://p42-caldav.icloud.com.evil.example/'], ['https://caldav.icloud.com', 'http://p42-caldav.icloud.com/'], ['http://nas.lan:5232', 'https://nas.lan/'],
  ]) assert.equal(mayFollow(a, b), false, `${a} → ${b}`);
  assert.equal(caldavAddress('cloud.example.com/dav'), 'https://cloud.example.com/dav');
  for (const bad of ['', 'ftp://x', 'https://ana:secret@x.example', 'http://169.254.169.254/']) assert.equal(caldavAddress(bad), null, bad);
  assert.throws(() => readMultistatus('<html><body>Sign in</body></html>'), /not a CalDAV/);
});

describe('CalDAV calendars', () => {
  let dav;
  let dir;
  let realTz;
  const TZ = 'Europe/Madrid';
  before(() => { realTz = process.env.TZ; process.env.TZ = TZ; });
  after(() => { if (realTz === undefined) delete process.env.TZ; else process.env.TZ = realTz; });
  beforeEach(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-dav-'));
    const c = defaultConfig();
    c.datetime.timezone = TZ;
    c.calendar.sources = [];
    c.family.enabled = true;
    c.family.members = [{ id: 'm_lu', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null }];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
    store.initStore(dir);
    _resetPending();
    caldav._resetCaldav();
    dav = await startCaldav();
  });
  afterEach(async () => {
    await settled();
    await dav.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  let n = 0;
  /** Links the account and adds the calendar as a source (a new id each time: the cache is per process). */
  async function link({ write = false } = {}) {
    const { id, calendars } = await caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' });
    const sid = `c_dav${++n}`;
    const r = store.updateConfig((c) => { c.calendar.sources.push({ id: sid, type: 'caldav', name: 'Familia', color: '#4ea8de', kind: 'generic', caldavAccount: id, caldavUrl: calendars[0].url, ...(write ? { write: true } : {}) }); });
    assert.deepEqual(r.errors, []);
    return store.getConfig().calendar.sources.find((s) => s.id === sid);
  }
  const eventsOf = async (from, to) => (await getEvents({ from, to })).events;
  const day = (i) => new Date(Date.now() + i * 86_400_000).toISOString().slice(0, 10);
  const compact = (d) => d.replace(/-/g, '');
  /** The next Tuesday at least three days ahead. */
  const tuesday = () => { for (let i = 3; ; i++) if (new Date(`${day(i)}T12:00:00Z`).getUTCDay() === 2) return day(i); };
  const plus = (d, k) => new Date(Date.parse(`${d}T12:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);

  test('finding the calendars from the plain address: event calendars only, name and colour; the password is never sent back', async () => {
    const out = await caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' });
    assert.deepEqual(out.calendars, [{ url: dav.calendarUrl, name: 'Familia & casa', color: '#4ea8de' }]);
    assert.ok(!JSON.stringify(caldav.listAccounts()).includes('app-pass'));
    // the same person again renews the account instead of adding one
    assert.equal((await caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' })).id, out.id);
    assert.equal(caldav.listAccounts().length, 1);
    await assert.rejects(caldav.connect({ url: dav.url, user: 'ana', password: 'wrong' }), { code: 'auth_failed' });
    assert.equal(store.getSecrets().caldav.accounts[out.id].password, 'app-pass');
  });

  test('/.well-known/caldav on the same server is followed; a redirect or an answer to another server never gets the password', async () => {
    dav.state.rootIsDav = false;
    dav.state.wellKnown = '/dav/';
    assert.equal((await caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' })).calendars.length, 1);
    const other = await startCaldav();
    dav.state.wellKnown = `${other.url}/dav/`;
    await assert.rejects(caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' }), { code: 'redirected', to: other.url });
    dav.state.rootIsDav = true;
    dav.state.home = `${other.url}/dav/calendars/ana/`;
    await assert.rejects(caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' }), { code: 'redirected' });
    assert.equal(other.log.length, 0);
    await other.close();
  });

  test('a server that only takes Digest', async () => {
    const d = await startCaldav({ digest: true });
    assert.equal((await caldav.connect({ url: d.url, user: 'ana', password: 'app-pass' })).calendars.length, 1);
    await assert.rejects(caldav.connect({ url: d.url, user: 'ana', password: 'no' }), { code: 'auth_failed' });
    await d.close();
    const l = await startCaldav({ user: 'łukasz', digest: true });
    assert.equal((await caldav.connect({ url: l.url, user: 'łukasz', password: 'app-pass' })).calendars.length, 1, 'a name outside ASCII');
    await l.close();
  });

  test('a redirect or an address that is not one: said as a CalDAV error', async () => {
    dav.state.home = 'http://[';
    await assert.rejects(caldav.connect({ url: dav.url, user: 'ana', password: 'app-pass' }), { code: 'not_caldav' });
    dav.state.wellKnown = 'http://[';
    await assert.rejects(caldav.connect({ url: `${dav.url}/.well-known/caldav`, user: 'ana', password: 'app-pass' }), { code: 'not_caldav' });
  });

  test('the same events as from an iCal link: rules, days left out, changed days, zones, all day', async () => {
    dav.put('all.ics', fixture('family.ics'));
    const src = await link();
    const entry = await refreshSource(src, { force: true });
    assert.equal(entry.ok, true, entry.error);
    const from = new Date('2026-10-01T00:00:00Z');
    const to = new Date('2026-11-01T00:00:00Z');
    const plain = expandEvents(await parseIcsText(fixture('family.ics')), from, to).map((r) => [r.title, r.start, r.end, r.allDay]);
    const got = [...entry.objects.values()].flatMap((o) => expandEvents(o.vevents, from, to)).map((r) => [r.title, r.start, r.end, r.allDay]);
    assert.ok(plain.length >= 8, String(plain.length));
    assert.deepEqual(got, plain);
  });

  test('an unchanged calendar costs one request; one changed event is the only one read again', async () => {
    for (const k of ['a', 'b', 'c']) dav.put(`${k}.ics`, ics([`UID:${k}`, `DTSTART;VALUE=DATE:${compact(day(5))}`, `SUMMARY:Evento ${k}`]));
    const src = await link();
    await refreshSource(src, { force: true });
    dav.log.length = 0;
    await refreshSource(src, { force: true });
    assert.deepEqual(dav.log.map((l) => l.method), ['PROPFIND']);
    dav.put('b.ics', ics(['UID:b', `DTSTART;VALUE=DATE:${compact(day(5))}`, 'SUMMARY:Otro nombre']));
    dav.log.length = 0;
    await refreshSource(src, { force: true });
    assert.deepEqual(dav.log.map((l) => l.method), ['PROPFIND', 'REPORT', 'REPORT']);
    assert.deepEqual([...dav.log[2].body.matchAll(/<d:href>([^<]+)</g)].map((m) => m[1].split('/').pop()), ['b.ics']);
    assert.deepEqual((await eventsOf(day(4), day(6))).map((e) => e.title), ['Evento a', 'Evento c', 'Otro nombre']);
    // deleted there: gone here
    dav.objects.delete('a.ics');
    dav.put('c.ics', dav.objects.get('c.ics'));
    await refreshSource(src, { force: true });
    assert.deepEqual((await eventsOf(day(4), day(6))).map((e) => e.title), ['Evento c', 'Otro nombre']);
  });

  test('a server without a version for the calendar: the list of versions, still one more request at most', async () => {
    await dav.close();
    dav = await startCaldav({ ctag: false });
    dav.put('a.ics', ics(['UID:a', `DTSTART;VALUE=DATE:${compact(day(5))}`, 'SUMMARY:A']));
    const src = await link();
    await refreshSource(src, { force: true });
    dav.log.length = 0;
    await refreshSource(src, { force: true });
    assert.deepEqual(dav.log.map((l) => l.method), ['PROPFIND', 'REPORT']);
  });

  test('no answer keeps the last events; a changed password says to connect again', async () => {
    dav.put('a.ics', ics(['UID:a', `DTSTART;VALUE=DATE:${compact(day(5))}`, 'SUMMARY:A']));
    const src = await link();
    await refreshSource(src, { force: true });
    dav.state.down = true;
    const e = await refreshSource(src, { force: true });
    assert.equal(e.ok, false);
    assert.equal(e.errorCode, 'fetch_failed');
    assert.equal((await eventsOf(day(4), day(6))).length, 1);
    dav.state.down = false;
    store.updateSecrets((s) => { s.caldav.accounts[src.caldavAccount].password = 'old'; });
    assert.equal((await refreshSource(src, { force: true })).errorCode, 'auth_failed');
    assert.ok(!JSON.stringify(sourceStatus()).includes('old'));
    // a config that names another address does not get the password there
    const other = await startCaldav();
    const moved = { ...src, id: 'c_moved', caldavUrl: `${other.url}/dav/calendars/ana/familia/` };
    assert.equal((await refreshSource(moved, { force: true })).ok, false);
    assert.equal(other.log.length, 0);
    await other.close();
  });

  const draft = (o = {}) => ({ title: 'Dentista', allDay: false, date: day(4), startTime: '17:00', endTime: '18:00', ...o });

  test('writing is off until the calendar says so', async () => {
    const src = await link();
    await refreshSource(src, { force: true });
    assert.deepEqual(writableSources().map((s) => s.id), ['local']);
    assert.equal((await createEvent(src.id, draft(), { by: 'test' })).code, 'not_allowed');
    assert.equal(dav.objects.size, 0);
  });

  test('create: on the screens before the server has answered, then read back once; the time zone goes along', async () => {
    const src = await link({ write: true });
    await refreshSource(src, { force: true });
    let seen = null;
    dav.state.onPut = () => { seen ??= getEvents({ from: day(4), to: day(4) }).then((r) => r.events.map((e) => e.title)); };
    const out = await createEvent(src.id, draft({ memberId: 'm_lu' }), { by: 'display:cocina' });
    assert.equal(out.ok, true, out.code);
    assert.deepEqual(await seen, ['Dentista']);
    await settled();
    const [e, ...more] = await eventsOf(day(4), day(4));
    assert.equal(more.length, 0);
    assert.equal(e.title, 'Dentista');
    assert.equal(e.start.slice(11, 16), '17:00');
    assert.equal(e.who.name, 'Lucía');
    const cal = parseIcs([...dav.objects.values()][0]);
    assert.ok(cal.subs.some((c) => c.name === 'VTIMEZONE'));
    const act = listActivity({ type: 'calendar' }).items[0];
    assert.equal(act.actor, 'display:cocina');
    assert.deepEqual([act.data.action, act.data.title, act.data.calendar], ['created', 'Dentista', 'Familia']);
  });

  /** A weekly class with one day already changed and an alarm, as another app would keep it. */
  async function series() {
    const t = tuesday();
    dav.put('nat.ics', ics(
      ['UID:nat', `DTSTART;TZID=Europe/Madrid:${compact(t)}T170000`, `DTEND;TZID=Europe/Madrid:${compact(t)}T180000`, 'RRULE:FREQ=WEEKLY;BYDAY=TU', `EXDATE;TZID=Europe/Madrid:${compact(plus(t, 21))}T170000`, 'SUMMARY:Natación', 'X-COLOR-OF-OTHER-APP:teal', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT15M', 'END:VALARM'],
      ['UID:nat', `RECURRENCE-ID;TZID=Europe/Madrid:${compact(plus(t, 14))}T170000`, `DTSTART;TZID=Europe/Madrid:${compact(plus(t, 14))}T190000`, `DTEND;TZID=Europe/Madrid:${compact(plus(t, 14))}T200000`, 'SUMMARY:Natación'],
    ));
    const src = await link({ write: true });
    await refreshSource(src, { force: true });
    return { t, src };
  }
  const shown = async (t) => (await eventsOf(t, plus(t, 28))).map((e) => `${e.start.slice(0, 16)} ${e.title}`);
  const refOf = async (date) => { const [e] = await eventsOf(date, date); return findEvent({ id: e.id, start: e.start }); };

  test('only this one: that day moves, the others and what another app keeps stay', async () => {
    const { t } = await series();
    const ref = await refOf(plus(t, 7));
    const now = await readEvent(ref);
    assert.equal(now.one.startTime, '17:00');
    assert.deepEqual(now.all.repeat, { freq: 'weekly', interval: 1, until: null, weekdays: [] });
    assert.equal(now.all.date, t);
    const out = await updateEvent({ ...ref, scope: 'one', v: now.v }, { ...now.one, title: 'Natación (exhibición)', startTime: '18:30', endTime: '19:30' }, { by: 'test' });
    assert.equal(out.ok, true, out.code);
    await settled();
    assert.deepEqual(await shown(t), [`${t}T17:00 Natación`, `${plus(t, 7)}T18:30 Natación (exhibición)`, `${plus(t, 14)}T19:00 Natación`, `${plus(t, 28)}T17:00 Natación`]);
    const text = dav.objects.get('nat.ics');
    assert.ok(text.includes('X-COLOR-OF-OTHER-APP:teal') && text.includes('TRIGGER:-PT15M'));
    // the same day again: its own entry changes, there is no second one
    const again = await refOf(plus(t, 7));
    await updateEvent({ ...again, scope: 'one' }, { title: 'Exhibición' }, { by: 'test' });
    await settled();
    assert.equal(dav.objects.get('nat.ics').match(/RECURRENCE-ID/g).length, 2);
    assert.ok((await shown(t)).includes(`${plus(t, 7)}T18:30 Exhibición`));
  });

  test('all of them: the new time and name reach the days left out and the changed days too', async () => {
    const { t } = await series();
    const ref = await refOf(plus(t, 7));
    const now = await readEvent(ref);
    const out = await updateEvent({ ...ref, scope: 'all', v: now.v }, { ...now.all, title: 'Piscina', startTime: '16:00', endTime: '17:00' }, { by: 'test' });
    assert.equal(out.ok, true, out.code);
    await settled();
    assert.deepEqual(await shown(t), [`${t}T16:00 Piscina`, `${plus(t, 7)}T16:00 Piscina`, `${plus(t, 14)}T19:00 Piscina`, `${plus(t, 28)}T16:00 Piscina`]);
    // another day of the week: the rule goes along, what belonged to the old day goes
    const ref2 = await refOf(plus(t, 7));
    const now2 = await readEvent(ref2);
    await updateEvent({ ...ref2, scope: 'all', v: now2.v }, { ...now2.all, date: plus(t, 1), endDate: plus(t, 1) }, { by: 'test' });
    await settled();
    assert.deepEqual((await shown(t)).map((s) => s.slice(0, 16)), [1, 8, 15, 22].map((k) => `${plus(t, k)}T16:00`));
  });

  test('delete one day, then the series', async () => {
    const { t } = await series();
    assert.equal((await deleteEvent({ ...await refOf(t), scope: 'one' }, { by: 'test' })).ok, true);
    await settled();
    assert.deepEqual((await shown(t)).map((s) => s.slice(0, 10)), [plus(t, 7), plus(t, 14), plus(t, 28)]);
    assert.equal((await deleteEvent({ ...await refOf(plus(t, 7)), scope: 'all' }, { by: 'test' })).ok, true);
    await settled();
    assert.equal(dav.objects.size, 0);
    assert.deepEqual(await shown(t), []);
  });

  test('changed on a phone meanwhile: refused before and at the last moment, never written over, and taken back', async () => {
    const { t } = await series();
    const ref = await refOf(plus(t, 7));
    const now = await readEvent(ref);
    const phone = dav.objects.get('nat.ics').replaceAll('SUMMARY:Natación', 'SUMMARY:Desde el móvil');
    dav.put('nat.ics', phone);
    assert.equal((await updateEvent({ ...ref, scope: 'all', v: now.v }, { ...now.all, title: 'Mía' }, { by: 'test' })).code, 'conflict');
    // between the check and the write: the server refuses it (If-Match)
    const fresh = await readEvent(ref);
    const phone2 = phone.replaceAll('Desde el móvil', 'Otra vez');
    dav.state.onPut = () => { dav.state.onPut = null; dav.put('nat.ics', phone2); };
    const out = await updateEvent({ ...ref, scope: 'all', v: fresh.v }, { ...fresh.all, title: 'Mía' }, { by: 'test' });
    assert.equal(out.code, 'conflict');
    assert.equal(dav.objects.get('nat.ics'), phone2);
    assert.ok(!(await shown(t)).some((s) => s.includes('Mía')));
    assert.equal(listActivity({ type: 'calendar' }).items[0].data.error, 'conflict');
  });

  test('versions a header cannot carry as they are: the change is made, and one made elsewhere is not written over', async () => {
    const { t } = await series();
    for (const [k, etag] of [['uno', (s) => `"versión-ł-${s.length}"`], ['dos', (s) => `"a\nb-${s.length}"`]]) {
      dav.state.etag = etag;
      dav.put('nat.ics', `${dav.objects.get('nat.ics')}\r\n`);
      for (const s of store.getConfig().calendar.sources) if (s.type === 'caldav') await refreshSource(s, { force: true });
      const ref = await refOf(plus(t, 7));
      const now = await readEvent(ref);
      const out = await updateEvent({ ...ref, scope: 'all', v: now.v }, { ...now.all, title: `Piscina ${k}` }, { by: 'test' });
      assert.equal(out.ok, true, out.code);
      await settled();
      assert.ok(dav.objects.get('nat.ics').includes(`SUMMARY:Piscina ${k}`));
      const again = await readEvent(await refOf(plus(t, 7)));
      dav.put('nat.ics', dav.objects.get('nat.ics').replaceAll(`Piscina ${k}`, 'Desde el móvil'));
      assert.equal((await updateEvent({ ...ref, scope: 'all', v: again.v }, { ...again.all, title: 'Mía' }, { by: 'test' })).code, 'conflict');
    }
    const ref = await refOf(plus(t, 7));
    assert.equal((await deleteEvent({ ...ref, scope: 'all' }, { by: 'test' })).ok, true);
    await settled();
    assert.equal(dav.objects.size, 0);
  });

  test('read only, or no answer: the event goes from the screens again and the reason is said', async () => {
    const src = await link({ write: true });
    await refreshSource(src, { force: true });
    dav.state.down = true;
    assert.equal((await createEvent(src.id, draft(), { by: 'test' })).code, 'offline');
    assert.deepEqual(await eventsOf(day(4), day(4)), []);
    dav.state.down = false;
    dav.state.readOnly = true;
    assert.equal((await createEvent(src.id, draft(), { by: 'test' })).code, 'no_permission');
    await refreshSource(src, { force: true });
    assert.deepEqual(writableSources().map((s) => s.id), ['local']);
  });
});
