// The admin's side menu as the household left it: the order of its groups, the hidden ones, its own headings and entries
// (a page, an action, a link), and the three shortcuts of the phone's bar. Pure, shared by the validation
// (server/core/homeCore.js sanitizeAdminPrefs) and the admin (web/admin/menu.ts).
//
// Stored as config.admin.menu = { items?, bar? }, each only when it differs from the default (the menu as it always was).
// `items` has every group once: one that a later version of Marco adds goes to the end, in sight. What this version does
// not know (a kind, a page, an action) is dropped; a value it knows and is wrong is an error.
//
// An entry keeps what it opens, not a copy of it: without `name` or `icon` it shows those of its target, so it follows a
// screen that is renamed. An entry of a screen that was deleted stays until somebody removes it in the editor.

/** The groups of the menu, in the default order (web/admin/navFilter.ts NAV_GROUPS). */
export const MENU_GROUPS = Object.freeze(['home', 'screen', 'screens', 'calendar', 'todo', 'family', 'meals', 'media', 'alerts', 'info', 'widgets', 'ha', 'connect', 'system']);
/** The pages an entry may open (web/admin/navFilter.ts NAV_ITEMS). */
export const MENU_PAGES = Object.freeze([
  'home', 'layout', 'background', 'screen', 'datetime', 'message', 'eink', 'screens', 'carousels', 'displays', 'calendars', 'local', 'birthdays', 'countdowns', 'filters', 'icons',
  'family', 'meals', 'todo', 'photos', 'videos', 'immich', 'alerts', 'doorbell', 'weather', 'news', 'widgets', 'connections', 'homeassistant', 'cameras', 'spotify', 'api', 'assistants',
  'backups', 'activity', 'security', 'status', 'menu',
]);
/** The actions an entry may run: those of the command palette, without their "a-". `view` opens a screen. */
export const MENU_ACTIONS = Object.freeze(['announce', 'refresh', 'night-on', 'night-off', 'night-auto', 'private-hour', 'private-open', 'private-off', 'view', 'backup']);
/** Groups that cannot be hidden: without them there would be no way back to the editor. */
export const MENU_FIXED = Object.freeze(['home', 'system']);
export const MAX_MENU_ENTRIES = 20;
export const MAX_MENU_HEADINGS = 5;
export const MAX_MENU_NAME = 40;
/** The phone's bar: three shortcuts (a group or an own entry) before "More". */
export const DEFAULT_MENU_BAR = Object.freeze(['home', 'alerts', 'family']);
/** The heading Marco puts over the pages of the whole house. */
export const HOUSE_HEADING = 'house';

