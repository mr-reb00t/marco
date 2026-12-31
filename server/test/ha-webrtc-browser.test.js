// A live Home Assistant camera on a real display page (PR #72): the fake Home Assistant (fakeHa.js) hands the offer to
// a second Chrome page that plays the camera, so real video goes over WebRTC and is seen on the card. Without WebRTC,
// or when no video comes, the card shows the server's live picture; a video that stops goes back to stills. The same
// for the doorbell and motion alerts (#74), and for a live camera inside a Rotativa (#85): open only while it is the card
// on show, shown at once and kept while a motion sensor is on. Skipped without a browser (set CHROME_PATH).
import { test, describe, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { canvasDefaults, defaultCanvas, defaultItemStyle } from '../core/canvasCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { clientCount, closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess, listDisplayLinks, syncDisplayKeys } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { startHomeAssistantLive, stopHomeAssistantLive } from '../haService.js';
import { _resetHaRoutes } from '../routes/ha.js';
import { _setLiveLimits } from '../haCamera.js';
import { _resetDoorbell, runDoorbell } from '../doorbell.js';
import { fakeHa, FAKE_HA_TOKEN } from './fakeHa.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, what, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(100);
  }
}

/** The camera: answers an offer with a 320×180 canvas that changes 15 times a second. */
const CAMERA = `
  window.peers = [];
  const cv = Object.assign(document.createElement('canvas'), { width: 320, height: 180 });
  const g = cv.getContext('2d');
  let n = 0;
  setInterval(() => { g.fillStyle = 'hsl(' + (n++ * 7 % 360) + ' 80% 50%)'; g.fillRect(0, 0, cv.width, cv.height); }, 66);
  window.answer = async (sdp) => {
    const pc = new RTCPeerConnection();
    peers.push(pc);
    await pc.setRemoteDescription({ type: 'offer', sdp });
    const track = cv.captureStream(15).getVideoTracks()[0];
    pc.addTrack(track);
    const done = new Promise((r) => { pc.onicegatheringstatechange = () => pc.iceGatheringState === 'complete' && r(); });
    await pc.setLocalDescription(await pc.createAnswer());
    await done;
    return pc.localDescription.sdp;
  };
  window.add = (c) => peers.at(-1).addIceCandidate(c);
  true`;

