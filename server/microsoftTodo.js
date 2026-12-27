// Microsoft To Do, Google Tasks, Todoist and Home Assistant lists on the to-do list (config todo.lists; Graph calls in
// server/microsoft.js, mapping in server/core/microsoftGraph.js; Google Tasks calls in server/google.js, mapping in
// core/googleTasks.js; Todoist calls in server/todoist.js, mapping in core/todoist.js; Home Assistant's to-do entities in
// server/haLists.js, mapping in core/haLists.js).
// The background refresher reads the open tasks of every list that is on, each one at
// most every 5 minutes (2 after a failure), and keeps them in memory. Displays get them in their config, after the
// typed items (core screens.js displayConfig todoTasks), and a `todo` live event when they change. A list that fails
// keeps showing its last tasks.
//
// A display sees the title, the due day, the importance, the Marco id of its list (tl_...) and an opaque id per task
// (ms_, gt_, td_ or ht_ + an HMAC of the account, the list and the task id, with a key that lives in this process only): never
// a Graph or Google id, an entity id, an account or a token.
// A touch screen may tick a task (POST /api/display/todo/toggle, routes/public.js): the id is looked up among the
// tasks this server shows right now, and the task is marked done at Microsoft (Tasks.ReadWrite), Google (the tasks
// scope) or Todoist (closed). It stays on screen,
// struck through, until its list is read again (a second tap before that puts it back). A recurring Todoist task is
// not done when closed: Todoist moves it to its next date, so its list is read again at once and it shows that date.
// Subtasks (#60): a Todoist or Google task under another one carries its parent's opaque id (`parent`), and the
// displays draw it indented under it. Closing a Todoist task closes its subtasks at Todoist, so they are struck
// through with it here too (and reopening one reopens its parents) until the list is read again. Google leaves
// them open, but its Tasks app counts them done with their parent: so does Marco (core googleTasks.js), without
// telling Google.
import crypto from 'node:crypto';
import { getConfig } from './store.js';
import * as microsoft from './microsoft.js';
import * as google from './google.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { hash } from './lib/text.js';
import { displayTodoItem, enabledTodoLists, TODO_REFRESH_MS, TODO_RETRY_MS } from './core/microsoftGraph.js';
import { enabledGoogleTaskLists } from './core/googleTasks.js';
import * as todoist from './todoist.js';
import { enabledTodoistLists } from './core/todoist.js';
import { haUsable } from './homeassistant.js';
import * as haLists from './haLists.js';
import { enabledHaLists } from './core/haLists.js';
import { screenTodoLists } from './core/screens.js';
import { todoAncestors, todoDescendants } from './core/todoCore.js';
import { listName, setDone } from './lists.js';
import { boardOf, LOCAL_LIST } from './core/listsCore.js';

/**
 * Where each kind of list lives: its account and list id in the config entry, the prefix of its tasks' opaque ids,
 * whether the server can reach it, and its calls (read the open tasks, mark one done).
 */
