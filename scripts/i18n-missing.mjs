#!/usr/bin/env node
// What the admin still says in English for a language: node scripts/i18n-missing.mjs fr
// Prints JSON: [{ es, en, de }], one for each Spanish key with no text in that language. A count text also has `one`, its
// singular form in the three languages; `text` instead of { en, de } is a key that only misses its singular form.
import { registerHooks } from 'node:module';

const lang = process.argv[2];
if (!registerHooks) {
  console.error('Needs Node 22.18 or later.');
  process.exit(1);
}
// the admin's imports have no extension (Vite resolves them)
registerHooks({ resolve: (s, ctx, next) => next(/^\.\.?\/[^.]*$/.test(s) && ctx.parentURL?.includes('/web/') ? `${s}.ts` : s, ctx) });
const load = (f) => import(new URL(`../web/admin/${f}.ts`, import.meta.url));
const { EN } = await load('i18n-dict');
const { SINGULAR } = await load('i18n-plural');
const { DE_FAMILY, DE_SINGULAR_FAMILY, ...family } = await load('i18n-dict-family');
const { DE, DE_SINGULAR } = await load('i18n-dict-de');

const L = lang?.toUpperCase();
const own = /^[a-z]{2}$/.test(lang ?? '') && !['es', 'en', 'pt'].includes(lang) ? await load(`i18n-dict-${lang}`).catch(() => null) : null;
if (!own) {
  console.error('Usage: node scripts/i18n-missing.mjs <lang> (fr, it, nl, da, pl, de or ca)');
  process.exit(1);
}
const pages = await load('i18n-dict-phone');
const rows = { ...own[L], ...family[`${L}_FAMILY`], ...(lang === 'de' ? DE_FAMILY : {}), ...pages[`${L}_PHONE`] };
const ones = { ...own[`${L}_SINGULAR`], ...family[`${L}_SINGULAR_FAMILY`], ...(lang === 'de' ? DE_SINGULAR_FAMILY : {}), ...pages[`${L}_SINGULAR_PHONE`] };

const out = [];
for (const [es, en] of Object.entries(EN)) {
  const single = SINGULAR[es] && !ones[es] ? { one: { es: SINGULAR[es][0], en: SINGULAR[es][1], de: DE_SINGULAR[es] ?? DE_SINGULAR_FAMILY[es] } } : null;
  if (!rows[es]) out.push({ es, en, de: DE[es] ?? DE_FAMILY[es], ...single });
  else if (single) out.push({ es, text: rows[es], ...single });
}
process.stdout.write(`${JSON.stringify(out, null, 1)}\n`);
