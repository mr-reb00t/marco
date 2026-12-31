// Personalizado screens (layout.preset 'canvas'): the widget registry, the size table, validation, the portrait
// derivation, the display projection and the templates. Pure (no node:* imports): the server, the admin, the display
// and Marco Cloud all run this file. Types: canvasCore.d.ts and web/shared/types.ts. Spec: docs/CANVAS.md.
import { isValidTimeZone } from './lib/tz.js';
import { enabledWindows, nextWindowBoundary, windowState } from './schedules.js';
import { cardErrorText, checkCard, cssProblem } from './cardTemplate.js';
import { COIN_ID_RE, CURRENCY_RANGES, DATA_LIMITS, FX_CODE_RE, FX_CURRENCIES, MARKET_CURRENCIES, MARKET_RANGES, SPORTS_LEAGUES, STOCK_SYMBOL_RE, TEAM_ID_RE } from './dataCore.js';
import { AIR_INDEXES } from './airCore.js';
import { cleanPlace, CITIES_MAX } from './weatherPlaces.js';
import { defaultTodoView, sanitizeTodoView } from './todoCore.js';
import { displayPhotoSource, isOwnPhotoSource, sanitizePhotoSource } from './photoSource.js';
import { COMMUTE_LOOKS, commuteSig, displayCommuteOptions, sanitizeCommuteOptions } from './commuteCore.js';
import { VIDEO_DEFAULTS, sanitizeVideoSettings } from './videoCore.js';
import { CAMERA_ID_RE, cameraHasLive, displayCamera } from './cameraCore.js';
import { WIFI_SECURITY, SSID_MAX_BYTES, cleanSsid } from './wifiCore.js';
import { NOTE_ID_RE } from './notesCore.js';

// ---- grid and sizes ----------------------------------------------------------------------------------------------

/**
 * Cells of the main area: 24×16 on a landscape screen, 16×24 on a portrait one. Every screen is on this grid (once
 * called the fine grid). Screens saved before 0.17 were on a grid of half as many cells each way (12×8, 8×12, the
 * legacy 'normal' grid): they are converted when read (upgradeCanvasGrid), every position and box doubled, so they
 * look exactly the same. The tables below (CANVAS_SIZES, each kind's `cells`) are still written in those legacy
 * cells, the unit of the sizes the cards were designed for; every function here answers in grid cells.
 */
export const CANVAS_GRID = { landscape: { cols: 24, rows: 16 }, portrait: { cols: 16, rows: 24 } };
/** The legacy grid of screens saved before 0.17 (canvas.grid absent or 'normal'): read only, to convert them. */
export const LEGACY_GRID = { landscape: { cols: 12, rows: 8 }, portrait: { cols: 8, rows: 12 } };
/** The one value canvas.grid has in a saved screen ('fine'; absent or 'normal' = a legacy screen, see above). */
export const CANVAS_GRID_ID = 'fine';
const CANVAS_GRIDS = { normal: LEGACY_GRID, fine: CANVAS_GRID };
/** "Densidad" (canvas.density): 'normal' or 'compact' (tighter gaps, less padding inside the cards, smaller titles). */
export const CANVAS_DENSITIES = ['normal', 'compact'];
/** Grid cells in one legacy cell (2), or 1 when `grid` is 'normal' (the legacy unit itself, internal). */
export const gridFactor = (grid) => (grid === 'normal' ? 1 : 2);
const gridOf = (grid) => (grid === 'normal' ? 'normal' : 'fine');
/** { cols, rows } of the main area on an orientation (`grid` 'normal': the legacy grid, internal). */
export function gridDims(orientation = 'landscape', grid = 'fine') {
  return CANVAS_GRIDS[gridOf(grid)][orientation === 'portrait' ? 'portrait' : 'landscape'];
}
/** The grid of a canvas: always 'fine' (kept so callers written for two grids still read). */
export const canvasGrid = () => 'fine';
/** True when a stored canvas is on the legacy grid (saved before 0.17: no `grid`, or 'normal'). */
export const isLegacyCanvas = (cv) => isObj(cv) && cv.grid !== CANVAS_GRID_ID;

/**
 * Named sizes: [w, h] in cells per orientation. An item stores one of them, and when its box is not exactly a named
 * size also its own w and h in whole cells, within its kind's range (`cells` in CANVAS_KINDS, cellRange).
 */
export const CANVAS_SIZES = {
  xs: { landscape: [2, 2], portrait: [2, 2] },
  s: { landscape: [3, 2], portrait: [4, 2] },
  m: { landscape: [4, 3], portrait: [4, 3] },
  w: { landscape: [6, 2], portrait: [8, 2] },
  t: { landscape: [3, 4], portrait: [4, 4] },
  l: { landscape: [6, 4], portrait: [8, 4] },
  xl: { landscape: [8, 6], portrait: [8, 6] },
  band: { landscape: [12, 2], portrait: [8, 3] },
  full: { landscape: [12, 8], portrait: [8, 12] },
  // one cell high: a line with an icon, a name and a state (the Entidad card only)
  row: { landscape: [3, 1], portrait: [4, 1] },
  // a square medium (the light card)
  sq: { landscape: [3, 3], portrait: [4, 3] },
};
export const CANVAS_SIZE_IDS = Object.keys(CANVAS_SIZES);

/** Sidebar stack: each item spans 2, 3 or 4 of 8 units, or takes what is left ('fill', at most one). */
export const SIDE_SPANS = [2, 3, 4, 'fill'];
export const SIDE_UNITS = 8;
export const SIDEBAR_SIDES = ['none', 'left', 'right', 'top', 'bottom'];
export const SIDEBAR_SIZES = ['narrow', 'normal', 'wide'];
/** Share of the screen width (left / right) or height (top / bottom) a sidebar takes. */
export const SIDEBAR_SHARE = { narrow: 0.22, normal: 0.28, wide: 0.36 };
export const SIDEBAR_FILLS = ['glass', 'solid', 'photo'];
export const CANVAS_BACKGROUNDS = ['photo', 'ambient', 'solid'];
export const CANVAS_SURFACES = ['glass', 'solid', 'none'];
/** Where "Oscurecer foto" darkens the photo: all over, at the top and bottom, or towards the edges. */
export const CANVAS_SCRIMS = ['uniform', 'topBottom', 'edges'];
/** Corners: square ('sq'), soft ('m', kept for screens saved with it; the editor offers sq, l, xl), round, rounder. */
export const CANVAS_RADII = ['sq', 'm', 'l', 'xl'];

/**
 * Caps per screen: 48 cards (the cards inside a Rotativa count), 8 in the sidebar, 80 Home Assistant entities, one
 * live camera. Each kind's own cap (perScreen) comes on top.
 */
export const CANVAS_LIMITS = { items: 48, side: 8, haEntities: 80, liveCameras: 1 };
/** @deprecated the same as CANVAS_LIMITS (there is one grid). */
export const CANVAS_LIMITS_FINE = CANVAS_LIMITS;
/** @deprecated CANVAS_LIMITS, whatever the grid. */
export const canvasLimits = () => CANVAS_LIMITS;

export const CANVAS_ID_RE = /^cv_[a-z0-9]{8}$/;
export const HA_ENTITY_RE = /^[a-z_]{1,64}\.[a-z0-9_]{1,200}$/;
/** A Valor key: a-z, 0-9, _ . - (never the names of an object's own machinery, so a key is always plain data). */
export const VALUE_KEY_RE = /^(?!(?:__proto__|constructor|prototype)$)[a-z0-9_.-]{1,40}$/;

/**
 * Words that say "this opens a door or a lock" in the admin languages (whole words for the short Dutch, Danish,
 * German and Catalan ones, so "Sports", "Report", "Temperatur", "Motor", "Aportació" or "Transport" do not match;
 * "outdoor" and "clock" do not count either, nor "geschlossen"). "portao" too: Home Assistant makes entity ids without
 * accents, so a "Portão" becomes switch.portao (a Polish "Garaż" garaz, a German "Haustür" haustur).
 */
// (no lookbehind: Safari before 16.4 does not load a file that has one, server/test/old-browsers.test.js)
const DOORLIKE_RE = /(?:^|[^t]|(?:^|[^u])t|(?:^|[^o])ut)door|(?:^|[^bc])lock|gate|garage|alarm|puerta|cerradura|port[oó]n|garaje|alarma|port[ãa]o|fechadura|deur|poort|dør|lås|drzwi|zam(?:ek|k[auie])|(?:^|[^a-z])bram[aeyię]|gara[żz]|furtk|szlaban|(?:^|[^a-z])(?:slot|port)(?![a-z])|tür(?!k)|tuer(?!k)|(?:^|[^a-z])(?:haus|keller|terrassen|balkon|garten|hof|eingangs|wohnungs)?tur(?![a-z])|(?:^|[^a-z])(?:hof|garten|einfahrts)?tor(?![a-z])|(?:^|[^e]|(?:^|[^g])e)schlo(?:ss|ß)|riegel|(?:^|[^a-z\u00c0-\u024f])port(?:a|al|als|es|ella)(?![a-z\u00c0-\u024f])|(?:^|[^a-z\u00c0-\u024f])panys?(?![a-z\u00c0-\u024f])|garatge|forrellat|(?:^|[^a-z\u00c0-\u024f])porte(?![a-z\u00c0-\u024f])|portail|serrure|verrou|portone|cancell[oi]|serratura|lucchetto/i;
const DOORLIKE_DC = ['door', 'garage', 'gate', 'lock', 'opening', 'window'];

/**
 * True when an entity looks like it opens a door, a gate or a lock: its device class, or a word in its id or its
 * name. A switch, a script or a button can open a garage even though those domains are allowed, so such an entity
 * needs two taps on the screen and the owner's explicit tick in the builder. A speed bump, not a boundary.
 */
export function needsConfirm(domain, attrs, entityId = '', name = '') {
  const dc = attrs && typeof attrs.device_class === 'string' ? attrs.device_class : '';
  if (DOORLIKE_DC.includes(dc)) return true;
  // the house's water valve: only shown until the owner ticks it, then two taps
  if (domain === 'valve' && dc === 'water') return true;
  const fname = attrs && typeof attrs.friendly_name === 'string' ? attrs.friendly_name : '';
  const id = String(entityId || '').replace(/_/g, ' ');
  return [id, fname, String(name || '')].some((x) => x && DOORLIKE_RE.test(x));
}

/** [w, h] in grid cells of a named size on an orientation (twice the legacy cells of CANVAS_SIZES). */
export function sizeCells(size, orientation = 'landscape', grid = 'fine') {
  const s = CANVAS_SIZES[size] ?? CANVAS_SIZES.m;
  const c = s[orientation === 'portrait' ? 'portrait' : 'landscape'];
  const f = gridFactor(grid);
  return f === 1 ? c : [c[0] * f, c[1] * f];
}

const orientOf = (o) => (o === 'portrait' ? 'portrait' : 'landscape');
const kindOf = (kind) => (typeof kind === 'string' ? CANVAS_KINDS[kind] : kind);

/**
 * The smallest and largest box of a kind on an orientation, in grid cells: from the kind's `fine` smallest box (else
 * twice its legacy `cells`) to twice its legacy largest (`cells` are written for landscape; on a portrait screen at
 * most 16 wide, and a kind that may take the whole height takes all 24 rows), widened to hold every named size of the
 * kind on that orientation, never past the grid.
 */
export function cellRange(kind, orientation = 'landscape', grid = 'fine') {
  const o = orientOf(orientation);
  const k = kindOf(kind);
  const g = gridOf(grid);
  const f = gridFactor(g);
  const { cols, rows } = gridDims(o, g);
  const [a, b, c, d] = k?.cells ?? [1, 1, LEGACY_GRID.landscape.cols, LEGACY_GRID.landscape.rows];
  // twice the legacy cells, or the kind's own smallest box (a line card one row high); 'normal': the legacy cells
  const fa = f === 2 && k?.fine ? k.fine[0] : a * f;
  const fb = f === 2 && k?.fine ? k.fine[1] : b * f;
  let minW = Math.min(fa, cols);
  let minH = Math.min(fb, rows);
  let maxW = Math.min(c * f, cols);
  let maxH = o === 'portrait' && d >= LEGACY_GRID.landscape.rows ? rows : Math.min(d * f, rows);
  for (const s of k?.sizes ?? []) {
    const [w, h] = sizeCells(s, o, g);
    minW = Math.min(minW, w);
    minH = Math.min(minH, h);
    maxW = Math.max(maxW, w);
    maxH = Math.max(maxH, h);
  }
  return { minW, minH, maxW, maxH };
}

/**
 * The smallest box a kind is drawn in its full look at, [w, h] in grid cells: twice its smallest legacy box. A box
 * smaller than that either way (only the grid of 0.17 has those) is drawn in the kind's compact look
 * (widgets/canvas.ts miniMark). Every box of a converted legacy screen is at least this, so it looks as it did.
 */
export function fullLookMin(kind, orientation = 'landscape') {
  const r = cellRange(kind, orientation, 'normal');
  return [r.minW * 2, r.minH * 2];
}

/** [w, h] of a main-grid position: its own w and h when it has them, else its named size's. */
export function posCells(pos, orientation = 'landscape', grid = 'fine') {
  if (pos && Number.isInteger(pos.w) && Number.isInteger(pos.h)) return [pos.w, pos.h];
  return sizeCells(pos?.size, orientation, grid);
}

/**
 * The named size a w×h box of `kind` is drawn like (cards lay out by it, then fit the real box): the largest of the
 * kind's sizes that fits inside the box (ties: the closer shape); when none does, the one that sticks out least.
 */
export function lookSize(kind, w, h, orientation = 'landscape', grid = 'fine') {
  const o = orientOf(orientation);
  const k = kindOf(kind);
  const sizes = k?.sizes ?? CANVAS_SIZE_IDS;
  let best = null;
  let key = null;
  for (const s of sizes) {
    const [sw, sh] = sizeCells(s, o, grid);
    const out = Math.max(0, sw - w) + Math.max(0, sh - h);
    const shape = Math.abs(Math.log((sw / sh) / (w / h)));
    // fits first, then the bigger, then the closer shape; when nothing fits: the least sticking out, then smaller
    const kk = out === 0 ? [0, -sw * sh, shape] : [1, out, sw * sh];
    if (!key || kk[0] < key[0] || (kk[0] === key[0] && (kk[1] < key[1] || (kk[1] === key[1] && kk[2] < key[2])))) {
      key = kk;
      best = s;
    }
  }
  return best ?? k?.def ?? 'm';
}

/**
 * A w×h box of `kind` as stored: clamped to its range; a box that is exactly one of its named sizes is stored as
 * that name alone (so every screen saved before keeps its shape), any other as { size: its look, w, h }.
 */
export function boxOf(kind, w, h, orientation = 'landscape', grid = 'fine') {
  const o = orientOf(orientation);
  const k = kindOf(kind);
  const r = cellRange(k, o, grid);
  let cw = Math.min(r.maxW, Math.max(r.minW, Math.round(w)));
  let ch = Math.min(r.maxH, Math.max(r.minH, Math.round(h)));
  // below the kind's own smallest only around one of its named sizes (the scenes: 4×4, never 4×1)
  if (!aroundNamed(k, cw, ch, o, grid)) {
    cw = Math.min(r.maxW, Math.max(cw, k.fine[0]));
    ch = Math.min(r.maxH, Math.max(ch, k.fine[1]));
  }
  const named = (k?.sizes ?? []).find((s) => {
    const [sw, sh] = sizeCells(s, o, grid);
    return sw === cw && sh === ch;
  });
  return named ? { size: named } : { size: lookSize(k, cw, ch, o, grid), w: cw, h: ch };
}

/**
 * True unless a w×h box is narrower or lower than the kind's own smallest (`fine`) without holding one of its named
 * sizes: the named sizes widen the range (cellRange) only around themselves, so a kind whose smallest named size is
 * narrower than its `fine` (the scenes: 4×4, but at least 6 wide when lower) is never drawn in a box too small to read.
 */
function aroundNamed(kind, w, h, orientation = 'landscape', grid = 'fine') {
  const k = kindOf(kind);
  if (gridFactor(gridOf(grid)) !== 2 || !k?.fine || (w >= k.fine[0] && h >= k.fine[1])) return true;
  return (k.sizes ?? []).some((s) => {
    const [sw, sh] = sizeCells(s, orientOf(orientation), grid);
    return sw <= w && sh <= h;
  });
}

/** True when a box of w×h cells is within the range of `kind` on an orientation (and a grid). */
export function boxAllowed(kind, w, h, orientation = 'landscape', grid = 'fine') {
  const r = cellRange(kind, orientation, grid);
  return Number.isInteger(w) && Number.isInteger(h) && w >= r.minW && w <= r.maxW && h >= r.minH && h <= r.maxH && aroundNamed(kind, w, h, orientation, grid);
}

// ---- registry ----------------------------------------------------------------------------------------------------

/** A warning when the collector takes them (the save goes on), else nothing. */
const warnOf = (c, path, msg) => (typeof c.warn === 'function' ? c.warn(path, msg) : undefined);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
/** Every size but the band and the one-line row (kinds that take any size). */
const SIZES_BUT_BAND = CANVAS_SIZE_IDS.filter((s) => s !== 'band' && s !== 'row' && s !== 'sq');
/** Where a clock's date goes (below the time, as before, or above it); the Fecha card: where the weekday goes. */
const DATE_POS = ['below', 'above'];
/** The digital clock's date may also go beside the time (#48): a wide box then holds larger type. */
const DIGITAL_DATE_POS = [...DATE_POS, 'side'];

/**
 * Small coercers for props: wrong types are an error (and take the default), numbers out of range are clamped,
 * strings are capped. `c` = { err(path, msg), warn?(path, msg) }.
 */
const P = {
  bool: (c, path, v, d) => {
    if (v === undefined || v === null) return d;
    if (typeof v === 'boolean') return v;
    c.err(path, 'expected boolean');
    return d;
  },
  num: (c, path, v, d, min, max, int = true) => {
    if (v === undefined || v === null || v === '') return d;
    const n = typeof v === 'string' ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      c.err(path, 'expected number');
      return d;
    }
    const x = Math.min(max, Math.max(min, n));
    return int ? Math.round(x) : x;
  },
  str: (c, path, v, d, max) => {
    if (v === undefined || v === null) return d;
    if (typeof v !== 'string') {
      c.err(path, 'expected string');
      return d;
    }
    // eslint-disable-next-line no-control-regex
    const s = v.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '');
    if (s.length > max) {
      c.err(path, `too long (max ${max})`);
      return s.slice(0, max);
    }
    return s;
  },
  oneOf: (c, path, v, d, list) => {
    if (v === undefined || v === null) return d;
    if (list.includes(v)) return v;
    c.err(path, `must be one of ${list.join(', ')}`);
    return d;
  },
  color: (c, path, v, d = null) => {
    if (v === undefined) return d;
    if (v === null || v === '') return null;
    if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim())) return v.trim().toLowerCase();
    c.err(path, 'invalid color (#rrggbb)');
    return d;
  },
  /** A list of ids filtered to `known` (a Set, or null for any id); null stays null, an empty result is null. */
  ids: (c, path, v, known, max = 60) => {
    if (v === undefined || v === null) return null;
    if (!Array.isArray(v)) {
      c.err(path, 'expected array');
      return null;
    }
    const out = [...new Set(v.filter((x) => typeof x === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(x) && (!known || known.has(x))))].slice(0, max);
    return out.length ? out : null;
  },
  /**
   * The days a month / week card shows (#39): unique weekdays 0..6 (0 = Sunday) in order, at least one. Missing
   * (cards saved before it) is every day; anything wrong is an error and every day.
   */
  weekdays: (c, path, v) => {
    const all = [0, 1, 2, 3, 4, 5, 6];
    if (v === undefined || v === null) return all;
    if (!Array.isArray(v)) {
      c.err(path, 'expected array');
      return all;
    }
    const out = [...new Set(v.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort((a, b) => a - b);
    if (out.length !== v.length) c.err(path, 'weekdays must be unique integers 0..6 (0 = Sunday)');
    if (!out.length) {
      if (!v.length) c.err(path, 'pick at least one day');
      return all;
    }
    return out;
  },
  /** One HA entity id of one of `domains` ('' = not chosen yet). */
  entity: (c, path, v, domains) => {
    if (v === undefined || v === null || v === '') return '';
    if (typeof v !== 'string' || !HA_ENTITY_RE.test(v.trim())) {
      c.err(path, 'invalid entity id');
      return '';
    }
    const e = v.trim();
    if (domains && !domains.includes(e.split('.')[0])) {
      c.err(path, `must be one of the domains ${domains.join(', ')}`);
      return '';
    }
    return e;
  },
  list: (c, path, v, max, one) => {
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v)) {
      c.err(path, 'expected array');
      return [];
    }
    if (v.length > max) c.err(path, `too many items (max ${max})`);
    return v.slice(0, max).map((x, i) => (isObj(x) ? one(x, `${path}[${i}]`) : (c.err(`${path}[${i}]`, 'expected object'), null))).filter(Boolean);
  },
};

/**
 * What the exchange rates card (Divisas) and the Currency widget show (validate.js uses it for the widget's options):
 * 1 to 6 pairs of ISO codes (EUR/HUF; a pair of one currency, or one twice, is left out), as a list or one large,
 * the curve over 7 days, 30 days or a year, under the numbers or behind them.
 */
export function currencyProps(c, p, x) {
  const seen = new Set();
  const pairs = P.list(c, `${p}.pairs`, x.pairs, DATA_LIMITS.pairs, (o, q) => {
    const base = P.str(c, `${q}.base`, o.base, '', 8).trim().toUpperCase();
    const quote = P.str(c, `${q}.quote`, o.quote, '', 8).trim().toUpperCase();
    if (!FX_CODE_RE.test(base) || !FX_CODE_RE.test(quote)) {
      c.err(q, 'invalid currency code');
      return null;
    }
    if (base === quote || seen.has(`${base}/${quote}`)) return null;
    seen.add(`${base}/${quote}`);
    return { base, quote };
  });
  return {
    pairs,
    layout: P.oneOf(c, `${p}.layout`, x.layout, 'list', ['list', 'big']),
    range: P.oneOf(c, `${p}.range`, x.range, '30d', CURRENCY_RANGES),
    chart: P.oneOf(c, `${p}.chart`, x.chart, 'area', ['area', 'line', 'none']),
    chartStyle: P.oneOf(c, `${p}.chartStyle`, x.chartStyle, 'below', CHART_STYLES),
  };
}

const calendarCommon = (c, p, x, refs) => ({
  sourceIds: P.ids(c, `${p}.sourceIds`, x.sourceIds, refs.sourceIds ?? null),
  hidePast: P.bool(c, `${p}.hidePast`, x.hidePast, false),
});
/** How faded a calendar card's ended events are (PAST_EVENTS; the cards made before it keep 'dim'). */
const pastProps = (c, p, x) => ({ pastEvents: P.oneOf(c, `${p}.pastEvents`, x.pastEvents, 'dim', PAST_EVENTS) });

const zoneOf = (c, p, v, d) => {
  const s = P.str(c, p, v, d, 64).trim();
  if (s && isValidTimeZone(s)) return s;
  warnOf(c, p, 'unknown timezone, UTC used');
  return 'UTC';
};

const DOMAINS = {
  tile: ['light', 'switch', 'input_boolean', 'fan', 'scene', 'script', 'button', 'sensor', 'binary_sensor', 'cover', 'climate', 'lock', 'alarm_control_panel', 'media_player', 'person', 'device_tracker', 'input_number', 'input_select', 'number', 'select', 'vacuum', 'weather', 'sun', 'valve', 'update'],
  light: ['light'],
  switch: ['switch', 'input_boolean', 'fan'],
  climate: ['climate'],
  cover: ['cover'],
  sensor: ['sensor', 'binary_sensor'],
  chart: ['sensor'],
  camera: ['camera'],
  media: ['media_player'],
  scene: ['scene', 'script', 'button'],
  gauge: ['sensor', 'number', 'input_number'],
  statistic: ['sensor'],
};
/**
 * What the second sensor of an Entidad or Indicador card (props.entity2) may be: something read, never controlled (its
 * alias is never a touch control, haCore aliasesFor): a sensor, or the state of a lock, a cover, an alarm or where
 * someone is (#28: the fuel and whether the car is locked).
 */
export const TILE_SECOND_DOMAINS = ['sensor', 'binary_sensor', 'lock', 'cover', 'alarm_control_panel', 'person', 'device_tracker'];

/** What can go in the row under an Entidad card (ha.tile props.features; null = chosen for its domain). */
export const TILE_FEATURES = ['brightness', 'colorTemp', 'color', 'cover', 'position', 'hvacModes', 'target', 'valve', 'select', 'number', 'vacuum', 'update', 'gauge'];
/** The periods and values of a Estadística card (Home Assistant's long-term statistics). */
export const STAT_PERIODS = ['today', 'week', 'month'];
export const STAT_TYPES = ['change', 'mean', 'min', 'max'];
/** How a condition compares the entity's state or the value with what the owner wrote. */
export const CONDITION_OPS = ['eq', 'ne', 'gt', 'lt'];
/** Most time windows of one item's visibility schedule ("Horario"). */
export const ITEM_SCHEDULE_MAX = 6;
/** What a custom card may bind besides Home Assistant and Valor: the time, the date, the weather, the next event. */
export const CARD_BUILTINS = ['time', 'date', 'weather', 'nextEvent'];
const HVAC_MODES = ['off', 'heat', 'cool', 'heat_cool', 'auto', 'dry', 'fan_only'];
const SPORTS_LEAGUE_IDS = SPORTS_LEAGUES.map((l) => l.id);
/** Kinds that show numbers the server fetches from public sources (core/dataCore.js). */
export const DATA_KIND_IDS = ['market', 'sports', 'stocks', 'currency'];
/**
 * "Estilo de la gráfica" of the cards that draw a chart (Cripto, Bolsa, Divisas, Sensor, Gráfica): 'below', the chart in a
 * band under the numbers, or 'background', the chart filling the card edge to edge behind them. Each kind keeps its
 * look as its default, so saved screens do not change.
 */
export const CHART_STYLES = ['below', 'background'];

/** calendar.gridLines (the screen's and the month / week cards'): how much the grid's lines show. */
export const GRID_LINES = ['soft', 'clear', 'strong'];
/**
 * calendar.pastEvents (the screen's and the month, week, agenda and Hoy cards', #32): how faded the events that have
 * already ended are, 'dim' (the look they always had), 'soft' (a little) or 'full' (as solid as the rest).
 */
