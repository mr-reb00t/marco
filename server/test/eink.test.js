// The e-ink image (server/eink.js, server/eink/): the layout model against stored goldens and in every size and
// language, the files opened and measured, and the address: its key, ETag, sleep hint, limits and private mode.
//
// After a wanted change of the design: MARCO_UPDATE_GOLDEN=1 node --test server/test/eink.test.js, and look at the pictures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import * as store from '../store.js';
import { EINK_DESIGNS, EINK_PANELS, parseEinkQuery, sanitizeEink } from '../core/einkCore.js';
import { exportSecrets, sanitizeImportedSecrets } from '../core/backupsCore.js';
import { LANGS } from '../core/lib/i18n.js';
import { addDays, localDate } from '../core/lib/tz.js';
import { sleepSeconds } from '../eink/data.js';
import { layoutEink } from '../eink/layout.js';
import { PALETTES, inkFor, quantize, renderEink, toSvg } from '../eink/render.js';
import { drawable, fitText, textWidth, wrapText } from '../eink/text.js';
import { _setStock } from '../eink/photo.js';
import { redactSecrets } from '../core/activityCore.js';
import { withApp } from './sourcesServer.js';

const SIZES = [[800, 480], [480, 800], [600, 800], [1200, 825], [1448, 1072]];
const DAY = '2026-12-28';
const TITLES = {
  es: ['Vacaciones en el Algarve', 'Reunión de padres del colegio con la tutora de Lucía', 'Natación – Lucía', 'Cena con Ana & Pedro', 'Excursión al museo'],
  de: ['Weihnachtsferien', 'Elternabend in der Grundschule mit Lucías Klassenlehrerin', 'Schwimmkurs – Lucía', 'Abendessen mit Ana & Pedro', 'Schulausflug ins Museum'],
  pl: ['Wakacje w Algarve', 'Zebranie z rodzicami, wychowawczyni klasy trzeciej', 'Basen – Łucja', 'Kolacja z Aną i Pedrem', 'Wycieczka do muzeum żółwi'],
};
/** The data of a full page. */
function sample(lang, over = {}) {
  const [a, b, c, d, e] = TITLES[lang] ?? TITLES.es;
  const at = (n, t) => `${addDays(DAY, n)}T${t}:00+01:00`;
  const ev = (title, start, end, o = {}) => ({ title, start, end, allDay: start.length === 10, color: '#2a9d8f', emoji: '', location: '', kind: 'generic', ...o });
  return {
    lang, tz: 'Europe/Madrid', today: DAY, now: Date.parse(at(0, '08:10')), format24: true, showAmPm: false, showEndTime: false, showLocation: false, colors: false, lock: false,
    events: [
      ev(a, '2026-12-26', '2027-01-03', { emoji: '🏖️', color: '#e76f51' }), ev(b, at(0, '09:00'), at(0, '10:00'), { emoji: '🏫', color: '#4ea8de' }),
      ev('Ya pasó', at(0, '07:00'), at(0, '08:00')), ev(c, at(0, '17:30'), at(0, '18:15'), { emoji: '🏊' }), ev(d, at(0, '21:00'), at(0, '23:00'), { location: 'Marina 4' }),
      ev(e, addDays(DAY, 1), addDays(DAY, 2)), ev(c, at(1, '19:00'), at(1, '20:00')), ev(d, at(7, '19:00'), at(7, '20:00')),
    ],
    weather: { temp: 11.4, code: 61, isDay: true, description: 'Lluvia ligera', min: -3, max: 14, precipChance: 60, place: 'Madrid', source: 'Open-Meteo', daily: { [addDays(DAY, 1)]: { code: 3, min: 6, max: 13 } } },
    birthday: { name: 'Abuelo Luis (72)', date: '2027-01-02', days: 5 },
    todo: { title: 'Tareas', items: ['Comprar pan', 'Llamar al fontanero', 'Pagar el alquiler', 'Recoger el traje', 'Regalo'] },
    ...over,
  };
}
/** The same with what the other designs draw. */
const designed = (design, lang, over = {}) => {
  const d = sample(lang, over);
  const colors = ['#4ea8de', '#e76f51', '#2a9d8f', '#e9c46a'];
  return {
    ...d, design, events: d.events.map((e, i) => ({ ...e, sourceId: `c_${i % 4}` })), grid: { first: DAY, cols: [0, 1, 2, 3, 4, 5, 6], weeks: 5 },
    people: colors.map((color, i) => ({ id: `c_${i}`, name: ['Familia', 'Lucía', 'Mateo', 'Ana María del Carmen'][i], color })),
    soon: d.birthday ? [d.birthday, { name: 'Viaje a Oporto', date: addDays(DAY, 12), days: 12, icon: 'flag' }] : [], message: 'Mañana viene el técnico de la caldera a las 9, que alguien esté en casa',
    photo: { id: 'abc', fx: 0.5, fy: 0.5 }, corner: 'br', ...over,
  };
};
const OTHERS = EINK_DESIGNS.map((d) => d.id).filter((id) => id !== 'today');
const line = (i) => (i.t === 'text' ? `${i.x},${i.y} ${i.face} ${i.size} ${i.text}` : i.t === 'rect' ? `${i.x},${i.y} rect ${i.w}x${i.h}${i.color ? ` ${i.color}` : ''}` : `${i.x},${i.y} ${i.t} ${i.name ?? ''} ${i.size}`);
const texts = (page) => page.items.filter((i) => i.t === 'text').map((i) => i.text);

