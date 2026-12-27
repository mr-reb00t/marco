// A small on-screen keyboard for a touch screen without one: a line of text over everything, letters of the household's
// language, numbers, and a real keyboard works too. onDone gets the text when it is accepted; closing it gives nothing.
import type { Lang } from '../shared/types';
import { ctx } from './ctx';
import { esc } from './dom';

export interface KeyboardOptions {
  title: string;
  value: string;
  lang: Lang;
  onDone: (value: string) => void;
}

const ROWS: Record<Lang, string[]> = {
  es: ['qwertyuiop', 'asdfghjklñ', 'zxcvbnmç'],
  ca: ['qwertyuiop', 'asdfghjklç', 'zxcvbnm·'],
  pt: ['qwertyuiop', 'asdfghjklç', 'zxcvbnm'],
  en: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  nl: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  da: ['qwertyuiopå', 'asdfghjklæø', 'zxcvbnm'],
  pl: ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'],
  de: ['qwertzuiopü', 'asdfghjklöä', 'yxcvbnmß'],
};
/** Letters with accents, over the rows. */
const ACCENTS: Partial<Record<Lang, string>> = { es: 'áéíóúü', ca: 'àéèíòóúïü', pt: 'áâãàéêíóôõú', nl: 'éëïóü', pl: 'ąćęłńóśźż' };
const MAX = 200;

let el: HTMLElement | null = null;
let shut: (() => void) | null = null;

export const keyboardOpen = (): boolean => !!shut;
/** Close it without a text (the screen went private, nobody touched it for a while). */
export const closeKeyboard = (): void => shut?.();

export function openKeyboard({ title, value, lang, onDone }: KeyboardOptions): void {
  closeKeyboard();
  let text = value;
  let shift = !value;
  el ??= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'kbd' }));
  const root = el;
  const key = (label: string, k: string, cls = '') => `<button type="button" class="kb-k${cls}" data-k="${esc(k)}">${label}</button>`;
  const draw = () => {
    const up = (s: string) => (shift ? s.toLocaleUpperCase(lang) : s);
    const row = (s: string) => [...s].map((c) => key(esc(up(c)), up(c))).join('');
    const [a, b, c] = ROWS[lang] ?? ROWS.en;
    const acc = ACCENTS[lang];
    root.innerHTML = `<div class="kb-card"><div class="kb-top"><b>${esc(title)}</b>${key('✕', 'close', ' is-close')}</div><div class="kb-line"><span>${esc(text)}</span><i></i></div>`
      + `<div class="kb-row is-num">${row('1234567890')}</div>${acc ? `<div class="kb-row is-num">${row(acc)}</div>` : ''}<div class="kb-row">${row(a)}</div><div class="kb-row">${row(b)}</div>`
      + `<div class="kb-row">${key('⇧', 'shift', shift ? ' is-on is-wide' : ' is-wide')}${row(c)}${key('⌫', 'back', ' is-wide')}</div>`
      + `<div class="kb-row">${key(',', ',')}${key('-', '-')}${key('', ' ', ' is-space')}${key('.', '.')}${key(esc(ctx.t('kbdDone')), 'done', ' is-done')}</div></div>`;
  };
  const press = (k: string) => {
    if (k === 'close') return close();
    if (k === 'done') {
      close();
      if (text.trim()) onDone(text.trim());
      return;
    }
    if (k === 'shift') shift = !shift;
    else {
      if (k === 'back') text = [...text].slice(0, -1).join('');
      else if (text.length < MAX) text += k;
      shift = !text;
    }
    draw();
  };
  const onDown = (e: PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const k = (e.target as Element).closest<HTMLElement>('[data-k]')?.dataset.k;
    if (k !== undefined) press(k);
  };
  const stop = (e: Event) => e.stopPropagation();
  const onKey = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key === 'Enter' ? 'done' : e.key === 'Escape' ? 'close' : e.key === 'Backspace' ? 'back' : [...e.key].length === 1 ? e.key : '';
    if (!k) return;
    e.preventDefault();
    e.stopPropagation();
    press(k);
  };
  const close = () => {
    shut = null;
    root.classList.remove('show');
    root.innerHTML = '';
    root.removeEventListener('pointerdown', onDown);
    root.removeEventListener('pointerup', stop);
    document.removeEventListener('keydown', onKey, true);
  };
  shut = close;
  root.addEventListener('pointerdown', onDown);
  root.addEventListener('pointerup', stop);
  document.addEventListener('keydown', onKey, true);
  draw();
  root.classList.add('show');
}
