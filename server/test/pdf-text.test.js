// The PDF reader (core/pdfText.js) on PDFs written here, one per way a letter reaches a family: printed with plain fonts,
// printed with glyph numbers and a ToUnicode map inside object streams, scanned as a JPEG or as plain dots, protected,
// and broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { glyphText, readPdf } from '../core/pdfText.js';
import { readEvents } from '../core/eventText.js';

const inflate = async (b, max) => {
  try { return new Uint8Array(zlib.inflateSync(b, { maxOutputLength: max })); } catch { return new Uint8Array(); }
};
const read = (buf, o = {}) => readPdf(new Uint8Array(buf), { inflate, ...o });
const bin = (s) => Buffer.from(s, 'latin1');

/** `objects`: { number: 'text' or { dict, data } }; `packed`: numbers that go in an object stream. */
function pdf(objects, { packed = [], extra = '' } = {}) {
  const parts = [bin('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')];
  for (const [n, o] of Object.entries(objects)) {
    if (packed.includes(Number(n))) continue;
    if (typeof o === 'string') parts.push(bin(`${n} 0 obj\n${o}\nendobj\n`));
    else parts.push(bin(`${n} 0 obj\n<< ${o.dict} /Length ${o.data.length} >>\nstream\n`), o.data, bin('\nendstream\nendobj\n'));
  }
  if (packed.length) {
    let at = 0;
    const head = packed.map((n) => { const s = `${n} ${at}`; at += objects[n].length + 1; return s; }).join(' ');
    const data = zlib.deflateSync(bin(`${head}\n${packed.map((n) => objects[n]).join(' ')}`));
    parts.push(bin(`90 0 obj\n<< /Type /ObjStm /N ${packed.length} /First ${head.length + 1} /Filter /FlateDecode /Length ${data.length} >>\nstream\n`), data, bin('\nendstream\nendobj\n'));
  }
  parts.push(bin(`trailer\n<< /Root 1 0 R ${extra} >>\nstartxref\n0\n%%EOF`));
  return Buffer.concat(parts);
}
const deflated = (s, dict = '') => ({ dict: `/Filter /FlateDecode ${dict}`, data: zlib.deflateSync(Buffer.isBuffer(s) ? s : bin(s)) });
const TREE = { 1: '<< /Type /Catalog /Pages 2 0 R >>', 2: '<< /Type /Pages /Kids [3 0 R] /Count 1 /Resources << /Font << /F1 5 0 R >> /XObject << /Im 6 0 R >> >> >>', 3: '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>' };
const HELV = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding << /BaseEncoding /WinAnsiEncoding /Differences [1 /lslash /oacute /dieresis /fi] >> >>';

test('a letter with plain fonts: accents, escapes, words spread over pieces, lines and paragraphs', async () => {
  const content = 'BT /F1 12 Tf 60 700 Td (La reuni\\363n de padres) Tj 0 -14 Td [(ser\\341 el mar) 20 (tes) -300 (13 de)] TJ T* 0 -14 Td (octubre a las 17:30 \\(aula 2\\)) Tj 0 -60 Td (<\\001\\002d\\001>) Tj ET BT /F1 12 Tf 400 612 Td (22/10) Tj ET';
  const { text, pages, images } = await read(pdf({ ...TREE, 4: deflated(content), 5: HELV }));
  assert.equal(text, 'La reunión de padres\nserá el martes 13 de\noctubre a las 17:30 (aula 2)\n\n<łódł>   22/10');
  assert.deepEqual([pages, images.length], [1, 0]);
  const [e] = readEvents(text, { today: '2026-10-05', lang: 'es' }).events;
  assert.deepEqual([e.title, e.date, e.startTime], ['Reunión de padres', '2026-10-13', '17:30']);
});

