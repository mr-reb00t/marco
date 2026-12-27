// Watching over the screens and the calendars (core/watchCore.js decides, this file looks and delivers). Every minute:
// which displays are connected (displays.js), which calendars fail (calendars.js). A problem is told once, and once
// more when it is over: on the other screens, to a webhook of the owner and to Home Assistant, as chosen. A message
// that does not get through is tried again a few times (RETRY_AFTER_MS), also after a restart.
//
// The webhook's address may carry a token, so it lives in secrets.json with the secret that signs its messages
// (secrets.watch = { url, secret }); the admin only gets its host back. The secret is made for one address: another
// address gets another secret. Requests go through lib/http.js `guard`: no loopback, link-local or metadata addresses,
// checked on the resolved address, and no redirects.
import crypto from 'node:crypto';
import { getConfig, getSecrets, updateSecrets } from './store.js';
import { listDisplays } from './displays.js';
import { sourceStatus } from './calendars.js';
import { request } from './lib/http.js';
import { haPost, haUsable } from './homeassistant.js';
import { logActivity } from './activity.js';
import { screenPrivacy } from './privacy.js';
import { targetInfo, targetMembers } from './core/carousels.js';
import { RESERVED_SOURCE_IDS } from './core/defaults.js';
import { defaultScreen } from './core/screens.js';
import { inQuiet, noticesOf } from './core/noticesCore.js';
import { noticeText } from './core/lib/i18n.js';
import { afterFailure, learn, learnedHours, newLearning, QUEUE_MAX, signedText, watchEvent, watchLook, watchWords, webhookUrlError } from './core/watchCore.js';
import { PUBLIC_UA } from './lib/publicText.js';
import { noticeState, noticesChanged, say } from './noticeState.js';

const TICK_MS = 60_000;
/** Longer than this between two looks: the server was asleep, and so what it did not see says nothing. */
const GAP_MS = 5 * TICK_MS;

let clock = () => Date.now();
let displays = listDisplays;
let sources = sourceStatus;
let post = request;
let toHa = haPost;
let haReady = haUsable;
/** Since when this server has been looking without a gap. */
let watchingSince = 0;
let lastLook = 0;
let sending = null;

/** Tests replace what is seen and where messages go; no argument restores it all. */
export function setWatchDeps(d = {}) {
  clock = d.now || (() => Date.now());
  displays = d.displays || listDisplays;
  sources = d.sources || sourceStatus;
  post = d.post || request;
  toHa = d.ha || haPost;
  haReady = d.haReady || haUsable;
  watchingSince = 0;
  lastLook = 0;
  sending = null;
}

const memory = () => {
  const st = noticeState();
  st.watch ??= {};
  const w = st.watch;
  w.problems ??= {};
  w.last ??= {};
  w.learn ??= {};
  if (!Array.isArray(w.queue)) w.queue = [];
  return w;
};

/** The screens and carousels to watch that have, or had, a display: [{ id, name, online, lastSeen }]. */
function watchedScreens(cfg, s) {
  const out = new Map();
  for (const d of displays()) {
    const info = targetInfo(cfg, d.screenId);
    if (!info || (s.screenIds.length && !targetMembers(cfg, d.screenId).some((id) => s.screenIds.includes(id)))) continue;
    const t = out.get(info.id) ?? { id: info.id, name: info.name, online: false, lastSeen: 0 };
    t.online ||= d.connected;
    t.lastSeen = Math.max(t.lastSeen, Date.parse(d.lastSeen) || 0);
    out.set(info.id, t);
  }
  return [...out.values()];
}

/** One look, every minute (server/notices.js). */
export function tickWatch() {
  const cfg = getConfig();
  const n = noticesOf(cfg);
  const w = n.watch;
  const now = clock();
  if (w.screens.enabled || w.calendars.enabled) {
    if (!watchingSince || now - lastLook > GAP_MS) watchingSince = now;
    lastLook = now;
    look(cfg, n, now);
  } else {
    watchingSince = 0;
    const m = memory();
    if (Object.keys(m.problems).length || Object.keys(m.learn).length) {
      m.problems = {};
      m.learn = {};
      noticesChanged(true);
    }
  }
  return runQueue();
}

