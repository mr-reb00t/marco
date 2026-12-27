// The private iCal link of Marco's own calendar (B6): what it writes, Marco's own reader reads back the same; the link
// itself over HTTP: only the owner's calendar, ETag and 304, wrong links, a new link, what goes in.
import { describe, test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { feedEntries, feedText } from '../core/icsFeed.js';
import { expandBirthdays, expandLocalEvents } from '../core/localEvents.js';
import { redactSecrets } from '../core/activityCore.js';
import { exportSecrets, sanitizeImportedSecrets } from '../core/backupsCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { expandEvents, parseIcsText } from '../ics.js';
import { BAD_LIMIT, _resetFeed } from '../calendarFeed.js';
import { zonedMidnight } from '../core/lib/tz.js';

const item = (id, o) => ({ id, title: id, emoji: '', color: null, location: '', notes: '', allDay: false, date: '2026-01-13', endDate: '2026-01-13', startTime: '17:00', endTime: '18:30', exceptions: [], countdown: false, ...o, repeat: { freq: 'none', interval: 1, until: null, weekdays: [], ...(o.repeat ?? {}) } });

for (const tz of ['Europe/Madrid', 'America/New_York', 'Asia/Kolkata', 'UTC']) {
  test(`round trip in ${tz}: every kind of local event and birthday reads back as Marco draws it`, async () => {
    const real = process.env.TZ;
    process.env.TZ = tz; // the server runs in the household's zone (index.js)
    try {
      const c = defaultConfig();
      c.datetime.timezone = tz;
      c.localEvents.items = [
        item('one', { title: 'Cena; en casa, con «todos» \\ 🍲 y un título tan largo que la línea se parte por la mitad de una eñe', location: 'Calle Mayor, 3; 2º', notes: 'Primera línea\nSegunda, con coma' }),
        item('night', { startTime: '22:00', endTime: '02:00', endDate: '2026-01-14' }),
        item('allday', { allDay: true, startTime: '', endTime: '', endDate: '2026-01-15' }),
        item('weekly', { repeat: { freq: 'weekly' }, exceptions: ['2026-03-31', '2026-04-07'] }), // over both clock changes
        item('fortnight', { repeat: { freq: 'weekly', interval: 2, weekdays: [1, 4], until: '2026-11-30' } }),
        item('starts-later', { date: '2026-01-14', endDate: '2026-01-14', repeat: { freq: 'weekly', weekdays: [1] } }),
        item('daily', { date: '2026-03-20', endDate: '2026-03-20', repeat: { freq: 'weekly', weekdays: [0, 1, 2, 3, 4, 5, 6], until: '2026-04-10' } }),
        item('the31st', { date: '2026-01-31', endDate: '2026-01-31', repeat: { freq: 'monthly' } }),
        item('quarter', { allDay: true, startTime: '', endTime: '', repeat: { freq: 'monthly', interval: 3 }, exceptions: ['2026-07-13'] }),
        item('leap', { date: '2024-02-29', endDate: '2024-02-29', repeat: { freq: 'yearly' } }),
      ];
      c.birthdays.items = [{ id: 'b_1', name: 'Ana', month: 2, day: 29, year: 1990, emoji: '' }, { id: 'b_2', name: 'Teo', month: 5, day: 3, year: 2019, emoji: '🦖' }, { id: 'b_3', name: 'Iris', month: 12, day: 31, year: null, emoji: '' }];
      const cfg = validateConfig(c).value;
      assert.equal(cfg.localEvents.items.length, 10);
      const include = { events: true, birthdays: true, meals: false };
      const now = new Date('2026-01-10T10:00:00Z');
      const text = feedText(feedEntries(cfg, { include, today: '2026-01-10', lang: 'es' }), { name: 'Familia', tz, stampOf: () => ({ at: now, seq: 0 }), now });
      assert.ok(text.split('\r\n').every((l) => Buffer.byteLength(l) <= 75));
      const [from, to] = ['2026-01-01', '2027-12-31'];
      const key = (r) => `${r.title}|${r.allDay ? `${r.start}/${r.end}` : `${r.start.toISOString()}/${r.end.toISOString()}`}|${r.location}|${r.description}`;
      const read = expandEvents(await parseIcsText(text), zonedMidnight(from, tz), zonedMidnight(to, tz)).filter((r) => (r.allDay ? r.start : r.start.toISOString().slice(0, 10)) >= from).map(key).sort();
      const drawn = [
        ...expandLocalEvents(cfg.localEvents.items, { from, to, tz }),
        ...expandBirthdays(cfg.birthdays.items, { from, to }).map((r) => ({ ...r, title: `${r.emoji || '🎂'} ${r.title}` })),
      ].filter((r) => (r.allDay ? r.start >= from && r.start < to : r.start >= zonedMidnight(from, tz) && r.start < zonedMidnight(to, tz))).map(key).sort();
      const only = (a, b) => a.filter((x) => !b.includes(x));
      // the very last day is the edge of the reader's window
      assert.deepEqual(only(drawn, read), []);
      assert.deepEqual(only(read, drawn).filter((k) => !k.includes('2027-12-31') && !k.includes('2028-01-01')), []);
    } finally {
      if (real === undefined) delete process.env.TZ; else process.env.TZ = real;
    }
  });
}

describe('the link', () => {
  let dir;
  let server;
  let base;
  let cookie;
  const call = async (method, url, { body, headers = {}, admin = false } = {}) => {
    const r = await fetch(base + url, { method, headers: { ...(admin ? { cookie, 'x-requested-with': 'fetch' } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body ? JSON.stringify(body) : undefined });
    const text = await r.text();
    return { status: r.status, text, headers: r.headers, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
  };
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-feed-'));
    const c = defaultConfig();
    c.calendar.sources = [{ id: 'c_x', type: 'ics', name: 'Privado', url: 'https://secret.example/a.ics', color: '#4ea8de', kind: 'generic', enabled: false }];
    c.localEvents.items = [item('l_1', { title: 'Dentista', allDay: true, startTime: '', endTime: '' })];
    c.birthdays.items = [{ id: 'b_1', name: 'Ana', month: 5, day: 3, year: 2019, emoji: '' }];
    c.family.enabled = true;
    c.family.meals.enabled = true;
    c.family.meals.template = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, { dinner: 'Tortilla' }]));
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    store.initStore(dir);
    _resetFeed();
    const passwordHash = await hashPassword('demo-calendar');
    store.updateSecrets((s) => { s.passwordHash = passwordHash; s.passwordIsDefault = false; });
    await ensurePassword();
    const app = createApp({ version: '0.0.0' });
    await new Promise((r) => { server = app.listen(0, '127.0.0.1', r); });
    base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'demo-calendar' }) });
    cookie = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
  });
  after(async () => {
    closeAll();
    await new Promise((r) => { server.closeAllConnections?.(); server.close(r); });
    fs.rmSync(dir, { recursive: true, force: true });
  });

  test('made by the admin only; the calendar, its version and 304; nothing of other calendars; meals on demand', async () => {
    assert.equal((await call('POST', '/api/admin/calendar-feed', { body: {} })).status, 401);
    assert.equal((await call('GET', '/api/admin/calendar-feed', { admin: true })).json.path, null);
    const { path: link } = (await call('POST', '/api/admin/calendar-feed', { admin: true, body: {} })).json;
    assert.match(link, /^\/ical\/ic_[A-Za-z0-9_-]{43}\.ics$/);
    const r = await call('GET', link);
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /^text\/calendar/);
    assert.ok(r.text.includes('SUMMARY:Dentista') && r.text.includes('SUMMARY:🎂 Ana'));
    assert.ok(!/Privado|secret\.example|Tortilla/.test(r.text));
    const etag = r.headers.get('etag');
    assert.equal((await call('GET', link, { headers: { 'if-none-match': etag } })).status, 304);
    // a setting that is not in it changes nothing
    store.updateConfig((c) => { c.screens[0].name = 'Otra'; });
    assert.equal((await call('GET', link)).headers.get('etag'), etag);
    // one event changed: another version, and only that event says it changed
    store.updateConfig((c) => { c.localEvents.items[0].title = 'Médico'; });
    const next = await call('GET', link, { headers: { 'if-none-match': etag } });
    assert.equal(next.status, 200);
    const seqs = [...next.text.matchAll(/UID:(\S+)[\s\S]*?SEQUENCE:(\d+)/g)].map((m) => [m[1], m[2]]);
    assert.deepEqual(seqs, [['l_1@marco', '1'], ['b_1@marco', '0']]);
    const inc = await call('PATCH', '/api/admin/calendar-feed', { admin: true, body: { include: { events: false, birthdays: true, meals: true } } });
    assert.deepEqual(inc.json.include, { events: false, birthdays: true, meals: true });
    const meals = (await call('GET', link)).text;
    assert.ok(meals.includes('Tortilla') && !meals.includes('Médico'));
  });

  test('a new link stops the old one; it travels in backups with secrets; logs never carry it; guessing is stopped', async () => {
    const old = (await call('GET', '/api/admin/calendar-feed', { admin: true })).json.path;
    const now = (await call('POST', '/api/admin/calendar-feed', { admin: true, body: {} })).json;
    assert.notEqual(now.path, old);
    assert.equal(now.include.meals, true);
    assert.equal((await call('GET', old)).status, 404);
    assert.ok(!redactSecrets(`GET ${now.path}`).includes(now.path.slice(6, 40)));
    assert.equal(sanitizeImportedSecrets(exportSecrets(store.getSecrets())).calendarFeed.key, store.getSecrets().calendarFeed.key);
    let last;
    for (let i = 0; i <= BAD_LIMIT; i++) last = await call('GET', `/ical/ic_${'x'.repeat(43)}.ics`);
    assert.equal(last.status, 429);
    assert.equal((await call('GET', now.path)).status, 200, 'the right link still works from there');
    assert.equal((await call('DELETE', '/api/admin/calendar-feed', { admin: true, body: {} })).status, 200);
    assert.equal(store.getSecrets().calendarFeed, undefined);
  });
});
