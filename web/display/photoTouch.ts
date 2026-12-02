// Touch on the photos (#51): with screen.touch on, a tap on the photo of the Photo frame layout or on a Custom photo
// card opens it whole (not cropped to the screen), with its day and place when the gallery or Immich gives them.
import type { Photo } from '../shared/types';
import { calTouchWakes, showPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import { takenDay } from './photoFit';

/** Open `src` (the address the screen loaded it from) with what is known of `p`. */
export function showPhoto(src: string, p: Pick<Photo, 'title' | 'author' | 'takenAt' | 'place'>): void {
  if (!src || calTouchWakes()) return;
  const day = takenDay(p.takenAt, ctx.lang);
  const by = p.author ? ctx.t('photoBy', { a: p.author }) : '';
  const lines = [[p.place, day].filter(Boolean).join(' · '), [p.title, by].filter(Boolean).join(' · ')].filter(Boolean);
  showPanel({
    cls: 'cs-photo-card',
    html: () => `<div class="cs-photo"><img src="${esc(src)}" alt="" decoding="async" referrerpolicy="no-referrer">`
      + (lines.length ? `<div class="cs-photo-cap">${lines.map((l, i) => `<div${i ? '' : ' class="cs-photo-l1"'}>${esc(l)}</div>`).join('')}</div>` : '')
      + '</div>',
  });
}
