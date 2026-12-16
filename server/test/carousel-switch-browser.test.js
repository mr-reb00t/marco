// The still copy of the screen that leaves a carousel switch (web/display/screenSwitch.ts) looks exactly like that
// screen from its first frame: its text is drawn in the page's own fonts, never in a fallback while the copy's
// document loads them (the copy stays hidden until it has them), and a clock digit that was coming in is shown whole,
// not stuck halfway through its animation. Two demo screens with different text sizes (0.8 and 1.3). A font served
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
      const shot = { want: els.map((e) => Math.round(e.getBoundingClientRect().width)), frames: [] };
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
  before(async () => {
    // the font, slow and to be checked again on every load (no-cache): a new document cannot use it at once
    fonts = http.createServer((req, res) => {
      setTimeout(() => {
        res.writeHead(200, { 'Content-Type': 'font/woff2', 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' });
        res.end(FONT);
      }, 250);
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

  for (const tr of ['fade', 'slide']) {
    test(`${tr}: the copy shows the page's fonts and whole digits from its first frame`, { timeout: 90_000 }, async () => {
      const p = await browser.page('about:blank');
      try {
        await p.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE(`http://127.0.0.1:${fonts.address().port}/slow.woff2`) });
        await p.send('Page.navigate', { url: `${web.url}/?demo=1&carousel=1&stepSec=3&tr=${tr}&stepFs=0.8,1.3&lang=en` });
        await p.send('Page.bringToFront').catch(() => undefined);
        await p.send('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => undefined);
        let shots = [];
        const end = Date.now() + 40_000;
        while (Date.now() < end) {
          await wait(500);
          shots = (await p.eval('window.__shots ? window.__shots.filter((s) => s.frames.length >= 5) : []').catch(() => [])) ?? [];
          if (shots.length >= 2) break;
        }
        assert.ok(shots.length >= 2, `two switches seen: ${JSON.stringify(shots)}`);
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
});
