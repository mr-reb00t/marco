// Weather warnings, air quality, reminders and the watch: the pure parts (server/core), with real answers of IPMA,
// MeteoAlarm, NWS and Open-Meteo of 2026-12-27 cut short (fixtures/notices).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helpers.js';
import * as outlines from '../core/warningAreas.js';
import { chosenPlace, feedCodes, warningIndex, warningPlaceOf } from '../core/warningPlaces.js';
import { displayWarning, nwsLevel, nwsType, parseCap, parseIpma, parseMeteoalarm, parseNws, pickWarnings, warningNotices } from '../core/warningsCore.js';
import { inQuiet, noticesOf, sanitizeNotices } from '../core/noticesCore.js';
import { reminderWords, warningTitle, warningWhen } from '../core/noticeWords.js';
import { aqiStep, parseAir, pollenStep } from '../core/airCore.js';
import { dropOld, dueReminders, destinationOf, isPlace, keyUntil, leaveAskDue, leaveAt, leaveDue, leaveKeys, LEAVE_ASKS_MAX, remindable } from '../core/remindersCore.js';
import { afterFailure, learn, learnedHours, newLearning, normallyOn, RETRY_AFTER_MS, watchLook, watchWords, webhookUrlError } from '../core/watchCore.js';
import { NOTICE_KEYS, noticeText } from '../core/lib/i18n.js';

const fx = (n) => fixture(`notices/${n}`);
const MIN = 60_000;
const HOUR = 60 * MIN;
const T = (s) => Date.parse(s);
const index = warningIndex(outlines);

// ---- places

test('warning area: from the coordinates, the right source and area', () => {
  const at = (lat, lon) => { const p = warningPlaceOf(index, lat, lon); return p && `${p.source} ${p.country} ${p.areas.join(',')}`; };
  assert.equal(at(38.7223, -9.1393), 'ipma PT ipma:LSB');
  assert.equal(at(41.1579, -8.6291), 'ipma PT ipma:PTO');
  assert.equal(at(37.0194, -7.9304), 'ipma PT ipma:FAR');
  assert.match(at(32.6669, -16.9241), /^ipma PT ipma:M/);
  assert.match(at(40.4168, -3.7038), /^meteoalarm ES emma:ES/);
  assert.match(at(48.137, 11.575), /^meteoalarm DE /);
  assert.equal(at(51.5074, -0.1278), 'meteoalarm GB point:GB');
  assert.equal(at(41.8781, -87.6298), 'nws US nws:point');
  assert.equal(at(-33.45, -70.66), null, 'Chile: no source');
  assert.equal(at(NaN, 0), null);
});

test('warning area chosen by hand: one source and country, junk left out', () => {
  assert.deepEqual(chosenPlace(['emma:ES188', 'emma:ES890', 'ipma:LSB', '<b>']), { source: 'meteoalarm', country: 'ES', areas: ['emma:ES188', 'emma:ES890'] });
  assert.equal(chosenPlace([]), null);
  assert.equal(chosenPlace(['ipma:XXX']), null);
});

// ---- sources

test('IPMA: a green day gives nothing; times are UTC; the area counts', () => {
  const place = { source: 'ipma', country: 'PT', areas: ['ipma:LSB'] };
  assert.deepEqual(parseIpma(fx('ipma.json'), place), []);
  // the same real rows with a colour, as IPMA writes them on a windy day
  const list = JSON.parse(fx('ipma.json'));
  const wind = list.find((x) => x.awarenessTypeName === 'Vento');
  Object.assign(wind, { awarenessLevelID: 'orange', startTime: '2026-07-01T18:00:00', endTime: '2026-07-02T06:00:00', text: 'Rajadas até 90 km/h.' });
  const [w, ...rest] = parseIpma(JSON.stringify([...list, { ...wind, idAreaAviso: 'PTO' }]), place, { 'ipma:LSB': 'Lisboa' });
  assert.equal(rest.length, 0);
  assert.deepEqual([w.type, w.level, w.from, w.to, w.area], ['wind', 'orange', '2026-07-01T18:00:00.000Z', '2026-07-02T06:00:00.000Z', 'Lisboa']);
  assert.throws(() => parseIpma('<html>', place), { code: 'bad_response' });
});

