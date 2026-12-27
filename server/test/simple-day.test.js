// What the Simple day layout says: the next thing as a plain sentence with who, how long until it, the part of the day
// and the date in words, in every language and in the time zone of the screen.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';

let sd, model;
before(async () => {
  [sd, model] = await loadWebModules('/web/display/simpleDay.ts', '/web/display/eventModel.ts');
});

const LANGS = ['es', 'en', 'pt', 'nl', 'da', 'pl', 'de', 'ca', 'fr', 'it'];
const TZ = 'Europe/Madrid';
const NOW = '2026-10-15T13:42:00Z'; // Thursday, 15:42 in Madrid
let n = 0;
const ev = (title, start, end, extra = {}) => ({ id: `e${++n}`, sourceId: 'cal', title, start, end, allDay: false, color: '#fff', emoji: '', kind: 'ical', ...extra });
const day = (title, from, to, extra) => ev(title, from, to, { allDay: true, ...extra });
const say = (list, { now = NOW, lang = 'en', tz = TZ, format24 = true, who } = {}) =>
  sd.plainDay(list && model.normalizeEvents(list, tz), new Date(now), { lang, tz, format24, who });

test('the next thing of today, with who, in every language', () => {
  const dentist = ev('🦷 Dentist', '2026-10-15T15:30:00Z', '2026-10-15T16:00:00Z');
  const past = ev('Lunch', '2026-10-15T11:00:00Z', '2026-10-15T12:00:00Z');
  const expected = {
    es: ['A las 17:30, Dentist, con Ana.', 'Dentro de 1 hora y 50 minutos.'],
    en: ['At 17:30, Dentist, with Ana.', 'In 1 hour and 50 minutes.'],
    pt: ['Às 17:30, Dentist, com Ana.', 'Daqui a 1 hora e 50 minutos.'],
    nl: ['Om 17:30 uur, Dentist, met Ana.', 'Over 1 uur en 50 minuten.'],
    da: ['Klokken 17:30, Dentist, med Ana.', 'Om 1 time og 50 minutter.'],
    pl: ['O godzinie 17:30, Dentist. Będzie Ana.', 'Za 1 godzinę i 50 minut.'],
    de: ['Um 17:30 Uhr, Dentist, mit Ana.', 'In 1 Stunde und 50 Minuten.'],
    ca: ['A les 17:30, Dentist, amb Ana.', "D'aquí a 1 hora i 50 minuts."],
    fr: ['À 17:30, Dentist, avec Ana.', 'Dans 1 heure et 50 minutes.'],
    it: ['Alle 17:30, Dentist, con Ana.', 'Tra 1 ora e 50 minuti.'],
  };
  for (const lang of LANGS) {
    const d = say([dentist, past], { lang, who: () => 'Ana' });
    assert.deepEqual([d.main, d.sub], expected[lang], lang);
  }
});

test('durations: one and many, rounded as people say them, and the three Polish forms', () => {
  const min = 60_000;
  const en = [[7, '7 minutes'], [23, '25 minutes'], [60, '1 hour'], [61, '1 hour'], [90, '1 hour and 30 minutes'], [200, '3 hours'], [290, '5 hours']];
  for (const [m, words] of en) assert.equal(sd.durationWords('en', m * min), words);
  assert.equal(sd.durationWords('en', 20_000), '1 minute');
  assert.equal(sd.durationWords('pl', min), '1 minutę');
  assert.equal(sd.durationWords('pl', 3 * min), '3 minuty');
  assert.equal(sd.durationWords('pl', 7 * min), '7 minut');
  assert.equal(sd.durationWords('pl', 15 * min), '15 minut');
  assert.equal(sd.durationWords('pl', 120 * min), '2 godziny');
  assert.equal(sd.durationWords('pl', 300 * min), '5 godzin');
  assert.equal(sd.durationWords('es', 60 * min), '1 hora');
  assert.equal(sd.durationWords('de', 120 * min), '2 Stunden');
});

test('"a la una": one o\'clock is singular where the language says so, in 24 h and in 12 h', () => {
  const one = [ev('Comer', '2026-10-15T11:15:00Z', '2026-10-15T12:00:00Z')];
  const morning = '2026-10-15T09:00:00Z';
  assert.equal(say(one, { now: morning, lang: 'es' }).main, 'A las 13:15, Comer.');
  assert.equal(say(one, { now: morning, lang: 'es', format24: false }).main.startsWith('A la 1:15'), true);
  assert.equal(say(one, { now: morning, lang: 'pt', format24: false }).main.startsWith('À 1:15'), true);
});

