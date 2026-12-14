// Liquid glass (screen.glass.liquid, off by default; ?glass=liquid for testing): the Modern glass cards bend what is
// behind them, live. Each card gets an SVG filter of its own as its backdrop-filter (Chromium draws SVG filters there): the backdrop, blurred a little, is
// displaced by a map worked out from the card's rounded rectangle (strong at the rim, nothing in the middle), once per
// colour channel with a slightly different strength (dispersion), and a light map is added along the rim. The browser
// runs it on every frame it composites, so photo crossfades, the Ken Burns drift, videos and cards moving behind are
// all bent as they move; only the two small maps are made in advance, when a card's size changes.
// Where SVG backdrop filters do not work (WebKit, Firefox) or the screen turns out too slow, the cards get the cheap
// version: a plain light blur with the rim highlight in CSS (html.lq-lite).

/** The settings (screen.glass.liquid in the config: refraction, dispersion, blur, highlight, radius; 0 = null here). */
export interface LiquidParams {
  /** refraction, % (0 to 145) */
  refr: number;
  /** dispersion, % (0 to 250) */
  disp: number;
  /** glass blur, px (0 to 24): a radius, the Gaussian has half that spread */
  blur: number;
  /** highlight, % (0 to 200) */
  hl: number;
  /** corner radius of the lens in px; null = each card's own (border-radius) */
  rad: number | null;
}
export const LIQUID_DEFAULTS: LiquidParams = { refr: 91, disp: 128, blur: 5, hl: 100, rad: null };

export function liquidParams(q: URLSearchParams, base: LiquidParams = LIQUID_DEFAULTS): LiquidParams {
  const n = (k: string, min: number, max: number, d: number) => {
    const v = q.get(k);
    const x = v === null || v === '' ? NaN : Number(v);
    return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : d;
  };
  const rad = q.get('rad');
  return {
    refr: n('refr', 0, 145, base.refr), disp: n('disp', 0, 250, base.disp), blur: n('gblur', 0, 24, base.blur), hl: n('hl', 0, 200, base.hl),
    rad: rad === null || rad === '' || !Number.isFinite(Number(rad)) ? base.rad : Math.min(200, Math.max(0, Number(rad))),
  };
}

/**
 * Every Modern glass material (styles-modern.css "glass widget card", the weather cards, the calendar sheets and the
 * Personalizado cards and sidebar). Only those whose CSS really blurs here become liquid: lite, a slow device, no
 * photo, past the blur budget (.no-blur) keep their plain tint, as today.
 */
export const LIQUID_SELECTOR = [
  '.side .side-bottom .weather', '.cd-card', '.sched-wrap .sched', '.side .card', '.agenda.compact .ag-list', '.hl-pill', '.bd-card',
  '.pf-card', '.pw', '.cw', '#app > .main', '#app.preset-canvas.cv-fill-glass > .side', '.cv-card.is-glass',
].join(',');

/** full: the lens with its colour fringes; plain: the lens without them (a third of the work); lite: CSS blur and rim */
export type LiquidMode = 'full' | 'plain' | 'lite';
export interface LiquidStats {
  mode: LiquidMode;
  /** why the mode is what it is: 'ok', 'unsupported', 'slow', 'forced' */
  why: string;
  /** frames per second measured with the glass on (null before the check; the last one when it stepped down) */
  fps: number | null;
  surfaces: number;
  /** lens maps made so far (one per card and size) */
  maps: number;
  /** main-thread time spent making them (ms; the PNG is then encoded off the main thread) */
  mapMs: number;
}

const TAG = 'lq-glass';

/**
 * The light on the rim (every version): thin inset lines, brightest at the top and the left, over the card's own
 * shadow. The lens versions set their filter on each card (inline style), which wins over the stylesheet's blur; the
 * light version keeps the card's own CSS blur. Not a lighter blur: a small blur radius costs the browser more than the
 * usual large one (a large one is worked out on a smaller copy), about as much as the lens itself.
 */
const LIQUID_CSS = `
html.liquid-on .${TAG} {
  box-shadow: var(--m-shadow, 0 0 #0000),
    inset 0 1px 0 rgb(255 255 255 / calc(0.55 * var(--lq-hl, 1))), inset 1px 0 0 rgb(255 255 255 / calc(0.28 * var(--lq-hl, 1))),
    inset -1px 0 0 rgb(255 255 255 / calc(0.12 * var(--lq-hl, 1))), inset 0 -1px 0 rgb(255 255 255 / calc(0.18 * var(--lq-hl, 1))),
    inset 0 10px 18px -12px rgb(255 255 255 / calc(0.22 * var(--lq-hl, 1))), inset 0 -10px 18px -14px rgb(255 255 255 / calc(0.1 * var(--lq-hl, 1))) !important;
}`;
const NS = 'http://www.w3.org/2000/svg';
/** below this the glass steps down (no colour fringes, then the light version) */
const MIN_FPS = 24;

