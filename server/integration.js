// GET /api/hooks/status: what the Home Assistant integration shows of Marco (homeassistant/integration), for a token
// with the `status` scope. Names and states only: never an address, a key, an account, an entity id or an event.
import crypto from 'node:crypto';
import { getConfig, getSecrets, updateSecrets } from './store.js';
import { getServerVersion, listDisplays } from './displays.js';
import { screenPrivacy } from './privacy.js';
import { sourceStatus } from './calendars.js';
import { shownInstead } from './showing.js';
import { carouselList, carouselMembers, carouselScreenNow } from './core/carousels.js';

/** An id of this install that never changes (Home Assistant tells two Marcos apart by it). Not a secret. */
function serverId() {
  let id = getSecrets().serverId;
  if (typeof id !== 'string' || !id) {
    id = crypto.randomUUID();
    updateSecrets((s) => { s.serverId = id; });
  }
  return id;
}

/** One screen or carousel: its displays together (online when any is, at night when any is). */
function targetRow(cfg, x, kind, displays) {
  const mine = displays.filter((d) => d.screenId === x.id);
  const live = mine.filter((d) => d.connected);
  const members = kind === 'carousel' ? carouselMembers(cfg, x) : [x.id];
  const instead = shownInstead(cfg, x.id);
  const now = instead?.id ?? (kind === 'carousel' ? live.find((d) => d.showingScreenId)?.showingScreenId || carouselScreenNow(cfg, x) : x.id);
  const nights = live.filter((d) => d.night !== null);
  const seen = mine.map((d) => d.lastSeen).filter(Boolean).sort().at(-1) ?? null;
  return {
    id: x.id, kind, slug: x.slug, name: x.name,
    // the screens behind it: itself, or a carousel's (messages and privacy mode go to screens)
    screens: members,
    online: live.length > 0, displays: live.length, lastSeen: seen,
    night: nights.length ? nights.some((d) => d.night) : null,
    // a carousel is private when all of its screens are
    privacy: members.length > 0 && members.every((id) => screenPrivacy(cfg, cfg.screens.find((s) => s.id === id)).active),
    // what it shows instead of its own (a screen id), or null; and the screen on display now
    showing: instead?.id ?? null,
    current: now || null,
  };
}

export function integrationStatus() {
  const cfg = getConfig();
  const displays = listDisplays();
  return {
    server: { id: serverId(), version: getServerVersion() },
    targets: [
      ...cfg.screens.map((s) => targetRow(cfg, s, 'screen', displays)),
      ...carouselList(cfg).map((c) => targetRow(cfg, c, 'carousel', displays)),
    ],
    // the calendars that are on: `problem` auth_failed, fetch_failed or parse_failed, null when the last read worked
    calendars: sourceStatus().filter((s) => s.enabled).map((s) => ({
      id: s.id, name: s.name, ok: s.ok !== false, lastSuccess: s.lastSuccess, problem: s.ok === false ? s.errorCode || 'fetch_failed' : null,
    })),
  };
}
