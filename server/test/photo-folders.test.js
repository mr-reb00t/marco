// Photos from a folder (server/photoFolders.js, core/folderCore.js): what may be read and what never is, the WebDAV
// listing with answers that lie, sign-in, HEIC, EXIF, who may load a photo, and the admin routes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as store from '../store.js';
import { validateConfig } from '../core/validate.js';
import { defaultConfig } from '../core/defaults.js';
import { displayConfig } from '../core/screens.js';
import { exportSecrets, sanitizeImportedSecrets } from '../core/backupsCore.js';
import { davUrl, folderTree, parseListing, sanitizeFolderPicks, sanitizeFolders } from '../core/folderCore.js';
import { displayKeyFor } from '../displayAccess.js';
import * as folders from '../photoFolders.js';
import { fakeDav, until, withApp } from './sourcesServer.js';

/** A JPEG of w×h, a red square on grey at (fx, fy), with an EXIF orientation and a date. */
async function photo(w = 300, h = 200, { orientation, date, fx = 0.8, fy = 0.3 } = {}) {
  const s = Math.round(Math.min(w, h) * 0.3);
  const spot = await sharp({ create: { width: s, height: s, channels: 3, background: '#e0956f' } }).png().toBuffer();
  let img = sharp({ create: { width: w, height: h, channels: 3, background: '#5a6470' } }).composite([{ input: spot, left: Math.round(w * fx - s / 2), top: Math.round(h * fy - s / 2) }]);
  if (orientation || date) img = img.withExif({ IFD0: { ...(orientation ? { Orientation: String(orientation) } : {}) }, IFD2: { ...(date ? { DateTimeOriginal: date } : {}) } });
  if (orientation) img = img.withMetadata({ orientation });
  return img.jpeg().toBuffer();
}
const local = (p, over = {}) => ({ id: 'pf_nas01', name: 'NAS', type: 'local', path: p, ...over });
const play = (c, sub = '') => Object.assign(c.screens[0].background, { source: 'folder', folders: [{ id: 'pf_nas01', sub }] });

test('config: folders and picks are checked, and a server without the home network refuses the source', () => {
  const errs = [];
  const list = sanitizeFolders([
    { name: ' Fotos ', path: '/nas/Fotos', rescanHours: 24 }, { type: 'webdav', name: 'Nube', url: 'https://nas.local/dav', user: 'ana', insecureTls: true },
    { type: 'webdav', name: 'x', url: 'https://ana:clave@nas.local/dav' }, { name: 'rel', path: '../etc' }, { type: 'ftp', name: 'y' },
  ], (p) => errs.push(p), () => `pf_${errs.length}new`);
  assert.deepEqual(errs, ['photoFolders[2].url', 'photoFolders[3].path', 'photoFolders[4].type']);
  assert.deepEqual(list[0], { id: 'pf_0new', name: 'Fotos', type: 'local', path: '/nas/Fotos', rescanHours: 24 });
  assert.deepEqual(list[1], { id: 'pf_0new', name: 'Nube', type: 'webdav', url: 'https://nas.local/dav/', user: 'ana', insecureTls: true });
  const bad = [];
  assert.deepEqual(sanitizeFolderPicks([{ id: 'pf_nas01', sub: '/2024//Verano/' }, { id: 'pf_nas01', sub: '2024/Verano' }, { id: 'pf_nas01', sub: '2024/../../etc' }, { id: '../x' }], (p) => bad.push(p)), [{ id: 'pf_nas01', sub: '2024/Verano' }]);
  assert.equal(bad.length, 2);

  const c = defaultConfig();
  c.photoFolders = [local('/nas/Fotos')];
  play(c, 'Verano');
  c.screens[0].background.rules = [{ when: { type: 'date', on: '12-25' }, photos: { source: 'folder', folderId: 'pf_nas01', sub: 'Navidad' } }];
  const ok = validateConfig(c);
  assert.deepEqual(ok.errors, []);
  assert.equal(ok.value.screens[0].background.rules[0].photos.sub, 'Navidad');
  const cloud = validateConfig(c, { immichAvailable: false });
  assert.deepEqual(cloud.errors.map((e) => e.path).sort(), ['screens[0].background.rules[0].photos.source', 'screens[0].background.source']);
  assert.equal('photoFolders' in cloud.value, false);
  // nothing set up: the config stays as it was
  assert.equal('photoFolders' in validateConfig(defaultConfig()).value, false);
});