const spain = (areas, now = T('2026-12-27T12:00:00Z'), opts = {}) => {
  const place = { source: 'meteoalarm', country: 'ES', areas };
  return pickWarnings(parseMeteoalarm(fx('meteoalarm-spain.xml'), place, { codes: feedCodes(index, areas), lat: 42, lon: 3 }), { now, ...opts });
};

test('MeteoAlarm: only the household\'s area, the most serious first, levels and types left out', () => {
  const coast = spain(['emma:ES890']);
  assert.deepEqual(coast.map((w) => [w.type, w.level]), [['coastal', 'orange'], ['coastal', 'yellow']]);
  assert.equal(coast[0].from, '2026-12-27T09:00:00.000Z');
  assert.equal(coast[0].to, '2026-12-28T08:00:00.000Z', 'AEMET writes 07:59:59');
  assert.match(coast[0].cap, /^https:\/\/feeds\.meteoalarm\.org\//);
  assert.deepEqual(spain(['emma:ES890'], undefined, { minLevel: 'orange' }).map((w) => w.level), ['orange']);
  assert.deepEqual(spain(['emma:ES890'], undefined, { off: ['coastal'] }), []);
  assert.deepEqual(spain(['emma:ES890'], T('2026-12-30T00:00:00Z')), [], 'over');
  assert.deepEqual(spain(['emma:ES001']), []);
  assert.throws(() => parseMeteoalarm('nothing', { areas: [] }), { code: 'bad_response' });
});

test('MeteoAlarm: the text and the service come from the CAP document, in the screen\'s language', () => {
  const [w] = spain(['emma:ES890']);
  const cap = parseCap(fx('meteoalarm-spain-cap.xml'));
  assert.equal(cap.sender, 'AEMET. Agencia Estatal de Meteorología');
  const full = { ...w, texts: cap.texts, sender: cap.sender };
  assert.match(displayWarning(full, 'es').text, /^Viento del norte/);
  assert.equal(displayWarning(full, 'en').event, 'Severe coastalevent warning');
  assert.equal(displayWarning(full, 'nl').event, 'Severe coastalevent warning', 'English when there is no Dutch');
  assert.ok(!('cap' in displayWarning(full, 'es')), 'no source address for the screens');
});

test('MeteoAlarm by polygon: only the household inside it', () => {
  const place = { source: 'meteoalarm', country: 'GB', areas: ['point:GB'] };
  const at = (lat, lon) => parseMeteoalarm(fx('meteoalarm-united-kingdom.xml'), place, { lat, lon });
  assert.deepEqual(at(54.6, -3.152).map((w) => [w.type, w.area]), [['flood', 'Keswick Campsite']]);
  assert.deepEqual(at(51.5, -0.12), []);
});

test('NWS: levels from the severity, a watch one less, its own names', () => {
  const list = parseNws(fx('nws.json'), { source: 'nws', areas: ['nws:point'] });
  assert.deepEqual(list.map((w) => [w.event, w.type, w.level]), [
    ['Winter Weather Advisory', 'snow', 'yellow'], ['High Wind Watch', 'wind', 'yellow'], ['Flood Warning', 'flood', 'orange'], ['Storm Warning', 'coastal', 'orange'],
  ]);
  assert.equal(list[0].to, '2026-12-28T04:00:00.000Z', 'when the weather ends, not when the message does');
  assert.equal(nwsLevel('Extreme', 'Tornado Warning'), 'red');
  assert.equal(nwsLevel('Extreme', 'Tornado Watch'), 'orange');
  assert.equal(nwsType('Winter Storm Warning'), 'snow');
  assert.equal(nwsType('Tropical Storm Warning'), 'wind');
  assert.equal(warningTitle(list[2], 'es'), 'Flood Warning');
});

test('warnings: stretches of the same warning that touch are one', () => {
  const w = (from, to, level = 'orange') => ({ type: 'wind', level, from, to, area: 'A', texts: [], sent: null });
  const out = pickWarnings([w('2026-01-01T06:00:00.000Z', '2026-01-01T12:00:00.000Z'), w('2026-01-01T12:00:00.000Z', '2026-01-01T20:00:00.000Z'), w('2026-01-02T20:00:00.000Z', '2026-01-02T22:00:00.000Z')], { now: T('2026-01-01T07:00:00Z') });
  assert.deepEqual(out.map((x) => [x.from, x.to]), [['2026-01-01T06:00:00.000Z', '2026-01-01T20:00:00.000Z'], ['2026-01-02T20:00:00.000Z', '2026-01-02T22:00:00.000Z']]);
});

test('warnings announced: once when it starts, again only when worse, not twice after a restart', () => {
  const now = T('2026-01-01T12:00:00Z');
  const w = (level, from = '2026-01-01T11:00:00.000Z', to = '2026-01-01T20:00:00.000Z', type = 'wind') => ({ type, level, from, to });
  assert.equal(warningNotices([w('yellow')], {}, { now }).notices.length, 0);
  assert.equal(warningNotices([w('orange', '2026-01-01T15:00:00.000Z')], {}, { now }).notices.length, 0, 'not started');
  const first = warningNotices([w('orange')], {}, { now });
  assert.deepEqual(first.notices.map((n) => n.worse), [false]);
  const stored = JSON.parse(JSON.stringify(first.told));
  assert.equal(warningNotices([w('orange', undefined, '2026-01-02T02:00:00.000Z')], stored, { now: now + MIN }).notices.length, 0, 'extended');
  const red = warningNotices([w('orange'), w('red')], stored, { now: now + MIN });
  assert.deepEqual(red.notices.map((n) => [n.warning.level, n.worse]), [['red', true]]);
  assert.equal(warningNotices([w('orange')], red.told, { now: now + 2 * MIN }).notices.length, 0, 'better is no news');
  assert.equal(warningNotices([w('orange', undefined, undefined, 'rain')], stored, { now }).notices.length, 1, 'another type');
  // days later it is a new warning
  assert.equal(warningNotices([w('orange', '2026-01-05T11:00:00.000Z', '2026-01-05T20:00:00.000Z')], stored, { now: T('2026-01-05T12:00:00Z') }).notices.length, 1);
});

test('warnings at night: red at once, orange waits for the morning', () => {
  const now = T('2026-01-01T02:00:00Z');
  const w = (level) => ({ type: 'wind', level, from: '2026-01-01T01:00:00.000Z', to: '2026-01-01T12:00:00.000Z' });
  const night = warningNotices([w('orange')], {}, { now, quiet: true });
  assert.equal(night.notices.length, 0);
  assert.equal(warningNotices([w('orange')], night.told, { now: now + 6 * HOUR }).notices.length, 1);
  assert.equal(warningNotices([w('red')], {}, { now, quiet: true }).notices.length, 1);
});

test('quiet hours: across midnight, in the household\'s time zone', () => {
  const q = { from: '22:00', to: '07:30' };
  assert.equal(inQuiet(q, T('2026-07-01T21:30:00Z'), 'Europe/Lisbon'), true, '22:30 there');
  assert.equal(inQuiet(q, T('2026-07-01T20:30:00Z'), 'Europe/Lisbon'), false);
  assert.equal(inQuiet(q, T('2026-07-01T06:30:00Z'), 'Europe/Lisbon'), false, '07:30: over');
  assert.equal(inQuiet({ from: '08:00', to: '08:00' }, T('2026-07-01T07:00:00Z'), 'UTC'), false);
});

test('words of a warning', () => {
  const w = { source: 'ipma', type: 'wind', level: 'orange', from: '2026-01-01T10:00:00Z', to: '2026-01-01T18:00:00Z' };
  assert.equal(warningTitle(w, 'es'), 'Aviso naranja: viento');
  assert.equal(warningWhen(w, { now: T('2026-01-01T12:00:00Z'), tz: 'UTC', lang: 'es' }), 'Hasta las 18:00');
  assert.equal(warningWhen(w, { now: T('2026-01-01T08:00:00Z'), tz: 'UTC', lang: 'es' }), 'Desde las 10:00');
});

test('notice words: every one in every language, with the same placeholders', () => {
  const holes = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  for (const k of NOTICE_KEYS) for (const lang of ['en', 'pt', 'nl', 'da', 'pl', 'de', 'ca', 'fr', 'it']) {
    const s = noticeText(k, lang);
    assert.ok(s && s !== k, `${k} ${lang}`);
    assert.equal(holes(s), holes(noticeText(k, 'es')), `${k} ${lang}`);
    assert.ok(!/—/.test(s));
  }
});

// ---- settings

test('config.notices: nothing stored while nothing is on, only what differs after', () => {
  assert.equal(sanitizeNotices(undefined), undefined);
  assert.equal(sanitizeNotices({}), undefined);
  assert.equal(sanitizeNotices(noticesOf({})), undefined, 'the whole defaults, as the admin sends them');
  const x = noticesOf({});
  x.warnings.enabled = true;
  x.reminders.leave.origin = '  Rua  1 ';
  assert.deepEqual(sanitizeNotices(x), { warnings: { enabled: true }, reminders: { leave: { origin: 'Rua  1' } } });
});

test('config.notices: wrong values are told, deleted screens never become "every screen"', () => {
  const errs = [];
  sanitizeNotices({ quiet: { from: '25:00' }, warnings: { minLevel: 'blue', areas: ['x'] }, reminders: { minutes: [], leave: { enabled: true } } }, (p) => errs.push(p));
  assert.deepEqual(errs.sort(), ['notices.quiet.from', 'notices.reminders.leave.origin', 'notices.reminders.minutes', 'notices.warnings.areas', 'notices.warnings.minLevel']);
  const refs = { screenIds: new Set(['a']), sourceIds: new Set(['cal']) };
  assert.equal(sanitizeNotices({ reminders: { enabled: true, screenIds: ['gone'] } }, undefined, refs), undefined);
  assert.deepEqual(sanitizeNotices({ reminders: { enabled: true, screenIds: ['a', 'gone'], sourceIds: ['cal', 'old'] } }, undefined, refs), { reminders: { enabled: true, sourceIds: ['cal'], screenIds: ['a'] } });
});

// ---- air

const dayIn = (tz) => (ms) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(ms));

