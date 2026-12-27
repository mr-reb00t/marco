// CalDAV calendars (C4): Nextcloud, Fastmail, Radicale, Baikal, iCloud with an app-specific password and any other
// CalDAV server. The XML and the rules are core/caldavCore.js; this file keeps the accounts and makes the requests.
//
// secrets.caldav.accounts: { cd_…: { url, origin, user, password, insecureTls, createdAt } }. The password only ever
// goes to the origin it was saved for (core mayFollow: https instead of http, and iCloud's own numbered servers), so a
// redirect, an answer or a changed config cannot send it anywhere else. It is never sent back to the admin.
//
// Reading: one request asks for the calendar's version (ctag or sync-token). Unchanged: nothing else is asked. Changed:
// the versions of the events in the window, then only the events that are new or different. A server with no version
// for the calendar answers the list of event versions, still one request. Home network addresses are allowed on
// purpose, as for iCal links. Every request has a timeout and a size cap (lib/http.js requestBuffer).
import { originOf } from './core/lib/url.js';
import crypto from 'node:crypto';
import { ownText } from './core/lib/text.js';
import { headerText, requestBuffer } from './lib/http.js';
import { getSecrets, updateSecrets } from './store.js';
import {
  CALENDAR_STATE, FIND_HOME, FIND_PRINCIPAL, LIST_CALENDARS, MAX_CALDAV_ACCOUNTS, MAX_OBJECT, MAX_OBJECTS, MAX_TEXT, MULTIGET, caldavAddress, getEvents, listEvents,
  mayFollow, readCalendars, readEvents, readMultistatus, readPrincipal, readState, withoutFiles,
} from './core/caldavCore.js';
import { multistatusPieces } from './core/pieces.js';

const TIMEOUT = 20_000;
/** Events with files in them take longer to come. */
const EVENTS_TIMEOUT = 60_000;
/** An answer that is not a list of events, and the list of the versions of all of them. */
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_LIST = 16 * 1024 * 1024;
/** Received for one reading of a calendar. */
const MAX_READ = 64 * 1024 * 1024;

/**
 * A CalDAV request that failed. code: 'auth_failed' (user or password), 'forbidden', 'not_found', 'conflict' (it
 * changed meanwhile), 'offline' (no answer, or the server is broken), 'not_caldav', 'redirected' (`to`: the address it
 * sends to, where the password does not go), 'bad_address'.
 */
export class CaldavError extends Error {
  constructor(code, message, extra = {}) {
    super(message);
    this.code = code;
    Object.assign(this, extra);
  }
}

// ---------------------------------------------------------------- accounts

const accounts = () => getSecrets().caldav?.accounts ?? {};
export const caldavAccount = (id) => (Object.hasOwn(accounts(), String(id)) ? accounts()[id] : null);

/** CaldavAccount[] for the admin: whose it is and where, never the password. */
export const listAccounts = () => Object.entries(accounts()).map(([id, a]) => ({ id, user: a.user, host: new URL(a.url).host, url: a.url, ...(a.insecureTls ? { insecureTls: true } : {}) }));

/** Tries an address, a user and a password, and keeps them when the server takes them. `id`: the account it renews. */
export async function connect({ url, user, password, insecureTls = false, id = '' }) {
  const address = caldavAddress(url);
  if (!address) throw new CaldavError('bad_address', 'invalid address');
  const known = id ? caldavAccount(id) : null;
  const acc = { url: address, origin: originOf(address), user, password, insecureTls: insecureTls === true };
  const calendars = await discover(acc);
  const same = Object.entries(accounts()).find(([, a]) => a.origin === acc.origin && a.user === user)?.[0];
  const key = (known && id) || same || `cd_${crypto.randomBytes(6).toString('hex')}`;
  if (!caldavAccount(key) && Object.keys(accounts()).length >= MAX_CALDAV_ACCOUNTS) throw new CaldavError('too_many_accounts', 'too many accounts');
  updateSecrets((s) => {
    s.caldav ??= {};
    s.caldav.accounts ??= {};
    s.caldav.accounts[key] = { ...acc, createdAt: s.caldav.accounts[key]?.createdAt ?? new Date().toISOString() };
  });
  return { id: key, isNew: !same && !known, calendars };
}

