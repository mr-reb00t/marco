// Live Photos that move and videos among the photos (core/clipsCore.js), of an Immich album and of a folder: what a
// display is told, who may load a clip, ranges, pairs by name, and what happens when a clip is gone.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import * as store from '../store.js';
import * as immich from '../immich.js';
import { validateConfig } from '../core/validate.js';
import { defaultConfig } from '../core/defaults.js';
import { sanitizeClips } from '../core/clipsCore.js';
import { pairClips } from '../core/folderCore.js';
import { displayKeyFor } from '../displayAccess.js';
import * as folders from '../photoFolders.js';
import { VIDEO, albumId, asset, assetId, fakeImmich } from './fakeImmich.js';
import { fakeDav, withApp } from './sourcesServer.js';

const KEY = 'test-key-0123456789';
const live = (n, clip) => asset(n, { livePhotoVideoId: assetId(clip) });
const video = (n, over = {}) => asset(n, { type: 'VIDEO', originalFileName: `VID_${n}.mov`, duration: '0:01:35.500000', ...over });
const jpeg = () => sharp({ create: { width: 80, height: 60, channels: 3, background: '#467' } }).jpeg().toBuffer();

/** The app with an Immich whose album has `assets`; `fn({ photos(q), media(url), immich: the fake, save, screen })`. */
async function withAlbum(assets, clips, fn, mut = () => {}) {
  const im = await fakeImmich({ albums: [{ id: albumId(1), albumName: 'A', assets }] });
  try {
    await withApp(async (app) => {
      immich._reset();
      store.updateSecrets((s) => { s.immich = { apiKey: KEY, origin: im.url }; });
      const key = displayKeyFor(store.getConfig().screens[0].id);
      const media = async (url, headers = {}) => {
        const r = await fetch(`${app.base}${url}${url.includes('?') ? '&' : '?'}k=${key}`, { headers });
        return { status: r.status, headers: r.headers, body: Buffer.from(await r.arrayBuffer()) };
      };
      const photos = async (q = '') => (await app.call('GET', `/api/photos?count=50${q}`, { headers: { 'x-marco-key': key } })).json.photos;
      await fn({ ...app, im, media, photos });
    }, {
      mut: (c) => {
        c.immich = { enabled: true, url: im.url, insecureTls: false };
        Object.assign(c.screens[0].background, { source: 'immich', order: 'name', immich: { albumIds: [albumId(1)], favoritesOnly: false }, ...(clips ? { clips } : {}) });
        mut(c);
      },
    });
  } finally {
    immich._reset();
    await im.stop();
  }
}

test('settings: nothing is stored until something moves, bad values are refused, each place has its own', () => {
  assert.equal(sanitizeClips({ live: 'off', videos: 'off', repeat: 'off', maxSec: 20, sound: false, volume: 60 }), undefined);
  assert.deepEqual(sanitizeClips({ live: 'loop', maxSec: 0 }), { live: 'loop', maxSec: 0 });
  for (const repeat of ['cut', 'fade', 'fadeLong', 'boomerang']) assert.deepEqual(sanitizeClips({ videos: 'only', repeat }), { videos: 'only', repeat });
  const bad = [];
  assert.equal(sanitizeClips({ live: true, videos: 'all', repeat: true, maxSec: 45, sound: 1, volume: 101 }, (p) => bad.push(p)), undefined);
  assert.deepEqual(bad, ['clips.live', 'clips.videos', 'clips.repeat', 'clips.maxSec', 'clips.sound', 'clips.volume']);
  const c = defaultConfig();
  assert.equal(JSON.stringify(validateConfig(c).value).includes('clips'), false, 'an upgrade changes nothing');
  Object.assign(c.screens[0].background, { source: 'immich', clips: { live: 'once' } });
  c.screens[0].background.rules = [{ when: { type: 'date', on: '12-25' }, photos: { source: 'immich', albumId: albumId(2), clips: { videos: 'only', repeat: 'fade' } } }];
  const { value, errors } = validateConfig(c);
  assert.deepEqual(errors, []);
  assert.deepEqual([value.screens[0].background.clips, value.screens[0].background.rules[0].photos.clips], [{ live: 'once' }, { videos: 'only', repeat: 'fade' }]);
});

