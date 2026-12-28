// The other designs of the e-ink image, after the screen's own layouts and with their names: the month, two weeks, the
// agenda, a column per person, the family board, the simple day and the photo frame. Each draws the whole page, or
// returns false when it has nothing of its own to show (layout.js then draws its first one).
//
// Paper keeps what it shows until the panel wakes up, which may be hours: nothing here says the time, the part of the day
// or "now".
import { capHeight, drawable, fitText, hasEmoji, shrink, textWidth, wrapText } from './text.js';
import {
  agendaDays, birthdayHeight, cap, dayLine, deg, drawAgenda, drawBirthday, drawTodo, fmt, monthOf, timeText, todoHeight, todoLine, weatherIcon, weekdayOf,
} from './parts.js';
import { addDays, daysBetween, localDate } from '../core/lib/tz.js';
import { t } from '../core/lib/i18n.js';

const BLACK = '#000000';
const DAY_MS = 86_400_000;
const LANES_MAX = 40;
const mid = (face, size) => (size * capHeight(face)) / 2;
/** The middle of a line of `h` px as the baseline of its text. */
const base = (face, size, y, h) => y + h / 2 + mid(face, size);
const short = (lang, day, part) => cap(fmt(lang, { [part]: 'short' }).format(new Date(`${day}T00:00:00Z`)).replace(/\.$/, ''));
/** "oct" after a number; English and German write it with a capital. */
const monthShort = (lang, day) => (lang === 'en' || lang === 'de' ? short(lang, day, 'month') : short(lang, day, 'month').toLocaleLowerCase());
const nameOf = (e, lang) => (drawable(e.title) || t('einkEvent', lang)) + (Number.isInteger(e.age) ? ` (${e.age})` : '');
const withEmoji = (e, title) => (hasEmoji(e.emoji) ? `${[...e.emoji][0]} ${title}` : title);

/** The date and the weather in a line across the top, with a rule under it. Returns the y under it. */
function drawHead(p, data, m, w, wide) {
  const { lang, today, weather } = data;
  const h = p.px(wide ? 42 : 58);
  let right = m + w;
  if (data.lock) {
    p.icon('lock', right - p.px(22), m + h / 2 - p.px(12), p.px(22));
    right -= p.px(32);
  }
  if (weather) {
    const small = p.px(17), credit = p.px(12), big = p.px(38), icon = p.px(46);
    const hi = deg(weather.max), lo = deg(weather.min);
    const range = hi && lo ? `${hi} / ${lo}` : '';
    const from = weather.source ? fitText('text', credit, [drawable(weather.place), weather.source].filter(Boolean).join(' · '), w * (wide ? 0.24 : 0.36)) : '';
    const cw = Math.max(textWidth('bold', small, range), textWidth('text', credit, from));
    const x = right - cw;
    p.text('bold', small, range, x, m + h / 2 - p.px(3));
    p.text('text', credit, from, x, m + h / 2 + p.px(15));
    const tw = textWidth('display', big, deg(weather.temp));
    p.text('display', big, deg(weather.temp), x - p.px(12) - tw, base('display', big, m, h));
    p.icon(weatherIcon(weather.code, weather.isDay), x - p.px(18) - tw - icon, m + h / 2 - icon / 2, icon);
    right = x - p.px(30) - tw - icon;
  }
  const room = right - m;
  if (wide) {
    const size = p.px(33);
    const line = [dayLine(lang, today), dayLine(lang, today, { month: false })].find((s) => textWidth('display', size, s) <= room) ?? dayLine(lang, today);
    const s = shrink('display', size, line, room);
    p.text('display', s, fitText('display', s, line, room), m, base('display', s, m, h));
  } else {
    const wd = weekdayOf(lang, today), date = dayLine(lang, today, { weekday: false });
    const s = shrink('display', p.px(34), wd, room), d = shrink('text', p.px(22), date, room);
    p.text('display', s, fitText('display', s, wd, room), m, m + p.px(4) + s * capHeight('display'));
    p.text('text', d, fitText('text', d, date, room), m, m + h - p.px(6));
  }
  p.rect(m, m + h + p.px(4), w, p.px(3));
  return m + h + p.px(7);
}

// ---- weeks: the month and two weeks ----

