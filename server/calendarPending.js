// Changes on their way to Google, Microsoft or a CalDAV server (B1): they show on every screen at once, over what the
// calendar last sent, until the server confirms them (the calendar is read again and has them) or refuses them (they
// go, and the screen that made them says why). In memory only: a restart in between shows what the server has.
import { daysBetween, localDate } from './core/lib/tz.js';
import { expandLocalEvents, zonedTime } from './core/localEvents.js';
import { changedFields, draftToItem } from './core/eventDraft.js';

/** sourceId → [{ kind: 'create' | 'update' | 'delete', scope: 'one' | 'all', w, draft, base, uid, item }] (`item`: one of Marco's own, for
 *  its emoji and colour) */
const pending = new Map();
let rev = 0;

/** Shows a change; returns the function that takes it back. */
export function showPending(sourceId, op) {
  pending.set(sourceId, [...(pending.get(sourceId) ?? []), op]);
  rev++;
  return () => {
    const left = (pending.get(sourceId) ?? []).filter((x) => x !== op);
    if (left.length) pending.set(sourceId, left);
    else pending.delete(sourceId);
    rev++;
  };
}

/** Part of the key of built event lists: changes with every pending change of the source. */
export const pendingKey = (sourceId) => (pending.has(sourceId) ? `~${rev}` : '');

const inSeries = (w, x) => (w.series ? x?.series === w.series || x?.uid === w.series : x?.uid === w.uid);
const isOne = (w, x) => x?.uid === w.uid && (w.occ === undefined || x.occ === w.occ);

/**
 * What an instance of an event drawn again from `draft` is in its calendar, from the `w` it had, so it can be changed
 * again at once; null for one of a Google or Microsoft series whose own id only the next read says.
 */
function drawnAs(w, draft, r, tz) {
  const recurring = draft.repeat.freq !== 'none';
  if (w.href) return { uid: w.uid, href: w.href, recurring, occ: r.allDay ? r.start : r.start.toISOString() };
  if (w.series === undefined) return { uid: w.uid, recurring, occ: r.allDay ? r.start : localDate(r.start, tz) };
  if (!recurring) return { uid: w.series || w.uid, series: '' };
  // Google names each day of a series after its start; Microsoft does not
  if (!w.series || !w.uid.startsWith(`${w.series}_`)) return null;
  const at = r.allDay ? r.start.replaceAll('-', '') : r.start.toISOString().replace(/[-:]|\.\d+/g, '');
  return { uid: `${w.series}_${at}`, series: w.series };
}

/** The instances of a source with its pending changes in them. Raw instances (calendars.js); `w` says what each one is. */
export function withPending(sourceId, raws, { from, to, tz }) {
  let out = raws;
  for (const op of pending.get(sourceId) ?? []) {
    const added = (draft, uid) => expandLocalEvents([draftToItem(draft, uid, op.item)], { from, to, tz });
    if (op.kind === 'create') {
      // the calendar was read again meanwhile and has it already
      if (!out.some((r) => r.w?.uid === op.uid || r.w?.series === op.uid)) out = [...out, ...added(op.draft, op.uid)];
      continue;
    }
    const hit = op.scope === 'all' ? (r) => inSeries(op.w, r.w) : (r) => isOne(op.w, r.w);
    if (op.kind === 'delete') { out = out.filter((r) => !hit(r)); continue; }
    if (op.scope === 'one') {
      const was = out.find(hit);
      out = [...out.filter((r) => !hit(r)), ...added({ ...op.draft, repeat: { freq: 'none', interval: 1, until: null, weekdays: [] } }, op.w.uid).map((r) => (was ? { ...r, w: was.w, icalUid: was.icalUid } : r))];
      continue;
    }
    // the whole series: the same days with the new words and times, or drawn again from its rule
    const changed = changedFields(op.base, op.draft);
    const redraw = changed.includes('repeat') || op.base.date !== op.draft.date || op.base.allDay !== op.draft.allDay || daysBetween(op.base.date, op.base.endDate) !== daysBetween(op.draft.date, op.draft.endDate);
    if (redraw && op.draft.repeat.freq !== 'custom') {
      const icalUid = out.find(hit)?.icalUid;
      out = [...out.filter((r) => !hit(r)), ...added(op.draft, op.w.series || op.w.uid).map((r) => {
        const w = drawnAs(op.w, op.draft, r, tz);
        return { ...r, ...(w ? { w } : {}), ...(icalUid ? { icalUid } : {}) };
      })];
      continue;
    }
    out = out.map((r) => {
      if (!hit(r)) return r;
      const x = { ...r, title: op.draft.title, location: op.draft.location, description: op.draft.notes, memberId: op.draft.memberId ?? undefined };
      if (!r.allDay && changed.includes('when')) {
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(r.start);
        x.start = zonedTime(day, op.draft.startTime, tz);
        x.end = new Date(x.start.getTime() + (zonedTime(op.draft.endDate, op.draft.endTime, tz) - zonedTime(op.draft.date, op.draft.startTime, tz)));
      }
      return x;
    });
  }
  return out;
}

/** Tests only. */
export const _resetPending = () => { pending.clear(); rev++; };