test('air: Lisbon in winter has pollen data but only the kinds in season; Chicago has none', () => {
  const now = T('2026-12-27T10:30:00Z');
  const lis = parseAir(fx('air-lisbon.json'), dayIn('Europe/Lisbon'), now);
  assert.equal(lis.eu, 26);
  assert.ok(['pm25', 'pm10', 'o3', 'no2', 'so2'].includes(lis.mainEu));
  assert.equal(lis.days[0].date, '2026-12-27');
  assert.ok(lis.pollen.every((p) => p.days.some((d) => d.level > 0)), 'a kind at zero is never listed');
  const us = parseAir(fx('air-chicago.json'), dayIn('America/Chicago'), now);
  assert.equal(us.pollenState, 'none');
  assert.deepEqual(us.pollen, []);
  assert.ok(us.us > 0);
});

test('air: out of season is not "zero", and a season is found', () => {
  const j = JSON.parse(fx('air-lisbon.json'));
  const zero = j.hourly.time.map(() => 0);
  for (const k of Object.keys(j.hourly)) if (k.endsWith('_pollen')) j.hourly[k] = zero;
  const now = T('2026-12-27T10:30:00Z');
  assert.equal(parseAir(JSON.stringify(j), dayIn('Europe/Lisbon'), now).pollenState, 'season');
  j.hourly.grass_pollen = zero.map(() => 60);
  const p = parseAir(JSON.stringify(j), dayIn('Europe/Lisbon'), now);
  assert.equal(p.pollenState, 'ok');
  assert.deepEqual(p.pollen.map((x) => [x.kind, x.days[0].level]), [['grass', 3]]);
  assert.throws(() => parseAir('{}', dayIn('UTC')), { code: 'bad_response' });
});

