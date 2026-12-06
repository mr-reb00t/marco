// Touch (#51): the large views of the Custom cards that have more to show than fits (CanvasAdapter.big). Builders the
// adapters share: events by day, countdowns. Each row that opens something opens the same sheet as a tap on it in the
// card (an event, a countdown). Text only: cardSheetCore.ts escapes it.
import type { CountdownItem, CountdownsResponse } from '../../../shared/types';
import { addDays, diffDays } from '../../../shared/i18n';
import { showCountdown, showEvent } from '../../calTouch';
import { dayLine, daysLeftLabel, eventsOfDay } from '../../calTouchCore';
import type { BigRow, BigView } from '../../cardSheetCore';
import { chipColors } from '../../color';
import { ctx } from '../../ctx';
import { type NEvent, timeLabel } from '../../eventModel';
import { upcomingCountdowns } from '../countdowns';

/** Most rows a large view lists. */
export const BIG_MAX = 60;

/** A day as the screen writes dates ("Thursday, 3 December"), the year when not this year's. */
export function bigDay(key: string, today: string): string {
  const dt = ctx.cfg.datetime;
  return dayLine(key, { lang: ctx.lang, tz: ctx.tz, today, format24: dt.format24, showAmPm: dt.showAmPm, dateFormat: dt.dateFormat, customDate: dt.dateCustom ?? '' });
}

/** One event as a row: its time (or "All day"), emoji, title and colour; a tap opens it. */
function eventRow(e: NEvent, today: string): BigRow {
  const dt = ctx.cfg.datetime;
  return {
    em: e.emoji || undefined,
    text: e.title,
    meta: e.timed ? timeLabel(e, ctx.tz, dt.format24, dt.showAmPm, true).replace('–', ' – ') : ctx.t('allDay'),
    color: chipColors(e.color).base,
    open: () => showEvent(e, today),
  };
}

/**
 * Events from `from` for `days` days (or the ones of `list` as they come, `days` 0), under a heading per day
 * ("Today", "Tomorrow", then the date). Days without events are left out.
 */
export function eventsBig(title: string, list: NEvent[], today: string, from: string, days: number): BigView {
  const rows: BigRow[] = [];
  const keys = days > 0
    ? Array.from({ length: days }, (_, i) => addDays(from, i))
    : [...new Set(list.map((e) => (e.spanFirst < today ? today : e.spanFirst)))].sort();
  for (const key of keys) {
    const evs = days > 0 ? eventsOfDay(list, key) : list.filter((e) => (e.spanFirst < today ? today : e.spanFirst) === key);
    if (!evs.length) continue;
    const dd = diffDays(today, key);
    rows.push({ head: true, text: bigDay(key, today), meta: dd === 0 ? ctx.t('today') : dd === 1 ? ctx.t('tomorrow') : undefined });
    for (const e of evs) rows.push(eventRow(e, today));
    if (rows.length >= BIG_MAX) break;
  }
  return { title, rows, none: ctx.t('nothingPlanned') };
}

/** The countdowns (every one the server sent, nearest first): the day and the days left; a tap opens one. */
export function countdownsBig(data: CountdownsResponse | null, today: string, shown: number): BigView {
  const list = upcomingCountdowns(data, today, BIG_MAX);
  const colorOf = (item: CountdownItem) => item.color || ctx.cfg.screen.accent;
  const rows: BigRow[] = list.map(({ item, days }) => {
    const color = colorOf(item);
    const t = (item.title || '').trim() || '–';
    return {
      em: item.emoji || '⏳',
      text: typeof item.age === 'number' && item.age > 0 ? `${t} (${item.age})` : t,
      sub: bigDay(item.date, today),
      meta: daysLeftLabel(ctx.lang, days),
      color: chipColors(color).base,
      open: () => showCountdown(item, days, color, today),
    };
  });
  return { title: ctx.t('countdowns'), rows, more: list.length > shown };
}
