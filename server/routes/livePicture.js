// A live picture sent to a display (multipart/x-mixed-replace, Marco's own boundary): the cards and the alerts with an
// MJPEG camera (cameras.js) or a Home Assistant one (ha.js).
import { holdLivePicture } from '../displayAccess.js';
import { LIVE_BOUNDARY } from '../haCamera.js';

/** A live picture is opened again by the display after this long (the server ends it). */
export const LIVE_CONN_MS = 10 * 60_000;
/** How often a live picture checks that it may still be shown. */
export const LIVE_CHECK_MS = 5000;
/** Live pictures of one kind one display credential may hold open at once (a screen shows one; one more for a reconnect). */
export const LIVE_PER_CREDENTIAL = 2;

/** Who a request or a stream belongs to: its display credential, or its address in open mode. */
export const credOf = (access, ip) => access?.credHash || `${access?.via}:${ip}`;

const liveByCred = new Map(); // credential|slot → open live pictures

/** Testing helper. */
export const _resetLivePictures = () => liveByCred.clear();

/**
 * Send a live picture on `res`. `watch(sink)`: watchCamera or watchLive of the camera. `screenId`: whose picture it is.
 * `slot`: what it counts as; one credential holds LIVE_PER_CREDENTIAL of each, whatever the screens. `allowed()` is asked
 * every few seconds. The picture ends when it says no, when the credential stops being valid or may not read that screen
 * any more (at once when it is revoked, displayAccess.js), after LIVE_CONN_MS, or when the display goes.
 */
export function pipeLive(req, res, watch, { screenId, slot, allowed }) {
  const cred = `${credOf(req.displayAccess, req.ip)}|${slot}`;
  if ((liveByCred.get(cred) ?? 0) >= LIVE_PER_CREDENTIAL) return res.status(503).json({ error: 'busy' });
  let ended = false;
  let w = null;
  let hold = null;
  let maxTimer = null;
  let checkTimer = null;
  const end = () => {
    if (ended) return;
    ended = true;
    clearTimeout(maxTimer);
    clearInterval(checkTimer);
    w?.leave();
    if (hold) {
      hold.leave();
      const n = (liveByCred.get(cred) ?? 1) - 1;
      if (n > 0) liveByCred.set(cred, n);
      else liveByCred.delete(cred);
    }
    if (!res.writableEnded) res.end();
  };
  w = watch({
    frame(bytes) {
      // a viewer that cannot keep up skips pictures instead of piling them up in memory
      if (ended || res.writableNeedDrain) return;
      res.write(bytes);
    },
    end,
  });
  if (!w.ok) {
    ended = true;
    return res.status(503).json({ error: w.error });
  }
  liveByCred.set(cred, (liveByCred.get(cred) ?? 0) + 1);
  hold = holdLivePicture(req, screenId, end);
  res.status(200);
  res.set('content-type', `multipart/x-mixed-replace; boundary=${LIVE_BOUNDARY}`);
  res.set('x-content-type-options', 'nosniff');
  res.set('x-accel-buffering', 'no');
  res.flushHeaders();
  maxTimer = setTimeout(end, LIVE_CONN_MS);
  checkTimer = setInterval(() => {
    if (!hold.ok() || !allowed()) end();
  }, LIVE_CHECK_MS);
  res.on('close', end);
}
