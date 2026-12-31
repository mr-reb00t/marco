// What moves over a photo: the clip of a Live Photo, or a video among the photos (Photo.clip). The still is always drawn
// first by whoever shows the photo (the slideshow, a photo card, the photo opened by a tap); the clip goes over it, in the
// very place of the picture, and only once a frame of it is really painted. Whatever fails (a format this browser cannot
// play, a clip that is gone) leaves the still as it is.
//
// - One clip at a time on the whole page, gone when it ends.
// - A video that repeats (videoLoop.ts) goes on until the next photo is due, and then to the end of that time round.
// - None on a hidden page, at night, with lite mode, less motion or low performance; one that plays then stops.
import type { Photo, PhotoClip } from '../shared/types';
import { ctx } from './ctx';
import { mediaUrl } from './identity';
import { lessMotion } from './legible';
import type { PicRect } from './photoFit';
import { VideoLoop, dropVideo, frameOf, loopEnv, makeVideo } from './videoLoop';
import { videosHeld } from './videoPlayer';
import { badFormat, videoPlays, videoUnseen } from './videoProblems';

export const clipEnv = {
  /** a device with very little memory, or a screen set to save (main.ts) */
  low: (): boolean => false,
  /** this browser opens none of the videos that have no picture: the server is asked to leave them out (api.ts) */
  noVideo: false,
  /** the video behind the calendar moves (ambientVideo.ts) */
  behind: (): boolean => false,
};
const FRAME_MS = 15_000;

/** Videos may move on this page now. */
export function mayMove(): boolean {
  const c = document.documentElement.classList;
  return !document.hidden && !videosHeld() && !c.contains('lite') && !c.contains('night') && !lessMotion() && !clipEnv.low();
}
/** So may a clip over a photo: a light device has no room for one next to the video behind the calendar. */
export const clipsAllowed = (): boolean => mayMove() && !(loopEnv.light() && clipEnv.behind());

/** The id of the video in its address, as Immich or the folder has it. */
export const idOf = (src: string): string => /\/([\w-]+)(?:\?|$)/.exec(src)?.[1] ?? '';

/** A video that starts again for as long as it is on screen. */
export const repeats = (c: PhotoClip): boolean => c.kind === 'video' && !!c.repeat;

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
/** those that are not over: the one in `slot`, and the ones that repeat and wait until something may move again */
const alive = new Set<Clip>();

export class Clip {
  private box = document.createElement('div');
  private pic = document.createElement('div');
  /** null = it is over, or it waits (rest) */
  private video: VideoLoop | null = null;
  /** repeating: the next photo is due, this is the last time round */
  private last = false;
  private due = false;
  private over = false;
  private gone = false;
  private timers: ReturnType<typeof setTimeout>[] = [];
  private tick: ReturnType<typeof setInterval>;
  private size: ResizeObserver;

  constructor(private host: ClipHost, private clip: PhotoClip, private opts: ClipOptions) {
    alive.add(this);
    this.box.className = 'ph-clip';
    this.pic.className = 'ph-clip-pic';
    this.box.appendChild(this.pic);
    host.root.insertBefore(this.box, host.before());
    this.layout();
    this.size = new ResizeObserver(() => this.layout());
    this.size.observe(host.root);
    this.timers.push(setTimeout(() => {
      this.due = true;
      this.video?.start();
    }, opts.delay));
    this.tick = setInterval(() => this.check(), 200);
    if (clipsAllowed()) this.open();
  }

  private open(): void {
    slot = this;
    this.pic.replaceChildren();
    const { src, repeat, loop, maxSec, sound, volume = 60 } = this.clip;
    // (a Live Photo is seen all the same, as a photo)
    const isVideo = this.clip.kind === 'video';
    this.video = new VideoLoop(this.pic, {
      src: mediaUrl(src),
      repeat: repeat ?? (loop ? 'cut' : 'off'),
      maxSec,
      volume: sound ? volume / 100 : undefined,
      onShow: () => this.box.classList.add('is-on'),
      onEnd: (played, closed) => {
        if (closed && isVideo) void badFormat(src, 'photos', idOf(src));
        this.end(played);
      },
      onDrawn: isVideo ? (drawn) => (drawn ? videoPlays(idOf(src)) : videoUnseen(src, 'photos', idOf(src))) : undefined,
    });
    if (this.due) this.video.start();
  }

  /** The picture moved in its box (a new crop, a resize). */
  layout(): void {
    const r = this.host.rect();
    const pct = (n: number) => `${(n * 100).toFixed(3)}%`;
    Object.assign(this.pic.style, { left: pct(r.x), top: pct(r.y), width: pct(r.w), height: pct(r.h) });
  }

