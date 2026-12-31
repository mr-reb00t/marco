// A video a screen cannot show, in headless Chrome on the real app: what is seen instead (its picture or the calm look, never
// black), what the admin says of it, and what is no problem of the screen (a server that stops, a TV that draws videos behind
// the page). Chrome on Linux opens no HEVC (fixtures/clips/hevc.mp4, and with sound). Skipped without a browser.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import sharp from 'sharp';
import * as store from '../store.js';
import { savePoster } from '../videos.js';
import { listDisplays } from '../displays.js';
import { findChrome, launchChrome, startWeb } from './browser.js';
import { broadcast } from '../sse.js';
import { until, wait, withApp } from './sourcesServer.js';

const clip = (n) => fs.readFileSync(new URL(`./fixtures/clips/${n}.mp4`, import.meta.url));
const CLIPS = { 'iphone.mp4': clip('hevc'), 'iphone-sound.mp4': clip('hevc-sound'), 'luces.mp4': clip('drift') };
/** A page that gets no word of a frame, and reads `fill` of a video: nothing at all, or black. */
const tv = (fill) => `HTMLVideoElement.prototype.requestVideoFrameCallback = () => 1;
  const draw = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (!(s instanceof HTMLVideoElement)) return draw.call(this, s, ...a); ${fill ? 'this.fillStyle = "#000"; this.fillRect(0, 0, this.canvas.width, this.canvas.height);' : ''} };`;

