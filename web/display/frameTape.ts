// A video played backwards, which no browser does: while it plays forwards its frames are kept as small pictures, and then
// drawn from the last to the first on a canvas that lies over it. Made for short clips (videoLoop.ts, 'boomerang'): one that is
// too long, too heavy or too much for this device says no, and the video repeats in another way.
//
// The frames are compressed in a worker, so the page stays free (the browser's own encoder, WebCodecs, only exists over
// https). The canvas is drawn by the processor: through the graphics chip Chrome keeps hundreds of MB of old frames.

/** The longest clip (s), the most its frames may weigh, their largest size and how many a second. */
const MAX_SEC = 20;
const MAX_BYTES = 64 * 1024 * 1024;
const MAX_W = 1280;
const MAX_H = 720;
const MAX_FPS = 30;
const QUALITY = 0.85;
/** Frames being compressed at a time, and opened ahead of the one on screen. */
const BUSY = 3;
const AHEAD = 4;
/** Frames missed, from which on this device is too slow for it. */
const MISSED_PART = 0.25;

/** The last frames are waited for this long at the end (ms). */
const SETTLE_MS = 2000;

const WORKER = `let c, g; onmessage = async ({ data: { pic, t } }) => {
  try {
    c ??= new OffscreenCanvas(pic.width, pic.height); g ??= c.getContext('2d', { alpha: false });
    g.drawImage(pic, 0, 0); pic.close();
    postMessage({ t, blob: await c.convertToBlob({ type: 'image/jpeg', quality: ${QUALITY} }) });
  } catch { postMessage({}); }
};`;

/** It was tried on this page and did not keep up. */
let tooSlow = false;

interface Frame {
  /** its time in the video (s) */
  t: number;
  blob: Blob;
}

export class FrameTape {
  readonly canvas = document.createElement('canvas');
  private frames: Frame[] = [];
  private bytes = 0;
  private seen = 0;
  private missed = 0;
  private busy = 0;
  private recording = true;
  private bad = false;
  private gone = false;
  private worker: Worker;
  private settled: (() => void) | null = null;

  /** Keeps the frames of `v` from its next one on (before it plays, for the first too). */
  constructor(private v: HTMLVideoElement) {
    const s = Math.min(1, MAX_W / v.videoWidth, MAX_H / v.videoHeight);
    this.canvas.width = Math.max(2, Math.round(v.videoWidth * s));
    this.canvas.height = Math.max(2, Math.round(v.videoHeight * s));
    const url = URL.createObjectURL(new Blob([WORKER], { type: 'text/javascript' }));
    this.worker = new Worker(url);
    URL.revokeObjectURL(url);
    this.worker.onmessage = (e: MessageEvent<Partial<Frame>>) => this.keep(e.data);
    this.worker.onerror = () => this.fail();
    this.next();
  }

  /** `v`, of which `sec` seconds play, can be kept on this device. */
  static takes(v: HTMLVideoElement, sec: number): boolean {
    return !tooSlow && sec <= MAX_SEC && 'requestVideoFrameCallback' in v && typeof createImageBitmap === 'function'
      && typeof OffscreenCanvas === 'function' && 'convertToBlob' in OffscreenCanvas.prototype;
  }

  private next(): void {
    let at = -1;
    const step = (_: number, { mediaTime: t }: { mediaTime: number }) => {
      if (!this.recording) return;
      this.v.requestVideoFrameCallback(step);
      if (at >= 0 && t - at < 0.9 / MAX_FPS) return;
      at = t;
      this.seen++;
      if (this.busy >= BUSY) {
        this.missed++;
        return;
      }
      this.busy++;
      createImageBitmap(this.v, { resizeWidth: this.canvas.width, resizeHeight: this.canvas.height }).then(
        (pic) => (this.bad || this.gone ? pic.close() : this.worker.postMessage({ pic, t }, [pic])),
        () => this.fail(),
      );
    };
    this.v.requestVideoFrameCallback(step);
  }

  private keep({ t, blob }: Partial<Frame>): void {
    this.busy--;
    if (t === undefined || !blob) return this.fail();
    this.frames.push({ t, blob });
    this.bytes += blob.size;
    if (this.bytes > MAX_BYTES) return this.fail();
    if (!this.busy) this.settled?.();
  }

  private fail(): void {
    this.bad = true;
    this.recording = false;
    this.frames = [];
    this.worker.terminate();
    this.settled?.();
  }

  /** The video got to its end: true once every frame is kept, false when it cannot be played backwards here. */
  async end(): Promise<boolean> {
    if (!this.recording) return !this.bad;
    this.recording = false;
    if (this.busy) {
      const late = setTimeout(() => this.fail(), SETTLE_MS);
      await new Promise<void>((res) => { this.settled = res; });
      clearTimeout(late);
    }
    this.worker.terminate();
    if (this.missed > this.seen * MISSED_PART) tooSlow = this.bad = true;
    this.frames.sort((a, b) => a.t - b.t);
    return !this.bad && this.frames.length > 1;
  }

  /**
   * Draw it from its end to its beginning, at the pace it was played. `onFrame`: each time one is drawn; `onDone`: the first is on
   * the canvas, false when this device was too slow or a frame did not open.
   */
  back(onFrame: () => void, onDone: (well: boolean) => void): void {
    const { frames } = this;
    const g = this.canvas.getContext('2d', { alpha: false, willReadFrequently: true })!;
    const last = frames[frames.length - 1].t;
    const open: { t: number; pic: ImageBitmap | null }[] = [];
    let next = frames.length - 1, late = 0, from = 0, over = false;
    const done = (well: boolean) => {
      over = true;
      for (const o of open) o.pic?.close();
      if (!this.gone) onDone(well);
    };
    const fill = (at: number) => {
      while (next >= 0 && open.length < AHEAD) {
        const f = frames[next--];
        // its time is over before it could be opened
        if (next >= 0 && frames[next].t > at) {
          late++;
          continue;
        }
        const o: { t: number; pic: ImageBitmap | null } = { t: f.t, pic: null };
        open.push(o);
        createImageBitmap(f.blob).then((pic) => (over ? pic.close() : (o.pic = pic)), () => over || done(false));
      }
    };
    const step = (now: number) => {
      if (over) return;
      if (this.gone) return done(false);
      if (!from && open[0].pic) from = now;
      const at = from ? last - (now - from) / 1000 : last;
      let show: ImageBitmap | null = null;
      while (open.length && open[0].pic && open[0].t >= at) {
        show?.close();
        show = open.shift()!.pic;
      }
      if (show) {
        g.drawImage(show, 0, 0);
        show.close();
        onFrame();
      }
      fill(at);
      if (open.length) return void requestAnimationFrame(step);
      if (late > frames.length * MISSED_PART) tooSlow = true;
      done(!tooSlow);
    };
    fill(last);
    requestAnimationFrame(step);
  }

  /** Let go of the frames. */
  free(): void {
    this.gone = true;
    this.recording = false;
    this.frames = [];
    this.worker.terminate();
    this.settled?.();
  }
}
