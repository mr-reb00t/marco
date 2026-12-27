// The household cards, the pure part: the moon against known dates, the guest wifi's code read back with a decoder of
// its own, which bin goes out when, the drawings on a note and their limits, the shifts and the school timetable.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moonAt, moonPath, nextMoonPhase } from '../core/moon.js';
import { putWifiPassword, wifiAnswer, wifiText } from '../core/wifiCore.js';
import { encodeQr, qrSvgOf, unpackQr } from '../core/qr.js';
import { binDates, binReminder, comingBins, sanitizeBins } from '../core/binsCore.js';
import { MAX_STROKES, drawOnNote, editNote, newNote, packPoints, sanitizeNote, unpackPoints } from '../core/notesCore.js';
import { homeTonight, sanitizeShifts, shiftEvents, shiftOn, shiftStrips } from '../core/shiftsCore.js';
import { bringOn, holidaysOf, lessonsOn, sanitizeTimetable } from '../core/timetableCore.js';
import { decodeQr, modulesOfSvg } from './qrDecode.js';

const scan = (packed) => decodeQr(modulesOfSvg(qrSvgOf(unpackQr(packed))));

// ---------------------------------------------------------------- Luna

test('moon: the published times of new, half and full moons, to the minute or two', () => {
  // UTC times of the almanacs
  const known = [
    ['2024-04-08T18:21Z', 0], ['2025-03-14T06:55Z', 2], ['2025-09-07T18:09Z', 2], ['2026-08-12T17:37Z', 0], ['2026-03-03T11:38Z', 2], ['2000-01-06T18:14Z', 0], ['1999-08-11T11:09Z', 0],
  ];
  for (const [at, q] of known) {
    const t = Date.parse(at);
    const got = nextMoonPhase(new Date(t - 5 * 86_400_000), q).getTime();
    assert.ok(Math.abs(got - t) < 2 * 60_000, `${at}: ${new Date(got).toISOString()}`);
  }
});

test('moon: a named phase holds its whole local day, and what follows is in the future', () => {
  // full moon of 2025-09-07 18:09 UTC: already the 8th in Tokyo
  assert.equal(moonAt(new Date('2025-09-07T06:00Z'), 'Europe/Madrid').name, 'full');
  assert.equal(moonAt(new Date('2025-09-07T06:00Z'), 'Asia/Tokyo').name, 'waxingGibbous');
  assert.equal(moonAt(new Date('2025-09-08T03:00Z'), 'Asia/Tokyo').name, 'full');
  const m = moonAt(new Date('2025-09-09T12:00Z'));
  assert.equal(m.name, 'waningGibbous');
  assert.ok(m.fullAt > new Date('2025-10-01') && m.newAt > new Date('2025-09-15') && m.newAt < m.fullAt);
  assert.ok(moonAt(new Date('2025-09-07T18:09Z')).lit > 0.995);
  assert.ok(moonAt(new Date('2026-08-12T17:37Z')).lit < 0.005);
});

/** Whether the lit part takes the right or the left half of the disc more (area of the path's outline). */
function litSide(d) {
  const arcs = [...d.matchAll(/A([\d.]+) ([\d.]+) 0 0 ([01]) 0 (-?[\d.]+)/g)].map((m) => ({ rx: Number(m[1]), sweep: Number(m[3]), down: Number(m[4]) > 0 }));
  // each half ellipse reaches rx to the right when it is walked down clockwise or up counter-clockwise
  const reach = arcs.map((a) => (a.sweep === (a.down ? 1 : 0) ? a.rx : -a.rx));
  return { mid: (reach[0] + reach[1]) / 2, wide: Math.abs(reach[0] - reach[1]) / 2 };
}
test('moon: a growing moon is lit on the right in the north and on the left in the south, as wide as it is lit', () => {
  for (const [phase, lit] of [[0.125, 0.146], [0.25, 0.5], [0.375, 0.854], [0.625, 0.854], [0.875, 0.146]]) {
    const north = litSide(moonPath(phase, 100));
    const south = litSide(moonPath(phase, 100, true));
    assert.ok(phase < 0.5 ? north.mid > 0 : north.mid < 0, `north at ${phase}`);
    assert.equal(Math.sign(south.mid), -Math.sign(north.mid));
    assert.ok(Math.abs(north.wide / 100 - lit) < 0.01, `${phase}: ${north.wide}`);
  }
});

// ---------------------------------------------------------------- Wifi de invitados

