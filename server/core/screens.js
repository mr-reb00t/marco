// Screen profiles (F1): resolve ?screen=, project the v2 config into the flat per-screen view that the display
// (and the legacy single-screen code paths) understand. Pure functions. See docs/API.md and docs/ARCHITECTURE.md.
// Mirror for the admin panel: web/shared/screens.ts (keep both in sync).
import { SCREEN_SPLIT_KEYS, SCREEN_ONLY_KEYS, LOCAL_SOURCE_ID, BIRTHDAYS_SOURCE_ID, SHIFTS_SOURCE_ID } from './defaults.js';
import { displayPrivacy, sourcePrivacyMode } from './privacy.js';
import { showsFamilyQr } from './familyCore.js';
import { carouselBlock } from './carousels.js';
import { canvasCards, canvasWidgetIds, projectCanvas, sidebarOwnBlock } from './canvasCore.js';
import { LOCAL_TODO_LIST, ownListsOf, pickedLists, shownTodoViews, todoListNames } from './todoCore.js';
import { boardOf, listsOf, listView } from './listsCore.js';
import { isOwnPhotoSource, photoSourceSig, pickedFiles, rulesAlbumIds, rulesGalleryFiles, withoutFolders } from './photoSource.js';
import { displayCommuteOptions } from './commuteCore.js';
import { AMBIENT_PRESETS, ambientVideoBlock } from './ambientCore.js';
import { isVideoFile, videoBlockPlaysFile } from './videoCore.js';
import { wantsVideos } from './clipsCore.js';
import { SHIFTS_COLOR, shiftsInCalendar } from './shiftsCore.js';
import { t } from './lib/i18n.js';

/** Default screen profile (cfg.defaultScreen, falling back to the first one). */
export function defaultScreen(cfg) {
  return cfg.screens.find((s) => s.id === cfg.defaultScreen) || cfg.screens[0];
}

/**
 * Find a screen by slug (case-insensitive) or id. Returns { screen, fallback } where `fallback` is true when
 * `key` was given but matched nothing (the default screen is returned then). Empty key → default, fallback false.
 */
export function resolveScreen(cfg, key) {
  const k = typeof key === 'string' ? key.trim().toLowerCase() : '';
  if (!k) return { screen: defaultScreen(cfg), fallback: false };
  const hit = cfg.screens.find((s) => s.slug === k || s.id.toLowerCase() === k);
  return hit ? { screen: hit, fallback: false } : { screen: defaultScreen(cfg), fallback: true };
}

/**
 * Flat (v1-shaped) view of one screen: global sections merged with that screen's per-screen sections.
 * `screen.name` = profile name. Includes every global key too (localEvents, birthdays, …).
 */
export function flatView(cfg, screen) {
  const out = {};
  for (const [k, v] of Object.entries(cfg)) if (k !== 'screens') out[k] = v;
  for (const k of SCREEN_ONLY_KEYS) out[k] = screen[k];
  out.screen = { name: screen.name, ...screen.screen };
  for (const k of Object.keys(SCREEN_SPLIT_KEYS)) out[k] = { ...cfg[k], ...screen[k] };
  out.screenId = screen.id;
  out.slug = screen.slug;
  return out;
}

/** Enabled calendar sources visible on a screen, including the built-in local/birthdays pseudo-sources. */
export function screenSourceIds(cfg, screen) {
  const ids = [
    ...cfg.calendar.sources.filter((s) => s.enabled).map((s) => s.id),
    ...(cfg.localEvents.enabled ? [LOCAL_SOURCE_ID] : []),
    ...(cfg.birthdays.enabled ? [BIRTHDAYS_SOURCE_ID] : []),
    ...(shiftsInCalendar(cfg, 'events') ? [SHIFTS_SOURCE_ID] : []),
  ];
  if (!screen) return ids;
  if (!screen.calendar.enabled) return [];
  const only = screen.calendar.sourceIds;
  return Array.isArray(only) ? ids.filter((id) => only.includes(id)) : ids;
}


/**
 * Public projection of every source (incl. pseudo-sources) as sent to the display legend. While the screen is private,
 * the calendars it hides are left out: their name says what they are for.
 */