test('a display never learns which folders play', () => {
  const c = defaultConfig();
  c.photoFolders = [local('/nas/Secret place')];
  play(c, 'Private/2024');
  const { value } = validateConfig(c);
  const wire = displayConfig(value, value.screens[0]);
  const text = JSON.stringify(wire);
  for (const s of ['pf_nas01', 'Secret', 'Private/2024', '/nas']) assert.equal(text.includes(s), false, s);
  play(c, 'Other');
  const other = validateConfig(c).value;
  assert.notEqual(wire.background.foldersSig, displayConfig(other, other.screens[0]).background.foldersSig, 'another choice is another list');
});

test('WebDAV listing: only what is directly inside the folder that was asked for, whatever the server says', () => {
  const base = davUrl('https://nas.local/dav/Mis%20fotos');
  const item = (href, dir = false) => `<D:response><D:href>${href}</D:href><D:propstat><D:prop><D:resourcetype>${dir ? '<D:collection/>' : ''}</D:resourcetype><D:getcontentlength>10</D:getcontentlength></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  const list = (rel, ...items) => parseListing(`<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${items.join('')}</D:multistatus>`, base, rel).map((e) => (e.dir ? `${e.rel}/` : e.rel));
  assert.deepEqual(list('', item('/dav/Mis%20fotos/', true), item('/dav/Mis%20fotos/a%20%26%20b.jpg'), item('/dav/Mis%20fotos/Verano/', true), item('/dav/Mis%20fotos/c &amp; d.jpg')), ['a & b.jpg', 'Verano/', 'c & d.jpg']);
  assert.deepEqual(list('',
    item('https://evil.example/dav/Mis%20fotos/x.jpg'), item('//evil.example/dav/Mis%20fotos/x.jpg'), // another host
    item('/dav/otra/x.jpg'), item('/etc/passwd'), item('/dav/Mis%20fotos/../otra/x.jpg'), item('/dav/Mis%20fotos/%2e%2e/x.jpg'), // outside
    item('/dav/Mis%20fotos/..%2f..%2fetc.jpg'), item('/dav/Mis%20fotos/a%00.jpg'), item('/dav/Mis%20fotos/%zz.jpg'), // names that are paths
    item('/dav/Mis%20fotos/uno/dos.jpg'), item('javascript:alert(1)'), // not directly inside
  ), []);
  // a subfolder that lists itself or its parent again would be read for ever
  assert.deepEqual(list('Verano', item('/dav/Mis%20fotos/', true), item('/dav/Mis%20fotos/Verano/', true), item('/dav/Mis%20fotos/otra/', true), item('/dav/Mis%20fotos/Verano/playa.jpg')), ['Verano/playa.jpg']);
  assert.throws(() => parseListing('<html>login</html>', base), /multistatus/);
  // entities that grow are not expanded
  const bomb = `<?xml version="1.0"?><!DOCTYPE x [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;">]><D:multistatus xmlns:D="DAV:">${item('/dav/Mis%20fotos/&b;.jpg')}</D:multistatus>`;
  let got = [];
  try { got = parseListing(bomb, base); } catch { /* refused is fine too */ }
  assert.equal(got.some((e) => e.rel.includes('aaaa')), false);
});

test('local folder: photos of the whole tree upright and small, links and other files left out, nothing written', async () => {
  await withApp(async ({ dir, call, save }) => {
    const nas = path.join(dir, 'nas');
    const outside = fs.mkdtempSync('/tmp/marco-out-');
    try {
      fs.mkdirSync(path.join(nas, '2024/Verano'), { recursive: true });
      fs.mkdirSync(path.join(nas, '@eaDir'));
      fs.writeFileSync(path.join(nas, 'IMG_20190812_101112.jpg'), await photo());
      fs.writeFileSync(path.join(nas, '2024/turned.jpg'), await photo(3000, 1500, { orientation: 6, date: '2024:07:09 10:00:00' }));
      fs.writeFileSync(path.join(nas, '2024/Verano/playa.png'), await sharp(await photo()).png().toBuffer());
      fs.writeFileSync(path.join(nas, '2024/iphone.HEIC'), 'not read');
      fs.writeFileSync(path.join(nas, '2024/broken.jpg'), 'not a photo');
      fs.writeFileSync(path.join(nas, 'notes.txt'), 'x');
      fs.writeFileSync(path.join(nas, '@eaDir/thumb.jpg'), await photo());
      fs.writeFileSync(path.join(outside, 'secret.jpg'), await photo());
      fs.symlinkSync(outside, path.join(nas, 'link'));
      fs.symlinkSync(path.join(outside, 'secret.jpg'), path.join(nas, 'secret.jpg'));
      const before = fs.readdirSync(nas, { recursive: true }).sort();
      await save((c) => { c.photoFolders = [local(nas)]; play(c); c.screens[0].background.order = 'name'; });

      const key = { 'x-marco-key': displayKeyFor(store.getConfig().screens[0].id) };
      const photos = (await call('GET', '/api/photos?count=20', { headers: key })).json.photos;
      assert.equal(photos.length, 4, 'three photos and the broken one, not read yet');
      assert.ok(photos.every((p) => p.source === 'folder' && /^\/media\/folders\/[0-9a-f]{24}\?v=[0-9a-f]{8}$/.test(p.url)));
      assert.equal(JSON.stringify(photos).includes('playa'), false, 'no file names');
      const { items } = await folders.scan(store.getConfig().photoFolders[0]);
      const of = (name) => items.find((x) => x.p === name);
      assert.deepEqual(items.map((x) => x.p).sort(), ['2024/Verano/playa.png', '2024/broken.jpg', '2024/turned.jpg', 'IMG_20190812_101112.jpg']);
      const st = (await folders.folderStatus()).folders[0];
      assert.equal(st.skipped.heic, (await folders.heicReadable()) ? 0 : 1);
      assert.deepEqual(st.dirs, [{ path: '2024', count: 3 }, { path: '2024/Verano', count: 1 }]);

      // turned upright by its EXIF, no longer than the limit, without its metadata
      const res = await call('GET', `/media/folders/${of('2024/turned.jpg').id}?k=${key['x-marco-key']}`);
      assert.equal(res.status, 200);
      assert.equal(res.headers.get('content-type'), 'image/jpeg');
      const info = await sharp(res.buffer).metadata();
      assert.deepEqual([info.width, info.height, info.orientation, info.exif], [1280, 2560, undefined, undefined]);
      // the next batch knows its day, its light and where its subject is
      const again = (await call('GET', '/api/photos?count=20', { headers: key })).json.photos.find((p) => p.id === of('2024/turned.jpg').id);
      assert.equal(again.takenAt, '2024-07-09');
      assert.ok(again.focusX !== undefined && again.tone !== undefined && again.rgb.length === 3);
      assert.equal((await call('GET', '/api/photos?count=20', { headers: key })).json.photos.find((p) => p.id === of('IMG_20190812_101112.jpg').id).takenAt, '2019-08-12');
      // cut to a size
      const cut = await call('GET', `/media/folders/${of('IMG_20190812_101112.jpg').id}?w=100&h=100&k=${key['x-marco-key']}`);
      assert.deepEqual(await sharp(cut.buffer).metadata().then((m) => [m.width, m.height]), [100, 100]);
      // a file that is no photo fails once and is not offered again
      assert.equal((await call('GET', `/media/folders/${of('2024/broken.jpg').id}?k=${key['x-marco-key']}`)).status, 502);
      const left = (await call('GET', '/api/photos?count=20', { headers: key })).json.photos;
      assert.equal(left.some((p) => p.id === of('2024/broken.jpg').id), false);
      assert.deepEqual(fs.readdirSync(nas, { recursive: true }).sort(), before, 'the folder is as it was');

      // a photo swapped for a link after the list was read
      fs.rmSync(path.join(nas, '2024/turned.jpg'));
      fs.symlinkSync(path.join(outside, 'secret.jpg'), path.join(nas, '2024/turned.jpg'));
      folders.clearCache();
      assert.equal((await call('GET', `/media/folders/${of('2024/turned.jpg').id}?k=${key['x-marco-key']}`)).status, 502);
      fs.renameSync(path.join(nas, '2024'), path.join(nas, '2024b'));
      fs.symlinkSync(outside, path.join(nas, '2024'));
      fs.writeFileSync(path.join(outside, 'broken.jpg'), await photo());
      await assert.rejects(folders.prepare(store.getConfig().photoFolders[0], of('2024/broken.jpg')), { code: 'not_allowed' });
    } finally {
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});

test('which local folders: only inside the allowed roots, never the data folder, links resolved first', async () => {
  await withApp(async ({ dir, data, admin }) => {
    fs.mkdirSync(path.join(dir, 'nas/a'), { recursive: true });
    fs.symlinkSync('/etc', path.join(dir, 'etc-link'));
    for (const p of ['/etc', '/', data, path.join(data, 'photos'), path.join(dir, 'etc-link'), path.join(dir, 'nas/../../..'), path.join(dir, 'nope'), 'nas']) {
      assert.throws(() => folders.localRoot(p), (e) => ['not_allowed', 'not_found'].includes(e.code), p);
    }
    assert.equal(folders.localRoot(path.join(dir, 'nas')), path.join(dir, 'nas'));
    assert.deepEqual(folders.photoRoots({}), [dir]);
    assert.deepEqual(folders.photoRoots({ MARCO_PHOTO_ROOTS: '/etc:/:relative:/no/such' }), ['/etc', dir], 'never the whole disk');
    const top = (await admin('GET', '/api/admin/photo-folders/browse?path=')).json;
    assert.deepEqual(top.dirs, [{ name: dir, path: dir }]);
    const inside = (await admin('GET', `/api/admin/photo-folders/browse?path=${encodeURIComponent(dir)}`)).json;
    assert.deepEqual(inside.dirs.map((x) => x.name), ['nas'], 'no data folder, no link');
    assert.deepEqual((await admin('GET', '/api/admin/photo-folders/browse?path=/etc')).json, { error: 'not_allowed' });
    assert.deepEqual((await admin('POST', '/api/admin/photo-folders/test', { type: 'local', path: '/etc' })).json, { ok: false, error: 'not_allowed' });
    assert.equal((await admin('POST', '/api/admin/photo-folders/test', { type: 'local', path: path.join(dir, 'nas') })).json.dirs, 1);
  });
});

test('WebDAV: Basic and Digest, a wrong password, the password only for its own address, HEIC and large files left out', async () => {
  const dav = await fakeDav({ 'uno.jpg': await photo(), '2024/dos ñ & c.jpg': await photo(), '2024/tres.heic': Buffer.from('x'), 'grande.jpg': Buffer.from('x') }, { user: 'ana', password: 'clave-app', sizes: { 'grande.jpg': 90 * 1024 * 1024 } });
  const other = await fakeDav({ 'x.jpg': await photo() });
  try {
    await withApp(async ({ admin, save, call }) => {
      const f = { id: 'pf_nas01', name: 'Nube', type: 'webdav', url: dav.url, user: 'ana' };
      assert.deepEqual((await admin('POST', '/api/admin/photo-folders/test', { ...f, password: 'mala' })).json, { ok: false, error: 'auth' });
      const ok = (await admin('POST', '/api/admin/photo-folders/test', { ...f, password: 'clave-app' })).json;
      assert.deepEqual([ok.ok, ok.photos, ok.dirs], [true, 2, 1]);
      await admin('PUT', '/api/admin/photo-folders/pf_nas01/password', { password: 'clave-app', url: dav.url, user: 'ana' });
      await save((c) => { c.photoFolders = [f]; play(c); });
      const st = (await admin('POST', '/api/admin/photo-folders/pf_nas01/scan')).json;
      assert.equal(JSON.stringify(st).includes('clave-app'), false);
      assert.deepEqual([st.folders[0].photos, st.folders[0].skipped.large, st.folders[0].error], [2, 1, null]);
      const key = displayKeyFor(store.getConfig().screens[0].id);
      const photos = (await call('GET', '/api/photos', { headers: { 'x-marco-key': key } })).json.photos;
      for (const p of photos) assert.equal((await call('GET', `${p.url}&k=${key}`)).status, 200);
      assert.ok(dav.log.every(([m]) => ['PROPFIND', 'GET'].includes(m)), 'Marco only reads');

      // another address: the stored password stays home
      await save((c) => { c.photoFolders[0].url = other.url; });
      const moved = (await admin('POST', '/api/admin/photo-folders/pf_nas01/scan')).json.folders[0];
      assert.deepEqual([moved.password, moved.photos], [{ set: true, otherUrl: true }, 1]);
      await admin('POST', '/api/admin/photo-folders/test', { ...f, url: other.url });
      assert.ok(other.log.length && other.log.every(([, , auth]) => !auth.includes(Buffer.from('ana:clave-app').toString('base64'))));

      // Digest, as a QNAP or Apache may ask for
      dav.opts.digest = true;
      assert.equal((await admin('POST', '/api/admin/photo-folders/test', { ...f, password: 'clave-app' })).json.ok, true);
      assert.deepEqual((await admin('POST', '/api/admin/photo-folders/test', { ...f, password: 'mala' })).json, { ok: false, error: 'auth' });
      for (const [status, error] of [[302, 'redirect'], [200, 'not_webdav'], [403, 'denied'], [404, 'not_found']]) {
        dav.opts.status = status;
        assert.deepEqual((await admin('POST', '/api/admin/photo-folders/test', { ...f, password: 'clave-app' })).json, { ok: false, error }, `HTTP ${status}`);
      }
      const bundle = exportSecrets(store.getSecrets());
      assert.equal(sanitizeImportedSecrets(bundle).photoFolders.pf_nas01.password, 'clave-app');
    });
  } finally {
    await dav.close();
    await other.close();
  }
});

test('a NAS that goes away keeps its photos; a subfolder plays alone; other screens and hidden photos get 404', async () => {
  const files = { 'casa/a.jpg': await photo(), 'viaje/b.jpg': await photo(320, 200) };
  const dav = await fakeDav(files, {});
  try {
    await withApp(async ({ admin, save, call }) => {
      await save((c) => {
        c.photoFolders = [{ id: 'pf_nas01', name: 'NAS', type: 'webdav', url: dav.url, user: '' }];
        play(c, 'viaje');
        const b = structuredClone(c.screens[0]);
        Object.assign(b, { id: 's_other', slug: 'other', name: 'Other' });
        b.background.source = 'stock';
        c.screens.push(b);
        c.screens[0].privacy.hidePhotos = true;
      });
      const [a, b] = store.getConfig().screens;
      const get = (s) => call('GET', '/api/photos', { headers: { 'x-marco-key': displayKeyFor(s.id) } }).then((r) => r.json.photos);
      const [p] = await get(a);
      assert.equal((await get(a)).length, 1, 'only the subfolder');
      const url = (s) => `${p.url}&k=${displayKeyFor(s.id)}`;
      assert.equal((await call('GET', url(a))).status, 200);
      assert.equal((await call('GET', url(b))).status, 404, 'a screen that does not play it');
      assert.equal((await call('GET', p.url)).status, 401);
      const casa = (await folders.scan(store.getConfig().photoFolders[0])).items.find((x) => x.p === 'casa/a.jpg');
      assert.equal((await call('GET', `/media/folders/${casa.id}?k=${displayKeyFor(a.id)}`)).status, 404, 'outside the subfolder');
      assert.equal((await call('GET', `/media/folders/..%2f..%2fconfig.json?k=${displayKeyFor(a.id)}`)).status, 404);

      dav.opts.status = 503;
      const st = (await admin('POST', '/api/admin/photo-folders/pf_nas01/scan')).json.folders[0];
      assert.deepEqual([st.error, st.photos], ['unreachable', 2]);
      assert.equal((await get(a))[0].id, p.id);
      const kept = await call('GET', url(a));
      assert.deepEqual([kept.status, kept.headers.get('cache-control')], [200, 'private, max-age=2592000'], 'from the stored copy');

      await admin('POST', '/api/admin/privacy', { mode: 'on', screens: [a.slug] });
      await save((c) => { c.screens[0].privacy.hidePhotos = false; });
      assert.equal((await call('GET', url(a))).headers.get('cache-control'), 'private, no-store', 'the browser keeps nothing meanwhile');
      await save((c) => { c.screens[0].privacy.hidePhotos = true; });
      assert.equal((await get(a))[0].source, 'stock');
      assert.equal((await call('GET', url(a))).status, 404, 'private with its photos hidden');

      // gone from the config: its list and photos go too
      await save((c) => { c.photoFolders = []; c.screens[0].background.source = 'stock'; });
      assert.equal(fs.existsSync(path.join(store.paths.data, 'folders/pf_nas01.json')), false);
    });
  } finally { await dav.close(); }
});

test('a photo card with a folder of its own, and a special background from one', async () => {
  await withApp(async ({ dir, call, save }) => {
    const nas = path.join(dir, 'nas');
    for (const sub of ['card', 'xmas', 'other']) {
      fs.mkdirSync(path.join(nas, sub), { recursive: true });
      fs.writeFileSync(path.join(nas, sub, `${sub}.jpg`), await photo());
    }
    await save((c) => {
      c.photoFolders = [local(nas)];
      const s = c.screens[0];
      s.layout.preset = 'canvas';
      s.canvas.items = [{ id: 'cv_photo001', kind: 'photo', pos: { zone: 'main', x: 0, y: 0, size: 'custom', w: 14, h: 14 }, props: { photoSource: { mode: 'own', source: 'folder', folders: [{ id: 'pf_nas01', sub: 'card' }] } } }];
      s.background.rules = [{ when: { type: 'range', from: '01-01', to: '12-31' }, photos: { source: 'folder', folderId: 'pf_nas01', sub: 'xmas' } }];
    });
    const { items } = await folders.scan(store.getConfig().photoFolders[0]);
    const id = (sub) => items.find((x) => x.p === `${sub}/${sub}.jpg`).id;
    const k = displayKeyFor(store.getConfig().screens[0].id);
    const get = async (q = '') => (await call('GET', `/api/photos${q}`, { headers: { 'x-marco-key': k } })).json;
    assert.deepEqual((await get('?for=cv_photo001')).photos.map((p) => p.id), [id('card')]);
    const bg = await get();
    assert.deepEqual([bg.photos.map((p) => p.id), Boolean(bg.rule)], [[id('xmas')], true]);
    for (const [sub, status] of [['card', 200], ['xmas', 200], ['other', 404]]) assert.equal((await call('GET', `/media/folders/${id(sub)}?k=${k}`)).status, status, sub);
    const wire = (await call('GET', '/api/config', { headers: { 'x-marco-key': k } })).text;
    assert.equal(wire.includes('pf_nas01') || wire.includes('xmas'), false);
  });
});

test('the stored copies stay under their limit, the ones used longest ago first', async () => {
  await withApp(async ({ dir, save }) => {
    const nas = path.join(dir, 'nas');
    fs.mkdirSync(nas);
    for (let i = 0; i < 4; i++) fs.writeFileSync(path.join(nas, `${i}.jpg`), await photo(400, 300, { fx: 0.2 + i / 6 }));
    await save((c) => { c.photoFolders = [local(nas)]; });
    await until(async () => (await folders.folderStatus()).folders[0].photos === 4, 'read when it is saved, before a screen asks');
    const f = store.getConfig().photoFolders[0];
    const { items } = await folders.scan(f);
    const files = [];
    for (const [i, it] of items.entries()) {
      const { file } = await folders.prepare(f, it);
      fs.utimesSync(file, 1000 + i, 1000 + i);
      files.push(file);
    }
    const size = fs.statSync(files[0]).size;
    folders.pruneCache(size * 2 + 50);
    assert.deepEqual(files.map((x) => fs.existsSync(x)), [false, false, true, true]);
    assert.equal(folders.cacheLimitBytes({ MARCO_FOLDER_CACHE_MB: '50' }), 50 * 1024 * 1024);
    assert.ok(await until(() => fs.existsSync(nas)));
  });
  assert.deepEqual(folderTree(['a/b/1.jpg', 'a/2.jpg', '3.jpg']), [{ path: 'a', count: 2 }, { path: 'a/b', count: 1 }]);
});
