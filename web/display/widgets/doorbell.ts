// Doorbell overlay: someone rang, the camera picture fills the screen for a while, or shows in a window in a corner
// (#85, docs/ARCHITECTURE.md).
// It sits above the night dim layer on purpose, so a ring wakes a dimmed screen for its duration and the screen goes
// back to night mode when it ends. The picture comes from a FrameSource: on a display that is
// GET /api/display/doorbell/frame, asked again every `refreshMs` with a counter so nothing caches it. The overlay does
// not know whether the server answers with a live camera frame (self-hosted, Home Assistant) or with the latest
// uploaded snapshot: it shows whatever comes back, keeps the last good picture on an error, and stops asking when the
// server says the ring is over (null).
// A ring with one of Marco's cameras that moves (#57, ring.live) also plays it live while it rings, as the Cámara card
// does: an MJPEG camera through the server (GET /api/display/doorbell/live, read with fetch and drawn in the same two
// pictures), a go2rtc camera from go2rtc itself (go2rtc.ts, its address from GET /api/display/doorbell/go2rtc). The
// still pictures stay until it plays and come back when it stops or cannot play (the home network rule, a camera
// that stops sending); it is tried again a little later while the ring lasts, and stopped as soon as the ring ends.
// A Home Assistant camera (#74, ring.live 'ha') plays over WebRTC as on the Cámara card (haWebrtc.ts, also in lite
// mode); without WebRTC for it, or when its video does not get here, as an MJPEG camera through the server.
// A motion alert (#62, ring.kind 'motion') uses the same overlay with a calmer look: its own icon, label and accent,
// no swinging bell (and no chime unless the request asked for one). ring.label is written as text, never as HTML.
// In a window (ring.view 'window') it is the same element, small, with the shape of the camera; the page around it stays
// as it is (dimmed or black at night), and html[data-dbwin] moves the announcements out from under it (styles.css). It keeps the touches inside it (main.ts).
import type { DoorbellRing } from '../../shared/types';
import { formatHM } from '../../shared/i18n';
import { ctx } from '../ctx';
import { reducedMotion } from '../dom';
import { current } from '../time';
import { serverNow } from './alerts';
import { doorChime } from './chime';
import { LiveParts } from './canvas/camera';
import { go2rtcPlayer, type Go2rtcPlayer } from './canvas/go2rtc';
import { haWebrtcPlayer, RtcError, type HaWebrtcPlayer, type RtcPost } from './canvas/haWebrtc';
import type { WebrtcEvent } from '../live';

/**
 * One frame for request number `n`: an image Blob, or null when there is no picture to ask for (no ring on this
 * screen any more, no camera). Throws when the picture could not be read this time (the overlay retries).
 */
export type FrameSource = (n: number, signal: AbortSignal) => Promise<Blob | null>;

/**
 * Live pictures for the ringing screen (main.ts). `on()`: this display plays live at all (not the admin's preview or
 * the demo). The requests are for this screen's ring; the server answers only while it rings.
 */
export interface DoorbellLive {
  on(): boolean;
  /** ?lite=1: only a Home Assistant camera's WebRTC video (the rest is too much work for that device) */
  lite(): boolean;
  /**
   * The admin's preview: it never plays a ring live (it would take one of the live pictures the screen's own
   * credential may hold open), so a ring that plays live on the screens says so there instead of showing still
   * pictures with no word (#57: the Test button rings in the preview right next to it).
   */
  preview(): boolean;
  /** GET /api/display/doorbell/live: Marco's multipart stream of an MJPEG or Home Assistant camera */
  mjpeg(signal: AbortSignal): Promise<Response>;
  /** GET /api/display/doorbell/go2rtc: { url, src } where a go2rtc camera plays */
  go2rtc(signal: AbortSignal): Promise<Response>;
  /** this browser has WebRTC and a live stream for Home Assistant's answers */
  rtcReady(): boolean;
  /** POST /api/display/doorbell/webrtc/<step> */
  rtcPost: RtcPost;
}

