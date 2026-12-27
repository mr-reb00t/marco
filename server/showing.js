// What a screen or a carousel shows instead of its own content: data/showing.json ({ screens: { [targetId]: { screenId,
// at, by } } }). A token with the `screen` scope sets it (POST /api/hooks/show, the Home Assistant integration's
// select) and the admin can set it back. Only displays opened by a link, a pairing or an open address follow it
// (displayAccess.js requestScreen); the admin's previews always show the screen itself. See docs/ARCHITECTURE.md.
import fs from 'node:fs';
import { getConfig, paths, writeFileAtomic } from './store.js';
import { publish } from './pollHub.js';
import { logActivity } from './activity.js';
import { findTarget, isTargetId, targetInfo } from './core/carousels.js';

let state = null;
let loadedFrom = null;

function load() {
  if (state && loadedFrom === paths.showing) return state;
  loadedFrom = paths.showing;
  state = {};
  try {
    const j = JSON.parse(fs.readFileSync(paths.showing, 'utf8'));
    for (const [id, v] of Object.entries(j?.screens ?? {})) if (typeof v?.screenId === 'string') state[id] = v;
  } catch { /* no file yet */ }
  return state;
}

function save() {
  try { writeFileAtomic(paths.showing, JSON.stringify({ screens: state }, null, 2)); } catch (err) { console.warn('[showing] save failed:', err.message); }
}

/** The screen that `targetId` (a screen or a carousel) shows instead of its own, or null. */
export function shownInstead(cfg, targetId) {
  if (!targetId) return null;
  const id = load()[targetId]?.screenId;
  return id ? cfg.screens.find((s) => s.id === id) ?? null : null;
}

/**
 * Handle POST /api/hooks/show and POST /api/admin/displays/show: { target, screen } (ids or slugs; `screen` null, ''
 * or the target itself: back to its own). The displays load the page again. Returns [status, body].
 */
export function handleShow(req, via) {
  const cfg = getConfig();
  const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
  const target = findTarget(cfg, b.target);
  if (!target) return [400, { error: 'unknown screen', unknown: [String(b.target ?? '').slice(0, 64)] }];
  const own = b.screen === null || b.screen === undefined || b.screen === '';
  const hit = own ? null : findTarget(cfg, b.screen);
  if (!own && hit?.id !== target.id && hit?.kind !== 'screen') return [400, { error: 'unknown screen', unknown: [String(b.screen).slice(0, 64)] }];
  const next = hit && hit.id !== target.id ? hit.id : '';
  const before = shownInstead(cfg, target.id)?.id ?? '';
  let delivered = 0;
  if (next !== before) {
    if (next) load()[target.id] = { screenId: next, at: new Date().toISOString(), by: via };
    else delete load()[target.id];
    save();
    delivered = publish('reload', {}, { screenIds: [target.id] });
    logActivity('display.show', {
      req, data: { target: targetInfo(cfg, target.id).slug, screen: next ? targetInfo(cfg, next).slug : null, via, delivered },
    });
  }
  return [200, { ok: true, showing: next || null, delivered }];
}

/** Every screen and carousel that shows another one now, for the admin. */
export function listShowing(cfg) {
  return Object.keys(load()).flatMap((id) => {
    const t = targetInfo(cfg, id);
    const s = shownInstead(cfg, id);
    return t && s ? [{ id, name: t.name, screenId: s.id, screenName: s.name }] : [];
  });
}

/** Config saved: what names a deleted screen or carousel is forgotten. */
export function pruneShowing(cfg) {
  let changed = false;
  for (const [id, v] of Object.entries(load())) {
    if (isTargetId(cfg, id) && cfg.screens.some((s) => s.id === v.screenId)) continue;
    delete state[id];
    changed = true;
  }
  if (changed) save();
}

export function _resetShowing() {
  state = null;
  loadedFrom = null;
}
