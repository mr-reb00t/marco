// Inspector, Contenido tab: the options of each kind, described as data (fields.tsx draws them). Labels are Spanish
// t() keys. The values and their ranges are the ones server/core/canvasCore.js validates.
import type { CanvasKind } from '../../shared/types';
import { TILE_SECOND_DOMAINS } from '../../../server/core/canvasCore.js';
import { FX_CURRENCIES } from '../../../server/core/dataCore.js';
import { COMMUTE_REFRESH_MIN } from '../../../server/core/commuteCore.js';

export type Opt = { v: string | number; l: string };
export type Spec =
  | { k: string; type: 'bool'; label: string; hint?: string }
  /** `show`: only while it applies (`widgets`: the saved widgets, for the card that shows one) */
  | { k: string; type: 'seg'; label: string; opts: Opt[]; hint?: string; show?: (p: Record<string, any>, widgets: { id: string; type: string }[]) => boolean }
  | { k: string; type: 'select'; label: string; opts: Opt[]; hint?: string }
  /** "Ir a pantalla": one of the household's screens, or Inicio */
  | { k: 'target'; type: 'screen'; label: string }
  /** an emoji, or one of the built-in icons of the navigation cards (canvasCore NAV_ICONS, 'i:<name>') */
  | { k: 'icon'; type: 'navIcon'; label: string; hint?: string }
  /** a Home Assistant icon (canvasCore HA_ICONS) or '' for the automatic one */
  | { k: 'icon'; type: 'haIcon'; label: string }
  | { k: string; type: 'num'; label: string; min: number; max: number; step?: number; unit?: 'days' | 'sec' | 'n' | 'min' | 'pct'; hint?: string }
  /** how often a photo changes: the steps of the screen's Fondo (intervals.ts), a value saved between them kept */
  | { k: string; type: 'interval'; label: string }
  /** any number, typed (the ends of a bar); `show`: only while it applies */
  | { k: string; type: 'number'; label: string; step?: number; hint?: string; show?: (p: Record<string, any>) => boolean }
  /** the rows under an Entidad card (null: chosen for the entity) */
  | { k: 'features'; type: 'features'; label: string; hint?: string }
  | { k: 'sourceIds'; type: 'sources'; label: string }
  /** the days of the week a month / week card shows (#39), at least one */
  | { k: 'weekdays'; type: 'weekdays'; label: string; hint?: string }
  | { k: 'memberIds'; type: 'members'; label: string }
  | { k: 'memberId'; type: 'member'; label: string }
  | { k: 'widgetId'; type: 'widget'; label: string }
  | { k: 'zones'; type: 'zones'; label: string }
  /** a weather card's own place (null: the screen's) */
  | { k: 'place'; type: 'place'; label: string }
  /** the places of "Tiempo en varias ciudades" (2 to 8) */
  | { k: 'places'; type: 'places'; label: string }
  /** `show`: only while it applies */
  | { k: string; type: 'text'; label: string; max: number; placeholder?: string; hint?: string; show?: (p: Record<string, any>) => boolean }
  /** one Home Assistant entity of the kind's domains (canvasCore CANVAS_KINDS[kind].ha), or of `domains`; `optional`:
   * it can be left empty, which the list calls `none` (default «Siempre») */
  | { k: 'entity' | 'entity2' | 'showWhen'; type: 'entity'; label: string; domains?: string[]; optional?: boolean; none?: string; hint?: string }
  /** a room's rows: an entity and an optional name each, up to six */
  | { k: 'rows'; type: 'rows'; label: string }
  /** a chart's series: an entity, a label and a colour each, up to four */
  | { k: 'series'; type: 'series'; label: string }
  /** a scene card's buttons: an entity, a label and an emoji each, up to six */
  | { k: 'buttons'; type: 'buttons'; label: string }
  /** the climate modes a card offers (null: all the entity has) */
  | { k: 'modes'; type: 'modes'; label: string; hint?: string }
  /** two breakpoints for the colour of a sensor (ok, warn, err) */
  | { k: 'thresholds'; type: 'thresholds'; label: string; hint?: string }
  /** the key of a pushed value (POST /api/hooks/values), with the keys the server has */
  | { k: 'key'; type: 'valueKey'; label: string }
  /** the custom HTML card's editor (HtmlEditor.tsx): HTML, CSS, bindings, examples, preview and errors */
  | { type: 'html' }
  /** the data cards: coins with their currency, teams and competitions, stock symbols, the Finnhub key */
  | { k: 'coins'; type: 'coins'; label: string }
  | { k: 'follow'; type: 'follow'; label: string; hint?: string }
  | { k: 'symbols'; type: 'symbols'; label: string }
  | { k: 'pairs'; type: 'pairs'; label: string }
  | { type: 'stocksKey' }
  /** `top`: only for a card on the screen, not for a card inside a Rotativa */
  | { type: 'note'; text: string; go?: { label: string; route: string }; top?: boolean }
  /** a small heading over the fields that follow */
  | { type: 'group'; label: string }
  /** a Rotativa's cards: each with its own kind and options (RotatorFields.tsx) */
  | { type: 'rotatorCards' }
  /** a Rotativa's "Cambiar solo al deslizar" (#59), with what it does on a screen without touch (RotatorFields.tsx) */
  | { type: 'rotatorSwipe' }
  /** a to-do card's lists, title, icon and which tasks (components/TodoViewFields.tsx, core todoCore.js) */
  | { type: 'todoView' }
  /** the Spotify account a Sonando ahora card shows (sections/Spotify.tsx SpotifyAccountSelect) */
  | { k: 'account'; type: 'spotifyAccount'; label: string }
  /** a photo card's photos: the screen's Fondo, or its own (#41, PhotoSourceFields.tsx, core/photoSource.js) */
  | { type: 'photoSource' }
  /** Trayectos: the household's Google Maps key and the card's routes (sections/CommuteWidget.tsx, shared with the
   * commute widget) */
  | { type: 'commuteKey' }
  | { type: 'commuteRoutes' }
  /** a Vídeo card's videos, order, fit and sound ("Sonido" with the volume; sections/Videos.tsx VideoSettingsFields) */
  | { type: 'video' }
  /** the Wifi de invitados card's password and the Nota card's note (HouseFields.tsx) */
  | { type: 'wifiPassword' }
  | { type: 'houseNote' }
  /** the Cámara card's camera: Home Assistant or one of Marco's own (#57, fields.tsx CameraSourceField) */
  | { type: 'cameraSource' };