test('goldens: the page in the five sizes in Spanish, and in German and Polish', () => {
  const file = new URL('./fixtures/eink-layout.json', import.meta.url);
  const now = {};
  for (const [w, h] of SIZES) now[`es ${w}x${h}`] = layoutEink(sample('es'), { w, h }).items.map(line);
  for (const lang of ['de', 'pl']) for (const [w, h] of [[800, 480], [480, 800]]) now[`${lang} ${w}x${h}`] = layoutEink(sample(lang), { w, h }).items.map(line);
  for (const design of OTHERS) for (const [w, h] of [[800, 480], [480, 800]]) now[`${design} ${w}x${h}`] = layoutEink(designed(design, 'es'), { w, h }).items.map(line);
  if (process.env.MARCO_UPDATE_GOLDEN) fs.writeFileSync(file, `${JSON.stringify(now, null, 1)}\n`);
  const was = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of Object.keys(was)) assert.deepEqual(now[k], was[k], k);
  assert.deepEqual(Object.keys(now), Object.keys(was));
});

test('every language and size, sparse and packed: nothing leaves the page or runs over another text', () => {
  const many = Array.from({ length: 14 }, (_, i) => ({ title: `${'Donaudampfschifffahrt '.repeat(1 + (i % 4))}${i}`, start: `${DAY}T${String(9 + i).padStart(2, '0')}:00:00+01:00`, end: `${DAY}T${String(9 + i).padStart(2, '0')}:30:00+01:00`, allDay: false, emoji: '🎂', color: '#123456', kind: 'generic' }));
  const cases = [{}, { events: [], weather: null, birthday: null, todo: null }, { events: many, showEndTime: true, format24: false, showAmPm: true }, { events: many, colors: true, showLocation: true }];
  for (const lang of LANGS) {
    for (const [w, h] of [...SIZES, [1072, 1448], [300, 400], [1600, 480]]) {
      for (const zoom of SIZES.slice(0, 3).some(([x]) => x === w) ? [0.7, 1, 1.6] : [1]) {
        for (const c of cases) {
          const { items } = layoutEink(sample(lang, c), { w, h, zoom });
          const name = `${lang} ${w}x${h} ${zoom} ${cases.indexOf(c)}`;
          const boxes = items.filter((i) => i.t === 'text').map((i) => ({ i, x1: i.x, x2: i.x + textWidth(i.face, i.size, i.text), y1: i.y - i.size * 0.72, y2: i.y }));
          for (const b of boxes) {
            assert.ok(b.x1 >= -6 * zoom && b.x2 <= w && b.y1 >= 0 && b.y2 <= h, `${name}: outside: ${line(b.i)}`);
            assert.equal(drawable(b.i.text, b.i.face), b.i.text, `${name}: cannot draw ${b.i.text}`);
          }
          for (let a = 0; a < boxes.length; a++) for (let z = a + 1; z < boxes.length; z++) {
            const p = boxes[a], q = boxes[z];
            const over = Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1) > 1 && Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1) > 1;
            assert.ok(!over, `${name}: ${line(p.i)} over ${line(q.i)}`);
          }
        }
      }
    }
  }
});

