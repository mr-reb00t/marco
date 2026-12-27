// The quiet notices (reminders) and the weather warnings on the display: a reminder takes a place in the page where the
// layout has one and is a small notice in the corner where it has not; the warning pill shows whole.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const skip = findChrome() ? false : 'no Chrome';
let web;
let chrome;
before(async () => { if (!skip) { web = await startWeb(); chrome = await launchChrome(); } });
after(async () => { await chrome?.close(); await web?.close(); });

async function open(query, size) {
  const p = await chrome.page(`${web.url}?demo=1&lang=es&${query}`, size);
  const until = Date.now() + 15_000;
  while (Date.now() < until && !(await p.eval(`!!document.querySelector('.sched-quiet, .an.quiet')`))) await new Promise((r) => setTimeout(r, 150));
  // the notice's entrance
  await new Promise((r) => setTimeout(r, 1500));
  return p;
}
const boxes = `JSON.stringify((() => {
  const seen = (s) => [...document.querySelectorAll(s)].filter((n) => n.offsetParent && n.getBoundingClientRect().height > 0);
  const over = (a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return x.left < y.right - 2 && y.left < x.right - 2 && x.top < y.bottom - 2 && y.top < x.bottom - 2; };
  const page = seen('.sched-quiet'), corner = seen('.an.quiet'), cal = seen('#calendar')[0];
  const pill = seen('.wrn-pill')[0];
  return { page: page.map((n) => n.textContent.trim()), corner: corner.length, overCalendar: !!cal && [...page, ...corner].some((n) => over(n, cal)),
    pill: pill && [...pill.children].map((n) => n.textContent.trim()).filter(Boolean), pillCut: pill && pill.scrollHeight > pill.clientHeight + 2 };
})())`;

for (const [name, size] of [['landscape', { width: 1920, height: 1080 }], ['portrait', { width: 1080, height: 1920 }]]) {
  test(`${name}: the reminder is in the page, not over the calendar, and the warning pill is whole`, { skip }, async () => {
    const p = await open('warn=orange&announce=reminder', size);
    const r = JSON.parse(await p.eval(boxes));
    await p.close();
    assert.equal(r.page.length, 1);
    assert.match(r.page[0], /^\S+\s*En \d+ minutos: Dentista/);
    assert.equal(r.corner, 0);
    assert.equal(r.overCalendar, false);
    assert.equal(r.pill[0], 'Aviso naranja: viento');
    assert.equal(r.pill.length, 3);
    assert.equal(r.pillCut, false);
  });
}

test('Personalizado: the reminder is one small notice in the corner', { skip }, async () => {
  const p = await open('preset=canvas&shot=notices&announce=leave', { width: 1920, height: 1080 });
  const r = JSON.parse(await p.eval(boxes));
  await p.close();
  assert.deepEqual([r.page.length, r.corner], [0, 1]);
});
