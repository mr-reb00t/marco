// Basura y reciclaje (bins): the bins that go out next, large ("Esta noche: Amarillo"), then the following days. Days
// and names from the server (GET /api/display/house, core/binsCore.js); which one is tonight's is worked out here with
// the screen's clock, so the card moves on by itself.
import { comingBins, type ComingBins } from '../../../../server/core/binsCore.js';
import { formatDatePattern, weekdayName } from '../../../shared/i18n';
import type { HouseResponse } from '../../../shared/types';
import { chipColors } from '../../color';
import { ctx } from '../../ctx';
import { esc } from '../../dom';
import { hhmmOf } from '../kids';
import { bigDay } from './big';
import { fitType, hint, houseCard, shownRows } from './houseKit';
import type { AdapterEnv } from './types';

type Bins = NonNullable<HouseResponse['bins']>;
type Item = Bins['items'][number];

/** "Amarillo, papel y vidrio" */
export const listText = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${ctx.t('hsAnd')} ${names[names.length - 1]}`);

const BODY = '<svg viewBox="0 0 40 48" aria-hidden="true"><circle cx="12" cy="44.2" r="3.4" class="bn-wheel"/><path d="M6.4 13h27.2l-2.5 28.4a3 3 0 0 1-3 2.7H11.9a3 3 0 0 1-3-2.7z" class="bn-body"/><path d="M4.6 7.6h30.8a2 2 0 0 1 2 2v2.2a1.8 1.8 0 0 1-1.8 1.8H4.4a1.8 1.8 0 0 1-1.8-1.8V9.6a2 2 0 0 1 2-2z" class="bn-lid"/><path d="M15 7.4V5.2a1.6 1.6 0 0 1 1.6-1.6h6.8A1.6 1.6 0 0 1 25 5.2v2.2" class="bn-grip"/></svg>';
const binHtml = (b: Item) => `<span class="bn-bin" style="--c:${esc(b.color)};--on:${chipColors(b.color).onSolid}">${BODY}${b.icon ? `<i>${esc(b.icon)}</i>` : ''}</span>`;

const sayDay = (d: ComingBins) => `${weekdayName(ctx.lang, d.date, 'long')} ${Number(d.date.slice(8))}`;
const sayOf = (d: ComingBins) => (d.say === 'tonight' ? ctx.t('hsBinsTonight') : d.say === 'today' ? ctx.t('today') : d.say === 'tomorrow' ? ctx.t('tomorrow') : sayDay(d));

function coming(env: AdapterEnv): { bins: Bins; list: ComingBins[]; of: (d: ComingBins) => Item[] } | null {
  const bins = env.house.data()?.bins;
  if (!bins) return null;
  const tick = env.now();
  return { bins, list: comingBins(bins.when, bins.dates, tick.dayKey, hhmmOf(tick)), of: (d) => d.ids.map((id) => bins.items.find((b) => b.id === id)).filter((b): b is Item => !!b) };
}

export const binsCard = houseCard(() => ({
  cls: 'cv-bins',
  topics: ['house'],
  minute: true,
  html(env, box) {
    if (env.house.data() === undefined) return '';
    const c = coming(env);
    if (!c) return '';
    if (!c.bins.items.length) return hint('🗑️', ctx.t('hsBinsSetup'));
    const first = c.list[0];
    if (!first) return hint('✅', ctx.t('hsBinsNone'));
    const max = Math.min(8, Math.max(1, Number((env.item().props as { max?: number }).max) || 4));
    const rows = c.list.slice(1, max + 1);
    const wide = rows.length > 0 && box.w > box.h * 2;
    const tall = box.w < box.h * 0.9;
    const now = c.of(first);
    return `<div class="hs bn${wide ? ' is-wide' : ''}${tall ? ' is-tall' : ''}"><div class="bn-main"><span class="bn-ics n${Math.min(4, now.length)}">${now.slice(0, 4).map(binHtml).join('')}</span>`
      + `<span class="bn-txt"><span class="bn-when${first.say === 'day' ? '' : ' is-now'}">${esc(sayOf(first))}</span><b class="bn-names">${esc(listText(now.map((b) => b.name)))}</b></span></div>`
      + `${rows.length ? `<div class="bn-next">${rows.map((d) => {
        const it = c.of(d);
        const day = d.say === 'tomorrow' ? ctx.t('tomorrow') : d.say === 'tonight' ? ctx.t('hsBinsTonight') : d.in < 7 ? `${weekdayName(ctx.lang, d.date, 'short')} ${Number(d.date.slice(8))}` : formatDatePattern(ctx.lang, d.date, '{d} {mmm}');
        return `<div class="bn-row"><span class="bn-d">${esc(day)}</span><span class="bn-dots">${it.map((b) => `<i style="--c:${esc(b.color)}"></i>`).join('')}</span><span class="bn-n" data-whole>${esc(listText(it.map((b) => b.name)))}</span></div>`;
      }).join('')}</div>` : ''}</div>`;
  },
  fit(root, env, box) {
    const el = root.querySelector<HTMLElement>('.bn')!;
    const rows = () => shownRows(el, '.bn-row');
    fitType(el, env, box.rem, { lo: 1.1, hi: 3.4, want: 2, soft: 2, drop: () => rows().pop(), dropped: () => el.classList.toggle('is-alone', !rows().length) });
  },
  big(env) {
    const c = coming(env);
    if (!c?.list.length) return null;
    const today = env.now().dayKey;
    return {
      em: '🗑️', title: listText(c.of(c.list[0]).map((b) => b.name)), more: true,
      rows: c.list.flatMap((d) => [{ head: true, text: bigDay(d.date, today), meta: d.say === 'day' ? undefined : sayOf(d) }, ...c.of(d).map((b) => ({ em: b.icon || undefined, text: b.name, color: chipColors(b.color).base }))]),
    };
  },
}));
