// The icons of the e-ink image, drawn for one colour: lines on a 24×24 box, thick enough to stay whole on a panel with
// no greys. `fill` parts are solid.
const cloud = (dy = 0) => `<path d="M7.2 ${17.5 + dy}h9.6a3.7 3.7 0 0 0 .5-7.36A5.6 5.6 0 0 0 6.5 ${9.9 + dy} 3.85 3.85 0 0 0 7.2 ${17.5 + dy}z"/>`;
const lines = (...l) => l.map(([x1, y1, x2, y2]) => `<path d="M${x1} ${y1}L${x2} ${y2}"/>`).join('');
const dots = (...l) => l.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.15" fill="#000" stroke="none"/>`).join('');
const rays = (cx, cy, r1, r2, from = 0, to = 8) => Array.from({ length: to - from }, (_, i) => {
  const a = ((i + from) * Math.PI) / 4;
  const p = (r) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
  return `<path d="M${p(r1)}L${p(r2)}"/>`;
}).join('');
const cloudUp = cloud(-3.4);
/** A cloud in front of something: the paper covers what is behind it. */
const front = (c) => c.replace('<path ', '<path fill="#fff" ');

export const ICONS = {
  sun: `<circle cx="12" cy="12" r="4.4"/>${rays(12, 12, 7.2, 9.8)}`,
  moon: '<path d="M19.6 14.4A8.2 8.2 0 0 1 9.6 4.4a8.2 8.2 0 1 0 10 10z"/>',
  partly: `<circle cx="15.4" cy="8.2" r="3.5"/>${rays(15.4, 8.2, 5.6, 7.4, 4, 9)}${front(cloud(2.4))}`,
  partlyNight: `<path d="M21 9.6A5.6 5.6 0 0 1 14.4 3a5.6 5.6 0 1 0 6.6 6.600z"/>${front(cloud(2.4))}`,
  cloud: cloud(0.8),
  fog: `${cloudUp}${lines([5, 17.8, 19, 17.8], [7.5, 21, 16.5, 21])}`,
  drizzle: `${cloudUp}${lines([9.2, 17.4, 8.4, 19.4], [15, 17.4, 14.2, 19.4])}`,
  rain: `${cloudUp}${lines([8, 17.2, 6.7, 20.8], [12.3, 17.2, 11, 20.8], [16.6, 17.2, 15.3, 20.8])}`,
  sleet: `${cloudUp}${lines([8.4, 17.2, 7.1, 20.8], [16.6, 17.2, 15.3, 20.8])}${dots([12, 19.2])}`,
  snow: `${cloudUp}${dots([8, 18], [12, 20.6], [16, 18], [8, 22], [16, 22])}`,
  storm: `${cloudUp}<path d="M12.8 12.600l-2.9 4.600h3.700l-2 4.4"/>`,
  drop: '<path fill="#000" d="M12 4.500c3 3.6 4.7 6.2 4.7 8.600a4.7 4.7 0 0 1-9.4 0c0-2.4 1.7-5 4.7-8.600z"/>',
  cake: `<path d="M4 20.500h16v-7.300a1.7 1.7 0 0 0-1.7-1.700H5.700A1.7 1.7 0 0 0 4 13.200z"/><path d="M4 16.300c1.3 1.2 2.7 1.2 4 0s2.7-1.2 4 0 2.7 1.2 4 0 2.7-1.2 4 0"/>${lines([8, 11, 8, 8], [12, 11, 12, 8], [16, 11, 16, 8])}${dots([8, 5.2], [12, 5.2], [16, 5.2])}`,
  flag: `<path fill="#000" d="M6 4.5h11.500l-3 4 3 4H6z"/>${lines([6, 4, 6, 20.5])}`,
  lock: '<rect x="5.5" y="10.8" width="13" height="9.2" rx="1.8" fill="#000"/><path d="M8.3 10.600V8a3.7 3.7 0 0 1 7.4 0v2.6"/>',
};

/** SVG of an icon in a `size` px box at (x, y). */
export function iconSvg(name, x, y, size) {
  const k = size / 24;
  // never thinner than a pixel and a half: a thinner line breaks up in black and white
  const sw = Math.max(1.8, 1.6 / k);
  return `<g transform="translate(${x} ${y}) scale(${k.toFixed(4)})" fill="none" stroke="#000" stroke-width="${sw.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</g>`;
}
