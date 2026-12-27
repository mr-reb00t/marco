// What the form for events on a touch screen works out without a page (web/display/eventEditCore.ts, keyboardCore.ts):
// the days and hours that follow a change, the repeats, and that each language can be written with the on-screen
// keyboard. Also what the admin makes of a CalDAV address and of a CalDAV calendar that is not saved yet. The form in a
// browser is event-edit-browser.test.js; what the server does with a draft, calendar-write.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';
import { defaultConfig } from '../core/defaults.js';

const [form, keys, dav, util] = await loadWebModules('/web/display/eventEditCore.ts', '/web/display/keyboardCore.ts', '/web/admin/components/CalDavDialog.tsx', '/web/admin/util.ts');

test('another day or hour keeps how long the event lasts, over midnight too', () => {
  const f = form.newForm('2026-10-21', 'local', ['22:00', '23:30']);
  const late = form.withTime(f, 'start', '23:00');
  assert.deepEqual([late.date, late.startTime, late.endDate, late.endTime], ['2026-10-21', '23:00', '2026-10-22', '00:30']);
  const moved = form.withDay(late, '2026-12-31');
  assert.deepEqual([moved.date, moved.endDate, moved.endTime], ['2026-12-31', '2027-01-01', '00:30']);
  // an end before the start is the next day's; back after it, the same day's
  const over = form.withTime(f, 'end', '01:00');
  assert.deepEqual([over.endDate, over.endTime], ['2026-10-22', '01:00']);
  assert.deepEqual([form.withTime(over, 'end', '23:00').endDate], ['2026-10-21']);
  // today, the next whole hour, and never one that ends tomorrow
  assert.deepEqual(form.firstHour('2026-10-21', '2026-10-21', 9), ['10:00', '11:00']);
  assert.deepEqual(form.firstHour('2026-10-21', '2026-10-21', 23), ['22:00', '23:00']);
});

test('repeats: every day is a week with its seven days; one Marco cannot say stays as it is until another is picked', () => {
  const f = form.newForm('2026-10-21', 'local', ['10:00', '11:00']); // a Wednesday
  for (const c of ['none', 'daily', 'weekly', 'fortnight', 'monthly', 'yearly']) assert.equal(form.repeatChoice(form.withRepeat(f, c).repeat), c);
  const weekly = form.withRepeat(f, 'weekly');
  assert.deepEqual(form.daysOfWeek(weekly), [3]);
  const two = form.toggleWeekday(weekly, 5);
  assert.deepEqual(two.repeat.weekdays, [3, 5]);
  // the last day cannot be taken away, and back to the day it starts nothing is said
  assert.deepEqual(form.toggleWeekday(form.toggleWeekday(two, 5), 3).repeat.weekdays, []);
  const odd = { ...f, repeat: { freq: 'custom' } };
  assert.deepEqual(form.withDay(odd, '2026-10-22').repeat, { freq: 'custom' });
  // an event moved past the day it repeats until goes on for ever rather than never
  assert.equal(form.withDay({ ...weekly, repeat: { ...weekly.repeat, until: '2026-10-25' } }, '2026-11-02').repeat.until, null);
});

test('keyboard: each language writes its own letters, capitals too, without a key twice in a page', () => {
  const letters = {
    es: 'áéíóúüñ¿¡', en: 'éñ', pt: 'áâãàçéêíóôõú', nl: 'éëïöü', da: 'æøåé', pl: 'ąćęłńóśźż', de: 'äöüß', ca: 'àèéíïòóúüç·', fr: 'àâæçéèêëîïôœùûüÿ', it: 'àèéìòù',
  };
  for (const [lang, own] of Object.entries(letters)) {
    const page = (p, up) => keys.keyRows(lang, p, up);
    const typed = new Set(['letters', 'accents', 'signs'].flatMap((p) => page(p, false).flat()));
    for (const c of `abcdefghijklmnopqrstuvwxyz0123456789-.,:()'${own}`) assert.ok(typed.has(c), `${lang}: ${c}`);
    const upper = new Set(['letters', 'accents'].flatMap((p) => page(p, true).flat()));
    for (const c of own) assert.ok(upper.has(c.toUpperCase().length === 1 ? c.toUpperCase() : c), `${lang}: capital ${c}`);
    for (const p of ['letters', 'accents', 'signs']) {
      const flat = page(p, false).flat();
      assert.equal(new Set(flat).size, flat.length, `${lang} ${p}`);
      assert.ok(Math.max(...page(p, false).map((r) => r.length)) <= 11, `${lang} ${p}: too many keys in a row`);
    }
  }
  assert.equal(keys.variantsOf('E', 'es')[0], 'É');
});

test('admin: the CalDAV address as people type it, and a picked calendar is not asked for a URL', () => {
  assert.equal(dav.caldavUrlOf('nextcloud', 'nube.example.com/'), 'https://nube.example.com/remote.php/dav');
  assert.equal(dav.caldavUrlOf('nextcloud', 'http://192.168.1.5:8080/nextcloud'), 'http://192.168.1.5:8080/nextcloud/remote.php/dav');
  assert.equal(dav.caldavUrlOf('nextcloud', 'https://nube.example.com/remote.php/dav/'), 'https://nube.example.com/remote.php/dav/');
  assert.equal(dav.caldavUrlOf('other', 'http://10.0.0.2:5232'), 'http://10.0.0.2:5232');
  const c = defaultConfig();
  c.calendar.sources = [{ id: 'c_d', type: 'caldav', name: 'Familia', color: '#2a9d8f', emoji: '', kind: 'generic', enabled: true, refreshMin: 5, caldavAccount: 'cd_1', caldavUrl: 'https://x.example/cal/' }];
  assert.deepEqual(Object.entries(util.validateGlobal(c)), []);
});
