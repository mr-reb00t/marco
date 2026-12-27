// Text from outside (calendars, news, documents, headers, answers of other servers) is read in a time that grows with
// its length and not with its square: long runs of what the expressions look for, with a time limit. A new reader of
// outside text goes in READERS.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultConfig } from '../core/defaults.js';
import { cleanNotes } from '../core/eventNotes.js';
import { decodeEntities, stripHtml } from '../core/lib/text.js';
import { parseFeed } from '../core/newsParse.js';
import { normalizeAirbnbTitle, tidyTitleWhy, translateHoliday } from '../rules.js';
import { trimIcs } from '../core/icsLimits.js';
import { objectInfo } from '../core/icsEdit.js';
import { parseIcsText } from '../ics.js';
import { buildSourceEvents } from '../calendars.js';
import { readCalendars, readEvents, readMultistatus, readState } from '../core/caldavCore.js';
import { parseListing } from '../core/folderCore.js';
import { parseCap, parseMeteoalarm, parseNws } from '../core/warningsCore.js';
import { parseEntsoe, parseOmie } from '../core/pricesCore.js';
import { recipeItems } from '../core/mealListCore.js';
import { mealieOverlay } from '../core/mealieCore.js';
import { haEventToRaw, haTaskItems } from '../core/haLists.js';
import { todoistTaskItem } from '../core/todoist.js';
import { todoTaskItem } from '../core/microsoftGraph.js';
import { parseItem } from '../core/listsCore.js';
import { readEvents as eventsInText } from '../core/eventText.js';
import { IMPORT_LIMITS, failureOf, readAnswer } from '../core/eventImportCore.js';
import { MAX_CSV_BYTES, parseBirthdayCsv } from '../core/csv.js';
import { isMqttHost } from '../core/mqttCore.js';
import { safeText } from '../core/historyCore.js';
import { redactSecrets } from '../core/activityCore.js';
import { sanitizeFilename } from '../core/imageInfo.js';
import { parseChallenge } from '../cameras.js';
import { shortUserAgent } from '../displays.js';
import { MAX_PASSWORD, passwordProblem } from '../lib/password.js';

/** Each of these takes under 160 ms here; what grows with the square takes from seconds to days. */
const LIMIT_MS = 1500;

const UNITS = [
  ' ', '\t', '\n', '\r', '\n ', ' \n', 'a ', '<', '<a', '<a ', '</', '<img ', '<img src=', '<img src="', '<script', '<script>', '<style ', '<head>', '<!--', '<li ', '<br', '<![CDATA[', ']]>',
  '"', "'", '""', '="', 'a="', 'a=', '0', '1 ', '1.', '1,', '12:', '-', ' - ', '.', '. ', ',', ', ', ';', ':', '(', ')', '((', '() ', '[', ']', '{', '}', '{"', '&', '&#', '&amp;', '&lt;', '/', '//',
  '\\', '\\"', '\\n', '@', 'a@', 'a.', 'a', 'A', 'x-', '_', '=', '*', '```', '``` ', 'http://', 'https://a', '😀', 'é', '\u0301', 'BEGIN:', 'Guest', 'nombre\n', 'invalid ', 'Version/1', 'x2 ', '10 am ', 'monday ', 'lunes, ', '1 de ', '3 may ',
];
const BEFORE = ['', 'x', '1'];
const AFTER = ['', '!', ' y birthday'];

const rss = (s) => `<rss><channel><title>t</title><item><title><![CDATA[${s}]]></title><description><![CDATA[${s}]]></description></item></channel></rss>`;
const ics = (s) => `BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20270101T100000Z\r\nSUMMARY:${s}\r\nDESCRIPTION:${s}\r\nX-A:${s}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n`;
const dav = (s) => `<d:multistatus xmlns:d="DAV:"><d:response><d:href>/${s}</d:href><d:propstat><d:prop><d:getetag>${s}</d:getetag><d:displayname>${s}</d:displayname></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response></d:multistatus>`;
const place = { source: 'meteoalarm', country: 'ES', areas: ['ma:ES000'] };
const { calendar } = defaultConfig();
const anyRule = [{ id: 'r', enabled: true, action: 'hide', match: 'zzz', matchMode: 'contains', field: 'any', sourceIds: [] }];
const build = (kind) => (s) => buildSourceEvents(Array.from({ length: 20 }, (_, i) => ({ uid: 'a', title: s, description: s, location: s, allDay: true, start: `2027-01-${10 + i}`, end: `2027-01-${11 + i}` })),
  { id: 'c', type: 'google', kind, color: '#112233' }, { rules: calendar.iconRules, eventRules: anyRule, from: '2027-01-01', to: '2027-02-28', tz: 'UTC', lang: 'es' });
const quiet = (fn) => (s) => { try { return fn(s); } catch { return null; } };