export function publicSources(cfg, screen, { isPrivate = false } = {}) {
  const visible = new Set(screenSourceIds(cfg, screen));
  const all = [
    ...cfg.calendar.sources.map(({ id, name, color, emoji, kind }) => ({ id, name, color, emoji, kind })),
    { id: LOCAL_SOURCE_ID, name: cfg.localEvents.name, color: cfg.localEvents.color, emoji: cfg.localEvents.emoji, kind: 'generic' },
    { id: BIRTHDAYS_SOURCE_ID, name: cfg.birthdays.name, color: cfg.birthdays.color, emoji: cfg.birthdays.emoji, kind: 'birthdays' },
    { id: SHIFTS_SOURCE_ID, name: t('shifts', screen?.screen?.language), color: SHIFTS_COLOR, emoji: '', kind: 'generic' },
  ];
  // Pseudo-sources without any item are left out of the legend.
  const empty = new Set([
    ...(cfg.localEvents.items.length ? [] : [LOCAL_SOURCE_ID]),
    ...(cfg.birthdays.items.length ? [] : [BIRTHDAYS_SOURCE_ID]),
  ]);
  return all.filter((s) => visible.has(s.id) && !empty.has(s.id) && !(isPrivate && sourcePrivacyMode(cfg, s.id) === 'hide'));
}

/** Schedules (F5) that target a screen (enabled; empty screenIds = all screens). */
export function screenSchedules(cfg, screen) {
  return cfg.schedules.items.filter((m) => m.enabled && (!m.screenIds.length || m.screenIds.includes(screen.id)));
}

/**
 * The `family` block of the display config: what the kids layouts need to know before asking for the family state
 * (GET /api/display/family). `qrUrl` = the family page (familyQr, from server/family.js; the cloud passes its own) when the screen shows the QR, has a
 * kids layout and is not private. While private there are no stars and no touch.
 */
export function displayFamilyBlock(cfg, screen, priv, familyQr = null) {
  const fam = cfg.family;
  const sf = screen.family || {};
  const on = Boolean(fam?.enabled);
  return {
    enabled: on,
    mealsEnabled: Boolean(on && fam.meals?.enabled),
    showPoints: Boolean(on && fam.showPoints && !priv),
    // ticking follows the screen's Touch screen switch too (#51)
    touch: Boolean(on && (sf.touch || screen?.screen?.touch === true) && !priv),
    qrUrl: on && sf.showQr !== false && !priv && familyQr && showsFamilyQr(screen) ? familyQr : null,
    privacy: fam?.privacy === 'hide' ? 'hide' : 'initials',
  };
}

/** The screen shows the to-do list: its own switch, or a to-do card on a Personalizado screen. */
export function showsTodo(screen) {
  if (screen?.todo?.enabled) return true;
  return screen?.layout?.preset === 'canvas' && (screen.canvas?.items ?? []).some((it) => it?.kind === 'todo');
}

/**
 * The to-do lists a screen draws now or may draw without asking again (a card in a Rotativa, one with a schedule or a
 * condition): `views`, its surfaces; `own`, every own list; `show` and `add`, the ids of the own lists it shows and may
 * add to (core/todoCore.js ownListsOf); `has(id)`, whether it shows the list `id`, an own one or one of another app.
 */
export function screenTodoLists(cfg, screen) {
  const views = shownTodoViews(screen, screen.layout?.preset === 'canvas' ? canvasCards(screen.canvas?.items) : []);
  const own = listsOf(cfg.todo);
  const { show, add } = ownListsOf(views, own);
  const picks = views.map(pickedLists);
  return { views, own, show, add, has: (id) => show.has(id) || (!own.some((b) => b.id === id) && picks.some((p) => !p || p.has(id))) };
}

/**
 * To-do tasks may be ticked on this screen: it shows the to-do list and touch is on (its *Touch screen* switch, or
 * screen.family.touch "check off by touching this screen"), it is not private, and the display may tap (`trusted`
 * false: open mode from outside the local network).
 */
export function todoTouch(screen, isPrivate, trusted) {
  return Boolean(showsTodo(screen) && (screen?.family?.touch || screen?.screen?.touch === true) && !isPrivate && trusted !== false);
}

/** Short, stable hash of a string (FNV-1a, 32 bits, hex). Plain JS: the admin bundles this file (livePreview.ts). */
function shortHash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** What changes when a saved widget changes in a way the display must load again (its `v`). */
export const widgetVersion = (w) => shortHash(JSON.stringify(
  w.type === 'currency' || w.type === 'value'
    ? [w.type]
    : w.type === 'prices'
      ? [w.type, w.options.prices?.zone, ...(w.options.prices?.tariff === 'grid' ? [w.options.prices.grid] : [])]
      // the whole options (addresses too) go into the hash, so any saved change reloads the card; only the 8 hex
      // digits leave the server, never the addresses
      : w.type === 'commute'
        ? [w.type, w.options.commute]
        : [w.type, w.options.url, w.options.refreshSec, w.options.bust],
));

