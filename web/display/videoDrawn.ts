// What a <video> says of its picture: whether this browser can open it, and whether the page gets it.

/** What `v` says of itself: it has no picture this browser can open. A server that does not answer may look the same (isThere). */
export const cannotOpen = (v: HTMLVideoElement): boolean => (v.error ? v.error.code !== 2 /* the network */ : v.readyState >= 2 && !v.videoWidth);

/** Played for this long with no word of a frame: look at what the page gets of it (ms). */
const UNSEEN_MS = 3000;
const LOOK_MS = 250;

/**
 * Whether the page gets the pictures of `v`, told once: some TVs play it and never do, so nobody knows whether it is seen. One that
 * reads black does count: other TVs draw the video behind the page. Returns what stops looking.
 */
export function watchDrawn(v: HTMLVideoElement, tell: (drawn: boolean) => void): () => void {
  let over = false, at = v.currentTime, played = 0;
  const stop = () => {
    over = true;
    clearInterval(timer);
  };
  const say = (drawn: boolean) => {
    if (over) return;
    stop();
    tell(drawn);
  };
  const told = 'requestVideoFrameCallback' in v;
  const timer = setInterval(() => {
    const moved = v.currentTime !== at;
    at = v.currentTime;
    if (!moved || document.hidden || v.readyState < 2 || !v.videoWidth) return;
    played += LOOK_MS;
    if (!told) say(true);
    else if (played >= UNSEEN_MS) say(!clear(v));
  }, LOOK_MS);
  if (told) v.requestVideoFrameCallback(() => say(true));
  return stop;
}

/** The page reads nothing at all of its picture. */
function clear(v: HTMLVideoElement): boolean {
  const c = document.createElement('canvas');
  c.width = c.height = 8;
  try {
    const g = c.getContext('2d')!;
    g.drawImage(v, 0, 0, 8, 8);
    return g.getImageData(0, 0, 8, 8).data.every((n, i) => i % 4 !== 3 || n === 0);
  } catch {
    return false;
  }
}