export const PAST_EVENTS = ['dim', 'soft', 'full'];
/**
 * calendar.eventFill (the screen's and the month / week cards', #32): how much the events' background covers what is
 * behind them, 'soft' (the look they always had), 'strong' (more opaque, the time in the text colour) or 'solid'
 * (filled with the calendar colour, like the all-day bars).
 */
export const EVENT_FILLS = ['soft', 'strong', 'solid'];

/**
 * "Color de la hora" and "Color de la fecha" of the clocks and the date card, and "Color de las líneas" of the month and
 * week grids (Estilo tab): #rrggbb, kept only when chosen, so a card on Automático (the look it always had) saves as before.
 */
export const INK_PROPS = { 'calendar.month': ['gridColor'], 'calendar.week': ['gridColor'], 'clock.digital': ['timeColor', 'dateColor'], 'clock.analog': ['timeColor', 'dateColor'], 'clock.flip': ['timeColor', 'dateColor'], 'clock.world': ['timeColor'], date: ['dateColor'] };
function inkProps(c, p, x, kind) {
  const out = {};
  for (const k of INK_PROPS[kind]) {
    const v = P.color(c, `${p}.${k}`, x[k]);
    if (v) out[k] = v;
  }
  return out;
}

/** "Tiempo en varias ciudades": a new card's two places, and how it lays them out. */
export const CITIES_DEFAULT = [{ name: 'London', lat: 51.507, lon: -0.128 }, { name: 'New York', lat: 40.713, lon: -74.006 }];
export const CITIES_LAYOUTS = ['list', 'grid'];
/** Viento: how many hours it shows, its unit ('auto': km/h, or mph with imperial units) and its alert (gusts, km/h; 0 = off). */
export const WIND_HOUR_CHOICES = [24, 48, 72];
export const WIND_UNITS = ['auto', 'kmh', 'ms', 'kn', 'mph', 'bft'];
export const WIND_ALERTS = [0, 30, 40, 50, 60, 70, 80, 90];

/** Nota: the paper under it ('none': the card itself). */
export const NOTE_PAPERS = ['none', 'yellow', 'white'];
/** Turnos and Horario del cole: what the card shows. */
export const SHIFT_VIEWS = ['week', 'next', 'home'];
export const TIMETABLE_VIEWS = ['today', 'week'];

/** "Ir a pantalla": what the button shows (icon and text, the icon alone, the text alone). */
export const NAV_SHOW = ['both', 'icon', 'text'];
/** "Volver solo tras": minutes without a touch before a device that navigated goes back (0 = it stays). */
export const NAV_RETURN_DEFAULT = 5;
export const NAV_RETURN_MAX = 120;
/**
 * The icons an owner may pick for a Home Assistant card or a room row ("Icono", #26; '' = the automatic one by domain
 * and device class). The display draws them (widgets/ha/haIcons.ts, same names); a battery shows its level.
 */
export const HA_ICONS = [
  'battery', 'fuel', 'car', 'gauge', 'plug', 'bolt', 'bulb', 'thermo', 'drop', 'sun', 'fan', 'climate', 'home', 'door',
  'window', 'shutter', 'lock', 'shield', 'person', 'motion', 'bell', 'wifi', 'valve', 'vacuum', 'play', 'music', 'scene',
  'list', 'slider', 'stats', 'update', 'dot',
];
/** A stored HA icon: one of HA_ICONS, or '' (automatic; anything else, too). */
function haIconOf(c, p, v) {
  const s = P.str(c, p, v, '', 12).trim();
  return HA_ICONS.includes(s) ? s : '';
}

/** The built-in icons of the navigation cards ('i:<name>'); anything else in `icon` is an emoji. */
export const NAV_ICONS = ['home', 'back', 'prev', 'next', 'grid', 'pause', 'play', 'star', 'photo', 'calendar', 'exit', 'power'];
/** The target of "Ir a pantalla": a screen id, 'home' (the device's own screen or carousel) or '' (not chosen yet). */
export const NAV_HOME = 'home';
/** Kinds the "Permitir tocar en la pantalla" switch turns on (without it the display does not draw them). */
export const NAV_TAP_KINDS = ['nav.button', 'nav.pause', 'nav.kiosk', 'nav.poweroff'];
/**
 * "Salir del kiosko" and "Apagar" (self-hosted only, feature kioskPower): what each card asks the server for
 * (POST /api/display/power { item, action }, routes/power.js). They act on the computer that runs the server.
 */
export const POWER_KINDS = { exit: 'nav.kiosk', off: 'nav.poweroff' };

/**
 * The opaque id of a linked "now playing" account (sp_ and 10 to 24 lower case letters or digits for Spotify). The
 * card and the screen setting "Sonando ahora bajo el reloj" store it; the server keeps what it stands for.
 */
export const NOW_PLAYING_ACCOUNT_RE = /^sp_[a-z0-9]{10,24}$/;
/** A stored account id, or '' (none chosen). Anything else is an error that leaves it unset. */
export function nowPlayingAccountOf(c, p, v) {
  if (v === undefined || v === null || v === '') return '';
  if (typeof v === 'string' && NOW_PLAYING_ACCOUNT_RE.test(v)) return v;
  c.err(p, 'invalid account id');
  return '';
}

function navTargetOf(c, p, v, known) {
  if (v === undefined || v === null || v === '') return '';
  if (v === NAV_HOME) return NAV_HOME;
  if (typeof v !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(v)) {
    c.err(p, 'invalid screen id');
    return '';
  }
  // a screen deleted meanwhile: not chosen any more (the config pass drops them too, validate.js)
  if (known && !known.has(v)) return '';
  return v;
}

function navIconOf(c, p, v) {
  const s = P.str(c, p, v, '', 12).trim();
  if (s.startsWith('i:')) return NAV_ICONS.includes(s.slice(2)) ? s : '';
  return s.length > 8 ? s.slice(0, 8) : s;
}

/**
 * Every kind of widget. `cat` = palette category, `sizes` = its named sizes (`def` the default; the presets of the
 * editor), `cells` = [min w, min h, max w, max h]: any box of whole cells in between is allowed too (landscape cells;
 * see cellRange for portrait), `side` = may sit in
 * the sidebar, `edition` = 'all' (self-hosted and Cloud) or 'local' (self-hosted only), `feature` = the capability
 * key that turns it on, `perScreen` = most per screen, `ha` = Home Assistant entities it binds, `controls` = it has
 * touch controls, `reserved` = in the model for a later version and refused today. `defaults()` gives the props of a
 * new item and `props(c, p, raw, refs, opts)` validates them.
 */
