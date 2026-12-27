// The household cards on screen: the guest wifi's code as it is drawn is the one a phone reads; a finger writes on a
// note, undoes and clears it, only where the screen lets it; a child's card moves on to the next school day; every
// option of each card fits its smallest and largest boxes. Skipped without Chrome.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CANVAS_KINDS } from '../core/canvasCore.js';
import { findChrome, launchChrome, startWeb } from './browser.js';
import { decodeQr, modulesOfSvg } from './qrDecode.js';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
// the same check as the flexible sizes sweep (one source of truth for "fits")
const CHECK = eval(read('server/test/display-canvas-flex.test.js').match(/const CHECK = (`[\s\S]*?`);/)[1]);
/** What the page said is wrong (not the dev server's own client, which has no socket here). */
const errorsOf = (p) => p.errors().map((e) => JSON.stringify(e.params)).filter((e) => !/vite/i.test(e));
const settle = 'document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1200)))';
/** A tap on `sel`, and a line drawn over the sheet from one share of it to another. */
const HANDS = `(() => {
  const at = (el, type, x, y, id) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerId: id, pointerType: 'touch', button: 0, clientX: x, clientY: y }));
  window.tapOn = async (sel) => {
    const el = document.querySelector(sel);
    const r = el.getBoundingClientRect();
    at(el, 'pointerdown', r.left + r.width / 2, r.top + r.height / 2, 3);
    at(el, 'pointerup', r.left + r.width / 2, r.top + r.height / 2, 3);
    await new Promise((d) => setTimeout(d, 600));
  };
  window.drawLine = async (a, b) => {
    const el = document.querySelector('.nts-stage');
    const r = document.querySelector('.nts-sheet').getBoundingClientRect();
    const p = (k) => [r.left + r.width * (a[0] + (b[0] - a[0]) * k), r.top + r.height * (a[1] + (b[1] - a[1]) * k)];
    at(el, 'pointerdown', ...p(0), 7);
    for (let i = 1; i <= 20; i++) at(el, 'pointermove', ...p(i / 20), 7);
    at(el, 'pointerup', ...p(1), 7);
    await new Promise((d) => setTimeout(d, 300));
  };
  window.ink = () => [document.querySelectorAll('.cv-item .nt-ink')[0]?.querySelectorAll('path').length ?? 0, document.querySelectorAll('.nts-old path').length];
})()`;

