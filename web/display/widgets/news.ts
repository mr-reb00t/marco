// News ticker: headline + one-line summary, rotating with a smooth slide/crossfade.
import type { DisplayConfig, NewsItem, NewsResponse } from '../../shared/types';
import { ctx } from '../ctx';
import { el, esc, reducedMotion } from '../dom';
import { refreshMarquee } from '../marquee';
import { calTouchOn, calTouchWakes, repaintPanel, showPanel } from '../calTouch';
import { formatTime, relativeDayLabel, dateKeyInTz } from '../../shared/i18n';
import { isTap } from '../taps';

const STEP = (d: 1 | -1) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'}" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>`;

/** The sheet of a headline (touch, #51): its source and time, the whole title and summary, the one before and after. */
export function newsSheetHtml(items: NewsItem[], i: number, cfg: DisplayConfig): string {
  const it = items[i];
  if (!it) return '';
  const { t, tz, lang } = ctx;
  const ms = Date.parse(it.date);
  let when = '';
  if (Number.isFinite(ms)) {
    const d = new Date(ms);
    const today = dateKeyInTz(new Date(), tz);
    when = `${relativeDayLabel(lang, dateKeyInTz(d, tz), today)} ${formatTime(d, tz, cfg.datetime.format24, cfg.datetime.showAmPm)}`;
  }
  const head = [it.source || t('news'), when].filter(Boolean).map((x) => `<span>${esc(x)}</span>`).join('');
  const nav = items.length > 1
    ? `<div class="cs-news-nav"><button type="button" class="cs-nb" data-news-step="-1" aria-label="${esc(t('touchPrev'))}">${STEP(-1)}</button>`
      + `<span class="cs-news-n">${i + 1} / ${items.length}</span>`
      + `<button type="button" class="cs-nb" data-news-step="1" aria-label="${esc(t('touchNext'))}">${STEP(1)}</button></div>`
    : '';
  return `<div class="cs-news"><div class="cs-news-src">${head}</div><h2 class="cs-title">${esc(it.title)}</h2>`
    + (it.summary ? `<div class="cs-news-sum">${esc(it.summary)}</div>` : '')
    + `${nav}</div>`;
}

export class News {
  private items: NewsItem[] = [];
  private idx = -1;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private stage: HTMLElement;
  private bar: HTMLElement;
  private cur: HTMLElement | null = null;
  private sig = '';

  /** The settings this ticker reads (the screen's, or a canvas item's merged over them). */
  private readonly cfg: () => DisplayConfig;

  /** `opts.cfg`: where the settings come from (default: the screen's, ctx.cfg); every read, timers included, goes through it. */
  constructor(private root: HTMLElement, opts: { cfg?: () => DisplayConfig } = {}) {
    this.cfg = opts.cfg ?? (() => ctx.cfg);
    root.classList.add('news');
    root.innerHTML = `<div class="news-stage"></div><div class="news-bar"><i></i></div>`;
    this.stage = root.querySelector('.news-stage')!;
    this.bar = root.querySelector('.news-bar i')!;
    root.addEventListener('pointerup', (e) => this.onUp(e));
  }

  /** Touch (#51): a tap on the headline opens it whole, with the ones before and after. */
  private onUp(e: PointerEvent): void {
    if (!calTouchOn(this.cfg()) || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
    const items = this.items.slice();
    if (!items.length || this.idx < 0) return;
    // the first tap on a dimmed screen only wakes it
    if (calTouchWakes()) return;
    let i = Math.min(this.idx, items.length - 1);
    showPanel({
      cls: 'cs-news-card',
      html: () => newsSheetHtml(items, i, this.cfg()),
      tap: (t) => {
        const b = t.closest<HTMLElement>('[data-news-step]');
        if (!b) return false;
        i = (i + Number(b.dataset.newsStep) + items.length) % items.length;
        repaintPanel();
        return true;
      },
    });
  }

  setData(n: NewsResponse | null): void {
    const enabled = this.cfg().news.enabled && !!n && n.items?.length > 0;
    this.root.style.display = enabled ? '' : 'none';
    this.root.classList.toggle('news-tap', enabled && calTouchOn(this.cfg()));
    if (!enabled) {
      this.stop();
      return;
    }
    const sig = n!.items.map((i) => i.id).join('|');
    if (sig === this.sig) {
      // re-enabled after being hidden: the rotation timer was stopped, restart it
      if (!this.timer) this.next();
      return;
    }
    this.sig = sig;
    const curId = this.items[this.idx]?.id;
    this.items = n!.items.slice();
    const keep = this.items.findIndex((i) => i.id === curId);
    this.idx = keep >= 0 ? keep : -1;
    if (keep < 0 || !this.cur || !this.timer) this.next();
  }

  /** Stop rotating (a canvas widget removed from the screen). */
  destroy(): void {
    this.stop();
    this.items = [];
    this.sig = '';
  }

  private stop() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  next(): void {
    this.stop();
    if (!this.items.length) return;
    this.idx = (this.idx + 1) % this.items.length;
    const it = this.items[this.idx];
    const node = el(
      'div',
      'news-item',
      `<div class="news-h"><span class="news-src">${esc(it.source || ctx.t('news'))}</span><span class="news-n">${this.idx + 1}/${this.items.length}</span></div>
       <div class="news-title">${esc(it.title)}</div>${it.summary ? `<div class="news-sum">${esc(it.summary)}</div>` : ''}`,
    );
    const old = this.cur;
    this.stage.appendChild(node);
    this.cur = node;
    const anim = !reducedMotion();
    if (old) {
      if (anim) {
        old.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-14px)' }], {
          duration: 700, easing: 'ease-in', fill: 'forwards',
        }).onfinish = () => old.remove();
        node.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], {
          duration: 900, delay: 350, easing: 'cubic-bezier(.2,.8,.2,1)', fill: 'backwards',
        });
      } else old.remove();
    }
    const sec = this.cfg().news.rotateSec;
    // a headline too long for one line slides once to its end before the next item (marquee.ts)
    node.dataset.mqUntil = String(Date.now() + sec * 1000);
    refreshMarquee();
    if (anim) {
      this.bar.getAnimations().forEach((a) => a.cancel());
      this.bar.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: sec * 1000, easing: 'linear' });
    }
    this.timer = setTimeout(() => this.next(), sec * 1000);
  }
}
