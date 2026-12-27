// What moves over a photo: the clip of a Live Photo, or a video among the photos (Photo.clip). The still is always drawn
// first by whoever shows the photo (the slideshow, a photo card, the photo opened by a tap); the clip goes over it, in the
// very place of the picture, and only once a frame of it is really painted. Whatever fails (a format this browser cannot
// play, a clip that is gone) leaves the still as it is.
//
// - One clip at a time on the whole page, in one <video>, gone when it ends.
// - None on a hidden page, at night, with lite mode, less motion or low performance; one that plays then stops.
import type { Photo, PhotoClip } from '../shared/types';
import { ctx } from './ctx';
import { mediaUrl } from './identity';
import { lessMotion } from './legible';
import type { PicRect } from './photoFit';
import { videosHeld } from './videoPlayer';

export const clipEnv = {
  /** a device with very little memory, or a screen set to save (main.ts) */
  low: (): boolean => false,
  /** this browser opens none of the videos that have no picture: the server is asked to leave them out (api.ts) */
  noVideo: false,
};
/** A clip that does not move for this long is given up. */
const STALL_MS = 15_000;
const FRAME_MS = 15_000;
const MAX_SIDE = 1920;

export function clipsAllowed(): boolean {
  const c = document.documentElement.classList;
  return !document.hidden && !videosHeld() && !c.contains('lite') && !c.contains('night') && !lessMotion() && !clipEnv.low();
}

function makeVideo(src: string): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = v.defaultMuted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('disablepictureinpicture', '');
  v.setAttribute('disableremoteplayback', '');
  v.src = mediaUrl(src);
  return v;
}
/** Let go of the decoder and the download. */
function drop(v: HTMLVideoElement): void {
  v.pause();
  v.removeAttribute('src');
  v.load();
}
function frameOf(v: HTMLVideoElement): HTMLCanvasElement {
  const s = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(v.videoWidth * s));
  c.height = Math.max(2, Math.round(v.videoHeight * s));
  c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
  return c;
}

export interface ClipHost {
  root: HTMLElement;
  /** what stays above the clip (captions, shades); null = nothing */
  before: () => Element | null;
  /** where the whole picture lies in `root` now */
  rect: () => PicRect;
}
export interface ClipOptions {
  /** the still's own transition: the clip loads meanwhile and starts after it */
  delay: number;
  /** it played to its end (true), or could not play or go on (false). Not called after leave(). */
  onEnd: (played: boolean) => void;
  /** take the place of a clip that plays elsewhere (a tap) */
  take?: boolean;
}

let slot: Clip | null = null;

export class Clip {
  private box = document.createElement('div');
  private pic = document.createElement('div');
  private v: HTMLVideoElement | null;
  private due = false;
  private asked = false;
  private over = false;
  private gone = false;
  private moved = performance.now();
  private at = -1;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private tick: ReturnType<typeof setInterval>;
  private size: ResizeObserver;

  constructor(private host: ClipHost, private clip: PhotoClip, private opts: ClipOptions) {
    slot = this;
    this.box.className = 'ph-clip';
    this.pic.className = 'ph-clip-pic';
    const v = (this.v = makeVideo(clip.src));
    v.loop = clip.loop === true;
    v.addEventListener('loadeddata', () => (v.videoWidth ? this.play() : this.end(false))); // (sound only: a picture it cannot decode)
    v.addEventListener('ended', () => this.end(true));
    v.addEventListener('error', () => this.end(false));
    this.pic.appendChild(v);
    this.box.appendChild(this.pic);
    host.root.insertBefore(this.box, host.before());
    this.layout();
    this.size = new ResizeObserver(() => this.layout());
    this.size.observe(host.root);
    this.timers.push(setTimeout(() => {
      this.due = true;
      this.play();
    }, opts.delay));
    this.tick = setInterval(() => this.check(), 200);
  }

