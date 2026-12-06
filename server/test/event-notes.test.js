// Notes of iCal, Google and Microsoft events on touch screens (#51): the description a calendar sends becomes a short
// plain text note (no HTML, no "how to join" block of a meeting invitation, at most 1000 characters), each calendar
// may keep its notes off (calendar.sources[].notes, stored only when off), and /api/events only carries notes to a
// screen with touch on that is not private now. Google and Microsoft are never called: a Google source's items come
// from its disk cache.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanNotes, NOTES_MAX } from '../core/eventNotes.js';
import { buildSourceEvents, googleToRaw } from '../calendars.js';
import { graphToRaw } from '../core/microsoftGraph.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { RULES } from './helpers.js';

const TZ = 'Europe/Madrid';
const opts = { rules: RULES, eventRules: [], from: '2026-03-01', to: '2026-03-31', tz: TZ, lang: 'en' };
const src = (type, over = {}) => ({ id: `c_${type}`, type, name: type, color: '#4ea8de', emoji: '', kind: 'generic', enabled: true, refreshMin: 5, ...over });
const raw = (description, over = {}) => ({ uid: 'u1', title: 'Dentist', description, location: '', allDay: true, start: '2026-03-10', end: '2026-03-11', ...over });

// ---------------------------------------------------------------- cleaning

