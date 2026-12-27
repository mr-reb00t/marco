// Marco as a Home Assistant app (homeassistant/app/marco): what only happens there. Off everywhere else: it needs
// MARCO_HA_APP=1, which only the app's config.yaml sets, and the SUPERVISOR_TOKEN the Supervisor gives each app.
//
// - Home Assistant: through the Supervisor's proxy with that token, so nobody creates one by hand (homeassistant.js
//   haSettings). It is read from the environment, goes only to the address below and is never stored, logged or shown.
// - The address other devices open Marco at: the app's own port on this Home Assistant (screensOrigin).
// - Who may use the admin through ingress: administrators of this Home Assistant (haAdmin; ingress.js asks).
// - The integration finds Marco on its own: a discovery message with a token made for it (announceToHomeAssistant).
import { request } from './lib/http.js';
import { openHaSocket } from './haWs.js';
import { getConfig, getSecrets, updateConfig, updateSecrets } from './store.js';
import { defaultConfig } from './core/defaults.js';
import { isValidTimeZone } from './core/lib/tz.js';
import { createToken, revokeToken } from './tokens.js';
import { INTEGRATION_SCOPES } from './core/valuesCore.js';

const SUPERVISOR = 'http://supervisor';
/** The Supervisor on the apps' network: the only address that ingress requests come from. */
export const SUPERVISOR_IP = '172.30.32.2';
/** Where ingress requests arrive. It is not in the app's `ports`, so nothing outside that network reaches it. */
export const INGRESS_PORT = 8099;
/** Marco's own port inside the container (config.yaml `ports`). */
const APP_PORT = '3000/tcp';

let supervisorUrl = SUPERVISOR;
/** Tests: a fake Supervisor. */
export const _setSupervisor = (url = SUPERVISOR) => {
  supervisorUrl = url;
  admins = { at: 0, ids: new Set(), pending: null };
  screens = { at: 0, origin: '' };
};

const token = () => process.env.SUPERVISOR_TOKEN || '';
export const runsAsHaApp = () => process.env.MARCO_HA_APP === '1' && Boolean(token());
/** Home Assistant through the Supervisor: { url, token }. */
export const supervisorCore = () => ({ url: `${supervisorUrl}/core`, token: token() });

/**
 * At startup: the example address of the defaults gives way to the Home Assistant Marco runs on (nobody typed it: there
 * is no token for it), and a fresh install has it switched on, in Home Assistant's time zone (haStart.js), until the
 * owner says otherwise.
 */
export function prepareHaApp({ fresh }) {
  const ha = getConfig().homeassistant;
  const example = ha.url === defaultConfig().homeassistant.url && !getSecrets().homeassistant?.token;
  if (!(example && ha.url) && !(fresh && !ha.enabled)) return;
  updateConfig((c) => {
    if (example) c.homeassistant.url = '';
    if (!fresh) return;
    c.homeassistant.enabled = true;
    if (isValidTimeZone(process.env.MARCO_HA_TZ)) c.datetime.timezone = process.env.MARCO_HA_TZ;
  }, { reason: 'server', backup: false });
}

/** One call to the Supervisor's own API; its `data`. */
async function supervisor(path, { method = 'GET', body } = {}) {
  const res = await request(`${supervisorUrl}${path}`, {
    method, timeout: 10_000, redirect: 'error', headers: { authorization: `Bearer ${token()}`, 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return (res.text ? JSON.parse(res.text) : {}).data ?? {};
}

/** Commands to Home Assistant over one connection of their own (the mirror may be set to another Home Assistant). */
async function ask(...messages) {
  const sock = await openHaSocket({ ...supervisorCore(), timeout: 8000 });
  try {
    return await Promise.all(messages.map((m) => sock.call(m, 8000)));
  } finally {
    sock.close();
  }
}

// ---- administrators ------------------------------------------------------------------------------------------------

const ADMINS_TTL = 60_000;
let admins = { at: 0, ids: new Set(), pending: null };

/** Reads which users of Home Assistant are administrators now (active, the owner or in the administrators group). */
async function readAdmins() {
  const [users] = await ask({ type: 'config/auth/list' });
  if (!Array.isArray(users)) throw new Error('no user list');
  const ids = users.filter((u) => u?.is_active !== false && (u?.is_owner === true || u?.group_ids?.includes?.('system-admin'))).map((u) => String(u.id));
  admins = { at: Date.now(), ids: new Set(ids), pending: null };
}

/** true or false: `userId` is an administrator (answers of the last minute are reused). Throws when nobody can tell. */
export async function haAdmin(userId) {
  if (Date.now() - admins.at > ADMINS_TTL) {
    admins.pending ??= readAdmins().finally(() => { admins.pending = null; });
    await admins.pending;
  }
  return admins.ids.has(userId);
}

/** The same from what is known, without waiting: for a stream that stays open. A stale answer is renewed meanwhile. */
export function stillHaAdmin(userId) {
  if (Date.now() - admins.at > ADMINS_TTL && !admins.pending) haAdmin(userId).catch(() => {});
  return admins.ids.has(userId);
}

// ---- the address of the screens ------------------------------------------------------------------------------------

const SCREENS_TTL = 60_000;
let screens = { at: 0, origin: '' };

/** "http://192.168.1.50:3000": Marco's own port on this Home Assistant. '' when the port is off or not known yet. */
export const screensOrigin = () => screens.origin;

/** Reads it again when it is old: the port from the app's settings, the host from Home Assistant's internal address. */
export async function refreshScreensOrigin(now = Date.now()) {
  if (now - screens.at < SCREENS_TTL) return screens.origin;
  screens = { ...screens, at: now };
  try {
    const [info, [urls]] = await Promise.all([supervisor('/addons/self/info'), ask({ type: 'network/url' })]);
    const port = Number(info?.network?.[APP_PORT]) || 0;
    const host = urls?.internal ? new URL(urls.internal).hostname : 'homeassistant.local';
    screens.origin = port ? `http://${host}:${port}` : '';
  } catch (err) {
    screens.at = 0;
    console.warn('[ha-app] the address of the screens is not known yet:', err.message);
  }
  return screens.origin;
}

// ---- the integration -----------------------------------------------------------------------------------------------

/**
 * Tells Home Assistant that Marco is here, so its integration offers to connect with one confirmation. The message
 * carries a token with the integration's scopes. Only its id and the message's are kept (secrets.haDiscovery), so a new
 * token is made when there is none that works: the first time, and after the owner revokes it.
 */
export async function announceToHomeAssistant() {
  const old = getSecrets().haDiscovery;
  if (old?.uuid && getSecrets().apiTokens.some((t) => t.id === old.tokenId)) return false;
  const info = await supervisor('/addons/self/info');
  const made = createToken('Home Assistant', { scopes: INTEGRATION_SCOPES });
  if (made.error) throw new Error(made.error);
  try {
    if (old?.uuid) await supervisor(`/discovery/${encodeURIComponent(old.uuid)}`, { method: 'DELETE' }).catch(() => {});
    const { uuid } = await supervisor('/discovery', {
      method: 'POST', body: { service: 'marco', config: { host: info.hostname, port: 3000, token: made.token } },
    });
    updateSecrets((s) => { s.haDiscovery = { uuid: String(uuid), tokenId: made.info.id }; });
    return true;
  } catch (err) {
    revokeToken(made.info.id);
    throw err;
  }
}
