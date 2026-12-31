// The quick menu of a touch screen (screen.touchMore.menu): a swipe down from the top edge, or a tap on the small
// handle that shows for a moment after a touch, opens large controls for this screen only: brightness, night mode,
// private mode, volume, a black screen until touched, another screen, the timers and a reload. Brightness and volume
// are kept in this browser; night, black and going to a screen are the page's own; private mode is asked to the server
// (routes/touch.js), on a carousel for all its screens. A carousel stays where it is while the menu is open. It closes
// by itself like every sheet ("Back by itself after"), at most a minute.
import type { NightCommand } from '../shared/types';
import { formatTime } from '../shared/i18n';
import { calTouchOn, touchIdleMs } from './calTouch';
import { ctx } from './ctx';
import { esc, setOver } from './dom';
import { getActiveScreen, isPreview, screenNs } from './identity';
import { ensurePin, lockPin, pinOpen, pinUnlocked } from './pinPad';
import { DIM_MIN, morningAt, QUICK_NONE, type QuickState, readQuick } from './quickCore';
import { state } from './store';
import { setEdgeSource, touchSwitch } from './strokes';
import { isTap } from './taps';

export interface QuickHost {
  /** the carousel stays on this screen (true) until the menu closes */
  hold(on: boolean): void;
  night(): { command: NightCommand; on: boolean };
  setNight(m: NightCommand): void;
  privacy(): { on: boolean; until: string | null };
  /** null when it was done, else the words for why not */
  setPrivacy(mode: 'on' | 'off', hours?: number): Promise<string | null>;
  /** null: this screen makes no sound */
  volume(): number | null;
  volumeChanged(): void;
  black(): void;
  screens(): { id: string; name: string; on: boolean }[];
  /** the display shows a screen that is not its own */
  away(): boolean;
  go(id: string): void;
  home(): void;
  timers(): boolean;
  openTimers(): void;
  /** time of day in the household's zone, in minutes */
  minute(): number;
  toast(text: string): void;
}
let host: QuickHost | null = null;

const LS = `marco.quick.${screenNs}`;
const HANDLE_MS = 3000;
let q: QuickState = { ...QUICK_NONE };
let dim: HTMLElement | null = null;
let el: HTMLElement | null = null;
let grip: HTMLButtonElement | null = null;
let gripTimer: ReturnType<typeof setTimeout> | null = null;
let idle: ReturnType<typeof setTimeout> | null = null;
let open = false;
/** the keep of the brightness: until the morning (what a person at night wants), or until it is changed */
let morning = true;

function save(): void {
  try {
    if (q.b === 1 && q.v === null) localStorage.removeItem(LS);
    else localStorage.setItem(LS, JSON.stringify(q));
  } catch { /* storage off: until a reload */ }
}

function applyDim(): void {
  if (q.b >= 1 && !dim) return;
  if (!dim) {
    dim = document.createElement('div');
    dim.id = 'q-dim';
    dim.setAttribute('aria-hidden', 'true');
    document.body.appendChild(dim);
  }
  dim.style.setProperty('--d', String(Math.round((1 - q.b) * 100) / 100));
}

/** The volume somebody chose here, or null (the screen's own). */
export const quickVolume = (): number | null => q.v;

const own = (): boolean => touchSwitch('menu') && !!ctx.cfg.touchMenu;
/** The screens of the menu of the display's own screen: on another one it was sent to, the menu is the way back. */
let kept: { id: string; name: string }[] | null = null;
/** (a private screen offers only what the server says it may open) */
export const menuScreens = (): { id: string; name: string }[] => ctx.cfg.touchMenu?.screens ?? (state.config?.privacy?.active ? null : kept) ?? [];
const available = (): boolean => own() || (!!kept && !!host?.away() && !isPreview);

/** Every config, and every minute: the menu comes or goes with its setting; a dimming until the morning ends. */
export function syncQuick(): void {
  if (!host) return;
  if (own()) kept = ctx.cfg.touchMenu!.screens;
  else if (!host.away()) kept = null;
  if (!available()) {
    close();
    grip?.classList.remove('show');
    // turned off for this screen: nothing it did stays behind
    if (!isPreview && state.config && !getActiveScreen() && !calTouchOn() && (q.b !== 1 || q.v !== null)) {
      q = { ...QUICK_NONE };
      save();
    }
  } else if (q.until !== null && Date.now() >= q.until) {
    q = { ...q, b: 1, until: null };
    save();
  }
  applyDim();
  if (open) draw();
}

