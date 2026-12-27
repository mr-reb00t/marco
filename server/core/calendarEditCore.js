// Which screens may add and change events (B1, screen.touchEdit) and what such a screen is told. Pure.
import { screenSourceIds } from './screens.js';

/**
 * Events may be added and changed on this screen now: its touch and "Añadir y editar eventos en esta pantalla" are on,
 * it is not private, and the display may tap (`trusted` false: open mode from outside the local network).
 */
export const screenEdits = (screen, { isPrivate, trusted }) => screen?.screen?.touch === true && screen.screen.touchEdit === true && !isPrivate && trusted !== false;

/**
 * DisplayConfig.calendarEdit, or null. `writable`: the calendars that can be written now (server/calendarWrite.js); a
 * screen offers only those it shows, so a new event always appears on it.
 */
export function displayCalendarEdit(cfg, screen, { isPrivate, trusted, writable }) {
  if (!screenEdits(screen, { isPrivate, trusted })) return null;
  const shown = new Set(screenSourceIds(cfg, screen));
  const calendars = writable.filter((s) => shown.has(s.id)).map(({ id, name, color, emoji }) => ({ id, name, color, emoji }));
  const members = (cfg.family?.enabled ? cfg.family.members ?? [] : []).map((m) => ({
    id: m.id, name: m.name, avatar: m.avatar || '', color: m.color, ...(calendars.some((c) => c.id === m.calendarId) ? { calendarId: m.calendarId } : {}),
  }));
  return { calendars, members };
}