export function removeAccount(id) {
  if (!caldavAccount(id)) return false;
  updateSecrets((s) => { delete s.caldav.accounts[id]; });
  return true;
}

// ---------------------------------------------------------------- requests

/** Digest challenges by origin and user: { realm, nonce, … , nc } (servers that refuse Basic, such as older Baikal). */
const challenges = new Map();
const challengeKey = (acc) => `${acc.origin}|${acc.user}`;

function readChallenge(header) {
  const m = /(?:^|,\s*)Digest\s+(.*)$/is.exec(String(header || ''));
  if (!m) return null;
  const p = {};
  for (const [, k, q, v] of m[1].matchAll(/\b([a-z]+)=(?:"([^"]*)"|([^\s,]+))/gi)) p[k.toLowerCase()] ??= q ?? v;
  return p.nonce ? { ...p, nc: 0 } : null;
}

function authorization(acc, method, url) {
  const c = challenges.get(challengeKey(acc));
  if (!c) return `Basic ${Buffer.from(`${acc.user}:${acc.password}`, 'utf8').toString('base64')}`;
  const { pathname, search } = new URL(url);
  const uri = pathname + search;
  const h = (s) => crypto.createHash(/sha-256/i.test(c.algorithm || '') ? 'sha256' : 'md5').update(s).digest('hex');
  const nc = (++c.nc).toString(16).padStart(8, '0');
  const cnonce = crypto.randomBytes(8).toString('hex');
  const qop = /\bauth\b/i.test(c.qop || '');
  const a1 = h(`${acc.user}:${c.realm}:${acc.password}`);
  const a2 = h(`${method}:${uri}`);
  const response = h(qop ? `${a1}:${c.nonce}:${nc}:${cnonce}:auth:${a2}` : `${a1}:${c.nonce}:${a2}`);
  const q = (s) => String(s ?? '').replace(/["\\]/g, '\\$&');
  return `Digest username="${q(headerText(acc.user))}", realm="${q(c.realm)}", nonce="${q(c.nonce)}", uri="${q(uri)}", response="${response}"`
    + `${c.algorithm ? `, algorithm=${c.algorithm}` : ''}${c.opaque ? `, opaque="${q(c.opaque)}"` : ''}${qop ? `, qop=auth, nc=${nc}, cnonce="${cnonce}"` : ''}`;
}

/** An address the server gave, whole. */
function addressOf(href, base) {
  try {
    return new URL(href, base).href;
  } catch {
    throw new CaldavError('not_caldav', 'the server gave an address that is not one');
  }
}

/** One request, following only the redirects the password may follow. Returns { status, headers, url, size }. */
async function dav(acc, method, url, { body, depth, headers = {}, read, maxBytes = MAX_BYTES, timeout = TIMEOUT } = {}) {
  let at = url;
  for (let hop = 0; hop < 6; hop++) {
    if (!mayFollow(acc.origin, at)) throw new CaldavError('redirected', 'the server sends to another address', { to: originOf(at) });
    const send = () => requestBuffer(at, {
      method, body, insecureTls: acc.insecureTls === true, timeout, maxBytes, read,
      headers: {
        authorization: authorization(acc, method, at), 'user-agent': 'Marco', accept: 'text/xml, application/xml, text/calendar, */*',
        ...(body !== undefined ? { 'content-type': 'application/xml; charset=utf-8' } : {}), ...(depth !== undefined ? { depth: String(depth) } : {}), ...headers,
      },
    }).catch((err) => { throw new CaldavError('offline', err.message, /too large/i.test(err.message) ? { tooLarge: true } : {}); });
    let res = await send();
    if (res.status === 401) {
      const c = readChallenge(res.headers['www-authenticate']);
      // a nonce that ran out, or the first Digest answer: once more with this one
      if (c) { challenges.set(challengeKey(acc), c); res = await send(); }
    }
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      at = addressOf(res.headers.location, at);
      continue;
    }
    return { status: res.status, headers: res.headers, url: at, size: res.size };
  }
  throw new CaldavError('offline', 'too many redirects');
}

function check(res) {
  const { status } = res;
  if (status >= 200 && status < 300) return res;
  const code = status === 401 ? 'auth_failed' : status === 403 ? 'forbidden' : status === 404 || status === 410 ? 'not_found'
    : status === 409 || status === 412 ? 'conflict' : status === 405 || status === 501 ? 'not_caldav' : 'offline';
  throw new CaldavError(code, `${code === 'auth_failed' ? 'CalDAV account refused, ' : ''}HTTP ${status}`, { status });
}

/**
 * An answer that is a list, read a few entries at a time: { url, responses, size, skipped }. `each(responses)`: gets them
 * instead (`responses` is empty then), true when it wants no more. `skipped`: entries left out, too large.
 */
async function multistatus(acc, method, url, body, depth, { each = null, ...limits } = {}) {
  const responses = [];
  let enough = false;
  const pieces = multistatusPieces((xml) => {
    const some = readMultistatus(xml);
    if (each) enough = each(some) === true || enough;
    else for (const r of some) responses.push(r);
  }, MAX_OBJECT);
  const res = check(await dav(acc, method, url, { body, depth, ...limits, read: (text) => { pieces.push(text); return enough; } }));
  if (!enough) {
    try {
      readMultistatus(pieces.end());
    } catch (err) {
      throw new CaldavError('not_caldav', err.message);
    }
  }
  return { url: res.url, responses, size: res.size, skipped: pieces.skipped };
}

/** An address of an answer, only where the password may go. */
function resolve(acc, base, href) {
  const url = addressOf(href, base);
  if (!mayFollow(acc.origin, url)) throw new CaldavError('redirected', 'the server sends to another address', { to: originOf(url) });
  return url;
}

// ---------------------------------------------------------------- finding the calendars

/** The account's calendars: [{ url, name, color?, readOnly? }], from any address of the server. */
export async function discover(acc) {
  const root = new URL(acc.url);
  const tries = [...new Set([acc.url, `${root.origin}/.well-known/caldav`, `${root.origin}/`])];
  let last = null;
  for (const url of tries) {
    try {
      const top = await multistatus(acc, 'PROPFIND', url, FIND_PRINCIPAL, 0);
      const at = readPrincipal(top.responses);
      let { homes } = at;
      let base = top.url;
      if (at.isCalendar) homes = [top.url];
      else if (!homes.length && at.principal) {
        const who = await multistatus(acc, 'PROPFIND', resolve(acc, top.url, at.principal), FIND_HOME, 0);
        ({ homes } = readPrincipal(who.responses));
        base = who.url;
      }
      if (!homes.length) { last ??= new CaldavError('not_caldav', 'no calendars at this address'); continue; }
      const out = [];
      for (const home of homes.slice(0, 5)) {
        const list = await multistatus(acc, 'PROPFIND', resolve(acc, base, home), LIST_CALENDARS, at.isCalendar ? 0 : 1);
        for (const { href, ...c } of readCalendars(list.responses)) out.push({ url: resolve(acc, list.url, href), ...c });
      }
      return out;
    } catch (err) {
      // a wrong password or a server that does not answer is the same at every address
      if (!(err instanceof CaldavError) || !['not_found', 'not_caldav', 'forbidden'].includes(err.code)) throw err;
      last ??= err;
    }
  }
  throw last;
}

/** The calendars of a stored account. */
export async function listCalendars(id) {
  const acc = caldavAccount(id);
  if (!acc) throw new CaldavError('not_found', 'unknown account');
  return discover(acc);
}

// ---------------------------------------------------------------- reading

/** The account of a source, or an error that says what to do. */
function accountOf(source) {
  const acc = caldavAccount(source.caldavAccount);
  if (!acc) throw new CaldavError('auth_failed', 'CalDAV account not connected');
  if (!mayFollow(acc.origin, source.caldavUrl)) throw new CaldavError('auth_failed', 'the password was saved for another address');
  return acc;
}

/** The objects at `hrefs` that fit in `room` characters, without their files unless `whole`: { list, limited }. */
async function fetchObjects(acc, url, hrefs, { room = MAX_TEXT, whole = false } = {}) {
  const list = [];
  let limited = false;
  let left = MAX_READ;
  const each = (responses) => {
    for (const o of readEvents(responses)) {
      if (!o.text) continue;
      const text = whole ? o.text : withoutFiles(o.text);
      if (text.length > room) { limited = true; continue; }
      room -= text.length;
      // (copies: these are pieces of the answer)
      list.push({ href: ownText(o.href), etag: ownText(o.etag), text: ownText(text) });
    }
    return room <= 0;
  };
  for (let i = 0; i < hrefs.length; i += MULTIGET) {
    if (room <= 0 || left <= 0) return { list, limited: true };
    try {
      const r = await multistatus(acc, 'REPORT', url, getEvents(hrefs.slice(i, i + MULTIGET)), 1, { each, maxBytes: left, timeout: EVENTS_TIMEOUT });
      left -= r.size;
      if (r.skipped) limited = true;
    } catch (err) {
      if (!err.tooLarge) throw err;
      return { list, limited: true };
    }
  }
  return { list, limited };
}

/**
 * The calendar's objects in [from, to) (Dates): { objects: Map(href → { etag, text }), tag, writable, changed, limited }.
 * `limited`: there are more than Marco keeps.
 * `prev`: what the last call returned; with `covered` it was for a window that holds this one, so a calendar whose
 * version is the same costs one request and gives `prev` back with changed false.
 */
export async function readCalendar(source, prev, { from, to, covered = false }) {
  const acc = accountOf(source);
  const url = source.caldavUrl;
  const state = readState((await multistatus(acc, 'PROPFIND', url, CALENDAR_STATE, 0)).responses);
  if (prev && covered && state.tag && state.tag === prev.tag) return { ...prev, writable: state.writable, changed: false };
  const list = [];
  let more = false;
  await multistatus(acc, 'REPORT', url, listEvents(from, to), 1, {
    maxBytes: MAX_LIST,
    each: (responses) => {
      for (const o of readEvents(responses)) {
        if (list.length >= MAX_OBJECTS) { more = true; return true; }
        list.push({ href: ownText(o.href), etag: ownText(o.etag) });
      }
      return false;
    },
  });
  const old = prev?.objects ?? new Map();
  const want = list.filter((o) => !o.etag || old.get(o.href)?.etag !== o.etag);
  const wanted = new Set(want.map((o) => o.href));
  let kept = 0;
  for (const { href } of list) if (!wanted.has(href)) kept += old.get(href)?.text.length ?? 0;
  const fetched = await fetchObjects(acc, url, [...wanted], { room: MAX_TEXT - kept });
  const got = new Map(fetched.list.map((o) => [o.href, o]));
  const objects = new Map();
  for (const { href } of list) {
    const o = got.get(href);
    if (o) objects.set(href, { etag: o.etag, text: o.text });
    else if (old.has(href) && !(fetched.limited && wanted.has(href))) objects.set(href, old.get(href));
  }
  const changed = !prev || want.length > 0 || objects.size !== old.size;
  return { objects, tag: state.tag, writable: state.writable, changed, limited: fetched.limited || more };
}

// ---------------------------------------------------------------- writing

const ICS = { 'content-type': 'text/calendar; charset=utf-8' };

/** One object now: { href, etag, text }, or a not_found error. */
export async function getObject(source, href) {
  const { list: [o] } = await fetchObjects(accountOf(source), source.caldavUrl, [href], { whole: true });
  if (!o) throw new CaldavError('not_found', 'the event is gone');
  return o;
}

/** Stores an object only if it is still the version `etag`, or a new one only if its address is free. */
export async function putObject(source, href, text, { etag = null } = {}) {
  const acc = accountOf(source);
  check(await dav(acc, 'PUT', resolve(acc, source.caldavUrl, href), { body: text, headers: { ...ICS, ...(etag ? { 'if-match': headerText(etag) } : etag === null ? { 'if-none-match': '*' } : {}) } }));
}

export async function deleteObject(source, href, etag) {
  const acc = accountOf(source);
  check(await dav(acc, 'DELETE', resolve(acc, source.caldavUrl, href), { headers: etag ? { 'if-match': headerText(etag) } : {} }));
}

/** The address of a new object (its path, as the server itself writes them). */
export const newHref = (source, uid) => new URL(`${encodeURIComponent(uid)}.ics`, `${source.caldavUrl.replace(/\/*$/, '')}/`).pathname;

/** Tests only. */
export const _resetCaldav = () => challenges.clear();
