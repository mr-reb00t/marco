// Familia > Horario (config.family.timetable, server/core/timetableCore.js): the subjects with their colour and what to
// bring, each child's week, a day copied to others in one tap, and the days without school.
import { useState } from 'preact/hooks';
import { BRING_AT, MAX_HOLIDAYS, MAX_LESSONS, MAX_SUBJECTS, SUBJECT_COLORS } from '../../../server/core/timetableCore.js';
import type { FamilyTimetable, SchoolLesson, SchoolSubject } from '../../shared/types';
import { toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Chips, ColorPicker, EmojiPicker, Empty, Field, Modal, Select, TextInput, WeekdayPicker } from '../components/ui';
import { todayIn, weekdayNames } from '../dates';
import { t } from '../i18n';
import { allSourceOptions, uid } from '../util';
import type { SectionProps } from './common';
import { Avatar } from './Family';

const EMPTY: FamilyTimetable = { subjects: [], kids: [] };
const ORDER = [1, 2, 3, 4, 5, 6, 0];
const START: { name: string; emoji: string }[] = [
  { name: 'Matemáticas', emoji: '➗' }, { name: 'Lengua', emoji: '📖' }, { name: 'Inglés', emoji: '💬' }, { name: 'Ciencias', emoji: '🔬' },
  { name: 'Educación física', emoji: '🤸' }, { name: 'Música', emoji: '🎵' }, { name: 'Plástica', emoji: '🎨' },
];
const mins = (s: string) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
const hhmm = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const byTime = (list: SchoolLesson[]) => [...list].sort((a, b) => a.from.localeCompare(b.from));

