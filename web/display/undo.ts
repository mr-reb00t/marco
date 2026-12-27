// "Undo" for a few seconds after something was done on a touch screen: one quiet line at the bottom for everything
// (ticking, moving, deleting, redeeming, a meal). A new one takes the place of the last, whose change is then final.
// What is undone, and how, is up to who offers it; each runs once, whatever the finger does.
import { ctx } from './ctx';
import { esc } from './dom';

/** How long the button shows (server/undo.js waits a little longer). ?undoMs= in tests. */
const SHOW_MS = 6_000;

export interface UndoOffer {
  text: string;
  /** takes it back: null when done, else the words for why not */
  undo(): Promise<string | null>;
  /** nobody did: the change is final now */
  keep?(): Promise<unknown>;
}

let cur: { o: UndoOffer; timer: ReturnType<typeof setTimeout> } | null = null;
let settled: Promise<unknown> = Promise.resolve();
let el: HTMLElement | null = null;
let toast: (text: string) => void = () => undefined;
export const setUndoToast = (f: (text: string) => void): void => { toast = f; };

/** The last change is final (or taken back) at the server too: what reads it again waits for this. */
export function undoSettled(): Promise<unknown> {
  finish();
  return settled;
}

function hide(): void {
  el?.classList.remove('show');
}

/** The time is up, or something else was done. */
function finish(): void {
  const c = cur;
  if (!c) return;
  cur = null;
  clearTimeout(c.timer);
  hide();
  if (c.o.keep) settled = c.o.keep().catch(() => undefined);
}

function press(): void {
  const c = cur;
  if (!c) return;
  cur = null;
  clearTimeout(c.timer);
  hide();
  settled = c.o.undo().then((why) => { if (why) toast(why); }, () => toast(ctx.t('undoFailed')));
}

export function offerUndo(o: UndoOffer): void {
  finish();
  if (!el) {
    el = document.createElement('div');
    el.id = 'undo-pill';
    el.setAttribute('role', 'status');
    el.addEventListener('pointerup', (e) => { if ((e.target as Element).closest('button')) press(); });
    el.addEventListener('click', (e) => { if (e.detail === 0 && (e.target as Element).closest('button')) press(); });
    document.body.appendChild(el);
  }
  const ms = Math.max(300, Number(ctx.params.get('undoMs')) || SHOW_MS);
  el.innerHTML = `<span class="up-t">${esc(o.text)}</span><button type="button">${esc(ctx.t('undo'))}</button><i style="animation-duration:${ms}ms"></i>`;
  el.classList.remove('show');
  void el.offsetWidth;
  el.classList.add('show');
  cur = { o, timer: setTimeout(finish, ms) };
}
