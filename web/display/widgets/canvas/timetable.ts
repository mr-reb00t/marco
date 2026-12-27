// Horario del cole (family.timetable): a child's lessons today (the next school day once they are over), or the week
// as a timetable, and what to bring: today's until the first lesson, tomorrow's from the hour the household set. From
// the server's timetable (GET /api/display/house, core/timetableCore.js) and the screen's clock.
import { colon } from '../../../shared/colon';
import { bringOn, lessonsOn } from '../../../../server/core/timetableCore.js';
import { addDays, diffDays, startOfWeek, weekdayName } from '../../../shared/i18n';
import type { FamilyMemberView, HouseResponse, SchoolLesson, SchoolSubject } from '../../../shared/types';
import { chipColors } from '../../color';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { avatar, hhmmOf, memberStyle } from '../kids';
import { bigDay } from './big';
import { fitType, hint, houseCard, shownRows } from './houseKit';
import { clockText, typeStyle } from './shifts';
import type { AdapterEnv } from './types';

type Props = { memberId?: string | null; view?: 'today' | 'week'; bring?: boolean };
type Table = NonNullable<HouseResponse['timetable']>;
interface Kid { m: FamilyMemberView; k: Table['kids'][number] }

/** How far ahead the next school day is looked for (a summer is longer: the card then says there is no school). */
const AHEAD = 20;
const minutes = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));

function kidsOf(env: AdapterEnv, tt: Table): Kid[] {
  const members = env.family().state?.members ?? [];
  const id = (env.item().props as Props).memberId;
  return tt.kids.filter((k) => !id || k.id === id).map((k) => ({ k, m: members.find((m) => m.id === k.id)! })).filter((x) => x.m);
}
const subjectOf = (tt: Table, l: SchoolLesson): SchoolSubject | undefined => tt.subjects.find((s) => s.id === l.s);
const who = (m: FamilyMemberView) => `<span class="tt-who" style="${memberStyle(m.color)}">${avatar(m)}<b class="tt-nm">${esc(m.name)}</b></span>`;

/** The day whose lessons a child's card shows: today until its last lesson ends, then the next school day; null: none soon. */
function dayFor(tt: Table, k: Kid['k'], today: string, hhmm: string): string | null {
  for (let i = 0; i < AHEAD; i++) {
    const d = addDays(today, i);
    const list = lessonsOn(k, d, tt.off);
    if (list.length && (i > 0 || list.some((l) => l.to > hhmm))) return d;
  }
  return null;
}
const dayName = (d: string, today: string) => {
  const n = diffDays(today, d);
  return n === 0 ? ctx.t('today') : n === 1 ? ctx.t('tomorrow') : n < 7 ? weekdayName(ctx.lang, d, 'long') : `${weekdayName(ctx.lang, d, 'short')} ${Number(d.slice(8))}`;
};

/** What to bring, when it is time to say so: '' the rest of the day. */
function bringHtml(tt: Table, k: Kid['k'], today: string, hhmm: string): string {
  const now = lessonsOn(k, today, tt.off);
  const morning = now.length > 0 && hhmm < now[0].from;
  const evening = hhmm >= tt.bringAt;
  if (!morning && !evening) return '';
  const list = bringOn(k, morning ? today : addDays(today, 1), tt.subjects, tt.off);
  if (!list.length) return '';
  return `<div class="tt-bring"><i class="tt-bag">🎒</i><span><b>${esc(ctx.t(morning ? 'hsBringToday' : 'hsBringTomorrow'))}:</b> ${esc(list.map((x) => x.text).join(', '))}</span></div>`;
}

