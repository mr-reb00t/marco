// The settings of config.notices (server/core/noticesCore.js), each on the page it belongs to: weather warnings on Tiempo,
// reminders of events on Avisos, the watch over screens and calendars on Estado. All off until the owner turns them on;
// what is stored is only what differs from the defaults.
import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { HA_NOTICE_MODES, LEAVE_PER_DAY, MAX_REMINDER_MINUTES, noticesOf, REMINDER_MINUTES, WATCH_CALENDAR_MINUTES, WATCH_SCREEN_MINUTES } from '../../../server/core/noticesCore.js';
import { WARNING_LEVELS, WARNING_TYPES, warningWhen } from '../../../server/core/noticeWords.js';
import type { CommuteMode, NoticesSettings, NoticesStatus, NoticesTestResponse, StoredConfig, WarningArea, WarningAreasResponse, WarningsStatus, WarningType, WebhookStatus } from '../../shared/types';
import { api, ApiError } from '../api';
import { isSelfHosted } from '../caps';
import { ScreenTargets } from '../components/AnnounceForm';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { CopyField } from '../components/share';
import { SourcePicker } from '../components/SourcePicker';
import { Button, Callout, Card, Field, SearchInput, Segmented, Select, StatusDot, TextInput, ToggleRow } from '../components/ui';
import { getLang, relTime, t } from '../i18n';
import { allSourceOptions } from '../util';
import { CommuteApiKey } from './CommuteWidget';
import type { SectionProps } from './common';

type Props = Pick<SectionProps, 'full' | 'setFull' | 'saved' | 'errors'>;

/** The whole settings and a way to change them (written back whole: the server keeps what differs). */
function useNotices({ full, setFull }: Pick<SectionProps, 'full' | 'setFull'>) {
  const n = noticesOf(full);
  const upd = (fn: (x: NoticesSettings) => void) =>
    setFull((d: StoredConfig) => {
      const x = noticesOf(d);
      fn(x);
      d.notices = x;
    });
  return { n, upd };
}

const failed = (e: unknown) => toast((e as ApiError).status === 429 ? t('Demasiadas pruebas seguidas. Espera un minuto.') : (e as ApiError).message, 'error');

