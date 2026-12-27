// The pure parts behind the compact pages: which words of an icon rule are the admin's own (web/admin/iconWordLangs.ts),
// why a calendar failed in words (web/admin/sourceError.ts) and the change history as text (web/admin/historyText.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ICON_RULES from '../core/iconRules.js';
import { loadWebModules } from './webModules.js';

globalThis.document ??= { documentElement: {} };
const [words, errors, history, i18n] = await loadWebModules('/web/admin/iconWordLangs.ts', '/web/admin/sourceError.ts', '/web/admin/historyText.ts', '/web/admin/i18n.ts');
const LANGS = ['es', 'en', 'pt', 'nl', 'da', 'pl', 'de', 'ca', 'fr', 'it'];

test('icon words: every default word has a language, and every rule has words of its own in each language', () => {
  assert.deepEqual(ICON_RULES.flatMap((r) => r.match).filter((w) => !words.wordLangs(w)), []);
  for (const r of ICON_RULES) for (const l of LANGS) assert.ok(words.splitWords(r.match, l).own.length, `${r.id} in ${l}`);
});

test('icon words: the admin language first, a typed word counts as own, and an edit keeps every other word in its place', () => {
  const all = ['tren', 'train', 'mi palabra', 'zug', 'estación de tren'];
  const es = words.splitWords(all, 'es');
  assert.deepEqual(es, { own: ['tren', 'mi palabra', 'estación de tren'], other: ['train', 'zug'] });
  assert.deepEqual(words.splitWords(all, 'de').own, ['mi palabra', 'zug']);
  // one removed and one added in the first group
  assert.deepEqual(words.mergeWords(all, es.own, ['tren', 'estación de tren', 'ave']), ['tren', 'train', 'zug', 'estación de tren', 'ave']);
  // a word that is already in the other group is not repeated
  assert.deepEqual(words.mergeWords(all, es.own, [...es.own, 'Zug']), all);
});

test('calendar errors: a sentence for what the server sends, with its own message as the detail', () => {
  i18n.setLang('en');
  const say = (e) => errors.sourceErrorText(e).text;
  assert.match(say('HTTP 404'), /404/);
  assert.match(say('HTTP 403'), /denied/i);
  assert.match(say('Timeout (15s)'), /too long/i);
  assert.match(say('Not an iCalendar file (missing BEGIN:VCALENDAR)'), /does not return a calendar/);
  assert.match(say('No refresh token for ana@example.com; reconnect the account'), /Link it again/);
  assert.match(say('DEPTH_ZERO_SELF_SIGNED_CERT: self-signed certificate'), /certificate/);
  assert.match(say('ENOTFOUND: getaddrinfo ENOTFOUND cal.example'), /No address/);
  assert.deepEqual(errors.sourceErrorText('blocked_url').detail, null);
  assert.equal(errors.sourceErrorText('Something odd').detail, 'Something odd');
  assert.ok(errors.sourceErrorText('').text);
});

test('history text: values in words, things that repeat counted once, a long change by screen', () => {
  i18n.setLang('en');
  const kind = (k) => ({ 'clock.digital': 'Reloj digital' })[k] ?? k;
  const moved = { op: 'changed', list: 'canvas.items', name: '', kind: 'clock.digital', fields: [{ field: '*.pos' }] };
  const blocks = history.historyBlocks([
    { area: 'screens', screen: 'Hall', what: 'removed' },
    { area: 'screens', screen: 'Kitchen', section: 'screen', what: 'changed', items: [{ op: 'value', field: 'screen.theme', from: 'dark', to: 'light' }, { op: 'value', field: 'screen.touch', from: null, to: true }], more: 2 },
    { area: 'screens', screen: 'Kitchen', section: 'canvas', what: 'changed', items: [moved, moved], more: 0 },
    { area: 'calendar', what: 'changed', items: [{ op: 'changed', list: 'calendar.sources', name: 'School', fields: [{ field: '*.enabled', from: true, to: false }] }], more: 0 },
  ], kind);
  assert.equal(blocks[0].screen, 'removed');
  assert.deepEqual(blocks[1].lines, [{ op: 'chg', text: 'Theme', from: 'Dark', to: 'Light' }, { op: 'chg', text: 'Touch screen', from: 'no', to: 'yes' }]);
  assert.equal(blocks[1].more, 2);
  assert.equal(blocks[2].lines.length, 1);
  assert.match(blocks[2].lines[0].text, /^Digital clock · .*×2$/);
  assert.deepEqual([blocks[3].lines[0].from, blocks[3].lines[0].to], ['yes', 'no']);
  assert.match(history.historySummary(blocks), /^Screen removed: Hall, Kitchen \(.+, .+\), Calendars$/);
});
