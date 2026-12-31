// A video that fills an element, and what it does at its end: stop there, start again at once, or start again with its end
// fading into its beginning. It knows nothing of what is around it: whoever makes one says where it goes, when it starts and
// when nothing may move (stop).
//
// With a fade, the last seconds go on moving under the beginning, which comes in over them in a second <video> of the same
// file; the two then take turns, so nothing is made or loaded again from one time round to the next. A light device
// (loopEnv.light) has one decoder to spare: there a picture of the end stays over the video that starts again and fades away,
// in less time because it does not move.
//
// 'boomerang' plays it forwards and then backwards, from frames kept during the first time round (frameTape.ts). What cannot be
// kept (longer than 20 s, a light device, one that does not keep up) repeats with the short fade.
import { FrameTape } from './frameTape';
import { cannotOpen, watchDrawn } from './videoProblems';

export type VideoRepeat = 'off' | 'cut' | 'fade' | 'fadeLong' | 'boomerang';

export const loopEnv = {
  /** a device that plays one video well but not two at once (a Raspberry Pi, a TV stick) */
  light: (): boolean => false,
};

/**
 * How long the end and the beginning are seen together (s): while both move, and with a picture of the end. Never more than
 * FADE_PART of what repeats.
 */
const FADES: Partial<Record<VideoRepeat, { moving: number; still: number }>> = {
  fade: { moving: 2, still: 1 },
  fadeLong: { moving: 3.5, still: 1.5 },
  boomerang: { moving: 2, still: 1 },
};
const FADE_PART = 1 / 3;
/** From the frames drawn backwards to the video that starts, both at rest on the same picture (ms). */
const TURN_MS = 200;
/** The second <video> is made this long before it is needed the first time (s). */
const AHEAD_S = 6;
/** Frames lost while two play, from which on this device gets only one. */
const LOST_PART = 0.3;
/** A video that does not move for this long is given up. */
const STALL_MS = 15_000;
/** One that was on hold goes on sooner than this, or not at all. */
const WAKE_MS = 3000;
const TICK_MS = 200;
/** Some TVs draw a video outside the page and never tell of a frame: one that has played this long (s) is on screen. */
const SHOWN_SEC = 0.4;
/** One that rests this long at its very end is over. */
const END_MS = 500;
const MAX_SIDE = 1920;

export function makeVideo(src: string): HTMLVideoElement {
  const v = document.createElement('video');
  v.muted = v.defaultMuted = true;
  v.playsInline = true;
  v.preload = 'auto';
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.setAttribute('disablepictureinpicture', '');
  v.setAttribute('disableremoteplayback', '');
  v.src = src;
  return v;
}
/** Let go of the decoder and the download. */
export function dropVideo(v: HTMLVideoElement): void {
  v.pause();
  v.removeAttribute('src');
  v.load();
}
/** A canvas with the picture of `v`, or of `layers`, which lie one over the other in its place, as they show now. */
export function frameOf(v: HTMLVideoElement, layers: Iterable<Element> = [v], c = document.createElement('canvas')): HTMLCanvasElement {
  const s = Math.min(1, MAX_SIDE / Math.max(v.videoWidth, v.videoHeight));
  const w = Math.max(2, Math.round(v.videoWidth * s)), h = Math.max(2, Math.round(v.videoHeight * s));
  // (setting the size of a canvas, also to what it is, makes its memory again)
  if (c.width !== w || c.height !== h) [c.width, c.height] = [w, h];
  const g = c.getContext('2d')!;
  for (const l of layers) {
    g.globalAlpha = l.isConnected ? Number(getComputedStyle(l).opacity) : 1;
    g.drawImage(l as HTMLVideoElement | HTMLCanvasElement, 0, 0, w, h);
  }
  return c;
}
/** This page can read the picture of a video (not known until one was read). */
let readable = false;
/** As frameOf, or null where a page cannot read a video: some TVs draw it outside the page, and the canvas stays black. */
export function pictureOf(...args: Parameters<typeof frameOf>): HTMLCanvasElement | null {
  const c = frameOf(...args);
  if (readable) return c;
  const probe = document.createElement('canvas');
  probe.width = probe.height = 8;
  const g = probe.getContext('2d')!;
  g.drawImage(c, 0, 0, 8, 8);
  readable = g.getImageData(0, 0, 8, 8).data.some((n, i) => i % 4 !== 3 && n > 0);
  return readable ? c : null;
}
const lost = (v: HTMLVideoElement): [number, number] => {
  const q = v.getVideoPlaybackQuality?.();
  return q ? [q.droppedVideoFrames, q.totalVideoFrames] : [0, 0];
};
/** Two at once did not go well on this page. */
let onlyOne = false;

