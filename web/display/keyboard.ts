// An on-screen keyboard for a touch screen with none of its own (a Raspberry Pi with a touch panel). It types into a
// real <input>, so a USB or Bluetooth keyboard works at the same time; on a tablet the "⌨" key hands over to the
// device's own keyboard, and this browser remembers it. Keys answer as the finger lands, so fast typing never drops a
// letter; holding a letter offers its accents. The keys themselves are keyboardCore.ts.
import type { Lang } from '../shared/types';
import { ctx } from './ctx';
import { esc, setOver } from './dom';
import { keyRows, type KeyPage, startsSentence, variantsOf } from './keyboardCore';

const LS_KEY = 'marco.keyboard';
const HOLD_MS = 420;
const REPEAT_MS = 90;

export const usesDeviceKeyboard = (): boolean => {
  try {
    return localStorage.getItem(LS_KEY) === 'device';
  } catch {
    return false;
  }
};
function remember(device: boolean): void {
  try {
    if (device) localStorage.setItem(LS_KEY, 'device');
    else localStorage.removeItem(LS_KEY);
  } catch { /* a private window: only this time */ }
}

const SHIFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 4 12.5h4.5V19h7v-6.5H20z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>';
const BACKSPACE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5H21v14H8.5L3 12z M12 9.5l5 5 M17 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';
const DEVICE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18v12H3z M7 10h.01 M11 10h.01 M15 10h.01 M18 10h.01 M7 14h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';

export class Keyboard {
  private page: KeyPage = 'letters';
  private shift: 'off' | 'once' | 'lock' = 'off';
  private hold: ReturnType<typeof setTimeout> | null = null;
  private repeat: ReturnType<typeof setInterval> | null = null;
  private typed = '';
  private lastShift = 0;

  /** `root`: where the keys go; `input`: the field they type into; `enter`: the ✓ key, called `done`. */
  constructor(private root: HTMLElement, private input: HTMLInputElement, private enter: () => void, private done: string, private lang: Lang = ctx.lang) {
    root.classList.add('kb');
    root.addEventListener('pointerdown', this.down);
    for (const t of ['pointerup', 'pointercancel', 'pointerleave'] as const) root.addEventListener(t, this.up);
    // the field keeps the caret while the keys are pressed
    root.addEventListener('mousedown', (e) => e.preventDefault());
    root.addEventListener('contextmenu', (e) => e.preventDefault());
    input.addEventListener('input', () => this.auto());
    this.auto(true);
  }

  /** Draws the keys, or the way back to them while the device's own keyboard is in use. */
  render(): void {
    const { lang } = this;
    const { t } = ctx;
    const device = usesDeviceKeyboard();
    this.input.inputMode = device ? 'text' : 'none';
    this.root.classList.toggle('kb-device', device);
    if (device) {
      this.root.innerHTML = `<p>${esc(t('kbDeviceHint'))}</p><button type="button" class="kb-back" data-k="screen">${DEVICE}<span>${esc(t('kbScreen'))}</span></button>`;
      return;
    }
    const upper = this.shift !== 'off';
    const rows = keyRows(lang, this.page, upper);
    const key = (c: string) => `<b data-c="${esc(c)}">${esc(c)}</b>`;
    const fn = (k: string, html: string, cls = '', label = '') => `<b class="fn${cls}" data-k="${k}"${label ? ` aria-label="${esc(label)}"` : ''}>${html}</b>`;
    const last = rows.pop()!;
    this.root.innerHTML = rows.map((r) => `<div class="kb-row">${r.map(key).join('')}</div>`).join('')
      + `<div class="kb-row">${fn('shift', SHIFT, this.shift === 'off' ? ' wide' : ` wide is-on${this.shift === 'lock' ? ' is-lock' : ''}`, t('kbShift'))}${last.map(key).join('')}${fn('back', BACKSPACE, ' wide', t('kbErase'))}</div>`
      + `<div class="kb-row">${fn('signs', this.page === 'signs' ? 'abc' : '#+=')}${fn('accents', this.page === 'accents' ? 'abc' : esc(keyRows(lang, 'accents', false)[1].slice(0, 2).join('')))}${fn('device', DEVICE, '', t('kbDevice'))}`
      + `<b class="space" data-c=" " aria-label="${esc(t('kbSpace'))}"></b>${key(',')}${key('.')}${fn('enter', '✓', ' wide ok', this.done)}</div>`;
  }

  /** A capital after a full stop and at the start, unless Shift is locked. */
  private auto(first = false): void {
    if (this.shift === 'lock') return;
    const at = this.input.selectionStart ?? this.input.value.length;
    const want = startsSentence(this.input.value.slice(0, at)) ? 'once' : 'off';
    if (want !== this.shift || first) {
      this.shift = want;
      this.render();
    }
  }

