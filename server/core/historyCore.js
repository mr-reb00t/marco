// What changed between two saved configs, for the change history (server/history.js): sections and screens by name, and
// the values of a short list of plain settings. Pure. Anything outside that list is only counted, so an address, a
// token or a setting added later never shows by accident; the admin puts the result into words (web/admin/historyText.ts).
import { stableStringify } from './lib/text.js';
import { redactSecrets } from './activityCore.js';

/** Settings whose old and new values are shown. Every one has a label in web/admin/historyText.ts. */
export const VALUE_FIELDS = Object.freeze([
  // per screen
  'name', 'slug',
  'screen.language', 'screen.fontScale', 'screen.theme', 'screen.style', 'screen.accent', 'screen.orientation', 'screen.touch',
  'screen.highContrast', 'screen.easyReading', 'screen.lessMotion',
  'screen.nightMode.enabled', 'screen.nightMode.from', 'screen.nightMode.to', 'screen.nightMode.dim', 'screen.nightMode.action',
  'layout.preset',
  'background.enabled', 'background.source', 'background.intervalSec', 'background.brightness', 'background.ambient',
  'calendar.enabled', 'calendar.view', 'calendar.weeks', 'calendar.weekStart', 'calendar.startOn', 'calendar.maxEventsPerDay', 'calendar.showLegend',
  'calendar.showLocation', 'calendar.showEndTime', 'calendar.hidePast',
  'datetime.enabled', 'datetime.clock', 'datetime.format24', 'datetime.showSeconds', 'datetime.clockSize',
  'weather.enabled', 'weather.forecastDays', 'news.enabled', 'news.rotateSec', 'todo.enabled', 'countdowns.enabled', 'countdowns.max',
  'message.enabled', 'message.text', 'alerts.enabled', 'alerts.sound', 'alerts.volume', 'privacy.hidePhotos',
  'canvas.background', 'canvas.touch', 'canvas.density', 'canvas.sidebar.side',
  // global
  'defaultScreen', 'calendar.mergeDuplicates', 'datetime.timezone',
  'weather.provider', 'weather.locationName', 'weather.units', 'news.maxItems',
  'localEvents.enabled', 'localEvents.name', 'birthdays.enabled', 'birthdays.name', 'birthdays.showAge',
  'homeassistant.enabled', 'immich.enabled', 'auth.passwordLoginEnabled', 'security.displayAccess', 'family.enabled', 'family.showPoints', 'family.meals.enabled',
  'family.money.enabled', 'family.money.currency', 'family.money.onFamilyPage',
  // things in a list
  '*.enabled', '*.name', '*.color', '*.emoji', '*.date', '*.refreshMin', '*.done', '*.hidden',
]);

/** Settings named without their value: addresses, code, accounts. Also labelled in web/admin/historyText.ts. */
export const NAMED_FIELDS = Object.freeze([
  'screen.customCss', 'screen.overlays', 'screen.decoration', 'screen.glass', 'background.rules', 'background.ambientVideo', 'calendar.sourceIds', 'privacy.schedule',
  'layout.simpleDay', 'admin.newsSeen', 'homeassistant.url', 'homeassistant.doorbell', 'immich.url', 'auth.allowedGoogleEmails', 'family.meals', 'family.money.allowances', 'family.money.rate',
  '*.url', '*.match', '*.privacy', '*.kind', '*.schedule', '*.days', '*.pos', '*.portrait', '*.props', '*.style', '*.steps', '*.options',
]);

const VALUES = new Set(VALUE_FIELDS);
const NAMED = new Set(NAMED_FIELDS);
/** Lines per change and changes per answer: a restore after months can touch everything. */
export const MAX_ITEMS = 12;
export const MAX_CHANGES = 60;
const MAX_NAME = 60;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => a === b || stableStringify(a) === stableStringify(b);

/**
 * Text the owner typed, safe to show: web addresses, email addresses (a Google calendar's id is one) and anything that
 * looks like a key are cut out, and it is kept short.
 */
export function safeText(v) {
  const s = redactSecrets(String(v ?? '').slice(0, 500))
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S+/gi, '…')
    .replace(/\S+\.ics\b\S*/gi, '…')
    .replace(/([^\s@<>()]+)@[^\s@<>()]+/g, '$1@…')
    .replace(/[A-Za-z0-9_-]{32,}/g, '…')
    .replace(/\s+/g, ' ')
    .trim();
  return s.length > MAX_NAME ? `${s.slice(0, MAX_NAME - 1)}…` : s;
}

const plain = (v) => (typeof v === 'boolean' || typeof v === 'number' ? v : v === undefined || v === null ? null : typeof v === 'string' ? safeText(v) : null);

/** What an entry of a list is called: its name, title or text; an icon rule by its emoji and first word. */
function nameOf(x) {
  if (Array.isArray(x.match)) return safeText([x.emoji, x.match[0]].filter(Boolean).join(' '));
  return safeText(x.name || x.title || x.text || x.body || (typeof x.match === 'string' ? x.match : ''));
}

const isList = (v) => Array.isArray(v) && v.every((x) => isObj(x) && typeof x.id === 'string');

/** Blocks stored only once they are set up, and what their settings are until then. */
const UNSET = { 'family.money': { enabled: false, allowances: {} } };