  private check(): void {
    if (!this.box.isConnected) this.end(false);
    else if (!clipsAllowed()) this.interrupt();
    else if (!this.video && !slot) this.open();
  }

  /** It is still this photo's, and goes on (or will, once something may move again) until it is taken off. */
  get goesOn(): boolean {
    return repeats(this.clip) && !this.over;
  }

  /** The next photo is due: true when it repeats and plays, it then ends (onEnd) after this time round. */
  finish(): boolean {
    this.last = this.goesOn && !!this.video;
    if (this.last) this.video!.finish();
    return this.last;
  }

  /**
   * Nothing may move now (a hidden page, the night, a clip opened by a tap): a video that repeats lets go of what it has and
   * is back by itself as soon as it may. False for the others, which are over.
   */
  rest(): boolean {
    if (!this.goesOn || this.last) return false;
    if (this.video) {
      this.letGo();
      this.box.classList.remove('is-on');
      // (its last frame fades with the box, and then goes too)
      const frame = this.pic.firstChild;
      if (frame) setTimeout(() => frame.parentNode === this.pic && this.pic.removeChild(frame), 450);
    }
    return true;
  }

  /** Its last frame stays, without a video element, until the next photo takes over (leave). */
  freeze(): void {
    if (this.over) return;
    this.letGo();
    this.release();
    // the next photo did not come: back to the still
    this.timers.push(setTimeout(() => this.leave(600), FRAME_MS));
  }

  /** The video goes; `keep`: a picture of what shows now takes its place. */
  private letGo(keep = !document.hidden): void {
    if (!this.video) return;
    const frame = keep && this.box.classList.contains('is-on') ? this.video.picture() : null;
    this.video.stop();
    this.video = null;
    if (frame) this.pic.appendChild(frame);
    if (slot === this) slot = null;
  }

  private release(): void {
    this.over = true;
    alive.delete(this);
    clearInterval(this.tick);
    this.timers.forEach(clearTimeout);
    this.timers = [];
  }

  /** Over: it played to its end, or it cannot go on (its last frame then fades from the still). */
  end(played: boolean): void {
    if (this.over) return;
    if (played && this.clip.kind === 'video') this.freeze();
    else this.leave(450);
    this.opts.onEnd(played);
  }

  /** Fade it away from the still (or from the photo that comes in under it) and be done. */
  leave(ms: number): void {
    if (this.gone) return;
    this.gone = true;
    // the video goes at once, only its last frame fades: the next one may need the decoder
    this.letGo(ms > 0 && !document.hidden);
    this.release();
    const out = () => {
      this.size.disconnect();
      this.box.remove();
    };
    if (!ms || !this.box.classList.contains('is-on') || document.hidden) return out();
    this.box.style.transitionDuration = `${ms}ms`;
    this.box.classList.remove('is-on');
    setTimeout(out, ms + 60);
  }

  /** Something else needs the place, or nothing may move any more. */
  interrupt(): void {
    if (!this.rest()) this.end(false);
  }
}

/**
 * Play `clip` over the still in `host`; null when nothing may move now or another clip plays (the still stays alone). A video
 * that repeats waits for its time instead.
 */
export function startClip(host: ClipHost, clip: PhotoClip, opts: ClipOptions): Clip | null {
  if (!clipsAllowed() && !repeats(clip)) return null;
  if (slot) {
    if (!opts.take) return null;
    slot.interrupt();
  }
  return new Clip(host, clip, opts);
}

/** Nothing moves from now on (the screen went private). */
export const stopClips = (): void => {
  for (const c of [...alive]) c.end(false);
};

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

async function firstFrame(src: string): Promise<string> {
  const v = makeVideo(mediaUrl(src));
  try {
    await new Promise<void>((res, rej) => {
      const t = setTimeout(() => rej(new Error('video did not load')), FRAME_MS);
      v.onloadeddata = () => { clearTimeout(t); if (v.videoWidth) return res(); void badFormat(src, 'photos', idOf(src)); rej(new NoDecoder('no picture')); };
      v.onerror = () => {
        clearTimeout(t);
        void badFormat(src, 'photos', idOf(src)).then((bad) => rej(bad ? new NoDecoder('video cannot be played') : new Error('video did not come')));
      };
    });
    const c = frameOf(v);
    return await new Promise<string>((res, rej) => c.toBlob((b) => (b ? res(URL.createObjectURL(b)) : rej(new Error('no frame'))), 'image/jpeg', 0.9));
  } finally {
    dropVideo(v);
  }
}

export const clipSig = (c: PhotoClip | undefined): string => (c ? JSON.stringify(c) : '');
