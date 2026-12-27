// The admin's menu groups and routes (navFilter.ts), the services of the Conexiones page (connections.tsx), the first
// steps on Home (firstSteps.ts, core/homeCore.js) and what the setup wizard leaves for them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_KEYS, healthBody } from '../capabilities.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { applySetup, parseSetupBody } from '../setup.js';
import { loadWebModules } from './webModules.js';

const [capsMod, nav, util, conn, steps, dict] = await loadWebModules(
  '/web/admin/caps.ts',
  '/web/admin/navFilter.ts',
  '/web/admin/util.ts',
  '/web/admin/connections.tsx',
  '/web/admin/firstSteps.ts',
  '/web/admin/i18n-dict.ts'
);
const selfHosted = () => capsMod.capsFrom(healthBody({ version: '1.0.0', env: {} }));
const cloudWith = (on) => capsMod.capsFrom({ edition: 'cloud', tenancy: 'multi', runtime: 'workers', features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, on.includes(k)])) });
const config = (fn = () => {}) => {
  const c = defaultConfig();
  fn(c);
  return validateConfig(c).value;
};

// ---------------------------------------------------------------------------------------------- menu and routes

/** Every page of the menu before the groups, with the group it is in now. */
const OLD_ROUTES = {
  home: 'home', layout: 'screen', background: 'screen', screen: 'screen', datetime: 'screen', message: 'screen',
  screens: 'screens', carousels: 'screens', displays: 'screens',
  calendars: 'calendar', local: 'calendar', birthdays: 'calendar', filters: 'calendar', icons: 'calendar', countdowns: 'calendar',
  family: 'family', meals: 'meals', todo: 'todo', photos: 'media', videos: 'media', immich: 'media', alerts: 'alerts',
  weather: 'info', news: 'info', widgets: 'widgets', homeassistant: 'ha', cameras: 'ha', spotify: 'connect', api: 'connect',
  backups: 'system', activity: 'system', security: 'system', status: 'system',
};

test('routes: every page from before opens itself, in its group, with and without an anchor', () => {
  const groups = nav.navGroups(nav.filterNav(nav.NAV_ITEMS, selfHosted()), config());
  assert.deepEqual(groups.map((g) => g.id), nav.NAV_GROUPS.map((g) => g.id));
  for (const [id, group] of Object.entries(OLD_ROUTES)) {
    assert.deepEqual(nav.parseRoute(`#/${id}`), { id, anchor: '' });
    assert.deepEqual(nav.parseRoute(`#${id}`), { id, anchor: '' });
    assert.deepEqual(nav.parseRoute(`#/${id}/some-card`), { id, anchor: 'some-card' });
    assert.equal(groups.find((g) => g.pages.some((p) => p.id === id))?.id, group, id);
  }
  // a page that edits a screen names it in its address; the others never do
  assert.deepEqual(nav.parseRoute('#/background?screen=salon'), { id: 'background', anchor: '', screen: 'salon' });
  assert.deepEqual(nav.parseRoute('#/layout/layout-kids?screen=a%26b'), { id: 'layout', anchor: 'layout-kids', screen: 'a&b' });
  for (const n of nav.NAV_ITEMS) {
    assert.deepEqual(nav.parseRoute(nav.pageHref(n, 'salon')), { id: n.id, anchor: '', ...(n.perScreen ? { screen: 'salon' } : {}) });
    assert.equal(nav.pageHref(n), `#/${n.id}`);
  }
  assert.deepEqual(nav.parseRoute('#/nope/x').id, 'home');
  assert.deepEqual(nav.parseRoute(''), { id: 'home', anchor: '' });
});

test('routes: the doorbell card moved to its own page, and the old links to it follow', () => {
  for (const [from, to] of [['homeassistant/ha-doorbell', 'ha-doorbell'], ['cameras/ha-doorbell', 'ha-doorbell'], ['api/api-doorbell', 'api-doorbell']]) {
    assert.deepEqual(nav.parseRoute(`#/${from}`), { id: 'doorbell', anchor: to });
  }
  assert.equal(util.sectionForError('homeassistant.doorbell.seconds'), 'doorbell');
  assert.equal(util.sectionForError('homeassistant.url'), 'homeassistant');
  assert.equal(util.sectionForServerPath('homeassistant.doorbell.camera').section, 'doorbell');
});

