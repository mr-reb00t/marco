// The ambient effect (background.ambient) and its video (background.ambientVideo, self-hosted only): one video of the library or of
// an Immich album, again and again behind the calendar, under a veil of the page's colour. Pure: the validator, the server,
// the admin and the display use it.
import { CLIP_REPEAT } from './clipsCore.js';
import { IMMICH_ID_RE } from './immichCore.js';
import { VIDEO_SOURCES, isVideoFile } from './videoCore.js';

/** What moves behind the calendar. */
export const AMBIENTS = ['aurora', 'particles', 'video', 'none'];
/** The layouts that show it (a photo behind the whole screen covers it on any of them). */
export const AMBIENT_PRESETS = ['bigCalendar', 'agenda', 'topBottom', 'today', 'twoWeeks', 'people', 'planner', 'widget', 'canvas'];
/** How it repeats: every way but stopping (core/clipsCore.js). */
export const AMBIENT_REPEAT = CLIP_REPEAT.filter((r) => r !== 'off');
export const AMBIENT_DIM_MAX = 0.9;
export const AMBIENT_VIDEO_DEFAULTS = Object.freeze({ source: 'local', repeat: 'fadeLong', dim: 0.8 });

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * `background.ambientVideo` cleaned: { source, file? | albumId?, assetId?, repeat, dim }, undefined when there is none. It stays while
 * another effect is chosen. Without a video chosen the screen shows the calm look of the aurora.
 */
export function sanitizeAmbientVideo(raw, { err = () => {}, path = 'ambientVideo', immichAvailable = true } = {}) {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { err(path, 'expected object'); return undefined; }
  const D = AMBIENT_VIDEO_DEFAULTS;
  const pick = (k, ok, message) => {
    if (raw[k] === undefined || raw[k] === null || raw[k] === '') return undefined;
    if (ok(raw[k])) return raw[k];
    err(`${path}.${k}`, message);
    return undefined;
  };
  const source = pick('source', (v) => VIDEO_SOURCES.includes(v), `must be one of ${VIDEO_SOURCES.join(', ')}`) ?? D.source;
  if (source === 'immich' && !immichAvailable) { err(`${path}.source`, 'not available on this server'); return undefined; }
  const id = (v) => typeof v === 'string' && IMMICH_ID_RE.test(v);
  const file = source === 'local' ? pick('file', isVideoFile, 'invalid file name') : undefined;
  const albumId = source === 'immich' ? pick('albumId', id, 'invalid album id')?.toLowerCase() : undefined;
  const assetId = albumId ? pick('assetId', id, 'invalid video id')?.toLowerCase() : undefined;
  return {
    source, ...(file ? { file } : {}), ...(albumId ? { albumId } : {}), ...(assetId ? { assetId } : {}),
    repeat: pick('repeat', (v) => AMBIENT_REPEAT.includes(v), `must be one of ${AMBIENT_REPEAT.join(', ')}`) ?? D.repeat,
    dim: pick('dim', (v) => typeof v === 'number' && v >= 0 && v <= AMBIENT_DIM_MAX, `must be between 0 and ${AMBIENT_DIM_MAX}`) ?? D.dim,
  };
}

/** Its choice as the settings of a playlist of that one video (server/videos.js), or null while none is chosen. */
export const ambientVideoBlock = (v) => (v?.source === 'local' && v.file ? { source: 'local', files: [v.file], immichAlbumIds: [], order: 'name' }
  : v?.source === 'immich' && v.albumId && v.assetId ? { source: 'immich', files: [], immichAlbumIds: [v.albumId], assetId: v.assetId, order: 'name' } : null);