/** What each week row shows: the bars of all-day and long events with their lane, and the events of each day. */
export function weekRows(data, weeks) {
  const { events, today, now, tz, lang, grid } = data;
  const cols = grid.cols;
  const long = [], timed = new Map();
  for (const e of events) {
    const at = Date.parse(e.start), to = Math.max(at, Date.parse(e.end) || at);
    if (e.allDay || to - at >= DAY_MS) {
      const start = e.allDay ? e.start : localDate(new Date(at), tz);
      const last = e.allDay ? (e.end > e.start ? addDays(e.end, -1) : e.start) : localDate(new Date(to - 1), tz);
      if (last >= today) long.push({ start, last, title: nameOf(e, lang), emoji: e.emoji, color: e.color });
      continue;
    }
    if ((to > at ? to : at + 15 * 60_000) <= now) continue;
    const day = localDate(new Date(at), tz);
    const row = { at, time: timeText(at, tz, data), title: nameOf(e, lang), emoji: e.emoji, color: e.color };
    const key = day < today ? today : day;
    if (timed.has(key)) timed.get(key).push(row); else timed.set(key, [row]);
  }
  long.sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : a.last > b.last ? -1 : a.last < b.last ? 1 : a.title.localeCompare(b.title)));
  return Array.from({ length: weeks }, (_, r) => {
    const days = cols.map((c) => addDays(grid.first, r * 7 + c));
    const lanes = [];
    const bars = [];
    for (const e of long) {
      const from = days.findIndex((d) => d >= e.start), to = days.findLastIndex((d) => d <= e.last);
      if (from < 0 || to < from) continue;
      let lane = lanes.findIndex((end) => end < from);
      if (lane < 0) lane = lanes.length;
      // (one past the last lane has no place in any panel: it only counts in "+3")
      if (lane < LANES_MAX) lanes[lane] = to;
      bars.push({ ...e, from, to, lane, open: e.start < days[from], goes: e.last > days[to] });
    }
    return { days, bars, timed: days.map((d) => (timed.get(d) ?? []).sort((a, b) => a.at - b.at || a.title.localeCompare(b.title))) };
  });
}

