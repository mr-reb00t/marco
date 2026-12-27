// Kitchen timers on a screen: small pills in a corner that keep off the clock, a sheet to set and change them, and the
// alert when one ends, with sound, over everything (widgets/alerts.ts). The list and the queue are timersFeed.ts, the
// Custom card is widgets/canvas/timers.ts. A screen without touch shows them and rings; it changes nothing.
import type { KitchenTimer } from '../shared/types';
import { TIMER_MAX_MS, TIMER_NAME_MAX, TIMER_PRESETS, TIMERS_MAX } from '../../server/core/timersCore.js';
import { api, ApiError } from './api';
import { calTouchOn, calTouchWakes, changed, closeSheet, panelShown, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { el, esc } from './dom';
import { getActiveScreen, isPreview, keepsData, screenNs } from './identity';
import { openKeyboard } from './keyboard';
import { state } from './store';
import { isTap } from './taps';
import { TimersFeed } from './timersFeed';
import type { Announcements } from './widgets/alerts';
import { chime } from './widgets/chime';

/** The alert stays this long on a touch screen (somebody stops it there); a screen without touch shows it for less. */
const RING_SHOW_MS = 2 * 60_000;
const RING_SHOW_TV_MS = 60_000;
/** The sound comes back every few seconds while the alert is on. */
const CHIME_EVERY_MS = 4_000;
/** One that ended longer ago than this (the screen was off) only shows in its pill. */
const LATE_MS = 90_000;
const RETRY_MS = 5_000;

const LS = `marco.timers.${screenNs}`;
const uid = (): string => {
  const a = new Uint8Array(10);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => (b % 36).toString(36)).join('');
};

