// Admin navigation metadata and the feature filters for the sidebar, the command palette and the settings
// search. Plain TypeScript with type-only imports, so the server tests can load it. App.tsx attaches the
// section components by id.
import type { AppConfig, FeatureName } from '../shared/types';
import type { IconName } from './components/icons';
import { hasFeature, offersAny, type Caps } from './caps';

/** One feature, or several (shown when at least one is on). */
export type Gate = FeatureName | readonly FeatureName[];

export type NavGroupId = 'home' | 'screen' | 'screens' | 'calendar' | 'todo' | 'family' | 'meals' | 'media' | 'alerts' | 'info' | 'widgets' | 'ha' | 'connect' | 'system';

/** An entry of the menu. A group with several pages shows them as tabs. */
export interface NavGroup {
  id: NavGroupId;
  label: string;
  icon: IconName;
}

/** The menu, in order: Home, the pages of the selected screen, then those of the whole house. */
export const NAV_GROUPS: readonly NavGroup[] = [
  { id: 'home', label: 'Inicio', icon: 'home2' },
  { id: 'screen', label: 'Esta pantalla', icon: 'layout' },
  { id: 'screens', label: 'Pantallas', icon: 'monitor' },
  { id: 'calendar', label: 'Calendario', icon: 'calendar' },
  { id: 'todo', label: 'Tareas y listas', icon: 'checklist' },
  { id: 'family', label: 'Familia', icon: 'users' },
  { id: 'meals', label: 'Menús', icon: 'utensils' },
  { id: 'media', label: 'Fotos y vídeos', icon: 'photos' },
  { id: 'alerts', label: 'Avisos', icon: 'megaphone' },
  { id: 'info', label: 'Tiempo y noticias', icon: 'cloud' },
  { id: 'widgets', label: 'Widgets', icon: 'widget' },
  { id: 'ha', label: 'Home Assistant', icon: 'home' },
  { id: 'connect', label: 'Conexiones', icon: 'link' },
  { id: 'system', label: 'Sistema', icon: 'settings' },
];

export interface NavMeta {
  id: string;
  label: string;
  /** the tab's text, when the label repeats the group's */
  tab?: string;
  icon: IconName;
  group: NavGroupId;
  /** hidden when the server turns this feature off */
  feature?: Gate;
  /** a condition a gate cannot say (hidden when false) */
  when?: (caps: Caps) => boolean;
  enabled?: (c: AppConfig) => boolean;
  /** page edits the selected screen (shows the switcher emphasised) */
  perScreen?: boolean;
  keywords?: string;
}