const OWN_ID = /^m_[a-z0-9]{4,24}$/;
const ANCHOR = /^[a-z][A-Za-z0-9-]{0,39}$/;
const SCREEN_ID = /^[A-Za-z0-9_-]{1,64}$/;
const ICON = /^[a-z][A-Za-z0-9]{0,23}$/;
const URL_BAD = /[\s"'<>\\\u0000-\u001f\u007f]/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The address of a link as it is stored, or null: http(s) only, whole, with no user or password in it. */
export function menuUrl(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.length > 1024 || URL_BAD.test(s) || !/^https?:\/\/[^/?#]/i.test(s)) return null;
  try {
    const u = new URL(s);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

/** The menu nobody changed. */
export function defaultMenu() {
  const items = MENU_GROUPS.map((id) => ({ kind: 'group', id }));
  items.splice(2, 0, { kind: 'heading', id: HOUSE_HEADING });
  return { items, bar: [...DEFAULT_MENU_BAR] };
}

/** One own entry (page, action or link), or null when it is dropped; `bad(field, message)` hears what is wrong. */
function readEntry(it, bad) {
  let ok = true;
  const no = (field, message) => {
    bad(field, message);
    ok = false;
  };
  const out = { kind: it.kind, id: it.id };
  if (it.kind === 'page') {
    if (typeof it.page !== 'string') no('page', 'expected string');
    else if (!MENU_PAGES.includes(it.page)) return null;
    out.page = it.page;
    if (it.anchor !== undefined) {
      if (typeof it.anchor !== 'string' || !ANCHOR.test(it.anchor)) no('anchor', 'invalid anchor');
      out.anchor = it.anchor;
    }
  } else if (it.kind === 'action') {
    if (typeof it.action !== 'string') no('action', 'expected string');
    else if (!MENU_ACTIONS.includes(it.action)) return null;
    out.action = it.action;
    if (it.action === 'view' && it.screen === undefined) no('screen', 'required');
  } else {
    out.url = menuUrl(it.url);
    if (!out.url) no('url', 'expected an http(s) address without user or password');
  }
  if (it.screen !== undefined && (it.kind === 'page' || it.action === 'view')) {
    if (typeof it.screen !== 'string' || !SCREEN_ID.test(it.screen)) no('screen', 'invalid id');
    out.screen = it.screen;
  }
  if (it.name !== undefined) {
    const name = typeof it.name === 'string' ? it.name.trim() : null;
    if (name === null || name.length > MAX_MENU_NAME || /[\u0000-\u001f\u007f]/.test(name)) no('name', `text of up to ${MAX_MENU_NAME} characters`);
    else if (name) out.name = name;
  }
  if (it.icon !== undefined) {
    if (typeof it.icon !== 'string' || !ICON.test(it.icon)) no('icon', 'invalid icon');
    out.icon = it.icon;
  }
  if (it.emoji !== undefined) {
    if (typeof it.emoji !== 'string' || it.emoji.length > 16 || /[\u0000-\u001f\u007f<>&"']/.test(it.emoji)) no('emoji', 'invalid emoji');
    else if (it.emoji) {
      out.emoji = it.emoji;
      delete out.icon;
    }
  }
  return ok ? out : null;
}

function readItems(list, err, path) {
  const out = [];
  const seen = new Set();
  let entries = 0;
  let headings = 0;
  list.forEach((it, i) => {
    const bad = (field, message) => err(`${path}[${i}]${field ? `.${field}` : ''}`, message);
    if (!isObj(it)) return bad('', 'expected object');
    const own = it.kind === 'page' || it.kind === 'action' || it.kind === 'link';
    if (it.kind !== 'group' && it.kind !== 'heading' && !own) return;
    if (typeof it.id !== 'string') return bad('id', 'expected string');
    const builtin = it.kind === 'group' || (it.kind === 'heading' && it.id === HOUSE_HEADING);
    if (it.kind === 'group' && !MENU_GROUPS.includes(it.id)) return;
    if (!builtin && !OWN_ID.test(it.id)) return bad('id', 'invalid id');
    if (seen.has(it.id)) return bad('id', 'duplicate id');
    let item;
    if (builtin) {
      if (it.hidden !== undefined && typeof it.hidden !== 'boolean') return bad('hidden', 'expected boolean');
      if (it.hidden && MENU_FIXED.includes(it.id)) return bad('hidden', 'this group cannot be hidden');
      item = { kind: it.kind, id: it.id, ...(it.hidden ? { hidden: true } : {}) };
    } else if (it.kind === 'heading') {
      const name = typeof it.name === 'string' ? it.name.trim() : '';
      if (!name || name.length > MAX_MENU_NAME || /[\u0000-\u001f\u007f]/.test(name)) return bad('name', `text of 1 to ${MAX_MENU_NAME} characters`);
      if (++headings > MAX_MENU_HEADINGS) return bad('', `too many headings (max ${MAX_MENU_HEADINGS})`);
      item = { kind: 'heading', id: it.id, name };
    } else {
      item = readEntry(it, bad);
      if (!item) return;
      if (++entries > MAX_MENU_ENTRIES) return bad('', `too many entries (max ${MAX_MENU_ENTRIES})`);
    }
    seen.add(it.id);
    out.push(item);
  });
  for (const id of MENU_GROUPS) if (!seen.has(id)) out.push({ kind: 'group', id });
  if (!seen.has(HOUSE_HEADING)) out.push({ kind: 'heading', id: HOUSE_HEADING, hidden: true });
  return out;
}

function readMenu(raw, err, path) {
  const menu = defaultMenu();
  if (raw === undefined || raw === null) return menu;
  if (!isObj(raw)) {
    err(path, 'expected object');
    return menu;
  }
  if (raw.items !== undefined) {
    if (Array.isArray(raw.items) && raw.items.length <= 100) menu.items = readItems(raw.items, err, `${path}.items`);
    else err(`${path}.items`, 'expected array of up to 100 items');
  }
  if (raw.bar !== undefined) {
    if (!Array.isArray(raw.bar) || raw.bar.length > DEFAULT_MENU_BAR.length || raw.bar.some((x) => typeof x !== 'string')) err(`${path}.bar`, `expected up to ${DEFAULT_MENU_BAR.length} ids`);
    else {
      const ids = new Set(menu.items.filter((it) => it.kind !== 'heading').map((it) => it.id));
      const bar = [...new Set(raw.bar)].filter((id) => ids.has(id));
      if (bar.length) menu.bar = bar;
    }
  }
  return menu;
}

/** The whole menu of a stored value (undefined = the default). Never throws. */
export const menuOf = (raw) => readMenu(raw, () => {}, '');

/** config.admin.menu as stored: only what differs from the default (undefined when nothing does). */
export function sanitizeMenu(raw, err = () => {}, path = 'admin.menu') {
  const menu = readMenu(raw, err, path);
  const def = defaultMenu();
  const out = {};
  for (const k of ['items', 'bar']) if (JSON.stringify(menu[k]) !== JSON.stringify(def[k])) out[k] = menu[k];
  return Object.keys(out).length ? out : undefined;
}
