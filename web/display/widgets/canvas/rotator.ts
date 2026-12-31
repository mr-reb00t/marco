// "Rotativa" (kind 'rotator'): one slot that shows its cards one after another, every `everySec` seconds, with a soft
// crossfade, the new card sliding in from the right or a cut ("Transición", #21), and small dots that say which card
// is on. Only lite mode, the screen's "Ahorro" (canvas.perf 'low') and reduced motion make it a cut: a slow device
// keeps the fade and the slide (opacity and transform, on the compositor).
// The controller (widgets/canvas.ts) makes one slide per card, each a card body with the card's own adapter, and
// fits every slide to the box (the hidden ones too, so a card is ready when its turn comes); this adapter only picks
// the slide on show. A card with nothing to show (.is-empty) or whose own condition is off (.is-cond-off) is skipped,
// at once when that changes; with one card left it stays on it, with no dots. A group of cards (#19) is one slide
// like a card (the controller lays its cards out in it); a small Rotativa among a group's cards is a cell of that slide
// with this same adapter on it (its own slides, timer and dots). No touch is needed.
// On a touch screen (screen.touch, #59) a Rotativa can also be swiped: a finger (or a mouse) moving sideways drags the
// card with the next or previous one beside it, and past a short distance (or a quick flick) it goes there; a tap on
// a dot goes to that card. Up and down stays a scroll (touch-action: pan-y, and the direction decides). A swipe holds
// the timer for the touch idle time (calTouch.ts touchIdleMs), then it carries on; "Cambiar solo al deslizar"
// (props.swipeOnly) has no timer at all there. Without touch nothing of this is on, and swipeOnly keeps the timer.
// A card or group with `hold` (#85, "Mostrar al momento y mantener mientras se cumpla") comes on as soon as its condition
// holds and stays while it does: the turns go on only among the cards that hold now, and after the last one the
// Rotativa goes back to the card it left. A swipe or a dot still goes anywhere, for the touch idle time; the card the
// admin's editor holds wins, and in its preview (no conditions there) nothing is held.
// The first touch on a dimmed screen only wakes it; reduced motion and Ahorro switch without the finger following.
import type { DisplayCanvasItem } from '../../../shared/types';
import { ROTATOR_EVERY_DEFAULT, ROTATOR_EVERY_MAX, ROTATOR_EVERY_MIN, ROTATOR_TRANSITIONS } from '../../../../server/core/canvasCore.js';
import type { AdapterEnv, CanvasAdapter } from './types';
import { calTouchOn, calTouchWakes, touchIdleMs } from '../../calTouch';
import { isTap } from '../../taps';
import { isPreview } from '../../identity';
import { strokeOwner } from '../../nav';
import { lessMotion } from '../../legible';

/** The card the admin's editor is changing, by Rotativa id: shown and held while it is edited (main.ts). */
export const rotatorPins = new Map<string, string>();

/** The pointers a Rotativa is swiping now: the carousel's own swipe (main.ts) leaves those strokes alone. */
const taking = new Set<number>();
/**
 * Pointers of a stroke a Rotativa took and that was destroyed before the finger lifted (a new config): still not the
 * carousel's, until their pointerup or pointercancel (or a while, if that is lost).
 */
const orphans = new Map<number, ReturnType<typeof setTimeout>>();
export const rotatorTakes = (pointerId: number): boolean => taking.has(pointerId) || orphans.has(pointerId);
const forget = (id: number): void => {
  const t = orphans.get(id);
  if (t === undefined) return;
  clearTimeout(t);
  orphans.delete(id);
};
if (typeof document !== 'undefined') {
  // (bubble phase: after main.ts's capture listener has asked rotatorTakes)
  for (const type of ['pointerup', 'pointercancel'] as const) document.addEventListener(type, (e) => forget(e.pointerId), { passive: true });
}

/** A stroke that starts on these is not a swipe of the Rotativa. */
const NO_SWIPE = '[data-slide], input, select, textarea, #cal-sheet, .cv-rot-dots';
/** How far (px) a pointer moves before the direction decides: sideways is a swipe, up or down a scroll. */
const DECIDE_PX = 12;
/**
 * As it opens, a Rotativa with a `hold` card shows none until the server has said whether that card's condition holds,
 * this long (ms) at most: else another card would be seen for a moment before it.
 */
const HOLD_WAIT_MS = 3000;
/** The settle after the finger lifts (ms; the CSS transition of .is-settle). */
const SETTLE_MS = 260;

