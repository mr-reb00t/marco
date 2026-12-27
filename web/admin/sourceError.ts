// Why a calendar could not be read, in the admin's language. A self-hosted server sends its own English message
// (server/lib/http.js, ics.js, google.js, microsoft.js), Marco Cloud a code (apiErrors.ts FETCH_ERROR_MESSAGES).
// Plain TypeScript without Preact, so the tests can load it.
import { FETCH_ERROR_MESSAGES } from './apiErrors';
import { t } from './i18n';

/** Message pattern → code of FETCH_ERROR_MESSAGES, or a Spanish key of its own. First match wins. */
const RULES: [RegExp, string][] = [
  [/not in home assistant any more/i, 'El calendario ya no está en Home Assistant.'],
  [/home assistant is not set up/i, 'Home Assistant no está conectado'],
  [/home assistant (answered|did not answer)/i, 'Home Assistant no responde.'],
  [/caldav account/i, 'El servidor ya no acepta la contraseña de la cuenta. Escríbela otra vez en Cuentas vinculadas.'],
  [/google account|google token|refresh token|microsoft account|microsoft token|invalid_grant|interaction_required|reconnect/i, 'La cuenta ya no da permiso. Vuelve a vincularla en Cuentas vinculadas.'],
  [/not configured/i, 'Falta configurar Google o Microsoft en el servidor.'],
  [/not an icalendar/i, 'La dirección no devuelve un calendario. Comprueba que sea la dirección iCal (.ics).'],
  [/invalid url|unsupported protocol/i, 'La dirección no es válida.'],
  [/\bHTTP 40[13]\b/, FETCH_ERROR_MESSAGES.http_denied],
  [/\bHTTP (404|410)\b/, FETCH_ERROR_MESSAGES.http_not_found],
  [/\bHTTP 429\b/, 'El servidor del calendario pide esperar. Se vuelve a intentar solo.'],
  [/\bHTTP \d{3}\b/, FETCH_ERROR_MESSAGES.http_error],
  [/timeout|ETIMEDOUT/i, FETCH_ERROR_MESSAGES.timeout],
  [/too large/i, FETCH_ERROR_MESSAGES.too_large],
  [/address not allowed/i, FETCH_ERROR_MESSAGES.blocked_url],
  [/address in your home network/i, 'La dirección lleva a otra de tu red local. Escribe esa.'],
  [/redirect/i, FETCH_ERROR_MESSAGES.too_many_redirects],
  [/certificate|self.signed|CERT_|\bSSL\b|\bTLS\b/i, 'El certificado de esa dirección no es de confianza. Si es de tu red local, activa «Certificado autofirmado».'],
  [/ENOTFOUND|EAI_AGAIN/, 'No existe ninguna dirección con ese nombre, o no hay conexión a Internet.'],
  [/ECONN|EHOST|ENET|could not connect|fetch failed|socket hang up/i, FETCH_ERROR_MESSAGES.fetch_failed],
];

/** `text` in words, and the server's own message when it says more (null when it does not). */
export function sourceErrorText(error: string | null | undefined): { text: string; detail: string | null } {
  const e = (error ?? '').trim();
  if (!e) return { text: t('No se pudo leer el calendario'), detail: null };
  if (Object.hasOwn(FETCH_ERROR_MESSAGES, e)) return { text: t(FETCH_ERROR_MESSAGES[e]), detail: null };
  const hit = RULES.find(([re]) => re.test(e));
  return { text: t(hit ? hit[1] : 'No se pudo leer el calendario'), detail: e };
}
