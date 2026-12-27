// Kids layouts (Familia, Modern style only; main.ts shows the big calendar with Classic):
//   Rutinas            one card per person with today's routines by time of day, progress and stars
//   Familia            a greeting, today's agenda, routines, today's meals, the to-do list and the next rewards
//   Semana de comidas  the meals of the week with today highlighted
// Plain HTML strings + setHTML like views.ts, and one fitting pass that drops whole rows (never cuts one in half).
// Taps on routines (only when the screen allows touch) go to `onToggle`; main.ts flips them at once and puts them
// back when the server says no.
import { colon } from '../../shared/colon';
import type { ChoreSlot, DisplayConfig, FamilyChoreView, FamilyDisplayState, FamilyGrabView, FamilyMemberView, MealSlot, WeatherResponse } from '../../shared/types';
import { addDays, formatDateLine, formatTime, relativeDayLabel, weekdayName } from '../../shared/i18n';
import { qrSvg } from '../../shared/qr';
import { chipColors } from '../color';
import { todoHeadOf, todoItemsOf, todoMetaHtml, todoSub } from './extras';
import { ctx } from '../ctx';
import { esc, setHTML } from '../dom';
import { mealAttr } from '../mealEdit';
import { isTap } from '../taps';
import { calTouchJoin, changed as touchChanged, repaintPanel, showPanel } from '../calTouch';
import { isPreview, mediaUrl, withScreen } from '../identity';
import type { NEvent } from '../eventModel';
import { weatherIcon } from '../icons';
import { warningPill } from './warnings';
import type { Tick } from '../time';

/** Same ids as KIDS_PRESETS in server/core/familyCore.js (a test checks they match). */
export const KIDS_PRESETS = ['kidsRoutines', 'kidsFamily', 'kidsMeals'];
export const isKidsPreset = (p: string) => KIDS_PRESETS.includes(p);

export interface KidsData {
  family: FamilyDisplayState | null;
  events: NEvent[];
  weather: WeatherResponse | null;
  /** taps check routines off right now (the screen allows it, online, not private) */
  touch: boolean;
}

// The pieces below are shared with the Personalizado family cards (widgets/canvas/family.ts): plain functions that take
// the settings they read (a canvas item has its own), so the kids layouts draw exactly what they drew before.
export const SLOTS: ChoreSlot[] = ['morning', 'afternoon', 'evening', 'any'];
export const SLOT_EMOJI: Record<ChoreSlot, string> = { morning: '☀️', afternoon: '🌤️', evening: '🌙', any: '✨' };
/** The time of day on the TV's own clock (same rule as slotAt in familyCore.js), so it changes at 12:00 and 18:00. */
export const slotOf = (tick: Tick): Exclude<ChoreSlot, 'any'> => (tick.parts.hour < 12 ? 'morning' : tick.parts.hour < 18 ? 'afternoon' : 'evening');
export const SLOT_KEY: Record<ChoreSlot, string> = { morning: 'kidsMorning', afternoon: 'kidsAfternoon', evening: 'kidsEvening', any: 'kidsAnytime' };
export const MEAL_EMOJI: Record<MealSlot, string> = { breakfast: '🥣', lunch: '🍽️', snack: '🍎', dinner: '🍲' };
export const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.5l4.2 4.2L18.5 7.8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const SKELETON: Record<string, string> = {
  kidsRoutines: '<header class="k-head"></header><div class="k-body kr-cards"></div>',
  kidsFamily: '<header class="k-head kf-head"></header><div class="k-body kf-cols"></div>',
  kidsMeals: '<header class="k-head km-head"></header><div class="k-body km-wrap"></div>',
};

/** Colours of one person, as inline custom properties (the soft fills are mixed in styles-kids.css). */
export function memberStyle(color: string): string {
  const c = chipColors(color);
  return `--kc:${esc(color)};--kc-tint:${c.tint};--kc-shade:${c.shade};--kc-on:${c.onSolid}`;
}
/**
 * Photo addresses that did not load (a server restarting, a photo just replaced, an address that expired): those
 * people show their emoji, and the photo is tried again after PHOTO_RETRY_MS.
 */
const brokenPhotos = new Map<string, number>();
const PHOTO_RETRY_MS = 5 * 60_000;
/**
 * A person's profile photo address for this display, or ''. Any same-origin path: /media/avatars/<id> gets this
 * display's screen and credential; a signed address (Marco Cloud: /m/...?e=&s=) is used as it is.
 */
const photoSrc = (m: Pick<FamilyMemberView, 'photo'>) => {
  const p = m.photo;
  if (!p || !p.startsWith('/') || p.startsWith('//')) return '';
  const src = p.startsWith('/media/') ? mediaUrl(withScreen(p)) : p;
  const failed = brokenPhotos.get(src);
  if (failed !== undefined) {
    if (Date.now() - failed < PHOTO_RETRY_MS) return '';
    brokenPhotos.delete(src);
  }
  return src;
};
/** Round avatar: the profile photo over the emoji (the emoji shows when there is none or it fails to load). */
export const avatar = (m: Pick<FamilyMemberView, 'avatar' | 'initials' | 'name' | 'photo'>) => {
  const src = photoSrc(m);
  const img = src ? `<img class="k-av-img" src="${esc(src)}" alt="" decoding="async" draggable="false">` : '';
  return `<span class="k-av${img ? ' has-photo' : ''}">${img}<i>${esc(m.avatar || m.initials || m.name.slice(0, 1))}</i></span>`;
};
/** A photo that does not load: the emoji instead, now and in the drawings of the next few minutes (one listener on `root`). */
export function watchAvatarErrors(root: HTMLElement): void {
  root.addEventListener('error', (e) => {
    const img = e.target as HTMLImageElement | null;
    if (!img || img.tagName !== 'IMG' || !img.classList.contains('k-av-img')) return;
    brokenPhotos.set(img.getAttribute('src') || '', Date.now());
    img.parentElement?.classList.remove('has-photo');
    img.remove();
  }, true);
}
export const hm = (ms: number, cfg: DisplayConfig = ctx.cfg) => formatTime(new Date(ms), ctx.tz, cfg.datetime.format24, cfg.datetime.showAmPm);

/** Hide rows until `box` stops overflowing (like views.ts): `pick()` gives the next one, `after(row)` runs after each. */
export function fitRows(box: HTMLElement, pick: () => HTMLElement | null, after?: (row: HTMLElement) => void): void {
  for (let guard = 0; guard < 300 && box.scrollHeight > box.clientHeight + 1; guard++) {
    const row = pick();
    if (!row) return;
    row.classList.add('fit-hide');
    after?.(row);
  }
}
/** Rows of `sel` still drawn (not dropped, not inside a folded or dropped group). */
export const visible = (root: ParentNode, sel: string) =>
  Array.from(root.querySelectorAll<HTMLElement>(sel)).filter((r) => !r.classList.contains('fit-hide') && r.getClientRects().length > 0);

/**
 * The same state with one routine ticked or unticked (the tap shows at once; the server's answer replaces it).
 * Done counts and stars move with it.
 */
export function withToggle(f: FamilyDisplayState, choreId: string, done: boolean, memberId?: string): FamilyDisplayState {
  const g = f.grabs?.find((x) => x.id === choreId);
  if (g) {
    // up for grabs (#53): who did it gets the stars; never part of anyone's progress
    const who = done ? memberId : g.doneBy;
    if (g.done === done || !who) return f;
    return {
      ...f,
      grabs: f.grabs!.map((x) => (x.id === choreId ? { ...x, done, doneBy: done ? who : null } : x)),
      members: f.members.map((m) => (m.id !== who || m.points === null ? m : { ...m, points: Math.max(0, m.points + (done ? 1 : -1) * g.points) })),
    };
  }
  const c = f.chores.find((x) => x.id === choreId);
  if (!c || c.done === done) return f;
  const d = done ? 1 : -1;
  return {
    ...f,
    chores: f.chores.map((x) => (x.id === choreId ? { ...x, done } : x)),
    members: f.members.map((m) => (m.id !== c.memberId ? m : {
      ...m,
      done: Math.max(0, Math.min(m.total, m.done + d)),
      points: m.points === null ? null : Math.max(0, m.points + d * c.points),
    })),
  };
}

/**
 * Taps on routines (`[data-chore]` buttons) inside `root`: one delegated listener, only while taps are allowed (no
 * touch handlers otherwise), and one tap per routine every 700 ms (a finger that bounces must not tick and untick).
 */
export class ChoreTaps {
  private on = false;
  private locks = new Map<string, number>();

  /** `onToggle(choreId, done, memberId)`: a tap on a routine, or the name picked for an up for grabs chore. */
  constructor(private root: HTMLElement, private onToggle: (choreId: string, done: boolean, memberId?: string) => void) {}

  get active(): boolean {
    return this.on;
  }

