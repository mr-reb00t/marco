// Changing one iCalendar object of a CalDAV calendar in place: only what the person changed is written, everything else
// another app keeps in it (alarms, guests, its own X- lines) stays as it was. One object holds an event, its repeat rule
// and the days that differ from it (RECURRENCE-ID). Pure; the requests are server/caldav.js.
import { addDays, isValidTimeZone, localDate, zonedParts } from './lib/tz.js';
import { zonedTime } from './localEvents.js';
import { draftDates, fromFirstDay } from './eventDraft.js';
import { dateLine, escapeText, foldLine, icsDate, icsUtc, repeatToRrule, unescapeText, vcalendar, vevent, vtimezone } from './icsWrite.js';

/** Whose event it is (family.members[].id), as Marco writes it. Other apps keep it and do not show it. */
export const MEMBER_PROP = 'X-MARCO-MEMBER';
const RULE_PROPS = new Set(['RRULE', 'RDATE', 'EXDATE', 'EXRULE']);
const pad = (n, l = 2) => String(n).padStart(l, '0');

// ---------------------------------------------------------------- the tree

function readLine(raw) {
  let quoted = false;
  for (let i = 0; i < raw.length; i++) {
    if (raw[i] === '"') quoted = !quoted;
    else if (raw[i] === ':' && !quoted) {
      const head = raw.slice(0, i);
      return { name: head.split(';', 1)[0].toUpperCase(), head, value: raw.slice(i + 1), raw };
    }
  }
  return { name: raw.toUpperCase(), head: raw, value: '', raw };
}

/** The VCALENDAR of an object: { name, props: [{ name, head, value, raw }], subs: [component] }. Throws when it is not one. */
export function parseIcs(text) {
  const stack = [];
  let root = null;
  for (const raw of String(text).replace(/\r?\n[ \t]/g, '').split(/\r?\n/)) {
    if (!raw) continue;
    const l = readLine(raw);
    if (l.name === 'BEGIN') {
      const c = { name: l.value.trim().toUpperCase(), props: [], subs: [] };
      if (stack.length) stack.at(-1).subs.push(c);
      else root ??= c;
      stack.push(c);
    } else if (l.name === 'END') stack.pop();
    else stack.at(-1)?.props.push(l);
  }
  if (root?.name !== 'VCALENDAR') throw new Error('not an iCalendar object');
  return root;
}

const lines = (c) => [`BEGIN:${c.name}`, ...c.props.map((p) => p.raw), ...c.subs.flatMap(lines), `END:${c.name}`];
export const serializeIcs = (cal) => `${lines(cal).map(foldLine).join('\r\n')}\r\n`;

const get = (c, name) => c.props.find((p) => p.name === name) ?? null;
/** Sets a property (a whole line) where it was, or drops it (null). */
function set(c, name, line) {
  const at = c.props.findIndex((p) => p.name === name);
  c.props = c.props.filter((p) => p.name !== name);
  if (line !== null) c.props.splice(at < 0 ? c.props.length : Math.min(at, c.props.length), 0, readLine(line));
}
const clone = (c) => ({ name: c.name, props: c.props.map((p) => ({ ...p })), subs: c.subs.map(clone) });

// ---------------------------------------------------------------- dates of an object

const tzidOf = (p) => /;TZID="?([^":;]+)"?/i.exec(p.head)?.[1] ?? '';
const isDate = (p) => /^\d{8}$/.test(p.value.trim());

/** A date or time value as { day } (a whole day) or { at: Date }; `tz`: the household's, for times without a zone. */
function readTime(p, value, tz) {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?$/.exec(value.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  if (!m[4]) return { day };
  if (m[7]) return { at: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])) };
  const zone = tzidOf(p) || tz;
  return { at: zonedTime(day, `${m[4]}:${m[5]}`, isValidTimeZone(zone) ? zone : tz) };
}

const sameTime = (a, b) => Boolean(a && b && (a.day ? a.day === b.day : b.at && a.at.getTime() === b.at.getTime()));
/** The household's day of a time. */
const dayOf = (x, tz) => x.day ?? localDate(x.at, tz);

