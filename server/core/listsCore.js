// The household's own lists (config.todo.boards and config.todo.items): the pure part. A list is a kind 'todo' (tasks) or
// 'shopping' (items with a quantity, grouped by the aisle of the shop). The list Marco always had is LOCAL_LIST and has
// no entry in boards; its items have no `board`. server/lists.js runs these functions on the saved config, and the phone
// and the admin run the same applyListOp on their own copy, so a change shows at once and again when it is sent later.
// No I/O and no clock of its own: the callers pass `now` and new ids.
import { fold } from './lib/text.js';
import { AISLES, AISLE_WORDS, COMPOUNDS, HEAD_LAST, LINK_WORDS, SHORT_ENDS, STARTERS } from './aisleWords.js';

export { AISLES };
export const LOCAL_LIST = 'local';
export const LIST_KINDS = Object.freeze(['todo', 'shopping']);
/** Own lists besides the one Marco always had count towards this, that one too. */
export const MAX_LISTS = 12;
export const BOARD_ID_RE = /^tb_[A-Za-z0-9_-]{1,60}$/;
export const LIST_NAME_MAX = 40;
export const ITEM_TEXT_MAX = 200;
export const MAX_ITEMS_PER_LIST = 200;
/** Items of every list together (config validation). */
export const MAX_ITEMS = 1000;
export const MAX_AISLE_FIXES = 500;
const MAX_HISTORY = 300;
const MAX_OPS_KEPT = 300;
const NEW_ITEM_ID = /^t_[A-Za-z0-9_-]{6,60}$/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// (Object.hasOwn is missing on iOS before 15.4, and the phone pages run this)
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]+/g;
/** One line of plain text, cut to `max` characters. */
export const cleanText = (v, max = ITEM_TEXT_MAX) => (typeof v === 'string' ? [...v.replace(CONTROL, ' ').replace(/\s+/g, ' ').trim()].slice(0, max).join('').trim() : '');

// ---------------------------------------------------------------- words

/** Accents, case and the letters fold() leaves (ø, æ) out: "Rødløg" is "rodlog". */
const foldWord = (s) => fold(String(s).replace(/(õ|ã)es\b/gi, 'ão').replace(/ów\b/gi, '')).replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/œ/g, 'oe');

/** The folded words of a text. */
const words = (s) => foldWord(s).split(/[^a-z0-9]+/).filter(Boolean);

/**
 * One folded word without the common plural ends of the languages, so "leches" and "leche", "Tomaten" and
 * "Tomate", "eggs" and "egg" are the same. Only for comparing: never shown.
 */
function stem(w) {
  let s = w;
  const cut = (end, min) => {
    if (s.length > min && s.endsWith(end)) s = s.slice(0, -1);
  };
  cut('s', 3);
  s = s.replace(/(.)\1+/g, '$1');
  cut('en', 5);
  cut('eln', 5);
  cut('er', 5);
  cut('e', 3);
  if (s.endsWith('ie') && s.length > 4) s = s.slice(0, -2);
  cut('i', 3);
  cut('y', 3);
  return s.endsWith('z') ? `${s.slice(0, -1)}c` : s;
}

const LINKS = new Set(LINK_WORDS.split(',').flatMap((w) => words(w).concat(w.trim())));

/** What two items must share to be the same thing: their words without plurals, accents and "de", "of", "mit". */
export function itemKey(text) {
  const all = words(text);
  const main = all.filter((w) => !LINKS.has(w));
  return (main.length ? main : all).map(stem).join(' ');
}

// ---------------------------------------------------------------- quantities

