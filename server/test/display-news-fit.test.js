// The news bar under the calendar of the ready-made layouts (#63): its three lines (source, headline, summary) sit
// whole inside the bar on any screen, style and Text size, at rest and while a long headline slides; the bar does not
// change height or text size from one headline to the next; and text drawn taller than its sizes (another font, a
// browser that enlarges it) makes the bar taller instead of being cut (skipped without a browser).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { findChrome, launchChrome, startWeb } from './browser.js';

test('the browser does not enlarge text on its own (font boosting of Android Chrome and WebView)', () => {
  const css = fs.readFileSync(new URL('../../web/display/styles.css', import.meta.url), 'utf8');
  const html = /\nhtml \{[^}]*\}/.exec(css)?.[0] ?? '';
  assert.match(html, /-webkit-text-size-adjust: 100%;/);
  assert.match(html, /\btext-size-adjust: 100%;/);
});

// the bar and its lines: sizes, boxes, and whether a line cuts its own text
const STATE = `(() => {
  const news = document.querySelector('#news');
  const it = news.querySelector('.news-stage > .news-item:last-child');
  const nr = news.getBoundingClientRect();
  const lines = [...it.children].map((e) => {
    const r = e.getBoundingClientRect();
    return { c: e.className.split(' ')[0], fs: parseFloat(getComputedStyle(e).fontSize), top: r.top, bottom: r.bottom, h: r.height, sh: e.scrollHeight, ch: e.clientHeight };
  });
  return { h: nr.height, top: nr.top, bottom: nr.bottom, title: it.querySelector('.news-title').textContent, mq: !!it.querySelector('.news-title > .mq-in'), lines };
})()`;

const settle = (p, ms = 1500) => p.eval(`document.fonts.ready.then(() => new Promise((r) => setTimeout(r, ${ms})))`);

function assertInside(s, what) {
  assert.equal(s.lines.length, 3, `${what}: source, headline and summary`);
  for (const l of s.lines) {
    assert.ok(l.sh <= l.ch + 0.5, `${what}: ${l.c} cuts its own text (${l.sh} > ${l.ch})`);
    assert.ok(l.top >= s.top - 0.5 && l.bottom <= s.bottom + 0.5, `${what}: ${l.c} [${l.top}, ${l.bottom}] outside the bar [${s.top}, ${s.bottom}]`);
  }
}

const chrome = findChrome();
describe('the news bar fits its lines', { skip: !chrome && 'no Chrome' }, () => {
  let web, browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });
  const open = (q, width, height) => browser.page(`${web.url}/?demo=1&photos=0&lang=de&news=long&${q}`, { width, height });

  const CASES = [
    ['bigCalendar', 'modern', 1920, 1080, 1],
    ['bigCalendar', 'modern', 1920, 1080, 1.3],
    ['bigCalendar', 'modern', 1280, 720, 1.15],
    ['bigCalendar', 'classic', 1366, 768, 1.3],
    ['bigCalendar', 'classic', 3840, 2160, 1],
    ['leftRight', 'modern', 800, 1280, 1.3],
    ['bigCalendar', 'modern', 1024, 600, 1],
  ];
  for (const [preset, style, w, h, fs] of CASES) {
    test(`${preset} ${style} ${w}x${h} Text size ${fs}: whole lines, also while the headline slides`, async () => {
      const p = await open(`preset=${preset}&style=${style}&fs=${fs}`, w, h);
      try {
        await settle(p);
        const s = JSON.parse(JSON.stringify(await p.eval(STATE)));
        assert.match(s.title, /^Klimawandel/);
        assert.ok(s.mq, 'the long headline is set up to slide');
        assertInside(s, 'at rest');
        // halfway through its slide
        await p.eval(`(() => { for (const a of document.querySelector('#news .news-item:last-child .mq-in').getAnimations()) { a.pause(); a.currentTime = a.effect.getComputedTiming().duration * 0.5; } })()`);
        const mid = await p.eval(STATE);
        assertInside(mid, 'sliding');
        assert.equal(mid.h, s.h, 'the slide does not change the bar');
      } finally {
        await p.close();
      }
    });
  }

  test('the next headline (short, another length of summary) has the same sizes and the bar the same height', async () => {
    const p = await open('preset=bigCalendar&style=modern&newssec=5', 1920, 1080);
    try {
      await settle(p);
      const a = await p.eval(STATE);
      await p.eval('new Promise((r) => setTimeout(r, 6000))');
      const b = await p.eval(STATE);
      assert.notEqual(a.title, b.title, 'the next headline shows');
      assert.deepEqual(b.lines.map((l) => l.fs), a.lines.map((l) => l.fs), 'same text size');
      assert.deepEqual(b.lines.map((l) => l.h), a.lines.map((l) => l.h), 'same line heights');
      assert.equal(b.h, a.h, 'same bar height');
      assertInside(b, 'second headline');
    } finally {
      await p.close();
    }
  });

  test('text drawn larger than its sizes makes the bar taller, it is never cut', async () => {
    const p = await open('preset=bigCalendar&style=modern', 1920, 1080);
    try {
      await settle(p);
      const a = await p.eval(STATE);
      // what font boosting or a font with taller lines does: the lines come out about a third larger
      await p.eval(`(() => { const s = document.createElement('style'); s.textContent = '#news .news-h, #news .news-title, #news .news-sum { zoom: 1.35; }'; document.head.append(s); return new Promise((r) => setTimeout(r, 300)); })()`);
      const b = await p.eval(STATE);
      assertInside(b, 'larger text');
      assert.ok(b.h > a.h + 10, `the bar grew (${a.h} → ${b.h})`);
    } finally {
      await p.close();
    }
  });
});