test('glyph numbers with a map, objects packed in a stream, a form inside the page', async () => {
  const map = '/CIDInit /ProcSet findresource begin begincmap 1 begincodespacerange <0000> <FFFF> endcodespacerange 2 beginbfchar <0003> <0020> <0010> <00660069> endbfchar 2 beginbfrange <0024> <003D> <0041> <0044> <005D> <0061> endbfrange 1 beginbfrange <0060> <0061> [<0142> <00F3>] endbfrange endcmap';
  const hex = (s) => [...s].map((c) => (c === ' ' ? 3 : c === 'ł' ? 0x60 : c === 'ó' ? 0x61 : c >= 'a' ? c.charCodeAt(0) - 97 + 0x44 : c.charCodeAt(0) - 65 + 0x24).toString(16).padStart(4, '0')).join('');
  const buf = pdf({
    1: '<< /Type /Catalog /Pages 2 0 R >>', 2: '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', 3: '<< /Type /Page /Parent 2 0 R /Contents [4 0 R] /Resources << /XObject << /Fm 6 0 R >> >> >>',
    4: deflated('q 1 0 0 1 0 100 cm /Fm Do Q'), 5: '<< /Type /Font /Subtype /Type0 /Encoding /Identity-H /DescendantFonts [7 0 R] /ToUnicode 8 0 R >>',
    6: deflated(`BT /F2 11 Tf 1 0 0 1 50 600 Tm <${hex('Zebranie rodziców klasy w szkole').replace(/NaN/g, '')}> Tj 0 -13 Td <0010${hex('nal')}> Tj ET`, '/Type /XObject /Subtype /Form /BBox [0 0 600 800] /Resources << /Font << /F2 5 0 R >> >>'),
    7: '<< /Type /Font /Subtype /CIDFontType2 /DW 600 /W [3 [280] 36 61 650] >>', 8: deflated(map),
  }, { packed: [2, 3, 5, 7] });
  assert.equal((await read(buf)).text, 'Zebranie rodziców klasy w szkole\nfinal');
});

test('scans: the JPEG as it is, dots in colour and in black and white, and what cannot be opened is counted', async () => {
  const page = (dict, data) => pdf({ ...TREE, 4: deflated('q 600 0 0 800 0 0 cm /Im Do Q'), 5: HELV, 6: { dict: `/Type /XObject /Subtype /Image ${dict}`, data } });
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(500, 7)]);
  const a = await read(page('/Width 1000 /Height 1400 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode', jpeg));
  assert.equal(a.text, '');
  assert.deepEqual([a.images.length, a.images[0].kind, Buffer.compare(Buffer.from(a.images[0].bytes), jpeg)], [1, 'jpeg', 0]);
  // PNG "up" rows: every row says what changes from the one above
  const rows = Buffer.alloc(300 * (1 + 900));
  for (let y = 0; y < 300; y++) { rows[y * 901] = 2; rows.fill(y ? 0 : 200, y * 901 + 1, (y + 1) * 901); }
  const b = await read(page('/Width 300 /Height 300 /ColorSpace [/ICCBased 8 0 R] /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /Columns 300 >>', zlib.deflateSync(rows)));
  assert.equal(b.unread, 1, 'a colour space it does not find is not guessed');
  const c = await read(page('/Width 300 /Height 300 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /DecodeParms << /Predictor 15 /Colors 3 /Columns 300 >>', zlib.deflateSync(rows)));
  assert.deepEqual([c.images[0].kind, c.images[0].channels, c.images[0].bytes.length, c.images[0].bytes.at(-1)], ['raw', 3, 270_000, 200]);
  const d = await read(page('/Width 304 /Height 300 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode', zlib.deflateSync(Buffer.alloc(38 * 300, 0b10101010))));
  assert.deepEqual([...d.images[0].bytes.slice(0, 3)], [255, 0, 255]);
  const fax = await read(page('/Width 1700 /Height 2200 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode', Buffer.alloc(100)));
  assert.deepEqual([fax.images.length, fax.unread, fax.text], [0, 1, '']);
});

