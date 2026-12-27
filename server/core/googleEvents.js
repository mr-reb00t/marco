// Writing to Google Calendar (B1): which events the account may change, and drafts as Google events and back. Pure;
// the requests are server/google.js.
import { addDays } from './lib/tz.js';
import { draftDates, fromFirstDay } from './eventDraft.js';
import { dateLine, repeatToRrule } from './icsWrite.js';
import { skippedDays } from './icsEdit.js';

/** Create, change and delete events. Asked for only when the owner turns writing on for a calendar. */
export const CAL_WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const WRITES = new Set([CAL_WRITE_SCOPE, 'https://www.googleapis.com/auth/calendar']);
export const calendarWriteGranted = (scope) => String(scope || '').split(/\s+/).some((s) => WRITES.has(s));

/** The account may change this calendar (`accessRole` of the calendar; not known yet: maybe). */
export const roleWrites = (role) => (role ? role === 'owner' || role === 'writer' : undefined);

/**
 * The account may change this event: a normal one, not locked, and its own (an invitation from somebody else is
 * theirs, unless they let the guests change it).
 */
export function googleEditable(it) {
  if (!it || it.locked === true || it.status === 'cancelled') return false;
  if (it.eventType && it.eventType !== 'default') return false;
  return !it.organizer || it.organizer.self === true || it.guestsCanModify === true;
}

const MEMBER_KEY = 'marcoMember';
export const googleMember = (it) => { const v = it?.extendedProperties?.private?.[MEMBER_KEY]; return typeof v === 'string' && v ? v : null; };

/** The repeat rule of a series: its RRULE, '' when there are several rules or extra dates (nothing Marco can say). */
export function googleRrule(it) {
  const rules = (Array.isArray(it?.recurrence) ? it.recurrence : []).filter((l) => typeof l === 'string' && !/^EXDATE/i.test(l));
  return rules.length === 1 && /^RRULE:/i.test(rules[0]) ? rules[0] : '';
}

/** Google's ids: base32hex, so a new event keeps one id from the first moment (and a repeated request makes no second one). */
export const googleId = (hex) => `marco${String(hex).toLowerCase().replace(/[^0-9a-v]/g, '')}`;

const time = (d, date, hhmm, tz, patch) => (d.allDay
  ? { date, ...(patch ? { dateTime: null, timeZone: null } : {}) }
  : { dateTime: `${date}T${hhmm}:00`, timeZone: tz, ...(patch ? { date: null } : {}) });

/**
 * The body of an insert (`before` null) or of a patch with only what changed. `before`: the event as Google has it;
 * `series`: the draft is of the whole series (its rule goes along).
 */
export function googleBody(draft, { changed, tz, before = null, series = true }) {
  const patch = before !== null;
  const d = series ? fromFirstDay(draft) : draft;
  const on = (k) => !patch || changed.includes(k);
  const out = {};
  if (on('title')) out.summary = d.title;
  if (on('location')) out.location = d.location;
  if (on('notes')) out.description = d.notes;
  if (on('when')) {
    out.start = time(d, d.date, d.startTime, tz, patch);
    out.end = time(d, d.allDay ? addDays(d.endDate, 1) : d.endDate, d.endTime, tz, patch);
  }
  if (series && d.repeat.freq !== 'custom' && (patch ? changed.includes('repeat') || (changed.includes('when') && d.repeat.freq !== 'none') : d.repeat.freq !== 'none')) {
    const rrule = repeatToRrule(d, tz);
    const skipped = rrule && patch ? skippedDays(before.recurrence ?? [], tz).filter((day) => draftDates(d, day, day).length) : [];
    out.recurrence = rrule ? [`RRULE:${rrule}`, ...skipped.map((day) => dateLine('EXDATE', { allDay: d.allDay, date: day, time: d.startTime }, tz))] : null;
  }
  if (patch ? changed.includes('memberId') : d.memberId) out.extendedProperties = { private: { [MEMBER_KEY]: d.memberId } };
  return out;
}
