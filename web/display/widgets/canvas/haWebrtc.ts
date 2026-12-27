// The live picture of a Home Assistant camera over WebRTC (PR #72), for the Cámara card and the doorbell overlay (#74).
// Marco's server passes on only the setup: this page posts its offer and ICE candidates to
// /api/display/ha/camera/<card>/webrtc/* (or /api/display/doorbell/webrtc/*), Home Assistant's answers come back as
// the `webrtc` event of the live stream (`signal()`), and the video goes straight from Home Assistant to this display.
// No sound: the card is a picture. `play()` resolves once the video plays and rejects with an RtcError when it cannot;
// `onEnd` is called when it stops afterwards.
import { authHeaders } from '../../identity';
import type { WebrtcEvent } from '../../live';
import { watchVideo } from './go2rtc';

/** From the offer to the first picture (a battery camera takes a while to wake up). */
const CONNECT_MS = 20_000;
/** Cameras that want every candidate in the offer: how long to look for them. */
const GATHER_MS = 3000;
/** Answers kept while the session's id is still on its way. */
const MAX_EARLY = 50;

/**
 * Why it did not play: 'no_webrtc' (Home Assistant has none for this camera), 'webrtc_failed' (it does, but no video
 * came), or what the server said ('lan_only', 'busy', 'ha_error'…).
 */
export class RtcError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

export type RtcPost = <T>(step: string, body: object) => Promise<T>;

/** Posts one step of the setup to `url(step)`, naming the live stream the answers come back on. */
export const rtcPoster = (url: (step: string) => string, streamToken: () => string): RtcPost => async <T>(step: string, body: object): Promise<T> => {
  const r = await fetch(url(step), {
    method: 'POST', headers: { ...authHeaders(), 'content-type': 'application/json' }, cache: 'no-store',
    body: JSON.stringify({ ...body, streamToken: streamToken() }),
  }).catch(() => null);
  const data = (await r?.json().catch(() => null)) as { error?: string } | null;
  if (!r?.ok || !data) throw new RtcError(data?.error || (r ? `HTTP ${r.status}` : 'unreachable'));
  return data as T;
};

interface ClientConfig {
  iceServers: RTCIceServer[];
  dataChannel?: string;
  candidatesUpfront?: boolean;
}

export interface HaWebrtcPlayer {
  play(): Promise<void>;
  stop(): void;
  signal(e: WebrtcEvent): void;
}

/** `post` (rtcPoster) sends one step to the server and rejects with an RtcError; `connectMs`: how long the first picture may take. */
export function haWebrtcPlayer(video: HTMLVideoElement, post: RtcPost, onEnd: () => void, connectMs = CONNECT_MS): HaWebrtcPlayer {
  let pc: RTCPeerConnection | null = null;
  let sessionId = '';
  let ready = false;
  let answered = false;
  let stopped = false;
  let playing = false;
  let unwatch: (() => void) | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let early: WebrtcEvent[] = [];
  let mine: RTCIceCandidateInit[] = [];
  let theirs: RTCIceCandidateInit[] = [];
  let sending: Promise<unknown> = Promise.resolve();
  let fail: (err: RtcError) => void = () => undefined;

  /** Over: before it played play() rejects, afterwards onEnd() is called. */
  const end = (code: string) => {
    if (stopped) return;
    stop();
    if (playing) onEnd();
    else fail(new RtcError(code));
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    if (timer) clearTimeout(timer);
    unwatch?.();
    video.removeEventListener('playing', onPlaying);
    pc?.close();
    pc = null;
    video.pause();
    video.srcObject = null;
    if (sessionId) void post('close', { sessionId }).catch(() => undefined);
  }

  let onPlaying = () => undefined as void;

  /** This page's candidates, in order, once Home Assistant has the session. One that is refused is only one path less. */
  const flush = () => {
    if (!ready || !sessionId) return;
    for (const candidate of mine.splice(0)) {
      sending = sending.then(() => (stopped ? undefined : post('candidate', { sessionId, candidate }))).catch(() => undefined);
    }
  };

  const addTheirs = () => {
    if (answered) for (const c of theirs.splice(0)) void pc?.addIceCandidate(c).catch(() => undefined);
  };

  const signal = (e: WebrtcEvent) => {
    if (stopped) return;
    if (!sessionId) {
      if (early.length < MAX_EARLY) early.push(e);
      return;
    }
    if (e.sessionId !== sessionId) return;
    if (e.type === 'session') {
      ready = true;
      flush();
    } else if (e.type === 'answer') {
      pc?.setRemoteDescription({ type: 'answer', sdp: e.answer }).then(() => {
        answered = true;
        addTheirs();
      }, () => end('webrtc_failed'));
    } else if (e.type === 'candidate') {
      theirs.push(e.candidate);
      addTheirs();
    } else {
      // closed by the server: the camera did not start, or this card may not show it any more
      sessionId = '';
      end(e.failed ? 'webrtc_failed' : 'session_closed');
    }
  };

  async function connect(): Promise<void> {
    const cfg = await post<ClientConfig>('config', {});
    if (stopped) return;
    const peer = new RTCPeerConnection({ iceServers: cfg.iceServers });
    pc = peer;
    // (sound is asked for because some cameras only answer an offer with it, in this order; the video is muted)
    peer.addTransceiver('audio', { direction: 'recvonly' });
    peer.addTransceiver('video', { direction: 'recvonly' });
    if (cfg.dataChannel) peer.createDataChannel(cfg.dataChannel);
    const stream = new MediaStream();
    peer.ontrack = (e) => {
      // the picture only: with the sound in, "playing" could come before there is anything to see
      if (stopped || e.track.kind !== 'video') return;
      stream.addTrack(e.track);
      if (video.srcObject !== stream) video.srcObject = stream;
      void video.play().catch(() => undefined);
    };
    peer.onicecandidate = (e) => {
      // (an empty candidate only says there are no more)
      if (cfg.candidatesUpfront || !e.candidate?.candidate) return;
      mine.push(e.candidate.toJSON());
      flush();
    };
    peer.onconnectionstatechange = () => {
      if (peer.connectionState === 'failed' || peer.connectionState === 'closed') end('webrtc_failed');
    };
    await peer.setLocalDescription(await peer.createOffer());
    if (cfg.candidatesUpfront && peer.iceGatheringState !== 'complete') {
      await new Promise<void>((resolve) => {
        const t = setTimeout(resolve, GATHER_MS);
        peer.addEventListener('icegatheringstatechange', () => {
          if (peer.iceGatheringState !== 'complete') return;
          clearTimeout(t);
          resolve();
        });
      });
    }
    if (stopped) return;
    timer = setTimeout(() => end('webrtc_failed'), connectMs);
    const r = await post<{ sessionId: string }>('offer', { offer: peer.localDescription?.sdp ?? '' });
    if (stopped) return void post('close', { sessionId: r.sessionId }).catch(() => undefined);
    sessionId = r.sessionId;
    for (const e of early.splice(0)) signal(e);
  }

  return {
    play: () => new Promise<void>((resolve, reject) => {
      fail = reject;
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      onPlaying = () => {
        if (stopped) return;
        if (timer) clearTimeout(timer);
        playing = true;
        unwatch = watchVideo(video, () => end('webrtc_failed'));
        resolve();
      };
      video.addEventListener('playing', onPlaying, { once: true });
      connect().catch((err) => end(err instanceof RtcError ? err.code : 'webrtc_failed'));
    }),
    stop,
    signal,
  };
}
