// A video behind the calendar (background.ambient 'video', core/ambientCore.js): what is stored, who may load it (only the
// screens that show it, only that video, none while a private screen hides its photos), and the admin's choice in Immich.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as store from '../store.js';
import * as immich from '../immich.js';
import { paths } from '../store.js';
import { validateConfig } from '../core/validate.js';
import { CLOUD_CANVAS_KINDS } from '../core/canvasCore.js';
import { defaultConfig, defaultScreenProfile } from '../core/defaults.js';
import { displayConfig } from '../core/screens.js';
import { displayKeyFor } from '../displayAccess.js';
import { VIDEO, albumId, asset, assetId, fakeImmich } from './fakeImmich.js';
import { withApp } from './sourcesServer.js';

const video = (n) => asset(n, { type: 'VIDEO', originalFileName: `VID_${n}.mov`, duration: '0:00:12.000000' });
const withVideo = (c, ambientVideo, ambient = 'video') => Object.assign(c.screens[0].background, { ambient, ambientVideo });

test('settings: nothing new without it, defaults, kept while another effect is chosen, bad values and Marco Cloud', () => {
  const plain = validateConfig(defaultConfig()).value;
  assert.equal(JSON.stringify(plain).includes('ambientVideo'), false, 'an upgrade changes nothing');
  const c = defaultConfig();
  withVideo(c, { file: 'nubes.mp4' });
  const r = validateConfig(c);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.value.screens[0].background.ambientVideo, { source: 'local', file: 'nubes.mp4', repeat: 'fadeLong', dim: 0.8 });
  assert.deepEqual(validateConfig(r.value).value.screens[0].background, r.value.screens[0].background, 'the same once more');
  withVideo(c, { source: 'immich', albumId: albumId(1).toUpperCase(), assetId: assetId(3), repeat: 'boomerang', dim: 0 }, 'aurora');
  assert.deepEqual(validateConfig(c).value.screens[0].background.ambientVideo, { source: 'immich', albumId: albumId(1), assetId: assetId(3), repeat: 'boomerang', dim: 0 });
  withVideo(c, { source: 'tv', file: '../x.mp4', repeat: 'off', dim: 0.95 });
  assert.deepEqual(validateConfig(c).errors.map((e) => e.path.split('.').pop()), ['source', 'file', 'repeat', 'dim']);
  withVideo(c, { file: 'nubes.mp4' });
  const cloud = validateConfig(c, { canvasKinds: CLOUD_CANVAS_KINDS, immichAvailable: false });
  assert.deepEqual(cloud.errors.map((e) => e.path), ['screens[0].background.ambient']);
  assert.equal(cloud.value.screens[0].background.ambient, 'aurora');
  assert.equal('ambientVideo' in cloud.value.screens[0].background, false);
});

test('the display gets it only when it is chosen, and not while private mode hides the photos', () => {
  const c = defaultConfig();
  withVideo(c, { file: 'nubes.mp4' });
  c.screens[0].privacy = { ...c.screens[0].privacy, hidePhotos: true };
  const { value } = validateConfig(c);
  const s = value.screens[0];
  assert.equal(displayConfig(value, s).background.ambientVideo.file, 'nubes.mp4');
  const priv = displayConfig(value, s, { privacy: { status: { active: true } } }).background;
  assert.deepEqual([priv.ambient, 'ambientVideo' in priv], ['none', false]);
  s.background.ambient = 'aurora';
  assert.equal('ambientVideo' in displayConfig(value, s).background, false);
});

