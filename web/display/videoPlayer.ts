// Plays a playlist of videos forever: the Vídeos layout (widgets/videoLayout.ts) and the Vídeo card of Personalizado
// (widgets/canvas/video.ts).
//
// - Always muted, inline and on autoplay, unless the settings ask for sound: then play() is tried with sound and, when
//   the browser refuses it (NotAllowedError, no one has touched the page yet), muted again. The first touch on the
//   page turns the sound on after all.
// - One video loops by itself. A list goes on to the next one when a video ends; the next one is loaded in a second
//   <video> meanwhile, so the change has no black gap.
// - A video that fails, or does not move for 20 seconds, is skipped. When every video of the list failed in a row,
//   the player stops, says so calmly and tries the list again later (30 s, then longer, up to 5 minutes). It says that
//   this screen cannot play them when that is why.
// - The list is asked for again every 10 minutes, when the server says the videos changed and when the settings
//   change. The video on screen keeps playing when it is still in the new list.
import type { VideoItem, VideoPlaylist } from '../shared/types';
import { isPreview } from './identity';
import { cannotOpen, watchDrawn } from './videoDrawn';
import { badFormat, videoPlays, screenNow, videoUnseen, videosNow } from './videoProblems';

export interface PlayerSettings {
  sound: boolean;
  /** 0..100 */
  volume: number;
  fit: 'contain' | 'cover';
}

export type PlayerState = 'loading' | 'playing' | 'empty' | 'error' | 'hidden';

export interface PlayerOptions {
  /** of a Vídeo card */
  id?: string;
  /** the playlist (the server's, or the demo's) */
  fetch: () => Promise<VideoPlaylist>;
  /** the address a <video> loads (adds the display key to /media/ addresses) */
  src: (url: string) => string;
  /** no fades (lite mode, the calm canvas setting); the videos still play */
  calm?: () => boolean;
  /** the words of the notes */
  t: (key: string) => string;
  onState?: (s: PlayerState) => void;
}

/** The demo (?demo=1, main.ts enterDemo): the players take demoPlaylist instead of asking the server. */
export const videoEnv = { demo: false };

/** The volume somebody chose in the quick menu (0 to 1), over every player's own; null: none. */
let quick: number | null = null;
export function setVideoVolume(v: number | null): void {
  quick = v;
  for (const p of players) p.volume();
}
/** A player on this screen plays with sound. */
export const videosSound = (): boolean => [...players].some((p) => p.sounds);

/** A video that has not moved for this long is skipped. */
export const STALL_MS = 20_000;
/** After the page is back: a video with nothing to show yet by then is loaded again. */
const WAKE_MS = 4000;
/** The list is asked for again this often. */
export const REFRESH_MS = 10 * 60_000;
/** Every video failed: the list is tried again after these pauses (the last one repeats). */
export const RETRY_MS = [30_000, 60_000, 120_000, 300_000];

/** Whether a NotAllowedError (or anything with that name) came back from play(). */
const notAllowed = (e: unknown) => (e as { name?: string } | null)?.name === 'NotAllowedError';

/** Screen care's black at night (care.ts): every player pauses while it lasts, and none counts it as a stall. */
let held = false;
/** Nothing plays now: the screen is black (screen care, holdVideos). */
export const videosHeld = (): boolean => held;
const players = new Set<VideoPlayer>();
/** A Vídeo card or the Vídeos layout is on this screen. */
export const videosOnScreen = (): boolean => players.size > 0;
export function holdVideos(on: boolean): void {
  if (held === on) return;
  held = on;
  for (const p of players) p.hold(on);
}

export class VideoPlayer {
  readonly root: HTMLElement;
  private vids: [HTMLVideoElement, HTMLVideoElement];
  /** index into vids of the one on screen */
  private front = 0;
  private items: VideoItem[] = [];
  private hash = '';
  private index = -1;
  private settings: PlayerSettings = { sound: false, volume: 60, fit: 'contain' };
  private state: PlayerState = 'loading';
  private note: HTMLElement;
  private fails = 0;
  private retries = 0;
  private lastTime = -1;
  private lastMove = 0;
  private watch: ReturnType<typeof setInterval> | null = null;
  private refreshTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private wakeTimer: ReturnType<typeof setTimeout> | null = null;
  private loading: Promise<void> | null = null;
  private dead = false;
  private unwatch: (() => void) | null = null;
  /** by src: it played here, or this browser cannot open its format */
  private opens = new Map<string, boolean>();
  /** sound wanted, but the browser said no: the next touch turns it on */
  private soundBlocked = false;

