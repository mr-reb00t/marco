// A kid's goal and rewards asked for from a phone on the screens (#53), in the demo (&goals=1: Lucía saves for the
// film and asked for it, Mateo saves for the Lego): a small line with the goal on the Rutinas cards, the goal as the
// next reward with a 🎯, and in "All rewards" the goal marked on the kid's bar with ⏳ for a request that waits.
// Without goals nothing changes. Headless Chrome on the demo (skipped without a browser).
import { describe, before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const chrome = findChrome();
describe('goals on the screens, in a browser', { skip: !chrome && 'no Chrome' }, () => {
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
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&style=modern&${q}`, { width: 1920, height: 1080 });
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const value = await p.eval(expr);
      const errors = p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s));
      return { value, errors };
    } finally {
      await p.close();
    }
  }

  const routines = `(() => [...document.querySelectorAll('.k-card[data-member]')].map((c) => {
    const g = c.querySelector('.k-meta .k-goal');
    return { id: c.dataset.member, goal: g ? { text: g.textContent.trim(), asked: !!g.querySelector('.k-asked'), ready: g.classList.contains('is-ready'), title: g.title } : null };
  }))()`;

  test('the Rutinas layout: a goal line on the kids who have one, a check and an hourglass when ready and asked', async () => {
    const { value, errors } = await open('preset=kidsRoutines&goals=1', routines);
    assert.deepEqual(errors, []);
    const by = Object.fromEntries(value.map((x) => [x.id, x.goal]));
    assert.equal(by.m_lucia.ready, true);
    assert.equal(by.m_lucia.asked, true);
    assert.match(by.m_lucia.title, /Their goal: Elegir la peli/);
    assert.equal(by.m_mateo.ready, false);
    assert.match(by.m_mateo.text, /to go/);
    assert.equal(by.m_sofia, null);
    assert.equal(by.m_papa, null);
    // without goals: as before
    const plain = await open('preset=kidsRoutines', routines);
    assert.ok(plain.value.every((x) => x.goal === null));
  });

  test('the Rewards card: the goal is the next reward (🎯), and "All rewards" marks it and the request', async () => {
    const { value, errors } = await open('preset=canvas&shot=rewards&goals=1', `(() => {
      const next = [...document.querySelectorAll('.kf-reward')].map((r) => ({ goal: r.classList.contains('is-goal'), title: r.querySelector('.kf-rw-t').textContent.trim() }));
      const cat = document.querySelector('.kf-cat');
      return {
        next,
        goals: [...cat.querySelectorAll('.kf-cat-kid.is-goal')].map((k) => k.closest('.kf-cat-row').querySelector('.kf-cat-t').textContent + '|' + k.querySelector('.kf-cat-who').textContent),
        asked: [...cat.querySelectorAll('.kf-cat-asked')].map((k) => k.closest('.kf-cat-kid').title),
      };
    })()`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value.next.map((x) => x.goal), [true, true, false]);
    assert.match(value.next[1].title, /Un set de construcción/);
    assert.deepEqual(value.goals, ['Elegir la peli del viernes|🦊', 'Un set de construcción|🐻']);
    assert.equal(value.asked.length, 1);
    assert.match(value.asked[0], /Lucía · Their goal · Waiting for a grown-up/);
    const plain = await open('preset=canvas&shot=rewards', `document.querySelectorAll('.kf-cat-kid.is-goal, .kf-cat-asked, .kf-reward.is-goal').length`);
    assert.equal(plain.value, 0);
  });

  test('the Custom family cards: the goal on the leaderboard and a Rutinas card', async () => {
    const { value, errors } = await open('preset=canvas&shot=family&goals=1', `(() => ({
      board: [...document.querySelectorAll('.cvf-rank')].map((r) => !!r.querySelector('.k-goal')),
      card: !!document.querySelector('.cvf-cards .k-meta .k-goal'),
      over: [...document.querySelectorAll('.cvf-rank')].some((r) => r.scrollWidth > r.clientWidth + 1),
    }))()`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value.board, [true, true, false]);
    assert.equal(value.card, true);
    assert.equal(value.over, false);
  });
});
