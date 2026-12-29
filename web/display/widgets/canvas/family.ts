// Personalizado "Familia y hogar": family members, routines, points, rewards and today's chores, the meals of today
// and of the week, upcoming birthdays, the highlights pills and the announcement on screen.
//
// - The family cards draw with the kids layouts' own pieces (widgets/kids.ts: avatars, routines, rows, rewards, meals),
//   from the same data (GET /api/display/family, main.ts), so privacy works exactly as there: on a private screen the
//   server sends initials, no photos, no stars, rewards or taps, and with family.privacy 'hide' no members or routines
//   at all (the cards then say "Modo privado"). Every piece of text in those builders goes through esc().
// - Taps on routines go through env.toggleChore(), the kids layouts' path with its trust rules (the screen's
//   family.touch setting, online, not private, never in the admin's preview; the server checks the credential too).
// - Birthdays come from the screen's events (the Cumpleaños calendar), highlights reuse widgets/highlights.ts, and the
//   announcement card shows the newest announcement of widgets/alerts.ts; those three write their text as text.
import { canvasCards } from '../../../../server/core/canvasCore.js';
import type { FamilyDisplayState, FamilyMemberView, FamilyMoneyView } from '../../../shared/types';
import { dateKeyInTz, diffDays, formatDatePattern, LOCALES, monthName, keyToUTC, weekdayName } from '../../../shared/i18n';
import { calTouchOn, calTouchWakes, tapZone } from '../../calTouch';
import { openRedeem } from '../../rewardRedeem';
import { mealAttr } from '../../mealEdit';
import { isTap } from '../../taps';
import { ctx } from '../../ctx';
import { esc, setHTML } from '../../dom';
import { Highlights, isBirthday } from '../highlights';
import {
  avatar, barHtml, ChoreTaps, choreHtml, grabHtml, grabsCardHtml, hhmmOf, emptyStateHtml, fitRoutineCards, fitRows, MEAL_EMOJI, mealRowsHtml, mealsGridHtml, memberStyle,
  applyFilter, goalHtml, onFilterRedraw, personRowHtml, rewardCatalogHtml, rewardRowsHtml, routineCardsHtml, routineTabsHtml, starsHtml, touchScroll, visible, watchAvatarErrors,
} from '../kids';
import type { AdapterBox, AdapterEnv, CanvasAdapter, CanvasTopic } from './types';
import type { BigRow, BigView } from '../../cardSheetCore';
import { chipColors } from '../../color';
import { showEvent } from '../../calTouch';
import { BIG_MAX, bigDay } from './big';

type Props = Record<string, any>;

/** A small centred note (no data, private, turned off). Text through esc(). */
const note = (emoji: string, text: string, cls = '') =>
  `<div class="k-empty is-small${cls ? ` ${cls}` : ''}"><span class="k-empty-em">${esc(emoji)}</span><b>${esc(text)}</b></div>`;
const privateNote = () => note('🔒', ctx.t('privateMode'), 'k-private');

/** What a family card says instead of its content (Familia off, not loaded yet, private), or null to draw it. */
function gate(env: AdapterEnv): { html: string } | null {
  if (!env.cfg().family?.enabled) return { html: note('👨‍👩‍👧‍👦', ctx.t('cvFamilyOff')) };
  if (!env.family().state) return { html: '' };
  return null;
}

/** Members of the screen, only those the item picked (null = all), in the item's order when it picked some. */
function membersOf(f: FamilyDisplayState, ids: unknown): FamilyMemberView[] {
  if (!Array.isArray(ids)) return f.members;
  return ids.map((id) => f.members.find((m) => m.id === id)).filter((m): m is FamilyMemberView => !!m);
}

/** A person in a large view: their emoji (or initials) in front, a bar of their colour. */
const personRow = (m: FamilyMemberView, r: Omit<BigRow, 'em' | 'color'>): BigRow => ({ em: m.avatar || m.initials || m.name.slice(0, 1), color: chipColors(m.color).base, ...r });

/**
 * Drop rows of `sel` from the end of `list` until `root` stops overflowing (one always stays), with "+N más" in
 * root's .kf-more (counted as it goes, so the line itself has room). `first` gives rows to drop before those.
 */
function fitList(root: HTMLElement, list: HTMLElement | null, sel: string, first?: () => HTMLElement | null | undefined): void {
  if (!list) return;
  for (const r of Array.from(list.querySelectorAll('.fit-hide'))) r.classList.remove('fit-hide');
  const more = root.querySelector<HTMLElement>('.kf-more');
  if (more) more.textContent = '';
  fitRows(root, () => {
    const pre = first?.();
    if (pre) return pre;
    const left = visible(list, sel);
    return left.length > 1 ? left[left.length - 1] : null;
  }, () => {
    if (!more) return;
    // (days gone by that leave are not more to come)
    const k = list.querySelectorAll(`${sel}.fit-hide:not(.is-past)`).length;
    more.textContent = k ? ctx.t('more', { n: k }) : '';
  });
  // down to one row that only fits alone (a small box, a busy day): the row stays whole and the "+N more" line goes
  if (more?.textContent && root.scrollHeight > root.clientHeight + 1) more.textContent = '';
}

/**
 * A box one row high (the compact look, widgets/canvas.ts miniMark): the card is one line, its rows side
 * by side (styles-canvas-mini.css).
 */
const isLine = (root: HTMLElement) => root.dataset.mini !== undefined && root.dataset.mh === '1';

/**
 * fitList for a card on one line: rows drop from the end while the line is wider than the card, with "+N" after
 * them; the last row left shrinks (its text ends in …) instead of going.
 */
function fitAcross(root: HTMLElement, list: HTMLElement | null, sel: string): void {
  if (!list) return;
  for (const r of Array.from(list.querySelectorAll('.fit-hide'))) r.classList.remove('fit-hide');
  list.classList.remove('is-one');
  const more = root.querySelector<HTMLElement>('.kf-more');
  if (more) more.textContent = '';
  const over = () => list.scrollWidth > list.clientWidth + 1 || root.scrollWidth > root.clientWidth + 1;
  for (let guard = 0; guard < 60 && over(); guard++) {
    const left = visible(list, sel);
    if (left.length <= 1) break;
    left[left.length - 1].classList.add('fit-hide');
    const k = list.querySelectorAll(`${sel}.fit-hide`).length;
    if (more) more.textContent = k ? `+${k}` : '';
  }
  // one row left that is still too wide: it shrinks, and "+N" gives it the room
  if (over()) {
    list.classList.add('is-one');
    if (more) more.textContent = '';
  }
}

/** The note of an empty card (true: there is one): in a small box, the words without the emoji. */
function fitNote(root: HTMLElement): boolean {
  const e = root.querySelector('.k-empty');
  if (!e) return false;
  e.classList.remove('is-bare');
  if (root.scrollHeight > root.clientHeight + 1) e.classList.add('is-bare');
  return true;
}

/** fitList, or fitAcross for a card on one line. */
const fitRowsOf = (root: HTMLElement, list: HTMLElement | null, sel: string, first?: () => HTMLElement | null | undefined) =>
  (isLine(root) ? fitAcross(root, list, sel) : fitList(root, list, sel, first));