const chrome = findChrome();
describe('a video a screen cannot show', { skip: !chrome && 'no Chrome' }, () => {
  let browser;
  before(async () => { browser = await launchChrome(chrome, { gl: true }); });
  after(async () => { await browser?.close(); });

  /** The app with the videos in its library. `net.down`: the server does not answer for the videos themselves. */
  async function run(change, fn) {
    let web, front;
    const net = { down: false, beats: 0, last: [] };
    try {
      await withApp(async (app) => {
        fs.mkdirSync(store.paths.videos, { recursive: true });
        for (const [n, body] of Object.entries(CLIPS)) fs.writeFileSync(path.join(store.paths.videos, n), body);
        front = http.createServer((req, res) => {
          if (net.down && req.url.startsWith('/media/videos/')) return req.socket.destroy();
          if (req.url.startsWith('/api/display/heartbeat')) {
            net.beats++;
            let body = '';
            req.on('data', (d) => { body += d; });
            req.on('end', () => { net.last = (JSON.parse(body).videoProblems ?? []).map((x) => x.name).sort(); });
          }
          const up = http.request(`${app.base}${req.url}`, { method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); });
          up.on('error', () => res.destroy());
          res.on('close', () => up.destroy());
          req.pipe(up);
        });
        await new Promise((r) => { front.listen(0, '127.0.0.1', r); });
        web = await startWeb({ api: `http://127.0.0.1:${front.address().port}` });
        const save = async (edit) => {
          await app.save(edit);
          broadcast('config', { revision: store.getConfig().revision });
        };
        await fn({ ...app, save, web, net });
      }, {
        mut: (c) => {
          c.security.displayAccess = 'open';
          const s = c.screens[0];
          s.layout.preset = 'bigCalendar';
          Object.assign(s.background, { enabled: false, ambient: 'video', ambientVideo: { file: 'iphone.mp4', repeat: 'cut', dim: 0.8 } });
          change?.(s, c);
        },
      });
    } finally {
      await web?.close();
      front?.closeAllConnections();
      front?.close();
    }
  }
  const show = async (web, { query = '', script = '' } = {}) => {
    const p = await browser.page('about:blank', { width: 1280, height: 720 });
    if (script) await p.send('Page.addScriptToEvaluateOnNewDocument', { source: script });
    await p.send('Page.navigate', { url: `${web.url}/?lang=es${query}` });
    await until(() => p.eval('!!document.querySelector("#app:not(.booting)")').catch(() => false), 'the screen', 20_000);
    return p;
  };
  const calm = (p) => p.eval('!!document.querySelector(".amb-video__calm:not(.is-out)")');
  const said = () => (listDisplays()[0]?.videoProblems ?? []).map((x) => [x.name, x.where, x.why]);
  /** The backdrop alone: its mean light and its brightest tenth (0..255, of the strongest colour). */
  const light = async (p) => {
    const r = await p.eval(`(() => { let s = document.getElementById('t-only'); if (!s) { s = document.createElement('style'); s.id = 't-only'; s.textContent = '.main > :not(.amb-video), #app > :not(.amb-video, .main) { visibility: hidden !important; }'; document.head.append(s); }
      const b = document.querySelector('.amb-video').getBoundingClientRect(); return { left: Math.ceil(b.x), top: Math.ceil(b.y), width: Math.floor(b.width) - 1, height: Math.floor(b.height) - 1 }; })()`);
    await wait(1500);
    const px = await sharp(await p.screenshot()).extract(r).removeAlpha().resize(64, 36, { fit: 'fill' }).raw().toBuffer();
    const l = Array.from({ length: px.length / 3 }, (_, i) => Math.max(px[i * 3], px[i * 3 + 1], px[i * 3 + 2])).sort((a, b) => a - b);
    return { mean: l.reduce((a, b) => a + b, 0) / l.length, top: l[Math.floor(l.length * 0.9)] };
  };
  const custom = (s) => {
    s.layout.preset = 'canvas';
    s.canvas.background = 'ambient';
    s.canvas.items = [];
  };

  for (const [layout, change] of [['the big calendar', undefined], ['a Custom screen', custom]]) {
    test(`behind ${layout}: the calm look without a picture, the picture with one; told once, and gone with a good video`, { timeout: 120_000 }, async () => {
      await run(change, async ({ web, save, net }) => {
        const p = await show(web);
        await until(() => calm(p), 'the calm look', 15_000);
        const l = await light(p);
        // (as faint as the aurora itself; the veil alone is 0)
        assert.ok(l.mean > 5 && l.top > 12, `not black: ${JSON.stringify(l)}`);
        await until(() => said().length, 'the server knows', 5000);
        assert.deepEqual(said(), [['iphone.mp4', 'ambient', 'format']]);
        const { beats } = net;
        await p.eval('window.dispatchEvent(new Event("marco:videos")); 0');
        await wait(3500);
        assert.equal(net.beats, beats, 'the same again is no news');
        await save((c) => { c.screens[0].background.ambientVideo.file = 'luces.mp4'; });
        await until(() => p.eval('!!document.querySelector(".amb-video__pic.is-on video")'), 'the good one plays', 15_000);
        await until(async () => !(await p.eval('!!document.querySelector(".amb-video__calm")')), 'the calm look goes', 5000);
        await until(() => !said().length, 'nothing to say', 5000);
        await p.close();
      });
      await run(change, async ({ web }) => {
        savePoster('iphone.mp4', await sharp({ create: { width: 320, height: 180, channels: 3, background: '#f0c040' } }).jpeg().toBuffer(), {});
        const p = await show(web);
        await until(() => said().length, 'the server knows', 15_000);
        await wait(4500);
        assert.equal(await calm(p), false);
        assert.ok((await light(p)).mean > 40, 'its picture under the veil');
        await p.close();
      });
    });
  }

  test('where nothing may move the calm look is still; a dark video that plays is left alone', { timeout: 90_000 }, async () => {
    await run(undefined, async ({ web, save }) => {
      const p = await show(web, { query: '&lite=1' });
      await until(() => calm(p), 'the calm look', 15_000);
      assert.equal(await p.eval('getComputedStyle(document.querySelector(".amb-video__calm"), "::after").animationName'), 'none');
      assert.deepEqual(said(), [], 'it was not tried');
      await p.close();
      await save((c) => { Object.assign(c.screens[0].background.ambientVideo, { file: 'luces.mp4', dim: 0.9 }); });
      const q = await show(web);
      await until(() => q.eval('!!document.querySelector(".amb-video__pic.is-on video")'), 'it plays', 20_000);
      await wait(5000);
      assert.equal(await calm(q), false);
      assert.deepEqual(said(), []);
      await q.close();
    });
  });

  test('a server that does not answer or a video that is gone is no problem of the screen, and it still gets the calm look', { timeout: 90_000 }, async () => {
    await run((s) => { s.background.ambientVideo.file = 'luces.mp4'; }, async ({ web, net }) => {
      net.down = true;
      const p = await show(web);
      await until(() => calm(p), 'the calm look', 15_000);
      await wait(4000);
      assert.deepEqual(said(), []);
      net.down = false;
      fs.rmSync(path.join(store.paths.videos, 'luces.mp4'));
      await p.eval('window.dispatchEvent(new Event("marco:videos")); 0');
      await wait(3000);
      assert.deepEqual(said(), []);
      assert.equal(await calm(p), true);
      await p.close();
    });
  });

  test('a TV that plays it and never gives the page a picture: it says so; one that reads black does not', { timeout: 90_000 }, async () => {
    for (const [fill, expected] of [[false, [['luces.mp4', 'ambient', 'unseen']]], [true, []]]) {
      await run((s) => { s.background.ambientVideo.file = 'luces.mp4'; }, async ({ web }) => {
        const p = await show(web, { script: tv(fill) });
        await until(() => p.eval('document.querySelector(".amb-video video")?.currentTime > 0.5'), 'it plays', 20_000);
        if (expected.length) await until(() => said().length, 'the server knows', 15_000);
        else await wait(7000);
        assert.deepEqual(said(), expected);
        assert.equal(await calm(p), !!expected.length);
        await p.close();
      });
    }
  });

  test('the Videos layout says that this screen cannot play them, also with their sound; not when the server is away', { timeout: 120_000 }, async () => {
    const layout = (files) => (s) => {
      s.layout.preset = 'video';
      s.video = { source: 'local', files };
    };
    const note = (p) => p.eval('(() => { const n = document.querySelector(".vp-note"); return n && !n.hidden ? n.textContent : ""; })()');
    await run(layout(['iphone.mp4', 'iphone-sound.mp4']), async ({ web }) => {
      const p = await show(web);
      await until(async () => /^Esta pantalla no puede reproducir estos vídeos\..*H\.264/.test(await note(p)), 'the note', 20_000);
      await until(() => said().length === 2, 'the server knows', 5000);
      assert.deepEqual(said().sort(), [['iphone-sound.mp4', 'videos', 'format'], ['iphone.mp4', 'videos', 'format']]);
      await p.close();
    });
    await run(layout(['luces.mp4']), async ({ web, net }) => {
      net.down = true;
      const p = await show(web);
      await until(async () => /Se vuelve a intentar/.test(await note(p)), 'the note', 20_000);
      await wait(3000);
      assert.match(await note(p), /Se vuelve a intentar/);
      assert.deepEqual(said(), []);
      await p.close();
    });
  });

  test('what is gone is forgotten: a playlist without it, also after its player was taken off; the photos, once their lists say all there is', { timeout: 90_000 }, async () => {
    await run((s) => {
      s.layout.preset = 'video';
      s.video = { source: 'local', files: [] };
      s.background.ambient = 'none';
      delete s.background.ambientVideo;
    }, async ({ web, save, net }) => {
      await save((c) => { c.screens[0].video.files = ['iphone.mp4', 'iphone-sound.mp4']; });
      const p = await show(web);
      await until(() => net.last.length === 2, 'both told', 20_000);
      await save((c) => { c.screens[0].layout.preset = 'bigCalendar'; });
      await until(() => p.eval('!document.querySelector(".vp")'), 'no player', 10_000);
      fs.rmSync(path.join(store.paths.videos, 'iphone.mp4'));
      await save((c) => { c.screens[0].layout.preset = 'video'; });
      await until(() => net.last.join() === 'iphone-sound.mp4', 'only the one that is left', 10_000);
      const names = await p.eval(`(async () => {
        const m = await import('/display/videoProblems.ts');
        const now = () => m.videoProblems().filter((x) => x.where === 'photos').map((x) => x.name).join();
        const id = m.screenNow(), out = [];
        m.videosNow(id, 'photos', '', ['a', 'b', 'c'], false);
        m.videosNow(id, 'photos', 'card', ['z'], true);
        for (const n of ['a', 'b', 'c', 'z']) m.videoUnseen('/media/immich-video/' + n, 'photos', n);
        out.push(now());
        m.videosNow(id, 'photos', '', ['b', 'c', 'd'], false);
        out.push(now());
        m.videoUnseen('/media/immich-video/d', 'photos', 'd');
        out.push(now());
        m.videosNow(id, 'photos', '', ['c'], true);
        out.push(now());
        return out;
      })()`);
      // (three places are free next to the one of the Videos layout)
      assert.deepEqual(names, ['a,b,c', 'a,b,c', 'b,c,d', 'c']);
      await p.close();
    });
  });

  test('a hidden page does not wait for the calm look: back with a video that starts anew, it comes only after its own wait', { timeout: 60_000 }, async () => {
    await run((s) => { Object.assign(s.background.ambientVideo, { file: 'luces.mp4', repeat: 'boomerang' }); }, async ({ web }) => {
      const p = await show(web);
      await until(() => p.eval('!!document.querySelector(".amb-video__pic.is-on video")'), 'it plays', 20_000);
      const hide = (on) => p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${on} }); document.dispatchEvent(new Event('visibilitychange')); 0`);
      await p.eval(`window.__calm = 0; new MutationObserver(() => { if (document.querySelector('.amb-video__calm')) window.__calm++; }).observe(document.querySelector('.amb-video'), { childList: true }); 0`);
      await hide(true);
      await until(() => p.eval('!document.querySelector(".amb-video video")'), 'it cannot wait');
      await wait(6000);
      assert.equal(await calm(p), false, 'not while nobody sees it');
      await hide(false);
      await until(() => p.eval('!!document.querySelector(".amb-video__pic.is-on video")'), 'it plays again', 10_000);
      await wait(1000);
      assert.equal(await p.eval('window.__calm'), 0);
      await p.close();
    });
  });

  test('the admin believes only its own preview: not another frame of the page, no odd entries, no long list', { timeout: 90_000 }, async () => {
    await run((s) => { s.background.ambientVideo.file = 'luces.mp4'; }, async ({ web }) => {
      const p = await browser.page(`${web.url}/admin/`, { width: 1440, height: 1000 });
      await p.eval(`(async () => { localStorage.setItem('calendar-admin.lang', 'es'); await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) }); location.hash = '#/background'; setTimeout(() => location.reload(), 50); })()`).catch(() => undefined);
      await wait(300);
      await until(() => p.eval(`!!document.querySelector('#bg-ambient') && !!document.querySelector('.preview__frame iframe')?.contentDocument?.querySelector('#app:not(.booting)')`).catch(() => false), 'the page and its preview', 30_000);
      await wait(1000);
      const said = () => p.eval(`document.querySelectorAll('#bg-ambient .callout').length`);
      const before = await said();
      const good = `{ screenId: 's_main', name: 'luces.mp4', where: 'ambient', why: 'format' }`;
      // what a page in a web widget could do: a sandboxed frame, and one of this very origin
      await p.eval(`(async () => {
        const text = "parent.postMessage({ type: 'marco:video-problems', problems: [${good}] }, '*')".replace(/'/g, "\\'");
        for (const attr of ['sandbox="allow-scripts"', '']) {
          const box = document.body.appendChild(document.createElement('div'));
          box.innerHTML = '<iframe ' + attr + '></iframe>';
          const f = box.firstChild;
          const loaded = new Promise((r) => { f.onload = r; });
          f.srcdoc = '<script>' + text.replace(/\\'/g, "'") + '<' + '/script>';
          await loaded;
        }
      })()`);
      await wait(400);
      assert.equal(await said(), before, 'another frame');
      const preview = (list) => p.eval(`document.querySelector('.preview__frame iframe').contentWindow.eval("parent.postMessage({ type: 'marco:video-problems', problems: " + ${JSON.stringify(list)} + " }, '*')"); 0`);
      const four = `...Array.from({ length: 4 }, (_, i) => ({ screenId: 's_main', name: 'v' + i + '.mp4', where: 'videos', why: 'format' }))`;
      await preview(`[${four}, ${good}]`);
      await wait(400);
      assert.equal(await said(), before, 'the fifth');
      await preview(`[null, 7, { name: 'luces.mp4' }, { name: 'luces.mp4', where: 'ambient', why: 'because' }]`);
      await wait(400);
      assert.equal(await said(), before, 'odd ones');
      await preview(`[null, ${good}]`);
      await until(async () => (await said()) === before + 1, 'its own word counts', 5000);
      await p.close();
    });
  });

  test('the admin: on the device, next to the video and where it is chosen; the preview speaks of this browser; an upload it cannot open', { timeout: 150_000 }, async () => {
    await run(undefined, async ({ web, dir }) => {
      const beat = () => fetch(`${web.url}/api/display/heartbeat`, { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0) Chrome/120.0.0.0 Safari/537.36' }, body: JSON.stringify({ clientId: 'portatil-01', screen: '', videoProblems: [{ screenId: store.getConfig().screens[0].id, name: 'luces.mp4', where: 'ambient', why: 'format' }, { screenId: store.getConfig().screens[0].id, name: 'iphone.mp4', where: 'ambient', why: 'format' }] }) });
      // a laptop that was here once, and is gone
      await beat();
      const tvPage = await show(web);
      await until(() => listDisplays().find((d) => d.connected)?.videoProblems.length, 'the server knows', 20_000);
      const p = await browser.page(`${web.url}/admin/`, { width: 1440, height: 1000 });
      const go = async (route, ready) => {
        await p.eval(`(async () => { localStorage.setItem('calendar-admin.lang', 'es'); await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) }); location.hash = '#/${route}'; setTimeout(() => location.reload(), 50); })()`).catch(() => undefined);
        await wait(300);
        await until(() => p.eval(ready).catch(() => false), route, 25_000);
      };
      const has = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].some((x) => x.textContent.includes(${JSON.stringify(text)}))`;
      const name = store.getConfig().screens[0].name;
      await go('displays', has('.disp', 'No puede reproducir el vídeo iphone.mp4. Prueba con un MP4 (H.264) a 1080p y 30 fps.'));
      await go('videos', has('.video-row', `No se puede reproducir en ${name}.`));
      assert.equal(await p.eval('document.querySelectorAll(".video-warn").length'), 1, 'only next to that one');
      // two that are there: which of them
      const second = await show(web, { query: '&client=segunda-tv-01' });
      await p.send('Page.bringToFront');
      await until(() => p.eval(`/en ${name} \\(Chrome \\d+ · Linux[^)]*\\)\\./.test(document.querySelector('.video-warn').textContent)`), 'the device too', 20_000);
      await second.close();
      await until(() => p.eval(has('.video-warn', `en ${name}.`)), 'one again', 20_000);

      const { root } = await p.send('DOM.getDocument');
      const { nodeId } = await p.send('DOM.querySelector', { nodeId: root.nodeId, selector: 'input[type=file]' });
      const file = path.join(dir, 'movil.mp4');
      fs.writeFileSync(file, CLIPS['iphone-sound.mp4']);
      await p.send('DOM.setFileInputFiles', { nodeId, files: [file] });
      await until(() => p.eval(has('.uq--done .uq__note', 'Este navegador no puede abrir el vídeo')), 'said next to the upload', 25_000);
      assert.equal(fs.existsSync(path.join(store.paths.videos, 'movil.mp4')), true, 'it is there all the same');

      await go('background', has('#bg-ambient .video-warn', name));
      await until(() => p.eval(has('#bg-ambient .callout', 'Este navegador no puede mostrar el vídeo. Puede que las pantallas sí.')), 'what the preview could not show', 20_000);
      await p.eval(`[...document.querySelectorAll('#bg-ambient .video-pick__item')].find((x) => x.textContent.includes('luces.mp4')).click()`);
      await until(() => p.eval(`!${has('#bg-ambient .video-warn, #bg-ambient .callout', 'pantalla')} && !document.querySelector('#bg-ambient .video-warn')`), 'nothing next to a good one', 5000);
      assert.equal(listDisplays().filter((d) => d.connected).length, 1, 'the preview is no device');
      await p.close();
      await tvPage.close();
    });
  });
});
