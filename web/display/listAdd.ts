// Adding to one of the household's own lists from a touch screen: the "+" of a to-do card or list (todo.addTo in the
// display config: the lists the server lets this screen add to) opens a sheet with what is bought often, one tap each,
// and the on-screen keyboard for the rest. The server checks the screen again (server/routes/lists.js).
import type { DisplayConfig } from '../shared/types';
import { calTouchJoin, calTouchOn, calTouchWakes, panelShown, repaintPanel, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import { closeKeyboard, keyboardOpen, openKeyboard } from './keyboard';
import { isTap } from './taps';
import { itemKey } from '../../server/core/listsCore.js';

interface Host {
  /** what to offer for a list, best first */
  suggest(list: string): Promise<string[]>;
  /** put it on the list; rejects when the server says no */
  add(list: string, text: string): Promise<unknown>;
  /** taps may go out now (online, not the admin's preview) */
  allowed(): boolean;
}
let host: Host | null = null;

/** The own lists `cfg.todo` shows that this screen may add to. */
const addable = (cfg: DisplayConfig): string[] => {
  const td = cfg.todo;
  if (!td?.addTo?.length || !calTouchOn(cfg)) return [];
  return td.addTo.filter((id) => (td.listIds?.length ? td.listIds.includes(id) : !td.shopping?.includes(id)) && (td.add || td.shopping?.includes(id)));
};

/** The "+" button of a list's heading ('' when this screen may not add to it). */
export function addButton(cfg: DisplayConfig): string {
  const ids = addable(cfg);
  return ids.length ? `<button type="button" class="td-add" data-list-add="${esc(ids.join(' '))}" aria-label="${esc(ctx.t('listAdd'))}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>` : '';
}

const nameOf = (id: string) => ctx.cfg.todo.listNames?.[id] || ctx.t('todo');
const iconOf = (id: string) => ctx.cfg.todo.listIcons?.[id] || (ctx.cfg.todo.shopping?.includes(id) ? '🛒' : '✅');

function open(ids: string[]): void {
  let list = ids[0];
  let offers: string[] = [];
  let note = '';
  let bad = false;
  const html = () => {
    const shop = !!ctx.cfg.todo.shopping?.includes(list);
    const tabs = ids.length > 1 ? `<div class="cs-la-tabs">${ids.map((id) => `<button type="button" class="cs-la-chip${id === list ? ' is-on' : ''}" data-la-list="${esc(id)}">${esc(iconOf(id))} ${esc(nameOf(id))}</button>`).join('')}</div>` : '';
    return `<div class="cs-la"><h2 class="cs-title"><span class="em">${esc(iconOf(list))}</span>${esc(ids.length > 1 ? ctx.t('listAdd') : nameOf(list))}</h2>${tabs}`
      + `<button type="button" class="cs-la-type" data-la-type><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M8 14h8"/></svg>${esc(ctx.t(shop ? 'shopType' : 'todoType'))}</button>`
      + `<p class="cs-la-note${bad ? ' is-bad' : ''}" role="status">${esc(note)}</p>`
      + (offers.length ? `<div class="cs-la-chips">${offers.map((s, i) => `<button type="button" class="cs-la-chip" data-la-offer="${i}">${esc(s)}</button>`).join('')}</div>` : '')
      + '</div>';
  };
  const draw = () => panelShown(panel) && repaintPanel();
  const load = () => {
    const asked = list;
    void host?.suggest(asked).then((l) => {
      if (asked !== list) return;
      offers = l.slice(0, 24);
      draw();
    }, () => undefined);
  };
  const add = (text: string) => {
    if (!text.trim() || !host) return;
    const was = offers;
    offers = offers.filter((s) => itemKey(s) !== itemKey(text));
    note = ctx.t('listAdded', { item: text.trim() });
    bad = false;
    draw();
    host.add(list, text.trim()).catch((e: { code?: string }) => {
      offers = was;
      note = ctx.t(e?.code === 'todo_full' ? 'listFull' : 'haErrFailed');
      bad = true;
      draw();
    });
  };
  const panel: SheetPanel = {
    cls: 'cs-la-card',
    html,
    tap: (el) => {
      const offer = el.closest<HTMLElement>('[data-la-offer]')?.dataset.laOffer;
      if (offer !== undefined) {
        add(offers[Number(offer)] ?? '');
        return true;
      }
      const to = el.closest<HTMLElement>('[data-la-list]')?.dataset.laList;
      if (to) {
        list = to;
        offers = [];
        note = '';
        draw();
        load();
        return true;
      }
      if (el.closest('[data-la-type]')) {
        openKeyboard({ title: nameOf(list), value: '', lang: ctx.lang, onDone: add });
        return true;
      }
      return false;
    },
  };
  showPanel(panel);
  load();
}

function onTap(e: PointerEvent): void {
  const b = (e.target as Element | null)?.closest<HTMLElement>('[data-list-add]');
  if (!b || !host?.allowed() || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0) || calTouchWakes()) return;
  open((b.dataset.listAdd || '').split(' ').filter(Boolean));
}

/** Start listening (once). */
export function initListAdd(h: Host): void {
  if (!host) {
    document.addEventListener('pointerup', onTap);
    // left alone, the keyboard goes with the sheet (the idle rule of calTouch.ts)
    calTouchJoin({ away: keyboardOpen, home: closeKeyboard });
  }
  host = h;
}

