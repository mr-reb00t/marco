// "Temporizadores" (kind 'timers'): the kitchen timers of the house in a card, the next to end first, and buttons to
// set one when the screen has touch (web/display/timers.ts, server/timers.js). In a small card, what fits: the timers
// first, then the buttons.
import type { DisplayCanvasItem } from '../../../shared/types';
import { ctx } from '../../ctx';
import { el } from '../../dom';
import { calTouchOn, calTouchWakes } from '../../calTouch';
import { isPreview } from '../../identity';
import { isTap } from '../../taps';
import { onTimers, openTimers, timerPresets, timerRow, timers, timerTap } from '../../timers';
import type { AdapterEnv, CanvasAdapter } from './types';

function card(): CanvasAdapter {
  let root: HTMLElement;
  let env: AdapterEnv;
  let sig = '';
  let off: () => void = () => undefined;
  const touch = () => calTouchOn(env.cfg());
  const render = () => {
    const list = [...timers.items].sort((a, b) => timers.left(a) - timers.left(b));
    const buttons = touch() && (env.item().props as { presets?: unknown }).presets !== false;
    const s = JSON.stringify([ctx.lang, buttons, touch(), list.map((t) => [t.id, t.name, t.left, timers.left(t) <= 0]), root.clientWidth, root.clientHeight]);
    if (s === sig) return;
    sig = s;
    root.classList.toggle('is-touch', touch());
    const body = el('div', list.length ? 'tm-list' : 'tm-none');
    if (list.length) body.append(...list.map((t) => timerRow(t, touch())));
    else {
      const say = el('span');
      say.textContent = ctx.t(buttons ? 'tmNew' : 'tmNone');
      body.append(el('span', 'em', '⏲️'), say);
    }
    root.replaceChildren(body, ...(buttons ? [timerPresets()] : []));
    fit();
  };
  /** The buttons go first when there is no room, then the last timers. */
  const fit = () => {
    const over = () => root.scrollHeight > root.clientHeight + 1 || root.scrollWidth > root.clientWidth + 1;
    root.classList.remove('is-tight', 'no-btns');
    // the type follows the box, never under what is read at arm's length
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 10;
    // (the card's text size is a zoom of its body: the room is counted as it is on the screen)
    const k = Number(env.item().style?.scale) || 1;
    // with no buttons to make room for, the times are what the card is for
    const [w, h, most] = touch() ? [0.05, 0.075, 4] : [0.085, 0.17, 7];
    let tf = Math.max(16, Math.min(root.clientWidth * k * w, root.clientHeight * k * h, rem * most));
    const set = () => root.style.setProperty('--tf', `${tf.toFixed(1)}px`);
    set();
    while (over() && tf > 16) {
      tf = Math.max(16, tf * 0.9);
      set();
    }
    if (!root.clientHeight || !over()) return;
    root.classList.add('is-tight');
    const presets = root.querySelector<HTMLElement>('.tm-presets');
    const none = root.querySelector<HTMLElement>('.tm-none');
    if (none && presets && over()) none.remove();
    const cut = Array.from(presets?.children ?? []) as HTMLElement[];
    // 30 and 15 minutes go before "any time"
    for (const b of cut.slice(0, -1).reverse()) { if (!over()) return; b.remove(); }
    const rows = Array.from(root.querySelectorAll<HTMLElement>('.tm-row'));
    if (over() && rows.length) presets?.remove();
    for (const r of rows.slice(1).reverse()) { if (!over()) return; r.remove(); }
    if (over()) root.classList.add('no-btns');
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-tm');
      off = onTimers(render);
      root.addEventListener('pointerup', (ev) => {
        const b = (ev.target as Element).closest('button');
        if (!touch() || isPreview || !isTap(ev) || (ev.pointerType === 'mouse' && ev.button > 0) || calTouchWakes()) return;
        // anywhere else on the card: the sheet, where every timer has its buttons
        if (b) timerTap(b);
        else openTimers();
      });
      render();
    },
    update() { sig = ''; render(); },
    layout() { sig = ''; render(); },
    tick: () => render(),
    data(topic) { if (topic === 'config') render(); },
    destroy() {
      off();
      root.textContent = '';
    },
  };
}

export const TIMER_ADAPTERS: Record<string, (item: DisplayCanvasItem) => CanvasAdapter> = { timers: card };
