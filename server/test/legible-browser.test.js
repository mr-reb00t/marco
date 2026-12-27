// The Simple day layout and the reading switches in headless Chrome: the texts of the layout fit in both orientations and
// sizes in the longest languages, easier reading has no small letters, capitals or moving text, high contrast puts solid
// surfaces under readable text, less motion leaves nothing moving, and without them the page is as it was. Skipped
// without a browser (set CHROME_PATH).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const chrome = findChrome();
const READY = `(async () => {
  const end = Date.now() + 12000;
  while (document.querySelector('#app.booting') && Date.now() < end) await new Promise((r) => setTimeout(r, 50));
  await document.fonts.ready;
  await new Promise((r) => setTimeout(r, 500));
})()`;

describe('easier screens in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let web, browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });
  const open = async (query, width = 1920, height = 1080) => {
    const p = await browser.page(`${web.url}/?demo=1&lite=0&soft=0&now=2026-10-15T08:42Z&photos=0&${query}`, { width, height });
    await p.eval(READY);
    return p;
  };

  test('Simple day: nothing is cut or outside its box, with everything on, at four sizes', async () => {
    for (const lang of ['es', 'pl', 'de']) {
      for (const [w, h] of [[1920, 1080], [1080, 1920], [1280, 800], [800, 1280]]) {
        const p = await open(`shot=1&preset=simpleDay&lang=${lang}&msg=1&dayFace=1&dayLater=1`, w, h);
        try {
          const r = await p.eval(`(() => {
            const out = [], min = [];
            for (const sel of ['.sd-when', '.sd-next', '.sd-extra']) {
              const box = document.querySelector(sel), R = box.getBoundingClientRect();
              if (!R.width) { out.push(sel + ' missing'); continue; }
              if (box.scrollWidth > box.clientWidth + 1 || box.scrollHeight > box.clientHeight + 1) out.push(sel + ' cut');
              for (const el of box.querySelectorAll('div, p, h2')) {
                if (!el.textContent.trim()) continue;
                const q = el.getBoundingClientRect();
                if (q.left < R.left - 1 || q.right > R.right + 1 || q.top < R.top - 1 || q.bottom > R.bottom + 1) out.push(sel + ' > .' + el.className + ' outside');
                if (el.matches('p, h2')) min.push(parseFloat(getComputedStyle(el).fontSize));
              }
              if (R.left < 0 || R.top < 0 || R.right > innerWidth + 1 || R.bottom > innerHeight + 1) out.push(sel + ' off the screen');
            }
            return { out, min: Math.min(...min) / Math.min(innerWidth, innerHeight) };
          })()`);
          assert.deepEqual(r.out, [], `${lang} ${w}x${h}`);
          assert.ok(r.min >= 0.024, `${lang} ${w}x${h}: the smallest text is ${(r.min * 100).toFixed(1)}% of the short side`);
        } finally {
          await p.close();
        }
      }
    }
  });

  // every visible piece of text of the page
  const TEXTS = `(() => {
    const out = [], walk = document.createTreeWalker(document.querySelector('#app'), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const el = walk.currentNode.parentElement, text = walk.currentNode.nodeValue.trim();
      if (!text || !/[\\p{L}\\p{N}]/u.test(text) || !el.getClientRects().length || el.closest('svg')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      let bg = null, solid = false;
      for (let x = el; x && !solid; x = x.parentElement) {
        const c = getComputedStyle(x), n = (c.backgroundColor.match(/[\\d.]+/g) || []).map(Number);
        if (n.length >= 3 && (n[3] ?? 1) === 1) { solid = true; bg = c.backgroundColor; }
      }
      out.push({ text: text.slice(0, 30), cls: String(el.className), size: parseFloat(cs.fontSize), caps: cs.textTransform, family: cs.fontFamily, color: cs.color, bg });
    }
    return { rem: parseFloat(getComputedStyle(document.documentElement).fontSize), texts: out };
  })()`;

  // (thin: the typeface has no weight under 400, whatever a rule asks for)
  test('easier reading: the legible typeface, no small letters, no capitals, no moving text', async () => {
    for (const q of ['preset=bigCalendar', 'preset=today']) {
      const p = await open(`easy=1&${q}`);
      try {
        const { rem, texts } = await p.eval(TEXTS);
        assert.ok(texts.length > 15, q);
        const bad = texts.filter((x) => x.size < 2 * rem - 0.5 || x.caps === 'uppercase' || !/^"?Marco (Digits|Legible)/.test(x.family));
        assert.deepEqual(bad.slice(0, 5), [], q);
        assert.equal(await p.eval(`document.querySelectorAll('.mq, .mqv').length`), 0);
      } finally {
        await p.close();
      }
    }
  });

  test('high contrast: every text is on a solid surface it reads well on, in the light and the dark theme', async () => {
    const lum = (s) => {
      const c = s.match(/[\d.]+/g).slice(0, 3).map((v) => (/^color\(/.test(s) ? +v : v / 255)).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    for (const q of ['theme=dark', 'theme=light']) {
      const p = await open(`contrast=1&preset=bigCalendar&${q}`);
      try {
        const { texts } = await p.eval(TEXTS);
        const bad = texts.map((x) => {
          const a = lum(x.color), b = x.bg ? lum(x.bg) : null;
          return { ...x, ratio: b === null ? 0 : (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
        }).filter((x) => x.ratio < 7);
        assert.deepEqual(bad.slice(0, 5).map((x) => [x.text, x.cls, x.color, x.bg, x.ratio]), [], q);
      } finally {
        await p.close();
      }
    }
  });

  test('high contrast: a surface with a colour of its own keeps the ink that goes on it', async () => {
    const lum = (s) => { const c = s.match(/[\d.]+/g).slice(0, 3).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    const card = (kind, size) => `preset=canvas&style=modern&shot=${encodeURIComponent(`size:${kind}:${size}:landscape:none:photo`)}`;
    for (const [q, on, text] of [
      ['preset=bigCalendar&style=modern&warn=yellow', '#weather .wrn-pill', 'b'],
      [card('note', 's'), '.nt.is-yellow', '.nt-text'],
      [card('note', 's'), '.nt.is-white', '.nt-text'],
      [`${card('family.shifts', 's')}&now=2026-10-15T15:42Z`, '.sh-cell:not(.is-past) > .sh-c', ''],
      ['preset=bigCalendar&style=modern&touch=1&timers=1', '#alerts .an-acts .is-main', ''],
    ]) {
      for (const theme of ['dark', 'light']) {
        // (a warning ends by the real clock, so its page keeps it)
        const p = await browser.page(`${web.url}/?demo=1&lite=0&soft=0&photos=0&contrast=1&theme=${theme}&${q}`, { width: 1920, height: 1080 });
        try {
          await p.eval(READY);
          if (on.startsWith('#alerts')) await p.eval(`(async () => { (await import('/display/timers.ts')).timers.start(5000, 'Pasta'); const end = Date.now() + 12000; while (!document.querySelector('${on}') && Date.now() < end) await new Promise((r) => setTimeout(r, 100)); await new Promise((r) => setTimeout(r, 800)); })()`);
          const seen = await p.eval(`[...document.querySelectorAll(${JSON.stringify(on)})].map((e) => [getComputedStyle(e).backgroundColor, getComputedStyle(${text ? `e.querySelector('${text}')` : 'e'}).color])`);
          assert.ok(seen.length, `${on} is there`);
          for (const [bg, fg] of seen) {
            const [a, b] = [lum(bg), lum(fg)];
            assert.ok((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5, `${theme} ${on}: ${fg} on ${bg}`);
          }
        } finally {
          await p.close();
        }
      }
    }
  });

  test('less motion: nothing on the page moves', async () => {
    const p = await open('still=1&preset=bigCalendar');
    try {
      // what began before the settings arrived ends; anything that goes round stays in the list
      const running = `document.getAnimations().filter((a) => a.playState === 'running').map((a) => (a.animationName || a.transitionProperty || 'script') + ' ' + (a.effect.target?.id || a.effect.target?.className))`;
      let moving;
      for (const end = Date.now() + 9000; Date.now() < end;) {
        moving = await p.eval(running);
        if (!moving.length) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      assert.deepEqual(moving, []);
    } finally {
      await p.close();
    }
  });

  test('a screen that never asked for them has none of their classes nor their typeface', async () => {
    const p = await open('preset=bigCalendar');
    try {
      const r = await p.eval(`({ cls: [...document.documentElement.classList, ...document.querySelector('#app').classList].filter((c) => ['hc', 'easy', 'less-motion'].includes(c)), fonts: [...document.fonts].filter((f) => /Marco/.test(f.family) && f.status !== 'unloaded').length })`);
      assert.deepEqual(r, { cls: [], fonts: 0 });
    } finally {
      await p.close();
    }
  });
});
