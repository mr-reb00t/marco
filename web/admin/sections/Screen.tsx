import { useState } from 'preact/hooks';
import { api, ApiError } from '../api';
import { toast } from '../components/feedback';
import { GoogleG, Icon } from '../components/icons';
import { PrivateLinkCard } from '../components/DisplayAccess';
import { Button, Callout, Card, Chips, Field, PageHeader, Segmented, Select, Slider, Textarea, TextInput, ToggleRow } from '../components/ui';
import { LANG_NAMES, LANGS } from '../../shared/i18n';
import { has, limit, offers } from '../caps';
import { locale, nScreens, t } from '../i18n';
import { withPollNote } from '../liveNote';
import { cssBytes, EMAIL_RE } from '../util';
import { MIN_PASSWORD, passwordProblem } from '../../shared/password';
import type { SectionProps } from './common';
import { PrivacyCard } from './Privacy';
import { TwoFactorCard } from '../components/TwoFactor';
import { MonthDay } from './BackgroundRules';
import { EinkCard } from './Eink';
import type { CareShift, CareSweepMode, DecorMode, NightAction as NightActionKind, ScreenCare, ScreenOverlay } from '../../shared/types';
import { CARE_DEFAULTS, CARE_SWEEP_HOURS } from '../../../server/core/careCore.js';
import { defaultSeasons, OVERLAY_MAX, OVERLAY_NAME_MAX, OVERLAYS_MAX, SEASONS } from '../../../server/core/decorCore.js';

const kb = (n: number) => (Math.round((n / 1024) * 10) / 10).toLocaleString(locale());

export function ScreenSection(props: SectionProps) {
  const { cfg, set, errors, screenId, saved, go } = props;
  const s = cfg.screen;
  const cssMax = limit('customCssBytes');
  const nm = s.nightMode;
  return (
    <>
      <PageHeader scope="screen" title={t('Ajustes de la pantalla')} desc={t('Nombre, idioma, apariencia y modo noche de la pantalla.')} />
      <Card id="scr-general" scope="screen" title={t('General')} icon="monitor">
        <div class="grid grid--2">
          <Field label={t('Nombre de la pantalla')} error={errors['screen.name']}>
            <TextInput value={s.name} error={!!errors['screen.name']} onValue={(v) => set((d) => void (d.screen.name = v))} />
          </Field>
          <Field label={t('Idioma de la pantalla')}>
            <Select
              value={s.language}
              options={LANGS.map((l) => ({ value: l, label: LANG_NAMES[l] }))}
              onChange={(v) => set((d) => void (d.screen.language = v))}
            />
          </Field>
          <Field label={t('Orientación')}>
            <Segmented
              full
              value={s.orientation}
              options={[
                { value: 'auto', label: t('Auto') },
                { value: 'landscape', label: t('Horizontal') },
                { value: 'portrait', label: t('Vertical') },
              ]}
              onChange={(v) => set((d) => void (d.screen.orientation = v))}
            />
          </Field>
          <Field label={t('Tamaño de letra')} error={errors['screen.fontScale']}>
            <Slider value={s.fontScale} min={0.7} max={1.6} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((d) => void (d.screen.fontScale = v))} />
          </Field>
        </div>
        {/* #51: stored only when on (configs without it stay as they are) */}
        <ToggleRow
          label={t('Pantalla táctil')}
          hint={t('Todo lo de esta pantalla responde al tocarlo: eventos y listas, el tiempo, las noticias y las fotos, marcar rutinas y tareas, y los botones y controles de una pantalla Personalizada. Los controles se pueden apagar luego en su sección.')}
          checked={s.touch === true}
          onChange={(v) => set((d) => {
            // one switch (#51): it turns the screen's other touch switches on or off with it (marking routines,
            // chores and to-dos; the Custom screen's controls); each can still be changed in its own section
            if (v) d.screen.touch = true;
            else {
              delete d.screen.touch;
              delete d.screen.touchBack;
              delete d.screen.touchEdit;
            }
            d.family.touch = v;
            if (d.canvas) d.canvas.touch = v;
          })}
        />
        {s.touch === true && has('calendarWrite') && (
          <ToggleRow
            label={t('Añadir y cambiar eventos')}
            hint={t('Al tocar un día se puede añadir un evento, y al tocar un evento se puede cambiar o eliminar. Vale para los eventos locales y para los calendarios en los que Marco puede escribir (se activa en cada uno, en Calendarios).')}
            checked={s.touchEdit === true}
            onChange={(v) => set((d) => { if (v) d.screen.touchEdit = true; else delete d.screen.touchEdit; })}
          />
        )}
        {s.touch === true && (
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
        )}
      </Card>
      <PrivateLinkCard screenId={screenId} saved={saved} mode={saved.security?.displayAccess ?? 'open'} go={go} />
      <Card id="scr-night" scope="screen" title={t('Modo noche')} icon="moon" desc={t('Atenúa la pantalla, muestra la vista de mesilla o la deja en negro durante la noche.')}>
        <ToggleRow label={t('Activar modo noche')} checked={nm.enabled} onChange={(v) => set((d) => void (d.screen.nightMode.enabled = v))} />
        <div class={`grid grid--2 ${nm.enabled ? '' : 'is-disabled'}`}>
          <Field label={t('Desde')} error={errors['screen.nightMode.from']}>
            <input class={`input ${errors['screen.nightMode.from'] ? 'is-invalid' : ''}`} type="time" value={nm.from} onInput={(e) => set((d) => void (d.screen.nightMode.from = e.currentTarget.value))} />
          </Field>
          <Field label={t('Hasta')} error={errors['screen.nightMode.to']}>
            <input class={`input ${errors['screen.nightMode.to'] ? 'is-invalid' : ''}`} type="time" value={nm.to} onInput={(e) => set((d) => void (d.screen.nightMode.to = e.currentTarget.value))} />
          </Field>
        </div>
        <NightAction cfg={cfg} set={set} />
      </Card>
      <CareCard cfg={cfg} set={set} errors={errors} screenId={screenId} />
      {has('privacy') && <PrivacyCard cfg={cfg} set={set} errors={errors} go={go} />}
      <DecorationCard cfg={cfg} set={set} errors={errors} />
      {has('eink') && <EinkCard {...props} />}
      {has('htmlOverlay') && <OverlayCard cfg={cfg} set={set} errors={errors} />}
      {has('customCss') && (
        <Card id="scr-css" scope="screen" title={t('CSS personalizado')} icon="wand" desc={t('Para usuarios avanzados: se inyecta en la pantalla.')}>
          <Field error={errors['screen.customCss']} hint={cssMax != null ? t('{used} de {max} KB', { used: kb(cssBytes(s.customCss)), max: kb(cssMax) }) : undefined}>
            <Textarea mono rows={6} value={s.customCss} placeholder={'.clock { letter-spacing: -0.02em; }'} onValue={(v) => set((d) => void (d.screen.customCss = v))} />
          </Field>
        </Card>
      )}
    </>
  );
}

