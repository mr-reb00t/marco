// Touch on the calendars (#51; screen.touch, off by default). The grids (widgets/calendar.ts MonthCalendar) mark what
// can be tapped and move by month or by what they show; the lists (agenda, Today, Per person, Board, the highlights
// pills, next events, countdowns and birthdays) are tap zones (tapZone below) that mark their rows while touch is on.
// This module draws the read-only sheets (one event, the events of a day, one countdown), the pressed look, and the
// idle rule: after TOUCH_IDLE_MS without a touch
// the sheet closes and every moved grid goes back to today. While a sheet is open or a grid is away from today, the
// carousel holds the screen (main.ts, host.hold). Taps go through taps.ts isTap(), so a swipe never opens anything.
// The pure part (dates, ranges, sheet text) is calTouchCore.ts.
import type { CalEvent, CountdownItem, DisplayConfig } from '../shared/types';
import { chipColors } from './color';
import { ctx } from './ctx';
import { esc, setOver } from './dom';
import type { NEvent } from './eventModel';
import { countdownSheetHtml, daySheetHtml, eventSheetHtml, type SheetOpts, TOUCH_IDLE_MS } from './calTouchCore';
import { isTap } from './taps';

export interface CalTouchHost {
  /** the events of [from, to] of the screen on display; null when they could not be read */
  load(from: string, to: string): Promise<CalEvent[] | null>;
  /** a sheet is open or a grid is away from today (true): hold the carousel; false: let it go on */
  hold(on: boolean): void;
  /** changes when the screen's events change, so the ranges read before are asked for again */
  gen(): string;
  /** this tap only wakes a dimmed screen (night mode): it does nothing else */
  wakes(): boolean;
}

let host: CalTouchHost | null = null;
export function setCalTouchHost(h: CalTouchHost | null): void {
  host = h;
}

/** Touch is on for this screen's calendars (screen.touch). */
export function calTouchOn(cfg: DisplayConfig | null | undefined = ctx.cfg): boolean {
  return cfg?.screen?.touch === true;
}

/** True when the tap only woke the screen. */
export function calTouchWakes(): boolean {
  return !!host?.wakes();
}

// ------------------------------------------------------------------------------------------------ grids and idle
export interface CalTouchMember {
  /** away from today */
  away(): boolean;
  /** back to today */
  home(): void;
}
const members = new Set<CalTouchMember>();

export function calTouchJoin(m: CalTouchMember): () => void {
  members.add(m);
  return () => {
    members.delete(m);
    changed();
  };
}

/** ?touchIdle=<ms> (tests) shortens the idle time. */
export function touchIdleMs(): number {
  const v = Number(ctx.params.get('touchIdle'));
  if (Number.isFinite(v) && v >= 200) return v;
  // "Volver solo tras" (screen.touchBack, minutes; absent: 2)
  const m = ctx.cfg?.screen?.touchBack;
  return m === 1 || m === 5 || m === 10 ? m * 60_000 : TOUCH_IDLE_MS;
}

let idleTimer: ReturnType<typeof setTimeout> | null = null;
let held = false;

function active(): boolean {
  return sheetOpen() || Array.from(members).some((m) => m.away());
}

function arm(): void {
  if (idleTimer) clearTimeout(idleTimer);
  idleTimer = active() ? setTimeout(() => calTouchReset('idle'), touchIdleMs()) : null;
}

/** A sheet opened or closed, a grid moved: the carousel holds or goes on, the idle time starts again. */
export function changed(): void {
  const on = active();
  if (on !== held) {
    held = on;
    host?.hold(on);
  }
  arm();
}

/** Close the sheet and take every grid back to today (the idle time passed, another screen came on). */
export function calTouchReset(why: SheetClosed = 'gone'): void {
  closeSheet(false, why);
  for (const m of Array.from(members)) if (m.away()) m.home();
  changed();
}

/**
 * A new config: with touch off (or the screen gone private) an open sheet closes; a moved grid goes back to today on
 * its next draw (MonthCalendar.syncTouch), which lets the carousel go on.
 */
export function calTouchSync(cfg: DisplayConfig): void {
  const own = shown?.kind === 'panel' ? shown.panel.allowed : undefined;
  if (sheetOpen() && ((own ? !own(cfg) : !calTouchOn(cfg)) || cfg.privacy?.active)) closeSheet(true, 'gone');
}

/**
 * What a screen that may change events (B1) adds to the sheets: a day offers a new event, an event it may change Edit
 * and Delete. eventEdit.ts sets it; without it (or while `on` says no) the sheets are read-only.
 */
