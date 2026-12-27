// Icon-rule keyword matching, shared by the server (server/rules.js) and the admin preview
// (web/admin/util.ts imports this file directly, typed by keywords.d.ts). Pure, dependency-free.

/** Lowercase + strip diacritics, ł as l, ß as ss, l·l as ll, ’ as ' (same as server/core/lib/text.js fold). */
export const foldText = (s) =>
  String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase().replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/l[·‧]l/g, 'll').replace(/[‘’]/g, "'");

export const SHORT_KEYWORD = 4;
/** Longer ones that hide in other words: "train" is in "training", "Fußballtraining" and the French "entraînement",
 * "treno" in the Spanish "entreno", "loyer" in "employer", "danza" in "mudanza", "bière" in "probieren", "chien" in
 * "misschien"… Folded, as they are compared. */
const WHOLE_WORDS = new Set(['train', 'treno', 'loyer', 'danza', 'biere', 'interro', 'chien', 'facture']);
/** Keyword as typed → its test on folded text: the same few hundred words are looked for in every event. */
const tests = new Map();

/**
 * Accent/case-insensitive keyword match on already folded text. Keywords longer than 4 characters match as a
 * substring ("dentist" in "Dentista"); short ones (≤ 4: "car", "vet", "call", "gym", "itv", "cine") must be a
 * whole word (and the WHOLE_WORDS), otherwise "car" would hit "Carmen", "Oscar" or "Carlos" and "call" would hit "Calle".
 */
export function keywordMatches(foldedText, keyword) {
  let test = tests.get(keyword);
  if (!test) {
    if (tests.size > 5000) tests.clear();
    tests.set(keyword, test = testOf(keyword));
  }
  return test(foldedText);
}

/** A folded word that has to be a word of its own in the text. */
const isWhole = (k) => [...k].length <= SHORT_KEYWORD || WHOLE_WORDS.has(k);

