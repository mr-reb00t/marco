// Familia > Turnos (config.family.shifts, server/core/shiftsCore.js): the kinds of shift, and who works when: a cycle
// that repeats from a day, and the days that differ. Both are painted: pick a shift, then tap or drag over the days.
import { useEffect, useRef, useState } from 'preact/hooks';
import { MAX_PATTERN, MAX_SHIFT_TYPES, SHIFT_COLORS, shiftCode, shiftOn } from '../../../server/core/shiftsCore.js';
import type { FamilyShiftPerson, FamilyShifts, ShiftType } from '../../shared/types';
import { Icon } from '../components/icons';
import { Button, Callout, Card, ColorPicker, Empty, Field, Segmented, TextInput, Toggle } from '../components/ui';
import { addDays, monthNames, todayIn, weekdayNames, weekdayOf } from '../dates';
import { t } from '../i18n';
import { uid } from '../util';
import type { SectionProps } from './common';
import { Avatar } from './Family';

type Brush = string | null | 'auto';
const EMPTY: FamilyShifts = { types: [], people: [] };
const inkOn = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 > 150 ? '#101014' : '#fff';
};
const cellStyle = (ty: ShiftType | undefined) => (ty && /^#[0-9a-f]{6}$/i.test(ty.color) ? { background: ty.color, color: inkOn(ty.color) } : undefined);

export function ShiftsTab({ full, setFull, errors, go }: SectionProps) {
  const members = full.family.members;
  const s = full.family.shifts ?? EMPTY;
  const [who, setWho] = useState(() => s.people[0]?.memberId ?? members[0]?.id ?? '');
  const member = members.find((m) => m.id === who) ?? members[0];
  const upd = (fn: (s: FamilyShifts) => void) =>
    setFull((d) => {
      const x = d.family.shifts ?? { types: [], people: [] };
      fn(x);
      if (x.types.length || x.people.length) d.family.shifts = x;
      else delete d.family.shifts;
    });
  const addType = (name = '', from = '', to = '', color?: string) => upd((x) => {
    const used = new Set(x.types.map((y) => y.color));
    x.types.push({ id: uid('st'), name, code: '', color: color ?? SHIFT_COLORS.find((c) => !used.has(c)) ?? SHIFT_COLORS[0], from, to });
  });
  const updType = (id: string, fn: (y: ShiftType) => void) => upd((x) => {
    const y = x.types.find((z) => z.id === id);
    if (y) fn(y);
  });
  const removeType = (id: string) => upd((x) => {
    x.types = x.types.filter((y) => y.id !== id);
    for (const p of x.people) {
      p.pattern = p.pattern.map((y) => (y === id ? null : y));
      for (const d of Object.keys(p.days)) if (p.days[d] === id) p.days[d] = null;
    }
  });

  return (
    <div class="fam-stack" id="fam-shifts">
      {!full.family.enabled && <Callout>{t('Activa "Mostrar la familia en las pantallas" para que la tarjeta Turnos se vea.')}</Callout>}
      <Card
        scope="global" icon="clock" title={t('Tipos de turno')} desc={t('Cada turno con su color, una o dos letras y sus horas. Sin horas sirve para vacaciones o un curso.')}
        actions={s.types.length > 0 && (
          <Button size="sm" variant="primary" icon="plus" disabled={s.types.length >= MAX_SHIFT_TYPES} onClick={() => addType()}>{t('Añadir turno')}</Button>
        )}
      >
        {s.types.length === 0 ? (
          <Empty icon="clock" title={t('Todavía no hay turnos')}>
            <div class="hsa-row">
              <Button variant="primary" onClick={() => {
                addType(t('Mañanas'), '07:00', '15:00', SHIFT_COLORS[0]);
                addType(t('Tardes'), '15:00', '23:00', SHIFT_COLORS[1]);
                addType(t('Noches'), '23:00', '07:00', SHIFT_COLORS[2]);
              }}>{t('Empezar con mañana, tarde y noche')}</Button>
              <Button onClick={() => addType()}>{t('Añadir turno')}</Button>
            </div>
          </Empty>
        ) : (
          <ul class="hsa-list">
            {s.types.map((y) => {
              const nameErr = errors[`fam.st.${y.id}.name`];
              const hourErr = errors[`fam.st.${y.id}.from`];
              return (
                <li class="hsa-item" key={y.id}>
                  <div class="hsa-row">
                    <span class="hsa-code" style={cellStyle(y)}>{shiftCode(y)}</span>
                    <ColorPicker compact value={y.color} error={!!errors[`fam.st.${y.id}.color`]} onChange={(v) => v && updType(y.id, (x) => void (x.color = v.toLowerCase()))} />
                    <TextInput class="hsa-grow" value={y.name} maxLength={24} placeholder={t('Nombre')} aria-label={t('Nombre')} error={!!nameErr} onValue={(v) => updType(y.id, (x) => void (x.name = v))} />
                    <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => removeType(y.id)}><Icon name="trash" size={15} /></button>
                  </div>
                  <div class="hsa-row hsa-sub">
                    <label class="hsa-inline"><span>{t('Letras')}</span><TextInput class="hsa-tiny" value={y.code} maxLength={3} placeholder={shiftCode({ name: y.name, code: '' })} onValue={(v) => updType(y.id, (x) => void (x.code = v))} /></label>
                    <label class="mini-toggle"><Toggle size="sm" checked={!!(y.from || y.to)} onChange={(v) => updType(y.id, (x) => { x.from = v ? '08:00' : ''; x.to = v ? '16:00' : ''; })} /><span>{t('Con horas')}</span></label>
                    {(y.from || y.to) && (
                      <span class="hsa-inline">
                        <TextInput type="time" value={y.from} error={!!hourErr} aria-label={t('Desde')} onValue={(v) => updType(y.id, (x) => void (x.from = v))} />
                        <span>–</span>
                        <TextInput type="time" value={y.to} error={!!hourErr} aria-label={t('Hasta')} onValue={(v) => updType(y.id, (x) => void (x.to = v))} />
                      </span>
                    )}
                  </div>
                  {(nameErr || hourErr) && <span class="field__error">{t(nameErr ?? hourErr!)}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {s.types.length > 0 && (
        <Card scope="global" icon="calendar" title={t('Quién trabaja cuándo')}>
          {!member ? (
            <Empty icon="users" title={t('Todavía no hay nadie')}><Button onClick={() => go('family/fam-members')}>{t('Añadir miembro')}</Button></Empty>
          ) : (
            <>
              <div class="hsa-people" role="group">
                {members.map((m) => (
                  <button type="button" key={m.id} class={`hsa-person ${m.id === member.id ? 'is-on' : ''}`} aria-pressed={m.id === member.id} onClick={() => setWho(m.id)}>
                    <Avatar m={m} size={28} /> <span>{m.name || t('esta persona')}</span>
                    {s.people.some((p) => p.memberId === m.id) && <i class="hsa-has" />}
                  </button>
                ))}
              </div>
              <PersonShifts
                key={member.id} types={s.types} person={s.people.find((p) => p.memberId === member.id)} tz={full.datetime.timezone} startError={errors[`fam.sp.${member.id}.start`]}
                put={(fn) => upd((x) => {
                  let p = x.people.find((y) => y.memberId === member.id);
                  if (!p) x.people.push((p = { memberId: member.id, start: '', pattern: [], days: {} }));
                  fn(p);
                  if (!p.pattern.length && !Object.keys(p.days).length) x.people = x.people.filter((y) => y !== p);
                })}
              />
            </>
          )}
        </Card>
      )}

      {s.people.length > 0 && (
        <Card scope="global" icon="calendar" title={t('En los calendarios')}>
          <Field hint={t(s.calendar === 'events' ? 'Los turnos salen como eventos de un calendario más, "Turnos". Cada pantalla puede quitarlo en Calendarios.' : 'Las marcas van junto al número de cada día en la vista de mes, y no se ven en modo privado.')}>
            <Segmented
              value={s.calendar ?? 'none'}
              options={[{ value: 'none' as const, label: t('No mostrar') }, { value: 'strip' as const, label: t('Marcas de color') }, { value: 'events' as const, label: t('Como eventos') }]}
              onChange={(v) => upd((x) => {
                if (v === 'none') delete x.calendar;
                else x.calendar = v;
              })}
            />
          </Field>
        </Card>
      )}
    </div>
  );
}

function PersonShifts({ types, person, tz, startError, put }: { types: ShiftType[]; person: FamilyShiftPerson | undefined; tz: string; startError?: string; put: (fn: (p: FamilyShiftPerson) => void) => void }) {
  const today = todayIn(tz);
  const [brush, setBrush] = useState<Brush>(types[0]?.id ?? null);
  const [month, setMonth] = useState(today.slice(0, 7));
  const painting = useRef(false);
  const typeOf = (id: string | null | undefined) => types.find((y) => y.id === id);
  const pattern = person?.pattern ?? [];
  useEffect(() => {
    if (typeof brush === 'string' && brush !== 'auto' && !typeOf(brush)) setBrush(types[0]?.id ?? null);
  }, [types]);
  useEffect(() => {
    const up = () => void (painting.current = false);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, []);

  const paintDay = (d: string) => put((p) => {
    // a day painted as the cycle has it already is the cycle's: nothing to keep
    const own = shiftOn({ ...p, days: {} }, d);
    if (brush === 'auto' || own === brush) delete p.days[d];
    else p.days[d] = brush;
  });
  const paintCycle = (i: number) => put((p) => void (p.pattern[i] = brush === 'auto' ? null : brush));
  const setLength = (n: number) => put((p) => {
    p.pattern = Array.from({ length: Math.max(0, Math.min(MAX_PATTERN, n)) }, (_, i) => p.pattern[i] ?? null);
    if (p.pattern.length && !p.start) p.start = today;
  });
  /** One press, or a drag over several cells (a finger too: the cell under it). */
  const strokes = (sel: string, at: (el: HTMLElement) => void) => ({
    onPointerDown: (e: PointerEvent) => {
      const el = (e.target as Element).closest<HTMLElement>(sel);
      if (!el || e.button > 0) return;
      painting.current = true;
      (e.target as Element).releasePointerCapture?.(e.pointerId);
      at(el);
    },
    onPointerMove: (e: PointerEvent) => {
      if (!painting.current) return;
      const el = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>(sel);
      if (el && el.dataset.last !== '1') {
        for (const x of Array.from(document.querySelectorAll<HTMLElement>(`${sel}[data-last]`))) delete x.dataset.last;
        el.dataset.last = '1';
        at(el);
      }
    },
    // the keyboard: a press is a click without a pointer
    onClick: (e: MouseEvent) => {
      const el = (e.target as Element).closest<HTMLElement>(sel);
      if (el && e.detail === 0) at(el);
    },
  });

  const [y, m] = month.split('-').map(Number);
  const first = `${month}-01`;
  const lead = (weekdayOf(first) + 6) % 7;
  const len = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const step = (n: number) => setMonth(new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7));
  const names = weekdayNames('short');

  return (
    <div class="hsa-shifts">
      <div class="hsa-brushes" role="group" aria-label={t('Turno para pintar')}>
        {types.map((x) => (
          <button type="button" key={x.id} class={`hsa-brush ${brush === x.id ? 'is-on' : ''}`} aria-pressed={brush === x.id} onClick={() => setBrush(x.id)}>
            <span class="hsa-code" style={cellStyle(x)}>{shiftCode(x)}</span> {x.name || t('Sin nombre')}
          </button>
        ))}
        <button type="button" class={`hsa-brush ${brush === null ? 'is-on' : ''}`} aria-pressed={brush === null} onClick={() => setBrush(null)}><span class="hsa-code is-off">–</span> {t('Libre')}</button>
        {pattern.length > 0 && <button type="button" class={`hsa-brush ${brush === 'auto' ? 'is-on' : ''}`} aria-pressed={brush === 'auto'} onClick={() => setBrush('auto')}><Icon name="undo" size={14} /> {t('Como en el ciclo')}</button>}
      </div>
      <p class="muted small">{t('Elige un turno y toca los días, o arrastra sobre ellos.')}</p>

      <h4 class="hsa-h">{t('Ciclo que se repite')}</h4>
      {pattern.length === 0 ? (
        <div class="hsa-row"><Button icon="repeat" onClick={() => setLength(7)}>{t('Crear un ciclo')}</Button><span class="muted small">{t('Opcional: también puedes pintar los días sueltos en el mes.')}</span></div>
      ) : (
        <>
          <div class="hsa-row">
            <label class="hsa-inline"><span>{t('Empieza el')}</span><TextInput type="date" value={person?.start ?? ''} error={!!startError} onValue={(v) => put((p) => void (p.start = v))} /></label>
            <span class="hsa-inline">
              <button type="button" class="icon-btn" aria-label={t('Un día menos')} title={t('Un día menos')} onClick={() => setLength(pattern.length - 1)}><b>−</b></button>
              <b>{t('{n} días', { n: pattern.length })}</b>
              <button type="button" class="icon-btn" aria-label={t('Un día más')} title={t('Un día más')} disabled={pattern.length >= MAX_PATTERN} onClick={() => setLength(pattern.length + 1)}><Icon name="plus" size={14} /></button>
            </span>
          </div>
          {startError && <span class="field__error">{t(startError)}</span>}
          <div class="hsa-cycle" {...strokes('[data-i]', (el) => paintCycle(Number(el.dataset.i)))}>
            {pattern.map((id, i) => {
              const ty = typeOf(id);
              return <button type="button" key={i} data-i={i} class={`hsa-cell ${ty ? '' : 'is-off'}`} style={cellStyle(ty)} aria-label={`${i + 1}: ${ty?.name ?? t('Libre')}`}><small>{i + 1}</small>{ty ? shiftCode(ty) : ''}</button>;
            })}
          </div>
        </>
      )}

      <div class="hsa-month">
        <div class="hsa-row hsa-month__head">
          <button type="button" class="icon-btn" aria-label={t('Mes anterior')} title={t('Mes anterior')} onClick={() => step(-1)}><Icon name="left" size={16} /></button>
          <h4 class="hsa-h">{monthNames('long')[m - 1]} {y}</h4>
          <button type="button" class="icon-btn" aria-label={t('Mes siguiente')} title={t('Mes siguiente')} onClick={() => step(1)}><Icon name="right" size={16} /></button>
        </div>
        <div class="hsa-grid" {...strokes('[data-d]', (el) => paintDay(el.dataset.d!))}>
          {[1, 2, 3, 4, 5, 6, 0].map((d) => <span class="hsa-dow" key={d}>{names[d]}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`x${i}`} />)}
          {Array.from({ length: len }, (_, i) => {
            const d = addDays(first, i);
            const ty = typeOf(shiftOn(person, d));
            const own = !!person && d in person.days;
            return (
              <button type="button" key={d} data-d={d} class={`hsa-cell ${ty ? '' : 'is-off'} ${d === today ? 'is-today' : ''} ${own ? 'is-own' : ''}`} style={cellStyle(ty)} aria-label={`${i + 1}: ${ty?.name ?? t('Libre')}${own && pattern.length ? `, ${t('distinto del ciclo')}` : ''}`}>
                <small>{i + 1}</small>{ty ? shiftCode(ty) : ''}
              </button>
            );
          })}
        </div>
        {pattern.length > 0 && <p class="muted small">{t('Los días con un punto son distintos del ciclo.')}</p>}
      </div>
    </div>
  );
}