/** Live: no picture for this long and it has stopped (back to the still pictures). */
const LIVE_STALE_MS = 5000;
/** Live: the first picture may take this long (a slow camera, a sign-in round trip), as three missed ones on a card. */
const LIVE_FIRST_MS = 15_000;
/** Live: at most one picture drawn per this many ms. */
const LIVE_MIN_GAP_MS = 100;
/** Live failed: tried again after this long while the ring lasts (the last one again and again). */
const LIVE_RETRY_MS = [5000, 15_000, 30_000];
/** WebRTC: from the offer to the first picture. Shorter than on a card: an alert may last only 20 s. */
const RTC_CONNECT_MS = 10_000;
/** A camera without WebRTC, or whose video did not get here: alerts with it go straight to the server's picture for this long. */
const RTC_NONE_MS = 30 * 60_000;
const RTC_FAILED_MS = 10 * 60_000;
/** Server answers that will not change during a ring: live is not tried again for it. */
const LIVE_NEVER = new Set(['lan_only', 'not_live', 'go2rtc_auth', 'preview', 'no_ring']);

/** A failed frame is asked again after this long at the earliest. */
const RETRY_MS = 2000;
/** A ring older than this when it reaches the display (page load, reconnect) does not chime. */
const CHIME_FRESH_MS = 15_000;
/** The "live" dot goes grey when the last good frame is older than this. */
const STALE_MS = 4000;
/** Shapes (width / height) a window takes; a camera beyond them gets thin bands. */
const SHAPE_MIN = 0.56;
const SHAPE_MAX = 2.4;
/** The shape without a picture. */
const SHAPE = 16 / 9;
/** An alert's priority (#62): the one it was sent with, else its kind's default (ring 10, motion 5). */
export const alertPriority = (r: DoorbellRing): number => (Number.isInteger(r.priority) ? (r.priority as number) : r.kind === 'motion' ? 5 : 10);

/** Icon of a motion alert: a dot with waves (fixed markup, nothing from the request). */
const MOTION_ICON = '<svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none"/><path d="M8 8.5a5 5 0 0 0 0 7M16 8.5a5 5 0 0 1 0 7M5 5.5a9.2 9.2 0 0 0 0 13M19 5.5a9.2 9.2 0 0 1 0 13"/></svg>';

export class DoorbellOverlay {
  private ring: DoorbellRing | null = null;
  /**
   * The latest alert of each screen (by screenId; a carousel's display gets those of all its member screens, #62):
   * when the one on screen ends, the most important other one still running shows.
   */
  private known = new Map<string, DoorbellRing>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private frameTimer: ReturnType<typeof setTimeout> | null = null;
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private ctl: AbortController | null = null;
  private n = 0;
  private front = 0;
  private urls: [string, string] = ['', ''];
  private lastFrameAt = 0;
  private failed = false;
  private stopped = false;
  /** `${id}|${updatedAt}` already chimed, so a replay never chimes twice */
  private chimed = new Set<string>();
  private imgs: [HTMLImageElement, HTMLImageElement];
  private back: HTMLImageElement;
  private onChange: (on: boolean) => void;
  // live (#57)
  private liveCtl: AbortController | null = null;
  private liveOn = false;
  private liveFails = 0;
  private liveAfter = 0;
  private liveTimer: ReturnType<typeof setTimeout> | null = null;
  private liveWatch: ReturnType<typeof setInterval> | null = null;
  private player: Go2rtcPlayer | HaWebrtcPlayer | null = null;
  private rtc: HaWebrtcPlayer | null = null;
  /** by ring.liveCam: until then this camera is not asked for WebRTC */
  private rtcAfter = new Map<string, number>();
  private video: HTMLVideoElement | null = null;
  private shape = 0;

  constructor(private root: HTMLElement, private source: FrameSource, onChange: (on: boolean) => void = () => undefined, private live: DoorbellLive | null = null) {
    this.onChange = onChange;
    // .db-back: the same picture blurred, filling the bands a picture of another shape leaves (portrait screens)
    root.innerHTML = `<div class="db-stage"><img class="db-back" alt=""><img class="db-frame" alt=""><img class="db-frame" alt=""></div>
      <div class="db-empty"><div class="db-bell">🔔</div><div class="db-msg"></div></div>
      <div class="db-top"><span class="db-pill"><span class="db-ic">🔔</span><b class="db-label"></b><span class="db-time"></span><span class="db-live"></span></span></div>
      <div class="db-note" hidden></div>
      <div class="db-bar"><i></i></div>`;
    this.imgs = [...root.querySelectorAll<HTMLImageElement>('.db-frame')] as [HTMLImageElement, HTMLImageElement];
    this.back = root.querySelector('.db-back') as HTMLImageElement;
    document.addEventListener('visibilitychange', () => {
      // hidden: nothing plays (live again when it shows)
      if (document.hidden) return this.stopLive();
      if (this.ring && !this.stopped) this.schedule(0);
      this.maybeLive();
    });
  }