function dayHtml(env: AdapterEnv, tt: Table, { m, k }: Kid, bring: boolean, name: boolean): string {
  const tick = env.now();
  const today = tick.dayKey;
  const hhmm = hhmmOf(tick);
  const d = dayFor(tt, k, today, hhmm);
  const off = tt.off[today] !== undefined && lessonsOn(k, today).length ? `${ctx.t('hsNoSchool')}${tt.off[today] ? `${colon(ctx.lang)}${tt.off[today]}` : ''}` : '';
  const head = `<div class="tt-head">${name ? who(m) : ''}<span class="tt-dn${d === today ? ' is-today' : ''}">${esc(d ? dayName(d, today) : '')}</span></div>`;
  const rows = (d ? lessonsOn(k, d, tt.off) : []).map((l) => {
    const s = subjectOf(tt, l);
    if (!s) return '';
    const is = d === today ? (l.to <= hhmm ? ' is-past' : l.from <= hhmm ? ' is-now' : '') : '';
    return `<div class="tt-row${is}" style="${typeStyle(s.color)}"><span class="tt-h">${esc(clockText(env, l.from))}</span><i class="tt-bar"></i><span class="tt-e">${esc(s.emoji)}</span><span class="tt-s" data-whole>${esc(s.name)}</span></div>`;
  }).join('');
  return `<div class="tt-kid">${head}${off ? `<div class="tt-off">${esc(ctx.t('today'))}${colon(ctx.lang)}${esc(off)}</div>` : ''}<div class="tt-list">${rows || (off ? '' : `<div class="tt-off">${esc(ctx.t('hsNoSchool'))}</div>`)}</div><div class="tt-more"></div>${bring ? bringHtml(tt, k, today, hhmm) : ''}</div>`;
}

function weekHtml(env: AdapterEnv, tt: Table, { m, k }: Kid, bring: boolean, name: boolean): string {
  const tick = env.now();
  const today = tick.dayKey;
  const hhmm = hhmmOf(tick);
  const monday = startOfWeek(today, 1);
  const weekend = [5, 6].some((i) => lessonsOn(k, addDays(monday, i)).length);
  // from Saturday on (or Friday once the last lesson is over) the week that counts is the next one
  const last = addDays(monday, weekend ? 6 : 4);
  const over = today > last || (today === last && !lessonsOn(k, today, tt.off).some((l) => l.to > hhmm));
  const first = over ? addDays(monday, 7) : monday;
  const days = Array.from({ length: weekend ? 7 : 5 }, (_, i) => addDays(first, i));
  const lists = days.map((d) => lessonsOn(k, d));
  const marks = [...new Set(lists.flat().flatMap((l) => [l.from, l.to]))].sort();
  if (marks.length < 2) return `<div class="tt-kid">${name ? `<div class="tt-head">${who(m)}</div>` : ''}<div class="tt-off">${esc(ctx.t('hsNoSchool'))}</div></div>`;
  const all = lists.flat();
  // a row between each two times: as high as it is long, a break with nothing in it only a sliver
  const rows = marks.slice(1).map((to, i) => {
    const from = marks[i];
    const used = all.some((l) => l.from < to && l.to > from);
    return used ? `minmax(${(Math.min(60, minutes(to) - minutes(from)) / 60).toFixed(2)}em, ${Math.min(90, minutes(to) - minutes(from))}fr)` : 'minmax(0.35em, 8fr)';
  });
  const at = (t: string) => marks.indexOf(t) + 2;
  const starts = [...new Set(all.map((l) => l.from))].sort();
  const cells = days.map((d, i) => {
    const off = tt.off[d];
    const now = d === today;
    if (off !== undefined) return `<div class="tt-free" style="grid-column:${i + 2};grid-row:2/-1"><span>${esc(off || ctx.t('hsNoSchool'))}</span></div>`;
    return `${now ? `<div class="tt-col" style="grid-column:${i + 2};grid-row:1/-1"></div>` : ''}${lists[i].map((l) => {
      const s = subjectOf(tt, l);
      return s ? `<div class="tt-cell${now && l.from <= hhmm && l.to > hhmm ? ' is-now' : ''}" style="grid-column:${i + 2};grid-row:${at(l.from)}/${at(l.to)};${typeStyle(s.color)}"><i>${esc(s.emoji)}</i><span>${esc(s.name)}</span></div>` : '';
    }).join('')}`;
  }).join('');
  return `<div class="tt-kid is-week">${name ? `<div class="tt-head">${who(m)}</div>` : ''}<div class="tt-grid" style="--n:${days.length};grid-template-rows:auto ${rows.join(' ')}">`
    + `${days.map((d, i) => `<b class="tt-wd${d === today ? ' is-today' : ''}" style="grid-column:${i + 2};grid-row:1">${esc(weekdayName(ctx.lang, d, 'short'))} <em>${Number(d.slice(8))}</em></b>`).join('')}`
    + `${starts.map((t) => `<span class="tt-h" style="grid-column:1;grid-row:${at(t)}">${esc(clockText(env, t))}</span>`).join('')}${cells}</div>${bring ? bringHtml(tt, k, today, hhmm) : ''}</div>`;
}

