// Changing a meal on the screen (screen.touchMore.meals): a tap on a meal of the week, of today's meals or of a Custom
// meals card opens a sheet with the on-screen keyboard and the dishes the family has had. What Mealie decides stays.
// The server is server/routes/touch.js; what can be changed says so in the family state (meals.edit, meals.fixed).
import type { FamilyDisplayState, MealSlot } from '../shared/types';
import { addDays, formatDateLine } from '../shared/i18n';
import { closeSheet, calTouchWakes, changed, panelShown, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import { Keyboard } from './keyboard';
import { isTap } from './taps';
import { offerUndo } from './undo';

const MAX = 120;
/** Dishes on show at once. */
const IDEAS = 12;

export interface MealHost {
  /** the family data, and whether a tap does something now */
  meals(): FamilyDisplayState['meals'] | null;
  today(): string;
  ideas(slot: string): Promise<string[]>;
  save(date: string, slot: string, text: string): Promise<{ code: string | null; undo?: string }>;
  undo(id: string): Promise<{ code: string | null }>;
  refresh(): void;
  toast(text: string): void;
}
let host: MealHost | null = null;

const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

function open(date: string, slot: MealSlot): void {
  const meals = host!.meals();
  const was = meals?.days.find((d) => d.date === date)?.meals[slot] ?? '';
  const { t } = ctx;
  const today = host!.today();
  const rel = date === today ? t('today') : date === addDays(today, 1) ? t('tomorrow') : '';
  const day = formatDateLine(ctx.lang, date, 'weekday_d_month');
  let ideas: string[] = [];
  let body: HTMLElement;
  let input: HTMLInputElement;
  let done = false;

  const drawIdeas = () => {
    const box = body.querySelector<HTMLElement>('.me-ideas');
    if (!box) return;
    const q = plain(input.value.trim());
    // while the field says what there was, everything is offered
    const list = (!q || input.value === was ? ideas : ideas.filter((x) => plain(x).includes(q))).filter((x) => x !== input.value).slice(0, IDEAS);
    box.innerHTML = list.map((x) => `<button type="button" class="ee-opt" data-me="idea">${esc(x)}</button>`).join('');
  };
  const save = async (text: string) => {
    if (done) return;
    done = true;
    closeSheet();
    const next = text.trim();
    if (next === was) return;
    const r = await host!.save(date, slot, next);
    host!.refresh();
    if (r.code) return host!.toast(t(r.code === 'mealie' ? 'mealMealie' : r.code === 'network' ? 'eeErrNetwork' : 'mealFailed'));
    const id = r.undo;
    if (!id) return;
    offerUndo({
      text: next ? t('undoMeal', { meal: next }) : t('undoMealGone', { meal: was }),
      undo: async () => {
        const { code } = await host!.undo(id);
        host!.refresh();
        return code ? t(code === 'too_late' || code === 'not_found' ? 'undoLate' : 'undoFailed') : null;
      },
    });
  };
  const panel: SheetPanel = {
    cls: 'ee-card me-card',
    html: () => `<div class="ee is-keys"><div class="ee-main"><div class="me-h"><b>${esc(t(`meal_${slot}`))}</b><span>${esc(rel ? `${rel}, ${day.charAt(0).toLowerCase()}${day.slice(1)}` : day)}</span></div>`
      + `<div class="ee-title is-on"><input type="text" maxlength="${MAX}" autocomplete="off" spellcheck="false" enterkeyhint="done" placeholder="${esc(t('mealWhat'))}" aria-label="${esc(t('mealWhat'))}"></div><div class="me-ideas"></div></div>`
      + '<div class="ee-pad"><div class="ee-keys"></div></div>'
      + `<div class="ee-foot${was ? ' is-three' : ''}"><button type="button" class="cs-act" data-me="cancel">${esc(t('eeCancel'))}</button>${was ? `<button type="button" class="cs-act is-del" data-me="clear">${esc(t('mealClear'))}</button>` : ''}<button type="button" class="cs-act is-yes" data-me="save">${esc(t('eeSave'))}</button></div></div>`,
    mounted: (el) => {
      body = el;
      input = el.querySelector('input')!;
      input.value = was;
      new Keyboard(el.querySelector('.ee-keys')!, input, () => void save(input.value), t('eeSave')).render();
      input.addEventListener('input', () => { drawIdeas(); changed(); });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); void save(input.value); } });
      input.focus({ preventScroll: true });
      input.setSelectionRange(was.length, was.length);
    },
    tap: (el) => {
      const b = el.closest<HTMLElement>('[data-me]');
      if (!b) return true;
      if (b.dataset.me === 'cancel') closeSheet();
      else if (b.dataset.me === 'clear') void save('');
      else if (b.dataset.me === 'save') void save(input.value);
      else void save(b.textContent ?? '');
      return true;
    },
  };
  showPanel(panel);
  host!.ideas(slot).then((list) => {
    ideas = list;
    if (panelShown(panel)) drawIdeas();
  }, () => undefined);
}

/** ` data-meal="date|slot"` on a meal that opens this (nothing where meals are not changed). */
export function mealAttr(meals: NonNullable<FamilyDisplayState['meals']>, date: string, slot: MealSlot): string {
  return meals.edit ? ` data-meal="${date}|${slot}"` : '';
}

export function initMealEdit(h: MealHost): void {
  host = h;
  document.addEventListener('pointerup', (e) => {
    const el = (e.target as Element | null)?.closest?.<HTMLElement>('#app [data-meal]');
    if (!el || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
    const meals = h.meals();
    if (!meals?.edit || calTouchWakes()) return;
    const [date, slot] = el.dataset.meal!.split('|');
    if (meals.fixed?.includes(`${date}|${slot}`)) return h.toast(ctx.t('mealMealie'));
    open(date, slot as MealSlot);
  });
}