interface Spec {
  cls: string;
  /** body html (from the kids builders, text escaped); '' = nothing yet; null = nothing to show (card hidden) */
  html(env: AdapterEnv, box: AdapterBox | null, o: { touch: boolean; pop: string }): string | null;
  /** drop what does not fit (after every draw and resize) */
  fit?(root: HTMLElement, env: AdapterEnv): void;
  /** classes of the card's shape in its box, set before it draws (tiles in a big box) */
  shape?(root: HTMLElement, box: AdapterBox, env: AdapterEnv): void;
  /** data topics it draws again on */
  topics: CanvasTopic[];
  /** draw again every minute (the time of day of routines, today's meals, "in 3 days") */
  minute?: boolean;
  /** routines may be ticked off by touch */
  taps?: boolean;
  /** a tap (pointerup) on the card, for cards with taps of their own (a reward to redeem) */
  onUp?(e: PointerEvent, root: HTMLElement, env: AdapterEnv): void;
  /** what it shows, large, for a touch screen (#51, CanvasAdapter.big); null: nothing */
  big?(env: AdapterEnv, f: FamilyDisplayState, root: HTMLElement): BigView | null;
}

/** The card's width and height on screen in rem (the box handed to layout is in its own pixels: smaller when it grows, larger at a text size under 100 %). */
function onScreen(root: HTMLElement, b: AdapterBox): [number, number] {
  const r = root.getBoundingClientRect();
  return [r.width / b.rem, r.height / b.rem];
}

/** A family card: draws `spec.html` into the card body, taps through the kids' ChoreTaps, fits on resize. */
function familyCard(spec: Spec): () => CanvasAdapter {
  return () => {
    let env: AdapterEnv;
    let root: HTMLElement;
    let taps: ChoreTaps | null = null;
    let box: AdapterBox | null = null;
    let pop = '';
    let empty = false;
    const render = () => {
      const touch = !!spec.taps && env.family().touch;
      taps?.set(touch);
      if (taps) taps.people = env.family().state?.members ?? [];
      if (spec.taps) onFilterRedraw(`cv:${env.item().id}`, render);
      const html = spec.html(env, box, { touch, pop });
      pop = '';
      empty = html === null;
      setHTML(root, html ?? '');
      spec.fit?.(root, env);
    };
    return {
      mount(r, e) {
        root = r;
        env = e;
        root.classList.add('cv-fam', ...spec.cls.split(' '));
        watchAvatarErrors(root);
        if (spec.onUp) root.addEventListener('pointerup', (ev) => spec.onUp!(ev, root, env));
        if (spec.taps) {
          // memberId: who did an up for grabs chore (the name picker)
          taps = new ChoreTaps(root, (id, done, memberId) => {
            pop = id;
            env.toggleChore(id, done, memberId);
          });
        }
        render();
      },
      update: () => render(),
      layout(b) {
        const shape = !box || box.w !== b.w || box.h !== b.h;
        box = b;
        // a narrow box (a wide sidebar): the chore's own icon goes, so its name reads
        root.classList.toggle('is-narrow', b.w / b.rem < 32);
        spec.shape?.(root, b, env);
        if (shape) render();
        // the same box laid out again (the fonts came in, the card grew): what fits is worked out again
        else spec.fit?.(root, env);
      },
      tick(t) {
        if (spec.minute && t.minuteChanged) render();
      },
      data(topic) {
        if (topic === 'config' || topic === 'family' || spec.topics.includes(topic)) render();
      },
      empty: () => empty,
      // (only with the family data, and nothing of a private or hidden family)
      big: spec.big ? () => {
        const f = env.family().state;
        return f && !f.hidden && env.cfg().family?.enabled ? spec.big!(env, f, root) : null;
      } : undefined,
      destroy() {
        taps?.set(false);
        root.textContent = '';
      },
    };
  };
}

/** Another card of `kind` on the same screen (the canvas the card is on), optionally one that `ok` accepts. */
function onSameScreen(env: AdapterEnv, kind: string, ok: (it: { props: unknown }) => boolean = () => true): boolean {
  const me = env.item().id;
  const items = canvasCards(env.cfg().canvas?.items) as { id: string; kind: string; props: unknown }[];
  return items.some((it) => it.id !== me && it.kind === kind && ok(it));
}

// ------------------------------------------------------------------------------------------------ members
const members = familyCard({
  cls: 'cvf-members',
  topics: [],
  html(env) {
    const g = gate(env);
    if (g) return g.html;
    const f = env.family().state!;
    const p = env.item().props as Props;
    const list = membersOf(f, p.memberIds);
    if (f.hidden || !list.length) return emptyStateHtml(f, 'is-small');
    const pts = p.showPoints !== false;
    // the day's progress only when no Rutinas card on the screen shows it already (each value said once)
    const bars = !onSameScreen(env, 'family.routines');
    const rows = list.map((m) => `<div class="cvf-person" style="${memberStyle(m.color)}">${avatar(m)}<span class="k-name">${esc(m.name)}</span>${pts ? starsHtml(f, m) : ''}${m.total && bars ? barHtml(m) : ''}${pts ? goalHtml(f, m) : ''}</div>`);
    return `<div class="cvf-people" style="--cvf-n:${list.length}">${rows.join('')}</div><div class="kf-more"></div>`;
  },
  // a box past the named sizes: as many faces a row as gives each the most room (a face and its name are about 1.6
  // times as tall as wide), so they grow in a grid of their own instead of one long row or a lone face on a row
  shape(root, b, env) {
    const f = env.family().state;
    const n = f && !f.hidden ? membersOf(f, (env.item().props as Props).memberIds).length : 0;
    let best = 0;
    if (root.dataset.room !== undefined && n > 1 && !isLine(root)) {
      const [w, h] = onScreen(root, b);
      let score = 0;
      for (let c = 1; c <= n; c++) {
        const s = Math.min(w / c, h / Math.ceil(n / c) / 1.6);
        if (s > score * 1.02) [score, best] = [s, c];
      }
    }
    root.classList.toggle('is-grid', best > 0);
    root.style.setProperty('--cvf-cols', String(best || 1));
  },
  fit(root) {
    const grid = root.querySelector<HTMLElement>('.cvf-people');
    if (!grid) return;
    grid.classList.remove('is-compact', 'is-tiny');
    for (const r of Array.from(grid.querySelectorAll('.fit-hide'))) r.classList.remove('fit-hide');
    // one line: each face with its name, then faces alone, then people from the end ("+N")
    if (isLine(root)) {
      grid.classList.add('is-compact');
      if (grid.scrollWidth > grid.clientWidth + 1) grid.classList.add('is-tiny');
      return fitAcross(root, grid, '.cvf-person');
    }
    const over = () => root.scrollHeight > root.clientHeight + 1 || grid.scrollWidth > grid.clientWidth + 1;
    // first the bars go, then the names, then people from the end ("+N más", one always stays)
    if (over()) grid.classList.add('is-compact');
    if (over()) grid.classList.add('is-tiny');
    fitList(root, grid, '.cvf-person');
  },
  // everyone with their name, stars and the day's routines (the faces alone say little from across the room)
  big(env, f, root) {
    const p = env.item().props as Props;
    const list = membersOf(f, p.memberIds);
    if (!list.length) return null;
    const pts = p.showPoints !== false && f.showPoints && !f.private;
    return {
      title: ctx.t('touchFamily'),
      rows: list.map((m) => personRow(m, { text: m.name, sub: m.total ? `${m.done}/${m.total}` : undefined, meta: pts && m.points !== null ? `${m.points} ⭐` : undefined })),
      more: !!root.querySelector('.cvf-people.is-compact'),
    };
  },
});

