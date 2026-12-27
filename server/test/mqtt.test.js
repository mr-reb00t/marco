// MQTT (server/lib/mqtt.js, server/mqtt.js, core/mqttCore.js): the packets, a broker that refuses, drops, stays silent
// or sends too much, what Marco says and takes back, and the orders with the limits of the hooks API.
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import * as store from '../store.js';
import { MqttClient, PacketReader, TYPE, packet, publishPacket, readVarint, varint } from '../lib/mqtt.js';
import { parseCommandTopic, sanitizeMqtt, valuePayload } from '../core/mqttCore.js';
import { MQTT_TIMING, mqttStatus, startMqtt, stopMqtt } from '../mqtt.js';
import { listValues } from '../values.js';
import { listAnnouncements } from '../announce.js';
import { listActivity } from '../activity.js';
import { applyPrivacy } from '../privacy.js';
import { fakeBroker, until, wait, withApp } from './sourcesServer.js';

let clients = [];
const client = (opts) => { const c = new MqttClient({ host: '127.0.0.1', clientId: 'marco-test', backoffMs: 20, backoffMaxMs: 80, authMs: 60, connectMs: 300, ...opts }); clients.push(c); return c; };
const once = (c, name) => new Promise((resolve) => { c.once(name, (...a) => resolve(a)); });
beforeEach(() => { MQTT_TIMING.stateMs = 60; MQTT_TIMING.soonMs = 10; });
afterEach(async () => { for (const c of clients) await c.stop(); clients = []; await stopMqtt(); });

test('packets: lengths, pieces in any order, and one too long is skipped without being kept', () => {
  for (const n of [0, 127, 128, 16383, 16384, 2097152, 268435455]) assert.equal(readVarint(varint(n), 0).value, n);
  assert.throws(() => readVarint(Buffer.from([255, 255, 255, 255, 1]), 0));
  const got = [];
  const r = new PacketReader(100, (type, flags, body, whole) => got.push([type, body.length, whole]));
  const stream = Buffer.concat([packet(TYPE.PINGRESP, 0), publishPacket({ topic: 'a/b', payload: 'x'.repeat(5000) }), publishPacket({ topic: 'c', payload: 'hola' })]);
  for (const b of stream) r.push(Buffer.from([b]));
  assert.deepEqual(got, [[TYPE.PINGRESP, 0, true], [TYPE.PUBLISH, 100, false], [TYPE.PUBLISH, 7, true]]);
  assert.ok(r.buf.length < 10);
});

for (const version of [4, 5]) {
  test(`client ${version === 4 ? '3.1.1' : '5'}: sign-in, publish, subscribe, last will, and it comes back after a drop`, async () => {
    const b = await fakeBroker({ user: 'marco', password: 'clave' });
    try {
      const bad = client({ port: b.port, version, username: 'marco', password: 'mala' });
      bad.start();
      assert.deepEqual(await once(bad, 'offline'), ['auth']);
      assert.equal(bad.connected, false);
      await bad.stop();

      const c = client({ port: b.port, version, username: 'marco', password: 'clave', will: { topic: 'marco/status', payload: 'offline', qos: 1, retain: true } });
      c.start();
      await once(c, 'connect');
      assert.equal(await c.subscribe(['marco/+/set']), true);
      const heard = once(c, 'message');
      b.send('marco/night/set', 'on');
      const [topic, payload, meta] = await heard;
      assert.deepEqual([topic, payload.toString(), meta.retain], ['marco/night/set', 'on', false]);
      assert.equal(c.publish('marco/status', 'online', { qos: 1, retain: true }), true);
      await until(() => b.retained.get('marco/status') === 'online');
      const back = once(c, 'connect');
      b.drop();
      await until(() => b.retained.get('marco/status') === 'offline', 'the last will');
      await back;
      assert.equal(b.connects.filter((x) => x.password === 'clave').length, 2);
      await c.stop();
      await wait(40);
      assert.equal(b.messages.filter((m) => m.will).length, 1, 'a goodbye sends no will');
    } finally { await b.close(); }
  });
}

