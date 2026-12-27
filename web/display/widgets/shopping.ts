// A to-do card that shows shopping lists only (Personalizado, core/listsCore.js): the look made to be read from the door
// of the kitchen. The items go under the name of their aisle, in two columns or more when the card is wide, in the
// largest type that holds them all; the ticked ones follow at the bottom. What does not fit scrolls on a touch screen
// and is counted ("+4 más") on the others.
import type { DisplayConfig, TodoItem } from '../../shared/types';
import { AISLE_EMOJI, aisleName } from '../../shared/aisles';
import { AISLES, qtyLabel } from '../../../server/core/listsCore.js';
import { ctx } from '../ctx';
import { esc, setHTML } from '../dom';
import { ICON } from '../icons';
import { addButton } from '../listAdd';
import { todoFailed, todoTapsOn } from '../todoTaps';
import { todoHeadOf, todoItemsOf } from './extras';

/** `cfg.todo` (a card's own settings over the screen's) shows only shopping lists, by aisle. */
export function isShopping(cfg: DisplayConfig): boolean {
  const td = cfg.todo;
  const ids = td?.listIds;
  return !!ids?.length && td.look !== 'plain' && !!td.shopping?.length && ids.every((id) => td.shopping!.includes(id));
}

/** The items by aisle, in the order of the shop, then the ticked ones. */
export function shoppingGroups(items: TodoItem[]): { open: { aisle: (typeof AISLES)[number]; items: TodoItem[] }[]; done: TodoItem[] } {
  const open = AISLES.map((aisle) => ({ aisle, items: items.filter((i) => !i.done && (i.aisle ?? 'other') === aisle) })).filter((g) => g.items.length);
  return { open, done: items.filter((i) => i.done) };
}

export function renderShopping(root: HTMLElement, cfg: DisplayConfig, opts: { showDone: boolean }): void {
  const items = todoItemsOf(cfg, undefined, { showDone: opts.showDone });
  const { open, done } = shoppingGroups(items);
  const taps = todoTapsOn(cfg);
  const head = todoHeadOf(cfg);
  const row = (i: TodoItem) => {
    const tap = taps && i.tick;
    const failed = tap && todoFailed(i.id);
    const qty = qtyLabel(i, ctx.lang);
    return `<li class="${[i.done ? 'done' : '', tap ? 'tap' : '', failed ? 'tap-fail' : ''].filter(Boolean).join(' ')}"${tap ? ` data-task="${esc(i.id)}" data-done="${i.done ? 1 : 0}" role="button"` : ''}>`
      + `${i.done ? ICON.check : ICON.circle}<span>${esc(i.text)}</span>${qty ? `<b class="sh-q">${esc(qty)}</b>` : ''}${failed ? `<em class="td-err">${esc(ctx.t('haErrFailed'))}</em>` : ''}</li>`;
  };
  const left = items.length - done.length;
  const group = (title: string, rows: TodoItem[], cls = '') => `<section class="sh-g${cls}"><h3>${title}</h3><ul>${rows.map(row).join('')}</ul></section>`;
  const body = open.length
    ? open.map((g) => group(`<i>${AISLE_EMOJI[g.aisle]}</i><span>${esc(aisleName(g.aisle, ctx.lang))}</span>`, g.items)).join('')
    : `<p class="sh-none">${esc(ctx.t('shopNothing'))}</p>`;
  root.style.display = '';
  setHTML(
    root,
    `<div class="card-h sh-h"><span class="sh-t">${esc(head.icon)} ${esc(head.title)}</span>${left ? `<b class="sh-n">${left}</b>` : ''}${addButton(cfg)}</div>`
    + `<div class="sh-c">${body}${done.length ? group(esc(ctx.t('shopDone', { n: done.length })), done, ' is-done') : ''}</div><p class="sh-more" hidden></p>`,
  );
}

const MAX_REM = 5;
const MIN_REM = 1.9;
/** The narrowest column, in the type's own size. */
const COL_EM = 10;

/**
 * Fit the list to its card: the largest type (5 to 1.9 rem; `mini`: a small box, down to 1.3) and as many columns as
 * show everything. `scroll`: a touch screen scrolls what is left over; the others leave out the last rows and say how many.
 */
export function fitShopping(root: HTMLElement, body: HTMLElement, rem: number, opts: { mini: boolean; scroll: boolean }): void {
  const box = root.querySelector<HTMLElement>('.sh-c');
  const more = root.querySelector<HTMLElement>('.sh-more');
  if (!box || !more) return;
  for (const el of root.querySelectorAll<HTMLElement>('.sh-c [hidden]')) el.hidden = false;
  more.hidden = true;
  const w = box.clientWidth / rem;
  const over = () => (opts.scroll ? root : body).scrollHeight > (opts.scroll ? root : body).clientHeight + 1;
  // a word wider than its column (words only break at the smallest type)
  const rows = [...box.querySelectorAll<HTMLElement>('li')];
  const wide = () => rows.some((li) => li.scrollWidth > li.clientWidth + 1);
  root.classList.remove('sh-break');
  const min = opts.mini ? 1.3 : MIN_REM;
  const set = (fs: number, cols: number) => {
    root.style.setProperty('--sh', `${fs.toFixed(2)}rem`);
    box.style.columnCount = String(cols);
  };
  for (let fs = opts.mini ? 2 : MAX_REM; ; fs = Math.max(min, fs * 0.92)) {
    const most = Math.max(1, Math.min(4, Math.floor(w / (fs * COL_EM))));
    for (let cols = 1; cols <= most; cols++) {
      set(fs, cols);
      if (!over() && !wide()) return;
    }
    if (fs <= min) {
      root.classList.add('sh-break');
      set(fs, most);
      break;
    }
  }
  if (opts.scroll) return;
  // the ticked ones go first, then the last rows
  let gone = 0;
  const done = box.querySelector<HTMLElement>('.sh-g.is-done');
  if (done) done.hidden = true;
  const open = rows.filter((li) => !done?.contains(li));
  while (over() && open.length > 1) {
    const li = open.pop()!;
    li.hidden = true;
    const g = li.closest<HTMLElement>('.sh-g')!;
    if (!g.querySelector('li:not([hidden])')) g.hidden = true;
    gone++;
    more.textContent = ctx.t('more', { n: gone });
    more.hidden = false;
  }
}
