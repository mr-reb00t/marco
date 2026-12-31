// Personalizado Cámara card: the picture of a Home Assistant camera, proxied by this server (routes/ha.js, the
// shared server/haCamera.js), so this page never sees an entity id, a Home Assistant address or a token.
//
// - Snapshots are the default: a new picture every `everySec` seconds (2 s at the fastest, 10 s in lite mode or on a
//   low-power device), decoded off screen and swapped in, so the picture never flickers (the doorbell's pattern).
//   After 3 pictures in a row that did not come the card says "Sin señal" over the last one it had.
// - "Directo" plays the camera (one per screen at most) when this is not the admin's preview and the page is on screen:
//   over WebRTC when Home Assistant has it for that camera (haWebrtc.ts: the video goes straight from Home Assistant to
//   this display, also in lite mode and on a low-power device), else the server's live picture (never in those two:
//   every picture is decoded by this page). That one is read with fetch and drawn in the same two images, so a camera
//   that stops sending shows "Sin señal" (an <img> with an MJPEG source gives no sign when the stream stops). Pictures
//   that come faster than 10 a second are skipped. When live fails (the server is busy, the camera breaks) the card
//   goes back to snapshots and tries live again later.
// - In a Rotativa (#85) the live picture is open only while the camera is the card on show (AdapterEnv.stage 'on'), and
//   closes when its turn ends. That is no failure: the next turn opens it again at once, over the last still picture.
//   While it waits it shows pictures like any other card. A condition that hides the card stops everything.
// - `showWhen`: the card is shown only while that binary sensor is on (and asks for nothing while it is off). The
//   admin's preview keeps it in view, dimmed, with a line that says why.
// - Nothing is asked while the page is hidden. destroy() stops everything and revokes every object URL.
// - A Marco camera (#57, props.camera with props.cam from the server) needs no Home Assistant: its pictures come from
//   /api/display/camera/<item>, every cam.everySec seconds; "Directo" is the server's MJPEG stream for an MJPEG
//   camera, or go2rtc itself for a go2rtc camera (go2rtc.ts: MSE or WebRTC from this page, on the home network), with
//   the still picture under it until the video plays and again if it stops. The go2rtc address comes from
//   /api/display/camera/<item>/go2rtc right before it plays (the server says no from outside the home network).
import type { DisplayCanvasItem, HaState } from '../../../shared/types';
import { ctx } from '../../ctx';
import { authHeaders, isPreview, withScreen } from '../../identity';
import { demoCameraFrame } from '../../mockHa';
import { aliasOf } from '../ha/haui';
import { el } from './ha';
import { go2rtcPlayer, type Go2rtcPlayer } from './go2rtc';
import { haWebrtcPlayer, RtcError, rtcPoster, type HaWebrtcPlayer } from './haWebrtc';
import type { AdapterEnv, CanvasAdapter } from './types';

type Props = Record<string, any>;

/** Pictures in a row that did not come before the card says "Sin señal". */
const MISSES = 3;
const MIN_MS = 2000;
const LOW_MIN_MS = 10_000;
/** A request for one picture gives up after this. */
const FRAME_TIMEOUT_MS = 10_000;
/** The home network rule refused the picture: asked again this much later. */
const LAN_RETRY_MS = 60_000;
/** Live: no picture for this long counts as a missed one (three of them: "Sin señal", then back to snapshots). */
const LIVE_STALE_MS = 5000;
/** Live: at most one picture drawn per this many ms. */
const LIVE_MIN_GAP_MS = 100;
/** Live failed: tried again after 15 s, 30 s, 1 min, 2 min, then every 5 min. */
const LIVE_RETRY_MS = [15_000, 30_000, 60_000, 120_000, 300_000];
/** The server ends a live picture after 10 minutes; one that lasted this long is opened again at once. */
const LIVE_LONG_MS = 9 * 60_000;
/** go2rtc and WebRTC play without the server: stopped after this long and opened again, so the server's rules are asked again. */
const GO2RTC_MAX_MS = 10 * 60_000;
/** No WebRTC for this Home Assistant camera, or its video does not reach this display: asked again after this long. */
const RTC_RETRY_MS = 30 * 60_000;
/**
 * A live picture still connecting when its turn in a Rotativa ends: the time adds up over the turns, and past this it
 * counts as one that did not come (turns can be shorter than what the players wait for a video).
 */
