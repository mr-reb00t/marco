// Writing on a note with a finger (the Nota card): it opens large in the touch sheet (calTouch.ts), with a few colours
// and thicknesses, undo and clear. Each line is sent when the finger lifts, so two screens can write on the same note
// and every screen with it follows; undo takes back this screen's own lines first. Nothing is kept here: the note is
// always what the server says, plus the lines on their way.
import { NOTE_COLORS, NOTE_UNITS, NOTE_WIDTHS, packPoints } from '../../server/core/notesCore.js';
import type { DisplayNote, NoteStroke } from '../shared/types';
import { changed, closeSheet, panelShown, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import type { DrawResult, HouseSource } from './houseFeed';
import { over } from './widgets/canvas/houseKit';
import { inkHtml, inkPath, noteType } from './widgets/canvas/note';

/** A line longer than this goes on as the next one (its text is capped, notesCore MAX_STROKE_CHARS). */
const MAX_POINTS = 900;
/** Points closer than this (units of the sheet) are the same point. */
const STEP = 3;
const CONFIRM_MS = 4000;
const SAY_MS = 5000;

const UNDO = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5 4 9.5 8.5 14M4.4 9.5H14a5.5 5.5 0 0 1 0 11h-3" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const BIN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.8h5V7M6.5 7l.9 12.2h9.2L17.5 7M10.2 10.5v5.4M13.8 10.5v5.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let color = 0;
let width = 1;

export function openNote(house: HouseSource, id: string, look: { paper?: string; align?: string; shape: number }): void {
  const { t } = ctx;
  const noteNow = (): DisplayNote | undefined => house.data()?.notes?.[id];
  /** lines on their way, drawn over the note until the server has them */
  let waiting: NoteStroke[] = [];
  /** the lines drawn here, newest last: undo takes these back first */
  const mine: string[] = [];
  /** one request at a time, in the order they were made */
  let chain: Promise<unknown> = Promise.resolve();
  let n = 0;
  let sheet: [number, number] = [NOTE_UNITS, NOTE_UNITS];
  let confirmT: ReturnType<typeof setTimeout> | null = null;
  let sayT: ReturnType<typeof setTimeout> | null = null;

  const $ = <T extends Element = HTMLElement>(sel: string) => document.querySelector<T & Element>(`#cal-sheet .nts ${sel}`);

  const paper = look.paper === 'yellow' || look.paper === 'white' ? ` is-${look.paper}` : '';
  const html = () => `<div class="nts${paper}"><div class="nts-stage"><div class="nts-sheet"><div class="nts-box"><div class="nts-text${look.align === 'center' ? ' is-center' : ''}"></div></div><svg class="nts-ink" aria-hidden="true"><g class="nts-old" fill="none" stroke-linecap="round" stroke-linejoin="round"></g><path class="nts-new" fill="none" stroke-linecap="round" stroke-linejoin="round" d=""/></svg></div></div>`
    + `<div class="nts-say" aria-live="polite"></div><div class="nts-bar"><span class="nts-set">${NOTE_COLORS.map((c, i) => `<button type="button" class="nts-c" data-c="${i}" aria-label="${esc(t('hsNoteColor', { n: i + 1 }))}" style="--c:${c === 'ink' ? 'var(--ink)' : c}"><i></i></button>`).join('')}</span>`
    + `<span class="nts-set">${NOTE_WIDTHS.map((w, i) => `<button type="button" class="nts-w" data-w="${i}" aria-label="${esc(t('hsNoteThick', { n: i + 1 }))}"><i style="--w:${w}"></i></button>`).join('')}</span>`
    + `<span class="nts-set"><button type="button" class="nts-b" data-do="undo" aria-label="${esc(t('hsNoteUndo'))}">${UNDO}</button><button type="button" class="nts-b" data-do="clear" aria-label="${esc(t('hsNoteClear'))}">${BIN}</button></span></div></div>`;

  const say = (text: string) => {
    const el = $('.nts-say');
    if (!el) return;
    el.textContent = text;
    if (sayT) clearTimeout(sayT);
    sayT = text ? setTimeout(() => say(''), SAY_MS) : null;
  };

  /** The sheet as large as the stage allows: the drawing's own shape, or its card's for a note with no lines yet. */
  const place = () => {
    const stage = $('.nts-stage');
    const el = $('.nts-sheet');
    const svg = $<SVGSVGElement>('.nts-ink');
    const note = noteNow();
    if (!stage || !el || !svg || !note) return;
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (!W || !H) return;
    if (note.strokes.length) sheet = [note.w, note.h];
    else if (!waiting.length) sheet = look.shape >= 1 ? [NOTE_UNITS, Math.max(100, Math.round(NOTE_UNITS / look.shape))] : [Math.max(100, Math.round(look.shape * NOTE_UNITS)), NOTE_UNITS];
    const k = Math.min(W / sheet[0], H / sheet[1]);
    el.style.width = `${sheet[0] * k}px`;
    el.style.height = `${sheet[1] * k}px`;
    svg.setAttribute('viewBox', `0 0 ${sheet[0]} ${sheet[1]}`);
    const text = $('.nts-text')!;
    if (text.textContent !== note.text) text.textContent = note.text;
    // the text under the lines, as the card has it
    const box = $('.nts-box')!;
    const fits = (px: number) => {
      box.style.fontSize = `${px}px`;
      return !over(box);
    };
    let hi = noteType(sheet[0] * k, sheet[1] * k);
    if (fits(hi)) return;
    let lo = 8;
    for (let i = 0; i < 7; i++) {
      const m = (lo + hi) / 2;
      if (fits(m)) lo = m;
      else hi = m;
    }
    fits(lo);
  };

  let inked = '';
  const paint = () => {
    const note = noteNow();
    if (!note) return;
    place();
    const g = $<SVGGElement>('.nts-old');
    const inner = [...note.strokes, ...waiting].map(inkHtml).join('');
    if (g && inner !== inked) {
      g.innerHTML = inner;
      inked = inner;
    }
    for (const b of Array.from(document.querySelectorAll<HTMLElement>('#cal-sheet .nts-c'))) b.setAttribute('aria-pressed', String(Number(b.dataset.c) === color));
    for (const b of Array.from(document.querySelectorAll<HTMLElement>('#cal-sheet .nts-w'))) b.setAttribute('aria-pressed', String(Number(b.dataset.w) === width));
    const none = !note.strokes.length && !waiting.length;
    for (const b of Array.from(document.querySelectorAll<HTMLButtonElement>('#cal-sheet .nts-b'))) b.disabled = none;
  };

  const told = (r: DrawResult) => {
    if (r.error) say(t(r.error === 'full' ? 'hsNoteFull' : 'hsNoteFail'));
    paint();
  };

  const add = (pts: number[]) => {
    const s: NoteStroke = { id: `w${++n}`, c: color, w: width, d: packPoints(pts) };
    const on = sheet;
    waiting.push(s);
    paint();
    chain = chain.then(async () => {
      const r = await house.draw({ note: id, do: 'add', c: s.c, w: s.w, d: s.d, sheet: on });
      waiting = waiting.filter((x) => x !== s);
      if (!r.error && r.id) mine.push(r.id);
      told(r);
    });
  };

  const undo = () => {
    chain = chain.then(async () => {
      const here = new Set(noteNow()?.strokes.map((s) => s.id));
      let own: string | undefined;
      while (mine.length && !own) {
        const x = mine.pop()!;
        if (here.has(x)) own = x;
      }
      told(await house.draw({ note: id, do: 'undo', ...(own ? { id: own } : {}) }));
    });
  };

  const clear = (b: HTMLElement) => {
    // twice: one touch must not lose a drawing
    if (!b.classList.contains('is-sure')) {
      b.classList.add('is-sure');
      say(t('hsNoteClearYes'));
      if (confirmT) clearTimeout(confirmT);
      confirmT = setTimeout(() => b.classList.remove('is-sure'), CONFIRM_MS);
      return;
    }
    b.classList.remove('is-sure');
    say('');
    mine.length = 0;
    chain = chain.then(async () => told(await house.draw({ note: id, do: 'clear' })));
  };

  const panel: SheetPanel = {
    cls: 'cs-note-card',
    html,
    allowed: (cfg) => cfg.screen?.touch === true || !!cfg.canvas?.taps,
    tap: (el) => {
      const b = el.closest<HTMLElement>('button');
      if (!b) return false;
      if (b.dataset.c) color = Number(b.dataset.c);
      else if (b.dataset.w) width = Number(b.dataset.w);
      else if (b.dataset.do === 'undo') undo();
      else if (b.dataset.do === 'clear') clear(b);
      else return false;
      paint();
      return true;
    },
  };
  showPanel(panel);
  inked = '';
  paint();

  // the finger on the sheet: points in the drawing's units, the line follows it as it moves
  const stage = $('.nts-stage')!;
  let finger = -1;
  let pts: number[] = [];
  const at = (e: PointerEvent): [number, number] => {
    const r = $('.nts-sheet')!.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.round(Math.min(max, Math.max(0, v)));
    return [clamp(((e.clientX - r.left) / r.width) * sheet[0], sheet[0]), clamp(((e.clientY - r.top) / r.height) * sheet[1], sheet[1])];
  };
  const follow = () => $('.nts-new')?.setAttribute('d', pts.length ? inkPath(pts) : '');
  const move = (e: PointerEvent) => {
    const [x, y] = at(e);
    if (Math.hypot(x - pts[pts.length - 2], y - pts[pts.length - 1]) < STEP) return;
    pts.push(x, y);
  };
  stage.addEventListener('pointerdown', (e) => {
    if (finger >= 0 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    finger = e.pointerId;
    try { stage.setPointerCapture(finger); } catch { /* the finger is gone already */ }
    pts = at(e);
    const line = $('.nts-new')!;
    line.setAttribute('stroke', NOTE_COLORS[color] === 'ink' ? 'currentColor' : NOTE_COLORS[color]);
    line.setAttribute('stroke-width', String(NOTE_WIDTHS[width]));
    follow();
  });
  stage.addEventListener('pointermove', (e) => {
    if (e.pointerId !== finger) return;
    for (const x of e.getCoalescedEvents?.() ?? []) move(x);
    move(e);
    if (pts.length > MAX_POINTS * 2) {
      const last = pts.slice(-2);
      add(pts);
      pts = last;
    }
    follow();
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    finger = -1;
    const line = pts;
    pts = [];
    follow();
    // (writing is use: the idle time starts again when the finger lifts)
    changed();
    if (line.length) add(line);
  };
  stage.addEventListener('pointerup', up);
  stage.addEventListener('pointercancel', up);

  // another screen writes on it, the window turns: while it is open, what it shows follows
  const watch = setInterval(() => {
    if (!panelShown(panel)) {
      clearInterval(watch);
      return;
    }
    if (!noteNow() || !house.canDraw()) closeSheet();
    else if (finger < 0) paint();
  }, 1000);
}
