// The marks of the family's shifts on the month and week grids (family.shifts.calendar 'strip'; server
// core/shiftsCore.js shiftStrips): a small coloured letter by each day's number, per person who works. They come with
// the screen's events (EventsResponse.strips) and are never sent to a private screen.
import type { EventsResponse } from '../shared/types';
import { chipColors } from './color';
import { esc } from './dom';

let now: EventsResponse['strips'] | undefined;
/** Days of another month a touched grid moved to (calTouch.ts asks for them apart). */
let moved: NonNullable<EventsResponse['strips']> = {};

/** The marks of the screen's events (none: the calendars do not show them, or the screen is private). */
export function setStrips(strips: EventsResponse['strips'] | undefined): void {
  now = strips;
  if (!strips) moved = {};
}
/** The marks of a range read for a moved grid. */
export function addStrips(strips: EventsResponse['strips'] | undefined): void {
  if (now && strips) moved = { ...moved, ...strips };
}

/** The marks of a day, after its number ('' for none). */
export function stripHtml(day: string): string {
  const list = now?.[day] ?? (now ? moved[day] : undefined);
  if (!list?.length) return '';
  return `<span class="shm" aria-label="${esc(list.map((x) => x.n).join('; '))}">${list.slice(0, 4).map((x) => `<i style="--c:${esc(x.c)};--m:${esc(x.m)};--on:${chipColors(x.c).onSolid}">${esc(x.t)}</i>`).join('')}</span>`;
}
