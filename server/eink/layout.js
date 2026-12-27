// The e-ink image as a list of things to draw, from the data of one screen (data.js): the day, the weather, the next
// birthday and the to-dos on one side, today's events and the next days' on the other (one under the other on an
// upright panel). Pure and exact (text is measured with the font it is drawn with), so tests compare the list itself.
//
// Items: { t: 'text', face, size, text, x, y } (y: baseline) | { t: 'rect', x, y, w, h, color? } |
// { t: 'icon', name, x, y, size } | { t: 'box', x, y, size } (an empty tick box). Everything is black but the `color`
// of an event's bar, which only a colour panel gets.
import { capHeight, drawable, fitText, hasEmoji, shrink, textWidth, wrapText } from './text.js';
import { addDays, localDate, zonedParts } from '../core/lib/tz.js';
import { t } from '../core/lib/i18n.js';

/** Days ahead whose events may show. */
export const EINK_DAYS = 14;

const LOCALE = { es: 'es-ES', en: 'en-GB', pt: 'pt-PT', nl: 'nl-NL', da: 'da-DK', pl: 'pl-PL', de: 'de-DE', ca: 'ca-ES', fr: 'fr-FR', it: 'it-IT' };
const cap = (s) => (s ? s[0].toLocaleUpperCase() + s.slice(1) : s);
const utc = (day) => new Date(`${day}T00:00:00Z`);
const fmt = (lang, opts) => new Intl.DateTimeFormat(LOCALE[lang] ?? LOCALE.en, { ...opts, timeZone: 'UTC' });
export const weekdayOf = (lang, day) => cap(fmt(lang, { weekday: 'long' }).format(utc(day)));
/** The month as it reads after a day number ("27 grudnia", "3 d'octubre"). */
const monthOf = (lang, day) => {
  const parts = fmt(lang, { day: 'numeric', month: 'long' }).formatToParts(utc(day));
  const m = (parts.find((p) => p.type === 'month')?.value ?? '').replace(/\u2019/g, "'");
  return lang === 'en' ? cap(m) : m;
};

/** "lunes 28 de diciembre" the way each language writes it (the display's own date line, web/shared/i18n.ts). */
export function dayLine(lang, day, { weekday = true, month = true, after = false } = {}) {
  // after another word ("Mañana · martes…") the day of the week is a plain word where the language writes it small
  const w = !weekday ? '' : after && lang !== 'en' && lang !== 'de' ? weekdayOf(lang, day).toLocaleLowerCase(LOCALE[lang]) : weekdayOf(lang, day);
  const n = String(utc(day).getUTCDate());
  const dot = lang === 'da' || lang === 'de' ? `${n}.` : lang === 'fr' && n === '1' && month ? '1er' : n;
  const date = month ? `${dot}${lang === 'es' || lang === 'pt' ? ' de' : ''} ${monthOf(lang, day)}` : dot;
  if (!w) return date;
  return lang === 'da' ? `${w} den ${date}` : lang === 'nl' || lang === 'fr' || lang === 'it' || !month ? `${w} ${date}` : `${w}, ${date}`;
}

function timeText(ms, tz, { format24, showAmPm }) {
  const p = zonedParts(new Date(ms), tz);
  const mm = String(p.mi).padStart(2, '0');
  if (format24 !== false) return `${String(p.h).padStart(2, '0')}:${mm}`;
  return `${p.h % 12 || 12}:${mm}${showAmPm ? (p.h < 12 ? ' AM' : ' PM') : ''}`;
}

/** WMO code → icon (icons.js). */
export function weatherIcon(code, isDay = true) {
  if (code === 0) return isDay ? 'sun' : 'moon';
  if (code === 1 || code === 2) return isDay ? 'partly' : 'partlyNight';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 95) return 'storm';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([56, 57, 66, 67, 68, 69].includes(code)) return 'sleet';
  if (code >= 51) return code <= 53 || code === 80 ? 'drizzle' : 'rain';
  return 'cloud';
}

