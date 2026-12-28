// What the e-ink image of a screen shows, taken from what its displays get: the same events (calendars of the screen,
// filters, privacy mode), weather and to-dos. Also how long the panel may sleep: until something on the image changes.
import { getWeather } from '../weather.js';
import { displayEvents } from '../routes/public.js';
import { screenPrivacy, screenPrivacyNext } from '../privacy.js';
import { todoTasks } from '../microsoftTodo.js';
import { listsRev } from '../lists.js';
import { displayConfig, publicSources } from '../core/screens.js';
import { getCountdowns } from '../countdowns.js';
import { einkPhoto } from './photo.js';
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

/** The rows and columns of the week designs, as the screen's own calendar has them. */
function gridOf(screen, today) {
  const c = screen.calendar;
  const start = c.weekStart ?? 1;
  const day = new Date(`${today}T00:00:00Z`).getUTCDay();
  const first = c.startOn === 'today' ? today : addDays(today, -((day - start + 7) % 7));
  const from = c.startOn === 'today' ? day : start;
  const shown = Array.isArray(c.weekdays) && c.weekdays.length ? c.weekdays : [0, 1, 2, 3, 4, 5, 6];
  return { first, cols: [0, 1, 2, 3, 4, 5, 6].filter((o) => shown.includes((from + o) % 7)), weeks: Number.isInteger(c.weeks) ? c.weeks : 5 };
}

/** The columns of "Per person": the calendars chosen for that layout, or every one but holidays and birthdays. */
function peopleOf(cfg, screen, isPrivate) {
  const all = publicSources(cfg, screen, { isPrivate });
  const want = screen.layout.people;
  const list = Array.isArray(want) ? want.map((id) => all.find((s) => s.id === id)).filter(Boolean) : all.filter((s) => s.kind !== 'holidays' && s.kind !== 'birthdays');
  return list.slice(0, 5).map(({ id, name, color }) => ({ id, name, color }));
}

/** What the family board counts the days to: birthdays and the household's countdowns, the nearest first. */
async function soonOf(screen, birthdays, isPrivate) {
  const { items } = screen.countdowns.enabled ? await getCountdowns({ screen, isPrivate }) : { items: [] };
  const own = items.filter((c) => c.origin !== 'birthday' && c.days > 0).map((c) => ({ name: drawable(c.title, 'bold'), date: c.date, days: c.days, icon: 'flag' }));
  return [...birthdays, ...own].filter((b) => b.name).sort((a, b) => a.days - b.days).slice(0, 6);
}

/**
 * The data of layout.js for one screen. `opts`: screen.eink, or what the admin is trying. `colors`: the panel has
 * colours. Returns { data, sleepSec, photo }; `photo`: the file of data.photo, not part of what is drawn.
 */
export async function einkData(cfg, screen, { opts = screen.screen.eink, colors = false, now = new Date() } = {}) {
  const o = { ...EINK_DEFAULTS, ...opts };
  const tz = cfg.datetime.timezone;
  const lang = screen.screen.language;
  const today = localDate(now, tz);
  const priv = screenPrivacy(cfg, screen, now).active;
  const weeks = o.design === 'bigCalendar' || o.design === 'twoWeeks';
  const grid = weeks ? gridOf(screen, today) : null;
  const [{ events }, weather, photo] = await Promise.all([
    displayEvents(cfg, screen, { from: grid ? grid.first : today, to: addDays(today, BIRTHDAY_DAYS) }),
    o.weather && screen.weather.enabled ? weatherOf(screen, lang, today) : null,
    o.design === 'photoFrame' ? einkPhoto(cfg, screen, { now, everyMs: o.refreshMin * 60_000, hide: priv && screen.privacy?.hidePhotos === true }) : null,
  ]);
  const birthdays = !o.birthday ? [] : events.filter((e) => e.kind === 'birthdays' && !e.busy && e.allDay && e.start > today).sort((a, b) => (a.start < b.start ? -1 : 1)).slice(0, 6)
    .map((e) => ({ e, name: drawable(e.title, 'bold') })).filter((b) => b.name)
    .map(({ e, name }) => ({ name: name + (Number.isInteger(e.age) ? ` (${e.age})` : ''), date: e.start, days: daysBetween(today, e.start) }));
  const data = {
    lang, tz, today, now: now.getTime(), events, weather, colors,
    format24: screen.datetime.format24, showAmPm: screen.datetime.showAmPm,
    showEndTime: screen.calendar.showEndTime, showLocation: screen.calendar.showLocation,
    birthday: birthdays[0] ?? null,
    todo: (o.design === 'board' || o.todo) && !priv ? todoOf(cfg, screen, today) : null,
    lock: priv && screen.privacy?.showLock !== false,
    design: o.design,
    ...(grid ? { grid } : {}),
    ...(o.design === 'people' ? { people: peopleOf(cfg, screen, priv) } : {}),
    ...(o.design === 'board' ? { soon: await soonOf(screen, birthdays, priv), message: screen.message?.enabled ? screen.message.text.trim() : '' } : {}),
    ...(photo ? { photo: { id: photo.id, fx: photo.fx, fy: photo.fy }, corner: screen.layout.corner } : {}),
  };
  return { data, photo, sleepSec: sleepSeconds(cfg, screen, { events, today, now, refreshMin: o.refreshMin }) };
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