test('wifi: the code a phone reads is the network, with its special characters escaped', () => {
  const cases = [
    [{ ssid: 'Casa Invitados', password: 'girasol-2026' }, 'WIFI:T:WPA;S:Casa Invitados;P:girasol-2026;;'],
    [{ ssid: 'Mi;Red:"5G",a\\b', password: 'a;b:c,d"e\\f' }, 'WIFI:T:WPA;S:Mi\\;Red\\:\\"5G\\"\\,a\\\\b;P:a\\;b\\:c\\,d\\"e\\\\f;;'],
    [{ ssid: 'Peñón', password: '12345678', security: 'wpa3' }, 'WIFI:T:WPA;R:1;S:Peñón;P:12345678;;'],
    [{ ssid: 'Oculta', password: 'contrasena', hidden: true }, 'WIFI:T:WPA;S:Oculta;P:contrasena;H:true;;'],
    [{ ssid: 'Bar', security: 'open' }, 'WIFI:T:nopass;S:Bar;;'],
  ];
  for (const [w, text] of cases) {
    assert.equal(wifiText(w), text);
    const { qr } = wifiAnswer({ security: 'wpa', ...w }, w.password ? [{ ssid: w.ssid, password: w.password }] : []);
    assert.equal(scan(qr), text);
  }
  // the longest a network can be: 32 bytes and 63 characters, all of them escaped
  const worst = { ssid: ';'.repeat(32), password: '\\'.repeat(63) };
  assert.equal(decodeQr(modulesOfSvg(qrSvgOf(encodeQr(wifiText(worst))))), wifiText(worst));
});

test('wifi: no code without the password of that very network, and the password only when the card shows it', () => {
  const saved = putWifiPassword([], 'Casa', 'girasol-2026');
  assert.deepEqual(wifiAnswer({ ssid: 'Casa 2', security: 'wpa' }, saved), { off: 'password' });
  assert.deepEqual(wifiAnswer({ ssid: '', security: 'wpa' }, saved), { off: 'ssid' });
  assert.deepEqual(Object.keys(wifiAnswer({ ssid: 'Casa', security: 'wpa' }, saved)), ['qr']);
  assert.equal(wifiAnswer({ ssid: 'Casa', security: 'wpa', showPassword: true }, saved).password, 'girasol-2026');
  assert.deepEqual(wifiAnswer({ ssid: 'Casa', security: 'wpa', guestsOnly: true }, saved), { off: 'guests' });
  assert.ok(wifiAnswer({ ssid: 'Casa', security: 'wpa', guestsOnly: true }, saved, { isPrivate: true }).qr);
  assert.deepEqual(putWifiPassword(saved, 'Casa', ''), []);
});

// ---------------------------------------------------------------- Basura

const bins = (items, more = {}) => {
  const errors = [];
  const value = sanitizeBins({ when: 'eve', items, ...more }, (p, m) => errors.push(`${p}: ${m}`));
  return { value, errors };
};
const days = (id, d, every = 1, from) => ({ id, name: id.slice(3), color: '#f5c518', icon: '', rule: { type: 'days', days: d, every, ...(from ? { from } : {}) } });

test('bins: fixed days, every other week from a date across a year and a clock change', () => {
  const { value } = bins([days('bn_yellow', [2, 5]), days('bn_paper1', [3], 2, '2026-12-23')]);
  // 2026-12-22 is a Tuesday
  assert.deepEqual(binDates(value, '2026-12-22', 17).map((d) => `${d.date} ${d.ids.join('+')}`), [
    '2026-12-22 bn_yellow', '2026-12-23 bn_paper1', '2026-12-25 bn_yellow', '2026-12-29 bn_yellow', '2027-01-01 bn_yellow', '2027-01-05 bn_yellow', '2027-01-06 bn_paper1',
  ]);
  // before its first week it does not go out, and the fortnight holds over the change to summer time
  assert.deepEqual(binDates(bins([days('bn_paper1', [3], 2, '2027-03-24')]).value, '2027-03-08', 32).map((d) => d.date), ['2027-03-24', '2027-04-07']);
});