/**
 * The events as rows by day, from `today`: all-day ones first. One over several days shows today, or on the day it
 * starts, with its last day; what has ended is gone. [{ day, rows: [{ allDay, time, end, title, emoji, place, color }] }]
 */
export function agendaDays(data) {
  const { events, today, now, tz, lang } = data;
  const days = new Map();
  const add = (day, row) => { if (days.has(day)) days.get(day).push(row); else days.set(day, [row]); };
  for (const e of events) {
    const age = Number.isInteger(e.age) ? ` (${e.age})` : '';
    const row = {
      title: (drawable(e.title) || t('einkEvent', lang)) + age, emoji: hasEmoji(e.emoji) ? [...e.emoji][0] : '',
      place: data.showLocation && e.location ? drawable(e.location) : '', color: e.color,
    };
    if (e.allDay) {
      const last = e.end > e.start ? addDays(e.end, -1) : e.start;
      if (last < today) continue;
      const day = e.start < today ? today : e.start;
      add(day, { ...row, allDay: true, sort: -1, until: last > day ? t('einkUntil', lang).replace('{d}', dayLine(lang, last, { weekday: false })) : '' });
      continue;
    }
    const from = Date.parse(e.start), to = Math.max(from, Date.parse(e.end) || from);
    // an event with no length counts as over a quarter of an hour after it starts
    if ((to > from ? to : from + 15 * 60_000) <= now) continue;
    const startDay = localDate(new Date(from), tz);
    const running = startDay < today;
    add(running ? today : startDay, {
      ...row, allDay: false, sort: running ? 0 : from,
      time: running ? `–${timeText(to, tz, data)}` : timeText(from, tz, data),
      end: !running && data.showEndTime && to > from ? `–${timeText(to, tz, data)}` : '',
    });
  }
  return [...days].filter(([day]) => day <= addDays(today, EINK_DAYS)).sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([day, rows]) => ({ day, rows: rows.sort((a, b) => a.sort - b.sort || a.title.localeCompare(b.title)) }));
}

class Page {
  constructor(w, h, unit) {
    this.w = w;
    this.h = h;
    this.u = unit;
    this.items = [];
  }
  /** `v` design pixels (those of an 800×480 panel) as pixels of this one. */
  px(v) { return Math.round(v * this.u); }
  text(face, size, text, x, y, align = 'left') {
    if (!text) return 0;
    const w = textWidth(face, size, text);
    this.items.push({ t: 'text', face, size, text, x: Math.round(align === 'right' ? x - w : x), y: Math.round(y) });
    return w;
  }
  rect(x, y, w, h, color) { this.items.push({ t: 'rect', x: Math.round(x), y: Math.round(y), w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)), ...(color ? { color } : {}) }); }
  icon(name, x, y, size) { this.items.push({ t: 'icon', name, x: Math.round(x), y: Math.round(y), size: Math.round(size) }); }
}

const DEG = '°';
const deg = (v) => (Number.isFinite(v) ? `${Math.round(v)}${DEG}`.replace('-', '−') : '');

// ---- the parts of the page ----

