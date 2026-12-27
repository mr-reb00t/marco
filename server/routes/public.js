// Display API (display key / device token / admin session in private mode; app.js applies displayAuth; anyone
// in open mode). Never exposes secrets, tokens or calendar URLs.
import { Router } from 'express';
import { getConfig } from '../store.js';
import { getEvents } from '../calendars.js';
import { getWeather } from '../weather.js';
import { getNews } from '../news.js';
import { getPrices, PricesError } from '../prices.js';
import { priceZone } from '../core/pricesCore.js';
import { getCommute } from '../commute.js';
import { commuteSig } from '../core/commuteCore.js';
import { CANVAS_ID_RE, commuteCardOf } from '../core/canvasCore.js';
import { hiddenItems } from '../canvasConditions.js';
import { getGridTariffs } from '../tariffs.js';
import { gridCompany } from '../core/tariffsCore.js';
import { photoBatch } from '../photos.js';
import { activeBackgroundRule } from '../photoRules.js';
import { backgroundRuleSig } from '../core/bgRules.js';
import { sseHandler } from '../sse.js';
import { streamInit, streamHello, onStreamOpen, onStreamClose, pollDisplay } from '../displays.js';
import { displayConfig as projectDisplayConfig, displayWidgets, isPhotoFor, photoTarget, todoTouch } from '../core/screens.js';
import { requestScreen, resolveDisplayAccess, KEY_HEADER } from '../displayAccess.js';
import { needsSetup } from '../auth.js';
import { addDays, localDate, isDateStr, daysBetween } from '../core/lib/tz.js';
import { healthBody } from '../capabilities.js';
import { lanAddresses } from '../setup.js';
import { ingressOf } from '../ingress.js';
import { screensOrigin } from '../haApp.js';
import { hostAllowed, hostnameOf, publicOrigin, untrustedProxy } from '../lib/net.js';
import { screenPrivacy, screenPrivacyAhead, screenPrivacyNext } from '../privacy.js';
import { privatizeEvents } from '../core/privacy.js';
import { shiftStrips } from '../core/shiftsCore.js';
import { hash } from '../lib/text.js';
import { allowDisplayToggle, familyQrUrl, trustedDisplay } from '../family.js';
import { haStreamHello, haStreamClose } from './ha.js';
import { valuesStreamHello } from '../values.js';
import { todoTasks, toggleTask } from '../microsoftTodo.js';
import { listsRev } from '../lists.js';
import { listsDisplayRouter } from './lists.js';
import { jsonOnly } from './family.js';
import { calendarEditOf } from './calendars.js';
import { editableEvents } from '../calendarWrite.js';
import { menuOpens } from '../core/carousels.js';
import { displayTouch } from '../core/touchCore.js';
import { pinBlock } from '../touchPin.js';
import { mayKeep } from '../offline.js';

/** How long the display's price request waits for a first fetch of grid tariffs (its own timeout is 15 s). */
const GRID_WAIT_MS = 5_000;
/** Privacy of a screen as displayConfig() takes it ({ status, next, ahead }). */
const privacyOf = (cfg, screen) => ({ status: screenPrivacy(cfg, screen), next: screenPrivacyNext(cfg, screen), ahead: screenPrivacyAhead(cfg, screen) });

/** GET /api/display/config payload for `screenKey` (screen or carousel slug or id; empty → default screen). */
export function displayConfig(cfg, screenKey) {
  return displayConfigFor(cfg, { query: { screen: screenKey } });
}

/** Display config for a request (screen or carousel bound to its key / device, else ?screen=). */
function displayConfigFor(cfg, req) {
  const { screen, carousel } = requestScreen(cfg, req);
  const calendarEdit = calendarEditOf(req, cfg, screen);
  const tasks = todoTasks(cfg);
  const out = {
    ...projectDisplayConfig(cfg, screen, {
      privacy: privacyOf(cfg, screen), carousel, familyQr: familyQrUrl(req), trusted: trustedDisplay(req), todoTasks: tasks, listsRev: listsRev(),
    }),
    // the admin's preview of settings not saved yet: a list picked there is not one this screen shows so far
    ...(req.displayAccess?.via === 'session' && req.query.preview === '1' ? { previewTasks: tasks } : {}),
    // a screen that may add and change events: where to, and whose (B1)
    ...(calendarEdit ? { calendarEdit } : {}),
    // the quick menu, the timers and what asks for the PIN (core/touchCore.js)
    ...displayTouch(cfg, screen, { pin: pinBlock(), only: menuOpens(cfg, screen, carousel, (s) => screenPrivacy(cfg, s).active) }),
  };
  return mayKeep(req.displayAccess) ? out : { ...out, offline: false };
}

