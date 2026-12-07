// Screen care (screen.care): help a screen that is on all day against image retention (and burn-in on OLED). Pure,
// shared by the validation (server/core/validate.js), the display (web/display/care.ts) and the admin, so Marco
// Cloud gets it with the shared core. Four parts, each off by default and stored only when on:
//
// - shift: 'soft' | 'normal' | 'strong' moves the whole screen by a few pixels (at most 2, 4 or 8 at 1080p, scaled to
//   the screen) every CARE_SHIFT_MS, along a 5 x 5 grid walked there and back, so every offset gets the same time
//   and each move is one small step.
// - sweep: { mode: 'daily' | 'every', at: 'HH:MM', hours: 2 | 4 | 6 | 12, seconds: 10..300 } a full-screen overlay
//   that fades slowly through black, white, red, green and blue (CARE_SWEEP_STEP_MS each, far below 3 changes a
//   second), daily at `at` or every `hours` from midnight, in the screen's time zone.
// - blackout: { on: true, from: 'HH:MM', to: 'HH:MM' } the screen fully black in that window (may cross midnight).
// - dimStatic: true lowers the big clocks, the calendar lines and the glass card edges a little.

/** Pixel shift strengths; the maximum offset of each at 1080p (scaled to the screen's shorter side). */
export const CARE_SHIFTS = ['off', 'soft', 'normal', 'strong'];
export const CARE_SHIFT_PX = { soft: 2, normal: 4, strong: 8 };
/** How often the screen moves to the next point. */
export const CARE_SHIFT_MS = 3 * 60_000;
/** Refresh sweep: when it runs, every how many hours, and how long. */
export const CARE_SWEEP_MODES = ['off', 'daily', 'every'];
export const CARE_SWEEP_HOURS = [2, 4, 6, 12];
export const CARE_SWEEP_MIN_SEC = 10;
export const CARE_SWEEP_MAX_SEC = 300;
/** The colours of the sweep, in order, and how long each one lasts (the fade between two takes half of it). */
export const CARE_SWEEP_COLORS = ['#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff'];
export const CARE_SWEEP_STEP_MS = 2000;
/** What the admin shows for a part that is off (nothing of it is stored). */
export const CARE_DEFAULTS = Object.freeze({
  shift: 'off',
  sweep: Object.freeze({ mode: 'off', at: '12:00', hours: 4, seconds: 60 }),
  blackout: Object.freeze({ on: false, from: '01:00', to: '06:00' }),
  dimStatic: false,
});

const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Minutes after midnight of 'HH:MM', or -1. */
export function hmMinutes(s) {
  return typeof s === 'string' && HHMM.test(s) ? Number(s.slice(0, 2)) * 60 + Number(s.slice(3)) : -1;
}

/**
 * screen.care as stored: only the parts that are on (undefined when none is). `err(path, message)` hears every bad
 * value; a bad value counts as off (or its default).
 */
export function sanitizeCare(raw, err = () => {}, path = 'screen.care') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) {
    err(path, 'expected object');
    return undefined;
  }
  const D = CARE_DEFAULTS;
  const out = {};
  if (raw.shift !== undefined) {
    if (CARE_SHIFTS.includes(raw.shift)) {
      if (raw.shift !== 'off') out.shift = raw.shift;
    } else err(`${path}.shift`, `one of: ${CARE_SHIFTS.join(', ')}`);
  }
  if (raw.sweep !== undefined && raw.sweep !== null) {
    const p = `${path}.sweep`;
    const s = raw.sweep;
    if (!isObj(s)) err(p, 'expected object');
    else {
      let ok = true;
      const mode = s.mode === undefined ? 'off' : s.mode;
      if (!CARE_SWEEP_MODES.includes(mode)) {
        err(`${p}.mode`, `one of: ${CARE_SWEEP_MODES.join(', ')}`);
        ok = false;
      }
      const at = s.at === undefined ? D.sweep.at : s.at;
      if (hmMinutes(at) < 0) {
        err(`${p}.at`, 'invalid time (HH:MM)');
        ok = false;
      }
      const hours = s.hours === undefined ? D.sweep.hours : s.hours;
      if (!CARE_SWEEP_HOURS.includes(hours)) {
        err(`${p}.hours`, `one of: ${CARE_SWEEP_HOURS.join(', ')}`);
        ok = false;
      }
      const seconds = s.seconds === undefined ? D.sweep.seconds : s.seconds;
      if (!Number.isInteger(seconds) || seconds < CARE_SWEEP_MIN_SEC || seconds > CARE_SWEEP_MAX_SEC) {
        err(`${p}.seconds`, `whole seconds, ${CARE_SWEEP_MIN_SEC} to ${CARE_SWEEP_MAX_SEC}`);
        ok = false;
      }
      if (ok && mode !== 'off') out.sweep = { mode, at, hours, seconds };
    }
  }
  if (raw.blackout !== undefined && raw.blackout !== null) {
    const p = `${path}.blackout`;
    const b = raw.blackout;
    if (!isObj(b)) err(p, 'expected object');
    else {
      let ok = true;
      if (b.on !== undefined && typeof b.on !== 'boolean') {
        err(`${p}.on`, 'expected boolean');
        ok = false;
      }
      const from = b.from === undefined ? D.blackout.from : b.from;
      const to = b.to === undefined ? D.blackout.to : b.to;
      if (hmMinutes(from) < 0) {
        err(`${p}.from`, 'invalid time (HH:MM)');
        ok = false;
      }
      if (hmMinutes(to) < 0) {
        err(`${p}.to`, 'invalid time (HH:MM)');
        ok = false;
      }
      if (ok && b.on === true) out.blackout = { on: true, from, to };
    }
  }
  if (raw.dimStatic !== undefined) {
    if (typeof raw.dimStatic !== 'boolean') err(`${path}.dimStatic`, 'expected boolean');
    else if (raw.dimStatic) out.dimStatic = true;
  }
  return Object.keys(out).length ? out : undefined;
}

