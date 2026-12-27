// Types for wifiCore.js (the Wifi de invitados card).
export type WifiSecurity = 'wpa' | 'wpa3' | 'open';
export const WIFI_SECURITY: WifiSecurity[];
export const SSID_MAX_BYTES: number;
export function cleanSsid(v: unknown): string;
export function wifiPasswordOk(v: unknown): boolean;
export function wifiOf(p: { ssid?: unknown; security?: unknown; hidden?: unknown } | null | undefined): string;
export function wifiAnswer(props: unknown, secrets: { ssid: string; password: string }[], o?: { isPrivate?: boolean }): { qr?: string; password?: string; off?: 'ssid' | 'password' | 'guests' };
export function wifiText(w: { ssid: string; password?: string; security?: WifiSecurity; hidden?: boolean }): string;