/** name → [longest text it is ever given, reader] */
const READERS = {
  cleanNotes: [100_000, cleanNotes],
  stripHtml: [100_000, stripHtml],
  decodeEntities: [100_000, decodeEntities],
  'a news feed': [100_000, (s) => parseFeed(rss(s))],
  'a news feed that is not XML': [100_000, (s) => parseFeed(`<rss>${s}`)],
  'an event of a calendar': [100_000, (s) => trimIcs(ics(s), '2027-01-01')],
  'a calendar': [100_000, (s) => trimIcs(`BEGIN:VCALENDAR\n${s}`, '2027-01-01')],
  'an object of CalDAV': [100_000, (s) => objectInfo(ics(s), 'UTC')],
  'events drawn': [20_000, build('generic')],
  'birthdays drawn': [20_000, build('birthdays')],
  'bookings drawn': [20_000, build('airbnb')],
  'holidays drawn': [20_000, build('holidays')],
  'a birthday': [500, (s) => tidyTitleWhy(s, { emoji: '🎂' })],
  'a booking': [20_000, (s) => normalizeAirbnbTitle(s.slice(0, 500), s, 'es')],
  'a booking with a picture': [20_000, (s) => normalizeAirbnbTitle(`🏠 ${s.slice(0, 500)}`, s, 'es')],
  'a holiday': [500, (s) => translateHoliday(s, 'es')],
  'an answer of CalDAV': [100_000, (s) => { const r = readMultistatus(dav(s)); readEvents(r); readState(r); readCalendars(r); }],
  'an answer that is not XML': [100_000, (s) => readMultistatus(`<d:multistatus>${s}`)],
  'a list of WebDAV': [100_000, (s) => parseListing(dav(s), 'https://nas.lan/dav/')],
  'a CAP warning': [100_000, (s) => parseCap(`<alert><info><language>en</language><event>${s}</event><description>${s}</description></info></alert>`)],
  'a MeteoAlarm feed': [100_000, (s) => parseMeteoalarm(`<feed><entry><cap:geocode><value>x</value></cap:geocode><title>${s}</title></entry><entry>${s}</entry></feed>`, place, { codes: new Map([['x', 'ma:ES000']]), lat: 1, lon: 1 })],
  'a warning of NWS': [100_000, (s) => parseNws(JSON.stringify({ features: [{ properties: { status: 'Actual', event: s, areaDesc: s, description: s, onset: '2027-01-01T00:00:00Z', ends: '2027-01-02T00:00:00Z' } }] }), { areas: ['nws:X'] })],
  'prices of ENTSO-E': [100_000, parseEntsoe],
  'prices of OMIE': [100_000, (s) => parseOmie(s, { id: 'ES' })],
  'a recipe': [100_000, (s) => recipeItems({ recipeIngredient: [{ note: s }, { food: { name: s }, quantity: 2, unit: { name: s } }] })],
  'a meal plan': [100_000, (s) => mealieOverlay([{ date: '2027-01-01', entryType: 'dinner', title: s, text: s }])],
  'an item of a list': [100_000, parseItem],
  'an event of Home Assistant': [100_000, (s) => haEventToRaw({ summary: s, description: s, location: s, uid: s, start: '2027-01-01', end: '2027-01-02' })],
  'a task of Home Assistant': [100_000, (s) => haTaskItems([{ uid: s, summary: s, due: s, status: 'needs_action' }], 'UTC')],
  'a task of Todoist': [100_000, (s) => todoistTaskItem({ id: '1', content: s, due: { date: s, string: s } }, 'UTC')],
  'a task of Microsoft': [100_000, (s) => todoTaskItem({ id: '1', title: s, status: 'notStarted' })],
  'a document': [IMPORT_LIMITS.textChars, (s) => eventsInText(s, { today: '2027-01-01', lang: 'es' })],
  'a document in German': [IMPORT_LIMITS.textChars, (s) => eventsInText(`Elternabend am 3. Mai um 19 Uhr ${s}`, { today: '2027-01-01', lang: 'de' })],
  'the answer of a model': [IMPORT_LIMITS.answerBytes, (s) => readAnswer(s, { today: '2027-01-01' })],
  'a refusal of a provider': [100_000, (s) => failureOf(500, s, { images: true })],
  'a list of birthdays': [MAX_CSV_BYTES, (s) => parseBirthdayCsv(s)],
  'a name of a broker': [100_000, isMqttHost],
  'a name in the history': [100_000, safeText],
  'a line of the log': [100_000, redactSecrets],
  'a file name': [20_000, sanitizeFilename],
  'a WWW-Authenticate': [16_000, parseChallenge],
  'a User-Agent': [16_000, shortUserAgent],
  'a password': [MAX_PASSWORD, (s) => passwordProblem(s)],
};