/** True when minute `n` of the day (0..1439) is inside [from, to); `to` before `from` crosses midnight; equal: never. */
export function inWindow(from, to, n) {
  const f = hmMinutes(from);
  const t = hmMinutes(to);
  if (f < 0 || t < 0 || f === t) return false;
  return f < t ? n >= f && n < t : n >= f || n < t;
}

/** The screen should be black at minute `n` of its day. */
export function blackoutAt(care, n) {
  const b = care?.blackout;
  return !!b && b.on === true && inWindow(b.from, b.to, n);
}

/** A sweep starts at minute `n` of the screen's day: daily at `at`, or every `hours` counted from midnight. */
export function sweepDueAt(care, n) {
  const s = care?.sweep;
  if (!s || s.mode === 'off') return false;
  if (s.mode === 'daily') return hmMinutes(s.at) === n;
  if (s.mode === 'every') return CARE_SWEEP_HOURS.includes(s.hours) && n % (s.hours * 60) === 0;
  return false;
}

/** How long a sweep lasts (ms), within the allowed range. */
export function sweepMs(seconds) {
  const s = Number.isFinite(seconds) ? seconds : CARE_DEFAULTS.sweep.seconds;
  return Math.round(Math.min(CARE_SWEEP_MAX_SEC, Math.max(1, s)) * 1000);
}

/** The sweep's colour `ms` after it started. */
export function sweepColorAt(ms) {
  const i = Math.floor(Math.max(0, ms) / CARE_SWEEP_STEP_MS) % CARE_SWEEP_COLORS.length;
  return CARE_SWEEP_COLORS[i];
}

const fmtCache = new Map();
/** Minute of the day (0..1439) of `ms` in time zone `tz` (an unknown zone: UTC). */
export function minuteOfDay(ms, tz) {
  let f = fmtCache.get(tz);
  if (!f) {
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    } catch {
      f = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    }
    fmtCache.set(tz, f);
  }
  let h = 0;
  let m = 0;
  for (const p of f.formatToParts(new Date(ms))) {
    if (p.type === 'hour') h = Number(p.value) % 24;
    else if (p.type === 'minute') m = Number(p.value);
  }
  return h * 60 + m;
}

/** The pixel shift's points, -1..1 on each axis: a 5 x 5 grid row by row, then back the same way (50 steps). */
const GRID = [-1, -0.5, 0, 0.5, 1];
const ONE_WAY = [];
for (let r = 0; r < GRID.length; r++) {
  const cols = r % 2 ? [...GRID].reverse() : GRID;
  for (const c of cols) ONE_WAY.push([c, GRID[r]]);
}
export const SHIFT_PATH = Object.freeze([...ONE_WAY, ...[...ONE_WAY].reverse()].map((p) => Object.freeze(p)));

/** The largest offset (px) of `level` on a `w` x `h` screen (0 when off). */
export function shiftMaxPx(level, w, h) {
  const base = CARE_SHIFT_PX[level];
  if (!base) return 0;
  const side = Math.min(w, h) > 0 ? Math.min(w, h) : 1080;
  return Math.max(1, Math.round((base * side) / 1080));
}

/** Where the screen sits at time `ms` (whole pixels): the same for every screen with the same settings. */
export function shiftOffset(level, ms, w, h, intervalMs = CARE_SHIFT_MS) {
  const max = shiftMaxPx(level, w, h);
  if (!max) return { x: 0, y: 0 };
  const i = Math.floor(ms / Math.max(1, intervalMs)) % SHIFT_PATH.length;
  const [px, py] = SHIFT_PATH[(i + SHIFT_PATH.length) % SHIFT_PATH.length];
  return { x: Math.round(px * max) || 0, y: Math.round(py * max) || 0 };
}
