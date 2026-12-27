// Admin texts, keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca].
// ROWS_AI feeds EN and PT (i18n-dict.ts); the other exports are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
];

export const ROWS_AI: [string, string, string][] = ROWS.map((r) => [r[0], r[1], r[2]]);
const col = (i: number): Record<string, string> => Object.fromEntries(ROWS.map((r) => [r[0], r[i]]));
export const NL_AI = col(3);
export const DA_AI = col(4);
export const PL_AI = col(5);
export const DE_AI = col(6);
export const CA_AI = col(7);
