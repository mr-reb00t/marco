// The household's own lists over HTTP (server/lists.js; docs/API.md "Lists"). The same five routes for the three pages
// that edit them, each with its own access:
//   the admin        /api/admin/lists     (session; every list, and the lists themselves)
//   a person's page  /api/member/lists    (their token and the to-do permission; every list)
//   the family page  /api/family/lists    (the family link; only config.todo.familyLists)
//     GET  …              → ListsState; ?rev=<rev> waits up to 25 s for a change
//     POST …/ops          { ops: ListOp[] } → { ok, results, state }
//     GET  …/meals        → { meals: MealChoice[] }
//     POST …/meals/items  { list, meals: [key] } → { meals: MealIngredients[] }
//     POST …/meals/add    { list, meals: [{ key, items }], again? } → { ok, n, state } | 409 already_added { meals }
//   admin only:  POST …/boards { name, kind, emoji, family }, PATCH and DELETE …/boards/:id
// Screens (after displayAuth), for a touch screen that shows the list:
//     GET  /api/display/todo/suggest?list=  → { items: [text] }
//     POST /api/display/todo/add  { list, text } → { ok }
// Hooks (bearer token with the `lists` scope), by the name or the id of a list:
//     GET  /api/hooks/lists[?list=], POST /api/hooks/lists/add | done | clear
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { getConfig } from '../store.js';
import { requestScreen } from '../displayAccess.js';
import { screenPrivacy } from '../privacy.js';
import { allowDisplayToggle, trustedDisplay } from '../family.js';
import { canvasCards } from '../core/canvasCore.js';
import { todoTouch } from '../core/screens.js';
import { ownListsOf, shownTodoViews } from '../core/todoCore.js';
import { cleanText, itemKey, listsOf, splitItems } from '../core/listsCore.js';
import { fold } from '../core/lib/text.js';
import {
  addItems, addMealItems, applyOps, clearDone, createBoard, deleteBoard, findBoard, listBoards, listItems, listsConfig,
  listsRev, listsState, MAX_OPS, mealChoices, mealIngredients, setDone, suggestionsOf, updateBoard, waitLists,
} from '../lists.js';

const body = (req) => (req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {});
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Requests with changes per minute of one person, one family link or the admin. */
export const CHANGES_PER_MIN = 90;
const hits = new Map();
function allow(key, now = Date.now()) {
  const l = (hits.get(key) ?? []).filter((x) => now - x < 60_000);
  if (l.length >= CHANGES_PER_MIN) return false;
  l.push(now);
  hits.set(key, l);
  if (hits.size > 500) for (const [k, v] of hits) if (now - v.at(-1) > 60_000) hits.delete(k);
  return true;
}

/**
 * The shared routes under `base`. `access(req)`: the lists this request may use (a Set, null for all) or false for none
 * (asked again after a wait, so a permission taken away counts at once). `who(req)`: { key, by } for the limit and the log.
 */
export function listRoutes(r, base, { access, who, state = listsState }) {
  const open = (req, res) => {
    const ids = access(req);
    if (ids !== false) return { ids };
    res.status(403).json({ error: 'not_allowed', code: 'not_allowed' });
    return null;
  };
  const change = (req, res) => {
    const a = open(req, res);
    if (!a) return null;
    const w = who(req);
    if (allow(w.key)) return { ...a, by: w.by };
    res.set('retry-after', '60');
    res.status(429).json({ error: 'too many changes, wait a minute', code: 'rate_limited' });
    return null;
  };

  r.get(base, wrap(async (req, res) => {
    if (!open(req, res)) return;
    const rev = typeof req.query.rev === 'string' ? req.query.rev : '';
    if (rev) await waitLists(rev, res);
    if (res.destroyed) return;
    const a = open(req, res);
    if (!a) return;
    res.set('cache-control', 'private, no-store');
    res.json(rev && rev === listsRev() ? { rev } : state(a.ids));
  }));

  r.post(`${base}/ops`, (req, res) => {
    const a = change(req, res);
    if (!a) return;
    const { ops } = body(req);
    if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) return res.status(400).json({ error: 'bad_ops', code: 'bad_ops' });
    const results = applyOps(ops, { by: a.by, req, lists: a.ids });
    res.json({ ok: true, results, state: state(a.ids) });
  });

  r.get(`${base}/meals`, (req, res) => {
    if (open(req, res)) res.json({ meals: mealChoices() });
  });

  r.post(`${base}/meals/items`, wrap(async (req, res) => {
    const a = change(req, res);
    if (!a) return;
    const b = body(req);
    if (!Array.isArray(b.meals) || b.meals.length > 60) return res.status(400).json({ error: 'nothing_chosen', code: 'nothing_chosen' });
    if (a.ids && !a.ids.has(b.list)) return res.status(404).json({ error: 'unknown_list', code: 'unknown_list' });
    res.json({ meals: await mealIngredients(b.meals, b.list) });
  }));

  r.post(`${base}/meals/add`, (req, res) => {
    const a = change(req, res);
    if (!a) return;
    const b = body(req);
    const out = addMealItems(b.list, b.meals, { again: b.again === true, by: a.by, req, lists: a.ids });
    if (out.error) return res.status(out.status).json({ error: out.error, code: out.error, ...(out.meals ? { meals: out.meals } : {}) });
    res.json({ ...out, state: state(a.ids) });
  });
}