// ------------------------------------------------------------------------------------------------ drawing
const I = {
  sun: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5h3.6L12 18.5v-13L7.6 9.5zM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11"/></svg>',
  moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19.5 14.2A8 8 0 0 1 9.8 4.5a8 8 0 1 0 9.7 9.7z"/></svg>',
  lock: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="9.5" rx="2.4"/><path d="M8.2 10.5V7.6a3.8 3.8 0 0 1 7.6 0v2.9"/></svg>',
  off: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 20.5h8M4 18 20 4"/></svg>',
  timer: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.6 1.6M9.5 2.5h5"/></svg>',
  reload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.4-5.7M20 3.5v4h-4"/></svg>',
  home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.5 12 4l8 7.5M6 10v9.5h12V10"/></svg>',
};

const btn = (id: string, html: string, on = false, cls = ''): string => `<button type="button" data-q="${esc(id)}" aria-pressed="${on}"${cls ? ` class="${cls}"` : ''}>${html}</button>`;
const slider = (id: string, v: number, icon: string, label: string): string =>
  `<div class="qm-slide" data-slide data-qs="${id}" role="slider" tabindex="0" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${shownPct(id, v)}" style="--v:${v}"><i></i>${icon}<span>${shownPct(id, v)} %</span></div>`;
/** The slider goes from the darkest it may be: what it says is the brightness itself. */
const shownPct = (id: string | undefined, v: number): number => Math.round((id === 'b' ? DIM_MIN + v * (1 - DIM_MIN) : v) * 100);

function html(): string {
  const { t } = ctx;
  const h = host!;
  const night = h.night();
  const p = h.privacy();
  const vol = h.volume();
  const time = (iso: string) => formatTime(new Date(iso), ctx.tz, ctx.cfg.datetime.format24, ctx.cfg.datetime.showAmPm);
  const part = (icon: string, title: string, body: string) => `<section><h3>${icon}<span>${esc(title)}</span></h3>${body}</section>`;
  const screens = h.screens();
  return `<div class="qm-grid">${part(I.sun, t('qmBright'), slider('b', (q.b - DIM_MIN) / (1 - DIM_MIN), I.sun, t('qmBright'))
      + `<div class="qm-row is-seg">${btn('keep:1', esc(t('qmMorning')), morning)}${btn('keep:0', esc(t('qmKeep')), !morning)}</div>`)}
    ${vol === null ? '' : part(I.sound, t('qmVolume'), slider('v', vol, I.sound, t('qmVolume')))}
    ${part(I.moon, t('qmNight'), `<div class="qm-row is-seg">${(['auto', 'on', 'off'] as const).map((m) => btn(`night:${m}`, esc(t(`qmNight_${m}`)), night.command === m)).join('')}</div>`)}
    ${!own() ? '' : part(I.lock, t('qmPrivate'), p.on
      ? `<div class="qm-row"><p>${esc(p.until ? t('qmPrivateUntil', { t: time(p.until) }) : t('qmPrivateOn'))}</p>${btn('priv:off', esc(t('qmPrivateOff')), false, 'is-main')}</div>`
      : `<div class="qm-row">${btn('priv:1', esc(t('qmHours', { n: 1 })))}${btn('priv:3', esc(t('qmHours', { n: 3 })))}${btn('priv:0', esc(t('qmPrivateStay')))}</div>`)}
    </div><div class="qm-row qm-acts">${btn('black', `${I.off}<span>${esc(t('qmBlack'))}</span>`)}${h.timers() ? btn('timers', `${I.timer}<span>${esc(t('timers'))}</span>`) : ''}${btn('reload', `${I.reload}<span>${esc(t('qmReload'))}</span>`)}${pinUnlocked() ? btn('lock', `${I.lock}<span>${esc(t('qmLock'))}</span>`) : ''}</div>
    ${screens.length || h.away() ? `<h3>${esc(t('qmScreens'))}</h3><div class="qm-row qm-screens">${h.away() ? btn('home', `${I.home}<span>${esc(t('qmHome'))}</span>`) : ''}${screens.map((s) => btn(`go:${s.id}`, `<span>${esc(s.name)}</span>`, s.on)).join('')}</div>` : ''}
    <div class="qm-grip" aria-hidden="true"><i></i></div>`;
}