function testOf(keyword) {
  const k = foldText(keyword).trim();
  if (!k) return () => false;
  if (!isWhole(k)) return (text) => text.includes(k);
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}\\p{N}])`, 'u');
  return (text) => re.test(text);
}

// ---- every word of every rule at once
//
// A home has thousands of words (every language's) and looks at thousands of events: one word after another is most of
// what drawing a calendar costs. Here the words are a tree by their letters, so a text is read once from each of its
// letters on, whatever the number of words. The answers are the ones of keywordMatches.

/** A letter or a number at `i` (`before`: the one that ends there), which makes what is next to it part of a longer word. */
const LETTER = /[\p{L}\p{N}]/u;
function letterAt(text, i, before) {
  if (before ? i === 0 : i >= text.length) return false;
  const c = text.charCodeAt(before ? i - 1 : i);
  if (c < 128) return (c > 96 && c < 123) || (c > 47 && c < 58) || (c > 64 && c < 91);
  const pair = before && c >= 0xdc00 && c < 0xe000 && i > 1 && text.charCodeAt(i - 2) >= 0xd800 && text.charCodeAt(i - 2) < 0xdc00;
  return LETTER.test(String.fromCodePoint(text.codePointAt(before ? i - (pair ? 2 : 1) : i)));
}
/** `i` is in the middle of a character of two halves (an emoji). */
const inPair = (text, i) => i > 0 && i < text.length && (text.charCodeAt(i) & 0xfc00) === 0xdc00 && (text.charCodeAt(i - 1) & 0xfc00) === 0xd800;
const wordEnds = (text, i) => !letterAt(text, i, false) && !inPair(text, i);
const wordStarts = (text, i) => !letterAt(text, i, true) && !inPair(text, i);

/** A tree of folded words, each with the number of its rule. Its branches are made the first time a text goes there. */
class WordTree {
  /** `words`: Map(folded word → number of the first rule that has it) */
  constructor(words) {
    this.words = [...words.keys()].sort();
    this.rules = this.words.map((w) => words.get(w));
    this.root = this.words.length ? this.node(0, this.words.length, 0) : null;
  }

  /** The words from `lo` to `hi` (not included), which begin with the same `depth` letters at least. */
  node(lo, hi, depth) {
    const [a, b] = [this.words[lo], this.words[hi - 1]];
    let common = depth;
    while (common < a.length && a.charCodeAt(common) === b.charCodeAt(common)) common++;
    let first = Infinity;
    for (let i = lo; i < hi; i++) if (this.rules[i] < first) first = this.rules[i];
    return { lo, hi, common, first, next: null };
  }

  branches(n) {
    const next = new Map();
    // (sorted: the one that ends here is the first)
    let lo = this.words[n.lo].length === n.common ? n.lo + 1 : n.lo;
    while (lo < n.hi) {
      const c = this.words[lo].charCodeAt(n.common);
      let hi = lo + 1;
      while (hi < n.hi && this.words[hi].charCodeAt(n.common) === c) hi++;
      next.set(c, this.node(lo, hi, n.common + 1));
      lo = hi;
    }
    return next;
  }

  /** The first rule before `best` with a word that begins at `at` in `text`, or `best`. */
  look(text, at, best, whole) {
    let depth = 0;
    for (let n = this.root; n && n.first < best; n = n.next.get(text.charCodeAt(at + depth++))) {
      const word = this.words[n.lo];
      for (; depth < n.common; depth++) if (text.charCodeAt(at + depth) !== word.charCodeAt(depth)) return best;
      if (word.length === depth && this.rules[n.lo] < best && (!whole || wordEnds(text, at + depth))) best = this.rules[n.lo];
      n.next ??= this.branches(n);
    }
    return best;
  }
}

/** The words of some rules, ready to look for: { inside, whole, size }. */
function compile(rules) {
  const inside = new Map();
  const whole = new Map();
  rules.forEach((r, i) => {
    for (const keyword of r.match || []) {
      const k = foldText(keyword).trim();
      const list = isWhole(k) ? whole : inside;
      if (k && !list.has(k)) list.set(k, i);
    }
  });
  return { inside: new WordTree(inside), whole: new WordTree(whole), size: inside.size + whole.size };
}

/** Rules → { lists, trees }: the same object is asked for every event. */
const compiled = new WeakMap();
/** The words themselves → trees: another reading of the same settings, or another home with the same words. */
const recent = new Map();
const RECENT_WORDS = 60_000;

function treesOf(rules) {
  const had = compiled.get(rules);
  if (had && had.lists.length === rules.length && rules.every((r, i) => r.match === had.lists[i] && (r.match?.length ?? 0) === had.counts[i])) return had.trees;
  const key = JSON.stringify(rules.map((r) => r.match ?? 0));
  let trees = recent.get(key);
  if (trees) recent.delete(key);
  else trees = compile(rules);
  recent.set(key, trees);
  let words = 0;
  for (const t of recent.values()) words += t.size;
  for (const [k, t] of recent) {
    if (words <= RECENT_WORDS || k === key) break;
    recent.delete(k);
    words -= t.size;
  }
  compiled.set(rules, { lists: rules.map((r) => r.match), counts: rules.map((r) => r.match?.length ?? 0), trees });
  return trees;
}

/** The number of the first rule with a word in `foldedText` (as keywordMatches says), or -1. */
export function firstRule(rules, foldedText) {
  if (!rules?.length) return -1;
  const { inside, whole } = treesOf(rules);
  let best = Infinity;
  for (let i = 0; i < foldedText.length && best > 0; i++) {
    best = inside.look(foldedText, i, best, false);
    if (whole.root && whole.root.first < best && wordStarts(foldedText, i)) best = whole.look(foldedText, i, best, true);
  }
  return best === Infinity ? -1 : best;
}

/** First (rule, keyword) whose keyword matches `text` (raw, folded here), in rule order; or null. */
export function findKeyword(rules, text) {
  const hay = foldText(text);
  if (!hay.trim()) return null;
  for (let i = 0; i < (rules || []).length; i++) {
    for (const kw of rules[i].match || []) if (keywordMatches(hay, kw)) return { rule: rules[i], keyword: kw, index: i };
  }
  return null;
}
