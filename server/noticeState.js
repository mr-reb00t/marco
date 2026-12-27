// What server/warnings.js, server/reminders.js and server/watch.js share: the file that remembers what was already said
// (data/notices.json: nothing is repeated after a restart), and saying something on the screens, in each one's language.
import fs from 'node:fs';
import { getConfig, paths, writeFileAtomic } from './store.js';
import { createAnnouncement } from './announce.js';
import { sanitizeAnnounce } from './core/announceCore.js';

const SAVE_MS = 60_000;
let state = null;
let loadedFrom = null;
let timer = null;

/** { warnings: { key, told }, reminders: { sent, trips, asks }, watch: { problems, last, learn, queue } } */
export function noticeState() {
  if (state && loadedFrom === paths.notices) return state;
  loadedFrom = paths.notices;
  state = {};
  try {
    const j = JSON.parse(fs.readFileSync(paths.notices, 'utf8'));
    if (j && typeof j === 'object' && !Array.isArray(j)) state = j;
  } catch { /* no file yet */ }
  return state;
}

/** Something changed: `now` for what must survive a crash (something was said), else within a minute. */
export function noticesChanged(now = false) {
  if (now) return flushNotices(true);
  timer ??= setTimeout(() => flushNotices(true), SAVE_MS);
  timer.unref?.();
}

export function flushNotices(force = false) {
  if (!state || (!timer && !force)) return;
  if (timer) clearTimeout(timer);
  timer = null;
  try { writeFileAtomic(paths.notices, JSON.stringify(state)); } catch (err) { console.warn('[notices] save failed:', err.message); }
}

/** Tests: forget what is in memory (the next read takes the file). */
export function _resetNoticeState() {
  if (timer) clearTimeout(timer);
  timer = null;
  state = null;
  loadedFrom = null;
}

/**
 * An announcement from Marco itself on `screenIds` ([] = every screen with its announcements on), once per language and
 * clock those screens use. `make(lang, format24)` → an announce request's fields; `extra` = { look, event } of
 * core/announceCore.js. Returns how many displays got it.
 */
export function say({ screenIds = [], kind, by, make, extra = {} }) {
  const cfg = getConfig();
  const groups = new Map();
  for (const s of cfg.screens) {
    if ((screenIds.length && !screenIds.includes(s.id)) || s.alerts.enabled === false) continue;
    const key = `${s.screen.language}|${s.datetime.format24 !== false}`;
    groups.set(key, [...(groups.get(key) ?? []), s.id]);
  }
  let delivered = 0;
  for (const [key, ids] of groups) {
    const [lang, f24] = key.split('|');
    const v = sanitizeAnnounce(make(lang, f24 === 'true'), () => ({ ids }));
    if (!v.ok) { console.warn('[notices]', kind, JSON.stringify(v.details)); continue; }
    delivered += createAnnouncement({ ...v.value, kind, ...extra }, { via: 'system', by }).delivered ?? 0;
  }
  return delivered;
}
