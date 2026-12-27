// Rubbish and recycling (the Basura y reciclaje card and its reminder): which bins go out and when. A bin has its own
// days of the week, every so many weeks from a date, or the days a calendar names it (the town's collection calendar).
// config.bins, stored only when there is something in it. Pure: the events come from the caller.
import { fold, randomId } from './lib/text.js';
import { addDays, daysBetween, isDateStr } from './lib/tz.js';

export const MAX_BINS = 12;
export const MAX_BIN_WORDS = 12;
/** Weeks between two collections at most. */
export const MAX_BIN_EVERY = 8;
/**
 * When they go out. 'eve': the day is the collection's, early, so the bin goes out the evening before. 'day': it goes
 * out that same evening.
 */
export const BIN_WHEN = ['eve', 'day'];
/** An 'eve' collection of today counts until this hour; then the next one shows. */
export const BIN_DONE_AT = '12:00';
/** How far ahead the next collections are looked for. */
export const BIN_DAYS_AHEAD = 70;
/** A reminder that could not go out on time (the server was off) still does within this many minutes. */
export const BIN_REMIND_LATE_MIN = 120;
export const BIN_COLORS = ['#f5c518', '#2f80ed', '#27ae60', '#8d5a34', '#6b7280', '#e0533d', '#9b59b6', '#f08a24'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''); // eslint-disable-line no-control-regex
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const weekdayOf = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();
/** Monday of the week of a day. */
const mondayOf = (d) => addDays(d, -((weekdayOf(d) + 6) % 7));

/** config.bins checked, or null when there are no bins and nothing is set. `known`: { sourceIds, screenIds } as Sets. */
export function sanitizeBins(raw, err = () => {}, known = {}) {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw)) {
    err('bins', 'expected object');
    return null;
  }
  const seen = new Set();
  const list = Array.isArray(raw.items) ? raw.items : [];
  if (raw.items !== undefined && !Array.isArray(raw.items)) err('bins.items', 'expected array');
  if (list.length > MAX_BINS) err('bins.items', `too many bins (max ${MAX_BINS})`);
  const items = [];
  list.slice(0, MAX_BINS).forEach((x, i) => {
    const p = `bins.items[${i}]`;
    if (!isObj(x)) return err(p, 'expected object');
    let id = typeof x.id === 'string' && /^bn_[A-Za-z0-9_-]{1,40}$/.test(x.id) && !seen.has(x.id) ? x.id : randomId('bn_', 5);
    while (seen.has(id)) id = randomId('bn_', 5);
    seen.add(id);
    const name = clean(x.name);
    if (!name) err(`${p}.name`, 'required');
    if (name.length > 30) err(`${p}.name`, 'too long (max 30)');
    const color = typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color.trim()) ? x.color.trim().toLowerCase() : BIN_COLORS[i % BIN_COLORS.length];
    if (x.color !== undefined && x.color !== null && color !== String(x.color).trim().toLowerCase()) err(`${p}.color`, 'invalid color (#rrggbb)');
    const r = isObj(x.rule) ? x.rule : {};
    let rule;
    if (r.type === 'events') {
      const words = [...new Set((Array.isArray(r.words) ? r.words : []).map(clean).filter(Boolean).map((w) => w.slice(0, 40)))].slice(0, MAX_BIN_WORDS);
      if (!words.length) err(`${p}.rule.words`, 'write at least one word');
      const ids = [...new Set((Array.isArray(r.sourceIds) ? r.sourceIds : []).filter((s) => typeof s === 'string' && (!known.sourceIds || known.sourceIds.has(s))))].slice(0, 20);
      rule = { type: 'events', sourceIds: ids, words };
    } else {
      if (r.type !== undefined && r.type !== 'days') err(`${p}.rule.type`, 'must be one of days, events');
      const days = [...new Set((Array.isArray(r.days) ? r.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
      if (!days.length) err(`${p}.rule.days`, 'pick at least one day');
      let every = Number.isInteger(r.every) ? r.every : 1;
      if (every < 1 || every > MAX_BIN_EVERY) {
        err(`${p}.rule.every`, `must be between 1 and ${MAX_BIN_EVERY}`);
        every = 1;
      }
      rule = { type: 'days', days, every };
      if (every > 1) {
        if (isDateStr(r.from)) rule.from = r.from;
        else err(`${p}.rule.from`, 'pick the first day');
      }
    }
    items.push({ id, name: name.slice(0, 30), color, icon: clean(x.icon).slice(0, 16), rule });
  });
  const when = BIN_WHEN.includes(raw.when) ? raw.when : 'eve';
  if (raw.when !== undefined && raw.when !== when) err('bins.when', `must be one of ${BIN_WHEN.join(', ')}`);
  const out = { when, items };
  if (isObj(raw.remind)) {
    const at = typeof raw.remind.at === 'string' && HHMM.test(raw.remind.at) ? raw.remind.at : '20:00';
    if (raw.remind.at !== undefined && raw.remind.at !== at) err('bins.remind.at', 'expected HH:MM');
    const ids = [...new Set((Array.isArray(raw.remind.screenIds) ? raw.remind.screenIds : []).filter((s) => typeof s === 'string'))];
    const screenIds = known.screenIds ? ids.filter((s) => known.screenIds.has(s)) : ids;
    // every screen it was for is gone: off, instead of on every screen
    const on = raw.remind.on === true && !(ids.length && !screenIds.length);
    if (on || at !== '20:00' || screenIds.length || raw.remind.sound === true) out.remind = { on, at, sound: raw.remind.sound === true, screenIds };
  }
  return items.length || out.remind || when !== 'eve' ? out : null;
}

/** The calendars the bins read, [] for every one of the household; null when no bin reads a calendar. */
export function binSources(bins) {
  const rules = (bins?.items ?? []).filter((b) => b.rule.type === 'events');
  if (!rules.length) return null;
  return rules.some((b) => !b.rule.sourceIds.length) ? [] : [...new Set(rules.flatMap((b) => b.rule.sourceIds))];
}

/** The days an event covers, 'YYYY-MM-DD' (its start's; an all-day event of several days: each of them). */
function eventDays(e) {
  const from = String(e.start ?? '').slice(0, 10);
  if (!isDateStr(from)) return [];
  if (!e.allDay) return [from];
  const end = String(e.end ?? '').slice(0, 10);
  const n = isDateStr(end) ? Math.min(31, Math.max(1, daysBetween(from, end))) : 1;
  return Array.from({ length: n }, (_, i) => addDays(from, i));
}

function onDay(rule, day, byDay) {
  if (rule.type === 'events') {
    return (byDay.get(day) ?? []).some((e) => (!rule.sourceIds.length || rule.sourceIds.includes(e.sourceId)) && rule.words.some((w) => e.text.includes(fold(w))));
  }
  if (!rule.days.includes(weekdayOf(day))) return false;
  if (rule.every <= 1) return true;
  if (!rule.from || day < rule.from) return false;
  return (daysBetween(mondayOf(rule.from), mondayOf(day)) / 7) % rule.every === 0;
}

/**
 * The collections from `from` for `days` days: [{ date, ids }], only days with some bin. `events`: wire events
 * ({ sourceId, title, start, end, allDay }; `match`: the words to look in when they are not the title) of the calendars
 * binSources() names.
 */
export function binDates(bins, from, days = BIN_DAYS_AHEAD, events = []) {
  const items = bins?.items ?? [];
  const byDay = new Map();
  if (binSources(bins)) {
    for (const e of events) for (const d of eventDays(e)) (byDay.get(d) ?? byDay.set(d, []).get(d)).push({ sourceId: e.sourceId, text: fold(e.match ?? e.title) });
  }
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const ids = items.filter((b) => onDay(b.rule, date, byDay)).map((b) => b.id);
    if (ids.length) out.push({ date, ids });
  }
  return out;
}