test('cleanNotes: HTML becomes text with its line breaks, entities read, scripts and styles gone', () => {
  assert.equal(cleanNotes('<p>Bring the <b>insurance</b> card</p><p>Floor 2 &amp; room 5</p>'), 'Bring the insurance card\nFloor 2 & room 5');
  assert.equal(cleanNotes('Line one<br>Line two<br/><ul><li>milk</li><li>eggs</li></ul>'), 'Line one\nLine two\n• milk\n• eggs');
  assert.equal(cleanNotes('<div>Hi</div><script>alert(1)</script><style>p{color:red}</style>'), 'Hi');
  assert.equal(cleanNotes('<span>caf&eacute; &#233; &#x263A; &nbsp;ok</span>'), 'caf&eacute; é ☺ ok');
  // a tag that is only text stays text (the display escapes it)
  assert.equal(cleanNotes('Use a < b and c > d'), 'Use a < b and c > d');
  assert.equal(cleanNotes('&lt;img src=x onerror=alert(1)&gt;'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(cleanNotes('<p>&lt;img src=x onerror=alert(1)&gt;</p>'), '<img src=x onerror=alert(1)>');
  assert.equal(cleanNotes(''), '');
  assert.equal(cleanNotes(null), '');
  assert.equal(cleanNotes('   \n\n  '), '');
  assert.equal(cleanNotes('a\r\nb\n\n\n\n\nc'), 'a\nb\n\nc');
  assert.equal(cleanNotes('zero​width\u0007 bell'), 'zerowidth bell');
});

test('cleanNotes: the joining block of a Teams, Zoom or Google Meet invitation goes, the words before it stay', () => {
  const teams = 'Quarterly numbers, bring the laptop.\n\n________________________________________________________________________________\nMicrosoft Teams meeting\nJoin on your computer, mobile app or room device\nClick here to join the meeting<https://teams.microsoft.com/l/meetup-join/19%3ameeting_abc%40thread.v2/0?context=%7b%22Tid%22%3a%22x%22%7d>\nMeeting ID: 123 456 789\nPasscode: abc';
  assert.equal(cleanNotes(teams), 'Quarterly numbers, bring the laptop.');
  const teamsHtml = '<div>Agenda: budget</div><div>________________________________________________</div><div><b>Microsoft Teams</b> <a href="https://aka.ms/JoinTeamsMeeting">Need help?</a></div>';
  assert.equal(cleanNotes(teamsHtml), 'Agenda: budget');
  const zoom = 'Ana is inviting you to a scheduled Zoom meeting.\n\nJoin Zoom Meeting\nhttps://us02web.zoom.us/j/123?pwd=xyz\n\nMeeting ID: 123 4567\nOne tap mobile\n+1 555';
  assert.equal(cleanNotes(zoom), 'Ana is inviting you to a scheduled Zoom meeting.');
  const meet = 'Plan the trip\n\n-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::-\nJoin with Google Meet: https://meet.google.com/abc-defg-hij\nOr dial: +34 900\nLearn more about Meet at: https://support.google.com/a/users/answer/9282720\nPlease do not edit this section.\n-::~:~::~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~:~::-';
  assert.equal(cleanNotes(meet), 'Plan the trip');
  // only the block: an invitation with nothing before it has no note
  assert.equal(cleanNotes('Join Zoom Meeting\nhttps://zoom.us/j/1'), '');
  // a Google holiday calendar's hint
  assert.equal(cleanNotes('Observance\nTo hide observances, go to Google Calendar Settings > Holidays in Spain'), 'Observance');
});

test('cleanNotes: long web addresses are shortened to their host, the note is cut at a word at 1000 characters', () => {
  assert.equal(cleanNotes('See https://example.com/a'), 'See https://example.com/a');
  assert.equal(cleanNotes('Tickets: https://tickets.example.org/order/12345678901234567890/details?ref=newsletter&utm=x'), 'Tickets: tickets.example.org/…');
  const long = 'word '.repeat(400);
  const out = cleanNotes(long);
  assert.ok(out.length <= NOTES_MAX, String(out.length));
  assert.ok(out.endsWith('…'));
  assert.ok(!/\s…$/.test(out));
  assert.equal(cleanNotes('x'.repeat(5000)).length, NOTES_MAX);
  assert.equal(NOTES_MAX, 1000);
});

// ---------------------------------------------------------------- events

test('iCal, Google and Microsoft events carry their cleaned notes; a calendar with notes off and Marco\'s own as before', () => {
  const [ics] = buildSourceEvents([raw('<p>Bring the card</p>')], src('ics'), opts);
  assert.equal(ics.description, 'Bring the card');
  const g = googleToRaw({ id: 'g1', status: 'confirmed', summary: 'Trip', description: 'Pack <b>light</b><br>Passport', start: { date: '2026-03-12' }, end: { date: '2026-03-13' } });
  const [google] = buildSourceEvents([g], src('google'), opts);
  assert.equal(google.description, 'Pack light\nPassport');
  const m = graphToRaw({ id: 'm1', subject: 'Sync', bodyPreview: 'Numbers first\r\n________________________________________________________________________________\r\nMicrosoft Teams meeting', start: { dateTime: '2026-03-12T10:00:00.0000000', timeZone: 'UTC' }, end: { dateTime: '2026-03-12T11:00:00.0000000', timeZone: 'UTC' }, isAllDay: false });
  const [ms] = buildSourceEvents([m], src('microsoft'), opts);
  assert.equal(ms.description, 'Numbers first');
  // nothing left after cleaning: no description at all
  const [empty] = buildSourceEvents([raw('Join Zoom Meeting\nhttps://zoom.us/j/1')], src('ics'), opts);
  assert.equal('description' in empty, false);
  // the calendar's switch off: no notes from it
  const [off] = buildSourceEvents([raw('<p>Bring the card</p>')], src('ics', { notes: false }), opts);
  assert.equal('description' in off, false);
  // Marco's own events keep what was typed (up to 1000 characters), HTML-looking text included
  const local = { id: 'local', type: 'local', name: 'Family', color: '#e76f51', emoji: '', kind: 'generic', enabled: true };
  const [own] = buildSourceEvents([raw('<b>as typed</b>')], local, opts);
  assert.equal(own.description, '<b>as typed</b>');
  const [ownLong] = buildSourceEvents([raw('y'.repeat(3000))], local, opts);
  assert.equal(ownLong.description.length, 1000);
  // the birthdays list has no notes to give
  const bd = { id: 'birthdays', type: 'birthdays', name: 'Birthdays', color: '#ff6f91', emoji: '🎂', kind: 'birthdays', enabled: true };
  const [b] = buildSourceEvents([raw('note')], bd, opts);
  assert.equal('description' in b, false);
});

test('calendar.sources[].notes: on unless turned off, stored only when off, anything else is reported', () => {
  const c = defaultConfig();
  const plain = validateConfig(c);
  assert.equal(plain.ok, true);
  assert.equal('notes' in plain.value.calendar.sources[0], false);
  assert.deepEqual(plain.value, defaultConfig());
  const on = defaultConfig();
  on.calendar.sources[0].notes = true;
  assert.equal('notes' in validateConfig(on).value.calendar.sources[0], false);
  const off = defaultConfig();
  off.calendar.sources[0].notes = false;
  const v = validateConfig(off);
  assert.equal(v.ok, true);
  assert.equal(v.value.calendar.sources[0].notes, false);
  const bad = defaultConfig();
  bad.calendar.sources[0].notes = 'no';
  const b = validateConfig(bad);
  assert.ok(b.errors.some((e) => e.path === 'calendar.sources[0].notes'), JSON.stringify(b.errors));
  assert.equal('notes' in b.value.calendar.sources[0], false);
});

// ---------------------------------------------------------------- what reaches a screen

test('/api/events: notes only for a screen with touch on, never while it is private, never from a calendar that keeps them off', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-notes-'));
  const realFetch = globalThis.fetch;
  globalThis.fetch = () => Promise.reject(new Error('no network in tests'));
  try {
    const store = await import('../store.js');
    store.initStore(dir);
    const { _resetPrivacy, applyPrivacy } = await import('../privacy.js');
    _resetPrivacy();
    const { displayEvents, withoutNotes } = await import('../routes/public.js');
    const cfg = structuredClone(store.getConfig());
    const g = (id, calendarId, over = {}) => ({ id, type: 'google', name: id, color: '#4ea8de', emoji: '', kind: 'generic', enabled: true, refreshMin: 1440, googleAccount: 'owner@example.com', googleCalendarId: calendarId, privacy: 'keep', ...over });
    cfg.calendar.sources = [g('c_home', 'home'), g('c_work', 'work', { notes: false })];
    cfg.localEvents.items = [{ id: 'l1', title: 'Pool', allDay: true, date: '2026-03-11', endDate: '2026-03-11', notes: 'Towels' }];
    cfg.screens[0].screen.touch = true;
    const { defaultScreenProfile } = await import('../core/defaults.js');
    cfg.screens.push(defaultScreenProfile({ id: 's_hall', slug: 'hall', name: 'Hall' }));
    const saved = store.saveConfig(cfg);
    assert.equal(saved.ok, true, JSON.stringify(saved.errors));
    const item = (id, summary, description) => ({ id, status: 'confirmed', summary, description, start: { date: '2026-03-10' }, end: { date: '2026-03-11' } });
    for (const [id, cal, it] of [['c_home', 'home', item('h1', 'Dentist', '<p>Bring the card</p>')], ['c_work', 'work', item('w1', 'Review', 'Secret project')]]) {
      fs.writeFileSync(path.join(store.paths.cache, `src_${id}.json`), JSON.stringify({ key: `google|owner@example.com|${cal}`, fetchedAt: Date.now(), window: { from: '2025-01-01', to: '2027-12-31' }, items: [it] }));
    }
    const notesOf = (r) => Object.fromEntries(r.events.map((e) => [e.title, e.description ?? null]));
    const now = store.getConfig();
    const [main, hall] = now.screens;
    // touch on: the home calendar's note, cleaned, and Marco's own; the work calendar keeps its notes
    const touch = await displayEvents(now, main, { from: '2026-03-01', to: '2026-03-31' });
    assert.deepEqual(notesOf(touch), { Dentist: 'Bring the card', Review: null, Pool: 'Towels' });
    // touch off: no notes at all, the rest the same
    const plain = await displayEvents(now, hall, { from: '2026-03-01', to: '2026-03-31' });
    assert.deepEqual(notesOf(plain), { Dentist: null, Review: null, Pool: null });
    assert.deepEqual(plain.events.map((e) => e.id), touch.events.map((e) => e.id));
    assert.ok(JSON.stringify(plain).length < JSON.stringify(touch).length);
    // private now: no notes, even from a calendar shown as it is
    applyPrivacy({ mode: 'on', screenIds: [main.id] });
    const priv = await displayEvents(store.getConfig(), main, { from: '2026-03-01', to: '2026-03-31' });
    assert.ok(priv.hash.startsWith('p'));
    assert.ok(priv.events.every((e) => !('description' in e)), JSON.stringify(priv.events));
    // (Marco's own events are shown as busy by default)
    assert.ok(priv.events.some((e) => e.busy));
    applyPrivacy({ mode: 'off', screenIds: [main.id] });
    // withoutNotes keeps the same list when nothing has notes
    const list = [{ id: 'a' }];
    assert.equal(withoutNotes(list), list);
    _resetPrivacy();
  } finally {
    globalThis.fetch = realFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
