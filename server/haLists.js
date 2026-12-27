// Home Assistant's calendars and to-do lists: the calls (mapping in core/haLists.js). They go to the Home Assistant
// Marco is set up with (homeassistant.js: its address and token, no redirects, a timeout and a size cap).
//
// - Calendars: GET /api/calendars/<entity>?start=&end=, read only.
// - Lists: the items over the WebSocket (`todo/item/list`), or `todo.get_items` over REST where there is no WebSocket.
//   While the mirror (haLive.js) is connected each list is also subscribed to (`todo/item/subscribe`), so a change in
//   Home Assistant shows at once; the refresher still reads it every 5 minutes. Ticking is `todo.update_item`, adding
//   `todo.add_item`, each only when the entity says it supports it.
import * as ha from './homeassistant.js';
import { hasWebSocket } from './haWs.js';
import { getConfig } from './store.js';
import { HA_CALENDAR_RE, HA_TODO_RE, TODO_CREATE, TODO_UPDATE, haEvents, haTaskItems, haTodoEntities } from './core/haLists.js';

/** A failed call: `code` is not_linked, auth_failed, not_found or unavailable. The text never has an address or a token. */
class HaListError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

function fail(err, what) {
  if (err instanceof HaListError) return err;
  if (err?.status === 401 || err?.code === 'auth') return new HaListError('auth_failed', 'Home Assistant refused the token');
  if (err?.status === 404 || err?.code === 'not_found') return new HaListError('not_found', `${what} is not in Home Assistant any more`);
  return new HaListError('unavailable', err?.status ? `Home Assistant answered HTTP ${err.status}` : 'Home Assistant did not answer');
}

const ready = () => {
  if (!ha.haUsable()) throw new HaListError('not_linked', 'Home Assistant is not set up');
};

/** The events of a calendar between two instants (Date), as core haEvents(). */
export async function listHaEvents(entity, from, to) {
  if (!HA_CALENDAR_RE.test(entity)) throw new HaListError('not_found', 'not a calendar');
  ready();
  try {
    return haEvents(await ha.calendarEvents(entity, from, to));
  } catch (err) {
    throw fail(err, 'The calendar');
  }
}

/** entity → supported_features, from its last read */
const features = new Map();
const can = (entity, bit) => ha.haUsable() && ((features.get(entity) ?? 0) & bit) !== 0;
export const haListWritable = (entity) => can(entity, TODO_UPDATE);
export const haListTakesNew = (entity) => can(entity, TODO_CREATE);

/** The open items of a list, as cached tasks. */
export async function listHaTasks(entity) {
  if (!HA_TODO_RE.test(entity)) throw new HaListError('not_found', 'not a to-do list');
  ready();
  try {
    const st = await ha.getState(entity);
    features.set(entity, Number(st?.attributes?.supported_features) || 0);
    if (st?.state === 'unavailable') throw new HaListError('unavailable', 'the list is not available');
    let items;
    if (hasWebSocket()) items = (await ha.wsCommand({ type: 'todo/item/list', entity_id: entity }))?.items;
    else {
      const r = await ha.haPost('/api/services/todo/get_items?return_response', { entity_id: entity, status: ['needs_action'] });
      items = r?.service_response?.[entity]?.items;
    }
    return haTaskItems(items, getConfig()?.datetime?.timezone);
  } catch (err) {
    throw fail(err, 'The list');
  }
}

/** Mark an item done, or open again. */
export async function setHaTaskDone(entity, item, done) {
  try {
    await ha.haPost('/api/services/todo/update_item', { entity_id: entity, item, status: done ? 'completed' : 'needs_action' });
  } catch (err) {
    throw fail(err, 'The list');
  }
}

export async function addHaTask(entity, text) {
  try {
    await ha.haPost('/api/services/todo/add_item', { entity_id: entity, item: text });
  } catch (err) {
    throw fail(err, 'The list');
  }
}

// ---- live lists ---------------------------------------------------------------------------------------------------

/** entity → { unsubscribe() } or a pending marker, for the mirror connection open now */
let subs = new Map();

/**
 * Subscribe to the lists of the saved config over the mirror's connection, and drop those no longer shown. `onChange(
 * entity)` runs when one changes. Call it when the mirror connects (`fresh`: the old subscriptions went with the old
 * connection) and after a config save.
 */
export function followHaLists(onChange, { fresh = false } = {}) {
  if (fresh) subs = new Map();
  const mine = subs;
  const want = new Set(ha.haUsable() ? haTodoEntities(getConfig()) : []);
  for (const [entity, s] of mine) {
    if (want.has(entity)) continue;
    mine.delete(entity);
    s.unsubscribe?.();
  }
  for (const entity of want) {
    if (mine.has(entity)) continue;
    const pending = {};
    mine.set(entity, pending);
    let first = true;
    ha.wsSubscribe({ type: 'todo/item/subscribe', entity_id: entity }, () => {
      // the first event is the list as it is now, which the refresher reads anyway
      if (first) first = false;
      else onChange(entity);
    }).then((s) => {
      if (mine.get(entity) === pending) mine.set(entity, s);
      else s.unsubscribe();
    }, () => {
      // not connected, or an entity that is not there: read every 5 minutes, tried again at the next connection or save
      if (mine.get(entity) === pending) mine.delete(entity);
    });
  }
}

export function _resetHaLists() {
  features.clear();
  subs = new Map();
}
