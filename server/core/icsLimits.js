// How much of an iCalendar text is read (server/ics.js, and the servers of Marco Cloud): the author of a calendar is
// not always the household, and one event can ask for a million repetitions or carry megabytes of text. What fits is
// shown and `limited` says that something was left out. Pure.
import { daysBetween } from './lib/tz.js';

export const ICS_LIMITS = Object.freeze({
  /** events of one text; over it, the ones that repeat and the nearest to today stay */
  events: 30_000,
  /** characters of a title, of a place and of the notes of an event, as Marco keeps them */
  title: 500, location: 500, notes: 20_000,
  /** characters of a repeat rule, and of all the dates one event leaves out */
  rule: 4000, exdates: 200_000,
  /** a rule that comes more often than this in a day is shown once (every 15 minutes, day and night, is 96) */
  perDay: 96,
  /** repetitions counted from the first one to reach today (a rule with COUNT); the parser itself stops at 10,000 periods */
  counted: 40_000,
  /** days one event may leave out */
  skipped: 10_000,
});

/** What is read of an event, and the most characters of its line (escaped text is longer than what it says). */
const KEEP = {
  UID: 1000, SUMMARY: 2000, LOCATION: 2000, DESCRIPTION: 2 * ICS_LIMITS.notes, STATUS: 200, DTSTART: 500, DTEND: 500, DURATION: 200,
  'RECURRENCE-ID': 500, SEQUENCE: 100, RRULE: ICS_LIMITS.rule, EXDATE: ICS_LIMITS.exdates,
};
/** Time zones described in one text, and different names of them in its dates. */
const ZONES = 200;
const ZONE_CHARS = 50_000;
const ALL_ZONE_CHARS = 500_000;
/** Events of each text given to the parser: for some dates it looks through all the events it has read. */
const PIECE = 1000;
/** Lines are told apart by their first characters. */
const NAME = /^([A-Za-z-]{1,20})[;:]/;
const TZID = /;TZID=(?:"[^"]*"|[^;:]*)/i;
const BLOCK = /^(BEGIN|END):\s*([A-Za-z-]{1,40})\s*$/i;

/** The lines of `text` as they were before folding, each cut at the most characters any of them may have. */
function* unfolded(text) {
  const most = KEEP.EXDATE + 1;
  let line = null;
  for (let at = 0; at <= text.length;) {
    let end = text.indexOf('\n', at);
    if (end < 0) end = text.length;
    const stop = end > at && text[end - 1] === '\r' ? end - 1 : end;
    const more = line !== null && (text[at] === ' ' || text[at] === '\t');
    if (more) {
      if (line.length < most) line += text.slice(at + 1, Math.min(stop, at + 1 + most));
    } else {
      if (line !== null) yield line;
      line = text.slice(at, Math.min(stop, at + most));
    }
    at = end + 1;
  }
  if (line) yield line;
}

/**
 * The events and time zones of an iCalendar text, with only the lines Marco reads: { zones, pieces, limited }. Alarms,
 * guests, attachments, tasks and the lines of other apps are left out, so they cost nothing afterwards. `pieces`: lists of
 * events to be read together, each the list of its lines (icsText makes a text of them); an event and the days of it that
 * were changed are in the same one. `today`: 'YYYY-MM-DD', which events stay when there are too many.
 */