  set(on: boolean): void {
    if (on === this.on) return;
    this.on = on;
    if (on) this.root.addEventListener('pointerup', this.onTap);
    else this.root.removeEventListener('pointerup', this.onTap);
    this.root.classList.toggle('k-touch', on);
    if (!on) this.closePicker();
  }

  private onTap = (e: PointerEvent): void => {
    if (!this.on || !isTap(e)) return;
    const t = e.target as HTMLElement | null;
    // the name picker of an up for grabs chore: a name ticks it for them, anything else closes it
    if (this.picker) {
      const pick = t?.closest<HTMLElement>('[data-pick]');
      const id = this.picker.dataset.for || '';
      this.closePicker();
      if (pick && id) this.onToggle(id, true, pick.dataset.pick);
      return;
    }
    // the filter button (#53): what shows and whose cards, in the sheet
    const fb = t?.closest<HTMLElement>('[data-kfilter]');
    if (fb && this.root.contains(fb)) {
      const scope = fb.closest<HTMLElement>('[data-tab-scope]')?.dataset.tabScope;
      if (scope) openFilter(scope, scopePeople.get(scope) ?? this.people);
      return;
    }
    // a time of day of the Rutinas cards (or their chores): shown or hidden on every card
    const tab = t?.closest<HTMLElement>('[data-tab-to]');
    if (tab && this.root.contains(tab)) {
      toggleTab(tab.closest<HTMLElement>('[data-tab-scope]'), tab.dataset.tabTo || '');
      return;
    }
    const btn = t?.closest<HTMLElement>('[data-chore]');
    // a stroke that starts on the routine (a swipe of the carousel) is not a tap
    if (!btn || !this.root.contains(btn)) return;
    const id = btn.dataset.chore || '';
    const now = Date.now();
    if (!id || now - (this.locks.get(id) ?? 0) < 700) return;
    this.locks.set(id, now);
    if (btn.dataset.grab === '1') {
      // done: untick it for whoever did it; not done yet: who did it?
      if (btn.dataset.done === '1') this.onToggle(id, false, btn.dataset.by || undefined);
      else this.openPicker(id, btn.dataset.who || '');
      return;
    }
    this.onToggle(id, btn.dataset.done !== '1');
  };

  // ------------------------------------------------------------------------------------------------ name picker
  private picker: HTMLElement | null = null;
  /** What the picker offers: the people the screen shows (set by the layout that draws the grabs). */
  people: FamilyMemberView[] = [];

  private openPicker(choreId: string, who: string): void {
    const ids = who.split(',').filter(Boolean);
    const people = this.people.filter((m) => ids.includes(m.id));
    if (!people.length) return;
    // one person may do it: no question to ask
    if (people.length === 1) return this.onToggle(choreId, true, people[0].id);
    const el = document.createElement('div');
    el.className = 'k-picker';
    el.dataset.for = choreId;
    el.innerHTML = `<div class="k-picker-box" role="dialog" aria-label="${esc(ctx.t('kidsWhoDidIt'))}"><b>${esc(ctx.t('kidsWhoDidIt'))}</b><div class="k-picker-list">${people
      .map((m) => `<button type="button" class="k-pick" data-pick="${esc(m.id)}" style="${memberStyle(m.color)}">${avatar(m)}<span>${esc(m.name)}</span></button>`).join('')}</div></div>`;
    this.root.appendChild(el);
    this.picker = el;
    // left open, it goes by itself
    setTimeout(() => {
      if (this.picker === el) this.closePicker();
    }, 20_000);
  }

  closePicker(): void {
    this.picker?.remove();
    this.picker = null;
  }
}

/** An up for grabs chore (#53): who did it once done, a button that asks who when taps are on. */
export function grabHtml(g: FamilyGrabView, f: FamilyDisplayState, o: { touch: boolean; pop: string; pill?: boolean; own?: boolean }): string {
  const by = g.doneBy ? f.members.find((m) => m.id === g.doneBy) : null;
  const attrs = o.touch ? ` type="button" data-chore="${esc(g.id)}" data-grab="1" data-done="${g.done ? 1 : 0}" data-by="${esc(g.doneBy ?? '')}" data-who="${esc(g.memberIds.join(','))}"` : '';
  const tag = o.touch ? 'button' : 'div';
  const pts = f.showPoints && g.points > 0 && !o.pill ? `<span class="k-pts">+${g.points}⭐</span>` : '';
  // in the card of who did it, the name goes without saying; when it comes back, the time
  const note = g.done && g.readyAt ? ctx.t('kidsBackAt', { time: hm(Date.parse(g.readyAt)) }) : g.done && by && !o.own ? ctx.t('kidsDoneBy', { name: by.name }) : '';
  const doneBy = g.done && note ? `<span class="k-by">${esc(note)}</span>` : '';
  return `<${tag} class="k-chore k-grab${o.pill ? ' k-pill' : ''}${g.done ? ' is-done' : ''}${g.id === o.pop ? ' k-pop' : ''}"${attrs}><span class="k-em">${esc(g.emoji || '⭐')}</span><span class="k-tt">${esc(g.title)}</span>${doneBy}${pts}<span class="k-check">${g.done ? CHECK : ''}</span></${tag}>`;
}

/**
 * The up for grabs card of the Rutinas layout: the chores of the day anyone (of this screen) may do. One done by
 * someone with a card of their own (`cards`) moves to that card.
 */
export function grabsCardHtml(f: FamilyDisplayState, o: { touch: boolean; pop: string; cards?: Set<string> }): string {
  const list = (f.grabs ?? []).filter((g) => (g.done ? !o.cards?.has(g.doneBy ?? '') : g.memberIds.length));
  if (!list.length) return '';
  return `<section class="k-card k-grabs-card" style="${memberStyle('#ffc46b')}">
      <div class="k-meta"><span class="k-av"><i>🙋</i></span><div class="k-who"><span class="k-name">${esc(ctx.t('kidsGrabs'))}</span></div></div>
      <div class="k-main"><div class="k-slots"><div class="k-slot is-any"><div class="k-list">${list.map((g) => grabHtml(g, f, o)).join('')}<span class="k-more"></span></div></div></div></div></section>`;
}

export function starsHtml(f: FamilyDisplayState, m: FamilyMemberView): string {
  if (!f.showPoints || !m.kid || m.points === null) return '';
  return `<span class="k-stars">⭐<b>${m.points}</b></span>`;
}

/**
 * The reward a kid saves for (#53), as a small line under their stars: its emoji, a bar and how many stars are still
 * missing, or a check once they have enough; an hourglass when they asked for it and a grown-up has not answered yet.
 * '' without a goal (or without stars).
 */
export function goalHtml(f: FamilyDisplayState, m: FamilyMemberView): string {
  const g = m.goal;
  if (!g || !f.showPoints || m.points === null) return '';
  const { t } = ctx;
  const pct = Math.round(Math.min(1, (g.cost - g.missing) / g.cost) * 100);
  const asked = (f.asked ?? []).some((a) => a.memberId === m.id && a.rewardId === g.id);
  const n = g.missing ? esc(t(g.missing === 1 ? 'kidsStarsLeft1' : 'kidsStarsLeft', { n: g.missing })) : CHECK;
  return `<div class="k-goal${g.missing ? '' : ' is-ready'}" title="${esc(`${t('kidsGoal')}${colon(ctx.lang)}${g.title}`)}"><span class="k-goal-em">${esc(g.emoji || '🎁')}</span><span class="k-bar"><i style="width:${pct}%"></i></span><span class="k-goal-n">${n}</span>${asked ? `<span class="k-asked" title="${esc(t('kidsAsked'))}">⏳</span>` : ''}</div>`;
}

export function barHtml(m: FamilyMemberView): string {
  const pct = m.total ? Math.round((m.done / m.total) * 100) : 0;
  return `<div class="k-progress"><span class="k-bar"><i style="width:${pct}%"></i></span><span class="k-frac">${m.done}/${m.total}</span></div>`;
}

/** A chore to do that is late (#53): from an earlier day, or past its time today (`hhmm`, the screen's clock). */
export const isLate = (c: FamilyChoreView, hhmm?: string) => !c.done && (!!c.late || (!!c.due && !!hhmm && hhmm >= c.due));

/** A wall-clock HH:MM as the screen writes times (24 h or am/pm). */
const clockText = (hhmm: string, cfg: DisplayConfig = ctx.cfg) => formatTime(new Date(`2000-01-01T${hhmm}:00Z`), 'UTC', cfg.datetime.format24, cfg.datetime.showAmPm);

/** HH:MM of the screen's clock. */
export const hhmmOf = (tick: Tick) => `${String(tick.parts.hour).padStart(2, '0')}:${String(tick.parts.minute).padStart(2, '0')}`;

