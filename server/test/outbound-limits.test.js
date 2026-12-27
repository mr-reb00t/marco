// What other servers may make Marco do and keep: redirects into the home, a user and password in an address, answers
// that are compressed or too long, photo libraries and CalDAV calendars without end, pictures that fill the memory,
// messages of Home Assistant, and who may read the data folder.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import dns from 'node:dns';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as store from '../store.js';
import { MAX_BODY, request } from '../lib/http.js';
import { gate } from '../lib/gate.js';
import { testWidget } from '../widgets.js';
import { getObject, readCalendar } from '../caldav.js';
import { MAX_TEXT, withoutFiles } from '../core/caldavCore.js';
import { jsonArrayPieces, multistatusPieces } from '../core/pieces.js';
import { parseListing } from '../core/folderCore.js';
import { FOLDER_LIMITS, scan } from '../photoFolders.js';
import { MAX_ALBUM_ASSETS, immichItems } from '../immich.js';
import { _resetSizes, sizeToMake, sizedImage, withPicture } from '../imageOps.js';
import { openHaSocket } from '../haWs.js';

const servers = [];
/** A server on this machine: `answer(req, res, body)`. Returns { port, url, seen }. */
async function serve(answer) {
  const seen = [];
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => { seen.push({ url: req.url, method: req.method, auth: req.headers.authorization ?? '', host: req.headers.host }); answer(req, res, body); });
  });
  await new Promise((r) => { srv.listen(0, '127.0.0.1', r); });
  servers.push(srv);
  const { port } = srv.address();
  return { port, url: `http://127.0.0.1:${port}`, seen };
}

let dir;
/** name → its addresses, one for each time it is asked (the last one stays). */
const names = new Map();
/** Two addresses of the internet and one at home that are really this machine: a connection to them comes here. */
const HERE = new Set(['203.0.113.7', '203.0.113.8', '192.168.1.20']);
const { TCP } = process.binding('tcp_wrap');
const real = { lookup: dns.lookup, ask: dns.promises.lookup, connect: TCP.prototype.connect, peer: TCP.prototype.getpeername };
const went = new WeakMap();
const addressOf = (host) => { const list = names.get(host); return list.length > 1 ? list.shift() : list[0]; };
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-outlim-'));
  store.initStore(dir);
  dns.lookup = (host, options, cb) => {
    if (!names.has(host)) return real.lookup(host, options, cb);
    const address = addressOf(host);
    return options?.all ? cb(null, [{ address, family: 4 }]) : cb(null, address, 4);
  };
  dns.promises.lookup = async (host, options) => (names.has(host) ? [{ address: addressOf(host), family: 4 }] : real.ask(host, options));
  TCP.prototype.connect = function connect(req, ip, ...rest) {
    if (HERE.has(ip)) went.set(this, ip);
    return real.connect.call(this, req, HERE.has(ip) ? '127.0.0.1' : ip, ...rest);
  };
  TCP.prototype.getpeername = function getpeername(out) {
    const err = real.peer.call(this, out);
    if (went.has(this)) out.address = went.get(this);
    return err;
  };
});
after(async () => {
  dns.lookup = real.lookup;
  dns.promises.lookup = real.ask;
  TCP.prototype.connect = real.connect;
  TCP.prototype.getpeername = real.peer;
  for (const s of servers) { s.closeAllConnections(); await new Promise((r) => { s.close(r); }); }
  fs.rmSync(dir, { recursive: true, force: true });
});

const HOME = /address in your home network/;

test('a server on the internet cannot send a request into the home; one at home, or the same name, can', async () => {
  const router = await serve((req, res) => res.end('router'));
  let to = '';
  const feed = await serve((req, res) => {
    if (req.url === '/new') return res.end('moved here');
    res.writeHead(302, { location: to }).end();
  });
  names.set('feed.example', ['203.0.113.7']);
  names.set('inside.example', ['127.0.0.1']);
  names.set('nas.example', ['192.168.1.20']);
  const outside = `http://feed.example:${feed.port}/`;
  for (to of [`${router.url}/a`, `http://localhost:${router.port}/`, `http://[::1]:${router.port}/`, `http://[::ffff:127.0.0.1]:${router.port}/`, `http://inside.example:${router.port}/`, 'http://192.168.1.1/', 'http://169.254.169.254/', 'http://router.lan/', 'http://100.64.0.1/']) {
    await assert.rejects(request(outside, { timeout: 2000 }), HOME, to);
  }
  assert.equal(router.seen.length, 0);
  // through another server on the way
  to = `http://feed.example:${feed.port}/new`;
  assert.equal((await request(outside)).text, 'moved here');
  to = '/new';
  assert.equal((await request(outside)).text, 'moved here');
  // what the owner typed is at home: a NAS may send where it wants
  to = `${router.url}/b`;
  assert.equal((await request(feed.url)).text, 'router');
  assert.equal((await request(`http://nas.example:${feed.port}/`)).text, 'router');
  assert.equal(router.seen.length, 2);

  // the Test button of a widget
  to = `${router.url}/c`;
  assert.equal((await testWidget({ type: 'web', url: outside })).error, 'fetch_failed');
  assert.equal(router.seen.length, 2);
  assert.equal((await testWidget({ type: 'web', url: feed.url })).ok, true);
});

