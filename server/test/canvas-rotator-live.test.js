// Issue #85: a live camera inside a Rotativa (one per screen, counted with the cards outside it), and "Mostrar al momento
// y mantener mientras se cumpla" (`hold`) on a card or group with a condition: what the validation keeps, what a display
// gets, and a screen file. The display side is in ha-webrtc-browser.test.js, the routes in ha-camera.test.js and
// cameras.test.js.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLOUD_CANVAS_KINDS, canvasDefaults, defaultCanvas, defaultItemStyle, projectCanvas, readCanvasFile, rotatorLeaves, sanitizeCanvas,
} from '../core/canvasCore.js';

const run = (items, opts = {}, refs = {}) => {
  const errors = [];
  const out = sanitizeCanvas({ err: (p, m) => errors.push({ p, m }), warn() {} }, 'canvas', { ...defaultCanvas(), items }, refs, opts);
  return { errors, out };
};
let n = 0;
const id = () => `cv_t${String(++n).padStart(7, '0')}`;
const cam = (entity, props = {}, extra = {}) => ({ id: id(), kind: 'ha.camera', props: { ...canvasDefaults('ha.camera'), entity: `camera.${entity}`, mode: 'live', ...props }, ...extra });
const date = (extra = {}) => ({ id: id(), kind: 'date', props: canvasDefaults('date'), ...extra });
const item = (card, x, y = 0) => ({ ...card, pos: { zone: 'main', x, y, size: 'm' }, style: defaultItemStyle() });
const rotator = (cards, x = 0, y = 0) => item({ id: id(), kind: 'rotator', props: { ...canvasDefaults('rotator'), cards } }, x, y);
const group = (cards, extra = {}) => ({ id: id(), kind: 'group', props: { dir: 'rows', cards }, ...extra });
const nest = (cards) => ({ id: id(), kind: 'rotator', props: { ...canvasDefaults('rotator'), cards } });
const motion = { src: 'ha', entity: 'binary_sensor.hall', op: 'eq', value: 'on' };
/** Every camera of a canvas with its mode, in order. */
const modes = (cv) => cv.items.flatMap((it) => (it.kind === 'rotator' ? rotatorLeaves(it.props.cards) : [it])).filter((x) => x.kind === 'ha.camera').map((x) => `${x.props.entity || x.props.camera}:${x.props.mode}`);

test('one live camera per screen: the first in the order of the cards, those of a Rotativa, its groups and a small Rotativa too', () => {
  assert.deepEqual(modes(run([rotator([date(), cam('a')])]).out), ['camera.a:live']);
  assert.deepEqual(modes(run([rotator([group([cam('a'), date()]), date()])]).out), ['camera.a:live']);
  assert.deepEqual(modes(run([rotator([group([date(), nest([date(), cam('a')])]), date()])]).out), ['camera.a:live']);
  // with a normal card: whichever comes first, the same one on every save
  const before = run([item(cam('a'), 0), rotator([date(), cam('b')], 12)]);
  assert.deepEqual([before.errors, modes(before.out)], [[], ['camera.a:live', 'camera.b:snapshot']]);
  const after = run([rotator([cam('b', { mode: 'snapshot' }), cam('c')]), item(cam('a'), 12)]);
  assert.deepEqual(modes(after.out), ['camera.b:snapshot', 'camera.c:live', 'camera.a:snapshot']);
  assert.deepEqual(modes(run(after.out.items).out), modes(after.out));
  assert.deepEqual(modes(run([rotator([cam('a'), cam('b')]), rotator([date(), cam('c')], 12)]).out), ['camera.a:live', 'camera.b:snapshot', 'camera.c:snapshot']);
});

test('a server without live cameras, and a camera that only gives pictures, show pictures in a Rotativa too', () => {
  assert.deepEqual(modes(run([rotator([date(), cam('a')])], { cameraLive: false }).out), ['camera.a:snapshot']);
  const cameras = new Map([['cam_photo', { id: 'cam_photo', type: 'snapshot' }], ['cam_go', { id: 'cam_go', type: 'go2rtc' }]]);
  const own = (camera) => cam('x', { entity: '', camera });
  assert.deepEqual(modes(run([rotator([own('cam_photo'), own('cam_go')])], {}, { cameras }).out), ['cam_photo:snapshot', 'cam_go:live']);
});

test('"at once and keep" stays only on a card or group with a condition; without it a saved screen is the same as before', () => {
  const { errors, out } = run([rotator([
    date({ when: motion, hold: true }),
    date({ hold: true }),
    cam('a', { showWhen: 'binary_sensor.hall' }, { hold: true }),
    group([date(), nest([date({ when: motion, hold: true }), date({ hold: true })])], { when: motion, hold: true }),
    date({ when: motion, hold: false }),
  ])]);
  assert.deepEqual(errors, []);
  const cards = out.items[0].props.cards;
  assert.deepEqual(cards.map((c) => c.hold), [true, undefined, true, true, undefined]);
  assert.equal('hold' in cards[1] || 'hold' in cards[4], false);
  assert.deepEqual(cards[3].props.cards[1].props.cards.map((c) => c.hold), [true, undefined]);
  assert.deepEqual(run(out.items).out.items, out.items);
  assert.equal(run([rotator([date({ when: motion, hold: 'yes' }), date()])]).errors[0].p, 'canvas.items[0].props.cards[0].hold');
  // a group left with one card is that card, with what the group had
  const one = run([rotator([group([date(), { id: id(), kind: 'widget', props: { widgetId: 'gone' } }], { when: motion, hold: true }), date()])]);
  assert.deepEqual(one.out.items[0].props.cards.map((c) => [c.kind, c.hold]), [['date', true], ['date', undefined]]);
});

test('the display learns which cards are kept, only where their condition can turn off and there is a card to show', () => {
  const unset = { src: 'ha', entity: '', op: 'eq', value: 'on' };
  const canvas = run([rotator([date({ when: motion, hold: true }), date({ when: unset, hold: true }), cam('a', { showWhen: 'binary_sensor.hall' }, { hold: true }), date()])]).out;
  const screen = { id: 's1', layout: { preset: 'canvas' }, screen: { orientation: 'auto' }, canvas };
  const holds = (opts) => projectCanvas(screen, opts).items[0].props.cards.map((c) => c.hold);
  assert.deepEqual(holds({}), [true, undefined, true, undefined]);
  // private: the camera is a placeholder, which nothing ever turns off
  assert.deepEqual(holds({ isPrivate: true }), [true, undefined, undefined, undefined]);
  assert.equal(JSON.stringify(projectCanvas(screen, {})).includes('binary_sensor.hall'), false);
});

test('a screen file: the option comes back with a condition that survives, also from a group left with one card', () => {
  const value = { src: 'value', key: 'washer', op: 'eq', value: 'done' };
  const file = { format: 'marco-screen', version: 1, canvas: { ...defaultCanvas(), items: [rotator([
    group([date(), cam('a')], { when: value, hold: true }), date({ when: motion, hold: true }), date({ when: value, hold: true }),
  ])] } };
  const cards = (opts) => readCanvasFile(file, {}, opts).canvas.items[0].props.cards.map((c) => [c.kind, c.when?.src, c.hold]);
  assert.deepEqual(cards({}), [['group', 'value', true], ['date', 'ha', true], ['date', 'value', true]]);
  // Marco Cloud: no Home Assistant camera nor condition
  assert.deepEqual(cards({ canvasKinds: CLOUD_CANVAS_KINDS.filter((k) => k !== 'ha.camera') }), [['date', 'value', true], ['date', undefined, undefined], ['date', 'value', true]]);
});
