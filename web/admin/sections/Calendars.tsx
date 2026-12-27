import { useEffect, useRef, useState } from 'preact/hooks';
import type { AppConfig, CaldavAccount, CalendarSource, CalendarWriteState, GridLines, GoogleCalendarListItem, EventFill, MicrosoftCalendarListItem, PastEvents, SourceKind, SourceStatus, TestIcsResponse } from '../../shared/types';
import { api, ApiError, UNAUTHORIZED_EVENT } from '../api';
import { sourceErrorText } from '../sourceError';
import { CalDavDialog, type CaldavPreset } from '../components/CalDavDialog';
import { canWrite, useWriteStates, WriteRow } from '../components/CalendarWrite';
import { choiceDialog, confirmDialog, toast } from '../components/feedback';
import { GoogleG, Icon, MicrosoftLogo } from '../components/icons';
import {
  Button,
  Callout,
  Card,
  ColorPicker,
  EmojiPicker,
  Empty,
  Field,
  NumberInput,
  PageHeader,
  ReorderButtons,
  Segmented,
  Select,
  Slider,
  StatusDot,
  TextInput,
  Toggle,
  ToggleRow,
  useReorder,
} from '../components/ui';
import { atLimit, has, offers } from '../caps';
import { defaultPrivacyOf, privacyModeOptions } from './Privacy';
import { LimitNote } from '../components/LimitNote';
import { AgendaDaysField, EventStyleField, WeeksField } from '../components/PlannerFields';
import { WeekdaysField } from '../components/ShownDaysField';
import { connectOutside } from '../connectOutside';
import { relTime, t } from '../i18n';
import { allSourceOptions, builtinNameClashes, guessKind, HOLIDAY_PRESETS, isGoogleIcalUrl, isHttpUrl, KIND_EMOJI, moveItem, SWATCHES, uid } from '../util';
import { setIntent } from '../intent';
import type { SectionProps } from './common';
import { ICloudGuide, icloudUrl } from './ICloudGuide';
import { HaCalendarsCard } from './HaSources';

/** `insecureTls` is an optional extension (self-signed HTTPS feeds on the LAN); see docs/ARCHITECTURE.md. */
type Source = CalendarSource & { insecureTls?: boolean };

const KINDS: { value: SourceKind; label: string }[] = [
  { value: 'generic', label: 'General' },
  { value: 'airbnb', label: 'Alquiler vacacional (Airbnb, Booking…)' },
  { value: 'birthdays', label: 'Cumpleaños' },
  { value: 'holidays', label: 'Festivos' },
];


/** calendar.gridLines and gridColor: how much the month / week grid's lines show, and their own colour (#29). */
function GridLinesField({ cfg, set }: { cfg: AppConfig; set: SectionProps['set'] }) {
  const v: GridLines = cfg.calendar.gridLines ?? 'soft';
  return (
    <Field label={t('Líneas de la cuadrícula')} hint={t('Su color: Auto es el del tema.')}>
      <div class="row-inline">
        <Segmented<GridLines>
          value={v}
          options={[
            { value: 'soft', label: t('Suaves') },
            { value: 'clear', label: t('Marcadas') },
            { value: 'strong', label: t('Fuertes') },
          ]}
          onChange={(x) => set((d) => void (d.calendar.gridLines = x))}
        />
        <ColorPicker value={cfg.calendar.gridColor ?? null} allowNone onChange={(c) => set((d) => void (d.calendar.gridColor = c))} />
      </div>
    </Field>
  );
}

/** calendar.pastEvents: how faded the events that have ended are (#32). */
function PastEventsField({ cfg, set }: { cfg: AppConfig; set: SectionProps['set'] }) {
  return (
    <Field label={t('Eventos pasados')} hint={t('Cuánto se apagan los que ya han terminado.')}>
      <Segmented<PastEvents>
        value={cfg.calendar.pastEvents ?? 'dim'}
        options={[
          { value: 'dim', label: t('Atenuados') },
          { value: 'soft', label: t('Un poco') },
          { value: 'full', label: t('Normales') },
        ]}
        onChange={(x) => set((d) => void (d.calendar.pastEvents = x))}
      />
    </Field>
  );
}

/** calendar.eventFill: how much the events' background covers what is behind them in the month / week grid (#32). */
function EventFillField({ cfg, set }: { cfg: AppConfig; set: SectionProps['set'] }) {
  return (
    <Field label={t('Fondo de los eventos')} hint={t('Más opaco o Sólido se leen mejor sobre una foto.')}>
      <Segmented<EventFill>
        value={cfg.calendar.eventFill ?? 'soft'}
        options={[
          { value: 'soft', label: t('Suave') },
          { value: 'strong', label: t('Más opaco') },
          { value: 'solid', label: t('Sólido') },
        ]}
        onChange={(x) => set((d) => void (d.calendar.eventFill = x))}
      />
    </Field>
  );
}