/**
 * A routine or chore: a big button when taps are on (`touch`), a plain row otherwise; `pop` = the one tapped last;
 * `hhmm` the screen's clock (a chore past its time is late).
 */
export function choreHtml(c: FamilyChoreView, f: FamilyDisplayState, o: { touch: boolean; pop: string; pill?: boolean; by?: string; hhmm?: string }): string {
  const { t } = ctx;
  const pill = !!o.pill;
  const tag = o.touch ? 'button' : 'div';
  const attrs = o.touch ? ` type="button" data-chore="${esc(c.id)}" data-done="${c.done ? 1 : 0}"` : '';
  const pts = f.showPoints && c.points > 0 && !pill ? `<span class="k-pts">+${c.points}⭐</span>` : '';
  const late = isLate(c, o.hhmm);
  // a turn (#53) that is done says who did it and whose turn comes next (when that person is on this screen); a chore
  // that comes back says when, one still to do by when, or that it is late
  const who = f.members.find((m) => m.id === c.memberId);
  const next = c.kind === 'turns' && c.done && c.next && c.next !== c.memberId ? f.members.find((m) => m.id === c.next) : null;
  const note = next
    ? (who ? t('kidsFinishedNext', { who: who.name, name: next.name }) : t('kidsTurnNext', { name: next.name }))
    : c.done && c.readyAt ? t('kidsBackAt', { time: hm(Date.parse(c.readyAt)) })
    : late ? t('kidsLate')
    : !c.done && c.due ? t('kidsDueAt', { time: clockText(c.due) })
    : '';
  const by = o.by ?? note;
  const cls = `k-chore${pill ? ' k-pill' : ''}${c.kind === 'turns' ? ' k-turn' : ''}${c.done ? ' is-done' : ''}${late ? ' is-late' : ''}${c.id === o.pop ? ' k-pop' : ''}`;
  // skipped today by a parent (#53, the filter shows it): greyed, says so, not tapped
  if (c.skip) {
    return `<div class="k-chore${pill ? ' k-pill' : ''} is-skip"><span class="k-em">${esc(c.emoji || '⭐')}</span><span class="k-tt">${esc(c.title)}</span><span class="k-by">${esc(t('kidsSkipped'))}</span><span class="k-check">${SKIP_SVG}</span></div>`;
  }
  return `<${tag} class="${cls}"${attrs}><span class="k-em">${esc(c.emoji || '⭐')}</span><span class="k-tt">${esc(c.title)}</span>${by ? `<span class="k-by">${esc(by)}</span>` : ''}${pts}<span class="k-check">${c.done ? CHECK : ''}</span></${tag}>`;
}

/** Nothing to show: private (family.privacy 'hide'), nobody in the family, or nothing for today. */
export function emptyStateHtml(f: FamilyDisplayState | null, cls = ''): string {
  const { t } = ctx;
  if (f?.hidden) return `<div class="k-empty k-private ${cls}"><span class="k-empty-em">🔒</span><b>${esc(t('privateMode'))}</b><span>${esc(t('kidsPrivate'))}</span></div>`;
  const none = !f || !f.members.length;
  return `<div class="k-empty ${cls}"><span class="k-empty-em">${none ? '👨‍👩‍👧‍👦' : '🌈'}</span><b>${esc(t(none ? 'kidsNoMembers' : 'kidsNone'))}</b></div>`;
}

/**
 * The Rutinas card of each person in `people`: who, stars and progress, and today's routines by time of day (earlier
 * groups that are all done fold to one line). Fitted afterwards by fitRoutineCards().
 */
export function routineCardsHtml(f: FamilyDisplayState, people: FamilyMemberView[], tick: Tick, o: { touch: boolean; pop: string; showDone?: boolean }): string[] {
  const nowIdx = SLOTS.indexOf(slotOf(tick));
  const hhmm = hhmmOf(tick);
  return people.map((m) => {
    const mine = f.chores.filter((c) => c.memberId === m.id && (o.showDone !== false || !c.done));
    const groups = SLOTS.map((slot) => ({ slot, list: mine.filter((c) => !c.kind && c.slot === slot) })).filter((g) => g.list.length);
    // chores (#53): apart from the routines, whatever the time of day; the late ones first, then the ones to do,
    // then the done ones (with the up for grabs ones this person did)
    const chores = mine.filter((c) => c.kind).sort((a, b) => Number(isLate(b, hhmm)) - Number(isLate(a, hhmm)) || Number(a.done) - Number(b.done));
    const grabbed = o.showDone === false ? [] : (f.grabs ?? []).filter((g) => g.done && g.doneBy === m.id);
    let choresHtml = '';
    if (chores.length || grabbed.length) {
      const left = chores.filter((c) => !c.done && !c.skip).length;
      const count = left ? `<span class="k-slot-n k-fold-only">${left}</span>` : `<span class="k-slot-ok k-fold-only">${CHECK}</span>`;
      const rows = [...chores.map((c) => choreHtml(c, f, { touch: o.touch, pop: o.pop, hhmm })), ...grabbed.map((g) => grabHtml(g, f, { touch: o.touch, pop: o.pop, own: true }))];
      choresHtml = `<div class="k-slot is-any is-chores" data-slot="chores"><div class="k-slot-h"><span class="k-slot-em">🧹</span><span class="k-slot-l">${esc(ctx.t('kidsChores'))}</span>${count}</div>
          <div class="k-list">${rows.join('')}<span class="k-more"></span></div></div>`;
    }
    const slotsHtml = groups.map(({ slot, list }) => {
      const idx = SLOTS.indexOf(slot);
      // (a skipped one, shown by the filter, is not left to do)
      const done = list.filter((c) => c.done || c.skip).length;
      const label = `<span class="k-slot-em">${SLOT_EMOJI[slot]}</span><span class="k-slot-l">${esc(ctx.t(SLOT_KEY[slot]))}</span>`;
      const state = slot === 'any' ? 'is-any' : idx === nowIdx ? 'is-now' : idx < nowIdx ? 'is-past' : 'is-later';
      // earlier and all done: one short line with a check
      if (state === 'is-past' && done === list.length) {
        return `<div class="k-slot ${state} k-collapsed"${o.touch ? ` data-slot="${slot}"` : ''}><div class="k-slot-h">${label}<span class="k-slot-ok">${CHECK}</span></div></div>`;
      }
      // later today: open while there is room, folded to one line ("🌙 Noche 2") when there is not (fitRoutineCards);
      // the other groups fold the same way, but only when nothing else is left to drop
      const later = state === 'is-later';
      const count = done === list.length ? `<span class="k-slot-ok k-fold-only">${CHECK}</span>` : `<span class="k-slot-n k-fold-only">${list.length - done}</span>`;
      const head = `${label}${state === 'is-now' ? '<span class="k-now-dot"></span>' : ''}${count}`;
      return `<div class="k-slot ${state}${later ? ' k-foldable' : ''}" data-slot="${slot}"><div class="k-slot-h">${head}</div>
          <div class="k-list">${list.map((c) => choreHtml(c, f, { touch: o.touch, pop: o.pop })).join('')}<span class="k-more"></span></div></div>`;
    }).join('') + choresHtml;
    const allDone = m.total > 0 && m.done >= m.total;
    return `<section class="k-card${allDone ? ' is-all-done' : ''}" data-member="${esc(m.id)}" style="${memberStyle(m.color)}">
        <div class="k-meta"><span class="k-ring" style="--k-pct:${m.total ? Math.round((m.done / m.total) * 100) : 0}%">${avatar(m)}</span><div class="k-who"><span class="k-name">${esc(m.name)}</span>${starsHtml(f, m)}</div>${barHtml(m)}${goalHtml(f, m)}</div>
        <div class="k-main">${allDone ? `<div class="k-banner">🎉 ${esc(ctx.t('kidsAllDone'))}</div>` : ''}<div class="k-slots">${slotsHtml}</div>${allDone ? '' : `<div class="k-all">${esc(ctx.t('kidsLeft', { n: m.total - m.done }))}</div>`}</div></section>`;
  });
}

/**
 * One person on one line (the Familia layout's routines card): avatar, name, stars, progress and the routine to do
 * next (of this time of day first), or "all done".
 */
export function personRowHtml(f: FamilyDisplayState, m: FamilyMemberView, tick: Tick, o: { touch: boolean; pop: string; next?: boolean }): string {
  const slotNow = slotOf(tick);
  const hhmm = hhmmOf(tick);
  // a late chore first, then what is for this time of day
  const pending = f.chores.find((c) => c.memberId === m.id && isLate(c, hhmm))
    ?? f.chores.find((c) => c.memberId === m.id && !c.done && (c.slot === slotNow || c.slot === 'any'))
    ?? f.chores.find((c) => c.memberId === m.id && !c.done);
  const nextHtml = o.next === false ? '' : m.done >= m.total
    ? `<div class="kf-next is-done">🎉 ${esc(ctx.t('kidsAllDone'))}</div>`
    : pending ? choreHtml(pending, f, { touch: o.touch, pop: o.pop, pill: true, hhmm }) : '';
  return `<div class="kf-row" style="${memberStyle(m.color)}">${avatar(m)}<div class="kf-row-main"><div class="kf-row-top"><span class="k-name">${esc(m.name)}</span>${starsHtml(f, m)}</div>${barHtml(m)}${nextHtml}</div></div>`;
}