/** A weather card's place: the screen's ("Igual que la pantalla") or one of its own (#11). */
const PLACE: Spec = { k: 'place', type: 'place', label: 'Lugar' };
/** The month and week grids' lines (#29); their colour is in the Estilo tab ("Color de las líneas"). */
const GRID_LINES: Spec = {
  k: 'gridLines', type: 'seg', label: 'Líneas de la cuadrícula', hint: 'Su color, en la pestaña Estilo.',
  opts: [{ v: 'soft', l: 'Suaves' }, { v: 'clear', l: 'Marcadas' }, { v: 'strong', l: 'Fuertes' }],
};
const WEEKDAYS: Spec = {
  k: 'weekdays', type: 'weekdays', label: 'Días que se muestran',
  hint: 'Los días sin marcar no ocupan sitio y sus eventos no se ven. Un evento de varios días se muestra en los días marcados que toca.',
};
const HIDE_PAST: Spec = { k: 'hidePast', type: 'bool', label: 'Ocultar lo que ya ha pasado' };
/** How faded the events that have ended are (#32). */
const PAST_EVENTS: Spec = {
  k: 'pastEvents', type: 'seg', label: 'Eventos pasados',
  opts: [{ v: 'dim', l: 'Atenuados' }, { v: 'soft', l: 'Un poco' }, { v: 'full', l: 'Normales' }],
};
/** How much the events' background covers what is behind them in the month and week grids (#32). */
const EVENT_FILL: Spec = {
  k: 'eventFill', type: 'seg', label: 'Fondo de los eventos', hint: 'Más opaco o Sólido se leen mejor sobre una foto.',
  opts: [{ v: 'soft', l: 'Suave' }, { v: 'strong', l: 'Más opaco' }, { v: 'solid', l: 'Sólido' }],
};
const SOURCES: Spec = { k: 'sourceIds', type: 'sources', label: 'Calendarios' };
const DATE_POS_FIELD: Spec = { k: 'datePos', type: 'seg', label: 'Posición de la fecha', opts: [{ v: 'above', l: 'Arriba' }, { v: 'below', l: 'Abajo' }] };
const HA_NAME: Spec = { k: 'name', type: 'text', label: 'Nombre', max: 40, hint: 'Vacío: el nombre que tiene en Home Assistant.' };
const HA_ICON_SPEC: Spec = { k: 'icon', type: 'haIcon', label: 'Icono' };
const SHOW_NAME: Spec = { k: 'showName', type: 'bool', label: 'Mostrar nombre' };
/** The card's own words for the state (#20), beside its colours: empty for the words Home Assistant uses. */
const isBinary = (p: Record<string, any>) => typeof p.entity === 'string' && p.entity.startsWith('binary_sensor.');
const TEXT_ON = (hint: string, show?: (p: Record<string, any>) => boolean): Spec => ({ k: 'textOn', type: 'text', label: 'Texto si está activo', max: 24, hint, ...(show ? { show } : {}) });
const TEXT_OFF = (hint: string, show?: (p: Record<string, any>) => boolean): Spec => ({ k: 'textOff', type: 'text', label: 'Texto si no', max: 24, hint, ...(show ? { show } : {}) });
const SHOW_STATE: Spec = { k: 'showState', type: 'bool', label: 'Mostrar estado', hint: 'La línea que dice cómo está (Encendido, Abierta, 21 °C).' };
/** "Estilo de la gráfica" (canvasCore CHART_STYLES): the chart under the numbers or filling the card behind them. */
const CHART_STYLE = (hint: string, show?: (p: Record<string, any>, widgets: { id: string; type: string }[]) => boolean): Spec => ({
  k: 'chartStyle', type: 'seg', label: 'Estilo de la gráfica', opts: [{ v: 'below', l: 'Debajo' }, { v: 'background', l: 'De fondo' }], hint, show,
});
/** The Divisas card's fields, and the Currency widget's (sections/Widgets.tsx). */
export const CURRENCY_FIELDS: Spec[] = [
  { k: 'pairs', type: 'pairs', label: 'Pares' },
  { k: 'layout', type: 'seg', label: 'Cómo', opts: [{ v: 'list', l: 'En lista' }, { v: 'big', l: 'Uno en grande' }], hint: 'En grande, si hay varios pares se van turnando cada 10 segundos.' },
  { k: 'range', type: 'seg', label: 'Periodo', opts: [{ v: '7d', l: '7 días' }, { v: '30d', l: '30 días' }, { v: '1y', l: '1 año' }] },
  { k: 'chart', type: 'seg', label: 'Curva', opts: [{ v: 'area', l: 'Área' }, { v: 'line', l: 'Línea' }, { v: 'none', l: 'Sin curva' }] },
  CHART_STYLE('Debajo: la curva bajo el cambio. De fondo: la curva llena la tarjeta de borde a borde, detrás del cambio; en una lista, cada par lleva la suya detrás.', (p) => p.chart !== 'none'),
  { type: 'note', text: 'Cambios de referencia del Banco Central Europeo, de Frankfurter. Se publican una vez al día laborable, hacia las 16:00; este servidor los pide unas pocas veces al día y los comparte con todas las pantallas.' },
];

const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

/** What a navigation button shows. */
const NAV_SHOW_FIELD: Spec = { k: 'show', type: 'seg', label: 'Mostrar', opts: [{ v: 'both', l: 'Icono y texto' }, { v: 'icon', l: 'Solo icono' }, { v: 'text', l: 'Solo texto' }] };
/** "Volver solo tras X min sin tocar" (canvasCore NAV_RETURN_DEFAULT; 0 = it stays). */
const NAV_RETURN: Spec = {
  k: 'returnMin', type: 'select', label: 'Volver solo tras',
  opts: [{ v: 0, l: 'No volver solo' }, ...[1, 2, 5, 10, 15, 30, 60].map((n) => ({ v: n, l: n === 1 ? '1 min sin tocar' : `${n} min sin tocar` }))],
  hint: 'Pasado ese tiempo sin que nadie toque la pantalla, vuelve a su pantalla o a su carrusel de siempre.',
};