/** How long the refresh sweep may last, in the card's list (a stored value outside it is added). */
const SWEEP_SECONDS = [10, 30, 60, 120, 300];

/**
 * "Cuidado de la pantalla" (screen.care, server/core/careCore.js): against image retention on screens that are on all
 * day. Every part is off by default and only the parts that are on are stored (no `care` at all when none is).
 */
function CareCard({ cfg, set, errors, screenId }: Pick<SectionProps, 'cfg' | 'set' | 'errors' | 'screenId'>) {
  const c: ScreenCare = cfg.screen.care ?? {};
  const [trying, setTrying] = useState(false);
  const upd = (fn: (x: ScreenCare) => void) => set((d) => {
    const x: ScreenCare = { ...(d.screen.care ?? {}) };
    fn(x);
    if (Object.keys(x).length) d.screen.care = x;
    else delete d.screen.care;
  });
  // the setters below only run while the sweep is on, so its mode is never 'off' there
  const sweep = { ...CARE_DEFAULTS.sweep, ...c.sweep } as NonNullable<ScreenCare['sweep']>;
  const sweepMode: CareSweepMode = c.sweep?.mode ?? 'off';
  const black = { ...CARE_DEFAULTS.blackout, ...c.blackout };
  const secOpts = [...new Set([...SWEEP_SECONDS, sweep.seconds])].sort((a, b) => a - b);
  const err = (k: string) => errors[`screen.care.${k}`];
  const tryNow = async () => {
    setTrying(true);
    try {
      const r = await api.displayCommand({ action: 'sweep', screens: [screenId], seconds: sweep.seconds });
      const msg = `${t('Barrido de refresco')} · ${nScreens(r.delivered)}`;
      toast(r.delivered ? withPollNote(msg) : msg, r.delivered ? 'ok' : 'info');
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setTrying(false);
    }
  };
  return (
    <Card id="scr-care" scope="screen" title={t('Cuidado de la pantalla')} icon="shield" desc={t('Para pantallas encendidas todo el día: ayuda a evitar que la imagen se quede marcada (y quemaduras en pantallas OLED).')}>
      <Field label={t('Mover la imagen')} hint={t('Cada 3 minutos todo se mueve unos píxeles, despacio, sin cambiar nada de sitio.')} error={err('shift')}>
        <Segmented
          full
          value={(c.shift ?? 'off') as CareShift}
          options={[
            { value: 'off' as CareShift, label: t('No') },
            { value: 'soft' as CareShift, label: t('Suave') },
            { value: 'normal' as CareShift, label: t('Normal') },
            { value: 'strong' as CareShift, label: t('Fuerte') },
          ]}
          onChange={(v) => upd((x) => {
            if (v === 'off') delete x.shift;
            else x.shift = v;
          })}
        />
      </Field>
      <Field label={t('Barrido de refresco')} hint={t('Colores lisos que cambian despacio por toda la pantalla durante unos segundos, sin destellos. No interrumpe un aviso ni el timbre, y en una pantalla táctil se para con un toque.')}>
        <Segmented
          full
          value={sweepMode}
          options={[
            { value: 'off' as CareSweepMode, label: t('No') },
            { value: 'daily' as CareSweepMode, label: t('Cada día') },
            { value: 'every' as CareSweepMode, label: t('Cada pocas horas') },
          ]}
          onChange={(v) => upd((x) => {
            if (v === 'off') delete x.sweep;
            else x.sweep = { ...sweep, mode: v };
          })}
        />
      </Field>
      {sweepMode !== 'off' && (
        <div class="grid grid--2">
          {sweepMode === 'daily' ? (
            <Field label={t('A las')} error={err('sweep.at')}>
              <input class={`input ${err('sweep.at') ? 'is-invalid' : ''}`} type="time" value={sweep.at} onInput={(e) => {
                const at = e.currentTarget.value;
                upd((x) => void (x.sweep = { ...sweep, at }));
              }} />
            </Field>
          ) : (
            <Field label={t('Cada')} error={err('sweep.hours')}>
              <Segmented
                full
                value={String(sweep.hours)}
                options={CARE_SWEEP_HOURS.map((h) => ({ value: String(h), label: `${h} h` }))}
                onChange={(v) => upd((x) => void (x.sweep = { ...sweep, hours: Number(v) as 2 | 4 | 6 | 12 }))}
              />
            </Field>
          )}
          <Field label={t('Duración')} error={err('sweep.seconds')}>
            <Select
              value={String(sweep.seconds)}
              options={secOpts.map((n) => ({ value: String(n), label: n < 60 ? t('{n} s', { n }) : t('{n} min', { n: Math.round((n / 60) * 10) / 10 }) }))}
              onChange={(v) => upd((x) => void (x.sweep = { ...sweep, seconds: Number(v) }))}
            />
          </Field>
        </div>
      )}
      {has('displayCommands') && (
        <div class="btn-row">
          <Button size="sm" icon="play" loading={trying} onClick={tryNow}>
            {t('Probar ahora')}
          </Button>
        </div>
      )}
      <ToggleRow
        label={t('En negro por la noche')}
        hint={t('La pantalla se queda totalmente negra entre esas horas, gastando lo mínimo. Si el modo noche coincide, manda el negro. En una pantalla táctil, un toque la enciende durante el tiempo de «Volver solo tras».')}
        checked={black.on}
        onChange={(v) => upd((x) => {
          if (v) x.blackout = { on: true, from: black.from, to: black.to };
          else delete x.blackout;
        })}
      />
      {black.on && (
        <div class="grid grid--2">
          <Field label={t('Desde')} error={err('blackout.from')}>
            <input class={`input ${err('blackout.from') ? 'is-invalid' : ''}`} type="time" value={black.from} onInput={(e) => {
              const from = e.currentTarget.value;
              upd((x) => void (x.blackout = { on: true, from, to: black.to }));
            }} />
          </Field>
          <Field label={t('Hasta')} error={err('blackout.to')}>
            <input class={`input ${err('blackout.to') ? 'is-invalid' : ''}`} type="time" value={black.to} onInput={(e) => {
              const to = e.currentTarget.value;
              upd((x) => void (x.blackout = { on: true, from: black.from, to }));
            }} />
          </Field>
        </div>
      )}
      <ToggleRow
        label={t('Atenuar las partes fijas')}
        hint={t('Baja un poco el brillo de los relojes grandes, las líneas del calendario y los bordes de las tarjetas, que nunca cambian de sitio.')}
        checked={c.dimStatic === true}
        onChange={(v) => upd((x) => {
          if (v) x.dimStatic = true;
          else delete x.dimStatic;
        })}
      />
    </Card>
  );
}

