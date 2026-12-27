// config.notices: weather warnings, reminders of events and the watch over screens and calendars. Everything is off until
// the owner turns it on, and only what differs from NOTICES_DEFAULTS is stored (no `notices` at all while nothing was
// touched), so a config that never used it stays as it was. Pure, shared with Marco Cloud and the admin.
import { hmMinutes } from './careCore.js';
import { zonedParts } from './lib/tz.js';
import { WARNING_LEVELS as LEVELS, WARNING_TYPES as TYPES } from './noticeWords.js';
import { AREA_ID_RE, MAX_WARNING_AREAS } from './warningPlaces.js';

const LEAVE_MODES = ['driving', 'transit', 'bicycling', 'walking'];
export const HA_NOTICE_MODES = Object.freeze(['off', 'notification', 'event']);
/** Minutes before an event a reminder may come (0 = when it starts, 1440 = a day). */
export const REMINDER_MINUTES = Object.freeze([0, 5, 10, 15, 30, 60, 120, 1440]);
export const MAX_REMINDER_MINUTES = 4;
/** "Sal a las…": Google Maps requests a day at most; the owner may choose less or more. */
export const LEAVE_PER_DAY = Object.freeze([10, 20, 40, 80]);

export const NOTICES_DEFAULTS = Object.freeze({
  // the quiet hours of the three: no announcement (but red weather warnings) and no message about a screen
  quiet: { from: '22:00', to: '07:30' },
  // areas: [] = by the household's coordinates; off: the types left out; announce: when an orange or red one starts
  warnings: { enabled: false, minLevel: 'yellow', off: [], areas: [], announce: true, sound: true, screenIds: [] },
  // sourceIds: null = every calendar; screenIds: [] = every screen
  reminders: {
    enabled: false, minutes: [15], sourceIds: null, screenIds: [], sound: false,
    // "Sal a las 17:10": from `origin` to the event's place with the traffic of now (Google Maps, the owner's key)
    leave: { enabled: false, origin: '', mode: 'driving', marginMin: 5, perDay: 20 },
  },
  watch: {
    // hours: 'auto' = when each screen is usually on (learned), 'always' = day and night
    screens: { enabled: false, minutes: 15, screenIds: [], hours: 'auto' },
    calendars: { enabled: false, minutes: 60 },
    announce: true, announceScreenIds: [], webhook: false, ha: 'off',
  },
});
export const WATCH_SCREEN_MINUTES = Object.freeze([5, 10, 15, 30, 60, 180]);
export const WATCH_CALENDAR_MINUTES = Object.freeze([30, 60, 180, 720]);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** `value` without what equals `base` (objects by key, lists whole); undefined when nothing is left. */
function onlyChanged(value, base) {
  if (!isObj(value) || !isObj(base)) return same(value, base) ? undefined : value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const x = onlyChanged(v, base[k]);
    if (x !== undefined) out[k] = x;
  }
  return Object.keys(out).length ? out : undefined;
}

function over(base, v) {
  if (!isObj(base)) return v === undefined ? structuredClone(base) : v;
  const out = {};
  for (const k of Object.keys(base)) out[k] = over(base[k], isObj(v) ? v[k] : undefined);
  return out;
}

/** The whole settings, defaults filled in, from a stored config (or its `notices`). */
export const noticesOf = (cfg) => over(NOTICES_DEFAULTS, cfg?.notices);

/**
 * config.notices as stored: checked, and only what differs from the defaults (undefined when nothing does). `refs` =
 * { screenIds, sourceIds } (Sets) of the config: deleted ones are dropped, and a list of chosen screens left empty turns
 * its part off instead of meaning every screen.
 */
