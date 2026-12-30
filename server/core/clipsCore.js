// Movement among the photos of an Immich album or a folder (`clips` of a photo setting: the Fondo, a photo card, the
// sidebar or a special background): Live Photos that move and videos that take their turn. Both off until asked for,
// and stored only then. Pure: the validator, the server, the admin and the display use it.

/**
 * live: 'off' | 'once' | 'loop' (while the photo is on screen); videos: 'off' | 'also' | 'only'; repeat: what a video does at
 * its end (or at maxSec): 'off' = the next photo comes, else it starts again until the next photo is due, and for ever when
 * it is the only one: at once ('cut'), its end fades into its beginning ('fade', 'fadeLong'), or forwards and backwards
 * ('boomerang')
 */
export const CLIP_DEFAULTS = Object.freeze({ live: 'off', videos: 'off', repeat: 'off', maxSec: 20, sound: false, volume: 60 });
export const CLIP_LIVE = ['off', 'once', 'loop'];
export const CLIP_VIDEOS = ['off', 'also', 'only'];
export const CLIP_REPEAT = ['off', 'cut', 'fade', 'fadeLong', 'boomerang'];
/** The longest a video plays, in seconds; 0 = whole. */
export const CLIP_SECONDS = [10, 20, 30, 60, 0];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** `clips` cleaned: only what differs from CLIP_DEFAULTS, undefined when nothing does. */
export function sanitizeClips(raw, err = () => {}, path = 'clips') {
  if (raw === undefined || raw === null) return undefined;
  if (!isObj(raw)) { err(path, 'expected object'); return undefined; }
  const out = {};
  const put = (k, ok, message) => {
    if (raw[k] === undefined) return;
    if (!ok(raw[k])) err(`${path}.${k}`, message);
    else if (raw[k] !== CLIP_DEFAULTS[k]) out[k] = raw[k];
  };
  put('live', (v) => CLIP_LIVE.includes(v), `must be one of ${CLIP_LIVE.join(', ')}`);
  put('videos', (v) => CLIP_VIDEOS.includes(v), `must be one of ${CLIP_VIDEOS.join(', ')}`);
  put('repeat', (v) => CLIP_REPEAT.includes(v), `must be one of ${CLIP_REPEAT.join(', ')}`);
  put('maxSec', (v) => CLIP_SECONDS.includes(v), `must be one of ${CLIP_SECONDS.join(', ')}`);
  put('sound', (v) => typeof v === 'boolean', 'expected boolean');
  put('volume', (v) => Number.isInteger(v) && v >= 0 && v <= 100, 'must be between 0 and 100');
  return Object.keys(out).length ? out : undefined;
}

export const clipsOf = (clips) => ({ ...CLIP_DEFAULTS, ...(isObj(clips) ? clips : {}) });
export const wantsLive = (clips) => { const c = clipsOf(clips); return c.live !== 'off' && c.videos !== 'only'; };
export const wantsVideos = (clips) => clipsOf(clips).videos !== 'off';
export const wantsStills = (clips) => clipsOf(clips).videos !== 'only';

/** `clip` of a photo as the display gets it. `still` false: there is no picture of it, the display takes its first frame. */
export function clipFor(kind, src, clips, { sec = 0, still = true } = {}) {
  const c = clipsOf(clips);
  if (kind === 'live') return { kind, src, ...(c.live === 'loop' ? { loop: true } : {}) };
  return {
    kind, src, ...(c.repeat !== 'off' ? { repeat: c.repeat } : {}), ...(c.maxSec ? { maxSec: c.maxSec } : {}), ...(sec ? { sec } : {}),
    ...(c.sound ? { sound: true, volume: c.volume } : {}), ...(still ? {} : { still: false }),
  };
}
