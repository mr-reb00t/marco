// The display's worker (/sw.js): lets a screen that was opened over https or on localhost start again while the
// server is down. scripts/vite-offline.mjs writes this file into the build with that build's file list; the page
// registers it (web/display/offline/keeper.ts) once the server has let the screen in.
//
// What it keeps, and nothing else:
//   - the display's own files of this build (public files, the page as a stranger gets it at /pair: no key, no data)
//   - the photos the screen showed last, under their address without the key or the screen, with a limit on how many and
//     how much
// The answers of the display API are kept by the page itself (web/display/offline/answers.ts), and requests to /api,
// the admin, the family pages and videos never go through here.
//
// The server always comes first: a page or a photo is only answered from here when the server cannot be reached (or
// a proxy in front says so). A 401 or 403 on a photo deletes the photos, the page deletes everything when the
// screen's access is gone, and a server that has no /sw.js any more (an older version, MARCO_OFFLINE=0) makes this
// worker delete what it kept and unregister itself.
/* global self, caches, clients, fetch, Response, Request, URL */
const BUILD = '__BUILD__';
/** Every file of the display, as paths from the root. The names carry a hash of the content. */
const FILES = ['__FILES__'];
/** The display's own script: a page that does not name it belongs to another build. */
const ENTRY = '__ENTRY__';

const PREFIX = 'marco-';
const SHELL = `${PREFIX}shell-${BUILD}`;
const PHOTOS = `${PREFIX}photos`;
const PAGE = '/pair';
/** How long the server gets to answer before the kept copy is used (ms). */
const PAGE_WAIT_MS = 8000;
const PHOTO_WAIT_MS = 10000;
const MAX_PHOTOS = 60;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MAX_PHOTOS_BYTES = 60 * 1024 * 1024;
const PHOTO_PATH = /^\/media\/(?:photos|immich|folders|avatars|mealie)\/[^/]+$/;

const files = new Set(FILES);
/** Set once this worker was told to forget everything: nothing is kept after that. */
let gone = false;

/** A page of the display: not the admin, a preview in it, the demo, the family page or a person's dashboard. */
const isDisplay = (u) =>
  (u.pathname === '/' || u.pathname === '/index.html' || u.pathname === '/pair' || u.pathname.startsWith('/d/'))
  && u.searchParams.get('preview') !== '1' && u.searchParams.get('demo') !== '1';

/** The answers a proxy gives for a server that is not there. */
const isDown = (r) => r.status === 502 || r.status === 503 || r.status === 504 || (r.status >= 520 && r.status <= 530);

/** Save this build's files. All or nothing: the page goes in last, and without it nothing here is used. */
async function fill() {
  if (gone) return;
  const c = await caches.open(SHELL);
  if (await c.match(PAGE)) return;
  await Promise.all(FILES.map(async (f) => {
    if (await c.match(f)) return;
    const r = await fetch(f, { credentials: 'omit' });
    if (!r.ok) throw new Error(`${f}: HTTP ${r.status}`);
    await c.put(f, r);
  }));
  const page = await fetch(PAGE, { credentials: 'omit', cache: 'no-store' });
  if (!page.ok || page.redirected || !(await page.clone().text()).includes(ENTRY)) throw new Error('the server has another build');
  if (!gone) await c.put(PAGE, page);
}

/** Delete everything that was kept. */
async function forget() {
  for (const k of await caches.keys()) if (k.startsWith(PREFIX)) await caches.delete(k);
}

/** This worker goes: what it kept first, then itself. Pages already open go on with the network. */
async function leave() {
  gone = true;
  await forget();
  await self.registration.unregister();
}

/** The server answers but no longer has this worker: leave. */
async function check() {
  try {
    const r = await fetch('/sw.js', { method: 'HEAD', cache: 'no-store', credentials: 'omit' });
    if (r.status === 404 || r.status === 410) await leave();
  } catch { /* not reachable: nothing learnt */ }
}

/** `promise`, or null after `ms` (the promise goes on). */
const within = (promise, ms) => Promise.race([promise, new Promise((done) => setTimeout(() => done(null), ms))]);

async function page(e) {
  const net = fetch(e.request).then((r) => {
    if (!isDown(r)) e.waitUntil(check());
    return r;
  });
  const r = await within(net.catch(() => null), PAGE_WAIT_MS);
  if (r && !isDown(r)) return r;
  const kept = await caches.match(PAGE, { cacheName: SHELL });
  return kept || r || net;
}

