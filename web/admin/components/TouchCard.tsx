// "Pantalla táctil" (screen.touch and what hangs from it): one card on the screen's settings with everything people can
// do by touch, the household's PIN for it, and the question Marco asks when a screen that takes fingers has its touch
// off (the display's heartbeat says so: DisplayInfo.touch). What each switch does is in server/core/touchCore.js.
import { useEffect, useState } from 'preact/hooks';
import type { AppConfig, DisplayInfo, PinFor, StoredConfig, TouchMore, TouchPinInfo, TouchSwitch } from '../../shared/types';
import { api, ApiError } from '../api';
import { has } from '../caps';
import { t } from '../i18n';
import type { SectionProps } from '../sections/common';
import { confirmDialog, toast } from './feedback';
import { Icon } from './icons';
import { Button, Callout, Card, Field, Segmented, TextInput, ToggleRow } from './ui';

/** Touch on or off, with the other touch switches of the screen (#51); each can still be changed where it is. */
function setTouch(d: AppConfig, on: boolean): void {
  if (on) d.screen.touch = true;
  else for (const k of ['touch', 'touchBack', 'touchEdit', 'touchMore'] as const) delete d.screen[k];
  d.family.touch = on;
  if (d.canvas) d.canvas.touch = on;
}

export function TouchCard({ cfg, set, full, saved, screenId, go, commit }: Pick<SectionProps, 'cfg' | 'set' | 'full' | 'saved' | 'screenId' | 'go' | 'commit'>) {
  const s = cfg.screen;
  const more: TouchMore = s.touchMore ?? {};
  const found = useTouchFound(saved).find((x) => x.id === screenId);
  const upd = (fn: (m: TouchMore) => void) => set((d) => {
    const m: TouchMore = { ...(d.screen.touchMore ?? {}) };
    fn(m);
    if (Object.keys(m).length) d.screen.touchMore = m;
    else delete d.screen.touchMore;
  });
  const row = (k: TouchSwitch, label: string, hint: string, disabled = false) => (
    <ToggleRow label={label} hint={hint} disabled={disabled} checked={more[k] === true && !disabled} onChange={(v) => upd((m) => { if (v) m[k] = true; else { delete m[k]; if (k === 'menu') delete m.screens; } })} />
  );
  const others = full.screens.filter((x) => x.id !== screenId);
  const on = s.touch === true;
  const acts = has('touchActions');
  return (
    <Card id="scr-touch" scope="screen" title={t('Pantalla táctil')} icon="target" desc={t('Lo que se puede hacer tocando esta pantalla.')}>
      {found && !on && <TouchAsk names={[found.name]} onYes={() => set((d) => setTouch(d, true))} onNo={() => void dismiss(commit, [screenId])} />}
      <ToggleRow
        label={t('Responde al tocarla')}
        hint={t('Eventos y listas, el tiempo, las noticias y las fotos se abren al tocarlos; se marcan rutinas y tareas y funcionan los botones de una pantalla Personalizada.')}
        checked={on}
        onChange={(v) => set((d) => setTouch(d, v))}
      />
      {on && (
        <>
          <Field label={t('Volver solo tras')} hint={t('Sin tocar durante ese tiempo, se cierra lo abierto y todo vuelve a hoy y al principio de las listas.')}>
            <Segmented
              full
              value={String(s.touchBack ?? 2)}
              options={['1', '2', '5', '10'].map((m) => ({ value: m, label: `${m} min` }))}
              onChange={(v) => set((d) => {
                const m = Number(v);
                if (m === 1 || m === 5 || m === 10) d.screen.touchBack = m;
                else delete d.screen.touchBack;
              })}
            />
          </Field>
          {has('calendarWrite') && (
            <ToggleRow
              label={t('Añadir y cambiar eventos')}
              hint={t('Al tocar un día se puede añadir un evento, y al tocar un evento se puede cambiar o eliminar. Vale para los eventos locales y para los calendarios en los que Marco puede escribir (se activa en cada uno, en Calendarios).')}
              checked={s.touchEdit === true}
              onChange={(v) => set((d) => { if (v) d.screen.touchEdit = true; else delete d.screen.touchEdit; })}
            />
          )}
          {acts && (
            <>
              {has('calendarWrite') && row('hold', t('Mantener pulsado y arrastrar'), t('Mantén pulsado un evento para llevarlo a otro día u otra hora, o un hueco vacío para añadir uno ahí. Necesita «Añadir y cambiar eventos».'), s.touchEdit !== true)}
              {row('swipeCalendar', t('Pasar el calendario con el dedo'), t('De lado se pasa al mes, la semana o los días siguientes. En un carrusel que también se pasa con el dedo, el calendario se queda el gesto que empieza encima de él; fuera de él, cambia de pantalla.'))}
              {row('swipePhotos', t('Pasar las fotos con el dedo'), t('En Marco de fotos y en la tarjeta Fotos: la siguiente y la anterior.'))}
              {row('menu', t('Menú rápido'), t('Desliza hacia abajo desde el borde de arriba: brillo, volumen, modo noche, modo privado, pantalla en negro y otras pantallas. Solo cambia esta pantalla.'))}
              {more.menu && others.length > 0 && (
                <Field label={t('Pantallas del menú rápido')} hint={t('Además de las de su carrusel. Desde esta pantalla se podrá ver lo que muestran.')}>
                  <div class="home-pick">
                    {others.map((x) => {
                      const has1 = more.screens?.includes(x.id) ?? false;
                      return (
                        <label class={`gcal ${has1 ? 'is-on' : ''}`}>
                          <input type="checkbox" checked={has1} onChange={() => upd((m) => {
                            const list = has1 ? (m.screens ?? []).filter((y) => y !== x.id) : [...(m.screens ?? []), x.id];
                            if (list.length) m.screens = list;
                            else delete m.screens;
                          })} />
                          <span class="check-box"><Icon name="check" size={12} /></span>
                          <span class="gcal__name">{x.name}</span>
                        </label>
                      );
                    })}
                  </div>
                </Field>
              )}
              {has('family') && row('meals', t('Cambiar el menú de la semana'), t('Toca una comida para escribir otra o elegir un plato de otras semanas. Las que vienen de Mealie se cambian en Mealie.'))}
              {row('undo', t('Deshacer al marcar y canjear'), t('Un botón durante 6 segundos después de marcar algo o canjear un premio. Al mover o borrar un evento y al cambiar una comida sale siempre.'))}
            </>
          )}
        </>
      )}
      {has('timers') && (
        <ToggleRow
          label={t('Temporizadores de cocina')}
          hint={t(on ? 'Los temporizadores de casa se ven en una esquina y suenan aquí al acabar. Se ponen desde el menú rápido, la tarjeta Temporizadores o el móvil.' : 'Los temporizadores de casa se ven en una esquina y suenan aquí al acabar. Sin tocar la pantalla se ponen y se paran desde el móvil u otra pantalla.')}
          checked={s.timers === true}
          onChange={(v) => set((d) => { if (v) d.screen.timers = true; else delete d.screen.timers; })}
        />
      )}
      {on && (
        <p class="muted small">
          {t('También se toca en:')}{' '}
          {has('family') && <><button type="button" class="link-btn" onClick={() => go('family/fam-screen')}>{t('Familia')}</button>{' · '}</>}
          {has('carousels') && <><button type="button" class="link-btn" onClick={() => go('carousels')}>{t('Carruseles')}</button>{' · '}</>}
          <button type="button" class="link-btn" onClick={() => go('layout')}>{t('Diseño')}</button>
        </p>
      )}
    </Card>
  );
}

