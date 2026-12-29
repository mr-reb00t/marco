// Familia: members, routines (chores) with stars, rewards and the week's meals. Pure functions: no fs, no express,
// no store, so Marco Cloud runs the same code. The caller passes `today` (YYYY-MM-DD in the configured zone), `hhmm`
// and `at` (ISO time), stores the state (data/family.json in server/family.js) and broadcasts changes. See
// docs/ARCHITECTURE.md (Familia) and docs/API.md (Familia).
//
// Config (config.json `family`, validated by sanitizeFamily) says who is in the family and what they do; the state
// says what was done: completions by local date, redemptions, admin adjustments and `base` (points of entries older
// than RETENTION_DAYS, folded in so balances never change when old entries are dropped). Points are never stored
// as a balance: pointsOf() adds them up from the entries.
import { addDays } from './lib/tz.js';
import { PHOTO_ID_RE, photoPath } from './familyPhotoCore.js';
import { mealiePhotoPath, mealieUrlOk, normalizeMealieUrl } from './mealieCore.js';
import { sanitizeShifts } from './shiftsCore.js';
import { sanitizeTimetable } from './timetableCore.js';
import { liveMoneyRequests, moneyOf, moneyOn, moneyView, pruneMoney, sanitizeMoney, sanitizeMoneyState, starsExchanged } from './moneyCore.js';

export const MAX_MEMBERS = 6;
export const MAX_CHORES = 80;
export const MAX_REWARDS = 20;
export const MAX_MEAL_WEEKS = 26;
export const RETENTION_DAYS = 90;
export const CHORE_SLOTS = Object.freeze(['morning', 'afternoon', 'evening', 'any']);
/**
 * What an entry of family.chores is (#53): 'own' a routine of one person (by time of day, as always); the others are
 * chores, apart from the routines and without a time of day: 'solo' one person's, 'turns' the people of `memberIds`
 * in turn (the turn moves on when it is done, not with the calendar), 'grabs' any of them, the first to do it gets the
 * stars (optional, never part of anyone's progress).
 */
export const CHORE_KINDS = Object.freeze(['own', 'solo', 'turns', 'grabs']);
/**
 * How a chore (any kind but 'own') comes back: 'days' once on each of its days (a chore nobody did stays, late,
 * until its next day), 'done' again after it is done (`again` minutes later, or when a parent says it is ready),
 * 'once' on `date` and then never again (late until it is done, at most LATE_DAYS).
 */
export const CHORE_REPEATS = Object.freeze(['days', 'done', 'once']);
/** Longest wait of a chore that comes back after it is done: a week, in minutes. */
export const MAX_AGAIN = 7 * 24 * 60;
/** Days a one-off chore nobody did stays on the lists. */
export const LATE_DAYS = 30;
/** Completions of one chore on one day (a chore that comes back after it is done; enough for the dishwasher, not for a
 * kid ticking it over and over for the stars). */
export const MAX_RUNS = 10;
export const MEAL_SLOTS = Object.freeze(['breakfast', 'lunch', 'snack', 'dinner']);
/** When the afternoon and the evening start (the morning runs from midnight). */
export const SLOT_STARTS = Object.freeze({ afternoon: '12:00', evening: '18:00' });
/** Default member colours, in order. */
export const PASTELS = Object.freeze(['#ff8fab', '#7cc6fe', '#9be3a0', '#ffc46b', '#c3a6ff', '#7fe0d6']);
/** Layouts made for families (Modern style only; the display falls back to bigCalendar with Classic). */
export const KIDS_PRESETS = Object.freeze(['kidsRoutines', 'kidsFamily', 'kidsMeals']);
/** Only the kids layouts draw the family page's QR (with the Modern style; Classic shows the big calendar). */
export const showsFamilyQr = (screen) => KIDS_PRESETS.includes(screen?.layout?.preset) && (screen?.screen?.style ?? 'modern') === 'modern';
/** Family link key: fk_ + base64url(24 random bytes). */
export const FAMILY_KEY_RE = /^fk_[A-Za-z0-9_-]{32}$/;
export const WEEK_KEY_RE = /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/;
export const MAX_MEAL_TEXT = 120;
export const MAX_NOTE = 80;
export const MAX_DELTA = 500;
/**
 * Asking for a reward from a phone (#53): a kid with enough stars asks, a grown-up approves (the stars come off then)
 * or declines. At most one request per kid and reward, MAX_REQUESTS in the household, and a request older than
 * REQUEST_DAYS days goes by itself.
 */
export const MAX_REQUESTS = 10;
export const REQUEST_DAYS = 7;
const REQUEST_VIA = ['member', 'phone'];
/** State caps (a hand-edited or imported file never grows without limit). */
const MAX_DATES = 120;
const MAX_PER_DATE = 200;
const MAX_REDEMPTIONS = 500;
const MAX_ADJUSTMENTS = 500;
const BY = ['phone', 'display', 'admin'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const HEX6 = /^#[0-9a-f]{6}$/i;
const ID = /^[A-Za-z0-9_-]{1,64}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const pad = (n) => String(n).padStart(2, '0');

/** Random hex id with a prefix (Web Crypto: works in Node, browsers and Workers). */
export function newId(prefix, bytes = 6) {
  const b = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(b);
  return prefix + [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

// ---------------------------------------------------------------- config

export const defaultFamily = () => ({
  enabled: false,
  members: [],
  chores: [],
  rewards: [],
  showPoints: true,
  allowRedeemFromPhone: false,
  privacy: 'initials',
  meals: { enabled: false, slots: ['breakfast', 'lunch', 'dinner'], useTemplate: true, template: {}, weeks: {} },
});

/** Per-screen part (config.screens[].family): who appears, touch on the TV, the QR card. */
export const defaultScreenFamily = () => ({ memberIds: null, touch: false, showQr: true });

// Tiny coercers (the same rules as validate.js, kept here so this file ports alone). `err(path, message)`.
const cleanText = (s) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ''); // eslint-disable-line no-control-regex
function bool(err, path, v, d) {
  if (v === undefined) return d;
  if (typeof v === 'boolean') return v;
  err(path, 'expected boolean');
  return d;
}
function text(err, path, v, d, max) {
  if (v === undefined || v === null) return d;
  if (typeof v !== 'string') { err(path, 'expected string'); return d; }
  const s = cleanText(v).trim();
  if (s.length > max) { err(path, `too long (max ${max})`); return s.slice(0, max).trim(); }
  return s;
}
function required(err, path, v, max) {
  const s = text(err, path, v, '', max);
  if (!s) err(path, 'required');
  return s;
}
function int(err, path, v, d, min, max) {
  if (v === undefined || v === null || v === '') return d;
  const n = typeof v === 'string' ? Number(v) : v;
  if (typeof n !== 'number' || !Number.isFinite(n)) { err(path, 'expected number'); return d; }
  if (n < min || n > max) { err(path, `must be between ${min} and ${max}`); return d; }
  return Math.round(n);
}
function oneOf(err, path, v, d, list) {
  if (v === undefined) return d;
  if (list.includes(v)) return v;
  err(path, `must be one of ${list.join(', ')}`);
  return d;
}
function list(err, path, v, max) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) { err(path, 'expected array'); return []; }
  if (v.length > max) { err(path, `too many items (max ${max})`); return v.slice(0, max); }
  return v;
}
/** A profile photo id (familyPhotoCore.js) or null: the emoji avatar. */
function photoId(err, path, v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v === 'string' && PHOTO_ID_RE.test(v)) return v;
  err(path, 'invalid photo id');
  return null;
}

/** `{ goal }` of a member (a reward id, #53), or {} for none. */
function goalOf(err, path, v) {
  if (v === undefined || v === null || v === '') return {};
  if (typeof v !== 'string' || !ID.test(v)) { err(path, 'expected a reward id'); return {}; }
  return { goal: v };
}

