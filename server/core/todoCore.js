// What one to-do surface shows (#15): a Personalizado to-do card (canvasCore.js props) or the to-do part of a classic
// screen (screen.todo). Each one picks its lists, its title, its icon and which tasks it shows; the display filters
// the items of its config with these rules (web/display/widgets/extras.ts), so a draft in the admin's preview and a
// tap on a task behave the same on every card. Plain JS: the server, Marco Cloud and both browser pages import it.
//
// Every to-do item of a display config says where it comes from (`list`): 'local' for the tasks typed in Marco, the
// id of its todo.boards entry (tb_...) for another own list, the id of its todo.lists entry (tl_...) for a Microsoft To
// Do task. Never a Graph id or an account. An item of a shopping list also says its aisle (core/listsCore.js); a surface
// that shows every list leaves those out: a shopping list is only where it was picked.

/** The tasks typed in Marco (todo.items), as a list of their own. */
export const LOCAL_TODO_LIST = 'local';
/** Which tasks a surface shows: all, the starred ones, or the ones due today or before. */
export const TODO_FILTERS = ['all', 'important', 'due'];
export const TODO_TITLE_MAX = 40;
/** Lists one surface may pick: the own lists (listsCore.js MAX_LISTS) and every Microsoft list (validate.js MAX_TODO_LISTS). */
export const TODO_PICK_MAX = 22;
const LIST_ID = /^(?:local|t[bl]_[A-Za-z0-9_-]{1,60})$/;

/** The settings of a surface that shows everything, as before (screen.todo, the props of a new to-do card). */
export const defaultTodoView = () => ({ listIds: null, title: '', icon: '', filter: 'all' });

// eslint-disable-next-line no-control-regex
const cleanText = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');

/**
 * The settings of one surface from `raw` ({ listIds, title, icon, filter }; other keys are left to the caller).
 * `known`: the ids that may be picked ('local' and the todo.lists ids), or null for any well formed id. Unknown and
 * removed lists are dropped quietly; when none is left the surface shows every list again (null).
 * `err(path, message)` hears wrong types.
 */
export function sanitizeTodoView(raw, err = () => {}, path = 'todo', known = null) {
  const x = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const D = defaultTodoView();
  let listIds = null;
  if (x.listIds !== undefined && x.listIds !== null) {
    if (!Array.isArray(x.listIds)) err(`${path}.listIds`, 'expected array');
    else {
      const ids = [...new Set(x.listIds.filter((v) => typeof v === 'string' && LIST_ID.test(v) && (!known || known.has(v))))].slice(0, TODO_PICK_MAX);
      listIds = ids.length ? ids : null;
    }
  }
  // `quiet`: cut without a word (an emoji is one picked from the picker, however many characters it takes)
  const text = (k, max, quiet = false) => {
    const v = x[k];
    if (v === undefined || v === null) return '';
    if (typeof v !== 'string') {
      err(`${path}.${k}`, 'expected string');
      return '';
    }
    const s = [...cleanText(v).trim()];
    if (s.length > max && !quiet) err(`${path}.${k}`, `too long (max ${max})`);
    return s.slice(0, max).join('');
  };
  let filter = D.filter;
  if (x.filter !== undefined && x.filter !== null) {
    if (TODO_FILTERS.includes(x.filter)) filter = x.filter;
    else err(`${path}.filter`, `must be one of ${TODO_FILTERS.join(', ')}`);
  }
  const out = { listIds, title: text('title', TODO_TITLE_MAX), icon: text('icon', 12, true), filter };
  // only when they are not the usual: `add` draws the add button on a touch screen for a list of tasks too (a shopping
  // list always has it), `look: 'plain'` draws a shopping list as a plain list
  if (x.add === true) out.add = true;
  if (x.look === 'plain') out.look = 'plain';
  return out;
}