export function sanitizeNotices(raw, err = () => {}, refs = {}) {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { err('notices', 'expected object'); return undefined; }
  const v = noticesOf({ notices: raw });
  const D = NOTICES_DEFAULTS;
  const bool = (p, x, d) => { if (typeof x === 'boolean') return x; err(p, 'expected boolean'); return d; };
  const oneOf = (p, x, d, list) => { if (list.includes(x)) return x; err(p, `must be one of ${list.join(', ')}`); return d; };
  const hm = (p, x, d) => { if (hmMinutes(x) >= 0) return x; err(p, 'HH:MM'); return d; };
  const int = (p, x, d, lo, hi) => { if (Number.isInteger(x) && x >= lo && x <= hi) return x; err(p, `must be a whole number from ${lo} to ${hi}`); return d; };
  const list = (p, x, max, ok) => {
    if (!Array.isArray(x)) { err(p, 'expected array'); return []; }
    const out = [...new Set(x.filter(ok))];
    if (out.length !== x.length) err(p, 'invalid or repeated value');
    if (out.length > max) err(p, `too many items (max ${max})`);
    return out.slice(0, max);
  };
  const id = (x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x);
  const screens = (p, x) => {
    const all = list(p, x, 50, id);
    const keep = refs.screenIds ? all.filter((s) => refs.screenIds.has(s)) : all;
    return { ids: keep, lost: all.length > 0 && !keep.length };
  };
  const w = v.warnings;
  const wScreens = screens('notices.warnings.screenIds', w.screenIds);
  const r = v.reminders;
  const rScreens = screens('notices.reminders.screenIds', r.screenIds);
  let sourceIds = null;
  if (r.sourceIds !== null) {
    sourceIds = list('notices.reminders.sourceIds', r.sourceIds, 60, id);
    if (refs.sourceIds) sourceIds = sourceIds.filter((s) => refs.sourceIds.has(s));
  }
  let origin = typeof r.leave.origin === 'string' ? r.leave.origin.replace(/[\u0000-\u001f\u007f]/g, ' ').trim() : '';
  if (typeof r.leave.origin !== 'string') err('notices.reminders.leave.origin', 'expected string');
  if (origin.length > 200) { err('notices.reminders.leave.origin', 'too long (max 200)'); origin = origin.slice(0, 200); }
  const leaveOn = bool('notices.reminders.leave.enabled', r.leave.enabled, false);
  if (leaveOn && !origin) err('notices.reminders.leave.origin', 'required');
  const s = v.watch.screens;
  const sScreens = screens('notices.watch.screens.screenIds', s.screenIds);
  const aScreens = screens('notices.watch.announceScreenIds', v.watch.announceScreenIds);
  const minutes = list('notices.reminders.minutes', r.minutes, MAX_REMINDER_MINUTES, (x) => REMINDER_MINUTES.includes(x)).sort((a, b) => a - b);
  if (!minutes.length) err('notices.reminders.minutes', 'at least one');
  return onlyChanged({
    quiet: { from: hm('notices.quiet.from', v.quiet.from, D.quiet.from), to: hm('notices.quiet.to', v.quiet.to, D.quiet.to) },
    warnings: {
      enabled: bool('notices.warnings.enabled', w.enabled, false),
      minLevel: oneOf('notices.warnings.minLevel', w.minLevel, 'yellow', LEVELS),
      off: list('notices.warnings.off', w.off, TYPES.length, (x) => TYPES.includes(x)),
      areas: list('notices.warnings.areas', w.areas, MAX_WARNING_AREAS, (x) => typeof x === 'string' && AREA_ID_RE.test(x)),
      announce: bool('notices.warnings.announce', w.announce, true) && !wScreens.lost,
      sound: bool('notices.warnings.sound', w.sound, true),
      screenIds: wScreens.ids,
    },
    reminders: {
      enabled: bool('notices.reminders.enabled', r.enabled, false) && !rScreens.lost,
      minutes: minutes.length ? minutes : [...D.reminders.minutes],
      sourceIds, screenIds: rScreens.ids,
      sound: bool('notices.reminders.sound', r.sound, false),
      leave: {
        enabled: leaveOn, origin,
        mode: oneOf('notices.reminders.leave.mode', r.leave.mode, 'driving', LEAVE_MODES),
        marginMin: int('notices.reminders.leave.marginMin', r.leave.marginMin, 5, 0, 60),
        perDay: oneOf('notices.reminders.leave.perDay', r.leave.perDay, 20, LEAVE_PER_DAY),
      },
    },
    watch: {
      screens: {
        enabled: bool('notices.watch.screens.enabled', s.enabled, false) && !sScreens.lost,
        minutes: oneOf('notices.watch.screens.minutes', s.minutes, 15, WATCH_SCREEN_MINUTES),
        screenIds: sScreens.ids,
        hours: oneOf('notices.watch.screens.hours', s.hours, 'auto', ['auto', 'always']),
      },
      calendars: {
        enabled: bool('notices.watch.calendars.enabled', v.watch.calendars.enabled, false),
        minutes: oneOf('notices.watch.calendars.minutes', v.watch.calendars.minutes, 60, WATCH_CALENDAR_MINUTES),
      },
      announce: bool('notices.watch.announce', v.watch.announce, true) && !aScreens.lost,
      announceScreenIds: aScreens.ids,
      webhook: bool('notices.watch.webhook', v.watch.webhook, false),
      ha: oneOf('notices.watch.ha', v.watch.ha, 'off', HA_NOTICE_MODES),
    },
  }, D);
}

/** Is `now` inside the quiet hours (`from` = `to`: none)? */
export function inQuiet(quiet, now, tz) {
  const from = hmMinutes(quiet?.from);
  const to = hmMinutes(quiet?.to);
  if (from < 0 || to < 0 || from === to) return false;
  const p = zonedParts(new Date(now), tz);
  const m = p.h * 60 + p.mi;
  return from < to ? m >= from && m < to : m >= from || m < to;
}