function id(v, prefix, seen) {
  // (a name every object has, like constructor, would be found in any map keyed by id)
  let s = typeof v === 'string' && ID.test(v) && !(v in Object.prototype) ? v : newId(prefix);
  while (seen.has(s)) s = newId(prefix);
  seen.add(s);
  return s;
}
function weekdays(err, path, v) {
  const l = list(err, path, v, 7);
  const out = [...new Set(l.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort();
  if (out.length !== l.length) err(path, 'weekdays must be unique integers 0..6 (0 = Sunday)');
  return out;
}

/** { '0'..'6': { slot: text } } with empty texts, days and unknown slots removed. */
function mealDays(err, path, v) {
  if (v === undefined || v === null) return {};
  if (!isObj(v)) { err(path, 'expected object'); return {}; }
  const out = {};
  for (const [day, slots] of Object.entries(v)) {
    if (!/^[0-6]$/.test(day)) { err(`${path}.${day}`, 'day must be 0..6 (0 = Sunday)'); continue; }
    if (!isObj(slots)) { err(`${path}.${day}`, 'expected object'); continue; }
    const d = {};
    for (const slot of MEAL_SLOTS) {
      const s = text(err, `${path}.${day}.${slot}`, slots[slot], '', MAX_MEAL_TEXT);
      if (s) d[slot] = s;
    }
    if (Object.keys(d).length) out[day] = d;
  }
  return out;
}

/**
 * The global `family` block. `sourceIds` = calendar ids a member may be linked to (sources + local + birthdays);
 * an unknown one becomes null without an error (deleting a calendar is legit). Undefined = any id-shaped value.
 */
export function sanitizeFamily(raw, err = () => {}, sourceIds) {
  const D = defaultFamily();
  let x = raw;
  if (x === undefined) x = {};
  if (!isObj(x)) { err('family', 'expected object'); x = {}; }
  const known = Array.isArray(sourceIds) ? new Set(sourceIds) : null;

  const memberSeen = new Set();
  const members = list(err, 'family.members', x.members, MAX_MEMBERS).map((m, i) => {
    const p = `family.members[${i}]`;
    if (!isObj(m)) { err(p, 'expected object'); return null; }
    let color = PASTELS[i % PASTELS.length];
    if (m.color !== undefined && m.color !== null && m.color !== '') {
      if (typeof m.color === 'string' && HEX6.test(m.color.trim())) color = m.color.trim().toLowerCase();
      else err(`${p}.color`, 'invalid color (#rrggbb)');
    }
    const cal = typeof m.calendarId === 'string' && ID.test(m.calendarId) && (!known || known.has(m.calendarId)) ? m.calendarId : null;
    return {
      id: id(m.id, 'm_', memberSeen),
      name: required(err, `${p}.name`, m.name, 30),
      color,
      avatar: text(err, `${p}.avatar`, m.avatar, '', 16) || '🙂',
      photo: photoId(err, `${p}.photo`, m.photo),
      kid: bool(err, `${p}.kid`, m.kid, true),
      calendarId: cal,
      // the reward a kid saves for (#53), stored only when set; checked against the rewards below
      ...goalOf(err, `${p}.goal`, m.goal),
    };
  }).filter(Boolean);
  const memberIds = new Set(members.map((m) => m.id));

  const choreSeen = new Set();
  const chores = list(err, 'family.chores', x.chores, MAX_CHORES).map((c, i) => {
    const p = `family.chores[${i}]`;
    if (!isObj(c)) { err(p, 'expected object'); return null; }
    const kind = oneOf(err, `${p}.kind`, c.kind, 'own', CHORE_KINDS);
    // shared chores: the people who share it, in turn order (unknown ones, people who are gone, drop quietly);
    // memberId is who starts the turns (a shared chore without people goes, like a routine of someone who is gone)
    let ids = null;
    let owner = c.memberId;
    if (kind === 'turns' || kind === 'grabs') {
      ids = [...new Set(list(err, `${p}.memberIds`, c.memberIds, MAX_MEMBERS).filter((m) => typeof m === 'string' && memberIds.has(m)))];
      if (!ids.length) { err(`${p}.memberIds`, 'pick who does it'); return null; }
      if (kind === 'turns' && ids.length < 2) err(`${p}.memberIds`, 'at least two people take turns');
      if (!ids.includes(owner)) owner = ids[0];
    }
    // a routine of a member that is gone goes with them (the admin deletes both; this is the safety net)
    if (typeof owner !== 'string' || !memberIds.has(owner)) { err(`${p}.memberId`, 'unknown member'); return null; }
    return {
      id: id(c.id, 'h_', choreSeen),
      memberId: owner,
      title: required(err, `${p}.title`, c.title, 60),
      emoji: text(err, `${p}.emoji`, c.emoji, '', 16) || '⭐',
      days: weekdays(err, `${p}.days`, c.days),
      // a chore has no time of day
      slot: kind === 'own' ? oneOf(err, `${p}.slot`, c.slot, 'any', CHORE_SLOTS) : 'any',
      points: int(err, `${p}.points`, c.points, 1, 0, 20),
      enabled: bool(err, `${p}.enabled`, c.enabled, true),
      // written only for chores, so the routines of configs before #53 stay as they were
      ...(kind === 'own' ? {} : { kind, ...(ids ? { memberIds: ids } : {}), ...choreRepeat(err, p, c) }),
    };
  }).filter(Boolean);

  const rewardSeen = new Set();
  const rewards = list(err, 'family.rewards', x.rewards, MAX_REWARDS).map((w, i) => {
    const p = `family.rewards[${i}]`;
    if (!isObj(w)) { err(p, 'expected object'); return null; }
    return {
      id: id(w.id, 'w_', rewardSeen),
      title: required(err, `${p}.title`, w.title, 60),
      emoji: text(err, `${p}.emoji`, w.emoji, '', 16) || '🎁',
      cost: int(err, `${p}.cost`, w.cost, 10, 1, MAX_DELTA),
    };
  }).filter(Boolean);
  // a goal of a reward that is gone (deleting one is legit) or of someone who is no longer a kid goes quietly
  const rewardIds = new Set(rewards.map((w) => w.id));
  for (const m of members) if (m.goal && (!m.kid || !rewardIds.has(m.goal))) delete m.goal;

  let me = x.meals;
  if (me === undefined) me = {};
  if (!isObj(me)) { err('family.meals', 'expected object'); me = {}; }
  const slotList = me.slots === undefined ? D.meals.slots : list(err, 'family.meals.slots', me.slots, MEAL_SLOTS.length);
  if (slotList.some((s) => !MEAL_SLOTS.includes(s))) err('family.meals.slots', `must be some of ${MEAL_SLOTS.join(', ')}`);
  const weeks = {};
  let rawWeeks = me.weeks;
  if (rawWeeks === undefined || rawWeeks === null) rawWeeks = {};
  if (!isObj(rawWeeks)) { err('family.meals.weeks', 'expected object'); rawWeeks = {}; }
  for (const [k, v] of Object.entries(rawWeeks)) {
    if (!WEEK_KEY_RE.test(k)) { err(`family.meals.weeks.${k}`, 'week must be YYYY-Www'); continue; }
    const days = mealDays(err, `family.meals.weeks.${k}`, v);
    if (Object.keys(days).length) weeks[k] = days;
  }
  // Only the newest weeks are kept: older ones go quietly (a family that plans every week would otherwise hit the
  // limit after half a year and could not save). The keys sort as dates.
  const keep = Object.keys(weeks).sort().slice(-MAX_MEAL_WEEKS);
  const meals = {
    enabled: bool(err, 'family.meals.enabled', me.enabled, D.meals.enabled),
    slots: MEAL_SLOTS.filter((s) => slotList.includes(s)),
    useTemplate: bool(err, 'family.meals.useTemplate', me.useTemplate, D.meals.useTemplate),
    template: mealDays(err, 'family.meals.template', me.template),
    weeks: Object.fromEntries(keep.map((k) => [k, weeks[k]])),
  };
  // Mealie (core/mealieCore.js, server/mealie.js): { url, photo? }, written only when a URL is set or the photo is
  // off, so configs without Mealie stay as they were. The API token is in secrets.json, never here.
  const mm = me.mealie;
  if (mm !== undefined && mm !== null) {
    if (!isObj(mm)) err('family.meals.mealie', 'expected object');
    else {
      const url = normalizeMealieUrl(text(err, 'family.meals.mealie.url', mm.url, '', 512));
      if (url && !mealieUrlOk(url)) err('family.meals.mealie.url', 'invalid URL');
      const photo = bool(err, 'family.meals.mealie.photo', mm.photo, true);
      if (url || !photo) meals.mealie = { url, ...(photo ? {} : { photo: false }) };
    }
  }

  const shifts = sanitizeShifts(x.shifts, err, memberIds);
  const timetable = sanitizeTimetable(x.timetable, err, memberIds, known);
  const money = sanitizeMoney(x.money, err, members);

  return {
    enabled: bool(err, 'family.enabled', x.enabled, D.enabled),
    members, chores, rewards,
    showPoints: bool(err, 'family.showPoints', x.showPoints, D.showPoints),
    allowRedeemFromPhone: bool(err, 'family.allowRedeemFromPhone', x.allowRedeemFromPhone, D.allowRedeemFromPhone),
    // a kid may redeem a reward on a touch screen (#53), with a confirmation; stored only when on
    ...(bool(err, 'family.allowRedeemOnScreen', x.allowRedeemOnScreen, false) ? { allowRedeemOnScreen: true } : {}),
    // a kid may ask for a reward from a phone, a grown-up approves (#53); on unless turned off, stored only when off
    ...(bool(err, 'family.allowRewardRequests', x.allowRewardRequests, true) ? {} : { allowRewardRequests: false }),
    privacy: oneOf(err, 'family.privacy', x.privacy, D.privacy, ['initials', 'hide']),
    meals,
    // Turnos and Horario del cole (shiftsCore.js, timetableCore.js), stored only when somebody has one
    ...(shifts ? { shifts } : {}),
    ...(timetable ? { timetable } : {}),
    // pocket money (#82, moneyCore.js), stored only once it was set up
    ...(money ? { money } : {}),
  };
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * How a chore comes back (CHORE_REPEATS), written only when it is not the default (once on each of its days):
 * { repeat: 'done', again } or { repeat: 'done', ready: 'parent' }, { repeat: 'once', date }; `due` (HH:MM, after
 * which it is late that day) with 'days' and 'once' when set; `from` (YYYY-MM-DD, the day it was added) with 'days'.
 */
function choreRepeat(err, p, c) {
  const repeat = oneOf(err, `${p}.repeat`, c.repeat, 'days', CHORE_REPEATS);
  const out = repeat === 'days' ? {} : { repeat };
  if (repeat === 'done') {
    if (c.ready === 'parent') out.ready = 'parent';
    else {
      if (c.ready !== undefined && c.ready !== null && c.ready !== 'auto') err(`${p}.ready`, 'must be auto or parent');
      out.again = int(err, `${p}.again`, c.again, 0, 0, MAX_AGAIN);
    }
    return out;
  }
  if (repeat === 'once') {
    if (typeof c.date === 'string' && DATE.test(c.date) && Number.isFinite(Date.parse(`${c.date}T00:00:00Z`))) out.date = c.date;
    else err(`${p}.date`, 'pick a day');
  }
  // the day it was added: a chore on its days is never late from before
  if (repeat === 'days' && typeof c.from === 'string' && DATE.test(c.from) && Number.isFinite(Date.parse(`${c.from}T00:00:00Z`))) out.from = c.from;
  if (c.due !== undefined && c.due !== null && c.due !== '') {
    if (typeof c.due === 'string' && HHMM.test(c.due)) out.due = c.due;
    else err(`${p}.due`, 'time must be HH:MM');
  }
  return out;
}

/** A screen's `family` block. `memberIds` = ids of the current members (unknown ones are dropped quietly). */
export function sanitizeScreenFamily(raw, err = () => {}, path = 'family', memberIds = null) {
  const D = defaultScreenFamily();
  let x = raw;
  if (x === undefined) x = {};
  if (!isObj(x)) { err(path, 'expected object'); x = {}; }
  let ids = null;
  if (x.memberIds !== undefined && x.memberIds !== null) {
    const known = memberIds ? new Set(memberIds) : null;
    ids = [...new Set(list(err, `${path}.memberIds`, x.memberIds, MAX_MEMBERS)
      .filter((v) => typeof v === 'string' && ID.test(v) && (!known || known.has(v))))];
  }
  return {
    memberIds: ids,
    touch: bool(err, `${path}.touch`, x.touch, D.touch),
    showQr: bool(err, `${path}.showQr`, x.showQr, D.showQr),
    // up for grabs off on this screen (#53), written only then
    ...(bool(err, `${path}.grabs`, x.grabs, true) ? {} : { grabs: false }),
  };
}

// ---------------------------------------------------------------- dates, slots, meals

const utc = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
};

/** 0..6, 0 = Sunday. */
export const dayOfWeek = (date) => utc(date).getUTCDay();

/** ISO 8601 week of a date ('2026-W42'): the week belongs to the year of its Thursday. */
export function isoWeekKey(date) {
  const d = utc(date);
  const mon0 = (d.getUTCDay() + 6) % 7; // Monday = 0
  const thu = new Date(d.getTime() + (3 - mon0) * 86400000);
  const y = thu.getUTCFullYear();
  const week = 1 + Math.floor((thu.getTime() - Date.UTC(y, 0, 1)) / 86400000 / 7);
  return `${y}-W${pad(week)}`;
}

/** First day of the week that holds `date`, weeks starting on `weekStart` (0 = Sunday, 1 = Monday…). */
export function weekStartOf(date, weekStart = 1) {
  return addDays(date, -((dayOfWeek(date) - weekStart + 7) % 7));
}

/** 'morning' before 12:00, 'afternoon' before 18:00, else 'evening'. */
export function slotAt(hhmm) {
  if (hhmm < SLOT_STARTS.afternoon) return 'morning';
  if (hhmm < SLOT_STARTS.evening) return 'afternoon';
  return 'evening';
}

/**
 * Meals of one date for the enabled slots ({ breakfast: 'Tostadas' }). A week with its own plan only uses its own
 * days (an empty day there stays empty); a week without one shows the template when `useTemplate` is on.
 * `overlay` (optional): meals from outside, { 'YYYY-MM-DD': { slot: text } } (Mealie, core/mealieCore.js); per meal
 * its text wins, and the meals it has nothing for keep the plan above.
 */
export function mealsForDate(meals, date, overlay = null) {
  if (!meals) return {};
  const dow = String(dayOfWeek(date));
  const wk = meals.weeks?.[isoWeekKey(date)];
  const day = wk ? wk[dow] || {} : meals.useTemplate ? meals.template?.[dow] || {} : {};
  const ext = overlay?.[date];
  const out = {};
  for (const s of meals.slots || []) {
    const v = (typeof ext?.[s] === 'string' && ext[s]) || day[s];
    if (v) out[s] = v;
  }
  return out;
}

/** The meals somebody outside decides (Mealie): not to be changed here. */
export const mealIsExternal = (overlay, date, slot) => typeof overlay?.[date]?.[slot] === 'string' && overlay[date][slot] !== '';

/**
 * One meal changed ('' takes it away), as the admin does it: the first change to a week that shows the template starts
 * from the template. `weeks` as it would be stored; a week left empty goes (it shows the template again).
 */
export function putMeal(meals, date, slot, text) {
  const key = isoWeekKey(date);
  const dow = String(dayOfWeek(date));
  const week = structuredClone(meals.weeks?.[key] ?? (meals.useTemplate ? meals.template : null) ?? {});
  const day = { ...week[dow] };
  if (text) day[slot] = text;
  else delete day[slot];
  if (Object.keys(day).length) week[dow] = day;
  else delete week[dow];
  const weeks = { ...meals.weeks };
  if (Object.keys(week).length) weeks[key] = week;
  else delete weeks[key];
  return weeks;
}

/** Dishes to offer for a meal: those of the weeks and the template, the ones of that meal first, the usual ones first. */
export function pastMeals(meals, slot, max = 40) {
  const seen = new Map();
  const add = (days) => {
    for (const d of Object.values(days ?? {})) {
      for (const [s, text] of Object.entries(d ?? {})) {
        const k = String(text).trim().toLowerCase();
        if (!k) continue;
        const x = seen.get(k) ?? { text, n: 0 };
        x.n += s === slot ? 100 : 1;
        // the latest way it was written
        x.text = text;
        seen.set(k, x);
      }
    }
  };
  add(meals?.template);
  for (const k of Object.keys(meals?.weeks ?? {}).sort()) add(meals.weeks[k]);
  return [...seen.values()].sort((a, b) => b.n - a.n || a.text.localeCompare(b.text)).slice(0, max).map((x) => x.text);
}

/** 7 days from `startDate`: [{ date, dow, meals }]. `overlay` as in mealsForDate(). */
export function mealsOfWeek(meals, startDate, overlay = null) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(startDate, i);
    return { date, dow: dayOfWeek(date), meals: mealsForDate(meals, date, overlay) };
  });
}