const LIVE_TRY_MS = 20_000;
/** Server answers that mean live cannot work for this card as it is set up now: asked again only after a long wait. */
const LIVE_NEVER = new Set(['not_live', 'go2rtc_auth']);

const enc = new TextEncoder();
const HEAD_END = enc.encode('\r\n\r\n');

function indexOf(buf: Uint8Array, seq: Uint8Array, from = 0): number {
  outer: for (let i = from; i <= buf.length - seq.length; i++) {
    for (let j = 0; j < seq.length; j++) if (buf[i + j] !== seq[j]) continue outer;
    return i;
  }
  return -1;
}

/**
 * Pictures out of Marco's own multipart stream (routes/ha.js: every part has its Content-Type and Content-Length).
 * `push(chunk)` returns the pictures that are complete; throws when the stream is not what Marco sends.
 */
export class LiveParts {
  private buf = new Uint8Array(0);

  push(chunk: Uint8Array): { type: string; body: Uint8Array }[] {
    const next = new Uint8Array(this.buf.length + chunk.length);
    next.set(this.buf);
    next.set(chunk, this.buf.length);
    this.buf = next;
    const out: { type: string; body: Uint8Array }[] = [];
    for (;;) {
      const end = indexOf(this.buf, HEAD_END);
      if (end < 0) {
        if (this.buf.length > 4096) throw new Error('bad stream');
        return out;
      }
      const head = new TextDecoder('latin1').decode(this.buf.subarray(0, end));
      const len = Number(/content-length:\s*(\d+)/i.exec(head)?.[1] ?? NaN);
      const type = /content-type:\s*([^\r\n;]+)/i.exec(head)?.[1]?.trim().toLowerCase() ?? '';
      if (!Number.isFinite(len) || len > 4 * 1024 * 1024) throw new Error('bad stream');
      const start = end + 4;
      if (this.buf.length < start + len) return out;
      out.push({ type, body: this.buf.slice(start, start + len) });
      this.buf = this.buf.slice(start + len);
    }
  }
}

