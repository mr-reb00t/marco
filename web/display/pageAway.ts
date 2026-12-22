// A page that was hidden and shows again (another tab, an app that keeps every screen in a
// WebView of its own and shows it just before its turn). A hidden page is not painted: img.decode() and a fade started
// then wait until it shows, and would run right when it comes back. The slideshows (widgets/photos.ts, the Foto card
// of widgets/canvas/content.ts) hold their photo while hidden and put the next one in at once on the way back.

/** Hidden for at least this long: back with the next photo; and for this long after, photos change with no fade. */
export const AWAY_MS = 5000;

let hiddenAt: number | null = document.hidden ? performance.now() : null;
let backAt = -Infinity;

// registered when the module loads, before the slideshows' own listeners: they read an up to date answer
document.addEventListener('visibilitychange', () => {
  const now = performance.now();
  if (document.hidden) {
    hiddenAt ??= now;
    return;
  }
  if (hiddenAt !== null && now - hiddenAt >= AWAY_MS) backAt = now;
  hiddenAt = null;
});

/** The page is hidden, or has just come back after AWAY_MS or more hidden: a photo goes in with no fade. */
export const noPhotoFade = (): boolean => document.hidden || performance.now() - backAt < AWAY_MS;