async function file(e, path) {
  // the name says the content, so a kept copy is the same file the server has
  return (await caches.match(path, { cacheName: SHELL })) || fetch(e.request);
}

/** The address a photo is kept under: its own without who asks for it (the key, or in open mode the screen). */
function photoKey(u) {
  const q = new URLSearchParams(u.search);
  for (const k of ['k', 'screen', 'via']) q.delete(k);
  const s = q.toString();
  return `${u.pathname}${s ? `?${s}` : ''}`;
}

/** Keep a photo and drop the oldest ones over the limits. */
async function keepPhoto(key, r) {
  if (gone || /no-store/i.test(r.headers.get('cache-control') || '') || !/^image\//i.test(r.headers.get('content-type') || '')) return;
  if (await caches.match(key, { cacheName: PHOTOS })) return;
  const body = await r.blob();
  if (!body.size || body.size > MAX_PHOTO_BYTES || gone) return;
  const c = await caches.open(PHOTOS);
  await c.put(key, new Response(body, { headers: { 'content-type': body.type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-kept-bytes': String(body.size) } }));
  // the oldest come first
  let total = 0;
  const all = await Promise.all((await c.keys()).map(async (k) => ({ k, n: Number((await c.match(k))?.headers.get('x-kept-bytes')) || 0 })));
  for (const x of all.reverse().map((x, i) => ({ ...x, i }))) {
    total += x.n;
    if (x.i >= MAX_PHOTOS || total > MAX_PHOTOS_BYTES) await c.delete(x.k);
  }
}

async function photo(e, u) {
  // the admin and the family pages show photos too: only a display's are looked at
  const from = e.clientId ? await clients.get(e.clientId) : null;
  if (!from || !isDisplay(new URL(from.url))) return fetch(e.request);
  const key = photoKey(u);
  const net = fetch(e.request).then((r) => {
    if (r.status === 401 || r.status === 403) e.waitUntil(caches.delete(PHOTOS));
    else if (r.ok) e.waitUntil(keepPhoto(key, r.clone()).catch(() => undefined));
    return r;
  });
  const r = await within(net.catch(() => null), PHOTO_WAIT_MS);
  if (r && !isDown(r)) return r;
  return (await caches.match(key, { cacheName: PHOTOS })) || r || net;
}

/** Photos the page showed before this worker was there (addresses): the browser still has them. */
async function seen(photos) {
  for (const a of Array.isArray(photos) ? photos.slice(-10) : []) {
    const u = new URL(String(a), self.location.origin);
    if (u.origin !== self.location.origin || !PHOTO_PATH.test(u.pathname)) continue;
    const r = await fetch(u.href);
    if (r.ok) await keepPhoto(photoKey(u), r);
  }
}

self.addEventListener('install', (e) => {
  // a worker of a new build takes over at once: the pages it answers come from the server anyway
  e.waitUntil(fill().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith(`${PREFIX}shell-`) && k !== SHELL) await caches.delete(k);
    await clients.claim();
  })());
});

self.addEventListener('fetch', (e) => {
  if (gone || e.request.method !== 'GET' || e.request.headers.has('range')) return;
  const u = new URL(e.request.url);
  if (u.origin !== self.location.origin) return;
  if (e.request.mode === 'navigate') {
    // not a frame of another page (a web widget's): the server says which frames may show Marco (app.js frameGuard),
    // and it has to see that the request is for one
    if (e.request.destination === 'document' && isDisplay(u)) e.respondWith(page(e));
  } else if (files.has(u.pathname)) e.respondWith(file(e, u.pathname));
  else if (PHOTO_PATH.test(u.pathname)) e.respondWith(photo(e, u));
});

self.addEventListener('message', (e) => {
  const what = e.data && e.data.type;
  // the server let the screen in: the files are there when it is needed (they may have been deleted since)
  if (what === 'marco:keep') e.waitUntil(Promise.all([fill(), seen(e.data.photos)]).catch(() => undefined));
  // private mode began: what the screen showed before may be hidden now
  else if (what === 'marco:forget-photos') e.waitUntil(caches.delete(PHOTOS));
  // the screen's access is gone, or keeping things is off
  else if (what === 'marco:leave') e.waitUntil(leave());
});