/** SVG filters as backdrop-filter: Chromium (Chrome, Edge, Android WebView, Fully Kiosk). Not WebKit nor Gecko. */
export function svgBackdropSupported(
  ua = navigator.userAgent,
  brands = (navigator as { userAgentData?: { brands?: { brand: string }[] } }).userAgentData?.brands,
): boolean {
  if (typeof CSS === 'undefined' || !CSS.supports('backdrop-filter', 'url(#a)')) return false;
  if (brands?.some((b) => /Chromium/.test(b.brand))) return true;
  return /\bChrome\/\d+/.test(ua) && !/\b(CriOS|FxiOS|EdgiOS)\//.test(ua);
}

function blurs(el: HTMLElement): boolean {
  const cs = getComputedStyle(el);
  const f = cs.backdropFilter || (cs as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter || 'none';
  return f !== 'none' && f !== '';
}

function radius(v: string, w: number, h: number): number {
  const first = v.trim().split(/\s+/)[0] ?? '0';
  const n = parseFloat(first);
  if (!Number.isFinite(n)) return 0;
  return first.endsWith('%') ? (n / 100) * Math.min(w, h) : n;
}

/** Signed distance to a rounded rectangle centred on 0 (half size bx, by; radii tl, tr, br, bl; y down). */
function sdBox(px: number, py: number, bx: number, by: number, r: number[]): number {
  const rr = px > 0 ? (py > 0 ? r[2] : r[1]) : py > 0 ? r[3] : r[0];
  const qx = Math.abs(px) - bx + rr, qy = Math.abs(py) - by + rr;
    const mx = qx > 0 ? qx : 0, my = qy > 0 ? qy : 0;
  return Math.min(Math.max(qx, qy), 0) + Math.sqrt(mx * mx + my * my) - rr;
}

const MAPS = new Map<string, LensMaps>();
/** main-thread time spent in lensMaps so far (ms) */
let cpu = 0;
export const lensMapsMs = (): number => cpu;

export interface LensMaps {
  /** displacement map (R = x, G = y, 0.5 = none), at half size */
  disp: string;
  /** the largest displacement in px (feDisplacementMap's scale is twice this) */
  maxD: number;
}

/**
 * The displacement map of a card of w x h px with radii r (tl, tr, br, bl). The rim is a rounded bevel as wide as the corners
 * are round: its slope, so the bend, grows towards the edge and is nothing past it. The rim pulls the picture from
 * further in (inwards: the backdrop a filter sees ends at the card's edge).
 */
export async function lensMaps(w: number, h: number, r: number[], p: LiquidParams): Promise<LensMaps> {
  // cards of the same size share their maps (a grid of equal cards, a size seen before)
  const key = `${w}x${h}|${r.map((v) => v.toFixed(1)).join(',')}|${p.refr}`;
  const hit = MAPS.get(key);
  if (hit) return hit;
  const t0 = performance.now();
  const bx = w / 2, by = h / 2;
  const R = r.map((v) => Math.min(v, bx, by));
  const W = Math.min(Math.max(Math.max(...R) * 0.9 + 8, 10), Math.max(Math.min(bx, by), 10));
  const k = p.refr / 100;
  const maxD = Math.max(0.01, k * W * 0.55 * 1.6);
  const slope = (x: number) => (1 - x) * (1 - x) * (1.6 - 0.6 * x);
  const grad = (x: number, y: number) => {
    const gx = sdBox(x + 1, y, bx, by, R) - sdBox(x - 1, y, bx, by, R);
    const gy = sdBox(x, y + 1, bx, by, R) - sdBox(x, y - 1, bx, by, R);
    const l = Math.sqrt(gx * gx + gy * gy) || 1;
    return [gx / l, gy / l];
  };
  // only the band along the edge changes anything: the middle is left as it is (neutral, or clear)
  const band = W + Math.max(...R) + 2;
  const rim = (cw: number, ch: number, sx: number, fn: (i: number, j: number) => void) => {
    const bi = Math.ceil(band / sx);
    for (let j = 0; j < ch; j++) {
      if (j < bi || j >= ch - bi) for (let i = 0; i < cw; i++) fn(i, j);
      else {
        for (let i = 0; i < Math.min(bi, cw); i++) fn(i, j);
        for (let i = Math.max(bi, cw - bi); i < cw; i++) fn(i, j);
      }
    }
  };
  // displacement, half size: smooth, so the browser's scaling loses nothing
  const dw = Math.max(1, Math.ceil(w / 2)), dh = Math.max(1, Math.ceil(h / 2));
  const dc = document.createElement('canvas');
  dc.width = dw;
  dc.height = dh;
  const dg = dc.getContext('2d')!;
  const di = dg.createImageData(dw, dh);
  di.data.fill(128);
  for (let o = 3; o < di.data.length; o += 4) di.data[o] = 255;
  rim(dw, dh, w / dw, (i, j) => {
    {
      const x = (i + 0.5) * (w / dw) - bx, y = (j + 0.5) * (h / dh) - by;
      const d = sdBox(x, y, bx, by, R);
      const e = Math.max(-d, 0);
      let ox = 0, oy = 0;
      if (e < W) {
        const [nx, ny] = grad(x, y);
        const b = k * W * 0.55 * slope(e / W);
        ox = -nx * b;
        oy = -ny * b;
      }
      const o = (j * dw + i) * 4;
      di.data[o] = Math.round(128 + (ox / maxD) * 127);
      di.data[o + 1] = Math.round(128 + (oy / maxD) * 127);
    }
  });
  dg.putImageData(di, 0, 0);
  cpu += performance.now() - t0;
  // encoded off the main thread (toBlob), shown through a blob: address
  const blob = await new Promise<Blob | null>((res) => dc.toBlob(res, 'image/png'));
  const out = { disp: blob ? URL.createObjectURL(blob) : dc.toDataURL('image/png'), maxD };
  MAPS.set(key, out);
  if (MAPS.size > 48) {
    const first = MAPS.keys().next().value!;
    const gone = MAPS.get(first)!.disp;
    MAPS.delete(first);
    // a lens on screen may still use it (same size, or a rebuild on a mode change): only freed when nothing points at it
    if (gone.startsWith('blob:') && !document.querySelector(`feImage[href="${gone}"]`)) URL.revokeObjectURL(gone);
  }
  return out;
}

/** The filter of one card: blur, the bend per colour channel, a little more colour. */
function filterMarkup(id: string, w: number, h: number, m: LensMaps, p: LiquidParams): string {
  const sigma = (p.blur * 0.5).toFixed(2);
  const S = 2 * m.maxD;
  const k = Math.min(0.45, (p.disp / 100) * 0.11);
  const src = p.blur > 0 ? 'b' : 'SourceGraphic';
  const img = (href: string, result: string) => `<feImage href="${href}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" color-interpolation-filters="sRGB" result="${result}"/>`;
  const shift = (scale: number, result: string) =>
    `<feDisplacementMap in="${src}" in2="map" scale="${scale.toFixed(2)}" xChannelSelector="R" yChannelSelector="G" color-interpolation-filters="sRGB" result="${result}"/>`;
  const only = (c: number, inn: string, result: string) => {
    const v = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0];
    v[c * 6] = 1;
    return `<feColorMatrix in="${inn}" type="matrix" values="${v.join(' ')}" result="${result}"/>`;
  };
  const add = (a: string, b: string, result: string) => `<feComposite in="${a}" in2="${b}" operator="arithmetic" k1="0" k2="1" k3="1" k4="0" result="${result}"/>`;
  const parts = [
    p.blur > 0 ? `<feGaussianBlur in="SourceGraphic" stdDeviation="${sigma}" edgeMode="duplicate" result="b"/>` : '',
    img(m.disp, 'map'),
  ];
  if (k > 0.001) {
    parts.push(shift(S * (1 - k), 'dr'), only(0, 'dr', 'cr'), shift(S, 'dg'), only(1, 'dg', 'cg'), shift(S * (1 + k), 'db'), only(2, 'db', 'cb'));
    parts.push(add('cr', 'cg', 'rg'), add('rg', 'cb', 'bent'));
  } else parts.push(shift(S, 'bent'));
  parts.push(`<feColorMatrix in="bent" type="saturate" values="1.25" result="sat"/>`);
  return `<filter id="${id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB">${parts.join('')}</filter>`;
}