  private put(text: string, over = 0): void {
    const i = this.input;
    if (document.activeElement !== i) i.focus({ preventScroll: true });
    const from = Math.max(0, (i.selectionStart ?? i.value.length) - over);
    const to = i.selectionEnd ?? i.value.length;
    if (i.maxLength > 0 && i.value.length - (to - from) + text.length > i.maxLength) return;
    i.setRangeText(text, from, to, 'end');
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private erase(): void {
    const i = this.input;
    const to = i.selectionEnd ?? i.value.length;
    let from = i.selectionStart ?? i.value.length;
    // a whole character, emoji included
    if (from === to) from -= [...i.value.slice(0, from)].pop()?.length ?? 0;
    if (from < 0 || from === to) return;
    i.setRangeText('', from, to, 'end');
    i.dispatchEvent(new Event('input', { bubbles: true }));
  }

  private stop(): void {
    if (this.hold) clearTimeout(this.hold);
    if (this.repeat) clearInterval(this.repeat);
    this.hold = null;
    this.repeat = null;
  }

  private down = (e: PointerEvent): void => {
    if (e.pointerType === 'mouse' && e.button > 0) return;
    this.stop();
    if (this.pick(e.target as Element)) return;
    this.root.querySelector('.kb-pop')?.remove();
    const el = (e.target as Element).closest<HTMLElement>('[data-c], [data-k]');
    if (!el) return;
    // (a second finger lands before the first lifts: this one is a new key)
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const { c, k } = el.dataset;
    if (c !== undefined) {
      el.classList.add('is-down');
      setTimeout(() => el.classList.remove('is-down'), 130);
      this.typed = c;
      this.put(c);
      const more = variantsOf(c, this.lang);
      if (more.length) this.hold = setTimeout(() => this.offer(el, more), HOLD_MS);
      return;
    }
    if (k === 'back') {
      this.erase();
      this.hold = setTimeout(() => { this.repeat = setInterval(() => this.erase(), REPEAT_MS); }, HOLD_MS);
      return;
    }
    if (k === 'shift') {
      const twice = Date.now() - this.lastShift < 350;
      this.lastShift = Date.now();
      this.shift = twice ? 'lock' : this.shift === 'off' ? 'once' : 'off';
    } else if (k === 'signs' || k === 'accents') this.page = this.page === k ? 'letters' : k;
    else if (k === 'enter') return this.enter();
    else if (k === 'device' || k === 'screen') {
      remember(k === 'device');
      this.render();
      // the device's keyboard comes up when the field takes the focus again
      this.input.blur();
      this.input.focus({ preventScroll: true });
      return;
    }
    this.render();
  };

  private up = (e: PointerEvent): void => {
    this.stop();
    // slid onto an accent and lifted there; lifted on the letter, the accents stay until one is touched
    if (e.type === 'pointerup') this.pick(document.elementFromPoint(e.clientX, e.clientY));
  };

  /** An accent of the open list instead of the letter just typed. True when `el` is one. */
  private pick(el: Element | null): boolean {
    const v = el?.closest<HTMLElement>('.kb-pop [data-v]')?.dataset.v;
    if (v) this.put(v, this.typed.length);
    if (v) this.root.querySelector('.kb-pop')?.remove();
    return !!v;
  }

  private offer(key: HTMLElement, list: string[]): void {
    const pop = document.createElement('div');
    pop.className = 'kb-pop';
    pop.innerHTML = list.map((v) => `<b data-v="${esc(v)}">${esc(v)}</b>`).join('');
    this.root.appendChild(pop);
    // over the key, inside the keyboard
    const r = this.root.getBoundingClientRect();
    const k = key.getBoundingClientRect();
    const left = Math.max(0, Math.min(k.left - r.left + k.width / 2 - pop.offsetWidth / 2, r.width - pop.offsetWidth));
    pop.style.left = `${left}px`;
    pop.style.top = `${Math.max(0, k.top - r.top - pop.offsetHeight - 6)}px`;
  }
}

// ---- one line of text over everything ----

export interface KeyboardOptions {
  title: string;
  value: string;
  lang: Lang;
  /** the text, when it is accepted; closing it gives nothing */
  onDone: (value: string) => void;
}

let shut: (() => void) | null = null;
export const keyboardOpen = (): boolean => !!shut;
/** Closes it without a text (the screen went private, nobody touched it for a while). */
export const closeKeyboard = (): void => shut?.();

/** Asks for a line of text: what it is for, the field and the keys, at the bottom of the screen. */
export function openKeyboard({ title, value, lang, onDone }: KeyboardOptions): void {
  closeKeyboard();
  const root = document.body.appendChild(Object.assign(document.createElement('div'), { id: 'kbd' }));
  root.innerHTML = `<div class="kbd-card"><div class="kbd-top"><b>${esc(title)}</b><button type="button" class="kbd-x" aria-label="${esc(ctx.t('eeCancel'))}">✕</button></div>`
    + `<input type="text" maxlength="200" autocomplete="off" spellcheck="false" aria-label="${esc(title)}"><div class="kbd-keys"></div></div>`;
  const input = root.querySelector('input')!;
  input.value = value;
  const close = () => {
    shut = null;
    setOver('keyboard', false);
    // a key answers as the finger lands: the lift is still this one's, never a tap on what is under it
    root.classList.add('is-off');
    const gone = () => root.remove();
    root.addEventListener('pointerup', gone);
    setTimeout(gone, 400);
  };
  const accept = () => {
    const text = input.value.trim();
    close();
    if (text) onDone(text);
  };
  shut = close;
  setOver('keyboard', true);
  // nothing under it hears the taps or the keys of a keyboard plugged into the screen
  for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) root.addEventListener(type, (e) => e.stopPropagation());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') accept();
    else if (e.key === 'Escape') close();
  });
  root.querySelector('.kbd-x')!.addEventListener('pointerup', close);
  new Keyboard(root.querySelector('.kbd-keys')!, input, accept, ctx.t('kbdDone'), lang).render();
  input.focus({ preventScroll: true });
}