/** Next reward of each person with one, and how far they are (only when stars are shown). */
export function rewardRowsHtml(f: FamilyDisplayState, max = Infinity): string[] {
  const { t } = ctx;
  const nr = f.nextReward;
  if (!nr || !f.showPoints) return [];
  return f.members.filter((m) => nr[m.id]).slice(0, max).map((m) => {
    const r = nr[m.id];
    const pct = Math.round(Math.min(1, (r.cost - r.missing) / r.cost) * 100);
    const note = r.missing > 1 ? t('kidsStarsLeft', { n: r.missing }) : r.missing === 1 ? t('kidsStarsLeft1') : t('kidsRewardReady');
    // their goal (#53) says so
    const goal = r.goal ? `<span class="kf-rw-goal" title="${esc(t('kidsGoal'))}">🎯</span>` : '';
    return `<div class="kf-reward${r.missing ? '' : ' is-ready'}${r.goal ? ' is-goal' : ''}" style="${memberStyle(m.color)}">${avatar(m)}<div class="kf-row-main"><div class="kf-row-top"><span class="kf-rw-t">${esc(r.emoji)} ${esc(r.title)}</span>${goal}</div><div class="k-progress"><span class="k-bar"><i style="width:${pct}%"></i></span><span class="k-frac">${esc(note)}</span></div></div></div>`;
  });
}

/**
 * Every reward once (#53, the Rewards card's "All rewards"), cheapest first: its emoji, name and cost, and a thin bar
 * per kid in that kid's colour with how many stars they have toward it (a check once they have enough). `redeem`:
 * a kid may redeem here, so each reward is a button (data-reward) that opens the redeem sheet.
 */
export function rewardCatalogHtml(f: FamilyDisplayState, o: { redeem: boolean }): string {
  const kids = f.members.filter((m) => m.points !== null);
  const list = [...(f.rewards ?? [])].sort((a, b) => a.cost - b.cost);
  return list.map((r) => {
    const bars = kids.map((m) => {
      const have = Math.max(0, m.points ?? 0);
      const ready = have >= r.cost;
      const pct = Math.round(Math.min(1, have / r.cost) * 100);
      // what is still missing for this reward (the kid's own total is on the kids cards)
      const n = ready ? CHECK : esc(ctx.t(r.cost - have === 1 ? 'kidsStarsLeft1' : 'kidsStarsLeft', { n: r.cost - have }));
      // the kid's goal (#53) is marked, and a request from a phone that waits for a grown-up
      const goal = m.goal?.id === r.id;
      const asked = (f.asked ?? []).some((a) => a.memberId === m.id && a.rewardId === r.id);
      const marks = `${goal ? '<span class="kf-cat-goal">🎯</span>' : ''}${asked ? `<span class="kf-cat-asked" title="${esc(ctx.t('kidsAsked'))}">⏳</span>` : ''}`;
      const title = [m.name, goal ? ctx.t('kidsGoal') : '', asked ? ctx.t('kidsAsked') : ''].filter(Boolean).join(' · ');
      return `<div class="kf-cat-kid${ready ? ' is-ready' : ''}${goal ? ' is-goal' : ''}" style="${memberStyle(m.color)}" title="${esc(title)}"><span class="kf-cat-who">${esc(m.avatar || m.initials || m.name.slice(0, 1))}</span><span class="k-bar"><i style="width:${pct}%"></i></span><span class="kf-cat-n">${n}</span>${marks}</div>`;
    }).join('');
    const tag = o.redeem ? 'button' : 'div';
    const attrs = o.redeem ? ` type="button" data-reward="${esc(r.id)}"` : '';
    return `<${tag} class="kf-cat-row${o.redeem ? ' is-tap' : ''}"${attrs}><span class="kf-cat-h"><span class="kf-cat-em">${esc(r.emoji || '🎁')}</span><span class="kf-cat-t">${esc(r.title)}</span><span class="kf-cat-cost">${r.cost} ⭐</span></span><span class="kf-cat-bars">${bars}</span></${tag}>`;
  }).join('');
}

/**
 * The dinner's photo address for this display (a Mealie recipe, /media/mealie/<id>?v=…), or ''. Only same-origin
 * /media/ paths: they get this display's screen and credential.
 */
const mealPhotoSrc = (p: string | undefined) => (p && p.startsWith('/media/') ? mediaUrl(withScreen(p)) : '');

/**
 * The meals of `date` (one row per meal of the day that has one). With a dinner photo (Mealie) the dinner's tile
 * shows it over the emoji, which stays as the fallback while it loads or when it fails.
 */
export function mealRowsHtml(meals: NonNullable<FamilyDisplayState['meals']>, date: string): string[] {
  const { t } = ctx;
  const day = meals.days.find((x) => x.date === date);
  const photo = mealPhotoSrc(day?.photo);
  // (a screen that changes meals shows the empty ones too: they are where a dish is put)
  return meals.slots.filter((s) => day?.meals[s] || (day && meals.edit)).map((s) => {
    if (!day!.meals[s]) return `<div class="kf-meal is-none"${mealAttr(meals, date, s)}><span class="kf-meal-em">${MEAL_EMOJI[s]}</span><span class="kf-meal-l">${esc(t(`meal_${s}`))}</span><span class="kf-meal-t">+</span></div>`;
    const em = s === 'dinner' && photo
      ? `<span class="kf-meal-em has-photo"><span class="kf-meal-ph">${MEAL_EMOJI[s]}</span><img class="kf-meal-img" src="${esc(photo)}" alt="" decoding="async" draggable="false"></span>`
      : `<span class="kf-meal-em">${MEAL_EMOJI[s]}</span>`;
    return `<div class="kf-meal${s === 'dinner' && photo ? ' has-photo' : ''}"${mealAttr(meals, date, s)}>${em}<span class="kf-meal-l">${esc(t(`meal_${s}`))}</span><span class="kf-meal-t">${esc(day!.meals[s]!)}</span></div>`;
  });
}

/**
 * The meals grid: a column per day and a row per meal (`rows` false), or a row per day (`rows` true, portrait).
 * `days` = the days shown (default the whole week the server sent).
 */
export function mealsGridHtml(meals: NonNullable<FamilyDisplayState['meals']>, today: string, rows: boolean, days = meals.days): string {
  const { t, lang } = ctx;
  const slots = meals.slots;
  const cell = (day: (typeof days)[number], s: MealSlot) => {
    const text = day.meals[s];
    return `<div class="km-cell${text ? '' : ' is-empty'}"${mealAttr(meals, day.date, s)}><span>${esc(text || t('kidsNoMeal'))}</span></div>`;
  };
  const slotHead = (s: MealSlot) => `<div class="km-slot"><span class="km-slot-em">${MEAL_EMOJI[s]}</span><span>${esc(t(`meal_${s}`))}</span></div>`;
  const dayHead = (date: string) => {
    const n = Number(date.slice(8, 10));
    // portrait has room for the long name ("Segunda" without "-feira" in Portuguese, so it stays on one line)
    const wd = rows ? weekdayName(lang, date, 'long').replace(/-feira$/i, '') : weekdayName(lang, date, 'short');
    return `<div class="km-day"><span class="km-wd">${esc(wd)}</span><span class="km-dn">${n}</span>${date === today ? `<span class="km-today">${esc(t('today'))}</span>` : ''}</div>`;
  };
  if (!rows) {
    // a column per day, a row per meal; today's column sits on a tinted card
    const cols = days.map((day) => `<div class="km-col${day.date === today ? ' is-today' : ''}${day.date < today ? ' is-past' : ''}">${dayHead(day.date)}${slots.map((s) => cell(day, s)).join('')}</div>`);
    return `<div class="km-grid" style="--km-rows:${slots.length}"><div class="km-col km-labels"><div class="km-day"></div>${slots.map(slotHead).join('')}</div>${cols.join('')}</div>`;
  }
  // a row per day, a column per meal
  const list = days.map((day) => `<div class="km-row${day.date === today ? ' is-today' : ''}${day.date < today ? ' is-past' : ''}">${dayHead(day.date)}${slots.map((s) => cell(day, s)).join('')}</div>`);
  return `<div class="km-grid is-rows" style="--km-cols:${slots.length}"><div class="km-row km-labels"><div class="km-day"></div>${slots.map(slotHead).join('')}</div>${list.join('')}</div>`;
}

