// A small MQTT client: 3.1.1 and 5, TCP and TLS, user and password, last will, publish at QoS 0 and 1, subscribe, ping,
// and a connection that comes back by itself. What Marco needs (server/mqtt.js) and no more: no QoS 2, no session kept
// on the broker, no packet kept across a lost connection (Marco says everything again when it is back).
import net from 'node:net';
import tls from 'node:tls';
import { EventEmitter } from 'node:events';

export const TYPE = Object.freeze({ CONNECT: 1, CONNACK: 2, PUBLISH: 3, PUBACK: 4, SUBSCRIBE: 8, SUBACK: 9, PINGREQ: 12, PINGRESP: 13, DISCONNECT: 14 });

// ---------------------------------------------------------------- packets

const str = (s) => {
  const b = Buffer.from(String(s), 'utf8');
  if (b.length > 65535) throw new Error('string too long');
  const n = Buffer.alloc(2);
  n.writeUInt16BE(b.length);
  return Buffer.concat([n, b]);
};
const bin = (b) => { const n = Buffer.alloc(2); n.writeUInt16BE(b.length); return Buffer.concat([n, b]); };
const u16 = (v) => Buffer.from([v >> 8, v & 255]);

/** A variable byte integer (1 to 4 bytes). */
export function varint(n) {
  const out = [];
  do {
    const b = n % 128;
    n = Math.floor(n / 128);
    out.push(n ? b | 128 : b);
  } while (n);
  return Buffer.from(out);
}

/** The variable byte integer at `at`: { value, size }, null when more bytes are needed. Throws when it is not one. */
export function readVarint(buf, at) {
  let value = 0;
  for (let i = 0; i < 4; i++) {
    if (at + i >= buf.length) return null;
    const b = buf[at + i];
    value += (b & 127) * 128 ** i;
    if (!(b & 128)) return { value, size: i + 1 };
  }
  throw new Error('malformed length');
}

export const packet = (type, flags, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([(type << 4) | flags]), varint(body.length), body]);
};

export function connectPacket({ version = 4, clientId, keepalive, username = '', password = '', will = null, maxPacket = 0 }) {
  const flags = 2 | (will ? 4 | ((will.qos ?? 0) << 3) | (will.retain ? 32 : 0) : 0) | (username ? 128 : 0) | (password ? 64 : 0);
  // MQTT 5: the largest packet this client takes, so the broker drops what would not be read anyway
  const props = version === 5 ? [varint(maxPacket ? 5 : 0), ...(maxPacket ? [Buffer.from([0x27, maxPacket >>> 24, (maxPacket >> 16) & 255, (maxPacket >> 8) & 255, maxPacket & 255])] : [])] : [];
  return packet(TYPE.CONNECT, 0, str('MQTT'), Buffer.from([version, flags]), u16(keepalive), ...props, str(clientId),
    ...(will ? [...(version === 5 ? [varint(0)] : []), str(will.topic), bin(Buffer.from(will.payload))] : []),
    ...(username ? [str(username)] : []), ...(password ? [bin(Buffer.from(password, 'utf8'))] : []));
}

export function publishPacket({ version = 4, topic, payload, qos = 0, retain = false, id = 0 }) {
  return packet(TYPE.PUBLISH, (qos << 1) | (retain ? 1 : 0), str(topic), ...(qos ? [u16(id)] : []), ...(version === 5 ? [varint(0)] : []), Buffer.from(payload));
}

export const subscribePacket = ({ version = 4, id, topics, qos = 1 }) => packet(TYPE.SUBSCRIBE, 2, u16(id), ...(version === 5 ? [varint(0)] : []),
  ...topics.flatMap((t) => [str(t), Buffer.from([qos])]));

