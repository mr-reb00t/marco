// A Marco server on a temporary folder next to a fake Home Assistant (fakeHa.js), for the tests of the Home Assistant
// calendars and lists, the integration's endpoints and the app (ingress).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { hashPassword, ensurePassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetActivityThrottle } from '../activity.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetTodo } from '../microsoftTodo.js';
import { _resetHaLists } from '../haLists.js';
import { _resetTokenState } from '../tokens.js';
import { _resetShowing } from '../showing.js';
import { invalidateEntityCache } from '../homeassistant.js';
import { startHomeAssistantLive, stopHomeAssistantLive } from '../haService.js';
import { fakeHa } from './fakeHa.js';

export const PASSWORD = 'secret-pass-123';
export const until = async (fn, what = 'the condition', ms = 5000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
};

/**
 * Run `fn({ call, login, ha, dir, app, base })`. `opts`: ha (fakeHa options), mut(config), live (start the mirror),
 * password (false: a fresh install), secrets (merged), dist (a built frontend; else two empty pages).
 */
export async function withHaServer(fn, { ha: haOpts = {}, mut = () => {}, live = false, password = true, secrets = {}, dist: built = '' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-halink-'));
  const ha = await fakeHa(haOpts);
  const c = defaultConfig();
  c.calendar.sources = [];
  c.news.feeds = [];
  c.security.displayAccess = 'open';
  c.datetime.timezone = 'Europe/Madrid';
  c.homeassistant.enabled = true;
  c.homeassistant.url = ha.url;
  mut(c);
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(c));
  fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({
    ...(password ? { passwordHash: await hashPassword(PASSWORD), passwordIsDefault: false } : {}),
    homeassistant: { token: ha.token, url: ha.url }, ...secrets,
  }));
  const dist = path.join(dir, 'dist');
  fs.mkdirSync(path.join(dist, 'admin'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><html lang="en"><head><script type="module" src="/assets/display.js"></script></head><body>display</body></html>');
  fs.writeFileSync(path.join(dist, 'admin', 'index.html'), '<!doctype html><html lang="es"><head><link rel="icon" href="/favicon.svg" /><script type="module" src="/assets/admin.js"></script></head><body>admin</body></html>');
  store.initStore(dir);
  _resetDisplays();
  _resetActivityThrottle();
  _resetPrivacy();
  _resetTodo();
  _resetHaLists();
  _resetTokenState();
  _resetShowing();
  invalidateEntityCache();
  setServerVersion('0.70.0');
  await ensurePassword();
  if (live) startHomeAssistantLive({ timing: { backoffMin: 40, backoffMax: 80, coalesceMs: 5 } });
  const app = createApp({ version: '0.70.0', dist: built || dist });
  const server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, url, { body, headers = {}, cookie = '' } = {}) => {
    const r = await fetch((url.startsWith('http') ? '' : base) + url, {
      method, redirect: 'manual',
      headers: { ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: r.status, json, text, headers: r.headers, setCookie: r.headers.getSetCookie?.() || [] };
  };
  const login = async () => {
    const r = await call('POST', '/api/auth/login', { body: { password: PASSWORD } });
    assert.equal(r.status, 200, r.text);
    return r.setCookie.map((x) => x.split(';')[0]).join('; ');
  };
  try {
    await fn({ call, login, ha, dir, app, base });
  } finally {
    if (live) stopHomeAssistantLive();
    _resetTodo();
    _resetHaLists();
    closeAll();
    server.closeAllConnections?.();
    await new Promise((r) => server.close(r));
    await ha.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
