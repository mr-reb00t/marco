// Familia > Basura (config.bins, server/core/binsCore.js): the bins, which days each one goes out and the reminder of
// the evening. They do not need Familia on: a household without children has rubbish too.
import { useState } from 'preact/hooks';
import { BIN_COLORS, binDates, MAX_BIN_EVERY, MAX_BINS } from '../../../server/core/binsCore.js';
import type { BinItem, BinsConfig } from '../../shared/types';
import { api } from '../api';
import { ScreenTargets } from '../components/AnnounceForm';
import { toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Card, Chips, ColorPicker, EmojiPicker, Empty, Field, ReorderButtons, Segmented, Select, TextInput, ToggleRow, WeekdayPicker } from '../components/ui';
import { fmtDay, todayIn, weekdayNames } from '../dates';
import { t } from '../i18n';
import { allSourceOptions, moveItem, uid } from '../util';
import type { SectionProps } from './common';
import { SourcePick } from './FamilyTimetable';

const EMPTY: BinsConfig = { when: 'eve', items: [] };
const START: { name: string; color: string; icon: string }[] = [
  { name: 'Envases', color: '#f5c518', icon: '♻️' }, { name: 'Papel', color: '#2f80ed', icon: '📦' }, { name: 'Orgánico', color: '#8d5a34', icon: '🍎' },
  { name: 'Vidrio', color: '#27ae60', icon: '🍾' }, { name: 'Resto', color: '#6b7280', icon: '🗑️' },
];

