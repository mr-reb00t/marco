// "Lectura": the per-screen options that make a screen easier to read (server/core/legibleCore.js), in the Apariencia
// card of Diseño next to the theme, and the options of the Simple day layout. Each is stored only when it is on.
import { Card, Field, Segmented, Select, Textarea, ToggleRow } from './ui';
import { t } from '../i18n';
import type { SectionProps } from '../sections/common';
import type { SimpleDayOptions } from '../../shared/types';

const FLAGS = [
  ['highContrast', 'Alto contraste', 'Tarjetas lisas y letra negra o blanca, también sobre la foto, con el tema claro y con el oscuro. El color de cada calendario queda en una barra o un punto.'],
  ['easyReading', 'Lectura fácil', 'Una letra más clara y nada en tamaño pequeño ni en mayúsculas. Los títulos largos ocupan dos líneas en vez de desplazarse, así que el calendario muestra menos semanas.'],
  ['lessMotion', 'Menos movimiento', 'Nada se mueve solo: sin efectos, sin fundidos entre fotos o pantallas y sin textos que se desplazan.'],
] as const;

export function ReadingFields({ cfg, set }: Pick<SectionProps, 'cfg' | 'set'>) {
  return (
    <>
      {FLAGS.map(([key, label, hint]) => (
        <ToggleRow
          key={key}
          label={t(label)}
          hint={t(hint)}
          checked={cfg.screen[key] === true}
          onChange={(v) => set((d) => {
            if (v) d.screen[key] = true;
            else delete d.screen[key];
          })}
        />
      ))}
    </>
  );
}

export function SimpleDayCard({ cfg, set, full }: Pick<SectionProps, 'cfg' | 'set' | 'full'>) {
  const o: SimpleDayOptions = cfg.layout.simpleDay ?? {};
  const upd = (fn: (x: SimpleDayOptions) => void) => set((d) => {
    const x: SimpleDayOptions = { ...d.layout.simpleDay };
    fn(x);
    if (Object.keys(x).length) d.layout.simpleDay = x;
    else delete d.layout.simpleDay;
  });
  const flag = (k: 'face' | 'later') => (v: boolean) => upd((x) => {
    if (v) x[k] = true;
    else delete x[k];
  });
  // the people whose calendar is known: only their events are said with a name
  const people = full.family.enabled ? full.family.members.filter((m) => m.calendarId) : [];
  return (
    <Card id="layout-options" scope="screen" title={t('Día sencillo')} icon="clock" desc={t('Se ve bien sin tocar nada. De noche se oscurece y dice que es de noche.')}>
      <Field label={t('Hora')}>
        <Segmented
          full
          value={cfg.datetime.format24 ? 24 : 12}
          options={[
            { value: 24, label: '24 h' },
            { value: 12, label: '12 h' },
          ]}
          onChange={(v) => set((d) => void (d.datetime.format24 = v === 24))}
        />
      </Field>
      <ToggleRow label={t('Reloj de agujas')} hint={t('Al lado de la hora en números.')} checked={o.face === true} onChange={flag('face')} />
      <ToggleRow label={t('Qué más hay hoy')} hint={t('Hasta tres cosas más, en letra más pequeña. Apagado, solo se ve lo siguiente.')} checked={o.later === true} onChange={flag('later')} />
      <ToggleRow label={t('Foto')} hint={t('Las fotos de esta pantalla, en su propio marco. Se eligen en Fondo.')} checked={cfg.background.enabled} onChange={(v) => set((d) => void (d.background.enabled = v))} />
      <ToggleRow label={t('Nota de la familia')} hint={t('Es el mensaje del día de esta pantalla.')} checked={cfg.message.enabled} onChange={(v) => set((d) => void (d.message.enabled = v))} />
      {cfg.message.enabled && (
        <Field label={t('Texto de la nota')}>
          <Textarea value={cfg.message.text} rows={2} maxLength={280} placeholder={t('Hoy viene Ana a comer.')} onValue={(v) => set((d) => void (d.message.text = v))} />
        </Field>
      )}
      {people.length > 0 && (
        <Field label={t('Quién usa esta pantalla')} hint={t('Los eventos de los demás se dicen con su nombre; los de esta persona, sin él.')}>
          <Select
            value={o.forId ?? ''}
            options={[{ value: '', label: t('Toda la familia') }, ...people.map((m) => ({ value: m.id, label: m.name }))]}
            onChange={(v) => upd((x) => {
              if (v) x.forId = v;
              else delete x.forId;
            })}
          />
        </Field>
      )}
    </Card>
  );
}
