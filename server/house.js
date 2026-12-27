// The household cards (core/houseCore.js): what a screen gets for its Wifi de invitados, Basura, Nota, Turnos and
// Horario del cole cards, the notes (data/cards.json: text and drawings, apart from the config, so a finger on a
// screen never touches it), the guest wifi's passwords (secrets.json) and the evening reminder of the bins.
import fs from 'node:fs';
import { getConfig, getSecrets, paths, updateSecrets, writeFileAtomic } from './store.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { createAnnouncement } from './announce.js';
import { getDetailedEvents } from './calendars.js';
import { hiddenItems } from './canvasConditions.js';
import { screenPrivacy } from './privacy.js';
import { canvasCards } from './core/canvasCore.js';
import { binReminder, binSources, remindDue } from './core/binsCore.js';
import { HOUSE_KINDS, houseAnswer, houseCards, houseSources } from './core/houseCore.js';
import { MAX_NOTES, drawOnNote, displayNote, editNote, newNote, sanitizeNotes } from './core/notesCore.js';
import { cleanSsid, putWifiPassword, wifiOf, sanitizeWifiSecrets, wifiPasswordOk } from './core/wifiCore.js';
import { defaultScreen, screenSourceIds } from './core/screens.js';
import { t } from './core/lib/i18n.js';
import { addDays, localDate, zonedParts } from './core/lib/tz.js';

/** Lines and undos per minute on one screen (a word is a few lines). */
export const DRAW_PER_MIN = 240;
/** How long a drawing waits before it is written to disk (a line every second would wear an SD card out). */
const SAVE_MS = 3000;
/** How long the bin reminder stays on screen. */
const REMIND_SEC = 900;

const pad = (n) => String(n).padStart(2, '0');
const clockOf = (tz, now) => {
  const p = zonedParts(now, tz);
  return { today: localDate(now, tz), hhmm: `${pad(p.h)}:${pad(p.mi)}` };
};

// ---------------------------------------------------------------- data/cards.json

let state = null; // { notes: Note[], reminded: 'YYYY-MM-DD' }
let loadedFrom = null;
let saveTimer = null;

function load() {
  if (state && loadedFrom === paths.cards) return state;
  loadedFrom = paths.cards;
  state = { notes: [], reminded: '' };
  try {
    const j = JSON.parse(fs.readFileSync(paths.cards, 'utf8'));
    state = { notes: sanitizeNotes(j?.notes), reminded: typeof j?.reminded === 'string' ? j.reminded.slice(0, 10) : '' };
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.warn(`[house] cannot read ${paths.cards}: ${err.message}; backing it up and starting empty`);
      try { fs.copyFileSync(paths.cards, `${paths.cards}.corrupt-${Date.now()}`); } catch { /* ignore */ }
    }
  }
  return state;
}

/** Write what a drawing left waiting (shutdown). */
export function flushHouse() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  save();
}
function save() {
  saveTimer = null;
  try { writeFileAtomic(paths.cards, JSON.stringify(state)); } catch (err) { console.warn('[house] save failed:', err.message); }
}
function saveSoon() {
  if (saveTimer) return;
  saveTimer = setTimeout(save, SAVE_MS);
  saveTimer.unref?.();
}

// ---------------------------------------------------------------- telling the screens

/** The screens with a card of `kind` that `ok` accepts (hidden ones too: they may show in a moment). */
const screensWith = (kind, ok = () => true) => getConfig().screens
  .filter((s) => s.layout?.preset === 'canvas' && canvasCards(s.canvas?.items).some((it) => it.kind === kind && ok(it))).map((s) => s.id);

/** The household cards of those screens changed: they ask for them again. No list: every screen. */
export function notifyCards(screenIds = null) {
  if (screenIds && !screenIds.length) return;
  publish('cards', {}, screenIds ? { screenIds } : null);
}
const notifyNote = (id) => notifyCards(screensWith('note', (it) => it.props?.note === id));

// ---------------------------------------------------------------- what a screen gets