export const FIELDS: Partial<Record<CanvasKind, Spec[]>> = {
  nowplaying: [
    { k: 'account', type: 'spotifyAccount', label: 'Cuenta de Spotify' },
    { k: 'art', type: 'bool', label: 'Portada' },
    { k: 'progress', type: 'bool', label: 'Barra de progreso', hint: 'Una línea fina que avanza con la canción.' },
    { type: 'note', text: 'Si no suena nada (o está en pausa), la tarjeta no se ve en la pantalla.', go: { label: 'Cuentas de Spotify', route: 'spotify' } },
  ],
  'nav.button': [
    { k: 'target', type: 'screen', label: 'Pantalla' },
    NAV_SHOW_FIELD,
    { k: 'icon', type: 'navIcon', label: 'Icono' },
    { k: 'label', type: 'text', label: 'Texto', max: 40, hint: 'Vacío: el nombre de la pantalla.' },
    NAV_RETURN,
    { type: 'note', text: 'Si la pantalla de destino está en el carrusel de este dispositivo, salta a ella y el carrusel sigue desde ahí. Si no, la muestra y se queda en ella.' },
  ],
  timers: [
    { k: 'presets', type: 'bool', label: 'Botones para poner uno', hint: 'De 1 a 30 minutos y el tiempo que quieras. Necesita Pantalla táctil en los ajustes de la pantalla.' },
    { type: 'note', text: 'Con esta tarjeta, la pantalla muestra los temporizadores de casa y suena al acabar cada uno.' },
  ],
  'nav.pause': [
    NAV_SHOW_FIELD,
    { k: 'icon', type: 'navIcon', label: 'Icono' },
    { k: 'label', type: 'text', label: 'Texto', max: 40, hint: 'Vacío: Pausar o Seguir.' },
    NAV_RETURN,
    { type: 'note', text: 'Solo se ve en los dispositivos que muestran un carrusel.' },
  ],
  'nav.kiosk': [
    NAV_SHOW_FIELD,
    { k: 'icon', type: 'navIcon', label: 'Icono', hint: 'Sin icono: el de siempre.' },
    { k: 'label', type: 'text', label: 'Texto', max: 40, hint: 'Vacío: Salir del kiosko.' },
    { type: 'note', text: 'Cierra el navegador de pantalla completa del Pi que ejecuta Marco. Vuelve al reiniciar, al entrar otra vez en el escritorio, desde el menú del Pi (Marco) o con el comando marco kiosk. Pide un segundo toque.' },
    { type: 'note', text: 'Solo funciona en el kiosko del Pi que ejecuta Marco, el navegador de pantalla completa que abre el instalador. Necesita Permitir tocar en la pantalla.' },
  ],
  'nav.poweroff': [
    NAV_SHOW_FIELD,
    { k: 'icon', type: 'navIcon', label: 'Icono', hint: 'Sin icono: el de siempre.' },
    { k: 'label', type: 'text', label: 'Texto', max: 40, hint: 'Vacío: Apagar.' },
    { type: 'note', text: 'Apaga el Pi que ejecuta Marco. Antes hay que activarlo en el Pi con: sudo marco power on. Pide un segundo toque.' },
    { type: 'note', text: 'Solo funciona en el kiosko del Pi que ejecuta Marco, el navegador de pantalla completa que abre el instalador. Necesita Permitir tocar en la pantalla.' },
  ],
  'nav.progress': [
    { k: 'style', type: 'seg', label: 'Estilo', opts: [{ v: 'dots', l: 'Puntos' }, { v: 'bar', l: 'Barra' }] },
    { k: 'name', type: 'bool', label: 'Nombre de la pantalla' },
    { k: 'time', type: 'bool', label: 'Tiempo que queda' },
    { type: 'note', text: 'Solo se ve en los dispositivos que muestran un carrusel. No hace falta tocar la pantalla.' },
  ],
  'clock.digital': [
    { k: 'seconds', type: 'bool', label: 'Segundos' },
    { k: 'showDate', type: 'bool', label: 'Mostrar la fecha' },
    { k: 'dateFormat', type: 'seg', label: 'Fecha', opts: [{ v: 'long', l: 'Larga' }, { v: 'short', l: 'Corta' }] },
    // beside the time too (#48): a wide box holds larger type
    { ...DATE_POS_FIELD, opts: [...(DATE_POS_FIELD.opts ?? []), { v: 'side', l: 'Al lado' }] },
    { k: 'weight', type: 'seg', label: 'Grosor', opts: [{ v: 'light', l: 'Delgada' }, { v: 'regular', l: 'Normal' }, { v: 'bold', l: 'Gruesa' }] },
  ],
  'clock.analog': [
    { k: 'face', type: 'select', label: 'Esfera', opts: [{ v: 'classic', l: 'Clásica' }, { v: 'minimal', l: 'Mínima' }, { v: 'dots', l: 'Puntos' }, { v: 'numbers', l: 'Números' }] },
    { k: 'seconds', type: 'bool', label: 'Aguja de los segundos', hint: 'En la Raspberry Pi (modo ligero) no se muestra.' },
    { k: 'showDate', type: 'bool', label: 'Mostrar la fecha' },
    DATE_POS_FIELD,
  ],
  'clock.flip': [{ k: 'showDate', type: 'bool', label: 'Mostrar la fecha' }, DATE_POS_FIELD],
  'clock.world': [
    { k: 'zones', type: 'zones', label: 'Ciudades' },
    { k: 'analog', type: 'bool', label: 'Relojes de agujas' },
  ],
  date: [
    { k: 'style', type: 'seg', label: 'Estilo', opts: [{ v: 'page', l: 'Hoja de calendario' }, { v: 'line', l: 'Una línea' }] },
    { k: 'weekday', type: 'seg', label: 'Día de la semana', hint: 'En la hoja de calendario.', opts: [{ v: 'above', l: 'Arriba' }, { v: 'below', l: 'Abajo' }] },
    { k: 'isoWeek', type: 'bool', label: 'Número de semana' },
    { k: 'sun', type: 'bool', label: 'Salida y puesta del sol' },
  ],
  'calendar.month': [
    SOURCES,
    { k: 'weeks', type: 'select', label: 'Semanas', opts: [{ v: 'auto', l: 'Automático' }, ...range(1, 6).map((n) => ({ v: n, l: String(n) }))] },
    WEEKDAYS,
    { k: 'eventStyle', type: 'seg', label: 'Eventos', opts: [{ v: 'lines', l: 'Líneas' }, { v: 'cards', l: 'Tarjetas' }] },
    { k: 'maxEventsPerDay', type: 'num', label: 'Eventos por día como mucho', min: 1, max: 12, unit: 'n' },
    { k: 'showMonth', type: 'bool', label: 'Mes y año arriba', hint: 'Sin ellos, el calendario ocupa toda la tarjeta.' },
    { k: 'showLegend', type: 'bool', label: 'Leyenda de calendarios' },
    GRID_LINES,
    EVENT_FILL,
    HIDE_PAST,
    PAST_EVENTS,
  ],
  'calendar.week': [SOURCES, { k: 'start', type: 'seg', label: 'Empieza', opts: [{ v: 'today', l: 'Hoy' }, { v: 'monday', l: 'El lunes' }] }, WEEKDAYS, GRID_LINES, EVENT_FILL, HIDE_PAST, PAST_EVENTS],
  'calendar.agenda': [
    SOURCES,
    { k: 'days', type: 'num', label: 'Días', min: 1, max: 14, unit: 'days' },
    { k: 'maxPerDay', type: 'num', label: 'Eventos por día como mucho', min: 1, max: 10, unit: 'n' },
    { k: 'compact', type: 'bool', label: 'Compacta' },
    { k: 'showLegend', type: 'bool', label: 'Leyenda de calendarios' },
    HIDE_PAST,
    PAST_EVENTS,
  ],
  'calendar.today': [SOURCES, PAST_EVENTS],
  'calendar.next': [
    SOURCES,
    { k: 'count', type: 'num', label: 'Cuántos eventos', min: 1, max: 6, unit: 'n' },
    { k: 'relative', type: 'bool', label: 'Cuánto falta', hint: 'Por ejemplo «en 25 min».' },
  ],
  'calendar.people': [
    { k: 'memberIds', type: 'members', label: 'Personas' },
    { k: 'days', type: 'num', label: 'Días', min: 1, max: 3, unit: 'days' },
    HIDE_PAST,
    { type: 'note', text: 'Cada persona sale con el calendario que tiene asignado en Familia.', go: { label: 'Ir a Familia', route: 'family' } },
  ],
  countdowns: [
    { k: 'max', type: 'num', label: 'Cuántas como mucho', min: 1, max: 6, unit: 'n' },
    { k: 'style', type: 'seg', label: 'Estilo', opts: [{ v: 'list', l: 'Lista' }, { v: 'cards', l: 'Tarjetas' }] },
    { type: 'note', text: 'Las cuentas atrás se crean en su propia sección.', go: { label: 'Ir a Cuentas atrás', route: 'countdowns' } },
  ],
  'weather.now': [
    PLACE,
    { k: 'feelsLike', type: 'bool', label: 'Sensación térmica' },
    { k: 'meta', type: 'bool', label: 'Viento y humedad' },
    { k: 'air', type: 'bool', label: 'Aire y polen' },
  ],
  'weather.hourly': [PLACE, { k: 'hours', type: 'seg', label: 'Horas', opts: [{ v: 6, l: '6' }, { v: 12, l: '12' }, { v: 24, l: '24' }] }],
  'weather.forecast': [
    PLACE,
    { k: 'days', type: 'num', label: 'Días', min: 3, max: 7, unit: 'days' },
    { k: 'layout', type: 'seg', label: 'Orden', opts: [{ v: 'row', l: 'En fila' }, { v: 'column', l: 'En columna' }] },
  ],
  'weather.alerts': [
    { k: 'whenNone', type: 'seg', label: 'Sin avisos', opts: [{ v: 'text', l: 'Decirlo' }, { v: 'hide', l: 'Ocultar la tarjeta' }] },
    { type: 'note', text: 'La zona, los colores y los tipos de aviso se eligen en Tiempo.', go: { label: 'Ir a Tiempo', route: 'weather' } },
  ],
  'weather.air': [
    PLACE,
    { k: 'index', type: 'seg', label: 'Índice', opts: [{ v: 'auto', l: 'Automático' }, { v: 'eu', l: 'Europeo' }, { v: 'us', l: 'EE. UU.' }] },
    { k: 'pollen', type: 'bool', label: 'Polen', hint: 'Solo hay datos en Europa y en temporada.' },
  ],
  'weather.wind': [
    PLACE,
    { k: 'hours', type: 'seg', label: 'Horas', opts: [{ v: 24, l: '24' }, { v: 48, l: '48' }, { v: 72, l: '72' }] },
    {
      k: 'unit', type: 'select', label: 'Unidad',
      opts: [{ v: 'auto', l: 'Automática' }, { v: 'kmh', l: 'km/h' }, { v: 'ms', l: 'm/s' }, { v: 'kn', l: 'Nudos' }, { v: 'mph', l: 'mph' }, { v: 'bft', l: 'Beaufort' }],
      hint: 'Automática: km/h, o mph si el tiempo está en unidades imperiales.',
    },
    {
      k: 'alert', type: 'select', label: 'Aviso de rachas (km/h)',
      opts: [{ v: 0, l: 'Sin aviso' }, ...[30, 40, 50, 60, 70, 80, 90].map((v) => ({ v, l: String(v) }))],
      hint: 'Marca las horas con rachas desde ese valor y dice arriba cuándo llega la primera.',
    },
    { k: 'now', type: 'bool', label: 'Viento de ahora' },
  ],
  'weather.cities': [
    { k: 'places', type: 'places', label: 'Lugares' },
    { k: 'layout', type: 'seg', label: 'Forma', opts: [{ v: 'list', l: 'Lista' }, { v: 'grid', l: 'Cuadrícula' }] },
    { k: 'highLow', type: 'bool', label: 'Máxima y mínima de hoy' },
  ],
  message: [
    { k: 'align', type: 'seg', label: 'Alineación', opts: [{ v: 'left', l: 'Izquierda' }, { v: 'center', l: 'Centro' }] },
    { type: 'note', text: 'El texto se escribe en la sección Mensaje.', go: { label: 'Ir a Mensaje', route: 'message' } },
  ],
  todo: [
    { type: 'todoView' },
    { k: 'maxRows', type: 'num', label: 'Filas como mucho', min: 1, max: 12, unit: 'n', hint: 'Una lista de la compra por pasillos enseña todo lo que cabe.' },
    { k: 'showDone', type: 'bool', label: 'Mostrar las hechas' },
    { type: 'note', text: 'Las tareas se escriben en la sección Tareas.', go: { label: 'Ir a Tareas', route: 'todo' } },
  ],
  news: [{ k: 'rotateSec', type: 'num', label: 'Cambiar de titular cada', min: 5, max: 60, unit: 'sec' }],
  video: [{ type: 'video' }],
  photo: [
    { type: 'note', text: 'La foto va siempre detrás de las otras tarjetas, así que puedes poner tarjetas encima. En la barra lateral llena toda la barra.', top: true },
    { type: 'photoSource' },
    { k: 'intervalSec', type: 'interval', label: 'Cambiar de foto cada' },
    { k: 'fit', type: 'seg', label: 'Encaje', opts: [{ v: 'cover', l: 'Llenar la tarjeta' }, { v: 'contain', l: 'Foto entera' }] },
    { k: 'caption', type: 'bool', label: 'Pie de foto' },
    { k: 'dim', type: 'num', label: 'Oscurecer foto', min: 0, max: 0.6, step: 0.05, unit: 'pct' },
    { k: 'edge', type: 'bool', label: 'Hasta el borde de la pantalla', hint: 'Esquinas rectas, y la foto llega al borde de la pantalla por los lados donde lo toca, como la foto del diseño Moderno. En la barra lateral llega a los bordes de la barra.' },
  ],
  widget: [
    { k: 'widgetId', type: 'widget', label: 'Widget' },
    CHART_STYLE('De fondo: las barras de las horas llenan la tarjeta de borde a borde, detrás del precio de ahora.', (p, widgets) => widgets.find((w) => w.id === p.widgetId)?.type === 'prices'),
    CHART_STYLE('De fondo: la curva llena la tarjeta de borde a borde, detrás del cambio; en una lista, cada par lleva la suya detrás.', (p, widgets) => widgets.find((w) => w.id === p.widgetId)?.type === 'currency'),
  ],
  spacer: [{ type: 'note', text: 'Un hueco que no se ve. Sirve para dejar libre una parte de la pantalla.' }],
  rotator: [
    { type: 'rotatorCards' },
    { k: 'everySec', type: 'num', label: 'Cambiar cada', min: 5, max: 120, step: 5, unit: 'sec' },
    { type: 'rotatorSwipe' },
    { k: 'dots', type: 'bool', label: 'Mostrar puntos', hint: 'Unos puntos pequeños abajo dicen qué tarjeta se ve.' },
    // (#21) canvasCore ROTATOR_TRANSITIONS
    { k: 'transition', type: 'seg', label: 'Transición', opts: [{ v: 'fade', l: 'Fundido' }, { v: 'slide', l: 'Deslizar' }, { v: 'none', l: 'Ninguna' }], hint: 'Con Ahorro, en modo ligero o si el aparato pide menos movimiento, cambia de golpe.' },
  ],
  'family.members': [{ k: 'memberIds', type: 'members', label: 'Personas' }, { k: 'showPoints', type: 'bool', label: 'Estrellas' }],
  'family.routines': [{ k: 'memberId', type: 'member', label: 'De quién' }, { k: 'showDone', type: 'bool', label: 'Mostrar las hechas' }],
  moon: [
    { k: 'lit', type: 'bool', label: 'Mostrar cuánto está iluminada' },
    { k: 'next', type: 'bool', label: 'Mostrar la próxima llena y la próxima nueva' },
  ],
  wifi: [
    { k: 'ssid', type: 'text', label: 'Nombre de la red (SSID)', max: 64, hint: 'Tal como sale en el móvil, con sus mayúsculas.' },
    { k: 'security', type: 'select', label: 'Seguridad', opts: [{ v: 'wpa', l: 'WPA / WPA2 (lo normal)' }, { v: 'wpa3', l: 'Solo WPA3' }, { v: 'open', l: 'Abierta, sin contraseña' }] },
    { type: 'wifiPassword' },
    { k: 'hidden', type: 'bool', label: 'Red oculta', hint: 'Actívalo si la red no sale en la lista del móvil.' },
    { k: 'showPassword', type: 'bool', label: 'Mostrar también la contraseña escrita', hint: 'Para quien no pueda leer el código. La verá cualquiera que mire la pantalla.' },
    { k: 'guestsOnly', type: 'bool', label: 'Solo cuando hay visita', hint: 'La tarjeta solo se ve con el modo privado encendido.' },
  ],
  note: [
    { type: 'houseNote' },
    { k: 'paper', type: 'seg', label: 'Papel', opts: [{ v: 'none', l: 'La tarjeta' }, { v: 'yellow', l: 'Amarillo' }, { v: 'white', l: 'Blanco' }] },
    { k: 'align', type: 'seg', label: 'Alineación', opts: [{ v: 'left', l: 'Izquierda' }, { v: 'center', l: 'Centro' }] },
    { type: 'note', text: 'Para escribir con el dedo, activa el toque de la pantalla. Al tocar la nota se abre en grande.' },
  ],
  'family.shifts': [
    { k: 'view', type: 'select', label: 'Mostrar', opts: [{ v: 'week', l: 'Esta semana' }, { v: 'next', l: 'Los próximos días' }, { v: 'home', l: 'Quién está en casa esta noche' }] },
    { k: 'memberIds', type: 'members', label: 'Personas' },
    { k: 'hours', type: 'bool', label: 'Mostrar las horas' },
    { type: 'note', text: 'Los turnos se rellenan en Familia, en la pestaña Turnos.', go: { label: 'Ir a Turnos', route: 'family/fam-shifts' } },
  ],
  'family.timetable': [
    { k: 'view', type: 'seg', label: 'Mostrar', opts: [{ v: 'today', l: 'Hoy' }, { v: 'week', l: 'La semana' }] },
    { k: 'memberId', type: 'member', label: 'De quién' },
    { k: 'bring', type: 'bool', label: 'Mostrar qué hay que llevar' },
    { type: 'note', text: 'El horario se rellena en Familia, en la pestaña Horario.', go: { label: 'Ir a Horario', route: 'family/fam-timetable' } },
  ],
  bins: [
    { k: 'max', type: 'num', label: 'Siguientes recogidas como mucho', min: 1, max: 8, unit: 'n' },
    { type: 'note', text: 'Los contenedores y sus días se ponen en Familia, en la pestaña Basura.', go: { label: 'Ir a Basura', route: 'family/fam-bins' } },
  ],
  'family.points': [{ k: 'memberIds', type: 'members', label: 'Personas' }],
  'family.money': [
    { k: 'memberIds', type: 'members', label: 'Personas' },
    { k: 'showNext', type: 'bool', label: 'Mostrar la próxima paga' },
    { k: 'showLast', type: 'bool', label: 'Mostrar los últimos movimientos' },
    { type: 'note', text: 'La paga se activa en Familia.', go: { label: 'Ir a Familia', route: 'family/fam-money' } },
  ],
  'family.rewards': [
    { k: 'show', type: 'seg', label: 'Mostrar', opts: [{ v: 'next', l: 'El próximo de cada uno' }, { v: 'all', l: 'Todos los premios' }] },
    { k: 'max', type: 'num', label: 'Cuántos como mucho', min: 1, max: 6, unit: 'n' },
  ],
  'family.chores': [{ k: 'memberIds', type: 'members', label: 'Personas' }, { k: 'showDone', type: 'bool', label: 'Mostrar las hechas' }],
  'family.grabs': [{ k: 'memberIds', type: 'members', label: 'Personas' }, { k: 'showDone', type: 'bool', label: 'Mostrar las hechas' }],
  'meals.week': [{ k: 'days', type: 'num', label: 'Días', min: 3, max: 7, unit: 'days' }],
  birthdays: [{ k: 'max', type: 'num', label: 'Cuántos como mucho', min: 1, max: 8, unit: 'n' }],
  announcement: [{ type: 'note', text: 'Los avisos se mandan desde Avisos.', go: { label: 'Ir a Avisos', route: 'alerts' } }],
  'ha.tile': [
    { k: 'entity', type: 'entity', label: 'Entidad' },
    { k: 'entity2', type: 'entity', label: 'Segundo sensor', domains: TILE_SECOND_DOMAINS, optional: true, none: 'Ninguno', hint: 'Su valor sale detrás del primero, por ejemplo 21,4 °C / 48 %.' },
    HA_NAME,
    HA_ICON_SPEC,
    SHOW_NAME,
    SHOW_STATE,
    { k: 'features', type: 'features', label: 'Debajo', hint: 'Una fila en los tamaños pequeño y ancho, dos en el mediano. En el mini y en la línea no se ven. Toca el icono para encender o apagar.' },
    { k: 'gaugeMin', type: 'number', label: 'La barra empieza en', show: (p) => Array.isArray(p.features) && p.features.includes('gauge') },
    { k: 'gaugeMax', type: 'number', label: 'La barra termina en', show: (p) => Array.isArray(p.features) && p.features.includes('gauge') },
    { k: 'colorOn', type: 'seg', label: 'Color si está activo', opts: [{ v: 'auto', l: 'Auto' }, { v: 'green', l: 'Verde' }, { v: 'yellow', l: 'Amarillo' }, { v: 'red', l: 'Rojo' }], hint: 'Abierto, encendido o detectado. Automático: el color de Home Assistant.' },
    { k: 'colorOff', type: 'seg', label: 'Color si no', opts: [{ v: 'auto', l: 'Auto' }, { v: 'green', l: 'Verde' }, { v: 'yellow', l: 'Amarillo' }, { v: 'red', l: 'Rojo' }], hint: 'Cerrado, apagado o sin nada detectado.' },
    TEXT_ON('Por ejemplo Enchufado o Abierta. Vacío: lo que dice Home Assistant.'),
    TEXT_OFF('Por ejemplo Desenchufado o Cerrada. Vacío: lo que dice Home Assistant.'),
  ],
  'ha.gauge': [
    { k: 'entity', type: 'entity', label: 'Sensor' },
    { k: 'entity2', type: 'entity', label: 'Segundo sensor', domains: TILE_SECOND_DOMAINS, optional: true, none: 'Ninguno', hint: 'Su valor sale detrás del número, por ejemplo 80 % / 320 km.' },
    HA_NAME,
    HA_ICON_SPEC,
    SHOW_NAME,
    { k: 'min', type: 'number', label: 'Mínimo' },
    { k: 'max', type: 'number', label: 'Máximo' },
    { k: 'decimals', type: 'num', label: 'Decimales', min: 0, max: 3, unit: 'n' },
    { k: 'thresholds', type: 'thresholds', label: 'Colores según el valor', hint: 'Verde por debajo del primero, amarillo entre los dos y rojo por encima del segundo.' },
    { k: 'invert', type: 'bool', label: 'Al revés', hint: 'Rojo por debajo y verde por encima, por ejemplo para la batería.' },
  ],
  'ha.statistic': [
    { k: 'entity', type: 'entity', label: 'Sensor', hint: 'Un sensor con estadísticas en Home Assistant, como los de energía o de temperatura.' },
    HA_NAME,
    SHOW_NAME,
    { k: 'stat', type: 'seg', label: 'Qué', opts: [{ v: 'change', l: 'Total' }, { v: 'mean', l: 'Media' }, { v: 'min', l: 'Mínimo' }, { v: 'max', l: 'Máximo' }] },
    { k: 'period', type: 'seg', label: 'Cuándo', opts: [{ v: 'today', l: 'Hoy' }, { v: 'week', l: 'Esta semana' }, { v: 'month', l: 'Este mes' }] },
    { k: 'decimals', type: 'num', label: 'Decimales', min: 0, max: 3, unit: 'n' },
  ],
  heading: [
    { k: 'title', type: 'text', label: 'Título', max: 40, placeholder: 'Salón' },
    { k: 'icon', type: 'text', label: 'Emoji', max: 8, placeholder: '🛋️' },
    { k: 'align', type: 'seg', label: 'Alineación', opts: [{ v: 'left', l: 'Izquierda' }, { v: 'center', l: 'Centro' }] },
    { k: 'line', type: 'bool', label: 'Línea debajo' },
  ],
  value: [
    { k: 'key', type: 'valueKey', label: 'Clave' },
    { k: 'label', type: 'text', label: 'Nombre', max: 40, hint: 'Vacío: el que llega con el valor, o la clave.' },
    { k: 'unit', type: 'text', label: 'Unidad', max: 12, placeholder: 'kWh', hint: 'Vacía: la que llega con el valor.' },
    { k: 'decimals', type: 'num', label: 'Decimales', min: 0, max: 3, unit: 'n' },
    { k: 'icon', type: 'text', label: 'Emoji', max: 8, placeholder: '☀️' },
    { k: 'staleAfterMin', type: 'num', label: 'En gris pasados', min: 0, max: 1440, step: 5, unit: 'min' },
    { type: 'note', text: 'Se envía con POST /api/hooks/values. En API y webhooks tienes el ejemplo para Home Assistant.', go: { label: 'Abrir API y webhooks', route: 'api' } },
  ],
  'ha.sensor': [
    { k: 'entity', type: 'entity', label: 'Sensor' },
    HA_NAME,
    HA_ICON_SPEC,
    SHOW_NAME,
    { k: 'decimals', type: 'num', label: 'Decimales', min: 0, max: 3, unit: 'n' },
    { k: 'sparkline', type: 'bool', label: 'Curva de hoy', hint: 'Cómo ha cambiado en las últimas 24 horas, con el mínimo y el máximo.' },
    CHART_STYLE('De fondo: la curva llena la parte de abajo de la tarjeta, detrás del valor. Debajo: en una franja propia bajo el valor.', (p) => !!p.sparkline),
    { k: 'thresholds', type: 'thresholds', label: 'Colores según el valor', hint: 'Verde por debajo del primero, amarillo entre los dos y rojo por encima del segundo.' },
    { k: 'invert', type: 'bool', label: 'Al revés', hint: 'Rojo por debajo y verde por encima, por ejemplo para la batería.' },
    { k: 'colorOn', type: 'seg', label: 'Color si está activo', opts: [{ v: 'auto', l: 'Auto' }, { v: 'green', l: 'Verde' }, { v: 'yellow', l: 'Amarillo' }, { v: 'red', l: 'Rojo' }], hint: 'Abierto o detectado. Automático: el color de Home Assistant.', show: isBinary },
    { k: 'colorOff', type: 'seg', label: 'Color si no', opts: [{ v: 'auto', l: 'Auto' }, { v: 'green', l: 'Verde' }, { v: 'yellow', l: 'Amarillo' }, { v: 'red', l: 'Rojo' }], hint: 'Cerrado o sin nada detectado.', show: isBinary },
    TEXT_ON('Por ejemplo Enchufado o Abierta. Vacío: lo que dice Home Assistant.', isBinary),
    TEXT_OFF('Por ejemplo Desenchufado o Cerrada. Vacío: lo que dice Home Assistant.', isBinary),
  ],
  'ha.room': [
    { k: 'title', type: 'text', label: 'Nombre de la habitación', max: 40, placeholder: 'Salón' },
    { k: 'rows', type: 'rows', label: 'Filas' },
  ],
  'ha.chart': [
    { k: 'series', type: 'series', label: 'Sensores' },
    { k: 'period', type: 'seg', label: 'Periodo', opts: [{ v: '1h', l: '1 h' }, { v: '6h', l: '6 h' }, { v: '24h', l: '24 h' }, { v: '7d', l: '7 días' }] },
    { k: 'type', type: 'seg', label: 'Tipo', opts: [{ v: 'line', l: 'Líneas' }, { v: 'area', l: 'Área' }, { v: 'bar', l: 'Barras' }] },
    CHART_STYLE('De fondo: la gráfica llena la tarjeta de borde a borde bajo la leyenda, sin ejes.'),
  ],
  'ha.media': [
    { k: 'entity', type: 'entity', label: 'Reproductor' },
    HA_NAME,
    SHOW_NAME,
    SHOW_STATE,
  ],
  'ha.light': [
    { k: 'entity', type: 'entity', label: 'Luz' },
    HA_NAME,
    SHOW_NAME,
    SHOW_STATE,
    { type: 'group', label: 'Qué mostrar' },
    {
      k: 'row', type: 'seg', label: 'Debajo', opts: [{ v: 'auto', l: 'Automático' }, { v: 'color', l: 'Color' }, { v: 'brightness', l: 'Brillo' }, { v: 'none', l: 'Nada' }],
      hint: 'Desde el tamaño pequeño. Automático: los colores si la luz los tiene. En los tamaños cuadrado, mediano y alto, también el brillo.',
    },
    { type: 'note', text: 'Toca el icono para encender o apagar.' },
  ],
  'ha.switch': [
    { k: 'entity', type: 'entity', label: 'Interruptor' },
    HA_NAME,
    SHOW_NAME,
    SHOW_STATE,
    { k: 'colorOn', type: 'seg', label: 'Color si está activo', opts: [{ v: 'auto', l: 'Auto' }, { v: 'green', l: 'Verde' }, { v: 'yellow', l: 'Amarillo' }, { v: 'red', l: 'Rojo' }], hint: 'Encendido. Automático: el color de Home Assistant.' },
    { k: 'colorOff', type: 'seg', label: 'Color si no', opts: [{ v: 'auto', l: 'Auto' }, { v: 'green', l: 'Verde' }, { v: 'yellow', l: 'Amarillo' }, { v: 'red', l: 'Rojo' }], hint: 'Apagado.' },
    TEXT_ON('Por ejemplo En marcha. Vacío: Encendido.'),
    TEXT_OFF('Por ejemplo Parado. Vacío: Apagado.'),
    { type: 'note', text: 'Toca el icono para encender o apagar.' },
  ],
  'ha.climate': [
    { k: 'entity', type: 'entity', label: 'Climatización' },
    HA_NAME,
    { type: 'group', label: 'Qué mostrar' },
    SHOW_NAME,
    SHOW_STATE,
    { k: 'modes', type: 'modes', label: 'Modos', hint: 'Los que se pueden elegir en la pantalla. Automático: apagado y los dos que más se usan de los que tiene.' },
    { k: 'fan', type: 'bool', label: 'Ventilador', hint: 'Los modos del ventilador, en el tamaño alto.' },
    { k: 'humidity', type: 'bool', label: 'Humedad', hint: 'En los tamaños mediano y alto.' },
  ],
  'ha.cover': [
    { k: 'entity', type: 'entity', label: 'Persiana o toldo' },
    HA_NAME,
    SHOW_NAME,
    SHOW_STATE,
    { type: 'note', text: 'Las puertas de garaje y las cancelas solo se muestran: no se pueden abrir desde una pantalla.' },
  ],
  'ha.scene': [{ k: 'buttons', type: 'buttons', label: 'Botones' }],
  'ha.camera': [
    { type: 'cameraSource' },
    { k: 'entity', type: 'entity', label: 'Cámara' },
    {
      k: 'mode', type: 'seg', label: 'Imagen', opts: [{ v: 'snapshot', l: 'Cada pocos segundos' }, { v: 'live', l: 'En directo' }],
      hint: 'En directo usa WebRTC en las cámaras de Home Assistant que lo tienen: vídeo fluido, directo de Home Assistant a la pantalla. En las demás, las que envían MJPEG se ven fluidas y el resto a unas dos imágenes por segundo. Una cámara en directo por pantalla. En el modo ligero solo con WebRTC, y nunca en esta vista previa.',
    },
    { k: 'everySec', type: 'num', label: 'Nueva imagen cada', min: 2, max: 60, unit: 'sec' },
    { k: 'fit', type: 'seg', label: 'Encaje', opts: [{ v: 'cover', l: 'Llenar la tarjeta' }, { v: 'contain', l: 'Imagen entera' }] },
    { k: 'label', type: 'bool', label: 'Nombre de la cámara' },
    {
      k: 'showWhen', type: 'entity', label: 'Mostrar solo cuando', domains: ['binary_sensor'], optional: true,
      hint: 'Por ejemplo un sensor de movimiento o el timbre: la tarjeta se ve solo mientras está activo.',
    },
  ],
  html: [{ type: 'html' }],
  market: [
    { k: 'coins', type: 'coins', label: 'Monedas' },
    { k: 'layout', type: 'seg', label: 'Cómo', opts: [{ v: 'list', l: 'En lista' }, { v: 'big', l: 'Una en grande' }], hint: 'En grande, si hay varias monedas se van turnando cada 10 segundos.' },
    { k: 'range', type: 'seg', label: 'Periodo', opts: [{ v: '1d', l: '24 h' }, { v: '7d', l: '7 días' }, { v: '30d', l: '30 días' }] },
    { k: 'chart', type: 'seg', label: 'Curva', opts: [{ v: 'area', l: 'Área' }, { v: 'line', l: 'Línea' }, { v: 'none', l: 'Sin curva' }] },
    CHART_STYLE('Debajo: la curva bajo el precio. De fondo: la curva llena la tarjeta de borde a borde, detrás del precio; en una lista, cada moneda lleva la suya detrás.', (p) => p.chart !== 'none'),
    { type: 'note', text: 'Precios de CoinGecko. Este servidor los pide cada dos minutos y los comparte con todas las pantallas.' },
  ],
  sports: [
    { k: 'follow', type: 'follow', label: 'Equipos y competiciones' },
    { k: 'show', type: 'seg', label: 'Qué partidos', opts: [{ v: 'auto', l: 'Automático' }, { v: 'next', l: 'Próximos' }, { v: 'last', l: 'Últimos' }], hint: 'Automático: el partido en directo o, si no hay, el último resultado y el siguiente partido de cada equipo.' },
    { k: 'max', type: 'num', label: 'Partidos como mucho', min: 1, max: 8, unit: 'n' },
    { k: 'crests', type: 'bool', label: 'Escudos' },
    { k: 'updated', type: 'bool', label: 'Aviso de resultados atrasados', hint: 'La línea «Actualizado hace…» que sale cuando los resultados no llegan a tiempo.' },
    { type: 'note', text: 'Resultados de ESPN, cada minuto mientras se juega. Un equipo se sigue en una competición: para verlo también en la Champions, añádelo otra vez con esa competición.' },
  ],
  stocks: [
    { k: 'symbols', type: 'symbols', label: 'Acciones y fondos' },
    { k: 'layout', type: 'seg', label: 'Cómo', opts: [{ v: 'ticker', l: 'Línea que se mueve' }, { v: 'list', l: 'En lista' }, { v: 'big', l: 'Una en grande' }], hint: 'En grande, si hay varios valores se van turnando.' },
    { k: 'label', type: 'seg', label: 'Mostrar', opts: [{ v: 'both', l: 'Símbolo y nombre' }, { v: 'name', l: 'Solo el nombre' }, { v: 'sym', l: 'Solo el símbolo' }], hint: 'El nombre es el que le pones tú a cada valor.' },
    {
      k: 'currency', type: 'select', label: 'Moneda',
      opts: [{ v: '', l: 'Sin símbolo' }, { v: 'USD', l: 'Dólar ($)' }, { v: 'EUR', l: 'Euro (€)' }, ...FX_CURRENCIES.filter((c) => c !== 'USD' && c !== 'EUR').map((c) => ({ v: c, l: c }))],
      hint: 'Los precios llegan en dólares. En otra moneda se pasan con el cambio del Banco Central Europeo de ese día.',
    },
    { k: 'sparkline', type: 'bool', label: 'Curva', hint: 'Se dibuja con las cotizaciones que este servidor va leyendo, así que tarda unas horas en llenarse.' },
    CHART_STYLE('De fondo: la curva detrás del precio, de borde a borde; en una lista, cada valor lleva la suya detrás.', (p) => (p.layout === 'list' || p.layout === 'big') && !!p.sparkline),
    { type: 'stocksKey' },
  ],
  currency: CURRENCY_FIELDS,
  commute: [
    { type: 'commuteKey' },
    { type: 'commuteRoutes' },
    {
      k: 'look', type: 'select', label: 'Diseño',
      opts: [{ v: 'auto', l: 'Automático' }, { v: 'focus', l: 'Una en grande' }, { v: 'list', l: 'En lista' }, { v: 'line', l: 'Una línea' }, { v: 'pill', l: 'Solo el tiempo' }],
      hint: 'Automático elige según el tamaño de la tarjeta y cuántas rutas hay.',
    },
    { k: 'units', type: 'seg', label: 'Unidades de distancia', opts: [{ v: 'auto', l: 'Automática' }, { v: 'metric', l: 'km' }, { v: 'imperial', l: 'mi' }] },
    { k: 'refreshMin', type: 'select', label: 'Actualizar cada', opts: COMMUTE_REFRESH_MIN.map((m) => ({ v: m, l: `${m} min` })), hint: 'Cada actualización de una ruta es una consulta a Google.' },
    { k: 'showArrival', type: 'bool', label: 'Mostrar hora estimada de llegada', hint: 'Calcula la hora de llegada saliendo en este momento.' },
    { k: 'showRouteSummary', type: 'bool', label: 'Mostrar vía principal', hint: 'Muestra por qué autopista o avenida va la ruta recomendada.' },
    { type: 'note', text: 'Cada ruta que se ve es una consulta a Google en cada actualización. Fuera de su horario no se consulta.' },
  ],
};