  constructor(host: HTMLElement, private opts: PlayerOptions) {
    this.root = document.createElement('div');
    this.root.className = 'vp';
    this.vids = [this.make(), this.make()];
    this.note = document.createElement('div');
    this.note.className = 'vp-note';
    this.note.setAttribute('role', 'status');
    this.note.hidden = true;
    this.root.append(...this.vids, this.note);
    host.appendChild(this.root);
    this.vids[0].classList.add('is-on');
    for (const [i, v] of this.vids.entries()) {
      v.addEventListener('ended', () => this.onEnded(i));
      v.addEventListener('error', () => this.onError(i));
      // (sound only: a picture it cannot open)
      v.addEventListener('loadeddata', () => cannotOpen(v) && this.onError(i));
      v.addEventListener('timeupdate', () => this.onProgress(i));
      v.addEventListener('playing', () => this.onProgress(i));
    }
    this.watch = setInterval(() => this.checkStall(), 1000);
    this.refreshTimer = setInterval(() => void this.refresh(), REFRESH_MS);
    window.addEventListener('marco:videos', this.onChanged);
    document.addEventListener('pointerdown', this.onTouch, true);
    document.addEventListener('visibilitychange', this.onHidden);
    players.add(this);
    void this.refresh();
  }

  /**
   * Paused while the page is hidden. Two pages that take turns on a Samsung TV: a video that goes on in the hidden one
   * hangs and does not come back; one that hung all the same is loaded again.
   */
  private onHidden = () => {
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    if (held) return;
    this.hold(document.hidden);
    if (!document.hidden) this.wakeTimer = setTimeout(() => {
      const v = this.cur;
      if (this.index < 0 || held || document.hidden || v.readyState >= 2 || v.error) return;
      v.load();
      void this.play(v);
    }, WAKE_MS);
  };

  /** Paused while the screen is black (holdVideos); back to the video on screen after it. */
  hold(on: boolean): void {
    this.lastMove = Date.now();
    if (on) this.cur.pause();
    else if (this.index >= 0 && this.items.length && !this.dead) void this.play(this.cur);
  }

  private make(): HTMLVideoElement {
    const v = document.createElement('video');
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.autoplay = false;
    v.preload = 'auto';
    v.controls = false;
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.setAttribute('disablepictureinpicture', '');
    v.setAttribute('disableremoteplayback', '');
    v.className = 'vp-video';
    return v;
  }

  private get cur(): HTMLVideoElement {
    return this.vids[this.front];
  }

  private get spare(): HTMLVideoElement {
    return this.vids[1 - this.front];
  }

  private get level(): number {
    return quick ?? this.settings.volume / 100;
  }
  volume(): void {
    for (const v of this.vids) v.volume = this.level;
  }
  get sounds(): boolean {
    return this.settings.sound;
  }

  /** Sound, volume and fit. Applied at once to the video on screen. */
  setSettings(s: PlayerSettings): void {
    const was = this.settings;
    this.settings = { sound: !!s.sound, volume: Math.min(100, Math.max(0, Math.round(Number(s.volume) || 0))), fit: s.fit === 'cover' ? 'cover' : 'contain' };
    this.root.dataset.fit = this.settings.fit;
    this.volume();
    if (was.sound !== this.settings.sound) {
      this.soundBlocked = false;
      for (const v of this.vids) if (!this.settings.sound) v.muted = true;
      if (this.settings.sound && !this.cur.paused) void this.play(this.cur);
    }
  }

  /** The list was asked for again (the settings or the library changed). */
  refresh(): Promise<void> {
    if (this.loading || this.dead) return this.loading ?? Promise.resolve();
    this.loading = this.opts.fetch().then(
      (pl) => this.apply(pl),
      () => {
        // no answer: what plays goes on; nothing plays yet, try again later
        if (!this.items.length) this.failAll();
      },
    ).finally(() => {
      this.loading = null;
    });
    return this.loading;
  }

  private onChanged = () => void this.refresh();

  private onTouch = () => {
    if (!this.soundBlocked || !this.settings.sound) return;
    this.soundBlocked = false;
    this.cur.muted = false;
    this.cur.volume = this.level;
    void this.cur.play().catch(() => {
      this.cur.muted = true;
    });
  };