const chrome = findChrome();
describe('a live Home Assistant camera over WebRTC', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser, ha, camera, go;
  /** The fake go2rtc: the streams whose still picture is being asked for, and whether they are never answered. */
  const goStills = { open: [], hang: false };
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-rtc-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    ha = await fakeHa({ states: ['garden', 'porch', 'drive'].map((n) => ({ entity_id: `camera.${n}`, state: 'streaming', attributes: { friendly_name: n } }))
      .concat(['hall', 'yard'].map((n) => ({ entity_id: `binary_sensor.${n}`, state: 'off', attributes: { device_class: 'motion' } }))) });
    ha.state.cameraJpeg = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAF0lEQVR42mOMymtiIAUwMZAIRjXQRAMARxYBXP/o5IYAAAAASUVORK5CYII=', 'base64');
    ha.state.cameraEveryMs = 200;
    // a go2rtc whose streams play over WebRTC only (its WebSocket is refused), from the same second page
    go = http.createServer((req, res) => {
      res.setHeader('access-control-allow-origin', '*');
      if (req.url.startsWith('/api/frame.jpeg')) {
        const src = new URL(req.url, 'http://x').searchParams.get('src');
        goStills.open.push(src);
        res.on('close', () => goStills.open.splice(goStills.open.indexOf(src), 1));
        if (!goStills.hang) res.writeHead(200, { 'content-type': 'image/png' }).end(ha.state.cameraJpeg);
        return;
      }
      if (req.method !== 'POST' || !req.url.startsWith('/api/webrtc')) return void res.writeHead(404).end();
      let sdp = '';
      req.on('data', (d) => { sdp += d; });
      req.on('end', async () => res.end(await camera.eval(`window.answer(${JSON.stringify(sdp)})`)));
    });
    await new Promise((r) => go.listen(0, '127.0.0.1', r));
    const c = defaultConfig();
    // (one each: the server remembers for a moment that a camera gave no picture)
    c.cameras = ['go', 'gorot', 'still'].map((n) => ({ id: `cam_${n}`, name: n, type: 'go2rtc', url: `http://127.0.0.1:${go.address().port}`, stream: n, refreshSec: 5 }));
    c.calendar.sources = [];
    c.news.feeds = [];
    c.security.displayAccess = 'private';
    // the browser reaches the server through Vite's proxy, which looks like a relayed request
    c.homeassistant = { ...c.homeassistant, enabled: true, url: ha.url, cameraLanOnly: false };
    c.screens[0].layout.preset = 'canvas';
    c.screens[0].canvas = {
      ...defaultCanvas(), background: 'ambient',
      items: [{ id: 'cv_cam00001', kind: 'ha.camera', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('ha.camera'), entity: 'camera.garden', mode: 'live', everySec: 2 } }],
    };
    // (#85) Rotativas with a live camera, one per screen
    const cam = (extra = {}, props = {}) => ({ id: 'cv_rotcam01', kind: 'ha.camera', props: { ...canvasDefaults('ha.camera'), entity: 'camera.garden', mode: 'live', everySec: 2, ...props }, ...extra });
    const date = (n, extra = {}) => ({ id: `cv_date000${n}`, kind: 'date', props: canvasDefaults('date'), ...extra });
    const on = (n) => ({ src: 'ha', entity: `binary_sensor.${n}`, op: 'eq', value: 'on' });
    const rotator = (slug, cards, props = {}, screen = {}) => {
      const s = structuredClone(c.screens[0]);
      Object.assign(s, { id: `s_${slug}`, slug, name: slug });
      Object.assign(s.screen, screen);
      s.canvas.items = [{ id: 'cv_rot00001', kind: 'rotator', pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle(), props: { ...canvasDefaults('rotator'), everySec: 5, ...props, cards } }];
      c.screens.push(s);
    };
    rotator('turns', [cam(), date(1)]);
    rotator('when', [date(1), date(2), cam({ when: on('hall'), hold: true })]);
    rotator('sensor', [date(1), date(2), cam({ hold: true }, { showWhen: 'binary_sensor.hall' })]);
    rotator('group', [date(1), { id: 'cv_grp00001', kind: 'group', when: on('hall'), hold: true, props: { dir: 'rows', cards: [cam(), date(2)] } }]);
    rotator('two', [date(1), date(2), cam({ when: on('hall'), hold: true }), date(3, { when: on('yard'), hold: true })], {}, { touch: true });
    // a small Rotativa of a group, with the camera in it
    rotator('small', [{ id: 'cv_grp00001', kind: 'group', props: { dir: 'rows', cards: [{ id: 'cv_small001', kind: 'rotator', props: { ...canvasDefaults('rotator'), cards: [date(1), cam({ when: on('hall'), hold: true })] } }, date(2)] } }, date(3)]);
    // a live go2rtc camera, in a Rotativa and on its own
    rotator('gorot', [cam({}, { entity: '', camera: 'cam_gorot' }), date(1)]);
    for (const n of ['go', 'still']) {
      rotator(n, []);
      c.screens.at(-1).canvas.items = [{ ...cam({}, { entity: '', camera: `cam_${n}` }), pos: { zone: 'main', x: 0, y: 0, size: 'l' }, style: defaultItemStyle() }];
    }
    const v = validateConfig(c);
    assert.deepEqual(v.errors ?? [], []);
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(v.value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false, homeassistant: { token: FAKE_HA_TOKEN } }));
    store.initStore(dir);
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    _setLiveLimits();
    setServerVersion('test');
    await ensurePassword();
    syncDisplayKeys();
    startHomeAssistantLive({ timing: { backoffMin: 30, backoffMax: 100, pollMs: 80, failuresBeforePoll: 3, pingMs: 60_000 }, coalesceMs: 50 });
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
    camera = await browser.page('about:blank');
    await camera.eval(CAMERA);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    stopHomeAssistantLive();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    await ha?.close();
    go?.closeAllConnections?.();
    if (go) await new Promise((r) => go.close(r));
    globalThis.fetch = realFetch;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(() => {
    _resetHaRoutes();
    ha.wsLog.length = 0;
    ha.state.webrtc = 'ok';
    ha.state.onWebrtcOffer = async (m, emit) => {
      const answer = await camera.eval(`window.answer(${JSON.stringify(m.offer)})`);
      // (what arrived meanwhile, and what comes after)
      for (const c of ha.wsLog.filter((x) => x.type === 'camera/webrtc/candidate')) await camera.eval(`window.add(${JSON.stringify(c.candidate)})`);
      emit({ type: 'answer', answer });
    };
  });

  const card = (p) => p.eval(`(() => {
    const r = document.querySelector('.cv-item[data-kind="ha.camera"] .cv-ha-cam') || document.querySelector('.cv-ha-cam');
    if (!r) return null;
    const v = r.querySelector('video');
    return { live: r.classList.contains('is-live'), frame: r.classList.contains('has-frame'), video: !!v && !v.hidden, w: v?.videoWidth || 0, t: v?.currentTime || 0 };
  })()`);
  const open = (q = '') => browser.page(`${web.url}/d/${listDisplayLinks()[0].key}?lang=es${q}`, { width: 1280, height: 720 });
  const offers = () => ha.wsLog.filter((m) => m.type === 'camera/webrtc/offer').length;

  for (const [name, q] of [['', ''], [', also in lite mode', '&lite=1']]) {
    test(`the video plays on the card${name}, with a still under it, and never through the server`, async () => {
      const p = await open(q);
      try {
        const c = await until(async () => { const x = await card(p); return x?.live && x.video && x; }, 'the video');
        assert.equal(c.w, 320);
        assert.equal(c.frame, true, 'a still came first');
        await wait(1000);
        assert.ok((await card(p)).t > c.t, 'it moves');
        assert.equal(ha.liveStreams().length, 0, 'no picture stream through the server');
        assert.equal(offers(), 1);
        // the camera goes: no frozen picture, the stills are back
        await camera.eval('peers.at(-1).getSenders().forEach((s) => s.replaceTrack(null)), true');
        await until(async () => { const x = await card(p); return !x.live && !x.video; }, 'back to stills');
        await until(() => ha.wsLog.some((m) => m.type === 'unsubscribe_events'), 'Home Assistant told to stop');
      } finally {
        await p.close();
      }
    });
  }

  test('a camera without WebRTC, or one whose video never starts, shows the live picture of the server', async () => {
    for (const how of ['none', 'error']) {
      ha.wsLog.length = 0;
      ha.state.webrtc = how === 'none' ? 'none' : 'ok';
      ha.state.onWebrtcOffer = (m, emit) => emit({ type: 'error', code: 'webrtc_offer_failed', message: 'no' });
      const p = await open();
      try {
        const c = await until(async () => { const x = await card(p); return x?.live && x; }, `${how}: live`);
        assert.equal(c.video, false);
        assert.equal(ha.liveStreams().length, 1, how);
        assert.equal(offers(), how === 'none' ? 0 : 1);
      } finally {
        await p.close();
      }
      await until(() => !ha.liveStreams().length, 'the picture stream closed');
    }
  });

  test('lite mode without WebRTC: stills, never the picture stream', async () => {
    ha.state.webrtc = 'none';
    const p = await open('&lite=1');
    try {
      await until(async () => (await card(p))?.frame, 'a still');
      await until(() => ha.wsLog.some((m) => m.type === 'camera/webrtc/get_client_config'), 'asked once');
      await wait(1500);
      const c = await card(p);
      assert.deepEqual([c.live, c.video, ha.liveStreams().length], [false, false, 0]);
      assert.equal(ha.wsLog.filter((m) => m.type === 'camera/webrtc/get_client_config').length, 1);
    } finally {
      await p.close();
    }
  });

  // ---- a live camera inside a Rotativa (#85)
  const openAt = async (slug, q = '') => {
    for (const n of ['hall', 'yard']) ha.set(`binary_sensor.${n}`, 'off');
    const p = await browser.page(`${web.url}/d/${listDisplayLinks().find((l) => l.slug === slug).key}?lang=es${q}`, { width: 1280, height: 720 });
    await until(() => p.eval(`!!document.querySelector('.cv-rot-slide.is-on')`), 'the Rotativa');
    return p;
  };
  /** The card on show (its id), and the camera in it. */
  const rot = (p) => p.eval(`(() => {
    const cam = document.querySelector('.cv-ha-cam');
    const v = cam.querySelector('video');
    return { on: document.querySelector('.cv-rot-slide.is-on').dataset.card, frame: cam.classList.contains('has-frame'), live: cam.classList.contains('is-live'), video: !!v && !v.hidden, t: v?.currentTime || 0, w: v?.videoWidth || 0 };
  })()`);
  /** Videos Home Assistant sends now. */
  const playing = () => offers() - ha.wsLog.filter((m) => m.type === 'unsubscribe_events' && ha.wsLog.some((o) => o.type === 'camera/webrtc/offer' && o.id === m.subscription)).length;
  const stills = () => ha.hits.filter((h) => h.url.startsWith('/api/camera_proxy/')).length;

  test('in a Rotativa the video is open only on its turn, over a still, and every turn opens it again at once', { timeout: 90_000 }, async () => {
    const p = await openAt('turns');
    try {
      for (let turn = 1; turn <= 3; turn++) {
        await until(async () => { const x = await rot(p); return x.on === 'cv_rotcam01' && x.video; }, `turn ${turn}: the video`);
        const a = await rot(p);
        assert.deepEqual([a.live, a.frame, a.w, offers(), playing()], [true, true, 320, turn, 1]);
        await until(async () => (await rot(p)).on === 'cv_date0001', `turn ${turn}: the other card`);
        await until(() => playing() === 0, `turn ${turn}: closed`, 2000);
        const b = await rot(p);
        assert.deepEqual([b.live, b.video, b.frame], [false, false, true]);
        // it waits as a card that shows pictures: one every two seconds, no more
        const n = stills();
        await wait(3000);
        assert.ok(stills() - n <= 2, `${stills() - n} pictures in 3 s`);
        assert.equal(playing(), 0);
      }
      assert.equal(ha.liveStreams().length, 0);
    } finally {
      await p.close();
    }
  });

  test('a page that hides closes it too', async () => {
    const p = await openAt('turns');
    const hide = (on) => p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${on} }); document.dispatchEvent(new Event('visibilitychange'))`);
    try {
      await until(async () => (await rot(p)).video, 'the video');
      await hide(true);
      await until(() => playing() === 0, 'closed', 2000);
      await hide(false);
      await until(async () => (await rot(p)).video && playing() === 1, 'the video again', 12_000);
    } finally {
      await p.close();
    }
  });

  for (const slug of ['when', 'sensor', 'group']) {
    test(`motion: the camera at once, live and kept past its turn; no motion: closed, and the others go on (${slug})`, { timeout: 90_000 }, async () => {
      const p = await openAt(slug);
      const card = slug === 'group' ? 'cv_grp00001' : 'cv_rotcam01';
      try {
        await until(() => clientCount() > 0, 'listening');
        await wait(800);
        assert.equal((await rot(p)).on, 'cv_date0001');
        // twice, the second time right after the first
        for (const n of [1, 2]) {
          ha.set('binary_sensor.hall', 'on');
          await until(async () => (await rot(p)).on === card, 'the camera on show', 1500);
          await until(async () => (await rot(p)).video, 'the video', 6000);
          if (n === 1) {
            await wait(6500);
            const a = await rot(p);
            assert.deepEqual([a.on, a.video, playing()], [card, true, 1], 'kept past its five seconds');
          }
          ha.set('binary_sensor.hall', 'off');
          await until(() => playing() === 0, 'closed', 2000);
          assert.match((await rot(p)).on, /cv_date/);
        }
        if (slug === 'group') return;
        // the turns of the other two, without the camera
        const seen = new Set();
        for (let i = 0; i < 26; i++) {
          seen.add((await rot(p)).on);
          await wait(500);
        }
        assert.deepEqual([...seen].sort(), ['cv_date0001', 'cv_date0002']);
        assert.equal(offers(), 2);
      } finally {
        await p.close();
      }
    });
  }

  /** Every set of slides on show since the page began, in order (what a frame could have painted). */
  const RECORD = `(() => {
    window.__shown = [];
    new MutationObserver(() => {
      const s = [...document.querySelectorAll('.cv-rot-slide.is-on')].map((x) => x.dataset.card).join(' ');
      if (s && s !== window.__shown.at(-1)) window.__shown.push(s);
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
  })()`;
  for (const slug of ['when', 'sensor', 'group', 'small']) {
    test(`from the first frame: no motion, never the camera; motion already on, nothing before it (${slug})`, async () => {
      const kept = slug === 'group' ? /cv_grp00001/ : /cv_rotcam01/;
      for (const state of ['off', 'on']) {
        const p = await browser.page('about:blank', { width: 1280, height: 720 });
        try {
          ha.set('binary_sensor.hall', state);
          await wait(200);
          await p.send('Page.addScriptToEvaluateOnNewDocument', { source: RECORD });
          await p.send('Page.navigate', { url: `${web.url}/d/${listDisplayLinks().find((l) => l.slug === slug).key}?lang=es` });
          await until(() => p.eval('!!window.__shown?.length').catch(() => false), 'a card');
          await wait(2500);
          const shown = await p.eval('window.__shown');
          if (state === 'off') assert.ok(shown.length && !shown.some((s) => kept.test(s)), JSON.stringify(shown));
          else assert.ok(kept.test(shown.at(-1)) && !shown.some((s) => /cv_date/.test(s)), JSON.stringify(shown));
        } finally {
          await p.close();
        }
      }
    });
  }

  for (const slug of ['go', 'gorot']) {
    test(`a go2rtc camera whose still picture hangs: the video comes without waiting for it (${slug})`, async () => {
      goStills.hang = true;
      const p = await browser.page(`${web.url}/d/${listDisplayLinks().find((l) => l.slug === slug).key}?lang=es`, { width: 1280, height: 720 });
      const text = () => p.eval(`(() => { const m = document.querySelector('.cv-cam-msg'); return m && !m.hidden ? m.textContent : ''; })()`);
      try {
        await until(async () => (await card(p)) && ((await text()) || (await card(p)).video), 'the card says it waits');
        const c = await until(async () => { const x = await card(p); return x?.video && x; }, 'the video', 9000);
        assert.deepEqual([c.live, c.w, c.frame, goStills.open.includes(slug)], [true, 320, false, true], 'the still is still on its way');
        assert.equal(await text(), '', 'nothing written over the video');
      } finally {
        await p.close();
        goStills.hang = false;
      }
    });
  }

  test('a go2rtc camera: the still that comes meanwhile is under the video', async () => {
    const p = await browser.page(`${web.url}/d/${listDisplayLinks().find((l) => l.slug === 'still').key}?lang=es`, { width: 1280, height: 720 });
    try {
      await until(async () => { const x = await card(p); return x?.video && x.frame; }, 'the video over a still');
      const t = (await card(p)).t;
      await wait(1500);
      const x = await card(p);
      assert.ok(x.live && x.t > t, 'it goes on');
    } finally {
      await p.close();
    }
  });

  test('two cards kept at once take turns between them; a dot goes elsewhere for a while, and then they are back', { timeout: 90_000 }, async () => {
    const p = await openAt('two', '&touchIdle=4000');
    /** The cards on show over `ms`, each time one comes on. */
    const watch = async (ms) => {
      const out = [];
      for (const end = Date.now() + ms; Date.now() < end; await wait(200)) {
        const { on } = await rot(p);
        if (out.at(-1) !== on) out.push(on);
      }
      return out;
    };
    try {
      await until(() => clientCount() > 0, 'listening');
      ha.set('binary_sensor.hall', 'on');
      await until(async () => (await rot(p)).on === 'cv_rotcam01', 'the camera', 2500);
      // the second one too comes on at once
      ha.set('binary_sensor.yard', 'on');
      await until(async () => (await rot(p)).on === 'cv_date0003', 'the other one', 1500);
      const seen = await watch(13_000);
      assert.deepEqual(seen.slice(0, 3), ['cv_date0003', 'cv_rotcam01', 'cv_date0003']);
      // a dot: that card, kept for the touch idle time (4 s here)
      await p.eval(`(() => {
        const d = document.querySelector('.cv-rot-dots > i[data-card="cv_date0002"]');
        const b = d.getBoundingClientRect();
        for (const type of ['pointerdown', 'pointerup']) d.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, clientX: b.left + 2, clientY: b.top + 2 }));
      })()`);
      assert.equal((await rot(p)).on, 'cv_date0002');
      await wait(2500);
      assert.equal((await rot(p)).on, 'cv_date0002');
      await until(async () => /cv_rotcam01|cv_date0003/.test((await rot(p)).on), 'back', 4000);
      // one ends: the other stays; both end: the rest again
      ha.set('binary_sensor.yard', 'off');
      await until(async () => (await rot(p)).on === 'cv_rotcam01', 'the camera alone', 1500);
      assert.deepEqual(await watch(6500), ['cv_rotcam01']);
      ha.set('binary_sensor.hall', 'off');
      await until(async () => /cv_date000[12]/.test((await rot(p)).on), 'the others', 1500);
      assert.equal(playing(), 0);
    } finally {
      await p.close();
    }
  });

  test('a video that never arrives in turns shorter than its wait: the picture stream after a few of them', { timeout: 120_000 }, async () => {
    ha.state.onWebrtcOffer = null; // it takes the offer and never answers
    const p = await openAt('turns');
    try {
      await until(() => ha.liveStreams().length === 1, 'the picture stream', 70_000);
      const x = await rot(p);
      assert.deepEqual([x.on, x.frame, playing()], ['cv_rotcam01', true, 0]);
      const n = offers();
      await until(() => ha.liveStreams().length === 0, 'closed with its turn', 8000);
      await until(() => ha.liveStreams().length === 1, 'open on the next one', 12_000);
      assert.equal(offers(), n, 'no more video asked for');
    } finally {
      await p.close();
    }
  });

  // ---- the doorbell and motion alerts (#74)
  const alert = (camera, kind = 'motion', more = {}) => runDoorbell({ action: 'ring', screenIds: [store.getConfig().screens[0].id], screensGiven: true, seconds: 60, camera, sound: false, kind, ...more });
  const dismiss = () => runDoorbell({ action: 'dismiss', screenIds: [], screensGiven: false });
  const overlay = (p) => p.eval(`(() => {
    const r = document.querySelector('#doorbell');
    const v = r.querySelector('video');
    return { on: r.classList.contains('show'), frame: r.classList.contains('has-frame'), video: !!v && !v.hidden, w: v?.videoWidth || 0, t: v?.currentTime || 0, live: !!r.querySelector('.db-live.on') };
  })()`);
  const offersOf = (camera) => ha.wsLog.filter((m) => m.type === 'camera/webrtc/offer' && m.entity_id === camera).length;
  /** The display, listening, on a screen without cards of its own. */
  const openQuiet = async (q = '') => {
    _resetDoorbell();
    ha.state.cameraDelay = 0;
    const cfg = store.getConfig();
    if (cfg.screens[0].canvas.items.length) store.saveConfig({ ...cfg, screens: [{ ...cfg.screens[0], canvas: { ...cfg.screens[0].canvas, items: [] } }, ...cfg.screens.slice(1)] });
    await until(() => !clientCount(), 'the display before gone');
    const p = await open(q);
    await until(() => clientCount() > 0, 'the display listening');
    return p;
  };

  for (const [name, q] of [['', ''], [', also in lite mode', '&lite=1']]) {
    test(`an alert with a Home Assistant camera plays its video${name}; another camera takes over; both end with the alert`, async () => {
      const p = await openQuiet(q);
      try {
        alert('camera.porch');
        const a = await until(async () => { const x = await overlay(p); return x.on && x.video && x; }, 'the video');
        assert.deepEqual([a.w, a.live], [320, true]);
        await wait(700);
        assert.ok((await overlay(p)).t > a.t, 'it moves');
        // the sensor fires again: the same video goes on
        alert('camera.porch');
        await wait(700);
        assert.equal((await overlay(p)).video, true);
        assert.equal(offersOf('camera.porch'), 1);
        // the other camera
        alert('camera.drive');
        await until(async () => offersOf('camera.drive') === 1 && (await overlay(p)).video, 'the video of the other camera');
        assert.equal(ha.liveStreams().length, 0, 'no picture stream through the server');
        dismiss();
        await until(async () => { const x = await overlay(p); return !x.on && !x.video; }, 'gone');
        await until(() => ha.wsLog.filter((m) => m.type === 'camera/webrtc/offer').every((o) => ha.wsLog.some((m) => m.type === 'unsubscribe_events' && m.subscription === o.id)), 'Home Assistant told to stop both');
      } finally {
        await p.close();
      }
    });
  }

  test('an alert whose camera has no WebRTC, or whose video does not start: the picture stream, at once the next time', async () => {
    for (const [how, camera] of [['none', 'camera.porch'], ['error', 'camera.drive']]) {
      ha.wsLog.length = 0;
      ha.state.webrtc = how === 'none' ? 'none' : 'ok';
      ha.state.onWebrtcOffer = (m, emit) => emit({ type: 'error', code: 'webrtc_offer_failed', message: 'no' });
      const p = await openQuiet();
      try {
        for (let i = 0; i < 2; i++) {
          alert(camera);
          await until(async () => { const x = await overlay(p); return x.on && x.frame && x.live && ha.liveStreams().some((s) => s.id === camera); }, `${how}: the picture stream`);
          // fired again while it plays: the stream goes on
          alert(camera);
          await wait(500);
          assert.equal(ha.liveStreams().length, 1);
          dismiss();
          await until(() => !ha.liveStreams().length, 'closed with the alert');
          await until(async () => !(await overlay(p)).on, 'gone');
        }
        assert.equal(ha.wsLog.filter((m) => m.type === 'camera/webrtc/get_client_config').length, 1, `${how}: asked for WebRTC once`);
      } finally {
        await p.close();
      }
    }
  });

  test('in a window (#85): the still until the video plays, the shape of each, stills again when it stops, and a live ring over it leaves one connection', async () => {
    const win = { view: 'window', corner: 'tl' };
    const shape = (p) => p.eval(`(() => { const d = document.querySelector('#doorbell'); const r = d.getBoundingClientRect(); return { win: d.classList.contains('db-win'), w: r.width, ratio: r.width / r.height, videos: d.querySelectorAll('video').length }; })()`);
    /** The connections of the camera's side that are not closed. */
    const connected = () => camera.eval(`peers.filter((x) => x.connectionState === 'connected').length`);
    const offered = () => ha.wsLog.filter((m) => m.type === 'camera/webrtc/offer');
    const left = () => offered().filter((o) => !ha.wsLog.some((m) => m.type === 'unsubscribe_events' && m.subscription === o.id)).map((o) => o.entity_id);
    const p = await openQuiet();
    // a video of another shape than the stills (16 × 9), that starts when the test says
    await camera.eval('peers.splice(0).forEach((x) => x.close()); cv.width = 180; cv.height = 320; true');
    const answer = ha.state.onWebrtcOffer;
    let go;
    const gate = new Promise((r) => { go = r; });
    ha.state.onWebrtcOffer = async (m, emit) => { await gate; return answer(m, emit); };
    try {
      alert('camera.porch', 'motion', win);
      await until(async () => { const x = await overlay(p); return x.on && x.frame && offered().length === 1; }, 'a still while the video is on its way');
      let s = await shape(p);
      assert.equal((await overlay(p)).video, false);
      assert.ok(s.win && Math.abs(s.ratio - 16 / 9) < 0.02, `the still's shape: ${s.ratio}`);
      go();
      await until(async () => (await overlay(p)).video, 'the video');
      s = await until(async () => { const x = await shape(p); return Math.abs(x.ratio - 9 / 16) < 0.02 && x; }, "the video's shape");
      assert.equal(s.win, true);
      const t = (await overlay(p)).t;
      await wait(700);
      assert.ok((await overlay(p)).t > t, 'it moves');
      if (process.env.MARCO_SHOT_DIR) fs.writeFileSync(path.join(process.env.MARCO_SHOT_DIR, 'display-window-webrtc.png'), await p.screenshot());

      // the camera goes: the stills, in their own shape; then the video again
      await camera.eval('peers.at(-1).getSenders().forEach((x) => x.replaceTrack(null)), true');
      await until(async () => { const x = await overlay(p); return x.on && !x.video && x.frame; }, 'stills again');
      await until(async () => Math.abs((await shape(p)).ratio - 16 / 9) < 0.02, "the still's shape again");
      await until(async () => offered().length === 2 && (await overlay(p)).video, 'the video again');

      // the same camera rings: full screen, and the video goes on
      alert('camera.porch', 'ring');
      await until(async () => !(await shape(p)).win, 'full screen');
      await wait(700);
      assert.equal((await shape(p)).w, 1280);
      assert.deepEqual([(await overlay(p)).video, offered().length], [true, 2]);

      // motion in the window, then a ring with another camera
      dismiss();
      await until(async () => !left().length && !(await overlay(p)).on, 'ended');
      alert('camera.porch', 'motion', win);
      await until(async () => (await overlay(p)).video, 'the motion video');
      alert('camera.drive', 'ring');
      await until(async () => offersOf('camera.drive') === 1 && (await overlay(p)).video, 'the video of the ring');
      s = await shape(p);
      assert.deepEqual([s.win, s.w, s.videos], [false, 1280, 1]);
      await until(() => JSON.stringify(left()) === '["camera.drive"]', 'only the ring is left at Home Assistant');
      await until(async () => (await connected()) === 1, 'and one connection to the camera', 40000);
      dismiss();
      await until(async () => !left().length && !(await overlay(p)).video, 'ended with the alert');
      assert.equal(ha.liveStreams().length, 0);
    } finally {
      go();
      await camera.eval('cv.width = 320; cv.height = 180; true');
      await p.close();
    }
  });

  test('a sensor that fires again and again never stops the still pictures', async () => {
    ha.state.webrtc = 'none';
    const p = await openQuiet('&lite=1');
    const stills = () => ha.hits.filter((h) => h.url.startsWith('/api/camera_proxy/')).length;
    try {
      ha.state.cameraDelay = 400;
      alert('camera.porch');
      await until(async () => (await overlay(p)).frame, 'a still');
      // while a picture is on its way
      for (let i = 0; i < 12; i++) {
        await wait(170);
        alert('camera.porch');
      }
      const n = stills();
      await until(() => stills() >= n + 3, 'more stills', 6000);
      dismiss();
    } finally {
      ha.state.cameraDelay = 0;
      await p.close();
    }
  });
});
