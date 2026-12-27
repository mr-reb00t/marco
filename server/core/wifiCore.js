// Guest wifi (the Wifi de invitados card): the text a phone reads from the QR to join the network, the checks on the
// name and the password, and what a screen gets. The password lives apart from the config (secrets.json here,
// secrets.wifi: [{ ssid, password }], tied to the network name it was saved for); a screen gets the picture of the
// code, and the password itself only when the card says so.
import { encodeQr, packQr } from './qr.js';

/** 'wpa': WPA or WPA2 (and networks that take WPA2 and WPA3); 'wpa3': WPA3 only; 'open': no password. */
export const WIFI_SECURITY = ['wpa', 'wpa3', 'open'];
/** Bytes of a network name (802.11). */
export const SSID_MAX_BYTES = 32;
/** Passwords kept: one per network name. */
export const WIFI_MAX = 12;

const bytes = (s) => new TextEncoder().encode(s).length;
/** A network name as typed, or '' when it is not one. Spaces count: they are part of the name. */
export const cleanSsid = (v) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '') : ''; // eslint-disable-line no-control-regex
  return s.trim() && bytes(s) <= SSID_MAX_BYTES ? s : '';
};
/** A WPA password: 8 to 63 printable characters, or the 64 hex digits of the key itself. */
export const wifiPasswordOk = (v) => typeof v === 'string' && (/^[\x20-\x7e]{8,63}$/.test(v) || /^[0-9a-fA-F]{64}$/.test(v));

/** The characters the format gives a meaning to: \ ; , : and ", each with a backslash before it. */
const escapeWifi = (s) => String(s).replace(/([\\;,:"])/g, '\\$1');

/**
 * The text of the code ("WIFI:T:WPA;S:Casa;P:secreto;;"). WPA3 is T:WPA too, with R:1 (the Wi-Fi Alliance's form: use
 * the newer security only); phones that do not know R read the rest. Hidden networks add H:true.
 */
export function wifiText({ ssid, password = '', security = 'wpa', hidden = false }) {
  const open = security === 'open';
  return `WIFI:T:${open ? 'nopass' : 'WPA'};${security === 'wpa3' ? 'R:1;' : ''}S:${escapeWifi(ssid)};${open ? '' : `P:${escapeWifi(password)};`}${hidden ? 'H:true;' : ''};`;
}

/** The stored passwords as a clean list (secrets.wifi, an import). */
export function sanitizeWifiSecrets(raw) {
  const out = [];
  for (const w of Array.isArray(raw) ? raw : []) {
    const ssid = cleanSsid(w?.ssid);
    if (ssid && wifiPasswordOk(w.password) && !out.some((x) => x.ssid === ssid)) out.push({ ssid, password: w.password });
  }
  return out.slice(0, WIFI_MAX);
}

/** The list with the password of `ssid` set, or taken out ('' or null). The oldest goes when the list is full. */
export function putWifiPassword(list, ssid, password) {
  const rest = sanitizeWifiSecrets(list).filter((x) => x.ssid !== ssid);
  return password ? [...rest, { ssid, password }].slice(-WIFI_MAX) : rest;
}

/** The network a card is for, as one text: tells the admin's preview whether a code is the draft's. */
export const wifiOf = (p) => [p?.ssid ?? '', p?.security ?? 'wpa', p?.hidden === true].join('\n');

/**
 * What a screen gets for one card (`props` = its saved options): { qr } with the code packed (qr.js packQr), and
 * `password` when the card shows it in text; { off } when there is nothing to show: 'ssid' no network yet, 'password'
 * none saved for this network, 'guests' the card only shows while privacy mode is on.
 */
export function wifiAnswer(props, secrets, { isPrivate = false } = {}) {
  const ssid = cleanSsid(props?.ssid);
  if (!ssid) return { off: 'ssid' };
  if (props.guestsOnly === true && !isPrivate) return { off: 'guests' };
  const open = props.security === 'open';
  const password = open ? '' : sanitizeWifiSecrets(secrets).find((w) => w.ssid === ssid)?.password ?? '';
  if (!open && !password) return { off: 'password' };
  const qr = packQr(encodeQr(wifiText({ ssid, password, security: props.security, hidden: props.hidden === true })));
  return { qr, ...(!open && props.showPassword === true ? { password } : {}) };
}
