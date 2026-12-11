// "Tamaño de letra fijo" (#63, item.style.fixedText): on the cards whose big value is sized to its text (Home
// Assistant sensor, tile, gauge and statistic, and Valor), the type comes from the card's box alone, so two values
// of one size look the same and a value too wide ends in "…" inside the card. The validation keeps it only when on
// and only for those kinds (and a Rotativa holding one); the display test renders &shot=fixed in headless Chrome
// (web/display/mockCanvas.ts; skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { FIXED_TEXT_KINDS, canvasDefaults, defaultCanvas, defaultItemStyle, fixedTextApplies, projectCanvas, sanitizeCanvas } from '../core/canvasCore.js';
import fs from 'node:fs';
import { findChrome, launchChrome, startWeb } from './browser.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const collector = () => {
  const errors = [];
  return { errors, err: (p, m) => errors.push({ p, m }), warn() {} };
};
const run = (items) => {
  const c = collector();
  const out = sanitizeCanvas(c, 'canvas', { ...defaultCanvas(), items }, {}, {});
  return { c, out };
};
let n = 0;
const item = (kind, style = {}, props = {}) => ({
  id: `cv_fixd${String(n++).padStart(4, '0')}`, kind, pos: { zone: 'main', x: (n % 4) * 6, y: Math.floor(n / 4) * 4 % 16, size: 's' },
  style: { ...defaultItemStyle(), ...style }, props: { ...canvasDefaults(kind), ...props },
});

test('the kinds with a fixed text size are the ones whose value is fitted to its text', () => {
  assert.deepEqual([...FIXED_TEXT_KINDS].sort(), ['ha.gauge', 'ha.sensor', 'ha.statistic', 'ha.tile', 'value']);
  assert.equal(fixedTextApplies('value'), true);
  assert.equal(fixedTextApplies('clock.digital'), false);
  assert.equal(fixedTextApplies('news'), false);
  assert.equal(fixedTextApplies('rotator', { cards: [{ kind: 'ha.camera' }, { kind: 'ha.sensor' }] }), true);
  assert.equal(fixedTextApplies('rotator', { cards: [{ kind: 'group', props: { cards: [{ kind: 'ha.tile' }] } }] }), true);
  assert.equal(fixedTextApplies('rotator', { cards: [{ kind: 'ha.camera' }] }), false);
});

test('validation keeps fixedText only when on, only for its kinds, and refuses what is not a boolean', () => {
  const { c, out } = run([
    item('value', { fixedText: true }, { key: 'pv' }),
    item('ha.sensor', { fixedText: true }, { entity: 'sensor.pv' }),
    item('value', { fixedText: false }, { key: 'pv' }),
    item('value', {}, { key: 'pv' }),
    // a kind it is not for: dropped without an error (a card changed kind keeps saving)
    item('clock.digital', { fixedText: true }),
  ]);
  assert.deepEqual(c.errors, []);
  const styles = out.items.map((x) => x.style);
  assert.equal(styles[0].fixedText, true);
  assert.equal(styles[1].fixedText, true);
  // off or absent: not written at all, so every other card saves as before
  for (const s of styles.slice(2)) assert.ok(!('fixedText' in s), JSON.stringify(s));
  assert.deepEqual(Object.keys(styles[3]).sort(), Object.keys(defaultItemStyle()).sort());

  const bad = run([item('value', { fixedText: 'yes' }, { key: 'pv' }), item('value', { fixedText: 1 }, { key: 'pv' })]);
  assert.deepEqual(bad.c.errors.map((e) => e.p), ['canvas.items[0].style.fixedText', 'canvas.items[1].style.fixedText']);
  for (const x of bad.out.items) assert.ok(!('fixedText' in x.style));
});

