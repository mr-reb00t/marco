// Weather warnings of the household's place (IPMA, MeteoAlarm or NWS; core/warningsCore.js has the sources, the reading
// and what is announced). One answer for the whole household, asked again every few minutes while something uses it: the
// owner turned the warnings on, or a screen has the "Avisos del tiempo" card. Nothing is asked otherwise.
import { getConfig } from './store.js';
import { publish } from './pollHub.js';
import { publicText } from './lib/publicText.js';
import { canvasCards } from './core/canvasCore.js';
import { noticesOf, inQuiet } from './core/noticesCore.js';
import { areaName, areasOf, byName, chosenPlace, feedCodes, METEOALARM_FEEDS, warningIndex, warningPlaceOf } from './core/warningPlaces.js';
import {
  CAP_MAX_BYTES, displayWarning, METEOALARM_ACCEPT, nwsPointRequest, nwsStateOf, nwsZonesRequest, parseCap, parseNwsZones, parseWarnings, pickWarnings, WARNING_SOURCES,
  warningNotices, warningsRequest, WARNINGS_MAX_BYTES, WARNINGS_RETRY, WARNINGS_TTL, warningText,
} from './core/warningsCore.js';
import { warningTitle, warningWhen } from './core/noticeWords.js';
import { say, noticeState, noticesChanged } from './noticeState.js';

let ask = publicText;
let clock = () => Date.now();
let indexPromise = null;
/** The outlines of the areas: 200 KB, read the first time a place is looked up. */
const placeIndex = () => (indexPromise ??= import('./core/warningAreas.js').then(warningIndex));

/** { key, place, items, etag, okAt, nextAt, failures, error } of the household's place. */
let held = null;
let running = null;
/** CAP document → { sender, texts } | { triedAt } */
const caps = new Map();
let lastSig = '';

/** Tests replace the network and the clock; null restores them. Forgets everything kept. */
export function setWarningsFetch(f, now = null) {
  ask = f || publicText;
  clock = now || (() => Date.now());
  held = null;
  running = null;
  caps.clear();
  lastSig = '';
}

const hasCard = (cfg, kind) => cfg.screens.some((s) => s.layout?.preset === 'canvas' && canvasCards(s.canvas?.items).some((it) => it.kind === kind && !it.hidden));
export const warningsUsed = (cfg) => noticesOf(cfg).warnings.enabled || hasCard(cfg, 'weather.alerts');

const placeKeyOf = (cfg, w) => JSON.stringify([w.areas.length ? w.areas : [cfg.weather.lat, cfg.weather.lon], cfg.weather.lat, cfg.weather.lon]);

async function placeOf(cfg, w) {
  const index = await placeIndex();
  return { index, place: chosenPlace(w.areas) ?? warningPlaceOf(index, cfg.weather.lat, cfg.weather.lon) };
}

/** Reads the source again when it is due. Never throws. */
async function refresh() {
  const cfg = getConfig();
  const w = noticesOf(cfg).warnings;
  const key = placeKeyOf(cfg, w);
  const now = clock();
  if (held?.key === key && now < held.nextAt) return held;
  const { index, place } = await placeOf(cfg, w);
  const before = held?.key === key ? held : null;
  if (!place) return (held = { key, place: null, items: [], okAt: now, nextAt: now + 24 * 3600_000, failures: 0, error: null });
  const at = { lat: cfg.weather.lat, lon: cfg.weather.lon };
  const req = warningsRequest(place, at);
  try {
    const r = await ask(req.url, { accept: req.accept, maxBytes: WARNINGS_MAX_BYTES, etag: before?.etag ?? '' });
    const items = r.status === 304 && before ? before.items : parseWarnings(r.text, place, {
      ...at, codes: feedCodes(index, place.areas), names: Object.fromEntries(place.areas.map((a) => [a, areaName(index, a)])),
    });
    held = { key, place, items, etag: r.etag, okAt: now, nextAt: now + WARNINGS_TTL[place.source], failures: 0, error: null };
  } catch (err) {
    const failures = (before?.failures ?? 0) + 1;
    // the warnings read before stay until each one ends
    held = {
      key, place, items: before?.items ?? [], etag: before?.etag ?? '', okAt: before?.okAt ?? null,
      nextAt: now + WARNINGS_RETRY[Math.min(failures, WARNINGS_RETRY.length) - 1], failures, error: err.code || 'fetch_failed',
    };
    console.warn(`[warnings] ${place.source}: ${err.message}`);
  }
  return held;
}

/** The texts and the service of the warnings that are shown (MeteoAlarm keeps them in a document of their own). */
async function readCaps(list) {
  const now = clock();
  const used = new Set(held.items.map((x) => x.cap).filter(Boolean));
  for (const k of caps.keys()) if (!used.has(k)) caps.delete(k);
  for (const x of list) {
    if (!x.cap) continue;
    let c = caps.get(x.cap);
    if (!c?.texts && !(now - (c?.triedAt ?? -Infinity) < 10 * 60_000)) {
      try {
        c = parseCap((await ask(x.cap, { accept: METEOALARM_ACCEPT, maxBytes: CAP_MAX_BYTES })).text);
      } catch (err) {
        c = { triedAt: now };
        console.warn(`[warnings] text: ${err.message}`);
      }
      caps.set(x.cap, c);
    }
    if (c.texts) { x.texts = c.texts; x.sender = c.sender; }
  }
}

