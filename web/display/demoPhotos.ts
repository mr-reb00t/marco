// Drawn landscapes for the demo (?demo=1&photo=drawn: the sea and the hills; &photo=hills: these alone; &photo=moving: they move like a Live Photo). The pictures of
// "What's new" in the admin use them, so nothing is asked to the internet and no photo is in the package. Its own
// chunk. A photo that moves needs &transition=fade: WebGL draws a photo once.
import type { PhotosResponse } from '../shared/types';

const svg = (defs: string, body: string, css: string) =>
  `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" preserveAspectRatio="xMidYMid slice"><defs>${defs}</defs><style>${css}@media (prefers-reduced-motion: reduce){*{animation:none!important}}</style>${body}</svg>`)}`;
const sky = (id: string, ...stops: [number, string][]) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(([at, c]) => `<stop offset="${at}" stop-color="${c}"/>`).join('')}</linearGradient>`;
/** A swell from edge to edge and past them (it slides by one wave of `len`), down to the foot of the picture. */
const swell = (y: number, len: number, h: number) =>
  `M${-len} ${y} ${Array.from({ length: Math.ceil(1920 / len) + 2 }, () => `q${len / 4} ${-h} ${len / 2} 0 t${len / 2} 0`).join(' ')} V1080 H${-len} Z`;

/** The sea at the end of the day, with a sailing boat. */
const sea = (css: string) => svg(
  sky('a', [0, '#2b2d6b'], [0.45, '#b4567f'], [0.62, '#ff9a62'], [0.68, '#ffd08a']) + sky('b', [0, '#e98a6a'], [0.25, '#8a5688'], [1, '#232a5c']),
  `<rect width="1920" height="1080" fill="url(#a)"/><circle cx="1240" cy="650" r="120" fill="#ffe9b8"/><circle cx="1240" cy="650" r="210" fill="#ffe9b8" opacity=".18"/>`
  + `<path d="M0 690 L210 560 L390 650 L560 590 L800 700 Z" fill="#6b3f73"/><rect y="690" width="1920" height="390" fill="url(#b)"/>`
  + `<g fill="#ffe2ac" opacity=".55" class="g"><rect x="1120" y="712" width="240" height="7" rx="3"/><rect x="1165" y="742" width="170" height="7" rx="3"/><rect x="1090" y="776" width="220" height="8" rx="4"/><rect x="1190" y="816" width="150" height="8" rx="4"/></g>`
  + `<g class="b"><path d="M690 806 h250 l-44 58 h-164 z" fill="#fff3e2"/><path d="M806 800 V500 L950 788 Z" fill="#ff5a4e"/><path d="M790 800 V540 L700 788 Z" fill="#fff3e2"/></g>`
  + `<path class="w1" d="${swell(850, 480, 26)}" fill="#3d3a72" opacity=".75"/><path class="w2" d="${swell(930, 640, 34)}" fill="#232a5c"/>`,
  css,
);
/** Green hills in the morning, with a balloon. */
const hills = (css: string) => svg(
  sky('a', [0, '#5aa9e6'], [0.7, '#cfeaf5'], [1, '#fdf3d8']),
  `<rect width="1920" height="1080" fill="url(#a)"/><circle cx="420" cy="300" r="90" fill="#fff6d6"/>`
  + `<g class="c" fill="#fff" opacity=".85"><path d="M1240 270 a60 60 0 0 1 110-34 a80 80 0 0 1 150 24 a46 46 0 0 1 10 92 h-260 a42 42 0 0 1-10-82z"/><path d="M180 520 a40 40 0 0 1 76-22 a56 56 0 0 1 104 18 a32 32 0 0 1 6 64 h-180 a30 30 0 0 1-6-60z"/></g>`
  + `<path d="M0 780 Q300 560 640 730 T1240 690 T1920 760 V1080 H0 Z" fill="#8cc084"/>`
  + `<g class="b"><path d="M1000 250 a150 150 0 0 1 150 150 c0 90-90 150-112 208 h-76 c-22-58-112-118-112-208 a150 150 0 0 1 150-150z" fill="#ff5a4e"/><path d="M1000 250 c-52 40-60 250-26 358 h52 c34-108 26-318-26-358z" fill="#ffd08a"/><path d="M968 612 l12 44 M1032 612 l-12 44" stroke="#7a4b32" stroke-width="5"/><rect x="972" y="654" width="56" height="44" rx="8" fill="#9a6240"/></g>`
  + `<path d="M0 900 Q420 720 900 880 T1920 850 V1080 H0 Z" fill="#4f9d69"/><path d="M0 1010 Q600 880 1180 1000 T1920 960 V1080 H0 Z" fill="#2f7d57"/>`,
  css,
);

export function drawnPhotos(which: string): PhotosResponse {
  const css = (rules: string) => (which === 'moving' ? rules : '');
  const list = [
    sea(css('@keyframes s1{to{transform:translateX(480px)}}@keyframes s2{to{transform:translateX(-640px)}}@keyframes r{0%,100%{transform:rotate(-2.5deg)}50%{transform:translateY(12px) rotate(2.5deg)}}@keyframes o{50%{opacity:.25}}.w1{animation:s1 9s linear infinite}.w2{animation:s2 13s linear infinite;transform:translateX(0)}.b{transform-origin:815px 850px;animation:r 5s ease-in-out infinite}.g{animation:o 3s ease-in-out infinite}')),
    hills(css('@keyframes c{to{transform:translateX(160px)}}@keyframes u{0%,100%{transform:translateY(30px)}50%{transform:translate(20px,-40px)}}.c{animation:c 40s linear infinite alternate}.b{animation:u 12s ease-in-out infinite}')),
  ];
  return { photos: list.slice(which === 'hills' ? 1 : 0).map((url) => ({ url, author: '', source: 'stock' as const })) };
}
