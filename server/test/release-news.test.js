// "What's new" (web/admin/news): when it is due, what config.admin.newsSeen keeps through a new install, an upgrade, an
// import and a restore, that every presentation is whole in every language and points at pages that exist, and the check
// before a release. When it opens on the page is in release-news-browser.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { FEATURE_KEYS, healthBody } from '../capabilities.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { importPreview, makeBundle, mergeImport, parseImport } from '../core/backupsCore.js';
import { describeChanges } from '../core/historyCore.js';
import { LANGS } from '../core/lib/i18n.js';
import { restoredConfig } from '../history.js';
import { applySetup, parseSetupBody } from '../setup.js';
import { newsProblems } from '../../scripts/release-news.mjs';
import { loadWebModules } from './webModules.js';

const [news, capsMod, nav, search] = await loadWebModules('/web/admin/news/index.ts', '/web/admin/caps.ts', '/web/admin/navFilter.ts', '/web/admin/searchIndex.ts');
const DIR = new URL('../../web/admin/news/', import.meta.url).pathname;
const on = (version) => capsMod.capsFrom(healthBody({ version, env: {} }));
const config = (admin) => validateConfig({ ...defaultConfig(), ...(admin ? { admin } : {}) }).value;
const HOME = { cards: [{ id: 'todo', width: 'half' }] };

test('due: once per presentation, the newest one and, in the same go, the ones that were skipped', () => {
  const versions = ['1.2.0', '1.1.0', '1.0.0'];
  const due = (version, seen) => news.newsDue(on(version), seen, versions);
  assert.deepEqual(due('1.0.0', undefined), { version: '1.0.0', missed: [], earlier: [] }, 'from before this existed');
  assert.equal(due('1.0.0', '1.0.0'), null, 'seen');
  assert.equal(due('1.0.3', '1.0.0'), null, 'a patch with nothing to tell');
  assert.equal(due('0.70.0', undefined), null, 'not installed yet');
  assert.deepEqual(due('1.2.1', undefined), { version: '1.2.0', missed: ['1.1.0', '1.0.0'], earlier: [] }, '0.70 to 1.2');
  assert.deepEqual(due('1.2.0', '1.0.4'), { version: '1.2.0', missed: ['1.1.0'], earlier: [] });
  assert.equal(due('1.0.0', '1.2.0'), null, 'back on an older version');
  assert.equal(due('1.1.0-beta.1', '1.0.0'), null, 'its own comes with the final version');
  assert.equal(due('test', undefined), null);
  // opened by hand: seen or not
  assert.deepEqual(news.newsNow(on('1.1.4'), versions), { version: '1.1.0', missed: [], earlier: ['1.0.0'] });
  assert.equal(news.newsNow(on('0.70.0'), versions), null);
  // in Marco Cloud too
  const cloud = capsMod.capsFrom({ ...healthBody({ version: '1.2.0', env: {} }), edition: 'cloud', runtime: 'workers' });
  assert.deepEqual(news.newsDue(cloud, '1.1.0', versions), { version: '1.2.0', missed: [], earlier: [] });
  assert.equal(news.newsDue(cloud, '1.2.0', versions), null, 'a household made with this version starts with it seen');
});

test('several versions in one go: all their slides, and one goodbye at the end', async () => {
  const [now, before] = await loadWebModules('/web/admin/news/1.1.0/slides.tsx', '/web/admin/news/1.0.0/slides.tsx');
  const caps = on('1.1.0');
  const chapter = (version, { slides }) => ({ version, ...news.slidesFor(caps, slides, JSON.parse(fs.readFileSync(path.join(DIR, version, 'es.json'), 'utf8'))) });
  const [a, b] = [chapter('1.1.0', now), chapter('1.0.0', before)];
  assert.deepEqual(news.joinChapters([a]), [a], 'a single one is as it is');
  const [first, last] = news.joinChapters([a, b]);
  assert.deepEqual(first.slides.map((s) => s.id), a.slides.map((s) => s.id).slice(0, -1));
  assert.deepEqual(last.slides.map((s) => s.id), b.slides.map((s) => s.id), 'nothing of 1.0 is lost');
  assert.equal(last.slides.at(-1), a.slides.at(-1), 'the goodbye is the newest one');
  assert.equal(last.text.slides.ready, a.text.slides.ready);
});