/**
 * Widgets a screen shows, in display form. `widgetSrc(w)` = what the display loads: the URL itself on a server whose
 * TVs load widgets directly (default), or a route of this server (Marco Cloud). None while private.
 * The 'widget' layout's widget comes first, with place 'full'; then the screen's placements in order; then the widgets
 * a Personalizado screen shows ('widget' items), with place 'canvas'.
 */
export function displayWidgets(cfg, screen, { isPrivate = false, widgetSrc = null } = {}) {
  if (isPrivate) return [];
  const defs = new Map((Array.isArray(cfg.widgets) ? cfg.widgets : []).map((w) => [w.id, w]));
  const one = (w, place, corner, size) => (w.type === 'value'
    // pushed values (#34): the display draws them from the values feed of its screen (only these keys reach it)
    ? { id: w.id, type: w.type, name: w.name, place, corner, size, refreshSec: 0, fit: 'contain', bust: false, src: '', via: 'direct', v: widgetVersion(w), value: structuredClone(w.options.value) }
    : w.type === 'currency'
    // exchange rates: the display asks this server for them (GET /api/display/currency) and draws them itself; the
    // options go through update(), so `v` stays the same when they change
    ? { id: w.id, type: w.type, name: w.name, place, corner, size, refreshSec: 0, fit: 'contain', bust: false, src: '', via: 'direct', v: widgetVersion(w), currency: structuredClone(w.options.currency) }
    : w.type === 'prices'
    // the display asks this server for the zone's prices (GET /api/display/prices) and draws them itself
    ? { id: w.id, type: w.type, name: w.name, place, corner, size, refreshSec: 0, fit: 'contain', bust: false, src: '', via: 'direct', v: widgetVersion(w), prices: { ...w.options.prices } }
    : w.type === 'commute'
      // travel times: the display asks this server by widget id (GET /api/display/commute) and draws them itself. It
      // gets what the card draws (route ids, names, modes), never the addresses or the schedule.
      ? { id: w.id, type: w.type, name: w.name, place, corner, size, refreshSec: 0, fit: 'contain', bust: false, src: '', via: 'direct', v: widgetVersion(w), commute: displayCommuteOptions(w.options.commute) }
      : {
          id: w.id, type: w.type, name: w.name, place, corner, size,
          refreshSec: w.options.refreshSec, fit: w.options.fit, bust: w.options.bust,
          src: widgetSrc ? widgetSrc(w) : w.options.url,
          via: widgetSrc ? 'proxy' : 'direct',
          v: widgetVersion(w),
        });
  const out = [];
  const full = screen.layout?.preset === 'widget' ? defs.get(screen.layout.widgetId) : null;
  if (full) out.push(one(full, 'full', 'br', 'l'));
  for (const p of Array.isArray(screen.widgets) ? screen.widgets : []) {
    const w = defs.get(p.widgetId);
    if (w) out.push(one(w, p.place, p.corner, p.size));
  }
  for (const id of canvasWidgetIds(screen, { tz: cfg.datetime?.timezone || 'UTC' })) {
    const w = defs.get(id);
    if (w && !out.some((o) => o.id === id && o.place === 'canvas')) out.push(one(w, 'canvas', 'br', 'm'));
  }
  return out;
}

/**
 * GET /api/display/config payload for one screen (no secrets, no HA entity ids, no URLs except two: the family page's,
 * which the TV draws as a QR code, and the widgets' addresses on a server whose TVs load them directly).
 * `privacy` = { status, next, ahead } from core/privacy.js (privacyStatus, privacyNextChange, privacyAhead); absent = not private.
 * While private with `hidePhotos`, the background only uses stock photos.
 * `carousel` = the carousel this display runs (the screen is one of its members), else null: the payload then says
 * which carousel (`target`, `carousel`) so the display can rotate through its screens.
 * `familyQr` = the family page URL (family.js familyQrUrl), or null without a family link.
 * `widgetSrc` = how the display loads widgets (displayWidgets): null = the URL itself.
 * `canvasKinds` / `haControls` = what a Personalizado screen may show on this server (core/canvasCore.js projectCanvas).
 * `trusted` = false for a display that may not tap (open mode from outside the local network): no navigation taps.
 * `todoTasks` = the open tasks of the lists of other apps (todo.lists), as to-do items: shown after the typed ones. Only
 *   those of the lists this screen shows go out, and never the account or the list id.
 * `listsRev` = the version of the household's own lists on a server that can add to them from a screen (server/lists.js).
 */