const PROVIDERS = {
  microsoft: {
    name: 'Microsoft To Do', prefix: 'ms_', account: (l) => l.microsoftAccount, listId: (l) => l.microsoftListId,
    lists: enabledTodoLists, on: () => microsoft.microsoftConfigured(),
    reads: (a) => microsoft.accountHasTasks(a), writes: (a) => microsoft.accountWritesTasks(a),
    read: (a, id) => microsoft.listTodoTasks(a, id), set: (a, id, taskId, done) => microsoft.setTodoTaskDone(a, id, taskId, done),
  },
  google: {
    name: 'Google Tasks', prefix: 'gt_', account: (l) => l.googleAccount, listId: (l) => l.googleListId,
    lists: enabledGoogleTaskLists, on: () => google.googleConfigured(),
    reads: (a) => google.accountHasGoogleTasks(a), writes: (a) => google.accountWritesGoogleTasks(a),
    read: (a, id) => google.listGoogleTasks(a, id), set: (a, id, taskId, done) => google.setGoogleTaskDone(a, id, taskId, done),
  },
  // one Todoist account per household: its "account" is the user id of the stored token (a new token, new cache keys)
  todoist: {
    name: 'Todoist', prefix: 'td_', account: () => todoist.todoistAccountKey(), listId: (l) => l.todoistProjectId,
    lists: enabledTodoistLists, on: () => true,
    reads: () => todoist.hasTodoistToken(), writes: () => todoist.hasTodoistToken(),
    read: (a, id) => todoist.listTodoistTasks(id), set: (a, id, taskId, done) => todoist.setTodoistTaskDone(taskId, done),
  },
  // a todo.* entity of the household's Home Assistant: the entity is both the "account" and the list
  ha: {
    name: 'Home Assistant', prefix: 'ht_', account: (l) => l.haEntity, listId: (l) => l.haEntity,
    lists: enabledHaLists, on: () => haUsable(),
    reads: () => true, writes: (e) => haLists.haListWritable(e), takesNew: (e) => haLists.haListTakesNew(e),
    read: (e) => haLists.listHaTasks(e), set: (e, id, taskId, done) => haLists.setHaTaskDone(e, taskId, done),
    add: (e, id, text) => haLists.addHaTask(e, text),
  },
};
const providerOf = (l) => PROVIDERS[l.type];

/** `${type}|${account}|${listId}` → { items: [{ id, taskId, text, due?, important?, done?, doneAt? }], okAt, error, next } */
const cache = new Map();
const keyOf = (l) => `${l.type}|${providerOf(l).account(l)}|${providerOf(l).listId(l)}`;
const ID_KEY = crypto.randomBytes(32);
const opaqueId = (l, taskId) => {
  const p = providerOf(l);
  return `${p.prefix}${crypto.createHmac('sha256', ID_KEY).update(`${l.type}\n${p.account(l)}\n${p.listId(l)}\n${taskId}`).digest('base64url').slice(0, 22)}`;
};
let lastSig = hash([]);
let running = null;
let pending = false;

/** The lists of the config that are read: on, of an account with access to its tasks, on a server with that app. */
const activeLists = (cfg) => Object.values(PROVIDERS).flatMap((p) => {
  const lists = p.lists(cfg);
  return lists.length && p.on() ? lists.filter((l) => p.reads(p.account(l))) : [];
});

/** Every cached task of the lists that are on, once each, with its list. */
function shownTasks(cfg) {
  const seen = new Set();
  const out = [];
  for (const l of activeLists(cfg)) {
    for (const it of cache.get(keyOf(l))?.items ?? []) {
      if (seen.has(it.id)) continue;
      seen.add(it.id);
      out.push({ it, list: l });
    }
  }
  return out;
}

/** The cached tasks of every list that is on, as display to-do items with their list (core displayTodoItem). */
export function todoTasks(cfg = getConfig()) {
  return shownTasks(cfg).map(({ it, list }) => displayTodoItem(it, it.id, providerOf(list).writes(providerOf(list).account(list)), list.id));
}

/** Per list of the config: how many tasks are shown, the last good read and the last error (admin status). */
export function todoStatus(cfg = getConfig()) {
  return activeLists(cfg).map((l) => {
    const e = cache.get(keyOf(l));
    return { id: l.id, count: e?.items.length ?? 0, okAt: e?.okAt ? new Date(e.okAt).toISOString() : null, error: e?.error || '' };
  });
}

/**
 * The tasks of one list as cached, each with its opaque id and, for a subtask (#60, Todoist and Google Tasks), the
 * opaque id of its parent when the parent is in the list too (a display nests by it, core/todoCore.js todoNested).
 */
function withParents(l, tasks) {
  const ids = new Set(tasks.map((t) => t.taskId));
  return tasks.map((t) => {
    const it = { ...t, id: opaqueId(l, t.taskId) };
    if (t.parentTaskId && t.parentTaskId !== t.taskId && ids.has(t.parentTaskId)) it.parent = opaqueId(l, t.parentTaskId);
    return it;
  });
}