export interface VideoLoopOptions {
  src: string;
  repeat: VideoRepeat;
  /** the longest it plays, or the part of it that repeats (s); 0 or nothing = whole */
  maxSec?: number;
  /** 0..1; nothing = no sound */
  volume?: number;
  /** its first frame is on screen */
  onShow: () => void;
  /**
   * it played to its end (true), or could not play or go on (false); `closed`: it never showed, as this browser cannot open it or
   * the server does not answer (videoProblems.ts badFormat). It stays as it is until stop().
   */
  onEnd: (played: boolean, closed: boolean) => void;
  /** once it has played for a while: whether the page gets its pictures (videoProblems.ts watchDrawn) */
  onDrawn?: (drawn: boolean) => void;
}

export class VideoLoop {
  /** the one that plays */
  private v: HTMLVideoElement;
  /** the same video at its start, for the next time round, and whether both play now */
  private twin: HTMLVideoElement | null = null;
  private both = false;
  /** the second one did not come: this video goes on with one */
  private single = false;
  private turn: ReturnType<typeof setTimeout> | undefined;
  /** boomerang: its frames, while it can be played backwards */
  private tape: FrameTape | null = null;
  /** what lies over the video while it goes back to its start (a picture of its end, or it all backwards), and whether it does */
  private tail: HTMLCanvasElement | null = null;
  private turning = false;
  private due = false;
  private asked = false;
  private seen = false;
  /** it goes on after hold(), and has not moved yet */
  private waking = false;
  private last: boolean;
  private over = false;
  private unwatch: (() => void) | undefined;
  private moved = performance.now();
  private at = -1;
  private tick = setInterval(() => this.check(), TICK_MS);

  /** Loads the video into `root`, over what is there; it plays from start() on. */
  constructor(private root: HTMLElement, private o: VideoLoopOptions) {
    this.last = o.repeat === 'off';
    const v = (this.v = this.make());
    v.loop = o.repeat === 'cut';
    v.addEventListener('loadeddata', () => {
      if (this.v !== v) return;
      if (v.videoWidth) void this.play();
      else this.end(false); // (sound only: a picture it cannot decode)
    });
    root.appendChild(v);
  }

  start(): void {
    this.due = true;
    void this.play();
  }

  /** No more after this time round: onEnd comes at its end. */
  finish(): void {
    this.last = true;
    this.v.loop = false;
  }

  /**
   * Stay on this picture (a hidden page), and go on from it. False = it cannot wait now: not on screen yet, or on its way
   * back to its start. One that does not go on ends (onEnd).
   */
  hold(on: boolean): boolean {
    const v = this.v;
    if (on && this.due) {
      if (this.over || !this.seen || this.both || this.turning || this.tape) return false;
      clearTimeout(this.turn);
      this.due = false;
      v.pause();
    } else if (!on && !this.due) {
      this.due = this.waking = true;
      this.at = v.currentTime;
      this.moved = performance.now();
      v.play().catch(() => this.due && this.end(false));
    }
    return true;
  }

  /** What shows now, or null when there is nothing yet. */
  picture(): HTMLCanvasElement | null {
    try {
      return this.v.videoWidth ? pictureOf(this.v, [...this.root.children].filter((e) => e === this.v || e === this.twin || e === this.tail)) : null;
    } catch {
      return null;
    }
  }

  /** Take it off and let go of everything. No callback comes after this. */
  stop(): void {
    this.over = true;
    clearInterval(this.tick);
    clearTimeout(this.turn);
    this.unwatch?.();
    this.tail?.remove();
    for (const v of [this.v, this.twin]) {
      if (!v) continue;
      v.remove();
      dropVideo(v);
    }
    this.tape?.free();
    this.twin = this.tail = this.tape = null;
  }

  private make(): HTMLVideoElement {
    const v = makeVideo(this.o.src);
    v.addEventListener('ended', () => {
      if (this.v === v && !this.both) this.atEnd();
    });
    v.addEventListener('error', () => {
      if (this.v === v) this.end(false);
      else if (this.twin === v) {
        this.single = true;
        this.alone();
      }
    });
    return v;
  }