const SEASON_ROWS = [
  ['christmas', 'Navidad'],
  ['halloween', 'Halloween'],
  ['newyear', 'Año Nuevo'],
] as const;

/** "Decoración de temporada" (#24): Marco's own lights, snow and confetti, by the date or always one of them. */
/**
 * What night mode does on this screen (#38): dim it, show the bedside view, or turn it black. One brightness serves
 * the three (nightMode.dim), so its slider says what it is the brightness of.
 */
function NightAction({ cfg, set }: Pick<SectionProps, 'cfg' | 'set'>) {
  const nm = cfg.screen.nightMode;
  const action: NightActionKind = nm.action ?? 'dim';
  const wake = nm.wake !== false;
  const view = nm.view === 'weeks' ? `weeks${nm.weeks ?? 2}` : nm.view ?? 'clock';
  // the bedside view as one choice: the clock, the agenda, or 1 to 4 weeks (nightMode.view + weeks)
  const viewOpts = [
    { value: 'clock', label: t('Reloj') },
    { value: 'agenda', label: t('Agenda') },
    { value: 'weeks1', label: t('Una semana') },
    { value: 'weeks2', label: t('Dos semanas') },
    { value: 'weeks3', label: t('Tres semanas') },
    { value: 'weeks4', label: t('Cuatro semanas') },
  ];
  const dimLabel = action === 'bedside' ? t('Brillo de la vista de mesilla') : action === 'black' ? t('Brillo de los avisos') : t('Brillo nocturno');
  return (
    <div class={nm.enabled ? '' : 'is-disabled'}>
      <Field label={t('Durante el modo noche')}>
        <Segmented
          full
          value={action}
          options={[
            { value: 'dim' as NightActionKind, label: t('Atenuar') },
            { value: 'bedside' as NightActionKind, label: t('Vista de mesilla') },
            { value: 'black' as NightActionKind, label: t('En negro') },
          ]}
          onChange={(v) => set((d) => void (d.screen.nightMode.action = v))}
        />
      </Field>
      {action === 'black' && (
        <ToggleRow
          label={has('doorbell') ? t('Despertar con el timbre y los avisos') : t('Despertar con los avisos')}
          hint={t('La pantalla sigue en negro y solo enseña el timbre o el aviso mientras dura, con poco brillo.')}
          checked={wake}
          onChange={(v) => set((d) => void (d.screen.nightMode.wake = v))}
        />
      )}
      <div class="grid grid--2">
        {action === 'bedside' && (
          <Field label={t('Vista de mesilla')} hint={cfg.calendar.enabled ? undefined : t('El calendario está apagado en esta pantalla: se verá el reloj.')}>
            <Select
              value={view}
              options={viewOpts}
              onChange={(v) => set((d) => {
                const m = /^weeks([1-4])$/.exec(v);
                d.screen.nightMode.view = m ? 'weeks' : v === 'agenda' ? 'agenda' : 'clock';
                if (m) d.screen.nightMode.weeks = Number(m[1]);
              })}
            />
          </Field>
        )}
        {!(action === 'black' && !wake) && (
          <Field label={dimLabel}>
            <Slider value={nm.dim} min={0.05} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set((d) => void (d.screen.nightMode.dim = v))} />
          </Field>
        )}
      </div>
    </div>
  );
}