test('a Rotativa holding a sensor keeps it, and the display gets it with the card', () => {
  const rot = {
    id: 'cv_rot00001', kind: 'rotator', pos: { zone: 'main', x: 0, y: 0, size: 'm', w: 6, h: 4 }, style: { ...defaultItemStyle(), fixedText: true },
    props: { ...canvasDefaults('rotator'), cards: [{ id: 'cv_card0001', kind: 'ha.sensor', props: { ...canvasDefaults('ha.sensor'), entity: 'sensor.pv' } }, { id: 'cv_card0002', kind: 'clock.digital', props: canvasDefaults('clock.digital') }] },
  };
  const { c, out } = run([rot, item('value', { fixedText: true }, { key: 'pv' })]);
  assert.deepEqual(c.errors, []);
  assert.equal(out.items[0].style.fixedText, true);
  const shown = projectCanvas({ layout: { preset: 'canvas' }, screen: { orientation: 'auto' }, canvas: out }, {});
  assert.equal(shown.items.find((x) => x.kind === 'value').style.fixedText, true);
  assert.equal(shown.items.find((x) => x.kind === 'rotator').style.fixedText, true);
  // a Rotativa with nothing it applies to: dropped
  const none = run([{ ...rot, props: { ...rot.props, cards: [rot.props.cards[1], { ...rot.props.cards[1], id: 'cv_card0003' }] } }]);
  assert.ok(!('fixedText' in none.out.items[0].style));
});

test('the cut value has a fallback where overflow-x: clip is not known, with room for the glyphs', () => {
  const css = read('web/display/styles-canvas.css');
  const rule = /\.is-fixtext :is\(\.cv-ha-big > \.v, \.cv-val-num > b\) \{([^}]*)\}/.exec(css)?.[1] ?? '';
  // hidden first (older Safari, Android WebViews), then clip where it is known; the padding keeps tops and feet
  assert.match(rule, /overflow-x: hidden; overflow-x: clip;/);
  assert.match(rule, /text-overflow: ellipsis/);
  assert.match(rule, /padding-block: 0\.2em; margin-block: -0\.2em/);
});