export function displayConfig(cfg, screen, { privacy = null, carousel = null, familyQr = null, widgetSrc = null, canvasKinds, haControls, trusted, todoTasks = [], listsRev = null } = {}) {
  const f = flatView(cfg, screen);
  const priv = displayPrivacy(screen, privacy?.status, privacy?.next ?? null, privacy?.ahead ?? null);
  // the special background rules stay on the server (their words name events): /api/photos applies them. The display
  // only learns that there are some (`special`), so it asks for its photos again when the events or the day change.
  const { rules, ...rest } = withoutFolders(f.background);
  const bg = Array.isArray(rules) && rules.length ? { ...rest, special: true } : rest;
  const hidden = priv.active && screen.privacy?.hidePhotos;
  const background = hidden && bg.source !== 'stock' ? { ...bg, source: 'stock' } : { ...bg };
  // nor the video behind the calendar
  if (hidden && bg.ambient === 'video') background.ambient = 'none';
  if (background.ambient !== 'video') delete background.ambientVideo;
  const { sources, sourceIds, ...cal } = f.calendar;
  const { haWeatherEntity, haIndoorTempEntity, haIndoorHumidityEntity, ...weather } = f.weather;
  const todoTaps = todoTouch(screen, priv.active, trusted);
  // Marco's own to-dos can always be ticked (`tick`); `todo.touch` says whether this screen may (#51)
  // Only the lists this screen shows go out, the own shopping lists with their aisles (core/listsCore.js)
  const shown = screenTodoLists(cfg, screen);
  const boards = shown.own.filter((b) => b.id !== LOCAL_TODO_LIST && shown.show.has(b.id));
  const todoItems = [
    ...(shown.has(LOCAL_TODO_LIST) ? f.todo.items.filter((i) => boardOf(i) === LOCAL_TODO_LIST).map((i) => ({ ...i, list: LOCAL_TODO_LIST, tick: true })) : []),
    ...boards.flatMap((b) => listView(cfg.todo, b.id, { lang: screen.screen?.language }).map((i) => ({ ...i, list: b.id, tick: true }))),
    ...todoTasks.filter((i) => shown.has(i.list)),
  ];
  return {
    revision: cfg.revision,
    screenId: screen.id,
    slug: screen.slug,
    // (the owner's HTML may show anything)
    screen: priv.active && f.screen.overlays?.length ? { ...f.screen, overlays: [] } : f.screen,
    layout: f.layout,
    background,
    calendar: { ...cal, sources: publicSources(cfg, screen, { isPrivate: priv.active }) },
    datetime: f.datetime,
    weather,
    news: { enabled: f.news.enabled, rotateSec: f.news.rotateSec },
    // touch: tasks with `tick` may be marked done by touching this screen (todoTouch; never while private or on a
    // display that may not tap): Marco's own to-dos (#51) and Microsoft To Do / Google Tasks tasks of an account
    // that may write. Each item says its list (core/todoCore.js); listIds, title, icon and filter are the screen's own
    // to-do settings, listNames the names its headings use.
    todo: {
      enabled: f.todo.enabled,
      items: todoItems,
      touch: todoTaps && todoItems.some((x) => x.tick),
      listIds: f.todo.listIds ?? null, title: f.todo.title ?? '', icon: f.todo.icon ?? '', filter: f.todo.filter ?? 'all',
      ...(f.todo.add ? { add: true } : {}), ...(f.todo.look ? { look: f.todo.look } : {}),
      listNames: todoListNames(cfg, shown.views),
      // own lists besides the one of always: their emojis, which are shopping lists, and the ones a tap may add to
      ...(boards.length ? {
        listIcons: Object.fromEntries(boards.filter((b) => b.emoji).map((b) => [b.id, b.emoji])),
        shopping: boards.filter((b) => b.kind === 'shopping').map((b) => b.id),
      } : {}),
      ...(todoTaps && screen.screen?.touch === true && listsRev !== null && shown.add.size ? { addTo: [...shown.add] } : {}),
      ...(listsRev === null ? {} : { rev: listsRev }),
    },
    message: f.message,
    countdowns: { enabled: f.countdowns.enabled, max: f.countdowns.max },
    alerts: f.alerts,
    schedules: screenSchedules(cfg, screen).map(({ screenIds, ...m }) => m),
    privacy: priv,
    family: displayFamilyBlock(cfg, screen, priv.active, familyQr),
    widgets: displayWidgets(cfg, screen, { isPrivate: priv.active, widgetSrc }),
    // the Personalizado layout's widgets (null on every other layout)
    canvas: projectCanvas(screen, {
      isPrivate: priv.active, canvasKinds, haControls, tz: cfg.datetime?.timezone || 'UTC', haOff: !cfg.homeassistant?.enabled,
      members: (cfg.family?.members ?? []).map((m) => ({ id: m.id, calendarId: m.calendarId ?? null })),
      screens: (cfg.screens ?? []).map((x) => ({ id: x.id, name: x.name })), trusted, cameras: cfg.cameras ?? [], south: Number(cfg.weather?.lat) < 0,
    }),
    // what the display is bound to: this screen, or a carousel that shows it among others
    target: carousel
      ? { id: carousel.id, kind: 'carousel', slug: carousel.slug, name: carousel.name }
      : { id: screen.id, kind: 'screen', slug: screen.slug, name: screen.name },
    carousel: carousel ? carouselBlock(cfg, carousel) : null,
    // the Vídeos layout's settings (its playlist comes from GET /api/display/videos)
    ...(screen.layout?.preset === 'video' && screen.video ? { video: { ...screen.video } } : {}),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Videos (self-hosted only, core/videoCore.js)

/**
 * The video settings a screen plays: [{ key, block }], the Vídeos layout's (key '') and each Vídeo card shown on a
 * Personalizado screen (key = card id), and the one behind the calendar (key 'ambient'). Media access and GET /api/display/videos
 * read this list.
 */
export const AMBIENT_KEY = 'ambient';
export function screenVideoBlocks(screen) {
  const out = [];
  if (screen?.layout?.preset === 'video' && screen.video) out.push({ key: '', block: screen.video });
  if (screen?.layout?.preset === 'canvas') {
    for (const it of canvasCards(screen.canvas?.items)) if (it.kind === 'video' && !it.hidden && it.props) out.push({ key: it.id, block: it.props });
  }
  const { ambient, ambientVideo } = screen?.background ?? {};
  const preset = screen?.layout?.preset;
  const behind = ambient === 'video' && AMBIENT_PRESETS.includes(preset) && (preset !== 'canvas' || screen.canvas?.background === 'ambient') ? ambientVideoBlock(ambientVideo) : null;
  if (behind) out.push({ key: AMBIENT_KEY, block: behind });
  return out;
}

/** True when one of `screens` (displayAccess.js mediaScreens; null = no limit) plays the local video `file`. */
export const screensPlayVideoFile = (screens, file) => screens === null || screens.some((s) => screenVideoBlocks(s).some((x) => videoBlockPlaysFile(x.block, file)));

/** The Immich albums the video settings of `screens` play. */
export function screensVideoAlbums(screens) {
  const out = new Set();
  for (const s of screens) for (const x of screenVideoBlocks(s)) if (x.block.source === 'immich') for (const a of x.block.immichAlbumIds ?? []) out.add(a);
  return [...out];
}

// ---------------------------------------------------------------------------------------------------------------
// Photo options of the photo cards and the sidebar (#41, core/photoSource.js)

const PHOTO_FOR_RE = /^(sidebar|[A-Za-z0-9_-]{1,64})$/;
/** A valid `for` of GET /api/photos: 'sidebar' or a card id. */
export const isPhotoFor = (v) => typeof v === 'string' && PHOTO_FOR_RE.test(v);

/**
 * Every photo option block stored on a screen, whatever its mode and whether it shows now: [{ id, block }] with the
 * card id or 'sidebar'. For imports and migrations (Marco Cloud turns Immich blocks into stock with it).
 */
export function allPhotoSources(screen) {
  const out = [];
  const cv = screen?.canvas;
  for (const it of canvasCards(cv?.items)) if (it.kind === 'photo' && it.props?.photoSource && typeof it.props.photoSource === 'object') out.push({ id: it.id, block: it.props.photoSource });
  if (cv?.sidebar?.photoSource && typeof cv.sidebar.photoSource === 'object') out.push({ id: 'sidebar', block: cv.sidebar.photoSource });
  return out;
}

/**
 * The sidebar shows its own photos: a Personalizado screen whose sidebar is filled with a photo of its own and no
 * photo card fills it (canvasCore sidebarOwnBlock, as the display decides; the landscape places).
 */
function sidebarOwn(screen) {
  return screen?.layout?.preset === 'canvas' && !!sidebarOwnBlock(screen.canvas);
}

/** The photo cards of a screen with photos of their own (shown ones; inside a Rotativa too). */
function ownCards(screen) {
  if (screen?.layout?.preset !== 'canvas') return [];
  return canvasCards(screen.canvas?.items).filter((it) => it.kind === 'photo' && !it.hidden && isOwnPhotoSource(it.props?.photoSource));
}

/**
 * The photo settings a screen's displays may show: [{ key, block }], its Fondo first (key ''), then each photo card
 * and the sidebar with photos of their own (key = card id or 'sidebar'). Media access (gallery files, Immich assets)
 * and the special backgrounds' live check read this list.
 */
export function screenPhotoBlocks(screen) {
  const out = [{ key: '', block: screen?.background ?? {} }];
  for (const it of ownCards(screen)) out.push({ key: it.id, block: it.props.photoSource });
  if (sidebarOwn(screen)) out.push({ key: 'sidebar', block: screen.canvas.sidebar.photoSource });
  return out;
}

/**
 * The screen, as it is saved, still plays the video `name` (a library file, or the id of a video of Immich or a folder) there:
 * 'ambient', 'videos' or 'photos' (core/videoProblems.js). Which videos an album or a folder has is not known here.
 */
export function screenPlaysVideo(screen, { name, where }) {
  if (where === 'photos') {
    const moves = (b) => ['immich', 'folder'].includes(b?.source) && wantsVideos(b.clips);
    return screenPhotoBlocks(screen).some(({ block }) => moves(block) || (Array.isArray(block.rules) && block.rules.some((r) => moves(r?.photos))));
  }
  return screenVideoBlocks(screen).some(({ key, block }) => (key === AMBIENT_KEY) === (where === 'ambient')
    && (isVideoFile(name) ? videoBlockPlaysFile(block, name) : block.source === 'immich' && (!block.assetId || block.assetId === name)));
}

// a block with photos of its choosing (#47) shows only those: they count with the rules' files below
const showsGalleryBlock = (b) => (b?.source === 'gallery' && !pickedFiles(b)) || b?.source === 'mixed';

/** Some photo setting of the screen shows the gallery (its Fondo, or a card or the sidebar with photos of their own). */
export const screenShowsGallery = (screen) => screenPhotoBlocks(screen).some((x) => showsGalleryBlock(x.block));

/**
 * Gallery files a screen shows by name: those of its special backgrounds and those its Fondo, cards or sidebar chose
 * (#47).
 */
export function screenRuleGalleryFiles(screen) {
  const out = new Set();
  for (const x of screenPhotoBlocks(screen)) for (const f of [...rulesGalleryFiles(x.block.rules), ...(pickedFiles(x.block) ?? [])]) out.add(f);
  return out;
}

/** Immich albums the special backgrounds of a screen play. */
export function screenRuleAlbumIds(screen) {
  const out = new Set();
  for (const x of screenPhotoBlocks(screen)) for (const a of rulesAlbumIds(x.block.rules)) out.add(a);
  return [...out];
}

/**
 * What GET /api/photos?for= serves: { key, block, rules } for a photo card (`forId` = its id; inside a Rotativa too)
 * or the sidebar ('sidebar'). A card or sidebar that shows the screen's photos gets the screen's (key = screen id,
 * the screen's own rotation memory); one with its own gets them with a key of its settings, so two cards with the same
 * share their rotation. null: no such photo card is shown on this screen.
 */
export function photoTarget(screen, forId) {
  const own = (block) => ({ key: `${screen.id}|own|${photoSourceSig(block)}`, block, rules: block.rules ?? [] });
  const theScreen = { key: screen.id, block: screen.background, rules: screen.background?.rules ?? [] };
  if (forId === 'sidebar') return sidebarOwn(screen) ? own(screen.canvas.sidebar.photoSource) : theScreen;
  if (screen?.layout?.preset !== 'canvas') return null;
  const card = canvasCards(screen.canvas?.items).find((it) => it.id === forId && it.kind === 'photo' && !it.hidden);
  if (!card) return null;
  return isOwnPhotoSource(card.props?.photoSource) ? own(card.props.photoSource) : theScreen;
}