let on = false;
/** the screen whose timers these are: on a carousel, one of its screens shows them and the others only ring */
let screen = '';
let alerts: Announcements | null = null;
let toast: (text: string) => void = () => undefined;
const listeners = new Set<() => void>();
/** The card redraws when the list changes. */
export function onTimers(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const timers = new TimersFeed({
  // (a screenshot of the demo stands still)
  mono: () => (state.demo && ctx.params.has('shot') ? 0 : performance.now()),
  wall: () => Date.now(),
  id: uid,
  read: async () => {
    if (state.demo) throw new Error('demo');
    try {
      return await api.timers(screen || undefined);
    } catch (e) {
      // that screen does not show them any more
      if (!(e instanceof ApiError) || e.status !== 404) throw e;
      on = !!ctx.cfg.timers;
      return { rev: 0, now: Date.now(), items: [] };
    }
  },
  send: async (ops) => {
    // (the demo and an older server: they stay on this screen)
    if (state.demo) return { state: null, gone: true };
    const r = await api.timerOps(ops, screen || undefined);
    if (r.state) {
      const bad = r.results?.find((x) => 'error' in x);
      if (bad && 'error' in bad) toast(ctx.t(bad.error === 'timers_full' ? 'tmFull' : 'tmFailed'));
      return { state: r.state, gone: false };
    }
    // no answer, or a server on its way back: again later; a no is a no
    const gone = r.status >= 400 && r.status < 500 && r.status !== 429 && r.status !== 408;
    if (gone) toast(ctx.t('tmFailed'));
    return { state: null, gone };
  },
  load: () => { try { return localStorage.getItem(LS); } catch { return null; } },
  save: (v) => {
    if (state.demo || !keepsData()) return;
    try {
      if (v) localStorage.setItem(LS, v);
      else localStorage.removeItem(LS);
    } catch { /* storage off: gone with a reload */ }
  },
  changed: () => {
    draw();
    for (const f of listeners) f();
    if (panelShown(sheet)) paintSheet();
  },
});

export const timersOn = (): boolean => on;
/** They may be changed here: the screen's touch is on. */
export const timersTouch = (): boolean => on && calTouchOn() && !isPreview;

/** "8:32", "1:05:00", "-0:12" (it ended twelve seconds ago). */
export function clockText(ms: number): string {
  const s = ms > 0 ? Math.ceil(ms / 1000) : Math.floor(-ms / 1000);
  const [h, m] = [Math.floor(s / 3600), Math.floor((s % 3600) / 60)];
  const p = (n: number) => String(n).padStart(2, '0');
  return `${ms <= 0 && s > 0 ? '-' : ''}${h ? `${h}:${p(m)}` : m}:${p(s % 60)}`;
}
/** "10 min", "1 h 30 min", "45 s": how long it was set for. */
export function spanText(ms: number): string {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const [h, m] = [Math.floor(s / 3600), Math.round((s % 3600) / 60)];
  return [h ? `${h} h` : '', m ? `${m} min` : ''].filter(Boolean).join(' ');
}
export const timerName = (t: KitchenTimer): string => (state.config?.privacy?.active ? '' : t.name) || spanText(t.ms);
const sorted = (): KitchenTimer[] => [...timers.items].sort((a, b) => timers.left(a) - timers.left(b));

// ------------------------------------------------------------------------------------------------ the pills
let pills: HTMLElement | null = null;
const SHOWN = 3;

/** Where they would sit on something they must not cover: the clocks, and the buttons of a calendar. */
const KEEP_OFF = '#clock, .v-clock, .cv-item[data-kind^="clock."], .cv-item[data-kind="date"], .cal-nav, .td-title, #news, .cv-nav-btn';
const CORNERS = ['br', 'bl', 'tr', 'tl'] as const;

function place(): void {
  if (!pills?.childElementCount) return;
  const off = Array.from(document.querySelectorAll<HTMLElement>(KEEP_OFF)).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
  let best: { c: string; n: number } | null = null;
  for (const c of CORNERS) {
    pills.dataset.at = c;
    const r = pills.getBoundingClientRect();
    const n = off.reduce((a, o) => a + Math.max(0, Math.min(r.right, o.right) - Math.max(r.left, o.left)) * Math.max(0, Math.min(r.bottom, o.bottom) - Math.max(r.top, o.top)), 0);
    if (!best || n < best.n) best = { c, n };
    if (!n) break;
  }
  pills.dataset.at = best!.c;
}

/** The card is on this screen: the pills are not needed too. */
const cardShown = (): boolean => !!document.querySelector('#app .cv-item[data-kind="timers"]:not(.is-empty), #app .cv-rot-slide.is-on .cv-tm');

function draw(): void {
  if (!pills) {
    pills = document.createElement('div');
    pills.id = 'tm-pills';
    pills.addEventListener('pointerup', (e) => {
      if (!isTap(e) || !timersTouch() || calTouchWakes()) return;
      openTimers();
    });
    document.body.appendChild(pills);
  }
  const list = on && ctx.cfg.timers && !cardShown() ? sorted() : [];
  pills.classList.toggle('is-touch', timersTouch());
  const key = JSON.stringify([ctx.lang, list.map((t) => [t.id, timerName(t), t.left !== undefined, timers.left(t) <= 0])]);
  if (pills.dataset.key !== key) {
    pills.dataset.key = key;
    pills.innerHTML = list.slice(0, SHOWN).map((t) => `<div class="tm-pill${t.left !== undefined ? ' is-paused' : timers.left(t) <= 0 ? ' is-over' : ''}" data-tm="${esc(t.id)}"><span class="tm-n">${esc(t.left !== undefined ? `⏸ ${timerName(t)}` : timerName(t))}</span><b></b></div>`).join('')
      + (list.length > SHOWN ? `<div class="tm-pill is-more">+${list.length - SHOWN}</div>` : '');
    times();
    place();
  } else times();
}

function times(): void {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>('[data-tm]'))) {
    const t = timers.items.find((x) => x.id === el.dataset.tm);
    const b = el.querySelector('b');
    if (t && b) {
      const s = clockText(timers.left(t));
      if (b.textContent !== s) b.textContent = s;
    }
  }
}

// ------------------------------------------------------------------------------------------------ the end
const rung = new Set<string>();
let ringing = 0;

function ring(t: KitchenTimer): void {
  const id = `timer:${t.id}`;
  const end = t.endsAt!;
  const touch = timersTouch();
  const ms = (touch ? RING_SHOW_MS : RING_SHOW_TV_MS) + (timers.now() - end);
  const named = timerName(t);
  alerts?.showLocal({
    id, title: named === spanText(t.ms) ? ctx.t('tmDone') : named, body: named === spanText(t.ms) ? named : `${ctx.t('tmDone')} · ${spanText(t.ms)}`, emoji: '⏲️', style: 'urgent', durationSec: Math.round(ms / 1000),
  }, touch ? {
    actions: [{ id: 'add', label: ctx.t('tmPlus1') }, { id: 'stop', label: ctx.t('tmStop'), main: true }],
    tap: (what) => {
      timers.do(what === 'add' ? { op: 'add', id: t.id, ms: 60_000 } : { op: 'stop', id: t.id });
    },
  } : null);
}

