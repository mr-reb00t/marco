// MQTT (server/mqtt.js): the settings (config.mqtt), the topics and what is said on them. Pure.
import { VALUE_KEY_RE } from './canvasCore.js';
import { t } from './lib/i18n.js';

export const MQTT_DEFAULTS = Object.freeze({
  enabled: false, host: '', port: 1883, tls: false, insecureTls: false, user: '', version: 4, base: 'marco', commands: true,
  /** the next event of each screen: personal, so off until asked for */
  nextEvent: false,
  discovery: false, discoveryPrefix: 'homeassistant',
});
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const HOST = /^(?:[A-Za-z0-9_][A-Za-z0-9_-]{0,62}(?:\.|$))+$/;
const IPV6 = /^[0-9a-f:.]{2,45}$/i;
export const isMqttHost = (h) => typeof h === 'string' && ((h.length <= 253 && HOST.test(h)) || (h.includes(':') && IPV6.test(h)));
/** One or more levels of letters, digits, "_" and "-": "marco", "home/marco". */
export const isBaseTopic = (v) => typeof v === 'string' && v.length <= 100 && /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+){0,5}$/.test(v);

/** config.mqtt cleaned: undefined while nothing is set. */
export function sanitizeMqtt(raw, err = () => {}, path = 'mqtt') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { err(path, 'expected object'); return undefined; }
  const D = MQTT_DEFAULTS;
  const bool = (k) => {
    if (raw[k] === undefined) return D[k];
    if (typeof raw[k] !== 'boolean') { err(`${path}.${k}`, 'expected boolean'); return D[k]; }
    return raw[k];
  };
  const text = (k, ok, message, d = D[k]) => {
    const v = raw[k] === undefined ? d : typeof raw[k] === 'string' ? raw[k].trim() : null;
    if (v === null || (v && !ok(v))) { err(`${path}.${k}`, message); return d; }
    return v;
  };
  const enabled = bool('enabled');
  const host = text('host', isMqttHost, 'invalid host');
  if (enabled && !host) err(`${path}.host`, 'required');
  let port = raw.port === undefined ? D.port : raw.port;
  if (!Number.isInteger(port) || port < 1 || port > 65535) { err(`${path}.port`, 'must be between 1 and 65535'); port = D.port; }
  let version = raw.version === undefined ? D.version : raw.version;
  if (version !== 4 && version !== 5) { err(`${path}.version`, 'must be 4 or 5'); version = D.version; }
  const out = {
    enabled, host, port, tls: bool('tls'), insecureTls: bool('insecureTls'), version,
    // eslint-disable-next-line no-control-regex
    user: text('user', (v) => v.length <= 200 && !/[\u0000-\u001f]/.test(v), 'invalid user name'),
    base: text('base', isBaseTopic, 'invalid topic') || D.base, commands: bool('commands'), nextEvent: bool('nextEvent'),
    discovery: bool('discovery'), discoveryPrefix: text('discoveryPrefix', isBaseTopic, 'invalid topic') || D.discoveryPrefix,
  };
  return Object.keys(D).every((k) => out[k] === D[k]) ? undefined : out;
}

/** What a stored password is for: it is only sent to that broker and that user. */
export const mqttTarget = (m) => `${m?.tls ? 'tls' : 'tcp'}://${m?.host ?? ''}:${m?.port ?? ''}|${m?.user ?? ''}`;

// ---------------------------------------------------------------- topics

export const topics = (base) => ({
  status: `${base}/status`,
  state: (slug) => `${base}/${slug}/state`,
  next: (slug) => `${base}/${slug}/next_event`,
  /** every command: for all the screens, for one, and values */
  commands: [`${base}/+/set`, `${base}/+/+/set`],
});

export const MQTT_COMMANDS = ['night', 'privacy', 'reload', 'identify', 'show', 'announce'];

/**
 * A command topic: { cmd, slug } (`slug` '' = every screen), { cmd: 'value', key }, or null when it is not one.
 * <base>/<command>/set, <base>/<slug>/<command>/set, <base>/value/<key>/set
 */
export function parseCommandTopic(topic, base) {
  if (typeof topic !== 'string' || !topic.startsWith(`${base}/`) || !topic.endsWith('/set')) return null;
  const parts = topic.slice(base.length + 1, -4).split('/');
  if (parts.length === 2 && parts[0] === 'value') return VALUE_KEY_RE.test(parts[1]) ? { cmd: 'value', key: parts[1] } : null;
  const [cmd, slug] = parts.length === 1 ? [parts[0], ''] : [parts[1], parts[0]];
  if (parts.length > 2 || !MQTT_COMMANDS.includes(cmd) || (parts.length === 2 && !slug) || (cmd === 'show' && !slug)) return null;
  return { cmd, slug };
}

/** A payload that is a JSON object, or null. */
export function jsonPayload(text) {
  if (!text.trimStart().startsWith('{')) return null;
  try { const v = JSON.parse(text); return isObj(v) ? v : null; } catch { return null; }
}

/** The value in a value payload: { value, unit?, label? }, a number, true/false, or text. */
export function valuePayload(text) {
  const o = jsonPayload(text);
  if (o && 'value' in o) return { value: o.value, ...(o.unit === undefined ? {} : { unit: o.unit }), ...(o.label === undefined ? {} : { label: o.label }) };
  const s = text.trim();
  if (s !== '' && s.length < 25 && /^-?\d+(\.\d+)?(e[+-]?\d+)?$/i.test(s)) return { value: Number(s) };
  return { value: s === 'true' ? true : s === 'false' ? false : text };
}

