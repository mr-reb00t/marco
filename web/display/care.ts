// Screen care (screen.care, server/core/careCore.js): against image retention on screens that are on all day.
//
// - Pixel shift: #app moves a few pixels every few minutes with the CSS `translate` property (it adds to any
//   `transform`, so the carousel's switch animations and the layouts' own transforms are left alone). No layout
//   changes: the size of every box stays the same, taps follow the moved boxes. Only #app moves; the WebGL photo
//   (#gl) behind it fills the screen anyway.
// - Refresh sweep: #care-sweep (under #night, so a dimmed screen stays dim) fades slowly through solid colours for
//   the sweep's time, then fades out and is removed. It does not start, and ends, while an announcement, a doorbell
//   ring, Identify or an access code is on screen, while the screen is black (night or care), and a tap ends it on a
//   touch screen.
// - Black at night: #care-black (above the night layer and the status dot, below announcements and the doorbell)
//   covers everything; #app, #gl and the decorations are hidden, WebGL drops to its slowest and videos pause. A tap on
//   a touch screen wakes it for "Back by itself after" (screen.touchBack), each touch starting that time again.
// - Dim fixed parts: html.care-dim (styles.css) lowers the big clocks, the calendar lines and the glass edges.
//
// The admin's preview shows the shift and the dimming, never a scheduled sweep or the black screen; its "Try now"
// (the `sweep` command) shows a sweep there too. Testing: ?careShift=soft|normal|strong&careShiftMs=<ms>
// ?careSweep=<seconds> (a sweep at load) ?careBlack=1 (black now) ?careDim=1, with ?touch=1&touchIdle=<ms>.
import type { DisplayConfig, ScreenCare } from '../shared/types';
import {
  blackoutAt, CARE_SHIFT_MS, CARE_SHIFTS, CARE_SWEEP_STEP_MS, CARE_SWEEP_COLORS, shiftOffset, sweepDueAt, sweepMs,
} from '../../server/core/careCore.js';
import { calTouchOn, touchIdleMs } from './calTouch';
import { ctx } from './ctx';
import { reducedMotion } from './dom';
import { isPreview, isWidgetOnly } from './identity';
import type { Tick } from './time';

export interface CareHost {
  /** an announcement, a doorbell ring, Identify or an access code is on screen */
  busy(): boolean;
  /** night mode has the screen black right now */
  nightBlack(): boolean;
  /** the screen is black (true) or back (false): the WebGL layer to its slowest, videos paused */
  lowPower(on: boolean): void;
}

const FADE_MS = 1000;

/** The screen's care settings with the test parameters laid over them. */
export function careOf(cfg: DisplayConfig | null | undefined, params: URLSearchParams = ctx.params): ScreenCare {
  const care: ScreenCare = { ...(cfg?.screen?.care ?? {}) };
  const ps = params.get('careShift');
  if (ps && (CARE_SHIFTS as readonly string[]).includes(ps)) {
    if (ps === 'off') delete care.shift;
    else care.shift = ps as ScreenCare['shift'];
  }
  if (params.get('careBlack') === '1') care.blackout = { on: true, from: '00:00', to: '23:59' };
  if (params.get('careDim') === '1') care.dimStatic = true;
  return care;
}

export class CareRunner {
  private care: ScreenCare = {};
  private shiftTimer: ReturnType<typeof setTimeout> | null = null;
  private sweepEl: HTMLElement | null = null;
  private sweepTimers: ReturnType<typeof setTimeout | typeof setInterval>[] = [];
  private blackEl: HTMLElement;
  private black = false;
  /** "Black until touched" of the quick menu: any touch ends it, whatever the screen's settings */
  private manual = false;
  private wokenUntil = 0;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private blackTimer: ReturnType<typeof setTimeout> | null = null;
  private minuteNow = -1;
  private sweptAt = '';
  private applied = false;

