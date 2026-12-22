// Viento (weather.wind): the wind now (strength, gusts, where it comes from) and hour by hour for the next one to three
// days, as the wind apps show it: a column per hour with an arrow to where it blows, the strength and the gusts on
// colours from calm blue to purple. The hours that fit the box: every hour, or every 2, 3, 6 or 12 (on the clock's
// hours, each column with the strongest wind and gust until the next one), in up to three rows in a tall box; `alert`
// (km/h) outlines the gusts that reach it and names the first such hour on top. Data: WeatherResponse.wind of the
// screen's place or the card's own (server/core/weather.js).
import type { WeatherResponse } from '../../../shared/types';
import { dateKeyInTz, diffDays, formatTime, weekdayName, zonedParts } from '../../../shared/i18n';
import { WIND_ALERTS, WIND_HOUR_CHOICES } from '../../../../server/core/canvasCore.js';
import { placeLabel } from '../../../../server/core/weatherPlaces.js';
import { ctx } from '../../ctx';
import { windArrow } from '../../icons';
import { placeWeather } from '../../weatherPlaces';
import type { AdapterBox, AdapterEnv, CanvasAdapter } from './types';

type Props = Record<string, any>;
type Unit = 'kmh' | 'ms' | 'kn' | 'mph' | 'bft';

const has = (n: number | null | undefined): n is number => typeof n === 'number' && Number.isFinite(n);

/** Beaufort force of a speed in km/h (the upper bounds of forces 0 to 11). */
const BFT = [1, 6, 12, 20, 29, 39, 50, 62, 75, 89, 103, 118];
export const beaufort = (kmh: number): number => {
  const i = BFT.findIndex((b) => kmh < b);
  return i < 0 ? 12 : i;
};

/** A speed in km/h in the card's unit, as text (m/s with one decimal under 20). */
export function windValue(kmh: number, unit: Unit): string {
  if (unit === 'bft') return String(beaufort(kmh));
  const v = unit === 'ms' ? kmh / 3.6 : unit === 'kn' ? kmh / 1.852 : unit === 'mph' ? kmh / 1.609344 : kmh;
  return unit === 'ms' && v < 19.95 ? v.toFixed(1) : String(Math.round(v));
}

const unitLabel = (unit: Unit): string =>
  unit === 'ms' ? 'm/s' : unit === 'kn' ? 'kn' : unit === 'mph' ? 'mph' : unit === 'bft' ? 'Bft' : ctx.lang === 'da' ? 'km/t' : 'km/h';

/** Colour step of a speed in km/h: 0 calm … 6 storm (styles-canvas.css .wn-lv0 … .wn-lv6). */
const LEVELS = [8, 16, 25, 35, 45, 60];
export const windLevel = (kmh: number): number => {
  const i = LEVELS.findIndex((b) => kmh < b);
  return i < 0 ? LEVELS.length : i;
};

/** The name of the compass point a wind comes from, from the server's eight names. */
const dirName = (deg: number | null, dirs: string[]): string =>
  has(deg) && dirs.length === 8 ? dirs[Math.round((((deg % 360) + 360) % 360) / 45) % 8] : '';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function arrow(cls: string, deg: number | null): HTMLElement {
  const e = el('span', cls);
  if (!has(deg)) return e;
  const icon = windArrow(0);
  e.innerHTML = icon;
  (e.firstElementChild as SVGElement).style.transform = `rotate(${Math.round(deg + 180) % 360}deg)`;
  return e;
}
/** A strength or gust chip: its value in the unit on the colour of its strength, outlined from `alert` km/h. */
function paintChip(e: HTMLElement, cls: string, kmh: number | null, unit: Unit, alert: number): void {
  e.className = has(kmh) ? `${cls} wn-chip wn-lv${windLevel(kmh)}${alert > 0 && kmh >= alert ? ' is-over' : ''}` : `${cls} wn-chip is-none`;
  e.textContent = has(kmh) ? windValue(kmh, unit) : '–';
}
/** The highest of a list that has values, or null. */
const peak = (list: (number | null)[]): number | null => list.reduce<number | null>((a, v) => (has(v) && (a === null || v > a) ? v : a), null);

/** One hour of the strip: its time and local day, its wind. */
interface Hour { at: Date; day: string; hour: number; kmh: number | null; gust: number | null; dir: number | null }

