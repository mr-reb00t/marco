// Live Photos and videos in headless Chrome, on the real app with a fake Immich. The still has a red mark and its clip a
// blue one in the same place, so a screenshot says which of the two shows and whether they lie exactly one over the other.
// Skipped without a browser. (fixtures/clips: 1.5 s, upright 1.5 s and 13 s of H.264, 1.5 s of HEVC, and 4 s of
// lights that drift, whose end is far from their beginning.)
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as store from '../store.js';
import * as immich from '../immich.js';
import { listDisplays } from '../displays.js';
import { albumId, asset, assetId, fakeImmich } from './fakeImmich.js';
import { findChrome, launchChrome, startWeb } from './browser.js';
import { until, wait, withApp } from './sourcesServer.js';

const clip = (n) => fs.readFileSync(new URL(`./fixtures/clips/${n}.mp4`, import.meta.url));
const CLIPS = { short: clip('short'), 'short-p': clip('short-p'), long: clip('long'), drift: clip('drift'), hevc: clip('hevc') };
// the same lights with 3 MB behind them that no picture needs (a `free` box), so what is read again shows
const PAD = Buffer.alloc(3 * 1024 * 1024);
PAD.writeUInt32BE(PAD.length, 0);
PAD.write('free', 4, 'latin1');
CLIPS.heavy = Buffer.concat([CLIPS.drift, PAD]);
const still = (w, h) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#808080"/><rect x="${w * 0.55}" y="${h * 0.4}" width="${w * 0.1}" height="${w * 0.1}" fill="#ff0000"/></svg>`)).jpeg({ quality: 95 }).toBuffer();
const live = (n) => asset(n, { livePhotoVideoId: assetId(100 + n) });
const video = (n) => asset(n, { type: 'VIDEO', duration: '0:00:13.000000' });

/** Where the red and the blue mark are in a screenshot, their widths, and the darkest a tenth of the picture gets. */
async function marks(p) {
  const { data, info } = await sharp(await p.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const seen = { red: [], blue: [] };
  for (let i = 0, n = 0; i < data.length; i += 3, n++) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    if (r > 110 && g < 70 && b < 70) seen.red.push(n);
    else if (b > 110 && r < 70 && g < 70) seen.blue.push(n);
  }
  const box = (l) => {
    if (l.length < 200) return null;
    const xs = l.map((n) => n % info.width).sort((a, b) => a - b), ys = l.map((n) => Math.floor(n / info.width)).sort((a, b) => a - b);
    const at = (a, q) => a[Math.floor((a.length - 1) * q)];
    return [at(xs, 0.02), at(ys, 0.02), at(xs, 0.98), at(ys, 0.98)];
  };
  const mid = data.subarray((Math.floor(info.height * 0.75) * info.width + Math.floor(info.width * 0.5)) * 3).subarray(0, 3);
  return { red: box(seen.red), blue: box(seen.blue), light: Math.max(...mid) };
}