/** What a PUBLISH says: { topic, payload, qos, retain, id }. `body` may be cut short: then there is no payload. */
export function parsePublish(flags, body, version, whole = true) {
  const need = (n) => { if (n > body.length) throw new Error('malformed publish'); };
  need(2);
  const len = body.readUInt16BE(0);
  let at = 2 + len;
  need(at);
  const topic = body.toString('utf8', 2, at);
  const qos = (flags >> 1) & 3;
  if (qos === 3) throw new Error('malformed publish');
  let id = 0;
  if (qos) { need(at + 2); id = body.readUInt16BE(at); at += 2; }
  if (!whole) return { topic, qos, retain: Boolean(flags & 1), id, payload: null };
  if (version === 5) {
    const p = readVarint(body, at);
    if (!p) throw new Error('malformed publish');
    at += p.size + p.value;
    need(at);
  }
  return { topic, qos, retain: Boolean(flags & 1), id, payload: body.subarray(at) };
}

/**
 * Bytes from the socket → packets: `onPacket(type, flags, body, whole)`. A packet longer than `max` is never kept in
 * memory: only its first bytes are given (`whole` false), and the rest is skipped as it comes.
 */
export class PacketReader {
  constructor(max, onPacket) {
    this.max = max;
    this.onPacket = onPacket;
    this.buf = Buffer.alloc(0);
    this.skip = 0;
  }
  push(chunk) {
    if (this.skip) {
      const n = Math.min(this.skip, chunk.length);
      this.skip -= n;
      chunk = chunk.subarray(n);
      if (!chunk.length) return;
    }
    this.buf = this.buf.length ? Buffer.concat([this.buf, chunk]) : chunk;
    for (;;) {
      if (this.buf.length < 2) return;
      const len = readVarint(this.buf, 1);
      if (!len) return;
      const head = 1 + len.size;
      const type = this.buf[0] >> 4, flags = this.buf[0] & 15;
      if (len.value > this.max) {
        const have = Math.min(this.buf.length - head, len.value);
        // enough for the longest topic and the packet id
        if (have < Math.min(len.value, 65540) && have < this.max) return;
        const start = this.buf.subarray(head, head + have);
        this.skip = len.value - have;
        this.buf = this.buf.subarray(head + have);
        this.onPacket(type, flags, start, false);
        continue;
      }
      if (this.buf.length < head + len.value) return;
      const body = this.buf.subarray(head, head + len.value);
      this.buf = this.buf.subarray(head + len.value);
      this.onPacket(type, flags, body, true);
    }
  }
}

// ---------------------------------------------------------------- the connection

/** Error code of a refused CONNACK, 3.1.1 (1 to 5) and 5 (128 and up). */
function refusal(code) {
  if (code === 4 || code === 5 || code === 134 || code === 135) return 'auth';
  if (code === 1 || code === 132) return 'version';
  if (code === 2 || code === 133) return 'client_id';
  return 'refused';
}

function socketCode(err) {
  if (/CERT|SELF_SIGNED|UNABLE_TO_VERIFY|ERR_TLS|EPROTO|ERR_SSL/.test(`${err?.code || ''}`)) return 'tls';
  if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN') return 'host';
  return 'unreachable';
}

export const DEFAULTS = Object.freeze({
  keepalive: 60, connectMs: 10_000, pingMs: 15_000, maxPacket: 64 * 1024,
  /** wait before the next try: doubles from `backoffMs` to `backoffMaxMs`; a refused password always waits `authMs` */
  backoffMs: 1000, backoffMaxMs: 120_000, authMs: 60_000,
  /** a connection that lasted this long starts the waits again from the shortest */
  stableMs: 30_000,
  /** bytes waiting to be sent before messages are dropped (a broker that stopped reading) */
  maxQueued: 1024 * 1024,
  /** messages the broker has not confirmed before the connection is given up */
  maxAcks: 10_000,
});

/**
 * Events: 'connect', 'message' (topic, payload, { retain }), 'oversize' (topic), 'offline' (code). Codes: auth, version,
 * client_id, refused, host, unreachable, tls, timeout, protocol, closed, taken (another client with this id).
 */
