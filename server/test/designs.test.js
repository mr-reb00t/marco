// Community designs (core/designsCore.js, designs.js, routes/designs.js): what is taken from marcohome.app and what is
// not, the answers when it is offline, too big, malformed or for a later Marco, and who may ask.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { createDesigns } from '../designs.js';
import { HttpError, requestBuffer } from '../lib/http.js';
import { DESIGNS_LIMITS, DESIGNS_ORIGIN, readDesignFile, readDesignIndex } from '../core/designsCore.js';
import { canvasFromTemplate, exportCanvasFile, readCanvasFile } from '../core/canvasCore.js';

const PASS = 'design-gallery-2026';
const WEBP = Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), Buffer.alloc(32)]);
const entry = (slug, o = {}) => ({
  slug, name: { en: `Design ${slug}`, es: `Diseño ${slug}` }, description: { en: 'A screen.' }, author: { name: 'Marco', url: 'https://marcohome.app/' },
  orientation: 'landscape', needs: ['touch'], minVersion: '0.70.0', preview: { width: 800, height: 450 }, ...o,
});
const index = (...designs) => ({ format: 'marco-designs', version: 1, designs });
const file = (id = 'homePanel', o = {}) => ({ ...exportCanvasFile(canvasFromTemplate(id), { theme: 'dark' }), ...o });

/** marcohome.app as a map of path → an object (JSON), bytes, a number (a status) or an error; `asked`: every path. */
function site(pages) {
  const asked = [];
  const get = async (url, opts) => {
    assert.ok(url.startsWith(`${DESIGNS_ORIGIN}/designs/`), url);
    assert.ok(opts.maxBytes > 0 && opts.timeout > 0, 'every request has a size and a time limit');
    const p = url.slice(DESIGNS_ORIGIN.length + '/designs/'.length);
    asked.push(p);
    const v = pages[p];
    if (v instanceof Error) throw v;
    if (v === undefined) return { status: 404, headers: {}, buffer: Buffer.from('no') };
    if (typeof v === 'number') return { status: v, headers: {}, buffer: Buffer.from('') };
    return { status: 200, headers: {}, buffer: Buffer.isBuffer(v) ? v : Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)) };
  };
  return { asked, get };
}

test('the list: entries that are not right are left out, the rest is cleaned', () => {
  const list = readDesignIndex(index(
    entry('kitchen', { name: { en: `K${'x'.repeat(200)}`, fr: 'Cuisine' }, author: { name: 'Eve\u0000\n', url: 'javascript:alert(1)' }, needs: ['keys', 'root'], extra: '<script>' }),
    entry('kitchen'), entry('../../etc'), entry('No'), entry('no-name', { name: { es: 'Sin inglés' } }), entry('odd', { orientation: 'round' }),
    entry('later', { minVersion: '9.0.0' }), entry('bad-version', { minVersion: 'soon' }), null, 'x',
  ), (min) => min === '9.0.0');
  assert.deepEqual(list.map((d) => [d.slug, d.newer]), [['kitchen', false], ['later', true]]);
  assert.equal(list[0].name.en.length, 60);
  assert.deepEqual(Object.keys(list[0].name), ['en']);
  assert.deepEqual(list[0].author, { name: 'Eve' });
  assert.deepEqual(list[0].needs, ['keys']);
  assert.ok(!('extra' in list[0]));
  for (const bad of [null, [], {}, { format: 'marco-designs', version: 1 }, { format: 'other', version: 1, designs: [] }]) assert.throws(() => readDesignIndex(bad), { code: 'invalid' });
  assert.throws(() => readDesignIndex({ ...index(), version: 2 }), { code: 'newer_version' });
});

test('a design: written again without anything that points into a household, and it imports whole', () => {
  const raw = file();
  const light = raw.canvas.items.find((it) => it.kind === 'ha.light');
  light.props.entity = 'light.their_bedroom';
  raw.picks = { [light.id]: ['entities'] };
  raw.glass = { opacity: 0.4, liquid: { enabled: true }, evil: 'x' };
  raw.script = 'x';
  const out = readDesignFile(raw);
  assert.ok(!JSON.stringify(out).includes('their_bedroom') && !JSON.stringify(out).includes('evil') && !('script' in out));
  assert.equal(out.glass.opacity, 0.4);
  assert.ok(!('liquid' in out.glass));
  const again = readCanvasFile(JSON.parse(JSON.stringify(out)));
  assert.equal(again.dropped, 0);
  assert.equal(again.canvas.items.length, raw.canvas.items.length);
  assert.deepEqual(Object.values(again.picks), [['entities']], 'the card asks for its entity again');
});

test('a design: HTML cards, another file and an empty one are refused; unknown cards mean a later Marco', () => {
  const html = file();
  html.canvas.items[0] = { ...html.canvas.items[0], kind: 'html', props: { html: '<b>x</b>', css: '', bind: [] } };
  assert.throws(() => readDesignFile(html), { code: 'invalid' });
  const inside = file();
  inside.canvas.items[0] = { ...inside.canvas.items[0], kind: 'rotator', props: { cards: [{ kind: 'group', props: { cards: [{ kind: 'html', props: {} }] } }] } };
  assert.throws(() => readDesignFile(inside), { code: 'invalid' });
  assert.throws(() => readDesignFile({ hello: 1 }), { code: 'invalid' });
  assert.throws(() => readDesignFile(file('blank')), { code: 'invalid' });
  const future = file();
  future.canvas.items[0].kind = 'hologram';
  assert.throws(() => readDesignFile(future), { code: 'newer_version' });
  assert.throws(() => readDesignFile(file('homePanel', { version: 2 })), { code: 'newer_version' });
});