  private apply(pl: VideoPlaylist): void {
    if (this.dead) return;
    if (pl.hidden) {
      this.items = [];
      this.hash = pl.hash;
      this.stop();
      return this.setState('hidden');
    }
    const items = Array.isArray(pl.items) ? pl.items.filter((i) => i && typeof i.src === 'string') : [];
    videosNow(screenNow(), 'videos', this.opts.id ?? '', items.map((i) => i.name));
    if (pl.hash === this.hash && this.items.length === items.length && this.state !== 'error') return;
    const playing = this.index >= 0 ? this.items[this.index]?.src : undefined;
    this.items = items;
    this.hash = pl.hash;
    this.fails = 0;
    if (!items.length) {
      this.stop();
      return this.setState('empty');
    }
    const keep = playing ? items.findIndex((i) => i.src === playing) : -1;
    if (keep >= 0 && this.state === 'playing') {
      // the video on screen is still in the list: it goes on, only what comes next changes
      this.index = keep;
      this.cur.loop = items.length === 1;
      this.prepareNext();
      return;
    }
    this.start(0);
  }

  private start(i: number): void {
    this.setState('loading');
    this.index = i;
    const v = this.cur;
    this.load(v, this.items[i]);
    v.loop = this.items.length === 1;
    this.lastMove = Date.now();
    this.lastTime = -1;
    this.look();
    void this.play(v);
    this.prepareNext();
  }

  /** Whether the page gets the pictures of the video on screen. */
  private look(): void {
    this.unwatch?.();
    const { src, name } = this.items[this.index];
    this.unwatch = watchDrawn(this.cur, (drawn) => {
      this.opens.set(src, true);
      if (drawn) videoPlays(name);
      else videoUnseen(src, 'videos', name);
    });
  }

  /** It cannot be opened: is that its format? */
  private async judge(v: HTMLVideoElement): Promise<void> {
    const item = this.items.find((x) => this.opts.src(x.src) === v.dataset.src);
    // (one that played and then broke is no format)
    if (!item || !cannotOpen(v) || this.opens.get(item.src) || !(await badFormat(item.src, 'videos', item.name))) return;
    this.opens.set(item.src, false);
    if (this.dead) return;
    if (this.state === 'error') this.relabel();
  }

  private load(v: HTMLVideoElement, item: VideoItem): void {
    const url = this.opts.src(item.src);
    if (v.dataset.src === url) {
      try {
        v.currentTime = 0;
      } catch { /* not loaded yet */ }
      return;
    }
    v.dataset.src = url;
    if (item.poster) v.poster = this.opts.src(item.poster);
    else v.removeAttribute('poster');
    v.src = url;
    v.load();
  }

  /** Load the next video in the spare element, so the change has no gap. */
  private prepareNext(): void {
    if (this.items.length < 2) {
      this.spare.pause();
      return;
    }
    const next = this.items[(this.index + 1) % this.items.length];
    this.spare.loop = false;
    this.spare.pause();
    this.load(this.spare, next);
  }

  /** play() with sound when asked for; muted when the browser refuses it. */
  private async play(v: HTMLVideoElement): Promise<void> {
    if (held || document.hidden) return;
    v.volume = this.level;
    v.muted = !this.settings.sound || this.soundBlocked;
    try {
      await v.play();
    } catch (e) {
      if (notAllowed(e) && !v.muted) {
        this.soundBlocked = true;
        v.muted = true;
        try {
          await v.play();
        } catch { /* the error event handles a video that cannot play */ }
      }
    }
  }

  private onProgress(i: number): void {
    if (i !== this.front) return;
    const t = this.cur.currentTime;
    if (t !== this.lastTime) {
      this.lastTime = t;
      this.lastMove = Date.now();
    }
    if (!this.cur.paused && t > 0) {
      this.fails = 0;
      this.retries = 0;
      if (this.state !== 'playing') this.setState('playing');
    }
  }

  private onEnded(i: number): void {
    if (i !== this.front || this.items.length < 2) return;
    this.next();
  }

  private onError(i: number): void {
    void this.judge(this.vids[i]);
    // only the video on screen counts; a next one that fails is found when its turn comes
    if (i !== this.front || !this.items.length) return;
    this.skip();
  }

  private checkStall(): void {
    if (this.dead || !this.items.length || this.state === 'error' || this.state === 'hidden' || this.state === 'empty') return;
    if (document.hidden || held) {
      this.lastMove = Date.now();
      return;
    }
    if (Date.now() - this.lastMove > STALL_MS) this.skip();
  }

  /** The video on screen failed or stalled: the next one, or a pause when every one failed. */
  private skip(): void {
    this.fails++;
    if (this.fails >= this.items.length) return this.failAll();
    this.next();
  }

