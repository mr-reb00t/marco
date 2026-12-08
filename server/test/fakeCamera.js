// A fake IP camera and go2rtc for the camera tests (#57): still pictures with or without Basic or Digest sign-in, an
// MJPEG stream, go2rtc's /api/frame.jpeg, and the things a camera should never get away with (SVG, a type that lies,
// a picture too large, a redirect to another address). Listens on 127.0.0.1 only; every request is counted.
import http from 'node:http';
import { createHash } from 'node:crypto';
import { FAKE_JPEG } from './fakeHa.js';

export { FAKE_JPEG };
export const FAKE_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 2, 0, 0, 0, 3, 8, 2, 0, 0, 0]);
export const CAM_USER = 'viewer';
export const CAM_PASS = 'cam-secret-pass-42';

const md5 = (s) => createHash('md5').update(s).digest('hex');

export async function fakeCamera() {
  const hits = [];
  const state = { delay: 0, mjpegClients: 0, mjpegOpened: 0, frameMs: 40 };
  const send = (res, type, body) => {
    res.writeHead(200, { 'content-type': type, 'content-length': body.length, 'x-should-not-pass': 'should-not-pass' });
    res.end(body);
  };
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    hits.push({ path: u.pathname, search: u.search, auth: req.headers.authorization || '' });
    if (state.delay) await new Promise((r) => setTimeout(r, state.delay));
    switch (u.pathname) {
      case '/snap.jpg':
        return send(res, 'image/jpeg', FAKE_JPEG);
      case '/snap.png':
        return send(res, 'image/png', FAKE_PNG);
      case '/basic.jpg': {
        const ok = req.headers.authorization === `Basic ${Buffer.from(`${CAM_USER}:${CAM_PASS}`).toString('base64')}`;
        if (!ok) {
          res.writeHead(401, { 'www-authenticate': 'Basic realm="cam"' });
          return res.end();
        }
        return send(res, 'image/jpeg', FAKE_JPEG);
      }
      case '/digest.jpg': {
        const realm = 'IPCam';
        const nonce = 'abc123nonce';
        const h = String(req.headers.authorization || '');
        const f = {};
        for (const m of h.matchAll(/(\w+)=(?:"([^"]*)"|([^,\s]+))/g)) f[m[1]] = m[2] ?? m[3];
        if (h.startsWith('Digest ') && f.username === CAM_USER && f.nonce === nonce) {
          const ha1 = md5(`${CAM_USER}:${realm}:${CAM_PASS}`);
          const ha2 = md5(`GET:${f.uri}`);
          const want = md5(`${ha1}:${nonce}:${f.nc}:${f.cnonce}:${f.qop}:${ha2}`);
          if (want === f.response) return send(res, 'image/jpeg', FAKE_JPEG);
        }
        res.writeHead(401, { 'www-authenticate': `Digest realm="${realm}", qop="auth", nonce="${nonce}", opaque="xyz"` });
        return res.end();
      }
      case '/query.jpg':
        // signs in by query, like Reolink's api.cgi?cmd=Snap&user=&password=
        if (u.searchParams.get('user') !== CAM_USER || u.searchParams.get('password') !== CAM_PASS) {
          res.writeHead(401);
          return res.end();
        }
        return send(res, 'image/jpeg', FAKE_JPEG);
      case '/svg':
        return send(res, 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'));
      case '/lies.jpg':
        return send(res, 'image/jpeg', Buffer.from('<html><script>alert(1)</script></html>'));
      case '/big.jpg':
        return send(res, 'image/jpeg', Buffer.concat([FAKE_JPEG, Buffer.alloc(5 * 1024 * 1024)]));
      case '/redirect-same':
        res.writeHead(302, { location: '/snap.jpg' });
        return res.end();
      case '/redirect-other':
        res.writeHead(302, { location: `http://localhost:${server.address().port}/snap.jpg` });
        return res.end();
      case '/api/frame.jpeg':
        if (u.searchParams.get('src') !== 'door') {
          res.writeHead(404);
          return res.end();
        }
        return send(res, 'image/jpeg', FAKE_JPEG);
      case '/mjpeg': {
        state.mjpegClients++;
        state.mjpegOpened++;
        res.writeHead(200, { 'content-type': 'multipart/x-mixed-replace; boundary=camframe' });
        const part = (type, body) => Buffer.concat([Buffer.from(`--camframe\r\nContent-Type: ${type}\r\nContent-Length: ${body.length}\r\n\r\n`), body, Buffer.from('\r\n')]);
        // a part that is not a picture first: it is dropped
        res.write(part('text/html', Buffer.from('<b>no</b>')));
        const timer = setInterval(() => res.write(part('image/jpeg', FAKE_JPEG)), state.frameMs);
        res.write(part('image/jpeg', FAKE_JPEG));
        res.on('close', () => {
          clearInterval(timer);
          state.mjpegClients--;
        });
        return;
      }
      default:
        res.writeHead(404);
        return res.end();
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    hits,
    state,
    count: (p) => hits.filter((h) => h.path === p).length,
    close: () => new Promise((r) => {
      server.closeAllConnections?.();
      server.close(r);
    }),
  };
}