const UNITS = {
  kg: 'kg|kgs|kilo|kilos|kilogramo|kilogramos|kilogram|kilograms|kilogramm|quilo|quilos|quilograma|quilogramas|chilo|chili|chilogrammo|chilogrammi|kilogramme|kilogrammes',
  g: 'g|gr|grs|gram|grams|gramo|gramos|grama|gramas|gramm|gramów|gramy|gramme|grammes|grammo|grammi',
  l: 'l|lt|ltr|litro|litros|liter|liters|litre|litres|litr|litry|litrów|litra|litri',
  ml: 'ml|mililitro|mililitros|milliliter|millilitre|millilitres|millilitro|millilitri',
  cl: 'cl',
  dl: 'dl',
};
const UNIT_OF = new Map(Object.entries(UNITS).flatMap(([u, l]) => l.split('|').map((w) => [w, u])));
const UNIT_RE = [...UNIT_OF.keys()].sort((a, b) => b.length - a.length).join('|');
export const ITEM_UNITS = Object.freeze(Object.keys(UNITS));
/** Grams and millilitres of each unit; two quantities add up when both are weights, both volumes or both counts. */
const SIZE = { g: ['m', 1], kg: ['m', 1000], ml: ['v', 1], cl: ['v', 10], dl: ['v', 100], l: ['v', 1000] };
const dimension = (unit) => SIZE[unit]?.[0] ?? 'n';
const NUM = '(?:\\d{1,4}\\s+)?\\d{1,3}\\/\\d{1,3}|\\d{1,4}(?:[.,]\\d{1,3})?|\\d{0,3}\\s?[½¼¾]';
const FRACTION = { '½': 0.5, '¼': 0.25, '¾': 0.75 };
const round = (n) => Math.round(n * 1000) / 1000;

/** "1,5", "1/2", "2 ½" as a number, or null. */
function number(s) {
  const t = s.trim();
  const f = /[½¼¾]$/.exec(t)?.[0];
  if (f) return round((Number(t.slice(0, -1).trim()) || 0) + FRACTION[f]);
  const m = /^(?:(\d+)\s+)?(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[3]) ? round((Number(m[1]) || 0) + Number(m[2]) / Number(m[3])) : null;
  const n = Number(t.replace(',', '.'));
  return Number.isFinite(n) ? round(n) : null;
}

/** A quantity that can be kept: more than 0, at most 9999, three decimals. */
export const validQty = (n) => typeof n === 'number' && Number.isFinite(n) && n > 0 && n <= 9999;

const START_TIMES = new RegExp(`^(${NUM})\\s*[x×*]\\s*(\\D.*)$`, 'iu');
const START_UNIT = new RegExp(`^(${NUM})\\s*(${UNIT_RE})\\.?(?:\\s+(?:de|of|di|van|von|af|du|des)\\s+|\\s+d['’]\\s*|\\s+)(\\S.*)$`, 'iu');
const START_COUNT = /^(\d{1,3}|\d{0,2}\s?[½¼¾]|\d{1,2}\/\d{1,2})\s+(\p{L}.*)$/iu;
const END_TIMES = /^(.*\S)\s+[x×*]\s*(\d{1,3})$/iu;
const END_BARE_TIMES = /^(.*\S)\s*×\s*(\d{1,3})$/u;
const END_PAREN = new RegExp(`^(.*\\S)\\s*\\((?:[x×]\\s*)?(${NUM})\\s*(${UNIT_RE})?\\)$`, 'iu');
const END_UNIT = new RegExp(`^(.*\\S)\\s+(${NUM})\\s*(${UNIT_RE})$`, 'iu');
/** Italian shops sell by the hundred grams: "3 etti di prosciutto". */
const ETTI = /(^|[^\d.,])(\d{1,2}(?:[.,]\d)?)\s*ett[oi](?!\p{L})/iu;
/** Names that start with a number: "7 up", "3 en 1". */
const NOT_A_COUNT = /^(?:up\b|(?:en|in|em|i|w)\s*(?:1|uno|one|um|un)\b)/i;

/**
 * An item as it was typed, with its quantity taken out: "2 leches" and "leche x2" are { text, qty: 2 }, "500 g de
 * harina" is { text: 'harina', qty: 500, unit: 'g' }. One of something has no qty.
 * @returns {{ text: string, qty?: number, unit?: string }}
 */