function draw(): void {
  if (!el) return;
  const body = el.querySelector<HTMLElement>('.qm-card')!;
  const next = html();
  if (body.dataset.h === next) return;
  body.dataset.h = next;
  const top = body.scrollTop;
  body.innerHTML = next;
  body.scrollTop = top;
}

function build(): void {
  if (el) return;
  el = document.createElement('div');
  el.id = 'qm';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', ctx.t('qmTitle'));
  el.innerHTML = '<div class="qm-card"></div>';
  document.body.appendChild(el);
  let down = { id: -1, y: 0, card: false, top: 0 };
  let sl: { el: HTMLElement; id: number } | null = null;
  const slideTo = (x: number) => {
    const r = sl!.el.getBoundingClientRect();
    const v = Math.round(Math.min(1, Math.max(0, (x - r.left) / Math.max(1, r.width))) * 50) / 50;
    setSlide(sl!.el, v);
  };
  el.addEventListener('pointerdown', (e) => {
    arm();
    const s = (e.target as Element).closest<HTMLElement>('[data-qs]');
    if (s) {
      sl = { el: s, id: e.pointerId };
      el!.classList.toggle('is-sliding', s.dataset.qs === 'b');
      s.setPointerCapture(e.pointerId);
      slideTo(e.clientX);
      return;
    }
    const card = el!.querySelector('.qm-card')!;
    down = { id: e.pointerId, y: e.clientY, card: card.contains(e.target as Node), top: card.scrollTop + card.clientHeight - card.scrollHeight };
  });
  el.addEventListener('pointermove', (e) => { if (sl?.id === e.pointerId) slideTo(e.clientX); });
  el.addEventListener('pointercancel', () => {
    sl = null;
    el!.classList.remove('is-sliding');
  });
  el.addEventListener('pointerup', (e) => {
    arm();
    if (sl?.id === e.pointerId) {
      sl = null;
      el!.classList.remove('is-sliding');
      draw();
      return;
    }
    if (e.pointerId !== down.id || (e.pointerType === 'mouse' && e.button > 0)) return;
    // up again, or a tap beside it: away
    if (down.y - e.clientY > 60 && down.top >= -2) return close();
    if (!isTap(e)) return;
    const b = (e.target as Element).closest<HTMLElement>('[data-q]');
    if (b) void act(b.dataset.q!);
    else if (!down.card || (e.target as Element).closest('.qm-grip')) close();
  });
  el.addEventListener('keydown', (e) => {
    const s = (e.target as Element).closest<HTMLElement>('[data-qs]');
    const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.1 : 0;
    if (s && d) {
      e.preventDefault();
      setSlide(s, Math.min(1, Math.max(0, Number(s.style.getPropertyValue('--v')) + d)));
    } else if (e.key === 'Escape') close();
    else if (e.key === 'Enter' || e.key === ' ') {
      const b = (e.target as Element).closest<HTMLElement>('[data-q]');
      if (b) {
        e.preventDefault();
        void act(b.dataset.q!);
      }
    }
  });
}

function setSlide(s: HTMLElement, v: number): void {
  s.style.setProperty('--v', String(v));
  const pct = shownPct(s.dataset.qs, v);
  s.setAttribute('aria-valuenow', String(pct));
  s.querySelector('span')!.textContent = `${pct} %`;
  if (s.dataset.qs === 'b') {
    const b = Math.round((DIM_MIN + v * (1 - DIM_MIN)) * 100) / 100;
    q = { ...q, b, until: b < 1 && morning ? morningAt(Date.now(), host!.minute()) : null };
    applyDim();
  } else {
    q = { ...q, v };
    host!.volumeChanged();
  }
  save();
}