/**
 * The page bootstrap of a private link (/d/<key>, server/core/bootstrap.js): what GET /api/display/config and GET
 * /api/health answer for that key, so the display draws without asking first. Null for an unknown or revoked key and
 * while the server needs setup (the page then asks as before and shows what the API says). The answer is the API's
 * own (displayConfigFor with the key's binding), so the privacy rules are the same.
 */
export function displayBootstrap(req, key, { version }) {
  if (typeof key !== 'string' || !key || key.length > 64 || needsSetup()) return null;
  // the display's own first request: the key in X-Marco-Key, no query (a keyed display never sends ?screen= at boot)
  const asked = Object.create(req);
  Object.defineProperty(asked, 'headers', { value: { ...req.headers, [KEY_HEADER]: key } });
  Object.defineProperty(asked, 'query', { value: {} });
  const access = resolveDisplayAccess(asked);
  if (!access.ok || access.via !== 'key') return null;
  Object.defineProperty(asked, 'displayAccess', { value: access });
  return {
    '/api/display/config': displayConfigFor(getConfig(), asked),
    '/api/health': healthBody({ version, lanAddresses: onThisMachine(req) ? lanAddresses() : undefined }),
  };
}

/**
 * Events as the display may see them: while the screen is private, busy / hidden calendars are filtered here,
 * before anything leaves the server (core/privacy.js), and notes only go to a screen with touch on that is not private
 * now. The admin preview iframe is a display, so it sees the same.
 */
export async function displayEvents(cfg, screen, { from, to }) {
  const r = await getEvents({ from, to, screen });
  if (!screenPrivacy(cfg, screen).active) {
    // the marks of the family's shifts on the month and week grids (family.shifts.calendar 'strip'), beside the events
    const strips = shiftStrips(cfg, screen, from, to);
    return { ...r, ...(screen?.screen?.touch === true ? {} : { events: withoutNotes(r.events) }), ...(strips ? { strips, hash: `${r.hash}s${hash(strips).slice(0, 8)}` } : {}) };
  }
  const events = withoutNotes(privatizeEvents(r.events, cfg, screen.screen.language));
  return { ...r, events, hash: `p${hash(events)}` };
}

/** The events a screen that may change events (B1) can change say so (`edit`). */
async function withEdits(r, screen, range) {
  const can = await editableEvents({ ...range, screen });
  return can.size ? { ...r, events: r.events.map((e) => (can.has(e.id) ? { ...e, edit: can.get(e.id) } : e)), hash: `e${hash([r.hash, ...can])}` } : r;
}

/**
 * Events without their notes (#51): only a touch screen opens an event to read them, and a private one never shows
 * them, so the others do not get them at all.
 */
export function withoutNotes(events) {
  if (!events.some((e) => e.description)) return events;
  return events.map((e) => {
    if (!e.description) return e;
    const out = { ...e };
    delete out.description;
    return out;
  });
}

/** The request comes from this machine (loopback, not relayed by an untrusted proxy) under an allowed host name. */
export function onThisMachine(req) {
  const ip = String(req.ip || '').replace(/^::ffff:/i, '');
  if (ip !== '::1' && !ip.startsWith('127.')) return false;
  return !untrustedProxy(req) && hostAllowed(hostnameOf(req.get('host')));
}

