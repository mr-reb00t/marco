// The video behind the calendar (background.ambient 'video', server/core/ambientCore.js): one video that repeats
// (videoLoop.ts) under a veil of the page's colour, in the place of the aurora and the particles. Its picture is under it
// from the start and stays when the video cannot play; with none, the calm look of the aurora is there until it plays, never
// just black. While nothing may move (night, lite, less motion, a hidden page) its last frame stays, and it goes on by itself
// afterwards.
import type { AmbientVideo, VideoItem, VideoPlaylist } from '../shared/types';
import { getJSON } from './api';
import { isPreview, mediaUrl, withScreen } from './identity';
import { mayMove } from './photoClip';
import { VideoLoop, loopEnv } from './videoLoop';
import { videosOnScreen } from './videoPlayer';
import { badFormat, videoPlays, screenNow, videoUnseen, videosNow } from './videoProblems';

/** How long the video takes to come in over its picture, and the pauses before it is tried again (ms). */
const IN_MS = 1200;
const RETRY_MS = [30_000, 60_000, 120_000, 300_000];
/** One that has played for this long works: the pauses start again from the shortest. */
const WELL_MS = 60_000;
/** With nothing to see after this long, the calm look (ms). */
const CALM_MS = 4000;

const box = document.createElement('div');
box.className = 'amb-video';
const still = document.createElement('img');
still.className = 'amb-video__still';
still.alt = '';
still.decoding = 'async';
/** the aurora in CSS (styles.css), over the veil: nothing is seen through it but the page's colour */
const calm = document.createElement('div');
calm.className = 'amb-video__calm';

/** what is chosen, without its veil; '' = no video here */
let sig = '';
let choice: AmbientVideo | null = null;
let item: VideoItem | null = null;
let video: VideoLoop | null = null;
let pic: HTMLElement | null = null;
let tick: ReturnType<typeof setInterval> | undefined;
let retry: ReturnType<typeof setTimeout> | undefined;
let well: ReturnType<typeof setTimeout> | undefined;
let fails = 0;
/** it went on after a hidden page: if it hung meanwhile, a new one at once */
let woke = false;
let held = false;
/** it plays and the page gets no picture of it (videoProblems.ts watchDrawn) */
let unseen = false;
let calmTimer: ReturnType<typeof setTimeout> | undefined;

/** It moves now: a light device has no room for another video (photoClip.ts). */
export const ambientMoves = (): boolean => !!video;

/** The video of the screen on display, in `host` behind all it holds; null = none. */
export function setAmbientVideo(next: AmbientVideo | null, host: HTMLElement): void {
  document.documentElement.classList.toggle('amb-vid', !!next);
  const { dim, ...what } = next ?? { dim: 0 };
  const now = next ? JSON.stringify(what) : '';
  box.style.setProperty('--amb-dim', String(dim));
  choice = next;
  const moved = !!next && box.parentElement !== host;
  if (moved) host.prepend(box);
  // (a video whose element is moved stops)
  if (now === sig) return moved ? show(item) : undefined;
  sig = now;
  clearInterval(tick);
  fails = 0;
  show(null);
  if (!next) {
    clearTimeout(calmTimer);
    calmTimer = undefined;
    calm.remove();
    return box.remove();
  }
  tick = setInterval(check, 500);
  // (nothing to wait for)
  if (!next.file && !next.assetId) settle(true);
  void load();
}

/** Ask where it is (again: the library changed, or it did not come). */
async function load(): Promise<void> {
  clearTimeout(retry);
  const asked = sig;
  if (!asked) return;
  // the admin's preview shows what is chosen there before it is saved
  const pick = isPreview ? `&pick=${encodeURIComponent(JSON.stringify(choice))}` : '';
  const list = await getJSON<VideoPlaylist>(withScreen(`/api/display/videos?item=ambient${pick}`)).catch(() => null);
  if (asked !== sig) return;
  if (!list) return again();
  const found = list.items[0] ?? null;
  if (!list.hidden) videosNow(screenNow(), 'ambient', '', found ? [found.name] : []);
  if (found?.src !== item?.src) show(found);
  // (Immich may not have answered the server yet)
  if (!found && !list.hidden) again();
}

