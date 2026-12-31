// A doorbell ring or a motion alert in a window in a corner (#85), on a real display: the page behind stays in view and
// answers a tap, the window has the camera's shape and ends on time, a ring over it takes the whole screen, a large
// announcement is not covered, and the admin's tests show what is chosen there before it is saved. Skipped without a
// browser. With MARCO_SHOT_DIR set it leaves screenshots there.
import { test, describe, before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { sanitizeDoorbell } from '../core/doorbellCore.js';
import { localDate } from '../core/lib/tz.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { clearAnnouncements, createAnnouncement, _resetAnnouncements } from '../announce.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetDoorbell, runDoorbell } from '../doorbell.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** A plain picture of w × h. */
function png(w, h) {
  const chunk = (type, data) => {
    const b = Buffer.concat([Buffer.alloc(4), Buffer.from(type), data, Buffer.alloc(4)]);
    b.writeUInt32BE(data.length);
    b.writeUInt32BE(zlib.crc32(b.subarray(4, -4)), b.length - 4);
    return b;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w);
  head.writeUInt32BE(h, 4);
  head.set([8, 2], 8);
  const rows = Buffer.alloc((w * 3 + 1) * h, 0x7a);
  for (let y = 0; y < h; y++) rows[y * (w * 3 + 1)] = 0;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

const chrome = findChrome();
describe('doorbell and motion in a window', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser, cam;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-dbwin-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const pics = { '/wide': png(640, 360), '/tall': png(360, 640) };
    cam = http.createServer((req, res) => {
      res.writeHead(pics[req.url] ? 200 : 404, { 'content-type': 'image/png' });
      res.end(pics[req.url]);
    });
    await new Promise((r) => cam.listen(0, '127.0.0.1', r));
    const at = `http://127.0.0.1:${cam.address().port}`;
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'open';
    // the browser reaches the server through Vite's proxy, which looks like a relayed request
    c.homeassistant.cameraLanOnly = false;
    c.homeassistant.doorbell = { camera: 'cam_wide', seconds: 60, screenIds: [], sound: false, view: { motion: 'window' } };
    c.cameras = ['wide', 'tall', 'gone'].map((n) => ({ id: `cam_${n}`, name: n, type: 'snapshot', url: `${at}/${n}`, refreshSec: 2 }));
    const today = localDate(new Date(), c.datetime.timezone);
    c.localEvents.items = [{ id: 'l_dentista', title: 'Dentista', emoji: '', color: '#4ea8de', location: '', notes: '', allDay: true, date: today, endDate: today, startTime: '17:00', endTime: '18:00', repeat: { freq: 'none', interval: 1, until: null, weekdays: [] } }];
    const s = c.screens[0];
    Object.assign(s.screen, { touch: true, language: 'es' });
    s.screen.nightMode.enabled = false;
    s.background.enabled = false;
    s.calendar.startOn = 'today';
    const v = validateConfig(c);
    assert.deepEqual(v.errors ?? [], []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    for (const reset of [_resetDisplays, _resetPoll, _resetDisplayAccess, _resetPrivacy, _resetAnnouncements, _resetDoorbell]) reset();
    setServerVersion('test');
    await ensurePassword();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const l = app.listen(0, '127.0.0.1', () => resolve(l)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => { server.close(r); });
    if (cam) await new Promise((r) => { cam.close(r); });
    globalThis.fetch = realFetch;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });
  afterEach(() => {
    _resetDoorbell();
    clearAnnouncements();
  });

  async function until(p, expr, ms = 20000) {
    const end = Date.now() + ms * PATIENCE;
    for (;;) {
      const v = await p.eval(expr);
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${expr}`);
      await wait(100);
    }
  }
  const shot = async (p, name) => {
    if (!process.env.MARCO_SHOT_DIR) return;
    fs.mkdirSync(process.env.MARCO_SHOT_DIR, { recursive: true });
    fs.writeFileSync(path.join(process.env.MARCO_SHOT_DIR, `${name}.png`), await p.screenshot());
  };
  /** A request as the hook runs it, with the stored settings. */
  const send = (body) => {
    const v = sanitizeDoorbell(body, store.getConfig().homeassistant.doorbell, () => ({ ids: [] }), { cameras: store.getConfig().cameras });
    assert.ok(v.ok, JSON.stringify(v.details));
    return runDoorbell(v.value);
  };
  /** The display with its event drawn and its live stream open. */
  const open = async (size) => {
    const p = await browser.page(`${web.url}/`, size);
    await until(p, `!!document.querySelector('#calendar [data-eid]')`);
    await wait(800);
    return p;
  };
  const SHOWN = `document.querySelector('#doorbell').classList.contains('show')`;
  const PICTURE = `document.querySelector('#doorbell').classList.contains('has-frame')`;
  const box = (p, sel = '#doorbell') => p.eval(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; })()`);
  const apart = (a, b) => a.right <= b.x || b.right <= a.x || a.bottom <= b.y || b.bottom <= a.y;

  test('motion in a window: the page behind answers a tap, and the window ends on time', async () => {
    const p = await open({ width: 1280, height: 720 });
    try {
      send({ kind: 'motion', seconds: 10 });
      const from = Date.now();
      await until(p, `${SHOWN} && ${PICTURE}`);
      const b = await box(p);
      assert.ok(b.w > 1280 * 0.3 && b.w < 1280 * 0.4, `about a third of the width: ${b.w}`);
      assert.ok(Math.abs(b.w / b.h - 16 / 9) < 0.02, 'the camera’s shape');
      assert.ok(b.right < 1280 && b.bottom < 720 && b.x > 640 && b.y > 360, 'bottom right');
      await shot(p, 'window-motion');
      const e = await box(p, '#calendar [data-eid]');
      assert.ok(apart(b, e), 'the event is in view');
      const at = { x: e.x + e.w / 2, y: e.y + e.h / 2, button: 'left', clickCount: 1 };
      await p.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...at });
      await p.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...at });
      assert.match(await until(p, `(() => { const s = document.querySelector('#cal-sheet.show'); return s && s.innerText; })()`), /Dentista/);
      assert.equal(await p.eval(SHOWN), true, 'the tap did not end it');
      await until(p, `!${SHOWN}`, 15000);
      assert.ok(Date.now() - from >= 9000, 'not before its time');
    } finally {
      await p.close();
    }
  });

  test('a ring over a motion window takes the whole screen; a window over a full screen alert goes back to the corner', async () => {
    const p = await open({ width: 1280, height: 720 });
    try {
      send({ kind: 'motion' });
      await until(p, SHOWN);
      assert.ok((await box(p)).w < 640);
      send({});
      await until(p, `!document.querySelector('#doorbell').classList.contains('db-motion')`);
      const b = await box(p);
      assert.deepEqual([b.x, b.y, b.w, b.h], [0, 0, 1280, 720]);
      assert.deepEqual(send({ kind: 'motion' }).screenIds, [], 'motion does not take the ring’s place');
      send({ kind: 'motion', priority: 90, corner: 'tl' });
      await until(p, `document.querySelector('#doorbell').classList.contains('db-motion')`);
      const w = await box(p);
      assert.ok(w.x > 0 && w.x < 40 && w.y > 0 && w.y < 40 && w.w < 640, JSON.stringify(w));
      assert.equal(await p.eval(`document.querySelectorAll('#doorbell').length`), 1);
    } finally {
      await p.close();
    }
  });

  test('a portrait camera keeps its shape, and a large announcement moves out from under the window, on both kinds of screen', async () => {
    for (const size of [{ width: 1280, height: 720 }, { width: 720, height: 1280 }]) {
      const p = await open(size);
      try {
        send({ kind: 'motion', camera: 'cam_tall' });
        await until(p, `${SHOWN} && ${PICTURE}`);
        const b = await box(p);
        assert.ok(Math.abs(b.w / b.h - 9 / 16) < 0.02, `${b.w} × ${b.h}`);
        assert.ok(b.y > 0 && b.bottom < size.height, 'whole on the screen');
        createAnnouncement({ title: 'La lavadora ha terminado', body: 'Ya se puede tender la ropa', emoji: '🧺', style: 'info', durationSec: 60, sound: false, screenIds: [] }, { via: 'hook', by: 'test' });
        await until(p, `!!document.querySelector('.an-center .an')`);
        await wait(1000);
        const a = await box(p, '.an-center .an');
        assert.ok(apart(a, b), `${size.width}: ${JSON.stringify([a, b])}`);
        assert.ok(a.x >= 0 && a.y >= 0 && a.right <= size.width && a.bottom <= size.height, 'the announcement is whole');
        await shot(p, `window-tall-${size.width}`);
        // a camera that does not answer: the words are there, whole
        send({ kind: 'motion', camera: 'cam_gone' });
        await until(p, `document.querySelector('#doorbell .db-msg').textContent === 'Cámara no disponible' || document.querySelector('#doorbell').classList.contains('db-failed')`);
      } finally {
        await p.close();
        _resetDoorbell();
        clearAnnouncements();
      }
    }
  });

  test('the admin: the corner only with a window, and the tests show what is chosen before it is saved', async () => {
    const admin = await launchChrome(chrome);
    const p = await open({ width: 1280, height: 720 });
    let a = null;
    try {
      a = await admin.page(`${web.url}/admin/`, { width: 1600, height: 1000 });
      await a.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'es');
        if (!(await (await fetch('/api/auth/me')).json()).user) await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        location.hash = '#/doorbell';
        location.reload();
      })()`).catch(() => {});
      const press = (label, n = 0) => `[...document.querySelectorAll('#ha-doorbell button')].filter((b) => b.textContent.trim() === '${label}')[${n}]`;
      const pv = `document.querySelector('.preview-col iframe').contentDocument.querySelector('#doorbell')`;
      await until(a, `!!${press('Probar')} && !!document.querySelector('.preview-col iframe')?.contentDocument?.querySelector('#doorbell')`, 60000);
      await shot(a, 'admin-window');
      await a.eval(`${press('Arriba izquierda')}.click()`);
      await until(a, `${press('Arriba izquierda')}.getAttribute('aria-checked') === 'true'`);
      await a.eval(`${press('Probar movimiento')}.click()`);
      await until(p, SHOWN);
      const b = await box(p);
      assert.ok(b.x < 40 && b.y < 40 && b.w < 640, JSON.stringify(b));
      await until(a, `${pv}.matches('.show.db-win[data-at="tl"]')`);
      await wait(600);
      await shot(a, 'admin-window-test');
      // back to full screen for both: no corner to choose, and the test fills the screen
      await a.eval(`${press('Pantalla completa', 1)}.click()`);
      await until(a, `!${press('Arriba izquierda')}`);
      await a.eval(`${press('Probar movimiento')}.click()`);
      await until(p, `document.querySelector('#doorbell').getBoundingClientRect().width === 1280`);
      await until(a, `${pv}.matches('.show:not(.db-win)')`);
      assert.deepEqual(store.getConfig().homeassistant.doorbell.view, { motion: 'window' }, 'nothing was saved');
    } finally {
      await a?.close();
      await p.close();
      await admin.close();
    }
  });
});
