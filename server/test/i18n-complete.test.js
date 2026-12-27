// Every text the admin, the family page, the display and the server can show has a value in each language, with the same
// {placeholders} as the source, and a missing key falls back to English (Catalan admin, family and phone pages: to Spanish). Polish also has a "few" form for counts like 2-4. The web modules load through Node's TypeScript type stripping (skipped before
// Node 22.18).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
// a namespace import: Node 20 has no registerHooks, and a named import of it would fail before any test runs
import * as nodeModule from 'node:module';
import { LANGS, NOTICE_KEYS, noticeText, wmoDescription, windDirLabel, t as serverT, countChanged, countNoun, summaryWord, langFromHeader } from '../core/lib/i18n.js';
import { normalizeAirbnbTitle, guestBreakdown, tidyTitle, translateHoliday } from '../rules.js';
import { dayLine } from '../eink/layout.js';
import { findKeyword } from '../lib/keywords.js';
import { defaultConfig, DEFAULT_ICON_RULES } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';

// The admin's own imports have no extension (Vite resolves them): add ".ts" for those under web/.
nodeModule.registerHooks?.({
  resolve(specifier, context, next) {
    if (/^\.\.?\/[^.]*$/.test(specifier) && context.parentURL?.includes('/web/')) {
      try { return next(`${specifier}.ts`, context); } catch { /* fall through */ }
    }
    return next(specifier, context);
  },
});

const load = async (p) => {
  try {
    return await import(p);
  } catch {
    return null;
  }
};
const dict = await load('../../web/admin/i18n-dict.ts');
const plural = await load('../../web/admin/i18n-plural.ts');
const family = await load('../../web/admin/i18n-dict-family.ts');
const nlMod = await load('../../web/admin/i18n-dict-nl.ts');
const daMod = await load('../../web/admin/i18n-dict-da.ts');
const plMod = await load('../../web/admin/i18n-dict-pl.ts');
const deMod = await load('../../web/admin/i18n-dict-de.ts');
const caMod = await load('../../web/admin/i18n-dict-ca.ts');
const frMod = await load('../../web/admin/i18n-dict-fr.ts');
const itMod = await load('../../web/admin/i18n-dict-it.ts');
const phone = await load('../../web/admin/i18n-dict-phone.ts');
const shared = await load('../../web/shared/i18n.ts');
const access = await load('../../web/admin/i18n-dict-access.ts');
const binary = await load('../../web/display/widgets/ha/binaryWords.ts');
const ts = { skip: dict && plural && family && nlMod && daMod && plMod && deMod && caMod && frMod && itMod && phone && shared && access && binary ? false : 'TypeScript imports need Node >= 22.18' };

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
/** French: a no-break space before : ; ! ? » and % and after «, never a plain one or none (addresses and times apart). */
const CODE = /"[\w-]+": |Authorization: |\b(?:api|origin): |\bdata: |\(\?\w+=\d\)/g; // what is typed as it is
const frenchSpaces = (s) => String(s).replace(CODE, '').replace(/https?:\/\/\S*|webcal:\/\/|\/admin\/\?setup=|\/\?screen=|\d:\d\d|:\d{2,5}\b|~\S*/g, '').match(/[^\u00a0\u202f][;!?»]|[^\u00a0\u202f\d]:(?=\s|$)|«[^\u00a0\u202f]|[\d}] ?%/);
const MORE = () => ({
  nl: { rows: { ...nlMod.NL, ...family.NL_FAMILY }, one: { ...nlMod.NL_SINGULAR, ...family.NL_SINGULAR_FAMILY } },
  da: { rows: { ...daMod.DA, ...family.DA_FAMILY }, one: { ...daMod.DA_SINGULAR, ...family.DA_SINGULAR_FAMILY } },
  pl: { rows: { ...plMod.PL, ...family.PL_FAMILY }, one: { ...plMod.PL_SINGULAR, ...family.PL_SINGULAR_FAMILY } },
  de: { rows: { ...deMod.DE, ...family.DE_FAMILY }, one: { ...deMod.DE_SINGULAR, ...family.DE_SINGULAR_FAMILY } },
  ca: { rows: { ...caMod.CA, ...family.CA_FAMILY }, one: { ...caMod.CA_SINGULAR, ...family.CA_SINGULAR_FAMILY } },
  fr: { rows: { ...frMod.FR, ...phone.FR_PHONE }, one: { ...frMod.FR_SINGULAR, ...phone.FR_SINGULAR_PHONE } },
  it: { rows: { ...itMod.IT, ...phone.IT_PHONE }, one: { ...itMod.IT_SINGULAR, ...phone.IT_SINGULAR_PHONE } },
});

test('languages: es, en, pt, nl, da, pl, de, ca, fr and it on the server and the screens', ts, () => {
  assert.deepEqual(LANGS, ['es', 'en', 'pt', 'nl', 'da', 'pl', 'de', 'ca', 'fr', 'it']);
  assert.deepEqual(shared.LANGS, LANGS);
  assert.equal(shared.LOCALES.nl, 'nl-NL');
  assert.equal(shared.LOCALES.da, 'da-DK');
  assert.equal(shared.LOCALES.pl, 'pl-PL');
  assert.equal(shared.LANG_NAMES.pl, 'Polski');
  assert.equal(shared.LOCALES.de, 'de-DE');
  assert.equal(shared.LANG_NAMES.de, 'Deutsch');
  assert.equal(shared.LOCALES.ca, 'ca-ES');
  assert.equal(shared.LANG_NAMES.ca, 'Català');
  assert.equal(shared.normLang('ca'), 'ca');
  assert.equal(langFromHeader('ca-ES,ca;q=0.9,es;q=0.8,en;q=0.5'), 'ca');
  assert.equal(langFromHeader('ca'), 'ca');
  assert.equal(shared.normLang('de'), 'de');
  assert.equal(langFromHeader('de-DE,de;q=0.9,en;q=0.5'), 'de');
  assert.equal(langFromHeader('de-AT,de;q=0.9'), 'de');
  assert.equal(shared.normLang('pl'), 'pl');
  assert.equal(langFromHeader('pl-PL,pl;q=0.9,en;q=0.5'), 'pl');
  assert.equal(shared.normLang('nl'), 'nl');
  assert.equal(shared.normLang('da'), 'da');
  assert.equal(shared.normLang('sv'), 'en');
  assert.deepEqual([shared.LOCALES.fr, shared.LANG_NAMES.fr, shared.LOCALES.it, shared.LANG_NAMES.it], ['fr-FR', 'Français', 'it-IT', 'Italiano']);
  assert.equal(langFromHeader('fr-BE,fr;q=0.9,en;q=0.5'), 'fr');
  assert.equal(langFromHeader('it-IT,it;q=0.9'), 'it');
  assert.equal(langFromHeader('nl-BE,nl;q=0.9'), 'nl');
  assert.equal(langFromHeader('da-DK,da;q=0.9,en;q=0.5'), 'da');
  for (const lang of ['nl', 'da', 'pl', 'de', 'ca', 'fr', 'it']) {
    const c = defaultConfig();
    c.screens[0].screen.language = lang;
    const v = validateConfig(c);
    assert.equal(v.ok, true, JSON.stringify(v.errors));
    assert.equal(v.value.screens[0].screen.language, lang);
  }
});

