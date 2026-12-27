// "Marco can write to this calendar" (B1): the switch of a Google, Microsoft or CalDAV calendar and the state of its
// permission. Google and Microsoft are asked for it only here, for the account of a calendar with the switch on.
import { useEffect, useState } from 'preact/hooks';
import type { CalendarSource, CalendarWriteState } from '../../shared/types';
import { api } from '../api';
import { has } from '../caps';
import { t } from '../i18n';
import type { SectionProps } from '../sections/common';
import { Button, Callout, ToggleRow } from './ui';

/** A calendar that can have the switch: an account's, not holidays, birthdays nor bookings. */
export const canWrite = (s: CalendarSource): boolean => has('calendarWrite') && s.type !== 'ics' && s.type !== 'ha' && s.kind === 'generic'
  && ((s.type !== 'google' && s.type !== 'microsoft') || has('calendarWriteAccounts'));

/** Whether each saved calendar with the switch on can be written now, by source id ({} until the server answers). */
export function useWriteStates(saved: SectionProps['saved']): Record<string, CalendarWriteState> {
  const [states, setStates] = useState<Record<string, CalendarWriteState>>({});
  const on = has('calendarWrite') && saved.calendar.sources.some((s) => s.write);
  useEffect(() => {
    let live = true;
    if (on) api.calendarWrite().then((x) => live && setStates(x), () => undefined);
    else setStates({});
    return () => void (live = false);
  }, [on, saved.revision]);
  return states;
}

export function WriteRow({ src, state, update, dirty, save }: {
  src: CalendarSource;
  /** of the saved calendar; undefined while it is not saved or not known */
  state: CalendarWriteState | undefined;
  update: (fn: (s: CalendarSource) => void) => void;
} & Pick<SectionProps, 'dirty' | 'save'>) {
  const on = src.write === true;
  const account = src.type === 'google' ? src.googleAccount : src.type === 'microsoft' ? src.microsoftAccount : '';
  // just switched on, not saved: the account says whether it has the permission already
  const [granted, setGranted] = useState<boolean | null>(null);
  useEffect(() => {
    if (!on || state || !account) return;
    let live = true;
    (src.type === 'google' ? api.googleAccounts() : api.microsoftAccounts()).then((l) => live && setGranted(!!l.find((a) => a.email === account)?.calendarWrite), () => undefined);
    return () => void (live = false);
  }, [on, state, account]);
  const now = state ?? (granted === false ? 'needs_permission' : undefined);

  const grant = async () => {
    if (dirty && !(await save())) return;
    window.location.href = `/auth/${src.type}/connect?write=1&back=sources&account=${encodeURIComponent(account ?? '')}`;
  };
  return (
    <>
      <ToggleRow
        label={t('Marco puede escribir en este calendario')}
        hint={t('Para añadir, cambiar y eliminar sus eventos desde las pantallas táctiles y los móviles de la familia.')}
        checked={on}
        onChange={(v) => update((s) => { if (v) s.write = true; else delete s.write; })}
      />
      {on && now === 'needs_permission' && account && (
        <Callout kind="warn">
          {t('Falta el permiso de {provider} para escribir. Lo pide una vez y vuelves aquí.', { provider: src.type === 'google' ? 'Google' : 'Microsoft' })}
          <div class="write-grant"><Button size="sm" icon="key" onClick={grant}>{dirty ? t('Guardar y dar permiso') : t('Dar permiso')}</Button></div>
        </Callout>
      )}
      {on && now === 'read_only' && <Callout kind="warn">{t('La cuenta solo puede leer este calendario, así que Marco no puede escribir en él.')}</Callout>}
    </>
  );
}