// ------------------------------------------------------------------------------------------------ times of day (touch)
// After Skylight's Routines (#53): on a touch screen, buttons on top show or hide each time of day and the chores on
// every card at once. While the whole day fits, all of it shows; when it does not, the groups of other times of day
// hide. What a tap chose stays until the idle time (calTouch), then it is back to that, from the top.
export const TAB_GROUPS = [...SLOTS, 'chores'] as const;
/** The groups a tap left on, by scope (the Rutinas layout, a Personalizado card). */
const tabPicks = new Map<string, Set<string>>();
/** How far each card's list was scrolled (scope|member), until the idle time. */
const scrolled = new Map<string, number>();
/** The containers fitted on a touch screen, for the idle time. */
const touchBodies = new Set<HTMLElement>();
let idleJoined = false;

// Filters on the wall (#53): the done ones (shown by default), the ones a parent skipped today (hidden by default) and
// whose cards (everyone by default), by scope, until the idle time. A tap on the filter button opens them in the sheet.
export interface RoutineFilter {
  done: boolean;
  skip: boolean;
  /** the people picked, or null for everyone */
  people: Set<string> | null;
}
const filters = new Map<string, RoutineFilter>();
/** Whose cards each scope can show (before its filter), for the sheet. */
const scopePeople = new Map<string, FamilyMemberView[]>();
/** How each scope draws itself again (the Rutinas layout, a Personalizado card), for a filter that changed. */
const redraws = new Map<string, () => void>();
const SKIP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6l8 6-8 6zM15 6l0 0M17 6v12" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FILTER_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16l-6.2 7.4V18l-3.6 1.8v-7.4z" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/></svg>';
const isFiltered = (x: RoutineFilter | undefined) => !!x && (!x.done || x.skip || !!x.people);

/** The filter of a scope (the usual one when nobody changed it). */
export function routineFilter(scope: string): RoutineFilter {
  return filters.get(scope) ?? { done: true, skip: false, people: null };
}

/** `fn` draws `scope` again; the scope's drawer sets it each time it draws. */
export function onFilterRedraw(scope: string, fn: () => void): void {
  redraws.set(scope, fn);
}

/**
 * What a scope draws with its filter: the people picked (everyone when none of them is there), today's skipped rows
 * among the chores when asked, and whether the done ones show.
 */
export function applyFilter(f: FamilyDisplayState, people: FamilyMemberView[], scope: string): { f: FamilyDisplayState; people: FamilyMemberView[]; showDone: boolean } {
  scopePeople.set(scope, people);
  const x = routineFilter(scope);
  const picked = x.people ? people.filter((m) => x.people!.has(m.id)) : people;
  const ff = x.skip && f.skipped?.length ? { ...f, chores: [...f.chores, ...f.skipped.map((c) => ({ ...c, skip: true, done: false }))] } : f;
  return { f: ff, people: picked.length ? picked : people, showDone: x.done };
}

/** The filter's sheet: what shows, and whose cards. */
function filterPanelHtml(scope: string, members: FamilyMemberView[]): string {
  const { t } = ctx;
  const x = routineFilter(scope);
  const opt = (attr: string, on: boolean, em: string, label: string, style = '') =>
    `<button type="button" class="cs-kf-opt" ${attr} aria-pressed="${on}"${style}><span class="cs-kf-em">${em}</span><span>${esc(label)}</span></button>`;
  let html = `<div class="cs-kf"><h2 class="cs-title">${esc(t('kidsFilter'))}</h2>`
    + `<div class="cs-kf-h">${esc(t('kidsShow'))}</div><div class="cs-kf-row">`
    + opt('data-kf="done"', x.done, '✅', t('kidsShowDone')) + opt('data-kf="skip"', x.skip, '🙈', t('kidsShowSkipped')) + '</div>';
  if (members.length > 1) {
    html += `<div class="cs-kf-h">${esc(t('kidsWho'))}</div><div class="cs-kf-row">`
      + opt('data-kf="all"', !x.people, '👨‍👩‍👧‍👦', t('everyone'))
      + members.map((m) => opt(`data-kf-person="${esc(m.id)}"`, !!x.people?.has(m.id), esc(m.avatar || m.initials || m.name.slice(0, 1)), m.name, ` style="${memberStyle(m.color)}"`)).join('')
      + '</div>';
  }
  return `${html}</div>`;
}

/** Open the filter of `scope` (the people it can pick: `members`). */
function openFilter(scope: string, members: FamilyMemberView[]): void {
  const redraw = () => {
    repaintPanel();
    redraws.get(scope)?.();
    touchChanged();
  };
  showPanel({
    cls: 'cs-kf-card',
    html: () => filterPanelHtml(scope, members),
    tap: (el) => {
      const b = el.closest<HTMLElement>('[data-kf], [data-kf-person]');
      if (!b) return false;
      const x = { ...routineFilter(scope) };
      const k = b.dataset.kf;
      if (k === 'done') x.done = !x.done;
      else if (k === 'skip') x.skip = !x.skip;
      else if (k === 'all') x.people = null;
      else if (b.dataset.kfPerson) {
        const id = b.dataset.kfPerson;
        const set = new Set(x.people ?? []);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        x.people = set.size && set.size < members.length ? set : null;
      }
      if (isFiltered(x)) filters.set(scope, x);
      else filters.delete(scope);
      redraw();
      return true;
    },
  });
}

/**
 * The buttons of the times of day of `people` (and their chores), icons like Skylight's: the emoji and what is left
 * (red with a late chore), the name as the button's label. ''
 * with fewer than two groups. Drawn inside the element with data-tab-scope that holds the cards.
 */
export function routineTabsHtml(f: FamilyDisplayState, people: FamilyMemberView[], tick: Tick, o: { showDone?: boolean; scope?: string } = {}): string {
  const hhmm = hhmmOf(tick);
  const ids = new Set(people.map((m) => m.id));
  const mine = f.chores.filter((c) => ids.has(c.memberId) && !c.skip && (o.showDone !== false || !c.done));
  // the filter (#53): when there is something to filter (done or skipped ones, more than one person)
  const filterable = o.scope !== undefined && (f.chores.some((c) => c.done) || !!f.skipped?.length || f.members.length > 1 || isFiltered(filters.get(o.scope)));
  const filter = filterable
    ? `<button type="button" class="k-tab k-filter${isFiltered(filters.get(o.scope!)) ? ' is-on' : ''}" data-kfilter="1" aria-label="${esc(ctx.t('kidsFilter'))}" title="${esc(ctx.t('kidsFilter'))}"><span class="k-tab-em">${FILTER_SVG}</span></button>`
    : '';
  const groups = TAB_GROUPS.map((g) => {
    const list = mine.filter((c) => (g === 'chores' ? !!c.kind : !c.kind && c.slot === g));
    const grabbed = g === 'chores' && o.showDone !== false && (f.grabs ?? []).some((x) => x.done && ids.has(x.doneBy ?? ''));
    return { g, list, any: list.length > 0 || grabbed };
  }).filter((x) => x.any);
  if (groups.length < 2) return filter ? `<div class="k-tabs" role="group">${filter}</div>` : '';
  const now = slotOf(tick);
  return `<div class="k-tabs" role="group">${groups.map(({ g, list }) => {
    const left = list.filter((c) => !c.done).length;
    const late = list.some((c) => isLate(c, hhmm));
    const em = g === 'chores' ? '🧹' : SLOT_EMOJI[g];
    const label = ctx.t(g === 'chores' ? 'kidsChores' : SLOT_KEY[g]);
    const n = left ? `<span class="k-tab-n${late ? ' is-late' : ''}">${left}</span>` : `<span class="k-tab-ok">${CHECK}</span>`;
    return `<button type="button" class="k-tab${g === now ? ' is-now' : ''}" data-tab-to="${g}" aria-label="${esc(label)}" title="${esc(label)}"><span class="k-tab-em">${em}</span>${n}</button>`;
  }).join('')}${filter}</div>`;
}

const groupsOf = (scope: HTMLElement) => Array.from(scope.querySelectorAll<HTMLElement>('.k-tab[data-tab-to]')).map((b) => b.dataset.tabTo!);

function showGroups(scope: HTMLElement, on: Set<string>): void {
  for (const g of TAB_GROUPS) scope.classList.toggle(`k-hide-${g}`, !on.has(g));
  for (const b of Array.from(scope.querySelectorAll<HTMLElement>('.k-tab[data-tab-to]'))) b.setAttribute('aria-pressed', String(on.has(b.dataset.tabTo!)));
}