test('air: steps', () => {
  assert.deepEqual([20, 21, 80, 101].map((v) => aqiStep('eu', v)), [0, 1, 3, 5]);
  assert.deepEqual([50, 51, 201, 400].map((v) => aqiStep('us', v)), [0, 1, 4, 5]);
  assert.deepEqual([0.2, 5, 20, 50, 150].map((v) => pollenStep('grass', v)), [0, 1, 2, 3, 4]);
});

// ---- reminders

const ev = (over = {}) => ({ id: 'e1', itemId: 'e1', sourceId: 'cal', title: 'Dentista', start: '2026-05-04T15:30:00Z', end: '2026-05-04T16:00:00Z', allDay: false, ...over });
const at = T('2026-05-04T15:30:00Z');

test('reminders: once per event and time; an edited title is the same event, a new time another', () => {
  const list = remindable([ev()]);
  const opts = (now, sent = {}) => ({ minutes: [5, 15], sent, now });
  assert.deepEqual(dueReminders(list, opts(at - 20 * MIN)), { due: [], next: at - 15 * MIN });
  const r = dueReminders(list, opts(at - 15 * MIN));
  assert.deepEqual(r.due.map((d) => d.minutes), [15]);
  assert.equal(r.next, at - 5 * MIN);
  const sent = Object.fromEntries(r.due[0].keys.map((k) => [k, keyUntil(ev())]));
  assert.equal(dueReminders(list, opts(at - 14 * MIN, sent)).due.length, 0);
  assert.equal(dueReminders(remindable([ev({ title: 'Dentista (Ana)' })]), opts(at - 14 * MIN, sent)).due.length, 0, 'edited title');
  assert.equal(dueReminders(list, opts(at - 5 * MIN, sent)).due.length, 1, 'the second one');
  const moved = remindable([ev({ start: '2026-05-04T15:40:00Z' })]);
  assert.equal(dueReminders(moved, opts(at - 5 * MIN, sent)).due.length, 1, 'moved');
  assert.deepEqual(dropOld(sent, keyUntil(ev()) + 1), {});
});

