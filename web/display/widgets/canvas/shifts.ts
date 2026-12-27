// Turnos (family.shifts): who works when. The week as a table (people × days, or days × people in a tall box), the next
// days with their hours, or who is home tonight. The shifts of five weeks come from the server (GET /api/display/house,
// core/shiftsCore.js); which day is today, and who is home, is worked out here with the screen's clock.
import { homeTonight } from '../../../../server/core/shiftsCore.js';
import { addDays, diffDays, formatHM, startOfWeek, weekdayName } from '../../../shared/i18n';
import type { FamilyMemberView, HouseResponse, ShiftType } from '../../../shared/types';
import { chipColors } from '../../color';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { avatar, memberStyle } from '../kids';
import { bigDay } from './big';
import { fitType, hint, houseCard, shownRows } from './houseKit';
import type { AdapterEnv } from './types';

type Props = { memberIds?: string[] | null; view?: 'week' | 'next' | 'home'; hours?: boolean };
type Shifts = NonNullable<HouseResponse['shifts']>;
interface Person { m: FamilyMemberView; on: (date: string) => ShiftType | undefined }

/** 'HH:MM' as the screen writes the time. */
export const clockText = (env: AdapterEnv, hhmm: string) => {
  const dt = env.cfg().datetime;
  return formatHM(Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)), dt.format24, dt.showAmPm);
};
export const typeStyle = (color: string) => {
  const c = chipColors(color);
  return `--c:${esc(color)};--on:${c.onSolid}`;
};
const hoursOf = (env: AdapterEnv, t: ShiftType) => (t.from ? `${clockText(env, t.from)} - ${clockText(env, t.to)}` : '');
const who = (m: FamilyMemberView, name = true) => `<span class="sh-who" style="${memberStyle(m.color)}">${avatar(m)}${name ? `<span class="sh-nm">${esc(m.name)}</span>` : ''}</span>`;
const dayText = (key: string, today: string, style: 'long' | 'short') => {
  const n = diffDays(today, key);
  return n === 0 ? ctx.t('today') : n === 1 ? ctx.t('tomorrow') : `${weekdayName(ctx.lang, key, style)} ${Number(key.slice(8))}`;
};

function peopleOf(env: AdapterEnv, s: Shifts): Person[] {
  const members = env.family().state?.members ?? [];
  const ids = (env.item().props as Props).memberIds;
  const types = new Map(s.types.map((t) => [t.id, t]));
  const pick = Array.isArray(ids) ? ids.map((id) => s.people.find((p) => p.id === id)) : s.people;
  const out: Person[] = [];
  for (const p of pick) {
    const m = p && members.find((x) => x.id === p.id);
    if (p && m) out.push({ m, on: (date) => types.get(p.days[diffDays(s.from, date)] ?? '') });
  }
  return out;
}

/** The types these people have on those days, in the household's order: the legend. */
function legend(env: AdapterEnv, s: Shifts, people: Person[], days: string[], hours: boolean): string {
  const used = new Set(people.flatMap((p) => days.map((d) => p.on(d)?.id)));
  return `<div class="sh-legend">${s.types.filter((t) => used.has(t.id)).map((t) => `<span class="sh-lg"><i class="sh-c" style="${typeStyle(t.color)}">${esc(t.code)}</i><span>${esc(t.name)}${hours && t.from ? ` <em>${esc(hoursOf(env, t))}</em>` : ''}</span></span>`).join('')}</div>`;
}

