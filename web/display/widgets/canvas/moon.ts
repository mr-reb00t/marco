// Luna (moon): the moon's phase now as the household sees it (north or south of the equator, projectCanvas `south`),
// its name, how much of it is lit, and the next full and new moon. Worked out here (server/core/moon.js): no request.
import { diffDays, formatDatePattern, weekdayName, dateKeyInTz } from '../../../shared/i18n';
import { moonAt, moonPath } from '../../../../server/core/moon.js';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { fitType, houseCard } from './houseKit';

type Props = { lit?: boolean; next?: boolean; south?: boolean };

/** The large dark plains of the near side, as the north sees them (the south: upside down) (x, y, rx, ry on a disc of radius 100). */
const MARIA: [number, number, number, number][] = [
  [-38, -34, 27, 22], [16, -36, 17, 15], [34, -12, 20, 16], [62, -22, 11, 14], [52, 10, 12, 16], [-60, 2, 20, 34], [-24, 30, 20, 13], [-46, 38, 10, 9], [8, -8, 10, 7],
];

/** The moon: a dark disc, its lit part, and its plains over the lit part. `id` names its clip (one per drawing). */
export function moonSvg(phase: number, south: boolean, id: string): string {
  const lit = moonPath(phase, 100, south);
  const spots = MARIA.map(([x, y, rx, ry]) => `<ellipse cx="${south ? -x : x}" cy="${south ? -y : y}" rx="${rx}" ry="${ry}"/>`).join('');
  return `<svg viewBox="-104 -104 208 208" aria-hidden="true"><defs><radialGradient id="${id}g" cx="0" cy="0" r="100" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fffdf4"/><stop offset="0.75" stop-color="#f3ecd8"/><stop offset="1" stop-color="#d8cfb6"/></radialGradient><clipPath id="${id}c"><path d="${lit}"/></clipPath></defs>`
    + `<circle r="100" class="mn-dark"/><path d="${lit}" fill="url(#${id}g)"/><g clip-path="url(#${id}c)" class="mn-maria">${spots}</g><circle r="100" class="mn-rim"/></svg>`;
}

/** The new or the full moon as a small mark. */
const mark = (full: boolean) => `<i class="mn-mark${full ? ' is-full' : ''}"></i>`;

export const moonCard = houseCard(() => ({
  cls: 'cv-moon',
  minute: true,
  html(env, box) {
    const p = env.item().props as Props;
    const { now, dayKey } = env.now();
    const m = moonAt(now, ctx.tz);
    const when = (d: Date) => {
      const key = dateKeyInTz(d, ctx.tz);
      const n = diffDays(dayKey, key);
      const day = formatDatePattern(ctx.lang, key, '{d} {mmm}');
      return n <= 0 ? ctx.t('today') : n === 1 ? ctx.t('tomorrow') : n < 7 ? `${weekdayName(ctx.lang, key, 'short')} ${day}` : day;
    };
    const next = [
      { full: true, at: m.fullAt, label: ctx.t('moon_full') },
      { full: false, at: m.newAt, label: ctx.t('moon_new') },
    ].sort((a, b) => a.at.getTime() - b.at.getTime());
    const wide = box.w > box.h * 1.15;
    // (the lit part changes by less than the eye sees in an hour: the same drawing until then)
    const phase = Math.round(m.phase * 720) / 720;
    return `<div class="hs mn ${wide ? 'is-row' : 'is-col'}"><div class="mn-disc">${moonSvg(phase, p.south === true, `mn-${env.item().id.replace(/[^\w-]/g, '')}-`)}</div>`
      + `<div class="mn-box"><div class="hs-mid mn-txt"><b class="mn-name">${esc(ctx.t(`moon_${m.name}`))}</b>${p.lit !== false ? `<span class="mn-lit">${esc(ctx.t('hsMoonLit', { n: Math.round(m.lit * 100) }))}</span>` : ''}`
      + `${p.next !== false ? `<div class="mn-next">${next.map((x) => `<div class="mn-row">${mark(x.full)}<span class="mn-l">${esc(x.label)}</span><span class="mn-d">${esc(when(x.at))}</span></div>`).join('')}</div>` : ''}</div></div></div>`;
  },
  fit(root, env, box) {
    const el = root.querySelector<HTMLElement>('.mn-box')!;
    const disc = root.querySelector<HTMLElement>('.mn-disc')!;
    const wrap = root.querySelector<HTMLElement>('.mn')!;
    const row = wrap.classList.contains('is-row');
    const w = wrap.clientWidth;
    const h = wrap.clientHeight;
    const extra = root.querySelector('.mn-next') ? 1 : 0;
    const side = row ? Math.min(h, w * 0.46) : Math.min(w, h * (extra ? 0.5 : 0.62));
    disc.style.width = disc.style.height = `${Math.floor(side)}px`;
    fitType(el, env, box.rem, {
      lo: 1.1, hi: 4, want: 1.5,
      drop: () => el.querySelector<HTMLElement>('.mn-next:not(.fit-hide)') ?? el.querySelector<HTMLElement>('.mn-lit:not(.fit-hide)'),
    });
  },
}));
