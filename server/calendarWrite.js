// Creating, changing and deleting events (B1): Marco's own calendar and the Google, Microsoft and CalDAV calendars the
// owner lets it write to (calendar.sources[].write). One way in for the touch screens (routes/calendarWrite.js), the
// phone dashboards (familyAccess.js) and any other part of Marco. Never iCal links, holidays, birthdays or bookings.
//
//   writableSources()                      the calendars that can be written now, Marco's own ('local') first
//   createEvent(sourceId, draft, { by })   draft: core/eventDraft.js
//   updateEvent(ref, patch, { by })        ref: findEvent(), or what createEvent returned
//   deleteEvent(ref, { by })
//   holdUpdate, holdDelete                 the same, made a few seconds later so a screen can undo it (undo.js)
// All answer { ok: true, ref } or { error, code, status }. ref.scope: 'one' (only that day) or 'all' (the series).
//
// A change of a connected calendar shows on every screen at once (calendarPending.js), then goes to its server. When
// the server says no, or does not answer, it goes from the screens again and the caller gets the reason. Every change,
// made or not, is in the activity log.
import { getConfig, updateConfig } from './store.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { hash } from './lib/text.js';
import { getDetailedEvents, refreshSource, sourceEntry } from './calendars.js';
import { showPending } from './calendarPending.js';
import { adapterOf, mayWrite, WriteError, writeError } from './calendarRemote.js';
import { LOCAL_SOURCE_ID } from './core/defaults.js';
import { newId } from './core/familyCore.js';
import { graphEtag } from './core/microsoftGraph.js';
import { hold } from './undo.js';
import { addDays, localDate } from './core/lib/tz.js';
import { changedFields, draftToItem, itemToDraft, mergeDraft, noRepeat, sanitizeDraft } from './core/eventDraft.js';

const MAX_LOCAL = 1000;
/** Days a series leaves out that are older than what any screen shows are forgotten (the list has room for 200). */
const EXCEPTION_DAYS = 400;
/** HTTP status of each reason. */
export const WRITE_STATUS = Object.freeze({
  not_allowed: 403, no_permission: 403, read_only: 403, not_found: 404, conflict: 409, events_full: 409, calendar_off: 409, reconnect: 409, rate_limited: 429, offline: 502,
});
const fail = (code) => ({ error: code, code, status: WRITE_STATUS[code] ?? 400 });

// ---------------------------------------------------------------- what can be written

/** Can this calendar, with writing on, be written now? (CalendarWriteState) */
export function writeState(source) {
  if (!mayWrite(source)) return 'needs_permission';
  const e = sourceEntry(source);
  return e?.canWrite === false ? 'read_only' : e ? 'ok' : 'unknown';
}
const writes = (s) => s.enabled && s.write === true && adapterOf(s) !== null && !['needs_permission', 'read_only'].includes(writeState(s));

/** The calendars an event can go to now: [{ id, name, color, emoji, type }]. */
export function writableSources(cfg = getConfig()) {
  const le = cfg.localEvents;
  return [
    ...(le.enabled ? [{ id: LOCAL_SOURCE_ID, name: le.name, color: le.color, emoji: le.emoji || '', type: 'local' }] : []),
    ...cfg.calendar.sources.filter(writes).map((s) => ({ id: s.id, name: s.name, color: s.color, emoji: s.emoji || '', type: s.type })),
  ];
}
const isSeries = (w) => Boolean(w.series || w.recurring);

/** The events of [from, to] a screen may change: Map(id → 'single' | 'series'). */
export async function editableEvents({ from, to, screen = null }) {
  const cfg = getConfig();
  const ids = new Set(writableSources(cfg).map((s) => s.id));
  const { detailed } = await getDetailedEvents({ from, to, screen, cfg });
  return new Map(detailed.filter((e) => !e.hidden && e.w && ids.has(e.sourceId)).map((e) => [e.id, isSeries(e.w) ? 'series' : 'single']));
}

