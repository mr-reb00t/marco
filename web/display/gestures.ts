// Who gets a stroke on a touch screen, when several things could want it: the quick menu (down from the top edge), the
// calendar or the photo under the finger (sideways), what is picked up by pressing and holding (an event, an empty
// day or hour), the carousel, a Rotativa, a list that scrolls. Pure: strokes.ts feeds it the pointers and does what it
// says, so the rules are tested with a fake clock (server/test/touch-gestures.test.js).
//
//   1. down from the top edge: the quick menu, whatever is under the finger.
//   2. held still for LIFT_MS on something that can be picked up: it is picked up, and the rest of the stroke moves it.
//   3. sideways: the calendar or the photo under the finger, only when the owner turned that on for the screen; inside
//      a Rotativa that swipes, never (the Rotativa's).
//   4. anything else is not taken here: the carousel, the Rotativa and the lists do as they always did.
// A second finger ends the stroke with nothing done. What is taken here is nobody else's: no tap, no carousel step.

/** Pressed this long without moving: picked up. Shorter than the carousel's hold (nav.ts HOLD_MS), so it goes first. */
export const LIFT_MS = 430;
/** The press shows after this long, so a tap never flashes it. */
export const LIFT_SHOW_MS = 160;
/** How far (px) a finger moves before the direction decides. Under the 15 px at which a browser starts to scroll. */
export const DECIDE_PX = 12;
/** The strip at the top edge where the quick menu starts: 4 % of the height, at least this (px). */
export const EDGE_PX = 28;

export type Taker = 'menu' | 'swipe' | 'lift';

/** What the place where the finger landed offers. */
export interface Offers {
  /** it is in the strip of the top edge, with the quick menu on */
  menu: boolean;
  /** a calendar or a photo that takes sideways swipes now */
  swipe: boolean;
  /** something to pick up by holding */
  lift: boolean;
}

export interface StrokePoint {
  id: number;
  x: number;
  y: number;
}
export interface StrokeMove {
  by: Taker;
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** ms since the finger went down */
  ms: number;
}

export interface StrokeDeps {
  now(): number;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(t: unknown): void;
  /** the finger is resting on something that can be picked up (true), or it no longer will be (false) */
  press(on: boolean): void;
  /** the stroke is taken; false: not after all (what was held cannot be picked up), it is let go */
  take(m: StrokeMove): boolean;
  move(m: StrokeMove): void;
  end(m: StrokeMove): void;
  /** taken, and over with nothing done (a second finger, the browser took it) */
  drop(by: Taker): void;
}

export const inTopEdge = (y: number, height: number): boolean => y <= Math.max(EDGE_PX, height * 0.04);

/** Whether a swipe that ended goes on to the next one: far enough, or a quick flick. */
export function swipeGoes(dx: number, ms: number, width: number): -1 | 0 | 1 {
  const far = Math.abs(dx) >= Math.max(36, Math.min(90, width * 0.18));
  const flick = Math.abs(dx) >= 24 && Math.abs(dx) / Math.max(1, ms) > 0.45;
  return far || flick ? (dx < 0 ? 1 : -1) : 0;
}

export class StrokeArbiter {
  private p: (StrokePoint & { t: number; offers: Offers }) | null = null;
  private by: Taker | null = null;
  private timers: unknown[] = [];
  private pressing = false;
  /** fingers on the glass */
  private down_ = new Set<number>();
  /** pointers taken: still nobody else's until the lift has been heard by everyone (forget) */
  private taken = new Set<number>();

  constructor(private d: StrokeDeps) {}

  /** This pointer's stroke was taken here: no tap, no swipe of anything else. */
  owns(id: number): boolean {
    return this.taken.has(id);
  }

  /** A stroke that is on now, by what took it. */
  get active(): Taker | null {
    return this.by;
  }

  /** The finger may still turn out to be ours: the browser should not start a scroll with it (`dx`, `dy` so far). */
  wants(dx: number, dy: number): boolean {
    if (this.by) return true;
    const o = this.p?.offers;
    return !!o && ((o.menu && dy > 0 && dy > Math.abs(dx)) || (o.swipe && Math.abs(dx) > Math.abs(dy)));
  }

  down(e: StrokePoint, offers: Offers): void {
    // (a lift that was lost: the same finger down again)
    this.down_.delete(e.id);
    if (this.down_.size) {
      this.down_.add(e.id);
      return this.cancel();
    }
    this.down_.add(e.id);
    this.reset();
    this.taken.delete(e.id);
    if (!offers.menu && !offers.swipe && !offers.lift) return;
    this.p = { ...e, t: this.d.now(), offers };
    if (!offers.lift) return;
    this.timers = [
      this.d.setTimer(() => { this.pressing = true; this.d.press(true); }, LIFT_SHOW_MS),
      this.d.setTimer(() => this.take('lift', this.p!), LIFT_MS),
    ];
  }

  move(e: StrokePoint): void {
    const p = this.p;
    if (!p || e.id !== p.id) return;
    if (this.by) return this.d.move(this.at(e));
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    if (Math.hypot(dx, dy) < DECIDE_PX) return;
    if (p.offers.menu && dy > Math.abs(dx)) return this.take('menu', e);
    if (p.offers.swipe && Math.abs(dx) > Math.abs(dy)) return this.take('swipe', e);
    // a scroll, or a stroke for somebody else
    this.reset();
  }

  up(e: StrokePoint): void {
    this.down_.delete(e.id);
    const p = this.p;
    if (!p || e.id !== p.id) return;
    const m = this.by ? this.at(e) : null;
    this.reset();
    if (m) this.d.end(m);
  }

  /** The browser took the pointer, or the page went away. */
  lost(id: number): void {
    this.down_.delete(id);
    if (this.p?.id === id) this.cancel();
  }

  /** The stroke is over with nothing done. */
  cancel(): void {
    const by = this.by;
    this.reset();
    if (by) this.d.drop(by);
  }

  /** Everybody heard the lift. */
  forget(id: number): void {
    this.taken.delete(id);
  }

  /** The tab was hidden or the page restarted its touches: no finger is down any more. */
  clear(): void {
    this.down_.clear();
    this.cancel();
  }

  private at(e: StrokePoint): StrokeMove {
    const p = this.p!;
    return { by: this.by!, x: e.x, y: e.y, dx: e.x - p.x, dy: e.y - p.y, ms: this.d.now() - p.t };
  }

  private take(by: Taker, e: StrokePoint): void {
    const p = this.p;
    if (!p) return;
    this.unpress();
    this.by = by;
    if (this.d.take(this.at(e))) {
      this.taken.add(p.id);
      return;
    }
    this.by = null;
    this.p = null;
  }

  private unpress(): void {
    for (const t of this.timers) this.d.clearTimer(t);
    this.timers = [];
    if (!this.pressing) return;
    this.pressing = false;
    this.d.press(false);
  }

  private reset(): void {
    this.unpress();
    this.p = null;
    this.by = null;
  }
}
