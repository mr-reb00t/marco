// The note a screen shows when what is on it is old: "Offline · last updated 3 hours ago", small, next to the
// offline dot. From the first moment on a screen that started without the server; on one that was already running,
// once the server has been away for a while (before that the dot alone says it, as always).
import type { Lang } from '../../shared/types';
import { LOCALES } from '../../shared/i18n';
import { ctx } from '../ctx';

/** A running screen says how old its data is after this long without the server. */
export const NOTE_AFTER_MS = 15 * 60_000;

/** "3 hours ago" in `lang`, for an age in ms. */
export function agoText(lang: Lang, ms: number): string {
  const f = new Intl.RelativeTimeFormat(LOCALES[lang], { numeric: 'always' });
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 60) return f.format(-min, 'minute');
  const h = Math.round(min / 60);
  return h < 48 ? f.format(-h, 'hour') : f.format(-Math.round(h / 24), 'day');
}

export class OfflineNote {
  private timer: ReturnType<typeof setInterval> | null = null;
  private since = 0;
  private atOnce = false;

  constructor(private el: HTMLElement) {}

  /** The server is away. `since`: when it last answered (0: not known); `atOnce`: the screen started without it. */
  start(since: number, atOnce: boolean): void {
    this.since = since;
    this.atOnce = atOnce;
    this.timer ??= setInterval(() => this.draw(), 30_000);
    this.draw();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.el.classList.remove('show');
  }

  private draw(): void {
    const age = this.since ? Math.max(0, Date.now() - this.since) : 0;
    const show = this.atOnce || age >= NOTE_AFTER_MS;
    if (show) this.el.textContent = this.since ? ctx.t('offlineSince', { ago: agoText(ctx.lang, age) }) : ctx.t('offline');
    this.el.classList.toggle('show', show);
  }
}