export interface SheetActions {
  on(): boolean;
  add(day: string): void;
  edit(e: NEvent): void;
  remove(e: NEvent): void;
}
let actions: SheetActions | null = null;
export function setSheetActions(a: SheetActions | null): void {
  actions = a;
}

// ------------------------------------------------------------------------------------------------ event ranges
interface Range {
  gen: string;
  evs: CalEvent[] | null;
  loading: boolean;
}
const ranges = new Map<string, Range>();

/**
 * The events of [from, to] for a moved grid: what was read before (null while the first answer is on its way), asked
 * for again when the screen's events changed. `ready` runs when an answer comes.
 */
export function rangeEvents(from: string, to: string, ready: () => void): CalEvent[] | null {
  const key = `${from}/${to}`;
  const gen = host?.gen() ?? '';
  let r = ranges.get(key);
  if (r && (r.gen === gen || r.loading)) return r.evs;
  if (!host) return r?.evs ?? null;
  r = { gen, evs: r?.evs ?? null, loading: true };
  ranges.delete(key);
  ranges.set(key, r);
  while (ranges.size > 12) ranges.delete(ranges.keys().next().value as string);
  const entry = r;
  host.load(from, to).then((evs) => {
    entry.loading = false;
    if (evs) entry.evs = evs;
    else entry.gen = ''; // try again on the next draw
    ready();
  }, () => {
    entry.loading = false;
    entry.gen = '';
  });
  return r.evs;
}

// ------------------------------------------------------------------------------------------------ the sheet
let sheet: HTMLElement | null = null;
/** what the sheet shows: an event (from a day's list or not), or a day */
let shown:
  | { kind: 'event'; e: NEvent; day: { key: string; list: NEvent[] } | null }
  | { kind: 'day'; key: string; list: NEvent[] }
  | { kind: 'cd'; item: CountdownItem; days: number; color: string }
  | { kind: 'panel'; panel: SheetPanel }
  | null = null;

/**
 * A sheet of another card (a forecast day, a headline, a photo): `html()` draws it (escaped by the caller), `tap()`
 * gets the taps inside it that are not the close button (true: it handled it), `cls` marks the card for its look,
 * `mounted` runs once its HTML is in the page, `closed` when it goes and why.
 */
export interface SheetPanel {
  html(): string;
  tap?(target: Element): boolean;
  cls?: string;
  mounted?(body: HTMLElement): void;
  closed?(why: SheetClosed): void;
  /** whether a new config still allows it (absent: while the screen's touch, screen.touch, is on) */
  allowed?(cfg: DisplayConfig): boolean;
}
/** Somebody closed it, nobody touched it for a while, or its screen went (another one, private mode, touch off). */
export type SheetClosed = 'user' | 'idle' | 'gone';

export function sheetOpen(): boolean {
  return !!sheet?.classList.contains('show');
}

function sheetOpts(today: string): SheetOpts {
  const cfg = ctx.cfg;
  const sources = new Map((cfg.calendar?.sources ?? []).map((s) => [s.id, s]));
  return {
    lang: ctx.lang, tz: ctx.tz, today, format24: cfg.datetime.format24, showAmPm: cfg.datetime.showAmPm,
    dateFormat: cfg.datetime.dateFormat, customDate: cfg.datetime.dateCustom ?? '',
    privateNow: !!cfg.privacy?.active,
    edits: !!actions?.on(),
    sourceName: (id) => {
      const s = sources.get(id);
      return s ? `${s.emoji ? `${s.emoji} ` : ''}${s.name}` : '';
    },
  };
}

const CLOSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>';

function ensureSheet(): HTMLElement {
  if (sheet) return sheet;
  const el = document.createElement('div');
  el.id = 'cal-sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.innerHTML = `<div class="cs-card"><div class="cs-top"><button type="button" class="cs-back" hidden>${BACK}</button>`
    + `<button type="button" class="cs-close">${CLOSE}</button></div><div class="cs-body"></div></div>`;
  el.addEventListener('pointerup', onSheetUp);
  document.body.appendChild(el);
  sheet = el;
  return el;
}

