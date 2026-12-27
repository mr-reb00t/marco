// The household cards through the real app: the guest wifi's password never leaves in a config, a log or an export
// without secrets and reaches a screen only as the code of a card on it; notes from the admin and from a finger, with
// their permissions, limits and live events; bins, shifts and timetable for the cards on screen only; the evening's
// reminder; the shift marks beside the events.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetAnnouncements, listAnnouncements } from '../announce.js';
import { _resetActivityThrottle } from '../activity.js';
import { _resetPrivacy } from '../privacy.js';
import { displayKeyFor } from '../displayAccess.js';
import { packPoints } from '../core/notesCore.js';
import { qrSvgOf, unpackQr } from '../core/qr.js';
import { DRAW_PER_MIN, _resetHouse, flushHouse, listNotes, putNote, remindBins } from '../house.js';
import { decodeQr, modulesOfSvg } from './qrDecode.js';

const PASSWORD = 'girasol-2026';
const realFetch = globalThis.fetch;
const card = (id, kind, x, props = {}, more = {}) => ({ id, kind, pos: { zone: 'main', x, y: 0, w: 6, h: 6, size: 'm' }, props, ...more });
const lineOp = (over = {}) => ({ do: 'add', c: 1, w: 1, d: packPoints([100, 100, 200, 150, 300, 90]), sheet: [1000, 600], ...over });

