// The slideshows on a page that is hidden and shows again (another tab in front; an app that keeps
// every screen in a WebView of its own and shows it just before its turn). The photo changed while hidden only ended
// loading once the page showed, and its crossfade ran right then, over the app's own transition, at every turn. Now
// the photo stays while hidden with the next one loaded, and that one is on screen at the first frame back, with no
// fade; a page that is never hidden, or only for a moment, changes as always. The page is really hidden here (a second
// tab in front in headless Chrome); img.decode() is held while hidden, as some devices do. Skipped without a browser.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { findChrome, launchChrome, startWeb } from './browser.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// decode() ends `slowDecode` ms later and never on a hidden page; every fade of a photo is noted; `firstFrame` is what
// `look()` gives at the first frame after the page shows again
const PRELUDE = `(() => {
  const decode = HTMLImageElement.prototype.decode;
  window.slowDecode = 0;
  HTMLImageElement.prototype.decode = async function () {
    await decode.call(this);
    if (window.slowDecode) await new Promise((r) => setTimeout(r, window.slowDecode));
    while (document.hidden) await new Promise((r) => document.addEventListener('visibilitychange', r, { once: true }));
  };
  window.fades = [];
  const animate = Element.prototype.animate;
  Element.prototype.animate = function (...a) {
    if (this.matches('#own .ph, .cv-ph')) window.fades.push(this.style.backgroundImage);
    return animate.apply(this, a);
  };
  window.look = () => null;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) requestAnimationFrame(() => { window.firstFrame = window.look(); });
  });
})()`;

// a slideshow of its own on the page: window.ph, over four photos every `sec` seconds; `gl`: on a stand-in for the
// WebGL layer that notes the length of each transition (undefined = its usual one)
const slideshow = ({ gl = false, sec = 8 } = {}) => `(async () => {
  const [{ Photos }, { ctx }] = await Promise.all([import('/display/widgets/photos.ts'), import('/display/ctx.ts')]);
  Object.assign(ctx.cfg.background, { enabled: true, intervalSec: ${sec}, transition: '${gl ? 'webgl' : 'fade'}', portraitFit: 'cover' });
  const area = document.createElement('div');
  area.style.cssText = 'position:fixed;inset:0;';
  area.innerHTML = '<div class="ph-stack"></div>';
  area.id = 'own';
  document.body.append(area);
  window.photo = (n) => ({ url: 'https://photos.test/' + n + '.png', id: String(n) });
  window.ph = new Photos(area, document.createElement('div'));
  window.cuts = [];
  if (${gl}) ph.setGL({ show: (src, focus, cut) => cuts.push(cut ?? 'fade'), clear() {} });
  window.look = () => ph.onScreen?.p.id;
  ph.setList([1, 2, 3, 4].map(photo));
  fades.length = 0;
})()`;

