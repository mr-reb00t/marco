// Air quality and pollen in words and colours (AirData, server/core/airCore.js): the lines in the weather's details and
// the "Aire y polen" card (canvas/airWarnings.ts). A kind of pollen out of season is left out, and a place without
// pollen data says so: never a zero.
import type { AirData, WeatherResponse } from '../../shared/types';
import { aqiStep } from '../../../server/core/airCore.js';
import { ctx } from '../ctx';
import { esc } from '../dom';

export type AirIndex = 'eu' | 'us';
/** 'auto': the US index where the clock says the United States, the European one elsewhere. */
export function airIndex(pref: unknown): AirIndex {
  if (pref === 'eu' || pref === 'us') return pref;
  return /^(?:America\/(?:New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Boise|Indiana|Kentucky|North_Dakota|Juneau|Menominee|Nome|Sitka|Puerto_Rico)|Pacific\/(?:Honolulu|Guam)|US\/)/.test(ctx.tz) ? 'us' : 'eu';
}

/** The index now: its value, step (0 to 5) and word, or null without data. */
export function airNow(a: AirData | null | undefined, index: AirIndex): { v: number; step: number; word: string; main: string | null } | null {
  const v = a?.[index];
  if (typeof v !== 'number') return null;
  const step = aqiStep(index, v);
  const main = index === 'us' ? a!.mainUs : a!.mainEu;
  return { v: Math.round(v), step, word: ctx.t(`aqi_${index}${step}`), main };
}

const POLLUTANT: Record<string, string> = { pm25: 'PM2.5', pm10: 'PM10', o3: 'O₃', no2: 'NO₂', so2: 'SO₂' };
export const pollutant = (id: string | null) => (id ? POLLUTANT[id] ?? '' : '');

/** Today's pollen: the kinds with some today, strongest first. */
export const pollenToday = (a: AirData | null | undefined, today: string) => (a?.pollen ?? [])
  .map((p) => ({ kind: p.kind, level: p.days.find((d) => d.date === today)?.level ?? null }))
  .filter((p): p is { kind: typeof p.kind; level: number } => typeof p.level === 'number' && p.level > 0)
  .sort((x, y) => y.level - x.level);

/**
 * The lines of the weather's details: "Aire: buena" and the strongest pollen of today ("Gramíneas: alto"). A place
 * without pollen, or out of season, only has the first.
 */
export function airMeta(w: WeatherResponse | null | undefined, today: string): string[] {
  const now = airNow(w?.air, airIndex('auto'));
  const out: string[] = [];
  if (now) out.push(`<span class="m air"><i class="air-dot air-s${now.step}"></i><em>${esc(ctx.t('air'))}</em><b>${esc(now.word)}</b></span>`);
  const top = pollenToday(w?.air, today)[0];
  if (top) out.push(`<span class="m air"><i class="air-dot pol-s${top.level}"></i><em>${esc(ctx.t(`pollen_${top.kind}`))}</em><b>${esc(ctx.t(`pollen${top.level}`))}</b></span>`);
  return out;
}