/** What to show now: { place, source, warnings, okAt, error }, or null while nothing uses the warnings. */
async function current() {
  const cfg = getConfig();
  if (!warningsUsed(cfg)) return null;
  running ??= refresh().finally(() => { running = null; });
  const h = await running;
  const w = noticesOf(cfg).warnings;
  const warnings = h.place ? pickWarnings(h.items, { minLevel: w.minLevel, off: w.off, now: clock() }) : [];
  if (h === held) await readCaps(warnings);
  return { ...h, warnings };
}

/**
 * The `warnings` block of GET /api/weather in `lang`: { pill, source: { id, name }, okAt, items }, or null. `pill`: the owner
 * turned the warnings on (a card alone does not put the pill on the other screens). Waits at most `wait` ms for a first
 * answer; the forecast is never held up by it.
 */
export async function displayWarnings(lang, wait = 4000) {
  const p = current().catch((err) => {
    console.warn('[warnings]', err.message);
    return null;
  });
  let t;
  const c = await Promise.race([p, new Promise((r) => { t = setTimeout(() => r(null), wait); })]);
  clearTimeout(t);
  if (!c?.place) return null;
  return {
    pill: noticesOf(getConfig()).warnings.enabled,
    source: { id: c.place.source, name: WARNING_SOURCES[c.place.source].name },
    okAt: c.okAt ? new Date(c.okAt).toISOString() : null,
    items: c.warnings.map((x) => displayWarning(x, lang)),
  };
}

const ANNOUNCE = { orange: { style: 'warning', durationSec: 600 }, red: { style: 'urgent', durationSec: 300 } };

/** Every minute (server/notices.js): keeps the warnings fresh, tells the screens when they change, announces. */
export async function tickWarnings() {
  const cfg = getConfig();
  const c = await current();
  if (!c) return;
  const sig = JSON.stringify(c.warnings.map((x) => [x.type, x.level, x.from, x.to, x.texts.length]));
  if (lastSig && sig !== lastSig) publish('weather', {});
  lastSig = sig;
  const w = noticesOf(cfg).warnings;
  if (!w.enabled || !w.announce || !c.place) return;
  const now = clock();
  const tz = cfg.datetime.timezone;
  const st = noticeState();
  // another place: what was said there says nothing about this one
  const told = st.warnings?.key === c.key ? st.warnings.told : {};
  const r = warningNotices(c.warnings, told, { now, quiet: inQuiet(noticesOf(cfg).quiet, now, tz) });
  if (r.changed || st.warnings?.key !== c.key) {
    st.warnings = { key: c.key, told: r.told };
    noticesChanged(true);
  }
  for (const { warning, worse } of r.notices) {
    const { style, durationSec } = ANNOUNCE[warning.level];
    say({
      screenIds: w.screenIds, kind: 'weather', by: 'weather',
      make: (lang, format24) => ({
        title: warningTitle(warning, lang, { worse }).slice(0, 120),
        body: [warningWhen(warning, { now, tz, lang, format24 }), warning.area, warningText(warning, lang).text.split('\n')[0].slice(0, 220)].filter(Boolean).join(' · ').slice(0, 500),
        emoji: '⚠️', style, durationSec, sound: w.sound,
      }),
    });
  }
}

// ---- admin ---------------------------------------------------------------------------------------------------------

/** For the Tiempo page: where the warnings come from, for which area, what is in force. */
export async function warningsStatus(lang) {
  const cfg = getConfig();
  const w = noticesOf(cfg).warnings;
  const { index, place } = await placeOf(cfg, w);
  const c = place ? await current().catch(() => null) : null;
  return {
    source: place ? { id: place.source, ...WARNING_SOURCES[place.source] } : null,
    country: place?.country ?? null,
    areas: (place?.areas ?? []).map((id) => ({ id, name: areaName(index, id) })),
    used: warningsUsed(cfg),
    okAt: c?.okAt ? new Date(c.okAt).toISOString() : null,
    error: c?.error ?? null,
    items: (c?.warnings ?? []).map((x) => ({ ...displayWarning(x, lang), title: warningTitle(x, lang) })),
  };
}

const zones = new Map(); // state → { at, list }
const ZONES_TTL = 24 * 3600_000;

/** The areas the owner may choose in a country (default: the household's), and the one its coordinates give. */
export async function warningAreas(country = '') {
  const cfg = getConfig();
  const index = await placeIndex();
  const auto = warningPlaceOf(index, cfg.weather.lat, cfg.weather.lon);
  const cc = country || auto?.country || 'PT';
  let areas = [];
  if (cc !== 'US') areas = areasOf(index, cc);
  else if (auto?.country === 'US') {
    try {
      const at = { lat: cfg.weather.lat, lon: cfg.weather.lon };
      const key = `${at.lat},${at.lon}`;
      let z = zones.get(key);
      if (!z || clock() - z.at > ZONES_TTL) {
        const state = nwsStateOf((await ask(nwsPointRequest(at).url, { accept: 'application/geo+json', maxBytes: CAP_MAX_BYTES })).text);
        const list = state ? parseNwsZones((await ask(nwsZonesRequest(state).url, { accept: 'application/geo+json', maxBytes: WARNINGS_MAX_BYTES })).text) : [];
        z = { at: clock(), list: byName(list) };
        zones.clear();
        zones.set(key, z);
      }
      areas = z.list;
    } catch (err) {
      console.warn('[warnings] zones:', err.message);
    }
  }
  return {
    country: cc,
    countries: ['PT', 'US', ...Object.keys(METEOALARM_FEEDS)],
    auto: auto && { country: auto.country, source: auto.source, areas: auto.areas.map((id) => ({ id, name: areaName(index, id) })) },
    areas,
  };
}
