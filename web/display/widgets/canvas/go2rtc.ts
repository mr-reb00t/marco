// The live picture of a go2rtc camera (#57), played straight from go2rtc on the home network: MSE over its WebSocket
// (/api/ws?src=<stream>) where the browser has MediaSource, else WebRTC (POST /api/webrtc?src=<stream>). Marco's
// server is not in the way, so a TV costs the server nothing while it plays. No sound: the card is a picture.
// `play()` resolves once the video plays and rejects when it cannot; `onEnd` is called when it stops afterwards.

/** Codecs the browser is asked to accept (go2rtc picks one it can send). */
const CODECS = ['avc1.640029', 'avc1.64002A', 'avc1.640033', 'hvc1.1.6.L153.B0', 'mp4a.40.2', 'mp4a.40.5', 'flac', 'opus'];
/** Seconds kept in the buffer behind the live edge. */
const KEEP_S = 10;
/** Farther than this behind the live edge, the video jumps to it. */
const MAX_LAG_S = 2;
/** Once it plays, the video is checked this often; still frozen after STALL_CHECKS checks in a row, it has stopped. */
const WATCH_MS = 2000;
const STALL_CHECKS = 3;

export interface Go2rtcPlayer {
  play(): Promise<void>;
  stop(): void;
}

/**
 * After a video starts: a camera that drops while the connection stays open, or a video that fails to decode, would
 * leave a frozen picture. `end` is called when it does not move for a few seconds. Returns how to stop watching.
 */
export function watchVideo(video: HTMLVideoElement, end: () => void): () => void {
  video.addEventListener('error', end);
  video.addEventListener('ended', end);
  // (over WebRTC the time goes on without pictures: they are counted)
  const progress = () => (video.srcObject ? video.getVideoPlaybackQuality().totalVideoFrames : video.currentTime);
  let last = progress();
  let still = 0;
  const timer = setInterval(() => {
    const now = progress();
    still = now > last ? 0 : still + 1;
    last = now;
    if (still >= STALL_CHECKS) end();
  }, WATCH_MS);
  return () => {
    clearInterval(timer);
    video.removeEventListener('error', end);
    video.removeEventListener('ended', end);
  };
}

/** The go2rtc WebSocket address for a server address (http → ws, https → wss). */
export const go2rtcWsUrl = (base: string, src: string) => `${base.replace(/^http/i, 'ws')}/api/ws?src=${encodeURIComponent(src)}`;

