// What the assistants' tools do (core/mcpTools.js says what each one is; routes/mcp.js is the address). Every tool goes
// through the same functions as the admin, the phones and the webhooks, so the same checks, screens' live updates and
// activity log apply, with "token:<name>" as who did it.
//
// Privacy mode. An assistant is another way to look at the calendars, often a voice in the living room, so it never
// reads more than the walls show: while any screen is private, the household's agenda comes as a private screen would
// show it (core/privacy.js privatizeEvents: "Busy" blocks, hidden calendars left out), and names of the family as that
// setting says. Asking for one `screen` follows that screen's own privacy mode. Events private mode covers cannot be
// changed or deleted either, since the answer would say what they are. Lists and meals stay readable, as on a screen.
import { getConfig, updateConfig } from './store.js';
import { logActivity } from './activity.js';
import { getDetailedEvents, getEvents } from './calendars.js';
import { createEvent, deleteEvent, editableEvents, findEvent, updateEvent, writableSources } from './calendarWrite.js';
import { listDisplays, runCommand } from './displays.js';
import { displayFamilyState, familyClock, notifyFamily } from './family.js';
import { addItems, findBoard, listBoards, listItems, setDone } from './lists.js';
import { mealieMeals } from './mealie.js';
import { handlePrivacy, screenPrivacy } from './privacy.js';
import { handleAnnounce } from './routes/announce.js';
import { householdLang } from './core/familyAccessCore.js';
import { mealsForDate } from './core/familyCore.js';
import { itemKey, cleanText } from './core/listsCore.js';
import { fold } from './core/lib/text.js';
import { addDays, daysBetween, isDateStr } from './core/lib/tz.js';
import { ToolError } from './core/mcpCore.js';
import { AGENDA_MAX_DAYS, AGENDA_MAX_EVENTS } from './core/mcpTools.js';
import { writeMeal } from './core/mealEdit.js';
import { privatizeEvents, sourcePrivacyMode } from './core/privacy.js';
import { BIRTHDAYS_SOURCE_ID, LOCAL_SOURCE_ID } from './core/defaults.js';

const need = (v, message) => { if (!v) throw new ToolError(message); return v; };
const same = (a, b) => fold(a).trim() === fold(b).trim();
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const dayName = (d) => `${DAYS[new Date(`${d}T12:00:00Z`).getUTCDay()]} ${d}`;
const realDay = (d, what) => need(isDateStr(d) && addDays(d, 0) === d && d, `${what} ${d} does not exist.`);

/** Which parts of Marco are on, for the tools that need one. */
export const mcpPartOn = (part) => {
  const f = getConfig().family;
  return Boolean(f?.enabled && (part !== 'meals' || f.meals?.enabled));
};

// ---------------------------------------------------------------- names

function screenOf(cfg, key) {
  const s = cfg.screens.find((x) => x.slug === key.trim().toLowerCase() || x.id === key) ?? cfg.screens.find((x) => same(x.name, key));
  return need(s, `There is no screen called "${key}". Screens: ${cfg.screens.map((x) => x.name).join(', ')}.`);
}
const slugsOf = (cfg, list) => (list ? { screens: [...new Set(list.map((k) => screenOf(cfg, k).slug))] } : {});
const membersOf = (cfg) => (cfg.family?.enabled ? cfg.family.members ?? [] : []);
function personOf(cfg, name) {
  if (same(name, 'everyone')) return null;
  const all = membersOf(cfg);
  const names = privacyFor(cfg).active ? '' : ` Family: ${all.map((m) => m.name).join(', ')}.`;
  return need(all.find((m) => same(m.name, name)), all.length ? `There is no family member called "${name}".${names}` : 'No family members are set up in Marco.').id;
}
function boardOf(name) {
  return need(findBoard(name), `There is no list called "${name}". Lists: ${listBoards().map((b) => b.name).join(', ')}.`);
}
const calendarName = (cfg, id) => (id === LOCAL_SOURCE_ID ? cfg.localEvents.name : id === BIRTHDAYS_SOURCE_ID ? cfg.birthdays.name : cfg.calendar.sources.find((s) => s.id === id)?.name ?? '');