function drawWeeks(p, data, x, y, w, bottom, weeks) {
  const { lang, today, weather } = data;
  const rows = weekRows(data, weeks);
  const n = data.grid.cols.length;
  const cw = w / n;
  const at = (c) => Math.round(x + c * cw);
  const head = p.px(16), headH = p.px(24);
  rows[0].days.forEach((d, c) => p.text(d === today ? 'bold' : 'text', head, fitText('bold', head, short(lang, d, 'weekday'), cw - p.px(8)), at(c) + p.px(5), y + p.px(18)));
  const top = y + headH;
  const rowH = (bottom - top) / weeks;
  const roomy = rowH >= p.px(130) && cw >= p.px(92);
  // a narrow column has no room for the time and the title: the title says more
  const narrow = cw < p.px(84);
  const size = p.px(roomy ? 17 : 14);
  const num = p.px(roomy ? 24 : 17), numH = p.px(roomy ? 33 : 22);
  // the lines a little closer together when one more fits that way
  const slots = Math.max(1, Math.floor((rowH - numH - 1) / p.px(roomy ? 20.5 : 16.5)));
  const line = Math.min(p.px(roomy ? 22 : 18), Math.floor((rowH - numH - 1) / slots));
  const pad = p.px(4);
  for (let r = 0; r <= weeks; r++) p.rect(x, top + r * rowH - (r === weeks ? p.px(1) : 0), w, Math.max(1, p.px(r ? 1 : 2)));
  rows.forEach((row, r) => {
    const ry = Math.round(top + r * rowH);
    // a day keeps a line for its events when bars would take them all
    const lanes = Math.min(slots, Math.max(0, ...row.bars.map((b) => b.lane + 1)));
    const barLanes = lanes === slots && slots > 1 && row.timed.some((l) => l.length) ? slots - 1 : lanes;
    for (let c = 1; c < n; c++) p.rect(at(c), ry, 1, rowH);
    const shown = row.bars.filter((b) => b.lane < barLanes);
    for (const b of shown) {
      const bx = at(b.from) + (b.open ? 0 : p.px(3)), bw = at(b.to + 1) - (b.goes ? 0 : p.px(2)) - bx;
      const by = ry + numH + b.lane * line;
      p.items.push({ t: 'rect', x: bx, y: by, w: bw, h: line - p.px(2), color: b.color, solid: true });
      const full = withEmoji(b, b.title);
      const title = roomy && textWidth('bold', size, full) <= bw - 2 * pad ? full : b.title;
      p.text('bold', size, fitText('bold', size, title, bw - 2 * pad), bx + pad, base('bold', size, by, line - p.px(2)), 'left', b.color || BLACK);
    }
    row.days.forEach((d, c) => {
      const cx = at(c);
      const list = row.timed[c];
      const hidden = row.bars.filter((b) => b.lane >= barLanes && b.from <= c && b.to >= c).length;
      // the lines the bars leave free in this day, from the top
      const taken = new Set(shown.filter((b) => b.from <= c && b.to >= c).map((b) => b.lane));
      const free = Array.from({ length: slots }, (_, k) => k).filter((k) => !taken.has(k));
      const more = Math.max(0, list.length - free.length) + hidden;
      const moreS = p.px(roomy ? 15 : 13), moreW = more ? textWidth('bold', moreS, `+${more}`) + p.px(6) : 0;
      const plain = String(Number(d.slice(8))), withMonth = `${plain} ${monthShort(lang, d)}`;
      const month = d.endsWith('-01') || (r === 0 && c === 0);
      const label = month && textWidth('bold', num, withMonth) + p.px(12) + moreW <= cw ? withMonth : plain;
      const ly = base('bold', num, ry + p.px(3), numH - p.px(6));
      let nx = cx + p.px(5);
      if (d === today) {
        const lw = textWidth('bold', num, label) + p.px(10);
        p.rect(cx + p.px(1), ry + p.px(2), lw, numH - p.px(4));
        p.text('bold', num, label, cx + p.px(6), ly, 'left', BLACK);
        nx = cx + lw + p.px(1);
      } else nx += p.text(d < today ? 'text' : 'bold', num, label, nx, ly);
      const room = cw - p.px(5) - (data.colors ? p.px(8) : pad);
      const tx = cx + (data.colors ? p.px(9) : p.px(5));
      const text = (e) => (narrow ? e.title : `${e.time} ${roomy ? withEmoji(e, e.title) : e.title}`);
      const fits = list.slice(0, free.length);
      // the lines that are left go to the titles that need them, one each before a second one
      const wants = fits.map((e) => wrapText('text', size, text(e), room, roomy ? 3 : 2).length);
      const gets = fits.map(() => 1);
      let spare = free.length - list.length;
      for (let k = 2; k <= 3; k++) fits.forEach((_, i) => { if (spare > 0 && wants[i] >= k) { gets[i]++; spare--; } });
      let used = 0;
      for (const [i, e] of fits.entries()) {
        let run = 1;
        while (run < gets[i] && free[used + run] === free[used] + run) run++;
        const lines = wrapText('text', size, text(e), room, run);
        const ey = ry + numH + free[used] * line;
        if (data.colors) p.rect(cx + p.px(3), ey + p.px(2), p.px(3), lines.length * line - p.px(4), e.color);
        const time = lines[0].startsWith(e.time) ? e.time : '';
        lines.forEach((l, q) => {
          const by = base('text', size, ey + q * line, line);
          if (q || !time) p.text('text', size, l, tx, by);
          else {
            const tw = p.text('bold', size, time, tx, by);
            const rest = l.slice(time.length).trim();
            if (rest) p.text('text', size, fitText('text', size, rest, cx + cw - p.px(3) - tx - tw - p.px(4)), tx + tw + p.px(4), by);
          }
        });
        used += lines.length;
      }
      const right = cx + cw - p.px(4);
      if (more && nx + moreW <= right + p.px(4)) p.text('bold', moreS, `+${more}`, right, ly, 'right');
      const fc = d === today ? weather && { code: weather.code, max: weather.max } : weather?.daily?.[d];
      if (roomy && fc && !more) {
        const fs = p.px(15), hi = deg(fc.max), ic = p.px(24), hw = textWidth('text', fs, hi);
        if (nx + p.px(8) + ic + hw < right) {
          p.text('text', fs, hi, right, ly, 'right');
          p.icon(weatherIcon(fc.code), right - hw - ic - p.px(2), ry + (numH - ic) / 2, ic);
        }
      }
    });
  });
}

