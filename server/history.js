// Change history: every save as an entry, worked out from the rotating backups (backups.js) and the activity log. A
// backup holds the config as it was just before a save, so what that save changed is the difference with the next
// backup (or with the config of now), and the version it left is that next backup: going back to it is a restore.
// Nothing new is stored. The differences are worked out one entry at a time, when the admin asks for it, and kept in
// memory: a backup file never changes. See docs/API.md "Backups and activity".
import { listActivity } from './activity.js';
import { backupFiles, readBackup, parseImport, repairConfig } from './backups.js';
import { describeChanges } from './core/historyCore.js';
import { keepNewsSeen } from './core/homeCore.js';
import { getConfig, keepLists, paths } from './store.js';

const MAX_CACHED = 64;
/** A parsed version is kept only while someone is going through the list. */
const STATE_TTL_MS = 60_000;
const diffs = new Map(); // `${before}|${after}` → { changes, more }
const states = new Map(); // backup id → { value, timer }
let cachedFor = null; // the folder the caches are about (tests switch it)

function caches() {
  if (cachedFor === paths.backups) return;
  cachedFor = paths.backups;
  diffs.clear();
  for (const s of states.values()) clearTimeout(s.timer);
  states.clear();
}

/** The config in a backup, read as today's (missing settings filled in, an old format converted), or null. */
function stateOf(id) {
  const hit = states.get(id);
  if (hit) return hit.value;
  let value = null;
  try {
    const raw = readBackup(id);
    if (raw) value = parseImport(raw).value ?? null;
  } catch { /* unreadable file: no differences to show */ }
  const timer = setTimeout(() => states.delete(id), STATE_TTL_MS);
  timer.unref?.();
  states.set(id, { value, timer });
  if (states.size > 3) {
    const [old, s] = states.entries().next().value;
    clearTimeout(s.timer);
    states.delete(old);
  }
  return value;
}

/** Each save: the backup before it and the one after (null = the config of now), oldest first. */
function steps() {
  const files = backupFiles();
  const rev = getConfig().revision;
  return files.map((f, i) => ({ before: f, after: files[i + 1] ?? null }))
    // a manual copy, or a save that was refused: nothing changed in between (the version 1 copy had no revision)
    .filter(({ before, after }) => before.reason === 'migration' || before.revision !== (after ? after.revision : rev));
}

/** Who saved between two revisions, from the activity log (cleared or rolled over: nobody). */
function whoOf(log, { before, after }) {
  const to = after ? after.revision : getConfig().revision;
  const hits = log.filter((e) => e.revision > before.revision && e.revision <= to);
  if (hits.length) return [...new Set(hits.map((e) => e.actor))];
  // a phone or a touch screen writes its own entry, without the revision, right after its save
  const at = Date.parse(before.createdAt);
  const near = log.filter((e) => e.revision === null && e.ts >= at - 1000 && e.ts <= at + 5000);
  return [...new Set(near.map((e) => e.actor))];
}

/**
 * The saves, newest first: { id, at, reason, saves, actors, restoreId }. `restoreId` is the backup with the version
 * the save left (null: it is the one in use). `first`: the oldest version kept, from before every save listed.
 */
export function listHistory() {
  // (what changes the lists saves no config; a calendar.event without a revision is one of a calendar kept elsewhere)
  const log = listActivity({ type: 'config.saved,config.restored,config.imported,family.event,family.meal,calendar.event', limit: 200 }).items
    .map((e) => ({ type: e.type, actor: e.actor, ts: Date.parse(e.ts), revision: Number.isInteger(e.data?.revision) ? e.data.revision : null }))
    .filter((e) => e.type !== 'calendar.event' || e.revision !== null);
  const list = steps();
  const cur = getConfig().revision;
  return {
    entries: list.map((s) => ({
      id: s.before.id,
      at: s.before.createdAt,
      reason: s.before.reason === 'manual' ? 'save' : s.before.reason,
      saves: Math.max(1, (s.after ? s.after.revision : cur) - s.before.revision),
      actors: whoOf(log, s),
      restoreId: s.after?.id ?? null,
    })).reverse(),
    first: list.length ? { restoreId: list[0].before.id } : null,
  };
}

/** What one save changed ({ changes, more }), or null when the entry is not in the list any more. */
export function historyChanges(id) {
  caches();
  const step = steps().find((s) => s.before.id === id);
  if (!step) return null;
  const key = `${id}|${step.after?.id ?? `r${getConfig().revision}`}`;
  const hit = diffs.get(key);
  if (hit) return hit;
  const before = stateOf(step.before.id);
  const after = step.after ? stateOf(step.after.id) : getConfig();
  const out = before && after ? describeChanges(before, after) : { changes: [], more: 0, unreadable: true };
  diffs.set(key, out);
  if (diffs.size > MAX_CACHED) diffs.delete(diffs.keys().next().value);
  return out;
}

/**
 * The config that restoring `raw` gives. Values that no longer validate are repaired: broken list items are dropped
 * and other settings fall back to defaults (backups may predate schema changes, or hold values a newer validator
 * rejects). Display access (private links / open LAN mode) belongs to the running install: a restore never changes it
 * (an old backup must neither reopen private displays nor lock out open-mode kiosks). Switch it in Security.
 * `lists: false` keeps the household's own lists as they are now, for going back in the history: what was added to
 * the shopping since then is no setting.
 * @returns {{ ok: true, value: object, fixed: string[], warnings: number } | { ok: false, errors: object[] }}
 */
export function restoredConfig(raw, cur = getConfig(), { lists = true } = {}) {
  const parsed = parseImport(raw);
  if (!parsed.value) return { ok: false, errors: parsed.errors };
  const r = parsed.ok ? { ok: true, value: parsed.value, fixed: [] } : repairConfig(parsed.value);
  if (!r.ok) return { ok: false, errors: r.errors };
  const value = keepNewsSeen({ ...r.value, security: keepSecurity(cur, r.value) }, cur);
  return { ok: true, value: lists ? value : keepLists(value, cur), fixed: r.fixed, warnings: parsed.errors.length };
}

/** security for a restored / imported config: the current one (display access is owned by this install). */
export const keepSecurity = (cur, incoming) => ({ ...(incoming?.security || {}), ...structuredClone(cur.security) });

/** What going back to a backup would change now: { changes, more, repaired }. Same errors as the restore. */
export function restorePreview(raw, opts) {
  const r = restoredConfig(raw, getConfig(), opts);
  return r.ok ? { ok: true, ...describeChanges(getConfig(), r.value), repaired: r.fixed.length } : r;
}