// ------------------------------------------------------------------------------------------------ routines
/** One person, or everyone: a Rutinas card each when the card is wide enough for them all, else a row each. */
const routines = familyCard({
  cls: 'cvf-routines',
  topics: [],
  minute: true,
  taps: true,
  html(env, box, o) {
    const g = gate(env);
    if (g) return g.html;
    const f = env.family().state!;
    const p = env.item().props as Props;
    const one = typeof p.memberId === 'string' ? p.memberId : null;
    const all = f.hidden ? [] : f.members.filter((m) => m.total > 0 && (!one || m.id === one));
    if (!all.length) return emptyStateHtml(f, 'is-small');
    // the filter (#53, touch): whose cards, the done and the skipped ones
    const flt = o.touch ? applyFilter(f, all, `cv:${env.item().id}`) : { f, people: all, showDone: true };
    const people = flt.people;
    const showDone = p.showDone !== false && flt.showDone;
    const tick = env.now();
    const rem = box?.rem || 10;
    const cards = people.length === 1 || (!!box && box.w / rem >= people.length * 26 && box.h / rem >= 26);
    if (cards) {
      const html = routineCardsHtml(flt.f, people, tick, { touch: o.touch, pop: o.pop, showDone });
      // a touch screen: the times of day as buttons on top (#53)
      const tabs = o.touch ? routineTabsHtml(flt.f, people, tick, { showDone, scope: `cv:${env.item().id}` }) : '';
      return `${tabs}<div class="kr-cards cvf-cards${people.length === 1 ? ' is-one' : ''}" style="--kr-n:${people.length}">${html.join('')}</div>`;
    }
    const rows = people.map((m) => personRowHtml(flt.f, m, tick, { touch: o.touch, pop: o.pop }));
    return `<div class="kf-list cvf-rows">${rows.join('')}</div><div class="kf-more"></div>`;
  },
  fit(root, env) {
    root.dataset.tabScope = `cv:${env.item().id}`;
    root.classList.toggle('cvf-no-stars', onSameScreen(env, 'family.members', (it) => (it.props as Props).showPoints !== false));
    const cards = root.querySelector<HTMLElement>('.cvf-cards');
    if (cards) return fitRoutineCards(cards);
    const list = root.querySelector<HTMLElement>('.cvf-rows');
    // the "next routine" pills, then the bars, then people from the end (one always stays)
    fitList(root, list, '.kf-row', () => (list ? visible(list, '.kf-row .k-chore, .kf-row .kf-next').pop() ?? visible(list, '.kf-row .k-progress').pop() : null));
  },
});

// ------------------------------------------------------------------------------------------------ points
const points = familyCard({
  cls: 'cvf-points',
  topics: [],
  html(env) {
    const g = gate(env);
    if (g) return g.html;
    const f = env.family().state!;
    if (f.hidden || f.private) return privateNote();
    if (!f.showPoints) return note('⭐', ctx.t('cvPointsOff'));
    const p = env.item().props as Props;
    const list = membersOf(f, p.memberIds).filter((m) => m.kid && m.points !== null).sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
    if (!list.length) return emptyStateHtml(f, 'is-small');
    let rank = 0, last = -1;
    const rows = list.map((m, i) => {
      if (m.points !== last) rank = i;
      last = m.points ?? 0;
      return `<div class="cvf-rank${rank === 0 ? ' is-first' : ''}" style="${memberStyle(m.color)}"><span class="cvf-place">${rank + 1}</span>${avatar(m)}<span class="k-name">${esc(m.name)}</span>${goalHtml(f, m)}${starsHtml(f, m)}</div>`;
    });
    return `<div class="kf-list cvf-board" style="--cvf-n:${rows.length}">${rows.join('')}</div><div class="kf-more"></div>`;
  },
  fit(root) {
    fitRowsOf(root, root.querySelector<HTMLElement>('.cvf-board'), '.cvf-rank');
  },
  big(env, f) {
    if (f.private || !f.showPoints) return null;
    const list = membersOf(f, (env.item().props as Props).memberIds).filter((m) => m.kid && m.points !== null).sort((a, b) => (b.points ?? 0) - (a.points ?? 0));
    return list.length ? { title: ctx.t('touchStars'), rows: list.map((m) => personRow(m, { text: m.name, meta: `${m.points} ⭐` })) } : null;
  },
  // a box taller than any named size and wide enough: a tile per child side by side (the place, a big face, the stars)
  shape(root, b, env) {
    const f = env.family().state;
    const n = f && !f.hidden && !f.private && f.showPoints ? membersOf(f, (env.item().props as Props).memberIds).filter((m) => m.kid && m.points !== null).length : 0;
    const [w, h] = onScreen(root, b);
    root.classList.toggle('is-tiles', n > 0 && h >= 44 && w >= n * 22);
  },
});

// ------------------------------------------------------------------------------------------------ pocket money
/** How many of a kid's last entries the card lists (as many as fit). */
const MONEY_LAST = 3;

const cashFmt = new Map<string, Intl.NumberFormat>();
/** An amount in hundredths of `currency`, as the screen's language writes it; `sign`: with its + or -. */
function cash(amount: number, currency: string, sign = false): string {
  const k = `${ctx.lang}|${currency}|${sign}`;
  let f = cashFmt.get(k);
  if (!f) cashFmt.set(k, f = new Intl.NumberFormat(LOCALES[ctx.lang], { style: 'currency', currency, ...(sign ? { signDisplay: 'exceptZero' as const } : {}) }));
  return f.format(amount / 100);
}

/** A day near today: "Hoy", "Mañana", the weekday within the week ahead, else "12 oct". */
function nearDay(key: string, today: string, style: 'long' | 'short'): string {
  const d = diffDays(today, key);
  if (d === 0) return ctx.t('today');
  if (d === 1) return ctx.t('tomorrow');
  if (d > 1 && d < 7) return weekdayName(ctx.lang, key, style);
  return formatDatePattern(ctx.lang, key, '{d} {mmm}');
}

type MoneyEntry = FamilyMoneyView['last'][number];
/** What an entry was: its note, else its kind. */
const moneyWhat = (e: MoneyEntry) => e.note || (e.kind === 'stars' ? `${e.stars} ⭐` : ctx.t(e.kind === 'allowance' ? 'cvMoney' : e.kind === 'payout' ? 'cvMoneyPayout' : e.amount < 0 ? 'cvMoneyTake' : 'cvMoneyAdd'));
const moneyDay = (e: MoneyEntry, today: string) => nearDay(e.date ?? dateKeyInTz(new Date(e.at), ctx.tz), today, 'short');