// ---------------------------------------------------------------- what is said

/**
 * The state of a screen or carousel as it is published. `row`: integration.js; `displays`: its connected displays;
 * `slugOf(id)`; `screen`: the profile on show, for its night brightness.
 */
export function targetState(row, displays, { slugOf, screen }) {
  const night = row.online ? row.night : null;
  const override = displays.map((d) => d.nightOverride).find((x) => x === 'on' || x === 'off');
  // the display darkens the page to this at night; a page cannot read the panel's own backlight
  const dim = screen?.screen?.nightMode;
  return {
    online: row.online, displays: row.displays, night, night_mode: override ?? 'auto', private: row.privacy,
    screen: row.current ? slugOf(row.current) : null, showing: row.showing ? slugOf(row.showing) : null,
    brightness: night === null ? null : night && dim ? (dim.action === 'black' ? 0 : Math.round(dim.dim * 100)) : 100,
    last_seen: row.lastSeen,
  };
}

/** Home Assistant MQTT discovery for one screen or carousel: [{ topic, payload }], retained. */
export function discovery(row, { base, prefix, serverId, version, screens, nextEvent, commands, lang }) {
  const T = topics(base);
  const uid = `marco_${serverId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)}_${row.id}`;
  const state = T.state(row.slug);
  const set = (cmd) => `${base}/${row.slug}/${cmd}/set`;
  const w = (k) => t(k, lang);
  const up = { availability: [{ topic: T.status }] };
  const live = { availability: [{ topic: T.status }, { topic: state, value_template: "{{ 'online' if value_json.online else 'offline' }}" }], availability_mode: 'all' };
  const pick = (k) => `{{ value_json.${k} }}`;
  const onOff = (k) => `{{ 'ON' if value_json.${k} else 'OFF' }}`;
  const names = Object.fromEntries(screens.map((s) => [s.slug, s.name]));
  const slugs = Object.fromEntries(screens.map((s) => [s.name, s.slug]));
  // Jinja reads a JSON object of strings as a dictionary
  const dict = (o) => JSON.stringify(o).replace(/\{\{|\}\}|\{%|%\}/g, ' ');
  const list = [
    ['binary_sensor', 'online', { ...up, name: w('mqttOnline'), device_class: 'connectivity', entity_category: 'diagnostic', state_topic: state, value_template: onOff('online') }],
    ['binary_sensor', 'night', { ...live, name: w('mqttNight'), icon: 'mdi:weather-night', state_topic: state, value_template: onOff('night') }],
    ['sensor', 'screen', { ...live, name: w('mqttScreen'), icon: 'mdi:monitor', state_topic: state, value_template: `{% set names = ${dict(names)} %}{{ names.get(value_json.screen, value_json.screen) }}` }],
    ['sensor', 'brightness', { ...live, name: w('mqttBrightness'), icon: 'mdi:brightness-6', unit_of_measurement: '%', entity_category: 'diagnostic', state_topic: state, value_template: pick('brightness') }],
    ...(nextEvent && row.kind === 'screen' ? [['sensor', 'next_event', {
      ...up, name: w('mqttNextEvent'), icon: 'mdi:calendar', state_topic: T.next(row.slug), value_template: "{{ value_json.title or '' }}", json_attributes_topic: T.next(row.slug),
    }]] : []),
    ...(commands ? [
      ['switch', 'privacy', { ...up, name: w('mqttPrivacy'), icon: 'mdi:eye-off', state_topic: state, value_template: onOff('private'), command_topic: set('privacy') }],
      ['select', 'night_mode', { ...live, name: w('mqttNightMode'), icon: 'mdi:theme-light-dark', options: ['auto', 'on', 'off'], state_topic: state, value_template: pick('night_mode'), command_topic: set('night') }],
      ['select', 'show', {
        ...up, name: w('mqttShow'), icon: 'mdi:monitor-shimmer', options: [...new Set(screens.map((s) => s.name))], state_topic: state, command_topic: set('show'),
        value_template: `{% set names = ${dict(names)} %}{{ names.get(value_json.screen) }}`, command_template: `{% set slugs = ${dict(slugs)} %}{{ slugs.get(value) }}`,
      }],
      ['button', 'reload', { ...live, name: w('mqttReload'), icon: 'mdi:refresh', command_topic: set('reload') }],
      ['button', 'identify', { ...live, name: w('mqttIdentify'), device_class: 'identify', command_topic: set('identify') }],
      ['notify', 'announce', { ...up, name: w('mqttAnnounce'), command_topic: set('announce') }],
    ] : []),
  ];
  const device = { identifiers: [uid], name: `Marco ${row.name}`, manufacturer: 'Marco', model: w(row.kind === 'carousel' ? 'mqttCarousel' : 'mqttScreen'), sw_version: version };
  return list.map(([component, key, body]) => ({
    topic: `${prefix}/${component}/${uid}/${key}/config`,
    payload: JSON.stringify({ unique_id: `${uid}_${key}`, object_id: `marco_${row.slug.replace(/-/g, '_')}_${key}`, ...body, device }),
  }));
}
