// Videos (self-hosted only, server/videos.js): the library in the admin, and the playlists of the displays.
import { Router } from 'express';
import { getConfig } from '../store.js';
import { requireAuth } from '../auth.js';
import { requestScreen } from '../displayAccess.js';
import { screenPrivacy } from '../privacy.js';
import { publish } from '../pollHub.js';
import { screenVideoBlocks } from '../core/screens.js';
import { isVideoFile } from '../core/videoCore.js';
import { CANVAS_ID_RE } from '../core/canvasCore.js';
import {
  VIDEO_CONFLICTS, cleanupVideoTemp, deleteVideo, finishUpload, getVideo, listVideos, posterMiddleware, savePoster, videoPlaylist,
  videoUploadMiddleware,
} from '../videos.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ITEM_RE = CANVAS_ID_RE;
/** The displays fetch their playlists again (a video added, replaced or removed). */
const changed = () => publish('videos', {});

export function videosAdminRouter() {
  const r = Router();
  r.use('/videos', requireAuth, (req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  r.get('/videos', (req, res) => res.json(listVideos()));
  // multipart, field "video" (one file, at most 2 GiB); ?onConflict=replace|rename|skip (default rename)
  r.post('/videos', (req, res, next) => {
    const p = req.query.onConflict;
    if (p !== undefined && p !== '' && !VIDEO_CONFLICTS.includes(p)) return res.status(400).json({ error: 'onConflict must be one of: replace, rename, skip' });
    req.conflictPolicy = p || 'rename';
    cleanupVideoTemp();
    next();
  }, videoUploadMiddleware(), (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'video file required (field "video")' });
    const out = finishUpload(req.file, req.conflictPolicy);
    if (out.status !== 'skipped') changed();
    res.json(out);
  });
  // multipart: an optional "poster" (JPEG or WebP, ≤ 2 MB) and the fields duration, width, height
  r.post('/videos/:name/poster', (req, res, next) => {
    if (!getVideo(req.params.name)) return res.status(404).json({ error: 'not found' });
    next();
  }, posterMiddleware(), (req, res) => {
    const v = savePoster(req.params.name, req.file?.buffer ?? null, req.body ?? {});
    changed();
    res.json(v);
  });
  r.delete('/videos/:name', (req, res) => {
    if (!isVideoFile(req.params.name) || !deleteVideo(req.params.name)) return res.status(404).json({ error: 'not found' });
    changed();
    res.json({ ok: true });
  });
  return r;
}

/**
 * GET /api/display/videos[?item=<card id>]: the playlist of the screen's Vídeos layout, or of one Vídeo card of its
 * Personalizado layout, from the saved settings (the display never names a file or an album). Only the requesting
 * display's screen; while it is private with "hide photos" the list is empty (`hidden: true`).
 */
export function videosDisplayRouter() {
  const r = Router();
  r.get('/display/videos', wrap(async (req, res) => {
    res.set('cache-control', 'no-store');
    const cfg = getConfig();
    const { screen } = requestScreen(cfg, req);
    let key = '';
    if (req.query.item !== undefined) {
      key = typeof req.query.item === 'string' ? req.query.item : '';
      if (!ITEM_RE.test(key)) return res.status(404).json({ error: 'not_found' });
    }
    const target = screenVideoBlocks(screen).find((x) => x.key === key);
    if (!target) return res.status(404).json({ error: 'not_found' });
    if (screen.privacy?.hidePhotos && screenPrivacy(cfg, screen).active) return res.json({ items: [], hash: 'hidden', hidden: true });
    res.json(await videoPlaylist(target.block));
  }));
  return r;
}
