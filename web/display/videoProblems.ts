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

/** The videos of each place, by screen, place and card, as last sent; `whole`: all there are, not one batch of them. */
const places = new Map<string, { names: Set<string>; whole: boolean }>();
const listsOf = (screenId: string, where: Where) => [...places].filter(([k]) => k.startsWith(`${screenId}|${where}|`)).map(([, l]) => l);
const listed = (p: VideoProblem): boolean => listsOf(p.screenId, p.where).some((l) => l.names.has(p.name));

/** A place got its list (`id`: of a card): what is in no list of that screen any more is no problem, once they say all there is. */
export function videosNow(screenId: string, where: Where, id: string, names: string[], whole = true): void {
  places.set(`${screenId}|${where}|${id}`, { names: new Set(names), whole });
  if (listsOf(screenId, where).every((l) => l.whole)) put(list.filter((p) => p.where !== where || p.screenId !== screenId || listed(p)));
}

/** The version of the file in its address, if it has one. */
const versionOf = (src: string) => {
  const v = /[?&]v=([\w-]{1,20})(?:&|$)/.exec(src)?.[1];
  return v ? { v } : {};
};

/**
 * A full list only makes room for a place that matters more, or in place of a video that is in no list now, so many videos that
 * fail in turn do not report again and again.
 */
function add(p: VideoProblem): void {
  const same = list.findIndex((x) => x.name === p.name && x.where === p.where && x.screenId === p.screenId);
  if (same >= 0) {
    if (list[same].why !== p.why || list[same].v !== p.v) put(list.map((x, i) => (i === same ? p : x)));
    return;
  }
  if (list.length < MAX_VIDEO_PROBLEMS) return put([...list, p]);
  const rank = (x: VideoProblem) => VIDEO_PLACES.indexOf(x.where);
  const least = list.reduce((a, b) => (rank(b) > rank(a) ? b : a));
  const out = list.find((x) => !listed(x)) ?? (rank(least) > rank(p) ? least : null);
  if (out) put([...list.filter((x) => x !== out), p]);
}

/** The screen on display now: a carousel goes on to another one before an answer comes. */
export const screenNow = (): string => ctx.cfg?.screenId ?? '';

/** The page never gets a picture of a video that plays. */
export const videoUnseen = (src: string, where: Where, name: string): void => add({ screenId: screenNow(), name, where, why: 'unseen', ...versionOf(src) });
/** It plays here. */
export const videoPlays = (name: string): void => put(list.filter((p) => p.name !== name));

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
  add({ screenId, name, where, why: 'format', ...versionOf(src) });
  return true;
}