test('Immich, both off: the photos as always, and no clip can be loaded', async () => {
  await withAlbum([live(1, 101), asset(2), video(3)], null, async ({ photos, media }) => {
    const list = await photos();
    assert.deepEqual(list.map((p) => p.id), [assetId(1), assetId(2)]);
    assert.equal(list.some((p) => 'clip' in p), false);
    assert.equal((await media(`/media/immich-video/${assetId(101)}`)).status, 404);
    assert.equal((await media(`/media/immich-video/${assetId(3)}`)).status, 404);
  });
});

test('Immich Live Photos: the clip comes with its photo, with ranges, only for screens that move them', async () => {
  // an older server lists the clip as a video too: never one of its own
  const assets = [live(1, 101), asset(2), live(3, 103), video(101, { isVisible: false }), video(103)];
  await withAlbum(assets, { live: 'loop' }, async ({ photos, media, save, admin, im }) => {
    const list = await photos();
    assert.deepEqual(list.map((p) => p.clip ?? null), [{ kind: 'live', src: `/media/immich-video/${assetId(101)}`, loop: true }, null, { kind: 'live', src: `/media/immich-video/${assetId(103)}`, loop: true }]);
    const part = await media(list[0].clip.src, { range: 'bytes=10-19' });
    assert.deepEqual([part.status, part.headers.get('content-range'), part.body.equals(VIDEO.subarray(10, 20))], [206, `bytes 10-19/${VIDEO.length}`, true]);
    assert.equal(JSON.stringify([...part.headers]).includes(KEY), false);
    assert.equal((await media(`/media/immich-video/${assetId(2)}`)).status, 404, 'a photo is no clip');
    // gone in Immich, or a clip it cannot give: an error for the display, which keeps the still
    im.state.video = (req, res) => { res.writeHead(404).end(); return true; };
    assert.equal((await media(list[0].clip.src)).status, 502);
    im.state.video = null;
    // with the videos too, a clip is still not one of them
    await save((c) => { c.screens[0].background.clips = { live: 'once', videos: 'also' }; });
    assert.deepEqual((await photos()).map((p) => p.id), [assetId(1), assetId(2), assetId(3)]);
    // private with its photos hidden: nothing moves
    await save((c) => { c.screens[0].privacy.hidePhotos = true; });
    await admin('POST', '/api/admin/privacy', { mode: 'on' });
    assert.equal((await photos()).some((p) => p.clip), false);
    assert.equal((await media(list[0].clip.src)).status, 404);
  });
});