async function act(what: string): Promise<void> {
  const h = host!;
  const [k, arg = ''] = [what.split(':')[0], what.slice(what.indexOf(':') + 1)];
  switch (k) {
    case 'keep':
      morning = arg === '1';
      q = { ...q, until: q.b < 1 && morning ? morningAt(Date.now(), h.minute()) : null };
      save();
      break;
    case 'night': h.setNight(arg as NightCommand); break;
    case 'priv': {
      const why = await h.setPrivacy(arg === 'off' ? 'off' : 'on', Number(arg) || undefined);
      if (why) h.toast(why);
      else if (arg !== 'off') close();
      break;
    }
    case 'black': close(); h.black(); return;
    case 'timers': close(); h.openTimers(); return;
    case 'reload': close(); location.reload(); return;
    case 'lock': lockPin(); close(); return;
    case 'home': close(); h.home(); return;
    case 'go': close(); h.go(arg); return;
  }
  draw();
}

// ------------------------------------------------------------------------------------------------ opening
function arm(): void {
  if (idle) clearTimeout(idle);
  idle = open ? setTimeout(() => { if (pinOpen()) arm(); else close(); }, Math.min(60_000, touchIdleMs())) : null;
}

const card = (): HTMLElement => el!.querySelector<HTMLElement>('.qm-card')!;

function show(): void {
  build();
  open = true;
  host!.hold(true);
  morning = q.b >= 1 || q.until !== null;
  draw();
  hideGrip();
  el!.classList.add('show');
  setOver('menu', true);
  el!.classList.remove('is-drag');
  card().style.removeProperty('transform');
  arm();
}
export function close(): void {
  if (open) host?.hold(false);
  open = false;
  if (idle) clearTimeout(idle);
  if (!el) return;
  el.classList.remove('show', 'is-drag');
  setOver('menu', false);
  card().style.removeProperty('transform');
}

async function openQuick(): Promise<void> {
  if (!available() || open) return;
  if (await ensurePin('menu')) show();
}

function hideGrip(): void {
  if (gripTimer) clearTimeout(gripTimer);
  grip?.classList.remove('show');
}
/** The handle for a moment after a touch, and only while nothing is open over the screen. */
function showGrip(): void {
  if (!available() || open || pinOpen() || document.querySelector('#cal-sheet.show, #kbd, #doorbell.show:not(.db-win)')) return hideGrip();
  if (!grip) {
    grip = document.createElement('button');
    grip.id = 'q-grip';
    grip.type = 'button';
    grip.innerHTML = '<i></i>';
    grip.setAttribute('aria-label', ctx.t('qmTitle'));
    grip.addEventListener('click', () => void openQuick());
    document.body.appendChild(grip);
  }
  grip.classList.add('show');
  if (gripTimer) clearTimeout(gripTimer);
  gripTimer = setTimeout(hideGrip, HANDLE_MS);
}

export function initQuick(h: QuickHost): void {
  host = h;
  if (!isPreview) {
    try {
      q = readQuick(localStorage.getItem(LS), Date.now());
    } catch { /* storage off */ }
  }
  applyDim();
  document.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'mouse' && !(e.target as Element | null)?.closest?.('#doorbell')) setTimeout(showGrip, 60);
  }, { passive: true });
  // a mouse has no swipe: the handle shows when it comes near the top
  document.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && e.clientY < 40 && !grip?.classList.contains('show')) showGrip();
  }, { passive: true });
  /** following the finger: the card is on the page, a part of it under the edge */
  let following = false;
  setEdgeSource({
    on: available,
    start() {
      if (!available() || open) return false;
      // behind the PIN there is nothing to pull yet
      following = !(ctx.cfg.pin?.for.includes('menu') && !pinUnlocked()) && !ctx.lite;
      if (!following) return true;
      build();
      morning = q.b >= 1 || q.until !== null;
      draw();
      hideGrip();
      el!.classList.add('is-drag');
      return true;
    },
    move(dy) {
      if (!following) return;
      const height = card().offsetHeight;
      card().style.transform = `translate3d(0, ${Math.min(0, dy * 1.4 - height)}px, 0)`;
    },
    end(dy, ms) {
      if (dy < 50 && dy / Math.max(1, ms) < 0.35) return close();
      if (following) show();
      else void openQuick();
    },
    cancel: close,
  });
}