test('a server on the internet that changes its own name while it is asked still cannot', async () => {
  const router = await serve((req, res) => res.end('router'));
  let to = '';
  const feed = await serve((req, res) => res.writeHead(302, { location: to, connection: 'close' }).end());
  const guard = { insecureTls: false, timeout: 2000 };
  for (to of [`${router.url}/a`, `http://turn.example:${router.port}/b`]) {
    for (const ask of [
      () => request(`http://turn.example:${feed.port}/`, guard),
      () => request(`http://turn.example:${feed.port}/`, { ...guard, method: 'POST', body: 'x' }),
      async () => { const r = await testWidget({ type: 'web', url: `http://turn.example:${feed.port}/` }); if (!r.ok) throw new Error(HOME.source); },
    ]) {
      // on the internet when it answers, and at home for whoever looks again
      names.set('turn.example', ['203.0.113.8', '127.0.0.1']);
      await assert.rejects(ask(), HOME, to);
    }
  }
  assert.equal(router.seen.length, 0);
});

test('redirects: how a request goes on, where they end, and a broken one', async () => {
  let to = '';
  let status = 302;
  const s = await serve((req, res, body) => {
    if (req.url.startsWith('/end')) return res.end(`${req.method} ${body}`);
    res.writeHead(status, to ? { location: to } : {}).end();
  });
  to = '/end';
  assert.equal((await request(`${s.url}/`, { method: 'POST', body: 'x' })).text, 'GET ');
  status = 307;
  assert.equal((await request(`${s.url}/`, { method: 'POST', body: 'x' })).text, 'POST x');
  to = '/again';
  await assert.rejects(request(`${s.url}/`), /Too many redirects/);
  for (to of ['ftp://127.0.0.1/x', 'http://[', 'javascript:0']) await assert.rejects(request(`${s.url}/`), /Invalid redirect/);
  to = '';
  await assert.rejects(request(`${s.url}/`), /HTTP 307/);
  await assert.rejects(request(`${s.url}/`, { redirect: 'error' }), /Redirect not allowed/);
});

test('a user and password in an address: sent as a sign-in, to that server only, and never in an error', async () => {
  const other = await serve((req, res) => res.end('other'));
  let to = '';
  const s = await serve((req, res) => {
    if (req.headers.authorization !== `Basic ${Buffer.from('ana:cl@ve ñ').toString('base64')}`) return res.writeHead(401).end();
    if (to) return res.writeHead(302, { location: to }).end();
    res.end('mine');
  });
  const url = `http://ana:${encodeURIComponent('cl@ve ñ')}@127.0.0.1:${s.port}/cal.ics`;
  assert.equal((await request(url)).text, 'mine');
  to = `${other.url}/x`;
  assert.equal((await request(url)).text, 'other');
  assert.deepEqual(other.seen.map((x) => x.auth), ['']);
  // the same with a header of the caller
  await request(`${s.url}/`, { headers: { Authorization: `Basic ${Buffer.from('ana:cl@ve ñ').toString('base64')}` } });
  assert.deepEqual(other.seen.map((x) => x.auth), ['', '']);
  for (const bad of ['http://ana:secreta@127.0.0.1:1/x.ics', 'http://ana:secreta@[/x', 'http://ana:secreta@127.0.0.1:6000/x', 'http://ana:sec%reta@127.0.0.1:1/x']) {
    await assert.rejects(request(bad, { timeout: 2000 }), (e) => !/secreta|sec%reta|ana:/.test(e.message), bad);
  }
});