export const CANVAS_KINDS = {
  // ---- Reloj y fecha
  'clock.digital': {
    cat: 'time', sizes: ['xs', 's', 'm', 'w', 'l', 'xl', 'band'], def: 'm', cells: [2, 2, 12, 6], side: true, edition: 'all', bigType: true,
    defaults: () => ({ seconds: false, showDate: true, dateFormat: 'long', weight: 'regular', datePos: 'below' }),
    props: (c, p, x) => ({
      seconds: P.bool(c, `${p}.seconds`, x.seconds, false),
      showDate: P.bool(c, `${p}.showDate`, x.showDate, true),
      datePos: P.oneOf(c, `${p}.datePos`, x.datePos, 'below', DIGITAL_DATE_POS),
      dateFormat: P.oneOf(c, `${p}.dateFormat`, x.dateFormat, 'long', ['long', 'short']),
      weight: P.oneOf(c, `${p}.weight`, x.weight, 'regular', ['light', 'regular', 'bold']),
      ...inkProps(c, p, x, 'clock.digital'),
    }),
  },
  'clock.analog': {
    cat: 'time', sizes: ['xs', 's', 'm', 't', 'l', 'xl'], def: 'm', cells: [2, 2, 8, 8], side: true, edition: 'all', bigType: true,
    defaults: () => ({ face: 'classic', seconds: true, showDate: false, datePos: 'below' }),
    props: (c, p, x) => ({
      face: P.oneOf(c, `${p}.face`, x.face, 'classic', ['classic', 'minimal', 'dots', 'numbers']),
      seconds: P.bool(c, `${p}.seconds`, x.seconds, true),
      showDate: P.bool(c, `${p}.showDate`, x.showDate, false),
      datePos: P.oneOf(c, `${p}.datePos`, x.datePos, 'below', DATE_POS),
      ...inkProps(c, p, x, 'clock.analog'),
    }),
  },
  'clock.flip': {
    cat: 'time', sizes: ['s', 'm', 'w', 'l'], def: 'm', cells: [3, 2, 12, 6], side: true, edition: 'all', bigType: true,
    defaults: () => ({ showDate: false, datePos: 'below' }),
    props: (c, p, x) => ({
      showDate: P.bool(c, `${p}.showDate`, x.showDate, false),
      datePos: P.oneOf(c, `${p}.datePos`, x.datePos, 'below', DATE_POS),
      ...inkProps(c, p, x, 'clock.flip'),
    }),
  },
  'clock.world': {
    cat: 'time', sizes: ['s', 'm', 'w', 't'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ zones: [{ tz: 'America/New_York', label: 'New York' }, { tz: 'Asia/Tokyo', label: 'Tokyo' }], analog: false }),
    props: (c, p, x) => {
      let zones = P.list(c, `${p}.zones`, x.zones, 8, (z, q) => ({ tz: zoneOf(c, `${q}.tz`, z.tz, 'UTC'), label: P.str(c, `${q}.label`, z.label, '', 24).trim() }));
      if (!zones.length) zones = [{ tz: 'UTC', label: 'UTC' }];
      return { zones, analog: P.bool(c, `${p}.analog`, x.analog, false), ...inkProps(c, p, x, 'clock.world') };
    },
  },
  date: {
    cat: 'time', sizes: ['xs', 's', 'w'], def: 's', cells: [2, 2, 12, 6], side: true, edition: 'all', bigType: true,
    defaults: () => ({ style: 'page', isoWeek: false, sun: false, weekday: 'above' }),
    props: (c, p, x) => ({
      style: P.oneOf(c, `${p}.style`, x.style, 'page', ['page', 'line']),
      weekday: P.oneOf(c, `${p}.weekday`, x.weekday, 'above', DATE_POS),
      isoWeek: P.bool(c, `${p}.isoWeek`, x.isoWeek, false),
      sun: P.bool(c, `${p}.sun`, x.sun, false),
      ...inkProps(c, p, x, 'date'),
    }),
  },
  // ---- Calendario
  'calendar.month': {
    cat: 'calendar', sizes: ['m', 'l', 'xl', 'full'], def: 'l', cells: [4, 3, 12, 8], side: false, edition: 'all', events: true,
    defaults: () => ({ sourceIds: null, hidePast: false, pastEvents: 'dim', weeks: 'auto', weekdays: [0, 1, 2, 3, 4, 5, 6], eventStyle: 'lines', maxEventsPerDay: 4, showLegend: true, gridLines: 'soft', eventFill: 'soft' }),
    props: (c, p, x, refs) => ({
      ...calendarCommon(c, p, x, refs),
      weeks: x.weeks === 'auto' || x.weeks === undefined || x.weeks === null ? 'auto' : P.num(c, `${p}.weeks`, x.weeks, 'auto', 1, 6),
      weekdays: P.weekdays(c, `${p}.weekdays`, x.weekdays),
      eventStyle: P.oneOf(c, `${p}.eventStyle`, x.eventStyle, 'lines', ['lines', 'cards']),
      maxEventsPerDay: P.num(c, `${p}.maxEventsPerDay`, x.maxEventsPerDay, 4, 1, 12),
      showLegend: P.bool(c, `${p}.showLegend`, x.showLegend, true),
      // the month and year over the grid (#48): kept off the item unless hidden, so saved cards stay as they were
      ...(P.bool(c, `${p}.showMonth`, x.showMonth, true) ? {} : { showMonth: false }),
      gridLines: P.oneOf(c, `${p}.gridLines`, x.gridLines, 'soft', GRID_LINES),
      eventFill: P.oneOf(c, `${p}.eventFill`, x.eventFill, 'soft', EVENT_FILLS),
      ...pastProps(c, p, x),
      ...inkProps(c, p, x, 'calendar.month'),
    }),
  },
  'calendar.week': {
    cat: 'calendar', sizes: ['w', 'l', 'xl', 'full'], def: 'xl', cells: [6, 2, 12, 8], side: false, edition: 'all', events: true,
    defaults: () => ({ sourceIds: null, hidePast: false, pastEvents: 'dim', start: 'today', weekdays: [0, 1, 2, 3, 4, 5, 6], gridLines: 'soft', eventFill: 'soft' }),
    props: (c, p, x, refs) => ({
      ...calendarCommon(c, p, x, refs),
      start: P.oneOf(c, `${p}.start`, x.start, 'today', ['today', 'monday']),
      weekdays: P.weekdays(c, `${p}.weekdays`, x.weekdays),
      gridLines: P.oneOf(c, `${p}.gridLines`, x.gridLines, 'soft', GRID_LINES),
      eventFill: P.oneOf(c, `${p}.eventFill`, x.eventFill, 'soft', EVENT_FILLS),
      ...pastProps(c, p, x),
      ...inkProps(c, p, x, 'calendar.week'),
    }),
  },
  'calendar.agenda': {
    cat: 'calendar', sizes: ['s', 'm', 't', 'l', 'xl', 'full'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', events: true,
    defaults: () => ({ sourceIds: null, hidePast: false, pastEvents: 'dim', days: 7, maxPerDay: 4, compact: false, showLegend: false }),
    props: (c, p, x, refs) => ({
      ...calendarCommon(c, p, x, refs),
      days: P.num(c, `${p}.days`, x.days, 7, 1, 14),
      maxPerDay: P.num(c, `${p}.maxPerDay`, x.maxPerDay, 4, 1, 10),
      compact: P.bool(c, `${p}.compact`, x.compact, false),
      // off for the cards made before it existed: they look as they did
      showLegend: P.bool(c, `${p}.showLegend`, x.showLegend, false),
      ...pastProps(c, p, x),
    }),
  },
  'calendar.today': {
    cat: 'calendar', sizes: ['m', 't', 'l', 'xl', 'full'], def: 't', cells: [3, 3, 12, 8], side: true, edition: 'all', events: true,
    defaults: () => ({ sourceIds: null, hidePast: false, pastEvents: 'dim' }),
    props: (c, p, x, refs) => ({ ...calendarCommon(c, p, x, refs), ...pastProps(c, p, x) }),
  },
  'calendar.next': {
    cat: 'calendar', sizes: ['xs', 's', 'w'], def: 's', cells: [2, 2, 12, 6], side: true, edition: 'all', events: true,
    defaults: () => ({ sourceIds: null, hidePast: false, count: 1, relative: true }),
    props: (c, p, x, refs) => ({
      ...calendarCommon(c, p, x, refs),
      count: P.num(c, `${p}.count`, x.count, 1, 1, 6),
      relative: P.bool(c, `${p}.relative`, x.relative, true),
    }),
  },
  'calendar.people': {
    cat: 'calendar', sizes: ['l', 'xl', 'full'], def: 'l', cells: [6, 4, 12, 8], side: false, edition: 'all', events: true, private: true,
    defaults: () => ({ sourceIds: null, hidePast: false, memberIds: null, days: 2 }),
    props: (c, p, x, refs) => ({
      ...calendarCommon(c, p, x, refs),
      memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12),
      days: P.num(c, `${p}.days`, x.days, 2, 1, 3),
    }),
  },
  countdowns: {
    cat: 'calendar', sizes: ['s', 'w', 't'], def: 'w', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ max: 4, style: 'list' }),
    props: (c, p, x) => ({ max: P.num(c, `${p}.max`, x.max, 4, 1, 6), style: P.oneOf(c, `${p}.style`, x.style, 'list', ['cards', 'list']) }),
  },
  // ---- Tiempo
  'weather.now': {
    cat: 'weather', sizes: ['xs', 's', 'm'], def: 's', cells: [2, 2, 12, 8], side: true, edition: 'all', bigType: true,
    defaults: () => ({ feelsLike: true, meta: true, indoor: false, place: null }),
    props: (c, p, x) => ({
      feelsLike: P.bool(c, `${p}.feelsLike`, x.feelsLike, true),
      meta: P.bool(c, `${p}.meta`, x.meta, true),
      indoor: P.bool(c, `${p}.indoor`, x.indoor, false),
      // air quality and pollen under the details, kept only when on
      ...(P.bool(c, `${p}.air`, x.air, false) ? { air: true } : {}),
      // a place of its own (#11): null = the screen's ("Igual que la pantalla")
      place: cleanPlace(c, `${p}.place`, x.place),
    }),
  },
  'weather.hourly': {
    cat: 'weather', sizes: ['w', 'l'], def: 'w', cells: [6, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ hours: 12, place: null }),
    props: (c, p, x) => ({ hours: P.oneOf(c, `${p}.hours`, x.hours, 12, [6, 12, 24]), place: cleanPlace(c, `${p}.place`, x.place) }),
  },
  'weather.forecast': {
    cat: 'weather', sizes: ['m', 'w', 't', 'l'], def: 'w', cells: [4, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ days: 5, layout: 'row', place: null }),
    props: (c, p, x) => ({
      days: P.num(c, `${p}.days`, x.days, 5, 3, 7),
      layout: P.oneOf(c, `${p}.layout`, x.layout, 'row', ['row', 'column']),
      place: cleanPlace(c, `${p}.place`, x.place),
    }),
  },
  // "Viento": the wind now and hour by hour for the next one to three days (strength, gusts, where it comes from),
  // coloured by strength; `alert` (km/h, 0 = off) marks the hours whose gusts reach it and names the first one on top.
  // A small box shows fewer hours (from "Ahora" and three more), not smaller ones.
  'weather.wind': {
    cat: 'weather', sizes: ['s', 'm', 't', 'w', 'l', 'xl', 'band'], def: 'l', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ hours: 48, unit: 'auto', alert: 50, now: true, place: null }),
    props: (c, p, x) => ({
      hours: P.oneOf(c, `${p}.hours`, x.hours, 48, WIND_HOUR_CHOICES),
      unit: P.oneOf(c, `${p}.unit`, x.unit, 'auto', WIND_UNITS),
      alert: P.oneOf(c, `${p}.alert`, x.alert, 50, WIND_ALERTS),
      now: P.bool(c, `${p}.now`, x.now, true),
      place: cleanPlace(c, `${p}.place`, x.place),
    }),
  },
  // "Tiempo en varias ciudades" (#11): 2 to 8 places, each with its icon, temperature, name and (optional) the day's
  // high and low, in a list or a grid; one forecast per place, shared with every other card and screen showing it
  'weather.cities': {
    cat: 'weather', sizes: ['s', 'm', 'w', 't'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ places: CITIES_DEFAULT.map((x) => ({ ...x })), highLow: true, layout: 'list' }),
    props: (c, p, x) => {
      let places = P.list(c, `${p}.places`, x.places, CITIES_MAX, (z, q) => cleanPlace(c, q, z)).filter(Boolean);
      if (!places.length) places = CITIES_DEFAULT.map((y) => ({ ...y }));
      return {
        places,
        highLow: P.bool(c, `${p}.highLow`, x.highLow, true),
        layout: P.oneOf(c, `${p}.layout`, x.layout, 'list', CITIES_LAYOUTS),
      };
    },
  },
  // "Luna": the phase drawn as the household sees it (the display works it out, core/moon.js), its name, how much is lit
  // and the next full and new moon. `south` is added by projectCanvas from the household's place.
  moon: {
    cat: 'weather', sizes: ['xs', 's', 'm', 'w', 't', 'l'], def: 's', cells: [2, 2, 8, 8], side: true, edition: 'all',
    defaults: () => ({ lit: true, next: true }),
    props: (c, p, x) => ({ lit: P.bool(c, `${p}.lit`, x.lit, true), next: P.bool(c, `${p}.next`, x.next, true) }),
  },
  // "Avisos del tiempo": the official warnings of the household's area (server/warnings.js), most serious first; none in
  // force: a line that says so, or no card at all
  'weather.alerts': {
    cat: 'weather', sizes: ['s', 'w', 'm', 't', 'l'], def: 'w', cells: [3, 2, 12, 8], side: true, edition: 'all', feature: 'weatherWarnings',
    defaults: () => ({ whenNone: 'text' }),
    props: (c, p, x) => ({ whenNone: P.oneOf(c, `${p}.whenNone`, x.whenNone, 'text', ['text', 'hide']) }),
  },
  // "Aire y polen": the air quality index now and the pollen in season (server/air.js)
  'weather.air': {
    cat: 'weather', sizes: ['s', 'w', 'm', 't', 'l'], def: 's', cells: [2, 2, 12, 8], side: true, edition: 'all', feature: 'airQuality',
    defaults: () => ({ index: 'auto', pollen: true, place: null }),
    props: (c, p, x) => ({
      index: P.oneOf(c, `${p}.index`, x.index, 'auto', AIR_INDEXES),
      pollen: P.bool(c, `${p}.pollen`, x.pollen, true),
      place: cleanPlace(c, `${p}.place`, x.place),
    }),
  },
  // ---- Contenido y fotos
  message: {
    cat: 'content', sizes: ['s', 'w', 'm', 'l'], def: 'w', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ align: 'center' }),
    props: (c, p, x) => ({ align: P.oneOf(c, `${p}.align`, x.align, 'center', ['left', 'center']) }),
  },
  // each card picks its lists, its title, its icon and which tasks (#15, todoCore.js), so a screen may show "Shopping"
  // and "Chores" side by side
  todo: {
    cat: 'content', sizes: ['s', 't', 'm'], def: 't', cells: [3, 2, 8, 8], side: true, edition: 'all', perScreen: 4,
    defaults: () => ({ maxRows: 6, showDone: true, ...defaultTodoView() }),
    props: (c, p, x, refs) => ({
      maxRows: P.num(c, `${p}.maxRows`, x.maxRows, 6, 1, 12),
      showDone: P.bool(c, `${p}.showDone`, x.showDone, true),
      ...sanitizeTodoView(x, (path, m) => c.err(path, m), p, refs?.todoListIds ?? null),
    }),
  },
  news: {
    cat: 'content', sizes: ['w', 'm', 'l'], def: 'w', cells: [4, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ rotateSec: 15 }),
    props: (c, p, x) => ({ rotateSec: P.num(c, `${p}.rotateSec`, x.rotateSec, 15, 5, 60) }),
  },
  photo: {
    cat: 'content', sizes: ['s', 'm', 't', 'l', 'xl'], def: 'm', cells: [2, 2, 12, 8], side: true, edition: 'all', perScreen: 2,
    // always under the other cards (#36, isBehind): in the main area it takes no cells of the grid, so they can be
    // placed over it; in the sidebar it fills the whole bar behind its cards (sideBackdropId). The old `behind` switch
    // is read and dropped. intervalSec: 10 s to a day, the steps of the screen's Fondo (#41). dim: how much the photo
    // is darkened (0 to 0.6), so the cards over it read well; edge: square corners, and out to the edges of the
    // screen on the sides where it touches them. photoSource: its own photos (core/photoSource.js), kept only when set
    // (absent: the screen's Fondo, the look it always had)
    defaults: () => ({ intervalSec: 60, fit: 'cover', caption: false, dim: 0, edge: false }),
    props: (c, p, x, refs, opts) => {
      const out = {
        intervalSec: P.num(c, `${p}.intervalSec`, x.intervalSec, 60, 10, 86400),
        fit: P.oneOf(c, `${p}.fit`, x.fit, 'cover', ['cover', 'contain']),
        caption: P.bool(c, `${p}.caption`, x.caption, false),
        dim: Math.round(P.num(c, `${p}.dim`, x.dim, 0, 0, 0.6, false) * 100) / 100,
        edge: P.bool(c, `${p}.edge`, x.edge, false),
      };
      const ps = photoSourceOf(c, `${p}.photoSource`, x.photoSource, refs, opts);
      if (ps) out.photoSource = ps;
      return out;
    },
  },
  // "Vídeo" (self-hosted only): the videos of the library or of Immich albums, one after another, inside the card
  // (core/videoCore.js; GET /api/display/videos?item=). Muted unless `sound`.
  video: {
    cat: 'content', sizes: ['s', 'm', 'w', 't', 'l', 'xl', 'full'], def: 'l', cells: [2, 2, 12, 8], side: true, edition: 'local', feature: 'videos', perScreen: 4,
    defaults: () => structuredClone({ ...VIDEO_DEFAULTS, files: [], immichAlbumIds: [] }),
    props: (c, p, x, _refs, opts) => sanitizeVideoSettings(x, { err: (q, m) => c.err(q, m), path: p, immichAvailable: opts?.immichAvailable !== false }),
  },
  widget: {
    cat: 'content', sizes: ['s', 'm', 't', 'l', 'xl', 'full'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ widgetId: '', chartStyle: 'below' }),
    // a deleted widget drops the item quietly (sanitizeCanvas), as the screen placements do. chartStyle: the chart of
    // the electricity prices drawn in it (CHART_STYLES; the other widgets have none)
    props: (c, p, x) => ({ widgetId: typeof x.widgetId === 'string' ? x.widgetId : '', chartStyle: P.oneOf(c, `${p}.chartStyle`, x.chartStyle, 'below', CHART_STYLES) }),
  },
  value: {
    cat: 'content', sizes: ['xs', 's', 'w'], def: 's', cells: [2, 2, 8, 6], side: true, edition: 'all', bigType: true, private: true, feature: 'valueHooks',
    defaults: () => ({ key: '', label: '', unit: '', decimals: 1, icon: '', staleAfterMin: 60 }),
    props: (c, p, x) => {
      let key = P.str(c, `${p}.key`, x.key, '', 40).trim();
      if (key && !VALUE_KEY_RE.test(key)) {
        c.err(`${p}.key`, 'invalid key (a-z, 0-9, _ . -)');
        key = '';
      }
      return {
        key,
        label: P.str(c, `${p}.label`, x.label, '', 40),
        unit: P.str(c, `${p}.unit`, x.unit, '', 12),
        decimals: P.num(c, `${p}.decimals`, x.decimals, 1, 0, 3),
        icon: P.str(c, `${p}.icon`, x.icon, '', 8),
        staleAfterMin: P.num(c, `${p}.staleAfterMin`, x.staleAfterMin, 60, 0, 1440),
      };
    },
  },
  // "Wifi de invitados": the network's name and the QR a phone joins with (core/wifiCore.js). The password is a secret
  // apart from the config, tied to the name; a screen gets the picture of the code from GET /api/display/house.
  // guestsOnly: only while the screen's privacy mode is on, so it is never a `private` kind.
  wifi: {
    cat: 'content', sizes: ['xs', 's', 'm', 'w', 't', 'l'], def: 's', cells: [2, 2, 8, 8], side: true, edition: 'all', feature: 'guestWifi', perScreen: 4,
    defaults: () => ({ ssid: '', security: 'wpa', hidden: false, showPassword: false, guestsOnly: false }),
    props: (c, p, x) => {
      const raw = P.str(c, `${p}.ssid`, x.ssid, '', 64);
      const ssid = cleanSsid(raw);
      if (raw.trim() && !ssid) c.err(`${p}.ssid`, `too long (max ${SSID_MAX_BYTES} bytes)`);
      return {
        ssid,
        security: P.oneOf(c, `${p}.security`, x.security, 'wpa', WIFI_SECURITY),
        hidden: P.bool(c, `${p}.hidden`, x.hidden, false),
        showPassword: P.bool(c, `${p}.showPassword`, x.showPassword, false),
        guestsOnly: P.bool(c, `${p}.guestsOnly`, x.guestsOnly, false),
      };
    },
  },
  // "Nota": one of the household's notes (core/notesCore.js): a text and what somebody drew on it, the same on every
  // screen with that note. It opens large for a finger where the screen allows touch (canvas.touch).
  note: {
    cat: 'content', sizes: ['s', 'm', 'w', 't', 'l', 'xl', 'full'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', feature: 'notes', private: true, perScreen: 6,
    defaults: () => ({ note: '', align: 'left', paper: 'none' }),
    props: (c, p, x) => {
      let note = P.str(c, `${p}.note`, x.note, '', 40).trim();
      if (note && !NOTE_ID_RE.test(note)) {
        c.err(`${p}.note`, 'invalid note id');
        note = '';
      }
      return { note, align: P.oneOf(c, `${p}.align`, x.align, 'left', ['left', 'center']), paper: P.oneOf(c, `${p}.paper`, x.paper, 'none', NOTE_PAPERS) };
    },
  },
  // "Sección": a title (and an emoji) on a thin band that groups the cards around it, like Home Assistant's headings
  heading: {
    cat: 'content', sizes: ['s', 'w', 'band'], def: 'w', cells: [2, 1, 12, 4], side: true, edition: 'all', defStyle: { surface: 'none' },
    defaults: () => ({ title: '', icon: '', align: 'left', line: true }),
    props: (c, p, x) => ({
      title: P.str(c, `${p}.title`, x.title, '', 40),
      icon: P.str(c, `${p}.icon`, x.icon, '', 8),
      align: P.oneOf(c, `${p}.align`, x.align, 'left', ['left', 'center']),
      line: P.bool(c, `${p}.line`, x.line, true),
    }),
  },
  spacer: {
    cat: 'content', sizes: ['xs', 's', 'm', 'w', 't', 'l'], def: 's', cells: [1, 1, 12, 8], side: true, edition: 'all',
    defaults: () => ({}),
    props: () => ({}),
  },
  // ---- Navegación (touch screens: go to another screen, pause the carousel, see where it is; display: widgets/canvas/nav.ts)
  'nav.button': {
    cat: 'nav', sizes: ['row', 'xs', 's', 'w', 'm'], def: 's', cells: [1, 1, 6, 3], side: true, edition: 'all', nav: true, taps: true,
    defaults: () => ({ target: '', label: '', icon: '', show: 'both', returnMin: NAV_RETURN_DEFAULT }),
    props: (c, p, x, refs) => ({
      target: navTargetOf(c, `${p}.target`, x.target, refs.screenIds ?? null),
      label: P.str(c, `${p}.label`, x.label, '', 40),
      icon: navIconOf(c, `${p}.icon`, x.icon),
      show: P.oneOf(c, `${p}.show`, x.show, 'both', NAV_SHOW),
      returnMin: P.num(c, `${p}.returnMin`, x.returnMin, NAV_RETURN_DEFAULT, 0, NAV_RETURN_MAX),
    }),
  },
  'nav.pause': {
    cat: 'nav', sizes: ['row', 'xs', 's', 'w'], def: 'xs', cells: [1, 1, 6, 2], side: true, edition: 'all', nav: true, taps: true,
    defaults: () => ({ label: '', icon: '', show: 'both', returnMin: NAV_RETURN_DEFAULT }),
    props: (c, p, x) => ({
      label: P.str(c, `${p}.label`, x.label, '', 40),
      icon: navIconOf(c, `${p}.icon`, x.icon),
      show: P.oneOf(c, `${p}.show`, x.show, 'both', NAV_SHOW),
      returnMin: P.num(c, `${p}.returnMin`, x.returnMin, NAV_RETURN_DEFAULT, 0, NAV_RETURN_MAX),
    }),
  },
  // "Salir del kiosko" closes the kiosk browser and "Apagar" powers off the computer that runs Marco (routes/power.js:
  // only from a browser on that computer, a second tap confirms). Self-hosted only: Marco Cloud has no device.
  'nav.kiosk': {
    cat: 'nav', sizes: ['row', 'xs', 's', 'w'], def: 'xs', cells: [1, 1, 6, 2], side: true, edition: 'local', feature: 'kioskPower', nav: true, taps: true, perScreen: 1,
    defaults: () => ({ label: '', icon: '', show: 'both' }),
    props: (c, p, x) => ({
      label: P.str(c, `${p}.label`, x.label, '', 40),
      icon: navIconOf(c, `${p}.icon`, x.icon),
      show: P.oneOf(c, `${p}.show`, x.show, 'both', NAV_SHOW),
    }),
  },
  'nav.poweroff': {
    cat: 'nav', sizes: ['row', 'xs', 's', 'w'], def: 'xs', cells: [1, 1, 6, 2], side: true, edition: 'local', feature: 'kioskPower', nav: true, taps: true, perScreen: 1,
    defaults: () => ({ label: '', icon: '', show: 'both' }),
    props: (c, p, x) => ({
      label: P.str(c, `${p}.label`, x.label, '', 40),
      icon: navIconOf(c, `${p}.icon`, x.icon),
      show: P.oneOf(c, `${p}.show`, x.show, 'both', NAV_SHOW),
    }),
  },
  'nav.progress': {
    cat: 'nav', sizes: ['row', 's', 'w', 'band'], def: 'w', cells: [2, 1, 12, 2], side: true, edition: 'all', nav: true, defStyle: { surface: 'none' },
    defaults: () => ({ style: 'dots', name: true, time: true }),
    props: (c, p, x) => ({
      style: P.oneOf(c, `${p}.style`, x.style, 'dots', ['dots', 'bar']),
      name: P.bool(c, `${p}.name`, x.name, true),
      time: P.bool(c, `${p}.time`, x.time, true),
    }),
  },
  // kitchen timers (server/timers.js): the ones running and, with the screen's touch on, buttons to start one
  timers: {
    cat: 'time', sizes: ['row', 's', 'w', 'm', 't', 'l'], def: 'm', cells: [2, 1, 12, 8], side: true, edition: 'all',
    defaults: () => ({ presets: true }),
    props: (c, p, x) => ({ presets: P.bool(c, `${p}.presets`, x.presets, true) }),
  },
  // ---- Familia y hogar (the family data the display already gets: GET /api/display/family)
  'family.members': {
    cat: 'family', sizes: ['s', 'm', 'w', 'l'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ memberIds: null, showPoints: true }),
    props: (c, p, x, refs) => ({ memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12), showPoints: P.bool(c, `${p}.showPoints`, x.showPoints, true) }),
  },
  'family.routines': {
    cat: 'family', sizes: ['m', 't', 'l', 'xl', 'full'], def: 't', cells: [3, 3, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ memberId: null, showDone: true }),
    props: (c, p, x, refs) => {
      const m = typeof x.memberId === 'string' && (!refs.memberIds || refs.memberIds.has(x.memberId)) ? x.memberId : null;
      return { memberId: m, showDone: P.bool(c, `${p}.showDone`, x.showDone, true) };
    },
  },
  'family.points': {
    cat: 'family', sizes: ['s', 'm', 't'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ memberIds: null }),
    props: (c, p, x, refs) => ({ memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12) }),
  },
  // "Paga" (core/moneyCore.js, config.family.money): what each kid has and their next allowance; `showLast`: also what
  // came in and went out last
  'family.money': {
    cat: 'family', sizes: ['s', 'm', 'w', 't'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ memberIds: null, showNext: true, showLast: false }),
    props: (c, p, x, refs) => ({
      // a card for somebody who left the family shows nobody: never the money of the others
      memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12) ?? (Array.isArray(x.memberIds) ? [] : null),
      showNext: P.bool(c, `${p}.showNext`, x.showNext, true),
      showLast: P.bool(c, `${p}.showLast`, x.showLast, false),
    }),
  },
  'family.rewards': {
    cat: 'family', sizes: ['s', 'm', 'w'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ max: 3 }),
    // show 'all' (#53): every reward once, with a bar per kid; stored only then ('next': each kid's next one)
    props: (c, p, x) => ({
      max: P.num(c, `${p}.max`, x.max, 3, 1, 6),
      ...(P.oneOf(c, `${p}.show`, x.show, 'next', ['next', 'all']) === 'all' ? { show: 'all' } : {}),
    }),
  },
  'family.chores': {
    cat: 'family', sizes: ['s', 't', 'm', 'l'], def: 't', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ memberIds: null, showDone: true }),
    props: (c, p, x, refs) => ({ memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12), showDone: P.bool(c, `${p}.showDone`, x.showDone, true) }),
  },
  // up for grabs (#53): only the chores anyone may do, a card of their own
  'family.grabs': {
    cat: 'family', sizes: ['s', 't', 'm', 'l'], def: 't', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({ memberIds: null, showDone: true }),
    props: (c, p, x, refs) => ({ memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12), showDone: P.bool(c, `${p}.showDone`, x.showDone, true) }),
  },
  // "Turnos": who works when (core/shiftsCore.js, config.family.shifts): this week, the next days, or who is home tonight
  'family.shifts': {
    cat: 'family', sizes: ['s', 'm', 'w', 't', 'l', 'xl', 'band'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', feature: 'shifts', family: true, private: true,
    defaults: () => ({ memberIds: null, view: 'week', hours: true }),
    props: (c, p, x, refs) => ({
      memberIds: P.ids(c, `${p}.memberIds`, x.memberIds, refs.memberIds ?? null, 12),
      view: P.oneOf(c, `${p}.view`, x.view, 'week', SHIFT_VIEWS),
      hours: P.bool(c, `${p}.hours`, x.hours, true),
    }),
  },
  // "Horario del cole" (core/timetableCore.js, config.family.timetable): today's lessons of a child, or the week, and
  // what to bring tomorrow from the evening on
  'family.timetable': {
    cat: 'family', sizes: ['s', 'm', 'w', 't', 'l', 'xl', 'full'], def: 't', cells: [3, 2, 12, 8], side: true, edition: 'all', feature: 'timetable', family: true, private: true,
    defaults: () => ({ memberId: null, view: 'today', bring: true }),
    props: (c, p, x, refs) => ({
      memberId: typeof x.memberId === 'string' && (!refs.memberIds || refs.memberIds.has(x.memberId)) ? x.memberId : null,
      view: P.oneOf(c, `${p}.view`, x.view, 'today', TIMETABLE_VIEWS),
      bring: P.bool(c, `${p}.bring`, x.bring, true),
    }),
  },
  // "Basura y reciclaje" (core/binsCore.js, config.bins): the next bins large, then the following ones
  bins: {
    cat: 'family', sizes: ['xs', 's', 'm', 'w', 't', 'l'], def: 's', cells: [2, 2, 12, 8], side: true, edition: 'all', feature: 'bins',
    defaults: () => ({ max: 4 }),
    props: (c, p, x) => ({ max: P.num(c, `${p}.max`, x.max, 4, 1, 8) }),
  },
  'meals.today': {
    cat: 'family', sizes: ['s', 'w', 'm'], def: 'w', cells: [3, 2, 12, 8], side: true, edition: 'all', family: true,
    defaults: () => ({}),
    props: () => ({}),
  },
  'meals.week': {
    cat: 'family', sizes: ['w', 'l', 'xl', 'band', 'full'], def: 'l', cells: [3, 2, 12, 8], side: false, edition: 'all', family: true,
    defaults: () => ({ days: 7 }),
    props: (c, p, x) => ({ days: P.num(c, `${p}.days`, x.days, 7, 3, 7) }),
  },
  birthdays: {
    cat: 'family', sizes: ['s', 'm', 't', 'w'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({ max: 5 }),
    props: (c, p, x) => ({ max: P.num(c, `${p}.max`, x.max, 5, 1, 8) }),
  },
  highlights: {
    cat: 'family', sizes: ['s', 'w', 'band'], def: 'w', cells: [3, 2, 12, 4], side: true, edition: 'all', events: true,
    defaults: () => ({}),
    props: () => ({}),
  },
  announcement: {
    cat: 'family', sizes: ['w', 'band', 'l'], def: 'w', cells: [4, 2, 12, 8], side: true, edition: 'all',
    defaults: () => ({}),
    props: () => ({}),
  },
  // ---- Datos (numbers from public sources, fetched and cached by the server: core/dataCore.js, GET /api/display/data)
  market: {
    cat: 'data', sizes: ['xs', 's', 'w', 'm', 't', 'l'], def: 's', cells: [2, 2, 8, 8], side: true, edition: 'all', private: true, perScreen: 6,
    defaults: () => ({ coins: [{ id: 'bitcoin', sym: 'BTC', name: 'Bitcoin', currency: 'eur' }], layout: 'list', range: '7d', chart: 'area', chartStyle: 'below' }),
    props: (c, p, x) => {
      const seen = new Set();
      const coins = P.list(c, `${p}.coins`, x.coins, DATA_LIMITS.coins, (o, q) => {
        const id = P.str(c, `${q}.id`, o.id, '', 64).trim();
        if (!COIN_ID_RE.test(id)) {
          c.err(`${q}.id`, 'invalid coin id');
          return null;
        }
        const currency = P.oneOf(c, `${q}.currency`, o.currency, 'eur', MARKET_CURRENCIES);
        if (seen.has(`${id}|${currency}`)) return null;
        seen.add(`${id}|${currency}`);
        return { id, sym: P.str(c, `${q}.sym`, o.sym, '', 12).trim().toUpperCase(), name: P.str(c, `${q}.name`, o.name, '', 40).trim(), currency };
      });
      return {
        coins,
        layout: P.oneOf(c, `${p}.layout`, x.layout, 'list', ['list', 'big']),
        range: P.oneOf(c, `${p}.range`, x.range, '7d', MARKET_RANGES),
        chart: P.oneOf(c, `${p}.chart`, x.chart, 'area', ['area', 'line', 'none']),
        chartStyle: P.oneOf(c, `${p}.chartStyle`, x.chartStyle, 'below', CHART_STYLES),
      };
    },
  },
  sports: {
    cat: 'data', sizes: ['s', 'w', 'm', 't', 'l', 'xl'], def: 'm', cells: [3, 2, 12, 8], side: true, edition: 'all', private: true, perScreen: 4,
    defaults: () => ({ follow: [{ type: 'league', league: 'uefa.champions', name: '' }], show: 'auto', max: 4, crests: true, updated: true }),
    props: (c, p, x) => {
      const seen = new Set();
      const follow = P.list(c, `${p}.follow`, x.follow, DATA_LIMITS.follow, (o, q) => {
        const league = P.oneOf(c, `${q}.league`, o.league, null, SPORTS_LEAGUE_IDS);
        if (!league) {
          if (o.league === undefined || o.league === null) c.err(`${q}.league`, 'missing competition');
          return null;
        }
        const type = P.oneOf(c, `${q}.type`, o.type, 'league', ['team', 'league']);
        const team = type === 'team' ? String(o.team ?? '') : '';
        if (type === 'team' && !TEAM_ID_RE.test(team)) {
          c.err(`${q}.team`, 'invalid team id');
          return null;
        }
        const k = `${league}|${team}`;
        if (seen.has(k)) return null;
        seen.add(k);
        return { type, league, ...(type === 'team' ? { team } : {}), name: P.str(c, `${q}.name`, o.name, '', 40).trim() };
      });
      return {
        follow,
        show: P.oneOf(c, `${p}.show`, x.show, 'auto', ['auto', 'next', 'last']),
        max: P.num(c, `${p}.max`, x.max, 4, 1, DATA_LIMITS.games),
        crests: P.bool(c, `${p}.crests`, x.crests, true),
        // the "Actualizado hace…" line when the results are late (#22): off for a cleaner card
        updated: P.bool(c, `${p}.updated`, x.updated, true),
      };
    },
  },
  stocks: {
    cat: 'data', sizes: ['xs', 's', 'w', 'm', 't', 'l', 'band'], def: 'w', cells: [2, 2, 12, 6], side: true, edition: 'all', private: true, perScreen: 4,
    defaults: () => ({ symbols: [{ sym: 'AAPL', name: 'Apple' }, { sym: 'MSFT', name: 'Microsoft' }, { sym: 'SPY', name: 'S&P 500' }], layout: 'ticker', sparkline: false, chartStyle: 'below', currency: '', label: 'both' }),
    props: (c, p, x) => {
      const seen = new Set();
      const symbols = P.list(c, `${p}.symbols`, x.symbols, DATA_LIMITS.symbols, (o, q) => {
        const sym = P.str(c, `${q}.sym`, o.sym, '', 24).trim().toUpperCase();
        if (!STOCK_SYMBOL_RE.test(sym)) {
          c.err(`${q}.sym`, 'invalid symbol');
          return null;
        }
        if (seen.has(sym)) return null;
        seen.add(sym);
        return { sym, name: P.str(c, `${q}.name`, o.name, '', 40).trim() };
      });
      return {
        symbols,
        // 'big': one quote large with its curve, each in turn, as a Cripto card's "Una en grande"
        layout: P.oneOf(c, `${p}.layout`, x.layout, 'ticker', ['ticker', 'list', 'big']),
        sparkline: P.bool(c, `${p}.sparkline`, x.sparkline, false),
        chartStyle: P.oneOf(c, `${p}.chartStyle`, x.chartStyle, 'below', CHART_STYLES),
        // the prices in a currency ('' = the number alone, as before): Finnhub's are in dollars, any other is
        // worked out with the ECB rate of the day (dataCore stocksData)
        currency: P.oneOf(c, `${p}.currency`, x.currency, '', ['', ...FX_CURRENCIES]),
        // what says which quote it is: the symbol and the owner's name, or only one of them
        label: P.oneOf(c, `${p}.label`, x.label, 'both', ['both', 'name', 'sym']),
      };
    },
  },
  currency: {
    cat: 'data', sizes: ['xs', 's', 'w', 'm', 't', 'l'], def: 's', cells: [2, 2, 8, 8], side: true, edition: 'all', private: true, perScreen: 6,
    defaults: () => ({ pairs: [{ base: 'EUR', quote: 'USD' }], layout: 'list', range: '30d', chart: 'area', chartStyle: 'below' }),
    props: (c, p, x) => currencyProps(c, p, x),
  },
  // ---- Trayectos: live travel times of the card's own routes, asked of Google by the server with the owner's own key
  // (server/commute.js here, Marco Cloud its own; GET /api/display/commute?item=), where the 'commute' feature is on. The display gets the route ids, names and
  // modes and how to draw them, never the addresses or the schedules (projectCanvas). Routes as the commute widget's
  // (core/commuteCore.js sanitizeCommuteOptions), saved before they are written ('draft'): such a route is not asked.
  commute: {
    cat: 'data', sizes: ['xs', 's', 'w', 'm', 't', 'l', 'band'], def: 'w', cells: [2, 2, 12, 6], side: true, edition: 'all', feature: 'commute', private: true, perScreen: 4,
    defaults: () => ({ look: 'auto', units: 'auto', refreshMin: 10, showArrival: true, showRouteSummary: true, routes: [] }),
    props: (c, p, x) => ({
      look: P.oneOf(c, `${p}.look`, x.look, 'auto', COMMUTE_LOOKS),
      ...sanitizeCommuteOptions(x, (q, m) => c.err(q, m), p, { draft: true }),
    }),
  },
  // ---- Sonando ahora (issue #18): what a linked account plays, read by the server (core/nowPlayingCore.js). The
  // card names the account by its opaque id ('' = not chosen yet); no token, email or address ever reaches a display.
  nowplaying: {
    cat: 'content', sizes: ['s', 'w', 'm', 't', 'l'], def: 'w', cells: [3, 2, 8, 8], side: true, edition: 'all', private: true, perScreen: 6, feature: 'spotify',
    defaults: () => ({ account: '', art: true, progress: true }),
    props: (c, p, x) => ({
      account: nowPlayingAccountOf(c, `${p}.account`, x.account),
      art: P.bool(c, `${p}.art`, x.art, true),
      progress: P.bool(c, `${p}.progress`, x.progress, true),
    }),
  },
  // ---- Casa (Home Assistant, self-hosted only)
  'ha.tile': haKind(['row', 'xs', 's', 'w', 'm'], 'xs', [2, 1, 6, 4], 'tile', {
    controls: true, one: true, state: true,
    extra: (c, p, x) => {
      // the row under the card: null = what suits the entity (haCore tileFeatures), else the owner's list
      let features = null;
      if (Array.isArray(x.features)) features = [...new Set(x.features.filter((f) => TILE_FEATURES.includes(f)))].slice(0, 3);
      else if (x.features !== undefined && x.features !== null) c.err(`${p}.features`, 'expected array');
      const [lo, hi] = rangeOf(c, p, x.gaugeMin, x.gaugeMax, 'gaugeMin', 'gaugeMax');
      // a second sensor shown after the first on the state line (#28: "74.0 °F / 46.3 %"); read only, never a control
      const entity2 = P.entity(c, `${p}.entity2`, x.entity2, TILE_SECOND_DOMAINS);
      return { entity2, features, gaugeMin: lo, gaugeMax: hi, ...stateColorsOf(c, p, x), ...stateWordsOf(c, p, x) };
    },
  }),
  'ha.light': haKind(['row', 'xs', 's', 'sq', 'm', 't'], 's', [2, 1, 6, 4], 'light', {
    controls: true, one: true, state: true,
    // row: what goes under it from the small size up (auto: the colours when the light has them, else nothing; the
    // icon switches it on and off). brightness / colorTemp: what a touch screen may change (kept from before)
    extra: (c, p, x) => ({
      row: P.oneOf(c, `${p}.row`, x.row, 'auto', ['auto', 'color', 'brightness', 'none']),
      brightness: P.bool(c, `${p}.brightness`, x.brightness, true), colorTemp: P.bool(c, `${p}.colorTemp`, x.colorTemp, true),
    }),
  }),
  'ha.switch': haKind(['row', 'xs', 's'], 'xs', [2, 1, 6, 4], 'switch', { controls: true, one: true, state: true, extra: (c, p, x) => ({ ...stateColorsOf(c, p, x), ...stateWordsOf(c, p, x) }) }),
  'ha.climate': haKind(['row', 'xs', 's', 'w', 'm', 't'], 'm', [2, 1, 6, 5], 'climate', {
    controls: true, one: true, bigType: true, state: true,
    // a new card shows a short set of modes (null: off and the two the entity has that people use most), no fan
    // modes and no humidity; a saved card keeps what it had
    extra: (c, p, x) => ({
      modes: Array.isArray(x.modes) ? [...new Set(x.modes.filter((m) => HVAC_MODES.includes(m)))] : null,
      fan: P.bool(c, `${p}.fan`, x.fan, false),
      humidity: P.bool(c, `${p}.humidity`, x.humidity, false),
    }),
  }),
  'ha.cover': haKind(['xs', 's', 'm'], 's', [2, 2, 6, 3], 'cover', { controls: true, one: true, state: true }),
  'ha.sensor': haKind(['row', 'xs', 's', 'w'], 'xs', [2, 1, 8, 4], 'sensor', {
    one: true, bigType: true,
    extra: (c, p, x) => {
      return {
        decimals: P.num(c, `${p}.decimals`, x.decimals, 1, 0, 3),
        sparkline: P.bool(c, `${p}.sparkline`, x.sparkline, false),
        // the curve fills the card behind the value, as it always did; 'below': in a band under the value
        chartStyle: P.oneOf(c, `${p}.chartStyle`, x.chartStyle, 'background', CHART_STYLES),
        thresholds: thresholdsOf(c, `${p}.thresholds`, x.thresholds),
        invert: P.bool(c, `${p}.invert`, x.invert, false),
        // a binary sensor (a door, a window): its colour and its words open and closed
        ...stateColorsOf(c, p, x),
        ...stateWordsOf(c, p, x),
      };
    },
  }),
  'ha.gauge': haKind(['xs', 's', 'w', 'm'], 's', [2, 2, 8, 6], 'gauge', {
    one: true, bigType: true,
    extra: (c, p, x) => {
      const [lo, hi] = rangeOf(c, p, x.min, x.max, 'min', 'max');
      return {
        min: lo, max: hi,
        decimals: P.num(c, `${p}.decimals`, x.decimals, 1, 0, 3),
        thresholds: thresholdsOf(c, `${p}.thresholds`, x.thresholds),
        invert: P.bool(c, `${p}.invert`, x.invert, false),
        // a second sensor after the number (#28: the charge and the range left), read only like an Entidad's
        entity2: P.entity(c, `${p}.entity2`, x.entity2, TILE_SECOND_DOMAINS),
      };
    },
  }),
  'ha.statistic': haKind(['xs', 's', 'w'], 's', [2, 2, 8, 6], 'statistic', {
    one: true, bigType: true, perScreen: 8,
    extra: (c, p, x) => ({
      stat: P.oneOf(c, `${p}.stat`, x.stat, 'change', STAT_TYPES),
      period: P.oneOf(c, `${p}.period`, x.period, 'today', STAT_PERIODS),
      decimals: P.num(c, `${p}.decimals`, x.decimals, 1, 0, 3),
    }),
  }),
  'ha.room': {
    cat: 'home', sizes: ['m', 't', 'l'], def: 'm', cells: [3, 3, 8, 8], side: true, edition: 'local', feature: 'haWidgets', controls: true, private: true,
    ha: { domains: DOMAINS.tile, max: 6 },
    defaults: () => ({ title: '', rows: [] }),
    props: (c, p, x) => ({
      title: P.str(c, `${p}.title`, x.title, '', 40),
      rows: P.list(c, `${p}.rows`, x.rows, 6, (r, q) => ({ entity: P.entity(c, `${q}.entity`, r.entity, DOMAINS.tile), name: P.str(c, `${q}.name`, r.name, '', 40), icon: haIconOf(c, `${q}.icon`, r.icon), interactive: P.bool(c, `${q}.interactive`, r.interactive, true), ...stateWordsOf(c, q, r) })),
    }),
  },
  'ha.chart': {
    cat: 'home', sizes: ['w', 'm', 'l', 'xl'], def: 'm', cells: [4, 2, 12, 8], side: true, edition: 'local', feature: 'haWidgets', perScreen: 4, private: true,
    ha: { domains: DOMAINS.chart, max: 4 },
    defaults: () => ({ series: [], period: '24h', type: 'line', chartStyle: 'below' }),
    props: (c, p, x) => ({
      series: P.list(c, `${p}.series`, x.series, 4, (s, q) => ({ entity: P.entity(c, `${q}.entity`, s.entity, DOMAINS.chart), label: P.str(c, `${q}.label`, s.label, '', 40), color: P.color(c, `${q}.color`, s.color) })),
      period: P.oneOf(c, `${p}.period`, x.period, '24h', ['1h', '6h', '24h', '7d']),
      type: P.oneOf(c, `${p}.type`, x.type, 'line', ['line', 'area', 'bar']),
      chartStyle: P.oneOf(c, `${p}.chartStyle`, x.chartStyle, 'below', CHART_STYLES),
    }),
  },
  'ha.camera': {
    cat: 'home', sizes: ['s', 'm', 'l', 'xl', 'full'], def: 'l', cells: [2, 2, 12, 8], side: false, edition: 'local', feature: 'cameraWidgets', perScreen: 4, private: true,
    ha: { domains: DOMAINS.camera, max: 2 },
    defaults: () => ({ entity: '', mode: 'snapshot', everySec: 5, fit: 'cover', label: true, showWhen: null }),
    props: (c, p, x, refs, opts) => {
      // a Marco camera (#57, core/cameraCore.js: config.cameras) or a Home Assistant one; a deleted camera is none
      let camera = typeof x.camera === 'string' && CAMERA_ID_RE.test(x.camera) ? x.camera : '';
      if (x.camera !== undefined && x.camera !== null && x.camera !== '' && !camera) c.err(`${p}.camera`, 'invalid camera id');
      const cam = camera && refs?.cameras instanceof Map ? refs.cameras.get(camera) ?? null : null;
      if (camera && refs?.cameras instanceof Map && !cam) camera = '';
      let mode = P.oneOf(c, `${p}.mode`, x.mode, 'snapshot', ['snapshot', 'live']);
      if (mode === 'live' && opts.cameraLive === false) mode = 'snapshot';
      // a camera that only gives still pictures has no live picture
      if (mode === 'live' && cam && !cameraHasLive(cam)) mode = 'snapshot';
      const sw = x.showWhen ? P.entity(c, `${p}.showWhen`, x.showWhen, ['binary_sensor']) : '';
      // with a Marco camera there is no entity; a server without Home Assistant cameras (Marco Cloud) keeps none
      let entity = camera ? '' : P.entity(c, `${p}.entity`, x.entity, DOMAINS.camera);
      if (entity && opts.haCameras === false) {
        c.err(`${p}.entity`, 'not available on this server');
        entity = '';
      }
      return {
        entity,
        // kept only when set, so the cards of Home Assistant cameras stay as they were
        ...(camera ? { camera } : {}),
        mode,
        everySec: P.num(c, `${p}.everySec`, x.everySec, 5, 2, 60),
        fit: P.oneOf(c, `${p}.fit`, x.fit, 'cover', ['cover', 'contain']),
        label: P.bool(c, `${p}.label`, x.label, true),
        showWhen: sw || null,
      };
    },
  },
  'ha.media': haKind(['s', 'w', 'm'], 'w', [3, 2, 8, 8], 'media', { controls: true, one: true, state: true }),
  'ha.scene': {
    cat: 'home', sizes: ['xs', 's', 'w'], def: 's', cells: [2, 2, 12, 6], side: true, edition: 'local', feature: 'haWidgets', controls: true, private: true,
    ha: { domains: DOMAINS.scene, max: 6 },
    defaults: () => ({ buttons: [] }),
    props: (c, p, x) => ({
      buttons: P.list(c, `${p}.buttons`, x.buttons, 6, (b, q) => ({ entity: P.entity(c, `${q}.entity`, b.entity, DOMAINS.scene), label: P.str(c, `${q}.label`, b.label, '', 40), icon: P.str(c, `${q}.icon`, b.icon, '', 8) })),
    }),
  },
  // "Rotativa": one slot that shows its cards one after another (a card carousel, no touch needed; on a touch screen
  // it can also be swiped, #59). Each card is a
  // kind of its own with its own props (ROTATOR_KINDS); sanitizeCanvas gives them ids and counts them like items.
  rotator: {
    cat: 'content', sizes: ['xs', 's', 'm', 'w', 't', 'l', 'xl'], def: 'w', cells: [2, 2, 12, 8], side: true, edition: 'all', perScreen: 8,
    defaults: () => ({
      cards: [
        // ids: given by the editor (and by sanitizeCanvas to a card with none)
        { id: '', kind: 'weather.forecast', props: CANVAS_KINDS['weather.forecast'].defaults() },
        { id: '', kind: 'weather.hourly', props: CANVAS_KINDS['weather.hourly'].defaults() },
      ],
      everySec: ROTATOR_EVERY_DEFAULT,
      dots: true,
      transition: 'fade',
    }),
    props: (c, p, x, refs, opts) => ({
      cards: rotatorCards(c, `${p}.cards`, x.cards, refs, opts),
      everySec: P.num(c, `${p}.everySec`, x.everySec, ROTATOR_EVERY_DEFAULT, ROTATOR_EVERY_MIN, ROTATOR_EVERY_MAX),
      dots: P.bool(c, `${p}.dots`, x.dots, true),
      transition: P.oneOf(c, `${p}.transition`, x.transition, 'fade', ROTATOR_TRANSITIONS),
      // (#59) "Cambiar solo al deslizar": no timer on a touch screen (absent: off; the display keeps the timer
      // where the screen has no touch)
      ...(P.bool(c, `${p}.swipeOnly`, x.swipeOnly, false) ? { swipeOnly: true } : {}),
    }),
  },
  // ---- Avanzado
  html: {
    cat: 'adv', sizes: SIZES_BUT_BAND, def: 'm', cells: [2, 2, 12, 8], side: true, edition: 'local', feature: 'customWidgets', perScreen: 3, private: true,
    defaults: () => ({ html: '', css: '', bind: [], refreshSec: 60 }),
    props: (c, p, x) => {
      const css = P.str(c, `${p}.css`, x.css, '', 8000);
      const html = P.str(c, `${p}.html`, x.html, '', 8000);
      const names = new Set();
      const bind = P.list(c, `${p}.bind`, x.bind, 8, (b, q) => {
        const name = P.str(c, `${q}.name`, b.name, '', 24).trim();
        if (!/^[a-z][a-z0-9_]{0,23}$/i.test(name)) {
          c.err(`${q}.name`, 'invalid name');
          return null;
        }
        if (names.has(name)) {
          c.err(`${q}.name`, `repeated name ${name}`);
          return null;
        }
        names.add(name);
        // one source each: a built-in, a Home Assistant entity ('' = not chosen yet) or a Valor key
        const out = { name };
        if (b.builtin !== undefined && b.builtin !== null) out.builtin = P.oneOf(c, `${q}.builtin`, b.builtin, 'time', CARD_BUILTINS);
        else if (b.value !== undefined && b.value !== null) {
          const key = P.str(c, `${q}.value`, b.value, '', 40).trim();
          if (key && !VALUE_KEY_RE.test(key)) c.err(`${q}.value`, 'invalid key (a-z, 0-9, _ . -)');
          out.value = VALUE_KEY_RE.test(key) ? key : '';
        } else out.entity = P.entity(c, `${q}.entity`, b.entity, null);
        return out;
      });
      // the allowlist: anything outside it is an error that names it, and the card keeps nothing of what was refused
      const errors = checkCard(html, '', [...names]);
      for (const e of errors) c.err(`${p}.html`, `${cardErrorText(e)}${e.line ? ` (line ${e.line})` : ''}`);
      const bad = cssProblem(css);
      if (bad) c.err(`${p}.css`, `not allowed: ${bad}`);
      return {
        html: errors.length ? '' : html,
        css: bad ? '' : css,
        bind,
        refreshSec: P.num(c, `${p}.refreshSec`, x.refreshSec, 60, 5, 3600),
      };
    },
  },
  // the declarative card of a later version: kept in the model so it needs no migration, refused today
  card: {
    cat: 'adv', sizes: SIZES_BUT_BAND, def: 'm', cells: [1, 1, 12, 8], side: true, edition: 'all', reserved: true,
    defaults: () => ({}),
    props: () => ({}),
  },
};

/** Most cards in one Rotativa, and its "Cambiar cada" (seconds). */
export const ROTATOR_MAX = 6;
export const ROTATOR_MIN = 2;
export const ROTATOR_EVERY_DEFAULT = 10;
export const ROTATOR_EVERY_MIN = 5;
export const ROTATOR_EVERY_MAX = 120;
/** How a Rotativa goes from one card to the next (#21): a crossfade, the new card sliding in from the right, or a cut. */
export const ROTATOR_TRANSITIONS = ['fade', 'slide', 'none'];
/** Kinds that never go inside a Rotativa: another Rotativa, the layout helpers and the cards made to be touched. */
const ROTATOR_NEVER = /^(?:rotator|spacer|heading|card|nav\..*)$/;
/** True when a card of `kind` may be one of a Rotativa's cards (on a server that allows the kind). */
export const rotatorKindOk = (kind) => typeof kind === 'string' && !!CANVAS_KINDS[kind] && !CANVAS_KINDS[kind].reserved && !ROTATOR_NEVER.test(kind);

/**
 * "Grupo" (#19): one card of a Rotativa that is a block of GROUP_MIN to GROUP_MAX cards, stacked in rows ('rows', each
 * the whole width and an equal share of the height) or side by side ('cols'), so a Rotativa can swap a space for
 * another (a camera while someone moves, three entity cards while all is clear). Its cards are kinds a Rotativa takes
 * (never another group), each with its own props and no condition of its own: the group has the condition.
 */
export const ROTATOR_GROUP = 'group';
export const GROUP_MIN = 2;
export const GROUP_MAX = 4;
export const GROUP_DIRS = ['rows', 'cols'];
/** True when a card of a Rotativa is a group. */
export const isRotatorGroup = (cd) => isObj(cd) && cd.kind === ROTATOR_GROUP;
/**
 * A small Rotativa inside a group (#19): one card of a group that shows its own cards one after another
 * ({ id, kind: 'rotator', props: { cards, everySec, dots, transition, swipeOnly? } }). Its cards are plain cards (never a group or another
 * Rotativa), each with its own condition; the group's condition decides for it as for any card of the group. The
 * depth stops there: Rotativa > group > Rotativa > cards.
 */
export const isNestedRotator = (m) => isObj(m) && m.kind === 'rotator';
/** The cards a Rotativa's cards show: each card, and the cards of a group in its place (a small Rotativa's in its). */
export function rotatorLeaves(cards) {
  const out = [];
  const leaf = (m) => {
    if (!isObj(m) || typeof m.kind !== 'string') return;
    if (m.kind !== 'rotator') return void out.push(m);
    for (const x of Array.isArray(m.props?.cards) ? m.props.cards : []) if (isObj(x) && typeof x.kind === 'string' && x.kind !== 'rotator' && x.kind !== ROTATOR_GROUP) out.push(x);
  };
  for (const cd of Array.isArray(cards) ? cards : []) {
    if (!isObj(cd)) continue;
    if (cd.kind === ROTATOR_GROUP) for (const m of Array.isArray(cd.props?.cards) ? cd.props.cards : []) leaf(m);
    else if (typeof cd.kind === 'string' && cd.kind !== 'rotator') out.push(cd);
  }
  return out;
}
/** Everything of a Rotativa's cards that has an id: each card, each group, its cards, a small Rotativa and its cards. */
export function rotatorNodes(cards) {
  const out = [];
  for (const cd of Array.isArray(cards) ? cards : []) {
    if (!isObj(cd)) continue;
    out.push(cd);
    if (!isRotatorGroup(cd)) continue;
    for (const m of Array.isArray(cd.props?.cards) ? cd.props.cards : []) {
      if (!isObj(m)) continue;
      out.push(m);
      if (isNestedRotator(m)) for (const x of Array.isArray(m.props?.cards) ? m.props.cards : []) if (isObj(x)) out.push(x);
    }
  }
  return out;
}
/**
 * True when a card or a group of a Rotativa can have `hold` ("Mostrar al momento y mantener mientras se cumpla", #85: the
 * Rotativa goes to it when its condition turns on and stays there while it holds): it has a condition of its own, or
 * it is a Cámara card with its own sensor (`showWhen`).
 */
export const rotatorHoldOk = (cd) => isObj(cd) && (isObj(cd.when) || (cd.kind === 'ha.camera' && !!cd.props?.showWhen));
/** A group of `kind` cards with their defaults (the editor's "Añadir grupo"; ids given by the editor). */
export function groupDefaults(kinds = ['ha.tile', 'ha.tile', 'ha.tile'], dir = 'rows') {
  return { id: '', kind: ROTATOR_GROUP, props: { dir, cards: kinds.map((k) => ({ id: '', kind: k, props: canvasDefaults(k) })) } };
}

/**
 * The cards of a Rotativa: [{ id, kind, props, when?, hold? }], each validated with its kind's own props, `when` its own
 * "Mostrar solo si" (readCondition), `hold` kept only when on and with a condition (rotatorHoldOk), or a group ({ id,
 * kind: 'group', props: { dir, cards }, when?, hold? }, see ROTATOR_GROUP). Kinds this server does not allow and the kinds
 * that never go inside one are refused (an error, the card is left out); a card of a saved widget that was deleted goes
 * quietly (a group left with one card is that card, with the group's condition; with none it goes too). Ids, the entity
 * cap and the cap of live cameras are checked by sanitizeCanvas.
 */
function rotatorCards(c, p, v, refs, opts) {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) {
    c.err(p, 'expected array');
    return [];
  }
  if (v.length > ROTATOR_MAX) c.err(p, `too many cards (max ${ROTATOR_MAX})`);
  const allowed = new Set(opts?.canvasKinds ?? DEFAULT_CANVAS_KINDS);
  const haConds = [...allowed].some((k) => k.startsWith('ha.') && k !== 'ha.camera'); // a camera card alone (Marco's own cameras, #57) is no Home Assistant
  /** One card ({ id, kind, props }), or null when it is left out. */
  const one = (q, x) => {
    if (!isObj(x)) {
      c.err(q, 'expected object');
      return null;
    }
    const k = CANVAS_KINDS[x.kind];
    if (!k) return null; // a kind this version does not know (an import from a newer server)
    if (!rotatorKindOk(x.kind)) {
      c.err(`${q}.kind`, 'not allowed inside a rotating card');
      return null;
    }
    if (!allowed.has(x.kind)) {
      c.err(`${q}.kind`, 'not available on this server');
      return null;
    }
    const props = k.props(c, `${q}.props`, isObj(x.props) ? x.props : {}, refs, opts);
    if (x.kind === 'widget' && !(refs?.widgets instanceof Map ? refs.widgets.has(props.widgetId) : false)) return null;
    return { id: typeof x.id === 'string' ? x.id : '', kind: x.kind, props };
  };
  /** A card's or a group's own condition (while it does not hold the Rotativa skips it, like an empty one), and `hold`. */
  const cond = (q, x, cd) => {
    const when = readCondition(c, `${q}.when`, x.when, { ha: haConds });
    if (when) cd.when = when;
    if (P.bool(c, `${q}.hold`, x.hold, false) && rotatorHoldOk(cd)) cd.hold = true;
  };
  /** A small Rotativa of a group (isNestedRotator): its plain cards, each with its own condition, or null. */
  const nest = (r, m) => {
    const g = isObj(m.props) ? m.props : {};
    if (!Array.isArray(g.cards)) {
      c.err(`${r}.props.cards`, 'expected array');
      return null;
    }
    if (g.cards.length > ROTATOR_MAX) c.err(`${r}.props.cards`, `too many cards (max ${ROTATOR_MAX})`);
    const cards = [];
    g.cards.slice(0, ROTATOR_MAX).forEach((y, k) => {
      const s = `${r}.props.cards[${k}]`;
      // the depth stops here: no group and no other Rotativa inside it
      if (isRotatorGroup(y)) return c.err(`${s}.kind`, 'a rotating card inside a group cannot hold a group');
      if (isNestedRotator(y)) return c.err(`${s}.kind`, 'a rotating card inside a group cannot hold another rotating card');
      const cy = one(s, y);
      if (!cy) return;
      cond(s, y, cy);
      cards.push(cy);
    });
    // (one card left is fine: it shows that card)
    if (!cards.length) return null;
    return {
      id: typeof m.id === 'string' ? m.id : '', kind: 'rotator',
      props: {
        cards,
        everySec: P.num(c, `${r}.props.everySec`, g.everySec, ROTATOR_EVERY_DEFAULT, ROTATOR_EVERY_MIN, ROTATOR_EVERY_MAX),
        dots: P.bool(c, `${r}.props.dots`, g.dots, true),
        transition: P.oneOf(c, `${r}.props.transition`, g.transition, 'fade', ROTATOR_TRANSITIONS),
        ...(P.bool(c, `${r}.props.swipeOnly`, g.swipeOnly, false) ? { swipeOnly: true } : {}),
      },
    };
  };
  const out = [];
  v.slice(0, ROTATOR_MAX).forEach((x, i) => {
    const q = `${p}[${i}]`;
    let cd;
    if (isRotatorGroup(x)) {
      const g = isObj(x.props) ? x.props : {};
      const dir = P.oneOf(c, `${q}.props.dir`, g.dir, 'rows', GROUP_DIRS);
      if (!Array.isArray(g.cards)) return c.err(`${q}.props.cards`, 'expected array');
      // (a group of one small Rotativa is fine: what is left when its other cards went, it keeps its conditions)
      const lone = g.cards.length === 1 && isNestedRotator(g.cards[0]);
      if ((g.cards.length < GROUP_MIN && !lone) || g.cards.length > GROUP_MAX) c.err(`${q}.props.cards`, `a group holds ${GROUP_MIN} to ${GROUP_MAX} cards`);
      const cards = [];
      g.cards.slice(0, GROUP_MAX).forEach((m, j) => {
        const r = `${q}.props.cards[${j}]`;
        if (isRotatorGroup(m)) return c.err(`${r}.kind`, 'a group cannot hold another group');
        // the group's condition decides for all of its cards
        if (isObj(m) && m.when !== undefined && m.when !== null) c.err(`${r}.when`, 'a card of a group has no condition of its own (the group has it)');
        const cm = isNestedRotator(m) ? nest(r, m) : one(r, m);
        if (cm) cards.push(cm);
      });
      if (!cards.length) return;
      // (a group left with one card is that card, unless it is a small Rotativa: that one keeps its group, so its
      // cards keep their own conditions under the group's)
      cd = cards.length === 1 && !isNestedRotator(cards[0]) ? cards[0] : { id: typeof x.id === 'string' ? x.id : '', kind: ROTATOR_GROUP, props: { dir, cards } };
    } else {
      cd = one(q, x);
      if (!cd) return;
    }
    cond(q, x, cd);
    out.push(cd);
  });
  return out;
}

