// Events from a photo, a PDF or a text, for the admin (Eventos locales) and the phone pages: reads the document with the
// provider the owner set up (config.ai and its key in secrets.json) or with Marco's own date reader, marks what the
// calendars already have, and saves what the person kept through calendarWrite.js. The rules are core/eventImportCore.js
// and core/eventText.js.
//
// The document lives in the memory of one request: it is never written to disk, and neither it nor the model's answer
// is ever in a log or in an error. One document at a time per person, a few at once in all, HOURLY per person.
import { originOf } from './core/lib/url.js';
import { getConfig, getSecrets, updateSecrets } from './store.js';
import { requestBuffer } from './lib/http.js';
import { logActivity } from './activity.js';
import { getDetailedEvents } from './calendars.js';
import { createEvent, writableSources } from './calendarWrite.js';
import { screenPrivacy } from './privacy.js';
import { householdLang } from './core/familyAccessCore.js';
import { sourcePrivacyMode } from './core/privacy.js';
import { addDays, localDate } from './core/lib/tz.js';
import { readEvents } from './core/eventText.js';
import {
  addressAllowed, AI_KEY_RE, aiSettings, answerText, buildRequest, failureOf, IMPORT_LIMITS, markDuplicates, readAnswer, sanitizeAi,
} from './core/eventImportCore.js';

export const HOURLY = 40;
const AT_ONCE = 3;
/** A model at home may take minutes on a small computer. */
const TIMEOUT = { local: 5 * 60_000, away: 2 * 60_000 };
const TEST_TIMEOUT = 60_000;
/** Existing events are compared this far ahead. */
const DUP_DAYS = 180;

/** HTTP status of each reason a document could not be read. */
export const IMPORT_STATUS = Object.freeze({
  empty: 400, bad_image: 400, too_large: 413, needs_provider: 409, busy: 409, rate_limited_here: 429,
  no_provider: 409, key_missing: 409, bad_key: 502, no_credit: 502, rate_limited: 502, model_missing: 502, no_vision: 409, refused: 502, provider_error: 502,
  bad_answer: 502, timeout: 504, unreachable: 502, not_local: 409, not_public: 409, redirect: 502,
});
export class ImportError extends Error {
  constructor(code) {
    super(code);
    this.code = code;
    this.status = IMPORT_STATUS[code] ?? 500;
  }
}

// ---------------------------------------------------------------- settings

/** The chosen provider, or unsaved values from the admin (the test button). Null when there is none. */
export const importSettings = (ai = getConfig().ai) => aiSettings(ai);

/** The key for this provider: the one typed now, else the saved one if it was saved for this very address. */
function keyFor(s, typed = '') {
  if (typed) return typed;
  const saved = getSecrets().ai;
  return saved?.key && saved.origin === originOf(s.url) ? saved.key : '';
}

/** { set, hint, otherUrl }: whether a key is saved, its last 4 characters, and whether it is of another provider or address. */
export function keyStatus() {
  const saved = getSecrets().ai;
  const s = importSettings();
  const set = Boolean(saved?.key);
  return { set, hint: set && saved.key.length >= 16 ? saved.key.slice(-4) : '', otherUrl: Boolean(set && s && saved.origin !== originOf(s.url)) };
}

/** Saves the key for the provider and address it was typed for ('' forgets it). False when it cannot be a key. */
export function saveKey(key, ai) {
  if (!key) {
    updateSecrets((s) => { delete s.ai; });
    return true;
  }
  const s = aiSettings(sanitizeAi(ai));
  if (!s?.url || !AI_KEY_RE.test(key)) return false;
  updateSecrets((x) => { x.ai = { key, origin: originOf(s.url) }; });
  return true;
}

/** Ready to read pictures: a provider with its model, and its key when it needs one. */
const ready = (s) => Boolean(s?.url && s.model && (s.key !== 'yes' || keyFor(s)));

/**
 * What a page says before a document is sent: { ready, name, host, leaves }. Never the address of a program at home,
 * only that it is one.
 */
export function importInfo() {
  const s = importSettings();
  if (!ready(s)) return { ready: false, name: '', host: '', leaves: false };
  return { ready: true, name: s.name, host: s.leaves ? s.host : '', leaves: s.leaves };
}

// ---------------------------------------------------------------- the provider

let transport = requestBuffer;
/** Tests: the calls go through `fn` (url, options), null for the real thing. */
export const _setTransport = (fn) => { transport = fn ?? requestBuffer; };

