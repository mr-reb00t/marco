// Weather warnings: how each source is asked, how its answer is read, which warnings a screen gets and which ones are
// announced. Pure functions shared with Marco Cloud; server/warnings.js does the network part. Which source and area
// a place has: core/warningPlaces.js.
//
// Sources (checked 2026-12 with real requests; their terms: THIRD_PARTY_NOTICES.md):
// - IPMA (api.ipma.pt, no key): one small file with every area of Portugal, a row per area, type and stretch of time,
//   'green' where there is none. Times are in UTC, without saying so. Texts in Portuguese.
// - MeteoAlarm (feeds.meteoalarm.org, no key): an Atom feed per country with the warnings in force or coming: the level
//   and type in its title ("Orange Wind Warning issued for Spain - Costa"), the area by code (EMMA_ID, NUTS2 or NUTS3) or
//   by polygon. The text, its languages and the service that issued it are in the CAP document each entry links to,
//   which is only asked for the warnings of the household's area. (Their JSON feed carries everything, old warnings
//   too: 38 MB for the Netherlands.)
// - NWS (api.weather.gov, no key, a User-Agent that says who asks): the alerts of a point or of forecast zones.
import { XMLParser } from 'fast-xml-parser';
import { decodeEntities } from './lib/text.js';
import { levelRank, WARNING_LEVELS } from './noticeWords.js';
import { insideRing, METEOALARM_FEEDS } from './warningPlaces.js';

const MIN = 60_000;
const HOUR = 60 * MIN;
/** How often each source is asked while something uses its warnings. MeteoAlarm wants its data at most 10 minutes old. */
export const WARNINGS_TTL = Object.freeze({ ipma: 10 * MIN, meteoalarm: 8 * MIN, nws: 5 * MIN });
/** After a failure: a little later each time, up to half an hour. */
export const WARNINGS_RETRY = Object.freeze([2 * MIN, 5 * MIN, 10 * MIN, 30 * MIN]);
/** The largest answer read (Germany's feed on a windy day is 0.6 MB, a US state's alerts less). */
export const WARNINGS_MAX_BYTES = 6 * 1024 * 1024;
export const CAP_MAX_BYTES = 1024 * 1024;
/** Warnings of a household kept at once, after those of the same type and level are put together. */
export const MAX_WARNINGS = 12;

export const WARNING_SOURCES = Object.freeze({
  ipma: { name: 'IPMA', url: 'https://www.ipma.pt/' },
  meteoalarm: { name: 'EUMETNET - MeteoAlarm', url: 'https://www.meteoalarm.org/' },
  nws: { name: 'National Weather Service', url: 'https://www.weather.gov/' },
});

const coord = (n) => String(Number(n.toFixed(4)));

/** MeteoAlarm answers 406 to anything narrower, its own types included. */
export const METEOALARM_ACCEPT = '*/*';

/** The request for a place's warnings (`place` = warningPlaceOf's or chosenPlace's answer): { url, accept }. */
export function warningsRequest(place, { lat, lon }) {
  if (place.source === 'ipma') return { url: 'https://api.ipma.pt/open-data/forecast/warnings/warnings_www.json', accept: 'application/json' };
  if (place.source === 'meteoalarm') return { url: `https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-${METEOALARM_FEEDS[place.country]}`, accept: METEOALARM_ACCEPT };
  const zones = place.areas.map((a) => a.slice(4)).filter((z) => z !== 'point');
  return { url: `https://api.weather.gov/alerts/active?${zones.length ? `zone=${zones.join(',')}` : `point=${coord(lat)},${coord(lon)}`}`, accept: 'application/geo+json' };
}

const line = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[^\S\n]+/g, ' ').replace(/\n{2,}/g, '\n').trim().slice(0, max) : '');
const iso = (v) => {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};
/** When a warning ends: some services write the last second (16:59:59), which is 17:00. */
const isoEnd = (v) => {
  const t = iso(v);
  return t && Date.parse(t) % MIN === 59_000 ? new Date(Date.parse(t) + 1000).toISOString() : t;
};
class BadAnswer extends Error { constructor() { super('bad_response'); this.code = 'bad_response'; } }

// ---- IPMA ---------------------------------------------------------------------------------------------------------

const IPMA_TYPES = {
  'agitação marítima': 'coastal', nevoeiro: 'fog', 'tempo quente': 'heat', 'tempo frio': 'cold', precipitação: 'rain', neve: 'snow', trovoada: 'thunder', vento: 'wind',
};