function DecorationCard({ cfg, set, errors }: Pick<SectionProps, 'cfg' | 'set' | 'errors'>) {
  const dec = cfg.screen.decoration ?? { mode: 'none' as DecorMode, snow: true };
  const seasons = { ...defaultSeasons(), ...dec.seasons };
  const upd = (patch: Partial<typeof dec>) => set((d) => void (d.screen.decoration = { ...dec, seasons, ...patch }));
  const err = Object.entries(errors).find(([k]) => k.startsWith('screen.decoration'))?.[1];
  const changed = SEASON_ROWS.some(([k]) => seasons[k].from !== SEASONS[k][0] || seasons[k].to !== SEASONS[k][1]);
  return (
    <Card id="scr-decor" scope="screen" title={t('Decoración de temporada')} icon="sparkles" desc={t('Luces, nieve o confeti que dibuja Marco, sin código. Se quedan en el borde de arriba y no tapan nada importante.')}>
      <Field label={t('Decoración')} error={err}>
        <Select
          value={dec.mode}
          options={[
            { value: 'none' as DecorMode, label: t('Ninguna') },
            { value: 'auto' as DecorMode, label: t('Automática (según la fecha)') },
            { value: 'christmas' as DecorMode, label: t('Navidad') },
            { value: 'halloween' as DecorMode, label: t('Halloween') },
            { value: 'newyear' as DecorMode, label: t('Año Nuevo') },
          ]}
          onChange={(v) => upd({ mode: v })}
        />
      </Field>
      {dec.mode === 'auto' && (
        <Field label={t('Fechas de cada una')} hint={t('Cada año, los dos días incluidos. Si dos coinciden, gana Año Nuevo, luego Navidad y luego Halloween.')}>
          <div class="decor-seasons">
            {SEASON_ROWS.map(([k, label]) => (
              <div key={k} class="bg-rule__line">
                <span class="decor-seasons__name">{t(label)}</span>
                <span class="muted small">{t('Desde')}</span>
                <MonthDay value={seasons[k].from} onChange={(v) => upd({ seasons: { ...seasons, [k]: { ...seasons[k], from: v } } })} />
                <span class="muted small">{t('Hasta')}</span>
                <MonthDay value={seasons[k].to} onChange={(v) => upd({ seasons: { ...seasons, [k]: { ...seasons[k], to: v } } })} />
              </div>
            ))}
            {changed && (
              <div>
                <Button size="sm" variant="ghost" icon="undo" onClick={() => upd({ seasons: defaultSeasons() })}>
                  {t('Volver a las fechas de siempre')}
                </Button>
              </div>
            )}
          </div>
        </Field>
      )}
      {(dec.mode === 'auto' || dec.mode === 'christmas') && (
        <ToggleRow label={t('Nieve')} hint={t('Unos pocos copos que caen despacio, con las luces de Navidad.')} checked={dec.snow} onChange={(v) => upd({ snow: v })} />
      )}
      {dec.mode !== 'none' && <p class="muted small">{t('En modo ligero, en Ahorro o con menos movimiento, las luces se quedan quietas y no hay nieve ni confeti.')}</p>}
    </Card>
  );
}