/** One call: the answer's text, or an ImportError. */
async function call(s, req, { timeout, signal, images }) {
  let res;
  try {
    res = await transport(req.url, {
      method: req.body === undefined ? 'GET' : 'POST', headers: req.headers, ...(req.body === undefined ? {} : { body: JSON.stringify(req.body) }),
      timeout, maxBytes: IMPORT_LIMITS.answerBytes, signal, allow: (ip) => addressAllowed(ip, s.local),
    });
  } catch (err) {
    if (signal?.aborted) throw new ImportError('timeout');
    throw new ImportError(err.blocked ? (s.local ? 'not_local' : 'not_public') : /^Timeout/.test(err.message) ? 'timeout' : /too large/i.test(err.message) ? 'bad_answer' : 'unreachable');
  }
  const text = res.buffer.toString('utf8');
  if (res.status >= 300 && res.status < 400) throw new ImportError('redirect');
  if (res.status < 200 || res.status >= 300) throw new ImportError(failureOf(res.status, text, { images }));
  try {
    return JSON.parse(text);
  } catch {
    throw new ImportError('bad_answer');
  }
}

/** Asks the model about a document; a provider without a JSON mode is asked again without it. */
async function ask(s, key, doc, opts) {
  const o = { ...opts, images: doc.images.length > 0 };
  try {
    return answerText(s.api, await call(s, buildRequest(s, key, doc, opts), o));
  } catch (err) {
    if (err.code !== 'format') throw err;
  }
  try {
    return answerText(s.api, await call(s, buildRequest(s, key, doc, { ...opts, structured: false }), o));
  } catch (err) {
    throw err.code === 'format' ? new ImportError('refused') : err;
  }
}

/** Ollama answers a picture it cannot see as if it was not there, so it is asked first what its model can do. */
async function ollamaSees(s, key, opts) {
  const headers = { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) };
  const v = await call(s, { url: `${s.url}/api/show`, headers, body: { model: s.model } }, { ...opts, timeout: TEST_TIMEOUT, images: false });
  return !Array.isArray(v?.capabilities) || v.capabilities.includes('vision');
}

/** The models a program at home has, for the admin to pick one. */
async function modelsOf(s, key) {
  if (!s.local) return [];
  try {
    const v = await call(s, { url: s.api === 'ollama' ? `${s.url}/api/tags` : `${s.url}/models`, headers: key ? { authorization: `Bearer ${key}` } : {} }, { timeout: 10_000, images: false });
    const list = s.api === 'ollama' ? v?.models?.map?.((m) => m?.name) : v?.data?.map?.((m) => m?.id);
    return (list ?? []).filter((x) => typeof x === 'string' && x.length <= 120).slice(0, 40);
  } catch {
    return [];
  }
}

// a small picture of the number 47
const TEST_PICTURE = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABsSFBcUERsXFhceHBsgKEIrKCUlKFE6PTBCYFVlZF9VXVtqeJmBanGQc1tdhbWGkJ6jq62rZ4C8ybqmx5moq6T/wAALCABwAOABAREA/8QAGwABAQEBAAMBAAAAAAAAAAAAAAYFBAECAwf/xAA1EAABAwMBBQUHAgcAAAAAAAAAAQIDBAURIQYSEzFBIlFxgcEUFWGRobHRI0IWJDJiZKPi/9oACAEBAAA/AKYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAzb3dGW2m7OFnfoxvqvwIeR7pZHSSOVznLlVXqpTbGw4jqZ1TmqMTy1X7oUhwXybgWmpfnVWbqeenqQQALHZKHh2x0qprK9V8k0/JtgAAAAAAAHNcK2KgpXTyromjW9XL3ELUTVFzrd9yK+WRcNanTuRD5VMK09Q+FXI5WLuqqcspzLTZuHg2eHKavy9fNdPpg1Dju1D7woX06P3HKqK1V5ZQz7HYXW+daiokY+TGGozOE+JuHHda5tvoZJ1xvcmJ3uXkQ9LBLX1rImqqySu1cv1Uv6eBlNAyGNMMYmEPqAAAAAAAD0mljgidLK5GsYmVVSFu9ykudVvrlI26Rs7k/Jv2K1tt1M6tqW/rbiuwv7G4+5KOV00quXVz3Z8VU/RaeJIKeOJOTGo35IfQAEXtLcPbK7hMXMUPZT4u6r6Gpspb+FA6tkTtyaMz0b3+foUAAAAAAAAPCrhMqRu0N39ul9ngd/LsXmn717/A69mrPvK2uqW6JrE1ev934NfaCbgWeoXOrk3E81x9skjZYePdqZmMpvo5fBNfQvwAZt+uHsFA5WLiWTss+HevkSFronXCujgTO6q5evc3qX7GNjY1jERrWphEToh7AAAAAAAAydpqhYLQ9Grh0rkZp81+iESAezGve5EY1XOXkjUypfWiOeK2QMqVVZUbrldU10T5YOwHhdEypCXyv94V7ntX9JnZj8O/zKPZi3+yUXHkTEs+vg3onqbIAAAAAAAABi3PaKGhqHQMidM9v9Xa3URe4nLxc1uk7JOFwkY3d3d7e68+R1bPXWK3vdFJEqpM5MvReXl5lmAY209etLQ8Fi4kny3wb1/BO2Og94V7WOTMTO1J4d3mXXLkeQAAAAAAAADBr9mY6uqknZUrHxF3larN7X5oc/8I/53+r/AKOih2Yhpp2yzTum3Fyjd3dTPx1U3gDMvFmjuixuWVYnsTGUTKKngfe2W6G20/CiyqquXPXm5TsAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAB/9k=';
const TEST_SCHEMA = { type: 'object', properties: { number: { type: 'integer' } }, required: ['number'], additionalProperties: false };

