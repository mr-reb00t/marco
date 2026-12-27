// Admin texts, keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca].
// ROWS_CALEDIT feeds EN and PT (i18n-dict.ts); the other exports are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
];

export const ROWS_CALEDIT: [string, string, string][] = ROWS.map((r) => [r[0], r[1], r[2]]);
const col = (i: number): Record<string, string> => Object.fromEntries(ROWS.map((r) => [r[0], r[i]]));
export const NL_CALEDIT = col(3);
export const DA_CALEDIT = col(4);
export const PL_CALEDIT = col(5);
export const DE_CALEDIT = col(6);
export const CA_CALEDIT = col(7);