/**
 * Every card of a list of items: each item, and after a Rotativa its cards as items of their own ({ id, kind, props,
 * parent }) that share its hiding, its schedule, its condition and its place, and are never touch controls. A card
 * with a condition of its own has it as `own` (`when` stays the Rotativa's): both must hold for it to show. The cards
 * of a group come in its place, each with `group` (the group's id) and the group's condition as `own`; the group
 * itself is no card. A small Rotativa of a group is no card either: its cards come in its place, each with `group`,
 * `nest` (the small Rotativa's id), the group's condition as `own` and its own condition as `inner` (all must hold).
 * The server's feeds (Home Assistant aliases, values, data cards, calendars, widgets) walk this
 * list, so a card inside a Rotativa gets its data like any other and is hidden whenever its Rotativa is.
 */
export function canvasCards(items) {
  const out = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it) continue;
    out.push(it);
    if (it.kind !== 'rotator' || !Array.isArray(it.props?.cards)) continue;
    const add = (cd, g, n = null) => {
      if (!cd || typeof cd.kind !== 'string') return;
      const x = { id: cd.id, kind: cd.kind, props: cd.props ?? {}, parent: it.id, pos: it.pos, style: it.style, interactive: false };
      if (it.portrait !== undefined) x.portrait = it.portrait;
      if (g) x.group = g.id;
      if (n) x.nest = n.id;
      // as the display gets them: the card's hash and why it is a placeholder
      if (cd.v) x.v = cd.v;
      if (cd.disabled) x.disabled = cd.disabled;
      if (it.hidden) x.hidden = true;
      if (it.schedule) x.schedule = it.schedule;
      if (it.when) x.when = it.when;
      const own = g ? g.when : cd.when;
      if (own) x.own = own;
      if (n && cd.when) x.inner = cd.when;
      out.push(x);
    };
    for (const cd of it.props.cards) {
      if (!isRotatorGroup(cd)) {
        add(cd, null);
        continue;
      }
      for (const m of Array.isArray(cd.props?.cards) ? cd.props.cards : []) {
        if (!isNestedRotator(m)) add(m, cd);
        else for (const y of Array.isArray(m.props?.cards) ? m.props.cards : []) if (!isNestedRotator(y) && !isRotatorGroup(y)) add(y, cd, m);
      }
    }
  }
  return out;
}

/**
 * The smallest and largest box of one card of a Rotativa ({ minW, minH, maxW, maxH } as cellRange, landscape, on
 * `grid`): its kind's, or a group's, whose cards share its box: in rows the widest of their smallest widths and the
 * sum of their smallest heights (side by side the other way round), and the same with the largest. A small Rotativa
 * of a group (isNestedRotator) counts as the largest of its cards' smallest boxes.
 */
function rotatorCardRange(cd, grid) {
  if (isNestedRotator(cd)) {
    // a small Rotativa of a group: room for the largest of its cards' smallest boxes, at most the largest any takes
    const ns = (cd.props?.cards ?? []).filter((m) => CANVAS_KINDS[m?.kind] && !isNestedRotator(m) && !isRotatorGroup(m)).map((m) => cellRange(m.kind, 'landscape', grid));
    if (!ns.length) return null;
    const top = (k) => Math.max(...ns.map((r) => r[k]));
    return { minW: top('minW'), minH: top('minH'), maxW: Math.max(top('minW'), top('maxW')), maxH: Math.max(top('minH'), top('maxH')) };
  }
  if (!isRotatorGroup(cd)) return cellRange(cd.kind, 'landscape', grid);
  const rs = (cd.props?.cards ?? []).filter((m) => CANVAS_KINDS[m?.kind]).map((m) => rotatorCardRange(m, grid)).filter(Boolean);
  if (!rs.length) return null;
  const sum = (k) => rs.reduce((n, r) => n + r[k], 0);
  const max = (k) => Math.max(...rs.map((r) => r[k]));
  // (#25) in rows on the fine grid the cards of a group may shrink to two thirds of their smallest height: three
  // one-row cards fit in two rows (side by side they keep their widths, or their names would be cut)
  const least = (k) => (grid === 'fine' ? Math.max(max(k), Math.ceil((sum(k) * 2) / 3)) : sum(k));
  return cd.props.dir === 'cols'
    ? { minW: sum('minW'), minH: max('minH'), maxW: sum('maxW'), maxH: max('maxH') }
    : { minW: max('minW'), minH: least('minH'), maxW: max('maxW'), maxH: sum('maxH') };
}

/**
 * The kind an item is sized as: its kind, except a Rotativa with cards. Its smallest box is the largest of its cards'
 * smallest boxes (in legacy cells and in grid cells), so every card still has room for itself and is drawn in its
 * compact look when the box is small (canvas.ts miniMark); its largest is the largest any of its cards takes (up to
 * the Rotativa's own), since the display fits every card to the box. Its named sizes are the Rotativa's that fall
 * inside that range, and its default size is its first card's (a light and a camera start as small as the light).
 * A group counts as one card whose box its cards share (rotatorCardRange). Takes the place of the kind wherever a
 * box is worked out (cellRange, boxOf, lookSize accept it).
 */
/**
 * A card drawn under the others: every photo card (#36, #41). In the main area it takes no cells, so it never moves
 * another card and any card can be placed over it; in the sidebar it fills the bar behind the cards (sideBackdropId).
 * A photo inside a Rotativa is a card of the Rotativa, never behind.
 */
export function isBehind(item) {
  return item?.kind === 'photo';
}

/** A photo card with "Hasta el borde de la pantalla": square corners, over the padding up to the screen's edge where it touches it. */
export function isEdge(item) {
  return item?.kind === 'photo' && item.props?.edge === true;
}

/**
 * The photo card that fills the sidebar behind its cards: the first photo of the stack by order (ties: the first in
 * the list), or null. It takes no place in the stack (its span is not used), but counts towards the sidebar's cap.
 * `list`: [{ id, kind, pos }] of one orientation.
 */
export function sideBackdropId(list) {
  let best = null;
  for (const x of list) {
    if (x?.kind !== 'photo' || x.pos?.zone !== 'side') continue;
    if (!best || (Number(x.pos.order) || 0) < (Number(best.pos.order) || 0)) best = x;
  }
  return best ? best.id : null;
}

/**
 * The sidebar's own photo options (#41) when its photo shows them, else null (the screen's Fondo then): the sidebar is
 * filled with a photo (fill 'photo', a side, no photo behind the whole screen), no photo card fills it on this
 * orientation (sideBackdropId over the cards not hidden by hand; an automatic portrait keeps the landscape places) and
 * its photoSource has mode 'own'. The one rule for the display (web/shared/glass.ts, main.ts) and the server
 * (core/screens.js, core/bootstrap.js); the server does not know the orientation and takes the landscape one.
 */
export function sidebarOwnBlock(canvas, portrait = false) {
  const sb = canvas?.sidebar;
  if (!sb || canvas.background === 'photo' || (sb.side ?? 'none') === 'none' || sb.fill !== 'photo') return null;
  if (!sb.photoSource || typeof sb.photoSource !== 'object' || sb.photoSource.mode !== 'own') return null;
  const items = Array.isArray(canvas.items) ? canvas.items : [];
  const list = items.filter((it) => it && !it.hidden).map((it) => ({ id: it.id, kind: it.kind, pos: portrait && !canvas.portraitAuto ? it.portrait ?? null : it.pos }));
  return sideBackdropId(list) ? null : sb.photoSource;
}