export const shiftsCard = houseCard(() => ({
  cls: 'cv-fam cv-shifts',
  topics: ['house', 'family'],
  minute: true,
  html(env, box) {
    if (!env.cfg().family?.enabled) return hint('👨‍👩‍👧‍👦', ctx.t('cvFamilyOff'));
    const s = env.house.data()?.shifts;
    if (!s || !env.family().state) return '';
    const people = peopleOf(env, s);
    if (!people.length || !s.types.length) return hint('🗓️', ctx.t('hsShiftsSetup'));
    const p = env.item().props as Props;
    const { dayKey: today, parts } = env.now();
    const hours = p.hours !== false;

    if (p.view === 'home') {
      // (until five in the morning the night is still last evening's)
      const evening = parts.hour < 5 ? addDays(today, -1) : today;
      const wide = box.w > box.h * 1.25 && people.length > 1;
      return `<div class="hs sh is-home${wide ? ' is-cols' : ''}"><div class="sh-t">${esc(ctx.t('hsTonightHome'))}</div><div class="sh-people">${people.map((x) => {
        const r = homeTonight((d) => x.on(d)?.id, (id) => s.types.find((t) => t.id === id), evening);
        const text = r.state === 'home' ? ctx.t('hsHome') : r.state === 'late' ? ctx.t('hsHomeAt', { time: clockText(env, r.at) }) : ctx.t('hsWorkUntil', { time: clockText(env, r.type.to) });
        return `<div class="sh-p is-${r.state}">${who(x.m, false)}<span class="sh-pt"><b class="sh-nm">${esc(x.m.name)}</b><span class="sh-st">${r.state === 'home' ? '' : `<i class="sh-c" style="${typeStyle(r.type.color)}">${esc(r.type.code)}</i>`}<span>${esc(text)}</span></span></span></div>`;
      }).join('')}</div></div>`;
    }

    if (p.view === 'next') {
      const wide = box.w > box.h * 2.3;
      const days = Array.from({ length: 10 }, (_, i) => addDays(today, i)).filter((d) => diffDays(s.from, d) < (s.people[0]?.days.length ?? 0));
      return `<div class="hs sh is-next${wide ? ' is-cols' : ''}">${days.map((d) => {
        const on = people.map((x) => ({ x, t: x.on(d) })).filter((r): r is { x: Person; t: ShiftType } => !!r.t);
        return `<div class="sh-day${d === today ? ' is-today' : ''}"><b class="sh-dn">${esc(dayText(d, today, 'short'))}</b><span class="sh-on">${on.length ? on.map(({ x, t }) => `<span class="sh-sh">${who(x.m, false)}<i class="sh-c is-name" style="${typeStyle(t.color)}">${esc(t.name)}</i>${hours && t.from ? `<span class="sh-hr">${esc(hoursOf(env, t))}</span>` : ''}</span>`).join('') : `<span class="sh-none">${esc(ctx.t('hsNobodyWorks'))}</span>`}</span></div>`;
      }).join('')}</div>`;
    }

    const first = startOfWeek(today, env.cfg().calendar.weekStart === 0 ? 0 : 1);
    const days = Array.from({ length: 7 }, (_, i) => addDays(first, i));
    const cell = (x: Person, d: string, name: boolean) => {
      const t = x.on(d);
      return `<span class="sh-cell${d === today ? ' is-today' : ''}${d < today ? ' is-past' : ''}">${t ? `<i class="sh-c" style="${typeStyle(t.color)}">${esc(name ? t.name : t.code)}</i>` : '<i class="sh-off"></i>'}</span>`;
    };
    const head = (d: string) => `<span class="sh-h${d === today ? ' is-today' : ''}${d < today ? ' is-past' : ''}"><b>${esc(weekdayName(ctx.lang, d, 'short'))}</b><em>${Number(d.slice(8))}</em></span>`;
    if (box.h > box.w * 1.1) {
      // a tall box: a row a day, a column a person, the shifts by their names
      return `<div class="hs sh is-week is-tall" style="--n:${people.length};--rows:8"><div class="sh-grid"><span></span>${people.map((x) => who(x.m)).join('')}${days.map((d) => head(d) + people.map((x) => cell(x, d, true)).join('')).join('')}</div>${hours ? legend(env, s, people, days, true) : ''}</div>`;
    }
    return `<div class="hs sh is-week" style="--rows:${people.length + 1}"><div class="sh-grid"><span></span>${days.map(head).join('')}${people.map((x) => who(x.m) + days.map((d) => cell(x, d, false)).join('')).join('')}</div>${legend(env, s, people, days, hours)}</div>`;
  },
  fit(root, env, box) {
    const el = root.querySelector<HTMLElement>('.sh')!;
    el.classList.remove('no-names');
    if (el.classList.contains('is-next')) {
      const rows = () => shownRows(el, '.sh-day');
      fitType(el, env, box.rem, { lo: 1.1, hi: 2.8, want: 2.1, drop: () => (rows().length > 1 ? rows().pop() : null) });
      return;
    }
    if (el.classList.contains('is-home')) {
      fitType(el, env, box.rem, { lo: 1.1, hi: 3.8, want: 1.6, drop: () => el.querySelector<HTMLElement>('.sh-t:not(.fit-hide)') });
      return;
    }
    const lay = () => fitType(el, env, box.rem, { lo: 1, hi: 2.6, want: 1.5, drop: () => el.querySelector<HTMLElement>('.sh-legend:not(.fit-hide)') });
    // a narrow box: the faces alone, so the days read
    if (lay() < 1.35 * box.rem) {
      el.classList.add('no-names');
      lay();
    }
  },
  big(env) {
    const s = env.house.data()?.shifts;
    if (!s || env.item().disabled) return null;
    const people = peopleOf(env, s);
    const { dayKey: today } = env.now();
    const days = Array.from({ length: 14 }, (_, i) => addDays(today, i));
    if (!people.length) return null;
    return {
      em: '🗓️', title: people.map((x) => x.m.name).join(', '), more: true,
      rows: days.flatMap((d) => [
        { head: true, text: bigDay(d, today), meta: diffDays(today, d) < 2 ? dayText(d, today, 'short') : undefined },
        ...people.map((x) => {
          const t = x.on(d);
          return { em: x.m.avatar || x.m.initials, text: x.m.name, sub: t?.name ?? ctx.t('hsShiftOff'), meta: t ? hoursOf(env, t) || undefined : undefined, color: chipColors(t?.color ?? '#8e8e93').base };
        }),
      ]),
    };
  },
}));