/** An app with two screens; the first has `ambientVideo`. `get(screen, url)`: with that screen's own key. */
async function run(ambientVideo, fn, { im = null, mut = () => {} } = {}) {
  await withApp(async (app) => {
    immich._reset();
    if (im) store.updateSecrets((s) => { s.immich = { apiKey: 'test-key-0123456789', origin: im.url }; });
    fs.mkdirSync(paths.videos, { recursive: true });
    for (const n of ['nubes.mp4', 'cumple.mp4']) fs.writeFileSync(`${paths.videos}/${n}`, VIDEO);
    const get = async (i, url) => {
      const key = displayKeyFor(store.getConfig().screens[i].id);
      return app.call('GET', `${url}${url.includes('?') ? '&' : '?'}k=${key}`, { headers: { 'x-marco-key': key } });
    };
    await fn({ ...app, get });
    immich._reset();
  }, {
    mut: (c) => {
      if (im) c.immich = { enabled: true, url: im.url, insecureTls: false };
      c.security.displayAccess = 'private';
      c.screens.push({ ...defaultScreenProfile(), id: 's_other', slug: 'other', name: 'Other' });
      withVideo(c, ambientVideo);
      mut(c);
    },
  });
}

test('a video of the library: only that one, only for the screen that shows it', async () => {
  await run({ file: 'nubes.mp4' }, async ({ get, admin, save }) => {
    const list = (await get(0, '/api/display/videos?item=ambient')).json;
    assert.deepEqual(list.items.map((x) => x.name), ['nubes.mp4']);
    assert.equal((await get(0, list.items[0].src)).status, 200);
    assert.equal((await get(0, '/media/videos/cumple.mp4')).status, 404, 'no other video');
    assert.equal((await get(1, '/api/display/videos?item=ambient')).status, 404);
    assert.equal((await get(1, '/media/videos/nubes.mp4')).status, 404, 'no other screen');
    // a choice not saved yet: for the admin's preview, never for a display
    const pick = `&pick=${encodeURIComponent(JSON.stringify({ file: 'cumple.mp4' }))}`;
    assert.deepEqual((await admin('GET', `/api/display/videos?item=ambient${pick}`)).json.items.map((x) => x.name), ['cumple.mp4']);
    assert.deepEqual((await get(0, `/api/display/videos?item=ambient${pick}`)).json.items.map((x) => x.name), ['nubes.mp4']);

    // private, hiding photos
    await save((c) => { c.screens[0].privacy.hidePhotos = true; });
    await admin('POST', '/api/admin/privacy', { mode: 'on' });
    assert.deepEqual((await get(0, '/api/display/videos?item=ambient')).json, { items: [], hash: 'hidden', hidden: true });
    assert.equal((await get(0, '/media/videos/nubes.mp4')).status, 404);
    await admin('POST', '/api/admin/privacy', { mode: 'off' });
    assert.equal((await get(0, '/media/videos/nubes.mp4')).status, 200);

    // where it does not show, it cannot be loaded: another effect, a layout without it, a Custom screen with another background
    for (const change of [(s) => { s.background.ambient = 'aurora'; }, (s) => { s.background.ambient = 'video'; s.layout.preset = 'photoFrame'; }, (s) => { s.layout.preset = 'canvas'; s.canvas.background = 'solid'; }]) {
      await save((c) => change(c.screens[0]));
      assert.equal((await get(0, '/media/videos/nubes.mp4')).status, 404);
    }
    await save((c) => { c.screens[0].canvas.background = 'ambient'; });
    assert.equal((await get(0, '/media/videos/nubes.mp4')).status, 200);
    // none chosen yet is not all of them
    await save((c) => { c.screens[0].background.ambientVideo = { source: 'local' }; });
    assert.equal((await get(0, '/media/videos/nubes.mp4')).status, 404);
  });
});