test('bins: from the events of a calendar with one of its words, whatever accents or capitals', () => {
  const rule = { type: 'events', sourceIds: ['c_town'], words: ['organico'] };
  const { value, errors } = bins([{ id: 'bn_green1', name: 'Orgánico', color: '#8d5a34', icon: '🍎', rule }]);
  assert.deepEqual(errors, []);
  const ev = (sourceId, title, start, end = start) => ({ sourceId, title, start, end, allDay: true });
  const events = [ev('c_town', 'Recogida ORGÁNICO', '2026-10-16'), ev('c_other', 'Orgánico', '2026-10-17'), ev('c_town', 'Vidrio', '2026-10-18')];
  assert.deepEqual(binDates(value, '2026-10-15', 7, events), [{ date: '2026-10-16', ids: ['bn_green1'] }]);
});

test('bins: "tonight" is the evening before the collection, or that evening', () => {
  const dates = [{ date: '2026-10-15', ids: ['a'] }, { date: '2026-10-16', ids: ['b'] }, { date: '2026-10-20', ids: ['c'] }];
  const say = (when, hhmm) => comingBins(when, dates, '2026-10-15', hhmm).map((d) => `${d.ids[0]} ${d.say}`);
  assert.deepEqual(say('eve', '08:00'), ['a today', 'b tonight', 'c day']);
  // the lorry has been: this morning's is gone
  assert.deepEqual(say('eve', '13:00'), ['b tonight', 'c day']);
  assert.deepEqual(say('day', '13:00'), ['a tonight', 'b tomorrow', 'c day']);
});

test('bins: the reminder goes once, at its hour or a little late, with what goes out that evening', () => {
  const at = (when, today, hhmm, last = '') => {
    const { value } = bins([days('bn_yellow', [5]), days('bn_paper1', [5])], { when, remind: { on: true, at: '20:30', sound: false, screenIds: [] } });
    return binReminder(value, { today, hhmm, last })?.map((b) => b.id) ?? null;
  };
  // 2026-10-15 is a Thursday
  assert.equal(at('eve', '2026-10-15', '20:29'), null);
  assert.deepEqual(at('eve', '2026-10-15', '20:30'), ['bn_yellow', 'bn_paper1']);
  assert.deepEqual(at('eve', '2026-10-15', '21:45'), ['bn_yellow', 'bn_paper1']);
  assert.equal(at('eve', '2026-10-15', '23:50'), null);
  assert.equal(at('eve', '2026-10-15', '20:31', '2026-10-15'), null);
  assert.equal(at('eve', '2026-10-16', '20:30'), null);
  assert.deepEqual(at('day', '2026-10-16', '20:30'), ['bn_yellow', 'bn_paper1']);
});

test('bins: what is missing is said by its place', () => {
  const { errors } = bins([{ ...days('bn_yellow', []), name: '' }, { ...days('bn_paper1', [1], 2) }, { id: 'bn_green1', name: 'x', color: 'red', rule: { type: 'events', sourceIds: [], words: [] } }]);
  assert.deepEqual(errors.map((e) => e.split(':')[0]), ['bins.items[0].name', 'bins.items[0].rule.days', 'bins.items[1].rule.from', 'bins.items[2].color', 'bins.items[2].rule.words']);
});

// ---------------------------------------------------------------- Nota

const line = (n = 40, x0 = 100) => packPoints(Array.from({ length: n }, (_, i) => [x0 + i * 7, 200 + Math.round(60 * Math.sin(i))]).flat());
const add = (over = {}) => ({ do: 'add', c: 1, w: 1, d: line(), sheet: [1000, 600], ...over });

test('notes: a line comes back point by point, in a few characters each', () => {
  const pts = Array.from({ length: 300 }, (_, i) => [500 + Math.round(400 * Math.cos(i / 20)), 300 + Math.round(250 * Math.sin(i / 13))]).flat();
  const d = packPoints(pts);
  assert.deepEqual(unpackPoints(d), pts);
  assert.ok(d.length < pts.length * 1.6, `${d.length} for ${pts.length}`);
  for (const bad of ['', '<svg>', 'a"b', '~', packPoints([1, 2, 3]).slice(0, -1) + '~', packPoints([5000, 1])]) assert.equal(unpackPoints(bad), null, bad);
});

