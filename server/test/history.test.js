// Change history (server/history.js, core/historyCore.js): what each save changed in words the admin can write, with
// no address, token or email in it; and going back to a version, with a config from an older Marco, a screen deleted
// since, the preview that must match the restore, and undoing the restore from its own entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { describeChanges, safeText, MAX_ITEMS, MAX_CHANGES, VALUE_FIELDS, NAMED_FIELDS } from '../core/historyCore.js';
import { writeBackup, deleteBackup } from '../backups.js';
import { logActivity } from '../activity.js';
import { createEvent } from '../calendarWrite.js';
import { localDate } from '../core/lib/tz.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplayAccess, displayKeyFor, onDisplayAccessConfig } from '../displayAccess.js';
import { loadWebModules } from './webModules.js';

// (before any test: --test-force-exit, as `npm test` runs them, ends the file once the tests it knows of are done)
globalThis.document ??= { documentElement: {} };
const mods = await loadWebModules('/web/admin/historyText.ts').catch(() => null);

const make = (fn = () => {}) => {
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  fn(c);
  const v = validateConfig(c);
  assert.deepEqual(v.errors, []);
  return v.value;
};
const edit = (c, fn) => {
  const n = structuredClone(c);
  fn(n);
  const v = validateConfig(n);
  assert.deepEqual(v.errors, []);
  return v.value;
};
const SECRET_URL = 'https://calendar.google.com/calendar/ical/ana%40gmail.com/private-0123456789abcdef0123456789abcdef/basic.ics';
const source = (id, name, extra = {}) => ({ id, type: 'ics', name, url: SECRET_URL, color: '#ff0000', emoji: '', kind: 'generic', enabled: true, refreshMin: 5, ...extra });

test('describeChanges: values, things in lists by name, screens that came and went, the rest counted', () => {
  const a = make((c) => {
    c.calendar.sources = [source('c_1', 'Colegio'), source('c_2', 'Trabajo')];
    c.screens.push(defaultScreenProfile({ id: 's_kid', slug: 'kids', name: 'Niños' }));
  });
  const b = edit(a, (c) => {
    c.screens[0].calendar.view = 'week';
    c.screens[0].background.panelBlur = 3;
    c.screens[0].name = 'Salón';
    c.screens = c.screens.filter((s) => s.id !== 's_kid');
    c.screens.push(defaultScreenProfile({ id: 's_new', slug: 'kitchen', name: 'Cocina' }));
    c.calendar.sources = [source('c_1', 'Cole', { url: `${SECRET_URL}?x=1`, enabled: false }), source('c_3', 'Fútbol')];
    c.datetime.timezone = 'Europe/Madrid';
  });
  const { changes, more } = describeChanges(a, b);
  assert.equal(more, 0);
  assert.deepEqual(changes, [
    { area: 'screens', screen: 'Cocina', what: 'added' },
    { area: 'screens', screen: 'Niños', what: 'removed' },
    { area: 'screens', screen: 'Salón', section: '', what: 'changed', items: [{ op: 'value', field: 'name', from: 'Living room', to: 'Salón' }], more: 0 },
    { area: 'screens', screen: 'Salón', section: 'background', what: 'changed', items: [], more: 1 },
    { area: 'screens', screen: 'Salón', section: 'calendar', what: 'changed', items: [{ op: 'value', field: 'calendar.view', from: 'month', to: 'week' }], more: 0 },
    {
      area: 'calendar', what: 'changed', more: 0,
      items: [
        { op: 'added', list: 'calendar.sources', name: 'Fútbol' },
        { op: 'removed', list: 'calendar.sources', name: 'Trabajo' },
        { op: 'changed', list: 'calendar.sources', name: 'Cole', fields: [{ field: '*.name', from: 'Colegio', to: 'Cole' }, { field: '*.enabled', from: true, to: false }, { field: '*.url' }] },
      ],
    },
    { area: 'datetime', what: 'changed', items: [{ op: 'value', field: 'datetime.timezone', from: 'Europe/Lisbon', to: 'Europe/Madrid' }], more: 0 },
  ]);
  assert.deepEqual(describeChanges(a, a), { changes: [], more: 0 });
});

