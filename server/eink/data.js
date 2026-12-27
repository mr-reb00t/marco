// What the e-ink image of a screen shows, taken from what its displays get: the same events (calendars of the screen,
// filters, privacy mode), weather and to-dos. Also how long the panel may sleep: until something on the image changes.
import { getWeather } from '../weather.js';
import { displayEvents } from '../routes/public.js';
import { screenPrivacy, screenPrivacyNext } from '../privacy.js';
import { todoTasks } from '../microsoftTodo.js';
import { listsRev } from '../lists.js';
import { displayConfig } from '../core/screens.js';
import { todoShown, todoTitle } from '../core/todoCore.js';
import { EINK_DEFAULTS } from '../core/einkCore.js';
import { windowState } from '../core/schedules.js';
import { addDays, daysBetween, localDate, zonedMidnight } from '../core/lib/tz.js';
import { t } from '../core/lib/i18n.js';
import { drawable } from './text.js';

/** The next birthday is looked for this many days ahead. */
const BIRTHDAY_DAYS = 60;
/** A slow weather source leaves the weather out: the panel waits with its radio on. */
const WEATHER_WAIT_MS = 6000;
const TODO_MAX = 12;
/** Shortest and longest sleep, in seconds. */
export const SLEEP = Object.freeze({ min: 300, max: 12 * 3600 });

async function weatherOf(screen, lang, today) {
  let timer;
  const wait = new Promise((resolve) => { timer = setTimeout(resolve, WEATHER_WAIT_MS, null); });
  const w = await Promise.race([getWeather({ lang, screen }).catch(() => null), wait]).finally(() => clearTimeout(timer));
  if (!w?.current || !Number.isFinite(w.current.temp)) return null;
  const chance = screen.weather.showPrecipChance === false ? null : w.today?.precipChance;
  return {
    temp: w.current.temp, code: w.current.code, isDay: w.current.isDay !== false, description: w.current.description || '',
    min: w.today?.min, max: w.today?.max, precipChance: chance ?? null, place: w.locationName || '', source: w.source?.name || '',
    daily: Object.fromEntries((w.daily ?? []).filter((d) => d.date > today).map((d) => [d.date, { code: d.code, min: d.min, max: d.max }])),
  };
}

/** The open to-dos of the screen's to-do settings, or null. */
function todoOf(cfg, screen, today) {
  // the screen's own to-do part, as if it were on: the image has its own switch
  const as = { ...screen, layout: { ...screen.layout, preset: 'bigCalendar' }, todo: { ...screen.todo, enabled: true } };
  const { todo } = displayConfig(cfg, as, { todoTasks: todoTasks(cfg), listsRev: listsRev() });
  const items = todoShown(todo.items, todo, today).filter((i) => i.done !== true).map((i) => drawable(i.text)).filter(Boolean);
  return items.length ? { title: todoTitle(todo, todo.listNames, t('todoList', screen.screen.language)), items: items.slice(0, TODO_MAX) } : null;
}

/**
 * The data of layout.js for one screen. `opts`: screen.eink, or what the admin is trying. `colors`: the panel has
 * colours. Returns { data, sleepSec }.
 */
export async function einkData(cfg, screen, { opts = screen.screen.eink, colors = false, now = new Date() } = {}) {
  const o = { ...EINK_DEFAULTS, ...opts };
  const tz = cfg.datetime.timezone;
  const lang = screen.screen.language;
  const today = localDate(now, tz);
  const priv = screenPrivacy(cfg, screen, now).active;
  const [{ events }, weather] = await Promise.all([
    displayEvents(cfg, screen, { from: today, to: addDays(today, BIRTHDAY_DAYS) }),
    o.weather && screen.weather.enabled ? weatherOf(screen, lang, today) : null,
  ]);
  const next = o.birthday ? events.filter((e) => e.kind === 'birthdays' && !e.busy && e.allDay && e.start > today).sort((a, b) => (a.start < b.start ? -1 : 1))[0] : null;
  const name = next ? drawable(next.title, 'bold') : '';
  const data = {
    lang, tz, today, now: now.getTime(), events, weather, colors,
    format24: screen.datetime.format24, showAmPm: screen.datetime.showAmPm,
    showEndTime: screen.calendar.showEndTime, showLocation: screen.calendar.showLocation,
    birthday: name ? { name: name + (Number.isInteger(next.age) ? ` (${next.age})` : ''), date: next.start, days: daysBetween(today, next.start) } : null,
    todo: o.todo && !priv ? todoOf(cfg, screen, today) : null,
    lock: priv && screen.privacy?.showLock !== false,
  };
  return { data, sleepSec: sleepSeconds(cfg, screen, { events, today, now, refreshMin: o.refreshMin }) };
}

/**
 * Seconds until the image is worth asking for again: the owner's interval, sooner when an event of today ends, the day
 * changes or privacy mode does; through night mode, until it ends.
 */
export function sleepSeconds(cfg, screen, { events, today, now, refreshMin }) {
  const tz = cfg.datetime.timezone;
  const at = now.getTime();
  const nm = screen.screen.nightMode;
  if (nm?.enabled && nm.from !== nm.to) {
    const night = windowState([{ id: 'night', enabled: true, days: [], from: nm.from, to: nm.to }], now, tz);
    if (night.active) return Math.min(SLEEP.max, Math.max(SLEEP.min, Math.ceil((Date.parse(night.until) - at) / 1000) + 30));
  }
  const ends = events.filter((e) => !e.allDay).map((e) => Date.parse(e.end)).filter((x) => x > at);
  const next = Math.min(at + refreshMin * 60_000, zonedMidnight(addDays(today, 1), tz).getTime(), screenPrivacyNext(cfg, screen, now) ?? Infinity, ...ends);
  return Math.min(SLEEP.max, Math.max(SLEEP.min, Math.ceil((next - at) / 1000) + 5));
}
