// Measure the contrast of every text of the display with "Alto contraste" on: each layout, both styles and themes,
// landscape and portrait, every card of a Custom screen, and what opens over them (alerts, quick menu, PIN, Undo,
// the sheets of events, meals, timers and notes; "open" in the page name). It takes a screenshot with the texts hidden,
// so what is behind each one is what the screen really paints (photo, card, chip), and compares it with the text's
// colour and opacity there. Prints the lowest ratio per page and every text under --min.
//   node scripts/contrast.mjs [--only <text in the page name>] [--min 4.5] [--off] [--url "<extra query>"] [--json <file>] [--shots <folder>]
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { findChrome, launchChrome, startWeb } from '../server/test/browser.js';
import { CANVAS_KINDS } from '../server/core/canvasCore.js';

const arg = (name, def = null) => {
  const i = process.argv.indexOf(`--${name}`);
  return i < 0 ? def : process.argv[i + 1];
};
const only = arg('only', '');
const min = Number(arg('min', '4.5'));
const shots = arg('shots');
const extra = `${process.argv.includes('--off') ? '' : '&contrast=1'}&${arg('url', '')}`;

const PRESETS = ['bigCalendar', 'leftRight', 'topBottom', 'bigTime', 'agenda', 'today', 'people', 'photoFrame', 'twoWeeks', 'board', 'bedside', 'planner', 'simpleDay'];
const KIDS = ['kidsRoutines', 'kidsFamily', 'kidsMeals'];
const L = [1920, 1080], P = [1080, 1920];
const base = 'demo=1&lite=0&soft=0&transition=fade&msg=1&todo=1&sched=1&chores=1&now=2026-10-15T15:42Z&photo=half';
const pages = [];
for (const theme of ['dark', 'light']) {
  const add = (name, q, size) => pages.push({ name: `${name} ${theme}`, q: `${q.includes('now=') ? base.replace(/&now=[^&]*/, '') : base}&${q}&theme=${theme}`, size });
  for (const style of ['modern', 'classic']) {
    for (const p of PRESETS) for (const [o, size] of [['landscape', L], ['portrait', P]]) add(`${p} ${style} ${o}`, `preset=${p}&style=${style}&shot=1`, size);
  }
  for (const p of KIDS) for (const [o, size] of [['landscape', L], ['portrait', P]]) add(`${p} modern ${o}`, `preset=${p}&style=modern&shot=1`, size);
  add('bigCalendar whole-screen photo landscape', 'preset=bigCalendar&style=modern&bgScope=screen&calOpacity=0&shot=1', L);
  add('week landscape', 'preset=bigCalendar&style=modern&view=week&cards=1&shot=1', L);
  add('bedside night landscape', 'preset=bedside&style=modern&night=1&shot=1', L);
  add('simpleDay night landscape', 'preset=simpleDay&shot=1&now=2026-10-15T22:42Z', L);
  for (const [kind, def] of Object.entries(CANVAS_KINDS)) {
    const sizes = [...new Set([def.sizes[0], def.sizes[Math.floor(def.sizes.length / 2)]])];
    for (const s of sizes) add(`card ${kind} ${s}`, `preset=canvas&style=modern&shot=${encodeURIComponent(`size:${kind}:${s}:landscape:none:photo`)}`, L);
  }
}
// What opens over the page: { name: [where it is, query, act] }. `act` runs in the page (Vite serves its own modules, so
// the ones imported here are the ones in use)
const m = (file) => `(await import('/display/${file}.ts'))`;
const CTX = `const { ctx } = ${m('ctx')}; const { state } = ${m('store')}; const wait = (ms) => new Promise((r) => setTimeout(r, ms));`;
const SHOWN = 'await new Promise((r) => setTimeout(r, 1500));';
const PIN = `${CTX} ctx.cfg.pin = { for: ['menu'], length: 4 }; void ${m('pinPad')}.ensurePin('menu');`;
const TIMERS = `const { timers } = ${m('timers')};`;
const FORM = `${CTX}
  const cals = [{ id: 'local', name: 'Casa', color: '#4ea8de', emoji: '🏠', type: 'local' }, { id: 'c_2', name: 'Cole', color: '#ffd166', emoji: '', type: 'local' }];
  const E = ${m('eventEdit')};
  E.setEventEditHost({ edit: () => ({ calendars: cals, members: [] }), now: () => ({ today: '2026-10-15', hour: 17 }), refresh() {}, detail: async () => { throw { code: 'offline' }; } });
  E.eventEditSync();`;