/** The kids the card shows, each with their money (none while it is off or the screen is private). */
const kidsMoney = (f: FamilyDisplayState, ids: unknown): { m: FamilyMemberView; v: FamilyMoneyView }[] =>
  membersOf(f, ids).flatMap((m) => {
    const v = f.money?.kids[m.id];
    return v ? [{ m, v }] : [];
  });

/** What each kid has and their next allowance, and with `showLast` what came in and went out last. Nothing to tap. */
const money = familyCard({
  cls: 'cvf-money',
  topics: [],
  minute: true,
  html(env) {
    const g = gate(env);
    if (g) return g.html;
    const f = env.family().state!;
    if (f.hidden || f.private) return privateNote();
    if (!f.money) return note('💰', ctx.t('cvMoneyOff'));
    const cur = f.money.currency;
    const p = env.item().props as Props;
    const list = kidsMoney(f, p.memberIds);
    if (!list.length) return f.members.length ? note('💰', ctx.t('cvMoneyNoKids')) : emptyStateHtml(f, 'is-small');
    const today = env.now().dayKey;
    const rows = list.map(({ m, v }) => {
      const next = p.showNext !== false && v.next
        ? `<span class="cvf-next"><span class="cvf-day" data-l="${esc(nearDay(v.next.date, today, 'long'))}," data-s="${esc(nearDay(v.next.date, today, 'short'))},"></span><span>${esc(cash(v.next.amount, cur, true))}</span></span>` : '';
      const last = p.showLast ? v.last.slice(0, MONEY_LAST).map((e) =>
        `<div class="cvf-entry"><span class="cvf-entry-d">${esc(moneyDay(e, today))}</span><span class="cvf-entry-t">${esc(moneyWhat(e))}</span><span class="cvf-entry-n">${esc(cash(e.amount, cur, true))}</span></div>`).join('') : '';
      return `<div class="cvf-purse" style="${memberStyle(m.color)}">${avatar(m)}<span class="cvf-purse-t"><span class="k-name">${esc(m.name)}</span>${next}</span><b class="cvf-balance${v.balance < 0 ? ' is-neg' : ''}">${esc(cash(v.balance, cur))}</b>${last ? `<div class="cvf-entries">${last}</div>` : ''}</div>`;
    });
    return `<div class="kf-list cvf-purses${p.showLast ? ' has-last' : ''}" style="--cvf-n:${rows.length}">${rows.join('')}</div><div class="kf-more"></div>`;
  },
  // an amount is never cut: the weekday gets short, then the next allowance takes the width under the balance too, then
  // the balance goes under the name, then the faces go, then the next allowance;
  // rows that do not fit in height leave entries first, then the next allowance of everyone, then kids from the end
  fit(root) {
    if (fitNote(root)) return;
    const list = root.querySelector<HTMLElement>('.cvf-purses');
    if (!list) return;
    root.classList.remove('is-low', 'is-stack', 'is-noface', 'is-nonext', 'is-nodate');
    for (const r of Array.from(list.querySelectorAll('.fit-hide'))) r.classList.remove('fit-hide');
    const days = Array.from(list.querySelectorAll<HTMLElement>('.cvf-day'));
    const names = Array.from(list.querySelectorAll<HTMLElement>('.k-name'));
    const wide = (el: HTMLElement) => el.scrollWidth > el.clientWidth + 1;
    // a day may be cut by less than a pixel, which scrollWidth rounds away: its text is measured instead
    const text = document.createRange();
    const short = (el: HTMLElement) => {
      text.selectNodeContents(el);
      return text.getBoundingClientRect().width > el.getBoundingClientRect().width + 0.02;
    };
    const say = (k: 'l' | 's') => { for (const d of days) d.textContent = d.dataset[k]!; };
    /** The days in full, or short when one is cut; true when one still is. */
    const daysCut = () => {
      say('l');
      if (days.some(short)) say('s');
      return days.some(short);
    };
    say('l');
    if (isLine(root)) return fitAcross(root, list, '.cvf-purse');
    const nexts = Array.from(list.querySelectorAll<HTMLElement>('.cvf-next'));
    const letters = 4.5 * parseFloat(getComputedStyle(names[0]).fontSize);
    let cut = daysCut();
    if (cut || nexts.some(wide)) {
      root.classList.add('is-low');
      cut = daysCut();
    }
    if (cut || nexts.some(wide) || names.some((n) => n.clientWidth < Math.min(n.scrollWidth, letters))) {
      root.classList.replace('is-low', 'is-stack') || root.classList.add('is-stack');
      const past = (b: HTMLElement) => b.getBoundingClientRect().right > b.parentElement!.getBoundingClientRect().right - 4;
      cut = daysCut();
      if (cut || nexts.some(wide) || Array.from(list.querySelectorAll<HTMLElement>('.cvf-balance')).some(past)) {
        root.classList.add('is-noface');
        cut = daysCut();
      }
      if (cut || nexts.some(wide)) root.classList.add('is-nonext');
    }
    // an entry says what and how much before when
    if (Array.from(list.querySelectorAll<HTMLElement>('.cvf-entry-t')).some((x) => x.clientWidth < letters / 2)) root.classList.add('is-nodate');
    // what leaves first: an entry of the kid with the most of them, then the next allowances
    const less = () => {
      let row: HTMLElement | undefined;
      let most = 0;
      for (const p of visible(list, '.cvf-purse')) {
        const of = visible(p, '.cvf-entry');
        if (of.length >= Math.max(1, most)) [row, most] = [of[of.length - 1], of.length];
      }
      return row ?? visible(list, '.cvf-next').pop();
    };
    // a tile keeps its own size, so each one is looked at
    if (root.classList.contains('is-tiles')) {
      const tiles = Array.from(list.children) as HTMLElement[];
      while (tiles.some((t) => t.scrollHeight > t.clientHeight + 1)) {
        const el = less();
        if (!el) break;
        el.classList.add('fit-hide');
      }
      return;
    }
    fitList(root, list, '.cvf-purse', less);
    // everyone's next allowance or nobody's, and everyone's again when leaving a kid out made room for them
    if (nexts.some((n) => n.classList.contains('fit-hide'))) {
      for (const n of nexts) n.classList.remove('fit-hide');
      if (root.scrollHeight > root.clientHeight + 1) for (const n of nexts) n.classList.add('fit-hide');
    }
  },
  // wide boxes: a tile per kid in a tall one, else as many columns as the kids need to all show
  shape(root, b, env) {
    const f = env.family().state;
    const p = env.item().props as Props;
    const n = f && !f.private ? kidsMoney(f, p.memberIds).length : 0;
    const [w, h] = onScreen(root, b);
    const tiles = n > 0 && h >= 44 && w >= n * 22;
    root.classList.toggle('is-tiles', tiles);
    const row = root.dataset.mini === undefined ? [5.8, 32] : [4.8, 28];
    const most = tiles || isLine(root) ? 1 : Math.max(1, Math.min(n, Math.floor(w / row[1])));
    let cols = Math.min(most, Math.ceil(w / 80));
    while (cols < most && Math.ceil(n / cols) * (row[0] + (p.showLast ? MONEY_LAST * 2 : 0)) > h) cols++;
    root.classList.toggle('is-cols', cols > 1);
    root.style.setProperty('--cvf-cols', String(cols));
  },
  big(env, f) {
    if (f.private || !f.money) return null;
    const cur = f.money.currency;
    const p = env.item().props as Props;
    const today = env.now().dayKey;
    const rows = kidsMoney(f, p.memberIds).flatMap(({ m, v }): BigRow[] => [
      personRow(m, {
        text: m.name, meta: cash(v.balance, cur), tone: v.balance < 0 ? 'down' : undefined,
        sub: p.showNext !== false && v.next ? `${nearDay(v.next.date, today, 'long')}, ${cash(v.next.amount, cur, true)}` : undefined,
      }),
      ...(p.showLast ? v.last.map((e) => ({ depth: 1, text: moneyWhat(e), sub: moneyDay(e, today), meta: cash(e.amount, cur, true) })) : []),
    ]);
    return rows.length ? { title: ctx.t('cvMoney'), rows: rows.slice(0, BIG_MAX) } : null;
  },
});

