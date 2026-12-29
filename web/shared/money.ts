// Pocket money (#82) on the pages: amounts are whole hundredths of the currency (server/core/moneyCore.js), shown and
// typed the way the reader's language writes them.
import { MAX_AMOUNT, MAX_EXCHANGE, worthOf } from '../../server/core/moneyCore.js';

/** "2,50 €". `signed`: a plus in front of what was added. */
export const moneyText = (amount: number, currency: string, locale: string, signed = false): string =>
  new Intl.NumberFormat(locale, { style: 'currency', currency, signDisplay: signed ? 'exceptZero' : 'auto' }).format(amount / 100);

/** Decimals an amount can have: none for a currency without them (yen). */
export const moneyDecimals = (currency: string): number => Math.min(2, new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2);

/** An amount above zero that can be saved. */
export const amountOk = (amount: number, currency: string): boolean =>
  Number.isInteger(amount) && amount >= 1 && amount <= MAX_AMOUNT && (moneyDecimals(currency) > 0 || amount % 100 === 0);

/** What was typed ("2,5", "2.50", "3") in hundredths, or NaN. A comma and a point both start the decimals. */
export function parseAmount(text: string): number {
  const m = /^(\d*)(?:[.,](\d{0,2}))?$/.exec(text.replace(/\s/g, ''));
  return m && (m[1] || m[2]) ? Number(m[1] || 0) * 100 + Number((m[2] ?? '').padEnd(2, '0')) : NaN;
}

/** An amount as it is typed: "2,50", "3". */
export const amountText = (amount: number, locale: string): string =>
  Number.isFinite(amount) ? new Intl.NumberFormat(locale, { useGrouping: false, minimumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100) : '';

/** What `points` stars can be turned into, one step of the rate at a time. */
export function moneySteps(rate: { stars: number; amount: number }, points: number): { stars: number; amount: number }[] {
  const out: { stars: number; amount: number }[] = [];
  for (let stars = rate.stars; stars <= Math.min(points, MAX_EXCHANGE); stars += rate.stars) {
    const amount = worthOf(rate, stars);
    if (amount === null) break;
    out.push({ stars, amount });
  }
  return out;
}