interface Lens { id: string; key: string; node: SVGFilterElement; w: number; h: number; maps: LensMaps }

export interface LiquidOptions {
  /** the glass surfaces (default: Marco's Modern materials) */
  selector?: string;
  /** only those whose CSS blurs (Marco) or every match (the lab page) */
  classify?: boolean;
  /** skip the checks and use this version */
  force?: LiquidMode | null;
  /** how long the frame rate is measured once the glass is on (ms) */
  checkMs?: number;
  /** the frame rate it must keep (tests set it out of reach to see the steps down) */
  minFps?: number;
}

export class LiquidGlass {
  stats: LiquidStats = { mode: 'full', why: 'ok', fps: null, surfaces: 0, maps: 0, mapMs: 0 };
  private svg: SVGSVGElement | null = null;
  private lenses = new Map<HTMLElement, Lens>();
  private mo: MutationObserver | null = null;
  private ro: ResizeObserver | null = null;
  private pending = 0;
  private n = 0;
  private selector: string;
  private classify: boolean;
  private checkRaf = 0;
  private checked = false;
  /** cards whose maps are being made, with the size they are made for */
  private making = new Map<HTMLElement, string>();
  private style: HTMLStyleElement | null = null;

  constructor(private root: HTMLElement, public params: LiquidParams, private opts: LiquidOptions = {}) {
    this.selector = opts.selector ?? LIQUID_SELECTOR;
    this.classify = opts.classify ?? true;
  }

