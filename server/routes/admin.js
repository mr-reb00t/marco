// Admin API (session required).
import { Router } from 'express';
import { getConfig, saveConfig, updateSecrets } from '../store.js';
import { requireAuth, changePasswordHandler } from '../auth.js';
import * as google from '../google.js';
import * as microsoft from '../microsoft.js';
import * as ha from '../homeassistant.js';
import { homeAssistantTokenChanged } from '../haService.js';
import * as immich from '../immich.js';
import { IMMICH_ID_RE, IMMICH_KEY_RE } from '../core/immichCore.js';
import * as mealie from '../mealie.js';
import { MEALIE_TOKEN_RE, mealieUrlOk, normalizeMealieUrl } from '../core/mealieCore.js';
import { testIcs, sourceStatus, refreshNow, manualRefreshCooldowns } from '../calendars.js';
import { runRefresh } from '../refresher.js';
import { LOCAL_SOURCE_ID, BIRTHDAYS_SOURCE_ID } from '../core/defaults.js';
import { testFeed, status as newsStatus } from '../news.js';
import { status as weatherStatus, weatherKey, checkWeatherKey, previewWeather } from '../weather.js';
import { previewPlacesOf } from '../core/weatherPlaces.js';
import { LANGS } from '../core/lib/i18n.js';
import { WEATHER_KEY_RE, weatherKeyStatus } from '../core/weather.js';
import {
  listGallery, uploadMiddleware, thumbMiddleware, deletePhoto, finalizeUpload, readMeta, writeMeta, setFocus, setHidden, getPhoto, checkNames,
  cleanupTempUploads, isUnit, isGalleryFile, isThumbField, storeThumb, validThumb, CONFLICT_POLICIES, cleanImageFile, dateTakenOf,
} from '../photos.js';
import fs from 'node:fs';
import { publish, connectedCount } from '../pollHub.js';
import { mediaScreens, showsGallery } from '../displayAccess.js';
import { isHttpUrl } from '../core/validate.js';
import { validPhotoDay } from '../core/photoDate.js';
import { logActivity } from '../activity.js';
import { resolveScreenList } from '../displays.js';
import { handlePrivacy, privacyResponse } from '../privacy.js';
import { testWidget } from '../widgets.js';
import { getGridTariffs } from '../tariffs.js';
import { gridCompany } from '../core/tariffsCore.js';
import { testPrices, entsoeToken, entsoeTokenStatus, checkEntsoeToken, tokenChanged, ENTSOE_TOKEN_RE } from '../prices.js';
import * as todoist from '../todoist.js';
import { TODOIST_TOKEN_RE } from '../core/todoist.js';
import { expireTodo, refreshTodo, todoStatus } from '../microsoftTodo.js';
import { testCommute, commuteKey, commuteKeyInUse, checkCommuteKey, commuteKeyChanged, COMMUTE_KEY_RE } from '../commute.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Photos taken out of the rotation: displays that show the gallery get their names (the one on screen is replaced
 * at once); every other display only hears that the gallery changed, so no file name reaches a screen that never
 * shows gallery photos.
 */
function publishHidden(files) {
  const cfg = getConfig();
  const shows = (c) => Boolean(c.access) && showsGallery(mediaScreens(cfg, c.access, c.screenId));
  publish('photos', { hidden: files }, null, shows);
  publish('photos', {}, null, (c) => !shows(c));
}