test('the address to look at one, whatever the version', () => {
  const versions = ['1.1.0', '1.0.0'];
  assert.deepEqual(news.newsAt('#/whats-new', versions), { version: '1.1.0', missed: [], earlier: ['1.0.0'] });
  assert.deepEqual(news.newsAt('#/whats-new/1.0.0', versions), { version: '1.0.0', missed: [], earlier: [] });
  for (const h of ['#/whats-new/9.9.9', '#/news', '#/news/news-feeds', '', '#/whats-new/../x']) assert.equal(news.newsAt(h, versions), null, h);
});

test('config.admin.newsSeen: a version, or an error; nothing else of the admin changes', () => {
  assert.deepEqual(config({ newsSeen: '1.0.0' }).admin, { newsSeen: '1.0.0' });
  assert.deepEqual(config({ newsSeen: '1.1.0-beta.2', home: HOME }).admin.newsSeen, '1.1.0-beta.2');
  assert.equal(config({ newsSeen: null }).admin, undefined);
  for (const bad of ['', 'latest', '1.0', 1, {}, '1.0.0"><b>', `1.0.0-${'x'.repeat(60)}`]) {
    const r = validateConfig({ ...defaultConfig(), admin: { newsSeen: bad } });
    assert.deepEqual(r.errors.map((e) => e.path), ['admin.newsSeen'], String(bad));
    assert.equal(r.value.admin, undefined);
  }
});

test('a new install has nothing to be told: on its first start and at the end of the wizard', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-news-'));
  try {
    store.initStore(dir, { version: '1.0.0' });
    assert.equal(store.getConfig().admin.newsSeen, '1.0.0');
    assert.equal(store.getConfig().revision, 1, 'still a config nobody saved: the wizard asks for no token');
    // the same folder with the next version: that one is news
    store.initStore(dir, { version: '1.1.0' });
    assert.equal(store.getConfig().admin.newsSeen, '1.0.0');
    // an install of 0.70 that is updated: nothing is written, so it is shown
    const { admin: _none, ...old } = store.getConfig();
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(old));
    store.initStore(dir, { version: '1.0.0' });
    assert.equal(store.getConfig().admin, undefined);
    assert.equal(news.newsDue(on('1.0.0'), store.getConfig().admin?.newsSeen, ['1.0.0']).version, '1.0.0');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  // the folder was made by an older version, and the wizard is finished with this one
  const { value } = parseSetupBody({ password: 'Marco-test-9931x', passwordConfirm: 'Marco-test-9931x', language: 'en', screenName: 'Living room', calendars: [] });
  assert.deepEqual(validateConfig(applySetup(defaultConfig(), value, '1.0.0')).value.admin, { firstSteps: {}, newsSeen: '1.0.0' });
});

test('an import and a restore leave what was seen here as it is, and never ask about it', () => {
  const fileOf = (admin) => JSON.parse(JSON.stringify(makeBundle(config(admin), { appVersion: '0.70.0', secrets: null })));
  const imported = (cur, file, sections) => mergeImport(cur, parseImport(file).value, sections).admin;
  const line = (cur, file) => importPreview(file, cur, 'en').sections.find((s) => s.key === 'admin');
  const here = config({ newsSeen: '1.0.0', home: HOME });
  assert.deepEqual(imported(here, fileOf(undefined)), here.admin);
  assert.deepEqual(imported(here, fileOf({ newsSeen: '9.0.0' })), here.admin, 'a file with that alone brings nothing of the admin');
  assert.equal(line(here, fileOf({ newsSeen: '9.0.0' })), undefined);
  assert.deepEqual(imported(here, fileOf({ newsSeen: '9.0.0', menu: { bar: ['todo', 'home', 'family'] } })), { menu: { bar: ['todo', 'home', 'family'] }, newsSeen: '1.0.0' });
  assert.deepEqual(imported(here, fileOf({ menu: { bar: ['todo', 'home', 'family'] } }), ['weather']), here.admin);
  assert.equal(line(here, fileOf({ newsSeen: '0.9.0', home: HOME })).changed, false);
  // one that never saw it does not get it from the file
  assert.equal(imported(config(), fileOf({ newsSeen: '1.0.0', home: HOME })).newsSeen, undefined);

  assert.equal(restoredConfig(config({ home: HOME }), here).value.admin.newsSeen, '1.0.0');
  assert.deepEqual(restoredConfig(config(), config({ newsSeen: '1.0.0' })).value.admin, { newsSeen: '1.0.0' });
  assert.equal(restoredConfig(config({ newsSeen: '1.0.0' }), config()).value.admin, undefined);
  // the change history names it, from nothing too
  assert.deepEqual(describeChanges(config(), config({ newsSeen: '1.0.0' })).changes, [{ area: 'admin', what: 'changed', items: [{ op: 'set', field: 'admin.newsSeen' }], more: 0 }]);
});