/** The screens that are private now, and whether what is read must be private (the note at the top). */
function privacyFor(cfg, screen = null) {
  const on = (screen ? [screen] : cfg.screens).filter((s) => screenPrivacy(cfg, s).active);
  return { active: on.length > 0, names: on.map((s) => s.name) };
}

// ---------------------------------------------------------------- the agenda

/** An event_id: the event and its day, as one word the assistant passes back. */
const eventId = (e) => `${e.id}~${e.start.slice(0, 10)}`;
function readEventId(v) {
  const at = v.lastIndexOf('~');
  const start = v.slice(at + 1);
  if (at < 1 || !isDateStr(start)) throw new ToolError('That is not an event_id. Take it from get_agenda.');
  return { id: v.slice(0, at), start };
}

const hm = (iso) => iso.slice(11, 16);

async function getAgenda({ from: a, to: b, search, screen: key }) {
  const cfg = getConfig();
  const { today } = familyClock(cfg);
  const from = a ? realDay(a, 'from') : b && b < today ? b : today;
  const to = b ? realDay(b, 'to') : addDays(from, 6);
  if (to < from) throw new ToolError('to is before from.');
  if (daysBetween(from, to) >= AGENDA_MAX_DAYS) throw new ToolError(`At most ${AGENDA_MAX_DAYS} days at once.`);
  if (from < addDays(today, -366) || to > addDays(today, 731)) throw new ToolError(`Marco keeps from ${addDays(today, -366)} to ${addDays(today, 731)}.`);
  const screen = key ? screenOf(cfg, key) : null;
  const priv = privacyFor(cfg, screen);
  const [{ events, errors }, editable] = await Promise.all([getEvents({ from, to, screen }), editableEvents({ from, to, screen })]);
  const words = search ? fold(search).split(/\s+/).filter(Boolean) : [];
  const shown = (priv.active ? privatizeEvents(events, cfg, householdLang(cfg)) : events)
    .filter((e) => words.every((w) => fold(`${e.title} ${e.location} ${e.description ?? ''}`).includes(w)));
  const list = shown.slice(0, AGENDA_MAX_EVENTS).map((e) => {
    const change = e.busy ? undefined : editable.get(e.id);
    const last = e.allDay ? addDays(e.end.slice(0, 10), -1) : e.end.slice(0, 10);
    return {
      event_id: eventId(e), title: e.title, date: e.start.slice(0, 10), ...(last > e.start.slice(0, 10) ? { end_date: last } : {}),
      ...(e.allDay ? { all_day: true } : { start_time: hm(e.start), end_time: hm(e.end) }),
      calendar: calendarName(cfg, e.sourceId), ...(e.location ? { location: e.location } : {}), ...(e.who ? { person: e.who.name } : {}),
      ...(e.description && !e.busy ? { notes: e.description.slice(0, 500) } : {}), ...(typeof e.age === 'number' ? { age: e.age } : {}),
      can_change: Boolean(change), ...(change === 'series' ? { repeats: true } : {}),
    };
  });
  const lines = [`Today is ${dayName(today)}. ${list.length ? `Events from ${from} to ${to}:` : `No events${search ? ` with "${search}"` : ''} from ${from} to ${to}.`}`];
  let day = '';
  for (const e of list) {
    if (e.date !== day) { day = e.date; lines.push(dayName(day)); }
    const when = e.all_day ? (e.end_date ? `all day until ${e.end_date}` : 'all day') : `${e.start_time}-${e.end_time}${e.end_date ? ` (${e.end_date})` : ''}`;
    lines.push(`- ${when}: ${e.title}${[e.location, e.person, e.calendar].filter(Boolean).map((x) => ` · ${x}`).join('')}${e.repeats ? ' · repeats' : ''}${e.can_change ? '' : ' · read-only'} [${e.event_id}]${e.notes ? `\n  Notes: ${e.notes.replace(/\s+/g, ' ')}` : ''}`);
  }
  if (shown.length > list.length) lines.push(`${shown.length - list.length} more events are not listed: ask for fewer days.`);
  if (priv.active) lines.push(`Privacy mode is on (${priv.names.join(', ')}): private events show as busy or are left out.`);
  if (errors.length) lines.push('Some calendars could not be read just now, so events may be missing.');
  return { text: lines.join('\n'), data: { today, from, to, events: list, ...(shown.length > list.length ? { more: shown.length - list.length } : {}), privacy_mode: priv.active, incomplete: errors.length > 0 } };
}