/** Weeks side by side, a day under the other: for an upright panel, where seven columns are too narrow to read. */
function drawWeekColumns(p, data, x, y, w, bottom, weeks) {
  const { lang, today, weather } = data;
  const rows = weekRows(data, weeks);
  const n = data.grid.cols.length;
  const cw = w / weeks, rowH = (bottom - y) / n;
  const headH = p.px(25), size = p.px(17), pad = p.px(7);
  const slots = Math.max(1, Math.floor((rowH - headH - p.px(3)) / p.px(20)));
  const line = Math.min(p.px(23), Math.floor((rowH - headH - p.px(3)) / slots));
  p.rect(x + cw, y, 1, bottom - y);
  for (let c = 1; c <= n; c++) p.rect(x, y + c * rowH - (c === n ? 1 : 0), w, 1);
  rows.forEach((row, r) => row.days.forEach((d, c) => {
    const left = x + r * cw + (r ? pad : 0), right = x + (r + 1) * cw - (r < weeks - 1 ? pad : 0), top = Math.round(y + c * rowH);
    const by = base('bold', size, top + p.px(2), headH - p.px(3));
    const list = [...row.bars.filter((b) => b.from <= c && b.to >= c && d >= today), ...row.timed[c]];
    const more = list.length > slots ? `+${list.length - slots}` : '';
    let fc = d === today ? weather && { code: weather.code, max: weather.max } : weather?.daily?.[d];
    const fcW = fc ? textWidth('text', p.px(15), deg(fc.max)) + p.px(32) : 0;
    const moreW = more ? textWidth('bold', p.px(14), more) + p.px(8) : 0;
    const name = `${short(lang, d, 'weekday')} ${Number(d.slice(8))}`, long = `${name} ${monthShort(lang, d)}`;
    const fits = (s, w2) => textWidth('bold', size, s) + p.px(14) + w2 <= right - left;
    // the day first, then how many more there are, then the weather and the month
    if (fc && !fits(name, moreW + fcW)) fc = null;
    const label = (d.endsWith('-01') || (!r && !c)) && fits(long, moreW + (fc ? fcW : 0)) ? long : name;
    if (d === today) {
      p.rect(left, top + p.px(2), textWidth('bold', size, label) + p.px(12), headH - p.px(3));
      p.text('bold', size, label, left + p.px(6), by, 'left', BLACK);
    } else p.text(d < today ? 'text' : 'bold', size, label, left, by);
    let edge = right;
    if (fc) {
      edge -= p.text('text', p.px(15), deg(fc.max), right, by, 'right') + p.px(24);
      p.icon(weatherIcon(fc.code), edge, top + p.px(2), p.px(22));
      edge -= p.px(8);
    }
    if (fits(label, moreW)) p.text('bold', p.px(14), more, edge, by, 'right');
    list.slice(0, slots).forEach((e, i) => {
      const at = top + headH + i * line, room = right - left;
      if (!e.time) {
        p.items.push({ t: 'rect', x: Math.round(left), y: at, w: Math.round(room), h: line - p.px(2), color: e.color, solid: true });
        p.text('bold', size, fitText('bold', size, withEmoji(e, e.title), room - p.px(10)), left + p.px(5), base('bold', size, at, line - p.px(2)), 'left', e.color || BLACK);
        return;
      }
      let tx = left;
      if (data.colors) { p.rect(left, at + p.px(2), p.px(4), line - p.px(4), e.color); tx += p.px(9); }
      const eb = base('text', size, at, line);
      tx += p.text('bold', size, e.time, tx, eb) + p.px(6);
      p.text('text', size, fitText('text', size, withEmoji(e, e.title), right - tx), tx, eb);
    });
  }));
}

function weeksPage(weeks) {
  return (p, data, w, h, wide) => {
    const m = p.px(wide ? 14 : 16);
    const y = drawHead(p, data, m, w - 2 * m, wide);
    const draw = weeks && !wide ? drawWeekColumns : drawWeeks;
    draw(p, data, m, y, w - 2 * m, h - m, weeks ?? data.grid.weeks);
    return true;
  };
}

// ---- lists ----

