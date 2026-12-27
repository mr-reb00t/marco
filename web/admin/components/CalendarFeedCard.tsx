// The private iCal link of Marco's own calendar (B6): a phone or Google Calendar subscribes to it. The key is in the
// link, so the card says what goes in it, and a new link stops the old one.
import { useEffect, useState } from 'preact/hooks';
import type { CalendarFeedInfo } from '../../shared/types';
import { api, ApiError } from '../api';
import { relTime, t } from '../i18n';
import { shareOrigin } from './DisplayAccess';
import { confirmDialog, toast } from './feedback';
import { CopyField, Qr } from './share';
import { Button, Callout, Card, Field, Segmented, ToggleRow } from './ui';

/** An address only the home network reaches: Google and other services on the Internet cannot read the link there. */
export function isHomeOnly(origin: string): boolean {
  const u = new URL(origin);
  return u.protocol !== 'https:' || !u.hostname.includes('.') || /^(10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\.|\.(local|lan|home|internal|home\.arpa)$|:/.test(u.hostname);
}

export function CalendarFeedCard() {
  const [info, setInfo] = useState<CalendarFeedInfo | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [origin, setOrigin] = useState('');
  useEffect(() => void api.calendarFeed().then(setInfo, (e) => setErr((e as ApiError).message)), []);

  const run = async (fn: () => Promise<CalendarFeedInfo>, done?: string) => {
    setBusy(true);
    try {
      setInfo(await fn());
      if (done) toast(done);
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const renew = async () => {
    const ok = await confirmDialog({ title: t('¿Hacer un enlace nuevo?'), body: t('El de ahora deja de funcionar. Tendrás que volver a suscribirte en cada móvil y en cada calendario que lo use.'), confirm: t('Enlace nuevo'), danger: true });
    if (ok) await run(api.newCalendarFeed, t('Enlace nuevo listo. El anterior ya no funciona.'));
  };
  const remove = async () => {
    const ok = await confirmDialog({ title: t('¿Quitar el enlace?'), body: t('Los móviles y calendarios que lo usan dejarán de recibir los eventos.'), confirm: t('Quitar enlace'), danger: true });
    if (ok) await run(async () => { await api.removeCalendarFeed(); return api.calendarFeed(); }, t('Enlace quitado'));
  };

  const origins = info ? [...new Set([shareOrigin(info), info.publicUrl ?? ''])].filter(Boolean) : [];
  const base = origins.includes(origin) ? origin : info?.publicUrl || origins[0] || '';
  const url = info?.path && base ? base + info.path : '';
  const include = (k: keyof CalendarFeedInfo['include']) => (v: boolean) => {
    setInfo((i) => i && { ...i, include: { ...i.include, [k]: v } });
    void run(() => api.setCalendarFeed({ ...info!.include, [k]: v }));
  };
  return (
    <Card id="local-feed" scope="global" icon="link" title={t('Este calendario en tu móvil')} desc={t('Un enlace privado para ver los eventos de Marco en el calendario del móvil, en Google Calendar o en Outlook. Es solo para leer.')}>
      {err ? (
        <Callout kind="error">{err}</Callout>
      ) : !info ? (
        <div class="skeleton skeleton--card" />
      ) : !info.path ? (
        <div><Button icon="link" variant="primary" loading={busy} onClick={() => run(api.newCalendarFeed)}>{t('Crear enlace')}</Button></div>
      ) : (
        <div class="plink">
          {url && (
            <div class="plink__qr">
              <Qr text={url.replace(/^https?:/, 'webcal:')} label={t('Código QR del enlace privado')} />
              <span class="muted small">{t('Escanéalo con la cámara del móvil para suscribirte')}</span>
            </div>
          )}
          <div class="plink__main">
            {origins.length > 1 && (
              <Segmented value={base} options={origins.map((o) => ({ value: o, label: isHomeOnly(o) ? t('Dentro de casa') : t('Desde fuera') }))} onChange={setOrigin} />
            )}
            {url ? (
              <Field label={t('Enlace privado')} hint={t('Quien lo tenga puede leer estos eventos. No lo publiques.')}><CopyField value={url} /></Field>
            ) : (
              <Callout kind="warn">{t('Abre el panel con la IP o el nombre del servidor para obtener el enlace: con «localhost» no funcionaría en otros dispositivos.')}</Callout>
            )}
            {url && isHomeOnly(base) && (
              <Callout kind="info">{t('Esta dirección solo funciona en tu red. Google Calendar y Outlook la leen desde Internet: necesitan que Marco tenga una dirección pública con HTTPS (PUBLIC_URL).')}</Callout>
            )}
            <div class="stack">
              <ToggleRow label={t('Eventos locales')} checked={info.include.events} onChange={include('events')} />
              <ToggleRow label={t('Cumpleaños')} checked={info.include.birthdays} onChange={include('birthdays')} />
              {info.mealsOn && <ToggleRow label={t('Menú de la semana')} checked={info.include.meals} onChange={include('meals')} />}
            </div>
            <div class="plink__actions">
              <Button size="sm" variant="ghost" icon="refresh" loading={busy} onClick={renew}>{t('Enlace nuevo')}</Button>
              <Button size="sm" variant="ghost" icon="trash" disabled={busy} onClick={remove}>{t('Quitar enlace')}</Button>
              {info.createdAt && <span class="muted small">{t('Creado {when}', { when: relTime(info.createdAt) })}</span>}
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