  private end(played: boolean): void {
    if (this.over) return;
    this.over = true;
    clearInterval(this.tick);
    clearTimeout(this.turn);
    this.o.onEnd(played, !played && !this.seen && cannotOpen(this.v));
  }

  private async play(): Promise<void> {
    const v = this.v;
    if (!this.due || this.asked || this.over || v.readyState < 2) return;
    this.asked = true;
    this.moved = performance.now();
    if (this.o.onDrawn) this.unwatch = watchDrawn(v, this.o.onDrawn);
    if ('requestVideoFrameCallback' in v) this.frames(v);
    else (v as HTMLVideoElement).addEventListener('timeupdate', () => this.shown(), { once: true });
    if (this.o.repeat === 'boomerang' && !onlyOne && !loopEnv.light() && FrameTape.takes(v, this.stopAt(v))) {
      try {
        this.tape = new FrameTape(v);
      } catch { /* no worker: with a fade */ }
    }
    if (this.o.volume !== undefined) {
      v.volume = this.o.volume;
      v.muted = false;
    }
    try {
      await v.play();
    } catch {
      if (!this.due) return; // (hold)
      // no sound before someone touched the page: without it
      if (this.over || v.muted) return this.end(false);
      v.muted = true;
      await v.play().catch(() => this.due && this.end(false));
    }
  }

  /** Its first frame is on screen. Several in a row: they are drawn in the page, so it can read them, also black ones. */
  private frames(v: HTMLVideoElement): void {
    let n = 0, first = 0;
    const frame = (now: number) => {
      this.shown();
      first ||= now;
      if (++n < 3) v.requestVideoFrameCallback(frame);
      // (a TV that draws it outside the page may tell of one, now and then)
      else if (now - first < 1000) readable = true;
    };
    v.requestVideoFrameCallback(frame);
  }

  private shown(): void {
    if (this.over || this.seen) return;
    this.seen = true;
    this.o.onShow();
  }

  private check(): void {
    const v = this.v;
    if (this.asked && v.currentTime > SHOWN_SEC) this.shown();
    if (v.currentTime !== this.at) {
      this.at = v.currentTime;
      this.moved = performance.now();
      if (this.due) this.waking = false;
    }
    if (this.asked && !this.due) return;
    const still = performance.now() - this.moved;
    if (this.due && still > (this.waking ? WAKE_MS : STALL_MS)) return this.end(false);
    if (this.both || this.turning) return;
    // (WebKit may stop a hair before the end and never say `ended`)
    if (this.asked && still > END_MS && v.duration - v.currentTime < 0.3) return this.atEnd();
    if (this.o.maxSec && v.currentTime >= this.o.maxSec) return this.atEnd();
    if (this.fades) this.ahead(v);
  }

  /** It played as far as it goes. */
  private atEnd(): void {
    if (this.last) this.end(true);
    else this.again();
  }

  private get fades() {
    return this.tape ? undefined : FADES[this.o.repeat];
  }

  /** Where it starts again (s); some videos do not say how long they are. */
  private stopAt(v: HTMLVideoElement): number {
    return Math.min(v.duration || Infinity, this.o.maxSec || Infinity);
  }

  /** Have the second <video> ready in time, and start it when the last seconds begin. */
  private ahead(v: HTMLVideoElement): void {
    if (this.last || this.single || onlyOne || loopEnv.light()) return this.alone();
    const stop = this.stopAt(v);
    // (a length that is not known: the picture of its end does it)
    if (!this.asked || stop === Infinity) return;
    const sec = Math.min(this.fades!.moving, stop * FADE_PART);
    const left = stop - sec - v.currentTime;
    if (!this.twin && left < AHEAD_S) {
      this.twin = this.make();
      // the first one lies under it for good: over the end it fades in, and at its own end it fades out
      this.twin.style.opacity = '0';
      v.after(this.twin);
    }
    if (left * 1000 < TICK_MS + 50) {
      clearTimeout(this.turn);
      this.turn = setTimeout(() => void this.overlap(v, stop, sec), Math.max(0, left * 1000));
    }
  }

  /** One <video> from now on. */
  private alone(): void {
    const t = this.twin;
    if (!t) return;
    clearTimeout(this.turn);
    this.twin = null;
    this.both = false;
    // (the one that plays may be the upper one, which stays as it is)
    t.remove();
    dropVideo(t);
    if (!this.over && this.v.ended) this.atEnd();
  }