/**
 * The week for a screen, with the dinner's photo (`photo`, an address) on the days whose Mealie dinner has one, when
 * the photo setting is on, dinner is shown and `photoUrl` is given (the caller leaves it out while the screen hides
 * photos).
 */
function mealsWeekView(meals, startDate, overlay, photoUrl) {
  const days = mealsOfWeek(meals, startDate, overlay);
  if (!overlay || !photoUrl || meals.mealie?.photo === false || !(meals.slots || []).includes('dinner')) return days;
  return days.map((d) => {
    const p = overlay[d.date]?.photo;
    const url = p && d.meals.dinner ? photoUrl(p) : null;
    return url ? { ...d, photo: url } : d;
  });
}

// ---------------------------------------------------------------- routines and points

const kindOf = (c) => c.kind ?? 'own';
const on = (c, date) => c.enabled && (!c.days.length || c.days.includes(dayOfWeek(date)));
const after = (ids, mid) => {
  const i = ids.indexOf(mid);
  return i < 0 ? null : ids[(i + 1) % ids.length];
};
const addMinutes = (iso, min) => new Date(Date.parse(iso) + min * 60_000).toISOString();

/**
 * A key of state.completions[date]: the chore's id, or `<id>:<n>` for the second and later times a chore that comes
 * back after it is done was done that day.
 */
const KEY = /^([A-Za-z0-9_-]{1,64})(?::([2-9]|1\d|20))?$/;
const choreOfKey = (k) => KEY.exec(k)?.[1] ?? null;

/** The first free key of chore `id` in `day` (null when it was done MAX_RUNS times). */
function freeKey(day, id) {
  if (!day?.[id]) return id;
  for (let n = 2; n <= MAX_RUNS; n++) if (!day[`${id}:${n}`]) return `${id}:${n}`;
  return null;
}

