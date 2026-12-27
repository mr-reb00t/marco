// Work shifts (Turnos, in Familia): each person's pattern of shifts that repeats from a start date ("two mornings, two
// nights, four off"), with the single days that differ. config.family.shifts, stored only when somebody has one. Pure.
import { randomId } from './lib/text.js';
import { addDays, daysBetween, isDateStr } from './lib/tz.js';
import { localInstant } from './schedules.js';

export const MAX_SHIFT_TYPES = 12;
/** Longest pattern: twelve weeks. */
export const MAX_PATTERN = 84;
/** Days that differ from the pattern, per person (the oldest go first). */
export const MAX_SHIFT_DAYS = 400;
/** How the calendars show them: not at all, a small mark on each day of the month and week, or as events. */
export const SHIFT_CALENDAR = ['none', 'strip', 'events'];
/** The colour of their calendar when they show as events. */
export const SHIFTS_COLOR = '#8b93a7';
export const SHIFT_COLORS = ['#f5a524', '#3b82f6', '#6d5bd0', '#30a46c', '#e5484d', '#0ea5b7', '#a855f7', '#8d6e63'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''); // eslint-disable-line no-control-regex
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const minutes = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

/** The short code of a type: its own, else the first letter of its name. */
export const shiftCode = (type) => type.code || [...type.name][0]?.toUpperCase() || '?';

/** config.family.shifts checked, or null when there is nothing in it. `memberIds`: a Set. */
export function sanitizeShifts(raw, err = () => {}, memberIds = null) {
  if (raw === undefined || raw === null) return null;
  const P = 'family.shifts';
  if (!isObj(raw)) {
    err(P, 'expected object');
    return null;
  }
  const seen = new Set();
  const typesIn = Array.isArray(raw.types) ? raw.types : [];
  if (typesIn.length > MAX_SHIFT_TYPES) err(`${P}.types`, `too many shift types (max ${MAX_SHIFT_TYPES})`);
  const types = [];
  typesIn.slice(0, MAX_SHIFT_TYPES).forEach((x, i) => {
    const p = `${P}.types[${i}]`;
    if (!isObj(x)) return err(p, 'expected object');
    let id = typeof x.id === 'string' && /^st_[A-Za-z0-9_-]{1,40}$/.test(x.id) && !seen.has(x.id) ? x.id : randomId('st_', 5);
    while (seen.has(id)) id = randomId('st_', 5);
    seen.add(id);
    const name = clean(x.name);
    if (!name) err(`${p}.name`, 'required');
    if (name.length > 24) err(`${p}.name`, 'too long (max 24)');
    const okColor = typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color.trim());
    if (x.color && !okColor) err(`${p}.color`, 'invalid color (#rrggbb)');
    // hours: both or none (a day of holiday or a course has none)
    const from = HHMM.test(x.from ?? '') ? x.from : '';
    const to = HHMM.test(x.to ?? '') ? x.to : '';
    if ((x.from && !from) || (x.to && !to)) err(`${p}.from`, 'expected HH:MM');
    else if (!!from !== !!to) err(`${p}.from`, 'write both hours, or none');
    types.push({ id, name: name.slice(0, 24), code: [...clean(x.code)].slice(0, 3).join(''), color: okColor ? x.color.trim().toLowerCase() : SHIFT_COLORS[i % SHIFT_COLORS.length], from: from && to ? from : '', to: from && to ? to : '' });
  });
  const people = [];
  (Array.isArray(raw.people) ? raw.people : []).slice(0, 20).forEach((x, i) => {
    const p = `${P}.people[${i}]`;
    // (someone who is no longer in the family goes with their shifts)
    if (!isObj(x) || typeof x.memberId !== 'string' || (memberIds && !memberIds.has(x.memberId)) || people.some((o) => o.memberId === x.memberId)) return;
    const one = (v) => (typeof v === 'string' && seen.has(v) ? v : null);
    const list = Array.isArray(x.pattern) ? x.pattern : [];
    if (list.length > MAX_PATTERN) err(`${p}.pattern`, `too long (max ${MAX_PATTERN} days)`);
    if (list.length && !isDateStr(x.start)) err(`${p}.start`, 'pick the first day');
    const days = {};
    if (isObj(x.days)) for (const d of Object.keys(x.days).filter(isDateStr).sort().slice(-MAX_SHIFT_DAYS)) days[d] = one(x.days[d]);
    const pattern = isDateStr(x.start) ? list.slice(0, MAX_PATTERN).map(one) : [];
    people.push({ memberId: x.memberId, start: isDateStr(x.start) ? x.start : '', pattern, days });
  });
  if (raw.calendar !== undefined && !SHIFT_CALENDAR.includes(raw.calendar)) err(`${P}.calendar`, `must be one of ${SHIFT_CALENDAR.join(', ')}`);
  if (!types.length && !people.length) return null;
  return { types, people, ...(raw.calendar === 'strip' || raw.calendar === 'events' ? { calendar: raw.calendar } : {}) };
}