/**
 * The collections still to come at `today` `hhmm`, each with how the card says it: 'tonight' (they go out this
 * evening), 'today' (collected this morning: 'eve' only), 'tomorrow' ('day' only: tomorrow evening) or 'day'.
 */
export function comingBins(when, dates, today, hhmm) {
  const out = [];
  for (const d of dates) {
    const n = daysBetween(today, d.date);
    if (n < 0 || (when === 'eve' && n === 0 && hhmm >= BIN_DONE_AT)) continue;
    out.push({ ...d, in: n, say: when === 'eve' ? (n === 0 ? 'today' : n === 1 ? 'tonight' : 'day') : n === 0 ? 'tonight' : n === 1 ? 'tomorrow' : 'day' });
  }
  return out;
}

/**
 * Whether the reminder may go out at `today` `hhmm`: from its hour, once a day (`last`: the day it last went out), at
 * most BIN_REMIND_LATE_MIN minutes late.
 */
export function remindDue(bins, { today, hhmm, last = '' }) {
  const r = bins?.remind;
  if (!r?.on || last === today) return false;
  const min = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  const late = min(hhmm) - min(r.at);
  return late >= 0 && late <= BIN_REMIND_LATE_MIN;
}

/** The bins the reminder names now, or null when it is not time (remindDue) or none goes out. */
export function binReminder(bins, { today, hhmm, last = '', events = [] }) {
  if (!remindDue(bins, { today, hhmm, last })) return null;
  const day = bins.when === 'eve' ? addDays(today, 1) : today;
  const hit = binDates(bins, day, 1, events)[0];
  return hit ? bins.items.filter((b) => hit.ids.includes(b.id)) : null;
}