test('admin: every Spanish key has a value in every language with the same placeholders, and nothing extra', ts, () => {
  const keys = Object.keys(dict.EN);
  for (const [lang, { rows }] of Object.entries(MORE())) {
    const missing = keys.filter((k) => typeof rows[k] !== 'string' || !rows[k].trim());
    assert.deepEqual(missing, [], `${lang} misses admin rows`);
    const extra = Object.keys(rows).filter((k) => !(k in dict.EN));
    assert.deepEqual(extra, [], `${lang} has rows no dictionary uses`);
    for (const k of Object.keys(rows)) assert.equal(holes(rows[k]), holes(k), `${lang} placeholders: ${k}`);
  }
  // one place for each text: the pages' table or the admin's map
  assert.deepEqual(Object.keys(phone.FR_PHONE).filter((k) => k in frMod.FR || k in itMod.IT), []);
});

test('French: no-break spaces before : ; ! ? » and %, in the admin, the pages, the screens and the server', ts, async () => {
  const { ROWS } = await import('../../web/lists/i18n.ts');
  const { DEMO_FR } = await import('../../web/display/mock-text.ts');
  const all = [...Object.values(MORE().fr.rows), ...Object.values(MORE().fr.one), ...Object.values(shared.DICTS.fr), ...ROWS.map((r) => r[8]), ...Object.values(DEMO_FR), ...NOTICE_KEYS.map((k) => noticeText(k, 'fr'))];
  assert.deepEqual(all.filter((s) => frenchSpaces(s)), []);
  assert.ok(frenchSpaces('Prêt ?') && frenchSpaces('Prêt?') && frenchSpaces('Lieu : ici') && frenchSpaces('80 %') && !frenchSpaces('Prêt\u00a0?') && !frenchSpaces('à 17:30, http://a.b:3000'));
});

test('admin: every singular form has a value in every language', ts, () => {
  for (const [lang, { one }] of Object.entries(MORE())) {
    for (const [k, [es]] of Object.entries(plural.SINGULAR)) {
      assert.ok(one[k], `${lang} misses the singular of ${k}`);
      // a French one may keep its {n}: it then serves 0 too ("0 photo")
      const got = lang === 'fr' && !/\{n\}/.test(es) ? one[k].replace('{n}', '1') : one[k];
      assert.equal(holes(got), holes(es), `${lang} singular placeholders: ${k}`);
    }
    // Polish may also need a singular where the other languages do not change ("kończy 1 rok", "turns 1")
    const polishOnly = (k) => lang === 'pl' && k in dict.EN && /\{n\}/.test(k);
    assert.deepEqual(Object.keys(one).filter((k) => !(k in plural.SINGULAR) && !polishOnly(k)), [], `${lang} has singular forms nobody uses`);
  }
});

test('family page: the family tables hold every Familia row, so the page needs nothing else', ts, () => {
  for (const [lang, mod] of [['nl', family.NL_FAMILY], ['da', family.DA_FAMILY], ['pl', family.PL_FAMILY], ['de', family.DE_FAMILY], ['ca', family.CA_FAMILY]]) {
    const rows = family.ROWS_FAMILY.map((r) => r[0]).filter((k) => !(k in mod));
    assert.deepEqual(rows, [], `${lang} family rows`);
  }
  for (const [lang, mod] of [['nl', family.NL_SINGULAR_FAMILY], ['da', family.DA_SINGULAR_FAMILY], ['pl', family.PL_SINGULAR_FAMILY], ['de', family.DE_SINGULAR_FAMILY], ['ca', family.CA_SINGULAR_FAMILY]]) {
    assert.deepEqual(Object.keys(family.SINGULAR_FAMILY).filter((k) => !(k in mod)), [], `${lang} family singular forms`);
  }
  const src = read('web/family/i18n.ts');
  assert.doesNotMatch(src, /i18n-dict-(nl|da|pl|de|ca|fr|it)\b/, 'the family page loads only the family tables');
});

test('admin t(): Dutch, Danish and German, singular forms, English when a key is missing', ts, async () => {
  globalThis.document ??= { documentElement: {} };
  const i18n = await import('../../web/admin/i18n.ts');
  try {
    i18n.setLang('nl');
    assert.equal(i18n.t('Guardar'), nlMod.NL.Guardar ?? family.NL_FAMILY.Guardar);
    assert.equal(i18n.t('{n} pantallas', { n: 1 }), '1 scherm');
    assert.equal(i18n.t('{n} pantallas', { n: 3 }), '3 schermen');
    assert.equal(i18n.t('Festivos de Dinamarca'), 'Feestdagen Denemarken');
    i18n.setLang('da');
    assert.equal(i18n.t('{n} pantallas', { n: 1 }), '1 skærm');
    assert.equal(i18n.t('{n} pantallas', { n: 2 }), '2 skærme');
    assert.equal(i18n.t('Forma'), 'Form');
    // a key with no Danish value yet: the English one
    delete daMod.DA['Cerrar'];
    assert.equal(i18n.t('Cerrar'), dict.EN['Cerrar']);
    assert.equal(i18n.t('Texto que no existe'), 'Texto que no existe');
    assert.equal(i18n.locale(), 'da-DK');
    assert.equal(i18n.browserLang(['nl-NL']), 'nl');
    assert.equal(i18n.browserLang(['da']), 'da');
    i18n.setLang('de');
    assert.equal(i18n.t('{n} pantallas', { n: 1 }), '1 Bildschirm');
    assert.equal(i18n.t('{n} pantallas', { n: 2 }), '2 Bildschirme');
    assert.equal(i18n.t('Guardar'), 'Speichern');
    assert.equal(i18n.t('Cancelar'), 'Abbrechen');
    assert.equal(i18n.t('Festivos de Alemania'), 'Feiertage in Deutschland');
    // a key with no German value yet: the English one
    const saved = deMod.DE.Cerrar;
    delete deMod.DE.Cerrar;
    try {
      assert.equal(i18n.t('Cerrar'), dict.EN.Cerrar);
    } finally {
      deMod.DE.Cerrar = saved;
    }
    assert.equal(i18n.locale(), 'de-DE');
    assert.equal(i18n.browserLang(['de-DE']), 'de');
    assert.equal(i18n.browserLang(['de-CH', 'en']), 'de');
  } finally {
    i18n.setLang('es');
  }
});

test('admin t(): Catalan, its singular forms, Spanish (not English) when a key is missing', ts, async () => {
  globalThis.document ??= { documentElement: {} };
  const i18n = await import('../../web/admin/i18n.ts');
  try {
    i18n.setLang('ca');
    assert.equal(i18n.t('{n} pantallas', { n: 1 }), '1 pantalla');
    assert.equal(i18n.t('{n} pantallas', { n: 3 }), '3 pantalles');
    assert.equal(i18n.t('Guardar'), 'Desa');
    assert.equal(i18n.t('Cancelar'), 'Cancel·la');
    assert.equal(i18n.t('Pantalla táctil'), 'Pantalla tàctil');
    // a key with no Catalan value yet: the Spanish one, also for a singular form
    const saved = caMod.CA.Cerrar;
    delete caMod.CA.Cerrar;
    try {
      assert.equal(i18n.t('Cerrar'), 'Cerrar');
    } finally {
      caMod.CA.Cerrar = saved;
    }
    const one = caMod.CA_SINGULAR['{n} pantallas'];
    delete caMod.CA_SINGULAR['{n} pantallas'];
    try {
      assert.equal(i18n.t('{n} pantallas', { n: 1 }), plural.SINGULAR['{n} pantallas'][0]);
    } finally {
      caMod.CA_SINGULAR['{n} pantallas'] = one;
    }
    assert.equal(i18n.locale(), 'ca-ES');
    assert.equal(i18n.browserLang(['ca-ES', 'es']), 'ca');
    assert.equal(i18n.browserLang(['ca']), 'ca');
  } finally {
    i18n.setLang('es');
  }
});

