// Agenda list view (today / tomorrow / next days) with big emojis.
// How far it looks ahead is calendar.agendaDays (agendaFill.ts): a number of days, or 'auto', which lays every
// candidate day out in a hidden copy of the agenda, keeps the leading day blocks that fit whole and shows those.
import type { AgendaDays, DisplayConfig } from '../../shared/types';
import { agendaHorizon, agendaKeep } from '../agendaFill';
import { calTouchJoin, calTouchOn, calTouchWakes, changed as calTouchChanged, eidAttr, rangeEvents, tapZone, tdayAttr } from '../calTouch';
import { agendaAllowed, agendaStart } from '../calTouchCore';
import { addDays, diffDays, relativeDayLabel, weekdayName, keyToUTC, monthName } from '../../shared/i18n';
import { chipColors } from '../color';
import { ctx } from '../ctx';
import { esc, reconcile, type Spec } from '../dom';
import { type NEvent, normalizeEvents, sortForDay, timeLabel } from '../eventModel';
import { swipeArea } from '../strokes';
import { isTap } from '../taps';
import type { Tick } from '../time';

export class Agenda {
  /** Hidden copy of the agenda the 'auto' days are measured in (created on first use). */
  private probe: HTMLElement | null = null;
  /** Last 'auto' measurement: what was laid out (the day blocks, the box, the look) and how many blocks fit. */
  private fill: { sig: string; keep: number } | null = null;

  /** The settings this agenda reads (the screen's, or a canvas item's merged over them). */
  private readonly cfg: () => DisplayConfig;
  /** Touch (#51), the Agenda layout only: weeks moved from today, the buttons, leaving the idle rule, a moved range. */
  private navOff = 0;
  private navOn = false;
  private navSet: { today: string; horizon: number } | null = null;
  private leave: (() => void) | null = null;
  private awayNorm: { src: unknown; tz: string; out: NEvent[] } | null = null;
  private last: { events: NEvent[]; tick: Tick } | null = null;

  /**
   * `days`: a fixed number of days (the side agenda), or omitted to follow calendar.agendaDays.
   * `cfg`: where the settings come from (default: the screen's, ctx.cfg); every read goes through it.
   */
  /**
   * `legend: false`: never the legend line (the small side agenda), whatever calendar.showLegend says.
   * `touch: false`: never takes taps (the night bedside view), whatever screen.touch says.
   * `nav`: with touch on, Previous / Today / Next move it a week at a time (the Agenda layout); `redraw` draws again.
   */
  constructor(private root: HTMLElement, private opts: { days?: number; compact?: boolean; maxPerDay?: number; legend?: boolean; cfg?: () => DisplayConfig; touch?: boolean; nav?: boolean; redraw?: () => void }) {
    this.cfg = opts.cfg ?? (() => ctx.cfg);
    root.classList.add('agenda');
    if (opts.compact) root.classList.add('compact');
  }

  render(events: NEvent[], tick: Tick): void {
    this.last = { events, tick };
    const setting: AgendaDays | number = this.opts.days ?? this.cfg().calendar.agendaDays ?? 'auto';
    const horizon = agendaHorizon(setting);
    const today = tick.dayKey;
    const on = this.opts.touch !== false && calTouchOn();
    this.syncNav(on && !!this.opts.nav);
    // another setting or a new day can leave a moved agenda out of range: back to today
    if (this.navOff && !agendaAllowed(today, this.navOff, horizon)) {
      this.navOff = 0;
      calTouchChanged();
    }
    this.navSet = { today, horizon };
    const start = this.navOff ? agendaStart(today, this.navOff) : today;
    const evs = this.navOff ? this.awayEvents(start, horizon, events) : events;
    this.root.classList.toggle('ag-away', this.navOff !== 0);
    if (!this.navOff) this.root.classList.remove('cal-loading');
    // touch (#51): a row opens its event, a day's heading or its "+N more" the list of that day
    const touch = tapZone(this.root, on, { today, events: evs });
    const { specs, offsets } = this.days(evs, tick, horizon, touch, start);
    const head = [this.navOn ? this.navSpec(today, horizon) : null, this.legend()].filter((x): x is Spec => !!x);
    let shown = specs;
    if (setting === 'auto' && specs.length) shown = specs.slice(0, this.autoKeep(specs, offsets, head));
    if (!shown.length) shown = [{ key: 'empty', className: 'ag-empty big', html: esc(ctx.t(this.navOff ? 'noEvents' : 'noUpcoming')) }];
    reconcile(this.root, [...head, ...shown], { flip: true });
  }

  // ------------------------------------------------------------------------------------------------ touch (#51)
  /** The buttons on or off (touch on the Agenda layout): the listener and the idle rule go with them. */
  private syncNav(on: boolean): void {
    if (on === this.navOn) return;
    this.navOn = on;
    if (on) {
      this.root.addEventListener('pointerup', this.onUp);
      this.leave = calTouchJoin({ away: () => this.navOff !== 0, home: () => this.move(0) });
      swipeArea(this.root, {
        setting: 'swipeCalendar',
        can: (dir) => !!this.navSet && agendaAllowed(this.navSet.today, this.navOff + dir, this.navSet.horizon),
        go: (dir) => this.move(dir),
        parts: () => Array.from(this.root.querySelectorAll<HTMLElement>(':scope > .ag-day')),
      });
      return;
    }
    this.root.removeEventListener('pointerup', this.onUp);
    swipeArea(this.root, null);
    this.navOff = 0;
    this.awayNorm = null;
    this.root.classList.remove('ag-away', 'cal-loading');
    const leave = this.leave;
    this.leave = null;
    leave?.();
  }