/**
 * The admin's test, with unsaved values: does the provider take the key and the model, and can the model see? A small
 * picture of a number is sent, never a document. { ok, vision?, name, error?, models? }.
 */
export async function testImport({ ai, key: typed = '' }) {
  const s = aiSettings(sanitizeAi(ai));
  if (!s) return { ok: false, error: 'no_provider' };
  const errors = [];
  sanitizeAi(ai, (path, m) => errors.push(path === 'ai.url' ? m : 'model_missing'));
  if (errors.length) return { ok: false, error: errors[0] };
  const key = keyFor(s, typed);
  if (s.key === 'yes' && !key) return { ok: false, error: 'key_missing' };
  if (!s.model) return { ok: false, error: 'model_missing', models: await modelsOf(s, key) };
  const system = 'Answer with JSON only: {"number": the number in the picture, 0 when there is no picture}.';
  const opts = { today: today(), timeout: s.local ? TIMEOUT.local : TEST_TIMEOUT, system, schema: TEST_SCHEMA };
  try {
    if (s.api === 'ollama' && !await ollamaSees(s, key, opts)) return { ok: true, vision: false, name: s.name };
    const text = await ask(s, key, { text: '', images: [TEST_PICTURE] }, opts);
    if (!text) return { ok: false, error: 'bad_answer' };
    return { ok: true, vision: /47/.test(text), name: s.name };
  } catch (err) {
    if (!(err instanceof ImportError)) throw err;
    if (err.code === 'no_vision') {
      // it works, for texts only
      try {
        await ask(s, key, { text: '47', images: [] }, opts);
        return { ok: true, vision: false, name: s.name };
      } catch (e) {
        if (!(e instanceof ImportError)) throw e;
        return { ok: false, error: e.code };
      }
    }
    return { ok: false, error: err.code, ...(err.code === 'model_missing' ? { models: await modelsOf(s, key) } : {}) };
  }
}

// ---------------------------------------------------------------- reading

const today = () => localDate(new Date(), getConfig().datetime.timezone);
const reading = new Set(); // who has a document in memory
const hits = new Map(); // who → ms[]

/**
 * A place for one document: one per person, AT_ONCE in all. Taken before the document is received, since it may be
 * several megabytes. Returns what gives the place back (it may be called twice), or null when there is none.
 */
export function takeSlot(who) {
  if (reading.has(who) || reading.size >= AT_ONCE) return null;
  reading.add(who);
  let held = true;
  return () => {
    if (held) reading.delete(who);
    held = false;
  };
}

function allowHour(who, now = Date.now()) {
  const l = (hits.get(who) ?? []).filter((t) => now - t < 3600_000);
  if (l.length >= HOURLY) return false;
  l.push(now);
  hits.set(who, l);
  if (hits.size > 200) for (const [k, v] of hits) if (now - v.at(-1) > 3600_000) hits.delete(k);
  return true;
}

/**
 * The calendars a phone's document is compared with: "already there" says what is in a calendar, so only those it may
 * add to, and while any screen is private none that private mode hides or shows as busy.
 */
function phoneSources() {
  const cfg = getConfig();
  const hiding = cfg.screens.some((s) => screenPrivacy(cfg, s).active);
  return new Set(writableSources(cfg).map((s) => s.id).filter((id) => !hiding || sourcePrivacyMode(cfg, id) === 'keep'));
}