function listCalendars() {
  const cfg = getConfig();
  const calendars = writableSources(cfg).map((c) => ({ name: c.name, own: c.id === LOCAL_SOURCE_ID }));
  // the family's names are not on a private screen
  const people = privacyFor(cfg).active ? [] : membersOf(cfg).map((m) => m.name);
  return {
    text: `Calendars an event can go to: ${calendars.map((c) => `${c.name}${c.own ? ' (the household\'s own)' : ''}`).join(', ') || 'none'}.\nFamily members: ${people.join(', ') || 'none'}.`,
    data: { calendars, people },
  };
}

// ---------------------------------------------------------------- changing events

const WRITE_ERRORS = {
  title_required: 'The title is empty.', title_too_long: 'The title is too long.', bad_date: 'The dates are not right: end_date must not be before date, and an event may be at most a year back or two years ahead.',
  bad_time: 'The times are not right: end_time must be after start_time on the same day.', bad_repeat: 'That repeat is not possible: repeat_until must not be before date.', text_too_long: 'The place or the notes are too long.',
  not_allowed: 'Marco may not write to that calendar.', no_permission: 'The calendar account does not let Marco write.', read_only: 'That event cannot be changed.', not_found: 'That event is not there any more. Read the agenda again.',
  conflict: 'The event changed meanwhile. Read the agenda again.', reconnect: 'The calendar account has to be linked again in Marco\'s admin.', offline: 'The calendar does not answer. Nothing was changed.',
  rate_limited: 'The calendar service asks to wait a while.', events_full: 'The household\'s own calendar is full.', calendar_off: 'The household\'s own calendar is off.',
};
const written = (r) => { if (r.error) throw new ToolError(WRITE_ERRORS[r.code] ?? 'The calendar did not take the change.'); return r; };

/** The fields of a draft (core/eventDraft.js) in a tool's arguments. */
function draftOf(cfg, a) {
  const d = {};
  for (const [k, to] of [['title', 'title'], ['date', 'date'], ['end_date', 'endDate'], ['start_time', 'startTime'], ['end_time', 'endTime'], ['location', 'location'], ['notes', 'notes']]) if (a[k] !== undefined) d[to] = a[k];
  if (a.date) realDay(a.date, 'date');
  if (a.end_date) realDay(a.end_date, 'end_date');
  if (a.start_time !== undefined) d.allDay = false;
  else if (a.all_day !== undefined) d.allDay = a.all_day;
  if (a.repeat !== undefined) d.repeat = a.repeat === 'none' ? 'none' : { freq: a.repeat, ...(a.repeat_until ? { until: a.repeat_until } : {}) };
  if (a.person !== undefined) d.memberId = personOf(cfg, a.person);
  return d;
}
const whenText = (d) => `${dayName(d.date)}${d.startTime ? ` ${d.startTime}` : ''}`;

