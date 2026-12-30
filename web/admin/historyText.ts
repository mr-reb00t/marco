// The change history in words: the server sends which settings changed (server/core/historyCore.js) and this names them
// in the admin's language. Plain TypeScript without Preact, so the tests can load it.
import { t } from './i18n';
import { LANG_NAMES } from '../shared/i18n';
import type { HistoryChange, HistoryItem, HistoryValue, Lang } from '../shared/types';
import { sectionLabel } from './activityText';

/** Name of every setting the server can name, by config path ('*.x': of a thing in a list). Spanish keys for t(). */
export const FIELD_LABELS: Record<string, string> = {
  name: 'Nombre', slug: 'Dirección',
  'screen.language': 'Idioma', 'screen.fontScale': 'Tamaño de letra', 'screen.theme': 'Tema', 'screen.style': 'Estilo', 'screen.accent': 'Color de acento',
  'screen.orientation': 'Orientación', 'screen.touch': 'Pantalla táctil',
  'screen.highContrast': 'Alto contraste', 'screen.easyReading': 'Lectura fácil', 'screen.lessMotion': 'Menos movimiento', 'layout.simpleDay': 'Día sencillo',
  'screen.nightMode.enabled': 'Modo noche', 'screen.nightMode.from': 'Modo noche desde', 'screen.nightMode.to': 'Modo noche hasta',
  'screen.nightMode.dim': 'Brillo de noche', 'screen.nightMode.action': 'Durante el modo noche',
  'layout.preset': 'Diseño',
  'background.enabled': 'Mostrar fotos de fondo', 'background.source': 'Origen de las fotos', 'background.intervalSec': 'Cambiar foto cada',
  'background.brightness': 'Brillo', 'background.ambient': 'Efecto ambiental',
  'calendar.enabled': 'Mostrar calendario', 'calendar.view': 'Tipo de vista', 'calendar.weeks': 'Semanas a mostrar', 'calendar.weekStart': 'La semana empieza en',
  'calendar.startOn': 'El calendario empieza en', 'calendar.maxEventsPerDay': 'Máx. eventos visibles por día', 'calendar.showLegend': 'Leyenda de calendarios',
  'calendar.showLocation': 'Ubicación del evento', 'calendar.showEndTime': 'Hora de fin', 'calendar.hidePast': 'Solo eventos actuales y futuros',
  'datetime.enabled': 'Mostrar fecha y hora', 'datetime.clock': 'Reloj', 'datetime.format24': '24 h', 'datetime.showSeconds': 'Mostrar segundos',
  'datetime.clockSize': 'Tamaño del reloj',
  'weather.enabled': 'Mostrar el tiempo', 'weather.forecastDays': 'Días de previsión', 'news.enabled': 'Mostrar noticias', 'news.rotateSec': 'Cambiar titular cada',
  'todo.enabled': 'Mostrar tareas', 'countdowns.enabled': 'Mostrar cuentas atrás', 'countdowns.max': 'Cuentas atrás a la vez',
  'message.enabled': 'Mostrar mensaje', 'message.text': 'Texto', 'alerts.enabled': 'Mostrar avisos y mensajes programados', 'alerts.sound': 'Sonido', 'alerts.volume': 'Volumen',
  'privacy.hidePhotos': 'Ocultar las fotos en modo privado',
  'canvas.background': 'Fondo', 'canvas.touch': 'Permitir tocar en la pantalla', 'canvas.density': 'Densidad', 'canvas.sidebar.side': 'Barra lateral',
  defaultScreen: 'Pantalla predeterminada', 'calendar.mergeDuplicates': 'Juntar eventos repetidos', 'datetime.timezone': 'Zona horaria',
  'weather.provider': 'Fuente de datos', 'weather.locationName': 'Lugar', 'weather.units': 'Unidades', 'news.maxItems': 'Máximo de titulares',
  'localEvents.enabled': 'Mostrar eventos locales', 'localEvents.name': 'Nombre', 'birthdays.enabled': 'Mostrar cumpleaños', 'birthdays.name': 'Nombre',
  'birthdays.showAge': 'Mostrar la edad', 'homeassistant.enabled': 'Conexión', 'immich.enabled': 'Conexión',
  'auth.passwordLoginEnabled': 'Permitir entrar con contraseña', 'security.displayAccess': 'Acceso a las pantallas',
  'family.enabled': 'Familia', 'family.showPoints': 'Estrellas', 'family.meals.enabled': 'Menús',
  'family.money.enabled': 'Paga', 'family.money.currency': 'Moneda', 'family.money.onFamilyPage': 'Dinero en la página familiar',
  '*.enabled': 'Activo', '*.name': 'Nombre', '*.color': 'Color', '*.emoji': 'Emoji', '*.date': 'Fecha', '*.refreshMin': 'Actualizar cada', '*.done': 'Hecha', '*.hidden': 'Oculto',
  'screen.customCss': 'CSS personalizado', 'screen.overlays': 'HTML sobre la pantalla', 'screen.decoration': 'Decoración', 'screen.glass': 'Cristal', 'background.rules': 'Fondos especiales', 'background.ambientVideo': 'Vídeo del efecto ambiental',
  'calendar.sourceIds': 'Calendarios en esta pantalla', 'privacy.schedule': 'Horario', 'admin.newsSeen': 'Novedades vistas', 'homeassistant.url': 'Dirección', 'homeassistant.doorbell': 'Timbre', 'immich.url': 'Dirección',
  'auth.allowedGoogleEmails': 'Emails de Google permitidos', 'family.meals': 'Menús',
  'family.money.allowances': 'Paga de cada niño', 'family.money.rate': 'Estrellas por dinero',
  '*.url': 'Dirección', '*.match': 'Palabras', '*.privacy': 'En modo privado', '*.kind': 'Tipo', '*.schedule': 'Horario', '*.days': 'Días', '*.pos': 'Sitio y tamaño',
  '*.portrait': 'Sitio en vertical', '*.props': 'Contenido', '*.style': 'Estilo', '*.steps': 'Pantallas', '*.options': 'Opciones',
};

