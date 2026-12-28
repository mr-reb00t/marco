// The services Marco can connect, for the Conexiones page (sections/Connections.tsx) and the search. Adding one is adding
// one object to CONNECTIONS (use defineConnection, so `state` knows what `load` returns):
//
//   defineConnection({
//     id: 'caldav', name: 'CalDAV', desc: 'Lee y escribe…', icon: 'calendar', group: 'calendars', feature: 'caldav',
//     route: 'calendars/cal-caldav',
//     load: () => api.caldavAccounts(),
//     state: (ctx, accounts) => (accounts.length ? connected(accounts.map((a) => a.name)) : OFF),
//   })
//
// `desc` and a `name` that is not a brand are Spanish t() keys. `state` is pure: it reads the SAVED config and what the
// server answered, and returns the reason (already translated) when something needs attention.
import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { AdminStatus, AuthMeResponse, CalendarSource, SourceStatus, StoredConfig, TodoList, WeatherKeyStatus } from '../shared/types';
import { api } from './api';
import { fetchErrorText } from './apiErrors';
import { StocksKeyField } from './builder/DataPickers';
import { has, hasFeature, isSelfHosted, offersGoogleTasks, type Caps } from './caps';
import type { IconName } from './components/icons';
import { t } from './i18n';
import { allowed, type Gate } from './navFilter';
import { isAssistant } from './sections/Assistants';
import { CommuteApiKey } from './sections/CommuteWidget';
import { HA_REASONS } from './sections/HomeAssistant';
import { immichErrorText } from './sections/Immich';
import { mqttErrorText } from './mqttText';
import { folderErrorText } from './sections/PhotoFolders';
import { mealieErrorText } from './sections/MealieCard';
import { EntsoeToken } from './sections/PriceWidget';
import { todoErrorText } from './sections/Status';
import { WX_ERRORS } from './sections/Weather';

export type ConnGroup = 'calendars' | 'lists' | 'home' | 'media' | 'data';
export const CONN_GROUPS: readonly { id: ConnGroup; label: string }[] = [
  { id: 'calendars', label: 'Calendarios' },
  { id: 'lists', label: 'Tareas y menús' },
  { id: 'home', label: 'Casa y otros sistemas' },
  { id: 'media', label: 'Fotos y música' },
  { id: 'data', label: 'Tiempo, noticias y datos' },
];

export type ConnState =
  /** `detail`: what is connected (an account, an address…) */
  | { kind: 'ok'; detail?: string }
  /** `reason`: what is wrong, in a sentence */
  | { kind: 'attention'; reason: string }
  | { kind: 'off' };

/** What every entry may read: the saved config, the session and the server's own health data. */
export interface ConnCtx {
  cfg: StoredConfig;
  me: AuthMeResponse;
  /** calendars with their last download, null when they could not be read */
  sources: SourceStatus[] | null;
  /** dashboard codes (DashboardResponse.warnings) */
  warnings: string[];
  status: AdminStatus | null;
}

export interface Connection<T = unknown> {
  id: string;
  name: string;
  desc: string;
  icon: IconName;
  group: ConnGroup;
  /** not listed when the server does not offer it */
  feature?: Gate;
  when?: (caps: Caps, me: AuthMeResponse) => boolean;
  /** the page (and card) where it is connected and set up */
  route: string;
  /** settings that open in a dialog here instead (a key with no page of its own) */
  dialog?: () => ComponentChildren;
  load?: () => Promise<T>;
  state: (ctx: ConnCtx, data: T) => ConnState;
}
export const defineConnection = <T,>(c: Connection<T>): Connection => c as Connection;

export const OFF: ConnState = { kind: 'off' };
export const connected = (what: readonly (string | undefined)[] = []): ConnState => ({ kind: 'ok', detail: [...new Set(what.filter(Boolean))].join(', ') });
export const attention = (reason: string): ConnState => ({ kind: 'attention', reason });