async function addEvent(a, req) {
  const cfg = getConfig();
  if (a.end_time && !a.start_time) throw new ToolError('end_time needs a start_time.');
  if (a.repeat_until && (!a.repeat || a.repeat === 'none')) throw new ToolError('repeat_until needs repeat.');
  const all = writableSources(cfg);
  const cal = a.calendar === undefined ? all[0] : all.find((c) => same(c.name, a.calendar));
  need(cal, a.calendar === undefined ? 'There is no calendar Marco can write to.' : `Events cannot be added to "${a.calendar}". Calendars: ${all.map((c) => c.name).join(', ') || 'none'}.`);
  const d = draftOf(cfg, a);
  if (a.start_time === undefined) d.allDay = true;
  const r = written(await createEvent(cal.id, d, { req }));
  const { detailed } = await getDetailedEvents({ from: d.date, to: d.date });
  const made = detailed.find((e) => e.sourceId === cal.id && e.w?.uid === r.ref.w.uid && !e.hidden);
  return { text: `Added "${d.title}" on ${whenText(d)} to ${cal.name}.${made ? ` [${eventId(made)}]` : ''}`, data: { ...(made ? { event_id: eventId(made) } : {}), calendar: cal.name } };
}

/** The event of an event_id, ready to change: { ref, series }. */
async function openEvent(a) {
  const { id, start } = readEventId(a.event_id);
  const ref = need(await findEvent({ id, start }), 'That event is not there any more, or it cannot be changed. Read the agenda again.');
  const cfg = getConfig();
  if (privacyFor(cfg).active && sourcePrivacyMode(cfg, ref.sourceId) !== 'keep') throw new ToolError('Privacy mode is on, so that event cannot be changed now.');
  const series = Boolean(ref.w.series || ref.w.recurring);
  if (series && !a.apply_to) throw new ToolError('That event repeats: say apply_to "this_day" or "all_days".');
  return { cfg, ref: { ...ref, scope: a.apply_to === 'all_days' ? 'all' : 'one' }, series, day: start };
}

async function changeEvent(a, req) {
  const { cfg, ref, series } = await openEvent(a);
  if (a.repeat_until && (!a.repeat || a.repeat === 'none')) throw new ToolError('repeat_until needs repeat.');
  const patch = draftOf(cfg, a);
  if (!Object.keys(patch).length) throw new ToolError('Say what to change.');
  if (patch.repeat !== undefined && series && ref.scope === 'one') throw new ToolError('How an event repeats is changed with apply_to "all_days".');
  written(await updateEvent(ref, patch, { req }));
  return { text: `Changed: ${Object.keys(a).filter((k) => k !== 'event_id' && k !== 'apply_to').join(', ')}.${a.date ? ' Its event_id is another one now: read the agenda again before changing it again.' : ''}` };
}

async function removeEvent(a, req) {
  const { ref, series, day } = await openEvent(a);
  written(await deleteEvent(ref, { req }));
  return { text: series && ref.scope === 'all' ? 'Deleted the whole series.' : `Deleted the event of ${dayName(day)}.` };
}

// ---------------------------------------------------------------- lists

function getLists({ list, include_done: withDone = false }) {
  const boards = list ? [boardOf(list)] : listBoards();
  const lists = boards.map((b) => {
    const all = listItems(b.id);
    return {
      name: b.name, kind: b.kind, open: all.filter((i) => !i.done).length, done: all.filter((i) => i.done).length,
      items: all.filter((i) => withDone || !i.done).map((i) => ({ id: i.id, text: i.text, ...(i.qty ? { quantity: i.unit ? `${i.qty} ${i.unit}` : String(i.qty) } : {}), ...(withDone ? { done: Boolean(i.done) } : {}) })),
    };
  });
  return {
    text: lists.map((l) => `${l.name} (${l.kind === 'shopping' ? 'shopping' : 'to-do'}, ${l.open} open${l.done ? `, ${l.done} ticked` : ''})${l.items.map((i) => `\n- ${i.done ? '[x] ' : ''}${i.quantity ? `${i.quantity} ` : ''}${i.text}`).join('')}`).join('\n\n'),
    data: { lists },
  };
}