/** `name` for one time of the series, written the way its DTSTART is (a day, a zone, UTC), so every app matches it. */
function likeStart(name, when, start, tz) {
  if (when.day) return `${name};VALUE=DATE:${icsDate(when.day)}`;
  if (isDate(start)) return `${name};VALUE=DATE:${icsDate(localDate(when.at, tz))}`;
  const zone = tzidOf(start);
  if (/Z$/i.test(start.value.trim()) || (zone && !isValidTimeZone(zone))) return `${name}:${icsUtc(when.at)}`;
  const p = zonedParts(when.at, zone || tz);
  return `${name}${zone ? `;TZID=${zone}` : ''}:${pad(p.y, 4)}${pad(p.m)}${pad(p.d)}T${pad(p.h)}${pad(p.mi)}${pad(p.s)}`;
}

/** The event with its rule (`master`) and the days that differ (`others`) of an object. */
function eventsOf(cal) {
  const evs = cal.subs.filter((c) => c.name === 'VEVENT');
  return { master: evs.find((e) => !get(e, 'RECURRENCE-ID')) ?? null, others: evs.filter((e) => get(e, 'RECURRENCE-ID')) };
}
const ridOf = (e, tz) => { const p = get(e, 'RECURRENCE-ID'); return readTime(p, p.value, tz); };

/** What the object says about itself: does it repeat, its rule and whose it is (`occ`: of that one day). */
export function objectInfo(text, tz, occ = null) {
  const { master, others } = eventsOf(parseIcs(text));
  const e = (occ && others.find((x) => sameTime(ridOf(x, tz), occ))) || master || others[0];
  if (!e) return null;
  const rules = master ? master.props.filter((p) => p.name === 'RRULE' || p.name === 'RDATE' || p.name === 'EXRULE') : [];
  return {
    recurring: rules.length > 0,
    // several rules, or extra dates: nothing Marco can write down
    rrule: rules.length === 1 && rules[0].name === 'RRULE' ? rules[0].value : '',
    memberId: unescapeText(get(e, MEMBER_PROP)?.value ?? '') || null,
    // an invitation from somebody else: their calendar decides
    invited: Boolean(get(e, 'ORGANIZER') && e.props.some((p) => p.name === 'ATTENDEE')),
  };
}

/** The household's days a series leaves out, from its EXDATE lines (those of an object, or of Google's `recurrence`). */
export const skippedDays = (exdates, tz) => [...new Set(exdates.map((l) => (typeof l === 'string' ? readLine(l) : l)).filter((p) => p.name === 'EXDATE')
  .flatMap((p) => p.value.split(',').map((v) => readTime(p, v, tz))).filter(Boolean).map((x) => dayOf(x, tz)))];

// ---------------------------------------------------------------- changes

function touch(e, now) {
  set(e, 'DTSTAMP', `DTSTAMP:${icsUtc(now)}`);
  set(e, 'LAST-MODIFIED', `LAST-MODIFIED:${icsUtc(now)}`);
  set(e, 'SEQUENCE', `SEQUENCE:${(Number(get(e, 'SEQUENCE')?.value) || 0) + 1}`);
}

/** The words of a draft, only those in `changed`. */
function writeWords(e, d, changed) {
  if (changed.includes('title')) set(e, 'SUMMARY', `SUMMARY:${escapeText(d.title)}`);
  if (changed.includes('location')) set(e, 'LOCATION', d.location ? `LOCATION:${escapeText(d.location)}` : null);
  if (changed.includes('notes')) {
    set(e, 'DESCRIPTION', d.notes ? `DESCRIPTION:${escapeText(d.notes)}` : null);
    set(e, 'X-ALT-DESC', null);
  }
  if (changed.includes('memberId')) set(e, MEMBER_PROP, d.memberId ? `${MEMBER_PROP}:${escapeText(d.memberId)}` : null);
}

function writeWhen(e, d, tz) {
  set(e, 'DTSTART', dateLine('DTSTART', { allDay: d.allDay, date: d.date, time: d.startTime }, tz));
  const end = dateLine('DTEND', { allDay: d.allDay, date: d.allDay ? addDays(d.endDate, 1) : d.endDate, time: d.endTime }, tz);
  if (get(e, 'DURATION')) set(e, 'DURATION', null);
  set(e, 'DTEND', end);
}

/** The household's zone is described in the object once a time of it is used. */
function ensureZone(cal, tz, d, now) {
  if (d.allDay || tz === 'UTC' || tz === 'Etc/UTC') return;
  if (cal.subs.some((c) => c.name === 'VTIMEZONE' && get(c, 'TZID')?.value === tz)) return;
  const [zone] = parseIcs(['BEGIN:VCALENDAR', ...vtimezone(tz, Number(d.date.slice(0, 4)), now), 'END:VCALENDAR'].join('\r\n')).subs;
  cal.subs.unshift(zone);
}

