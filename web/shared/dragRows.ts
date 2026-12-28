// Dragging the rows of a list by their handle, with a mouse or a finger (the admin's menu, the household's lists). While
// a row is held nothing changes: the others slide out of its way, and the order changes on the drop.
import type { RefObject } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';

interface Drag {
  /** the rows as they were when it was taken: the list may change meanwhile */
  ids: string[];
  from: number;
  to: number;
  dy: number;
  /** what the others move to make room */
  step: number;
}

/**
 * `list`: the element of the rows, each with its id in data-row and `style={{ transform: shift(id) }}`; its handle calls
 * `onDown` (and has `touch-action: none`). `onMove` gets the places in `ids`, the rows as they were at the start.
 * Escape leaves everything as it was.
 */
export function useDragRows(list: RefObject<HTMLElement | null>, onMove: (from: number, to: number, ids: string[]) => void) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const live = useRef(onMove);
  live.current = onMove;
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  const onDown = (e: PointerEvent, id: string) => {
    if (e.button !== 0 || !list.current || stop.current) return;
    const els = [...list.current.querySelectorAll<HTMLElement>('[data-row]')];
    const ids = els.map((el) => el.dataset.row!);
    const from = ids.indexOf(id);
    if (from < 0) return;
    e.preventDefault();
    const mids = els.map((el) => el.offsetTop + el.offsetHeight / 2);
    const gap = els.length > 1 ? els[1].offsetTop - els[0].offsetTop - els[0].offsetHeight : 0;
    const step = els[from].offsetHeight + gap;
    const start = e.clientY + window.scrollY;
    let y = e.clientY;
    let to = from;
    let raf = 0;
    const place = () => {
      const dy = y + window.scrollY - start;
      to = mids.filter((m, k) => k !== from && m < mids[from] + dy + (k > from ? step / 2 : -step / 2)).length;
      setDrag({ ids, from, to, dy, step });
    };
    const roll = () => {
      const by = y < 110 ? -9 : y > window.innerHeight - 90 ? 9 : 0;
      if (by) {
        window.scrollBy(0, by);
        place();
      }
      raf = requestAnimationFrame(roll);
    };
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== e.pointerId) return;
      y = ev.clientY;
      place();
    };
    const end = (drop: boolean) => {
      stop.current = null;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', key, true);
      setDrag(null);
      if (drop && to !== from) live.current(from, to, ids);
    };
    const up = (ev: PointerEvent) => ev.pointerId === e.pointerId && end(true);
    const cancel = (ev: PointerEvent) => ev.pointerId === e.pointerId && end(false);
    const key = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      ev.preventDefault();
      end(false);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    stop.current = () => end(false);
    raf = requestAnimationFrame(roll);
    place();
  };
  const shift = (id: string): string | undefined => {
    if (!drag) return undefined;
    const { ids, from, to, dy, step } = drag;
    const i = ids.indexOf(id);
    const by = i < 0 ? 0 : i === from ? dy : i > from && i <= to ? -step : i < from && i >= to ? step : 0;
    return by ? `translateY(${by}px)` : undefined;
  };
  return { /** the id of the row being dragged */ held: drag ? drag.ids[drag.from] : '', onDown, shift };
}
