// "Juntar eventos repetidos" (#65, calendar.mergeDuplicates): the same event in two calendars shows once
// (server/core/eventDedupe.js, run by calendars.js computeDetailed after the event rules).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mergeDuplicateEvents, mergeDuplicatesFor, calendarOrder } from '../core/eventDedupe.js';
import { buildSourceEvents } from '../calendars.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { RULES } from './helpers.js';

const TZ = 'Europe/Madrid';
const ORDER = ['a', 'b', 'c', 'local', 'birthdays'];
let n = 0;
const ev = (sourceId, title, over = {}) => ({
  id: `e${++n}`, sourceId, title, originalTitle: title, start: '2026-12-31', end: '2027-01-01', allDay: true,
  kind: 'generic', hidden: false, countdown: false, ...over,
});
const timed = (sourceId, title, over = {}) => ev(sourceId, title, { start: '2026-12-31T20:00:00+01:00', end: '2026-12-31T21:00:00+01:00', allDay: false, ...over });
/** [sourceId, title] of the events still shown */
const shown = (list) => list.filter((e) => !e.hidden).map((e) => [e.sourceId, e.title]);
const merge = (list, opts = {}) => mergeDuplicateEvents(list, { order: ORDER, ...opts });

test('the same title on the same day in two calendars shows once, from the calendar listed first', () => {
  const out = merge([ev('b', 'Nochevieja'), ev('a', 'Nochevieja'), ev('a', 'Cena')]);
  assert.deepEqual(shown(out), [['a', 'Nochevieja'], ['a', 'Cena']]);
  const gone = out.find((e) => e.hidden);
  assert.deepEqual([gone.sourceId, gone.duplicateOf], ['b', 'a']);
});

test('titles compare without case, accents or extra spaces; the title before rename rules counts', () => {
  assert.equal(shown(merge([ev('a', 'Año  Nuevo '), ev('b', 'ano nuevo')])).length, 1);
  assert.equal(shown(merge([ev('a', 'FÊTE'), ev('b', 'fete')])).length, 1);
  // renamed on one calendar only: still the same event (the calendar's own title is compared)
  assert.equal(shown(merge([ev('a', 'Fiesta', { originalTitle: 'Nochevieja' }), ev('b', 'Nochevieja')])).length, 1);
  // different titles stay apart
  assert.equal(shown(merge([ev('a', 'Nochevieja'), ev('b', 'Año nuevo')])).length, 2);
});

test('start and end must match: other days or times, or all-day against timed, stay apart', () => {
  assert.equal(shown(merge([ev('a', 'Viaje'), ev('b', 'Viaje', { end: '2027-01-02' })])).length, 2);
  assert.equal(shown(merge([timed('a', 'Cena'), timed('b', 'Cena', { start: '2026-12-31T20:30:00+01:00' })])).length, 2);
  assert.equal(shown(merge([ev('a', 'Cena'), timed('b', 'Cena')])).length, 2);
  // the same instant written with another offset is the same time
  assert.equal(shown(merge([timed('a', 'Cena'), timed('b', 'Cena', { start: '2026-12-31T19:00:00Z', end: '2026-12-31T20:00:00Z' })])).length, 1);
});

test('the same iCal UID merges copies of one invitation even when the titles differ', () => {
  const out = merge([timed('b', 'Reunión equipo', { icalUid: 'x@example.com' }), timed('a', 'Team meeting', { icalUid: 'x@example.com' })]);
  assert.deepEqual(shown(out), [['a', 'Team meeting']]);
  // an empty UID never matches
  assert.equal(shown(merge([timed('a', 'Uno', { icalUid: '' }), timed('b', 'Dos', { icalUid: '' })])).length, 2);
});

test('two events of the same calendar are never merged', () => {
  assert.equal(shown(merge([ev('a', 'Guardia'), ev('a', 'Guardia')])).length, 2);
  // each calendar's copy goes into one copy of another calendar: two in a, two in b leave two
  assert.deepEqual(shown(merge([ev('a', 'Guardia'), ev('a', 'Guardia'), ev('b', 'Guardia'), ev('b', 'Guardia')])), [['a', 'Guardia'], ['a', 'Guardia']]);
  // two in b, one in a: one of b's is a copy of a's, the other stays
  assert.deepEqual(shown(merge([ev('b', 'Guardia'), ev('b', 'Guardia'), ev('a', 'Guardia')])), [['b', 'Guardia'], ['a', 'Guardia']]);
});

