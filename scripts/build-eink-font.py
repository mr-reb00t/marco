#!/usr/bin/env python3
"""Builds server/eink/font.json: the letters of the e-ink image as outlines (server/eink/). The server draws text as
paths, so the image looks the same on a machine with no fonts installed, and the layout can measure text exactly.

    python3 -m venv /tmp/v && /tmp/v/bin/pip install fonttools brotli uharfbuzz
    npm pack @fontsource-variable/noto-emoji && tar xzf fontsource-variable-noto-emoji-*.tgz -C /tmp
    /tmp/v/bin/python scripts/build-eink-font.py /tmp/package/files/noto-emoji-emoji-wght-normal.woff2

Fonts: Inter (from node_modules/@fontsource-variable/inter) and Noto Emoji, the monochrome one; both SIL Open Font
License 1.1 (THIRD_PARTY_NOTICES.md). Faces: `text` (medium), `bold`, `display` (bold, drawn for large sizes) and
`emoji` (the emoji of web/shared/emojiFont.json: what the admin offers and the icon rules use).
"""
import io, json, os, sys, unicodedata
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
import uharfbuzz as hb

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
INTER = os.path.join(ROOT, 'node_modules/@fontsource-variable/inter/files/inter-%s-opsz-normal.woff2')
UPEM = 1000
SUBSETS = ['latin', 'latin-ext', 'greek', 'cyrillic']
KERNED = [c for c in 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789.,:-–\'’/°']


def wanted(cp):
    if 0x20 <= cp <= 0x17F or 0x218 <= cp <= 0x21B: return cp not in (0x7F, 0xAD) and not 0x80 <= cp < 0xA0
    if 0x370 <= cp <= 0x3FF or 0x400 <= cp <= 0x45F or cp in (0x490, 0x491, 0x1E9E): return True
    return cp in (0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D, 0x201E, 0x2022, 0x2026, 0x2039, 0x203A, 0x20AC, 0x2116, 0x2190, 0x2191, 0x2192, 0x2193, 0x2212)


def outline(font, name):
    k = UPEM / font['head'].unitsPerEm
    gs = font.getGlyphSet()
    pen = SVGPathPen(gs, ntos=lambda v: str(int(round(v))))
    gs[name].draw(TransformPen(pen, (k, 0, 0, -k, 0, 0)))
    return [int(round(gs[name].width * k)), pen.getCommands()]


def inter(axes, subsets=SUBSETS):
    glyphs, kern, metrics = {}, {}, None
    for sub in subsets:
        font = instantiateVariableFont(TTFont(INTER % sub), axes)
        k = UPEM / font['head'].unitsPerEm
        for cp, name in font.getBestCmap().items():
            if wanted(cp) and chr(cp) not in glyphs: glyphs[chr(cp)] = outline(font, name)
        if sub == 'latin':
            metrics = {'cap': round(font['OS/2'].sCapHeight * k), 'x': round(font['OS/2'].sxHeight * k)}
            buf = io.BytesIO()
            font.flavor = None
            font.save(buf)
            hf = hb.Font(hb.Face(buf.getvalue()))

            def width(s):
                b = hb.Buffer(); b.add_str(s); b.guess_segment_properties()
                hb.shape(hf, b, {'kern': True, 'calt': False, 'liga': False})
                return sum(p.x_advance for p in b.glyph_positions)
            one = {c: width(c) for c in KERNED}
            for a in KERNED:
                for b in KERNED:
                    d = round((width(a + b) - one[a] - one[b]) * k)
                    if abs(d) >= 6: kern[a + b] = d
    return {**metrics, 'glyphs': dict(sorted(glyphs.items())), 'kern': kern}


def emoji(path):
    font = instantiateVariableFont(TTFont(path), {'wght': 500})
    cmap = font.getBestCmap()
    listed = json.load(open(os.path.join(ROOT, 'web/shared/emojiFont.json'), encoding='utf8'))['emoji']
    out, missing = {}, []
    for e in listed:
        # one code point each: what is made of several (families, flags) falls back to its first one, or is left out
        ch = e.replace('\ufe0f', '')[0]
        if ord(ch) < 0x203C: continue
        if ord(ch) in cmap: out[ch] = outline(font, cmap[ord(ch)])
        else: missing.append(e)
    if missing: print('not in the font:', ' '.join(missing))
    return {'glyphs': dict(sorted(out.items()))}


faces = {
    'text': inter({'wght': 500, 'opsz': 14}), 'bold': inter({'wght': 700, 'opsz': 14}),
    # only Marco's own words are this large: the day, the month, the temperature
    'display': inter({'wght': 700, 'opsz': 32}, ['latin', 'latin-ext']),
    'emoji': emoji(sys.argv[1]),
}
dest = os.path.join(ROOT, 'server/eink/font.json')
with open(dest, 'w', encoding='utf8') as f:
    json.dump({'upem': UPEM, 'faces': faces}, f, ensure_ascii=False, separators=(',', ':'))
    f.write('\n')
print(dest, os.path.getsize(dest) // 1024, 'KB', {k: len(v['glyphs']) for k, v in faces.items()})
