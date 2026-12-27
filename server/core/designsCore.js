// Screen designs shared on marcohome.app ("De la comunidad" in the template picker of the editor): where they are,
// their size limits, and how the list and one design are read. Pure, so Marco Cloud can serve the same routes with
// its own fetch. Nothing here is trusted: every text is cut and cleaned, a design goes through the same reader as a
// screen file the owner picks (canvasCore readCanvasFile) and what is handed on is written again from that.
import { CANVAS_FILE_MAX, CANVAS_FILE_VERSION, exportCanvasFile, normalizeGlassJs, readCanvasFile } from './canvasCore.js';
import { LANGS } from './lib/i18n.js';

/** The one place designs come from. */
export const DESIGNS_ORIGIN = 'https://marcohome.app';
export const DESIGNS_FORMAT = 'marco-designs';
export const DESIGNS_VERSION = 1;
export const DESIGNS_LIMITS = Object.freeze({ indexBytes: 512 * 1024, designBytes: CANVAS_FILE_MAX, previewBytes: 400 * 1024, designs: 300, timeoutMs: 10_000 });
export const DESIGN_SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DESIGN_NEEDS = Object.freeze(['home-assistant', 'touch', 'keys']);
export const DESIGN_ORIENTATIONS = Object.freeze(['landscape', 'portrait', 'both']);
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;

/** `code`: offline (no answer), invalid (not what it should be, or too big), not_found or newer_version. */
export class DesignsError extends Error {
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

export const designUrls = {
  index: () => `${DESIGNS_ORIGIN}/designs/index.json`,
  design: (slug) => `${DESIGNS_ORIGIN}/designs/${slug}.json`,
  preview: (slug) => `${DESIGNS_ORIGIN}/designs/${slug}-small.webp`,
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
// eslint-disable-next-line no-control-regex
const text = (v, max) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max) : '');

/** One text per language ({ en, es… }); English is the one that must be there. */
function texts(raw, max) {
  const out = {};
  if (isObj(raw)) for (const l of LANGS) {
    const v = text(raw[l], max);
    if (v) out[l] = v;
  }
  return out;
}

function httpsUrl(v) {
  try {
    const u = new URL(v);
    return u.protocol === 'https:' && String(v).length <= 200 ? u.href : null;
  } catch {
    return null;
  }
}

const side = (v) => (Number.isInteger(v) && v > 0 && v <= 4000 ? v : null);

/**
 * The published list as the admin gets it. An entry that is not right is left out, not the whole list. `isNewer`
 * (minVersion) says whether a design asks for a later Marco than this one (`newer: true`).
 */
export function readDesignIndex(raw, isNewer = () => false) {
  if (!isObj(raw) || raw.format !== DESIGNS_FORMAT || !Array.isArray(raw.designs)) throw new DesignsError('invalid', 'not a list of designs');
  if (raw.version !== DESIGNS_VERSION) throw new DesignsError(raw.version > DESIGNS_VERSION ? 'newer_version' : 'invalid', 'unknown version of the list');
  const seen = new Set();
  const designs = [];
  for (const d of raw.designs) {
    if (designs.length >= DESIGNS_LIMITS.designs) break;
    if (!isObj(d) || typeof d.slug !== 'string' || d.slug.length > 60 || !DESIGN_SLUG_RE.test(d.slug) || seen.has(d.slug)) continue;
    const name = texts(d.name, 60);
    const w = side(d.preview?.width);
    const h = side(d.preview?.height);
    if (!name.en || !DESIGN_ORIENTATIONS.includes(d.orientation) || !VERSION_RE.test(d.minVersion) || !w || !h) continue;
    seen.add(d.slug);
    const author = { name: text(d.author?.name, 60) };
    const url = httpsUrl(d.author?.url);
    if (url) author.url = url;
    designs.push({
      slug: d.slug,
      name,
      description: texts(d.description, 200),
      author,
      orientation: d.orientation,
      needs: DESIGN_NEEDS.filter((n) => Array.isArray(d.needs) && d.needs.includes(n)),
      minVersion: d.minVersion,
      newer: isNewer(d.minVersion),
      preview: { width: w, height: h },
    });
  }
  return designs;
}

/**
 * One published design (parsed JSON) as a clean screen file. HTML cards are not taken from the gallery, and a card
 * this Marco does not know means the design was made with a later one.
 */
export function readDesignFile(raw) {
  if (isObj(raw) && raw.version > CANVAS_FILE_VERSION) throw new DesignsError('newer_version');
  const items = isObj(raw) && isObj(raw.canvas) && Array.isArray(raw.canvas.items) ? raw.canvas.items : [];
  const cards = items.flatMap((it) => [it, ...innerCards(it)]);
  if (cards.some((it) => it?.kind === 'html')) throw new DesignsError('invalid', 'HTML cards are not accepted');
  const r = readCanvasFile(raw);
  if (!r.ok) throw new DesignsError('invalid', r.error);
  if (r.dropped) throw new DesignsError('newer_version');
  if (!r.canvas.items.length) throw new DesignsError('invalid', 'no cards');
  // (picks: what the cards had lost before they were published, so they ask for it again)
  return { ...exportCanvasFile(r.canvas, { theme: r.theme, glass: r.glass && normalizeGlassJs(r.glass) }), picks: r.picks };
}

/** The cards inside a Rotativa, at any depth. */
function innerCards(it) {
  const list = Array.isArray(it?.props?.cards) ? it.props.cards : [];
  return list.flatMap((c) => [c, ...innerCards(c)]);
}
