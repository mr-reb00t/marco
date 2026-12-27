// The WebDAV requests of a photo folder (server/photoFolders.js): list a directory and read a file, never anything
// that writes. Works with Nextcloud, Synology, QNAP and Apache: Basic or Digest sign-in, one directory at a time
// (many servers refuse to list everything at once). Redirects are not followed: the password would go with them.
import { digestAuth, parseChallenge } from './cameras.js';
import { requestBuffer } from './lib/http.js';
import { PROPFIND_BODY, davHref, parseListing } from './core/folderCore.js';
import { multistatusPieces } from './core/pieces.js';

/** One directory: some 40,000 photos. It is read as it comes, so this is time and not memory. */
const LIST_MAX_BYTES = 24 * 1024 * 1024;
const ENTRY_MAX = 64 * 1024;
const LIST_TIMEOUT = 30_000;
const FILE_TIMEOUT = 60_000;

export class FolderError extends Error {
  /** `code`: what the admin shows (web/admin/sections/PhotoFolders.tsx) */
  constructor(code, message = code) {
    super(message);
    this.code = code;
  }
}

function failureOf(err) {
  const m = String(err?.message || '');
  if (/too large/i.test(m)) return 'too_large';
  if (/^Timeout/i.test(m)) return 'timeout';
  if (/certificate/i.test(m)) return 'tls';
  return 'unreachable';
}

/** @param {{ url: string, user?: string, password?: string, insecureTls?: boolean }} opts url: core davUrl() */
export function davClient({ url, user = '', password = '', insecureTls = false }) {
  let received = 0;
  let digest = null; // { challenge, nc } once the server asked for it
  const authorization = (method, href) => {
    if (!user && !password) return null;
    if (!digest) return `Basic ${Buffer.from(`${user}:${password}`, 'utf8').toString('base64')}`;
    const u = new URL(href);
    digest.nc++;
    return digestAuth({ username: user, password }, digest.challenge, method, `${u.pathname}${u.search}`, digest.nc);
  };

  /** The Digest a 401 asks for, used from now on. False: it asks for something else. */
  const takeChallenge = (header) => {
    const ch = String(header || '').split(/,\s*(?=(?:Digest|Basic|Negotiate|NTLM)\b)/i).map(parseChallenge)
      .find((c) => c?.scheme === 'digest' && c.nonce && /^(md5|md5-sess|sha-256|sha-256-sess)?$/i.test(c.algorithm || ''));
    if (ch) digest = { challenge: ch, nc: 0 };
    return Boolean(ch);
  };

  async function call(method, href, { headers = {}, body, maxBytes, timeout, read }) {
    for (let attempt = 0; ; attempt++) {
      const auth = authorization(method, href);
      let res;
      try {
        res = await requestBuffer(href, { method, headers: { 'user-agent': 'Marco', ...headers, ...(auth ? { authorization: auth } : {}) }, body, insecureTls, maxBytes, timeout, read });
      } catch (err) {
        throw new FolderError(failureOf(err), err.message);
      }
      if (res.status === 401 && attempt === 0 && (user || password)) {
        if (takeChallenge(res.headers['www-authenticate'])) continue;
      }
      if (res.status === 401) throw new FolderError('auth');
      if (res.status === 403) throw new FolderError('denied');
      if (res.status === 404 || res.status === 410) throw new FolderError('not_found');
      if (res.status >= 300 && res.status < 400) throw new FolderError('redirect');
      if (res.status >= 500) throw new FolderError('unreachable', `HTTP ${res.status}`);
      return res;
    }
  }

  return {
    /** Bytes of the lists read so far. */
    received: () => received,
    /** The entries directly inside `rel` (core parseListing). */
    async list(rel = '') {
      const out = [];
      const pieces = multistatusPieces((xml) => { for (const e of parseListing(xml, url, rel)) out.push(e); }, ENTRY_MAX);
      const res = await call('PROPFIND', davHref(url, rel, true), { headers: { depth: '1', 'content-type': 'application/xml; charset=utf-8', accept: 'application/xml, text/xml' }, body: PROPFIND_BODY, maxBytes: LIST_MAX_BYTES, timeout: LIST_TIMEOUT, read: pieces.push })
        .catch((err) => { if (err.code === 'too_large') received += LIST_MAX_BYTES; throw err; });
      if (res.status !== 207) throw new FolderError('not_webdav', `HTTP ${res.status}`);
      received += res.size;
      try {
        parseListing(pieces.end(), url, rel);
      } catch (err) {
        throw new FolderError('not_webdav', err.message);
      }
      return out;
    },
    /** Where a file is and how to sign in for it, for a video that is passed on (lib/videoProxy.js). */
    file(rel) {
      const href = davHref(url, rel);
      return {
        url: new URL(href), insecureTls,
        headers: (challenge) => {
          if (challenge && !takeChallenge(challenge)) return null;
          const auth = authorization('GET', href);
          return { 'user-agent': 'Marco', ...(auth ? { authorization: auth } : {}) };
        },
      };
    },
    async read(rel, maxBytes) {
      const res = await call('GET', davHref(url, rel), { headers: { accept: 'image/*, */*;q=0.5' }, maxBytes, timeout: FILE_TIMEOUT });
      if (res.status !== 200) throw new FolderError('unreachable', `HTTP ${res.status}`);
      return res.buffer;
    },
  };
}
