// Pocket money (#82) in headless Chrome, on the real app behind the Vite dev server: the Paga tab of Familia is off until
// it is turned on and saved, an amount takes a comma or a point, the balances change at once, paying more than there is
// asks first, a kid asks from their own page and a grown-up approves, the family page shows the balances. Skipped without
// a browser (set CHROME_PATH).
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
import { _resetFamily, adjustPoints, adminFamilyState } from '../family.js';
import { _resetFamilyAccess } from '../familyAccess.js';
import { PATIENCE, findChrome, launchChrome, startWeb } from './browser.js';

const realFetch = globalThis.fetch;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** Poll `expr` in the page until it is truthy (or fail after `ms`). */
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

/** Click the first `sel` whose text contains `text`. */
const click = (p, sel, text) => p.eval(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => x.textContent.includes(${JSON.stringify(text)})); if (!b) throw new Error('no ' + ${JSON.stringify(text)}); b.click(); return true; })()`);
const type = (p, sel, v) => p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); i.value = ${JSON.stringify(v)}; i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
/** The switch of the row with this label. */
const flip = (p, label) => p.eval(`(() => { const r = [...document.querySelectorAll('#fam-money .toggle-row')].find((x) => x.textContent.includes(${JSON.stringify(label)})); if (!r) throw new Error('no ' + ${JSON.stringify(label)}); r.querySelector('[role=switch]').click(); return true; })()`);
const balance = (p, i = 0) => p.eval(`document.querySelectorAll('.fam-money__balance')[${i}]?.textContent`);

const chrome = findChrome();
describe('pocket money in a browser: the Paga tab, the kid’s page and the family page', { skip: !chrome && 'no Chrome' }, () => {
  let dir, server, base, web, browser, cookie;
  const call = async (method, url, body) => {
    const r = await realFetch(base + url, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json().catch(() => null) };
  };
  before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-money-ui-'));
    globalThis.fetch = (url, opts) => (/^https?:\/\/127\.0\.0\.1[:/]/.test(String(url)) ? realFetch(url, opts) : Promise.reject(new Error('offline test')));
    const c = defaultConfig();
    c.calendar.sources = [];
    c.news.feeds = [];
    c.datetime.timezone = 'Europe/Madrid';
    c.screens[0].screen.language = 'en';
    c.family.enabled = true;
    c.family.members = [
      { id: 'm_lucia', name: 'Lucía', color: '#ff6f91', avatar: '🦄', kid: true, calendarId: null },
      { id: 'm_pablo', name: 'Pablo', color: '#4ea8de', avatar: '🦖', kid: true, calendarId: null },
    ];
    fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(validateConfig(c).value));
    fs.writeFileSync(path.join(dir, 'secrets.json'), JSON.stringify({ passwordHash: await hashPassword('secret-pass-123'), passwordIsDefault: false }));
    store.initStore(dir);
    for (const reset of [_resetDisplays, _resetPoll, _resetDisplayAccess, _resetPrivacy, _resetFamily, _resetFamilyAccess]) reset();
    setServerVersion('test');
    await ensurePassword();
    adjustPoints({ memberId: 'm_lucia', delta: 25, note: 'start' });
    const app = createApp({ version: 'test', dist: path.join(dir, 'no-dist') });
    server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
    base = `http://127.0.0.1:${server.address().port}`;
    const login = await realFetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
    cookie = login.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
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
    for (const reset of [_resetPrivacy, _resetFamily, _resetFamilyAccess]) reset();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  test('off until saved, then balances, payouts, an advance, a request approved and an undo', async () => {
    const p = await browser.page(`${web.url}/admin/`, { width: 390, height: 844 });
    let phone;
    let page;
    try {
      await p.eval(`(async () => {
        localStorage.setItem('calendar-admin.lang', 'en');
        localStorage.setItem('marco-admin.welcome-done:admin', '1');
        await fetch('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: 'secret-pass-123' }) });
        history.replaceState(null, '', '/admin/#/family/fam-money');
        window.__before = 1;
        location.reload();
      })()`).catch(() => {});
      await until(p, `!window.__before && document.querySelector('#fam-money')`);
      assert.equal(await p.eval(`document.querySelector('.fam-tabs .is-active').textContent.trim()`), 'Pocket money');
      assert.equal(await p.eval(`document.querySelectorAll('#fam-money .card').length`), 1, 'off: only the switch');
      // on and off again without saving leaves nothing to save
      await flip(p, 'Keep track');
      await until(p, `document.querySelector('.savebar.is-visible')`);
      await flip(p, 'Keep track');
      await until(p, `!document.querySelector('.savebar.is-visible')`);

      await flip(p, 'Keep track');
      await until(p, `document.querySelector('.fam-money__kid')`);
      assert.equal(await p.eval(`document.querySelector('.fam-money__balance')`), null, 'no balance before it is saved');
      await click(p, '.fam-money__kid [role=radio]', 'Every month');
      await until(p, `document.querySelector('.fam-money__when')`);
      await type(p, '.fam-money__when input', '2,5');
      // (an allowance is added at once on its own day)
      const day = Number(new Intl.DateTimeFormat('en', { timeZone: 'Europe/Madrid', day: 'numeric' }).format()) === 15 ? 16 : 15;
      await p.eval(`(() => { const s = [...document.querySelectorAll('.fam-money__when select, .fam-money__kid select')].find((x) => [...x.options].length === 31); s.value = '${day}'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await flip(p, 'Stars can be turned');
      await until(p, `document.querySelector('.fam-money__rate')`);
      await type(p, '.fam-money__rate .fam-money__amount input', '1.25');
      await flip(p, 'Show on the family page');
      await wait(100);
      assert.equal(await p.eval(`document.documentElement.scrollWidth > innerWidth`), false, 'no sideways scroll at 390 px');
      await click(p, '.savebar button', 'Save');
      await until(p, `document.querySelectorAll('.fam-money__balance').length === 2`);
      assert.deepEqual(store.getConfig().family.money, {
        enabled: true, currency: 'EUR', allowances: { m_lucia: { amount: 250, every: 'month', day } }, rate: { stars: 10, amount: 125 }, onFamilyPage: true,
      });

      // added by hand, at once
      await click(p, '.fam-balance__actions button', 'Add or take off');
      await until(p, `document.querySelector('.modal .fam-money__amount input')`);
      await type(p, '.modal .fam-money__amount input', '4,20');
      await click(p, '.modal button.btn--primary', 'Add');
      await until(p, `!document.querySelector('.modal') && document.querySelector('.fam-money__balance').textContent === '€4.20'`);
      // paying offers all there is; more asks first
      await click(p, '.fam-balance__actions button', 'Pay out');
      assert.equal(await until(p, `document.querySelector('.modal .fam-money__amount input')?.value`), '4.20');
      await type(p, '.modal .fam-money__amount input', '5');
      await click(p, '.modal button.btn--primary', 'Pay out');
      await until(p, `[...document.querySelectorAll('button')].some((b) => b.textContent.includes('Pay anyway'))`);
      assert.equal(adminFamilyState().money.balances.m_lucia, 420, 'nothing was paid yet');
      await click(p, 'button', 'Pay anyway');
      await until(p, `!document.querySelector('.modal') && document.querySelector('.fam-money__balance').classList.contains('is-neg')`);
      assert.match(await balance(p), /0\.80/);

      // the kid asks from their own page, takes it back and asks for more
      const link = (await call('POST', '/api/admin/family-access', { name: 'Lucía', memberId: 'm_lucia', perms: {} })).json.link.path;
      phone = await browser.page(`${web.url}/member/index.html`, { width: 390, height: 844 });
      await phone.eval(`(async () => {
        const r = await (await fetch('/api/member/redeem', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ link: ${JSON.stringify(link.slice('/my/'.length).replace(/\?.*$/, ''))} }) })).json();
        localStorage.setItem('marco.member.token', r.token);
        window.__before = 1;
        location.href = '/member/index.html?again';
      })()`).catch(() => {});
      const card = `document.querySelector('#m-money')?.closest('.m-card')`;
      await until(phone, `!window.__before && ${card}`);
      assert.match(await phone.eval(`${card}.querySelector('.m-stars-n').textContent`), /in advance/);
      assert.match(await phone.eval(`${card}.textContent`), /Next pocket money: €2\.50/);
      assert.equal(await phone.eval(`${card}.querySelectorAll('.m-money-list li').length`), 2);
      assert.deepEqual(await phone.eval(`[...${card}.querySelectorAll('option')].map((o) => o.textContent)`), ['10 ⭐ = €1.25', '20 ⭐ = €2.50']);
      await click(phone, '.m-money-ask button', 'Ask for it');
      await until(phone, `[...document.querySelectorAll('.m-money-ask button')].some((b) => b.textContent.includes('Take back'))`);
      await click(phone, '.m-money-ask button', 'Take back');
      await until(phone, `${card}.querySelector('select')`);
      assert.deepEqual(adminFamilyState().money.requests, []);
      await phone.eval(`(() => { const s = ${card}.querySelector('select'); s.value = '20'; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await wait(100);
      await click(phone, '.m-money-ask button', 'Ask for it');
      await until(phone, `!${card}.querySelector('select')`);
      assert.equal(await phone.eval(`document.documentElement.scrollWidth > innerWidth`), false);

      // the admin counts it above the other tabs and approves it
      await p.eval(`(window.__before = 1, location.hash = '#/family/fam-members', location.reload())`).catch(() => {});
      await until(p, `!window.__before && [...document.querySelectorAll('.callout')].some((c) => c.textContent.includes('Asking to turn stars into money: 1'))`);
      await click(p, '.callout .link-btn', 'Review');
      await until(p, `document.querySelector('#fam-money-requests')`);
      await click(p, '#fam-money-requests button', 'Approve');
      await until(p, `!document.querySelector('#fam-money-requests') && document.querySelector('.fam-money__balance').textContent === '€1.70'`);
      assert.equal(adminFamilyState().points.m_lucia, 5);
      // undone: the stars are back too
      await click(p, '#fam-money-history li button', 'Undo');
      await until(p, `document.querySelector('.fam-money__balance').classList.contains('is-neg')`);
      assert.equal(adminFamilyState().points.m_lucia, 25);

      // the family page has every kid's balance
      const family = (await call('POST', '/api/admin/family/link', {})).json.link.path.slice('/f/'.length);
      page = await browser.page(`${web.url}/family/index.html`, { width: 390, height: 844 });
      await page.eval(`(localStorage.setItem('marco.family.key', ${JSON.stringify(family)}), window.__before = 1, location.reload())`).catch(() => {});
      const chips = await until(page, `!window.__before && document.querySelectorAll('.f-money').length === 2 && [...document.querySelectorAll('.f-money')].map((x) => x.textContent)`);
      assert.match(chips[0], /0\.80/);
      assert.match(chips[1], /€0\.00/);

      for (const x of [p, phone, page]) assert.deepEqual(x.errors().map((e) => JSON.stringify(e.params)).filter((s) => !/vite|Vite|Failed to load resource/.test(s)), []);
    } finally {
      await p.close();
      await phone?.close();
      await page?.close();
    }
  });
});