/**
 * A Home Assistant list is read again as soon as it changes, and a tick from a screen changes it: the task would go at
 * once, with no way to put back a wrong tap. So one ticked here stays, struck through and in its place, for as long as
 * it does in the lists that are read every 5 minutes.
 */
function withTicked(l, tasks, prev, now) {
  if (l.type !== 'ha') return tasks;
  const open = new Set(tasks.map((t) => t.taskId));
  const out = [...tasks];
  prev?.items.forEach((it, i) => {
    if (it.done && it.doneAt > now - TODO_REFRESH_MS && !open.has(it.taskId)) out.splice(i, 0, it);
  });
  return out;
}

async function readList(l, now) {
  const k = keyOf(l);
  const prev = cache.get(k);
  const p = providerOf(l);
  try {
    const tasks = withTicked(l, await p.read(p.account(l), p.listId(l)), prev, now);
    cache.set(k, { items: withParents(l, tasks), okAt: now, error: '', next: now + TODO_REFRESH_MS });
  } catch (err) {
    // Only a short code: never a token or the provider's description.
    const code = err.code || (err.status ? `HTTP ${err.status}` : 'error');
    if (!prev?.error) console.warn(`[todo] ${p.name} list failed:`, code, err.graph || '');
    // a provider that says how long to wait (Todoist's 429 Retry-After) is not asked again before that
    const wait = Math.max(TODO_RETRY_MS, Math.min(Number(err.retryAfterMs) || 0, 60 * 60_000));
    cache.set(k, { items: prev?.items ?? [], okAt: prev?.okAt ?? 0, error: String(code).slice(0, 60), next: now + wait });
  }
}

/** Tells the displays when the tasks they show changed. */
function announce(cfg) {
  const sig = hash(todoTasks(cfg));
  if (sig !== lastSig) publish('todo', {});
  lastSig = sig;
}

/**
 * Reads the lists that are due and tells the displays when the tasks they show changed. A call while one runs queues
 * one more run after it (with the config as it is then), so a list added in the admin is read right away.
 */
export function refreshTodo() {
  if (running) {
    pending = true;
    return running;
  }
  running = (async () => {
    try {
      const cfg = getConfig();
      const now = Date.now();
      const lists = activeLists(cfg);
      const keys = new Set(lists.map(keyOf));
      for (const k of cache.keys()) if (!keys.has(k)) cache.delete(k);
      const due = new Map();
      for (const l of lists) if (!due.has(keyOf(l)) && !(cache.get(keyOf(l))?.next > now)) due.set(keyOf(l), l);
      await Promise.all([...due.values()].map((l) => readList(l, now)));
      announce(cfg);
    } catch (err) {
      console.warn('[todo]', err.message);
    } finally {
      running = null;
      if (pending) {
        pending = false;
        refreshTodo();
      }
    }
  })();
  return running;
}

/**
 * A tap on a task on a touch screen (the route checked that `screen` may tick). `id`: the opaque id the display got, of a
 * task in a list that screen shows. Marks the task done (or not done again) at Microsoft, Google or Todoist, then in the
 * cache, and tells every display.
 * `provider`: the list's kind ('microsoft' | 'google' | 'todoist'), for the route's error code.
 * `moved`: a recurring Todoist task went on to its next date (its list was read again), it is not struck through.
 * @returns {Promise<{ ok: true, moved?: true } | { error: 'not_found' | 'read_only' | 'reconnect' | 'unavailable', provider?: string }>}
 */
