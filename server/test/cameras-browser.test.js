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
import { _resetDisplays, ringOn, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess, listDisplayLinks, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetCameras, cameraLiveStats } from '../cameras.js';
import { _resetDoorbell, runDoorbell } from '../doorbell.js';
import { _resetCameraRoutes } from '../routes/cameras.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(p, expr, ms = 20000) {
  const end = Date.now() + ms * PATIENCE;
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
  const TALL = picture(360, 640);
  /** the MJPEG cameras send nothing more for now */
  let silent = false;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-cams-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    cam = http.createServer((req, res) => {
      camHits++;
      if (req.url.startsWith('/mjpeg')) {
        // an MJPEG camera (the doorbell's live picture): a PNG part every 200 ms
        res.writeHead(200, { 'content-type': 'multipart/x-mixed-replace; boundary=camframe' });
        const pic = req.url === '/mjpeg-tall' ? TALL : PIC;
        const part = () => silent || res.write(Buffer.concat([Buffer.from(`--camframe\r\nContent-Type: image/png\r\nContent-Length: ${pic.length}\r\n\r\n`), pic, Buffer.from('\r\n')]));
        part();
        const timer = setInterval(part, 200);
        res.on('close', () => clearInterval(timer));
        return;
      }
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
    // the doorbell rings with the MJPEG camera (the admin's Test button, Cámaras page without Home Assistant)
    c.homeassistant.doorbell = { camera: 'cam_mjpeg', seconds: 60, screenIds: [], sound: false };
    c.cameras = [
      { id: 'cam_front', name: 'Puerta', type: 'snapshot', url: camUrl, refreshSec: 5 },
      { id: 'cam_garden', name: 'Jardín', type: 'go2rtc', url: 'http://127.0.0.1:1984', stream: 'garden', refreshSec: 10 },
      { id: 'cam_mjpeg', name: 'Entrada', type: 'mjpeg', url: camUrl.replace('/snap.png', '/mjpeg'), refreshSec: 5 },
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
    // the builder (#57): a Cámara card with no camera yet, and one inside a Rotativa
    const b = structuredClone(s);
    Object.assign(b, { id: 's_bld', slug: 'bld', name: 'Builder' });
    b.canvas = {
      ...defaultCanvas(),
      items: [
        { id: 'cv_cam00003', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera') } },
        {
          id: 'cv_rot00001', kind: 'rotator', pos: { zone: 'main', x: 12, y: 0, size: 'l' }, style: defaultItemStyle(),
          props: { ...canvasDefaults('rotator'), cards: [{ id: 'cv_rotcam01', kind: 'ha.camera', props: { ...canvasDefaults('ha.camera') } }, { id: 'cv_rotclk01', kind: 'clock', props: canvasDefaults('clock') }] },
        },
      ],
    };
    c.screens.push(b);
    // (#85) a live camera on its own, and another one inside a Rotativa
    const l = structuredClone(s);
    Object.assign(l, { id: 's_two', slug: 'two', name: 'Two' });
    l.canvas = {
      ...defaultCanvas(),
      items: [
        { id: 'cv_cam00004', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), camera: 'cam_mjpeg', mode: 'live' } },
        {
          id: 'cv_rot00002', kind: 'rotator', pos: { zone: 'main', x: 12, y: 0, size: 'l' }, style: defaultItemStyle(),
          props: { ...canvasDefaults('rotator'), cards: [{ id: 'cv_rotcam02', kind: 'ha.camera', props: { ...canvasDefaults('ha.camera'), camera: 'cam_garden' } }, { id: 'cv_rotclk02', kind: 'clock', props: canvasDefaults('clock') }] },
        },
      ],
    };
    c.screens.push(l);
    // a carousel of the first screen and the builder one: one doorbell overlay for both (#62)
    c.carousels = { items: [{ id: 'v_loop', name: 'Loop', slug: 'loop', steps: [{ screenId: s.id, seconds: 300 }, { screenId: 's_bld', seconds: 300 }] }] };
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
        // (only when signed out: a new session ends the one the page's own requests still use, and their 401 clears the cookie)
        if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        location.hash = '#/cameras';
        location.reload();
      })()`).catch(() => {});
      await until(p, `document.querySelectorAll('.cam-row').length === 3`);
      await p.eval(`[...document.querySelectorAll('button')].find((b) => /Añadir cámara/.test(b.textContent)).click()`);
      await until(p, `document.querySelectorAll('.cam-row').length === 4 && !!document.querySelector('.cam-row.is-invalid')`);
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
        // (only when signed out: a new session ends the one the page's own requests still use, and their 401 clears the cookie)
        if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        location.hash = '#/cameras';
        location.reload();
      })()`).catch(() => {});
      await until(p, `document.querySelectorAll('.cam-row').length === 3`);
      const text = await p.eval(`document.querySelector('main')?.innerText || document.body.innerText`);
      assert.match(text, /Puerta/);
      assert.match(text, /Jardín/);
      // each camera's id, for the doorbell webhook (#57)
      assert.match(text, /cam_front/);
      assert.match(text, /cam_mjpeg/);
      assert.match(text, /RTSP y UniFi Protect/);
      assert.ok(!/secret-pass-123/.test(text));
      await shot(p, 'admin-cameras');
      // in English
      await p.eval(`(() => { localStorage.setItem('calendar-admin.lang', 'en'); location.reload(); })()`).catch(() => {});
      await until(p, `document.querySelectorAll('.cam-row').length === 3 && /RTSP and UniFi Protect/.test(document.body.innerText)`);
      await shot(p, 'admin-cameras-en');
      // open the go2rtc one: its address, stream and refresh, and no password ever filled in
      await p.eval(`[...document.querySelectorAll('.cam-row')][1].querySelector('.cam-row__head .row-actions button').click()`);
      await until(p, `!!document.querySelector('.cam-row input[type="password"]')`);
      assert.equal(await p.eval(`document.querySelector('.cam-row input[type="password"]').value`), '');
      await p.eval(`document.querySelectorAll('.cam-row')[1].scrollIntoView()`);
      await shot(p, 'admin-camera-edit-en');
    } finally {
      await p.close();
    }
  });

  /** A real mouse click in the middle of `sel` (the builder picks a card on pointer down and up). */
  // (the stage still grows for a moment after the editor opens: the click waits until the card is still and on top)
  const click = async (p, sel) => {
    const at = () => p.eval(`(() => {
      const el = document.querySelector(${JSON.stringify(sel)});
      if (!el) return { gone: true };
      const b = el.getBoundingClientRect();
      const x = b.x + b.width / 2, y = b.y + b.height / 2;
      const hit = document.elementFromPoint(x, y);
      return { x, y, w: b.width, on: el.contains(hit), hit: String(hit?.className) };
    })()`);
    const end = Date.now() + 20000 * PATIENCE;
    let last = await at();
    for (let still = 0; still < 3; ) {
      if (Date.now() > end) throw new Error(`${sel} never stayed still and on top: ${JSON.stringify(last)}`);
      await wait(100);
      const now = await at();
      still = now.on && now.x === last.x && now.y === last.y && now.w === last.w ? still + 1 : 0;
      last = now;
    }
    for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: last.x, y: last.y, button: 'left', clickCount: 1 });
  };
  /** The camera <select> of the inspector (the one that offers "Elige una cámara"), chosen as a person would. */
  const pickCamera = (p, value) => p.eval(`(() => {
    const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.textContent === 'Elige una cámara') && x.offsetParent);
    s.value = ${JSON.stringify(value)};
    s.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  const cameraSelect = `[...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.textContent === 'Elige una cámara') && x.offsetParent)`;

  const openBuilder = async (screen, card) => {
    const p = await browser.page(`${web.url}/admin/`, { width: 1440, height: 1000 });
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'es');
      localStorage.setItem('calendar-admin.screen', ${JSON.stringify(screen)});
      // (only when signed out: a new session ends the one the page's own requests still use, and their 401 clears the cookie)
      if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
      location.hash = '#/layout';
      location.reload();
    })()`).catch(() => {});
    await until(p, `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Abrir editor')`);
    await p.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Abrir editor').click()`);
    await until(p, `!!document.querySelector('.bld-it[data-id="${card}"]')`);
    return p;
  };

  test('the builder: a Marco camera picked in a Cámara card stays picked and is saved (on its own and inside a Rotativa)', async () => {
    const p = await openBuilder('s_bld', 'cv_cam00003');
    try {
      // the card on its own
      await click(p, '.bld-it[data-id="cv_cam00003"]');
      await until(p, `!!document.querySelector('.bld-it.is-sel[data-id="cv_cam00003"]')`);
      await until(p, `!!(${cameraSelect})`);
      await pickCamera(p, 'cam_front');
      await wait(300);
      assert.equal(await p.eval(`(${cameraSelect})?.value`), 'cam_front', 'the camera stays picked');

      // a card inside a Rotativa
      await click(p, '.bld-it[data-id="cv_rot00001"]');
      await until(p, `[...document.querySelectorAll('.bld-rot__name')].some((b) => /Cámara/.test(b.textContent))`);
      await p.eval(`[...document.querySelectorAll('.bld-rot__name')].find((b) => /Cámara/.test(b.textContent)).click()`);
      await until(p, `!!(${cameraSelect})`);
      await pickCamera(p, 'cam_mjpeg');
      await wait(300);
      assert.equal(await p.eval(`(${cameraSelect})?.value`), 'cam_mjpeg', 'the camera of the Rotativa card stays picked');
      await shot(p, 'admin-builder-camera-picked');

      // saved
      await p.eval(`[...document.querySelectorAll('.bld-bar__end button')].find((b) => b.textContent.trim() === 'Guardar').click()`);
      const saved = () => store.getConfig().screens.find((x) => x.id === 's_bld').canvas.items;
      const end = Date.now() + 15000;
      while (saved().find((x) => x.id === 'cv_cam00003').props.camera !== 'cam_front' && Date.now() < end) await wait(150);
      const items = saved();
      const own = items.find((x) => x.id === 'cv_cam00003').props;
      assert.equal(own.camera, 'cam_front');
      assert.equal(own.entity || '', '', 'no Home Assistant entity next to it');
      const inRot = items.find((x) => x.id === 'cv_rot00001').props.cards.find((x) => x.id === 'cv_rotcam01').props;
      assert.equal(inRot.camera, 'cam_mjpeg');
      assert.equal(inRot.entity || '', '');
      const errs = p.errors().map((e) => JSON.stringify(e.params).slice(0, 300)).filter((e) => !/\[vite\]|Vite server/.test(e));
      assert.deepEqual(errs, []);
    } finally {
      await p.close();
    }
  });

  test('the builder (#85): a second live camera says so before it is saved; "at once and keep" is offered only with a condition', async () => {
    const p = await openBuilder('s_two', 'cv_cam00004');
    const HOLD = 'Mostrar al momento y mantener mientras se cumpla';
    const note = () => p.eval(`[...document.querySelectorAll('.bld-inspector .callout--warn')].map((x) => x.textContent.trim()).find((x) => /en directo/.test(x)) ?? ''`);
    const hold = `[...document.querySelectorAll('.bld-inspector .toggle-row')].find((x) => x.textContent.includes(${JSON.stringify(HOLD)}))`;
    const condition = (v) => p.eval(`(() => {
      const s = [...document.querySelectorAll('.bld-rot__body select')].find((x) => [...x.options].some((o) => o.textContent === 'Según un valor'));
      s.value = ${JSON.stringify(v)};
      s.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
    try {
      await click(p, '.bld-it[data-id="cv_rot00002"]');
      await until(p, `[...document.querySelectorAll('.bld-rot__name')].some((b) => /Cámara/.test(b.textContent))`);
      await p.eval(`[...document.querySelectorAll('.bld-rot__name')].find((b) => /Cámara/.test(b.textContent)).click()`);
      await until(p, `!!document.querySelector('.bld-rot__body')`);
      assert.equal(await note(), '');
      await p.eval(`[...document.querySelectorAll('.bld-rot__body button')].find((b) => b.textContent.trim() === 'En directo').click()`);
      await wait(300);
      assert.match(await note(), /^Ya hay otra cámara en directo/);
      await shot(p, 'admin-second-live');
      // the option comes and goes with the condition
      assert.equal(await p.eval(`!!(${hold})`), false);
      await condition('value');
      await until(p, `!!(${hold})`);
      await p.eval(`(${hold}).querySelector('.toggle-row__text').click()`);
      await until(p, `(${hold})?.querySelector('[role=switch]').getAttribute('aria-checked') === 'true'`);
      await condition('always');
      await until(p, `!(${hold})`);
      await condition('value');
      await until(p, `!!(${hold})`);
      assert.equal(await p.eval(`(${hold}).querySelector('[role=switch]').getAttribute('aria-checked')`), 'false', 'off again, not remembered');
      await p.eval(`(${hold}).querySelector('.toggle-row__text').click()`);
      await until(p, `(${hold})?.querySelector('[role=switch]').getAttribute('aria-checked') === 'true'`);
      await p.eval(`(${hold}).scrollIntoView({ block: 'center' })`);
      await shot(p, 'admin-hold');
      // the camera that stays live says it too
      await click(p, '.bld-it[data-id="cv_cam00004"]');
      await until(p, `[...document.querySelectorAll('.bld-inspector .callout--warn')].some((x) => /^Solo una cámara por pantalla/.test(x.textContent.trim()))`);
      await shot(p, 'admin-first-live');
      await p.eval(`[...document.querySelectorAll('.bld-bar__end button')].find((b) => b.textContent.trim() === 'Guardar').click()`);
      const card = () => store.getConfig().screens.find((x) => x.id === 's_two').canvas.items[1].props.cards[0];
      for (const end = Date.now() + 15000; !card().hold && Date.now() < end;) await wait(150);
      assert.deepEqual([card().hold, card().props.mode, card().when.src], [true, 'snapshot', 'value']);
    } finally {
      await p.close();
    }
  });

  test('the doorbell plays an MJPEG camera live while it rings, and stops when the ring ends', async () => {
    const key = listDisplayLinks()[0].key;
    const sid = store.getConfig().screens[0].id;
    _resetDoorbell();
    const p = await browser.page(`${web.url}/d/${key}?lang=es`, { width: 1280, height: 720 });
    try {
      // the display is on and listening
      await until(p, `(() => { const i = document.querySelector('.cv-item[data-kind="ha.camera"] .cv-cam-img.on'); return i && i.naturalWidth === 640; })()`);
      await wait(800);
      assert.equal(cameraLiveStats().clients, 0);
      runDoorbell({ action: 'ring', screenIds: [sid], screensGiven: true, seconds: 60, camera: 'cam_mjpeg', sound: false });
      await until(p, `document.querySelector('#doorbell').classList.contains('show')`);
      await until(p, `(() => { const i = document.querySelector('#doorbell .db-frame.on'); return !!i && i.naturalWidth === 640 && !!document.querySelector('#doorbell .db-live.on'); })()`);
      const end = Date.now() + 10000;
      while (cameraLiveStats().clients < 1 && Date.now() < end) await wait(100);
      assert.equal(cameraLiveStats().clients, 1, 'the overlay reads the live picture');
      await shot(p, 'display-doorbell-live');
      // the ring ends: the overlay goes and so does the live picture
      runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
      await until(p, `!document.querySelector('#doorbell').classList.contains('show')`);
      const end2 = Date.now() + 4000;
      while (cameraLiveStats().clients > 0 && Date.now() < end2) await wait(100);
      assert.equal(cameraLiveStats().clients, 0, 'closed with the ring, not seconds later');

      // a go2rtc camera nobody answers on: it asks where go2rtc is, then stays on the still pictures
      runDoorbell({ action: 'ring', screenIds: [sid], screensGiven: true, seconds: 60, camera: 'cam_garden', sound: false });
      await until(p, `document.querySelector('#doorbell').classList.contains('show')`);
      await until(p, `performance.getEntriesByType('resource').some((e) => /\\/api\\/display\\/doorbell\\/go2rtc/.test(e.name))`);
      // (nothing plays: no video shown, the bell or the still pictures stay)
      await wait(1500);
      assert.equal(await p.eval(`!!document.querySelector('#doorbell .db-video:not([hidden])')`), false);
      runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
      await until(p, `!document.querySelector('#doorbell').classList.contains('show')`);
    } finally {
      await p.close();
      _resetDoorbell();
    }
  });

  test('in a window (#85): an MJPEG camera plays live in its own shape, keeps its last picture when it stops, and gives way to a live ring', async () => {
    const key = listDisplayLinks()[0].key;
    const sid = store.getConfig().screens[0].id;
    _resetDoorbell();
    const p = await browser.page(`${web.url}/d/${key}?lang=es`, { width: 1280, height: 720 });
    // a portrait camera, for this test only
    const before = store.getConfig().cameras;
    const wide = before.find((c) => c.id === 'cam_mjpeg');
    store.saveConfig({ ...store.getConfig(), cameras: [...before, { ...wide, id: 'cam_tall', name: 'Portal', url: `${wide.url}-tall` }] });
    const live = async (ids, what) => {
      const end = Date.now() + 25000 * PATIENCE;
      for (;;) {
        const now = cameraLiveStats().cameras.filter((c) => c.clients).map((c) => c.id);
        if (JSON.stringify(now) === JSON.stringify(ids)) return;
        if (Date.now() > end) throw new Error(`${what}: ${JSON.stringify(cameraLiveStats())}`);
        await wait(100);
      }
    };
    const box = () => p.eval(`(() => { const d = document.querySelector('#doorbell'); const r = d.getBoundingClientRect(); return { w: r.width, h: r.height, win: d.classList.contains('db-win'), frame: d.classList.contains('has-frame') }; })()`);
    const PLAYS = `document.querySelector('#doorbell.show.has-frame .db-live.on')`;
    const motion = { action: 'ring', screenIds: [sid], screensGiven: true, seconds: 120, camera: 'cam_tall', sound: false, kind: 'motion', kindGiven: true, priority: 5, label: '', view: 'window', corner: 'br' };
    try {
      await until(p, `!!document.querySelector('.cv-item[data-kind="ha.camera"]')`);
      await wait(800);
      runDoorbell(motion);
      await until(p, `!!${PLAYS}`);
      await live(['cam_tall'], 'the window plays it live');
      let b = await box();
      assert.equal(b.win, true);
      assert.ok(Math.abs(b.w / b.h - 9 / 16) < 0.02, `the camera's shape: ${b.w} × ${b.h}`);
      await shot(p, 'display-window-mjpeg');
      // the camera goes silent: the last picture stays in the window; it plays again when it is back
      silent = true;
      await live([], 'the stream let go');
      b = await box();
      assert.deepEqual([b.win, b.frame], [true, true]);
      assert.ok(Math.abs(b.w / b.h - 9 / 16) < 0.02);
      silent = false;
      await live(['cam_tall'], 'live again');
      await until(p, `!!${PLAYS}`);
      // a live ring with another camera: the whole screen, and one stream only
      runDoorbell({ ...motion, kind: 'ring', camera: 'cam_mjpeg', priority: 10, view: 'full' });
      await until(p, `!!document.querySelector('#doorbell.show:not(.db-win) .db-frame.on') && document.querySelector('#doorbell .db-frame.on').naturalWidth === 640`);
      await live(['cam_mjpeg'], 'the ring plays, the motion camera is closed');
      b = await box();
      assert.deepEqual([b.w, b.h], [1280, 720]);
      await wait(1500);
      await live(['cam_mjpeg'], 'still only that one');
      runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
      await live([], 'closed with the ring');
    } finally {
      silent = false;
      await p.close();
      _resetDoorbell();
      store.saveConfig({ ...store.getConfig(), cameras: before });
    }
  });

  test('a carousel (#62): a motion alert of one member screen waits behind a ring of another, and shows when the ring ends', async () => {
    const link = listDisplayLinks().find((l) => l.kind === 'carousel');
    const sid = store.getConfig().screens[0].id;
    _resetDoorbell();
    const p = await browser.page(`${web.url}/d/${link.key}?lang=es`, { width: 1280, height: 720 });
    const state = `(() => { const d = document.querySelector('#doorbell'); return d.classList.contains('show') ? (d.classList.contains('db-motion') ? 'motion' : 'ring') + '|' + d.querySelector('.db-label').textContent : 'none'; })()`;
    try {
      await until(p, `!!document.querySelector('#doorbell') && !!document.querySelector('.cv-item')`);
      await wait(800);
      runDoorbell({ action: 'ring', screenIds: ['s_bld'], screensGiven: true, seconds: 60, camera: '', sound: false, kind: 'ring', priority: 10, label: 'Entrada' });
      await until(p, `${state} === 'ring|Puerta · Entrada'`);
      // a motion alert on the other member screen: not shown over the ring
      const out = runDoorbell({ action: 'ring', screenIds: [sid], screensGiven: true, seconds: 60, camera: '', sound: false, kind: 'motion', kindGiven: true, priority: 5, label: 'Jardín' });
      assert.deepEqual(out.skipped, [], 'nothing rings on that screen itself');
      await wait(1500);
      assert.equal(await p.eval(state), 'ring|Puerta · Entrada', 'the ring stays');
      // the ring ends: the motion alert, still running, shows
      runDoorbell({ action: 'dismiss', screenIds: ['s_bld'], screensGiven: true });
      await until(p, `${state} === 'motion|Movimiento · Jardín'`);
      // the server's choice for the carousel agrees: the most important alert, then the latest
      runDoorbell({ action: 'ring', screenIds: ['s_bld'], screensGiven: true, seconds: 60, camera: '', sound: false, kind: 'ring', priority: 10, label: '' });
      await until(p, `${state} === 'ring|Puerta'`);
      assert.equal(ringOn([sid, 's_bld']).kind, undefined, 'the ring, not the motion alert of the first screen');
      runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
      await until(p, `${state} === 'none'`);
    } finally {
      await p.close();
      _resetDoorbell();
    }
  });

  test('a motion alert (#62): its own label and quiet look; a doorbell ring then takes over the overlay', async () => {
    const key = listDisplayLinks()[0].key;
    const sid = store.getConfig().screens[0].id;
    _resetDoorbell();
    const p = await browser.page(`${web.url}/d/${key}?lang=es`, { width: 1280, height: 720 });
    const look = `(() => { const d = document.querySelector('#doorbell'); return { motion: d.classList.contains('db-motion'), label: d.querySelector('.db-label').textContent, msg: d.querySelector('.db-msg').textContent, anim: getComputedStyle(d.querySelector('.db-bell')).animationName, svg: !!d.querySelector('.db-ic svg'), bell: d.querySelector('.db-ic').textContent }; })()`;
    try {
      await until(p, `(() => { const i = document.querySelector('.cv-item[data-kind="ha.camera"] .cv-cam-img.on'); return i && i.naturalWidth === 640; })()`);
      // no camera: the motion icon and "Movimiento detectado", the request's label as text (never HTML)
      const value = { action: 'ring', screenIds: [sid], screensGiven: true, seconds: 20, camera: '', sound: false, kind: 'motion', kindGiven: true, priority: 5 };
      runDoorbell({ ...value, label: '<i>Jardín</i>' });
      await until(p, `document.querySelector('#doorbell').classList.contains('show')`);
      let l = await p.eval(look);
      assert.equal(l.motion, true);
      assert.equal(l.label, 'Movimiento · <i>Jardín</i>');
      assert.equal(await p.eval(`!!document.querySelector('#doorbell .db-label i')`), false, 'the label is text');
      assert.equal(l.msg, 'Movimiento detectado');
      assert.equal(l.anim, 'none', 'no swinging bell');
      assert.equal(l.svg, true);
      await wait(600);
      await shot(p, 'display-motion-empty');
      // with one of Marco's cameras and no label: its name
      runDoorbell({ ...value, camera: 'cam_front', label: '' });
      await until(p, `(() => { const i = document.querySelector('#doorbell .db-frame.on'); return !!i && i.naturalWidth === 640; })()`);
      l = await p.eval(look);
      assert.equal(l.label, 'Movimiento · Puerta');
      await wait(600);
      await shot(p, 'display-motion');
      // a doorbell ring replaces it in place: the bell, its label, its look
      runDoorbell({ action: 'ring', screenIds: [sid], screensGiven: true, seconds: 60, camera: '', sound: false, kind: 'ring', priority: 10, label: '' });
      await until(p, `!document.querySelector('#doorbell').classList.contains('db-motion')`);
      l = await p.eval(look);
      // no camera now: the motion alert's picture goes, the bell card shows
      await until(p, `!document.querySelector('#doorbell').classList.contains('has-frame')`);
      assert.deepEqual([l.label, l.msg, l.anim, l.svg, l.bell], ['Puerta', 'Llaman a la puerta', 'dbRing', false, '🔔']);
      // and a motion alert now leaves it alone
      const out = runDoorbell({ ...value, camera: 'cam_front', label: '' });
      assert.deepEqual(out.skipped, [sid]);
      await wait(500);
      assert.equal(await p.eval(`document.querySelector('#doorbell').classList.contains('db-motion')`), false);
      runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
      await until(p, `!document.querySelector('#doorbell').classList.contains('show')`);
    } finally {
      await p.close();
      _resetDoorbell();
    }
  });

  // #57: the Test button seemed not to play live. It does on the screens; what showed still pictures was the admin's
  // own preview next to the button, which never plays a ring live. The preview and the doorbell card now say so.
  test("the doorbell's Test button: the screen plays live, the admin's preview says it shows still pictures", async () => {
    const key = listDisplayLinks()[0].key;
    _resetDoorbell();
    // the admin in its own browser, so the screen's tab stays on screen (a hidden page plays nothing)
    const admin = await launchChrome(chrome);
    const p = await browser.page(`${web.url}/d/${key}?lang=es`, { width: 1280, height: 720 });
    let a = null;
    try {
      await until(p, `!!document.querySelector('.cv-item[data-kind="ha.camera"]')`);
      // wide enough for the preview at the side of every admin page
      a = await admin.page(`${web.url}/admin/`, { width: 1600, height: 1000 });
      await a.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'es');
        // (only when signed out: a new session ends the one the page's own requests still use, and their 401 clears the cookie)
        if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        location.hash = '#/doorbell';
        location.reload();
      })()`).catch(() => {});
      const probar = `[...document.querySelectorAll('#ha-doorbell button')].find((b) => /^\\s*Probar\\s*$/.test(b.textContent))`;
      await until(a, `!!${probar} && !!document.querySelector('.preview-col iframe')?.contentDocument?.querySelector('#doorbell')`, 60000);
      // the card says where the camera plays live before anyone presses Test
      assert.match(await until(a, `document.querySelector('#ha-doorbell .db-live-note')?.textContent`, 10000), /en directo/);
      await a.eval(`${probar}.click()`);
      // the screen: rings and plays the camera live
      await until(p, `document.querySelector('#doorbell').classList.contains('show')`);
      const end = Date.now() + 10000;
      while (cameraLiveStats().clients < 1 && Date.now() < end) await wait(100);
      assert.equal(cameraLiveStats().clients, 1, 'the screen plays the ring of the Test button live');
      assert.equal(await p.eval(`document.querySelector('#doorbell .db-note').hidden`), true, 'no preview note on a screen');
      // the preview next to the button: the same ring, still pictures, and a line that says why
      const pv = `document.querySelector('.preview-col iframe').contentDocument`;
      await until(a, `${pv}.querySelector('#doorbell').classList.contains('show')`);
      const note = await until(a, `(() => { const n = ${pv}.querySelector('#doorbell .db-note'); return n && !n.hidden && n.textContent; })()`);
      // (in the screen's language: the preview takes the server's, not ?lang)
      assert.match(note, /en directo|play this camera live/);
      assert.equal(cameraLiveStats().clients, 1, 'the preview opens no live picture');
      await shot(a, 'admin-doorbell-test-preview');
      runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
      await until(p, `!document.querySelector('#doorbell').classList.contains('show')`);
    } finally {
      await a?.close();
      await p.close();
      await admin.close();
      _resetDoorbell();
    }
  });
});