  get active(): boolean {
    return this.ring !== null;
  }

  /** The screen whose alert is on screen ('' when none, or a server that does not say). */
  get screenId(): string {
    return this.ring?.screenId ?? '';
  }

  /**
   * Show a ring, or extend the one on screen (same id). Rings that are already over are ignored. Another alert with a
   * lower priority than the one on screen (another member screen of a carousel, #62) waits: it shows if it still runs
   * when the one on screen ends.
   */
  show(r: DoorbellRing): void {
    if (!r || typeof r.id !== 'string') return;
    const expires = Date.parse(r.expiresAt);
    if (!Number.isFinite(expires) || expires - serverNow() <= 250) return;
    this.known.set(r.screenId || r.id, { ...r });
    for (const [k, v] of this.known) if (Date.parse(v.expiresAt) <= serverNow()) this.known.delete(k);
    if (this.ring && this.ring.id !== r.id && alertPriority(r) < alertPriority(this.ring)) return;
    const same = this.ring?.id === r.id;
    if (this.ring && !same) this.reset();
    // the same ring with another camera (a second press that names another one): its own live picture
    // (or another camera of the same kind: a second press that names another MJPEG camera)
    if (same && (this.ring!.live !== r.live || this.ring!.liveCam !== r.liveCam)) {
      this.stopLive();
      this.liveFails = 0;
      this.liveAfter = 0;
      // the stills of the new camera until it plays (they were off while the other one did)
      if (r.frames && !this.stopped) this.schedule(0);
    }
    // the same ring now without a camera (a ring that takes over a motion alert, #62): its picture goes
    if (same && this.ring!.frames && !r.frames) {
      this.stopLive();
      this.stopped = true;
      this.lastFrameAt = 0;
      for (const i of [0, 1] as const) this.setUrl(i, '');
    }
    this.ring = { ...r };
    // the kind, label and size follow the latest request (a ring that replaces a motion alert keeps its id)
    this.setKind(r);
    this.setView(r);
    if (!r.frames) this.setShape(SHAPE);
    this.maybeChime(r);
    this.arm();
    this.progress();
    if (same) {
      this.paint();
      // A server that serves uploaded snapshots can get the first picture after the ring started: the same ring
      // comes again with frames on, and the overlay starts asking for it.
      if (r.frames && this.stopped) {
        this.stopped = false;
        this.failed = false;
        this.schedule(0);
      }
      this.maybeLive();
      return;
    }
    this.stopped = !r.frames;
    this.failed = false;
    this.lastFrameAt = 0;
    this.paint();
    this.root.classList.add('show');
    document.documentElement.classList.add('doorbell-on');
    this.onChange(true);
    this.tickClock();
    this.clockTimer = setInterval(() => this.tickClock(), 1000);
    if (r.frames) this.schedule(0);
    this.maybeLive();
  }

  /** End the ring `id` (null = whatever is on screen); another member screen's alert that still runs shows then. */
  end(id: string | null): void {
    for (const [k, v] of this.known) if (id === null || v.id === id) this.known.delete(k);
    if (!this.ring || (id !== null && id !== this.ring.id)) return;
    this.hide();
    this.showBest();
  }

  /** The server says which ring this screen has now (hello, poll reset): anything else on screen is over. */
  sync(id: string | null | undefined): void {
    if (id === undefined) return;
    for (const [k, v] of this.known) if (v.id !== id) this.known.delete(k);
    if (this.ring && this.ring.id !== id) this.hide();
  }

  /** The most important alert still running (the latest of those), if any, on screen. */
  private showBest(): void {
    const now = serverNow();
    const best = [...this.known.values()]
      .filter((v) => Date.parse(v.expiresAt) - now > 250)
      .sort((a, b) => alertPriority(b) - alertPriority(a) || Date.parse(b.updatedAt || b.startedAt) - Date.parse(a.updatedAt || a.startedAt))[0];
    if (best) this.show(best);
  }

