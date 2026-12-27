// ICS parsing + recurrence expansion (node-ical), producing source-agnostic "raw instances":
// { uid, title, description, location, allDay, start, end }
//   allDay → start/end are 'YYYY-MM-DD' (end exclusive); timed → start/end are Date instants.
import ical from 'node-ical';
import { ICS_LIMITS, icsText, ruleTooMuch, trimIcs } from './core/icsLimits.js';
import { addDays, dateOnlyToString } from './core/lib/tz.js';

const DAY = 86_400_000;

const val = (v) => {
  if (v == null) return '';
  if (typeof v === 'object' && 'val' in v) return String(v.val ?? '');
  return String(v);
};

/** node-ical caches time zone names for good, and a name cut out of a feed keeps that whole feed in memory (#46):
 * each new name is first checked on a tiny calendar of our own. Lines are unfolded first, so a name split across two
 * lines is found too. After 200 names (a feed full of made-up ones) the rest are not warmed: node-ical's cache has
 * no limit of its own, so such a feed may still stay in memory. */
const seenZones = new Set();
function warmZones(text) {
  for (const m of text.replace(/\r?\n[ \t]/g, '').matchAll(/TZID[=:]"?([^":;\r\n]{1,80})/g)) {
    const tz = Buffer.from(m[1], 'utf8').toString('utf8');
    if (seenZones.has(tz) || seenZones.size >= 200) continue;
    seenZones.add(tz);
    try {
      ical.sync.parseICS(`BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:z\r\nDTSTART;TZID=${tz}:20260101T000000\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`);
    } catch { /* ignore */ }
  }
}

/**
 * What a reading may still take: `room` instances and `ms` of work on what repeats, `near` the same for the days around
 * today once those are over, and `again` ms to read events that failed. `limited`: something was left out.
 */
export const icsBudget = () => ({ room: MAX_INSTANCES_TOTAL, ms: EXPAND_MS, near: { room: NEAR_ROOM, ms: NEAR_MS }, again: AGAIN_MS, limited: false });

/** The events of a list (trimIcs) with the days of each that were changed next to it. */
function byUid(events) {
  const out = new Map();
  for (const lines of events) {
    const uid = lines.find((l) => /^UID[;:]/i.test(l)) ?? lines;
    if (!out.has(uid)) out.set(uid, []);
    out.get(uid).push(lines);
  }
  return [...out.values()];
}

export async function parseIcsText(text, budget = icsBudget()) {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('Not an iCalendar file (missing BEGIN:VCALENDAR)');
  const { zones, pieces, limited } = trimIcs(text, dateOnlyToString(new Date()));
  if (limited) budget.limited = true;
  const out = [];
  let failed = null;
  const read = async (t) => {
    const found = Object.values(await ical.async.parseICS(t)).filter((c) => c?.type === 'VEVENT' && c.start instanceof Date && !Number.isNaN(c.start.getTime()));
    for (const e of found) out.push(e);
  };
  const broken = []; // groups with an event in them that cannot be read, the largest first
  for (const events of pieces) {
    const t = icsText(zones, events);
    warmZones(t);
    try {
      await read(t);
    } catch (err) {
      failed = err;
      budget.limited = true;
      broken.push(byUid(events));
    }
  }
  // each in two halves until the one that is wrong is alone: without its rule then, or not at all. The time zones are read
  // every time, so a calendar made for it could take hours: when the time is over, what is left of the groups is left out
  for (let i = 0; i < broken.length && budget.again > 0; i++) {
    const group = broken[i];
    broken[i] = null;
    const half = group.length >> 1;
    const tries = half ? [group.slice(0, half), group.slice(half)] : [group.map((e) => e.map((lines) => lines.filter((l) => !/^RRULE/i.test(l))))];
    for (const part of tries) {
      const began = performance.now();
      await read(icsText(zones, part.flat())).catch(() => { if (half) broken.push(part); });
      budget.again -= performance.now() - began;
    }
  }
  if (failed && !out.length) throw failed;
  return out;
}

function isAllDay(d, inst) {
  return Boolean(inst?.isFullDay || d?.dateOnly || d?.datetype === 'date');
}

const occurrenceOf = (rid, start) => {
  const at = rid instanceof Date ? (rid.dateOnly ? dateOnlyToString(rid) : rid) : start;
  return typeof at === 'string' ? at : at.toISOString();
};

export const MAX_INSTANCES_PER_EVENT = 2000;
export const MAX_INSTANCES_TOTAL = 20000;
/**
 * Work on the repetitions of one calendar, and then on those near today of the events that were left. A calendar of 5 MB
 * takes 0.3 s, and 2 or 3 on a Raspberry Pi; the server does nothing else meanwhile, and a screen waits 15 s at most.
 */
const EXPAND_MS = 8000;
const NEAR_MS = 3000;
const NEAR_ROOM = 10_000;
/** Reading again, in smaller groups, the events next to one that cannot be read. */
const AGAIN_MS = 8000;
/** Days after today that an event over the budget keeps: enough for the next times of what comes that often. */
const NEAR_DAYS = { HOURLY: 3, DAILY: 14, WEEKLY: 35, MONTHLY: 100, YEARLY: 400 };