test('menu: a hidden page leaves its group, an empty group goes, and only a group with everything off is dimmed', () => {
  const cfg = config((c) => {
    c.family.enabled = false;
    c.screens[0].todo.enabled = false;
  });
  const view = { ...cfg, ...cfg.screens[0] };
  const all = nav.navGroups(nav.filterNav(nav.NAV_ITEMS, selfHosted()), view);
  assert.equal(all.find((g) => g.id === 'family').off, true);
  assert.equal(all.find((g) => g.id === 'calendar').off, false, 'filters and icons are never off');
  assert.equal(all.find((g) => g.id === 'connect').off, false);
  const few = nav.navGroups(nav.filterNav(nav.NAV_ITEMS, cloudWith(['status'])), view);
  assert.ok(!few.some((g) => g.id === 'media'), 'no photos, videos nor Immich: no group');
  assert.ok(!few.some((g) => g.id === 'alerts'));
  for (const id of ['family', 'meals', 'widgets', 'ha']) assert.ok(!few.some((g) => g.id === id), id);
  assert.deepEqual(few.find((g) => g.id === 'todo').pages.map((p) => p.id), ['todo']);
  const ha = (on) => nav.navGroups(nav.filterNav(nav.NAV_ITEMS, cloudWith(on)), view).find((g) => g.id === 'ha');
  assert.deepEqual([ha(['cameras']).label, ha(['cameras', 'homeassistant']).label], ['Cámaras', 'Home Assistant']);
  assert.ok(few.every((g) => g.pages.length > 0));
});

// ---------------------------------------------------------------------------------------------- connections

const ME = { user: { email: 'admin' }, googleConfigured: true, passwordLoginEnabled: true };
const entry = (id) => conn.CONNECTIONS.find((c) => c.id === id);
const stateOf = (id, cfg, data, more = {}) => entry(id).state({ cfg, me: ME, sources: [], warnings: [], status: null, ...more }, data);
const src = (o) => ({ id: 'c_1', type: 'ics', name: 'School', url: 'https://example.com/a.ics', color: '#336699', emoji: '', kind: 'generic', enabled: true, refreshMin: 30, ...o });

test('connections: ids are unique, routes exist and every text is translated', () => {
  const brand = /^(Google|Apple|Todoist|Microsoft|Mealie|Home Assistant|Immich|Spotify|Finnhub|ENTSO-E|CalDAV|MQTT)/;
  assert.equal(new Set(conn.CONNECTIONS.map((c) => c.id)).size, conn.CONNECTIONS.length);
  for (const c of conn.CONNECTIONS) {
    assert.equal(nav.parseRoute(`#/${c.route}`).id, c.route.split('/')[0], c.id);
    assert.ok(conn.CONN_GROUPS.some((g) => g.id === c.group), c.id);
    for (const caps of [cloudWith([]), selfHosted()]) {
      capsMod.setCaps(caps);
      assert.ok(dict.EN[c.desc], c.desc);
    }
    assert.ok(brand.test(c.name) || dict.EN[c.name], c.name);
  }
  for (const g of [...conn.CONN_GROUPS, ...nav.NAV_GROUPS]) assert.ok(dict.EN[g.label], g.label);
});

test('connections: only what the server offers', () => {
  const ids = (c, me = ME) => conn.offeredConnections(c, me).map((x) => x.id);
  assert.ok(ids(selfHosted()).includes('stocks'));
  assert.ok(!ids(selfHosted(), { ...ME, googleConfigured: false }).includes('google-tasks'));
  const cloud = ids(cloudWith(['stockQuotes', 'screenBuilder', 'news']));
  assert.ok(cloud.includes('news') && cloud.includes('ical'));
  for (const id of ['stocks', 'homeassistant', 'immich', 'google', 'api', 'google-tasks']) assert.ok(!cloud.includes(id), id);
});