  /** The beginning fades in over the end, which goes on moving. */
  private async overlap(v: HTMLVideoElement, stop: number, sec: number): Promise<void> {
    const next = this.twin;
    // not loaded in time: this once with the picture of its end
    if (!next || this.over || this.last || this.v !== v || this.both || next.readyState < 3 || stop - v.currentTime < sec / 2) return;
    this.both = true;
    const before = [...lost(v), ...lost(next)];
    next.muted = v.muted;
    if (!v.muted) next.volume = 0;
    try {
      await next.play();
    } catch {
      if (this.over || this.twin !== next) return;
      onlyOne = true;
      return this.alone();
    }
    if (this.over || this.twin !== next) return;
    const ms = Math.max(100, Math.min(stop - v.currentTime, sec) * 1000);
    // of the two the upper one fades: in when it is the beginning, out when it is the end
    const starts = !!(v.compareDocumentPosition(next) & Node.DOCUMENT_POSITION_FOLLOWING);
    const upper = starts ? next : v;
    const [from, to] = starts ? [0, 1] : [1, 0];
    upper.style.opacity = String(to);
    const fade = upper.animate([{ opacity: from }, { opacity: to }], { duration: ms, easing: 'ease-in-out' });
    this.v = next;
    this.twin = v;
    if (!v.muted) this.mix(v, next, fade, ms);
    fade.onfinish = () => {
      if (this.over || this.twin !== v) return;
      this.both = false;
      const [gone, all, gone2, all2] = [...lost(v), ...lost(next)].map((n, i) => n - before[i]);
      if (all + all2 > 20 && gone + gone2 > (all + all2) * LOST_PART) {
        onlyOne = true;
        return this.alone();
      }
      v.pause();
      v.currentTime = 0;
    };
  }

  /** The sound of the one goes over into the sound of the other. */
  private mix(from: HTMLVideoElement, to: HTMLVideoElement, fade: Animation, ms: number): void {
    const volume = this.o.volume ?? 1;
    const id = setInterval(() => {
      const part = fade.playState === 'running' ? Math.min(1, Number(fade.currentTime ?? 0) / ms) : 1;
      from.volume = volume * Math.sqrt(1 - part);
      to.volume = volume * Math.sqrt(part);
      if (part === 1 || this.over) clearInterval(id);
    }, 50);
  }

  /** Back to its start in the same <video>. With a fade, the picture of its end stays over it and goes once it has started. */
  private again(): void {
    const v = this.v;
    const back = () => {
      if (this.over) return;
      v.currentTime = 0;
      v.play().catch(() => this.due && this.end(false));
    };
    if (this.turning) return;
    if (this.tape) return void this.backwards(this.tape);
    const tail = this.fades && pictureOf(v, [v], this.tail ?? undefined);
    if (!this.fades || !tail) return back();
    this.tail = tail;
    this.turning = true;
    const ms = Math.min(this.fades.still, v.currentTime * FADE_PART) * 1000;
    tail.style.opacity = '1';
    if (!tail.isConnected) v.after(tail);
    v.addEventListener('seeked', () => {
      this.turning = false;
      tail.style.opacity = '0';
      tail.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, easing: 'ease-out' });
    }, { once: true });
    // a video shows a new frame at once, a canvas with the next one of the page: first the canvas
    requestAnimationFrame(() => requestAnimationFrame(back));
  }

  /** From its end to its start on a canvas over it, and forwards again. */
  private async backwards(tape: FrameTape): Promise<void> {
    const v = this.v;
    this.turning = true;
    v.pause();
    const good = await tape.end();
    if (this.over) return;
    const drop = () => {
      tape.free();
      this.tape = null;
    };
    if (!good) {
      drop();
      this.turning = false;
      return this.again();
    }
    const top = (this.tail = tape.canvas);
    top.style.opacity = '0';
    if (!top.isConnected) v.after(top);
    let first = true;
    tape.back(() => {
      this.moved = performance.now();
      if (!first) return;
      first = false;
      top.style.opacity = '1';
      // (once the canvas is on screen: a video shows a new frame before the page does)
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!this.over) v.currentTime = 0;
      }));
    }, (well) => {
      this.turning = false;
      if (this.last) return this.end(true);
      if (!well) drop();
      v.play().catch(() => this.due && this.end(false));
      top.style.opacity = '0';
      top.animate([{ opacity: 1 }, { opacity: 0 }], { duration: TURN_MS }).onfinish = () => {
        if (this.tape || this.tail !== top) return;
        top.remove();
        this.tail = null;
      };
    });
  }
}