interface Drag {
  id: number;
  x: number;
  y: number;
  t: number;
  /** the direction decided: sideways (the Rotativa took the stroke) */
  on: boolean;
  /** the slides follow the finger (not with reduced motion or Ahorro) */
  follow: boolean;
  /** this stroke only woke a dimmed screen: it changes nothing */
  dead: boolean;
  /** it went down while the slides still settled: as a tap it only stopped them */
  stops: boolean;
}

/** What the Rotativa reads of a card (or group) for `hold`. */
interface HeldCard {
  id: string;
  hold?: boolean;
  when?: { src: 'ha' | 'value' };
  props?: { showWhen?: unknown };
}

class Rotator implements CanvasAdapter {
  private root!: HTMLElement;
  private env!: AdapterEnv;
  private dots!: HTMLElement;
  /** the id of the card on show */
  private cur = '';
  /** when it came on (ms) */
  private since = 0;
  /** when the Rotativa was made (ms) */
  private born = Date.now();
  /** the card that was on before it (slides out while the new one slides in), '' before the first change */
  private out = '';
  /** the cards with `hold` whose condition held at the last look, and the card they took the place of */
  private held: string[] = [];
  private back = '';
  /** a swipe holds the timer until then (ms) */
  private holdUntil = 0;
  /** the finger (or mouse) on the Rotativa, null when none */
  private drag: Drag | null = null;
  /** the slides settling after a swipe (a timer), 0 when they are not */
  private settling: ReturnType<typeof setTimeout> | 0 = 0;
  private settled: (() => void) | null = null;
  /** when the last stroke the Rotativa took ended (ms): the click a browser sends after it is eaten */
  private tookAt = 0;

  mount(root: HTMLElement, env: AdapterEnv): void {
    this.root = root;
    this.env = env;
    root.classList.add('cv-rot');
    this.dots = document.createElement('div');
    this.dots.className = 'cv-rot-dots';
    this.dots.setAttribute('aria-hidden', 'true');
    root.appendChild(this.dots);
    root.addEventListener('pointerdown', this.onDown);
    root.addEventListener('pointermove', this.onMove);
    root.addEventListener('pointerup', this.onUp);
    root.addEventListener('pointerup', this.onUpFirst, true);
    root.addEventListener('pointercancel', this.onCancel);
    // a stroke the Rotativa took is no click on what it started on
    root.addEventListener('click', this.onClick, true);
    this.dots.addEventListener('pointerup', this.onDot);
    this.update();
  }

  private props(): { everySec: number; dots: boolean; transition: 'fade' | 'slide' | 'none'; swipeOnly: boolean } {
    const p = this.env.item().props as { everySec?: unknown; dots?: unknown; transition?: unknown; swipeOnly?: unknown };
    const n = Number(p.everySec);
    const tr = ROTATOR_TRANSITIONS.find((x) => x === p.transition) ?? 'fade';
    return { everySec: Number.isFinite(n) ? Math.min(ROTATOR_EVERY_MAX, Math.max(ROTATOR_EVERY_MIN, n)) : ROTATOR_EVERY_DEFAULT, dots: p.dots !== false, transition: tr, swipeOnly: p.swipeOnly === true };
  }

  /** Touch is on for this screen (screen.touch). */
  private touch(): boolean {
    return calTouchOn(this.env.cfg());
  }

  /** It can be swiped now: touch on, more than one card to show, and not held by the admin's editor. */
  private swipes(): boolean {
    return this.touch() && this.live().length > 1 && !rotatorPins.has(this.env.item().id);
  }

  private all(): HTMLElement[] {
    return Array.from(this.root.children).filter((el): el is HTMLElement => el instanceof HTMLElement && el.classList.contains('cv-rot-slide'));
  }

  /** The slides that have something to show (all of them while none has: the Rotativa is then hidden anyway). */
  private live(): HTMLElement[] {
    const all = this.all();
    const some = all.filter((el) => !el.classList.contains('is-empty') && !el.classList.contains('is-cond-off'));
    return some.length ? some : all;
  }

  private cards(): HeldCard[] {
    return (this.env.item().props as { cards?: HeldCard[] }).cards ?? [];
  }

