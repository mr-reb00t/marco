// Personalizado: "Avisos del tiempo" (weather.alerts, the official warnings of the household's area) and "Aire y polen"
// (weather.air, the air quality index and the pollen in season). Both come with the weather (GET /api/weather).
import type { AirData, WeatherResponse, WeatherWarnings } from '../../../shared/types';
import { dateKeyInTz, weekdayName } from '../../../shared/i18n';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { isPreview } from '../../identity';
import { now } from '../../time';
import { state } from '../../store';
import { placeAir } from '../../weatherPlaces';
import { airIndex, airNow, pollenToday, pollutant } from '../air';
import { liveWarnings, warningCredit, warningPill, warningRows, warningSig, warningTaps } from '../warnings';
import { bigType, isMini, shrinkToBox } from './clock';
import type { AdapterBox, AdapterEnv, CanvasAdapter } from './types';

type Props = Record<string, any>;
const fits = (root: HTMLElement) => root.scrollHeight <= root.clientHeight + 1 && root.scrollWidth <= root.clientWidth + 1;
const scaleOf = (env: AdapterEnv) => Number(env.item().style?.scale) || 1;

/** The type grows with the box while everything still fits, from `lo` to `hi` (times 1.6 rem of body text). */
function fill(root: HTMLElement, scale: number, lo: number, hi: number): boolean {
  const set = (k: number) => root.style.setProperty('--wk', k.toFixed(3));
  let a = lo;
  let b = hi * scale;
  set(b);
  if (fits(root)) return true;
  set(a);
  if (!fits(root)) return false;
  for (let i = 0; i < 6; i++) {
    const m = (a + b) / 2;
    set(m);
    if (fits(root)) a = m;
    else b = m;
  }
  set(a);
  return true;
}

/** Drawn with innerHTML from text that went through esc(); redrawn only when `sig` changes. */
function adapter(cls: string, sigOf: (env: AdapterEnv) => string, html: (env: AdapterEnv) => string, layout: (root: HTMLElement, box: AdapterBox, env: AdapterEnv) => void, empty: (env: AdapterEnv) => boolean, setup?: (root: HTMLElement, env: AdapterEnv) => void): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let sig = '';
  let last: AdapterBox | null = null;
  const render = () => {
    const s = `${sigOf(env)}|${env.item().v}|${ctx.lang}|${env.now().dayKey}`;
    if (s === sig) return;
    sig = s;
    root.innerHTML = html(env);
    if (last) layout(root, last, env);
  };
  return {
    mount(rt, e) {
      root = rt;
      env = e;
      root.classList.add('cv-wx', cls);
      setup?.(root, env);
      render();
    },
    update: () => {
      sig = '';
      render();
    },
    layout(box) {
      last = box;
      layout(root, box, env);
    },
    tick(t) {
      if (t.minuteChanged) render();
    },
    data(topic) {
      if (topic === 'weather') render();
    },
    empty: () => empty(env),
    destroy() {
      root.textContent = '';
    },
  };
}

// ---- Avisos del tiempo

/** In the editor's preview a new card shows an example until there is a real answer. */
function sample(): WeatherWarnings {
  const h = 3600_000;
  const t0 = now().getTime();
  const at = (n: number) => new Date(t0 + n * h).toISOString();
  const text = ctx.t('warnSample');
  return {
    pill: true, here: true, source: { id: 'ipma', name: text }, okAt: null,
    items: [
      { type: 'wind', level: 'orange', from: at(-1), to: at(5), area: '', event: '', text, sent: null, sender: '' },
      { type: 'rain', level: 'yellow', from: at(3), to: at(9), area: '', event: '', text, sent: null, sender: '' },
    ],
  };
}
const warningsNow = (): WeatherWarnings | null => state.weather?.warnings ?? (isPreview ? sample() : null);

function alertsLayout(root: HTMLElement, box: AdapterBox, env: AdapterEnv): void {
  const rows = [...root.querySelectorAll<HTMLElement>('.wrn-row')];
  for (const r of rows) {
    r.hidden = false;
    r.classList.remove('is-short');
  }
  root.classList.remove('no-src');
  if (isMini(root) || !rows.length) {
    root.style.setProperty('--wk', String(Math.min(2, Math.max(0.5, box.h / box.rem / (rows.length ? 6 : 7))) * scaleOf(env)));
    root.classList.add('is-short');
    // a small square has no room for a line: the name in two
    root.classList.toggle('is-chip', box.w < box.h * 4);
    shrinkToBox(root, parseFloat(root.style.getPropertyValue('--wk')));
    return;
  }
  root.classList.remove('is-short', 'is-chip');
  const scale = scaleOf(env);
  // the whole text of all; then the names alone from the last one up; then fewer
  if (fill(root, scale, 0.85, 2.2)) return;
  // who says so goes last: the sources ask to be named
  for (let i = rows.length - 1; i >= 0; i--) {
    rows[i].classList.add('is-short');
    if (fill(root, scale, 0.8, 1.6)) return;
  }
  for (let i = rows.length - 1; i > 0; i--) {
    rows[i].hidden = true;
    if (fill(root, scale, 0.75, 1.6)) return;
  }
  root.classList.add('no-src');
  fill(root, scale, 0.4, 1.2);
}