export function parseItem(raw) {
  const text = cleanText(raw).replace(ETTI, (m, before, n) => `${before}${round(Number(n.replace(',', '.')) * 100)} g`);
  const out = (name, n, unit) => {
    const qty = number(n);
    const rest = cleanText(name.replace(/[\s,;:-]+$/, ''));
    if (!rest || !validQty(qty) || !/\p{L}/u.test(rest)) return null;
    const u = unit ? UNIT_OF.get(unit.toLowerCase()) : '';
    return u ? { text: rest, qty, unit: u } : qty === 1 ? { text: rest } : { text: rest, qty };
  };
  let m;
  let hit = null;
  if ((m = START_TIMES.exec(text))) hit = out(m[2], m[1]);
  if (!hit && (m = START_UNIT.exec(text))) hit = out(m[3], m[1], m[2]);
  if (!hit && (m = START_COUNT.exec(text)) && !NOT_A_COUNT.test(m[2])) hit = out(m[2], m[1]);
  if (!hit && (m = END_PAREN.exec(text))) hit = out(m[1], m[2], m[3]);
  if (!hit && (m = END_UNIT.exec(text))) hit = out(m[1], m[2], m[3]);
  if (!hit && (m = END_TIMES.exec(text) ?? END_BARE_TIMES.exec(text))) hit = out(m[1], m[2]);
  return hit ?? { text };
}

/** The sum of two quantities of the same item ({ qty?, unit? }), or null when they do not add up (2 and 500 g). */
export function addQty(a, b) {
  if (dimension(a.unit) !== dimension(b.unit)) return null;
  const [qa, qb] = [a.qty ?? 1, b.qty ?? 1];
  if (!a.unit) return { qty: Math.min(9999, round(qa + qb)) };
  if (a.unit === b.unit) return { qty: Math.min(9999, round(qa + qb)), unit: a.unit };
  const base = qa * SIZE[a.unit][1] + qb * SIZE[b.unit][1];
  const unit = SIZE[a.unit][1] > SIZE[b.unit][1] ? a.unit : b.unit;
  return { qty: Math.min(9999, round(base / SIZE[unit][1])), unit };
}

/** "×2", "1,5 kg" ('' for one of something). */
export function qtyLabel(item, lang = 'en') {
  if (!validQty(item?.qty)) return '';
  const n = String(item.qty);
  const num = lang === 'en' ? n : n.replace('.', ',');
  return item.unit ? `${num} ${item.unit}` : item.qty === 1 ? '' : `×${num}`;
}

/** What was typed or pasted, as items: one per line, and for a shopping list one per comma too ("1,5 l" stays whole). */
export function splitItems(raw, shopping = false) {
  const lines = String(raw ?? '').split(/[\r\n]+/);
  // (a comma between two digits is a decimal one. Without a lookbehind, which iOS 16.3 and older cannot even load)
  const parts = shopping ? lines.flatMap((l) => l.match(/(?:\d,(?=\d)|[^;,])+/g) ?? []) : lines;
  return parts.map((p) => cleanText(p)).filter(Boolean).slice(0, 50);
}

// ---------------------------------------------------------------- aisles

let tables = null;
/** Plurals that change the end of a word: Catalan "poma", "pomes", Polish "cytryna", "cytryny", French "gâteau", "gâteaux", Italian "mela", "mele". */
const PLURALS = { ca: [[/a$/, 'es']], pl: [[/a$/, 'y']], fr: [[/(eau|eu|ou)$/, '$1x'], [/al$/, 'aux']], it: [[/([cg])a$/, '$1he'], [/a$/, 'e'], [/o$/, 'i']] };
const pluralWord = (w, rules) => {
  const r = w.length > 3 && rules.find(([end]) => end.test(w));
  return r ? w.replace(r[0], r[1]) : w;
};