test('an answer too long is an error, or its beginning when that is asked', async () => {
  const s = await serve((req, res) => {
    if (req.url === '/zip') return res.writeHead(200, { 'content-encoding': 'gzip' }).end(zlib.gzipSync(Buffer.alloc(MAX_BODY + 1000, 'a')));
    if (req.url === '/said') res.writeHead(200, { 'content-length': MAX_BODY + 1000 });
    res.end(Buffer.alloc(MAX_BODY + 1000, 'a'));
  });
  for (const at of ['/', '/said', '/zip']) {
    await assert.rejects(request(s.url + at), /too large/, at);
    const r = await request(s.url + at, { cutBody: true });
    assert.deepEqual([r.cut, r.text.length], [true, MAX_BODY], at);
  }
});

test('a CalDAV calendar: what fits is read, events with files in them too, and the rest is said to be missing', async () => {
  const MB = 1024 * 1024;
  let sizes = {};
  let notes = {};
  let version = 1;
  const object = (id) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${id}\r\nDTSTART:20270101T100000Z\r\nATTACH:${'A'.repeat(sizes[id])}\r\n AAAA\r\nDESCRIPTION:${'n'.repeat(notes[id] ?? 0)}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
  const answer = (id, props) => `<d:response><d:href>/c/${id}.ics</d:href><d:propstat><d:prop>${props}</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const s = await serve((req, res, body) => {
    const list = req.method === 'PROPFIND' ? answer('x', `<d:getctag>${version}</d:getctag>`)
      : body.includes('multiget') ? [...body.matchAll(/\/c\/(\w+)\.ics/g)].map(([, id]) => answer(id, `<d:getetag>"${id}"</d:getetag><d:calendar-data>${object(id)}</d:calendar-data>`)).join('')
        : Object.keys(sizes).map((id) => answer(id, `<d:getetag>"${id}"</d:getetag>`)).join('');
    res.writeHead(207).end(`<d:multistatus xmlns:d="DAV:">${list}</d:multistatus>`);
  });
  store.updateSecrets((x) => { x.caldav = { accounts: { cd_000000000001: { url: `${s.url}/c/`, origin: s.url, user: 'u', password: 'p' } } }; });
  const source = { caldavAccount: 'cd_000000000001', caldavUrl: `${s.url}/c/` };
  const window = { from: new Date('2026-12-01'), to: new Date('2027-12-01') };

  // together over what one answer may be, but not over what is kept
  sizes = { a: 7 * MB, b: 7 * MB, e: 7 * MB, c: 100 };
  let r = await readCalendar(source, null, window);
  assert.deepEqual([[...r.objects.keys()], r.limited], [['/c/a.ics', '/c/b.ics', '/c/e.ics', '/c/c.ics'], false]);
  assert.ok([...r.objects.values()].every((o) => o.text.includes('DTSTART') && !o.text.includes('ATTACH') && o.text.length < 1000), 'without the files');
  assert.ok((await getObject(source, '/c/a.ics')).text.length > 7 * MB, 'whole, to change it');
  // one too large on its own, and notes that are more than is kept
  sizes = { a: 20 * MB, b: 100, c: 100, d: 100, e: 100, f: 100 };
  notes = { b: 7 * MB, d: 7 * MB, e: 7 * MB };
  version++;
  r = await readCalendar(source, null, window);
  assert.equal(r.limited, true);
  for (const id of ['b', 'c', 'd', 'f']) assert.ok(r.objects.has(`/c/${id}.ics`), id);
  assert.equal(r.objects.size, 4);
  // read again: what was kept counts, and nothing grows
  version++;
  r = await readCalendar(source, r, window);
  assert.equal(r.limited, true);
  assert.ok([...r.objects.values()].reduce((n, o) => n + o.text.length, 0) <= MAX_TEXT);
  // unchanged: the same, still said to be short
  const before = s.seen.length;
  r = await readCalendar(source, r, { ...window, covered: true });
  assert.deepEqual([r.changed, r.limited, s.seen.length - before], [false, true, 1]);
});

test('an Immich album: long names are cut, the limit of photos holds, and one list is read at a time', async () => {
  const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  let now = 0;
  let most = 0;
  const s = await serve((req, res, body) => {
    res.setHeader('content-type', 'application/json');
    if (req.url.includes('version')) return res.end('{"major":2,"minor":1,"patch":0}');
    const { page, albumIds } = JSON.parse(body);
    const items = Array.from({ length: 1000 }, (_, i) => ({ id: uuid(page * 1000 + i + Number(albumIds[0].slice(-2)) * 1e6), type: 'IMAGE', originalFileName: `IMG_${i}${'x'.repeat(i ? 0 : 100_000)}.jpg`, exifInfo: { city: i ? 'Valencia' : 'V'.repeat(100_000) } }));
    now++;
    most = Math.max(most, now);
    setTimeout(() => { now--; res.end(JSON.stringify({ assets: { items, nextPage: String(page + 1) } })); }, 2);
  });
  store.updateConfig((c) => { c.immich = { ...c.immich, enabled: true, url: s.url }; });
  store.updateSecrets((x) => { x.immich = { apiKey: 'k'.repeat(20), origin: s.url }; });
  const items = await immichItems({ albumIds: [uuid(1), uuid(2), uuid(3), uuid(4)] });
  assert.equal(items.length, 4 * MAX_ALBUM_ASSETS);
  assert.equal(most, 1);
  assert.ok(items.every((x) => x.name.length <= 255 && x.city.length <= 80));
});

test('a WebDAV folder: a subfolder too large is left out and the rest shows; names no disk has are not kept', async () => {
  const entry = (href, isDir) => `<d:response><d:href>${href}</d:href><d:propstat><d:prop><d:resourcetype>${isDir ? '<d:collection/>' : ''}</d:resourcetype><d:getcontentlength>1000</d:getcontentlength></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
  const long = 'n'.repeat(300);
  const s = await serve((req, res) => {
    const list = req.url === '/f/' ? entry('/f/uno.jpg') + entry(`/f/${long}.jpg`) + entry('/f/big/', true) + entry('/f/ok/', true) : req.url === '/f/ok/' ? entry('/f/ok/dos.jpg') : ' '.repeat(25 * 1024 * 1024);
    res.writeHead(207).end(`<d:multistatus xmlns:d="DAV:">${list}</d:multistatus>`);
  });
  const e = await scan({ id: 'pf_limits01', type: 'webdav', url: `${s.url}/f/`, user: '' });
  assert.deepEqual([e.items.map((x) => x.p), e.partial, e.error], [['uno.jpg', 'ok/dos.jpg'], true, null]);
  assert.ok(FOLDER_LIMITS.listBytes >= 256 * 1024 * 1024, 'room for 5000 folders of 100 photos');
  assert.deepEqual(parseListing(`<d:multistatus xmlns:d="DAV:">${entry(`/f/${'%C3%B1'.repeat(200)}.jpg`)}</d:multistatus>`, 'https://nas.lan/f/').map((x) => x.rel.length), [204], 'a long name with accents');
});