test('Immich videos: in turn with the photos or alone, with their length, still and limits; favourites only', async () => {
  const assets = [asset(1), video(2), video(3, { duration: null }), asset(4), video(5, { isTrashed: true })];
  await withAlbum(assets, { videos: 'also', maxSec: 30 }, async ({ photos, media, save, im }) => {
    const list = await photos();
    assert.deepEqual(list.map((p) => [p.id, p.clip?.kind ?? 'photo']), [[assetId(1), 'photo'], [assetId(4), 'photo'], [assetId(2), 'video'], [assetId(3), 'video']]);
    const v = list[2];
    assert.deepEqual(v.clip, { kind: 'video', src: `/media/immich-video/${assetId(2)}`, maxSec: 30, sec: 95.5 });
    assert.equal(v.place, 'Valencia, Spain');
    assert.equal((await media(v.url)).headers.get('content-type'), 'image/jpeg', 'its still');
    assert.equal((await media(v.clip.src)).status, 200);

    await save((c) => { c.screens[0].background.clips = { videos: 'only', maxSec: 0, sound: true, volume: 40 }; });
    const only = await photos();
    assert.deepEqual(only.map((p) => p.id), [assetId(2), assetId(3)]);
    assert.deepEqual(only[1].clip, { kind: 'video', src: `/media/immich-video/${assetId(3)}`, sound: true, volume: 40 });
    await save((c) => { c.screens[0].background.clips = { videos: 'only', repeat: 'fadeLong' }; });
    assert.deepEqual((await photos())[0].clip, { kind: 'video', src: v.clip.src, repeat: 'fadeLong', maxSec: 20, sec: 95.5 });
    await save((c) => { c.screens[0].background.immich.favoritesOnly = true; });
    assert.deepEqual((await photos()).map((p) => p.id), [assetId(2)]);

    // deleted meanwhile: once the list is read again it is not offered, nor served
    im.state.albums[0].assets = assets.filter((a) => a.id !== assetId(2));
    await immich.refreshAll();
    assert.equal((await photos()).some((p) => p.id === assetId(2)), false);
    assert.equal((await media(v.clip.src)).status, 404);
  });
});

test('Immich in a special background with its own choice', async () => {
  await withAlbum([asset(1), video(2)], null, async ({ photos, media }) => {
    const list = await photos();
    assert.deepEqual(list.map((p) => [p.id, p.clip?.kind]), [[assetId(2), 'video']]);
    assert.equal((await media(list[0].clip.src)).status, 200);
  }, (c) => {
    c.screens[0].background.immich.albumIds = [];
    c.screens[0].background.rules = [{ when: { type: 'range', from: '01-01', to: '12-31' }, photos: { source: 'immich', albumId: albumId(1), clips: { videos: 'only' } } }];
  });
});

test('pairs by name: the clip of a Live Photo is never a video of its own, also when its photo cannot be shown', () => {
  const e = (...names) => names.map((rel) => ({ rel }));
  const of = (list) => { const r = pairClips(list); return [[...r.live].map(([k, v]) => `${k}+${v.rel}`), r.videos.map((v) => v.rel)]; };
  assert.deepEqual(of(e('a/IMG_1.JPG', 'a/IMG_1.MOV', 'a/IMG_2.heic', 'a/img_2.mov', 'a/fiesta.mp4', 'a/notas.txt', 'a/.oculto.mov')), [['a/IMG_1.JPG+a/IMG_1.MOV', 'a/IMG_2.heic+a/img_2.mov'], ['a/fiesta.mp4']]);
  assert.deepEqual(of(e('IMG_3.jpg', 'IMG_3.mp4', 'IMG_3.mov')), [['IMG_3.jpg+IMG_3.mov'], []]);
  assert.deepEqual(of(e('uno.jpg')), [[], []]);
});

