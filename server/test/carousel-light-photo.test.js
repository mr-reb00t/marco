// The light carousel switch (a Mali GPU such as a Samsung TV's, ?lowpower=1, lite) between two screens with other
// photos: nothing of the leaving screen's photo shows on the new screen. A home carousel switched from a calendar with
// the photo in its side panel to a Personalizado screen with the photo behind the whole page: the old photo stayed,
// now full screen, for the photo crossfade (the light fade only faded #app; the GL canvas with the photo stayed and
// the photo changed with the slideshow's own two-second crossfade, or after the next photo loaded). Both ways, with
// the next photo ready or slow to load, and a switch to the same photos keeps the photo still. The real app
// behind the Vite dev server in headless Chrome with WebGL in software; the screen is sampled every frame it can
// through the switch (skipped without a browser).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { defaultCanvas } from '../core/canvasCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { resetPhotoHistory } from '../photos.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const STEP_SEC = 10;

/** A solid-colour PNG (w x h). */
function solidPng(w, h, [r, g, b]) {
  const crcT = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (buf) => {
    let c = 0xffffffff;
    for (const x of buf) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// the two screens' photos: Entrada green, Salón 2 magenta (far from anything else on the page)
const GREEN = [20, 220, 40];
const MAGENTA = [230, 20, 210];

// a Mali GPU by its name, as a Samsung Smart Monitor reports it (the light switch, main.ts maliGPU)
const MALI = `(() => {
  for (const C of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!C) continue;
    const get = C.prototype.getParameter;
    C.prototype.getParameter = function (p) { return p === 0x9246 || p === 0x1F01 ? 'Mali-G52 MC1' : get.call(this, p); };
  }
})()`;

// a slow TV at the worst moment: a frame every 120 ms, the switch right after one, and the frame after the switch's late
const SLOW_FRAMES = `(() => {
  const raf = window.requestAnimationFrame.bind(window);
  let queue = [], armed = false, last = -1e9, given = 0, until = 0, was = null, id = 0;
  const frame = (ts) => {
    armed = false;
    const app = document.getElementById('app');
    const is = !!app && app.classList.contains('preset-canvas');
    const switched = was !== null && is !== was;
    was = is;
    if (switched || (ts >= until && ts - last >= 120)) {
      given = switched ? given + 16 : ts;
      last = ts;
      if (switched) until = ts + 600;
      const run = queue;
      queue = [];
      for (const [, cb] of run) cb(given);
    }
    if (queue.length) arm();
  };
  const arm = () => { if (!armed) { armed = true; raf(frame); } };
  window.requestAnimationFrame = (cb) => { queue.push([++id, cb]); arm(); return id; };
  window.cancelAnimationFrame = (n) => { queue = queue.filter(([i]) => i !== n); };
})()`;

const chrome = findChrome();
describe('light carousel switch: the leaving photo never shows on the new screen', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, proxy, web, browser;
  /** photos answered 9.5 s late (a TV that loads and decodes slowly; the carousel asks for them 8 s ahead) */
  let slow = null;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-light-photo-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'open';
    // Entrada Agenda: the big calendar, the photo in the side panel (blurred fill for portrait photos)
    const entrada = c.screens[0];
    entrada.name = 'Entrada Agenda';
    entrada.layout = { ...entrada.layout, preset: 'bigCalendar' };
    Object.assign(entrada.background, { source: 'gallery', files: ['entrada1.png', 'entrada2.png', 'entrada3.png'], order: 'name', scope: 'side', transition: 'webgl', portraitFit: 'blur', weatherFx: 'rich', ambient: 'none', intervalSec: 3600 });
    // Salón 2: Personalizado, the photo behind the whole page, no sidebar
    const salon = defaultScreenProfile({ id: 's_salon2', slug: 'salon-2', name: 'Salón 2' });
    salon.layout = { ...salon.layout, preset: 'canvas' };
    Object.assign(salon.background, { source: 'gallery', files: ['salon1.png', 'salon2.png', 'salon3.png'], order: 'name', scope: 'side', transition: 'webgl', portraitFit: 'auto', weatherFx: 'simple', ambient: 'aurora', intervalSec: 3600 });
    salon.canvas = { ...defaultCanvas(), background: 'photo', sidebar: { side: 'none', size: 'normal', fill: 'glass' }, items: [] };
    c.screens.push(salon);
    c.carousels = { items: [{ id: 'v_casa', name: 'Cocina casa', slug: 'cocina-casa', transition: 'fade', transitionSpeed: 'normal', steps: [{ screenId: entrada.id, seconds: STEP_SEC }, { screenId: 's_salon2', seconds: STEP_SEC }] }] };
    const v = validateConfig(c);
    assert.deepEqual(v.errors, []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    fs.mkdirSync(path.join(dir, 'photos'), { recursive: true });
    for (let i = 1; i <= 3; i++) {
      fs.writeFileSync(path.join(dir, 'photos', `entrada${i}.png`), solidPng(64, 36, GREEN));
      fs.writeFileSync(path.join(dir, 'photos', `salon${i}.png`), solidPng(64, 36, MAGENTA));
    }
    store.initStore(dir);
    resetPhotoHistory();
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    setServerVersion('test');
    await ensurePassword();
    syncDisplayKeys();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const sv = app.listen(0, '127.0.0.1', () => resolve(sv)); });
    // in front of the app: the `slow` photos answered late
    const target = server.address().port;
    proxy = http.createServer((req, res) => {
      const go = () => {
        const up = http.request({ host: '127.0.0.1', port: target, path: req.url, method: req.method, headers: req.headers }, (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        });
        up.on('error', () => res.destroy());
        req.pipe(up);
      };
      if (slow?.test(req.url)) setTimeout(go, 9500);
      else go();
    });
    await new Promise((r) => proxy.listen(0, '127.0.0.1', r));
    web = await startWeb({ api: `http://127.0.0.1:${proxy.address().port}` });
    browser = await launchChrome(chrome, { gl: true });
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    proxy?.closeAllConnections?.();
    if (proxy) await new Promise((r) => proxy.close(r));
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    globalThis.fetch = realFetch;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  /**
   * Open the carousel and sample the screen through a switch to `to` ('salon': Entrada Agenda to Salón 2, 'entrada':
   * back), the first one after both screens were on once (both photos shown, as on a TV that has run a while).
   * Returns the frames: { t (ms from the switch), to (the new screen is on), green, magenta (share of the screen) }.
   */
  async function run(query, { mali = false, slowFrames = false, to = 'salon', slowFiles = null, throttle = 0 } = {}) {
    slow = null;
    const p = await browser.page('about:blank', { width: 960, height: 540 });
    try {
      // every photo from the network (a photo another test loaded is not in the cache)
      await p.send('Network.enable');
      await p.send('Network.setCacheDisabled', { cacheDisabled: true });
      if (mali) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: MALI });
      if (slowFrames) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: SLOW_FRAMES });
      await p.send('Page.navigate', { url: `${web.url}/?screen=cocina-casa&${query}` });
      const STATE = `(() => ({ salon: document.getElementById('app').classList.contains('preset-canvas'), gl: document.documentElement.classList.contains('gl') }))()`;
      const isTo = (st) => !!st && st.salon === (to === 'salon');
      let s = null;
      const end = Date.now() + 60_000;
      let seenTo = false;
      while (Date.now() < end) {
        s = await p.eval(STATE).catch(() => null);
        if (isTo(s)) seenTo = true;
        if (seenTo && s && !isTo(s) && s.gl) break;
        await wait(100);
      }
      assert.ok(seenTo && s && !isTo(s), `the screen before the switch: ${JSON.stringify(s)}`);
      assert.ok(s.gl, 'the GL engine draws the photo');
      // from now on (the next screen's photo is asked for some seconds ahead of the switch)
      slow = slowFiles;
      // a slow board: the new screen takes a while to be drawn the first time
      if (throttle) await p.send('Emulation.setCPUThrottlingRate', { rate: throttle });
      // sample until the new screen has been on for 5 s
      const frames = [];
      let switchedAt = 0;
      const stop = Date.now() + STEP_SEC * 1000 + 6000;
      while (Date.now() < stop) {
        // the state first: a switch between the two would count a frame of the old screen as the new one's
        const st = await p.eval(STATE).catch(() => null);
        const shot = await p.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 960, height: 540, scale: 0.1 } });
        const at = Date.now();
        if (isTo(st) && !switchedAt) switchedAt = at;
        frames.push({ at, to: isTo(st), png: shot.data });
        if (switchedAt && at - switchedAt > 5000) break;
      }
      assert.ok(switchedAt, 'the carousel switched');
      // read the colours back in the page
      const counts = await p.eval(`Promise.all(${JSON.stringify(frames.map((f) => f.png))}.map(async (b64) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + b64;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.naturalWidth; c.height = img.naturalHeight;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        const px = g.getImageData(0, 0, c.width, c.height).data;
        let green = 0, magenta = 0, n = 0;
        for (let i = 0; i < px.length; i += 4, n++) {
          const r = px[i], gg = px[i + 1], b = px[i + 2];
          if (gg > 60 && gg > r * 1.6 && gg > b * 1.6) green++;
          if (r > 60 && b > 60 && r > gg * 1.8 && b > gg * 1.8) magenta++;
        }
        return [green / n, magenta / n];
      }))`);
      return frames.map((f, i) => ({ t: f.at - switchedAt, to: f.to, green: +counts[i][0].toFixed(3), magenta: +counts[i][1].toFixed(3) }));
    } finally {
      await p.close();
    }
  }

  /** On the new screen the old screen's photo never shows (a sliver at most), and its own photo comes. */
  function check(frames, label, to = 'salon') {
    const [oldC, newC] = to === 'salon' ? ['green', 'magenta'] : ['magenta', 'green'];
    const log = frames.filter((f) => f.t > -400).map((f) => `${f.t}:${f.to ? 'new' : 'old'}:g${f.green}:m${f.magenta}`).join(' ');
    if (process.env.MARCO_FRAMES) console.log(label, log);
    assert.ok(frames.some((f) => !f.to && f[oldC] > 0.05), `${label}: the screen before showed its photo (${log})`);
    const after = frames.filter((f) => f.to);
    assert.deepEqual(after.filter((f) => f[oldC] > 0.02).map((f) => f.t), [], `${label}: the old photo on the new screen (${log})`);
    assert.ok(after.some((f) => f[newC] > 0.05), `${label}: the new screen shows its own photo (${log})`);
  }

  for (const [label, query, opts] of [
    ['?lowpower=1', 'lowpower=1&lang=en', {}],
    ['a Mali GPU', 'lang=en', { mali: true }],
  ]) {
    test(`${label}: Entrada Agenda to Salón 2, the photo ready in time`, { timeout: 120_000 }, async () => {
      check(await run(query, opts), label);
    });
    test(`${label}: Entrada Agenda to Salón 2, the next photo slow to load`, { timeout: 120_000 }, async () => {
      check(await run(query, { ...opts, slowFiles: /salon\d\.png/ }), `${label} slow`);
    });
  }
  test('?lowpower=1: Salón 2 back to Entrada Agenda, the next photo slow to load', { timeout: 120_000 }, async () => {
    check(await run('lowpower=1&lang=en', { to: 'entrada', slowFiles: /entrada\d\.png/ }), 'back slow', 'entrada');
  });

  test('a slow board with the carousel\'s own animation: the screen that leaves stays until the new one is drawn, never black', { timeout: 120_000 }, async () => {
    const frames = await run('tr=zoom&lang=en', { throttle: 10 });
    const log = frames.map((f) => `${f.t}:${f.to ? 'new' : 'old'}:g${f.green}:m${f.magenta}`).join(' ');
    assert.deepEqual(frames.filter((f) => f.green + f.magenta < 0.05).map((f) => f.t), [], `a frame with neither photo (${log})`);
    assert.ok(frames.at(-1).magenta > 0.05 && frames.at(-1).green < 0.02, `the new screen at the end (${log})`);
  });

  test('a slow TV, the switch right after a drawn frame: the new photo is on the first frame of the new screen', { timeout: 120_000 }, async () => {
    check(await run('lowpower=1&lang=en', { slowFrames: true }), 'slow frames');
  });

  test('a switch to a screen with the same photos keeps the photo still: the GL canvas does not fade', { timeout: 120_000 }, async () => {
    // the demo carousel: every screen with the same photos
    const p = await browser.page(`${web.url}/?demo=1&carousel=1&stepSec=3&tr=fade&lowpower=1&lang=en`, { width: 960, height: 540 });
    try {
      const seen = await p.eval(`new Promise((done) => {
        const gl = document.getElementById('gl'), app = document.getElementById('app');
        let appFades = 0, glFades = 0;
        const tick = () => {
          if (app.getAnimations().some((a) => a.effect && a.effect.target === app)) appFades++;
          if (gl.getAnimations().length) glFades++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        setTimeout(() => done({ appFades, glFades, gl: document.documentElement.classList.contains('gl') }), 8000);
      })`);
      assert.ok(seen.gl, 'WebGL on');
      assert.ok(seen.appFades > 0, `the page faded at a switch: ${JSON.stringify(seen)}`);
      assert.equal(seen.glFades, 0, `the GL canvas stayed: ${JSON.stringify(seen)}`);
    } finally {
      await p.close();
    }
  });
});
