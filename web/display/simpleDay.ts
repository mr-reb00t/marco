// The words of the Simple day layout (widgets/simpleDayView.ts): the part of the day, the date, and what is next as a
// plain sentence ("At 17:30, Dentist, with Ana." / "In 2 hours."). Pure, no DOM: the tests load it.
//
// One thing at a time: what is on now, else the next event of today, else what lasts all day today, else that nothing
// is left (and the first thing of tomorrow). At night it says so first.
import type { DateFormat, Lang } from '../shared/types';
import { addDays, dateKeyInTz, formatDatePattern, formatHM, t, weekdayName, zonedParts } from '../shared/i18n';
import { colon as sep } from '../shared/colon';
import type { NEvent } from './eventModel';

export type DayPart = 'morning' | 'afternoon' | 'evening' | 'night';

/** First hour of the evening: where people stop saying afternoon ("las 19:00 de la tarde", "19:00 in the evening"). */
const EVENING: Record<Lang, number> = { es: 20, ca: 20, pt: 19, en: 18, nl: 18, da: 18, pl: 18, de: 18, fr: 18, it: 18 };
const NIGHT_FROM = 22;
const NIGHT_TO = 6;
/** An event with no end is still "now" for this long. */
const NO_END_MS = 15 * 60_000;
/** Things of today listed at most (layout.simpleDay.later). */
export const ALSO_MAX = 3;

export function dayPart(lang: Lang, hour: number): DayPart {
  if (hour >= NIGHT_FROM || hour < NIGHT_TO) return 'night';
  return hour < 12 ? 'morning' : hour < EVENING[lang] ? 'afternoon' : 'evening';
}

const PART_KEY: Record<DayPart, string> = { morning: 'sdMorning', afternoon: 'sdAfternoon', evening: 'sdEvening', night: 'sdNight' };
/** The part of the day in words. Danish has a word of its own for the hours before noon ("formiddag", from 9). */
export function partWord(lang: Lang, hour: number): string {
  const part = dayPart(lang, hour);
  return t(lang, part === 'morning' && hour >= 9 ? 'sdForenoon' : PART_KEY[part]);
}

/** The day of the week in full. */
export const dayWord = (lang: Lang, key: string): string => weekdayName(lang, key, 'long');

const DATE_PATTERN: Record<Lang, string> = {
  es: '{d} de {mmmm} de {yyyy}', pt: '{d} de {mmmm} de {yyyy}', ca: '{d} {mmmm} de {yyyy}', en: '{d} {mmmm} {yyyy}', nl: '{d} {mmmm} {yyyy}',
  pl: '{d} {mmmm} {yyyy}', da: '{d}. {mmmm} {yyyy}', de: '{d}. {mmmm} {yyyy}', fr: '{d} {mmmm} {yyyy}', it: '{d} {mmmm} {yyyy}',
};
/** The date with its month in words; English follows the order (day or month first) of the screen's date format. */
export function dateWords(lang: Lang, key: string, format?: DateFormat): string {
  const monthFirst = lang === 'en' && (format === 'weekday_month_d' || format === 'weekday_month_d_y' || format === 'weekday_mdy');
  return formatDatePattern(lang, key, monthFirst ? '{mmmm} {d}, {yyyy}' : DATE_PATTERN[lang]);
}

/** The time as people write it, with no zero in front ("9:05"). */
export const plainTime = (hour: number, minute: number, format24: boolean): string => formatHM(hour, minute, format24).replace(/^0/, '');