function look(cfg, n, now) {
  const m = memory();
  const tz = cfg.datetime.timezone;
  const w = n.watch;
  const isQuiet = (t) => inQuiet(n.quiet, t, tz);
  const screens = w.screens.enabled ? watchedScreens(cfg, w.screens).map((s) => ({ ...s, offlineSince: Math.max(s.lastSeen, watchingSince) })) : [];
  let changed = false;
  for (const s of screens) {
    // while a problem is open, "off" is the problem, not the habit
    if (!m.problems[`screen:${s.id}`]?.told) changed = learn((m.learn[s.id] ??= newLearning()), s.online, now, tz) || changed;
  }
  if (w.screens.enabled) for (const id of Object.keys(m.learn)) if (!screens.some((s) => s.id === id)) delete m.learn[id];
  const calendars = !w.calendars.enabled ? [] : sources()
    .filter((s) => s.enabled && !RESERVED_SOURCE_IDS.includes(s.id))
    .map((s) => ({ id: s.id, name: s.name, ok: s.ok, failingSince: Math.max(Date.parse(s.lastSuccess) || 0, watchingSince) }));
  const open = JSON.stringify(m.problems);
  const messages = watchLook(m, { screens, calendars }, { now, tz, screenMinutes: w.screens.minutes, calendarMinutes: w.calendars.minutes, hours: w.screens.hours, isQuiet });
  for (const msg of messages) deliver(cfg, w, m, msg, now);
  if (messages.length || changed || JSON.stringify(m.problems) !== open) noticesChanged(messages.length > 0);
}

/** The words for a webhook and Home Assistant: the language of the main screen. */
const ownWords = (cfg, msg, now) => {
  const s = defaultScreen(cfg);
  return watchWords(msg, { lang: s.screen.language, tz: cfg.datetime.timezone, now, format24: s.datetime.format24 !== false });
};

function deliver(cfg, w, m, msg, now) {
  const problem = msg.kind === 'problem';
  logActivity(problem ? 'watch.problem' : 'watch.recovered', {
    actor: 'system', level: problem ? 'warn' : 'info', data: { what: msg.type, names: msg.subjects.map((s) => s.name).slice(0, 10) },
  });
  if (w.announce) {
    // on another screen: not on the ones that are away (they would show it when they are back)
    const away = new Set(msg.type === 'screen' && problem ? msg.subjects.flatMap((s) => [s.id, ...(targetMembers(cfg, s.id) ?? [])]) : []);
    const ids = cfg.screens.filter((s) => (!w.announceScreenIds.length || w.announceScreenIds.includes(s.id)) && !away.has(s.id) && !screenPrivacy(cfg, s, new Date(now)).active).map((s) => s.id);
    if (ids.length) {
      say({
        screenIds: ids, kind: 'watch', by: 'watch', extra: { look: 'quiet' },
        make: (lang, format24) => {
          const x = watchWords(msg, { lang, tz: cfg.datetime.timezone, now, format24 });
          return { title: x.title.slice(0, 120), body: x.body, emoji: problem ? '⚠️' : '✅', style: problem ? 'warning' : 'success', durationSec: 900, sound: false };
        },
      });
    }
  }
  const words = ownWords(cfg, msg, now);
  const payload = {
    event: watchEvent(msg), at: new Date(now).toISOString(), title: words.title, text: [words.title, words.body].filter(Boolean).join('. '),
    subjects: msg.subjects.map((s) => ({ id: s.id, name: s.name, since: new Date(s.since).toISOString() })),
  };
  if (w.webhook && webhook().url) enqueue(m, 'webhook', payload, now);
  if (w.ha !== 'off') {
    // one notification per kind of problem in Home Assistant, which also names the ones still open
    const rest = Object.entries(m.problems).filter(([k, p]) => p.told && k.startsWith(`${msg.type}:`) && !msg.subjects.some((s) => `${msg.type}:${s.id}` === k));
    const more = rest.length ? ownWords(cfg, { kind: 'problem', type: msg.type, subjects: rest.map(([k, p]) => ({ id: k, name: p.name, since: p.since })) }, now) : null;
    enqueue(m, 'ha', { ...payload, mode: w.ha, note: [words.body, more ? `${more.title}. ${more.body}` : ''].filter(Boolean).join('\n'), id: `marco_${msg.type}` }, now);
  }
}

const enqueue = (m, channel, payload, now) => {
  m.queue.push({ id: crypto.randomUUID(), channel, payload, tries: 0, nextAt: now });
  if (m.queue.length > QUEUE_MAX) m.queue.splice(0, m.queue.length - QUEUE_MAX);
};

// ---- sending -------------------------------------------------------------------------------------------------------

const webhook = () => {
  const s = getSecrets()?.watch;
  return s?.url && s?.secret ? s : { url: '', secret: '' };
};

/** The signature of a body: HMAC-SHA256 of "<seconds>.<body>" with the webhook's secret. */
export const signature = (secret, seconds, body) => crypto.createHmac('sha256', secret).update(signedText(seconds, body)).digest('hex');

class SendError extends Error {
  /** `final`: trying again will not help */
  constructor(code, final = false) { super(code); this.code = code; this.final = final; }
}

