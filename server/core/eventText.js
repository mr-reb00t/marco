// Finds events in a text without any model: the school letter, the appointment by SMS, the club's list of dates
// (server/eventImport.js uses it when no provider is set up, or when the person asks for it). It reads dates, ranges,
// lists of days, weekdays, "every Tuesday" and hours in the ten languages, and takes the title from the words around
// them. It is a helper with a person checking every line after it, so it leaves out what it cannot place. Pure.
//
//   readEvents(text, { today, lang, monthFirst }) → { lang, events: [ImportEvent] }
//
// ImportEvent: an event draft (core/eventDraft.js, repeat as an object) plus `quote`, the words it came from.
import { addDays, daysBetween } from './lib/tz.js';
import { weekdayOf } from './localEvents.js';
import { LANG_WORDS } from './eventTextLangs.js';

export const MAX_TEXT = 40_000;
export const MAX_EVENTS = 40;
const TITLE_CHARS = 80;
const QUOTE_CHARS = 200;
/** A date without a year this far behind is the one of this year (and past), not next year's. */
const BEHIND_DAYS = 60;

// ---------------------------------------------------------------- text

const ONE = { ł: 'l', Ł: 'l', ø: 'o', Ø: 'o', œ: 'o', Œ: 'o', æ: 'a', Æ: 'a', ß: 's', đ: 'd', Đ: 'd', ª: 'a', º: 'o', '’': "'", '‘': "'", '`': "'", '´': "'", '–': '-', '—': '-', '−': '-', '‐': '-', '‑': '-' };
/** Lower case without accents, one character for each one of `s`, so a position in one is the same place in the other. */
export function foldSame(s) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    out += ONE[c] ?? (c < '\u0080' ? c.toLowerCase() : (c.normalize('NFD')[0].toLowerCase()[0] ?? c));
  }
  return out;
}

/** The text as it is read: composed letters, plain spaces, no invisible or direction marks. */
const tidy = (s) => String(s ?? '').slice(0, MAX_TEXT * 2).normalize('NFC')
  .replace(/\r\n?/g, '\n').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\u00ad]/g, '')
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0009\u000b-\u001f\u007f\u00a0\u2000-\u200a\u202f\u3000]/g, ' ').slice(0, MAX_TEXT);

// ---------------------------------------------------------------- the words of each language, as expressions

