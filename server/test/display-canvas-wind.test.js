// The Viento card (canvas kind 'weather.wind') in a browser, with the demo's wind (web/display/mock.ts mockWind: a
// gale tomorrow with gusts past 50 km/h): at every named size, landscape and portrait, nothing cut; the first hour whose
// gusts reach the alert (50 km/h by default) named on top; a column every few hours shows the strongest gust until the
// next one, so the highest gust on the card is the one the alert names and it is outlined; a tall box lays the hours
// out in rows, each with its legend; a small box shows fewer hours at about the same type. Skipped without Chrome.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CANVAS_KINDS } from '../core/canvasCore.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
// the same check as the flexible sizes sweep (one source of truth for "fits")
const CHECK = eval(read('server/test/display-canvas-flex.test.js').match(/const CHECK = (`[\s\S]*?`);/)[1]);
const CARDS = `(() => [...document.querySelectorAll('.cv-item[data-kind="weather.wind"]')].map((e) => {
  const b = e.querySelector('.cv-body');
  const shown = (x) => !x.closest('[hidden]');
  return {
    px: parseFloat(b.style.fontSize),
    two: !!b.querySelector('.wn-top.is-two'),
    alert: b.querySelector('.wn-alert-t')?.textContent ?? '',
    top: shown(b.querySelector('.wn-top')),
    rows: [...b.querySelectorAll('.wn-leg')].filter(shown).length,
    hours: [...b.querySelectorAll('.wn-c')].filter(shown).map((c) => c.querySelector('.wn-hl').textContent),
    gusts: [...b.querySelectorAll('.wn-c')].filter(shown).map((c) => Number(c.querySelector('.wn-gs').textContent)),
    over: [...b.querySelectorAll('.wn-gs.is-over')].filter(shown).map((c) => Number(c.textContent)),
  };
}))()`;
const settle = 'document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))';

const chrome = findChrome();
describe('Viento in a browser', { skip: !chrome && 'no Chrome' }, () => {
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
  async function look(size, o) {
    const vp = o === 'portrait' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
    const p = await browser.page(`${web.url}/?demo=1&lite=1&preset=canvas&lang=es&now=2026-10-15T08:12&shot=size:weather.wind:${size}:${o}:none:photo`, vp);
    try {
      await p.eval(settle);
      return { fit: await p.eval(CHECK), cards: await p.eval(CARDS) };
    } finally {
      await p.close();
    }
  }

  for (const o of ['landscape', 'portrait']) {
    test(`${o}: every named size fits, names the first strong gust and never hides the peak`, async () => {
      for (const size of CANVAS_KINDS['weather.wind'].sizes) {
        const r = await look(size, o);
        const what = `${o} ${size}`;
        assert.ok(r.cards.length, `${what}: drawn`);
        for (const c of r.fit.filter((x) => x.kind === 'weather.wind')) {
          assert.equal(c.cramped, false, `${what}: ${c.cells} cramped`);
          assert.deepEqual(c.cut, [], `${what}: ${c.cells} cut`);
        }
        for (const c of r.cards) {
          assert.match(c.alert, /^Rachas de (\d+) km\/h · Mañana \d{1,2}:00 · (N|NE|E|SE|S|SO|O|NO)$/, what);
          const named = Number(c.alert.match(/de (\d+) km/)[1]);
          assert.ok(named >= 50, `${what}: ${c.alert}`);
          assert.equal(c.hours[0], 'Ahora', what);
          assert.ok(c.hours.length >= (['s', 'm', 't'].includes(size) ? 4 : 8), `${what}: ${c.hours.length} hours`);
          // the gale's peak stays on the card, outlined, whichever hours the columns are on
          assert.equal(Math.max(...c.gusts), Math.max(...c.over), `${what}: ${c.gusts}`);
          assert.ok(c.over.every((g) => g >= 50), `${what}: ${c.over}`);
        }
      }
    });
  }

  test('a tall box: the hours in rows, each with its legend, closer together than in one row', async () => {
    const l = (await look('l', 'landscape')).cards[0];
    const w = (await look('w', 'landscape')).cards[0];
    assert.equal(l.rows, 2);
    assert.equal(w.rows, 1);
    assert.ok(l.top && w.top);
    assert.ok(l.hours.length > w.hours.length, `${l.hours.length} / ${w.hours.length}`);
    // every 3 hours on the clock after "Ahora"
    assert.ok(l.hours.slice(1).every((h) => Number(h) % 3 === 0), String(l.hours));
  });

  test('a small box: fewer hours, not much smaller type, the alert under the wind now', async () => {
    const s = (await look('s', 'landscape')).cards[0];
    const w = (await look('w', 'landscape')).cards[0];
    assert.ok(s.top && s.two && !w.two);
    assert.ok(s.hours.length < w.hours.length, `${s.hours.length} / ${w.hours.length}`);
    assert.ok(s.px >= w.px * 0.8, `${s.px}px / ${w.px}px`);
  });
});
