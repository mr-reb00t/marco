// The household's own lists: tasks and shopping (config.todo.items and boards; the rules are core/listsCore.js). Every
// part of Marco that reads or changes them goes through this file: the admin, the phone pages, a tap on a screen, the
// webhook API, the ingredients of the week's meals and other modules (listBoards, addItems, setDone).
//
// Two people at the same time: a change is one item ("tick this", "add that"), applied to the lists as they are at that
// moment, never a whole list sent back. The admin's save of the whole config does not carry the lists at all (store.js
// keepLists), and a change here is not a config save, so neither can undo the other.
//
// Everyone hears at once: screens get the `todo` live event, phones and the admin wait on `GET …/lists?rev=` (waitLists),
// which answers when `rev` is old. data/lists.json keeps what is not a setting: what was bought before (the
// suggestions), the ids of the changes already applied (a phone that lost the answer sends them again) and which meals
// already went on a list.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { events, getConfig, paths, updateLists, writeFileAtomic } from './store.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { familyClock } from './family.js';
import { mealieDishesNow, mealieMeals, recipeIngredients } from './mealie.js';
import { t as serverT } from './core/lib/i18n.js';
import { fold } from './core/lib/text.js';
import { addDays } from './core/lib/tz.js';
import { mealsForDate, newId } from './core/familyCore.js';
import { householdLang } from './core/familyAccessCore.js';
import { MEAL_DAYS, MEAL_KEY_RE, textItems } from './core/mealListCore.js';
import {
  applyListOp, boardOf, cleanText, itemKey, kindOf, LIST_KINDS, LIST_NAME_MAX, listsOf, listView, LOCAL_LIST, MAX_LISTS,
  parseItem, suggestItems,
} from './core/listsCore.js';

export { LOCAL_LIST };
/** Changes in one request. */
export const MAX_OPS = 50;
/** How long GET …/lists?rev= waits for a change, and how many may wait at once. */
export const WAIT_MS = 25_000;
const MAX_WAITING = 200;
/** Ids of the latest adds sent with the lists, so a phone whose answer got lost does not count its own add twice. */
const APPLIED_SENT = 60;
const MAX_RECIPES = 200;
const MEALS_KEPT_DAYS = 30;

// ---------------------------------------------------------------- data/lists.json

const empty = () => ({ history: {}, alias: {}, meals: {}, recipes: {} });
let learnt = null;
let learntFrom = null;

function load() {
  if (learnt && learntFrom === paths.lists) return learnt;
  learntFrom = paths.lists;
  learnt = empty();
  try {
    const raw = JSON.parse(fs.readFileSync(paths.lists, 'utf8'));
    for (const k of Object.keys(learnt)) if (raw?.[k] && typeof raw[k] === 'object' && !Array.isArray(raw[k])) learnt[k] = raw[k];
  } catch (err) {
    // only suggestions and marks are in it: a broken file starts again, the lists themselves are in the config
    if (err.code !== 'ENOENT') console.warn(`[lists] cannot read ${paths.lists}: ${err.message}; starting it again`);
  }
  return learnt;
}

function keep(next) {
  learnt = next;
  try { writeFileAtomic(paths.lists, JSON.stringify(learnt)); } catch (err) { console.warn('[lists] suggestions not saved:', err.message); }
}

// ---------------------------------------------------------------- telling everyone

const BOOT = crypto.randomBytes(4).toString('hex');
let version = 0;
const waiting = new Set();
/** The version of the lists: another one after every change (and after a restart). */
export const listsRev = () => `${BOOT}.${version}`;

function bump() {
  version++;
  for (const wake of [...waiting]) wake();
}
events.on('lists', () => {
  bump();
  publish('todo', {});
});
// a restored backup, an import, a changed language or menu: who waits reads again (the screens hear `config`)
events.on('config', bump);

/** Resolves when the lists are not at `rev` any more, after WAIT_MS, or when who asked (`res`) goes away. */
export function waitLists(rev, res, ms = WAIT_MS) {
  if (rev !== listsRev() || waiting.size >= MAX_WAITING) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      waiting.delete(done);
      res?.off?.('close', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    timer.unref?.();
    waiting.add(done);
    res?.on?.('close', done);
  });
}

// ---------------------------------------------------------------- reading

const langNow = () => householdLang(getConfig());
const nameOf = (b, lang = langNow()) => (b.id === LOCAL_LIST ? serverT('todoList', lang) : b.name);

/** Every own list: [{ id, name, kind: 'todo' | 'shopping', emoji }], the original one ('local') first. */
export function listBoards() {
  const lang = langNow();
  return listsOf(getConfig().todo).map((b) => ({ ...b, name: nameOf(b, lang) }));
}

