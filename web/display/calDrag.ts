// Press and hold on a calendar of a touch screen that may change events (screen.touchMore.hold with touchEdit): an
// event is picked up and dropped on another day (month, week) or at another time (week, Today); an empty day or hour
// opens the form for a new event with that day and hour. What is under the finger is marked in boxes of their own over
// the page, so a calendar drawn again meanwhile changes nothing. An event Marco may not change says why and stays.
// The rules of who gets the stroke are in gestures.ts, the arithmetic in calDragCore.ts, the writing in eventEdit.ts.
import type { DisplayEventDetail } from '../shared/types';
import { diffDays, formatHM, monthName, weekdayName } from '../shared/i18n';
import { clampShift, hourOf, minuteAt, RAIL, weekShift } from './calDragCore';
import { chipColors } from './color';
import { ctx } from './ctx';
import { esc } from './dom';
import { add, eventDetail, mayEditEvents, moveEvent } from './eventEdit';
import type { NEvent } from './eventModel';
import { setLiftSource } from './strokes';

/** A calendar on the screen: what its events are and what up and down means on it. */
export interface DragSurface {
  kind: 'month' | 'week' | 'today';
  events(): NEvent[];
  /** Today: its day and the hours of its line */
  day?: string;
  hours?: [number, number];
}
const surfaces = new WeakMap<Element, DragSurface>();
/** `root` can be picked from (or no longer: null). Called on every draw. */
export function dragSurface(root: HTMLElement, s: DragSurface | null): void {
  root.classList.toggle('dg-area', !!s);
  if (s) surfaces.set(root, s);
  else surfaces.delete(root);
}

interface Drag {
  s: DragSurface;
  root: HTMLElement;
  /** the event picked up; null: an empty place */
  e: NEvent | null;
  el: HTMLElement | null;
  x: number;
  y: number;
  /** the day it was picked up on */
  from: string;
  detail: Promise<DisplayEventDetail> | null;
  /** where it would go now */
  day: string;
  min: number;
  inside: boolean;
}
let drag: Drag | null = null;
let ghost: HTMLElement | null = null;
let target: HTMLElement | null = null;
let say: (text: string) => void = () => undefined;

const box = (cls: string): HTMLElement => {
  const el = document.createElement('div');
  el.className = cls;
  el.setAttribute('aria-hidden', 'true');
  document.body.appendChild(el);
  return el;
};

/** The day under the finger on a month or week grid, with its column's box. */
function dayAt(root: HTMLElement, x: number, y: number): { key: string; r: DOMRect } | null {
  for (const c of Array.from(root.querySelectorAll<HTMLElement>('.cell[data-tday]'))) {
    const r = c.getBoundingClientRect();
    if (x >= r.left && x < r.right && y >= r.top && y < r.bottom) return { key: c.dataset.tday!, r };
  }
  return null;
}

const hm = (m: number): string => {
  const { format24, showAmPm } = ctx.cfg.datetime;
  return formatHM(Math.floor(m / 60) % 24, m % 60, format24, showAmPm);
};
const shortDay = (key: string): string => `${weekdayName(ctx.lang, key, 'short')} ${+key.slice(8)} ${monthName(ctx.lang, +key.slice(5, 7), 'short')}`;
/** Minutes of the day an event starts at, in the household's zone. */
function startMin(e: NEvent): number {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: ctx.tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(e.startMs).split(':');
  return Number(p[0]) * 60 + Number(p[1]);
}

function why(e: NEvent): string {
  if (e.ev.kind === 'birthdays') return 'dragBirthday';
  if (e.airbnb) return 'dragStay';
  return e.ev.kind === 'holidays' ? 'dragHoliday' : 'dragReadOnly';
}