  constructor(private app: HTMLElement, private host: CareHost) {
    this.blackEl = document.createElement('div');
    this.blackEl.id = 'care-black';
    this.blackEl.setAttribute('aria-hidden', 'true');
    document.body.appendChild(this.blackEl);
    // a tap on the black screen wakes it on a touch screen; on any other it does nothing (and reaches nothing)
    this.blackEl.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.touched();
    });
    // while woken, every touch keeps it awake
    document.addEventListener('pointerdown', () => {
      if (Date.now() < this.wokenUntil) this.wake();
    }, true);
    window.addEventListener('resize', () => this.placeShift());
  }

  /** Every config pass (a carousel step, a saved change, the admin's draft). */
  apply(cfg: DisplayConfig, tick: Tick): void {
    this.care = isWidgetOnly ? {} : careOf(cfg);
    document.documentElement.classList.toggle('care-dim', this.care.dimStatic === true);
    this.placeShift();
    this.minute(tick, false);
    // ?careSweep=<seconds>: a sweep once the first screen is up (tests and screenshots)
    const ts = Number(ctx.params.get('careSweep'));
    if (!this.applied && Number.isFinite(ts) && ts > 0) setTimeout(() => this.sweep(ts), 300);
    this.applied = true;
  }

  /** Each new minute (and each config pass): the black window, and a sweep when one is due. */
  minute(tick: Tick, newMinute = true): void {
    const n = tick.parts.hour * 60 + tick.parts.minute;
    this.minuteNow = n;
    this.syncBlack(n);
    // once per due minute (a config pass in that minute does not start another)
    const key = `${tick.dayKey} ${n}`;
    if (newMinute && key !== this.sweptAt && !isPreview && sweepDueAt(this.care, n)) {
      this.sweptAt = key;
      this.sweep(this.care.sweep?.seconds);
    }
  }

  // ------------------------------------------------------------------------------------------------ pixel shift
  private shiftMs(): number {
    const v = Number(ctx.params.get('careShiftMs'));
    return Number.isFinite(v) && v >= 100 ? v : CARE_SHIFT_MS;
  }

  private placeShift(): void {
    if (this.shiftTimer) clearTimeout(this.shiftTimer);
    this.shiftTimer = null;
    const level = this.care.shift;
    const root = document.documentElement;
    root.classList.toggle('care-shift', !!level);
    root.classList.toggle('care-shift-calm', !!level && reducedMotion());
    if (!level) {
      this.app.style.removeProperty('translate');
      return;
    }
    const every = this.shiftMs();
    const { x, y } = shiftOffset(level, Date.now(), window.innerWidth, window.innerHeight, every);
    this.app.style.translate = `${x}px ${y}px`;
    this.shiftTimer = setTimeout(() => this.placeShift(), every - (Date.now() % every) + 20);
  }

  // ------------------------------------------------------------------------------------------------ refresh sweep
  /** A refresh sweep now, for `seconds` (absent: the screen's setting, else 60). From the schedule or "Try now". */
  sweep(seconds?: number): void {
    if (isWidgetOnly || this.sweepEl || this.black || this.host.nightBlack() || this.host.busy()) return;
    const total = sweepMs(seconds ?? this.care.sweep?.seconds);
    const el = document.createElement('div');
    el.id = 'care-sweep';
    el.setAttribute('aria-hidden', 'true');
    const touch = calTouchOn();
    el.classList.toggle('is-touch', touch);
    el.innerHTML = `<div class="cs-note"><span></span>${touch ? '<span></span>' : ''}</div>`;
    const spans = el.querySelectorAll('span');
    spans[0].textContent = ctx.t('careSweep');
    if (spans[1]) spans[1].textContent = ctx.t('careSweepTap');
    if (touch) {
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.endSweep();
      });
    }
    el.style.backgroundColor = CARE_SWEEP_COLORS[0];
    document.body.appendChild(el);
    this.sweepEl = el;
    const started = Date.now();
    let step = 0;
    // in on the next frame (the fade), then a new colour every step; the colour fades over half a step
    requestAnimationFrame(() => el.classList.add('show'));
    this.sweepTimers.push(setInterval(() => {
      if (this.host.busy() || this.host.nightBlack() || this.black) return this.endSweep();
      const i = Math.floor((Date.now() - started) / CARE_SWEEP_STEP_MS);
      if (i !== step) {
        step = i;
        el.style.backgroundColor = CARE_SWEEP_COLORS[i % CARE_SWEEP_COLORS.length];
      }
    }, 250));
    this.sweepTimers.push(setTimeout(() => this.endSweep(), total));
  }

  /** The sweep fades out and goes. */
  endSweep(): void {
    for (const t of this.sweepTimers) clearTimeout(t as ReturnType<typeof setTimeout>);
    this.sweepTimers = [];
    const el = this.sweepEl;
    if (!el) return;
    this.sweepEl = null;
    el.classList.remove('show');
    el.classList.add('is-leaving');
    setTimeout(() => el.remove(), FADE_MS + 50);
  }

  /** A sweep is on screen. */
  get sweeping(): boolean {
    return this.sweepEl !== null;
  }

  // ------------------------------------------------------------------------------------------------ black at night
  /** Black now, until somebody touches the screen (the quick menu). */
  blackUntilTouched(): void {
    this.manual = true;
    this.syncBlack(this.minuteNow);
  }

  /** A touch on the black screen, or on what shows over it (the doorbell's window). */
  touched(): void {
    if (!this.black) return;
    if (this.manual) {
      this.manual = false;
      this.wake();
    } else if (calTouchOn()) this.wake();
  }

  private wake(): void {
    this.wokenUntil = Date.now() + touchIdleMs();
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.wakeTimer = setTimeout(() => {
      this.wakeTimer = null;
      this.syncBlack(this.minuteNow);
    }, this.wokenUntil - Date.now() + 30);
    this.syncBlack(this.minuteNow);
  }

  private syncBlack(n: number): void {
    const on = !isPreview && !isWidgetOnly && (this.manual || (n >= 0 && blackoutAt(this.care, n) && Date.now() >= this.wokenUntil));
    if (on === this.black) return;
    this.black = on;
    if (on) this.endSweep();
    this.blackEl.classList.toggle('show', on);
    // once it has faded to black nothing under it is drawn; back at once when it lifts
    const root = document.documentElement;
    if (this.blackTimer) clearTimeout(this.blackTimer);
    this.blackTimer = null;
    if (on) this.blackTimer = setTimeout(() => root.classList.toggle('care-black', this.black), reducedMotion() ? 0 : 2000);
    else root.classList.remove('care-black');
    this.host.lowPower(on);
  }

  /** The screen is black right now (care's black at night, not woken). */
  get blackNow(): boolean {
    return this.black;
  }
}