/** "HTML sobre la pantalla" (#24): up to 4 of the owner's HTML over the whole screen, each in a frame that runs no
 *  scripts and on its own dates. */
function OverlayCard({ cfg, set, errors }: Pick<SectionProps, 'cfg' | 'set' | 'errors'>) {
  const list = cfg.screen.overlays ?? [];
  const max = limit('htmlOverlayBytes');
  const used = list.reduce((n, o) => n + cssBytes(o.html), 0);
  const upd = (i: number, patch: Partial<ScreenOverlay>) => set((d) => void (d.screen.overlays = list.map((o, j) => (j === i ? { ...o, ...patch } : o))));
  const errOf = (i: number) => Object.entries(errors).find(([k]) => k.startsWith(`screen.overlays[${i}]`))?.[1];
  return (
    <Card id="scr-overlay" scope="screen" title={t('HTML sobre la pantalla')} icon="code" desc={t('Tu propio HTML y CSS, dibujado encima de toda la pantalla (por ejemplo, unas luces en diciembre).')}>
      <p class="muted small">
        {t('Puedes tener hasta {n}, cada uno con sus fechas; los que coinciden se ven a la vez. Los scripts no se ejecutan y solo se cargan imágenes https o data:. No reciben toques: la pantalla sigue funcionando debajo.', { n: OVERLAYS_MAX })}
        {max != null && <> {t('{used} de {max} KB entre todos.', { used: kb(used), max: kb(max) })}</>}
      </p>
      {errors['screen.overlays'] && <p class="field__error">{errors['screen.overlays']}</p>}
      {list.map((ov, i) => {
        const w = ov.when;
        return (
          <div key={i} class="overlay-item">
            <div class="overlay-item__head">
              <TextInput value={ov.name ?? ''} maxLength={OVERLAY_NAME_MAX} placeholder={t('Nombre, p. ej. Luces de Navidad')} onValue={(v) => upd(i, { name: v })} />
              <Button size="sm" variant="ghost" icon="trash" iconOnly aria-label={t('Quitar')} title={t('Quitar')} onClick={() => set((d) => void (d.screen.overlays = list.filter((_, j) => j !== i)))} />
            </div>
            <Field error={errOf(i)} hint={max == null ? t('{used} de {max} caracteres', { used: ov.html.length.toLocaleString(locale()), max: OVERLAY_MAX.toLocaleString(locale()) }) : undefined}>
              <Textarea mono rows={7} maxLength={OVERLAY_MAX} value={ov.html} placeholder={'<style>.strand { position: fixed; top: 0; }</style>\n<div class="strand">…</div>'} onValue={(v) => upd(i, { html: v })} />
            </Field>
            <Field label={t('Cuándo')}>
              <Segmented
                value={w.type}
                options={[
                  { value: 'always' as const, label: t('Siempre') },
                  { value: 'range' as const, label: t('Cada año entre dos fechas') },
                ]}
                onChange={(v) => upd(i, { when: v === 'range' ? { type: 'range', from: '12-01', to: '01-06' } : { type: 'always' } })}
              />
            </Field>
            {w.type === 'range' && (
              <div class="bg-rule__line">
                <span class="muted small">{t('Desde')}</span>
                <MonthDay value={w.from} onChange={(v) => upd(i, { when: { ...w, from: v } })} />
                <span class="muted small">{t('Hasta')}</span>
                <MonthDay value={w.to} onChange={(v) => upd(i, { when: { ...w, to: v } })} />
              </div>
            )}
          </div>
        );
      })}
      <div>
        <Button size="sm" variant="primary" icon="plus" disabled={list.length >= OVERLAYS_MAX} onClick={() => set((d) => void (d.screen.overlays = [...list, { name: '', html: '', when: { type: 'always' } }]))}>
          {list.length ? t('Añadir otro HTML') : t('Añadir HTML')}
        </Button>
      </div>
    </Card>
  );
}