const alertsAdapter = () => adapter(
  'cv-wx-alerts',
  () => `${warningSig(state.weather)}|${state.weather?.warnings ? 1 : 0}|${Math.floor(now().getTime() / 60_000 / 30)}`,
  (env) => {
    const all = warningsNow();
    const list = liveWarnings(all);
    if (!all || !list.length) return `<div class="wrn-none"><i class="air-dot air-s0"></i><span>${esc(ctx.t('warnNone'))}</span></div>`;
    // (a small box: one line, the pill)
    return `<div class="wrn-one">${warningPill({ warnings: { ...all, pill: true, here: true } } as WeatherResponse, env.cfg())}</div><div class="wrn-list">${warningRows(all, env.cfg())}</div><span class="wx-src">${esc(warningCredit(all, env.cfg()))}</span>`;
  },
  alertsLayout,
  (env) => (env.item().props as Props).whenNone === 'hide' && !liveWarnings(warningsNow()).length,
  (root, env) => warningTaps(root, () => ({ all: warningsNow(), cfg: env.cfg() }), true),
);

// ---- Aire y polen

const airOf = (env: AdapterEnv): AirData | null => placeAir((env.item().props as Props).place) ?? null;

function airHtml(env: AdapterEnv): string {
  const p = env.item().props as Props;
  const a = airOf(env);
  const index = airIndex(p.index);
  const now = airNow(a, index);
  const today = dateKeyInTz(new Date(), ctx.tz);
  // the needle on the scale: each of its six steps is as wide as the others
  const steps = index === 'us' ? [0, 50, 100, 150, 200, 300, 500] : [0, 20, 40, 60, 80, 100, 150];
  const at = now ? Math.min(98, Math.max(2, ((now.step + Math.min(1, (now.v - steps[now.step]) / (steps[now.step + 1] - steps[now.step]))) / 6) * 100)) : 0;
  const head = now
    ? `<div class="air-now air-s${now.step}"><b class="air-v">${now.v}</b><div class="air-w"><b>${esc(now.word)}</b><span>${esc(ctx.t('airQuality'))}${now.main ? ` · ${esc(pollutant(now.main))}` : ''}</span></div></div>
       <div class="air-scale" aria-hidden="true"><i class="air-s0"></i><i class="air-s1"></i><i class="air-s2"></i><i class="air-s3"></i><i class="air-s4"></i><i class="air-s5"></i><u style="left:${at.toFixed(1)}%"></u></div>`
    : `<div class="air-now"><i class="air-dot"></i><div class="air-w"><b>${esc(ctx.t('airNone'))}</b><span>${esc(ctx.t('airQuality'))}</span></div></div>`;
  let pollen = '';
  if (p.pollen !== false && a) {
    const list = pollenToday(a, today);
    // what comes in the next days, when today has none of it
    const later = a.pollen.filter((x) => !list.some((y) => y.kind === x.kind)).map((x) => ({ kind: x.kind, day: x.days.find((d) => d.date > today && (d.level ?? 0) > 0) })).filter((x) => x.day);
    pollen = list.length || later.length
      ? `<div class="air-pollen">${list.map((x) => `<div class="pol pol-s${x.level}"><span>${esc(ctx.t(`pollen_${x.kind}`))}</span><i class="pol-bar"><u></u><u></u><u></u><u></u></i><b>${esc(ctx.t(`pollen${x.level}`))}</b></div>`).join('')}${
        later.map((x) => `<div class="pol pol-later pol-s${x.day!.level}"><span>${esc(ctx.t(`pollen_${x.kind}`))}</span><i class="pol-bar"><u></u><u></u><u></u><u></u></i><b>${esc(weekdayName(ctx.lang, x.day!.date, 'short'))}</b></div>`).join('')}</div>`
      : `<div class="air-note">${esc(ctx.t(a.pollenState === 'none' ? 'pollenNone' : 'pollenSeason'))}</div>`;
  }
  return `${head}${pollen}<span class="wx-src">Open-Meteo · CAMS</span>`;
}

function airLayout(root: HTMLElement, box: AdapterBox, env: AdapterEnv): void {
  const scale = scaleOf(env);
  const rows = [...root.querySelectorAll<HTMLElement>('.pol')];
  for (const r of rows) r.hidden = false;
  root.classList.remove('is-wide', 'no-src', 'no-scale', 'no-note');
  if (isMini(root)) {
    fill(root, scale, 0.3, Math.min(2.4, Math.max(0.6, box.h / box.rem / 6.4)));
    return;
  }
  // a wide low box: the index on the left, the pollen beside it
  const hasPollen = !!root.querySelector('.air-pollen');
  root.classList.toggle('is-wide', hasPollen && box.w > box.h * 1.9);
  if (fill(root, scale, 0.9, 2.6)) return;
  root.classList.add('no-scale');
  if (fill(root, scale, 0.85, 2)) return;
  for (let i = rows.length - 1; i > 0; i--) {
    rows[i].hidden = true;
    if (fill(root, scale, 0.8, 1.6)) return;
  }
  root.classList.add('no-src');
  if (fill(root, scale, 0.7, 1.6)) return;
  root.classList.add('no-note');
  if (rows.length) rows[0].hidden = true;
  fill(root, scale, 0.4, 1.6);
}

const airAdapter = () => adapter(
  'cv-wx-air',
  (env) => `${airOf(env)?.updatedAt ?? ''}`,
  airHtml,
  airLayout,
  () => false,
);

export const AIR_WARNING_ADAPTERS: Record<string, () => CanvasAdapter> = {
  'weather.alerts': alertsAdapter,
  'weather.air': airAdapter,
};
