// CalDAV (RFC 4791) without the network: the XML asked for and read back, which address the password may go to, and the
// presets of the admin. Nextcloud, Fastmail, Radicale, Baikal, iCloud (with an app-specific password) and any other
// CalDAV server. The requests are server/caldav.js. Pure.
import { originOf } from './lib/url.js';
import { XMLParser } from 'fast-xml-parser';
import { cameraUrlError } from './cameraCore.js';
import { icsUtc } from './icsWrite.js';

export const CALDAV_ACCOUNT_RE = /^cd_[a-f0-9]{12}$/;
export const MAX_CALDAV_ACCOUNTS = 20;
/** Objects asked for in one request. */
export const MULTIGET = 60;
/** Objects of one calendar kept (a calendar with more is cut, the newest addresses first in the server's own order). */
export const MAX_OBJECTS = 5000;
/** Characters of all the objects of one calendar that are kept, without their files (5000 ordinary events are about 5 million). */
export const MAX_TEXT = 16 * 1024 * 1024;
/** Characters of one object as the server sends it: with a file in it, one of 6 MB. */
export const MAX_OBJECT = 8 * 1024 * 1024;

/** An object without the files in it (ATTACH lines): Marco does not show them, and they may be all it weighs. */
export function withoutFiles(ics) {
  if (!/\nATTACH[;:]/i.test(ics)) return ics;
  const out = [];
  let from = 0; // what is kept and not in `out` yet begins here
  let file = false;
  for (let at = 0; at < ics.length;) {
    const end = ics.indexOf('\n', at) + 1 || ics.length;
    const more = ics[at] === ' ' || ics[at] === '\t';
    const next = more ? file : /^ATTACH[;:]/i.test(ics.slice(at, at + 7));
    if (next !== file) {
      if (next) out.push(ics.slice(from, at));
      else from = at;
      file = next;
    }
    at = end;
  }
  if (!file) out.push(ics.slice(from));
  return out.join('');
}

/** `address` as typed: https:// when nothing was said, no spaces. Null when it cannot be one. */
export function caldavAddress(address) {
  let s = String(address ?? '').trim();
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = `https://${s}`;
  s = s.replace(/^caldavs?:\/\//i, 'https://');
  return cameraUrlError(s) ? null : new URL(s).href;
}


const ICLOUD = /^(?:p\d{1,4}-)?caldav\.icloud\.com$/;
/**
 * The password saved for `from` may be sent to `to`: the same server, the same server over https instead of http, and
 * iCloud's own numbered servers (caldav.icloud.com hands each account to a pNN-caldav.icloud.com). Never anywhere else,
 * whatever a redirect or an answer says.
 */
export function mayFollow(from, to) {
  let a;
  let b;
  try {
    a = new URL(from);
    b = new URL(to);
  } catch {
    return false;
  }
  if (a.origin === b.origin) return true;
  if (b.protocol !== 'https:') return false;
  if (a.protocol === 'http:') return a.hostname === b.hostname && !a.port && !b.port;
  return ICLOUD.test(a.hostname) && ICLOUD.test(b.hostname) && !a.port && !b.port;
}

// ---------------------------------------------------------------- what is asked

const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:s="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/"';
const xml = (body) => `<?xml version="1.0" encoding="utf-8"?>\n${body}`;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const propfind = (props) => xml(`<d:propfind ${NS}><d:prop>${props}</d:prop></d:propfind>`);

export const FIND_PRINCIPAL = propfind('<d:current-user-principal/><d:resourcetype/><c:calendar-home-set/>');
export const FIND_HOME = propfind('<c:calendar-home-set/>');
export const LIST_CALENDARS = propfind('<d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/><d:current-user-privilege-set/>');
export const CALENDAR_STATE = propfind('<s:getctag/><d:sync-token/><d:current-user-privilege-set/>');

/** The events that touch [from, to), their addresses and versions only. */
export const listEvents = (from, to) => xml(`<c:calendar-query ${NS}><d:prop><d:getetag/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">`
  + `<c:time-range start="${icsUtc(from)}" end="${icsUtc(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`);
export const getEvents = (hrefs) => xml(`<c:calendar-multiget ${NS}><d:prop><d:getetag/><c:calendar-data/></d:prop>${hrefs.map((h) => `<d:href>${esc(h)}</d:href>`).join('')}</c:calendar-multiget>`);

// ---------------------------------------------------------------- what comes back

const parser = new XMLParser({
  ignoreAttributes: false, attributeNamePrefix: '@', textNodeName: '#text', removeNSPrefix: true,
  // entities of a DOCTYPE are never expanded; the five of XML and the numeric ones are read below
  processEntities: false, htmlEntities: false, parseTagValue: false, parseAttributeValue: false, trimValues: true,
});
const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => String(s).replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|amp|lt|gt|quot|apos);/gi, (m, k) => {
  if (k[0] !== '#') return NAMED[k.toLowerCase()];
  const n = /^#x/i.test(k) ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
  return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
});
const arr = (v) => (v === undefined || v === null || v === '' ? [] : Array.isArray(v) ? v : [v]);
const text = (v) => {
  const x = Array.isArray(v) ? v[0] : v;
  if (x === undefined || x === null) return '';
  return plain(typeof x === 'object' ? x['#text'] ?? '' : x).trim();
};
const has = (v, tag) => arr(v).some((x) => typeof x === 'object' && tag in x);