/**
 * Cards over an edge photo, centred on it (#41): a photo out to the screen's edge on one side of an axis reaches past
 * the grid's padding there, while its other (inner) side stops on a column or row line, so a card on the photo's
 * cells has the padding on one side and nothing on the other. Each card fully inside the photo's cells that touches
 * its inner side gets the same padding there (styles-canvas.css data-inset). `entries`: [{ id, kind, props, pos }] of
 * one orientation. Returns Map id → sides ('l', 't', 'r', 'b').
 */
export function photoInsets(entries, orientation = 'landscape', grid = 'fine') {
  const out = new Map();
  const { cols, rows } = gridDims(orientation, grid);
  const boxes = [];
  for (const e of entries) {
    if (e?.pos?.zone !== 'main') continue;
    const [w, h] = posCells(e.pos, orientation, grid);
    boxes.push({ e, x: e.pos.x, y: e.pos.y, w, h });
  }
  for (const ph of boxes) {
    if (!isEdge(ph.e)) continue;
    const l = ph.x === 0;
    const t = ph.y === 0;
    const r = ph.x + ph.w >= cols;
    const b = ph.y + ph.h >= rows;
    // the inner side of each axis where the photo is out to the edge on one side only
    const inner = [l !== r ? (l ? 'r' : 'l') : '', t !== b ? (t ? 'b' : 't') : ''].filter(Boolean);
    if (!inner.length) continue;
    for (const c of boxes) {
      if (c === ph || c.e.kind === 'photo') continue;
      if (c.x < ph.x || c.y < ph.y || c.x + c.w > ph.x + ph.w || c.y + c.h > ph.y + ph.h) continue;
      let sides = out.get(c.e.id) ?? '';
      for (const s of inner) {
        const touches = s === 'r' ? c.x + c.w === ph.x + ph.w : s === 'l' ? c.x === ph.x : s === 'b' ? c.y + c.h === ph.y + ph.h : c.y === ph.y;
        if (touches && !sides.includes(s)) sides += s;
      }
      if (sides) out.set(c.e.id, sides);
    }
  }
  return out;
}

export function kindFor(item) {
  const k = CANVAS_KINDS[item?.kind];
  const cards = item?.kind === 'rotator' && Array.isArray(item.props?.cards) ? item.props.cards.filter((cd) => CANVAS_KINDS[cd?.kind] || (isRotatorGroup(cd) && rotatorLeaves([cd]).some((m) => CANVAS_KINDS[m.kind]))) : [];
  if (!k || !cards.length) return k;
  let [a, b] = k.cells;
  let [c, d] = [0, 0];
  let [fa, fb] = k.fine ?? [a * 2, b * 2];
  for (const cd of cards) {
    const r = rotatorCardRange(cd, 'normal');
    const f = rotatorCardRange(cd, 'fine');
    a = Math.max(a, r.minW);
    b = Math.max(b, r.minH);
    c = Math.max(c, r.maxW);
    d = Math.max(d, r.maxH);
    fa = Math.max(fa, f.minW);
    fb = Math.max(fb, f.minH);
  }
  c = Math.max(a, Math.min(c, k.cells[2]));
  d = Math.max(b, Math.min(d, k.cells[3]));
  const inside = (s) => {
    const [w, h] = sizeCells(s, 'landscape', 'normal');
    return w >= a && h >= b && w <= c && h <= d;
  };
  let sizes = k.sizes.filter(inside);
  if (!sizes.length) sizes = CANVAS_SIZE_IDS.filter((s) => s !== 'row' && inside(s)).slice(0, 1);
  if (!sizes.length) return k;
  const area = (s) => sizeCells(s, 'landscape', 'normal')[0] * sizeCells(s, 'landscape', 'normal')[1];
  // (a group first: the smallest of those sizes, every one of them holds its cards)
  const want = isRotatorGroup(cards[0]) ? [...sizes].sort((x, y) => area(x) - area(y))[0] : CANVAS_KINDS[cards[0].kind].def;
  const def = sizes.includes(want) ? want : [...sizes].sort((x, y) => Math.abs(area(x) - area(want)) - Math.abs(area(y) - area(want)))[0];
  return { ...k, cells: [a, b, c, d], fine: [Math.min(fa, a * 2), Math.min(fb, b * 2)], sizes, def };
}

/** A bar's two ends (0 to 100 by default), the lower first, never the same. */
function rangeOf(c, p, a, b, ka, kb) {
  const x = P.num(c, `${p}.${ka}`, a, 0, -1e9, 1e9, false);
  const y = P.num(c, `${p}.${kb}`, b, 100, -1e9, 1e9, false);
  const lo = Math.min(x, y);
  const hi = Math.max(x, y);
  return [lo, hi > lo ? hi : lo + 1];
}

/** The colour a card's state may take (Colores según el estado): auto (as Home Assistant colours it) or one of three. */
export const STATE_COLORS = ['auto', 'green', 'yellow', 'red'];
const stateColorsOf = (c, p, x) => ({
  colorOn: P.oneOf(c, `${p}.colorOn`, x.colorOn, 'auto', STATE_COLORS),
  colorOff: P.oneOf(c, `${p}.colorOff`, x.colorOff, 'auto', STATE_COLORS),
});

/**
 * The owner's own words for the state (Texto si está activo / Texto si no, #20): plain text shown as it is, '' for the
 * automatic words (binaryWords.ts). Trimmed, one line, up to 24 characters.
 */
const STATE_WORD_MAX = 24;
const stateWordOf = (c, path, v) => {
  const s = P.str(c, path, typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : v, '', STATE_WORD_MAX);
  return s.trim();
};
const stateWordsOf = (c, p, x) => ({
  textOn: stateWordOf(c, `${p}.textOn`, x.textOn),
  textOff: stateWordOf(c, `${p}.textOff`, x.textOff),
});

/** Two breakpoints of a value's colour (ok below the first, warn between, err above the second), or null. */
function thresholdsOf(c, path, v) {
  if (Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n))) return [Math.min(...v), Math.max(...v)];
  if (v !== undefined && v !== null) c.err(path, 'expected two numbers');
  return null;
}

/** A Home Assistant kind bound to one entity (`one`) of a domain list, plus its own options. */
function haKind(sizes, def, cells, domains, { controls = false, one = true, bigType = false, perScreen = undefined, state = false, extra = null } = {}) {
  const ds = DOMAINS[domains];
  return {
    cat: 'home', sizes, def, cells, side: true, edition: 'local', feature: 'haWidgets', controls, bigType, private: true, ...(perScreen ? { perScreen } : {}),
    ha: { domains: ds, max: one ? 1 : 6 },
    // showName / showState: the owner's "Mostrar nombre" and "Mostrar estado" (the state line of the cards that have one)
    defaults: () => ({ entity: '', name: '', icon: '', showName: true, ...(state ? { showState: true } : {}), ...(extra ? extra({ err() {} }, '', {}) : {}) }),
    props: (c, p, x, refs, opts) => ({
      entity: P.entity(c, `${p}.entity`, x.entity, ds),
      name: P.str(c, `${p}.name`, x.name, '', 40),
      icon: haIconOf(c, `${p}.icon`, x.icon),
      showName: P.bool(c, `${p}.showName`, x.showName, true),
      ...(state ? { showState: P.bool(c, `${p}.showState`, x.showState, true) } : {}),
      ...(extra ? extra(c, p, x, refs, opts) : {}),
    }),
  };
}

/** Why a custom card's CSS is refused ('' = fine): see cardTemplate.js. */
export { cssProblem };

/**
 * The smallest box of each kind, in grid cells (cellRange; null: twice its legacy smallest). A box smaller than twice
 * its legacy smallest (fullLookMin) is drawn in the kind's compact look (a line, a strip or a small block:
 * widgets/canvas.ts miniMark, styles-canvas-mini.css). None is larger than twice the legacy one, so every box of a
 * converted screen stays valid and keeps its full look.
 * Each is checked to read whole in the browser sweeps (display-canvas-density.test.js).
 */
const FINE_MIN = {
  'clock.digital': [3, 1],
  'clock.analog': [2, 2],
  'clock.flip': [4, 1],
  'clock.world': [4, 2],
  'date': [3, 1],
  'calendar.month': [6, 4],
  'calendar.week': [6, 3],
  'calendar.agenda': [4, 2],
  'calendar.today': [4, 2],
  'calendar.next': [3, 1],
  'calendar.people': [6, 3],
  'countdowns': [2, 1],
  'weather.now': [3, 1],
  // four cells wide (#27): the strip shows the hours or days that fit (five), so a Rotativa of them can be that small
  'weather.hourly': [4, 2],
  'weather.forecast': [4, 2],
  'weather.cities': [4, 1],
  // the strip of hours needs its rows: no compact look
  'weather.wind': null,
  // these draw at every box they allow with their full look (no compact one)
  'moon': null,
  'wifi': null,
  'note': null,
  'bins': null,
  'family.shifts': null,
  'family.timetable': null,
  // one line: the most serious warning; the index and its word
  'weather.alerts': [4, 1],
  'weather.air': [3, 1],
  'message': [4, 1],
  'todo': [4, 2],
  'news': [6, 1],
  'photo': [2, 2],
  'widget': [5, 3],
  'video': [2, 2],
  'value': [3, 1],
  'heading': [2, 1],
  'spacer': [1, 1],
  'nav.button': [2, 1],
  'nav.pause': [2, 1],
  'nav.kiosk': [2, 1],
  'nav.poweroff': [2, 1],
  'nav.progress': [3, 1],
  'family.members': [4, 1],
  'family.routines': [4, 3],
  'family.points': [4, 1],
  'family.money': [4, 1],
  'family.rewards': [4, 1],
  'family.chores': [4, 2],
  'family.grabs': [4, 2],
  'meals.today': [3, 1],
  'meals.week': [3, 2],
  'birthdays': [4, 1],
  'highlights': [4, 1],
  'announcement': [6, 1],
  // the name and the time left on one line; two rows make room for its buttons
  'timers': null,
  'market': [4, 1],
  'sports': [4, 1],
  'stocks': [4, 1],
  'currency': [4, 1],
  // one line: the mode, the name and the time of one route at a time
  'commute': [4, 1],
  // one line: the art as high as the card, the title and the artist beside it
  'nowplaying': [4, 1],
  'ha.tile': [2, 1],
  'ha.light': [2, 1],
  'ha.switch': [2, 1],
  'ha.climate': [2, 1],
  'ha.cover': [2, 1],
  'ha.sensor': [2, 1],
  // two or three cells: the name and the value on one line with the thin bar under them (the value and the bar alone
  // when the name does not fit; two cells wide, the value without its unit when the unit does not fit)
  'ha.gauge': [2, 1],
  'ha.statistic': [4, 1],
  // three cells wide (#26): the icon, the name and the state of each row, the name cut short first
  'ha.room': [3, 3],
  'ha.chart': [4, 2],
  'ha.camera': [3, 2],
  'ha.media': [6, 1],
  // a few buttons in one row: each name keeps a word or two
  'ha.scene': [6, 1],
  'rotator': [2, 1],
  'html': [3, 2],
  'card': null,
};
for (const [k, v] of Object.entries(FINE_MIN)) if (v) CANVAS_KINDS[k].fine = v;

export const CANVAS_KIND_IDS = Object.keys(CANVAS_KINDS);
/** Kinds a server allows by default: every kind but the reserved ones. */
export const DEFAULT_CANVAS_KINDS = CANVAS_KIND_IDS.filter((k) => !CANVAS_KINDS[k].reserved);
/** Kinds Marco Cloud allows: no Home Assistant and no custom HTML. */
export const CLOUD_CANVAS_KINDS = DEFAULT_CANVAS_KINDS.filter((k) => CANVAS_KINDS[k].edition === 'all');
/** Palette categories, in order. */
export const CANVAS_CATEGORIES = ['time', 'calendar', 'weather', 'content', 'nav', 'family', 'home', 'data', 'adv'];

/** Props of a new item of `kind`. */
export function canvasDefaults(kind) {
  return CANVAS_KINDS[kind] ? structuredClone(CANVAS_KINDS[kind].defaults()) : {};
}

// ---- defaults ----------------------------------------------------------------------------------------------------

export function defaultItemStyle() {
  return { surface: 'inherit', glass: null, color: null, accent: null, radius: 'inherit', title: '', icon: '', showTitle: false, scale: 1 };
}

/** A screen's canvas before anything is placed (inert on every other layout). */
export function defaultCanvas() {
  return {
    v: 1, background: 'ambient', dim: 0.15, scrim: 'uniform', color: null, sidebar: { side: 'none', size: 'normal', fill: 'glass' },
    defaults: { surface: 'glass', radius: 'l' }, touch: false, swipe: false, perf: 'auto', portraitAuto: true, grid: CANVAS_GRID_ID, items: [],
  };
}

/** A fresh item id (cv_ + 8 base-36 characters). */
export function newCanvasId(taken = new Set()) {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  for (;;) {
    const b = new Uint8Array(8);
    globalThis.crypto.getRandomValues(b);
    let s = 'cv_';
    for (const x of b) s += abc[x % 36];
    if (!taken.has(s)) return s;
  }
}

// ---- placement ---------------------------------------------------------------------------------------------------

/** Occupancy of a grid: cells[y][x] = item id or null. */
export function makeOccupancy(orientation = 'landscape', grid = 'fine') {
  const { cols, rows } = gridDims(orientation, grid);
  return { cols, rows, orientation, grid: gridOf(grid), cells: Array.from({ length: rows }, () => new Array(cols).fill(null)) };
}
export function fitsAt(occ, x, y, w, h) {
  if (x < 0 || y < 0 || x + w > occ.cols || y + h > occ.rows) return false;
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (occ.cells[j][i]) return false;
  return true;
}
export function occupy(occ, id, x, y, w, h) {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) occ.cells[j][i] = id;
}
/** The free origin nearest to (x, y) for a w×h box (Manhattan distance, then the upper one, then the left one). */
export function nearestFree(occ, x, y, w, h) {
  let best = null;
  for (let j = 0; j + h <= occ.rows; j++) {
    for (let i = 0; i + w <= occ.cols; i++) {
      if (!fitsAt(occ, i, j, w, h)) continue;
      const d = Math.abs(i - x) + Math.abs(j - y);
      if (!best || d < best.d || (d === best.d && (j < best.y || (j === best.y && i < best.x)))) best = { x: i, y: j, d };
    }
  }
  return best ? { x: best.x, y: best.y } : null;
}
/** The first free origin scanning rows (portrait derivation, items added with no position). */
export function firstFree(occ, w, h) {
  for (let j = 0; j + h <= occ.rows; j++) for (let i = 0; i + w <= occ.cols; i++) if (fitsAt(occ, i, j, w, h)) return { x: i, y: j };
  return null;
}

/**
 * "Tamaño de letra fijo" (#63, style.fixedText): kinds whose big value is sized to its text (the width it takes), so
 * "Cargando" and "No carga" or "1,2 kW" and "12,45 kW" come out at different sizes. With the option on, the type
 * comes from the card's box alone and what does not fit ends in "…" (web/display/widgets/canvas: ha.ts, haTile.ts,
 * content.ts). A Rotativa takes it for the cards of these kinds inside it.
 */
export const FIXED_TEXT_KINDS = new Set(['ha.sensor', 'ha.tile', 'ha.gauge', 'ha.statistic', 'value']);
/** True when "Tamaño de letra fijo" means something for a card of `kind` with `props` (a Rotativa: one of its cards). */
export function fixedTextApplies(kind, props) {
  if (FIXED_TEXT_KINDS.has(kind)) return true;
  return kind === 'rotator' && rotatorNodes(props?.cards).some((m) => FIXED_TEXT_KINDS.has(m.kind));
}

// ---- validation --------------------------------------------------------------------------------------------------

function sanitizeStyle(c, p, raw, kind, props) {
  const D = defaultItemStyle();
  const x = isObj(raw) ? raw : {};
  if (raw !== undefined && !isObj(raw)) c.err(p, 'expected object');
  let glass = null;
  if (isObj(x.glass)) glass = normalizeGlassJs(x.glass, true);
  else if (x.glass !== undefined && x.glass !== null) c.err(`${p}.glass`, 'expected object');
  return {
    surface: P.oneOf(c, `${p}.surface`, x.surface, D.surface, ['inherit', ...CANVAS_SURFACES]),
    glass,
    color: P.color(c, `${p}.color`, x.color),
    accent: P.color(c, `${p}.accent`, x.accent),
    radius: P.oneOf(c, `${p}.radius`, x.radius, D.radius, ['inherit', ...CANVAS_RADII]),
    title: P.str(c, `${p}.title`, x.title, '', 40),
    icon: P.str(c, `${p}.icon`, x.icon, '', 8),
    showTitle: P.bool(c, `${p}.showTitle`, x.showTitle, false),
    scale: Math.round(P.num(c, `${p}.scale`, x.scale, 1, 0.7, 1.5, false) * 20) / 20,
    // kept only when on and only for the kinds it is for, so every other card saves as before
    ...(P.bool(c, `${p}.fixedText`, x.fixedText, false) && fixedTextApplies(kind, props) ? { fixedText: true } : {}),
  };
}

/**
 * The glass material rules of web/shared/glass.ts normalizeGlass (kept equal; this file must stay plain JS).
 * `card`: a canvas item's own glass, which also takes tint 'auto' (light or dark after the photo behind the card).
 */
export function normalizeGlassJs(raw, card = false) {
  const g = isObj(raw) ? raw : {};
  const n = (v, min, max, d) => {
    const x = Number(v);
    return v === null || v === undefined || v === '' || !Number.isFinite(x) ? d : Math.min(max, Math.max(min, x));
  };
  return {
    appearance: g.appearance === 'clear' || g.appearance === 'tinted' ? g.appearance : 'auto',
    opacity: n(g.opacity, 0, 1, 0.5),
    blur: Math.round(n(g.blur, 0, 40, 18)),
    tint: g.tint === 'light' || g.tint === 'photo' || (card && g.tint === 'auto') ? g.tint : 'dark',
    edge: g.edge !== false,
    // the liquid glass is the screen's (web/shared/glass.ts normalizeLiquid), not a card's
    ...(card ? {} : { liquid: normalizeLiquidJs(g.liquid) }),
  };
}

/** The liquid glass of a screen (web/shared/glass.ts LIQUID_GLASS_DEFAULTS, server/core/defaults.js): off by default. */
export const LIQUID_GLASS_DEFAULTS = Object.freeze({ enabled: false, mode: 'auto', refraction: 91, dispersion: 128, blur: 5, highlight: 100, radius: 30 });

/** web/shared/glass.ts normalizeLiquid (kept equal). */
export function normalizeLiquidJs(raw) {
  const l = isObj(raw) ? raw : {};
  const D = LIQUID_GLASS_DEFAULTS;
  const n = (v, min, max, d) => {
    const x = Number(v);
    return Math.round(v === null || v === undefined || v === '' || !Number.isFinite(x) ? d : Math.min(max, Math.max(min, x)));
  };
  return {
    enabled: l.enabled === true,
    mode: l.mode === 'full' || l.mode === 'plain' || l.mode === 'lite' ? l.mode : 'auto',
    refraction: n(l.refraction, 0, 145, D.refraction),
    dispersion: n(l.dispersion, 0, 250, D.dispersion),
    blur: n(l.blur, 0, 24, D.blur),
    highlight: n(l.highlight, 0, 200, D.highlight),
    radius: n(l.radius, 0, 100, D.radius),
  };
}

/** The settings of the glass material itself: what an untouched glass is about (the liquid glass is not). */
const GLASS_MATERIAL_KEYS = ['appearance', 'opacity', 'blur', 'tint', 'edge'];

/** The screen glass every style starts with (web/shared/glass.ts GLASS_DEFAULTS, server/core/defaults.js). */
export const SCREEN_GLASS_DEFAULTS = Object.freeze({ appearance: 'auto', opacity: 0.5, blur: 18, tint: 'dark', edge: true, liquid: LIQUID_GLASS_DEFAULTS });
/**
 * The card glass of a new Personalizado screen ("Estilo por defecto de las tarjetas"): more see-through and less
 * blurred than the Modern designs, so the photo or the animated background shows between the cards.
 */
export const CANVAS_GLASS_DEFAULTS = Object.freeze({ appearance: 'auto', opacity: 0.25, blur: 5, tint: 'dark', edge: true });

/** The screen's glass material was never changed (missing, or every setting as SCREEN_GLASS_DEFAULTS; liquid aside). */
export function glassUntouched(raw) {
  if (raw === undefined || raw === null) return true;
  const g = normalizeGlassJs(raw);
  return GLASS_MATERIAL_KEYS.every((k) => g[k] === SCREEN_GLASS_DEFAULTS[k]);
}

/**
 * A screen ({ layout, canvas, screen }) about to become Personalizado for the first time (another layout now and
 * no card on its grid yet) whose glass was never changed gets CANVAS_GLASS_DEFAULTS. Changes `screen` in place;
 * true when it did. Call it before the layout is set to 'canvas'.
 */
export function startCanvasGlass(screen) {
  if (!isObj(screen) || !isObj(screen.screen)) return false;
  if (screen.layout?.preset === 'canvas' || screen.canvas?.items?.length) return false;
  if (!glassUntouched(screen.screen.glass)) return false;
  // the liquid glass stays as the owner set it
  const liquid = isObj(screen.screen.glass?.liquid) ? screen.screen.glass.liquid : undefined;
  screen.screen.glass = { ...CANVAS_GLASS_DEFAULTS, ...(liquid ? { liquid } : {}) };
  return true;
}

/**
 * The same on a save (server side, for every client): each screen of `next` that is Personalizado now while it was
 * another layout with an empty grid in `prev` gets CANVAS_GLASS_DEFAULTS when its glass is untouched. Screens new
 * in `next` are left alone (a copy of another screen keeps that screen's glass). Changes `next`; the ids it changed.
 */
export function startCanvasGlassOnSave(prev, next) {
  const out = [];
  if (!Array.isArray(prev?.screens) || !Array.isArray(next?.screens)) return out;
  for (const s of next.screens) {
    if (s?.layout?.preset !== 'canvas' || !isObj(s.screen)) continue;
    const was = prev.screens.find((x) => x?.id === s.id);
    if (!was || !startCanvasGlass({ layout: was.layout, canvas: was.canvas, screen: s.screen })) continue;
    out.push(s.id);
  }
  return out;
}

/** A raw position: { zone:'main', x, y, size, w?, h? } or { zone:'side', order, span }; null when unusable. */
function readPos(c, p, raw) {
  if (!isObj(raw)) {
    if (raw !== undefined) c.err(p, 'expected object');
    return null;
  }
  if (raw.zone === 'side') {
    const span = SIDE_SPANS.includes(raw.span) ? raw.span : 2;
    if (!SIDE_SPANS.includes(raw.span)) c.err(`${p}.span`, 'must be one of 2, 3, 4, fill');
    return { zone: 'side', order: Number.isFinite(raw.order) ? raw.order : 0, span };
  }
  const int = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : 0);
  if (raw.zone !== undefined && raw.zone !== 'main') c.err(`${p}.zone`, 'must be one of main, side');
  const pos = { zone: 'main', x: int(raw.x), y: int(raw.y), size: typeof raw.size === 'string' ? raw.size : '' };
  // a box of its own: w and h in whole cells (placeMain clamps them to the kind's range)
  if (raw.w !== undefined || raw.h !== undefined) {
    const cell = (v) => Number.isInteger(v) && v >= 1 && v <= 24;
    if (cell(raw.w) && cell(raw.h)) {
      pos.w = raw.w;
      pos.h = raw.h;
    } else c.err(`${p}.w`, 'w and h must both be whole cells (1 to 24)');
  }
  return pos;
}

/**
 * Place the main-zone items of `list` ({ item, pos, path }) on one orientation's grid, in order: a size the kind
 * does not allow becomes its default, the box is clamped inside the grid, and an item that overlaps an earlier one
 * moves to the nearest free spot (with a warning), one with no photo under it when there is one (photos take no
 * cells, isBehind, and go first). With no free spot at all it is dropped (an error). Returns the ids that were dropped.
 */
function placeMain(c, list, orientation, key, grid = 'fine') {
  const occ = makeOccupancy(orientation, grid);
  // the same cells with the photos' boxes taken too
  const occP = makeOccupancy(orientation, grid);
  const dropped = new Set();
  const ordered = [...list.filter((x) => isBehind(x.item)), ...list.filter((x) => !isBehind(x.item))];
  for (const { item, path } of ordered) {
    const pos = item[key];
    const k = kindFor(item);
    // a box saved smaller than the kind's smallest (a smallest raised since): grown where there is room, else kept
    let small = null;
    if (pos.w !== undefined) {
      // its own box: clamped to the kind's range, stored as a named size when it is exactly one
      const r = cellRange(k, orientation, grid);
      const box = boxOf(k, pos.w, pos.h, orientation, grid);
      const [bw, bh] = posCells(box, orientation, grid);
      if (bw !== pos.w || bh !== pos.h) {
        if (bw >= pos.w && bh >= pos.h && pos.w <= r.maxW && pos.h <= r.maxH) small = { w: pos.w, h: pos.h, x: pos.x, y: pos.y };
        else warnOf(c, `${path}.w`, `${pos.w}×${pos.h} not allowed for ${item.kind} (${r.minW}×${r.minH} to ${r.maxW}×${r.maxH}), ${bw}×${bh} used`);
      }
      delete pos.w;
      delete pos.h;
      Object.assign(pos, box);
      if (small) {
        const [x, y] = [Math.min(Math.max(0, pos.x), occ.cols - bw), Math.min(Math.max(0, pos.y), occ.rows - bh)];
        const spot = fitsAt(occ, x, y, bw, bh) ? { x, y } : nearestFree(occ, x, y, bw, bh);
        if (spot) {
          warnOf(c, `${path}.w`, `${small.w}×${small.h} is smaller than ${item.kind} allows, grown to ${bw}×${bh}`);
          pos.x = spot.x;
          pos.y = spot.y;
        } else {
          // no room to grow without covering another card: it stays as it was (the display marks it cramped)
          warnOf(c, `${path}.w`, `${small.w}×${small.h} is smaller than ${item.kind} allows and there is no room to grow it, kept`);
          Object.assign(pos, { size: lookSize(k, small.w, small.h, orientation, grid), w: small.w, h: small.h });
        }
      }
    } else if (!k.sizes.includes(pos.size)) {
      if (pos.size) warnOf(c, `${path}.size`, `size not allowed for ${item.kind}, ${k.def} used`);
      pos.size = k.def;
    }
    const [w, h] = posCells(pos, orientation, grid);
    pos.x = Math.min(Math.max(0, pos.x), occ.cols - w);
    pos.y = Math.min(Math.max(0, pos.y), occ.rows - h);
    // under the other cards: anywhere on the grid, taking no cells
    if (isBehind(item)) {
      occupy(occP, item.id, pos.x, pos.y, w, h);
      continue;
    }
    if (!fitsAt(occ, pos.x, pos.y, w, h)) {
      const spot = nearestFree(occP, pos.x, pos.y, w, h) ?? nearestFree(occ, pos.x, pos.y, w, h);
      if (!spot) {
        c.err(path, 'no free space on the grid');
        dropped.add(item.id);
        continue;
      }
      warnOf(c, path, 'overlapped another widget, moved');
      pos.x = spot.x;
      pos.y = spot.y;
    }
    occupy(occ, item.id, pos.x, pos.y, w, h);
    occupy(occP, item.id, pos.x, pos.y, w, h);
  }
  return dropped;
}

