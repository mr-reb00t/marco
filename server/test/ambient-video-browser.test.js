// The video behind the calendar in headless Chrome, on the real app: where it plays and where it does not, one moving video
// at a time on a light device, and its settings in the admin (Fondo and the screen editor, with the preview before saving).
// Skipped without a browser.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as store from '../store.js';
import { findChrome, launchChrome, startWeb } from './browser.js';
import { broadcast } from '../sse.js';
import { until, wait, withApp } from './sourcesServer.js';

const DRIFT = fs.readFileSync(new URL('./fixtures/clips/drift.mp4', import.meta.url));
const PI = { userAgent: 'Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', platform: 'Linux armv7l' };

const chrome = findChrome();
describe('a video behind the calendar', { skip: !chrome && 'no Chrome' }, () => {
  let browser;
  before(async () => { browser = await launchChrome(chrome, { gl: true }); });
  after(async () => { await browser?.close(); });

  /** The app with two videos in its library and one of them behind the calendar of the first screen. */
  async function run(fn, change = () => {}) {
    let web;
    try {
      await withApp(async (app) => {
        fs.mkdirSync(store.paths.videos, { recursive: true });
        for (const n of ['luces.mp4', 'otras.mp4']) fs.writeFileSync(path.join(store.paths.videos, n), DRIFT);
        web = await startWeb({ api: app.base });
        // (server/index.js tells the screens of a save; the app alone does not)
        const save = async (edit) => {
          await app.save(edit);
          broadcast('config', { revision: store.getConfig().revision });
        };
        await fn({ ...app, save, web });
      }, {
        mut: (c) => {
          c.security.displayAccess = 'open';
          const s = c.screens[0];
          s.layout.preset = 'bigCalendar';
          Object.assign(s.background, { enabled: false, ambient: 'video', ambientVideo: { file: 'luces.mp4', repeat: 'cut', dim: 0.4 } });
          change(s, c);
        },
      });
    } finally {
      await web?.close();
    }
  }
  const show = async (web, query = '', device = null) => {
    const p = await browser.page(`${web.url}/?lang=en${query}`, { width: 1280, height: 720 });
    if (device) {
      await p.send('Emulation.setUserAgentOverride', device);
      await p.eval('location.reload()').catch(() => undefined);
      await wait(1500);
    }
    await until(() => p.eval('!!document.querySelector("#app:not(.booting)")').catch(() => false), 'the screen', 20_000);
    return p;
  };
  const plays = (p) => p.eval('!!document.querySelector(".amb-video__pic.is-on video")');
  const videos = (p) => p.eval('document.querySelectorAll("video").length');

  test('it plays behind the calendar; another darkness does not start it again; night and private mode stop it', { timeout: 120_000 }, async () => {
    await run(async ({ web, save, admin }) => {
      const p = await show(web);
      await until(() => plays(p), 'it plays', 20_000);
      const at = await p.eval(`(() => { const box = document.querySelector('.amb-video'), main = document.querySelector('.main'); const [a, b] = [box, main].map((e) => e.getBoundingClientRect()); window.__v = box.querySelector('video');
        return { same: ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) < 1), over: main.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)), veil: getComputedStyle(box, '::after').opacity, clear: getComputedStyle(main).backgroundColor }; })()`);
      assert.deepEqual(at, { same: true, over: true, veil: '0.4', clear: 'rgba(0, 0, 0, 0)' });
      await save((c) => { c.screens[0].background.ambientVideo.dim = 0.75; });
      await until(async () => (await p.eval(`getComputedStyle(document.querySelector('.amb-video'), '::after').opacity`)) === '0.75', 'the new darkness', 10_000);
      assert.equal(await p.eval('window.__v.isConnected && !window.__v.paused'), true);

      const night = (on) => p.eval(`document.documentElement.classList.toggle('night', ${on}); 0`);
      await night(true);
      await until(async () => !(await videos(p)), 'the night stops it');
      assert.equal(await p.eval('!!document.querySelector(".amb-video__pic.is-on canvas")'), true, 'its last picture stays');
      await night(false);
      await until(() => plays(p), 'and it goes on');

      await save((c) => { c.screens[0].privacy.hidePhotos = true; });
      await admin('POST', '/api/admin/privacy', { mode: 'on' });
      await until(async () => !(await p.eval('!!document.querySelector(".amb-video")')), 'private mode takes it off', 10_000);
      await admin('POST', '/api/admin/privacy', { mode: 'off' });
      await until(() => plays(p), 'it is back', 15_000);
      await p.close();
    });
  });

  test('a TV that draws videos outside the page: it shows with no word of a frame, and no black picture of it is put over it or left', { timeout: 90_000 }, async () => {
    await run(async ({ web }) => {
      const p = await show(web);
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `const told = new WeakSet(); HTMLVideoElement.prototype.requestVideoFrameCallback = function (f) { if (told.has(this)) return 0; told.add(this); setTimeout(() => f(performance.now(), {}), 900); return 1; };
        const draw = CanvasRenderingContext2D.prototype.drawImage;
        CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (s instanceof HTMLVideoElement) this.fillRect(0, 0, this.canvas.width, this.canvas.height); else draw.call(this, s, ...a); };` });
      await p.send('Emulation.setUserAgentOverride', PI);
      await p.eval('window.__old = 1; location.reload()').catch(() => undefined);
      await until(() => p.eval('!window.__old && !!document.querySelector("#app:not(.booting)")').catch(() => false), 'the screen again', 20_000);
      await until(() => plays(p), 'it is on screen', 20_000);
      await p.eval(`window.__seen = 0; window.__back = 0; window.__v = document.querySelector('.amb-video video'); window.__v.addEventListener('seeked', () => { window.__back++; });
        new MutationObserver(() => { if (document.querySelector('.amb-video canvas')) window.__seen++; }).observe(document.querySelector('.amb-video'), { childList: true, subtree: true }); 0`);
      await until(() => p.eval('window.__back >= 2'), 'it starts again, twice', 20_000);
      assert.equal(await p.eval('window.__seen'), 0);
      await p.eval("document.documentElement.classList.add('night'); 0");
      await until(async () => !(await videos(p)), 'the night stops it');
      assert.equal(await p.eval('!!document.querySelector(".amb-video canvas")'), false);
      await p.close();
    }, (s) => { s.background.ambientVideo.repeat = 'fade'; });
  });

  test('a page that is hidden and comes back goes on with the same video from where it was; one that hung is made again', { timeout: 90_000 }, async () => {
    await run(async ({ web }) => {
      const p = await show(web);
      const hide = (on) => p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${on} }); document.dispatchEvent(new Event('visibilitychange')); 0`);
      const time = () => p.eval('document.querySelector(".amb-video__pic.is-on video")?.currentTime');
      await until(() => plays(p), 'it plays', 20_000);
      await wait(1500);
      await p.eval('window.__v = document.querySelector(".amb-video video"); 0');
      await hide(true);
      const at = await time();
      await wait(1500);
      assert.equal(await time(), at, 'it waits');
      await hide(false);
      await wait(700);
      assert.equal(await p.eval('window.__v.isConnected && !window.__v.paused && document.querySelectorAll(".amb-video video").length === 1'), true, 'the same one');
      assert.ok((await time()) > at && (await time()) < at + 1.5, 'from where it was');
      // hidden while it goes back to its start
      await until(async () => (await time()) > 3.6, 'its end', 8000);
      await until(async () => (await time()) < 0.6, 'its start', 8000);
      await hide(true);
      await hide(false);
      await wait(700);
      assert.equal(await p.eval('!document.querySelector(".amb-video__pic.is-on video").paused'), true, 'it goes on');
      await p.eval('window.__v = document.querySelector(".amb-video video"); 0');
      await hide(true);
      await p.eval('window.__v.play = () => new Promise(() => {}); 0');
      await hide(false);
      await until(() => p.eval('!window.__v.isConnected && !!document.querySelector(".amb-video__pic.is-on video:not([paused])")'), 'a new one', 10_000);
      const then = await time();
      await wait(700);
      assert.notEqual(await time(), then, 'which moves');
      await p.close();
    });
  });

  test('nothing moves with lite mode or less motion, nor where the effects do not show', { timeout: 120_000 }, async () => {
    await run(async ({ web, save }) => {
      const still = async (what, query = '') => {
        const p = await show(web, query);
        await wait(2500);
        assert.equal(await videos(p), 0, what);
        await p.close();
      };
      await still('lite', '&lite=1');
      await still('less motion', '&still=1');
      for (const preset of ['simpleDay', 'bedside', 'photoFrame']) {
        await save((c) => { c.screens[0].layout.preset = preset; });
        await still(preset);
      }
      await save((c) => { Object.assign(c.screens[0].background, { enabled: true, scope: 'screen' }); c.screens[0].layout.preset = 'bigCalendar'; });
      await still('a photo behind the whole screen');
      await save((c) => { c.screens[0].layout.preset = 'canvas'; c.screens[0].canvas.background = 'solid'; });
      await still('a Custom screen with a colour');
      await save((c) => { c.screens[0].canvas.background = 'ambient'; });
      const p = await show(web);
      await until(() => plays(p), 'a Custom screen with it', 20_000);
      assert.equal(await p.eval('document.querySelector(".amb-video").parentElement.id'), 'app', 'behind all of it');
      await p.close();
    });
  });

  test('a light device moves one video at a time: this one and not a card of videos next to it, which it leaves alone', { timeout: 90_000 }, async () => {
    await run(async ({ web, save }) => {
      const p = await show(web, '', PI);
      await until(() => plays(p), 'it plays', 20_000);
      await wait(5000);
      assert.equal(await videos(p), 1, 'one also when it starts again');
      await save((c) => {
        const s = c.screens[0];
        s.layout.preset = 'canvas';
        s.canvas.background = 'ambient';
        s.canvas.items = [{ id: 'cv_video0001', kind: 'video', pos: { zone: 'main', x: 0, y: 0, size: 'custom', w: 10, h: 8 }, props: { source: 'local', files: ['otras.mp4'] } }];
      });
      await until(() => p.eval('!!document.querySelector(".cv-video video")'), 'the card', 15_000);
      await until(() => p.eval('!document.querySelector(".amb-video video")'), 'this one makes room', 5000);
      await p.close();
    }, (s) => { s.background.ambientVideo.repeat = 'fade'; });
  });

  test('the admin: chosen under the tiles, seen in the preview before saving, and the same setting in the editor', { timeout: 120_000 }, async () => {
    await run(async ({ web }) => {
      const p = await browser.page(`${web.url}/admin/`, { width: 1440, height: 1000 });
      const go = async (route, ready) => {
        await p.eval(`(async () => { localStorage.setItem('calendar-admin.lang', 'es'); await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) }); location.hash = '#/${route}'; setTimeout(() => location.reload(), 50); })()`).catch(() => undefined);
        await wait(300);
        await until(() => p.eval(ready).catch(() => false), route, 25_000);
      };
      const click = (sel, text) => p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.includes(${JSON.stringify(text)})); if (!b) throw new Error('no ${text}'); b.click(); return 1; })()`);
      const shown = (sel) => p.eval(`!!document.querySelector('iframe')?.contentDocument?.querySelector(${JSON.stringify(sel)})`);
      await go('background', '!!document.querySelector("#bg-ambient .fx")');
      assert.equal(await p.eval('!!document.querySelector("#bg-ambient .video-settings")'), false, 'its settings only with it');
      await click('#bg-ambient .fx', 'Vídeo');
      await until(() => p.eval('document.querySelectorAll("#bg-ambient .video-pick__item").length === 2'), 'the library');
      await click('#bg-ambient .video-pick__item', 'otras.mp4');
      await until(() => shown('.amb-video__pic.is-on video'), 'in the preview, not saved yet', 20_000);
      assert.equal(store.getConfig().screens[0].background.ambient, 'none');
      await p.eval(`(() => { const s = document.querySelector('#bg-ambient select'); s.value = 'boomerang'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await wait(100);
      await p.eval(`(() => { const r = document.querySelector('#bg-ambient input[type=range]'); r.value = '0.5'; r.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await until(() => p.eval(`getComputedStyle(document.querySelector('iframe').contentDocument.querySelector('.amb-video'), '::after').opacity === '0.5'`), 'its darkness in the preview');
      await click('button', 'Guardar');
      await until(() => store.getConfig().screens[0].background.ambient === 'video', 'saved', 10_000);
      assert.deepEqual(store.getConfig().screens[0].background.ambientVideo, { source: 'local', file: 'otras.mp4', repeat: 'boomerang', dim: 0.5 });

      store.updateConfig((c) => { c.screens[0].layout.preset = 'canvas'; c.screens[0].canvas.background = 'ambient'; });
      await go('layout', `[...document.querySelectorAll('button')].some((b) => b.textContent.includes('Abrir editor'))`);
      await click('button', 'Abrir editor');
      await until(() => p.eval('!!document.querySelector(".bld-inspector .video-pick__item.is-active")'), 'the same video in the editor', 15_000);
      await click('.bld-inspector .video-pick__item', 'luces.mp4');
      await click('.bld-bar button', 'Guardar');
      await until(() => store.getConfig().screens[0].background.ambientVideo.file === 'luces.mp4', 'saved from the editor', 10_000);
      assert.deepEqual(store.getConfig().screens[0].background.ambientVideo, { source: 'local', file: 'luces.mp4', repeat: 'boomerang', dim: 0.5 });

      // how dark it starts: a Custom screen whose cards have a surface, and one with a card without
      for (const [surface, dim] of [['glass', '0.5'], ['none', '0.8']]) {
        store.updateConfig((c) => {
          Object.assign(c.screens[0].background, { ambient: 'aurora', ambientVideo: undefined });
          c.screens[0].canvas.items = [{ id: 'cv_clock001', kind: 'clock.digital', pos: { zone: 'main', x: 0, y: 0, size: 'm' }, props: {}, style: { surface } }];
        });
        await go('background', '!!document.querySelector("#bg-ambient .fx")');
        await click('#bg-ambient .fx', 'Vídeo');
        await until(() => p.eval('!!document.querySelector("#bg-ambient input[type=range]")'), 'its settings');
        assert.equal(await p.eval('document.querySelector("#bg-ambient input[type=range]").value'), dim, surface);
      }
      assert.deepEqual(p.errors().map((e) => JSON.stringify(e.params).slice(0, 300)), []);
      await p.close();
    }, (s) => { Object.assign(s.background, { ambient: 'none', ambientVideo: undefined }); });
  });

  /** The admin with the editor of the first screen, in Spanish. */
  async function editor(web) {
    const p = await browser.page(`${web.url}/admin/`, { width: 1440, height: 1000 });
    const click = (sel, text) => p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => (x.textContent + (x.title || '')).includes(${JSON.stringify(text)})); if (!b) throw new Error('no ${text}'); b.click(); return 1; })()`);
    const open = async () => {
      await p.eval(`(async () => { window.__old = 1; localStorage.setItem('calendar-admin.lang', 'es'); await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) }); location.hash = '#/layout'; setTimeout(() => location.reload(), 50); })()`).catch(() => undefined);
      await until(() => p.eval(`!window.__old && [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Abrir editor'))`).catch(() => false), 'the page', 25_000);
      await click('button', 'Abrir editor');
      await until(() => p.eval('!!document.querySelector(".bld-page")'), 'the editor', 15_000);
    };
    // the background's choice: the one with Animado in it
    const BG = `[...document.querySelectorAll('.bld-page [role=radiogroup]')].find((g) => g.textContent.includes('Animado'))`;
    const state = () => p.eval(`({ options: [...${BG}.querySelectorAll('button')].map((b) => b.textContent), on: ${BG}.querySelector('.is-active').textContent, effects: [...document.querySelectorAll('.bld-page .fx')].map((f) => f.textContent.split(/(?=Velos|Polvo)/)[0] + (f.classList.contains('is-active') ? '*' : '')), settings: !!document.querySelector('.bld-page .video-settings'), file: document.querySelector('.bld-page .video-pick__item.is-active strong')?.textContent })`);
    const options = ['Foto', 'Vídeo', 'Animado', 'Color'];
    const video = (file) => ({ options, on: 'Vídeo', effects: [], settings: true, file });
    const animated = (...effects) => ({ options, on: 'Animado', effects, settings: false });
    const is = async (want, what) => {
      const key = (o) => JSON.stringify({ ...o, file: o.file ?? null });
      await until(async () => key(await state()) === key(want), what, 8000).catch(async () => assert.deepEqual(await state(), want, what));
    };
    return { p, click, open, is, video, animated };
  }

  test('the editor: Vídeo is a background of its own, Animado and back, undo, a saved one, none uploaded, a server without it', { timeout: 150_000 }, async () => {
    await run(async ({ web }) => {
      const { p, click, open, is, video, animated } = await editor(web);
      await open();
      await is(animated('Aurora', 'Partículas*'), 'it opens with its effect, and no video among the effects');
      await click('.bld-page [role=radio]', 'Vídeo');
      await until(() => p.eval('document.querySelectorAll(".bld-page .video-pick__item").length === 2'), 'the library');
      await click('.bld-page .video-pick__item', 'otras.mp4');
      await is(video('otras.mp4'), 'Vídeo');
      await until(() => p.eval(`!!document.querySelector('.bld iframe, iframe')?.contentDocument?.querySelector('.amb-video__pic.is-on video')`), 'in the preview', 20_000);
      await click('.bld-page [role=radio]', 'Animado');
      await is(animated('Aurora', 'Partículas*'), 'the effect of before');
      await click('.bld-page [role=radio]', 'Vídeo');
      await is(video('otras.mp4'), 'the same video');
      await click('.icon-btn', 'Deshacer');
      await is(animated('Aurora', 'Partículas*'), 'undone in one step');
      await click('.icon-btn', 'Rehacer');
      await is(video('otras.mp4'), 'and done again');
      await click('.bld-bar button', 'Guardar');
      await until(() => store.getConfig().screens[0].background.ambient === 'video', 'saved', 10_000);
      const s = store.getConfig().screens[0];
      assert.deepEqual([s.canvas.background, s.background.ambientVideo.file], ['ambient', 'otras.mp4']);

      await open();
      await is(video('otras.mp4'), 'a saved screen opens with Vídeo');
      await click('.bld-page [role=radio]', 'Animado');
      await is(animated('Aurora*', 'Partículas'), 'no effect known: Aurora');

      // nothing uploaded: one line, whose link keeps the unsaved work
      store.updateConfig((c) => { Object.assign(c.screens[0].background, { ambient: 'aurora', ambientVideo: undefined }); });
      await p.eval('localStorage.removeItem(Object.keys(localStorage).find((k) => k.startsWith("marco.canvasDraft.")) ?? ""); 0');
      for (const n of fs.readdirSync(store.paths.videos)) fs.rmSync(path.join(store.paths.videos, n), { recursive: true });
      await open();
      await click('.bld-page [role=radio]', 'Vídeo');
      await until(() => p.eval('!!document.querySelector(".bld-page .video-settings a")'), 'the link');
      assert.deepEqual(await p.eval('[...document.querySelectorAll(".bld-page .video-settings .callout")].map((c) => c.textContent)'), ['Aún no hay vídeos. Súbelos en Fotos y vídeos → Vídeos']);
      await click('.bld-page .video-settings a', 'Súbelos');
      await until(() => p.eval('location.hash.startsWith("#/videos") && !document.querySelector(".bld-page")'), 'the Videos page');
      await open();
      await click('button', 'Recuperar');
      await is(video(), 'the choice is back');

      // Marco Cloud: no video to put there
      await p.eval('localStorage.removeItem(Object.keys(localStorage).find((k) => k.startsWith("marco.canvasDraft.")) ?? ""); 0');
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `const real = window.fetch; window.fetch = async (...a) => { const r = await real(...a); if (!String(a[0]?.url ?? a[0]).includes('/api/health')) return r; const b = await r.json(); b.features.ambientVideo = false; b.features.videos = false; return new Response(JSON.stringify(b), { status: 200, headers: { 'content-type': 'application/json' } }); };` });
      await open();
      await is({ options: ['Foto', 'Animado', 'Color'], on: 'Animado', effects: ['Aurora*', 'Partículas'], settings: false }, 'three without it');
      assert.deepEqual(p.errors().map((e) => JSON.stringify(e.params).slice(0, 300)), []);
      await p.close();
    }, (s) => {
      s.layout.preset = 'canvas';
      s.canvas.background = 'ambient';
      Object.assign(s.background, { ambient: 'particles', ambientVideo: undefined });
    });
  });

  test('unsaved work in the editor: it brings back an effect or a video changed there, and leaves alone one saved in Fondo since', { timeout: 150_000 }, async () => {
    await run(async ({ web }) => {
      const { p, click, open, is, video, animated } = await editor(web);
      const DRAFT = `Object.keys(localStorage).find((k) => k.startsWith('marco.canvasDraft.'))`;
      const leave = async () => {
        await until(() => p.eval(`!!${DRAFT}`), 'the draft is kept', 8000);
        await p.eval('location.hash = "#/videos"; 0');
        await until(() => p.eval('!document.querySelector(".bld-page")'), 'the editor is closed');
      };
      const forget = () => p.eval(`localStorage.removeItem(${DRAFT}); 0`);
      const offered = () => p.eval(`[...document.querySelectorAll('button')].some((b) => b.textContent.includes('Recuperar'))`);
      const compact = () => p.eval(`[...document.querySelectorAll('.bld-page [role=radio]')].find((b) => b.textContent === 'Compacta').getAttribute('aria-checked') === 'true'`);
      const saved = { source: 'local', file: 'otras.mp4', repeat: 'boomerang', dim: 0.35 };
      const inFondo = (side) => store.updateConfig((c) => {
        Object.assign(c.screens[0].background, { ambient: 'video', ambientVideo: { ...saved } });
        if (side) c.screens[0].canvas.sidebar.side = side;
      });

      // only the cards changed; a video saved in Fondo meanwhile
      await open();
      await click('.bld-page [role=radio]', 'Compacta');
      await leave();
      inFondo();
      await open();
      await click('button', 'Recuperar');
      await until(compact, 'the change is back');
      await is(video('otras.mp4'), 'the video of Fondo stays');
      await click('.bld-bar button', 'Guardar');
      await until(() => store.getConfig().screens[0].canvas.density === 'compact', 'saved', 10_000);
      assert.deepEqual(store.getConfig().screens[0].background.ambientVideo, saved);

      // the same cards as the saved ones: nothing to recover
      store.updateConfig((c) => { Object.assign(c.screens[0].background, { ambient: 'aurora', ambientVideo: undefined }); });
      await open();
      await click('.bld-page [role=radio]', 'Izq.');
      await leave();
      inFondo('left');
      await open();
      await wait(300);
      assert.equal(await offered(), false);
      await forget();

      // an effect, and then another video, changed in the editor and nothing else
      await click('.bld-page [role=radio]', 'Animado');
      await click('.bld-page .fx', 'Partículas');
      await leave();
      await open();
      await is(video('otras.mp4'), 'as saved');
      await click('button', 'Recuperar');
      await is(animated('Aurora', 'Partículas*'), 'the effect is back');
      await forget();
      await open();
      await until(() => p.eval('document.querySelectorAll(".bld-page .video-pick__item").length === 2'), 'the library');
      await click('.bld-page .video-pick__item', 'luces.mp4');
      await leave();
      await open();
      await click('button', 'Recuperar');
      await is(video('luces.mp4'), 'the video is back');
      assert.deepEqual(p.errors().map((e) => JSON.stringify(e.params).slice(0, 300)), []);
      await p.close();
    }, (s) => {
      s.layout.preset = 'canvas';
      s.canvas.background = 'ambient';
      Object.assign(s.background, { ambient: 'aurora', ambientVideo: undefined });
    });
  });
});
