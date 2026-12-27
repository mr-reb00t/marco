// The strokes of a touch screen on the page (gestures.ts has the rules): one set of document listeners, the calendars
// and photos that take a sideways swipe, what can be picked up by holding, and the quick menu. main.ts asks
// strokeOwns() before the carousel steps, taps.ts before a lift counts as a tap, the Rotativa before it drags.
import type { TouchSwitch } from '../shared/types';
import { calTouchOn, calTouchWakes, sheetOpen } from './calTouch';
import { ctx } from './ctx';
import { reducedMotion } from './dom';
import { inTopEdge, type StrokeMove, StrokeArbiter, swipeGoes } from './gestures';
import { isPreview } from './identity';
import { keyboardOpen } from './keyboard';
import { strokeOwner } from './nav';

/** A switch of the screen's touch settings (screen.touchMore), with touch on. Never in the admin's preview. */
export const touchSwitch = (key: TouchSwitch): boolean => calTouchOn() && !isPreview && ctx.cfg.screen.touchMore?.[key] === true;

/** A calendar or a photo that a sideways swipe moves. */
export interface SwipeArea {
  setting: 'swipeCalendar' | 'swipePhotos';
  /** there is something in direction `dir` (1: the next, -1: the one before) */
  can(dir: 1 | -1): boolean;
  go(dir: 1 | -1): void;
  /** what follows the finger; none: it changes when the finger lifts */
  parts?(): HTMLElement[];
}
const areas = new WeakMap<Element, SwipeArea>();
/** `root` takes sideways swipes (or no longer: null). */
export function swipeArea(root: HTMLElement, area: SwipeArea | null): void {
  if (area) areas.set(root, area);
  else areas.delete(root);
}
/** The swiped thing `el` is in (by the map: some views write their own class names on every draw). */
function areaOf(el: Element): { el: Element; a: SwipeArea } | null {
  for (let n: Element | null = el; n; n = n.parentElement) {
    const a = areas.get(n);
    if (a) return { el: n, a };
  }
  return null;
}

/** What press and hold picks up (calDrag.ts). */
export interface LiftSource {
  /** something under `el` could be picked up */
  offers(el: Element): boolean;
  start(el: Element, x: number, y: number): boolean;
  move(x: number, y: number): void;
  drop(x: number, y: number): void;
  cancel(): void;
}
let lifts: LiftSource | null = null;
export const setLiftSource = (s: LiftSource): void => { lifts = s; };

/** The quick menu (quickMenu.ts). */
export interface EdgeSource {
  on(): boolean;
  start(): boolean;
  /** `dy`: how far the finger came down */
  move(dy: number): void;
  end(dy: number, ms: number): void;
  cancel(): void;
}
let edge: EdgeSource | null = null;
export const setEdgeSource = (s: EdgeSource): void => { edge = s; };

let pressRing: (on: boolean) => void = () => undefined;
let onTake: () => void = () => undefined;
/** main.ts: the ring under a resting finger, and what else to stop when a stroke is taken (the carousel's hold). */
export function setStrokeHost(h: { ring(on: boolean): void; taken(): void }): void {
  pressRing = h.ring;
  onTake = h.taken;
}

/** Nothing under these is ours: they do their own thing with a finger. */
const OWN = '#cal-sheet, #kbd, #qm, #pin-pad, #undo-pill, #tm-pills, #alerts, #doorbell, #care-black, #care-sweep, #pairing, [data-slide], [data-ctl], a[href], input, select, textarea';

const NOTHING = { menu: false, swipe: false, lift: false };
let from: Element | null = null;
let area: { el: Element; a: SwipeArea } | null = null;
let follow: { els: HTMLElement[]; w: number } | null = null;
/** a swipe settling: its end is run at once when another starts */
let settle: (() => void) | null = null;
let endedAt = 0;

const still = (): boolean => ctx.lite || reducedMotion() || document.documentElement.classList.contains('low-power') || matchMedia('(prefers-reduced-motion: reduce)').matches;

