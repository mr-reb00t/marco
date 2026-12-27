// Outbound requests that another server, or a header Node refuses, can break (lib/http.js): each one ends in a
// rejected promise, never in an error nobody catches (that ends the process), and leaves no timer behind.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import express from 'express';
import { request, requestBuffer } from '../lib/http.js';
import { proxyVideo } from '../lib/videoProxy.js';
import { digestAuth, parseChallenge } from '../cameras.js';

const TIMEOUT = 400;
const wait = (ms) => new Promise((r) => { setTimeout(r, ms); });
const timers = () => process.getActiveResourcesInfo().filter((x) => x === 'Timeout').length;

const listen = async (server) => {
  await new Promise((r) => { server.listen(0, '127.0.0.1', r); });
  return server.address().port;
};
const close = (server) => new Promise((r) => { server.closeAllConnections(); server.close(r); });

let tls = null;
before(() => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-out-'));
  try {
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', path.join(dir, 'k.pem'), '-out', path.join(dir, 'c.pem'),
      '-days', '1', '-subj', '/CN=localhost'], { stdio: 'ignore' });
    tls = { key: fs.readFileSync(path.join(dir, 'k.pem')), cert: fs.readFileSync(path.join(dir, 'c.pem')) };
  } catch { /* no openssl: those tests are skipped */ }
  fs.rmSync(dir, { recursive: true, force: true });
});

/** `run` rejects with `message`, and after the request's timeout nothing else happened. */
async function rejectsQuietly(run, message) {
  const loose = [];
  const onLoose = (err) => loose.push(err);
  process.on('uncaughtException', onLoose);
  try {
    const t = timers();
    await assert.rejects(run(), message);
    assert.ok(timers() <= t, 'no timer left behind');
    await wait(TIMEOUT + 100);
    assert.deepEqual(loose, [], 'nothing thrown outside the promise');
  } finally {
    process.off('uncaughtException', onLoose);
  }
}

test('a redirect to a broken address or another scheme rejects (certificate not checked)', async (t) => {
  if (!tls) return t.skip('no openssl');
  let location = '';
  const server = https.createServer(tls, (req, res) => {
    if (req.url === '/ok.ics') return res.end('fine');
    res.writeHead(302, { location, connection: 'close' });
    res.end();
  });
  const port = await listen(server);
  after(() => close(server));
  const url = `https://127.0.0.1:${port}/cal.ics`;
  for (location of ['http://[', 'https://a b/', 'ftp://127.0.0.1/x', 'javascript:0', 'data:,x']) {
    await rejectsQuietly(() => request(url, { insecureTls: true, timeout: TIMEOUT }), /Invalid redirect/);
  }
  location = '/ok.ics';
  assert.equal((await request(url, { insecureTls: true, timeout: TIMEOUT })).text, 'fine', 'a good one is followed');
});

test('a header Node refuses rejects, on every path', async () => {
  const server = http.createServer((req, res) => res.end('fine'));
  const port = await listen(server);
  after(() => close(server));
  const url = `http://127.0.0.1:${port}/`;
  for (const bad of ['"a\nb"', '"ł"']) {
    const headers = { 'if-match': bad };
    await rejectsQuietly(() => requestBuffer(url, { headers, timeout: TIMEOUT }), /Invalid character/);
    await rejectsQuietly(() => request(`https://127.0.0.1:${port}/`, { headers, insecureTls: true, timeout: TIMEOUT }), /Invalid character/);
    await rejectsQuietly(() => request(url, { headers, timeout: TIMEOUT }), /./);
  }
});

test('a video whose sign-in Node refuses, at first or after the 401: 502 for the display', async () => {
  const upstream = http.createServer((req, res) => { res.writeHead(401, { 'www-authenticate': 'Digest nonce="n"' }).end(); });
  const url = new URL(`http://127.0.0.1:${await listen(upstream)}/v.mp4`);
  after(() => close(upstream));
  for (const headers of [() => ({ authorization: 'a\nb' }), (challenge) => (challenge ? { authorization: 'Digest ł' } : {})]) {
    const app = express();
    app.get('/', (req, res) => proxyVideo(req, res, { url, headers, label: 'test', type: () => 'video/mp4', fail: (status, text) => res.status(status).send(text) }));
    const server = http.createServer(app);
    const port = await listen(server);
    const r = await fetch(`http://127.0.0.1:${port}/`, { signal: AbortSignal.timeout(3000) });
    assert.deepEqual([r.status, await r.text()], [502, 'test unavailable']);
    await close(server);
  }
});

test('Digest with a user name outside ASCII: its UTF-8 bytes, and the server lets it in', async () => {
  const md5 = (s) => createHash('md5').update(s).digest('hex');
  const user = 'łukasz "ñ" 家';
  const server = http.createServer((req, res) => {
    // Node reads a header one character a byte
    const raw = Buffer.from(String(req.headers.authorization || ''), 'latin1').toString('utf8');
    const p = parseChallenge(raw);
    const want = md5(`${md5(`${user}:cam:pass`)}:n1:${p?.nc}:${p?.cnonce}:auth:${md5('GET:/a.jpg')}`);
    res.statusCode = p?.username === user && p.response === want ? 200 : 401;
    res.end();
  });
  const port = await listen(server);
  after(() => close(server));
  const url = `http://127.0.0.1:${port}/a.jpg`;
  const auth = (nc) => ({ authorization: digestAuth({ username: user, password: 'pass' }, { realm: 'cam', nonce: 'n1', qop: 'auth' }, 'GET', '/a.jpg', nc) });
  assert.equal((await requestBuffer(url, { headers: auth(1), timeout: TIMEOUT })).status, 200, 'photo folders');
  assert.equal((await fetch(url, { headers: auth(2) })).status, 200, 'cameras');
  assert.equal((await requestBuffer(url, { headers: auth(3), body: '<ñ/>', timeout: TIMEOUT })).status, 200, 'with a body in the same request');
});