/**
 * The sidebar stack of one orientation: order renumbered 0..n-1, at most one fill, spans clamped so the total stays
 * within SIDE_UNITS. The photo that fills the bar behind the cards (sideBackdropId) takes no units; another photo
 * does not fit (a warning). Returns the items that did not fit (they go to the main area).
 */
function stackSide(c, list, key) {
  list.sort((a, b) => a.item[key].order - b.item[key].order);
  const bd = sideBackdropId(list.map((it) => ({ id: it.item.id, kind: it.item.kind, pos: it.item[key] })));
  let used = 0;
  let fill = false;
  const out = [];
  for (const it of list) {
    const pos = it.item[key];
    if (it.item.id === bd) continue;
    if (it.item.kind === 'photo') {
      warnOf(c, `${it.path}.${key}`, 'only one photo can fill the sidebar, moved to the main area');
      out.push(it);
      continue;
    }
    if (pos.span === 'fill') {
      if (!fill) {
        fill = true;
        continue;
      }
      pos.span = 2;
    }
    const room = SIDE_UNITS - used;
    if (room < 2) {
      out.push(it);
      continue;
    }
    if (pos.span > room) pos.span = [4, 3, 2].find((s) => s <= room);
    used += pos.span;
  }
  const keep = list.filter((it) => !out.includes(it));
  keep.forEach((it, i) => {
    it.item[key].order = i;
  });
  return out;
}

/**
 * A photo card's or the sidebar's own photo options (#41, core/photoSource.js), or undefined when none are stored.
 * Their special backgrounds may name any calendar (`refs.ruleSourceIds`, as the screen's Fondo rules); Immich only
 * where the server has it (`opts.immichAvailable`).
 */
function photoSourceOf(c, path, raw, refs, opts) {
  if (raw === undefined || raw === null) return undefined;
  const ids = refs?.ruleSourceIds ?? null;
  return sanitizePhotoSource(raw, {
    err: (q, m) => c.err(q, m), path, sourceIds: ids ? [...ids] : null, immichAvailable: opts?.immichAvailable !== false,
  }) ?? undefined;
}

/** Sidebar side on a portrait screen: left goes on top, right at the bottom. */
export function portraitSide(side) {
  return side === 'left' ? 'top' : side === 'right' ? 'bottom' : side;
}

/**
 * Validate a screen's `canvas` (called from validate.js sanitizeScreenProfile). `c` collects errors (err) and,
 * when it can, warnings (warn); `p` is the path prefix. `refs` = { sourceIds: Set of the screen's calendars,
 * widgets: Map id → widget def, memberIds: Set of family member ids }. `opts` = { canvasKinds, haControls,
 * cameraLive } (defaults: every kind but the reserved ones, true, true).
 */
export function sanitizeCanvas(c, p, raw, refs = {}, opts = {}) {
  const D = defaultCanvas();
  if (raw === undefined || raw === null) return D;
  if (!isObj(raw)) {
    c.err(p, 'expected object');
    return D;
  }
  if (raw.v !== undefined && raw.v !== 1) {
    warnOf(c, `${p}.v`, 'unknown canvas version, reset');
    return D;
  }
  // a screen saved before 0.17, on the legacy grid: converted first (the same look), then read like any other
  raw = upgradeCanvasGrid(raw);
  const allowed = new Set(opts.canvasKinds ?? DEFAULT_CANVAS_KINDS);
  const haControls = opts.haControls !== false;
  // conditions on Home Assistant only where its cards are allowed (never on Marco Cloud); Valor ones everywhere
  const haConds = [...allowed].some((k) => k.startsWith('ha.') && k !== 'ha.camera'); // a camera card alone (Marco's own cameras, #57) is no Home Assistant
  const sb = isObj(raw.sidebar) ? raw.sidebar : {};
  const df = isObj(raw.defaults) ? raw.defaults : {};
  const background = P.oneOf(c, `${p}.background`, raw.background, D.background, CANVAS_BACKGROUNDS);
  const sidebar = {
    side: P.oneOf(c, `${p}.sidebar.side`, sb.side, D.sidebar.side, SIDEBAR_SIDES),
    size: P.oneOf(c, `${p}.sidebar.size`, sb.size, D.sidebar.size, SIDEBAR_SIZES),
    fill: P.oneOf(c, `${p}.sidebar.fill`, sb.fill, D.sidebar.fill, SIDEBAR_FILLS),
  };
  // the sidebar's own photo (fill 'photo', #41): how often it changes and how much it is darkened, kept only when set
  // (absent: the screen's Fondo interval and canvas.dim, the look it always had)
  const sbInterval = P.num(c, `${p}.sidebar.intervalSec`, sb.intervalSec, undefined, 10, 86400);
  if (sbInterval !== undefined) sidebar.intervalSec = sbInterval;
  const sbDim = P.num(c, `${p}.sidebar.dim`, sb.dim, undefined, 0, 0.6, false);
  if (sbDim !== undefined) sidebar.dim = Math.round(sbDim * 100) / 100;
  // its own photos (core/photoSource.js), kept only when set (absent: the screen's Fondo)
  const sbPhotos = photoSourceOf(c, `${p}.sidebar.photoSource`, sb.photoSource, refs, opts);
  if (sbPhotos) sidebar.photoSource = sbPhotos;
  // the photo cannot be both behind the whole screen and in the sidebar alone
  if (sidebar.fill === 'photo' && background === 'photo') sidebar.fill = 'glass';
  // the grid (always 'fine' once converted above) and "Densidad" (kept only when not the default)
  const grid = CANVAS_GRID_ID;
  const density = P.oneOf(c, `${p}.density`, raw.density, 'normal', CANVAS_DENSITIES);
  const LIM = CANVAS_LIMITS;
  const out = {
    v: 1,
    background,
    dim: Math.round(P.num(c, `${p}.dim`, raw.dim, D.dim, 0, 0.6, false) * 100) / 100,
    scrim: P.oneOf(c, `${p}.scrim`, raw.scrim, D.scrim, CANVAS_SCRIMS),
    color: P.color(c, `${p}.color`, raw.color),
    sidebar,
    defaults: {
      surface: P.oneOf(c, `${p}.defaults.surface`, df.surface, D.defaults.surface, CANVAS_SURFACES),
      radius: P.oneOf(c, `${p}.defaults.radius`, df.radius, D.defaults.radius, CANVAS_RADII),
    },
    touch: P.bool(c, `${p}.touch`, raw.touch, D.touch),
    // "Deslizar para cambiar de pantalla": a swipe goes to the carousel's next or previous screen (with touch on)
    swipe: P.bool(c, `${p}.swipe`, raw.swipe, D.swipe),
    perf: P.oneOf(c, `${p}.perf`, raw.perf, D.perf, ['auto', 'low']),
    portraitAuto: P.bool(c, `${p}.portraitAuto`, raw.portraitAuto, D.portraitAuto),
    grid,
    ...(density === 'compact' ? { density } : {}),
    items: [],
  };

  // ---- items: kind, id, props and style first
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  if (raw.items !== undefined && !Array.isArray(raw.items)) c.err(`${p}.items`, 'expected array');
  const seen = new Set();
  const counts = {};
  const entities = new Set();
  let live = 0;
  const items = [];
  // every card counts towards the cap of cards (CANVAS_LIMITS), the cards inside a Rotativa too
  let cards = 0;
  rawItems.forEach((x, i) => {
    const q = `${p}.items[${i}]`;
    if (!isObj(x)) return c.err(q, 'expected object');
    const k = CANVAS_KINDS[x.kind];
    // a kind this version does not know: dropped quietly (an import from a newer server)
    if (!k) return;
    if (k.reserved) return c.err(`${q}.kind`, 'not available in this version');
    if (!allowed.has(x.kind)) return c.err(`${q}.kind`, 'not available on this server');
    if (cards >= LIM.items) return c.err(`${p}.items`, `too many items (max ${LIM.items})`);
    if (k.perScreen && (counts[x.kind] ?? 0) >= k.perScreen) return c.err(`${q}.kind`, `too many ${x.kind} (max ${k.perScreen})`);
    const props = k.props(c, `${q}.props`, isObj(x.props) ? x.props : {}, refs, opts);
    if (x.kind === 'rotator') {
      // its cards: within the screen's cap of cards and each kind's own cap, with ids of their own (the cards of a
      // group each count, and a group goes whole or not at all)
      props.cards = props.cards.filter((cd, j) => {
        // (a small Rotativa of a group: each of its cards)
        const list = rotatorLeaves([cd]);
        if (cards + list.length >= LIM.items) {
          c.err(`${p}.items`, `too many items (max ${LIM.items})`);
          return false;
        }
        const add = {};
        for (const m of list) add[m.kind] = (add[m.kind] ?? 0) + 1;
        for (const [kk, n] of Object.entries(add)) {
          const cap = CANVAS_KINDS[kk].perScreen;
          if (cap && (counts[kk] ?? 0) + n > cap) {
            c.err(`${q}.props.cards[${j}].kind`, `too many ${kk} (max ${cap})`);
            return false;
          }
        }
        for (const [kk, n] of Object.entries(add)) counts[kk] = (counts[kk] ?? 0) + n;
        cards += list.length;
        return true;
      });
    }
    if (x.kind === 'widget' && !(refs.widgets instanceof Map ? refs.widgets.has(props.widgetId) : false)) return; // its widget was deleted
    // HA entities: at most LIM.haEntities different ones per screen
    for (const e of haEntitiesOf({ kind: x.kind, props })) {
      if (entities.has(e)) continue;
      if (entities.size >= LIM.haEntities) {
        c.err(`${q}.props`, `too many Home Assistant entities (max ${LIM.haEntities})`);
        return;
      }
      entities.add(e);
    }
    // live cameras: the first ones of the screen in the order of its cards, a Rotativa's in its place; the rest show
    // pictures
    for (const cam of x.kind === 'rotator' ? rotatorLeaves(props.cards) : [{ kind: x.kind, props }]) {
      if (cam.kind !== 'ha.camera' || cam.props.mode !== 'live') continue;
      if (live >= LIM.liveCameras) cam.props.mode = 'snapshot';
      else live++;
    }
    counts[x.kind] = (counts[x.kind] ?? 0) + 1;
    cards++;
    let id = typeof x.id === 'string' && CANVAS_ID_RE.test(x.id) && !seen.has(x.id) ? x.id : '';
    if (!id) id = newCanvasId(seen);
    seen.add(id);
    if (x.kind === 'rotator') {
      for (const cd of props.cards) {
        for (const m of rotatorNodes([cd])) {
          if (!CANVAS_ID_RE.test(m.id) || seen.has(m.id)) m.id = newCanvasId(seen);
          seen.add(m.id);
        }
      }
    }
    const item = { id, kind: x.kind, pos: null, style: sanitizeStyle(c, `${q}.style`, x.style, x.kind, props), props };
    if (k.controls) item.interactive = haControls ? P.bool(c, `${q}.interactive`, x.interactive, true) : false;
    if (k.controls) {
      // an entity that looks like a door: two taps always, and it works only once the owner ticked that anyone in
      // the room may use it (`ack`)
      const flagged = itemNames({ kind: x.kind, props }).some((b) => needsConfirm(b.entity.split('.')[0], null, b.entity, b.name));
      item.confirm = flagged || P.bool(c, `${q}.confirm`, x.confirm, false);
      if (P.bool(c, `${q}.ack`, x.ack, false)) item.ack = true;
    }
    // "Ocultar sin borrar": kept in its place, not drawn on the screen
    if (P.bool(c, `${q}.hidden`, x.hidden, false)) item.hidden = true;
    // "Horario": shown only on some days and times (the rule shape of privacy schedules)
    const schedule = readSchedule(c, `${q}.schedule`, x.schedule);
    if (schedule) item.schedule = schedule;
    // "Mostrar solo si": a Home Assistant state or a Valor value decides whether it is drawn now
    const when = readCondition(c, `${q}.when`, x.when, { ha: haConds });
    if (when) {
      if (when.src === 'ha' && when.entity && !entities.has(when.entity)) {
        if (entities.size >= LIM.haEntities) {
          c.err(`${q}.when`, `too many Home Assistant entities (max ${LIM.haEntities})`);
          when.entity = '';
        } else entities.add(when.entity);
      }
      item.when = when;
    }
    // the conditions of a Rotativa's cards (and of its groups): their entities count too
    if (x.kind === 'rotator') {
      const count = (w, path) => {
        if (w?.src !== 'ha' || !w.entity || entities.has(w.entity)) return;
        if (entities.size >= LIM.haEntities) {
          c.err(path, `too many Home Assistant entities (max ${LIM.haEntities})`);
          w.entity = '';
        } else entities.add(w.entity);
      };
      props.cards.forEach((cd, j) => {
        count(cd.when, `${q}.props.cards[${j}].when`);
        // (the cards of a small Rotativa of a group have conditions of their own)
        if (isRotatorGroup(cd)) {
          cd.props.cards.forEach((m, k) => {
            if (isNestedRotator(m)) m.props.cards.forEach((y, l) => count(y.when, `${q}.props.cards[${j}].props.cards[${k}].props.cards[${l}].when`));
          });
        }
      });
    }
    item.pos = readPos(c, `${q}.pos`, x.pos) ?? { zone: 'main', x: 0, y: 0, size: k.def };
    // null: left out of the portrait view last time (derived again below)
    if (!out.portraitAuto && x.portrait !== undefined && x.portrait !== null) item.portrait = readPos(c, `${q}.portrait`, x.portrait);
    items.push({ item, path: q });
  });

  // ---- landscape positions: the sidebar stack, then the main grid
  const sideOn = sidebar.side !== 'none';
  const toMain = (it, key) => {
    const k = kindFor(it.item);
    it.item[key] = { zone: 'main', x: 0, y: 0, size: k.def, moved: true };
  };
  const sideL = [];
  for (const it of items) {
    if (it.item.pos.zone !== 'side') continue;
    if (!sideOn || !CANVAS_KINDS[it.item.kind].side) toMain(it, 'pos');
    else sideL.push(it);
  }
  if (sideL.length > CANVAS_LIMITS.side) {
    c.err(`${p}.items`, `too many items in the sidebar (max ${CANVAS_LIMITS.side})`);
    sideL.sort((a, b) => a.item.pos.order - b.item.pos.order);
    for (const it of sideL.splice(CANVAS_LIMITS.side)) toMain(it, 'pos');
  }
  for (const it of stackSide(c, sideL, 'pos')) toMain(it, 'pos');
  // items moved out of the sidebar look for room after the ones placed by the owner (nearest to the top left)
  const mainL = [...items.filter((it) => it.item.pos.zone === 'main' && !it.item.pos.moved), ...items.filter((it) => it.item.pos.moved)];
  for (const it of mainL) delete it.item.pos.moved;
  const droppedL = placeMain(c, mainL, 'landscape', 'pos', grid);

  // ---- portrait positions (only when the owner arranged portrait by hand)
  let kept = items.filter((it) => !droppedL.has(it.item.id));
  if (!out.portraitAuto) {
    const derived = new Map(deriveCanvasPortrait(kept.map((it) => it.item), sidebar, grid).placed.map((d) => [d.id, d.pos]));
    for (const it of kept) {
      if (!it.item.portrait) it.item.portrait = derived.get(it.item.id) ?? null;
      if (!it.item.portrait) continue;
      if (it.item.portrait.zone === 'side' && (!sideOn || !CANVAS_KINDS[it.item.kind].side)) toMain(it, 'portrait');
    }
    const sideP = kept.filter((it) => it.item.portrait?.zone === 'side');
    for (const it of sideP.splice(CANVAS_LIMITS.side)) toMain(it, 'portrait');
    for (const it of stackSide(c, sideP, 'portrait')) toMain(it, 'portrait');
    const mainP = [...kept.filter((it) => it.item.portrait?.zone === 'main' && !it.item.portrait.moved), ...kept.filter((it) => it.item.portrait?.moved)];
    for (const it of mainP) delete it.item.portrait.moved;
    // a portrait spot that cannot be found leaves the item out of the portrait view (it stays on landscape)
    const pc = { err: (path, m) => warnOf(c, `${path}.portrait`, m), warn: (path, m) => warnOf(c, path, m) };
    const droppedP = placeMain(pc, mainP.map((it) => ({ item: it.item, path: it.path })), 'portrait', 'portrait', grid);
    for (const it of kept) if (droppedP.has(it.item.id) || !it.item.portrait) it.item.portrait = null;
  }
  kept = kept.map((it) => it.item);
  for (const it of kept) if (it.portrait === undefined) delete it.portrait;
  out.items = kept;
  return out;
}

// ---- conditions ("Mostrar solo si") -------------------------------------------------------------------------------

/**
 * An item's condition: { src: 'ha', entity, op, value } or { src: 'value', key, op, value }, or null. `op` is eq, ne,
 * gt or lt; `value` is text (a number for gt and lt). An entity or a key not chosen yet ('') keeps the condition
 * while it is being written, and it shows the item. `ha: false` (Marco Cloud): only Valor conditions.
 */
export function readCondition(c, p, raw, { ha = true } = {}) {
  if (raw === undefined || raw === null) return null;
  if (!isObj(raw)) {
    c.err(p, 'expected object');
    return null;
  }
  const op = P.oneOf(c, `${p}.op`, raw.op, 'eq', CONDITION_OPS);
  const v0 = typeof raw.value === 'number' && Number.isFinite(raw.value) ? String(raw.value) : typeof raw.value === 'boolean' ? String(raw.value) : raw.value;
  const value = P.str(c, `${p}.value`, v0, '', 60).trim();
  if ((op === 'gt' || op === 'lt') && condNum(value) === null) {
    c.err(`${p}.value`, 'expected a number');
    return null;
  }
  if (raw.src === 'ha') {
    if (!ha) {
      c.err(`${p}.src`, 'not available on this server');
      return null;
    }
    return { src: 'ha', entity: P.entity(c, `${p}.entity`, raw.entity, null), op, value };
  }
  if (raw.src === 'value') {
    let key = P.str(c, `${p}.key`, raw.key, '', 40).trim();
    if (key && !VALUE_KEY_RE.test(key)) {
      c.err(`${p}.key`, 'invalid key (a-z, 0-9, _ . -)');
      key = '';
    }
    return { src: 'value', key, op, value };
  }
  c.err(`${p}.src`, 'must be one of ha, value');
  return null;
}

