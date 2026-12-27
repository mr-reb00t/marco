// Writing iCalendar (RFC 5545): text escaping, line folding, repeat rules, time zones and events. Used by the private
// link of Marco's own calendar (icsFeed.js) and by the events Marco writes to a CalDAV server (icsEdit.js). Pure.
import { addDays, tzOffsetMinutes } from './lib/tz.js';
import { weekdayOf, zonedTime } from './localEvents.js';
import { fromFirstDay, isDaily, noRepeat } from './eventDraft.js';

export const PRODID = '-//Marco//Calendar//EN';
const DAY = 86_400_000;
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const pad = (n, l = 2) => String(n).padStart(l, '0');

/** A text value: backslash, semicolon, comma and line breaks escaped. */
export const escapeText = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n');
export const unescapeText = (s) => String(s ?? '').replace(/\\([\\;,nN])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));

const enc = new TextEncoder();
/** One content line, folded at 75 octets without ever cutting a character. */
export function foldLine(text) {
  if (enc.encode(text).length <= 75) return text;
  const out = [];
  let cur = '';
  let size = 0;
  for (const ch of text) {
    const n = enc.encode(ch).length;
    if (size + n > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export const icsDate = (ymd) => ymd.replace(/-/g, '');
export const icsUtc = (date) => `${date.toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
export const icsLocal = (ymd, hhmm) => `${icsDate(ymd)}T${hhmm.replace(':', '')}00`;
const isUtc = (tz) => tz === 'UTC' || tz === 'Etc/UTC';

/** `NAME;VALUE=DATE:…`, `NAME;TZID=…:…` or `NAME:…Z` for a day and time of the household. */
export function dateLine(name, { allDay, date, time }, tz) {
  if (allDay) return `${name};VALUE=DATE:${icsDate(date)}`;
  return isUtc(tz) ? `${name}:${icsLocal(date, time)}Z` : `${name};TZID=${tz}:${icsLocal(date, time)}`;
}

// ---------------------------------------------------------------- repeat rules

/** The RRULE value of a draft (without "RRULE:"), or '' when it does not repeat. The draft starts on its first day. */
export function repeatToRrule(d, tz) {
  const r = d.repeat;
  if (!r || r.freq === 'none' || r.freq === 'custom') return '';
  const out = [];
  if (r.freq === 'weekly') {
    if (isDaily(r)) out.push('FREQ=DAILY');
    else {
      const days = r.weekdays.length ? r.weekdays : [weekdayOf(d.date)];
      out.push('FREQ=WEEKLY');
      if (r.interval > 1) out.push(`INTERVAL=${r.interval}`, 'WKST=MO');
      out.push(`BYDAY=${[1, 2, 3, 4, 5, 6, 0].filter((x) => days.includes(x)).map((x) => DAYS[x]).join(',')}`);
    }
  } else {
    out.push(`FREQ=${r.freq.toUpperCase()}`);
    if (r.interval > 1) out.push(`INTERVAL=${r.interval}`);
    const day = Number(d.date.slice(8));
    const month = Number(d.date.slice(5, 7));
    if (r.freq === 'monthly') out.push(`BYMONTHDAY=${day}`);
    // a yearly 29 February falls on the 28th in other years (core/localEvents.js yearlyDate): the last day of the month
    else out.push(`BYMONTH=${month}`, `BYMONTHDAY=${month === 2 && day === 29 ? -1 : day}`);
  }
  if (r.until) out.push(`UNTIL=${d.allDay || isUtc(tz) ? `${icsDate(r.until)}${d.allDay ? '' : 'T235959Z'}` : icsUtc(new Date(zonedTime(r.until, '23:59', tz).getTime() + 59_000))}`);
  return out.join(';');
}

/**
 * A RRULE as Marco's repeat, or { freq: 'custom' } when Marco has no way to say it (a number of times, the second
 * Tuesday, several rules). `d`: the first instance ({ date }), `dateOf(utc)` the household's day of an instant.
 */
export function rruleToRepeat(rrule, d, dateOf) {
  const custom = { freq: 'custom' };
  const p = new Map();
  for (const part of String(rrule || '').replace(/^RRULE:/i, '').split(';')) {
    const [k, v] = part.split('=');
    if (k && v) p.set(k.toUpperCase(), v.toUpperCase());
  }
  if ([...p.keys()].some((k) => !['FREQ', 'INTERVAL', 'UNTIL', 'WKST', 'BYDAY', 'BYMONTHDAY', 'BYMONTH'].includes(k))) return custom;
  const interval = p.has('INTERVAL') ? Number(p.get('INTERVAL')) : 1;
  if (!Number.isInteger(interval) || interval < 1 || interval > 99) return custom;
  let until = null;
  if (p.has('UNTIL')) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z?))?$/.exec(p.get('UNTIL'));
    if (!m) return custom;
    until = m[7] ? dateOf(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]))) : `${m[1]}-${m[2]}-${m[3]}`;
  }
  const out = (freq, weekdays = []) => ({ ...noRepeat(), freq, interval, until, weekdays });
  const day = Number(d.date.slice(8));
  const month = Number(d.date.slice(5, 7));
  const byDay = p.get('BYDAY')?.split(',');
  const only = (k, want) => !p.has(k) || p.get(k) === String(want);
  switch (p.get('FREQ')) {
    case 'DAILY':
      return interval === 1 && !byDay && !p.has('BYMONTHDAY') && !p.has('BYMONTH') ? out('weekly', [0, 1, 2, 3, 4, 5, 6]) : custom;
    case 'WEEKLY': {
      if (p.has('BYMONTHDAY') || p.has('BYMONTH') || byDay?.some((x) => !DAYS.includes(x))) return custom;
      const days = byDay ? byDay.map((x) => DAYS.indexOf(x)).sort((a, b) => a - b) : [weekdayOf(d.date)];
      // the first day of the week only matters every few weeks on several days
      if (interval > 1 && days.length > 1 && p.has('WKST') && p.get('WKST') !== 'MO') return custom;
      return out('weekly', days.length === 1 && days[0] === weekdayOf(d.date) ? [] : days);
    }
    case 'MONTHLY':
      return !byDay && !p.has('BYMONTH') && only('BYMONTHDAY', day) ? out('monthly') : custom;
    case 'YEARLY':
      return !byDay && only('BYMONTH', month) && (only('BYMONTHDAY', day) || (month === 2 && day >= 28 && p.get('BYMONTHDAY') === '-1')) ? out('yearly') : custom;
    default:
      return custom;
  }
}

// ---------------------------------------------------------------- time zones

const offset = (min) => `${min < 0 ? '-' : '+'}${pad(Math.floor(Math.abs(min) / 60))}${pad(Math.abs(min) % 60)}`;
const zoneCache = new Map();

/** The clock changes of a zone in [fromYear, toYear]: [{ at, from, to }] (instant, offsets in minutes). */
function clockChanges(tz, fromYear, toYear) {
  const out = [];
  let t = Date.UTC(fromYear, 0, 1);
  let off = tzOffsetMinutes(new Date(t), tz);
  for (const end = Date.UTC(toYear + 1, 0, 1); t < end; t += 7 * DAY) {
    const next = tzOffsetMinutes(new Date(t + 7 * DAY), tz);
    if (next === off) continue;
    let lo = t;
    let hi = t + 7 * DAY;
    while (hi - lo > 60_000) {
      const mid = Math.floor((lo + hi) / 120_000) * 60_000;
      if (tzOffsetMinutes(new Date(mid), tz) === off) lo = mid;
      else hi = mid;
    }
    out.push({ at: hi, from: off, to: next });
    off = next;
  }
  return out;
}

/** "the last Sunday of March at 02:00" of a change, in the clock before it: { month, by, time }. */
function changeRule(c) {
  const w = new Date(c.at + c.from * 60_000);
  const day = w.getUTCDate();
  const last = day + 7 > new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth() + 1, 0)).getUTCDate();
  return { month: w.getUTCMonth() + 1, by: `${last ? -1 : Math.ceil(day / 7)}${DAYS[w.getUTCDay()]}`, wall: w };
}

/**
 * The VTIMEZONE of a zone as lines, for events from `fromYear` on. The rules of the coming years are written as yearly
 * rules when they follow one (all of Europe and North America), else change by change for ten years.
 */
export function vtimezone(tz, fromYear, now = new Date()) {
  const thisYear = now.getUTCFullYear();
  const first = Math.max(1970, Math.min(fromYear, thisYear) - 1);
  const key = `${tz}|${first}|${thisYear}`;
  const hit = zoneCache.get(key);
  if (hit) return hit;
  const stamp = (w) => `${w.getUTCFullYear()}${pad(w.getUTCMonth() + 1)}${pad(w.getUTCDate())}T${pad(w.getUTCHours())}${pad(w.getUTCMinutes())}00`;
  const part = (c, rule = '') => {
    const kind = c.to > c.from ? 'DAYLIGHT' : 'STANDARD';
    return [`BEGIN:${kind}`, `DTSTART:${stamp(new Date(c.at + c.from * 60_000))}`, `TZOFFSETFROM:${offset(c.from)}`, `TZOFFSETTO:${offset(c.to)}`, ...(rule ? [`RRULE:${rule}`] : []), `END:${kind}`];
  };
  const all = clockChanges(tz, first, thisYear + 10);
  const lines = ['BEGIN:VTIMEZONE', `TZID:${tz}`];
  const base = tzOffsetMinutes(new Date(Date.UTC(first, 0, 1)), tz);
  if (!all.length) lines.push('BEGIN:STANDARD', 'DTSTART:19700101T000000', `TZOFFSETFROM:${offset(base)}`, `TZOFFSETTO:${offset(base)}`, 'END:STANDARD');
  else {
    const kinds = [all.filter((c) => c.to > c.from), all.filter((c) => c.to < c.from)];
    // one change each way every year, always on the same rule and between the same offsets
    const yearly = kinds.every((l) => l.length === thisYear + 10 - first + 1
      && new Set(l.map((c) => { const r = changeRule(c); return `${r.month}|${r.by}|${r.wall.getUTCHours()}:${r.wall.getUTCMinutes()}|${c.from}|${c.to}`; })).size === 1);
    if (yearly) for (const l of kinds) { const r = changeRule(l[0]); lines.push(...part(l[0], `FREQ=YEARLY;BYMONTH=${r.month};BYDAY=${r.by}`)); }
    else {
      lines.push('BEGIN:STANDARD', `DTSTART:${first}0101T000000`, `TZOFFSETFROM:${offset(base)}`, `TZOFFSETTO:${offset(base)}`, 'END:STANDARD');
      for (const c of all) lines.push(...part(c));
    }
  }
  lines.push('END:VTIMEZONE');
  zoneCache.set(key, lines);
  if (zoneCache.size > 20) zoneCache.delete(zoneCache.keys().next().value);
  return lines;
}

// ---------------------------------------------------------------- events

/** The time lines of a draft: DTSTART, DTEND and the RRULE. */
export function whenLines(d, tz) {
  const rrule = repeatToRrule(d, tz);
  return [
    dateLine('DTSTART', { allDay: d.allDay, date: d.date, time: d.startTime }, tz),
    dateLine('DTEND', { allDay: d.allDay, date: d.allDay ? addDays(d.endDate, 1) : d.endDate, time: d.endTime }, tz),
    ...(rrule ? [`RRULE:${rrule}`] : []),
  ];
}

/**
 * A VEVENT as unfolded lines. `exceptions`: days it does not happen (YYYY-MM-DD), only those the rule would hit.
 * `extra`: more lines (TRANSP, X-…).
 */
export function vevent(draft, { uid, tz, stamp, sequence = 0, exceptions = [], extra = [] }) {
  const d = fromFirstDay(draft);
  const lines = ['BEGIN:VEVENT', `UID:${uid}`, `DTSTAMP:${icsUtc(stamp)}`, `LAST-MODIFIED:${icsUtc(stamp)}`, `SEQUENCE:${sequence}`, ...whenLines(d, tz), `SUMMARY:${escapeText(d.title)}`];
  if (d.repeat.freq !== 'none') {
    for (const day of [...new Set(exceptions)].sort()) if (day >= d.date) lines.push(dateLine('EXDATE', { allDay: d.allDay, date: day, time: d.startTime }, tz));
  }
  if (d.location) lines.push(`LOCATION:${escapeText(d.location)}`);
  if (d.notes) lines.push(`DESCRIPTION:${escapeText(d.notes)}`);
  lines.push(...extra, 'END:VEVENT');
  return lines;
}

/** A whole calendar: `head` after the version (names, METHOD…), the time zone when any event has a time in it. */
export function vcalendar({ head = [], events, tz, fromYear, now }) {
  const zoned = events.some((e) => e.some((l) => l.includes(`;TZID=${tz}:`)));
  return `${['BEGIN:VCALENDAR', 'VERSION:2.0', `PRODID:${PRODID}`, 'CALSCALE:GREGORIAN', ...head, ...(zoned ? vtimezone(tz, fromYear, now) : []), ...events.flat(), 'END:VCALENDAR']
    .map(foldLine).join('\r\n')}\r\n`;
}
