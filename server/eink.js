// The e-ink image of a screen: GET /eink/<key> answers it as a PNG or BMP for a panel that only shows pictures
// (TRMNL-like, Inkplate, ESPHome, Kindle, Waveshare). See docs/API.md and docs/ARCHITECTURE.md ("E-ink image").
//
// - Each screen has its own key, made when the owner asks for it (secrets.eink), apart from the screen's private link:
//   it opens this picture and nothing else, and *New address* or *Remove* ends it at once.
// - The picture comes from what the screen's displays get (eink/data.js), so its calendars, filters and privacy mode
//   apply. The ETag is of what is drawn: an unchanged page is a 304 and is not drawn again.
import crypto from 'node:crypto';
import { events, getConfig, getSecrets, updateSecrets } from './store.js';
import { logActivity } from './activity.js';
import { loadSharp, sizedImage } from './imageOps.js';
import { clientBucket } from './lib/net.js';
import { hash } from './lib/text.js';
import { EINK_SIZE, isEinkDesign, parseEinkQuery } from './core/einkCore.js';
import { einkData } from './eink/data.js';
import { forgetEinkPhoto } from './eink/photo.js';
import { layoutEink } from './eink/layout.js';
import { isColorPalette, renderEink } from './eink/render.js';

export const EINK_KEY_RE = /^ek_[A-Za-z0-9_-]{24}$/;
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest();

/** Images one key may ask for in a minute, wrong keys from one address in ten, and pictures that wait to be drawn. */
export const EINK_LIMITS = Object.freeze({ perKey: 30, wrong: 20, waiting: 6 });
/** Changes when the drawing itself does, so a panel does not keep the old look on a 304. */
const DRAWING = 2;

const keys = () => {
  const s = getSecrets().eink;
  return s && typeof s === 'object' && !Array.isArray(s) ? s : {};
};

/** { [screenId]: { key, createdAt } } of the screens that have an address. */
export const listEinkKeys = (cfg = getConfig()) => Object.fromEntries(Object.entries(keys()).filter(([id]) => cfg.screens.some((s) => s.id === id)));

/** A new key for a screen (the address before stops working). Null for an unknown screen. */
export function newEinkKey(screenId, { req } = {}) {
  const screen = getConfig().screens.find((s) => s.id === screenId);
  if (!screen) return null;
  const had = Boolean(keys()[screenId]);
  const v = { key: `ek_${crypto.randomBytes(18).toString('base64url')}`, createdAt: new Date().toISOString() };
  updateSecrets((s) => { s.eink = { ...keys(), [screenId]: v }; });
  logActivity('display.eink_key', { req, level: had ? 'warn' : 'info', data: { action: had ? 'renewed' : 'created', screen: screen.slug } });
  return v;
}

export function removeEinkKey(screenId, { req } = {}) {
  if (!keys()[screenId]) return false;
  updateSecrets((s) => { s.eink = { ...keys() }; delete s.eink[screenId]; });
  seen.delete(screenId);
  logActivity('display.eink_key', { req, level: 'warn', data: { action: 'removed', screen: getConfig().screens.find((s) => s.id === screenId)?.slug || screenId } });
  return true;
}

/** Screen id of a key, in constant time over every stored one. */
function screenOf(key) {
  const h = sha(key);
  let hit = null;
  for (const [id, v] of Object.entries(keys())) if (typeof v?.key === 'string' && crypto.timingSafeEqual(sha(v.key), h)) hit = id;
  return hit;
}

// deleted screens lose their address
events.on('config', (cfg) => {
  const gone = Object.keys(keys()).filter((id) => !cfg.screens.some((s) => s.id === id));
  if (gone.length) updateSecrets((s) => { s.eink = { ...keys() }; for (const id of gone) delete s.eink[id]; });
});

/** screenId → { at, width, height, colors }: the last picture a panel asked for (memory only, for the admin). */
const seen = new Map();
export const lastEinkRequest = (screenId) => seen.get(screenId) ?? null;

const hits = new Map();
/** One more of `key` in the last `ms`: false when it already had `max`. */
function allow(key, max, ms, now = Date.now()) {
  const list = (hits.get(key) ?? []).filter((x) => now - x < ms);
  const ok = list.length < max;
  if (ok) list.push(now);
  hits.set(key, list);
  if (hits.size > 2000) for (const [k, v] of hits) if (!v.some((x) => now - x < ms)) hits.delete(k);
  return ok;
}

// drawn pictures by ETag, a few: several panels of a home may show the same screen
const drawn = new Map();
const DRAWN_MAX = 8;
let last = Promise.resolve();
let waiting = 0;
/** One picture at a time: a large one takes a small computer a second. Null when too many wait already. */
function draw(etag, page, params, photo) {
  const hit = drawn.get(etag);
  if (hit) return hit;
  if (waiting >= EINK_LIMITS.waiting) return null;
  waiting++;
  const p = last.then(() => renderEink(page, params, { photo }));
  last = p.catch(() => {}).then(() => { waiting--; });
  drawn.set(etag, p);
  p.then((r) => { if (!r) drawn.delete(etag); }, () => drawn.delete(etag));
  while (drawn.size > DRAWN_MAX) drawn.delete(drawn.keys().next().value);
  return p;
}