const W = '(?<![a-z0-9])'; // a word starts
const E = '(?![a-z0-9])'; // a word ends
const compiled = new Map();
function wordsOf(lang) {
  let c = compiled.get(lang);
  if (c) return c;
  const w = LANG_WORDS[lang];
  const month = w.months.map((m, i) => `(?<m${i}>${m})`).join('|');
  const anyMonth = w.months.join('|');
  const dayFull = w.days.map((d) => d[0]).join('|');
  const dayAny = w.days.map((d) => `${d[0]}|${d[1]}`).join('|');
  const art = '(?:el|den|dem|the|o|a|dia|dzien|dnia|d\\.|le|il|jour|giorno)';
  const wd = `(?:${W}(?<wd>${dayAny})${E}\\.?,? ?(?:${art} )*)?`;
  const day = '(?<d>0?[1-9]|[12]\\d|3[01])';
  const ord = `(?:(?: ?(?:st|nd|rd|th|\\.o|o|a|er|r|n|t|e|ste|de))${E}|\\.|°)?`;
  const year = '(?:(?:,? ?(?:del? |de l\')?|,? )(?<y>20\\d\\d)(?!\\d)(?: ?r\\.?(?![a-z]))?)?';
  const of = w.of ? `(?: ?(?:${w.of}) ?| ?[-./]? ?)` : ' ?[-./]? ?';
  c = {
    w,
    dates: [
      new RegExp(`${wd}(?<![\\d.,/:])${day}${ord}${of}(?:${month})${E}\\.?${year}`, 'g'),
      ...(lang === 'en' ? [new RegExp(`${wd}${W}(?:${month})\\.? (?:the )?${day}(?:st|nd|rd|th)?(?![\\d:]|[.]\\d)(?!\\s?(?:am|pm)${E})${year}`, 'g')] : []),
      /(?<![\d.,/:-])(?<y>20\d\d)-(?<n2>0[1-9]|1[0-2])-(?<n1>0[1-9]|[12]\d|3[01])(?!\d)/g,
      new RegExp(`${wd}(?<![\\d.,/:€$£])(?<n1>[0-3]?\\d) ?(?<sep>[./-]) ?(?<n2>[0-3]?\\d)(?:(?: ?\\k<sep> ?(?<y>20\\d\\d|\\d\\d)(?![\\d:]|[.,]\\d))|(?<dot>\\.)|)(?!\\d|[/:]\\d|[.,]\\d| ?(?:€|eur|kr|zl|%|h${E}|uhr|uur|x |kg|km|stk|stuks))(?: ?r\\.${'(?![a-z])'})?`, 'g'),
    ],
    monthRe: new RegExp(`${W}(?:${anyMonth})${E}`, 'g'),
    dayRe: new RegExp(`${W}(?:${dayFull})${E}`, 'g'),
    dayIndex: w.days.map((d) => new RegExp(`^(?:${d[0]}|${d[1]})$`)),
    /** "del 12 " before "al 16 de octubre": the first day of a range that names its month once */
    rangeStart: new RegExp(`(?:${W}(?:${dayAny})${E}\\.?,? ?(?:${art} )*)?(?<![\\d.,/:])(0?[1-9]|[12]\\d|3[01])${ord},? ?(?:-|(?:${w.to}))(?: ?(?:${art}))* ?$`),
    rangeJoin: new RegExp(`^[ ,.]*(?:-|${W}(?:${w.to})${E})(?: ?${art}${E})* ?$`),
    /** "12, 19 y " before "26 de octubre" */
    listStart: new RegExp(`((?:(?<![\\d.,/:])(?:0?[1-9]|[12]\\d|3[01])${ord} ?, ?(?:${art} )*)*(?<![\\d./:])(?:0?[1-9]|[12]\\d|3[01])${ord} (?:${w.and})(?: ${art}${E})* ?)$`),
    every: new RegExp(`${W}(?:${w.every}) (?<list>(?:${dayFull})(?:(?:, ?| (?:${w.and}) )(?:(?:${w.every}) )?(?:${dayFull}))*)${E}`, 'g'),
    pair: new RegExp(`${W}(?:${dayFull})(?:, ?(?:${dayFull}))* (?:${w.and}) (?:${dayFull})${E}`),
    until: new RegExp(`${W}(?:${w.to}|${w.at})(?: ?${art}${E})* ?$`),
    alone: new RegExp(`(?:${W}(?<next>${w.next}) )?${W}(?<wd>${dayFull})${E}(?: (?<next2>${w.next})${E})?`, 'g'),
    near: [[new RegExp(`${W}(?:${w.after})${E}`), 2], [new RegExp(`${W}(?:${w.tomorrow})${E}`), 1], [new RegExp(`${W}(?:${w.today})${E}`), 0]],
    timeRange: new RegExp(`(?<between>${W}(?:${w.between}) )?(?<p>${W}(?:${w.from}|${w.at}) )?(?<![\\d.,/:€$£-])(?<h1>[01]?\\d|2[0-4])(?:(?<s1> ?[:.hu] ?)(?<n1>[0-5]\\d)(?!\\d))?(?<u1> ?(?:[ap]\\.? ?m${E}\\.?|h(?:rs?|oras?|ores?)?${E}\\.?|horas?${E}|uhr${E}|uur${E}|u${E}))? ?(?<j>-|${W}(?:${w.to})${E}|(?:${w.and})${E}) ?(?:(?:${w.at}|as|les|las) )?(?<h2>[01]?\\d|2[0-4])(?:(?<s2> ?[:.hu] ?)(?<n2>[0-5]\\d))?(?![\\d%€$]|[./,]\\d)(?<u2> ?(?:[ap]\\.? ?m${E}\\.?|h(?:rs?|oras?|ores?)?${E}\\.?|horas?${E}|uhr${E}|uur${E}|u${E}))?`, 'g'),
    timeOne: new RegExp(`(?<p>${W}(?:${w.at}) ?)?(?<![\\d.,/:€$£-])(?<h1>[01]?\\d|2[0-4])(?:(?<s1> ?[:.] ?| ?h ?|u ?)(?<n1>[0-5]\\d))?(?![\\d%]|[:/,]\\d|\\.\\d| ?(?:€|eur|kr${E}|zl${E}|kg|km|%))(?<u1> ?(?:[ap]\\.? ?m${E}\\.?|o'clock|h(?:rs?|oras?|ores?)?${E}\\.?|horas?${E}|uhr${E}|uur${E}|u${E}))?`, 'g'),
    pm: new RegExp(`^,? ?(?:${w.pm})${E}`),
    am: new RegExp(`^,? ?(?:${w.am})${E}`),
    label: new RegExp(`^[\\s>•·*-]*(?:(?<date>${w.date})|(?<time>${w.time})|(?<place>${w.place})|(?<what>${w.what}))(?: *: *|\\s{2,})`),
    labelOnly: new RegExp(`^(?:${w.date}|${w.time}|${w.place})$`),
    not: new RegExp(`${W}(?:${w.not})${E}`),
    greeting: new RegExp(`^[\\s¡!]*(?:${w.hello})${E}[^,.:!]{0,25}[,:!] *`),
    hello: new RegExp(`^[\\s¡!]*(?:${w.hello})${E}`),
    where: new RegExp(`^[ ,;:-]*(?:${w.where})${E} ?(?:(?:the|el|la|las|los|l'|els|les|der|dem|den|die|das|de|het|o|a|os|as|n[oa]s?)${E} ?|l?')?`),
    tell: new RegExp(`^.*?(?:${w.tell})(?![a-z]) *`),
    verbEnd: new RegExp(`(?:${W}(?:${w.verb}|${w.prep})|[ ,;:.!(\\[\\]"'«»„“”*|/+-])$`),
    leadStart: new RegExp(`^(?:(?:${w.lead}|${w.verb})${E}|[ ,;:.)\\[\\]"'«»„“”*•·|/+>-]|l'|d')`),
    verbLast: new RegExp(` (?:${w.verb})$`),
    stop: new Set(w.stop.split(' ')),
  };
  compiled.set(lang, c);
  return c;
}

