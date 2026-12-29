// The small household cards of a Personalizado screen (Wifi de invitados, Basura, Nota, Turnos, Horario del cole): what
// one screen gets for the ones it shows now, in a single answer (GET /api/display/house). The Luna card needs nothing
// but its side of the world (canvasCore projectCanvas). Pure: the caller brings the saved passwords, the notes and the
// calendar events (houseSources says which), so Marco Cloud answers the same way.
import { canvasCards, conditionHidden, scheduleOn } from './canvasCore.js';
import { BIN_DAYS_AHEAD, binDates, binSources } from './binsCore.js';
import { addDays } from './lib/tz.js';
import { displayNote } from './notesCore.js';
import { shiftsAnswer } from './shiftsCore.js';
import { holidaySources, timetableAnswer } from './timetableCore.js';
import { wifiAnswer } from './wifiCore.js';

/** The kinds this answer feeds. */
export const HOUSE_KINDS = ['wifi', 'bins', 'note', 'family.shifts', 'family.timetable'];
/** Days of shifts and of holidays sent: from the Monday of last week. */
export const HOUSE_DAYS = 35;
const mondayOf = (d) => addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7));

/**
 * What the "Paga" cards of a screen show (#82), so it gets those amounts and no others: { memberIds: null (every kid)
 * | string[], last }, or null without such a card. A card that waits for its schedule counts: it may show any minute.
 */
export function moneyCards(screen) {
  if (screen?.layout?.preset !== 'canvas') return null;
  const cards = canvasCards(screen.canvas?.items).filter((it) => it.kind === 'family.money' && !it.hidden);
  if (!cards.length) return null;
  const ids = cards.map((it) => it.props?.memberIds ?? null);
  return { memberIds: ids.includes(null) ? null : [...new Set(ids.flat())], last: cards.some((it) => it.props?.showLast === true) };
}

/**
 * The household cards a screen shows now: not hidden by hand, by their schedule or by their condition (`hidden`: a Set
 * of ids the server worked out; without it only a private screen's conditions count). Shifts, the timetable and notes
 * stay away from a private screen.
 */
export function houseCards(screen, { now = new Date(), tz = 'UTC', hidden = null, isPrivate = false } = {}) {
  if (screen?.layout?.preset !== 'canvas') return [];
  const off = hidden ?? conditionHidden(screen, { isPrivate });
  return canvasCards(screen.canvas?.items).filter((it) => HOUSE_KINDS.includes(it.kind) && !it.hidden && !off.has(it.id) && scheduleOn(it, now, tz)
    && !(isPrivate && it.kind !== 'wifi' && it.kind !== 'bins'));
}

/** What `kinds` read from the calendars: { from, days, ids } (ids [] = every calendar), or null when nothing. */
export function houseSources(cfg, kinds, today) {
  const a = kinds.has('bins') ? binSources(cfg.bins) : null;
  const b = kinds.has('family.timetable') ? holidaySources(cfg.family?.timetable) : null;
  if (!a && !b) return null;
  return { from: addDays(mondayOf(today), -7), days: BIN_DAYS_AHEAD + 14, ids: a && !a.length ? [] : [...new Set([...(a ?? []), ...(b ?? [])])] };
}

/**
 * The answer: { today, wifi?, bins?, notes?, shifts?, timetable?, draw? }. `kinds`: the kinds to answer for (a
 * preview asks for all of them but the wifi). `cards`: houseCards(). `wifi`: secrets.wifi, or null for a display that
 * must not get it. `draw`: a finger may write on the notes of this screen.
 */
export function houseAnswer(cfg, screen, { today, kinds, cards = [], events = [], wifi = null, notes = [], isPrivate = false, draw = false, all = false }) {
  const out = { today };
  if (kinds.has('wifi')) out.wifi = Object.fromEntries(cards.filter((c) => c.kind === 'wifi').map((c) => [c.id, wifi ? wifiAnswer(c.props, wifi, { isPrivate }) : { off: 'untrusted' }]));
  if (kinds.has('bins')) {
    const bins = cfg.bins;
    out.bins = { when: bins?.when ?? 'eve', items: (bins?.items ?? []).map(({ id, name, color, icon }) => ({ id, name, color, icon })), dates: binDates(bins, today, BIN_DAYS_AHEAD, events).slice(0, 24) };
  }
  if (kinds.has('note')) {
    const want = new Set(cards.filter((c) => c.kind === 'note').map((c) => c.props?.note));
    out.notes = Object.fromEntries(notes.filter((n) => all || want.has(n.id)).map((n) => [n.id, displayNote(n)]));
    if (draw) out.draw = true;
  }
  if (cfg.family?.enabled) {
    const from = addDays(mondayOf(today), -7);
    if (kinds.has('family.shifts')) out.shifts = shiftsAnswer(cfg, screen, from, HOUSE_DAYS);
    if (kinds.has('family.timetable')) out.timetable = timetableAnswer(cfg, screen, from, HOUSE_DAYS, events);
  }
  return out;
}