  /** Previous / Today / Next over the day blocks. */
  private navSpec(today: string, horizon: number): Spec {
    const t = ctx.t;
    const dis = (off: number) => (agendaAllowed(today, off, horizon) ? '' : ' disabled');
    return {
      key: 'nav',
      className: 'cal-nav ag-nav',
      html: `<button type="button" class="cal-nb" data-nav="-1" aria-label="${esc(t('touchPrev'))}"${dis(this.navOff - 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button>`
        + `<button type="button" class="cal-today${this.navOff ? ' is-away' : ''}" data-nav="0">${esc(t('today'))}</button>`
        + `<button type="button" class="cal-nb" data-nav="1" aria-label="${esc(t('touchNext'))}"${dis(this.navOff + 1)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`,
    };
  }

  /** The events of a moved agenda: its days are read once (the screen's events stand in meanwhile). */
  private awayEvents(start: string, horizon: number, fallback: NEvent[]): NEvent[] {
    const raw = rangeEvents(start, addDays(start, horizon + 1), () => this.redraw());
    this.root.classList.toggle('cal-loading', !raw);
    if (!raw) return fallback;
    if (!this.awayNorm || this.awayNorm.src !== raw || this.awayNorm.tz !== ctx.tz) this.awayNorm = { src: raw, tz: ctx.tz, out: normalizeEvents(raw, ctx.tz) };
    return this.awayNorm.out;
  }

  private redraw(): void {
    if (this.opts.redraw) this.opts.redraw();
    else if (this.last) this.render(this.last.events, this.last.tick);
  }

  /** Move by `dir` weeks (0: back to today). */
  private move(dir: number): void {
    const s = this.navSet;
    const off = dir === 0 ? 0 : this.navOff + dir;
    if (off === this.navOff || (s && !agendaAllowed(s.today, off, s.horizon))) return;
    this.navOff = off;
    if (dir !== 0) calTouchChanged();
    this.redraw();
  }