test('12 h times say the part of the day', () => {
  const at = (iso) => [ev('Walk', iso, new Date(Date.parse(iso) + 3600_000).toISOString())];
  const main = (iso, now) => say(at(iso), { now, format24: false }).main;
  assert.match(main('2026-10-15T07:30:00Z', '2026-10-15T06:00:00Z'), /^At 9:30 in the morning, Walk\.$/);
  assert.match(main('2026-10-15T15:30:00Z', NOW), /^At 5:30 in the afternoon, Walk\.$/);
  assert.match(main('2026-10-15T17:30:00Z', NOW), /^At 7:30 in the evening, Walk\.$/);
});

test('the time zone of the screen decides the hour, today and tomorrow', () => {
  const call = [ev('Call', '2026-10-15T22:30:00Z', '2026-10-15T23:00:00Z')];
  assert.equal(say(call, { now: '2026-10-15T14:00:00Z', tz: 'America/New_York' }).main, 'At 18:30, Call.');
  const madrid = say(call, { now: '2026-10-15T14:00:00Z' });
  assert.equal(madrid.main, 'Nothing planned for today.');
  assert.equal(madrid.sub, 'Tomorrow at 0:30, Call.');
  // the day the clocks go back (25 October 2026 in Madrid): hours really left, not the difference of the two clocks
  const early = say([ev('Train', '2026-10-25T07:00:00Z', '2026-10-25T08:00:00Z')], { now: '2026-10-25T05:00:00Z' });
  assert.deepEqual([early.main, early.sub], ['At 8:00, Train.', 'In 2 hours.']);
});

test('something on now: said as now, until when; an event without an end lasts a little', () => {
  const lunch = ev('Lunch', '2026-10-15T13:00:00Z', '2026-10-15T14:30:00Z');
  const later = ev('Bridge', '2026-10-15T16:00:00Z', '2026-10-15T17:00:00Z');
  const d = say([lunch, later]);
  assert.deepEqual([d.main, d.sub, d.also], ['Now: Lunch.', 'Until 16:30.', ['At 18:00, Bridge.']]);
  const noEnd = (min) => say([ev('Pill', new Date(Date.parse(NOW) - min * 60_000).toISOString(), '')]);
  assert.equal(noEnd(5).main, 'Now: Pill.');
  assert.equal(noEnd(20).main, 'Nothing else today.');
});

test('two things at the same time are said together', () => {
  const at = ['2026-10-15T15:00:00Z', '2026-10-15T16:00:00Z'];
  const d = say([ev('Music', ...at), ev('Swimming', ...at)]);
  assert.equal(d.main, 'At 17:00, Music and Swimming.');
  assert.deepEqual(d.also, []);
});

test('all-day things: today when nothing has an hour, else among the others; a birthday is said as one', () => {
  const trip = day('School trip', '2026-10-15', '2026-10-16');
  const elena = day('🎂 Elena', '2026-10-15', '2026-10-16', { kind: 'birthdays' });
  assert.equal(say([trip]).main, 'Today: School trip.');
  assert.equal(say([elena]).main, "Today: Elena's birthday.");
  assert.equal(say([elena], { lang: 'es' }).main, 'Hoy: Cumpleaños de Elena.');
  const d = say([trip, ev('Dentist', '2026-10-15T15:30:00Z', '2026-10-15T16:00:00Z')]);
  assert.deepEqual([d.main, d.also], ['At 17:30, Dentist.', ['School trip.']]);
  // yesterday's is over
  assert.equal(say([day('Fair', '2026-10-14', '2026-10-15')]).main, 'Nothing planned for today.');
});

test('nothing left today is told apart from an empty day and from events that have not come', () => {
  const past = ev('Lunch', '2026-10-15T11:00:00Z', '2026-10-15T12:00:00Z');
  const tomorrow = ev('Market', '2026-10-16T08:00:00Z', '2026-10-16T09:00:00Z');
  const left = say([past, tomorrow]);
  assert.deepEqual([left.main, left.sub], ['Nothing else today.', 'Tomorrow at 10:00, Market.']);
  assert.equal(say([]).main, 'Nothing planned for today.');
  const unknown = say(null);
  assert.deepEqual([unknown.main, unknown.sub], ['', '']);
  const seen = new Set(LANGS.map((lang) => say([past], { lang }).main));
  assert.equal(seen.size >= 7, true, [...seen].join(' / '));
  for (const s of seen) assert.match(s, /\.$/);
});