/** Icon, temperature, sky in words, highest and lowest. `h` = room it has; what does not fit is left out. */
function drawWeather(p, wx, x, y, w, h) {
  const icon = p.px(74), big = p.px(58), small = p.px(18), line = p.px(25);
  if (h < icon) return;
  p.icon(weatherIcon(wx.code, wx.isDay), x - p.px(4), y, icon);
  const temp = deg(wx.temp);
  const tx = x + icon + p.px(8);
  p.text('display', big, temp, tx, y + icon / 2 + (big * capHeight('display')) / 2);
  const hi = deg(wx.max), lo = deg(wx.min);
  const side = tx + textWidth('display', big, temp) + p.px(14);
  const sideW = Math.max(textWidth('bold', small, hi), textWidth('text', small, lo));
  const beside = hi && lo && side + sideW <= x + w;
  if (beside) {
    p.text('bold', small, hi, side, y + icon / 2 - p.px(4));
    p.text('text', small, lo, side, y + icon / 2 + p.px(17));
  }
  let at = y + icon + p.px(4);
  const facts = [beside ? '' : [hi, lo].filter(Boolean).join(' / '), wx.precipChance >= 10 ? `${wx.precipChance} %` : ''].filter(Boolean);
  const lines = wrapText('text', small, cap(wx.description || ''), w, 2);
  // whose weather it is always shows (the licence of Open-Meteo asks for it); the rain gives way first
  const credit = p.px(13);
  const end = y + h - (wx.source ? credit + p.px(4) : 0);
  for (const l of lines) {
    if (at + line > end) break;
    p.text('text', small, l, x, at + small);
    at += line;
  }
  if (facts.length && at + line <= end) {
    let fx = x;
    if (!beside && hi) fx += p.text('bold', small, facts.shift(), fx, at + small) + p.px(14);
    if (facts.length) {
      p.icon('drop', fx - p.px(1), at + small - p.px(16), p.px(18));
      p.text('text', small, facts[0], fx + p.px(20), at + small);
    }
    at += line;
  }
  if (wx.source) {
    p.text('text', credit, fitText('text', credit, [drawable(wx.place), wx.source].filter(Boolean).join(' · '), w), x, at + credit);
  }
}

const birthdayHeight = (p) => p.px(50);
function drawBirthday(p, b, x, y, w, lang) {
  const icon = p.px(34), name = p.px(20), small = p.px(16);
  p.icon('cake', x - p.px(2), y + p.px(4), icon);
  const tx = x + icon + p.px(8), tw = w - icon - p.px(8);
  const ns = shrink('bold', name, b.name, tw, name * 0.8);
  p.text('bold', ns, fitText('bold', ns, b.name, tw), tx, y + p.px(20));
  const when = b.days === 1 ? t('einkTomorrow', lang) : `${dayLine(lang, b.date, { weekday: false })} · ${t('einkInDays', lang).replace('{n}', b.days)}`;
  p.text('text', small, fitText('text', small, when, tw), tx, y + p.px(42));
}

const todoLine = (p) => p.px(27);
const todoHeight = (p, lines) => p.px(28) + lines * todoLine(p);
/** The open to-dos in `lines` lines of `cols` columns, read down each column; the ones left over as "+3 more". */
function drawTodo(p, todo, x, y, w, lines, cols, lang) {
  const size = p.px(18), head = p.px(17), box = p.px(15), gap = p.px(20);
  p.text('bold', head, fitText('bold', head, drawable(todo.title) || t('todoList', lang), w), x, y + p.px(16));
  const cw = (w - gap * (cols - 1)) / cols;
  const over = todo.items.length > lines * cols;
  const shown = todo.items.slice(0, over ? lines * cols - 1 : lines * cols);
  const cell = (i) => ({ cx: x + Math.floor(i / lines) * (cw + gap), cy: y + p.px(28) + (i % lines) * todoLine(p) });
  shown.forEach((it, i) => {
    const { cx, cy } = cell(i);
    p.items.push({ t: 'box', x: Math.round(cx), y: Math.round(cy + todoLine(p) / 2 - box / 2), size: box });
    p.text('text', size, fitText('text', size, it, cw - box - p.px(10)), cx + box + p.px(10), cy + todoLine(p) / 2 + (size * capHeight('text')) / 2);
  });
  if (over) {
    const { cx, cy } = cell(shown.length);
    p.text('bold', p.px(16), t('einkMore', lang).replace('{n}', todo.items.length - shown.length), cx + box + p.px(10), cy + p.px(19));
  }
}