/** Why a download failed, in words: a known code, or what a self-hosted server reports ("fetch failed", "HTTP 404"). */
function downloadError(error: string | null | undefined): string {
  const e = error ?? '';
  const http = /^HTTP (\d{3})/.exec(e)?.[1];
  const code = http ? (http === '404' || http === '410' ? 'http_not_found' : http === '401' || http === '403' ? 'http_denied' : 'http_error') : /timeout|timed out|aborted/i.test(e) ? 'timeout' : /^fetch failed$/i.test(e) ? 'fetch_failed' : e;
  return fetchErrorText(code) || t('No se pudo descargar.');
}

/** The first enabled calendar of these whose last download failed, as "name: reason". */
function calendarProblem(ctx: ConnCtx, list: readonly CalendarSource[]): string {
  for (const s of list) {
    const st = s.enabled ? ctx.sources?.find((x) => x.id === s.id) : undefined;
    if (st && !st.ok && st.lastFetch) return `${s.name || t('Calendario')}: ${downloadError(st.error)}`;
  }
  return '';
}
const calendars = (ctx: ConnCtx, list: CalendarSource[]): ConnState => {
  if (!list.length) return OFF;
  const bad = calendarProblem(ctx, list);
  return bad ? attention(bad) : connected(list.map((s) => s.name));
};
const isICloud = (s: CalendarSource) => /^(https?|webcals?):\/\/[^/]*\bicloud\.com(\.cn)?\//i.test(s.url ?? '');
const icsOf = (c: StoredConfig) => c.calendar.sources.filter((s) => s.type === 'ics');

/** An account provider: its linked accounts, a lost permission (dashboard warning) or a calendar that fails. */
function accounts(ctx: ConnCtx, type: CalendarSource['type'], emails: string[], warning: string, lost: string): ConnState {
  if (ctx.warnings.includes(warning)) return attention(t(lost));
  const bad = calendarProblem(ctx, ctx.cfg.calendar.sources.filter((s) => s.type === type));
  return bad ? attention(bad) : emails.length ? connected(emails) : OFF;
}

/** The task lists picked from one service. */
function taskLists(ctx: ConnCtx, type: TodoList['type']): ConnState {
  const lists = (ctx.cfg.todo.lists ?? []).filter((l) => l.type === type && l.enabled);
  for (const l of lists) {
    const st = ctx.status?.todo?.find((x) => x.id === l.id);
    if (st?.error) return attention(`${l.name}: ${todoErrorText(st.error)}`);
  }
  return lists.length ? connected(lists.map((l) => l.name)) : OFF;
}

const WEATHER_NAMES: Record<string, string> = { 'open-meteo': 'Open-Meteo', 'met-norway': 'MET Norway', 'pirate-weather': 'Pirate Weather', homeassistant: 'Home Assistant' };

function EntsoeDialog() {
  const [st, setSt] = useState<WeatherKeyStatus | null>(null);
  useEffect(() => void api.pricesToken().then(setSt, () => undefined), []);
  return <EntsoeToken st={st} setSt={setSt} />;
}

