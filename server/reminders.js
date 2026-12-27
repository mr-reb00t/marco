// Reminders of events on the screens and when to leave for them (core/remindersCore.js). Events come from the calendars'
// own cache; what was already said is kept in data/notices.json, so neither a restart nor an edited title repeats it.
// Travel times are asked of Google with the owner's key through server/commute.js, a few times per event and at most
// leave.perDay times a day in all.
import { getConfig } from './store.js';
import { getDetailedEvents } from './calendars.js';
import { commuteKey, travelTime } from './commute.js';
import { screenPrivacy } from './privacy.js';
import { screenSourceIds } from './core/screens.js';
import { noticesOf } from './core/noticesCore.js';
import { addDays, localDate } from './core/lib/tz.js';
import {
  destinationOf, dropOld, dueReminders, isPlace, keyUntil, LEAVE_AHEAD_MS, leaveAskDue, leaveAt, leaveDue, leaveKeys, remindable, showSeconds, TRIP_MAX_SEC,
} from './core/remindersCore.js';
import { reminderWords } from './core/noticeWords.js';
import { noticeState, noticesChanged, say } from './noticeState.js';

let clock = () => Date.now();
let eventsOf = getDetailedEvents;
let travel = travelTime;
let hasKey = () => Boolean(commuteKey());
/** Tests replace the clock, the calendars and the travel times; no argument restores them. */
export function setRemindersDeps({ now = null, events = null, trip = null } = {}) {
  clock = now || (() => Date.now());
  eventsOf = events || getDetailedEvents;
  travel = trip || travelTime;
  hasKey = trip ? () => true : () => Boolean(commuteKey());
}

const memory = () => {
  const st = noticeState();
  st.reminders ??= {};
  const r = st.reminders;
  r.sent ??= {};
  r.trips ??= {};
  r.asks ??= { date: '', n: 0 };
  return r;
};

/**
 * The screens that get reminders now, each with the calendars it shows: chosen (or all), announcements on, not private.
 * A screen without a calendar gets them only when it was chosen, from every calendar.
 */
function targets(cfg, s, now) {
  const all = screenSourceIds(cfg, null);
  return cfg.screens
    .filter((x) => (s.screenIds.length ? s.screenIds.includes(x.id) : x.calendar.enabled) && x.alerts.enabled !== false && !screenPrivacy(cfg, x, new Date(now)).active)
    .map((x) => ({ id: x.id, sources: x.calendar.enabled ? screenSourceIds(cfg, x) : all }));
}
const screensOf = (list, e) => list.filter((t) => e.sources.some((id) => t.sources.includes(id))).map((t) => t.id);

function show(cfg, e, screenIds, { sound, leave = null }, now) {
  const tz = cfg.datetime.timezone;
  const event = { title: String(e.title).slice(0, 100), at: new Date(Date.parse(e.start)).toISOString(), ...leave };
  return say({
    screenIds, kind: 'reminder', by: 'reminder', extra: { look: 'quiet', event },
    // the words for a display that does not work them out itself, and for the admin's history
    make: (lang, format24) => {
      const w = reminderWords(event, now, { lang, tz, format24 });
      return { title: w.title.slice(0, 120), body: w.body.slice(0, 500), emoji: leave ? '🚗' : e.emoji || '⏰', style: 'info', durationSec: showSeconds(e, now), sound };
    },
  });
}

/** One look (server/notices.js): shows what is due. Returns when the next reminder is (ms), or null. */
export async function tickReminders() {
  const cfg = getConfig();
  const s = noticesOf(cfg).reminders;
  if (!s.enabled) return null;
  const now = clock();
  const list = targets(cfg, s, now);
  if (!list.length) return null;
  const tz = cfg.datetime.timezone;
  const today = localDate(new Date(now), tz);
  const { detailed } = await eventsOf({ from: today, to: addDays(today, 1 + Math.ceil(Math.max(...s.minutes) / 1440)), screen: null });
  const events = remindable(detailed, s.sourceIds).filter((e) => Date.parse(e.start) > now - 10 * 60_000 && screensOf(list, e).length);
  const m = memory();
  const before = Object.keys(m.sent).length;
  m.sent = dropOld(m.sent, now);
  let changed = Object.keys(m.sent).length !== before;
  const { due, next } = dueReminders(events, { minutes: s.minutes, sent: m.sent, now });
  for (const d of due) {
    show(cfg, d.event, screensOf(list, d.event), { sound: s.sound }, now);
    for (const k of d.keys) m.sent[k] = keyUntil(d.event);
    changed = true;
  }
  if (changed) noticesChanged(due.length > 0);
  if (s.leave.enabled && s.leave.origin && hasKey()) await tickLeave(cfg, s, events, list, now, today);
  return next;
}

async function tickLeave(cfg, s, events, list, now, today) {
  const m = memory();
  const { marginMin, mode, origin, perDay } = s.leave;
  for (const [k, t] of Object.entries(m.trips)) if (!(t.until > now)) delete m.trips[k];
  if (m.asks.date !== today) m.asks = { date: today, n: 0 };
  for (const e of events) {
    const start = Date.parse(e.start);
    if (start <= now || start - now > LEAVE_AHEAD_MS || !isPlace(e.location) || leaveKeys(e).some((k) => k in m.sent)) continue;
    // another place, starting point or way of travelling is another trip
    const key = [e.ids[0], mode, origin, e.location].join('|');
    let trip = m.trips[key];
    if (leaveAskDue(e, trip, { now, marginMin }) && m.asks.n < perDay) {
      const r = await travel({ origin, destination: destinationOf(e.location, cfg.weather.locationName), mode });
      if (r.asked) m.asks.n++;
      const ok = r.seconds > 0 && r.seconds <= TRIP_MAX_SEC;
      trip = { asks: (trip?.asks ?? 0) + 1, askedAt: now, seconds: ok ? r.seconds : r.seconds > 0 ? 0 : trip?.seconds ?? 0, until: keyUntil(e) };
      m.trips[key] = trip;
      noticesChanged(true);
    }
    if (!leaveDue(e, trip, { now, marginMin, sent: m.sent })) continue;
    show(cfg, e, screensOf(list, e), {
      sound: s.sound,
      leave: { leaveAt: new Date(leaveAt(e, trip, marginMin)).toISOString(), tripMin: Math.max(1, Math.round(trip.seconds / 60)), traffic: mode === 'driving' },
    }, now);
    for (const k of leaveKeys(e)) m.sent[k] = keyUntil(e);
    noticesChanged(true);
  }
}

/** For the Avisos page: the Google requests of today. */
export function leaveStatus() {
  const cfg = getConfig();
  const m = memory();
  const today = localDate(new Date(clock()), cfg.datetime.timezone);
  return { keySet: hasKey(), asksToday: m.asks.date === today ? m.asks.n : 0 };
}

/** "Probar": a reminder as it will look, on the screens chosen (saved or not). Private screens stay without it. */
export function testReminder(screenIds, title) {
  const cfg = getConfig();
  const now = clock();
  const ids = targets(cfg, { screenIds }, now).map((t) => t.id);
  if (!ids.length) return 0;
  const e = { title, start: new Date(now + 15 * 60_000).toISOString(), emoji: '' };
  return show(cfg, e, ids, { sound: noticesOf(cfg).reminders.sound }, now);
}

