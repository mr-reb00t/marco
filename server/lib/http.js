// Outbound HTTP helper: 15 s timeout everywhere, optional "insecure TLS" mode for self-signed hosts.
//
// Node's global fetch (undici) does not expose a per-request TLS agent or address check without the `undici` package,
// which is not installed (we avoid extra deps on the Pi). Requests that need one of them use node:http(s). Redirects are
// followed here, one by one (at most MAX_REDIRECTS), unless the caller passes `redirect: 'error'` (every Home Assistant
// call does: a redirect would carry the bearer token to another host).
//
// SSRF: URLs configured in the admin (calendars, RSS, Home Assistant) are fetched from the server, on purpose
// including LAN addresses (Nextcloud, Home Assistant…). What the owner typed may be at home; where a server on the
// internet sends it may not: from there on, private addresses are refused, checked on what the name resolves to when it
// connects. Unauthenticated callers (the setup wizard's test button) use `guard: true`: loopback, link-local/cloud-
// metadata, multicast and unspecified destinations are refused on every hop and errors are generic.
import { AsyncLocalStorage } from 'node:async_hooks';
import { subscribe } from 'node:diagnostics_channel';
import https from 'node:https';
import http from 'node:http';
import dns from 'node:dns';
import net from 'node:net';
import zlib from 'node:zlib';
import { StringDecoder } from 'node:string_decoder';
import { isPrivateHost } from '../core/cameraCore.js';
import { blockedFetchAddress, blockedFetchHost } from './net.js';

export const DEFAULT_TIMEOUT = 15_000;
export const MAX_BODY = 10 * 1024 * 1024; // 10 MB response cap
const MAX_REDIRECTS = 10;
export const BROWSER_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

export class HttpError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

const blockedError = () => Object.assign(new HttpError('Address not allowed', 0), { blocked: true });
/** A server on the internet sent the request to an address of the home. */
const homeError = (status) => Object.assign(new HttpError('The server sends to an address in your home network (use that address instead)', status || 0), { blocked: true });
/** A redirect the caller asked not to follow (`redirect: 'error'`). */
const redirectError = (status) => Object.assign(new HttpError('Redirect not allowed (use the final URL)', status || 0), { redirect: true });

/** dns.lookup that refuses the addresses `allow` does not (used as the socket's lookup, so there is no check/use race). */
export const checkedLookup = (allow) => (hostname, options, cb) => {
  if (typeof options === 'function') { cb = options; options = {}; }
  dns.lookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err);
    if (!addrs.length || addrs.some((a) => !allow(a.address))) {
      return cb(Object.assign(new Error('Address not allowed'), { code: 'EBLOCKED' }));
    }
    if (options?.all) cb(null, addrs);
    else cb(null, addrs[0].address, addrs[0].family);
  });
};

