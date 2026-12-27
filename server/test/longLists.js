// Run by outbound-limits.test.js in a process of its own: reads the longest lists Marco takes from CalDAV, Immich and
// WebDAV, sent by a thread, and prints [{ what, n, mb }], the entries it kept and the memory it had added at its highest.
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort } from 'node:worker_threads';

const KB = 1024;
const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

if (!isMainThread) {
  const answer = (href, props) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>\n`;
  const object = (i, file) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${i}\r\nDTSTART:20270101T100000Z\r\nSUMMARY:Evento ${i}\r\nDESCRIPTION:${'Nota '.repeat(120)}\r\n${file}END:VEVENT\r\nEND:VCALENDAR\r\n`;
  const photo = (n) => JSON.stringify({ id: uuid(n), type: 'IMAGE', originalFileName: `IMG_${n}.jpg`, localDateTime: '2024-01-01T10:00:00Z', visibility: 'timeline', exifInfo: { city: 'Valencia', country: 'Spain', lensModel: 'x'.repeat(900) } });
  const file = `ATTACH;ENCODING=BASE64:${'QUJD'.repeat(64 * KB)}\r\n`;
  function* dav(entries) { yield '<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">'; yield* entries; yield '</d:multistatus>'; }
  function* times(n, one) { for (let i = 0; i < n; i++) yield one(i); }
  const list = (url, body) => {
    const at = new URL(url, 'http://x');
    if (at.pathname.startsWith('/cal/')) {
      const files = at.pathname.includes('files');
      if (body.includes('getctag')) return dav([answer(url, '<d:getctag>1</d:getctag>')]);
      if (body.includes('multiget')) return dav([...body.matchAll(/\/(\d+)\.ics/g)].map((m) => answer(`${url}${m[1]}.ics`, `<d:getetag>"${m[1]}"</d:getetag><d:calendar-data>${object(m[1], files ? file : '')}</d:calendar-data>`)));
      return dav(times(files ? 200 : 5000, (i) => answer(`${url}${i}.ics`, `<d:getetag>"${i}"</d:getetag>`)));
    }
    if (at.pathname.startsWith('/dav/')) return dav(times(40_000, (i) => answer(`${url}IMG_${i}.jpg`, '<d:resourcetype/><d:getcontentlength>1000</d:getcontentlength><d:getlastmodified>Sun, 03 May 2026 10:00:00 GMT</d:getlastmodified>')));
    if (url.includes('version')) return [`{"major":${url.includes('old') ? '1,"minor":120' : '2,"minor":1'},"patch":0}`];
    if (url.includes('old')) return (function* old() { yield '{"assets":['; yield* times(20_000, (i) => (i ? ',' : '') + photo(i)); yield ']}'; })();
    const { page, size } = JSON.parse(body);
    return (function* some() { yield '{"albums":{"items":[]},"assets":{"items":['; yield* times(size, (i) => (i ? ',' : '') + photo(page * size + i)); yield `],"nextPage":"${page + 1}"}}`; })();
  };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', async () => {
      res.writeHead(req.method === 'PROPFIND' || req.method === 'REPORT' ? 207 : 200);
      let goOn = () => {};
      res.on('drain', () => goOn()).on('close', () => goOn());
      for (const s of list(req.url, body)) if (!res.destroyed && !res.write(s)) await new Promise((r) => { goOn = r; });
      res.end();
    });
  });
  server.listen(0, '127.0.0.1', () => parentPort.postMessage(server.address().port));
} else {
  const store = await import('../store.js');
  const { readCalendar } = await import('../caldav.js');
  const immich = await import('../immich.js');
  const { scan } = await import('../photoFolders.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-long-'));
  store.initStore(dir);
  const worker = new Worker(new URL(import.meta.url), { resourceLimits: { maxOldGenerationSizeMb: 64 } });
  const url = `http://127.0.0.1:${await new Promise((r) => { worker.once('message', r); })}`;
  const rss = () => process.memoryUsage.rss() / KB / KB;
  const out = [];
  const measure = async (what, fn) => {
    const before = rss();
    let most = before;
    const t = setInterval(() => { most = Math.max(most, rss()); }, 5);
    const n = await fn();
    clearInterval(t);
    out.push({ what, n, mb: Math.round(Math.max(most, rss()) - before) });
  };
  const calendar = (name) => async () => {
    store.updateSecrets((x) => { x.caldav = { accounts: { cd_000000000001: { url: `${url}/cal/${name}/`, origin: url, user: 'u', password: 'p' } } }; });
    return (await readCalendar({ caldavAccount: 'cd_000000000001', caldavUrl: `${url}/cal/${name}/` }, null, { from: new Date('2026-12-01'), to: new Date('2027-12-01') })).objects.size;
  };
  const album = (name) => async () => {
    store.updateConfig((c) => { c.immich = { ...c.immich, enabled: true, url: `${url}/${name}` }; });
    store.updateSecrets((x) => { x.immich = { apiKey: 'k'.repeat(20), origin: url }; });
    immich._reset();
    return (await immich.immichItems({ albumIds: [uuid(1)] })).length;
  };
  await measure('caldav', calendar('plain'));
  await measure('caldav files', calendar('files'));
  await measure('immich', album('new'));
  await measure('immich old', album('old'));
  await measure('webdav', async () => (await scan({ id: 'pf_long0001', type: 'webdav', url: `${url}/dav/f/`, user: '' })).items.length);
  console.log(JSON.stringify(out));
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(0);
}