function mark(r: { left: number; top: number; width: number; height: number }): void {
  target ??= box('dg-target');
  Object.assign(target.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
}

/** The hours over the day of the week view, for a new event. */
let rail: HTMLElement | null = null;
function showRail(day: string, r: DOMRect): void {
  if (rail?.dataset.day === day) return;
  rail?.remove();
  rail = box('dg-rail');
  rail.dataset.day = day;
  Object.assign(rail.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` });
  const [a, b] = RAIL;
  const every = r.height / (b - a) < 26 ? 4 : r.height / (b - a) < 44 ? 2 : 1;
  rail.innerHTML = Array.from({ length: Math.floor((b - a) / every) }, (_, i) => a + i * every).map((h) => `<i style="top:${((h - a) / (b - a)) * 100}%">${esc(hm(h * 60))}</i>`).join('');
}

function draw(x: number, y: number): void {
  const d = drag;
  if (!d) return;
  let label = '';
  d.inside = true;
  if (d.s.kind === 'today') {
    const line = d.root.querySelector<HTMLElement>('.td-evs')!.getBoundingClientRect();
    const hours = d.s.hours!;
    const px = line.height / ((hours[1] - hours[0]) * 60);
    if (d.e) {
      d.min = clampShift(startMin(d.e), Math.round((y - d.y) / px / 15) * 15);
      const at = startMin(d.e) + d.min;
      mark({ left: line.left, top: line.top + (at - hours[0] * 60) * px, width: line.width, height: Math.max(26, Math.min(180, (d.e.endMs - d.e.startMs) / 60000) * px) });
      label = hm(at);
    } else {
      d.min = minuteAt(y - line.top, line.height, hours, 30);
      mark({ left: line.left, top: line.top + (d.min - hours[0] * 60) * px, width: line.width, height: 60 * px });
      label = hm(d.min);
    }
    d.inside = x >= line.left - 60 && x <= line.right + 60 && y >= line.top - 60 && y <= line.bottom + 60;
  } else {
    const at = dayAt(d.root, x, y);
    d.inside = !!at;
    if (at) {
      d.day = at.key;
      label = shortDay(at.key);
      if (d.s.kind === 'month') mark(at.r);
      else if (d.e) {
        mark(at.r);
        if (d.e.timed) {
          d.min = clampShift(startMin(d.e), weekShift(y - d.y));
          label += ` · ${hm(startMin(d.e) + d.min)}`;
        }
      } else {
        showRail(at.key, at.r);
        d.min = minuteAt(y - at.r.top, at.r.height, RAIL, 30);
        const px = at.r.height / ((RAIL[1] - RAIL[0]) * 60);
        mark({ left: at.r.left, top: at.r.top + (d.min - RAIL[0] * 60) * px, width: at.r.width, height: Math.max(24, 60 * px) });
        label += ` · ${hm(d.min)}`;
      }
    }
  }
  target?.classList.toggle('is-out', !d.inside);
  rail?.classList.toggle('is-out', !d.inside);
  if (!ghost) return;
  ghost.querySelector('.dg-when')!.textContent = d.inside ? label : ctx.t('dragBack');
  // over the finger, inside the screen
  const w = ghost.offsetWidth, h = ghost.offsetHeight;
  const gy = y - h - 34 < 6 ? y + 40 : y - h - 34;
  ghost.style.transform = `translate3d(${Math.round(Math.min(innerWidth - w - 6, Math.max(6, x - w / 2)))}px, ${Math.round(gy)}px, 0)`;
}

function clear(): void {
  for (const el of [ghost, target, rail]) el?.remove();
  ghost = target = rail = null;
  document.documentElement.classList.remove('is-dragging');
}

const surfaceOf = (el: Element): { root: HTMLElement; s: DragSurface } | null => {
  const root = el.closest<HTMLElement>('.dg-area');
  const s = root && surfaces.get(root);
  return s ? { root, s } : null;
};
const eventAt = (el: Element, s: DragSurface): { el: HTMLElement; e: NEvent } | null => {
  const hit = el.closest<HTMLElement>('[data-eid]');
  const e = hit && s.events().find((x) => x.id === hit.dataset.eid);
  return e ? { el: hit, e } : null;
};
const emptyAt = (el: Element, s: DragSurface): boolean => (s.kind === 'today' ? !!el.closest('.td-line') : !!el.closest('.cal-weeks [data-tday]'));

export function initCalDrag(o: { say(text: string): void }): void {
  say = o.say;
  setLiftSource({
    offers(el) {
      if (!mayEditEvents()) return false;
      const at = surfaceOf(el);
      return !!at && (!!eventAt(el, at.s) || emptyAt(el, at.s));
    },
    start(el, x, y) {
      const at = surfaceOf(el);
      if (!at || !mayEditEvents()) return false;
      const { root, s } = at;
      const hit = eventAt(el, s);
      const from = s.kind === 'today' ? s.day! : dayAt(root, x, y)?.key ?? hit?.e.startKey ?? '';
      if (hit && !hit.e.ev.edit) {
        say(ctx.t(why(hit.e)));
        // (the stroke is used up: lifting the finger opens nothing)
        return true;
      }
      if (!hit && !emptyAt(el, s)) return false;
      // Today: an all-day event has no hour to move to
      if (hit && s.kind === 'today' && (!hit.e.timed || !hit.el.closest('.td-evs'))) {
        say(ctx.t('dragNoHour'));
        return true;
      }
      const e = hit?.e ?? null;
      const detail = e ? eventDetail(e) : null;
      detail?.catch(() => undefined);
      drag = { s, root, e, el: hit?.el ?? null, x, y, from, detail, day: from, min: 0, inside: true };
      ghost = box(`dg-ghost${e ? '' : ' is-new'}`);
      ghost.innerHTML = `${e ? `<span class="dg-t">${e.emoji ? `<span class="em">${esc(e.emoji)}</span>` : ''}${esc(e.title)}</span>` : `<span class="dg-t"><b aria-hidden="true">+</b>${esc(ctx.t('eeAdd'))}</span>`}<span class="dg-when"></span>`;
      if (e) ghost.style.setProperty('--c', chipColors(e.color).base);
      drag.el?.classList.add('is-lifted');
      document.documentElement.classList.add('is-dragging');
      try {
        navigator.vibrate?.(12);
      } catch { /* not allowed here */ }
      draw(x, y);
      return true;
    },
    move: draw,
    drop(x, y) {
      const d = drag;
      if (!d) return;
      draw(x, y);
      drag = null;
      const back = () => {
        clear();
        d.el?.classList.remove('is-lifted');
      };
      if (!d.inside) return back();
      if (!d.e) {
        back();
        // a month says the day; the hours come from the form, as always
        add(d.day, d.s.kind === 'month' ? undefined : hourOf(d.min));
        return;
      }
      const days = d.s.kind === 'today' ? 0 : diffDays(d.from, d.day);
      if (!days && !d.min) return back();
      // it stays where it was dropped until the calendars show it there
      ghost?.classList.add('is-dropped');
      const t = setTimeout(back, 60_000);
      void moveEvent(d.e, days, d.min, d.detail!, () => {
        clearTimeout(t);
        if (!drag) back();
        else d.el?.classList.remove('is-lifted');
      });
    },
    cancel() {
      drag?.el?.classList.remove('is-lifted');
      drag = null;
      clear();
    },
  });
}