/** Normalise webcal:// links to https:// */
export function normalizeUrl(url) {
  return String(url || '').trim().replace(/^webcals?:\/\//i, 'https://');
}

/** An address as it is asked for, and the user and password in it as a header (fetch refuses them in the address). */
function openUrl(url) {
  let u;
  try { u = new URL(normalizeUrl(url)); } catch { throw new HttpError('Invalid URL', 0); }
  if (!['http:', 'https:'].includes(u.protocol)) throw new HttpError('Invalid URL', 0);
  if (!u.username && !u.password) return { u, login: null };
  const plain = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
  const login = `Basic ${Buffer.from(`${plain(u.username)}:${plain(u.password)}`, 'utf8').toString('base64')}`;
  u.username = '';
  u.password = '';
  return { u, login };
}

/** The same server, or the same name over https instead of http: what may get the credentials of `a`. */
const sameServer = (a, b) => a.origin === b.origin
  || (a.protocol === 'http:' && b.protocol === 'https:' && a.hostname === b.hostname && !a.port && !b.port);

const without = (headers, names) => Object.fromEntries(Object.entries(headers).filter(([k]) => !names.includes(k.toLowerCase())));

/**
 * Minimal fetch wrapper. Returns { status, ok, headers, text }.
 * Throws HttpError on network error/timeout; non-2xx does not throw unless `throwOnError`. `cutBody`: an answer over
 * MAX_BODY is cut there and has `cut: true`, instead of being an error.
 */
export async function request(url, opts = {}) {
  const { headers = {}, timeout = DEFAULT_TIMEOUT, insecureTls = false, throwOnError = true, guard = false, cutBody = false } = opts;
  let { method = 'GET', body } = opts;
  const noRedirect = opts.redirect === 'error';
  const { u: first, login } = openUrl(url);
  const deadline = Date.now() + timeout;
  let mine = login && !Object.keys(headers).some((k) => k.toLowerCase() === 'authorization') ? { ...headers, authorization: login } : headers;
  let at = first;
  /** a server on the internet sent here: nothing private from now on */
  let outside = false;
  let res;
  for (let hop = 0; ; hop++) {
    const allow = guard || outside ? (ip) => !(guard && blockedFetchAddress(ip)) && !(outside && isPrivateHost(ip)) : null;
    if ((guard && blockedFetchHost(at.hostname)) || (outside && isPrivateHost(at.hostname))) throw guard ? blockedError() : homeError(res?.status);
    const ask = { method, headers: mine, body, timeout, deadline, cutBody };
    try {
      res = allow || (insecureTls && at.protocol === 'https:') ? await nodeRequest(at, { ...ask, insecure: insecureTls && !guard, allow }) : await fetchOnce(at, ask);
    } catch (err) {
      if (!guard) throw err?.blocked ? homeError(res?.status) : err;
      throw err?.blocked ? blockedError() : new HttpError(/^Timeout/.test(err?.message) ? err.message : 'Could not connect', 0);
    }
    if (res.status < 300 || res.status >= 400) break;
    if (noRedirect) throw redirectError(res.status);
    if (!res.headers.location) break;
    let next = null;
    try { next = openUrl(new URL(res.headers.location, at).href).u; } catch { /* refused below */ }
    if (!next || hop >= MAX_REDIRECTS) throw new HttpError(guard ? 'Could not connect' : next ? 'Too many redirects' : 'Invalid redirect', res.status);
    // from the address it answered from, never from another look at its name: whoever runs it may have changed it since
    outside ||= !isPrivateHost(at.hostname) && !(res.address && isPrivateHost(res.address));
    if (!sameServer(at, next)) mine = without(mine, ['authorization', 'cookie']);
    if (res.status === 303 || (res.status < 303 && method === 'POST')) {
      if (method !== 'HEAD') method = 'GET';
      body = undefined;
      mine = without(mine, ['content-type', 'content-length']);
    }
    at = next;
  }
  if (throwOnError && !res.ok) throw new HttpError(`HTTP ${res.status}`, res.status);
  return res;
}

/**
 * The address a fetch was answered from. fetch does not say it; the messages Node's own one publishes do (the ones its
 * tracing tools read), and an address that is not known counts as one of the internet.
 */
const asking = new AsyncLocalStorage();
const askedBy = new WeakMap(); // request of undici → what asking has
subscribe('undici:request:create', ({ request: r }) => { if (asking.getStore()) askedBy.set(r, asking.getStore()); });
subscribe('undici:client:sendHeaders', ({ request: r, socket }) => { if (askedBy.has(r)) askedBy.get(r).address = socket.remoteAddress; });

/** One request with fetch; a redirect comes back as it is, without its body. */
async function fetchOnce(u, { method, headers, body, timeout, deadline, cutBody }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Math.max(1, deadline - Date.now()));
  try {
    const from = {};
    const r = await asking.run(from, () => fetch(u.href, { method, headers, body, signal: ctrl.signal, redirect: 'manual' }));
    const head = { status: r.status, ok: r.ok, headers: Object.fromEntries(r.headers), ...from };
    if (r.status >= 300 && r.status < 400) {
      r.body?.cancel().catch(() => {});
      return { ...head, text: '' };
    }
    return { ...head, ...(await readCapped(r, cutBody)) };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(err.name === 'AbortError' ? `Timeout (${timeout / 1000}s)` : describeNetError(err), 0);
  } finally {
    clearTimeout(timer);
  }
}

export async function requestJson(url, opts = {}) {
  const res = await request(url, opts);
  try {
    return JSON.parse(res.text);
  } catch {
    throw new HttpError('Invalid JSON response', res.status);
  }
}

