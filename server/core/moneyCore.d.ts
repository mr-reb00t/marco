// Types for moneyCore.js (pocket money, #82).
export const MAX_AMOUNT: number;
export const MAX_RATE_STARS: number;
export const MAX_MONEY_NOTE: number;
export const MAX_EXCHANGE: number;
export function worthOf(rate: { stars: number; amount: number } | null | undefined, stars: number): number | null;