/** The server a CalDAV address is on ('' while it is none). */
function hostOf(url = ''): string {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

function nextColor(sources: CalendarSource[]) {
  const used = new Set(sources.map((s) => s.color.toLowerCase()));
  return SWATCHES.find((c) => !used.has(c)) ?? SWATCHES[sources.length % SWATCHES.length];
}

/** Adds an iCal source to a config draft ("Añadir URL iCal", the quick-add pills and the iCloud guide). */
function pushIcs(d: { calendar: { sources: CalendarSource[] } }, name = '', url = '', kind: SourceKind = 'generic') {
  if (atLimit('sources', d.calendar.sources.length)) return;
  d.calendar.sources.push({
    id: uid('c'),
    type: 'ics',
    name: name || t('Calendario {n}', { n: d.calendar.sources.length + 1 }),
    url,
    color: nextColor(d.calendar.sources),
    emoji: '',
    kind,
    enabled: true,
    refreshMin: kind === 'holidays' ? 720 : 5,
  });
}

/** How a calendar is doing, in a few words: its last read, or why it could not be read. */
function SourceState({ src, status, saved }: { src: Source; status: SourceStatus | undefined; saved: boolean }) {
  if (!src.enabled) return <span class="src__state">{t('Desactivado')}</span>;
  if (!saved) return <span class="src__state">{t('Se leerá al guardar')}</span>;
  if (!status) return null;
  if (!status.ok && status.error)
    return (
      <span class="src__state is-err">
        <StatusDot state="error" /> <span>{sourceErrorText(status.error).text}</span>
      </span>
    );
  if (!status.lastFetch) return <span class="src__state">{t('Pendiente de leer')}</span>;
  return (
    <span class="src__state">
      <StatusDot state="ok" /> <span>{t('Leído {when} · {n} eventos', { when: relTime(status.lastFetch), n: status.count })}</span>
    </span>
  );
}

function SourceRow({
  src,
  index,
  count,
  errors,
  status,
  saved,
  open,
  onToggle,
  update,
  remove,
  move,
  reorder,
  googleCanConnect,
  write,
  dirty,
  save,
}: {
  src: Source;
  index: number;
  count: number;
  errors: Record<string, string>;
  /** the server's last read of it (undefined: not known yet) */
  status: SourceStatus | undefined;
  /** it is in the saved config, so the server reads it */
  saved: boolean;
  open: boolean;
  onToggle: () => void;
  update: (fn: (s: Source) => void) => void;
  remove: () => void;
  move: (from: number, to: number) => void;
  reorder: ReturnType<typeof useReorder>;
  /** this server can link a Google account (the hint for Google's secret address says so) */
  googleCanConnect: boolean;
  /** whether Marco can write to it now (calendars with `write` on) */
  write: CalendarWriteState | undefined;
} & Pick<SectionProps, 'dirty' | 'save'>) {
  const [test, setTest] = useState<{ loading: boolean; res?: TestIcsResponse }>({ loading: false });
  const p = `source.${src.id}`;
  const urlValid = src.type === 'ics' && !!src.url && isHttpUrl(src.url, true);
  /** The server kept the stored URL back (no recent sign-in): the field stays empty unless a new URL is typed. */
  const hidden = src.type === 'ics' && !!src.urlHidden && !src.url;
  const runTest = async () => {
    if (!src.url) return;
    setTest({ loading: true });
    try {
      const res = await api.testIcs(src.url.trim(), src.insecureTls);
      setTest({ loading: false, res });
    } catch (e) {
      setTest({ loading: false, res: { ok: false, error: (e as ApiError).message } });
    }
  };
  const failed = src.enabled && saved && status && !status.ok && status.error ? sourceErrorText(status.error) : null;
  const tested = test.res && !test.res.ok ? sourceErrorText(test.res.error) : null;
  return (
    <div class={`src ${src.enabled ? '' : 'is-off'} ${open ? 'is-open' : ''}`} {...(reorder.rowProps(index) as any)} style={{ '--src-color': src.color } as any}>
      <div class="src__head">
        <span class="grip" title={t('Arrastra para reordenar')} {...reorder.handleProps(index)}>
          <Icon name="grip" size={16} />
        </span>
        <EmojiPicker value={src.emoji ?? ''} allowNone onChange={(v) => update((s) => void (s.emoji = v))} />
        <ColorPicker compact value={src.color} error={!!errors[`${p}.color`]} onChange={(v) => update((s) => void (s.color = v ?? s.color))} />
        <div class="src__main">
          <TextInput
            class="src__name"
            value={src.name}
            error={!!errors[`${p}.name`]}
            placeholder={t('Nombre')}
            aria-label={t('Nombre')}
            onValue={(v) => update((s) => void (s.name = v))}
          />
          <div class="src__meta">
            <span class="src__type">
              {src.type === 'google' ? <GoogleG size={12} /> : src.type === 'microsoft' ? <MicrosoftLogo size={12} /> : src.type === 'ha' ? <Icon name="home" size={12} /> : null}
              {src.type === 'google' ? 'Google' : src.type === 'microsoft' ? 'Microsoft' : src.type === 'caldav' ? 'CalDAV' : src.type === 'ha' ? 'Home Assistant' : 'iCal'}
            </span>
            <SourceState src={src} status={status} saved={saved} />
            {src.enabled && src.write && (write === 'needs_permission' || write === 'read_only') && <span class="src__state is-err"><StatusDot state="error" /> <span>{t('Marco no puede escribir')}</span></span>}
          </div>
        </div>
        <Toggle checked={src.enabled} onChange={(v) => update((s) => void (s.enabled = v))} label={`${t('Activo')}: ${src.name}`} />
        <ReorderButtons index={index} count={count} onMove={move} />
        <button type="button" class="src__toggle" aria-expanded={open} aria-controls={`src-${src.id}`} aria-label={`${t('Más opciones')}: ${src.name}`} onClick={onToggle}>
          <span class="src__toggle-text">{t('Más opciones')}</span>
          <Icon name="chevron" size={16} class={open ? 'rot-180' : ''} />
        </button>
      </div>
      {open && (
        <div class="src__body" id={`src-${src.id}`}>
          {failed && (
            <Callout kind="error">
              {failed.text}
              {status?.lastSuccess && ` ${t('Se siguen mostrando los eventos de la última lectura buena ({when}).', { when: relTime(status.lastSuccess) })}`}
              {failed.detail && <div class="src__detail mono small">{failed.detail}</div>}
            </Callout>
          )}
          {!failed && src.enabled && saved && status?.limited && <Callout kind="warn">{t('Es demasiado grande o tiene eventos que Marco no puede leer: se muestra una parte.')}</Callout>}
          {src.type === 'ics' ? (
            <Field
              label={t('Dirección')}
              error={errors[`${p}.url`]}
              class="src__url"
              hint={
                hidden ? (
                  <>
                    {t('Por seguridad, la dirección solo se muestra si has iniciado sesión hace poco.')}{' '}
                    <button type="button" class="link-btn" onClick={() => window.dispatchEvent(new CustomEvent(UNAUTHORIZED_EVENT))}>
                      {t('Volver a iniciar sesión')}
                    </button>
                  </>
                ) : undefined
              }
            >
              <div class="src__addr">
                <TextInput
                  mono
                  value={src.url ?? ''}
                  placeholder={hidden ? t('Dirección guardada (oculta)') : 'https://…/calendar.ics'}
                  aria-label={t('Dirección')}
                  error={!!errors[`${p}.url`]}
                  onValue={(v) => {
                    update((s) => {
                      s.url = v;
                      if (s.kind === 'generic' && /airbnb|booking|reservations/i.test(v)) s.kind = 'airbnb';
                    });
                    setTest({ loading: false });
                  }}
                  prefix={<Icon name="link" size={14} />}
                  suffix={
                    src.url ? (
                      <span class={urlValid ? 'ok-text' : 'err-text'} title={urlValid ? t('URL válida') : t('URL no válida')}>
                        <Icon name={urlValid ? 'check' : 'x'} size={14} />
                      </span>
                    ) : undefined
                  }
                />
                <Button icon="play" loading={test.loading} disabled={!urlValid} onClick={runTest}>
                  {t('Probar')}
                </Button>
              </div>
            </Field>
          ) : (
            <Field label={t('Cuenta')}>
              <div class="src__google">
                {src.type === 'microsoft' ? <MicrosoftLogo size={14} /> : src.type === 'google' ? <GoogleG size={14} /> : <Icon name={src.type === 'ha' ? 'home' : 'calendar'} size={14} />}
                <span class="muted">{src.type === 'microsoft' ? src.microsoftAccount : src.type === 'google' ? src.googleAccount : src.type === 'ha' ? 'Home Assistant' : hostOf(src.caldavUrl)}</span>
                {src.type === 'google' && <span class="mono small muted">{src.googleCalendarId}</span>}
                {src.type === 'ha' && <span class="mono small muted">{src.haEntity}</span>}
              </div>
            </Field>
          )}
          {test.res && (
            <div class={`test-result ${tested ? 'is-err' : 'is-ok'}`}>
              {tested ? (
                <span>
                  <Icon name="alert" size={14} /> {tested.text}
                </span>
              ) : (
                <>
                  <strong>
                    <Icon name="check" size={14} /> {t('{n} eventos encontrados', { n: test.res.count ?? 0 })}
                  </strong>
                  {!!test.res.sample?.length && (
                    <ul>
                      {test.res.sample.slice(0, 5).map((s) => (
                        <li>{s}</li>
                      ))}
                    </ul>
                  )}
                </>
              )}
            </div>
          )}
          {src.type === 'ics' && isGoogleIcalUrl(src.url ?? '') && (
            <Callout kind="info">
              {t('La dirección secreta de Google no incluye los cumpleaños de Google Contactos. Para verlos:')}{' '}
              {googleCanConnect && (
                <>
                  <a href="#/calendars/cal-accounts">{t('Vincular tu cuenta de Google')}</a>
                  {' · '}
                </>
              )}
              <a href="#/birthdays" onClick={() => setIntent('birthdays', 'vcard')}>
                {t('Importar contactos')}
              </a>
            </Callout>
          )}
          <div class="src__opts">
            <Field label={t('Tipo')}>
              <Select value={src.kind} options={KINDS.map((k) => ({ ...k, label: `${KIND_EMOJI[k.value] || '📅'} ${t(k.label)}` }))} onChange={(v) => update((s) => void (s.kind = v))} />
            </Field>
            {has('privacy') && (
              <Field label={t('En modo privado')}>
                <Select value={src.privacy ?? defaultPrivacyOf(src.kind)} options={privacyModeOptions()} onChange={(v) => update((s) => void (s.privacy = v))} />
              </Field>
            )}
            <Field label={t('Actualizar cada')} error={errors[`${p}.refreshMin`]}>
              <NumberInput value={src.refreshMin} min={1} max={1440} suffix="min" error={!!errors[`${p}.refreshMin`]} onValue={(v) => update((s) => void (s.refreshMin = v))} />
            </Field>
          </div>
          {src.type === 'ics' && (has('insecureTls') || !!src.insecureTls) && (
            <ToggleRow
              label={t('Certificado autofirmado')}
              hint={t('Acepta certificados HTTPS autofirmados (solo en tu red local)')}
              checked={!!src.insecureTls}
              onChange={(v) => update((s) => void (s.insecureTls = v))}
            />
          )}
          {has('eventNotes') && (
            <ToggleRow
              label={t('Mostrar notas en pantallas táctiles')}
              hint={t('Al tocar un evento en una pantalla táctil se ven sus notas. Nunca en modo privado.')}
              checked={src.notes !== false}
              onChange={(v) => update((s) => void (s.notes = v ? undefined : false))}
            />
          )}
          {canWrite(src) && <WriteRow src={src} state={write} update={update} dirty={dirty} save={save} />}
          <div class="row-foot">
            <ReorderButtons index={index} count={count} onMove={move} />
            <Button size="sm" variant="ghost" icon="trash" class="btn--remove" onClick={remove}>
              {t('Eliminar calendario')}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

/** A linked account and one of its calendars, the same for every provider. */
interface LinkedAccount {
  email: string;
  name?: string;
  picture?: string;
  /** Microsoft: false when it was linked before Marco asked for To Do access (it can be reconnected in place) */
  tasks?: boolean;
  /** CalDAV: the server; `email` is the account's id there and `name` its user */
  caldav?: CaldavAccount;
}
interface LinkedCalendar {
  id: string;
  name: string;
  color?: string;
  primary?: boolean;
  /** owner address of a calendar someone else shared with the account */
  owner?: string;
}

type ProviderId = 'google' | 'microsoft' | 'caldav';

/** What differs between Google, Microsoft and CalDAV in the linked accounts card. Strings are Spanish keys for t(). */
interface Provider {
  id: ProviderId;
  label: string;
  /** the server can link accounts of this provider for this user (me.googleConfigured / me.microsoftConfigured) */
  configured: boolean;
  leaveBody: string;
  disconnectBody: string;
  connectPath: string;
  accounts: () => Promise<LinkedAccount[]>;
  calendars: (email: string) => Promise<LinkedCalendar[]>;
  remove: (email: string) => Promise<unknown>;
  accountOf: (s: CalendarSource) => string | undefined;
  calendarOf: (s: CalendarSource) => string | undefined;
  newSource: (email: string, c: LinkedCalendar) => Partial<CalendarSource>;
}

function googleProvider(me: SectionProps['me']): Provider {
  return {
    id: 'google',
    label: 'Google',
    configured: offers('googleCalendar') && !!me.googleConfigured,
    leaveBody: 'Vas a salir a Google para vincular la cuenta. ¿Guardamos primero los cambios pendientes?',
    disconnectBody: 'Se dejarán de mostrar sus calendarios en la pantalla.',
    connectPath: '/auth/google/connect',
    accounts: () => api.googleAccounts(),
    calendars: async (email) =>
      (await api.googleCalendars(email)).map((c: GoogleCalendarListItem) => ({ id: c.id, name: c.summary, color: c.backgroundColor, primary: c.primary })),
    remove: (email) => api.removeGoogleAccount(email),
    accountOf: (s) => (s.type === 'google' ? s.googleAccount : undefined),
    calendarOf: (s) => (s.type === 'google' ? s.googleCalendarId : undefined),
    newSource: (email, c) => ({ type: 'google', googleAccount: email, googleCalendarId: c.id }),
  };
}

function microsoftProvider(me: SectionProps['me']): Provider {
  return {
    id: 'microsoft',
    label: 'Microsoft',
    configured: has('microsoftCalendar') && !!me.microsoftConfigured,
    leaveBody: 'Vas a salir a Microsoft para vincular la cuenta. ¿Guardamos primero los cambios pendientes?',
    disconnectBody:
      'Se dejarán de mostrar sus calendarios en la pantalla y Marco borrará su acceso. Para retirar también el permiso en Microsoft, entra en account.live.com/consent/Manage (cuenta personal) o en myapps.microsoft.com (cuenta del trabajo o del centro educativo).',
    connectPath: '/auth/microsoft/connect',
    accounts: () => api.microsoftAccounts(),
    calendars: async (email) =>
      (await api.microsoftCalendars(email)).map((c: MicrosoftCalendarListItem) => ({ id: c.id, name: c.name, color: c.color, primary: c.isDefault, owner: c.owner })),
    remove: (email) => api.removeMicrosoftAccount(email),
    accountOf: (s) => (s.type === 'microsoft' ? s.microsoftAccount : undefined),
    calendarOf: (s) => (s.type === 'microsoft' ? s.microsoftCalendarId : undefined),
    newSource: (email, c) => ({ type: 'microsoft', microsoftAccount: email, microsoftCalendarId: c.id }),
  };
}

/** CalDAV (C4): no redirect, the account is linked in a dialog (CalDavDialog). */
const caldavProvider = (): Provider => ({
  id: 'caldav',
  label: 'CalDAV',
  configured: has('caldav'),
  leaveBody: '',
  disconnectBody: 'Se dejarán de mostrar sus calendarios en la pantalla y Marco borrará la contraseña.',
  connectPath: '',
  accounts: async () => (await api.caldavAccounts()).map((a) => ({ email: a.id, name: a.user, caldav: a })),
  calendars: async (id) => (await api.caldavCalendars(id)).map((c) => ({ id: c.url, name: c.name, color: c.color })),
  remove: (id) => api.removeCaldavAccount(id),
  accountOf: (s) => (s.type === 'caldav' ? s.caldavAccount : undefined),
  calendarOf: (s) => (s.type === 'caldav' ? s.caldavUrl : undefined),
  newSource: (id, c) => ({ type: 'caldav', caldavAccount: id, caldavUrl: c.id }),
});

/** One linked account of any provider, as listed in the card. */
interface Linked extends LinkedAccount {
  provider: ProviderId;
}
const linkKey = (a: { provider: ProviderId; email: string }) => `${a.provider}:${a.email}`;

/**
 * Linked accounts (Google, Microsoft and CalDAV) in one card: "Link account" asks which provider, and every linked
 * account is listed one below the other with its calendars to pick from. Apple iCloud is always in the chooser: a CalDAV
 * account, or the guide to add a calendar's public link as an iCal source (no account to link, no server credentials).
 */
function LinkedAccounts({ cfg, set, dirty, save, me }: SectionProps) {
  const all = [googleProvider(me), microsoftProvider(me), caldavProvider()];
  const providers = all.filter((p) => p.configured);
  /** Google and Microsoft need an app of their own on the server; CalDAV does not */
  const oauth = providers.filter((p) => p.id !== 'caldav');
  const withCaldav = providers.length > oauth.length;
  const byId = (id: ProviderId) => all.find((p) => p.id === id)!;
  const configuredKey = providers.map((p) => p.id).join(',');
  const [accounts, setAccounts] = useState<Linked[] | null>(null);
  const [cals, setCals] = useState<Record<string, LinkedCalendar[] | 'error' | undefined>>({});
  const [err, setErr] = useState('');
  const [icloud, setIcloud] = useState(false);
  const [caldav, setCaldav] = useState<{ preset?: CaldavPreset; account?: CaldavAccount } | null>(null);

  const load = async () => {
    const lists = await Promise.allSettled(providers.map(async (p) => (await p.accounts()).map((a) => ({ ...a, provider: p.id }) as Linked)));
    const list = lists.flatMap((r) => (r.status === 'fulfilled' ? r.value : []));
    const failed = lists.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    setAccounts(list);
    setErr(failed ? (failed.reason as ApiError).message : '');
    for (const a of list) {
      byId(a.provider)
        .calendars(a.email)
        .then((c) => setCals((m) => ({ ...m, [linkKey(a)]: c })))
        .catch(() => setCals((m) => ({ ...m, [linkKey(a)]: 'error' })));
    }
  };
  useEffect(() => {
    if (providers.length) load();
    else setAccounts([]);
  }, [configuredKey]);

  const go = async (p: Provider, account = '') => {
    if (await connectOutside('calendars/cal-accounts')) return;
    if (dirty) {
      const ok = await confirmDialog({
        title: t('Guardar cambios antes de continuar'),
        body: t(p.leaveBody),
        confirm: t('Guardar y continuar'),
      });
      if (!ok) return;
      if (!(await save())) return;
    }
    window.location.href = account ? `${p.connectPath}?account=${encodeURIComponent(account)}` : p.connectPath;
  };

  /** Ask which provider (Apple iCloud is always there); with no account provider set up, straight to the iCloud guide. */
  const connect = async () => {
    if (!providers.length) return setIcloud(true);
    if (!oauth.length) return setCaldav({});
    const choice = await choiceDialog<ProviderId | 'apple'>({
      title: t('Vincular cuenta'),
      body: t('¿Qué cuenta quieres vincular?'),
      choices: [
        ...oauth.map((p) => ({ value: p.id, label: p.label, kind: 'default' as const, icon: p.id as 'google' | 'microsoft' })),
        { value: 'apple' as const, label: 'Apple iCloud', kind: 'default' as const, icon: 'apple' as const },
        ...(withCaldav ? [{ value: 'caldav' as const, label: t('Fastmail, Nextcloud y otros (CalDAV)'), kind: 'default' as const, icon: 'calendar' as const }] : []),
      ],
      closeX: true,
    });
    if (choice === 'apple') return withCaldav ? setCaldav({ preset: 'icloud' }) : setIcloud(true);
    if (choice === 'caldav') return setCaldav({ preset: 'fastmail' });
    if (choice) await go(byId(choice));
  };

  const ofAccount = (s: CalendarSource, a: Linked) => byId(a.provider).accountOf(s) === a.email;
  const isOn = (a: Linked, id: string) => cfg.calendar.sources.some((s) => ofAccount(s, a) && byId(a.provider).calendarOf(s) === id);

  const disconnect = async (a: Linked) => {
    const p = byId(a.provider);
    const ok = await confirmDialog({
      title: t('Desvincular {email}', { email: a.caldav ? a.caldav.user : a.email }),
      body: t(p.disconnectBody),
      confirm: t('Desvincular'),
      danger: true,
    });
    if (!ok) return;
    try {
      await p.remove(a.email);
      set((d) => {
        d.calendar.sources = d.calendar.sources.filter((s) => !ofAccount(s, a));
        // its Microsoft To Do or Google Tasks lists go too
        if (a.provider === 'microsoft' && d.todo.lists) d.todo.lists = d.todo.lists.filter((l) => l.type !== 'microsoft' || l.microsoftAccount !== a.email);
        if (a.provider === 'google' && d.todo.lists) d.todo.lists = d.todo.lists.filter((l) => l.type !== 'google' || l.googleAccount !== a.email);
      });
      toast(t('Cuenta desvinculada. Guarda para aplicar los cambios en los calendarios.'), 'info');
      load();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    }
  };

  const toggleCal = (a: Linked, c: LinkedCalendar, on: boolean) =>
    set((d) => {
      const p = byId(a.provider);
      if (on) {
        if (isOn(a, c.id) || atLimit('sources', d.calendar.sources.length)) return;
        d.calendar.sources.push({
          id: uid('c'),
          type: p.id,
          name: c.name,
          color: c.color && /^#[0-9a-f]{6}$/i.test(c.color) ? c.color : nextColor(d.calendar.sources),
          emoji: '',
          kind: guessKind(`${c.name} ${c.id}`),
          enabled: true,
          refreshMin: 5,
          ...p.newSource(a.email, c),
        } as CalendarSource);
      } else {
        d.calendar.sources = d.calendar.sources.filter((s) => !(ofAccount(s, a) && p.calendarOf(s) === c.id));
      }
    });

  const desc = withCaldav
    ? t('Vincula una cuenta y elige qué calendarios mostrar: {list}…', { list: [...oauth.map((p) => p.label), 'iCloud', 'Fastmail', 'Nextcloud'].join(', ') })
    : providers.length > 1
      ? t('Vincula cuentas de Google o de Microsoft (Outlook.com, Hotmail, Microsoft 365) y elige qué calendarios mostrar.')
      : providers[0]?.id === 'microsoft'
        ? t('Vincula una cuenta de Outlook.com, Hotmail o Microsoft 365 y elige qué calendarios mostrar.')
        : providers[0]?.id === 'google'
          ? t('Vincula una cuenta de Google y elige qué calendarios mostrar.')
          : t('Añade un calendario de Apple iCloud con su enlace público.');
  const hasMicrosoft = !!accounts?.some((a) => a.provider === 'microsoft');

  return (
    <Card
      title={t('Cuentas vinculadas')}
      id="cal-accounts"
      scope="global"
      icon="link"
      desc={desc}
      actions={
        <Button icon="plus" variant="primary" size="sm" onClick={connect}>
          {providers.length ? t('Vincular cuenta') : t('Añadir iCloud')}
        </Button>
      }
    >
      {icloud && (
        <ICloudGuide
          onClose={() => setIcloud(false)}
          onAdd={(name, url) => set((d) => pushIcs(d, name, url, 'generic'))}
          exists={(url) => cfg.calendar.sources.some((s) => s.type === 'ics' && !!s.url && icloudUrl(s.url) === url)}
          disabled={atLimit('sources', cfg.calendar.sources.length)}
          note={<LimitNote name="sources" count={cfg.calendar.sources.length} />}
        />
      )}
      {caldav && (
        <CalDavDialog
          {...caldav}
          onClose={() => setCaldav(null)}
          onDone={() => {
            setCaldav(null);
            toast(t('Cuenta vinculada. Elige qué calendarios mostrar.'));
            void load();
          }}
          onPublicLink={() => {
            setCaldav(null);
            setIcloud(true);
          }}
        />
      )}
      {oauth.length === 0 && (
        (offers('googleCalendar') || offers('microsoftCalendar')) && (
          <Callout kind={withCaldav ? 'info' : 'warn'}>
            {has('haApp') ? t('Para vincular cuentas, añade los datos de tu app de Google o de Microsoft en la configuración de la app de Marco, en Home Assistant. Si esos calendarios ya están en Home Assistant, es más fácil añadirlos desde ahí.') : t('Para vincular cuentas, añade GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET (Google) o MICROSOFT_CLIENT_ID y MICROSOFT_CLIENT_SECRET (Microsoft) al archivo .env y reinicia. Mientras tanto puedes usar la URL iCal secreta de tu calendario.')}
          </Callout>
        )
      )}
      {!providers.length ? null : accounts === null ? (
        <div class="skeleton-list">
          <div class="skeleton" />
          <div class="skeleton" />
        </div>
      ) : accounts.length === 0 ? (
        <Empty icon="calendar" title={err ? t('No se pudieron cargar las cuentas') : t('Ninguna cuenta vinculada')}>
          {err ||
            (withCaldav
              ? t('Pulsa “Vincular cuenta” para elegir los calendarios de una cuenta. Marco solo los lee, salvo que le dejes escribir en uno.')
              : providers.length > 1
              ? t('Pulsa “Vincular cuenta” para dar acceso de solo lectura a tu calendario de Google o de Outlook.')
              : providers[0].id === 'microsoft'
                ? t('Pulsa “Vincular cuenta” para dar acceso de solo lectura a tu calendario de Outlook.')
                : t('Pulsa “Vincular cuenta” para dar acceso de solo lectura a tu Google Calendar.'))}
        </Empty>
      ) : (
        <div class="gaccounts">
          {accounts.map((a) => {
            const list = cals[linkKey(a)];
            return (
              <div class="gaccount">
                <div class="gaccount__head">
                  {a.picture ? <img class="avatar" src={a.picture} alt="" referrerpolicy="no-referrer" /> : <span class="avatar avatar--letter">{(a.name || a.email)[0].toUpperCase()}</span>}
                  <div class="gaccount__who">
                    <strong>{a.name || a.email}</strong>
                    <span class="muted small">
                      {a.provider === 'microsoft' ? <MicrosoftLogo size={12} /> : a.provider === 'google' ? <GoogleG size={12} /> : null} {byId(a.provider).label}
                      {a.caldav ? ` · ${a.caldav.host}` : a.name && a.name !== a.email ? ` · ${a.email}` : ''}
                    </span>
                  </div>
                  <Button size="sm" variant="ghost" icon="x" onClick={() => disconnect(a)}>
                    {t('Desvincular')}
                  </Button>
                </div>
                {a.provider === 'microsoft' && a.tasks === false && (
                  <Callout kind="info">
                    {t('Vuelve a vincular la cuenta para ver tus listas de To Do.')}{' '}
                    <Button size="sm" variant="ghost" icon="link" onClick={() => go(byId('microsoft'), a.email)}>
                      {t('Volver a vincular')}
                    </Button>
                  </Callout>
                )}
                {list === undefined ? (
                  <div class="skeleton" />
                ) : list === 'error' && a.caldav ? (
                  <Callout kind="error">
                    {t('No se pudo leer la lista de calendarios. Si has cambiado la contraseña, escríbela otra vez.')}{' '}
                    <Button size="sm" variant="ghost" icon="key" onClick={() => setCaldav({ account: a.caldav })}>
                      {t('Volver a conectar')}
                    </Button>
                  </Callout>
                ) : list === 'error' ? (
                  <Callout kind="error">{t('No se pudo leer la lista de calendarios. Vuelve a vincular la cuenta.')}</Callout>
                ) : (
                  <ul class="gcal-list">
                    {list.map((c) => {
                      const on = isOn(a, c.id);
                      return (
                        <li>
                          <label class={`gcal ${on ? 'is-on' : ''}`}>
                            <input type="checkbox" checked={on} disabled={!on && atLimit('sources', cfg.calendar.sources.length)} onChange={(e) => toggleCal(a, c, e.currentTarget.checked)} />
                            <span class="check-box">
                              <Icon name="check" size={12} />
                            </span>
                            <span class="dot-color" style={{ background: c.color || '#888' }} />
                            <span class="gcal__name">{c.name}</span>
                            {c.owner && <span class="muted small">{c.owner}</span>}
                            {c.primary && <span class="badge badge--soft">{t('Principal')}</span>}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
      {hasMicrosoft && (
        <p class="muted small">
          {t('Para retirar el permiso también en Microsoft:')}{' '}
          <a href="https://account.live.com/consent/Manage" target="_blank" rel="noopener noreferrer">
            {t('cuenta personal')}
          </a>
          {' · '}
          <a href="https://myapps.microsoft.com" target="_blank" rel="noopener noreferrer">
            {t('cuenta del trabajo o del centro educativo')}
          </a>
        </p>
      )}
    </Card>
  );
}

/** Per-screen: which sources this screen shows (`calendar.sourceIds`: null = all, incl. new ones). */
function ScreenSourcesCard({ cfg, set, full }: SectionProps) {
  const ids = cfg.calendar.sourceIds ?? null;
  const opts = allSourceOptions(full, { includeDisabled: true });
  const disabled = new Set(full.calendar.sources.filter((s) => !s.enabled).map((s) => s.id));
  if (!full.localEvents.enabled) disabled.add('local');
  if (!full.birthdays.enabled) disabled.add('birthdays');
  const all = ids === null;
  const toggle = (id: string, on: boolean) =>
    set((d) => {
      const cur = d.calendar.sourceIds ?? opts.map((o) => o.id);
      d.calendar.sourceIds = on ? [...new Set([...cur, id])] : cur.filter((x) => x !== id);
    });
  return (
    <Card
      id="cal-screen-sources"
      scope="screen"
      title={t('Calendarios en esta pantalla')}
      icon="eye"
      desc={full.screens.length > 1 ? t('Por ejemplo: la cocina solo con la familia y los cumpleaños; la entrada con las reservas.') : t('Elige qué calendarios se muestran.')}
    >
      <Segmented
        full
        value={all ? 'all' : 'some'}
        options={[
          { value: 'all', label: t('Todos los calendarios') },
          { value: 'some', label: t('Solo algunos') },
        ]}
        onChange={(v) => set((d) => void (d.calendar.sourceIds = v === 'all' ? null : opts.filter((o) => !disabled.has(o.id)).map((o) => o.id)))}
      />
      {all ? (
        <p class="muted small">{t('Se muestran todos los calendarios activos, también los que añadas en el futuro.')}</p>
      ) : (
        <ul class="gcal-list screen-src-list">
          {opts.map((o) => {
            const on = (ids ?? []).includes(o.id);
            return (
              <li>
                <label class={`gcal ${on ? 'is-on' : ''} ${disabled.has(o.id) ? 'is-dim' : ''}`}>
                  <input type="checkbox" checked={on} onChange={(e) => toggle(o.id, e.currentTarget.checked)} />
                  <span class="check-box">
                    <Icon name="check" size={12} />
                  </span>
                  <span class="dot-color" style={{ background: o.color }} />
                  <span class="gcal__name">
                    {o.emoji ? `${o.emoji} ` : ''}
                    {o.name}
                  </span>
                  {disabled.has(o.id) && <span class="badge badge--soft">{t('Desactivado')}</span>}
                  {(o.id === 'local' || o.id === 'birthdays') && !builtinNameClashes(full, o.id) && <span class="badge badge--soft">{o.id === 'local' ? t('Eventos locales') : t('Cumpleaños')}</span>}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {!all && (ids ?? []).length === 0 && <Callout kind="warn">{t('No has marcado ningún calendario: esta pantalla no mostrará eventos.')}</Callout>}
    </Card>
  );
}

export function CalendarsSection(props: SectionProps) {
  const { cfg, set, errors } = props;
  const c = cfg.calendar;
  const sources = c.sources as Source[];
  const move = (from: number, to: number) => set((d) => void (d.calendar.sources = moveItem(d.calendar.sources, from, to)));
  const reorder = useReorder(move);

  const atMax = atLimit('sources', sources.length);
  const googleCanConnect = googleProvider(props.me).configured;
  const addIcs = (name = '', url = '', kind: SourceKind = 'generic') => set((d) => pushIcs(d, name, url, kind));

  // ---- each calendar's last read, and which rows are open
  const savedIds = new Set(props.saved.calendar.sources.map((s) => s.id));
  const [status, setStatus] = useState<Map<string, SourceStatus>>(() => new Map());
  // a calendar with an address to fill in opens by itself; so does one that fails, once, when that is first known
  const isNew = (s: Source) => s.type === 'ics' && !savedIds.has(s.id);
  const [open, setOpen] = useState<Set<string>>(() => new Set(sources.filter(isNew).map((s) => s.id)));
  const openAlso = (ids: string[]) => ids.length && setOpen((o) => new Set([...o, ...ids]));
  const known = useRef(new Set(sources.map((s) => s.id)));
  const failedOnce = useRef(new Set<string>());
  const revision = props.saved.revision;
  useEffect(() => {
    let live = true;
    const load = () =>
      api.status().then(
        (st) => {
          if (!live) return;
          setStatus(new Map(st.sources.map((s) => [s.id, s])));
          const failed = st.sources.filter((s) => s.enabled !== false && !s.ok && s.error && !failedOnce.current.has(s.id)).map((s) => s.id);
          failed.forEach((id) => failedOnce.current.add(id));
          openAlso(failed);
        },
        () => undefined,
      );
    void load();
    // a save starts a download: its result is there a moment later
    const soon = window.setTimeout(load, 3000);
    const id = window.setInterval(load, 30_000);
    return () => {
      live = false;
      clearTimeout(soon);
      clearInterval(id);
    };
  }, [revision]);
  useEffect(() => {
    const added = sources.filter((s) => !known.current.has(s.id));
    added.forEach((s) => known.current.add(s.id));
    openAlso(added.filter(isNew).map((s) => s.id));
  }, [sources]);
  // an error opens the row it belongs to, and the row stays open once it is fixed
  const wrong = sources.filter((s) => ['name', 'color', 'url', 'refreshMin'].some((k) => errors[`source.${s.id}.${k}`])).map((s) => s.id);
  useEffect(() => void openAlso(wrong), [wrong.join()]);
  const writes = useWriteStates(props.saved);
  const toggle = (id: string) =>
    setOpen((o) => {
      const n = new Set(o);
      if (!n.delete(id)) n.add(id);
      return n;
    });

  const removeSource = async (s: Source) => {
    const ok = await confirmDialog({ title: t('Eliminar “{name}”', { name: s.name || 'calendario' }), body: t('Sus eventos dejarán de mostrarse.'), confirm: t('Eliminar'), danger: true });
    if (ok) set((d) => void (d.calendar.sources = d.calendar.sources.filter((x) => x.id !== s.id)));
  };

  return (
    <>
      <PageHeader
        title={t('Calendarios')}
        desc={
          offers('microsoftCalendar')
            ? offers('googleCalendar')
              ? t('Conecta calendarios iCal, Google y Microsoft, y decide cómo se muestran.')
              : t('Conecta calendarios iCal y Microsoft, y decide cómo se muestran.')
            : offers('googleCalendar')
              ? t('Conecta calendarios iCal y Google, y decide cómo se muestran.')
              : t('Conecta calendarios iCal y decide cómo se muestran.')
        }
      />

      <Card
        title={t('Calendarios conectados')}
        id="cal-sources"
        scope="global"
        icon="link"
        desc={t('Cada calendario tiene su color y emoji. El orden define la prioridad en la leyenda.')}
        actions={
          <Button icon="plus" variant="primary" size="sm" disabled={atMax} onClick={() => addIcs()}>
            {t('Añadir URL iCal')}
          </Button>
        }
      >
        {sources.length === 0 ? (
          <Empty icon="calendar" title={t('Aún no hay calendarios')}>
            {offers('googleCalendar') && offers('microsoftCalendar')
              ? t('Pega la URL .ics de tu calendario (Airbnb, Booking, Google, iCloud, Outlook…) o vincula una cuenta de Google o de Microsoft.')
              : offers('googleCalendar')
                ? t('Pega la URL .ics de tu calendario (Airbnb, Booking, Google, iCloud, Outlook…) o vincula una cuenta de Google.')
                : offers('microsoftCalendar')
                  ? t('Pega la URL .ics de tu calendario (Airbnb, Booking, Google, iCloud, Outlook…) o vincula una cuenta de Microsoft.')
                  : t('Pega la URL .ics de tu calendario (Airbnb, Booking, Google, iCloud, Outlook…).')}
          </Empty>
        ) : (
          <div class="src-list">
            {sources.map((s, i) => (
              <SourceRow
                key={s.id}
                src={s}
                index={i}
                count={sources.length}
                errors={errors}
                status={status.get(s.id)}
                saved={savedIds.has(s.id)}
                open={open.has(s.id)}
                onToggle={() => toggle(s.id)}
                reorder={reorder}
                move={move}
                googleCanConnect={googleCanConnect}
                write={writes[s.id]}
                dirty={props.dirty}
                save={props.save}
                remove={() => removeSource(s)}
                update={(fn) =>
                  set((d) => {
                    const target = d.calendar.sources.find((x) => x.id === s.id);
                    if (target) fn(target as Source);
                  })
                }
              />
            ))}
          </div>
        )}
        <LimitNote name="sources" count={sources.length} />
        <div class="quick-add">
          <span class="muted small">{t('Añadir rápido:')}</span>
          {HOLIDAY_PRESETS.filter((p) => !sources.some((s) => s.url === p.url)).map((p) => (
            <button type="button" class="pill" disabled={atMax} onClick={() => addIcs(t(p.name), p.url, 'holidays')}>
              🎉 {t(p.name)}
            </button>
          ))}
          <button type="button" class="pill" disabled={atMax} onClick={() => addIcs('Airbnb', '', 'airbnb')}>
            🏠 {t('Reservas Airbnb')}
          </button>
        </div>
        <div id="cal-merge">
          <ToggleRow
            icon="🧩"
            label={t('Juntar eventos repetidos')}
            hint={t('Si el mismo evento está en varios calendarios, sale una sola vez. Se queda el del calendario que va primero en la lista.')}
            checked={c.mergeDuplicates === true}
            onChange={(v) => set((d) => void (d.calendar.mergeDuplicates = v))}
          />
        </div>
      </Card>

      {has('homeassistant') && props.cfg.homeassistant.enabled && <HaCalendarsCard {...props} colorOf={nextColor} />}

      <LinkedAccounts {...props} />

      <ScreenSourcesCard {...props} />

      <Card id="cal-view" scope="screen" title={t('Vista del calendario')} icon="calendar">
        <ToggleRow label={t('Mostrar calendario')} checked={c.enabled} onChange={(v) => set((d) => void (d.calendar.enabled = v))} />
        <div class={`stack ${c.enabled ? '' : 'is-disabled'}`}>
          <div class="grid grid--2">
            <Field label={t('Tipo de vista')}>
              <Segmented
                full
                value={c.view}
                options={[
                  { value: 'month', label: t('Mensual') },
                  { value: 'week', label: t('Semanal') },
                  { value: 'agenda', label: t('Agenda') },
                ]}
                onChange={(v) => set((d) => void (d.calendar.view = v))}
              />
            </Field>
            <Field
              label={t('El calendario empieza en')}
              hint={c.startOn === 'today' ? t('Sin días pasados: el calendario empieza siempre por hoy y avanza un día cada medianoche.') : undefined}
            >
              <Segmented<number | 'today'>
                full
                value={c.startOn === 'today' ? 'today' : c.weekStart}
                options={[
                  { value: 1, label: t('Lunes') },
                  { value: 0, label: t('Domingo') },
                  { value: 'today', label: t('Hoy') },
                ]}
                onChange={(v) =>
                  set((d) => {
                    // weekStart stays as it was with 'today' (the menus of the week still start on it)
                    if (v === 'today') d.calendar.startOn = 'today';
                    else {
                      d.calendar.startOn = 'week';
                      d.calendar.weekStart = v;
                    }
                  })
                }
              />
            </Field>
            <WeeksField cfg={props.cfg} set={set} error={errors['calendar.weeks']} />
            {c.view !== 'agenda' && props.cfg.layout.preset !== 'agenda' && (
              <WeekdaysField cfg={props.cfg} set={set} error={errors['calendar.weekdays']} />
            )}
            <EventStyleField cfg={props.cfg} set={set} />
            {c.view !== 'agenda' && props.cfg.layout.preset !== 'agenda' && <GridLinesField cfg={props.cfg} set={set} />}
            {c.view !== 'agenda' && props.cfg.layout.preset !== 'agenda' && <EventFillField cfg={props.cfg} set={set} />}
            {(c.view === 'agenda' || props.cfg.layout.preset === 'agenda') && <AgendaDaysField cfg={props.cfg} set={set} />}
            <PastEventsField cfg={props.cfg} set={set} />
            <Field
              label={t('Máx. eventos visibles por día')}
              hint={
                c.eventStyle === 'cards'
                  ? t('Con tarjetas, cada día muestra las que caben en su alto. Este número cuenta para elegir las semanas en Auto.')
                  : c.compactBusyDays === true
                    ? t('Los días con más eventos pasan a líneas cortas y los muestran todos. Con 3 o 4, los días normales se ven grandes.')
                    : t('Los eventos que no caben se muestran por turnos o con “+N”.')
              }
              error={errors['calendar.maxEventsPerDay']}
            >
              <Slider value={c.maxEventsPerDay} min={1} max={8} step={1} onChange={(v) => set((d) => void (d.calendar.maxEventsPerDay = v))} />
            </Field>
          </div>
          <div class="toggle-grid">
            <ToggleRow icon="📍" label={t('Ubicación del evento')} checked={c.showLocation} onChange={(v) => set((d) => void (d.calendar.showLocation = v))} />
            <ToggleRow icon="⏱️" label={t('Hora de fin')} checked={c.showEndTime} onChange={(v) => set((d) => void (d.calendar.showEndTime = v))} />
            <ToggleRow icon="🔢" label={t('“Día X de Y” en eventos largos')} checked={c.showDayXofY} onChange={(v) => set((d) => void (d.calendar.showDayXofY = v))} />
            <ToggleRow icon="🏷️" label={t('Leyenda de calendarios')} checked={c.showLegend} onChange={(v) => set((d) => void (d.calendar.showLegend = v))} />
            <ToggleRow icon="⏭️" label={t('Solo eventos actuales y futuros')} checked={c.hidePast} onChange={(v) => set((d) => void (d.calendar.hidePast = v))} />
            <ToggleRow
              icon="↔️"
              label={t('Desplazar los textos largos')}
              hint={t('Los títulos que no caben se deslizan despacio para leerlos enteros: en el calendario, junto al reloj, en las cuentas atrás y en las noticias. Los que ocupan varias líneas suben línea a línea.')}
              checked={c.marquee !== false}
              onChange={(v) => set((d) => void (d.calendar.marquee = v))}
            />
            <ToggleRow
              icon="🔁"
              label={t('Rotar los días con muchos eventos')}
              hint={t('Si en un día no caben todos, se van mostrando por turnos.')}
              checked={c.rotateBusyDays !== false}
              onChange={(v) => set((d) => void (d.calendar.rotateBusyDays = v))}
            />
            <ToggleRow
              icon="🗜️"
              label={t('Días llenos en compacto')}
              hint={
                c.eventStyle === 'cards'
                  ? t('Con el estilo de tarjetas no se usa: las tarjetas ya se apilan en cada día.')
                  : t('Si en un día no caben sus eventos, se muestran en líneas pequeñas, y las semanas con más eventos ocupan más alto. Lo que aun así no cabe se muestra por turnos o con “+N”.')
              }
              checked={c.compactBusyDays === true}
              onChange={(v) => set((d) => void (d.calendar.compactBusyDays = v))}
            />
          </div>
        </div>
      </Card>
    </>
  );
}