async function readCapped(r, cutBody) {
  const len = Number(r.headers.get('content-length') || 0);
  if (len > MAX_BODY && !cutBody) {
    r.body?.cancel().catch(() => {});
    throw new HttpError('Response too large', r.status);
  }
  if (!r.body) return { text: '' };
  const reader = r.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    chunks.push(value);
    if (size > MAX_BODY) {
      reader.cancel().catch(() => {});
      if (!cutBody) throw new HttpError('Response too large', r.status);
      break;
    }
  }
  const all = Buffer.concat(chunks.map((c) => Buffer.from(c.buffer, c.byteOffset, c.byteLength)));
  return size > MAX_BODY ? { text: all.toString('utf8', 0, MAX_BODY), cut: true } : { text: all.toString('utf8') };
}

/** Text of an error without the addresses in it: they may carry a password or be secret themselves. */
const noUrls = (s) => String(s).replace(/\b(?:https?|webcals?):\/\/\S+/gi, '<url>');

function describeNetError(err) {
  const c = err.cause;
  if (c?.code) {
    if (c.code === 'ENOTFOUND' || c.code === 'EAI_AGAIN') return `Host not found (${c.hostname || c.code})`;
    if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY/.test(c.code)) return `TLS certificate error (${c.code}); try insecureTls`;
    return noUrls(`${c.code}${c.message ? ': ' + c.message : ''}`);
  }
  return noUrls(err.message || String(err));
}

/** Text of a person or another server for a header: its UTF-8 bytes, one character each (Node refuses 'ł' as it is). */
export const headerText = (s) => Buffer.from(String(s), 'utf8').toString('latin1');

/** A body as bytes: Node sends one that is text in one piece with the headers, and writes those as UTF-8 a second time. */
const bytesOf = (body) => (typeof body === 'string' ? Buffer.from(body) : body);

/**
 * http(s).request. Node throws at once for a header it refuses or a scheme that is not http(s): inside a promise that
 * rejects it, and `timer` must not stay behind for a request that never was.
 */
function startRequest(timer, u, options, onAnswer) {
  try {
    return (u.protocol === 'https:' ? https : http).request(u, options, onAnswer);
  } catch (err) {
    clearTimeout(timer);
    throw new HttpError(noUrls(err.message), 0);
  }
}

const UNZIP = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, deflate: zlib.createInflate, br: zlib.createBrotliDecompress };

/** One request with node:http(s): the certificate may not be checked, and `allow` says which addresses it may reach. */
function nodeRequest(u, { method, headers, body, timeout, insecure, allow = null, deadline, cutBody }) {
  return new Promise((resolve, reject) => {
    // an address written as numbers is never looked up
    const ip = u.hostname.replace(/^\[|\]$/g, '');
    if (allow && net.isIP(ip) && !allow(ip)) return reject(blockedError());
    const remaining = deadline - Date.now();
    if (remaining <= 0) return reject(new HttpError(`Timeout (${timeout / 1000}s)`, 0));
    let settled = false;
    const done = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); fn(v); };
    // Overall deadline (the socket `timeout` below is only an idle timeout).
    const timer = setTimeout(() => {
      const e = new HttpError(`Timeout (${timeout / 1000}s)`, 0);
      req.destroy(e);
      done(reject, e);
    }, remaining);
    const req = startRequest(
      timer,
      u,
      {
        method,
        headers: { 'accept-encoding': 'identity', ...headers },
        rejectUnauthorized: !insecure,
        timeout,
        ...(allow ? { lookup: checkedLookup(allow) } : {}),
      },
      (res) => {
        const head = { status: res.statusCode, ok: res.statusCode >= 200 && res.statusCode < 300, headers: res.headers, address: res.socket.remoteAddress };
        if (res.statusCode >= 300 && res.statusCode < 400) {
          res.resume();
          req.destroy();
          done(resolve, { ...head, text: '' });
          return;
        }
        const failed = (e) => done(reject, e instanceof HttpError ? e : new HttpError(noUrls(e.message), 0));
        res.on('error', failed);
        // (some servers compress whatever they are asked)
        const unzip = UNZIP[String(res.headers['content-encoding'] || '').trim().toLowerCase()];
        const data = unzip ? res.pipe(unzip()).on('error', failed) : res;
        const chunks = [];
        let size = 0;
        data.on('data', (c) => {
          size += c.length;
          if (size <= MAX_BODY || cutBody) chunks.push(c);
          if (size <= MAX_BODY) return;
          if (cutBody) done(resolve, { ...head, text: Buffer.concat(chunks).toString('utf8', 0, MAX_BODY), cut: true });
          else done(reject, new HttpError('Response too large', res.statusCode));
          data.destroy();
          req.destroy();
        });
        data.on('end', () => done(resolve, { ...head, text: Buffer.concat(chunks).toString('utf8') }));
      },
    );
    req.on('timeout', () => req.destroy(new HttpError(`Timeout (${timeout / 1000}s)`, 0)));
    req.on('error', (e) => done(reject, e instanceof HttpError ? e
      : e.code === 'EBLOCKED' ? blockedError() : new HttpError(describeNetError({ cause: e, message: e.message }), 0)));
    if (body) req.write(bytesOf(body));
    req.end();
  });
}