test('describeChanges: no address, email or key gets out, whatever the owner typed as a name', () => {
  const a = make();
  const b = edit(a, (c) => {
    c.calendar.sources = [source('c_1', 'https://cal.example/private-9f3a'), source('c_2', 'ana.lopez@gmail.com')];
    c.news.feeds = [{ id: 'n_1', name: 'Diario', url: 'https://news.example/rss?token=abc', enabled: true }];
    c.homeassistant.enabled = true;
    c.homeassistant.url = 'http://192.168.1.20:8123';
    c.immich.url = 'http://192.168.1.30:2283';
    c.auth.allowedGoogleEmails = ['ana.lopez@gmail.com'];
    c.widgets = [{ id: 'w_1', type: 'image', name: 'Foto', options: { url: 'https://cam.example/snap?key=SECRETKEY', refreshSec: 60, fit: 'contain', bust: true } }];
    c.screens[0].message = { enabled: true, text: 'Mira https://x.example/d/11111111-1111-4111-8111-111111111111', emoji: '' };
    c.localEvents.items = [{ id: 'l_1', title: 'Dentista', emoji: '', color: null, location: 'Calle Falsa 1', notes: 'PIN 4321', allDay: true, date: '2026-10-01', endDate: '2026-10-01', startTime: '', endTime: '', repeat: { freq: 'none', interval: 1, until: null, weekdays: [] }, countdown: false }];
  });
  const text = JSON.stringify([describeChanges(a, b), describeChanges(b, a)]);
  for (const bad of ['http', '192.168', 'gmail', 'private-', 'token=', 'SECRETKEY', '11111111', 'Calle Falsa', '4321']) assert.ok(!text.includes(bad), bad);
  assert.ok(text.includes('Dentista') && text.includes('Diario') && text.includes('homeassistant.url'));
  assert.equal(safeText('feed cal.example.org/a/b.ics here'), 'feed … here');
  assert.ok(safeText('x '.repeat(100)).length <= 60);
});

test('describeChanges: a card of Personalizado says its kind; a huge change is cut and counted', () => {
  const card = (id, x) => ({ id, kind: 'clock.digital', pos: { zone: 'main', x, y: 0, size: 's' }, props: {} });
  const a = make((c) => { c.screens[0].layout.preset = 'canvas'; c.screens[0].canvas.items = [card('cv_aaaaaaaa', 0)]; });
  const b = edit(a, (c) => { c.screens[0].canvas.items[0].pos.y = 8; });
  const [ch] = describeChanges(a, b).changes;
  assert.equal(ch.section, 'canvas');
  assert.deepEqual(ch.items, [{ op: 'changed', list: 'canvas.items', name: '', kind: 'clock.digital', fields: [{ field: '*.pos' }] }]);
  const many = edit(a, (c) => { c.todo.items = Array.from({ length: 40 }, (_, i) => ({ id: `t_${i}`, text: `Task ${i}`, done: false })); });
  const todo = describeChanges(a, many).changes.find((x) => x.area === 'todo');
  assert.equal(todo.items.length, MAX_ITEMS);
  assert.equal(todo.more, 40 - MAX_ITEMS);
  assert.ok(MAX_CHANGES >= 12);
});

test('every field the server can name has a label in the admin', { skip: !mods && 'needs TypeScript imports' }, () => {
  const { FIELD_LABELS } = mods[0];
  assert.deepEqual([...VALUE_FIELDS, ...NAMED_FIELDS].filter((f) => !FIELD_LABELS[f]), []);
  assert.deepEqual(Object.keys(FIELD_LABELS).filter((f) => !VALUE_FIELDS.includes(f) && !NAMED_FIELDS.includes(f)), []);
});