test('notes: draw, undo one line, clear; the text stays and a changed sheet is refused', () => {
  let note = newNote({ name: 'Cocina', text: 'Hola' });
  const one = drawOnNote(note, add());
  const two = drawOnNote(one.note, add({ c: 0 }));
  assert.equal(two.note.strokes.length, 2);
  assert.ok(two.note.rev > note.rev);
  // this finger's own line, not the last one
  assert.deepEqual(drawOnNote(two.note, { do: 'undo', id: one.id }).note.strokes.map((s) => s.id), [two.id]);
  assert.equal(drawOnNote(two.note, add({ sheet: [600, 1000] })).error, 'stale');
  note = drawOnNote(two.note, { do: 'clear' }).note;
  assert.deepEqual([note.text, note.strokes, note.w], ['Hola', [], 0]);
  // an empty sheet takes any shape again
  assert.ok(drawOnNote(note, add({ sheet: [600, 1000] })).id);
  assert.deepEqual(editNote(two.note, { text: 'Otra' }).strokes, two.note.strokes);
});

test('notes: nothing but known colours, sizes and points gets in, and a note has a limit', () => {
  const note = newNote({ text: 'x' });
  for (const op of [null, {}, { do: 'add' }, add({ c: 9 }), add({ c: '#fff' }), add({ w: -1 }), add({ d: '"><script>' }), add({ sheet: [50000, 1] }), add({ sheet: 'x' }), add({ d: 'a'.repeat(7000) })]) assert.equal(drawOnNote(note, op).error, 'bad_op', JSON.stringify(op)?.slice(0, 60));
  let full = note;
  let n = 0;
  for (; n <= MAX_STROKES; n++) {
    const r = drawOnNote(full, add({ d: line(80) }));
    if (r.error) {
      assert.equal(r.error, 'full');
      break;
    }
    full = r.note;
  }
  assert.ok(n > 100 && n <= MAX_STROKES, `${n} lines`);
  assert.ok(JSON.stringify(full).length < 90_000);
  // a file from elsewhere: the same rules
  const dirty = sanitizeNote({ ...full, text: 'a'.repeat(5000), strokes: [...full.strokes.slice(0, 2), { id: 'k_x', c: 1, w: 1, d: '<b>' }, { c: 1 }] });
  assert.deepEqual([dirty.text.length, dirty.strokes.length], [600, 2]);
  assert.equal(sanitizeNote({ id: '../x', strokes: [] }), null);
});

// ---------------------------------------------------------------- Turnos

const TYPES = [
  { id: 'st_early', name: 'Mañana', code: '', color: '#f5a524', from: '07:00', to: '15:00' }, { id: 'st_late0', name: 'Tarde', code: '', color: '#3b82f6', from: '15:00', to: '23:00' },
  { id: 'st_night', name: 'Noche', code: '', color: '#6d5bd0', from: '23:00', to: '07:00' }, { id: 'st_leave', name: 'Vacaciones', code: 'VAC', color: '#30a46c', from: '', to: '' },
];
const family = (over = {}) => ({
  datetime: { timezone: 'Europe/Madrid' },
  family: {
    enabled: true, members: [{ id: 'm_ana', name: 'Ana', color: '#ff8fab' }, { id: 'm_luis', name: 'Luis', color: '#7cc6fe' }],
    shifts: sanitizeShifts({ types: TYPES, people: [{ memberId: 'm_ana', start: '2026-10-12', pattern: ['st_early', 'st_night', null], days: { '2026-10-13': 'st_leave', '2026-10-14': 'st_late0' } }], ...over }),
  },
});

test('shifts: the cycle repeats from its first day and a day painted by hand wins', () => {
  const ana = family().family.shifts.people[0];
  assert.deepEqual(['2026-10-11', '2026-10-12', '2026-10-13', '2026-10-14', '2026-10-15', '2026-10-16', '2026-10-17'].map((d) => shiftOn(ana, d)), [null, 'st_early', 'st_leave', 'st_late0', 'st_early', 'st_night', null]);
  // hundreds of cycles later, over both clock changes
  assert.equal(shiftOn(ana, '2028-02-29'), ['st_early', 'st_night', null][((Date.UTC(2028, 1, 29) - Date.UTC(2026, 9, 12)) / 86_400_000) % 3]);
});

test('shifts: who is home tonight', () => {
  const on = (map) => homeTonight((d) => map[d], (id) => TYPES.find((t) => t.id === id), '2026-10-15');
  assert.deepEqual(on({}), { state: 'home' });
  assert.deepEqual(on({ '2026-10-15': 'st_early' }), { state: 'home' });
  assert.equal(on({ '2026-10-15': 'st_night' }).state, 'away');
  assert.deepEqual([on({ '2026-10-15': 'st_late0' }).state, on({ '2026-10-15': 'st_late0' }).at], ['late', '23:00']);
  // last night's shift ended this morning; holidays are no work
  assert.equal(on({ '2026-10-14': 'st_night' }).state, 'home');
  assert.equal(on({ '2026-10-15': 'st_leave' }).state, 'home');
});