function again(): void {
  clearTimeout(retry);
  retry = setTimeout(() => void load(), RETRY_MS[Math.min(fails++, RETRY_MS.length - 1)]);
}

function show(it: VideoItem | null): void {
  clearTimeout(retry);
  clearTimeout(well);
  video?.stop();
  video = pic = null;
  held = false;
  item = it;
  unseen = false;
  still.src = it?.poster ? mediaUrl(it.poster) : '';
  // (the calm look goes on until there is something to see)
  for (const e of [...box.children]) if (e !== calm) e.remove();
  if (it?.poster) box.prepend(still);
  check();
}

/** Its picture or a frame of it is there to be seen. */
const hasPicture = (): boolean => (still.isConnected && still.complete && still.naturalWidth > 0)
  || (!unseen && !!box.querySelector('.amb-video__pic.is-on > *'));

/** The calm look comes when there has been nothing to see for a while (`now`: there will be nothing), and goes when there is. */
function settle(now = false): void {
  if (!sig) return;
  // (nobody sees it: the wait starts when the page is back)
  if (document.hidden) {
    clearTimeout(calmTimer);
    calmTimer = undefined;
    return;
  }
  const shown = calm.isConnected && !calm.classList.contains('is-out');
  if (!hasPicture()) {
    if (shown) return;
    if (!now) {
      calmTimer ??= setTimeout(() => settle(true), CALM_MS);
      return;
    }
    calm.classList.remove('is-out');
    calm.classList.toggle('is-still', !mayMove());
    box.appendChild(calm);
  } else if (shown) {
    calm.classList.add('is-out');
    setTimeout(() => calm.classList.contains('is-out') && calm.remove(), IN_MS);
  }
  clearTimeout(calmTimer);
  calmTimer = undefined;
}
still.onload = still.onerror = () => settle();

function check(): void {
  const may = !!item && mayMove() && !(loopEnv.light() && videosOnScreen());
  if (may && !video) play(item!);
  else if (may) {
    if (held) {
      held = false;
      woke = true;
      video!.hold(false);
    }
  // (two pages that take turns: the one that comes back has its video at once, with no still picture first)
  } else if (video && !(held = document.hidden && video.hold(true))) rest();
  calm.classList.toggle('is-still', !mayMove());
  settle();
}

function play(it: VideoItem): void {
  const mine = document.createElement('div');
  mine.className = 'amb-video__pic';
  box.appendChild(mine);
  pic = mine;
  video = new VideoLoop(mine, {
    src: mediaUrl(it.src),
    repeat: choice!.repeat,
    onShow: () => {
      well = setTimeout(() => { fails = 0; }, WELL_MS);
      mine.classList.add('is-on');
      settle();
      // the pictures of the times before, once it covers them
      setTimeout(() => {
        while (mine.previousElementSibling?.className.startsWith('amb-video__pic')) mine.previousElementSibling.remove();
      }, IN_MS);
    },
    // (it always repeats: it only ends when it cannot go on)
    onEnd: (_, closed) => {
      const soon = woke || held;
      rest();
      if (soon) {
        woke = false;
        return check();
      }
      item = null;
      if (closed) void badFormat(it.src, 'ambient', it.name);
      settle(true);
      again();
    },
    onDrawn: (drawn) => {
      unseen = !drawn;
      if (drawn) videoPlays(it.name);
      else {
        videoUnseen(it.src, 'ambient', it.name);
        settle(true);
      }
    },
  });
  video.start();
}

/** The video goes, its last frame stays. */
function rest(): void {
  clearTimeout(well);
  held = false;
  const frame = document.hidden || !pic?.classList.contains('is-on') ? null : video?.picture();
  video?.stop();
  video = null;
  if (frame) pic!.appendChild(frame);
}

document.addEventListener('visibilitychange', () => sig && check());
window.addEventListener('marco:videos', () => void load());