test('a video of an Immich album: that one and its picture; the admin sees the videos of an album to choose from', async () => {
  const im = await fakeImmich({ albums: [{ id: albumId(1), albumName: 'Nubes', assets: [asset(1), video(2), video(3)] }, { id: albumId(2), albumName: 'Otro', assets: [video(4)] }] });
  try {
    await run({ source: 'immich', albumId: albumId(1), assetId: assetId(3) }, async ({ get, admin, call }) => {
      const { items } = (await get(0, '/api/display/videos?item=ambient')).json;
      assert.deepEqual(items.map((x) => x.name), [assetId(3)]);
      assert.equal((await get(0, items[0].src)).status, 200);
      assert.equal((await get(0, items[0].poster)).status, 200);
      for (const n of [1, 2]) assert.equal((await get(0, `/media/immich-video/${assetId(n)}`)).status, 404, `asset ${n}`);
      assert.equal((await get(0, `/media/immich/${assetId(2)}`)).status, 404);
      assert.equal((await get(1, items[0].src)).status, 404);

      const albumVideos = `/api/admin/immich/albums/${albumId(1)}/videos`;
      assert.equal((await call('GET', albumVideos)).status, 401);
      assert.equal((await admin('GET', '/api/admin/immich/albums/nope/videos')).status, 404);
      const choice = (await admin('GET', albumVideos)).json;
      assert.deepEqual(choice.map((v) => v.id).sort(), [assetId(2), assetId(3)]);
      const other = choice.find((v) => v.id === assetId(2));
      assert.equal((await admin('GET', other.poster)).status, 200);
      assert.equal((await admin('GET', `/media/immich-video/${other.id}`)).status, 200, 'the preview of a choice not saved yet');
      assert.equal((await get(0, `/media/immich-video/${other.id}`)).status, 404, 'still not for a display');

      // the list of an album that was only looked at does not stay
      const kept = () => fs.readdirSync(`${paths.data}/immich/albums`).filter((f) => f.startsWith(albumId(2)));
      assert.equal((await admin('GET', `/api/admin/immich/albums/${albumId(2)}/videos`)).json.length, 1);
      assert.deepEqual(kept(), []);
      assert.equal((await get(0, items[0].src)).status, 200, 'the one in use does');

      // a browser may keep the video, so a round or another screen of a carousel does not read it again; not while private,
      // and a key that was taken back gets nothing more
      assert.equal((await get(0, items[0].src)).headers.get('cache-control'), 'private, max-age=86400');
      await admin('POST', '/api/admin/privacy', { mode: 'on' });
      assert.equal((await get(0, items[0].src)).headers.get('cache-control'), 'private, no-store');
      await admin('POST', '/api/admin/privacy', { mode: 'off' });
      const old = displayKeyFor(store.getConfig().screens[0].id);
      store.updateSecrets((s) => { s.displayKeys = {}; });
      const refused = await call('GET', `${items[0].src}?k=${old}`);
      assert.deepEqual([refused.status, refused.headers.get('cache-control')], [403, 'private, no-store']);
    }, { im });
  } finally {
    await im.stop();
  }
});

test('it comes back whole from a saved version and from an export', async () => {
  const mine = { source: 'local', file: 'nubes.mp4', repeat: 'boomerang', dim: 0.55 };
  await run(mine, async ({ admin, save }) => {
    const clips = { videos: 'only', repeat: 'fadeLong' };
    await save((c) => { c.screens[0].background.clips = clips; });
    const { background: before } = store.getConfig().screens[0];
    const backup = (await admin('POST', '/api/admin/backups')).json;
    const bundle = (await admin('POST', '/api/admin/export', {})).json;
    const without = () => save((c) => { const b = c.screens[0].background; b.ambient = 'none'; delete b.ambientVideo; delete b.clips; });
    await without();
    assert.equal('ambientVideo' in store.getConfig().screens[0].background, false);
    assert.equal((await admin('POST', `/api/admin/backups/${backup.id}/restore`, {})).status, 200);
    assert.deepEqual(store.getConfig().screens[0].background, before);
    assert.deepEqual([before.ambient, before.ambientVideo, before.clips], ['video', mine, clips]);
    await without();
    assert.equal((await admin('POST', '/api/admin/import/apply', { bundle })).status, 200);
    assert.deepEqual(store.getConfig().screens[0].background, before);
  });
});