test('shifts in the calendars: marks or events, only the way that was chosen and only the people of the screen', () => {
  const strip = family({ calendar: 'strip' });
  assert.deepEqual(shiftStrips(strip, {}, '2026-10-12', '2026-10-13'), {
    '2026-10-12': [{ t: 'M', c: '#f5a524', m: '#ff8fab', n: 'Ana, Mañana' }], '2026-10-13': [{ t: 'VAC', c: '#30a46c', m: '#ff8fab', n: 'Ana, Vacaciones' }],
  });
  assert.deepEqual(shiftStrips(strip, { family: { memberIds: ['m_luis'] } }, '2026-10-12', '2026-10-13'), {});
  assert.equal(shiftStrips(family(), {}, '2026-10-12', '2026-10-13'), null);
  assert.deepEqual(shiftEvents(strip, '2026-10-12', '2026-10-20', 'Europe/Madrid'), []);
  const evs = shiftEvents(family({ calendar: 'events' }), '2026-10-13', '2026-10-17', 'Europe/Madrid');
  const night = evs.find((e) => /Noche/.test(e.title));
  assert.match(night.title, /Ana/);
  assert.equal(new Date(night.end) - new Date(night.start), 8 * 3600_000);
  assert.equal(evs.find((e) => /Vacaciones/.test(e.title)).allDay, true);
});

// ---------------------------------------------------------------- Horario del cole

const school = (over = {}) => sanitizeTimetable({
  subjects: [{ id: 'sj_maths', name: 'Mates', emoji: '➗', color: '#3b82f6', bring: '' }, { id: 'sj_sport', name: 'Gimnasia', emoji: '🤸', color: '#f5a524', bring: 'Ropa de deporte' }],
  kids: [{ memberId: 'm_ana', days: { 1: [{ s: 'sj_sport', from: '10:00', to: '11:00' }, { s: 'sj_maths', from: '09:00', to: '10:00' }], 2: [{ s: 'sj_sport', from: '09:00', to: '10:00', bring: 'Bañador' }, { s: 'sj_sport', from: '16:00', to: '17:00', bring: 'bañador' }] } }],
  ...over,
});

test('timetable: a day in order, what to bring once, and nothing on a day off', () => {
  const tt = school({ holidays: { ranges: [{ from: '2026-10-12', to: '2026-10-12', name: 'Puente' }], sourceIds: ['c_town'], words: ['no lectivo'] } });
  const kid = tt.kids[0];
  // Mondays 5 and 12 October 2026
  assert.deepEqual(lessonsOn(kid, '2026-10-05').map((l) => l.s), ['sj_maths', 'sj_sport']);
  assert.deepEqual(bringOn(kid, '2026-10-05', tt.subjects), [{ text: 'Ropa de deporte', emoji: '🤸' }]);
  assert.deepEqual(bringOn(kid, '2026-10-06', tt.subjects).map((x) => x.text), ['Bañador']);
  const ev = (title, start, end) => ({ sourceId: 'c_town', title, start, end, allDay: true });
  const off = holidaysOf(tt, '2026-10-05', 14, [ev('Día NO LECTIVO', '2026-10-06', '2026-10-06'), ev('Excursión', '2026-10-13', '2026-10-13')]);
  assert.deepEqual(off, { '2026-10-06': 'Día NO LECTIVO', '2026-10-12': 'Puente' });
  assert.deepEqual(lessonsOn(kid, '2026-10-12', off), []);
  assert.deepEqual(bringOn(kid, '2026-10-06', tt.subjects, off), []);
  assert.equal(lessonsOn(kid, '2026-10-13', off).length, 2);
});

test('timetable: a lesson that ends before it starts is said by its place and left out', () => {
  const errors = [];
  const tt = sanitizeTimetable({ subjects: school().subjects, kids: [{ memberId: 'm_ana', days: { 3: [{ s: 'sj_maths', from: '10:00', to: '09:00' }, { s: 'sj_gone', from: '11:00', to: '12:00' }] } }] }, (p) => errors.push(p));
  assert.deepEqual(errors, ['family.timetable.kids[0].days.3[0].to']);
  assert.ok(!tt.kids.some((k) => k.days[3]?.length));
});
