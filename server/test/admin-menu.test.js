// The side menu as the household left it: what config.admin.menu keeps and refuses (core/menuCore.js), and how the admin
// puts it together with the pages of this server and the screens of the house (web/admin/menu.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_KEYS, healthBody } from '../capabilities.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { importPreview, makeBundle, mergeImport, parseImport } from '../core/backupsCore.js';
import { defaultMenu, menuOf, menuUrl, MENU_ACTIONS, MENU_GROUPS, MENU_PAGES } from '../core/menuCore.js';
import { loadWebModules } from './webModules.js';

const [capsMod, nav, model, dict] = await loadWebModules('/web/admin/caps.ts', '/web/admin/navFilter.ts', '/web/admin/menu.ts', '/web/admin/i18n-dict.ts');
const selfHosted = capsMod.capsFrom(healthBody({ version: '1.0.0', env: {} }));
const cloudWith = (on) => capsMod.capsFrom({ edition: 'cloud', tenancy: 'multi', runtime: 'workers', features: Object.fromEntries(FEATURE_KEYS.map((k) => [k, on.includes(k)])) });
const check = (menu) => {
  const r = validateConfig({ ...defaultConfig(), admin: { menu } });
  return { menu: r.value.admin?.menu, errors: r.errors.map((e) => e.path) };
};
const kept = (item) => check({ items: [item] }).menu?.items.find((it) => it.id === item.id);
const link = (o) => ({ kind: 'link', id: 'm_link1', url: 'http://192.168.1.1/', ...o });

const twoScreens = () => {
  const c = defaultConfig();
  c.screens = [{ ...c.screens[0], id: 's_a', slug: 'salon', name: 'Salón' }, { ...defaultScreenProfile({ id: 's_b', slug: 'cocina', name: 'Cocina' }), id: 's_b', slug: 'cocina', name: 'Cocina' }];
  c.defaultScreen = 's_a';
  return validateConfig(c).value;
};
const world = (cfg, caps = selfHosted, screenId = cfg.defaultScreen) => {
  const pages = nav.accountNav(nav.filterNav(nav.NAV_ITEMS, caps), caps);
  return { pages, groups: nav.navGroups(pages, { ...cfg, ...cfg.screens[0] }), caps, screens: cfg.screens, screenId, screenUrl: (id) => `/?screen=${id}` };
};
const rowsOf = (menu, w) => model.menuRows(menuOf(menu), w, () => true);
const inMenu = (rows, marked = '', errors = {}) => model.menuBlocks(rows, marked, errors).map((b) => [b.heading?.label ?? '', ...b.rows.map((r) => r.id)]);

test('the server and the admin know the same groups, pages and actions', () => {
  assert.deepEqual(MENU_GROUPS, nav.NAV_GROUPS.map((g) => g.id));
  assert.deepEqual([...MENU_PAGES].sort(), nav.NAV_ITEMS.map((n) => n.id).sort());
  assert.deepEqual(Object.keys(model.MENU_ACTION_META), MENU_ACTIONS);
  for (const m of Object.values(model.MENU_ACTION_META)) assert.ok(dict.EN[m.label], m.label);
});

