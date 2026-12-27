// The on-screen keyboard's keys (keyboard.ts draws it): the letters of each language, where each language puts them, its
// accents, digits always at hand and a page of signs. No DOM, so the tests load it in Node.
import type { Lang } from '../shared/types';

/** Rows of letters under the row of digits. The last row also holds Shift and Backspace. */
const ROWS: Record<Lang, [string, string, string]> = {
  es: ['qwertyuiop', 'asdfghjklñ', 'zxcvbnm'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  pt: ['qwertyuiop', 'asdfghjklç', 'zxcvbnm'],
  nl: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  da: ['qwertyuiopå', 'asdfghjklæø', 'zxcvbnm'],
  pl: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  de: ['qwertzuiopü', 'asdfghjklöä', 'yxcvbnm'],
  ca: ['qwertyuiop', 'asdfghjklç', 'zxcvbnm'],
  fr: ['azertyuiop', 'qsdfghjklm', 'wxcvbn'],
  it: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
};

/** The accents page: what each language writes that is not on its letter rows, the common ones first. */
const ACCENTS: Record<Lang, [string, string, string]> = {
  es: ['áéíóúü', 'ñçàèòï', '¿¡ªº'],
  en: ['éèêëçñ', 'áàâäöü', 'íóúßæø'],
  pt: ['áâãàéê', 'íóôõúü', 'çñªº'],
  nl: ['éèëïöü', 'áàäóíú', 'êçñß'],
  da: ['æøåéäö', 'áèüóíú', 'êçñß'],
  pl: ['ąćęłńó', 'śźżéöü', 'áäçñß'],
  de: ['äöüßéè', 'áàâêçñ', 'íóúæø'],
  ca: ['àèéíòóú', 'ïüçñ·á', '¿¡ªº'],
  fr: ['éèêàçù', 'âîôûëï', 'œæüÿ«»'],
  it: ['àèéìòù', 'áíóúîç', 'êëïöüñ'],
};

const SIGNS: [string, string, string] = ['-/:;()&@"', '.,?!\'+*#%', '€$=_°~<>|'];

/** What a long press on a letter offers. */
const VARIANTS: Record<string, string> = {
  a: 'áàâäãåąæ', c: 'çć', e: 'éèêëę', i: 'íìîï', l: 'ł', n: 'ñń', o: 'óòôöõøœ', s: 'ßś', u: 'úùûü', y: 'ýÿ', z: 'żź', '-': '–', '.': '…', '?': '¿', '!': '¡',
};
/** The language's own accents come first in a long press. */
export function variantsOf(ch: string, lang: Lang): string[] {
  const low = ch.toLowerCase();
  const own = ACCENTS[lang].join('');
  const list = [...(VARIANTS[low] ?? '')].filter((v) => v !== low).sort((a, b) => Number(own.includes(b)) - Number(own.includes(a)));
  return ch === low ? list : list.map((v) => v.toUpperCase()).filter((v) => v.length === 1);
}

export type KeyPage = 'letters' | 'accents' | 'signs';
/** The rows of characters of a page, the digits first. */
export function keyRows(lang: Lang, page: KeyPage, upper: boolean): string[][] {
  const rows = page === 'letters' ? ROWS[lang] : page === 'accents' ? ACCENTS[lang] : SIGNS;
  return ['1234567890', ...rows].map((r) => [...r].map((c) => (upper && c.toUpperCase().length === 1 ? c.toUpperCase() : c)));
}

/** The next letter starts with a capital: at the beginning, and after a full stop. */
export const startsSentence = (before: string): boolean => /^\s*$/.test(before) || /[.!?]\s+$/.test(before);
