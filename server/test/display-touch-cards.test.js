// Touch, the last part (#51): a Custom card that has more to show than fits opens large on a touch screen. The pure
// part (web/display/cardSheetCore.ts: the sheet's text, every piece escaped, rows that open), and in headless Chrome
// on the demo (skipped without a browser): with touch on the cards that leave something out are marked, a tap on one
// opens it large, a row of it opens its own sheet (an event, a countdown), what a card takes a tap for itself (a
// routine to tick, an event) does not open it, the sheet closes after the idle time; with touch off nothing of it.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const [core] = await loadWebModules('/web/display/cardSheetCore.ts');

test('bigSheetHtml: title, big value, text and rows, every text escaped; rows that open are buttons', () => {
  const html = core.bigSheetHtml({
    em: '<i>', title: 'A <b>title</b>', big: '42 <kWh>', text: 'line 1\n<script>alert(1)</script>',
    rows: [
      { head: true, text: 'Today <x>', meta: '"now"' },
      { em: '🦷', text: 'Dentist <img src=x onerror=alert(1)>', sub: 'Room <5>', meta: "10:00 'am'", color: '255 0 0', open: () => {} },
      { text: 'Milk', done: true, tone: 'late', meta: 'Yesterday' },
      { text: 'Bad colour', color: 'red; background:url(x)' },
    ],
  });
  assert.ok(!/<(?:b|script|img|x)\b/.test(html), html);
  assert.match(html, /A &lt;b&gt;title&lt;\/b&gt;/);
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(html, /<div class="cs-big-num">42 &lt;kWh&gt;<\/div>/);
  assert.match(html, /<div class="cs-bhead"><span>Today &lt;x&gt;<\/span><small>&quot;now&quot;<\/small><\/div>/);
  assert.match(html, /<button type="button" class="cs-row cs-brow" data-big="1" style="--c:255 0 0">/);
  assert.match(html, /10:00 &#39;am&#39;/);
  assert.match(html, /class="cs-row cs-brow is-done is-still no-bar"/);
  assert.match(html, /class="cs-rm is-late"/);
  // a colour that is not "r g b" is left out
  assert.ok(!html.includes('url(x)'));
  // a message without a title: its text is the main thing
  assert.match(core.bigSheetHtml({ em: '💬', text: 'Hello' }), /cs-big-text is-main/);
  assert.match(core.bigSheetHtml({ title: 'Empty', rows: [], none: 'Nothing <here>' }), /<p class="cs-none">Nothing &lt;here&gt;<\/p>/);
});

test('bigRowOf: only a row that opens, never a heading or a row out of range', () => {
  const open = () => {};
  const v = { rows: [{ head: true, text: 'Day', open }, { text: 'A', open }, { text: 'B' }] };
  assert.equal(core.bigRowOf(v, '1')?.text, 'A');
  for (const i of ['0', '2', '3', '-1', 'x', undefined, '1.5']) assert.equal(core.bigRowOf(v, i), null, String(i));
});

const chrome = findChrome();
describe('touch: Custom cards opened large, in a browser', { skip: !chrome && 'no Chrome' }, () => {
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
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&style=modern&preset=canvas&${q}`, { width: 1920, height: 1080 });
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const value = await p.eval(expr);
      const errors = p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite|Failed to load resource|net::ERR/.test(s));
      return { value, errors };
    } finally {
      await p.close();
    }
  }
  const wait = (ms) => `new Promise((r) => setTimeout(r, ${ms}))`;
  const tap = (el) => `(${el}).dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))`;
  const card = (kind) => `document.querySelector('.cv-item[data-kind="${kind}"] .cv-body')`;
  const SHEET = `(() => { const s = document.querySelector('#cal-sheet'); return s?.classList.contains('show') ? { card: s.querySelector('.cs-card').className, title: s.querySelector('.cs-title')?.textContent ?? '', rows: s.querySelectorAll('.cs-brow').length, buttons: s.querySelectorAll('button.cs-brow').length, heads: s.querySelectorAll('.cs-bhead').length, ev: !!s.querySelector('.cs-ev:not(.cs-cd)'), cd: !!s.querySelector('.cs-cd') } : null; })()`;
  const MARKED = `[...document.querySelectorAll('.cv-item.cv-big-on')].map((e) => e.dataset.kind).sort()`;

  test('countdowns: more than the card shows opens large, a countdown of it opens its own sheet, idle closes it', async () => {
    const { value, errors } = await open('shot=household&touch=1&touchIdle=900', `(async () => {
      const marked = ${MARKED};
      const shown = document.querySelectorAll('.cv-item[data-kind="countdowns"] .cd-card .cd:not([style*="none"])').length;
      ${tap(card('countdowns'))};
      await ${wait(200)};
      const big = ${SHEET};
      ${tap(`document.querySelector('#cal-sheet button.cs-brow[data-big="1"]')`)};
      await ${wait(200)};
      const one = ${SHEET};
      await ${wait(1500)};
      return { marked, shown, big, one, after: ${SHEET} };
    })()`);
    assert.deepEqual(errors, []);
    assert.ok(value.marked.includes('countdowns'), JSON.stringify(value.marked));
    // the clock and the weather never open large
    assert.ok(!value.marked.some((k) => /^(?:clock|weather|news)/.test(k)), JSON.stringify(value.marked));
    assert.ok(value.big, 'the large sheet opened');
    assert.match(value.big.card, /cs-big-card/);
    assert.equal(value.big.title, 'Countdowns');
    assert.ok(value.big.rows > value.shown, JSON.stringify(value));
    assert.equal(value.big.buttons, value.big.rows);
    assert.equal(value.one?.cd, true, JSON.stringify(value.one));
    assert.equal(value.after, null);
  });

  test('agenda: its days large, an event of it opens; a tap on an event of the card opens the event, not the list', async () => {
    const { value, errors } = await open('shot=kinds&touch=1', `(async () => {
      ${tap(card('calendar.agenda'))};
      await ${wait(200)};
      const big = ${SHEET};
      ${tap(`document.querySelector('#cal-sheet button.cs-brow')`)};
      await ${wait(200)};
      const ev = ${SHEET};
      ${tap(`document.querySelector('#cal-sheet .cs-close')`)};
      await ${wait(100)};
      ${tap(`document.querySelector('.cv-item[data-kind="calendar.agenda"] [data-eid]')`)};
      await ${wait(200)};
      return { big, ev, direct: ${SHEET} };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.big?.title, 'Agenda');
    assert.ok(value.big.heads >= 2, JSON.stringify(value.big));
    assert.ok(value.big.rows >= 4);
    assert.equal(value.ev?.ev, true, JSON.stringify(value.ev));
    assert.equal(value.direct?.ev, true);
    assert.doesNotMatch(value.direct.card, /cs-big-card/);
  });

  test('family: the chores list large (read only); a tap on a chore does not open it', async () => {
    const { value, errors } = await open('shot=family&touch=1', `(async () => {
      const marked = ${MARKED};
      ${tap(`document.querySelector('.cv-item[data-kind="family.chores"] [data-chore]')`)};
      await ${wait(200)};
      const chore = ${SHEET};
      ${tap(card('family.chores'))};
      await ${wait(200)};
      const big = ${SHEET};
      return { marked, chore, big, all: document.querySelectorAll('.cv-item[data-kind="family.chores"] .cvf-chore').length };
    })()`);
    assert.deepEqual(errors, []);
    assert.ok(value.marked.includes('family.chores'), JSON.stringify(value.marked));
    assert.equal(value.chore, null);
    assert.equal(value.big?.title, 'Chores');
    assert.equal(value.big.rows, value.all);
    assert.equal(value.big.buttons, 0);
  });

  test('touch off: no card is marked and a tap opens nothing', async () => {
    const { value, errors } = await open('shot=household&touch=0', `(async () => {
      const marked = ${MARKED};
      ${tap(card('countdowns'))};
      ${tap(card('meals.week'))};
      await ${wait(200)};
      return { marked, sheet: ${SHEET} };
    })()`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value.marked, []);
    assert.equal(value.sheet, null);
  });
});
