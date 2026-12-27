// The app for the tests of photo folders, MQTT and the e-ink image, with an admin signed in; a WebDAV server and an MQTT
// broker small enough to misbehave on request.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword, _resetLoginLimits } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays } from '../displays.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetShowing } from '../showing.js';
import { _resetAnnouncements } from '../announce.js';
import { _resetTokenState } from '../tokens.js';
import { _resetValues } from '../values.js';
import { syncDisplayKeys } from '../displayAccess.js';
import { _setPicsumList, resetPhotoHistory } from '../photos.js';
import { _resetPhotoFolders } from '../photoFolders.js';
import { _resetEink } from '../eink.js';
import { _resetSourceRoutes } from '../routes/sources.js';
import { PacketReader, TYPE, packet, publishPacket, readVarint, parsePublish } from '../lib/mqtt.js';

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(fn, what = 'condition', ms = 5000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out: ${what}`);
    await wait(15);
  }
}

/**
 * Run `fn({ base, call, admin, dir, save })` on the real app. `mut(config)` before it starts; `data` = the name of the
 * data folder inside a folder of its own (`dir`), which is then an allowed root for photos.
 */
export async function withApp(fn, { mut = () => {} } = {}) {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'marco-src-')));
  const data = path.join(dir, 'data');
  fs.mkdirSync(data);
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.weather.provider = 'open-meteo';
  for (const s of c.screens) s.weather.enabled = false;
  mut(c);
  const v = validateConfig(c);
  assert.deepEqual(v.errors, []);
  fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify(v.value));
  fs.writeFileSync(path.join(data, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  store.initStore(data);
  for (const reset of [_resetDisplays, _resetPrivacy, _resetShowing, _resetAnnouncements, _resetTokenState, _resetValues, _resetLoginLimits, resetPhotoHistory, _resetPhotoFolders, _resetEink, _resetSourceRoutes]) reset();
  _setPicsumList([{ id: '1', author: 'Stock', width: 3000, height: 2000 }]);
  await ensurePassword();
  syncDisplayKeys();
  const server = await new Promise((resolve) => { const x = createApp({ version: 'test', dist: path.join(dir, 'no-dist') }).listen(0, '127.0.0.1', () => resolve(x)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, headers = {} } = {}) => {
    const r = await fetch(base + url, { method, headers: { ...headers, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    const buffer = Buffer.from(await r.arrayBuffer());
    let json = null;
    try { json = JSON.parse(buffer.toString('utf8')); } catch { /* not JSON */ }
    return { status: r.status, headers: r.headers, buffer, text: buffer.toString('utf8'), json };
  };
  try {
    const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
    assert.equal(login.status, 200);
    const cookie = login.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    const admin = (method, url, body) => call(method, url, { body, headers: { cookie } });
    /** Change the saved config through the admin's own route. */
    const save = async (change) => {
      const next = structuredClone(store.getConfig());
      change(next);
      const r = await admin('PUT', '/api/admin/config', next);
      assert.equal(r.status, 200, r.text);
      return r.json;
    };
    await fn({ base, call, admin, save, dir, data });
  } finally {
    closeAll();
    _resetPhotoFolders();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

/**
 * A WebDAV server. `files`: path → Buffer, `root`: where the share is. `opts`: { user, password, digest, extra(dir) →
 * more <response> XML, status } (changed while it runs too). `log`: the requests it got, as [method, path, auth].
 */
export async function fakeDav(files, opts = {}) {
  const root = opts.root ?? '/dav/Fotos y más/';
  const log = [];
  const o = { ...opts };
  const nonce = 'abc123';
  const md5 = (s) => createHash('md5').update(s).digest('hex');
  const allowed = (req) => {
    if (!o.user) return true;
    const a = req.headers.authorization ?? '';
    if (!o.digest) return a === `Basic ${Buffer.from(`${o.user}:${o.password}`).toString('base64')}`;
    const f = Object.fromEntries([...a.matchAll(/(\w+)="?([^",]+)"?/g)].map((m) => [m[1], m[2]]));
    return a.startsWith('Digest') && Buffer.from(f.username ?? '', 'latin1').toString('utf8') === o.user && f.response === md5(`${md5(`${o.user}:nas:${o.password}`)}:${nonce}:${f.nc}:${f.cnonce}:auth:${md5(`${req.method}:${f.uri}`)}`);
  };
  const server = http.createServer((req, res) => {
    const at = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    log.push([req.method, at, req.headers.authorization ?? '']);
    req.resume();
    if (o.status) return res.writeHead(o.status, o.status === 302 ? { location: 'http://127.0.0.1:1/elsewhere/' } : {}).end();
    if (!allowed(req)) return res.writeHead(401, { 'www-authenticate': o.digest ? `Digest realm="nas", nonce="${nonce}", qop="auth"` : 'Basic realm="nas"' }).end();
    if (req.method === 'GET') {
      const body = at.startsWith(root) ? files[at.slice(root.length)] : null;
      return body ? res.writeHead(200).end(body) : res.writeHead(404).end();
    }
    if (req.method !== 'PROPFIND') return res.writeHead(405).end();
    const dir = at.startsWith(root) ? at.slice(root.length).replace(/\/$/, '') : null;
    const inside = Object.keys(files).filter((f) => dir !== null && (dir === '' || f.startsWith(`${dir}/`))).map((f) => f.slice(dir ? dir.length + 1 : 0));
    if (dir === null || (dir && !inside.length)) return res.writeHead(404).end();
    const href = (rel) => esc(root.split('/').map(encodeURIComponent).join('/') + rel.split('/').map(encodeURIComponent).join('/'));
    const entry = (rel, isDir, size = 0) => `<d:response><d:href>${href(rel)}${isDir && rel ? '/' : ''}</d:href><d:propstat><d:prop><d:resourcetype>${isDir ? '<d:collection/>' : ''}</d:resourcetype><d:getcontentlength>${size}</d:getcontentlength><d:getlastmodified>Sun, 03 May 2026 10:00:00 GMT</d:getlastmodified></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>`;
    const p = dir ? `${dir}/` : '';
    const xml = [entry(dir, true), ...new Set(inside.filter((f) => f.includes('/')).map((f) => entry(p + f.split('/')[0], true))),
      ...inside.filter((f) => !f.includes('/')).map((f) => entry(p + f, false, o.sizes?.[p + f] ?? files[p + f].length))].join('');
    res.writeHead(207, { 'content-type': 'application/xml' }).end(`<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${xml}${o.extra?.(dir) ?? ''}</d:multistatus>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { url: origin + root.split('/').map(encodeURIComponent).join('/'), origin, log, opts: o, close: () => { server.closeAllConnections(); return new Promise((r) => server.close(r)); } };
}