const lower = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1);
/** A sentence ends with one mark, its own or a full stop. */
const stop = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`);

export interface SentenceOptions {
  lang: Lang;
  tz: string;
  format24: boolean;
  /** the person of an event ('' = nobody to name) */
  who?: (e: NEvent) => string;
}

/** Words for the time of an instant after "at": 12 h times say the part of the day ("5:30 in the afternoon"). */
function timeWords(ms: number, key: 'sdAt' | 'sdUntil', o: SentenceOptions): string {
  const p = zonedParts(new Date(ms), o.tz);
  let s = plainTime(p.hour, p.minute, o.format24);
  // "a la 1:30", "a las 2:30"
  const one = (o.format24 ? p.hour : p.hour % 12) === 1;
  if (!o.format24) {
    const tod = p.hour < NIGHT_TO ? 'sdTodNight' : p.hour < 12 ? 'sdTodMorning' : p.hour < EVENING[o.lang] ? 'sdTodAfternoon' : p.hour < NIGHT_FROM ? 'sdTodEvening' : 'sdTodLate';
    return `${t(o.lang, one ? `${key}1` : key, { t: s })} ${t(o.lang, tod)}`;
  }
  return t(o.lang, one ? `${key}1` : key, { t: s });
}

const EMOJI = /[\p{Extended_Pictographic}\p{Emoji_Modifier}\p{Regional_Indicator}\u200d\ufe0e\ufe0f\u20e3]/gu;
const BIRTHDAY = /birthday|cumple|anivers|verjaardag|fødselsdag|urodzin|geburtstag|compleanno/i;

/** What an event is, in words: no emoji (they are not read), a birthday said as one, and who comes. */
export function eventWords(e: NEvent, o: SentenceOptions): string {
  const title = (e.ev.title || '').replace(EMOJI, '').replace(/\s+/g, ' ').replace(/^[\s·•|–—:,-]+|[\s·•|–—:,-]+$/g, '') || e.title;
  if (e.ev.kind === 'birthdays' && !BIRTHDAY.test(title)) {
    const vowel = (o.lang === 'ca' || o.lang === 'fr') && /^h?[aeiouàâèéêëíîïòóôúœ]/i.test(title);
    return t(o.lang, vowel ? 'sdBirthdayV' : 'sdBirthday', { name: title });
  }
  const who = e.ev.busy ? '' : (o.who?.(e) ?? '').trim();
  if (!who || title.toLocaleLowerCase().includes(who.toLocaleLowerCase())) return title;
  return t(o.lang, 'sdWith', { what: title, name: who });
}

/** "2 hours", "1 hour and 30 minutes", "25 minutes": rounded to 5 minutes past the first ten, to hours past three. */
export function durationWords(lang: Lang, ms: number): string {
  let min = Math.max(1, Math.round(ms / 60_000));
  if (min > 10) min = Math.round(min / 5) * 5;
  if (min >= 180) min = Math.round(min / 60) * 60;
  const h = Math.floor(min / 60), m = min % 60;
  const hours = h === 1 ? t(lang, 'sdHour1') : t(lang, 'sdHours', { n: h });
  const minutes = m === 1 ? t(lang, 'sdMinute1') : t(lang, 'sdMinutes', { n: m });
  return !h ? minutes : !m ? hours : t(lang, 'sdAnd', { a: hours, b: minutes });
}

export interface PlainDay {
  night: boolean;
  /** the sentence in large type */
  main: string;
  /** the one under it: in how long, until when, or what comes next ('' = nothing to add) */
  sub: string;
  /** what else there is today, at most ALSO_MAX */
  also: string[];
  /** how many more things today than `also` holds */
  more: number;
}

/** The event covers whole days: all-day ones, stays, and timed ones that go on for a day or more. */
const wholeDays = (e: NEvent) => e.allDay || e.airbnb || e.endMs - e.startMs >= 86_400_000;
const endOf = (e: NEvent) => (e.endMs > e.startMs ? e.endMs : e.startMs + NO_END_MS);

/**
 * What to say now. `events`: null when they have not come yet (then nothing is said about them, never that there is
 * nothing).
 */
export function plainDay(events: NEvent[] | null, now: Date, o: SentenceOptions): PlainDay {
  const { lang, tz } = o;
  const nowMs = now.getTime();
  const today = dateKeyInTz(now, tz);
  const tomorrow = addDays(today, 1);
  const night = dayPart(lang, zonedParts(now, tz).hour) === 'night';
  const list = events ?? [];
  const timed = list.filter((e) => !wholeDays(e)).sort((a, b) => a.startMs - b.startMs || a.title.localeCompare(b.title));
  const allDay = list.filter((e) => wholeDays(e) && e.startKey <= today && e.lastKey >= today);
  const what = (e: NEvent) => eventWords(e, o);
  const at = (e: NEvent) => timeWords(e.startMs, 'sdAt', o);
  const colon = (key: string, e: NEvent) => stop(`${t(lang, key)}${sep(lang)}${what(e)}`);

  // two things at the same time are said together, so neither is lost
  const together = (e: NEvent, from: NEvent[]) => {
    const twin = from.find((x) => x !== e && x.startMs === e.startMs);
    return { said: twin ? [e, twin] : [e], words: twin ? t(lang, 'sdAnd', { a: what(e), b: what(twin) }) : what(e) };
  };
  const onNow = timed.filter((e) => e.startMs <= nowMs && endOf(e) > nowMs);
  const ahead = timed.filter((e) => e.startMs > nowMs && e.startKey === today);
  const next = timed.filter((e) => e.startKey === tomorrow);

  let main = '', sub = '';
  let said: NEvent[] = [];
  if (onNow.length) {
    // the one that began last: the other was there before
    const e = onNow[onNow.length - 1];
    const x = together(e, onNow);
    said = x.said;
    main = stop(`${t(lang, 'happeningNow')}${sep(lang)}${x.words}`);
    if (x.said.length === 1 && e.endMs > nowMs && dateKeyInTz(new Date(e.endMs), tz) === today) sub = stop(timeWords(e.endMs, 'sdUntil', o));
  } else if (ahead.length) {
    const e = ahead[0];
    const x = together(e, ahead);
    said = x.said;
    // after midnight "at 10:00" could be any day
    main = stop(`${night ? `${t(lang, 'today')} ${lower(at(e))}` : at(e)}, ${x.words}`);
    const left = e.startMs - nowMs;
    sub = left < 60_000 ? t(lang, 'sdSoon') : stop(t(lang, 'sdIn', { d: durationWords(lang, left) }));
  } else {
    const first = next[0];
    const tomorrowDay = list.find((e) => wholeDays(e) && e.startKey === tomorrow);
    const then = first ? stop(`${t(lang, 'tomorrow')} ${lower(at(first))}, ${together(first, next).words}`) : tomorrowDay ? colon('tomorrow', tomorrowDay) : '';
    if (allDay.length && !night) {
      said = [allDay[0]];
      main = colon('today', allDay[0]);
      sub = then;
    } else if (events) {
      const had = timed.some((e) => e.startKey === today);
      main = night ? then : t(lang, had ? 'sdNothing' : 'sdNone');
      sub = night ? '' : then;
    }
  }
  if (night) {
    // what is next goes under it, without counting the hours of the night
    sub = main;
    main = t(lang, 'sdNightNow');
  }
  const rest = [...ahead, ...onNow, ...allDay].filter((e) => !said.includes(e));
  const line = (e: NEvent) => (wholeDays(e) ? stop(what(e)) : e.startMs <= nowMs ? colon('happeningNow', e) : stop(`${at(e)}, ${what(e)}`));
  return { night, main, sub, also: rest.slice(0, ALSO_MAX).map(line), more: Math.max(0, rest.length - ALSO_MAX) };
}