test('every presentation is whole: languages, slides, buttons that go somewhere, plain texts', async () => {
  assert.ok(news.NEWS_VERSIONS.includes('1.0.0'));
  const pages = new Map(nav.NAV_ITEMS.map((n) => [n.id, n]));
  const modules = await loadWebModules(...news.NEWS_VERSIONS.map((v) => `/web/admin/news/${v}/slides.tsx`));
  news.NEWS_VERSIONS.forEach((v, i) => {
    assert.deepEqual(newsProblems(v), []);
    const { slides } = modules[i];
    for (const lang of LANGS) {
      const t = JSON.parse(fs.readFileSync(path.join(DIR, v, `${lang}.json`), 'utf8'));
      assert.deepEqual(Object.keys(t.slides), slides.map((s) => s.id), `${v} ${lang}`);
      for (const s of slides) {
        const { title, text, points = [], button } = t.slides[s.id];
        assert.equal(!!button, !!s.to, `${v} ${lang} ${s.id}: a button has a text and a place`);
        assert.ok(points.length <= 3 && title.length <= 45 && text.length <= 215, `${v} ${lang} ${s.id}: short (${title.length}, ${text.length})`);
        const all = [title, text, ...points, button ?? ''].join('\n');
        assert.doesNotMatch(all, /—/, `${v} ${lang} ${s.id}`);
        if (lang === 'fr') assert.doesNotMatch(all, /[^\u00a0\d][:;!?»%]|«[^\u00a0]/, `${v} fr ${s.id}: no-break spaces`);
        if (lang === 'fr' || lang === 'it') assert.doesNotMatch(all, /'/, `${v} ${lang} ${s.id}: ’`);
      }
    }
    assert.deepEqual(slides.map((s) => !!s.closing), slides.map((_, k) => k === slides.length - 1), `${v}: the goodbye, and only it, is last`);
    for (const s of slides) {
      for (const f of [s.feature, s.to?.feature, ...(s.points ?? [])].flat()) assert.ok(f === undefined || FEATURE_KEYS.includes(f), `${s.id}: ${f}`);
      if (s.to) {
        assert.ok(pages.has(s.to.page), s.id);
        if (s.to.anchor) assert.ok(search.SETTINGS_INDEX.some((x) => x.route === s.to.page && x.anchor === s.to.anchor), `${s.id}: ${s.to.anchor}`);
      }
      if ('screen' in s) {
        const q = new URLSearchParams(s.screen);
        assert.ok(['drawn', 'hills', 'moving'].includes(q.get('photo')), `${s.id}: no photo from the internet`);
        assert.ok(!q.has('lang') && !q.has('now') && !q.has('demo') && !q.has('preview'), `${s.id}: the frame sets these`);
      }
    }
  });
});

test('1.0.0 says only what the server has: without the home network, its slides still hold', async () => {
  const [{ slides }] = await loadWebModules('/web/admin/news/1.0.0/slides.tsx');
  const text = JSON.parse(fs.readFileSync(path.join(DIR, '1.0.0', 'en.json'), 'utf8'));
  const of = (off) => {
    const h = healthBody({ version: '1.0.0', env: {} });
    return news.slidesFor(capsMod.capsFrom({ ...h, features: { ...h.features, ...Object.fromEntries(off.map((k) => [k, false])) } }), slides, text);
  };
  const all = of([]);
  assert.deepEqual(all.slides.map((s) => s.id), ['story', 'menu', 'touch', 'events', 'lists', 'home', 'photos', 'tells', 'everybody', 'ha', 'places', 'ready']);
  assert.deepEqual(JSON.parse(JSON.stringify(all.text)).slides, Object.fromEntries(all.slides.map((s) => [s.id, text.slides[s.id]])));
  const away = of(['eink', 'mqtt', 'photoFolders', 'immich', 'homeassistant']);
  assert.ok(!away.slides.some((s) => s.id === 'photos' || s.id === 'ha'));
  const places = away.slides.find((s) => s.id === 'places');
  assert.equal(places.to, undefined);
  assert.equal(away.text.slides.places.points.length, 2);
  assert.doesNotMatch(JSON.stringify(away.text), /E-?ink|MQTT|Kindle|NAS|Immich/);
  // the picture of the panel, made by the server's own e-ink image, in every language
  for (const lang of LANGS) {
    const png = fs.readFileSync(path.join(DIR, '1.0.0', 'eink', `${lang}.png`));
    assert.deepEqual([png.toString('latin1', 1, 4), png.readUInt32BE(16), png.readUInt32BE(20)], ['PNG', 800, 480], lang);
    assert.ok(png.length < 12_000, lang);
  }
});

test('1.0.0 in Marco Cloud: nothing of the home network, in any language, and its own list of changes', async () => {
  const [{ slides }] = await loadWebModules('/web/admin/news/1.0.0/slides.tsx');
  const h = healthBody({ version: '1.0.0', env: {} });
  const off = ['homeassistant', 'immich', 'photoFolders', 'mqtt', 'eink', 'haIntegration', 'haApp', 'calendarWriteAccounts', 'camerasLan', 'mealie', 'videos'];
  const cloud = capsMod.capsFrom({ ...h, edition: 'cloud', runtime: 'workers', features: { ...h.features, ...Object.fromEntries(off.map((k) => [k, false])) } });
  for (const lang of LANGS) {
    const { slides: shown, text } = news.slidesFor(cloud, slides, JSON.parse(fs.readFileSync(path.join(DIR, '1.0.0', `${lang}.json`), 'utf8')));
    assert.deepEqual(shown.map((s) => s.id), ['story', 'menu', 'touch', 'eventsCloud', 'lists', 'home', 'tells', 'everybody', 'assistants', 'outage', 'ready']);
    const list = JSON.parse(fs.readFileSync(path.join(DIR, '1.0.0', 'cloud', `${lang}.json`), 'utf8'));
    assert.ok(list.groups.every((g) => g.title && g.items.length));
    for (const words of [JSON.stringify(text), JSON.stringify(list)]) {
      assert.doesNotMatch(words, /Home Assistant|MQTT|Immich|NAS\b|ESPHome|Kindle|Android|Ollama|servidor|serveur|Server|server|serwer|GitHub|—/, lang);
    }
    if (lang === 'fr') assert.doesNotMatch(JSON.stringify(list.groups.flatMap((g) => [g.title, ...g.items])).replace(/"/g, ''), /[^\u00a0\d][:;!?»%]|«[^\u00a0]/);
  }
  assert.ok(news.hasChanges('1.0.0'));
  assert.equal(news.hasChanges('0.70.0'), false);
});

test('1.1.0: the e-ink pictures in every language, and nothing of the home network in Marco Cloud', async () => {
  const [{ slides }] = await loadWebModules('/web/admin/news/1.1.0/slides.tsx');
  const h = healthBody({ version: '1.1.0', env: {} });
  const cloud = capsMod.capsFrom({ ...h, edition: 'cloud', runtime: 'workers' });
  for (const lang of LANGS) {
    for (const design of ['bigCalendar', 'agenda', 'simpleDay']) {
      const png = fs.readFileSync(path.join(DIR, '1.1.0', 'eink', `${lang}-${design}.png`));
      assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20), png.length < 12_000], [800, 480, true], lang);
    }
    const { slides: shown, text } = news.slidesFor(cloud, slides, JSON.parse(fs.readFileSync(path.join(DIR, '1.1.0', `${lang}.json`), 'utf8')));
    assert.deepEqual(shown.map((s) => s.id), ['lists', 'einkCloud', 'assistants', 'ready']);
    const list = fs.readFileSync(path.join(DIR, '1.1.0', 'cloud', `${lang}.json`), 'utf8');
    assert.doesNotMatch(JSON.stringify(text) + list, /Home Assistant|servidor|serveur|[Ss]erver|serwer|GitHub|—/, lang);
    if (lang === 'fr') assert.doesNotMatch(JSON.stringify(JSON.parse(list).groups.flatMap((g) => [g.title, ...g.items])).replace(/"/g, ''), /[^\u00a0\d][:;!?»%]|«[^\u00a0]/);
  }
});

test('1.3.0: in Marco Cloud no live camera, motion alert or video; the window and the card that comes on at once do show', async () => {
  const [{ slides }] = await loadWebModules('/web/admin/news/1.3.0/slides.tsx');
  const h = healthBody({ version: '1.3.0', env: {} });
  const off = ['homeassistant', 'doorbellLive', 'camerasLan', 'videos', 'ambientVideo'];
  const cloud = capsMod.capsFrom({ ...h, edition: 'cloud', runtime: 'workers', features: { ...h.features, ...Object.fromEntries(off.map((k) => [k, false])) } });
  for (const lang of LANGS) {
    const all = JSON.parse(fs.readFileSync(path.join(DIR, '1.3.0', `${lang}.json`), 'utf8'));
    assert.deepEqual(news.slidesFor(on('1.3.0'), slides, all).slides.map((s) => s.id), ['window', 'camera', 'video', 'ready']);
    const { slides: shown, text } = news.slidesFor(cloud, slides, all);
    assert.deepEqual(shown.map((s) => s.id), ['window', 'cameraCloud', 'ready']);
    assert.equal(text.slides.window.points.length, 1, `${lang}: nothing of motion alerts`);
    const list = fs.readFileSync(path.join(DIR, '1.3.0', 'cloud', `${lang}.json`), 'utf8');
    assert.doesNotMatch(JSON.stringify(text) + list, /Home Assistant|v[ií]d[eé]o|wideo|\bfilm|servidor|serveur|[Ss]erver|serwer|GitHub|—/i, lang);
    if (lang === 'fr') assert.doesNotMatch(JSON.stringify(JSON.parse(list).groups.flatMap((g) => [g.title, ...g.items])).replace(/"/g, ''), /[^\u00a0\d][:;!?»%]|«[^\u00a0]/);
  }
});

test('the check before a release: x.y.0 needs one in every language, a patch may say it has none', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-news-check-'));
  const write = (v, lang, text) => fs.writeFileSync(path.join(dir, v, `${lang}.json`), JSON.stringify(text));
  const text = { title: 'Marco 2.0', slides: { a: { title: 'A', text: 'B', points: ['C'] } } };
  try {
    fs.writeFileSync(path.join(dir, 'none.json'), '["2.0.1", "2.1.0"]');
    assert.match(newsProblems('2.0.0', dir).join(), /no presentation: add web\/admin\/news\/2\.0\.0/);
    assert.match(newsProblems('2.1.0', dir).join(), /no presentation/, 'a minor version cannot say it has none');
    assert.match(newsProblems('2.1.0-rc.1', dir).join(), /no presentation/);
    assert.deepEqual(newsProblems('2.0.1', dir), []);
    assert.match(newsProblems('2.0.2', dir).join(), /none\.json/);
    fs.mkdirSync(path.join(dir, '2.0.0'));
    fs.writeFileSync(path.join(dir, '2.0.0', 'slides.tsx'), '');
    fs.mkdirSync(path.join(dir, '2.0.0', 'cloud'));
    for (const l of LANGS) (write('2.0.0', l, text), write('2.0.0/cloud', l, { groups: [{ title: 'A', items: ['B'] }] }));
    assert.deepEqual(newsProblems('2.0.0', dir), []);
    fs.cpSync(path.join(dir, '2.0.0', 'cloud'), path.join(dir, '2.0.2', 'cloud'), { recursive: true });
    assert.deepEqual(newsProblems('2.0.2', dir), [], 'a patch with only the list of Marco Cloud');
    fs.rmSync(path.join(dir, '2.0.0', 'it.json'));
    fs.rmSync(path.join(dir, '2.0.0', 'cloud', 'nl.json'));
    write('2.0.0', 'fr', { ...text, slides: { a: { title: 'A', text: 'B' } } });
    write('2.0.0', 'de', { ...text, title: ' ' });
    fs.writeFileSync(path.join(dir, '2.0.0', 'pl.json'), '{');
    const bad = newsProblems('2.0.0', dir).join('\n');
    for (const re of [/2\.0\.0\/it\.json is missing/, /cloud\/nl\.json is missing/, /fr\.json does not have the same texts/, /de\.json has an empty text/, /pl\.json is not valid JSON/]) assert.match(bad, re);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