for (const type of ['local', 'webdav']) {
  test(`${type} folder: Live Photos and videos, ranges, links refused, a browser that opens no videos`, async () => {
    const files = {
      'IMG_1.JPG': await jpeg(), 'IMG_1.MOV': VIDEO, 'IMG_2.HEIC': Buffer.from('x'), 'IMG_2.MOV': VIDEO, 'sub/VID_20240810_101112.mp4': VIDEO, 'otra.jpg': await jpeg(), 'borrada.mp4': VIDEO,
    };
    // (a name outside ASCII: it goes into the Digest header of the list, of the photos and of the videos)
    const user = 'łukasz';
    const dav = type === 'webdav' ? await fakeDav(files, { user, password: 'clave', digest: true }) : null;
    try {
      await withApp(async ({ dir, admin, save, call, base }) => {
        const nas = path.join(dir, 'nas');
        for (const [rel, body] of Object.entries(files)) {
          fs.mkdirSync(path.dirname(path.join(nas, rel)), { recursive: true });
          fs.writeFileSync(path.join(nas, rel), body);
        }
        fs.symlinkSync('/etc/hostname', path.join(nas, 'enlace.mp4'));
        const f = { id: 'pf_nas01', name: 'NAS', type, ...(dav ? { url: dav.url, user } : { path: nas }) };
        if (dav) await admin('PUT', '/api/admin/photo-folders/pf_nas01/password', { password: 'clave', url: dav.url, user });
        const set = (clips) => save((c) => { c.photoFolders = [f]; Object.assign(c.screens[0].background, { source: 'folder', order: 'name', folders: [{ id: 'pf_nas01', sub: '' }], clips }); });
        await set({ live: 'once', videos: 'also', maxSec: 10 });
        const st = (await admin('POST', '/api/admin/photo-folders/pf_nas01/scan')).json.folders[0];
        assert.deepEqual([st.photos, st.videos, st.live, st.skipped.heic], [2, 2, 1, 1]);
        const key = displayKeyFor(store.getConfig().screens[0].id);
        const photos = async (q = '') => (await call('GET', `/api/photos?count=50${q}`, { headers: { 'x-marco-key': key } })).json.photos;
        const get = (url, headers = {}) => fetch(`${base}${url}&k=${key}`, { headers });
        const list = await photos();
        assert.deepEqual(list.map((p) => p.clip?.kind ?? 'photo'), ['video', 'live', 'photo', 'video']);
        const [gone, moving, , own] = list;
        assert.equal(own.takenAt, '2024-08-10');
        assert.deepEqual({ ...own.clip, src: own.clip.src === own.url }, { kind: 'video', src: true, maxSec: 10, still: false });
        assert.equal(JSON.stringify(list).match(/IMG_|VID_|nas/), null, 'no names');

        for (const [range, status, bytes, said] of [['bytes=0-', 206, VIDEO, `bytes 0-${VIDEO.length - 1}/${VIDEO.length}`], ['bytes=100-199', 206, VIDEO.subarray(100, 200), `bytes 100-199/${VIDEO.length}`], ['bytes=-5', 206, VIDEO.subarray(-5), `bytes ${VIDEO.length - 5}-${VIDEO.length - 1}/${VIDEO.length}`], ['', 200, VIDEO, null]]) {
          if (dav) { assert.equal((await get(moving.clip.src, range ? { range } : {})).status, 200); continue; } // (the stand-in has no ranges)
          const r = await get(moving.clip.src, range ? { range } : {});
          assert.deepEqual([r.status, r.headers.get('content-range'), r.headers.get('content-type')], [status, said, 'video/mp4'], range);
          assert.ok(Buffer.from(await r.arrayBuffer()).equals(bytes), range);
        }
        if (!dav) assert.equal((await get(own.clip.src, { range: 'bytes=99999-' })).status, 416);
        assert.equal((await fetch(`${base}${own.clip.src}`)).status, 401);

        // deleted, or swapped for a link, after the list was read
        if (dav) delete files['borrada.mp4'];
        else {
          fs.rmSync(path.join(nas, 'borrada.mp4'));
          fs.symlinkSync('/etc/hostname', path.join(nas, 'borrada.mp4'));
        }
        assert.equal((await get(gone.clip.src)).status, 502);
        // this browser cannot open them: the photos alone, the clips over them stay
        assert.deepEqual((await photos('&stills=1')).map((p) => p.clip?.kind ?? 'photo'), ['live', 'photo']);
        await set({ videos: 'only' });
        assert.deepEqual((await photos()).map((p) => p.clip.kind), ['video', 'video']);
        assert.equal((await get(moving.clip.src)).status, 404, 'Live Photos do not move here any more');
        await set(undefined);
        assert.equal((await photos()).some((p) => p.clip), false);
        assert.equal((await get(own.clip.src)).status, 404);
        assert.ok((await folders.folderStatus()).folders[0].videos);
      });
    } finally { await dav?.close(); }
  });
}