/** The name of a list ('' when it is gone). */
export const listName = (id) => listBoards().find((b) => b.id === id)?.name ?? '';

/** A list by its id or its name (accents and case do not matter), or null. */
export function findBoard(nameOrId) {
  const all = listBoards();
  const f = fold(cleanText(nameOrId));
  return f ? all.find((b) => b.id === nameOrId) ?? all.find((b) => fold(b.name) === f) ?? null : null;
}

/** The items of a list, with the aisle of each on a shopping list. */
export const listItems = (boardId) => listView(getConfig().todo, boardId, { lang: langNow() });

/** What to offer with one tap on a shopping list: often and lately bought things that are not on it. */
export const suggestionsOf = (boardId, max = 40) => suggestItems(load().history, boardId, getConfig().todo.items, { lang: langNow(), now: Date.now(), max });

/** The lists as a phone and the admin draw them. `ids`: only those (a Set), or null for every list. */
export function listsState(ids = null) {
  const cfg = getConfig();
  const lists = listBoards().filter((b) => !ids || ids.has(b.id)).map((b) => ({
    ...b, items: listItems(b.id), ...(b.kind === 'shopping' ? { suggest: suggestionsOf(b.id) } : {}),
  }));
  let aisles = cfg.todo.aisles ?? {};
  if (ids) {
    // the corrections are of the whole house and each one names an item: only those of what these lists have or offer
    const known = new Set(lists.flatMap((l) => [...l.items.map((i) => i.text), ...(l.suggest ?? [])]).map(itemKey));
    aisles = Object.fromEntries(Object.entries(aisles).filter(([k]) => known.has(k)));
  }
  return {
    rev: listsRev(),
    lang: langNow(),
    lists,
    aisles,
    applied: Object.fromEntries(Object.entries(load().alias).slice(-APPLIED_SENT)),
    // the week's meals can go on a list
    meals: Boolean(cfg.family?.enabled && cfg.family.meals?.enabled),
  };
}

// ---------------------------------------------------------------- changing

/** The activity log's line of a batch: what was added, ticked or taken off which list. Ticks of a shop are not logged one by one. */
function logOps(done, { by, req, log }) {
  if (log === false) return;
  const groups = new Map();
  for (const { op, r } of done) {
    if (r.error || r.same) continue;
    const action = op.op === 'done' ? (op.done === true ? 'done' : 'undone') : op.op;
    if (action === 'move' || action === 'edit' || (op.op === 'clear' && !r.n)) continue;
    if (op.op === 'done' && kindOf(getConfig().todo, r.list) === 'shopping') continue;
    const k = `${action}|${r.list}`;
    const g = groups.get(k) ?? { action, list: listName(r.list), n: 0, text: '' };
    g.n += op.op === 'clear' ? r.n : 1;
    if (r.text && op.op !== 'clear') g.text = g.text ? `${g.text}, ${r.text}`.slice(0, 80) : r.text.slice(0, 80);
    groups.set(k, g);
  }
  for (const data of groups.values()) logActivity('list.changed', { req, ...(by ? { actor: by } : {}), data });
}

/**
 * Apply changes (core applyListOp) in order. `lists`: the only lists they may touch (a Set), or null for all. Answers one
 * result per change. A change that cannot be done stops nothing: the others are. Throws when the disk refuses the save
 * (nothing is applied then).
 * @param {object[]} ops
 * @param {{ by?: string, req?: any, lists?: Set<string> | null, log?: boolean }} [opts] by: who, for the activity log
 */
export function applyOps(ops, { by = '', req = null, lists = null, log = true } = {}) {
  const mem = structuredClone(load());
  const results = [];
  const run = (todo) => {
    const s = { items: todo.items, boards: todo.boards ?? [], aisles: todo.aisles ?? {}, history: mem.history, alias: mem.alias };
    for (const op of ops) results.push(applyListOp(s, op, { newId: () => newId('t_'), now: Date.now(), lists }));
    todo.items = s.items;
    if (Object.keys(s.aisles).length) todo.aisles = s.aisles;
  };
  // a dry run first: a batch that changes nothing (a phone sending again what already arrived) writes and tells nothing
  const same = (r) => r.error || r.same;
  const probe = structuredClone(getConfig().todo);
  run(probe);
  if (!results.every(same)) {
    updateLists((todo) => {
      todo.items = probe.items;
      if (probe.aisles) todo.aisles = probe.aisles;
    }, { req });
    keep(mem);
  }
  logOps(ops.map((op, i) => ({ op, r: results[i] })), { by, req, log });
  return results;
}

/**
 * Add items to a list. On a shopping list "2 leches" is two of them, and one that is already there gets more instead of
 * a second line.
 * @param {string} boardId 'local' or a tb_… id
 * @param {string[]} texts
 * @param {{ by?: string, req?: any, log?: boolean }} [opts]
 * @returns {{ items: { id: string, text: string, merged: boolean }[], error?: 'unknown_list' | 'todo_full' | 'text_required' }}
 */