/** lang → { phrases: Map(stems joined → { aisle, n }), ends: [folded word, aisle][] longest first }, built on first use. */
function tableOf(lang) {
  tables ??= new Map();
  if (tables.has(lang)) return tables.get(lang);
  const phrases = new Map();
  const ends = [];
  for (const [aisle, list] of Object.entries(AISLE_WORDS[lang] ?? {})) {
    for (const entry of list.split(',')) {
      const w = words(entry);
      if (!w.length) continue;
      const a = PLURALS[lang];
      for (const forms of a ? [w, w.map((x) => pluralWord(x, a))] : [w]) {
        const k = forms.map(stem).join(' ');
        if (!phrases.has(k)) phrases.set(k, aisle);
      }
      if (w.length === 1 && (w[0].length >= 4 || SHORT_ENDS.includes(w[0]))) ends.push([w[0], aisle]);
    }
  }
  ends.sort((a, b) => b[0].length - a[0].length);
  const t = { phrases, ends };
  tables.set(lang, t);
  return t;
}

const FROZEN = new Set('congelado congelada congelados congeladas ultracongelado frozen diepvries bevroren tiefkuhl tiefgekuhlt tk frossen frosne mrozony mrozona mrozone mrozonka congelat congelada congelats congelades surgele surgelee surgeles surgelees congele surgelato surgelata surgelati surgelate congelati congelate'.split(' '));
const MAX_PHRASE = 5;

/** The longest phrase of `t` among `toks` ([{ w, s }]); of two as long, the last one when `last`, else the first. */
function longest(t, toks, last, min = 1) {
  for (let n = Math.min(MAX_PHRASE, toks.length); n >= min; n--) {
    const at = Array.from({ length: toks.length - n + 1 }, (_, i) => i);
    if (last) at.reverse();
    for (const i of at) {
      const hit = t.phrases.get(toks.slice(i, i + n).map((x) => x.s).join(' '));
      if (hit) return hit;
    }
  }
  return null;
}

function guessIn(lang, toks, own) {
  const t = tableOf(lang);
  const last = HEAD_LAST.includes(lang);
  // a phrase of the table wins over any single word ("pasta de dientes", "peanut butter")
  const phrase = longest(t, toks, last, 2);
  if (phrase) return phrase;
  // "zumo de naranja": what comes before the link says what it is; the rest only when that says nothing
  const link = toks.findIndex((x, i) => i > 0 && LINKS.has(x.w));
  const parts = link > 0 ? [toks.slice(0, link), toks.slice(link + 1)] : [toks];
  for (const part of parts) {
    const hit = longest(t, part, last);
    if (hit) return hit;
    if (own && COMPOUNDS.includes(lang)) {
      for (const x of [...part].reverse()) {
        const end = t.ends.find(([w]) => x.w.length > w.length + 1 && x.w.endsWith(w));
        if (end) return end[1];
      }
    }
  }
  return null;
}

/**
 * The aisle an item's words say, in the household's language first and then in the others; 'other' when none does.
 * `own`: only its own words and the brands.
 */
export function guessAisle(text, lang = 'en', { own: only = false } = {}) {
  const toks = words(text).map((w) => ({ w, s: stem(w) }));
  if (!toks.length) return 'other';
  if (toks.some((x) => FROZEN.has(x.w))) return 'frozen';
  const own = has(AISLE_WORDS, lang) ? lang : 'en';
  for (const l of [own, 'any', ...(only ? [] : Object.keys(AISLE_WORDS).filter((x) => x !== own && x !== 'any'))]) {
    const hit = guessIn(l, toks, l === own);
    if (hit) return hit;
  }
  return 'other';
}

const guessed = new Map();
/** The aisle of an item: the owner's correction for it (`fixes`: config.todo.aisles, by itemKey), else the guess. */
export function aisleOf(text, fixes, lang = 'en') {
  const fix = fixes?.[itemKey(text)];
  if (AISLES.includes(fix)) return fix;
  const k = `${lang}|${text}`;
  let hit = guessed.get(k);
  if (!hit) {
    hit = guessAisle(text, lang);
    if (guessed.size > 2000) guessed.clear();
    guessed.set(k, hit);
  }
  return hit;
}