/** What shows when the whole day does not fit: this time of day, all day and the chores, or what is left later. */
function autoGroups(scope: HTMLElement, groups: string[]): Set<string> {
  const left = (g: string) => !!scope.querySelector(`.k-slot[data-slot="${g}"] .k-chore:not(.is-done):not(.is-skip)`);
  const now = scope.querySelector<HTMLElement>('.k-tab.is-now')?.dataset.tabTo;
  const on = new Set(groups.filter((g) => g === now || g === 'any' || g === 'chores'));
  if (![...on].some(left)) {
    const later = groups.slice(now ? groups.indexOf(now) + 1 : 0).find((g) => g !== 'chores' && left(g));
    if (later) on.add(later);
  }
  return on.size ? on : new Set(groups);
}

/** A tap on a button: its group shows or hides on every card (one always stays). */
function toggleTab(scope: HTMLElement | null, g: string): void {
  const key = scope?.dataset.tabScope;
  if (!scope || !key || !g) return;
  const groups = groupsOf(scope);
  const on = new Set(groups.filter((x) => !scope.classList.contains(`k-hide-${x}`)));
  if (on.has(g)) {
    if (on.size === 1) return;
    on.delete(g);
  }
  else on.add(g);
  tabPicks.set(key, on);
  showGroups(scope, on);
  for (const box of Array.from(scope.querySelectorAll<HTMLElement>('.k-slots, .kr-cards'))) {
    box.scrollTop = 0;
    markEnds(box);
  }
  for (const k of Array.from(scrolled.keys())) if (k.startsWith(`${key}|`)) scrolled.delete(k);
  touchChanged();
}

/** The fade at an end of a list that scrolls: there is more that way. */
function markEnds(box: HTMLElement): void {
  box.classList.toggle('k-more-up', box.scrollTop > 2);
  box.classList.toggle('k-more-down', box.scrollTop + box.clientHeight < box.scrollHeight - 2);
}

const scrollKey = (box: HTMLElement) => {
  const scope = box.closest<HTMLElement>('[data-tab-scope]')?.dataset.tabScope ?? '';
  return `${scope}|${box.closest<HTMLElement>('[data-member]')?.dataset.member ?? 'all'}`;
};

/**
 * A list of a family card on a touch screen (#53): it scrolls instead of dropping rows, faded at the end that has
 * more, and goes back to the top after the idle time.
 */
export function touchScroll(list: HTMLElement): void {
  list.classList.add('k-scroll');
  for (const b of Array.from(touchBodies)) if (!b.isConnected) touchBodies.delete(b);
  if (!touchBodies.has(list)) {
    touchBodies.add(list);
    list.addEventListener('scroll', () => {
      scrolled.set(`list|${Array.from(touchBodies).indexOf(list)}`, list.scrollTop);
      markEnds(list);
      touchChanged();
    });
  }
  joinIdle();
  markEnds(list);
}

function joinIdle(): void {
  if (idleJoined) return;
  idleJoined = true;
  calTouchJoin({
    away: () => tabPicks.size > 0 || filters.size > 0 || Array.from(scrolled.values()).some((v) => v > 2),
    home: () => {
      tabPicks.clear();
      scrolled.clear();
      if (filters.size) {
        const scopes = Array.from(filters.keys());
        filters.clear();
        for (const sc of scopes) redraws.get(sc)?.();
      }
      for (const b of Array.from(touchBodies)) {
        if (!b.isConnected) {
          touchBodies.delete(b);
          continue;
        }
        for (const box of [b, ...Array.from(b.querySelectorAll<HTMLElement>('.k-slots'))]) box.scrollTop = 0;
        if (b.classList.contains('k-scroll')) markEnds(b);
        else fitRoutineCards(b);
      }
    },
  });
}

function fitTouch(body: HTMLElement, cards: HTMLElement[], over: (box: HTMLElement) => boolean): void {
  if (!touchBodies.has(body)) {
    touchBodies.add(body);
    // (scroll does not bubble: caught on the way down)
    body.addEventListener('scroll', (e) => {
      const box = e.target as HTMLElement;
      if (!box.classList?.contains('k-slots') && box !== body) return;
      scrolled.set(scrollKey(box), box.scrollTop);
      markEnds(box);
      touchChanged();
    }, true);
  }
  joinIdle();
  const scope = body.closest<HTMLElement>('[data-tab-scope]');
  const boxes = () => cards.map((c) => c.querySelector<HTMLElement>('.k-slots')).filter((b): b is HTMLElement => !!b);
  if (scope) {
    const groups = groupsOf(scope);
    const picked = tabPicks.get(scope.dataset.tabScope ?? '');
    const on = picked ? new Set(groups.filter((g) => picked.has(g))) : null;
    if (!groups.length) showGroups(scope, new Set(TAB_GROUPS));
    else if (on?.size) showGroups(scope, on);
    else {
      // the whole day while it fits (landscape: each card has its height; portrait: the cards share the list's)
      showGroups(scope, new Set(groups));
      if (groups.length && (over(body) || boxes().some(over))) showGroups(scope, autoGroups(scope, groups));
    }
  }
  for (const box of [body, ...boxes()]) {
    const top = scrolled.get(scrollKey(box));
    if (top !== undefined && Math.abs(box.scrollTop - top) > 1) box.scrollTop = top;
    markEnds(box);
  }
}

/**
 * Fit Rutinas cards (`.k-card` in `body`) to their room: whole routines go, then groups fold, never half a row.
 */
export function fitRoutineCards(body: HTMLElement): void {
  const cards = Array.from(body.querySelectorAll<HTMLElement>('.k-card'));
  for (const r of Array.from(body.querySelectorAll<HTMLElement>('.fit-hide'))) r.classList.remove('fit-hide');
  for (const r of Array.from(body.querySelectorAll<HTMLElement>('.k-fold, .k-squeeze, .k-dense'))) r.classList.remove('k-fold', 'k-squeeze', 'k-dense');
  for (const m of Array.from(body.querySelectorAll<HTMLElement>('.k-more'))) m.textContent = '';
  const over = (box: HTMLElement) => box.scrollHeight > box.clientHeight + 1;
  const scope = body.closest<HTMLElement>('[data-tab-scope]');
  if (!body.closest('.k-touch') && scope) showGroups(scope, new Set(TAB_GROUPS));
  // a touch screen (#53): nothing is dropped; when the day does not fit, the times of day not on now hide (the
  // buttons on top show them again) and what is still too long scrolls
  if (body.closest('.k-touch')) {
    fitTouch(body, cards, over);
    return;
  }
  // "+N más" under a group counts its routines still to do that were dropped
  const more = (list: Element) => {
    const k = list.querySelectorAll('.k-chore.fit-hide:not(.is-done)').length;
    list.querySelector('.k-more')!.textContent = k ? ctx.t('more', { n: k }) : '';
  };
  // every change is kept, so the ones that freed more room than needed can be taken back at the end
  type Change = { el: HTMLElement; cls: string };
  const apply = (log: Change[], el: HTMLElement, cls: string) => {
    el.classList.add(cls);
    log.push({ el, cls });
    const list = el.closest('.k-list');
    if (list) more(list);
    return true;
  };
  const FOLD_ORDER = ['is-past', 'is-any', 'is-now'];
  // One change on a card, least useful first. Folded lines are never dropped: they say what is hidden.
  //   the rows closer together, routines already done (a group left with none folds), earlier groups that are all done, later groups folded
  //   (the evening first), the last routine of the longest group ("+N más"), the other groups folded (earlier,
  //   all day, now), and as a last resort the whole list as one line ("3 por hacer").
  const step = (c: HTMLElement, log: Change[]): boolean => {
    if (c.classList.contains('k-squeeze')) return false;
    // first the rows closer together, before anything goes
    if (!c.classList.contains('k-dense')) return apply(log, c, 'k-dense');
    const done = visible(c, '.k-slot:not(.k-fold) .k-chore.is-done').pop();
    if (done) {
      const list = done.closest('.k-list')!;
      return visible(list, '.k-chore').length > 1 ? apply(log, done, 'fit-hide') : apply(log, done.closest<HTMLElement>('.k-slot')!, 'k-fold');
    }
    const past = visible(c, '.k-collapsed').pop();
    if (past) return apply(log, past, 'fit-hide');
    const later = visible(c, '.k-foldable:not(.k-fold)').sort((a, b) => SLOTS.indexOf(b.dataset.slot as ChoreSlot) - SLOTS.indexOf(a.dataset.slot as ChoreSlot))[0];
    if (later) return apply(log, later, 'k-fold');
    let best: HTMLElement | null = null, n = 1;
    for (const l of visible(c, '.k-slot:not(.k-fold) .k-list')) {
      const rows = visible(l, '.k-chore');
      if (rows.length > n) {
        n = rows.length;
        best = rows[rows.length - 1];
      }
    }
    if (best) return apply(log, best, 'fit-hide');
    const open = visible(c, '.k-slot:not(.k-fold):not(.k-collapsed)')
      .sort((a, b) => FOLD_ORDER.findIndex((x) => a.classList.contains(x)) - FOLD_ORDER.findIndex((x) => b.classList.contains(x)))[0];
    if (open) return apply(log, open, 'k-fold');
    return apply(log, c, 'k-squeeze');
  };
  // take back the changes that are no longer needed, the most useful first (the last ones made)
  const giveBack = (box: HTMLElement, log: Change[]) => {
    for (let i = log.length - 1; i >= 0; i--) {
      const { el, cls } = log[i];
      el.classList.remove(cls);
      const list = el.closest('.k-list');
      if (list) more(list);
      if (over(box)) {
        el.classList.add(cls);
        if (list) more(list);
      }
    }
  };
  for (const c of cards) {
    const box = c.querySelector<HTMLElement>('.k-slots') ?? c;
    const log: Change[] = [];
    for (let guard = 0; guard < 300 && over(box) && step(c, log); guard++);
    if (log.length) giveBack(box, log);
  }
  // portrait: the rows grow with their routines, so the whole list may still be too tall; the tallest card gives
  // first, until everyone fits
  const log: Change[] = [];
  const height = (c: HTMLElement) => (c.classList.contains('k-squeeze') ? -1 : c.getBoundingClientRect().height);
  for (let guard = 0; guard < 600 && over(body); guard++) {
    const order = [...cards].sort((a, b) => height(b) - height(a));
    if (!order.some((c) => step(c, log))) break;
  }
  if (log.length) giveBack(body, log);
}