test('connections: calendars say which one fails and why; iCloud is told apart from other feeds', () => {
  const bad = { id: 'c_1', name: 'School', ok: false, lastFetch: '2026-01-01T00:00:00Z', error: 'HTTP 404', count: 0 };
  const cfg = config((c) => { c.calendar.sources = [src()]; });
  assert.deepEqual(stateOf('ical', cfg), { kind: 'ok', detail: 'School' });
  assert.equal(stateOf('icloud', cfg).kind, 'off');
  const failed = stateOf('ical', cfg, undefined, { sources: [bad] });
  assert.equal(failed.kind, 'attention');
  assert.match(failed.reason, /^School: .*404/);
  assert.doesNotMatch(stateOf('ical', cfg, undefined, { sources: [{ ...bad, error: 'fetch failed' }] }).reason, /fetch failed/, 'in words, not the server\'s text');
  // not read yet, or switched off: nothing to repair
  assert.equal(stateOf('ical', cfg, undefined, { sources: [{ ...bad, lastFetch: null }] }).kind, 'ok');
  cfg.calendar.sources[0].enabled = false;
  assert.equal(stateOf('ical', cfg, undefined, { sources: [bad] }).kind, 'ok');
  const ic = config((c) => { c.calendar.sources = [src({ url: 'webcal://p01-caldav.icloud.com/published/2/abc' })]; });
  assert.equal(stateOf('icloud', ic).kind, 'ok');
  assert.equal(stateOf('ical', ic).kind, 'off');
  assert.equal(stateOf('google', cfg, []).kind, 'off');
  assert.deepEqual(stateOf('google', cfg, [{ email: 'a@example.com' }]), { kind: 'ok', detail: 'a@example.com' });
  assert.equal(stateOf('google', cfg, [{ email: 'a@example.com' }], { warnings: ['google_auth_failed'] }).kind, 'attention');
});

test('connections: Home Assistant, Immich, Mealie, Spotify and Todoist follow their own status', () => {
  const cfg = config((c) => {
    c.homeassistant.enabled = true;
    c.homeassistant.url = 'http://ha.local:8123';
    c.immich = { enabled: true, url: 'http://immich.local:2283', insecureTls: false };
    c.family.meals.mealie = { url: 'http://mealie.local:9925' };
  });
  const kind = (id, data, more) => stateOf(id, cfg, data, more).kind;
  assert.equal(kind('homeassistant', { state: 'connected', tokenSaved: true }), 'ok');
  assert.equal(kind('homeassistant', { state: 'off', tokenSaved: true }), 'ok', 'no card watches anything: still connected');
  assert.equal(kind('homeassistant', { state: 'off', tokenSaved: false }), 'attention');
  assert.equal(kind('homeassistant', { state: 'connected', tokenSaved: true, tokenForOtherUrl: true }), 'attention');
  assert.match(stateOf('homeassistant', cfg, { state: 'error', reason: 'auth', tokenSaved: true }).reason, /token/);
  assert.equal(stateOf('homeassistant', config(), { state: 'off' }).kind, 'off');
  assert.equal(kind('immich', [{ set: true }, { usable: true, albums: [] }]), 'ok');
  assert.equal(kind('immich', [{ set: false }, { usable: false, albums: [] }]), 'attention');
  assert.equal(kind('immich', [{ set: true }, { usable: true, albums: [{ error: 'invalid_key' }] }]), 'attention');
  assert.equal(kind('mealie', [{ set: true }, { error: null }]), 'ok');
  assert.equal(kind('mealie', [{ set: true, otherUrl: true }, { error: null }]), 'attention');
  assert.equal(stateOf('mealie', config(), [{ set: false }, { error: null }]).kind, 'off');
  assert.equal(kind('spotify', { clientId: '', accounts: [] }), 'off');
  assert.equal(kind('spotify', { clientId: 'x', accounts: [] }), 'attention');
  assert.deepEqual(stateOf('spotify', cfg, { clientId: 'x', accounts: [{ name: 'Ana', status: 'ok' }] }), { kind: 'ok', detail: 'Ana' });
  assert.match(stateOf('spotify', cfg, { clientId: 'x', accounts: [{ name: 'Ana', status: 'reconnect' }] }).reason, /Ana/);
  const lists = config((c) => { c.todo.lists = [{ id: 'tl_1', type: 'todoist', todoistProjectId: '123', name: 'Shopping', enabled: true }]; });
  assert.equal(stateOf('todoist', lists, { set: true, name: 'Ana' }).kind, 'ok');
  assert.equal(stateOf('todoist', lists, { set: false }).kind, 'attention', 'a list is picked and the token is gone');
  assert.match(stateOf('todoist', lists, { set: true, name: 'Ana' }, { status: { todo: [{ id: 'tl_1', error: 'auth_failed' }] } }).reason, /^Shopping: /);
  assert.equal(stateOf('todoist', config(), { set: false }).kind, 'off');
});

