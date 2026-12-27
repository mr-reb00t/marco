// The still copy of the screen that leaves a carousel switch (web/display/screenSwitch.ts) looks exactly like that
// screen from its first frame: its text is drawn in the page's own fonts, never in a fallback while the copy's
// document loads them (the copy stays hidden until it has them), and a clock digit that was coming in is shown whole,
// not stuck halfway through its animation. A copy that cannot be ready in time (a slow or very busy device) is not
// shown at all: the switch is then a plain fade. Two demo screens with different text sizes (0.8 and 1.3). A font served
// slowly and revalidated on every load stands in for a font the copy cannot take from memory at once. In headless
// Chrome (skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import { findChrome, launchChrome, startWeb } from './browser.js';

const require = createRequire(import.meta.url);
const FONT = fs.readFileSync(require.resolve('@fontsource-variable/outfit/files/outfit-latin-wght-normal.woff2'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** How late the font comes (ms): well inside the time a copy has to get ready, or far beyond it. */
const LATE = 100;
const TOO_LATE = 5000;

// in the page: the slow font on the clock and the date, and a record of every frame of each switch's copy
const PROBE = (font) => `addEventListener('DOMContentLoaded', () => {
  const st = document.createElement('style');
  st.textContent = "@font-face{font-family:SlowFace;src:url(${font}) format('woff2');font-display:swap}" +
    "#app .clock, #app .date { font-family: SlowFace, monospace !important }";
  document.head.appendChild(st);
  window.__shots = [];
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) {
      if (!(n instanceof HTMLElement) || !n.classList.contains('switch-shot')) continue;
      const all = [...document.querySelectorAll('#app *')];
      const els = all.filter((e) => e.matches('.clock, .date') && e.getBoundingClientRect().width > 0);
      const shot = { fs: getComputedStyle(document.documentElement).getPropertyValue('--fs'), want: els.map((e) => Math.round(e.getBoundingClientRect().width)), frames: [] };
      const idx = els.map((e) => all.indexOf(e));
      window.__shots.push(shot);
      const frame = n.querySelector('iframe');
      const tick = () => {
        if (!n.isConnected || shot.frames.length > 30) return;
        if (getComputedStyle(n).visibility === 'visible') {
          const d = frame.contentDocument;
          const copy = d && d.body && d.body.firstElementChild ? [...d.body.firstElementChild.querySelectorAll('*')] : [];
          const half = copy.filter((e) => e.closest('.clock') && e.style.opacity !== '' && Number(e.style.opacity) < 1).length;
          shot.frames.push({ w: idx.map((i) => (copy[i] ? Math.round(copy[i].getBoundingClientRect().width) : -1)), half });
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }).observe(document.body, { childList: true, subtree: true });
});`;

const chrome = findChrome();
describe('the copy of the screen that leaves a carousel switch', { skip: !chrome && 'no Chrome' }, () => {
  let web, browser, fonts;
  let late = LATE;
  before(async () => {
    // the font, slow and to be checked again on every load (no-cache): a new document cannot use it at once
    fonts = http.createServer((req, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
        res.end(FONT);
      }, late);
    });
    await new Promise((r) => fonts.listen(0, '127.0.0.1', r));
    web = await startWeb();
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    fonts?.close();
  });

  async function openCarousel(tr, sizes = '0.8,1.3') {
    const p = await browser.page('about:blank');
    await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE(`http://127.0.0.1:${fonts.address().port}/slow.woff2`) });
    await p.send('Page.navigate', { url: `${web.url}/?demo=1&carousel=1&stepSec=3&tr=${tr}&stepFs=${sizes}&lang=en` });
    await p.send('Page.bringToFront').catch(() => undefined);
    await p.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
    return p;
  }
  /** The switches `list` gives in the page, once there are `n` of them (or what there is after a long while). */
  async function seen(p, list, n) {
    let shots = [];
    const end = Date.now() + 120_000;
    while (Date.now() < end && shots.length < n) {
      await wait(500);
      shots = (await p.eval(`window.__shots ? ${list} : []`).catch(() => [])) ?? [];
    }
    return shots;
  }

  for (const tr of ['fade', 'slide']) {
    test(`${tr}: the copy shows the page's fonts and whole digits from its first frame`, { timeout: 150_000 }, async () => {
      late = LATE;
      const p = await openCarousel(tr);
      try {
        // (a copy that was dropped has no frames; on a busy machine that may be some of them)
        const shots = await seen(p, 'window.__shots.filter((s) => s.frames.length)', 2);
        assert.ok(shots.length >= 2, `two switches with a copy seen: ${JSON.stringify(await p.eval('window.__shots'))}`);
        for (const s of shots) {
          assert.ok(s.want.length >= 2, `the clock and the date are on the screen: ${JSON.stringify(s)}`);
          s.frames.forEach((f, i) => {
            assert.deepEqual(f.w, s.want, `frame ${i} of the copy: its text as wide as on the screen (${JSON.stringify(s)})`);
            assert.equal(f.half, 0, `frame ${i} of the copy: no clock digit stuck halfway (${JSON.stringify(s)})`);
          });
        }
      } finally {
        await p.close();
      }
    });
  }

  test('a copy whose font does not come in time is never shown, and the screens go on changing', { timeout: 150_000 }, async () => {
    late = LATE;
    // (the demo carousel has four steps: no two in a row with the same text size)
    const p = await openCarousel('slide', '0.8,1.3,0.8,1.3');
    try {
      await seen(p, "[...document.fonts].filter((f) => f.family === 'SlowFace' && f.status === 'loaded')", 1);
      late = TOO_LATE;
      const before = await p.eval('window.__shots.length');
      // both text sizes have left: the screens change (a machine too busy for steps of 3 s may skip one)
      const gone = `window.__shots.slice(${before} + 1, -1)`;
      const sizes = await seen(p, `[...new Set(${gone}.map((s) => s.fs))]`, 2);
      const shots = await p.eval(gone);
      assert.equal(sizes.length, 2, `the carousel goes on: ${JSON.stringify(shots)}`);
      assert.deepEqual(shots.filter((s) => s.frames.length), [], 'never a copy in another font');
    } finally {
      late = LATE;
      await p.close();
    }
  });
});
