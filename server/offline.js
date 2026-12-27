// What a display may keep to start while this server is down (docs/ARCHITECTURE.md, "Starting without the server").
// The build writes /sw.js (the worker of browsers on https or localhost) and /offline.json (the file list the Android
// app reads); this decides whether they are there. MARCO_OFFLINE=0 takes both away, and a worker that finds no
// /sw.js any more deletes what it kept and unregisters itself.

/** Displays may keep their files and last photos, unless MARCO_OFFLINE=0. */
export const offlineAllowed = (env = process.env) => String(env.MARCO_OFFLINE ?? '').trim() !== '0';

/** Express handler in front of the static files, for /sw.js and /offline.json. */
export function offlineFiles(req, res, next) {
  if (offlineAllowed()) return next();
  res.status(404).set('cache-control', 'no-store').type('text/plain').send('not found');
}

/** The worker only ever talks to this server. */
export const WORKER_CSP = "default-src 'none'; connect-src 'self'";

/**
 * May the display behind this request keep things? Not one that is let in by an admin session: when it signs out, the
 * browser it leaves behind may be anybody's.
 */
export const mayKeep = (access, env = process.env) => offlineAllowed(env) && access?.via !== 'session';
