// Reminders of events on screen ("En 15 minutos: Dentista") and when to leave for one ("Sal a las 17:10"). Pure: the
// events, the clock and what was already said come from the caller (server/reminders.js), which keeps `sent` across
// restarts. Every moment is an instant (ms), so time zones and clock changes need no special case.
import { fold, hash } from './lib/text.js';

const MIN = 60_000;
/** A reminder that could not be given on time (a restart, a screen that was private) still is, this late at most. */
const LATE_MAX = 15 * MIN;
/** How long a reminder stays on screen. */
export const REMINDER_SHOW_MS = Object.freeze({ min: MIN, max: 10 * MIN, atStart: 3 * MIN });
/** Travel is only looked up for events that start within this. */
export const LEAVE_AHEAD_MS = 4 * 60 * MIN;
/** "Sal a las…" comes this long before it is time to leave. */
export const LEAVE_BEFORE_MS = 10 * MIN;
/** Google is asked at most this many times for one event. */
export const LEAVE_ASKS_MAX = 4;

/**
 * What identifies an occurrence: its calendar, its id there and when it starts. A new title is the same reminder; a
 * new time is another one.
 */
export const occurrenceKey = (e) => hash(`${e.sourceId}|${e.itemId ?? e.id}|${Date.parse(e.start)}`, 16);
/** The same thing in two calendars gives one reminder. */
const twinKey = (e) => hash(`${fold(e.title)}|${Date.parse(e.start)}`, 16);

/**
 * Events a reminder may be about: with a time, not hidden by a rule, of a calendar the owner left on. The copies of an
 * event in several calendars become one, with every calendar it is in (`sources`) and the ids of all of them (`ids`).
 */
export function remindable(events, sourceIds = null) {
  const out = new Map();
  for (const e of events) {
    if (e.allDay || (e.hidden && !e.duplicateOf) || (sourceIds !== null && !sourceIds.includes(e.sourceId)) || !Number.isFinite(Date.parse(e.start))) continue;
    const twin = twinKey(e);
    const had = out.get(twin);
    if (!had) out.set(twin, { ...e, sources: [e.sourceId], ids: [occurrenceKey(e)], twin });
    else {
      had.sources.push(e.sourceId);
      had.ids.push(occurrenceKey(e));
      had.location ||= e.location;
    }
  }
  return [...out.values()].sort((x, y) => Date.parse(x.start) - Date.parse(y.start));
}

const keysOf = (e, what) => [e.twin, ...e.ids].map((k) => `${k}|${what}`);

/**
 * The reminders due at `now` for remindable() events: [{ event, minutes, keys }], and `next`, when to look again (ms) or
 * null. `sent` = keys already given. An event with several due at once (15 and 5 minutes, after a restart) gives only
 * the closest one. `keys` is what the caller stores once it was shown (keyUntil: how long to keep them).
 */
export function dueReminders(events, { minutes, sent, now }) {
  const due = [];
  let next = null;
  for (const e of events) {
    const start = Date.parse(e.start);
    const passed = [];
    for (const m of minutes) {
      const at = start - m * MIN;
      if (at > now) { if (next === null || at < next) next = at; continue; }
      const late = now - at;
      if (m === 0 ? late > REMINDER_SHOW_MS.atStart : now >= start || late > Math.min(m * MIN, LATE_MAX)) continue;
      passed.push(m);
    }
    if (!passed.length) continue;
    const m = Math.min(...passed);
    if (keysOf(e, m).some((k) => k in sent)) continue;
    due.push({ event: e, minutes: m, keys: passed.flatMap((x) => keysOf(e, x)) });
  }
  return { due, next };
}

/** How long a key is kept: past the event, so an edit of the title or a restart never brings the reminder back. */
export const keyUntil = (event) => Math.max(Date.parse(event.end) || 0, Date.parse(event.start)) + 24 * 60 * MIN;
export const dropOld = (sent, now) => Object.fromEntries(Object.entries(sent ?? {}).filter(([, until]) => until > now));

/** Seconds a reminder stays: until the event starts, ten minutes at most. */
export function showSeconds(event, now) {
  const left = Date.parse(event.start) - now;
  return Math.round((left <= 0 ? REMINDER_SHOW_MS.atStart : Math.min(REMINDER_SHOW_MS.max, Math.max(REMINDER_SHOW_MS.min, left))) / 1000);
}

// ---- when to leave ------------------------------------------------------------------------------------------------

const ONLINE = /https?:\/\/|\bwww\.|\b(?:zoom|teams|meet|webex|skype|jitsi|online|remote|en línea|videollamada|videoconferen|telefon|phone call|on-?line)\b/i;
/** A place someone travels to: not a link, a call or a bare room number. */
export const isPlace = (location) => typeof location === 'string' && location.trim().length >= 4 && /\p{L}{3}/u.test(location) && !ONLINE.test(location);

/**
 * Whether to ask for the travel time of an event now. `trip` = what is known: { asks, askedAt, seconds } or undefined.
 * Asked first when the event comes within LEAVE_AHEAD_MS, again an hour before leaving, and again when it is nearly
 * time: the traffic of three hours ago says little.
 */
export function leaveAskDue(event, trip, { now, marginMin }) {
  const start = Date.parse(event.start);
  if (start <= now || start - now > LEAVE_AHEAD_MS) return false;
  if (!trip) return true;
  if (trip.asks >= LEAVE_ASKS_MAX) return false;
  // no answer: once more after a while
  if (!(trip.seconds > 0)) return now - trip.askedAt >= 30 * MIN;
  const leave = leaveAt(event, trip, marginMin);
  if (leave <= now) return false;
  const left = leave - now;
  const age = now - trip.askedAt;
  return (left <= 60 * MIN && age >= 45 * MIN) || (left <= LEAVE_BEFORE_MS + 5 * MIN && age >= 12 * MIN);
}

/** When to leave (ms), on a whole minute. */
export const leaveAt = (event, trip, marginMin) => Math.floor((Date.parse(event.start) - trip.seconds * 1000 - marginMin * MIN) / MIN) * MIN;

/** Whether "Sal a las…" is due: from ten minutes before leaving until the event starts, once per event and time. */
export function leaveDue(event, trip, { now, marginMin, sent }) {
  if (!(trip?.seconds > 0) || leaveKeys(event).some((k) => k in sent)) return false;
  const at = leaveAt(event, trip, marginMin);
  return now >= at - LEAVE_BEFORE_MS && now < Math.min(Date.parse(event.start), at + LATE_MAX);
}
export const leaveKeys = (event) => keysOf(event, 'leave');

/** A trip longer than this is Google finding a place of the same name far away, not where the family goes. */
export const TRIP_MAX_SEC = 3 * 3600;

/**
 * What to ask Google for: the event's place, with the household's town when it is only a name ("Clínica Sonrisa"), so
 * it is not looked up at the other end of the world.
 */
export function destinationOf(location, town = '') {
  const l = location.replace(/\s+/g, ' ').trim().slice(0, 160);
  return town && !/[,\d]/.test(l) ? `${l}, ${town}`.slice(0, 200) : l;
}