test('family and phone pages: Catalan, Spanish when a key is missing', ts, async () => {
  globalThis.document ??= { documentElement: {} };
  globalThis.localStorage ??= { getItem: () => null, setItem: () => {} };
  const fam = await import('../../web/family/i18n.ts');
  const member = await import('../../web/member/i18n.ts');
  try {
    fam.setLang('ca');
    const key = family.ROWS_FAMILY[0][0];
    assert.equal(fam.t(key), family.CA_FAMILY[key]);
    assert.equal(fam.t('{n} estrellas', { n: 1 }), '1 estrella');
    assert.equal(fam.t('Texto que no existe'), 'Texto que no existe');
    assert.equal(fam.locale(), 'ca-ES');
    member.setLang('ca');
    const row = access.ROWS_ACCESS_ALL[0];
    assert.equal(member.t(row[0]), row[7]);
    assert.equal(member.locale(), 'ca-ES');
  } finally {
    fam.setLang('es');
    member.setLang('es');
  }
});

test('admin and family t(): French and Italian, one and many, 0 in French, English when a key is missing', ts, async () => {
  globalThis.document ??= { documentElement: {} };
  const i18n = await import('../../web/admin/i18n.ts');
  const fam = await import('../../web/family/i18n.ts');
  const member = await import('../../web/member/i18n.ts');
  const works = 'Funciona: {n} eventos en los próximos meses';
  try {
    i18n.setLang('fr');
    assert.equal(i18n.t('Calendarios'), 'Calendriers');
    assert.equal(i18n.t('Guardar'), 'Enregistrer', 'the pages\' table serves the admin too');
    assert.equal(i18n.t(works, { n: 0 }), 'Ça marche\u00a0: 0 événement dans les prochains mois');
    assert.equal(i18n.t(works, { n: 1 }), 'Ça marche\u00a0: 1 événement dans les prochains mois');
    assert.equal(i18n.t(works, { n: 2 }), 'Ça marche\u00a0: 2 événements dans les prochains mois');
    assert.equal(i18n.formatDuration(3 * 86400 + 7200), '3 j 2 h');
    assert.deepEqual([i18n.locale(), i18n.browserLang(['fr-CA'])], ['fr-FR', 'fr']);
    const saved = frMod.FR.Calendarios;
    delete frMod.FR.Calendarios;
    try { assert.equal(i18n.t('Calendarios'), dict.EN.Calendarios); } finally { frMod.FR.Calendarios = saved; }
    i18n.setLang('it');
    assert.equal(i18n.t('Calendarios'), 'Calendari');
    assert.equal(i18n.t(works, { n: 1 }), 'Funziona: 1 evento nei prossimi mesi');
    assert.equal(i18n.t(works, { n: 0 }), 'Funziona: 0 eventi nei prossimi mesi');
    assert.deepEqual([i18n.locale(), i18n.browserLang(['it-CH'])], ['it-IT', 'it']);
    fam.setLang('fr');
    assert.deepEqual([0, 1, 2].map((n) => fam.t('{n} estrellas', { n })), ['0 étoile', '1 étoile', '2 étoiles']);
    fam.setLang('it');
    assert.deepEqual([0, 1, 2].map((n) => fam.t('{n} estrellas', { n })), ['0 stelle', '1 stella', '2 stelle']);
    member.setLang('it');
    assert.deepEqual([member.t('Hola, {name}', { name: 'Anna' }), member.locale()], ['Ciao, Anna', 'it-IT']);
  } finally {
    i18n.setLang('es');
    fam.setLang('es');
    member.setLang('es');
  }
});

test('the phone pages: every text the family page asks for is in the French and Italian table', ts, () => {
  const src = read('web/family/main.tsx');
  for (const m of src.matchAll(/\bt\(\s*'((?:[^'\\]|\\.)*)'/g)) for (const d of [phone.FR_PHONE, phone.IT_PHONE]) assert.ok(d[m[1]], m[1]);
});

test('the price widget Shape field has its own key (not the date Format one)', ts, () => {
  assert.equal(dict.EN.Forma, 'Shape');
  assert.equal(dict.EN.Formato, 'Format');
  assert.match(read('web/admin/sections/PriceWidget.tsx'), /label=\{t\('Forma'\)\}/);
});

test('display: every key in every language with the same placeholders; English for a missing one', ts, () => {
  const en = shared.DICTS.en;
  for (const lang of ['nl', 'da', 'pl', 'de', 'ca', 'fr', 'it']) {
    const d = shared.DICTS[lang];
    assert.deepEqual(Object.keys(en).filter((k) => !d[k]), [], `${lang} display keys`);
    // Polish "few" twins (key_few) belong to a key that exists, with the same placeholders
    const base = (k) => (lang === 'pl' ? k.replace(/_few$/, '') : k);
    assert.deepEqual(Object.keys(d).filter((k) => !(base(k) in en)), [], `${lang} extra display keys`);
    for (const k of Object.keys(d)) assert.equal(holes(d[k]), holes(en[base(k)]), `${lang} placeholders: ${k}`);
  }
  const saved = shared.DICTS.da.today;
  delete shared.DICTS.da.today;
  try {
    assert.equal(shared.t('da', 'today'), 'Today');
  } finally {
    shared.DICTS.da.today = saved;
  }
  assert.equal(shared.t('nl', 'inMinutes', { n: 5 }), 'Over 5 min');
});

// Home Assistant's binary sensor device classes (homeassistant/components/binary_sensor/__init__.py)
const HA_BINARY_CLASSES = [
  'battery', 'battery_charging', 'carbon_monoxide', 'cold', 'connectivity', 'door', 'garage_door', 'gas', 'heat', 'light', 'lock', 'moisture', 'motion',
  'moving', 'occupancy', 'opening', 'plug', 'power', 'presence', 'problem', 'running', 'safety', 'smoke', 'sound', 'tamper', 'update', 'vibration', 'window',
];
test('display (#20): every binary sensor device class says its on and off state in every language, short and different, a lock on is unlocked', ts, () => {
  assert.deepEqual(Object.keys(binary.BINARY_KEY).sort(), [...HA_BINARY_CLASSES].sort());
  for (const lang of shared.LANGS) {
    const d = shared.DICTS[lang];
    for (const dc of HA_BINARY_CLASSES) {
      const on = d[binary.binaryKey(true, dc)];
      const off = d[binary.binaryKey(false, dc)];
      assert.ok(typeof on === 'string' && on.trim() && typeof off === 'string' && off.trim(), `${lang} ${dc}: ${on} / ${off}`);
      assert.notEqual(on, off, `${lang} ${dc}`);
      assert.ok(on.length <= 24 && off.length <= 24, `${lang} ${dc}: short enough for a tile`);
      assert.doesNotMatch(on + off, /\u2014/, `${lang} ${dc}: no em dash`);
    }
    // on is unlocked, off is locked, as Home Assistant has it
    assert.equal(d[binary.binaryKey(true, 'lock')], d.haUnlocked, lang);
    assert.equal(d[binary.binaryKey(false, 'lock')], d.haLocked, lang);
  }
  assert.deepEqual([binary.binaryKey(true, 'plug'), binary.binaryKey(false, 'plug')], ['haBinPlugged', 'haBinUnplugged']);
  assert.deepEqual([binary.binaryKey(true, 'presence'), binary.binaryKey(false, 'presence')], ['haHome', 'haAway']);
  // a class Home Assistant does not have (or none): on and off; nothing from the object's prototype
  assert.deepEqual([binary.binaryKey(true, ''), binary.binaryKey(false, 'nonsense'), binary.binaryKey(true, 'constructor')], ['haOn', 'haOff', 'haOn']);
  assert.equal(shared.DICTS.en[binary.binaryKey(false, 'plug')], 'Unplugged');
  assert.equal(shared.DICTS.es[binary.binaryKey(true, 'lock')], 'Sin llave');
});