test('the other designs: every language, size and size of letters, sparse and packed, on one colour and on several', () => {
  const many = Array.from({ length: 16 }, (_, i) => ({ title: `${'Donaudampfschifffahrt '.repeat(1 + (i % 4))}${i}`, start: `${addDays(DAY, i % 3)}T${String(8 + i).padStart(2, '0')}:00:00+01:00`, end: `${addDays(DAY, i % 3)}T${String(8 + i).padStart(2, '0')}:30:00+01:00`, allDay: false, emoji: '🎂', color: '#123456', kind: 'generic' }));
  const spans = Array.from({ length: 7 }, (_, i) => ({ title: `Vacaciones ${i}`, start: addDays(DAY, i - 2), end: addDays(DAY, i + 9), allDay: true, emoji: '🏖️', color: '#e9c46a', kind: 'generic' }));
  const cases = [{}, { events: [], weather: null, birthday: null, todo: null, message: '' }, { events: [...spans, ...many], format24: false, showAmPm: true, showEndTime: true, lock: true }, { events: many, colors: true, showLocation: true, grid: { first: addDays(DAY, -6), cols: [1, 2, 3, 4, 5], weeks: 6 } }];
  for (const design of OTHERS) for (const [k, lang] of LANGS.entries()) for (const [w, h] of [...SIZES, [1072, 1448], [300, 400], [1600, 480]]) for (const zoom of k % 3 ? [1] : [0.7, 1, 1.6]) for (const [n, c] of cases.entries()) {
    const { items } = layoutEink(designed(design, lang, c), { w, h, zoom });
    const name = `${design} ${lang} ${w}x${h} ${zoom} ${n}`;
    const boxes = items.filter((i) => i.t === 'text').map((i) => ({ i, x1: i.x, x2: i.x + textWidth(i.face, i.size, i.text), y1: i.y - i.size * 0.72, y2: i.y }));
    for (const b of boxes) {
      assert.ok(b.x1 >= -6 * zoom && b.x2 <= w + 1 && b.y1 >= -1 && b.y2 <= h, `${name}: outside: ${line(b.i)}`);
      assert.equal(drawable(b.i.text, b.i.face), b.i.text, `${name}: cannot draw ${b.i.text}`);
    }
    for (let a = 0; a < boxes.length; a++) for (let z = a + 1; z < boxes.length; z++) {
      const p = boxes[a], q = boxes[z];
      const over = Math.min(p.x2, q.x2) - Math.max(p.x1, q.x1) > 1 && Math.min(p.y2, q.y2) - Math.max(p.y1, q.y1) > 1;
      assert.ok(!over, `${name}: ${line(p.i)} over ${line(q.i)}`);
    }
    if (c.weather !== null) assert.ok(boxes.some((b) => b.i.text.includes('Open-Meteo')) || w === 300 || zoom > 1, `${name}: whose weather it is`);
    // letters on a colour are drawn in the one that is read on it
    for (const b of boxes.filter((x) => x.i.on)) assert.match(b.i.on, /^#[0-9a-f]{6}$/i, name);
  }
});

test('the other designs: what they say, and the first one when there is nothing of theirs', () => {
  const at = (design, over = {}, size = { w: 800, h: 480 }) => layoutEink(designed(design, 'es', over), size);
  const has = (page, ...list) => { const t = texts(page); for (const x of list) assert.ok(t.some((y) => y.includes(x)), `${x}: ${t.join(' | ')}`); };
  has(at('bigCalendar'), 'Lunes, 28 de diciembre', '1 ene', '31', 'Vacaciones en el Algarve');
  assert.equal(texts(at('bigCalendar')).some((x) => x.includes('Ya pasó')), false);
  // a stay is one bar over its days, in each week it touches
  assert.equal(at('bigCalendar').items.filter((i) => i.solid && i.w > 500).length, 1);
  // the days nobody wants to see take no column
  assert.equal(texts(at('twoWeeks', { grid: { first: DAY, cols: [0, 1, 2, 3, 4], weeks: 5 } })).some((x) => x === 'Sáb'), false);
  has(at('people'), 'Familia', 'Lucía', 'Mañana');
  has(at('board'), 'Comprar pan', 'Abuelo Luis (72)', 'Viaje a Oporto', 'Mañana viene el técnico');
  has(at('simpleDay'), 'Lunes', '28 de diciembre', 'Hoy · 09:00', 'Reunión de padres');
  has(at('simpleDay', { events: [] }), 'Sin eventos');
  has(at('photoFrame'), 'Lunes', 'Hoy · 09:00');
  for (const [design, over] of [['people', { people: [] }], ['photoFrame', { photo: undefined }], ['nope', {}]]) {
    assert.deepEqual(at(design, over).items, layoutEink(designed('today', 'es'), { w: 800, h: 480 }).items, design);
  }
  // no time of the day anywhere: paper says it for hours
  for (const design of OTHERS) assert.equal(texts(at(design)).some((x) => x.includes('08:10')), false, design);
});

test('a calendar with thousands of events and endless titles does not stop the server, and the next ones are drawn', () => {
  const long = 'Reunión muy larga con todo el mundo '.repeat(14);
  const events = [
    ...Array.from({ length: 9000 }, (_, i) => ({ title: `${i} ${long}`, start: DAY, end: addDays(DAY, 1 + (i % 9)), allDay: true, kind: 'birthdays', color: '#2a9d8f', emoji: '', location: long })),
    ...Array.from({ length: 9000 }, (_, i) => ({ title: `${i} ${long}`, start: `${DAY}T12:00:00+01:00`, end: `${DAY}T13:00:00+01:00`, allDay: false, kind: 'generic', color: '#2a9d8f', emoji: '', location: long })),
    { title: 'Ya pasó', start: `${DAY}T07:00:00+01:00`, end: `${DAY}T08:00:00+01:00`, allDay: false, kind: 'generic', color: '#2a9d8f', emoji: '', location: '' },
  ];
  for (const { id } of EINK_DESIGNS) {
    const t0 = performance.now();
    const page = layoutEink(designed(id, 'es', { events: events.map((e, i) => ({ ...e, sourceId: i % 2 ? 'c_0' : 'other' })) }), { w: 1448, h: 1072 });
    const ms = performance.now() - t0;
    assert.ok(ms < 6000, `${id}: ${Math.round(ms)} ms`);
    assert.ok(page.items.length > 5, id);
    assert.ok(!page.items.some((x) => x.text?.includes('Ya pasó')), id);
  }
});

test('a photo: dots of the panel\'s colours, and a card on it with clean letters, turned too', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'marco-eink-')), 'p.jpg');
  await sharp({ create: { width: 480, height: 800, channels: 3, background: '#777' } }).composite([{ input: { create: { width: 480, height: 300, channels: 3, background: '#e0a030' } }, left: 0, top: 0 }]).jpeg().toFile(file);
  const page = layoutEink(designed('photoFrame', 'es'), { w: 480, h: 800 });
  for (const [colors, rotate] of [['2', 0], ['6', 90], ['16', 270]]) {
    const r = await renderEink(page, { colors, rotate }, { photo: file });
    assert.deepEqual([r.width, r.height], rotate ? [800, 480] : [480, 800]);
    const { data, info } = await sharp(r.body).removeAlpha().toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    const seen = new Set();
    for (let i = 0; i < data.length; i += info.channels) seen.add([data[i], data[i + 1], data[i + 2]].join());
    const own = new Set(PALETTES[colors].map(String));
    for (const c of seen) assert.ok(own.has(c), `${colors}: ${c}`);
    assert.ok(seen.size >= 2);
    // the white of the card is plain white
    const card = page.items.find((i) => i.white);
    const [x, y] = rotate === 90 ? [800 - card.y - 5, card.x + 5] : rotate === 270 ? [card.y + 5, 480 - card.x - 5] : [card.x + 5, card.y + 5];
    for (let d = 0; d < 4; d++) { const i = ((y + (rotate ? 0 : d)) * info.width + x + (rotate ? 0 : d)) * info.channels; assert.deepEqual([...data.subarray(i, i + 3)], [255, 255, 255], `${colors} ${rotate}`); }
  }
});