export function TimetableTab({ full, setFull, errors, go }: SectionProps) {
  const members = full.family.members;
  const tt = full.family.timetable ?? EMPTY;
  const [who, setWho] = useState(() => tt.kids[0]?.memberId ?? members.find((m) => m.kid)?.id ?? members[0]?.id ?? '');
  const [day, setDay] = useState(1);
  const [copying, setCopying] = useState(false);
  const member = members.find((m) => m.id === who) ?? members[0];
  const days = tt.kids.find((k) => k.memberId === member?.id)?.days ?? {};
  const list = days[day] ?? [];
  const long = weekdayNames('long');
  const short = weekdayNames('short');
  const today = todayIn(full.datetime.timezone);

  const upd = (fn: (x: FamilyTimetable) => void) =>
    setFull((d) => {
      const x = d.family.timetable ?? { subjects: [], kids: [] };
      fn(x);
      if (x.subjects.length || x.kids.length || x.holidays) d.family.timetable = x;
      else delete d.family.timetable;
    });
  const updSubject = (id: string, fn: (s: SchoolSubject) => void) => upd((x) => {
    const s = x.subjects.find((y) => y.id === id);
    if (s) fn(s);
  });
  const addSubject = (name = '', emoji = '') => upd((x) => {
    const used = new Set(x.subjects.map((s) => s.color));
    x.subjects.push({ id: uid('sj'), name, emoji, color: SUBJECT_COLORS.find((c) => !used.has(c)) ?? SUBJECT_COLORS[x.subjects.length % SUBJECT_COLORS.length], bring: '' });
  });
  const removeSubject = (id: string) => upd((x) => {
    x.subjects = x.subjects.filter((s) => s.id !== id);
    for (const k of x.kids) for (const d of Object.keys(k.days)) {
      k.days[d] = k.days[d].filter((l) => l.s !== id);
      if (!k.days[d].length) delete k.days[d];
    }
    x.kids = x.kids.filter((k) => Object.keys(k.days).length);
  });
  /** The lessons of the child's days `ds` (an empty day goes, a child with none too). */
  const putDays = (ds: number[], lessons: (d: number) => SchoolLesson[]) => upd((x) => {
    let k = x.kids.find((y) => y.memberId === member!.id);
    if (!k) x.kids.push((k = { memberId: member!.id, days: {} }));
    for (const d of ds) {
      const l = lessons(d);
      if (l.length) k.days[d] = l;
      else delete k.days[d];
    }
    if (!Object.keys(k.days).length) x.kids = x.kids.filter((y) => y !== k);
  });
  const putLesson = (i: number, p: Partial<SchoolLesson>) => putDays([day], () => list.map((l, j) => {
    if (j !== i) return l;
    const n = { ...l, ...p };
    if (!n.bring) delete n.bring;
    return n;
  }));
  const addLesson = (s: string) => {
    // the next one starts where the last one ends and is as long
    const last = byTime(list)[list.length - 1];
    const len = last ? Math.max(15, mins(last.to) - mins(last.from)) : 60;
    const from = last ? Math.min(mins(last.to), 23 * 60) : 9 * 60;
    putDays([day], () => [...list, { s, from: hhmm(from), to: hhmm(Math.min(from + len, 23 * 60 + 59)) }]);
  };
  const hol = tt.holidays ?? { ranges: [], sourceIds: [], words: [] };
  const updHol = (fn: (h: NonNullable<FamilyTimetable['holidays']>) => void) => upd((x) => {
    const h = x.holidays ?? { ranges: [], sourceIds: [], words: [] };
    fn(h);
    if (h.ranges.length || h.sourceIds.length) x.holidays = h;
    else delete x.holidays;
  });
  const sources = allSourceOptions(full);

  return (
    <div class="fam-stack" id="fam-timetable">
      {!full.family.enabled && <Callout>{t('Activa "Mostrar la familia en las pantallas" para que la tarjeta Horario del cole se vea.')}</Callout>}
      <Card
        scope="global" icon="tag" title={t('Asignaturas')} desc={t('También sirven las actividades de la tarde. "Llevar" es lo que hay que meter en la mochila el día que toca.')}
        actions={tt.subjects.length > 0 && <Button size="sm" variant="primary" icon="plus" disabled={tt.subjects.length >= MAX_SUBJECTS} onClick={() => addSubject()}>{t('Añadir asignatura')}</Button>}
      >
        {tt.subjects.length === 0 ? (
          <Empty icon="tag" title={t('Todavía no hay asignaturas')}>
            <div class="hsa-row">
              <Button variant="primary" onClick={() => START.forEach((s) => addSubject(t(s.name), s.emoji))}>{t('Empezar con las de siempre')}</Button>
              <Button onClick={() => addSubject()}>{t('Añadir asignatura')}</Button>
            </div>
          </Empty>
        ) : (
          <ul class="hsa-list hsa-list--tight">
            {tt.subjects.map((s) => (
              <li class="hsa-item" key={s.id}>
                <div class="hsa-row">
                  <EmojiPicker value={s.emoji} allowNone onChange={(v) => updSubject(s.id, (x) => void (x.emoji = v))} />
                  <ColorPicker compact value={s.color} error={!!errors[`fam.sj.${s.id}.color`]} onChange={(v) => v && updSubject(s.id, (x) => void (x.color = v.toLowerCase()))} />
                  <TextInput class="hsa-grow" value={s.name} maxLength={40} placeholder={t('Nombre')} aria-label={t('Nombre')} error={!!errors[`fam.sj.${s.id}.name`]} onValue={(v) => updSubject(s.id, (x) => void (x.name = v))} />
                  <TextInput class="hsa-grow" value={s.bring} maxLength={80} placeholder={t('Llevar (por ejemplo, ropa de deporte)')} aria-label={t('Llevar')} onValue={(v) => updSubject(s.id, (x) => void (x.bring = v))} />
                  <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => removeSubject(s.id)}><Icon name="trash" size={15} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {tt.subjects.length > 0 && (
        <Card scope="global" icon="calendar" title={t('Horario de la semana')}>
          {!member ? (
            <Empty icon="users" title={t('Todavía no hay nadie')}><Button onClick={() => go('family/fam-members')}>{t('Añadir miembro')}</Button></Empty>
          ) : (
            <>
              <div class="hsa-people" role="group">
                {members.map((m) => (
                  <button type="button" key={m.id} class={`hsa-person ${m.id === member.id ? 'is-on' : ''}`} aria-pressed={m.id === member.id} onClick={() => setWho(m.id)}>
                    <Avatar m={m} size={28} /> <span>{m.name || t('esta persona')}</span>
                    {tt.kids.some((k) => k.memberId === m.id) && <i class="hsa-has" />}
                  </button>
                ))}
              </div>
              <div class="hsa-week" role="group" aria-label={t('Día')}>
                {ORDER.map((d) => (
                  <button type="button" key={d} class={`hsa-day ${d === day ? 'is-on' : ''}`} aria-pressed={d === day} onClick={() => setDay(d)}>
                    <b>{short[d]}</b>
                    {byTime(days[d] ?? []).map((l, i) => {
                      const s = tt.subjects.find((x) => x.id === l.s);
                      return <span key={i} style={{ '--c': s?.color ?? '#888' } as any}><i>{s?.emoji}</i><em>{s?.name}</em></span>;
                    })}
                  </button>
                ))}
              </div>
              <div class="hsa-row hsa-dayhead">
                <h4 class="hsa-h">{long[day]}</h4>
                {list.length > 0 && <Button size="sm" icon="copy" onClick={() => setCopying(true)}>{t('Copiar este día')}</Button>}
              </div>
              <ul class="hsa-list hsa-list--tight">
                {list.map((l, i) => {
                  const err = errors[`fam.tt.${member.id}.${day}.${i}`];
                  const s = tt.subjects.find((x) => x.id === l.s);
                  return (
                    <li class="hsa-item" key={i} style={{ borderLeft: `4px solid ${s?.color ?? 'transparent'}` }}>
                      <div class="hsa-row">
                        <span class="hsa-inline">
                          <TextInput type="time" value={l.from} error={!!err} aria-label={t('Desde')} onValue={(v) => putLesson(i, { from: v })} />
                          <span>–</span>
                          <TextInput type="time" value={l.to} error={!!err} aria-label={t('Hasta')} onValue={(v) => putLesson(i, { to: v })} />
                        </span>
                        <Select value={l.s} options={tt.subjects.map((x) => ({ value: x.id, label: `${x.emoji ? `${x.emoji} ` : ''}${x.name || t('Sin nombre')}` }))} onChange={(v) => putLesson(i, { s: v })} />
                        <TextInput class="hsa-grow" value={l.bring ?? ''} maxLength={80} placeholder={s?.bring || t('Llevar')} aria-label={t('Llevar')} onValue={(v) => putLesson(i, { bring: v })} />
                        <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => putDays([day], () => list.filter((_, j) => j !== i))}><Icon name="trash" size={15} /></button>
                      </div>
                      {err && <span class="field__error">{t(err)}</span>}
                    </li>
                  );
                })}
              </ul>
              {list.length < MAX_LESSONS && (
                <div class="hsa-brushes" role="group" aria-label={t('Añadir una clase')}>
                  <span class="muted small">{t('Añadir una clase')}:</span>
                  {tt.subjects.map((s) => (
                    <button type="button" key={s.id} class="hsa-brush" onClick={() => addLesson(s.id)}><i class="hsa-dot" style={{ background: s.color }} /> {s.emoji} {s.name || t('Sin nombre')}</button>
                  ))}
                </div>
              )}
              {copying && (
                <CopyDay
                  from={day} names={long} short={short} onClose={() => setCopying(false)}
                  onCopy={(to) => {
                    putDays(to, () => list.map((l) => ({ ...l })));
                    setCopying(false);
                    toast(t('Día copiado'));
                  }}
                />
              )}
            </>
          )}
        </Card>
      )}

      {tt.kids.length > 0 && (
        <Card scope="global" icon="sun" title={t('Días sin clase y mochila')}>
          <Field label={t('Mostrar "Mañana, llevar" desde')}>
            <span class="hsa-inline"><TextInput type="time" value={tt.bringAt ?? BRING_AT} onValue={(v) => upd((x) => {
              if (v && v !== BRING_AT) x.bringAt = v;
              else delete x.bringAt;
            })} /></span>
          </Field>
          <Field label={t('Vacaciones y festivos')}>
            <ul class="hsa-list hsa-list--tight">
              {hol.ranges.map((r, i) => (
                <li class="hsa-item" key={i}>
                  <div class="hsa-row">
                    <TextInput class="hsa-grow" value={r.name} maxLength={40} placeholder={t('Nombre')} aria-label={t('Nombre')} onValue={(v) => updHol((h) => void (h.ranges[i].name = v))} />
                    <span class="hsa-inline">
                      <TextInput type="date" value={r.from} error={!!errors[`fam.hol.${i}`]} aria-label={t('Desde')} onValue={(v) => updHol((h) => {
                        h.ranges[i].from = v;
                        if (h.ranges[i].to < v) h.ranges[i].to = v;
                      })} />
                      <span>–</span>
                      <TextInput type="date" value={r.to} error={!!errors[`fam.hol.${i}`]} aria-label={t('Hasta')} onValue={(v) => updHol((h) => void (h.ranges[i].to = v))} />
                    </span>
                    <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => updHol((h) => void h.ranges.splice(i, 1))}><Icon name="trash" size={15} /></button>
                  </div>
                  {errors[`fam.hol.${i}`] && <span class="field__error">{t(errors[`fam.hol.${i}`])}</span>}
                </li>
              ))}
            </ul>
            <div><Button size="sm" icon="plus" disabled={hol.ranges.length >= MAX_HOLIDAYS} onClick={() => updHol((h) => void h.ranges.push({ from: today, to: today, name: '' }))}>{t('Añadir fechas')}</Button></div>
          </Field>
          <Field label={t('Y los días con eventos de estos calendarios')} hint={hol.sourceIds.length ? t('Con palabras, solo cuentan los eventos que tengan alguna en el título.') : undefined}>
            <SourcePick sources={sources} value={hol.sourceIds} onChange={(v) => updHol((h) => void (h.sourceIds = v))} />
            {hol.sourceIds.length > 0 && <Chips values={hol.words} placeholder={t('Todas las palabras')} onChange={(v) => updHol((h) => void (h.words = v))} />}
          </Field>
        </Card>
      )}
    </div>
  );
}

/** Calendars picked one by one (none = none). */
export function SourcePick({ sources, value, onChange }: { sources: { id: string; name: string; color: string; emoji: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div class="target-pick" role="group">
      {sources.map((s) => {
        const on = value.includes(s.id);
        return (
          <button type="button" key={s.id} class={`pill ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => onChange(on ? value.filter((x) => x !== s.id) : [...value, s.id])}>
            <span class="dot-color" style={{ background: s.color }} /> {s.emoji ? `${s.emoji} ` : ''}{s.name}
          </button>
        );
      })}
    </div>
  );
}

function CopyDay({ from, names, short, onClose, onCopy }: { from: number; names: string[]; short: string[]; onClose: () => void; onCopy: (to: number[]) => void }) {
  const [to, setTo] = useState<number[]>([]);
  return (
    <Modal
      size="sm" title={t('Copiar {day} a…', { day: names[from] })} onClose={onClose}
      footer={<><Button onClick={onClose}>{t('Cancelar')}</Button><Button variant="primary" disabled={!to.length} onClick={() => onCopy(to)}>{t('Copiar')}</Button></>}
    >
      <WeekdayPicker value={to} order={ORDER.filter((d) => d !== from)} labels={short} onChange={setTo} />
      <p class="muted small">{t('Lo que tengan esos días se cambia por este.')}</p>
    </Modal>
  );
}