const TAP = (sel) => `{ const e = document.querySelector('${sel}'); const b = e.getBoundingClientRect(); for (const k of ['pointerdown', 'pointerup']) e.dispatchEvent(new PointerEvent(k, { bubbles: true, pointerId: 1, pointerType: 'touch', clientX: b.x + 9, clientY: b.y + 9 })); }`;
const PAD = (id) => TAP(`#cal-sheet [data-ee="pad:${id}"]`);
const NOTE = (paper) => `${m('noteSheet')}.openNote({ data: () => ({ today: '2026-10-15', notes: { n: { text: 'Comprar pan', strokes: [], rev: 1 } }, draw: true }), canDraw: () => true, draw: async () => ({ error: 'failed' }), refresh() {} }, 'n', { paper: '${paper}', align: 'center', shape: 1.4 });`;
const OVER = {
  'alert all': ['#alerts', 'announce=all', SHOWN], 'alert urgent': ['#alerts', 'announce=urgent', SHOWN], 'alert compact': ['#alerts', 'announce=compact', SHOWN],
  'alert reminder': ['.sched-quiet, #alerts', 'announce=reminder', SHOWN], 'alert leave': ['.sched-quiet, #alerts', 'announce=leave', SHOWN],
  'timer alert': ['#alerts', '', `${TIMERS} timers.start(5000, 'Pasta'); await new Promise((r) => setTimeout(r, 6500));`],
  'timer pills': ['#tm-pills', '', `${TIMERS} timers.start(600000, 'Pasta'); timers.start(1200000, ''); timers.do({ op: 'pause', id: timers.items[1].id });`],
  'timers sheet': ['#cal-sheet', '', `${TIMERS} timers.start(600000, 'Pasta'); ${m('timers')}.openTimers(true);`],
  'quick menu': ['#qm', '', "document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'touch' })); await new Promise((r) => setTimeout(r, 150)); document.getElementById('q-grip').click();"],
  pin: ['#pin-pad', '', PIN],
  'pin wrong': ['#pin-pad', '', `${PIN} const p = document.querySelector('#pin-pad p'); p.classList.add('is-bad'); p.textContent = 'PIN incorrecto';`],
  undo: ['#undo-pill', '', `${m('undo')}.offerUndo({ text: 'Dentista: movido', undo: async () => null });`],
  'event form': ['#cal-sheet', '', `${FORM} E.add('2026-10-20');`],
  'event form day': ['#cal-sheet', '', `${FORM} E.add('2026-10-20'); await wait(200); ${PAD('day')}`],
  'event form hour': ['#cal-sheet', '', `${FORM} E.add('2026-10-20'); await wait(200); ${PAD('start')}`],
  'event resume': ['#ee-resume', '', `${FORM} E.add('2026-10-20'); await wait(200); const i = document.querySelector('.ee input'); i.value = 'Dentista'; i.dispatchEvent(new Event('input', { bubbles: true })); await wait(100); ${m('calTouch')}.closeSheet(true, 'idle');`],
  'event refused': ['#cal-sheet', '', `${FORM} await E.moveEvent({ title: 'Dentista', ev: { id: 'x', start: '' } }, 1, 0, Promise.reject({ code: 'offline' }), () => {});`],
  'meal editor': ['#cal-sheet', 'preset=kidsMeals', `${CTX} ${m('store')}.set('family', { ...state.family, meals: { ...state.family.meals, edit: true } }); await wait(300); ${TAP('[data-meal]')}`],
  'one line keyboard': ['#kbd', '', `${m('keyboard')}.openKeyboard({ title: 'Nombre', value: 'Pasta', lang: 'es', onDone() {} });`],
  'note yellow': ['#cal-sheet', '', NOTE('yellow')], 'note white': ['#cal-sheet', '', NOTE('white')], 'note plain': ['#cal-sheet', '', NOTE('')],
  'shift marks': ['.shm', '', `${CTX} const x = (c) => ({ t: 'M', n: 'Ana: Mañana', c, m: '#ff6f91' }); ${m('store')}.set('events', { ...state.events, strips: { '2026-10-12': [x('#ffd166'), x('#4ea8de')], '2026-10-15': [x('#e5383b')], '2026-10-20': [x('#ffd166'), x('#7b61ff')], '2026-11-03': [x('#808080')] } });`],
};
// (weather warnings run by the real clock)
for (const level of ['yellow', 'orange', 'red']) {
  OVER[`warning ${level}`] = ['.wrn-pill', `now=&warn=${level}`];
  for (const card of ['weather.now:xs', 'weather.now:m', 'weather.alerts:s', 'weather.alerts:l']) {
    OVER[`warning ${level} ${card}`] = ['.wrn-pill, .wrn-list', `preset=canvas&now=&shot=${encodeURIComponent(`size:${card}:landscape:none:photo`)}&warn=${level}`];
  }
}
for (const theme of ['dark', 'light']) {
  for (const [name, [root, q, act]] of Object.entries(OVER)) {
    pages.push({ name: `open ${name} ${theme}`, q: `${q.includes('now=') ? base.replace(/&now=[^&]*/, '') : base}&style=modern&touch=1&touchMore=all&timers=1&${q.startsWith('preset=') ? q : `preset=bigCalendar&${q}`}&theme=${theme}`, size: L, act, root });
  }
}
const todo = pages.filter((p) => p.name.includes(only));

