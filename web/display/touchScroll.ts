// Lists that scroll on a touch screen (#51): instead of dropping the rows that do not fit (and showing "+N more"), a
// list with touch on keeps them all and moves with a finger, faded at the end that has more. While a list is away
// from its top the carousel holds the screen, and after the idle time (calTouch.ts) every list goes back to its top.
// Up and down only: a sideways swipe still steps the carousel.
import { calTouchJoin, changed } from './calTouch';

/** Lists that were made to scroll, so the idle rule can take them back to the top. */
const lists = new Set<HTMLElement>();
const tops = new WeakMap<HTMLElement, number>();
/** Where a list drawn again as a new element was (its key: the view and the column). */
const keyed = new Map<string, number>();
let joined = false;

/** The fade at an end of a list that scrolls: there is more that way. */
export function markEnds(box: HTMLElement): void {
  const on = box.classList.contains('t-scroll');
  box.classList.toggle('t-more-up', on && box.scrollTop > 2);
  box.classList.toggle('t-more-down', on && box.scrollTop + box.clientHeight < box.scrollHeight - 2);
}

function onScroll(e: Event): void {
  const box = e.currentTarget as HTMLElement;
  tops.set(box, box.scrollTop);
  if (box.dataset.tsKey) keyed.set(box.dataset.tsKey, box.scrollTop);
  markEnds(box);
  changed();
}

function join(): void {
  if (joined) return;
  joined = true;
  calTouchJoin({
    away: () => {
      for (const b of Array.from(lists)) {
        if (!b.isConnected) lists.delete(b);
        else if (b.classList.contains('t-scroll') && b.scrollTop > 2) return true;
      }
      return false;
    },
    home: () => {
      keyed.clear();
      for (const b of Array.from(lists)) {
        if (!b.isConnected) {
          lists.delete(b);
          continue;
        }
        b.scrollTop = 0;
        tops.set(b, 0);
        markEnds(b);
      }
    },
  });
}

/**
 * `box` scrolls (`on`) or goes back to how it was (it fits its rows again). Returns `on`: the caller keeps every row
 * when true. A list drawn again keeps where it was scrolled to; `key` names a list that is drawn again as a new
 * element (a column of a view), so the new one takes the place of the old.
 */
export function touchScroll(box: HTMLElement, on: boolean, key?: string): boolean {
  if (!on) {
    if (box.classList.contains('t-scroll')) {
      box.classList.remove('t-scroll', 't-more-up', 't-more-down');
      box.removeEventListener('scroll', onScroll);
      box.scrollTop = 0;
      lists.delete(box);
      changed();
    }
    return false;
  }
  if (!box.classList.contains('t-scroll')) {
    box.classList.add('t-scroll');
    box.addEventListener('scroll', onScroll, { passive: true });
  }
  lists.add(box);
  join();
  if (key) box.dataset.tsKey = key;
  const top = tops.get(box) ?? (key ? keyed.get(key) : undefined);
  if (top !== undefined && Math.abs(box.scrollTop - top) > 1) box.scrollTop = top;
  markEnds(box);
  return true;
}