test('reminders: late after a restart, but only the closest and never long after', () => {
  const list = remindable([ev()]);
  const due = (now, minutes) => dueReminders(list, { minutes, sent: {}, now }).due.map((d) => d.minutes);
  assert.deepEqual(due(at - 4 * MIN, [5, 15]), [5]);
  assert.deepEqual(due(at - 40 * MIN, [60]), [], '20 minutes late');
  assert.deepEqual(due(at - 50 * MIN, [60]), [60]);
  assert.deepEqual(due(at + MIN, [15]), [], 'already started');
  assert.deepEqual(due(at + MIN, [0]), [0]);
});

test('reminders: never all-day, hidden or of another calendar; the same event in two calendars once', () => {
  assert.deepEqual(remindable([ev({ allDay: true }), ev({ hidden: true })]), []);
  assert.deepEqual(remindable([ev()], ['other']), []);
  const two = remindable([ev(), ev({ id: 'x', itemId: 'x', sourceId: 'work', location: 'Porto' })]);
  assert.equal(two.length, 1);
  assert.deepEqual(two[0].sources, ['cal', 'work']);
  assert.equal(two[0].location, 'Porto');
});

test('reminders: the night the clock changes', () => {
  // Lisbon goes back at 01:00Z on 2026-10-25: 01:30 comes twice, and the second one is 01:30Z
  const list = remindable([ev({ start: '2026-10-25T01:30:00+00:00' })]);
  const start = T('2026-10-25T01:30:00Z');
  assert.equal(dueReminders(list, { minutes: [60], sent: {}, now: start - 61 * MIN }).due.length, 0);
  assert.equal(dueReminders(list, { minutes: [60], sent: {}, now: start - 60 * MIN }).due.length, 1);
  assert.equal(reminderWords({ title: 'X', at: new Date(start).toISOString() }, start - 60 * MIN, { lang: 'es', tz: 'Europe/Lisbon' }).body, '01:30');
});