test('protected, not a PDF, broken, and a hostile one end with a reason', async () => {
  const code = async (b, o) => { try { await read(b, o); return 'ok'; } catch (e) { return e.code; } };
  assert.equal(await code(pdf({ ...TREE, 4: deflated('BT ET'), 5: HELV, 9: '<< /Filter /Standard >>' }, { extra: '/Encrypt 9 0 R' })), 'locked');
  assert.equal(await code(Buffer.from('<html>')), 'not_pdf');
  assert.equal(await code(Buffer.from('%PDF-1.4\nnothing here')), 'broken');
  // pages that contain themselves, a length that lies, a reference to nowhere, a form that draws itself
  const loop = pdf({
    1: '<< /Type /Catalog /Pages 2 0 R >>', 2: '<< /Type /Pages /Kids [2 0 R 3 0 R] >>', 3: '<< /Type /Page /Parent 2 0 R /Contents 4 0 R /Resources << /Font 77 0 R /XObject << /Fm 6 0 R >> >> >>',
    4: deflated('/Fm Do'), 6: deflated('/Fm Do /Fm Do', '/Subtype /Form /Resources << /XObject << /Fm 6 0 R >> >>'),
  });
  assert.equal(await code(loop), 'ok');
  const t = performance.now();
  await code(Buffer.from(`%PDF-1.4\n1 0 obj ${'['.repeat(100_000)}\n${'<<'.repeat(100_000)} trailer << /Root 1 0 R >>`));
  assert.ok(performance.now() - t < 3000);
  // only the first pages are read, and it says so
  const many = pdf({ 1: '<< /Type /Catalog /Pages 2 0 R >>', 2: `<< /Type /Pages /Kids [${'3 0 R '.repeat(1)}${Array.from({ length: 12 }, (_, i) => `${20 + i} 0 R`).join(' ')}] >>`, 3: '<< /Type /Page >>', ...Object.fromEntries(Array.from({ length: 12 }, (_, i) => [20 + i, '<< /Type /Page >>'])) });
  const r = await read(many, { maxPages: 3 });
  assert.deepEqual([r.pages, r.read, r.unread], [13, 3, 3]);
});

test('a small file that unpacks without end is given up: many object streams, one content or form over and over, pictures', async () => {
  let total = 0;
  const go = async (buf) => {
    total = 0;
    try {
      return await readPdf(new Uint8Array(buf), { inflate: async (b, max) => { const r = await inflate(b, max); total += r.length; return r; } });
    } catch (e) { return e.code; }
  };
  const MB = 1024 * 1024;
  const blank = (n, dict = '') => deflated(Buffer.alloc(n * MB, ' '), dict);
  const heavy = blank(7);
  const files = {
    objects: pdf({ ...TREE, 5: HELV, ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => [100 + i, { ...heavy, dict: `/Type /ObjStm /N 0 /First 0 ${heavy.dict}` }])) }),
    contents: pdf({ ...TREE, 3: `<< /Type /Page /Parent 2 0 R /Contents [${'4 0 R '.repeat(40)}] >>`, 4: heavy, 5: HELV }),
    forms: pdf({ ...TREE, 4: deflated('/Im Do '.repeat(40)), 5: HELV, 6: { ...heavy, dict: `/Subtype /Form ${heavy.dict}` } }),
  };
  for (const [name, f] of Object.entries(files)) {
    assert.ok(f.length < MB, name);
    assert.equal(await go(f), 'broken', name);
    assert.ok(total <= 72 * MB, `${name}: ${total}`);
  }
  // pages of the same big picture: the first ones are read, the rest are counted as not read
  const kids = Array.from({ length: 8 }, (_, i) => 20 + i);
  const r = await go(pdf({
    ...TREE, 2: TREE[2].replace('[3 0 R]', `[${kids.map((k) => `${k} 0 R`).join(' ')}]`), 4: deflated('q 600 0 0 800 0 0 cm /Im Do Q'), 5: HELV,
    6: deflated(Buffer.alloc(39 * MB), `/Subtype /Image /Width ${3 * 1024} /Height ${13 * 1024 / 3 | 0} /ColorSpace /DeviceRGB /BitsPerComponent 8`),
    ...Object.fromEntries(kids.map((k) => [k, '<< /Type /Page /Parent 2 0 R /Contents 4 0 R >>'])),
  }));
  assert.deepEqual([r.images.length, r.unread], [6, 2]);
  assert.ok(total <= 288 * MB);
});

test('names of letters', () => {
  assert.deepEqual(['a', 'ntilde', 'Aring', 'ccedilla', 'lslash', 'uni0105', 'u1F600', 'fi', 'zcaron.alt', 'nothing'].map(glyphText), ['a', 'ñ', 'Å', 'ç', 'ł', 'ą', '😀', 'fi', 'ž', '']);
});
