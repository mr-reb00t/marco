// Touch on the weather (#51): with screen.touch on, a forecast day that has hours (WeatherDaily.hours, every 3
// hours) opens a sheet with that day: its symbol and words, high and low, rain and wind, and its hours in a row.
// The weather blocks (widgets/weather.ts, the Custom forecast card) mark their days with wdayAttr() and register
// what they drew with weatherZone(); one pointerup listener per block opens the sheet (calTouch.ts showPanel).
import type { DisplayConfig, WeatherDaily, WeatherResponse } from '../shared/types';
import { diffDays, formatTime, relativeDayLabel, zonedParts } from '../shared/i18n';
import { wmoDescription } from '../../server/core/lib/i18n.js';
import { calTouchOn, calTouchWakes, showPanel } from './calTouch';
import { dayLine } from './calTouchCore';
import { ctx } from './ctx';
import { esc } from './dom';
import { ICON, weatherIcon } from './icons';
import { isTap } from './taps';

interface Zone {
  w: WeatherResponse;
  cfg: () => DisplayConfig;
  today: string;
}
const zones = new WeakMap<HTMLElement, Zone>();

const r = (n: number | null | undefined) => (n === null || n === undefined || Number.isNaN(n) ? '–' : String(Math.round(n)));
const has = (n: number | null | undefined): n is number => n !== null && n !== undefined && !Number.isNaN(n);

/** ` data-wday="…"` on a forecast day that has hours, while touch is on (nothing otherwise). */
export function wdayAttr(d: WeatherDaily, on: boolean): string {
  return on && d.hours?.length && /^\d{4}-\d{2}-\d{2}$/.test(d.date) ? ` data-wday="${d.date}"` : '';
}

/**
 * A weather block whose days open their hours while `on` (touch on for its screen): the class `wx-tap` and one
 * listener; with `on` false both go. Returns `on`, for the block to mark its days with.
 */
export function weatherZone(root: HTMLElement, on: boolean, z: Zone | null): boolean {
  if (on && z) {
    zones.set(root, z);
    if (!root.classList.contains('wx-tap')) {
      root.classList.add('wx-tap');
      root.addEventListener('pointerup', onUp);
    }
    return true;
  }
  if (root.classList.contains('wx-tap')) {
    zones.delete(root);
    root.classList.remove('wx-tap');
    root.removeEventListener('pointerup', onUp);
  }
  return false;
}

function onUp(e: PointerEvent): void {
  const root = e.currentTarget as HTMLElement;
  const z = zones.get(root);
  if (!z || !calTouchOn() || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
  const hit = (e.target as Element | null)?.closest<HTMLElement>('[data-wday]');
  if (!hit || !root.contains(hit) || hit.closest('.fit-hide, .cv-fit-hide')) return;
  const day = z.w.daily?.find((d) => d.date === hit.dataset.wday);
  if (!day?.hours?.length) return;
  // the first tap on a dimmed screen only wakes it
  if (calTouchWakes()) return;
  showPanel({ cls: 'cs-wx-card', html: () => weatherDayHtml(day, z.w, z.cfg(), z.today) });
}

/** The sheet of one forecast day. */
export function weatherDayHtml(d: WeatherDaily, w: WeatherResponse, cfg: DisplayConfig, today: string): string {
  const { lang, tz, t } = ctx;
  const wc = cfg.weather;
  const f24 = cfg.datetime.format24;
  const dd = diffDays(today, d.date);
  const rel = dd === 0 || dd === 1 ? relativeDayLabel(lang, d.date, today, false) : '';
  const line = dayLine(d.date, { lang, tz, today, format24: f24, showAmPm: cfg.datetime.showAmPm, dateFormat: cfg.datetime.dateFormat, customDate: cfg.datetime.dateCustom ?? '' });
  const title = rel && rel !== line ? `${esc(rel)}<span class="cs-wx-date">${esc(line)}</span>` : esc(line);
  const speedUnit = wc.units === 'imperial' ? 'mph' : lang === 'da' ? 'km/t' : 'km/h';
  const wind = has(d.windKmh) ? (wc.units === 'imperial' ? d.windKmh / 1.609 : d.windKmh) : null;
  const meta = [
    has(d.precipChance) ? `<span>${ICON.umbrella}<b>${r(d.precipChance)}%</b></span>` : '',
    has(wind) ? `<span>${ICON.wind}<b>${r(wind)}</b> ${esc(speedUnit)}</span>` : '',
  ].filter(Boolean).join('');
  const hours = (d.hours ?? []).map((h) => {
    const p = zonedParts(new Date(h.time), tz);
    const lbl = f24 ? `${String(p.hour).padStart(2, '0')}:00` : formatTime(new Date(h.time), tz, false, true);
    const pc = has(h.precipChance) && h.precipChance >= 20 ? `<span class="p">${r(h.precipChance)}%</span>` : '<span class="p"></span>';
    return `<div class="h"><span class="hl">${esc(lbl)}</span>${weatherIcon(h.code, h.isDay)}<b>${r(h.temp)}°</b>${pc}</div>`;
  }).join('');
  const place = (w.locationName || wc.locationName || '').split(',')[0].trim();
  return `<div class="cs-wx"><h2 class="cs-title">${title}</h2>`
    + `<div class="cs-wx-sum"><span class="cs-wx-icon">${weatherIcon(d.code, true)}</span><div class="cs-wx-txt">`
    + `<div class="cs-wx-cond">${esc(wmoDescription(d.code, lang) || '')}</div>`
    + `<div class="cs-wx-hl"><span>${esc(t('hiShort'))} <b>${r(d.max)}°</b></span><span>${esc(t('loShort'))} <b>${r(d.min)}°</b></span></div>`
    + (meta ? `<div class="cs-wx-meta">${meta}</div>` : '')
    + `</div></div><div class="cs-wx-hours" style="--n:${d.hours?.length ?? 1}">${hours}</div>`
    + (place ? `<div class="cs-wx-src">${esc(place)}</div>` : '')
    + '</div>';
}