/** Every completion and skip of chore `id`, oldest first, as { date, key, ...entry }. */
function entriesOf(state, id) {
  const out = [];
  for (const [date, day] of Object.entries(state?.completions || {})) {
    for (const [key, e] of Object.entries(day)) if (choreOfKey(key) === id) out.push({ date, key, ...e });
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
}

/**
 * Where chore `c` (any kind but 'own') stands on `today` at `now` (ISO time):
 *   null                                        nothing to show today
 *   { open: true, since, late, turn, next }     to be done; `since` the day it was due (null: whenever), `late` it
 *                                               is from an earlier day
 *   { open: false, entry, turn, next, ... }     done (or skipped, entry.skip) today; a chore that comes back after it
 *                                               is done has `readyAt` (ISO) or `waiting` (for a parent)
 * `turn` is whose it is (who did it, once done): the turn order of a 'turns' chore, its person otherwise (an up for
 * grabs chore: who did it). The turn moves on from whoever did it or was skipped, unless a parent gave the turn to
 * someone since (state.marks).
 */
export function chorePlace(c, state, { today, now }) {
  const kind = kindOf(c);
  if (kind === 'own' || !c.enabled) return null;
  const all = entriesOf(state, c.id);
  const last = all.at(-1) ?? null;
  const mark = state?.marks?.[c.id];
  const ids = c.memberIds || [c.memberId];
  const turnAfter = (e) => {
    if (kind !== 'turns') return c.memberId;
    const t = mark?.turn;
    if (t && ids.includes(t.memberId) && (!e || t.at > e.at)) return t.memberId;
    return (e && after(ids, e.memberId)) || c.memberId;
  };
  const nextOf = (turn) => (kind === 'turns' ? after(ids, turn) ?? turn : turn);
  const open = (since, late) => {
    const turn = turnAfter(last);
    // an up for grabs chore is optional: it is never late, it is there or it is not
    return { open: true, since, late: kind !== 'grabs' && late, turn, next: nextOf(turn) };
  };
  const done = (e, extra = {}) => {
    if (e.date !== today) return null;
    const turn = kind === 'grabs' || kind === 'turns' ? e.memberId : c.memberId;
    return { open: false, entry: e, turn, next: kind === 'turns' ? turnAfter(e) : turn, ...extra };
  };
  const repeat = c.repeat ?? 'days';
  if (repeat === 'done') {
    if (!last) return on(c, today) ? open(null, false) : null;
    const readyAt = c.ready === 'parent' ? (mark?.ready && mark.ready > last.at ? mark.ready : null) : addMinutes(last.at, c.again ?? 0);
    if (readyAt && readyAt <= now && on(c, today)) return open(null, false);
    return done(last, c.ready === 'parent' && !readyAt ? { waiting: true } : readyAt && readyAt > now ? { readyAt } : {});
  }
  let since = null;
  if (repeat === 'once') {
    if (!c.date || c.date > today || c.date < addDays(today, -LATE_DAYS)) return null;
    since = c.date;
  } else {
    // the last of its days, this week; an up for grabs chore only on its days
    for (let k = 0; k < (kind === 'grabs' ? 1 : 7) && !since; k++) {
      const d = addDays(today, -k);
      if (c.from && d < c.from) break;
      if (on(c, d)) since = d;
    }
    if (!since) return null;
  }
  const cur = all.filter((e) => e.date >= since).at(-1);
  return cur ? done(cur) : open(since, since < today);
}

/** Is routine `c` done in `day` (one date of state.completions)? Only by the person it belongs to now, not a skip. */
const doneBy = (day, c) => day?.[c.id]?.memberId === c.memberId && !day[c.id].skip;
/** Was routine `c` skipped in `day`? */
const skipped = (day, c) => Boolean(day?.[c.id]?.skip);

/**
 * Enabled routines scheduled on `date` (days [] = every day) for the members in `memberIds` (null = everyone),
 * ordered by member, then slot (morning, afternoon, evening, any), then config order. Chores are not routines:
 * choresOn().
 */
export function choresForDay(family, date, memberIds = null) {
  const order = new Map(family.members.map((m, i) => [m.id, i]));
  const only = memberIds ? new Set(memberIds) : null;
  return family.chores
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => kindOf(c) === 'own' && on(c, date) && order.has(c.memberId) && (!only || only.has(c.memberId)))
    .sort((a, b) => order.get(a.c.memberId) - order.get(b.c.memberId)
      || CHORE_SLOTS.indexOf(a.c.slot) - CHORE_SLOTS.indexOf(b.c.slot) || a.i - b.i)
    .map(({ c }) => c);
}

/**
 * The chores of the day (chorePlace not null), each as { c, place }: 'solo' and 'turns' ones of the members in
 * `memberIds` (null = everyone; a turn is whose turn it is, or who did it), ordered by member, then config order;
 * `grabs` true: the up for grabs ones any of `memberIds` may do, in config order.
 */
export function choresOn(family, state, { today, now }, memberIds = null, grabs = false) {
  const order = new Map(family.members.map((m, i) => [m.id, i]));
  const only = memberIds ? new Set(memberIds) : null;
  const out = [];
  family.chores.forEach((c, i) => {
    const kind = kindOf(c);
    if (kind === 'own' || (kind === 'grabs') !== grabs) return;
    const place = chorePlace(c, state, { today, now });
    if (!place) return;
    if (grabs ? only && !c.memberIds.some((m) => only.has(m)) : !order.has(place.turn) || (only && !only.has(place.turn))) return;
    out.push({ c, place, i });
  });
  if (!grabs) out.sort((a, b) => order.get(a.place.turn) - order.get(b.place.turn) || a.i - b.i);
  return out.map(({ c, place }) => ({ c, place }));
}

/**
 * { [memberId]: { done, total } } for `today` (members in `memberIds`, null = everyone): their routines and chores,
 * without the skipped ones. Up for grabs chores are optional and never count.
 */
export function todayProgress(family, state, { today, now }, memberIds = null) {
  const day = state?.completions?.[today] || {};
  const only = memberIds ? new Set(memberIds) : null;
  const out = {};
  for (const m of family.members) if (!only || only.has(m.id)) out[m.id] = { done: 0, total: 0 };
  for (const c of choresForDay(family, today, memberIds)) {
    if (skipped(day, c)) continue;
    out[c.memberId].total++;
    if (doneBy(day, c)) out[c.memberId].done++;
  }
  for (const { place } of choresOn(family, state, { today, now }, memberIds)) {
    if (place.entry?.skip) continue;
    out[place.turn].total++;
    if (!place.open) out[place.turn].done++;
  }
  return out;
}

/**
 * Star balance of every kid: base + completions + adjustments − redemptions. The raw value can go below zero
 * (an undo, an admin redeem with force); screens show max(0, n).
 */
export function pointsOf(family, state) {
  const out = {};
  for (const m of family.members) if (m.kid) out[m.id] = Number(state?.base?.[m.id]) || 0;
  const add = (mid, n) => { if (mid in out) out[mid] += n; };
  for (const day of Object.values(state?.completions || {})) for (const c of Object.values(day)) add(c.memberId, c.points);
  for (const a of state?.adjustments || []) add(a.memberId, a.delta);
  for (const r of state?.redemptions || []) add(r.memberId, -r.cost);
  // stars turned into money (#82)
  starsExchanged(state, (mid, n) => add(mid, -n));
  return out;
}

// ---------------------------------------------------------------- state

/**
 * `marks` (#53), per chore: `ready` when a parent said a chore that waits for them is ready again, `turn` ({ memberId,
 * at }) when a parent gave the turn to someone (it holds until the chore is next done or skipped).
 */
/**
 * `requests` (#53): rewards a kid asked for from a phone, waiting for a grown-up: { id, memberId, rewardId, via
 * ('member' the kid's own page, 'phone' the family page), name (the person of the kid's page, or ''), at }.
 */
export const emptyState = () => ({ version: 1, rev: 0, completions: {}, redemptions: [], adjustments: [], base: {}, marks: {}, requests: [] });
const MAX_MARKS = 200;

const isoAt = (v) => (typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v)) ? v : null);
const smallInt = (v, min, max) => (Number.isInteger(v) && v >= min && v <= max ? v : null);
const str = (v, max) => (typeof v === 'string' ? cleanText(v).slice(0, max) : '');

/** Fold entries that are dropped into `base`, so the balances stay the same. */
function fold(base, memberId, n) {
  if (!n) return;
  base[memberId] = (Number(base[memberId]) || 0) + n;
}

/** A stored or imported state with malformed entries dropped and the caps applied (dropped entries fold into base). */
export function sanitizeState(raw) {
  const out = emptyState();
  if (!isObj(raw)) return out;
  // (well below the largest exact integer: it goes on counting from here)
  out.rev = smallInt(raw.rev, 0, 1e12) ?? 0;
  if (isObj(raw.base)) {
    for (const [mid, n] of Object.entries(raw.base)) if (ID.test(mid) && Number.isInteger(n) && Math.abs(n) < 1e9) out.base[mid] = n;
  }
  const dates = isObj(raw.completions) ? Object.keys(raw.completions).filter((d) => DATE.test(d) && isObj(raw.completions[d])).sort() : [];
  const cut = dates.length > MAX_DATES ? dates.length - MAX_DATES : 0;
  dates.forEach((date, i) => {
    const day = {};
    for (const [cid, c] of Object.entries(raw.completions[date])) {
      if (!KEY.test(cid) || !isObj(c) || typeof c.memberId !== 'string' || !ID.test(c.memberId)) continue;
      // a skip (#53) earns nothing
      const skip = c.skip === true;
      const points = skip ? 0 : smallInt(c.points, 0, 20);
      const at = isoAt(c.at);
      if (points === null || !at) continue;
      if (i < cut || Object.keys(day).length >= MAX_PER_DATE) { fold(out.base, c.memberId, points); continue; }
      day[cid] = { memberId: c.memberId, points, title: str(c.title, 60), emoji: str(c.emoji, 16), by: BY.includes(c.by) ? c.by : 'admin', at, ...(skip ? { skip } : {}) };
    }
    if (Object.keys(day).length) out.completions[date] = day;
  });
  const entries = (v, ok, max, sign) => {
    const l = (Array.isArray(v) ? v : []).filter(ok).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
    const drop = l.length > max ? l.splice(0, l.length - max) : [];
    for (const e of drop) fold(out.base, e.memberId, sign(e));
    return l;
  };
  out.redemptions = entries(raw.redemptions, (r) => isObj(r) && typeof r.id === 'string' && ID.test(r.id) && typeof r.memberId === 'string'
    && ID.test(r.memberId) && smallInt(r.cost, 0, MAX_DELTA) !== null && isoAt(r.at), MAX_REDEMPTIONS, (r) => -r.cost)
    .map((r) => ({
      id: r.id, rewardId: typeof r.rewardId === 'string' ? r.rewardId.slice(0, 64) : '', memberId: r.memberId,
      title: str(r.title, 60), emoji: str(r.emoji, 16), cost: r.cost, by: r.by === 'phone' || r.by === 'display' ? r.by : 'admin', at: r.at,
      ...askedOf(r.asked),
    }));
  out.adjustments = entries(raw.adjustments, (a) => isObj(a) && typeof a.id === 'string' && ID.test(a.id) && typeof a.memberId === 'string'
    && ID.test(a.memberId) && smallInt(a.delta, -MAX_DELTA, MAX_DELTA) && isoAt(a.at), MAX_ADJUSTMENTS, (a) => a.delta)
    .map((a) => ({ id: a.id, memberId: a.memberId, delta: a.delta, note: str(a.note, MAX_NOTE), at: a.at }));
  if (isObj(raw.marks)) {
    for (const [cid, m] of Object.entries(raw.marks).slice(0, MAX_MARKS)) {
      if (!ID.test(cid) || !isObj(m)) continue;
      const ready = isoAt(m.ready);
      const turn = isObj(m.turn) && typeof m.turn.memberId === 'string' && ID.test(m.turn.memberId) && isoAt(m.turn.at)
        ? { memberId: m.turn.memberId, at: isoAt(m.turn.at) } : null;
      if (ready || turn) out.marks[cid] = { ...(ready ? { ready } : {}), ...(turn ? { turn } : {}) };
    }
  }
  const seen = new Set();
  for (const q of Array.isArray(raw.requests) ? raw.requests : []) {
    if (!isObj(q) || typeof q.id !== 'string' || !ID.test(q.id) || typeof q.memberId !== 'string' || !ID.test(q.memberId)
      || typeof q.rewardId !== 'string' || !ID.test(q.rewardId) || !isoAt(q.at) || seen.has(`${q.memberId}|${q.rewardId}`)) continue;
    seen.add(`${q.memberId}|${q.rewardId}`);
    out.requests.push({ id: q.id, memberId: q.memberId, rewardId: q.rewardId, via: REQUEST_VIA.includes(q.via) ? q.via : 'phone', name: str(q.name, 40), at: q.at });
    if (out.requests.length >= MAX_REQUESTS) break;
  }
  const money = sanitizeMoneyState(raw.money, out.base);
  if (money) out.money = money;
  return out;
}