// ------------------------------------------------------------------------------------------------ rewards
/**
 * The Rewards card's "All rewards" in its box: as large as it can be with every reward in (up to 1.8 times, a big
 * box Grant's 15×15 asked for, #53); when they do not fit at the normal size, a touch screen scrolls the list and
 * another drops the rewards at the end, with "+N more".
 */
function fitCatalog(root: HTMLElement, cat: HTMLElement, touch: boolean): void {
  cat.classList.remove('k-scroll', 'k-more-up', 'k-more-down');
  const rows = Array.from(cat.querySelectorAll<HTMLElement>('.kf-cat-row'));
  for (const r of rows) r.classList.remove('fit-hide');
  const more = root.querySelector<HTMLElement>('.kf-more');
  if (more) more.textContent = '';
  const over = () => cat.scrollHeight > cat.clientHeight + 1;
  const grow = () => {
    for (let z = 36; z > 20; z--) {
      cat.style.setProperty('--z', String(z / 20));
      if (!over()) return true;
    }
    return false;
  };
  cat.style.removeProperty('grid-template-columns');
  if (grow()) return;
  // bigger cards lose a column, which can double the height: then the columns of the normal size stay while it
  // grows, so a tall card does not keep the normal size with space left below (#53)
  cat.style.setProperty('--z', '1');
  const cols = new Set(rows.map((r) => r.offsetLeft)).size;
  if (cols > 1) {
    cat.style.setProperty('grid-template-columns', `repeat(${cols}, minmax(0, 1fr))`);
    if (grow()) return;
  }
  cat.style.setProperty('--z', '1');
  if (!over()) return;
  if (touch && rows[0] && cat.clientHeight >= rows[0].offsetHeight * 1.8) return touchScroll(cat);
  for (let i = rows.length - 1; i > 0 && over(); i--) {
    rows[i].classList.add('fit-hide');
    if (more) more.textContent = ctx.t('more', { n: rows.length - i });
  }
}

