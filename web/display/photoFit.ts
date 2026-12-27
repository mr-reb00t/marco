// Pure helpers of the photo rotation (widgets/photos.ts): when a photo gets the blurred fill, and the caption.
import { coverWindow } from '../shared/focus';
import type { BackgroundConfig, Photo } from '../shared/types';

/** Whether a photo gets the blurred fill: the setting (auto = the photos of a library: Immich and folders), cover on, and an orientation that
 *  differs from the panel's (portrait photo on a landscape screen, or the other way round). */
export function wantsBlurFill(b: Pick<BackgroundConfig, 'cover' | 'portraitFit'>, p: Pick<Photo, 'source'>, iw: number, ih: number, aw: number, ah: number): boolean {
  if (!b.cover || !iw || !ih || !aw || !ah) return false;
  const fit = b.portraitFit ?? 'auto';
  if (fit === 'crop' || (fit === 'auto' && p.source !== 'immich' && p.source !== 'folder')) return false;
  const ia = iw / ih, aa = aw / ah;
  return ia < 1 !== aa < 1 && Math.max(ia / aa, aa / ia) > 1.25;
}

/** The day a photo was taken, "12 August 2019" in the screen's language ('' when unknown). */
export function takenDay(takenAt: string | undefined, lang: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(takenAt || '');
  if (!m) return '';
  try {
    return new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])));
  } catch {
    return takenAt!;
  }
}

/** Caption of an Immich photo: "Valencia, Spain · 12 August 2019" in the screen's language. */
export function immichCaption(p: Pick<Photo, 'takenAt' | 'place'>, lang: string): string {
  return [p.place, takenDay(p.takenAt, lang)].filter(Boolean).join(' · ');
}

/**
 * Caption of the background photo ('' = none). showMeta: the author or title (Immich: place and date, as before; a
 * folder's: the date, its file name stays on the server);
 * showDate: the day taken (#49), alone or after the title.
 */
export function photoCaption(
  p: Pick<Photo, 'source' | 'title' | 'author' | 'takenAt' | 'place'>,
  b: { showMeta?: boolean; showDate?: boolean },
  lang: string,
  photoBy: (a: string) => string
): string {
  const date = b.showDate ? takenDay(p.takenAt, lang) : '';
  if (p.source === 'immich' || p.source === 'folder') return b.showMeta ? immichCaption(p, lang) : date;
  const meta = !b.showMeta ? '' : p.title ? `${p.title}${p.author ? ' · ' + p.author : ''}` : p.author ? photoBy(p.author) : '';
  return [meta, date].filter(Boolean).join(' · ');
}

// ---- where the whole picture lies in its box, as fractions of the box (outside 0..1 for the part a crop hides): the clip
// of a Live Photo is put exactly there, over the still (photoClip.ts)
export interface PicRect { x: number; y: number; w: number; h: number }

/** Drawn to cover the box around its focal point, as the background's (coverWindow; `ty`: PhotoFrame.targetY). */
export function coverRect(iw: number, ih: number, bw: number, bh: number, fx?: number, fy?: number, ty = 0.5): PicRect {
  const c = coverWindow(iw, ih, bw, bh, fx, fy, 0.5, ty);
  return { x: -(c.cx - c.sx / 2) / c.sx, y: -(c.cy - c.sy / 2) / c.sy, w: 1 / c.sx, h: 1 / c.sy };
}
/** Drawn to cover the box with a CSS background-position of (fx, fy) in percent, as a photo card's. */
export function percentRect(iw: number, ih: number, bw: number, bh: number, fx = 0.5, fy = 0.5): PicRect {
  const r = (iw / Math.max(1, ih)) / (bw / Math.max(1, bh));
  const w = Math.max(1, r), h = Math.max(1, 1 / r);
  return { x: (1 - w) * fx, y: (1 - h) * fy, w, h };
}
/** Whole, centred; `scale`: the margin of the blurred fill. */
export function containRect(iw: number, ih: number, bw: number, bh: number, scale = 1): PicRect {
  const r = (iw / Math.max(1, ih)) / (bw / Math.max(1, bh));
  const w = Math.min(1, r) * scale, h = Math.min(1, 1 / r) * scale;
  return { x: (1 - w) / 2, y: (1 - h) / 2, w, h };
}