const chrome = findChrome();
describe('photos that move', { skip: !chrome && 'no Chrome' }, () => {
  let browser;
  before(async () => { browser = await launchChrome(chrome, { gl: true }); });
  after(async () => { await browser?.close(); });

  /** The display with an album of `assets`; `videos`: asset number → name of a clip (missing: 404). */
  async function show({ assets, videos = {}, wait: late = 0, folder = null, clips, bg = {}, screen = () => {}, upright = false, query = '', size = { width: 1280, height: 720 }, most = 1 }, fn) {
    const picture = await still(...(upright ? [600, 800] : [800, 600]));
    const asked = [];
    const sent = { bytes: 0 };
    const im = await fakeImmich({
      albums: [{ id: albumId(1), albumName: 'A', assets }],
      thumb: (req, res) => { res.writeHead(200, { 'content-type': 'image/jpeg' }).end(picture); return true; },
      video: (req, res, id) => {
        const n = Number.parseInt(id.slice(-12), 16);
        const body = CLIPS[videos[n]];
        const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '');
        // (`0-0`: the page only looks whether it is there)
        if (!m || (m[1] === '0' && m[2] !== '0')) asked.push({ n, at: Date.now() });
        if (!body) { res.writeHead(404).end(); return true; }
        const from = m ? Number(m[1]) : 0, to = m?.[2] ? Math.min(Number(m[2]), body.length - 1) : body.length - 1;
        res.writeHead(m ? 206 : 200, { 'content-type': 'video/mp4', 'content-length': to - from + 1, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${from}-${to}/${body.length}` } : {}) });
        sent.bytes += to - from + 1;
        setTimeout(() => res.end(body.subarray(from, to + 1)), late);
        return true;
      },
    });
    let web;
    try {
      await withApp(async (app) => {
        immich._reset();
        store.updateSecrets((s) => { s.immich = { apiKey: 'test-key-0123456789', origin: store.getConfig().immich.url }; });
        if (folder) {
          fs.mkdirSync(path.join(app.dir, 'nas'));
          for (const [name, body] of Object.entries(folder)) fs.writeFileSync(path.join(app.dir, 'nas', name), body);
          await app.save((c) => {
            c.photoFolders = [{ id: 'pf_nas01', name: 'NAS', type: 'local', path: path.join(app.dir, 'nas') }];
            Object.assign(c.screens[0].background, { source: 'folder', folders: [{ id: 'pf_nas01', sub: '' }] });
          });
          await until(async () => (await app.admin('GET', '/api/admin/photo-folders')).json.folders[0].scannedAt);
        }
        web = await startWeb({ api: app.base });
        const p = await browser.page(`${web.url}/?lang=en${query}`, size);
        try {
          // never more than one video on the page (two only while one that repeats with a fade nears its end)
          await p.eval('window.__most = window.__longest = 0; window.__played = new Set(); setInterval(() => { const v = [...document.querySelectorAll("video")]; window.__most = Math.max(window.__most, v.length); for (const x of v) { window.__longest = Math.max(window.__longest, x.currentTime); if (x.currentTime > 0) window.__played.add(x); } }, 20); 0');
          await fn({ p, asked, sent, ...app });
          assert.ok((await p.eval('window.__most')) <= most);
        } finally { await p.close(); }
      }, {
        mut: (c) => {
          c.security.displayAccess = 'open';
          c.immich = { enabled: true, url: im.url, insecureTls: false };
          const s = c.screens[0];
          s.layout.preset = 'photoFrame';
          Object.assign(s.background, { source: 'immich', order: 'name', immich: { albumIds: [albumId(1)], favoritesOnly: false }, intervalSec: 3600, transition: 'webgl', ambient: 'none', weatherFx: 'off', brightness: 1, clips, ...bg });
          screen(s);
        },
      });
    } finally {
      immich._reset();
      await web?.close();
      await im.stop();
    }
  }
  /**
   * The picture for `ms`: how much it changes from one frame of the browser to the next, for each frame of the video that
   * went by between them (0..255), and the darkest it gets.
   */
  async function watch(p, ms) {
    const frames = [];
    const off = p.on((e) => {
      if (e.method !== 'Page.screencastFrame') return;
      frames.push({ at: e.params.metadata.timestamp, jpeg: Buffer.from(e.params.data, 'base64') });
      p.send('Page.screencastFrameAck', { sessionId: e.params.sessionId }).catch(() => undefined);
    });
    await p.send('Page.startScreencast', { format: 'jpeg', quality: 90, maxWidth: 640, maxHeight: 640 });
    await wait(ms);
    await p.send('Page.stopScreencast');
    off();
    const changes = [];
    let before = null, dark = 255;
    for (const { at, jpeg } of frames) {
      const px = await sharp(jpeg).resize(160, 90, { fit: 'fill' }).greyscale().raw().toBuffer();
      let sum = 0, light = 0;
      for (let i = 0; i < px.length; i++) {
        light += px[i];
        if (before) sum += Math.abs(px[i] - before.px[i]);
      }
      if (before) changes.push(sum / px.length / Math.max(1, (at - before.at) * 15));
      dark = Math.min(dark, light / px.length);
      before = { px, at };
    }
    changes.sort((a, b) => a - b);
    return { usual: changes[Math.floor(changes.length * 0.75)], largest: changes.at(-1), dark, frames: frames.length };
  }
  const area = ([x0, y0, x1, y1]) => (x1 - x0) * (y1 - y0);
  const playing = (p) => p.eval('!!document.querySelector(".ph-clip.is-on video")');
  const none = (p) => p.eval('!document.querySelector(".ph-clip")');

  for (const [name, o] of [
    ['WebGL, cropped', { size: { width: 1280, height: 720 } }],
    ['WebGL, upright photo over its blurred copy', { upright: true, bg: { portraitFit: 'auto' } }],
    ['WebGL, whole with bands', { bg: { cover: false } }],
    ['crossfade, cropped on an upright screen', { bg: { transition: 'fade', portraitFit: 'crop' }, size: { width: 720, height: 1280 } }],
  ]) {
    test(`a Live Photo moves once in the very place of its still, and the still is back: ${name}`, { timeout: 90_000 }, async () => {
      await show({ assets: [live(1)], videos: { 101: o.upright ? 'short-p' : 'short' }, clips: { live: 'once' }, ...o }, async ({ p }) => {
        await until(async () => (await marks(p)).red, 'the still', 20_000);
        const lights = [];
        let during = null;
        await until(async () => {
          const m = await marks(p);
          lights.push(m.light);
          // the widest there is while it shows: in the middle of its fade the edges of the mark do not count as blue yet
          if (m.blue && !m.red && (!during || area(m.blue) > area(during))) during = m.blue;
          return during && (await none(p));
        }, 'the clip, and that it is gone', 30_000);
        // where the still rests, measured when nothing moves any more: two pictures alike
        let still = null;
        await until(async () => {
          const m = await marks(p);
          const same = m.red && !m.blue && still?.join() === m.red.join();
          still = m.blue ? null : m.red;
          return same;
        }, 'the still again', 10_000);
        // (the colour of a video has half its resolution, and Chrome smooths it in one of two ways: up to 5 px at this size)
        assert.ok(still.every((v, i) => Math.abs(v - during[i]) <= 6), `still ${still}, clip ${during}`);
        assert.ok(Math.min(...lights.slice(-6)) > 60, `never black: ${lights}`);
        await wait(2500);
        assert.equal(await none(p), true, 'once');
        // (what moved, not what was downloaded. Two on a slow machine: the photo is put there again when WebGL is ready, and
        // its clip had begun by then)
        assert.ok((await p.eval('window.__played.size')) <= 2);
      });
    });
  }

  test('what cannot play leaves the still: a clip that is gone, HEVC; lite mode and less motion ask for none; night stops one', { timeout: 120_000 }, async () => {
    await show({ assets: [live(1)], videos: {}, clips: { live: 'loop' } }, async ({ p, asked }) => {
      await until(() => asked.length, 'the clip is asked for', 20_000);
      await until(() => none(p));
      await until(async () => (await marks(p)).red, 'the still');
    });
    for (const o of [{ query: '&lite=1' }, { screen: (s) => { s.screen.lessMotion = true; } }]) {
      await show({ assets: [live(1)], videos: { 101: 'short' }, clips: { live: 'loop' }, ...o }, async ({ p, asked }) => {
        await until(async () => (await marks(p)).red, 'the still', 20_000);
        await wait(4000);
        assert.deepEqual(asked, []);
      });
    }
    await show({ assets: [live(1)], videos: { 101: 'short' }, clips: { live: 'loop' } }, async ({ p }) => {
      await until(() => playing(p), 'it plays', 20_000);
      await wait(3500);
      assert.equal(await playing(p), true, 'again and again');
      await p.eval('document.documentElement.classList.add("night"); 0');
      await until(() => none(p), 'stopped at night');
    });
  });

  test('only videos: each to its end or its limit, then the next; one that cannot play shows its still for a while', { timeout: 120_000 }, async () => {
    await show({ assets: [video(1), video(2), video(3)], videos: { 1: 'short', 2: 'hevc', 3: 'long' }, clips: { videos: 'only', maxSec: 10 }, bg: { intervalSec: 10 } }, async ({ p, asked }) => {
      await until(() => asked.some((x) => x.n === 2), 'the second after the first ended, not after the interval', 12_000);
      const plays = await p.eval('!!document.createElement("video").canPlayType(\'video/mp4; codecs="hvc1.1.6.L93.B0"\')');
      await until(() => asked.some((x) => x.n === 3), 'the third', 25_000);
      const [, second, third] = [1, 2, 3].map((n) => asked.find((x) => x.n === n).at);
      if (!plays) assert.ok(third - second > 8000, `the still stayed ${third - second} ms`);
      // (Chrome plays the first again from its memory: the second is the one asked for again)
      await until(() => asked.filter((x) => x.n === 2)[1], 'and round again', 30_000);
      const longest = await p.eval('window.__longest');
      assert.ok(longest > 9.8 && longest < 11.5, `cut at its limit: ${longest} s of 13`);
      assert.ok((await marks(p)).light > 60);
      // the admin is told of the one that cannot play, by the name it has in Immich
      if (!plays) assert.deepEqual(listDisplays()[0].videoProblems.map((x) => [x.name, x.title, x.where, x.why]), [[assetId(2), asset(2).originalFileName, 'photos', 'format']]);
    });
  });

  // the measure first: a plain restart is a jump, many times the usual change
  for (const [name, repeat, { light = false, videos = 1, usual, back = false }] of [
    ['at once: the jump is seen', 'cut', { usual: false }],
    ['a short fade over an end that goes on moving', 'fade', { videos: 2, usual: true }],
    ['a long fade', 'fadeLong', { videos: 2, usual: true }],
    ['a short fade over a picture of the end, on a light device', 'fade', { light: true, usual: true }],
    ['forwards and backwards, with one video', 'boomerang', { usual: true, back: true }],
    ['forwards and backwards on a light device: a short fade', 'boomerang', { light: true, usual: true }],
  ]) {
    test(`the only video repeats and never stops: ${name}`, { timeout: 90_000 }, async () => {
      await show({ assets: [video(1)], videos: { 1: 'drift' }, clips: { videos: 'only', repeat }, bg: { intervalSec: 10 }, most: videos }, async ({ p }) => {
        if (light) {
          await p.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (X11; Linux armv7l) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36', platform: 'Linux armv7l' });
          await p.eval('location.reload()').catch(() => undefined);
          await wait(1500);
          await until(() => p.eval('window.__most = 0; !!document.querySelector(".ph-clip")').catch(() => false), 'the page again', 20_000);
          await p.eval('setInterval(() => { window.__most = Math.max(window.__most, document.querySelectorAll("video").length); }, 20); 0');
        }
        await until(() => playing(p), 'it plays', 20_000);
        await p.eval('window.__clip = document.querySelector(".ph-clip"); window.__drawn = 0; setInterval(() => { const c = __clip.querySelector("canvas"); if (c?.style.opacity === "1") __drawn++; }, 100); 0');
        await wait(800);
        const seen = await watch(p, 13_000);
        assert.ok(seen.frames > 60 && seen.usual > 0.2, `it moves: ${JSON.stringify(seen)}`);
        assert.ok(seen.dark > 40, `never black: ${JSON.stringify(seen)}`);
        if (usual) assert.ok(seen.largest < seen.usual * 5, `no jump: ${JSON.stringify(seen)}`);
        else assert.ok(seen.largest > seen.usual * 6, `a jump: ${JSON.stringify(seen)}`);
        assert.equal(await p.eval('window.__clip.isConnected && window.__clip.classList.contains("is-on")'), true, 'the interval went by and it is still the same');
        assert.equal(await p.eval('window.__most'), videos);
        // (4 s forwards, 4 s of frames drawn backwards; the picture of an end is there for a moment only)
        const drawn = await p.eval('window.__drawn');
        assert.equal(drawn > 25, back, `drawn backwards: ${drawn}`);
      });
    });
  }

  test('a video that repeats is not downloaded again: no byte after its second round, whatever the way', { timeout: 150_000 }, async () => {
    for (const repeat of ['cut', 'fade', 'fadeLong', 'boomerang']) {
      await show({ assets: [video(1)], videos: { 1: 'heavy' }, clips: { videos: 'only', repeat }, most: 2 }, async ({ p, sent }) => {
        await until(() => playing(p), 'it plays', 20_000);
        await wait(9000);
        const before = sent.bytes;
        assert.ok(before >= CLIPS.heavy.length && before < CLIPS.heavy.length * 3, `${repeat}: ${before} bytes at first`);
        await wait(9000);
        assert.equal(await playing(p), true);
        assert.equal(sent.bytes - before, 0, `${repeat}: read again`);
      });
    }
  });

  test('a second <video> that fails is not made again and again: the video goes on with one', { timeout: 60_000 }, async () => {
    await show({ assets: [video(1)], videos: { 1: 'drift' }, clips: { videos: 'only', repeat: 'fade' }, most: 2 }, async ({ p, asked }) => {
      // one made while another plays asks for a video that is not there
      await p.send('Page.addScriptToEvaluateOnNewDocument', { source: `{ const d = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'src'); window.__made = 0; window.__most = 0; Object.defineProperty(HTMLMediaElement.prototype, 'src', { ...d, set(v) { const second = !!document.querySelector('.ph-clip video'); if (second) window.__made++; d.set.call(this, second ? v.replace('${assetId(1)}', '${assetId(9)}') : v); } }); }` });
      await p.eval('location.reload()').catch(() => undefined);
      await until(() => p.eval('window.__made > 0').catch(() => false), 'the second one', 25_000);
      const from = asked.length;
      await wait(9000);
      assert.equal(await p.eval('window.__made'), 1, 'one try');
      assert.ok(asked.length - from <= 1, `${asked.length - from} requests in two rounds`);
      assert.equal(await playing(p), true);
      assert.ok((await p.eval('document.querySelector(".ph-clip video").currentTime')) > 0);
    });
  });

  test('several videos that repeat: each until the interval is over and it gets to its end; the longest time is what repeats', { timeout: 120_000 }, async () => {
    await show({ assets: [video(1), video(2)], videos: { 1: 'drift', 2: 'long' }, clips: { videos: 'only', repeat: 'cut', maxSec: 10 }, bg: { intervalSec: 10 } }, async ({ p, asked }) => {
      await until(() => playing(p), 'the first', 20_000);
      const from = Date.now();
      await until(() => asked.some((x) => x.n === 2), 'the second', 25_000);
      const stayed = asked.find((x) => x.n === 2).at - from;
      assert.ok(stayed > 7000 && stayed < 14_500, `three times 4 s: ${stayed} ms`);
      await until(async () => (await p.eval('window.__longest')) > 9.5, 'the second to its limit', 25_000);
      await wait(2500);
      const longest = await p.eval('window.__longest');
      assert.ok(longest < 11.5, `cut at its limit: ${longest} s of 13`);
    });
  });

  test('a video that repeats stops on a hidden page, at night and in private mode, and is back by itself after the first two', { timeout: 120_000 }, async () => {
    await show({ assets: [video(1)], videos: { 1: 'short' }, clips: { videos: 'only', repeat: 'fade' }, most: 2 }, async ({ p, admin }) => {
      await until(() => playing(p), 'it plays', 20_000);
      // (1.5 s: the shortest of fades, again and again)
      const seen = await watch(p, 5000);
      assert.ok(seen.dark > 60, `never black: ${JSON.stringify(seen)}`);
      const videos = () => p.eval('document.querySelectorAll("video").length');
      const hide = (on) => p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${on} }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => '${on ? 'hidden' : 'visible'}' }); document.dispatchEvent(new Event('visibilitychange')); 0`);
      for (const [what, set] of [['a hidden page', hide], ['the night', (on) => p.eval(`document.documentElement.classList.toggle('night', ${on}); 0`)]]) {
        await set(true);
        await until(async () => !(await videos()), `${what} stops it`);
        await wait(700);
        assert.equal(await videos(), 0);
        await set(false);
        await until(() => playing(p), `it is back after ${what}`, 5000);
      }
      await admin('POST', '/api/admin/privacy', { mode: 'on' });
      await until(async () => !(await videos()), 'private mode stops it', 10_000);
      await wait(1500);
      assert.equal(await videos(), 0);
    });
  });

  test('a folder: a video without a picture starts from its own first frame, a Live Photo moves; HEVC alone never leaves it empty', { timeout: 120_000 }, async () => {
    const files = { '1.mp4': CLIPS.short, '2.jpg': await still(800, 600), '2.mov': CLIPS.short };
    await show({ assets: [], folder: files, clips: { videos: 'also', live: 'once' } }, async ({ p }) => {
      await until(async () => { const m = await marks(p); return m.blue && !(await playing(p)); }, 'its first frame, before it plays', 20_000);
      await until(() => playing(p), 'the video', 10_000);
      await until(async () => (await marks(p)).red, 'then the photo', 15_000);
      await until(() => playing(p), 'which moves', 10_000);
      await until(async () => (await none(p)) && (await marks(p)).red, 'and is back');
    });
    await show({ assets: [], folder: { '1.mov': CLIPS.hevc, '2.mov': CLIPS.hevc, '3.mov': CLIPS.hevc, 'foto.jpg': await still(800, 600) }, clips: { videos: 'only' } }, async ({ p }) => {
      if (await p.eval('!!document.createElement("video").canPlayType(\'video/mp4; codecs="hvc1.1.6.L93.B0"\')')) return;
      await until(async () => (await marks(p)).red, 'the photos, as no video opens', 40_000);
      await until(() => listDisplays()[0]?.videoProblems.length === 3, 'the server knows which', 5000);
      assert.deepEqual(listDisplays()[0].videoProblems.map((x) => x.title).sort(), ['1.mov', '2.mov', '3.mov']);
    });
  });

  test('a server that is away for a while does not turn the videos off', { timeout: 120_000 }, async () => {
    // (no photo among them: each failed video is the next one tried)
    const files = Object.fromEntries([1, 2, 3, 4].map((n) => [`${n}.mp4`, CLIPS.short]));
    await show({ assets: [], folder: files, clips: { videos: 'only' }, bg: { intervalSec: 10 } }, async ({ p }) => {
      await p.send('Network.enable');
      await p.send('Network.setBlockedURLs', { urls: ['*/media/folder-clips/*'] });
      const from = p.events.length;
      const asks = () => p.events.slice(from).filter((e) => e.method === 'Network.requestWillBeSent').map((e) => e.params.request.url);
      await p.eval('location.reload()').catch(() => undefined);
      const failed = () => new Set(p.events.slice(from).filter((e) => e.method === 'Network.loadingFailed' && e.params.type === 'Media').map((e) => e.params.requestId)).size;
      await until(() => failed() >= 3, 'three videos that did not come', 60_000);
      await wait(1500);
      assert.deepEqual(asks().filter((u) => /[?&]stills=1/.test(u)), [], 'videos are still asked for');
      assert.deepEqual(listDisplays()[0].videoProblems, [], 'nor is it the screen that cannot');
      // (what counts the videos went with the reload)
      await p.eval('window.__most = 0');
      await p.send('Network.disable');
      await until(async () => (await marks(p)).blue, 'and one shows once the server is back', 60_000);
    });
  });

  test('a photo card with its own album, and a tap that opens the photo whole with a button to see it again', { timeout: 120_000 }, async () => {
    const card = (s) => {
      s.background.source = 'stock';
      s.background.enabled = false;
      s.layout.preset = 'canvas';
      s.canvas.items = [{ id: 'cv_photo001', kind: 'photo', pos: { zone: 'main', x: 0, y: 0, size: 'custom', w: 18, h: 14 }, props: { photoSource: { mode: 'own', source: 'immich', order: 'name', immich: { albumIds: [albumId(1)], favoritesOnly: false }, clips: { live: 'once' } } } }];
    };
    await show({ assets: [live(1)], videos: { 101: 'short' }, wait: 2000, screen: card }, async ({ p }) => {
      const before = await until(async () => (await marks(p)).red, 'the still', 20_000);
      const during = await until(async () => { const m = await marks(p); return !m.red && m.blue; }, 'the clip', 20_000);
      assert.ok(before.every((v, i) => Math.abs(v - during[i]) <= 3), `still ${before}, clip ${during}`);
    });
    // the only video of a card, which repeats: its interval goes by and it stays
    const own = (s) => {
      card(s);
      const { props } = s.canvas.items[0];
      Object.assign(props, { intervalSec: 10 });
      props.photoSource.clips = { videos: 'only', repeat: 'fade' };
    };
    await show({ assets: [video(1)], videos: { 1: 'drift' }, screen: own, most: 2 }, async ({ p }) => {
      await until(() => playing(p), 'it plays in the card', 20_000);
      await p.eval('window.__clip = document.querySelector(".cv-photo .ph-clip"); 0');
      await wait(12_500);
      assert.equal(await p.eval('window.__clip.isConnected && window.__clip.classList.contains("is-on")'), true);
    });
    await show({ assets: [live(1)], videos: { 101: 'short' }, clips: { live: 'once' }, screen: (s) => { s.screen.touch = true; } }, async ({ p }) => {
      await until(() => playing(p), 'it plays', 20_000);
      await until(() => none(p), 'and ends');
      const tap = async (x, y) => { for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 }); };
      await tap(640, 560);
      await until(() => p.eval('!!document.querySelector("#cal-sheet.show .ph-clip.is-on")'), 'it plays in the open photo');
      const button = 'document.querySelector("#cal-sheet .cs-clip:not([hidden])")';
      await until(() => p.eval(`!!${button}`), 'the button', 8000);
      const [x, y] = await p.eval(`(() => { const r = ${button}.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
      await tap(x, y);
      await until(() => p.eval('!!document.querySelector("#cal-sheet .ph-clip.is-on")'), 'again');
    });
  });
});
