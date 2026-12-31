// Vídeos in a browser (the demo, ?demo=1, plays the committed clip in web/public/demo/): the Vídeos layout plays on
// black, a list goes on to the next video when one ends, the empty state, a Vídeo card of Personalizado, and the
// sound: off always plays muted, on plays with sound at the set volume, and muted after all when the browser refuses
// sound (NotAllowedError).
import { describe, before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const wait = (p, cond, ms = 15000) => p.eval(`new Promise((res) => {
  const t0 = Date.now();
  const tick = () => { let v; try { v = (${cond}); } catch { v = false; } if (v || Date.now() - t0 > ${ms}) res(!!v); else setTimeout(tick, 100); };
  tick();
})`);

// errors of the page itself (not the dev server's websocket, which the tests turn off)
const pageErrors = (p) => p.errors().map((e) => JSON.stringify(e.params).slice(0, 300)).filter((e) => !/\[vite\]|Vite server/.test(e));

const state = (p, sel = '#video-full') => p.eval(`(() => {
  const root = document.querySelector('${sel} .vp');
  if (!root) return null;
  const on = root.querySelector('.vp-video.is-on');
  const note = root.querySelector('.vp-note');
  return { state: root.dataset.state, index: Number(root.dataset.index), fit: root.dataset.fit, videos: root.querySelectorAll('video').length,
    src: on?.getAttribute('src') || '', muted: on?.muted, volume: on?.volume, paused: on?.paused, time: on?.currentTime ?? 0, loop: on?.loop,
    playsInline: on?.playsInline, note: note && !note.hidden ? note.textContent : '' };
})()`);

describe('Vídeos in a browser', { skip: !findChrome() && 'no Chrome' }, () => {
  let web, browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome();
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });

  test('the Vídeos layout plays the demo clip on black, muted, inline, with the clock when asked', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/?demo=1&preset=video&videos=1&vclock=1&lang=es`, { width: 1280, height: 720 });
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'playing'`), JSON.stringify(await state(p)));
      const s = await state(p);
      assert.equal(s.muted, true, 'no sound unless asked');
      assert.equal(s.playsInline, true);
      assert.equal(s.loop, true, 'a single video loops');
      assert.match(s.src, /^\/demo\/marco-demo\.(mp4|webm)$/);
      assert.equal(s.fit, 'contain');
      assert.ok(s.time > 0);
      const look = await p.eval(`(() => {
        const app = document.querySelector('#app');
        const full = document.querySelector('#video-full').getBoundingClientRect();
        const others = [...app.children].filter((el) => el.id !== 'video-full' && getComputedStyle(el).display !== 'none');
        const clock = document.querySelector('#video-full .vp-clock');
        return { preset: app.classList.contains('preset-video'), w: full.width, h: full.height, others: others.map((e) => e.id || e.className),
          bg: getComputedStyle(document.querySelector('#video-full')).backgroundColor, clock: clock && !clock.hidden ? clock.textContent : '' };
      })()`);
      assert.equal(look.preset, true);
      assert.deepEqual([look.w, look.h], [1280, 720]);
      assert.deepEqual(look.others, [], 'only the player on screen');
      assert.equal(look.bg, 'rgb(0, 0, 0)');
      assert.match(look.clock, /^\d{1,2}:\d{2}/);
      assert.deepEqual(pageErrors(p), []);
    } finally {
      await p.close();
    }
  });

  test('a list of two: the next one when a video ends, preloaded in the other <video>', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/?demo=1&preset=video&videos=2&vfit=cover&lang=es`, { width: 1280, height: 720 });
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'playing'`));
      let s = await state(p);
      assert.equal(s.index, 0);
      assert.equal(s.loop, false, 'a list does not loop one video');
      assert.equal(s.fit, 'cover');
      assert.equal(s.videos, 2);
      const spare = await p.eval(`document.querySelector('#video-full .vp-video:not(.is-on)').getAttribute('src')`);
      assert.match(spare, /\?n=2$/, 'the next video is loading already');
      // the clip is 4 seconds: it ends and the second one plays
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.index === '1'`, 12000), JSON.stringify(await state(p)));
      assert.ok(await wait(p, `!document.querySelector('#video-full .vp-video.is-on').paused`));
      s = await state(p);
      assert.match(s.src, /\?n=2$/);
      assert.equal(s.muted, true);
      // and back to the first
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.index === '0'`, 12000));
    } finally {
      await p.close();
    }
  });

  test('it rests while the page is hidden and goes on after it, also when it hung meanwhile', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/?demo=1&preset=video&videos=1&lang=es`, { width: 1280, height: 720 });
    const hide = (on) => p.eval(`Object.defineProperty(document, 'hidden', { configurable: true, get: () => ${on} }); document.dispatchEvent(new Event('visibilitychange')); 0`);
    const moves = async () => { const a = (await state(p)).time; await new Promise((r) => setTimeout(r, 700)); return (await state(p)).time !== a; };
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'playing'`));
      await hide(true);
      assert.equal((await state(p)).paused, true);
      assert.equal(await moves(), false);
      await hide(false);
      assert.ok(await wait(p, `!document.querySelector('.vp-video.is-on').paused`, 3000));
      assert.equal(await moves(), true);
      await hide(true);
      // a video that says it has nothing and does not start: it is loaded again
      await p.eval(`(() => { const v = document.querySelector('.vp-video.is-on'); window.__loads = 0; const load = v.load.bind(v), play = v.play.bind(v);
        Object.defineProperty(v, 'readyState', { configurable: true, get: () => 1 });
        v.play = () => Promise.reject(new DOMException('hung', 'AbortError'));
        v.load = () => { window.__loads++; delete v.readyState; v.play = play; load(); }; })(); 0`);
      await hide(false);
      assert.ok(await wait(p, `window.__loads === 1 && !document.querySelector('.vp-video.is-on').paused`, 8000));
      assert.equal(await moves(), true);
    } finally {
      await p.close();
    }
  });

  test('no videos: a calm note says where to add them', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/?demo=1&preset=video&videos=0&lang=es`, { width: 1280, height: 720 });
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'empty'`));
      const s = await state(p);
      assert.match(s.note, /Aún no hay vídeos/);
      assert.match(s.note, /Vídeos/);
      assert.equal(s.src, '');
    } finally {
      await p.close();
    }
  });

  test('a video that fails is skipped; when every one fails, a calm note and a later try', { timeout: 60_000 }, async () => {
    let p = await browser.page(`${web.url}/?demo=1&preset=video&videos=1&vbroken=1&lang=es`, { width: 1280, height: 720 });
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'playing'`), JSON.stringify(await state(p)));
      const s = await state(p);
      assert.equal(s.index, 1, 'the broken one was skipped');
      assert.match(s.src, /marco-demo/);
    } finally {
      await p.close();
    }
    p = await browser.page(`${web.url}/?demo=1&preset=video&videos=0&vbroken=2&lang=es`, { width: 1280, height: 720 });
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'error'`), JSON.stringify(await state(p)));
      assert.match((await state(p)).note, /no se pueden reproducir/);
    } finally {
      await p.close();
    }
  });

  test('sound off always plays muted; sound on unmutes at the set volume', { timeout: 60_000 }, async () => {
    for (const [q, muted, volume] of [['vsound=0&vvol=80', true, 0.8], ['vsound=1&vvol=35', false, 0.35]]) {
      const p = await browser.page(`${web.url}/?demo=1&preset=video&videos=2&${q}&lang=es`, { width: 1280, height: 720 });
      try {
        // the browser lets the page play with sound (headless, no autoplay block): what the settings ask for
        assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'playing'`));
        const s = await state(p);
        assert.equal(s.muted, muted, q);
        assert.equal(Math.round(s.volume * 100), Math.round(volume * 100), q);
        // the next video too
        await p.eval(`document.querySelector('#video-full .vp-video.is-on').dispatchEvent(new Event('ended'))`);
        assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.index === '1'`));
        const n = await state(p);
        assert.equal(n.muted, muted, `${q}: next video`);
      } finally {
        await p.close();
      }
    }
  });

  test('sound on, but the browser refuses it: muted after all, the video still plays', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/?demo=1&preset=video&videos=2&vsound=1&vvol=50&lang=es`, { width: 1280, height: 720 });
    try {
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.state === 'playing'`));
      // from now on this browser refuses sound without a touch, as many TVs do
      await p.eval(`(() => {
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          if (!this.muted) return Promise.reject(new DOMException('no gesture', 'NotAllowedError'));
          return play.call(this);
        };
      })()`);
      await p.eval(`document.querySelector('#video-full .vp-video.is-on').dispatchEvent(new Event('ended'))`);
      assert.ok(await wait(p, `document.querySelector('#video-full .vp')?.dataset.index === '1'`));
      assert.ok(await wait(p, `(() => { const v = document.querySelector('#video-full .vp-video.is-on'); return v.muted && !v.paused && v.currentTime > 0; })()`), JSON.stringify(await state(p)));
      const s = await state(p);
      assert.equal(s.muted, true);
      assert.equal(s.volume, 0.5);
    } finally {
      await p.close();
    }
  });

  test('a Vídeo card of Personalizado plays inside its card', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/?demo=1&preset=canvas&shot=video&lang=es`, { width: 1920, height: 1080 });
    try {
      const sel = '.cv-item[data-kind="video"]';
      assert.ok(await wait(p, `document.querySelector('${sel} .vp')?.dataset.state === 'playing'`), JSON.stringify(await state(p, sel)));
      const s = await state(p, sel);
      assert.equal(s.muted, true);
      assert.equal(s.fit, 'cover');
      assert.equal(s.loop, true, 'one video loops');
      const box = await p.eval(`(() => {
        const card = document.querySelector('${sel}').getBoundingClientRect();
        const v = document.querySelector('${sel} .vp-video.is-on').getBoundingClientRect();
        return { inside: v.left >= card.left - 1 && v.top >= card.top - 1 && v.right <= card.right + 1 && v.bottom <= card.bottom + 1, w: v.width, cw: card.width };
      })()`);
      assert.ok(box.inside, JSON.stringify(box));
      assert.ok(box.w > box.cw * 0.8, JSON.stringify(box));
      assert.equal(await p.eval(`document.querySelector('#video-full')?.hidden ?? true`), true, 'no full-screen player on a Personalizado screen');
      assert.deepEqual(pageErrors(p), []);
    } finally {
      await p.close();
    }
  });
});
