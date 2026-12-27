// School timetable (Horario del cole, in Familia): a week of lessons and activities per child, what each needs brought,
// and the holidays (date ranges, or the days a calendar names). config.family.timetable, stored only when there is
// something in it. Pure: the events come from the caller.
import { fold, randomId } from './lib/text.js';
import { addDays, daysBetween, isDateStr } from './lib/tz.js';

export const MAX_SUBJECTS = 40;
export const MAX_LESSONS = 14;
export const MAX_HOLIDAYS = 40;
export const BRING_AT = '17:00';
export const SUBJECT_COLORS = ['#3b82f6', '#e5484d', '#30a46c', '#f5a524', '#a855f7', '#0ea5b7', '#ec4899', '#8d6e63', '#64748b', '#84a017'];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const clean = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim() : ''); // eslint-disable-line no-control-regex
const HHMM = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
/** 0 = Sunday. */
export const weekdayOf = (d) => new Date(`${d}T00:00:00Z`).getUTCDay();

/** config.family.timetable checked, or null when it is empty. `memberIds`, `sourceIds`: Sets. */
export function sanitizeTimetable(raw, err = () => {}, memberIds = null, sourceIds = null) {
  if (raw === undefined || raw === null) return null;
  const P = 'family.timetable';
  if (!isObj(raw)) {
    err(P, 'expected object');
    return null;
  }
  const seen = new Set();
  const list = Array.isArray(raw.subjects) ? raw.subjects : [];
  if (list.length > MAX_SUBJECTS) err(`${P}.subjects`, `too many subjects (max ${MAX_SUBJECTS})`);
  const subjects = [];
  list.slice(0, MAX_SUBJECTS).forEach((x, i) => {
    const p = `${P}.subjects[${i}]`;
    if (!isObj(x)) return err(p, 'expected object');
    let id = typeof x.id === 'string' && /^sj_[A-Za-z0-9_-]{1,40}$/.test(x.id) && !seen.has(x.id) ? x.id : randomId('sj_', 5);
    while (seen.has(id)) id = randomId('sj_', 5);
    seen.add(id);
    const name = clean(x.name);
    if (!name) err(`${p}.name`, 'required');
    if (name.length > 40) err(`${p}.name`, 'too long (max 40)');
    const okColor = typeof x.color === 'string' && /^#[0-9a-f]{6}$/i.test(x.color.trim());
    if (x.color && !okColor) err(`${p}.color`, 'invalid color (#rrggbb)');
    subjects.push({ id, name: name.slice(0, 40), emoji: clean(x.emoji).slice(0, 16), color: okColor ? x.color.trim().toLowerCase() : SUBJECT_COLORS[i % SUBJECT_COLORS.length], bring: clean(x.bring).slice(0, 60) });
  });
  const kids = [];
  (Array.isArray(raw.kids) ? raw.kids : []).slice(0, 20).forEach((x, i) => {
    if (!isObj(x) || typeof x.memberId !== 'string' || (memberIds && !memberIds.has(x.memberId)) || kids.some((k) => k.memberId === x.memberId)) return;
    const days = {};
    for (const [d, lessons] of Object.entries(isObj(x.days) ? x.days : {})) {
      const p = `${P}.kids[${i}].days.${d}`;
      if (!/^[0-6]$/.test(d) || !Array.isArray(lessons)) {
        err(p, 'day must be 0..6 (0 = Sunday)');
        continue;
      }
      if (lessons.length > MAX_LESSONS) err(p, `too many lessons in a day (max ${MAX_LESSONS})`);
      const out = [];
      lessons.slice(0, MAX_LESSONS).forEach((l, j) => {
        // (a lesson of a subject that was deleted goes with it)
        if (!isObj(l) || !seen.has(l.s)) return;
        const from = HHMM.test(l.from ?? '') ? l.from : '';
        const to = HHMM.test(l.to ?? '') ? l.to : '';
        if (!from || !to) return err(`${p}[${j}].from`, 'expected HH:MM');
        if (to <= from) return err(`${p}[${j}].to`, 'must be after the start');
        const bring = clean(l.bring).slice(0, 60);
        out.push({ s: l.s, from, to, ...(bring ? { bring } : {}) });
      });
      if (out.length) days[d] = out.sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.to < b.to ? -1 : 1));
    }
    kids.push({ memberId: x.memberId, days });
  });
  const h = isObj(raw.holidays) ? raw.holidays : {};
  const ranges = [];
  (Array.isArray(h.ranges) ? h.ranges : []).slice(0, MAX_HOLIDAYS).forEach((r, i) => {
    const p = `${P}.holidays.ranges[${i}]`;
    if (!isObj(r) || !isDateStr(r.from)) return err(`${p}.from`, 'pick a day');
    const to = isDateStr(r.to) ? r.to : r.from;
    if (to < r.from) return err(`${p}.to`, 'must not be before the start');
    ranges.push({ from: r.from, to, name: clean(r.name).slice(0, 40) });
  });
  const ids = [...new Set((Array.isArray(h.sourceIds) ? h.sourceIds : []).filter((s) => typeof s === 'string' && (!sourceIds || sourceIds.has(s))))].slice(0, 20);
  const words = [...new Set((Array.isArray(h.words) ? h.words : []).map(clean).filter(Boolean).map((w) => w.slice(0, 40)))].slice(0, 12);
  const bringAt = HHMM.test(raw.bringAt ?? '') ? raw.bringAt : BRING_AT;
  if (raw.bringAt !== undefined && raw.bringAt !== bringAt) err(`${P}.bringAt`, 'expected HH:MM');
  if (!subjects.length && !kids.length && !ranges.length && !ids.length) return null;
  return {
    subjects, kids,
    ...(ranges.length || ids.length ? { holidays: { ranges: ranges.sort((a, b) => (a.from < b.from ? -1 : 1)), sourceIds: ids, words } } : {}),
    ...(bringAt !== BRING_AT ? { bringAt } : {}),
  };
}