export const NAV_ITEMS: NavMeta[] = [
  { id: 'home', label: 'Inicio', icon: 'home2', group: 'home', keywords: 'dashboard resumen panel' },
  { id: 'layout', label: 'Diseño', icon: 'layout', group: 'screen', perScreen: true },
  { id: 'background', label: 'Fondo', icon: 'image', group: 'screen', enabled: (c) => c.background.enabled, perScreen: true },
  { id: 'screen', label: 'Ajustes', icon: 'settings', group: 'screen', perScreen: true },
  { id: 'datetime', label: 'Fecha y hora', icon: 'clock', group: 'screen', enabled: (c) => c.datetime.enabled, perScreen: true },
  { id: 'message', label: 'Mensaje', icon: 'message', group: 'screen', enabled: (c) => c.message.enabled, perScreen: true },
  { id: 'eink', label: 'Tinta electrónica', icon: 'news', group: 'screen', feature: 'eink', perScreen: true, keywords: 'eink e-ink epaper papel kindle trmnl inkplate esphome waveshare' },
  { id: 'screens', label: 'Pantallas', icon: 'monitor', group: 'screens', keywords: 'perfiles profiles' },
  { id: 'carousels', label: 'Carruseles', icon: 'repeat', group: 'screens', feature: 'carousels', keywords: 'rotación rotation bucle loop playlist escena scene carrusel carousel carrossel' },
  { id: 'displays', label: 'Dispositivos conectados', icon: 'wifi', group: 'screens', keywords: 'kiosk dispositivos' },
  { id: 'calendars', label: 'Calendarios', icon: 'calendar', group: 'calendar', enabled: (c) => c.calendar.enabled },
  { id: 'local', label: 'Eventos locales', icon: 'edit', group: 'calendar', enabled: (c) => c.localEvents.enabled },
  { id: 'birthdays', label: 'Cumpleaños', icon: 'cake', group: 'calendar', enabled: (c) => c.birthdays.enabled },
  { id: 'countdowns', label: 'Cuentas atrás', icon: 'hourglass', group: 'calendar', enabled: (c) => c.countdowns.enabled },
  { id: 'filters', label: 'Filtros y cambios', icon: 'filter', group: 'calendar' },
  { id: 'icons', label: 'Iconos', icon: 'tag', group: 'calendar' },
  { id: 'family', label: 'Familia', icon: 'users', group: 'family', feature: 'family', enabled: (c) => c.family?.enabled === true, keywords: 'niños kids rutinas routines tareas chores premios rewards puntos estrellas stars família crianças rotinas prémios estrelas paga dinero dinheiro pocket money allowance mesada zakgeld lommepenge kieszonkowe taschengeld paghetta turnos shifts horario cole timetable school basura reciclaje bins rubbish recycling lixo' },
  { id: 'meals', label: 'Menús', icon: 'utensils', group: 'meals', feature: 'family', enabled: (c) => c.family?.enabled === true && c.family.meals.enabled, keywords: 'comidas meals menú semanal ementa refeições cena desayuno dinner breakfast lunch jantar almoço' },
  { id: 'todo', label: 'Tareas', icon: 'checklist', group: 'todo', enabled: (c) => c.todo.enabled },
  { id: 'photos', label: 'Galería', icon: 'photos', group: 'media', feature: 'gallery' },
  { id: 'videos', label: 'Vídeos', icon: 'play', group: 'media', feature: 'videos', keywords: 'videos vídeos películas clips mp4 webm subir upload' },
  { id: 'immich', label: 'Immich', icon: 'image', group: 'media', feature: 'immich', enabled: (c) => c.immich?.enabled === true, keywords: 'immich fotos photos álbumes albums biblioteca library' },
  { id: 'alerts', label: 'Avisos', icon: 'megaphone', group: 'alerts', feature: ['announcements', 'schedules'], keywords: 'announce anuncios mensajes programados' },
  { id: 'doorbell', label: 'Timbre y movimiento', icon: 'bell', group: 'alerts', feature: 'doorbell', when: (c) => hasFeature(c, 'doorbellLive') || hasFeature(c, 'webhooks'), keywords: 'doorbell motion timbre campainha movimiento movimento camera cámara puerta door' },
  { id: 'weather', label: 'Tiempo', icon: 'cloud', group: 'info', enabled: (c) => c.weather.enabled },
  { id: 'news', label: 'Noticias', icon: 'news', group: 'info', feature: 'news', enabled: (c) => c.news.enabled },
  { id: 'widgets', label: 'Widgets', icon: 'widget', group: 'widgets', feature: 'widgets', keywords: 'imagen image imagem iframe web embed incrustar tarjeta card cartão precios prices preços divisas currency valor value valores values batería battery url dashboard' },
  { id: 'connections', label: 'Conexiones', tab: 'Todas', icon: 'link', group: 'connect', keywords: 'connections integrations integraciones servicios services conectar connect ligações cuentas accounts' },
  { id: 'homeassistant', label: 'Home Assistant', icon: 'home', group: 'ha', feature: 'homeassistant', enabled: (c) => c.homeassistant.enabled },
  { id: 'cameras', label: 'Cámaras', icon: 'camera', group: 'ha', feature: 'cameras', keywords: 'cámaras cameras câmaras camera cámara rtsp mjpeg go2rtc unifi protect timbre doorbell snapshot' },
  { id: 'spotify', label: 'Spotify', icon: 'music', group: 'connect', feature: 'spotify', keywords: 'spotify música music música muziek musik sonando ahora now playing a tocar canción song canção nummer sang podcast' },
  { id: 'api', label: 'API y webhooks', icon: 'code', group: 'connect', feature: ['apiTokens', 'webhooks'], keywords: 'tokens webhook' },
  { id: 'assistants', label: 'Asistentes (MCP)', icon: 'sparkles', group: 'connect', feature: 'mcp', when: (c) => hasFeature(c, 'apiTokens'), keywords: 'mcp model context protocol claude chatgpt openai assistant asistente ia ai' },
  { id: 'backups', label: 'Copias de seguridad', icon: 'archive', group: 'system', feature: ['backups', 'importExport'], keywords: 'backup export import' },
  { id: 'activity', label: 'Actividad', icon: 'history', group: 'system', feature: 'activity', keywords: 'log registro' },
  { id: 'security', label: 'Seguridad', icon: 'shield', group: 'system' },
  { id: 'status', label: 'Estado', icon: 'activity', group: 'system', feature: 'status' },
  { id: 'menu', label: 'Menú', icon: 'menu', group: 'system', keywords: 'menu sidebar side lateral personalizar customize ordenar order ocultar hide accesos shortcuts favoritos favourites bookmark pin anpassen aanpassen tilpas dostosuj personalitzar personnaliser personalizzare' },
];

