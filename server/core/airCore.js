// Air quality and pollen from Open-Meteo's air quality API (CAMS, the Copernicus atmosphere service), checked 2026-12:
// the request, the reading and the levels. Pure functions shared with Marco Cloud; server/air.js fetches and caches.
//
// Pollen exists only in the CAMS European model and in season. Out of Europe every value is null; in Europe out of
// season they are all 0, which says "not in season", not "the air has none". So a kind only shows with a value over 0
// in the days of the forecast, and a place with none says why (`pollenState`), never a zero.

export const POLLEN_KINDS = Object.freeze(['grass', 'olive', 'birch', 'alder', 'mugwort', 'ragweed']);
export const AIR_INDEXES = Object.freeze(['auto', 'eu', 'us']);
/** Air data is hourly and its model runs once or twice a day. */
export const AIR_TTL_MS = 60 * 60_000;
export const AIR_STALE_MS = 12 * 3600_000;
export const AIR_RETRY_MS = 10 * 60_000;
export const AIR_MAX_BYTES = 512 * 1024;

/** First value of each next step: European AQI good, fair, moderate, poor, very poor, extremely poor (Open-Meteo docs). */
const EU_STEPS = [20, 40, 60, 80, 100];
/** US AQI good, moderate, unhealthy for sensitive groups, unhealthy, very unhealthy, hazardous. */
const US_STEPS = [50, 100, 150, 200, 300];
/** The step (0 to 5) of an index value. */
export const aqiStep = (index, v) => {
  const i = (index === 'us' ? US_STEPS : EU_STEPS).findIndex((x) => v <= x);
  return i < 0 ? 5 : i;
};

/**
 * Pollen classes by the day's mean (grains/m3): the first value of moderate, high and very high. MeteoSwiss' classes
 * (2024-01); olive, which they do not have, from the EAACI thresholds CAMS uses (10 the season, 100 the peak).
 */
export const POLLEN_STEPS = Object.freeze({
  alder: [11, 70, 250], birch: [11, 70, 300], grass: [20, 50, 150], mugwort: [6, 15, 50], ragweed: [6, 11, 40], olive: [10, 100, Infinity],
});
/** 1 low, 2 moderate, 3 high, 4 very high; 0 below one grain. */
export const pollenStep = (kind, mean) => (mean < 0.5 ? 0 : 1 + POLLEN_STEPS[kind].filter((x) => Math.round(mean) >= x).length);

const POLLUTANTS = { pm2_5: 'pm25', pm10: 'pm10', ozone: 'o3', nitrogen_dioxide: 'no2', sulphur_dioxide: 'so2' };

export function airRequest({ lat, lon }, tz) {
  const u = new URL('https://air-quality-api.open-meteo.com/v1/air-quality');
  u.searchParams.set('latitude', String(lat));
  u.searchParams.set('longitude', String(lon));
  u.searchParams.set('current', ['european_aqi', 'us_aqi', ...Object.keys(POLLUTANTS), ...Object.keys(POLLUTANTS).flatMap((p) => [`european_aqi_${p}`, `us_aqi_${p}`])].join(','));
  u.searchParams.set('hourly', ['european_aqi', 'us_aqi', ...POLLEN_KINDS.map((k) => `${k}_pollen`)].join(','));
  u.searchParams.set('timeformat', 'unixtime');
  u.searchParams.set('timezone', tz);
  u.searchParams.set('forecast_days', '4');
  return { url: u.href, accept: 'application/json' };
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const max = (list) => (list.length ? Math.max(...list) : null);

/**
 * Open-Meteo's answer → AirData: the index now and by day, what makes it (`main`), and the pollen in season by day.
 * `dayOf(ms)` = the local date of an instant.
 */
export function parseAir(text, dayOf, now = Date.now()) {
  let j;
  try { j = JSON.parse(text); } catch { j = null; }
  const h = j?.hourly;
  if (!h || !Array.isArray(h.time)) throw Object.assign(new Error('bad_response'), { code: 'bad_response' });
  const cur = j.current ?? {};
  const today = dayOf(now);
  const days = new Map();
  h.time.forEach((t, i) => {
    const date = dayOf(t * 1000);
    if (date < today) return;
    if (!days.has(date)) days.set(date, []);
    days.get(date).push(i);
  });
  const valuesOf = (key, idx) => idx.map((i) => num(h[key]?.[i])).filter((v) => v !== null);
  const list = [...days.entries()].slice(0, 4).map(([date, idx]) => ({ date, eu: max(valuesOf('european_aqi', idx)), us: max(valuesOf('us_aqi', idx)) }));
  const mainOf = (index) => {
    let best = null;
    for (const [p, id] of Object.entries(POLLUTANTS)) {
      const v = num(cur[`${index}_aqi_${p}`]);
      if (v !== null && (!best || v > best.v)) best = { v, id };
    }
    return best?.id ?? null;
  };
  const pollen = [];
  let known = false;
  for (const kind of POLLEN_KINDS) {
    const key = `${kind}_pollen`;
    const byDay = [...days.entries()].slice(0, 4).map(([date, idx]) => {
      const v = valuesOf(key, idx);
      if (v.length) known = true;
      // half a day at the least: the last day of the forecast may be cut short
      return { date, level: v.length < 6 ? null : pollenStep(kind, v.reduce((a, b) => a + b, 0) / v.length) };
    });
    if (byDay.some((d) => d.level > 0)) pollen.push({ kind, days: byDay });
  }
  pollen.sort((a, b) => (b.days[0]?.level ?? 0) - (a.days[0]?.level ?? 0));
  return {
    updatedAt: new Date(now).toISOString(),
    eu: num(cur.european_aqi), us: num(cur.us_aqi), mainEu: mainOf('european'), mainUs: mainOf('us'),
    days: list, pollen,
    pollenState: pollen.length ? 'ok' : known ? 'season' : 'none',
  };
}
