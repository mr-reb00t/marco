// Tiempo ahora on a Custom screen (#61): "Sensación térmica" and "Viento y humedad" are two switches, and each works
// on its own. Before, turning "Viento y humedad" off dropped "Sensación térmica" too. In headless Chrome on the demo
// (skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const chrome = findChrome();
describe('Tiempo ahora: feels like and wind and humidity, each on its own (#61)', { skip: !chrome && 'no Chrome' }, () => {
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

  test('both, neither, only wind and humidity, only feels like', async () => {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&preset=canvas&shot=wxnow`, { width: 1920, height: 1080 });
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1200)))');
      const cards = await p.eval(`[...document.querySelectorAll('.cv-item[data-kind="weather.now"]')].map((e) => {
        const ms = [...e.querySelectorAll('.cv-wx-meta > .m:not(.is-extra)')];
        return { feels: ms.some((m) => /Feels like/.test(m.textContent)), others: ms.filter((m) => !/Feels like/.test(m.textContent)).length };
      })`);
      assert.equal(cards.length, 4);
      assert.deepEqual(cards[0], { feels: true, others: cards[0].others });
      assert.ok(cards[0].others >= 2, 'both: wind and humidity too');
      assert.deepEqual(cards[1], { feels: false, others: 0 }, 'neither');
      assert.equal(cards[2].feels, false, 'only wind and humidity');
      assert.ok(cards[2].others >= 2);
      assert.deepEqual(cards[3], { feels: true, others: 0 }, 'only feels like');
      assert.deepEqual(p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s)), []);
    } finally {
      await p.close();
    }
  });
});
