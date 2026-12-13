// The liquid glass prototype (?glass=liquid, web/display/liquidGlass.ts), in headless Chrome (skipped without one):
// - the flag gives each glass card of a Personalizado screen its own SVG lens as its backdrop-filter (a displacement
//   map per colour channel over the live backdrop) and the rim light;
// - the lens works on the live backdrop: a bar moving behind a panel (the lab page, web/liquid-lab.html) is in the
//   same place inside the glass as outside it, frame after frame;
// - too slow, it steps down by itself: the lens without colour fringes, then the card's own CSS blur with the rim
//   light; browsers without SVG backdrop filters (WebKit, Gecko) get the light version from the start.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const URL_OF = (web, extra = '') => `${web.url}/?demo=1&lang=en&preset=canvas&shot=look&glass=liquid${extra}`;
const STATE = `(() => {
  const cards = [...document.querySelectorAll('.cv-card.is-glass')].filter((e) => !e.classList.contains('no-blur'));
  const lens = (e) => /url\\(/.test(getComputedStyle(e).backdropFilter);
  return {
    on: document.documentElement.classList.contains('liquid-on'),
    lite: document.documentElement.classList.contains('lq-lite'),
    cards: cards.length,
    marked: cards.filter((e) => e.classList.contains('lq-glass')).length,
    lensed: cards.filter(lens).length,
    blurred: cards.filter((e) => /blur\\(/.test(getComputedStyle(e).backdropFilter)).length,
    maps: document.querySelectorAll('filter[id^="lq-"] feDisplacementMap').length,
    stats: window.__liquid ? { ...window.__liquid.stats } : null,
  };
})()`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(p, cond, ms = 30_000) {
  const end = Date.now() + ms;
  let s;
  while (Date.now() < end) {
    s = await p.eval(STATE);
    if (cond(s)) return s;
    await sleep(250);
  }
  return s;
}

describe('liquid glass prototype', { skip: !findChrome() && 'no Chrome' }, () => {
  let web, browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome(undefined, { gl: true });
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });

  test('the flag puts a lens on every glass card, as its backdrop-filter', { timeout: 60_000 }, async () => {
    const p = await browser.page(URL_OF(web, '&lqmode=full'), { width: 1920, height: 1080 });
    try {
      const s = await until(p, (x) => x.on && x.cards >= 4 && x.lensed === x.cards);
      assert.ok(s.on && !s.lite, JSON.stringify(s));
      assert.equal(s.marked, s.cards, `every glass card is liquid: ${JSON.stringify(s)}`);
      assert.equal(s.lensed, s.cards, `each one bends its backdrop: ${JSON.stringify(s)}`);
      // three displacements per card: one per colour channel (the dispersion)
      assert.ok(s.maps >= s.cards * 3, JSON.stringify(s));
      // the rim light
      const shadow = await p.eval(`getComputedStyle(document.querySelector('.cv-card.lq-glass')).boxShadow`);
      assert.match(shadow, /inset/);
    } finally {
      await p.close();
    }
  });

  test('the glass bends the live backdrop: a moving bar is in step inside and outside the panel', { timeout: 60_000 }, async () => {
    const p = await browser.page(`${web.url}/liquid-lab.html?mode=full&bg=bar`, { width: 1920, height: 1080 });
    try {
      await sleep(2500);
      const seen = [];
      for (let i = 0; i < 14 && seen.length < 3; i++) {
        const png = (await p.screenshot()).toString('base64');
        // the brightest column of a row above the panels and of a row through the big panel's middle
        const r = await p.eval(`(async () => {
          const img = new Image(); img.src = 'data:image/png;base64,${png}'; await img.decode();
          const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
          const row = (y, x0, x1) => { const d = g.getImageData(x0, y, x1 - x0, 1).data; let best = -1, bx = -1;
            for (let x = 0; x < x1 - x0; x++) { const v = d[x * 4] + d[x * 4 + 1] + d[x * 4 + 2]; if (v > best) { best = v; bx = x; } } return [bx + x0, best]; };
          return { out: row(150, 200, 880), in: row(560, 220, 860) };
        })()`);
        if (r.out[1] > 600 && r.in[1] > 300) seen.push(r);
        await sleep(300);
      }
      assert.ok(seen.length >= 2, `the bar crossed the panel: ${JSON.stringify(seen)}`);
      // 400 px/s: one frame late would be 13 px or more; the lens and the blur move its brightest column a few px
      for (const r of seen) assert.ok(Math.abs(r.out[0] - r.in[0]) <= 24, `in step: ${JSON.stringify(seen)}`);
      // and it moved between the shots: not a still picture
      assert.ok(new Set(seen.map((r) => r.in[0])).size >= 2, JSON.stringify(seen));
    } finally {
      await p.close();
    }
  });

  test('too slow, it steps down: no colour fringes, then the CSS blur with the rim light', { timeout: 60_000 }, async () => {
    // a frame rate no screen keeps: both steps down
    const p = await browser.page(URL_OF(web, '&lqminfps=1000'), { width: 1920, height: 1080 });
    try {
      const s = await until(p, (x) => x.lite, 30_000);
      assert.ok(s.lite && s.stats?.mode === 'lite' && s.stats.why === 'slow', JSON.stringify(s));
      assert.equal(s.lensed, 0, `no lens left: ${JSON.stringify(s)}`);
      assert.equal(s.blurred, s.cards, `the cards' own blur: ${JSON.stringify(s)}`);
      const shadow = await p.eval(`getComputedStyle(document.querySelector('.cv-card.lq-glass')).boxShadow`);
      assert.match(shadow, /inset/);
    } finally {
      await p.close();
    }
  });

  test('WebKit and Gecko get the light version, Chromium the lens', { timeout: 30_000 }, async () => {
    const p = await browser.page(`${web.url}/liquid-lab.html?glass=css`, { width: 800, height: 600 });
    try {
      const r = await p.eval(`(async () => {
        const m = await import('/display/liquidGlass.ts');
        return {
          safari: m.svgBackdropSupported('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', []),
          ios: m.svgBackdropSupported('Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0 Mobile/15E148 Safari/604.1', []),
          firefox: m.svgBackdropSupported('Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0', []),
          fully: m.svgBackdropSupported('Mozilla/5.0 (Linux; Android 11; SM-T500) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', []),
          here: m.svgBackdropSupported(),
        };
      })()`);
      assert.deepEqual(r, { safari: false, ios: false, firefox: false, fully: true, here: true });
    } finally {
      await p.close();
    }
  });
});