  hide(): void {
    if (!this.ring) return;
    this.reset();
    this.root.classList.remove('show');
    document.documentElement.classList.remove('doorbell-on');
    // (the window keeps its size and place while it fades)
    delete document.documentElement.dataset.dbwin;
    this.onChange(false);
    // free the pictures once the fade is over
    setTimeout(() => {
      if (this.ring) return;
      for (const i of [0, 1] as const) this.setUrl(i, '');
    }, 800);
  }

  private reset(): void {
    this.ring = null;
    this.stopped = true;
    if (this.timer) clearTimeout(this.timer);
    if (this.frameTimer) clearTimeout(this.frameTimer);
    if (this.clockTimer) clearInterval(this.clockTimer);
    this.timer = this.frameTimer = this.clockTimer = null;
    this.ctl?.abort();
    this.ctl = null;
    // the ring is over: so is its live picture
    this.stopLive();
    if (this.liveTimer) clearTimeout(this.liveTimer);
    this.liveTimer = null;
    this.liveFails = 0;
    this.liveAfter = 0;
  }

  /** Label, icon and look of the kind on screen: the doorbell, or a motion alert (#62). */
  private setKind(r: DoorbellRing): void {
    const motion = r.kind === 'motion';
    const was = this.root.classList.contains('db-motion');
    this.root.classList.toggle('db-motion', motion);
    // (long labels end with an ellipsis, CSS)
    const label = typeof r.label === 'string' ? r.label.trim() : '';
    const kindText = ctx.t(motion ? 'doorbellMotion' : 'doorbell');
    this.root.querySelector('.db-label')!.textContent = label ? `${kindText} · ${label}` : kindText;
    if (was === motion) return;
    const ic = this.root.querySelector('.db-ic') as HTMLElement;
    const big = this.root.querySelector('.db-bell') as HTMLElement;
    if (motion) {
      ic.innerHTML = MOTION_ICON;
      big.innerHTML = MOTION_ICON;
    } else {
      ic.textContent = '🔔';
      big.textContent = '🔔';
    }
  }

  /** Full screen, or in a window in a corner (#85). */
  private setView(r: DoorbellRing): void {
    const win = r.view === 'window';
    this.root.classList.toggle('db-win', win);
    if (!win) {
      delete document.documentElement.dataset.dbwin;
      return;
    }
    const at = r.corner === 'tl' || r.corner === 'tr' || r.corner === 'bl' ? r.corner : 'br';
    this.root.dataset.at = at;
    document.documentElement.dataset.dbwin = at;
  }

  /** The shape of the picture (width / height), so a window has no black bands. */
  private setShape(ratio: number): void {
    const v = Math.round(Math.min(SHAPE_MAX, Math.max(SHAPE_MIN, ratio)) * 1000) / 1000;
    if (!Number.isFinite(v) || v === this.shape) return;
    this.shape = v;
    document.documentElement.style.setProperty('--dbw-ar', String(v));
  }

  private maybeChime(r: DoorbellRing): void {
    const key = `${r.id}|${r.updatedAt || r.startedAt}`;
    if (this.chimed.has(key)) return;
    this.chimed.add(key);
    if (this.chimed.size > 50) this.chimed.delete(this.chimed.values().next().value as string);
    const at = Date.parse(r.updatedAt || r.startedAt);
    const fresh = !Number.isFinite(at) || serverNow() - at < CHIME_FRESH_MS;
    if (r.sound && fresh) doorChime(ctx.cfg.alerts?.volume ?? 0.6);
  }

  private arm(): void {
    if (this.timer) clearTimeout(this.timer);
    const remaining = Date.parse(this.ring!.expiresAt) - serverNow();
    this.timer = setTimeout(() => {
      const id = this.ring?.id ?? null;
      for (const [k, v] of this.known) if (v.id === id) this.known.delete(k);
      this.hide();
      this.showBest();
    }, Math.min(Math.max(0, remaining), 10 * 60_000));
  }