test('validation: the usual menu is not stored; what is known and wrong is refused, what is not known is dropped', () => {
  assert.deepEqual(check(undefined), { menu: undefined, errors: [] });
  assert.deepEqual(check(defaultMenu()), { menu: undefined, errors: [] });
  assert.deepEqual(check({ bar: ['home', 'todo', 'family'] }), { menu: { bar: ['home', 'todo', 'family'] }, errors: [] });
  assert.deepEqual(check([]).errors, ['admin.menu']);
  assert.deepEqual(check({ items: {} }).errors, ['admin.menu.items']);
  assert.deepEqual(check({ bar: ['a', 'b', 'c', 'd'] }).errors, ['admin.menu.bar']);
  const wrong = (item, field) => assert.deepEqual(check({ items: [item] }).errors, [`admin.menu.items[0]${field}`], JSON.stringify(item));
  wrong('x', '');
  wrong({ kind: 'group', id: 'home', hidden: true }, '.hidden');
  wrong({ kind: 'group', id: 'system', hidden: true }, '.hidden');
  wrong({ kind: 'group', id: 'media', hidden: 'yes' }, '.hidden');
  wrong({ kind: 'heading', id: 'm_head', name: ' ' }, '.name');
  wrong({ kind: 'heading', id: 'm_head', name: 'x'.repeat(41) }, '.name');
  wrong({ kind: 'page', id: 'todo', page: 'todo' }, '.id');
  wrong({ kind: 'page', id: 'm_page', page: 'todo', anchor: '"><b>' }, '.anchor');
  wrong({ kind: 'page', id: 'm_page', page: 'background', screen: '../x' }, '.screen');
  wrong({ kind: 'action', id: 'm_view', action: 'view' }, '.screen');
  wrong(link({ name: 'x'.repeat(41) }), '.name');
  wrong(link({ icon: 'a b' }), '.icon');
  wrong(link({ emoji: '<img>' }), '.emoji');
  assert.deepEqual(check({ items: [link(), link()] }).errors, ['admin.menu.items[1].id']);
  // from a newer Marco
  const newer = check({ items: [{ kind: 'folder', id: 'x' }, { kind: 'group', id: 'robots' }, { kind: 'page', id: 'm_robo', page: 'robots' }, { kind: 'action', id: 'm_danc', action: 'dance' }, ...defaultMenu().items], bar: ['robots', 'home'] });
  assert.deepEqual(newer, { menu: { bar: ['home'] }, errors: [] });
  // fields nobody asked for do not get in
  assert.deepEqual(kept({ kind: 'page', id: 'm_page', page: 'todo', name: ' Compra ', emoji: '🛒', icon: 'list', url: 'x', extra: 1 }), { kind: 'page', id: 'm_page', page: 'todo', name: 'Compra', emoji: '🛒' });
});

test('validation: at most 20 entries and 5 headings', () => {
  const n = (count, make) => Array.from({ length: count }, (_, i) => make(`m_n${String(i).padStart(4, '0')}`));
  const page = (id) => ({ kind: 'page', id, page: 'todo' });
  const heading = (id) => ({ kind: 'heading', id, name: 'T' });
  assert.deepEqual(check({ items: n(20, page) }).errors, []);
  assert.deepEqual(check({ items: n(21, page) }).errors, ['admin.menu.items[20]']);
  assert.deepEqual(check({ items: n(5, heading) }).errors, []);
  assert.deepEqual(check({ items: n(6, heading) }).errors, ['admin.menu.items[5]']);
});

test('links: http and https only, in every disguise', () => {
  for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'java\nscript:alert(1)', ' javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'ftp://a/', '//router/', 'router', 'http:', 'http://', 'http:///x', 'https://user:pass@router/', 'http://user@router/', 'http://a/"onclick=', 'http://a/ b', 'http://a\\b', 'x'.repeat(2000), 7, null]) {
    assert.equal(menuUrl(bad), null, String(bad));
    assert.deepEqual(check({ items: [link({ url: bad })] }).errors, ['admin.menu.items[0].url'], String(bad));
  }
  assert.equal(menuUrl('http://192.168.1.1:8080/a?b=1#c'), 'http://192.168.1.1:8080/a?b=1#c');
  assert.equal(menuUrl(' HTTPS://Casa.example '), 'https://casa.example/');
  // one that got into the file by hand is not a link in the menu either
  const w = world(twoScreens());
  const row = model.menuRows({ items: [link({ url: 'javascript:alert(1)' })], bar: [] }, w, () => true)[0];
  assert.deepEqual([row.gone, row.href], ['server', undefined]);
});

