// "Primeros pasos" on Inicio, in both editions: connect a calendar, put a screen on, pick a layout and add the family.
// Each step ticks itself from what is really there, opens the page where it is done and can be dismissed; the card goes
// away when nothing is left. The rules are in ../firstSteps.ts. Marco Cloud's sign-up opens the admin with ?welcome=1.
import { useEffect, useState } from 'preact/hooks';
import type { AuthMeResponse, DashboardResponse, FirstStepId, StoredConfig } from '../../shared/types';
import { api, type ApiError } from '../api';
import { has } from '../caps';
import { firstSteps, showFirstSteps, skipSteps } from '../firstSteps';
import { t } from '../i18n';
import { openPairDialog } from './DisplayAccess';
import { toast } from './feedback';
import { Icon, type IconName } from './icons';
import { Button } from './ui';

const STEP: Record<FirstStepId, { icon: IconName; title: string; desc: string; action: string }> = {
  calendar: { icon: 'calendar', title: 'Conecta un calendario', desc: 'Google, iCloud, Outlook o cualquier dirección .ics. También puedes escribir los eventos aquí.', action: 'Conectar' },
  screen: { icon: 'monitor', title: 'Pon Marco en una pantalla', desc: 'Abre Marco en la tele o la tableta y escribe aquí el código que muestra.', action: 'Vincular' },
  layout: { icon: 'layout', title: 'Elige un diseño', desc: 'Decide qué se ve y dónde: calendario grande, agenda, fotos o tu propia distribución.', action: 'Elegir' },
  family: { icon: 'users', title: 'Añade a tu familia', desc: 'Cada persona con su color, sus rutinas y sus tareas.', action: 'Añadir' },
};

const lsKey = (prefix: string, me: AuthMeResponse) => `${prefix}:${(me.user?.email ?? '').toLowerCase()}`;
const lsGet = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};

export function FirstSteps({ me, saved, dash, go, commit, onScreenPending }: {
  me: AuthMeResponse;
  saved: StoredConfig;
  dash: DashboardResponse | null;
  go: (r: string) => void;
  commit: (fn: (d: StoredConfig) => void) => Promise<StoredConfig>;
  /** the card is asking for a screen (Home then leaves out its own "no device connected" line) */
  onScreenPending?: (v: boolean) => void;
}) {
  // paired devices count before they first connect; null = not known yet
  const [paired, setPaired] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const seen = !!dash && dash.displays.length > 0;
  const ask = !!dash && !seen;
  // a guest of the household cannot change the config
  const mine = me.account?.household.role !== 'member';

  useEffect(() => {
    const u = new URL(location.href);
    if (!u.searchParams.has('welcome')) return;
    u.searchParams.delete('welcome');
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
  }, []);
  useEffect(() => {
    if (!ask || !mine) return;
    let live = true;
    const read = () => api.devices().then((r) => live && setPaired(r.devices.length > 0), () => live && setPaired(false));
    void read();
    window.addEventListener('marco:paired', read);
    return () => {
      live = false;
      window.removeEventListener('marco:paired', read);
    };
  }, [ask, mine]);

  const known = seen || paired !== null;
  const screen = seen || paired === true;
  const startedKey = lsKey('marco-admin.first-steps', me);
  const steps = firstSteps(saved, { screen, family: has('family') });
  // the card before this one was closed for good in this browser
  const closedBefore = !saved.admin?.firstSteps && lsGet(lsKey('marco-admin.welcome-done', me)) === '1';
  const shown = mine && !!dash && known && !closedBefore && showFirstSteps(saved, steps, { screen, started: lsGet(startedKey) === '1' });
  const screenPending = shown && steps.some((s) => s.id === 'screen' && !s.done);

  useEffect(() => {
    if (!shown) return;
    try {
      localStorage.setItem(startedKey, '1');
    } catch {
      /* private mode: the list shows until there is a calendar and a screen */
    }
  }, [shown]);
  useEffect(() => onScreenPending?.(screenPending), [screenPending]);
  if (!shown) return null;

  const skip = async (ids: FirstStepId[]) => {
    setBusy(true);
    try {
      await commit((d) => skipSteps(d, ids));
    } catch (e) {
      const m = (e as ApiError).message;
      toast(`${t('No se pudo guardar')}: ${m === 'network' ? t('servidor no disponible') : m}`, 'error');
    } finally {
      setBusy(false);
    }
  };
  const open: Record<FirstStepId, () => void> = {
    calendar: () => go('calendars'),
    screen: () => openPairDialog(),
    layout: () => go('layout'),
    family: () => go('family'),
  };
  const left = steps.filter((s) => !s.done);
  const n = steps.length - left.length;

  return (
    <section class="card steps" aria-labelledby="steps-h">
      <header class="steps__head">
        <div>
          <h2 id="steps-h">{t('Primeros pasos')}</h2>
          <p class="muted small">{t('{a} de {b} hechos. Todo se puede cambiar después.', { a: n, b: steps.length })}</p>
        </div>
        <button type="button" class="icon-btn" disabled={busy} onClick={() => void skip(left.map((s) => s.id))} title={t('Cerrar los primeros pasos')} aria-label={t('Cerrar los primeros pasos')}>
          <Icon name="x" size={16} />
        </button>
      </header>
      <div class="steps__bar" aria-hidden="true">
        <span style={{ transform: `scaleX(${n / steps.length})` }} />
      </div>
      <ol class="steps__list">
        {steps.map(({ id, done }) => {
          const s = STEP[id];
          return (
            <li key={id} class={`steps__item ${done ? 'is-done' : ''}`} data-step={id}>
              <span class="steps__mark">
                <Icon name={done ? 'check' : s.icon} size={16} />
              </span>
              <div class="steps__text">
                <strong>
                  {t(s.title)}
                  {done && <span class="sr-only"> ({t('hecho')})</span>}
                </strong>
                {!done && <span class="muted small">{t(s.desc)}</span>}
              </div>
              {!done && (
                <div class="steps__actions">
                  <Button size="sm" variant="ghost" disabled={busy} title={t('Omitir este paso')} aria-label={`${t('Omitir')}: ${t(s.title)}`} onClick={() => void skip([id])}>
                    {t('Omitir')}
                  </Button>
                  <Button size="sm" variant={id === left[0].id ? 'primary' : undefined} aria-label={`${t(s.action)}: ${t(s.title)}`} onClick={open[id]}>
                    {t(s.action)}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
