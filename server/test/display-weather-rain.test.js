// Previsión with a chance of rain on only some of its days (#69): the others keep an empty place of the same size,
// so every high stays on one line, also when the rainy day is the last one and the row's edge cuts it by a few
// pixels (4 days on a 7×6 or 6×6 card of a 1920×1080 screen); with no rain on any day, no empty places (headless
// Chrome on the demo, &rainlast=: mock.ts; skipped without a browser).
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const chrome = findChrome();
describe('forecast highs on one line with rain on some days (#69)', { skip: !chrome && 'no Chrome' }, () => {
  let web;
  let browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });

  // per forecast card on screen: each day's chance of rain ('' for an empty place, null when it has none) and the
  // top of each day's high
  const rows = async (query) => {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&preset=canvas&lang=en&${query}`, { width: 1920, height: 1080 });
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 800)))');
      return await p.eval(`[...document.querySelectorAll('.cv-wx-days')].map((row) => [...row.children].filter((d) => !d.hidden).map((d) => {
        const p = d.querySelector('.p');
        return { rain: !p || p.style.display === 'none' ? null : p.classList.contains('is-blank') ? '' : p.textContent, top: Math.round(d.querySelector('.dmx').getBoundingClientRect().top) };
      }))`);
    } finally {
      await p.close();
    }
  };

  for (const size of ['7x6', '6x6', '8x5', '5x4']) {
    test(`4 days on a ${size} card, rain only on the last`, async () => {
      const cards = await rows(`rainlast=4&shot=size:weather.forecast:${size}`);
      assert.ok(cards.length);
      for (const days of cards) {
        assert.equal(days.length, 4);
        assert.deepEqual(days.map((d) => d.rain), ['', '', '', '67%']);
        assert.equal(new Set(days.map((d) => d.top)).size, 1, JSON.stringify(days));
      }
    });
  }

  test('the only rainy day left out of a small card: no empty places', async () => {
    // 7 days, the seventh rainy, on a card that shows fewer
    const cards = await rows('rainlast=7&shot=size:weather.forecast:4x2');
    assert.ok(cards.length);
    for (const days of cards) {
      assert.ok(days.length < 7, JSON.stringify(days));
      assert.ok(days.every((d) => d.rain === null), JSON.stringify(days));
    }
  });
});