function addToList({ list, items }, req) {
  const b = boardOf(list);
  const texts = items.map((x) => cleanText(x)).filter(Boolean);
  need(texts.length, 'items is empty.');
  const out = addItems(b.id, texts, { by: `token:${req.apiToken.name}`, req });
  if (out.error && !out.items.length) throw new ToolError(out.error === 'todo_full' ? 'The list is full.' : 'The items could not be added.');
  const left = texts.length - out.items.length;
  return { text: `Added to ${b.name}: ${out.items.map((i) => i.text).join(', ')}.${left ? ` The list is full: ${left} could not be added.` : ''}`, data: { list: b.name, items: out.items } };
}

function tickItem({ list, item, done = true }, req) {
  const b = boardOf(list);
  const items = listItems(b.id);
  const named = items.filter((i) => same(i.text, item));
  const hits = named.length ? named : items.filter((i) => itemKey(i.text) === itemKey(item));
  const it = need(items.find((i) => i.id === item) ?? hits.find((i) => Boolean(i.done) !== done) ?? hits[0], `"${item}" is not on ${b.name}. Read the list first.`);
  setDone(it.id, done, { by: `token:${req.apiToken.name}`, req });
  return { text: `${done ? 'Ticked' : 'Not ticked any more'}: ${it.text} (${b.name}).`, data: { list: b.name, item: { id: it.id, text: it.text, done } } };
}

// ---------------------------------------------------------------- the family

function getMeals({ from: a, days = 7 }) {
  const cfg = getConfig();
  const { today } = familyClock(cfg);
  const from = a ? realDay(a, 'from') : today;
  const overlay = mealieMeals();
  const list = Array.from({ length: days }, (_, i) => addDays(from, i)).map((d) => ({ date: d, meals: mealsForDate(cfg.family.meals, d, overlay) }));
  return {
    text: list.map((d) => `${dayName(d.date)}: ${Object.entries(d.meals).map(([k, v]) => `${k}: ${v}`).join('; ') || 'nothing planned'}`).join('\n'),
    data: { today, planned_meals: [...cfg.family.meals.slots], days: list },
  };
}

function setMeal({ date, meal, text }, req) {
  const cfg = getConfig();
  realDay(date, 'date');
  const { today } = familyClock(cfg);
  if (date < addDays(today, -31) || date > addDays(today, 180)) throw new ToolError('The meal plan can be written from a month back to six months ahead.');
  const { meals } = cfg.family;
  if (!meals.slots.includes(meal)) throw new ToolError(`This household does not plan ${meal}. Meals: ${meals.slots.join(', ')}.`);
  if (mealieMeals()?.[date]?.[meal]) throw new ToolError('That meal comes from Mealie: change it there.');
  const dish = text.replace(/\s+/g, ' ').trim();
  const r = updateConfig((c) => writeMeal(c.family.meals, date, meal, dish), { reason: 'family', req });
  if (!r.ok) throw new ToolError('The meal could not be saved.');
  notifyFamily();
  logActivity('family.meal', { req, data: { date, meal, text: dish.slice(0, 60) } });
  return { text: dish ? `${dayName(date)}, ${meal}: ${dish}.` : `${dayName(date)}: no ${meal} planned.`, data: { date, meal, text: dish } };
}