function tick(): void {
  if (!timers.items.length && !alerts?.localIds().length) return;
  timers.tick();
  const list = timers.items;
  let loud = false;
  const now = timers.now();
  for (const t of list) {
    const over = t.endsAt !== undefined && t.endsAt <= now;
    const key = `${t.id}|${t.endsAt}`;
    if (!over || !on) continue;
    const late = now - t.endsAt!;
    if (!rung.has(key)) {
      rung.add(key);
      if (late < LATE_MS) ring(t);
    }
    if (alerts?.has(`timer:${t.id}`)) loud = true;
  }
  // stopped or given more time, here or on another screen: its alert goes
  for (const id of alerts?.localIds() ?? []) {
    const t = list.find((x) => `timer:${x.id}` === id);
    if (!t || t.endsAt === undefined || t.endsAt > now) alerts!.clear(id);
  }
  if (loud && Date.now() - ringing >= CHIME_EVERY_MS && ctx.cfg.alerts?.sound !== false) {
    ringing = Date.now();
    chime('urgent', ctx.cfg.alerts?.volume ?? 0.6);
  }
  if (!loud) ringing = 0;
  draw();
}

// ------------------------------------------------------------------------------------------------ the sheet
const BTN = {
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"/></svg>',
  resume: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5l11 7-11 7z" fill="currentColor"/></svg>',
  stop: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg>',
};

const button = (attrs: Record<string, string>, html = ''): HTMLButtonElement => {
  const b = el('button', '', html);
  b.type = 'button';
  for (const [k, v] of Object.entries(attrs)) b.setAttribute(k, v);
  return b;
};
/** One timer with its buttons (the sheet and the card). Its name is what somebody typed: only ever text. */
export function timerRow(t: KitchenTimer, touch: boolean): HTMLElement {
  const left = timers.left(t);
  const paused = t.left !== undefined;
  const row = el('div', `tm-row${paused ? ' is-paused' : left <= 0 ? ' is-over' : ''}`);
  row.dataset.tm = t.id;
  const n = el('span', 'tm-n');
  n.textContent = timerName(t);
  const time = el('b');
  time.textContent = clockText(left);
  row.append(n, time);
  if (!touch) return row;
  const btns = el('span', 'tm-btns');
  const b = (act: string, html: string, label: string) => button({ 'data-tm-act': act, 'data-tm-id': t.id, 'aria-label': label }, html);
  btns.append(b('add', '+1', ctx.t('tmPlus1')));
  if (paused) btns.append(b('resume', BTN.resume, ctx.t('tmResume')));
  else if (left > 0) btns.append(b('pause', BTN.pause, ctx.t('tmPause')));
  btns.append(b('stop', BTN.stop, ctx.t('tmStop')));
  row.append(btns);
  return row;
}
/** The minutes offered with one tap, and any other time. */
export function timerPresets(): HTMLElement {
  const box = el('div', 'tm-presets');
  for (const m of TIMER_PRESETS) box.append(button({ 'data-tm-min': String(m) }, `${m}<small>min</small>`));
  const any = button({ class: 'is-other', 'data-tm-act': 'other' });
  any.textContent = ctx.t('tmOther');
  box.append(any);
  return box;
}

/** A tap on something of a timer. False: it was none. */
export function timerTap(el: Element): boolean {
  const min = el.closest<HTMLElement>('[data-tm-min]')?.dataset.tmMin;
  if (min) {
    begin(Number(min) * 60_000);
    return true;
  }
  const act = el.closest<HTMLElement>('[data-tm-act]');
  if (!act) return false;
  const id = act.dataset.tmId ?? '';
  switch (act.dataset.tmAct) {
    case 'add': timers.do({ op: 'add', id, ms: 60_000 }); break;
    case 'pause': case 'resume': case 'stop': timers.do({ op: act.dataset.tmAct, id }); break;
    case 'other': openTimers(true); break;
  }
  return true;
}

let other: { min: number } | null = null;
let name = '';
function begin(ms: number): void {
  if (timers.items.length >= TIMERS_MAX) return toast(ctx.t('tmFull'));
  timers.start(ms, name);
  name = '';
  other = null;
}