test('reminders: words count down', () => {
  const w = (m, lang = 'es') => reminderWords({ title: 'Dentista', at: new Date(at).toISOString() }, at - m * MIN, { lang, tz: 'Europe/Lisbon' }).title;
  assert.equal(w(15), 'En 15 minutos: Dentista');
  assert.equal(w(1), 'En 1 minuto: Dentista');
  assert.match(w(0), /^Ahora/);
  assert.match(w(60), /1 hora/);
  assert.match(w(15, 'en'), /^In 15 minutes/);
  const l = reminderWords({ title: 'Dentista', at: new Date(at).toISOString(), leaveAt: new Date(at - 25 * MIN).toISOString(), tripMin: 20, traffic: true }, at - 30 * MIN, { lang: 'es', tz: 'Europe/Lisbon' });
  assert.match(l.title, /16:05/);
});

test('leave: places only, a capped number of questions, once', () => {
  assert.ok(isPlace('Clínica Sonrisa') && isPlace('Rua Augusta 10, Lisboa'));
  for (const x of ['https://meet.google.com/abc', 'Zoom', 'B2', '', null, 'Microsoft Teams Meeting']) assert.ok(!isPlace(x), String(x));
  assert.equal(destinationOf('Clínica Sonrisa', 'Lisboa'), 'Clínica Sonrisa, Lisboa');
  assert.equal(destinationOf('Rua Augusta 10', 'Lisboa'), 'Rua Augusta 10');
  const o = (now) => ({ now, marginMin: 5 });
  assert.equal(leaveAskDue(ev(), undefined, o(at - 5 * HOUR)), false);
  let trip;
  let asks = 0;
  for (let now = at - 5 * HOUR; now < at + HOUR; now += MIN) {
    if (leaveAskDue(ev(), trip, o(now))) { asks++; trip = { asks, askedAt: now, seconds: 20 * 60 }; }
  }
  assert.ok(asks >= 2 && asks <= LEAVE_ASKS_MAX, `${asks} questions`);
  assert.equal(leaveAt(ev(), trip, 5), at - 25 * MIN);
  const [e] = remindable([ev()]);
  assert.equal(leaveDue(e, trip, { ...o(at - 36 * MIN), sent: {} }), false);
  assert.equal(leaveDue(e, trip, { ...o(at - 35 * MIN), sent: {} }), true);
  assert.equal(leaveDue(e, trip, { ...o(at - 35 * MIN), sent: { [leaveKeys(e)[0]]: 1 } }), false);
});

// ---- the watch

/** Days of a TV that is on from 8 to 23 (UTC). */
function learned(days = 7) {
  const l = newLearning();
  const start = T('2026-06-01T00:00:00Z');
  for (let t = start; t < start + days * 24 * HOUR; t += MIN) { const h = new Date(t).getUTCHours(); learn(l, h >= 8 && h < 23, t, 'UTC'); }
  return l;
}
const look = (state, seen, now, over = {}) => watchLook(state, { screens: [], calendars: [], ...seen }, { now, tz: 'UTC', screenMinutes: 15, calendarMinutes: 60, isQuiet: () => false, ...over });
const tv = (offlineSince, online = false, id = 'tv') => ({ id, name: id, online, offlineSince });

