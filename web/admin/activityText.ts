// Localized one-line description of an activity log entry (the server stores only type + data).
import type { ActivityEntry } from '../shared/types';
import type { IconName } from './components/icons';
import { getLang, locale, nScreens, t } from './i18n';
import { fetchErrorText } from './apiErrors';
import { mqttErrorText } from './mqttText';
import { moneyText } from '../shared/money';

const str = (v: unknown) => (v === undefined || v === null ? '' : String(v));
// quoted value: Polish uses „ ”, German „ “, Dutch and Danish “ ”, the other languages « »
const q = (v: unknown) => (str(v) ? (getLang() === 'pl' ? `„${str(v)}”` : getLang() === 'de' ? `„${str(v)}“` : ['nl', 'da'].includes(getLang()) ? `“${str(v)}”` : getLang() === 'fr' ? `«\u00a0${str(v)}\u00a0»` : `«${str(v)}»`) : '');

export const ACTIVITY_GROUPS: { value: string; label: string; icon: IconName }[] = [
  { value: '', label: 'Todo', icon: 'list' },
  { value: 'auth', label: 'Accesos', icon: 'user' },
  { value: 'config', label: 'Configuración', icon: 'settings' },
  { value: 'backup', label: 'Copias', icon: 'archive' },
  { value: 'source', label: 'Calendarios', icon: 'calendar' },
  { value: 'calendar', label: 'Eventos cambiados', icon: 'edit' },
  { value: 'announce', label: 'Avisos', icon: 'megaphone' },
  { value: 'watch', label: 'Vigilancia', icon: 'eye' },
  { value: 'token', label: 'API', icon: 'key' },
  { value: 'display', label: 'Pantallas', icon: 'monitor' },
  { value: 'privacy', label: 'Modo privado', icon: 'lock' },
  { value: 'family', label: 'Familia', icon: 'star' },
  { value: 'ha', label: 'Home Assistant', icon: 'home' },
  { value: 'google', label: 'Google', icon: 'google' },
];

/** Human name of a config section key as logged in config.saved (`calendar`, `screens:cocina.layout`…). */
export function sectionLabel(key: string): string {
  const m = /^screens:([^.]+)\.?(.*)$/.exec(key);
  const names: Record<string, string> = {
    calendar: 'Calendarios', datetime: 'Fecha y hora', weather: 'Tiempo', news: 'Noticias', todo: 'Tareas', localEvents: 'Eventos locales',
    birthdays: 'Cumpleaños', eventRules: 'Filtros', countdowns: 'Cuentas atrás', schedules: 'Mensajes programados', homeassistant: 'Home Assistant', immich: 'Immich',
    auth: 'Seguridad', screens: 'Pantallas', defaultScreen: 'Pantalla predeterminada', screen: 'Ajustes', layout: 'Diseño', background: 'Fondo',
    message: 'Mensaje', alerts: 'Avisos', security: 'Acceso a las pantallas', privacy: 'Modo privado', carousels: 'Carruseles',
    family: 'Familia', widgets: 'Widgets', admin: 'Inicio y menú', cameras: 'Cámaras', photoFolders: 'Carpetas de fotos', mqtt: 'MQTT', canvas: 'Personalizado', video: 'Vídeos', bins: 'Basura', notices: 'Avisos y vigilancia', ai: 'Quién lee las fotos y los PDF',
  };
  if (m) return `${m[1]}${m[2] ? ` › ${t(names[m[2]] ?? m[2])}` : ''}`;
  return t(names[key] ?? key);
}

/** Why an event was not added, changed or deleted (EventWriteError), in words; '' for one with nothing to say. */
function writeErrorText(code: string): string {
  const texts: Record<string, string> = {
    offline: 'el calendario no responde', conflict: 'había cambiado mientras tanto', not_found: 'ya no estaba', no_permission: 'la cuenta no deja escribir',
    reconnect: 'hay que volver a vincular la cuenta', events_full: 'el calendario local está lleno', read_only: 'ese evento no se puede cambiar', calendar_off: 'el calendario local está apagado',
  };
  return Object.hasOwn(texts, code) ? t(texts[code]) : '';
}

