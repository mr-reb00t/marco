// Iconos, Calendarios, the change history and the screen editor on a phone, on the real admin in headless Chrome: the
// rules are one row each and still open, search, edit and move by drag and by keyboard; a calendar's row opens by
// itself for an error; going back to a version shows what will change and can be undone; the phone editor has one Undo
// and the list of cards. Skipped without a browser (set CHROME_PATH).
import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import * as store from '../store.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { ensurePassword, hashPassword } from '../auth.js';
import { writeBackup } from '../backups.js';
import { createApp } from '../app.js';
import { getEvents } from '../calendars.js';
import { closeAll } from '../sse.js';
import { runRefresh } from '../refresher.js';
import { _resetDisplays } from '../displays.js';
import { _resetDisplayAccess, displayKeyFor, syncDisplayKeys } from '../displayAccess.js';
import { _setContainerGateway } from '../lib/net.js';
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
const click = (p, sel, text = '') => p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => (x.textContent + ' ' + (x.getAttribute('aria-label') || '')).includes(${JSON.stringify(text)})); if (!b) throw new Error('no ' + ${JSON.stringify(`${sel} ${text}`)}); b.click(); return true; })()`);
const type = (p, sel, v) => p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const emojis = (p) => p.eval(`[...document.querySelectorAll('.rule__emoji')].map((x) => x.textContent)`);

const chrome = findChrome();
describe('admin pages: compact rows, change history and the phone editor', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, web, browser;
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-pages-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.news.feeds = [];
    c.calendar.sources = [
      { id: 'c_a', type: 'ics', name: 'Colegio', url: 'http://127.0.0.1:9/a.ics', color: '#ff0000', emoji: '', kind: 'generic', enabled: true, refreshMin: 60 },
      { id: 'c_b', type: 'ics', name: 'Trabajo', url: 'http://127.0.0.1:9/b.ics', color: '#00ff00', emoji: '', kind: 'generic', enabled: false, refreshMin: 60 },
    ];
    c.screens[0].layout.preset = 'canvas';
    c.screens[0].canvas.items = [
      { id: 'cv_clock001', kind: 'clock.digital', pos: { zone: 'main', x: 0, y: 0, size: 'm' }, props: {} },
      { id: 'cv_agenda01', kind: 'calendar.agenda', pos: { zone: 'main', x: 12, y: 0, size: 'm' }, props: {} },
    ];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    store.initStore(dir);
    _resetDisplays();
    _resetDisplayAccess();
    await ensurePassword();
    const hash = await hashPassword('secret-pass-123');
    store.updateSecrets((s) => { s.passwordHash = hash; s.passwordIsDefault = false; });
    syncDisplayKeys();
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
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
    globalThis.fetch = realFetch;
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  const open = async (route, width, height, ready) => {
    const p = await browser.page(`${web.url}/admin/`, { width, height });
    await p.eval(`(async () => {
      localStorage.setItem('calendar-admin.lang', 'es');
      await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
    })()`);
    await p.eval(`(location.hash = '#/${route}', location.reload(), 1)`).catch(() => undefined);
    await until(p, ready);
    return p;
  };

  test('screens that seem to come from outside: the doorbell and the devices pages say so, and the switch there gives the pictures back', async () => {
    store.updateConfig((c) => { c.homeassistant.enabled = true; });
    _setContainerGateway('127.0.0.1');
    const live = await realFetch(`http://127.0.0.1:${server.address().port}/api/stream?client=tv-hall`, { headers: { 'x-marco-key': displayKeyFor(store.getConfig().screens[0].id) } });
    const NOTICE = `[...document.querySelectorAll('.callout')].find((x) => x.textContent.includes('(127.0.0.1)') && x.querySelector('.toggle-row'))`;
    const shot = async (p, name) => {
      if (process.env.MARCO_SHOT_DIR) fs.writeFileSync(path.join(process.env.MARCO_SHOT_DIR, `${name}.png`), await p.screenshot());
    };
    try {
      for (const [w, h] of [[390, 844], [1440, 900]]) {
        const p = await open('displays', w, h, NOTICE);
        assert.match(await p.eval(`document.querySelector('.disp').textContent`), /Parece de fuera de casa/);
        await shot(p, `outside-displays-${w}`);
        await p.eval(`document.querySelector('.disp').scrollIntoView({ block: 'end' })`);
        await shot(p, `outside-card-${w}`);
        assert.ok(await p.eval(`document.documentElement.scrollWidth <= innerWidth`), `${w}: fits`);
        await p.close();
      }
      const p = await open('doorbell', 1440, 900, NOTICE);
      await shot(p, 'outside-doorbell');
      await p.eval(`${NOTICE}.querySelector('[role=switch], input[type=checkbox]').click()`);
      await click(p, '.savebar button', 'Guardar');
      await until(p, `!(${NOTICE})`);
      assert.equal(store.getConfig().homeassistant.cameraLanOnly, false);
      await p.close();
    } finally {
      _setContainerGateway(undefined);
      await live.body.cancel();
      store.updateConfig((c) => { c.homeassistant.enabled = false; delete c.homeassistant.cameraLanOnly; });
    }
  });

  test('icon rules: one row each, open to edit, search, and moved by keyboard and by drag', async () => {
    const p = await open('icons', 1440, 900, `document.querySelectorAll('.rule').length === 35`);
    assert.ok(await p.eval(`document.documentElement.scrollHeight`) < 2500);
    assert.equal(await p.eval(`document.querySelectorAll('.rule__body').length`), 0);
    assert.match(await p.eval(`document.querySelectorAll('.rule__sum')[4].textContent`), /^🚆tren, estación de tren, .*\+\d+$/);
    // the place select moves a rule with the keyboard, also the 5th to the 1st
    await p.eval(`(() => { const s = document.querySelectorAll('.rule select')[4]; s.value = '0'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    await until(p, `document.querySelector('.rule__emoji').textContent === '🚆'`);
    // drag the first below the second
    await p.eval(`(async () => {
      const tick = () => new Promise((r) => setTimeout(r, 60));
      const [a, b] = document.querySelectorAll('.rule');
      const dt = new DataTransfer();
      a.querySelector('.grip').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
      await tick();
      if (!a.draggable) throw new Error('the grip does not arm the row');
      a.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }));
      await tick();
      b.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await tick();
      b.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
      await tick();
    })()`);
    assert.deepEqual((await emojis(p)).slice(0, 2), ['🎂', '🚆']);
    // search by word (another language too) and by emoji; the word found shows in the row
    await type(p, '.rule-find input', 'Zahnarzt');
    await until(p, `document.querySelectorAll('.rule').length === 1`);
    assert.match(await p.eval(`document.querySelector('.rule__words').textContent`), /^zahnarzt/);
    await type(p, '.rule-find input', '🎹');
    await until(p, `document.querySelectorAll('.rule').length === 1 && document.querySelector('.rule__emoji').textContent === '🎹'`);
    // open it and add a word
    await click(p, '.rule__sum');
    await type(p, '.rule__body .chips input', 'ukelele,');
    await until(p, `[...document.querySelectorAll('.rule__body .chip')].some((c) => c.textContent === 'ukelele')`);
    await click(p, '.savebar button', 'Guardar');
    await until(p, `!document.querySelector('.savebar.is-visible')`);
    const saved = store.getConfig().calendar.iconRules;
    assert.deepEqual(saved.slice(0, 2).map((r) => r.id), ['r_birthday', 'r_train']);
    const music = saved.find((r) => r.id === 'r_music').match;
    assert.equal(music.at(-1), 'ukelele');
    assert.ok(music.includes('klavier'), 'the words of other languages stay');
    // a new rule opens, and without words it says so
    await click(p, 'button', 'Nueva regla');
    await until(p, `document.querySelectorAll('.rule.is-open.is-invalid').length === 1`);
    await p.close();
  });

  test('calendars: closed rows; one that fails, one with a wrong value and a new one open by themselves', async () => {
    await runRefresh();
    const p = await open('calendars', 390, 844, `document.querySelectorAll('.src').length === 2`);
    // the first cannot be read: it says why in words, and is open; the other one is closed
    await until(p, `document.querySelector('.src:nth-child(1) .src__state')?.textContent.includes('No se pudo conectar') && !!document.querySelector('.src:nth-child(1) .src__body')`);
    assert.equal(await p.eval(`document.querySelectorAll('.src__body').length`), 1);
    await click(p, '.src:nth-child(1) .src__toggle');
    await until(p, `document.querySelectorAll('.src__body').length === 0`);
    assert.ok(await p.eval(`document.documentElement.scrollWidth`) <= 390);
    await type(p, '.src:nth-child(2) .src__name', '');
    await until(p, `!!document.querySelector('.src:nth-child(2) .src__body') && !document.querySelector('.src:nth-child(1) .src__body')`);
    // fixed: it stays open while it is being edited
    await type(p, '.src:nth-child(2) .src__name', 'Oficina');
    await wait(200);
    assert.ok(await p.eval(`!!document.querySelector('.src:nth-child(2) .src__body')`));
    // a new one opens too
    await click(p, 'button', 'Añadir URL iCal');
    await until(p, `!!document.querySelector('.src:nth-child(3) .src__addr input')`);
    await p.close();
  });

  test('history: the changes in words, back to a version after a preview, and back again', async () => {
    writeBackup(store.getConfig(), 'save', new Date(Date.now() - 3600_000));
    const next = structuredClone(store.getConfig());
    next.screens[0].name = 'Salita';
    next.screens[0].screen.theme = 'light';
    assert.deepEqual(store.saveConfig(next, { backup: false }).errors, []);
    const p = await open('backups', 1440, 900, `document.querySelector('.hist')?.textContent.includes('Tema: Oscuro')`);
    assert.match(await p.eval(`document.querySelector('.hist').textContent`), /Living room.*Salita/);
    await click(p, '.hist--first button');
    await until(p, `!!document.querySelector('.hist-preview')`);
    assert.match(await p.eval(`document.querySelector('.hist-preview').textContent`), /Tema: Claro → Oscuro/);
    await click(p, '.modal__actions button', 'Cancelar');
    assert.equal(store.getConfig().screens[0].name, 'Salita', 'nothing done before the confirmation');
    // the entry just before the newest is the version to go back to
    const count = await p.eval(`document.querySelectorAll('.hist__back').length`);
    assert.ok(count >= 2);
    await click(p, '.hist__back');
    await until(p, `!!document.querySelector('.hist-preview')`);
    await click(p, '.modal__actions button', 'Volver a esta versión');
    await until(p, `document.querySelector('.hist .badge--soft')?.textContent === 'Vuelta a una versión anterior'`);
    assert.equal(store.getConfig().screens[0].name, 'Living room');
    // undo: the version before it
    await click(p, '.hist__back');
    await until(p, `!!document.querySelector('.hist-preview')`);
    await click(p, '.modal__actions button', 'Volver a esta versión');
    await until(p, `document.querySelectorAll('.hist .badge--soft').length === 2`);
    assert.equal(store.getConfig().screens[0].name, 'Salita');
    await p.close();
  });

  test('the editor on a phone: one Undo and Redo, a readable switch, the orientation in Página, the list of cards', async () => {
    const p = await open('layout', 390, 844, `[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Abrir editor')`);
    await click(p, 'button', 'Abrir editor');
    await until(p, `document.querySelectorAll('.bld-list__card').length === 2`);
    const named = (n) => p.eval(`[...document.querySelectorAll('.modal--full button')].filter((b) => (b.getAttribute('aria-label') || b.textContent).trim() === '${n}').length`);
    assert.deepEqual([await named('Deshacer'), await named('Rehacer')], [1, 1]);
    assert.ok(await p.eval(`[...document.querySelectorAll('.bld-bar button')].every((b) => b.scrollWidth <= b.clientWidth + 1 && b.getBoundingClientRect().right <= innerWidth)`), 'nothing cut in the bar');
    assert.equal(await p.eval(`document.querySelectorAll('.bld-bar select').length`), 0);
    await click(p, '.bld-list__card');
    await until(p, `document.querySelector('.bld-sheet .bld-item')`);
    await click(p, '.bld-sheet button', 'Cerrar');
    await click(p, '.bld-bottom button', 'Página');
    await click(p, '.bld-sheet button', 'Siempre vertical');
    await until(p, `!!document.querySelector('.bld-screen.is-portrait') && !document.querySelector('.bld-bar .seg')`);
    await click(p, '.bld-bottom button', 'Deshacer');
    await until(p, `!!document.querySelector('.bld-bar .seg')`);
    await p.close();
  });

  test('Status and the calendar\'s row say when only a part of it shows; an export without secrets says what is in it', async () => {
    const feed = http.createServer((req, res) => res.end('BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:a\r\nDTSTART:20270101T100000Z\r\nRRULE:FREQ=MINUTELY\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n'));
    await new Promise((r) => feed.listen(0, '127.0.0.1', r));
    try {
      store.updateConfig((c) => { c.calendar.sources.push({ id: 'c_big', type: 'ics', name: 'Enorme', url: `http://127.0.0.1:${feed.address().port}/x.ics`, color: '#0000ff', emoji: '', kind: 'generic', enabled: true, refreshMin: 60 }); });
      await getEvents({ from: '2027-01-01', to: '2027-01-02' });
      const part = 'se muestra una parte';
      let p = await open('status', 1440, 900, `[...document.querySelectorAll('tr')].some((r) => r.textContent.includes('Enorme') && r.textContent.includes('${part}'))`);
      assert.equal(await p.eval(`[...document.querySelectorAll('tr')].filter((r) => r.textContent.includes('${part}')).length`), 1);
      await p.close();
      p = await open('calendars', 1440, 900, `[...document.querySelectorAll('.src')].some((r) => r.querySelector('.src__name').value === 'Enorme')`);
      await p.eval(`(() => { const r = [...document.querySelectorAll('.src')].find((x) => x.querySelector('.src__name').value === 'Enorme'); if (!r.classList.contains('is-open')) r.querySelector('.src__toggle').click(); })()`);
      await until(p, `[...document.querySelectorAll('.src__body')].some((b) => b.textContent.includes('${part}'))`);
      await p.close();
      p = await open('backups', 1440, 900, `document.querySelector('#bk-export')`);
      const says = `document.querySelector('#bk-export').textContent.includes('Contiene las direcciones de tus calendarios')`;
      assert.equal(await p.eval(says), true);
      await p.eval(`(document.querySelector('#bk-export [role=switch], #bk-export input[type=checkbox]').click(), 1)`);
      await until(p, `!${says}`);
      await p.close();
    } finally {
      feed.closeAllConnections();
      await new Promise((r) => feed.close(r));
    }
  });
});
