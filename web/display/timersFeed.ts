// The kitchen timers as this screen has them (server/timers.js). The server's list is the truth, but a timer has to
// ring with or without it: what is done here shows at once and waits in a queue until the server takes it (with how
// long ago it was, so nothing is lost), the ends are followed with the page's own monotonic clock, and everything is
// kept in this browser so a reload during a cut goes on. No DOM and no timers of its own: timers.ts ticks it, and the
// tests drive it with fake clocks (server/test/touch-timers-feed.test.js).
import type { KitchenTimer, TimerOp, TimersState } from '../shared/types';
import { applyTimerOps, pruneTimers, sanitizeTimers, timersView, type TimersStore } from '../../server/core/timersCore.js';

export interface TimersFeedDeps {
  /** a clock that only goes forward (ms) */
  mono(): number;
  wall(): number;
  read(): Promise<TimersState>;
  /** null in `state`: it was not taken; `gone`: nothing to try again for */
  send(ops: TimerOp[]): Promise<{ state: TimersState | null; gone: boolean }>;
  load(): string | null;
  save(v: string | null): void;
  changed(): void;
  id(): string;
}

interface Waiting { op: TimerOp; at: number }

export class TimersFeed {
  private store: TimersStore = { rev: 0, items: [], seen: [] };
  /** the server's clock and this page's at the same moment */
  private at = { srv: 0, mono: 0 };
  private queue: Waiting[] = [];
  private sending = false;
  private reading = false;
  private again = false;
  private stale = false;
  /** the last request was answered */
  online = true;

  constructor(private d: TimersFeedDeps) {
    this.at = { srv: d.wall(), mono: d.mono() };
  }

  /** The server's clock now, however this machine's clock is set meanwhile. */
  now(): number {
    return this.at.srv + (this.d.mono() - this.at.mono);
  }

  get items(): KitchenTimer[] {
    return timersView(this.store, this.now()).items;
  }
  /** Milliseconds left; below zero: it ended that long ago. */
  left(t: KitchenTimer): number {
    return t.left ?? (t.endsAt ?? 0) - this.now();
  }
  get waiting(): boolean {
    return this.queue.length > 0;
  }

  /** What was here before a reload. */
  restore(): void {
    try {
      const m = JSON.parse(this.d.load() ?? 'null') as { srv: number; wall: number; items: unknown[]; queue: Waiting[] } | null;
      if (!m || !Number.isFinite(m.srv) || !Number.isFinite(m.wall)) return;
      const away = Math.max(0, this.d.wall() - m.wall);
      this.at = { srv: m.srv + away, mono: this.d.mono() };
      this.store = pruneTimers(sanitizeTimers({ rev: 1, items: m.items }), this.now());
      this.queue = (Array.isArray(m.queue) ? m.queue : []).filter((q) => q?.op && typeof q.op === 'object' && Number.isFinite(q.at)).slice(0, 30);
    } catch { /* nothing kept, or broken: the server has them */ }
  }

  private keep(): void {
    this.d.save(this.store.items.length || this.queue.length ? JSON.stringify({ srv: this.now(), wall: this.d.wall(), items: this.store.items, queue: this.queue }) : null);
  }

  /** The timers no longer show on this screen. */
  clear(): void {
    this.store = { rev: 0, items: [], seen: [] };
    this.queue = [];
    this.keep();
    this.d.changed();
  }

  /** Forget the names (what waits in the queue still goes to the server as it was written). */
  unname(): void {
    this.store = { ...this.store, items: this.store.items.map((t) => ({ ...t, name: '' })) };
    this.keep();
    this.d.changed();
    void this.refresh();
  }

  private take(s: TimersState): void {
    this.online = true;
    this.at = { srv: s.now, mono: this.d.mono() };
    // (`by` and `at` are the server's own; what waits here goes on top of what it says)
    this.store = sanitizeTimers({ rev: s.rev, items: s.items.map((t) => ({ ...t, left: t.left ?? null, endsAt: t.endsAt ?? null })) });
    for (const q of this.queue) this.apply(q);
    this.keep();
    this.d.changed();
  }

  private apply(q: Waiting): void {
    this.store = applyTimerOps(this.store, [{ ...q.op, oid: undefined }], { now: q.at }).state;
  }

  /** Something done here. */
  do(op: TimerOp): void {
    const q = { op: { ...op, oid: this.d.id() }, at: this.now() };
    this.queue.push(q);
    this.apply(q);
    this.keep();
    this.d.changed();
    void this.flush();
  }

  start(ms: number, name = ''): void {
    this.do({ op: 'start', id: `tm_${this.d.id()}`, ms, ...(name ? { name } : {}) });
  }

  /** Asks the server for its list. */
  async refresh(): Promise<void> {
    if (this.queue.length) return this.flush();
    if (this.reading) {
      this.again = true;
      return;
    }
    this.reading = true;
    try {
      const s = await this.d.read();
      // (something was done here while it answered: that answer is older)
      if (!this.queue.length) this.take(s);
    } catch {
      this.online = false;
    } finally {
      this.reading = false;
    }
    if (this.again) {
      this.again = false;
      return this.refresh();
    }
  }

  /** Sends what waits. */
  async flush(): Promise<void> {
    if (this.sending || !this.queue.length) return;
    this.sending = true;
    const now = this.now();
    const sent = this.queue.slice(0, 30);
    try {
      const r = await this.d.send(sent.map((q) => ({ ...q.op, ago: Math.max(0, Math.round(now - q.at)) })));
      if (r.state || r.gone) this.queue = this.queue.filter((q) => !sent.includes(q));
      if (r.state) this.take(r.state);
      else {
        this.online = r.gone;
        this.stale = r.gone;
      }
      this.keep();
    } finally {
      this.sending = false;
    }
    if (this.online && this.queue.length) return this.flush();
    // refused: what shows is not what the server has
    if (this.stale) {
      this.stale = false;
      return this.refresh();
    }
  }

  /** Every second: the ones that ended long ago go. */
  tick(): void {
    const next = pruneTimers(this.store, this.now());
    if (next === this.store) return;
    this.store = next;
    this.keep();
    this.d.changed();
  }
}
