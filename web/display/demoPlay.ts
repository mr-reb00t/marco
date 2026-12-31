// A finger that uses the demo screen by itself (?demo=1&play=touch|event|list), or a motion sensor that turns on (&play=motion,
// for &shot=doorCam), for the pictures of "What's new" in the
// admin (web/admin/news): the pointer events of a real finger, on the page as it is. Its own chunk. Each one plays once
// and leaves the screen in its last state; with less motion only that last state shows.
import type { CalEvent, EventDraft } from '../shared/types';
import { addDays, dateKeyInTz } from '../shared/i18n';
import { ctx } from './ctx';
import { add, setEventEditHost } from './eventEdit';
import { lessMotion } from './legible';
import { DEMO_NEW_EVENT, MOCK_SOURCES } from './mock';
import { set, state } from './store';
import { now } from './time';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const ID = 71;
let tip: HTMLElement | null = null;
let at = { x: 0, y: 0 };

function finger(): HTMLElement {
  if (tip) return tip;
  tip = document.createElement('div');
  tip.setAttribute('aria-hidden', 'true');
  tip.style.cssText = 'position:fixed;left:0;top:0;z-index:99;width:max(38px,5rem);height:max(38px,5rem);margin:calc(max(38px,5rem) / -2) 0 0 calc(max(38px,5rem) / -2);border-radius:50%;background:rgb(255 255 255 / .42);border:max(2px,.25rem) solid rgb(255 255 255 / .9);box-shadow:0 .4rem 1.6rem rgb(0 0 0 / .45);pointer-events:none;opacity:0;transition:opacity .25s';
  document.body.appendChild(tip);
  return tip;
}
const place = (down: boolean) => {
  finger().style.transform = `translate3d(${at.x}px,${at.y}px,0) scale(${down ? 0.78 : 1})`;
};
function fire(type: string): void {
  const to = document.elementFromPoint(at.x, at.y) ?? document.body;
  to.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: ID, pointerType: 'touch', isPrimary: true, clientX: at.x, clientY: at.y, button: type === 'pointermove' ? -1 : 0, buttons: type === 'pointerup' ? 0 : 1 }));
}
/** From where it is to a point, touching the screen or over it. */
async function glide(x: number, y: number, ms: number, down: boolean): Promise<void> {
  const a = { ...at };
  const t0 = performance.now();
  for (;;) {
    const k = Math.min(1, (performance.now() - t0) / ms);
    const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
    at = { x: a.x + (x - a.x) * e, y: a.y + (y - a.y) * e };
    place(down);
    if (down) fire('pointermove');
    if (k >= 1) return;
    await new Promise((r) => requestAnimationFrame(r));
  }
}
async function show(x: number, y: number): Promise<void> {
  at = { x, y };
  place(false);
  finger().style.opacity = '1';
  await wait(350);
}
function press(): void {
  place(true);
  fire('pointerdown');
}
function lift(): void {
  fire('pointerup');
  place(false);
}
const leave = () => {
  if (tip) tip.style.opacity = '0';
};
const middle = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
};

/** The screen as one that may change events: Marco's own calendars, and a change is only made here. */
function editable(): void {
  const mark = (evs: CalEvent[]) => evs.map((e): CalEvent => (e.allDay || e.kind !== 'generic' ? e : { ...e, edit: 'single' }));
  if (state.events) set('events', { ...state.events, hash: `${state.events.hash}e`, events: mark(state.events.events) });
  const tz = ctx.tz;
  const hm = (iso: string) => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
  const today = () => dateKeyInTz(now(), tz);
  setEventEditHost({
    edit: () => ({ calendars: MOCK_SOURCES.filter((s) => s.kind === 'generic').map(({ id, name, color, emoji }) => ({ id, name, color, emoji: emoji ?? '' })), members: [] }),
    now: () => ({ today: today(), hour: 18 }),
    detail: async (id) => {
      const e = state.events!.events.find((x) => x.id === id)!;
      const day = dateKeyInTz(new Date(e.start), tz);
      const one: EventDraft = { title: e.title, allDay: false, date: day, endDate: day, startTime: hm(e.start), endTime: hm(e.end), repeat: { freq: 'none', interval: 1, until: null, weekdays: [] }, memberId: null };
      return { sourceId: e.sourceId, one, all: null, v: '1' };
    },
    send: async (c) => {
      if (c.action !== 'update' || !state.events) return { code: null };
      const by = (iso: string) => new Date(Date.parse(iso) + (Date.parse(c.draft.date) - Date.parse(dateKeyInTz(new Date(iso), tz)))).toISOString();
      set('events', { ...state.events, hash: `${state.events.hash}m`, events: state.events.events.map((e) => (e.id === c.id ? { ...e, start: by(e.start), end: by(e.end) } : e)) });
      return { code: null, undo: 'demo' };
    },
    undo: async () => ({ code: null }),
    commit: async () => ({ code: null }),
    refresh: () => undefined,
  });
}

