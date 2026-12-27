// What the household cards of a Personalizado screen show: the guest wifi's code, the bins, the notes, the shifts and
// the timetable (docs/API.md "Household cards"). One request for the whole screen, GET /api/display/house, asked for
// when the screen or its config changes, on the live `cards` event, when a calendar the cards may read changes, and
// every REFRESH_MS. A finger on a note goes the other way: POST /api/display/note, one line at a time.
// The demo (?demo=1) answers from mockHouse.ts and keeps what is drawn on this page only.
import { canvasCards } from '../../server/core/canvasCore.js';
import { drawOnNote } from '../../server/core/notesCore.js';
import type { DisplayCanvasItem, DisplayConfig, DisplayNote, DrawRequest, DrawResponse, HouseResponse } from '../shared/types';
import { getJSON } from './api';
import { authHeaders, isPreview, withScreen } from './identity';

/** The kinds this feed is for (the Luna card needs no server). */
export const HOUSE_KIND = /^(?:wifi|bins|note|family\.(?:shifts|timetable))$/;

/** Why a line was not kept: the note is another drawing by now, full, or the server did not answer. */
export type DrawError = 'stale' | 'full' | 'failed';
export type DrawResult = { note: DisplayNote; id?: string; error?: undefined } | { error: DrawError; note?: DisplayNote };

/** What the household cards read (widgets/canvas/types.ts AdapterEnv.house). */
export interface HouseSource {
  /** undefined before the first answer; null when there is none */
  data(): HouseResponse | null | undefined;
  /** a finger may write on this screen's notes now */
  canDraw(): boolean;
  draw(op: DrawRequest): Promise<DrawResult>;
  /** ask again now */
  refresh(): void;
}

const REFRESH_MS = 10 * 60_000;
const RETRY_MS = 60_000;
const CALENDAR_MS = 3000;

export class HouseFeed implements HouseSource {
  private screenId = '';
  private sig = '';
  private kinds = new Set<string>();
  /** the last answer of each screen seen (a carousel comes back to one: it shows at once, then it is asked again) */
  private kept = new Map<string, HouseResponse | null>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private asked = 0;
  private busy = false;
  private again = false;
  private cfg: DisplayConfig | null = null;
  /** the demo's answer (?demo=1): no server */
  demo: ((cfg: DisplayConfig) => HouseResponse) | null = null;

  constructor(private changed: () => void) {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && this.kinds.size && Date.now() - this.asked > REFRESH_MS / 2) this.refresh();
    });
  }

  config(cfg: DisplayConfig): void {
    this.cfg = cfg;
    const cards = (canvasCards(cfg.canvas?.items) as DisplayCanvasItem[]).filter((it) => HOUSE_KIND.test(it.kind) && !it.disabled);
    this.kinds = new Set(cards.map((c) => c.kind));
    const screen = cfg.screenId ?? '';
    const sig = this.kinds.size ? `${screen}|${cfg.revision}|${cfg.privacy?.active ? 1 : 0}|${cards.map((c) => `${c.id}:${c.v}`).join(',')}` : '';
    if (sig === this.sig) return;
    const other = screen !== this.screenId;
    this.sig = sig;
    this.screenId = screen;
    // gone private: what the cards showed goes at once
    if (cfg.privacy?.active) this.kept.delete(screen);
    if (!sig) {
      if (this.timer) clearTimeout(this.timer);
      this.timer = null;
      return;
    }
    if (other || cfg.privacy?.active) this.changed();
    this.refresh();
  }

  /** Private mode began on `screenId`: what its cards showed goes (an answer still on its way too: `sig`). */
  forget(screenId: string): void {
    this.kept.delete(screenId);
    if (screenId === this.screenId) this.sig = '';
  }

  /** The screen's calendars changed: the bins and the days off may come from one. */
  calendars(): void {
    if (this.kinds.has('bins') || this.kinds.has('family.timetable')) this.later(CALENDAR_MS);
  }

  refresh(): void {
    if (!this.kinds.size || !this.cfg) return;
    if (this.demo) {
      if (!this.kept.has(this.screenId)) this.put(this.screenId, this.demo(this.cfg));
      return;
    }
    if (this.busy) {
      this.again = true;
      return;
    }
    if (document.hidden) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.busy = true;
    this.asked = Date.now();
    const screen = this.screenId;
    const sig = this.sig;
    getJSON<HouseResponse>(withScreen(`/api/display/house${isPreview ? '?preview=1' : ''}`), 20000)
      .then((r) => {
        // (asked before the screen went private or changed: not for what is on now)
        if (this.sig !== sig) this.again = true;
        else {
          this.put(screen, r && typeof r === 'object' && typeof r.today === 'string' ? r : null);
          this.later(REFRESH_MS * (0.9 + Math.random() * 0.2));
        }
      }, () => {
        // no answer: what is on screen stays
        if (this.sig === sig && !this.kept.has(screen)) this.put(screen, null);
        this.later(RETRY_MS);
      })
      .finally(() => {
        this.busy = false;
        if (this.again) {
          this.again = false;
          this.refresh();
        }
      });
  }

  private later(ms: number): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.refresh();
    }, ms);
  }

  private put(screen: string, data: HouseResponse | null): void {
    const before = JSON.stringify(this.kept.get(screen) ?? null);
    const first = !this.kept.has(screen);
    this.kept.set(screen, data);
    if (screen === this.screenId && (first || JSON.stringify(data) !== before)) this.changed();
  }

  data(): HouseResponse | null | undefined {
    return this.kept.get(this.screenId);
  }

  canDraw(): boolean {
    return !isPreview && !this.cfg?.privacy?.active && this.data()?.draw === true;
  }

  /** The note as an answer says it is now. */
  private setNote(screen: string, id: string, note: DisplayNote): void {
    const d = this.kept.get(screen);
    const old = d?.notes?.[id];
    // answers may come out of order: an older one never puts back what a newer one changed
    if (d && old && note.rev >= old.rev) this.put(screen, { ...d, notes: { ...d.notes, [id]: note } });
  }

  async draw(op: DrawRequest): Promise<DrawResult> {
    const screen = this.screenId;
    if (this.demo) {
      const note = this.data()?.notes?.[op.note];
      if (!note) return { error: 'failed' };
      const r = drawOnNote(note, op);
      if (!r.note) return { error: r.error === 'bad_op' ? 'failed' : r.error, note };
      this.setNote(screen, op.note, r.note);
      return { note: r.note, ...(r.id ? { id: r.id } : {}) };
    }
    try {
      const r = await fetch(withScreen('/api/display/note'), {
        method: 'POST', cache: 'no-store', headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...authHeaders() }, body: JSON.stringify(op),
      });
      const b = (await r.json()) as Partial<DrawResponse> & { code?: string };
      if (b.note) this.setNote(screen, op.note, b.note);
      if (r.ok && b.note) return { note: b.note, ...(b.id ? { id: b.id } : {}) };
      return { error: b.code === 'stale' || b.code === 'full' ? b.code : 'failed', ...(b.note ? { note: b.note } : {}) };
    } catch {
      return { error: 'failed' };
    }
  }
}