/** The days with their events, in two columns on a wide panel. */
function agenda(p, data, w, h, wide) {
  const m = p.px(20), fw = w - 2 * m;
  const y = drawHead(p, data, m, fw, wide) + p.px(14);
  const cols = fw >= p.px(620) ? 2 : 1, gap = p.px(30);
  const cw = (fw - gap * (cols - 1)) / cols;
  const rest = drawAgenda(p, data, m, y, cw, h - m, { ahead: 30 });
  if (cols === 2) {
    p.rect(m + cw + gap / 2, y, Math.max(1, p.px(1.5)), h - m - y);
    drawAgenda(p, data, m + cw + gap, y, cw, h - m, { rest });
  }
  return true;
}

/** A column per person (calendar): today, tomorrow and the next days with something, as many as fit. */
function people(p, data, w, h, wide) {
  const { lang, today } = data;
  const list = data.people ?? [];
  if (!list.length) return false;
  const m = p.px(18), fw = w - 2 * m;
  let y = drawHead(p, data, m, fw, wide) + p.px(9);
  const mine = (e) => list.some((s) => s.id === e.sourceId || s.id === e.who?.calendarId);
  // what is for everyone (holidays, birthdays): one line over the columns
  const shared = agendaDays({ ...data, events: data.events.filter((e) => !mine(e) && (e.allDay || e.kind === 'holidays' || e.kind === 'birthdays')) }, 1);
  if (shared.length) {
    const s = p.px(17);
    // (more than one line has room for)
    const text = shared.flatMap((d) => d.rows.slice(0, 20).map((r) => `${r.emoji ? `${r.emoji} ` : ''}${r.title} · ${t(d.day === today ? 'einkToday' : 'einkTomorrow', lang).toLocaleLowerCase()}`)).join('    ');
    p.text('bold', s, fitText('bold', s, text, fw), m, y + p.px(17));
    y += p.px(27);
  }
  const gap = p.px(12);
  const bands = Math.ceil(list.length / Math.max(1, Math.floor((fw + gap) / p.px(138))));
  const per = Math.ceil(list.length / bands);
  const cw = (fw - gap * (per - 1)) / per, ch = (h - m - y - p.px(8) * (bands - 1)) / bands;
  const size = p.px(18), line = p.px(23), name = p.px(19), nameH = p.px(30), dayS = p.px(15);
  list.forEach((s, i) => {
    const x = m + (i % per) * (cw + gap), top = y + Math.floor(i / per) * (ch + p.px(8)), end = top + ch;
    p.items.push({ t: 'rect', x: Math.round(x), y: Math.round(top), w: Math.round(cw), h: nameH, color: s.color, solid: true });
    const label = drawable(s.name) || String(i + 1);
    const ns = shrink('bold', name, label, cw - p.px(14));
    p.text('bold', ns, fitText('bold', ns, label, cw - p.px(14)), x + p.px(7), base('bold', ns, top, nameH), 'left', s.color || BLACK);
    const days = new Map(agendaDays({ ...data, events: data.events.filter((e) => e.sourceId === s.id || e.who?.calendarId === s.id) }).map((d) => [d.day, d.rows]));
    let at = top + nameH;
    const tomorrow = addDays(today, 1);
    for (const [k, day] of [today, tomorrow, ...[...days.keys()].filter((d) => d > tomorrow)].entries()) {
      const rows = days.get(day) ?? [];
      const headH = p.px(k ? 29 : 25);
      if (at + headH + line > end) break;
      p.text('bold', dayS, fitText('bold', dayS, k === 0 ? t('einkToday', lang) : k === 1 ? t('einkTomorrow', lang) : `${short(lang, day, 'weekday')} ${dayLine(lang, day, { weekday: false })}`, cw), x, at + headH - p.px(7));
      p.rect(x, at + headH - p.px(3), cw, Math.max(1, p.px(1)));
      at += headH;
      if (!rows.length) {
        p.text('text', size, '–', x, base('text', size, at, line));
        at += line;
        continue;
      }
      // tomorrow keeps its heading and a line
      const limit = k === 0 && end - at > p.px(150) ? end - p.px(29) - line : end;
      for (const [j, r] of rows.entries()) {
        const text = `${r.time ? `${r.time} ` : ''}${r.emoji ? `${r.emoji} ` : ''}${r.title}`;
        const left = Math.floor((limit - at) / line + 0.01);
        const others = rows.length - j - 1;
        if (left < 1 || (left === 1 && others)) {
          if (left >= 1) { p.text('bold', p.px(15), t('einkMore', lang).replace('{n}', others + 1), x, base('bold', p.px(15), at, line)); at += line; }
          break;
        }
        const inner = r.allDay ? p.px(9) : 0;
        const lines = wrapText('text', size, text, cw - inner, Math.max(1, Math.min(3, left - others)));
        if (r.allDay) p.rect(x, at + p.px(3), p.px(4), lines.length * line - p.px(6), data.colors ? r.color : undefined);
        lines.forEach((l, q) => {
          const by = base('text', size, at + q * line, line);
          if (q || !r.time || !l.startsWith(r.time)) { p.text('text', size, l, x + inner, by); return; }
          const tw = p.text('bold', size, r.time, x, by);
          const rest = l.slice(r.time.length).trim();
          if (rest) p.text('text', size, fitText('text', size, rest, cw - tw - p.px(5)), x + tw + p.px(5), by);
        });
        at += lines.length * line + p.px(2);
      }
    }
  });
  return true;
}

