// Kids screens on a touch screen (#53, after Skylight's Routines): buttons on top show or hide each time of day and
// the chores on every card; when the whole day does not fit, the times of day not on now hide; nothing is cut off
// with "+N more" (the lists scroll); the idle time puts it all back. Without touch: no buttons, rows closer together
// before any goes. The Personalizado "Up for grabs" card is the Rutinas layout's card. Headless Chrome (skipped
// without one); the demo family with &chores=1.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

test('an emoji from the name of a routine, in the languages of the admin, only over the default star', async () => {
  const [{ guessEmoji, emojiForTitle }] = await loadWebModules('/web/admin/choreEmoji.ts');
  const want = {
    'Brush Teeth': '🪥', 'Lavarse los dientes': '🪥', 'Zähne putzen': '🪥', 'Make Bed': '🛏️', 'Hacer la cama': '🛏️', 'Pościel łóżko': '🛏️',
    'Empty the Dishwasher': '🍽️', 'Take Trash to Street': '🗑️', 'Piano Practice': '🎹', 'Sacar al perro': '🐕', 'Regar las plantas': '🌱',
    'Wash Baseboards': '🧽', 'Put away lunch after school': '🥪', 'School homework': '📚',
  };
  for (const [title, em] of Object.entries(want)) assert.equal(guessEmoji(title), em, title);
  assert.equal(guessEmoji(''), null);
  assert.equal(guessEmoji('Xyz'), null);
  // only the default ⭐ or the guess before are replaced; an emoji picked by hand stays
  assert.equal(emojiForTitle('⭐', '', 'Brush Teeth'), '🪥');
  assert.equal(emojiForTitle('🪥', 'Brush Teeth', 'Make Bed'), '🛏️');
  assert.equal(emojiForTitle('🪥', 'Brush Teeth', 'Xyz'), '⭐');
  assert.equal(emojiForTitle('🦄', 'Brush Teeth', 'Make Bed'), '🦄');
});

const chrome = findChrome();
describe('kids screens on a touch screen, in a browser', { skip: !chrome && 'no Chrome' }, () => {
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

  async function open(q, expr, size = { width: 1920, height: 1080 }) {
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&style=modern&chores=1&${q}`, size);
    try {
      await p.eval('document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 1500)))');
      const value = await p.eval(expr);
      const errors = p.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite/.test(s));
      return { value, errors };
    } finally {
      await p.close();
    }
  }

  const STATE = `(() => {
    const scope = document.querySelector('[data-tab-scope="kids"]');
    const shown = (g) => [...document.querySelectorAll('.k-card .k-slot[data-slot="' + g + '"]')].some((e) => e.offsetParent !== null);
    return {
      filter: !!document.querySelector('.k-tab.k-filter[data-kfilter]'),
      tabs: [...document.querySelectorAll('.k-tab[data-tab-to]')].map((b) => b.dataset.tabTo + ':' + b.getAttribute('aria-pressed')),
      hidden: [...scope.classList].filter((c) => c.startsWith('k-hide-')).sort(),
      more: [...document.querySelectorAll('.k-more')].map((e) => e.textContent).filter(Boolean),
      cut: [...document.querySelectorAll('.k-chore.fit-hide, .k-slot.k-fold, .k-card.k-squeeze')].length,
      morning: shown('morning'), evening: shown('evening'), chores: shown('chores'),
    };
  })()`;
  const tap = (sel) => `(async () => {
    document.querySelector('${sel}').dispatchEvent(new PointerEvent('pointerup', { bubbles: true }));
    await new Promise((r) => setTimeout(r, 200));
    return ${STATE};
  })()`;

  for (const [name, size] of [['landscape', undefined], ['portrait', { width: 1080, height: 1920 }]]) {
    test(`${name}: a button per time of day and the chores; at 18:46 the day does not fit, so morning and afternoon hide; nothing is cut`, async () => {
      const { value, errors } = await open('preset=kidsRoutines&touch=1&now=2026-03-04T18:46', STATE, size);
      assert.deepEqual(errors, []);
      assert.deepEqual(value.tabs, ['morning:false', 'afternoon:false', 'evening:true', 'any:true', 'chores:true']);
      // and the filter at the end (#53)
      assert.equal(value.filter, true);
      assert.deepEqual(value.hidden, ['k-hide-afternoon', 'k-hide-morning']);
      assert.deepEqual(value.more, []);
      assert.equal(value.cut, 0);
      assert.equal(value.morning, false);
      assert.equal(value.evening, true);
    });
  }

  test('a tap shows or hides a time of day on every card (one always stays), and the idle time puts it back', async () => {
    const { value, errors } = await open('preset=kidsRoutines&touch=1&now=2026-03-04T18:46&touchIdle=800', `(async () => {
      const t = ${tap('.k-tab[data-tab-to="morning"]')};
      const shownMorning = await t;
      const off = await ${tap('.k-tab[data-tab-to="evening"]')};
      await ${tap('.k-tab[data-tab-to="any"]')};
      await ${tap('.k-tab[data-tab-to="chores"]')};
      const last = await ${tap('.k-tab[data-tab-to="morning"]')};
      await new Promise((r) => setTimeout(r, 1500));
      return { shownMorning, off, last, idle: ${STATE} };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.shownMorning.morning, true);
    assert.ok(value.shownMorning.tabs.includes('morning:true'));
    assert.equal(value.off.evening, false);
    // morning was the last one on: it stays
    assert.deepEqual(value.last.tabs.filter((x) => x.endsWith(':true')), ['morning:true']);
    assert.deepEqual(value.idle.hidden, ['k-hide-afternoon', 'k-hide-morning']);
  });

  test('without touch: no buttons, nothing hidden by time of day, the routines layout as before', async () => {
    const { value, errors } = await open('preset=kidsRoutines&touch=0&now=2026-03-04T18:46', `({
      tabs: document.querySelectorAll('.k-tab').length,
      hide: [...document.querySelector('[data-tab-scope]').classList].filter((c) => c.startsWith('k-hide-')).length,
    })`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value, { tabs: 0, hide: 0 });
  });

  test("Personalizado: the up for grabs card is the Rutinas card; today's chores scroll on a touch screen", async () => {
    const { value, errors } = await open('preset=canvas&shot=grabs&touch=1&now=2026-03-04T18:46', `({
      grabs: !!document.querySelector('.cv-item[data-kind="family.grabs"] .k-grabs-card .k-meta'),
      avatars: document.querySelectorAll('.cv-item[data-kind="family.grabs"] .cvf-chore').length,
      scroll: document.querySelector('.cv-item[data-kind="family.chores"] .kf-list').classList.contains('k-scroll'),
      more: document.querySelector('.cv-item[data-kind="family.chores"] .kf-more')?.textContent ?? '',
    })`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value, { grabs: true, avatars: 0, scroll: true, more: '' });
  });
});