export class Kids {
  private kind = '';
  private taps: ChoreTaps;
  /** routine tapped last: it gets the small pop once */
  private popId = '';
  private qrCache = { url: '', svg: '' };
  private last: { d: KidsData; tick: Tick } | null = null;

  /** `onToggle(choreId, done, memberId)`: a tap on a routine (memberId: who did an up for grabs chore). */
  constructor(private root: HTMLElement, onToggle: (choreId: string, done: boolean, memberId?: string) => void) {
    watchAvatarErrors(root);
    this.taps = new ChoreTaps(root, onToggle);
    root.dataset.tabScope = 'kids';
  }

  /** Build the skeleton of a kids layout (empty for every other layout). */
  setPreset(preset: string): void {
    const kind = isKidsPreset(preset) ? preset : '';
    if (kind === this.kind) return;
    this.kind = kind;
    this.taps.set(false);
    this.root.className = kind ? `kids kids-${kind}` : 'kids';
    this.root.innerHTML = SKELETON[kind] ?? '';
  }

  get active(): boolean {
    return !!this.kind;
  }

  render(d: KidsData, tick: Tick): void {
    this.last = { d, tick };
    if (!this.kind) return;
    this.taps.set(d.touch && !!d.family?.touch);
    if (this.kind === 'kidsRoutines') this.routines(d, tick);
    else if (this.kind === 'kidsFamily') this.familyDay(d, tick);
    else this.meals(d, tick);
    this.popId = '';
    this.fit();
  }

  /** Show a tap at once (the row pops when it is drawn next). */
  pop(choreId: string): void {
    this.popId = choreId;
  }

  // ------------------------------------------------------------------------------------------------ shared pieces
  private qr(url: string): string {
    if (this.qrCache.url !== url) this.qrCache = { url, svg: qrSvg(url, { dark: '#111114', light: '#ffffff' }) };
    return this.qrCache.svg;
  }

  private qrTile(f: FamilyDisplayState | null): string {
    // the family data has the say (a revoked link is null there while the config still has the old one); the
    // admin's preview follows the unsaved settings, which only its config carries
    const url = isPreview || !f ? ctx.cfg.family?.qrUrl ?? null : f.qrUrl;
    if (!url || f?.private) return '';
    return `<div class="k-qr"><div class="k-qr-img">${this.qr(url)}</div><span>${esc(ctx.t('kidsScan'))}</span></div>`;
  }

  private weather(w: WeatherResponse | null): string {
    if (!ctx.cfg.weather.enabled || !w?.current) return '';
    const c = w.current;
    const temp = Number.isFinite(c.temp) ? `${Math.round(c.temp)}°` : '–';
    return `<div class="k-wx"><span class="k-wx-ic">${weatherIcon(c.code, c.isDay, { animated: false })}</span><span class="k-wx-t">${temp}</span>${warningPill(w, ctx.cfg, { short: true })}</div>`;
  }

  private dateLine(key: string): string {
    return formatDateLine(ctx.lang, key, ctx.cfg.datetime.dateFormat, ctx.cfg.datetime.dateCustom);
  }

  // ------------------------------------------------------------------------------------------------ Rutinas
  private routines(d: KidsData, tick: Tick): void {
    const f = d.family;
    const head = this.root.querySelector<HTMLElement>('.k-head')!;
    // people with something today (an up for grabs chore they did counts)
    const people = f && !f.hidden ? f.members.filter((m) => m.total > 0 || f.grabs?.some((g) => g.done && g.doneBy === m.id)) : [];
    // the filter (#53, touch): whose cards, the done and the skipped ones
    const flt = f && this.taps.active ? applyFilter(f, people, 'kids') : null;
    onFilterRedraw('kids', () => this.redraw(tick));
    const tabs = this.taps.active && f ? routineTabsHtml(flt!.f, flt!.people, tick, { scope: 'kids', showDone: flt!.showDone }) : '';
    setHTML(head, `<div class="k-when"><span class="k-date">${esc(this.dateLine(tick.dayKey))}</span><span class="k-time">${esc(hm(tick.now.getTime()))}</span></div>
      ${tabs}<div class="k-side">${this.weather(d.weather)}${this.qrTile(f)}</div>`);
    const body = this.root.querySelector<HTMLElement>('.kr-cards')!;
    // up for grabs (#53): a card of its own, first, with what is still open
    const grabs = f && !f.hidden ? grabsCardHtml(f, { touch: this.taps.active, pop: this.popId, cards: new Set(people.map((m) => m.id)) }) : '';
    this.taps.people = f?.members ?? [];
    const shown = flt?.people ?? people;
    const n = shown.length + (grabs ? 1 : 0);
    body.style.setProperty('--kr-n', String(Math.max(1, n)));
    body.classList.toggle('kr-many', n >= 5);
    if (!n) {
      setHTML(body, emptyStateHtml(f));
      return;
    }
    const cards = routineCardsHtml(flt?.f ?? f!, shown, tick, { touch: this.taps.active, pop: this.popId, showDone: flt?.showDone ?? true });
    setHTML(body, grabs + cards.join(''));
  }

