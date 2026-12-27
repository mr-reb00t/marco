// Simple day (layout.preset 'simpleDay'): a screen for older people, also with memory loss. In very large type the day
// of the week, the part of the day, the time and the date; under them one plain sentence with what is next
// (web/display/simpleDay.ts). Optional: a clock face, the photo, the message of the day and what else there is today.
// Nothing to tap. The pieces are laid out on #app itself (styles-simple-day.css), so the photo gets a frame of its own.
import type { DisplayConfig, FamilyMemberView } from '../../shared/types';
import { ctx } from '../ctx';
import { esc, setHTML, setText } from '../dom';
import { dateWords, dayWord, partWord, plainDay, plainTime } from '../simpleDay';
import type { Tick } from '../time';
import type { ViewData } from './views';

export const SIMPLE_DAY_SKELETON = `<div class="sd-when"><div class="sd-day"></div><div class="sd-part"></div><div class="sd-time"></div><div class="sd-date"></div></div>
  <div class="sd-face"><div class="v-clock"></div></div>
  <div class="sd-next" aria-live="polite"><p class="sd-main"></p><p class="sd-sub"></p></div>
  <div class="sd-extra"><div class="sd-also"></div><p class="sd-note"></p></div>`;

/** The clock face is always one with hands, whatever clock the screen has (the time in digits is next to it). */
export function simpleDayClock(): () => DisplayConfig {
  let from: DisplayConfig | null = null;
  let cfg = ctx.cfg;
  return () => {
    if (from !== ctx.cfg) {
      from = ctx.cfg;
      cfg = { ...from, datetime: { ...from.datetime, enabled: true, clock: 'analog', showSeconds: false } };
    }
    return cfg;
  };
}

const q = (root: HTMLElement, sel: string) => root.querySelector<HTMLElement>(sel)!;

export function renderSimpleDay(root: HTMLElement, d: ViewData, tick: Tick): void {
  const { cfg, lang, tz } = ctx;
  const o = cfg.layout.simpleDay ?? {};
  const dt = cfg.datetime;
  const { hour, minute } = tick.parts;
  setText(q(root, '.sd-day'), dayWord(lang, tick.dayKey));
  setText(q(root, '.sd-part'), partWord(lang, hour));
  const ampm = !dt.format24 && dt.showAmPm ? `<small>${hour < 12 ? 'AM' : 'PM'}</small>` : '';
  setHTML(q(root, '.sd-time'), `${plainTime(hour, minute, dt.format24)}${ampm}`);
  setText(q(root, '.sd-date'), dateWords(lang, tick.dayKey, dt.dateFormat));

  const people = new Map<string, FamilyMemberView>();
  for (const m of d.people ?? []) if (m.calendarId && m.id !== o.forId) people.set(m.calendarId, m);
  const day = plainDay(d.eventsKnown ? d.events : null, tick.now, { lang, tz, format24: dt.format24, who: (e) => people.get(e.ev.sourceId)?.name ?? '' });
  setText(q(root, '.sd-main'), day.main);
  setText(q(root, '.sd-sub'), day.sub);
  const also = o.later ? [...day.also, ...(day.more ? [ctx.t('sdMore', { n: day.more })] : [])] : [];
  setHTML(q(root, '.sd-also'), also.length ? `<h2>${esc(ctx.t('sdAlso'))}</h2>${also.map((s) => `<p>${esc(s)}</p>`).join('')}` : '');
  const note = cfg.message?.enabled ? cfg.message.text.trim() : '';
  setText(q(root, '.sd-note'), note);

  const c = document.getElementById('app')!.classList;
  c.toggle('sd-night', day.night);
  c.toggle('sd-no-next', !day.main);
  c.toggle('sd-has-face', !!o.face);
  c.toggle('sd-has-extra', !!also.length || !!note);
}

/** Largest step of 1/64 of the size at which `box` holds its text; `min` at worst. */
function shrink(box: HTMLElement, min: number, fits: () => boolean): void {
  const set = (k: number) => box.style.setProperty('--k', String(k));
  set(1);
  if (fits()) return;
  let lo = min, hi = 1;
  for (let i = 0; i < 6; i++) {
    const mid = (lo + hi) / 2;
    set(mid);
    if (fits()) lo = mid;
    else hi = mid;
  }
  set(lo);
}

/** The texts at the largest size that fits their boxes: every language, orientation and text size, never cut. */
export function fitSimpleDay(root: HTMLElement): void {
  const inside = (b: HTMLElement) => b.scrollHeight <= b.clientHeight + 1 && b.scrollWidth <= b.clientWidth + 1;
  const when = q(root, '.sd-when');
  const lines = Array.from(when.children) as HTMLElement[];
  for (const l of lines) l.style.removeProperty('--w');
  // each line alone to the width (a long weekday does not make the time smaller), then all of them to the height
  for (const l of lines) {
    const w = l.scrollWidth;
    if (w > when.clientWidth) l.style.setProperty('--w', String(Math.floor((when.clientWidth / w) * 98) / 100));
  }
  shrink(when, 0.3, () => inside(when));
  for (const sel of ['.sd-next', '.sd-extra']) {
    const box = q(root, sel);
    if (box.offsetParent) shrink(box, 0.25, () => inside(box));
  }
}