test('client: a server that is silent, gone, no broker, floods or stops answering pings', async () => {
  const b = await fakeBroker({ silent: true });
  const c = client({ port: b.port, reconnect: false, connectMs: 60 });
  c.start();
  assert.deepEqual(await once(c, 'offline'), ['timeout']);
  await b.close();
  const gone = client({ port: b.port, reconnect: false });
  gone.start();
  assert.deepEqual(await once(gone, 'offline'), ['unreachable']);

  const web = net.createServer((s) => { s.on('error', () => {}); s.on('data', () => s.end('HTTP/1.1 400 Bad Request\r\n\r\n')); });
  await new Promise((r) => web.listen(0, '127.0.0.1', r));
  const odd = client({ port: web.address().port, reconnect: false });
  odd.start();
  assert.deepEqual(await once(odd, 'offline'), ['protocol']);
  web.close();

  const b2 = await fakeBroker({ noPing: true });
  try {
    const d = client({ port: b2.port, maxPacket: 1000 });
    d.start();
    await once(d, 'connect');
    await d.subscribe(['x/+']);
    const big = once(d, 'oversize');
    const next = once(d, 'message');
    b2.send('x/big', 'y'.repeat(300_000));
    b2.send('x/ok', 'still here');
    assert.deepEqual(await big, ['x/big']);
    assert.equal((await next)[1].toString(), 'still here', 'the connection goes on after it');
    b2.raw(Buffer.from([0x30, 0xff, 0xff, 0xff, 0xff, 0xff]));
    assert.deepEqual(await once(d, 'offline'), ['protocol']);
    await d.stop();

    const quiet = client({ port: b2.port, keepalive: 1, pingMs: 60, reconnect: false });
    quiet.start();
    await once(quiet, 'connect');
    assert.deepEqual(await once(quiet, 'offline'), ['timeout']);
  } finally { await b2.close(); }
});

test('settings, topics and payloads', () => {
  assert.equal(sanitizeMqtt({ enabled: false }), undefined, 'nothing set: nothing stored');
  const errs = [];
  const err = (p) => errs.push(p.replace('mqtt.', ''));
  sanitizeMqtt({ enabled: true, host: 'http://x', port: 0, base: 'marco/#', version: 3, user: 'a\u0000b' }, err);
  assert.deepEqual(errs, ['host', 'host', 'port', 'version', 'user', 'base']);
  assert.equal(sanitizeMqtt({ enabled: true, host: 'homeassistant.local' }).port, 1883);
  assert.deepEqual(parseCommandTopic('casa/marco/salon/night/set', 'casa/marco'), { cmd: 'night', slug: 'salon' });
  assert.deepEqual(parseCommandTopic('marco/reload/set', 'marco'), { cmd: 'reload', slug: '' });
  assert.deepEqual(parseCommandTopic('marco/value/solar.today/set', 'marco'), { cmd: 'value', key: 'solar.today' });
  for (const t of ['marco/show/set', 'marco/salon/format/set', 'marco/salon/night', 'marcos/night/set', 'marco//night/set', 'marco/a/b/night/set']) assert.equal(parseCommandTopic(t, 'marco'), null, t);
  assert.deepEqual([valuePayload('12.6'), valuePayload('true'), valuePayload('Terminado'), valuePayload('{"value":3,"unit":"kWh"}'), valuePayload('0012 34')],
    [{ value: 12.6 }, { value: true }, { value: 'Terminado' }, { value: 3, unit: 'kWh' }, { value: '0012 34' }]);
});

const twoScreens = (c) => {
  Object.assign(c.screens[0], { id: 's_kitchen', slug: 'kitchen', name: 'Kitchen' });
  c.screens.push(Object.assign(structuredClone(c.screens[0]), { id: 's_hall', slug: 'hall', name: 'Hall' }));
  c.defaultScreen = 's_kitchen';
  c.localEvents.items = [{ id: 'l_1', title: 'Secret dinner', date: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), endDate: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), allDay: true }];
};
const state = (b, slug) => JSON.parse(b.retained.get(`marco/${slug}/state`) ?? '{}');

