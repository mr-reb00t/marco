// "Undo" on a touch screen, for a few seconds. Two kinds, both kept in memory under a random id that only the screen
// that made the change gets:
//   hold()    a change that shows at once and is really made when its time is up (moving or deleting an event): undone,
//             it was never sent anywhere. The screen can also ask for it at once and hear how it went.
//   revert()  a change that was made, with what takes it back (a reward redeemed, a meal).
// Each entry is settled exactly once, whoever comes first: the time, the screen or the undo.
import crypto from 'node:crypto';

/** Longer than the 6 seconds the button shows, so a tap at the last moment still counts. */
export const UNDO_MS = 8_000;
/** How long the answer of a change that was held is remembered, for a screen that asks late. */
const KEEP_MS = 60_000;
const MAX = 200;

/** id → { owner, state: 'open' | 'done' | 'undone', run?, back, timer, result } */
const entries = new Map();

function add(entry, ms) {
  const id = `u_${crypto.randomBytes(12).toString('base64url')}`;
  while (entries.size >= MAX) {
    const [old, e] = entries.entries().next().value;
    if (e.state === 'open') void settle(e);
    entries.delete(old);
  }
  entry.timer = setTimeout(() => void settle(entry), ms);
  entry.timer.unref?.();
  entries.set(id, entry);
  const forget = setTimeout(() => entries.delete(id), ms + KEEP_MS);
  forget.unref?.();
  return id;
}

/** The time is up (or the screen asked): a held change is made now. Its answer, the same for everyone who asks. */
function settle(e) {
  if (e.state !== 'open') return e.result;
  e.state = 'done';
  clearTimeout(e.timer);
  e.result = e.run ? Promise.resolve().then(e.run) : Promise.resolve({ ok: true });
  e.result.catch(() => undefined);
  return e.result;
}

/** @param {{ owner: string, run: () => Promise<object>, back: () => unknown, ms?: number }} o */
export const hold = ({ owner, run, back, ms = UNDO_MS }) => add({ owner, state: 'open', run, back, result: null }, ms);
/** @param {{ owner: string, back: () => unknown, ms?: number }} o */
export const revert = ({ owner, back, ms = UNDO_MS }) => add({ owner, state: 'open', run: null, back, result: null }, ms);

const mine = (id, owner) => {
  const e = typeof id === 'string' ? entries.get(id) : null;
  return e && e.owner === owner ? e : null;
};

/** Takes a change back: { ok: true } or { error: 'not_found' | 'too_late' | … }. A second tap answers the same as the first. */
export async function undo(id, owner) {
  const e = mine(id, owner);
  if (!e) return { error: 'not_found' };
  if (e.state === 'done') return { error: 'too_late' };
  if (e.state === 'open') {
    e.state = 'undone';
    clearTimeout(e.timer);
    e.result = Promise.resolve().then(e.back).then((r) => (r?.error ? { error: r.error } : { ok: true }));
  }
  return e.result;
}

/** A held change is made now, not when its time is up. How it went; { error: 'not_found' } once undone or forgotten. */
export function commit(id, owner) {
  const e = mine(id, owner);
  if (!e || e.state === 'undone') return Promise.resolve({ error: 'not_found' });
  return settle(e);
}

/** The server stops: what was held is made now. */
export const flushUndo = () => Promise.allSettled([...entries.values()].filter((e) => e.state === 'open' && e.run).map(settle));

/** Tests only. */
export function _resetUndo() {
  for (const e of entries.values()) clearTimeout(e.timer);
  entries.clear();
}
