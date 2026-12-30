// A video of another server (Immich, a WebDAV folder) passed on to a display as it comes: nothing is stored, and the
// display's Range goes along, so it can start at once and seek. The display never sees the address or the sign-in.
import http from 'node:http';
import https from 'node:https';

/** A single byte range of the form the browsers send ("bytes=0-", "bytes=100-199", "bytes=-500"); anything else is dropped. */
export const RANGE_RE = /^bytes=(?:\d{1,15}-\d{0,15}|-\d{1,15})$/;
/** Time to get the other server's answer, and the longest pause while it streams. */
const HEAD_TIMEOUT = 20_000;
const IDLE_TIMEOUT = 60_000;
/** Headers of its answer passed on to the display. */
const PASS = ['content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag'];

export const rangeOf = (req) => {
  const r = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
  return RANGE_RE.test(r) ? r : '';
};

/**
 * `url`: where the video is; `headers(challenge)`: the request's headers, called again with the WWW-Authenticate of a 401
 * (null: give up); `cache`: the cache-control for the display (displayAccess.js mediaCache); `type(contentType)`: the type said to the display; `fail(status, text)`: answers instead.
 */
export function proxyVideo(req, res, { url, headers, insecureTls = false, cache, fail, label, type }) {
  const range = rangeOf(req);
  const mod = url.protocol === 'https:' ? https : http;
  let done = false;
  let up = null;
  let headTimer = null;
  const broken = (err) => {
    done = true;
    if (!res.headersSent) console.warn(`[${label}] video failed:`, err.message);
    fail(502, `${label} unavailable`);
  };
  const ask = (extra, last) => {
    const options = {
      method: 'GET', headers: { accept: 'video/*, */*;q=0.5', 'accept-encoding': 'identity', ...extra, ...(range ? { range } : {}) }, rejectUnauthorized: !insecureTls,
    };
    const answer = (r) => {
      clearTimeout(headTimer);
      const status = r.statusCode || 0;
      if (status === 401 && !last) {
        const again = headers(String(r.headers['www-authenticate'] || ''));
        r.resume();
        if (again) return ask(again, true);
      }
      if (status !== 200 && status !== 206 && status !== 416) {
        r.resume();
        done = true;
        return fail(502, `${label} unavailable`);
      }
      res.status(status);
      res.set('content-type', type(String(r.headers['content-type'] || '').split(';')[0].trim().toLowerCase()));
      res.set('cache-control', status === 416 ? 'private, no-store' : cache);
      for (const h of PASS) if (r.headers[h] !== undefined) res.set(h, String(r.headers[h]));
      if (status === 416) {
        r.resume();
        done = true;
        return res.end();
      }
      r.setTimeout?.(IDLE_TIMEOUT, () => r.destroy(new Error('idle')));
      r.on('error', () => res.destroy());
      r.on('end', () => { done = true; });
      r.pipe(res);
    };
    // Node throws at once for a header it refuses, and the second request is made from an answer, where nobody catches it
    try {
      up = mod.request(url, options, answer);
    } catch (err) {
      return broken(err);
    }
    const mine = up;
    headTimer = setTimeout(() => mine.destroy(new Error('timeout')), HEAD_TIMEOUT);
    up.on('error', (err) => {
      clearTimeout(headTimer);
      if (!done && mine === up) broken(err);
    });
    up.end();
  };
  // the display went away (next photo, page closed): stop asking
  res.on('close', () => {
    clearTimeout(headTimer);
    if (!done) up?.destroy();
  });
  ask(headers(''), false);
}
