// Watching over screens and calendars: tell the owner once when a screen that is normally on goes away or a calendar
// keeps failing, and once when it is back. Pure: server/watch.js gives it what it sees every minute and delivers what
// comes out. `state` is plain JSON the caller keeps across restarts.
import { zonedParts } from './lib/tz.js';
import { noticeText } from './lib/i18n.js';
import { whenText } from './noticeWords.js';
import { widgetUrlError } from './validate.js';

const MIN = 60_000;
const HOUR = 60 * MIN;

// ---- when a screen is normally on ----------------------------------------------------------------------------------
// Half hours of a weekday and of a weekend day, each with how much of it the screen was connected (a running mean of
// the last week or so, 0 to 100) and how many days it comes from. A TV that goes off at night has low nights, so its
// silence then is no problem; one switched off at a slightly different time each evening has middling half hours
// around it, which count as off too.

const SLOTS = 48;
const DAYS_MEMORY = 7;
/** Days of a half hour before it is trusted. */
export const LEARN_DAYS = 3;
const ON_FROM = 80;
/** Minutes connected before a new screen counts as "normally on" at all. */
const NEW_AFTER_MIN = 60;

const slotOf = (now, tz) => {
  const p = zonedParts(new Date(now), tz);
  const dow = new Date(Date.UTC(p.y, p.m - 1, p.d)).getUTCDay();
  return { day: dow === 0 || dow === 6 ? 'we' : 'wd', i: Math.floor((p.h * 60 + p.mi) / 30) };
};
export const newLearning = () => ({ wd: Array(SLOTS).fill(0), we: Array(SLOTS).fill(0), nwd: Array(SLOTS).fill(0), nwe: Array(SLOTS).fill(0), min: 0, cur: null });

/** One minute more of a screen, connected or not. True when a half hour was closed (worth saving). */
export function learn(l, online, now, tz) {
  const { day, i } = slotOf(now, tz);
  if (online && l.min < NEW_AFTER_MIN) l.min++;
  let closed = false;
  if (l.cur && (l.cur.day !== day || l.cur.i !== i)) {
    const c = l.cur;
    // a half hour seen for ten minutes or less says nothing (a restart in the middle)
    if (c.n > 10) {
      const n = l[`n${c.day}`];
      const mean = l[c.day];
      mean[c.i] = Math.round(mean[c.i] + ((100 * c.on) / c.n - mean[c.i]) / Math.min(n[c.i] + 1, DAYS_MEMORY));
      n[c.i] = Math.min(n[c.i] + 1, DAYS_MEMORY);
    }
    l.cur = null;
    closed = true;
  }
  l.cur ??= { day, i, n: 0, on: 0 };
  l.cur.n++;
  if (online) l.cur.on++;
  return closed;
}

/** Is the screen normally on at `now`? Not known yet: by day (out of the quiet hours) once it was on for an hour. */
export function normallyOn(l, now, tz, quietNow) {
  if (!l) return false;
  const { day, i } = slotOf(now, tz);
  const other = day === 'wd' ? 'we' : 'wd';
  for (const d of [day, other]) if (l[`n${d}`][i] >= LEARN_DAYS) return l[d][i] >= ON_FROM;
  return l.min >= NEW_AFTER_MIN && !quietNow;
}

/** The learned hours of a weekday for the admin: [["07:00", "23:30"]], or null while they are not known. */
export function learnedHours(l) {
  if (!l || l.nwd.filter((n) => n >= LEARN_DAYS).length < SLOTS / 2) return null;
  const hm = (i) => `${String(Math.floor(i / 2) % 24).padStart(2, '0')}:${i % 2 ? '30' : '00'}`;
  const out = [];
  let from = -1;
  for (let i = 0; i <= SLOTS; i++) {
    const on = i < SLOTS && l.nwd[i] >= LEARN_DAYS && l.wd[i] >= ON_FROM;
    if (on && from < 0) from = i;
    if (!on && from >= 0) { out.push([hm(from), hm(i)]); from = -1; }
  }
  return out;
}

// ---- problems ------------------------------------------------------------------------------------------------------

/** After a message about something, the next one about the same waits this long (a screen that comes and goes). */
export const REPEAT_AFTER_MS = HOUR;
/** A screen must be back this long before "it is back". */
const BACK_FOR_MS = 2 * MIN;
/** Screens lost together go in one message: a due one waits this long for the others. */
const TOGETHER_MS = 2 * MIN;

/** Has the screen been normally on for the whole of the last `ms`? */
function expectedFor(l, ms, now, tz, isQuiet) {
  for (let t = now - ms; t < now; t += 30 * MIN) if (!normallyOn(l, t, tz, isQuiet(t))) return false;
  return normallyOn(l, now, tz, isQuiet(now));
}

/**
 * One look. `seen` = { screens: [{ id, name, online, offlineSince }], calendars: [{ id, name, ok, failingSince }] } (only the
 * watched ones; offlineSince and failingSince in ms). `opts` = { now, tz, screenMinutes, calendarMinutes, hours,
 * isQuiet(ms) }. Changes `state` ({ problems, last, learn }) in place and returns the messages to send:
 * [{ kind: 'problem' | 'recovered', type: 'screen' | 'calendar', subjects: [{ id, name, since }] }].
 */
