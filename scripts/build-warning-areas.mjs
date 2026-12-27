#!/usr/bin/env node
// Builds server/core/warningAreas.js: the areas of the weather warnings, simplified, so the server can tell which area a
// place is in without asking anyone. Run it again when MeteoAlarm publishes new geocodes (their Redistribution Hub
// lists the dates):
//   node scripts/build-warning-areas.mjs [https://…/MeteoAlarm_Geocodes_YYYY_MM_DD.json https://…/MeteoAlarm_Geocodes-Aliases_YYYY_MM_DD.csv]
//
// Sources: MeteoAlarm geocodes (EMMA_ID areas and their aliases; terms equivalent to CC BY 4.0, THIRD_PARTY_NOTICES.md),
// IPMA's list of places with their warning area (to pair PT0xx with IPMA's own codes) and Natural Earth 1:50m country
// outlines (public domain) for the countries whose warnings come as polygons, with no list of areas.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'https://gitlab.com/meteoalarm-pm-group/documents/-/raw/master';
const [geoUrl = `${REPO}/MeteoAlarm_Geocodes_2026_11_13.json`, aliasUrl = `${REPO}/MeteoAlarm_Geocodes-Aliases_2026_11_13.csv`] = process.argv.slice(2);
const IPMA_URL = 'https://api.ipma.pt/open-data/distrits-islands.json';
const NE_URL = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_admin_0_countries.geojson';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'server/core/warningAreas.js');

/** Degrees per unit of the stored coordinates, and how far (degrees) a simplified border may be from the real one. */
const UNIT = 0.005;
const TOLERANCE = 0.01;
/** Aliases the country feeds use instead of EMMA_ID. */
const ALIAS_TYPES = new Set(['NUTS2', 'NUTS3']);
/** Countries told by their outline: their warnings carry polygons (or only their sea areas have codes). */
const OUTLINES = { GBR: 'GB', NOR: 'NO', SWE: 'SE', CHE: 'CH', EST: 'EE', LVA: 'LV', LUX: 'LU', UKR: 'UA', ISR: 'IL', AND: 'AD', SVN: 'SI', USA: 'US', PRI: 'US', VIR: 'US', GUM: 'US', ASM: 'US', MNP: 'US' };

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.text();
};

function simplify(points, tol) {
  const keep = new Set([0, points.length - 1]);
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const dx = points[b][0] - ax;
    const dy = points[b][1] - ay;
    const len = Math.hypot(dx, dy);
    let max = 0;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = len ? Math.abs(dx * (ay - points[i][1]) - (ax - points[i][0]) * dy) / len : Math.hypot(points[i][0] - ax, points[i][1] - ay);
      if (d > max) { max = d; at = i; }
    }
    if (max > tol) { keep.add(at); stack.push([a, at], [at, b]); }
  }
  return [...keep].sort((x, y) => x - y).map((i) => points[i]);
}

const area = (ring) => Math.abs(ring.reduce((s, [x, y], i) => { const [u, v] = ring[(i + 1) % ring.length]; return s + x * v - u * y; }, 0) / 2);

/** One number as text: zigzag, then 5 bits a character (Google's polyline encoding, without the backslash and quotes). */
const CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function num(n) {
  let v = n < 0 ? -2 * n - 1 : 2 * n;
  let s = '';
  while (v >= 32) { s += CHARS[(v & 31) | 32]; v = Math.floor(v / 32); }
  return s + CHARS[v];
}
function ringText(ring) {
  let px = 0;
  let py = 0;
  let s = '';
  for (const [x, y] of ring) { s += num(x - px) + num(y - py); px = x; py = y; }
  return s;
}

/** The outer rings of a geometry, simplified; specks go unless they are all there is. */
function rings(geometry, tol = TOLERANCE, speck = 0.0006) {
  const polys = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
  const all = polys.map((p) => p[0].map(([x, y]) => [x, y])).sort((a, b) => area(b) - area(a));
  const out = [];
  for (const r of all) {
    if (out.length && area(r) < speck) continue;
    const q = simplify(r, tol).map(([x, y]) => [Math.round(x / UNIT), Math.round(y / UNIT)]).filter((p, i, l) => !i || p[0] !== l[i - 1][0] || p[1] !== l[i - 1][1]);
    if (q.length >= 4) out.push(ringText(q));
  }
  return out;
}