const realFetch = globalThis.fetch;
/** The app on a temp folder with a two-screen config; `save(ago, fn)` = a save that many minutes ago. */
async function withServer(fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-history-'));
  globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
  const first = make((c) => c.screens.push(defaultScreenProfile({ id: 's_kid', slug: 'kids', name: 'Niños' })));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(first));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
  store.initStore(dir);
  await ensurePassword();
  _resetDisplayAccess();
  store.events.on('config', onDisplayAccessConfig);
  onDisplayAccessConfig(store.getConfig());
  const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await realFetch(base + url, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null), set: r.headers.getSetCookie() };
  };
  const save = (minutesAgo, mut, actor = 'ana') => {
    const b = writeBackup(store.getConfig(), 'save', new Date(Date.now() - minutesAgo * 60_000));
    const next = structuredClone(store.getConfig());
    mut(next);
    const r = store.saveConfig(next, { reason: 'admin', backup: false });
    assert.deepEqual(r.errors, []);
    logActivity('config.saved', { actor, data: { revision: r.config.revision, sections: [] } });
    return b;
  };
  try {
    assert.equal((await call('GET', '/api/admin/history')).status, 401);
    cookie = (await call('POST', '/api/auth/login', { password: 'secret-pass-123' })).set.map((x) => x.split(';')[0]).join('; ');
    await fn({ call, save, dir });
  } finally {
    store.events.off('config', onDisplayAccessConfig);
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    globalThis.fetch = realFetch;
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('history: each save with who and what, a manual copy is not a save, a deleted copy joins two', async () => {
  await withServer(async ({ call, save }) => {
    assert.deepEqual((await call('GET', '/api/admin/history')).json, { entries: [], first: null });
    const b1 = save(60, (c) => { c.screens[0].screen.theme = 'light'; }, 'ana');
    const manual = writeBackup(store.getConfig(), 'manual', new Date(Date.now() - 50 * 60_000));
    const b2 = save(40, (c) => { c.datetime.timezone = 'Europe/Madrid'; }, 'luis');
    const b3 = save(20, (c) => { c.screens[0].screen.theme = 'dark'; }, 'ana');
    const h = (await call('GET', '/api/admin/history')).json;
    assert.deepEqual(h.entries.map((e) => [e.id, e.actors, e.saves]), [[b3.id, ['ana'], 1], [b2.id, ['luis'], 1], [b1.id, ['ana'], 1]]);
    assert.equal(h.entries[0].restoreId, null, 'the newest is the version in use');
    assert.equal(h.entries[1].restoreId, b3.id);
    assert.equal(h.first.restoreId, b1.id);
    const d2 = (await call('GET', `/api/admin/history/${b2.id}`)).json;
    assert.deepEqual(d2.changes, [{ area: 'datetime', what: 'changed', items: [{ op: 'value', field: 'datetime.timezone', from: 'Europe/Lisbon', to: 'Europe/Madrid' }], more: 0 }]);
    // the same again (from memory), and the newest one after another save
    assert.deepEqual((await call('GET', `/api/admin/history/${b2.id}`)).json, d2);
    assert.equal((await call('GET', `/api/admin/history/${b3.id}`)).json.changes[0].items[0].to, 'dark');
    deleteBackup(b2.id);
    deleteBackup(manual.id);
    const h2 = (await call('GET', '/api/admin/history')).json;
    assert.deepEqual(h2.entries.map((e) => [e.id, e.saves, e.actors]), [[b3.id, 1, ['ana']], [b1.id, 2, ['luis', 'ana']]]);
    assert.equal((await call('GET', `/api/admin/history/${b2.id}`)).status, 404);
    assert.equal((await call('GET', '/api/admin/history/..%2Fconfig.json')).status, 404);
  });
});

test('history: an event added on a screen and a meal have their author; what saves no config names nobody', async () => {
  await withServer(async ({ call }) => {
    const by = async () => (await call('GET', '/api/admin/history')).json.entries[0].actors;
    const today = localDate(new Date(), store.getConfig().datetime.timezone);
    writeBackup(store.getConfig(), 'save', new Date(Date.now() - 3600_000));
    const r = await createEvent('local', { title: 'Dentista', allDay: true, date: today, endDate: today }, { by: 'display:cocina' });
    assert.ok(r.ok, JSON.stringify(r));
    assert.deepEqual(await by(), ['display:cocina']);
    writeBackup(store.getConfig(), 'save');
    store.updateConfig((c) => { c.family.meals.useTemplate = !c.family.meals.useTemplate; }, { reason: 'family', backup: false });
    // ticking something right after is no save; an event of a calendar kept elsewhere is none either
    logActivity('todo.task', { actor: 'display:salon', data: { text: 'Pan' } });
    logActivity('family.todo', { actor: 'person:Ana', data: { text: 'Leche' } });
    logActivity('calendar.event', { actor: 'person:Luis', data: { action: 'created', title: 'Cine' } });
    assert.deepEqual(await by(), []);
    logActivity('family.meal', { actor: 'display:cocina', data: { text: 'Paella' } });
    assert.deepEqual(await by(), ['display:cocina']);
  });
});

test('going back in the history leaves the lists as they are now; restoring a copy brings its own', async () => {
  await withServer(async ({ call, save }) => {
    store.updateLists((todo) => { todo.items = [{ id: 't_pan', text: 'Pan', done: false }]; });
    save(60, (c) => { c.screens[0].screen.theme = 'light'; });
    const b = save(40, (c) => { c.screens[0].screen.theme = 'dark'; });
    store.updateLists((todo) => { todo.items.push({ id: 't_leche', text: 'Leche', done: false }); });
    const items = () => store.getConfig().todo.items.map((x) => x.text);
    const areas = async (q) => (await call('GET', `/api/admin/backups/${b.id}/preview${q}`)).json.changes.map((c) => c.area);
    assert.deepEqual(await areas('?lists=keep'), ['screens']);
    assert.deepEqual(await areas(''), ['screens', 'todo']);
    assert.equal((await call('POST', `/api/admin/backups/${b.id}/restore`, { lists: 'keep' })).status, 200);
    assert.equal(store.getConfig().screens[0].screen.theme, 'light');
    assert.deepEqual(items(), ['Pan', 'Leche']);
    assert.equal((await call('POST', `/api/admin/backups/${b.id}/restore`, {})).status, 200);
    assert.deepEqual(items(), ['Pan']);
  });
});

test('going back: the preview is what the restore does, a deleted screen comes back with a new link, and it can be undone', async () => {
  await withServer(async ({ call, save }) => {
    const oldLink = displayKeyFor('s_kid');
    save(60, (c) => { c.screens[0].screen.theme = 'light'; });
    const before = structuredClone(store.getConfig());
    const b2 = save(40, (c) => { c.screens = c.screens.filter((s) => s.id !== 's_kid'); c.security.displayAccess = 'open'; });
    const gone = structuredClone(store.getConfig());
    const pv = (await call('GET', `/api/admin/backups/${b2.id}/preview`)).json;
    assert.deepEqual(pv, { changes: [{ area: 'screens', screen: 'Niños', what: 'added' }], more: 0, repaired: 0 }, 'display access stays as it is, so it is not in the preview');
    assert.equal(store.getConfig().revision, gone.revision, 'a preview saves nothing');

    const r = await call('POST', `/api/admin/backups/${b2.id}/restore`, {});
    assert.equal(r.status, 200);
    assert.deepEqual(store.getConfig().screens, before.screens);
    assert.equal(store.getConfig().security.displayAccess, 'open');
    assert.ok(displayKeyFor('s_kid') && displayKeyFor('s_kid') !== oldLink);

    const h = (await call('GET', '/api/admin/history')).json;
    assert.equal(h.entries[0].reason, 'restore');
    assert.equal(h.entries[0].actors.length, 1);
    assert.deepEqual((await call('GET', `/api/admin/history/${h.entries[0].id}`)).json.changes, pv.changes);
    // undo it: the entry before the restore is the version that was in use
    assert.equal(h.entries[1].restoreId, h.entries[0].id);
    assert.equal((await call('POST', `/api/admin/backups/${h.entries[1].restoreId}/restore`, {})).status, 200);
    assert.deepEqual({ ...store.getConfig(), revision: 0 }, { ...gone, revision: 0 });
    assert.deepEqual((await call('GET', '/api/admin/history')).json.entries.slice(0, 2).map((e) => e.reason), ['restore', 'restore']);
  });
});

test('going back to a config from an older Marco: missing settings are filled in, broken ones repaired, v1 converted', async () => {
  await withServer(async ({ call, save, dir }) => {
    // as Marco 0.2 wrote it: no security, carousels, widgets, cameras or family, and a rule today's checks refuse
    const old = structuredClone(store.getConfig());
    for (const k of ['security', 'carousels', 'widgets', 'cameras', 'family', 'immich']) delete old[k];
    for (const s of old.screens) for (const k of ['canvas', 'widgets', 'family', 'privacy']) delete s[k];
    old.revision = 0;
    old.screens[0].name = 'Entrada';
    old.homeassistant.url = 'notaurl';
    const b = writeBackup(old, 'save', new Date(Date.now() - 90 * 60_000));
    save(30, (c) => { c.screens[0].screen.theme = 'light'; });
    const h = (await call('GET', '/api/admin/history')).json;
    const d = (await call('GET', `/api/admin/history/${b.id}`)).json;
    // sections that did not exist then are not listed as changes
    assert.ok(d.changes.length >= 1 && d.changes.every((x) => ['screens', 'homeassistant'].includes(x.area)), JSON.stringify(d));
    const pv = (await call('GET', `/api/admin/backups/${h.first.restoreId}/preview`)).json;
    assert.equal(pv.repaired, 1);
    const r = await call('POST', `/api/admin/backups/${h.first.restoreId}/restore`, {});
    assert.equal(r.status, 200);
    assert.deepEqual(r.json.repaired, ['homeassistant.url']);
    assert.equal(store.getConfig().screens[0].name, 'Entrada');
    assert.equal(store.getConfig().security.displayAccess, 'private');

    // the copy the move from version 1 left
    const v1 = { calendar: { sources: [], iconRules: [] }, screen: { name: 'Casa vieja', language: 'es' }, datetime: { timezone: 'Europe/Madrid' } };
    const file = path.join(dir, 'backups', 'config-v1-premigration.json');
    fs.writeFileSync(file, JSON.stringify(v1));
    const day = new Date(Date.now() - 86_400_000);
    fs.utimesSync(file, day, day);
    const h2 = (await call('GET', '/api/admin/history')).json;
    assert.equal(h2.first.restoreId, 'config-v1-premigration.json');
    assert.equal(h2.entries.at(-1).reason, 'migration');
    assert.equal((await call('GET', '/api/admin/history/config-v1-premigration.json')).status, 200);
    assert.equal((await call('POST', '/api/admin/backups/config-v1-premigration.json/restore', {})).status, 200);
    assert.equal(store.getConfig().screens[0].name, 'Casa vieja');
  });
});