  private onUp = (e: PointerEvent): void => {
    if (!this.navOn || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
    const nav = (e.target as Element | null)?.closest<HTMLButtonElement>('[data-nav]');
    if (!nav || !this.root.contains(nav) || nav.disabled) return;
    // the first tap on a dimmed screen only wakes it
    if (calTouchWakes()) return;
    this.move(Number(nav.dataset.nav) || 0);
  };

  /** calendar.showLegend: a line over the day blocks with each calendar's colour and name (as the month view's). */
  private legend(): Spec | null {
    const c = this.cfg().calendar;
    if (this.opts.legend === false || !c.showLegend || !c.sources.length) return null;
    const html = c.sources
      .map((s) => `<span class="lg"><i style="--c:${chipColors(s.color).base}"></i>${s.emoji ? `<span class="em">${esc(s.emoji)}</span>` : ''}${esc(s.name)}</span>`)
      .join('');
    return { key: 'legend', className: 'legend ag-legend', html };
  }

  /**
   * 'auto': lay every candidate day out in a hidden agenda of the same size and look, and keep the leading day
   * blocks that are fully inside it (agendaKeep). Measured again only when the days, the size or the look change,
   * and the visible agenda is written once, so a render never feeds back into the next one.
   */
  private autoKeep(specs: Spec[], offsets: number[], head: Spec[]): number {
    const root = this.root;
    const w = root.offsetWidth, h = root.offsetHeight;
    // not on screen (another view, booting): show what the 14 days would show; the next render measures
    if (!w || !h || !root.parentElement) return agendaKeep(offsets, offsets.map(() => false));
    let fonts = '';
    try {
      fonts = document.fonts?.status ?? '';
    } catch { /* old browser */ }
    const sig = `${w}x${h}|${root.className}|${document.documentElement.className}|${fonts}|${head.map((s) => s.html).join('|')}|${specs.map((s) => `${s.key}|${s.className}|${s.html}`).join('\n')}`;
    if (this.fill?.sig === sig) return this.fill.keep;
    let probe = this.probe;
    if (!probe) {
      probe = this.probe = document.createElement('div');
      probe.setAttribute('aria-hidden', 'true');
    }
    probe.className = root.className;
    probe.classList.add('ag-probe');
    probe.style.cssText = `position:absolute;left:0;top:0;width:${w}px;height:${h}px;visibility:hidden;pointer-events:none;`;
    if (probe.parentElement !== root.parentElement) root.parentElement.appendChild(probe);
    // the buttons and the legend first, as on screen: they take their room, but only the day blocks are measured
    probe.innerHTML = [...head, ...specs].map((s) => `<div class="${s.className}">${s.html}</div>`).join('');
    const box = probe.getBoundingClientRect();
    const cs = getComputedStyle(probe);
    const right = box.right - (parseFloat(cs.paddingRight) || 0) + 1;
    const bottom = box.bottom - (parseFloat(cs.paddingBottom) || 0) + 1;
    const fits = Array.from(probe.children).slice(head.length).map((d) => {
      const r = d.getBoundingClientRect();
      return r.right <= right && r.bottom <= bottom;
    });
    // emptied right away: nothing else (the sliding titles) ever sees the copy
    probe.innerHTML = '';
    const keep = agendaKeep(offsets, fits);
    this.fill = { sig, keep };
    return keep;
  }

  /**
   * The day blocks of `horizon` days from `start` (today, or where touch moved it): the first two always, later days
   * only with events.
   */
  private days(events: NEvent[], tick: Tick, horizon: number, touch = false, start = tick.dayKey): { specs: Spec[]; offsets: number[] } {
    const cfg = this.cfg();
    const { lang, tz, t } = ctx;
    const c = cfg.calendar;
    const today = tick.dayKey;
    const nowMs = tick.now.getTime();
    const specs: Spec[] = [];
    const offsets: number[] = [];
    for (let i = 0; i < horizon; i++) {
      const key = addDays(start, i);
      const items: { e: NEvent; sub: string; badge?: string }[] = [];
      for (const e of events) {
        if (e.spanFirst > key || e.spanLast < key) continue;
        if (e.timed && key === today && e.endMs <= nowMs && this.opts.compact) continue;
        let sub = '';
        let badge: string | undefined;
        if (e.checkoutMarker) {
          badge = t('checkOut');
        } else if (e.airbnb) {
          if (key === e.spanFirst) badge = t('checkIn');
          else if (key === e.spanLast) badge = `${t('checkOut')} 🚪`;
          else if (i !== 0) continue;
          else sub = t('dayXofY', { x: diffDays(e.spanFirst, key) + 1, y: e.days + 1 });
        } else if (e.bar && e.days > 1) {
          if (key !== e.spanFirst && i !== 0) continue;
          sub = c.showDayXofY ? t('dayXofY', { x: diffDays(e.spanFirst, key) + 1, y: e.days }) : t('allDay');
        } else if (e.allDay) {
          sub = t('allDay');
        } else {
          sub = timeLabel(e, tz, cfg.datetime.format24, cfg.datetime.showAmPm, true);
        }
        if (c.showLocation && e.ev.location) sub += ` · ${e.ev.location}`;
        items.push({ e, sub, badge });
      }
      if (!items.length && i > 1) continue;
      items.sort((a, b) => sortForDay(a.e, b.e));
      const max = this.opts.maxPerDay ?? 99;
      const rows = items.slice(0, max).map(({ e, sub, badge }) => {
        const col = chipColors(e.color);
        const past = e.timed && e.endMs <= nowMs;
        const now = e.timed && e.startMs <= nowMs && e.endMs > nowMs;
        return `<div class="ag-ev${past ? ' past' : ''}${now ? ' ongoing' : ''}"${eidAttr(e, touch)} style="--c:${col.base};--tint:${col.tint};--shade:${col.shade}">
          <span class="ag-em">${e.emoji ? esc(e.emoji) : '<i class="ag-dot"></i>'}</span>
          <div class="ag-main"><div class="ag-tt">${esc(e.title)}</div>${sub || badge ? `<div class="ag-sub">${badge ? `<b class="badge">${esc(badge)}</b>` : ''}${esc(sub)}</div>` : ''}</div>
        </div>`;
      });
      if (items.length > max) rows.push(`<div class="ag-more"${tdayAttr(key, touch)}>${esc(t('more', { n: items.length - max }))}</div>`);
      if (!rows.length) rows.push(`<div class="ag-empty">${esc(t('noEvents'))}</div>`);
      const d = keyToUTC(key);
      const rel = relativeDayLabel(lang, key, today, false);
      // Dutch, Danish, Polish, Catalan, French and Italian write the month in lower case ("Dinsdag 13 okt", "Wtorek 13 paź", "Dimarts 13 oct");
      // Danish and German put a dot after the day ("Tirsdag 13. okt", "Dienstag 13. Okt.")
      const mon = monthName(lang, d.getUTCMonth() + 1, 'short');
      const dateStr = `${weekdayName(lang, key, 'long')} ${d.getUTCDate()}${lang === 'da' || lang === 'de' ? '.' : ''} ${lang === 'nl' || lang === 'da' || lang === 'pl' || lang === 'ca' || lang === 'fr' || lang === 'it' ? mon.toLowerCase() : mon}`;
      const label = i < 2 && start === today ? `<b>${esc(rel)}</b><span>${esc(dateStr)}</span>` : `<b>${esc(dateStr)}</b>`;
      specs.push({
        key: `d${key}`,
        className: `ag-day${key === today ? ' today' : ''}`,
        html: `<div class="ag-date"${tdayAttr(key, touch)}>${label}</div><div class="ag-list">${rows.join('')}</div>`,
      });
      offsets.push(i);
    }
    return { specs, offsets };
  }
}