test('Marco on a broker: its state, orders through the same functions and limits as the hooks, and what it takes back', async () => {
  const b = await fakeBroker({ user: 'marco', password: 'clave' });
  try {
    await withApp(async ({ admin, save }) => {
      startMqtt();
      const base = { enabled: true, host: '127.0.0.1', port: b.port, user: 'marco' };
      assert.deepEqual((await admin('POST', '/api/admin/mqtt/test', { ...base, password: 'mala' })).json, { ok: false, error: 'auth' });
      assert.deepEqual((await admin('POST', '/api/admin/mqtt/test', { ...base, password: 'clave' })).json, { ok: true });
      await admin('PUT', '/api/admin/mqtt/password', { password: 'clave', host: '127.0.0.1', port: b.port, tls: false, user: 'marco' });
      await save((c) => { c.mqtt = base; });
      await until(() => mqttStatus().state === 'connected');
      const pub = (await admin('GET', '/api/admin/mqtt')).text;
      assert.equal(pub.includes('clave'), false);
      await until(() => b.retained.get('marco/status') === 'online' && b.retained.has('marco/hall/state'));
      assert.deepEqual(state(b, 'kitchen'), { online: false, displays: 0, night: null, night_mode: 'auto', private: false, screen: 'kitchen', showing: null, brightness: null, last_seen: null });
      assert.equal([...b.retained.values()].some((v) => v.includes('Secret dinner')), false, 'the next event is off until asked for');
      assert.equal([...b.retained.keys()].some((t) => t.startsWith('homeassistant/')), false, 'and so is discovery');

      // orders
      b.send('marco/kitchen/privacy/set', 'on');
      await until(() => state(b, 'kitchen').private === true);
      assert.equal(state(b, 'hall').private, false);
      b.send('marco/kitchen/show/set', 'hall');
      await until(() => state(b, 'kitchen').screen === 'hall');
      assert.equal(state(b, 'kitchen').showing, 'hall');
      b.send('marco/kitchen/show/set', 'home');
      await until(() => state(b, 'kitchen').showing === null);
      b.send('marco/hall/announce/set', 'La lavadora ha terminado');
      b.send('marco/announce/set', JSON.stringify({ title: 'Cena', emoji: '🍽️', screens: ['kitchen'] }));
      await until(() => listAnnouncements().active.length === 2);
      assert.deepEqual(listAnnouncements().active.map((a) => [a.title, a.screenIds, a.by]), [['Cena', ['s_kitchen'], 'token:MQTT'], ['La lavadora ha terminado', ['s_hall'], 'token:MQTT']]);
      b.send('marco/value/solar.today/set', '{"value":12.6,"unit":"kWh"}');
      await until(() => listValues().some((v) => v.key === 'solar.today' && v.value === 12.6 && v.unit === 'kWh'));

      // what is refused, and why
      const refused = async (topic, payload, reason, o) => { b.send(topic, payload, o); await until(() => mqttStatus().lastMessage?.topic === topic && !mqttStatus().lastMessage.ok, topic); assert.match(mqttStatus().lastMessage.reason, reason); };
      await refused('marco/attic/reload/set', '', /unknown screen/);
      await refused('marco/kitchen/night/set', 'maybe', /mode/);
      await refused('marco/hall/announce/set', JSON.stringify({ title: 'x', durationSec: 1 }), /durationSec/);
      await refused('marco/kitchen/reload/set', 'x'.repeat(20_000), /too long/);
      await refused('marco/hall/announce/set', 'y'.repeat(200_000), /too long/);
      await refused('marco/hall/identify/set', '', /retained/, { retain: true });
      assert.equal(mqttStatus().state, 'connected');
      // thirty orders a minute, as a token has
      for (let i = 0; i < 40; i++) b.send('marco/hall/identify/set', '');
      await until(() => mqttStatus().lastMessage?.reason === 'rate limited');
      assert.ok(listActivity({ limit: 200 }).items.some((e) => e.type === 'announce.sent' && e.actor === 'token:MQTT'));

      // the next event, with private mode applied; discovery, one device per screen
      await save((c) => { Object.assign(c.mqtt, { nextEvent: true, discovery: true }); });
      await until(() => JSON.parse(b.retained.get('marco/hall/next_event') ?? '{}').title === 'Secret dinner');
      assert.notEqual(JSON.parse(b.retained.get('marco/kitchen/next_event')).title, 'Secret dinner', 'the kitchen is private');
      const configs = [...b.retained].filter(([t]) => t.startsWith('homeassistant/')).map(([t, v]) => [t.split('/')[1], t.split('/')[3], JSON.parse(v)]);
      assert.deepEqual(configs.filter(([, , c]) => c.device.name === 'Marco Hall').map(([kind, key]) => `${kind}.${key}`).sort(), [
        'binary_sensor.night', 'binary_sensor.online', 'button.identify', 'button.reload', 'notify.announce', 'select.night_mode', 'select.show', 'sensor.brightness', 'sensor.next_event', 'sensor.screen', 'switch.privacy']);
      assert.equal(new Set(configs.map(([, , c]) => c.unique_id)).size, configs.length);

      // a renamed screen leaves nothing behind, and neither does turning things off
      await save((c) => { c.screens[1].slug = 'corridor'; Object.assign(c.mqtt, { nextEvent: false, discovery: false }); });
      await until(() => b.retained.has('marco/corridor/state') && !b.retained.has('marco/hall/state') && ![...b.retained.keys()].some((t) => /^homeassistant|next_event/.test(t)));

      // the broker goes and comes back: offline by the last will, then everything again
      const n = b.connects.length;
      b.drop();
      await until(() => b.retained.get('marco/status') === 'offline');
      assert.equal(mqttStatus().state, 'offline');
      await until(() => b.connects.length > n && b.retained.get('marco/status') === 'online', 'back again', 8000);

      // another base topic; then off: the broker is as it was
      await save((c) => { c.mqtt.base = 'casa/marco'; });
      await until(() => b.retained.get('casa/marco/status') === 'online' && ![...b.retained.keys()].some((t) => t.startsWith('marco/') && !t.endsWith('/identify/set')));
      await save((c) => { c.mqtt.enabled = false; });
      await until(() => ![...b.retained.keys()].some((t) => t.startsWith('casa/')));
      assert.equal(mqttStatus().state, 'off');
    }, { mut: twoScreens });
  } finally { await stopMqtt(); await b.close(); }
});

