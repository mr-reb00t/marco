// Taps on Microsoft To Do tasks (todo.touch in the display config: the screen allows touch, it is not private and the
// server may write to the list). One delegated listener on the document picks up `[data-task]` rows drawn by
// renderTodo (widgets/extras.ts) in the side card and in the Personalizado to-do card. A tap shows at once (the task
// is struck through), goes to the server, and is put back with a short note when the server says no. One tap per task
// every 700 ms, as for routines (widgets/kids.ts ChoreTaps): a finger that bounces must not tick and untick. A second
// tap while the task is still on screen puts it back (it leaves the list when the server reads the list again). A
// recurring Todoist task is not struck through for long: the server moves it to its next date and says so. A
// finger that moves away before it lifts (a swipe, taps.ts) ticks nothing.
// While night mode dims the screen a tap does nothing here: main.ts wakes the screen.
import type { DisplayConfig, TodoItem } from '../shared/types';
import { isTap } from './taps';
import { todoAncestors, todoDescendants } from '../../server/core/todoCore.js';

const TAP_LOCK_MS = 700;
/** How long the "did not work" note stays on a task. */
const NOTE_MS = 4_000;
/** A tap shown before the config says the same is kept at most this long. */
const SHOWN_MS = 10 * 60_000;

interface Host {
  /**
   * send one tap; rejects when the server says no. `moved`: a recurring task went on to its next date, not done.
   * `undoOn`: it takes back a tap made on that screen (a carousel may show another one by now)
   */
  send(id: string, done: boolean, undoOn?: string): Promise<{ moved?: boolean } | void>;
  /** draw the to-do lists again */
  redraw(): void;
  /** taps may go out now (online, not the admin's preview) */
  allowed(): boolean;
}

/** A task of a Microsoft To Do, Google Tasks, Todoist or Home Assistant list (the server's opaque id), not an item typed in the admin (core microsoftGraph.js). */
export const isListTask = (id: string): boolean => typeof id === 'string' && /^(?:ms|gt|td|ht)_/.test(id);

let host: Host | null = null;
const shown = new Map<string, { done: boolean; at: number }>();
const locks = new Map<string, number>();
const notes = new Map<string, number>();
/** The items of the last todoView (a tap looks up the family of its task there). */
let lastItems: TodoItem[] = [];

/** Taps are on for this config: the server allows them on this screen and the display may send them. */
export function todoTapsOn(cfg: DisplayConfig): boolean {
  return !!cfg.todo?.touch && !!host?.allowed();
}

/**
 * The items with the taps not confirmed yet laid over them (a tap the config already shows is forgotten). A Todoist
 * or Google task ticked here takes its subtasks with it (#60), so they show struck through with it at once (and a
 * Todoist task unticked reopens its parents), before the server says so.
 */
export function todoView(items: TodoItem[]): TodoItem[] {
  lastItems = items;
  const out = laidOver(items);
  const family = new Map<string, boolean>();
  for (const [id, s] of shown) {
    // Todoist: closing closes the subtasks, reopening reopens the parents. Google: a done task's subtasks are done
    // for the Tasks app too (core googleTasks.js), reopening it changes nothing above it
    const sub = id.startsWith('td_') || (id.startsWith('gt_') && s.done);
    if (!sub) continue;
    for (const f of s.done ? todoDescendants(out, id) : todoAncestors(out, id)) if (!shown.has(f)) family.set(f, s.done);
  }
  return family.size ? out.map((it) => (family.has(it.id) && it.done !== family.get(it.id) ? { ...it, done: family.get(it.id)! } : it)) : out;
}

function laidOver(items: TodoItem[]): TodoItem[] {
  const now = Date.now();
  return items.map((it) => {
    const s = shown.get(it.id);
    if (!s) return it;
    if (s.done === it.done || now - s.at > SHOWN_MS) {
      shown.delete(it.id);
      return it;
    }
    return { ...it, done: s.done };
  });
}

/** The task's last tap did not work (shown for a few seconds). */
export function todoFailed(id: string): boolean {
  const until = notes.get(id);
  if (until && until > Date.now()) return true;
  notes.delete(id);
  return false;
}

function onTap(e: PointerEvent): void {
  const row = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-task]');
  // a stroke that starts on the row (a swipe of the carousel) is not a tap
  if (!row || !host || !host.allowed() || !isTap(e) || document.documentElement.classList.contains('night')) return;
  const id = row.dataset.task || '';
  const now = Date.now();
  if (!id || now - (locks.get(id) ?? 0) < TAP_LOCK_MS) return;
  locks.set(id, now);
  const done = row.dataset.done !== '1';
  // a tap waiting on a task's family that says the opposite gives way to this one (#60): unticking a subtask of a
  // parent ticked a moment ago reopens the parent, ticking a parent closes subtasks unticked a moment ago
  for (const f of done ? todoDescendants(lastItems, id) : todoAncestors(lastItems, id)) if (shown.get(f)?.done === !done) shown.delete(f);
  void put(id, done, now);
}

/** The undo of a tap made on `screen`: the task the other way, shown and sent like one. True when the server took it. */
export const todoSet = (id: string, done: boolean, screen: string): Promise<boolean> => put(id, done, Date.now(), screen);

function put(id: string, done: boolean, now: number, undoOn?: string): Promise<boolean> {
  shown.set(id, { done, at: now });
  notes.delete(id);
  host!.redraw();
  return host!.send(id, done, undoOn).then((r) => {
    // the config on its way shows the task again with its next date: nothing struck through to keep
    if (r && r.moved && shown.get(id)?.at === now) shown.delete(id);
    return true;
  }, () => {
    if (shown.get(id)?.at === now) shown.delete(id);
    notes.set(id, Date.now() + NOTE_MS);
    host?.redraw();
    setTimeout(() => host?.redraw(), NOTE_MS + 50);
    return false;
  });
}

/** Start listening (once). */
export function initTodoTaps(h: Host): void {
  if (!host) document.addEventListener('pointerup', onTap);
  host = h;
}