/** To-dos, what is coming and the message on one side, a short agenda on the other. */
function board(p, data, w, h, wide) {
  const { lang } = data;
  const m = p.px(20), fw = w - 2 * m;
  let y = drawHead(p, data, m, fw, wide) + p.px(14);
  const note = drawable(data.message ?? '');
  if (note) {
    const s = p.px(20), lines = wrapText('bold', s, note, fw - p.px(20), 2), lh = p.px(26);
    const bh = lines.length * lh + p.px(10);
    p.rect(m, y, fw, bh);
    lines.forEach((l, i) => p.text('bold', s, l, m + p.px(10), base('bold', s, y + p.px(5) + i * lh, lh), 'left', BLACK));
    y += bh + p.px(14);
  }
  const todo = data.todo?.items.length ? data.todo : null;
  const soon = data.soon ?? [];
  const bottom = h - m;
  const drawSoon = (x, top, sw, max) => {
    soon.slice(0, max).forEach((b, i) => {
      const by = top + i * birthdayHeight(p);
      drawBirthday(p, b, x, by, sw, lang);
    });
  };
  if (!todo && !soon.length) {
    // nothing for this side: the agenda takes the page
    const cols = wide ? 2 : 1, gap = p.px(30), cw = (fw - gap * (cols - 1)) / cols;
    const rest = drawAgenda(p, data, m, y, cw, bottom);
    if (cols === 2) drawAgenda(p, data, m + cw + gap, y, cw, bottom, { rest });
    return true;
  }
  if (wide) {
    const gap = p.px(32), lw = Math.round(fw * 0.42), rx = m + lw + gap;
    let n = Math.min(soon.length, todo ? 2 : 6, Math.floor((bottom - y) / birthdayHeight(p)));
    // the to-dos keep three lines
    while (todo && n && bottom - n * birthdayHeight(p) - p.px(18) - y < todoHeight(p, Math.min(3, todo.items.length))) n--;
    let foot = bottom;
    if (n) {
      foot = todo ? bottom - n * birthdayHeight(p) : y;
      drawSoon(m, foot, lw, n);
      if (todo) { p.rect(m, foot - p.px(8), lw, Math.max(1, p.px(1.5))); foot -= p.px(18); }
    }
    if (todo) drawTodo(p, todo, m, y, lw, Math.max(1, Math.min(todo.items.length, Math.floor((foot - y - p.px(28)) / todoLine(p)))), 1, lang);
    p.rect(m + lw + gap / 2, y, Math.max(1, p.px(1.5)), bottom - y);
    drawAgenda(p, data, rx, y, m + fw - rx, bottom);
    return true;
  }
  let foot = bottom;
  const n = Math.min(soon.length, 2);
  if (n) {
    foot -= n * birthdayHeight(p);
    drawSoon(m, foot, fw, n);
    p.rect(m, foot - p.px(8), fw, Math.max(1, p.px(1.5)));
    foot -= p.px(18);
  }
  if (todo) {
    const lines = Math.max(1, Math.min(todo.items.length, Math.floor(((foot - y) * 0.42 - p.px(28)) / todoLine(p))));
    drawTodo(p, todo, m, y, fw, lines, 1, lang);
    y += todoHeight(p, lines) + p.px(12);
  }
  drawAgenda(p, data, m, y, fw, foot);
  return true;
}

