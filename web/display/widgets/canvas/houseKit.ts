// What the household cards share (moon.ts, wifi.ts, bins.ts, note.ts, shifts.ts, timetable.ts): the adapter around
// "draw this HTML, then fit it", and the fitting. Their type size is worked out from the box (every size in the CSS is
// in em of it, styles-house.css), so a card is as large as its box allows and never cut: what does not fit at a size
// that reads from the sofa is left out, the least important first.
import type { BigView } from '../../cardSheetCore';
import { calTouchWakes } from '../../calTouch';
import { esc, setHTML } from '../../dom';
import { isTap } from '../../taps';
import type { AdapterBox, AdapterEnv, CanvasAdapter, CanvasTopic } from './types';

/** The card's own "Tamaño del texto". */
const scaleOf = (env: AdapterEnv) => Number(env.item().style?.scale) || 1;

/** Something of `el` does not fit: the element itself, or (`whole`) a [data-whole] text in it that is cut. */
export function over(el: HTMLElement, whole = true): boolean {
  if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true;
  if (whole) for (const w of Array.from(el.querySelectorAll<HTMLElement>('[data-whole]'))) if (w.scrollWidth > w.clientWidth + 1 || w.scrollHeight > w.clientHeight + 2) return true;
  return false;
}

export interface FitOpts {
  /** the smallest and the largest type, in rem */
  lo: number;
  hi: number;
  /** rows to leave out, the first to go first, while the type would be under `want` rem */
  drop?: () => HTMLElement | null | undefined;
  want?: number;
  /** from this size down (rem) a [data-whole] text may be cut short with … instead of making the type smaller */
  soft?: number;
  /** after each row left out */
  dropped?: () => void;
}

/** The largest type size at which `el` fits, leaving rows out first when it would be too small to read. In px. */
export function fitType(el: HTMLElement, env: AdapterEnv, rem: number, o: FitOpts): number {
  const k = scaleOf(env);
  const set = (px: number) => {
    el.style.fontSize = `${px.toFixed(2)}px`;
  };
  const lo = o.lo * rem * Math.min(1, k);
  const hi = Math.max(lo, o.hi * rem * k);
  const soft = (o.soft ?? 0) * rem * Math.min(1, k);
  const past = (px: number) => over(el, px > soft + 0.01);
  for (const x of Array.from(el.querySelectorAll('.fit-hide'))) x.classList.remove('fit-hide');
  o.dropped?.();
  if (o.drop) {
    const px = Math.max(lo, Math.min(hi, (o.want ?? o.lo) * rem * k));
    set(px);
    for (let i = 0; i < 80 && past(px); i++) {
      const row = o.drop();
      if (!row) break;
      row.classList.add('fit-hide');
      o.dropped?.();
    }
  }
  set(hi);
  if (!past(hi)) return hi;
  let a = lo;
  let b = hi;
  for (let i = 0; i < 7; i++) {
    const m = (a + b) / 2;
    set(m);
    if (past(m)) b = m;
    else a = m;
  }
  set(a);
  return a;
}

/** Rows of `sel` in `el` still shown. */
export const shownRows = (el: ParentNode, sel: string) => Array.from(el.querySelectorAll<HTMLElement>(`${sel}:not(.fit-hide)`));

/** One line in the middle of a card with nothing to show yet: what is missing and where it is set. */
export const hint = (emoji: string, text: string) => `<div class="hs hs-hint"><div class="hs-mid"><i class="hs-em">${esc(emoji)}</i><b>${esc(text)}</b></div></div>`;

export interface HouseCard {
  cls: string;
  /** the card for that box (every text escaped); '' = nothing yet, null = nothing to show (the card goes) */
  html(env: AdapterEnv, box: AdapterBox): string | null;
  /** fit it in the box; hints fit themselves */
  fit(root: HTMLElement, env: AdapterEnv, box: AdapterBox): void;
  topics?: CanvasTopic[];
  /** draw again every minute */
  minute?: boolean;
  /** a tap on the card */
  tap?(target: Element, env: AdapterEnv): void;
  /** after each draw: what the HTML cannot hold */
  drawn?(root: HTMLElement, env: AdapterEnv): void;
  big?(env: AdapterEnv): BigView | null;
}

export function houseCard(make: () => HouseCard): () => CanvasAdapter {
  return () => {
    const card = make();
    let env: AdapterEnv;
    let root: HTMLElement;
    let box: AdapterBox | null = null;
    let empty = false;
    const draw = () => {
      if (!box || !box.w || !box.h) return;
      const html = card.html(env, box);
      empty = html === null;
      if (setHTML(root, html ?? '')) card.drawn?.(root, env);
      const note = root.querySelector<HTMLElement>('.hs-hint');
      if (note) fitType(note, env, box.rem, { lo: 1.2, hi: 2.6 });
      else if (html) card.fit(root, env, box);
    };
    return {
      mount(r, e) {
        root = r;
        env = e;
        root.classList.add('cv-hs', ...card.cls.split(' '));
        if (card.tap) root.addEventListener('pointerup', (ev) => {
          // (the first tap on a dimmed screen only wakes it)
          if (ev.target instanceof Element && isTap(ev) && (ev.pointerType !== 'mouse' || ev.button === 0) && !calTouchWakes()) card.tap!(ev.target, env);
        });
      },
      update: draw,
      layout(b) {
        box = b;
        draw();
      },
      tick(t) {
        if (card.minute ? t.minuteChanged : t.dayChanged) draw();
      },
      data(topic) {
        if (topic === 'config' || card.topics?.includes(topic)) draw();
      },
      empty: () => empty,
      big: card.big ? () => card.big!(env) : undefined,
      destroy() {
        root.textContent = '';
      },
    };
  };
}
