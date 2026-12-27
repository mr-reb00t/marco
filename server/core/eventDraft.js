// What a person types for an event (a touch screen, the phone dashboard, another part of Marco): the draft every
// calendar understands, checked here and turned into a local event, an iCalendar component, a Google event or a Graph
// event by the other modules. Dates and times are the household's (datetime.timezone). Pure.
//
// draft: { title, allDay, date, endDate, startTime, endTime, repeat, location, notes, memberId }
//   date, endDate   YYYY-MM-DD, both inclusive
//   startTime, endTime  HH:MM ('' when it lasts all day); endTime is on endDate
//   repeat          { freq: 'none' | 'weekly' | 'monthly' | 'yearly', interval, until, weekdays } as in local events,
//                   or { freq: 'custom' }: a rule of another app Marco cannot write (it is kept as it is)
//   memberId        whose it is (family.members[].id) or null
import { addDays, daysBetween, isDateStr, localDate, zonedParts } from './lib/tz.js';
import { occurrenceDates, weekdayOf, zonedTime } from './localEvents.js';

export const TITLE_MAX = 120;
export const LOCATION_MAX = 120;
export const NOTES_MAX = 1000;
/** How far back and ahead of today a new event may be (what a screen can show: routes/public.js /events). */
export const DRAFT_DAYS_BACK = 366;
export const DRAFT_DAYS_AHEAD = 731;
/** An event is at most this long (days). */
const MAX_SPAN = 366;
const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const line = (v) => (typeof v === 'string' ? v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim() : '');
const block = (v) => (typeof v === 'string' ? v.replace(CONTROL, '').replace(/\r\n?/g, '\n').trim() : '');
const pad = (n) => String(n).padStart(2, '0');
/** A day that exists (30 February does not). */
const isDay = (s) => isDateStr(s) && addDays(s, 0) === s;

export const noRepeat = () => ({ freq: 'none', interval: 1, until: null, weekdays: [] });
/** Every day, as Marco stores it: weekly on the seven days. */
export const isDaily = (r) => r?.freq === 'weekly' && r.interval === 1 && r.weekdays?.length === 7;

/** An hour after `hhmm`, never past midnight. '' when no minute of the day is left. */
export function hourLater(hhmm) {
  if (hhmm >= '23:59') return '';
  const h = Number(hhmm.slice(0, 2));
  return h >= 23 ? '23:59' : `${pad(h + 1)}:${hhmm.slice(3)}`;
}

/**
 * `repeat` of a draft: a word ('none', 'daily', 'weekdays', 'weekly', 'monthly', 'yearly') or an object. Null when it
 * is not one.
 */
function readRepeat(raw, date) {
  if (raw === undefined || raw === null || raw === '' || raw === 'none') return noRepeat();
  const r = typeof raw === 'string' ? { freq: raw } : raw;
  if (!isObj(r)) return null;
  if (r.freq === 'none') return noRepeat();
  if (r.freq === 'custom') return { freq: 'custom' };
  const interval = r.interval === undefined || r.interval === null ? 1 : Number(r.interval);
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) return null;
  const until = r.until === undefined || r.until === null || r.until === '' ? null : r.until;
  if (until !== null && (!isDay(until) || until < date)) return null;
  let { freq } = r;
  let weekdays = [];
  if (freq === 'daily' || freq === 'weekdays') {
    if (interval !== 1) return null;
    weekdays = freq === 'daily' ? EVERY_DAY : [1, 2, 3, 4, 5];
    freq = 'weekly';
  } else if (freq === 'weekly') {
    if (r.weekdays !== undefined && r.weekdays !== null) {
      if (!Array.isArray(r.weekdays) || r.weekdays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) return null;
      weekdays = [...new Set(r.weekdays)].sort((a, b) => a - b);
    }
  } else if (freq !== 'monthly' && freq !== 'yearly') return null;
  return { freq, interval, until, weekdays: [...weekdays] };
}