test('what the page says: past events gone, running and long ones, more than fits, tomorrow kept, no text in grey', () => {
  const page = layoutEink(sample('es'), { w: 800, h: 480 });
  const t = texts(page);
  for (const x of ['Lunes', '28', 'Diciembre', 'Hoy', '09:00', '🏊 Natación – Lucía', '11°', '−3°', 'Mañana · martes, 29 de diciembre', 'Tareas', 'Comprar pan']) assert.ok(t.includes(x), x);
  assert.ok(t.includes('hasta el 2 de enero'));
  assert.equal(t.some((x) => x.includes('Ya pasó')), false);
  assert.ok(texts(layoutEink(sample('pl'), { w: 480, h: 800 })).includes('Grudnia'));
  assert.ok(texts(layoutEink(sample('ca'), { w: 480, h: 800 })).some((x) => x.includes('demà') || x.includes('Demà')));
  const full = Array.from({ length: 20 }, (_, i) => ({ ...sample('es').events[3], title: `Evento ${i}` }));
  const packed = texts(layoutEink(sample('es', { events: [...full, sample('es').events[6]] }), { w: 800, h: 480 }));
  assert.ok(packed.some((x) => /^\+\d+ más$/.test(x)));
  assert.ok(packed.some((x) => x.startsWith('Mañana')), 'a full day does not hide tomorrow');
  // the weather keeps its credit with a long description too
  for (const lang of LANGS) for (const [w, h] of SIZES) {
    const list = texts(layoutEink(sample(lang, { weather: { ...sample('es').weather, description: 'Starker gefrierender Nieselregen' } }), { w, h }));
    assert.ok(list.some((x) => x.includes('Open-Meteo')), `${lang} ${w}x${h}`);
  }
  // a day is never a heading with only "+2 more" under it
  for (const lang of LANGS) for (const [w, h] of SIZES) for (let n = 0; n < 9; n++) {
    const list = texts(layoutEink(sample(lang, { events: [...full.slice(0, n), ...sample('es').events.slice(5)] }), { w, h }));
    const more = list.findIndex((x) => /^\+\d/.test(x));
    if (more > 0) assert.ok(!list[more - 1].includes(' · '), `${lang} ${w}x${h} ${n}: ${list[more - 1]}`);
  }
  // last night's event that still runs: its end, today
  const late = sample('es', { events: [{ title: 'Guardia', start: '2026-12-27T22:00:00+01:00', end: `${DAY}T10:00:00+01:00`, allDay: false, color: '#000000', kind: 'generic' }] });
  assert.ok(texts(layoutEink(late, { w: 800, h: 480 })).includes('–10:00'));
  assert.match(toSvg(page), /^<svg [^>]+><rect[^>]+fill="#fff"\/>/);
  assert.deepEqual([...new Set([...toSvg(page).matchAll(/(?:fill|stroke)="(#[^"]+)"/g)].map((m) => m[1]))].sort(), ['#000', '#fff']);
  assert.equal(/<text|font|href|<image/.test(toSvg(page)), false, 'needs nothing from the machine');
});

test('letters: Polish and Danish, emojis as outlines, accents Marco has no drawing for, other scripts', () => {
  assert.equal(drawable('Zażółć gęślą jaźń Åse Øst ŻÓŁĆ'), 'Zażółć gęślą jaźń Åse Øst ŻÓŁĆ');
  assert.equal(drawable('Phở với Ana'), 'Pho với Ana'.normalize('NFC').replace('ớ', 'o'));
  assert.equal(drawable('Fútbol ⚽ 👨‍👩‍👧 🏳️‍🌈!'), 'Fútbol ⚽ !'.replace('⚽ !', drawable('⚽ 👨‍👩‍👧 🏳️‍🌈!')));
  assert.equal(drawable('会议'), '');
  assert.equal(drawable('Встреча с врачом'), 'Встреча с врачом');
  const foreign = texts(layoutEink(sample('de', { events: [{ title: 'موعد', start: DAY, end: addDays(DAY, 1), allDay: true, color: '#000000', kind: 'generic' }] }), { w: 800, h: 480 }));
  assert.ok(foreign.includes('Termin'));
  assert.ok(textWidth('text', 20, fitText('text', 20, 'Reunión de padres del colegio', 120)) <= 120);
  assert.deepEqual(wrapText('text', 20, 'uno dos tres cuatro', 90, 2).length, 2);
});

test('files: the real size, bits per pixel and colours of each palette and format', async () => {
  for (const [colors, n, bits] of [['2', 2, 1], ['4', 4, 2], ['16', 16, 4], ['bwr', 3, 2], ['bwry', 4, 2], ['6', 6, 4], ['7', 7, 4]]) {
    const page = layoutEink(sample('es', { colors: n > 2 && !['4', '16'].includes(colors) }), { w: 800, h: 480 });
    for (const dither of [false, true]) {
      const { body } = await renderEink(page, { colors, dither });
      assert.deepEqual([body[24], body.readUInt32BE(16), body.readUInt32BE(20)], [bits, 800, 480], `PNG ${colors}`);
      const { data, info } = await sharp(body).toColourspace('srgb').removeAlpha().raw().toBuffer({ resolveWithObject: true });
      assert.deepEqual([info.width, info.height], [800, 480]);
      const seen = new Set();
      for (let i = 0; i < data.length; i += info.channels) seen.add(info.channels < 3 ? `${data[i]},${data[i]},${data[i]}` : `${data[i]},${data[i + 1]},${data[i + 2]}`);
      const allowed = new Set(PALETTES[colors].map(String));
      assert.ok([...seen].every((c) => allowed.has(c)), `${colors}: ${[...seen]}`);
      assert.ok(seen.size >= Math.min(n, colors === '16' ? 8 : 2), `${colors} uses ${seen.size}`);
      if (!dither) {
        for (const [format, depth] of [['bmp', n > 2 ? 4 : 1], ['bmp24', 24]]) {
          const bmp = (await renderEink(page, { colors, format })).body;
          assert.deepEqual([bmp.toString('latin1', 0, 2), bmp.readUInt32LE(2), bmp.readInt32LE(18), bmp.readInt32LE(22), bmp.readUInt16LE(28)], ['BM', bmp.length, 800, 480, depth]);
          assert.equal(bmp.length, bmp.readUInt32LE(10) + Math.ceil((800 * depth) / 32) * 4 * 480);
          // the same picture as the PNG: read back by hand, the bottom row first
          const at = bmp.readUInt32LE(10), stride = Math.ceil((800 * depth) / 32) * 4;
          for (const [x, y] of [[60, 120], [400, 57], [790, 470], [286, 90]]) {
            const row = at + (479 - y) * stride;
            const px = depth === 24 ? [bmp[row + x * 3 + 2], bmp[row + x * 3 + 1], bmp[row + x * 3]]
              : (() => { const k = depth === 1 ? (bmp[row + (x >> 3)] >> (7 - (x & 7))) & 1 : (bmp[row + (x >> 1)] >> (x & 1 ? 0 : 4)) & 15; return [2, 1, 0].map((c) => bmp[54 + k * 4 + c]); })();
            const i = (y * 800 + x) * info.channels;
            assert.deepEqual(px, info.channels < 3 ? [data[i], data[i], data[i]] : [...data.subarray(i, i + 3)], `${format} ${colors} ${x},${y}`);
          }
        }
      }
    }
  }
});

test('colours: a calendar gets the hue the panel has; dithering keeps the average; turned pictures', async () => {
  assert.deepEqual(['#4ea8de', '#e76f51', '#2a9d8f', '#777777', '#ffffff'].map((c) => inkFor(c, PALETTES[6])), ['#0000ff', '#ff0000', '#00ff00', '#000000', '#000000']);
  assert.equal(inkFor('#2a9d8f', PALETTES.bwr), '#000000', 'no green on a red panel: black, never invisible');
  const grey = quantize(Buffer.alloc(64 * 64 * 3, 128), 64, 64, PALETTES[2], true);
  const white = grey.reduce((a, b) => a + b, 0) / grey.length;
  assert.ok(white > 0.45 && white < 0.55, `half white: ${white}`);
  const page = layoutEink(sample('es'), { w: 480, h: 800 });
  const [a, b] = await Promise.all([renderEink(page), renderEink(page, { rotate: 90 })]);
  assert.deepEqual([b.width, b.height], [800, 480]);
  const px = async (r) => sharp(r.body).toColourspace('b-w').raw().toBuffer();
  const [pa, pb] = [await px(a), await px(b)];
  for (const [x, y] of [[40, 60], [100, 400], [470, 790]]) assert.equal(pb[x * 800 + (799 - y)], pa[y * 480 + x], 'clockwise');
});

test('parameters and settings', () => {
  assert.deepEqual(parseEinkQuery({}).value, { width: 800, height: 480, rotate: 0, colors: '2', format: 'png', dither: false, zoom: 100 });
  assert.equal(parseEinkQuery({}, 'bmp').value.format, 'bmp');
  for (const q of [{ width: '99' }, { width: '2001' }, { width: '2000', height: '2000' }, { width: ['800', '900'] }, { height: '4e2' }, { rotate: '45' }, { colors: '3' }, { format: 'svg' }, { zoom: '10' }, { dither: 'yes' }]) assert.ok(parseEinkQuery(q).error, JSON.stringify(q));
  for (const p of EINK_PANELS) assert.ok(parseEinkQuery({ width: String(p.width), height: String(p.height), colors: p.colors }).value, p.id);
  assert.equal(sanitizeEink({ weather: true, todo: false, refreshMin: 60 }), undefined, 'the defaults are not stored');
  assert.equal(sanitizeEink({ design: 'today' }), undefined);
  assert.deepEqual(sanitizeEink({ design: 'photoFrame' }), { design: 'photoFrame' });
  const wrong = [];
  assert.equal(sanitizeEink({ design: 'canvas' }, (at) => wrong.push(at)), undefined);
  assert.deepEqual(wrong, ['screen.eink.design']);
  assert.deepEqual(sanitizeEink({ weather: false, todo: true, refreshMin: 30 }), { weather: false, todo: true, refreshMin: 30 });
});

test('how long the panel sleeps: the interval, the end of an event, midnight, private mode and night', async () => {
  await withApp(async () => {
    const cfg = store.getConfig();
    const s = structuredClone(cfg.screens[0]);
    const at = (iso, events = []) => sleepSeconds({ ...cfg, datetime: { timezone: 'Europe/Madrid' } }, s, { events, today: localDate(new Date(iso), 'Europe/Madrid'), now: new Date(iso), refreshMin: 60 });
    assert.equal(at('2026-12-28T10:00:00+01:00'), 3605);
    assert.equal(at('2026-12-28T10:00:00+01:00', [{ allDay: false, end: '2026-12-28T10:20:00+01:00' }]), 1205);
    assert.equal(at('2026-12-28T10:00:00+01:00', [{ allDay: false, end: '2026-12-28T10:01:00+01:00' }]), 300, 'never less than five minutes');
    assert.equal(at('2026-12-28T23:30:00+01:00'), 1805);
    s.screen.nightMode = { ...s.screen.nightMode, enabled: true, from: '23:00', to: '07:00' };
    assert.equal(at('2026-12-29T01:00:00+01:00'), 6 * 3600 + 30, 'the whole night');
  });
});

test('the address: nothing until it is asked for, its own key, 304, 400, 429, private mode, and gone at once', async () => {
  const day = localDate(new Date(), 'Europe/Lisbon');
  const mut = (c) => {
    c.localEvents.items = [{ id: 'l_1', title: 'Cita secreta', date: day, endDate: day, allDay: true }];
    c.birthdays.items = [{ id: 'b_1', name: 'Luis', month: Number(addDays(day, 9).slice(5, 7)), day: Number(addDays(day, 9).slice(8, 10)) }];
    c.todo.items = [{ id: 't_1', text: 'Comprar pan', done: false }];
    Object.assign(c.screens[0].screen, { language: 'es' });
  };
  await withApp(async ({ call, admin, save, base }) => {
    const s = store.getConfig().screens[0];
    assert.deepEqual((await admin('GET', '/api/admin/eink')).json.screens, []);
    assert.equal((await call('GET', '/api/admin/eink')).status, 401);
    assert.equal((await admin('POST', '/api/admin/eink/s_nope/key')).status, 404);
    const { path } = (await admin('POST', `/api/admin/eink/${s.id}/key`)).json.screens[0];
    assert.match(path, /^\/eink\/ek_[A-Za-z0-9_-]{24}$/);
    assert.equal(redactSecrets(`GET ${path}?width=800`).includes(path.slice(6)), false);

    const r = await call('GET', `${path}?width=600&height=800`);
    assert.equal(r.status, 200);
    assert.equal(r.headers.get('content-type'), 'image/png');
    assert.ok(Number(r.headers.get('refresh-after')) >= 300);
    assert.deepEqual(await sharp(r.buffer).metadata().then((m) => [m.width, m.height]), [600, 800]);
    const etag = r.headers.get('etag');
    const same = await call('GET', `${path}?width=600&height=800`, { headers: { 'if-none-match': etag } });
    assert.deepEqual([same.status, same.buffer.length, same.headers.get('etag')], [304, 0, etag]);
    assert.ok(Number(same.headers.get('refresh-after')) >= 300);
    assert.equal((await call('GET', `${path}.bmp?width=800&height=480`)).headers.get('content-type'), 'image/bmp');
    const head = await fetch(`${base}${path}`, { method: 'HEAD' });
    assert.ok(Number(head.headers.get('content-length')) > 1000);
    assert.equal((await call('GET', `${path}?width=5000`)).status, 400);
    const other = await call('GET', `${path}?width=600&height=800&colors=4`, { headers: { 'if-none-match': etag } });
    assert.equal(other.status, 200, 'other parameters are another picture');

    // a to-do only shows once the owner asks for it, and an event that changes is a new picture
    const tag = async (q = 'width=600&height=800') => (await call('GET', `${path}?${q}`)).headers.get('etag');
    await save((c) => { c.screens[0].screen.eink = { todo: true }; });
    const withTodo = await tag();
    assert.notEqual(withTodo, etag);
    const preview = await admin('GET', `/api/admin/eink/${s.id}/image?width=600&height=800&todo=0`);
    assert.equal(preview.headers.get('etag'), etag, 'the preview tries a switch that is not saved');
    // private: no titles and no to-dos
    await admin('POST', '/api/admin/privacy', { mode: 'on' });
    const priv = await tag();
    assert.notEqual(priv, withTodo);
    await save((c) => { c.localEvents.items[0].title = 'Otra cosa'; c.todo.items = []; });
    assert.equal(await tag(), priv, 'the picture does not depend on what is private');

    // the key opens this and nothing else, and the screen's own link does not open it
    const key = path.slice(6);
    assert.equal((await call('GET', '/api/events', { headers: { 'x-marco-key': key } })).status, 403);
    assert.equal((await call('GET', `/eink/${store.getSecrets().displayKeys[s.id].key}`)).status, 404);
    assert.equal(sanitizeImportedSecrets(exportSecrets(store.getSecrets())).eink[s.id].key, key);

    const renewed = (await admin('POST', `/api/admin/eink/${s.id}/key`)).json.screens[0].path;
    assert.equal((await call('GET', path)).status, 404);
    assert.equal((await call('GET', renewed)).status, 200);
    await admin('DELETE', `/api/admin/eink/${s.id}/key`);
    assert.equal((await call('GET', renewed)).status, 404);
    // guessing gets slow
    let last = 404;
    for (let i = 0; i < 25; i++) last = (await call('GET', `/eink/ek_${'A'.repeat(24)}`)).status;
    assert.equal(last, 429);
  }, { mut });
});

test('a key may ask thirty times a minute; a deleted screen loses its address', async () => {
  await withApp(async ({ call, admin, save }) => {
    await save((c) => { c.screens.push(Object.assign(structuredClone(c.screens[0]), { id: 's_two', slug: 'two', name: 'Two' })); });
    const { path } = (await admin('POST', '/api/admin/eink/s_two/key')).json.screens[0];
    const codes = [];
    for (let i = 0; i < 31; i++) codes.push((await call('GET', `${path}?width=${i ? 'x' : 800}`)).status);
    assert.deepEqual([codes[0], codes[1], codes[29], codes[30]], [200, 400, 400, 429]);
    await save((c) => { c.screens = c.screens.filter((s) => s.id !== 's_two'); });
    assert.deepEqual(store.getSecrets().eink, {});
  });
});

test('many sizes at once: the ones that would wait too long are told to come back', async () => {
  await withApp(async ({ call, admin }) => {
    const { path } = (await admin('POST', `/api/admin/eink/${store.getConfig().screens[0].id}/key`)).json.screens[0];
    const codes = (await Promise.all(Array.from({ length: 12 }, (_, i) => call('GET', `${path}?width=${800 + i * 8}`)))).map((r) => r.status);
    assert.ok(codes.includes(503) && codes.includes(200), codes.join());
    assert.equal((await call('GET', `${path}?width=700`)).status, 200, 'and there is room again');
  });
});

test('designs on a server: tried in the preview, kept when saved; the photo stays until the next one is due, and private mode keeps it off', async () => {
  _setStock(async () => { throw new Error('offline'); });
  await withApp(async ({ call, admin, save }) => {
    const photos = store.paths.photos;
    fs.mkdirSync(photos, { recursive: true });
    await sharp({ create: { width: 900, height: 600, channels: 3, background: '#204060' } }).jpeg().toFile(path.join(photos, 'a.jpg'));
    await sharp({ create: { width: 900, height: 600, channels: 3, background: '#d0c040' } }).jpeg().toFile(path.join(photos, 'b.jpg'));
    const s = store.getConfig().screens[0];
    const { path: url } = (await admin('POST', `/api/admin/eink/${s.id}/key`)).json.screens[0];
    const get = async (u = `${url}?width=800&height=480&colors=16`) => { const r = await call('GET', u); assert.equal(r.status, 200); return r; };
    await save((c) => { c.screens[0].background = { ...c.screens[0].background, source: 'gallery', order: 'name' }; });
    const first = (await get()).headers.get('etag');
    const tags = new Set([first]);
    for (const { id } of EINK_DESIGNS.filter((d) => d.id !== 'today')) {
      const shot = await admin('GET', `/api/admin/eink/${s.id}/image?width=800&height=480&colors=16&design=${id}`);
      assert.equal(shot.status, 200, id);
      // (nobody's calendar on this one: "per person" is the first design)
      if (id !== 'people') assert.equal(tags.has(shot.headers.get('etag')), false, id);
      tags.add(shot.headers.get('etag'));
    }
    assert.equal((await get()).headers.get('etag'), first, 'trying one saves nothing');
    await save((c) => { c.screens[0].screen.eink = { design: 'photoFrame', refreshMin: 720 }; });
    const one = await get(), two = await get();
    assert.equal(two.headers.get('etag'), one.headers.get('etag'), 'the same photo until the next one is due');
    const dark = (b) => sharp(b).extract({ left: 20, top: 20, width: 200, height: 100 }).stats().then((x) => x.channels[0].mean);
    assert.notEqual(await dark(one.buffer), 255);
    // private with "hide photos": not one of the family's, a stock one; without any, the first design
    await save((c) => { c.screens[0].privacy = { ...c.screens[0].privacy, hidePhotos: true }; });
    await admin('POST', '/api/admin/privacy', { mode: 'on' });
    const tag = async () => (await get()).headers.get('etag');
    const none = await tag();
    assert.equal(none, (await admin('GET', `/api/admin/eink/${s.id}/image?width=800&height=480&colors=16&design=today`)).headers.get('etag'));
    let asked = '';
    _setStock(async (u) => { asked = u; return sharp({ create: { width: 900, height: 600, channels: 3, background: '#808080' } }).jpeg().toBuffer(); });
    assert.notEqual(await tag(), none);
    assert.match(asked, /^https:\/\/picsum\.photos\//);
  }).finally(() => _setStock());
});