export class MqttClient extends EventEmitter {
  /** @param {{ host: string, port: number, tls?: boolean, insecureTls?: boolean, version?: 4 | 5, clientId: string, username?: string, password?: string, will?: object, reconnect?: boolean }} opts */
  constructor(opts) {
    super();
    this.o = { version: 4, reconnect: true, ...DEFAULTS, ...opts };
    this.connected = false;
    this.stopped = true;
    this.tries = 0;
    this.nextId = 0;
    this.acks = new Map();
  }

  start() {
    if (!this.stopped) return this;
    this.stopped = false;
    this.open();
    return this;
  }

  open() {
    const { host, port, insecureTls, maxPacket } = this.o;
    const at = { host, port };
    const s = this.o.tls ? tls.connect({ ...at, rejectUnauthorized: !insecureTls, ...(net.isIP(host) ? {} : { servername: host }) }) : net.connect(at);
    this.socket = s;
    this.greeted = false;
    s.setNoDelay(true);
    const mine = (fn) => (...a) => { if (this.socket === s) fn(...a); };
    this.deadline = setTimeout(() => this.drop('timeout'), this.o.connectMs);
    const reader = new PacketReader(maxPacket, mine((type, flags, body, whole) => this.receive(type, flags, body, whole)));
    s.on(this.o.tls ? 'secureConnect' : 'connect', mine(() => s.write(connectPacket(this.o))));
    s.on('data', mine((d) => {
      // the first byte of an answer that is not MQTT (a web server, say) already tells
      if (!this.connected && !this.greeted && d[0] !== TYPE.CONNACK << 4) return this.drop('protocol');
      this.greeted = true;
      try { reader.push(d); } catch { this.drop('protocol'); }
    }));
    s.on('error', mine((err) => this.drop(socketCode(err))));
    s.on('close', mine(() => this.drop('closed')));
  }

  receive(type, flags, body, whole) {
    if (!this.connected) {
      if (type !== TYPE.CONNACK || body.length < 2 || !whole) return this.drop('protocol');
      if (body[1] !== 0) return this.drop(refusal(body[1]));
      clearTimeout(this.deadline);
      this.connected = true;
      this.since = Date.now();
      this.error = null;
      this.keepalive = this.o.version === 5 ? serverKeepalive(body) ?? this.o.keepalive : this.o.keepalive;
      this.startPing();
      return void this.emit('connect');
    }
    if (type === TYPE.PUBLISH) {
      const m = parsePublish(flags, body, this.o.version, whole);
      if (m.qos === 2) return this.drop('protocol'); // never asked for
      if (m.qos === 1) {
        // it sends and does not read: the confirmations would pile up here
        if (this.socket.writableLength > this.o.maxQueued) return this.drop('timeout');
        this.write(packet(TYPE.PUBACK, 0, u16(m.id)));
      }
      if (whole) this.emit('message', m.topic, m.payload, { retain: m.retain });
      else this.emit('oversize', m.topic);
    } else if (type === TYPE.PUBACK || type === TYPE.SUBACK) {
      if (body.length < 2) return this.drop('protocol');
      const id = body.readUInt16BE(0);
      this.acks.get(id)?.(type === TYPE.SUBACK ? body[body.length - 1] : body[2] ?? 0);
      this.acks.delete(id);
    } else if (type === TYPE.PINGRESP) this.pinged = 0;
    else if (type === TYPE.DISCONNECT) this.drop(body[0] === 142 ? 'taken' : body[0] === 135 ? 'auth' : 'closed');
  }

  startPing() {
    this.pinged = 0;
    const every = Math.max(1000, (this.keepalive || 60) * 750);
    this.pinger = setInterval(() => {
      if (this.pinged) return;
      this.pinged = Date.now();
      this.write(packet(TYPE.PINGREQ, 0));
      this.pong = setTimeout(() => { if (this.pinged) this.drop('timeout'); }, this.o.pingMs);
      this.pong.unref?.();
    }, every);
    this.pinger.unref?.();
  }

