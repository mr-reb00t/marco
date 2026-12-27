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
import sharp from 'sharp';
import * as store from '../store.js';
import { MAX_BODY, request } from '../lib/http.js';
import { gate } from '../lib/gate.js';
import { testWidget } from '../widgets.js';
import { readCalendar } from '../caldav.js';
import { MAX_TEXT } from '../core/caldavCore.js';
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
/** name → [where a connection to it goes, what it says when it is asked who it is]. */
const names = new Map();
const real = { lookup: dns.lookup, ask: dns.promises.lookup };
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-outlim-'));
  store.initStore(dir);
  dns.lookup = (host, options, cb) => {
    const n = names.get(host);
    if (!n) return real.lookup(host, options, cb);
    return options?.all ? cb(null, [{ address: n[0], family: 4 }]) : cb(null, n[0], 4);
  };
  dns.promises.lookup = async (host, options) => (names.has(host) ? [{ address: names.get(host)[1], family: 4 }] : real.ask(host, options));
});
after(async () => {
  dns.lookup = real.lookup;
  dns.promises.lookup = real.ask;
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
  // it connects here, and is said to be on the internet
  names.set('feed.example', ['127.0.0.1', '203.0.113.7']);
  names.set('inside.example', ['127.0.0.1', '127.0.0.1']);
  names.set('nas.example', ['127.0.0.1', '192.168.1.20']);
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
  let version = 1;
  const object = (id) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:${id}\r\nDTSTART:20270101T100000Z\r\nATTACH:${'A'.repeat(sizes[id])}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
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
  sizes = { a: 9 * MB, b: 9 * MB, c: 100 };
  let r = await readCalendar(source, null, window);
  assert.deepEqual([[...r.objects.keys()], r.limited], [['/c/a.ics', '/c/b.ics', '/c/c.ics'], false]);
  // one too large on its own, and more than is kept
  sizes = { a: 20 * MB, b: 12 * MB, c: 100, d: 12 * MB, e: 12 * MB, f: 100 };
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

test('an Immich album: long names are cut, the limit of photos holds, and two lists are read at once', async () => {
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
  assert.equal(most, 2);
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
  for (let i = 0; i < 64; i++) assert.deepEqual(sizeToMake(100 + i, 300, now), { w: 100 + i, h: 300 });
  assert.deepEqual(sizeToMake(100, 300, now), { w: 100, h: 300 }, 'one that is known');
  assert.deepEqual(sizeToMake(1001, 65, now), { w: 1080, h: 96 });
  assert.deepEqual(sizeToMake(3840, 3840, now), { w: 3840, h: 3840 });
  assert.deepEqual(sizeToMake(1001, 65, now + 25 * 3600_000), { w: 1001, h: 65 }, 'a day later the old ones are gone');
  const made = new Set();
  for (let w = 64; w <= 3840; w += 7) for (const h of [64, 777, 3840]) { const s = sizeToMake(w, h, now + 26 * 3600_000); assert.ok(s.w >= w && s.h >= h); made.add(`${s.w}x${s.h}`); }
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
