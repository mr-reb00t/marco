// Custom message banner + to-do list cards (side panel).
import type { DisplayConfig, TodoItem } from '../../shared/types';
import { dateKeyInTz, diffDays, formatDatePattern, formatHM, formatTime, relativeDayLabel } from '../../shared/i18n';
import { ctx } from '../ctx';
import { esc, setHTML } from '../dom';
import { ICON } from '../icons';
import { now } from '../time';
import { todoFailed, todoTapsOn, todoView } from '../todoTaps';
import { todoNested, todoShown, todoTitle } from '../../../server/core/todoCore.js';
import { AISLES, qtyLabel } from '../../../server/core/listsCore.js';
import { addButton } from '../listAdd';

export function renderMessage(root: HTMLElement, cfg: DisplayConfig = ctx.cfg): void {
  const m = cfg.message;
  const on = m.enabled && !!m.text.trim();
  root.style.display = on ? '' : 'none';
  if (!on) return;
  setHTML(root, `<span class="msg-em">${esc(m.emoji || '💬')}</span><span class="msg-tx">${esc(m.text)}</span>`);
}

/**
 * The star and the due day of a To Do, Google Tasks or Todoist task (TodoItem.important / due), as HTML after its title: today,
 * tomorrow or a weekday within the coming week, else the day and month; an overdue day gets `late`. The quantity of an
 * item of a shopping list comes first.
 */
export function todoMetaHtml(i: TodoItem, today = dateKeyInTz(now(), ctx.tz)): string {
  const qty = qtyLabel(i, ctx.lang);
  let out = qty ? `<b class="td-qty">${esc(qty)}</b>` : '';
  const due = todoDue(i, today);
  if (due) out += `<small class="td-due${due.late ? ' late' : ''}">${esc(due.label)}</small>`;
  if (i.important) out += '<b class="td-star" aria-hidden="true">★</b>';
  return out;
}

/**
 * The due day of a task as the list writes it (with its time when it has one: Todoist), and whether it is late; null
 * without one. A task due at a time today is late once that time has passed.
 */
export function todoDue(i: TodoItem, today = dateKeyInTz(now(), ctx.tz)): { label: string; late: boolean } | null {
  if (!i.due || !/^\d{4}-\d{2}-\d{2}$/.test(i.due)) return null;
  const dd = diffDays(today, i.due);
  let label = dd >= -1 && dd <= 6 ? relativeDayLabel(ctx.lang, i.due, today) : formatDatePattern(ctx.lang, i.due, '{d} {mmm}');
  const tm = typeof i.dueTime === 'string' ? /^(\d{2}):(\d{2})$/.exec(i.dueTime) : null;
  let late = dd < 0;
  if (tm) {
    const dt = ctx.cfg?.datetime;
    label += ` ${formatHM(+tm[1], +tm[2], dt?.format24 !== false, !!dt?.showAmPm)}`;
    if (dd === 0) late = formatTime(now(), ctx.tz, true) > i.dueTime!;
  }
  return { label, late: late && !i.done };
}

/**
 * The items `cfg.todo` shows: of its lists and by its filter (a to-do card's settings, or the screen's; core
 * todoCore.js), with the taps not confirmed yet laid over them, open ones first. Items without text are left out.
 * Subtasks (#60) follow their parent with their `depth`, open ones first among them too; one whose parent is not
 * shown (the filter left it out, or `showDone: false` a done one) is a top level item.
 */
export function todoItemsOf(cfg: DisplayConfig = ctx.cfg, today = dateKeyInTz(now(), ctx.tz), opts: { showDone?: boolean } = {}): TodoItem[] {
  // every filter first (the done ones too), so no subtask stays indented under a row that is not drawn
  const items = todoShown(todoView(cfg.todo?.items || []), cfg.todo, today).filter((i) => i.text?.trim() && (opts.showDone !== false || !i.done));
  // items of a shopping list in the order of the shop (a stable sort: the rest stays as it was)
  const at = (i: TodoItem) => (i.aisle ? AISLES.indexOf(i.aisle) : -1);
  const open = items.filter((i) => !i.done);
  return todoNested([...(open.some((i) => i.aisle) ? open.sort((a, b) => at(a) - at(b)) : open), ...items.filter((i) => i.done)]);
}

