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

function testOf(keyword) {
  const k = foldText(keyword).trim();
  if (!k) return () => false;
  if ([...k].length > SHORT_KEYWORD && !WHOLE_WORDS.has(k)) return (text) => text.includes(k);
  const re = new RegExp(`(?:^|[^\\p{L}\\p{N}])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:$|[^\\p{L}\\p{N}])`, 'u');
  return (text) => re.test(text);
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
