// Moving an event with a finger, and where the finger is on a day of hours: the pure part (calDrag.ts draws it).
import type { EventDraft } from '../shared/types';
import { addDays, diffDays } from '../shared/i18n';

/** Times go in steps of this many minutes. */
export const STEP_MIN = 15;
/** The hours of the scale that shows over a day of the week view. */
export const RAIL: [number, number] = [7, 23];
/** The week view has no hours: up and down moves the time, a step per this many px, after a stretch that changes nothing. */
export const WEEK_STEP_PX = 14;
export const WEEK_STILL_PX = 36;

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Minutes of the day at `y` (from the top) of a scale `height` px high that shows the hours h0 to h1, on a step. */
export function minuteAt(y: number, height: number, [h0, h1]: [number, number], step = STEP_MIN): number {
  const m = h0 * 60 + (Math.min(1, Math.max(0, y / Math.max(1, height)))) * (h1 - h0) * 60;
  return Math.min(24 * 60 - step, Math.max(0, Math.floor(m / step) * step));
}

/** The week view: how many minutes `dy` px of finger are. */
export function weekShift(dy: number): number {
  const over = Math.abs(dy) - WEEK_STILL_PX;
  return over <= 0 ? 0 : Math.sign(dy) * (Math.floor(over / WEEK_STEP_PX) + 1) * STEP_MIN;
}

/** `shift` minutes as far as an event that starts at `start` (minutes) can go within its day. */
export const clampShift = (start: number, shift: number): number => Math.min(24 * 60 - STEP_MIN - start, Math.max(-start, shift));

/** The hour the form starts with for a new event at minute `m`: that hour and the next. */
export function hourOf(m: number): [string, string] {
  const s = Math.min(23 * 60, m);
  return [hhmm(s), s + 60 >= 1440 ? '23:59' : hhmm(s + 60)];
}

/** An event `days` later and `min` minutes later, as long as it was; a weekly one also moves its days of the week. */
export function moveDraft(d: EventDraft, days: number, min: number): EventDraft {
  const date = addDays(d.date, days);
  const r = d.repeat;
  let repeat = r;
  if (r.freq !== 'custom' && days) {
    repeat = {
      ...r,
      until: r.until && r.until < date ? null : r.until ?? null,
      ...(r.freq === 'weekly' ? { weekdays: r.weekdays.map((w) => (((w + days) % 7) + 7) % 7).sort((a, b) => a - b) } : {}),
    };
  }
  if (d.allDay) return { ...d, date, endDate: addDays(d.endDate, days), repeat };
  const len = diffDays(d.date, d.endDate) * 1440 + mins(d.endTime) - mins(d.startTime);
  const from = mins(d.startTime) + clampShift(mins(d.startTime), min);
  const to = from + len;
  return { ...d, date, startTime: hhmm(from), endDate: addDays(date, Math.floor(to / 1440)), endTime: hhmm(to % 1440), repeat };
}