export function watchLook(state, seen, opts) {
  const { now, tz, screenMinutes, calendarMinutes, hours = 'auto', isQuiet = () => false } = opts;
  state.problems ??= {};
  state.last ??= {};
  const quiet = isQuiet(now);
  const out = [];
  const look = (type, list, badOf, dueOf, backFor) => {
    const problem = [];
    const recovered = [];
    let soon = false;
    const keys = new Set();
    for (const s of list) {
      const key = `${type}:${s.id}`;
      keys.add(key);
      let p = state.problems[key];
      if (badOf(s)) {
        const since = type === 'screen' ? s.offlineSince : s.failingSince;
        p = state.problems[key] ??= { since, told: null };
        p.name = s.name;
        delete p.back;
        if (p.told || quiet || now - (state.last[key] ?? -Infinity) < REPEAT_AFTER_MS) continue;
        const wait = dueOf(s, p);
        if (wait <= 0) problem.push({ key, p, id: s.id, late: -wait });
        else if (wait <= TOGETHER_MS) soon = true;
      } else if (p) {
        if (!p.told) { delete state.problems[key]; continue; }
        p.back ??= now;
        if (now - p.back >= backFor && !quiet) recovered.push({ key, p, id: s.id });
      }
    }
    for (const k of Object.keys(state.problems)) if (k.startsWith(`${type}:`) && !keys.has(k)) delete state.problems[k];
    if (problem.length && !(soon && problem.every((x) => x.late < TOGETHER_MS))) {
      for (const x of problem) { x.p.told = now; state.last[x.key] = now; }
      out.push({ kind: 'problem', type, subjects: problem.map((x) => ({ id: x.id, name: x.p.name, since: x.p.since })) });
    }
    if (recovered.length) {
      for (const x of recovered) delete state.problems[x.key];
      out.push({ kind: 'recovered', type, subjects: recovered.map((x) => ({ id: x.id, name: x.p.name, since: x.p.since })) });
    }
  };
  const need = screenMinutes * MIN;
  look('screen', seen.screens, (s) => !s.online, (s) => {
    const wait = need - (now - s.offlineSince);
    // gone while it is normally off, or its normal hours began less than `need` ago: not yet
    if (hours !== 'always' && !expectedFor(state.learn?.[s.id], Math.min(need, now - s.offlineSince), now, tz, isQuiet)) return Infinity;
    return wait;
  }, BACK_FOR_MS);
  look('calendar', seen.calendars, (c) => c.ok === false, (c, p) => calendarMinutes * MIN - (now - p.since), 0);
  for (const [k, t] of Object.entries(state.last)) if (now - t > 24 * HOUR) delete state.last[k];
  return out;
}

/** The events a webhook or Home Assistant gets. */
export const WATCH_EVENTS = Object.freeze({ 'problem|screen': 'screen.offline', 'recovered|screen': 'screen.online', 'problem|calendar': 'calendar.failing', 'recovered|calendar': 'calendar.ok' });
export const watchEvent = (m) => WATCH_EVENTS[`${m.kind}|${m.type}`];

/** The words of a message in `lang`: { title, body }. */
export function watchWords(m, { lang, tz, now, format24 = true }) {
  const names = m.subjects.map((s) => s.name).slice(0, 5).join(', ') + (m.subjects.length > 5 ? ` +${m.subjects.length - 5}` : '');
  const many = m.subjects.length > 1 ? 'Many' : '';
  const first = Math.min(...m.subjects.map((s) => s.since));
  return {
    title: noticeText(`watch_${m.kind}_${m.type}${many}`, lang, { names }),
    body: m.kind === 'problem' ? noticeText('watch_since', lang, { time: whenText(first, now, tz, lang, format24) }) : '',
  };
}

// ---- delivery -----------------------------------------------------------------------------------------------------

/** Wait before each new try of a message that did not get through; after the last one it is given up. */
export const RETRY_AFTER_MS = Object.freeze([MIN, 5 * MIN, 30 * MIN, 2 * HOUR]);
/** Messages waiting for another try at most; the oldest go first. */
export const QUEUE_MAX = 40;

/** A job after a failed try: with its next time, or null when that was the last one. */
export const afterFailure = (job, now) => (job.tries < RETRY_AFTER_MS.length ? { ...job, tries: job.tries + 1, nextAt: now + RETRY_AFTER_MS[job.tries] } : null);

/** What is signed: the time and the exact body, so an old message cannot be sent again as new. */
export const signedText = (seconds, body) => `${seconds}.${body}`;

/** A webhook secret as Marco makes it. */
export const WATCH_SECRET_RE = /^mw_[A-Za-z0-9_-]{32,64}$/;
/** Why a webhook address is refused, or null: http or https, no user:password in it (widgetUrlError of core/validate.js). */
export const webhookUrlError = (url) => (typeof url !== 'string' || url.length > 1000 ? 'invalid URL' : widgetUrlError(url));
