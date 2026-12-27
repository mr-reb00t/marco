// Air quality and pollen of a place (core/airCore.js): Open-Meteo's air quality API, one answer per place kept for an
// hour, for the "Aire y polen" card and the air lines of the weather. Only the places a screen shows them for are asked.
import { publicText } from './lib/publicText.js';
import { AIR_MAX_BYTES, AIR_RETRY_MS, AIR_STALE_MS, AIR_TTL_MS, airRequest, parseAir } from './core/airCore.js';
import { localDate } from './core/lib/tz.js';
import { placeKey } from './core/weatherPlaces.js';

const cache = new Map(); // `${placeKey}|${tz}` → { data, okAt, nextAt, usedAt }
const inflight = new Map();
/** A config has at most this many weather places (weatherPlaces.js MAX_WEATHER_PLACES), and the admin's preview a few more. */
const CACHE_MAX = 60;
let ask = publicText;
let clock = () => Date.now();

/** Tests replace the network and the clock; null restores them. */
export function setAirFetch(f, now = null) {
  ask = f || publicText;
  clock = now || (() => Date.now());
  cache.clear();
  inflight.clear();
}

/** AirData of a place, or null (never read, or too old). Waits for a first answer; later ones come in the background. */
export async function airAt(place, tz) {
  const key = `${placeKey(place)}|${tz}`;
  const now = clock();
  const hit = cache.get(key);
  if (hit) hit.usedAt = now;
  if (!hit || now >= hit.nextAt) {
    let p = inflight.get(key);
    if (!p) {
      p = (async () => {
        const req = airRequest(place, tz);
        try {
          const r = await ask(req.url, { accept: req.accept, maxBytes: AIR_MAX_BYTES });
          const t = clock();
          cache.set(key, { data: parseAir(r.text, (ms) => localDate(new Date(ms), tz), t), okAt: t, nextAt: t + AIR_TTL_MS, usedAt: t });
        } catch (err) {
          const t = clock();
          console.warn('[air]', err.message);
          cache.set(key, { data: hit?.data ?? null, okAt: hit?.okAt ?? 0, nextAt: t + AIR_RETRY_MS, usedAt: t });
        }
        if (cache.size > CACHE_MAX) cache.delete([...cache.entries()].sort((a, b) => a[1].usedAt - b[1].usedAt)[0][0]);
      })().finally(() => inflight.delete(key));
      inflight.set(key, p);
    }
    if (!hit?.data) await p;
  }
  const e = cache.get(key);
  return e?.data && now - e.okAt < AIR_STALE_MS ? e.data : null;
}
