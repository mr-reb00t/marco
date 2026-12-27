// The private iCal link of Marco's own calendar: the local events, the birthdays and, when asked for, the meals, as one
// iCalendar file that Google Calendar, Apple Calendar and Outlook subscribe to. Nothing of any connected calendar is
// ever in it. Pure: the link, its token and the dates each event last changed are server/calendarFeed.js.
import { addDays } from './lib/tz.js';
import { t } from './lib/i18n.js';
import { isLeap, yearlyDate } from './localEvents.js';
import { itemToDraft, noRepeat } from './eventDraft.js';
import { mealsForDate } from './familyCore.js';
import { escapeText, vcalendar, vevent } from './icsWrite.js';

/** ic_ + base64url(32 random bytes). */
export const FEED_KEY_RE = /^ic_[A-Za-z0-9_-]{43}$/;
export const FEED_PARTS = Object.freeze(['events', 'birthdays', 'meals']);
/** Meals in the file: a week back, four ahead (the plan repeats itself, a calendar app needs no more). */
const MEAL_BACK = 7;
const MEAL_AHEAD = 28;

/** What goes in, from a request or what is stored: events and birthdays unless said otherwise, meals only on demand. */
export function feedInclude(raw) {
  const r = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  return { events: r.events !== false, birthdays: r.birthdays !== false, meals: r.meals === true };
}

const allDayDraft = (title, date) => ({ title, allDay: true, date, endDate: date, startTime: '', endTime: '', repeat: noRepeat(), location: '', notes: '' });
/** An all-day entry does not make the day busy (all-day events, birthdays, meals). */
const FREE = ['TRANSP:TRANSPARENT'];

/**
 * The entries of the file: [{ uid, draft, exceptions, extra }].
 * @param {object} cfg stored config
 * @param {{ include: object, today: string, lang: string, mealOverlay?: object | null }} o
 */
export function feedEntries(cfg, { include, today, lang, mealOverlay = null }) {
  const out = [];
  if (include.events && cfg.localEvents?.enabled !== false) {
    for (const it of cfg.localEvents?.items ?? []) {
      const draft = itemToDraft(it);
      out.push({ uid: `${it.id}@marco`, draft, exceptions: it.exceptions ?? [], extra: draft.allDay ? FREE : [] });
    }
  }
  if (include.birthdays && cfg.birthdays?.enabled !== false) {
    for (const b of cfg.birthdays?.items ?? []) {
      // from the year they were born, never before 2000: some apps cannot repeat from an earlier year
      let year = Math.max(2000, Number.isInteger(b.year) ? b.year : 0);
      if (b.month === 2 && b.day === 29 && !isLeap(year)) year = 2000;
      const draft = { ...allDayDraft(`${b.emoji || '🎂'} ${b.name}`, yearlyDate(year, b.month, b.day)), repeat: { ...noRepeat(), freq: 'yearly' } };
      out.push({ uid: `${b.id}@marco`, draft, exceptions: [], extra: FREE });
    }
  }
  if (include.meals && cfg.family?.enabled && cfg.family.meals?.enabled) {
    for (let i = -MEAL_BACK; i <= MEAL_AHEAD; i++) {
      const date = addDays(today, i);
      for (const [slot, text] of Object.entries(mealsForDate(cfg.family.meals, date, mealOverlay))) {
        out.push({ uid: `meal-${date}-${slot}@marco`, draft: allDayDraft(`🍽️ ${t(`meal_${slot}`, lang)}${lang === 'fr' ? '\u00a0' : ''}: ${text}`, date), exceptions: [], extra: FREE });
      }
    }
  }
  return out;
}

/**
 * The file. `stampOf(uid, sig)` gives when an entry last changed ({ at: Date, seq }): calendar apps use it to tell a
 * changed event from one they already have, and it keeps the file the same while nothing changed.
 */
export function feedText(entries, { name, tz, stampOf, now }) {
  const events = entries.map((e) => {
    const { at, seq } = stampOf(e.uid, JSON.stringify([e.draft, e.exceptions, tz]));
    return vevent(e.draft, { uid: e.uid, tz, stamp: at, sequence: seq, exceptions: e.exceptions, extra: e.extra });
  });
  const years = entries.filter((e) => !e.draft.allDay).map((e) => Number(e.draft.date.slice(0, 4)));
  return vcalendar({
    head: ['METHOD:PUBLISH', `X-WR-CALNAME:${escapeText(name)}`, `X-WR-TIMEZONE:${tz}`, 'REFRESH-INTERVAL;VALUE=DURATION:PT1H', 'X-PUBLISHED-TTL:PT1H'],
    events, tz, fromYear: years.length ? Math.min(...years) : now.getUTCFullYear(), now,
  });
}