/** The PIN of the house: set here, checked by the server (server/touchPin.js), asked for on touch screens only. */
export function PinCard({ cfg, set, full }: Pick<SectionProps, 'cfg' | 'set' | 'full'>) {
  const [info, setInfo] = useState<TouchPinInfo | null>(null);
  const [pin, setPin] = useState('');
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = () => api.touchPin().then(setInfo, () => undefined);
  useEffect(() => void load(), []);
  // nothing to protect until a screen of the house takes touches
  if (!full.screens.some((x) => x.screen.touch)) return null;
  const list = cfg.security?.pinFor ?? [];
  const run = async (fn: () => Promise<TouchPinInfo>, done: string) => {
    setBusy(true);
    try {
      setInfo(await fn());
      setPin('');
      setEdit(false);
      toast(done, 'ok');
    } catch (e) {
      toast(e instanceof ApiError && e.status === 400 ? t('El PIN tiene de 4 a 6 cifras.') : (e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const rows: [PinFor, string, string, boolean][] = [
    ['events', t('Cambiar o eliminar eventos'), t('También al arrastrarlos. Añadir uno nuevo no lo pide.'), has('calendarWrite')],
    ['redeem', t('Canjear premios'), '', has('family')],
    ['ha', t('Controles de Home Assistant'), '', has('homeassistant')],
    ['private', t('Salir del modo privado'), t('Sin PIN, cualquiera que toque la pantalla puede quitarlo desde el menú rápido.'), has('privacy') && has('touchActions')],
    ['menu', t('Menú rápido'), '', has('touchActions')],
  ];
  const ok = /^\d{4,6}$/.test(pin);
  return (
    <Card id="scr-pin" scope="global" title={t('PIN de las pantallas táctiles')} icon="lock" desc={t('Un número para lo que no quieras que toque cualquiera. Después de escribirlo, esa pantalla queda abierta 5 minutos.')}>
      {info && (info.set && !edit ? (
        <div class="btn-row">
          <span><Icon name="check" size={16} /> {t('Hay un PIN de {n} cifras.', { n: info.length ?? 0 })}</span>
          <Button size="sm" onClick={() => setEdit(true)}>{t('Cambiar')}</Button>
          <Button
            size="sm"
            variant="ghost"
            loading={busy}
            onClick={async () => {
              if (await confirmDialog({ title: t('Quitar el PIN'), body: t('Las pantallas dejarán de pedirlo.'), confirm: t('Quitar'), danger: true })) void run(() => api.removeTouchPin(), t('PIN quitado'));
            }}
          >
            {t('Quitar')}
          </Button>
        </div>
      ) : (
        <form class="btn-row" onSubmit={(e) => { e.preventDefault(); if (ok) void run(() => api.setTouchPin(pin), t('PIN guardado')); }}>
          <TextInput type="password" inputMode="numeric" autocomplete="off" maxLength={6} value={pin} placeholder={t('De 4 a 6 cifras')} aria-label={t('PIN de las pantallas táctiles')} onValue={(v) => setPin(v.replace(/\D/g, ''))} />
          <Button variant="primary" type="submit" disabled={!ok} loading={busy}>{t('Guardar PIN')}</Button>
          {edit && <Button variant="ghost" onClick={() => { setEdit(false); setPin(''); }}>{t('Cancelar')}</Button>}
        </form>
      ))}
      {rows.filter((r) => r[3]).map(([k, label, hint]) => (
        <ToggleRow
          label={label}
          hint={hint || undefined}
          disabled={!info?.set}
          checked={!!info?.set && list.includes(k)}
          onChange={(v) => set((d) => {
            const next = v ? [...(d.security.pinFor ?? []), k] : (d.security.pinFor ?? []).filter((x) => x !== k);
            if (next.length) d.security.pinFor = next;
            else delete d.security.pinFor;
          })}
        />
      ))}
      {info?.set && !list.length && <Callout>{t('Elige arriba qué pide el PIN: ahora mismo, nada.')}</Callout>}
    </Card>
  );
}

// ------------------------------------------------------------------------------------------ "turn touch on?"

/** The screens whose display says it has a touch panel (or was touched) while their touch is off, not dismissed. */
export function touchFound(cfg: StoredConfig, displays: DisplayInfo[]): { id: string; name: string }[] {
  const ids = new Set<string>();
  for (const d of displays) {
    if (!d.touch || !(d.touch.used || d.touch.points > 0)) continue;
    const car = cfg.carousels?.items.find((c) => c.id === d.screenId);
    for (const id of car ? car.steps.map((x) => x.screenId) : [d.screenId]) ids.add(id);
  }
  const no = cfg.admin?.noTouchAsk ?? [];
  return cfg.screens.filter((s) => ids.has(s.id) && !s.screen.touch && !no.includes(s.id)).map((s) => ({ id: s.id, name: s.name }));
}

function useTouchFound(saved: StoredConfig): { id: string; name: string }[] {
  const [list, setList] = useState<DisplayInfo[]>([]);
  const any = has('touchActions') && saved.screens.some((s) => !s.screen.touch);
  useEffect(() => {
    if (!any) return;
    let alive = true;
    api.displays().then((r) => { if (alive) setList(r.displays); }, () => undefined);
    return () => { alive = false; };
  }, [any, saved.revision]);
  return any ? touchFound(saved, list) : [];
}

const dismiss = (commit: SectionProps['commit'], ids: string[]) =>
  commit((d) => { d.admin = { ...(d.admin ?? {}), noTouchAsk: [...new Set([...(d.admin?.noTouchAsk ?? []), ...ids])] }; }).catch((e: ApiError) => toast(e.message, 'error'));

function TouchAsk({ names, onYes, onNo }: { names: string[]; onYes: () => void; onNo: () => void }) {
  return (
    <div class="touch-ask callout callout--info">
      <span>{names.length === 1 ? t('{screen} es una pantalla táctil. ¿Quieres que responda al tocarla?', { screen: names[0] }) : t('Estas pantallas son táctiles: {screens}. ¿Quieres que respondan al tocarlas?', { screens: names.join(', ') })}</span>
      <Button size="sm" variant="primary" onClick={onYes}>{t('Activar')}</Button>
      <Button size="sm" variant="ghost" onClick={onNo}>{t('No preguntar más')}</Button>
    </div>
  );
}

/** The question on Home: saved at once. */
export function TouchAskHome({ saved, commit }: Pick<SectionProps, 'saved' | 'commit'>) {
  const found = useTouchFound(saved);
  if (!found.length) return null;
  const ids = found.map((x) => x.id);
  const yes = () => commit((d) => {
    for (const s of d.screens) {
      if (!ids.includes(s.id)) continue;
      s.screen.touch = true;
      s.family.touch = true;
      if (s.canvas) s.canvas.touch = true;
    }
  }).then(() => toast(t('Listo: ya responde al tocarla. Lo demás está en Ajustes de la pantalla.'), 'ok'), (e: ApiError) => toast(e.message, 'error'));
  return <TouchAsk names={found.map((x) => x.name)} onYes={() => void yes()} onNo={() => void dismiss(commit, ids)} />;
}