function paint(today: string): void {
  const el = ensureSheet();
  const o = sheetOpts(today);
  const body = el.querySelector('.cs-body') as HTMLElement;
  const back = el.querySelector('.cs-back') as HTMLButtonElement;
  const close = el.querySelector('.cs-close') as HTMLButtonElement;
  close.setAttribute('aria-label', ctx.t('touchClose'));
  back.setAttribute('aria-label', ctx.t('touchBack'));
  if (!shown) return;
  if (shown.kind === 'event') {
    body.innerHTML = eventSheetHtml(shown.e, chipColors(shown.e.color).base, o);
    back.hidden = !shown.day;
  } else if (shown.kind === 'day') {
    body.innerHTML = daySheetHtml(shown.key, shown.list, (e) => chipColors(e.color).base, o);
    back.hidden = true;
  } else if (shown.kind === 'cd') {
    body.innerHTML = countdownSheetHtml(shown.item, shown.days, chipColors(shown.color).base, o);
    back.hidden = true;
  } else {
    body.innerHTML = shown.panel.html();
    back.hidden = true;
  }
  const card = el.querySelector('.cs-card') as HTMLElement;
  card.className = `cs-card${shown.kind === 'panel' && shown.panel.cls ? ` ${shown.panel.cls}` : ''}`;
  body.scrollTop = 0;
  el.classList.add('show');
  setOver('sheet', true);
  if (shown.kind === 'panel') shown.panel.mounted?.(body);
}

let sheetToday = '';

/** Open an event's sheet (`day`: the day list it was opened from, for the back button). */
export function showEvent(e: NEvent, today: string, day: { key: string; list: NEvent[] } | null = null): void {
  shown = { kind: 'event', e, day };
  sheetToday = today;
  paint(today);
  changed();
}

/** Open the list of a day's events. */
export function showDay(key: string, list: NEvent[], today: string): void {
  shown = { kind: 'day', key, list };
  sheetToday = today;
  paint(today);
  changed();
}

/** Open a countdown (or a birthday of the countdowns list): `color` is the chip's colour as drawn. */
export function showCountdown(item: CountdownItem, days: number, color: string, today: string): void {
  shown = { kind: 'cd', item, days, color };
  sheetToday = today;
  paint(today);
  changed();
}

/** Open the sheet of another card (SheetPanel). */
export function showPanel(panel: SheetPanel): void {
  shown = { kind: 'panel', panel };
  paint(sheetToday || '');
  changed();
}

/** `panel` is the one open now. */
export function panelShown(panel: SheetPanel): boolean {
  return shown?.kind === 'panel' && shown.panel === panel && !!sheet?.classList.contains('show');
}

/** Draw the open panel again (it moved to another headline). */
export function repaintPanel(): void {
  if (shown?.kind !== 'panel' || !sheet) return;
  (sheet.querySelector('.cs-body') as HTMLElement).innerHTML = shown.panel.html();
}

export function closeSheet(notify = true, why: SheetClosed = 'user'): void {
  const panel = shown?.kind === 'panel' ? shown.panel : null;
  shown = null;
  if (sheet?.classList.contains('show')) {
    sheet.classList.remove('show');
    setOver('sheet', false);
    (sheet.querySelector('.cs-body') as HTMLElement).innerHTML = '';
  }
  if (notify) changed();
  panel?.closed?.(why);
}