  /** Show the next video (the spare one, already loading). */
  next(): void {
    if (!this.items.length) return;
    const old = this.cur;
    this.index = (this.index + 1) % this.items.length;
    this.front = 1 - this.front;
    const v = this.cur;
    const item = this.items[this.index];
    if (v.dataset.src !== this.opts.src(item.src)) this.load(v, item);
    v.loop = this.items.length === 1;
    this.lastMove = Date.now();
    this.lastTime = -1;
    this.look();
    void this.play(v);
    this.root.classList.toggle('vp--calm', !!this.opts.calm?.());
    v.classList.add('is-on');
    old.classList.remove('is-on');
    old.pause();
    this.root.dataset.index = String(this.index);
    this.prepareNext();
    // the next one failed while it was loading in the background (its error event was not for the screen then)
    if (cannotOpen(v)) setTimeout(() => {
      if (this.cur === v && cannotOpen(v) && !this.dead) this.skip();
    }, 0);
  }

  private failAll(): void {
    this.stop();
    this.setState('error');
    const wait = RETRY_MS[Math.min(this.retries, RETRY_MS.length - 1)];
    this.retries++;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.fails = 0;
      this.hash = '';
      void this.refresh();
    }, wait);
  }

  private stop(): void {
    this.index = -1;
    this.unwatch?.();
    for (const v of this.vids) {
      v.pause();
      v.removeAttribute('src');
      v.removeAttribute('poster');
      delete v.dataset.src;
      try {
        v.load();
      } catch { /* nothing loaded */ }
    }
  }

  private setState(s: PlayerState): void {
    this.state = s;
    this.root.dataset.state = s;
    this.root.dataset.index = String(Math.max(0, this.index));
    const words: Partial<Record<PlayerState, [string, string]>> = {
      empty: [this.opts.t('videoEmpty'), this.opts.t('videoEmptyHint')],
      error: !this.items.length || this.items.some((i) => this.opens.get(i.src) !== false) ? [this.opts.t('videoRetry'), '']
        : isPreview ? [this.opts.t('videoFormatHere'), this.opts.t('videoFormatHereHint')] : [this.opts.t('videoFormat'), this.opts.t('videoFormatHint')],
      hidden: [this.opts.t('videoHidden'), ''],
    };
    const w = words[s];
    this.note.hidden = !w;
    this.note.textContent = '';
    if (w) {
      const b = document.createElement('strong');
      b.textContent = w[0];
      this.note.append(b);
      if (w[1]) {
        const p = document.createElement('span');
        p.textContent = w[1];
        this.note.append(p);
      }
    }
    this.opts.onState?.(s);
  }

  /** The words changed (another language). */
  relabel(): void {
    this.setState(this.state);
  }

  getState(): PlayerState {
    return this.state;
  }

  destroy(): void {
    this.dead = true;
    players.delete(this);
    if (this.watch) clearInterval(this.watch);
    if (this.refreshTimer) clearInterval(this.refreshTimer);
    if (this.retryTimer) clearTimeout(this.retryTimer);
    window.removeEventListener('marco:videos', this.onChanged);
    document.removeEventListener('pointerdown', this.onTouch, true);
    document.removeEventListener('visibilitychange', this.onHidden);
    if (this.wakeTimer) clearTimeout(this.wakeTimer);
    this.stop();
    this.root.remove();
  }
}

/**
 * The demo's playlist (?demo=1): the committed clip twice (`n` = 0, 1 or 2 videos; ?videos= picks it). `broken`
 * videos that do not exist go first (?vbroken=, the tests of the skipping).
 */
export function demoPlaylist(n = 2, broken = 0): VideoPlaylist {
  let mp4 = true;
  try {
    mp4 = document.createElement('video').canPlayType('video/mp4; codecs="avc1.42E01E"') !== '';
  } catch { /* no DOM */ }
  const src = mp4 ? '/demo/marco-demo.mp4' : '/demo/marco-demo.webm';
  const items: VideoItem[] = Array.from({ length: Math.max(0, Math.min(2, n)) }, (_, i) => ({ src: i ? `${src}?n=${i + 1}` : src, name: `demo-${i + 1}`, duration: 4 }));
  const bad: VideoItem[] = Array.from({ length: Math.max(0, Math.min(3, broken)) }, (_, i) => ({ src: `/demo/missing-${i + 1}.mp4`, name: `missing-${i + 1}` }));
  return { items: [...bad, ...items], hash: `demo-${n}-${broken}-${mp4 ? 'mp4' : 'webm'}` };
}
