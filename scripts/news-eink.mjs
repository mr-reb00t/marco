#!/usr/bin/env node
// The picture of an e-ink panel for "What's new" (web/admin/news/<version>/eink/<language>.png): the server's own e-ink
// image (server/eink/) with the demo's family, on a day that does not change. Black and white, a few KB each. Run it
// again if the design of the image changes:  node scripts/news-eink.mjs 1.0.0
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LANGS, t } from '../server/core/lib/i18n.js';
import { daysBetween } from '../server/core/lib/tz.js';
import { layoutEink } from '../server/eink/layout.js';
import { renderEink } from '../server/eink/render.js';
import { drawable } from '../server/eink/text.js';
import { loadWebModules } from '../server/test/webModules.js';

const version = process.argv[2];
const dir = fileURLToPath(new URL(`../web/admin/news/${version}/`, import.meta.url));
if (!version || !fs.existsSync(dir)) {
  console.error('usage: node scripts/news-eink.mjs <version of web/admin/news>');
  process.exit(1);
}
process.env.TZ = 'Europe/Lisbon';
const now = new Date('2027-05-13T09:12:00Z');
const today = '2027-05-13';
fs.mkdirSync(`${dir}eink`, { recursive: true });
for (const lang of LANGS) {
  // the demo reads its language from the address when it loads: a fresh copy for each
  globalThis.location = { search: `?demo=1&todo=1&lang=${lang}` };
  const [mock] = await loadWebModules('/web/display/mock.ts');
  const all = mock.mockEvents(now).events;
  const w = mock.mockWeather(now);
  const next = all.filter((e) => e.kind === 'birthdays' && e.start > today).sort((a, b) => (a.start < b.start ? -1 : 1))[0];
  const { todo } = mock.mockConfig();
  const data = {
    lang, tz: 'Europe/Lisbon', today, now: now.getTime(), colors: false, format24: true, showAmPm: false, showEndTime: false, showLocation: false, lock: false,
    // (the holiday lets of the demo are for a long calendar)
    events: all.filter((e) => e.kind !== 'airbnb'),
    weather: { temp: w.current.temp, code: w.current.code, isDay: true, description: w.current.description || '', min: w.today?.min, max: w.today?.max, precipChance: w.today?.precipChance ?? null, place: '', source: '', daily: Object.fromEntries(w.daily.filter((d) => d.date > today).map((d) => [d.date, { code: d.code, min: d.min, max: d.max }])) },
    birthday: { name: `${drawable(next.title, 'bold')} (${next.age})`, date: next.start, days: daysBetween(today, next.start) },
    todo: { title: t('todoList', lang), items: todo.items.filter((i) => !i.done).map((i) => drawable(i.text)) },
  };
  const png = await renderEink(layoutEink(data, { w: 800, h: 480 }), { colors: '2' });
  fs.writeFileSync(`${dir}eink/${lang}.png`, png.body);
  console.log(`${lang}: ${fs.statSync(`${dir}eink/${lang}.png`).size} bytes`);
}