  /** Bar from the remaining share of the whole ring down to 0. */
  private progress(): void {
    const bar = this.root.querySelector('.db-bar i') as HTMLElement | null;
    const r = this.ring;
    if (!bar || !r) return;
    const start = Date.parse(r.startedAt);
    const end = Date.parse(r.expiresAt);
    const remaining = Math.max(0, end - serverNow());
    const total = Math.max(1000, Number.isFinite(start) ? end - start : remaining);
    const frac = Math.min(1, remaining / total);
    bar.getAnimations().forEach((a) => a.cancel());
    bar.style.transform = `scaleX(${frac})`;
    if (reducedMotion() || remaining <= 0) return;
    bar.animate([{ transform: `scaleX(${frac})` }, { transform: 'scaleX(0)' }], { duration: remaining, easing: 'linear', fill: 'forwards' });
  }

  private tickClock(): void {
    const p = current().parts;
    const dt = ctx.cfg.datetime;
    this.root.querySelector('.db-time')!.textContent = formatHM(p.hour, p.minute, dt?.format24 !== false, !!dt?.showAmPm);
    const live = this.root.querySelector('.db-live') as HTMLElement;
    live.classList.toggle('on', this.lastFrameAt > 0 && Date.now() - this.lastFrameAt < STALE_MS);
    live.style.display = this.ring?.frames ? '' : 'none';
  }

  /** Picture or the bell card (no camera, or no picture yet after an error). */
  private paint(): void {
    const note = this.root.querySelector('.db-note') as HTMLElement;
    const previewLive = !!(this.ring?.frames && this.ring.live && this.live?.preview());
    note.hidden = !previewLive;
    note.textContent = previewLive ? ctx.t('doorbellPreviewLive') : '';
    const has = this.lastFrameAt > 0;
    this.root.classList.toggle('has-frame', has);
    const msg = this.root.querySelector('.db-msg')!;
    msg.textContent = this.ring?.frames && this.failed ? ctx.t('doorbellNoPicture') : ctx.t(this.ring?.kind === 'motion' ? 'doorbellMotionSeen' : 'doorbellRinging');
    this.root.classList.toggle('db-failed', this.failed && has);
  }

  private schedule(ms: number): void {
    if (this.frameTimer) clearTimeout(this.frameTimer);
    this.frameTimer = setTimeout(() => void this.next(), ms);
  }

  private async next(): Promise<void> {
    this.frameTimer = null;
    const r = this.ring;
    // (live: the still pictures wait; they start again when it stops)
    if (!r || this.stopped || this.ctl || this.liveOn) return;
    if (document.hidden) return; // asked again on visibilitychange
    const ctl = new AbortController();
    this.ctl = ctl;
    const kill = setTimeout(() => ctl.abort(), 10_000);
    const t0 = Date.now();
    let wait = Math.max(250, Number(r.refreshMs) || 1000);
    // (the ring may be extended meanwhile: the same ring goes on. A ring that ended took `ctl` with it)
    const over = () => this.ctl !== ctl || this.stopped;
    try {
      const blob = await this.source(++this.n, ctl.signal);
      if (over()) return;
      if (!blob) {
        // nothing more to show for this ring (it ended, or there is no camera): keep the last picture until it ends
        this.stopped = true;
        return;
      }
      // live started meanwhile: its pictures win
      if (this.liveOn) return;
      await this.swap(blob);
      if (over()) return;
      this.lastFrameAt = Date.now();
      this.failed = false;
    } catch {
      if (over()) return;
      this.failed = true;
      wait = Math.max(wait, RETRY_MS);
    } finally {
      clearTimeout(kill);
      if (this.ctl === ctl) this.ctl = null;
    }
    this.paint();
    this.tickClock();
    // the refresh interval counts from the start of the request, so a slow camera does not slow it down further
    this.schedule(Math.max(0, wait - (Date.now() - t0)));
  }

  /** Start the live picture when this ring has one and it may be tried now (else when it may, while it rings). */
  private maybeLive(): void {
    const r = this.ring;
    if (!r || !r.frames || !r.live || !this.live?.on() || this.liveCtl || document.hidden) return;
    const wait = this.liveAfter - Date.now();
    if (wait > 0) {
      if (Number.isFinite(wait) && !this.liveTimer) {
        this.liveTimer = setTimeout(() => {
          this.liveTimer = null;
          this.maybeLive();
        }, wait);
      }
      return;
    }
    if (r.live === 'ha') return this.openHa(r.liveCam ?? '');
    if (this.live.lite()) return;
    void (r.live === 'go2rtc' ? this.openGo2rtc() : this.openMjpeg());
  }