test('a hidden copy never removes a visible one', () => {
  const out = merge([ev('a', 'Nochevieja', { hidden: true }), ev('b', 'Nochevieja')]);
  assert.deepEqual(shown(out), [['b', 'Nochevieja']]);
  assert.equal(out[0].duplicateOf, undefined);
});

test('the calendar private mode shows more wins over the order', () => {
  const modes = { a: 1, b: 2 };
  const out = merge([ev('a', 'Nochevieja'), ev('b', 'Nochevieja')], { shown: (id) => modes[id] });
  assert.deepEqual(shown(out), [['b', 'Nochevieja']]);
  assert.equal(out[0].duplicateOf, 'b');
});

test('three calendars: one copy stays; a countdown flag moves to the copy that stays', () => {
  const out = merge([ev('c', 'Navidad', { countdown: true }), ev('b', 'Navidad'), ev('a', 'Navidad')]);
  assert.deepEqual(shown(out), [['a', 'Navidad']]);
  assert.equal(out[2].countdown, true);
});

test('a countdown never moves onto a copy private mode shows more', () => {
  const sh = (id) => ({ a: 2, b: 1 })[id] ?? 0;
  const out = merge([ev('b', 'Cirugía', { countdown: true }), ev('a', 'Cirugía')], { shown: sh });
  assert.deepEqual(shown(out), [['a', 'Cirugía']]);
  assert.equal(out[1].countdown, false);
});

test('hundreds of events at one same moment are left alone', () => {
  const many = Array.from({ length: 501 }, (_, i) => ev(i % 2 ? 'a' : 'b', `E${i >> 1}`));
  assert.equal(shown(merge(many)).length, 501);
});

test('stays and birthdays are left alone', () => {
  assert.equal(shown(merge([ev('a', 'Reservado', { kind: 'airbnb' }), ev('b', 'Reservado', { kind: 'airbnb' })])).length, 2);
  assert.equal(shown(merge([ev('a', 'Ana', { kind: 'birthdays' }), ev('b', 'Ana', { kind: 'birthdays' })])).length, 2);
  assert.equal(shown(merge([ev('a', 'Ana'), ev('birthdays', 'Ana', { kind: 'birthdays' })])).length, 2);
});

test('input is not changed', () => {
  const list = [ev('a', 'Nochevieja'), ev('b', 'Nochevieja')];
  const copy = structuredClone(list);
  merge(list);
  assert.deepEqual(list, copy);
});

test('config: off by default, the calendar order is the list then Marco\'s events then birthdays', () => {
  // stored only when on: a config that never had it stays as it was
  const r = validateConfig(defaultConfig());
  assert.equal(r.ok, true);
  assert.equal('mergeDuplicates' in r.value.calendar, false);
  const withIt = (v) => validateConfig({ ...defaultConfig(), calendar: { ...defaultConfig().calendar, mergeDuplicates: v } });
  assert.equal(withIt(true).value.calendar.mergeDuplicates, true);
  assert.equal('mergeDuplicates' in withIt(false).value.calendar, false);
  assert.equal(withIt('yes').ok, false);
  const cfg = defaultConfig();
  assert.deepEqual(calendarOrder(cfg), [...cfg.calendar.sources.map((s) => s.id), 'local', 'birthdays']);
});

test('mergeDuplicatesFor: the private modes of the config decide before the order', () => {
  const cfg = defaultConfig();
  cfg.calendar.sources = [{ id: 'a', kind: 'generic', privacy: 'busy' }, { id: 'b', kind: 'generic', privacy: 'keep' }];
  assert.deepEqual(shown(mergeDuplicatesFor(cfg, [ev('a', 'Nochevieja'), ev('b', 'Nochevieja')])), [['b', 'Nochevieja']]);
  cfg.calendar.sources[1].privacy = 'busy';
  assert.deepEqual(shown(mergeDuplicatesFor(cfg, [ev('a', 'Nochevieja'), ev('b', 'Nochevieja')])), [['a', 'Nochevieja']]);
});

