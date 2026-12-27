// Who gives this page its own files and its photos when the server is down (docs/ARCHITECTURE.md, "Starting without
// the server"): the worker in worker.js, in a browser on https or localhost (browsers allow no worker on plain http),
// or Marco's Android app, which does the same for its WebView on any address (apps/android). Neither is asked for
// before the server has let the screen in, and both forget everything when its access is gone.
import type { DisplayClient, DisplayConfig } from '../../shared/types';
import { isPreview } from '../identity';

declare global {
  interface Window {
    /** Marco's Android app (ScreenActivity.kt, Bridge). Every frame of the page finds it, so it wants the app's key. */
    MarcoApp?: { forget(what: string, key: string): void };
    /** That key: the app gives it to this page once it has loaded, and says so with the event "marco:app". */
    marcoAppKey?: string;
  }
}

/** "MarcoApp/1.0.0 (Android TV)" in the user agent: the page runs in Marco's own app. */
export function appClient(ua: string): DisplayClient | null {
  const m = /\bMarcoApp\/(\d+(?:\.\d+){0,3}) \(([^()]{1,40})\)/.exec(ua);
  return m ? { kind: 'native', platform: m[2], app: 'Marco', version: m[1] } : null;
}
export const nativeApp: DisplayClient | null = appClient(navigator.userAgent);

const WORKER = '/sw.js';
/** Kept files come after the first screen: they are not what the screen waits for. */
const START_DELAY_MS = 4000;

const canHaveWorker = !isPreview && !nativeApp && !import.meta.env.DEV && window.isSecureContext && 'serviceWorker' in navigator;
/** This page can be started without its server at all: a browser on plain http cannot, and keeps nothing for it. */
export const canStartAlone = canHaveWorker || (!!nativeApp && !isPreview);

/** The part of the site this page's worker answers for: never the admin's or the family's pages unless "/" is the display. */
const scopeOf = (path: string): string => (path.startsWith('/d/') ? '/d/' : path === '/pair' ? '/pair' : '/');

const ours = async (): Promise<ServiceWorkerRegistration[]> =>
  (await navigator.serviceWorker.getRegistrations()).filter((r) => {
    const w = r.active ?? r.waiting ?? r.installing;
    return !!w && new URL(w.scriptURL).pathname === WORKER;
  });

let started = false;
/** The server let this screen in: keep what it needs to start without it. `offline: false`: this one may not. */
export function keepScreen(c: Pick<DisplayConfig, 'offline'>): void {
  if (started || !canHaveWorker) return;
  started = true;
  if (c.offline === false) return void leaveNothing();
  setTimeout(async () => {
    try {
      const reg = await navigator.serviceWorker.register(WORKER, { scope: scopeOf(location.pathname) });
      const w = reg.active ?? (await navigator.serviceWorker.ready).active;
      // (with the photos shown so far, which came before the worker)
      const photos = performance.getEntriesByType('resource').map((x) => x.name).filter((n) => n.includes('/media/'));
      w?.postMessage({ type: 'marco:keep', photos: [...new Set(photos)] });
    } catch (e) {
      console.info('[offline] nothing kept:', (e as Error).message);
    }
  }, START_DELAY_MS);
}

/** What the app is still to be told: it is kept for this browser session, the page may go elsewhere before it has the key. */
const ASK_SS = 'marco.appForget';
let ask = '';
function tellApp(what: 'photos' | 'all' | '' = ''): void {
  try {
    ask ||= sessionStorage.getItem(ASK_SS) ?? '';
  } catch { /* no storage: only what this page asks */ }
  if (ask !== 'all') ask = what || ask;
  if (ask && window.marcoAppKey) {
    window.MarcoApp?.forget(ask, window.marcoAppKey);
    ask = '';
  }
  try {
    if (ask) sessionStorage.setItem(ASK_SS, ask);
    else sessionStorage.removeItem(ASK_SS);
  } catch { /* the same */ }
}
if (nativeApp && !isPreview) window.addEventListener('marco:app', () => tellApp());

/** Private mode began: photos the screen showed before may be hidden now. */
export function forgetPhotos(): void {
  if (nativeApp) return tellApp('photos');
  if (canHaveWorker) navigator.serviceWorker.controller?.postMessage({ type: 'marco:forget-photos' });
}

/** The screen's access is gone (or it may not keep anything): files, photos and the worker itself go. */
export async function leaveNothing(): Promise<void> {
  if (nativeApp) return tellApp('all');
  if (!canHaveWorker) return;
  try {
    for (const r of await ours()) {
      r.active?.postMessage({ type: 'marco:leave' });
      await r.unregister();
    }
    for (const k of await caches.keys()) if (k.startsWith('marco-')) await caches.delete(k);
  } catch { /* no storage: nothing was kept */ }
}
