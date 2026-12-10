// Todoist on the to-do list (#56): the URLs and the mapping of the Todoist API v1 (https://api.todoist.com/api/v1).
// The calls are in server/todoist.js, the cache and the taps in server/microsoftTodo.js with the other lists. Plain JS
// with no I/O, so Marco Cloud can use it too.
//
// A household links one Todoist account with a personal API token (Todoist: Settings > Integrations > Developer).
// The token is a secret: it stays on the server and only travels to api.todoist.com in the Authorization header.
//
// Endpoints used:
//   GET  /user                      who the token belongs to (checked when the token is saved)
//   GET  /projects?limit=200        the projects to pick from (cursor pages)
//   GET  /tasks?project_id=&limit=200   the open tasks of one project (cursor pages)
//   POST /tasks/{id}/close          ticked on a touch screen
//   POST /tasks/{id}/reopen         unticked again (a recurring task is not closed: it moves to its next date)
//
// Subtasks (#60): a task's `parent_id` and `child_order` put it under its parent (core/todoCore.js todoTree), in
// Todoist's own order. Closing a task at Todoist closes its subtasks too; reopening one reopens its parents.
import { todoTree } from './todoCore.js';

export const TODOIST_API = 'https://api.todoist.com/api/v1';
/** Where people find their token. */
export const TODOIST_TOKEN_HELP = 'https://app.todoist.com/app/settings/integrations/developer';
/** Todoist tokens are 40 hex characters; a little room either way for whatever comes next. */
export const TODOIST_TOKEN_RE = /^[A-Za-z0-9_-]{20,128}$/;
/** A project or task id (Todoist v1 ids are short letters and digits). */
export const TODOIST_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

/** Tasks read per project: pages of PAGE_SIZE (the API's most), at most MAX_TASK_PAGES, and TASKS_PER_LIST kept. */
export const PAGE_SIZE = 200;
export const MAX_TASK_PAGES = 3;
export const TASKS_PER_LIST = 100;
/** Project pages read for the admin's picker. */
export const MAX_PROJECT_PAGES = 3;

const page = (q, cursor) => (cursor ? { ...q, cursor: String(cursor) } : q);
export const userUrl = () => `${TODOIST_API}/user`;
export const projectsUrl = (cursor = '') => `${TODOIST_API}/projects?${new URLSearchParams(page({ limit: String(PAGE_SIZE) }, cursor))}`;
export const tasksUrl = (projectId, cursor = '') => `${TODOIST_API}/tasks?${new URLSearchParams(page({ project_id: String(projectId), limit: String(PAGE_SIZE) }, cursor))}`;
/** Close (done) or reopen (not done) one task. */
export const taskDoneUrl = (taskId, done) => `${TODOIST_API}/tasks/${encodeURIComponent(taskId)}/${done ? 'close' : 'reopen'}`;

/** A Todoist project as a TodoistProjectItem ({ id, name, inbox?, shared? }), or null (archived, deleted, odd). */
export function projectItem(p) {
  if (!p || typeof p.id !== 'string' || !TODOIST_ID_RE.test(p.id)) return null;
  if (p.is_archived === true || p.is_deleted === true) return null;
  const item = { id: p.id, name: String(p.name || 'Inbox').replace(/\s+/g, ' ').trim().slice(0, 200) || 'Inbox' };
  if (p.inbox_project === true) item.inbox = true;
  if (p.is_shared === true) item.shared = true;
  return item;
}

/** The person a token belongs to, as the admin shows it ({ id, name, email }). */
export function todoistUser(u) {
  if (!u || (typeof u.id !== 'string' && typeof u.id !== 'number')) return null;
  return {
    id: String(u.id).slice(0, 64),
    name: String(u.full_name || '').replace(/\s+/g, ' ').trim().slice(0, 100),
    email: String(u.email || '').trim().slice(0, 320),
  };
}

const pad = (n) => String(n).padStart(2, '0');
const DAY = /^(\d{4}-\d{2}-\d{2})$/;
const FLOATING = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const FIXED = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})$/;

