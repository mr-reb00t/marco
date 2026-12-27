// A small QR reader for the tests: reads a drawn code (the SVG of core/qr.js) the way a phone does, from the format bits
// to the text, with nothing of the encoder: its own tables (ISO/IEC 18004, versions 1 to 12, levels L and M) and the
// Reed-Solomon check of every block, so a wrong table or mask fails here.

// [EC codewords per block, blocks, data codewords, more blocks, data codewords of those]
const BLOCKS = {
  L: [[7, 1, 19], [10, 1, 34], [15, 1, 55], [20, 1, 80], [26, 1, 108], [18, 2, 68], [20, 2, 78], [24, 2, 97], [30, 2, 116], [18, 2, 68, 2, 69], [20, 4, 81], [24, 2, 92, 2, 93]],
  M: [[10, 1, 16], [16, 1, 28], [26, 1, 44], [18, 2, 32], [24, 2, 43], [16, 4, 27], [18, 4, 31], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44], [30, 1, 50, 4, 51], [22, 6, 36, 2, 37]],
};
const ALIGN = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58]];
const MASKS = [
  (r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** Dark modules of a drawn code: its size without the quiet zone, and [y][x]. */
export function modulesOfSvg(svg) {
  const dim = Number(/viewBox="0 0 (\d+) \d+"/.exec(svg)[1]);
  const grid = Array.from({ length: dim }, () => new Array(dim).fill(false));
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) grid[Number(y)][Number(x)] = true;
  const quiet = grid.findIndex((row) => row.some(Boolean));
  if (quiet < 4) throw new Error(`quiet zone of ${quiet}`);
  return grid.slice(quiet, dim - quiet).map((row) => row.slice(quiet, dim - quiet));
}

/** a^i in GF(256), the field of QR codes. */
const EXP = [];
for (let i = 0, x = 1; i < 255; i++) {
  EXP.push(x);
  x <<= 1;
  if (x > 255) x ^= 0x11d;
}
const LOG = new Map(EXP.map((v, i) => [v, i]));
const mul = (a, b) => (a && b ? EXP[(LOG.get(a) + LOG.get(b)) % 255] : 0);

/** The text of a code. Throws when it cannot be read. */
export function decodeQr(m) {
  const size = m.length;
  const version = (size - 17) / 4;
  if (!Number.isInteger(version) || version < 1 || version > 12) throw new Error(`size ${size}`);
  // format: 15 bits beside the top left finder, masked with 0x5412; the first two are the level, the next three the mask
  const at = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  const format = at.reduce((n, [r, c]) => (n << 1) | (m[r][c] ? 1 : 0), 0) ^ 0x5412;
  let rem = format;
  for (let i = 14; i >= 10; i--) if (rem & (1 << i)) rem ^= 0x537 << (i - 10);
  if (rem) throw new Error('bad format bits');
  const level = { 1: 'L', 0: 'M' }[format >> 13];
  const mask = MASKS[(format >> 10) & 7];
  if (!level) throw new Error('level Q or H');

  const taken = Array.from({ length: size }, () => new Array(size).fill(false));
  const fill = (r, c, h, w) => {
    for (let y = r; y < r + h; y++) for (let x = c; x < c + w; x++) if (y >= 0 && x >= 0 && y < size && x < size) taken[y][x] = true;
  };
  fill(0, 0, 9, 9);
  fill(0, size - 8, 9, 8);
  fill(size - 8, 0, 8, 9);
  fill(6, 0, 1, size);
  fill(0, 6, size, 1);
  const al = ALIGN[version - 1];
  for (const r of al) for (const c of al) if (!((r === 6 && (c === 6 || c === size - 7)) || (r === size - 7 && c === 6))) fill(r - 2, c - 2, 5, 5);
  if (version >= 7) {
    fill(0, size - 11, 6, 3);
    fill(size - 11, 0, 3, 6);
  }

  const bits = [];
  let up = true;
  for (let c = size - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const x of [c, c - 1]) if (!taken[r][x]) bits.push(m[r][x] !== mask(r, x) ? 1 : 0);
    }
    up = !up;
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(parseInt(bits.slice(i, i + 8).join(''), 2));

  // the codewords are dealt out to the blocks in turn, first the data, then the correction
  const [ec, n1, d1, n2 = 0, d2 = 0] = BLOCKS[level][version - 1];
  const blocks = [...Array.from({ length: n1 }, () => ({ d: d1, w: [] })), ...Array.from({ length: n2 }, () => ({ d: d2, w: [] }))];
  let k = 0;
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.d) b.w.push(words[k++]);
  for (let i = 0; i < ec; i++) for (const b of blocks) b.w.push(words[k++]);
  for (const b of blocks) for (let i = 0; i < ec; i++) if (b.w.reduce((acc, w) => mul(acc, EXP[i]) ^ w, 0)) throw new Error('a block does not check');

  const data = blocks.flatMap((b) => b.w.slice(0, b.d)).map((w) => w.toString(2).padStart(8, '0')).join('');
  let p = 0;
  const take = (n) => parseInt(data.slice(p, (p += n)), 2);
  const mode = take(4);
  if (mode !== 4) throw new Error(`mode ${mode}`);
  const len = take(version < 10 ? 8 : 16);
  return new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from({ length: len }, () => take(8)));
}
