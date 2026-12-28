// "Conectar desde Home Assistant" on the API page (web/admin/sections/ApiValues.tsx, #64) in headless Chrome, on the real
// app behind the Vite dev server: the card says it only writes YAML, a row without an entity says it is left out and
// the YAML says it is an example, the rows survive a reload, and a leftover received value is marked. Skipped without
// a browser (set CHROME_PATH). MARCO_SHOT_DIR saves screenshots.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { closeAll } from '../sse.js';
import { _resetDisplays, setServerVersion } from '../displays.js';
import { _resetPoll } from '../pollHub.js';
import { _resetDisplayAccess } from '../displayAccess.js';
import { _resetPrivacy } from '../privacy.js';
import { _resetValues } from '../values.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function until(p, expr, ms = 15000) {
  const end = Date.now() + ms * PATIENCE;
  for (;;) {
    const v = await p.eval(expr).catch((e) => {
      if (/navigated|closed|context|destroyed/i.test(String(e?.message))) return null;
      throw e;
    });
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${expr}`);
    await wait(100);
  }
}

async function shot(p, name) {
  const dir = process.env.MARCO_SHOT_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await wait(300);
  const r = await p.eval(`(() => { const b = document.querySelector('#api-values').getBoundingClientRect(); return { x: b.x, y: b.y + scrollY, w: b.width, h: b.height }; })()`);
  const params = { format: 'png', captureBeyondViewport: true, clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 1 } };
  fs.writeFileSync(path.join(dir, `${name}.png`), Buffer.from((await p.send('Page.captureScreenshot', params)).data, 'base64'));
}

/** Type `v` into the `n`th input of the card's rows (key, entity, unit per row: 0, 1, 2, then 3, 4, 5…). */
const type = (p, n, v) => p.eval(`(() => { const i = document.querySelectorAll('#api-values .api-values__row input')[${n}]; i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const inputs = (p) => p.eval(`[...document.querySelectorAll('#api-values .api-values__row input')].map((i) => i.value)`);
const yaml = (p) => p.eval(`document.querySelector('#api-values pre')?.textContent ?? ''`);

const chrome = findChrome();
describe('admin API page: Connect from Home Assistant in a browser', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, base, web, browser;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-values-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    // a value the example YAML sent two days ago, and one sent a minute ago
    const now = Date.now();
    fs.writeFileSync(path.join(dir, 'values.json'), JSON.stringify({ values: { 'solar.today': { value: 3.2, unit: 'kWh', at: now - 2 * 86400000 }, 'pool.temp': { value: 24.5, unit: '°C', at: now - 60000 } } }));
    store.initStore(dir);
    _resetValues();
    _resetDisplays();
    _resetPoll();
    _resetDisplayAccess();
    _resetPrivacy();
    setServerVersion('test');
    await ensurePassword();
    const hash = await hashPassword('secret-pass-123');
    store.updateSecrets((s) => { s.passwordHash = hash; s.passwordIsDefault = false; });
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    web = await startWeb({ api: base });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    globalThis.fetch = realFetch;
    _resetPrivacy();
    _resetValues();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('says it only writes YAML; a row without an entity is left out; the rows survive a reload; leftovers are marked', async () => {
    const p = await browser.page(`${web.url}/admin/#/api`, { width: 1280, height: 900 });
    try {
      await p.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'en');
        localStorage.setItem('marco-welcome-dismissed', '1');
        await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        window.__before = 1;
        location.reload();
      })()`).catch(() => {});
      await until(p, `!window.__before && document.querySelector('#api-values .api-values__row')`);
      const text = await p.eval(`document.querySelector('#api-values').textContent`);
      assert.match(text, /This only writes the YAML you paste in Home Assistant: there is nothing to save in Marco/);
      // the first visit: the example key with no entity, so the YAML is the example and says so
      assert.deepEqual(await inputs(p), ['solar.today', '', '']);
      assert.match(await p.eval(`document.querySelector('#api-values .api-values__problem').textContent`), /The entity is missing\. This row is left out of the YAML\./);
      assert.match(await yaml(p), /^# EXAMPLE: fill in a key and an entity above\./);
      await shot(p, 'values-example');
      // the owner's own key and entity (pasted in capitals): complete, so no note and no example line
      await type(p, 0, 'pool.temp');
      await type(p, 1, ' Sensor.Pool_Temperature ');
      await until(p, `!document.querySelector('#api-values .api-values__problem')`);
      assert.deepEqual(await inputs(p), ['pool.temp', 'sensor.pool_temperature', '']);
      let y = await yaml(p);
      assert.doesNotMatch(y, /EXAMPLE|solar/);
      assert.match(y, /\{"key": "pool\.temp", "value": \{\{ states\("sensor\.pool_temperature"\) \| float\(0\) \}\}\}/);
      // a second row with a key and a wrong entity: left out, and it says why
      await p.eval(`[...document.querySelectorAll('#api-values .link-btn')].find((b) => b.textContent === 'Add key').click()`);
      await until(p, `document.querySelectorAll('#api-values .api-values__row').length === 2`);
      await type(p, 3, 'grid.power');
      await type(p, 4, 'grid power');
      await until(p, `document.querySelector('#api-values .api-values__problem')?.textContent.includes('sensor.name')`);
      assert.doesNotMatch(await yaml(p), /grid/);
      // "Values received": solar.today is two days old and not in the rows; pool.temp is fresh and in them
      await until(p, `document.querySelector('#api-values tr[data-key="solar.today"]')`);
      assert.equal(await p.eval(`document.querySelector('#api-values tr[data-key="solar.today"] .tag')?.textContent`), 'Old');
      assert.equal(await p.eval(`document.querySelector('#api-values tr[data-key="pool.temp"] .tag')`), null);
      assert.match(await p.eval(`document.querySelector('#api-values').textContent`), /A value stays here until you delete it/);
      await shot(p, 'values-card');
      assert.equal(await p.eval(`Object.keys(localStorage).filter((k) => k.startsWith('marco.valuesRows.')).join()`), 'marco.valuesRows.local', 'self-hosted: one entry, whatever the address or language');
      // a unit with { } % # would go into the Jinja payload: the row says so and is left out
      await type(p, 2, '{{x}}');
      await until(p, `document.querySelector('#api-values .api-values__problem')?.textContent.includes('The unit cannot contain')`);
      assert.doesNotMatch(await yaml(p), /pool\.temp/);
      await type(p, 2, '°C');
      await until(p, `/"unit": "°C"/.test(document.querySelector('#api-values pre').textContent)`);
      // a reload keeps the rows (this browser, this server)
      await p.eval(`window.__before = 1; location.reload()`).catch(() => {});
      await until(p, `!window.__before && document.querySelectorAll('#api-values .api-values__row').length === 2`);
      assert.deepEqual(await inputs(p), ['pool.temp', 'sensor.pool_temperature', '°C', 'grid.power', 'grid power', '']);
      y = await yaml(p);
      assert.match(y, /pool\.temp/);
      assert.doesNotMatch(y, /EXAMPLE/);
      // Reset goes back to the keys the screens use (none here: the example key)
      await p.eval(`[...document.querySelectorAll('#api-values .link-btn')].find((b) => b.textContent === 'Reset').click()`);
      await until(p, `document.querySelectorAll('#api-values .api-values__row').length === 1`);
      assert.deepEqual(await inputs(p), ['solar.today', '', '']);
      assert.equal(await p.eval(`Object.keys(localStorage).filter((k) => k.startsWith('marco.valuesRows.')).length`), 0);
      // sign-out forgets the rows, as it does the builder drafts
      await type(p, 1, 'sensor.solar_energy_today');
      await until(p, `!!localStorage.getItem('marco.valuesRows.local')`);
      await p.eval(`document.querySelector('.avatar-btn').click()`);
      await until(p, `[...document.querySelectorAll('.menu__item--danger')].some((b) => b.textContent.includes('Sign out'))`);
      await p.eval(`[...document.querySelectorAll('.menu__item--danger')].find((b) => b.textContent.includes('Sign out')).click()`).catch(() => {});
      await until(p, `(() => { try { return !Object.keys(localStorage).some((k) => k.startsWith('marco.valuesRows.')); } catch { return false; } })()`);
      const errors = p.errors().filter((e) => !/favicon|Failed to load resource/.test(JSON.stringify(e.params)));
      assert.deepEqual(errors, []);
    } finally {
      await p.close();
    }
  });
});