/** Wall clock of an instant in `tz` (YYYY-MM-DD and HH:MM). */
function wallClock(ms, tz) {
  const parts = {};
  try {
    for (const { type, value } of new Intl.DateTimeFormat('en-US', {
      timeZone: tz || 'UTC', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).formatToParts(new Date(ms))) parts[type] = value;
  } catch {
    return null;
  }
  return { day: `${parts.year}-${parts.month}-${parts.day}`, time: `${pad(+parts.hour % 24)}:${parts.minute}` };
}

/**
 * The due day and time of a Todoist `due` object: { day: YYYY-MM-DD, time?: HH:MM } or null. Todoist writes a day
 * ("2026-12-08"), a floating time ("2026-12-08T14:00:00", the same clock time everywhere) or a fixed one in UTC
 * ("2026-12-08T13:00:00Z", with its zone in `timezone`), shown in the household's zone `tz`.
 */
export function todoistDue(due, tz) {
  if (!due || typeof due !== 'object') return null;
  const raw = typeof due.datetime === 'string' && due.datetime ? due.datetime : typeof due.date === 'string' ? due.date : '';
  let m = DAY.exec(raw);
  if (m) return { day: m[1] };
  m = FLOATING.exec(raw);
  if (m) return +m[2] < 24 && +m[3] < 60 ? { day: m[1], time: `${m[2]}:${m[3]}` } : { day: m[1] };
  if (FIXED.test(raw)) {
    const ms = Date.parse(raw);
    const w = Number.isFinite(ms) ? wallClock(ms, tz) : null;
    if (w) return w;
  }
  return null;
}

/**
 * A Todoist task as a cached task ({ taskId, text, due?, dueTime?, important?, recurring?, parentTaskId?, order? }), or
 * null (done, deleted, no title). Priority 4 is what the Todoist app calls p1 (red): it counts as important.
 * `recurring` stays on the server (a tap moves such a task to its next date). The Todoist ids stay on the server too
 * (`parentTaskId`, the parent's id, becomes the parent's opaque id for a display: server/microsoftTodo.js), and so does
 * `order` (child_order, the place among its parent's subtasks).
 */
export function todoistTaskItem(t, tz) {
  if (!t || (typeof t.id !== 'string' && typeof t.id !== 'number')) return null;
  const taskId = String(t.id);
  if (!TODOIST_ID_RE.test(taskId)) return null;
  if (t.checked === true || t.is_deleted === true || t.completed_at) return null;
  const text = String(t.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 200);
  if (!text) return null;
  const item = { taskId, text };
  const due = todoistDue(t.due, tz);
  if (due) {
    item.due = due.day;
    if (due.time) item.dueTime = due.time;
  }
  if (t.priority === 4) item.important = true;
  if (t.due?.is_recurring === true) item.recurring = true;
  const parent = t.parent_id === undefined || t.parent_id === null ? '' : String(t.parent_id);
  if (parent && parent !== taskId && TODOIST_ID_RE.test(parent)) item.parentTaskId = parent;
  if (Number.isFinite(t.child_order)) item.order = t.child_order;
  return item;
}

const dueKey = (it) => `${it.due}T${it.dueTime || '99:99'}`;

/**
 * Todoist tasks as cached tasks: open ones, those with a due date first (soonest first, a task with its subtasks by
 * the soonest of them), each one followed by its subtasks in Todoist's order (#60), at most TASKS_PER_LIST (a parent always comes before its subtasks, so the limit
 * never keeps a subtask without its parent).
 */
export function todoistTaskItems(tasks, tz) {
  const items = (Array.isArray(tasks) ? tasks : []).map((t) => todoistTaskItem(t, tz)).filter(Boolean);
  const seen = new Set();
  const unique = items.filter((it) => !seen.has(it.taskId) && seen.add(it.taskId));
  return subtasksInPlace(unique, (it) => (it.due ? dueKey(it) : '')).slice(0, TASKS_PER_LIST);
}

/**
 * Cached tasks (taskId, parentTaskId, order) by family (#60): each top level task followed by its subtasks, in their
 * order (core todoTree). Families with a due date come first, soonest first, by the earliest date in the family (an
 * overdue subtask brings its parent up with it); the others keep their order. `keyOf`: a task's due key to sort by,
 * '' without one.
 */
export function subtasksInPlace(items, keyOf = (i) => i.due || '') {
  const fams = [];
  for (const { item, depth } of todoTree(items, { idOf: (i) => i.taskId, parentOf: (i) => i.parentTaskId, orderOf: (i) => i.order })) {
    const k = keyOf(item) || '';
    const f = depth && fams.length ? fams[fams.length - 1] : null;
    if (!f) fams.push({ items: [item], key: k });
    else {
      f.items.push(item);
      if (k && (!f.key || k < f.key)) f.key = k;
    }
  }
  const dated = fams.filter((f) => f.key).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return [...dated, ...fams.filter((f) => !f.key)].flatMap((f) => f.items);
}

/** The Todoist projects of a config that are on (todo.lists). */
export const enabledTodoistLists = (cfg) => (Array.isArray(cfg?.todo?.lists) ? cfg.todo.lists : []).filter((l) => l && l.enabled !== false && l.type === 'todoist');

/** What the admin sees of the stored secret: whether a token is set and whose it is. Never the token. */
export function todoistTokenStatus(sec) {
  const set = Boolean(sec && typeof sec.token === 'string' && TODOIST_TOKEN_RE.test(sec.token));
  return set ? { set: true, name: String(sec.name || ''), email: String(sec.email || '') } : { set: false, name: '', email: '' };
}
