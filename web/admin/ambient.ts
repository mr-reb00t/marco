// The ambient effect of a screen (background.ambient, background.ambientVideo) as the admin edits it: in Fondo
// (sections/AmbientOptions.tsx) and as the Fondo of a Custom screen's page, where a video is a choice of its own (builder/Inspector.tsx).
import { AMBIENT_VIDEO_DEFAULTS } from '../../server/core/ambientCore.js';
import { canvasCards } from '../../server/core/canvasCore.js';
import type { BackgroundConfig, CanvasConfig } from '../shared/types';

export type AmbientChoice = Pick<BackgroundConfig, 'ambient' | 'ambientVideo'>;
/** The effects that are drawn, not a video. */
export type DrawnEffect = 'aurora' | 'particles';
/** The page's Fondo in the editor. 'video' is saved as canvas.background 'ambient' with background.ambient 'video'. */
export type PageBackground = CanvasConfig['background'] | 'video';

/**
 * How dark a video starts. Of a Custom screen: its cards have a surface of their own; one without needs as much as a
 * calendar for its event times to be read over a white clip (4.5:1).
 */
function startDim(canvas: CanvasConfig | null): number {
  const bare = canvas && canvasCards(canvas.items).some((it) => !it.hidden && (it.style.surface === 'none' || (it.style.surface === 'inherit' && it.pos.zone !== 'side' && canvas.defaults.surface === 'none')));
  return canvas && !bare ? 0.5 : AMBIENT_VIDEO_DEFAULTS.dim;
}

/** `v` with the video as its effect: the one chosen before, if there was one. `canvas`: of a Custom screen. */
export const withVideo = (v: AmbientChoice, canvas: CanvasConfig | null): AmbientChoice => ({ ambient: 'video', ambientVideo: v.ambientVideo ?? { ...AMBIENT_VIDEO_DEFAULTS, dim: startDim(canvas) } });

export const pageBackground = (cv: Pick<CanvasConfig, 'background'>, v: Pick<AmbientChoice, 'ambient'>): PageBackground => (cv.background === 'ambient' && v.ambient === 'video' ? 'video' : cv.background);

/** Another Fondo for the page. `effect`: the one Animado shows when it takes the place of a video. */
export function setPageBackground(cv: CanvasConfig, v: AmbientChoice, to: PageBackground, effect: DrawnEffect = 'aurora'): { cv: CanvasConfig; ambient: AmbientChoice } {
  const c = structuredClone(cv);
  c.background = to === 'video' ? 'ambient' : to;
  if (to === 'photo' && c.sidebar.fill === 'photo') c.sidebar.fill = 'glass';
  return { cv: c, ambient: to === 'video' ? withVideo(v, cv) : to === 'ambient' && v.ambient === 'video' ? { ...v, ambient: effect } : v };
}