/** `{ asked }` of a redemption that was asked for from a phone (#53): { via, at, name? }, or {}. */
function askedOf(a) {
  if (!isObj(a) || !REQUEST_VIA.includes(a.via) || !isoAt(a.at)) return {};
  const name = str(a.name, 40);
  return { asked: { via: a.via, at: a.at, ...(name ? { name } : {}) } };
}

/** A request older than REQUEST_DAYS days (by the household's date) is gone. */
const expired = (q, today) => String(q.at).slice(0, 10) < addDays(today, -REQUEST_DAYS);

/**
 * Drop completions of dates before `today − RETENTION_DAYS`, and redemptions / adjustments made before that day,
 * after adding their points to `base`. Totals stay equal. Returns a new state (the same object when nothing went).
 */
export function pruneState(state, today) {
  const cutoff = addDays(today, -RETENTION_DAYS);
  const old = (e) => String(e.at).slice(0, 10) < cutoff;
  const oldDates = Object.keys(state.completions).filter((d) => d < cutoff);
  const marks = state.marks || {};
  const oldMarks = Object.keys(marks).filter((k) => (marks[k].ready ?? '') < cutoff && (marks[k].turn?.at ?? '') < cutoff);
  const requests = state.requests || [];
  const oldRequests = requests.some((q) => expired(q, today));
  const base = { ...state.base };
  const money = pruneMoney(state.money, base, cutoff, today);
  if (!oldDates.length && !oldMarks.length && !oldRequests && money === state.money && !state.redemptions.some(old) && !state.adjustments.some(old)) return state;
  const completions = { ...state.completions };
  for (const d of oldDates) {
    for (const c of Object.values(completions[d])) fold(base, c.memberId, c.points);
    delete completions[d];
  }
  for (const r of state.redemptions) if (old(r)) fold(base, r.memberId, -r.cost);
  for (const a of state.adjustments) if (old(a)) fold(base, a.memberId, a.delta);
  return {
    ...state, base, completions,
    marks: Object.fromEntries(Object.entries(marks).filter(([k]) => !oldMarks.includes(k))),
    redemptions: state.redemptions.filter((r) => !old(r)),
    adjustments: state.adjustments.filter((a) => !old(a)),
    requests: requests.filter((q) => !expired(q, today)),
    ...(money ? { money } : {}),
  };
}

/** Keep the newest `max` entries of a list, folding the others into base. */
function capped(list, max, base, sign) {
  if (list.length <= max) return list;
  for (const e of list.slice(0, list.length - max)) fold(base, e.memberId, sign(e));
  return list.slice(list.length - max);
}

/**
 * `state` with entry `entry` at `date`/`key` (null: removed; `was` is the entry it replaces), and the write for a
 * store that keeps rows (Marco Cloud): { date, key, entry, was }.
 */
function withEntry(state, date, key, entry, was = null) {
  const nextDay = { ...(state.completions[date] || {}) };
  if (entry) nextDay[key] = entry;
  else delete nextDay[key];
  const completions = { ...state.completions, [date]: nextDay };
  if (!Object.keys(nextDay).length) delete completions[date];
  return { state: { ...state, rev: state.rev + 1, completions }, writes: [{ date, key, entry, was }] };
}

/** A completion (or a skip) of `chore` by `member`: a copy of its stars (kids only), title and emoji. */
const entryOf = (chore, member, by, at, skip = false) => ({
  memberId: member.id, points: member.kid && !skip ? chore.points : 0, title: chore.title, emoji: chore.emoji,
  by: BY.includes(by) ? by : 'admin', at, ...(skip ? { skip: true } : {}),
});

/**
 * Tick or untick a routine on `date`, or a chore today (`today`, the day in the household's zone). The completion
 * keeps a copy of the points (kids only; adults earn none), title and emoji, so editing the routine later never
 * rewrites history. Idempotent.
 * Chores (#53): a turn is done by whoever's turn it is, or by `memberId` when given (someone else did it this time;
 * the turn then goes on from them); up for grabs needs `memberId` (who did it) and stays with the first one: another
 * kid gets 'taken', and only that person (or the admin) unticks it. A chore that comes back after it is done can be
 * done again once it is back; unticking takes back the last time of that day.
 * `writes` lists what changed for a store that keeps rows.
 * @returns {{ state, changed: boolean, chore, member, writes } | { error: 'unknown_chore' | 'not_today' | 'unknown_member' | 'taken' | 'too_many' }}
 */
export function applyToggle(family, state, { choreId, date, done, by = 'admin', at, memberId = null, today = date }) {
  const chore = family.chores.find((c) => c.id === choreId && c.enabled);
  if (!chore) return { error: 'unknown_chore' };
  const asked = typeof memberId === 'string' && memberId ? memberId : null;
  if (kindOf(chore) !== 'own') return toggleChore(family, state, chore, { date, today, done: Boolean(done), by, at, asked });
  if (chore.days.length && !chore.days.includes(dayOfWeek(date))) return { error: 'not_today' };
  const member = family.members.find((m) => m.id === chore.memberId);
  if (!member) return { error: 'unknown_member' };
  const day = state.completions[date] || {};
  // a completion of the person the routine had before does not count (ticking replaces it), nor does a skip
  if (doneBy(day, chore) === Boolean(done)) return { state, changed: false, chore, member, writes: [] };
  if (!done && day[choreId]?.skip) return { state, changed: false, chore, member, writes: [] };
  const r = withEntry(state, date, choreId, done ? entryOf(chore, member, by, at) : null, day[choreId] ?? null);
  return { ...r, changed: true, chore, member };
}

function toggleChore(family, state, chore, { date, today, done, by, at, asked }) {
  const kind = kindOf(chore);
  const ids = chore.memberIds || [chore.memberId];
  if (asked && !ids.includes(asked)) return { error: 'unknown_member' };
  const admin = by === 'admin';
  const memberOf = (id) => family.members.find((m) => m.id === id) ?? null;
  if (!done) {
    // the last time it was done that day (a skip is undone with applyChore)
    const e = entriesOf(state, chore.id).filter((x) => x.date === date && !x.skip).at(-1);
    const member = memberOf(e?.memberId ?? asked ?? chore.memberId);
    if (!member) return { error: 'unknown_member' };
    if (!e) return { state, changed: false, chore, member, writes: [] };
    // done by someone else: only that person or the admin unticks it (up for grabs: say who you are)
    if (!admin && ((asked && asked !== e.memberId) || (kind === 'grabs' && !asked))) return { error: 'taken' };
    return { ...withEntry(state, e.date, e.key, null, e), changed: true, chore, member };
  }
  if (date !== today) return { error: 'not_today' };
  let st = state;
  const writes = [];
  let place = chorePlace(chore, st, { today, now: at });
  if (!place) return { error: 'not_today' };
  if (!place.open) {
    const e = place.entry;
    if (!e.skip) {
      if (!asked || asked === e.memberId) {
        const member = memberOf(e.memberId);
        return member ? { state, changed: false, chore, member, writes: [] } : { error: 'unknown_member' };
      }
      // done by someone else: only the admin moves it (a turn given to whoever really did it)
      if (!admin) return { error: 'taken' };
    }
    // a skip, or a move: what was there goes, and it is done again
    const r = withEntry(st, e.date, e.key, null, e);
    st = r.state;
    writes.push(...r.writes);
    place = chorePlace(chore, st, { today, now: at });
    if (!place?.open) return { error: 'not_today' };
  }
  const member = memberOf(asked ?? (kind === 'grabs' ? null : place.turn));
  if (!member) return { error: 'unknown_member' };
  const key = freeKey(st.completions[today], chore.id);
  if (!key) return { error: 'too_many' };
  const r = withEntry(st, today, key, entryOf(chore, member, by, at));
  return { state: r.state, writes: [...writes, ...r.writes], changed: true, chore, member };
}

/** What a parent can do to a routine or chore from the admin (applyChore). */
export const CHORE_ACTIONS = Object.freeze(['skip', 'unskip', 'turn', 'ready']);

/**
 * A parent's change (#53), from the admin. 'skip' / 'unskip': a routine on `date`, a chore today. A skip earns
 * nothing, counts for nobody, and closes the chore like done (a turn moves on, a chore that comes back after it is done
 * comes back as after a completion). 'turn': the turn of a 'turns' chore goes to `memberId` (until it is next done or
 * skipped; when today's is done, the next one). 'ready': a chore that waits for a parent is back.
 * `writes` as in applyToggle; `mark` ({ choreId, ready?, turn? }) when state.marks changed.
 * @returns {{ state, changed: boolean, chore, writes, mark? } | { error: 'unknown_chore' | 'bad_action' | 'not_today' | 'unknown_member' | 'done' | 'too_many' }}
 */
