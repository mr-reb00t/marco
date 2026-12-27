// Home Assistant calendars (calendar.*) as calendar sources and to-do lists (todo.*) on the to-do list: which entities
// count, and the mapping of what Home Assistant answers. The calls are in server/haLists.js; the cache of the calendars
// in server/calendars.js and that of the lists in server/microsoftTodo.js, with every other source. Plain JS, no I/O.
//
// An entity id stays on the server: a display gets events and tasks with ids of Marco's own, like those of any source.
import { addDays } from './lib/tz.js';
import { todoistDue } from './todoist.js';

export const HA_CALENDAR_RE = /^calendar\.[a-z0-9_]{1,120}$/;
export const HA_TODO_RE = /^todo\.[a-z0-9_]{1,120}$/;

/** Home Assistant's TodoListEntityFeature: what a list lets others do. */
export const TODO_CREATE = 1;
export const TODO_UPDATE = 4;

/** Tasks kept per list, and characters of a task (the caps of the other lists). */
const TASKS_PER_LIST = 100;
const TEXT_MAX = 200;

/** The Home Assistant to-do lists of a config that are on (todo.lists). */
export const enabledHaLists = (cfg) => (Array.isArray(cfg?.todo?.lists) ? cfg.todo.lists : [])
  .filter((l) => l && l.enabled !== false && l.type === 'ha');

/** The to-do entities a config reads, once each. */
export const haTodoEntities = (cfg) => [...new Set(enabledHaLists(cfg).map((l) => l.haEntity).filter((e) => HA_TODO_RE.test(e)))];

/** A to-do item of Home Assistant as a cached task ({ taskId, text, due?, dueTime? }), or null (done, no title). */
function haTaskItem(t, tz) {
  if (!t || typeof t !== 'object' || t.status === 'completed') return null;
  const text = String(t.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, TEXT_MAX);
  if (!text) return null;
  // Home Assistant finds an item by its uid, or by its title in a list that has none
  const taskId = typeof t.uid === 'string' && t.uid ? t.uid.slice(0, 512) : String(t.summary);
  const item = { taskId, text };
  const due = typeof t.due === 'string' ? todoistDue({ date: t.due }, tz) : null;
  if (due) {
    item.due = due.day;
    if (due.time) item.dueTime = due.time;
  }
  return item;
}

/** The open items of a list as cached tasks: those with a due day first (soonest first), the rest in the list's order. */
export function haTaskItems(items, tz) {
  const seen = new Set();
  const all = (Array.isArray(items) ? items : []).map((t) => haTaskItem(t, tz)).filter((it) => it && !seen.has(it.taskId) && seen.add(it.taskId));
  const key = (it) => `${it.due}T${it.dueTime || '99:99'}`;
  const dated = all.filter((it) => it.due).sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));
  return [...dated, ...all.filter((it) => !it.due)].slice(0, TASKS_PER_LIST);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

/**
 * Events of GET /api/calendars/<entity>, only what Marco uses (this is what the disk cache holds). An all-day event has
 * `date`, the others `dateTime`.
 */
export function haEvents(list) {
  const out = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (!e || typeof e !== 'object') continue;
    const start = e.start?.date ?? e.start?.dateTime;
    const end = e.end?.date ?? e.end?.dateTime;
    if (typeof start !== 'string' || (!DAY.test(start) && !Number.isFinite(Date.parse(start)))) continue;
    out.push({
      start, end: typeof end === 'string' ? end : start, summary: text(e.summary, 500), description: text(e.description, 5000), location: text(e.location, 500),
      uid: text(e.uid, 500), ...(e.recurrence_id ? { recurrenceId: text(String(e.recurrence_id), 100) } : {}),
    });
  }
  return out;
}

/** A cached event as a raw instance (server/calendars.js buildSourceEvents), or null. */
export function haEventToRaw(e) {
  const allDay = DAY.test(e.start);
  const raw = { uid: `${e.uid || e.summary}${e.recurrenceId ? `|${e.recurrenceId}` : ''}`, title: e.summary, description: e.description, location: e.location, allDay };
  if (e.uid) raw.icalUid = e.uid;
  if (allDay) {
    raw.start = e.start;
    raw.end = DAY.test(e.end) && e.end > e.start ? e.end : addDays(e.start, 1);
  } else {
    raw.start = new Date(e.start);
    raw.end = new Date(e.end);
    if (Number.isNaN(raw.start.getTime())) return null;
    if (Number.isNaN(raw.end.getTime()) || raw.end < raw.start) raw.end = new Date(raw.start);
  }
  return raw;
}
