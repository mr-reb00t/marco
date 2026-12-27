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

/** What a reading may still take: `room` instances and `ms` of work. `limited`: something was left out. */
export const icsBudget = () => ({ room: MAX_INSTANCES_TOTAL, ms: EXPAND_MS, limited: false });

/** The events of a list (trimIcs) with the days of each that were changed next to it. */
function byUid(events) {
  const out = new Map();
  for (const lines of events) {
    const uid = lines.find((l) => /^UID[;:]/i.test(l)) ?? lines;
    if (!out.has(uid)) out.set(uid, []);
    out.get(uid).push(lines);
  }
  return out.values();
}

export async function parseIcsText(text, budget = icsBudget()) {
  if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('Not an iCalendar file (missing BEGIN:VCALENDAR)');
  const { zones, pieces, limited } = trimIcs(text, dateOnlyToString(new Date()));
  if (limited) budget.limited = true;
  const out = [];
  let failed = null;
  const read = async (events) => {
    const t = icsText(zones, events);
    warmZones(t);
    return Object.values(await ical.async.parseICS(t)).filter((c) => c?.type === 'VEVENT' && c.start instanceof Date && !Number.isNaN(c.start.getTime()));
  };
  for (const events of pieces) {
    try {
      for (const e of await read(events)) out.push(e);
      continue;
    } catch (err) { failed = err; }
    // one of them cannot be read: one by one, and that one without its rule or not at all
    budget.limited = true;
    for (const e of byUid(events)) {
      const found = await read(e).catch(() => read(e.map((lines) => lines.filter((l) => !/^RRULE/i.test(l))))).catch(() => []);
      for (const x of found) out.push(x);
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
/** Work on the repetitions of one calendar before the rest of them are left out (a calendar of 5 MB takes 0.3 s). */
const EXPAND_MS = 3000;

const base = (ev) => [{ start: ev.start, end: ev.end, summary: ev.summary, isFullDay: ev.datetype === 'date' || ev.start?.dateOnly, event: ev }];

/** The times of an event in [fromDate, toDate). What would take too long is shown once, on the day it starts. */
function instancesOf(ev, fromDate, toDate, budget) {
  if (!ev.rrule) return ical.expandRecurringEvent(ev, { from: fromDate, to: toDate, expandOngoing: true });
  const rule = ev.rrule.options;
  if (budget.ms <= 0 || ruleTooMuch(rule, ev.start, toDate) || (ev.exdate && Object.keys(ev.exdate).length > 2 * ICS_LIMITS.skipped)) {
    budget.limited = true;
    return base(ev);
  }
  let to = toDate;
  // HOURLY: clamp the expansion window so a single rule cannot produce thousands of instances.
  if (rule.freq === 'HOURLY' && to - fromDate > 62 * DAY) to = new Date(fromDate.getTime() + 62 * DAY);
  const began = performance.now();
  try {
    return ical.expandRecurringEvent(ev, { from: fromDate, to, expandOngoing: true });
  } finally {
    budget.ms -= performance.now() - began;
  }
}

/**
 * Expand parsed VEVENTs into instances overlapping [fromDate, toDate) (Date instants; margin applied by caller).
 * `occ: true` also says which time of its series each instance is ({ recurring, occ }: the day, or the instant as ISO, the
 * rule gives it, whatever a changed day moved it to), for the calendars Marco writes to. `budget` (icsBudget): shared by
 * the parts of one calendar.
 */
export function expandEvents(vevents, fromDate, toDate, { occ = false, budget = icsBudget() } = {}) {
  const out = [];
  for (const ev of vevents) {
    if (budget.room <= 0) { budget.limited = true; break; }
    if (String(ev.status || '').toUpperCase() === 'CANCELLED') continue;
    let instances;
    try {
      instances = instancesOf(ev, fromDate, toDate, budget);
      if (instances.length > MAX_INSTANCES_PER_EVENT) {
        instances = instances.slice(0, MAX_INSTANCES_PER_EVENT);
        budget.limited = true;
      }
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
      if (budget.room <= 0) { budget.limited = true; break; }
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
      budget.room--;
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