export function parseIpma(text, place, names = {}) {
  let list;
  try { list = JSON.parse(text); } catch { throw new BadAnswer(); }
  if (!Array.isArray(list)) throw new BadAnswer();
  const mine = new Set(place.areas.map((a) => a.slice(5)));
  const out = [];
  for (const w of list) {
    if (!w || !mine.has(w.idAreaAviso) || !WARNING_LEVELS.includes(w.awarenessLevelID)) continue;
    // "2026-12-27T07:53:00": UTC (the warnings page of ipma.pt says so)
    const from = iso(`${w.startTime}Z`);
    const to = isoEnd(`${w.endTime}Z`);
    if (!from || !to) continue;
    const event = line(w.awarenessTypeName, 80);
    const areaId = `ipma:${w.idAreaAviso}`;
    out.push({
      source: 'ipma', type: IPMA_TYPES[event.toLowerCase()] ?? 'other', level: w.awarenessLevelID, from, to,
      area: names[areaId] ?? w.idAreaAviso, areaId, event, texts: w.text ? [{ lang: 'pt', text: line(w.text, 600) }] : [], sent: null, sender: 'IPMA', cap: null,
    });
  }
  return out;
}

// ---- MeteoAlarm ---------------------------------------------------------------------------------------------------

/** MeteoAlarm's awareness types, as the feed titles write them. */
const MA_TYPES = {
  wind: 'wind', 'snow-ice': 'snow', thunderstorm: 'thunder', fog: 'fog', 'high-temperature': 'heat', 'low-temperature': 'cold', coastalevent: 'coastal',
  'forest-fire': 'fire', avalanches: 'avalanche', rain: 'rain', flooding: 'flood', flood: 'flood', 'rain-flood': 'flood', 'marine-hazard': 'coastal',
};
const MA_TITLE = /^(Yellow|Orange|Red) (.{1,60}?) Warning issued for /;

const tag = (s, name, from = 0) => {
  const open = `<${name}>`;
  const a = s.indexOf(open, from);
  if (a < 0) return '';
  const b = s.indexOf(`</${name}>`, a);
  return b < 0 ? '' : decodeEntities(s.slice(a + open.length, b)).trim();
};

/** A CAP polygon ("lat,lon lat,lon …") with the point inside. */
export function polygonHas(text, lat, lon) {
  const ring = [];
  for (const pair of text.trim().split(/\s+/)) {
    const [y, x] = pair.split(',').map(Number);
    if (Number.isFinite(x) && Number.isFinite(y)) ring.push(x, y);
  }
  return ring.length >= 6 && insideRing(ring, lon, lat);
}

const CAP_URL = /^https:\/\/feeds\.meteoalarm\.org\/api\/v1\/warnings\/feeds-[a-z-]{2,40}\/[0-9a-f-]{36}$/;

/**
 * A country's Atom feed → the warnings of the household's areas. `codes` = feedCodes(): the codes the feed may use for
 * them. An entry with a polygon counts when the point is in it. Read entry by entry as text: only the household's
 * are looked at (Germany's feed has hundreds).
 */
export function parseMeteoalarm(xml, place, { codes = new Map(), lat, lon, names = {} } = {}) {
  if (typeof xml !== 'string' || !xml.includes('<feed')) throw new BadAnswer();
  const out = [];
  const byPoint = place.areas.some((a) => a.startsWith('point:'));
  let at = xml.indexOf('<entry>');
  while (at >= 0) {
    const end = xml.indexOf('</entry>', at);
    if (end < 0) break;
    const e = xml.slice(at, end);
    at = xml.indexOf('<entry>', end);
    let areaId = null;
    if (e.includes('<cap:geocode>')) {
      const code = tag(e, 'value');
      areaId = codes.get(code) ?? null;
      // Luxembourg is one area, whatever its code
      if (!areaId && byPoint && place.country === 'LU') areaId = 'point:LU';
    } else {
      for (let p = e.indexOf('<cap:polygon>'); p >= 0 && !areaId; p = e.indexOf('<cap:polygon>', p + 1)) {
        if (polygonHas(tag(e, 'cap:polygon', p), lat, lon)) areaId = place.areas[0];
      }
    }
    if (!areaId) continue;
    const m = MA_TITLE.exec(tag(e, 'title', Math.max(0, e.lastIndexOf('<title>'))));
    if (!m || tag(e, 'cap:status') !== 'Actual' || tag(e, 'cap:message_type') === 'Cancel') continue;
    const from = iso(tag(e, 'cap:onset')) ?? iso(tag(e, 'cap:effective'));
    const to = isoEnd(tag(e, 'cap:expires'));
    if (!from || !to) continue;
    const cap = /<link type="application\/cap\+xml" href="([^"]{1,300})"/.exec(e)?.[1] ?? '';
    out.push({
      source: 'meteoalarm', type: MA_TYPES[m[2].toLowerCase()] ?? 'other', level: m[1].toLowerCase(), from, to,
      area: names[areaId] || line(tag(e, 'cap:areaDesc'), 80), areaId, event: line(tag(e, 'cap:event'), 120), texts: [], sent: iso(tag(e, 'cap:sent')), sender: '',
      cap: CAP_URL.test(cap) ? cap : null,
    });
  }
  return out;
}