/** The open items of a shopping list by aisle, in the order of the shop: [{ aisle, items }]. Ticked ones are not here. */
export function byAisle(items) {
  const groups = new Map(AISLES.map((a) => [a, []]));
  for (const it of items) if (!it.done) (groups.get(it.aisle) ?? groups.get('other')).push(it);
  return [...groups].filter(([, l]) => l.length).map(([aisle, l]) => ({ aisle, items: l }));
}

// ---------------------------------------------------------------- the config

export const boardOf = (item) => (typeof item?.board === 'string' && item.board ? item.board : LOCAL_LIST);

/**
 * config.todo.boards from `raw`: well formed lists only, at most MAX_LISTS with the original one. `err(path, message)`
 * hears what is wrong. `newId` makes an id for a list without one.
 */
export function sanitizeBoards(raw, err, newId) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    err('todo.boards', 'expected array');
    return [];
  }
  if (raw.length > MAX_LISTS - 1) err('todo.boards', `too many (max ${MAX_LISTS - 1})`);
  const ids = new Set();
  return raw.slice(0, MAX_LISTS - 1).map((b, i) => {
    const p = `todo.boards[${i}]`;
    if (!isObj(b)) {
      err(p, 'expected object');
      return null;
    }
    let id = typeof b.id === 'string' && BOARD_ID_RE.test(b.id) && !ids.has(b.id) ? b.id : '';
    if (!id) do id = newId(); while (ids.has(id));
    ids.add(id);
    const name = cleanText(b.name, LIST_NAME_MAX);
    if (!name) err(`${p}.name`, 'required');
    if (!LIST_KINDS.includes(b.kind)) err(`${p}.kind`, `must be one of ${LIST_KINDS.join(', ')}`);
    return { id, name, kind: LIST_KINDS.includes(b.kind) ? b.kind : 'todo', emoji: cleanText(b.emoji, 12) };
  }).filter(Boolean);
}

/** The optional fields of one config.todo.items entry: its list, and the quantity of a shopping item. */
export function sanitizeItemExtras(it, boardIds) {
  const out = {};
  if (boardIds.has(it.board)) out.board = it.board;
  if (validQty(it.qty) && (it.qty !== 1 || ITEM_UNITS.includes(it.unit))) {
    out.qty = round(it.qty);
    if (ITEM_UNITS.includes(it.unit)) out.unit = it.unit;
  }
  return out;
}

/** config.todo.aisles: the aisle the owner chose for an item, by itemKey. */
export function sanitizeAisles(raw) {
  const out = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(-MAX_AISLE_FIXES)) if (k.length <= ITEM_TEXT_MAX && /^[a-z0-9]+(?: [a-z0-9]+)*$/.test(k) && AISLES.includes(v)) out[k] = v;
  return out;
}

/** config.todo.familyLists: the lists the family page shows. */
export function sanitizeFamilyLists(raw, boardIds) {
  return Array.isArray(raw) ? [...new Set(raw.filter((id) => id === LOCAL_LIST || boardIds.has(id)))] : [];
}

/** Every own list of a config: [{ id, name, kind, emoji }], the original one first (its name is ''). */
export const listsOf = (todo) => [{ id: LOCAL_LIST, name: '', kind: 'todo', emoji: '' }, ...(Array.isArray(todo?.boards) ? todo.boards : [])];

export const kindOf = (todo, id) => listsOf(todo).find((b) => b.id === id)?.kind ?? null;

// ---------------------------------------------------------------- changes

/**
 * Apply one change to `s` = { items, boards, aisles, history?, done? } (changed in place):
 *   { op: 'add', id?, list, text, qty?, unit? }   the same shopping item twice raises its quantity instead
 *   { op: 'done', item, done }
 *   { op: 'edit', item, text?, qty?, unit?, aisle? }   qty null takes the quantity away
 *   { op: 'move', item, before }   before another item of its list, or null for the end
 *   { op: 'remove', item }
 *   { op: 'clear', list, ids? }   the ticked items (only those of `ids` when given, and only if still ticked)
 * `id` of an add is made by who sends it (t_…): sent twice it is added once, and later changes may name it even when it
 * was put on an item that was already there (`s.alias`).
 * @returns {{ ok: true, item?: string, list?: string, text?: string, merged?: boolean, n?: number, same?: boolean } | { error: string }}
 */