export function SecuritySection({ cfg, set, errors, me, saved, go }: SectionProps) {
  const a = cfg.auth;
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [rep, setRep] = useState('');
  const [busy, setBusy] = useState(false);
  const problem = next ? passwordProblem(next) : null;
  const problemText = problem === 'too_short' ? t('Mínimo {n} caracteres', { n: MIN_PASSWORD }) : problem === 'too_common' ? t('Demasiado común o sencilla') : problem === 'too_long' ? t('Máximo 200 caracteres') : '';
  const pwErr = problemText || (rep && rep !== next ? t('Las contraseñas no coinciden') : '');
  const change = async (e: Event) => {
    e.preventDefault();
    if (pwErr || !next || (!cur && !me.ingress)) return;
    setBusy(true);
    try {
      await api.changePassword(cur, next);
      toast(t('Contraseña actualizada'));
      if (me.mustChangePassword || (me.ingress && !me.passwordSet)) location.reload();
      setCur('');
      setNext('');
      setRep('');
    } catch (err) {
      const ae = err as ApiError;
      const code = (ae.body as any)?.code as string | undefined;
      toast(ae.status === 400 && code ? (code === 'too_common' ? t('Demasiado común o sencilla') : t('Mínimo {n} caracteres', { n: MIN_PASSWORD })) : [400, 401, 403].includes(ae.status) ? t('La contraseña actual no es correcta') : ae.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const emailErr = Object.keys(errors).find((k) => k.startsWith('auth.allowedGoogleEmails'));
  const pwOn = has('passwordLogin');
  const googleOn = offers('googleLogin');
  return (
    <>
      <PageHeader title={t('Seguridad')} desc={t('Quién puede entrar en este panel.')} />
      {me.user && (
        <Card>
          <div class="who">
            {me.user.picture ? <img class="avatar avatar--lg" src={me.user.picture} alt="" referrerpolicy="no-referrer" /> : <span class="avatar avatar--lg avatar--letter">{(me.user.name || me.user.email || 'A')[0].toUpperCase()}</span>}
            <div>
              <strong>{me.user.name || me.user.email}</strong>
              <div class="muted small">
                {me.user.method === 'ingress' ? '' : `${me.user.email} · `}
                {me.user.method === 'google' ? t('sesión con Google') : me.user.method === 'account' ? t('sesión con tu cuenta') : me.user.method === 'ingress' ? t('sesión de Home Assistant') : t('sesión con contraseña')}
              </div>
            </div>
          </div>
        </Card>
      )}
      {has('openDisplayAccess') && (
        <DisplayAccessCard mode={cfg.security?.displayAccess ?? 'open'} savedMode={saved.security?.displayAccess ?? 'open'} onChange={(v) => set((d) => void (d.security = { ...(d.security ?? {}), displayAccess: v }))} go={go} />
      )}
      {googleOn && (
        <Card id="sec-google" title={t('Inicio de sesión con Google')} icon="google">
          {!me.googleConfigured && <Callout kind="warn">{t('Google no está configurado en el servidor (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).')}</Callout>}
          <Field
            label={t('Emails de Google permitidos')}
            error={emailErr ? errors[emailErr] : undefined}
            hint={t('Si la lista está vacía, el primer inicio con Google mientras tienes sesión con contraseña se añade automáticamente.')}
          >
            <Chips values={a.allowedGoogleEmails} placeholder="name@example.com" validate={(v) => EMAIL_RE.test(v)} onChange={(v) => set((d) => void (d.auth.allowedGoogleEmails = v))} />
          </Field>
          {me.googleConfigured && (
            <a class="btn btn--default" href="/auth/google/login">
              <GoogleG size={16} />
              <span>{t('Vincular mi cuenta de Google para entrar')}</span>
            </a>
          )}
        </Card>
      )}
      {pwOn && (
        <Card id="sec-password" title={t('Contraseña')} icon="key">
          {me.mustChangePassword && (
            <Callout kind="warn">{t('Estás usando la contraseña inicial. Cámbiala: hasta entonces solo se acepta desde tu red local.')}</Callout>
          )}
          {!me.mustChangePassword && me.passwordFromEnv && (
            <Callout>{t('La contraseña viene de ADMIN_PASSWORD (instalación sin asistente). Te recomendamos cambiarla aquí: después ya no se usará la del .env.')}</Callout>
          )}
          {me.ingress && (
            <Callout>
              {me.passwordSet
                ? t('Dentro de Home Assistant no hace falta. Es la contraseña para abrir el panel en la dirección propia de Marco.')
                : t('Marco no tiene contraseña: el panel solo se abre desde Home Assistant. Ponla si también quieres abrirlo en su propia dirección.')}
            </Callout>
          )}
          <ToggleRow
            label={t('Permitir entrar con contraseña')}
            hint={errors['auth.passwordLoginEnabled'] ? <span class="err-text">{t(errors['auth.passwordLoginEnabled'])}</span> : undefined}
            checked={a.passwordLoginEnabled}
            onChange={(v) => set((d) => void (d.auth.passwordLoginEnabled = v))}
          />
          <form class="pw-form" onSubmit={change}>
            <input type="text" name="username" autocomplete="username" value="admin" hidden readOnly />
            {!me.ingress && (
              <Field label={t('Contraseña actual')}>
                <input class="input" type="password" autocomplete="current-password" value={cur} onInput={(e) => setCur(e.currentTarget.value)} />
              </Field>
            )}
            <div class="grid grid--2">
              <Field label={t('Nueva contraseña')} error={problemText || undefined} hint={t('Mínimo {n} caracteres; nada obvio.', { n: MIN_PASSWORD })}>
                <input class="input" type="password" autocomplete="new-password" value={next} onInput={(e) => setNext(e.currentTarget.value)} />
              </Field>
              <Field label={t('Repetir contraseña')} error={rep && rep !== next ? t('Las contraseñas no coinciden') : undefined}>
                <input class="input" type="password" autocomplete="new-password" value={rep} onInput={(e) => setRep(e.currentTarget.value)} />
              </Field>
            </div>
            <div>
              <Button type="submit" variant="primary" icon="shield" loading={busy} disabled={!!pwErr || (!cur && !me.ingress) || !next || rep !== next}>
                {me.ingress && !me.passwordSet ? t('Guardar contraseña') : t('Cambiar contraseña')}
              </Button>
            </div>
          </form>
        </Card>
      )}
      {has('twoFactor') && me.user && (!me.ingress || me.passwordSet) && <TwoFactorCard me={me} />}
      {(pwOn || googleOn) && (
        <Card id="sec-sessions" title={t('Sesiones')} icon="shield">
          <p class="muted small">{t('Cierra la sesión en todos los navegadores y dispositivos (también en este). Cambiar la contraseña cierra las demás sesiones automáticamente.')}</p>
          <div>
            <Button
              variant="default"
              icon="logout"
              onClick={async () => {
                try {
                  await api.logoutAll();
                } catch {
                  /* ignore */
                }
                location.reload();
              }}
            >
              {t('Cerrar sesión en todos los dispositivos')}
            </Button>
          </div>
        </Card>
      )}
      <Callout>
        {t('Las URLs de los calendarios, los tokens y las claves de las pantallas nunca se envían a otras pantallas ni aparecen en el registro de actividad.')}
      </Callout>
    </>
  );
}

function DisplayAccessCard({ mode, savedMode, onChange, go }: { mode: 'private' | 'open'; savedMode: 'private' | 'open'; onChange: (v: 'private' | 'open') => void; go: (r: string) => void }) {
  const opts: { v: 'private' | 'open'; icon: 'key' | 'wifi'; title: string; body: string; badge?: string }[] = [
    {
      v: 'private',
      icon: 'key',
      title: t('Privado'),
      badge: t('Recomendado'),
      body: t('Cada pantalla entra con su enlace privado (/d/…) o vinculándola con un código. Sin clave no se ve nada: seguro en redes compartidas o si Marco es accesible desde Internet.'),
    },
    {
      v: 'open',
      icon: 'wifi',
      title: t('Abierto (red local)'),
      body: t('Como antes de la versión 0.3: cualquiera que llegue a la dirección del servidor ve el calendario sin clave. Úsalo solo en una red doméstica de confianza.'),
    },
  ];
  return (
    <Card id="sec-display" title={t('Acceso a las pantallas')} icon="monitor" desc={t('Quién puede ver el calendario familiar en una pantalla.')}>
      <div class="access-mode" role="radiogroup" aria-label={t('Acceso a las pantallas')}>
        {opts.map((o) => (
          <button type="button" role="radio" aria-checked={mode === o.v} class={`access-mode__opt ${mode === o.v ? 'is-active' : ''}`} onClick={() => onChange(o.v)}>
            <Icon name={o.icon} size={18} />
            <div>
              <strong>
                {o.title}
                {o.badge && <span class="badge badge--soft">{o.badge}</span>}
              </strong>
              <p>{o.body}</p>
            </div>
          </button>
        ))}
      </div>
      {mode === 'open' && savedMode === 'open' && (
        <Callout kind="warn">{t('Las pantallas están en modo abierto: cualquiera que llegue a este servidor puede ver el calendario sin clave. Recomendado: enlaces privados y vinculación.')}</Callout>
      )}
      {mode === 'private' && savedMode === 'open' && (
        <Callout kind="warn">
          {t('Al guardar, las pantallas que ahora entran sin clave mostrarán un código de vinculación. Abre en cada una su enlace privado (Esta pantalla → Ajustes) o vincúlala desde Dispositivos conectados. En un kiosco Raspberry Pi pon el enlace privado en KIOSK_URL (~/.config/marco/kiosk.env): allí la vinculación se pierde al reiniciarse.')}
        </Callout>
      )}
      {mode === 'open' && savedMode === 'private' && (
        <Callout kind="warn">{t('Al guardar, cualquiera que llegue a la dirección del servidor podrá ver el calendario sin clave. Las pantallas que muestran un código de vinculación vuelven solas en menos de un minuto.')}</Callout>
      )}
      <p class="muted small">
        {t('Los enlaces privados están en Esta pantalla → Ajustes; los dispositivos vinculados, en Dispositivos conectados.')}{' '}
        <button type="button" class="link-btn" onClick={() => go('screen/scr-link')}>
          {t('Ver el enlace de esta pantalla')}
        </button>
      </p>
    </Card>
  );
}
