// One GET to a public data source (weather warnings, air quality) whose address is built by server/core from checked
// values: https only, no redirects, a time limit and a size cap, and who is asking in the User-Agent.
import fs from 'node:fs';

const VERSION = (() => {
  try { return JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version; } catch { return '0'; }
})();
/** NWS and MET Norway ask for an identifying User-Agent with a way to reach the app. */
export const PUBLIC_UA = `Marco/${VERSION} (+https://github.com/mr-reb00t/marco)`;
const TIMEOUT_MS = 20_000;

const fail = (code, detail = '') => Object.assign(new Error(detail ? `${code}: ${detail}` : code), { code });

/** { status, text, etag }; 304 has no text. Throws an Error with `code`: http, rate_limited, too_large, timeout, fetch_failed. */
export async function publicText(url, { accept = 'application/json', maxBytes, etag = '' }) {
  if (!url.startsWith('https://')) throw fail('fetch_failed', 'https only');
  let res;
  try {
    res = await fetch(url, { headers: { 'user-agent': PUBLIC_UA, accept, ...(etag ? { 'if-none-match': etag } : {}) }, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
    if (res.status === 304) return { status: 304, text: '', etag };
    if (res.status !== 200) {
      void res.body?.cancel().catch(() => {});
      throw fail(res.status === 429 ? 'rate_limited' : 'http', `HTTP ${res.status}`);
    }
    if (Number(res.headers.get('content-length')) > maxBytes) {
      void res.body?.cancel().catch(() => {});
      throw fail('too_large');
    }
    const parts = [];
    let n = 0;
    for await (const chunk of res.body) {
      n += chunk.byteLength;
      if (n > maxBytes) throw fail('too_large');
      parts.push(chunk);
    }
    return { status: 200, text: Buffer.concat(parts).toString('utf8'), etag: res.headers.get('etag') || '' };
  } catch (err) {
    if (err?.code && typeof err.code === 'string' && !err.cause) throw err;
    throw fail(err?.name === 'TimeoutError' ? 'timeout' : 'fetch_failed', err?.cause?.code || '');
  }
}