export function applyListOp(s, op, { newId, now = 0, lists = null } = {}) {
  if (!isObj(op)) return { error: 'bad_op' };
  const open = (id) => !lists || lists.has(id);
  s.alias ??= {};
  /** The item an id names now: its own, or the one an add was put on. */
  const real = (id) => (typeof id === 'string' && Object.hasOwn(s.alias, id) ? s.alias[id] : id);
  if (op.op === 'add') {
    const kind = kindOf(s, op.list);
    if (!kind || !open(op.list)) return { error: 'unknown_list' };
    const given = typeof op.id === 'string' && NEW_ITEM_ID.test(op.id) ? op.id : '';
    if (given && (has(s.alias, given) || s.items.some((i) => i.id === given))) return { ok: true, item: real(given), list: op.list, same: true };
    const text = cleanText(op.text);
    if (!text) return { error: 'text_required' };
    let it = { text };
    if (kind === 'shopping') {
      it = parseItem(text);
      if (validQty(op.qty)) {
        it.qty = round(op.qty);
        delete it.unit;
        if (ITEM_UNITS.includes(op.unit)) it.unit = op.unit;
        else if (it.qty === 1) delete it.qty;
      }
      const key = itemKey(it.text);
      const same = s.items.find((x) => boardOf(x) === op.list && itemKey(x.text) === key && dimension(x.unit) === dimension(it.unit) && !x.done)
        ?? s.items.find((x) => boardOf(x) === op.list && itemKey(x.text) === key && x.done);
      if (s.history) remember(s.history, op.list, it.text, now);
      if (same) {
        // a ticked one is needed again: back on the list with what was asked for now
        const q = same.done ? it : addQty(same, it);
        same.done = false;
        delete same.qty;
        delete same.unit;
        if (q.qty) same.qty = q.qty;
        if (q.unit) same.unit = q.unit;
        if (given) keepAlias(s, given, same.id);
        return { ok: true, item: same.id, list: op.list, text: same.text, merged: true };
      }
    }
    if (s.items.filter((x) => boardOf(x) === op.list).length >= MAX_ITEMS_PER_LIST || s.items.length >= MAX_ITEMS) return { error: 'todo_full' };
    let id = given;
    if (!id) do id = newId(); while (s.items.some((i) => i.id === id));
    s.items.push({ id, text: it.text, done: false, ...(op.list === LOCAL_LIST ? {} : { board: op.list }), ...(it.qty ? { qty: it.qty } : {}), ...(it.unit ? { unit: it.unit } : {}) });
    if (given) keepAlias(s, given, given);
    return { ok: true, item: id, list: op.list, text: it.text };
  }
  if (op.op === 'clear') {
    if (!kindOf(s, op.list) || !open(op.list)) return { error: 'unknown_list' };
    const ids = Array.isArray(op.ids) ? new Set(op.ids.map(real)) : null;
    const before = s.items.length;
    s.items = s.items.filter((x) => !(x.done && boardOf(x) === op.list && (!ids || ids.has(x.id))));
    return { ok: true, list: op.list, n: before - s.items.length };
  }
  const id = real(op.item);
  const it = s.items.find((x) => x.id === id);
  if (!it || !open(boardOf(it))) return { error: 'not_found' };
  const list = boardOf(it);
  const shopping = kindOf(s, list) === 'shopping';
  const res = { ok: true, item: it.id, list, text: it.text };
  if (op.op === 'done') {
    const done = op.done === true;
    if (it.done === done) return { ...res, same: true };
    it.done = done;
    return res;
  }
  if (op.op === 'remove') {
    s.items.splice(s.items.indexOf(it), 1);
    return res;
  }
  if (op.op === 'move') {
    if (op.before === it.id) return { ...res, same: true };
    const to = real(op.before);
    s.items.splice(s.items.indexOf(it), 1);
    const at = to ? s.items.findIndex((x) => x.id === to && boardOf(x) === list) : -1;
    if (at < 0) s.items.push(it);
    else s.items.splice(at, 0, it);
    return res;
  }
  if (op.op === 'edit') {
    let next = null;
    if (op.text !== undefined) {
      const text = cleanText(op.text);
      if (!text) return { error: 'text_required' };
      next = shopping ? parseItem(text) : { text };
      it.text = next.text;
    }
    if (shopping) {
      const set = (qty, unit) => {
        delete it.qty;
        delete it.unit;
        const u = ITEM_UNITS.includes(unit) ? unit : '';
        if (validQty(qty) && (qty !== 1 || u)) it.qty = round(qty);
        if (it.qty && u) it.unit = u;
      };
      if (next?.qty) set(next.qty, next.unit);
      else if (op.qty !== undefined) set(op.qty, op.unit);
      if (AISLES.includes(op.aisle)) {
        const k = itemKey(it.text);
        s.aisles ??= {};
        delete s.aisles[k];
        s.aisles[k] = op.aisle;
        const keys = Object.keys(s.aisles);
        if (keys.length > MAX_AISLE_FIXES) delete s.aisles[keys[0]];
      }
    }
    return { ...res, text: it.text };
  }
  return { error: 'bad_op' };
}