/** The ids a surface may pick in a config: the own lists and every entry of todo.lists (on or off). */
export const todoListIds = (cfg) => new Set([LOCAL_TODO_LIST, ...['boards', 'lists'].flatMap((k) => (Array.isArray(cfg?.todo?.[k]) ? cfg.todo[k] : [])).map((l) => l?.id).filter((v) => typeof v === 'string')]);

/** The list an item comes from (an item with none is a typed one). */
export const todoListOf = (item) => (typeof item?.list === 'string' && item.list ? item.list : LOCAL_TODO_LIST);

/**
 * The items a surface shows, in their order: of its lists (null = every list), then by its filter. `today`:
 * YYYY-MM-DD in the screen's time zone. Typed tasks have no star and no due day, so they only show with 'all'.
 */
export function todoShown(items, view, today) {
  const ids = Array.isArray(view?.listIds) && view.listIds.length ? new Set(view.listIds) : null;
  const f = view?.filter;
  return (Array.isArray(items) ? items : []).filter((i) => {
    if (!i || (ids ? !ids.has(todoListOf(i)) : typeof i.aisle === 'string')) return false;
    if (f === 'important') return i.important === true;
    if (f === 'due') return typeof i.due === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(i.due) && i.due <= today;
    return true;
  });
}

/**
 * A surface's heading: its own title, else the name of its one Microsoft list (`names`: the display config's
 * todo.listNames), else `fallback` (the usual "Tareas", in the screen's language).
 */
export function todoTitle(view, names, fallback) {
  const own = typeof view?.title === 'string' ? view.title.trim() : '';
  if (own) return own;
  const ids = Array.isArray(view?.listIds) ? view.listIds : [];
  if (ids.length === 1 && ids[0] !== LOCAL_TODO_LIST) {
    const n = names && typeof names[ids[0]] === 'string' ? names[ids[0]].trim() : '';
    if (n) return n;
  }
  return fallback;
}

/** The surfaces of a screen: its own to-do settings, and those of its to-do cards on a Personalizado screen. */
export function todoViews(screen, cards = []) {
  const out = [screen?.todo ?? {}];
  for (const it of cards) if (it?.kind === 'todo') out.push(it.props ?? {});
  return out;
}

/**
 * The names a screen needs for its headings: only lists that are the one list of one of its surfaces (`views`), on
 * in todo.lists. The other names stay on the server.
 */
export function todoListNames(cfg, views) {
  const lists = new Map(['boards', 'lists'].flatMap((k) => (Array.isArray(cfg?.todo?.[k]) ? cfg.todo[k] : [])).filter((l) => l && l.enabled !== false).map((l) => [l.id, l.name || '']));
  const out = {};
  for (const v of views) {
    const ids = Array.isArray(v?.listIds) ? v.listIds : [];
    if (ids.length === 1 && lists.get(ids[0])) out[ids[0]] = lists.get(ids[0]);
  }
  return out;
}

/** The to-do surfaces a screen really draws: the to-do cards of a Personalizado screen, else its own to-do part when on. */
export function shownTodoViews(screen, cards = []) {
  if (screen?.layout?.preset === 'canvas') return cards.filter((it) => it?.kind === 'todo' && !it.hidden).map((it) => it.props ?? {});
  return screen?.todo?.enabled ? [screen.todo] : [];
}

/**
 * The own lists a screen with these surfaces shows (`show`), and the ones of those a touch screen may add to (`add`):
 * a shopping list picked by a surface, and the lists of tasks of a surface with its add button on. `lists`: listsCore.js
 * listsOf(). Lists of Microsoft, Google and Todoist are not own lists.
 */
export function ownListsOf(views, lists) {
  const show = new Set();
  const add = new Set();
  for (const v of views) {
    const ids = Array.isArray(v?.listIds) && v.listIds.length ? new Set(v.listIds) : null;
    for (const b of lists) {
      if (ids ? !ids.has(b.id) : b.kind === 'shopping') continue;
      show.add(b.id);
      if (b.kind === 'shopping' || v?.add === true) add.add(b.id);
    }
  }
  return { show, add };
}

