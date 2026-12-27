// The lists on a phone or in the admin: what the server says, with this device's changes that it has not confirmed yet
// laid over it. A change shows at once, waits in a queue and is sent again until the server takes it, so the page works
// while the connection drops in a shop (the queue and the last lists stay in this browser, also after closing the page).
// Every added item carries its own id, so one that is sent twice is on the list once. News from others comes on a
// request that the server answers when something changes (GET …/lists?rev=).
import type { AisleId, ListItem, ListOp, ListOpResult, ListOpsResponse, ListsState, ListWithItems } from '../shared/types';
import { aisleOf, applyListOp, itemKey, LOCAL_LIST, type ListsData } from '../../server/core/listsCore.js';

/** One request of the page this runs in, with its own credentials. Rejects with { status, code }; status 0 = no answer. */
export type ListsCall = <T>(method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal) => Promise<T>;

export interface ListsView {
  state: ListsState | null;
  /** every list with this device's changes on it */
  lists: ListWithItems[];
  offline: boolean;
  /** changes not sent yet */
  pending: number;
  /** the server did not take a change ('todo_full' or another code), for a few seconds; '' = all well */
  refused: string;
}

interface Options {
  /** /api/member/lists, /api/family/lists or /api/admin/lists */
  base: string;
  call: ListsCall;
  /** where this browser keeps the lists and the queue; '' = nowhere (the admin) */
  storage?: string;
  /** the credential of the person or page they are for: what another one left in this browser is neither shown nor sent */
  owner?: string;
  /** the server refuses this page (no permission any more, a wrong link): the page decides what to show */
  denied?: (e: unknown) => void;
  /** a new state of the server */
  synced?: (s: ListsState) => void;
}

const RETRY_MS = [1500, 3000, 6000, 12_000];
const WAIT_TIMEOUT_MS = 40_000;
const SEND_TIMEOUT_MS = 15_000;
const BATCH = 50;

const statusOf = (e: unknown) => Number((e as { status?: number } | null)?.status) || 0;
const codeOf = (e: unknown) => String((e as { code?: string } | null)?.code ?? '');

/** An id for an item made here: t_ and 16 random hex digits (no crypto API needed on plain http pages). */
export const newItemId = () => `t_${Array.from({ length: 16 }, () => Math.floor(Math.random() * 16).toString(16)).join('')}`;