  get mode(): LiquidMode {
    return this.stats.mode;
  }

  start(): void {
    const html = document.documentElement;
    const forced = this.opts.force ?? null;
    if (forced) this.setMode(forced, 'forced');
    else if (!svgBackdropSupported()) this.setMode('lite', 'unsupported');
    else this.setMode('full', 'ok');
    html.classList.add('liquid-on');
    this.style = document.createElement('style');
    this.style.textContent = LIQUID_CSS;
    document.head.appendChild(this.style);
    html.style.setProperty('--lq-hl', String(this.params.hl / 100));
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('width', '0');
    this.svg.setAttribute('height', '0');
    this.svg.setAttribute('aria-hidden', 'true');
    this.svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none';
    this.svg.appendChild(document.createElementNS(NS, 'defs'));
    document.body.appendChild(this.svg);
    this.mo = new MutationObserver(() => this.soon());
    this.mo.observe(this.root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class', 'hidden'] });
    this.ro = new ResizeObserver(() => this.soon());
    this.checked = !!forced;
    this.sync();
  }

  stop(): void {
    this.mo?.disconnect();
    this.ro?.disconnect();
    this.mo = this.ro = null;
    if (this.pending) cancelAnimationFrame(this.pending);
    if (this.checkRaf) cancelAnimationFrame(this.checkRaf);
    this.pending = this.checkRaf = 0;
    this.making.clear();
    for (const el of this.lenses.keys()) this.release(el);
    for (const el of Array.from(this.root.querySelectorAll<HTMLElement>(`.${TAG}`))) el.classList.remove(TAG);
    this.lenses.clear();
    this.svg?.remove();
    this.svg = null;
    this.style?.remove();
    this.style = null;
    const html = document.documentElement;
    html.classList.remove('liquid-on', 'lq-lite');
    html.style.removeProperty('--lq-hl');
  }

  /**
   * Ask every card again whether its CSS blurs (the config changed: no photo, lite, light theme...). Their own blur
   * is read with the liquid one taken off for that moment; the cards that still blur keep their lens.
   */
  reclassify(): void {
    const tagged = Array.from(this.lenses.keys());
    for (const el of tagged) {
      this.unset(el);
      el.classList.remove(TAG);
    }
    const keep = new Set(Array.from(this.root.querySelectorAll<HTMLElement>(this.selector)).filter((el) => !this.classify || blurs(el)));
    for (const el of tagged) {
      const l = this.lenses.get(el)!;
      if (!keep.has(el)) {
        this.release(el);
        this.lenses.delete(el);
        continue;
      }
      el.classList.add(TAG);
      if (this.stats.mode !== 'lite') this.set(el, l.id);
    }
    this.sync();
  }

  private setMode(m: LiquidMode, why: string): void {
    const was = this.stats.mode;
    this.stats.mode = m;
    this.stats.why = why;
    document.documentElement.classList.toggle('lq-lite', m === 'lite');
    if (m === 'lite') for (const el of this.lenses.keys()) this.unset(el);
    else {
      for (const [el, l] of this.lenses) {
        if ((was === 'plain') !== (m === 'plain')) this.build(el, l);
        this.set(el, l.id);
      }
    }
  }

  /** The params the filters are made with in this mode. */
  private get drawn(): LiquidParams {
    return this.stats.mode === 'plain' ? { ...this.params, disp: 0 } : this.params;
  }

  /** (Re)write the filter of one card from its maps. */
  private build(el: HTMLElement, l: Lens): void {
    const holder = document.createElementNS(NS, 'svg');
    holder.innerHTML = filterMarkup(l.id, l.w, l.h, l.maps, this.drawn);
    const node = holder.firstElementChild as SVGFilterElement;
    l.node.replaceWith(node);
    l.node = node;
    // a new filter under the same id: the browser keeps the old one until the property is set again
    this.unset(el);
  }

  private soon(): void {
    if (this.pending) return;
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.sync();
    });
  }

  private set(el: HTMLElement, id: string): void {
    const v = `url(#${id})`;
    if (el.style.getPropertyValue('backdrop-filter') !== v) {
      el.style.setProperty('backdrop-filter', v);
      el.style.setProperty('-webkit-backdrop-filter', v);
    }
  }

  private unset(el: HTMLElement): void {
    el.style.removeProperty('backdrop-filter');
    el.style.removeProperty('-webkit-backdrop-filter');
  }

  private release(el: HTMLElement): void {
    this.unset(el);
    this.ro?.unobserve(el);
    this.lenses.get(el)?.node.remove();
  }

  /** Find the cards, give new ones a lens, make the maps again for those whose size changed. */
  private sync(): void {
    const cands = Array.from(this.root.querySelectorAll<HTMLElement>(this.selector));
    const set = new Set(cands);
    for (const el of Array.from(this.lenses.keys())) {
      if (!set.has(el) || !el.isConnected) {
        this.release(el);
        el.classList.remove(TAG);
        this.lenses.delete(el);
      }
    }
    for (const el of cands) {
      if (!el.classList.contains(TAG)) {
        if (this.classify && !blurs(el)) continue;
        el.classList.add(TAG);
        this.ro?.observe(el);
      }
      const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight);
      if (w < 4 || h < 4) continue;
      const cs = getComputedStyle(el);
      const r = this.params.rad !== null
        ? [this.params.rad, this.params.rad, this.params.rad, this.params.rad]
        : [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius].map((v) => radius(v, w, h));
      const p = this.params;
      const key = `${w}x${h}|${r.map((v) => Math.round(v)).join(',')}|${p.refr},${p.disp},${p.blur},${p.hl}`;
      const old = this.lenses.get(el);
      if (old?.key === key || this.making.get(el) === key) continue;
      this.making.set(el, key);
      void lensMaps(w, h, r, p).then((maps) => {
        this.stats.mapMs = Math.round(lensMapsMs());
        // still the card's size, and still on: put the lens in
        if (this.making.get(el) !== key || !this.svg) return;
        this.making.delete(el);
        if (!el.isConnected || !el.classList.contains(TAG)) return;
        this.stats.maps++;
        this.place(el, key, w, h, maps);
      });
    }
    this.stats.surfaces = this.lenses.size;
  }

  private place(el: HTMLElement, key: string, w: number, h: number, maps: LensMaps): void {
    {
      const old = this.lenses.get(el);
      const id = old?.id ?? `lq-${++this.n}`;
      const holder = document.createElementNS(NS, 'svg');
      holder.innerHTML = filterMarkup(id, w, h, maps, this.drawn);
      const node = holder.firstElementChild as SVGFilterElement;
      if (old) {
        old.node.replaceWith(node);
        // a new filter under the same id: the browser keeps the old one until the property is set again
        this.unset(el);
      } else this.svg?.firstElementChild?.appendChild(node);
      this.lenses.set(el, { id, key, node, w, h, maps });
      this.stats.surfaces = this.lenses.size;
      if (this.stats.mode !== 'lite') this.set(el, id);
    }
    if (!this.checked && this.lenses.size && this.stats.mode !== 'lite') {
      this.checked = true;
      this.check();
    }
  }

  /** Measure the frame rate with the glass on; too slow, the lens without colour fringes, then the light version. */
  private check(): void {
    const ms = this.opts.checkMs ?? 3000;
    let first = 0, last = 0, frames = 0;
    const tick = (t: number) => {
      if (!first) first = t;
      // the first half second is the page settling (maps, fonts, the photo's fade)
      if (t - first > 500) {
        frames++;
        if (!last) last = t;
      }
      if (t - first < ms + 500) {
        this.checkRaf = requestAnimationFrame(tick);
        return;
      }
      this.checkRaf = 0;
      const fps = frames > 1 ? ((frames - 1) * 1000) / (t - last) : 0;
      this.stats.fps = Math.round(fps * 10) / 10;
      if (!this.lenses.size || fps >= (this.opts.minFps ?? MIN_FPS)) return;
      if (this.stats.mode === 'full' && this.params.disp > 0) {
        this.setMode('plain', 'slow');
        this.check();
      } else this.setMode('lite', 'slow');
    };
    this.checkRaf = requestAnimationFrame(tick);
  }
}
