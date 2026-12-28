// The e-ink image as a list of things to draw, from the data of one screen (data.js), in the design the owner chose
// (core/einkCore.js EINK_DESIGNS). Pure and exact, so tests compare the list itself. This file has the first one, "today":
// the day, the weather, the next birthday and the to-dos on one side, today's events and the next days' on the other (one
// under the other on an upright panel). The others are in designs.js.
import { capHeight, drawable, fitText, shrink, textWidth, wrapText } from './text.js';
import { DESIGNS } from './designs.js';
import { Page, birthdayHeight, cap, deg, drawAgenda, drawBirthday, drawTodo, drawWeather, monthOf, todoHeight, todoLine, weatherIcon, weekdayOf } from './parts.js';

function today(p, data, w, h, wide) {
  const { lang, today: day } = data;
  const m = p.px(24);
  const birthday = data.birthday ?? null;
  const todo = data.todo?.items.length ? data.todo : null;
  const number = String(Number(day.slice(8)));

  if (wide) {
    const left = Math.round(Math.max(w * 0.33, Math.min(p.px(262), w * 0.45)));
    const lw = left - m - p.px(20);
    const bottom = h - m;
    const wd = weekdayOf(lang, day);
    const wdSize = shrink('display', p.px(36), wd, lw, p.px(12));
    let y = m + wdSize * capHeight('display');
    p.text('display', wdSize, wd, m, y);
    const num = p.px(138);
    y += p.px(18) + num * capHeight('display');
    p.text('display', num, number, m - p.px(5), y);
    const mo = p.px(25);
    y += p.px(18) + mo * capHeight('text');
    p.text('text', shrink('text', mo, cap(monthOf(lang, day)), lw), cap(monthOf(lang, day)), m, y);
    y += p.px(24);
    let foot = bottom;
    if (birthday) {
      foot -= birthdayHeight(p);
      drawBirthday(p, birthday, m, foot, lw, lang);
      foot -= p.px(10);
    }
    if (data.weather) drawWeather(p, data.weather, m, y, lw, foot - y);
    p.rect(left, m, Math.max(1, p.px(2)), h - 2 * m);
    if (data.lock) p.icon('lock', w - m - p.px(24), m - p.px(4), p.px(24));
    const rx = left + p.px(22), rw = w - m - rx;
    let under = bottom;
    if (todo) {
      const cols = todo.items.length > 3 ? 2 : 1;
      const lines = Math.min(Math.ceil(todo.items.length / cols), 3);
      under -= todoHeight(p, lines);
      drawTodo(p, todo, rx, under, rw, lines, cols, lang);
      p.rect(rx, under - p.px(10), rw, Math.max(1, p.px(1.5)));
      under -= p.px(18);
    }
    drawAgenda(p, data, rx, m, rw, under);
    return;
  }

  // upright: the day across the top, the weather under it, then the events, the to-dos and the birthday
  const fw = w - 2 * m;
  const num = p.px(126);
  const top = m + num * capHeight('display');
  const nw = p.text('display', num, number, m - p.px(5), top);
  const tx = m + nw + p.px(12), tw = w - m - tx;
  const wd = weekdayOf(lang, day);
  const wdSize = shrink('display', p.px(46), wd, tw, p.px(12));
  const mo = p.px(27);
  p.text('text', mo, fitText('text', mo, cap(monthOf(lang, day)), tw), tx, top);
  p.text('display', wdSize, wd, tx, top - p.px(38));
  if (data.lock) p.icon('lock', w - m - p.px(24), m - p.px(6), p.px(24));
  let y = top + p.px(20);
  if (data.weather) {
    const wx = data.weather, icon = p.px(64), big = p.px(48), small = p.px(18);
    const mid = y + icon / 2;
    p.icon(weatherIcon(wx.code, wx.isDay), m - p.px(4), y, icon);
    let x = m + icon + p.px(6);
    x += p.text('display', big, deg(wx.temp), x, mid + (big * capHeight('display')) / 2) + p.px(14);
    const hi = deg(wx.max), lo = deg(wx.min);
    if (hi && lo) {
      p.text('bold', small, hi, x, mid - p.px(4));
      p.text('text', small, lo, x, mid + p.px(17));
      x += Math.max(textWidth('bold', small, hi), textWidth('text', small, lo)) + p.px(16);
    }
    const dw = w - m - x;
    const lines = wrapText('text', small, cap(wx.description || ''), dw, 2);
    const credit = p.px(13);
    const source = wx.source ? fitText('text', credit, [drawable(wx.place), wx.source].filter(Boolean).join(' · '), dw) : '';
    const rain = wx.precipChance >= 10 && lines.length < 2;
    const total = lines.length * p.px(22) + (rain ? p.px(22) : 0) + (source ? p.px(16) : 0);
    let ly = mid - total / 2;
    for (const l of lines) { p.text('text', small, l, x, ly + p.px(17)); ly += p.px(22); }
    if (rain) {
      p.icon('drop', x - p.px(1), ly + p.px(1), p.px(18));
      p.text('text', small, `${wx.precipChance} %`, x + p.px(20), ly + p.px(17));
      ly += p.px(22);
    }
    p.text('text', credit, source, x, ly + p.px(12));
    y += icon + p.px(18);
  } else y += p.px(8);
  let foot = h - m;
  if (birthday) {
    foot -= birthdayHeight(p);
    drawBirthday(p, birthday, m, foot, fw, lang);
    foot -= p.px(10);
  }
  if (todo) {
    const lines = Math.min(todo.items.length, 4, Math.floor((foot - y) * 0.32 / todoLine(p)));
    if (lines >= 1) {
      foot -= todoHeight(p, lines);
      drawTodo(p, todo, m, foot, fw, lines, 1, lang);
      foot -= p.px(12);
    }
  }
  if (foot < h - m) {
    p.rect(m, foot, fw, Math.max(1, p.px(1.5)));
    foot -= p.px(8);
  }
  drawAgenda(p, data, m, y, fw, foot);
}

