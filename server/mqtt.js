// MQTT: Marco says how its screens are and takes orders for them, for Home Assistant, Node-RED or anything on the
// household's broker. Off until set up. See docs/INTEGRATIONS.md ("MQTT") for the topics.
//
// - Retained: <base>/status (online, or offline by the last will) and one state per screen and carousel; the next event
//   of each screen only when the owner asks for it.
// - Orders go through the same functions as POST /api/hooks/* (announcements, night, reload, privacy, values, show), with
//   the same checks and the same number a minute, and are in the activity log as "token:MQTT".
// - The password is in secrets.json, tied to the broker and the user it was saved for.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { events, getConfig, getSecrets, paths, updateSecrets, writeFileAtomic } from './store.js';
import { logActivity, logActivityThrottled } from './activity.js';
import { MqttClient } from './lib/mqtt.js';
import { MQTT_DEFAULTS, discovery, jsonPayload, mqttTarget, parseCommandTopic, sanitizeMqtt, targetState, topics, valuePayload } from './core/mqttCore.js';
import { integrationStatus } from './integration.js';
import { listDisplays } from './displays.js';
import { checkRate } from './tokens.js';
import { handleCommand } from './routes/hooks.js';
import { handleAnnounce } from './routes/announce.js';
import { handlePrivacy } from './privacy.js';
import { handleShow } from './showing.js';
import { displayEvents } from './routes/public.js';
import { putValues } from './values.js';
import { parseValues } from './core/valuesCore.js';
import { findTarget, targetInfo, targetMembers } from './core/carousels.js';
import { defaultScreen } from './core/screens.js';
import { addDays, localDate } from './core/lib/tz.js';

export const MQTT_TIMING = { stateMs: 5000, eventsMs: 60_000, soonMs: 300 };
/** The longest order read, as POST /api/hooks/* (app.js). */
const PAYLOAD_MAX = 16 * 1024;
/** Values a minute: the hooks take 30 requests of 20 values. The other orders share the hooks' 30. */
const VALUES_PER_MIN = 600;

let client = null;
/** What the connection was made with: another one is another connection. */
let sig = '';
let timers = [];
let soon = null;
/** topic → what was last published there (retained), so only changes are sent. */
const said = new Map();
const info = { state: 'off', error: null, since: null, lastMessage: null };
let valueTimes = [];

const settings = (cfg = getConfig()) => ({ ...MQTT_DEFAULTS, ...cfg?.mqtt });
const passwordOf = (m) => {
  const s = getSecrets().mqtt;
  return typeof s?.password === 'string' && s.for === mqttTarget(m) ? s.password : '';
};

const connection = (m, password) => ({
  host: m.host, port: m.port, tls: m.tls, insecureTls: m.insecureTls, version: m.version, username: m.user, password,
});

// ---------------------------------------------------------------- the topics that are retained, across restarts