/** The language of a folded text: its frequent words, months and weekdays. `hint` (the household's) wins a close call. */
export function guessLang(folded, hint = 'en') {
  const count = new Map();
  for (const m of folded.slice(0, 8000).matchAll(/[a-z']+/g)) count.set(m[0], Math.min(6, (count.get(m[0]) ?? 0) + 1));
  let best = hint in LANG_WORDS ? hint : 'en';
  let top = -1;
  for (const lang of Object.keys(LANG_WORDS)) {
    const c = wordsOf(lang);
    let n = lang === hint ? 1.5 : 0;
    for (const s of c.stop) n += count.get(s) ?? 0;
    n += 3 * (folded.match(c.monthRe) ?? []).filter((x) => x.length > 3).length + 3 * (folded.match(c.dayRe) ?? []).length;
    // "Data: …", "Lloc: …": a form says its language with its labels
    for (const l of folded.slice(0, 8000).split('\n')) if (c.label.test(l)) n += 2;
    if (n > top) { top = n; best = lang; }
  }
  return best;
}

// ---------------------------------------------------------------- lines

const ABBR = new Set('sr sra srta sres dr dra d dna mr mrs ms st prof profa av avda tel telf nr no num ul os godz kl bzw ca str al pl art pag ej etc g r ks inz mgr z b u a s vs bl hr fr dhr mevr kv t m o sta sto exmo mme mlle dott dottssa sig sigra prof ecc'.split(' '));

/** Lines of one paragraph that a page or a photo cut are one line again (the line break becomes a space). */
function joinLines(text, folded, c) {
  const chars = [...text.split('')];
  const lines = [];
  let at = 0;
  for (const l of text.split('\n')) { lines.push([at, at + l.length]); at += l.length + 1; }
  for (let i = 0; i + 1 < lines.length; i++) {
    const [a, b] = lines[i];
    const [x, y] = lines[i + 1];
    const cur = text.slice(a, b).trimEnd();
    const next = text.slice(x, y).trimStart();
    if (!cur || !next || /[.:;!?]$/.test(cur) || /^[-•·*>|]/.test(next) || c.label.test(folded.slice(x, y))) continue;
    const lower = /^[a-zà-öø-ÿąćęłńóśźż(]/.test(next);
    const dated = /^\d{1,2}([:.h]\d\d|[./-]\d)/.test(next);
    if ((lower && cur.length > 14) || (cur.length >= 62 && !dated)) chars[b] = ' ';
  }
  return chars.join('');
}

/** The words right before an hour written like a date ("kl. 10.20"). */
const HOUR_LEAD = /(?:^|[^a-z])(?:kl\.?|klokken|um|om|a las|as|a les|godz\.?|at|ore|alle|dalle) ?$/;

/** Ends of sentences in a line, as positions: never inside "12. Oktober", "p. m." or "Dr. Vila". */
function sentenceEnds(folded, text, monthRe) {
  const out = [];
  for (const m of text.matchAll(/[.!?] +(?=["'«„“¡¿(]?[A-ZÀ-ÖØ-ÞĄĆĘŁŃÓŚŹŻ])/g)) {
    const before = folded.slice(Math.max(0, m.index - 14), m.index);
    const word = /[a-z0-9:.]+$/.exec(before)?.[0] ?? '';
    const next = folded.slice(m.index + m[0].length, m.index + m[0].length + 14);
    if (text[m.index] === '.') {
      if (ABBR.has(word)) continue;
      if (/^\d{1,2}$/.test(word)) continue;
      // "12.10. Wandertag", "bis 10.10. Bescheid geben": a day and a month, unless an hour was announced
      const dm = /^(\d{1,2})\.(\d{1,2})$/.exec(word);
      if (dm && Number(dm[1]) <= 31 && Number(dm[2]) <= 12 && !HOUR_LEAD.test(folded.slice(0, m.index - word.length))) continue;
      monthRe.lastIndex = 0;
      if (/\d$/.test(word) && monthRe.exec(next)?.index === 0) continue;
    }
    out.push(m.index + 1);
  }
  return out;
}

/** The pieces the reader works on: { start, end, para, line } over the text, in order. */
function unitsOf(text, folded, c) {
  const units = [];
  let para = 0;
  let at = 0;
  let line = 0;
  for (const l of text.split('\n')) {
    if (!l.trim()) para++;
    else {
      let from = 0;
      for (const e of [...sentenceEnds(folded.slice(at, at + l.length), l, c.monthRe), l.length]) {
        if (l.slice(from, e).trim()) units.push({ start: at + from, end: at + e, para, line });
        from = e;
      }
    }
    line++;
    at += l.length + 1;
  }
  return units;
}

// ---------------------------------------------------------------- dates

const pad = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => {
  const s = `${y}-${pad(m)}-${pad(d)}`;
  return addDays(s, 0) === s ? s : null;
};

/** The year of a date that has none: the one its weekday says, else the next time it comes round. */
function yearOf(m, d, wd, today) {
  const y = Number(today.slice(0, 4));
  const all = [y, y + 1, y - 1].map((x) => iso(x, m, d)).filter(Boolean);
  if (wd !== null) {
    const hit = all.find((x) => weekdayOf(x) === wd && Math.abs(daysBetween(today, x)) < 370);
    if (hit) return hit;
  }
  const mine = iso(y, m, d);
  if (mine && daysBetween(mine, today) <= BEHIND_DAYS) return mine;
  return iso(y + 1, m, d) ?? mine;
}

/** Every date written in `s` (folded): [{ start, end, date, endDate, more: [date], wd }]. */
function findDates(s, c, { today, monthFirst }) {
  const hits = [];
  for (const re of c.dates) {
    for (const m of s.matchAll(re)) {
      const g = m.groups;
      const wd = g.wd ? c.dayIndex.findIndex((x) => x.test(g.wd)) : null;
      let day;
      let mon;
      if (g.n1 !== undefined) {
        [day, mon] = [Number(g.n1), Number(g.n2)];
        const two = g.n1.length === 2 && g.n2.length === 2;
        if (!g.y) {
          // "3.5", "1/2", "10-12": only a date with a weekday, a preposition, both numbers in full or the final dot
          const led = /(?:^|[ (])(?:el|del|al?|dia|on|by|from|to|em|de|do|ate|op|van|tot|voor|den|d\.|fra|til|pa|dnia|od|am|vom|bis|zum|ab|fins|n[oa]|se?nest|le|il|du|au|dal|entro|avant)\s*$/.test(s.slice(Math.max(0, m.index - 9), m.index));
          if (g.sep === '-' && !wd && wd !== 0) continue;
          if (g.sep === '.' && !g.dot && wd === null && !led) continue;
          if (g.sep === '/' && wd === null && !led && !two && !/^\W*$/.test(s.slice(0, m.index)) && !/[,;(-]\s*$/.test(s.slice(0, m.index))) continue;
        }
        const swap = monthFirst && g.sep === '/';
        if (g.sep === '.' && HOUR_LEAD.test(s.slice(Math.max(0, m.index - 12), m.index)) && !g.y) continue;
        if (g.sep !== '.' && ((swap && day <= 12) || (mon > 12 && day <= 12))) [day, mon] = [mon, day];
        // the weekday tells 3/11 from 11/3
        else if (wd !== null && wd >= 0 && g.y && day <= 12) {
          const y = Number(g.y.length === 2 ? `20${g.y}` : g.y);
          const a = iso(y, mon, day);
          const b = iso(y, day, mon);
          if (b && weekdayOf(b) === wd && (!a || weekdayOf(a) !== wd) && g.sep === '/') [day, mon] = [mon, day];
        }
        if (mon < 1 || mon > 12) continue;
      } else {
        day = Number(g.d);
        mon = Object.keys(g).filter((k) => /^m\d+$/.test(k) && g[k] !== undefined).map((k) => Number(k.slice(1)) + 1)[0];
      }
      const y = g.y ? Number(g.y.length === 2 ? `20${g.y}` : g.y) : 0;
      const date = y ? iso(y, mon, day) : yearOf(mon, day, wd, today);
      if (!date) continue;
      const lead = /^[ ,]*/.exec(m[0])[0].length;
      hits.push({ start: m.index + lead, end: m.index + m[0].length, date, endDate: date, more: [], wd, mon, year: Boolean(y), numeric: g.sep !== undefined });
    }
  }
  hits.sort((a, b) => a.start - b.start || b.end - a.end);
  const dates = [];
  for (const h of hits) if (!dates.length || h.start >= dates.at(-1).end) dates.push(h);
  // a day before it: "del 12 al 16 de octubre", "12, 19 y 26 de octubre"
  for (let i = 0; i < dates.length; i++) {
    const h = dates[i];
    const floor = i ? dates[i - 1].end : 0;
    const before = s.slice(Math.max(floor, h.start - 70), h.start);
    const own = (d, end = h.date) => {
      const x = iso(Number(end.slice(0, 4)), Number(end.slice(5, 7)), d);
      return x && x < end ? x : null;
    };
    const r = c.rangeStart.exec(before);
    const from = r && own(Number(r[1]));
    if (from) {
      h.date = from;
      h.start -= r[0].length;
      continue;
    }
    const l = c.listStart.exec(before);
    if (l) {
      const days = [...l[1].matchAll(/\d+/g)].map((x) => own(Number(x[0]))).filter(Boolean);
      if (days.length) {
        h.more = days;
        h.start -= l[1].length;
      }
    }
  }
  // "October 12-16", "12 to 16"
  for (const h of dates) {
    const m = /^ ?(?:-|to|through|until) ?(?:the )?([12]?\d|3[01])(?:st|nd|rd|th)?(?!\d|[:.]\d|\s?(?:am|pm|january|february|march|april|may|june|july|august|september|october|november|december)\b)(?:,? (20\d\d))?/.exec(s.slice(h.end));
    if (!m || c.w !== LANG_WORDS.en || h.numeric || h.date !== h.endDate) continue;
    const to = iso(m[2] ? Number(m[2]) : Number(h.date.slice(0, 4)), h.mon, Number(m[1]));
    if (m[2] && !h.year) h.date = `${m[2]}${h.date.slice(4)}`;
    if (to && to > h.date) {
      h.endDate = to;
      h.end += m[0].length;
    }
  }
  // two whole dates with "al", "bis", "-" between them
  const out = [];
  for (const h of dates) {
    const p = out.at(-1);
    if (p && p.date === p.endDate && !p.more.length && h.date === h.endDate && !h.more.length && c.rangeJoin.test(s.slice(p.end, h.start))) {
      let from = p.date;
      if (!p.year && h.year) from = `${h.date.slice(0, 4)}${p.date.slice(4)}`;
      if (from > h.date) from = p.year ? from : `${Number(h.date.slice(0, 4)) - 1}${p.date.slice(4)}`;
      let to = h.date;
      if (!h.year && p.year && to.slice(0, 4) !== p.date.slice(0, 4)) to = `${p.date.slice(0, 4)}${to.slice(4)}`;
      if (from <= to && daysBetween(from, to) <= 366) {
        p.date = from;
        p.endDate = to;
        p.end = h.end;
        p.year ||= h.year;
        continue;
      }
    }
    out.push(h);
  }
  return out;
}

// ---------------------------------------------------------------- hours

const isPm = (u) => /p\.? ?m/.test(u ?? '');
const isAm = (u) => /a\.? ?m/.test(u ?? '');
const toMin = (h, n) => h * 60 + n;
const hhmm = (min) => (min >= 24 * 60 ? '23:59' : `${pad(Math.floor(min / 60))}:${pad(min % 60)}`);

/** Every hour written in `s` (folded, its dates blanked): [{ start, end, from, to: '' | 'HH:MM' }]. */
function findTimes(s, c) {
  const hits = [];
  const strongLead = (p) => p !== undefined && new RegExp(`^(?:${c.w.at})\\s*$`).test(p.trim());
  for (const m of s.matchAll(c.timeRange)) {
    const g = m.groups;
    if (new RegExp(`^(?:${c.w.and})$`).test(g.j) && !g.between && !/^(?:entre|between)/.test(g.p ?? '')) continue;
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 24);
    const part = c.pm.exec(after) ?? c.am.exec(after);
    const strong = part || [g.s1, g.s2].some((x) => x && /[:hu]/.test(x)) || g.u1 || g.u2 || (g.n1 && g.n2) || (strongLead(g.p) && !/^(?:de|a|van|von|od|do|bis|tot|until|to|from)$/.test(g.p.trim()));
    if (!strong) continue;
    let a = toMin(Number(g.h1), Number(g.n1 ?? 0));
    let b = toMin(Number(g.h2), Number(g.n2 ?? 0));
    const late = isPm(g.u2) || c.pm.test(after);
    if (isPm(g.u2) && b < 720) b += 720;
    if (isAm(g.u2) && b >= 720) b -= 720;
    if (isPm(g.u1) && a < 720) a += 720;
    else if (!g.u1 && isPm(g.u2) && a < 720 && a + 720 < b) a += 720;
    if (!isPm(g.u2) && late && b < 720) { b += 720; if (a < 720 && a + 720 < b) a += 720; }
    if (a >= 1440 || b > 1440 || a === b) continue;
    // "9.30 - 1.00": the end is after noon
    if (b < a && b + 720 > a && b < 720 && !g.u2) b += 720;
    hits.push({ start: m.index, end: m.index + m[0].length + (part ? part[0].length : 0), from: hhmm(a), to: b > a ? hhmm(b) : '' });
  }
  for (const m of s.matchAll(c.timeOne)) {
    const g = m.groups;
    if (hits.some((h) => m.index < h.end && m.index + m[0].length > h.start)) continue;
    const led = strongLead(g.p);
    const h = Number(g.h1);
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 24);
    if (g.n1 === undefined && !g.u1 && !c.pm.test(after) && !c.am.test(after)) {
      if (!led) continue;
      const next = s.slice(m.index + m[0].length);
      // "at 5", "a las 5", "um 10": not "at 12 Main Street", "o 3 dniach"
      if (!/^(?:[ ]*$|[.,;)!?]|\s+(?:in|en|em|i|w|na|im|at|on|de la|da|del|for|-|and|y|e|og|und|with|con|com|sharp|en punto)(?![a-z]))/.test(next)) continue;
      if (/^(?:o|a|od|bis|tot|by|from|until|ved|ab)$/.test(g.p.trim()) && !/^(?:[ ]*$|[.,;)!?])/.test(next)) continue;
    }
    if (g.s1 && /^\s?\.\s?$/.test(g.s1) && !g.u1 && !led && (Number(g.n1) % 5 || g.s1.length > 1)) continue;
    if (h === 24 && Number(g.n1 ?? 0)) continue;
    let a = toMin(h, Number(g.n1 ?? 0));
    const pm = isPm(g.u1) ? null : c.pm.exec(after);
    const am = pm ? null : c.am.exec(after);
    if ((isPm(g.u1) || pm) && a < 720) a += 720;
    else if (isAm(g.u1) && a >= 720) a -= 720;
    // "a las 5" in a letter is the afternoon
    else if (!am && !isAm(g.u1) && g.n1 === undefined && led && h >= 1 && h <= 6) a += 720;
    if (a >= 1440) continue;
    hits.push({ start: m.index, end: m.index + m[0].length + (pm ?? am ?? [''])[0].length, from: hhmm(a), to: '' });
  }
  return hits.sort((a, b) => a.start - b.start);
}

// ---------------------------------------------------------------- titles and places

const letters = (s) => (s.match(/\p{L}/gu) ?? []).length;

/** What is left of `text` as a title: no opening words, no "will take place", no loose signs. '' when nothing is. */
function titleFrom(text, c) {
  let t = text.replace(/[\s\u0001]+/g, ' ').trim();
  let f = foldSame(t);
  const cut = (a, b) => { t = t.slice(a, b); f = f.slice(a, b); };
  const hi = c.greeting.exec(f);
  if (hi && hi[0].length < f.length) cut(hi[0].length, f.length);
  const told = c.tell.exec(f);
  if (told && told[0].length < f.length) cut(told[0].length, f.length);
  // "Recordatorio: cita con…" keeps what comes after; "Cita médica: pediatra" too
  const colon = f.lastIndexOf(': ');
  if (colon >= 0 && letters(t.slice(colon + 1)) >= 4) cut(colon + 2, f.length);
  for (let i = 0; i < 12; i++) {
    const m = c.leadStart.exec(f);
    if (m && m[0].length < f.length) { cut(m[0].length, f.length); continue; }
    const e = c.verbEnd.exec(f);
    if (e && e.index > 0) { cut(0, e.index); continue; }
    break;
  }
  if (c.labelOnly.test(f)) return '';
  if (t.endsWith(')') && !t.includes('(')) cut(0, t.length - 1);
  if (letters(t) < 3 || c.leadStart.exec(f)?.[0] === f || c.verbEnd.exec(f)?.[0] === f) return '';
  if (t.length > TITLE_CHARS) {
    const short = t.slice(0, TITLE_CHARS);
    t = `${short.slice(0, Math.max(40, short.lastIndexOf(' ')))}`.replace(/[\s,;:(-]+$/, '');
  }
  return t[0].toUpperCase() + t.slice(1);
}

/** The place at the start of what follows a date or an hour: { place, rest }. */
function placeFrom(text, c) {
  const f = foldSame(text);
  const m = c.where.exec(f);
  if (!m) return { place: '', rest: text };
  let body = /^[^.;,(\n:]{3,60}/.exec(text.slice(m[0].length))?.[0] ?? '';
  const verb = c.verbLast.exec(foldSame(body.trimEnd()));
  if (verb) body = body.slice(0, verb.index);
  const words = body.trim().split(/\s+/);
  if (letters(body) < 3 || words.length > 8) return { place: '', rest: text };
  return { place: body.trim(), rest: text.slice(m[0].length + body.length) };
}

// ---------------------------------------------------------------- the reader

const blank = (s, list) => {
  let out = s;
  for (const { start, end } of list) out = out.slice(0, start) + '\u0001'.repeat(end - start) + out.slice(end);
  return out;
};
const noRepeat = () => ({ freq: 'none', interval: 1, until: null, weekdays: [] });

/** The next `wd` after `from` (never `from` itself). */
const nextWeekday = (from, wd) => addDays(from, ((wd - weekdayOf(from) + 6) % 7) + 1);

/** The weekly rules and the days with no number of a unit, as date hits. */
function looseDays(s, c, dates, times, today) {
  const free = blank(s, dates);
  const out = [];
  for (const m of free.matchAll(c.every)) {
    const days = [...m.groups.list.matchAll(c.dayRe)].map((x) => c.dayIndex.findIndex((r) => r.test(x[0]))).filter((x) => x >= 0);
    if (!days.length) continue;
    // "los martes" is every week only with an hour; "todos los martes" always is
    if (/^(?:los|as|els|on|we?|les?|il?|la)$/.test(m[0].split(' ')[0]) && !times.length) continue;
    // "le mardi prochain" is one day
    if (new RegExp(`^ (?:${c.w.next})${E}`).test(free.slice(m.index + m[0].length))) continue;
    out.push({ start: m.index, end: m.index + m[0].length, weekly: [...new Set(days)].sort((a, b) => a - b) });
  }
  // "lunes y miércoles de 18:30 a 19:45"
  if (!out.length && !dates.length && times.length) {
    const m = c.pair.exec(free);
    if (m) out.push({ start: m.index, end: m.index + m[0].length, weekly: [...new Set([...m[0].matchAll(c.dayRe)].map((x) => c.dayIndex.findIndex((r) => r.test(x[0]))))].sort((a, b) => a - b) });
  }
  if (out.length || dates.length) return out;
  for (const m of free.matchAll(c.alone)) {
    if (!times.length && !m.groups.next && !m.groups.next2) continue;
    const wd = c.dayIndex.findIndex((r) => r.test(m.groups.wd));
    const date = nextWeekday(today, wd);
    out.push({ start: m.index, end: m.index + m[0].length, date, endDate: date, more: [], wd });
    return out;
  }
  if (times.length) {
    for (const [re, n] of c.near) {
      const m = re.exec(free);
      if (m) return [{ start: m.index, end: m.index + m[0].length, date: addDays(today, n), endDate: addDays(today, n), more: [], wd: null }];
    }
  }
  return out;
}

/**
 * The events of a text. `today`: the household's date; `lang`: its language (a hint, the text's own is worked out);
 * `monthFirst`: 10/12 is 12 October (the United States).
 */
export function readEvents(input, { today, lang: hint = 'en', monthFirst = false } = {}) {
  let text = tidy(input);
  let folded = foldSame(text);
  const lang = guessLang(folded, hint);
  const c = wordsOf(lang);
  text = joinLines(text, folded, c);
  folded = foldSame(text);
  const units = unitsOf(text, folded, c);
  const found = [];
  let cur = null; // the events of the last date, for the lines after it
  let docTitle = '';
  let docPlace = '';
  let heading = null; // the last short line with no date

  units.forEach((u, i) => {
    const raw = text.slice(u.start, u.end);
    const s = folded.slice(u.start, u.end);
    const label = c.label.exec(s);
    const kind = label ? Object.keys(label.groups).find((k) => label.groups[k] !== undefined) : '';
    let dates = findDates(s, c, { today, monthFirst });
    const wrong = c.not.exec(s);
    if (wrong) dates = dates.filter((d) => d.start < wrong.index || d.start - wrong.index > 45);
    const times = findTimes(blank(s, dates), c);
    // an hour range the dates already took ("10-12") never overlaps: dates were blanked first
    const loose = looseDays(s, c, dates, times, today);
    const weekly = loose.filter((x) => x.weekly);
    const all = [...dates, ...loose.filter((x) => !x.weekly)].sort((a, b) => a.start - b.start);
    const quote = raw.trim().replace(/\s+/g, ' ').slice(0, QUOTE_CHARS);
    const value = label ? raw.slice(label[0].length).trim() : raw.trim();

    if (!all.length && !weekly.length) {
      if (kind === 'place' && value && !times.length) {
        const place = value.replace(/[.;,\s]+$/, '').slice(0, 120);
        if (cur && u.para - cur.para <= 1) cur.list.forEach((e) => { e.location ||= place; });
        else docPlace = place;
        return;
      }
      if (kind === 'what' && value && !times.length) {
        const title = titleFrom(value, c);
        if (cur && cur.bare && cur.para === u.para && title) { cur.list.forEach((e) => { e.title = title; }); cur.bare = false; } else docTitle ||= title;
        return;
      }
      if (times.length && cur && u.para - cur.para <= 1 && u.line - cur.line <= 12) {
        const t = times[0];
        const rest = `${raw.slice(kind === 'time' ? label[0].length : 0, t.start)} ${times.length > 1 && kind !== 'time' ? raw.slice(t.end, times[1].start) : raw.slice(t.end)}`;
        const { place, rest: words } = placeFrom(rest.trimStart(), c);
        const title = kind === 'time' ? '' : titleFrom(words, c);
        const row = /^[\s•·*>-]*$/.test(s.slice(0, t.start)) || (s.slice(t.end).trim() === '' && !/[.!?]\s*$/.test(raw));
        if (title && row && kind !== 'time' && (!cur.timed || cur.rows)) {
          // a line of a programme: "10:00 Festival infantil" under its date
          for (const e of cur.list.slice(0, cur.days)) cur.add.push({ ...e, title, allDay: false, startTime: t.from, endTime: t.to, location: place || e.location, quote });
          cur.rows = true;
        } else if (!cur.timed && !cur.rows) {
          cur.timed = true;
          cur.list.forEach((e) => { e.allDay = false; e.startTime = t.from; e.endTime = t.to; if (place) e.location ||= place; });
        }
        return;
      }
      if (!kind && !c.hello.test(s) && raw.trim().length <= 90 && letters(raw) >= 4 && !wrong && !/https?:|www\.|@/.test(raw) && !times.length) heading = { text: raw.trim(), para: u.para, line: u.line };
      return;
    }

    // ---- a unit with dates
    const groups = all.length ? all : [{ ...weekly[0], date: '', endDate: '', more: [] }];
    const rule = weekly[0] ?? null;
    if (rule && all.length) {
      // "every Monday until 14 December", "starts on 2 November and runs every Monday until…"
      const last = all.at(-1);
      if (last.date === last.endDate && c.until.test(s.slice(0, last.start)) && last.start > rule.start) {
        if (all.length > 1) {
          all[0].endDate = last.date;
          all.length = 1;
        } else Object.assign(last, { date: addDays(today, 1), endDate: last.date });
      }
    }
    const lead = kind ? '' : raw.slice(0, groups[0].start);
    // "Madrid, 2 de octubre de 2026" at the head or the foot of a letter is the day it was written
    if (dates.length === 1 && !times.length && !kind && !rule && /^[^\d:]{2,30},?\s*(?:(?:a|den|dnia|em|el) )?$/.test(lead) && lead.trim().split(/\s+/).length <= 3 && /,\s*(?:(?:a|den|dnia|em|el) )?$/i.test(lead) && raw.slice(groups[0].end).trim().replace(/[.]/g, '') === '') return;
    const beforeTitle = kind ? '' : titleFrom(blankText(lead, times, 0), c);
    cur = null;
    groups.forEach((d, n) => {
      const end = groups[n + 1]?.start ?? raw.length;
      const mine = times.filter((t) => (n === 0 ? t.start < end : t.start >= d.start && t.start < end));
      const t = mine[0];
      const others = [...weekly];
      // words after this date (or its hour), and before the next one
      const tail = blankText(raw.slice(d.end, end), [...times, ...others].map((x) => ({ start: x.start - d.end, end: x.end - d.end })), 0);
      const pieces = tail.split('\u0001').map((x) => x.trim()).filter((x) => letters(x) > 0);
      let place = '';
      let rest = '';
      for (const p of pieces) {
        const x = place ? { place: '', rest: p } : placeFrom(p, c);
        place ||= x.place;
        rest = `${rest} ${x.rest}`.trim();
      }
      let title = '';
      let bare = false;
      if (n === 0 || beforeTitle) {
        title = n === 0 ? beforeTitle : titleFrom(text.slice(u.start + groups[n - 1].end, u.start + d.start).replace(/^[\s,;.]+/, ''), c) || beforeTitle;
      }
      if (!title && place && !rest && kind === '' && !lead.trim()) { rest = raw.slice(d.end, end); place = ''; }
      if (!title) title = titleFrom(rest.split(/(?<!(?:^|\s)\p{Lu}\p{Ll}{0,3})[.;](?:\s|$)/u)[0] ?? '', c);
      if (!title) {
        bare = true;
        const near = heading && (heading.para === u.para || u.para - heading.para === 1) && u.line - heading.line <= 6 ? titleFrom(heading.text, c) : '';
        title = (kind && docTitle) || near || docTitle;
      }
      const days = [...d.more, d.date].filter(Boolean);
      const list = [];
      const base = {
        title, allDay: !t, date: '', endDate: '', startTime: t?.from ?? '', endTime: t?.to ?? '', location: place.replace(/[\s,]+$/, ''), notes: '', repeat: noRepeat(), quote,
      };
      if (rule && n === 0) {
        // every Tuesday, from a start or inside a range of dates
        const start = d.date && d.date > today ? d.date : today;
        const first = [0, 1, 2, 3, 4, 5, 6].map((k) => addDays(start, d.date ? k : k + 1)).find((x) => rule.weekly.includes(weekdayOf(x)));
        list.push({ ...base, date: first, endDate: first, repeat: { freq: 'weekly', interval: 1, until: d.date && d.endDate > d.date ? d.endDate : null, weekdays: rule.weekly.length > 1 ? rule.weekly : [] } });
      } else {
        for (const day of days) list.push({ ...base, date: day, endDate: d.more.length || t ? day : d.endDate });
        // hours on several days ("del 12 al 16, de 9 a 13 h") are the same hours each day
        if (t && d.endDate > d.date && !d.more.length) list[0].repeat = { freq: 'weekly', interval: 1, until: d.endDate, weekdays: spanDays(d.date, d.endDate) };
      }
      const g = { list, add: [], days: list.length, para: u.para, line: u.line, timed: Boolean(t), bare, rows: false, i };
      found.push(g);
      if (n === groups.length - 1) cur = g;
    });
    heading = null;
  });

  const events = [];
  for (const g of found) events.push(...(g.rows ? g.add : g.list));
  const named = events.filter((e) => e.title);
  const fallback = docTitle || named[0]?.title || firstLine(text, c);
  if (docPlace && events.length === 1) events[0].location ||= docPlace;
  return { lang, events: tidyEvents(events.map((e) => ({ ...e, title: e.title || fallback })), today) };
}

/** The weekdays of a range of days, [] when it is a week or longer (every day of it). */
function spanDays(from, to) {
  const n = Math.min(6, daysBetween(from, to));
  return [...new Set(Array.from({ length: n + 1 }, (_, k) => weekdayOf(addDays(from, k))))].sort((a, b) => a - b);
}

const blankText = (s, list, shift) => blank(s, list.filter((x) => x.start < s.length && x.end > 0).map((x) => ({ start: Math.max(0, x.start - shift), end: Math.min(s.length, x.end - shift) })));

/** The first line that says something, for a document whose date has no words near it. */
function firstLine(text, c) {
  for (const l of text.split('\n').slice(0, 12)) {
    const f = foldSame(l);
    if (letters(l) < 4 || c.hello.test(f) || c.label.test(f) || /https?:|www\.|@/.test(l)) continue;
    const t = titleFrom(l, c);
    if (t) return t;
  }
  return '';
}

/** Past ones out, the same event said twice once, in order, at most MAX_EVENTS. */
function tidyEvents(list, today) {
  const out = [];
  const words = (s) => new Set(foldSame(s).match(/[a-z0-9]{4,}/g) ?? []);
  for (const e of list) {
    if (e.endDate < today && e.repeat.freq === 'none') continue;
    if (e.repeat.until && e.repeat.until < today) continue;
    if (daysBetween(today, e.date) > 731) continue;
    const mine = words(e.title);
    const same = out.find((x) => {
      if (x.date !== e.date || x.endDate !== e.endDate) return false;
      if (x.startTime && e.startTime && x.startTime !== e.startTime) return false;
      if (x.title === e.title) return true;
      const theirs = words(x.title);
      return [...mine].some((w) => theirs.has(w));
    });
    if (same) {
      if (!same.startTime && e.startTime) Object.assign(same, { allDay: false, startTime: e.startTime, endTime: e.endTime });
      if (!same.endTime && e.endTime && same.startTime === e.startTime) same.endTime = e.endTime;
      same.location ||= e.location;
      continue;
    }
    out.push(e);
  }
  return out.sort((a, b) => (a.date === b.date ? (a.startTime < b.startTime ? -1 : 1) : a.date < b.date ? -1 : 1)).slice(0, MAX_EVENTS);
}
