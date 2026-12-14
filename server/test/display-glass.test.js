// Glass options of the Modern display style (screen.glass): validation, defaults and the CSS values they produce.
// The web/shared/glass.ts checks load TypeScript through Node's type stripping (skipped before Node 22.18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { validateConfig } from '../core/validate.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { displayConfig } from '../core/screens.js';
import { LIQUID_GLASS_DEFAULTS, exportCanvasFile, defaultCanvas, glassUntouched, normalizeGlassJs, startCanvasGlass } from '../core/canvasCore.js';

let glass = null;
try {
  glass = await import('../../web/shared/glass.ts');
} catch {
  glass = null;
}
const ts = { skip: glass ? false : 'TypeScript imports need Node ≥ 22.18' };

const LIQUID = { enabled: false, mode: 'auto', refraction: 91, dispersion: 128, blur: 5, highlight: 100, radius: 30 };
const DEFAULTS = { appearance: 'auto', opacity: 0.5, blur: 18, tint: 'dark', edge: true, liquid: LIQUID };

test('new screens get the default glass, and so does a config saved before it existed', () => {
  const fresh = validateConfig(defaultConfig());
  assert.equal(fresh.ok, true);
  assert.deepEqual(fresh.value.screens[0].screen.glass, DEFAULTS);
  const c = defaultConfig();
  delete c.screens[0].screen.glass;
  const old = validateConfig(c);
  assert.equal(old.ok, true);
  assert.deepEqual(old.value.screens[0].screen.glass, DEFAULTS);
});

test('glass settings are kept per screen and reach the display config', () => {
  const c = defaultConfig();
  c.screens[0].screen.style = 'modern';
  c.screens[0].screen.glass = { appearance: 'clear', opacity: 0.2, blur: 6, tint: 'photo', edge: false };
  const { ok, errors, value } = validateConfig(c);
  assert.equal(ok, true, JSON.stringify(errors));
  assert.deepEqual(displayConfig(value, value.screens[0]).screen.glass, { appearance: 'clear', opacity: 0.2, blur: 6, tint: 'photo', edge: false, liquid: LIQUID });
});

test('a partial glass object keeps the defaults for the rest', () => {
  const c = defaultConfig();
  c.screens[0].screen.glass = { tint: 'light' };
  const { ok, value } = validateConfig(c);
  assert.equal(ok, true);
  assert.deepEqual(value.screens[0].screen.glass, { ...DEFAULTS, tint: 'light' });
});

test('invalid glass values are rejected with a path and fall back to the default', () => {
  const cases = [
    ['appearance', 'liquid'],
    ['opacity', 1.5],
    ['opacity', -0.1],
    ['opacity', 'solid'],
    ['blur', 41],
    ['blur', -1],
    ['tint', 'blue'],
    ['edge', 'yes'],
  ];
  for (const [k, bad] of cases) {
    const c = defaultConfig();
    c.screens[0].screen.glass = { [k]: bad };
    const { ok, errors, value } = validateConfig(c);
    assert.equal(ok, false, `accepted ${k}=${JSON.stringify(bad)}`);
    assert.ok(errors.some((e) => e.path === `screens[0].screen.glass.${k}`), JSON.stringify(errors));
    assert.equal(value.screens[0].screen.glass[k], DEFAULTS[k]);
  }
  const c = defaultConfig();
  c.screens[0].screen.glass = 'clear';
  const { ok, errors } = validateConfig(c);
  assert.equal(ok, false);
  assert.ok(errors.some((e) => e.path === 'screens[0].screen.glass'));
});

test('the display defaults match the server defaults', ts, () => {
  assert.deepEqual(glass.GLASS_DEFAULTS, DEFAULTS);
  assert.deepEqual(glass.normalizeGlass(undefined), DEFAULTS);
  assert.deepEqual(glass.normalizeGlass({ opacity: 9, blur: -3, tint: 'x', appearance: 'y', edge: 0 }), { ...DEFAULTS, opacity: 1, blur: 0, edge: true });
});

// ---- Liquid glass (screen.glass.liquid): off by default, nothing changes until the owner turns it on ----

test('liquid glass: off by default, on new screens and on a config saved before it existed', () => {
  assert.deepEqual(defaultScreenProfile().screen.glass.liquid, LIQUID);
  assert.deepEqual({ ...LIQUID_GLASS_DEFAULTS }, LIQUID);
  const c = defaultConfig();
  delete c.screens[0].screen.glass.liquid;
  const { ok, value } = validateConfig(c);
  assert.equal(ok, true);
  assert.equal(value.screens[0].screen.glass.liquid.enabled, false);
  assert.deepEqual(value.screens[0].screen.glass.liquid, LIQUID);
});

