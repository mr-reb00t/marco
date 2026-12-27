// Adding, changing and deleting events on a touch screen (B1, screen.touchEdit). A day's sheet offers "Add event", an
// event Marco may change Edit and Delete (calTouch.ts); this module draws what comes next inside the same sheet: the
// question "only this day or all" for one that repeats, and the form: a title typed on the on-screen keyboard, and the
// day, the times, the repeat, whose it is and the calendar picked with a finger. The form closes by itself like every
// sheet ("Back by itself after"); what was typed is kept for a minute, with a button to go on. The change shows on the
// screens before the calendar has confirmed it; when the calendar says no, a sheet says why. The pure part is
// eventEditCore.ts; the server is server/routes/calendars.js.
import type { DisplayCalendarEdit, DisplayEventDetail, EventDraft } from '../shared/types';
import { diffDays, formatDateLine, formatHM, monthName, pad2, weekdayName, weekdayNames } from '../shared/i18n';
import { chipColors } from './color';
import { changed, closeSheet, panelShown, setSheetActions, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import type { NEvent } from './eventModel';
import {
  canRetry, daysOfWeek, draftOf, type EditForm, firstHour, KEEP_MS, lengthOf, monthDays, newForm, reasonKey, repeatChoice, type RepeatChoice, sameForm, shiftMonth, TITLE_MAX,
  toggleWeekday, weekdaysText, withAllDay, withDay, withRepeat, withTime,
} from './eventEditCore';
import { moveDraft } from './calDragCore';
import { Keyboard } from './keyboard';
import { ensurePin, withPin } from './pinPad';
import { offerUndo, undoSettled } from './undo';

export type EventChange =
  | { action: 'create'; calendar: string; draft: EventDraft }
  /** `hold`: it shows now and is made a few seconds later, so it can be undone (the answer has `undo`) */
  | { action: 'update'; id: string; start: string; scope: 'one' | 'all'; v: string; draft: EventDraft; hold?: boolean }
  | { action: 'delete'; id: string; start: string; scope: 'one' | 'all'; v?: string; hold?: boolean };

export interface EventEditHost {
  /** where events may go and whose they may be; null: this screen may not change events now */
  edit(): DisplayCalendarEdit | null;
  /** today (YYYY-MM-DD) and the hour, in the household's zone */
  now(): { today: string; hour: number };
  detail(id: string, start: string): Promise<DisplayEventDetail>;
  /** `code`: why it was not saved, or null */
  send(c: EventChange): Promise<{ code: string | null; undo?: string }>;
  /** a change that is held: taken back, or final now */
  undo(id: string): Promise<{ code: string | null }>;
  commit(id: string): Promise<{ code: string | null }>;
  /** the screen reads its events again */
  refresh(): void;
}

let host: EventEditHost | null = null;
export function setEventEditHost(h: EventEditHost): void {
  host = h;
  setSheetActions({ on: () => !!h.edit(), add, edit: (e) => ask(e, 'edit'), remove: (e) => ask(e, 'delete') });
}

const t = (k: string, v?: Record<string, string | number>) => ctx.t(k, v);
const btn = (id: string, text: string, cls = '') => `<button type="button" class="cs-act${cls}" data-ee="${id}">${esc(text)}</button>`;

// ---------------------------------------------------------------- what was typed, kept for a minute

let kept: { form: EditForm; start: EditForm; timer: ReturnType<typeof setTimeout> } | null = null;
let pill: HTMLButtonElement | null = null;

function forget(): void {
  if (kept) clearTimeout(kept.timer);
  kept = null;
  pill?.classList.remove('show');
}

function keep(form: EditForm, start: EditForm): void {
  forget();
  kept = { form, start, timer: setTimeout(forget, KEEP_MS) };
  if (!pill) {
    pill = document.createElement('button');
    pill.id = 'ee-resume';
    pill.type = 'button';
    pill.addEventListener('click', () => resume());
    document.body.appendChild(pill);
  }
  const title = form.title.trim();
  pill.innerHTML = `<span aria-hidden="true">✏️</span><span>${esc(title ? t('eeResume', { title }) : t('eeResumeNew'))}</span>`;
  pill.classList.add('show');
}

function resume(): boolean {
  const k = kept;
  forget();
  if (!k || !host?.edit()) return false;
  openForm(k.form, k.start);
  return true;
}

/** A new config: the ink on the accent colour; a screen that may not change events any more keeps nothing typed on it. */
export function eventEditSync(): void {
  if (host?.edit()) document.documentElement.style.setProperty('--accent-ink', chipColors(ctx.cfg.screen.accent).onSolid);
  if (kept && !host?.edit()) forget();
}

// ---------------------------------------------------------------- one day or all, delete

/** `times`: the hours the finger picked (calDrag.ts); without them the next whole hour. */
export function add(day: string, times?: [string, string]): void {
  // back within the minute: go on with what was typed
  if (!times && kept && !kept.form.of && resume()) return;
  const { today, hour } = host!.now();
  const f = newForm(day, host!.edit()?.calendars[0]?.id ?? 'local', times ?? firstHour(day, today, hour));
  openForm(f, f);
}

async function ask(e: NEvent, what: 'edit' | 'delete'): Promise<void> {
  if (!(await ensurePin('events'))) return;
  if (what === 'edit' && kept?.form.of?.id === e.ev.id && resume()) return;
  const series = e.ev.edit === 'series';
  if (what === 'edit' && !series) return void load(e, 'one', false);
  const title = `<h2 class="cs-title">${esc(e.title)}</h2>`;
  const panel: SheetPanel = {
    cls: 'ee-ask',
    html: () => `<div class="ee-q">${title}<p>${esc(t(what === 'delete' ? (series ? 'eeWhichDelete' : 'eeSureDelete') : 'eeWhichEdit'))}</p><div class="cs-acts">${series
      ? `${btn('one', t('eeOnlyThis'), what === 'delete' ? ' is-del' : '')}${btn('all', t('eeAllOfThem'), what === 'delete' ? ' is-del' : '')}`
      : btn('one', t('eeDelete'), ' is-del')}${btn('no', t('eeCancel'))}</div></div>`,
    tap: (el) => {
      const id = el.closest<HTMLElement>('[data-ee]')?.dataset.ee;
      if (id === 'no') closeSheet();
      else if (id === 'one' || id === 'all') {
        if (what === 'edit') load(e, id, true);
        else {
          closeSheet();
          void send({ action: 'delete', id: e.ev.id, start: e.ev.start, scope: id, hold: true }, e.title, null);
        }
      }
      return true;
    },
  };
  showPanel(panel);
}

/** Reads the event as its calendar has it now, then opens the form with it. */
function load(e: NEvent, scope: 'one' | 'all', series: boolean): void {
  const wait: SheetPanel = { cls: 'ee-ask', html: () => `<div class="ee-q"><h2 class="cs-title">${esc(e.title)}</h2><p>${esc(t('eeLoading'))}</p></div>` };
  showPanel(wait);
  undoSettled().then(() => host!.detail(e.ev.id, e.ev.start)).then(
    (d) => {
      if (!panelShown(wait)) return;
      const f: EditForm = { ...(scope === 'all' && d.all ? d.all : d.one), calendar: d.sourceId, of: { id: e.ev.id, start: e.ev.start, v: d.v, scope, series } };
      openForm(f, f);
    },
    (err: { code?: string }) => { if (panelShown(wait)) failed(err?.code || 'network', 'open', e.title, null); },
  );
}

// ---------------------------------------------------------------- sending

/** Sends a change; the sheet is closed already and the screen shows it at once. `form`: to open again when it fails. */
async function send(c: EventChange, title: string, form: EditForm | null): Promise<void> {
  // the server tells the screens too; this one asks by itself in case it only polls
  setTimeout(() => host!.refresh(), 250);
  const what = c.action === 'delete' ? 'delete' : 'save';
  const call = async () => {
    // one held change at a time: the last one is final before this one goes
    await undoSettled();
    return host!.send(c);
  };
  const r = c.action === 'create' ? await call() : await withPin('events', call);
  host!.refresh();
  if (!r) return;
  if (r.code) return failed(r.code, what, title, form);
  const id = r.undo;
  if (!id) return;
  offerUndo({
    text: t(what === 'delete' ? 'undoDeleted' : 'undoMoved', { title }),
    undo: async () => {
      const { code } = await host!.undo(id);
      host!.refresh();
      return code ? t(code === 'too_late' || code === 'not_found' ? 'undoLate' : 'undoFailed') : null;
    },
    keep: async () => {
      const { code } = await host!.commit(id);
      // (gone from the server's memory: it was made when its time was up)
      if (!code || code === 'not_found') return;
      host!.refresh();
      failed(code, what, title, null);
    },
  });
}

/**
 * An event moved with a finger (calDrag.ts) by `days` and `min` minutes. One that repeats: only this day, or all of
 * them. `done` when what shows on the screen is right again (saved, given up or refused).
 */
export async function moveEvent(e: NEvent, days: number, min: number, detail: Promise<DisplayEventDetail>, done: () => void): Promise<void> {
  let d: DisplayEventDetail;
  try {
    d = await detail;
  } catch (err) {
    done();
    return failed((err as { code?: string })?.code || 'network', 'open', e.title, null);
  }
  const go = async (scope: 'one' | 'all') => {
    const draft = moveDraft(scope === 'all' && d.all ? d.all : d.one, days, min);
    await send({ action: 'update', id: e.ev.id, start: e.ev.start, scope, v: d.v, draft, hold: true }, e.title, null);
    done();
  };
  if (!d.all) return go('one');
  // a rule Marco cannot write out: another day would need a new rule
  const all = d.all.repeat.freq !== 'custom' || !days;
  let picked = false;
  showPanel({
    cls: 'ee-ask',
    html: () => `<div class="ee-q"><h2 class="cs-title">${esc(e.title)}</h2><p>${esc(t('eeWhichMove'))}</p><div class="cs-acts">${btn('one', t('eeOnlyThis'))}${all ? btn('all', t('eeAllOfThem')) : ''}${btn('no', t('eeCancel'))}</div></div>`,
    tap: (el) => {
      const id = el.closest<HTMLElement>('[data-ee]')?.dataset.ee;
      if (id === 'one' || id === 'all') {
        picked = true;
        closeSheet();
        void go(id);
      } else if (id === 'no') closeSheet();
      return true;
    },
    closed: () => { if (!picked) done(); },
  });
}
/** Reads an event before it is moved: once the last held change is final. */
export const eventDetail = (e: NEvent): Promise<DisplayEventDetail> => undoSettled().then(() => host!.detail(e.ev.id, e.ev.start));
export const mayEditEvents = (): boolean => !!host?.edit();

function failed(code: string, what: 'save' | 'delete' | 'open', title: string, form: EditForm | null): void {
  if (!host?.edit()) return;
  const again = !!form && canRetry(code);
  showPanel({
    cls: 'ee-ask is-bad',
    html: () => `<div class="ee-q"><h2 class="cs-title">${esc(what === 'open' ? title : t(what === 'save' ? 'eeNotSaved' : 'eeNotDeleted', { title }))}</h2><p>${esc(t(reasonKey(code)))}</p>`
      + `<div class="cs-acts">${again ? btn('again', t('eeAgain'), ' is-yes') : ''}${btn('close', t('touchClose'))}</div></div>`,
    tap: (el) => {
      const id = el.closest<HTMLElement>('[data-ee]')?.dataset.ee;
      if (id === 'again') openForm(form!, { ...form!, title: '' });
      else if (id === 'close') closeSheet();
      return true;
    },
  });
}

// ---------------------------------------------------------------- the form

type Pad = 'keys' | 'day' | 'start' | 'end' | 'repeat' | 'until' | 'who' | 'cal';
const REPEATS: [RepeatChoice, string][] = [
  ['none', 'eeNever'], ['daily', 'eeDaily'], ['weekly', 'eeWeekly'], ['fortnight', 'eeFortnight'], ['monthly', 'eeMonthly'], ['yearly', 'eeYearly'],
];

function openForm(form: EditForm, start: EditForm): void {
  forget();
  const edit = host!.edit();
  if (!edit) return;
  const { calendars, members } = edit;
  const { lang } = ctx;
  const { format24, showAmPm } = ctx.cfg.datetime;
  const weekStart = ctx.cfg.calendar.weekStart ?? 1;
  let f = form;
  let pad: Pad = 'keys';
  let month = f.date;
  /** saved or given up on purpose: nothing to keep */
  let over = false;
  /** the calendar was picked by hand: it no longer follows the person */
  let calPicked = !!f.of;
  let body: HTMLElement;
  let input: HTMLInputElement;

  const time = (v: string) => formatHM(+v.slice(0, 2), +v.slice(3), format24, showAmPm);
  const dayText = (key: string) => {
    const rel = diffDays(host!.now().today, key);
    const near = rel === 0 ? t('today') : rel === 1 ? t('tomorrow') : '';
    const full = formatDateLine(lang, key, 'weekday_d_month');
    return near ? `${near}, ${full.charAt(0).toLowerCase()}${full.slice(1)}` : full;
  };
  const shortDay = (key: string) => `${weekdayName(lang, key, 'short')} ${+key.slice(8)} ${monthName(lang, +key.slice(5, 7), 'short')}`;
  const calOf = (id: string) => calendars.find((c) => c.id === id) ?? ctx.cfg.calendar.sources?.find((c) => c.id === id);
  const repeatText = () => {
    const c = repeatChoice(f.repeat);
    if (c === 'custom') return t('eeAsItIs');
    const name = t(REPEATS.find(([k]) => k === c)![1]);
    const days = c === 'weekly' || c === 'fortnight' ? `: ${weekdaysText(lang, f, weekStart)}` : '';
    const until = f.repeat.freq !== 'custom' && f.repeat.until ? ` · ${t('eeUntil').toLowerCase()} ${shortDay(f.repeat.until)}` : '';
    return `${name}${days}${until}`;
  };

  const row = (id: Pad, label: string, value: string, off = false) => `<button type="button" class="ee-row${pad === id || (id === 'repeat' && pad === 'until') ? ' is-on' : ''}" data-ee="pad:${id}"${off ? ' disabled' : ''}><span class="ee-k">${esc(label)}</span><span class="ee-v">${value}</span></button>`;
  const rows = () => {
    const who = members.find((m) => m.id === f.memberId);
    const cal = calOf(f.calendar);
    const nextDay = !f.allDay && diffDays(f.date, f.endDate) > 0 ? ` <small>+${diffDays(f.date, f.endDate)}</small>` : '';
    const whole = f.of?.scope === 'all' && f.of.series;
    return row('day', t(whole ? 'eeFirstDay' : 'eeDay'), esc(f.allDay && f.endDate !== f.date ? `${shortDay(f.date)} – ${shortDay(f.endDate)}` : dayText(f.date)))
      + `<button type="button" class="ee-row ee-sw" role="switch" aria-checked="${f.allDay}" data-ee="allday"><span class="ee-k">${esc(t('allDay'))}</span><i></i></button>`
      + (f.allDay ? '' : `<div class="ee-two">${row('start', t('eeStart'), esc(time(f.startTime)))}${row('end', t('eeEnd'), `${esc(time(f.endTime))}${nextDay}`)}</div>`)
      // one day of a series does not repeat by itself
      + (f.of?.series && f.of.scope === 'one' ? '' : row('repeat', t('eeRepeat'), esc(repeatText())))
      + (members.length ? row('who', t('eeWho'), who ? `<span class="em">${esc(who.avatar || '👤')}</span> ${esc(who.name)}` : esc(t('eeEverybody'))) : '')
      + (calendars.length > 1 || f.of ? row('cal', t('eeCalendar'), `<i class="ee-dot" style="background:${esc(cal?.color ?? '#888')}"></i>${esc(cal?.name ?? '')}`, !!f.of) : '');
  };

  const opt = (id: string, html: string, on: boolean, cls = '') => `<button type="button" class="ee-opt${cls}" data-ee="${esc(id)}" aria-pressed="${on}">${html}</button>`;
  const calendarPad = (picked: string | null, min: string, chips: string) => {
    const { today } = host!.now();
    return `<div class="ee-month"><button type="button" class="ee-nav" data-ee="month:-1" aria-label="${esc(t('touchPrev'))}">‹</button><b>${esc(monthName(lang, +month.slice(5, 7)))} ${month.slice(0, 4)}</b><button type="button" class="ee-nav" data-ee="month:1" aria-label="${esc(t('touchNext'))}">›</button></div>`
      + `<div class="ee-days">${weekdayNames(lang, weekStart, 'narrow').map((d) => `<span>${esc(d)}</span>`).join('')}${monthDays(month, weekStart).map(({ key, out }) =>
        `<button type="button" class="${out ? 'out' : ''}${key === today ? ' is-today' : ''}" data-ee="date:${key}" aria-pressed="${key === picked}"${key < min ? ' disabled' : ''}>${+key.slice(8)}</button>`).join('')}</div>${chips}`;
  };
  const pads: Record<Exclude<Pad, 'keys'>, () => string> = {
    day: () => calendarPad(f.date, '', ''),
    until: () => calendarPad(f.repeat.freq === 'custom' ? null : f.repeat.until, f.date, `<div class="ee-opts">${opt('forever', esc(t('eeForever')), f.repeat.freq !== 'custom' && !f.repeat.until)}</div>`),
    start: () => clock(f.startTime),
    end: () => clock(f.endTime),
    repeat: () => {
      const c = repeatChoice(f.repeat);
      const weekly = c === 'weekly' || c === 'fortnight';
      const days = daysOfWeek(f);
      return `<div class="ee-opts is-two">${c === 'custom' ? opt('rep:custom', esc(t('eeAsItIs')), true) : ''}${REPEATS.map(([k, label]) => opt(`rep:${k}`, esc(t(label)), k === c)).join('')}</div>`
        + (weekly ? `<div class="ee-week">${Array.from({ length: 7 }, (_, i) => (weekStart + i) % 7).map((d) => opt(`wd:${d}`, esc(weekdayName(lang, `2023-01-0${d + 1}`, 'short')), days.includes(d))).join('')}</div>` : '')
        + (c === 'none' || c === 'custom' ? '' : `<div class="ee-opts">${opt('pad:until', `<span class="ee-k">${esc(t('eeUntil'))}</span> ${esc(f.repeat.freq !== 'custom' && f.repeat.until ? shortDay(f.repeat.until) : t('eeForever'))}`, false, ' is-wide')}</div>`);
    },
    who: () => `<div class="ee-opts is-two">${opt('who:', esc(t('eeEverybody')), !f.memberId)}${members.map((m) => opt(`who:${m.id}`, `<span class="em">${esc(m.avatar || '👤')}</span>${esc(m.name)}`, m.id === f.memberId)).join('')}</div>`,
    cal: () => `<div class="ee-opts">${calendars.map((c) => opt(`cal:${c.id}`, `<i class="ee-dot" style="background:${esc(c.color)}"></i>${c.emoji ? `<span class="em">${esc(c.emoji)}</span>` : ''}${esc(c.name)}`, c.id === f.calendar)).join('')}</div>`,
  };
  /** Every hour and every five minutes, one tap each. */
  const clock = (v: string) => {
    const [h, m] = [+v.slice(0, 2), +v.slice(3)];
    const hour = (i: number) => (format24 ? pad2(i) : `${i % 12 || 12}<small>${i < 12 ? 'am' : 'pm'}</small>`);
    return `<div class="ee-clock">${Array.from({ length: 24 }, (_, i) => opt(`h:${i}`, hour(i), i === h)).join('')}</div>`
      + `<div class="ee-clock is-min">${Array.from({ length: 12 }, (_, i) => opt(`m:${i * 5}`, `:${pad2(i * 5)}`, i * 5 === m)).join('')}</div>`;
  };

  const draw = () => {
    if (!body.isConnected) return;
    (body.querySelector('.ee-rows') as HTMLElement).innerHTML = rows();
    const root = body.querySelector('.ee') as HTMLElement;
    root.classList.toggle('is-keys', pad === 'keys');
    (body.querySelector('.ee-pick') as HTMLElement).innerHTML = pad === 'keys' ? '' : pads[pad]();
    (body.querySelector('.ee-title') as HTMLElement).classList.toggle('is-on', pad === 'keys');
  };
  const set = (next: EditForm) => {
    f = next;
    draw();
  };
  const open = (p: Pad) => {
    pad = p;
    if (p === 'day') month = f.date;
    if (p === 'until') month = (f.repeat.freq !== 'custom' && f.repeat.until) || f.date;
    if (p === 'keys') input.focus({ preventScroll: true });
    draw();
  };

  const save = () => {
    if (!f.title.trim()) {
      open('keys');
      const box = body.querySelector('.ee-title') as HTMLElement;
      box.dataset.msg = t('eeNeedTitle');
      box.classList.add('is-bad');
      return;
    }
    over = true;
    closeSheet();
    if (f.of && sameForm(f, start)) return;
    const draft = draftOf(f);
    void send(f.of ? { action: 'update', id: f.of.id, start: f.of.start, scope: f.of.scope, v: f.of.v, draft } : { action: 'create', calendar: f.calendar, draft }, draft.title, f);
  };

  const tap = (id: string): void => {
    const [what, arg = ''] = [id.split(':')[0], id.slice(id.indexOf(':') + 1)];
    const which = pad === 'end' ? 'end' : 'start';
    const cur = which === 'end' ? f.endTime : f.startTime;
    switch (what) {
      case 'cancel': over = true; closeSheet(); return;
      case 'save': save(); return;
      case 'title': open('keys'); return;
      case 'pad': open(arg as Pad); return;
      case 'allday': {
        const { today, hour } = host!.now();
        if ((pad === 'start' || pad === 'end') && !f.allDay) pad = 'day';
        set(withAllDay(f, !f.allDay, firstHour(f.date, today, hour)));
        return;
      }
      case 'month': month = shiftMonth(month, +arg); draw(); return;
      case 'date':
        if (pad === 'until') { if (f.repeat.freq !== 'custom') set({ ...f, repeat: { ...f.repeat, until: arg } }); } else { month = arg; set(withDay(f, arg)); }
        return;
      case 'forever': if (f.repeat.freq !== 'custom') f = { ...f, repeat: { ...f.repeat, until: null } }; open('repeat'); return;
      case 'h': set(withTime(f, which, `${pad2(+arg)}:${cur.slice(3)}`)); return;
      case 'm': set(withTime(f, which, `${cur.slice(0, 2)}:${pad2(+arg)}`)); return;
      case 'rep': set(withRepeat(f, arg as RepeatChoice)); return;
      case 'wd': set(toggleWeekday(f, +arg)); return;
      case 'who': {
        const own = members.find((m) => m.id === arg)?.calendarId;
        set({ ...f, memberId: arg || null, calendar: calPicked ? f.calendar : own ?? calendars[0]?.id ?? f.calendar });
        return;
      }
      case 'cal': calPicked = true; set({ ...f, calendar: arg }); return;
    }
  };

  showPanel({
    cls: 'ee-card',
    html: () => `<div class="ee is-keys"><div class="ee-main"><div class="ee-title is-on" data-ee="title"><input type="text" maxlength="${TITLE_MAX}" autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="done" placeholder="${esc(t('eeTitle'))}" aria-label="${esc(t('eeTitle'))}"></div><div class="ee-rows"></div></div>`
      + `<div class="ee-pad"><div class="ee-keys"></div><div class="ee-pick"></div></div>`
      + `<div class="ee-foot">${btn('cancel', t('eeCancel'))}${btn('save', t('eeSave'), ' is-yes')}</div></div>`,
    mounted: (el) => {
      body = el;
      input = el.querySelector('input') as HTMLInputElement;
      input.value = f.title;
      new Keyboard(el.querySelector('.ee-keys') as HTMLElement, input, save, ctx.t('eeSave')).render();
      input.addEventListener('input', () => {
        f = { ...f, title: input.value };
        const box = input.parentElement!;
        box.classList.remove('is-bad');
        // typing on a keyboard of its own counts as being there
        changed();
      });
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); save(); } });
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
      draw();
    },
    tap: (el) => {
      if (el.closest('.ee-keys')) return true;
      const id = el.closest<HTMLElement>('[data-ee]:not([disabled])')?.dataset.ee;
      if (id) tap(id);
      return true;
    },
    closed: (why) => { if (!over && why !== 'gone' && !sameForm(f, start) && lengthOf(f) >= 0) keep(f, start); },
  });
}
