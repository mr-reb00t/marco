// Where the display may run (web/shared/frame.ts): on its own, in the admin's preview, in Home Assistant's sidebar and, for
// the demo, anywhere; never in the frame of a web widget, whatever its address says. (In a browser:
// private-data-browser.test.js.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWebModules } from './webModules.js';

const [{ mayRun }] = await loadWebModules('/web/shared/frame.ts');
const BASE = '/api/hassio_ingress/Xs3Vq0_token-abc';

/** A window at `url` in a frame of `parent` (null: the top page). `foreign`: a page of another origin. */
function win(url, parent = null, { sandbox = false, foreign = false } = {}) {
  const u = new URL(url, 'http://192.168.1.20:3000');
  const w = { frameElement: parent && !parent.foreign ? { hasAttribute: (n) => n === 'sandbox' && sandbox } : null, foreign };
  w.parent = parent ?? w;
  Object.defineProperty(w, 'location', { get: () => { if (foreign) throw new Error('SecurityError'); return u; } });
  return w;
}

test('the display on its own, and in the previews of the admin and of the setup wizard', () => {
  for (const u of ['/', '/d/k', '/pair', '/?screen=x&preview=1']) assert.equal(mayRun(win(u), ''), true, u);
  for (const a of ['/admin', '/admin/', '/admin/index.html']) for (const u of ['/?screen=x&preview=1', '/d/k?preview=1&v=3', '/d/k?preview=1&builder=1']) assert.equal(mayRun(win(u, win(a)), ''), true, `${u} in ${a}`);
  // the admin of Marco Cloud, on another origin: the browser only lets it when the server named it
  assert.equal(mayRun(win('/d/k?preview=1', win('https://app.example.com/admin/', null, { foreign: true })), ''), true);
});

test('not in a frame of a screen, of the admin\'s widget test, or of the family pages', () => {
  const screen = win('/?screen=x');
  for (const u of ['/', '/?screen=x', '/?screen=x&preview=1', '/d/k?preview=1', '/pair']) {
    assert.equal(mayRun(win(u, screen, { sandbox: true }), ''), false, u);
    assert.equal(mayRun(win(u, screen), ''), false, u);
    assert.equal(mayRun(win(u, win('/admin/'), { sandbox: true }), ''), false, `${u} in the admin's test of a widget`);
  }
  assert.equal(mayRun(win('/?screen=x', win('/admin/')), ''), false, 'no preview');
  assert.equal(mayRun(win('/?preview=1', win('/administrator')), ''), false);
  assert.equal(mayRun(win('/?preview=1', win('/f/k')), ''), false);
  // the admin itself in a widget's frame: its previews would show the widget again, and so on
  assert.equal(mayRun(win('/?preview=1', win('/admin/', screen, { sandbox: true })), ''), false);
  assert.equal(mayRun(win('/d/k', win('https://other.example', null, { foreign: true })), ''), false);
});

test('in the sidebar of Home Assistant: its own page around the admin or the display, not another one of Marco', () => {
  const ha = win('/app/marco');
  const admin = win(`${BASE}/admin/`, ha);
  assert.equal(mayRun(win(`${BASE}/`, ha), BASE), true);
  assert.equal(mayRun(win(`${BASE}/d/k?preview=1`, admin), BASE), true);
  assert.equal(mayRun(win(`${BASE}/d/k`, admin), BASE), false);
  assert.equal(mayRun(win(`${BASE}/?preview=1`, win(`${BASE}/d/k?preview=1`, admin), { sandbox: true }), BASE), false);
  // (without the path nothing says it is Home Assistant)
  assert.equal(mayRun(win('/', ha), ''), false);
});

test('the demo, anywhere', () => {
  assert.equal(mayRun(win('/demo/?demo=1&lang=en', win('https://marcohome.app/', null, { foreign: true })), ''), true);
  assert.equal(mayRun(win('/?demo=1', win('/')), ''), true);
});
