// The PIN on the wall: a number pad, not a password field (server/touchPin.js checks it). withPin() runs something the
// owner may have put behind the PIN: the pad comes first when this screen is not unlocked, and again when the server
// says the five minutes are over. The pass lives in this page's memory only: a reload locks the screen.
import type { PinFor } from '../shared/types';
import { api } from './api';
import { ctx } from './ctx';
import { esc, setOver } from './dom';
import { setUnlock } from './identity';

/** Without a touch for this long the pad goes. */
const IDLE_MS = 20_000;

let until = 0;
let root: HTMLElement | null = null;
let answer: ((ok: boolean) => void) | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let ticking: ReturnType<typeof setInterval> | null = null;

const setting = () => ctx.cfg.pin ?? null;
export const pinOpen = (): boolean => !!answer;
/** The screen is unlocked now (the lock in the quick menu shows it). */
export const pinUnlocked = (): boolean => !!setting() && performance.now() < until;

/** The server says the pass is over. */
export function pinExpired(): void {
  until = 0;
  setUnlock('');
}

export function lockPin(): void {
  const was = performance.now() < until;
  if (was) void api.pinLock();
  pinExpired();
}

/** `what` asks for the PIN and this screen is locked. */
export const pinWaits = (what: PinFor): boolean => !!setting()?.for.includes(what) && !pinUnlocked();

/** True at once when `what` asks for nothing or the screen is unlocked; else once the PIN was right (false: given up). */
export function ensurePin(what: PinFor): Promise<boolean> {
  const pin = setting();
  if (!pin?.for.includes(what) || pinUnlocked()) return Promise.resolve(true);
  return ask(pin.length);
}

/** The server asked for the PIN though this screen's settings did not say so yet. */
export const askPin = (what: PinFor): Promise<boolean> => (pinWaits(what) ? ensurePin(what) : ask(setting()?.length ?? 0));

/** Runs `call` behind the PIN of `what`. null: nobody typed it. */
export async function withPin<T extends { code?: string | null }>(what: PinFor, call: () => Promise<T>): Promise<T | null> {
  if (!(await ensurePin(what))) return null;
  const r = await call();
  if (r.code !== 'pin_required') return r;
  pinExpired();
  // (the PIN may be new: the pad then takes any length and has its own ✓)
  if (!(await ask(setting()?.length ?? 0))) return null;
  return call();
}

const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5H21v14H8.5L3 12z M12 9.5l5 5 M17 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>';

function close(ok: boolean): void {
  const a = answer;
  answer = null;
  if (idle) clearTimeout(idle);
  if (ticking) clearInterval(ticking);
  ticking = null;
  root?.remove();
  root = null;
  setOver('pin', false);
  document.removeEventListener('keydown', onKey, true);
  a?.(ok);
}
/** The screen changed under it, or went private. */
export const closePin = (): void => close(false);

let typed = '';
let busy = false;
let length = 0;
let key: (k: string) => void = () => undefined;
function onKey(e: KeyboardEvent): void {
  const k = /^\d$/.test(e.key) ? e.key : e.key === 'Backspace' ? 'back' : e.key === 'Enter' ? 'ok' : e.key === 'Escape' ? 'no' : '';
  if (!k) return;
  e.preventDefault();
  e.stopPropagation();
  key(k);
}

function ask(len: number): Promise<boolean> {
  close(false);
  typed = '';
  busy = false;
  length = len;
  const { t } = ctx;
  const el = document.createElement('div');
  root = el;
  el.id = 'pin-pad';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', t('pinTitle'));
  const k = (id: string, html: string, cls = '', label = '') => `<button type="button" data-k="${id}"${cls ? ` class="${cls}"` : ''}${label ? ` aria-label="${esc(label)}"` : ''}>${html}</button>`;
  el.innerHTML = `<div class="pk-card"><div class="pk-head"><b>${esc(t('pinTitle'))}</b><p aria-live="polite"></p><div class="pk-dots"></div></div>`
    + `<div class="pk-keys">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => k(String(n), String(n))).join('')}${k('back', BACK, 'fn', t('pinDelete'))}${k('0', '0')}${k('ok', '✓', 'fn ok', t('eeSave'))}</div>`
    + `${k('no', esc(t('eeCancel')), 'pk-no')}</div>`;
  const say = (text: string, bad = false) => {
    const p = el.querySelector('p')!;
    p.textContent = text;
    p.classList.toggle('is-bad', bad);
  };
  const draw = () => {
    const n = Math.max(length || 4, typed.length);
    el.querySelector('.pk-dots')!.innerHTML = Array.from({ length: n }, (_, i) => `<i${i < typed.length ? ' class="is-on"' : ''}></i>`).join('');
    el.querySelector<HTMLButtonElement>('.ok')!.disabled = typed.length < 4;
  };
  const wake = () => {
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => close(false), IDLE_MS);
  };
  const wait = (seconds: number) => {
    const end = performance.now() + seconds * 1000;
    el.classList.add('is-locked');
    if (ticking) clearInterval(ticking);
    const show = () => {
      const s = Math.ceil((end - performance.now()) / 1000);
      if (s > 0) {
        say(t('pinLocked', { t: `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }), true);
        return;
      }
      if (ticking) clearInterval(ticking);
      ticking = null;
      el.classList.remove('is-locked');
      say(t('pinHint'));
    };
    show();
    ticking = setInterval(show, 500);
  };
  const send = async () => {
    busy = true;
    const r = await api.pin(typed);
    if (root !== el) return;
    busy = false;
    if (r.pass) {
      setUnlock(r.pass);
      // a little sooner than the server, so nothing is refused at the edge
      until = performance.now() + (r.seconds ?? 300) * 1000 - 3000;
      return close(true);
    }
    typed = '';
    draw();
    if (r.code === 'pin_locked') return wait(r.seconds ?? 60);
    if (r.code === 'no_pin') return close(true);
    say(r.code === 'wrong_pin' ? t(r.left === 1 ? 'pinWrong1' : 'pinWrong', { n: r.left ?? 0 }) : t('pinOffline'), true);
    const card = el.querySelector('.pk-card')!;
    card.classList.remove('is-wrong');
    void (card as HTMLElement).offsetWidth;
    card.classList.add('is-wrong');
  };
  key = (id) => {
    wake();
    if (id === 'no') return close(false);
    if (busy || el.classList.contains('is-locked')) return;
    if (id === 'back') typed = typed.slice(0, -1);
    else if (id === 'ok') { if (typed.length >= 4) void send(); } else if (typed.length < 6) {
      typed += id;
      if (length && typed.length === length) void send();
    }
    draw();
  };
  el.addEventListener('pointerdown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-k]');
    if (b) {
      b.classList.add('is-down');
      setTimeout(() => b.classList.remove('is-down'), 130);
      // (closing waits for the lift: the finger must not land on what is under it)
      if (b.dataset.k !== 'no') key(b.dataset.k!);
    }
  });
  el.addEventListener('pointerup', (e) => {
    const t2 = e.target as Element;
    if (t2.closest('.pk-no')) close(false);
  });
  document.body.appendChild(el);
  setOver('pin', true);
  document.addEventListener('keydown', onKey, true);
  say(t('pinHint'));
  draw();
  wake();
  return new Promise((res) => { answer = res; });
}