test('private mode that starts or ends is on the broker at once, not at the next round', async () => {
  const b = await fakeBroker();
  MQTT_TIMING.stateMs = 60_000;
  try {
    await withApp(async ({ save }) => {
      startMqtt();
      await save((c) => { c.mqtt = { enabled: true, host: '127.0.0.1', port: b.port, nextEvent: true }; });
      const next = (slug) => JSON.parse(b.retained.get(`marco/${slug}/next_event`) ?? '{}').title;
      await until(() => next('kitchen') === 'Secret dinner' && next('hall') === 'Secret dinner');
      // for a second and a half, after which it ends by itself (a schedule is told the same way)
      applyPrivacy({ mode: 'on', end: new Date(Date.now() + 1500).toISOString(), screenIds: ['s_kitchen'] });
      await until(() => next('kitchen') !== 'Secret dinner' && state(b, 'kitchen').private === true, 'the start', 1000);
      assert.equal(next('hall'), 'Secret dinner');
      const said = b.messages.length;
      await until(() => next('kitchen') === 'Secret dinner' && state(b, 'kitchen').private === false, 'the end', 4000);
      assert.equal(b.messages.slice(0, said).filter((m) => m.topic === 'marco/kitchen/next_event').at(-1).payload.includes('Secret'), false);
    }, { mut: twoScreens });
  } finally { await stopMqtt(); await b.close(); }
});

test('the stored password is not sent to another broker, and orders can be off', async () => {
  const b = await fakeBroker();
  try {
    await withApp(async ({ admin, save }) => {
      startMqtt();
      await admin('PUT', '/api/admin/mqtt/password', { password: 'clave', host: 'broker.local', port: 1883, tls: false, user: 'marco' });
      await save((c) => { c.mqtt = { enabled: true, host: '127.0.0.1', port: b.port, user: 'marco', commands: false }; });
      await until(() => mqttStatus().state === 'connected' && b.retained.has('marco/kitchen/state'));
      assert.deepEqual(b.connects.map((x) => x.password), ['']);
      assert.deepEqual(mqttStatus().password, { set: true, otherUrl: true });
      assert.deepEqual([...b.clients][0].subs, [], 'nothing asked for');
      await stopMqtt();
      await until(() => b.retained.get('marco/status') === 'offline', 'said on the way out');
      assert.equal(b.messages.some((m) => m.will), false);
      assert.equal(store.getConfig().mqtt.commands, false);
    }, { mut: twoScreens });
  } finally { await b.close(); }
});

/** A server that takes the sign-in and then does what `then(socket)` says with what comes. */
async function oddBroker(then) {
  const sockets = new Set();
  const srv = net.createServer((s) => {
    sockets.add(s);
    s.on('error', () => {});
    s.once('data', () => { s.write(packet(TYPE.CONNACK, 0, Buffer.from([0, 0]))); then(s); });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { port: srv.address().port, close: () => { for (const s of sockets) s.destroy(); return new Promise((r) => srv.close(r)); } };
}

test('client: a broker that never confirms is given up instead of running out of message ids', async () => {
  const b = await oddBroker((s) => s.resume());
  try {
    const c = client({ port: b.port, reconnect: false, maxQueued: 64 * 1024 * 1024 });
    c.start();
    await once(c, 'connect');
    const over = once(c, 'offline');
    let n = 0;
    while (n < 70_000 && c.publish('marco/x', '1', { qos: 1 })) n++;
    assert.deepEqual(await over, ['timeout']);
    assert.equal(n, 10_000);
    assert.equal(c.acks.size, 0);
  } finally { await b.close(); }
});

test('client: a broker that sends and never reads does not fill the memory with confirmations', async () => {
  const flood = Buffer.concat(Array.from({ length: 5000 }, (_, i) => publishPacket({ topic: 'a', payload: 'x', qos: 1, id: i + 1 })));
  const b = await oddBroker((s) => {
    s.pause();
    const more = () => { while (!s.destroyed && s.write(flood)); };
    s.on('drain', more);
    more();
  });
  try {
    const c = client({ port: b.port, reconnect: false, maxQueued: 100_000 });
    let most = 0;
    c.on('message', () => { most = Math.max(most, c.socket?.writableLength ?? 0); });
    c.start();
    await once(c, 'connect');
    assert.deepEqual(await once(c, 'offline'), ['timeout']);
    assert.ok(most <= 101_000, `${most} bytes waiting`);
  } finally { await b.close(); }
});
