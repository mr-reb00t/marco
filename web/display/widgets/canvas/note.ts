// Nota (note): one of the household's notes, its text as large as it fits and what somebody drew on it, the same on
// every screen that shows it. On a screen that allows touch a tap opens it large to write on it (noteSheet.ts). The
// text is text, the drawing is lines: nothing of a note is ever markup.
import { NOTE_COLORS, NOTE_WIDTHS, unpackPoints } from '../../../../server/core/notesCore.js';
import type { NoteStroke } from '../../../shared/types';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { fitType, hint, houseCard } from './houseKit';
import type { AdapterEnv } from './types';

type Props = { note?: string; align?: 'left' | 'center'; paper?: 'none' | 'yellow' | 'white' };

/** A line through its points, rounded at each of them (an SVG path). */
export function inkPath(pts: number[]): string {
  if (pts.length <= 2) return `M${pts[0]} ${pts[1]}h0.01`;
  let d = `M${pts[0]} ${pts[1]}`;
  for (let i = 2; i + 3 < pts.length; i += 2) d += `Q${pts[i]} ${pts[i + 1]} ${(pts[i] + pts[i + 2]) / 2} ${(pts[i + 1] + pts[i + 3]) / 2}`;
  return `${d}L${pts[pts.length - 2]} ${pts[pts.length - 1]}`;
}
const drawnPath = new WeakMap<NoteStroke, string>();
/** One line of a note as an SVG path element. */
export function inkHtml(s: NoteStroke): string {
  let html = drawnPath.get(s);
  if (html === undefined) {
    const pts = unpackPoints(s.d);
    const c = NOTE_COLORS[s.c];
    html = pts ? `<path d="${inkPath(pts)}" stroke="${c === 'ink' || !c ? 'currentColor' : c}" stroke-width="${NOTE_WIDTHS[s.w] ?? NOTE_WIDTHS[0]}"/>` : '';
    drawnPath.set(s, html);
  }
  return html;
}
export const inkSvg = (w: number, h: number, inner: string) => `<svg class="nt-ink" viewBox="0 0 ${w} ${h}" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round">${inner}</g></svg>`;

const PEN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4.2L16.2 4.6a1.9 1.9 0 0 1 2.7 0l.5.5a1.9 1.9 0 0 1 0 2.7L8.2 19z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';

const noteOf = (env: AdapterEnv) => env.house.data()?.notes?.[(env.item().props as Props).note ?? ''];
/** The largest type of a note on a sheet of that size, in px (the same share of it wherever it is). */
export const noteType = (w: number, h: number) => Math.min(w, h) * 0.2;

export const noteCard = houseCard(() => {
  let open: typeof import('../../noteSheet').openNote | null = null;
  /** the card's own shape: a drawing begun on it is on a sheet like it */
  let shape = 1;
  return {
    cls: 'cv-note',
    topics: ['house'],
    html(env) {
      const p = env.item().props as Props;
      if (!p.note) return hint('📝', ctx.t('hsNotePick'));
      const all = env.house.data();
      if (all === undefined) return '';
      const n = all?.notes?.[p.note];
      if (!n) return all?.notes ? hint('📝', ctx.t('hsNotePick')) : '';
      const draw = env.house.canDraw();
      const paper = p.paper === 'yellow' || p.paper === 'white' ? ` has-paper is-${p.paper}` : '';
      const none = !n.text && !n.strokes.length;
      return `<div class="hs nt${paper}${p.align === 'center' ? ' is-center' : ''}${draw ? ' is-draw' : ''}">`
        + `<div class="nt-sheet"><div class="nt-box"><div class="nt-text${none ? ' is-none' : ''}">${esc(none ? ctx.t(draw ? 'hsNoteWrite' : 'hsNoteEmpty') : n.text)}</div></div>`
        + `${n.strokes.length ? inkSvg(n.w, n.h, n.strokes.map(inkHtml).join('')) : ''}</div>${draw ? `<button type="button" class="nt-tap" aria-label="${esc(ctx.t('hsNoteWrite'))}">${PEN}</button>` : ''}</div>`;
    },
    fit(root, env, box) {
      // a drawing keeps the shape of its sheet, and the text its place under it: the note is one piece of paper,
      // larger or smaller, on every screen
      const wrap = root.querySelector<HTMLElement>('.nt')!;
      const sheet = root.querySelector<HTMLElement>('.nt-sheet')!;
      const n = noteOf(env);
      const cs = getComputedStyle(wrap);
      const w = wrap.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = wrap.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      const k = n?.strokes.length ? Math.min(w / n.w, h / n.h) : 0;
      const [W, H] = k ? [n!.w * k, n!.h * k] : [w, h];
      sheet.style.width = `${W}px`;
      sheet.style.height = `${H}px`;
      shape = W / Math.max(1, H);
      fitType(root.querySelector<HTMLElement>('.nt-box')!, env, box.rem, { lo: 1.1, hi: noteType(W, H) / box.rem });
    },
    tap(target, env) {
      const id = (env.item().props as Props).note;
      if (!id || !target.closest('.nt') || !env.house.canDraw() || !noteOf(env)) return;
      const look = { ...(env.item().props as Props), shape };
      if (open) open(env.house, id, look);
      // the sheet's code only comes to a screen that is written on
      else void import('../../noteSheet').then((m) => (open = m.openNote)(env.house, id, look), () => undefined);
    },
  };
});