export function BinsTab({ full, saved, setFull, errors }: SectionProps) {
  const b = full.bins ?? EMPTY;
  const today = todayIn(full.datetime.timezone);
  const sources = allSourceOptions(full);
  const [testing, setTesting] = useState(false);
  const upd = (fn: (b: BinsConfig) => void) =>
    setFull((d) => {
      const x = d.bins ?? { when: 'eve', items: [] };
      fn(x);
      if (x.items.length) d.bins = x;
      else delete d.bins;
    });
  const updItem = (id: string, fn: (x: BinItem) => void) => upd((x) => {
    const i = x.items.find((y) => y.id === id);
    if (i) fn(i);
  });
  const add = (s?: (typeof START)[number]) => upd((x) => {
    const used = new Set(x.items.map((y) => y.color));
    x.items.push({ id: uid('bn'), name: s ? t(s.name) : '', color: s?.color ?? BIN_COLORS.find((c) => !used.has(c)) ?? BIN_COLORS[0], icon: s?.icon ?? '🗑️', rule: { type: 'days', days: [], every: 1 } });
  });
  const left = START.filter((s) => !b.items.some((x) => x.name === t(s.name)));
  const test = async () => {
    setTesting(true);
    try {
      const r = await api.testBins();
      toast(r.delivered ? t('Aviso enviado') : t('Ninguna pantalla conectada lo ha recibido.'), r.delivered ? undefined : 'info');
    } catch {
      toast(t('No se ha podido enviar.'), 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div class="fam-stack" id="fam-bins">
      <Card
        scope="global" icon="trash" title={t('Contenedores')} desc={t('Se ven en la tarjeta Basura y reciclaje de las pantallas Personalizado.')}
        actions={b.items.length > 0 && <Button size="sm" variant="primary" icon="plus" disabled={b.items.length >= MAX_BINS} onClick={() => add()}>{t('Añadir contenedor')}</Button>}
      >
        {b.items.length > 0 && (
          <Field label={t('Los días que pones son')}>
            <Segmented value={b.when} options={[{ value: 'eve' as const, label: t('Los de la recogida') }, { value: 'day' as const, label: t('Los de sacarlo') }]} onChange={(v) => upd((x) => void (x.when = v))} />
            <p class="muted small">{t(b.when === 'eve' ? 'Se sacan la noche anterior: la pantalla dice "Esta noche" el día antes.' : 'Se sacan esa misma noche: la pantalla dice "Esta noche" ese día.')}</p>
          </Field>
        )}
        {b.items.length === 0 ? (
          <Empty icon="trash" title={t('Todavía no hay contenedores')}>{t('Elige uno para empezar.')}</Empty>
        ) : (
          <ul class="hsa-list">
            {b.items.map((x, i) => {
              const r = x.rule;
              const err = errors[`bins.${x.id}.rule`];
              const next = r.type === 'days' ? binDates({ when: b.when, items: [x] }, today).slice(0, 3).map((d) => fmtDay(d.date, { weekday: true, year: false })) : [];
              return (
                <li class="hsa-item" key={x.id} style={{ borderLeft: `4px solid ${x.color}` }}>
                  <div class="hsa-row">
                    <EmojiPicker value={x.icon} allowNone onChange={(v) => updItem(x.id, (y) => void (y.icon = v))} />
                    <ColorPicker compact value={x.color} error={!!errors[`bins.${x.id}.color`]} onChange={(v) => v && updItem(x.id, (y) => void (y.color = v.toLowerCase()))} />
                    <TextInput class="hsa-grow" value={x.name} maxLength={30} placeholder={t('Nombre')} aria-label={t('Nombre')} error={!!errors[`bins.${x.id}.name`]} onValue={(v) => updItem(x.id, (y) => void (y.name = v))} />
                    <ReorderButtons index={i} count={b.items.length} onMove={(p, q) => upd((y) => void (y.items = moveItem(y.items, p, q)))} />
                    <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => upd((y) => void (y.items = y.items.filter((z) => z.id !== x.id)))}><Icon name="trash" size={15} /></button>
                  </div>
                  <Segmented
                    value={r.type} options={[{ value: 'days' as const, label: t('Días fijos') }, { value: 'events' as const, label: t('Desde un calendario') }]}
                    onChange={(v) => updItem(x.id, (y) => void (y.rule = v === 'days' ? { type: 'days', days: [], every: 1 } : { type: 'events', sourceIds: [], words: y.name ? [y.name] : [] }))}
                  />
                  {r.type === 'days' ? (
                    <div class="hsa-row">
                      <WeekdayPicker value={r.days} labels={weekdayNames('short')} onChange={(v) => updItem(x.id, (y) => void (y.rule = { ...r, days: v }))} />
                      <Select
                        value={r.every} options={Array.from({ length: MAX_BIN_EVERY }, (_, k) => ({ value: k + 1, label: k ? t('Cada {n} semanas', { n: k + 1 }) : t('Cada semana') }))}
                        onChange={(v) => updItem(x.id, (y) => {
                          const { from: _f, ...rest } = r;
                          y.rule = Number(v) > 1 ? { ...r, every: Number(v), from: r.from ?? today } : { ...rest, every: 1 };
                        })}
                      />
                      {r.every > 1 && <label class="hsa-inline"><span>{t('contando desde')}</span><TextInput type="date" value={r.from ?? ''} error={!!err} onValue={(v) => updItem(x.id, (y) => void (y.rule = { ...r, from: v }))} /></label>}
                    </div>
                  ) : (
                    <>
                      <Field label={t('Palabras del evento')} hint={t('El contenedor sale los días que tienen un evento con alguna de estas palabras en el título.')}>
                        <Chips values={r.words} placeholder={t('por ejemplo, envases')} onChange={(v) => updItem(x.id, (y) => void (y.rule = { ...r, words: v }))} />
                      </Field>
                      <Field label={t('En estos calendarios')} hint={r.sourceIds.length ? undefined : t('Sin elegir ninguno se miran todos.')}>
                        <SourcePick sources={sources} value={r.sourceIds} onChange={(v) => updItem(x.id, (y) => void (y.rule = { ...r, sourceIds: v }))} />
                      </Field>
                    </>
                  )}
                  {err ? <span class="field__error">{t(err)}</span> : next.length > 0 && <p class="muted small">{t('Próximos: {list}', { list: next.join(', ') })}</p>}
                </li>
              );
            })}
          </ul>
        )}
        {left.length > 0 && b.items.length < MAX_BINS && (
          <div class="hsa-brushes">
            {left.map((s) => <button type="button" key={s.name} class="hsa-brush" onClick={() => add(s)}><i class="hsa-dot" style={{ background: s.color }} /> {s.icon} {t(s.name)}</button>)}
            {b.items.length === 0 && <button type="button" class="hsa-brush" onClick={() => add()}><Icon name="plus" size={14} /> {t('Otro')}</button>}
          </div>
        )}
      </Card>

      {b.items.length > 0 && (
        <Card scope="global" icon="bell" title={t('Recordatorio')}>
          <ToggleRow
            label={t('Avisar en la pantalla la noche que toca')} hint={t('Sale como un aviso durante 15 minutos con lo que hay que sacar.')} checked={!!b.remind?.on}
            onChange={(v) => upd((x) => void (x.remind = { at: '20:30', sound: false, screenIds: [], ...x.remind, on: v }))}
          />
          {b.remind?.on && (
            <>
              <Field label={t('Hora')}><span class="hsa-inline"><TextInput type="time" value={b.remind.at} error={!!errors['bins.remind.at']} onValue={(v) => upd((x) => void (x.remind!.at = v))} /></span></Field>
              <ToggleRow label={t('Con sonido')} checked={b.remind.sound} onChange={(v) => upd((x) => void (x.remind!.sound = v))} />
              <Field label={t('Pantallas')}><ScreenTargets screens={full.screens} value={b.remind.screenIds} onChange={(v) => upd((x) => void (x.remind!.screenIds = v))} /></Field>
              <Button icon="play" loading={testing} disabled={!saved.bins?.items.length} onClick={() => void test()}>{t('Probar ahora')}</Button>
            </>
          )}
        </Card>
      )}
    </div>
  );
}