test('a group that a later Marco adds goes to the end of a changed menu, in sight', () => {
  const old = { items: [{ kind: 'group', id: 'system' }, { kind: 'heading', id: 'house' }, { kind: 'group', id: 'media', hidden: true }, { kind: 'group', id: 'home' }] };
  const items = menuOf(old).items;
  assert.deepEqual(items.slice(0, 4), old.items);
  assert.deepEqual(items.slice(4), MENU_GROUPS.filter((id) => !['system', 'media', 'home'].includes(id)).map((id) => ({ kind: 'group', id })));
  assert.deepEqual(check(old).menu.items, items);
});

test('the menu: hidden groups wait until they are open or have errors, headings without rows go', () => {
  const w = world(twoScreens());
  assert.deepEqual(inMenu(rowsOf(undefined, w)), [['', 'home', 'screen'], ['Toda la casa', ...MENU_GROUPS.slice(2)]]);
  const rows = rowsOf({ items: [{ kind: 'group', id: 'media', hidden: true }, { kind: 'heading', id: 'm_empty', name: 'Vacío' }, { kind: 'heading', id: 'm_mine', name: 'Mío' }, link(), { kind: 'heading', id: 'house', hidden: true }] }, w);
  const at = (page, anchor = '') => model.markedRow(rows, { page, anchor, screenId: 's_a' });
  const mine = ['Mío', 'm_link1', ...MENU_GROUPS.filter((id) => id !== 'media')];
  assert.deepEqual(inMenu(rows), [mine]);
  assert.equal(at('videos'), 'media');
  assert.deepEqual(inMenu(rows, at('videos')), [['', 'media'], mine]);
  assert.deepEqual(inMenu(rows, '', { immich: 2 }), [['', 'media'], mine]);
});

test('entries follow what they open: names, addresses, and what is gone', () => {
  const cfg = twoScreens();
  const items = [
    { kind: 'page', id: 'm_back', page: 'background', screen: 's_b' },
    { kind: 'page', id: 'm_rout', page: 'family', anchor: 'fam-routines' },
    { kind: 'page', id: 'm_night', page: 'screen', anchor: 'scr-night' },
    { kind: 'action', id: 'm_view', action: 'view', screen: 's_b' },
    { kind: 'action', id: 'm_priv', action: 'private-hour' },
    link({ name: 'Router' }),
  ];
  const of = (c, caps) => Object.fromEntries(rowsOf({ items }, world(c, caps)).filter((r) => r.kind === 'entry').map((r) => [r.id, r]));
  let r = of(cfg);
  assert.deepEqual([r.m_back.label, r.m_back.href], ['Fondo · Cocina', '#/background?screen=cocina']);
  assert.equal(r.m_rout.href, '#/family/fam-routines');
  assert.equal(r.m_night.href, '#/screen/scr-night?screen=salon', 'without a screen of its own: the chosen one');
  assert.deepEqual([r.m_view.label, r.m_view.href, r.m_view.outside], ['Abrir Cocina', '/?screen=s_b', true]);
  assert.deepEqual([r.m_priv.href, r.m_priv.outside], [undefined, false]);
  assert.deepEqual([r.m_link1.label, r.m_link1.href, r.m_link1.outside], ['Router', 'http://192.168.1.1/', true]);
  // renamed
  cfg.screens[1].name = 'Comedor';
  cfg.screens[1].slug = 'comedor';
  r = of(cfg);
  assert.deepEqual([r.m_back.label, r.m_back.href], ['Fondo · Comedor', '#/background?screen=comedor']);
  // deleted: the server keeps the entry for the editor, the menu does not show it
  const less = validateConfig({ ...cfg, screens: [cfg.screens[0]], admin: { menu: { items } } }).value;
  assert.ok(less.admin.menu.items.some((it) => it.id === 'm_back'));
  r = of(less);
  assert.deepEqual([r.m_back.gone, r.m_view.gone, r.m_rout.gone, r.m_night.href], ['screen', 'screen', '', '#/screen/scr-night']);
  assert.ok(!inMenu(rowsOf({ items }, world(less))).flat().some((id) => id === 'm_back' || id === 'm_view'));
  // a server without the family, private mode or Home Assistant
  const few = cloudWith(['status', 'cameras']);
  r = of(cfg, few);
  assert.deepEqual([r.m_rout.gone, r.m_priv.gone, r.m_back.gone], ['server', 'server', '']);
  const shown = inMenu(rowsOf({ items }, world(cfg, few))).flat();
  for (const id of ['family', 'meals', 'widgets', 'media', 'm_rout', 'm_priv']) assert.ok(!shown.includes(id), id);
  assert.ok(shown.includes('ha') && !model.menuChoices(world(cfg, few)).some((c) => c.page === 'family'));
});