test('display: pairing screen texts in every language', () => {
  const src = read('web/display/widgets/pairing.ts');
  const block = (l) => src.slice(src.indexOf(`\n  ${l}: {`), src.indexOf('\n  },', src.indexOf(`\n  ${l}: {`)));
  const keys = (l) => [...block(l).matchAll(/\n {4}(\w+): /g)].map((m) => m[1]);
  for (const l of ['nl', 'da', 'pl', 'de', 'ca', 'fr', 'it']) assert.deepEqual(keys(l), keys('en'), l);
});

test('display: welcome screen texts in every language', () => {
  const src = read('web/display/widgets/welcome.ts');
  const block = (l) => src.slice(src.indexOf(`\n  ${l}: {`), src.indexOf('\n  },', src.indexOf(`\n  ${l}: {`)));
  const keys = (l) => [...block(l).matchAll(/\n {4}(\w+): /g)].map((m) => m[1]);
  for (const l of ['nl', 'da', 'pl', 'de', 'ca', 'fr', 'it']) assert.deepEqual(keys(l), keys('en'), l);
});

test('demo seed (scripts/demo.js): every demo string in every language', () => {
  const src = read('scripts/demo.js');
  const table = src.slice(src.indexOf('const MORE = {'), src.indexOf('\n};', src.indexOf('const MORE = {')));
  const lit = `('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*")`;
  const strings = new Set([...src.matchAll(new RegExp(`\\bL\\(\\s*${lit}`, 'g'))].map((m) => m[1].slice(1, -1)));
  assert.ok(strings.size > 40, `${strings.size} demo strings`);
  const missing = [...strings].filter((s) => !table.includes(`'${s}': [`) && !table.includes(`"${s}": [`));
  assert.deepEqual(missing, []);
  // seven values per row: nl, da, pl, de, ca, fr, it
  for (const line of table.split('\n').filter((l) => /^ {2}["']/.test(l))) {
    const cols = line.slice(line.indexOf('[') + 1, line.lastIndexOf(']')).match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g);
    assert.equal(cols.length, 7, line);
  }
});

test('dates: long date line as Dutch and Danish write it; Monday first; decimal comma', ts, () => {
  const f = (lang, fmt) => shared.formatDateLine(lang, '2026-10-12', fmt);
  assert.equal(f('nl', 'weekday_d_month'), 'Maandag 12 oktober');
  assert.equal(f('da', 'weekday_d_month'), 'Mandag den 12. oktober');
  assert.equal(f('da', 'weekday_d_dot_month'), 'Mandag 12. oktober');
  assert.deepEqual(shared.weekdayNames('nl', 1).slice(0, 2), ['Ma', 'Di']);
  assert.deepEqual(shared.weekdayNames('da', 1).slice(0, 2), ['Man', 'Tirs']);
  assert.equal(shared.monthName('nl', 3), 'Maart');
  assert.equal(shared.formatDatePattern('da', '2026-10-12', '{dddd} {d}. {mmmm}'), 'Mandag 12. oktober');
  assert.equal((1234.5).toLocaleString(shared.LOCALES.nl), '1.234,5');
  assert.equal((1234.5).toLocaleString(shared.LOCALES.da), '1.234,5');
});

test('dates: German long date line, Monday first, decimal comma', ts, () => {
  assert.equal(shared.formatDateLine('de', '2026-10-12', 'weekday_d_month'), 'Montag, 12. Oktober');
  assert.deepEqual(shared.weekdayNames('de', 1), ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So']);
  assert.equal(shared.monthName('de', 3), 'März');
  assert.equal(shared.formatDatePattern('de', '2026-10-12', '{dddd}, {d}. {mmmm}'), 'Montag, 12. Oktober');
  assert.equal((12345.5).toLocaleString(shared.LOCALES.de), '12.345,5');
});

test('dates: Catalan long date line with "de" and "d\'" before the month, Monday first, decimal comma', ts, () => {
  assert.equal(shared.formatDateLine('ca', '2026-10-12', 'weekday_d_month'), "Dilluns, 12 d'octubre");
  assert.equal(shared.formatDateLine('ca', '2026-01-13', 'weekday_d_month'), 'Dimarts, 13 de gener');
  assert.equal(shared.formatDateLine('ca', '2026-04-12', 'weekday_d_dot_month'), 'Diumenge 12. abril');
  assert.equal(shared.formatDatePattern('ca', '2026-08-05', '{dddd}, {d} {mmmm} {yyyy}'), "Dimecres, 5 d'agost 2026");
  assert.equal(shared.formatDatePattern('ca', '2026-08-05', '{mmmm} {yyyy}'), 'agost 2026');
  assert.deepEqual(shared.weekdayNames('ca', 1), ['Dl', 'Dt', 'Dc', 'Dj', 'Dv', 'Ds', 'Dg']);
  assert.equal(shared.monthName('ca', 3), 'Març');
  assert.equal((12345.5).toLocaleString(shared.LOCALES.ca), '12.345,5');
  assert.equal(shared.t('ca', 'kidsEventsLeft', { n: 3 }), shared.DICTS.ca.kidsEventsLeft.replace('{n}', '3'));
});

test('dates: French "1er" and no comma, Italian, Monday first', ts, () => {
  assert.equal(shared.formatDateLine('fr', '2026-10-12', 'weekday_d_month'), 'Lundi 12 octobre');
  assert.equal(shared.formatDateLine('fr', '2026-11-01', 'weekday_d_month'), 'Dimanche 1er novembre');
  assert.equal(shared.formatDateLine('fr', '2026-11-01', 'weekday_dmy'), 'Dimanche, 01/11/2026');
  assert.equal(shared.formatDatePattern('fr', '2026-11-01', '{dddd} {d} {mmmm}'), 'Dimanche 1er novembre');
  assert.equal(shared.formatDatePattern('fr', '2026-11-01', '{d}/{m}'), '1/11');
  assert.equal(shared.formatDateLine('it', '2026-10-12', 'weekday_d_month'), 'Lunedì 12 ottobre');
  assert.equal(shared.formatDateLine('it', '2026-11-01', 'weekday_d_month'), 'Domenica 1 novembre');
  assert.deepEqual(shared.weekdayNames('fr', 1), ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']);
  assert.deepEqual(shared.weekdayNames('it', 1), ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom']);
  assert.equal(dayLine('fr', '2026-11-01'), 'Dimanche 1er novembre');
  assert.equal(dayLine('it', '2026-11-02'), 'Lunedì 2 novembre');
});

test('weather: descriptions and wind directions in Dutch, Danish and German', () => {
  assert.equal(wmoDescription(0, 'nl'), 'Onbewolkt');
  assert.equal(wmoDescription(95, 'da'), 'Tordenvejr');
  assert.equal(windDirLabel(90, 'nl'), 'O');
  assert.equal(windDirLabel(225, 'nl'), 'ZW');
  assert.equal(windDirLabel(90, 'da'), 'Ø');
  assert.equal(windDirLabel(315, 'da'), 'NV');
  assert.equal(wmoDescription(95, 'de'), 'Gewitter');
  assert.equal(windDirLabel(90, 'de'), 'O');
  assert.equal(windDirLabel(315, 'de'), 'NW');
  assert.equal(wmoDescription(95, 'ca'), 'Tempesta');
  assert.equal(windDirLabel(225, 'ca'), 'SO');
  for (const code of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 68, 69, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) {
    for (const l of ['nl', 'da', 'de', 'ca', 'fr', 'it']) assert.ok(wmoDescription(code, l), `${l} ${code}`);
  }
});

test('server words: private mode titles and backup summaries in Dutch, Danish and German', () => {
  assert.equal(serverT('busy', 'nl'), 'Bezet');
  assert.equal(serverT('reservation', 'da'), 'Reservation');
  assert.equal(serverT('blocked', 'da'), 'Ikke ledig');
  assert.equal(countNoun(1, 'screen', 'nl'), '1 scherm');
  assert.equal(countNoun(3, 'iconRule', 'da'), '3 ikonregler');
  assert.equal(countChanged(2, 'screen', 'nl'), '2 gewijzigd');
  assert.equal(countChanged(1, 'source', 'da'), '1 ændret');
  assert.equal(summaryWord('unchanged', 'da'), 'uændret');
  assert.equal(summaryWord('settingsModified', 'nl'), 'instellingen gewijzigd');
  assert.equal(serverT('busy', 'de'), 'Belegt');
  assert.equal(serverT('blocked', 'de'), 'Nicht verfügbar');
  assert.equal(countNoun(1, 'screen', 'de'), '1 Bildschirm');
  assert.equal(countNoun(3, 'iconRule', 'de'), '3 Symbolregeln');
  assert.equal(countChanged(2, 'screen', 'de'), '2 geändert');
  assert.equal(summaryWord('unchanged', 'de'), 'unverändert');
  assert.equal(serverT('busy', 'ca'), 'Ocupat');
  assert.equal(serverT('blocked', 'ca'), 'No disponible');
  assert.equal(countNoun(1, 'screen', 'ca'), '1 pantalla');
  assert.equal(countNoun(3, 'iconRule', 'ca'), "3 regles d'icones");
  assert.equal(countChanged(2, 'screen', 'ca'), '2 modificades');
  assert.equal(countChanged(1, 'item', 'ca'), '1 modificat');
  assert.equal(countChanged(3, 'reward', 'ca'), '3 modificats');
  assert.equal(summaryWord('unchanged', 'ca'), 'sense canvis');
  assert.deepEqual([0, 1, 2].map((n) => countNoun(n, 'screen', 'fr')), ['0 écran', '1 écran', '2 écrans']);
  assert.deepEqual([countChanged(1, 'source', 'fr'), countChanged(2, 'source', 'fr'), countChanged(2, 'screen', 'fr')], ['1 modifiée', '2 modifiées', '2 modifiés']);
  assert.deepEqual([countNoun(1, 'screen', 'it'), countNoun(3, 'screen', 'it')], ['1 schermo', '3 schermi']);
  assert.deepEqual([countChanged(1, 'source', 'it'), countChanged(2, 'source', 'it'), countChanged(1, 'item', 'it'), countChanged(2, 'item', 'it')], ['1 modificata', '2 modificate', '1 modificato', '2 modificati']);
});

test('holidays: the Dutch, Belgian, Danish, Polish and German Google feeds, curly apostrophes included; Catalan names', () => {
  assert.equal(translateHoliday("King's Birthday", 'nl'), 'Koningsdag');
  assert.equal(translateHoliday('Second Day of Christmas', 'nl'), 'Tweede kerstdag');
  assert.equal(translateHoliday('Father’s Day', 'nl'), 'Vaderdag');
  assert.equal(translateHoliday('Mother’s Day', 'da'), 'Mors dag');
  assert.equal(translateHoliday('Belgian National Day', 'da'), 'Belgiens nationaldag');
  assert.equal(translateHoliday('Great Prayer Day', 'da'), 'Store bededag');
  assert.equal(translateHoliday('2nd Christmas Day', 'da'), '2. juledag');
  assert.equal(translateHoliday('Constitution Day', 'da'), 'Grundlovsdag');
  assert.equal(translateHoliday('Whit Monday', 'es'), 'Lunes de Pentecostés');
  assert.equal(translateHoliday('Palm Sunday', 'pt'), 'Domingo de Ramos');
  assert.equal(translateHoliday("King's Birthday", 'en'), "King's Birthday");
  assert.equal(translateHoliday('Christmas Eve', 'pl'), 'Wigilia');
  assert.equal(translateHoliday('Independence Day', 'pl'), 'Święto Niepodległości');
  assert.equal(translateHoliday('National Independence Day', 'pl'), 'Narodowe Święto Niepodległości');
  assert.equal(translateHoliday('May 3rd Constitution Day', 'pl'), 'Święto Konstytucji 3 Maja');
  assert.equal(translateHoliday("All Souls' Day", 'pl'), 'Zaduszki');
  assert.equal(translateHoliday('Father’s Day', 'pl'), 'Dzień Ojca');
  assert.equal(translateHoliday('Whit Sunday', 'pl'), 'Zielone Świątki');
  assert.equal(translateHoliday('German Unity Day', 'de'), 'Tag der Deutschen Einheit');
  assert.equal(translateHoliday('Day of German Unity', 'de'), 'Tag der Deutschen Einheit');
  assert.equal(translateHoliday('Reformation Day', 'de'), 'Reformationstag');
  assert.equal(translateHoliday('Christmas Eve', 'de'), 'Heiligabend');
  assert.equal(translateHoliday('German Unity Day', 'es'), 'Día de la Unidad Alemana');
  assert.equal(translateHoliday('Christmas Day', 'ca'), 'Nadal');
  assert.equal(translateHoliday('Boxing Day', 'ca'), 'Sant Esteve');
  assert.equal(translateHoliday("New Year's Day", 'ca'), "Cap d'Any");
  assert.equal(translateHoliday('Assumption of Mary', 'ca'), "L'Assumpció");
  assert.equal(translateHoliday('Whit Monday', 'ca'), 'Segona Pasqua');
  assert.equal(translateHoliday('Father’s Day', 'ca'), 'Dia del Pare');
  assert.equal(translateHoliday('Bastille Day', 'fr'), 'Fête nationale');
  assert.equal(translateHoliday('Christmas Day', 'fr'), 'Noël');
  assert.equal(translateHoliday('Assumption of Mary', 'it'), 'Ferragosto');
  assert.equal(translateHoliday("St. Stephen's Day", 'it'), 'Santo Stefano');
  // every row has a value for es, pt, nl, da, pl, de, ca, fr and it
  const src = read('server/rules.js');
  const block = src.slice(src.indexOf('const HOLIDAYS = {'), src.indexOf('\n};', src.indexOf('const HOLIDAYS = {')));
  for (const line of block.split('\n').filter((l) => /^ {2}["']/.test(l))) {
    const cols = line.slice(line.indexOf('[') + 1, line.lastIndexOf(']')).match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g);
    assert.equal(cols.length, 9, line);
  }
});

test('French and Italian: birthday and rental titles', () => {
  const tidy = (s) => tidyTitle(s, { emoji: '🎂' });
  assert.deepEqual(['Anniversaire de Léa', 'Anniversaire d’Anna', 'Joyeux anniversaire Tom', 'Compleanno di Anna', 'Compleanno della nonna'].map(tidy), ['Léa', 'Anna', 'Tom', 'Anna', 'Nonna']);
  assert.equal(normalizeAirbnbTitle('Réservé', 'Voyageur: Jean Petit', 'fr').title, 'Réservation · Jean Petit');
  assert.equal(normalizeAirbnbTitle('Réservé', '', 'fr').title, 'Réservation');
  assert.equal(normalizeAirbnbTitle('Prenotazione', 'Ospite: Anna Bianchi', 'it').title, 'Prenotazione · Anna Bianchi');
  assert.equal(normalizeAirbnbTitle('Non disponibile', '', 'it').blocked, true);
  assert.equal(normalizeAirbnbTitle('Ferme du Bois', '', 'fr').blocked, false);
  assert.deepEqual(guestBreakdown('Adultes: 2\nEnfants: 1\nBébés: 0\nAnimaux: 1'), { adults: 2, children: 1, infants: 0, pets: 1 });
  assert.deepEqual(guestBreakdown('Adulti: 2\nBambini: 1\nNeonati: 0\nAnimali: 1'), { adults: 2, children: 1, infants: 0, pets: 1 });
});

test('icon rules: Dutch, Danish, Polish, German, Catalan, French and Italian keywords, within the limits, for existing installs too (marker v7)', () => {
  const emoji = (title) => findKeyword(DEFAULT_ICON_RULES, title)?.rule.emoji ?? null;
  assert.equal(emoji('Verjaardag van Anna'), '🎂');
  assert.equal(emoji('Tandarts Lucía'), '🩺');
  assert.equal(emoji('Zwemles'), emoji('Swimming lesson'));
  assert.equal(emoji('Annas fødselsdag'), '🎂');
  assert.equal(emoji('Tandlæge'), '🩺');
  assert.equal(emoji('Fodboldtræning'), emoji('Football practice'));
  assert.equal(emoji('Morfar Luis'), null);
  assert.equal(emoji('Urodziny Ani'), '🎂');
  assert.equal(emoji('Dentysta Lucía'), '🩺');
  assert.equal(emoji('Lekcja pływania'), emoji('Swimming lesson'));
  assert.equal(emoji('Wywóz śmieci'), '🗑️');
  assert.equal(emoji('Wylot do Madrytu'), '✈️');
  assert.equal(emoji('Dziadek Luis'), null);
  assert.equal(emoji('Geburtstag von Anna'), '🎂');
  assert.equal(emoji('Zahnarzt Lucía'), '🩺');
  assert.equal(emoji('Schwimmkurs'), emoji('Swimming lesson'));
  assert.equal(emoji('Fußballspiel'), emoji('Football practice'));
  assert.equal(emoji('Opa Luis'), null);
  assert.equal(emoji('Aniversari de la Laia'), '🎂');
  assert.equal(emoji('Metge Lucía'), '🩺');
  assert.equal(emoji('Classe de natació'), emoji('Swimming lesson'));
  assert.equal(emoji("Recollida d'escombraries"), '🗑️');
  assert.equal(emoji('Col·legi'), emoji('Collegi'));
  assert.equal(emoji('Sopar amb els avis'), '🍽️');
  assert.equal(emoji('Avi Lluís'), null);
  assert.equal(emoji('Vol venir la Maria'), null);
  for (const [title, icon] of [
    ['Anniversaire de Léa', '🎂'], ['Dentiste Léa', '🩺'], ['Cours de natation', '🏊'], ['Sortir les poubelles', '🗑️'], ['Vol pour Rome', '✈️'], ['Dîner chez mamie', '🍽️'],
    ['Entretien d’embauche', '💼'], ['Réunion parents', '🎒'], ['Manager meeting', '💼'], ['Déménagement', null], ['Contrôle technique', '🚗'], ['Entraînement de foot', '🏃'], ['Train pour Lyon', '🚆'],
    ['Compleanno di Anna', '🎂'], ['Visita dal pediatra', '🩺'], ['Lezione di nuoto', '🏊'], ['Portare fuori la spazzatura', '🗑️'], ['Volo per Parigi', '✈️'], ['Pranzo dalla nonna', '🍽️'],
    ['Riunione genitori', '🎒'], ['Allenamento Luca', '🏃'], ['Papi Louis', null], ['Nonno Luigi', null],
    // and they must not catch other languages' titles
    ['Batterien kaufen', null], ['Dia de la mare', null], ['Coliseo', null], ['Tata Marie', null], ['Chat with Bob', null],
    ['Entreno de fútbol', '🏃'], ['Voetbaltraining', '🏃'], ['Employer', null], ['Mudanza', null], ['Etwas ausprobieren', null], ['Misschien Anna', null],
  ]) assert.equal(emoji(title), icon, title);
  // Polish stems must not catch other languages' titles
  assert.equal(emoji('Terminar el informe'), null);
  assert.equal(emoji('Pilot doctor visit'), emoji('Doctor visit'));
  assert.equal(emoji('Parking lot downtown'), null);
  assert.equal(emoji('PSA test'), null);
  assert.equal(emoji('Apple pies'), null);
  assert.equal(emoji('Praça do Comércio'), null);
  for (const r of DEFAULT_ICON_RULES) assert.ok(r.match.length <= 200, `${r.id}: ${r.match.length} keywords`);
  assert.match(read('server/store.js'), /const ICON_RULES_MARKER = '.iconrules-v7';/);
});

test('demo data: every demo string of mock.ts in every language', ts, async () => {
  const { DEMO_MORE, DEMO_DE, DEMO_CA, DEMO_FR, DEMO_IT, DEMO_NEWS, DEMO_FAMILY_EN, DEMO_FAMILY_PT } = await import('../../web/display/mock-text.ts');
  const src = read('web/display/mock.ts');
  const strings = new Set();
  const lit = `('(?:[^'\\\\]|\\\\.)*'|"(?:[^"\\\\]|\\\\.)*")`;
  const unq = (s) => s.slice(1, -1).replace(/\\'/g, "'");
  for (const m of src.matchAll(new RegExp(`\\bL\\(\\s*${lit}`, 'g'))) strings.add(unq(m[1]));
  // tuples [en, es, pt, …] (holidays: ['MM-DD', en, …])
  for (const m of src.matchAll(new RegExp(`\\[(?:'\\d\\d-\\d\\d', )?${lit}, '[^']*', '[^']*'(?:, \\d+, \\d+)?, '(?:c_\\w+)'\\]|\\['\\d\\d-\\d\\d', ${lit}, `, 'g'))) strings.add(unq(m[1] ?? m[2]));
  // family demo (Spanish): routines (the demo's and the family showcase screen's), meals, rewards, grown-ups' names
  const family = new Set(['Mamá', 'Papá', 'Abuela Carmen']);
  for (const m of (src + read('web/display/showcase/family.ts')).matchAll(/\['m_\w+', '(?:morning|afternoon|evening|any)', '[^']+', '([^']+)'/g)) family.add(m[1]);
  for (const m of src.matchAll(/(?:breakfast|lunch|snack|dinner): '([^']+)'/g)) family.add(m[1]);
  for (const m of src.matchAll(/\{ id: 'rw_\w+', title: '([^']+)'/g)) family.add(m[1]);
  for (const m of src.matchAll(/\bF\('([^']+)'\)/g)) family.add(m[1]);
  assert.ok(family.has('Leer 20 minutos') && family.has('Un set de construcción') && family.has('Sacar al perro'), `${family.size} family strings`);
  assert.deepEqual([...family].filter((s) => !DEMO_FAMILY_EN[s]?.trim() || !DEMO_FAMILY_PT[s]?.trim()), [], 'English and Portuguese family strings');
  for (const s of family) strings.add(s);
  strings.delete('English');
  assert.ok(strings.size > 150, `${strings.size} demo strings`);
  const missing = [...strings].filter((s) => !DEMO_MORE[s] || DEMO_MORE[s].length !== 3 || DEMO_MORE[s].some((v) => !v));
  assert.deepEqual(missing, []);
  // German has its own map (DEMO_DE)
  assert.deepEqual([...strings].filter((s) => typeof DEMO_DE[s] !== 'string' || !DEMO_DE[s].trim()), [], 'German demo strings');
  // and Catalan too (DEMO_CA)
  assert.deepEqual([...strings].filter((s) => typeof DEMO_CA[s] !== 'string' || !DEMO_CA[s].trim()), [], 'Catalan demo strings');
  assert.deepEqual([...strings].filter((s) => !DEMO_FR[s]?.trim() || !DEMO_IT[s]?.trim()), [], 'French and Italian demo strings');
  assert.equal(DEMO_NEWS.nl.length, 6);
  assert.equal(DEMO_NEWS.da.length, 6);
  assert.equal(DEMO_NEWS.pl.length, 6);
  assert.equal(DEMO_NEWS.de.length, 6);
  assert.equal(DEMO_NEWS.ca.length, 6);
  assert.equal(DEMO_NEWS.fr.length, 6);
  assert.equal(DEMO_NEWS.it.length, 6);
});

test('language files: no em dashes, no DAKboard', () => {
  for (const f of ['web/admin/i18n-dict-nl.ts', 'web/admin/i18n-dict-da.ts', 'web/admin/i18n-dict-pl.ts', 'web/admin/i18n-dict-de.ts', 'web/admin/i18n-dict-ca.ts', 'web/admin/i18n-dict-fr.ts', 'web/admin/i18n-dict-it.ts', 'web/admin/i18n-dict-phone.ts', 'web/admin/i18n-dict-family.ts', 'web/display/mock-text.ts', 'web/shared/i18n.ts', 'server/core/lib/i18n.js', 'server/core/iconRules.js', 'scripts/demo.js']) {
    const s = read(f);
    assert.doesNotMatch(s, /—/, `em dash in ${f}`);
    // the Spanish keys are the existing source strings; only the values are checked
    const values = /i18n-dict-(nl|da|pl|de|ca|fr|it|family)\.ts$/.test(f) ? [...s.matchAll(/^ {2}'(?:[^'\\]|\\.)*': ('(?:[^'\\]|\\.)*'|"[^"]*"),$/gm)].map((m) => m[1]).join('\n') : s;
    assert.doesNotMatch(values, /dakboard/i, f);
  }
});

test('Polish: three count forms in the admin and the family tables, every "few" form a real count key', ts, async () => {
  globalThis.document ??= { documentElement: {} };
  const i18n = await import('../../web/admin/i18n.ts');
  try {
    i18n.setLang('pl');
    assert.equal(i18n.t('{n} pantallas', { n: 1 }), '1 ekran');
    assert.equal(i18n.t('{n} pantallas', { n: 2 }), '2 ekrany');
    assert.equal(i18n.t('{n} pantallas', { n: 5 }), '5 ekranów');
    assert.equal(i18n.t('{n} pantallas', { n: 12 }), '12 ekranów');
    assert.equal(i18n.t('{n} pantallas', { n: 22 }), '22 ekrany');
    assert.equal(i18n.t('{n} minutos', { n: 1 }), '1 minuta');
    assert.equal(i18n.t('{n} minutos', { n: 3 }), '3 minuty');
    assert.equal(i18n.t('{n} minutos', { n: 5 }), '5 minut');
    assert.equal(i18n.t('{n} días', { n: 1 }), '1 dzień');
    assert.equal(i18n.t('{n} días', { n: 2 }), '2 dni');
    assert.equal(i18n.t('{n} días', { n: 5 }), '5 dni');
    assert.equal(i18n.t('{n} estrellas', { n: 3 }), '3 gwiazdki');
    assert.equal(i18n.t('Guardar'), 'Zapisz');
    assert.equal(i18n.pluralForm(4), 'few');
    assert.equal(i18n.pluralForm(14), 'other');
    assert.equal(i18n.locale(), 'pl-PL');
    assert.equal(i18n.browserLang(['pl-PL']), 'pl');
    assert.equal(i18n.formatDuration(3 * 3600 + 5 * 60), '3 h 5 min');
    // a key with no Polish value yet: the English one
    const saved = plMod.PL.Cerrar;
    delete plMod.PL.Cerrar;
    try {
      assert.equal(i18n.t('Cerrar'), dict.EN.Cerrar);
    } finally {
      plMod.PL.Cerrar = saved;
    }
    i18n.setLang('es');
    assert.equal(i18n.pluralForm(3), 'other');
  } finally {
    i18n.setLang('es');
  }
  // ages: "kończy 1 rok", "kończy 3 lata", "kończy 5 lat"
  i18n.setLang('pl');
  try {
    assert.equal(i18n.t('cumple {n}', { n: 1 }), 'kończy 1 rok');
    assert.equal(i18n.t('cumple {n}', { n: 23 }), 'kończy 23 lata');
    assert.equal(i18n.t('cumple {n}', { n: 12 }), 'kończy 12 lat');
  } finally {
    i18n.setLang('es');
  }
  const counts = new Set(Object.keys(dict.EN).filter((k) => /\{n\}/.test(k)));
  // A Polish count row with a noun after {n} needs a "few" twin, unless that word reads the same for 2-4 and 5+
  // (genitive after a preposition, "dni", units, a label-first form).
  const fewKeys = new Set([...Object.keys(plMod.PL_FEW), ...Object.keys(family.PL_FEW_FAMILY)]);
  const invariant = new Set(['dni', 'wiadomości', 'z', 'znaków', 'zdjęć', 'ekranów', 'miejsc', 'więcej', 's', 'h', 'min', '%', '⭐']);
  for (const [k, v] of Object.entries({ ...plMod.PL, ...family.PL_FAMILY })) {
    if (!counts.has(k) || fewKeys.has(k)) continue;
    const word = v.match(/\{n\}\s*([^\s{}.,:;()·]+)/)?.[1];
    if (word) assert.ok(invariant.has(word), `PL_FEW needs a "few" form for: ${k} (${v})`);
  }
  for (const [name, few] of [['PL_FEW', plMod.PL_FEW], ['PL_FEW_FAMILY', family.PL_FEW_FAMILY]]) {
    for (const [k, v] of Object.entries(few)) {
      assert.ok(counts.has(k), `${name}: ${k} is not a count key`);
      assert.equal(holes(v), holes(k), `${name} placeholders: ${k}`);
    }
  }
});

test('Polish: dates with the month in the genitive, Monday first, "Ndz" for Sunday, decimal comma', ts, () => {
  assert.equal(shared.formatDateLine('pl', '2026-10-12', 'weekday_d_month'), 'Poniedziałek, 12 października');
  assert.equal(shared.formatDateLine('pl', '2026-10-12', 'weekday_month_d'), 'Poniedziałek, październik 12');
  assert.equal(shared.formatDatePattern('pl', '2026-10-12', '{dddd} {d} {mmmm}'), 'Poniedziałek 12 października');
  assert.equal(shared.formatDatePattern('pl', '2026-10-12', '{mmmm} {yyyy}'), 'październik 2026');
  assert.equal(shared.formatDatePattern('pl', '2026-10-11', '{ddd} {d}'), 'Ndz 11');
  assert.equal(shared.monthName('pl', 10), 'Październik');
  assert.deepEqual(shared.weekdayNames('pl', 1), ['Pon', 'Wt', 'Śr', 'Czw', 'Pt', 'Sob', 'Ndz']);
  assert.equal(shared.formatDateLine('es', '2026-10-12', 'weekday_d_month'), 'Lunes, 12 de octubre');
  assert.equal((1234.5).toLocaleString(shared.LOCALES.pl), '1234,5');
  // the display's count keys: "few" twins for 2-4, 22-24…
  assert.equal(shared.t('pl', 'kidsEventsLeft', { n: 3 }), 'Jeszcze 3 wydarzenia dziś');
  assert.equal(shared.t('pl', 'kidsEventsLeft', { n: 5 }), 'Jeszcze 5 wydarzeń dziś');
  assert.equal(shared.t('pl', 'kidsEventsLeft', { n: 13 }), 'Jeszcze 13 wydarzeń dziś');
  assert.equal(shared.t('pl', 'kidsEventsLeft', { n: 23 }), 'Jeszcze 23 wydarzenia dziś');
  assert.equal(shared.t('pl', 'inDays', { n: 3 }), 'Za 3 dni');
  assert.equal(shared.formatCountdown('pl', 25 * 60000), 'Za 25 min');
});

test('Polish: weather, wind, private mode titles and backup summaries on the server', () => {
  assert.equal(wmoDescription(0, 'pl'), 'Bezchmurnie');
  assert.equal(wmoDescription(95, 'pl'), 'Burza');
  for (const code of [0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 68, 69, 71, 73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99]) {
    assert.ok(wmoDescription(code, 'pl'), `pl ${code}`);
  }
  assert.equal(windDirLabel(225, 'pl'), 'SW');
  assert.equal(serverT('busy', 'pl'), 'Zajęte');
  assert.equal(serverT('blocked', 'pl'), 'Niedostępne');
  assert.equal(countNoun(1, 'screen', 'pl'), '1 ekran');
  assert.equal(countNoun(3, 'screen', 'pl'), '3 ekrany');
  assert.equal(countNoun(5, 'screen', 'pl'), '5 ekranów');
  assert.equal(countNoun(12, 'source', 'pl'), '12 źródeł');
  assert.equal(countNoun(24, 'iconRule', 'pl'), '24 reguły ikon');
  assert.equal(countChanged(2, 'screen', 'pl'), 'zmienione: 2');
  assert.equal(summaryWord('unchanged', 'pl'), 'bez zmian');
});

test('Polish: rental and birthday titles, quick-add holidays for Poland', async () => {
  const rules = await import('../rules.js');
  assert.deepEqual(rules.normalizeAirbnbTitle('Niedostępne', '', 'pl'), { title: 'Niedostępne', blocked: true, emoji: '' });
  assert.equal(rules.normalizeAirbnbTitle('Rezerwacja', 'Gość: Jan Kowalski', 'pl').title, 'Rezerwacja · Jan Kowalski');
  assert.deepEqual(rules.guestBreakdown('Dorośli: 2\nDzieci: 1\nNiemowlęta: 0\nZwierzęta: 1'), { adults: 2, children: 1, infants: 0, pets: 1 });
  assert.equal(rules.tidyTitle('Urodziny: Ania', { emoji: '🎂' }), 'Ania');
  // the name after "Urodziny" is in the genitive ("Urodziny Ani"), so that title stays whole
  assert.equal(rules.tidyTitle('Urodziny Ani', { emoji: '🎂' }), 'Urodziny Ani');
  assert.match(read('web/admin/util.ts'), /cc: 'PL', flag: '🇵🇱', name: 'Festivos de Polonia', url: 'https:\/\/calendar\.google\.com\/calendar\/ical\/en\.polish%23holiday/);
});

test('Polish: ł folds to l, so "pilka" finds "piłka" and slugs keep the letter', async () => {
  const { fold } = await import('../core/lib/text.js');
  const { slugify } = await import('../core/validate.js');
  assert.equal(fold('Łódź'), 'lodz');
  assert.equal(slugify('Łazienka'), 'lazienka');
  assert.equal(findKeyword(DEFAULT_ICON_RULES, 'Mecz piłki nożnej')?.rule.emoji, findKeyword(DEFAULT_ICON_RULES, 'Mecz pilki noznej')?.rule.emoji);
});

test('family access (#16): every row has a value in every column, with the same {placeholders}, and no em dash', ts, () => {
  // [es, en, pt, nl, da, pl, de, ca]: the phone page (web/member/i18n.ts) reads the column of each language
  assert.ok(access.ROWS_ACCESS_ALL.length > 100);
  const keys = new Set();
  for (const row of access.ROWS_ACCESS_ALL) {
    assert.equal(row.length, 8, row[0]);
    assert.ok(!keys.has(row[0]), `twice: ${row[0]}`);
    keys.add(row[0]);
    for (const v of row) {
      assert.ok(typeof v === 'string' && v.trim(), `empty value for ${row[0]}`);
      assert.equal(holes(v), holes(row[0]), `placeholders of ${row[0]}: ${v}`);
      assert.doesNotMatch(v, /—/, v);
    }
  }
  for (const l of shared.LANGS) if (!['es', 'fr', 'it'].includes(l)) assert.ok(['en', 'pt', 'nl', 'da', 'pl', 'de', 'ca'].includes(l), `no family access column for ${l}`);
  // the admin's own wording: "private mode", never "privacy mode"
  assert.ok(access.ROWS_ACCESS_ALL.every((r) => !/privacy mode/i.test(r[1])));
});

test('own lists: the shared texts of the phone and the admin, and the aisles, in every language', ts, async () => {
  const { ROWS } = await import('../../web/lists/i18n.ts');
  const { AISLE_NAMES, AISLE_EMOJI } = await import('../../web/shared/aisles.ts');
  const { AISLES } = await import('../core/aisleWords.js');
  const keys = new Set(ROWS.map((r) => r[0]));
  assert.equal(keys.size, ROWS.length, 'a row twice');
  for (const row of ROWS) {
    assert.equal(row.length, 10, row[0]);
    for (const v of row) {
      assert.ok(v.trim(), `empty value for ${row[0]}`);
      assert.equal(holes(v), holes(row[0]), `placeholders of ${row[0]}: ${v}`);
      assert.doesNotMatch(v, /—/, v);
    }
  }
  // every text the shared lists ask for has a row
  for (const m of read('web/lists/Lists.tsx').matchAll(/\btr\((?:shopping \? )?'((?:[^'\\]|\\.)*)'(?: : '((?:[^'\\]|\\.)*)')?/g)) for (const k of [m[1], m[2]]) if (k) assert.ok(keys.has(k), k);
  for (const l of shared.LANGS) assert.deepEqual(AISLES.filter((a) => !AISLE_NAMES[l][a] || !AISLE_EMOJI[a]), [], l);
});

test('Home Assistant and Android: the French and Italian files have every text of the English ones', () => {
  const holesOf = (v) => (v.match(/\{\w+\}|%\d\$[sd]/g) ?? []).sort().join();
  const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[p + k, holesOf(v)]] : flat(v, `${p}${k}.`)));
  const ha = (l) => flat(JSON.parse(read(`homeassistant/integration/custom_components/marco/translations/${l}.json`)));
  const keys = (l) => [...read(`homeassistant/app/marco/translations/${l}.yaml`).matchAll(/^( *[\w/]+):/gm)].map((m) => m[1]);
  const app = (d) => [...read(`apps/android/app/src/main/res/${d}/strings.xml`).matchAll(/<string name="(\w+)">([^<]*)/g)].map((m) => [m[1], holesOf(m[2])]);
  for (const l of ['fr', 'it']) {
    assert.deepEqual(ha(l), ha('en'), l);
    assert.deepEqual(keys(l), keys('en'), l);
    assert.deepEqual(app(`values-${l}`), app('values'), l);
  }
});