// ---- one thing at a time ----

/** The next events worth a place of their own, each with its day: today's timed ones, then all-day ones, then the next day's. */
function nextUp(data) {
  const days = agendaDays(data, 7);
  const order = (rows) => [...rows.filter((r) => !r.allDay), ...rows.filter((r) => r.allDay)];
  const own = days.find((d) => d.day === data.today);
  const list = own ? order(own.rows).map((r) => ({ ...r, day: own.day })) : [];
  for (const d of days) if (d.day !== data.today) list.push(...order(d.rows).map((r) => ({ ...r, day: d.day })));
  return list;
}
const dayName = (data, day) => (day === data.today ? t('einkToday', data.lang) : daysBetween(data.today, day) === 1 ? t('einkTomorrow', data.lang) : dayLine(data.lang, day));

/** The day and what is next, in the largest letters there is room for. */
function simpleDay(p, data, w, h, wide) {
  const { lang, today, weather } = data;
  const m = p.px(28), fw = w - 2 * m;
  const wd = weekdayOf(lang, today);
  // (a low panel, or letters made larger: what is next keeps half of it)
  const tall = h - 2 * m;
  const wdSize = Math.min(p.px(wide ? 128 : 116), Math.floor(tall * 0.32), Math.floor((p.px(100) * fw) / textWidth('display', p.px(100), wd)));
  let y = m + wdSize * capHeight('display');
  p.text('display', wdSize, wd, m - p.px(3), y);
  if (data.lock) p.icon('lock', w - m - p.px(26), m - p.px(8), p.px(26));
  const date = cap(dayLine(lang, today, { weekday: false }));
  const icon = p.px(64), big = p.px(50), credit = p.px(13);
  const wxW = weather ? icon + p.px(8) + textWidth('display', big, deg(weather.temp)) : 0;
  const dSize = shrink('bold', Math.min(p.px(50), Math.floor(tall * 0.12)), date, fw - (wide && wxW ? wxW + p.px(24) : 0));
  y += p.px(26) + dSize * capHeight('bold');
  p.text('bold', dSize, date, m, y);
  const drawWx = (x, middle) => {
    p.icon(weatherIcon(weather.code, weather.isDay), x, middle - icon / 2, icon);
    p.text('display', big, deg(weather.temp), x + icon + p.px(8), middle + mid('display', big));
  };
  const by = weather?.source ? [drawable(weather.place), weather.source].filter(Boolean).join(' · ') : '';
  if (weather && wide) {
    drawWx(w - m - wxW, y - mid('bold', dSize));
    p.text('text', credit, fitText('text', credit, by, fw * 0.4), w - m, y + p.px(30), 'right');
  } else if (weather) {
    y += p.px(14) + icon;
    drawWx(m - p.px(4), y - icon / 2);
    p.text('text', credit, fitText('text', credit, by, fw - wxW - p.px(20)), m + wxW + p.px(16), y - icon / 2 + mid('text', credit));
  }
  y += Math.min(p.px(wide ? 42 : 20), tall * 0.1);
  p.rect(m, y, fw, p.px(4));
  y += p.px(20);
  const bottom = h - m;
  const list = nextUp(data);
  if (!list.length) {
    const s = p.px(44);
    p.text('bold', s, fitText('bold', s, t('einkNoEvents', lang), fw), m, y + s);
    return true;
  }
  const when = (e) => (e.time ? `${dayName(data, e.day)} · ${e.time}` : dayName(data, e.day));
  const label = p.px(30), first = list[0];
  p.text('text', label, fitText('text', label, when(first), fw), m, y + p.px(26));
  y += p.px(40);
  // the title in the largest letters that leave room for it whole, then the next one smaller
  const second = list[1];
  const secondH = second && bottom - y > p.px(150) ? p.px(58) : 0;
  let size = p.px(56), lines = [];
  for (; ; size -= p.px(4)) {
    const max = Math.max(1, Math.floor((bottom - secondH - y) / (size * 1.16)));
    lines = wrapText('bold', size, first.title, fw, max);
    if (!lines[lines.length - 1].endsWith('…') || size <= p.px(24)) break;
  }
  lines.forEach((l, i) => p.text('bold', size, l, m, y + size * (0.86 + i * 1.16)));
  if (secondH) {
    const s = p.px(26);
    p.text('text', s, fitText('text', s, `${when(second)} · ${second.title}`, fw), m, bottom - p.px(6));
  }
  return true;
}