/** Adds to `out` ({ items, more }) what differs between two values at `path`. */
function diffValue(path, a, b, out) {
  a ??= UNSET[path];
  b ??= UNSET[path];
  if (same(a, b)) return;
  if (VALUES.has(path)) return void out.items.push({ op: 'value', field: path, from: plain(a), to: plain(b) });
  if (NAMED.has(path)) return void out.items.push({ op: 'set', field: path });
  // a list of things with an id (one side may be missing: the setting did not exist yet)
  if ((isList(a) || a === undefined) && (isList(b) || b === undefined) && (a?.length || b?.length)) return diffList(path, a ?? [], b ?? [], out);
  if (isObj(a) && isObj(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) diffValue(`${path}.${k}`, a[k], b[k], out);
    return;
  }
  out.more++;
}

function diffList(path, a, b, out) {
  const before = new Map(a.map((x) => [x.id, x]));
  const after = new Map(b.map((x) => [x.id, x]));
  // a card of a Personalizado screen has no name, only its kind
  const who = (x) => ({ list: path, name: path === 'canvas.items' ? '' : nameOf(x), ...(path === 'canvas.items' ? { kind: String(x.kind) } : {}) });
  for (const x of b) if (!before.has(x.id)) out.items.push({ op: 'added', ...who(x) });
  for (const x of a) if (!after.has(x.id)) out.items.push({ op: 'removed', ...who(x) });
  for (const x of b) {
    const p = before.get(x.id);
    if (!p || same(p, x)) continue;
    const fields = [];
    for (const k of new Set([...Object.keys(p), ...Object.keys(x)])) {
      if (same(p[k], x[k])) continue;
      const field = `*.${k}`;
      if (VALUES.has(field)) fields.push({ field, from: plain(p[k]), to: plain(x[k]) });
      else if (NAMED.has(field)) fields.push({ field });
    }
    out.items.push({ op: 'changed', ...who(x), ...(fields.length ? { fields } : {}) });
  }
  const kept = (list, other) => list.filter((x) => other.has(x.id)).map((x) => x.id).join('\n');
  if (kept(a, after) !== kept(b, before)) out.items.push({ op: 'order', list: path });
}

/** One change entry from what a section's diff collected, with the long tail counted in `more`. */
function entry(head, { items, more }) {
  return { ...head, what: 'changed', items: items.slice(0, MAX_ITEMS), more: more + Math.max(0, items.length - MAX_ITEMS) };
}

/**
 * What changed from `before` to `after` (both validated configs):
 *   { area: 'screens', screen, what: 'added' | 'removed' }            a screen came or went
 *   { area: 'screens', screen, section, what: 'changed', items, more } a section of a screen ('' = its name or address)
 *   { area, what: 'changed', items, more }                             a shared section
 * `items`: { op: 'value', field, from, to }, { op: 'set', field }, { op: 'added' | 'removed' | 'changed', list, name,
 * kind?, fields? } or { op: 'order', list }. `more`: other settings that changed and have no words here.
 * @returns {{ changes: object[], more: number }} at most MAX_CHANGES; `more` = how many were left out
 */
export function describeChanges(before, after) {
  const all = [];
  const old = new Map(before.screens.map((s) => [s.id, s]));
  const cur = new Map(after.screens.map((s) => [s.id, s]));
  for (const s of after.screens) if (!old.has(s.id)) all.push({ area: 'screens', screen: safeText(s.name), what: 'added' });
  for (const s of before.screens) if (!cur.has(s.id)) all.push({ area: 'screens', screen: safeText(s.name), what: 'removed' });
  for (const s of after.screens) {
    const p = old.get(s.id);
    if (!p || same(p, s)) continue;
    const screen = safeText(s.name);
    const own = { items: [], more: 0 };
    diffValue('name', p.name, s.name, own);
    diffValue('slug', p.slug, s.slug, own);
    if (own.items.length) all.push(entry({ area: 'screens', screen, section: '' }, own));
    for (const k of new Set([...Object.keys(p), ...Object.keys(s)])) {
      if (k === 'id' || k === 'name' || k === 'slug' || same(p[k], s[k])) continue;
      const out = { items: [], more: 0 };
      // a section one of the versions did not have yet: only that it changed
      if (isObj(p[k]) && isObj(s[k])) diffValue(k, p[k], s[k], out);
      all.push(entry({ area: 'screens', screen, section: k }, out));
    }
  }
  const order = (list, other) => list.filter((s) => other.has(s.id)).map((s) => s.id).join('\n');
  if (order(before.screens, cur) !== order(after.screens, old)) all.push(entry({ area: 'screens', screen: '' }, { items: [{ op: 'order', list: 'screens' }], more: 0 }));
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (k === 'version' || k === 'revision' || k === 'screens' || same(before[k], after[k])) continue;
    const out = { items: [], more: 0 };
    if (k === 'defaultScreen') {
      const name = (c) => c.screens.find((s) => s.id === c.defaultScreen)?.name;
      out.items.push({ op: 'value', field: k, from: plain(name(before)), to: plain(name(after)) });
    // (the admin's own preferences are only there once one of them is set)
    } else if (k === 'admin') diffValue(k, before[k] ?? {}, after[k] ?? {}, out);
    else diffValue(k, before[k], after[k], out);
    all.push(entry({ area: k }, out));
  }
  return { changes: all.slice(0, MAX_CHANGES), more: Math.max(0, all.length - MAX_CHANGES) };
}
