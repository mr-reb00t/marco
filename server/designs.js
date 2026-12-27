// The screen designs of marcohome.app for the editor's template picker (core/designsCore.js, routes/designs.js).
//
// Marco never asks for them by itself: only GET /api/admin/designs* does, and the admin calls that when the owner opens
// "De la comunidad". The server asks, not the browser, so the admin keeps talking to its own server only and
// marcohome.app sees no cookie, address of the admin or language. One fixed host over https, no redirects, a time
// limit and a size cap per answer. The list and the designs are kept in memory for ten minutes; pictures are passed
// on and kept by the browser.
import { requestBuffer } from './lib/http.js';
import { sniffImage } from './core/imageInfo.js';
import { DESIGNS_LIMITS, DESIGN_SLUG_RE, DesignsError, designUrls, readDesignFile, readDesignIndex } from './core/designsCore.js';
import { isNewer, parseVersion } from './updates.js';

const TTL_MS = 10 * 60_000;
const DESIGNS_KEPT = 20;

/**
 * `get(url, { maxBytes, timeout, headers })` → { status, buffer } (lib/http.js requestBuffer; tests pass their own).
 * Every call rejects with a DesignsError: offline, invalid, not_found or newer_version.
 */
export function createDesigns({ version, get = requestBuffer, now = Date.now }) {
  // a version that is not one (a test, a checkout with a tag of its own) is not held against any design, and a
  // pre-release counts as its release
  const v = parseVersion(version);
  const newer = (min) => (v ? isNewer(min, `${v.major}.${v.minor}.${v.patch}`) : false);

  async function fetchBytes(url, maxBytes) {
    let r;
    try {
      r = await get(url, { maxBytes, timeout: DESIGNS_LIMITS.timeoutMs, headers: { 'user-agent': 'Marco' } });
    } catch (err) {
      throw new DesignsError(err?.message === 'Response too large' ? 'invalid' : 'offline', err?.message);
    }
    if (r.status === 404) throw new DesignsError('not_found');
    if (r.status !== 200) throw new DesignsError('offline', `HTTP ${r.status}`);
    return r.buffer;
  }

  async function fetchJson(url, maxBytes) {
    const bytes = await fetchBytes(url, maxBytes);
    try {
      return JSON.parse(bytes.toString('utf8'));
    } catch {
      throw new DesignsError('invalid', 'not JSON');
    }
  }

  /** Answers by key, kept for TTL_MS; several requests at once share one fetch, and a failure is not kept. */
  const cache = new Map();
  function kept(key, load) {
    const hit = cache.get(key);
    if (hit && now() - hit.at < TTL_MS) return hit.value;
    const value = load();
    cache.delete(key);
    cache.set(key, { at: now(), value });
    if (cache.size > DESIGNS_KEPT) cache.delete(cache.keys().next().value);
    value.catch(() => {
      if (cache.get(key)?.value === value) cache.delete(key);
    });
    return value;
  }

  const list = () => kept('', async () => readDesignIndex(await fetchJson(designUrls.index(), DESIGNS_LIMITS.indexBytes), newer));

  /** Only what the list names is ever asked for. */
  async function listed(slug) {
    const entry = DESIGN_SLUG_RE.test(slug) ? (await list()).find((d) => d.slug === slug) : null;
    if (!entry) throw new DesignsError('not_found');
    return entry;
  }

  return {
    list,
    async design(slug) {
      if ((await listed(slug)).newer) throw new DesignsError('newer_version');
      return kept(slug, async () => readDesignFile(await fetchJson(designUrls.design(slug), DESIGNS_LIMITS.designBytes)));
    },
    async preview(slug) {
      await listed(slug);
      const bytes = await fetchBytes(designUrls.preview(slug), DESIGNS_LIMITS.previewBytes);
      const type = sniffImage(bytes);
      if (!type) throw new DesignsError('invalid', 'not a picture');
      return { bytes, type };
    },
  };
}