/**
 * Checks a draft. `today`: the household's date, to refuse a new event no screen would show (left out: any date).
 * `members`: ids of family.members; another memberId is dropped (the person may have been removed meanwhile).
 * @returns {{ value: object } | { error: string, path: string }} error: title_required, title_too_long, bad_date,
 *   bad_time, bad_repeat, text_too_long
 */
export function sanitizeDraft(body, { today = '', members = [] } = {}) {
  const b = isObj(body) ? body : {};
  const title = line(b.title);
  if (!title) return { error: 'title_required', path: 'title' };
  if (title.length > TITLE_MAX) return { error: 'title_too_long', path: 'title' };
  const { date } = b;
  if (!isDay(date)) return { error: 'bad_date', path: 'date' };
  if (today && (date < addDays(today, -DRAFT_DAYS_BACK) || date > addDays(today, DRAFT_DAYS_AHEAD))) return { error: 'bad_date', path: 'date' };
  const endDate = b.endDate === undefined || b.endDate === null || b.endDate === '' ? date : b.endDate;
  if (!isDay(endDate) || endDate < date || daysBetween(date, endDate) > MAX_SPAN) return { error: 'bad_date', path: 'endDate' };
  const allDay = b.allDay !== false;
  let startTime = '';
  let endTime = '';
  if (!allDay) {
    if (typeof b.startTime !== 'string' || !HHMM.test(b.startTime)) return { error: 'bad_time', path: 'startTime' };
    ({ startTime } = b);
    endTime = b.endTime === undefined || b.endTime === null || b.endTime === '' ? hourLater(startTime) : b.endTime;
    if (!endTime) return { error: 'bad_time', path: 'startTime' };
    if (typeof endTime !== 'string' || !HHMM.test(endTime) || (endDate === date && endTime <= startTime)) return { error: 'bad_time', path: 'endTime' };
  }
  const repeat = readRepeat(b.repeat, date);
  if (!repeat) return { error: 'bad_repeat', path: 'repeat' };
  const location = line(b.location);
  if (location.length > LOCATION_MAX) return { error: 'text_too_long', path: 'location' };
  const notes = block(b.notes);
  if (notes.length > NOTES_MAX) return { error: 'text_too_long', path: 'notes' };
  const memberId = typeof b.memberId === 'string' && members.includes(b.memberId) ? b.memberId : null;
  return { value: { title, allDay, date, endDate, startTime, endTime, repeat, location, notes, memberId } };
}

const FIELDS = ['title', 'allDay', 'date', 'endDate', 'startTime', 'endTime', 'repeat', 'location', 'notes', 'memberId'];
const minutes = (hhmm) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/**
 * `patch` over `base` (both drafts, the patch with some fields only). A new day without its end keeps the length in
 * days, a new start time without its end keeps the length in minutes (at most until 23:59 of the same day).
 */
export function mergeDraft(base, patch) {
  const p = isObj(patch) ? patch : {};
  const out = { ...base };
  for (const k of FIELDS) if (p[k] !== undefined) out[k] = p[k];
  if (p.date !== undefined && p.endDate === undefined && isDay(p.date)) out.endDate = addDays(p.date, daysBetween(base.date, base.endDate));
  if (out.allDay === false) {
    if (!out.startTime) out.startTime = '09:00';
    if (p.startTime !== undefined && p.endTime === undefined && HHMM.test(p.startTime) && base.startTime && base.date === base.endDate) {
      const end = Math.min(minutes(p.startTime) + minutes(base.endTime) - minutes(base.startTime), 23 * 60 + 59);
      out.endTime = `${pad(Math.floor(end / 60))}:${pad(end % 60)}`;
    } else if (!out.endTime) out.endTime = '';
  }
  return out;
}

const sameRepeat = (a, b) => a.freq === b.freq && (a.freq === 'none' || a.freq === 'custom'
  || (a.interval === b.interval && (a.until ?? null) === (b.until ?? null) && daysOf(a).join() === daysOf(b).join()));
const daysOf = (r) => (r.freq === 'weekly' ? r.weekdays : []);

