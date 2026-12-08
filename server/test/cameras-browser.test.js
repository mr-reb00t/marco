// Marco's own cameras (#57) in headless Chrome: a Cámara card on a private link shows the camera's picture with no
// Home Assistant, through /api/display/camera/<card> (the display never learns the camera's address), with the
// camera's name; and the admin's Cámaras page lists the cameras with their type and address and the go2rtc help.
// A fake camera on 127.0.0.1 serves the picture. Skipped without a browser (set CHROME_PATH).
// MARCO_SHOT_DIR=<folder> keeps screenshots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { canvasDefaults, defaultCanvas, defaultItemStyle } from '../core/canvasCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess, listDisplayLinks, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetCameras } from '../cameras.js';
import { _resetCameraRoutes } from '../routes/cameras.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(p, expr, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await p.eval(expr).catch((e) => {
      if (/navigated|closed|context|destroyed/i.test(String(e?.message))) return null;
      throw e;
    });
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${expr}`);
    await wait(150);
  }
}

const shot = async (p, name) => {
  if (!process.env.MARCO_SHOT_DIR) return;
  fs.mkdirSync(process.env.MARCO_SHOT_DIR, { recursive: true });
  fs.writeFileSync(path.join(process.env.MARCO_SHOT_DIR, `${name}.png`), await p.screenshot());
};

/** A real 640 × 360 PNG with a soft gradient and a darker "door", so a screenshot shows something. */
function picture(w = 640, h = 360) {
  const crcT = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = crcT[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) {
      const o = y * (w * 3 + 1) + 1 + x * 3;
      const door = x > w * 0.4 && x < w * 0.6 && y > h * 0.25;
      raw[o] = door ? 90 : 60 + Math.round((x / w) * 120);
      raw[o + 1] = door ? 60 : 90 + Math.round((y / h) * 80);
      raw[o + 2] = door ? 40 : 140;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const chrome = findChrome();
describe('Marco cameras in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser, cam, camHits = 0;
  const PIC = picture();
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-cams-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    cam = http.createServer((req, res) => {
      camHits++;
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': PIC.length });
      res.end(PIC);
    });
    await new Promise((r) => cam.listen(0, '127.0.0.1', r));
    const camUrl = `http://127.0.0.1:${cam.address().port}/snap.png`;
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'private';
    // the browser reaches the server through Vite's proxy, which looks like a relayed request
    c.homeassistant.cameraLanOnly = false;
    c.cameras = [
      { id: 'cam_front', name: 'Puerta', type: 'snapshot', url: camUrl, refreshSec: 5 },
      { id: 'cam_garden', name: 'Jardín', type: 'go2rtc', url: 'http://127.0.0.1:1984', stream: 'garden', refreshSec: 10 },
    ];
    const s = c.screens[0];
    s.layout.preset = 'canvas';
    s.canvas = {
      ...defaultCanvas(),
      background: 'ambient',
      items: [{ id: 'cv_cam00001', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), camera: 'cam_front', label: true } }],
    };
    // a second screen with a go2rtc card set to live: nothing listens on that go2rtc, so it stays on stills
    const g = structuredClone(s);
    Object.assign(g, { id: 's_live', slug: 'live', name: 'Live' });
    g.canvas = {
      ...defaultCanvas(),
      items: [{ id: 'cv_cam00002', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), camera: 'cam_garden', mode: 'live' } }],
    };
    c.screens.push(g);
    const v = validateConfig(c);
    assert.deepEqual(v.errors ?? [], []);
    assert.equal(v.value.screens[0].canvas.items[0].props.camera, 'cam_front');
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    _resetCameras();
    _resetCameraRoutes();
    setServerVersion('test');
    await ensurePassword();
    syncDisplayKeys();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s2 = app.listen(0, '127.0.0.1', () => resolve(s2)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    _resetCameras();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    cam?.closeAllConnections?.();
    if (cam) await new Promise((r) => cam.close(r));
    globalThis.fetch = realFetch;
    _resetPrivacy();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('a Cámara card with a Marco camera shows its picture and name, without Home Assistant', async () => {
    const key = listDisplayLinks()[0].key;
    const p = await browser.page(`${web.url}/d/${key}?lang=es`, { width: 1280, height: 720 });
    try {
      await until(p, `(() => { const i = document.querySelector('.cv-item[data-kind="ha.camera"] .cv-cam-img.on'); return i && i.naturalWidth === 640; })()`);
      const st = await p.eval(`(() => {
        const root = document.querySelector('.cv-item[data-kind="ha.camera"]');
        const label = root.querySelector('.cv-cam-label');
        return { label: label && !label.hidden ? label.textContent : '', haOff: !!root.querySelector('.is-ha-off'),
          html: document.documentElement.outerHTML,
          asked: performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /camera/.test(n)) };
      })()`);
      assert.equal(st.label, 'Puerta');
      assert.equal(st.haOff, false, 'no "Home Assistant is off" note');
      assert.ok(st.asked.some((n) => /\/api\/display\/camera\/cv_cam00001\?/.test(n)), 'pictures come from the card route');
      assert.ok(!st.asked.some((n) => /snap\.png/.test(n)), 'never from the camera itself');
      // the display config names the camera, never its address
      const cfgText = await p.eval(`fetch('/api/display/config', { headers: { 'x-display-key': ${JSON.stringify(key)} } }).then((r) => r.text()).catch(() => '')`);
      assert.ok(!/snap\.png/.test(cfgText), 'no camera address in the display config');
      assert.ok(camHits >= 1);
      await wait(2500);
      await shot(p, 'display-camera-card');
      const errs = p.errors().map((e) => JSON.stringify(e.params).slice(0, 300)).filter((e) => !/\[vite\]|Vite server/.test(e));
      assert.deepEqual(errs, []);
    } finally {
      await p.close();
    }
  });

  test('a live go2rtc card asks the server where go2rtc is right before playing; the config never says', async () => {
    const key = listDisplayLinks().find((l) => l.slug === 'live').key;
    const p = await browser.page(`${web.url}/d/${key}?lang=es`, { width: 1280, height: 720 });
    try {
      await until(p, `performance.getEntriesByType('resource').some((e) => /\\/api\\/display\\/camera\\/cv_cam00002\\/go2rtc/.test(e.name))`);
      const cfgText = await p.eval(`fetch('/api/display/config', { headers: { 'x-marco-key': ${JSON.stringify(key)} } }).then((r) => r.text()).catch(() => '')`);
      assert.ok(cfgText.includes('cv_cam00002'), 'the config of that screen');
      assert.ok(!cfgText.includes(':1984'), 'no go2rtc address in the display config');
      const where = await p.eval(`fetch('/api/display/camera/cv_cam00002/go2rtc', { headers: { 'x-marco-key': ${JSON.stringify(key)} } }).then((r) => r.json())`);
      assert.deepEqual(where, { url: 'http://127.0.0.1:1984', src: 'garden' });
      // go2rtc cannot be reached: the card is not left on a live badge
      await wait(1500);
      assert.equal(await p.eval(`!!document.querySelector('.cv-item[data-kind="ha.camera"].is-live, .cv-item[data-kind="ha.camera"] .is-live')`), false);
      await shot(p, 'display-camera-go2rtc-fallback');
    } finally {
      await p.close();
    }
  });

  test('the admin Cámaras page: a new camera without its address is marked before saving', async () => {
    const p = await browser.page(`${web.url}/admin/`, { width: 1280, height: 1000 });
    try {
      await p.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'es');
        await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        location.hash = '#/cameras';
        location.reload();
      })()`).catch(() => {});
      await until(p, `document.querySelectorAll('.cam-row').length === 2`);
      await p.eval(`[...document.querySelectorAll('button')].find((b) => /Añadir cámara/.test(b.textContent)).click()`);
      await until(p, `document.querySelectorAll('.cam-row').length === 3 && !!document.querySelector('.cam-row.is-invalid')`);
      const st = await p.eval(`(() => {
        const row = document.querySelector('.cam-row.is-invalid');
        return { open: row.classList.contains('is-open'), errors: [...row.querySelectorAll('.field__error')].map((e) => e.textContent.trim()), text: document.body.innerText };
      })()`);
      assert.equal(st.open, true, 'the row with the error is open');
      assert.ok(st.errors.some((e) => /Obligatorio/.test(e)), JSON.stringify(st.errors));
      assert.ok(st.errors.some((e) => /stream de go2rtc/.test(e)), JSON.stringify(st.errors));
      // the go2rtc example says how to let screens play it
      assert.match(st.text, /origin: "\*"/);
      await p.eval(`document.querySelector('.cam-row.is-invalid').scrollIntoView()`);
      await shot(p, 'admin-camera-new-invalid');
    } finally {
      await p.close();
    }
  });

  test('the admin Cámaras page: the cameras, their type and the RTSP and UniFi Protect help', async () => {
    const p = await browser.page(`${web.url}/admin/`, { width: 1280, height: 1000 });
    try {
      await p.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'es');
        await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        location.hash = '#/cameras';
        location.reload();
      })()`).catch(() => {});
      await until(p, `document.querySelectorAll('.cam-row').length === 2`);
      const text = await p.eval(`document.querySelector('main')?.innerText || document.body.innerText`);
      assert.match(text, /Puerta/);
      assert.match(text, /Jardín/);
      assert.match(text, /RTSP y UniFi Protect/);
      assert.ok(!/secret-pass-123/.test(text));
      await shot(p, 'admin-cameras');
      // in English
      await p.eval(`(() => { localStorage.setItem('calendar-admin.lang', 'en'); location.reload(); })()`).catch(() => {});
      await until(p, `document.querySelectorAll('.cam-row').length === 2 && /RTSP and UniFi Protect/.test(document.body.innerText)`);
      await shot(p, 'admin-cameras-en');
      // open the go2rtc one: its address, stream and refresh, and no password ever filled in
      await p.eval(`[...document.querySelectorAll('.cam-row')][1].querySelector('.cam-row__head button').click()`);
      await until(p, `!!document.querySelector('.cam-row input[type="password"]')`);
      assert.equal(await p.eval(`document.querySelector('.cam-row input[type="password"]').value`), '');
      await p.eval(`document.querySelectorAll('.cam-row')[1].scrollIntoView()`);
      await shot(p, 'admin-camera-edit-en');
    } finally {
      await p.close();
    }
  });
});