const parser = new XMLParser({ ignoreAttributes: true, processEntities: false, htmlEntities: false, parseTagValue: false, trimValues: true, removeNSPrefix: true, isArray: (n) => n === 'info' });
const capText = (v, max) => line(decodeEntities(typeof v === 'string' ? v : ''), max);

/** A CAP document → what the feed leaves out: { sender, texts: [{ lang, event, text }] }. */
export function parseCap(xml) {
  let infos;
  try { infos = parser.parse(xml)?.alert?.info; } catch { throw new BadAnswer(); }
  if (!Array.isArray(infos)) throw new BadAnswer();
  const texts = infos.slice(0, 12).map((i) => ({
    lang: capText(i?.language, 12).slice(0, 2).toLowerCase() || 'en',
    event: capText(i?.event, 120),
    text: capText(i?.description, 600),
  }));
  return { sender: capText(infos[0]?.senderName, 120), texts };
}

// ---- NWS ----------------------------------------------------------------------------------------------------------

/** What an NWS event is about, first match wins ("Coastal Flood Watch" is the coast, "Flood Watch" a flood). */
const NWS_TYPES = [
  ['coastal', /coastal|surf|rip current|small craft|marine|seas|gale|storm (?:warning|watch)$|tsunami|beach|low water|lakeshore|freezing spray|hazardous seas/i],
  ['snow', /winter|snow|blizzard|ice|sleet|freezing rain|lake effect|squall/i],
  ['thunder', /thunderstorm|tornado/i],
  ['fire', /fire|red flag/i],
  ['flood', /flood|hydrologic/i],
  ['heat', /heat/i],
  ['cold', /cold|freeze|frost|wind chill/i],
  ['fog', /fog/i],
  ['avalanche', /avalanche/i],
  ['wind', /wind|hurricane|tropical|typhoon|dust/i],
  ['rain', /rain/i],
];
export const nwsType = (event) => (/winter storm|tropical storm/i.test(event) ? (/winter/i.test(event) ? 'snow' : 'wind') : NWS_TYPES.find(([, re]) => re.test(event))?.[0] ?? 'other');

/**
 * NWS has no colours: Extreme is red, Severe orange, the rest yellow, and a watch (it may happen) one step less than
 * a warning (it is happening or about to).
 */
export function nwsLevel(severity, event) {
  const n = severity === 'Extreme' ? 3 : severity === 'Severe' ? 2 : 1;
  return WARNING_LEVELS[Math.max(1, /\bwatch\b/i.test(event) ? n - 1 : n) - 1];
}

export function parseNws(text, place) {
  let list;
  try { list = JSON.parse(text)?.features; } catch { throw new BadAnswer(); }
  if (!Array.isArray(list)) throw new BadAnswer();
  const out = [];
  for (const f of list) {
    const p = f?.properties;
    if (!p || p.status !== 'Actual' || p.messageType === 'Cancel') continue;
    const event = line(p.event, 120);
    const from = iso(p.onset) ?? iso(p.effective);
    // `expires` is when the message goes out of date, `ends` when the weather does
    const to = isoEnd(p.ends) ?? isoEnd(p.expires);
    if (!event || !from || !to) continue;
    out.push({
      source: 'nws', type: nwsType(event), level: nwsLevel(p.severity, event), from, to,
      area: line(String(p.areaDesc ?? '').split(';')[0], 80), areaId: place.areas[0], event,
      texts: [{ lang: 'en', event, text: line(String(p.description ?? '').replace(/([^\n])\n(?!\n|\*)/g, '$1 '), 600) }], sent: iso(p.sent), sender: line(p.senderName, 120), cap: null,
    });
  }
  return out;
}

/** The zones of a state (GET /zones?type=public&area=IL) → [{ id, name }]. */
export function parseNwsZones(text) {
  let list;
  try { list = JSON.parse(text)?.features; } catch { throw new BadAnswer(); }
  if (!Array.isArray(list)) throw new BadAnswer();
  return list
    .map((f) => f?.properties).filter((p) => /^[A-Z]{2}Z\d{3}$/.test(p?.id) && typeof p.name === 'string')
    .map((p) => ({ id: `nws:${p.id}`, name: `${line(p.name, 80)} (${p.id})` })).slice(0, 400);
}
export const nwsPointRequest = ({ lat, lon }) => ({ url: `https://api.weather.gov/points/${coord(lat)},${coord(lon)}`, accept: 'application/geo+json' });
export const nwsZonesRequest = (state) => ({ url: `https://api.weather.gov/zones?type=public&area=${state}&include_geometry=false`, accept: 'application/geo+json' });
/** The state of a place from GET /points: "IL", or ''. */
export function nwsStateOf(text) {
  try {
    return /\/zones\/forecast\/([A-Z]{2})Z\d{3}$/.exec(JSON.parse(text)?.properties?.forecastZone ?? '')?.[1] ?? '';
  } catch { throw new BadAnswer(); }
}