function place(els: HTMLElement[], dx: number, w: number, ms = 0): void {
  for (const el of els) {
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.3,.8,.4,1), opacity ${ms}ms linear` : 'none';
    el.style.transform = `translate3d(${dx}px,0,0)`;
    el.style.opacity = String(1 - Math.min(0.75, (Math.abs(dx) / w) * 0.75));
  }
}
function rest(els: HTMLElement[]): void {
  for (const el of els) for (const p of ['transition', 'transform', 'opacity']) el.style.removeProperty(p);
}

function swipeEnd(m: StrokeMove): void {
  const at = area;
  const f = follow;
  area = null;
  follow = null;
  if (!at) return;
  const w = f?.w ?? (at.el.getBoundingClientRect().width || innerWidth);
  const dir = swipeGoes(m.dx, m.ms, w);
  const go = dir && at.a.can(dir) ? dir : 0;
  if (!f) {
    if (go) at.a.go(go);
    return;
  }
  // out the way the finger went, the new one in from the other side
  const OUT = 130, IN = 220;
  let t: ReturnType<typeof setTimeout>;
  const done = () => {
    clearTimeout(t);
    settle = null;
    rest(f.els);
  };
  if (!go) {
    place(f.els, 0, w, IN);
    t = setTimeout(done, IN);
    settle = done;
    return;
  }
  const change = () => {
    clearTimeout(t);
    at.a.go(go);
    f.els = at.a.parts?.() ?? f.els;
    place(f.els, go * w * 0.35, w);
    void f.els[0]?.offsetWidth;
    place(f.els, 0, w, IN);
    t = setTimeout(done, IN);
    settle = done;
  };
  place(f.els, -go * w * 0.6, w, OUT);
  t = setTimeout(change, OUT);
  settle = () => {
    change();
    done();
  };
}

const strokes = new StrokeArbiter({
  now: () => performance.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  press: (on) => pressRing(on),
  take: (m) => {
    // the first touch on a dimmed screen only wakes it: the stroke is used up by that
    const woke = m.by !== 'menu' && calTouchWakes();
    let ok = true;
    if (woke) area = null;
    else if (m.by === 'menu') ok = !!edge?.start();
    else if (m.by === 'lift') ok = !!from && from.isConnected && !!lifts?.start(from, m.x, m.y);
    else if (area) {
      const els = still() ? [] : area.a.parts?.() ?? [];
      follow = els.length ? { els, w: area.el.getBoundingClientRect().width || innerWidth } : null;
      area.el.classList.add('is-swiping');
    }
    if (ok) onTake();
    return ok;
  },
  move: (m) => {
    if (m.by === 'menu') edge?.move(m.dy);
    else if (m.by === 'lift') lifts?.move(m.x, m.y);
    else if (area && follow) {
      // nothing that way: it gives a little and comes back
      const dx = area.a.can(m.dx < 0 ? 1 : -1) ? m.dx : m.dx * 0.2;
      place(follow.els, dx, follow.w);
    }
  },
  end: (m) => {
    endedAt = performance.now();
    if (m.by === 'menu') edge?.end(m.dy, m.ms);
    else if (m.by === 'lift') lifts?.drop(m.x, m.y);
    else {
      area?.el.classList.remove('is-swiping');
      swipeEnd(m);
    }
  },
  drop: (by) => {
    endedAt = performance.now();
    if (by === 'menu') edge?.cancel();
    else if (by === 'lift') lifts?.cancel();
    else {
      area?.el.classList.remove('is-swiping');
      if (follow) rest(follow.els);
      area = null;
      follow = null;
    }
  },
});

/** The stroke of this pointer is the quick menu's, a calendar's, a photo's or a drag: nobody else's. */
export const strokeOwns = (id: number): boolean => strokes.owns(id);

function offersAt(e: PointerEvent): typeof NOTHING {
  from = e.target as Element | null;
  area = null;
  if (!from || !calTouchOn() || isPreview || (e.pointerType === 'mouse' && e.button !== 0)) return NOTHING;
  if (from.closest(OWN) || keyboardOpen() || sheetOpen() || document.documentElement.classList.contains('care-black')) return NOTHING;
  const menu = !!edge?.on() && e.pointerType !== 'mouse' && inTopEdge(e.clientY, innerHeight);
  const inRotator = !!from.closest('.cv-rot.is-swipe');
  const at = inRotator ? null : areaOf(from);
  if (at && touchSwitch(at.a.setting)) area = at;
  return { menu, swipe: !!area, lift: touchSwitch('hold') && !!lifts?.offers(from) };
}

const pt = (e: PointerEvent) => ({ id: e.pointerId, x: e.clientX, y: e.clientY });
let start = { x: 0, y: 0 };

/** Start listening (once, before the other listeners: capture). */
export function initStrokes(): void {
  strokeOwner.owns = strokeOwns;
  document.addEventListener('pointerdown', (e) => {
    settle?.();
    const o = offersAt(e);
    start = { x: e.clientX, y: e.clientY };
    strokes.down(pt(e), o);
  }, { capture: true, passive: true });
  document.addEventListener('pointermove', (e) => strokes.move(pt(e)), { capture: true, passive: true });
  document.addEventListener('pointerup', (e) => {
    strokes.up(pt(e));
    setTimeout(() => strokes.forget(e.pointerId), 0);
  }, { capture: true, passive: true });
  document.addEventListener('pointercancel', (e) => {
    strokes.lost(e.pointerId);
    setTimeout(() => strokes.forget(e.pointerId), 0);
  }, { capture: true, passive: true });
  // the browser may not start a scroll with a stroke that is (or is about to be) ours: it would take the pointer away
  document.addEventListener('touchmove', (e) => {
    const t = e.touches[0];
    if (t && e.touches.length === 1 && e.cancelable && strokes.wants(t.clientX - start.x, t.clientY - start.y)) e.preventDefault();
  }, { capture: true, passive: false });
  // no click on what a stroke started or ended on
  document.addEventListener('click', (e) => {
    if (performance.now() - endedAt > 350) return;
    e.preventDefault();
    e.stopPropagation();
  }, { capture: true });
  document.addEventListener('contextmenu', (e) => {
    if (touchSwitch('hold')) e.preventDefault();
  }, { capture: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) strokes.clear();
  });
}