test('buildSourceEvents keeps the iCal UID of calendars read from elsewhere only', () => {
  const opts = { rules: RULES, eventRules: [], from: '2026-12-01', to: '2026-12-31', tz: TZ, lang: 'es', detail: true };
  const raw = { uid: 'u1@x', title: 'Cena', description: '', location: '', allDay: true, start: '2026-12-31', end: '2027-01-01' };
  const [i] = buildSourceEvents([raw], { id: 'a', type: 'ics', kind: 'generic', color: '#000' }, opts);
  assert.equal(i.icalUid, 'u1@x');
  const [g] = buildSourceEvents([{ ...raw, uid: 'gid', icalUid: 'u1@x' }], { id: 'g', type: 'google', kind: 'generic', color: '#000' }, opts);
  assert.equal(g.icalUid, 'u1@x');
  const [l] = buildSourceEvents([raw], { id: 'local', type: 'local', kind: 'generic', color: '#000' }, opts);
  assert.equal(l.icalUid, undefined);
});

test('events of a screen and the Filtros preview: off by default, on merges, a hide rule brings the other copy back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-dedupe-'));
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('no network in tests'));
  try {
    const store = await import('../store.js');
    store.initStore(dir);
    const cfg = structuredClone(store.getConfig());
    const g = (id, account) => ({ id, type: 'google', name: id.toUpperCase(), color: '#4ea8de', emoji: '', kind: 'generic', enabled: true, refreshMin: 1440, googleAccount: account, googleCalendarId: 'primary' });
    cfg.calendar.sources = [g('c_a', 'ana@example.com'), g('c_b', 'luis@example.com')];
    cfg.localEvents.enabled = false;
    cfg.birthdays.enabled = false;
    assert.equal(store.saveConfig(cfg).ok, true);
    const item = (id, summary, uid) => ({ id, iCalUID: uid, status: 'confirmed', summary, start: { date: '2026-12-31' }, end: { date: '2027-01-01' } });
    const cache = (id, account, items) => fs.writeFileSync(path.join(store.paths.cache, `src_${id}.json`), JSON.stringify({
      key: `google|${account}|primary`, fetchedAt: Date.now(), window: { from: '2025-01-01', to: '2027-12-31' }, items,
    }));
    cache('c_a', 'ana@example.com', [item('a1', 'Nochevieja', 'nv1'), item('a2', 'Cena', 'c1')]);
    cache('c_b', 'luis@example.com', [item('b1', 'NOCHEVIEJA', 'nv2'), item('b2', 'Dinner', 'c1')]);
    const { getEvents, previewEvents } = await import('../calendars.js');
    const win = { from: '2026-12-01', to: '2026-12-31' };
    assert.equal((await getEvents(win)).events.length, 4);

    const on = structuredClone(store.getConfig());
    on.calendar.mergeDuplicates = true;
    assert.equal(store.saveConfig(on).ok, true);
    const r = await getEvents(win);
    assert.deepEqual(r.events.map((e) => [e.sourceId, e.title]).sort(), [['c_a', 'Cena'], ['c_a', 'Nochevieja']]);
    const p = await previewEvents(win);
    assert.deepEqual(p.events.filter((e) => e.hidden).map((e) => [e.sourceId, e.duplicateOf]), [['c_b', 'C_A'], ['c_b', 'C_A']]);
    // a rule hiding Ana's Nochevieja: Luis's copy shows instead
    const rule = { id: 'r1', enabled: true, match: 'Nochevieja', field: 'title', matchMode: 'contains', action: 'hide', sourceIds: ['c_a'] };
    const hid = await previewEvents({ ...win, overrides: { eventRules: [rule] } });
    const visible = hid.events.filter((e) => !e.hidden).map((e) => [e.sourceId, e.title]).sort();
    assert.deepEqual(visible, [['c_a', 'Cena'], ['c_b', 'Nochevieja']]);
  } finally {
    globalThis.fetch = realFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