export const parseWarnings = (text, place, opts) => (place.source === 'ipma' ? parseIpma(text, place, opts.names)
  : place.source === 'nws' ? parseNws(text, place) : parseMeteoalarm(text, place, opts));

// ---- what a household sees ----------------------------------------------------------------------------------------

const JOIN_GAP = HOUR;

/**
 * The warnings to show at `now`: not over, of `minLevel` or more, of a type the owner left in. The services cut a
 * warning in stretches and repeat it per message: those of the same type and level that touch become one. The most
 * serious first, then the one that starts first.
 */
export function pickWarnings(items, { minLevel = 'yellow', off = [], now = Date.now() } = {}) {
  const lo = levelRank(minLevel) || 1;
  const live = items.filter((w) => Date.parse(w.to) > now && levelRank(w.level) >= lo && !off.includes(w.type))
    .sort((a, b) => Date.parse(a.from) - Date.parse(b.from));
  const out = [];
  for (const w of live) {
    const same = out.find((x) => x.type === w.type && x.level === w.level && Date.parse(w.from) - Date.parse(x.to) <= JOIN_GAP);
    if (!same) { out.push({ ...w }); continue; }
    if (Date.parse(w.to) > Date.parse(same.to)) same.to = w.to;
    if (w.sent && (!same.sent || w.sent > same.sent)) same.sent = w.sent;
    if (!same.texts.length) same.texts = w.texts;
    same.cap ??= w.cap;
    if (w.area && !same.area.includes(w.area) && same.area.length + w.area.length < 80) same.area = `${same.area}, ${w.area}`;
  }
  return out.sort((a, b) => levelRank(b.level) - levelRank(a.level) || Date.parse(a.from) - Date.parse(b.from)).slice(0, MAX_WARNINGS);
}

/** The text of a warning in `lang`, else in English, else as issued. */
export function warningText(w, lang) {
  const t = w.texts.find((x) => x.lang === lang) ?? w.texts.find((x) => x.lang === 'en') ?? w.texts[0];
  return { event: t?.event || w.event || '', text: t?.text || '' };
}

/** What a display gets of a warning (never the source's addresses). */
export function displayWarning(w, lang) {
  const { event, text } = warningText(w, lang);
  return { type: w.type, level: w.level, from: w.from, to: w.to, area: w.area, event, text, sent: w.sent, sender: w.sender };
}

// ---- announcements ------------------------------------------------------------------------------------------------

/** A type stays "told" this long after its last warning ended: a late extension is the same warning. */
const TOLD_FOR = 3 * HOUR;

/**
 * Which warnings to announce now: an orange or red one (`from`) in force whose type was not announced yet, or got
 * worse. `told` = { [type]: { level, until } }, kept by the caller across restarts. In the quiet hours only red ones
 * are announced; an orange one waits for the morning, if it is still in force then.
 * @returns {{ told: object, notices: { warning: object, worse: boolean }[], changed: boolean }}
 */
export function warningNotices(warnings, told, { now = Date.now(), quiet = false, from = 'orange' } = {}) {
  const next = {};
  for (const [type, r] of Object.entries(told ?? {})) if (levelRank(r?.level) && Date.parse(r.until) + TOLD_FOR > now) next[type] = { level: r.level, until: r.until };
  const notices = [];
  const top = new Map();
  for (const w of warnings) {
    if (Date.parse(w.from) > now || Date.parse(w.to) <= now) continue;
    const t = top.get(w.type);
    if (!t || levelRank(w.level) > levelRank(t.level)) top.set(w.type, w);
  }
  for (const [type, w] of top) {
    const before = next[type];
    if (levelRank(w.level) >= levelRank(from) && levelRank(w.level) > levelRank(before?.level)) {
      if (quiet && w.level !== 'red') continue;
      notices.push({ warning: w, worse: !!before });
      next[type] = { level: w.level, until: before && before.until > w.to ? before.until : w.to };
    } else if (before && w.to > before.until) next[type] = { level: before.level, until: w.to };
  }
  return { told: next, notices, changed: JSON.stringify(next) !== JSON.stringify(told ?? {}) };
}