/** Command palette actions that depend on a feature (by PaletteItem id). */
export const ACTION_FEATURES: Record<string, Gate> = {
  'a-announce': 'announcements',
  'a-private-hour': 'privacy',
  'a-private-open': 'privacy',
  'a-private-off': 'privacy',
  'a-refresh': 'displayCommands',
  'a-night-on': 'displayCommands',
  'a-night-off': 'displayCommands',
  'a-night-auto': 'displayCommands',
  'a-identify': 'displayCommands',
  'a-export': 'importExport',
  'a-backup': 'backups',
  'a-token': 'apiTokens',
  'a-feedback': 'feedback',
};

/** Whether a gate is open for these capabilities (no gate = always). */
export const allowed = (caps: Caps, gate?: Gate): boolean => offersAny(caps, gate);

/** Nav entries (or anything with a `feature` gate) the server offers. */
export function filterNav<T extends { feature?: Gate; when?: (caps: Caps) => boolean }>(items: readonly T[], caps: Caps): T[] {
  return items.filter((n) => allowed(caps, n.feature) && (n.when?.(caps) ?? true));
}

export type NavGroupView<T extends NavMeta = NavMeta> = NavGroup & {
  pages: T[];
  /** every page of it is something that is switched off */
  off: boolean;
};

/** Whether a page is about something that is switched off in this config. */
export const pageOff = (n: NavMeta, view: AppConfig): boolean => n.enabled?.(view) === false;

/** The menu for these pages: a group without pages is left out. */
export function navGroups<T extends NavMeta>(pages: readonly T[], view: AppConfig): NavGroupView<T>[] {
  return NAV_GROUPS.map((g) => {
    const own = pages.filter((n) => n.group === g.id);
    // a server without Home Assistant keeps Marco's own cameras there: the entry has their name
    const named = g.id === 'ha' && own.length === 1 && own[0].id === 'cameras' ? { label: own[0].label, icon: own[0].icon } : null;
    return { ...g, ...named, pages: own, off: own.every((n) => pageOff(n, view)) };
  }).filter((g) => g.pages.length > 0);
}

/** Settings that moved to another page; links to the old place (docs, bookmarks) keep working. */
const MOVED: Record<string, string> = {
  'screen/screen-eink': 'eink',
  'homeassistant/ha-doorbell': 'doorbell/ha-doorbell',
  'cameras/ha-doorbell': 'doorbell/ha-doorbell',
  'api/api-doorbell': 'doorbell/api-doorbell',
  'api/api-mcp': 'assistants',
};

/**
 * Page, anchor and screen of a hash ("#/family/fam-members", "#/background?screen=salon"); an unknown page is Home.
 * `screen` (a slug or an id) is only there when the address names one.
 */
export function parseRoute(hash: string): { id: string; anchor: string; screen?: string } {
  const [raw, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [id, anchor = ''] = (MOVED[raw] ?? raw).split('/');
  const screen = new URLSearchParams(query).get('screen');
  return { ...(NAV_ITEMS.some((n) => n.id === id) ? { id, anchor } : { id: 'home', anchor }), ...(screen ? { screen } : {}) };
}

/** The address of a page: one that edits a screen names it (`slug`; '' in a house with a single screen). */
export const pageHref = (p: Pick<NavMeta, 'id' | 'perScreen'>, slug = '', anchor = ''): string =>
  `#/${p.id}${anchor ? `/${anchor}` : ''}${p.perScreen && slug ? `?screen=${encodeURIComponent(slug)}` : ''}`;

/** Palette actions whose feature is on; actions not listed in ACTION_FEATURES always stay. */
export function filterActions<T extends { id: string }>(items: readonly T[], caps: Caps): T[] {
  return items.filter((i) => allowed(caps, ACTION_FEATURES[i.id]));
}

/** Settings search entries: the page must be visible, the entry's own feature (if any) on and its `unless` off. */
export function filterSettings<T extends { route: string; feature?: Gate; unless?: FeatureName }>(entries: readonly T[], caps: Caps, visibleRoutes: Iterable<string>): T[] {
  const routes = new Set(visibleRoutes);
  return entries.filter((e) => routes.has(e.route) && allowed(caps, e.feature) && !(e.unless && hasFeature(caps, e.unless)));
}

/** Route id for a hash: the requested page when visible, else home. */
export function routeFor(id: string, visible: readonly { id: string }[]): string {
  return visible.some((n) => n.id === id) ? id : 'home';
}

/** Multi-tenant servers (Marco Cloud) replace the Security page with the Account page: same id, so links to
 *  #/security keep working. Single-tenant servers keep Security as it is. */
export function accountNav<T extends NavMeta>(items: readonly T[], caps: Caps): T[] {
  if (caps.tenancy !== 'multi') return [...items];
  return items.map((n) => (n.id === 'security' ? { ...n, label: 'Cuenta', icon: 'user' as IconName, keywords: 'account cuenta conta hogar household casa sesiones sessions' } : n));
}
