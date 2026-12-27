// The options that make a screen easier to read (server/core/legibleCore.js), applied as classes on <html>:
// - .hc (screen.highContrast): styles-legible.css gives every layout solid cards and one ink per theme; what is drawn
//   by script (the glass of the cards, the animated backdrop) is turned off here;
// - .easy (screen.easyReading): the legible typeface, long titles on two lines (the month and week grids as cards), no
//   capitals and no text smaller than --fs-min: every font-size rule of the display gets that floor, once, when it is
//   first turned on;
// - .less-motion (screen.lessMotion, or the device asks for reduced motion): nothing moves by itself.
import type { DisplayConfig } from '../shared/types';

const reduceQuery = (() => {
  try {
    return window.matchMedia('(prefers-reduced-motion: reduce)');
  } catch {
    return null;
  }
})();
// (the tests load this in Node, without a page)
const has = (cls: string): boolean => typeof document !== 'undefined' && document.documentElement.classList.contains(cls);
// before the config comes (the first screen)
if (typeof document !== 'undefined') document.documentElement.classList.toggle('less-motion', !!reduceQuery?.matches);

/** The device's own "reduce motion" setting changed. */
export function onReduceMotion(fn: () => void): void {
  try {
    reduceQuery?.addEventListener('change', fn);
  } catch { /* old browser */ }
}

/** Nothing moves by itself here (the screen's option or the device's own setting). */
export const lessMotion = (): boolean => has('less-motion');
export const easyReading = (): boolean => has('easy');
export const highContrast = (): boolean => has('hc');

/** The least opacity of what is over (past events, done tasks) with high contrast: still over 7:1. */
const HC_PAST = '0.72';

/** ?contrast=0|1, ?easy=0|1 and ?still=0|1 try them on any screen. */
const flag = (params: URLSearchParams, name: string, saved: boolean | undefined): boolean => {
  const q = params.get(name);
  return q === '1' || (q !== '0' && saved === true);
};

/** Classes and settings of this screen's reading options. Changes `cfg` (the display's own copy) before it is used. */
export function applyLegible(cfg: DisplayConfig, params: URLSearchParams): void {
  const hc = flag(params, 'contrast', cfg.screen.highContrast);
  const easy = flag(params, 'easy', cfg.screen.easyReading);
  const less = flag(params, 'still', cfg.screen.lessMotion) || !!reduceQuery?.matches;
  const root = document.documentElement;
  root.classList.toggle('hc', hc);
  root.classList.toggle('easy', easy);
  root.classList.toggle('less-motion', less);
  if (easy) {
    adaptRules();
    cfg.calendar.eventStyle = 'cards';
  }
  if (easy || less) cfg.calendar.marquee = false;
  if (less) {
    cfg.background.transition = 'none';
    cfg.background.weatherFx = 'off';
  }
  if (hc) {
    cfg.background.ambient = 'none';
    cfg.background.weatherFx = 'off';
    if (cfg.canvas?.background === 'ambient') cfg.canvas = { ...cfg.canvas, background: 'solid', color: null };
    cfg.calendar.eventFill = 'soft';
    if (cfg.calendar.gridLines !== 'strong') cfg.calendar.gridLines = 'clear';
    cfg.calendar.gridColor = null;
  }
}

/** --past-op with high contrast on, else what calendar.pastEvents gives. */
export const pastFloor = (saved: string): string => (highContrast() ? String(Math.max(Number(saved) || 0, Number(HC_PAST))) : saved);

let adapted = false;
/**
 * Every `font-size` of the display's style sheets becomes at least --fs-min (0 while the option is off, so the rules say
 * what they said). Sizes are set in some 900 rules, many of them in em: a floor in each one is the only way that no
 * text, on any layout or card, ends up smaller. The labels in capitals follow --caps in the same way. Not the owner's
 * own CSS.
 */
function adaptRules(): void {
  if (adapted) return;
  adapted = true;
  const walk = (rules: CSSRuleList) => {
    for (const r of Array.from(rules)) {
      const style = (r as CSSStyleRule).style as CSSStyleDeclaration | undefined;
      const size = style?.fontSize;
      if (size && /[\d)]$|(?:rem|em|px|v\w+|cq\w+|%)$/.test(size) && size !== '0px' && !/^(?:html|:root)$/.test((r as CSSStyleRule).selectorText ?? '')) {
        style!.setProperty('font-size', `max(${size}, var(--fs-min, 0px))`, style!.getPropertyPriority('font-size'));
      }
      if (style?.textTransform === 'uppercase') {
        style.textTransform = 'var(--caps, uppercase)';
        if (style.letterSpacing) style.letterSpacing = `var(--caps-ls, ${style.letterSpacing})`;
      }
      const inner = (r as CSSGroupingRule).cssRules;
      if (inner?.length) walk(inner);
    }
  };
  for (const s of Array.from(document.styleSheets)) {
    if ((s.ownerNode as HTMLElement | null)?.id === 'custom-css') continue;
    try {
      walk(s.cssRules);
    } catch { /* a sheet of another site (the emoji font) */ }
  }
}
