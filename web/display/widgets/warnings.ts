// Weather warnings on screen (IPMA, MeteoAlarm or NWS; server/warnings.js sends them with the weather): the pill by the
// weather with the most serious one, the "Avisos del tiempo" card (weather.alerts) and, on a touch screen, a sheet with
// the whole text of each. The colour of the level is always next to its word: never colour alone.
import type { DisplayConfig, WarningLevel, WeatherResponse, WeatherWarning, WeatherWarnings } from '../../shared/types';
import { warningTitle, warningWhen, whenText } from '../../../server/core/noticeWords.js';
import { calTouchOn, calTouchWakes, showPanel } from '../calTouch';
import { ctx } from '../ctx';
import { esc } from '../dom';
import { isTap } from '../taps';
import { now } from '../time';

const TRI = '<svg class="ico wrn-ico" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2 22 20.4H2Z" fill="currentColor" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/><path d="M12 9.4v4.8" stroke="var(--wrn-on)" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="17.3" r="1.35" fill="var(--wrn-on)"/></svg>';

const LEVELS: WarningLevel[] = ['yellow', 'orange', 'red'];
export const levelClass = (l: WarningLevel) => `wrn-${LEVELS.includes(l) ? l : 'yellow'}`;

const words = (cfg: DisplayConfig) => ({ now: now().getTime(), tz: ctx.tz, lang: ctx.lang, format24: cfg.datetime.format24 !== false });
export const titleOf = (w: WeatherWarning, all: WeatherWarnings) => warningTitle(w, ctx.lang, { source: all.source.id });

/** The warnings that are not over (the answer may be a few minutes old). */
export const liveWarnings = (all: WeatherWarnings | null | undefined): WeatherWarning[] => (all?.items ?? []).filter((w) => Date.parse(w.to) > now().getTime());

/**
 * The pill by the weather: the most serious warning and until when, and how many more. '' without one, while the owner
 * has them off or when this weather is another place's. `short`: the name alone.
 */
export function warningPill(w: WeatherResponse | null | undefined, cfg: DisplayConfig = ctx.cfg, { short = false } = {}): string {
  const all = w?.warnings;
  if (!all?.pill || !all.here) return '';
  const list = liveWarnings(all);
  if (!list.length) return '';
  const top = list[0];
  const more = list.length > 1 ? `<span class="wrn-n">${esc(ctx.t('warnMore', { n: list.length - 1 }))}</span>` : '';
  return `<div class="wrn-pill ${levelClass(top.level)}" data-warn>${TRI}<b>${esc(titleOf(top, all))}</b>${short ? '' : `<span class="wrn-when">${esc(warningWhen(top, words(cfg)))}</span>`}${more}</div>`;
}

/** What tells two drawings of the pill or the card apart: the warnings and the minute their words depend on. */
export const warningSig = (w: WeatherResponse | null | undefined): string => liveWarnings(w?.warnings).map((x) => `${x.type}${x.level}${x.from}${x.to}${x.text.length}`).join(';');

/** A row per warning, for the card and the sheet. */
export function warningRows(all: WeatherWarnings, cfg: DisplayConfig, { text = true } = {}): string {
  return liveWarnings(all).map((w) => {
    const title = titleOf(w, all);
    const event = w.event && w.event !== title && all.source.id === 'nws' ? '' : w.event;
    const meta = [warningWhen(w, words(cfg)), w.area].filter(Boolean).join(' · ');
    const body = w.text || (text ? event : '');
    return `<div class="wrn-row ${levelClass(w.level)}"><span class="wrn-mark">${TRI}</span><div class="wrn-txt"><b>${esc(title)}</b><span class="wrn-meta">${esc(meta)}</span>${text && body ? `<p>${esc(body)}</p>` : ''}</div></div>`;
  }).join('');
}

/** Who says so and when (the sources ask for both). */
export function warningCredit(all: WeatherWarnings, cfg: DisplayConfig): string {
  const list = liveWarnings(all);
  const sender = [...new Set(list.map((w) => w.sender).filter(Boolean))].slice(0, 2).join(', ');
  const sent = list.map((w) => w.sent).filter((x): x is string => !!x).sort().pop();
  const { now, tz, lang, format24 } = words(cfg);
  const names = sender && !all.source.name.includes(sender) ? `${sender} · ${all.source.name}` : all.source.name;
  return [names, sent ? ctx.t('warnIssued', { t: whenText(Date.parse(sent), now, tz, lang, format24) }) : ''].filter(Boolean).join(' · ');
}

/** The sheet with every warning, whole. */
export function openWarnings(all: WeatherWarnings, cfg: DisplayConfig): void {
  showPanel({
    cls: 'cs-wrn-card',
    html: () => `<div class="cs-wn"><h2 class="cs-title">${esc(ctx.t('warnTitle'))}</h2>${warningRows(all, cfg)}<div class="cs-wx-src">${esc(warningCredit(all, cfg))}</div></div>`,
  });
}

/** Touch on: a tap on a pill (or on `root` itself, for the card) opens the sheet. Set up once per root. */
export function warningTaps(root: HTMLElement, get: () => { all: WeatherWarnings | null | undefined; cfg: DisplayConfig }, whole = false): void {
  root.addEventListener('pointerup', (e) => {
    if (!calTouchOn() || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
    if (!whole && !(e.target as Element | null)?.closest('[data-warn]')) return;
    const { all, cfg } = get();
    // the first tap on a dimmed screen only wakes it
    if (!all || !liveWarnings(all).length || calTouchWakes()) return;
    e.stopPropagation();
    openWarnings(all, cfg);
  });
}