/** The events of those calendars ([] = all), also the ones a rule hides: hiding "Basura" from the month must not empty the card. */
async function eventsOf(cfg, { from, days, ids }) {
  const onlyIds = ids.length ? ids : screenSourceIds(cfg, null);
  const { detailed } = await getDetailedEvents({ from, to: addDays(from, days), onlyIds, cfg });
  return detailed.map((e) => ({ sourceId: e.sourceId, title: e.title, match: `${e.title} ${e.originalTitle ?? ''}`, start: e.start, end: e.end, allDay: e.allDay }));
}

/** A finger may write on this screen's notes: its touch is on (either switch), it is not private and the display may tap. */
export const mayDraw = (screen, isPrivate, trusted) => Boolean(!isPrivate && trusted && (screen?.screen?.touch === true || screen?.canvas?.touch === true));

/**
 * GET /api/display/house for a screen. `trusted`: family.js trustedDisplay (an untrusted one gets no wifi and may not
 * draw). `preview`: the admin's own preview, which also shows cards not saved yet, so it gets every kind.
 */
export async function displayHouse(cfg, screen, { trusted = false, preview = false } = {}) {
  const now = new Date();
  const tz = cfg.datetime.timezone;
  const isPrivate = screenPrivacy(cfg, screen).active;
  const cards = houseCards(screen, { now, tz, hidden: hiddenItems(cfg, screen, now), isPrivate });
  const kinds = new Set(preview ? HOUSE_KINDS : cards.map((c) => c.kind));
  const { today } = clockOf(tz, now);
  const src = houseSources(cfg, kinds, today);
  const events = src ? await eventsOf(cfg, src) : [];
  const out = houseAnswer(cfg, screen, {
    today, kinds, cards, events, isPrivate, wifi: trusted ? getSecrets()?.wifi ?? [] : null, notes: load().notes, draw: mayDraw(screen, isPrivate, trusted), all: preview,
  });
  // the preview may show a network not saved yet: each code says which one it is for
  if (preview) for (const c of cards) if (out.wifi?.[c.id]) out.wifi[c.id].of = wifiOf(c.props);
  return out;
}

// ---------------------------------------------------------------- notes

export const listNotes = () => structuredClone(load().notes);

/** Create a note, or change one (`id`). Returns { note } or { error: 'too_many' | 'not_found' }. */
export function putNote({ id = '', name, text, clear = false }, { req = null } = {}) {
  load();
  const at = new Date().toISOString();
  if (!id) {
    if (state.notes.length >= MAX_NOTES) return { error: 'too_many' };
    const note = newNote({ name, text }, at);
    state.notes.push(note);
    save();
    logActivity('note.changed', { req, data: { name: note.name, action: 'created' } });
    return { note };
  }
  const i = state.notes.findIndex((n) => n.id === id);
  if (i < 0) return { error: 'not_found' };
  state.notes[i] = editNote(state.notes[i], { name, text, clear }, at);
  save();
  logActivity('note.changed', { req, data: { name: state.notes[i].name, action: clear ? 'cleared' : 'edited' } });
  notifyNote(id);
  return { note: state.notes[i] };
}

export function deleteNote(id, { req = null } = {}) {
  load();
  const gone = state.notes.find((n) => n.id === id);
  if (!gone) return false;
  state.notes = state.notes.filter((n) => n !== gone);
  save();
  logActivity('note.changed', { req, data: { name: gone.name, action: 'deleted' } });
  notifyNote(id);
  return true;
}

/** Notes of an import: the same id is replaced, the others stay. */
export function importNotes(notes) {
  if (!notes.length) return;
  load();
  state.notes = [...state.notes.filter((n) => !notes.some((x) => x.id === n.id)), ...notes].slice(-MAX_NOTES);
  save();
  notifyCards(screensWith('note'));
}

const drawn = new Map(); // screen id → ms[]
/**
 * A finger on the note `id` of a screen (POST /api/display/note). The route checked that the screen shows it and may
 * be written on. Returns { note, id? } or { error: 'rate_limited' | 'not_found' | 'bad_op' | 'stale' | 'full' }.
 */
