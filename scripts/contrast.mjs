// Measure the contrast of every text of the display with "Alto contraste" on: each layout, both styles and themes,
// landscape and portrait, and every card of a Custom screen. It takes a screenshot with the texts hidden, so what is
// behind each one is what the screen really paints (photo, card, chip), and compares it with the text's colour and
// opacity there. Prints the lowest ratio per page and every text under --min.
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
const todo = pages.filter((p) => p.name.includes(only));

/** In the page: every visible piece of text with its colour, how much of it shows and where. */
const COLLECT = `(() => {
  const out = [];
  const vw = innerWidth, vh = innerHeight;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const cache = new Map();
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
    if (!text || !el || ['SCRIPT', 'STYLE', 'TITLE'].includes(el.tagName) || !/[\\p{L}\\p{N}%°+]/u.test(text)) continue;
    const i = info(el);
    if (i.hidden || !i.vis || i.op < 0.02) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const rects = [];
    for (const r of range.getClientRects()) {
      const x0 = Math.max(r.left, i.clip[0]), y0 = Math.max(r.top, i.clip[1]), x1 = Math.min(r.right, i.clip[2]), y1 = Math.min(r.bottom, i.clip[3]);
      // (a line that a list to scroll leaves mostly out is not read yet)
      if (x1 - x0 < 3 || y1 - y0 < Math.max(3, r.height * 0.35)) continue;
      const top = document.elementFromPoint((x0 + x1) / 2, (y0 + y1) / 2);
      if (top && !top.contains(el) && !el.contains(top)) continue;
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
      s.textContent = '*, *::before, *::after { transition: none !important; }';
      document.head.append(s);
      const t0 = Date.now();
      while (document.querySelector('#app.booting') && Date.now() - t0 < 8000) await new Promise((r) => setTimeout(r, 50));
      await document.fonts.ready;
      await new Promise((r) => setTimeout(r, 500));
    })()`);
    if (shots) {
      fs.mkdirSync(shots, { recursive: true });
      fs.writeFileSync(path.join(shots, `${p.name.replace(/[^\w.]+/g, '_')}.png`), await page.screenshot());
    }
    const texts = await page.eval(COLLECT);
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