  /** A step of the WebRTC setup came on the live stream. */
  webrtc(e: WebrtcEvent): void {
    this.rtc?.signal(e);
  }

  /** A Home Assistant camera: WebRTC, else the server's picture (never in lite mode: asked again a little later). */
  private openHa(cam: string): void {
    if (this.live!.rtcReady() && Date.now() >= (this.rtcAfter.get(cam) ?? 0)) return void this.openWebrtc(cam);
    if (!this.live!.lite()) return void this.openMjpeg();
    this.liveAfter = Date.now() + LIVE_RETRY_MS[1];
    this.maybeLive();
  }

  /** Live is on screen: the still pictures stop, the "live" dot is red. */
  private liveStarted(): void {
    this.liveOn = true;
    this.liveFails = 0;
    this.failed = false;
    this.lastFrameAt = Date.now();
    if (this.frameTimer) clearTimeout(this.frameTimer);
    this.frameTimer = null;
    this.paint();
    this.tickClock();
  }

  private stopLive(): void {
    this.liveCtl?.abort();
    this.liveCtl = null;
    this.liveOn = false;
    this.player?.stop();
    this.player = this.rtc = null;
    if (this.video) this.video.hidden = true;
    if (this.liveWatch) clearInterval(this.liveWatch);
    this.liveWatch = null;
  }

  /**
   * The live picture stopped or could not start (`why`: the server's answer, if any): back to the still pictures, and
   * live again a little later while the ring lasts, unless the server said it cannot work for this ring.
   */
  private liveDone(c: AbortController, why = ''): void {
    if (this.liveCtl !== c) return;
    this.stopLive();
    if (!this.ring) return;
    this.liveAfter = LIVE_NEVER.has(why) ? Infinity : Date.now() + LIVE_RETRY_MS[Math.min(this.liveFails, LIVE_RETRY_MS.length - 1)];
    this.liveFails++;
    if (!this.stopped) this.schedule(0);
    this.maybeLive();
  }

  /** MJPEG through the server: Marco's own multipart stream, drawn in the two pictures like the still ones. */
  private async openMjpeg(): Promise<void> {
    const c = new AbortController();
    this.liveCtl = c;
    let last = Date.now();
    /** a picture came: from then on the shorter wait */
    let seen = false;
    let why = '';
    try {
      const res = await this.live!.mjpeg(c.signal);
      if (!res.ok || !res.body) {
        why = String(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? '');
        throw new Error(why || `HTTP ${res.status}`);
      }
      // the ring ended (or another camera came) while the server answered
      if (this.liveCtl !== c) return;
      // a camera that stops sending while the connection stays open would leave a still picture
      last = Date.now();
      this.liveWatch = setInterval(() => {
        if (Date.now() - last >= (seen ? LIVE_STALE_MS : LIVE_FIRST_MS)) c.abort();
      }, 1000);
      const parts = new LiveParts();
      const reader = res.body.getReader();
      let shown = 0;
      let decoding = false;
      for (;;) {
        const { done, value } = await reader.read();
        if (done || this.liveCtl !== c) break;
        for (const part of parts.push(value)) {
          last = Date.now();
          seen = true;
          if (!/^image\/(jpeg|png|webp|gif)$/.test(part.type)) continue;
          // a picture still being decoded, or one drawn a moment ago: this one is skipped
          if (decoding || Date.now() - shown < LIVE_MIN_GAP_MS) continue;
          decoding = true;
          shown = Date.now();
          try {
            await this.swap(new Blob([part.body as BlobPart], { type: part.type }));
            if (this.liveCtl !== c) break;
            if (!this.liveOn) this.liveStarted();
            this.lastFrameAt = Date.now();
          } catch { /* a picture that does not decode: the next one */ } finally {
            decoding = false;
          }
        }
      }
    } catch {
      /* failed, stopped or aborted */
    }
    if (this.liveCtl === c) this.liveDone(c, why);
  }

