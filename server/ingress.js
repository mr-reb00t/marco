// The admin in Home Assistant's sidebar (ingress), only when Marco runs as a Home Assistant app (haApp.js). The threat
// model is in docs/ARCHITECTURE.md (Home Assistant app).
//
// A request is an ingress request when it arrives on this file's own listener (a port the app never publishes) AND its
// socket comes from the Supervisor AND it carries what the Supervisor and Home Assistant add: the path the app is
// served under and the id of a signed-in user, who must be an administrator. Anything else on that listener is refused.
// Only this listener marks a request (a WeakMap of request objects): on Marco's normal port those headers mean nothing.
//
// An ingress request is signed in as the admin with no password and no cookie: every request proves itself. Pages get
// the path in <html data-base>, and web/shared/base.ts puts it before every address the page asks for.
import http from 'node:http';
import { SUPERVISOR_IP, haAdmin, refreshScreensOrigin, stillHaAdmin } from './haApp.js';
import { hostAllowedOnLan, hostnameOf, isPrivateIp } from './lib/net.js';

const marked = new WeakMap(); // req → { base, host, https, user: { id, name } }

/** What the ingress listener knows about a request ({ base, host, https, user }), or null for any other request. */
export const ingressOf = (req) => (req ? marked.get(req) ?? null : null);

/** The user of an ingress request is still an administrator of Home Assistant, as far as is known now. */
export const ingressValid = (req) => {
  const i = ingressOf(req);
  return Boolean(i && stillHaAdmin(i.user.id));
};

const BASE_RE = /^\/api\/hassio_ingress\/[A-Za-z0-9_-]{8,128}$/;
const USER_RE = /^[A-Za-z0-9_-]{8,64}$/;
const one = (v) => (typeof v === 'string' ? v.trim() : '');
const plain = (ip) => String(ip || '').replace(/^::ffff:/i, '');

/**
 * The path the app is served under. Home Assistant always writes X-Ingress-Path itself; X-Forwarded-Prefix (from
 * 2026.12) is only read when the first is gone, because older versions pass on whatever a client sent in it.
 */
function baseOf(h) {
  const v = one(h['x-ingress-path']) || one(h['x-forwarded-prefix']);
  return BASE_RE.test(v) ? v : '';
}

/** The user's name as Home Assistant sends it (UTF-8 in a header, which Node reads as Latin-1). */
function nameOf(h) {
  const raw = one(h['x-remote-user-display-name']) || one(h['x-remote-user-name']);
  // eslint-disable-next-line no-control-regex
  return Buffer.from(raw, 'latin1').toString('utf8').replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60);
}

/**
 * The device that asked, for the activity log. Home Assistant adds the address it was reached from and the Supervisor
 * adds Home Assistant's, so it is the last but one; what comes before is the client's own word.
 */
function clientIp(h) {
  const list = one(h['x-forwarded-for']).split(',').map((x) => plain(x.trim()));
  return list.at(-2) || '';
}

/**
 * A device at home: its address is private and it reached Home Assistant by a local name. (The address alone does not
 * say it: Home Assistant Cloud and a proxy on the same machine come from private addresses too.)
 */
const atHome = (ip, host) => isPrivateIp(ip) && !ip.startsWith('127.') && ip !== '::1' && hostAllowedOnLan(hostnameOf(host));

function refuse(res, status, text) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', connection: 'close' });
  res.end(text);
}

/**
 * The request handler of the ingress listener: marks what comes from the Supervisor for an administrator and hands it to
 * `app`; the rest never gets there. `from`: the Supervisor's address (tests pass their own).
 */
export function ingressHandler(app, { from = SUPERVISOR_IP } = {}) {
  return async (req, res) => {
    if (plain(req.socket.remoteAddress) !== from) return refuse(res, 403, 'Forbidden');
    const h = req.headers;
    const base = baseOf(h);
    const id = one(h['x-remote-user-id']);
    if (!base || !USER_RE.test(id)) return refuse(res, 403, 'Open Marco from the Home Assistant sidebar, signed in to Home Assistant.');
    let admin;
    try {
      admin = await haAdmin(id);
    } catch (err) {
      console.warn('[ingress] could not check the user:', err.message);
      return refuse(res, 503, 'Home Assistant is not ready yet. Load this page again in a moment.');
    }
    if (!admin) return refuse(res, 403, 'Only administrators of Home Assistant can open Marco here.');
    marked.set(req, { base, host: one(h['x-forwarded-host']) || one(h.host), https: one(h['x-forwarded-proto']) === 'https', user: { id, name: nameOf(h) } });
    const ip = clientIp(h);
    if (ip) Object.defineProperty(req, 'ip', { value: ip, configurable: true });
    Object.defineProperty(req, 'ingressLan', { value: atHome(ip, marked.get(req).host) }); // lib/net.js isLanClient
    refreshScreensOrigin().catch(() => {});
    app(req, res);
  };
}

/** Listen for ingress requests. Returns the http server. */
export function startIngress(app, { port, from } = {}) {
  const server = http.createServer(ingressHandler(app, { from }));
  // uploads may be slow, as on the normal port (index.js)
  server.requestTimeout = 30 * 60_000;
  server.listen(port, '0.0.0.0', () => console.log(`[ingress] listening on port ${port} for Home Assistant's sidebar`));
  server.on('error', (err) => console.error('[ingress]', err.message));
  return server;
}

const ATTR = /(\s(?:src|href)=")\/(?!\/)/g;
/** A page as ingress serves it: its own files under `base`, and `base` where web/shared/base.ts reads it. */
export const ingressPage = (html, base) => html.replace(ATTR, `$1${base}/`).replace('<html', `<html data-base="${base}"`);