export function listsAdminRouter() {
  const r = Router();
  r.use('/lists', requireAuth, (req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  // the admin also gets what its own copy of the config must follow
  const state = () => ({ ...listsState(), config: listsConfig() });
  listRoutes(r, '/lists', { access: () => null, who: () => ({ key: 'admin' }), state });
  const send = (res, out) => (out.error ? res.status(out.status).json({ error: out.error, code: out.error }) : res.json({ ...out, state: state() }));
  r.post('/lists/boards', (req, res) => send(res, createBoard(body(req), { req })));
  r.patch('/lists/boards/:id', (req, res) => send(res, updateBoard(String(req.params.id), body(req), { req })));
  r.delete('/lists/boards/:id', (req, res) => send(res, deleteBoard(String(req.params.id), { req })));
  return r;
}

/** The list a touch screen may add to for this request, or null (answered: 403 touch_off or 404 not_found). */
function screenList(req, res, id) {
  const cfg = getConfig();
  const { screen, empty } = requestScreen(cfg, req);
  if (empty || screen.screen?.touch !== true || !todoTouch(screen, screenPrivacy(cfg, screen).active, trustedDisplay(req))) {
    res.status(403).json({ error: 'touch is off on this screen', code: 'touch_off' });
    return null;
  }
  const { add } = ownListsOf(shownTodoViews(screen, canvasCards(screen.canvas?.items)), listsOf(cfg.todo));
  if (typeof id === 'string' && add.has(id)) return { screen, id };
  res.status(404).json({ error: 'this list cannot be added to from this screen', code: 'not_found' });
  return null;
}

export function listsDisplayRouter({ jsonOnly }) {
  const r = Router();
  r.get('/display/todo/suggest', (req, res) => {
    res.set('cache-control', 'private, no-store');
    const at = screenList(req, res, req.query.list);
    if (at && !allow(`suggest:${at.screen.id}`)) return res.status(429).json({ error: 'too many requests, wait a minute', code: 'rate_limited' });
    if (at) res.json({ items: listBoards().find((b) => b.id === at.id)?.kind === 'shopping' ? suggestionsOf(at.id) : [] });
  });
  r.post('/display/todo/add', jsonOnly, (req, res) => {
    const b = body(req);
    const at = screenList(req, res, b.list);
    if (!at) return;
    if (!allowDisplayToggle(at.screen.id)) {
      res.set('retry-after', '60');
      return res.status(429).json({ error: 'too many changes, wait a minute', code: 'rate_limited' });
    }
    const shopping = listBoards().find((x) => x.id === at.id)?.kind === 'shopping';
    const texts = splitItems(b.text, shopping).slice(0, 20);
    if (!texts.length) return res.status(400).json({ error: 'text required', code: 'text_required' });
    const out = addItems(at.id, texts, { by: `display:${at.screen.slug}`, req });
    if (out.error) return res.status(409).json({ error: out.error, code: out.error });
    res.json({ ok: true });
  });
  return r;
}

/** The hook routes, added to the hooks router `r` (bearerAuth already ran). */
export function listsHooks(r, { scope, jsonOnly }) {
  const info = (b) => {
    const items = listItems(b.id);
    return { id: b.id, name: b.name, kind: b.kind, emoji: b.emoji, open: items.filter((i) => !i.done).length, done: items.filter((i) => i.done).length };
  };
  const names = () => listBoards().map((b) => b.name);
  const listOf = (req, res, v) => {
    const b = findBoard(v);
    if (!b) res.status(404).json({ error: typeof v === 'string' && v.trim() ? 'unknown list' : 'list required', lists: names() });
    return b;
  };
  const by = (req) => `token:${req.apiToken.name}`;

  r.get('/lists', scope, (req, res) => {
    if (req.query.list === undefined) return res.json({ lists: listBoards().map(info) });
    const b = listOf(req, res, req.query.list);
    if (b) res.json({ ...info(b), items: listItems(b.id) });
  });
  r.post('/lists/add', scope, jsonOnly, (req, res) => {
    const q = body(req);
    const b = listOf(req, res, q.list);
    if (!b) return;
    const given = Array.isArray(q.items) ? q.items : [q.item ?? q.items];
    if (given.length > MAX_OPS || given.some((x) => typeof x !== 'string')) return res.status(400).json({ error: `items must be a text or a list of at most ${MAX_OPS} texts` });
    const texts = given.map((x) => cleanText(x)).filter(Boolean);
    if (!texts.length) return res.status(400).json({ error: 'items is empty' });
    const out = addItems(b.id, texts, { by: by(req), req });
    if (out.error) return res.status(409).json({ error: out.error === 'todo_full' ? 'the list is full' : out.error, items: out.items });
    res.json({ ok: true, items: out.items });
  });
  r.post('/lists/done', scope, jsonOnly, (req, res) => {
    const q = body(req);
    const b = listOf(req, res, q.list);
    if (!b) return;
    const done = q.done !== false;
    const text = cleanText(q.item);
    const items = listItems(b.id);
    const named = items.filter((i) => fold(i.text) === fold(text));
    const hits = named.length ? named : items.filter((i) => itemKey(i.text) === itemKey(text));
    const it = items.find((i) => i.id === text) ?? (text ? hits.find((i) => i.done !== done) ?? hits[0] : undefined);
    if (!it) return res.status(404).json({ error: 'no such item on this list' });
    setDone(it.id, done, { by: by(req), req });
    res.json({ ok: true, item: { id: it.id, text: it.text, done } });
  });
  r.post('/lists/clear', scope, jsonOnly, (req, res) => {
    const b = listOf(req, res, body(req).list);
    if (b) res.json({ ok: true, removed: clearDone(b.id, { by: by(req), req }) });
  });
}

/** Tests only. */
export const _resetListRates = () => hits.clear();