/** The event a screen shows as `id`, starting at `start` (both as GET /api/events sends them), as a ref; null when it is gone. */
export async function findEvent({ id, start, screen = null }) {
  const cfg = getConfig();
  const day = /^\d{4}-\d{2}-\d{2}$/.test(start) ? start : Number.isNaN(Date.parse(start)) ? null : localDate(new Date(start), cfg.datetime.timezone);
  if (typeof id !== 'string' || !day) return null;
  const { detailed } = await getDetailedEvents({ from: addDays(day, -1), to: addDays(day, 1), screen, cfg });
  const e = detailed.find((x) => x.id === id && !x.hidden && x.w);
  return e && writableSources(cfg).some((s) => s.id === e.sourceId) ? { sourceId: e.sourceId, w: e.w, start: e.start } : null;
}

const sourceOf = (id) => getConfig().calendar.sources.find((s) => s.id === id && writes(s)) ?? null;
const localItem = (id) => getConfig().localEvents.items.find((x) => x.id === id) ?? null;

/** What an event is now: { one, all, v } as drafts (DisplayEventDetail without the calendar), or an error. */
export async function readEvent(ref) {
  try {
    const { one, all, v } = await open(ref);
    return { one, all, v };
  } catch (err) {
    return failed(err);
  }
}

async function open(ref) {
  if (ref.sourceId === LOCAL_SOURCE_ID) {
    const item = localItem(ref.w.uid);
    if (!item) throw new WriteError('not_found');
    const base = itemToDraft(item);
    if (!isSeries(ref.w)) return { item, one: base, all: null, v: hash(item, 12) };
    const { occ } = ref.w;
    return { item, one: { ...mergeDraft(base, { date: occ }), repeat: noRepeat() }, all: base, v: hash(item, 12) };
  }
  const source = sourceOf(ref.sourceId);
  if (!source) throw new WriteError('not_allowed');
  return { source, ...(await adapterOf(source).open(source, ref.w, ref.start)) };
}

/** An error to answer with; a bug is thrown on. */
function failed(err) {
  const e = writeError(err);
  if (!(e instanceof WriteError)) throw e;
  return fail(e.code);
}

// ---------------------------------------------------------------- telling the screens, and the log

let told = 0;
/** The displays read their events again. */
const announce = () => publish('events', { hash: `w${++told}` });

function log(action, { draft, sourceId, scope = '', error = '' }, { by, req, log: own = null }) {
  const cfg = getConfig();
  const calendar = sourceId === LOCAL_SOURCE_ID ? cfg.localEvents.name : cfg.calendar.sources.find((s) => s.id === sourceId)?.name ?? '';
  const data = {
    title: String(draft?.title ?? '').slice(0, 60), date: draft?.date ?? '', ...(draft && !draft.allDay ? { time: draft.startTime } : {}), calendar, ...(scope ? { scope } : {}), ...(error ? { error } : {}),
    // the save it made, for the change history (history.js); a calendar kept elsewhere makes none
    ...(sourceId === LOCAL_SOURCE_ID && !error ? { revision: cfg.revision } : {}),
  };
  // a phone dashboard has its own entry for a new event (family.event)
  const type = own && action === 'created' ? own.type : 'calendar.event';
  logActivity(type, { req, actor: by, level: action === 'failed' ? 'warn' : 'info', data: { ...(type === 'calendar.event' ? { action } : {}), ...(own?.data ?? {}), ...data } });
}

/** Saves a change of the local calendar. */
function saveLocal(fn, { req }) {
  const r = updateConfig(fn, { reason: 'calendar', req });
  if (!r.ok) throw new WriteError(r.conflict ? 'conflict' : 'invalid');
}

const SETTLE_MS = [0, 2_000, 8_000];
const settling = new Set();
/**
 * The server took a change: it stays over the calendar as it was until a new read has it (some servers take a moment to
 * show what they just stored), then the calendar speaks for itself.
 */
function settle(source, undo, seen) {
  const p = (async () => {
    for (const ms of SETTLE_MS) {
      if (ms) await new Promise((r) => { setTimeout(r, ms).unref?.(); });
      const e = await refreshSource(source, { force: true }).catch(() => null);
      if (e?.ok && seen(e)) break;
    }
  })().finally(() => {
    undo();
    announce();
    settling.delete(p);
  });
  settling.add(p);
}
/** Tests: every change taken so far is read back. */
export const settled = () => Promise.all([...settling]);

/** Shows a change at once, sends it, and takes it back when the calendar's server says no. */
async function send(source, op, run, seen) {
  const undo = showPending(source.id, op);
  announce();
  try {
    const out = await run();
    settle(source, undo, (e) => seen(e, out));
    return out;
  } catch (err) {
    undo();
    announce();
    throw err;
  }
}

