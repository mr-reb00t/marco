// The last answers of the display API, kept in this browser so a screen that starts while the server is down shows
// more than its calendar (docs/ARCHITECTURE.md, "Starting without the server"). The config, the events and the other
// main data have their own copies (store.ts); these are the rest: photo lists, Home Assistant states, pushed values,
// prices, rates, travel times and numbers of the data cards. localStorage, so a screen on plain http has them too.
//   - written after a good answer, at most once a minute each, and only where a page can start without its server at
//     all (keeper.ts); read only on a page that did
//   - never a password: the code of the guest wifi is left out, and its card says it needs the server
//   - same keys as the other copies (`cs.cache.<screen>.`), so whatever forgets those forgets these (identity.ts
//     clearCaches), and never in the admin's preview
import type { HouseResponse, PhotosResponse } from '../../shared/types';
import { isPreview, keepsData, screenNs } from '../identity';
import { canStartAlone } from './keeper';

const NS = `cs.cache.${screenNs}.`;
const PREFIX = `${NS}a.`;
const SEEN = `${NS}seen`;
/** What is worth showing old. Not what plays now, videos, cameras, or anything that asks whether the server is there. */
const KEEP = /^\/api\/(?:photos|weather|display\/(?:house|ha|ha\/(?:history|statistic)\/[^/?]+|values|data|commute|currency|prices))(?:\?|$)/;
const MAX_ONE = 200_000;
const MAX_ALL = 1_200_000;
const EVERY_MS = 60_000;
const SHOWN = `${PREFIX}shown`;
/** How many of the photos shown last are remembered (their files: worker.js, the app's Keeper.kt). */
const MAX_SHOWN = 40;
const SEEN_EVERY_MS = 5 * 60_000;

let old = false;
/** The page started without the server: old answers may stand in for new ones until it is back. */
export const useOldAnswers = (on: boolean): void => void (old = on);

/** The key of a request: its path without the photo the slideshow showed last. */
const keyOf = (path: string): string => PREFIX + path.replace(/([?&])after=[^&]*(&|$)/, (_m, a: string, b: string) => (b ? a : ''));

function ours(): string[] {
  const out: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k?.startsWith(PREFIX)) out.push(k);
  }
  return out;
}
const timeOf = (k: string): number => Number((localStorage.getItem(k) ?? '').split('|', 1)[0]) || 0;

/** When each answer was last written (ms). */
const written = new Map<string, number>();

/** The household cards without the guest wifi's code and password. */
function noWifi(r: HouseResponse): HouseResponse {
  if (!r.wifi) return r;
  return { ...r, wifi: Object.fromEntries(Object.entries(r.wifi).map(([id, w]) => [id, w.off ? w : { off: 'server' }])) };
}

/** Keep the answer of `path` (nothing when it is not one of the kept ones). Stored as "<ms>|<json>". */
export function keepAnswer(path: string, value: unknown): void {
  if (!canStartAlone || !keepsData() || !KEEP.test(path)) return;
  const key = keyOf(path);
  const now = Date.now();
  if (now - (written.get(key) ?? 0) < EVERY_MS) return;
  try {
    const s = `${now}|${JSON.stringify(path.startsWith('/api/display/house') ? noWifi(value as HouseResponse) : value)}`;
    if (s.length > MAX_ONE) return;
    localStorage.setItem(key, s);
    written.set(key, now);
    const all = ours().map((k) => ({ k, at: timeOf(k), n: localStorage.getItem(k)?.length ?? 0 })).sort((a, b) => b.at - a.at);
    let total = 0;
    for (const x of all) if ((total += x.n) > MAX_ALL) localStorage.removeItem(x.k);
  } catch { /* storage full or off: this one is not kept */ }
}

const pushed = new Map<string, ReturnType<typeof setTimeout>>();
/** The same for data the server pushes: the state `now()` gives in a minute, however many changes come meanwhile. */
export function keepPushed(path: string, now: () => unknown): void {
  if (!canStartAlone || pushed.has(path)) return;
  pushed.set(path, setTimeout(() => {
    pushed.delete(path);
    const v = now();
    if (v) keepAnswer(path, v);
  }, EVERY_MS));
}

const shownPhotos = (): string[] => {
  try {
    const v = JSON.parse((localStorage.getItem(SHOWN) ?? '|[]').split('|').slice(1).join('|')) as unknown;
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
};
/** A photo of the server's went on screen. */
export function photoShown(url: string): void {
  if (!canStartAlone || !keepsData() || old || !url.startsWith('/media/')) return;
  try {
    localStorage.setItem(SHOWN, `${Date.now()}|${JSON.stringify([url, ...shownPhotos().filter((x) => x !== url)].slice(0, MAX_SHOWN))}`);
  } catch { /* storage full or off */ }
}
/**
 * A photo list for a start without the server: the photos on it that were on screen, the last one first. Their files
 * are the ones that are kept, and trying the others would leave the screen without a photo for minutes. The whole
 * list when none of it was.
 */
function onlyShown(r: PhotosResponse): PhotosResponse {
  const at = new Map(shownPhotos().map((u, i) => [u, i]));
  const have = (r.photos ?? []).filter((p) => at.has(p.url)).sort((a, b) => at.get(a.url)! - at.get(b.url)!);
  return have.length ? { ...r, photos: have } : r;
}

/** The kept answer of `path` while the page starts without the server, else null. */
export function oldAnswer<T>(path: string): T | null {
  if (!old || isPreview || !KEEP.test(path)) return null;
  try {
    const s = localStorage.getItem(keyOf(path));
    if (!s) return null;
    const v = JSON.parse(s.slice(s.indexOf('|') + 1)) as T & { rev?: unknown };
    // the server counts its changes from 0 again after a restart: nothing it says then is older than this
    if (v && typeof v.rev === 'number') v.rev = 0;
    return path.startsWith('/api/photos') ? (onlyShown(v as unknown as PhotosResponse) as unknown as T) : v;
  } catch {
    return null;
  }
}

/** Forget the answers kept before `before` (ms). */
export function dropAnswers(before: number): void {
  if (isPreview) return;
  for (const t of pushed.values()) clearTimeout(t);
  pushed.clear();
  written.clear();
  try {
    for (const k of ours()) if (timeOf(k) < before) localStorage.removeItem(k);
  } catch { /* storage off: nothing kept */ }
}

let seenSaved = 0;
/** The server just answered (or its stream is open): what is on screen is as new as this. Saved every few minutes. */
export function serverSeen(now = Date.now()): void {
  if (!keepsData() || now - seenSaved < SEEN_EVERY_MS) return;
  seenSaved = now;
  try {
    localStorage.setItem(SEEN, String(now));
  } catch { /* storage off */ }
}

/** When the server last answered this screen, in this visit or an earlier one (0: not known). */
export function lastSeen(): number {
  try {
    return Number(localStorage.getItem(SEEN)) || 0;
  } catch {
    return 0;
  }
}
