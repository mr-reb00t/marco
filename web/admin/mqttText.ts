// Why the MQTT broker is not connected, in words (codes of server/lib/mqtt.js and server/mqtt.js).
import { t } from './i18n';

const TEXT: Record<string, string> = {
  auth: 'El broker no acepta el usuario o la contraseña.',
  version: 'El broker no habla esta versión de MQTT. Prueba la otra.',
  client_id: 'El broker rechaza el identificador de Marco.',
  refused: 'El broker rechaza la conexión.',
  host: 'No se encuentra esa dirección.',
  unreachable: 'Nadie responde en esa dirección y puerto.',
  tls: 'Falla el certificado TLS. Si es autofirmado, márcalo abajo.',
  timeout: 'El broker no responde a tiempo.',
  protocol: 'Lo que responde ahí no es un broker MQTT.',
  closed: 'El broker cerró la conexión.',
  taken: 'Otro Marco usa el mismo identificador en este broker.',
  subscribe: 'Conectado, pero el broker no deja recibir órdenes a este usuario.',
  invalid: 'Revisa los datos.',
};

export const mqttErrorText = (code: string | null | undefined): string => (code ? t(TEXT[code] ?? 'No se puede conectar con el broker.') : '');
