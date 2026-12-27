// What the display pages keep in this browser of what a screen shows, and how all of it goes: the last data and the
// timers in localStorage (web/display/store.ts, offline/answers.ts, timers.ts), and the worker with its files and photos
// (web/display/offline/worker.js). The display forgets it when it loses its access; the admin when somebody signs out.
// The browser's own settings (its id, brightness, volume, keyboard) say nothing of the household and stay.

const DATA = /^(?:cs\.cache|marco\.timers)\./;

/** Forget the data of every screen shown in this browser. */
export function forgetData(): void {
  try {
    // (listed first: the order of key() may change with every one that goes)
    const keys = Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i) ?? '');
    for (const k of keys) if (DATA.test(k)) localStorage.removeItem(k);
  } catch { /* storage off: nothing kept */ }
}

/** Remove the display's worker with the files and photos it kept. (Browsers have neither on plain http.) */
export async function forgetFiles(): Promise<void> {
  try {
    for (const r of (await navigator.serviceWorker?.getRegistrations()) ?? []) {
      const w = r.active ?? r.waiting ?? r.installing;
      if (!w || new URL(w.scriptURL).pathname !== '/sw.js') continue;
      r.active?.postMessage({ type: 'marco:leave' });
      await r.unregister();
    }
    if (typeof caches === 'undefined') return;
    for (const k of await caches.keys()) if (k.startsWith('marco-')) await caches.delete(k);
  } catch { /* storage off: nothing kept */ }
}