test('liquid glass: kept per screen, a partial object keeps the defaults for the rest', () => {
  const c = defaultConfig();
  c.screens[0].screen.glass = { liquid: { enabled: true, mode: 'plain', refraction: 120, radius: 0 } };
  const { ok, errors, value } = validateConfig(c);
  assert.equal(ok, true, JSON.stringify(errors));
  const want = { ...LIQUID, enabled: true, mode: 'plain', refraction: 120, radius: 0 };
  assert.deepEqual(value.screens[0].screen.glass.liquid, want);
  assert.deepEqual(displayConfig(value, value.screens[0]).screen.glass.liquid, want);
  // whole numbers
  c.screens[0].screen.glass = { liquid: { dispersion: 99.6 } };
  assert.equal(validateConfig(c).value.screens[0].screen.glass.liquid.dispersion, 100);
});

test('liquid glass: values out of range are rejected with a path and fall back to the default', () => {
  const cases = [
    ['enabled', 'yes'], ['mode', 'turbo'],
    ['refraction', 146], ['refraction', -1], ['dispersion', 251], ['dispersion', 'lots'],
    ['blur', 25], ['blur', -1], ['highlight', 201], ['radius', 101], ['radius', -5],
  ];
  for (const [k, bad] of cases) {
    const c = defaultConfig();
    c.screens[0].screen.glass = { liquid: { [k]: bad } };
    const { ok, errors, value } = validateConfig(c);
    assert.equal(ok, false, `accepted ${k}=${JSON.stringify(bad)}`);
    assert.ok(errors.some((e) => e.path === `screens[0].screen.glass.liquid.${k}`), JSON.stringify(errors));
    assert.equal(value.screens[0].screen.glass.liquid[k], LIQUID[k]);
  }
  // the ends of each range are fine
  const c = defaultConfig();
  c.screens[0].screen.glass = { liquid: { refraction: 145, dispersion: 250, blur: 24, highlight: 200, radius: 100 } };
  assert.equal(validateConfig(c).ok, true);
  c.screens[0].screen.glass = { liquid: { refraction: 0, dispersion: 0, blur: 0, highlight: 0, radius: 0 } };
  assert.equal(validateConfig(c).ok, true);
  c.screens[0].screen.glass = { liquid: 'on' };
  const bad = validateConfig(c);
  assert.equal(bad.ok, false);
  assert.ok(bad.errors.some((e) => e.path === 'screens[0].screen.glass.liquid'));
});

test('liquid glass: the display and the server normalizers clamp the same way', ts, () => {
  const raw = { enabled: 1, mode: 'x', refraction: 999, dispersion: -4, blur: 30.2, highlight: '150', radius: 500 };
  const want = { ...LIQUID, refraction: 145, dispersion: 0, blur: 24, highlight: 150, radius: 100 };
  assert.deepEqual(glass.normalizeLiquid(raw), want);
  assert.deepEqual(normalizeGlassJs({ liquid: raw }).liquid, want);
  assert.deepEqual(glass.normalizeGlass({ liquid: { enabled: true, mode: 'lite' } }).liquid, { ...LIQUID, enabled: true, mode: 'lite' });
  // a card's own glass has no liquid glass of its own
  assert.equal('liquid' in normalizeGlassJs({ liquid: { enabled: true } }, true), false);
});

test('liquid glass: not part of an untouched glass; Personalizado keeps it; not in a design file', () => {
  const on = { ...LIQUID, enabled: true };
  assert.equal(glassUntouched({ appearance: 'auto', opacity: 0.5, blur: 18, tint: 'dark', edge: true, liquid: on }), true);
  const s = defaultScreenProfile();
  s.screen.glass.liquid = on;
  assert.equal(startCanvasGlass(s), true);
  assert.equal(s.screen.glass.blur, 5, 'the lighter Personalizado material');
  assert.deepEqual(s.screen.glass.liquid, on, 'the liquid glass stays as it was');
  const file = exportCanvasFile(defaultCanvas(), { glass: { ...DEFAULTS, liquid: on } });
  assert.equal('liquid' in file.glass, false);
  assert.equal(file.glass.blur, 18);
});