export const timetableCard = houseCard(() => ({
  cls: 'cv-fam cv-timetable',
  topics: ['house', 'family'],
  minute: true,
  html(env, box) {
    if (!env.cfg().family?.enabled) return hint('👨‍👩‍👧‍👦', ctx.t('cvFamilyOff'));
    const tt = env.house.data()?.timetable;
    if (!tt || !env.family().state) return '';
    const p = env.item().props as Props;
    const kids = kidsOf(env, tt);
    if (!kids.length) return hint('🎒', ctx.t('hsSchoolSetup'));
    const bring = p.bring !== false;
    const w = box.w / box.rem;
    const h = box.h / box.rem;
    const week = p.view === 'week';
    // as many children as have room to be read, side by side or one under the other
    const side = w > h * (week ? 2.2 : 0.9);
    const room = side ? Math.floor(w / (week ? 44 : 19)) : Math.floor(h / (week ? 26 : 15));
    const list = kids.slice(0, Math.max(1, room));
    const name = kids.length > 1 || !p.memberId || h > 26;
    return `<div class="hs tt${week ? ' is-week' : ' is-today'}${side ? ' is-side' : ''}">${list.map((x) => (week ? weekHtml : dayHtml)(env, tt, x, bring, name)).join('')}</div>`;
  },
  fit(root, env, box) {
    const el = root.querySelector<HTMLElement>('.tt')!;
    const kids = Array.from(el.querySelectorAll<HTMLElement>('.tt-kid'));
    if (el.classList.contains('is-week')) {
      // each subject with its picture and its name, as large as its column lets it be read; the name alone in a narrower
      // one, and the picture alone where a name would be three letters
      const grid = el.querySelector<HTMLElement>('.tt-grid');
      const col = grid ? (grid.clientWidth * 0.9) / Number(grid.style.getPropertyValue('--n')) / box.rem : 20;
      const look = col / 7.2 >= 1.25 ? 'both' : col / 4.8 >= 1.15 ? 'name' : 'pic';
      el.classList.toggle('is-tiny', look === 'pic');
      el.classList.toggle('is-plain', look === 'name');
      fitType(el, env, box.rem, { lo: 0.95, hi: Math.min(2, look === 'both' ? col / 7.2 : look === 'name' ? col / 4.8 : 2), want: 1.2, drop: () => (grid ? el.querySelector<HTMLElement>('.is-week > .tt-head:not(.fit-hide)') : null) });
      return;
    }
    const count = () => {
      for (const k of kids) {
        const n = k.querySelectorAll('.tt-row.fit-hide:not(.is-past)').length;
        k.querySelector('.tt-more')!.textContent = n ? ctx.t('more', { n }) : '';
      }
    };
    // out first: the lessons that are over, then the last ones of the child with most
    fitType(el, env, box.rem, {
      lo: 1.1, hi: 3.2, want: 1.7, soft: 1.8, dropped: count,
      drop: () => {
        const past = el.querySelector<HTMLElement>('.tt-row.is-past:not(.fit-hide)');
        if (past) return past;
        const most = kids.map((k) => shownRows(k, '.tt-row')).sort((a, b) => b.length - a.length)[0];
        return most && most.length > 1 ? most[most.length - 1] : null;
      },
    });
  },
  big(env) {
    const tt = env.house.data()?.timetable;
    if (!tt) return null;
    const tick = env.now();
    const today = tick.dayKey;
    const kids = kidsOf(env, tt);
    const days = Array.from({ length: 8 }, (_, i) => addDays(today, i));
    const rows = kids.flatMap(({ m, k }) => days.flatMap((d) => {
      const list = lessonsOn(k, d, tt.off);
      if (!list.length) return [];
      const bring = bringOn(k, d, tt.subjects, tt.off);
      return [
        { head: true, text: `${m.name}, ${bigDay(d, today)}`, meta: diffDays(today, d) < 2 ? dayName(d, today) : undefined },
        ...list.map((l) => {
          const s = subjectOf(tt, l);
          return { em: s?.emoji || undefined, text: s?.name ?? '', meta: `${clockText(env, l.from)} - ${clockText(env, l.to)}`, color: chipColors(s?.color ?? '#8e8e93').base };
        }),
        ...(bring.length ? [{ em: '🎒', text: bring.map((x) => x.text).join(', ') }] : []),
      ];
    }));
    return rows.length ? { em: '🎒', title: kids.map((x) => x.m.name).join(', '), rows, more: true } : null;
  },
}));