/** The hours of `w.wind` from the current one, at most `n`. */
function hoursOf(w: WeatherResponse, n: number, nowMs: number, tz: string): Hour[] {
  const wd = w.wind;
  if (!wd) return [];
  const t0 = Date.parse(wd.from);
  if (!Number.isFinite(t0)) return [];
  const out: Hour[] = [];
  for (let i = 0; i < wd.kmh.length && out.length < n; i++) {
    const t = t0 + i * 3600_000;
    if (t + 3600_000 <= nowMs) continue;
    const at = new Date(t);
    const z = zonedParts(at, tz);
    out.push({ at, day: dateKeyInTz(at, tz), hour: z.hour, kmh: wd.kmh[i] ?? null, gust: wd.gust[i] ?? null, dir: wd.dir[i] ?? null });
  }
  return out;
}

/**
 * Sizes at a type size of 1em (the card's root): a column, the strip, the line on top, and the top on two lines (the
 * alert under the wind now, when both do not fit one line).
 */
const COL_EM = 3.4;
const STRIP_EM = 8.6;
const TOP_EM = 3.2;
const TOP2_EM = 5.1;
/** The type size, in rem, from the box: from 1 to 3.2. */
const FONT_MIN = 1, FONT_MAX = 3.2;
/**
 * Columns the strip keeps before its type gets smaller (a large card shows more hours, not larger ones); a small box
 * keeps the type at READ_EM rem or what FEW_COLS columns allow, whichever is smaller, and shows fewer hours.
 */
const MIN_COLS = 9;
const FEW_COLS = 4;
const READ_EM = 2.1;
const STEPS = [1, 2, 3, 6, 12];
/**
 * A tall box: the hours in up to three rows, ROW_GAP_EM apart, when their type is at least ROWS_MIN rem and
 * ROWS_KEEP of what one row would have (more hours, not much smaller ones).
 */
const MAX_ROWS = 3;
const ROWS_MIN = 1.8;
const ROWS_KEEP = 0.75;
const ROW_GAP_EM = 0.6;