/** What the calendars already have on those days, as { title, date, time }. `phone`: only phoneSources(). */
async function existingFor(events, phone) {
  if (!events.length) return [];
  const from = events[0].date;
  const last = events.at(-1).date;
  const cap = addDays(today(), DUP_DAYS);
  const { detailed } = await getDetailedEvents({ from, to: last < cap ? last : cap > from ? cap : from });
  const ids = phone ? phoneSources() : null;
  // (of two calendars with the same event one copy is hidden: it may be the one in a calendar the phone writes to)
  return detailed.filter((e) => (ids ? ids.has(e.sourceId) && (!e.hidden || e.duplicateOf) : !e.hidden))
    .map((e) => ({ title: e.originalTitle || e.title, date: e.start.slice(0, 10), time: e.allDay ? '' : e.start.slice(11, 16) }));
}

/** In the United States 10/12 is October 12. */
const monthFirst = (lang, tz) => lang === 'en' && /^(?:America\/(?:New_York|Chicago|Denver|Phoenix|Los_Angeles|Anchorage|Detroit|Boise|Indiana\/.*|Kentucky\/.*|North_Dakota\/.*|Juneau|Menominee)|Pacific\/Honolulu|US\/.*)$/.test(tz);

/**
 * Reads a document (core readImportBody's value) for somebody who has a place (takeSlot). `who`: the person, for the hourly
 * limit; `phone`: a family member's phone, which hears less of what the calendars have; `by` and `req`: for the log, which
 * says who read one, with what and how many events there were, nothing of what it says.
 * @returns {{ events: object[], with: 'local' | string, dropped: number, lang?: string }}
 */
export async function readDocument(doc, { who, phone = false, by, req, signal } = {}) {
  const s = importSettings();
  const local = doc.local || !ready(s);
  if (local && doc.images.length) throw new ImportError('needs_provider');
  if (!allowHour(who)) throw new ImportError('rate_limited_here');
  const log = (data, level = 'info') => logActivity('calendar.import', { req, actor: by, level, data: { with: local ? 'local' : s.name, ...data } });
  try {
    const cfg = getConfig();
    let out;
    if (local) {
      const lang = householdLang(cfg);
      const r = readEvents(doc.text, { today: today(), lang, monthFirst: monthFirst(lang, cfg.datetime.timezone) });
      out = { events: r.events, dropped: 0, with: 'local' };
    } else {
      const key = keyFor(s);
      const opts = { today: today(), timeout: s.local ? TIMEOUT.local : TIMEOUT.away, signal };
      if (s.api === 'ollama' && doc.images.length && !await ollamaSees(s, key, opts)) throw new ImportError('no_vision');
      const answer = readAnswer(await ask(s, key, doc, opts), { today: today() });
      if (!answer) throw new ImportError('bad_answer');
      out = { ...answer, with: s.name };
    }
    const events = markDuplicates(out.events, await existingFor(out.events, phone));
    log({ found: events.length });
    return { ...out, events };
  } catch (err) {
    if (err instanceof ImportError) log({ error: err.code }, 'warn');
    throw err;
  }
}

/**
 * Adds the events a person kept to a calendar, one by one through calendarWrite.js. Answers one result per event, in
 * order: { ok: true } or { error }. `log`: as in createEvent.
 */
export async function saveEvents(events, { calendar, memberId = null, by, req, log = null }) {
  const results = [];
  for (const e of events) {
    const { title, allDay, date, endDate, startTime, endTime, location, notes, repeat } = e ?? {};
    const r = await createEvent(calendar, { title, allDay, date, endDate, startTime, endTime, location, notes, repeat, memberId }, { by, req, log });
    results.push(r.ok ? { ok: true } : { error: r.code });
  }
  return results;
}

/** The body of a save: { value: { calendar, memberId, events } } or { error }. */
export function readSaveBody(body) {
  const b = body && typeof body === 'object' ? body : {};
  if (!Array.isArray(b.events) || !b.events.length || b.events.length > IMPORT_LIMITS.events) return { error: 'empty' };
  if (typeof b.calendar !== 'string' || !b.calendar) return { error: 'not_allowed' };
  return { value: { calendar: b.calendar, memberId: typeof b.memberId === 'string' ? b.memberId : null, events: b.events } };
}

export function _resetEventImport() {
  reading.clear();
  hits.clear();
  transport = requestBuffer;
}
