// E-ink image of a screen (server/eink.js): what the image shows (screen.eink, kept only where it is not the default)
// and the parameters of its address. Pure: the validator, the server, the admin and the tests use it.

/** Minutes the panel is told to sleep at most, between two images. */
export const EINK_REFRESH = [15, 30, 60, 120, 240, 720];
export const EINK_DEFAULTS = Object.freeze({ design: 'today', weather: true, birthday: true, todo: false, refreshMin: 60 });

/**
 * The designs, named as the layouts of a screen they take after (layout.preset). `parts`: the switches each one uses; the
 * rest does not depend on them.
 */
export const EINK_DESIGNS = Object.freeze([
  { id: 'today', parts: ['weather', 'birthday', 'todo'] },
  { id: 'bigCalendar', parts: ['weather'] },
  { id: 'twoWeeks', parts: ['weather'] },
  { id: 'agenda', parts: ['weather'] },
  { id: 'people', parts: ['weather'] },
  { id: 'board', parts: ['weather', 'birthday'] },
  { id: 'simpleDay', parts: ['weather'] },
  { id: 'photoFrame', parts: ['weather'] },
]);
export const isEinkDesign = (id) => EINK_DESIGNS.some((d) => d.id === id);

export const EINK_COLORS = ['2', '4', '16', 'bwr', 'bwry', '6', '7'];
export const EINK_FORMATS = ['png', 'bmp', 'bmp24'];
export const EINK_ROTATIONS = [0, 90, 180, 270];
export const EINK_SIZE = Object.freeze({ min: 200, max: 2000, pixels: 2_400_000 });
export const EINK_ZOOM = Object.freeze({ min: 70, max: 160 });

/** Common panels, for the admin. */
export const EINK_PANELS = [
  { id: 'trmnl', width: 800, height: 480, colors: '2' },
  { id: 'inkplate10', width: 1200, height: 825, colors: '16' },
  { id: 'kindle6', width: 600, height: 800, colors: '16' },
  { id: 'kindle', width: 1072, height: 1448, colors: '16' },
  { id: 'spectra', width: 800, height: 480, colors: '6' },
  { id: 'acep', width: 800, height: 480, colors: '7' },
];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** screen.eink cleaned: only what differs from EINK_DEFAULTS, undefined when nothing does. */
export function sanitizeEink(raw, err = () => {}, path = 'screen.eink') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { err(path, 'expected object'); return undefined; }
  const out = {};
  if (raw.design !== undefined) {
    if (!isEinkDesign(raw.design)) err(`${path}.design`, `must be one of ${EINK_DESIGNS.map((d) => d.id).join(', ')}`);
    else if (raw.design !== EINK_DEFAULTS.design) out.design = raw.design;
  }
  for (const k of ['weather', 'birthday', 'todo']) {
    if (raw[k] === undefined) continue;
    if (typeof raw[k] !== 'boolean') err(`${path}.${k}`, 'expected boolean');
    else if (raw[k] !== EINK_DEFAULTS[k]) out[k] = raw[k];
  }
  if (raw.refreshMin !== undefined) {
    if (!EINK_REFRESH.includes(raw.refreshMin)) err(`${path}.refreshMin`, `must be one of ${EINK_REFRESH.join(', ')}`);
    else if (raw.refreshMin !== EINK_DEFAULTS.refreshMin) out.refreshMin = raw.refreshMin;
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * The parameters of an image address: { value: { width, height, rotate, colors, format, dither, zoom } } or { error }
 * (what is wrong, in English). width and height are the picture the panel gets; `rotate` turns what is drawn in it.
 */
export function parseEinkQuery(q = {}, format = '') {
  const one = (k, d) => (q[k] === undefined || q[k] === '' ? d : q[k]);
  const int = (k, d, min, max) => {
    const v = one(k, String(d));
    const n = typeof v === 'string' && /^\d{1,5}$/.test(v) ? Number(v) : NaN;
    return n >= min && n <= max ? n : { error: `${k} must be a whole number from ${min} to ${max}` };
  };
  const pick = (k, d, list) => { const v = String(one(k, d)); return list.includes(v) ? v : { error: `${k} must be one of ${list.join(', ')}` }; };
  const value = {
    width: int('width', 800, EINK_SIZE.min, EINK_SIZE.max), height: int('height', 480, EINK_SIZE.min, EINK_SIZE.max),
    rotate: pick('rotate', '0', EINK_ROTATIONS.map(String)), colors: pick('colors', '2', EINK_COLORS),
    format: pick('format', format || 'png', EINK_FORMATS), dither: pick('dither', '0', ['0', '1']), zoom: int('zoom', 100, EINK_ZOOM.min, EINK_ZOOM.max),
  };
  const bad = Object.values(value).find(isObj);
  if (bad) return bad;
  if (value.width * value.height > EINK_SIZE.pixels) return { error: `width × height must be at most ${EINK_SIZE.pixels} pixels` };
  return { value: { ...value, rotate: Number(value.rotate), dither: value.dither === '1' } };
}

/** The query of an image address, without what is the default. */
export function einkQuery({ width, height, rotate = 0, colors = '2', format = 'png', dither = false, zoom = 100 }) {
  const q = [`width=${width}`, `height=${height}`];
  if (rotate) q.push(`rotate=${rotate}`);
  q.push(`colors=${colors}`);
  if (format !== 'png') q.push(`format=${format}`);
  if (dither) q.push('dither=1');
  if (zoom !== 100) q.push(`zoom=${zoom}`);
  return q.join('&');
}