/** The type id of a person's shift on a day, null for a day off. A day written by hand wins over the pattern. */
export function shiftOn(person, date) {
  if (person?.days && date in person.days) return person.days[date];
  if (!person?.start || !person.pattern?.length || date < person.start) return null;
  return person.pattern[daysBetween(person.start, date) % person.pattern.length] ?? null;
}

/** A type's hours as minutes from the midnight its day starts; an end at or before the start is the next day's. */
function spanOf(type) {
  if (!type?.from) return null;
  const a = minutes(type.from);
  const b = minutes(type.to);
  return [a, b > a ? b : b + 1440];
}

/**
 * Whether a person is home on the night of `evening`: { state: 'away', type } when a shift takes some of 00:00 to 04:00,
 * { state: 'late', type, at } when it ends after 20:00 (home from `at`), else { state: 'home' }. `days(date)` gives
 * the type id of a day, `typeOf(id)` its type; types without hours do not count as work.
 */
export function homeTonight(days, typeOf, evening) {
  let late = null;
  for (const n of [-1, 0, 1]) {
    const type = typeOf(days(addDays(evening, n)));
    const span = spanOf(type);
    if (!span) continue;
    const [a, b] = span.map((m) => m + n * 1440);
    if (a < 1440 + 240 && b > 1440) return { state: 'away', type };
    if (a < 1440 && b > 1200 && (!late || b > late.b)) late = { b, type };
  }
  return late ? { state: 'late', type: late.type, at: late.type.to } : { state: 'home' };
}

/** The people of `shifts` a screen shows (its Familia list; null: everyone), in the family's order. */
const peopleOf = (family, screen) => {
  const only = screen?.family?.memberIds ?? null;
  return (family?.members ?? []).filter((m) => !only || only.includes(m.id)).map((m) => ({ m, p: family.shifts?.people.find((x) => x.memberId === m.id) })).filter((x) => x.p);
};

/** True when the household's calendars show the shifts that way (Familia on). */
export const shiftsInCalendar = (cfg, how) => cfg?.family?.enabled === true && cfg.family.shifts?.calendar === how && cfg.family.shifts.people.length > 0;

/**
 * The marks of the days [from, to]: { 'YYYY-MM-DD': [{ t: code, c: colour, m: the person's colour, n: "Ana, Mañana" }] }, one per person who
 * works, or null when the calendars do not show them.
 */
export function shiftStrips(cfg, screen, from, to) {
  if (!shiftsInCalendar(cfg, 'strip')) return null;
  const s = cfg.family.shifts;
  const types = new Map(s.types.map((t) => [t.id, t]));
  const out = {};
  for (let d = from, i = 0; d <= to && i < 400; d = addDays(d, 1), i++) {
    const row = [];
    for (const { m, p } of peopleOf(cfg.family, screen)) {
      const t = types.get(shiftOn(p, d));
      if (t) row.push({ t: shiftCode(t), c: t.color, m: m.color, n: `${m.name}, ${t.name}` });
    }
    if (row.length) out[d] = row;
  }
  return out;
}

/** The shifts of [from, to] as events of the 'shifts' calendar (the shape of the local events, server/localEvents.js). */
export function shiftEvents(cfg, from, to, tz) {
  if (!shiftsInCalendar(cfg, 'events')) return [];
  const s = cfg.family.shifts;
  const types = new Map(s.types.map((t) => [t.id, t]));
  const out = [];
  for (let d = addDays(from, -1), i = 0; d <= to && i < 402; d = addDays(d, 1), i++) {
    for (const { m, p } of peopleOf(cfg.family, null)) {
      const t = types.get(shiftOn(p, d));
      if (!t) continue;
      const span = spanOf(t);
      const base = { uid: `${m.id}|${d}`, title: `${m.name}: ${t.name}`, description: '', location: '', emoji: m.avatar || '', color: t.color };
      out.push(span
        ? { ...base, allDay: false, start: new Date(localInstant(d, t.from, tz)), end: new Date(localInstant(addDays(d, span[1] >= 1440 ? 1 : 0), t.to, tz)) }
        : { ...base, allDay: true, start: d, end: addDays(d, 1) });
    }
  }
  return out;
}

/**
 * What the Turnos card gets: the types and, for each person the screen shows, the type of every day from `from` on
 * ('' = off).
 */
export function shiftsAnswer(cfg, screen, from, days) {
  const s = cfg?.family?.shifts;
  if (!s) return { types: [], from, people: [] };
  return {
    types: s.types.map((t) => ({ id: t.id, name: t.name, code: shiftCode(t), color: t.color, from: t.from, to: t.to })),
    from,
    people: peopleOf(cfg.family, screen).map(({ m, p }) => ({ id: m.id, days: Array.from({ length: days }, (_, i) => shiftOn(p, addDays(from, i)) ?? '') })),
  };
}