const chrome = findChrome();
describe('slideshows on a page that hides and shows again', { skip: !chrome && 'no Chrome' }, () => {
  let web, browser;
  before(async () => {
    web = await startWeb();
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
  });

  async function open(query, setup) {
    const p = await browser.page(`${web.url}/?demo=1&lite=0&preset=canvas&${query}`);
    await p.eval(PRELUDE);
    if (setup) await p.eval(setup);
    await wait(1000);
    return p;
  }
  /** Another tab in front of `p` for `ms`; `during` runs on the hidden page just before it shows again. */
  async function hide(p, ms, during = 'look()') {
    const other = await browser.page('about:blank');
    assert.equal(await p.eval('document.hidden'), true);
    await wait(ms);
    const out = await p.eval(during);
    await p.send('Page.bringToFront');
    await other.close();
    await wait(300);
    assert.equal(await p.eval('document.hidden'), false);
    return out;
  }

  for (const gl of [false, true]) {
    test(`${gl ? 'WebGL' : 'CSS'}: hidden past its change, the next photo is there at the first frame, no fade for 5 s, then as always`, async () => {
      const p = await open('shot=starter', slideshow({ gl }));
      const fades = () => p.eval(gl ? `cuts.filter((c) => c === 'fade').length` : 'fades.length');
      try {
        assert.equal(await p.eval('look()'), '1');
        await p.eval('cuts.length = fades.length = 0');
        assert.equal(await hide(p, 9000), '1', 'the photo stays while hidden');
        assert.equal(await p.eval('firstFrame'), '2');
        await wait(5000);
        assert.equal(await fades(), 0);
        assert.equal(await p.eval('look()'), '2');
        if (gl) assert.deepEqual(await p.eval('cuts'), [0]);
        else assert.equal(await p.eval(`document.querySelectorAll('#own .ph').length`), 1);
        // the timer starts from the way back (8 s)
        await wait(4000);
        assert.equal(await p.eval('look()'), '3');
        assert.equal(await fades(), 1);
      } finally {
        await p.close();
      }
    });
  }

  test('hidden for a moment: the photo stays and changes at its time, with its fade', async () => {
    const p = await open('shot=starter', slideshow());
    try {
      await p.eval('fades.length = 0');
      await hide(p, 1500);
      assert.equal(await p.eval('look()'), '1');
      await wait(3000);
      assert.deepEqual(await p.eval('[look(), fades.length]'), ['1', 0]);
      await wait(3500);
      assert.deepEqual(await p.eval('[look(), fades.length]'), ['2', 1]);
    } finally {
      await p.close();
    }
  });

  test('hidden while a photo loads: that photo is the one on screen on the way back, once', async () => {
    const p = await open('shot=starter', slideshow({ sec: 60 }));
    try {
      await p.eval('fades.length = 0; slowDecode = 2500; void ph.next()');
      assert.equal(await hide(p, 6000), '1');
      assert.equal(await p.eval('firstFrame'), '2');
      await wait(4000);
      assert.deepEqual(await p.eval('[look(), fades.length]'), ['2', 0]);
    } finally {
      await p.close();
    }
  });

  test('hidden on the last photo of a batch: the next batch is fetched once and its first photo is ready', async () => {
    const p = await open('shot=starter', slideshow({ sec: 60 }));
    try {
      await p.eval(`ph.setList([photo(1)]); window.asked = 0; fades.length = 0;
        ph.onExhausted = async () => { asked++; ph.setList([photo(7), photo(8)]); ph.setEvery(60); }; void ph.next()`);
      await wait(800);
      // 1 was the whole batch: the next one comes in, 7 and then 8, its last photo
      await p.eval('void ph.next()');
      await wait(800);
      await p.eval('void ph.next()');
      await wait(3000);
      assert.deepEqual(await p.eval('[look(), asked]'), ['8', 1]);
      await p.eval(`ph.onExhausted = async () => { asked++; ph.setList([photo(9)]); ph.setEvery(60); }; fades.length = 0`);
      await hide(p, 5500);
      assert.deepEqual(await p.eval('[firstFrame, asked, fades.length]'), ['9', 2, 0]);
    } finally {
      await p.close();
    }
  });

  test('a page opened hidden shows its first photo; one asked for while hidden comes on the way back, however soon', async () => {
    const p = await open('shot=starter');
    try {
      assert.equal(await hide(p, 200, `${slideshow({ sec: 60 })}.then(() => new Promise((r) => setTimeout(r, 1000))).then(() => { void ph.next(); return look(); })`), '1');
      assert.equal(await p.eval('look()'), '2');
    } finally {
      await p.close();
    }
  });

  test('the Foto card of a Personalizado screen: the same', async () => {
    const p = await open('preview=1&shot=size:photo:m:landscape');
    try {
      await p.eval(`window.look = () => [...document.querySelectorAll('.cv-photo')].map((c) => [...c.querySelectorAll('.cv-ph')].map((x) => x.style.backgroundImage).join(' + '))`);
      const start = await p.eval('look()');
      assert.ok(start.length && start.every(Boolean));
      // a change every 10 s
      await p.eval(`import('/display/store.ts').then(({ state }) => {
        const c = structuredClone(state.config);
        const all = [...(c.canvas.items ?? []), ...(c.canvas.main ?? []), ...(c.canvas.landscape ?? []), ...(c.canvas.portrait ?? [])];
        for (const i of all) if (i.kind === 'photo') i.props.intervalSec = 10;
        window.postMessage({ type: 'marco:preview-draft', config: c }, '*');
      })`);
      await wait(2500);
      await p.eval('fades.length = 0');
      const shown = await p.eval('look()');
      assert.deepEqual(await hide(p, 11000), shown, 'the photos stay while hidden');
      const back = await p.eval('firstFrame');
      back.forEach((x, i) => {
        assert.notEqual(x, shown[i]);
        assert.ok(!x.includes(' + '), 'the one before is gone');
      });
      await wait(5000);
      assert.deepEqual(await p.eval('look()'), back);
      assert.equal(await p.eval('fades.length'), 0);
      // from the way back: the next change at its time, with its crossfade
      await wait(7000);
      assert.equal(await p.eval('fades.length'), back.length);
      // for a moment: nothing changes
      const now = await p.eval('look()');
      await hide(p, 1500);
      assert.deepEqual(await p.eval('look()'), now);
    } finally {
      await p.close();
    }
  });

  test('the Foto card: a photo list that changes while hidden, the one that comes in is of the new list', async () => {
    const p = await open('preview=1&shot=size:photo:m:landscape');
    try {
      await hide(p, 5500, `import('/display/store.ts').then(async ({ state, set }) => {
        await new Promise((r) => setTimeout(r, 300));
        set('photos', { ...state.photos, photos: [1, 2, 3].map((n) => ({ url: 'https://photos.test/new' + n + '.png', id: 'new' + n })) });
        await new Promise((r) => setTimeout(r, 500));
      })`);
      const on = await p.eval(`[...document.querySelectorAll('.cv-photo .cv-ph')].map((x) => x.style.backgroundImage)`);
      assert.ok(on.length);
      for (const u of on) assert.match(u, /photos\.test\/new/);
    } finally {
      await p.close();
    }
  });

  test('WebGL: a photo put in after a hidden page starts its slow zoom at its first frame', async () => {
    const p = await open('shot=starter');
    try {
      const [zoom, from] = await p.eval(`import('/display/gl/photoLayer.ts').then(({ PhotoLayer }) => {
        const l = new PhotoLayer(() => null);
        const r = { render() {} };
        const box = { x: 0, y: 0, w: 100, h: 100 };
        const c = document.createElement('canvas');
        l.interval = 30;
        l.show(c, undefined, 0);
        l.render(r, box, 1);
        l.show(c, undefined, 0);
        l.render(r, box, 31);
        return [l.mat.uniforms.uKB0.value.x, l.cur.zoomFrom];
      })`);
      assert.ok(Math.abs(zoom - from) < 1e-6, `${zoom} / ${from}`);
    } finally {
      await p.close();
    }
  });
});