  // ------------------------------------------------------------------------------------------------ Familia
  private familyDay(d: KidsData, tick: Tick): void {
    const { t } = ctx;
    const f = d.family;
    const nowMs = tick.now.getTime();
    const today = tick.dayKey;
    const h = tick.parts.hour;
    const greet = t(h < 13 ? 'greetMorning' : h < 20 ? 'greetAfternoon' : 'greetEvening');
    const left = d.events.filter((e) => e.timed && e.startKey === today && e.endMs > nowMs).length;
    const summary = [left === 0 ? t('kidsNoEventsLeft') : left === 1 ? t('kidsEventsLeft1') : t('kidsEventsLeft', { n: left })];
    const people = f && !f.hidden ? f.members.filter((m) => m.total > 0) : [];
    const total = people.reduce((s, m) => s + m.total, 0);
    if (total) summary.push(t('kidsRoutinesDone', { done: people.reduce((s, m) => s + m.done, 0), total }));
    setHTML(this.root.querySelector<HTMLElement>('.k-head')!, `<div class="kf-greet"><h1>${esc(greet)}</h1><p>${esc(summary.join(' · '))}</p></div>
      <div class="k-side"><div class="k-when"><span class="k-time">${esc(hm(nowMs))}</span><span class="k-date">${esc(this.dateLine(today))}</span></div>${this.weather(d.weather)}${this.qrTile(f)}</div>`);

    const card = (cls: string, icon: string, title: string, body: string) =>
      `<section class="kf-card ${cls}"><h2 class="kf-h"><span>${icon}</span>${esc(title)}</h2>${body}</section>`;

    // today: all-day pills, what is left of the timed events, then tomorrow's first two
    const byCal = new Map((f?.members ?? []).filter((m) => m.calendarId).map((m) => [m.calendarId as string, m]));
    const evRow = (e: NEvent, extra = '') => {
      const m = e.ev.who ?? byCal.get(e.ev.sourceId);
      const on = e.startMs <= nowMs && e.endMs > nowMs;
      const who = m ? `<span class="kf-ev-who" style="${memberStyle(m.color)}">${avatar(m)}</span>` : '';
      return `<div class="kf-ev${on ? ' is-now' : ''}${extra}" style="--ec:${esc(e.color)}"><b class="kf-ev-tm">${esc(on ? t('happeningNow') : hm(e.startMs))}</b><span class="kf-ev-tt">${e.emoji ? `<i>${esc(e.emoji)}</i>` : ''}${esc(e.title)}</span>${who}</div>`;
    };
    const allDay = d.events.filter((e) => e.bar && e.spanFirst <= today && e.spanLast >= today);
    const timed = d.events.filter((e) => e.timed && e.startKey === today && e.endMs > nowMs).sort((a, b) => a.startMs - b.startMs);
    const tomorrow = addDays(today, 1);
    const next = d.events.filter((e) => e.timed && e.startKey === tomorrow).sort((a, b) => a.startMs - b.startMs).slice(0, 2);
    const pills = allDay.length ? `<div class="kf-pills">${allDay.map((e) => `<span class="kf-pill" style="--ec:${esc(e.color)}">${e.emoji ? `<i>${esc(e.emoji)}</i>` : ''}${esc(e.title)}</span>`).join('')}</div>` : '';
    const todayRows = timed.length ? timed.map((e) => evRow(e)).join('') : `<div class="kf-none">${esc(t('nothingMoreToday'))}</div>`;
    const tmr = next.length ? `<div class="kf-sub kf-tmr">${esc(relativeDayLabel(ctx.lang, tomorrow, today, false))}</div>${next.map((e) => evRow(e, ' kf-tmr')).join('')}` : '';
    const agenda = card('kf-today', '📅', t('today'), `${pills}<div class="kf-list">${todayRows}${tmr}</div><div class="kf-more"></div>`);

    // routines: one row per person
    let routines: string;
    if (f?.hidden || !people.length) routines = card('kf-routines', '⭐', t('kidsRoutines'), emptyStateHtml(f, 'is-small'));
    else {
      const rows = people.map((m) => personRowHtml(f!, m, tick, { touch: this.taps.active, pop: this.popId }));
      // up for grabs (#53): the ones still open, as pills after the people
      const open = (f!.grabs ?? []).filter((g) => !g.done && g.memberIds.length);
      this.taps.people = f!.members;
      if (open.length) rows.push(`<div class="kf-grabs"><span class="kf-grabs-h">🙋 ${esc(t('kidsGrabs'))}</span>${open.map((g) => grabHtml(g, f!, { touch: this.taps.active, pop: this.popId, pill: true })).join('')}</div>`);
      // five or six people: two people a row (landscape), so nobody is left out
      routines = card(`kf-routines${people.length > 4 ? ' is-many' : ''}`, '⭐', t('kidsRoutines'), `<div class="kf-list">${rows.join('')}</div><div class="kf-more"></div>`);
    }

    // today's meals, to-dos, rewards
    const side: string[] = [];
    const meals = f?.meals;
    if (meals && ctx.cfg.family?.mealsEnabled !== false) {
      const rows = mealRowsHtml(meals, today);
      side.push(card('kf-meals', '🍽️', t('kidsMealsToday'), rows.length ? `<div class="kf-list">${rows.join('')}</div>` : `<div class="kf-none">${esc(t('kidsNoMealsDay'))}</div>`));
    }
    const sorted = todoItemsOf(ctx.cfg);
    if (ctx.cfg.todo.enabled && sorted.length) {
      const rows = sorted.map((i) => `<div class="kf-task${i.done ? ' is-done' : ''}${todoSub(i).cls}"${todoSub(i).style}><span class="k-check">${i.done ? CHECK : ''}</span><span>${esc(i.text)}</span>${todoMetaHtml(i)}</div>`);
      const head = todoHeadOf(ctx.cfg, t('kidsTasks'));
      side.push(card('kf-tasks', esc(head.icon), head.title, `<div class="kf-list">${rows.join('')}</div><div class="kf-more"></div>`));
    }
    if (f) {
      const rows = rewardRowsHtml(f);
      if (rows.length) side.push(card('kf-rewards', '🎁', t('kidsRewards'), `<div class="kf-list">${rows.join('')}</div>`));
    }
    setHTML(this.root.querySelector<HTMLElement>('.kf-cols')!,
      `<div class="kf-col">${agenda}</div><div class="kf-col">${routines}</div>${side.length ? `<div class="kf-col">${side.join('')}</div>` : ''}`);
    this.root.querySelector<HTMLElement>('.kf-cols')!.style.setProperty('--kf-n', String(side.length ? 3 : 2));
  }

  private fitFamily(): void {
    const box = this.root.querySelector<HTMLElement>('.kf-cols');
    if (!box) return;
    for (const r of Array.from(box.querySelectorAll<HTMLElement>('.fit-hide'))) r.classList.remove('fit-hide');
    for (const m of Array.from(box.querySelectorAll<HTMLElement>('.kf-more'))) m.textContent = '';
    const portrait = document.getElementById('app')?.classList.contains('portrait');
    const cols = portrait ? [box] : Array.from(box.querySelectorAll<HTMLElement>('.kf-col'));
    for (const col of cols) {
      // rewards first, then tomorrow, then rows from the end of the longest card; the routines give their "next
      // routine" pills, then their bars, then whole people from the end ("+N más", one person always stays)
      const pick = (): HTMLElement | null => {
        const rw = visible(col, '.kf-rewards')[0];
        if (rw) return rw;
        const tm = visible(col, '.kf-tmr').pop();
        if (tm) return tm;
        let best: HTMLElement | null = null, n = 1;
        for (const c of Array.from(col.querySelectorAll<HTMLElement>('.kf-card'))) {
          const rows = visible(c, '.kf-ev, .kf-task, .kf-meal');
          if (rows.length > n) {
            n = rows.length;
            best = rows[rows.length - 1];
          }
        }
        if (best) return best;
        const next = visible(col, '.kf-row .k-chore, .kf-row .kf-next').pop();
        if (next) return next;
        const bar = visible(col, '.kf-row .k-progress').pop();
        if (bar) return bar;
        const people = visible(col, '.kf-row');
        return people.length > 1 ? people[people.length - 1] : null;
      };
      fitRows(col, pick, (row) => {
        // "Mañana" goes with its last event
        const sub = col.querySelector<HTMLElement>('.kf-sub.kf-tmr');
        if (sub && !visible(col, '.kf-ev.kf-tmr').length) sub.classList.add('fit-hide');
        const c = row.closest('.kf-card');
        const more = c?.querySelector('.kf-more');
        if (!c || !more) return;
        const k = c.querySelectorAll('.kf-ev.fit-hide:not(.kf-tmr), .kf-task.fit-hide, .kf-row.fit-hide').length;
        more.textContent = k ? ctx.t('more', { n: k }) : '';
      });
    }
  }

  // ------------------------------------------------------------------------------------------------ Semana de comidas
  private meals(d: KidsData, tick: Tick): void {
    const { t } = ctx;
    const f = d.family;
    const nowMs = tick.now.getTime();
    const today = tick.dayKey;
    const nx = d.events.filter((e) => e.timed && e.startKey === today && e.endMs > nowMs).sort((a, b) => a.startMs - b.startMs)[0];
    const next = nx
      ? `<div class="km-next" style="--ec:${esc(nx.color)}"><b>${esc(nx.startMs <= nowMs ? t('happeningNow') : hm(nx.startMs))}</b><span>${nx.emoji ? `${esc(nx.emoji)} ` : ''}${esc(nx.title)}</span></div>`
      : `<div class="km-next is-empty"><span>${esc(t('nothingMoreToday'))}</span></div>`;
    setHTML(this.root.querySelector<HTMLElement>('.k-head')!, `<div class="k-when"><span class="k-time">${esc(hm(nowMs))}</span><span class="k-date">${esc(this.dateLine(today))}</span></div>
      ${next}<div class="k-side">${this.weather(d.weather)}${this.qrTile(f)}</div>`);
    const wrap = this.root.querySelector<HTMLElement>('.km-wrap')!;
    const meals = f?.meals;
    if (!meals || !meals.slots.length) {
      setHTML(wrap, `<div class="k-empty"><span class="k-empty-em">🍽️</span><b>${esc(t('kidsMealsOff'))}</b></div>`);
      return;
    }
    const html = mealsGridHtml(meals, today, !!document.getElementById('app')?.classList.contains('portrait'));
    setHTML(wrap, `<h2 class="km-title">${esc(t('kidsMealsWeek'))}</h2>${html}`);
  }

  /** Drop whatever does not fit (after layout changes: resize, fonts). */
  fit(): void {
    if (this.kind === 'kidsRoutines') {
      const body = this.root.querySelector<HTMLElement>('.kr-cards');
      if (body) fitRoutineCards(body);
    }
    else if (this.kind === 'kidsFamily') this.fitFamily();
  }

  /** Draw again with the last data (the clock of a new minute, a resize). */
  redraw(tick: Tick): void {
    if (this.last) this.render(this.last.d, tick);
  }
}