/** The month goes on a page and comes back, an event goes to another day, and the quick menu comes down. */
async function touch(): Promise<void> {
  if (!lessMotion()) {
    const grid = middle(document.getElementById('calendar')!);
    await show(grid.x + innerWidth * 0.18, grid.y);
    press();
    await glide(grid.x - innerWidth * 0.16, grid.y, 420, true);
    lift();
    await wait(1100);
    press();
    await glide(grid.x + innerWidth * 0.18, grid.y, 420, true);
    lift();
    await wait(1000);
    editable();
    await wait(200);
    // an event of the week that comes, two days on
    const next = addDays(dateKeyInTz(now(), ctx.tz), 7);
    const cells = [...document.querySelectorAll<HTMLElement>('#calendar .cell[data-tday]')];
    const from = [...document.querySelectorAll<HTMLElement>('#calendar [data-eid]')].map((el) => ({ el, ev: state.events?.events.find((e) => e.id === el.dataset.eid) }))
      .find((x) => x.ev?.edit && dateKeyInTz(new Date(x.ev.start), ctx.tz) >= next && x.el.getClientRects().length);
    const day = from && dateKeyInTz(new Date(from.ev!.start), ctx.tz);
    const to = cells.find((c) => c.dataset.tday === (day && addDays(day, 2))) ?? cells.find((c) => c.dataset.tday === (day && addDays(day, -2)));
    if (from && to) {
      const a = middle(from.el), b = middle(to);
      await glide(a.x, a.y, 500, false);
      press();
      await wait(650);
      await glide(b.x, b.y, 800, true);
      await wait(250);
      lift();
      leave();
      await wait(2200);
    }
    await show(innerWidth / 2, 4);
    press();
    await glide(innerWidth / 2, innerHeight * 0.4, 450, true);
    lift();
    leave();
    return;
  }
  document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' }));
  await wait(120);
  document.getElementById('q-grip')?.click();
}

/** A tap on a day, and an event is written. */
async function event(): Promise<void> {
  editable();
  const still = lessMotion();
  const day = addDays(dateKeyInTz(now(), ctx.tz), 8);
  if (!still) {
    const cell = document.querySelector(`#calendar .cell[data-tday="${day}"]`);
    if (cell) {
      const p = middle(cell);
      await show(p.x + 90, p.y + 60);
      await glide(p.x, p.y, 450, false);
      place(true);
      await wait(180);
      place(false);
      leave();
    }
  }
  add(day);
  const input = document.querySelector<HTMLInputElement>('.ee-title input');
  if (!input) return;
  const letters = [...DEMO_NEW_EVENT];
  for (let i = still ? letters.length : 1; i <= letters.length; i++) {
    if (!still) await wait(i === 1 ? 700 : 120);
    input.value = letters.slice(0, i).join('');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }
}

/** Two things go in the basket. */
async function list(): Promise<void> {
  if (lessMotion()) return;
  for (const i of [2, 5]) {
    const id = `t_demo_${i}`;
    const row = document.querySelector(`[data-task="${id}"]`);
    if (!row) return;
    const r = row.getBoundingClientRect();
    const p = { x: r.left + Math.min(r.width * 0.3, 160), y: r.top + r.height / 2 };
    if (tip) await glide(p.x, p.y, 550, false);
    else await show(p.x, p.y);
    place(true);
    await wait(200);
    place(false);
    const c = state.config!;
    set('config', { ...c, todo: { ...c.todo, items: c.todo.items.map((x) => (x.id === id ? { ...x, done: true } : x)) } });
    await wait(1100);
  }
  leave();
}

/** Somebody moves in the hall, and it goes on. */
async function motion(): Promise<void> {
  if (!lessMotion()) await wait(1800);
  window.dispatchEvent(new CustomEvent('marco:demo-ha', { detail: { entity: 'binary_sensor.hall_motion', state: 'on' } }));
}

const ACTS: Record<string, () => Promise<void>> = { touch, event, list, motion };

export async function play(name: string): Promise<void> {
  for (let i = 0; i < 100 && document.querySelector('#app.booting'); i++) await wait(100);
  if (name !== 'motion' || !lessMotion()) await wait(900);
  await ACTS[name]?.();
}