// A screen renamed or deleted, or discovery turned off while Marco was stopped: what is still on the broker is known
// from this file and taken back (an empty retained message deletes it).
const file = () => path.join(paths.data, 'mqtt.json');
function savedTopics() {
  try {
    const j = JSON.parse(fs.readFileSync(file(), 'utf8'));
    return j?.broker === mqttTarget(settings()) && Array.isArray(j.topics) ? j.topics.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
let kept = '';
function saveTopics() {
  const text = JSON.stringify({ broker: mqttTarget(settings()), topics: [...said.keys()].sort() });
  if (text === kept) return;
  kept = text;
  try { writeFileAtomic(file(), text); } catch (err) { console.warn('[mqtt] topics not saved:', err.message); }
}

function say(topic, payload) {
  if (said.get(topic) === payload) return;
  if (client?.publish(topic, payload, { qos: 1, retain: true })) said.set(topic, payload);
}
function unsay(topic) {
  if (client?.publish(topic, '', { qos: 1, retain: true })) said.delete(topic);
}

// ---------------------------------------------------------------- saying it

const slugOf = (cfg) => (id) => targetInfo(cfg, id)?.slug ?? null;

/** Everything that is retained now: Map topic → payload, without the next events. */
function currentState(cfg, m) {
  const T = topics(m.base);
  const { server, targets } = integrationStatus();
  const displays = listDisplays().filter((d) => d.connected);
  const out = new Map([[T.status, 'online']]);
  for (const row of targets) {
    const mine = displays.filter((d) => d.screenId === row.id);
    out.set(T.state(row.slug), JSON.stringify(targetState(row, mine, { slugOf: slugOf(cfg), screen: cfg.screens.find((s) => s.id === row.current) })));
    if (!m.discovery) continue;
    const opts = {
      base: m.base, prefix: m.discoveryPrefix, serverId: server.id, version: server.version, nextEvent: m.nextEvent, commands: m.commands,
      screens: cfg.screens.map((s) => ({ slug: s.slug, name: s.name })), lang: defaultScreen(cfg).screen.language,
    };
    for (const d of discovery(row, opts)) out.set(d.topic, d.payload);
  }
  return out;
}

const NO_EVENT = JSON.stringify({ title: null });
let nextEvents = new Map();
/** Which read of the next events is the last one: an older one that ends later is of before a change, and is dropped. */
let reading = 0;
/** The next event of each screen, with its calendars, filters and privacy mode, as its displays show it: Map topic → payload. */
async function readNextEvents(cfg, m) {
  const out = new Map();
  if (m.nextEvent) {
    const tz = cfg.datetime.timezone;
    const now = Date.now();
    const today = localDate(new Date(now), tz);
    for (const s of cfg.screens) {
      let e = null;
      try {
        const list = (await displayEvents(cfg, s, { from: today, to: addDays(today, 14) })).events;
        const at = (x) => (x.allDay ? Date.parse(`${x.start}T00:00:00Z`) : Date.parse(x.start));
        e = list.filter((x) => (x.allDay ? x.start > today : Date.parse(x.start) > now)).sort((a, b) => at(a) - at(b))[0] ?? null;
      } catch (err) { console.warn('[mqtt] events:', err.message); }
      out.set(topics(m.base).next(s.slug), e ? JSON.stringify({ title: e.title, start: e.start, end: e.end, all_day: e.allDay, location: e.location || '' }) : NO_EVENT);
    }
  }
  return out;
}

/** Publish what changed and take back what is no longer there. */
function publishState() {
  if (!client?.connected) return;
  const cfg = getConfig();
  const m = settings(cfg);
  const now = new Map([...currentState(cfg, m), ...nextEvents]);
  for (const [topic, payload] of now) say(topic, payload);
  for (const topic of [...said.keys()]) if (!now.has(topic)) unsay(topic);
  saveTopics();
}

/** Publish in a moment (an order was just carried out, the config was saved). */
function publishSoon() {
  soon ??= setTimeout(() => { soon = null; guarded(publishState); }, MQTT_TIMING.soonMs);
  soon.unref?.();
}
function guarded(fn) {
  try { fn(); } catch (err) { console.warn('[mqtt]', err.message); }
}

// ---------------------------------------------------------------- orders

const allowValue = (now = Date.now()) => {
  valueTimes = valueTimes.filter((x) => now - x < 60_000);
  if (valueTimes.length >= VALUES_PER_MIN) return false;
  valueTimes.push(now);
  return true;
};

const refused = (topic, reason) => {
  info.lastMessage = { topic, ok: false, reason, at: new Date().toISOString() };
  logActivityThrottled('mqtt.refused', `${topic}|${reason}`, { everyMs: 60_000, perMinute: 5 }, { actor: 'token:MQTT', level: 'warn', data: { topic: topic.slice(0, 200), reason: String(reason).slice(0, 200) } });
};

/** Carry out one order. Returns [status, body] as the hook of the same name. */
function run({ cmd, slug, key }, text) {
  const cfg = getConfig();
  if (cmd === 'value') {
    const p = parseValues({ values: [{ key, ...valuePayload(text) }] });
    if (p.error) return [400, { error: p.error }];
    const out = putValues(p.values, { by: 'MQTT' });
    return out.error ? [out.status, { error: out.error }] : [200, out];
  }
  const target = slug ? findTarget(cfg, slug) : null;
  if (slug && !target) return [400, { error: 'unknown screen' }];
  const word = text.trim().toLowerCase();
  const body = jsonPayload(text) ?? {};
  // what the topic names wins over what the message says. Alerts and private mode are for screens: a carousel's are its own
  const ids = target ? (cmd === 'announce' || cmd === 'privacy' ? targetMembers(cfg, target.id) : [target.id]) : body.screens;
  const req = { apiToken: { name: 'MQTT' }, body: { ...body, screens: ids } };
  if (cmd === 'show') {
    req.body = { target: target.id, screen: ['', 'home', 'none'].includes(word) ? null : text.trim() };
    return handleShow(req, 'mqtt');
  }
  if (cmd === 'privacy') {
    if (!body.mode) req.body.mode = word;
    return handlePrivacy(req, 'hook');
  }
  if (cmd === 'announce') {
    // plain text (Home Assistant's notify): the alert's title, or its text when it is long
    if (!jsonPayload(text)) req.body[text.trim().length > 120 ? 'body' : 'title'] = text;
    return handleAnnounce(req, 'hook');
  }
  if (cmd === 'night' && !body.mode) req.body.mode = word;
  return handleCommand(req, cmd);
}

function onMessage(topic, payload, { retain }) {
  const m = settings();
  const order = m.commands ? parseCommandTopic(topic, m.base) : null;
  if (!order) return;
  // an order kept by the broker would be carried out again at every connection; a value is the last known one
  if (retain && order.cmd !== 'value') return refused(topic, 'retained');
  if (!payload.length && order.cmd === 'value') return;
  if (payload.length > PAYLOAD_MAX) return refused(topic, 'too long');
  if (order.cmd === 'value' ? !allowValue() : !checkRate('mqtt').ok) return refused(topic, 'rate limited');
  let status = 500, body = {};
  try { [status, body] = run(order, payload.toString('utf8')); } catch (err) { console.warn('[mqtt] order failed:', err.message); }
  if (status !== 200) return refused(topic, body.details?.[0] ? `${body.details[0].path}: ${body.details[0].message}` : body.error || 'failed');
  info.lastMessage = { topic, ok: true, reason: '', at: new Date().toISOString() };
  publishSoon();
}

// ---------------------------------------------------------------- the connection

function connect(m) {
  const id = integrationStatus().server.id.replace(/-/g, '').slice(0, 12);
  const c = new MqttClient({ ...connection(m, passwordOf(m)), clientId: `marco-${id}`, will: { topic: topics(m.base).status, payload: 'offline', qos: 1, retain: true } });
  client = c;
  Object.assign(info, { state: 'connecting', error: null, since: null });
  c.on('connect', () => {
    const was = info.error;
    Object.assign(info, { state: 'connected', error: null, since: new Date().toISOString() });
    said.clear();
    // unknown payloads, so everything is said again and what is gone is taken back
    for (const topic of savedTopics()) said.set(topic, null);
    if (was) logActivity('mqtt.connected', { actor: 'system', data: { after: was } });
    if (m.commands) c.subscribe(topics(m.base).commands).then((ok) => { if (!ok && c.connected) info.error = 'subscribe'; });
    guarded(publishState);
    refreshEvents();
  });
  c.on('offline', (code) => {
    if (client !== c) return;
    if (info.state === 'connected' || !info.error) logActivityThrottled('mqtt.offline', code, { everyMs: 30 * 60_000, perMinute: 2 }, { actor: 'system', level: 'warn', data: { reason: code } });
    Object.assign(info, { state: 'offline', error: code, since: null });
  });
  c.on('message', onMessage);
  c.on('oversize', (topic) => refused(topic, 'too long'));
  c.start();
  timers = [setInterval(() => guarded(publishState), MQTT_TIMING.stateMs), setInterval(refreshEvents, MQTT_TIMING.eventsMs)];
  for (const t of timers) t.unref?.();
}

function refreshEvents() {
  const cfg = getConfig();
  const mine = ++reading;
  readNextEvents(cfg, settings(cfg)).then((out) => {
    if (mine !== reading) return;
    nextEvents = out;
    guarded(publishState);
  }).catch((err) => console.warn('[mqtt]', err.message));
}

/**
 * Private mode started or ended on some screens. What was read of one that is private now is taken back at once: reading
 * its calendars again may take a while, and the broker keeps what was said last.
 */
function onPrivacy(changed) {
  if (!client) return;
  const cfg = getConfig();
  const T = topics(settings(cfg).base);
  for (const { id, active } of changed) {
    const topic = T.next(cfg.screens.find((s) => s.id === id).slug);
    if (active && nextEvents.has(topic)) nextEvents.set(topic, NO_EVENT);
  }
  guarded(publishState);
  refreshEvents();
}

/** Leave the broker: says "offline" first, since a goodbye sends no last will. `forget`: take back the rest too. */
async function disconnect({ forget = false, base = settings().base } = {}) {
  const c = client;
  client = null;
  for (const t of timers) clearInterval(t);
  timers = [];
  if (soon) clearTimeout(soon);
  soon = null;
  Object.assign(info, { state: 'off', error: null, since: null });
  if (!c) return;
  c.removeAllListeners('offline');
  if (c.connected) {
    if (forget) for (const topic of said.keys()) c.publish(topic, '', { retain: true });
    c.publish(topics(base).status, forget ? '' : 'offline', { retain: true });
    if (forget) fs.rmSync(file(), { force: true });
  }
  said.clear();
  kept = '';
  // nothing read before is said to the next broker
  reading++;
  nextEvents = new Map();
  await c.stop();
}

const sigOf = (m) => (m.enabled && m.host ? JSON.stringify([connection(m, passwordOf(m)), m.base, m.commands]) : '');

/** Follow the settings: connect, connect again when they changed, or leave. */
export function applyMqtt({ prevBase } = {}) {
  const m = settings();
  const next = sigOf(m);
  if (next === sig) {
    if (client) { publishSoon(); refreshEvents(); }
    return Promise.resolve();
  }
  sig = next;
  // turned off, or another base topic: nothing of Marco stays on the broker
  const left = disconnect({ forget: !next || (prevBase !== undefined && prevBase !== m.base), base: prevBase ?? m.base });
  if (next) connect(m);
  return left;
}

events.on('config', (cfg, prev) => {
  if (!running) return;
  applyMqtt({ prevBase: settings(prev).base });
});

events.on('privacy', onPrivacy);

let running = false;
export function startMqtt() {
  running = true;
  applyMqtt();
}
export async function stopMqtt() {
  running = false;
  sig = '';
  await disconnect();
}

// ---------------------------------------------------------------- the admin

/** GET /api/admin/mqtt */
export function mqttStatus() {
  const m = settings();
  const s = getSecrets().mqtt;
  const targets = integrationStatus().targets.map((x) => ({ slug: x.slug, name: x.name, kind: x.kind }));
  return { state: info.state, error: info.error, since: info.since, lastMessage: info.lastMessage, targets, password: { set: Boolean(s?.password), otherUrl: Boolean(s?.password) && s.for !== mqttTarget(m) } };
}

/** Save ('' removes) the password, for the broker and user given (the page may not be saved yet). */
export function setMqttPassword(password, target, { req } = {}) {
  updateSecrets((s) => {
    if (password) s.mqtt = { password, for: mqttTarget(target) };
    else delete s.mqtt;
  });
  logActivity('mqtt.password', { req, data: { set: Boolean(password) } });
  mqttPasswordChanged();
}

/** The stored password was replaced by an import. */
export function mqttPasswordChanged() {
  if (running) applyMqtt();
}

/** The Test button: connect with these settings, say nothing, leave. { ok } or { ok: false, error }. */
export function testMqtt(raw, password) {
  const m = { ...MQTT_DEFAULTS, ...sanitizeMqtt(raw) };
  if (!m.host) return Promise.resolve({ ok: false, error: 'host' });
  const c = new MqttClient({ ...connection(m, password || passwordOf(m)), clientId: `marco-test-${crypto.randomBytes(4).toString('hex')}`, reconnect: false });
  return new Promise((resolve) => {
    c.once('connect', () => { resolve({ ok: true }); c.removeAllListeners('offline'); c.stop(); });
    c.once('offline', (code) => resolve({ ok: false, error: code }));
    c.start();
  });
}