async function withServer(fn, { mut = () => {} } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-house-'));
  globalThis.fetch = (url, o) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, o) : Promise.reject(new Error('offline test')));
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'private';
  c.datetime.timezone = 'Europe/Madrid';
  c.revision = 100;
  c.family = {
    enabled: true, members: [{ id: 'm_ana', name: 'Ana', avatar: '🌷', color: '#ff8fab', kid: false }, { id: 'm_leo', name: 'Leo', avatar: '🦊', color: '#7cc6fe', kid: true }], chores: [], rewards: [],
    shifts: { types: [{ id: 'st_early', name: 'Mañana', code: '', color: '#f5a524', from: '07:00', to: '15:00' }], people: [{ memberId: 'm_ana', start: '2026-01-05', pattern: ['st_early'], days: {} }], calendar: 'strip' },
    timetable: { subjects: [{ id: 'sj_maths', name: 'Mates', emoji: '➗', color: '#3b82f6', bring: 'Regla' }], kids: [{ memberId: 'm_leo', days: { 1: [{ s: 'sj_maths', from: '09:00', to: '10:00' }] } }] },
  };
  c.bins = { when: 'eve', items: [{ id: 'bn_yellow', name: 'Amarillo', color: '#f5c518', icon: '♻️', rule: { type: 'days', days: [5], every: 1 } }], remind: { on: true, at: '20:30', sound: false, screenIds: ['s_house'] } };
  const screen = (id, items, canvas = {}) => {
    const s = defaultScreenProfile({ id, slug: id.slice(2), name: id });
    s.layout.preset = 'canvas';
    s.canvas = { ...s.canvas, items, ...canvas };
    return s;
  };
  c.screens = [
    screen('s_house', [card('cv_wifi0001', 'wifi', 0, { ssid: 'Invitados' }), card('cv_note0001', 'note', 6, { note: 'nt_kitchen' }), card('cv_bins0001', 'bins', 12)], { touch: true }),
    screen('s_hall', [card('cv_shift001', 'family.shifts', 0), card('cv_school01', 'family.timetable', 6), card('cv_note0002', 'note', 12, { note: 'nt_kitchen' })]),
  ];
  c.defaultScreen = 's_house';
  mut(c);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false, wifi: [{ ssid: 'Invitados', password: PASSWORD }] }));
  fs.writeFileSync(path.join(dir, 'cards.json'), JSON.stringify({ notes: [{ id: 'nt_kitchen', name: 'Cocina', text: 'Hola', w: 0, h: 0, strokes: [], rev: 1, at: '' }, { id: 'nt_secret1', name: 'Otra', text: 'No es de esta pantalla', w: 0, h: 0, strokes: [], rev: 1, at: '' }], reminded: '' }));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(dist);
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html>');
  store.initStore(dir);
  for (const f of [_resetDisplays, _resetAnnouncements, _resetActivityThrottle, _resetPrivacy, _resetHouse]) f();
  setServerVersion('0.0.0');
  await ensurePassword();
  const server = await new Promise((resolve) => { const s = createApp({ version: '0.0.0', dist }).listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, cookie, key, from } = {}) => {
    const r = await realFetch(base + url, { method, headers: { ...(from ? { 'x-forwarded-for': from } : {}), ...(cookie ? { cookie } : {}), ...(key ? { 'x-marco-key': key } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text, headers: r.headers };
  };
  const login = async () => {
    const r = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
    return r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
  };
  /** A display's requests, with the private link of a screen. */
  const tv = (id) => {
    const key = displayKeyFor(id);
    return { house: () => call('GET', '/api/display/house', { key }), draw: (op, note = 'nt_kitchen') => call('POST', '/api/display/note', { key, body: { note, ...op } }), get: (url) => call('GET', url, { key }) };
  };
  try {
    await fn({ call, login, tv, dir });
  } finally {
    _resetHouse();
    _resetPrivacy();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    fs.rmSync(dir, { recursive: true, force: true });
    globalThis.fetch = realFetch;
  }
}
const setConfig = (fn) => {
  const r = store.updateConfig(fn);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
};

test('wifi: the password reaches a screen only as the code of the card on it', async () => {
  await withServer(async ({ call, login, tv }) => {
    const got = (await tv('s_house').house()).json;
    assert.deepEqual(Object.keys(got.wifi), ['cv_wifi0001']);
    assert.equal(decodeQr(modulesOfSvg(qrSvgOf(unpackQr(got.wifi.cv_wifi0001.qr)))), `WIFI:T:WPA;S:Invitados;P:${PASSWORD};;`);
    // the other screen has no such card; nobody else gets anything
    assert.equal((await tv('s_hall').house()).json.wifi, undefined);
    assert.equal((await call('GET', '/api/display/house')).status, 401);

    const cookie = await login();
    const places = [
      await tv('s_house').house(), await tv('s_house').get('/api/display/config'), await call('GET', '/api/admin/config', { cookie }), await call('GET', '/api/admin/wifi', { cookie }), await call('GET', '/api/admin/activity', { cookie }),
      await call('POST', '/api/admin/export', { cookie, body: {} }),
    ];
    for (const r of places) {
      assert.equal(r.status, 200, r.text.slice(0, 200));
      assert.ok(!r.text.includes(PASSWORD));
    }
    // hidden by hand: not on screen, no code
    setConfig((c) => void (c.screens[0].canvas.items.find((i) => i.kind === 'wifi').hidden = true));
    assert.equal((await tv('s_house').house()).json.wifi, undefined);
    // in text only where the card says so
    setConfig((c) => {
      const it = c.screens[0].canvas.items.find((i) => i.kind === 'wifi');
      delete it.hidden;
      it.props.showPassword = true;
    });
    assert.equal((await tv('s_house').house()).json.wifi.cv_wifi0001.password, PASSWORD);
  });
});

test('with the displays open to anyone, only those at home get the code or may write', async () => {
  await withServer(async ({ call }) => {
    const url = '/api/display/house?screen=house';
    const home = (await call('GET', url, { from: '192.168.0.50' })).json;
    assert.deepEqual([!!home.wifi.cv_wifi0001.qr, home.draw], [true, true]);
    const away = (await call('GET', url, { from: '203.0.113.9' })).json;
    assert.deepEqual([away.wifi.cv_wifi0001, away.draw], [{ off: 'untrusted' }, undefined]);
    const op = { note: 'nt_kitchen', ...lineOp() };
    assert.equal((await call('POST', '/api/display/note?screen=house', { from: '203.0.113.9', body: op })).status, 403);
    assert.equal((await call('POST', '/api/display/note?screen=house', { from: '192.168.0.50', body: op })).status, 200);
  }, { mut: (c) => void (c.security.displayAccess = 'open') });
});

test('wifi: the password is saved for its network, checked, and taken out; a display may not', async () => {
  await withServer(async ({ call, login, tv }) => {
    const cookie = await login();
    assert.equal((await call('PUT', '/api/admin/wifi', { body: { ssid: 'Invitados', password: 'x' } })).status, 401);
    assert.equal((await call('PUT', '/api/admin/wifi', { key: displayKeyFor('s_house'), body: { ssid: 'Invitados', password: '' } })).status, 401);
    assert.equal((await call('PUT', '/api/admin/wifi', { cookie, body: { ssid: 'Invitados', password: 'corta' } })).json.code, 'invalid_password');
    assert.equal((await call('PUT', '/api/admin/wifi', { cookie, body: { ssid: '', password: 'larga-larga' } })).json.code, 'invalid_ssid');
    assert.deepEqual((await call('PUT', '/api/admin/wifi', { cookie, body: { ssid: 'Taller', password: 'martillo-1' } })).json, { saved: ['Invitados', 'Taller'] });
    assert.deepEqual((await call('PUT', '/api/admin/wifi', { cookie, body: { ssid: 'Invitados', password: '' } })).json, { saved: ['Taller'] });
    assert.deepEqual((await tv('s_house').house()).json.wifi.cv_wifi0001, { off: 'password' });
  });
});

test('guests: with "only when there are guests" the code comes with privacy mode; notes and family go away then', async () => {
  await withServer(async ({ call, login, tv }) => {
    assert.deepEqual((await tv('s_house').house()).json.wifi.cv_wifi0001, { off: 'guests' });
    const cookie = await login();
    assert.equal((await call('POST', '/api/admin/privacy', { cookie, body: { mode: 'on' } })).status, 200);
    const r = (await tv('s_house').house()).json;
    assert.ok(r.wifi.cv_wifi0001.qr);
    assert.ok(r.bins);
    assert.equal(r.notes, undefined);
    assert.equal((await tv('s_house').draw(lineOp())).json.code, 'touch_off');
    const hall = (await tv('s_hall').house()).json;
    assert.deepEqual([hall.shifts, hall.timetable, hall.notes], [undefined, undefined, undefined]);
  }, { mut: (c) => void (c.screens[0].canvas.items[0].props.guestsOnly = true) });
});

test('each screen gets what its cards need: bins here, shifts and timetable there', async () => {
  await withServer(async ({ tv }) => {
    const house = (await tv('s_house').house()).json;
    assert.deepEqual([house.shifts, house.timetable], [undefined, undefined]);
    assert.deepEqual(house.bins.items, [{ id: 'bn_yellow', name: 'Amarillo', color: '#f5c518', icon: '♻️' }]);
    assert.ok(house.bins.dates.length > 5 && house.bins.dates.every((d) => new Date(d.date).getUTCDay() === 5));
    const hall = (await tv('s_hall').house()).json;
    assert.equal(hall.bins, undefined);
    assert.deepEqual(hall.shifts.people.map((p) => [p.id, p.days.length, new Set(p.days).size]), [['m_ana', 35, 1]]);
    assert.equal(hall.timetable.kids[0].id, 'm_leo');
    // Familia off: neither
    setConfig((c) => void (c.family.enabled = false));
    assert.equal((await tv('s_hall').house()).json.shifts, undefined);
  });
});

test('shift marks come beside the events of a screen, change its hash, and stay away from a private one', async () => {
  await withServer(async ({ call, login, tv }) => {
    const url = '/api/events?from=2026-10-12&to=2026-10-14';
    const on = (await tv('s_hall').get(url)).json;
    assert.deepEqual(on.strips['2026-10-13'], [{ t: 'M', c: '#f5a524', m: '#ff8fab', n: 'Ana, Mañana' }]);
    assert.equal(on.events.length, 0);
    setConfig((c) => void (c.family.shifts.calendar = 'events'));
    const evs = (await tv('s_hall').get(url)).json;
    assert.equal(evs.strips, undefined);
    assert.notEqual(evs.hash, on.hash);
    assert.ok(evs.events.length >= 2 && evs.events.every((e) => e.sourceId === 'shifts' && /Ana/.test(e.title)));
    // a screen with its own calendars does not get them
    setConfig((c) => void (c.screens[1].calendar.sourceIds = ['local']));
    assert.equal((await tv('s_hall').get(url)).json.events.length, 0);
    setConfig((c) => {
      c.screens[1].calendar.sourceIds = null;
      c.family.shifts.calendar = 'strip';
    });
    await call('POST', '/api/admin/privacy', { cookie: await login(), body: { mode: 'on' } });
    const priv = (await tv('s_hall').get(url)).json;
    assert.deepEqual([priv.strips, priv.events.length], [undefined, 0]);
  });
});

test('notes: a finger writes only on a note its screen shows, where touch is on', async () => {
  await withServer(async ({ tv, dir }) => {
    const house = (await tv('s_house').house()).json;
    assert.equal(house.draw, true);
    assert.deepEqual(Object.keys(house.notes), ['nt_kitchen']);
    const r = await tv('s_house').draw(lineOp());
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.note.strokes.length, 1);
    // every screen with it follows; this one has touch off
    const hall = (await tv('s_hall').house()).json;
    assert.deepEqual([hall.notes.nt_kitchen.strokes.length, hall.draw], [1, undefined]);
    assert.deepEqual([(await tv('s_hall').draw(lineOp())).status, (await tv('s_house').draw(lineOp(), 'nt_secret1')).status, (await tv('s_house').draw(lineOp(), 'nt_nowhere')).status], [403, 404, 404]);
    assert.equal((await tv('s_house').draw(lineOp({ d: '<svg onload=x>' }))).status, 400);
    const stale = await tv('s_house').draw(lineOp({ sheet: [600, 1000] }));
    assert.deepEqual([stale.status, stale.json.code, stale.json.note.strokes.length], [409, 'stale', 1]);
    assert.equal((await tv('s_house').draw({ do: 'undo', id: r.json.id })).json.note.strokes.length, 0);
    // on disk after a moment (and at once when the server stops)
    await tv('s_house').draw(lineOp());
    flushHouse();
    assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'cards.json'), 'utf8')).notes[0].strokes.length, 1);
  });
});

