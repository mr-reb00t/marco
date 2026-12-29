import type { Lang } from '../shared/types';
import { ROWS_ACCESS_ALL } from '../admin/i18n-dict-access';
import { ROWS_AI_PHONE } from '../admin/i18n-dict-ai';
import { ROWS_CALEDIT_PHONE } from '../admin/i18n-dict-caledit';
import { ROWS_GOALS_ALL } from '../admin/i18n-dict-goals';
import { ROWS_MONEY_PHONE } from '../admin/i18n-dict-money';
import { FR_PHONE, IT_PHONE } from '../admin/i18n-dict-phone';

/**
 * The phone dashboard's texts: only the rows of its own tables (keeps the page small). Same rules as the admin's t():
 * the Spanish string is the key and `{name}` placeholders come from `vars`. A missing key falls back to English (a
 * Catalan one to Spanish, the closer language).
 */
// Column of each language in ROWS_ACCESS_ALL (French and Italian have their own table). Every language of Lang must have one (tsc says so when a new one is
// added); shared/i18n.ts is not imported for its LANGS, so the page does not load the screens' dictionary.
const COLUMN: { [K in Exclude<Lang, 'es' | 'fr' | 'it'>]: number } & Record<string, number> = { en: 1, pt: 2, nl: 3, da: 4, pl: 5, de: 6, ca: 7 };
const OWN: Record<'fr' | 'it', Record<string, string>> = { fr: FR_PHONE, it: IT_PHONE };
const LANGS = ['es', ...Object.keys(COLUMN), ...Object.keys(OWN)] as Lang[];
const DICTS: Partial<Record<Lang, Record<string, string>>> = { ...OWN };
for (const l of LANGS) {
  if (l === 'es' || l in OWN) continue;
  const d: Record<string, string> = {};
  // a kid's stars (#53) come from the goals table, the event form's calendars (B1) from the calendar editing one,
  // events from a document from the assistants' one, their pocket money (#82) from the money one
  for (const row of [...ROWS_ACCESS_ALL, ...ROWS_GOALS_ALL, ...ROWS_CALEDIT_PHONE, ...ROWS_AI_PHONE, ...ROWS_MONEY_PHONE]) if (row[COLUMN[l]]) d[row[0]] ??= row[COLUMN[l]];
  DICTS[l] = d;
}

const isLang = (v: unknown): v is Lang => LANGS.includes(v as Lang);

let current: Lang = 'en';
const LS_LANG = 'marco.member.lang';

/**
 * The household language: from the address (?lang=, which the private link and the code screen carry), else the one
 * the page used last time, else the browser's, else English.
 */
export function initialLang(): Lang {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (isLang(q)) return q;
  } catch {
    /* ignore */
  }
  try {
    const v = localStorage.getItem(LS_LANG);
    if (isLang(v)) return v;
  } catch {
    /* ignore */
  }
  try {
    for (const l of navigator.languages ?? [navigator.language]) {
      const base = String(l).slice(0, 2).toLowerCase();
      if (isLang(base)) return base;
    }
  } catch {
    /* ignore */
  }
  return 'en';
}

export function setLang(l: Lang) {
  if (!isLang(l)) return;
  current = l;
  document.documentElement.lang = l;
  try {
    localStorage.setItem(LS_LANG, l);
  } catch {
    /* ignore */
  }
}

export const getLang = () => current;

export function t(key: string, vars?: Record<string, string | number>): string {
  let s = current === 'es' ? key : DICTS[current]?.[key] ?? (current === 'ca' ? undefined : DICTS.en?.[key]) ?? key;
  if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
  return s;
}

const LOCALE: Record<string, string> = { es: 'es-ES', en: 'en-GB', pt: 'pt-PT', nl: 'nl-NL', da: 'da-DK', pl: 'pl-PL', de: 'de-DE', ca: 'ca-ES', fr: 'fr-FR', it: 'it-IT' };
export const locale = () => LOCALE[current] ?? 'en-GB';