/**
 * Binary-safe request for LAN services that answer images as well as JSON (server/immich.js). node:http(s) only,
 * so `insecureTls` can skip the certificate check for this one request. Redirects are not followed (a redirect
 * would carry the API key header to another host). Returns { status, headers, buffer }; throws HttpError on a
 * network error, the timeout or a body over `maxBytes`. `allow(ip)`: only to addresses it says yes to, checked on what
 * the name resolves to (a refusal has `blocked: true`). `signal`: gives up when it aborts. `read(text)`: gets the text of a
 * good answer (2xx) as it comes, so a long one is never in memory whole (`buffer` is empty then); true when it has enough,
 * and what it throws is the error of the request.
 */
export function requestBuffer(url, { method = 'GET', headers = {}, body, insecureTls = false, maxBytes = MAX_BODY, timeout = DEFAULT_TIMEOUT, allow = null, signal, read = null } = {}) {
  return new Promise((resolve, reject) => {
    let u;
    try { u = new URL(url); } catch { return reject(new HttpError('Invalid URL', 0)); }
    if (!['http:', 'https:'].includes(u.protocol)) return reject(new HttpError('Invalid URL', 0));
    // an address written as numbers is never looked up
    const ip = u.hostname.replace(/^\[|\]$/g, '');
    if (allow && net.isIP(ip) && !allow(ip)) return reject(blockedError());
    let settled = false;
    const done = (fn, v) => { if (settled) return; settled = true; clearTimeout(timer); fn(v); };
    const timer = setTimeout(() => {
      const e = new HttpError(`Timeout (${timeout / 1000}s)`, 0);
      req.destroy(e);
      done(reject, e);
    }, timeout);
    const req = startRequest(timer, u, {
      method,
      headers: { 'accept-encoding': 'identity', ...headers, ...(body ? { 'content-length': Buffer.byteLength(body) } : {}) },
      rejectUnauthorized: !insecureTls,
      timeout,
      ...(allow ? { lookup: checkedLookup(allow) } : {}),
      ...(signal ? { signal } : {}),
    }, (res) => {
      const len = Number(res.headers['content-length'] || 0);
      if (len > maxBytes) {
        const e = new HttpError('Response too large', res.statusCode);
        req.destroy(e);
        return done(reject, e);
      }
      const chunks = [];
      let size = 0;
      const text = read && res.statusCode >= 200 && res.statusCode < 300 ? new StringDecoder('utf8') : null;
      /** Hands on a piece of text. False: the request is over. */
      const give = (s) => {
        let enough;
        try {
          enough = s && read(s) === true;
        } catch (err) {
          req.destroy();
          done(reject, err);
          return false;
        }
        if (!enough) return true;
        req.destroy();
        done(resolve, { status: res.statusCode, headers: res.headers, buffer: Buffer.alloc(0), size });
        return false;
      };
      res.on('data', (c) => {
        if (settled) return;
        size += c.length;
        if (size > maxBytes) {
          const e = new HttpError('Response too large', res.statusCode);
          req.destroy(e);
          done(reject, e);
          return;
        }
        if (text) give(text.write(c));
        else chunks.push(c);
      });
      res.on('end', () => {
        if (settled || (text && !give(text.end()))) return;
        done(resolve, { status: res.statusCode, headers: res.headers, buffer: Buffer.concat(chunks), size });
      });
      res.on('error', (e) => done(reject, e instanceof HttpError ? e : new HttpError(e.message, 0)));
    });
    req.on('timeout', () => req.destroy(new HttpError(`Timeout (${timeout / 1000}s)`, 0)));
    req.on('error', (e) => done(reject, e instanceof HttpError ? e : e.code === 'EBLOCKED' ? blockedError() : new HttpError(describeNetError({ cause: e, message: e.message }), 0)));
    if (body) req.write(bytesOf(body));
    req.end();
  });
}