  /** The picture moved in its box (a new crop, a resize). */
  layout(): void {
    const r = this.host.rect();
    const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
    Object.assign(this.pic.style, { left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) });
  }

  private async play(): Promise<void> {
    const v = this.v;
    if (!v || !this.due || this.asked || v.readyState < 2) return;
    this.asked = true;
    this.moved = performance.now();
    const shown = () => this.v === v && !this.over && this.box.classList.add('is-on');
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(shown);
    else (v as HTMLVideoElement).addEventListener('timeupdate', shown, { once: true });
    if (this.clip.sound) {
      v.volume = (this.clip.volume ?? 60) / 100;
      v.muted = false;
    }
    try {
      await v.play();
    } catch {
      // no sound before someone touched the page: without it
      if (this.v !== v || v.muted) return this.end(false);
      v.muted = true;
      await v.play().catch(() => this.end(false));
    }
  }

  private check(): void {
    const v = this.v;
    if (!v || this.over) return;
    if (!this.box.isConnected || !clipsAllowed()) return this.end(false);
    if (v.currentTime !== this.at) {
      this.at = v.currentTime;
      this.moved = performance.now();
    }
    if (this.clip.maxSec && v.currentTime >= this.clip.maxSec) return this.end(true);
    if (this.due && performance.now() - this.moved > STALL_MS) this.end(false);
  }

  /** Its last frame stays, without a video element, until the next photo takes over (leave). */
  freeze(): void {
    if (!this.v) return;
    this.picture();
    // the next photo did not come: back to the still
    this.timers.push(setTimeout(() => this.leave(600), FRAME_MS));
  }

  /** Its frame of now in the place of the video, which is let go. */
  private picture(): void {
    const v = this.v;
    if (!v) return;
    try {
      if (this.box.classList.contains('is-on') && v.videoWidth) this.pic.appendChild(frameOf(v));
    } catch { /* only a harder change */ }
    this.release();
  }

  private release(): void {
    this.over = true;
    clearInterval(this.tick);
    this.timers.forEach(clearTimeout);
    this.timers = [];
    if (this.v) {
      const v = this.v;
      this.v = null;
      v.remove();
      drop(v);
    }
    if (slot === this) slot = null;
  }

  private end(played: boolean): void {
    if (this.over) return;
    if (played && this.clip.kind === 'video') this.freeze();
    else {
      this.over = true;
      this.leave(450);
    }
    this.opts.onEnd(played);
  }

  /** Fade it away from the still (or from the photo that comes in under it) and be done. */
  leave(ms: number): void {
    if (this.gone) return;
    this.gone = true;
    const out = () => {
      this.release();
      this.size.disconnect();
      this.box.remove();
    };
    if (!ms || !this.box.classList.contains('is-on') || document.hidden) return out();
    // the video goes at once, only its last frame fades: the next one may need the decoder
    this.picture();
    this.box.style.transitionDuration = `${ms}ms`;
    this.box.classList.remove('is-on');
    setTimeout(out, ms + 60);
  }

  /** Something else needs the place, or nothing may move any more. */
  interrupt(): void {
    this.end(false);
  }
}

/** Play `clip` over the still in `host`; null when nothing may move now or another clip plays (the still stays alone). */
export function startClip(host: ClipHost, clip: PhotoClip, opts: ClipOptions): Clip | null {
  if (!clipsAllowed()) return null;
  if (slot) {
    if (!opts.take) return null;
    slot.interrupt();
  }
  return new Clip(host, clip, opts);
}

/** Nothing moves from now on (the screen went private). */
export const stopClips = (): void => slot?.interrupt();

// ---------------------------------------------------------------- the still of a video that has none

const frames = new Map<string, Promise<string>>();
const FRAMES = 4;
let opened = 0, refused = 0;

/** The address of a photo's still: its own, or a picture made here of the first frame of a video. Rejects when it cannot. */
export function stillUrl(p: Pick<Photo, 'url' | 'clip'>): string | Promise<string> {
  if (!p.clip || p.clip.still !== false) return mediaUrl(p.url);
  const src = p.clip.src;
  let f = frames.get(src);
  if (!f) {
    f = firstFrame(src);
    f.then(() => { opened++; }, (e) => {
      // the server away or the video gone says nothing of what this browser can open: asked for again the next time
      if (!(e instanceof NoDecoder)) return void (frames.get(src) === f && frames.delete(src));
      refused++;
      // iPhone videos (HEVC) on a browser that cannot open them: ask for a list without such videos
      if (!opened && refused >= 3 && !clipEnv.noVideo) {
        clipEnv.noVideo = true;
        window.dispatchEvent(new Event('marco:clips-off'));
      }
    });
  } else frames.delete(src);
  frames.set(src, f);
  while (frames.size > FRAMES) {
    const [k, old] = frames.entries().next().value!;
    frames.delete(k);
    void old.then((u) => URL.revokeObjectURL(u), () => {});
  }
  return f;
}

/** The video is there and this browser cannot show it. */
class NoDecoder extends Error {}
/** A failed <video> gives the same error for a format it cannot open and for a server that does not answer: ask. */
async function isThere(src: string): Promise<boolean> {
  const c = new AbortController();
  try {
    return (await fetch(mediaUrl(src), { headers: { range: 'bytes=0-0' }, signal: c.signal })).ok;
  } catch {
    return false;
  } finally {
    c.abort();
  }
}

async function firstFrame(src: string): Promise<string> {
  const v = makeVideo(src);
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('video did not load')), FRAME_MS);
      v.onloadeddata = () => { clearTimeout(t); if (v.videoWidth) res(); else rej(new NoDecoder('no picture')); };
      v.onerror = () => {
        clearTimeout(t);
        void isThere(src).then((there) => rej(there ? new NoDecoder('video cannot be played') : new Error('video did not come')));
      };
    });
    const c = frameOf(v);
    return await new Promise<string>((res, rej) => c.toBlob((b) => (b ? res(URL.createObjectURL(b)) : rej(new Error('no frame'))), 'image/jpeg', 0.9));
  } finally {
    drop(v);
  }
}

export const clipSig = (c: PhotoClip | undefined): string => (c ? JSON.stringify(c) : '');