export function addItems(boardId, texts, opts = {}) {
  const results = applyOps(texts.map((text) => ({ op: 'add', list: boardId, text })), opts);
  const bad = results.find((r) => r.error);
  return { items: results.filter((r) => r.ok).map((r) => ({ id: r.item, text: r.text, merged: r.merged === true })), ...(bad ? { error: bad.error } : {}) };
}

/** Tick an item or take the tick back. False when it is gone. */
export function setDone(itemId, done, opts = {}) {
  return !applyOps([{ op: 'done', item: itemId, done: done === true }], opts)[0].error;
}

/** Take the ticked items off a list. How many went. */
export const clearDone = (boardId, opts = {}) => applyOps([{ op: 'clear', list: boardId }], opts)[0].n ?? 0;

// ---------------------------------------------------------------- the lists themselves (admin only)

const setFamily = (todo, id, on) => {
  const set = new Set(todo.familyLists ?? []);
  if (on) set.add(id);
  else set.delete(id);
  if (set.size) todo.familyLists = [...set];
  else delete todo.familyLists;
};
const logBoard = (action, list, req) => logActivity('list.changed', { req, data: { action, list } });

/** A new list from { name, kind, emoji, family }. { board } or { error, status }. */
export function createBoard(b, { req = null } = {}) {
  const name = cleanText(b?.name, LIST_NAME_MAX);
  if (!name) return { error: 'name_required', status: 400 };
  if (!LIST_KINDS.includes(b.kind)) return { error: 'bad_kind', status: 400 };
  const all = listsOf(getConfig().todo);
  if (all.length >= MAX_LISTS) return { error: 'too_many_lists', status: 409 };
  let id;
  do id = newId('tb_'); while (all.some((x) => x.id === id));
  const board = { id, name, kind: b.kind, emoji: cleanText(b.emoji, 12) };
  updateLists((todo) => {
    todo.boards = [...(todo.boards ?? []), board];
    if (b.family === true) setFamily(todo, id, true);
  }, { req });
  logBoard('created', name, req);
  return { board };
}

/** Change a list: { name?, emoji?, family? } (family: shown on the family page, the only one the original list has). */
export function updateBoard(id, b, { req = null } = {}) {
  const board = listsOf(getConfig().todo).find((x) => x.id === id);
  if (!board) return { error: 'not_found', status: 404 };
  const own = id !== LOCAL_LIST;
  const name = own && b?.name !== undefined ? cleanText(b.name, LIST_NAME_MAX) : board.name;
  if (own && !name) return { error: 'name_required', status: 400 };
  updateLists((todo) => {
    if (own) Object.assign(todo.boards.find((x) => x.id === id), { name, ...(b.emoji !== undefined ? { emoji: cleanText(b.emoji, 12) } : {}) });
    if (typeof b?.family === 'boolean') setFamily(todo, id, b.family);
  }, { req });
  return { ok: true };
}

/** Delete a list with its items; screens that showed it do not any more. */
export function deleteBoard(id, { req = null } = {}) {
  const name = listName(id);
  if (id === LOCAL_LIST || !name) return { error: 'not_found', status: 404 };
  updateLists((todo) => {
    todo.boards = todo.boards.filter((b) => b.id !== id);
    if (!todo.boards.length) delete todo.boards;
    todo.items = todo.items.filter((i) => boardOf(i) !== id);
  }, { req, prune: true });
  const mem = load();
  if (mem.history[id]) {
    delete mem.history[id];
    keep(mem);
  }
  logBoard('deleted', name, req);
  return { ok: true };
}

/** What the admin keeps in its copy of the config after a change here. */
export function listsConfig() {
  const { items, boards, aisles, familyLists } = getConfig().todo;
  return { items, ...(boards ? { boards } : {}), ...(aisles ? { aisles } : {}), ...(familyLists ? { familyLists } : {}) };
}

/** The lists the family page shows (config.todo.familyLists), as a Set. */
export const familyListIds = () => new Set(getConfig().todo.familyLists ?? []);

// ---------------------------------------------------------------- the week's meals

const mealsOn = (cfg) => Boolean(cfg.family?.enabled && cfg.family.meals?.enabled);

