// The Rewards card's "All rewards" (#53): every reward once, a bar per kid, as large as its box allows; on a touch
// screen that allows it (?redeem=1 in the demo) a reward opens the redeem sheet: who, a confirmation, then done.
// Nothing is redeemed before the confirmation. Headless Chrome on the demo (skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { CANVAS_KINDS } from '../core/canvasCore.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

test('the Rewards card stores show only when it is "all"', () => {
  const card = CANVAS_KINDS['family.rewards'];
  const errs = [];
  const err = { err: (path, msg) => errs.push(`${path}: ${msg}`) };
  assert.deepEqual(card.props(err, 'p', { max: 3, show: 'all' }, {}), { max: 3, show: 'all' });
  assert.deepEqual(card.props(err, 'p', { max: 3, show: 'next' }, {}), { max: 3 });
  assert.deepEqual(card.props(err, 'p', { max: 3 }, {}), { max: 3 });
  assert.deepEqual(errs, []);
  card.props(err, 'p', { max: 3, show: 'every' }, {});
  assert.equal(errs.length, 1);
});

const chrome = findChrome();
describe('the Rewards card, in a browser', { skip: !chrome && 'no Chrome' }, () => {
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

  async function open(q, expr) {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&style=modern&preset=canvas&shot=rewards&${q}`, { width: 1920, height: 1080 });
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const value = await p.eval(expr);
      const errors = p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s));
      return { value, errors };
    } finally {
      await p.close();
    }
  }
  const wait = (ms) => `new Promise((r) => setTimeout(r, ${ms}))`;
  const up = (sel) => `document.querySelector(${JSON.stringify(sel)}).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`;

  test('every reward once with a bar per kid, larger in a big box; no buttons without redeeming', async () => {
    const { value, errors } = await open('touch=0', `(() => {
      const cats = [...document.querySelectorAll('.kf-cat')];
      return cats.map((c) => ({
        rows: c.querySelectorAll('.kf-cat-row').length, hidden: c.querySelectorAll('.kf-cat-row.fit-hide').length,
        bars: c.querySelector('.kf-cat-row').querySelectorAll('.kf-cat-kid').length, z: Number(c.style.getPropertyValue('--z') || 1),
        buttons: c.querySelectorAll('[data-reward]').length, over: c.scrollHeight > c.clientHeight + 1,
        tiles: c.closest('.cv-body').classList.contains('is-tiles'), title: c.querySelector('.kf-cat-t').textContent,
      }));
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.length, 2);
    const [big, small] = value;
    assert.equal(big.rows, 5);
    assert.equal(big.hidden, 0);
    assert.equal(big.bars, 3);
    assert.ok(big.z > 1, JSON.stringify(big));
    assert.equal(big.tiles, false);
    assert.ok(big.title.length > 3);
    assert.ok(small.z <= big.z);
    assert.ok(small.hidden > 0, 'the small one drops what does not fit');
    assert.equal(small.over, false);
    for (const c of value) assert.equal(c.buttons, 0);
  });

  test('redeeming: who (the kids short of stars greyed), a confirmation, then done; Cancel goes back', async () => {
    const { value, errors } = await open('touch=1&redeem=1', `(async () => {
      const stars = () => [...document.querySelectorAll('.kf-cat-row[data-reward="rw_lego"] .kf-cat-n')].map((e) => e.textContent);
      const before = stars();
      ${up('[data-reward="rw_peli"]')};
      await ${wait(200)};
      const s = document.querySelector('#cal-sheet');
      const who = { show: s.classList.contains('show'), kids: [...s.querySelectorAll('.cs-rd-kid')].map((b) => [b.querySelector('.cs-rd-note').textContent, b.disabled]) };
      ${up('#cal-sheet [data-rd-kid]')};
      await ${wait(100)};
      const ask = s.querySelector('.cs-rd-q').textContent;
      ${up('#cal-sheet [data-rd="back"]')};
      await ${wait(100)};
      const back = s.querySelectorAll('.cs-rd-kid').length;
      const notYet = stars();
      ${up('#cal-sheet [data-rd-kid]')};
      await ${wait(100)};
      ${up('#cal-sheet [data-rd="yes"]')};
      await ${wait(300)};
      return { before, who, ask, back, notYet, done: s.querySelector('.cs-rd-q').textContent, after: stars() };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.who.show, true);
    // (the demo's stars depend on the time of day: who is short shows what is left and cannot be picked)
    assert.equal(value.who.kids.length, 3);
    for (const [note, off] of value.who.kids) assert.equal(off, /to go/.test(note), note);
    assert.ok(value.who.kids.some((k) => !k[1]));
    assert.match(value.ask, /uses 10 ⭐ for .+\. Sure\?/);
    assert.equal(value.back, 3);
    assert.deepEqual(value.notYet, value.before);
    assert.match(value.done, /gets .+! Tell a grown-up\./);
    assert.notDeepEqual(value.after, value.before);
  });
});