test('liquid glass: the admin card has the switch and its settings, every string translated, no em dashes', () => {
  const layout = fs.readFileSync(new URL('../../web/admin/sections/Layout.tsx', import.meta.url), 'utf8');
  for (const s of ["t('Cristal líquido')", "t('Modo')", "t('Completo')", "t('Sin bordes de color')", "t('Ligero')", "t('Refracción')", "t('Dispersión')", "t('Brillo')", "t('Esquinas')"]) assert.ok(layout.includes(s), s);
  // the settings only while it is on
  assert.match(layout, /\{lq\.enabled && \(/);
  const dict = fs.readFileSync(new URL('../../web/admin/i18n-dict-liquid.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(dict, /—/);
  for (const lang of ['i18n-dict.ts', 'i18n-dict-nl.ts', 'i18n-dict-da.ts', 'i18n-dict-pl.ts', 'i18n-dict-de.ts', 'i18n-dict-ca.ts']) {
    assert.match(fs.readFileSync(new URL(`../../web/admin/${lang}`, import.meta.url), 'utf8'), /_LIQUID\b/, lang);
  }
});

test('default glass reproduces the original Modern material exactly', ts, () => {
  for (const tone of [0, 0.3, 0.5, 1]) {
    const v = glass.glassVars(DEFAULTS, { tone, rgb: [80, 80, 80] }, { lite: false, hasPhoto: true }).vars;
    assert.equal(v['--g-rgb'], '22 22 26');
    assert.equal(Number(v['--g-a']), Number(Math.min(0.9, 0.24 + tone * 0.24).toFixed(3)));
    assert.equal(Number(v['--g-a-wx']), Number(Math.min(0.9, 0.18 + tone * 0.2).toFixed(3)));
    assert.equal(v['--g-filter'], 'blur(3.06rem) saturate(1.8)');
    assert.equal(v['--g-sheet-filter'], 'blur(4.00rem) saturate(1.6)');
    assert.equal(v['--g-sheet-a'], '0.460');
  }
  const lite = glass.glassVars(DEFAULTS, { tone: 0.5, rgb: [80, 80, 80] }, { lite: true, hasPhoto: true }).vars;
  assert.equal(lite['--g-rgb'], '28 28 32');
  assert.equal(lite['--g-a'], '0.740');
  assert.equal(lite['--g-filter'], 'none');
  assert.equal(lite['--g-sheet-a'], '0.860');
});

test('appearance, transparency, blur, tint and edge change the material', ts, () => {
  const photo = { tone: 0.5, rgb: [40, 90, 160] };
  const a = (g) => Number(glass.glassVars({ ...DEFAULTS, ...g }, photo, { lite: false, hasPhoto: true }).vars['--g-a']);
  assert.ok(a({ appearance: 'clear' }) < a({}) && a({}) < a({ appearance: 'tinted' }));
  assert.ok(a({ opacity: 0.1 }) < a({}) && a({}) < a({ opacity: 0.9 }));
  assert.equal(glass.glassVars({ ...DEFAULTS, blur: 0 }, photo, { lite: false, hasPhoto: true }).vars['--g-filter'], 'none');
  // auto follows the photo: more solid over a bright, busy photo
  const auto = (tone) => Number(glass.glassVars(DEFAULTS, { ...photo, tone }, { lite: false, hasPhoto: true }).vars['--g-a']);
  assert.ok(auto(0.9) > auto(0.1));
  // tint from the photo: a deep version of its colour (here blue)
  const [r, g, b] = glass.glassVars({ ...DEFAULTS, tint: 'photo' }, photo, { lite: false, hasPhoto: true }).vars['--g-rgb'].split(' ').map(Number);
  assert.ok(b > r && b > g && b < 120, `${r} ${g} ${b}`);
  // light glass turns the text dark; dark glass keeps it white
  assert.equal(glass.glassVars({ ...DEFAULTS, tint: 'light' }, photo, { lite: false, hasPhoto: true }).inkDark, true);
  assert.equal(glass.glassVars(DEFAULTS, photo, { lite: false, hasPhoto: true }).inkDark, false);
  assert.equal(glass.glassVars({ ...DEFAULTS, tint: 'light' }, null, { lite: false, hasPhoto: false }).inkDark, true);
  assert.equal(glass.glassVars({ ...DEFAULTS, tint: 'light', appearance: 'clear' }, photo, { lite: false, hasPhoto: true }).inkDark, false);
  assert.equal(glass.glassVars({ ...DEFAULTS, appearance: 'clear' }, photo, { lite: false, hasPhoto: true }).thin, true);
  assert.equal(glass.glassVars(DEFAULTS, { ...photo, tone: 0 }, { lite: false, hasPhoto: true }).thin, false);
  assert.equal(glass.glassVars({ ...DEFAULTS, edge: false }, photo, { lite: false, hasPhoto: true }).edge, false);
  // no photo: "from the photo" falls back to the dark tint
  assert.equal(glass.glassVars({ ...DEFAULTS, tint: 'photo' }, null, { lite: false, hasPhoto: true }).vars['--g-rgb'], '22 22 26');
});

test('the glass rules stay inside .style-modern and never add a backdrop-filter of their own', () => {
  const css = fs.readFileSync(new URL('../../web/display/styles-modern.css', import.meta.url), 'utf8');
  const part = css.slice(css.indexOf('glass options (screen.glass)'), css.indexOf('month / week grid'));
  assert.ok(part.length > 500);
  assert.ok(!/backdrop-filter/.test(part));
  for (const v of ['--g-rgb', '--g-a', '--g-a-wx', '--g-filter', '--g-solid', '--g-sheet-a', '--g-sheet-filter', '--g-edge']) {
    assert.ok(css.includes(`var(${v}`), `${v} unused`);
  }
});
