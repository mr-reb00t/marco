// "Juntar eventos repetidos" (#65, calendar.mergeDuplicates): the same event in two calendars (New Year's Eve in two
// holiday calendars, one invitation in two accounts) shows once. Pure; server/calendars.js computeDetailed runs it on
// the detailed events after the event rules, and Marco Cloud's events.js can call it the same way.
import { fold } from './lib/text.js';
import { LOCAL_SOURCE_ID, BIRTHDAYS_SOURCE_ID, SHIFTS_SOURCE_ID } from './defaults.js';
import { sourcePrivacyMode } from './privacy.js';

/** How much of a calendar private mode shows (the same scale as the birthday copies in server/calendars.js). */
const SHOWN = { hide: 0, busy: 1, keep: 2 };
const MAX_BUCKET = 500;

/**
 * Stays and birthdays are never merged: two flats booked on the same dates are two stays even when both say
 * "Reserved", and birthdays have their own dedupe (Marco's list against Google Contacts) that keeps the age.
 */
const eligible = (e) => !e.hidden && e.kind !== 'airbnb' && e.kind !== 'birthdays' && e.sourceId !== BIRTHDAYS_SOURCE_ID && e.sourceId !== SHIFTS_SOURCE_ID;

/** Title as the calendar has it (before rename rules), lower case, without accents, spaces collapsed. */
export const dedupeTitle = (e) => fold(e.originalTitle ?? e.title).replace(/\s+/g, ' ').trim();

/** Same days (all-day) or the same instants (timed). */
const timeKey = (e) => (e.allDay ? `d|${e.start}|${e.end}` : `t|${Date.parse(e.start)}|${Date.parse(e.end)}`);

const sameEvent = (a, b) => (a.dupTitle !== '' && a.dupTitle === b.dupTitle) || (!!a.uid && a.uid === b.uid);

/** Calendar order of the admin: the connected calendars as listed, then Marco's own events, then the birthdays. */
export function calendarOrder(cfg) {
  return [...cfg.calendar.sources.map((s) => s.id), LOCAL_SOURCE_ID, BIRTHDAYS_SOURCE_ID];
}

/**
 * Detailed events (calendars.js buildSourceEvents with `detail: true`) with the repeated copies marked
 * `hidden: true, duplicateOf: <sourceId of the copy that stays>`. Two events are the same when they start and end
 * together and have the same title (before rename rules, case and accents aside) or the same iCal UID (`icalUid`),
 * and come from different calendars. Hidden events take no part, so a hidden copy never removes a visible one.
 *
 * The copy that stays is the one of the calendar private mode shows more (so private mode can never make the event
 * disappear), then the one of the calendar earliest in `order`. A copy flagged as a countdown passes the flag to the
 * one that stays, unless that one is shown more in private mode. Each calendar's copy is merged into at most one copy of another calendar: two events of one
 * calendar are never merged with each other.
 *
 * @param {object[]} events
 * @param {{ order: string[], shown?: (sourceId: string) => number }} opts
 * @returns {object[]} a new array in the same order (changed events are copies)
 */
export function mergeDuplicateEvents(events, { order, shown = () => 0 }) {
  const rank = new Map(order.map((id, i) => [id, i]));
  const buckets = new Map();
  events.forEach((e, i) => {
    if (!eligible(e)) return;
    const k = timeKey(e);
    if (!buckets.has(k)) buckets.set(k, []);
    buckets.get(k).push({ i, sourceId: e.sourceId, dupTitle: dedupeTitle(e), uid: e.icalUid || '', shown: shown(e.sourceId), pos: rank.get(e.sourceId) ?? order.length });
  });
  const out = events.slice();
  for (const list of buckets.values()) {
    // a feed with hundreds of events at one same moment is not a calendar worth comparing (and would cost n²)
    if (list.length > MAX_BUCKET) continue;
    if (list.length < 2 || new Set(list.map((c) => c.sourceId)).size < 2) continue;
    list.sort((a, b) => b.shown - a.shown || a.pos - b.pos || a.i - b.i);
    /** copies that stay, each with the calendars it has already taken a copy from */
    const kept = [];
    for (const c of list) {
      const into = kept.find((k) => k.sourceId !== c.sourceId && !k.took.has(c.sourceId) && sameEvent(k, c));
      if (!into) {
        kept.push({ ...c, took: new Set() });
        continue;
      }
      into.took.add(c.sourceId);
      out[c.i] = { ...out[c.i], hidden: true, duplicateOf: into.sourceId };
      // a countdown never moves onto a copy private mode shows more than the one the owner flagged
      if (events[c.i].countdown && !out[into.i].countdown && into.shown <= c.shown) out[into.i] = { ...out[into.i], countdown: true };
    }
  }
  return out;
}

/** mergeDuplicateEvents with the calendar order and private modes of a stored config. */
export function mergeDuplicatesFor(cfg, events) {
  return mergeDuplicateEvents(events, { order: calendarOrder(cfg), shown: (id) => SHOWN[sourcePrivacyMode(cfg, id)] ?? 0 });
}
