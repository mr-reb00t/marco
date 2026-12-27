// Which weather warnings cover a place: the source (IPMA in Portugal, MeteoAlarm in the rest of Europe, NWS in the
// United States) and the area, worked out from the coordinates with the outlines of core/warningAreas.js (200 KB, so
// that file is only loaded, by callers, when a warning area is needed). Pure functions, shared with Marco Cloud.
//
// An area id says its source: 'ipma:LSB', 'emma:ES188' (a MeteoAlarm area), 'point:GB' (a country whose warnings come
// as polygons: the household's coordinates against them), 'nws:point' (the coordinates) or 'nws:ILZ104' (a forecast
// zone).

/** At most this many areas of a household ([] = by its coordinates). */
export const MAX_WARNING_AREAS = 4;
export const AREA_ID_RE = /^(?:ipma:[A-Z]{3}|emma:[A-Z]{2}[A-Z0-9]{3,4}|point:[A-Z]{2}|nws:(?:point|[A-Z]{2}[CZ]\d{3}))$/;

/** IPMA's 25 warning areas (idAreaAviso). */
export const IPMA_AREAS = Object.freeze({
  AVR: 'Aveiro', BJA: 'Beja', BRG: 'Braga', BGC: 'Bragança', CBO: 'Castelo Branco', CBR: 'Coimbra', EVR: 'Évora', FAR: 'Faro',
  GDA: 'Guarda', LRA: 'Leiria', LSB: 'Lisboa', PTG: 'Portalegre', PTO: 'Porto', STM: 'Santarém', STB: 'Setúbal',
  VCT: 'Viana do Castelo', VRL: 'Vila Real', VIS: 'Viseu', MCN: 'Madeira, costa norte', MCS: 'Madeira, costa sul',
  MRM: 'Madeira, regiões montanhosas', MPS: 'Porto Santo', AOR: 'Açores, grupo oriental', ACE: 'Açores, grupo central',
  AOC: 'Açores, grupo ocidental',
});

/** MeteoAlarm's feed of each country (feeds.meteoalarm.org), by ISO code. */
export const METEOALARM_FEEDS = Object.freeze({
  AD: 'andorra', AT: 'austria', BA: 'bosnia-herzegovina', BE: 'belgium', BG: 'bulgaria', CH: 'switzerland', CY: 'cyprus', CZ: 'czechia',
  DE: 'germany', DK: 'denmark', EE: 'estonia', ES: 'spain', FI: 'finland', FR: 'france', GB: 'united-kingdom', GR: 'greece',
  HR: 'croatia', HU: 'hungary', IE: 'ireland', IL: 'israel', IS: 'iceland', IT: 'italy', LT: 'lithuania', LU: 'luxembourg',
  LV: 'latvia', MD: 'moldova', ME: 'montenegro', MK: 'republic-of-north-macedonia', MT: 'malta', NL: 'netherlands',
  NO: 'norway', PL: 'poland', RO: 'romania', RS: 'serbia', SE: 'sweden', SI: 'slovenia', SK: 'slovakia', UA: 'ukraine',
});

/** Coordinates in degrees (WGS84) that can be a place. */
export const validPoint = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;

const CODE = new Map([...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'].map((c, i) => [c, i]));

/** A ring of scripts/build-warning-areas.mjs → flat [x, y, x, y…] in units of UNIT degrees. */
export function decodeRing(text) {
  const out = [];
  let value = 0;
  let scale = 1;
  const at = [0, 0];
  for (const c of text) {
    const v = CODE.get(c);
    value += (v & 31) * scale;
    if (v & 32) { scale *= 32; continue; }
    const axis = out.length % 2;
    at[axis] += value % 2 ? -(value + 1) / 2 : value / 2;
    out.push(at[axis]);
    value = 0;
    scale = 1;
  }
  return out;
}

/** Is (x, y) inside the flat ring? */
export function insideRing(ring, x, y) {
  let hit = false;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i];
    const yi = ring[i + 1];
    const xj = ring[j];
    const yj = ring[j + 1];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Distance from (x, y) to the ring's border, with `k` = how much shorter a degree of longitude is there. */
function toRing(ring, x, y, k) {
  let best = Infinity;
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const ax = (ring[j] - x) * k;
    const ay = ring[j + 1] - y;
    const dx = (ring[i] - ring[j]) * k;
    const dy = ring[i + 1] - ring[j + 1];
    const len = dx * dx + dy * dy;
    const u = len ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + u * dx, ay + u * dy));
  }
  return best;
}

/** A border as simplified may leave a place on the coast just outside: this far (degrees, about 12 km) still counts. */
const NEAR = 0.11;

/** The index of core/warningAreas.js (`data` = that module). Keep it: it reads the whole text once. */
export function warningIndex(data) {
  const areas = new Map();
  for (const line of data.AREAS.trim().split('\n')) {
    const [code, name, aliases, ...rings] = line.split('|');
    areas.set(code, { code, name, aliases: aliases ? aliases.split(' ') : [], rings });
  }
  return { unit: data.UNIT, areas, outlines: data.OUTLINES, ipmaOf: data.IPMA_OF };
}