/** The photo, with the date, the weather and the next event on a white card in the corner of the screen's own layout. */
function photoFrame(p, data, w, h, wide) {
  if (!data.photo) return false;
  const { lang, today, weather } = data;
  p.items.push({ t: 'photo', ...data.photo, x: 0, y: 0, w, h });
  const pad = p.px(16), max = w * (wide ? 0.46 : 0.8) - 2 * pad;
  const wd = weekdayOf(lang, today), date = `${Number(today.slice(8))}`, month = cap(monthOf(lang, today));
  const num = p.px(66), s = p.px(26), small = p.px(18), credit = p.px(12), icon = p.px(44), temp = p.px(34);
  const nw = textWidth('display', num, date);
  const sideW = Math.max(textWidth('bold', s, wd), textWidth('text', s, month));
  const wxW = weather ? p.px(22) + icon + p.px(4) + textWidth('display', temp, deg(weather.temp)) : 0;
  const under = weather && nw + p.px(12) + sideW + wxW > max;
  const next = nextUp(data)[0];
  const title = next ? wrapText('bold', small, next.title, max, 2) : [];
  const when = next ? fitText('text', small, next.time ? `${dayName(data, next.day)} · ${next.time}` : dayName(data, next.day), max) : '';
  const by = weather?.source ? fitText('text', credit, [drawable(weather.place), weather.source].filter(Boolean).join(' · '), max) : '';
  const topW = nw + p.px(12) + sideW;
  const cw = Math.max(under ? Math.max(topW, wxW - p.px(22)) : topW + wxW, textWidth('text', small, when), textWidth('text', credit, by), ...title.map((l) => textWidth('bold', small, l)));
  const topH = p.px(56), line = p.px(24);
  const ch = topH + (under ? icon + p.px(4) : 0) + (next ? p.px(14) + (1 + title.length) * line : 0) + (by ? p.px(18) : 0);
  const bw = Math.round(cw + 2 * pad), bh = Math.round(ch + 2 * pad), edge = p.px(14);
  const corner = data.corner ?? 'br';
  const bx = corner.endsWith('l') ? edge : w - edge - bw, byTop = corner.startsWith('t') ? edge : h - edge - bh;
  p.items.push({ t: 'rect', x: bx, y: byTop, w: bw, h: bh, white: true });
  const x = bx + pad;
  let y = byTop + pad;
  p.text('display', num, date, x - p.px(2), y + num * capHeight('display') + p.px(2));
  p.text('bold', s, wd, x + nw + p.px(12), y + p.px(20));
  p.text('text', s, month, x + nw + p.px(12), y + p.px(49));
  if (data.lock) p.icon('lock', bx + bw - p.px(26), byTop + p.px(5), p.px(20));
  const wx = (at, middle) => {
    p.icon(weatherIcon(weather.code, weather.isDay), at, middle - icon / 2, icon);
    p.text('display', temp, deg(weather.temp), at + icon + p.px(4), middle + mid('display', temp));
  };
  if (weather && !under) wx(x + topW + p.px(22), y + topH / 2 - p.px(2));
  y += topH;
  if (under) { wx(x - p.px(3), y + p.px(4) + icon / 2); y += icon + p.px(4); }
  if (next) {
    p.rect(x, y + p.px(5), cw, Math.max(1, p.px(1.5)));
    y += p.px(14);
    p.text('text', small, when, x, base('text', small, y, line));
    title.forEach((l, i) => p.text('bold', small, l, x, base('bold', small, y + (i + 1) * line, line)));
    y += (1 + title.length) * line;
  }
  p.text('text', credit, by, x, y + p.px(15));
  return true;
}

/** Design → draws the page; false when it has nothing to show. The first one ("today") is layout.js itself. */
export const DESIGNS = Object.freeze({ bigCalendar: weeksPage(), twoWeeks: weeksPage(2), agenda, people, board, simpleDay, photoFrame });