/**
 * An MQTT broker for one or more clients: retained messages, last wills, subscriptions with "+". `opts` (changed while
 * it runs too): { user, password, refuse: CONNACK code, silent: answers nothing, noPing }. `messages`: every PUBLISH it
 * got; `send(topic, payload, { retain })` to the subscribers.
 */
export async function fakeBroker(opts = {}) {
  const o = { ...opts };
  const retained = new Map();
  const messages = [];
  const connects = [];
  const clients = new Set();
  const match = (filter, topic) => new RegExp(`^${filter.split('/').map((x) => (x === '+' ? '[^/]+' : x)).join('/')}$`).test(topic);
  const deliver = (topic, payload, retain) => {
    for (const c of clients) if (c.subs.some((s) => match(s, topic))) c.socket.write(publishPacket({ version: c.version, topic, payload, qos: 1, id: 7, retain }));
  };
  const server = net.createServer((socket) => {
    const c = { socket, subs: [], version: 4, will: null, clean: false };
    const reader = new PacketReader(1024 * 1024, (type, flags, body) => {
      if (type === TYPE.CONNECT) {
        c.version = body[6];
        const f = body[7];
        let at = 10;
        const str = () => { const n = body.readUInt16BE(at); at += 2 + n; return body.toString('utf8', at - n, at); };
        const props = () => { if (c.version === 5) { const v = readVarint(body, at); at += v.size + v.value; } };
        props();
        const id = str();
        if (f & 4) { props(); c.will = { topic: str(), payload: str(), retain: Boolean(f & 32) }; }
        const user = f & 128 ? str() : '', password = f & 64 ? str() : '';
        connects.push({ id, user, password, version: c.version });
        if (o.silent) return;
        const code = o.refuse ?? (o.user && (user !== o.user || password !== o.password) ? (c.version === 5 ? 134 : 4) : 0);
        socket.write(packet(TYPE.CONNACK, 0, Buffer.from(c.version === 5 ? [0, code, 0] : [0, code])));
        if (code) return void socket.end();
        clients.add(c);
      } else if (type === TYPE.PUBLISH) {
        const m = parsePublish(flags, body, c.version);
        const payload = m.payload.toString('utf8');
        messages.push({ topic: m.topic, payload, retain: m.retain });
        if (m.retain) { if (payload) retained.set(m.topic, payload); else retained.delete(m.topic); }
        if (m.qos) socket.write(packet(TYPE.PUBACK, 0, Buffer.from([m.id >> 8, m.id & 255])));
        deliver(m.topic, payload, false);
      } else if (type === TYPE.SUBSCRIBE) {
        let at = 2 + (c.version === 5 ? 1 : 0);
        const codes = [];
        while (at < body.length) { const n = body.readUInt16BE(at); c.subs.push(body.toString('utf8', at + 2, at + 2 + n)); at += 3 + n; codes.push(1); }
        socket.write(packet(TYPE.SUBACK, 0, body.subarray(0, 2), ...(c.version === 5 ? [Buffer.from([0])] : []), Buffer.from(codes)));
        for (const [topic, payload] of retained) if (c.subs.some((s) => match(s, topic))) socket.write(publishPacket({ version: c.version, topic, payload, retain: true }));
      } else if (type === TYPE.PINGREQ && !o.noPing) socket.write(packet(TYPE.PINGRESP, 0));
      else if (type === TYPE.DISCONNECT) c.clean = true;
    });
    socket.on('data', (d) => reader.push(d));
    socket.on('error', () => {});
    socket.on('close', () => {
      if (clients.delete(c) && c.will && !c.clean) { messages.push({ ...c.will, will: true }); retained.set(c.will.topic, c.will.payload); }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    port: server.address().port, opts: o, retained, messages, connects, clients,
    send: (topic, payload, { retain = false } = {}) => { if (retain) retained.set(topic, payload); deliver(topic, payload, retain); },
    raw: (buf) => { for (const c of clients) c.socket.write(buf); },
    drop: () => { for (const c of clients) c.socket.destroy(); },
    close: () => { for (const c of clients) c.socket.destroy(); return new Promise((r) => server.close(r)); },
  };
}