async function sendWebhook(id, payload) {
  const { url, secret } = webhook();
  if (!url) throw new SendError('no_webhook', true);
  const body = JSON.stringify({ id, ...payload });
  const t = Math.floor(clock() / 1000);
  let res;
  try {
    res = await post(url, {
      method: 'POST', body, timeout: 10_000, throwOnError: false, guard: true, redirect: 'error',
      headers: {
        'content-type': 'application/json', 'content-length': String(Buffer.byteLength(body)), 'user-agent': PUBLIC_UA,
        'x-marco-event': payload.event, 'x-marco-delivery': id, 'x-marco-signature': `t=${t},v1=${signature(secret, t, body)}`,
      },
    });
  } catch (err) {
    throw new SendError(err.blocked ? 'address_not_allowed' : err.redirect ? 'redirect' : /^Timeout/.test(err.message) ? 'timeout' : 'no_connection', Boolean(err.blocked || err.redirect));
  }
  if (res.status >= 200 && res.status < 300) return;
  throw new SendError(`http_${res.status}`, res.status >= 400 && res.status < 500 && ![408, 425, 429].includes(res.status));
}

async function sendHa(id, { mode, note, id: notificationId, ...payload }) {
  if (!haReady()) throw new SendError('ha_off');
  try {
    if (mode === 'event') await toHa('/api/events/marco_watch', { id, ...payload });
    else await toHa('/api/services/persistent_notification/create', { title: payload.title, message: note || payload.title, notification_id: notificationId });
  } catch (err) {
    throw new SendError(err.status ? `http_${err.status}` : 'no_connection', err.status === 401);
  }
}

const send = (job) => (job.channel === 'webhook' ? sendWebhook(job.id, job.payload) : sendHa(job.id, job.payload));

/** Sends what is due, one at a time. A message that fails waits longer each time, then is given up. */
export function runQueue() {
  sending ??= (async () => {
    const m = memory();
    for (const job of m.queue.filter((j) => j.nextAt <= clock())) {
      let next = null;
      try {
        await send(job);
      } catch (err) {
        next = err.final ? null : afterFailure(job, clock());
        if (!next) logActivity('watch.failed', { actor: 'system', level: 'warn', data: { channel: job.channel, error: err.code || 'failed' } });
      }
      const i = m.queue.findIndex((j) => j.id === job.id);
      if (i >= 0) { if (next) m.queue[i] = next; else m.queue.splice(i, 1); }
      noticesChanged(true);
    }
  })().finally(() => { sending = null; });
  return sending;
}

// ---- admin ---------------------------------------------------------------------------------------------------------

const hostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };
export const webhookStatus = () => ({ set: Boolean(webhook().url), host: hostOf(webhook().url) });

/**
 * Saves the webhook's address ('' removes it). Every save makes a new secret, answered this once: { set, host, secret? }
 * or { error }.
 */
export function saveWebhook(url) {
  const u = typeof url === 'string' ? url.trim() : null;
  if (u === null) return { error: 'url must be a string' };
  if (!u) {
    updateSecrets((s) => { delete s.watch; });
    const m = memory();
    m.queue = m.queue.filter((j) => j.channel !== 'webhook');
    noticesChanged(true);
    return webhookStatus();
  }
  const bad = webhookUrlError(u);
  if (bad) return { error: bad };
  const secret = `mw_${crypto.randomBytes(32).toString('base64url')}`;
  updateSecrets((s) => { s.watch = { url: new URL(u).href, secret }; });
  return { ...webhookStatus(), secret };
}

/** For the Estado page: each watched screen with what Marco knows of it, and where messages go. */
export function watchStatus() {
  const cfg = getConfig();
  const w = noticesOf(cfg).watch;
  const m = memory();
  return {
    screens: watchedScreens(cfg, w.screens).map((s) => ({
      id: s.id, name: s.name, online: s.online, lastSeen: s.lastSeen ? new Date(s.lastSeen).toISOString() : null,
      hours: learnedHours(m.learn[s.id]), told: Boolean(m.problems[`screen:${s.id}`]?.told),
    })),
    webhook: webhookStatus(),
    haReady: haReady(),
    waiting: m.queue.length,
  };
}

/** "Probar": a test message by each way that is on. { announce?, webhook?, ha? } = 'ok' or an error code. */
export async function testWatch({ announce = false, announceScreenIds = [], webhook: hook = false, ha = 'off' } = {}) {
  const cfg = getConfig();
  const lang = defaultScreen(cfg).screen.language;
  const out = {};
  if (announce) {
    const n = say({
      screenIds: announceScreenIds, kind: 'watch', by: 'watch', extra: { look: 'quiet' },
      make: (l) => ({ title: noticeText('test', l), body: noticeText('test_body', l), emoji: '👋', style: 'info', durationSec: 30, sound: false }),
    });
    out.announce = n ? 'ok' : 'no_screens';
  }
  const payload = { event: 'test', at: new Date(clock()).toISOString(), title: noticeText('test', lang), text: noticeText('test_body', lang), subjects: [] };
  const id = crypto.randomUUID();
  const one = (p) => p.then(() => 'ok', (err) => err.code || 'failed');
  if (hook) out.webhook = await one(sendWebhook(id, payload));
  if (ha !== 'off') out.ha = await one(sendHa(id, { ...payload, mode: ha, note: payload.text, id: 'marco_test' }));
  return out;
}
