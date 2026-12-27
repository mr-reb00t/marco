// A small CalDAV server for the tests: one user, discovery the way Nextcloud, Radicale and iCloud do it, versions
// (ctag, etags), If-Match and If-None-Match, Basic or Digest, redirects, and a log of what was asked.
import http from 'node:http';
import crypto from 'node:crypto';

const etagOf = (text) => `"${crypto.createHash('md5').update(text).digest('hex').slice(0, 12)}"`;
/** What a client sent in a header: Node gives it one character a byte. */
const utf8 = (h) => Buffer.from(String(h ?? ''), 'latin1').toString('utf8');
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * @param {{ user?: string, password?: string, digest?: boolean, ctag?: boolean }} o
 * Returns { url, log, objects: Map(name → text), state, close } ; `state`: { wellKnown, readOnly, down, principalHref,
 * etag: the version of a text }
 */
export async function startCaldav({ user = 'ana', password = 'app-pass', digest = false, ctag = true } = {}) {
  const log = [];
  const objects = new Map();
  const state = { wellKnown: '', readOnly: false, down: false, home: '/dav/calendars/ana/', rootIsDav: true, onPut: null, etag: etagOf };
  let version = 1;
  const nonce = 'n0nce';
  const allowed = (req) => {
    const h = String(req.headers.authorization || '');
    if (!digest) return h === `Basic ${Buffer.from(`${user}:${password}`).toString('base64')}`;
    const p = Object.fromEntries([...h.matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)].map((m) => [m[1], m[2] ?? m[3]]));
    const md5 = (s) => crypto.createHash('md5').update(s).digest('hex');
    return p.nonce === nonce && utf8(p.username) === user && p.response === md5(`${md5(`${user}:fake:${password}`)}:${nonce}:${p.nc}:${p.cnonce}:auth:${md5(`${req.method}:${req.url}`)}`);
  };
  const CAL = '/dav/calendars/ana/familia/';
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      log.push({ method: req.method, path: req.url, body, auth: req.headers.authorization || '', ifMatch: req.headers['if-match'], ifNoneMatch: req.headers['if-none-match'] });
      if (state.down) return res.writeHead(503).end();
      const { pathname } = new URL(req.url, 'http://x');
      if (pathname === '/.well-known/caldav' && state.wellKnown) return res.writeHead(301, { location: state.wellKnown }).end();
      if (!allowed(req)) return res.writeHead(401, { 'www-authenticate': digest ? `Digest realm="fake", nonce="${nonce}", qop="auth", algorithm=MD5` : 'Basic realm="fake"' }).end();
      const multi = (list) => {
        res.writeHead(207, { 'content-type': 'application/xml' });
        res.end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:" xmlns:cal="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/">${list.map(([href, props]) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat><d:propstat><d:prop><d:other/></d:prop><d:status>HTTP/1.1 404 Not Found</d:status></d:propstat></d:response>`).join('')}</d:multistatus>`);
      };
      const privileges = `<d:current-user-privilege-set><d:privilege><d:read/></d:privilege>${state.readOnly ? '' : '<d:privilege><d:write/></d:privilege>'}</d:current-user-privilege-set>`;
      const calendar = `<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><d:displayname>Familia &amp; casa</d:displayname><x1:calendar-color xmlns:x1="http://apple.com/ns/ical/">#4EA8DEFF</x1:calendar-color><cal:supported-calendar-component-set><cal:comp name="VEVENT"/></cal:supported-calendar-component-set>${privileges}`;
      if (req.method === 'PROPFIND') {
        if (pathname === '/' && !state.rootIsDav) return res.writeHead(404).end();
        if (pathname === '/' || pathname === '/dav/') return multi([[pathname, '<d:current-user-principal><d:href>/dav/principals/ana/</d:href></d:current-user-principal><d:resourcetype><d:collection/></d:resourcetype>']]);
        if (pathname === '/dav/principals/ana/') return multi([[pathname, `<cal:calendar-home-set><d:href>${state.home}</d:href></cal:calendar-home-set>`]]);
        if (pathname === '/dav/calendars/ana/') {
          return multi([
            [pathname, '<d:resourcetype><d:collection/></d:resourcetype>'],
            [CAL, calendar],
            ['/dav/calendars/ana/tareas/', '<d:resourcetype><d:collection/><cal:calendar/></d:resourcetype><d:displayname>Tareas</d:displayname><cal:supported-calendar-component-set><cal:comp name="VTODO"/></cal:supported-calendar-component-set>'],
          ]);
        }
        if (pathname === CAL) return multi([[CAL, `${body.includes('getctag') ? (ctag ? `<cs:getctag>v${version}</cs:getctag>` : '') : calendar}${privileges}`]]);
        return res.writeHead(404).end();
      }
      if (req.method === 'REPORT' && pathname === CAL) {
        const wanted = [...body.matchAll(/<d:href>([^<]+)<\/d:href>/g)].map((m) => m[1]);
        const all = [...objects].map(([name, text]) => [CAL + name, text]);
        const list = body.includes('calendar-multiget') ? all.filter(([href]) => wanted.includes(href)) : all;
        return multi(list.map(([href, text]) => [href, `<d:getetag>${esc(state.etag(text)).replace(/\n/g, '&#10;')}</d:getetag>${body.includes('calendar-data') ? `<cal:calendar-data>${esc(text)}</cal:calendar-data>` : ''}`]));
      }
      if (pathname.startsWith(CAL) && (req.method === 'PUT' || req.method === 'DELETE')) {
        if (state.readOnly) return res.writeHead(403).end();
        const name = pathname.slice(CAL.length);
        // a change made on a phone just before this one
        state.onPut?.(name);
        const now = objects.get(name);
        if (req.headers['if-none-match'] === '*' && now !== undefined) return res.writeHead(412).end();
        if (req.headers['if-match'] && utf8(req.headers['if-match']) !== (now === undefined ? '' : state.etag(now))) return res.writeHead(412).end();
        if (req.method === 'DELETE') {
          if (now === undefined) return res.writeHead(404).end();
          objects.delete(name);
        } else objects.set(name, body);
        version++;
        return res.writeHead(req.method === 'PUT' ? 201 : 204).end();
      }
      res.writeHead(405).end();
    });
  });
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url, log, objects, state, calendarUrl: url + CAL,
    put: (name, text) => { objects.set(name, text); version++; },
    close: () => new Promise((r) => { server.closeAllConnections?.(); server.close(r); }),
  };
}

export const ics = (...events) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Test//EN\r\n${events.map((e) => `BEGIN:VEVENT\r\n${e.join('\r\n')}\r\nEND:VEVENT\r\n`).join('')}END:VCALENDAR\r\n`;
