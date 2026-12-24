// Touch, part 4 (#51): long lists scroll instead of being cut, a forecast day opens its hours, a headline opens whole,
// a photo opens whole. The server side: every forecast day carries its hours every 3 hours (WeatherDaily.hours). In
// headless Chrome on the demo (skipped without a browser): with touch on the side panel, the Per person columns and
// the Custom agenda keep every row and scroll, and go back to the top after the idle time (?touchIdle=); with touch
// off nothing of it is there.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { baseFromOpenMeteo, localizeWeather, mapOpenMeteo } from '../core/weather.js';
import { findChrome, launchChrome, startWeb } from './browser.js';

const here = path.dirname(fileURLToPath(import.meta.url));

test('a forecast day carries its hours every 3 hours, today from the current one; a day without hours has none', () => {
  const j = JSON.parse(fs.readFileSync(path.join(here, 'fixtures', 'weather', 'open-meteo-lisbon.json'), 'utf8'));
  const base = baseFromOpenMeteo(j, { tz: 'Europe/Lisbon' });
  const now = new Date(`${j.current.time}:00+01:00`);
  const w = localizeWeather(base, { lang: 'en', locationName: 'Lisbon', forecastDays: 5, now });
  for (const d of w.daily) {
    assert.ok(d.hours?.length, d.date);
    for (const h of d.hours) {
      assert.equal(h.time.slice(0, 10), d.date);
      assert.equal(Number(h.time.slice(11, 13)) % 3, 0, h.time);
      assert.ok(Date.parse(h.time) + 3 * 3600_000 > now.getTime(), h.time);
      assert.deepEqual(Object.keys(h).sort(), ['code', 'isDay', 'precipChance', 'temp', 'time']);
    }
  }
  assert.equal(w.daily[1].hours.length, 8);
  assert.ok(w.daily[0].hours.length <= 8);
  // the hours strip under the current weather is as it was
  assert.equal(w.hourly.length, 8);
  // hours for the first day only: the second day has no `hours` at all
  const one = mapOpenMeteo({
    utc_offset_seconds: 3600,
    current: { temperature_2m: 21, relative_humidity_2m: 60, apparent_temperature: 21, is_day: 1, weather_code: 2, wind_speed_10m: 10, wind_direction_10m: 0, pressure_msl: 1017, uv_index: 4 },
    daily: { time: ['2026-10-09', '2026-10-10'], weather_code: [2, 61], temperature_2m_max: [24, 20], temperature_2m_min: [14, 13], precipitation_probability_max: [5, 70], wind_speed_10m_max: [20, 30], sunrise: ['2026-10-09T07:36', '2026-10-10T07:37'], sunset: ['2026-10-09T19:05', '2026-10-10T19:03'] },
    hourly: { time: Array.from({ length: 24 }, (_, i) => `2026-10-09T${String(i).padStart(2, '0')}:00`), temperature_2m: Array(24).fill(20), weather_code: Array(24).fill(1), precipitation_probability: Array(24).fill(0), is_day: Array(24).fill(1) },
  }, { lang: 'es', locationName: 'Lisbon', forecastDays: 5, now: new Date('2026-10-09T10:30:00+01:00') });
  assert.deepEqual(one.daily[0].hours.map((h) => h.time.slice(11, 16)), ['09:00', '12:00', '15:00', '18:00', '21:00']);
  assert.equal('hours' in one.daily[1], false);
});

