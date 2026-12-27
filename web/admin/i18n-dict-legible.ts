// Admin texts, keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca].
// ROWS_LEGIBLE feeds EN and PT (i18n-dict.ts); the other exports are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
];

export const ROWS_LEGIBLE: [string, string, string][] = ROWS.map((r) => [r[0], r[1], r[2]]);
const col = (i: number): Record<string, string> => Object.fromEntries(ROWS.map((r) => [r[0], r[i]]));
export const NL_LEGIBLE = col(3);
export const DA_LEGIBLE = col(4);
export const PL_LEGIBLE = col(5);
export const DE_LEGIBLE = col(6);
export const CA_LEGIBLE = col(7);
