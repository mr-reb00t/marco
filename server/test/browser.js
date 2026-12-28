// Headless Chrome for tests and scripts, with no dependency: the DevTools protocol over Node's global WebSocket, and
// the display served by Vite (dev mode, no API: pages open with ?demo=1). `findChrome()` returns null when no browser
// is installed, this Node has no WebSocket or MARCO_SKIP_BROWSER=1 is set (the release workflow), and the tests that
// need one are skipped then.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

// a small grey 16:9 PNG, the photo every image off this machine gets in tests
const OFFLINE_PHOTO = 'iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAF0lEQVR42mOMymtiIAUwMZAIRjXQRAMARxYBXP/o5IYAAAAASUVORK5CYII=';

const CANDIDATES = [
  process.env.CHROME_PATH,
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean);

/** What the waits of the browser tests are multiplied by: the machines that run them for GitHub are shared and slow. */
export const PATIENCE = process.env.CI ? 3 : 1;

/** Path of a Chrome or Chromium binary, or null. */
export function findChrome() {
  if (process.env.MARCO_SKIP_BROWSER === '1' || typeof WebSocket === 'undefined') return null;
  return CANDIDATES.find((p) => {
    try {
      fs.accessSync(p, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }) ?? null;
}

/** Vite dev server for web/ on a free port of 127.0.0.1. Returns { url, close }. */
export async function startWeb({ api = '' } = {}) {
  const { createServer } = await import('vite');
  // `api`: a running Marco server (http://127.0.0.1:port) that /api and /media go to, for a display on real data
  const proxy = api ? { '/api': { target: api }, '/media': { target: api } } : undefined;
  const server = await createServer({
    configFile: false,
    root: path.join(root, 'web'),
    logLevel: 'error',
    // (fs: the fonts, also when node_modules is a link to another folder)
    server: { fs: { strict: false }, host: '127.0.0.1', port: 0, strictPort: false, hmr: false, ws: false, watch: null, proxy },
    optimizeDeps: { noDiscovery: true, include: [] },
    define: { __APP_VERSION__: '"test"', __APP_BUILD__: '"test"', __APP_NOTES__: '""' },
  });
  await server.listen();
  const addr = server.httpServer.address();
  return { url: `http://127.0.0.1:${addr.port}`, close: () => server.close() };
}

/**
 * Launch headless Chrome. Returns { page(url, opts), close }. `page()` opens a tab of `opts.width`×`opts.height`,
 * waits for the load event, and gives { eval(expr), close }. `gl`: WebGL on (drawn in software by SwiftShader, so a
 * test can see the WebGL layers); `online`: pages may reach the internet (scripts that take screenshots with real
 * photos; the tests stay offline); `args`: more command line switches.
 */
export async function launchChrome(bin = findChrome(), { gl = false, online = false, args = [] } = {}) {
  if (!bin) throw new Error('no chrome');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-chrome-'));
  const gpu = gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : ['--disable-gpu'];
  const proc = spawn(bin, [
    '--headless=new', '--no-sandbox', ...gpu, '--no-first-run', '--no-default-browser-check', '--mute-audio',
    // videos may start with sound (still silent, --mute-audio): the tests of the video player see what the settings ask
    '--autoplay-policy=no-user-gesture-required',
    // two pages of a test may talk over WebRTC: their address as it is, not a .local name nothing here resolves
    '--disable-features=WebRtcHideLocalIpsWithMdns',
    '--hide-scrollbars', '--force-device-scale-factor=1', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    // only this machine: nothing reaches the internet (pages see the offline photo below instead of picsum.photos)
    ...(online ? [] : ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost']), ...args, 'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
  // a test that forgets to close its browser (or a run ended by --test-force-exit) never leaves Chrome behind: it
  // goes with this process, by its own PID
  const reap = () => {
    if (proc.exitCode === null && proc.signalCode === null) try { proc.kill('SIGKILL'); } catch { /* gone */ }
  };
  process.once('exit', reap);
  proc.once('exit', () => process.off('exit', reap));
  const wsUrl = await new Promise((resolve, reject) => {
    let buf = '';
    const t = setTimeout(() => reject(new Error('chrome did not start')), 20000);
    proc.stderr.on('data', (d) => {
      buf += d;
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
      if (m) {
        clearTimeout(t);
        resolve(m[1]);
      }
    });
    proc.on('exit', () => reject(new Error('chrome exited')));
  });
  const http = wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '');

  async function page(url, { width = 1920, height = 1080 } = {}) {
    const r = await fetch(`${http}/json/new?about:blank`, { method: 'PUT' });
    const target = await r.json();
    const ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((res, rej) => {
      ws.onopen = res;
      ws.onerror = rej;
    });
    let seq = 0;
    const waiting = new Map();
    const events = [];
    ws.onmessage = (m) => {
      const msg = JSON.parse(m.data);
      if (msg.id && waiting.has(msg.id)) {
        const { res, rej } = waiting.get(msg.id);
        waiting.delete(msg.id);
        if (msg.error) rej(new Error(msg.error.message));
        else res(msg.result);
      } else if (msg.method === 'Fetch.requestPaused' && !online) {
        offline(msg.params);
      } else if (msg.method) {
        events.push(msg);
        for (const w of [...listeners]) w(msg);
      }
    };
    const listeners = new Set();
    // `sessionId`: a frame of its own process (an out-of-process iframe), reached through Target.setAutoAttach
    const send = (method, params = {}, sessionId = undefined) => new Promise((res, rej) => {
      const id = ++seq;
      waiting.set(id, { res, rej });
      ws.send(JSON.stringify(sessionId ? { id, method, params, sessionId } : { id, method, params }));
    });
    const once = (method, ms = 20000) => new Promise((res, rej) => {
      const t = setTimeout(() => {
        listeners.delete(fn);
        rej(new Error(`timeout waiting for ${method}`));
      }, ms);
      const fn = (msg) => {
        if (msg.method !== method) return;
        clearTimeout(t);
        listeners.delete(fn);
        res(msg.params);
      };
      listeners.add(fn);
    });
    // a request off this machine: an image gets the offline photo (so a photo card loads and shows its text the same
    // with or without internet), anything else fails at once
    const offline = ({ requestId, resourceType, request }) => {
      const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(request.url);
      const done = local ? send('Fetch.continueRequest', { requestId }) : resourceType === 'Image'
        ? send('Fetch.fulfillRequest', { requestId, responseCode: 200, body: OFFLINE_PHOTO, responseHeaders: [
          { name: 'Content-Type', value: 'image/png' }, { name: 'Access-Control-Allow-Origin', value: '*' }] })
        : send('Fetch.failRequest', { requestId, errorReason: 'InternetDisconnected' });
      done.catch(() => undefined);
    };
    if (!online) await send('Fetch.enable', { patterns: [{ urlPattern: 'http*://*' }] });
    await send('Page.enable');
    await send('Runtime.enable');
    // the browser keeps 250 requests per page by default, fewer than the modules of the dev server: tests that look for
    // one with getEntriesByType('resource') would miss it
    await send('Page.addScriptToEvaluateOnNewDocument', { source: 'performance.setResourceTimingBufferSize(5000)' });
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    // a slow device (or a busy CI runner): MARCO_TEST_CPU_THROTTLE=6 runs every page 6 times slower
    const throttle = Number(process.env.MARCO_TEST_CPU_THROTTLE);
    if (throttle > 1) await send('Emulation.setCPUThrottlingRate', { rate: throttle });
    const loaded = once('Page.loadEventFired');
    await send('Page.navigate', { url });
    await loaded;
    const evaluate = async (expression) => {
      const out = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (out.exceptionDetails) throw new Error(out.exceptionDetails.exception?.description || out.exceptionDetails.text);
      return out.result.value;
    };
    return {
      eval: evaluate,
      send,
      events,
      /** Call `fn` with every event from now on (also those of attached frames, with their sessionId). */
      on: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      /** Errors logged by the page (console.error and uncaught exceptions). */
      errors: () => events.filter((e) => e.method === 'Runtime.exceptionThrown' || (e.method === 'Runtime.consoleAPICalled' && e.params.type === 'error')),
      screenshot: async () => Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'),
      close: async () => {
        ws.close();
        await fetch(`${http}/json/close/${target.id}`).catch(() => undefined);
      },
    };
  }

  return {
    page,
    close: async () => {
      // the process only: stopped by its own PID
      const exited = () => new Promise((r) => {
        if (proc.exitCode !== null || proc.signalCode !== null) return r(true);
        proc.once('exit', () => r(true));
        setTimeout(() => r(false), 3000);
      });
      proc.kill('SIGTERM');
      // Chrome that does not stop in time is killed, so no process keeps the test run alive
      if (!(await exited())) {
        proc.kill('SIGKILL');
        await exited();
      }
      // its helpers can still be writing the profile for a moment: retry, and never fail a test over a temp folder
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
      } catch { /* left for the OS to clean */ }
    },
  };
}

/**
 * Page code: waits until the cards of a Custom screen are drawn (a busy machine needs seconds; 20 at most, then what is
 * missing is the test's to say), its fonts are in, and `ms` more for what moves.
 */
export const drawn = (ms) => `(async () => {
  for (let i = 0; i < 200 && !document.querySelector('.cv-item .cv-card'); i++) await new Promise((r) => setTimeout(r, 100));
  await document.fonts.ready;
  await new Promise((r) => setTimeout(r, ${ms}));
  return !!document.querySelector('.cv-item .cv-card');
})()`;

/** A page of a Custom screen with its cards drawn. One that drew none in its 20 seconds is opened once more. */
export async function drawnPage(browser, url, size, ms) {
  const p = await browser.page(url, size);
  if (await p.eval(drawn(ms))) return p;
  await p.close();
  const again = await browser.page(url, size);
  await again.eval(drawn(ms));
  return again;
}