export function adminRouter({ onConfigSaved } = {}) {
  const r = Router();
  r.use(requireAuth);
  r.use((req, res, next) => { res.set('cache-control', 'no-store'); next(); });

  r.get('/config', (req, res) => res.json(getConfig()));

  r.put('/config', (req, res) => {
    // Body = full StoredConfig (v1 bodies from an old admin build are migrated by validateConfig), plus an
    // optional `baseRevision`: the revision the admin loaded. A stale one gets 409 conflict; without it the last
    // write wins, as with admin builds from before 0.5.
    let body = req.body;
    let baseRevision = null;
    if (body && typeof body === 'object' && !Array.isArray(body) && Object.hasOwn(body, 'baseRevision')) {
      ({ baseRevision = null, ...body } = body);
      if (baseRevision !== null && !(Number.isSafeInteger(baseRevision) && baseRevision >= 0)) {
        return res.status(400).json({ error: 'invalid config', details: [{ path: 'baseRevision', message: 'expected a revision number' }] });
      }
    }
    const result = saveConfig(body, { reason: 'admin', req, baseRevision, checks: { weatherKeySet: Boolean(weatherKey()) } });
    if (result.conflict) return res.status(409).json({ error: 'conflict', revision: result.config.revision });
    if (!result.ok) return res.status(400).json({ error: 'invalid config', details: result.errors });
    onConfigSaved?.(result.config);
    res.json(result.config);
  });

  r.put('/password', wrap(changePasswordHandler));

  // --- Google accounts / calendars ---
  r.get('/google/accounts', (req, res) => res.json(google.listAccounts()));
  r.delete('/google/accounts/:email', wrap(async (req, res) => {
    const email = String(req.params.email).toLowerCase();
    const ok = await google.removeAccount(email);
    if (!ok) return res.status(404).json({ error: 'not found' });
    logActivity('google.removed', { req, data: { email } });
    res.json({ ok: true });
  }));
  // Google Tasks lists of an account, for the To-do page. 409 google_tasks_reconnect: linked without Tasks access
  // (connect it from the To-do page); 409 google_tasks_api_off: the Google Tasks API is off in the server's Google
  // Cloud project.
  r.get('/google/task-lists', wrap(async (req, res) => {
    if (!google.googleConfigured()) return res.status(404).json({ error: 'feature_unavailable' });
    const account = String(req.query.account || '').toLowerCase();
    if (!account) return res.status(400).json({ error: 'account required' });
    if (!google.listAccounts().some((a) => a.email === account)) return res.status(404).json({ error: 'not found' });
    try {
      res.json(await google.listTaskLists(account));
    } catch (err) {
      if (err.code === 'tasks_scope') return res.status(409).json({ error: 'google_tasks_reconnect' });
      if (err.code === 'tasks_api_off') return res.status(409).json({ error: 'google_tasks_api_off' });
      if (err.code === 'auth_failed') return res.status(409).json({ error: 'google_reconnect' });
      res.status(502).json({ error: 'google_unavailable' });
    }
  }));
  r.get('/google/calendars', wrap(async (req, res) => {
    const account = String(req.query.account || '').toLowerCase();
    if (!account) return res.status(400).json({ error: 'account required' });
    try {
      res.json(await google.listCalendars(account));
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  }));

  // --- Microsoft accounts / calendars (only with MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET) ---
  const msOn = (req, res, next) => (microsoft.microsoftConfigured() ? next() : res.status(404).json({ error: 'feature_unavailable' }));
  r.get('/microsoft/accounts', msOn, (req, res) => res.json(microsoft.listAccounts()));
  r.delete('/microsoft/accounts/:email', msOn, (req, res) => {
    const email = String(req.params.email).toLowerCase();
    if (!microsoft.removeAccount(email)) return res.status(404).json({ error: 'not found' });
    // Its calendars leave the config when the admin saves (it drops them from its draft), as for Google accounts.
    logActivity('microsoft.removed', { req, data: { email } });
    res.json({ ok: true, manageAccess: microsoft.MANAGE_ACCESS_URLS });
  });
  r.get('/microsoft/calendars', msOn, wrap(async (req, res) => {
    const account = String(req.query.account || '').toLowerCase();
    if (!account) return res.status(400).json({ error: 'account required' });
    if (!microsoft.listAccounts().some((a) => a.email === account)) return res.status(404).json({ error: 'not found' });
    try {
      res.json(await microsoft.listCalendars(account));
    } catch (err) {
      if (err.code === 'auth_failed') return res.status(409).json({ error: 'microsoft_reconnect' });
      res.status(502).json({ error: 'microsoft_unavailable' });
    }
  }));
  // Microsoft To Do lists of an account, for the To-do page. 409 microsoft_tasks_reconnect: linked before Marco asked
  // for To Do access (connect it again).
  r.get('/microsoft/todo-lists', msOn, wrap(async (req, res) => {
    const account = String(req.query.account || '').toLowerCase();
    if (!account) return res.status(400).json({ error: 'account required' });
    if (!microsoft.listAccounts().some((a) => a.email === account)) return res.status(404).json({ error: 'not found' });
    try {
      res.json(await microsoft.listTodoLists(account));
    } catch (err) {
      if (err.code === 'tasks_scope') return res.status(409).json({ error: 'microsoft_tasks_reconnect' });
      if (err.code === 'auth_failed') return res.status(409).json({ error: 'microsoft_reconnect' });
      res.status(502).json({ error: 'microsoft_unavailable' });
    }
  }));

  // --- Todoist (#56, server/todoist.js): one account per household, linked with a personal API token. The token is
  // write-only: it is tried at Todoist before it is stored, and the admin only hears whose it is.
  r.get('/todoist', (req, res) => res.json(todoist.todoistStatus()));
  r.put('/todoist/token', wrap(async (req, res) => {
    const { token } = req.body || {};
    if (typeof token !== 'string' || token.length > 4096) return res.status(400).json({ error: 'token must be a string' });
    const k = token.trim();
    if (k && !TODOIST_TOKEN_RE.test(k)) return res.status(400).json({ error: 'invalid_token' });
    let user = null;
    if (k) {
      try {
        user = await todoist.checkTodoistToken(k);
      } catch (err) {
        if (err.code === 'auth_failed') return res.status(400).json({ error: 'invalid_token' });
        if (err.code === 'rate_limited') return res.status(429).json({ error: 'todoist_rate_limited' });
        return res.status(502).json({ error: 'todoist_unavailable' });
      }
    }
    const before = todoist.todoistStatus();
    const beforeId = todoist.todoistAccountKey();
    todoist.saveTodoistToken(k, user);
    logActivity(k ? 'todoist.linked' : 'todoist.removed', { req, data: { ...(k ? { name: user?.name || '' } : {}) } });
    // the projects that are picked are read again at once with the new token (or dropped from the screens), even
    // those still waiting after a failure (the same account with a new token keeps the same cache keys)
    expireTodo('todoist');
    refreshTodo().catch(() => {});
    // another account: the projects picked from the old one are not in it (the admin drops them from todo.lists)
    const accountChanged = Boolean(k && before.set && beforeId !== todoist.todoistAccountKey());
    res.json({ ...todoist.todoistStatus(), replaced: Boolean(k && before.set), accountChanged });
  }));
  // The projects of the linked account, for the To-do page. 404 todoist_not_linked, 409 todoist_reconnect: the token
  // no longer works (revoked or reset in Todoist).
  r.get('/todoist/projects', wrap(async (req, res) => {
    if (!todoist.hasTodoistToken()) return res.status(404).json({ error: 'todoist_not_linked' });
    try {
      res.json(await todoist.listTodoistProjects());
    } catch (err) {
      if (err.code === 'auth_failed' || err.status === 403) return res.status(409).json({ error: 'todoist_reconnect' });
      if (err.code === 'rate_limited') return res.status(429).json({ error: 'todoist_rate_limited' });
      res.status(502).json({ error: 'todoist_unavailable' });
    }
  }));

  // --- connectivity tests ---
  r.post('/test/ics', wrap(async (req, res) => {
    const { url, insecureTls } = req.body || {};
    if (!isHttpUrl(url, ['http:', 'https:', 'webcal:', 'webcals:'])) return res.json({ ok: false, count: 0, sample: [], error: 'invalid URL' });
    res.json(await testIcs(url, insecureTls === true));
  }));
  r.post('/test/rss', wrap(async (req, res) => {
    const { url } = req.body || {};
    if (!isHttpUrl(url)) return res.json({ ok: false, title: '', count: 0, error: 'invalid URL' });
    res.json(await testFeed(url));
  }));
  // widgets: does the address answer with an image (or a page that can be framed)? Never 4xx for a bad address.
  r.post('/test/widget', wrap(async (req, res) => {
    const { type, url } = req.body || {};
    res.json(await testWidget({ type, url, secure: req.secure, host: req.get('host') || '' }));
  }));
  // electricity prices: the zone's prices now, through the shared cache (server/prices.js)
  r.post('/test/prices', wrap(async (req, res) => {
    const zone = typeof req.body?.zone === 'string' ? req.body.zone : '';
    const grid = typeof req.body?.grid === 'string' ? req.body.grid : '';
    if (grid && gridCompany(grid)?.zone !== zone) return res.json({ ok: false, error: 'invalid_grid' });
    res.json(await testPrices(zone, grid ? () => getGridTariffs(grid, zone, { force: true }) : null));
  }));
  // ENTSO-E token for the price widget (zones without a free source): write-only, like the weather key
  r.get('/prices/token', (req, res) => res.json(entsoeTokenStatus()));
  r.put('/prices/token', wrap(async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || token.length > 200) return res.status(400).json({ error: 'token must be a string' });
    const k = token.trim();
    if (k && !ENTSOE_TOKEN_RE.test(k)) return res.status(400).json({ error: 'token_invalid' });
    // a new token is tried once: one ENTSO-E refuses is not stored
    const checked = k ? await checkEntsoeToken(k) : null;
    if (checked === false) return res.status(400).json({ error: 'token_invalid' });
    const changed = entsoeToken() !== k;
    updateSecrets((s) => { s.prices = { ...(s.prices || {}), entsoeToken: k }; });
    if (changed) tokenChanged();
    res.json({ ...entsoeTokenStatus(k), checked: checked === true });
  }));
  // commute widget: test a single route leg and manage the Google Maps / Routes API key
  r.post('/test/commute', wrap(async (req, res) => {
    const { origin, destination, mode } = req.body || {};
    res.json(await testCommute({ origin, destination, mode }));
  }));
  r.get('/commute/key', (req, res) => res.json(commuteKeyInUse()));
  r.put('/commute/key', wrap(async (req, res) => {
    const key = req.body?.key;
    if (typeof key !== 'string' || key.length > 200) return res.status(400).json({ error: 'key must be a string' });
    const k = key.trim();
    if (k && !COMMUTE_KEY_RE.test(k)) return res.status(400).json({ error: 'key_invalid' });
    const checked = k ? await checkCommuteKey(k) : null;
    if (checked === false) return res.status(400).json({ error: 'key_invalid' });
    const before = commuteKey();
    updateSecrets((s) => { s.commute = { ...(s.commute || {}), apiKey: k }; });
    if (commuteKey() !== before) commuteKeyChanged();
    // the key in use after saving: removing the saved key falls back to GOOGLE_MAPS_API_KEY when that is set
    res.json({ ...commuteKeyInUse(), checked: checked === true });
  }));
  r.post('/test/homeassistant', wrap(async (req, res) => {
    const { url, token } = req.body || {};
    if (url && !isHttpUrl(url)) return res.json({ ok: false, error: 'invalid URL' });
    res.json(await ha.testConnection({ url, token }));
  }));
  // ?domain=sensor or a comma list (domain=light,switch); grouped by area in the builder (homeassistant.js)
  r.get('/homeassistant/entities', wrap(async (req, res) => {
    const domains = String(req.query.domain || '').split(',').map((d) => d.trim()).filter((d) => /^[a-z_]{1,40}$/.test(d)).slice(0, 30);
    try {
      res.json(await ha.listEntities(domains));
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  }));
  r.put('/homeassistant/token', (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || token.length > 1000) return res.status(400).json({ error: 'token must be a string' });
    // the token is tied to the URL it is saved for (the one typed next to it, else the saved one): it is only ever
    // sent there (homeassistant.js tokenForOtherUrl)
    const url = req.body?.url;
    if (url !== undefined && url !== '' && (typeof url !== 'string' || url.length > 500 || !isHttpUrl(url))) return res.status(400).json({ error: 'invalid URL' });
    updateSecrets((s) => {
      s.homeassistant.token = token.trim();
      s.homeassistant.url = ha.norm(url || getConfig().homeassistant.url);
    });
    homeAssistantTokenChanged();
    res.json({ ok: true });
  });

  // --- Immich (server/immich.js): the API key is write-only, like the weather key ---
  r.post('/test/immich', wrap(async (req, res) => {
    const { url, key, insecureTls } = req.body || {};
    if (url !== undefined && url !== '' && (typeof url !== 'string' || !isHttpUrl(url))) return res.json({ ok: false, error: 'invalid_url' });
    if (key !== undefined && key !== '' && (typeof key !== 'string' || !IMMICH_KEY_RE.test(key.trim()))) return res.json({ ok: false, error: 'invalid_key' });
    res.json(await immich.testConnection({
      url: url || undefined,
      key: typeof key === 'string' && key.trim() ? key.trim() : undefined,
      insecureTls: typeof insecureTls === 'boolean' ? insecureTls : undefined,
    }));
  }));
  r.get('/immich/key', (req, res) => res.json(immich.keyStatus()));
  r.put('/immich/key', wrap(async (req, res) => {
    const key = req.body?.key;
    if (typeof key !== 'string' || key.length > 200) return res.status(400).json({ error: 'key must be a string' });
    const k = key.trim();
    if (k && !IMMICH_KEY_RE.test(k)) return res.status(400).json({ error: 'invalid_key' });
    // The key is for the address typed next to it (saved a moment later), or the saved one.
    const url = req.body.url || immich.immichSettings().url;
    if (k && (typeof url !== 'string' || !isHttpUrl(url))) return res.status(400).json({ error: 'invalid_url' });
    // A new key is tried first: a key Immich refuses is not stored.
    let checked = false;
    if (k) {
      const t = await immich.testConnection({ key: k, url });
      if (t.error === 'invalid_key') return res.status(400).json({ error: 'invalid_key' });
      checked = t.ok === true;
    }
    immich.saveKey(k, url);
    res.json({ ...immich.keyStatus(), checked });
  }));
  r.get('/immich/albums', wrap(async (req, res) => {
    try {
      res.json(await immich.listAlbums());
    } catch (err) {
      const code = err instanceof immich.ImmichError ? err.code : 'unreachable';
      res.status(code === 'not_configured' ? 409 : 502).json({ error: code });
    }
  }));
  // the videos of one album, to choose the one behind the calendar (background.ambientVideo)
  r.get('/immich/albums/:id/videos', wrap(async (req, res) => {
    const id = req.params.id.toLowerCase();
    if (!IMMICH_ID_RE.test(id)) return res.status(404).json({ error: 'not_found' });
    try {
      res.json(await immich.albumVideos(id));
    } catch (err) {
      const code = err instanceof immich.ImmichError ? err.code : 'unreachable';
      res.status(code === 'not_configured' ? 409 : code === 'not_found' ? 404 : 502).json({ error: code });
    }
  }));
  r.get('/immich/status', (req, res) => res.json(immich.immichStatus()));
  r.post('/immich/refresh', wrap(async (req, res) => {
    await immich.refreshAll();
    publish('photos', {});
    res.json(immich.immichStatus());
  }));
  r.delete('/immich/cache', (req, res) => res.json({ ok: true, freed: immich.clearCache() }));

  // --- Mealie (server/mealie.js): the token is write-only and tied to the address it is saved for ---
  r.post('/test/mealie', wrap(async (req, res) => {
    const { url, token } = req.body || {};
    if (url !== undefined && url !== '' && (typeof url !== 'string' || url.length > 512 || !mealieUrlOk(normalizeMealieUrl(url)))) return res.json({ ok: false, error: 'invalid_url' });
    if (token !== undefined && token !== '' && (typeof token !== 'string' || !MEALIE_TOKEN_RE.test(token.trim()))) return res.json({ ok: false, error: 'invalid_token' });
    res.json(await mealie.testMealie({
      url: url || undefined,
      token: typeof token === 'string' && token.trim() ? token.trim() : undefined,
    }));
  }));
  r.get('/mealie/token', (req, res) => res.json(mealie.tokenStatus()));
  r.put('/mealie/token', wrap(async (req, res) => {
    const { token, url } = req.body || {};
    if (typeof token !== 'string' || token.length > 4096) return res.status(400).json({ error: 'token must be a string' });
    const k = token.trim();
    if (k && !MEALIE_TOKEN_RE.test(k)) return res.status(400).json({ error: 'invalid_token' });
    if (url !== undefined && url !== '' && (typeof url !== 'string' || url.length > 512)) return res.status(400).json({ error: 'invalid_url' });
    const forUrl = normalizeMealieUrl(url || getConfig().family?.meals?.mealie?.url || '');
    if (k && !mealieUrlOk(forUrl)) return res.status(400).json({ error: 'invalid_url' });
    // a new token is tried first: one Mealie refuses is not stored (Mealie down: stored, not checked)
    let checked = false;
    if (k) {
      const t = await mealie.testMealie({ url: forUrl, token: k });
      if (t.error === 'invalid_token') return res.status(400).json({ error: 'invalid_token' });
      checked = t.ok === true;
    }
    updateSecrets((s) => {
      if (k) s.mealie = { token: k, url: forUrl };
      else delete s.mealie;
    });
    mealie.mealieTokenChanged();
    res.json({ ...mealie.tokenStatus(), checked });
  }));
  r.get('/mealie/status', (req, res) => res.json(mealie.mealieStatus()));
  r.post('/mealie/refresh', wrap(async (req, res) => {
    await mealie.refreshMealie();
    res.json(mealie.mealieStatus());
  }));

  // --- weather API key (Pirate Weather): kept in secrets.json, never sent back, only whether one is set ---
  r.get('/weather/key', (req, res) => res.json(weatherKeyStatus(weatherKey())));
  r.put('/weather/key', wrap(async (req, res) => {
    const key = req.body?.key;
    if (typeof key !== 'string' || key.length > 200) return res.status(400).json({ error: 'key must be a string' });
    const k = key.trim();
    if (k && !WEATHER_KEY_RE.test(k)) return res.status(400).json({ error: 'key_invalid' });
    // A new key is tried once against the provider: a key it refuses is not stored.
    const checked = k ? await checkWeatherKey(k) : null;
    if (checked === false) return res.status(400).json({ error: 'key_invalid' });
    updateSecrets((s) => { s.weather = { ...(s.weather || {}), apiKey: k }; });
    res.json({ ...weatherKeyStatus(k), checked: checked === true });
  }));

  // --- weather of places not saved yet (the admin preview of a screen's place or a card's, #11) ---
  r.post('/weather/preview', wrap(async (req, res) => {
    const places = previewPlacesOf(req.body);
    if (!places) return res.status(400).json({ error: 'invalid_places' });
    const lang = LANGS.includes(req.body?.lang) ? req.body.lang : 'en';
    res.json({ places: await previewWeather(places, lang, { air: req.body?.air === true }) });
  }));

  // --- gallery ---
  r.get('/photos', (req, res) => res.json(listGallery()));
  // Which of these names already exist? Uses the exact server-side sanitization (so the admin can ask first).
  r.post('/photos/check', (req, res) => {
    const names = req.body?.names;
    if (!Array.isArray(names) || names.length > 500 || !names.every((n) => typeof n === 'string' && n.length > 0 && n.length <= 300)) {
      return res.status(400).json({ error: 'names must be an array of up to 500 file names' });
    }
    res.json({ results: checkNames(names) });
  });
  // ?onConflict=replace|rename|skip (default rename: never overwrite silently). Optional form field "meta":
  // JSON array aligned with the photos ([{ focusX, focusY }] or null); optional "thumbs[]" JPEGs, same order.
  r.post('/photos', (req, res, next) => {
    const p = req.query.onConflict;
    if (p !== undefined && p !== '' && !CONFLICT_POLICIES.includes(p)) {
      return res.status(400).json({ error: 'onConflict must be one of: replace, rename, skip' });
    }
    req.conflictPolicy = p || 'rename';
    cleanupTempUploads();
    next();
  }, uploadMiddleware(), (req, res) => {
    const policy = req.conflictPolicy;
    let metaIn = [];
    try {
      const j = JSON.parse(req.body?.meta || '[]');
      if (Array.isArray(j)) metaIn = j;
    } catch { /* ignore malformed meta: photos still get stored, just without a focal point */ }
    const all = req.files || [];
    const thumbs = new Map(all.filter((f) => isThumbField(f.fieldname)).map((f) => [f.seq, f.path]));
    const photos = all.filter((f) => !isThumbField(f.fieldname));
    const meta = readMeta();
    const files = [];
    const skipped = (req.skippedPhotos || []).map((s) => s.file);
    for (const s of req.skippedPhotos || []) {
      const t = thumbs.get(s.seq);
      if (t) fs.rmSync(t, { force: true });
    }
    // Metadata goes before anything is stored (location, camera, dates); a file that is not a JPEG, PNG or WebP that
    // parses refuses the whole upload, so nothing half-checked lands in the gallery.
    // The day taken goes with it (#49), read here first or, for photos the admin re-encoded, sent in the meta.
    const taken = new Map(photos.map((f) => [f, dateTakenOf(f.path) || validPhotoDay(metaIn[f.seq]?.takenAt)]));
    const bad = photos.find((f) => !cleanImageFile(f.path));
    if (bad) {
      for (const f of all) fs.rmSync(f.path, { force: true });
      return res.status(415).json({ error: `Unsupported or damaged image: ${bad.targetName || 'file'} (only JPG, PNG or WebP)` });
    }
    for (const f of photos) {
      const r = finalizeUpload(f.path, f.targetName, policy, metaIn[f.seq] || null, meta, thumbs.get(f.seq) || null, taken.get(f));
      if (r.status === 'skipped') skipped.push(r.file);
      else files.push(r);
    }
    for (const [seq, p] of thumbs) if (!photos.some((f) => f.seq === seq)) fs.rmSync(p, { force: true }); // unpaired
    writeMeta(meta);
    if (files.length) publish('photos', {});
    res.json({ ok: true, files, skipped });
  });
  // Body: { focusX, focusY } (focal point) and/or { hidden } (excluded from the rotation).
  r.patch('/photos/:file', (req, res) => {
    const body = req.body || {};
    const { focusX, focusY, hidden } = body;
    if (!isGalleryFile(req.params.file)) return res.status(404).json({ error: 'not found' });
    const hasFocus = 'focusX' in body || 'focusY' in body;
    const hasHidden = 'hidden' in body;
    if (!hasFocus && !hasHidden) return res.status(400).json({ error: 'expected focusX/focusY and/or hidden' });
    if (hasFocus && (!isUnit(focusX) || !isUnit(focusY))) return res.status(400).json({ error: 'focusX and focusY must be numbers between 0 and 1' });
    if (hasHidden && typeof hidden !== 'boolean') return res.status(400).json({ error: 'hidden must be a boolean' });
    if (!getPhoto(req.params.file)) return res.status(404).json({ error: 'not found' });
    let photo = hasFocus ? setFocus(req.params.file, focusX, focusY) : null;
    if (hasHidden) {
      setHidden([req.params.file], hidden);
      photo = getPhoto(req.params.file);
    }
    if (!photo) return res.status(404).json({ error: 'not found' });
    if (hasHidden && hidden) publishHidden([photo.file]);
    else publish('photos', {});
    res.json(photo);
  });
  // Bulk show / hide: { files: string[], hidden: boolean }.
  r.post('/photos/visibility', (req, res) => {
    const { files, hidden } = req.body || {};
    if (!Array.isArray(files) || !files.length || files.length > 2000 || !files.every((f) => typeof f === 'string' && f.length <= 300 && isGalleryFile(f))) {
      return res.status(400).json({ error: 'files must be a non-empty array of up to 2000 gallery file names' });
    }
    if (typeof hidden !== 'boolean') return res.status(400).json({ error: 'hidden must be a boolean' });
    const { updated, missing } = setHidden(files, hidden);
    if (updated.length) {
      if (hidden) publishHidden(updated);
      else publish('photos', {});
    }
    const all = listGallery();
    res.json({ ok: true, updated, missing, total: all.length, inRotation: all.filter((p) => !p.hidden).length });
  });
  // Thumbnail for an existing photo (multipart field "thumb", JPEG ≤ 2 MB), used by "optimize existing".
  r.put('/photos/:file/thumb', (req, res, next) => {
    if (!isGalleryFile(req.params.file) || !getPhoto(req.params.file)) return res.status(404).json({ error: 'not found' });
    next();
  }, thumbMiddleware(), (req, res) => {
    if (!req.file || !validThumb(req.file.buffer)) return res.status(400).json({ error: 'thumb must be a JPEG of up to 2 MB' });
    storeThumb(req.params.file, req.file.buffer);
    res.json(getPhoto(req.params.file));
  });
  r.delete('/photos/:file', (req, res) => {
    if (!deletePhoto(req.params.file)) return res.status(404).json({ error: 'not found' });
    publish('photos', {});
    res.json({ ok: true });
  });

  // Optional body { screens?: string[] } (ids or slugs) limits the reload to those screens.
  r.post('/refresh-displays', (req, res) => {
    const scr = resolveScreenList(getConfig(), req.body?.screens);
    if (scr.error) return res.status(400).json({ error: scr.error, ...(scr.unknown ? { unknown: scr.unknown } : {}) });
    const delivered = publish('reload', {}, scr.ids.length ? { screenIds: scr.ids } : null);
    logActivity('display.command', { req, data: { action: 'reload', ...(scr.ids.length ? { screens: scr.ids } : {}), delivered } });
    res.json({ ok: true, displays: connectedCount(), delivered });
  });

  // Privacy mode per screen (server/privacy.js): state of every screen, and the quick actions of the admin.
  r.get('/privacy', (req, res) => res.json(privacyResponse()));
  r.post('/privacy', (req, res) => {
    const [status, body] = handlePrivacy(req, 'admin');
    res.status(status).json(body);
  });

  // Source rows of the status page, with when a manual refresh is allowed again (#37). Kept out of sourceStatus()
  // itself so /dashboard does not change.
  const statusSources = () => {
    const cool = manualRefreshCooldowns();
    return {
      sources: sourceStatus().map((s) => {
        if (s.id === LOCAL_SOURCE_ID || s.id === BIRTHDAYS_SOURCE_ID) return s;
        const c = cool.sources[s.id];
        return { ...s, refreshAfter: c?.at || null, refreshAfterSecs: c?.secs || 0 };
      }),
      refreshAllAfter: cool.all?.at || null,
      refreshAllAfterSecs: cool.all?.secs || 0,
    };
  };

  // Manual "Descargar ahora" / "Descargar todos" on Admin > Estado (#37): force-fetches a remote source (or every
  // enabled one) behind server-side cooldowns, then lets the refresher tell the displays when events changed.
  r.post('/status/refresh', wrap(async (req, res) => {
    const body = req.body ?? {};
    if (typeof body !== 'object' || Array.isArray(body)) return res.status(400).json({ error: 'body must be an object' });
    const sourceId = body.sourceId ?? null;
    if (sourceId !== null) {
      if (typeof sourceId !== 'string' || !sourceId || sourceId.length > 100) return res.status(400).json({ error: 'sourceId must be a string' });
      if (sourceId === LOCAL_SOURCE_ID || sourceId === BIRTHDAYS_SOURCE_ID) return res.status(400).json({ error: 'not_refreshable' });
      const src = getConfig().calendar.sources.find((s) => s.id === sourceId);
      if (!src) return res.status(404).json({ error: 'not found' });
      if (src.enabled === false) return res.status(409).json({ error: 'source_disabled' });
    }
    const out = await refreshNow({ sourceId });
    if (out.retryAfter) {
      res.set('retry-after', String(out.retryAfter));
      return res.status(429).json({ error: 'rate_limited', retryAfter: out.retryAfter });
    }
    // Not awaited: displays get SSE `events` when the merged events changed, exactly as after a timed fetch.
    runRefresh().catch(() => {});
    res.json({ results: out.results, ...statusSources() });
  }));

  r.get('/status', (req, res) => {
    const { sources, refreshAllAfter, refreshAllAfterSecs } = statusSources();
    res.json({
      sources,
      refreshAllAfter,
      refreshAllAfterSecs,
      weather: { ...weatherStatus },
      news: { ...newsStatus },
      // Microsoft To Do, Google Tasks and Todoist lists that are read: tasks, last good read, last error code
      todo: todoStatus(),
      displays: connectedCount(),
      uptime: Math.round(process.uptime()),
    });
  });

  return r;
}