/** The event `w` in what was last read: Google and Microsoft items, or the CalDAV object. */
const itemIn = (e, uid) => (e.items ?? []).find((it) => it.id === uid || it.recurringEventId === uid || it.seriesMasterId === uid);
const etagIn = (e, w) => (w.href ? e.objects?.get(w.href)?.etag : ((it) => it && (it.etag || graphEtag(it)))(itemIn(e, w.uid)));

// ---------------------------------------------------------------- the changes

const members = () => (getConfig().family?.members ?? []).map((m) => m.id);

/** @param {{ by?: string, req?: any, log?: { type: string, data: object } | null }} [opts] by: who, for the activity log */
export async function createEvent(sourceId, draft, opts = {}) {
  const cfg = getConfig();
  const r = sanitizeDraft(draft, { today: localDate(new Date(), cfg.datetime.timezone), members: members() });
  if (r.error || r.value.repeat.freq === 'custom') return fail(r.error ?? 'bad_repeat');
  const d = r.value;
  try {
    if (sourceId === LOCAL_SOURCE_ID) {
      if (!cfg.localEvents.enabled) throw new WriteError('calendar_off');
      if (cfg.localEvents.items.length >= MAX_LOCAL) throw new WriteError('events_full');
      const id = newId('l_');
      saveLocal((c) => { c.localEvents.items.push(draftToItem(d, id)); }, opts);
      log('created', { draft: d, sourceId }, opts);
      return { ok: true, id, ref: { sourceId, w: { uid: id, recurring: d.repeat.freq !== 'none', occ: d.date }, start: d.date } };
    }
    const source = sourceOf(sourceId);
    if (!source) throw new WriteError('not_allowed');
    const op = { kind: 'create', uid: `new-${newId('')}`, draft: d };
    const w = await send(source, op, async () => {
      const made = await adapterOf(source).create(source, d);
      op.uid = made.uid;
      return made;
    }, (e, made) => (made.href ? [...(e.objects?.values() ?? [])].some((o) => o.text.includes(made.uid)) : Boolean(itemIn(e, made.uid))));
    log('created', { draft: d, sourceId }, opts);
    return { ok: true, id: w.uid, ref: { sourceId, w, start: d.date } };
  } catch (err) {
    const out = failed(err);
    log('failed', { draft: d, sourceId, error: out.code }, opts);
    return out;
  }
}

/** The versions of the event the caller saw and of the one there is now are the same (nothing sent: nothing to compare). */
function sameVersion(ref, v, all) {
  if (!ref.v) return true;
  const [a, b = ''] = String(ref.v).split('.');
  const [x, y = ''] = v.split('.');
  return all && y ? b === y : a === x;
}

/** What a change comes to over the event as it is now: { now, all, scope, base, draft, changed }. */
async function planUpdate(ref, patch) {
  const now = await open(ref);
  const all = !now.all || ref.scope === 'all';
  if (!sameVersion(ref, now.v, all)) throw new WriteError('conflict');
  const base = now.all && all ? now.all : now.one;
  const r = sanitizeDraft(mergeDraft(base, patch), { members: members() });
  if (r.error) throw new WriteError(r.error);
  const draft = now.all && !all ? { ...r.value, repeat: noRepeat() } : r.value;
  if (draft.repeat.freq === 'custom' && base.repeat.freq !== 'custom') throw new WriteError('bad_repeat');
  return { now, all, scope: all ? 'all' : 'one', base, draft, changed: changedFields(base, draft) };
}

/**
 * Changes an event: `patch` is a draft with only what changes, or a whole one. `opts.release`: called when the change
 * itself is about to show, for one that was shown before it was made (holdUpdate).
 */