export function trimIcs(text, today) {
  let blocks = [];
  const zones = [];
  let described = 0;
  let zoneChars = 0;
  const names = new Set();
  let limited = false;
  let cur = null;
  let inside = ''; // the component being left out, inside an event or not
  for (let line of unfolded(text)) {
    const b = BLOCK.exec(line);
    const what = b?.[2].toUpperCase();
    if (b && what === 'VEVENT') {
      if (b[1].toUpperCase() === 'BEGIN') cur = { event: true, lines: [], seen: new Set(), left: KEEP.EXDATE, uid: '', day: '', repeats: false };
      else if (cur?.event) {
        blocks.push(cur);
        cur = null;
      }
      inside = '';
      continue;
    }
    if (inside) {
      if (b && what === inside && b[1].toUpperCase() === 'END') inside = '';
      continue;
    }
    if (b && what === 'VTIMEZONE') {
      if (b[1].toUpperCase() === 'BEGIN') cur = { event: false, lines: [], chars: 0 };
      else if (cur && !cur.event) {
        zoneChars += cur.chars;
        if (described++ < ZONES && cur.chars <= ZONE_CHARS && zoneChars <= ALL_ZONE_CHARS) zones.push('BEGIN:VTIMEZONE', ...cur.lines, 'END:VTIMEZONE');
        else limited = true;
        cur = null;
      }
      continue;
    }
    if (cur && !cur.event) {
      cur.chars += line.length;
      if (cur.chars <= ZONE_CHARS) cur.lines.push(line);
      continue;
    }
    if (b) {
      if (what !== 'VCALENDAR' && b[1].toUpperCase() === 'BEGIN') inside = what;
      continue;
    }
    if (!cur) continue;
    const name = NAME.exec(line)?.[1].toUpperCase();
    const max = Object.hasOwn(KEEP, name ?? '') ? KEEP[name] : 0;
    if (!max) continue;
    const zone = TZID.exec(line)?.[0];
    if (zone) {
      if (names.size < ZONES) names.add(zone);
      else if (!names.has(zone)) { line = line.replace(TZID, ''); limited = true; }
    }
    if (name === 'EXDATE') {
      const part = line.length <= cur.left ? line : line.slice(0, Math.max(0, line.lastIndexOf(',', cur.left)));
      if (part.length < line.length) limited = true;
      cur.left -= part.length;
      if (part) cur.lines.push(part);
      continue;
    }
    if (name === 'RRULE') {
      // (the last one counts, as it always has)
      if (line.length > max) { limited = true; continue; }
      cur.repeats = true;
    } else if (cur.seen.has(name)) continue;
    cur.seen.add(name);
    if (name === 'DTSTART') {
      const d = /[:=]?(\d{4})(\d\d)(\d\d)(?:T|$)/.exec(line.slice(line.lastIndexOf(':')));
      if (d) cur.day = `${d[1]}-${d[2]}-${d[3]}`;
    }
    if (line.length > max) line = line.slice(0, max);
    if (name === 'UID') cur.uid = line;
    cur.lines.push(line);
  }
  if (blocks.length > ICS_LIMITS.events) {
    limited = true;
    const far = (e) => (e.repeats || !e.day ? 0 : Math.abs(daysBetween(today, e.day)) || 0);
    blocks = blocks.map((e) => [far(e), e]).sort((x, y) => x[0] - y[0]).slice(0, ICS_LIMITS.events).map(([, e]) => e);
  }
  const pieces = [];
  const pieceOf = new Map();
  let last = null;
  for (const e of blocks) {
    let piece = e.uid ? pieceOf.get(e.uid) : null;
    if (!piece) {
      if (!last || last.length >= PIECE) pieces.push(last = []);
      piece = last;
      if (e.uid) pieceOf.set(e.uid, piece);
    }
    piece.push(e.lines);
  }
  return { zones, pieces, limited };
}

/** An iCalendar text of the `zones` and some events of trimIcs. */
export function icsText(zones, events) {
  const out = ['BEGIN:VCALENDAR', ...zones];
  for (const lines of events) out.push('BEGIN:VEVENT', ...lines, 'END:VEVENT');
  out.push('END:VCALENDAR');
  return out.join('\r\n');
}

const many = (list) => (Array.isArray(list) && list.length ? new Set(list).size : 0);

/**
 * A repeat rule that would take too long to work out: more than ICS_LIMITS.perDay times a day, or a COUNT to be counted
 * from too far back. `rule`: { freq, count?, byHour?, byMinute?, bySecond? }; `start`: the first time and `to` the last
 * day asked for (Dates).
 */
export function ruleTooMuch(rule, start, to) {
  const freq = String(rule.freq ?? '').toUpperCase();
  if (freq === 'SECONDLY' || freq === 'MINUTELY') return true;
  const perDay = (many(rule.byHour) || (freq === 'HOURLY' ? 24 : 1)) * (many(rule.byMinute) || 1) * (many(rule.bySecond) || 1);
  if (perDay > ICS_LIMITS.perDay) return true;
  if (!rule.count) return false;
  const days = Math.max(0, (to.getTime() - start.getTime()) / 86_400_000);
  return Math.min(Number(rule.count), days * perDay) > ICS_LIMITS.counted;
}