/** Today's events and the next days', as many as fit from `y` to `bottom`. */
function drawAgenda(p, data, x, y, w, bottom) {
  const { lang, today } = data;
  const days = agendaDays(data);
  const now = days.find((d) => d.day === today)?.rows ?? [];
  const next = days.filter((d) => d.day !== today);
  const size = p.px(21), row = p.px(31), wrapStep = p.px(26), small = p.px(16), placeStep = p.px(20);
  const timed = days.flatMap((d) => d.rows).filter((r) => !r.allDay);
  const widest = (ends) => Math.max(0, ...timed.map((r) => textWidth('bold', size, r.time) + (ends && r.end ? textWidth('text', small, r.end) + p.px(2) : 0)));
  // the end times go when they would take the room of the titles
  const ends = widest(true) <= w * 0.36;
  const timeW = timed.length ? widest(ends) + p.px(14) : 0;
  const barW = p.px(5), barGap = p.px(11);
  const colour = data.colors;

  const measure = (r, lines) => {
    const tx = x + (colour || r.allDay ? barW + barGap : 0) + (r.allDay ? 0 : timeW);
    const room = x + w - tx;
    const until = r.until ?? '';
    const untilW = until ? textWidth('text', small, until) + p.px(12) : 0;
    const title = (r.emoji ? `${r.emoji} ` : '') + r.title;
    const out = wrapText('text', size, title, room - (lines === 1 ? untilW : 0), lines);
    // the last day beside the title when it fits on its line, else under it
    const beside = until && textWidth('text', size, out[out.length - 1]) + untilW <= room;
    return { tx, room, out, until, beside, h: row + (out.length - 1) * wrapStep + (until && !beside ? placeStep : 0) + (r.place ? placeStep : 0) };
  };
  const draw = (r, m, top) => {
    let base = top + row / 2 + (size * capHeight('text')) / 2;
    if (colour || r.allDay) p.rect(x, top + p.px(5), barW, m.h - p.px(10), colour ? r.color : undefined);
    if (!r.allDay) {
      const bx = x + (colour ? barW + barGap : 0);
      const tw = p.text('bold', size, r.time, bx, base);
      if (ends && r.end) p.text('text', small, r.end, bx + tw + p.px(2), base);
    }
    m.out.forEach((l, i) => {
      const lw = p.text('text', size, l, m.tx, base);
      if (i === m.out.length - 1 && m.beside) p.text('text', small, m.until, m.tx + lw + p.px(12), base);
      if (i < m.out.length - 1) base += wrapStep;
    });
    for (const extra of [m.beside ? '' : m.until, r.place]) {
      if (!extra) continue;
      base += placeStep;
      p.text('text', small, fitText('text', small, extra, m.room), m.tx, base);
    }
    return top + m.h;
  };
  /** The rows of a day in the room down to `limit`; the ones left over as "+3 more". Returns the y under them. */
  const drawRows = (rows, top, limit, lines) => {
    // long titles take a second line only when every event of the day still fits
    if (lines > 1 && rows.reduce((n, r) => n + measure(r, lines).h, top) > limit) lines = 1;
    let at = top;
    for (let i = 0; i < rows.length; i++) {
      const m = measure(rows[i], lines);
      const reserve = i < rows.length - 1 ? row : 0;
      if (at + m.h + reserve > limit + 0.5) {
        if (at + row <= limit + 0.5) {
          p.text('bold', small, t('einkMore', lang).replace('{n}', rows.length - i), x + barW + barGap, at + row / 2 + (small * capHeight('bold')) / 2);
          at += row;
        }
        return at;
      }
      at = draw(rows[i], m, at);
    }
    return at;
  };

  const head = p.px(28);
  p.text('bold', head, t('einkToday', lang), x, y + head * capHeight('bold'));
  let at = y + p.px(31);
  p.rect(x, at, w, p.px(3));
  at += p.px(9);
  const dayGap = p.px(15), dayRule = p.px(28), dayHead = dayGap + dayRule;
  const least = (d) => dayHead + Math.min(d.rows.length, 2) * row;
  // the next day with events keeps its room, so a full day does not hide it
  const keep = next.length ? Math.min((bottom - y) * 0.4, least(next[0])) : 0;
  if (now.length) at = drawRows(now, at, bottom - keep, 2);
  else {
    p.text('text', size, t('einkNoEvents', lang), x, at + row / 2 + (size * capHeight('text')) / 2);
    at += row;
  }
  const hs = p.px(19);
  for (const d of next) {
    const top = at + dayGap;
    if (at + least(d) > bottom + 0.5) break;
    const fc = data.weather?.daily?.[d.day];
    let right = x + w;
    if (fc) {
      const hi = deg(fc.max), lo = deg(fc.min);
      right -= p.text('text', p.px(17), lo, right, top + hs * capHeight('bold'), 'right') + p.px(8);
      right -= p.text('bold', p.px(17), hi, right, top + hs * capHeight('bold'), 'right') + p.px(6);
      const ic = p.px(27);
      right -= ic;
      p.icon(weatherIcon(fc.code), right, top + (hs * capHeight('bold')) / 2 - ic / 2, ic);
      right -= p.px(10);
    }
    const rel = d.day === addDays(today, 1) ? `${t('einkTomorrow', lang)} · ` : '';
    const names = rel ? [rel + dayLine(lang, d.day, { after: true }), rel + dayLine(lang, d.day, { month: false, after: true }), t('einkTomorrow', lang)] : [dayLine(lang, d.day), dayLine(lang, d.day, { month: false })];
    const name = names.find((s) => textWidth('bold', hs, s) <= right - x) ?? fitText('bold', hs, names[names.length - 1], right - x);
    p.text('bold', hs, name, x, top + hs * capHeight('bold'));
    p.rect(x, top + p.px(23), w, Math.max(1, p.px(1.5)));
    at = drawRows(d.rows, top + dayRule, bottom, 1);
  }
  return at;
}

