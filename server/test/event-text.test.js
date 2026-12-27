// The local date reader (core/eventText.js): letters in the eight languages, texts with nothing to find, and input made to
// be slow.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readEvents, foldSame, MAX_EVENTS } from '../core/eventText.js';
import { sanitizeDraft } from '../core/eventDraft.js';
import { LETTERS, NOTHING, TODAY } from './eventLetters.js';

/** An event's days, hours and rule as the letters write them. */
const whenOf = (e) => {
  const r = e.repeat;
  return e.date + (e.endDate === e.date ? '' : `..${e.endDate}`) + (e.allDay ? '' : ` ${e.startTime}${e.endTime && `-${e.endTime}`}`)
    + (r.freq === 'none' ? '' : ` ${r.freq}${r.weekdays.length ? `:${r.weekdays}` : ''}${r.until ? `>${r.until}` : ''}`);
};

describe('letters', () => {
  for (const l of LETTERS) {
    test(`${l.lang}: ${l.name}`, () => {
      const r = readEvents(l.text, { today: TODAY, lang: l.lang, monthFirst: l.monthFirst });
      assert.equal(r.lang, l.lang);
      assert.deepEqual(r.events.map(whenOf), l.events.map((e) => e[0]));
      r.events.forEach((e, i) => {
        assert.match(e.title, l.events[i][1]);
        if (l.events[i][2]) assert.match(e.location, l.events[i][2]);
        assert.ok(e.quote, 'says where it comes from');
        const { error } = sanitizeDraft(e, { today: TODAY });
        assert.equal(error, undefined, `a calendar takes it: ${whenOf(e)}`);
      });
    });
  }
});

test('the text says its own language when the household speaks another one', () => {
  const wrong = LETTERS.filter((l) => readEvents(l.text, { today: TODAY, lang: l.lang === 'en' ? 'es' : 'en' }).lang !== l.lang).map((l) => `${l.lang} ${l.name}`);
  assert.deepEqual(wrong, []);
});

test('no events where there are none', () => {
  for (const { lang, text } of NOTHING) assert.deepEqual(readEvents(text, { today: TODAY, lang }).events, [], text);
});

test('dates without a year: the weekday decides, a date just gone is not next year\'s', () => {
  const when = (text, today, lang = 'es') => readEvents(text, { today, lang }).events.map(whenOf);
  assert.deepEqual(when('Cena de empresa el viernes 8 de enero a las 21:00', '2026-12-27'), ['2027-01-08 21:00']);
  assert.deepEqual(when('Reunión el 12 de octubre a las 10:00', '2026-10-20'), []);
  assert.deepEqual(when('Reunión el 12 de febrero a las 10:00', '2026-10-20'), ['2027-02-12 10:00']);
  // 29 February only exists in 2028
  assert.deepEqual(when('Fiesta el 29 de febrero', '2026-10-20'), []);
});

test('folding keeps every position', () => {
  const s = 'Łódź, Straße, SØNDAG, Müll, İstanbul, ª, 👩‍👧 fête';
  assert.equal(foldSame(s.normalize('NFC')).length, s.normalize('NFC').length);
});

test('long and hostile texts end soon and give a bounded list', () => {
  const day = 'x el 12 de octubre a las 10:00\n\n';
  for (const text of ['1'.repeat(60_000), '12, '.repeat(20_000), 'informamos '.repeat(5000), '12 de octubre '.repeat(4000), '(,;: '.repeat(10_000), 'lunes y '.repeat(6000), '10-'.repeat(20_000), day.repeat(2000)]) {
    const t = performance.now();
    const { events } = readEvents(text, { today: TODAY, lang: 'es' });
    assert.ok(performance.now() - t < 3000, `${text.slice(0, 12)}…`);
    assert.ok(events.length <= MAX_EVENTS);
  }
});