/** A row of on/off pills. */
function Pills<T extends string | number>({ options, value, onChange }: { options: { v: T; label: string; class?: string }[]; value: T[]; onChange: (v: T[]) => void }) {
  return (
    <div class="target-pick" role="group">
      {options.map((o) => {
        const on = value.includes(o.v);
        return (
          <button type="button" aria-pressed={on} class={`pill ${on ? 'is-on' : ''} ${o.class ?? ''}`} onClick={() => onChange(on ? value.filter((x) => x !== o.v) : [...value, o.v])}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/** The quiet hours, shared by the three parts. */
function QuietHours({ n, upd, hint }: { n: NoticesSettings; upd: (fn: (x: NoticesSettings) => void) => void; hint: string }) {
  const time = (k: 'from' | 'to') => (
    <input class="input" type="time" aria-label={k === 'from' ? t('Desde') : t('Hasta')} value={n.quiet[k]} onInput={(e) => e.currentTarget.value && upd((x) => void (x.quiet[k] = e.currentTarget.value))} />
  );
  return (
    <Field label={t('Horas de silencio')} hint={hint}>
      <div class="nt-hours">
        {time('from')}
        <span class="muted">–</span>
        {time('to')}
      </div>
    </Field>
  );
}

/* ------------------------------------------------------------------ weather warnings */

export const TYPE_LABEL: Record<WarningType, string> = {
  wind: 'Viento', rain: 'Lluvia', thunder: 'Tormentas', snow: 'Nieve y hielo', fog: 'Niebla', heat: 'Calor', cold: 'Frío intenso', coastal: 'Costa y mar',
  flood: 'Inundaciones', fire: 'Incendios', avalanche: 'Aludes', other: 'Otros',
};
const LEVEL_LABEL = { yellow: 'Amarillo', orange: 'Naranja', red: 'Rojo' } as const;

const countryName = (code: string) => {
  try {
    return new Intl.DisplayNames([getLang()], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
};
const areaText = (a: WarningArea, country: string | null) => a.name || t('Por tus coordenadas ({country})', { country: country ? countryName(country) : '' });

/** Choose the areas by hand: a country, then its areas. */
function AreaPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [d, setD] = useState<WarningAreasResponse | null>(null);
  const [err, setErr] = useState(false);
  const [q, setQ] = useState('');
  const load = (country?: string) => {
    api.warningAreas(country).then((r) => {
      setD(r);
      setErr(false);
      setQ('');
    }, () => setErr(true));
  };
  useEffect(() => {
    const id = value[0] ?? '';
    load(id.startsWith('ipma:') ? 'PT' : id.startsWith('nws:') ? 'US' : /^(?:emma|point):([A-Z]{2})/.exec(id)?.[1]);
  }, []);
  const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const list = useMemo(() => (d?.areas ?? []).filter((a) => !q.trim() || fold(a.name).includes(fold(q.trim()))), [d, q]);
  const countries = useMemo(() => (d?.countries ?? []).map((c) => ({ value: c, label: countryName(c) })).sort((a, b) => a.label.localeCompare(b.label)), [d]);
  if (err) return <Callout kind="error">{t('No se pudieron leer las zonas.')}</Callout>;
  if (!d) return <div class="skeleton" />;
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value.filter((x) => d.areas.some((a) => a.id === x)), id].slice(-4));
  return (
    <div class="stack nt-areas">
      <Field label={t('País')}>
        <Select value={d.country} options={countries} onChange={(c) => load(c)} />
      </Field>
      {d.areas.length > 12 && <SearchInput value={q} onValue={setQ} placeholder={t('Buscar zona…')} />}
      {d.areas.length === 0 ? (
        <p class="muted small">{t('Las zonas de Estados Unidos se eligen con la ubicación de casa allí.')}</p>
      ) : (
        <div class="nt-areas__list" role="group" aria-label={t('Zonas')}>
          {list.slice(0, 80).map((a) => (
            <button type="button" aria-pressed={value.includes(a.id)} class={`pill ${value.includes(a.id) ? 'is-on' : ''}`} onClick={() => toggle(a.id)}>
              {areaText(a, d.country)}
            </button>
          ))}
          {list.length > 80 && <span class="muted small">{t('Escribe para ver más zonas')}</span>}
          {!list.length && <span class="muted small">{t('Sin resultados')}</span>}
        </div>
      )}
      <p class="muted small">{t('Hasta cuatro zonas del mismo país. En la costa puedes añadir la zona del mar.')}</p>
    </div>
  );
}

export function WarningsCard({ full, setFull, saved, errors }: Props) {
  const { n, upd } = useNotices({ full, setFull });
  const w = n.warnings;
  const [st, setSt] = useState<WarningsStatus | null>(null);
  const [picking, setPicking] = useState(w.areas.length > 0);
  const savedAt = saved.revision;
  useEffect(() => {
    api.warningsStatus().then(setSt).catch(() => setSt(null));
  }, [savedAt]);
  const test = () => api.testNotice({ what: 'warning', screenIds: w.screenIds, sound: w.sound }).then((r) => toast(r.delivered ? t('Aviso de prueba enviado') : t('No hay ninguna pantalla conectada')), failed);
  const maOn = st?.source?.id === 'meteoalarm';
  return (
    <Card id="wx-warnings" scope="global" title={t('Avisos meteorológicos')} icon="alert" desc={t('Los avisos oficiales de tu zona: viento, lluvia, nieve, calor… con su color.')}>
      <ToggleRow label={t('Mostrar los avisos oficiales')} hint={t('Una etiqueta junto al tiempo con el aviso más importante. La tarjeta «Avisos del tiempo» de Personalizado los muestra todos.')} checked={w.enabled} onChange={(v) => upd((x) => void (x.warnings.enabled = v))} />
      {st && !st.source && !w.areas.length && <Callout kind="warn">{t('No hay una fuente de avisos para la ubicación de casa. Hay avisos en Europa y en Estados Unidos.')}</Callout>}
      <div class={`stack ${w.enabled ? '' : 'is-disabled'}`}>
        <Field label={t('Desde qué nivel')} hint={t('Los avisos por debajo de este color no se muestran.')}>
          <Segmented full value={w.minLevel} options={WARNING_LEVELS.map((l) => ({ value: l, label: <span class="nt-level"><span class={`nt-dot nt-dot--${l}`} />{t(LEVEL_LABEL[l])}</span> }))} onChange={(v) => upd((x) => void (x.warnings.minLevel = v))} />
        </Field>
        <Field label={t('Tipos de aviso')} hint={t('Quita los que no te importan, por ejemplo los de costa si vives en el interior.')}>
          <Pills
            options={WARNING_TYPES.map((k) => ({ v: k, label: t(TYPE_LABEL[k]) }))}
            value={WARNING_TYPES.filter((k) => !w.off.includes(k))}
            onChange={(on) => upd((x) => void (x.warnings.off = WARNING_TYPES.filter((k) => !on.includes(k))))}
          />
        </Field>
        <Field label={t('Zona')} error={errors['notices.warnings.areas']} hint={!picking && st?.source ? t('Fuente: {name}', { name: st.source.name }) : undefined}>
          <Segmented
            value={picking ? 'pick' : 'auto'}
            options={[
              { value: 'auto', label: !w.areas.length && st?.areas.length ? t('Automática: {area}', { area: st.areas.map((a) => areaText(a, st.country)).join(', ') }) : t('Automática') },
              { value: 'pick', label: t('Elegir') },
            ]}
            onChange={(v) => {
              setPicking(v === 'pick');
              if (v === 'auto') upd((x) => void (x.warnings.areas = []));
            }}
          />
        </Field>
        {picking && <AreaPicker value={w.areas} onChange={(v) => upd((x) => void (x.warnings.areas = v))} />}
        <ToggleRow label={t('Anunciar los naranjas y rojos')} hint={t('Un aviso grande cuando empieza uno o sube de color, una vez por aviso. En las horas de silencio solo los rojos.')} checked={w.announce} onChange={(v) => upd((x) => void (x.warnings.announce = v))} />
        <div class={`stack ${w.announce ? '' : 'is-disabled'}`}>
          <ToggleRow label={t('Con sonido')} checked={w.sound} onChange={(v) => upd((x) => void (x.warnings.sound = v))} />
          {full.screens.length > 1 && (
            <Field label={t('Pantallas')}>
              <ScreenTargets screens={full.screens} value={w.screenIds} onChange={(v) => upd((x) => void (x.warnings.screenIds = v))} />
            </Field>
          )}
          <QuietHours n={n} upd={upd} hint={t('Las mismas para los avisos del tiempo y la vigilancia.')} />
          <div>
            <Button icon="play" onClick={test}>
              {t('Probar en las pantallas')}
            </Button>
          </div>
        </div>
      </div>
      {st?.used && st.source && (
        <div class="nt-now">
          <strong>{t('Ahora')}</strong>
          {st.error && <span class="err-text small">{t('No se pudo leer la fuente de los avisos. Marco lo intentará de nuevo en unos minutos.')}</span>}
          {st.items.length === 0 ? st.okAt && (
            <span class="muted small">{t('No hay avisos en tu zona.')}</span>
          ) : (
            <ul class="nt-list">
              {st.items.map((x) => (
                <li>
                  <span class={`nt-dot nt-dot--${x.level}`} />
                  <div>
                    <strong>{x.title}</strong>
                    <span class="muted small">{[warningWhen(x, { now: Date.now(), tz: full.datetime.timezone, lang: getLang() }), x.area, x.sender].filter(Boolean).join(' · ')}</span>
                    {x.text && <p class="small">{x.text}</p>}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {st?.source && (
        <p class="muted small wx-credit">
          {t('Datos de')}{' '}
          <a href={st.source.url} target="_blank" rel="noopener noreferrer">
            {st.source.name}
          </a>
          .{' '}
          {maOn && (
            <>
              {t('Puede haber retraso entre esta página y la web de MeteoAlarm. La información más reciente de los servicios meteorológicos está en')}{' '}
              <a href="https://www.meteoalarm.org/" target="_blank" rel="noopener noreferrer">
                www.meteoalarm.org
              </a>
              .{' '}
            </>
          )}
          {t('Marco no sustituye a los avisos de las autoridades.')}
        </p>
      )}
    </Card>
  );
}

/* ------------------------------------------------------------------ reminders */

const minutesLabel = (m: number) => (m === 0 ? t('Al empezar') : m < 60 ? `${m} min` : m === 1440 ? t('1 día') : `${m / 60} h`);
const MODE_LABEL: Record<CommuteMode, string> = { driving: 'En coche', transit: 'Transporte público', bicycling: 'En bici', walking: 'A pie' };

export function RemindersCard({ full, setFull, saved, errors, canLeave }: Props & { canLeave: boolean }) {
  const { n, upd } = useNotices({ full, setFull });
  const r = n.reminders;
  const [st, setSt] = useState<NoticesStatus | null>(null);
  useEffect(() => {
    api.noticesStatus().then(setSt).catch(() => setSt(null));
  }, [saved.revision]);
  const sources = allSourceOptions(full);
  const test = () => api.testNotice({ what: 'reminder', screenIds: r.screenIds }).then((x) => toast(x.delivered ? t('Recordatorio de prueba enviado') : t('Ninguna pantalla lo ha recibido: están desconectadas, en modo privado o sin avisos.'), x.delivered ? 'ok' : 'info'), failed);
  return (
    <Card id="al-reminders" scope="global" title={t('Recordatorios de eventos')} icon="bell" desc={t('Un mensaje pequeño antes de cada evento con hora: «En 15 minutos: Dentista».')}>
      <ToggleRow label={t('Recordar los eventos en las pantallas')} hint={t('Nunca para eventos de todo el día ni en una pantalla en modo privado. Cada pantalla recuerda solo los calendarios que muestra.')} checked={r.enabled} onChange={(v) => upd((x) => void (x.reminders.enabled = v))} />
      <div class={`stack ${r.enabled ? '' : 'is-disabled'}`}>
        <Field label={t('Cuánto antes')} error={r.minutes.length ? undefined : 'Elige al menos uno'} hint={t('Hasta cuatro.')}>
          <Pills options={REMINDER_MINUTES.map((m) => ({ v: m, label: minutesLabel(m) }))} value={r.minutes} onChange={(v) => upd((x) => void (x.reminders.minutes = v.slice(-MAX_REMINDER_MINUTES).sort((a, b) => a - b)))} />
        </Field>
        <Field label={t('Calendarios')}>
          <SourcePicker options={sources} value={r.sourceIds ?? []} onChange={(v) => upd((x) => void (x.reminders.sourceIds = v.length && v.length < sources.length ? v : null))} />
        </Field>
        {full.screens.length > 1 && (
          <Field label={t('Pantallas')}>
            <ScreenTargets screens={full.screens} value={r.screenIds} onChange={(v) => upd((x) => void (x.reminders.screenIds = v))} />
          </Field>
        )}
        <ToggleRow label={t('Con sonido')} hint={t('Un tono suave, con el volumen de cada pantalla.')} checked={r.sound} onChange={(v) => upd((x) => void (x.reminders.sound = v))} />
        <div>
          <Button icon="play" onClick={test}>
            {t('Probar en las pantallas')}
          </Button>
        </div>
        {canLeave && (
          <div class="nt-sub">
            <ToggleRow
              label={t('Decir a qué hora hay que salir')}
              hint={t('Para los eventos con un lugar: «Sal a las 17:10 para llegar», con el tráfico de ese momento en Google Maps.')}
              checked={r.leave.enabled}
              onChange={(v) => upd((x) => void (x.reminders.leave.enabled = v))}
            />
            {r.leave.enabled && (
              <div class="stack">
                <CommuteApiKey compact />
                <Field label={t('Dirección de casa')} error={errors['notices.reminders.leave.origin']} hint={t('Desde donde se sale. Marco la envía a Google Maps con el lugar del evento; las pantallas no la reciben.')}>
                  <TextInput value={r.leave.origin} maxLength={200} error={!!errors['notices.reminders.leave.origin']} placeholder={t('Calle, número y ciudad')} onValue={(v) => upd((x) => void (x.reminders.leave.origin = v))} />
                </Field>
                <div class="grid grid--3">
                  <Field label={t('Cómo se va')}>
                    <Select<CommuteMode> value={r.leave.mode} options={(Object.keys(MODE_LABEL) as CommuteMode[]).map((m) => ({ value: m, label: t(MODE_LABEL[m]) }))} onChange={(v) => upd((x) => void (x.reminders.leave.mode = v))} />
                  </Field>
                  <Field label={t('Margen')}>
                    <Select value={r.leave.marginMin} options={[0, 5, 10, 15, 20, 30].map((m) => ({ value: m, label: `${m} min` }))} onChange={(v) => upd((x) => void (x.reminders.leave.marginMin = v))} />
                  </Field>
                  <Field label={t('Consultas al día')}>
                    <Select value={r.leave.perDay} options={LEAVE_PER_DAY.map((m) => ({ value: m, label: t('{n} como mucho', { n: m }) }))} onChange={(v) => upd((x) => void (x.reminders.leave.perDay = v))} />
                  </Field>
                </div>
                <p class="muted small">
                  {t('Marco consulta cada evento de una a cuatro veces, solo si empieza en las próximas cuatro horas.')} {st && t('Consultas de hoy: {n}.', { n: st.leave.asksToday })}
                </p>
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

/* ------------------------------------------------------------------ the watch */

const TEST_ERROR: Record<string, string> = {
  no_screens: 'ninguna pantalla conectada', no_webhook: 'falta la dirección', address_not_allowed: 'dirección no permitida', redirect: 'la dirección redirige a otra',
  timeout: 'no respondió a tiempo', no_connection: 'no se pudo conectar', ha_off: 'Home Assistant no está configurado',
};
const testError = (c: string) => (/^http_\d+$/.test(c) ? t('respondió con el error {code}', { code: c.slice(5) }) : t(TEST_ERROR[c] ?? 'no se pudo enviar'));

function WebhookField({ st, onSaved }: { st: WebhookStatus | null; onSaved: (s: WebhookStatus) => void }) {
  const [url, setUrl] = useState('');
  const [edit, setEdit] = useState(false);
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState('');
  const save = async (v: string) => {
    setBusy(true);
    try {
      const r = await api.saveWebhook(v);
      setSecret(r.secret ?? '');
      onSaved({ set: r.set, host: r.host });
      setEdit(false);
      setUrl('');
      toast(v ? t('Dirección guardada') : t('Dirección quitada'));
    } catch (e) {
      toast(
        (e as ApiError).status !== 400 ? (e as ApiError).message
          : isSelfHosted() ? t('Esa dirección no vale. Tiene que empezar por http:// o https:// y no llevar usuario ni contraseña.')
            : t('Esa dirección no vale. Tiene que ser una dirección https pública y no llevar usuario ni contraseña.'),
        'error',
      );
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    if (await confirmDialog({ title: t('¿Quitar la dirección del webhook?'), confirm: t('Quitar'), danger: true })) void save('');
  };
  return (
    <>
      <Field
        label={t('Dirección del webhook')}
        hint={isSelfHosted()
          ? t('Marco envía ahí un POST con JSON firmado. Se guarda solo en el servidor. En tu red usa la IP o el nombre del equipo, no localhost.')
          : t('Marco envía ahí un POST con JSON firmado. Se guarda solo en el servidor. Tiene que ser una dirección https pública de internet.')}
      >
        {st?.set && !edit ? (
          <div class="search-row">
            <span class="wx-key-saved">
              <Icon name="check" size={14} /> {t('Guardada')} <span class="mono muted">{st.host}</span>
            </span>
            <Button onClick={() => setEdit(true)}>{t('Cambiar')}</Button>
            <Button variant="danger" loading={busy} onClick={remove}>
              {t('Quitar')}
            </Button>
          </div>
        ) : (
          <form
            class="search-row"
            onSubmit={(e) => {
              e.preventDefault();
              if (url.trim()) void save(url.trim());
            }}
          >
            <TextInput mono value={url} placeholder="https://" autocomplete="off" onValue={setUrl} />
            <Button type="submit" variant="primary" loading={busy} disabled={!url.trim()}>
              {t('Guardar')}
            </Button>
          </form>
        )}
      </Field>
      {secret && (
        <Callout kind="warn">
          <p>{t('Clave para comprobar la firma. Cópiala ahora: no se volverá a mostrar. Guardar otra dirección crea otra clave.')}</p>
          <CopyField value={secret} />
        </Callout>
      )}
    </>
  );
}

const hoursText = (h: [string, string][] | null) => (h === null ? t('Aprendiendo su horario') : h.length ? h.map(([a, b]) => `${a}–${b}`).join(', ') : t('Casi siempre apagada'));

export function WatchCard({ full, setFull, saved, haOffered }: Props & { haOffered: boolean }) {
  const { n, upd } = useNotices({ full, setFull });
  const w = n.watch;
  const [st, setSt] = useState<NoticesStatus['watch'] | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<NoticesTestResponse | null>(null);
  const load = () => api.noticesStatus().then((x) => setSt(x.watch)).catch(() => setSt(null));
  useEffect(() => {
    void load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [saved.revision]);
  const on = w.screens.enabled || w.calendars.enabled;
  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      setResult(await api.testNotice({ what: 'watch', announce: w.announce, screenIds: w.announceScreenIds, webhook: w.webhook, ha: w.ha }));
    } catch (e) {
      failed(e);
    } finally {
      setTesting(false);
    }
  };
  const line = (k: 'announce' | 'webhook' | 'ha', label: string): ComponentChildren =>
    result?.[k] && (
      <li>
        <StatusDot state={result[k] === 'ok' ? 'ok' : 'error'} /> {label}: {result[k] === 'ok' ? t('enviado') : testError(result[k]!)}
      </li>
    );
  const label = (m: number) => (m < 60 ? `${m} min` : `${m / 60} h`);
  return (
    <Card id="st-watch" scope="global" title={t('Vigilancia')} icon="eye" desc={t('Un mensaje cuando una pantalla o un calendario deja de funcionar, y otro cuando vuelve.')}>
      <ToggleRow label={t('Avisar si una pantalla se desconecta')} hint={t('Solo a las horas en que suele estar encendida: una tele que se apaga por la noche no es un problema.')} checked={w.screens.enabled} onChange={(v) => upd((x) => void (x.watch.screens.enabled = v))} />
      {w.screens.enabled && (
        <div class="nt-sub stack">
          <div class="grid grid--2">
            <Field label={t('Cuando lleve sin conexión')}>
              <Select value={w.screens.minutes} options={WATCH_SCREEN_MINUTES.map((m) => ({ value: m, label: label(m) }))} onChange={(v) => upd((x) => void (x.watch.screens.minutes = v))} />
            </Field>
            <Field label={t('A qué horas')} hint={w.screens.hours === 'auto' ? t('Marco tarda unos tres días en aprenderlo. Hasta entonces avisa fuera de las horas de silencio.') : undefined}>
              <Segmented
                full
                value={w.screens.hours}
                options={[
                  { value: 'auto', label: t('Las habituales') },
                  { value: 'always', label: t('Siempre') },
                ]}
                onChange={(v) => upd((x) => void (x.watch.screens.hours = v))}
              />
            </Field>
          </div>
          {full.screens.length > 1 && (
            <Field label={t('Qué pantallas')}>
              <ScreenTargets screens={full.screens} value={w.screens.screenIds} onChange={(v) => upd((x) => void (x.watch.screens.screenIds = v))} />
            </Field>
          )}
          {!!st?.screens.length && (
            <ul class="nt-list">
              {st.screens.map((s) => (
                <li>
                  <StatusDot state={s.online ? 'ok' : s.told ? 'error' : 'idle'} />
                  <div>
                    <strong>{s.name}</strong>
                    <span class="muted small">
                      {s.online ? t('Conectada') : t('Sin conexión desde {t}', { t: relTime(s.lastSeen) })}
                      {w.screens.hours === 'auto' && ` · ${hoursText(s.hours)}`}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ToggleRow label={t('Avisar si un calendario falla')} hint={t('Cuando lleva un rato sin poder descargarse.')} checked={w.calendars.enabled} onChange={(v) => upd((x) => void (x.watch.calendars.enabled = v))} />
      {w.calendars.enabled && (
        <div class="nt-sub">
          <Field label={t('Cuando lleve fallando')}>
            <Select value={w.calendars.minutes} options={WATCH_CALENDAR_MINUTES.map((m) => ({ value: m, label: label(m) }))} onChange={(v) => upd((x) => void (x.watch.calendars.minutes = v))} />
          </Field>
        </div>
      )}
      <div class={`stack ${on ? '' : 'is-disabled'}`}>
        <h4 class="nt-h">{t('Dónde llega el mensaje')}</h4>
        <ToggleRow label={t('En las otras pantallas')} checked={w.announce} onChange={(v) => upd((x) => void (x.watch.announce = v))} />
        {w.announce && full.screens.length > 1 && <ScreenTargets screens={full.screens} value={w.announceScreenIds} onChange={(v) => upd((x) => void (x.watch.announceScreenIds = v))} />}
        <ToggleRow label="Webhook" hint={t('A una dirección tuya: ntfy, n8n, un servidor propio…')} checked={w.webhook} onChange={(v) => upd((x) => void (x.watch.webhook = v))} />
        {w.webhook && (
          <div class="nt-sub stack">
            <WebhookField st={st?.webhook ?? null} onSaved={(s) => setSt((x) => x && { ...x, webhook: s })} />
          </div>
        )}
        {haOffered && (
          <Field label="Home Assistant" hint={w.ha === 'event' ? t('Evento marco_watch, para tus automatizaciones.') : w.ha === 'notification' ? t('Una notificación en el panel de Home Assistant.') : undefined}>
            <Segmented
              value={w.ha}
              options={HA_NOTICE_MODES.map((m) => ({ value: m, label: t(m === 'off' ? 'No' : m === 'event' ? 'Evento' : 'Notificación') }))}
              onChange={(v) => upd((x) => void (x.watch.ha = v))}
            />
          </Field>
        )}
        {haOffered && w.ha !== 'off' && st && !st.haReady && (
          <Callout kind="warn">
            {t('Activa y configura Home Assistant en')} <a href="#/homeassistant">Home Assistant</a>.
          </Callout>
        )}
        <QuietHours n={n} upd={upd} hint={t('Los mensajes de esas horas llegan al terminar, si el problema sigue.')} />
        <div class="nt-test">
          <Button icon="play" loading={testing} disabled={!w.announce && !w.webhook && w.ha === 'off'} onClick={test}>
            {t('Enviar una prueba')}
          </Button>
          {result && (
            <ul class="nt-results">
              {line('announce', t('Pantallas'))}
              {line('webhook', 'Webhook')}
              {line('ha', 'Home Assistant')}
            </ul>
          )}
        </div>
        {!!st?.waiting && <p class="muted small">{t('Mensajes pendientes de reintento: {n}', { n: st.waiting })}</p>}
      </div>
    </Card>
  );
}