export function applyChore(family, state, { choreId, action, date, today = date, at, memberId = null }) {
  const chore = family.chores.find((c) => c.id === choreId && c.enabled);
  if (!chore) return { error: 'unknown_chore' };
  const kind = kindOf(chore);
  const unchanged = { state, changed: false, chore, writes: [] };
  if (action === 'turn' || action === 'ready') {
    const ok = action === 'turn' ? kind === 'turns' && chore.memberIds.includes(memberId) : chore.repeat === 'done' && chore.ready === 'parent';
    if (!ok) return { error: 'bad_action' };
    const place = chorePlace(chore, state, { today, now: at });
    if (action === 'ready' ? place?.open : place?.open && place.turn === memberId) return unchanged;
    const cur = state.marks?.[choreId] || {};
    const mark = action === 'turn' ? { ...cur, turn: { memberId, at } } : { ...cur, ready: at };
    return { state: { ...state, rev: state.rev + 1, marks: { ...state.marks, [choreId]: mark } }, changed: true, chore, writes: [], mark: { choreId, ...mark } };
  }
  if (action !== 'skip' && action !== 'unskip') return { error: 'bad_action' };
  if (kind === 'own') {
    if (chore.days.length && !chore.days.includes(dayOfWeek(date))) return { error: 'not_today' };
    const cur = state.completions[date]?.[choreId] ?? null;
    if (action === 'unskip') return cur?.skip ? { ...withEntry(state, date, choreId, null, cur), changed: true, chore } : unchanged;
    if (cur?.skip) return unchanged;
    if (doneBy(state.completions[date], chore)) return { error: 'done' };
    const member = family.members.find((m) => m.id === chore.memberId);
    if (!member) return { error: 'unknown_member' };
    return { ...withEntry(state, date, choreId, entryOf(chore, member, 'admin', at, true), cur), changed: true, chore };
  }
  if (date !== today) return { error: 'not_today' };
  const place = chorePlace(chore, state, { today, now: at });
  if (action === 'unskip') {
    const e = place && !place.open && place.entry.skip ? place.entry : null;
    return e ? { ...withEntry(state, e.date, e.key, null, e), changed: true, chore } : unchanged;
  }
  if (!place) return { error: 'not_today' };
  if (!place.open) return place.entry.skip ? unchanged : { error: 'done' };
  const member = family.members.find((m) => m.id === place.turn);
  if (!member) return { error: 'unknown_member' };
  const key = freeKey(state.completions[today], chore.id);
  if (!key) return { error: 'too_many' };
  return { ...withEntry(state, today, key, entryOf(chore, member, 'admin', at, true)), changed: true, chore };
}

/**
 * Redeem a reward for a kid. `force` (admin only) allows going below zero.
 * @returns {{ state, entry, member } | { error: 'unknown_reward' | 'unknown_member' | 'not_kid' | 'not_enough' }}
 */
export function applyRedeem(family, state, { rewardId, memberId, by = 'admin', at, id = newId('rd_'), force = false, asked = null }) {
  const reward = family.rewards.find((w) => w.id === rewardId);
  if (!reward) return { error: 'unknown_reward' };
  const member = family.members.find((m) => m.id === memberId);
  if (!member) return { error: 'unknown_member' };
  if (!member.kid) return { error: 'not_kid' };
  if (!force && (pointsOf(family, state)[member.id] || 0) < reward.cost) return { error: 'not_enough' };
  const entry = {
    id, rewardId: reward.id, memberId: member.id, title: reward.title, emoji: reward.emoji, cost: reward.cost, by: by === 'phone' || by === 'display' ? by : 'admin', at,
    ...askedOf(asked),
  };
  const base = { ...state.base };
  const redemptions = capped([...state.redemptions, entry], MAX_REDEMPTIONS, base, (r) => -r.cost);
  // a request for the same reward by the same kid is answered by this (#53): it never redeems a second time
  const requests = (state.requests || []).filter((q) => !(q.memberId === member.id && q.rewardId === reward.id));
  return { state: { ...state, rev: state.rev + 1, base, redemptions, requests }, entry, member, reward };
}

// ---------------------------------------------------------------- goals and requests (#53)

/** The requests still waiting: not expired, of a reward that is still there, by someone who is still a kid. */
export function liveRequests(family, state, today) {
  const kids = new Set(family.members.filter((m) => m.kid).map((m) => m.id));
  const rewards = new Set(family.rewards.map((w) => w.id));
  return (state.requests || []).filter((q) => kids.has(q.memberId) && rewards.has(q.rewardId) && !expired(q, today));
}

/**
 * A kid asks for a reward (from their own page, `via` 'member', or the family page, 'phone'): only with enough stars
 * now, nothing is taken yet. Asking again for the same one is the same request (`changed` false).
 * @returns {{ state, request, changed, member, reward } | { error: 'unknown_reward' | 'unknown_member' | 'not_kid' | 'not_enough' | 'too_many_requests' }}
 */
export function applyAsk(family, state, { memberId, rewardId, via = 'phone', name = '', at, today, id = newId('rq_') }) {
  const reward = family.rewards.find((w) => w.id === rewardId);
  if (!reward) return { error: 'unknown_reward' };
  const member = family.members.find((m) => m.id === memberId);
  if (!member) return { error: 'unknown_member' };
  if (!member.kid) return { error: 'not_kid' };
  const live = liveRequests(family, state, today);
  const same = live.find((q) => q.memberId === member.id && q.rewardId === reward.id);
  if (same) return { state, request: same, changed: false, member, reward };
  if ((pointsOf(family, state)[member.id] || 0) < reward.cost) return { error: 'not_enough' };
  if (live.length >= MAX_REQUESTS) return { error: 'too_many_requests' };
  const request = { id, memberId: member.id, rewardId: reward.id, via: REQUEST_VIA.includes(via) ? via : 'phone', name: typeof name === 'string' ? cleanText(name).slice(0, 40) : '', at };
  return { state: { ...state, rev: state.rev + 1, requests: [...live, request] }, request, changed: true, member, reward };
}

/**
 * A grown-up answers a request: `approve` redeems it (the stars come off now, never below zero: not enough stars
 * leaves the request as it is), else it goes with nothing changed. `by` who approved ('admin' or 'phone', the family
 * page). A request already answered is 'not_found', so a second tap on Approve never redeems twice.
 * `memberId` (optional): only a request of this kid (a kid's own page cancelling theirs).
 * @returns {{ state, request, entry?, member?, reward? } | { error: 'not_found' | 'not_enough' | 'unknown_reward' | 'unknown_member' | 'not_kid' }}
 */
export function applyAnswer(family, state, { id, approve, by = 'admin', at, today, memberId = null, rid = newId('rd_') }) {
  const request = liveRequests(family, state, today).find((q) => q.id === id && (!memberId || q.memberId === memberId));
  if (!request) return { error: 'not_found' };
  if (!approve) return { state: { ...state, rev: state.rev + 1, requests: state.requests.filter((q) => q.id !== request.id) }, request };
  const r = applyRedeem(family, state, {
    rewardId: request.rewardId, memberId: request.memberId, by: by === 'phone' ? 'phone' : 'admin', at, id: rid,
    asked: { via: request.via, at: request.at, name: request.name },
  });
  if (r.error) return r;
  return { ...r, request };
}

/**
 * A goal for a kid (#53): `rewardId` one of the rewards, or null (no goal).
 * @returns {{ memberId, rewardId: string | null, member } | { error: 'unknown_member' | 'not_kid' | 'unknown_reward' }}
 */
export function checkGoal(family, { memberId, rewardId }) {
  const member = family.members.find((m) => m.id === memberId);
  if (!member) return { error: 'unknown_member' };
  if (!member.kid) return { error: 'not_kid' };
  if (rewardId === null || rewardId === undefined || rewardId === '') return { memberId: member.id, rewardId: null, member };
  if (typeof rewardId !== 'string' || !family.rewards.some((w) => w.id === rewardId)) return { error: 'unknown_reward' };
  return { memberId: member.id, rewardId, member };
}

/** The goal of a kid as the screens and phones see it: { id, title, emoji, cost, missing }, or null. */
export function goalView(family, member, points) {
  const w = member?.kid && member.goal ? family.rewards.find((x) => x.id === member.goal) : null;
  if (!w) return null;
  return { id: w.id, title: w.title, emoji: w.emoji, cost: w.cost, missing: Math.max(0, w.cost - Math.max(0, points || 0)) };
}

/**
 * Add or take stars by hand (admin).
 * @returns {{ state, entry, member } | { error: 'unknown_member' | 'not_kid' | 'bad_delta' }}
 */
export function applyAdjust(family, state, { memberId, delta, note = '', at, id = newId('ad_') }) {
  const member = family.members.find((m) => m.id === memberId);
  if (!member) return { error: 'unknown_member' };
  if (!member.kid) return { error: 'not_kid' };
  const n = typeof delta === 'string' && delta.trim() ? Number(delta) : delta;
  if (!Number.isInteger(n) || n === 0 || Math.abs(n) > MAX_DELTA) return { error: 'bad_delta' };
  const entry = { id, memberId: member.id, delta: n, note: typeof note === 'string' ? cleanText(note).trim().slice(0, MAX_NOTE) : '', at };
  const base = { ...state.base };
  const adjustments = capped([...state.adjustments, entry], MAX_ADJUSTMENTS, base, (a) => a.delta);
  return { state: { ...state, rev: state.rev + 1, base, adjustments }, entry, member };
}