const STEPS = [-1, 1, 5, 10, 30, 60];
function sheetHtml(): string {
  const { t } = ctx;
  const list = sorted();
  const step = (n: number) => `<button type="button" data-tm-step="${n}">${n < 0 ? '−' : '+'}${n === 60 ? `1<small>h</small>` : `${Math.abs(n)}<small>min</small>`}</button>`;
  const nameRow = `<button type="button" class="tm-name" data-tm-name="1">✏️ ${esc(name || t('tmName'))}</button>`;
  const make = other
    ? `<div class="tm-other"><b>${esc(other.min ? spanText(other.min * 60_000) : '0 min')}</b><div class="tm-steps">${STEPS.map(step).join('')}</div>${nameRow}<div class="cs-acts"><button type="button" class="cs-act" data-tm-step="0">${esc(t('eeCancel'))}</button><button type="button" class="cs-act is-yes" data-tm-go="1"${other.min ? '' : ' disabled'}>${esc(t('tmStart'))}</button></div></div>`
    : `<h3>${esc(t('tmNew'))}</h3>${timerPresets().outerHTML}${nameRow}`;
  return `<div class="tm-sheet"><h2 class="cs-title">⏲️ ${esc(t('timers'))}</h2>${list.length ? `<div class="tm-list">${list.map((x) => timerRow(x, true).outerHTML).join('')}</div>` : ''}${make}</div>`;
}
const sheet: SheetPanel = {
  cls: 'tm-card',
  html: sheetHtml,
  tap: (el) => {
    if (el.closest('[data-tm-name]')) {
      openKeyboard({ title: ctx.t('tmName'), value: name, lang: ctx.lang, onDone: (v) => { name = [...v.trim()].slice(0, TIMER_NAME_MAX).join(''); paintSheet(); } });
      return true;
    }
    const step = el.closest<HTMLElement>('[data-tm-step]')?.dataset.tmStep;
    if (step !== undefined) {
      const n = Number(step);
      other = n ? { min: Math.min(TIMER_MAX_MS / 60_000, Math.max(0, (other?.min ?? 0) + n)) } : null;
      paintSheet();
      return true;
    }
    if (el.closest('[data-tm-go]:not([disabled])') && other?.min) {
      begin(other.min * 60_000);
      closeSheet();
      return true;
    }
    if (el.closest('[data-tm-min]')) {
      timerTap(el);
      closeSheet();
      return true;
    }
    if (el.closest('[data-tm-act="other"]')) {
      other = { min: 0 };
      paintSheet();
      return true;
    }
    return timerTap(el);
  },
  closed: () => { name = ''; other = null; },
};
function paintSheet(): void {
  if (!panelShown(sheet)) return;
  const body = document.querySelector<HTMLElement>('#cal-sheet .cs-body')!;
  const top = body.scrollTop;
  body.innerHTML = sheetHtml();
  body.scrollTop = top;
  changed();
}
/** The sheet of the timers (`any`: with the time to set). */
export function openTimers(any = false): void {
  if (!timersTouch()) return;
  name = '';
  other = any ? { min: 0 } : null;
  showPanel(sheet);
}

// ------------------------------------------------------------------------------------------------ wiring
/** Every config: whether this screen shows timers. On a carousel they go on ringing over the screens that do not. */
export function syncTimers(): void {
  if (ctx.cfg.timers && !isPreview) {
    screen = getActiveScreen();
    if (!on) {
      on = true;
      if (!state.demo) timers.restore();
      else for (const [min, name] of [[8, 'Pasta'], [25, 'Pizza']] as const) timers.start(min * 60_000, name);
    }
    void timers.refresh();
  } else if (on && !getActiveScreen()) {
    on = false;
    timers.clear();
  }
  draw();
}

/** The server says they changed, or it is back: only a screen that shows timers asks. */
export function timersNews(): void {
  if (on) void timers.refresh();
}

/** Private mode began: what they are called goes at once; the server sends them without their names meanwhile. */
export function timersUnnamed(): void {
  if (on) timers.unname();
}

export function initTimers(o: { alerts: Announcements; toast(text: string): void }): void {
  alerts = o.alerts;
  toast = o.toast;
  setInterval(() => { if (on) tick(); }, 250);
  setInterval(() => { if (on && !timers.online && !state.demo) void timers.refresh(); }, RETRY_MS);
  // the news may be missed (a cut, a page that slept): asked for once a minute while one runs
  setInterval(() => { if (on && timers.items.length) void timers.refresh(); }, 60_000);
  document.addEventListener('visibilitychange', () => { if (on && !document.hidden) void timers.refresh(); });
  window.addEventListener('resize', () => place());
}