function windAdapter(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let sig = '';
  let last: AdapterBox | null = null;
  let hours: Hour[] = [];
  let unit: Unit = 'kmh';
  let alert = 0;
  const props = () => env.item().props as Props;
  const weather = () => placeWeather(props().place);
  const unitOf = (): Unit => {
    const u = props().unit;
    if (u === 'kmh' || u === 'ms' || u === 'kn' || u === 'mph' || u === 'bft') return u;
    return env.cfg().weather.units === 'imperial' ? 'mph' : 'kmh';
  };

  const render = (force = false) => {
    const w = weather();
    const hourKey = Math.floor(env.now().now.getTime() / 3600_000);
    const s = `${w?.placeKey ?? ''}|${w?.updatedAt ?? ''}|${env.item().v}|${hourKey}|${ctx.lang}`;
    if (s === sig && !force) return;
    sig = s;
    root.textContent = '';
    if (!w?.wind) return;
    draw(w);
    if (last) api.layout!(last);
  };

  const draw = (w: WeatherResponse) => {
    const p = props();
    unit = unitOf();
    alert = WIND_ALERTS.includes(Number(p.alert)) ? Number(p.alert) : 0;
    const n = WIND_HOUR_CHOICES.includes(Number(p.hours)) ? Number(p.hours) : 48;
    const tz = ctx.tz;
    hours = hoursOf(w, n, env.now().now.getTime(), tz);
    const dirs = w.wind?.dirs ?? [];
    const dt = env.cfg().datetime;

    // on top: the wind now, and the first hour whose gusts reach the alert
    const top = el('div', 'wn-top');
    const c = w.current;
    if (p.now !== false && c && has(c.windKmh)) {
      const now = el('div', 'wn-now');
      now.append(arrow('wn-ar', c.windDir), el('b', 'wn-v', windValue(c.windKmh, unit)), el('em', 'wn-u', unitLabel(unit)));
      const from = c.windDirLabel || dirName(c.windDir, dirs);
      if (from) now.append(el('span', 'wn-d', from));
      if (has(c.gustKmh)) {
        const g = el('span', 'wn-g', ctx.t('gusts'));
        g.append(el('b', '', windValue(c.gustKmh, unit)));
        now.append(g);
      }
      top.append(now);
    }
    const over = alert > 0 ? hours.find((h) => (h.gust ?? h.kmh ?? -1) >= alert) : undefined;
    if (over) {
      const v = over.gust ?? over.kmh ?? 0;
      const when = `${dayName(over.day)} ${formatTime(over.at, tz, dt.format24, !dt.format24)}`;
      const from = dirName(over.dir, dirs);
      const a = el('div', 'wn-alert');
      a.append(el('span', 'wn-alert-t', [ctx.t('gustsUpTo', { v: windValue(v, unit), u: unitLabel(unit) }), when, from].filter(Boolean).join(' · ')));
      top.append(a);
      root.classList.add('has-alert');
    } else root.classList.remove('has-alert');
    const name = p.place && typeof p.place === 'object' ? placeLabel(p.place) : '';
    if (name) top.append(el('span', 'wn-loc', name));
    if (top.childElementCount) root.append(top);

    // the strip: a legend for each of its rows, then a column per hour (layout() places the ones that fit)
    const strip = el('div', 'wn-strip');
    for (let r = 0; r < MAX_ROWS; r++) {
      const leg = el('div', 'wn-leg');
      leg.append(el('span', 'wn-dl'), el('span', 'wn-hl'), el('span', 'wn-ar'), el('span', 'wn-lu', unitLabel(unit)), el('span', 'wn-lg', ctx.t('gusts')));
      strip.append(leg);
    }
    hours.forEach((h, i) => {
      const col = el('div', 'wn-c');
      col.dataset.i = String(i);
      col.append(el('span', 'wn-dl'), el('span', 'wn-hl', i === 0 ? ctx.t('now') : timeLabel(h.hour, dt.format24)), arrow('wn-ar', h.dir), el('span', 'wn-sp'), el('span', 'wn-gs'));
      strip.append(col);
    });
    root.append(strip);
  };

  const timeLabel = (hour: number, f24: boolean): string => (f24 ? String(hour) : `${hour % 12 === 0 ? 12 : hour % 12}${hour < 12 ? 'a' : 'p'}`);
  const dayName = (key: string): string => {
    const d = diffDays(env.now().dayKey, key);
    return d === 0 ? ctx.t('today') : d === 1 ? ctx.t('tomorrow') : weekdayName(ctx.lang, key, 'short');
  };

  /** The hours shown every `step` hours: the first one, then those on the clock's multiples of `step`. */
  const shown = (step: number): number[] => hours.map((h, i) => (i === 0 || h.hour % step === 0 ? i : -1)).filter((i) => i >= 0);

  const api: CanvasAdapter = {
    mount(rt, e) {
      root = rt;
      env = e;
      root.classList.add('cv-wx', 'cv-wx-wind');
      render(true);
    },
    update: () => render(true),
    layout(box) {
      last = box;
      const strip = root.querySelector<HTMLElement>('.wn-strip');
      if (!strip || !hours.length) return;
      const top = root.querySelector<HTMLElement>('.wn-top');
      const cols = [...strip.querySelectorAll<HTMLElement>('.wn-c')];
      const legs = [...strip.querySelectorAll<HTMLElement>('.wn-leg')];
      const min = FONT_MIN * box.rem;
      const max = FONT_MAX * box.rem;
      root.style.fontSize = `${max}px`;
      const legEm = legs[0].offsetWidth / max + 0.4;
      // the line on top at its natural width, in em: past the box's width the alert goes under the wind now
      let lineEm = 0;
      if (top) {
        top.hidden = false;
        top.classList.remove('is-two');
        top.style.width = 'max-content';
        lineEm = top.offsetWidth / max;
        top.style.width = '';
      }
      // the hours that fit `rows` rows at a type size of `size` px: every hour, or every `step`
      const perRow = (size: number) => Math.max(1, Math.floor((box.w / size - legEm) / COL_EM));
      const stepFor = (size: number, rows: number) => STEPS.find((s) => shown(s).length <= rows * perRow(size)) ?? 12;
      // the type size for 1 to 3 rows (the line on top left out when even one row is too low with it), from the
      // height, never more than lets MIN_COLS hours fit a row, times the card's "Tamaño del texto" (as much larger as
      // the height allows); then the layout that shows the hours closest together (every 3 hours or closer counts the
      // same: the larger type wins)
      const scale = Number(env.item().style?.scale) || 1;
      const wide = Math.max(box.w / (legEm + MIN_COLS * COL_EM), Math.min(box.w / (legEm + FEW_COLS * COL_EM), READ_EM * box.rem));
      const sizeFor = (rows: number, topEm: number) => {
        const high = box.h / (topEm + rows * STRIP_EM + (rows - 1) * ROW_GAP_EM);
        return Math.min(high, Math.min(high, wide, max) * scale);
      };
      const floor = min * Math.min(1, scale);
      let topEm = 0;
      if (top) {
        const two = top.childElementCount > 1 && sizeFor(1, TOP_EM) * lineEm > box.w;
        topEm = two ? TOP2_EM : TOP_EM;
        if (sizeFor(1, topEm) < floor) topEm = 0;
        top.hidden = !topEm;
        top.classList.toggle('is-two', two);
      }
      const one = Math.max(floor, sizeFor(1, topEm));
      let best = { rows: 1, px: one };
      for (let rows = 2; rows <= MAX_ROWS; rows++) {
        const px = sizeFor(rows, topEm);
        if (px < ROWS_MIN * box.rem || px < one * ROWS_KEEP) break;
        const a = Math.max(3, stepFor(best.px, best.rows));
        const b = Math.max(3, stepFor(px, rows));
        if (b < a || (b === a && px > best.px)) best = { rows, px };
      }
      const apply = (size: number, rows: number) => {
        root.style.fontSize = `${size.toFixed(2)}px`;
        const per = perRow(size);
        const step = stepFor(size, rows);
        const list = shown(step).slice(0, rows * per);
        const used = Math.ceil(list.length / per);
        const n = Math.ceil(list.length / used);
        strip.style.gridTemplateColumns = `max-content repeat(${n}, minmax(0, 1fr))`;
        legs.forEach((leg, r) => {
          leg.hidden = r >= used;
          leg.style.gridArea = `${r + 1} / 1`;
        });
        const on = new Set(list);
        for (const col of cols) col.hidden = !on.has(Number(col.dataset.i));
        // each day's name over its first column (and at the start of a row), as wide as its columns in that row (cut
        // short with … past them)
        list.forEach((i, k) => {
          const col = cols[i];
          col.style.gridArea = `${Math.floor(k / n) + 1} / ${(k % n) + 2}`;
          // a column every few hours: the strongest wind and gust until the next one, so no peak falls between them
          const win = hours.slice(i, list[k + 1] ?? i + step);
          paintChip(col.querySelector<HTMLElement>('.wn-sp')!, 'wn-sp', peak(win.map((h) => h.kmh)), unit, 0);
          paintChip(col.querySelector<HTMLElement>('.wn-gs')!, 'wn-gs', peak(win.map((h) => h.gust)), unit, alert);
          const dl = col.querySelector<HTMLElement>('.wn-dl')!;
          const newDay = k > 0 && hours[list[k - 1]].day !== hours[i].day;
          const first = newDay || k % n === 0;
          col.classList.toggle('is-day', newDay && k % n !== 0);
          dl.textContent = first ? dayName(hours[i].day) : '';
          let span = 1;
          while (first && k + span < list.length && (k + span) % n !== 0 && hours[list[k + span]].day === hours[i].day) span++;
          dl.style.width = first ? `calc(${span * 100}% + ${((span - 1) * 0.25) / 0.7}em)` : '';
        });
      };
      let px = best.px;
      apply(px, best.rows);
      // still too big (long words in the legend or on top): smaller, a step at a time
      for (let k = 0; k < 6 && (root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1) && px > min * 0.7; k++) {
        px *= 0.9;
        apply(px, best.rows);
      }
    },
    tick(t) {
      if (t.minuteChanged) render();
    },
    data(topic) {
      if (topic === 'weather') render(true);
    },
    empty: () => !weather()?.wind,
    destroy() {
      root.textContent = '';
    },
  };
  return api;
}

export const WIND_ADAPTERS: Record<string, () => CanvasAdapter> = {
  'weather.wind': () => windAdapter(),
};