/**
 * Undo a redemption (the stars come back) or an adjustment.
 * @returns {{ state, entry } | { error: 'not_found' }}
 */
export function undoEntry(state, { kind, id }) {
  const key = kind === 'redemption' ? 'redemptions' : kind === 'adjustment' ? 'adjustments' : null;
  const entry = key && state[key].find((e) => e.id === id);
  if (!entry) return { error: 'not_found' };
  return { state: { ...state, rev: state.rev + 1, [key]: state[key].filter((e) => e.id !== id) }, entry };
}

// ---------------------------------------------------------------- projections

/** 'L' for "Lucía", 'MJ' for "María José": first letters of the first two words, upper case. */
export function initials(name) {
  return String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2)
    .map((w) => Array.from(w)[0].toLocaleUpperCase()).join('');
}

/**
 * The next reward of each kid: their goal when they have one (#53, `goal: true`), else the cheapest one they cannot
 * afford yet, else the most expensive they can. { [memberId]: { title, emoji, cost, missing, goal? } }
 */
export function nextRewards(family, points) {
  const out = {};
  const byCost = [...family.rewards].sort((a, b) => a.cost - b.cost);
  if (!byCost.length) return out;
  for (const [mid, raw] of Object.entries(points)) {
    const p = Math.max(0, raw);
    const goal = family.members.find((m) => m.id === mid)?.goal;
    const g = goal ? byCost.find((x) => x.id === goal) : null;
    const w = g || byCost.find((x) => x.cost > p) || byCost[byCost.length - 1];
    out[mid] = { title: w.title, emoji: w.emoji, cost: w.cost, missing: Math.max(0, w.cost - p), ...(g ? { goal: true } : {}) };
  }
  return out;
}

/** A routine of the day as the screens list it. */
const routineRow = (c, day, member, showPoints) => ({
  id: c.id, memberId: c.memberId, title: c.title, emoji: c.emoji, slot: c.slot,
  points: showPoints && member?.kid ? c.points : 0, done: doneBy(day, c),
});

/** What the screens hear of a chore that is not open: when it comes back, or that it waits for a parent. */
const backOf = (place) => ({ ...(place.readyAt ? { readyAt: place.readyAt } : {}), ...(place.waiting ? { waiting: true } : {}) });

/**
 * A chore of the day (#53, choresOn) as the screens list it, in the column of whose it is: `kind` (not a routine: no
 * time of day), `next` whose turn comes after (turns), `late` from an earlier day, `due` the time it is late after
 * today (the screen compares, it knows the time).
 */
const choreRow = ({ c, place }, member, showPoints, today) => ({
  id: c.id, memberId: place.turn, title: c.title, emoji: c.emoji, slot: 'any',
  points: showPoints && member?.kid ? c.points : 0, done: !place.open,
  kind: kindOf(c),
  ...(kindOf(c) === 'turns' ? { next: place.next } : {}),
  ...(place.late ? { late: true } : {}),
  ...(place.open && c.due && place.since === today ? { due: c.due } : {}),
  ...backOf(place),
});

/**
 * The routines and chores of the day for the members in `ids` (null = everyone), skipped ones left out: routines by
 * member and time of day, then the chores by member.
 */
function dayRows(fam, state, clock, ids, showPoints, member) {
  const day = state.completions[clock.today] || {};
  return [
    ...choresForDay(fam, clock.today, ids).filter((c) => !skipped(day, c)).map((c) => routineRow(c, day, member(c.memberId), showPoints)),
    ...choresOn(fam, state, clock, ids).filter((x) => !x.place.entry?.skip).map((x) => choreRow(x, member(x.place.turn), showPoints, clock.today)),
  ];
}

/**
 * The routines and chores skipped today (#53), for the screens' "Skipped" filter: as dayRows lists them, with
 * `skip: true`, not done and no stars.
 */
function skippedRows(fam, state, clock, ids, member) {
  const day = state.completions[clock.today] || {};
  return [
    ...choresForDay(fam, clock.today, ids).filter((c) => skipped(day, c)).map((c) => ({ ...routineRow(c, day, member(c.memberId), false), done: false, skip: true })),
    ...choresOn(fam, state, clock, ids).filter((x) => x.place.entry?.skip)
      .map((x) => ({ ...choreRow(x, member(x.place.turn), false, clock.today), done: false, skip: true })),
  ];
}

/**
 * The up for grabs rows of the day: who may do it (of the people in `memberIds`, null = everyone), and who did it.
 * Stars are those of a kid; `showPoints` false hides them.
 */
function grabRows(fam, state, clock, memberIds, showPoints) {
  const only = memberIds ? new Set(memberIds) : null;
  return choresOn(fam, state, clock, memberIds, true).filter((x) => !x.place.entry?.skip).map(({ c, place }) => ({
    id: c.id, title: c.title, emoji: c.emoji, slot: 'any', points: showPoints ? c.points : 0,
    memberIds: c.memberIds.filter((m) => !only || only.has(m)), done: !place.open, doneBy: place.open ? null : place.entry.memberId,
    ...backOf(place),
  }));
}

/** The first time a chore of `rows` comes back (the screen asks for its data again then), or null. */
const refreshOf = (rows) => rows.map((r) => r.readyAt).filter(Boolean).sort()[0] ?? null;

/**
 * FamilyDisplayState for one screen. `private` = the screen's privacy mode is on: with family.privacy 'initials'
 * names become initials and stars, rewards, touch and the QR go; with 'hide' routines and members go too
 * (`hidden`). Meals always stay. `qrUrl` = the family link, or null; it is only passed on by a kids layout.
 */
/** `edit` when this screen may change meals by touch, with the ones Mealie decides (`fixed`: "YYYY-MM-DD|slot"). */
function mealEdits(fam, screen, overlay, priv, start) {
  // (core/touchCore.js touchMore, written out: the phone pages load this file and not the canvas)
  if (priv || screen?.screen?.touch !== true || screen.screen.touchMore?.meals !== true) return {};
  const fixed = Array.from({ length: 7 }, (_, i) => addDays(start, i)).flatMap((d) => fam.meals.slots.filter((s) => mealIsExternal(overlay, d, s)).map((s) => `${d}|${s}`));
  return { edit: true, ...(fixed.length ? { fixed } : {}) };
}

/**
 * `photoUrl(id)` turns a member's photo id into the address the screen loads (default /media/avatars/<id>; the
 * server can answer null when the file is gone, Marco Cloud gives a signed address). Not called in privacy mode.
 */
/**
 * `mealOverlay`: meals from Mealie for mealsForDate(); `mealPhotoUrl(photo)` the address of a dinner's photo (default
 * /media/mealie/<id>?v=<key>). The photo stays away while the screen is private with "hide photos".
 */
export function displayFamily(cfg, screen, state, { today, hhmm = '00:00', at = null, private: priv = false, qrUrl = null, generatedAt = null, photoUrl = photoPath, mealOverlay = null, mealPhotoUrl = mealiePhotoPath, money = null }) {
  const clock = { today, now: at ?? generatedAt ?? new Date().toISOString() };
  const fam = cfg.family;
  const sf = screen.family || defaultScreenFamily();
  const hidden = Boolean(priv && fam.privacy === 'hide');
  const showPoints = Boolean(fam.showPoints && !priv);
  const shown = fam.members.filter((m) => !sf.memberIds || sf.memberIds.includes(m.id));
  if (sf.memberIds) shown.sort((a, b) => sf.memberIds.indexOf(a.id) - sf.memberIds.indexOf(b.id));
  const ids = shown.map((m) => m.id);
  const progress = todayProgress(fam, state, clock, ids);
  const points = pointsOf(fam, state);
  const byId = new Map(shown.map((m) => [m.id, m]));
  const order = new Map(ids.map((x, i) => [x, i]));
  const chores = hidden ? [] : dayRows(fam, state, clock, ids, showPoints, (id) => byId.get(id))
    .sort((a, b) => order.get(a.memberId) - order.get(b.memberId));
  // up for grabs (#53): only when there are some and the screen shows them, so screens without them get what they
  // always got
  const grabs = hidden || sf.grabs === false ? [] : grabRows(fam, state, clock, ids, showPoints);
  const refreshAt = refreshOf([...chores, ...grabs]);
  // skipped today (#53): only when there are some, for the screen's filter
  const skippedToday = hidden ? [] : skippedRows(fam, state, clock, ids, (id) => byId.get(id))
    .filter((r) => byId.has(r.memberId)).sort((a, b) => order.get(a.memberId) - order.get(b.memberId));
  const members = hidden ? [] : shown.map((m) => ({
    id: m.id, name: priv ? initials(m.name) : m.name, initials: initials(m.name), color: m.color, avatar: m.avatar, kid: m.kid,
    // a photo says more than a name: in privacy mode the emoji stays and the photo goes (the photo address answers
    // 404 for a private screen too, routes/family.js)
    photo: priv || !m.photo ? null : photoUrl(m.photo) ?? null,
    // the Familia layout puts the avatar on this person's calendar events
    calendarId: m.calendarId ?? null,
    points: showPoints && m.kid ? Math.max(0, points[m.id] || 0) : null,
    done: progress[m.id].done, total: progress[m.id].total,
    // the reward this kid saves for (#53), only with stars shown
    ...(showPoints && goalView(fam, m, points[m.id]) ? { goal: goalView(fam, m, points[m.id]) } : {}),
  }));
  // rewards asked for from a phone and waiting for a grown-up (#53): which kid, which reward
  const asked = showPoints && !hidden ? liveRequests(fam, state, today).filter((q) => byId.has(q.memberId)).map((q) => ({ memberId: q.memberId, rewardId: q.rewardId })) : [];
  const weekStart = Number.isInteger(screen.calendar?.weekStart) ? screen.calendar.weekStart : 1;
  const kidsShown = Object.fromEntries(Object.entries(points).filter(([mid]) => byId.has(mid)));
  const rewards = showPoints && !hidden ? nextRewards(fam, kidsShown) : {};
  return {
    today,
    slotNow: slotAt(hhmm),
    rev: state.rev,
    private: Boolean(priv),
    hidden,
    showPoints,
    // ticking follows the screen's Touch screen switch too (#51)
    touch: Boolean((sf.touch || screen?.screen?.touch === true) && !priv),
    qrUrl: fam.enabled && sf.showQr !== false && !priv && showsFamilyQr(screen) ? qrUrl : null,
    members,
    chores,
    ...(grabs.length ? { grabs } : {}),
    ...(skippedToday.length ? { skipped: skippedToday } : {}),
    // when a chore comes back: the screen asks for its data again then
    ...(refreshAt ? { refreshAt } : {}),
    meals: fam.meals.enabled
      ? { slots: [...fam.meals.slots], ...mealEdits(fam, screen, mealOverlay, priv, weekStartOf(today, weekStart)), days: mealsWeekView(fam.meals, weekStartOf(today, weekStart), mealOverlay, priv && screen.privacy?.hidePhotos ? null : mealPhotoUrl) }
      : null,
    ...(Object.keys(rewards).length ? { nextReward: rewards } : {}),
    // every reward (#53, the Rewards card's "All rewards"), and whether a kid may redeem one here: only with stars
    // shown, touch on and the parents' setting on
    ...(showPoints && !hidden && fam.rewards.length ? { rewards: fam.rewards.map(({ id: rid, title, emoji, cost }) => ({ id: rid, title, emoji, cost })) } : {}),
    ...(showPoints && !hidden && fam.allowRedeemOnScreen === true && (sf.touch || screen?.screen?.touch === true) && fam.rewards.length ? { redeem: true } : {}),
    ...(asked.length ? { asked } : {}),
    // pocket money (#82): only what the screen's cards show (`money`: houseCore.js moneyCards), never while private
    ...(money && moneyOn(fam) && !priv && !hidden
      ? { money: moneyRows(fam, state, today, shown, money) } : {}),
    generatedAt,
  };
}