test('fetching: one request for several callers, kept ten minutes, and a failure is not kept', async () => {
  let t = 0;
  const s = site({ 'index.json': new HttpError('Host not found', 0), 'kitchen.json': file() });
  const d = createDesigns({ version: '0.70.0', get: s.get, now: () => t });
  await assert.rejects(d.list(), { code: 'offline' });
  const ok = site({ 'index.json': index(entry('kitchen')), 'kitchen.json': file() });
  const e = createDesigns({ version: '0.70.0', get: ok.get, now: () => t });
  await Promise.all([e.list(), e.list(), e.design('kitchen')]);
  await e.design('kitchen');
  assert.deepEqual(ok.asked, ['index.json', 'kitchen.json']);
  t = 11 * 60_000;
  await e.list();
  assert.deepEqual(ok.asked, ['index.json', 'kitchen.json', 'index.json']);
  await assert.rejects(d.list(), { code: 'offline' });
  assert.deepEqual(s.asked, ['index.json', 'index.json'], 'asked again after a failure');
});

test('versions: a pre-release counts as its release, and an unknown version is not held against a design', async () => {
  const pages = { 'index.json': index(entry('kitchen', { minVersion: '0.71.0' })) };
  const newer = async (version) => (await createDesigns({ version, get: site(pages).get }).list())[0].newer;
  assert.equal(await newer('0.70.0'), true);
  assert.equal(await newer('0.71.0-rc.1'), false);
  assert.equal(await newer('dev'), false);
});

// ---- the routes

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-designs-'));
const servers = [];
async function serve(pages, get = site(pages).get) {
  const app = createApp({ version: '0.70.0', dist: path.join(dir, 'no-dist'), designs: createDesigns({ version: '0.70.0', get }) });
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  servers.push(server);
  const base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch' }, body: JSON.stringify({ password: PASS }) });
  const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return (p, headers = { cookie }) => fetch(`${base}/api/admin/designs${p}`, { headers });
}
before(async () => {
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(defaultConfig()).value));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword(PASS), passwordIsDefault: false }));
  store.initStore(dir);
  await ensurePassword();
});
after(() => {
  for (const s of servers) { s.closeAllConnections(); s.close(); }
  fs.rmSync(dir, { recursive: true, force: true });
});
const answer = async (r) => [r.status, (await r.json()).error];

test('routes: the list, a design and its picture for an admin; nobody else, and nothing is asked for them', async () => {
  const s = site({ 'index.json': index(entry('kitchen')), 'kitchen.json': file(), 'kitchen-small.webp': WEBP });
  const get = await serve(null, s.get);
  for (const p of ['', '/kitchen', '/kitchen/preview']) assert.equal((await get(p, {})).status, 401, p);
  assert.deepEqual(s.asked, []);
  assert.equal((await (await get('')).json()).designs[0].slug, 'kitchen');
  const one = await (await get('/kitchen')).json();
  assert.equal(readCanvasFile(one.file).ok, true);
  const pic = await get('/kitchen/preview');
  assert.equal(pic.headers.get('content-type'), 'image/webp');
  assert.deepEqual(Buffer.from(await pic.arrayBuffer()), WEBP);
});

test('routes: offline, too big, malformed, newer and unknown each say so', async () => {
  const offline = await serve({ 'index.json': new HttpError('Timeout (10s)', 0) });
  assert.deepEqual(await answer(await offline('')), [502, 'designs_offline']);
  assert.deepEqual(await answer(await (await serve({ 'index.json': 503 }))('')), [502, 'designs_offline']);
  assert.deepEqual(await answer(await (await serve({ 'index.json': '<html>sign in to this wifi</html>' }))('')), [502, 'designs_invalid']);
  const get = await serve({
    'index.json': index(entry('big'), entry('broken'), entry('later', { minVersion: '0.99.0' }), entry('cards'), entry('gone')),
    'big.json': new HttpError('Response too large', 200), 'broken.json': { canvas: 1 }, 'later.json': file(), 'cards.json': file('homePanel', { version: 7 }),
    'big-small.webp': Buffer.from('<svg onload=alert(1)>'), 'secret.json': file(),
  });
  assert.deepEqual(await answer(await get('/big')), [502, 'designs_invalid']);
  assert.deepEqual(await answer(await get('/broken')), [502, 'designs_invalid']);
  assert.deepEqual(await answer(await get('/later')), [409, 'newer_version']);
  assert.deepEqual(await answer(await get('/cards')), [409, 'newer_version']);
  assert.deepEqual(await answer(await get('/gone')), [404, 'not_found']);
  assert.deepEqual(await answer(await get('/secret')), [404, 'not_found'], 'only what the list names');
  assert.deepEqual(await answer(await get('/..%2Findex')), [404, 'not_found']);
  assert.deepEqual(await answer(await get('/big/preview')), [502, 'designs_invalid']);
});

test('the real fetcher stops at the size cap and does not follow a redirect', async () => {
  const big = http.createServer((req, res) => {
    if (req.url === '/away') return res.writeHead(302, { location: 'http://127.0.0.1:1/' }).end();
    res.writeHead(200);
    res.end(Buffer.alloc(DESIGNS_LIMITS.indexBytes + 1, 32));
  });
  await new Promise((r) => big.listen(0, '127.0.0.1', r));
  servers.push(big);
  const at = (p) => createDesigns({ version: '0.70.0', get: (_url, opts) => requestBuffer(`http://127.0.0.1:${big.address().port}${p}`, opts) });
  await assert.rejects(at('/').list(), { code: 'invalid' });
  await assert.rejects(at('/away').list(), { code: 'offline' });
});