/** Pocket money (#82): an amount that changed a balance, or a kid's request to turn stars into money. */
function moneyActivity(d: Record<string, any>): string {
  const vars = { member: str(d.member), stars: str(d.stars), amount: moneyText(Math.abs(Number(d.amount) || 0), str(d.currency) || 'EUR', locale()) };
  if (!d.kind) return d.asked ? t('{member} pide cambiar {stars} ⭐ por dinero', vars) : d.via === 'member' ? t('{member} ya no pide cambiar {stars} ⭐ por dinero', vars) : t('Cambio de {stars} ⭐ por dinero rechazado ({member})', vars);
  const text = d.kind === 'allowance' ? t('Paga de {member}: {amount}', vars)
    : d.kind === 'stars' ? t('Estrellas por dinero: {stars} ⭐, {amount} ({member})', vars)
      : d.kind === 'payout' ? t('Pagado a {member}: {amount}', vars)
        : Number(d.amount) < 0 ? t('Dinero quitado a {member}: {amount}', vars) : t('Dinero añadido a {member}: {amount}', vars);
  return (d.undone ? t('Deshecho: {what}', { what: text }) : text) + (d.date ? ` · ${str(d.date)}` : '') + (d.note ? ` · ${q(d.note)}` : '') + (d.asked ? ` · ${t('pedido desde un móvil')}` : '');
}