/**
 * { currency, kids: { [memberId]: MoneyView } } of the kids among `members` that `cards` (houseCore.js moneyCards) show, each
 * with the next allowance and the movements only when a card of theirs has them.
 */
function moneyRows(fam, state, today, members, cards = [{ memberIds: null, next: true, last: false }]) {
  const kids = {};
  for (const m of members) {
    const own = m.kid ? cards.filter((c) => !c.memberIds || c.memberIds.includes(m.id)) : [];
    if (!own.length) continue;
    const { next, ...view } = moneyView(fam, state, m.id, today, own.some((c) => c.last) ? 5 : 0);
    kids[m.id] = { ...view, ...(next && own.some((c) => c.next) ? { next } : {}) };
  }
  return { currency: fam.money.currency, kids };
}

/**
 * MemberState.money (#82): what a kid's own phone page shows of their money, or null. `rate` and `asked` only while
 * stars can be turned into money.
 */
export function memberMoney(cfg, state, memberId, { today }) {
  const fam = cfg.family;
  const m = fam?.enabled && moneyOn(fam) && typeof memberId === 'string' ? fam.members.find((x) => x.id === memberId && x.kid) : null;
  if (!m) return null;
  const q = liveMoneyRequests(fam, state, today).find((x) => x.memberId === m.id);
  return {
    memberId: m.id, currency: fam.money.currency, ...moneyView(fam, state, m.id, today, 10),
    ...(fam.money.rate && fam.showPoints ? { rate: { ...fam.money.rate } } : {}),
    ...(q ? { asked: { id: q.id, stars: q.stars, at: q.at } } : {}),
  };
}

/**
 * FamilyPhoneState: what the family page (/f/<key>) needs and nothing else (no calendars, screens or config).
 * `photoUrl` and `mealOverlay` as in displayFamily().
 */
export function phoneFamily(cfg, state, { today, hhmm = '00:00', at = null, lang = 'en', photoUrl = photoPath, mealOverlay = null }) {
  const fam = cfg.family;
  const clock = { today, now: at ?? new Date().toISOString() };
  const grabs = grabRows(fam, state, clock, null, fam.showPoints);
  const progress = todayProgress(fam, state, clock);
  const points = pointsOf(fam, state);
  const byId = new Map(fam.members.map((m) => [m.id, m]));
  const chores = dayRows(fam, state, clock, null, fam.showPoints, (id) => byId.get(id));
  const refreshAt = refreshOf([...chores, ...grabs]);
  return {
    today,
    slotNow: slotAt(hhmm),
    lang,
    rev: state.rev,
    showPoints: fam.showPoints,
    allowRedeem: fam.allowRedeemFromPhone,
    // #53: a kid may ask for a reward (with stars shown); approving and declining here only when this page may redeem
    allowRequests: Boolean(fam.showPoints && fam.allowRewardRequests !== false),
    canApprove: Boolean(fam.showPoints && fam.allowRedeemFromPhone),
    members: fam.members.map((m) => ({
      id: m.id, name: m.name, color: m.color, avatar: m.avatar, photo: m.photo ? photoUrl(m.photo) ?? null : null, kid: m.kid,
      points: fam.showPoints && m.kid ? Math.max(0, points[m.id] || 0) : null,
      done: progress[m.id].done, total: progress[m.id].total,
      ...(fam.showPoints && goalView(fam, m, points[m.id]) ? { goal: goalView(fam, m, points[m.id]) } : {}),
    })),
    requests: fam.showPoints ? liveRequests(fam, state, today).map(requestRow) : [],
    chores,
    ...(grabs.length ? { grabs } : {}),
    ...(refreshAt ? { refreshAt } : {}),
    rewards: fam.rewards.map(({ id: rid, title, emoji, cost }) => ({ id: rid, title, emoji, cost })),
    meals: fam.meals.enabled ? { slots: [...fam.meals.slots], today: mealsForDate(fam.meals, today, mealOverlay) } : null,
    // pocket money (#82), only when the parents put it on this page
    ...(moneyOn(fam) && fam.money.onFamilyPage ? { money: moneyRows(fam, state, today, fam.members) } : {}),
  };
}

/**
 * The state part of FamilyAdminState: raw balances (may be below zero), today's progress, the last 14 days of
 * completions and the last 50 redemptions and adjustments, newest first.
 */
export function adminFamily(family, state, { today, at = null }) {
  const clock = { today, now: at ?? new Date().toISOString() };
  const from = addDays(today, -13);
  const completions = [];
  for (const date of Object.keys(state.completions).filter((d) => d >= from && d <= today)) {
    for (const [key, c] of Object.entries(state.completions[date])) {
      completions.push({
        date, choreId: choreOfKey(key) ?? key, memberId: c.memberId, title: c.title, emoji: c.emoji, points: c.points, by: c.by, at: c.at,
        ...(c.skip ? { skip: true } : {}),
      });
    }
  }
  completions.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  const last = (l) => l.slice(-50).reverse();
  // where each chore stands today (#53), only when there are some
  const chores = {};
  for (const c of family.chores) {
    const place = chorePlace(c, state, clock);
    if (!place) continue;
    chores[c.id] = {
      open: place.open, turn: place.turn, next: place.next,
      ...(place.late ? { late: true } : {}), ...(place.entry?.skip ? { skip: true } : {}), ...backOf(place),
    };
  }
  return {
    today,
    rev: state.rev,
    points: pointsOf(family, state),
    progress: todayProgress(family, state, clock),
    // rewards asked for from a phone (#53), oldest first
    requests: liveRequests(family, state, today).map(requestRow),
    completions,
    redemptions: last(state.redemptions),
    adjustments: last(state.adjustments),
    ...(Object.keys(chores).length ? { chores } : {}),
    ...(moneyOn(family) ? {
      money: {
        balances: moneyOf(family, state),
        entries: (state.money?.entries || []).slice(-60).reverse(),
        requests: liveMoneyRequests(family, state, today),
        next: Object.fromEntries(Object.entries(moneyRows(family, state, today, family.members).kids).filter(([, v]) => v.next).map(([k, v]) => [k, v.next])),
      },
    } : {}),
  };
}

/**
 * MemberState.stars (#53): what a kid's own phone page (/my) shows of their stars, for a person linked to a kid while
 * the family and its stars are on; null otherwise. `asked`: their requests waiting for a grown-up.
 */
export function memberStars(cfg, state, memberId, { today }) {
  const fam = cfg.family;
  const m = fam?.enabled && fam.showPoints && typeof memberId === 'string' ? fam.members.find((x) => x.id === memberId && x.kid) : null;
  if (!m) return null;
  return {
    memberId: m.id,
    points: Math.max(0, pointsOf(fam, state)[m.id] || 0),
    goal: m.goal ?? null,
    rewards: fam.rewards.map(({ id: rid, title, emoji, cost }) => ({ id: rid, title, emoji, cost })),
    asked: liveRequests(fam, state, today).filter((q) => q.memberId === m.id).map((q) => ({ id: q.id, rewardId: q.rewardId, at: q.at })),
    canAsk: fam.allowRewardRequests !== false,
  };
}

/** A request as the family page and the admin list it. */
const requestRow = (q) => ({ id: q.id, memberId: q.memberId, rewardId: q.rewardId, via: q.via, ...(q.name ? { name: q.name } : {}), at: q.at });

/** HH:MM of a zoned-parts object ({ h, mi }). */
export const hhmmOf = (p) => `${pad(p.h)}:${pad(p.mi)}`;