  /** It just opened and whether a `hold` card's condition holds is not known yet (HOLD_WAIT_MS). */
  private unknown(): boolean {
    if (this.cur || isPreview || Date.now() - this.born >= HOLD_WAIT_MS) return false;
    const { ha, values } = this.env;
    return this.cards().some((c) => c.hold && ((c.when?.src === 'value' && !values.ready()) || ((c.when?.src === 'ha' || !!c.props?.showWhen) && ha.conn() === null)));
  }

  /** The slides of the cards with `hold` whose condition holds now. */
  private holding(live: HTMLElement[]): HTMLElement[] {
    const cards = this.cards();
    if (isPreview || !cards.some((c) => c.hold)) return [];
    // (with nothing to show at all, live() is every slide)
    return live.filter((el) => !el.classList.contains('is-empty') && !el.classList.contains('is-cond-off') && cards.some((c) => c.hold && c.id === el.dataset.card));
  }

  /** A card with `hold` whose condition turned on since the last look: that one, at once (not under a finger). */
  private arrive(live: HTMLElement[]): void {
    const now = this.holding(live);
    if ((!now.length && !this.held.length) || this.drag?.on || this.settling) return;
    const fresh = now.find((el) => !this.held.includes(el.dataset.card ?? ''));
    if (fresh) {
      if (!this.held.length) this.back = this.cur;
      this.holdUntil = 0;
      this.show(fresh);
    }
    this.held = now.map((el) => el.dataset.card ?? '');
  }

  /** The card of slide `el` comes on (drawn by the caller). */
  private show(el: HTMLElement | undefined): void {
    this.since = Date.now();
    const id = el?.dataset.card ?? '';
    if (id === this.cur) return;
    if (this.cur) this.out = this.cur;
    this.cur = id;
  }

  update(): void {
    this.slides();
  }

  slides(): void {
    const live = this.live();
    if (this.unknown()) return this.draw(live);
    const pin = rotatorPins.get(this.env.item().id);
    if (pin && live.some((el) => el.dataset.card === pin)) this.cur = pin;
    // the card on show went away, became empty or its condition went off
    const gone = !live.some((el) => el.dataset.card === this.cur);
    if (gone) this.unDrag();
    if (!pin) this.arrive(live);
    // another one, at once: one that holds, the one that was on before those came, or the first
    if (gone && !live.some((el) => el.dataset.card === this.cur)) this.show(this.holding(live)[0] ?? live.find((el) => el.dataset.card === this.back) ?? live[0]);
    if (!this.held.length) this.back = '';
    this.draw(live);
  }

  tick(): void {
    const live = this.live();
    if (rotatorPins.has(this.env.item().id)) return this.slides();
    if (live.length < 2 || !this.cur) return this.slides();
    // a finger on it, or the slides still settling: not now
    if (this.drag?.on || this.settling) return;
    // touch turned on or off (a new config): the swipe comes or goes
    if (this.root.classList.contains('is-swipe') !== this.swipes()) this.draw(live);
    const held = this.holding(live);
    // (a condition that turned on under a finger)
    if (held.some((el) => !this.held.includes(el.dataset.card ?? ''))) return this.slides();
    const { everySec, swipeOnly } = this.props();
    const touch = this.touch();
    const now = Date.now();
    // a swipe holds the timer for the touch idle time
    if (touch && now < this.holdUntil) return;
    // the turns: among the cards that hold now, or all of them
    const turns = held.length ? held : live;
    const i = turns.findIndex((el) => el.dataset.card === this.cur);
    if (i >= 0) {
      // "Cambiar solo al deslizar" on a touch screen: no timer (without touch it keeps one, so it never sticks)
      if (turns.length < 2 || (swipeOnly && touch && !held.length) || now - this.since < everySec * 1000) return;
    }
    this.show(turns[(i + 1) % turns.length]);
    this.draw(live);
  }

  private draw(live: HTMLElement[]): void {
    const { dots, transition } = this.props();
    const still = transition === 'none' || this.env.calm() || lessMotion();
    const slide = transition === 'slide' && !still;
    this.root.classList.toggle('no-motion', still);
    this.root.classList.toggle('tr-slide', slide);
    const swipes = this.swipes();
    this.root.classList.toggle('is-swipe', swipes);
    if (!swipes && this.drag) this.unDrag();
    let turned = false;
    for (const el of this.all()) {
      const on = el.dataset.card === this.cur;
      if (on !== el.classList.contains('is-on')) {
        el.classList.toggle('is-on', on);
        turned = true;
      }
      // (the slide: the card coming in and the one going out move together; none at the first card)
      el.classList.toggle('is-in', on && slide && !!this.out && this.out !== this.cur);
      el.classList.toggle('is-out', !on && slide && el.dataset.card === this.out);
    }
    if (turned) this.env.turned();
    const show = dots && live.length > 1;
    this.root.classList.toggle('has-dots', show);
    this.dots.hidden = !show;
    if (!show) return;
    if (this.dots.childElementCount !== live.length) this.dots.replaceChildren(...live.map(() => document.createElement('i')));
    live.forEach((el, i) => {
      const d = this.dots.children[i] as HTMLElement;
      d.dataset.card = el.dataset.card ?? '';
      d.classList.toggle('is-on', el.dataset.card === this.cur);
    });
  }

