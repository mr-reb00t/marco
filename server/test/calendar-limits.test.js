// What one calendar may cost (core/icsLimits.js, server/ics.js, calendars.js): rules that repeat too often, long texts,
// too many events and events that cannot be read. What fits is shown, Status says so, and an ordinary large calendar
// is whole.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import ical from 'node-ical';
import * as store from '../store.js';
import * as cal from '../calendars.js';
import { ICS_LIMITS, icsText, ruleTooMuch, trimIcs } from '../core/icsLimits.js';
import { expandEvents, icsBudget, parseIcsText } from '../ics.js';
import { defaultConfig } from '../core/defaults.js';

const FROM = new Date('2026-12-01T00:00:00Z');
const TO = new Date('2027-04-30T00:00:00Z');
const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i).join(',');
const vevent = (uid, lines) => ['BEGIN:VEVENT', `UID:${uid}`, ...lines, 'END:VEVENT'].join('\r\n');
const vcal = (...events) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events.join('\r\n')}\r\nEND:VCALENDAR\r\n`;
async function read(text) {
  const budget = icsBudget();
  const raws = expandEvents(await parseIcsText(text, budget), FROM, TO, { budget });
  return { raws, limited: budget.limited };
}
const timed = async (fn) => { const at = performance.now(); const r = await fn(); return [performance.now() - at, r]; };

test('a rule that repeats every few seconds, or counts from centuries ago, is shown once and in no time', async () => {
  const all = `BYHOUR=${range(0, 23)};BYMINUTE=${range(0, 59)}`;
  for (const [start, rule] of [
    ['20270101T100000Z', `FREQ=DAILY;${all};BYSECOND=0,10,20,30`],
    ['20270101T100000Z', `FREQ=WEEKLY;BYDAY=MO,TU;${all};BYSECOND=${range(0, 59)}`],
    ['20270101T100000Z', `FREQ=YEARLY;BYYEARDAY=${range(1, 366)};${all}`],
    ['20270101T100000Z', `FREQ=HOURLY;BYMINUTE=${range(0, 59)};BYSECOND=${range(0, 59)}`],
    ['20270101T100000Z', 'FREQ=SECONDLY'],
    ['20270101T100000Z', `FREQ=DAILY;BYHOUR=${'1,'.repeat(5000)}1`],
    ['19000101T100000Z', `FREQ=DAILY;COUNT=999999999;BYHOUR=${range(0, 23)};BYMINUTE=0,15,30,45`],
    ['00010101T100000Z', `FREQ=YEARLY;COUNT=99999999;BYYEARDAY=${range(1, 366)}`],
  ]) {
    const [ms, { raws, limited }] = await timed(() => read(vcal(vevent('bad', [`DTSTART:${start}`, `RRULE:${rule}`]), vevent('good', ['DTSTART:20270102T090000Z', 'SUMMARY:Dentista']))));
    assert.equal(raws.filter((r) => r.uid === 'bad').length, 1, rule.slice(0, 60));
    assert.equal(raws.find((r) => r.uid === 'good')?.title, 'Dentista');
    assert.equal(limited, true, rule.slice(0, 60));
    assert.ok(ms < 1000, `${rule.slice(0, 60)}: ${Math.round(ms)} ms`);
  }
});

test('the rules people use still repeat, and nothing is said to be missing', async () => {
  for (const [start, rule, n] of [
    ['20270101T080000Z', 'FREQ=DAILY;BYHOUR=8,14,20;COUNT=30', 30],
    ['20270101T080000Z', `FREQ=DAILY;BYHOUR=${range(8, 20)};BYMINUTE=0,30;UNTIL=20270105T235959Z`, 5 * 26],
    ['20270101T000000Z', `FREQ=DAILY;BYHOUR=${range(0, 23)};BYMINUTE=0,15,30,45;UNTIL=20270102T235959Z`, 2 * 96],
    ['19700105T080000Z', 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR', 108],
    ['19550310T080000Z', 'FREQ=YEARLY;COUNT=200', 1],
    ['20050101T080000Z', 'FREQ=DAILY;COUNT=20000', 150],
    ['20270101T080000Z', 'FREQ=HOURLY;COUNT=48', 48],
    ['20260131T080000Z', 'FREQ=MONTHLY;BYDAY=-1FR', 4],
  ]) {
    const { raws, limited } = await read(vcal(vevent('a', [`DTSTART:${start}`, `RRULE:${rule}`])));
    assert.equal(raws.length, n, rule);
    assert.equal(limited, false, rule);
  }
  assert.equal(ruleTooMuch({ freq: 'DAILY', byHour: [1, 1, 1, 1], byMinute: Array(100).fill(0) }, FROM, TO), false, 'the same hour many times is one');
});

test('over the budget, what repeats keeps its times near today and never goes away; what does not repeat is all there', async () => {
  const rules = { d: 'FREQ=DAILY', w: 'FREQ=WEEKLY', m: 'FREQ=MONTHLY', y: 'FREQ=YEARLY', h: 'FREQ=HOURLY' };
  const events = await parseIcsText(vcal(...Object.entries(rules).flatMap(([k, rule]) => Array.from({ length: 10 }, (_, i) => vevent(`${k}${i}`, ['DTSTART:20050203T080000Z', `RRULE:${rule}`]))), vevent('one', ['DTSTART:20270428T080000Z'])));
  const now = Date.parse('2027-01-27T12:00:00Z');
  for (const over of [{ ms: 0 }, { room: 0 }]) {
    const budget = { ...icsBudget(), ...over };
    const raws = expandEvents(events, FROM, TO, { budget, now });
    assert.equal(budget.limited, true);
    const next = (uid) => raws.filter((r) => r.uid === uid && r.start >= now).map((r) => r.start.toISOString().slice(0, 10));
    for (let i = 0; i < 10; i++) {
      assert.deepEqual([next(`h${i}`)[0], next(`d${i}`)[0], ...next(`w${i}`).slice(0, 2), next(`m${i}`)[0], next(`y${i}`)[0]], ['2027-01-27', '2027-01-28', '2027-01-28', '2027-02-04', '2027-02-03', '2027-02-03']);
    }
    assert.ok(raws.length < 10 * (4 * 24 + 16 + 6 + 5 + 1) + 2, String(raws.length));
    if (over.ms === 0) assert.ok(raws.some((r) => r.uid === 'one'), 'costs nothing');
  }
  // today is not among the days asked for: those nearest to it
  const spring = expandEvents(events, new Date('2027-03-01T00:00:00Z'), TO, { budget: { ...icsBudget(), ms: 0 }, now });
  assert.equal(spring.find((r) => r.uid === 'd0').start.toISOString(), '2027-03-01T08:00:00.000Z');
});

test('more times than fit: every event is there today, also the last one of the calendar', async () => {
  const events = await parseIcsText(vcal(...Array.from({ length: 200 }, (_, i) => vevent(`r${i}`, ['DTSTART:20050203T080000Z', 'RRULE:FREQ=DAILY'])), ...Array.from({ length: 50 }, (_, i) => vevent(`o${i}`, ['DTSTART:20270127T180000Z']))));
  const now = Date.parse('2027-01-27T07:00:00Z');
  const budget = icsBudget();
  const raws = expandEvents(events, FROM, TO, { budget, now });
  assert.equal(budget.limited, true);
  assert.equal(new Set(raws.filter((r) => r.start.toISOString().startsWith('2027-01-27')).map((r) => r.uid)).size, 250);
  // one event with too many times of its own keeps those of today
  const [often] = await parseIcsText(vcal(vevent('q', ['DTSTART:20260101T000000Z', `RRULE:FREQ=DAILY;BYHOUR=${range(0, 23)};BYMINUTE=0,15,30,45`])));
  const list = expandEvents([often], FROM, TO, { now });
  assert.equal(list.length, 2000);
  assert.ok(list.some((r) => r.start.toISOString() === '2027-01-27T07:00:00.000Z'));
});

test('the budget is enough for a large calendar on a computer 8 times slower than this one', async () => {
  const events = await parseIcsText(vcal(...years(5_000_000)));
  const spent = [];
  for (let i = 0; i < 3; i++) {
    const budget = icsBudget();
    const { ms } = budget;
    expandEvents(events, FROM, TO, { budget });
    assert.equal(budget.limited, false);
    spent.push(ms - budget.ms);
  }
  assert.ok(Math.min(...spent) * 8 < icsBudget().ms, `${Math.min(...spent)} ms`);
});

test('long texts are cut, once per event', async () => {
  const { raws } = await read(vcal(vevent('a', ['DTSTART:20270101T080000Z', 'RRULE:FREQ=DAILY;COUNT=3', `SUMMARY:${'t'.repeat(300_000)}`, `LOCATION:${'l'.repeat(300_000)}`, `DESCRIPTION:${'d\\n'.repeat(300_000)}`])));
  assert.deepEqual(raws.map((r) => [r.title.length, r.location.length, r.description.length]), Array(3).fill([ICS_LIMITS.title, ICS_LIMITS.location, ICS_LIMITS.notes]));
  assert.equal(raws[0].description, raws[2].description);
});

test('one event that cannot be read does not hide the calendar', async () => {
  for (const lines of [['DTSTART:20270103T080000Z', 'RRULE:FREQ=NEVER'], ['DTSTART:20270103T080000Z', 'RRULE:FREQ=DAILY;INTERVAL=0'], ['DTSTART:garbage', 'RRULE:FREQ=DAILY'], ['DTSTART:20270103T080000Z', 'DTSTART:20270104T080000Z'], ['DTSTART:garbage'], ['DTSTART:20270103T080000Z', 'DTEND:garbage']]) {
    const events = await parseIcsText(vcal(vevent('bad', lines), vevent('good', ['DTSTART:20270102T090000Z', 'RRULE:FREQ=DAILY;COUNT=2'])));
    const raws = expandEvents(events, FROM, TO, { occ: true });
    assert.ok(raws.every((r) => r.end >= r.start), lines.join(' '));
    assert.equal(raws.filter((r) => r.uid === 'good').length, 2, lines.join(' '));
  }
  await assert.rejects(parseIcsText(vcal(vevent('bad', ['DTSTART:garbage', 'RRULE:FREQ=DAILY']))), /./, 'nothing at all could be read');
});

test('a few broken events in a calendar with large time zones: a little is read again, not all of it for each one', async (t) => {
  const zones = Array.from({ length: 10 }, (_, i) => ['BEGIN:VTIMEZONE', `TZID:Zona ${i}`, ...Array.from({ length: 200 }, () => 'X-NOTHING:' + 'x'.repeat(30)), 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0100', 'TZOFFSETTO:+0100', 'END:STANDARD', 'END:VTIMEZONE'].join('\r\n'));
  const events = Array.from({ length: 3000 }, (_, i) => vevent(`e${i}`, i % 1000 === 500 ? ['DTSTART:garbage', 'RRULE:FREQ=DAILY'] : ['DTSTART:20270103T080000Z']));
  const text = vcal(...zones, ...events);
  let sent = 0;
  const parse = ical.async.parseICS;
  t.mock.method(ical.async, 'parseICS', (x, ...rest) => { sent += x.length; return parse.call(ical.async, x, ...rest); });
  const budget = icsBudget();
  const found = await parseIcsText(text, budget);
  assert.equal(found.length, 2997);
  assert.equal(budget.limited, true);
  assert.ok(sent < 30 * text.length, `${Math.round(sent / text.length)} times the calendar`);
  // no time left to read again: the group with the broken one is left out, and the others are there
  const late = await parseIcsText(vcal(...events.slice(0, 1000).filter((_, i) => i !== 500), ...events.slice(1000, 2000)), { ...icsBudget(), again: 0 });
  assert.equal(late.length, 1000);
});

test('too many events: those that repeat and the nearest to today stay; a changed day stays with its event', () => {
  const n = ICS_LIMITS.events;
  const old = Array.from({ length: n + 10 }, (_, i) => vevent(`o${i}`, [`DTSTART:20${String(10 + (i % 10))}0101T080000Z`]));
  const { zones, pieces, limited } = trimIcs(vcal(...old, vevent('series', ['DTSTART:20050101T080000Z', 'RRULE:FREQ=WEEKLY']), vevent('soon', ['DTSTART:20270105T080000Z']), vevent('o0', ['RECURRENCE-ID:20100101T080000Z', 'DTSTART:20270106T080000Z'])), '2027-01-01');
  assert.equal(limited, true);
  assert.equal(pieces.flat().length, n);
  const text = icsText(zones, pieces.flat());
  for (const uid of ['series', 'soon']) assert.ok(text.includes(`UID:${uid}\r\n`), uid);
  const few = trimIcs(vcal(vevent('a', ['DTSTART:20270101T080000Z']), ...Array.from({ length: 2500 }, (_, i) => vevent(`x${i}`, ['DTSTART:20270101T080000Z'])), vevent('a', ['RECURRENCE-ID:20270108T080000Z', 'DTSTART:20270109T080000Z'])), '2027-01-01');
  assert.equal(few.limited, false);
  assert.equal(few.pieces.length, 3);
  assert.equal(few.pieces.filter((p) => p.some((e) => e.includes('UID:a'))).length, 1);
});

test('what is left out of an event is what Marco never showed', async () => {
  const lines = ['DTSTART;TZID=Europe/Madrid:20270101T100000', 'DURATION:PT1H', 'SUMMARY;LANGUAGE=es:Cena\\, con', '  todos', 'STATUS:CONFIRMED', 'ATTENDEE;CN="A: B":mailto:a@example.com', 'ATTACH;ENCODING=BASE64:AAAA', ' AAAA',
    'X-ALT-DESC:<b>x</b>', 'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Alarma', 'TRIGGER:-PT15M', 'END:VALARM', 'DESCRIPTION:Notas\\nde verdad', 'LOCATION:Casa'];
  const { raws, limited } = await read(vcal('BEGIN:VTODO', 'UID:t', 'SUMMARY:Tarea', 'END:VTODO', vevent('a', lines)));
  assert.equal(limited, false);
  assert.deepEqual(raws.map(({ title, description, location, start, end }) => [title, description, location, start.toISOString(), end.toISOString()]),
    [['Cena, con todos', 'Notas\nde verdad', 'Casa', '2027-01-01T09:00:00.000Z', '2027-01-01T10:00:00.000Z']]);
});

/** Years of events as Google writes them. */
function years(bytes) {
  const out = [];
  let size = 0;
  for (let i = 0; size < bytes; i++) {
    const day = new Date(Date.UTC(2015, 0, 1) + i * 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '');
    const e = vevent(`ev${i}@google.com`, [`DTSTART;TZID=Europe/Madrid:${day}T100000`, `DTEND;TZID=Europe/Madrid:${day}T110000`, 'DTSTAMP:20261001T000000Z', ...(i % 40 ? [] : ['RRULE:FREQ=WEEKLY;COUNT=60']), 'CREATED:20261001T000000Z',
      'LAST-MODIFIED:20261001T000000Z', `SUMMARY:Reunión ${i}`, 'LOCATION:Calle Mayor 1\\, Madrid', `DESCRIPTION:<p>Orden del día</p><br>Punto ${i}`, 'SEQUENCE:0', 'STATUS:CONFIRMED', 'TRANSP:OPAQUE']);
    out.push(e);
    size += e.length + 2;
  }
  return out;
}

test('a calendar of 5 MB with years of events is whole and quick', async () => {
  const events = years(5_000_000);
  const [ms, { raws, limited }] = await timed(() => read(vcal(...events)));
  assert.equal(limited, false);
  assert.ok(raws.length > 350, String(raws.length));
  assert.ok(ms < 8000, `${Math.round(ms)} ms`);
});

let srv, dir;
const feeds = {};
before(async () => {
  srv = http.createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/calendar' }); res.end(feeds[req.url]); });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-callim-'));
  store.initStore(dir);
});
after(async () => {
  srv.closeAllConnections();
  await new Promise((r) => { srv.close(r); });
  fs.rmSync(dir, { recursive: true, force: true });
});

test('a calendar over the limits shows what fits and says so in Status, also after a restart', async () => {
  const source = (id) => ({ id: `c_${id}`, type: 'ics', name: id, url: `http://127.0.0.1:${srv.address().port}/${id}`, enabled: true, refreshMin: 60, color: '#123456', emoji: '', kind: 'generic' });
  store.updateConfig((c) => {
    c.datetime.timezone = 'UTC';
    c.localEvents.items = [];
    c.birthdays.items = [];
    c.calendar.sources = ['ok', 'rule', 'huge'].map(source);
  });
  const near = vevent('near', ['DTSTART:20270103T090000Z', 'SUMMARY:Dentista']);
  feeds['/ok'] = vcal(near);
  feeds['/rule'] = vcal(near, vevent('r', ['DTSTART:20270103T090000Z', 'SUMMARY:Cada minuto', 'RRULE:FREQ=MINUTELY']));
  feeds['/huge'] = vcal(near, ...years(10.5 * 1024 * 1024));
  const { events, errors } = await cal.getDetailedEvents({ from: '2027-01-02', to: '2027-01-04' }).then((r) => ({ events: r.wire, errors: r.errors }));
  assert.deepEqual(errors, []);
  for (const id of ['ok', 'rule', 'huge']) assert.ok(events.some((e) => e.sourceId === `c_${id}` && e.title === 'Dentista'), id);
  assert.equal(events.filter((e) => e.title === 'Cada minuto').length, 1);
  const status = () => Object.fromEntries(cal.sourceStatus().filter((s) => s.id.startsWith('c_')).map((s) => [s.name, [s.ok, s.limited ?? false]]));
  assert.deepEqual(status(), { ok: [true, false], rule: [true, true], huge: [true, true] });
  // the same text again, and then a smaller one
  for (const s of store.getConfig().calendar.sources) await cal.refreshSource(s, { force: true });
  assert.deepEqual(status(), { ok: [true, false], rule: [true, true], huge: [true, true] });
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'cache', 'src_c_huge.json'), 'utf8')).cut, true);
  feeds['/huge'] = feeds['/rule'] = feeds['/ok'];
  for (const s of store.getConfig().calendar.sources) await cal.refreshSource(s, { force: true });
  assert.deepEqual(status(), { ok: [true, false], rule: [true, false], huge: [true, false] });
});

test('a screen full of repeated events with long notes and rules that read them is built quickly', () => {
  const { calendar } = defaultConfig();
  const description = `<p>${'palabra '.repeat(2400)}</p>`;
  const raws = Array.from({ length: 5000 }, (_, i) => ({ uid: 'a', title: 'Reunión', description, location: '', allDay: false, start: new Date(FROM.getTime() + i * 1800_000), end: new Date(FROM.getTime() + i * 1800_000 + 60_000) }));
  const at = performance.now();
  const out = cal.buildSourceEvents(raws, { id: 'c', type: 'ics', kind: 'generic', color: '#112233' }, {
    rules: calendar.iconRules, eventRules: [{ id: 'r', enabled: true, action: 'hide', match: 'nunca', matchMode: 'contains', field: 'any', sourceIds: [] }], from: '2026-12-01', to: '2027-04-30', tz: 'UTC', lang: 'es',
  });
  assert.equal(out.length, 5000);
  assert.ok(performance.now() - at < 5000, `${Math.round(performance.now() - at)} ms`);
});