/** The page of a screen for `params` (parseEinkQuery), with its ETag and how long the panel may sleep. */
async function pageFor(screen, params, opts) {
  const { data, sleepSec, photo } = await einkData(getConfig(), screen, { opts, colors: isColorPalette(params.colors) });
  const turned = params.rotate === 90 || params.rotate === 270;
  const size = { w: turned ? params.height : params.width, h: turned ? params.width : params.height, zoom: params.zoom / 100 };
  let file = '';
  if (photo) {
    file = await sizedImage(photo.src, `eink|${photo.id}`, size.w, size.h, photo.fx, photo.fy, `eink|${screen.id}`).catch((err) => { console.warn('[eink] photo failed:', err.message); return ''; });
    if (!file) delete data.photo;
  }
  const page = layoutEink(data, size);
  return { page, photo: file, sleepSec, etag: `"${hash([DRAWING, page, params], 24)}"` };
}

const plain = (res, status, text) => res.status(status).set('cache-control', 'no-store').type('text/plain').send(text);

/** Answer the picture of `screen`, or 304. */
async function sendImage(req, res, screen, params, opts) {
  const { page, photo, sleepSec, etag } = await pageFor(screen, params, opts);
  res.set('cache-control', 'private, no-cache');
  res.set('etag', etag);
  // for the panel's own deep sleep: seconds until this picture may be another one
  res.set('refresh-after', String(sleepSec));
  if (String(req.get('if-none-match') || '').split(',').some((x) => x.trim().replace(/^W\//, '') === etag)) return res.status(304).end();
  const picture = draw(etag, page, params, photo);
  if (!picture) return plain(res.set('retry-after', '15'), 503, 'too many images at once');
  const out = await picture;
  if (!out) return plain(res, 501, 'this server has no image library (sharp): the e-ink image needs it');
  res.set('content-type', out.type);
  res.set('content-length', String(out.body.length));
  res.set('content-disposition', 'inline');
  return res.end(req.method === 'HEAD' ? undefined : out.body);
}

/** GET /eink/:key (also with .png or .bmp at the end, for devices that go by the name). No session, no cookie. */
export async function einkImage(req, res) {
  res.set('x-robots-tag', 'noindex, nofollow');
  const m = /^(.+?)(?:\.(png|bmp))?$/.exec(String(req.params.key || ''));
  const id = m && EINK_KEY_RE.test(m[1]) ? screenOf(m[1]) : null;
  const cfg = getConfig();
  const screen = id ? cfg.screens.find((s) => s.id === id) : null;
  if (!screen) {
    if (!allow(`ip:${clientBucket(req)}`, EINK_LIMITS.wrong, 600_000)) return plain(res.set('retry-after', '600'), 429, 'too many requests');
    return plain(res, 404, 'not found');
  }
  if (!allow(`key:${id}`, EINK_LIMITS.perKey, 60_000)) return plain(res.set('retry-after', '60'), 429, 'too many requests');
  const q = parseEinkQuery(req.query, m[2]);
  if (q.error) return plain(res, 400, q.error);
  seen.set(id, { at: new Date().toISOString(), width: q.value.width, height: q.value.height, colors: q.value.colors });
  await sendImage(req, res, screen, q.value, undefined);
}

/** The admin's preview: the same picture with switches not saved yet (weather, birthday, todo as 0 or 1) and design. */
export async function einkPreview(req, res) {
  const screen = getConfig().screens.find((s) => s.id === req.params.screenId);
  if (!screen) return plain(res, 404, 'not found');
  const q = parseEinkQuery(req.query);
  if (q.error) return plain(res, 400, q.error);
  const opts = { ...screen.screen.eink };
  for (const k of ['weather', 'birthday', 'todo']) if (req.query[k] === '0' || req.query[k] === '1') opts[k] = req.query[k] === '1';
  if (isEinkDesign(req.query.design)) opts.design = req.query.design;
  await sendImage(req, res, screen, q.value, opts);
}

/** GET /api/admin/eink */
export async function einkStatus() {
  const list = listEinkKeys();
  return {
    available: Boolean(await loadSharp()), maxPixels: EINK_SIZE.pixels,
    screens: Object.entries(list).map(([screenId, v]) => ({ screenId, path: `/eink/${v.key}`, createdAt: v.createdAt, last: lastEinkRequest(screenId) })),
  };
}

/** Tests: forget the limits, the pictures and who asked. */
export function _resetEink() {
  hits.clear();
  drawn.clear();
  seen.clear();
  forgetEinkPhoto();
}