export async function toggleTask(cfg, id, done, { screen, req = null }) {
  const lists = screenTodoLists(cfg, screen);
  // one of Marco's own to-dos (#51), on any of the own lists (lists.js)
  const own = typeof id === 'string' ? cfg.todo.items.find((i) => i.id === id) : null;
  if (own) {
    if (!lists.has(boardOf(own))) return { error: 'not_found' };
    try {
      setDone(id, done, { req, by: `display:${screen.slug}`, log: false });
    } catch (err) {
      console.warn('[todo] own task not saved:', err.message);
      return { error: 'unavailable', provider: 'local' };
    }
    logActivity('todo.task', {
      req, actor: `display:${screen.slug}`,
      data: { task: own.text, list: boardOf(own) === LOCAL_LIST ? '' : listName(boardOf(own)), done, screen: screen.slug },
    });
    return { ok: true };
  }
  const found = typeof id === 'string' ? shownTasks(cfg).find(({ it, list }) => it.id === id && lists.has(list.id)) : null;
  if (!found) return { error: 'not_found' };
  const { it, list } = found;
  const p = providerOf(list);
  const provider = list.type;
  if (!p.writes(p.account(list))) return { error: 'read_only', provider };
  // a recurring Todoist task never shows as done here, so there is nothing to put back
  const moves = list.type === 'todoist' && it.recurring === true;
  if (moves && !done) return { ok: true, moved: true };
  try {
    await p.set(p.account(list), p.listId(list), it.taskId, done);
  } catch (err) {
    console.warn(`[todo] ${p.name} task change failed:`, err.code || (err.status ? `HTTP ${err.status}` : 'error'));
    return { error: err.code === 'auth_failed' || err.code === 'tasks_scope' ? 'reconnect' : 'unavailable', provider };
  }
  if (moves) await readList(list, Date.now());
  else {
    it.done = done;
    it.doneAt = Date.now();
    delete it.doneWithParent;
    const items = cache.get(keyOf(list))?.items ?? [];
    if (list.type === 'todoist') {
      // Todoist closes a task's subtasks with it and reopens its parents with it (#60): the same here until the next read
      const ids = new Set(done ? todoDescendants(items, it.id) : todoAncestors(items, it.id));
      for (const x of items) if (ids.has(x.id)) x.done = done;
    } else if (list.type === 'google') {
      // Google leaves the subtasks open, but the Tasks app (and the next read, core googleTaskItems) counts them done
      // with their parent: struck through here, nothing sent to Google for them. Unticked again, they come back.
      const ids = new Set(todoDescendants(items, it.id));
      for (const x of items) {
        if (!ids.has(x.id)) continue;
        if (done && !x.done) {
          x.done = true;
          x.doneWithParent = true;
        } else if (!done && x.doneWithParent) {
          x.done = false;
          delete x.doneWithParent;
        }
      }
    }
  }
  // the same rule as routines ticked on a TV: the task's title and the list's name, never the account
  logActivity('todo.task', { req, actor: `display:${screen.slug}`, data: { task: it.text, list: list.name || '', done, screen: screen.slug } });
  announce(cfg);
  return moves ? { ok: true, moved: true } : { ok: true };
}

/** The lists of one kind (or of one account of it) are read at the next refresh, whatever they waited for. */
export function expireTodo(type, account = '') {
  for (const [k, e] of cache) if (k.startsWith(`${type}|${account ? `${account}|` : ''}`)) e.next = 0;
}

/** The lists of the config that take new tasks: [{ id, name }] (Home Assistant lists whose entity supports adding). */
export const listsTakingNew = (cfg = getConfig()) => activeLists(cfg)
  .filter((l) => providerOf(l).takesNew?.(providerOf(l).account(l)))
  .map((l) => ({ id: l.id, name: l.name || '' }));

/**
 * Adds a task to one of those lists, reads the list again and tells the displays. The caller checks who may add.
 * @returns {Promise<{ ok: true } | { error: 'not_found' | 'reconnect' | 'unavailable', provider?: string }>}
 */
export async function addListTask(cfg, listId, text) {
  const list = activeLists(cfg).find((l) => l.id === listId && providerOf(l).takesNew?.(providerOf(l).account(l)));
  if (!list) return { error: 'not_found' };
  const p = providerOf(list);
  try {
    await p.add(p.account(list), p.listId(list), text);
  } catch (err) {
    console.warn(`[todo] ${p.name} new task failed:`, err.code || 'error');
    return { error: err.code === 'auth_failed' ? 'reconnect' : 'unavailable', provider: list.type };
  }
  await readList(list, Date.now());
  announce(cfg);
  return { ok: true };
}

/** Tests only. */
export function _resetTodo() {
  cache.clear();
  lastSig = hash([]);
  running = null;
  pending = false;
}