/** Rings (as text) that contain the point, and how near the nearest one is (degrees). */
function hits(list, unit, lat, lon) {
  const x = lon / unit;
  const y = lat / unit;
  const k = Math.max(0.2, Math.cos((lat * Math.PI) / 180));
  const inside = [];
  let near = null;
  for (const { id, rings } of list) {
    let d = Infinity;
    for (const text of rings) {
      const ring = decodeRing(text);
      // the first point is within a country's width of the ring: a cheap way out for the other end of Europe
      if (Math.abs(ring[1] - y) * unit > 15) continue;
      if (insideRing(ring, x, y)) { d = 0; break; }
      d = Math.min(d, toRing(ring, x, y, k) * unit);
    }
    if (d === 0) inside.push(id);
    else if (d < NEAR && (!near || d < near.d)) near = { id, d };
  }
  return { inside, near };
}

/**
 * The source and areas of a place: { source: 'ipma' | 'meteoalarm' | 'nws', country, areas: [id] } or null when no
 * source covers it. In Portugal one IPMA area; elsewhere every MeteoAlarm area the point is in (the land one, and the
 * coast's when it is drawn over it).
 */
export function warningPlaceOf(index, lat, lon) {
  if (!validPoint(lat, lon)) return null;
  const { areas, outlines, unit, ipmaOf } = index;
  const listed = [...areas.values()].filter((a) => !outlines[a.code.slice(0, 2)]).map((a) => ({ id: a.code, rings: a.rings }));
  const a = hits(listed, unit, lat, lon);
  const o = hits(Object.entries(outlines).map(([id, rings]) => ({ id, rings })), unit, lat, lon);
  const country = o.inside[0] ?? null;
  let codes = a.inside;
  if (!codes.length && !country) {
    if (o.near && (!a.near || o.near.d < a.near.d)) return ofCountry(o.near.id);
    if (!a.near) return null;
    codes = [a.near.id];
  }
  if (!codes.length) return ofCountry(country);
  const cc = codes[0].slice(0, 2);
  const mine = codes.filter((c) => c.startsWith(cc)).slice(0, MAX_WARNING_AREAS);
  if (cc === 'PT') {
    const id = ipmaOf[mine[0]];
    return id ? { source: 'ipma', country: 'PT', areas: [`ipma:${id}`] } : null;
  }
  return METEOALARM_FEEDS[cc] ? { source: 'meteoalarm', country: cc, areas: mine.map((c) => `emma:${c}`) } : null;
}

const ofCountry = (cc) => (cc === 'US'
  ? { source: 'nws', country: 'US', areas: ['nws:point'] }
  : METEOALARM_FEEDS[cc] ? { source: 'meteoalarm', country: cc, areas: [`point:${cc}`] } : null);

/** The areas the owner chose, as warningPlaceOf's answer. One source and one country: those of the first area. */
export function chosenPlace(ids) {
  const list = (Array.isArray(ids) ? ids : []).filter((id) => typeof id === 'string' && AREA_ID_RE.test(id)).slice(0, MAX_WARNING_AREAS);
  if (!list.length) return null;
  const of = (id) => {
    const [kind, code] = id.split(':');
    if (kind === 'ipma') return IPMA_AREAS[code] ? { source: 'ipma', country: 'PT' } : null;
    if (kind === 'nws') return { source: 'nws', country: 'US' };
    const cc = code.slice(0, 2);
    return METEOALARM_FEEDS[cc] ? { source: 'meteoalarm', country: cc } : null;
  };
  const first = of(list[0]);
  if (!first) return null;
  return { ...first, areas: list.filter((id) => { const x = of(id); return x && x.source === first.source && x.country === first.country; }) };
}

/** The name of an area for the owner ('' for the ones that go by the coordinates). */
export function areaName(index, id) {
  const [kind, code] = String(id).split(':');
  if (kind === 'ipma') return IPMA_AREAS[code] ?? code;
  if (kind === 'emma') return index?.areas.get(code)?.name ?? code;
  return kind === 'nws' && code !== 'point' ? code : '';
}

/** Every area of a country the owner may choose, by name: [{ id, name }]. The United States: see parseNwsZones. */
export function areasOf(index, country) {
  if (country === 'PT') return byName(Object.entries(IPMA_AREAS).map(([k, name]) => ({ id: `ipma:${k}`, name })));
  if (!METEOALARM_FEEDS[country]) return [];
  if (index.outlines[country]) return [{ id: `point:${country}`, name: '' }];
  return byName([...index.areas.values()].filter((a) => a.code.startsWith(country)).map((a) => ({ id: `emma:${a.code}`, name: a.name })));
}
export const byName = (list) => list.sort((a, b) => a.name.localeCompare(b.name));

/** Every code a country feed may use for these areas (EMMA_ID and its NUTS aliases). */
export function feedCodes(index, ids) {
  const out = new Map();
  for (const id of ids) {
    if (!id.startsWith('emma:')) continue;
    const a = index.areas.get(id.slice(5));
    if (!a) continue;
    out.set(a.code, id);
    for (const x of a.aliases) if (!out.has(x)) out.set(x, id);
  }
  return out;
}
