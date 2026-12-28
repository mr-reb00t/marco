// "De la comunidad" in the template picker, on the real admin in headless Chrome: nothing is asked of marcohome.app until
// that part is opened, the filters, a design for a later Marco cannot be used, and using one goes through the import
// (it asks first, marks what to choose again, and Undo brings the screen back). Skipped without a browser.
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { canvasFromTemplate, exportCanvasFile } from '../core/canvasCore.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { createApp } from '../app.js';
import { createDesigns } from '../designs.js';
import { closeAll } from '../sse.js';
import { HttpError } from '../lib/http.js';
import { _resetDisplays } from '../displays.js';
import { _resetDisplayAccess, syncDisplayKeys } from '../displayAccess.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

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
const click = (p, sel, text = '') => p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => (x.textContent + ' ' + (x.getAttribute('aria-label') || '')).includes(${JSON.stringify(text)})); if (!b) throw new Error('no ' + ${JSON.stringify(`${sel} ${text}`)}); b.click(); return true; })()`);
const names = (p) => p.eval(`[...document.querySelectorAll('.bld-com__item h5')].map((x) => x.textContent)`);
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAJCAIAAAC0SDtlAAAAF0lEQVR42mOMymtiIAUwMZAIRjXQRAMARxYBXP/o5IYAAAAASUVORK5CYII=', 'base64');

const entry = (slug, es, o = {}) => ({
  slug, name: { en: slug, es }, description: { en: 'A screen.' }, author: { name: 'Marco' }, orientation: 'landscape', needs: [], minVersion: '0.70.0', preview: { width: 800, height: 450 }, ...o,
});
const panel = exportCanvasFile(canvasFromTemplate('homePanel'), { theme: 'light' });
for (const it of panel.canvas.items) if (it.kind.startsWith('ha.')) panel.picks[it.id] = ['entities'];
const pages = {
  'index.json': {
    format: 'marco-designs', version: 1,
    designs: [entry('panel', 'Panel', { needs: ['home-assistant'] }), entry('hall', 'Pasillo', { orientation: 'portrait' }), entry('later', 'Futuro', { minVersion: '9.0.0' })],
  },
  'panel.json': panel,
};

const chrome = findChrome();
describe('template picker: community designs', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser;
  let offline = true;
  const asked = [];
  const get = async (url) => {
    const p = url.split('/designs/')[1];
    asked.push(p);
    if (offline) throw new HttpError('Host not found', 0);
    return { status: 200, headers: {}, buffer: p.endsWith('.webp') ? PNG : Buffer.from(JSON.stringify(pages[p])) };
  };
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-designs-ui-'));
    const c = defaultConfig();
    c.news.feeds = [];
    c.calendar.sources = [];
    c.homeassistant = { ...c.homeassistant, enabled: true, url: 'http://127.0.0.1:9' };
    c.screens[0].layout.preset = 'canvas';
    c.screens[0].canvas.items = [{ id: 'cv_clock001', kind: 'clock.digital', pos: { zone: 'main', x: 0, y: 0, size: 'm' }, props: {} }];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    store.initStore(dir);
    _resetDisplays();
    _resetDisplayAccess();
    await ensurePassword();
    const hash = await hashPassword('secret-pass-123');
    store.updateSecrets((s) => { s.passwordHash = hash; s.passwordIsDefault = false; });
    syncDisplayKeys();
    const app = createApp({ version: '0.70.0', dist: path.join(dir, 'no-dist'), designs: createDesigns({ version: '0.70.0', get }) });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    web = await startWeb({ api: `http://127.0.0.1:${server.address().port}` });
    browser = await launchChrome(chrome);
  });
  after(async () => {
    await browser?.close();
    await web?.close();
    closeAll();
    server?.closeAllConnections?.();
    if (server) await new Promise((r) => server.close(r));
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('asked for only when opened, filtered, imported with its marks, and undone', async () => {
    const p = await browser.page(`${web.url}/admin/`, { width: 1440, height: 900 });
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'es');
      await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
    })()`);
    await p.eval(`(location.hash = '#/layout', location.reload(), 1)`).catch(() => undefined);
    await until(p, `[...document.querySelectorAll('main button')].some((b) => b.textContent.includes('Abrir editor'))`);
    await click(p, 'main button', 'Abrir editor');
    await until(p, `document.querySelectorAll('.bld-it').length === 1`);
    await click(p, '.bld button', 'plantilla');
    await until(p, `document.querySelectorAll('.bld-tpl').length > 5`);
    assert.deepEqual(asked, [], 'nothing before that part is opened');

    await click(p, '.bld-tpls__parts button', 'De la comunidad');
    await until(p, `document.querySelector('.bld-com .callout')?.textContent.includes('No se ha podido conectar con marcohome.app')`);
    offline = false;
    await click(p, '.bld-com button', 'Reintentar');
    await until(p, `document.querySelectorAll('.bld-com__item').length === 3`);
    assert.deepEqual(await names(p), ['Panel', 'Futuro', 'Pasillo'], 'the ones that fit the screen first');
    assert.match(await p.eval(`document.querySelectorAll('.bld-com__item')[1].textContent`), /Necesita Marco 9\.0\.0/);
    assert.equal(await p.eval(`document.querySelectorAll('.bld-com__item')[1].querySelectorAll('button').length`), 0);
    await click(p, '.bld-com .toggle');
    assert.deepEqual(await names(p), ['Futuro', 'Pasillo']);
    await click(p, '.bld-com .toggle');
    await click(p, '.bld-com .seg button', 'Vertical');
    assert.deepEqual(await names(p), ['Pasillo']);
    await click(p, '.bld-com .seg button', 'Todos');

    await click(p, '.bld-com__item button', 'Usar este');
    await until(p, `[...document.querySelectorAll('[role=alertdialog] h3')].some((h) => h.textContent.includes('¿Importar esta pantalla?'))`);
    await click(p, '[role=alertdialog] .modal__actions button', 'Importar');
    await until(p, `document.querySelectorAll('.bld-it').length === ${panel.canvas.items.length} && !document.querySelector('.bld-tpls')`);
    await until(p, `document.querySelector('.bld').textContent.includes('Elige las entidades')`);
    await click(p, '.modal--full button', 'Deshacer');
    await until(p, `document.querySelectorAll('.bld-it').length === 1`);
    assert.equal(store.getConfig().screens[0].canvas.items.length, 1, 'nothing is saved by looking');
    await p.close();
  });
});