/** The meals from today on: [{ key, date, slot, text, dishes: [{ id, text }], added }]. added: when its ingredients went on a list. */
function mealsAhead() {
  const cfg = getConfig();
  if (!mealsOn(cfg)) return [];
  const overlay = mealieMeals();
  const dishes = overlay ? mealieDishesNow() : null;
  const { today } = familyClock(cfg);
  const mem = load();
  const out = [];
  for (let i = 0; i < MEAL_DAYS; i++) {
    const date = addDays(today, i);
    for (const [slot, text] of Object.entries(mealsForDate(cfg.family.meals, date, overlay))) {
      const key = `${date}|${slot}`;
      const from = overlay?.[date]?.[slot] ? dishes?.[key] : null;
      const mark = mem.meals[key];
      out.push({ key, date, slot, text, dishes: from ?? [{ id: '', text }], added: mark && mark.text === fold(text) ? new Date(mark.at).toISOString() : null });
    }
  }
  return out;
}

/** The meals of the coming days, for choosing: [{ key, date, slot, text, added }]. */
export const mealChoices = () => mealsAhead().map(({ dishes, ...m }) => m);

/**
 * The ingredients of the meals `keys`: per meal { key, date, slot, text, added, items: [{ text, qty?, unit?, have }], error? }.
 * A Mealie recipe says them itself; a meal typed in Marco has the ones used for it last time, else what its words say.
 * `have`: an open item of the list already is that. `error`: Mealie did not answer for one of its recipes.
 */
export async function mealIngredients(keys, boardId) {
  const lang = langNow();
  const wanted = new Set(keys.filter((k) => typeof k === 'string' && MEAL_KEY_RE.test(k)));
  const on = new Set(getConfig().todo.items.filter((i) => boardOf(i) === boardId && !i.done).map((i) => itemKey(i.text)));
  const mem = load();
  return Promise.all(mealsAhead().filter((m) => wanted.has(m.key)).map(async ({ dishes, ...m }) => {
    let error = '';
    const lists = await Promise.all(dishes.map(async (d) => {
      if (!d.id) {
        const k = itemKey(d.text);
        return Object.hasOwn(mem.recipes, k) ? mem.recipes[k].map(parseItem) : textItems(d.text, lang);
      }
      try {
        return await recipeIngredients(d.id);
      } catch (err) {
        error = err.code || 'unreachable';
        return [];
      }
    }));
    return { ...m, own: dishes.every((d) => !d.id), items: lists.flat().map((i) => ({ ...i, have: on.has(itemKey(i.text)) })), ...(error ? { error } : {}) };
  }));
}

/**
 * Put the chosen ingredients of some meals on a list: meals = [{ key, items: [{ text, qty?, unit? }] }]. Meals whose
 * ingredients are already on a list are refused with `already_added` (and their texts) unless `again`: nothing is ever
 * added twice without asking. What was chosen for a meal typed in Marco is offered again the next time it is on the menu.
 */
export function addMealItems(boardId, meals, { again = false, by = '', req = null, lists = null } = {}) {
  if (!kindOf(getConfig().todo, boardId) || (lists && !lists.has(boardId))) return { error: 'unknown_list', status: 404 };
  const ahead = new Map(mealsAhead().map((m) => [m.key, m]));
  const chosen = (Array.isArray(meals) ? meals : []).filter((m) => ahead.has(m?.key) && Array.isArray(m.items) && m.items.length);
  if (!chosen.length) return { error: 'nothing_chosen', status: 400 };
  const twice = chosen.map((m) => ahead.get(m.key)).filter((m) => m.added);
  if (twice.length && again !== true) return { error: 'already_added', status: 409, meals: twice.map((m) => m.text) };
  const ops = chosen.flatMap((m) => m.items.slice(0, 60)).map((i) => ({ op: 'add', list: boardId, text: i?.text, qty: i?.qty, unit: i?.unit }));
  if (ops.length > 400) return { error: 'too_many_items', status: 400 };
  const results = applyOps(ops, { by, req });
  const n = results.filter((r) => r.ok).length;
  if (!n) return { error: results[0].error, status: 409 };
  const mem = load();
  const old = addDays(familyClock().today, -MEALS_KEPT_DAYS);
  for (const k of Object.keys(mem.meals)) if (k < old) delete mem.meals[k];
  for (const m of chosen) {
    const { text, dishes } = ahead.get(m.key);
    mem.meals[m.key] = { text: fold(text), at: Date.now() };
    if (dishes.length === 1 && !dishes[0].id) {
      const k = itemKey(dishes[0].text);
      delete mem.recipes[k];
      mem.recipes[k] = m.items.map((i) => cleanText(i?.text)).filter(Boolean).slice(0, 60);
    }
  }
  for (const k of Object.keys(mem.recipes).slice(0, -MAX_RECIPES)) delete mem.recipes[k];
  keep(mem);
  const full = results.some((r) => r.error === 'todo_full');
  return { ok: true, n, ...(full ? { full: true } : {}) };
}

/** Tests: forget what is in memory. */
export function _resetLists() {
  learnt = null;
  learntFrom = null;
}