/** A number written as text ('21.5', '21,5', '-3'), or null. */
function condNum(v) {
  const s = String(v ?? '').trim();
  if (!/^-?\d+(?:[.,]\d+)?$/.test(s)) return null;
  const n = Number(s.replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
const TRUE_WORDS = ['true', 'on', '1', 'yes', 'si', 'sí'];
const FALSE_WORDS = ['false', 'off', '0', 'no'];

/**
 * True when `when` holds for `raw` (a Home Assistant state string, or a Valor value): equals and not equals compare
 * numbers as numbers and text without case (a Valor true/false also matches on/off), above and below need numbers.
 * A Valor list is its number of items ("above 0": the list has something in it).
 * Nothing known (null or undefined) never holds, so the item stays hidden until its state comes. A condition with
 * no entity or key yet always holds.
 */
export function conditionMet(when, raw) {
  if (!when) return true;
  if ((when.src === 'ha' && !when.entity) || (when.src === 'value' && !when.key)) return true;
  if (raw === undefined || raw === null) return false;
  if (Array.isArray(raw)) raw = raw.length;
  const want = String(when.value ?? '').trim();
  if (typeof raw === 'boolean') {
    const w = want.toLowerCase();
    const is = TRUE_WORDS.includes(w) ? true : FALSE_WORDS.includes(w) ? false : null;
    if (when.op === 'gt' || when.op === 'lt') return false;
    const eq = is !== null && is === raw;
    return when.op === 'eq' ? eq : !eq;
  }
  const got = String(raw).trim();
  const a = condNum(got);
  const b = condNum(want);
  if (when.op === 'gt' || when.op === 'lt') {
    if (a === null || b === null) return false;
    return when.op === 'gt' ? a > b : a < b;
  }
  const eq = a !== null && b !== null ? a === b : got.toLowerCase() === want.toLowerCase();
  return when.op === 'eq' ? eq : !eq;
}

/** The entities the conditions of a screen's items read (shown items only). */
export function conditionEntities(screen) {
  const out = new Set();
  if (screen?.layout?.preset !== 'canvas') return out;
  for (const it of canvasCards(screen.canvas?.items)) {
    if (it.hidden) continue;
    // (a Rotativa's card: the Rotativa's condition is read with the Rotativa itself)
    for (const w of it.parent ? [it.own, it.inner] : [it.when]) if (w?.src === 'ha' && w.entity) out.add(w.entity);
  }
  return out;
}

/** The Valor keys the conditions of a screen's items read (shown items only). */
export function conditionKeys(screen) {
  const out = new Set();
  if (screen?.layout?.preset !== 'canvas') return out;
  for (const it of canvasCards(screen.canvas?.items)) {
    if (it.hidden) continue;
    for (const w of it.parent ? [it.own, it.inner] : [it.when]) if (w?.src === 'value' && w.key) out.add(w.key);
  }
  return out;
}

/**
 * The items of a screen its conditions hide right now: `ha(entity)` gives the entity's state string (null when not
 * known), `value(key)` a Valor value (null when none). On a private screen every item with a condition is hidden
 * (what it would say about the house is not shown either). The cards of a Rotativa its condition hides are in it too,
 * and so is a card of a Rotativa its own condition hides (the Rotativa skips it).
 */
export function conditionHidden(screen, { ha = () => null, value = () => null, isPrivate = false } = {}) {
  const out = new Set();
  if (screen?.layout?.preset !== 'canvas') return out;
  for (const it of canvasCards(screen.canvas?.items)) {
    if (it.hidden) continue;
    for (const w of [it.when, it.own, it.inner]) {
      if (!w || (w.src === 'ha' && !w.entity) || (w.src === 'value' && !w.key)) continue;
      if (isPrivate || !conditionMet(w, w.src === 'ha' ? ha(w.entity) : value(w.key))) out.add(it.id);
    }
  }
  return out;
}

// ---- visibility schedule ("Horario") --------------------------------------------------------------------------

const HHMM_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

/**
 * An item's visibility schedule: up to ITEM_SCHEDULE_MAX windows { id, enabled, days, from, to } (days 0 = Sunday,
 * [] = every day; `to < from` crosses midnight and belongs to the day it starts), the rule shape of privacy
 * schedules. null when there is none (an empty list too).
 */
export function readSchedule(c, p, raw) {
  if (raw === undefined || raw === null) return null;
  if (!Array.isArray(raw)) {
    c.err(p, 'expected array');
    return null;
  }
  if (raw.length > ITEM_SCHEDULE_MAX) c.err(p, `too many time windows (max ${ITEM_SCHEDULE_MAX})`);
  const out = [];
  const seen = new Set();
  raw.slice(0, ITEM_SCHEDULE_MAX).forEach((r, i) => {
    const q = `${p}[${i}]`;
    if (!isObj(r)) return c.err(q, 'expected object');
    let id = typeof r.id === 'string' && /^p_[A-Za-z0-9_-]{1,40}$/.test(r.id) && !seen.has(r.id) ? r.id : '';
    for (let n = out.length; !id; n++) if (!seen.has(`p_${n}`)) id = `p_${n}`;
    seen.add(id);
    const hhmm = (k, d) => {
      const v = r[k];
      if (v === undefined || v === null || v === '') return d;
      if (typeof v === 'string' && HHMM_RE.test(v)) return v;
      c.err(`${q}.${k}`, 'expected HH:MM');
      return d;
    };
    let days = [];
    if (r.days !== undefined && r.days !== null) {
      if (!Array.isArray(r.days)) c.err(`${q}.days`, 'expected array');
      else days = [...new Set(r.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
    }
    const rule = { id, enabled: P.bool(c, `${q}.enabled`, r.enabled, true), days, from: hhmm('from', '08:00'), to: hhmm('to', '20:00') };
    if (rule.from === rule.to) c.err(`${q}.to`, 'must differ from `from`');
    out.push(rule);
  });
  return out.length ? out : null;
}

/** True when an item's schedule lets it show at `now` in `tz` (no schedule, or every window paused: always). */
export function scheduleOn(item, now = new Date(), tz = 'UTC') {
  const rules = enabledWindows(item?.schedule);
  if (!rules.length) return true;
  return windowState(rules, now, tz).active;
}

/** The ids of a screen's items (and Rotativa cards) their schedule hides at `now` (items hidden by hand are not counted). */
export function scheduleHidden(screen, now = new Date(), tz = 'UTC') {
  const out = new Set();
  if (screen?.layout?.preset !== 'canvas') return out;
  for (const it of canvasCards(screen.canvas?.items)) if (!it.hidden && !scheduleOn(it, now, tz)) out.add(it.id);
  return out;
}

/** The next instant (ms) after `now` where a schedule of a screen's items starts or ends, or null. */
export function scheduleNext(screen, now = new Date(), tz = 'UTC') {
  if (screen?.layout?.preset !== 'canvas') return null;
  let best = null;
  for (const it of screen.canvas?.items ?? []) {
    if (it.hidden) continue;
    const n = nextWindowBoundary(enabledWindows(it.schedule), now, tz);
    if (n !== null && (best === null || n < best)) best = n;
  }
  return best;
}

/** Every HA entity id an item binds (empty for other kinds). */
export function haEntitiesOf(item) {
  const p = item.props || {};
  const out = [];
  const add = (e) => {
    if (typeof e === 'string' && e) out.push(e);
  };
  // a Rotativa: the entities of its cards (a group's too)
  if (item.kind === 'rotator') return rotatorLeaves(p.cards).flatMap((cd) => (cd.kind !== 'rotator' ? haEntitiesOf({ kind: cd.kind, props: cd.props }) : []));
  if (!item.kind?.startsWith('ha.') && item.kind !== 'html') return out;
  add(p.entity);
  add(p.entity2);
  add(p.showWhen);
  for (const r of p.rows ?? []) add(r.entity);
  for (const s of p.series ?? []) add(s.entity);
  for (const b of p.buttons ?? []) add(b.entity);
  for (const b of item.kind === 'html' ? p.bind ?? [] : []) add(b.entity);
  return out;
}

// ---- portrait derivation -----------------------------------------------------------------------------------------

/**
 * The portrait arrangement derived from the landscape one (canvas.portraitAuto): main items by (y, x) at the first
 * free spot of the 16×24 grid, keeping their size (their own box at most the grid's width,
 * else their named size, else the kind's default, else 's'); sidebar items keep their place
 * in the stack. Deterministic, so the admin, the server and the display agree. Returns { placed: [{ id, pos }],
 * omitted: [id] } (items that do not fit).
 */
export function deriveCanvasPortrait(items, _sidebar, grid = 'fine') {
  const g = gridOf(grid);
  const occ = makeOccupancy('portrait', g);
  const placed = [];
  const omitted = [];
  const main = items.filter((it) => it.pos?.zone === 'main').slice().sort((a, b) => a.pos.y - b.pos.y || a.pos.x - b.pos.x);
  // a photo with cards over it on landscape stays under them on portrait; one with no card over it is placed among
  // the cards like any other (what a photo saved without "Detrás de las otras tarjetas" always got)
  const covered = new Set(main.filter((it) => isBehind(it) && photoCovered(main, it, g)).map((it) => it.id));
  for (const it of main) {
    const k = kindFor(it);
    const named = [...new Set([it.pos.size, k?.def, 's'].filter((s) => s && (!k || k.sizes.includes(s) || s === 's')))];
    // a box of its own keeps its cells (at most the 8 columns) before the named sizes are tried
    const tries = [...(Number.isInteger(it.pos.w) && k ? [boxOf(k, Math.min(it.pos.w, gridDims('portrait', g).cols), it.pos.h, 'portrait', g)] : []), ...named.map((size) => ({ size }))];
    let done = false;
    for (const box of tries) {
      const [w, h] = posCells(box, 'portrait', g);
      // under the other cards: where it was, inside the grid, taking no cells
      if (covered.has(it.id)) {
        const { cols, rows } = gridDims('portrait', g);
        if (w > cols || h > rows) continue;
        placed.push({ id: it.id, pos: { zone: 'main', x: Math.min(it.pos.x, cols - w), y: Math.min(it.pos.y, rows - h), ...box } });
        done = true;
        break;
      }
      const spot = firstFree(occ, w, h);
      if (!spot) continue;
      occupy(occ, it.id, spot.x, spot.y, w, h);
      placed.push({ id: it.id, pos: { zone: 'main', x: spot.x, y: spot.y, ...box } });
      done = true;
      break;
    }
    if (!done) omitted.push(it.id);
  }
  for (const it of items) if (it.pos?.zone === 'side') placed.push({ id: it.id, pos: { ...it.pos } });
  return { placed, omitted };
}

/** True when a main card that is not a photo shares a cell with the photo `ph` on landscape. */
function photoCovered(main, ph, g) {
  const [pw, phh] = posCells(ph.pos, 'landscape', g);
  return main.some((it) => {
    if (it === ph || isBehind(it)) return false;
    const [w, h] = posCells(it.pos, 'landscape', g);
    return it.pos.x < ph.pos.x + pw && ph.pos.x < it.pos.x + w && it.pos.y < ph.pos.y + phh && ph.pos.y < it.pos.y + h;
  });
}

// ---- screens saved on the legacy grid ----------------------------------------------------------------------------

/**
 * A stored canvas on the grid of 0.17. A legacy one (saved before: no `grid`, or 'normal', 12×8 and 8×12 cells) gets
 * every main-grid position and box doubled, in both orientations (a portrait arranged by hand too), and grid 'fine':
 * the same rectangles on the screen, so it looks exactly as it did. Sidebar spans, the cards inside a Rotativa and
 * everything else stay. Any other canvas comes back as it is, so it is idempotent. It reads raw input too (a file,
 * an old client): what is not a number is left for the validation. Never changes its argument.
 */
export function upgradeCanvasGrid(cv) {
  if (!isLegacyCanvas(cv)) return cv;
  const out = { ...cv, grid: CANVAS_GRID_ID };
  if (!Array.isArray(cv.items)) return out;
  const num = (v) => typeof v === 'number' && Number.isFinite(v);
  out.items = cv.items.map((it) => {
    if (!isObj(it)) return it;
    const x = { ...it };
    for (const key of ['pos', 'portrait']) {
      const p = it[key];
      if (!isObj(p) || p.zone === 'side') continue;
      const q = { ...p };
      if (num(q.x)) q.x = Math.round(q.x) * 2;
      if (num(q.y)) q.y = Math.round(q.y) * 2;
      // a box of its own (whole cells; the legacy grid was at most 12 wide or high, larger ones were clamped there)
      for (const n of ['w', 'h']) if (Number.isInteger(q[n]) && q[n] >= 1 && q[n] <= 24) q[n] = Math.min(q[n], 12) * 2;
      x[key] = q;
    }
    return x;
  });
  return out;
}

// ---- projection --------------------------------------------------------------------------------------------------

/** Short, stable hash (FNV-1a, 32 bits, hex). */
function fnv(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/**
 * Walk an item's HA bindings in alias order: `fn(entity)` returns what goes in its place. The n-th bound entity
 * (empty ones skipped) is alias `${itemId}:${n}`, in this order: entity, entity2, showWhen, rows, series, buttons, bind.
 * projectCanvas and itemAliases both use it, so the server, the admin and the display agree on every alias.
 */
function mapEntities(item, fn) {
  const p = structuredClone(item.props ?? {});
  if ('entity' in p) p.entity = fn(p.entity);
  if ('entity2' in p) p.entity2 = fn(p.entity2);
  if ('showWhen' in p) p.showWhen = fn(p.showWhen);
  if (Array.isArray(p.rows)) p.rows = p.rows.map((r) => ({ ...r, entity: fn(r.entity) }));
  if (Array.isArray(p.series)) p.series = p.series.map((s) => ({ ...s, entity: fn(s.entity) }));
  if (Array.isArray(p.buttons)) p.buttons = p.buttons.map((b) => ({ ...b, entity: fn(b.entity) }));
  if (Array.isArray(p.bind)) p.bind = p.bind.map((b) => (b.entity ? { ...b, entity: fn(b.entity) } : b));
  return p;
}

/** The bound entities of an item in alias order, each with the name the owner gave it there (or ''). */
export function itemNames(item) {
  const p = item?.props ?? {};
  const out = [];
  const add = (e, name) => {
    if (typeof e === 'string' && e) out.push({ entity: e, name: typeof name === 'string' ? name : '' });
  };
  if (!item?.kind || (!item.kind.startsWith('ha.') && item.kind !== 'html')) return out;
  add(p.entity, p.name);
  add(p.entity2, '');
  add(p.showWhen, '');
  for (const r of Array.isArray(p.rows) ? p.rows : []) add(r?.entity, r?.name);
  for (const s of Array.isArray(p.series) ? p.series : []) add(s?.entity, s?.label);
  for (const b of Array.isArray(p.buttons) ? p.buttons : []) add(b?.entity, b?.label);
  for (const b of item.kind === 'html' && Array.isArray(p.bind) ? p.bind : []) add(b?.entity, '');
  return out;
}

/** Replace an item's HA entity ids with aliases `${itemId}:${n}` (the display never sees an entity id). */
function aliasEntities(item) {
  let n = 0;
  return mapEntities(item, (e) => (e ? { a: `${item.id}:${n++}`, d: e.split('.')[0] } : null));
}

/**
 * The aliases of an item's HA entities, in the order projectCanvas numbers them: [{ alias, entity, slot }] (slot =
 * n). Only ha.* and html items bind entities.
 */
export function itemAliases(item) {
  const out = [];
  if (!item?.kind || (!item.kind.startsWith('ha.') && item.kind !== 'html')) return out;
  mapEntities(item, (e) => {
    if (typeof e === 'string' && e) out.push({ alias: `${item.id}:${out.length}`, entity: e, slot: out.length });
    return e;
  });
  return out;
}

/**
 * The `canvas` block of a display config: null unless the screen's layout is 'canvas'. Entity ids, HA URLs and
 * pictures never leave the server (aliases instead); private screens get placeholders for HA, cameras, values,
 * per-person calendars and custom cards; kinds this server does not allow get disabled 'feature'. Pure: only the
 * config decides it (the admin preview runs it too).
 * `opts` = { isPrivate, canvasKinds, haControls, members: [{ id, calendarId }], screens: [{ id, name }], trusted,
 * cameras (config.cameras), south (the household is south of the equator: the Luna card) }.
 * `taps` (the navigation cards and the swipe) needs the screen's touch switch, not private, and `trusted` not false.
 */
export function projectCanvas(screen, opts = {}) {
  if (screen?.layout?.preset !== 'canvas') return null;
  // (a canvas stored on the legacy grid and not read through the validation yet: converted here too)
  const cv = upgradeCanvasGrid(screen.canvas ?? defaultCanvas());
  const allowed = new Set(opts.canvasKinds ?? DEFAULT_CANVAS_KINDS);
  const priv = !!opts.isPrivate;
  const haControls = opts.haControls !== false;
  const touch = !!cv.touch && haControls && !priv;
  // the navigation cards and the swipe (no Home Assistant involved, so Marco Cloud has them too): touch on, not
  // private, and a display the server trusts (`trusted` false: open mode from outside the local network)
  const taps = !!cv.touch && !priv && opts.trusted !== false;
  const names = new Map((opts.screens ?? []).map((s) => [s.id, s.name]));
  const derived = cv.portraitAuto ? new Map(deriveCanvasPortrait(cv.items, cv.sidebar).placed.map((d) => [d.id, d.pos])) : null;
  const members = new Map((opts.members ?? []).map((m) => [m.id, m.calendarId ?? null]));
  const cams = new Map((opts.cameras ?? []).map((x) => [x.id, x]));
  // the schedules decide at `now` in the screen's zone; the display asks again at the next change (`next`)
  const now = opts.now ?? new Date();
  const tz = opts.tz || 'UTC';
  const offNow = scheduleHidden(screen, now, tz);
  const nextMs = scheduleNext(screen, now, tz);
  /** An item's props as the display gets them (aliases for entities, the people's calendars, a target's name). */
  const propsOf = (it) => {
    let props = it.kind.startsWith('ha.') || it.kind === 'html' ? aliasEntities(it) : structuredClone(it.props);
    // per person: the members chosen become the calendars shown as columns (members without a calendar are left out)
    if (it.kind === 'calendar.people') {
      const { memberIds, ...rest } = props;
      props = { ...rest, columns: memberIds ? memberIds.map((id) => members.get(id)).filter(Boolean) : null };
    }
    // a photo card's own photo options without its special backgrounds (their words name events): /api/photos?for=
    // applies them, the display only learns that there are some
    if (it.kind === 'photo' && props.photoSource) props = { ...props, photoSource: displayPhotoSource(props.photoSource) };
    // the target's name (the button's text when it has none of its own); a deleted screen is no target
    if (it.kind === 'nav.button' && props.target && props.target !== NAV_HOME) {
      if (opts.screens && !names.has(props.target)) props = { ...props, target: '' };
      else props = { ...props, targetName: names.get(props.target) ?? '' };
    }
    if (it.kind === 'moon') props = { ...props, south: opts.south === true };
    // Trayectos: what the card draws (route ids, names, modes, the display options) and `sig`, never the addresses
    // or the schedules; the display asks GET /api/display/commute?item=<id>&v=<sig> and the server reads the routes
    if (it.kind === 'commute') props = { look: props.look ?? 'auto', ...displayCommuteOptions(props), sig: commuteSig(props) };
    // a Marco camera (#57): its name, type and how it plays (core/cameraCore.js displayCamera), never a snapshot or
    // MJPEG address; a camera this config does not have any more is none
    if (it.kind === 'ha.camera' && props.camera) {
      const cam = cams.get(props.camera);
      props = cam ? { ...props, cam: displayCamera(cam) } : { ...props, camera: '' };
    }
    return props;
  };
  /** Why the display draws a placeholder instead of a card ('feature', 'privacy'), or ''. */
  const offOf = (kind) => {
    const k = CANVAS_KINDS[kind];
    if (!k || !allowed.has(kind) || k.reserved) return 'feature';
    if (priv && k.private) return 'privacy';
    return '';
  };
  // hidden items (by hand or by their schedule) keep their cells (the derivation above counts them) but are not sent
  const items = cv.items.filter((it) => !it.hidden && !offNow.has(it.id)).map((it) => {
    const k = CANVAS_KINDS[it.kind];
    let props = propsOf(it);
    // a Rotativa: each card as the display gets an item (its props, a placeholder where it may not show, a hash); a
    // group as { id, kind: 'group', props: { dir, cards }, when?, v } with its cards projected the same way
    if (it.kind === 'rotator') {
      const card = (cd) => {
        const off = offOf(cd.kind);
        const x = { id: cd.id, kind: cd.kind, props: off ? {} : propsOf(cd) };
        if (off) x.disabled = off;
        x.v = fnv(JSON.stringify([x.kind, x.props, x.disabled ?? '']));
        return x;
      };
      /**
       * A card or group with its own condition: which feed says whether it is skipped now (as an item's), and its hash.
       * `hold` only where that condition can turn off (one with nothing chosen yet always holds) and there is a card to
       * show.
       */
      const cond = (cd, x) => {
        if (cd.when && (cd.when.src === 'ha' ? cd.when.entity : cd.when.key)) x.when = { src: cd.when.src };
        if (cd.hold === true && !x.disabled && rotatorHoldOk(x)) x.hold = true;
        x.v = fnv(JSON.stringify([x.kind, x.props, x.disabled ?? '', ...(x.when ? [x.when.src] : []), ...(x.hold ? ['hold'] : [])]));
        return x;
      };
      // (a small Rotativa of a group: { id, kind: 'rotator', props: { cards, everySec, dots, transition, swipeOnly? }, v }, its cards as above)
      const member = (m) => {
        if (!isNestedRotator(m)) return card(m);
        const x = { id: m.id, kind: 'rotator', props: { everySec: m.props.everySec, dots: m.props.dots, transition: m.props.transition ?? 'fade', ...(m.props.swipeOnly === true ? { swipeOnly: true } : {}), cards: (m.props.cards ?? []).map((y) => cond(y, card(y))) } };
        x.v = fnv(JSON.stringify([x.kind, x.props]));
        return x;
      };
      props.cards = (it.props?.cards ?? []).map((cd) => cond(cd, isRotatorGroup(cd) ? { id: cd.id, kind: ROTATOR_GROUP, props: { dir: cd.props.dir, cards: cd.props.cards.map(member) } } : card(cd)));
    }
    const portrait = derived ? derived.get(it.id) ?? null : it.portrait ?? null;
    const out = {
      id: it.id, kind: it.kind, pos: it.pos, portrait, style: it.style,
      interactive: !!(k?.controls && it.interactive !== false && touch),
      props,
    };
    if (it.confirm) out.confirm = true;
    // which feed says whether it is drawn now (never the entity or the key: the server works it out)
    if (it.when && (it.when.src === 'ha' ? it.when.entity : it.when.key)) out.when = { src: it.when.src };
    const off = offOf(it.kind);
    if (off) out.disabled = off;
    if (out.disabled) out.props = {};
    out.v = fnv(JSON.stringify([out.kind, out.props, out.style, out.pos, out.portrait, out.interactive, out.disabled ?? '', ...(out.when ? [out.when.src] : [])]));
    return out;
  });
  const { items: _i, touch: _t, ...rest } = cv;
  const out = { ...structuredClone(rest), orientation: screen.screen?.orientation ?? 'auto', touch, taps, swipe: taps && !!cv.swipe, items };
  // the sidebar's own photo options, the same way as a photo card's
  if (out.sidebar?.photoSource) out.sidebar.photoSource = displayPhotoSource(out.sidebar.photoSource);
  if (nextMs !== null) out.next = new Date(nextMs).toISOString();
  // (a Cámara card of a Marco camera needs no Home Assistant)
  const needsHa = (x) => x.kind.startsWith('ha.') && !x.disabled && !(x.kind === 'ha.camera' && x.props?.camera);
  if (opts.haOff && items.some((it) => needsHa(it) || (it.kind === 'rotator' && rotatorLeaves(it.props.cards).some(needsHa)))) out.haOff = true;
  return out;
}

/** The data items (market, sports, stocks, currency) a screen shows, hidden ones left out. */
export function canvasDataItems(screen, { now = new Date(), tz = 'UTC' } = {}) {
  if (screen?.layout?.preset !== 'canvas') return [];
  return canvasCards(screen.canvas?.items).filter((it) => !it.hidden && DATA_KIND_IDS.includes(it.kind) && scheduleOn(it, now, tz));
}

/**
 * The "now playing" accounts a screen shows, no repeats: the Sonando ahora cards of a Personalizado screen (shown ones,
 * inside a Rotativa too), or the line under the clock of any other layout (screen.nowPlaying).
 */
export function nowPlayingAccounts(screen, { now = new Date(), tz = 'UTC' } = {}) {
  const out = [];
  const add = (id) => {
    if (typeof id === 'string' && NOW_PLAYING_ACCOUNT_RE.test(id) && !out.includes(id)) out.push(id);
  };
  if (screen?.layout?.preset === 'canvas') {
    for (const it of canvasCards(screen.canvas?.items)) if (it.kind === 'nowplaying' && !it.hidden && !it.disabled && scheduleOn(it, now, tz)) add(it.props?.account);
  } else add(screen?.screen?.nowPlaying);
  return out;
}

/**
 * The Trayectos card `itemId` of a screen as its saved card (canvasCards: on the screen, in a Rotativa, in a group),
 * only while it shows: the screen is a Personalizado one, the card is not hidden by hand (nor its Rotativa) and its
 * schedule lets it show at `now` in `tz`. Else null. Conditions and privacy are the server's to check on top
 * (canvasConditions.js hiddenItems, privacy.js): GET /api/display/commute asks Google for nothing else.
 */
export function commuteCardOf(screen, itemId, { now = new Date(), tz = 'UTC' } = {}) {
  if (screen?.layout?.preset !== 'canvas' || typeof itemId !== 'string' || !CANVAS_ID_RE.test(itemId)) return null;
  const it = canvasCards(screen.canvas?.items).find((x) => x.id === itemId);
  if (!it || it.kind !== 'commute' || it.hidden || !scheduleOn(it, now, tz)) return null;
  return it;
}

/**
 * The "Salir del kiosko" or "Apagar" card `itemId` (of `kind`, POWER_KINDS) of a screen, only while it shows: a
 * Personalizado screen, the card not hidden by hand and its schedule on at `now` in `tz`. Else null. Touch, privacy
 * and conditions are the route's to check on top (routes/power.js).
 */
export function powerCardOf(screen, itemId, kind, { now = new Date(), tz = 'UTC' } = {}) {
  if (screen?.layout?.preset !== 'canvas' || typeof itemId !== 'string' || !CANVAS_ID_RE.test(itemId)) return null;
  if (!Object.values(POWER_KINDS).includes(kind)) return null;
  const it = canvasCards(screen.canvas?.items).find((x) => x.id === itemId);
  if (!it || it.kind !== kind || it.hidden || !scheduleOn(it, now, tz)) return null;
  return it;
}

/** Widget ids (config.widgets) the canvas of a screen shows ('widget' items), in item order, no repeats. */
export function canvasWidgetIds(screen, { now = new Date(), tz = 'UTC' } = {}) {
  if (screen?.layout?.preset !== 'canvas') return [];
  return [...new Set(canvasCards(screen.canvas?.items).filter((it) => it.kind === 'widget' && !it.hidden && it.props?.widgetId && scheduleOn(it, now, tz)).map((it) => it.props.widgetId))];
}

/** Screen ids the "Ir a pantalla" cards of a screen go to (shown ones; 'home' and unchosen left out), no repeats. */
export function navTargets(screen) {
  if (screen?.layout?.preset !== 'canvas') return [];
  const out = [];
  for (const it of screen.canvas?.items ?? []) {
    const t = it.kind === 'nav.button' && !it.hidden ? it.props?.target : '';
    if (typeof t === 'string' && t && t !== NAV_HOME && !out.includes(t)) out.push(t);
  }
  return out;
}

/**
 * How far ahead the canvas calendars need events (days from today): the longest of the month grids (weeks, 'auto' =
 * 6), the agendas, the per-person views, the next-events and highlights cards and the birthdays card (a month);
 * capped at 6 weeks. 0 = no calendar item.
 */
export function canvasEventsNeed(canvas) {
  let days = 0;
  for (const it of canvasCards(canvas?.items)) {
    const p = it.props || {};
    if (it.kind === 'calendar.month') days = Math.max(days, (p.weeks === 'auto' || !p.weeks ? 6 : p.weeks) * 7 + 7);
    else if (it.kind === 'calendar.week') days = Math.max(days, 8);
    else if (it.kind === 'calendar.agenda') days = Math.max(days, (p.days || 7) + 1);
    else if (it.kind === 'calendar.people') days = Math.max(days, (p.days || 2) + 1);
    else if (it.kind === 'calendar.today' || it.kind === 'calendar.next' || it.kind === 'highlights') days = Math.max(days, 3);
    // upcoming birthdays: the next month of the birthdays calendar
    else if (it.kind === 'birthdays') days = Math.max(days, 32);
  }
  return Math.min(42, days);
}

// ---- templates ---------------------------------------------------------------------------------------------------

const M = (x, y, size) => ({ zone: 'main', x, y, size });
const S = (order, span) => ({ zone: 'side', order, span });
const NONE = { surface: 'none' };

/**
 * Starting points of the builder (data only), positions in grid cells (24×16). Items have no ids: canvasFromTemplate
 * gives them fresh ones.
 * `requires.ha`: offered only with Home Assistant connected. Names are Spanish keys of the admin dictionaries.
 */
export const CANVAS_TEMPLATES = [
  {
    id: 'calendarWeather', name: 'Calendario y tiempo',
    canvas: {
      background: 'ambient',
      items: [
        { kind: 'calendar.month', pos: M(0, 0, 'xl') },
        { kind: 'clock.digital', pos: M(16, 0, 'm') },
        { kind: 'weather.now', pos: M(16, 6, 'm') },
        { kind: 'weather.forecast', pos: M(0, 12, 'w') },
        { kind: 'calendar.next', pos: M(12, 12, 'w') },
      ],
    },
  },
  {
    id: 'kitchen', name: 'Cocina',
    canvas: {
      background: 'ambient',
      items: [
        { kind: 'calendar.agenda', pos: M(0, 0, 't') },
        { kind: 'todo', pos: M(6, 0, 't') },
        { kind: 'clock.digital', pos: M(12, 0, 's') },
        { kind: 'weather.now', pos: M(18, 0, 's') },
        { kind: 'countdowns', pos: M(12, 4, 'w') },
        { kind: 'calendar.next', pos: M(0, 8, 'w') },
        { kind: 'weather.forecast', pos: M(12, 8, 'w') },
        { kind: 'message', pos: M(0, 12, 'w') },
        { kind: 'news', pos: M(12, 12, 'w') },
      ],
    },
  },
  {
    id: 'photoFrame', name: 'Marco de fotos',
    canvas: {
      background: 'photo',
      items: [
        { kind: 'clock.digital', pos: M(0, 12, 'w'), style: NONE },
        { kind: 'calendar.next', pos: M(12, 12, 's') },
        { kind: 'weather.now', pos: M(20, 12, 'xs'), style: NONE },
      ],
    },
  },
  {
    id: 'halfHalf', name: 'Mitad y mitad',
    canvas: {
      background: 'ambient',
      sidebar: { side: 'left', size: 'wide', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'weather.now', pos: S(1, 3) },
        { kind: 'countdowns', pos: S(2, 'fill') },
        { kind: 'calendar.month', pos: M(0, 0, 'full') },
      ],
    },
  },
  {
    id: 'calendarOnly', name: 'Solo calendario',
    canvas: {
      background: 'ambient',
      items: [{ kind: 'calendar.month', pos: M(0, 0, 'full') }],
    },
  },
  {
    id: 'bedroom', name: 'Dormitorio',
    canvas: {
      background: 'solid', color: '#0a0a0f',
      items: [
        { kind: 'clock.analog', pos: M(4, 0, 'xl'), style: NONE, props: { face: 'minimal', seconds: false } },
        { kind: 'calendar.agenda', pos: M(4, 12, 's'), props: { days: 2, compact: true } },
        { kind: 'weather.now', pos: M(16, 12, 'xs'), style: NONE },
      ],
    },
  },
  {
    id: 'homePanel', name: 'Panel de casa', requires: { ha: true },
    canvas: {
      background: 'ambient',
      items: [
        { kind: 'clock.digital', pos: M(0, 0, 'm') },
        { kind: 'ha.climate', pos: M(8, 0, 'm') },
        { kind: 'ha.light', pos: M(16, 0, 'xs') },
        { kind: 'ha.light', pos: M(20, 0, 'xs') },
        { kind: 'ha.light', pos: M(16, 4, 'xs') },
        { kind: 'ha.chart', pos: M(0, 6, 'w') },
        { kind: 'ha.camera', pos: M(12, 8, 'l') },
      ],
    },
  },
  {
    id: 'bento', name: 'Bento',
    canvas: {
      background: 'ambient',
      items: [
        { kind: 'clock.digital', pos: M(0, 0, 'm') },
        { kind: 'calendar.month', pos: M(8, 0, 'l') },
        { kind: 'weather.now', pos: M(20, 0, 'xs') },
        { kind: 'date', pos: M(20, 4, 'xs') },
        { kind: 'calendar.agenda', pos: M(0, 6, 'm'), props: { days: 3, compact: true } },
        { kind: 'weather.forecast', pos: M(8, 8, 'w') },
        { kind: 'calendar.next', pos: M(20, 8, 'xs') },
        { kind: 'todo', pos: M(0, 12, 's') },
        { kind: 'news', pos: M(6, 12, 'w') },
        { kind: 'countdowns', pos: M(18, 12, 's') },
      ],
    },
  },
  {
    id: 'cinematic', name: 'Cinemático',
    canvas: {
      background: 'photo', dim: 0.25,
      items: [
        { kind: 'clock.digital', pos: M(0, 8, 'l'), style: NONE, props: { weight: 'light' } },
        { kind: 'calendar.next', pos: M(12, 12, 'w'), props: { count: 2 } },
        { kind: 'weather.now', pos: M(20, 0, 'xs'), style: NONE, props: { meta: false } },
      ],
    },
  },
  { id: 'blank', name: 'En blanco', canvas: { items: [] } },
  // ---- one per existing design (layout.preset), as close as the grid allows (DESIGN_TEMPLATES maps them)
  {
    id: 'design.bigCalendar', name: 'Calendario grande', group: 'design',
    canvas: {
      background: 'photo', sidebar: { side: 'left', size: 'normal', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'weather.now', pos: S(1, 2) },
        { kind: 'news', pos: S(2, 'fill') },
        { kind: 'calendar.month', pos: M(0, 0, 'full') },
      ],
    },
  },
  {
    id: 'design.twoWeeks', name: 'Dos semanas', group: 'design',
    canvas: {
      background: 'photo', sidebar: { side: 'left', size: 'narrow', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'weather.now', pos: S(1, 2) },
        { kind: 'weather.forecast', pos: S(2, 'fill') },
        { kind: 'calendar.month', pos: M(0, 0, 'full'), props: { weeks: 2 } },
      ],
    },
  },
  {
    id: 'design.leftRight', name: 'Izquierda / Derecha', group: 'design',
    canvas: {
      // the photo in the wide column, the animated background behind the rest (a new Personalizado screen starts on
      // Animado unless the design is a plain colour on purpose, like Mesilla or the kids pages)
      background: 'ambient', sidebar: { side: 'left', size: 'wide', fill: 'photo' },
      items: [
        { kind: 'clock.digital', pos: M(0, 0, 'w') },
        { kind: 'weather.now', pos: M(12, 0, 's') },
        { kind: 'calendar.next', pos: M(18, 0, 's') },
        { kind: 'calendar.agenda', pos: M(0, 4, 'xl') },
        { kind: 'weather.forecast', pos: M(16, 4, 't') },
        { kind: 'countdowns', pos: M(16, 12, 's') },
      ],
    },
  },
  {
    id: 'design.topBottom', name: 'Arriba / Abajo', group: 'design',
    canvas: {
      background: 'photo', sidebar: { side: 'top', size: 'normal', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'weather.now', pos: S(1, 2) },
        { kind: 'weather.forecast', pos: S(2, 'fill') },
        { kind: 'calendar.month', pos: M(0, 0, 'full') },
      ],
    },
  },
  {
    id: 'design.agenda', name: 'Agenda', group: 'design',
    canvas: {
      background: 'ambient', sidebar: { side: 'top', size: 'narrow', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'weather.now', pos: S(1, 2) },
        { kind: 'calendar.next', pos: S(2, 'fill') },
        { kind: 'calendar.agenda', pos: M(0, 0, 'full'), props: { days: 7, maxPerDay: 6 } },
      ],
    },
  },
  {
    id: 'design.today', name: 'Hoy', group: 'design',
    canvas: {
      background: 'photo', sidebar: { side: 'left', size: 'normal', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'weather.now', pos: S(1, 2) },
        { kind: 'weather.hourly', pos: S(2, 'fill') },
        { kind: 'calendar.today', pos: M(0, 0, 'full') },
      ],
    },
  },
  {
    id: 'design.people', name: 'Por persona', group: 'design',
    canvas: {
      background: 'ambient', sidebar: { side: 'top', size: 'narrow', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'date', pos: S(1, 2) },
        { kind: 'weather.now', pos: S(2, 'fill') },
        { kind: 'calendar.people', pos: M(0, 0, 'full') },
      ],
    },
  },
  {
    id: 'design.board', name: 'Tablero', group: 'design',
    canvas: {
      background: 'ambient',
      items: [
        { kind: 'clock.digital', pos: M(0, 0, 's') },
        { kind: 'message', pos: M(6, 0, 'w') },
        { kind: 'weather.now', pos: M(18, 0, 's') },
        { kind: 'todo', pos: M(0, 4, 't') },
        { kind: 'countdowns', pos: M(6, 4, 't'), props: { style: 'cards' } },
        { kind: 'birthdays', pos: M(12, 4, 't') },
        { kind: 'calendar.agenda', pos: M(18, 4, 't'), props: { days: 3, compact: true } },
        { kind: 'weather.forecast', pos: M(0, 12, 'w') },
        { kind: 'calendar.next', pos: M(12, 12, 'w') },
      ],
    },
  },
  {
    id: 'design.bigTime', name: 'Hora grande', group: 'design',
    canvas: {
      background: 'photo',
      items: [
        { kind: 'clock.digital', pos: M(4, 0, 'xl'), style: NONE },
        { kind: 'calendar.next', pos: M(0, 12, 'w'), props: { count: 3 } },
        { kind: 'weather.forecast', pos: M(12, 12, 'w') },
      ],
    },
  },
  {
    id: 'design.bedside', name: 'Mesilla', group: 'design',
    canvas: {
      background: 'solid', color: '#000000',
      items: [
        { kind: 'clock.digital', pos: M(4, 0, 'xl'), style: NONE, props: { weight: 'light', showDate: false } },
        { kind: 'calendar.next', pos: M(4, 12, 'w'), style: NONE },
        { kind: 'weather.now', pos: M(16, 12, 'xs'), style: NONE, props: { meta: false, feelsLike: false } },
      ],
    },
  },
  {
    id: 'design.planner', name: 'Planificador', group: 'design',
    canvas: {
      background: 'ambient', sidebar: { side: 'top', size: 'narrow', fill: 'glass' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'date', pos: S(1, 2) },
        { kind: 'weather.forecast', pos: S(2, 'fill') },
        { kind: 'calendar.month', pos: M(0, 0, 'full'), props: { eventStyle: 'cards', maxEventsPerDay: 6 } },
      ],
    },
  },
  {
    id: 'design.kidsRoutines', name: 'Rutinas', group: 'design', theme: 'light',
    canvas: {
      background: 'solid', sidebar: { side: 'top', size: 'narrow', fill: 'solid' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'date', pos: S(1, 2) },
        { kind: 'family.points', pos: S(2, 'fill') },
        { kind: 'family.routines', pos: M(0, 0, 'full') },
      ],
    },
  },
  {
    id: 'design.kidsFamily', name: 'Familia', group: 'design', theme: 'light',
    canvas: {
      background: 'solid', defaults: { surface: 'solid', radius: 'l' },
      items: [
        { kind: 'clock.digital', pos: M(0, 0, 's') },
        { kind: 'highlights', pos: M(6, 0, 'w') },
        { kind: 'weather.now', pos: M(18, 0, 's') },
        { kind: 'calendar.agenda', pos: M(0, 4, 't'), props: { days: 1 } },
        { kind: 'family.routines', pos: M(6, 4, 'l') },
        { kind: 'meals.today', pos: M(18, 4, 's') },
        { kind: 'family.chores', pos: M(18, 8, 't') },
        { kind: 'countdowns', pos: M(0, 12, 's') },
        { kind: 'family.members', pos: M(6, 12, 'w') },
      ],
    },
  },
  {
    id: 'design.kidsMeals', name: 'Semana de comidas', group: 'design', theme: 'light',
    canvas: {
      background: 'solid', sidebar: { side: 'top', size: 'narrow', fill: 'solid' },
      items: [
        { kind: 'clock.digital', pos: S(0, 3) },
        { kind: 'calendar.next', pos: S(1, 3) },
        { kind: 'weather.now', pos: S(2, 'fill') },
        { kind: 'meals.week', pos: M(0, 0, 'full') },
      ],
    },
  },
];