test('one row is marked: the entry of that very place, else its group', () => {
  const w = world(twoScreens());
  const items = [{ kind: 'page', id: 'm_sett', page: 'screen' }, { kind: 'page', id: 'm_night', page: 'screen', anchor: 'scr-night' }, { kind: 'page', id: 'm_kitc', page: 'screen', screen: 's_b' }];
  const rows = rowsOf({ items }, w);
  const at = (page, anchor, screenId) => model.markedRow(rows, { page, anchor, screenId });
  assert.equal(at('screen', '', 's_a'), 'm_sett');
  assert.equal(at('screen', 'scr-night', 's_a'), 'm_night');
  assert.equal(at('screen', '', 's_b'), 'm_kitc');
  assert.equal(at('background', '', 's_a'), 'screen');
});

test('the phone bar: own entries, a swap, and the usual ones in the place of what is gone', () => {
  const w = world(twoScreens());
  const items = [link(), { kind: 'page', id: 'm_gone', page: 'background', screen: 's_zz' }];
  const bar = (m) => model.barRows(menuOf(m), rowsOf(m, w)).map((r) => r.id);
  assert.deepEqual(bar(undefined), ['home', 'alerts', 'family']);
  assert.deepEqual(bar({ items, bar: ['m_link1', 'm_gone', 'home'] }), ['m_link1', 'home', 'alerts']);
  assert.deepEqual(model.setBar(menuOf(undefined), ['home', 'alerts', 'family'], 0, 'family').bar, ['family', 'alerts', 'home']);
  assert.deepEqual(model.barRows(defaultMenu(), rowsOf(undefined, world(twoScreens(), cloudWith(['status'])))).map((r) => r.id), ['home'], 'a server without alerts and family: as it was');
});

test('moving among the rows in sight leaves the others in their place', () => {
  const m = model.moveRow(defaultMenu(), ['home', 'screen', 'house', 'calendar', 'system'], 4, 1);
  const ids = m.items.map((it) => it.id);
  assert.deepEqual(ids.filter((id) => ['home', 'screen', 'house', 'calendar', 'system'].includes(id)), ['home', 'system', 'screen', 'house', 'calendar']);
  assert.equal(ids.indexOf('family'), defaultMenu().items.findIndex((it) => it.id === 'family'));
  assert.equal(new Set(ids).size, defaultMenu().items.length);
});

test('an exported menu comes back with an import, and a file without one leaves the menu there is', () => {
  const cfg = twoScreens();
  cfg.admin = { menu: { items: [link(), { kind: 'group', id: 'media', hidden: true }] } };
  const full = validateConfig(cfg).value;
  const bundle = makeBundle(full, { appVersion: '1.0.0' });
  const plain = twoScreens();
  const read = parseImport(bundle);
  assert.equal(read.ok, true);
  assert.equal(importPreview(bundle, plain).sections.find((s) => s.key === 'admin').changed, true);
  assert.deepEqual(mergeImport(plain, read.value, ['admin']).admin, full.admin);
  assert.deepEqual(mergeImport(full, parseImport(makeBundle(plain, { appVersion: '1.0.0' })).value).admin, full.admin);
});