function mseCodecs(): string {
  const MS = (window as unknown as { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource ?? window.MediaSource;
  return CODECS.filter((c) => MS?.isTypeSupported(`video/mp4; codecs="${c}"`)).join(',');
}

export function go2rtcPlayer(video: HTMLVideoElement, base: string, src: string, onEnd: () => void): Go2rtcPlayer {
  let ws: WebSocket | null = null;
  let pc: RTCPeerConnection | null = null;
  let url = '';
  let stopped = false;
  let started = false;
  let unwatch: (() => void) | null = null;
  const end = () => {
    if (stopped) return;
    stop();
    if (started) onEnd();
  };

  function stop() {
    if (stopped) return;
    stopped = true;
    unwatch?.();
    unwatch = null;
    try {
      ws?.close();
    } catch { /* closed */ }
    try {
      pc?.close();
    } catch { /* closed */ }
    ws = null;
    pc = null;
    video.pause();
    video.removeAttribute('src');
    video.srcObject = null;
    try {
      video.load();
    } catch { /* nothing to unload */ }
    if (url) URL.revokeObjectURL(url);
    url = '';
  }

  /** Resolves once the video plays. */
  const playing = () =>
    new Promise<void>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout')), 12_000);
      video.addEventListener('playing', () => {
        clearTimeout(t);
        started = true;
        if (!stopped) unwatch ??= watchVideo(video, end);
        resolve();
      }, { once: true });
      video.addEventListener('error', () => {
        clearTimeout(t);
        reject(new Error('video error'));
      }, { once: true });
    });

  async function viaMse(): Promise<void> {
    const MS = (window as unknown as { ManagedMediaSource?: typeof MediaSource }).ManagedMediaSource ?? window.MediaSource;
    const codecs = mseCodecs();
    if (!MS || !codecs) throw new Error('no MSE');
    const ms = new MS();
    url = URL.createObjectURL(ms);
    (video as HTMLVideoElement & { disableRemotePlayback?: boolean }).disableRemotePlayback = true;
    video.src = url;
    await new Promise<void>((resolve) => ms.addEventListener('sourceopen', () => resolve(), { once: true }));
    if (stopped) throw new Error('stopped');
    const sock = new WebSocket(go2rtcWsUrl(base, src));
    ws = sock;
    sock.binaryType = 'arraybuffer';
    let sb: SourceBuffer | null = null;
    const queue: ArrayBuffer[] = [];
    const pump = () => {
      if (!sb || sb.updating || stopped) return;
      const b = video.buffered;
      // keep only the last few seconds, and stay close to the live edge
      if (b.length) {
        const endAt = b.end(b.length - 1);
        if (endAt - b.start(0) > KEEP_S * 2 && !sb.updating) {
          try {
            sb.remove(b.start(0), endAt - KEEP_S);
            return;
          } catch { /* next time */ }
        }
        if (endAt - video.currentTime > MAX_LAG_S) video.currentTime = endAt - 0.3;
      }
      const next = queue.shift();
      if (!next) return;
      try {
        sb.appendBuffer(next);
      } catch {
        end();
      }
    };
    const play = playing();
    play.catch(() => undefined);
    await new Promise<void>((resolve, reject) => {
      sock.onopen = () => sock.send(JSON.stringify({ type: 'mse', value: codecs }));
      sock.onerror = () => reject(new Error('ws error'));
      sock.onclose = () => (started ? end() : reject(new Error('ws closed')));
      sock.onmessage = (e) => {
        if (typeof e.data === 'string') {
          let msg: { type?: string; value?: string } = {};
          try {
            msg = JSON.parse(e.data);
          } catch { /* not ours */ }
          if (msg.type === 'mse' && typeof msg.value === 'string' && !sb) {
            try {
              sb = ms.addSourceBuffer(msg.value);
              sb.mode = 'segments';
              sb.addEventListener('updateend', pump);
              void video.play().catch(() => undefined);
              resolve();
            } catch {
              reject(new Error('codec'));
            }
          } else if (msg.type === 'error') reject(new Error('go2rtc error'));
          return;
        }
        if (e.data instanceof ArrayBuffer) {
          if (queue.length > 50) queue.shift();
          queue.push(e.data);
          pump();
        }
      };
    });
    await play;
  }

  async function viaWebRtc(): Promise<void> {
    if (typeof RTCPeerConnection !== 'function') throw new Error('no WebRTC');
    const peer = new RTCPeerConnection({ iceServers: [] });
    pc = peer;
    peer.addTransceiver('video', { direction: 'recvonly' });
    peer.ontrack = (e) => {
      video.srcObject = e.streams[0] ?? new MediaStream([e.track]);
      void video.play().catch(() => undefined);
    };
    peer.onconnectionstatechange = () => {
      if (['failed', 'disconnected', 'closed'].includes(peer.connectionState)) end();
    };
    await peer.setLocalDescription(await peer.createOffer());
    // the whole offer at once (go2rtc answers a POST with the whole answer)
    await new Promise<void>((resolve) => {
      if (peer.iceGatheringState === 'complete') return resolve();
      const t = setTimeout(resolve, 2000);
      peer.addEventListener('icegatheringstatechange', () => {
        if (peer.iceGatheringState === 'complete') {
          clearTimeout(t);
          resolve();
        }
      });
    });
    const play = playing();
    play.catch(() => undefined);
    const r = await fetch(`${base}/api/webrtc?src=${encodeURIComponent(src)}`, { method: 'POST', body: peer.localDescription?.sdp ?? '', cache: 'no-store' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const sdp = await r.text();
    if (!/^v=0/.test(sdp.trim())) throw new Error('not an answer');
    await peer.setRemoteDescription({ type: 'answer', sdp });
    await play;
  }

  return {
    async play() {
      video.muted = true;
      video.playsInline = true;
      video.autoplay = true;
      try {
        await viaMse();
      } catch (err) {
        if (stopped) throw err;
        // a TV without MediaSource (or go2rtc that does not answer over WebSocket): WebRTC
        try {
          ws?.close();
        } catch { /* closed */ }
        ws = null;
        if (url) URL.revokeObjectURL(url);
        url = '';
        video.removeAttribute('src');
        await viaWebRtc();
      }
    },
    stop,
  };
}