export function drawNote(screen, id, op, now = Date.now()) {
  const hits = (drawn.get(screen.id) ?? []).filter((x) => now - x < 60_000);
  drawn.set(screen.id, hits);
  if (hits.length >= DRAW_PER_MIN) return { error: 'rate_limited' };
  hits.push(now);
  load();
  const i = state.notes.findIndex((n) => n.id === id);
  if (i < 0) return { error: 'not_found' };
  const r = drawOnNote(state.notes[i], op, new Date(now).toISOString());
  if (r.error) return { error: r.error, note: displayNote(state.notes[i]) };
  if (r.note !== state.notes[i]) {
    state.notes[i] = r.note;
    saveSoon();
    notifyNote(id);
  }
  return { note: displayNote(r.note), ...(r.id ? { id: r.id } : {}) };
}

// ---------------------------------------------------------------- guest wifi

/** The networks with a password saved: names only. */
export const wifiSaved = () => sanitizeWifiSecrets(getSecrets()?.wifi).map((w) => w.ssid);

/** Save the password of a network ('' takes it out). Returns { saved } or { error: 'invalid_ssid' | 'invalid_password' }. */
export function setWifiPassword({ ssid, password }, { req = null } = {}) {
  const name = cleanSsid(ssid);
  if (!name) return { error: 'invalid_ssid' };
  const pw = typeof password === 'string' ? password : '';
  if (pw && !wifiPasswordOk(pw)) return { error: 'invalid_password' };
  updateSecrets((s) => {
    const list = putWifiPassword(s.wifi, name, pw);
    if (list.length) s.wifi = list;
    else delete s.wifi;
  });
  logActivity('wifi.password', { req, data: { ssid: name, action: pw ? 'saved' : 'removed' } });
  notifyCards(screensWith('wifi', (it) => it.props?.ssid === name));
  return { saved: wifiSaved() };
}

// ---------------------------------------------------------------- the bin reminder

/** "amarillo, papel y vidrio" */
const listOf = (names, l) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${t('and', l)} ${names.at(-1)}`);

/** The announcement for those bins. */
export function binAnnouncement(cfg, bins) {
  const l = defaultScreen(cfg)?.screen?.language || 'en';
  const title = t('binsTonight', l).replace('{bins}', listOf(bins.map((b) => b.name), l)).slice(0, 120);
  return { title, body: t('binsOut', l), emoji: bins[0].icon || '🗑️', style: 'info', durationSec: REMIND_SEC, sound: cfg.bins.remind.sound === true, screenIds: cfg.bins.remind.screenIds ?? [] };
}

/** Once a minute: the evening before (or that evening), one announcement with the bins that go out. */
export async function remindBins(now = new Date()) {
  const cfg = getConfig();
  if (!cfg.bins?.remind?.on) return null;
  const { today, hhmm } = clockOf(cfg.datetime.timezone, now);
  load();
  // the calendars are only asked once it is time
  const time = { today, hhmm, last: state.reminded };
  if (!remindDue(cfg.bins, time)) return null;
  const ids = binSources(cfg.bins);
  const events = ids ? await eventsOf(cfg, { from: addDays(today, -31), days: 34, ids }) : [];
  const bins = binReminder(cfg.bins, { ...time, events });
  if (!bins?.length) return null;
  state.reminded = today;
  save();
  return createAnnouncement(binAnnouncement(cfg, bins), { via: 'admin', by: 'Marco', now });
}

let timer = null;
export function startHouse() {
  stopHouse();
  const tick = () => remindBins().catch((err) => console.warn('[house] bin reminder:', err.message));
  timer = setInterval(tick, 60_000);
  timer.unref();
  setTimeout(tick, 10_000).unref();
}
export function stopHouse() {
  if (timer) clearInterval(timer);
  timer = null;
}

/** Tests only: forget what is in memory. */
export function _resetHouse() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  state = null;
  loadedFrom = null;
  drawn.clear();
}