const rewards = familyCard({
  cls: 'cvf-rewards',
  topics: [],
  html(env) {
    const g = gate(env);
    if (g) return g.html;
    const f = env.family().state!;
    if (f.hidden || f.private) return privateNote();
    if (!f.showPoints) return note('⭐', ctx.t('cvPointsOff'));
    const props = env.item().props as Props;
    // every reward with a bar per kid (#53); a reward is a button when a kid may redeem it here
    if (props.show === 'all') {
      if (!f.rewards?.length) return note('🎁', ctx.t('cvNoRewards'));
      const redeem = !!f.redeem && env.family().touch;
      return `<div class="kf-cat${redeem ? ' is-redeem' : ''}">${rewardCatalogHtml(f, { redeem })}</div><div class="kf-more"></div>`;
    }
    const max = Math.min(6, Math.max(1, Number(props.max) || 3));
    const rows = rewardRowsHtml(f, max);
    if (!rows.length) return note('🎁', ctx.t('cvNoRewards'));
    return `<div class="kf-list" style="--cvf-n:${rows.length}">${rows.join('')}</div>`;
  },
  fit(root, env) {
    const cat = root.querySelector<HTMLElement>('.kf-cat');
    // the list of every reward scrolls on a touch screen, and is cut at what fits on one without touch
    if (cat) return fitCatalog(root, cat, calTouchOn() || env.family().touch);
    fitRowsOf(root, root.querySelector<HTMLElement>('.kf-list'), '.kf-reward');
  },
  onUp(e, root, env) {
    if (!isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
    const b = (e.target as Element | null)?.closest<HTMLElement>('[data-reward]');
    const f = env.family().state;
    if (!b || !root.contains(b) || !f?.redeem || !env.family().touch) return;
    // the first tap on a dimmed screen only wakes it
    if (calTouchWakes()) return;
    openRedeem(f, b.dataset.reward || '', (rewardId, memberId) => env.redeem(rewardId, memberId));
  },
  // every reward and its cost, or each kid's next one and what is left (redeeming stays on the card)
  big(env, f) {
    if (f.private || !f.showPoints) return null;
    const props = env.item().props as Props;
    if (props.show === 'all') {
      const list = [...(f.rewards ?? [])].sort((a, b) => a.cost - b.cost);
      return list.length ? { title: ctx.t('kidsRewards'), rows: list.map((r) => ({ em: r.emoji || '🎁', text: r.title, meta: `${r.cost} ⭐` })) } : null;
    }
    const nr = f.nextReward ?? {};
    const kids = f.members.filter((m) => nr[m.id]);
    const max = Math.min(6, Math.max(1, Number(props.max) || 3));
    if (!kids.length) return null;
    return {
      title: ctx.t('kidsRewards'),
      rows: kids.map((m) => {
        const r = nr[m.id];
        const note = r.missing > 1 ? ctx.t('kidsStarsLeft', { n: r.missing }) : r.missing === 1 ? ctx.t('kidsStarsLeft1') : ctx.t('kidsRewardReady');
        return personRow(m, { text: `${r.emoji} ${r.title}`.trim(), sub: m.name, meta: note });
      }),
      more: kids.length > max,
    };
  },
  // a box taller than any named size and wide enough: a tile per reward side by side (a big face, the reward over
  // two lines, a thick bar)
  shape(root, b, env) {
    const f = env.family().state;
    if ((env.item().props as Props).show === 'all') return void root.classList.remove('is-tiles');
    const n = f?.nextReward ? Math.min(Math.min(6, Math.max(1, Number((env.item().props as Props).max) || 3)), Object.keys(f.nextReward).length) : 0;
    const [w, h] = onScreen(root, b);
    root.classList.toggle('is-tiles', n > 0 && h >= 44 && w >= n * 24);
  },
});

// ------------------------------------------------------------------------------------------------ chores
/**
 * Today's routines of everyone (or the people picked) in one list: what is left first, a face on each. `only`: the
 * chores up for grabs alone (family.grabs, #53); a card of those on the same screen takes them out of this one.
 */
const choresCard = (only: boolean) => familyCard({
  cls: only ? 'cvf-chores cvf-grabs' : 'cvf-chores',
  topics: [],
  taps: true,
  html(env, _box, o) {
    const g = gate(env);
    if (g) return g.html;
    const f = env.family().state!;
    if (f.hidden) return emptyStateHtml(f, 'is-small');
    const p = env.item().props as Props;
    const people = membersOf(f, p.memberIds);
    const byId = new Map(people.map((m) => [m.id, m]));
    const mine = only ? [] : f.chores.filter((c) => byId.has(c.memberId) && (p.showDone !== false || !c.done));
    // up for grabs (#53): the open ones the people of the card may do, and the done ones of those people
    const grabs = !only && onSameScreen(env, 'family.grabs') ? []
      : (f.grabs ?? []).filter((g) => (g.done ? p.showDone !== false && byId.has(g.doneBy ?? '') : g.memberIds.some((id) => byId.has(id))));
    if (!mine.length && !grabs.length) return only ? note('🙋', ctx.t('cvNoGrabs')) : emptyStateHtml(f, 'is-small');
    // the card of the Rutinas layout: 🙋 and its name on top, the open ones, then the done ones and who did them
    if (only) return `<div class="kr-cards cvf-cards is-one">${grabsCardHtml({ ...f, grabs }, { touch: o.touch, pop: o.pop })}</div>`;
    const hhmm = hhmmOf(env.now());
    const sorted = [...mine.filter((c) => !c.done), ...mine.filter((c) => c.done)];
    // several people's chores: whose each one is, by name beside it (the face alone does not say it to everyone)
    const named = new Set(mine.map((c) => c.memberId)).size > 1;
    const rows = sorted.map((c) => {
      const m = byId.get(c.memberId)!;
      return `<div class="cvf-chore" style="${memberStyle(m.color)}">${avatar(m)}${choreHtml(c, f, { touch: o.touch, pop: o.pop, hhmm, by: named ? m.name : undefined })}</div>`;
    });
    const anyone = `<span class="k-av"><i>🙋</i></span>`;
    const open = grabs.filter((g) => !g.done).map((g) => `<div class="cvf-chore cvf-grab" style="${memberStyle('#ffc46b')}">${anyone}${grabHtml(g, f, { touch: o.touch, pop: o.pop })}</div>`);
    const done = grabs.filter((g) => g.done).map((g) => {
      const m = byId.get(g.doneBy!)!;
      return `<div class="cvf-chore" style="${memberStyle(m.color)}">${avatar(m)}${grabHtml(g, f, { touch: o.touch, pop: o.pop })}</div>`;
    });
    // what is left first: the routines and chores to do, then the ones anyone may do, then the done ones
    const left = rows.slice(0, mine.filter((c) => !c.done).length);
    return `<div class="kf-list">${[...left, ...open, ...rows.slice(left.length), ...done].join('')}</div><div class="kf-more"></div>`;
  },
  fit(root) {
    if (fitNote(root)) return;
    const cards = root.querySelector<HTMLElement>('.cvf-cards');
    if (cards) return fitRoutineCards(cards);
    const list = root.querySelector<HTMLElement>('.kf-list');
    // a touch screen (#53): the whole list, scrolled with a finger, in a box of its full look with room for two rows
    // or more (a smaller one drops rows as before)
    list?.classList.remove('k-scroll', 'k-more-up', 'k-more-down');
    const row = list?.querySelector<HTMLElement>('.cvf-chore');
    if (list && row && root.classList.contains('k-touch') && root.dataset.mini === undefined) {
      for (const r of Array.from(list.querySelectorAll('.fit-hide'))) r.classList.remove('fit-hide');
      const more = root.querySelector('.kf-more');
      if (more) more.textContent = '';
      if (list.clientHeight >= row.offsetHeight * 1.8) return touchScroll(list);
    }
    fitList(root, list, '.cvf-chore');
  },
  // the whole list, large: what is left first, whose each one is, the ones up for grabs (ticking stays on the card)
  big(env, f) {
    const p = env.item().props as Props;
    const people = membersOf(f, p.memberIds);
    const byId = new Map(people.map((m) => [m.id, m]));
    const mine = only ? [] : f.chores.filter((c) => byId.has(c.memberId) && (p.showDone !== false || !c.done));
    const grabs = !only && onSameScreen(env, 'family.grabs') ? []
      : (f.grabs ?? []).filter((g) => (g.done ? p.showDone !== false && byId.has(g.doneBy ?? '') : g.memberIds.some((id) => byId.has(id))));
    // the chore in front, whose it is under it, a bar of their colour
    const of = (m: FamilyMemberView, em: string, title: string, r: Partial<BigRow> = {}): BigRow => ({ em: em || '⭐', text: title, sub: `${m.avatar || ''} ${m.name}`.trim(), color: chipColors(m.color).base, ...r });
    const rows: BigRow[] = [
      ...mine.filter((c) => !c.done).map((c) => of(byId.get(c.memberId)!, c.emoji, c.title, { meta: c.due, tone: c.late ? 'late' : undefined })),
      ...grabs.filter((g) => !g.done).map((g) => ({ em: g.emoji || '⭐', text: g.title, sub: `🙋 ${ctx.t('kidsGrabs')}` })),
      ...mine.filter((c) => c.done).map((c) => of(byId.get(c.memberId)!, c.emoji, c.title, { done: true })),
      ...grabs.filter((g) => g.done).map((g) => of(byId.get(g.doneBy!)!, g.emoji, g.title, { done: true })),
    ];
    return rows.length ? { title: ctx.t(only ? 'kidsGrabs' : 'kidsChores'), rows: rows.slice(0, BIG_MAX) } : null;
  },
  // a box wider than the named sizes: the list in two or three columns (about 40rem each)
  shape(root, b) {
    const cols = root.dataset.room !== undefined ? Math.max(1, Math.min(3, Math.floor(onScreen(root, b)[0] / 40))) : 1;
    root.style.setProperty('--cvf-cols', String(cols));
    root.classList.toggle('is-cols', cols > 1);
  },
});

// ------------------------------------------------------------------------------------------------ meals
/** The week's meals the server sent, or null when the menus are off (the kids layouts' rule). */
function mealsOf(env: AdapterEnv): FamilyDisplayState['meals'] {
  const f = env.family().state;
  return f?.meals && env.cfg().family?.mealsEnabled !== false && f.meals.slots.length ? f.meals : null;
}

const mealsToday = familyCard({
  cls: 'cvf-meals',
  topics: [],
  minute: true,
  html(env) {
    if (!env.cfg().family?.enabled) return note('🍽️', ctx.t('cvFamilyOff'));
    if (!env.family().state) return '';
    const meals = mealsOf(env);
    if (!meals) return note('🍽️', ctx.t('kidsMealsOff'));
    const rows = mealRowsHtml(meals, env.now().dayKey);
    return rows.length ? `<div class="kf-list" style="--cvf-n:${rows.length}">${rows.join('')}</div>` : note('🍽️', ctx.t('kidsNoMealsDay'));
  },
  big(env) {
    const meals = mealsOf(env);
    const day = meals?.days.find((d) => d.date === env.now().dayKey);
    const rows = meals && day ? mealRowsOf(meals, day) : [];
    return rows.length ? { title: ctx.t('kidsMealsToday'), rows } : null;
  },
  fit(root) {
    fitRowsOf(root, root.querySelector<HTMLElement>('.kf-list'), '.kf-meal');
  },
  // a box taller than any named size and wide enough: a tile per meal side by side, the dish over a few lines
  shape(root, b, env) {
    const meals = mealsOf(env);
    const day = meals?.days.find((d) => d.date === env.now().dayKey);
    const n = meals && day ? meals.slots.filter((x) => day.meals[x]).length : 0;
    const [w, h] = onScreen(root, b);
    root.classList.toggle('is-tiles', n > 0 && h >= 30 && w >= n * 24);
    // a long low box past the named sizes: the meals side by side
    root.classList.toggle('is-row', n > 1 && root.dataset.room !== undefined && !isLine(root) && h < 30 && w >= n * 30);
  },
});

/**
 * The week (7 days) or the next 3 to 6 days of it (fewer when the card is small); a column per day in a wide card, a
 * row per day in a tall one.
 */
const mealsWeek = familyCard({
  cls: 'cvf-week',
  topics: [],
  minute: true,
  html(env, box) {
    if (!env.cfg().family?.enabled) return note('🍽️', ctx.t('cvFamilyOff'));
    if (!env.family().state) return '';
    const meals = mealsOf(env);
    if (!meals) return note('🍽️', ctx.t('kidsMealsOff'));
    const today = env.now().dayKey;
    let n = Math.min(7, Math.max(3, Number((env.item().props as Props).days) || 7));
    // a narrow box (three cells or so): a list of days, each with its meals on lines of their own. Late in the week
    // the days before today fill a tall box as they do the grid (on a Sunday the list would be today alone); they go
    // first when the box is short (fit), so today always shows
    if (box && box.w / box.rem < 46) {
      const from = Math.max(0, meals.days.findIndex((d) => d.date >= today));
      const list = meals.days.slice(Math.max(0, Math.min(from, meals.days.length - n)));
      weekShown.set(env, list.length);
      return mealsListHtml(meals, today, list);
    }
    const rows = !!box && box.h > box.w;
    // as many days as asked for, and as fit (a day column needs about 9rem, a day row about 4.4rem), from today on
    if (box) n = Math.max(1, Math.min(n, Math.floor(rows ? (box.h / box.rem - 3.6) / 4.4 : (box.w / box.rem - 8.4) / 9)));
    let days = meals.days;
    if (n < days.length) {
      const from = Math.max(0, days.findIndex((d) => d.date >= today));
      const start = Math.min(from, days.length - n);
      days = days.slice(start, start + n);
    }
    weekShown.set(env, days.length);
    return mealsGridHtml(meals, today, rows, days);
  },
  // the whole week of the card, a day under the other (#51); the days before today come last, greyed out
  big(env) {
    const meals = mealsOf(env);
    if (!meals) return null;
    const today = env.now().dayKey;
    const rows: BigRow[] = [];
    // today and the days ahead first, then the days gone by
    const days = [...meals.days.filter((d) => d.date >= today), ...meals.days.filter((d) => d.date < today)];
    for (const d of days) {
      const list = mealRowsOf(meals, d);
      if (!list.length) continue;
      const past = d.date < today;
      rows.push({ head: true, text: bigDay(d.date, today), meta: d.date === today ? ctx.t('today') : undefined }, ...(past ? list.map((r) => ({ ...r, past: true })) : list));
    }
    return rows.length ? { title: ctx.t('kidsMealsWeek'), rows, more: (weekShown.get(env) ?? 0) < meals.days.length } : null;
  },
  fit(root) {
    const list = root.querySelector<HTMLElement>('.cvf-mlist');
    // the days before today leave first, from the earliest
    fitList(root, list, '.cvf-mday', () => (list ? visible(list, '.cvf-mday.is-past')[0] : null));
  },
});

/** How many days the week's meals card shows now (#51: fewer than the week, it opens large). */
const weekShown = new WeakMap<AdapterEnv, number>();

/** A day's meals as rows of a large view: the meal's emoji, the dish, which meal it is. */
function mealRowsOf(meals: NonNullable<FamilyDisplayState['meals']>, day: NonNullable<FamilyDisplayState['meals']>['days'][number]): BigRow[] {
  return meals.slots.filter((s) => day.meals[s]).map((s) => ({ em: MEAL_EMOJI[s], text: day.meals[s]!, sub: ctx.t(`meal_${s}`) }));
}

/** The week's meals as a list of days from today (a narrow card): the day, then a line per meal. Text through esc(). */
function mealsListHtml(meals: NonNullable<FamilyDisplayState['meals']>, today: string, days: NonNullable<FamilyDisplayState['meals']>['days']): string {
  const { t, lang } = ctx;
  const html = days.map((day) => {
    const lines = meals.slots.filter((s) => day.meals[s]).map((s) => `<div class="cvf-mline"${mealAttr(meals, day.date, s)}><span class="cvf-mline-em">${MEAL_EMOJI[s]}</span><span class="cvf-mline-t">${esc(day.meals[s]!)}</span></div>`);
    const head = `<div class="cvf-mday-h"><span class="km-wd">${esc(day.date === today ? t('today') : weekdayName(lang, day.date, 'long').replace(/-feira$/i, ''))}</span><span class="km-dn">${Number(day.date.slice(8, 10))}</span></div>`;
    return `<div class="cvf-mday${day.date === today ? ' is-today' : day.date < today ? ' is-past' : ''}">${head}${lines.join('') || `<div class="cvf-mline is-empty"${mealAttr(meals, day.date, meals.slots[meals.slots.length - 1])}>${esc(t('kidsNoMeal'))}</div>`}</div>`;
  });
  return `<div class="kf-list cvf-mlist">${html.join('')}</div><div class="kf-more"></div>`;
}

// ------------------------------------------------------------------------------------------------ birthdays
/** Upcoming birthdays from the screen's events (today first), with "Hoy", "Mañana", "En 5 días" or the date. */
function birthdays(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let sig = '';
  const maxOf = () => Math.min(8, Math.max(1, Number((env.item().props as Props).max) || 5));
  /** The coming birthdays, today first, each person and day once. */
  const coming = (today: string) => {
    const seen = new Set<string>();
    return env.events()
      .filter((e) => isBirthday(e) && !e.ev.busy && e.lastKey >= today)
      .sort((a, b) => a.startKey.localeCompare(b.startKey) || a.title.localeCompare(b.title))
      .filter((e) => {
        const k = `${e.title}|${e.startKey}`;
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
  };
  const when = (key: string, today: string) => {
    const { t, lang } = ctx;
    const d = Math.max(0, diffDays(today, key));
    if (d === 0) return t('today');
    if (d === 1) return t('tomorrow');
    if (d < 7) return t('inDays', { n: d });
    const u = keyToUTC(key);
    return `${u.getUTCDate()} ${monthName(lang, u.getUTCMonth() + 1, 'short')}`;
  };
  const render = () => {
    const today = env.now().dayKey;
    const list = coming(today).slice(0, maxOf());
    const { t, lang } = ctx;
    const rows = list.map((e) => ({ id: e.id, today: e.startKey <= today, title: e.title, emoji: e.emoji || '🎂', when: when(e.startKey, today) }));
    // touch (#51): a birthday opens its event
    const touch = tapZone(root, calTouchOn(), { today, events: list });
    const s = JSON.stringify([rows, lang, touch]);
    if (s === sig) return;
    sig = s;
    root.textContent = '';
    if (!rows.length) {
      const empty = document.createElement('div');
      empty.className = 'k-empty is-small';
      const em = document.createElement('span');
      em.className = 'k-empty-em';
      em.textContent = '🎂';
      const b = document.createElement('b');
      b.textContent = t('cvNoBirthdays');
      empty.append(em, b);
      root.appendChild(empty);
      return;
    }
    const ul = document.createElement('div');
    ul.className = 'kf-list';
    for (const r of rows) {
      const row = document.createElement('div');
      row.className = `cvf-bd${r.today ? ' is-today' : ''}`;
      if (touch) row.dataset.eid = r.id;
      const em = document.createElement('span');
      em.className = 'cvf-bd-em';
      em.textContent = r.emoji;
      const name = document.createElement('span');
      name.className = 'cvf-bd-name';
      name.textContent = r.title;
      const w = document.createElement('span');
      w.className = 'cvf-bd-when';
      w.textContent = r.when;
      row.append(em, name, w);
      ul.appendChild(row);
    }
    const more = document.createElement('div');
    more.className = 'kf-more';
    root.append(ul, more);
    fit();
  };
  // a long low box past the named sizes: the birthdays in two or three columns, read down each one
  const columns = (b: AdapterBox) => {
    const n = root.querySelectorAll('.cvf-bd').length;
    const [w, h] = onScreen(root, b);
    const cols = root.dataset.room !== undefined && !isLine(root) && h < 40 ? Math.max(1, Math.min(3, n, Math.floor(w / 40))) : 1;
    root.classList.toggle('is-cols', cols > 1);
    root.style.setProperty('--cvf-cols', String(cols));
    root.style.setProperty('--cvf-rows', String(Math.ceil(n / cols)));
  };
  let last: AdapterBox | null = null;
  const fit = () => {
    if (last) columns(last);
    fitRowsOf(root, root.querySelector<HTMLElement>('.kf-list'), '.cvf-bd');
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-fam', 'cvf-birthdays');
      render();
    },
    update() {
      sig = '';
      render();
    },
    layout(b) {
      last = b;
      fit();
    },
    tick(t) {
      if (t.dayChanged) render();
    },
    data(topic) {
      if (topic === 'events' || topic === 'config') render();
    },
    // the coming birthdays (more than the card's), their day and when; each opens its event (#51)
    big(): BigView | null {
      const today = env.now().dayKey;
      const list = coming(today);
      if (!list.length) return null;
      return {
        title: ctx.t('birthdays'),
        rows: list.slice(0, BIG_MAX).map((e) => ({ em: e.emoji || '🎂', text: e.title, sub: bigDay(e.startKey, today), meta: when(e.startKey, today), open: () => showEvent(e, today) })),
        more: list.length > maxOf(),
      };
    },
    destroy() {
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ highlights
/** The pills next to the clock of the other layouts: next event, happening now, check-in/out, birthdays. */
function highlights(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let box: HTMLElement;
  let hl: Highlights | null = null;
  let max = 0;
  const render = () => hl?.render(env.events(), env.now());
  const build = (n: number) => {
    if (n === max && hl) return;
    max = n;
    box.textContent = '';
    box.className = '';
    hl = new Highlights(box, { cfg: env.cfg, max: n });
    render();
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-hl');
      box = document.createElement('div');
      root.appendChild(box);
      build(4);
    },
    update: () => render(),
    layout(b) {
      // pills of about 30rem side by side in a wide card, two in a small one
      const wide = b.w / b.rem;
      // one row high: one line of pills, as many as about 24rem each gives
      if (isLine(root)) {
        root.classList.add('is-row');
        return build(Math.min(4, Math.max(1, Math.floor(onScreen(root, b)[0] / 24))));
      }
      root.classList.toggle('is-row', wide >= 60);
      // a box taller than the named sizes: a pill a line, as many as its height holds (up to six)
      const tall = root.dataset.room !== undefined ? Math.min(6, Math.floor(root.getBoundingClientRect().height / b.rem / 7)) : 0;
      build(wide >= 60 ? Math.min(4, Math.max(2, Math.floor(wide / 30))) : Math.max(tall, b.h / b.rem >= 16 ? 3 : 2));
    },
    tick(t) {
      if (t.minuteChanged) render();
    },
    data(topic) {
      if (topic === 'events' || topic === 'config') render();
    },
    empty: () => !hl || hl.count === 0,
    destroy() {
      root.textContent = '';
    },
  };
}

// ------------------------------------------------------------------------------------------------ announcement
/** The newest announcement on screen (instant ones, from the admin or a webhook); the card is hidden when none. */
function announcement(): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let sig = '';
  let none = true;
  const EMOJI: Record<string, string> = { info: '🔔', success: '✅', warning: '⚠️', urgent: '🚨' };
  const render = () => {
    const a = env.announcement();
    none = !a;
    const s = a ? JSON.stringify([a.id, a.title, a.body, a.emoji, a.style]) : '';
    if (s === sig) return;
    sig = s;
    root.textContent = '';
    root.className = root.className.replace(/\bcvf-an-\w+/g, '').trim();
    if (!a) return;
    root.classList.add(`cvf-an-${a.style}`);
    const em = document.createElement('span');
    em.className = 'cvf-an-em';
    em.textContent = a.emoji || EMOJI[a.style] || EMOJI.info;
    const txt = document.createElement('div');
    txt.className = 'cvf-an-txt';
    let title = (a.title || '').trim();
    if (a.emoji && title.endsWith(a.emoji)) title = title.slice(0, -a.emoji.length).trim();
    else if (a.emoji && title.startsWith(a.emoji)) title = title.slice(a.emoji.length).trim();
    if (title) {
      const b = document.createElement('b');
      b.textContent = title;
      txt.appendChild(b);
    }
    if (a.body) {
      const p = document.createElement('span');
      p.textContent = a.body;
      txt.appendChild(p);
    }
    root.append(em, txt);
  };
  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-fam', 'cvf-an');
      render();
    },
    update() {
      sig = '';
      render();
    },
    data(topic) {
      if (topic === 'announcements' || topic === 'config') render();
    },
    empty: () => none,
    // the whole announcement, large (#51)
    big(): BigView | null {
      const a = env.announcement();
      if (!a) return null;
      let title = (a.title || '').trim();
      if (a.emoji && title.endsWith(a.emoji)) title = title.slice(0, -a.emoji.length).trim();
      else if (a.emoji && title.startsWith(a.emoji)) title = title.slice(a.emoji.length).trim();
      return { em: a.emoji || EMOJI[a.style] || EMOJI.info, title, text: a.body || undefined };
    },
    destroy() {
      root.textContent = '';
    },
  };
}

export const FAMILY_ADAPTERS: Record<string, () => CanvasAdapter> = {
  'family.members': members,
  'family.routines': routines,
  'family.points': points,
  'family.money': money,
  'family.rewards': rewards,
  'family.chores': choresCard(false),
  'family.grabs': choresCard(true),
  'meals.today': mealsToday,
  'meals.week': mealsWeek,
  birthdays,
  highlights,
  announcement,
};