const depthOf = (v: unknown): number => Math.min(4, Math.max(0, Math.floor(Number(v) || 0)));

/**
 * A subtask's indent (#60): its class and its depth for the CSS (`--td-d`), or nothing for a top level item.
 * `open`: its depth among the open items only (the side panel hides the done ones when short of room, styles.css
 * .fit-2): `--td-o`, and `todo-o0` when it is a top level item there.
 */
export function todoSub(i: TodoItem, open?: number): { cls: string; style: string } {
  const d = depthOf(i.depth);
  if (!d) return { cls: '', style: '' };
  const o = open === undefined ? d : depthOf(open);
  return o === d ? { cls: ' todo-sub', style: ` style="--td-d:${d}"` } : { cls: ` todo-sub${o ? '' : ' todo-o0'}`, style: ` style="--td-d:${d};--td-o:${o}"` };
}

/** The heading of `cfg.todo`: its icon (`icon` when it has none) and its title (`fallback`: the usual words). */
export function todoHeadOf(cfg: DisplayConfig = ctx.cfg, fallback = ctx.t('todo'), icon = '✅'): { icon: string; title: string } {
  // one own list: its emoji, as its name
  const one = cfg.todo?.listIds?.length === 1 ? cfg.todo.listIds[0] : '';
  const own = one && (cfg.todo.listIcons?.[one] || (cfg.todo.shopping?.includes(one) ? '🛒' : ''));
  return { icon: cfg.todo?.icon || own || icon, title: todoTitle(cfg.todo, cfg.todo?.listNames, fallback) };
}

/**
 * `opts`: at most `max` rows (default 6) and the done ones too (default yes). Microsoft To Do tasks a touch screen may
 * tick are drawn with `data-task` (todoTaps.ts listens for the taps).
 */
export function renderTodo(root: HTMLElement, cfg: DisplayConfig = ctx.cfg, opts: { max?: number; showDone?: boolean } = {}): void {
  const td = cfg.todo;
  const today = dateKeyInTz(now(), ctx.tz);
  const items = todoItemsOf(cfg, today, { showDone: opts.showDone });
  // a list this screen can add to stays there when it is empty, for its "+"
  const plus = td.enabled ? addButton(cfg) : '';
  const on = td.enabled && (items.length > 0 || !!plus);
  root.style.display = on ? '' : 'none';
  if (!on) return;
  const sorted = items.slice(0, opts.max ?? 6);
  // the depth of each open subtask when the done rows are hidden (.fit-2)
  const openDepth = new Map(todoNested(items.filter((i) => !i.done)).map((i) => [i.id, i.depth || 0]));
  const taps = todoTapsOn(cfg);
  const head = todoHeadOf(cfg);
  setHTML(
    root,
    `<div class="card-h${plus ? ' has-add' : ''}">${esc(head.icon)} ${esc(head.title)}${plus}</div><ul>${sorted
      .map((i) => {
        const tap = taps && i.tick;
        const failed = tap && todoFailed(i.id);
        const sub = todoSub(i, i.done ? undefined : openDepth.get(i.id));
        const cls = [i.done ? 'done' : '', tap ? 'tap' : '', failed ? 'tap-fail' : '', sub.cls.trim()].filter(Boolean).join(' ');
        const attrs = tap ? ` data-task="${esc(i.id)}" data-done="${i.done ? 1 : 0}" role="button"` : '';
        return `<li class="${cls}"${sub.style}${attrs}>${i.done ? ICON.check : ICON.circle}<span>${esc(i.text)}</span>${todoMetaHtml(i, today)}${
          failed ? `<em class="td-err">${esc(ctx.t('haErrFailed'))}</em>` : ''
        }</li>`;
      })
      .join('')}</ul>`,
  );
}
