// The form for an event on a touch screen (B1, eventEdit.ts draws it): what is typed and picked, the draft it becomes,
// and the days of the month to pick from. No DOM, so the tests load it in Node.
import type { EventDraft, EventDraftRepeat, EventWriteError, Lang } from '../shared/types';
import { addDays, diffDays, keyToUTC, startOfWeek, weekdayName, weekdayOfKey } from '../shared/i18n';

/** What was typed is kept this long after the form closed by itself. */
export const KEEP_MS = 60_000;
export const TITLE_MAX = 120;

export interface EditForm extends EventDraft {
  /** 'local' or a source id */
  calendar: string;
  /** the event it changes: its id and start on this screen, and which days of it */
  of: { id: string; start: string; v: string; scope: 'one' | 'all'; series: boolean } | null;
}

export const noRepeat = (): Exclude<EventDraftRepeat, { freq: 'custom' }> => ({ freq: 'none', interval: 1, until: null, weekdays: [] });

/** The next whole hour, for an event of today; 10:00 for another day. */
export function firstHour(day: string, today: string, hour: number): [string, string] {
  const h = day === today ? Math.min(hour + 1, 22) : 10;
  const p = (n: number) => String(n).padStart(2, '0');
  return [`${p(h)}:00`, `${p(h + 1)}:00`];
}

