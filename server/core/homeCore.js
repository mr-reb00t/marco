// The admin's Home page (#58): which cards it shows, in what order and how wide. Pure, shared by the validation
// (server/core/validate.js) and the admin (web/admin/sections/Home.tsx), so Marco Cloud gets it with the shared core.
//
// Stored as config.admin.home = { cards: [{ id, width, hidden?, sections? }] }, the same on every phone and computer,
// and only when it differs from the default (which is the Home page as it was before it could be changed). Every
// known card is in the list once: unknown ids are dropped and a known card that is missing goes last, hidden, so a
// stored layout never changes by itself when a new card comes along.

import { sanitizeMenu } from './menuCore.js';

/** Every card, in the default order. `width`: half (one of two columns) or full (the whole row). */
export const HOME_CARDS = Object.freeze([
  Object.freeze({ id: 'quick', width: 'full', hidden: false }),
  Object.freeze({ id: 'screens', width: 'half', hidden: false }),
  Object.freeze({ id: 'weather', width: 'half', hidden: false }),
  Object.freeze({ id: 'events', width: 'half', hidden: false }),
  Object.freeze({ id: 'health', width: 'half', hidden: false }),
  Object.freeze({ id: 'activity', width: 'half', hidden: false }),
  Object.freeze({ id: 'alerts', width: 'half', hidden: false }),
  // added from Customize
  Object.freeze({ id: 'shortcuts', width: 'full', hidden: true }),
  Object.freeze({ id: 'redeem', width: 'half', hidden: true }),
  Object.freeze({ id: 'stars', width: 'half', hidden: true }),
  Object.freeze({ id: 'todo', width: 'half', hidden: true }),
  Object.freeze({ id: 'requests', width: 'half', hidden: true }),
]);
export const HOME_CARD_IDS = HOME_CARDS.map((c) => c.id);
export const HOME_WIDTHS = ['half', 'full'];
/** The Shortcuts card: at most this many admin pages (nav ids such as 'family' or 'todo'). */
export const MAX_HOME_SHORTCUTS = 12;
const SECTION_RE = /^[a-z][a-zA-Z0-9-]{0,39}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** The default layout, as full card objects. */
export function defaultHomeCards() {
  return HOME_CARDS.map((c) => ({ id: c.id, width: c.width, hidden: c.hidden }));
}

/**
 * Every card of a stored (or edited) layout, complete: known ids once each, in order, missing ones last and hidden.
 * `raw` may be undefined (the default). Never throws.
 */
export function homeCards(raw) {
  const list = isObj(raw) && Array.isArray(raw.cards) ? raw.cards : null;
  if (!list) return defaultHomeCards();
  const out = [];
  const seen = new Set();
  for (const c of list.slice(0, 50)) {
    if (!isObj(c) || !HOME_CARD_IDS.includes(c.id) || seen.has(c.id)) continue;
    seen.add(c.id);
    const d = HOME_CARDS.find((x) => x.id === c.id);
    const card = { id: c.id, width: HOME_WIDTHS.includes(c.width) ? c.width : d.width, hidden: c.hidden === true };
    if (c.id === 'shortcuts' && Array.isArray(c.sections)) {
      const s = [...new Set(c.sections.filter((x) => typeof x === 'string' && SECTION_RE.test(x)))].slice(0, MAX_HOME_SHORTCUTS);
      if (s.length) card.sections = s;
    }
    out.push(card);
  }
  for (const d of HOME_CARDS) if (!seen.has(d.id)) out.push({ id: d.id, width: d.width, hidden: true });
  return out;
}

/** Whether a complete card list is the default one. */
export function isDefaultHome(cards) {
  return JSON.stringify(cards) === JSON.stringify(defaultHomeCards());
}

/**
 * config.admin.home as stored: { cards } or undefined (the default). `err(path, message)` hears values of the wrong
 * type; unknown card ids and bad section names are dropped without an error.
 */
export function sanitizeHome(raw, err = () => {}, path = 'admin.home') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) {
    err(path, 'expected object');
    return undefined;
  }
  if (raw.cards !== undefined && !Array.isArray(raw.cards)) {
    err(`${path}.cards`, 'expected array');
    return undefined;
  }
  if (Array.isArray(raw.cards)) {
    raw.cards.forEach((c, i) => {
      if (!isObj(c)) err(`${path}.cards[${i}]`, 'expected object');
      else if (c.width !== undefined && !HOME_WIDTHS.includes(c.width)) err(`${path}.cards[${i}].width`, `one of: ${HOME_WIDTHS.join(', ')}`);
    });
  }
  const cards = homeCards(raw);
  return isDefaultHome(cards) ? undefined : { cards };
}

