// The ingredients of the week's meals for a shopping list: which meals the coming days have, what a Mealie recipe needs
// (its recipeIngredient) and what a meal typed in Marco says by itself ("Lentejas con verduras"). Pure: server/lists.js
// asks Mealie and remembers what was added.
import { fold } from './lib/text.js';
import { MEALIE_ID_RE, MEALIE_SLOTS, DINNER_EXTRAS, entryText, entryDates } from './mealieCore.js';
import { cleanText, guessAisle, ITEM_UNITS, parseItem, validQty } from './listsCore.js';
import { LINK_WORDS } from './aisleWords.js';

export const MEAL_KEY_RE = /^\d{4}-\d{2}-\d{2}\|(?:breakfast|lunch|snack|dinner)$/;
/** Days ahead whose meals can be added, today included (what server/mealie.js reads). */
export const MEAL_DAYS = 14;
const MAX_INGREDIENTS = 60;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * The dishes of a Mealie meal plan per date and meal: { 'YYYY-MM-DD|dinner': [{ id: recipe id or '', text }] }. The
 * same meals as mealieOverlay(): sides, drinks and desserts belong to the dinner.
 */
export function mealieDishes(items) {
  const out = {};
  for (const e of Array.isArray(items) ? items : []) {
    const type = isObj(e) && typeof e.entryType === 'string' ? e.entryType.toLowerCase() : '';
    const slot = Object.hasOwn(MEALIE_SLOTS, type) ? MEALIE_SLOTS[type] : DINNER_EXTRAS.includes(type) ? 'dinner' : '';
    const text = slot ? entryText(e) : '';
    if (!text) continue;
    const id = isObj(e.recipe) && MEALIE_ID_RE.test(e.recipe.id || '') ? e.recipe.id.toLowerCase() : '';
    for (const date of entryDates(e)) (out[`${date}|${slot}`] ??= []).push({ id, text });
  }
  return out;
}

const UNIT_WORDS = { gram: 'g', grams: 'g', gramme: 'g', gramo: 'g', gramos: 'g', kilogram: 'kg', kilograms: 'kg', kilo: 'kg', liter: 'l', litre: 'l', litro: 'l', litros: 'l', milliliter: 'ml', millilitre: 'ml', mililitro: 'ml', mililitros: 'ml' };
const strip = (s) => cleanText(typeof s === 'string' ? s.slice(0, 2000).replace(/<[^<>]*>/g, ' ') : '');

/**
 * The ingredients of a Mealie recipe (GET /api/recipes/<id>) as shopping items: { text, qty?, unit? }. A weight or a
 * volume is kept, a count is rounded up, and a measure nobody buys by (a spoon, a cup, a pinch) is left out. A line
 * without a food is read as text ("500 g flour").
 */
export function recipeItems(recipe) {
  const out = [];
  const seen = new Set();
  for (const g of Array.isArray(recipe?.recipeIngredient) ? recipe.recipeIngredient : []) {
    if (!isObj(g) || out.length >= MAX_INGREDIENTS) continue;
    const food = isObj(g.food) ? strip(g.food.name) : '';
    let it;
    if (food) {
      it = { text: food };
      const q = Number(g.quantity);
      const names = isObj(g.unit) ? [g.unit.abbreviation, g.unit.name].map((x) => fold(strip(x)).replace(/\.$/, '')).filter(Boolean) : [];
      const unit = names.map((n) => (ITEM_UNITS.includes(n) ? n : Object.hasOwn(UNIT_WORDS, n) ? UNIT_WORDS[n] : '')).find(Boolean);
      if (validQty(q) && unit) Object.assign(it, { qty: Math.round(q * 1000) / 1000, unit });
      else if (validQty(q) && !names.length && Math.ceil(q) > 1) it.qty = Math.ceil(q);
    } else {
      const line = strip(g.note) || strip(g.display) || strip(g.originalText);
      if (!line) continue;
      it = parseItem(line);
    }
    // a recipe may list the same thing in two steps: once is enough to buy it
    const k = `${fold(it.text)}|${it.unit ?? ''}|${it.qty ?? ''}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(it);
  }
  return out;
}

const AND = new Set(['y', 'e', 'i', 'and', 'und', 'en', 'og', 'oraz', 'o', 'or', 'u', 'plus', ...LINK_WORDS.split(',').map((w) => w.trim())]);

/** What a meal typed by hand says it needs: its words that are something a shop sells ("Lentejas con verduras"). */
export function textItems(text, lang = 'en') {
  const out = [];
  for (const part of cleanText(text).split(/[,;·+&/()]+/)) {
    let run = [];
    const flush = () => {
      const t = run.join(' ');
      run = [];
      if (t && guessAisle(t, lang, { own: true }) !== 'other' && !out.some((x) => fold(x) === fold(t))) out.push(t);
    };
    for (const w of part.trim().split(/\s+/).filter(Boolean)) {
      if (AND.has(fold(w))) flush();
      else run.push(w.toLocaleLowerCase(lang));
    }
    flush();
  }
  return out.map((t) => ({ text: t.charAt(0).toLocaleUpperCase(lang) + t.slice(1) }));
}