export const CONNECTIONS: readonly Connection[] = [
  // ---- calendars
  defineConnection({
    id: 'google', name: 'Google Calendar', desc: 'Los calendarios de tus cuentas de Google.', icon: 'google', group: 'calendars',
    feature: 'googleCalendar', route: 'calendars/cal-accounts',
    load: () => api.googleAccounts(),
    state: (ctx, list) => accounts(ctx, 'google', list.map((a) => a.email), 'google_auth_failed', 'Una cuenta de Google ha perdido el acceso. Vuelve a vincularla.'),
  }),
  defineConnection({
    id: 'microsoft', name: 'Outlook y Microsoft 365', desc: 'Los calendarios de Outlook.com, Hotmail o Microsoft 365.', icon: 'microsoft', group: 'calendars',
    feature: 'microsoftCalendar', route: 'calendars/cal-accounts',
    load: () => api.microsoftAccounts(),
    state: (ctx, list) => accounts(ctx, 'microsoft', list.map((a) => a.email), 'microsoft_auth_failed', 'Una cuenta de Microsoft ha perdido el acceso. Vuelve a vincularla.'),
  }),
  defineConnection({
    id: 'caldav', name: 'CalDAV', desc: 'Calendarios de iCloud, Fastmail, Nextcloud y otros servidores, con una contraseña de aplicación.', icon: 'calendar', group: 'calendars',
    feature: 'caldav', route: 'calendars/cal-accounts',
    load: () => api.caldavAccounts(),
    state: (ctx, list) => accounts(ctx, 'caldav', list.map((a) => `${a.user} (${a.host})`), 'caldav_auth_failed', 'Un servidor CalDAV ya no acepta la contraseña. Escríbela otra vez.'),
  }),
  defineConnection({
    id: 'icloud', name: 'Apple iCloud', desc: 'Un calendario de iCloud con su enlace público.', icon: 'apple', group: 'calendars',
    route: 'calendars/cal-accounts',
    state: (ctx) => calendars(ctx, icsOf(ctx.cfg).filter(isICloud)),
  }),
  defineConnection({
    id: 'ical', name: 'Calendarios iCal', desc: 'Cualquier dirección .ics: el colegio, Airbnb, Booking, los festivos…', icon: 'calendar', group: 'calendars',
    route: 'calendars/cal-sources',
    state: (ctx) => calendars(ctx, icsOf(ctx.cfg).filter((s) => !isICloud(s))),
  }),
  defineConnection({
    id: 'reader', name: 'Lectura de fotos y PDF', icon: 'sparkles', group: 'calendars',
    get desc() {
      return isSelfHosted() ? 'Un modelo de IA, con tu clave o en casa, propone los eventos de una circular o de una cita.' : 'Un modelo de IA, con tu clave, propone los eventos de una circular o de una cita.';
    },
    feature: 'eventImport', route: 'local/local-reader',
    load: () => api.eventImport(),
    state: ({ cfg }, st) => {
      if (!cfg.ai) return OFF;
      return st.info.ready ? connected([st.info.name]) : attention(st.key.otherUrl ? t('La clave guardada es de otro proveedor. Pon la de este.') : t('Falta la clave'));
    },
  }),
  // ---- to-do lists and meals
  defineConnection({
    id: 'todoist', name: 'Todoist', desc: 'Las tareas de los proyectos que elijas.', icon: 'checklist', group: 'lists',
    route: 'todo/todo-todoist',
    load: () => api.todoist(),
    state: (ctx, st) => {
      const lists = taskLists(ctx, 'todoist');
      if (!st.set) return lists.kind === 'off' ? OFF : attention(t('Falta el token de API'));
      return lists.kind === 'attention' ? lists : connected([st.name || st.email]);
    },
  }),
  defineConnection({
    id: 'google-tasks', name: 'Google Tasks', desc: 'Tus listas de Google Tasks, junto a las tareas de Marco.', icon: 'google', group: 'lists',
    when: (caps, me) => offersGoogleTasks(caps, me.googleConfigured), route: 'todo/todo-google',
    state: (ctx) => taskLists(ctx, 'google'),
  }),
  defineConnection({
    id: 'microsoft-todo', name: 'Microsoft To Do', desc: 'Tus listas de To Do, junto a las tareas de Marco.', icon: 'microsoft', group: 'lists',
    feature: 'microsoftCalendar', route: 'todo/todo-microsoft',
    state: (ctx) => taskLists(ctx, 'microsoft'),
  }),
  defineConnection({
    id: 'mealie', name: 'Mealie', desc: 'El plan de comidas de tu Mealie, con la foto de la cena.', icon: 'utensils', group: 'lists',
    feature: 'mealie', route: 'meals/meals-mealie',
    load: () => Promise.all([api.mealieToken(), api.mealieStatus()]),
    state: ({ cfg }, [token, st]) => {
      const url = cfg.family.meals.mealie?.url;
      if (!url) return OFF;
      if (!token.set) return attention(t('Falta el token de API'));
      if (token.otherUrl) return attention(t('El token guardado es de otra dirección. Guárdalo otra vez.'));
      return st.error ? attention(mealieErrorText(st.error)) : connected([url]);
    },
  }),
  // ---- the house and other systems
  defineConnection({
    id: 'homeassistant', name: 'Home Assistant', desc: 'Sensores, luces, persianas y cámaras de tu casa en las pantallas.', icon: 'home', group: 'home',
    feature: 'homeassistant', route: 'homeassistant/ha-conn',
    load: () => api.haStatus(),
    state: ({ cfg }, st) => {
      const ha = cfg.homeassistant;
      if (!ha.enabled) return OFF;
      // as a Home Assistant app Marco is connected to it with no address or token, until another one is typed
      if (!st.managed && (!ha.url || !st.tokenSaved)) return attention(t('Falta la URL o el token'));
      if (st.tokenForOtherUrl) return attention(t('El token guardado es de otra dirección. Guárdalo otra vez.'));
      return st.state === 'error' ? attention(t(HA_REASONS[st.reason ?? ''] ?? 'No se puede conectar con Home Assistant.')) : connected(st.managed ? [] : [ha.url]);
    },
  }),
  defineConnection({
    id: 'cameras', name: 'Cámaras', icon: 'camera', group: 'home',
    get desc() {
      return has('camerasLan') ? 'Cámaras IP sin Home Assistant: foto, MJPEG o go2rtc.' : 'Cámaras con una dirección https en internet que da una foto.';
    },
    feature: 'cameras', route: 'cameras/cameras-list',
    load: () => api.cameraCredentials(),
    state: ({ cfg }, cred) => {
      const list = cfg.cameras ?? [];
      const other = list.find((c) => cred[c.id]?.otherUrl);
      if (other) return attention(`${other.name}: ${t('la contraseña guardada es de otra dirección.')}`);
      return list.length ? connected(list.map((c) => c.name)) : OFF;
    },
  }),
  defineConnection({
    id: 'api', name: 'API y webhooks', desc: 'Home Assistant y tus scripts mandan avisos, valores y órdenes a las pantallas.', icon: 'code', group: 'home',
    feature: 'apiTokens', route: 'api',
    load: () => api.tokens(),
    state: (_, tokens) => (tokens.length ? connected(tokens.map((k) => k.name)) : OFF),
  }),
  defineConnection({
    id: 'mcp', name: 'Asistentes (MCP)', desc: 'Claude, ChatGPT o el asistente de Home Assistant leen la agenda y las listas, y apuntan lo que les pidas.', icon: 'sparkles', group: 'home',
    feature: 'mcp', when: (caps) => hasFeature(caps, 'apiTokens'), route: 'assistants',
    load: () => api.tokens(),
    state: (_, tokens) => {
      const list = tokens.filter(isAssistant);
      return list.length ? connected(list.map((k) => k.name)) : OFF;
    },
  }),
  defineConnection({
    id: 'mqtt', name: 'MQTT', desc: 'El estado de las pantallas en tu broker, y órdenes desde él.', icon: 'wifi', group: 'home',
    feature: 'mqtt', route: 'api/api-mqtt',
    load: () => api.mqtt(),
    state: ({ cfg }, st) => {
      if (!cfg.mqtt?.enabled) return OFF;
      if (st.password.otherUrl) return attention(t('La contraseña guardada es de otro broker o usuario. Escríbela otra vez.'));
      return st.error ? attention(mqttErrorText(st.error)) : connected([cfg.mqtt.host]);
    },
  }),
  // ---- photos and music
  defineConnection({
    id: 'immich', name: 'Immich', desc: 'Álbumes de tu biblioteca de Immich como fotos de fondo.', icon: 'image', group: 'media',
    feature: 'immich', route: 'immich/immich-conn',
    load: () => Promise.all([api.immichKey(), api.immichStatus()]),
    state: ({ cfg }, [key, st]) => {
      if (!cfg.immich?.enabled) return OFF;
      if (!cfg.immich.url || !key.set) return attention(immichErrorText(cfg.immich.url ? 'key_missing' : 'not_configured'));
      if (key.otherUrl) return attention(immichErrorText('key_other_url'));
      const bad = st.albums.find((a) => a.error);
      if (bad) return attention(immichErrorText(bad.error!));
      return st.albums.some((a) => a.missing) ? attention(t('Un álbum elegido ya no existe en Immich.')) : connected([cfg.immich.url]);
    },
  }),
  defineConnection({
    id: 'photo-folders', name: 'Carpetas de fotos', desc: 'Las fotos de un NAS o de una carpeta del servidor.', icon: 'folder', group: 'media',
    feature: 'photoFolders', route: 'photos/photos-folders',
    load: () => api.photoFolders(),
    state: ({ cfg }, st) => {
      const list = cfg.photoFolders ?? [];
      const bad = st.folders.find((f) => f.error || f.password.otherUrl);
      const name = list.find((f) => f.id === bad?.id)?.name ?? '';
      if (bad) return attention(`${name}: ${bad.error ? folderErrorText(bad.error) : t('La contraseña guardada es de otra dirección. Escríbela otra vez.')}`);
      return list.length ? connected(list.map((f) => f.name)) : OFF;
    },
  }),
  defineConnection({
    id: 'spotify', name: 'Spotify', desc: 'La canción que suena, con su portada.', icon: 'music', group: 'media',
    feature: 'spotify', route: 'spotify',
    load: () => api.spotify(),
    state: (_, st) => {
      if (!st.clientId) return OFF;
      if (st.appRefused) return attention(t('Spotify no acepta el Client Secret de tu app.'));
      const lost = st.accounts.find((a) => a.status === 'reconnect');
      if (lost) return attention(t('{name} ha perdido el acceso. Vuelve a conectarla.', { name: lost.name }));
      return st.accounts.length ? connected(st.accounts.map((a) => a.name)) : attention(t('Falta conectar una cuenta.'));
    },
  }),
  // ---- weather, news and data
  defineConnection({
    id: 'weather', name: 'Tiempo', desc: 'De dónde viene la previsión. La fuente normal es gratis y no pide clave.', icon: 'cloud', group: 'data',
    route: 'weather/wx-source',
    state: ({ cfg, status }) => {
      const w = status?.weather;
      return w && !w.ok && (w.error || w.errorCode) ? attention(t(WX_ERRORS[w.errorCode || 'http'])) : connected([WEATHER_NAMES[cfg.weather.provider]]);
    },
  }),
  defineConnection({
    id: 'news', name: 'Noticias (RSS)', desc: 'Titulares de los periódicos y blogs que elijas.', icon: 'news', group: 'data',
    feature: 'news', route: 'news/news-feeds',
    state: ({ cfg, status }) => {
      const feeds = cfg.news.feeds.filter((f) => f.enabled);
      if (!feeds.length) return OFF;
      return status?.news.error ? attention(downloadError(status.news.error)) : connected(feeds.map((f) => f.name));
    },
  }),
  defineConnection({
    id: 'commute', name: 'Google Maps', desc: 'Cuánto se tarda en llegar al trabajo o al colegio, con tráfico.', icon: 'pin', group: 'data',
    feature: 'commute', route: 'widgets', dialog: () => <CommuteApiKey />,
    load: () => api.commuteKey(),
    state: (_, key) => (key.set ? connected([`…${key.hint}`]) : OFF),
  }),
  defineConnection({
    id: 'stocks', name: 'Finnhub', desc: 'Cotizaciones para la tarjeta Bolsa.', icon: 'trend', group: 'data',
    // on Marco Cloud the key belongs to the service, not to the household
    when: (caps) => caps.edition !== 'cloud' && hasFeature(caps, 'stockQuotes') && hasFeature(caps, 'screenBuilder'), route: 'layout', dialog: () => <StocksKeyField />,
    load: () => api.stocksKey(),
    state: (_, key) => (key.set ? connected([`…${key.last4}`]) : OFF),
  }),
  defineConnection({
    id: 'entsoe', name: 'ENTSO-E', desc: 'Precios de la luz para las zonas sin fuente gratuita, o como respaldo.', icon: 'zap', group: 'data',
    feature: 'priceWidgets', route: 'widgets', dialog: () => <EntsoeDialog />,
    load: () => api.pricesToken(),
    state: (_, key) => (key.set ? connected([`…${key.hint}`]) : OFF),
  }),
];

/** The entries this server offers. */
export const offeredConnections = (caps: Caps, me: AuthMeResponse): Connection[] => CONNECTIONS.filter((c) => allowed(caps, c.feature) && (c.when?.(caps, me) ?? true));
