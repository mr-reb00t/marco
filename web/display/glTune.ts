// The WebGL effects on a small GPU (a Raspberry Pi, the Mali of a TV or a smart monitor): what to draw and how, and
// the steps down when the device cannot keep up (pure, no DOM: the tests load it with Node, with a fake clock).
//
// - Reduced resolution: the weather effects are drawn at GL_SCALE_LOW of the screen and scaled up over the photo
//   (web/display/gl/engine.ts); the photo itself stays sharp. ?glscale=0.25…1 sets it on any device (for testing).
// - Steps: 'rich' → 'rich' without the drops' lenses → 'simple' → 'simple' without the animated backdrop. The tuner
//   counts the frames the engine draws; more than SLOW_MS in a row under MIN_FPS (or under 80 % of what the engine
//   aims at when that is less, the idle 15 fps of the sun rays) and it takes the next step that changes something on
//   screen now. It never goes back up by itself during a session.
// - The step is kept per screen in localStorage, with the screen's effect settings it was measured with: a change of
//   those settings starts again from the top, and so does a step older than KEEP_MS (a browser update or a cooler
//   room gets another try; a device still too slow steps down again within seconds).

/** 0 as set, 1 rich without lenses, 2 rich drawn as simple, 3 also without the ambient backdrop */
export type GlTier = 0 | 1 | 2 | 3;
export const GL_TIER_NAMES = ['full', 'no lenses', 'simple', 'no ambient'] as const;

/** Resolution of the weather effects on a small GPU. */
export const GL_SCALE_LOW = 0.5;
/**
 * The engine's cap when nothing falls (Ken Burns drift, the aurora, the sun rays) on a small GPU, 15 elsewhere: the
 * drift is a fraction of a pixel per frame, and every frame also makes the browser blur the glass cards over it again.
 */
export const GL_IDLE_FPS_LOW = 10;
export const MIN_FPS = 20;
export const SLOW_MS = 10_000;
/** after a screen comes on or a step: the page settles first (photo fade, fonts, a carousel switch) */
export const SETTLE_MS = 4_000;
export const KEEP_MS = 7 * 24 * 3600_000;

/** What each step would take away is on screen now. */
export interface TierLive {
  /** rich rain whose drops refract the photo */
  lens: boolean;
  /** the rich effect layer draws something (rain, snow, sun, fog) */
  rich: boolean;
  /** the animated backdrop runs in WebGL */
  ambient: boolean;
}

/** The next step down from `tier` that changes something on screen now, or null (nothing left to take away). */
export function nextTier(tier: GlTier, live: TierLive): GlTier | null {
  if (tier < 1 && live.lens) return 1;
  if (tier < 2 && live.rich) return 2;
  if (tier < 3 && live.ambient) return 3;
  return null;
}

/** The effect settings a tier leaves: weatherFx as drawn, the lenses, and whether the ambient backdrop stays. */
export function tierFx(fx: 'off' | 'simple' | 'rich', tier: GlTier): { fx: 'off' | 'simple' | 'rich'; lens: boolean; ambient: boolean } {
  return { fx: fx === 'rich' && tier >= 2 ? 'simple' : fx, lens: tier < 1, ambient: tier < 3 };
}

/** ?glscale=: a number from 0.25 to 1, or null when absent or not a number. */
export function parseGlScale(v: string | null | undefined): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(1, Math.max(0.25, n)) : null;
}

export interface KeyValueStore {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

export interface TunerOpts {
  now?: () => number;
  store?: KeyValueStore | null;
  minFps?: number;
  slowMs?: number;
  settleMs?: number;
  keepMs?: number;
}

export class GlTuner {
  tier: GlTier = 0;
  /** the frame rate of the last sample (for ?fps=1), null before the first */
  fps: number | null = null;
  private key = '';
  private sig = '';
  private last = -1;
  private slowSince = -1;
  private settleUntil = 0;
  private now: () => number;

  constructor(private opts: TunerOpts = {}) {
    this.now = opts.now ?? (() => Date.now());
  }

  /**
   * A screen comes on (`key`: which one, `sig`: its effect settings). Its kept step is taken when it was measured with
   * the same settings and is recent; otherwise it starts from the top (and the stale entry is removed).
   */
  setScreen(key: string, sig: string): void {
    if (key === this.key && sig === this.sig) return;
    this.key = key;
    this.sig = sig;
    this.tier = 0;
    this.reset();
    const st = this.opts.store;
    if (!st || !key) return;
    try {
      const v = JSON.parse(st.getItem(key) || 'null') as { tier?: number; sig?: string; at?: number } | null;
      if (!v) return;
      const fresh = typeof v.at === 'number' && this.now() - v.at < (this.opts.keepMs ?? KEEP_MS) && v.at <= this.now() + 60_000;
      if (v.sig === sig && fresh && (v.tier === 1 || v.tier === 2 || v.tier === 3)) this.tier = v.tier;
      else st.removeItem(key);
    } catch { /* bad entry or no storage: from the top */ }
  }

  /** Start counting again (after a screen change, a step, the page hidden). */
  reset(): void {
    this.last = -1;
    this.slowSince = -1;
    this.settleUntil = this.now() + (this.opts.settleMs ?? SETTLE_MS);
  }

  /**
   * One sample: the engine drew `frames` frames since the last sample while aiming at `want` fps. Returns the new tier
   * when it steps down, else null.
   */
  sample(frames: number, want: number, live: TierLive): GlTier | null {
    const t = this.now();
    const prev = this.last;
    this.last = t;
    if (prev < 0) return null;
    const ms = t - prev;
    // a long gap: the page was hidden or the timers stood still, nothing to judge by
    if (ms <= 0 || ms > 5000) {
      this.slowSince = -1;
      return null;
    }
    this.fps = Math.round(((frames * 1000) / ms) * 10) / 10;
    // a black screen at night aims at 2 fps: not a measure
    if (t < this.settleUntil || want < 10) {
      this.slowSince = -1;
      return null;
    }
    const floor = Math.min(this.opts.minFps ?? MIN_FPS, want * 0.8);
    if (this.fps >= floor) {
      this.slowSince = -1;
      return null;
    }
    // slow since the sample before (not before the settling ended)
    if (this.slowSince < 0) this.slowSince = Math.max(prev, this.settleUntil);
    if (t - this.slowSince <= (this.opts.slowMs ?? SLOW_MS)) return null;
    const next = nextTier(this.tier, live);
    this.reset();
    if (next === null) return null;
    this.tier = next;
    try {
      if (this.key) this.opts.store?.setItem(this.key, JSON.stringify({ tier: next, sig: this.sig, at: t }));
    } catch { /* quota / private mode */ }
    return next;
  }
}