/** Events and letters of a title that are looked at: far more than fit, few enough for a calendar with thousands. */
const EVENTS_MAX = 1500, TITLE_MAX = 200;
const cut = (s) => (typeof s === 'string' && s.length > TITLE_MAX ? [...s.slice(0, TITLE_MAX + 1)].slice(0, TITLE_MAX).join('') : s);

/** What is measured and drawn: with too many events, the ones to come that start first. */
function drawnEvents({ events, today, now }) {
  let list = events;
  if (list.length > EVENTS_MAX) {
    list = list.filter((e) => (e.allDay ? e.end > today || e.start >= today : (Date.parse(e.end) || Date.parse(e.start)) > now))
      .map((e) => ({ e, at: Date.parse(e.start) })).sort((a, b) => a.at - b.at).slice(0, EVENTS_MAX).map((x) => x.e);
  }
  return list.map((e) => (e.title?.length > TITLE_MAX || e.location?.length > TITLE_MAX ? { ...e, title: cut(e.title), location: cut(e.location) } : e));
}

/**
 * The page for `data` on a `w`×`h` picture. `zoom`: 1 = the size made for the panel, larger = larger letters and fewer
 * things.
 */
export function layoutEink(given, { w, h, zoom = 1 }) {
  const data = { ...given, events: drawnEvents(given) };
  // a panel larger than 800×480 (or 480×800) gets larger letters and some more room: in between its two proportions
  const [low, high] = [Math.max(w, h) / 800, Math.min(w, h) / 480].sort((a, b) => a - b);
  const wide = w / h >= 1.15;
  // never so large that the day and the birthday do not fit (a long, low panel; letters made larger)
  const p = new Page(w, h, Math.min((low * 0.6 + high * 0.4) * zoom, h / (wide ? 320 : 460), w / (wide ? 560 : 300)));
  // a design with nothing of its own to show (nobody, no photo) is the first one
  if (!DESIGNS[data.design]?.(p, data, w, h, wide)) today(p, data, w, h, wide);
  return { w, h, items: p.items };
}