function camera(item0: DisplayCanvasItem): CanvasAdapter {
  let env: AdapterEnv;
  let root: HTMLElement;
  let stage: HTMLElement;
  let imgs: [HTMLImageElement, HTMLImageElement];
  let label: HTMLElement;
  let badge: HTMLElement;
  let msg: HTMLElement;
  let front = 0;
  const urls: [string, string] = ['', ''];
  let hasFrame = false;
  let misses = 0;
  let n = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let ctl: AbortController | null = null;
  let lanBlocked = false;
  let dead = false;
  // live
  let liveCtl: AbortController | null = null;
  let liveOn = false;
  let liveFails = 0;
  let liveAfter = 0;
  let liveLast = 0;
  let liveWatch: ReturnType<typeof setInterval> | null = null;
  let liveMax: ReturnType<typeof setTimeout> | null = null;
  let decoding = false;
  let key = '';
  let video: HTMLVideoElement | null = null;
  let player: Go2rtcPlayer | null = null;
  let rtc: HaWebrtcPlayer | null = null;
  /** Until then this camera is not asked for WebRTC. */
  let rtcAfter = 0;
  /** A picture was asked for since the card was last hidden (shown while a live video connects). */
  let asked = false;
  /** when the live picture was opened, and how long earlier turns tried without one */
  let triedAt = 0;
  let tried = 0;

  const props = () => env.item().props as Props;
  /** A Marco camera (#57): its name, type and how it plays; null for a Home Assistant camera. */
  const marco = (): { name: string; type: string; everySec: number; live: boolean } | null => {
    const p = props();
    return p.camera && p.cam && typeof p.cam === 'object' ? p.cam : null;
  };
  const entity = () => aliasOf(props().entity);
  /** The card has a camera to show. */
  const hasCam = () => !!marco() || !!entity();
  /** Home Assistant is off and the card needs it. */
  const haOff = () => !marco() && env.ha.off();
  const state = (): HaState | null => (!marco() && entity() ? env.ha.state(entity()) : null);
  /** The showWhen sensor keeps the card away now (off, or not known yet). */
  const gated = (): boolean => {
    const a = aliasOf(props().showWhen);
    if (!a) return false;
    const s = env.ha.state(a);
    return !(s && s.d === 'binary' && s.on);
  };
  const period = () => Math.max(env.low() ? LOW_MIN_MS : MIN_MS, (Number(marco()?.everySec ?? props().everySec) || 5) * 1000);
  /** WebRTC may work now: a Home Assistant camera, a browser that has it, and a live stream for the answers. */
  const rtcNow = () => !marco() && typeof RTCPeerConnection === 'function' && !!env.streamToken() && Date.now() >= rtcAfter;
  const wantLive = () => props().mode === 'live' && (!marco() || !!marco()!.live) && (!env.low() || rtcNow()) && !isPreview && !env.ha.isDemo() && !document.hidden && env.stage() === 'on' && Date.now() >= liveAfter;
  const active = () => !dead && hasCam() && !gated() && !document.hidden && !haOff() && env.stage() !== 'off';
  /** Where this card's pictures come from. */
  const base = () => (marco() ? `/api/display/camera/${encodeURIComponent(item0.id)}` : `/api/display/ha/camera/${encodeURIComponent(item0.id)}`);

  const setUrl = (i: 0 | 1, url: string) => {
    if (urls[i]) URL.revokeObjectURL(urls[i]);
    urls[i] = url;
    if (!url) {
      imgs[i].removeAttribute('src');
      imgs[i].classList.remove('on');
    }
  };

  /** Decode the new picture off screen, then flip the two images. */
  const swap = async (blob: Blob): Promise<void> => {
    const back = (1 - front) as 0 | 1;
    const url = URL.createObjectURL(blob);
    const img = imgs[back];
    setUrl(back, url);
    img.src = url;
    await img.decode();
    if (dead) return;
    img.classList.add('on');
    imgs[front].classList.remove('on');
    front = back;
    hasFrame = true;
  };

  const paint = () => {
    if (!root) return;
    const p = props();
    const s = state();
    const nosig = hasCam() && !lanBlocked && !haOff() && (misses >= MISSES || s?.d === 'unavailable');
    root.classList.toggle('has-frame', hasFrame);
    root.classList.toggle('is-nosig', nosig);
    root.classList.toggle('is-live', liveOn);
    root.classList.toggle('is-gated', isPreview && gated());
    stage.classList.toggle('contain', p.fit === 'contain');
    const name = p.label ? String(marco()?.name || s?.n || '') : '';
    label.textContent = name;
    label.hidden = !name;
    badge.hidden = !liveOn;
    let text = '';
    const off = haOff();
    root.classList.toggle('is-ha-off', off);
    if (off) text = ctx.t(isPreview ? 'haOffTitle' : 'haOffTv');
    else if (!hasCam()) text = ctx.t('cvSetup');
    else if (lanBlocked) text = ctx.t('haCamLan');
    else if (nosig) text = ctx.t('haNoSignal');
    else if (isPreview && gated()) text = ctx.t('haCamGated');
    else if (!hasFrame && !liveOn) text = ctx.t('haCamWaiting');
    msg.textContent = text;
    msg.hidden = !text;
  };

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  /** The <video> of a camera that plays outside the server, over the still picture (hidden until it plays). */
  const videoEl = (): HTMLVideoElement => {
    if (!video) {
      video = el('video', 'cv-cam-video') as HTMLVideoElement;
      video.muted = true;
      video.playsInline = true;
      video.hidden = true;
      video.setAttribute('aria-hidden', 'true');
      stage.append(video);
    }
    return video;
  };

  const stopLive = () => {
    if (liveOn) tried = 0;
    liveCtl?.abort();
    liveCtl = null;
    liveOn = false;
    player?.stop();
    player = null;
    rtc?.stop();
    rtc = null;
    if (video) video.hidden = true;
    if (liveWatch) clearInterval(liveWatch);
    liveWatch = null;
    if (liveMax) clearTimeout(liveMax);
    liveMax = null;
  };

  const stopAll = () => {
    clearTimer();
    ctl?.abort();
    ctl = null;
    stopLive();
  };

  /** Its turn ended, or it is hidden: the live picture closes, with no failure (see LIVE_TRY_MS). */
  const leaveLive = () => {
    if (liveCtl && !liveOn) {
      tried += Date.now() - triedAt;
      if (tried >= LIVE_TRY_MS) {
        tried = 0;
        // (a Home Assistant camera has the server's live picture to change to, not on a low-power device)
        if (rtc && !env.low()) rtcAfter = Date.now() + RTC_RETRY_MS;
        else retryLater();
      }
    }
    stopLive();
  };

  /** Live did not work: pictures for a while, longer each time. */
  const retryLater = () => {
    liveAfter = Date.now() + LIVE_RETRY_MS[Math.min(liveFails, LIVE_RETRY_MS.length - 1)];
    liveFails++;
  };

  const schedule = (ms: number) => {
    clearTimer();
    if (!active()) return;
    timer = setTimeout(next, ms);
  };

  /** One snapshot, or the live picture when it may run now. */
  const next = (): void => {
    timer = null;
    if (!active() || ctl || liveCtl) return;
    // a Home Assistant camera: one still first, its video takes a few seconds to connect
    if (!wantLive() || (!marco() && !asked)) return void still();
    // (go2rtc: a still meanwhile, that the video never waits for; an MJPEG camera's pictures come right away)
    if (marco()?.type === 'go2rtc' && !asked) void still();
    triedAt = Date.now();
    void openLive();
  };

  const still = async (): Promise<void> => {
    asked = true;
    const id = item0.id;
    const t0 = Date.now();
    let wait = period();
    const c = new AbortController();
    ctl = c;
    const kill = setTimeout(() => c.abort(), FRAME_TIMEOUT_MS);
    try {
      let blob: Blob | null;
      if (env.ha.isDemo()) blob = await demoCameraFrame(++n);
      else if (isPreview) blob = env.ha.previewFrame(id);
      else {
        const r = await fetch(withScreen(`${base()}?n=${++n}`), { headers: authHeaders(), cache: 'no-store', signal: c.signal });
        const err = r.ok ? '' : String(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? '');
        lanBlocked = err === 'lan_only';
        if (lanBlocked) wait = LAN_RETRY_MS;
        // the server says the sensor is off: no miss, the state will catch up
        if (err === 'hidden') {
          blob = null;
          asked = false;
        } else if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) throw new Error(err || `HTTP ${r.status}`);
        else blob = await r.blob();
      }
      if (blob) {
        await swap(blob);
        misses = 0;
      }
    } catch {
      if (!lanBlocked && !liveOn) misses++;
    } finally {
      clearTimeout(kill);
      if (ctl === c) ctl = null;
    }
    if (dead) return;
    paint();
    // (a live picture opened meanwhile goes on)
    if (liveCtl) return;
    // the interval counts from the start of the request, so a slow camera does not slow it down further
    schedule(asked && wantLive() ? 0 : Math.max(0, wait - (Date.now() - t0)));
  };

  /** The live picture failed or ended: back to snapshots, live again later. */
  const liveDone = (failed: boolean) => {
    stopLive();
    if (failed) retryLater();
    paint();
    schedule(failed ? 0 : 50);
  };

  /** go2rtc: the video from go2rtc itself; the still picture stays under it until it plays. */
  const openGo2rtc = async (g: { url: string; src: string }): Promise<void> => {
    const c = new AbortController();
    liveCtl = c;
    const v = videoEl();
    const opened = Date.now();
    const pl = go2rtcPlayer(v, g.url, g.src, () => {
      if (liveCtl !== c || dead) return;
      // it played and stopped: back to pictures, live again soon (a long play counts as a good one)
      liveDone(Date.now() - opened < LIVE_LONG_MS);
    });
    player = pl;
    try {
      await pl.play();
      if (liveCtl !== c || dead) return pl.stop();
      v.hidden = false;
      liveOn = true;
      liveFails = 0;
      misses = 0;
      paint();
      // the server is not in the way: after a while the video stops and the server is asked again (privacy, the
      // home network rule, the card's settings)
      liveMax = setTimeout(() => {
        if (liveCtl === c && !dead) liveDone(false);
      }, GO2RTC_MAX_MS);
    } catch {
      if (liveCtl !== c || dead) return;
      liveDone(true);
    }
  };

  /** go2rtc: asks the server where to play (it answers only when this card may show the camera now). */
  const openGo2rtcLive = async (): Promise<void> => {
    const c = new AbortController();
    liveCtl = c;
    let g: { url: string; src: string } | null = null;
    let err = '';
    try {
      const r = await fetch(withScreen(`${base()}/go2rtc`), { headers: authHeaders(), cache: 'no-store', signal: c.signal });
      const body = (await r.json().catch(() => null)) as { url?: unknown; src?: unknown; error?: unknown } | null;
      if (r.ok && typeof body?.url === 'string' && /^https?:\/\//i.test(body.url) && typeof body.src === 'string') g = { url: body.url, src: body.src };
      else err = String(body?.error ?? `HTTP ${r.status}`);
    } catch {
      err = 'unreachable';
    }
    if (liveCtl !== c || dead) return;
    liveCtl = null;
    if (g) return openGo2rtc(g);
    lanBlocked = err === 'lan_only';
    if (lanBlocked || LIVE_NEVER.has(err)) {
      // nothing changes until the settings do: stills, and the server is asked again much later
      liveAfter = Date.now() + (lanBlocked ? LAN_RETRY_MS : LIVE_RETRY_MS[LIVE_RETRY_MS.length - 1]);
      paint();
      return schedule(0);
    }
    liveDone(true);
  };

  /** One step of the WebRTC setup, over this server (routes/ha.js). */
  const rtcPost = rtcPoster((step) => withScreen(`${base()}/webrtc/${step}`), () => env.streamToken());

  /** A Home Assistant camera over WebRTC; without it, or when its video does not get here, the server's live picture. */
  const openHaWebrtc = async (): Promise<void> => {
    const c = new AbortController();
    liveCtl = c;
    const v = videoEl();
    const opened = Date.now();
    const pl = haWebrtcPlayer(v, rtcPost, () => {
      if (liveCtl === c && !dead) liveDone(Date.now() - opened < LIVE_LONG_MS);
    });
    rtc = pl;
    try {
      await pl.play();
      if (liveCtl !== c || dead) return pl.stop();
      v.hidden = false;
      liveOn = true;
      liveFails = 0;
      misses = 0;
      paint();
      liveMax = setTimeout(() => {
        if (liveCtl === c && !dead) liveDone(false);
      }, GO2RTC_MAX_MS);
    } catch (err) {
      if (liveCtl !== c || dead) return;
      const code = err instanceof RtcError ? err.code : '';
      lanBlocked = code === 'lan_only';
      const low = env.low();
      // (on a low-power device there is nothing to change to: a camera that only failed is tried again soon)
      if (code === 'no_webrtc' || (code === 'webrtc_failed' && !low)) {
        rtcAfter = Date.now() + RTC_RETRY_MS;
        stopLive();
        if (!low) return openLive();
        paint();
        return schedule(0);
      }
      liveDone(true);
    }
  };

  const openLive = async (): Promise<void> => {
    if (marco()?.type === 'go2rtc') return openGo2rtcLive();
    if (rtcNow()) return openHaWebrtc();
    const c = new AbortController();
    liveCtl = c;
    const opened = Date.now();
    liveLast = Date.now();
    let ok = false;
    try {
      const r = await fetch(withScreen(`${base()}/live`), { headers: authHeaders(), cache: 'no-store', signal: c.signal });
      if (!r.ok || !r.body) {
        const err = String(((await r.json().catch(() => null)) as { error?: string } | null)?.error ?? '');
        lanBlocked = err === 'lan_only';
        throw new Error(err || `HTTP ${r.status}`);
      }
      // no picture for a while counts as missed ones; three: give up on this stream
      liveWatch = setInterval(() => {
        if (Date.now() - liveLast < LIVE_STALE_MS) return;
        liveLast = Date.now();
        misses++;
        paint();
        if (misses >= MISSES) c.abort();
      }, 1000);
      const parts = new LiveParts();
      const reader = r.body.getReader();
      let shown = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done || dead) break;
        for (const part of parts.push(value)) {
          liveLast = Date.now();
          if (!/^image\/(jpeg|png|webp|gif)$/.test(part.type)) continue;
          // a picture still being decoded, or one drawn a moment ago: this one is skipped
          if (decoding || Date.now() - shown < LIVE_MIN_GAP_MS) continue;
          decoding = true;
          shown = Date.now();
          try {
            await swap(new Blob([part.body as BlobPart], { type: part.type }));
            if (!liveOn || misses) {
              liveOn = true;
              ok = true;
              liveFails = 0;
              misses = 0;
              paint();
            }
          } catch { /* a picture that does not decode: the next one */ } finally {
            decoding = false;
          }
        }
      }
    } catch {
      /* failed or aborted */
    }
    if (liveCtl !== c || dead) return;
    // it ran its full time (the server ends it after 10 minutes): opened again at once
    const long = ok && Date.now() - opened >= LIVE_LONG_MS && misses < MISSES;
    liveDone(!long);
  };

  /** Start, stop or change what runs, after a change of the item, the states or the page. */
  const sync = () => {
    if (!root) return;
    const p = props();
    const k = JSON.stringify([env.item().v, entity(), p.camera ?? '', p.mode, p.everySec, env.low()]);
    if (k !== key) {
      // a new camera or mode: its own retries and counters
      key = k;
      stopAll();
      misses = 0;
      liveFails = 0;
      liveAfter = 0;
      rtcAfter = 0;
      tried = 0;
      asked = false;
      lanBlocked = false;
    }
    if (!active()) {
      // when it shows again: a new picture first, then live at once
      leaveLive();
      stopAll();
      asked = false;
      liveAfter = 0;
      liveFails = 0;
      paint();
      return;
    }
    // (the server's live picture gives way to the video once WebRTC can be tried, as when the live stream connects)
    if (liveCtl && (!wantLive() || (!marco() && !rtc && rtcNow()))) {
      leaveLive();
      clearTimer();
    }
    paint();
    if (!timer && !ctl && !liveCtl) schedule(0);
  };

  const onVisibility = () => sync();

  return {
    mount(r, e) {
      root = r;
      env = e;
      root.classList.add('cv-ha', 'cv-ha-cam');
      stage = el('div', 'cv-cam-stage');
      imgs = [el('img', 'cv-cam-img'), el('img', 'cv-cam-img')];
      for (const i of imgs) {
        i.alt = '';
        i.decoding = 'async';
      }
      stage.append(...imgs);
      label = el('span', 'cv-cam-label');
      badge = el('span', 'cv-cam-live', ctx.t('haCamLive'));
      msg = el('span', 'cv-cam-msg');
      msg.setAttribute('role', 'status');
      root.append(stage, label, badge, msg);
      document.addEventListener('visibilitychange', onVisibility);
      sync();
    },
    update() {
      sync();
    },
    tick(t) {
      // the card was gated or hidden and nothing runs: look again once a minute
      if (t.minuteChanged) sync();
    },
    data(topic) {
      if (topic === 'ha' || topic === 'config') sync();
    },
    webrtc(event) {
      rtc?.signal(event);
    },
    turn() {
      if (dead) return;
      // (live now, not at the next picture's time)
      if (wantLive()) clearTimer();
      sync();
    },
    empty() {
      return !isPreview && hasCam() && gated();
    },
    destroy() {
      dead = true;
      stopAll();
      document.removeEventListener('visibilitychange', onVisibility);
      setUrl(0, '');
      setUrl(1, '');
      root.textContent = '';
    },
  };
}

export const CAMERA_ADAPTERS: Record<string, (item: DisplayCanvasItem) => CanvasAdapter> = {
  'ha.camera': (item) => camera(item),
};