// ---------------------------------------------------------------------------------------------- first steps

const FRESH = { screen: false, family: true };
const pending = (c, f = FRESH) => steps.firstSteps(c, f).filter((s) => !s.done).map((s) => s.id);

test('first steps: each one ticks itself from what is there', () => {
  assert.deepEqual(pending(config()), ['calendar', 'screen', 'layout', 'family'], 'the example holiday feed is not a calendar');
  assert.deepEqual(pending(config((c) => c.calendar.sources.push(src()))), ['screen', 'layout', 'family']);
  assert.deepEqual(pending(config(), { screen: true, family: false }), ['calendar', 'layout']);
  assert.ok(!pending(config((c) => { c.screens[0].layout.preset = 'agenda'; })).includes('layout'));
  assert.ok(!pending(config((c) => c.screens.push(defaultScreenProfile({ id: 's_2', slug: 'kitchen', name: 'Kitchen' })))).includes('layout'));
  assert.ok(!pending(config((c) => { c.family.members = [{ id: 'm_ana', name: 'Ana', color: '#336699', avatar: '🦊', kid: false, calendarId: null }]; })).includes('family'));
});

test('first steps: a household that already works never sees them; a new one keeps them until the last', () => {
  const shown = (c, screen, started = false) => steps.showFirstSteps(c, steps.firstSteps(c, { screen, family: true }), { screen, started });
  const works = config((c) => c.calendar.sources.push(src()));
  assert.equal(shown(works, true), false, 'a calendar and a screen: no list, although nobody added the family');
  assert.equal(shown(works, false), true);
  assert.equal(shown(works, true, true), true, 'started here before: it stays for the rest');
  const setup = config((c) => { c.calendar.sources.push(src()); c.admin = { firstSteps: { done: ['layout'] } }; });
  assert.equal(shown(setup, true), true);
  assert.deepEqual(steps.firstSteps(setup, { screen: true, family: true }).map((s) => [s.id, s.done]), [['calendar', true], ['screen', true], ['layout', true], ['family', false]]);
  steps.skipSteps(setup, ['family']);
  assert.equal(shown(setup, true), false);
  assert.deepEqual(validateConfig(setup).value.admin, { firstSteps: { done: ['layout'], skip: ['family'] } }, 'kept by the server');
});

test('config.admin.firstSteps: an empty mark stays, unknown steps go, wrong types are refused', () => {
  const v = (firstSteps) => validateConfig({ ...defaultConfig(), admin: { firstSteps } });
  assert.deepEqual(v({}).value.admin, { firstSteps: {} });
  assert.deepEqual(v({ skip: ['family', 'nope', 'calendar', 'family'], other: 1 }).value.admin, { firstSteps: { skip: ['calendar', 'family'] } });
  assert.deepEqual(v([]).errors.map((e) => e.path), ['admin.firstSteps']);
  assert.deepEqual(v({ skip: 'all' }).errors.map((e) => e.path), ['admin.firstSteps.skip']);
});

test('the setup wizard starts the list, with the layout ticked when one was picked', () => {
  const body = { password: 'Marco-test-9931x', passwordConfirm: 'Marco-test-9931x', language: 'en', screenName: 'Living room', calendars: [] };
  const run = (more) => {
    const { errors, value } = parseSetupBody({ ...body, ...more });
    assert.deepEqual(errors, []);
    return validateConfig(applySetup(defaultConfig(), value)).value;
  };
  assert.deepEqual(run({ layout: 'agenda' }).admin, { firstSteps: { done: ['layout'] } });
  assert.deepEqual(run({}).admin, { firstSteps: {} });
});
