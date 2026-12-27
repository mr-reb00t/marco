// The household's kitchen timers (core/timersCore.js): data/timers.json, the changes made on screens, phones and through
// the hooks API, and the clock. A timer ends at a moment of this machine's clock; when that clock is set (a Raspberry
// Pi without a battery starts in the past and jumps when the network comes), the timers keep the time they had left.
// Screens ring by themselves (web/display/timers.ts), so one rings also while the server is away.
import fs from 'node:fs';
import { paths, writeFileAtomic } from './store.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { applyTimerOps, pruneTimers, sanitizeTimers, shiftTimers, timersView } from './core/timersCore.js';

/** A jump of the clock this large is a jump, not the two clocks drifting apart. */
const JUMP_MS = 1500;
const WATCH_MS = 2000;

let wall = () => Date.now();
let mono = () => performance.now();
let state = null;
let loadedFrom = null;
/** wall - mono when it was last looked at */
let base = 0;
let watch = null;

function save() {
  try { writeFileAtomic(paths.timers, JSON.stringify(state)); } catch (err) { console.warn('[timers] save failed:', err.message); }
}

function put(next) {
  if (next === state) return;
  const told = next.rev !== state.rev;
  state = next;
  save();
  if (told) publish('timers', { rev: state.rev });
  look();
}

/** Looks at the clock every couple of seconds while a timer runs, and at the ones that rang long enough. */
function look() {
  const on = state.items.length > 0;
  if (on && !watch) {
    watch = setInterval(current, WATCH_MS);
    watch.unref?.();
  } else if (!on && watch) {
    clearInterval(watch);
    watch = null;
  }
}

/** The state now: after a jump of the clock, and without the timers that ended a while ago. */
function current() {
  if (!state || loadedFrom !== paths.timers) {
    loadedFrom = paths.timers;
    let raw = null;
    try { raw = JSON.parse(fs.readFileSync(paths.timers, 'utf8')); } catch { /* none yet, or a broken file: no timers */ }
    state = sanitizeTimers(raw);
    base = wall() - mono();
    look();
  }
  const drift = wall() - mono() - base;
  if (Math.abs(drift) > JUMP_MS) {
    base += drift;
    if (state.items.some((t) => t.endsAt !== null)) put(shiftTimers(state, drift));
  }
  const kept = pruneTimers(state, wall());
  if (kept !== state) put(kept);
  return state;
}

/** Changes from a screen, a phone or a hook. `by`: who, for the log. { ok, results, view } */
export function changeTimers(ops, { by = '', req = null } = {}) {
  const r = applyTimerOps(current(), ops, { now: wall(), by });
  put(r.state);
  for (const { op, timer } of r.log) {
    if (op === 'start' || op === 'stop') logActivity('timer', { req, ...(by ? { actor: by } : {}), data: { action: op, ...(timer.name ? { name: timer.name } : {}), seconds: Math.round(timer.ms / 1000) } });
  }
  return { results: r.results, view: timersView(state, wall()) };
}

/** { rev, now, items }. `names` false on a private screen. */
export const timersNow = (o) => timersView(current(), wall(), o);

/** Tests only: forgets what is in memory (the next call reads the file), with other clocks. */
export function _resetTimers(clocks = {}) {
  if (watch) clearInterval(watch);
  watch = null;
  state = null;
  loadedFrom = null;
  wall = clocks.wall ?? (() => Date.now());
  mono = clocks.mono ?? (() => performance.now());
}