export function newForm(day: string, calendar: string, times: [string, string]): EditForm {
  return { title: '', allDay: false, date: day, endDate: day, startTime: times[0], endTime: times[1], repeat: noRepeat(), memberId: null, calendar, of: null };
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
/** How long it lasts, in minutes (over midnight too). */
export const lengthOf = (f: Pick<EditForm, 'date' | 'endDate' | 'startTime' | 'endTime'>): number => diffDays(f.date, f.endDate) * 1440 + mins(f.endTime) - mins(f.startTime);

/** Another day: the event keeps its length. */
export function withDay(f: EditForm, date: string): EditForm {
  const r = f.repeat;
  const until = r.freq !== 'custom' && r.until && r.until < date ? null : r.freq === 'custom' ? undefined : r.until;
  return { ...f, date, endDate: addDays(date, diffDays(f.date, f.endDate)), repeat: r.freq === 'custom' ? r : { ...r, until: until ?? null } };
}

/** Another start: the end goes along. Another end: an earlier hour is the next morning. */
export function withTime(f: EditForm, which: 'start' | 'end', time: string): EditForm {
  if (which === 'start') {
    const end = mins(time) + Math.max(5, lengthOf(f));
    return { ...f, startTime: time, endTime: hhmm(end), endDate: addDays(f.date, Math.floor(end / 1440)) };
  }
  const days = Math.max(0, diffDays(f.date, f.endDate) - (mins(f.endTime) <= mins(f.startTime) ? 1 : 0));
  return { ...f, endTime: time, endDate: addDays(f.date, days + (mins(time) <= mins(f.startTime) ? 1 : 0)) };
}

export function withAllDay(f: EditForm, allDay: boolean, times: [string, string]): EditForm {
  if (allDay) {
    // a night out until 1:00 is one day
    const over = !f.allDay && f.endTime && diffDays(f.date, f.endDate) === 1 && mins(f.endTime) <= mins(f.startTime);
    return { ...f, allDay, endDate: over ? f.date : f.endDate };
  }
  return f.startTime ? { ...f, allDay } : { ...f, allDay, startTime: times[0], endTime: times[1] };
}

export type RepeatChoice = 'none' | 'daily' | 'weekly' | 'fortnight' | 'monthly' | 'yearly' | 'custom';
export function repeatChoice(r: EventDraftRepeat): RepeatChoice {
  if (r.freq === 'custom') return 'custom';
  if (r.freq === 'none') return 'none';
  if (r.freq === 'weekly') return r.interval === 2 ? 'fortnight' : r.interval > 1 ? 'custom' : r.weekdays.length === 7 ? 'daily' : 'weekly';
  return r.interval > 1 ? 'custom' : r.freq;
}
export function withRepeat(f: EditForm, c: RepeatChoice): EditForm {
  if (c === 'custom') return f;
  const until = f.repeat.freq === 'custom' ? null : f.repeat.until;
  const days = f.repeat.freq === 'weekly' && f.repeat.weekdays.length < 7 ? f.repeat.weekdays : [];
  const repeat = c === 'none' ? noRepeat()
    : c === 'daily' ? { freq: 'weekly' as const, interval: 1, until, weekdays: [0, 1, 2, 3, 4, 5, 6] }
      : c === 'weekly' || c === 'fortnight' ? { freq: 'weekly' as const, interval: c === 'weekly' ? 1 : 2, until, weekdays: days }
        : { freq: c, interval: 1, until, weekdays: [] };
  return { ...f, repeat };
}
/** The days of the week of a weekly event ([] = the day it starts). */
export const daysOfWeek = (f: EditForm): number[] => (f.repeat.freq === 'weekly' ? (f.repeat.weekdays.length ? f.repeat.weekdays : [weekdayOfKey(f.date)]) : []);
/** Adds or takes away a day of the week (never the last one). */
export function toggleWeekday(f: EditForm, day: number): EditForm {
  if (f.repeat.freq !== 'weekly') return f;
  const cur = daysOfWeek(f);
  const next = cur.includes(day) ? cur.filter((d) => d !== day) : [...cur, day].sort((a, b) => a - b);
  if (!next.length || next.length === 7) return f;
  return { ...f, repeat: { ...f.repeat, weekdays: next.length === 1 && next[0] === weekdayOfKey(f.date) ? [] : next } };
}
export const weekdaysText = (lang: Lang, f: EditForm, weekStart: number): string =>
  daysOfWeek(f).sort((a, b) => ((a - weekStart + 7) % 7) - ((b - weekStart + 7) % 7)).map((d) => weekdayName(lang, addDays('2023-01-01', d), 'short')).join(', ');

/** What is sent. */
export function draftOf(f: EditForm): EventDraft {
  const { title, allDay, date, endDate, startTime, endTime, repeat, memberId } = f;
  return { title: title.trim(), allDay, date, endDate, startTime: allDay ? '' : startTime, endTime: allDay ? '' : endTime, repeat, memberId };
}
export const sameForm = (a: EditForm, b: EditForm): boolean => JSON.stringify([draftOf(a), a.calendar]) === JSON.stringify([draftOf(b), b.calendar]);

/** Six weeks around the month of `key` (YYYY-MM-…): [{ key, out }]. */
export function monthDays(month: string, weekStart: number): { key: string; out: boolean }[] {
  const first = `${month.slice(0, 7)}-01`;
  const from = startOfWeek(first, weekStart);
  return Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((key) => ({ key, out: key.slice(0, 7) !== month.slice(0, 7) }));
}
export function shiftMonth(month: string, n: number): string {
  const d = keyToUTC(`${month.slice(0, 7)}-01`);
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 10);
}

/** The words for a change that was not saved (web/shared/i18n.ts). */
const REASONS: Partial<Record<EventWriteError | 'network', string>> = {
  offline: 'eeErrOffline', network: 'eeErrNetwork', conflict: 'eeErrConflict', not_found: 'eeErrGone', no_permission: 'eeErrPermission', read_only: 'eeErrTheirs', reconnect: 'eeErrReconnect',
  rate_limited: 'eeErrMany', events_full: 'eeErrFull', not_allowed: 'eeErrNotAllowed', calendar_off: 'eeErrNotAllowed',
};
export const reasonKey = (code: string): string => REASONS[code as EventWriteError] ?? 'eeErrOther';
/** Trying the same again can work (not when the event changed or is gone). */
export const canRetry = (code: string): boolean => !['conflict', 'not_found', 'read_only', 'not_allowed'].includes(code);