for (const [name, [size, read]] of Object.entries(READERS)) {
  test(`${name}: long runs in a short time`, () => {
    const slow = [];
    let most = [0];
    for (const unit of UNITS) {
      const run = unit.repeat(Math.ceil(size / unit.length)).slice(0, size - 20);
      for (const [a, b] of unit.length === 1 ? BEFORE.flatMap((x) => AFTER.map((y) => [x, y])) : [['', ''], ['x', ' y birthday']]) {
        const at = performance.now();
        quiet(read)(a + run + b);
        const ms = Math.round(performance.now() - at);
        if (ms > most[0]) most = [ms, a, unit, b];
        if (ms > LIMIT_MS) slow.push(`${JSON.stringify(a)} + ${JSON.stringify(unit)}… + ${JSON.stringify(b)}: ${ms} ms`);
        if (slow.length > 2) break;
      }
      if (slow.length > 2) break;
    }
    if (process.env.DEBUG) console.log(name, JSON.stringify(most));
    assert.deepEqual(slow, []);
  });
}

test('an MQTT host is checked in a short time, and the names it takes are the same', () => {
  const at = performance.now();
  assert.equal(isMqttHost(`${'a'.repeat(200)}!`), false);
  assert.ok(performance.now() - at < LIMIT_MS);
  for (const ok of ['broker', 'broker.lan', 'core-mosquitto', 'my_broker.home.arpa', '192.168.1.5', 'fd00::1', 'broker.lan.', `${'a'.repeat(63)}.lan`]) assert.equal(isMqttHost(ok), true, ok);
  for (const bad of ['', '-a', 'a..b', 'a b', 'mqtt://a', `${'ab.'.repeat(90)}lan`]) assert.equal(isMqttHost(bad), false, bad);
});

test('a calendar full of what node-ical looks for is read in a short time', async () => {
  const day = 'DTSTART:20270101T100000';
  const many = (n, f) => Array.from({ length: n }, (_, i) => f(i)).join('\r\n');
  const texts = {
    'events without a zone': many(60_000, (i) => `BEGIN:VEVENT\r\nUID:${i}\r\n${day}\r\nEND:VEVENT`),
    'categories': `BEGIN:VEVENT\r\nUID:a\r\n${day}\r\n${many(300_000, () => 'CATEGORIES:a')}\r\nEND:VEVENT`,
    'components never closed': `${many(300_000, () => 'BEGIN:VEVENT')}\r\n${many(20_000, () => day)}`,
    'dates left out': `BEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20270101\r\nRRULE:FREQ=DAILY\r\n${many(300_000, () => 'EXDATE;VALUE=DATE:20270102')}\r\nEND:VEVENT`,
    'one line of dates left out': `BEGIN:VEVENT\r\nUID:a\r\nDTSTART;VALUE=DATE:20270101\r\nRRULE:FREQ=DAILY\r\nEXDATE;VALUE=DATE:${many(1, () => '20270102,'.repeat(500_000))}\r\nEND:VEVENT`,
    'a long rule': `BEGIN:VEVENT\r\nUID:a\r\n${day}\r\nRRULE:FREQ=DAILY;BYHOUR=${'1,'.repeat(1_000_000)}1\r\nEND:VEVENT`,
    'one event many times': many(60_000, (i) => `BEGIN:VEVENT\r\nUID:a\r\nRECURRENCE-ID:2027010${1 + (i % 9)}T100000Z\r\n${day}\r\nEND:VEVENT`),
    'zones': `${many(5_000, (i) => `BEGIN:VTIMEZONE\r\nTZID:Customized Time Zone ${i}\r\nBEGIN:STANDARD\r\n${day}\r\nTZOFFSETFROM:+0200\r\nTZOFFSETTO:+0100\r\nEND:STANDARD\r\nEND:VTIMEZONE`)}\r\n${many(20_000, (i) => `BEGIN:VEVENT\r\nUID:${i}\r\nDTSTART;TZID=Customized Time Zone ${i}:20270101T100000\r\nEND:VEVENT`)}`,
    'rules that are none': many(20_000, (i) => `BEGIN:VEVENT\r\nUID:${i}\r\n${day}\r\nRRULE:FREQ=NEVER\r\nEND:VEVENT`),
    'one event that cannot be read, many times': many(20_000, () => `BEGIN:VEVENT\r\nUID:a\r\n${day}\r\nRRULE:FREQ=NEVER\r\nEND:VEVENT`),
    'folded lines': `BEGIN:VEVENT\r\nUID:a\r\n${day}\r\nDESCRIPTION:a\r\n${many(1_000_000, () => ' b')}\r\nEND:VEVENT`,
  };
  for (const [name, body] of Object.entries(texts)) {
    const at = performance.now();
    await parseIcsText(`BEGIN:VCALENDAR\r\n${body}\r\nEND:VCALENDAR\r\n`).catch(() => {});
    const ms = Math.round(performance.now() - at);
    if (process.env.DEBUG) console.log(name, ms);
    assert.ok(ms < 15_000, `${name}: ${ms} ms`);
  }
});