/** "First steps" on Home (web/admin/firstSteps.ts), in the order they are listed. */
export const FIRST_STEPS = Object.freeze(['calendar', 'screen', 'layout', 'family']);

/**
 * config.admin.firstSteps as stored. Its presence means the list was started (the setup wizard writes it, server/setup.js),
 * so an empty object is kept. `done`: steps settled elsewhere (the layout picked in the wizard); `skip`: dismissed ones.
 */
export function sanitizeFirstSteps(raw, err = () => {}, path = 'admin.firstSteps') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) {
    err(path, 'expected object');
    return undefined;
  }
  const out = {};
  for (const k of ['done', 'skip']) {
    if (raw[k] === undefined) continue;
    if (!Array.isArray(raw[k])) {
      err(`${path}.${k}`, 'expected array');
      continue;
    }
    const list = FIRST_STEPS.filter((id) => raw[k].includes(id));
    if (list.length) out[k] = list;
  }
  return out;
}

/** config.admin.noTouchAsk as stored: the screens the owner does not want asked about any more ("turn touch on?"). */
function sanitizeNoAsk(raw, err) {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    err('admin.noTouchAsk', 'expected array');
    return undefined;
  }
  const ids = [...new Set(raw.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x)))].slice(0, 50);
  return ids.length ? ids : undefined;
}

/** A version somebody can have installed: "1.0.0", "1.1.0-beta.2". */
const VERSION_RE = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[0-9A-Za-z.-]{1,40})?$/;
export const isVersion = (v) => typeof v === 'string' && VERSION_RE.test(v);

/** `admin` (config.admin, maybe undefined) of a new install of `version`: there is nothing new to tell about it. */
export const newsSeenAt = (admin, version) => (isVersion(version) ? { ...admin, newsSeen: version } : admin);

/**
 * config.admin.newsSeen is about this install, as its display access is: a file that is imported or a version that comes
 * back says nothing of what the household has read here. `next` with the one of `cur`.
 */
export function keepNewsSeen(next, cur) {
  const seen = cur?.admin?.newsSeen;
  if (next?.admin?.newsSeen === seen) return next;
  const { newsSeen: _file, ...admin } = next.admin ?? {};
  if (seen !== undefined) admin.newsSeen = seen;
  const { admin: _old, ...rest } = next;
  return Object.keys(admin).length ? { ...rest, admin } : rest;
}

/** The screens whose display says it takes fingers (or somebody touched it) while their touch is off, and may be asked about. */
export function touchFound(cfg, displays) {
  const ids = new Set();
  for (const d of displays) {
    if (!d.touch || !(d.touch.used || d.touch.points > 0)) continue;
    const car = cfg.carousels?.items.find((c) => c.id === d.screenId);
    for (const id of car ? car.steps.map((x) => x.screenId) : [d.screenId]) ids.add(id);
  }
  const no = cfg.admin?.noTouchAsk ?? [];
  return cfg.screens.filter((s) => ids.has(s.id) && !s.screen.touch && !no.includes(s.id)).map((s) => ({ id: s.id, name: s.name }));
}

/** config.admin as stored: only the parts that differ from the default (undefined when none does). */
export function sanitizeAdminPrefs(raw, err = () => {}) {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) {
    err('admin', 'expected object');
    return undefined;
  }
  const home = sanitizeHome(raw.home, err);
  const firstSteps = sanitizeFirstSteps(raw.firstSteps, err);
  const noTouchAsk = sanitizeNoAsk(raw.noTouchAsk, err);
  const menu = sanitizeMenu(raw.menu, err);
  // the version whose "What's new" the household has seen (web/admin/news)
  const seen = raw.newsSeen ?? undefined;
  if (seen !== undefined && !isVersion(seen)) err('admin.newsSeen', 'expected a version such as 1.0.0');
  const out = { ...(home ? { home } : {}), ...(firstSteps ? { firstSteps } : {}), ...(noTouchAsk ? { noTouchAsk } : {}), ...(menu ? { menu } : {}), ...(isVersion(seen) ? { newsSeen: seen } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/**
 * Cards in rows for the page: a full card alone, and each run of half cards split in two columns (the first, third,
 * fifth... on the left), so a short card never leaves a hole beside a tall one. `shown(id)` says whether a card can
 * show at all (its feature on); hidden cards are left out.
 */
export function homeRows(cards, shown = () => true) {
  const rows = [];
  let run = null;
  for (const c of cards) {
    if (c.hidden || !shown(c.id)) continue;
    if (c.width === 'full') {
      run = null;
      rows.push({ kind: 'full', card: c });
    } else {
      if (!run) {
        run = { kind: 'pair', left: [], right: [], all: [] };
        rows.push(run);
      }
      (run.all.length % 2 ? run.right : run.left).push(c);
      run.all.push(c);
    }
  }
  return rows;
}