  /** go2rtc: asks the server where it plays (only while this screen rings with it), then plays from go2rtc. */
  private async openGo2rtc(): Promise<void> {
    const c = new AbortController();
    this.liveCtl = c;
    let g: { url: string; src: string } | null = null;
    let why = '';
    try {
      const res = await this.live!.go2rtc(c.signal);
      const body = (await res.json().catch(() => null)) as { url?: unknown; src?: unknown; error?: unknown } | null;
      if (res.ok && typeof body?.url === 'string' && /^https?:\/\//i.test(body.url) && typeof body.src === 'string') g = { url: body.url, src: body.src };
      else why = String(body?.error ?? `HTTP ${res.status}`);
    } catch {
      why = 'unreachable';
    }
    if (this.liveCtl !== c) return;
    if (!g) return this.liveDone(c, why);
    const pl = go2rtcPlayer(this.videoEl(), g.url, g.src, () => this.liveDone(c));
    try {
      await this.playVideo(c, pl);
    } catch {
      this.liveDone(c);
    }
  }

  /** A Home Assistant camera over WebRTC; when it cannot, the server's picture. */
  private async openWebrtc(cam: string): Promise<void> {
    const c = new AbortController();
    this.liveCtl = c;
    this.rtc = haWebrtcPlayer(this.videoEl(), this.live!.rtcPost, () => this.liveDone(c), RTC_CONNECT_MS);
    try {
      await this.playVideo(c, this.rtc);
    } catch (err) {
      if (this.liveCtl !== c) return;
      const why = err instanceof RtcError ? err.code : '';
      if (why === 'no_webrtc' || why === 'webrtc_failed') this.rtcAfter.set(cam, Date.now() + (why === 'no_webrtc' ? RTC_NONE_MS : RTC_FAILED_MS));
      if (LIVE_NEVER.has(why) || this.live!.lite()) return this.liveDone(c, why);
      this.stopLive();
      void this.openMjpeg();
    }
  }

  /** The <video> of a camera that plays outside the server, over the pictures (hidden until it plays). */
  private videoEl(): HTMLVideoElement {
    if (!this.video) {
      const v = document.createElement('video');
      v.className = 'db-video';
      v.muted = true;
      v.playsInline = true;
      v.hidden = true;
      v.setAttribute('aria-hidden', 'true');
      v.addEventListener('resize', () => {
        if (!v.hidden) this.setShape(v.videoWidth / v.videoHeight);
      });
      this.root.querySelector('.db-stage')!.append(v);
      this.video = v;
    }
    return this.video;
  }

  /** Play `pl` in the <video> and show it; rejects when it does not start. */
  private async playVideo(c: AbortController, pl: Go2rtcPlayer | HaWebrtcPlayer): Promise<void> {
    const v = this.video!;
    this.player = pl;
    await pl.play();
    if (this.liveCtl !== c) return pl.stop();
    v.hidden = false;
    this.setShape(v.videoWidth / v.videoHeight);
    this.liveStarted();
    // the video plays without the overlay seeing its pictures: the "live" dot stays red while it does
    this.liveWatch = setInterval(() => {
      if (this.liveCtl === c && !v.paused) this.lastFrameAt = Date.now();
    }, 1000);
  }

  /** Decode the new frame off screen, then flip the two images, so the picture never flickers. */
  private async swap(blob: Blob): Promise<void> {
    const back = (1 - this.front) as 0 | 1;
    const url = URL.createObjectURL(blob);
    const img = this.imgs[back];
    this.setUrl(back, url);
    img.src = url;
    try {
      await img.decode();
    } catch {
      throw new Error('bad frame');
    }
    this.setShape(img.naturalWidth / img.naturalHeight);
    img.classList.add('on');
    this.imgs[this.front].classList.remove('on');
    this.front = back;
    // (a window has no bands to fill)
    if (!ctx.lite && this.ring?.view !== 'window') this.back.src = url;
  }

  private setUrl(i: 0 | 1, url: string): void {
    if (this.urls[i]) URL.revokeObjectURL(this.urls[i]);
    this.urls[i] = url;
    if (!url) {
      this.imgs[i].removeAttribute('src');
      this.imgs[i].classList.remove('on');
      this.back.removeAttribute('src');
    }
  }
}
