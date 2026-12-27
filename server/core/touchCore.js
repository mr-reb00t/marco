// What people can do on a touch screen (screen.touchMore), the screens its quick menu offers, and what the household's
// PIN asks for (security.pinFor). Pure: the validation, the display config and the routes read the rules here.
//
// Everything needs the screen's "Pantalla táctil" (screen.touch) and is stored only when it is on, so a config saved
// before this stays as it was.
import { canvasCards } from './canvasCore.js';

/** The switches of screen.touchMore. */
export const TOUCH_MORE = Object.freeze(['menu', 'swipeCalendar', 'swipePhotos', 'hold', 'meals', 'undo']);
/** What the PIN may be asked for. */
export const PIN_FOR = Object.freeze(['events', 'redeem', 'ha', 'private', 'menu']);
export const PIN_RE = /^\d{4,6}$/;
/** How long a screen stays unlocked after the PIN. */
export const PIN_UNLOCK_MS = 5 * 60_000;
/** The most screens a quick menu may offer besides the carousel's own. */
export const MENU_SCREENS_MAX = 12;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** screen.touchMore as stored: only what is on, undefined when nothing is. `err(path, message)` hears wrong types. */
export function sanitizeTouchMore(raw, err = () => {}, path = 'screen.touchMore') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) {
    err(path, 'expected object');
    return undefined;
  }
  const out = {};
  for (const k of TOUCH_MORE) {
    if (raw[k] === undefined || raw[k] === null || raw[k] === false) continue;
    if (raw[k] === true) out[k] = true;
    else err(`${path}.${k}`, 'expected boolean');
  }
  if (out.menu && raw.screens !== undefined && raw.screens !== null) {
    if (!Array.isArray(raw.screens)) err(`${path}.screens`, 'expected array');
    else {
      const ids = [...new Set(raw.screens.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x)))].slice(0, MENU_SCREENS_MAX);
      if (ids.length) out.screens = ids;
    }
  }
  return Object.keys(out).length ? out : undefined;
}

/** security.pinFor as stored: known names once, in order; undefined when empty. */
export function sanitizePinFor(raw, err = () => {}, path = 'security.pinFor') {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) {
    err(path, 'expected array');
    return undefined;
  }
  const out = PIN_FOR.filter((k) => raw.includes(k));
  return out.length ? out : undefined;
}

/** A switch of the screen, with its touch on. */
export const touchMore = (screen, key) => screen?.screen?.touch === true && screen.screen.touchMore?.[key] === true;

/** The ids of the screens the quick menu of `screen` leads to: what a display bound to it may read (core/carousels.js). */
export const menuTargets = (screen) => (touchMore(screen, 'menu') ? screen.screen.touchMore.screens ?? [] : []);

/** Kitchen timers show and ring on this screen: its own switch, or a timers card on it. */
export const showsTimers = (screen) => screen?.screen?.timers === true
  || (screen?.layout?.preset === 'canvas' && canvasCards(screen.canvas?.items).some((it) => it.kind === 'timers' && !it.hidden));

/**
 * What the display learns besides its own settings (DisplayConfig.touchMenu, .timers, .pin): the names of the screens
 * its menu offers, whether timers show here, and what asks for the PIN with how many digits it has (never the PIN).
 * `pin` = { length } when one is set. `only` = the screens the menu may offer now (core/carousels.js menuOpens), or null.
 */
export function displayTouch(cfg, screen, { pin = null, only = null } = {}) {
  const out = {};
  if (touchMore(screen, 'menu')) {
    const byId = new Map((cfg.screens ?? []).map((s) => [s.id, s]));
    out.touchMenu = { screens: menuTargets(screen).filter((id) => id !== screen.id && byId.has(id) && (!only || only.has(id))).map((id) => ({ id, name: byId.get(id).name })) };
  }
  if (showsTimers(screen)) out.timers = true;
  const pinFor = cfg.security?.pinFor ?? [];
  if (pin && pinFor.length && screen?.screen?.touch === true) out.pin = { for: [...pinFor], length: pin.length };
  return out;
}