/** A new object with one event. */
export function newObject(d, { uid, tz, now }) {
  const extra = [...(d.allDay ? ['TRANSP:TRANSPARENT'] : []), ...(d.memberId ? [`${MEMBER_PROP}:${escapeText(d.memberId)}`] : [])];
  return vcalendar({ events: [vevent(d, { uid, tz, stamp: now, extra })], tz, fromYear: Number(d.date.slice(0, 4)), now });
}

/** One day of the series changed: that day gets an event of its own in the object. `occ`: { day } or { at }. */
export function editOne(text, { occ, draft, changed, tz, now }) {
  const cal = parseIcs(text);
  const { master, others } = eventsOf(cal);
  let e = others.find((x) => sameTime(ridOf(x, tz), occ));
  if (!e) {
    if (!master) throw new Error('event not in the object');
    e = clone(master);
    e.props = e.props.filter((p) => !RULE_PROPS.has(p.name));
    e.props.splice(e.props.findIndex((p) => p.name === 'UID') + 1, 0, readLine(likeStart('RECURRENCE-ID', occ, get(master, 'DTSTART'), tz)));
    cal.subs.push(e);
    writeWhen(e, draft, tz);
    ensureZone(cal, tz, draft, now);
  } else if (changed.includes('when')) {
    writeWhen(e, draft, tz);
    ensureZone(cal, tz, draft, now);
  }
  writeWords(e, draft, changed);
  touch(e, now);
  return serializeIcs(cal);
}

/** The event, or the whole series. */
export function editAll(text, { draft, changed, tz, now }) {
  const cal = parseIcs(text);
  const { master, others } = eventsOf(cal);
  if (!master) throw new Error('event not in the object');
  const d = fromFirstDay(draft);
  const same = (name, was) => others.filter((o) => (get(o, name)?.value ?? '') === was);
  // days with an event of their own follow the words of the series unless theirs were different
  const words = { title: 'SUMMARY', location: 'LOCATION', notes: 'DESCRIPTION', memberId: MEMBER_PROP };
  for (const [field, prop] of Object.entries(words)) {
    if (!changed.includes(field)) continue;
    for (const o of same(prop, get(master, prop)?.value ?? '')) { writeWords(o, d, [field]); touch(o, now); }
  }
  writeWords(master, d, changed);
  if (changed.includes('when') || changed.includes('repeat')) {
    const before = get(master, 'DTSTART');
    const first = dayOf(readTime(before, before.value, tz), tz);
    const skipped = skippedDays(master.props, tz);
    writeWhen(master, d, tz);
    ensureZone(cal, tz, d, now);
    const custom = d.repeat.freq === 'custom';
    // the rule names days and an end time, so it goes with the new day too (one Marco cannot write stays as it was)
    if (!custom) {
      const rrule = repeatToRrule(d, tz);
      for (const name of ['RDATE', 'EXRULE']) set(master, name, null);
      set(master, 'RRULE', rrule ? `RRULE:${rrule}` : null);
    }
    // the days left out and the days that differ go with the new time, those the new rule no longer hits go
    const hits = (day) => (custom ? first === d.date : d.repeat.freq !== 'none' && draftDates(d, day, day).length > 0);
    set(master, 'EXDATE', null);
    for (const day of skipped.filter(hits)) master.props.push(readLine(dateLine('EXDATE', { allDay: d.allDay, date: day, time: d.startTime }, tz)));
    for (const o of others) {
      const day = dayOf(ridOf(o, tz), tz);
      if (hits(day)) set(o, 'RECURRENCE-ID', dateLine('RECURRENCE-ID', { allDay: d.allDay, date: day, time: d.startTime }, tz));
      else cal.subs.splice(cal.subs.indexOf(o), 1);
    }
  }
  touch(master, now);
  return serializeIcs(cal);
}

/** One day of the series left out. */
export function dropOne(text, { occ, tz, now }) {
  const cal = parseIcs(text);
  const { master, others } = eventsOf(cal);
  for (const o of others) if (sameTime(ridOf(o, tz), occ)) cal.subs.splice(cal.subs.indexOf(o), 1);
  if (master) {
    master.props.push(readLine(likeStart('EXDATE', occ, get(master, 'DTSTART'), tz)));
    touch(master, now);
  }
  return serializeIcs(cal);
}
