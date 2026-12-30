// Touch on the photos (#51): with screen.touch on, a tap on the photo of the Photo frame layout or on a Custom photo
// card opens it whole (not cropped to the screen), with its day and place when the gallery or Immich gives them. A Live
// Photo or a video plays there too, with a button to see it again.
import type { Photo } from '../shared/types';
import { calTouchWakes, panelShown, showPanel, type SheetPanel } from './calTouch';
import { ctx } from './ctx';
import { esc } from './dom';
import { clipsAllowed, startClip } from './photoClip';
import { containRect, takenDay } from './photoFit';

const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l11-6.8a.8.8 0 0 0 0-1.4l-11-6.8a.8.8 0 0 0-1.2.7z" fill="currentColor"/></svg>';

/** Open `src` (the address the screen loaded it from) with what is known of `p`. */
export function showPhoto(src: string, p: Pick<Photo, 'title' | 'author' | 'takenAt' | 'place' | 'clip'>): void {
  if (!src || calTouchWakes()) return;
  const day = takenDay(p.takenAt, ctx.lang);
  const by = p.author ? ctx.t('photoBy', { a: p.author }) : '';
  const lines = [[p.place, day].filter(Boolean).join(' · '), [p.title, by].filter(Boolean).join(' · ')].filter(Boolean);
  const moves = !!p.clip && clipsAllowed();
  const panel: SheetPanel = {
    cls: 'cs-photo-card',
    html: () => `<div class="cs-photo"><div class="cs-photo-pic"><img src="${esc(src)}" alt="" decoding="async" referrerpolicy="no-referrer">`
      + (moves ? `<button type="button" class="cs-clip" hidden aria-label="${esc(ctx.t('clipPlay'))}">${PLAY}</button>` : '') + '</div>'
      + (lines.length ? `<div class="cs-photo-cap">${lines.map((l, i) => `<div${i ? '' : ' class="cs-photo-l1"'}>${esc(l)}</div>`).join('')}</div>` : '')
      + '</div>',
    tap: (t) => {
      if (!t.closest('.cs-clip')) return false;
      play();
      return true;
    },
  };
  const play = () => {
    const pic = document.querySelector<HTMLElement>('#cal-sheet .cs-photo-pic');
    const img = pic?.querySelector('img');
    const button = pic?.querySelector<HTMLButtonElement>('.cs-clip');
    if (!pic || !img || !button || !p.clip || !panelShown(panel)) return;
    button.hidden = true;
    const clip = startClip({
      root: pic, before: () => button, rect: () => containRect(img.naturalWidth || 1, img.naturalHeight || 1, pic.clientWidth || 1, pic.clientHeight || 1),
    }, { ...p.clip, loop: undefined, repeat: undefined }, {
      delay: 0,
      take: true,
      onEnd: (played) => {
        clip?.leave(500);
        // (one that cannot play has nothing to offer again)
        button.hidden = !played;
      },
    });
    if (!clip) button.hidden = false;
  };
  showPanel(panel);
  if (!moves) return;
  const img = document.querySelector<HTMLImageElement>('#cal-sheet .cs-photo-pic img');
  if (img?.complete && img.naturalWidth) play();
  else img?.addEventListener('load', play, { once: true });
}