/** Words for the values of settings with a fixed set of choices. Spanish keys for t(). */
const CHOICES: Record<string, Record<string, string>> = {
  'screen.theme': { dark: 'Oscuro', light: 'Claro', auto: 'Automático' },
  'screen.style': { classic: 'Clásico', modern: 'Moderno' },
  'screen.orientation': { auto: 'Automática', landscape: 'Siempre horizontal', portrait: 'Siempre vertical' },
  'screen.nightMode.action': { dim: 'Atenuar', bedside: 'Vista de mesilla', black: 'En negro' },
  'layout.preset': {
    bigCalendar: 'Calendario grande', twoWeeks: 'Dos semanas', leftRight: 'Izquierda / Derecha', topBottom: 'Arriba / Abajo', agenda: 'Agenda', today: 'Hoy', people: 'Por persona',
    board: 'Tablero', bigTime: 'Hora grande', photoFrame: 'Marco de fotos', bedside: 'Mesilla', planner: 'Planificador', simpleDay: 'Día sencillo', widget: 'Widget', video: 'Vídeos', kidsRoutines: 'Rutinas',
    kidsFamily: 'Familia', kidsMeals: 'Semana de comidas', canvas: 'Personalizado',
  },
  'background.source': { stock: 'Stock', gallery: 'Mi galería', mixed: 'Mezcla', immich: 'Immich', folder: 'Carpetas' },
  'background.ambient': { none: 'Ninguno', aurora: 'Aurora', particles: 'Partículas', video: 'Vídeo' },
  'calendar.view': { month: 'Mensual', week: 'Semanal', agenda: 'Agenda' },
  'calendar.weeks': { auto: 'Auto' },
  'calendar.weekStart': { 0: 'Domingo', 1: 'Lunes' },
  'calendar.startOn': { week: 'Primer día de la semana', today: 'Hoy' },
  'datetime.clock': { digital: 'Digital', analog: 'Analógico' },
  'canvas.background': { photo: 'Foto', ambient: 'Animado', solid: 'Color' },
  'canvas.density': { compact: 'Compacta', normal: 'Normal' },
  'canvas.sidebar.side': { none: 'Ninguna', left: 'Izquierda', right: 'Derecha', top: 'Arriba', bottom: 'Abajo' },
  'weather.units': { metric: '°C', imperial: '°F' },
  'security.displayAccess': { open: 'Abierto (red local)', private: 'Privado' },
};
/** What a setting left out of the config means. */
const ABSENT: Record<string, HistoryValue> = { 'canvas.density': 'normal', 'calendar.mergeDuplicates': false, 'screen.touch': false, 'screen.highContrast': false, 'screen.easyReading': false, 'screen.lessMotion': false, '*.hidden': false, 'family.money.onFamilyPage': false };

const PERCENT = new Set(['screen.fontScale', 'screen.nightMode.dim', 'background.brightness', 'datetime.clockSize', 'alerts.volume']);
const SECONDS = new Set(['background.intervalSec', 'news.rotateSec']);

/** A setting's value as the admin says it. Colours stay '#rrggbb' (HistoryLines draws the dot). */
export function valueText(field: string, value: HistoryValue): string {
  const v = value ?? ABSENT[field] ?? null;
  if (v === null || v === '') return '–';
  if (typeof v === 'boolean') return v ? t('sí') : t('no');
  const word = CHOICES[field]?.[String(v)];
  if (word) return t(word);
  if (field === 'screen.language') return LANG_NAMES[v as Lang] ?? String(v);
  if (typeof v === 'number') {
    if (PERCENT.has(field)) return `${Math.round(v * 100)}%`;
    if (SECONDS.has(field)) return v >= 60 && v % 60 === 0 ? `${v / 60} min` : `${v} s`;
    if (field === '*.refreshMin') return `${v} min`;
  }
  return String(v);
}

