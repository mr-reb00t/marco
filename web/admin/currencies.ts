// The currencies offered for the pocket money (#82) and the one a household most likely uses.
import type { Lang } from '../shared/types';

export const CURRENCIES = ['EUR', 'GBP', 'USD', 'CHF', 'DKK', 'SEK', 'NOK', 'ISK', 'PLN', 'CZK', 'HUF', 'RON', 'UAH', 'TRY', 'BRL', 'MXN', 'ARS', 'CLP', 'COP', 'PEN', 'CAD', 'AUD', 'NZD', 'JPY', 'INR', 'ZAR', 'ILS'];

const BY_ZONE: Record<string, string> = {
  'Europe/London': 'GBP', 'Europe/Belfast': 'GBP', 'Europe/Jersey': 'GBP', 'Europe/Guernsey': 'GBP', 'Europe/Isle_of_Man': 'GBP',
  'Europe/Zurich': 'CHF', 'Europe/Vaduz': 'CHF', 'Europe/Copenhagen': 'DKK', 'Atlantic/Faroe': 'DKK', 'America/Nuuk': 'DKK', 'America/Godthab': 'DKK',
  'Europe/Stockholm': 'SEK', 'Europe/Oslo': 'NOK', 'Atlantic/Reykjavik': 'ISK', 'Europe/Warsaw': 'PLN', 'Europe/Prague': 'CZK', 'Europe/Budapest': 'HUF',
  'Europe/Bucharest': 'RON', 'Europe/Kyiv': 'UAH', 'Europe/Kiev': 'UAH', 'Europe/Istanbul': 'TRY',
  'America/New_York': 'USD', 'America/Detroit': 'USD', 'America/Chicago': 'USD', 'America/Denver': 'USD', 'America/Boise': 'USD', 'America/Phoenix': 'USD', 'America/Los_Angeles': 'USD', 'America/Anchorage': 'USD', 'Pacific/Honolulu': 'USD',
  'America/Puerto_Rico': 'USD', 'America/Guayaquil': 'USD', 'America/El_Salvador': 'USD', 'America/Panama': 'USD',
  'America/Toronto': 'CAD', 'America/Vancouver': 'CAD', 'America/Edmonton': 'CAD', 'America/Winnipeg': 'CAD', 'America/Regina': 'CAD', 'America/Halifax': 'CAD', 'America/Moncton': 'CAD', 'America/St_Johns': 'CAD',
  'America/Sao_Paulo': 'BRL', 'America/Bahia': 'BRL', 'America/Fortaleza': 'BRL', 'America/Recife': 'BRL', 'America/Manaus': 'BRL', 'America/Belem': 'BRL', 'America/Cuiaba': 'BRL', 'America/Campo_Grande': 'BRL', 'America/Maceio': 'BRL',
  'America/Mexico_City': 'MXN', 'America/Monterrey': 'MXN', 'America/Tijuana': 'MXN', 'America/Cancun': 'MXN', 'America/Merida': 'MXN', 'America/Chihuahua': 'MXN', 'America/Hermosillo': 'MXN', 'America/Lima': 'PEN', 'America/Bogota': 'COP', 'America/Santiago': 'CLP',
  'Pacific/Auckland': 'NZD', 'Asia/Tokyo': 'JPY', 'Asia/Kolkata': 'INR', 'Asia/Calcutta': 'INR', 'Africa/Johannesburg': 'ZAR', 'Asia/Jerusalem': 'ILS',
};
const BY_LANG: Partial<Record<Lang, string>> = { da: 'DKK', pl: 'PLN' };

/** From the time zone; one that says no country (UTC) leaves it to the language; the euro otherwise. */
export function householdCurrency(timezone: string, lang: Lang): string {
  if (BY_ZONE[timezone]) return BY_ZONE[timezone];
  if (timezone.startsWith('Australia/')) return 'AUD';
  if (timezone.startsWith('America/Argentina/') || timezone === 'America/Buenos_Aires') return 'ARS';
  return (!timezone.includes('/') || timezone.startsWith('Etc/') ? BY_LANG[lang] : undefined) ?? 'EUR';
}