export function describeActivity(e: ActivityEntry): { icon: IconName; text: string } {
  const d = (e.data ?? {}) as Record<string, any>;
  switch (e.type) {
    case 'auth.login': {
      const base = d.method === 'google' ? t('Inicio de sesión con Google') : t('Inicio de sesión con contraseña');
      return { icon: 'user', text: d.twoFactor === 'recovery' ? `${base} · ${t('con un código de recuperación')}` : d.twoFactor ? `${base} · ${t('con verificación en dos pasos')}` : base };
    }
    case 'auth.login_failed':
      return { icon: 'alert', text: d.reason ? t('Intento de acceso fallido ({reason})', { reason: str(d.reason) }) : t('Intento de acceso fallido') };
    case 'auth.logout':
      return { icon: 'logout', text: t('Cierre de sesión') };
    case 'auth.logout_all':
      return { icon: 'logout', text: t('Cierre de sesión en todos los dispositivos') };
    case 'auth.setup_completed':
      return { icon: 'sparkles', text: t('Configuración inicial completada') + (d.screen ? ` · ${str(d.screen)}` : '') };
    case 'auth.setup_rejected':
      return { icon: 'alert', text: t('Asistente de configuración rechazado ({reason})', { reason: str(d.reason) }) };
    case 'auth.password_changed':
      return { icon: 'key', text: t('Contraseña cambiada') };
    case 'auth.2fa_enabled':
      return { icon: 'shield', text: t('Verificación en dos pasos activada') };
    case 'auth.2fa_disabled':
      return { icon: 'shield', text: t('Verificación en dos pasos desactivada') };
    case 'auth.2fa_failed':
      return { icon: 'alert', text: t('Código de verificación incorrecto') };
    case 'auth.2fa_codes_renewed':
      return { icon: 'shield', text: t('Nuevos códigos de recuperación') };
    case 'google.connected':
      return { icon: 'google', text: t('Cuenta de Google vinculada: {email}', { email: str(d.email ?? d.account) }) };
    case 'google.removed':
      return { icon: 'google', text: t('Cuenta de Google desvinculada: {email}', { email: str(d.email ?? d.account) }) };
    case 'microsoft.connected':
      return { icon: 'microsoft', text: t('Cuenta de Microsoft vinculada: {email}', { email: str(d.email ?? d.account) }) };
    case 'microsoft.removed':
      return { icon: 'microsoft', text: t('Cuenta de Microsoft desvinculada: {email}', { email: str(d.email ?? d.account) }) };
    case 'caldav.connected':
      return { icon: 'calendar', text: t('Cuenta CalDAV vinculada: {email}', { email: str(d.account) }) };
    case 'caldav.removed':
      return { icon: 'calendar', text: t('Cuenta CalDAV desvinculada: {email}', { email: str(d.account) }) };
    case 'calendar.event': {
      const vars = { title: q(d.title) || '–', calendar: str(d.calendar) };
      const text = d.action === 'created' ? t('Evento añadido en {calendar}: {title}', vars)
        : d.action === 'updated' ? t('Evento cambiado en {calendar}: {title}', vars)
          : d.action === 'deleted' ? t('Evento eliminado de {calendar}: {title}', vars)
            : t('No se pudo cambiar un evento de {calendar}: {title}', vars);
      const why = d.action === 'failed' ? writeErrorText(str(d.error)) : '';
      return { icon: d.action === 'failed' ? 'alert' : d.action === 'deleted' ? 'trash' : 'calendar', text: text + (d.date ? ` · ${str(d.date)}` : '') + (d.scope === 'all' ? ` · ${t('toda la serie')}` : '') + (why ? ` · ${why}` : '') };
    }
    case 'calendar.import': {
      const from = d.with === 'local' ? t('sin IA') : str(d.with);
      return d.error
        ? { icon: 'alert', text: `${t('No se pudo leer un documento')} · ${from}` }
        : { icon: 'sparkles', text: `${t('Documento leído. Eventos encontrados: {n}', { n: Number(d.found) || 0 })} · ${from}` };
    }
    case 'family.meal':
      return { icon: 'utensils', text: d.text ? t('Menú del {date}: {text}', { date: str(d.date), text: q(d.text) }) : t('Comida quitada del menú del {date}', { date: str(d.date) }) };
    case 'calendar.feed':
      return {
        icon: d.action === 'rejected' ? 'alert' : 'link',
        text: d.action === 'revoked' ? t('Enlace iCal de Marco quitado') : d.action === 'regenerated' ? t('Enlace iCal de Marco cambiado por uno nuevo') : d.action === 'rejected' ? t('Enlace iCal no válido') : t('Enlace iCal de Marco creado'),
      };
    case 'spotify.connected':
      return { icon: 'music', text: t('Cuenta de Spotify conectada: {name}', { name: str(d.name) }) };
    case 'spotify.removed':
      return { icon: 'music', text: t('Cuenta de Spotify desconectada: {name}', { name: str(d.name) }) };
    case 'spotify.app_saved':
      return { icon: 'music', text: t('App de Spotify guardada') };
    case 'spotify.app_removed':
      return { icon: 'music', text: t('App de Spotify quitada') };
    case 'todoist.linked':
      return { icon: 'checklist', text: d.name ? t('Cuenta de Todoist vinculada: {name}', { name: str(d.name) }) : t('Cuenta de Todoist vinculada') };
    case 'todoist.removed':
      return { icon: 'checklist', text: t('Cuenta de Todoist desvinculada') };
    case 'config.saved': {
      const secs: string[] = Array.isArray(d.sections) ? d.sections : [];
      const list = secs.slice(0, 4).map(sectionLabel).join(', ') + (secs.length > 4 ? ` +${secs.length - 4}` : '');
      return { icon: 'check', text: secs.length ? t('Configuración guardada: {list}', { list }) : t('Configuración guardada') };
    }
    case 'config.restored':
      return {
        icon: 'history',
        text: t('Copia restaurada {id}', { id: q(d.id ?? d.backup) }) + (Array.isArray(d.repaired) && d.repaired.length ? ` · ${t('valores corregidos: {list}', { list: d.repaired.slice(0, 5).join(', ') })}` : ''),
      };
    case 'config.imported':
      return { icon: 'upload', text: Array.isArray(d.sections) && d.sections.length ? t('Configuración importada: {list}', { list: d.sections.map(sectionLabel).join(', ') }) : t('Configuración importada') };
    case 'config.exported':
      return { icon: 'download', text: d.secrets ? t('Configuración exportada (con secretos)') : t('Configuración exportada') };
    case 'config.migrated':
      if (d.canvasGrid && !d.from && !d.displayAccess) return { icon: 'wand', text: t('Pantallas personalizadas pasadas a la nueva cuadrícula (se ven igual)') };
      return d.from
        ? { icon: 'wand', text: t('Configuración migrada al formato multipantalla') }
        : { icon: 'wand', text: t('Instalación existente: pantallas en modo abierto (sin clave). Recomendado: enlaces privados.') };
    case 'backup.created':
      return { icon: 'archive', text: t('Copia de seguridad creada') };
    case 'backup.deleted':
      return { icon: 'trash', text: t('Copia de seguridad eliminada') };
    case 'source.error':
      return { icon: 'alert', text: t('Error en el calendario {name}: {error}', { name: q(d.name ?? d.sourceId), error: fetchErrorText(str(d.error)) }) };
    case 'source.recovered':
      return { icon: 'check', text: t('Calendario {name} recuperado', { name: q(d.name ?? d.sourceId) }) };
    case 'note.changed':
      return { icon: d.action === 'deleted' ? 'trash' : 'edit', text: t(d.action === 'created' ? 'Nota creada: {name}' : d.action === 'deleted' ? 'Nota borrada: {name}' : d.action === 'cleared' ? 'Dibujo borrado en la nota {name}' : 'Nota cambiada: {name}', { name: q(d.name) || '–' }) };
    case 'wifi.password':
      return { icon: 'wifi', text: t(d.action === 'saved' ? 'Contraseña del wifi {name} guardada' : 'Contraseña del wifi {name} quitada', { name: q(d.ssid) }) };
    case 'watch.problem':
    case 'watch.recovered': {
      const names = Array.isArray(d.names) ? d.names.map(str).join(', ') : '';
      const bad = e.type === 'watch.problem';
      return { icon: bad ? 'alert' : 'check', text: d.what === 'calendar' ? (bad ? t('Calendario que no se actualiza: {names}', { names }) : t('Calendario al día otra vez: {names}', { names })) : bad ? t('Pantalla sin conexión: {names}', { names }) : t('Pantalla conectada otra vez: {names}', { names }) };
    }
    case 'watch.failed':
      return { icon: 'alert', text: t('No se pudo entregar un mensaje de la vigilancia ({channel})', { channel: d.channel === 'ha' ? 'Home Assistant' : 'webhook' }) };
    case 'watch.webhook':
      return { icon: 'link', text: d.set ? t('Webhook de la vigilancia guardado: {host}', { host: str(d.host) }) : t('Webhook de la vigilancia quitado') };
    case 'announce.sent':
      return { icon: 'megaphone', text: t('Aviso enviado: {title}', { title: q(d.title) || '–' }) + (d.via === 'hook' ? ` · ${t('vía webhook')}` : '') };
    case 'announce.cleared':
      return { icon: 'x', text: d.id ? t('Aviso retirado') : t('Avisos retirados') };
    case 'token.created':
      return { icon: 'key', text: t('Token de API creado: {name}', { name: q(d.name) }) };
    case 'token.revoked':
      return { icon: 'trash', text: t('Token de API revocado: {name}', { name: q(d.name) }) };
    case 'token.scopes':
      return { icon: 'key', text: t('Permisos del token {name} cambiados', { name: q(d.name) }) };
    case 'token.used':
      return { icon: 'zap', text: t('Webhook usado: {endpoint}', { endpoint: str(d.endpoint ?? d.path ?? '') }) };
    case 'token.rejected':
      return { icon: 'alert', text: d.reason === 'scope' ? t('Webhook rechazado (el token no tiene permiso para {endpoint})', { endpoint: str(d.endpoint ?? '') }) : t('Webhook rechazado (token no válido)') };
    case 'display.connected':
      return { icon: 'wifi', text: t('Pantalla conectada: {screen}', { screen: str(d.screenName ?? d.screen ?? d.slug ?? d.clientId ?? '') }) };
    case 'privacy.changed': {
      const where = Array.isArray(d.screens) && d.screens.length ? d.screens.map(str).join(', ') : t('todas las pantallas');
      const text = d.mode === 'off' ? t('Modo privado desactivado: {screens}', { screens: where })
        : d.mode === 'on' ? t('Modo privado activado: {screens}', { screens: where })
          : t('Modo privado cambiado: {screens}', { screens: where });
      return { icon: 'lock', text };
    }
    case 'display.command': {
      const a = str(d.action);
      const label = a === 'reload' ? t('recargar') : a === 'identify' ? t('identificar') : a === 'night' ? `${t('modo noche')} ${str(d.mode)}` : a === 'sweep' ? t('barrido de refresco') : a;
      return { icon: 'monitor', text: t('Orden a pantallas: {action}', { action: label }) + (d.delivered != null ? ` · ${nScreens(Number(d.delivered))}` : '') };
    }
    case 'display.show':
      return { icon: 'monitor', text: d.screen ? t('{target} muestra {screen}', { target: str(d.target), screen: str(d.screen) }) : t('{target} vuelve a mostrar lo suyo', { target: str(d.target) }) };
    case 'cameras.credentials':
      return { icon: 'key', text: d.set ? t('Usuario y contraseña de la cámara {name} guardados', { name: str(d.camera) }) : t('Usuario y contraseña de la cámara {name} quitados', { name: str(d.camera) }) };
    case 'display.eink_key':
      return { icon: 'link', text: t(d.action === 'removed' ? 'Dirección de tinta electrónica de {name} quitada' : d.action === 'renewed' ? 'Nueva dirección de tinta electrónica para {name}' : 'Dirección de tinta electrónica creada para {name}', { name: str(d.screen) }) };
    case 'photos.folder_password':
      return { icon: 'key', text: d.set ? t('Contraseña de la carpeta {name} guardada', { name: str(d.folder) }) : t('Contraseña de la carpeta {name} quitada', { name: str(d.folder) }) };
    case 'mqtt.password':
      return { icon: 'key', text: d.set ? t('Contraseña de MQTT guardada') : t('Contraseña de MQTT quitada') };
    case 'mqtt.connected':
      return { icon: 'wifi', text: t('MQTT vuelve a estar conectado') };
    case 'mqtt.offline':
      return { icon: 'alert', text: `${t('MQTT desconectado')}: ${mqttErrorText(str(d.reason))}` };
    case 'mqtt.refused':
      return { icon: 'alert', text: `${t('Orden de MQTT rechazada')}: ${str(d.topic)} (${str(d.reason)})` };
    case 'display.doorbell': {
      const text = d.action === 'dismiss' ? t('Timbre quitado de las pantallas') : d.extended ? t('Timbre: llamaron otra vez') : t('Timbre: llaman a la puerta');
      return { icon: 'bell', text: text + (d.via === 'hook' ? ` · ${t('vía webhook')}` : '') + (d.delivered != null ? ` · ${nScreens(Number(d.delivered))}` : '') };
    }
    case 'display.link_regenerated':
      return { icon: 'link', text: t('Enlace privado regenerado: {screen}', { screen: str(d.screen) }) + (Number(d.disconnected) ? ` · ${nScreens(Number(d.disconnected))}` : '') };
    case 'display.paired':
      return { icon: 'link', text: t('Pantalla vinculada: {name} → {screen}', { name: q(d.name), screen: str(d.screen) }) };
    case 'display.kiosk_exit':
      return { icon: 'logout', text: t('Cierre del kiosko pedido desde la pantalla {screen}', { screen: str(d.screen) }) };
    case 'display.poweroff':
      return { icon: 'power', text: t('Apagado pedido desde la pantalla {screen}', { screen: str(d.screen) }) };
    case 'display.pair_failed':
      return { icon: 'alert', text: t('Código de vinculación incorrecto') };
    case 'display.device_updated':
      return { icon: 'edit', text: t('Dispositivo editado: {name}', { name: q(d.name) }) };
    case 'display.device_revoked':
      return { icon: 'trash', text: t('Dispositivo revocado: {name}', { name: q(d.name) }) };
    case 'update.requested':
      return { icon: 'download', text: d.by === 'auto' ? t('Actualización automática a {v} iniciada', { v: str(d.to) }) : t('Actualización a {v} iniciada', { v: str(d.to) }) };
    case 'update.finished':
      return d.state === 'current'
        ? { icon: 'check', text: t('Marco ya tenía la última versión ({v})', { v: str(d.to) }) }
        : { icon: 'sparkles', text: t('Marco actualizado: {from} → {to}', { from: str(d.from), to: str(d.to) }) };
    case 'update.failed':
      return {
        icon: 'alert',
        text: (d.target ? t('Falló la actualización a {v}', { v: str(d.target) }) : t('Falló la actualización')) + (d.rolledBack ? ` · ${t('Marco ha vuelto a la versión {v}', { v: str(d.from) })}` : ''),
      };
    case 'update.settings':
      return { icon: 'settings', text: d.auto ? t('Actualizaciones automáticas activadas ({from}–{to})', { from: str(d.from), to: str(d.to) }) : t('Ajustes de actualización guardados') };
    case 'family.chore': {
      const vars = { chore: q(d.chore), member: str(d.member) };
      // a parent's change from the panel (#53)
      if (d.action) {
        const day = d.date ? ` · ${str(d.date)}` : '';
        if (d.action === 'skip') return { icon: 'redo', text: t('Saltada hoy: {chore}', vars) + day };
        if (d.action === 'unskip') return { icon: 'undo', text: t('Ya no se salta: {chore}', vars) + day };
        if (d.action === 'turn') return { icon: 'users', text: t('Turno de {chore} para {member}', vars) };
        return { icon: 'check', text: t('Lista otra vez: {chore}', vars) };
      }
      const via = d.via === 'phone' ? t('desde el móvil') : d.via === 'display' ? t('tocando la pantalla {screen}', { screen: str(d.screen) }) : t('desde el panel');
      return {
        icon: d.done ? 'check' : 'x',
        text: (d.done ? t('Rutina hecha: {chore} ({member})', vars) : t('Rutina desmarcada: {chore} ({member})', vars)) + ` · ${via}` + (d.date ? ` · ${str(d.date)}` : ''),
      };
    }
    case 'todo.task': {
      const vars = { task: q(d.task), list: str(d.list) };
      const via = t('tocando la pantalla {screen}', { screen: str(d.screen) });
      return {
        icon: d.done ? 'check' : 'x',
        text: (d.done ? t('Tarea hecha: {task}', vars) : t('Tarea desmarcada: {task}', vars)) + (d.list ? ` (${str(d.list)})` : '') + ` · ${via}`,
      };
    }
    case 'list.changed': {
      const vars = { list: str(d.list), text: q(d.text), n: Number(d.n) || 0 };
      const text = d.action === 'created' ? t('Lista creada: {list}', vars)
        : d.action === 'deleted' ? t('Lista borrada: {list}', vars)
          : d.action === 'add' ? t('Añadido a {list}: {text}', vars)
            : d.action === 'done' ? t('Hecho en {list}: {text}', vars)
              : d.action === 'undone' ? t('Desmarcado en {list}: {text}', vars)
                : d.action === 'clear' ? t('Marcadas quitadas de {list}: {n}', vars)
                  : t('Quitado de {list}: {text}', vars);
      return { icon: 'checklist', text };
    }
    case 'family.redeemed':
      return {
        icon: 'star',
        text: t('Premio canjeado: {reward} ({member}, {cost} ⭐)', { reward: q(d.reward), member: str(d.member), cost: str(d.cost) }) + (d.via === 'phone' ? ` · ${t('desde el móvil')}` : d.via === 'display' ? ` · ${t('tocando la pantalla {screen}', { screen: str(d.screen) })}` : '')
          + (d.asked ? ` · ${t('pedido desde un móvil')}` : ''),
      };
    // #53: a reward asked for from a phone, a request declined or taken back, a goal
    case 'family.asked':
      return { icon: 'star', text: t('Premio pedido: {reward} ({member})', { reward: q(d.reward), member: str(d.member) }) };
    case 'family.declined':
      return d.cancelled
        ? { icon: 'x', text: t('Petición retirada: {reward} ({member})', { reward: q(d.reward), member: str(d.member) }) }
        : { icon: 'x', text: t('Petición rechazada: {reward} ({member})', { reward: q(d.reward), member: str(d.member) }) + (d.via === 'phone' ? ` · ${t('desde el móvil')}` : '') };
    case 'family.goal':
      return d.reward
        ? { icon: 'star', text: t('Meta de {member}: {reward}', { member: str(d.member), reward: q(d.reward) }) }
        : { icon: 'star', text: t('Meta de {member} quitada', { member: str(d.member) }) };
    case 'family.points': {
      const delta = Number(d.delta) > 0 ? `+${str(d.delta)}` : str(d.delta);
      return { icon: 'star', text: t('Estrellas de {member}: {delta} ⭐', { member: str(d.member), delta }) + (d.note ? ` · ${q(d.note)}` : '') };
    }
    case 'family.money':
      return { icon: d.undone ? 'history' : d.declined ? 'x' : 'coins', text: moneyActivity(d) };
    case 'timer':
      return { icon: 'hourglass', text: t(d.action === 'stop' ? 'Temporizador parado: {name}' : 'Temporizador puesto: {name}', { name: d.name ? q(d.name) : t('{n} min', { n: Math.round((Number(d.seconds) / 60) * 10) / 10 }) }) };
    case 'pin.changed':
      return { icon: 'lock', text: t(d.action === 'removed' ? 'PIN de las pantallas táctiles quitado' : 'PIN de las pantallas táctiles cambiado') };
    case 'pin.locked':
      return { icon: 'alert', text: t('PIN mal escrito {n} veces en una pantalla: bloqueada un rato', { n: str(d.tries) }) };
    case 'family.undone':
      return d.kind === 'redemption'
        ? { icon: 'history', text: t('Canje deshecho: {reward} ({member})', { reward: q(d.reward), member: str(d.member) }) }
        : { icon: 'history', text: t('Ajuste de estrellas deshecho ({member})', { member: str(d.member) }) };
    case 'family.link':
      return {
        icon: 'link',
        text: d.action === 'revoked' ? t('Enlace familiar quitado') : d.action === 'regenerated' ? t('Enlace familiar cambiado por uno nuevo') : t('Enlace familiar creado'),
      };
    case 'family.access': {
      const vars = { person: str(d.person), device: str(d.device) };
      if (d.action === 'created') return { icon: 'users', text: t('Acceso creado para {person}', vars) };
      if (d.action === 'link') return { icon: 'link', text: t('Enlace nuevo para {person}', vars) };
      if (d.action === 'deleted') return { icon: 'trash', text: t('Acceso de {person} quitado', vars) };
      if (d.action === 'device_revoked') return { icon: 'x', text: d.self ? t('{person} salió en un móvil ({device})', vars) : t('Móvil de {person} quitado ({device})', vars) };
      return { icon: 'edit', text: t('Acceso de {person} cambiado', vars) };
    }
    case 'family.device':
      return {
        icon: 'user',
        text: t('{person} entró en un móvil nuevo ({device})', { person: str(d.person), device: str(d.device) }) + ` · ${d.via === 'code' ? t('con un código') : t('con el enlace')}`,
      };
    case 'family.code':
      return { icon: 'monitor', text: t('Código para {person} en la pantalla {screen}', { person: str(d.person), screen: str(d.screen) }) };
    case 'family.access_rejected':
      return {
        icon: 'alert',
        text: d.reason === 'invalid_link' ? t('Enlace de acceso no válido') : d.reason === 'invalid_token' ? t('Un móvil sin acceso lo intentó') : t('Código de acceso no válido'),
      };
    case 'family.message':
      return { icon: 'message', text: t('Mensaje de {person}: {text}', { person: str(d.person), text: q(d.text) }) + (d.delivered != null ? ` · ${nScreens(Number(d.delivered))}` : '') };
    case 'family.privacy':
      return { icon: 'lock', text: d.mode === 'on' ? t('Modo privado activado por {person}', { person: str(d.person) }) : t('Modo privado quitado por {person}', { person: str(d.person) }) };
    case 'family.night': {
      const vars = { person: str(d.person) };
      const where = Array.isArray(d.screens) && d.screens.length ? ` · ${d.screens.map(str).join(', ')}` : '';
      return {
        icon: d.mode === 'off' ? 'sun' : 'moon',
        text: (d.mode === 'on' ? t('Modo noche activado por {person}', vars) : d.mode === 'off' ? t('Modo día activado por {person}', vars) : t('Modo automático activado por {person}', vars)) + where,
      };
    }
    case 'family.todo':
      return { icon: 'checklist', text: t('Tarea añadida por {person}: {text}', { person: str(d.person), text: q(d.text) }) };
    case 'family.event':
      return { icon: 'calendar', text: t('Evento añadido por {person}: {title}', { person: str(d.person), title: q(d.title) }) + (d.date ? ` · ${str(d.date)}${d.time ? ` ${str(d.time)}` : ''}` : '') + (d.calendar ? ` · ${str(d.calendar)}` : '') };
    case 'family.key_rejected':
      return { icon: 'alert', text: d.reason === 'rate_limited' ? t('Demasiados intentos con un enlace familiar no válido') : t('Enlace familiar no válido') };
    case 'ha.action': {
      const via = d.via === 'admin' ? t('desde el editor') : t('tocando la pantalla {screen}', { screen: str(d.screen) });
      return {
        icon: 'home',
        text: t('Home Assistant: {service} en {entity}', { service: str(d.service), entity: str(d.entity) }) + ` · ${via}` + (d.flagged ? ` · ${t('parece una puerta')}` : ''),
      };
    }
    case 'activity.cleared':
      return { icon: 'trash', text: t('Registro de actividad vaciado') };
    default:
      return { icon: 'info', text: e.type };
  }
}

/** "token:Home Assistant" → "Home Assistant (API)", "system" → "Sistema" */
export function actorLabel(a: string): string {
  if (!a) return '–';
  if (a === 'system') return t('Sistema');
  if (a === 'anonymous') return t('Anónimo');
  if (a === 'password') return t('Contraseña');
  if (a.startsWith('token:')) return `${a.slice(6)} (API)`;
  if (a === 'family-link') return t('Enlace familiar');
  if (a.startsWith('family:')) return t('{name} (su móvil)', { name: a.slice(7) });
  if (a.startsWith('display:')) return t('Pantalla {screen}', { screen: a.slice(8) });
  return a;
}