const inside = (ring, x, y) => {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
};

/** "WEST MAKEDONIA" → "West Makedonia". */
const nice = (s) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t === t.toUpperCase() && /\p{L}{4}/u.test(t) ? t.toLowerCase().replace(/(^|[\s\-(/.])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()) : t;
};

const [geo, aliasText, ipma, ne] = await Promise.all([get(geoUrl).then(JSON.parse), get(aliasUrl), get(IPMA_URL).then(JSON.parse), get(NE_URL).then(JSON.parse)]);
// names whose accents were lost in the geocodes file: as the country's own warnings write them
const names = new Map();
for (const slug of ['spain', 'slovakia']) {
  for (const w of JSON.parse(await get(`https://feeds.meteoalarm.org/api/v1/warnings/feeds-${slug}`)).warnings) {
    for (const a of w.alert.info?.[0]?.area ?? []) if (a.geocode?.length === 1 && a.geocode[0].valueName === 'EMMA_ID') names.set(a.geocode[0].value, a.areaDesc);
  }
}
const aliases = new Map();
for (const line of aliasText.split(/\r?\n/).slice(1)) {
  const [code, alias, type] = line.split(',');
  if (!code || !ALIAS_TYPES.has(type) || alias === code) continue;
  aliases.set(code, [...(aliases.get(code) ?? []), alias]);
}

const ipmaOf = {};
const areas = [];
for (const f of geo.features) {
  const { code, name, country } = f.properties;
  if (country === 'PT') {
    const polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
    const hits = new Map();
    for (const p of ipma.data) if (polys.some((q) => inside(q[0], Number(p.longitude), Number(p.latitude)))) hits.set(p.idAreaAviso, (hits.get(p.idAreaAviso) ?? 0) + 1);
    if (hits.size === 1) ipmaOf[code] = [...hits.keys()][0];
    else console.warn(`PT area ${code}: IPMA places inside: ${[...hits.keys()].join(', ') || 'none'} (PT023 and PT025 are set by hand below)`);
  }
  areas.push([code, nice(names.get(code) ?? name), (aliases.get(code) ?? []).join(' '), ...rings(f.geometry)]);
}
// the north coast and the mountains of Madeira have no place of their own in IPMA's list
Object.assign(ipmaOf, { PT025: 'MCN', PT023: 'MRM' });
areas.sort((a, b) => (a[0] < b[0] ? -1 : 1));

const outlines = {};
for (const f of ne.features) {
  const to = OUTLINES[f.properties.ADM0_A3];
  if (to) outlines[to] = [...(outlines[to] ?? []), ...rings(f.geometry, 0.02, 0.003)];
}

const built = /(\d{4})_(\d{2})_(\d{2})/.exec(geoUrl)?.slice(1).join('-') ?? '';
fs.writeFileSync(OUT, `// Generated by scripts/build-warning-areas.mjs: do not edit. The areas of the weather warnings, simplified.
// MeteoAlarm geocodes of ${built} (EUMETNET - MeteoAlarm, terms equivalent to CC BY 4.0, simplified by Marco) and
// Natural Earth country outlines (public domain). Read by core/warningPlaces.js, only when a server needs an area.
export const UNIT = ${UNIT};
/** [code, name, other codes, ring, ring…] one area a line, its parts split by "|" */
export const AREAS = \`
${areas.map((a) => a.map((x) => String(x).replace(/[`\\|$\u0000-\u001f\u007f-\u009f]/g, ' ')).join('|')).join('\n')}
\`;
/** Countries without a list of areas: ISO code → outline rings. */
export const OUTLINES = ${JSON.stringify(outlines)};
/** MeteoAlarm's Portuguese areas → IPMA's own codes. */
export const IPMA_OF = ${JSON.stringify(ipmaOf)};
`);
console.log(`${areas.length} areas, ${Object.keys(outlines).length} outlines, ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB; IPMA:`, ipmaOf);