function getRoutines({ person }) {
  const cfg = getConfig();
  const only = person === undefined || same(person, 'everyone') ? null : [personOf(cfg, person)];
  const priv = privacyFor(cfg).active;
  // what a screen with everyone on it would show now
  const s = displayFamilyState(cfg, { family: { memberIds: only, touch: false, showQr: false }, screen: {}, layout: {}, calendar: {}, privacy: {} }, { priv });
  if (s.hidden) return { text: 'Privacy mode is on: the family\'s routines are hidden.', data: { today: s.today, people: [], privacy_mode: true } };
  const people = s.members.map((m) => ({
    name: m.name, done: m.done, total: m.total, ...(m.points === null ? {} : { stars: m.points }),
    routines: s.chores.filter((c) => c.memberId === m.id).map((c) => ({ title: c.title, when: c.slot ?? 'any', done: Boolean(c.done) })),
  }));
  return {
    text: people.map((p) => `${p.name}: ${p.done} of ${p.total} done${p.routines.map((r) => `\n- [${r.done ? 'x' : ' '}] ${r.title}${r.when === 'any' ? '' : ` (${r.when})`}`).join('')}`).join('\n') || 'No family members.',
    data: { today: s.today, people, privacy_mode: priv },
  };
}

// ---------------------------------------------------------------- the screens

function listScreens() {
  const cfg = getConfig();
  const live = new Set(listDisplays().filter((d) => d.connected).map((d) => d.screenId));
  const list = cfg.screens.map((s) => ({ name: s.name, slug: s.slug, connected: live.has(s.id), privacy_mode: screenPrivacy(cfg, s).active, main: s.id === cfg.defaultScreen }));
  return { text: list.map((s) => `- ${s.name} (${s.slug}): ${s.connected ? 'connected' : 'not connected'}${s.privacy_mode ? ', privacy mode on' : ''}`).join('\n'), data: { screens: list } };
}

function announce(a, req) {
  const cfg = getConfig();
  const [status, body] = handleAnnounce(req, 'hook', {
    title: a.title, body: a.body, emoji: a.emoji, ...(a.style ? { style: a.style } : {}), durationSec: a.duration_seconds ?? 60, sound: a.sound === true, ...slugsOf(cfg, a.screens),
  });
  if (status !== 200) throw new ToolError(body.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || 'The message could not be shown.');
  return { text: `Shown on ${body.delivered} connected ${body.delivered === 1 ? 'screen' : 'screens'}.`, data: { delivered: body.delivered } };
}

function setPrivacy(a, req) {
  const cfg = getConfig();
  if (a.hours !== undefined && a.until_time) throw new ToolError('Use hours or until_time, not both.');
  const [status, body] = handlePrivacy(req, 'hook', new Date(), { mode: a.mode, hours: a.hours, untilTime: a.until_time, ...slugsOf(cfg, a.screens) });
  if (status !== 200) throw new ToolError(`${body.error}.`);
  const list = body.screens.map((s) => ({ name: s.name, privacy_mode: s.active, until: s.until }));
  return { text: list.map((s) => `- ${s.name}: ${s.privacy_mode ? `on${s.until ? ` until ${s.until}` : ''}` : 'off'}`).join('\n'), data: { screens: list } };
}

function setNight(a, req) {
  const target = slugsOf(getConfig(), a.screens);
  const out = runCommand({ action: 'night', mode: a.mode, ...target });
  if (out.error) throw new ToolError(`${out.error}.`);
  logActivity('display.command', { req, data: { action: 'night', mode: a.mode, ...(out.target.screenIds.length ? { screens: out.target.screenIds } : {}), delivered: out.delivered, via: 'mcp' } });
  return { text: `Night mode ${a.mode} sent to ${out.delivered} connected ${out.delivered === 1 ? 'screen' : 'screens'}.`, data: { delivered: out.delivered } };
}

const RUN = {
  get_agenda: getAgenda, list_calendars: listCalendars, add_event: addEvent, update_event: changeEvent, delete_event: removeEvent,
  get_lists: getLists, add_list_items: addToList, set_list_item_done: tickItem, get_meals: getMeals, set_meal: setMeal, get_routines: getRoutines,
  list_screens: listScreens, send_announcement: announce, set_privacy_mode: setPrivacy, set_night_mode: setNight,
};

/** Runs a tool for the token of `req` (req.apiToken): { text, data }. Throws ToolError for what the assistant can put right. */
export const runTool = (name, args, req) => RUN[name](args, req);