/**
 * The page for `data` on a `w`×`h` picture. `zoom`: 1 = the size made for the panel, larger = larger letters and fewer
 * things.
 */
export function layoutEink(data, { w, h, zoom = 1 }) {
  const { lang, today } = data;
  // a panel larger than 800×480 (or 480×800) gets larger letters and some more room: in between its two proportions
  const [low, high] = [Math.max(w, h) / 800, Math.min(w, h) / 480].sort((a, b) => a - b);
  const wide = w / h >= 1.15;
  // never so large that the day and the birthday do not fit (a long, low panel; letters made larger)
  const p = new Page(w, h, Math.min((low * 0.6 + high * 0.4) * zoom, h / (wide ? 320 : 460), w / (wide ? 560 : 300)));
  const m = p.px(24);
  const birthday = data.birthday ?? null;
  const todo = data.todo?.items.length ? data.todo : null;
  const number = String(Number(today.slice(8)));

  if (wide) {
    const left = Math.round(Math.max(w * 0.33, Math.min(p.px(262), w * 0.45)));
    const lw = left - m - p.px(20);
    const bottom = h - m;
    const wd = weekdayOf(lang, today);
    const wdSize = shrink('display', p.px(36), wd, lw, p.px(12));
    let y = m + wdSize * capHeight('display');
    p.text('display', wdSize, wd, m, y);
    const num = p.px(138);
    y += p.px(18) + num * capHeight('display');
    p.text('display', num, number, m - p.px(5), y);
    const mo = p.px(25);
    y += p.px(18) + mo * capHeight('text');
    p.text('text', shrink('text', mo, cap(monthOf(lang, today)), lw), cap(monthOf(lang, today)), m, y);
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
    return { w, h, items: p.items };
  }

  // upright: the day across the top, the weather under it, then the events, the to-dos and the birthday
  const fw = w - 2 * m;
  const num = p.px(126);
  const top = m + num * capHeight('display');
  const nw = p.text('display', num, number, m - p.px(5), top);
  const tx = m + nw + p.px(12), tw = w - m - tx;
  const wd = weekdayOf(lang, today);
  const wdSize = shrink('display', p.px(46), wd, tw, p.px(12));
  const mo = p.px(27);
  p.text('text', mo, fitText('text', mo, cap(monthOf(lang, today)), tw), tx, top);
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
  return { w, h, items: p.items };
}