/** A mark for `owner` in this browser, which has the credential itself in its own place. */
function markOf(owner: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < owner.length; i++) h = Math.imul(h ^ owner.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** Forget the lists and the queue this browser keeps under `storage`. */
export function forgetLists(storage: string): void {
  try {
    for (const k of ['state', 'queue', 'owner']) localStorage.removeItem(`${storage}.${k}`);
  } catch {
    /* storage off: nothing kept */
  }
}

export class ListsClient {
  private o: Options;
  private mark: string;
  private state: ListsState | null = null;
  private held: ListsState | null = null;
  private queue: ListOp[] = [];
  private offline = false;
  private refused = '';
  private sending = false;
  private tries = 0;
  private running = false;
  private gone = false;
  private wait: AbortController | null = null;
  private wake: (() => void) | null = null;
  private subs = new Set<() => void>();
  private cached: ListsView | null = null;

  constructor(o: Options) {
    this.o = o;
    this.mark = markOf(o.owner ?? '');
    if (!o.storage) return;
    try {
      if (localStorage.getItem(`${o.storage}.owner`) !== this.mark) {
        forgetLists(o.storage);
        localStorage.setItem(`${o.storage}.owner`, this.mark);
      }
      const s = JSON.parse(localStorage.getItem(`${o.storage}.state`) || 'null');
      if (s && Array.isArray(s.lists)) this.state = { ...s, rev: '' };
      const q = JSON.parse(localStorage.getItem(`${o.storage}.queue`) || '[]');
      if (Array.isArray(q)) this.queue = q;
    } catch {
      /* a private window or a broken value: start from the server */
    }
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => void this.subs.delete(fn);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    document.addEventListener('visibilitychange', this.nudge);
    addEventListener('online', this.nudge);
    void this.loop();
    void this.flush();
  }

  stop(): void {
    this.running = false;
    document.removeEventListener('visibilitychange', this.nudge);
    removeEventListener('online', this.nudge);
    this.wait?.abort();
    this.wake?.();
  }

  /** Forget what this browser keeps (this phone signed out or lost its access). */
  forget(): void {
    this.stop();
    this.gone = true;
    this.queue = [];
    this.state = null;
    this.changed();
    if (this.o.storage) forgetLists(this.o.storage);
  }

  view(): ListsView {
    if (this.cached) return this.cached;
    const state = this.state;
    let lists = state?.lists ?? [];
    if (state && this.queue.length) {
      const d = dataOf(state);
      for (const op of this.queue) applyListOp(d, op, { newId: newItemId, now: Date.now() });
      lists = state.lists.map((l) => withItems(l, d, state));
    }
    return (this.cached = { state, lists, offline: this.offline, pending: this.queue.length, refused: this.refused });
  }

  /** Make a change. What it did to the lists as this page shows them. */
  push(op: ListOp): ListOpResult {
    if (op.op === 'add' && !op.id) op = { ...op, id: newItemId() };
    let r: ListOpResult = { ok: true };
    if (this.state) {
      const now = this.view();
      const d = dataOf({ ...this.state, lists: now.lists });
      r = applyListOp(d, op, { newId: newItemId, now: Date.now() });
      if (r.error) return r;
    }
    this.queue.push(op);
    this.keep('queue', this.queue);
    this.changed();
    void this.flush();
    return r;
  }

  /** A state that came with another answer (the ingredients of the meals, a new list). */
  take(s: ListsState): void {
    if (this.sending) this.held = s;
    else this.set(s);
  }

  private set(s: ListsState): void {
    if (this.gone) return;
    this.state = s;
    this.held = null;
    this.keep('state', s);
    this.o.synced?.(s);
    this.changed();
  }

  private keep(what: 'state' | 'queue', v: unknown): void {
    if (!this.o.storage || this.gone) return;
    try {
      // (another tab of this browser may be somebody else's by now)
      if (localStorage.getItem(`${this.o.storage}.owner`) === this.mark) localStorage.setItem(`${this.o.storage}.${what}`, JSON.stringify(v));
    } catch {
      /* a private window or no room: it lives as long as the page */
    }
  }

  private changed(): void {
    this.cached = null;
    for (const fn of [...this.subs]) fn();
  }

  private setOffline(v: boolean): void {
    if (this.offline === v) return;
    this.offline = v;
    this.changed();
  }

  /** Back on screen or online again: do not wait for the next try. */
  private nudge = (): void => {
    if (document.visibilityState !== 'visible') {
      // a hidden page asks nothing
      this.wait?.abort();
      return;
    }
    this.tries = 0;
    this.wake?.();
    void this.flush();
  };

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => {
      const done = () => {
        clearTimeout(t);
        if (this.wake === done) this.wake = null;
        resolve();
      };
      const t = setTimeout(done, ms);
      this.wake = done;
    });
  }

  private async loop(): Promise<void> {
    let fails = 0;
    while (this.running) {
      if (document.visibilityState !== 'visible') {
        await this.sleep(60_000);
        continue;
      }
      const rev = (this.held ?? this.state)?.rev ?? '';
      const at = Date.now();
      const ctl = new AbortController();
      this.wait = ctl;
      const timer = setTimeout(() => ctl.abort(), WAIT_TIMEOUT_MS);
      try {
        const s = await this.o.call<ListsState>('GET', `${this.o.base}${rev ? `?rev=${encodeURIComponent(rev)}` : ''}`, undefined, ctl.signal);
        fails = 0;
        this.setOffline(false);
        if (Array.isArray(s.lists)) this.take(s);
        // a server with no room to wait answers at once: ask again a little later
        else if (Date.now() - at < 1000) await this.sleep(3000);
      } catch (e) {
        if (!this.running) break;
        const st = statusOf(e);
        if (st === 401 || st === 403 || st === 404) {
          this.o.denied?.(e);
          await this.sleep(30_000);
          continue;
        }
        if (document.visibilityState !== 'visible') continue;
        if (st !== 429) this.setOffline(true);
        await this.sleep(st === 429 ? 20_000 : RETRY_MS[Math.min(fails++, RETRY_MS.length - 1)]);
      } finally {
        clearTimeout(timer);
        this.wait = null;
      }
    }
  }

  private async flush(): Promise<void> {
    if (this.sending || !this.queue.length) return;
    this.sending = true;
    const batch = this.queue.slice(0, BATCH);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), SEND_TIMEOUT_MS);
    let again = 0;
    try {
      const r = await this.o.call<ListOpsResponse>('POST', `${this.o.base}/ops`, { ops: batch }, ctl.signal);
      this.tries = 0;
      this.offline = false;
      this.drop(batch.length);
      this.held = null;
      this.set(r.state);
      // someone else took the item off meanwhile: nothing to say, the list shows it
      const bad = r.results.find((x) => x.error && x.error !== 'not_found');
      if (bad) this.refuse(bad.error!);
    } catch (e) {
      const st = statusOf(e);
      if (st >= 400 && st < 500 && st !== 429 && st !== 408) {
        // it will never be taken
        this.drop(batch.length);
        if (st === 401 || st === 403) this.o.denied?.(e);
        else this.refuse(codeOf(e) || 'failed');
        this.changed();
      } else {
        if (st !== 429) this.offline = true;
        again = st === 429 ? 20_000 : RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)];
        this.changed();
      }
      if (this.held) this.set(this.held);
    } finally {
      clearTimeout(timer);
      this.sending = false;
    }
    if (!this.queue.length) return;
    if (again) setTimeout(() => void this.flush(), again);
    else void this.flush();
  }

  private refuse(code: string): void {
    this.refused = code;
    this.changed();
    setTimeout(() => {
      this.refused = '';
      this.changed();
    }, 6000);
  }

  private drop(n: number): void {
    this.queue = this.queue.slice(n);
    this.keep('queue', this.queue);
  }
}

