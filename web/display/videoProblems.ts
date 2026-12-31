// The videos this screen could not show, and why, for the admin: they go in the heartbeat (heartbeat.ts), and from the admin's
// preview to the page around it (main.ts). A server that does not answer or a file that is gone is no problem of the screen.
import type { VideoProblem } from '../shared/types';
import { MAX_VIDEO_PROBLEMS, VIDEO_PLACES } from '../../server/core/videoProblems.js';
import { ctx } from './ctx';
import { mediaUrl } from './identity';

type Where = VideoProblem['where'];

let list: VideoProblem[] = [];
let changed = (): void => {};
export const videoProblems = (): VideoProblem[] => list;
/** `fn`: the list is another one now. */
export function onVideoProblems(fn: () => void): void {
  changed = fn;
}
function put(next: VideoProblem[]): void {
  if (next.length === list.length && next.every((p, i) => p === list[i])) return;
  list = next;
  changed();
}

/** A full list only makes room for a place that matters more, so many videos that fail in turn do not report again and again. */
function add(p: VideoProblem): void {
  const same = list.findIndex((x) => x.name === p.name && x.where === p.where && x.screenId === p.screenId);
  if (same >= 0) {
    if (list[same].why !== p.why) put(list.map((x, i) => (i === same ? p : x)));
    return;
  }
  if (list.length < MAX_VIDEO_PROBLEMS) return put([...list, p]);
  const rank = (x: VideoProblem) => VIDEO_PLACES.indexOf(x.where);
  const least = list.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  if (rank(least) > rank(p)) put([...list.filter((x) => x !== least), p]);
}

/** The screen on display now: a carousel goes on to another one before an answer comes. */
export const screenNow = (): string => ctx.cfg?.screenId ?? '';

/** The page never gets a picture of a video that plays. */
export const videoUnseen = (where: Where, name: string): void => add({ screenId: screenNow(), name, where, why: 'unseen' });
/** It plays here. */
export const videoPlays = (name: string): void => put(list.filter((p) => p.name !== name));
/** These are what the place plays now. */
export const videosLeft = (where: Where, gone: (name: string) => boolean): void => put(list.filter((p) => p.where !== where || p.screenId !== screenNow() || !gone(p.name)));

/** What `v` says of itself: it has no picture this browser can open. A server that does not answer may look the same (isThere). */
export const cannotOpen = (v: HTMLVideoElement): boolean => (v.error ? v.error.code !== 2 /* the network */ : v.readyState >= 2 && !v.videoWidth);

/** The file at `src` is there. (A page in its place, of a proxy or a login, is not it.) */
export async function isThere(src: string): Promise<boolean> {
  const c = new AbortController();
  try {
    const r = await fetch(mediaUrl(src), { headers: { range: 'bytes=0-0' }, signal: c.signal });
    return r.ok && !/^text\//.test(r.headers.get('content-type') ?? '');
  } catch {
    return false;
  } finally {
    c.abort();
  }
}

/** A video that cannot be opened (cannotOpen): true, and told, when that is its format. */
export async function badFormat(src: string, where: Where, name: string): Promise<boolean> {
  const screenId = screenNow();
  if (!(await isThere(src))) return false;
  add({ screenId, name, where, why: 'format' });
  return true;
}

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