  // ---------------------------------------------------------------------------------------------- swipe (#59)

  /** The slide on show, and the one beside it in direction `dir` (1: the next, -1: the one before), round. */
  private pair(dir: 1 | -1): { cur: HTMLElement | null; next: HTMLElement | null } {
    const live = this.live();
    const i = live.findIndex((el) => el.dataset.card === this.cur);
    if (i < 0 || live.length < 2) return { cur: live[i] ?? null, next: null };
    return { cur: live[i], next: live[(i + dir + live.length) % live.length] };
  }

  /** The Rotativa's width on the screen (px, as pointer events count them). */
  private width(): number {
    return this.root.getBoundingClientRect().width || 1;
  }

  /**
   * Put the slide on show at `dx` px and the one beside it in direction `dir` next to it (where the finger has them, or
   * where they settle). In percent of the slide's own width, which is the Rotativa's on the screen: a slide is drawn
   * with a CSS zoom (its fit), so px in its transform would be zoomed too.
   */
  private place(dx: number, dir: 1 | -1 = dx < 0 ? 1 : -1): void {
    const pct = (dx / this.width()) * 100;
    const { cur, next } = this.pair(dir);
    for (const el of this.all()) {
      if (el === cur || (el === next && next !== cur)) {
        el.style.opacity = '1';
        el.style.transform = `translate3d(${el === cur ? pct : pct + dir * 100}%, 0, 0)`;
      } else {
        el.style.opacity = '';
        el.style.transform = '';
      }
    }
  }

  /** Every slide back where the classes put it (the drag and the settle over). */
  private unplace(): void {
    for (const el of this.all()) {
      el.style.opacity = '';
      el.style.transform = '';
    }
  }

  /**
   * Every slide back where its classes put it, with no transition: the inline styles go while .is-drag still turns
   * the transitions off, the style is flushed, then .is-drag goes (else the card that went out would come back to the
   * middle and fade out over the new one).
   */
  private rest(): void {
    this.unplace();
    if (!this.root.classList.contains('is-drag') && !this.root.classList.contains('is-settle')) return;
    this.root.classList.add('is-drag');
    this.root.classList.remove('is-settle');
    void getComputedStyle(this.root.querySelector('.cv-rot-slide') ?? this.root).opacity;
    void this.root.offsetWidth;
    this.root.classList.remove('is-drag');
  }

  /** The finger is gone, or the card on show went away under it: back to rest at once. */
  private unDrag(): void {
    if (this.drag) taking.delete(this.drag.id);
    this.drag = null;
    this.finishSettle();
    this.rest();
  }

  private finishSettle(): void {
    if (!this.settling) return;
    clearTimeout(this.settling);
    this.settling = 0;
    const f = this.settled;
    this.settled = null;
    f?.();
  }

  /** Go to card `id` by a touch: the timer is held for the touch idle time. */
  private goTo(id: string, how: 'drag' | 'tap'): void {
    if (!id || id === this.cur) return;
    this.out = how === 'tap' ? this.cur : '';
    this.cur = id;
    this.since = Date.now();
    this.holdUntil = this.since + touchIdleMs();
    this.draw(this.live());
  }