const chrome = findChrome();
describe('touch: lists that scroll, the hours of a day, a headline, a photo, in a browser', { skip: !chrome && 'no Chrome' }, () => {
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
    // a fixed time: with no event left in the day the demo has one row less, and the side panel fits
    const p = await browser.page(`${web.url}/?demo=1&lite=1&lang=en&style=modern&now=2026-10-09T10:43&${q}`, size);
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
  const LISTS = `(() => [...document.querySelectorAll('.t-scroll')].map((e) => ({ cls: e.className, over: e.scrollHeight > e.clientHeight + 2, top: e.scrollTop })))()`;

  test('the side panel: what does not fit scrolls (nothing dropped), holds the carousel while away, back to the top when idle', async () => {
    const { value, errors } = await open('preset=leftRight&touch=1&touchIdle=800', `(async () => {
      const mid = document.querySelector('.side-mid');
      const before = { scroll: mid.classList.contains('t-scroll'), over: mid.scrollHeight > mid.clientHeight + 2, fit3: document.getElementById('app').classList.contains('fit-3'), down: mid.classList.contains('t-more-down') };
      mid.scrollTop = 80;
      mid.dispatchEvent(new Event('scroll'));
      await ${wait(100)};
      const moved = { top: mid.scrollTop, up: mid.classList.contains('t-more-up') };
      await ${wait(1500)};
      return { before, moved, after: mid.scrollTop };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.before.scroll, true, JSON.stringify(value));
    assert.equal(value.before.over, true);
    assert.equal(value.before.fit3, false);
    assert.equal(value.before.down, true);
    assert.ok(value.moved.top > 0);
    assert.equal(value.moved.up, true);
    assert.equal(value.after, 0);
  });

  test('touch off: nothing scrolls, the side panel drops what does not fit as before', async () => {
    const { value, errors } = await open('preset=leftRight&touch=0', `(() => ({ lists: ${LISTS}, wday: document.querySelectorAll('[data-wday]').length, newsTap: !!document.querySelector('.news-tap') }))()`);
    assert.deepEqual(errors, []);
    assert.deepEqual(value.lists, []);
    assert.equal(value.wday, 0);
    assert.equal(value.newsTap, false);
  });

  test('Per person: every row stays and the columns scroll', async () => {
    const on = await open('preset=people&touch=1', `(() => ({ cols: document.querySelectorAll('.pp-col').length, lists: ${LISTS}, cut: document.querySelectorAll('.pp-col .fit-hide').length }))()`);
    assert.deepEqual(on.errors, []);
    assert.equal(on.value.lists.length, on.value.cols);
    assert.ok(on.value.lists.every((l) => l.cls.includes('pp-col')));
    assert.equal(on.value.cut, 0);
    const off = await open('preset=people&touch=0', LISTS);
    assert.deepEqual(off.value, []);
  });

  test('Custom: an agenda card longer than its box keeps every day and scrolls; off, it is cut as before', async () => {
    const on = await open('preset=canvas&shot=calendars&touch=1', `(() => ({ lists: ${LISTS}, cut: document.querySelectorAll('.cv-agenda .cv-fit-hide').length }))()`);
    assert.deepEqual(on.errors, []);
    assert.ok(on.value.lists.some((l) => l.cls.includes('agenda') && l.over), JSON.stringify(on.value));
    assert.equal(on.value.cut, 0);
    const off = await open('preset=canvas&shot=calendars&touch=0', `(() => ({ lists: ${LISTS}, cut: document.querySelectorAll('.cv-agenda .cv-fit-hide').length }))()`);
    assert.deepEqual(off.value.lists, []);
    assert.ok(off.value.cut > 0);
  });

  test('the weather: a forecast day opens its hours; the sheet closes after the idle time', async () => {
    const { value, errors } = await open('preset=leftRight&touch=1&touchIdle=800', `(async () => {
      const days = [...document.querySelectorAll('[data-wday]')].map((e) => e.dataset.wday);
      ${up('[data-wday]')};
      await ${wait(200)};
      const s = document.querySelector('#cal-sheet');
      const open = { show: s.classList.contains('show'), card: s.querySelector('.cs-card').className, hours: s.querySelectorAll('.cs-wx-hours .h').length, title: s.querySelector('.cs-title').textContent, hl: s.querySelector('.cs-wx-hl').textContent };
      await ${wait(1500)};
      return { days, open, closed: !s.classList.contains('show') };
    })()`);
    assert.deepEqual(errors, []);
    assert.ok(value.days.length >= 3);
    assert.equal(value.open.show, true);
    assert.match(value.open.card, /cs-wx-card/);
    assert.equal(value.open.hours, 8);
    assert.match(value.open.title, /Thursday|Tomorrow/);
    assert.match(value.open.hl, /H\s*\d+°\s*L\s*\d+°/);
    assert.equal(value.closed, true);
  });

  test('the news: a tap opens the headline whole; the arrows go to the next and back round', async () => {
    const { value, errors } = await open('preset=leftRight&touch=1', `(async () => {
      const ticker = document.querySelector('.news-item:last-child .news-title').textContent;
      ${up('.news-tap .news-item:last-child')};
      await ${wait(200)};
      const s = document.querySelector('#cal-sheet');
      const first = { title: s.querySelector('.cs-title').textContent, n: s.querySelector('.cs-news-n').textContent, sum: !!s.querySelector('.cs-news-sum') };
      ${up('#cal-sheet [data-news-step="1"]')};
      await ${wait(100)};
      const next = s.querySelector('.cs-news-n').textContent;
      ${up('#cal-sheet [data-news-step="-1"]')};
      ${up('#cal-sheet [data-news-step="-1"]')};
      await ${wait(100)};
      const back = s.querySelector('.cs-news-n').textContent;
      ${up('#cal-sheet .cs-close')};
      await ${wait(100)};
      return { ticker, first, next, back, closed: !s.classList.contains('show') };
    })()`);
    assert.deepEqual(errors, []);
    assert.equal(value.first.title, value.ticker);
    assert.equal(value.first.sum, true);
    const [i, n] = value.first.n.split('/').map((x) => Number(x.trim()));
    assert.ok(n > 1);
    assert.equal(value.next, `${(i % n) + 1} / ${n}`);
    assert.equal(value.back, `${((i - 2 + n) % n) + 1} / ${n}`);
    assert.equal(value.closed, true);
  });

  test('the Photo frame: a tap on the photo opens it whole; a tap on its clock does not', async () => {
    const { value, errors } = await open('preset=photoFrame&touch=1', `(async () => {
      for (let i = 0; i < 30 && !document.querySelector('#photo-meta, .photo-meta'); i++) await ${wait(100)};
      ${up('.pf-card')};
      await ${wait(150)};
      const s = document.querySelector('#cal-sheet');
      const card = !!s?.classList.contains('show');
      ${up('#view')};
      await ${wait(150)};
      return { card, show: document.querySelector('#cal-sheet').classList.contains('show'), img: document.querySelector('#cal-sheet .cs-photo img')?.getAttribute('src') ?? null };
    })()`);
    assert.deepEqual(errors.filter((e) => !/Failed to load resource|net::ERR/.test(e)), []);
    assert.equal(value.card, false);
    // (the demo's photos come from the internet, which the test browser has not: whether one was put on screen
    // depends on that; when one was, the sheet shows it)
    if (value.show) assert.ok(value.img);
  });
});