const chrome = findChrome();
describe('a fixed text size on screen', { skip: !chrome && 'no Chrome' }, () => {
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

  test('two values of one size get one type size with it on, a value too wide ends in … inside its card', async () => {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&preset=canvas&shot=fixed&now=2026-10-14T10:43`, { width: 1920, height: 1080 });
    try {
      await p.send('Page.bringToFront');
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const cards = JSON.parse(await p.eval(`JSON.stringify([...document.querySelectorAll('.cv-item')].map((c) => {
        const body = c.querySelector('.cv-body');
        const v = body.querySelector('.cv-ha-big > .v, .cv-val-num > b');
        const cr = c.getBoundingClientRect();
        const r = v ? v.getBoundingClientRect() : null;
        // every text inside the card: no glyph outside it
        let out = false;
        for (const e of body.querySelectorAll('.cv-ha-big, .cv-val-num, .cv-ha-head, .cv-val-head')) {
          const b = e.getBoundingClientRect();
          if (b.width && (b.left < cr.left - 0.5 || b.right > cr.right + 0.5 || b.top < cr.top - 0.5 || b.bottom > cr.bottom + 0.5)) out = true;
        }
        return {
          kind: c.dataset.kind, fixed: body.classList.contains('is-fixtext'), text: v ? v.textContent : '',
          px: v ? parseFloat(getComputedStyle(v).fontSize) : 0, cut: !!v && v.scrollWidth > v.clientWidth + 1,
          ellipsis: v ? getComputedStyle(v).textOverflow : '', inside: !!r && r.right <= cr.right + 0.5 && r.left >= cr.left - 0.5, out,
        };
      }))`));
      assert.equal(cards.length, 16, JSON.stringify(cards));
      // [kind][number or word][short, long] of the cards with the option off and on
      const of = (kind, fixed) => cards.filter((x) => x.kind === kind && x.fixed === fixed);
      for (const kind of ['ha.sensor', 'value']) {
        const on = of(kind, true);
        const off = of(kind, false);
        assert.equal(on.length, 4, kind);
        assert.equal(off.length, 4, kind);
        for (const pair of [[0, 1], [2, 3]]) {
          const [a, b] = pair.map((i) => on[i]);
          assert.ok(a.text.length < b.text.length, `${kind}: ${a.text} / ${b.text}`);
          // on: the same size, whatever the value says
          assert.ok(Math.abs(a.px - b.px) < 0.01, `${kind} fixed: ${a.text} ${a.px}px, ${b.text} ${b.px}px`);
          // off: the long value was fitted (smaller), or a neighbour of its size took its size (the sensors share one)
          const [c, d] = pair.map((i) => off[i]);
          assert.ok(d.px <= c.px + 0.01, `${kind}: ${c.text} ${c.px}px, ${d.text} ${d.px}px`);
          // the box's size is never smaller than what the value's own fit gave
          assert.ok(b.px >= d.px - 0.01, `${kind}: fixed ${b.px}px, fitted ${d.px}px`);
        }
        // with it on, a value too wide is cut with an ellipsis, inside its card
        assert.ok(on.some((x) => x.cut), `${kind}: some value is cut`);
        for (const x of on) {
          assert.equal(x.ellipsis, 'ellipsis', kind);
          assert.ok(x.inside && !x.out, `${kind}: ${x.text} inside its card`);
        }
        for (const x of off) assert.ok(!x.cut && x.inside, `${kind}: ${x.text} fitted whole`);
      }
      // the value card with it off: the long number is smaller than the short one (its fit follows the text)
      const v = of('value', false);
      assert.ok(v[1].px < v[0].px, `${v[0].px} / ${v[1].px}`);
    } finally {
      await p.close();
    }
  });

  test('on one line the number takes at most half and the name and the bar keep the rest; an Entidad keeps its name whole', async () => {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&preset=canvas&shot=fixedLine&now=2026-10-14T10:43`, { width: 1920, height: 1080 });
    try {
      await p.send('Page.bringToFront');
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const cards = JSON.parse(await p.eval(`JSON.stringify([...document.querySelectorAll('.cv-item')].map((c) => {
        const body = c.querySelector('.cv-body');
        const cr = c.getBoundingClientRect();
        const v = body.querySelector('.cv-ha-big > .v, .cv-ha-tile .cv-ha-state');
        const name = body.querySelector('.cv-ha-name');
        const head = body.querySelector(':scope > .cv-ha-head');
        const bar = body.querySelector(':scope > .cv-ha-gaugebar');
        const r = v.getBoundingClientRect();
        return {
          kind: c.dataset.kind, fixed: body.classList.contains('is-fixtext'), text: v.textContent, px: parseFloat(getComputedStyle(v).fontSize),
          cut: v.scrollWidth > v.clientWidth + 1, inside: r.left >= cr.left - 0.5 && r.right <= cr.right + 0.5,
          big: body.querySelector('.cv-ha-big')?.getBoundingClientRect().width ?? 0, w: cr.width,
          head: head ? head.getBoundingClientRect().width : -1, bar: bar ? bar.getBoundingClientRect().width : -1,
          nameCut: !!name && name.scrollWidth > name.clientWidth + 1,
        };
      }))`));
      const gauges = cards.filter((x) => x.kind === 'ha.gauge' && x.fixed);
      assert.equal(gauges.length, 2, JSON.stringify(cards));
      assert.ok(Math.abs(gauges[0].px - gauges[1].px) < 0.01, JSON.stringify(gauges));
      // the long number gets at most half the line (cut there if the font makes it wider: with the real fonts it
      // fits, with the fallback ones of a worktree it is cut); the name and the bar keep a real share of it
      assert.ok(gauges[1].cut || gauges[1].big <= gauges[1].w * 0.5 + 1, JSON.stringify(gauges[1]));
      for (const g of gauges) {
        assert.ok(g.inside, JSON.stringify(g));
        assert.ok(g.big <= g.w * 0.5 + 1, JSON.stringify(g));
        assert.ok(g.head > g.w * 0.2 && g.bar > g.w * 0.2, JSON.stringify(g));
      }
      const stat = cards.find((x) => x.kind === 'ha.statistic');
      assert.ok(stat.fixed && stat.inside && stat.head > stat.w * 0.2, JSON.stringify(stat));
      // Entidad: one size for a short and a long state, the long one cut, the name whole on both
      const tiles = cards.filter((x) => x.kind === 'ha.tile' && x.fixed);
      assert.equal(tiles.length, 2);
      assert.ok(Math.abs(tiles[0].px - tiles[1].px) < 0.01, JSON.stringify(tiles));
      assert.ok(tiles[1].cut && tiles[1].inside, JSON.stringify(tiles[1]));
      for (const t of tiles) assert.ok(!t.nameCut, JSON.stringify(t));
    } finally {
      await p.close();
    }
  });
});