/** One line of a change: what (a setting or a thing), and what happened to it. */
export interface HistoryLine {
  op: 'add' | 'del' | 'chg';
  text: string;
  /** a setting's old and new value */
  from?: string;
  to?: string;
}

/** Names of the lists, for a thing without a name of its own. Spanish keys for t(). */
const THING: Record<string, string> = {
  'calendar.sources': 'Calendario', 'calendar.iconRules': 'Regla de iconos', 'news.feeds': 'Fuente', 'todo.items': 'Tarea', 'todo.lists': 'Lista', 'localEvents.items': 'Evento',
  'birthdays.items': 'Cumpleaños', 'eventRules.items': 'Filtro', 'countdowns.items': 'Cuenta atrás', 'schedules.items': 'Mensaje', 'carousels.items': 'Carrusel', widgets: 'Widget',
  cameras: 'Cámara', 'family.members': 'Persona', 'family.chores': 'Rutina', 'family.rewards': 'Premio',
};

const label = (field: string) => (FIELD_LABELS[field] ? t(FIELD_LABELS[field]) : t('Otro ajuste'));

function itemLine(it: HistoryItem, kindName: (k: string) => string): HistoryLine {
  if (it.op === 'value') return { op: 'chg', text: label(it.field), from: valueText(it.field, it.from), to: valueText(it.field, it.to) };
  if (it.op === 'set') return { op: 'chg', text: label(it.field) };
  if (it.op === 'order') return { op: 'chg', text: t('Orden') };
  const name = it.name || (it.kind ? t(kindName(it.kind)) : t(THING[it.list] ?? 'Elemento'));
  if (it.op === 'added') return { op: 'add', text: name };
  if (it.op === 'removed') return { op: 'del', text: name };
  const f = it.fields ?? [];
  // one setting with its values, or the names of the ones that changed
  if (f.length === 1 && f[0].from !== undefined) return { op: 'chg', text: `${name} · ${label(f[0].field)}`, from: valueText(f[0].field, f[0].from), to: valueText(f[0].field, f[0].to ?? null) };
  return { op: 'chg', text: f.length ? `${name} · ${[...new Set(f.map((x) => label(x.field)))].join(', ').toLocaleLowerCase()}` : name };
}

/** Lines that say the same (twelve clocks moved) become one with the count. */
function group(lines: HistoryLine[]): HistoryLine[] {
  const out = new Map<string, HistoryLine & { n: number }>();
  for (const l of lines) {
    const k = `${l.op}|${l.text}|${l.from ?? ''}|${l.to ?? ''}`;
    const hit = out.get(k);
    if (hit) hit.n++;
    else out.set(k, { ...l, n: 1 });
  }
  return [...out.values()].map(({ n, ...l }) => (n > 1 ? { ...l, text: `${l.text} ×${n}` } : l));
}

export interface HistoryBlock {
  /** the section or the screen, e.g. "Cocina › Diseño" */
  title: string;
  /** a change inside a screen: the screen and the section */
  on?: { screen: string; section: string };
  lines: HistoryLine[];
  /** other settings that changed */
  more: number;
  /** a whole screen that came or went */
  screen?: 'added' | 'removed';
}

/** The changes of a save (or of going back to a version), ready to draw. `kindName`: a card's name (builder/kinds.ts, loaded on demand). */
export const historyBlocks = (changes: HistoryChange[], kindName: (k: string) => string): HistoryBlock[] =>
  changes.map((c) => {
    if (c.what !== 'changed') return { title: c.screen || t('Pantalla'), lines: [], more: 0, screen: c.what };
    const rest = { lines: group((c.items ?? []).map((it) => itemLine(it, kindName))), more: c.more ?? 0 };
    if (c.area !== 'screens') return { title: sectionLabel(c.area), ...rest };
    const screen = c.screen || t('Pantallas');
    const section = c.section ? sectionLabel(c.section) : '';
    return { title: section ? `${screen} › ${section}` : screen, on: { screen, section }, ...rest };
  });

/** What a long change touches in one line, by screen: "Salón (Diseño, Fondo), Calendarios, Tiempo". */
export function historySummary(blocks: HistoryBlock[]): string {
  const out: string[] = [];
  const screens = new Map<string, string[]>();
  for (const b of blocks) if (b.on) screens.set(b.on.screen, [...(screens.get(b.on.screen) ?? []), b.on.section].filter(Boolean));
  for (const b of blocks) {
    if (b.screen) out.push(b.screen === 'added' ? t('Pantalla nueva: {name}', { name: b.title }) : t('Pantalla quitada: {name}', { name: b.title }));
    else if (!b.on) out.push(b.title);
    else if (screens.has(b.on.screen)) {
      const sections = screens.get(b.on.screen)!;
      out.push(sections.length ? `${b.on.screen} (${sections.join(', ')})` : b.on.screen);
      screens.delete(b.on.screen);
    }
  }
  return out.join(', ');
}