/** In the page: every visible piece of text with its colour, how much of it shows and where. */
const COLLECT = (root) => `(() => {
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const cache = new Map();
  const painted = (x) => { const cs = getComputedStyle(x); return cs.backgroundImage !== 'none' || !/, 0\\)$|\\/ 0\\)$|transparent/.test(cs.backgroundColor) || /^(img|video|canvas)$/i.test(x.tagName); };
  const info = (el) => {
    if (cache.has(el)) return cache.get(el);
    const cs = getComputedStyle(el);
    const up = el.parentElement ? info(el.parentElement) : { op: 1, clip: [0, 0, vw, vh], hidden: false };
    let clip = up.clip;
    if (cs.overflowX !== 'visible' || cs.overflowY !== 'visible') {
      const r = el.getBoundingClientRect();
      clip = [Math.max(clip[0], r.left), Math.max(clip[1], r.top), Math.min(clip[2], r.right), Math.min(clip[3], r.bottom)];
    }
    const v = { op: up.op * Number(cs.opacity), clip, hidden: up.hidden || cs.display === 'none', vis: cs.visibility === 'visible', color: el.namespaceURI.includes('svg') ? cs.fill : cs.color, fs: parseFloat(cs.fontSize), fw: cs.fontWeight };
    cache.set(el, v);
    return v;
  };
  while (w.nextNode()) {
    const n = w.currentNode;
    const text = n.data.trim();
    const el = n.parentElement;
    if (!text || !el?.closest('${root}') || ['SCRIPT', 'STYLE', 'TITLE'].includes(el.tagName) || !/[\\p{L}\\p{N}%°+]/u.test(text)) continue;
    const i = info(el);
    if (i.hidden || !i.vis || i.op < 0.02) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [];
    for (const r of range.getClientRects()) {
      const x0 = Math.max(r.left, i.clip[0]), y0 = Math.max(r.top, i.clip[1]), x1 = Math.min(r.right, i.clip[2]), y1 = Math.min(r.bottom, i.clip[3]);
      // (a line that a list to scroll leaves mostly out is not read yet)
      if (x1 - x0 < 3 || y1 - y0 < Math.max(3, r.height * 0.35)) continue;
      // under something painted: not read either (a button with no colour of its own over a note hides nothing)
      const stack = document.elementsFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
      const own = stack.findIndex((x) => x.contains(el) || el.contains(x));
      if (stack.length && (own < 0 || stack.slice(0, own).some((x) => painted(x)))) continue;
      // the middle of the line, where the letters are: a line's box may reach over the edge of a low chip
      const h = y1 - y0;
      rects.push([x0, y0 + h * 0.2, x1, y1 - h * 0.2]);
    }
    if (!rects.length) continue;
    let sel = '', e = el;
    for (let k = 0; e && e !== document.body && k < 4; e = e.parentElement, k++) sel = (e.id ? '#' + e.id : e.tagName.toLowerCase() + (e.getAttribute('class') ? '.' + e.getAttribute('class').trim().split(/\\s+/).slice(0, 3).join('.') : '')) + (sel ? ' > ' + sel : '');
    out.push({ text: text.slice(0, 40), sel, color: i.color, op: i.op, fs: Math.round(i.fs * 10) / 10, fw: i.fw, rects });
  }
  return out;
})()`;
const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
function rgba(s) {
  const n = (s.match(/-?[\d.]+(?:e-?\d+)?%?/g) ?? []).map((x) => parseFloat(x));
  if (/^color\(srgb/.test(s)) return [n[0] * 255, n[1] * 255, n[2] * 255, n[3] ?? 1];
  return [n[0], n[1], n[2], n[3] ?? 1];
}

const bin = findChrome();
if (!bin) throw new Error('No Chrome or Chromium found (set CHROME_PATH).');
const web = await startWeb();
const chrome = await launchChrome(bin);
const report = [];
let bad = 0;
try {
  for (const p of todo) {
    const open = () => chrome.page(`${web.url}/?${p.q}${extra}`, { width: p.size[0], height: p.size[1] });
    const page = await open().catch(open);
    await page.eval(`(async () => {
      const s = document.createElement('style');
      s.textContent = '*, *::before, *::after { transition: none !important; } ${p.root ? `:is(${p.root}), :is(${p.root}) * { pointer-events: auto !important; }` : ''}';
      document.head.append(s);
      const t0 = Date.now();
      while (document.querySelector('#app.booting') && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 500));
      ${p.act ? `${p.act} await new Promise((r) => setTimeout(r, 600));` : ''}
    })()`);
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      fs.writeFileSync(path.join(shots, `${p.name.replace(/[^\w.]+/g, '_')}.png`), await page.screenshot());
    }
    const texts = await page.eval(COLLECT(p.root ?? 'body'));
    await page.eval(`(() => {
      const s = document.createElement('style');
      s.textContent = '*,*::before,*::after{-webkit-text-fill-color:transparent!important;text-shadow:none!important;will-change:auto!important;text-decoration-color:transparent!important}#app#app#app#app svg text{fill:transparent!important}';
      document.head.append(s);
      return new Promise((r) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(() => r(1))), 200));
    })()`);
    const { data, info } = await sharp(await page.screenshot()).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    // (Vite's client complains that it has no live reload here)
    const errors = page.errors().filter((e) => !/vite/i.test(JSON.stringify(e.params))).length;
    await page.close();
    const worst = new Map();
    let low = 99;
    for (const t of texts) {
      const [r, g, b, a] = rgba(t.color);
      const op = a * t.op;
      const ratios = [];
      for (const [x0, y0, x1, y1] of t.rects) {
        const sx = Math.max(1, Math.floor((x1 - x0) / 40)), sy = Math.max(1, Math.floor((y1 - y0) / 12));
        for (let y = Math.ceil(y0); y < Math.min(info.height, y1); y += sy) {
          for (let x = Math.ceil(x0); x < Math.min(info.width, x1); x += sx) {
            const i = (y * info.width + x) * 3;
            const bg = [data[i], data[i + 1], data[i + 2]];
            const fg = [r, g, b].map((v, k) => v * op + bg[k] * (1 - op));
            const A = lum(...fg), B = lum(...bg);
            ratios.push((Math.max(A, B) + 0.05) / (Math.min(A, B) + 0.05));
          }
        }
      }
      if (!ratios.length) continue;
      ratios.sort((x, y) => x - y);
      // the 5% of the pixels under the letters with the least contrast are left out: the edge of a rounded chip
      const ratio = ratios[Math.floor(ratios.length * 0.05)];
      low = Math.min(low, ratio);
      const key = `${t.sel}|${t.color}|${t.op.toFixed(2)}`;
      if (ratio < min && !(worst.get(key)?.ratio <= ratio)) worst.set(key, { ...t, rects: undefined, ratio });
    }
    const list = [...worst.values()].sort((x, y) => x.ratio - y.ratio);
    bad += list.length;
    report.push({ page: p.name, texts: texts.length, lowest: Math.round(low * 100) / 100, under: list.map((x) => ({ ratio: Math.round(x.ratio * 100) / 100, text: x.text, sel: x.sel, color: x.color, opacity: x.op, fontSize: x.fs })) });
    console.log(`${low.toFixed(2).padStart(6)}  ${p.name}  (${texts.length} texts${errors ? `, ${errors} ERRORS` : ''})`);
    for (const x of list.slice(0, 12)) console.log(`        ${x.ratio.toFixed(2)} "${x.text}" ${x.sel} ${x.color} op ${x.op.toFixed(2)} ${x.fs}px`);
  }
} finally {
  await chrome.close();
  await web.close();
}
if (arg('json')) fs.writeFileSync(arg('json'), JSON.stringify(report, null, 1));
console.log(`\n${report.length} pages, lowest ${Math.min(...report.map((r) => r.lowest))}, ${bad} texts under ${min}`);
process.exitCode = bad ? 1 : 0;