const base = (ev) => [{ start: ev.start, end: ev.end, summary: ev.summary, isFullDay: ev.datetype === 'date' || ev.start?.dateOnly, event: ev }];

/** The times of an event in [from, to), what they cost taken from `ms` of `pot`. */
function timesOf(ev, from, to, pot) {
  const began = performance.now();
  try {
    return ical.expandRecurringEvent(ev, { from, to, expandOngoing: true });
  } finally {
    if (ev.rrule) pot.ms -= performance.now() - began;
  }
}

/** At most `n` of an event's times, in order: those from a day before `today` on, and earlier ones if there is room. */
function nearest(list, n, today) {
  if (list.length <= n) return list;
  const at = list.findIndex((x) => x.start >= today - DAY);
  const first = Math.min(at < 0 ? list.length : at, list.length - n);
  return list.slice(first, first + n);
}

/**
 * The times of an event in [fromDate, toDate). What would take too long is shown once, on the day it starts; past the
 * budget of the calendar, an event keeps its times near `today` (or near the days asked for, when today is not in them).
 */
function instancesOf(ev, fromDate, toDate, budget, today) {
  const rule = ev.rrule?.options;
  if (rule && (ruleTooMuch(rule, ev.start, toDate) || (ev.exdate && Object.keys(ev.exdate).length > 2 * ICS_LIMITS.skipped))) {
    budget.limited = true;
    return { list: base(ev), pot: budget.room > 0 ? budget : budget.near };
  }
  let from = fromDate;
  let to = toDate;
  // HOURLY: clamp the expansion window so a single rule cannot produce thousands of instances.
  if (rule?.freq === 'HOURLY' && to - from > 62 * DAY) {
    from = new Date(Math.max(from.getTime(), Math.min(today - 7 * DAY, to.getTime() - 62 * DAY)));
    to = new Date(from.getTime() + 62 * DAY);
  }
  if (budget.room > 0 && (!rule || budget.ms > 0)) {
    let list = timesOf(ev, from, to, budget);
    if (list.length > MAX_INSTANCES_PER_EVENT) {
      list = nearest(list, MAX_INSTANCES_PER_EVENT, today);
      budget.limited = true;
    }
    if (list.length <= budget.room) return { list, pot: budget };
  }
  budget.limited = true;
  const { near } = budget;
  if (near.room <= 0 || (rule && near.ms <= 0)) return { list: [], pot: near };
  const last = today + (NEAR_DAYS[rule?.freq] ?? 35) * DAY;
  const list = timesOf(ev, new Date(Math.max(from.getTime(), today - DAY)), new Date(Math.min(to.getTime(), last)), near);
  return { list: nearest(list, near.room, today), pot: near };
}

/**
 * Expand parsed VEVENTs into instances overlapping [fromDate, toDate) (Date instants; margin applied by caller).
 * `occ: true` also says which time of its series each instance is ({ recurring, occ }: the day, or the instant as ISO, the
 * rule gives it, whatever a changed day moved it to), for the calendars Marco writes to. `budget` (icsBudget): shared by
 * the parts of one calendar. `now`: what is kept first when not all fits is near it.
 */
export function expandEvents(vevents, fromDate, toDate, { occ = false, budget = icsBudget(), now = Date.now() } = {}) {
  const out = [];
  const today = Math.min(Math.max(now, fromDate.getTime()), toDate.getTime());
  for (const ev of vevents) {
    if (String(ev.status || '').toUpperCase() === 'CANCELLED') continue;
    let instances;
    let pot = budget;
    try {
      ({ list: instances, pot } = instancesOf(ev, fromDate, toDate, budget, today));
    } catch (err) {
      // Malformed RRULE: fall back to the single base occurrence.
      instances = base(ev);
      budget.limited = true;
      if (process.env.DEBUG) console.warn('[ics] expand failed', ev.uid, err.message);
    }
    // the words of an event are the same every time it comes
    let from = null;
    let words;
    for (const inst of instances) {
      const src = inst.event || ev;
      if (String(src.status || '').toUpperCase() === 'CANCELLED') continue;
      const allDay = isAllDay(inst.start, inst) || ev.datetype === 'date';
      let start, end;
      if (allDay) {
        start = dateOnlyToString(inst.start);
        end = inst.end ? dateOnlyToString(inst.end) : addDays(start, 1);
        if (end <= start) end = addDays(start, 1);
      } else {
        start = new Date(inst.start);
        end = inst.end ? new Date(inst.end) : new Date(start);
        if (!(end >= start)) end = new Date(start); // (also an end that is no date)
        if (end - start > 3 * 366 * DAY) end = new Date(start.getTime() + DAY); // garbage DTEND guard
      }
      if (from !== src) {
        from = src;
        words = {
          title: val(inst.summary ?? src.summary).slice(0, ICS_LIMITS.title),
          description: val(src.description).slice(0, ICS_LIMITS.notes),
          location: val(src.location).slice(0, ICS_LIMITS.location),
        };
      }
      pot.room--;
      out.push({
        uid: String(ev.uid || ''),
        ...words,
        allDay,
        start,
        end,
        ...(occ ? { recurring: Boolean(ev.rrule), occ: occurrenceOf(inst.isOverride ? src.recurrenceid : null, start) } : {}),
      });
    }
  }
  return out;
}