test('night says it is night, and what is next without counting the hours', () => {
  const morning = ev('Doctor', '2026-10-16T08:00:00Z', '2026-10-16T09:00:00Z');
  const late = say([morning], { now: '2026-10-15T21:30:00Z' });
  assert.deepEqual([late.night, late.main, late.sub], [true, 'It is night time.', 'Tomorrow at 10:00, Doctor.']);
  const small = say([morning], { now: '2026-10-16T01:00:00Z' });
  assert.deepEqual([small.main, small.sub], ['It is night time.', 'Today at 10:00, Doctor.']);
  assert.equal(say([morning], { now: '2026-10-16T04:30:00Z' }).night, false);
});

test('at most three other things, and how many more there are', () => {
  const list = [16, 17, 18, 19, 20].map((h) => ev(`Thing ${h}`, `2026-10-15T${h - 2}:00:00Z`, `2026-10-15T${h - 2}:30:00Z`));
  const d = say(list);
  assert.equal(d.main, 'At 16:00, Thing 16.');
  assert.equal(d.also.length, 3);
  assert.equal(d.more, 1);
});

test('who: not twice when the title has the name, and never for a private event', () => {
  const at = ['2026-10-15T15:00:00Z', '2026-10-15T16:00:00Z'];
  assert.equal(say([ev('Ana to the doctor', ...at)], { who: () => 'Ana' }).main, 'At 17:00, Ana to the doctor.');
  assert.equal(say([ev('Busy', ...at, { busy: true })], { who: () => 'Ana' }).main, 'At 17:00, Busy.');
});

test('the date has its month in words and no zero in front, and the part of the day follows the hour', () => {
  for (const lang of LANGS) {
    const words = sd.dateWords(lang, '2026-03-05');
    assert.match(words, /\b5\b/, `${lang}: ${words}`);
    assert.match(words, /2026/);
    assert.match(words, /\p{L}{4,}/u, `${lang}: ${words}`);
    assert.doesNotMatch(words, /[{}]|0[35]/, `${lang}: ${words}`);
    for (let h = 0; h < 24; h++) assert.ok(sd.partWord(lang, h).length > 2, `${lang} ${h}`);
  }
  assert.equal(sd.dateWords('en', '2026-03-05', 'weekday_month_d'), 'March 5, 2026');
  assert.equal(sd.dateWords('en', '2026-03-05', 'weekday_d_month'), '5 March 2026');
  assert.deepEqual([3, 9, 15, 19, 21, 23].map((h) => sd.dayPart('en', h)), ['night', 'morning', 'afternoon', 'evening', 'evening', 'night']);
  // people say "las siete de la tarde"
  assert.equal(sd.dayPart('es', 19), 'afternoon');
});

test('French and Italian: the first of the month, "all\'1:15", names with a vowel, the space before the colon', () => {
  assert.equal(sd.dateWords('fr', '2026-11-01'), '1er novembre 2026');
  assert.equal(sd.dateWords('fr', '2026-11-02'), '2 novembre 2026');
  assert.equal(sd.dateWords('it', '2026-11-01'), '1 novembre 2026');
  const one = [ev('Pranzo', '2026-10-15T11:15:00Z', '2026-10-15T12:00:00Z')];
  assert.equal(say(one, { now: '2026-10-15T09:00:00Z', lang: 'it', format24: false }).main, 'All’1:15 del pomeriggio, Pranzo.');
  assert.equal(say(one, { now: '2026-10-15T09:00:00Z', lang: 'fr', format24: false }).main, 'À 1:15 de l’après-midi, Pranzo.');
  const now = [ev('Dentiste', '2026-10-15T13:30:00Z', '2026-10-15T14:30:00Z')];
  assert.deepEqual([say(now, { lang: 'fr' }).main, say(now, { lang: 'fr' }).sub], ['En ce moment\u00a0: Dentiste.', 'Jusqu’à 16:30.']);
  assert.equal(say(now, { lang: 'it' }).main, 'Adesso: Dentiste.');
  const bday = (name) => [day(name, '2026-10-15', '2026-10-16', { kind: 'birthdays' })];
  assert.equal(say(bday('Anna'), { lang: 'fr' }).main, 'Aujourd’hui\u00a0: Anniversaire d’Anna.');
  assert.equal(say(bday('Léa'), { lang: 'fr' }).main, 'Aujourd’hui\u00a0: Anniversaire de Léa.');
  assert.equal(say(bday('Anna'), { lang: 'it' }).main, 'Oggi: Compleanno di Anna.');
});