  write(buf) {
    if (!this.socket || this.socket.destroyed) return false;
    this.socket.write(buf);
    return true;
  }

  id() {
    do this.nextId = (this.nextId % 65535) + 1; while (this.acks.has(this.nextId));
    return this.nextId;
  }

  /** Send a message. False when there is no connection, or the broker is not reading (the message is lost). */
  publish(topic, payload, { qos = 0, retain = false } = {}) {
    if (!this.connected || this.socket.writableLength > this.o.maxQueued) return false;
    if (qos && this.acks.size >= this.o.maxAcks) {
      this.drop('timeout');
      return false;
    }
    const id = qos ? this.id() : 0;
    if (qos) this.acks.set(id, () => {});
    return this.write(publishPacket({ version: this.o.version, topic, payload, qos, retain, id }));
  }

  /** Resolves true when the broker accepted every topic. */
  subscribe(topics) {
    if (!this.connected) return Promise.resolve(false);
    const id = this.id();
    return new Promise((resolve) => {
      this.acks.set(id, (code) => resolve(code < 128));
      this.write(subscribePacket({ version: this.o.version, id, topics }));
    });
  }

  /** The connection is over (`code`): say so and, unless stopped, try again later. */
  drop(code) {
    const s = this.socket;
    if (!s) return;
    this.socket = null;
    clearTimeout(this.deadline);
    clearInterval(this.pinger);
    clearTimeout(this.pong);
    s.on('error', () => {});
    s.destroy();
    for (const done of this.acks.values()) done(255);
    this.acks.clear();
    if (this.connected && Date.now() - this.since >= this.o.stableMs) this.tries = 0;
    this.connected = false;
    this.error = code;
    if (!this.stopped && this.o.reconnect) {
      const wait = code === 'auth' || code === 'taken' ? this.o.authMs : Math.min(this.o.backoffMaxMs, this.o.backoffMs * 2 ** Math.min(this.tries, 20));
      this.tries++;
      // spread: after a power cut every client of the house comes back at once
      this.retry = setTimeout(() => { if (!this.stopped) this.open(); }, wait * (0.8 + Math.random() * 0.4));
      this.retry.unref?.();
    }
    this.emit('offline', code);
  }

  /** Say goodbye (the broker does not send the last will then) and stay away. Resolves when the socket is closed. */
  stop() {
    this.stopped = true;
    clearTimeout(this.retry);
    const s = this.socket;
    if (!s) return Promise.resolve();
    if (!this.connected) { this.drop('closed'); return Promise.resolve(); }
    return new Promise((resolve) => {
      const done = () => { clearTimeout(t); this.drop('closed'); resolve(); };
      const t = setTimeout(done, 1000);
      s.end(packet(TYPE.DISCONNECT, 0), done);
    });
  }
}

/** MQTT 5: the keepalive the broker asks for (property 0x13 of CONNACK), or null. */
function serverKeepalive(body) {
  const LEN = { 0x11: 4, 0x13: 2, 0x21: 2, 0x22: 2, 0x24: 1, 0x25: 1, 0x27: 4, 0x28: 1, 0x29: 1, 0x2a: 1 };
  const total = body.length > 2 ? readVarint(body, 2) : null;
  if (!total) return null;
  let at = 2 + total.size;
  const end = Math.min(body.length, at + total.value);
  while (at < end) {
    const k = body[at++];
    if (k === 0x13) return at + 2 <= end ? body.readUInt16BE(at) : null;
    if (LEN[k]) at += LEN[k];
    else if (k === 0x26) for (let i = 0; i < 2; i++) at += 2 + (at + 2 <= end ? body.readUInt16BE(at) : end);
    else at += 2 + (at + 2 <= end ? body.readUInt16BE(at) : end); // a string or bytes
  }
  return null;
}