test('notes: a line that is too long and a finger that never stops are refused', async () => {
  await withServer(async ({ tv }) => {
    assert.equal((await tv('s_house').draw(lineOp({ d: 'A'.repeat(20_000) }))).status, 413);
    let last;
    for (let i = 0; i <= DRAW_PER_MIN && last?.status !== 429; i++) last = await tv('s_house').draw({ do: 'undo' });
    assert.equal(last.status, 429);
    assert.ok(Number(last.headers.get('retry-after')) > 0);
  });
});

test('notes: the admin writes, clears and deletes them, and they travel in an export with their screens', async () => {
  await withServer(async ({ call, login, tv }) => {
    assert.equal((await call('GET', '/api/admin/notes')).status, 401);
    const cookie = await login();
    await tv('s_house').draw(lineOp());
    assert.equal((await call('PUT', '/api/admin/notes/nt_kitchen', { cookie, body: { text: 'Hay <b>lasaña</b>' } })).status, 200);
    assert.deepEqual([(await tv('s_house').house()).json.notes.nt_kitchen.text, listNotes()[0].strokes.length], ['Hay <b>lasaña</b>', 1]);

    const plain = (await call('POST', '/api/admin/export', { cookie, body: {} })).json;
    const full = (await call('POST', '/api/admin/export', { cookie, body: { secrets: true, includeSecrets: true, password: 'secret-pass-123' } })).json;
    assert.deepEqual([plain.notes.length, plain.secrets, full.secrets.wifi], [2, undefined, [{ ssid: 'Invitados', password: PASSWORD }]]);

    assert.equal((await call('PUT', '/api/admin/notes/nt_kitchen', { cookie, body: { clear: true } })).json.note.strokes.length, 0);
    assert.equal((await call('DELETE', '/api/admin/notes/nt_kitchen', { cookie })).status, 200);
    assert.deepEqual((await tv('s_house').house()).json.notes, {});
    await call('PUT', '/api/admin/wifi', { cookie, body: { ssid: 'Invitados', password: '' } });

    const back = await call('POST', '/api/admin/import/apply', { cookie, body: { bundle: full, includeSecrets: true, password: 'secret-pass-123' } });
    assert.equal(back.status, 200, back.text.slice(0, 300));
    const house = (await tv('s_house').house()).json;
    assert.deepEqual([house.notes.nt_kitchen.text, house.notes.nt_kitchen.strokes.length, !!house.wifi.cv_wifi0001.qr], ['Hay <b>lasaña</b>', 1, true]);
    // only another section: the notes stay as they are
    putNote({ id: 'nt_kitchen', text: 'Nueva' });
    await call('POST', '/api/admin/import/apply', { cookie, body: { bundle: full, sections: ['bins'] } });
    assert.equal(listNotes().find((n) => n.id === 'nt_kitchen').text, 'Nueva');
  });
});

test('bins: one reminder the evening before, on the screens chosen, and none after a restart', async () => {
  await withServer(async () => {
    // Thursday 2026-10-15, 20:31 in Madrid
    const at = new Date('2026-10-15T18:31:00Z');
    assert.equal(await remindBins(new Date('2026-10-15T18:00:00Z')), null);
    const sent = await remindBins(at);
    assert.match(sent.announcement.title, /Amarillo/);
    assert.deepEqual(sent.announcement.screenIds, ['s_house']);
    _resetHouse();
    assert.equal(await remindBins(new Date(at.getTime() + 60_000)), null);
    assert.equal(JSON.stringify(listAnnouncements()).split(sent.announcement.id).length > 1, true);
  });
});