/** The answers of a multistatus: [{ href, status, props }] (only the properties the server has). Throws on anything else. */
export function readMultistatus(body) {
  let root;
  try {
    root = parser.parse(body);
  } catch {
    root = null;
  }
  if (!root || typeof root !== 'object' || !('multistatus' in root)) throw new Error('not a CalDAV answer');
  return arr(root.multistatus?.response).map((r) => {
    const ok = arr(r.propstat).filter((p) => / 2\d\d\b/.test(text(p.status)));
    return { href: text(r.href), status: Number(/ (\d{3})\b/.exec(text(r.status))?.[1] ?? 0) || (ok.length ? 200 : 0), props: Object.assign({}, ...ok.map((p) => p.prop).filter((p) => p && typeof p === 'object')) };
  });
}

/** Read only for this account, or not (undefined when the server does not say). */
function writable(props) {
  const list = arr(props['current-user-privilege-set']).flatMap((s) => arr(s?.privilege));
  if (!list.length) return undefined;
  return list.some((p) => ['all', 'write', 'write-content', 'bind'].some((x) => has(p, x)));
}

export const hrefOf = (v) => arr(v).flatMap((x) => arr(x?.href)).map(text).filter(Boolean);

/** current-user-principal and calendar-home-set of an answer, and whether the address is itself a calendar. */
export function readPrincipal(responses) {
  const p = responses[0]?.props ?? {};
  return { principal: hrefOf(p['current-user-principal'])[0] ?? '', homes: hrefOf(p['calendar-home-set']), isCalendar: has(p.resourcetype, 'calendar') };
}

/** The calendars with events in a list: [{ href, name, color?, readOnly? }]. */
export function readCalendars(responses) {
  const out = [];
  for (const { href, props } of responses) {
    if (!href || !has(props.resourcetype, 'calendar')) continue;
    const comps = arr(props['supported-calendar-component-set']).flatMap((s) => arr(s?.comp)).map((c) => String(c?.['@name'] ?? '').toUpperCase());
    if (comps.length && !comps.includes('VEVENT')) continue; // a list of tasks
    const color = /^#[0-9a-f]{6}/i.exec(text(props['calendar-color']))?.[0]?.toLowerCase();
    out.push({ href, name: text(props.displayname).slice(0, 80) || decodeURIComponentSafe(href.replace(/\/+$/, '').split('/').pop()), ...(color ? { color } : {}), ...(writable(props) === false ? { readOnly: true } : {}) });
  }
  return out;
}
function decodeURIComponentSafe(s) {
  try { return decodeURIComponent(s).slice(0, 80); } catch { return String(s).slice(0, 80); }
}

/** What changes when anything in the calendar does ('' when the server has no such thing), and whether it can be written. */
export function readState(responses) {
  const p = responses[0]?.props ?? {};
  return { tag: text(p.getctag) || text(p['sync-token']), writable: writable(p) };
}

/** A version as If-Match can carry it. One with a line break or another control character is none: the text decides then. */
const etagOf = (v) => {
  const s = text(v);
  return /[\0-\x1f\x7f]/.test(s) ? '' : s;
};

/** [{ href, etag, text }] of a list of events (`text` '' when only versions were asked). */
export const readEvents = (responses) => responses.filter((r) => r.href && (r.status === 0 || r.status < 300) && ('getetag' in r.props || 'calendar-data' in r.props))
  .map((r) => ({ href: r.href, etag: etagOf(r.props.getetag), text: text(r.props['calendar-data']) }));