export function publicRouter({ version }) {
  const r = Router();
  const noStore = (req, res, next) => { if (!res.get('cache-control')) res.set('cache-control', 'private, no-store'); next(); };
  r.use(noStore);

  // A display opened on the server itself (a kiosk on http://localhost) gets this machine's LAN addresses, so its
  // pairing screen can say where other devices reach the admin. Nobody else gets them.
  r.get('/health', (req, res) => res.json(healthBody({
    version, lanAddresses: onThisMachine(req) ? lanAddresses() : undefined, ...(ingressOf(req) ? { displayOrigin: screensOrigin(), adminOrigin: publicOrigin() || screensOrigin() } : {}),
  })));

  r.get('/display/config', (req, res) => res.json(displayConfigFor(getConfig(), req)));

  // A tap on a to-do: one of Marco's own, or a Microsoft To Do, Google Tasks or Todoist task (microsoftTodo.js). Only screens that show the to-do list with
  // their touch setting on, not private, from a display that may tap (the rules of routines ticked on a TV, family.js),
  // and only a task this server shows right now. { id, done } → { ok, moved? } (moved: a recurring Todoist task went
  // on to its next date, it is not struck through) | 403 touch_off | 403 read_only | 404 not_found
  // | 409 microsoft_reconnect / google_reconnect / todoist_reconnect / ha_reconnect | 429 rate_limited
  // | 502 microsoft_unavailable / google_unavailable / todoist_unavailable / ha_unavailable
  r.post('/display/todo/toggle', jsonOnly, async (req, res, next) => {
    try {
      const cfg = getConfig();
      const { screen, empty } = requestScreen(cfg, req);
      if (empty || !todoTouch(screen, screenPrivacy(cfg, screen).active, trustedDisplay(req))) {
        return res.status(403).json({ error: 'touch is off on this screen', code: 'touch_off' });
      }
      if (!allowDisplayToggle(screen.id)) {
        res.set('retry-after', '60');
        return res.status(429).json({ error: 'too many changes, wait a minute', code: 'rate_limited' });
      }
      const b = req.body && typeof req.body === 'object' && !Array.isArray(req.body) ? req.body : {};
      const out = await toggleTask(cfg, b.id, b.done === true, { screen, req });
      if (out.ok) return res.json(out.moved ? { ok: true, moved: true } : { ok: true });
      if (out.provider === 'local') return res.status(500).json({ error: 'the change could not be saved', code: 'save_failed' });
      const who = { google: 'Google', todoist: 'Todoist', ha: 'Home Assistant' }[out.provider] || 'Microsoft';
      const fail = {
        not_found: [404, 'this task is not on the list any more'], read_only: [403, 'this list can only be read'],
        reconnect: [409, `the ${who} account must be connected again`], unavailable: [502, `${who} did not answer`],
      }[out.error];
      const code = ['reconnect', 'unavailable'].includes(out.error) ? `${['google', 'todoist', 'ha'].includes(out.provider) ? out.provider : 'microsoft'}_${out.error}` : out.error;
      res.status(fail[0]).json({ error: fail[1], code });
    } catch (err) {
      next(err);
    }
  });

  // adding to a list this screen shows (routes/lists.js)
  r.use(listsDisplayRouter({ jsonOnly }));

  r.get('/events', async (req, res, next) => {
    try {
      const tz = getConfig().datetime.timezone;
      const today = localDate(new Date(), tz);
      let from = isDateStr(req.query.from) ? req.query.from : addDays(today, -7);
      let to = isDateStr(req.query.to) ? req.query.to : addDays(today, 42);
      if (to < from) return res.status(400).json({ error: '`to` must be >= `from`' });
      // Keep the (unauthenticated) window near today: limits Google refetches and recurrence expansion.
      const minDate = addDays(today, -366);
      const maxDate = addDays(today, 731);
      if (from < minDate) from = minDate;
      if (to > maxDate) to = maxDate;
      if (from > maxDate) from = maxDate;
      if (to < from) to = from;
      if (daysBetween(from, to) > 400) to = addDays(from, 400);
      const cfg = getConfig();
      const { screen } = requestScreen(cfg, req);
      const out = await displayEvents(cfg, screen, { from, to });
      res.json(calendarEditOf(req, cfg, screen) ? await withEdits(out, screen, { from, to }) : out);
    } catch (err) {
      next(err);
    }
  });

  r.get('/weather', async (req, res) => {
    try {
      const screen = requestScreen(getConfig(), req).screen;
      res.json(await getWeather({ lang: screen.screen.language, screen }));
    } catch (err) {
      res.status(502).json({ error: err.message });
    }
  });

  // Electricity prices of one zone (the 'prices' widget). Any known zone: the admin preview shows unsaved widgets, and
  // every zone is one cache entry refreshed a few times a day whoever asks (server/prices.js).
  r.get('/display/prices', async (req, res, next) => {
    try {
      const zone = typeof req.query.zone === 'string' ? req.query.zone : '';
      if (!priceZone(zone)) return res.status(400).json({ error: 'invalid_zone' });
      // &grid=<company>: the Danish grid tariffs of the zone's hours too (server/tariffs.js), a company of that zone
      const grid = typeof req.query.grid === 'string' ? req.query.grid : '';
      if (grid && gridCompany(grid)?.zone !== zone) return res.status(400).json({ error: 'invalid_grid' });
      const out = await getPrices(zone);
      // a first fetch of the tariffs (one call per code, spaced out) never holds up the prices: after 5 s the screen
      // gets them without tariffs and a note, and has them on its next ask
      if (grid) out.grid = await getGridTariffs(grid, zone, { wait: GRID_WAIT_MS });
      res.json(out);
    } catch (err) {
      if (err instanceof PricesError) return res.status(502).json({ error: err.code });
      next(err);
    }
  });

  // Live travel times (server/commute.js) of a commute widget, by widget id (?id=), or of a Trayectos card of a
  // Personalizado screen, by item id (?item=). Only one the requesting screen shows now: a saved widget placed on it
  // (its 'widget' layout or a Personalizado item; displayWidgets, so nothing while the screen is private), or a card
  // on it, in a Rotativa or a group, not hidden, its schedule and its condition on, the screen not private. The
  // routes and the refresh come from the saved widget or card, never from the request: each refresh is a paid Google
  // request with the owner's key. ?v= (the widget's version, the card's sig) must match the saved one: 409 'unsaved'
  // is the admin preview of a changed widget or card. Unknown, not shown or private: 404, and Google is not asked.
  r.get('/display/commute', async (req, res, next) => {
    try {
      res.set('cache-control', 'no-store');
      const cfg = getConfig();
      const tz = cfg.datetime.timezone;
      const v = typeof req.query.v === 'string' ? req.query.v : '';
      if (req.query.item !== undefined) {
        const item = typeof req.query.item === 'string' ? req.query.item : '';
        if (!CANVAS_ID_RE.test(item)) return res.status(404).json({ error: 'not_found' });
        const { screen } = requestScreen(cfg, req);
        if (screenPrivacy(cfg, screen).active) return res.status(404).json({ error: 'not_found' });
        const card = commuteCardOf(screen, item, { tz });
        if (!card || hiddenItems(cfg, screen).has(item)) return res.status(404).json({ error: 'not_found' });
        if (v && v !== commuteSig(card.props)) return res.status(409).json({ error: 'unsaved' });
        const { routes, refreshMin, showRouteSummary } = card.props;
        return res.json(await getCommute(routes, { tz, refreshMin, showRouteSummary: showRouteSummary !== false }));
      }
      const id = typeof req.query.id === 'string' ? req.query.id : '';
      const { screen } = requestScreen(cfg, req);
      const shown = id ? displayWidgets(cfg, screen, { isPrivate: screenPrivacy(cfg, screen).active }).find((w) => w.id === id && w.type === 'commute') : null;
      const def = shown ? cfg.widgets.find((w) => w.id === id) : null;
      if (!shown || !def?.options?.commute) return res.status(404).json({ error: 'not_found' });
      if (v && v !== shown.v) return res.status(409).json({ error: 'unsaved' });
      const { routes, refreshMin, showRouteSummary } = def.options.commute;
      res.json(await getCommute(routes, { tz, refreshMin, showRouteSummary: showRouteSummary !== false }));
    } catch (err) {
      next(err);
    }
  });

  r.get('/news', async (req, res, next) => {
    try {
      res.json(await getNews());
    } catch (err) {
      next(err);
    }
  });

  r.get('/photos', async (req, res, next) => {
    try {
      const cfg = getConfig();
      const { screen } = requestScreen(cfg, req);
      const after = typeof req.query.after === 'string' ? req.query.after : '';
      // ?for=<card id>|sidebar: the photos of one Personalizado photo card or of the sidebar's photo (#41), read from
      // that card's saved settings (core/screens.js photoTarget); the display never names a source, a file or a URL
      const forId = req.query.for;
      if (forId !== undefined && !isPhotoFor(forId)) return res.status(400).json({ error: 'invalid_for' });
      const t = forId === undefined ? { key: screen.id, block: screen.background, rules: screen.background.rules } : photoTarget(screen, forId);
      if (!t) return res.status(404).json({ error: 'photo_card_not_found' });
      // Privacy mode with "hide photos": stock photos only, gallery file names never reach the display.
      const hide = screen.privacy?.hidePhotos && screenPrivacy(cfg, screen).active;
      const background = hide ? { ...t.block, source: 'stock' } : t.block;
      // a special background rule that holds now (core/bgRules.js) brings its own photos; privacy still wins.
      // `rule` is only a signature, so the display knows when to change the photo at once (never the rule itself).
      const rule = hide ? null : await activeBackgroundRule(cfg, screen, new Date(), t.rules);
      const { photos, fromRule } = await photoBatch(Number(req.query.count) || 20, background, { key: hide ? `${t.key}|private` : t.key, after: hide ? '' : after, rule, stills: req.query.stills === '1' });
      // while the rule's own photos show, its pace (#45): only a number, never the rule
      res.json({ photos, rule: backgroundRuleSig(rule), ...(fromRule && rule.intervalSec ? { intervalSec: rule.intervalSec } : {}) });
    } catch (err) {
      next(err);
    }
  });

  // Poll channel for displays without a stream: GET /api/display/poll?client=&cursor=&rev=&hidden= (docs/API.md).
  r.get('/display/poll', (req, res) => res.json(pollDisplay(req)));

  // SSE: GET /api/stream?screen=<slug|id>&client=<clientId>[&k=<key|device token>] (docs/ARCHITECTURE.md).
  r.get('/stream', sseHandler({
    init: streamInit, hello: streamHello,
    onClose: (client) => {
      onStreamClose(client);
      haStreamClose(client);
    },
    onOpen: (client, req) => {
      onStreamOpen(client, req);
      haStreamHello(client);
      valuesStreamHello(client);
    },
  }));
  return r;
}