export async function updateEvent(ref, patch, opts = {}) {
  const { sourceId, w } = ref;
  let draft = patch;
  try {
    const plan = await planUpdate(ref, patch);
    const { now, all, scope, base, changed } = plan;
    draft = plan.draft;
    opts.release?.();
    if (!changed.length) return { ok: true, ref };
    if (sourceId === LOCAL_SOURCE_ID) {
      const { item } = now;
      saveLocal((c) => {
        const at = c.localEvents.items.findIndex((x) => x.id === item.id);
        if (all) c.localEvents.items[at] = draftToItem(draft, item.id, item);
        else {
          skipDay(c.localEvents.items[at], w.occ);
          c.localEvents.items.push(draftToItem(draft, newId('l_'), { ...item, exceptions: [] }));
        }
      }, opts);
    } else {
      const { source } = now;
      const old = etagIn(sourceEntry(source) ?? {}, w);
      await send(source, { kind: 'update', scope, w, base, draft }, () => adapterOf(source).update(source, now, { scope, draft, changed }), (e) => { const t = etagIn(e, w); return !t || t !== old; });
    }
    log('updated', { draft, sourceId, scope: now.all ? scope : '' }, opts);
    return { ok: true, ref };
  } catch (err) {
    const out = failed(err);
    log('failed', { draft, sourceId, error: out.code }, opts);
    return out;
  }
}

/** What deleting comes to: { now, all, scope, draft }. */
async function planDelete(ref) {
  const now = await open(ref);
  const all = !now.all || ref.scope === 'all';
  if (!sameVersion(ref, now.v, all)) throw new WriteError('conflict');
  return { now, all, scope: all ? 'all' : 'one', draft: now.all && all ? now.all : now.one };
}

/** Deletes an event, or one day of a series (ref.scope 'one'). */
export async function deleteEvent(ref, opts = {}) {
  const { sourceId, w } = ref;
  let draft = null;
  try {
    const plan = await planDelete(ref);
    const { now, all, scope } = plan;
    draft = plan.draft;
    opts.release?.();
    if (sourceId === LOCAL_SOURCE_ID) {
      saveLocal((c) => {
        if (all) c.localEvents.items = c.localEvents.items.filter((x) => x.id !== w.uid);
        else skipDay(c.localEvents.items.find((x) => x.id === w.uid), w.occ);
      }, opts);
    } else {
      const { source } = now;
      const old = etagIn(sourceEntry(source) ?? {}, w);
      await send(source, { kind: 'delete', scope, w }, () => adapterOf(source).remove(source, now, scope), (e) => (scope === 'one' && w.href ? etagIn(e, w) !== old : !itemIn(e, all ? w.series || w.uid : w.uid) && !(w.href && e.objects?.has(w.href))));
    }
    log('deleted', { draft, sourceId, scope: now.all ? scope : '' }, opts);
    return { ok: true };
  } catch (err) {
    const out = failed(err);
    log('failed', { draft, sourceId, error: out.code }, opts);
    return out;
  }
}

/**
 * A change that shows on every screen now and is made a few seconds later, so it can be undone without ever reaching the
 * calendar (server/undo.js). What can be refused is refused at once; what the calendar's server says comes from
 * `commit()`. `owner`: the screen that may undo it. { ok: true, undo } or { error, code, status }.
 */
async function holdChange(ref, op, run, owner) {
  const taken = showPending(ref.sourceId, op);
  let on = true;
  const release = () => {
    if (!on) return;
    on = false;
    taken();
  };
  announce();
  const id = hold({
    owner,
    run: async () => {
      try {
        return await run(release);
      } finally {
        release();
        announce();
      }
    },
    back: () => { release(); announce(); },
  });
  return { ok: true, undo: id };
}

export async function holdUpdate(ref, patch, { owner, ...opts }) {
  try {
    const { now, base, draft, scope, changed } = await planUpdate(ref, patch);
    if (!changed.length) return { ok: true };
    return await holdChange(ref, { kind: 'update', scope, w: ref.w, base, draft, item: now.item }, (release) => updateEvent(ref, patch, { ...opts, release }), owner);
  } catch (err) {
    return failed(err);
  }
}

export async function holdDelete(ref, { owner, ...opts }) {
  try {
    const { scope } = await planDelete(ref);
    return await holdChange(ref, { kind: 'delete', scope, w: ref.w }, (release) => deleteEvent(ref, { ...opts, release }), owner);
  } catch (err) {
    return failed(err);
  }
}

/** Leaves a day out of a local series. */
function skipDay(item, day) {
  const oldest = addDays(localDate(new Date(), getConfig().datetime.timezone), -EXCEPTION_DAYS);
  item.exceptions = [...new Set([...item.exceptions.filter((d) => d >= oldest), day])].sort();
}