function keepAlias(s, from, to) {
  s.alias[from] = to;
  const keys = Object.keys(s.alias);
  for (let i = 0; i < keys.length - MAX_OPS_KEPT; i++) delete s.alias[keys[i]];
}

// ---------------------------------------------------------------- what was bought before

/** Count one more time `text` was put on the list `id`. history: { [list]: { [itemKey]: { t, n, at } } }. */
export function remember(history, id, text, now) {
  const h = (history[id] ??= {});
  const k = itemKey(text);
  if (!k) return;
  h[k] = { t: text, n: Math.min(9999, (h[k]?.n ?? 0) + 1), at: now };
  const keys = Object.keys(h);
  if (keys.length > MAX_HISTORY) delete h[keys.reduce((a, b) => (h[a].at <= h[b].at ? a : b))];
}

const DAY_MS = 86_400_000;
/** The things to offer for a shopping list with one tap: often and lately bought ones not on it now, best first. */
export function suggestItems(history, id, items, { lang = 'en', now = 0, max = 40 } = {}) {
  const on = new Set(items.filter((x) => boardOf(x) === id && !x.done).map((x) => itemKey(x.text)));
  const h = Object.entries(history?.[id] ?? {}).filter(([k]) => !on.has(k))
    .map(([, e]) => [e.t, e.n / (1 + Math.max(0, now - e.at) / (30 * DAY_MS))]).sort((a, b) => b[1] - a[1]).map(([t]) => t);
  if (Object.keys(history?.[id] ?? {}).length < 8) {
    const have = new Set([...on, ...h.map(itemKey)]);
    for (const t of (STARTERS[lang] ?? STARTERS.en).split(', ')) if (!have.has(itemKey(t))) h.push(t);
  }
  return h.slice(0, max);
}

/**
 * config.todo.aisles for somebody who sees only `lists` ([{ items, suggest? }]). The corrections are of the whole house
 * and each one names an item: only those of what these lists have or offer.
 */
export function aislesOf(aisles, lists) {
  const known = new Set(lists.flatMap((l) => [...l.items.map((i) => i.text), ...(l.suggest ?? [])]).map(itemKey));
  return Object.fromEntries(Object.entries(aisles ?? {}).filter(([k]) => known.has(k)));
}

/** A list as the phone, the admin and a screen draw it: the aisle of every shopping item worked out. */
export function listView(todo, id, { lang = 'en' } = {}) {
  const shopping = kindOf(todo, id) === 'shopping';
  return todo.items.filter((x) => boardOf(x) === id).map((x) => ({
    id: x.id, text: x.text, done: x.done === true,
    ...(x.qty ? { qty: x.qty } : {}), ...(x.unit ? { unit: x.unit } : {}),
    ...(shopping ? { aisle: aisleOf(x.text, todo.aisles, lang) } : {}),
  }));
}