  private onDown = (e: PointerEvent): void => {
    // (a stroke that never decided and whose lift was lost, a mouse let go outside: forgotten)
    if (this.drag?.on || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0) || !this.swipes()) return;
    this.drag = null;
    const t = e.target as Element | null;
    // a small Rotativa inside this one that swipes takes its own strokes; a slider, a field or a dot is not a swipe
    if (!t || t.closest('.cv-rot.is-swipe') !== this.root || t.closest(NO_SWIPE)) return;
    // a swipe that comes while the last one settles: that one ends where it was going
    const stops = !!this.settling;
    this.finishSettle();
    const follow = !this.env.calm() && !lessMotion();
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now(), on: false, follow, dead: false, stops };
  };

  private onMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    // a mouse whose button is up again (let go outside the Rotativa): the stroke is over
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      if (d.on) this.unDrag();
      else this.drag = null;
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.on) {
      // an event picked up here, or the quick menu: that stroke is not the Rotativa's
      if (strokeOwner.owns(d.id)) {
        this.drag = null;
        return;
      }
      if (Math.hypot(dx, dy) < DECIDE_PX) return;
      // up or down: a scroll, the Rotativa lets it go
      if (Math.abs(dx) <= Math.abs(dy)) {
        this.drag = null;
        return;
      }
      d.on = true;
      taking.add(d.id);
      try {
        this.root.setPointerCapture(d.id);
      } catch {
        /* the pointer is gone already */
      }
      // the first touch on a dimmed screen only wakes it: this stroke moves nothing
      if (calTouchWakes()) d.dead = true;
      if (d.follow && !d.dead) this.root.classList.add('is-drag');
    }
    if (d.follow && !d.dead) this.place(dx);
  };

  private onUp = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null;
    if (!d.on) return;
    // the stroke was the Rotativa's: no tap on a card under it (canvas.ts opens cards large on a pointerup)
    e.stopPropagation();
    taking.delete(d.id);
    this.tookAt = Date.now();
    if (d.dead) return;
    const dx = e.clientX - d.x;
    const w = this.width();
    const ms = Math.max(1, Date.now() - d.t);
    const far = Math.abs(dx) >= Math.max(24, Math.min(60, w * 0.2));
    const flick = Math.abs(dx) >= 20 && Math.abs(dx) / ms > 0.45;
    const dir: 1 | -1 = dx < 0 ? 1 : -1;
    const { next } = this.pair(dir);
    const to = (far || flick) && next ? next.dataset.card ?? '' : '';
    if (!d.follow) {
      if (to) this.goTo(to, 'tap');
      return;
    }
    // the slides glide to where they rest, then the classes take over with no transition for a frame
    this.root.classList.add('is-settle');
    this.place(dx, dir);
    void this.root.offsetWidth;
    // (the one beside goes to dx + dir * w: 0 when it comes in)
    this.place(to ? -dir * w : 0, dir);
    this.settled = () => {
      if (to) this.goTo(to, 'drag');
      this.rest();
    };
    this.settling = setTimeout(() => this.finishSettle(), SETTLE_MS);
  };

  /**
   * A tap that went down while the slides settled only stopped them: it is no tap on what was under it (picked when
   * it went down, so maybe a row of the card that was going out, on a slow device all the more). Before the cards
   * under it hear the lift (capture), and its click is eaten.
   */
  private onUpFirst = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id || d.on || !d.stops) return;
    this.drag = null;
    e.stopPropagation();
    this.tookAt = Date.now();
  };

  private onCancel = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.unDrag();
  };

  private onClick = (e: MouseEvent): void => {
    if (Date.now() - this.tookAt > 350) return;
    e.preventDefault();
    e.stopPropagation();
  };

  /** A tap on a dot: that card. */
  private onDot = (e: PointerEvent): void => {
    if (!this.swipes() || !isTap(e) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const dot = (e.target as Element | null)?.closest<HTMLElement>('.cv-rot-dots > i');
    if (!dot?.dataset.card) return;
    e.stopPropagation();
    if (dot.dataset.card === this.cur || calTouchWakes()) return;
    this.finishSettle();
    this.goTo(dot.dataset.card, 'tap');
  };

  destroy(): void {
    // a stroke it took goes on being nobody's until the finger lifts
    const id = this.drag?.on ? this.drag.id : null;
    if (id !== null) orphans.set(id, setTimeout(() => orphans.delete(id), 10_000));
    this.unDrag();
    this.root.removeEventListener('pointerdown', this.onDown);
    this.root.removeEventListener('pointermove', this.onMove);
    this.root.removeEventListener('pointerup', this.onUp);
    this.root.removeEventListener('pointerup', this.onUpFirst, true);
    this.root.removeEventListener('pointercancel', this.onCancel);
    this.root.removeEventListener('click', this.onClick, true);
    this.dots?.remove();
  }
}

export const ROTATOR_ADAPTERS: Record<string, (item: DisplayCanvasItem) => CanvasAdapter> = {
  rotator: () => new Rotator(),
};