/** What differs between two drafts: any of 'title', 'location', 'notes', 'when', 'repeat', 'memberId'. */
export function changedFields(a, b) {
  const out = ['title', 'location', 'notes'].filter((k) => (a[k] ?? '') !== (b[k] ?? ''));
  if (['allDay', 'date', 'endDate', 'startTime', 'endTime'].some((k) => a[k] !== b[k])) out.push('when');
  // weekly on "the day it starts" and weekly on that same day are one rule
  if (!sameRepeat(explicitDays(a), explicitDays(b))) out.push('repeat');
  if ((a.memberId ?? null) !== (b.memberId ?? null)) out.push('memberId');
  return out;
}
const explicitDays = (d) => (d.repeat.freq === 'weekly' && !d.repeat.weekdays.length ? { ...d.repeat, weekdays: [weekdayOf(d.date)] } : d.repeat);

/** The local event (config.localEvents.items) of a draft; `keep`: the one it changes (emoji, colour, exceptions). */
export function draftToItem(d, id, keep = null) {
  return {
    id, title: d.title, emoji: keep?.emoji ?? '', color: keep?.color ?? null, location: d.location, notes: d.notes, allDay: d.allDay,
    date: d.date, endDate: d.endDate, startTime: d.startTime, endTime: d.endTime,
    repeat: { ...d.repeat, weekdays: [...(d.repeat.weekdays ?? [])] },
    exceptions: keep && d.repeat.freq !== 'none' ? [...(keep.exceptions ?? [])] : [], countdown: keep?.countdown ?? false,
    ...(d.memberId ? { memberId: d.memberId } : {}),
  };
}

/** The draft of a local event. */
export const itemToDraft = (it) => ({
  title: it.title, allDay: it.allDay !== false, date: it.date, endDate: it.endDate || it.date, startTime: it.startTime || '', endTime: it.endTime || '',
  // weekly on the day it starts: no weekday named, so the rule goes along when that day is moved
  repeat: { ...noRepeat(), ...(it.repeat ?? {}), weekdays: (it.repeat?.weekdays ?? []).filter((x, _, all) => all.length > 1 || x !== weekdayOf(it.date)) },
  location: it.location || '', notes: it.notes || '', memberId: it.memberId ?? null,
});

/** The draft of one instance as the calendars hand it over (calendars.js raw instance): no repeat. */
export function rawToDraft(raw, tz, memberId = null) {
  const base = { title: raw.title || '', repeat: noRepeat(), location: raw.location || '', notes: raw.description || '', memberId };
  if (raw.allDay) return { ...base, allDay: true, date: raw.start, endDate: addDays(raw.end, -1), startTime: '', endTime: '' };
  const hm = (d) => { const p = zonedParts(d, tz); return `${pad(p.h)}:${pad(p.mi)}`; };
  return { ...base, allDay: false, date: localDate(raw.start, tz), endDate: localDate(raw.end, tz), startTime: hm(raw.start), endTime: hm(raw.end) };
}

/** Start and end of a timed draft as instants. */
export const draftInstants = (d, tz) => ({ start: zonedTime(d.date, d.startTime, tz), end: zonedTime(d.endDate, d.endTime, tz) });

/**
 * The same draft starting on its first real day: weekly on Mondays from a Wednesday starts the Monday after. Other
 * calendars count the start day as the first time whatever the rule says.
 */
export function fromFirstDay(d) {
  if (d.repeat.freq !== 'weekly' || !d.repeat.weekdays.length || d.repeat.weekdays.includes(weekdayOf(d.date))) return d;
  const first = occurrenceDates({ date: d.date, repeat: { ...d.repeat, until: null } }, d.date, addDays(d.date, 7 * (d.repeat.interval + 1)))[0];
  return first ? { ...d, date: first, endDate: addDays(d.endDate, daysBetween(d.date, first)) } : d;
}

/** The dates on which a repeating draft starts, inside [from, to]. */
export const draftDates = (d, from, to) => occurrenceDates({ date: d.date, repeat: d.repeat }, from, to);