test('watch: a TV that goes off at night is no problem; the same silence by day is', () => {
  const l = learned();
  assert.deepEqual(learnedHours(l), [['08:00', '23:00']]);
  assert.equal(learnedHours(learned(1)), null);
  assert.equal(normallyOn(l, T('2026-06-10T03:00:00Z'), 'UTC', false), false);
  const night = T('2026-06-10T23:00:00Z');
  const state = { learn: { tv: l } };
  for (let t = night; t < night + 9 * HOUR; t += MIN) assert.deepEqual(look(state, { screens: [tv(night)] }, t), [], new Date(t).toISOString());
  // it does not come on in the morning: told once it has been missing 15 minutes of its hours
  let told = null;
  for (let t = night + 9 * HOUR; t < night + 12 * HOUR; t += MIN) for (const m of look(state, { screens: [tv(night)] }, t)) { assert.equal(told, null, 'once'); told = t; }
  assert.ok(told >= T('2026-06-11T08:15:00Z') && told <= T('2026-06-11T09:00:00Z'), String(told && new Date(told).toISOString()));
});

test('watch: one message for several screens, back after two minutes, no storm when it comes and goes', () => {
  const state = {};
  const t0 = T('2026-06-10T12:00:00Z');
  const o = { hours: 'always' };
  const run = (from, to, list) => { const out = []; for (let t = from; t < to; t += MIN) out.push(...look(state, { screens: list }, t, o)); return out; };
  const down = run(t0, t0 + 30 * MIN, [tv(t0), tv(t0 + MIN, false, 'kitchen')]);
  assert.deepEqual(down.map((m) => [m.kind, m.subjects.map((s) => s.id)]), [['problem', ['tv', 'kitchen']]]);
  assert.equal(watchWords(down[0], { lang: 'es', tz: 'UTC', now: t0 + 20 * MIN }).title.includes('tv, kitchen'), true);
  const back = run(t0 + 30 * MIN, t0 + 40 * MIN, [tv(0, true), tv(0, true, 'kitchen')]);
  assert.deepEqual(back.map((m) => [m.kind, m.subjects.length]), [['recovered', 2]]);
  // away again at once: nothing for an hour after the last message about it
  const again = t0 + 40 * MIN;
  assert.deepEqual(run(again, t0 + 60 * MIN, [tv(again), tv(0, true, 'kitchen')]), []);
  assert.equal(run(t0 + 60 * MIN, t0 + 120 * MIN, [tv(again), tv(0, true, 'kitchen')]).length, 1);
});

test('watch: calendars; the quiet hours hold a message until they end', () => {
  const state = {};
  const t0 = T('2026-06-10T01:00:00Z');
  const isQuiet = (t) => new Date(t).getUTCHours() < 7;
  const seen = { calendars: [{ id: 'c', name: 'Trabajo', ok: false, failingSince: t0 }] };
  const out = [];
  for (let t = t0; t < t0 + 8 * HOUR; t += MIN) out.push(...look(state, seen, t, { isQuiet }).map((m) => [m.kind, new Date(t).toISOString().slice(11, 16)]));
  assert.deepEqual(out, [['problem', '07:00']]);
  // solved during the night before anybody was told: nothing at all
  const s2 = {};
  look(s2, seen, t0 + 2 * HOUR, { isQuiet });
  assert.deepEqual(look(s2, { calendars: [{ id: 'c', name: 'Trabajo', ok: true, failingSince: 0 }] }, t0 + 8 * HOUR, { isQuiet }), []);
});

test('watch: retries are few and then stop; webhook addresses', () => {
  let job = { tries: 0 };
  let n = 0;
  while ((job = afterFailure(job, 0))) n++;
  assert.equal(n, RETRY_AFTER_MS.length);
  assert.equal(webhookUrlError('https://ntfy.example/x'), null);
  for (const u of ['ftp://x.y/', 'javascript:alert(1)', 'https://user:pw@x.y/', '', 5, 'x']) assert.ok(webhookUrlError(u), String(u));
});