test('a list read as it comes is the list that was read whole, however it is cut', () => {
  const one = (i, text = '') => `<D:response>\n<D:href>/f/${i}.jpg</D:href><D:propstat><D:prop><D:x>${text}</D:x></D:prop><D:status>HTTP/1.1 200 OK</D:status><D:responsedescription>response</D:responsedescription></D:propstat>\n</D:response>`;
  const xml = `<?xml version="1.0"?>\n<D:multistatus xmlns:D="DAV:">\n${Array.from({ length: 30 }, (_, i) => one(i, i === 7 ? 'g'.repeat(5000) : 'ñ')).join('\n\n   ')}\n</D:multistatus>\n`;
  const json = `{"note":"\\"assets\\":[{\\"id\\":0}]","assets":{"total":4,"items":[${[{ id: 1, s: 'a]}"\\' }, { id: 2, deep: [{ a: [1, { b: '}' }] }] }, { id: 3, s: 'g'.repeat(5000) }, { id: 4 }].map((x) => JSON.stringify(x)).join(' ,\n')}],"facets":[],"nextPage":"2"}}`;
  for (const step of [1, 7, 64, 1000, 1e6]) {
    const got = [];
    const p = multistatusPieces((x) => got.push(...x.matchAll(/\/f\/(\d+)\.jpg/g)), 3000);
    for (let i = 0; i < xml.length; i += step) p.push(xml.slice(i, i + step));
    assert.match(p.end().replace(/\s+/g, ' '), /^<\?xml version="1.0"\?> <D:multistatus xmlns:D="DAV:"> ?<\/D:multistatus> ?$/);
    assert.deepEqual([got.map((m) => m[1]).join(), p.skipped], [Array.from({ length: 30 }, (_, i) => i).filter((i) => i !== 7).join(), 1], `xml by ${step}`);
    const ids = [];
    const j = jsonArrayPieces(/"assets":\{[^[\]{}]{0,900}"items":\[/, (a) => { ids.push(a.id); return false; }, 3000);
    for (let i = 0; i < json.length; i += step) j.push(json.slice(i, i + step));
    assert.deepEqual([ids, j.found(), /"nextPage":"(\d)"/.exec(j.around())?.[1]], [[1, 2, 4], true, '2'], `json by ${step}`);
  }
  const endless = multistatusPieces(() => {}, 100);
  assert.throws(() => { for (let i = 0; i < 100; i++) endless.push('x'.repeat(1000)); }, /too large/);
  assert.equal(withoutFiles('BEGIN:VEVENT\r\nATTACH;X=1:AA\r\n AA\r\n\tAA\r\nSUMMARY:a\r\n  b\r\nATTACH:http://x/y\r\nEND:VEVENT'), 'BEGIN:VEVENT\r\nSUMMARY:a\r\n  b\r\nEND:VEVENT');
});

test('a long list of another server does not fill the memory of a small computer', () => {
  // in a process of its own, with the heap of a small one: what it adds at its highest
  const out = execFileSync(process.execPath, ['--max-old-space-size=128', fileURLToPath(new URL('./longLists.js', import.meta.url))], { encoding: 'utf8', timeout: 120_000 });
  const got = JSON.parse(out.trim().split('\n').pop());
  assert.deepEqual(got.map((x) => [x.what, x.n]), [['caldav', 5000], ['caldav files', 200], ['immich', 20_000], ['immich old', 20_000], ['webdav', 40_000]]);
  for (const { what, mb } of got) assert.ok(mb < 200, `${what}: ${mb} MB`);
});

test('a picture that would fill the memory is refused by its header; a camera\'s large JPEG is not', async () => {
  const flat = (width, height) => sharp({ create: { width, height, channels: 3, background: '#336699' } });
  const progressive = await flat(9000, 7000).jpeg({ progressive: true }).toBuffer();
  const camera = await flat(12000, 9000).withMetadata({ orientation: 6 }).jpeg().toBuffer();
  let decoded = 0;
  const work = () => { decoded++; };
  await assert.rejects(withPicture(sharp, progressive, work), /too large/);
  assert.equal(decoded, 0);
  await withPicture(sharp, camera, work);
  assert.equal(decoded, 1);
  const file = path.join(dir, 'camera.jpg');
  fs.writeFileSync(file, camera);
  const { width, height } = await sharp(await sizedImage(file, 'camera', 1080, 1920)).metadata();
  assert.deepEqual([width, height], [1080, 1920]);
});

test('sizes of a photo: those of a home are exact, and past 64 different ones they go up in steps', () => {
  _resetSizes();
  const now = Date.now();
  for (let i = 0; i < 64; i++) assert.deepEqual(sizeToMake(100 + i, 300, 'a', now), { w: 100 + i, h: 300 });
  assert.deepEqual(sizeToMake(100, 300, 'a', now), { w: 100, h: 300 }, 'one that is known');
  assert.deepEqual(sizeToMake(1001, 65, 'a', now), { w: 1080, h: 96 });
  assert.deepEqual(sizeToMake(1001, 65, 'b', now), { w: 1001, h: 65 }, 'another link has its own');
  assert.deepEqual(sizeToMake(3840, 3840, 'a', now), { w: 3840, h: 3840 });
  assert.deepEqual(sizeToMake(1001, 65, 'a', now + 25 * 3600_000), { w: 1001, h: 65 }, 'a day later the old ones are gone');
  const made = new Set();
  for (let w = 64; w <= 3840; w += 7) for (const h of [64, 777, 3840]) { const s = sizeToMake(w, h, 'a', now + 26 * 3600_000); assert.ok(s.w >= w && s.h >= h); made.add(`${s.w}x${s.h}`); }
  assert.ok(made.size < 64 + 20 * 3, String(made.size));
  _resetSizes();
});

test('one link cannot fill the queue of photos to cut', async () => {
  _resetSizes();
  const file = path.join(dir, 'small.jpg');
  fs.writeFileSync(file, await sharp({ create: { width: 900, height: 600, channels: 3, background: '#336699' } }).jpeg().toBuffer());
  const ask = (who, n) => Promise.allSettled(Array.from({ length: n }, (_, i) => sizedImage(file, `small-${who}`, 100 + i, 100, 0.5, 0.5, who)));
  const [greedy, other] = await Promise.all([ask('a', 40), ask('b', 6)]);
  assert.equal(greedy.filter((r) => r.status === 'fulfilled').length, 12);
  assert.ok(greedy.filter((r) => r.status === 'rejected').every((r) => /too many photos/.test(r.reason.message)));
  assert.ok(other.every((r) => r.status === 'fulfilled'));
  assert.ok((await ask('a', 12)).every((r) => r.status === 'fulfilled'), 'its turn comes again, and those made are free');
  _resetSizes();
});

test('photos cut for one link: many at first, and then a few a minute', async (t) => {
  _resetSizes();
  t.mock.timers.enable({ apis: ['Date'], now: Date.now() });
  const file = path.join(dir, 'tiny.jpg');
  fs.writeFileSync(file, await sharp({ create: { width: 64, height: 64, channels: 3, background: '#336699' } }).jpeg().toBuffer());
  let n = 0;
  /** Asks one at a time until it is refused: how many were made. */
  const run = async (who, most = 1000) => {
    for (let i = 0; i < most; i++) { try { await sizedImage(file, `tiny-${n++}`, 64, 64, 0.5, 0.5, who); } catch { return i; } }
    return most;
  };
  assert.equal(await run('a'), 300);
  assert.equal(await run('b', 5), 5, 'another link');
  t.mock.timers.tick(60_000);
  assert.equal(await run('a'), 10);
  t.mock.timers.tick(3600_000);
  assert.equal(await run('a'), 300, 'rested: as at first');
  _resetSizes();
});

test('gate: in order, never more than its number, and a failure lets the next one in', async () => {
  const g = gate(2);
  let now = 0, most = 0;
  const order = [];
  const r = await Promise.allSettled([1, 2, 3, 4, 5].map((i) => g(async () => {
    most = Math.max(most, ++now);
    await new Promise((x) => { setTimeout(x, 5); });
    now--;
    order.push(i);
    if (i === 2) throw new Error('no');
  })));
  assert.deepEqual([most, order, r[1].status, g.waiting()], [2, [1, 2, 3, 4, 5], 'rejected', 0]);
});

test('Home Assistant: a message without end closes the connection', async () => {
  let ws;
  class Fake extends EventTarget {
    constructor() { super(); ws = this; }
    send(text) { if (JSON.parse(text).type === 'auth') queueMicrotask(() => this.say('{"type":"auth_ok"}')); }
    say(data) { this.dispatchEvent(Object.assign(new Event('message'), { data })); }
    close() { this.dispatchEvent(new Event('close')); }
  }
  const opening = openHaSocket({ url: 'http://ha.lan:8123', token: 't', WebSocketImpl: Fake });
  ws.say('{"type":"auth_required"}');
  const api = await opening;
  const call = api.call({ type: 'get_states' });
  ws.say(JSON.stringify({ id: 1, type: 'result', success: true, result: ['x'.repeat(20 * 1024 * 1024)] }));
  assert.equal((await call)[0].length, 20 * 1024 * 1024);
  const second = api.call({ type: 'get_states' });
  ws.say(' '.repeat(33 * 1024 * 1024));
  await assert.rejects(second, /closed/);
  assert.equal(api.open, false);
});

test('the data folder is closed to other users, also one that was there; one of somebody else is left alone', { skip: process.platform === 'win32' }, () => {
  const mode = (d) => fs.statSync(d).mode & 0o777;
  const fresh = path.join(dir, 'fresh');
  store.initStore(fresh);
  assert.equal(mode(fresh), 0o700);
  const old = path.join(dir, 'old');
  fs.mkdirSync(old);
  fs.chmodSync(old, 0o755);
  store.initStore(old);
  assert.equal(mode(old), 0o700);
  if (process.getuid() === 0) {
    const shared = path.join(dir, 'shared');
    fs.mkdirSync(shared);
    fs.chmodSync(shared, 0o775);
    fs.chownSync(shared, 12345, 12345);
    store.initStore(shared);
    assert.equal(mode(shared), 0o775);
  }
  // a disk that takes no permissions: Marco starts all the same
  const chmod = fs.chmodSync;
  fs.chmodSync = () => { throw Object.assign(new Error('EPERM: operation not permitted'), { code: 'EPERM' }); };
  try {
    const flat = path.join(dir, 'flat');
    fs.mkdirSync(flat, { mode: 0o755 });
    assert.ok(store.initStore(flat).config);
  } finally {
    fs.chmodSync = chmod;
    store.initStore(dir);
  }
});