const chrome = findChrome();
describe('the household cards in a browser', { skip: !chrome && 'no Chrome' }, () => {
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
  async function open(shot, { now = '2026-10-15T08:12', q = '', portrait = false } = {}) {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&preset=canvas&lang=es&now=${now}&shot=${shot}${q}`, portrait ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 });
    await p.eval(settle);
    return p;
  }

  test('a shopping list keeps its own look next to the shifts (both style sheets are on the page)', async () => {
    const p = await open('shopping');
    try {
      const r = await p.eval(`(() => {
        const card = document.querySelector('.cv-todo .is-shop');
        const box = card.querySelector('.sh-c').getBoundingClientRect(), all = card.getBoundingClientRect();
        const [name, count] = ['.sh-t', '.sh-n'].map((s) => card.querySelector(s).getBoundingClientRect());
        return { fills: box.width / all.width, sameLine: Math.abs((name.top + name.bottom) / 2 - (count.top + count.bottom) / 2), columns: new Set([...card.querySelectorAll('.sh-g')].map((g) => Math.round(g.getBoundingClientRect().left))).size };
      })()`);
      assert.ok(r.fills > 0.9 && r.sameLine < 4 && r.columns >= 2, JSON.stringify(r));
    } finally {
      await p.close();
    }
  });

  test('the code on screen reads as the network, dark on white with its margin, on both themes', async () => {
    for (const theme of ['dark', 'light']) {
      const p = await open('size:wifi:xs:landscape:none:ambient', { q: `&theme=${theme}` });
      try {
        const svg = await p.eval("document.querySelector('.wf-qr svg').outerHTML");
        assert.equal(decodeQr(modulesOfSvg(svg)), 'WIFI:T:WPA;S:Casa Invitados;P:girasol-2026;;');
        assert.match(svg, /<rect[^>]*fill="#fff"/);
        // even in the smallest box: 13 cm across on a 24 inch screen would be plenty, 3 px a module is what a phone needs
        const px = await p.eval("(() => { const s = document.querySelector('.wf-qr svg'); return s.getBoundingClientRect().width / s.viewBox.baseVal.width; })()");
        assert.ok(px >= 3, `${px} px a module`);
      } finally {
        await p.close();
      }
    }
  });

  test('a finger writes on a note: each line on the card at once, undo, and two taps to clear', async () => {
    const p = await open('size:note:l:landscape:none:ambient');
    try {
      await p.eval(HANDS);
      assert.deepEqual(await p.eval('ink()'), [2, 0]);
      await p.eval("tapOn('.nt-tap')");
      assert.deepEqual(await p.eval('ink()'), [2, 2]);
      await p.eval("tapOn('.nts-c[data-c=\"3\"]')");
      await p.eval('drawLine([0.2, 0.3], [0.7, 0.5])');
      assert.deepEqual(await p.eval('ink()'), [3, 3]);
      // where the finger went, in the colour picked, on the card too
      const [color, box] = await p.eval("(() => { const l = [...document.querySelectorAll('.cv-item .nt-ink')[0].querySelectorAll('path')].at(-1); const b = l.getBBox(); const v = l.ownerSVGElement.viewBox.baseVal; return [l.getAttribute('stroke'), [b.x / v.width, b.y / v.height, (b.x + b.width) / v.width, (b.y + b.height) / v.height]]; })()");
      assert.equal(color, '#30a46c');
      [0.2, 0.3, 0.7, 0.5].forEach((v, i) => assert.ok(Math.abs(box[i] - v) < 0.01, `${box}`));
      await p.eval("tapOn('[data-do=\"undo\"]')");
      assert.deepEqual(await p.eval('ink()'), [2, 2]);
      await p.eval("tapOn('[data-do=\"clear\"]')");
      assert.deepEqual(await p.eval('ink()'), [2, 2], 'one touch does not lose a drawing');
      await p.eval("tapOn('[data-do=\"clear\"]')");
      assert.deepEqual(await p.eval('ink()'), [0, 0]);
      assert.deepEqual(errorsOf(p), []);
    } finally {
      await p.close();
    }
  });

  test('a private screen shows no note, no shifts and no timetable', async () => {
    for (const kind of ['note', 'family.shifts', 'family.timetable']) {
      const p = await open(`size:${kind}:m:landscape:none:ambient`, { q: '&private=1' });
      try {
        const text = await p.eval("document.querySelector('.cv-item').textContent");
        assert.ok(!/lasaña|Mañana \\d|Lengua|Mates/.test(text), text);
        assert.equal(await p.eval("document.querySelectorAll('.nt-tap').length"), 0);
      } finally {
        await p.close();
      }
    }
  });

  test('the timetable follows the day: today\'s with what to bring, then tomorrow\'s once it is over, Monday\'s on Friday evening', async () => {
    const see = async (now) => {
      const p = await open('size:family.timetable:m:landscape:none:ambient', { now });
      try {
        return await p.eval("(() => { const k = document.querySelector('.tt-kid'); return [k.querySelector('.tt-dn').textContent, k.querySelectorAll('.tt-row.is-now').length, k.querySelector('.tt-bring')?.textContent ?? '', k.querySelector('.tt-s').textContent]; })()");
      } finally {
        await p.close();
      }
    };
    // the demo's clock is UTC, its screen an hour ahead; Lucía: Thursday from 9:00 to 13:30, Friday with sports
    assert.deepEqual(await see('2026-10-15T07:12'), ['Hoy', 0, '🎒Hoy, llevar: flauta', 'Lengua']);
    assert.deepEqual(await see('2026-10-15T08:12'), ['Hoy', 1, '', 'Lengua']);
    assert.deepEqual(await see('2026-10-15T17:12'), ['Mañana', 0, '🎒Mañana, llevar: ropa de deporte', 'Mates']);
    assert.deepEqual(await see('2026-10-16T17:12'), ['Lunes', 0, '', 'Lengua']);
  });

  for (const portrait of [false, true]) {
    test(`${portrait ? 'portrait' : 'landscape'}: every option of each card fits its smallest and its largest box, evening and morning`, async () => {
      for (const kind of ['moon', 'wifi', 'bins', 'note', 'family.shifts', 'family.timetable']) {
        const sizes = CANVAS_KINDS[kind].sizes;
        for (const [size, now] of [[sizes[0], '2026-10-15T07:12'], [sizes.at(-1), '2026-10-15T17:12']]) {
          const p = await open(`size:${kind}:${size}:${portrait ? 'portrait' : 'landscape'}:none:photo`, { now, portrait });
          try {
            const cards = (await p.eval(CHECK)).filter((c) => c.kind === kind);
            assert.ok(cards.length, `${kind} ${size}: drawn`);
            for (const c of cards) assert.deepEqual([c.cramped, c.cut], [false, []], `${kind} ${size}: ${JSON.stringify(c)}`);
            assert.deepEqual(errorsOf(p), []);
          } finally {
            await p.close();
          }
        }
      }
    });
  }
});