/** The lists of a state in the shape the shared rules work on. */
function dataOf(s: ListsState): ListsData {
  return {
    boards: s.lists.filter((l) => l.id !== LOCAL_LIST).map(({ id, name, kind, emoji }) => ({ id, name, kind, emoji })),
    items: s.lists.flatMap((l) => l.items.map(({ aisle, ...i }) => ({ ...i, ...(l.id === LOCAL_LIST ? {} : { board: l.id }) }))),
    aisles: { ...s.aisles },
    // an add of the queue the server already took (its answer got lost) changes nothing here either
    alias: { ...s.applied },
  };
}

function withItems(l: ListWithItems, d: ListsData, s: ListsState): ListWithItems {
  const known = new Map(l.items.map((i) => [i.id, i]));
  const items: ListItem[] = d.items.filter((i) => (i.board ?? LOCAL_LIST) === l.id).map(({ board, ...i }) => {
    if (l.kind !== 'shopping') return i;
    const was = known.get(i.id);
    const fix: AisleId | undefined = d.aisles?.[itemKey(i.text)];
    return { ...i, aisle: fix ?? (was && was.text === i.text && was.aisle ? was.aisle : aisleOf(i.text, d.aisles, s.lang)) };
  });
  if (!l.suggest) return { ...l, items };
  const on = new Set(items.filter((i) => !i.done).map((i) => itemKey(i.text)));
  return { ...l, items, suggest: l.suggest.filter((x) => !on.has(itemKey(x))) };
}