/** The calendars the holidays read, or null when none. */
export const holidaySources = (tt) => (tt?.holidays?.sourceIds?.length ? tt.holidays.sourceIds : null);

/**
 * The holidays of `days` days from `from`: { 'YYYY-MM-DD': name }. `events`: wire events of holidaySources(); with
 * words, only the ones whose title has one.
 */
export function holidaysOf(tt, from, days, events = []) {
  const out = {};
  const h = tt?.holidays;
  if (!h) return out;
  const to = addDays(from, days - 1);
  const put = (a, b, name) => {
    for (let d = a < from ? from : a; d <= b && d <= to; d = addDays(d, 1)) out[d] ??= name;
  };
  for (const r of h.ranges) put(r.from, r.to, r.name);
  for (const e of events) {
    if (!h.sourceIds.includes(e.sourceId)) continue;
    const title = fold(e.match ?? e.title);
    if (h.words.length && !h.words.some((w) => title.includes(fold(w)))) continue;
    const a = String(e.start ?? '').slice(0, 10);
    if (!isDateStr(a)) continue;
    // an all-day event ends the day before its end
    const end = String(e.end ?? '').slice(0, 10);
    const last = e.allDay && isDateStr(end) && daysBetween(a, end) > 1 ? addDays(end, -1) : a;
    put(a, last, String(e.title ?? '').slice(0, 60));
  }
  return out;
}

/** What the Horario card gets: the subjects, each child's week (the ones the screen shows) and the days without school. */
export function timetableAnswer(cfg, screen, from, days, events = []) {
  const tt = cfg?.family?.timetable;
  if (!tt) return { subjects: [], kids: [], off: {}, bringAt: BRING_AT };
  const only = screen?.family?.memberIds ?? null;
  const order = (cfg.family.members ?? []).map((m) => m.id).filter((id) => !only || only.includes(id));
  return {
    subjects: tt.subjects,
    kids: order.map((id) => tt.kids.find((k) => k.memberId === id)).filter((k) => k && Object.keys(k.days).length).map((k) => ({ id: k.memberId, days: k.days })),
    off: holidaysOf(tt, from, days, events),
    bringAt: tt.bringAt ?? BRING_AT,
  };
}

/** The lessons of a child on a day (none on a holiday), in order. */
export const lessonsOn = (kid, date, off = {}) => (date in off ? [] : kid?.days?.[weekdayOf(date)] ?? []);

/** What to bring on a day: [{ text, emoji }], each once (a lesson's own words, else its subject's). */
export function bringOn(kid, date, subjects, off = {}) {
  const out = [];
  for (const l of lessonsOn(kid, date, off)) {
    const s = subjects.find((x) => x.id === l.s);
    const text = l.bring || s?.bring || '';
    if (text && !out.some((x) => fold(x.text) === fold(text))) out.push({ text, emoji: s?.emoji || '' });
  }
  return out;
}