function onSheetUp(e: PointerEvent): void {
  if (!sheet || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
  const t = e.target as Element | null;
  if (!t) return;
  if (t.closest('.cs-close') || t === sheet) {
    closeSheet();
    return;
  }
  if (t.closest('.cs-back') && shown?.kind === 'event' && shown.day) {
    showDay(shown.day.key, shown.day.list, sheetToday);
    return;
  }
  if (shown?.kind === 'panel') {
    shown.panel.tap?.(t);
    return;
  }
  const act = t.closest<HTMLElement>('[data-cs-act]')?.dataset.csAct;
  if (act && actions?.on()) {
    if (act === 'add' && shown?.kind === 'day') actions.add(shown.key);
    else if (shown?.kind === 'event') (act === 'edit' ? actions.edit : actions.remove)(shown.e);
    return;
  }
  const row = t.closest<HTMLElement>('.cs-row');
  if (row && shown?.kind === 'day') {
    const ev = shown.list.find((x) => x.id === row.dataset.eid);
    if (ev) showEvent(ev, sheetToday, { key: shown.key, list: shown.list });
  }
}

// ------------------------------------------------------------------------------------------------ tap zones
/** What a tap zone's marked rows open: its events (data-eid, data-tday) and its countdowns (data-tcd). */
export interface TapSource {
  /** today as the zone drew it */
  today: string;
  events?: NEvent[];
  /** the countdowns it drew, by `cdKey()` */
  cds?: { item: CountdownItem; days: number; color: string }[];
}
const zones = new WeakMap<HTMLElement, TapSource>();

/** The data-tcd of a countdown. */
export const cdKey = (item: CountdownItem): string => `${item.id}|${item.date}`;

/** ` data-eid="…"` on an event drawn as HTML while `on` (nothing otherwise). */
export function eidAttr(e: NEvent, on: boolean): string {
  return on ? ` data-eid="${esc(e.id)}"` : '';
}

/** ` data-tday="…"` on a day heading drawn as HTML while `on`. */
export function tdayAttr(key: string, on: boolean): string {
  return on && /^\d{4}-\d{2}-\d{2}$/.test(key) ? ` data-tday="${key}"` : '';
}

/**
 * A list that opens what it shows while touch is on: `root` gets the class `tap-zone` and one pointerup listener, and
 * `src` says what its marked rows are. With `on` false (touch off, the night view) the class and the listener go, so
 * nothing of it is left. Returns `on`, for the renderer to mark its rows with.
 */
export function tapZone(root: HTMLElement, on: boolean, src?: TapSource): boolean {
  if (on && src) {
    zones.set(root, src);
    if (!root.classList.contains('tap-zone')) {
      root.classList.add('tap-zone');
      root.addEventListener('pointerup', onZoneUp);
    }
    return true;
  }
  if (zones.has(root) || root.classList.contains('tap-zone')) {
    zones.delete(root);
    root.classList.remove('tap-zone');
    root.removeEventListener('pointerup', onZoneUp);
  }
  return false;
}

/** Rows a list hid because they did not fit: never opened. */
const HIDDEN = '.fit-hide, .cv-fit-hide, .cvm-hide';

function onZoneUp(e: PointerEvent): void {
  const root = e.currentTarget as HTMLElement;
  const src = zones.get(root);
  if (!src || !calTouchOn() || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
  const t = e.target as Element | null;
  const hit = t?.closest<HTMLElement>('[data-eid], [data-tday], [data-tcd]');
  if (!hit || !root.contains(hit) || hit.closest(HIDDEN) || hit.closest('.cal-touch')) return;
  if (hit.style.display === 'none') return;
  // the first tap on a dimmed screen only wakes it
  if (calTouchWakes()) return;
  const { eid, tday, tcd } = hit.dataset;
  if (eid) {
    const ev = src.events?.find((x) => x.id === eid);
    if (ev) showEvent(ev, src.today);
  } else if (tday) {
    showDay(tday, src.events ?? [], src.today);
  } else if (tcd) {
    const cd = src.cds?.find((c) => cdKey(c.item) === tcd);
    if (cd) showCountdown(cd.item, cd.days, cd.color, src.today);
  }
}

// ------------------------------------------------------------------------------------------------ pressed look
/**
 * What shows it was touched (one look everywhere, #51): event chips, days, rows of the tap zones, the header buttons,
 * the sheet's buttons, forecast days, the news, photos, routines and their buttons, to-dos, the Custom screen's
 * navigation buttons and Home Assistant controls, and a Custom card that opens large.
 */
const PRESSABLE = '.k-touch .k-chore, .k-tab, .k-pick, .todo li.tap, .td-add, .cv-nav-btn, button.cv-ctl, .is-tap, .wx-tap [data-wday], .news-tap .news-item, [data-photo-tap], .cv-big-on > .cv-card, .cal-touch [data-eid], .cal-touch [data-tday], .cal-touch .cal-nav button, .tap-zone .cal-nav button, .tap-zone [data-eid], .tap-zone [data-tday], .tap-zone [data-tcd], #cal-sheet button, #ee-resume, [data-meal], .cv-tm button, .tm-pills.is-touch, #q-grip, #qm button, #undo-pill button, .an-acts button';
let pressed: HTMLElement | null = null;
let pressedAt = 0;

function unpress(): void {
  const el = pressed;
  if (!el) return;
  pressed = null;
  // long enough to be seen after a quick tap
  setTimeout(() => el.classList.remove('is-pressed'), Math.max(0, 140 - (Date.now() - pressedAt)));
}

if (typeof document !== 'undefined') {
  // every touch starts the idle time again (only while something is open or moved)
  document.addEventListener('pointerdown', (e) => {
    if (idleTimer) arm();
    const el = (e.target as Element | null)?.closest?.<HTMLElement>(PRESSABLE);
    if (!el) return;
    unpress();
    pressed = el;
    pressedAt = Date.now();
    el.classList.add('is-pressed');
  }, { capture: true, passive: true });
  document.addEventListener('pointerup', unpress, { capture: true, passive: true });
  document.addEventListener('pointercancel', unpress, { capture: true, passive: true });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && sheetOpen()) closeSheet();
  });
}