/** How deep a subtask is drawn (#60): one deeper still follows its parent, at this depth. */
export const TODO_DEPTH_MAX = 4;

const cmpOrder = (a, b) => (a === b ? 0 : a === undefined || a === null ? 1 : b === undefined || b === null ? -1 : a < b ? -1 : a > b ? 1 : 0);

/**
 * Items in the order of their tree (#60, subtasks): each one followed by its subtasks, and theirs, as
 * `[{ item, depth }]` (depth 0 for a top level item, at most TODO_DEPTH_MAX). `parentOf(item)` is the id (`idOf`) of
 * its parent. An item whose parent is not among `items` (closed, left out by a filter, past a limit) is a top level
 * one, where it stands. Top level items keep the order of `items`; subtasks follow theirs, or `orderOf` (numbers or
 * strings, stable) when given. A loop of parents puts its items at the top level. Run it after any filter, so a
 * filter never leaves a subtask indented under nothing.
 */
export function todoTree(items, { idOf = (i) => i?.id, parentOf = (i) => i?.parent, orderOf = null } = {}) {
  const list = (Array.isArray(items) ? items : []).filter((i) => i && typeof i === 'object');
  const byId = new Map();
  for (const it of list) {
    const id = idOf(it);
    if (id !== undefined && id !== null && id !== '' && !byId.has(id)) byId.set(id, it);
  }
  const kids = new Map();
  const roots = [];
  for (const it of list) {
    const p = parentOf(it);
    const parent = p !== undefined && p !== null && p !== '' ? byId.get(p) : undefined;
    if (parent && parent !== it) {
      if (!kids.has(parent)) kids.set(parent, []);
      kids.get(parent).push(it);
    } else roots.push(it);
  }
  if (orderOf) for (const k of kids.values()) k.sort((a, b) => cmpOrder(orderOf(a), orderOf(b)));
  const out = [];
  const seen = new Set();
  // a list, not recursion: a long chain of subtasks cannot run out of stack
  const walk = (top) => {
    const stack = [[top, 0]];
    while (stack.length) {
      const [it, depth] = stack.pop();
      if (seen.has(it)) continue;
      seen.add(it);
      out.push({ item: it, depth: Math.min(depth, TODO_DEPTH_MAX) });
      const k = kids.get(it) ?? [];
      for (let i = k.length - 1; i >= 0; i--) stack.push([k[i], depth + 1]);
    }
  };
  for (const r of roots) walk(r);
  for (const it of list) if (!seen.has(it)) walk(it);
  return out;
}

/**
 * Display to-do items with their subtasks under them (todoTree on `id` and `parent`): a subtask gets `depth` (1 to
 * TODO_DEPTH_MAX), a top level item none.
 */
export function todoNested(items) {
  return todoTree(items).map(({ item, depth }) => {
    if (depth) return { ...item, depth };
    if (item.depth === undefined) return item;
    const rest = { ...item };
    delete rest.depth;
    return rest;
  });
}

/** The ids of every subtask under the item `id` (`parent` links), however deep: closing a Todoist task closes them too. */
export function todoDescendants(items, id) {
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const out = new Set();
  const todo = [id];
  while (todo.length) {
    const p = todo.pop();
    for (const it of list) {
      if (it.parent === p && typeof it.id === 'string' && it.id !== id && !out.has(it.id)) {
        out.add(it.id);
        todo.push(it.id);
      }
    }
  }
  return [...out];
}

/** The ids of the parents of the item `id`, up to the top: reopening a Todoist task reopens them too. */
export function todoAncestors(items, id) {
  const byId = new Map((Array.isArray(items) ? items : []).filter(Boolean).map((i) => [i.id, i]));
  const out = [];
  let p = byId.get(id)?.parent;
  while (typeof p === 'string' && byId.has(p) && p !== id && !out.includes(p)) {
    out.push(p);
    p = byId.get(p).parent;
  }
  return out;
}