/** The template of each existing design (layout.preset), for "Copiar mi diseño actual" and the picker. */
export const DESIGN_TEMPLATES = {
  bigCalendar: 'design.bigCalendar', twoWeeks: 'design.twoWeeks', leftRight: 'design.leftRight', topBottom: 'design.topBottom',
  agenda: 'design.agenda', today: 'design.today', people: 'design.people', board: 'design.board', bigTime: 'design.bigTime',
  photoFrame: 'photoFrame', bedside: 'design.bedside', planner: 'design.planner', simpleDay: 'design.bedside',
  kidsRoutines: 'design.kidsRoutines', kidsFamily: 'design.kidsFamily', kidsMeals: 'design.kidsMeals',
};

/**
 * A complete canvas from a template: defaults, each item's default props and style under the template's, and fresh
 * ids. `opts` as sanitizeCanvas (kinds the server does not allow are left out).
 */
export function canvasFromTemplate(id, refs = {}, opts = {}) {
  const tpl = CANVAS_TEMPLATES.find((t) => t.id === id) ?? CANVAS_TEMPLATES.find((t) => t.id === 'blank');
  const allowed = new Set(opts.canvasKinds ?? DEFAULT_CANVAS_KINDS);
  const taken = new Set();
  const raw = {
    ...defaultCanvas(),
    ...structuredClone(tpl.canvas),
    grid: CANVAS_GRID_ID,
    sidebar: { ...defaultCanvas().sidebar, ...(tpl.canvas.sidebar ?? {}) },
    items: tpl.canvas.items.filter((it) => allowed.has(it.kind)).map((it) => {
      const id2 = newCanvasId(taken);
      taken.add(id2);
      return { id: id2, kind: it.kind, pos: { ...it.pos }, style: { ...defaultItemStyle(), ...(it.style ?? {}) }, props: { ...canvasDefaults(it.kind), ...(it.props ?? {}) } };
    }),
  };
  const sink = { err() {}, warn() {} };
  return sanitizeCanvas(sink, 'canvas', raw, refs, opts);
}

/**
 * "Copiar mi diseño actual": a canvas that looks like the screen's current design. `screen` is the screen's profile
 * (layout, background, calendar, datetime). The design's template, then what the screen set: the side of the column,
 * its width, whether the photo is on, the month's weeks and event style, the agenda's days and an analog clock.
 */
export function canvasFromDesign(screen, refs = {}, opts = {}) {
  const preset = screen?.layout?.preset;
  const id = DESIGN_TEMPLATES[preset] ?? DESIGN_TEMPLATES.bigCalendar;
  const cv = canvasFromTemplate(id, refs, opts);
  const l = screen?.layout ?? {};
  const bg = screen?.background ?? {};
  const cal = screen?.calendar ?? {};
  if ((cv.sidebar.side === 'left' || cv.sidebar.side === 'right') && (l.sidePanel === 'left' || l.sidePanel === 'right')) cv.sidebar.side = l.sidePanel;
  if (id === 'design.bigCalendar' && typeof l.sideWidth === 'number') cv.sidebar.size = l.sideWidth < 0.25 ? 'narrow' : l.sideWidth < 0.33 ? 'normal' : 'wide';
  // the photo: off on the screen, none here either; on the whole screen, behind the whole canvas (a design with the
  // photo in its own column, Izquierda / Derecha, keeps it there: the screen's photo scope does not apply to it)
  if (bg.enabled === false) {
    if (cv.background === 'photo') cv.background = 'ambient';
    if (cv.sidebar.fill === 'photo') cv.sidebar.fill = 'glass';
  } else if (bg.enabled && bg.scope === 'screen' && cv.background === 'ambient' && cv.sidebar.fill !== 'photo') {
    cv.background = 'photo';
  }
  if (cv.sidebar.fill === 'photo' && cv.background === 'photo') cv.sidebar.fill = 'glass';
  const analog = screen?.datetime?.clock === 'analog';
  for (const it of cv.items) {
    const p = it.props;
    if (it.kind === 'calendar.month') {
      if (cal.weeks === 'auto' || (Number.isInteger(cal.weeks) && cal.weeks >= 1 && cal.weeks <= 6)) p.weeks = id === 'design.twoWeeks' ? 2 : cal.weeks;
      if (cal.eventStyle === 'cards') p.eventStyle = 'cards';
      if (Number.isInteger(cal.maxEventsPerDay)) p.maxEventsPerDay = Math.min(12, Math.max(1, cal.maxEventsPerDay));
      // the screen's days (#39); sanitizeCanvas below checks them like any saved card
      if (Array.isArray(cal.weekdays)) p.weekdays = [...cal.weekdays];
    }
    if (it.kind === 'calendar.agenda' && Number.isInteger(cal.agendaDays) && id === 'design.agenda') p.days = Math.min(14, Math.max(1, cal.agendaDays));
    if (it.kind.startsWith('calendar.')) p.hidePast = !!cal.hidePast;
    if (analog && it.kind === 'clock.digital' && (it.pos.zone === 'side' || CANVAS_KINDS['clock.analog'].sizes.includes(it.pos.size))) {
      it.kind = 'clock.analog';
      it.props = { ...canvasDefaults('clock.analog'), showDate: true };
    }
  }
  const tpl = CANVAS_TEMPLATES.find((t) => t.id === id);
  const sink = { err() {}, warn() {} };
  return { canvas: sanitizeCanvas(sink, 'canvas', cv, refs, opts), theme: tpl?.theme ?? null, template: id };
}

// ---- one Personalizado screen as a file ---------------------------------------------------------------------------
// "Exportar esta pantalla" writes the canvas without anything that points into this household: calendars, family
// members, Home Assistant entities, saved widgets, chosen photos and videos and the places of the weather are left
// empty (the cards stay and ask for them again on import). Valor keys, coins, teams and symbols stay: they are names
// anyone can use. Item ids are new on import.

export const CANVAS_FILE_FORMAT = 'marco-screen';
export const CANVAS_FILE_VERSION = 1;
/** Largest file the editor reads (bytes). */
export const CANVAS_FILE_MAX = 512 * 1024;
/** What a card asks for again after an import. */
export const CANVAS_PICKS = ['calendars', 'people', 'entities', 'widget', 'screen', 'routes', 'wifi', 'note', 'photos', 'videos', 'place'];

/**
 * A photo block without what it names of this household: chosen files, folders, albums and special backgrounds (their
 * words are of its events). Nothing is left of one that plays an album or a folder. { block, lost }: `lost` when what
 * it shows changed.
 */
function stripPhotoSource(b) {
  if (!isObj(b)) return { block: undefined, lost: false };
  const { files, folders: _folders, immich: _immich, rules, ...rest } = b;
  const own = b.source === 'immich' || b.source === 'folder';
  const some = (l) => Array.isArray(l) && l.length > 0;
  return { block: own ? undefined : rest, lost: isOwnPhotoSource(b) && (own || some(files) || some(rules)) };
}

/** An item's props and condition with this household's references emptied; `removed` = the CANVAS_PICKS it lost. */
function stripItem(it) {
  const p = structuredClone(it.props ?? {});
  const removed = new Set();
  // a Rotativa: each of its cards, and what any of them lost
  if (it.kind === 'rotator' && Array.isArray(p.cards)) {
    const strip = (cd) => {
      if (!isObj(cd)) return cd;
      const r = stripItem({ kind: cd.kind, props: isObj(cd.props) ? cd.props : {}, ...(isObj(cd.when) ? { when: cd.when } : {}) });
      for (const k of r.removed) removed.add(k);
      return { ...cd, props: r.item.props, ...(r.item.when ? { when: r.item.when } : {}) };
    };
    // (a group: its condition, and each of its cards)
    p.cards = p.cards.map((cd) => {
      const x = strip(cd);
      if (isRotatorGroup(x) && Array.isArray(x.props.cards)) x.props = { ...x.props, cards: x.props.cards.map(strip) };
      return x;
    });
  }
  if (Array.isArray(p.sourceIds) && p.sourceIds.length) removed.add('calendars');
  if ('sourceIds' in p) p.sourceIds = null;
  if (Array.isArray(p.memberIds) && p.memberIds.length) removed.add('people');
  if ('memberIds' in p) p.memberIds = null;
  if (typeof p.memberId === 'string' && p.memberId) removed.add('people');
  if ('memberId' in p) p.memberId = null;
  if (it.kind === 'widget') {
    removed.add('widget');
    p.widgetId = '';
  }
  // the addresses of a Trayectos card's routes are this household's (home, work, school): written again after an import
  if (it.kind === 'commute' && Array.isArray(p.routes)) {
    if (p.routes.some((r) => isObj(r) && ((typeof r.origin === 'string' && r.origin) || (typeof r.destination === 'string' && r.destination)))) removed.add('routes');
    p.routes = p.routes.map((r) => (isObj(r) ? { ...r, origin: '', destination: '' } : r));
  }
  if ('photoSource' in p) {
    const { block, lost } = stripPhotoSource(p.photoSource);
    if (lost) removed.add('photos');
    if (block) p.photoSource = block;
    else delete p.photoSource;
  }
  if (it.kind === 'video') {
    if (p.files?.length || p.immichAlbumIds?.length) removed.add('videos');
    Object.assign(p, { source: 'local', files: [], immichAlbumIds: [] });
  }
  // where the weather is asked for is often home, and so may be a city of the list
  if (p.place) removed.add('place');
  if ('place' in p) p.place = null;
  if (it.kind === 'weather.cities' && p.places?.length && JSON.stringify(p.places) !== JSON.stringify(CITIES_DEFAULT)) {
    removed.add('place');
    p.places = [];
  }
  // (ids of this Marco's lists and players: every list, and no player, again)
  if ('listIds' in p) p.listIds = null;
  if (it.kind === 'nowplaying') p.account = '';
  // the household's wifi and its notes stay at home
  if (it.kind === 'wifi' && p.ssid) {
    removed.add('wifi');
    p.ssid = '';
  }
  if (it.kind === 'note' && p.note) {
    removed.add('note');
    p.note = '';
  }
  // a screen of this Marco means nothing in another one ('home' does)
  if (it.kind === 'nav.button' && p.target && p.target !== NAV_HOME) {
    removed.add('screen');
    p.target = '';
  }
  const ent = (e) => {
    if (typeof e === 'string' && e) removed.add('entities');
    return '';
  };
  if (it.kind?.startsWith('ha.') || it.kind === 'html') {
    if ('entity' in p) p.entity = ent(p.entity);
    if ('entity2' in p) p.entity2 = ent(p.entity2);
    if ('showWhen' in p) p.showWhen = ent(p.showWhen);
    if (Array.isArray(p.rows)) p.rows = p.rows.map((r) => ({ ...r, entity: ent(r?.entity) }));
    if (Array.isArray(p.series)) p.series = p.series.map((s) => ({ ...s, entity: ent(s?.entity) }));
    if (Array.isArray(p.buttons)) p.buttons = p.buttons.map((b) => ({ ...b, entity: ent(b?.entity) }));
    if (Array.isArray(p.bind)) p.bind = p.bind.map((b) => (b && 'entity' in b ? { ...b, entity: ent(b.entity) } : b));
  }
  const out = { ...structuredClone(it), props: p };
  delete out.ack;
  if (out.when?.src === 'ha') out.when = { ...out.when, entity: ent(out.when.entity) };
  return { item: out, removed: [...removed].sort((a, b) => CANVAS_PICKS.indexOf(a) - CANVAS_PICKS.indexOf(b)) };
}

/** Empties the references of the sidebar's own photo in `cv`. True when that changes what it shows. */
function stripSidebar(cv) {
  if (!isObj(cv.sidebar) || !('photoSource' in cv.sidebar)) return false;
  const { block, lost } = stripPhotoSource(cv.sidebar.photoSource);
  const { photoSource: _old, ...sidebar } = cv.sidebar;
  cv.sidebar = block ? { ...sidebar, photoSource: block } : sidebar;
  return lost && cv.sidebar.fill === 'photo';
}

/**
 * The file of one Personalizado screen: { format, version, theme, glass, canvas, picks } where `picks` maps an item
 * id (or 'sidebar', its photo) to what it lost (CANVAS_PICKS). `screen` = { theme, glass } of the screen (both optional).
 */
export function exportCanvasFile(canvas, screen = {}) {
  const cv = structuredClone(canvas ?? defaultCanvas());
  const picks = {};
  cv.items = (cv.items ?? []).map((it) => {
    const r = stripItem(it);
    if (r.removed.length) picks[it.id] = r.removed;
    return r.item;
  });
  if (stripSidebar(cv)) picks.sidebar = ['photos'];
  const out = { format: CANVAS_FILE_FORMAT, version: CANVAS_FILE_VERSION, canvas: cv, picks };
  if (screen.theme === 'light' || screen.theme === 'dark') out.theme = screen.theme;
  if (isObj(screen.glass)) {
    // the liquid glass belongs to the screen (and asks a lot of it), not to the design
    const { liquid: _liquid, ...glass } = screen.glass;
    out.glass = structuredClone(glass);
  }
  return out;
}

/**
 * Read a screen file (parsed JSON) for this server: kinds it does not offer are left out (counted in `dropped`),
 * every reference is emptied again (a file written by hand cannot point into this household), then the canvas is
 * validated like a save (`refs`, `opts` as sanitizeCanvas). Item ids are new. Returns { ok: true, canvas, theme,
 * glass, picks: { [newId or 'sidebar']: CANVAS_PICKS[] }, dropped, conditions } or { ok: false, error, path? }
 * (`conditions`: Home Assistant conditions left out where Home Assistant is not offered).
 */
export function readCanvasFile(raw, refs = {}, opts = {}) {
  if (!isObj(raw) || raw.format !== CANVAS_FILE_FORMAT) return { ok: false, error: 'not a Marco screen file' };
  if (typeof raw.version !== 'number' || raw.version > CANVAS_FILE_VERSION) return { ok: false, error: 'made by a newer version of Marco' };
  if (!isObj(raw.canvas)) return { ok: false, error: 'no canvas in the file' };
  const allowed = new Set(opts.canvasKinds ?? DEFAULT_CANVAS_KINDS);
  const haConds = [...allowed].some((k) => k.startsWith('ha.') && k !== 'ha.camera'); // a camera card alone (Marco's own cameras, #57) is no Home Assistant
  const items = Array.isArray(raw.canvas.items) ? raw.canvas.items : [];
  let dropped = 0;
  let conditions = 0;
  const taken = new Set();
  const marks = [];
  const kept = [];
  for (const x of items) {
    if (!isObj(x) || !CANVAS_KINDS[x.kind] || CANVAS_KINDS[x.kind].reserved || !allowed.has(x.kind)) {
      dropped++;
      continue;
    }
    const before = isObj(raw.picks) && Array.isArray(raw.picks[x.id]) ? raw.picks[x.id].filter((k) => CANVAS_PICKS.includes(k)) : [];
    const x2 = { ...x, props: isObj(x.props) ? x.props : {} };
    // a Rotativa's cards of kinds this server does not offer are left out too
    if (x.kind === 'rotator' && Array.isArray(x2.props.cards)) {
      const fits = (cd) => isObj(cd) && rotatorKindOk(cd.kind) && allowed.has(cd.kind);
      const ok = [];
      for (const cd of x2.props.cards) {
        if (!isRotatorGroup(cd)) {
          if (fits(cd)) ok.push({ ...cd, id: '' });
          else dropped++;
          continue;
        }
        // a group: its cards this server offers (one left: that card, with the group's condition; none: no group)
        const all = Array.isArray(cd.props?.cards) ? cd.props.cards : [];
        // (the group has the condition: one of its cards' is left out)
        const keep = [];
        for (const m0 of all) {
          const { when: _w, ...m } = isObj(m0) ? m0 : {};
          if (!isNestedRotator(m)) {
            if (fits(m)) keep.push({ ...m, id: '' });
            else dropped++;
            continue;
          }
          // a small Rotativa of a group: its cards this server offers (each keeps its own condition), none: it goes
          const inner = Array.isArray(m.props?.cards) ? m.props.cards : [];
          const ok2 = inner.filter(fits).map((y) => ({ ...y, id: '' }));
          dropped += inner.length - ok2.length;
          if (ok2.length) keep.push({ ...m, id: '', props: { ...m.props, cards: ok2 } });
        }
        const { when, hold, ...rest } = cd;
        // (one card left: that card, unless it is a small Rotativa, which keeps its group, as the validation does)
        if (keep.length === 1 && !isNestedRotator(keep[0])) ok.push({ ...keep[0], ...(when ? { when } : {}), ...(hold ? { hold } : {}) });
        else if (keep.length) ok.push({ ...rest, ...(when ? { when } : {}), ...(hold ? { hold } : {}), id: '', props: { ...cd.props, cards: keep } });
      }
      x2.props = { ...x2.props, cards: ok };
    }
    const r = stripItem(x2);
    // a Home Assistant condition where there is no Home Assistant (Marco Cloud): the card shows always
    if (r.item.when?.src === 'ha' && !haConds) {
      delete r.item.when;
      conditions++;
    }
    if (r.item.kind === 'rotator' && !haConds) {
      for (const cd of rotatorNodes(r.item.props.cards)) {
        if (cd?.when?.src !== 'ha') continue;
        delete cd.when;
        conditions++;
      }
    }
    const id = newCanvasId(taken);
    taken.add(id);
    kept.push({ ...r.item, id });
    marks.push([id, [...new Set([...before, ...r.removed])].sort((a, b) => CANVAS_PICKS.indexOf(a) - CANVAS_PICKS.indexOf(b))]);
  }
  const errors = [];
  const c = { err: (path, msg) => errors.push({ path, msg }), warn() {} };
  // an emptied widget card stays (it asks for its widget again); the save drops it if none is picked
  const widgets = new Map(refs.widgets instanceof Map ? refs.widgets : []);
  widgets.set('', { id: '' });
  const cv = { ...raw.canvas, items: kept };
  const sidebarLost = stripSidebar(cv) || (isObj(raw.picks) && Array.isArray(raw.picks.sidebar) && raw.picks.sidebar.includes('photos'));
  const canvas = sanitizeCanvas(c, 'canvas', cv, { ...refs, widgets }, opts);
  if (errors.length) return { ok: false, error: errors[0].msg, path: errors[0].path };
  const ids = new Set(canvas.items.map((it) => it.id));
  const picks = Object.fromEntries(marks.filter(([id, list]) => list.length && ids.has(id)));
  if (sidebarLost) picks.sidebar = ['photos'];
  const out = { ok: true, canvas, picks, dropped, conditions, theme: raw.theme === 'light' || raw.theme === 'dark' ? raw.theme : null, glass: isObj(raw.glass) ? raw.glass : null };
  return out;
}
