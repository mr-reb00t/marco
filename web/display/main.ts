// Wall display entry point: wires config, data polling, SSE, the ticker, widgets and WebGL layers.
// first: the path Marco is served under in the admin of Home Assistant's sidebar (shared/base.ts)
import { ownPath } from '../shared/base';
// then: nothing else runs inside another page, but in the admin's preview
import '../shared/frame';
// Self-hosted fonts (bundled by Vite): the display must render with no Internet.
import '@fontsource-variable/inter';
import '@fontsource-variable/outfit';
import '../shared/legible-font.css';
import '../shared/emoji-font.css';
import './styles.css';
import './styles-views.css';
import './styles-modern.css';
import './styles-planner.css';
import './styles-kids.css';
import './styles-canvas.css';
import './styles-ha.css';
import './styles-data.css';
import './styles-notices.css';
import './styles-canvas-room.css';
import './styles-house.css';
import './styles-canvas-mini.css';
import './styles-edit.css';
import './styles-simple-day.css';
import './styles-legible.css';
import './styles-touch.css';
import type {
  PhotoClips,
  Announcement, CountdownsResponse, DisplayConfig, EventsResponse, FamilyDisplayState, Lang, NewsResponse, NightCommand, Photo, PhotosResponse, PlannerBar, StreamHello, WeatherResponse,
} from '../shared/types';
import { addDays, LANGS } from '../shared/i18n';
import { api, ApiError, paths, prefetchJSON } from './api';
import { initTodoTaps, isListTask, todoSet } from './todoTaps';
import { initListAdd } from './listAdd';
import { closeKeyboard } from './keyboard';
import { parseColor, toHex } from './color';
import { ctx, setCtxConfig } from './ctx';
import { bareConfig, normalizeAgendaDays, normalizeConfig, normalizeWeekdays, pastOpacity } from './defaults';
import { Heartbeat, noteError } from './heartbeat';
import {
  authHeaders, clearCaches, clearDeviceToken, clientId, credential, credentialKind, getActiveScreen, homeId, isPreview, isWidgetOnly, screenKey, screenNs, setActiveScreen, setHome, setKeeps, storedDeviceToken, withScreen,
} from './identity';
import { CarouselController, emptyBundle, privateByClock, type Bundle, type BundlePart } from './carousel';
import { CarouselGesture, carouselTouch, GESTURE_SKIP, HOLD_MS, NavIdle, PRESS_RING_DELAY_MS, planNav, type CarouselTouch, type NavMemo } from './nav';
import type { NavProgress, NavSource } from './widgets/canvas/types';
import { ScreenSwitcher, type SwitchGL } from './screenSwitch';
import { isArmDesktop, isArmLinuxUA, isLowPower, isLowPowerGPU, isMaliGPU, planSwitch, type SwitchInfo, type SwitchPlan } from './switchPlan';
import { $, reducedMotion } from './dom';
import { applyLegible, easyReading, highContrast, lessMotion, onReduceMotion, pastFloor } from './legible';
import { type NEvent, normalizeEvents } from './eventModel';
import type { AmbientLayer } from './gl/ambientLayer';
import type { DissolveLayer } from './gl/dissolveLayer';
import type { LiquidGlass } from './liquidGlass';
import type { Engine } from './gl/engine';
import type { PhotoLayer } from './gl/photoLayer';
import type { PrecipLayer } from './gl/precipLayer';
import type { WeatherFxLayer } from './gl/weatherFxLayer';
import { weatherFxOf } from './icons';
import { GL_IDLE_FPS_LOW, GL_SCALE_LOW, GL_TIER_NAMES, GlTuner, parseGlScale, tierFx, type GlTier } from './glTune';
import {
  mockAnnouncements, mockCarouselConfigs, mockConfig, mockCountdowns, mockEvents, mockFamily, mockNavScreens, mockNews, mockPhotos, mockWeather, mockPlaceWeather, DEMO_SUGGEST,
} from './mock';
import { dropScreenCache, dropScreenData, loadCache, loadScreenCache, on, saveCache, saveScreenCache, set, setConfigOverlay, state, type KeptConfig } from './store';
import { dropAnswers, lastSeen, serverSeen, useOldAnswers } from './offline/answers';
import { forgetPhotos, keepScreen, leaveNothing } from './offline/keeper';
import { OfflineNote } from './offline/note';
import { detectLiveMode, startConfigPoll, startPoll, type StreamHandlers } from './live';
import { connectStream, pollUrl } from './stream';
import { current, freezeClock, onTick, setClockOffset, setTimezone, startTicker, type Tick } from './time';
import { Agenda } from './widgets/agenda';
import { Announcements, IdentifyOverlay, ScheduleBanners, serverNow, setServerNow } from './widgets/alerts';
import { AccessCodeOverlay } from './widgets/accessCode';
import { Countdowns } from './widgets/countdowns';
import { DoorbellOverlay, type DoorbellLive, type FrameSource } from './widgets/doorbell';
import { rtcPoster } from './widgets/canvas/haWebrtc';
import { mockDoorbellFrame, mockDoorbellRing } from './mockDoorbell';
import { MonthCalendar } from './widgets/calendar';
import { AUTO_WEEKS_MAX } from './cards';
import { Clock } from './widgets/clock';
import { renderMessage, renderTodo } from './widgets/extras';
import { Highlights } from './widgets/highlights';
import { News } from './widgets/news';
import { Photos, photoStats, type SlideshowPosition } from './widgets/photos';
import { calendarSheetAlpha, effectiveBackground, glassVars, normalizeGlass, photoOnWholeScreen, sidebarFillOf, sidebarOwnPhotos } from '../shared/glass';
import { OwnPhotos } from './ownPhotos';
import { Weather } from './widgets/weather';
import { screenWeather, weatherSig } from './weatherPlaces';
import { weatherPlacesOf } from '../../server/core/weatherPlaces.js';
import { type BedsideVariant, VIEW_PRESETS, Views } from './widgets/views';
import { checkSetup, showWelcome, waitForSetup } from './widgets/welcome';
import { afterPairUrl, pairHealth, pairingLang, showPairing } from './widgets/pairing';
import { showScreenMissing } from './widgets/screenMissing';
import { healthOnce, loadEmojiWebFont } from './health';
import { loadBoot, peekBoot } from './boot';
import { armBootShell, hideBootShell } from './bootShell';
import { isKidsPreset, Kids, withToggle } from './widgets/kids';
import { refreshMarquee } from './marquee';
import { CustomWidgets } from './widgets/custom';
import { VideoLayout } from './widgets/videoLayout';
import { holdVideos, setVideoVolume, videoEnv, videosSound } from './videoPlayer';
import { CareRunner } from './care';
import { ScreenDecor } from './widgets/decor';
import { Canvas, sidebarSide } from './widgets/canvas';
import { HaFeed } from './haFeed';
import { ValuesFeed } from './valuesFeed';
import { setValueSource, valueWidgetsChanged } from './widgets/values';
import { DataFeed } from './dataFeed';
import { DEMO_NOW_PLAYING_ACCOUNT, demoNowPlaying, NowPlayingFeed } from './nowPlayingFeed';
import { CommuteFeed, demoCommuteFor } from './commuteFeed';
import { HouseFeed } from './houseFeed';
import { addStrips, setStrips } from './shiftStrips';
import { demoHouse } from './mockHouse';
import { NowPlayingLine } from './widgets/nowPlayingLine';
import { demoData } from './mockData';
import { demoValues } from './mockCanvas';
import { HaTouch } from './widgets/canvas/touch';
import { CANVAS_KINDS, canvasCards, SIDEBAR_SHARE } from '../../server/core/canvasCore.js';
import { eventsWindow, nightViewOf } from '../../server/core/bootstrap.js';
import { rotatorPins, rotatorTakes } from './widgets/canvas/rotator';
import { calTouchOn, calTouchReset, calTouchSync, setCalTouchHost } from './calTouch';
import { eventEditSync, setEventEditHost } from './eventEdit';
import { initCalDrag } from './calDrag';
import { initStrokes, setStrokeHost, strokeOwns, swipeArea, touchSwitch } from './strokes';
import { closePin, withPin } from './pinPad';
import { offerUndo, setUndoToast } from './undo';
import { initMealEdit } from './mealEdit';
import { initQuick, menuScreens, quickVolume, syncQuick } from './quickMenu';
import { initTimers, openTimers, syncTimers, timersNews, timersTouch, timersUnnamed } from './timers';
import { touchScroll } from './touchScroll';
import { showPhoto } from './photoTouch';
import { clipEnv, stopClips } from './photoClip';
import { ambientMoves, setAmbientVideo } from './ambientVideo';
import { onVideoProblems, videoProblems } from './videoProblems';
import { loopEnv } from './videoLoop';
import { AMBIENT_PRESETS } from '../../server/core/ambientCore.js';
import { isTap } from './taps';
import { watchPointer } from './pointer';

const params = ctx.params;
// (first: its listeners hear a finger before the carousel's and everybody else's)
initStrokes();
if (isWidgetOnly) document.documentElement.classList.add('widget-only');
const forceDemo = params.get('demo') === '1';
watchPointer(() => calTouchOn(), forceDemo && (params.get('touch') === '1' || (!params.has('shot') && !params.has('now'))));
const lite = ctx.lite;
if (lite) document.documentElement.classList.add('lite');

// ?now=2026-10-09T10:43 → fixed clock offset (for screenshots / testing)
const nowParam = params.get('now');
if (nowParam) {
  const target = Date.parse(nowParam);
  if (Number.isFinite(target)) setClockOffset(target - Date.now());
  // &shot=1 (or &shot=<fixture> of a demo layout): the clock stands still there (screenshots, golden fixtures)
  if (Number.isFinite(target) && params.has('shot') && params.get('shot') !== '0') freezeClock(target);
}

// ---------------------------------------------------------------------------------------------
// DOM + widgets
// ---------------------------------------------------------------------------------------------
const app = $('#app');
const photoArea = $('.photo-area');
const sideEl = $('.side');
const mainEl = $('.main');
const clock = new Clock($('#clock'));
// the pills under the date: screen.highlights off ("Avisos bajo la fecha") hides them
const highlights = new Highlights($('#highlights'), { shown: () => ctx.cfg.screen.highlights !== false });
const weather = new Weather($('#weather'));
// touch (#51): a move by touch draws the grid again as the screen always does
const calendar = new MonthCalendar($('#calendar'), { redraw: () => renderCalendar(current()) });
const agenda = new Agenda($('#agenda'), { nav: true, redraw: () => renderCalendar(current()) }); // days: calendar.agendaDays
const sideAgenda = new Agenda($('#side-agenda'), { days: 3, compact: true, maxPerDay: 4, legend: false });
const news = new News($('#news'));
const photoMeta = $('.photo-meta');
const photos = new Photos(photoArea, photoMeta);
const countdowns = new Countdowns($('#countdowns'), $('#cd-strip'));
const schedules = new ScheduleBanners($('#sched'), $('#sched-strip'));
const announcements = new Announcements($('#alerts'));
const identify = new IdentifyOverlay($('#identify'));
// family access: a code for a person's phone, for two minutes (widgets/accessCode.ts)
const accessCode = new AccessCodeOverlay($('#access-code'));
/** Doorbell frames: GET /api/display/doorbell/frame (a counter keeps every answer fresh), drawn ones in the demo.
 *  404 and lost access mean there is nothing more to show for this ring. */
/**
 * Screen whose ring is on screen (a display on a carousel asks for that screen's frames, whichever screen is on
 * display). It follows the overlay: a less important alert of another member screen does not take over (#62).
 */
const doorbellScreen = (): string => doorbell?.screenId ?? '';
const doorbellFrames: FrameSource = async (n, signal) => {
  if (state.demo) return mockDoorbellFrame(n);
  const r = await fetch(withScreen(`/api/display/doorbell/frame?n=${n}`, doorbellScreen() || undefined), { headers: authHeaders(), cache: 'no-store', signal });
  if (r.status === 404 || r.status === 401 || r.status === 403) return null;
  if (!r.ok || !(r.headers.get('content-type') || '').startsWith('image/')) throw new Error(`frame: HTTP ${r.status}`);
  return r.blob();
};
/** The live picture of the camera of a ring (#57, #74), for the screen that rings; never in the preview or the demo. */
const doorbellLive: DoorbellLive = {
  on: () => !state.demo && !isPreview,
  lite: () => params.get('lite') === '1',
  rtcReady: () => typeof RTCPeerConnection === 'function' && !!streamToken,
  rtcPost: rtcPoster((step) => withScreen(`/api/display/doorbell/webrtc/${step}`, doorbellScreen() || undefined), () => streamToken),
  preview: () => isPreview,
  mjpeg: (signal) => fetch(withScreen('/api/display/doorbell/live', doorbellScreen() || undefined), { headers: authHeaders(), cache: 'no-store', signal }),
  go2rtc: (signal) => fetch(withScreen('/api/display/doorbell/go2rtc', doorbellScreen() || undefined), { headers: authHeaders(), cache: 'no-store', signal }),
};
// a ring that ends lets a carousel held by it move on right away
const doorbell = new DoorbellOverlay($('#doorbell'), doorbellFrames, (on) => {
  if (!on) carousel?.tick();
}, doorbellLive);
const views = new Views($('#view'));
// touch (#51): a tap on the photo of the Photo frame layout (not on its clock or events) opens it whole
$('#view').addEventListener('pointerup', (e) => {
  if (e.target !== e.currentTarget || !app.classList.contains('preset-photoFrame') || !calTouchOn() || !isTap(e) || (e.pointerType === 'mouse' && e.button > 0)) return;
  const s = photos.onScreen;
  if (s) showPhoto(s.src, s.p);
});
const kids = new Kids($('#kids'), (id, done, memberId) => toggleChore(id, done, memberId));
const custom = new CustomWidgets();
// the Vídeos layout (self-hosted only): the player on the whole screen
const videoLayout = new VideoLayout(app);
// the owner's HTML overlays and the seasonal decorations over the whole screen (#24, widgets/decor.ts)
const decor = new ScreenDecor();
function renderDecor(dayKey = current().dayKey): void {
  const cfg = state.config ? ctx.cfg : null;
  // private mode hides the owner's HTML (it may show anything, photos too); the built-in decorations stay
  const screen = isWidgetOnly || !cfg ? null : state.config?.privacy?.active ? { ...cfg.screen, overlays: [] } : cfg.screen;
  decor.render(screen, dayKey, {
    calm: cfg?.canvas?.perf === 'low' || reducedMotion(),
    light: document.documentElement.classList.contains('theme-light'),
    portrait: !!cfg && isPortrait(cfg),
  });
}
// Home Assistant states of the Personalizado cards (haFeed.ts): pushed as the SSE `ha` event, asked for on changes
const haFeed = new HaFeed(() => {
  syncHaTouch();
  canvasView.onData('ha');
});
// values pushed by POST /api/hooks/values for the Valor cards and the Value widgets (valuesFeed.ts): the SSE `values`
// event, asked for on changes and every 30 s on the poll channel
const valuesFeed = new ValuesFeed(() => {
  canvasView.onData('values');
  valueWidgetsChanged();
});
setValueSource(valuesFeed);
// numbers of the data cards (market, sports, stocks; dataFeed.ts): asked of this server every minute while one shows
const dataFeed = new DataFeed(() => canvasView.onData('data'));
// what the linked Spotify accounts play (nowPlayingFeed.ts): the Sonando ahora cards and the line under the clock,
// asked of this server while one shows, as often as it says
const nowPlayingFeed = new NowPlayingFeed(() => {
  canvasView.onData('nowplaying');
  renderNowPlayingLine();
});
const nowPlayingLine = new NowPlayingLine($('#nowplaying'), nowPlayingFeed);
// travel times of the Trayectos cards (commuteFeed.ts): asked of this server for each card on screen, as often as
// the card says (10 minutes at the least)
const commuteFeed = new CommuteFeed(() => canvasView.onData('commute'));
// the household cards (guest wifi, bins, notes, shifts, timetable; houseFeed.ts): one answer for the whole screen
const houseFeed = new HouseFeed(() => canvasView.onData('house'));
function renderNowPlayingLine(): void {
  const cfg = state.config ? ctx.cfg : null;
  if (nowPlayingLine.render(cfg, !!cfg && effectivePreset(cfg) === 'canvas')) refreshMarquee();
}
// taps on the Home Assistant controls (widgets/canvas/touch.ts): only on a screen that allows them, online, not
// private, never in the admin's preview (a click there would switch a real light)
haFeed.gate = () => (state.online || state.demo) && !state.config?.privacy?.active && !isPreview;
const haTouch = new HaTouch([$('#canvas'), $('#canvas-side')], haFeed, {
  dimmed: () => nightNow,
  wake: wakeFromTap,
});
function syncHaTouch(): void {
  haTouch.set(canvasView.active && haFeed.touch());
}
// the photo cards with photos of their own (#41): one list per distinct setting, refreshed with the screen's photos
const ownPhotos = new OwnPhotos({
  screen: () => getActiveScreen() || state.config?.screenId || '',
  demo: () => state.demo,
  mock: (topic) => mockPhotos(topic),
  fallback: () => state.photos,
  // the sidebar's photo with photos of its own: state.photos is its list, the Fondo's is kept apart for the cards
  fondo: () => (state.config && ctx.cfg?.background?.own ? { stockTopic: state.config.background?.stockTopic ?? '', special: !!state.config.background?.special } : null),
  changed: () => canvasView.onData('photos'),
});
/** The name of this page's live stream (`hello`), '' without one: a Home Assistant camera's WebRTC answers come on it. */
let streamToken = '';
// Personalizado (layout 'canvas'): the owner's widgets on a grid (widgets/canvas.ts)
const canvasView = new Canvas($('#canvas'), $('#canvas-side'), {
  events: () => eventsNormalized(),
  streamToken: () => streamToken,
  low: () => canvasLow(),
  calm: () => lite || ctx.cfg?.canvas?.perf === 'low',
  photoArea: () => photoArea,
  media: (boxes) => custom.setCanvasBoxes(boxes),
  // the family cards get what the kids layouts get, with the same rules (familyShown, toggleChore)
  family: () => familyShown(current()),
  toggleChore: (id, done, memberId) => toggleChore(id, done, memberId),
  redeem: (rewardId, memberId) => redeemReward(rewardId, memberId),
  announcement: () => announcements.newest(),
  morePhotos: (after) => morePhotos(after),
  ownPhotos: {
    want: (id, block) => ownPhotos.want(id, block),
    release: (id) => ownPhotos.release(id),
    more: (id, after) => ownPhotos.more(id, after),
  },
  // what the screen's weather calls for, as the photo's effect has it (renderWeather)
  weatherFx: () => {
    const cur = state.config && ctx.cfg.weather.enabled ? screenWeather()?.current : undefined;
    return cur ? weatherFxOf(cur.code, cur.isDay) : null;
  },
  ha: haFeed,
  values: valuesFeed,
  data: dataFeed,
  nowPlaying: nowPlayingFeed,
  commute: commuteFeed,
  house: houseFeed,
  nav: {
    shows: () => isPreview || !!ctx.cfg?.canvas?.taps,
    live: () => navLive(),
    carousel: () => !!carousel,
    go: (target, returnMin) => void navGo(target, returnMin),
    pause: (returnMin) => navPause(returnMin),
    paused: () => !!carousel?.paused,
    current: () => getActiveScreen() || state.config?.screenId || '',
    progress: () => navProgress(),
  } satisfies NavSource,
});
announcements.onChange = () => canvasView.onData('announcements');
announcements.onQuiet = placeQuiet;
let sideFitT: ReturnType<typeof setTimeout> | null = null;
custom.onSideChange = () => {
  if (sideFitT) clearTimeout(sideFitT);
  sideFitT = setTimeout(() => fitSide(), 50);
};
const statusDot = $('#status');
const offlineNote = new OfflineNote($('#offline-note'));
const night = $('#night');
// Screen care (care.ts): pixel shift, refresh sweep, black at night, dimmer fixed parts
const care = new CareRunner(app, {
  busy: () => announcements.count > 0 || doorbell.active || $('#identify').classList.contains('show') || $('#access-code').classList.contains('show'),
  nightBlack: () => document.documentElement.classList.contains('night-black'),
  lowPower: (on) => {
    syncEngineFps();
    holdVideos(on);
  },
});
let customStyle: HTMLStyleElement | null = null;

let nEvents: NEvent[] = [];
let nEventsKey = '';

// ---------------------------------------------------------------------------------------------
// WebGL (optional, never fatal)
// ---------------------------------------------------------------------------------------------
let engine: Engine | null = null;
let photoLayer: PhotoLayer | null = null;
let ambient: AmbientLayer | null = null;
let precip: PrecipLayer | null = null;
let wxfx: WeatherFxLayer | null = null;
let dissolve: DissolveLayer | null = null;

/**
 * The carousel screen that is about to come on (showScreen waits for its first photo and for the still copy): until
 * it is put in, answers asked for it go to its bundle only, so the screen still on display never takes its config,
 * text size or data before the switch.
 */
let switchPending = '';

/**
 * Liquid glass (screen.glass.liquid, off by default): the Modern glass cards bend what is behind them (liquidGlass.ts).
 * Turned on for a Modern screen that is not lite; turned off (or set otherwise) live, it is taken down or made again
 * with the new settings, no reload. For testing, ?glass=liquid turns it on whatever the config says, and the URL
 * tunables (refr, disp, gblur, hl, rad, lqmode, lqminfps) win over the saved values.
 */
let liquid: LiquidGlass | null = null;
let liquidKey = '';
let liquidLoad: Promise<typeof import('./liquidGlass')> | null = null;
function syncLiquid(cfg: DisplayConfig): void {
  const urlOn = params.get('glass') === 'liquid';
  const set = normalizeGlass(cfg.screen.glass).liquid;
  const on = !lite && !highContrast() && (urlOn || (set.enabled && cfg.screen.style === 'modern'));
  if (!on) {
    liquidKey = '';
    if (liquid) {
      liquid.stop();
      liquid = null;
      delete (window as unknown as { __liquid?: LiquidGlass }).__liquid;
    }
    return;
  }
  const m = params.get('lqmode');
  const mode = m === 'full' || m === 'plain' || m === 'lite' || m === 'auto' ? m : set.mode;
  const minFps = Number(params.get('lqminfps')) || undefined;
  const base = { refr: set.refraction, disp: set.dispersion, blur: set.blur, hl: set.highlight, rad: set.radius > 0 ? set.radius : null };
  const key = JSON.stringify([mode, minFps ?? 0, base]);
  // the same settings still loading
  if (!liquid && key === liquidKey) return;
  if (liquid && key === liquidKey) {
    // after the layout: the cards that blur here may have changed (no photo, light theme...)
    requestAnimationFrame(() => liquid?.reclassify());
    return;
  }
  liquidKey = key;
  liquidLoad ??= import('./liquidGlass');
  void liquidLoad.then(({ LiquidGlass, liquidParams }) => {
    // turned off or changed again while it loaded: the latest call wins
    if (liquidKey !== key) return;
    liquid?.stop();
    liquid = new LiquidGlass(app, liquidParams(params, base), { force: mode === 'auto' ? null : mode, minFps });
    liquid.start();
    (window as unknown as { __liquid?: LiquidGlass }).__liquid = liquid;
  });
}

let glLoading: Promise<void> | null = null;
/** initGL is loading three.js or starting the engine (the CSS backdrop waits for it, so it does not flash first). */
let glStarting = false;
/** three.js is loaded lazily so ?lite=1 / no-WebGL screens never download or parse it. */
function initGL(): Promise<void> {
  if (engine || lite) return Promise.resolve();
  if (glLoading) return glLoading;
  glStarting = true;
  glLoading = (async () => {
  try {
    const [{ Engine }, { PhotoLayer }, { PrecipLayer }, { AmbientLayer }, { WeatherFxLayer }, { DissolveLayer }] = await Promise.all([
      import('./gl/engine'), import('./gl/photoLayer'), import('./gl/precipLayer'), import('./gl/ambientLayer'), import('./gl/weatherFxLayer'),
      import('./gl/dissolveLayer'),
    ]);
    engine = Engine.create($('#gl') as HTMLCanvasElement);
    if (!engine) throw new Error('no webgl2');
    photoLayer = new PhotoLayer(() => photoArea);
    precip = new PrecipLayer(() => photoArea);
    wxfx = new WeatherFxLayer(() => photoArea);
    wxfx.night = nightNow;
    // at reduced resolution the drops see the photo drawn again small (no copy of the screen)
    wxfx.lensSource = photoLayer;
    // a Personalizado screen's animated background is the whole page (its sidebar too); the other layouts keep it
    // behind the calendar
    ambient = new AmbientLayer(() => (app.classList.contains('preset-canvas') ? app : mainEl));
    engine.add(ambient);
    engine.add(photoLayer);
    engine.add(precip);
    engine.add(wxfx);
    // last: the carousel dissolve draws over everything else on the canvas
    dissolve = new DissolveLayer(() => engine?.canvas ?? null);
    engine.add(dissolve);
    engine.onLost = () => {
      disableGL();
      scheduleGLRetry();
    };
    photos.setGL(photoLayer);
    document.documentElement.classList.add('gl');
    engine.start();
    // a Mali or a Pi's V3D by its name (other screens than Personalizado ask here), then the effects' resolution
    checkGPU();
    syncGLPerf();
  } catch (e) {
    console.warn('[gl] disabled', e);
    disableGL();
  } finally {
    glStarting = false;
  }
  })();
  return glLoading;
}

// Context loss / frame failure after long uptime: retry with backoff on a fresh canvas instead of staying
// in DOM-only mode until a manual reload.
let glRetries = 0;
let glRetryTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleGLRetry(): void {
  if (glRetryTimer || glRetries >= 6) return;
  const delay = Math.min(30_000 * 2 ** glRetries, 30 * 60_000);
  glRetries++;
  glRetryTimer = setTimeout(() => {
    glRetryTimer = null;
    const old = document.getElementById('gl');
    if (old) old.replaceWith(old.cloneNode(false)); // a lost context stays bound to its canvas
    glLoading = null;
    glFailed = false;
    if (state.config) applyConfig(state.config);
  }, delay);
}

function disableGL(): void {
  try {
    engine?.dispose();
  } catch { /* ignore */ }
  engine = null;
  photoLayer = null;
  ambient = null;
  precip = null;
  wxfx = null;
  dissolve = null;
  document.documentElement.classList.remove('gl', 'gl-ambient');
  photos.setGL(null);
  photos.applyConfig();
  syncAmbientCss();
}

/** The ambient effect the screen shows, drawn by WebGL or not ('none': no animated backdrop here). */
let ambientWanted: 'aurora' | 'particles' | 'none' = 'none';
/**
 * The backdrop drawn in CSS (styles.css, .amb-css): the ambient effect is on but WebGL does not draw it (lite, a
 * browser that draws in software, no WebGL, WebGL failed or its context was lost). Not while WebGL is still starting.
 */
function syncAmbientCss(): void {
  const root = document.documentElement;
  const glOn = !!engine && !!ambient && root.classList.contains('gl-ambient');
  const css = ambientWanted !== 'none' && !glOn && !glStarting && !ambientDropped;
  root.classList.toggle('amb-css', css);
  root.classList.toggle('amb-aurora', css && ambientWanted === 'aurora');
  root.classList.toggle('amb-particles', css && ambientWanted === 'particles');
}

// ---------------------------------------------------------------------------------------------
// Config application
// ---------------------------------------------------------------------------------------------
function hueShift(hex: string, deg: number): string {
  const [r, g, b] = parseColor(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0;
  const l = (max + min) / 2;
  const d = max - min;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
  }
  h = (h * 60 + deg + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255]);
}

const PRESETS = [
  'bigCalendar', 'leftRight', 'topBottom', 'bigTime', 'agenda', 'today', 'people', 'photoFrame', 'twoWeeks', 'board', 'bedside', 'planner',
  // for older people: the day in very large words (widgets/simpleDayView.ts)
  'simpleDay',
  // one widget fills the screen (widgets/custom.ts)
  'widget',
  // Vídeos (widgets/videoLayout.ts): videos on the whole screen
  'video',
  // kids layouts (widgets/kids.ts): Modern style only
  'kidsRoutines', 'kidsFamily', 'kidsMeals',
  // Personalizado (widgets/canvas.ts): Modern style only
  'canvas',
];
/** Newer layouts built on an older one's frame: they also get its class, so its rules (and the Modern ones) apply. */
const PRESET_BASE: Record<string, string> = { today: 'bigCalendar', twoWeeks: 'bigCalendar', people: 'topBottom', board: 'topBottom' };

/**
 * Planner: the top / bottom frame on a portrait screen. On a landscape one, the big calendar frame (side column), or
 * the top / bottom frame with a low strip when layout.plannerBar is 'top' or 'bottom'.
 */
function presetBase(preset: string, portrait: boolean, bar: PlannerBar = 'side'): string {
  if (preset === 'planner') return portrait || bar !== 'side' ? 'topBottom' : 'bigCalendar';
  return PRESET_BASE[preset] ?? '';
}

/** Where the planner puts the clock and the weather on this screen ('side' anywhere else, and on portrait screens). */
function plannerBar(cfg: DisplayConfig, preset: string, portrait: boolean): PlannerBar {
  if (preset !== 'planner' || portrait) return 'side';
  const q = params.get('bar') || cfg.layout.plannerBar;
  return q === 'top' || q === 'bottom' ? q : 'side';
}

/**
 * The layout on display. A screen whose night mode shows the bedside view (#38) draws it while the night is on, over
 * any layout, ?preset= included: decided once per applyConfig (nightBedside), so a minute boundary never splits one
 * layout pass.
 */
function effectivePreset(cfg: DisplayConfig): string {
  if (nightBedside) return 'bedside';
  return dayPreset(cfg);
}

/** The layout of the screen as saved (and ?preset=), whatever the night does. */
function dayPreset(cfg: DisplayConfig): string {
  const p = params.get('preset') || cfg.layout.preset;
  if (!PRESETS.includes(p)) return 'bigCalendar';
  // the kids layouts are drawn with the Modern style only: Classic shows the big calendar
  if (isKidsPreset(p) && cfg.screen.style !== 'modern') return 'bigCalendar';
  // Personalizado is a Modern design; a server that sends no canvas (older, or ?preset=canvas on another screen) has
  // nothing to lay out
  if (p === 'canvas' && (cfg.screen.style !== 'modern' || !cfg.canvas)) return 'bigCalendar';
  // Vídeos: a server that sends no video settings (older, Marco Cloud, ?preset=video on another screen) has nothing to play
  if (p === 'video' && !cfg.video) return 'bigCalendar';
  return p;
}

/** What the night bedside view shows under its clock; the clock alone when the screen has no calendar. */
function bedsideVariant(cfg: DisplayConfig): BedsideVariant {
  const nm = cfg.screen.nightMode;
  const view = cfg.calendar.enabled ? nm.view ?? 'clock' : 'clock';
  return { view, weeks: nm.weeks ?? 2 };
}

function isPortrait(cfg: DisplayConfig): boolean {
  const o = cfg.screen.orientation;
  if (o === 'portrait') return true;
  if (o === 'landscape') return false;
  return window.innerHeight > window.innerWidth * 1.05;
}

function applyLayout(): void {
  const cfg = ctx.cfg;
  const preset = effectivePreset(cfg);
  const portrait = isPortrait(cfg);
  const side = params.get('side') || cfg.layout.sidePanel;
  const corner = params.get('corner') || cfg.layout.corner || 'br';
  const bar = plannerBar(cfg, preset, portrait);
  app.className = [
    // kept until revealApp() fades the screen in (with the Modern style over a photo, once the photo is there)
    app.classList.contains('booting') ? 'booting' : '',
    `preset-${preset}`,
    // Personalizado lays its own frame out: the orientation and side rules of the other layouts must not reach its cards
    ...(preset === 'canvas' ? [portrait ? 'cv-portrait' : 'cv-landscape'] : [`side-${side === 'right' ? 'right' : 'left'}`, portrait ? 'portrait' : 'landscape']),
    cfg.background.enabled ? 'has-photo' : 'no-photo',
    // background.scope 'screen': the photo behind the whole screen, the calendar over it as glass
    photoOnWholeScreen(cfg.background, preset) ? 'bg-screen' : '',
    presetBase(preset, portrait, bar) ? `preset-${presetBase(preset, portrait, bar)}` : '',
    // planner on a landscape screen with the clock and the weather in a strip (styles-planner.css)
    bar !== 'side' ? `pbar pbar-${bar}` : '',
    preset === 'photoFrame' ? `corner-${['tl', 'tr', 'bl', 'br'].includes(corner) ? corner : 'br'}` : '',
    // Personalizado: where its sidebar is on this orientation, how it is filled, and the background
    ...(preset === 'canvas' && cfg.canvas
      ? [
          `cv-side-${sidebarSide(cfg.canvas, portrait)}`, `cv-fill-${sidebarFillOf(cfg.canvas, portrait)}`, `cv-bg-${cfg.canvas.background}`, `cv-scrim-${cfg.canvas.scrim ?? 'uniform'}`,
          // "Densidad compacta" (styles-canvas.css)
          cfg.canvas.density === 'compact' ? 'cv-dense' : '',
        ]
      : []),
  ].filter(Boolean).join(' ');
  if (preset === 'canvas' && cfg.canvas) {
    const share = SIDEBAR_SHARE[cfg.canvas.sidebar.size] ?? SIDEBAR_SHARE.normal;
    app.style.setProperty('--cv-side', `${(share * 100).toFixed(2)}%`);
    // the sidebar's own photo has its own "Oscurecer foto" (#41), else the canvas's
    const sideDim = cfg.background.enabled && cfg.background.scope === 'side' ? cfg.canvas.sidebar.dim : undefined;
    app.style.setProperty('--cv-dim', String(sideDim ?? cfg.canvas.dim ?? 0.15));
    if (cfg.canvas.background === 'solid' && cfg.canvas.color) app.style.setProperty('--cv-bg', cfg.canvas.color);
    else app.style.removeProperty('--cv-bg');
  } else for (const k of ['--cv-side', '--cv-dim', '--cv-bg']) app.style.removeProperty(k);
  // the photo caption sits in the side column; layouts that hide it but show the photo on the whole screen get it on
  // the screen itself (#49)
  const metaHost = preset === 'photoFrame' || (preset === 'canvas' && cfg.canvas?.background === 'photo') ? app : sideEl;
  if (photoMeta.parentElement !== metaHost) metaHost.appendChild(photoMeta);
  app.classList.toggle('has-view', VIEW_PRESETS.includes(preset));
  app.classList.toggle('is-kids', isKidsPreset(preset));
  views.setPreset(preset, nightBedside ? bedsideVariant(cfg) : undefined);
  kids.setPreset(preset);
  const view = params.get('view') || cfg.calendar.view;
  const showAgendaMain = preset === 'agenda' || view === 'agenda';
  app.classList.toggle('view-agenda', showAgendaMain);
  app.classList.toggle('cal-off', !cfg.calendar.enabled);
  engine?.invalidate();
}

/**
 * Modern style glass: settings + current photo → a few custom properties on <html> (no extra layers).
 * Re-run on every new photo, since Auto and "from the photo" depend on it.
 */
const GLASS_VARS = ['--g-rgb', '--g-solid', '--g-a', '--g-a-wx', '--g-filter', '--g-sheet-rgb', '--g-sheet-a', '--g-sheet-filter', '--g-edge'];
function applyGlass(): void {
  const cfg = ctx.cfg;
  const root = document.documentElement;
  if (cfg.screen.style !== 'modern') {
    for (const k of GLASS_VARS) root.style.removeProperty(k);
    root.classList.remove('glass-ink-dark', 'glass-no-edge', 'glass-thin');
    return;
  }
  const g = glassVars(cfg.screen.glass, cfg.background.enabled ? photoStats : null, { lite, hasPhoto: cfg.background.enabled });
  for (const [k, v] of Object.entries(g.vars)) root.style.setProperty(k, v);
  // Personalizado: each card works out its own ink (widgets/canvas.ts look()), so the screen's would only leak into
  // the rows inside the cards
  const canvas = effectivePreset(cfg) === 'canvas';
  root.classList.toggle('glass-ink-dark', g.inkDark && !canvas);
  root.classList.toggle('glass-no-edge', !g.edge);
  root.classList.toggle('glass-thin', g.thin && !canvas);
}
window.addEventListener('marco:photo-tone', () => applyGlass());
onReduceMotion(() => state.config && applyConfig(state.config));

/** The shape of the screen as far as the week-row caps in applyConfig go (portrait or not, small landscape or not). */
let lastFrameKey = '';
function frameKey(): string {
  const small = window.innerWidth > window.innerHeight && window.innerHeight <= 820;
  return `${isPortrait(ctx.cfg) ? 'p' : 'l'}|${small ? 's' : 'n'}`;
}

function applyConfig(raw: DisplayConfig): void {
  const cfg = normalizeConfig(raw);
  const v = params.get('view');
  if (v === 'month' || v === 'agenda' || v === 'week') cfg.calendar.view = v;
  // URL overrides (handy for testing a screen without touching the saved config)
  const pc = params.get('clock');
  if (pc === 'analog' || pc === 'digital') cfg.datetime.clock = pc;
  const pt = params.get('theme');
  if (pt === 'light' || pt === 'dark') cfg.screen.theme = pt;
  const ps = params.get('style');
  if (ps === 'classic' || ps === 'modern') cfg.screen.style = ps;
  // ?highlights=0|1 (the pills under the date: next event, happening now, birthdays, check-in/out)
  const phl = params.get('highlights');
  if (phl === '0' || phl === '1') cfg.screen.highlights = phl === '1';
  // ?np=0 hides the "now playing" line under the clock; in the demo ?np=1 shows a made-up track there (?np=idle: nothing plays)
  // ?touch=0|1 (screen.touch, #51: taps on the calendar)
  const ptc = params.get('touch');
  if (ptc === '0') delete cfg.screen.touch;
  else if (ptc === '1') cfg.screen.touch = true;
  // ?touchMore=menu,swipeCalendar,swipePhotos,hold,meals,undo (or all) and ?timers=1: the rest of the touch settings, in the demo
  if (state.demo && cfg.screen.touch) {
    const more = params.get('touchMore');
    if (more) cfg.screen.touchMore = Object.fromEntries((more === 'all' ? ['menu', 'swipeCalendar', 'swipePhotos', 'hold', 'meals', 'undo'] : more.split(',')).map((k) => [k, true]));
    if (cfg.screen.touchMore?.menu) cfg.touchMenu = { screens: [] };
  }
  if (state.demo && (params.get('timers') === '1' || cfg.canvas?.items.some((it) => it.kind === 'timers'))) cfg.timers = true;
  // the volume somebody chose in the quick menu of this screen
  const vol = quickVolume();
  if (vol !== null && cfg.alerts) cfg.alerts = { ...cfg.alerts, volume: vol };
  const pnp = params.get('np');
  if (pnp === '0') cfg.screen.nowPlaying = '';
  else if (pnp && state.demo && !cfg.screen.nowPlaying) cfg.screen.nowPlaying = DEMO_NOW_PLAYING_ACCOUNT;
  // glass previews: ?glass=clear|tinted|auto &glassOpacity=0..1 &glassBlur=0..40 &glassTint=dark|light|photo &glassEdge=0|1
  const gq = (k: string) => params.get(k);
  if (gq('glass') || gq('glassOpacity') || gq('glassBlur') || gq('glassTint') || gq('glassEdge')) {
    const g = { ...cfg.screen.glass } as Record<string, unknown>;
    if (gq('glass')) g.appearance = gq('glass');
    if (gq('glassOpacity')) g.opacity = gq('glassOpacity');
    if (gq('glassBlur')) g.blur = gq('glassBlur');
    if (gq('glassTint')) g.tint = gq('glassTint');
    if (gq('glassEdge')) g.edge = gq('glassEdge') !== '0';
    cfg.screen.glass = normalizeGlass(g);
  }
  // ?marquee=0|1 (titles that slide) and ?rotate=0|1 (busy days that page through their events)
  const pm = params.get('marquee');
  if (pm === '0' || pm === '1') cfg.calendar.marquee = pm === '1';
  const pr = params.get('rotate');
  if (pr === '0' || pr === '1') cfg.calendar.rotateBusyDays = pr === '1';
  // ?compact=0|1 (busy days as small one-line entries, rows sized by their events), ?weeks=1..8|auto and ?cards=0|1
  // (calendar.eventStyle: cards or one-line chips)
  const pcp = params.get('compact');
  if (pcp === '0' || pcp === '1') cfg.calendar.compactBusyDays = pcp === '1';
  const pw = Number(params.get('weeks'));
  if (Number.isInteger(pw) && pw >= 1 && pw <= 8) cfg.calendar.weeks = pw;
  if (params.get('weeks') === 'auto') cfg.calendar.weeks = 'auto';
  // ?agendaDays=auto|7|14|30 (how far the agenda view looks ahead)
  if (params.has('agendaDays')) {
    const pad = params.get('agendaDays');
    cfg.calendar.agendaDays = normalizeAgendaDays(pad === 'auto' ? 'auto' : Number(pad));
  }
  // ?startOn=week|today (the grid starts on the first day of this week, or on today with no past days)
  const pso = params.get('startOn');
  if (pso === 'week' || pso === 'today') cfg.calendar.startOn = pso;
  // ?weekdays=1,2,3,4,5 (or 12345): the days the month / week grid shows, 0 = Sunday (#39)
  if (params.has('weekdays')) cfg.calendar.weekdays = normalizeWeekdays((params.get('weekdays')!.match(/[0-6]/g) ?? []).map(Number));
  // ?pastEvents=dim|soft|full (how faded the events that have ended are, #32)
  const ppe = params.get('pastEvents');
  if (ppe === 'dim' || ppe === 'soft' || ppe === 'full') cfg.calendar.pastEvents = ppe;
  // ?eventFill=soft|strong|solid (how much the events' background covers what is behind them, #32)
  const pef = params.get('eventFill');
  if (pef === 'soft' || pef === 'strong' || pef === 'solid') cfg.calendar.eventFill = pef;
  // ?gridLines=soft|clear|strong&gridColor=rrggbb (how much the month / week grid's lines show, and their colour, #29)
  const pgl = params.get('gridLines');
  if (pgl === 'soft' || pgl === 'clear' || pgl === 'strong') cfg.calendar.gridLines = pgl;
  const pgc = params.get('gridColor');
  if (pgc && /^[0-9a-f]{6}$/i.test(pgc)) cfg.calendar.gridColor = `#${pgc}`;
  // ?clockAlign=auto|left|center|right&clockSize=0.6…1.6 (where the layouts put the clock, and how large, #36)
  const pca = params.get('clockAlign');
  if (pca === 'auto' || pca === 'left' || pca === 'center' || pca === 'right') cfg.datetime.clockAlign = pca;
  const pcs = Number(params.get('clockSize'));
  if (params.has('clockSize') && pcs >= 0.6 && pcs <= 1.6) cfg.datetime.clockSize = pcs;
  const pcd = params.get('cards');
  if (pcd === '0' || pcd === '1') cfg.calendar.eventStyle = pcd === '1' ? 'cards' : 'lines';
  // ?dayFace=0|1&dayLater=0|1 (the Simple day's clock face and its list of what else there is today)
  for (const [q, k] of [['dayFace', 'face'], ['dayLater', 'later']] as const) {
    if (params.get(q) === '1') cfg.layout.simpleDay = { ...cfg.layout.simpleDay, [k]: true };
    else if (params.get(q) === '0') delete cfg.layout.simpleDay?.[k];
  }
  // ?nightAction=dim|bedside|black&nightView=clock|agenda|weeks&nightWeeks=1..4&nightWake=0|1 (what night mode does,
  // #38; with ?night=1 to see it by day)
  const nm = cfg.screen.nightMode;
  const pna = params.get('nightAction');
  if (pna === 'dim' || pna === 'bedside' || pna === 'black') nm.action = pna;
  const pnv = params.get('nightView');
  if (pnv === 'clock' || pnv === 'agenda' || pnv === 'weeks') nm.view = pnv;
  const pnw = Number(params.get('nightWeeks'));
  if (Number.isInteger(pnw) && pnw >= 1 && pnw <= 4) nm.weeks = pnw;
  const pnk = params.get('nightWake');
  if (pnk === '0' || pnk === '1') nm.wake = pnk === '1';
  // the bedside view as this screen's night: every effectivePreset of this pass (and until the next one) follows it
  nightBedside = nm.action === 'bedside' && nightWith(cfg) && Date.now() >= wakeUntil;
  // automatic weeks: at most 6 rows, fewer where a layout caps the rows below
  let autoMax = AUTO_WEEKS_MAX;
  const capWeeks = (n: number) => {
    if (cfg.calendar.weeks === 'auto') autoMax = Math.min(autoMax, n);
    else cfg.calendar.weeks = Math.min(cfg.calendar.weeks, n);
  };
  const pa = params.get('ambient');
  if (pa === 'aurora' || pa === 'particles' || pa === 'none') cfg.background.ambient = pa;
  const ptr = params.get('transition');
  if (ptr === 'webgl' || ptr === 'fade' || ptr === 'none') cfg.background.transition = ptr;
  // ?bgScope=side|screen (the photo behind the whole screen) and ?calOpacity=0..1 (how solid the calendar glass is)
  const pbs = params.get('bgScope');
  if (pbs === 'side' || pbs === 'screen') cfg.background.scope = pbs;
  const pco = Number(params.get('calOpacity') ?? NaN);
  if (params.has('calOpacity') && Number.isFinite(pco)) cfg.background.calendarOpacity = Math.min(1, Math.max(0, pco));
  const pcb = Number(params.get('calBlur') ?? NaN);
  if (params.has('calBlur') && Number.isFinite(pcb)) cfg.background.calendarBlur = Math.min(40, Math.max(0, Math.round(pcb)));
  const pfx = params.get('wxfx');
  if (pfx === 'off' || pfx === 'simple' || pfx === 'rich') cfg.background.weatherFx = pfx;
  // high contrast, easier reading, less motion (legible.ts): classes on <html>, and the settings they take over
  applyLegible(cfg, params);
  // easier reading: fewer weeks, so the days have room for titles on two lines in a large type
  if (easyReading()) capWeeks(isPortrait(cfg) ? 4 : 3);
  // the top-bottom preset has a shorter calendar: cap the number of week rows so chips stay readable
  if (effectivePreset(cfg) === 'topBottom') capWeeks(easyReading() && !isPortrait(cfg) ? 2 : 4);
  // so has the planner with its clock and weather in a strip above or below the month (landscape)
  if (plannerBar(cfg, effectivePreset(cfg), isPortrait(cfg)) !== 'side') capWeeks(easyReading() ? 2 : 4);
  // Two weeks: the month grid with two roomy rows (more events per day)
  if (effectivePreset(cfg) === 'twoWeeks') {
    cfg.calendar.view = 'month';
    cfg.calendar.weeks = 2;
    cfg.calendar.maxEventsPerDay = Math.max(cfg.calendar.maxEventsPerDay, 8);
  }
  // Personalizado: its own background (canvas.background): the photo behind the whole screen or in the sidebar only,
  // the animated backdrop, or a plain colour. The saved screen.background (source, interval, ...) still applies.
  if (effectivePreset(cfg) === 'canvas' && cfg.canvas) {
    cfg.background = effectiveBackground(cfg.background, cfg.canvas, isPortrait(cfg));
    if (cfg.canvas.background !== 'ambient') cfg.background.ambient = 'none';
    // "Animado" with the screen's ambient effect off would be a plain black page: it shows the aurora
    else if (cfg.background.ambient === 'none') cfg.background.ambient = 'aurora';
  }
  // Bedside: a dark room, no photo and no animated background. The kids layouts: the same pastel page everywhere,
  // unless the photo goes behind the whole screen (background.scope 'screen'), with the page over it as glass.
  if (effectivePreset(cfg) === 'bedside' || (isKidsPreset(effectivePreset(cfg)) && !photoOnWholeScreen(cfg.background, effectivePreset(cfg)))) {
    cfg.background.enabled = false;
    cfg.background.ambient = 'none';
  }
  // Simple day: a still photo in its own frame, nothing moving
  if (effectivePreset(cfg) === 'simpleDay') {
    cfg.background.scope = 'side';
    cfg.background.ambient = 'none';
    cfg.background.weatherFx = 'off';
    if (cfg.background.transition === 'webgl') cfg.background.transition = 'fade';
  }
  // Vídeos: black behind the videos, nothing moving
  if (effectivePreset(cfg) === 'video') {
    cfg.background.enabled = false;
    cfg.background.ambient = 'none';
  }
  // Small landscape screens (e.g. 1280×720 on the Pi): one week fewer so text can be bigger.
  if (window.innerWidth > window.innerHeight && window.innerHeight <= 820 && effectivePreset(cfg) !== 'twoWeeks') capWeeks(4);
  calendar.maxAutoWeeks = autoMax;
  setCtxConfig(cfg);
  lastFrameKey = frameKey();
  calTouchSync(cfg);
  eventEditSync();
  syncQuick();
  syncTimers();
  setTimezone(ctx.tz);
  const root = document.documentElement;
  root.lang = ctx.lang;
  const accent = cfg.screen.accent;
  const light = cfg.screen.theme === 'light';
  root.classList.toggle('theme-light', light);
  // Display style (independent of the layout): 'modern' scopes every rule in styles-modern.css; classic adds nothing.
  root.classList.toggle('style-modern', cfg.screen.style === 'modern');
  applyGlass();
  root.style.setProperty('--accent', accent);
  root.style.setProperty('--accent-rgb', parseColor(accent).join(' '));
  root.style.setProperty('--fs', String(cfg.screen.fontScale));
  // calendar.pastEvents (#32): the least opacity of the events that have ended (styles.css, "past events")
  root.style.setProperty('--past-op', pastFloor(pastOpacity(cfg.calendar.pastEvents)));
  root.style.setProperty('--panel-blur', String(cfg.background.panelBlur ?? 18));
  root.style.setProperty('--panel-shade', String((cfg.background.panelShade ?? 0.5) * 2));
  root.style.setProperty('--side-w', `${(cfg.layout.sideWidth * 100).toFixed(2)}%`);
  // datetime.clockAlign / clockSize (#36): where the layouts put the clock and the date, and how large (styles.css,
  // "clock place"); the clock still shrinks to the width it has (widgets/clock.ts fit)
  if (cfg.datetime.clockAlign === 'auto') delete root.dataset.clockAlign;
  else root.dataset.clockAlign = cfg.datetime.clockAlign;
  root.style.setProperty('--clock-k', String(cfg.datetime.clockSize ?? 1));
  // the calendar glass over a full-screen photo (styles.css, .bg-screen); a thin one gives its text a soft shadow
  const sheetA = calendarSheetAlpha(cfg.background.calendarOpacity, { light, lite });
  root.style.setProperty('--sheet-a', String(sheetA));
  root.classList.toggle('sheet-thin', !light && sheetA < 0.5);
  const sheetBlur = Math.min(40, Math.max(0, Number(cfg.background.calendarBlur ?? 18) || 0));
  root.style.setProperty('--sheet-blur', String(sheetBlur));
  root.classList.toggle('sheet-noblur', sheetBlur === 0);

  if (cfg.screen.customCss) {
    if (!customStyle) {
      customStyle = document.createElement('style');
      customStyle.id = 'custom-css';
      document.head.appendChild(customStyle);
    }
    if (customStyle.textContent !== cfg.screen.customCss) customStyle.textContent = cfg.screen.customCss;
  } else if (customStyle) customStyle.textContent = '';

  applyLayout();

  // WebGL needs
  const preset = effectivePreset(cfg);
  // a photo behind the whole screen leaves no room for the animated backdrop
  const ambientHere = !photoOnWholeScreen(cfg.background, preset) && cfg.background.ambient !== 'none' && AMBIENT_PRESETS.includes(preset);
  const { ambient: effect, ambientVideo } = cfg.background;
  ambientWanted = ambientHere && effect !== 'video' ? effect : 'none';
  setAmbientVideo(ambientHere && effect === 'video' && ambientVideo ? ambientVideo : null, preset === 'canvas' ? app : mainEl);
  const wantAmbient = !lite && ambientWanted !== 'none';
  const wantGLPhoto = !lite && cfg.background.enabled && cfg.background.transition === 'webgl';
  if ((wantAmbient || wantGLPhoto) && !engine && !glFailed) {
    void initGL().then(() => {
      if (engine) applyGL(wantAmbient, accent, light);
      else {
        glFailed = true;
        syncAmbientCss();
      }
      photos.applyConfig();
      renderWeather(current());
    });
  }
  applyGL(wantAmbient, accent, light);
  photos.applyConfig();

  announcements.applyConfig(cfg);
  renderAll();
  // after the layout and the side content: a side widget goes to its corner when there is no side column
  custom.render(cfg, preset);
  videoLayout.render(cfg, preset);
  renderDecor();
  care.apply(cfg, current());
  revealApp(cfg);
  syncLiquid(cfg);
}

/**
 * First paint: with the Modern style over a photo, wait for the photo (or 1.8 s at most) before fading the screen
 * in, so the glass cards appear already blurring the photo instead of a black background that changes a second later.
 */
let revealArmed = false;
function revealApp(cfg: DisplayConfig): void {
  if (!app.classList.contains('booting') || revealArmed) return;
  const waitPhoto = cfg.screen.style === 'modern' && cfg.background.enabled && !lite;
  const show = () => {
    app.classList.remove('booting');
    // the demo in a frame of the admin ("What's new"), which may be at another address: its picture can be shown
    if (forceDemo && isPreview) window.parent.postMessage({ type: 'marco:demo-ready' }, '*');
  };
  if (!waitPhoto) return show();
  revealArmed = true;
  window.addEventListener('marco:photo-tone', show, { once: true });
  setTimeout(show, 1800);
}

let glFailed = false;
/** the last applyGL call, made again when the tuner steps down */
let lastGL: [boolean, string, boolean] | null = null;
function applyGL(wantAmbient: boolean, accent: string, light: boolean): void {
  const cfg = ctx.cfg;
  const root = document.documentElement;
  lastGL = [wantAmbient, accent, light];
  // a small GPU that could not keep up: this screen's step down (glTune.ts); tier 0 everywhere else
  const t = tierFx(cfg.background.weatherFx ?? 'simple', glTier(cfg));
  ambientDropped = wantAmbient && !t.ambient;
  if (engine) {
    const bg = light ? (cfg.screen.style === 'modern' ? '#f2f2f7' : '#f4f2ee') : '#000000';
    engine.setClearColor(bg);
    const amb = wantAmbient && t.ambient;
    if (ambient) {
      ambient.mode = amb ? ambientWanted : 'none';
      ambient.setColors(accent, hueShift(accent, 165), bg, light);
    }
    root.classList.toggle('gl-ambient', amb);
    if (precip) precip.enabled = cfg.background.enabled && t.fx === 'simple';
    // the drops refract the GL photo, so only with the WebGL transition (a DOM photo would cover the canvas)
    if (wxfx) {
      wxfx.enabled = cfg.background.enabled && t.fx === 'rich' && cfg.background.transition === 'webgl';
      wxfx.lens = t.lens;
    }
  }
  syncAmbientCss();
}

// ---------------------------------------------------------------------------------------------
// WebGL on a small GPU (glTune.ts): the weather effects at reduced resolution, and steps down when it is too slow
// ---------------------------------------------------------------------------------------------
/** ?glscale=0.25…1: the effects' resolution on any device (testing); a small GPU gets GL_SCALE_LOW without it */
const glScaleParam = parseGlScale(params.get('glscale'));
/** ?gltune=0, or an effect forced with ?wxfx=: no steps down (and none of the kept ones); ?gltune=1 keeps them on */
const glTuneOn = params.get('gltune') === '1' || (params.get('gltune') !== '0' && !params.has('wxfx'));
let tuner: GlTuner | null = null;
/** the backdrop was taken away by the last step: no CSS one in its place either */
let ambientDropped = false;

/** This screen's step (0 unless the tuner runs). */
function glTier(cfg: DisplayConfig): GlTier {
  if (!tuner) return 0;
  const bg = cfg.background;
  tuner.setScreen(`marco.gltier.${screenNs}.${cfg.screenId || '_'}`, [bg.weatherFx ?? 'simple', bg.ambient, bg.transition].join('|'));
  return tuner.tier;
}

/** The engine's scale and the tuner, once the engine runs and whenever the device turns out to be a small one. */
function syncGLPerf(): void {
  if (!engine) return;
  const scale = glScaleParam ?? (lowPower ? GL_SCALE_LOW : 1);
  engine.setScale(scale);
  if (ambient) ambient.scale = scale;
  // a small GPU: a lower cap while nothing falls, and no redraw of an empty canvas
  engine.lean = lowPower;
  engine.idleFps = lowPower ? GL_IDLE_FPS_LOW : 15;
  if (!lowPower || !glTuneOn || tuner) return;
  let store: Storage | null = null;
  try {
    store = isPreview ? null : window.localStorage;
  } catch { /* no storage: steps for this session only */ }
  tuner = new GlTuner({ store });
  let seen: Engine | null = null;
  let frames = 0;
  setInterval(() => {
    const e = engine;
    if (!e || !tuner) return;
    if (e !== seen || !e.running) {
      // a new engine (context lost and made again), or stopped while hidden: count again
      seen = e;
      frames = e.frames;
      tuner.reset();
      return;
    }
    const n = e.frames - frames;
    frames = e.frames;
    const fxOn = !!wxfx && wxfx.enabled && wxfx.mode !== null;
    const step = tuner.sample(n, e.wantFps(), { lens: fxOn && wxfx!.lens && wxfx!.mode === 'rain', rich: fxOn, ambient: !!ambient && ambient.active() });
    if (step === null) return;
    console.info(`[gl] under ${tuner.fps} fps: step down to "${GL_TIER_NAMES[step]}" on this screen`);
    if (lastGL) applyGL(...lastGL);
  }, 1000);
  // the kept step of this screen
  if (lastGL) applyGL(...lastGL);
}

/** ?fps=1: a small counter in the bottom left corner (frames the engine draws and rAF callbacks per second). */
function startFpsMeter(): void {
  const el = document.createElement('div');
  el.className = 'fps-meter';
  el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:2147483647;pointer-events:none;white-space:pre;'
    + 'font:12px/1.35 ui-monospace,monospace;color:#fff;background:rgba(0,0,0,.65);padding:3px 7px;border-radius:5px';
  document.body.appendChild(el);
  let rafs = 0;
  const loop = () => {
    rafs++;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  let t0 = performance.now(), r0 = 0, e0 = 0;
  let seen: Engine | null = null;
  setInterval(() => {
    const t = performance.now();
    const s = Math.max(0.001, (t - t0) / 1000);
    const e = engine;
    const gl = e && e === seen ? (e.frames - e0) / s : 0;
    const raf = (rafs - r0) / s;
    const fx = ctx.cfg?.background?.weatherFx ?? 'simple';
    const tier = tuner ? GL_TIER_NAMES[tuner.tier] : lowPower ? 'no auto' : '-';
    el.textContent = e
      ? `GL ${gl.toFixed(1)}/${e.wantFps()} fps  rAF ${raf.toFixed(1)}\nscale ${e.scale}  fx ${fx}  step ${tier}${lowPower ? '  low power' : ''}`
      : `no WebGL  rAF ${raf.toFixed(1)}`;
    t0 = t;
    r0 = rafs;
    seen = e;
    e0 = e?.frames ?? 0;
  }, 1000);
}
if (params.get('fps') === '1') startFpsMeter();

// ---------------------------------------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------------------------------------
function eventsNormalized(): NEvent[] {
  const ev = state.events;
  const key = `${ev?.hash}|${ev?.generatedAt}|${ctx.tz}`;
  if (key !== nEventsKey) {
    nEventsKey = key;
    nEvents = normalizeEvents(ev?.events ?? [], ctx.tz);
  }
  return nEvents;
}

function renderCalendar(tick: Tick): void {
  // not before the config (the first tick, the resize observer, cached events): the default number of weeks would
  // be drawn first and its extra rows would still be fading out while the screen fades in
  if (!state.config) return;
  const evs = eventsNormalized();
  const cfg = ctx.cfg;
  const preset = effectivePreset(cfg);
  renderView(tick);
  renderKids(tick);
  // Personalizado draws its own calendars (widgets/canvas.ts)
  if (preset === 'canvas') return;
  if (!cfg.calendar.enabled) return;
  // layouts with their own view (today, people, …) do not show the month grid / agenda
  if (VIEW_PRESETS.includes(preset)) {
    if (preset === 'today') highlights.render(evs, tick);
    return;
  }
  if (app.classList.contains('view-agenda')) agenda.render(evs, tick);
  else {
    calendar.roomy = preset === 'twoWeeks';
    calendar.render(evs, tick);
  }
  if (preset === 'leftRight' || preset === 'bigTime') sideAgenda.render(evs, tick);
  highlights.render(evs, tick);
  refreshMarquee();
}

/** Personalizado: lay its widgets out (nothing, and its cards removed, on any other layout). */
function renderCanvas(): void {
  const cfg = ctx.cfg;
  const on = effectivePreset(cfg) === 'canvas';
  syncLowPower();
  if (on) {
    probeGPU();
    canvasView.render(cfg, isPortrait(cfg));
  }
  else if (canvasView.active) canvasView.destroy();
  syncHaTouch();
  // an announcement card shows the announcement once it settles: no corner toast as well
  // (only when that card is laid out in this orientation)
  announcements.setDocked(on && canvasView.shows('announcement'));
}

/** Content of the layouts with their own view (no-op for the others). */
function renderView(tick: Tick): void {
  views.render({
    events: ctx.cfg.calendar.enabled ? eventsNormalized() : [], weather: screenWeather(), countdowns: state.countdowns,
    eventsKnown: ctx.cfg.calendar.enabled && !!state.events, people: state.family?.private ? [] : state.family?.members ?? [],
  }, tick);
}

/**
 * Taps check routines off: the screen allows it, the server answers and the screen is not private. Never in the
 * admin's preview (a click there would tick a real routine).
 */
function kidsTouch(): boolean {
  return !!state.family?.touch && !!ctx.cfg.family?.touch && (state.online || state.demo) && !state.config?.privacy?.active && !isPreview;
}

// Taps on Microsoft To Do tasks (todoTaps.ts): sent for the screen on display, the config asked for again after each
// one (the server also tells every display), the side card and the Personalizado to-do cards drawn again.
initTodoTaps({
  allowed: () => state.online && !state.demo && !isPreview && !state.config?.privacy?.active,
  redraw: () => {
    renderTodo($('#todo'));
    canvasView.onData('config');
  },
  send: async (id, done, undoOn) => {
    const screen = undoOn ?? getActiveScreen();
    const r = await api.todoToggle(id, done, screen);
    void fetchConfig();
    // (a task that repeats went on to its next date: ticking the other way would not bring this one back)
    if (undoOn === undefined && !r.moved && touchSwitch('undo')) {
      const title = state.config?.todo?.items.find((x) => x.id === id)?.text ?? '';
      offerUndo({
        text: ctx.t(done ? 'undoTicked' : 'undoUnticked', { title }),
        undo: async () => (await todoSet(id, !done, screen) ? null : ctx.t('undoFailed')),
      });
    }
    return r;
  },
});

// Adding to the household's own lists (listAdd.ts); the answer comes as the `todo` event, asked for at once too.
initListAdd({
  allowed: () => (state.online || state.demo) && !isPreview && !state.config?.privacy?.active,
  suggest: async (list) => (state.demo ? DEMO_SUGGEST : (await api.todoSuggest(list)).items),
  add: async (list, text) => {
    if (state.demo) return;
    await api.todoAdd(list, text);
    void fetchConfig();
  },
});

/** Last time the family data was asked for again because it was from another day. */
let staleFamilyAsk = 0;

/**
 * The family data as the kids layouts and the Personalizado family cards show it, and whether taps check routines
 * off now. Data of another day (offline boot from the cache, a missed fetch at midnight): yesterday's ticks must not
 * show as today's. Nothing is done yet, taps wait for today's data, which is asked for (at most once a minute).
 */
function familyShown(tick: Tick): { state: FamilyDisplayState | null; touch: boolean } {
  let fam = ctx.cfg.family?.enabled ? state.family : null;
  const stale = !!fam && !state.demo && fam.today !== tick.dayKey;
  if (stale && fam) {
    fam = { ...fam, touch: false, chores: fam.chores.map((c) => ({ ...c, done: false })), members: fam.members.map((m) => ({ ...m, done: 0 })) };
    if (Date.now() - staleFamilyAsk > 60_000) {
      staleFamilyAsk = Date.now();
      void fetchFamily();
    }
  }
  return { state: fam, touch: kidsTouch() && !stale && !!fam?.touch };
}

/** The kids layouts (no-op for the others). */
function renderKids(tick: Tick): void {
  if (!kids.active) return;
  const { state: fam, touch } = familyShown(tick);
  kids.render({ family: fam, events: ctx.cfg.calendar.enabled ? eventsNormalized() : [], weather: screenWeather(), touch }, tick);
}

function renderCountdowns(tick: Tick): void {
  // birthdays already shown today as a highlight pill are not repeated as a "¡Hoy!" countdown chip
  const today = tick.dayKey;
  const shown = new Set(
    eventsNormalized()
      .filter((e) => e.allDay && e.ev.kind === 'birthdays' && e.startKey <= today && e.lastKey >= today)
      .map((e) => e.title),
  );
  countdowns.render(state.countdowns, today, shown);
  if (effectivePreset(ctx.cfg) === 'board') renderView(tick);
}

function renderWeather(tick: Tick): void {
  if (effectivePreset(ctx.cfg) !== 'canvas') weather.render(screenWeather(), tick.dayKey);
  const p = effectivePreset(ctx.cfg);
  if (p === 'photoFrame' || p === 'bedside') renderView(tick);
  renderKids(tick);
  const cur = ctx.cfg.weather.enabled ? screenWeather()?.current : undefined;
  const plan = cur ? weatherFxOf(cur.code, cur.isDay) : { mode: null, level: 0, storm: false };
  if (precip) {
    precip.mode = plan.mode === 'rain' || plan.mode === 'snow' ? plan.mode : null;
    precip.level = plan.level;
  }
  if (wxfx) wxfx.set(plan.mode, plan.level, plan.storm);
}

function renderAll(): void {
  const tick = current();
  clock.update(tick);
  renderCanvas();
  renderCalendar(tick);
  renderWeather(tick);
  // the side ticker of the other layouts stops on a Personalizado screen (its own news cards rotate)
  news.setData(effectivePreset(ctx.cfg) === 'canvas' ? null : state.news);
  renderMessage($('#message'));
  renderTodo($('#todo'));
  renderCountdowns(tick);
  schedules.render(tick);
  updateNight(tick);
  placeQuiet();
}

/**
 * Reminders and the other quiet notices go among the scheduled messages, in the page's own flow, when this layout shows
 * them; else (Personalizado, a full side panel, the photo frame) they stay as small notices in the corner.
 */
function placeQuiet(): void {
  if (!state.config) return;
  // as many as fit, the newest first; with room for none the page stays as it was
  const rows = announcements.quietRows();
  if (rows.length || schedules.quiet.length) {
    schedules.quiet = rows;
    schedules.render(current());
  }
  fitSide();
  let shown = schedules.quietShown();
  while (shown.size < schedules.quiet.length) {
    schedules.dropLastQuiet();
    schedules.render(current());
    fitSide();
    shown = schedules.quietShown();
  }
  announcements.setInPage(shown);
}

/**
 * Progressively drop secondary side-panel content until everything fits without clipping:
 * hourly strip → countdown chips one by one (keeps the nearest) → extra pills / done to-dos → whole mid area.
 */
const FIT_STEPS = ['fit-1', 'fit-2', 'fit-3'];
/** The side panel's middle scrolls (touch on, more than fits): nothing of it is dropped. */
let midScrolls = false;
function fitSide(): void {
  fitSideContent();
  custom.relayout(); // side widgets take the room the rest leaves; the photo frame card may have moved
  fitMidRows();
  views.fit();
  kids.fit();
  photos.reframe(); // what's left uncovered of the photo may have changed
  refreshMarquee(); // titles are measured once everything that does not fit is gone
}
function fitSideContent(): void {
  const mid = sideEl.querySelector('.side-mid') as HTMLElement;
  const cdChips = Array.from(document.querySelectorAll<HTMLElement>('#countdowns > .cd'));
  // the planner strip centres its content: a few px into its padding is still fully visible, only more than that counts
  const slack = app.classList.contains('pbar') ? parseFloat(getComputedStyle(sideEl).paddingBottom) || 0 : 0;
  const overflowing = () => {
    const midHasContent = Array.from(mid.children).some((c) => (c as HTMLElement).style.display !== 'none' && (c as HTMLElement).offsetHeight > 0);
    // bigTime fades its mid column out with a mask: overflowing there is by design (agenda simply fades out)
    const midMasked = app.classList.contains('preset-bigTime');
    return sideEl.scrollHeight > sideEl.clientHeight + 2 + slack || (!midMasked && !midScrolls && midHasContent && mid.scrollHeight > mid.clientHeight + 2);
  };
  app.classList.remove(...FIT_STEPS);
  for (const c of cdChips) c.classList.remove('fit-hide');
  fitStrip();
  fitPlannerBar();
  // a touch screen (#51): the message, the to-dos and the side agenda scroll instead of going
  midScrolls = false;
  if (mid && calTouchOn() && !app.classList.contains('portrait')) {
    touchScroll(mid, true);
    midScrolls = mid.scrollHeight > mid.clientHeight + 2;
  }
  if (mid && !midScrolls) touchScroll(mid, false);
  if (!overflowing()) return;
  // Today: the forecast for the next hours matters more than the countdowns
  if (app.classList.contains('preset-today')) {
    for (let i = cdChips.length - 1; i >= 0 && overflowing(); i--) cdChips[i].classList.add('fit-hide');
    if (!overflowing()) return;
  }
  app.classList.add('fit-1');
  for (let i = cdChips.length - 1; i >= 1 && overflowing(); i--) cdChips[i].classList.add('fit-hide');
  if (!overflowing()) return;
  for (const step of FIT_STEPS.slice(1)) {
    app.classList.add(step);
    if (!overflowing()) break;
  }
}

/**
 * Modern big time (landscape; portrait shows a chip strip): no fade-out mask, so the side agenda shows whole rows only. Drop rows from the end (and days
 * left empty), then countdowns, until the mid column fits. Classic keeps its masked fade and is not touched.
 */
function fitMidRows(): void {
  const mid = sideEl.querySelector('.side-mid') as HTMLElement;
  const rows = Array.from(document.querySelectorAll<HTMLElement>('#side-agenda .ag-ev, #side-agenda .ag-more, #side-agenda .ag-day'));
  for (const r of rows) r.classList.remove('fit-hide');
  const agendaEl = document.getElementById('side-agenda');
  agendaEl?.classList.remove('fit-hide');
  if (!document.documentElement.classList.contains('style-modern') || !app.classList.contains('preset-bigTime') || app.classList.contains('portrait') || !mid || midScrolls) return;
  const over = () => mid.scrollHeight > mid.clientHeight + 1;
  if (!over()) return;
  const days = Array.from(document.querySelectorAll<HTMLElement>('#side-agenda .ag-day')).reverse();
  for (const day of days) {
    const items = Array.from(day.querySelectorAll<HTMLElement>('.ag-ev, .ag-more')).reverse();
    for (const it of items) {
      it.classList.add('fit-hide');
      if (!over()) break;
    }
    // a day header with no rows left goes too
    if (!day.querySelector('.ag-ev:not(.fit-hide)')) day.classList.add('fit-hide');
    if (!over()) return;
  }
  agendaEl?.classList.add('fit-hide');
  if (!over()) return;
  // still too tall (message, to-do and banners take the room): countdowns from the furthest one
  const cds = Array.from(document.querySelectorAll<HTMLElement>('#countdowns > .cd:not(.fit-hide)')).reverse();
  for (const c of cds) {
    c.classList.add('fit-hide');
    if (!over()) return;
  }
}

/**
 * Planner strip (#app.pbar, a landscape screen with layout.plannerBar top / bottom): the weather is one row after the
 * clock. It keeps the current weather and as many whole hours and days as fit: the hours go first, then the days, each
 * from the furthest, and a group left with one column goes with its line.
 */
function fitPlannerBar(): void {
  const wx = document.getElementById('weather');
  if (!wx) return;
  const groups = Array.from(wx.querySelectorAll<HTMLElement>(':scope > .wx-hourly, :scope > .wx-days'));
  const hours = Array.from(wx.querySelectorAll<HTMLElement>(':scope > .wx-hourly > *'));
  const days = Array.from(wx.querySelectorAll<HTMLElement>(':scope > .wx-days > *'));
  for (const el of [...groups, ...hours, ...days]) el.classList.remove('fit-hide');
  if (!app.classList.contains('pbar') || !sideEl.offsetWidth) return;
  const over = () => sideEl.scrollWidth > sideEl.clientWidth + 1;
  for (const el of [...hours.reverse(), ...days.reverse()]) {
    if (!over()) return;
    el.classList.add('fit-hide');
    // a group down to one column says little next to the current weather: it goes with its line
    const g = el.parentElement;
    if (g && g.querySelectorAll(':scope > :not(.fit-hide)').length < 2) g.classList.add('fit-hide');
  }
}

/** One-line strip of scheduled banners + countdown chips (topBottom): drop what does not fit entirely. */
function fitStrip(): void {
  const strip = document.querySelector('.main-strip') as HTMLElement | null;
  if (!strip || !strip.offsetWidth) return;
  const chips = Array.from(strip.querySelectorAll<HTMLElement>('.sched, .cd'));
  for (const c of chips) c.classList.remove('fit-hide');
  const maxRight = strip.getBoundingClientRect().right + 1;
  let hide = false;
  for (const c of chips) {
    if (!hide && c.getBoundingClientRect().right > maxRight) hide = true;
    if (hide) c.classList.add('fit-hide');
  }
}

function hmToMin(s: string): number {
  const m = /^(\d{1,2}):(\d{2})/.exec(s || '');
  return m ? +m[1] * 60 + +m[2] : -1;
}

// Night command (§5.6): 'on'/'off' override the automatic state until it next changes by itself (or 'auto').
let nightOverride: NightCommand = 'auto';
let overrideBase: boolean | null = null;
let nightNow = false;
/** The layout applied is this screen's night bedside view (nightMode.action 'bedside' while the night is on, #38). */
let nightBedside = false;
let nightReapplying = false;
// a tap on a dimmed Personalizado screen with controls lifts the dimming for a minute (each tap while lifted starts the
// minute again); the first tap only wakes it (widgets/canvas/touch.ts)
const WAKE_MS = 60_000;
let wakeUntil = 0;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;

function wakeFromTap(): void {
  // a tap on a screen that is not dimmed and was not woken: nothing to do
  if (!nightNow && Date.now() >= wakeUntil) return;
  wakeUntil = Date.now() + WAKE_MS;
  if (wakeTimer) clearTimeout(wakeTimer);
  wakeTimer = setTimeout(() => {
    wakeTimer = null;
    updateNight(current());
  }, WAKE_MS + 50);
  updateNight(current());
}

function autoNight(tick: Tick, nm = ctx.cfg.screen.nightMode): boolean {
  let on = false;
  if (nm.enabled) {
    const f = hmToMin(nm.from), t = hmToMin(nm.to);
    const n = tick.parts.hour * 60 + tick.parts.minute;
    if (f >= 0 && t >= 0 && f !== t) on = f < t ? n >= f && n < t : n >= f || n < t;
  }
  if (params.get('night') === '1') on = true;
  return on;
}

/** Night mode as it would be with the night settings of `cfg` (a carousel holds its off screen by these). */
function nightWith(cfg: DisplayConfig | null): boolean {
  if (!cfg?.screen?.nightMode) return false;
  if (nightOverride === 'on') return true;
  if (nightOverride === 'off') return false;
  return autoNight(current(), cfg.screen.nightMode);
}

function setNightCommand(mode: NightCommand): void {
  nightOverride = mode;
  overrideBase = mode === 'auto' ? null : autoNight(current());
  updateNight(current());
  carousel?.tick();
  renderCarDots();
}

function updateNight(tick: Tick): void {
  const nm = ctx.cfg.screen.nightMode;
  const auto = autoNight(tick);
  if (nightOverride !== 'auto' && overrideBase !== null && auto !== overrideBase) {
    nightOverride = 'auto'; // the schedule moved on: hand control back to it
    overrideBase = null;
    heartbeat.soon();
  }
  const on = (nightOverride === 'on' ? true : nightOverride === 'off' ? false : auto) && Date.now() >= wakeUntil;
  // night mode set to the bedside view (#38): the layout changes, so the whole config is applied again (it decides
  // nightBedside as this does, so its own updateNight finds them equal)
  if ((on && nm.action === 'bedside') !== nightBedside && state.config && !nightReapplying) {
    // (guarded: a minute that turns between the two looks must not apply it over and over)
    nightReapplying = true;
    try {
      applyConfig(state.config);
    } finally {
      nightReapplying = false;
    }
    return;
  }
  const was = nightNow;
  nightNow = on;
  // black (#38): the night layer fully opaque; what may still wake it (doorbell, announcement) shows at `dim`
  const black = on && nm.action === 'black';
  const dim = Number.isFinite(nm.dim) ? nm.dim : 0.35;
  night.style.opacity = !on ? '0' : black ? '1' : String(Math.min(0.95, Math.max(0, 1 - dim)));
  const root = document.documentElement;
  root.classList.toggle('night', on);
  root.classList.toggle('night-black', black);
  root.classList.toggle('night-nowake', black && nm.wake === false);
  root.style.setProperty('--night-wake', String(Math.min(1, Math.max(0.05, dim))));
  // nothing to see on a black screen: the photo and the animated background barely move
  syncEngineFps();
  if (wxfx) wxfx.night = on;
  // the bedside palette follows the night (views.ts bedside-late), a commanded one too
  if (was !== on && app.classList.contains('preset-bedside')) renderView(tick);
}

/** WebGL's frame cap: barely moving on a black screen (night or screen care), slower at night. */
function syncEngineFps(): void {
  if (!engine) return;
  const black = care.blackNow || document.documentElement.classList.contains('night-black');
  engine.fps = black ? 2 : nightNow ? 15 : 30;
}

function setOnline(ok: boolean): void {
  const was = state.online;
  set('online', ok);
  // offline: routines are plain rows (a tap could not reach the server)
  if (was !== ok) {
    if (kids.active) renderKids(current());
    // the Personalizado family cards too (their taps follow the same rule), and the Home Assistant controls
    canvasView.onData('family');
    syncHaTouch();
    canvasView.onData('ha');
  }
  statusDot.classList.toggle('show', !ok && !state.demo);
  if (state.demo || isPreview) return;
  if (!ok) offlineNote.start(lastSeen(), offlineBoot);
  else {
    offlineNote.stop();
    if (offlineBoot) void serverBack();
    else serverSeen();
  }
  syncOfflinePrivacy();
}

/**
 * The server answers a screen that started without it: everything on it is old, so all of it is asked for again
 * (what is private now, too), not only what the live channel says changed.
 */
let comingBack = false;
async function serverBack(): Promise<void> {
  if (comingBack) return;
  comingBack = true;
  useOldAnswers(false);
  // not there after all: old answers go on standing in
  if (!(await fetchConfig())) useOldAnswers(!accessDenied);
  else {
    offlineBoot = false;
    serverSeen();
    carousel?.invalidate();
    void fetchEvents();
    void fetchWeather();
    void fetchNews();
    void fetchPhotos();
    ownPhotos.refresh();
    void fetchCountdowns();
    void fetchFamily();
    if (covered) void refreshForPrivacy();
    for (const f of [haFeed, valuesFeed, dataFeed, nowPlayingFeed, commuteFeed, houseFeed]) f.refresh();
    if (state.config) keepScreen(state.config);
  }
  comingBack = false;
}

/**
 * Only the time and the date show (bootShell.ts) while what this screen may show is not known:
 *   - it went private (or changed) and the server has not said yet what it shows now: `covered`, and all it had is gone
 *   - its privacy schedule began while the server is away: what is on it was not filtered for that. It stays here and
 *     shows again when the period ends or the server is back.
 */
let covered = false;
/** The screen the time is held on, '' when it is not. */
let shellOn = '';
function syncOfflinePrivacy(c: DisplayConfig | null = state.config): void {
  const on = covered || (!state.online && !state.demo && !isPreview && privateByClock(c, serverNow())) ? c?.screenId || '-' : '';
  if (on === shellOn) return;
  // (another screen of the carousel: its own language, time zone and theme)
  if (shellOn) hideBootShell();
  shellOn = on;
  document.documentElement.classList.toggle('offline-private', !!on);
  if (on) armBootShell(c, document, true);
}

/** Screens whose privacy this page or this browser knows of: true = private the last time the server said. */
const wasPrivate = new Map<string, boolean>();
const storedPrivate = (id: string): boolean | undefined => {
  const c = loadScreenCache<DisplayConfig>(id, 'config') ?? loadCache<DisplayConfig>('config');
  return c?.screenId === id ? !!c.privacy?.active : undefined;
};
/** Counts the times private mode began on some screen: an answer asked for before the last one is asked for again. */
let privacyGen = 0;
/** How long the screen on display waits for its filtered data before only the time shows. */
const COVER_AFTER_MS = 700;
const COVER_RETRY_MS = 10_000;
let coverTimer: ReturnType<typeof setTimeout> | null = null;
const onDisplay = (): string => getActiveScreen() || state.config?.screenId || '';

/**
 * A config the server just sent, before it is kept: whether this browser may keep it, and when its screen went private
 * since the last one, what is here of it from before then may be hidden now, and goes. `before`: when that was at the
 * latest (ms).
 */
function notePrivacy(c: DisplayConfig, before = Date.now()): void {
  if (state.demo || isPreview) return;
  setKeeps(c.offline !== false);
  if (!c.screenId) return;
  const active = !!c.privacy?.active;
  const began = active && (wasPrivate.get(c.screenId) ?? storedPrivate(c.screenId)) === false;
  wasPrivate.set(c.screenId, active);
  if (!began) return;
  forgetHidden(c.screenId, before);
  // (no live event said it: asked for now)
  if (c.screenId === onDisplay() && state.config) {
    coverSoon();
    void refreshForPrivacy();
  }
}
/** Private mode began on screen `id`, said by a live event or done here. */
function goPrivate(id: string): void {
  if (state.demo || isPreview || !id || wasPrivate.get(id)) return;
  wasPrivate.set(id, true);
  forgetHidden(id);
  if (id === onDisplay()) coverSoon();
}
function coverSoon(): void {
  if (!covered) coverTimer ??= setTimeout(() => cover(), COVER_AFTER_MS);
}
/** Everything here and in this browser that screen `id` showed. (What is drawn of it goes with its new config, or cover.) */
function forgetHidden(id: string, before = Date.now()): void {
  privacyGen++;
  dropScreenData(id, loadCache<DisplayConfig>('config')?.screenId === id, bareConfig);
  dropAnswers(before);
  forgetPhotos();
  carousel?.hide(id, bareConfig);
  navBundles.delete(id);
  familyOf.delete(id);
  // (answers on their way are from before)
  if (id === familyScreen) familyTaken = ++familySeq;
  photoSpots.clear();
  ownPhotos.forget(id);
  for (const f of [haFeed, valuesFeed, dataFeed, nowPlayingFeed, commuteFeed, houseFeed]) f.forget(id);
  if (id === onDisplay()) timersUnnamed();
}
/**
 * The screen on display (or the one that comes on, `c`) has nothing it may show: what it had goes, and the time and the
 * date stay until the server says (asked again every few seconds).
 */
function cover(c: DisplayConfig | null = state.config): void {
  if (coverTimer) clearTimeout(coverTimer);
  coverTimer = setTimeout(() => void refreshForPrivacy(), COVER_RETRY_MS);
  if (!c || accessDenied || (covered && c.screenId === shellOn)) return;
  covered = true;
  syncOfflinePrivacy(c);
  calTouchReset();
  for (const k of ['events', 'countdowns', 'family', 'photos'] as const) state[k] = null;
  set('config', bareConfig(c));
}
/** What is on (or comes on) the screen is what it may show. */
function uncover(c: DisplayConfig | null = state.config): void {
  if (coverTimer) clearTimeout(coverTimer);
  coverTimer = null;
  covered = false;
  syncOfflinePrivacy(c);
}

// ---------------------------------------------------------------------------------------------
// Display access (private links / paired devices): 401 → pairing screen, 403 → "link no longer valid"
// ---------------------------------------------------------------------------------------------
let accessDenied = false;
let liveStream: { close(): void; tick?(): Promise<void> } | null = null;

/** Stop everything, forget cached data and show the pairing / invalid-link screen (no family data). */
function denyAccess(status: number): void {
  if (accessDenied || state.demo) return;
  accessDenied = true;
  // A dead private link (kiosk URL) but this browser was paired since: use the device token instead.
  // Marco Cloud continues at /pair, where "/" is not the display (pairing.ts afterPairUrl).
  if (status === 403 && credentialKind === 'key' && storedDeviceToken()) {
    clearCaches();
    void leaveNothing();
    void pairHealth().then((h) => location.replace(afterPairUrl(h)));
    return;
  }
  if (status === 403 && credentialKind === 'device') clearDeviceToken();
  // keep the language the screen was showing; the browser's language may differ
  const deniedLang = stopDisplay();
  showPairing(status === 403 ? 'invalid' : 'pair', deniedLang);
}

/** Stop timers, live channel, carousel and heartbeat and forget the data on screen. Returns the language to use next. */
function stopDisplay(): Lang {
  intervals.forEach(clearInterval);
  intervals.length = 0;
  liveStream?.close();
  carousel?.stop();
  heartbeat.stop();
  const lang = state.config ? ctx.lang : pairingLang(params);
  uncover(null);
  hideBootShell();
  offlineNote.stop();
  for (const k of ['config', 'events', 'weather', 'news', 'photos', 'countdowns', 'family'] as const) state[k] = null;
  return lang;
}

/**
 * ?screen= names no screen or carousel (404 screen_not_found): a neutral "Screen not found" page, never the default
 * screen. Opened with no screen at all from another machine (the bare address, open mode): the same page, asking for
 * a screen's link. It checks again every minute and starts normally once the screen exists (widgets/screenMissing.ts).
 */
function screenMissing(): void {
  if (accessDenied || state.demo) return;
  accessDenied = true;
  // the screen is gone, and with it what was kept to show it without the server
  clearCaches();
  void leaveNothing();
  showScreenMissing(stopDisplay(), async () => {
    try {
      // the carousel itself (or the screen in the URL), never one of its screens
      await api.config('');
      return true;
    } catch (e) {
      // access changed meanwhile: reload so the pairing / invalid-link screen takes over
      return e instanceof ApiError && (e.status === 401 || e.status === 403);
    }
  }, { bare: !screenKey && !credential });
}

/** True (and the access screen shown) when `e` is a 401 / 403, or a 404 screen_not_found, from the display API. */
function deniedBy(e: unknown): boolean {
  if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
    denyAccess(e.status);
    return true;
  }
  // On a carousel a 404 is about one of its screens (deleted meanwhile), not about what this display opened: the
  // carousel goes on without it.
  if (isScreenNotFound(e) && !getActiveScreen()) {
    screenMissing();
    return true;
  }
  return false;
}

const isScreenNotFound = (e: unknown) => e instanceof ApiError && e.status === 404 && e.code === 'screen_not_found';

/**
 * True (and the "Screen not found" page shown) when `e` is a 404 screen_not_found for what the display opened: the
 * live channels and `api.config('')` always ask for that, so on a carousel this means the carousel itself is gone.
 */
function targetMissing(e: unknown): boolean {
  if (!isScreenNotFound(e)) return false;
  screenMissing();
  return true;
}

/**
 * The SSE stream failed while a carousel rotates. EventSource never tells the status, so a carousel deleted while
 * the display was offline (the `reload` event missed) would keep it retrying a 404 forever: ask for the carousel
 * itself, at most once a minute.
 */
let targetCheckedAt = 0;
async function checkTarget(): Promise<void> {
  if (accessDenied || state.demo || !getActiveScreen()) return;
  const now = Date.now();
  if (now - targetCheckedAt < 60_000) return;
  targetCheckedAt = now;
  try {
    await api.config('');
  } catch (e) {
    if (!deniedBy(e)) targetMissing(e);
  }
}

// ---------------------------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------------------------
function eventsRange(cfg: DisplayConfig = ctx.cfg): [string, string] {
  // the agenda view looks further ahead than the grid (calendar.agendaDays; 'auto' up to AGENDA_AUTO_MAX_DAYS), and
  // Personalizado as far as its calendars look ahead (canvasCore.js canvasEventsNeed, at most 6 weeks). The window is
  // worked out in server/core/bootstrap.js, so the page bootstrap asks for the same one.
  const view = params.get('view') || cfg.calendar.view;
  // the day's layout: the night bedside view (#38) adds its own days (night), all day long
  const preset = dayPreset(cfg);
  return eventsWindow(current().dayKey, {
    weekStart: cfg.calendar.weekStart ?? 1, startOn: cfg.calendar.startOn, weeks: cfg.calendar.weeks ?? 5,
    agenda: preset === 'agenda' || view === 'agenda', agendaDays: cfg.calendar.agendaDays,
    canvas: preset === 'canvas' && cfg.canvas ? cfg.canvas : null,
    night: nightViewOf(cfg),
  });
}

/** The range the last events request asked for (the admin preview asks again when a draft changes it). */
let fetchedRange = '';

/** These say whether the answer came. */
async function fetchEvents(): Promise<boolean> {
  if (state.demo) {
    const m = mockEvents(current().now);
    if (state.events?.hash !== m.hash) set('events', m);
    return true;
  }
  const gen = privacyGen;
  try {
    const [from, to] = eventsRange();
    fetchedRange = `${from}/${to}`;
    const sid = getActiveScreen();
    const r = await api.events(from, to);
    if (gen !== privacyGen) return fetchEvents();
    setOnline(true);
    if (r.errors?.length) console.warn('[events] source errors', r.errors);
    if (sid) carousel?.put(sid, 'events', r);
    if (sid !== getActiveScreen() || (!!switchPending && sid === switchPending)) return true; // the carousel moved on: the answer is kept for that screen
    if (!state.events || state.events.hash !== r.hash) {
      set('events', r);
      saveCache('events', r);
    }
    return true;
  } catch (e) {
    if (deniedBy(e)) return false;
    console.warn('[events]', (e as Error).message);
    setOnline(false);
    return false;
  }
}

/** The demo's weather (?demo=1): the screen's place and every other place it shows, made up (mock.ts). */
function demoWeather(cfg: DisplayConfig | null): WeatherResponse {
  const [own, ...others] = cfg?.weather ? weatherPlacesOf(cfg.weather, cfg.canvas?.items ?? null) : [];
  const w = own?.home === false ? mockPlaceWeather(current().now, own, own.key) : mockWeather(current().now, params.get('wx'));
  if (own) w.placeKey = own.key;
  if (others.length) w.places = Object.fromEntries(others.map((p) => [p.key, mockPlaceWeather(current().now, p, p.key)]));
  return w;
}

async function fetchWeather(): Promise<void> {
  if (state.demo) return set('weather', demoWeather(state.config));
  try {
    const sig = weatherSig(state.config);
    const r = await api.weather();
    weatherByLang.set(sig, { w: r, at: Date.now() });
    if (sig !== weatherSig(state.config)) return;
    set('weather', r);
    saveCache('weather', r);
  } catch (e) {
    if (deniedBy(e)) return;
    console.warn('[weather]', (e as Error).message);
  }
}

async function fetchNews(): Promise<void> {
  if (state.demo) return set('news', mockNews());
  try {
    const r = await api.news();
    set('news', r);
    saveCache('news', r);
  } catch (e) {
    if (deniedBy(e)) return;
    console.warn('[news]', (e as Error).message);
  }
}

/** When the last photo list came (0 = none yet). */
let photosAt = 0;
let ruleDay = '';
let ruleRev: number | null = null;

/** A check asked within 10 s of the last list, done once they are up (0 = none waiting). */
let bgRuleTimer: ReturnType<typeof setTimeout> | 0 = 0;

/**
 * A screen with special backgrounds (#14, `background.special`): the rule that holds may change with the events, the
 * config or the day. A server that pushes a live `photos` event says so itself; Marco Cloud does not, so the display
 * asks for its photos again then (at most every 10 s, and never before its first list), and fetchPhotos changes the
 * photo at once when the rule changed. A check asked sooner waits for the 10 s instead of being dropped: a save that
 * only changes a rule's pace comes right after a fetch (the events of the same save), and would otherwise wait hours.
 */
function checkBgRule(): void {
  if (state.demo || !(ctx.cfg?.background?.special || ownPhotos.anySpecial()) || !photosAt) return;
  const soon = photosAt + 10_000 - Date.now();
  if (soon > 0) {
    bgRuleTimer ||= setTimeout(() => {
      bgRuleTimer = 0;
      checkBgRule();
    }, soon);
    return;
  }
  void fetchPhotos();
  ownPhotos.refresh();
}

/** When a Foto card last asked for the next batch (morePhotos): at most one every 30 s, whatever the cards' intervals. */
let moreAt = 0;

/** A Foto card went through the whole batch: the next one, after the photo it showed last (AdapterEnv.morePhotos). */
function morePhotos(after: string): void {
  if (state.demo || Date.now() - moreAt < 30_000) return;
  moreAt = Date.now();
  void fetchPhotos(after);
}

async function fetchPhotos(after = photos.lastKey): Promise<void> {
  if (state.demo) {
    // &photo=drawn|hills|moving: drawings in place of the stock photos, nothing asked to the internet (demoPhotos.ts)
    const drawn = params.get('photo') ?? '';
    return set('photos', ['drawn', 'hills', 'moving'].includes(drawn) ? (await import('./demoPhotos')).drawnPhotos(drawn) : mockPhotos(ctx.cfg.background.stockTopic));
  }
  const gen = privacyGen;
  try {
    const sid = getActiveScreen();
    // the Personalizado sidebar's photo with photos of its own (#41): its list, not the Fondo's
    const r = await api.photos(20, after, undefined, ctx.cfg.background.own);
    if (gen !== privacyGen) return fetchPhotos(after);
    photosAt = Date.now();
    if (sid) carousel?.put(sid, 'photos', r);
    if (sid !== getActiveScreen() || (!!switchPending && sid === switchPending)) return;
    // another special background took over (or ended): the new photos show at once, not at the next change
    const ruleChanged = !!state.photos && (state.photos.rule ?? '') !== (r.rule ?? '');
    if (photoSig) photoSig = photoSigOf(ctx.cfg.background, r.rule);
    set('photos', r);
    if (ruleChanged) void photos.next();
  } catch (e) {
    if (deniedBy(e)) return;
    console.warn('[photos]', (e as Error).message);
    if (!state.photos) set('photos', mockPhotos());
  }
}

async function fetchCountdowns(): Promise<boolean> {
  if (state.demo) {
    set('countdowns', mockCountdowns(current().now));
    return true;
  }
  const gen = privacyGen;
  try {
    const sid = getActiveScreen();
    const r = await api.countdowns();
    if (gen !== privacyGen) return fetchCountdowns();
    if (sid) carousel?.put(sid, 'countdowns', r);
    if (sid !== getActiveScreen() || (!!switchPending && sid === switchPending)) return true;
    if (!state.countdowns || state.countdowns.hash !== r.hash || state.countdowns.today !== r.today) {
      set('countdowns', r);
      saveCache('countdowns', r);
    }
    return true;
  } catch (e) {
    if (deniedBy(e)) return false;
    // older server without /api/countdowns (404) or offline: keep what we have
    console.warn('[countdowns]', (e as Error).message);
    return false;
  }
}

// ---------------------------------------------------------------------------------------------
// Familia (kids layouts): today's routines, stars and the meals of the week of the screen on display. Asked for only
// when a kids layout is on and Familia is on; a carousel keeps the last answer of each screen for when it is back.
// ---------------------------------------------------------------------------------------------
const familyOf = new Map<string, FamilyDisplayState>();
let familyScreen = '';
let familySig = '';
/** Requests are numbered when they leave; an answer to a request older than the one shown last is dropped. */
let familySeq = 0;
let familyTaken = 0;
/** Taps still on their way (routine → done, and which tap): laid over every answer, so a tick never jumps back. */
const familyPending = new Map<string, { done: boolean; n: number }>();
let familyTaps = 0;

/** A kids layout, or a Personalizado screen with a family card (canvasCore: kinds with `family`), and Familia on. */
const wantsFamily = () => {
  if (!state.config || !ctx.cfg.family?.enabled) return false;
  const p = effectivePreset(ctx.cfg);
  // (the Simple day says whose an event is)
  return isKidsPreset(p) || p === 'simpleDay' || (p === 'canvas' && canvasCards(ctx.cfg.canvas?.items).some((it) => !it.disabled && CANVAS_KINDS[it.kind]?.family));
};

/** The answer to request `seq` for screen `sid`: kept unless a newer request was answered first, with the taps on top. */
function takeFamily(sid: string, seq: number, r: FamilyDisplayState): void {
  if (sid !== familyScreen || seq < familyTaken) return;
  familyTaken = seq;
  familyOf.set(sid, r);
  saveScreenCache(sid, 'family', r);
  let shown = r;
  for (const [id, p] of familyPending) shown = withToggle(shown, id, p.done);
  set('family', shown);
  planFamilyRefresh(r);
}

let familyRefresh: ReturnType<typeof setTimeout> | null = null;
/**
 * A chore comes back at `refreshAt` (#53): the family data is asked for again a second after it (in 30 s when this
 * clock says that time is gone, it is ahead of the server's; nothing when it is more than a day ahead).
 */
function planFamilyRefresh(r: FamilyDisplayState): void {
  if (familyRefresh) clearTimeout(familyRefresh);
  familyRefresh = null;
  if (!r.refreshAt) return;
  const ms = Date.parse(r.refreshAt) - Date.now() + 1000;
  if (!Number.isFinite(ms) || ms > 86_400_000) return;
  familyRefresh = setTimeout(() => {
    familyRefresh = null;
    void fetchFamily();
  }, ms > 0 ? ms : 30_000);
}

async function fetchFamily(): Promise<boolean> {
  if (!wantsFamily()) return false;
  if (state.demo) {
    set('family', mockFamily(current().now, ctx.cfg));
    return true;
  }
  const gen = privacyGen;
  const sid = familyScreen;
  const seq = ++familySeq;
  try {
    const r = await api.family();
    if (gen !== privacyGen) return fetchFamily();
    takeFamily(sid, seq, r);
    return true;
  } catch (e) {
    if (e instanceof ApiError && e.status === 404 && e.code === 'family_off') {
      set('family', null);
      return true;
    }
    if (deniedBy(e)) return false;
    console.warn('[family]', (e as Error).message);
    return false;
  }
}

/**
 * A new config: another carousel screen shows its own family data at once (the last one seen), and the family data is
 * asked for again when what decides it changed (screen, saved settings, layout, privacy).
 */
function syncFamily(c: DisplayConfig): void {
  const id = c.screenId || '';
  if (id !== familyScreen) {
    // the first config keeps what came from this browser's cache (offline boot)
    if (familyScreen) state.family = familyOf.get(id) ?? null;
    familyScreen = id;
    familyTaken = 0;
    familyPending.clear();
  }
  const sig = `${id}|${c.revision}|${effectivePreset(ctx.cfg)}|${wantsFamily() ? 1 : 0}|${c.privacy?.active ? 1 : 0}|${JSON.stringify(c.family ?? null)}`;
  if (sig === familySig) return;
  familySig = sig;
  void fetchFamily();
}

/**
 * A tap on a routine: shown at once, sent to the server, put back if it says no. `memberId`: who did an up for grabs
 * chore (#53).
 */
/** A kid redeems a reward on this screen (#53): sent, and the screen takes the family state the server answers with. */
async function redeemReward(rewardId: string, memberId: string): Promise<boolean> {
  const fam = state.family;
  if (!fam?.redeem || !kidsTouch()) return false;
  if (state.demo) {
    const cost = fam.rewards?.find((r) => r.id === rewardId)?.cost ?? 0;
    set('family', { ...fam, members: fam.members.map((m) => (m.id === memberId && m.points !== null ? { ...m, points: Math.max(0, m.points - cost) } : m)) });
    return true;
  }
  const sid = familyScreen;
  const seq = ++familySeq;
  const r = await withPin('redeem', () => api.familyRedeem(rewardId, memberId));
  // (nobody typed the PIN)
  if (!r) return false;
  if (r.code || !r.state) {
    if ((r.status === 401 || r.status === 403) && r.code !== 'redeem_off' && deniedBy(new ApiError('redeem', r.status, r.code ?? ''))) return false;
    console.warn('[family] redeem', r.code);
    void fetchFamily();
    return false;
  }
  takeFamily(sid, seq, r.state);
  if (r.undo && touchSwitch('undo')) offerServerUndo(r.undo, ctx.t('undoRedeem', { reward: fam.rewards?.find((x) => x.id === rewardId)?.title ?? '' }), () => void fetchFamily());
  return true;
}

/** "Undo" of something the server can take back (POST /api/display/undo). */
function offerServerUndo(id: string, text: string, after: () => void): void {
  offerUndo({
    text,
    undo: async () => {
      const { code } = await api.undo(id);
      after();
      return code ? ctx.t(code === 'too_late' || code === 'not_found' ? 'undoLate' : 'undoFailed') : null;
    },
  });
}

/** `quiet`: it is the undo of another tap, which offers none itself. */
function toggleChore(choreId: string, done: boolean, memberId?: string, quiet = false): void {
  const fam = state.family;
  if (!fam || !kidsTouch()) return;
  kids.pop(choreId);
  set('family', withToggle(fam, choreId, done, memberId));
  if (state.demo) return;
  const sid = familyScreen;
  const seq = ++familySeq;
  const n = ++familyTaps;
  familyPending.set(choreId, { done, n });
  // this tap is settled (a later tap on the same routine keeps its own)
  const settle = () => {
    if (familyPending.get(choreId)?.n === n) familyPending.delete(choreId);
  };
  const sent = api.familyToggle(choreId, done, undefined, memberId);
  if (!quiet && touchSwitch('undo')) {
    const title = [...fam.chores, ...(fam.grabs ?? [])].find((c) => c.id === choreId)?.title ?? '';
    offerUndo({
      text: ctx.t(done ? 'undoTicked' : 'undoUnticked', { title }),
      // the other way once the first answer is in, so the two never cross
      undo: async () => {
        await sent.catch(() => undefined);
        if (sid === familyScreen) toggleChore(choreId, !done, memberId, true);
        // the carousel shows another screen by now: that one asks for its routines again when it comes back
        else return api.familyToggle(choreId, !done, sid, memberId).then(() => null, () => ctx.t('undoFailed'));
        return null;
      },
    });
  }
  sent.then(
    (r) => {
      settle();
      takeFamily(sid, seq, r.state);
    },
    (e: unknown) => {
      settle();
      // 403 touch_off: taps were turned off (or the screen went private) meanwhile; other 401 / 403: access is gone
      if (e instanceof ApiError && (e.status === 401 || e.status === 403) && e.code !== 'touch_off' && deniedBy(e)) return;
      console.warn('[family] toggle', (e as Error).message);
      const base = familyOf.get(sid);
      if (sid === familyScreen && state.family && !familyPending.has(choreId)) {
        const was = base?.grabs?.find((g) => g.id === choreId);
        set('family', was ? { ...state.family, grabs: state.family.grabs?.map((g) => (g.id === choreId ? was : g)) } : withToggle(state.family, choreId, base?.chores.find((c) => c.id === choreId)?.done ?? !done));
      }
      void fetchFamily();
    },
  );
}

async function fetchConfig(): Promise<boolean> {
  const gen = privacyGen;
  try {
    const sid = getActiveScreen();
    let c: DisplayConfig;
    try {
      c = await api.config();
    } catch (e) {
      // a carousel screen deleted meanwhile: ask for the carousel itself (the screen it shows now)
      if (!sid || !isScreenNotFound(e)) throw e;
      try {
        c = await api.config('');
      } catch (e2) {
        if (targetMissing(e2)) return false; // the carousel itself is gone
        throw e2;
      }
    }
    if (gen !== privacyGen) return fetchConfig();
    notePrivacy(c);
    setOnline(true);
    // a screen shown by touch that this display may not open now (its own is private): back to its own
    if (sid && c.screenId !== sid && navIdle?.current?.mode === 'visit' && navIdle.current.screenId === sid) {
      void navGoHome();
      return false;
    }
    if (sid && c.target?.kind === 'carousel' && c.screenId === sid) carousel?.put(sid, 'config', c);
    if (sid && (sid !== getActiveScreen() || (!!switchPending && sid === switchPending))) return true; // kept for that screen; the one on display is not touched
    if (!visitConfig(c)) saveCache('config', c);
    set('config', c);
    return true;
  } catch (e) {
    if (deniedBy(e)) return false;
    console.warn('[config]', (e as Error).message);
    setOnline(false);
    return false;
  }
}

let photoSig = '';
let privateSig = '';
let wasBare = false;
/**
 * What decides the photo list of a screen (a carousel keeps the list when the next screen has the same): its photo
 * settings and the special background that holds on it (`rule`, the signature /api/photos answers with).
 */
const photoSigOf = (b: { enabled: boolean; source: string; stockTopic: string; order?: string; immich?: { albumIds?: string[]; favoritesOnly?: boolean }; files?: string[]; foldersSig?: string; clips?: PhotoClips; own?: string }, rule = '') =>
  `${b.enabled}|${b.source}|${b.stockTopic}|${b.order ?? 'random'}|${(b.immich?.albumIds ?? []).join(',')}|${b.immich?.favoritesOnly ? 1 : 0}|${rule}${b.own ? `|${b.own}` : ''}${b.files?.length ? `|${b.files.join('/')}` : ''}${b.foldersSig ? `|${b.foldersSig}` : ''}${b.clips ? `|${JSON.stringify(b.clips)}` : ''}`;
/**
 * A screen's photo settings as its slideshow uses them: the Fondo, or the Personalizado sidebar's own photos (#41).
 * ctx.cfg.background already is this for the screen on display (applyConfig); a carousel's other screens need it too.
 */
function slideBgOf(cfg: DisplayConfig): DisplayConfig['background'] {
  const own = effectivePreset(cfg) === 'canvas' ? sidebarOwnPhotos(cfg.canvas, isPortrait(cfg)) : null;
  return own ? { ...cfg.background, source: own.source, stockTopic: own.stockTopic, order: own.order, immich: own.immich, files: own.files, foldersSig: 'foldersSig' in own ? own.foldersSig : undefined, clips: own.clips, own: 'sidebar' } : cfg.background;
}
on('config', (s) => {
  if (!s.config) return;
  // the first config is the display's own (what it is bound to); before the cards ask for their photos
  // (a config with no `target` comes from a server older than carousels: the screen itself)
  if (!homeId() && !isPreview) setHome(s.config.target?.id || s.config.screenId || '');
  // before the cards are drawn, so a new Home Assistant card asks for its states with this screen's config
  haFeed.config(s.config);
  valuesFeed.config(s.config);
  dataFeed.config(s.config);
  applyConfig(s.config);
  // after the URL overrides (?np=), which applyConfig puts on ctx.cfg
  nowPlayingFeed.config(ctx.cfg);
  renderNowPlayingLine();
  commuteFeed.config(s.config);
  houseFeed.config(s.config);
  const priv = s.config.privacy;
  const privSig = priv?.active ? 'on' : 'off';
  const privChanged = privateSig !== '' && privSig !== privateSig;
  // from only the time to what the server sent: no photo is on
  const bare = !!(s.config as KeptConfig).bare;
  const uncovering = wasBare && !bare;
  wasBare = bare;
  privateSig = privSig;
  if (privChanged && priv?.active) stopClips();
  applyPrivacy(priv);
  armCanvasSchedule(s.config.canvas?.next);
  // photo source changed in the admin → fetch a fresh list right away; privacy mode with "hide photos" also
  // replaces the photo on screen at once
  const sig = photoSigOf(ctx.cfg.background, state.photos?.rule);
  // a saved change (another revision) may change which special background holds
  if (photoSig && sig === photoSig && ruleRev !== null && s.config.revision !== ruleRev) checkBgRule();
  ruleRev = s.config.revision;
  // (one that private mode hides is not kept for when the new list does not come)
  if (photoSig && sig !== photoSig) {
    if (privChanged && priv?.active) state.photos = null;
    void fetchPhotos().then(() => (privChanged || uncovering ? photos.next() : undefined));
  }
  photoSig = sig;
  // the photo cards with photos of their own: stock photos while private with "hide photos", theirs again after
  if (privChanged || uncovering) ownPhotos.refresh();
  syncCarousel(s.config);
  syncNav(s.config);
  syncFamily(s.config);
  // an unsaved draft in the admin preview may show other days (weeks, weekStart, startOn): fetch the events they need
  if (isPreview && fetchedRange && eventsRange().join('/') !== fetchedRange) void fetchEvents();
  // other places to show (the screen's place or a card's changed): their weather at once (the demo makes it up); not
  // in the preview, where unsaved places come from the admin (weatherPlaces.ts)
  const wsig = weatherSig(s.config);
  if (wsig !== weatherShownSig && (state.demo || (weatherShownSig && !isPreview && !weatherByLang.has(wsig)))) void fetchWeather();
  weatherShownSig = wsig;
});
/** weatherSig of the config the weather was last asked for. */
let weatherShownSig = '';

// ---------------------------------------------------------------------------------------------
// Carousel (web/display/carousel.ts): a display bound to a carousel shows its screens one after another. A display
// bound to a plain screen never creates one, so nothing here runs for it.
// ---------------------------------------------------------------------------------------------
let carousel: CarouselController | null = null;
/** Booted from this browser's cache (server unreachable): what the carousel starts with is old, not fresh. */
let offlineBoot = false;
/** ?step=<slug> shows one step only, ?carousel=0 stays on the first step (testing, the admin preview). */
const stepParam = (params.get('step') || '').trim().toLowerCase() || null;
const carouselFrozen = params.get('carousel') === '0';
/**
 * Weather per language and places (weatherPlaces.ts weatherSig): screens of a carousel may speak different languages
 * and show other places.
 */
const weatherByLang = new Map<string, { w: WeatherResponse; at: number }>();

function syncCarousel(c: DisplayConfig): void {
  const block = c.carousel;
  if (!block || c.target?.kind !== 'carousel' || !c.screenId) {
    // the carousel was deleted or this display was moved: start again with what it is bound to now
    if (carousel && !state.demo) location.reload();
    return;
  }
  if (carousel) {
    // the server answered with another screen (the one on display left the carousel): that one is on display now
    if (c.screenId !== carousel.current) {
      carousel.adopt(c.screenId);
      setActiveScreen(c.screenId);
    }
    carousel.revisionSeen(c.revision);
    carousel.update(block, c.datetime.timezone);
    return;
  }
  carousel = new CarouselController(block, c.datetime.timezone, c.screenId, {
    now: () => serverNow(),
    night: (cfg) => nightWith(cfg),
    // a ring, or an announcement shown big (a corner one stays on every screen anyway)
    alertOn: () => doorbell.active || announcements.expandedCount > 0,
    fetch: fetchBundle,
    show: showScreen,
    // the next screen starts other photos: load its first one now, so the switch shows it at once
    upcoming: (_id, b) => {
      const s = photoStart(b);
      if (s && b.config) void photos.prepare(s.list, s.idx, b.config.background);
    },
    refreshed: (id, b, parts) => {
      if (id !== getActiveScreen()) return;
      // (what private mode may hide does not go in without its filter: refreshForPrivacy goes on asking)
      if (b.dirty) return;
      if (parts.includes('config') && b.config && b.config !== state.config) set('config', b.config);
      if (parts.includes('events') && b.events && b.events !== state.events) set('events', b.events);
      if (parts.includes('countdowns') && b.countdowns && b.countdowns !== state.countdowns) set('countdowns', b.countdowns);
      saveShown(b);
      if (covered && parts.includes('config')) uncover();
    },
    pin: stepParam,
    frozen: carouselFrozen,
    save: state.demo ? undefined : (id, part, v) => saveScreenCache(id, part, v),
  });
  carousel.onChange = () => {
    canvasView.onData('nav');
    syncCarTouch();
  };
  syncCarTouch();
  setActiveScreen(c.screenId);
  document.documentElement.classList.add('has-carousel');
  // offline: what came from the cache is marked old (at = 0), so it is fetched again as soon as the server answers
  const at = offlineBoot ? 0 : undefined;
  carousel.put(c.screenId, 'config', c, at);
  if (state.events) carousel.put(c.screenId, 'events', state.events, at);
  if (state.countdowns) carousel.put(c.screenId, 'countdowns', state.countdowns, at);
  if (state.photos) carousel.put(c.screenId, 'photos', state.photos, at);
  // offline boot: what this browser kept of the other screens (they are refreshed before they show)
  if (!state.demo) {
    for (const st of [...block.steps, { screenId: block.offScreenId }]) {
      if (!st.screenId || st.screenId === c.screenId || carousel.bundles.has(st.screenId)) continue;
      const cfg = loadScreenCache<DisplayConfig>(st.screenId, 'config');
      if (!cfg) continue;
      // the server is there: each screen comes from it before it shows, and one that went private while this display
      // was off never shows what was kept of it before
      if (!offlineBoot) {
        wasPrivate.set(st.screenId, !!cfg.privacy?.active);
        dropScreenCache(st.screenId);
        continue;
      }
      carousel.put(st.screenId, 'config', cfg, 0);
      const ev = loadScreenCache<EventsResponse>(st.screenId, 'events');
      if (ev) carousel.put(st.screenId, 'events', ev, 0);
      const cd = loadScreenCache<CountdownsResponse>(st.screenId, 'countdowns');
      if (cd) carousel.put(st.screenId, 'countdowns', cd, 0);
    }
  }
  // what was kept of a screen that went private: the server was not asked since
  for (const [id, b] of carousel.bundles) if ((b.config as KeptConfig | null)?.bare) carousel.invalidate(id);
  carousel.start();
  // the demo of the navigation cards (&carousel=1&nav=1) starts on its first step, the screen with the cards;
  // &carStart=N starts any demo carousel on step N (otherwise the wall clock picks it, which tests cannot pin)
  if (state.demo) {
    const first = params.get('nav') === '1' ? '0' : params.get('carStart');
    if (first !== null && /^\d{1,2}$/.test(first)) carousel.jumpTo(Number(first));
  }
  // ?try=1 (the admin's "Probar" in the preview): a switch every few seconds, so the animation can be seen
  if (params.get('try') === '1' && !tryTimer) {
    tryTimer = setInterval(() => {
      if (!app.classList.contains('booting')) carousel?.tryNext();
    }, TRY_EVERY_MS);
  }
}
const TRY_EVERY_MS = 4000;
let tryTimer: ReturnType<typeof setInterval> | null = null;

/** Fetch parts of one carousel screen's data (a prefetch, or a screen shown without data yet). */
async function fetchBundle(id: string, parts: BundlePart[], known: DisplayConfig | null): Promise<Partial<Pick<Bundle, BundlePart>>> {
  if (state.demo) {
    // a demo with no carousel (&preset=canvas&shot=nav) goes to the carousel's screens as plain screens
    const found = mockCarouselConfigs().find((x) => x.screenId === id) ?? mockNavScreens().find((x) => x.screenId === id) ?? null;
    const plain = mockConfig();
    const cfg = carousel || !found ? found : id === plain.screenId ? plain : { ...found, target: undefined, carousel: null };
    const t = current().now;
    return { config: cfg, events: mockEvents(t), countdowns: mockCountdowns(t), photos: mockPhotos(cfg?.background.stockTopic) };
  }
  const out: Partial<Pick<Bundle, BundlePart>> = {};
  const one = async <T,>(fn: () => Promise<T>): Promise<T | null> => {
    try {
      return await fn();
    } catch (e) {
      if (deniedBy(e)) throw e;
      return null;
    }
  };
  const cfg = parts.includes('config') ? await one(() => api.config(id).catch((e) => {
    // (a screen's privacy schedule goes on by the clock then: syncOfflinePrivacy)
    if (!isScreenNotFound(e)) setOnline(false);
    throw e;
  })) : known;
  if (!cfg) return {};
  // the server answers with another screen when this one left the carousel, or may not be opened now: keep nothing
  if (cfg.screenId !== id) {
    carousel?.bundles.delete(id);
    return {};
  }
  if (parts.includes('config')) {
    notePrivacy(cfg);
    out.config = cfg;
  }
  const [from, to] = eventsRange(cfg);
  const [events, countdowns, ph] = await Promise.all([
    parts.includes('events') ? one(() => api.events(from, to, id)) : null,
    parts.includes('countdowns') ? one(() => api.countdowns(id)) : null,
    parts.includes('photos') ? one(() => api.photos(20, '', id, slideBgOf(cfg).own)) : null,
  ]);
  if (events) out.events = events;
  if (countdowns) out.countdowns = countdowns;
  if (ph) out.photos = ph;
  const sig = weatherSig(cfg);
  if (parts.some((k) => k !== 'config') && sig !== weatherSig(state.config) && !(Date.now() - (weatherByLang.get(sig)?.at ?? 0) < 10 * 60_000)) {
    const w = await one(() => api.weather(id));
    if (w) weatherByLang.set(sig, { w, at: Date.now() });
  }
  return out;
}

/**
 * The plain caches (config, events, countdowns) always hold the screen on display, all three from the same one:
 * an offline boot reads them together. Each screen also keeps its own copy (saveScreenCache).
 */
function saveShown(b: Bundle): void {
  if (state.demo || !b.config || visitConfig(b.config)) return;
  saveCache('config', b.config);
  if (b.events) saveCache('events', b.events);
  if (b.countdowns) saveCache('countdowns', b.countdowns);
}

/** The GL side of a carousel switch (null without WebGL). */
const switchGL = (): SwitchGL | null => {
  const e = engine;
  if (!e) return null;
  return {
    canvas: e.canvas,
    snapshot: () => e.snapshot(),
    dissolve: (from, ms) => {
      if (!dissolve || engine !== e) return false;
      dissolve.run(from, ms);
      return true;
    },
    stopDissolve: () => dissolve?.stop(),
    holdRects: (on) => e.holdRects(on),
  };
};
const switcher = new ScreenSwitcher(app, switchGL);
// the new screen sits still now: measure its titles again (they were off screen or moving during the switch)
switcher.onDone = refreshMarquee;
/**
 * ?lite=1, ?lowpower=1 or very little memory: every carousel switch is a short fade of #app. A Raspberry Pi gets the
 * real animation (it copes), so this does not ask the board or the GPU.
 */
const switchLight = lite || params.get('lowpower') === '1'
  || isLowPower((navigator as { deviceMemory?: number }).deviceMemory, navigator.hardwareConcurrency);
/** The Personalizado low-power look (no blur, no flip): the above, or a Raspberry Pi and the like. */
let lowPower = switchLight || isArmLinuxUA(navigator.userAgent);
/** Recent Chromium says "Linux x86_64" on ARM too: ask the client hints and the GPU name. */
function detectLowPower(): void {
  if (lowPower) return;
  const uad = (navigator as { userAgentData?: { mobile?: boolean; platform?: string; getHighEntropyValues?: (h: string[]) => Promise<{ architecture?: string }> } }).userAgentData;
  void uad?.getHighEntropyValues?.(['architecture']).then(
    (v) => {
      if (isArmDesktop(v.architecture, uad.platform, uad.mobile)) setLowPower();
    },
    () => undefined,
  );
}
detectLowPower();
/** The GL renderer name, read once the engine runs (no extra context just for this). */
let gpuChecked = false;
/** A Mali GPU (isMaliGPU): carousel switches are the light fade there. */
let maliGPU = false;
function checkGPU(): void {
  // read even when the device is already known as slow: the switch needs to know whether it is a Mali
  if (gpuChecked || !engine) return;
  gpuChecked = true;
  try {
    const gl = engine.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    if (isMaliGPU(String(name ?? ''))) maliGPU = true;
    if (isLowPowerGPU(String(name ?? ''))) setLowPower();
  } catch { /* no name: keep what we know */ }
}

/** Detection found a slow device after the screen was drawn: the Personalizado look follows at once. */
function setLowPower(): void {
  if (lowPower) return;
  lowPower = true;
  syncLowPower();
  syncGLPerf();
}

/**
 * Personalizado's low-power look: lite, a slow device, or canvas.perf 'low' on this screen (no blur, no flip, no
 * seconds hand). ?blur=1 lifts it (not lite).
 */
function canvasLow(): boolean {
  if (lite) return true;
  if (params.get('blur') === '1') return false;
  return lowPower || ctx.cfg?.canvas?.perf === 'low';
}

/** .low-power on <html> while a Personalizado screen is on and canvasLow(); applied again whenever either changes. */
function syncLowPower(): void {
  const on = !!ctx.cfg && effectivePreset(ctx.cfg) === 'canvas' && !!ctx.cfg.canvas && canvasLow();
  const root = document.documentElement;
  if (root.classList.contains('low-power') === on) return;
  root.classList.toggle('low-power', on);
  canvasView.lowChanged();
}

/**
 * A Personalizado screen with a plain or animated background starts no GL engine, so the GPU name would never be
 * read (and over plain http:// on a Pi or a Fire TV the client hints are missing too): ask a throwaway 1×1 WebGL
 * context once, then let it go.
 */
function probeGPU(): void {
  if (lowPower || gpuChecked || lite) return;
  if (engine) return checkGPU();
  gpuChecked = true;
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const gl = (c.getContext('webgl') ?? c.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (isMaliGPU(String(name ?? ''))) maliGPU = true;
    if (isLowPowerGPU(String(name ?? ''))) setLowPower();
  } catch { /* no WebGL: keep what we know */ }
}

/** Carousel screens with other photos: where each slideshow was when its screen left (by photo settings). */
const photoSpots = new Map<string, { photos: PhotosResponse; at: SlideshowPosition }>();

/** Longest wait for the next screen's first photo before a switch goes on without it (ms). */
const PHOTO_WAIT_MS = 1500;

/**
 * The photo a carousel screen starts with when it comes on, when it has other photo settings than the screen on
 * display: the one after where its slideshow was left, or the first of its list. Null when the slideshow just goes
 * on (same settings), or at the end of a batch (the slideshow fetches the next one first).
 */
function photoStart(b: Bundle): { list: Photo[]; idx: number } | null {
  const bg = b.config?.background;
  if (!bg?.enabled || !photoSig) return null;
  const sig = photoSigOf(slideBgOf(b.config!), b.photos?.rule);
  if (sig === photoSig) return null;
  const spot = photoSpots.get(sig);
  const list = spot ? spot.at.list : b.photos?.photos ?? [];
  const idx = spot ? spot.at.idx + 1 : 0;
  return idx >= 0 && idx < list.length ? { list, idx } : null;
}

/**
 * Put one carousel screen on display from its bundle: no request, animated as the carousel says (switchPlan.ts).
 * When the new screen has other photos, its first photo is loaded before the switch (a few seconds ahead through
 * the carousel's `upcoming`, or here for PHOTO_WAIT_MS at most) and goes in with the screen, so the switch is the
 * only animation; when it is not ready in time the slideshow changes the photo after the switch as before.
 */
function showScreen(id: string, b: Bundle, sw: SwitchInfo): void {
  // from now on, answers for the screen that leaves are kept for it and never shown
  setActiveScreen(id);
  // a sheet or a calendar moved by touch belongs to the screen that leaves
  calTouchReset();
  const booting = app.classList.contains('booting');
  const start = booting ? null : photoStart(b);
  let plan: SwitchPlan | null = null;
  const apply = () => {
    if (switchPending === id) switchPending = '';
    if (!b.config || accessDenied || getActiveScreen() !== id) return;
    // it changed, or went private, and the server could not be asked: only the time and the date
    if (b.dirty) return cover(b.config);
    uncover(b.config);
    state.events = b.events;
    state.countdowns = b.countdowns;
    // the photo list only changes when the photo settings differ (same source: the slideshow just goes on)
    const sig = photoSigOf(slideBgOf(b.config), b.photos?.rule);
    const newPhotos = !!photoSig && sig !== photoSig;
    // the slideshow of the screen that leaves is kept where it is, so it goes on from there when that screen is back
    if (newPhotos && state.photos) photoSpots.set(photoSig, { photos: state.photos, at: photos.position() });
    photoSig = sig;
    const wsig = weatherSig(b.config);
    if (wsig !== weatherSig(state.config)) {
      const w = weatherByLang.get(wsig);
      state.weather = w ? w.w : state.demo ? demoWeather(b.config) : state.weather;
    }
    // the new screen goes in with its own number of weeks at once (no rows of the old one fading out)
    calendar.still = true;
    try {
      set('config', b.config);
    } finally {
      calendar.still = false;
    }
    saveShown(b);
    const spot = newPhotos ? photoSpots.get(sig) : undefined;
    // the new screen's first photo goes in at once, the switch carries the change. On the light switch (lite, reduced
    // motion, a Mali GPU) the photo fades with the page (screenSwitch.ts fade): when it is not loaded yet the old one
    // is taken off, never shown in the new layout, and the new one fades in once it is loaded
    const clearPhoto = () => {
      if (!plan?.light) return;
      photos.clear();
      // the canvas still holds the old photo until the engine draws again (a few times a second when idle)
      engine?.redraw();
    };
    const takeover = () => {
      if (start && photos.takeover(start.list, start.idx)) {
        // drawn with this frame: the idle cap could skip it, and a slow device shows the old photo until the next one
        engine?.redraw();
        return true;
      }
      clearPhoto();
      return false;
    };
    // a photo of the screen that left, still loading, is not shown on this one
    if (newPhotos) photos.restart();
    if (spot) {
      set('photos', spot.photos);
      if (!takeover()) photos.resume(spot.at);
    } else if (newPhotos) {
      if (b.photos) {
        set('photos', b.photos as PhotosResponse);
        if (!takeover()) void photos.next();
      } else {
        clearPhoto();
        void fetchPhotos();
      }
    }
    if (!weatherByLang.has(weatherSig(b.config))) void fetchWeather();
  };
  if (booting) {
    switcher.finish();
    return apply();
  }
  switchPending = id;
  const go = () => {
    if (getActiveScreen() !== id) return; // another switch came meanwhile
    // ?tr=<name> forces one animation and ?trSpeed= its speed (filming, the admin's "Probar")
    // the light fade: a slow browser or a Mali GPU. A device whose weather effects had to step down (glTune.ts, a
    // Raspberry Pi) can still fade a copy of the screen, with no black between the two
    const light = switchLight || maliGPU;
    plan = planSwitch(sw, { reduced: lessMotion(), lowPower: light, slowGl: (tuner?.tier ?? 0) > 0, gl: !!dissolve && !!engine, force: params.get('tr'), forceSpeed: params.get('trSpeed') });
    // other photos: the light fade takes the GL photo with the page
    const photoChange = !!photoSig && !!b.config && photoSigOf(slideBgOf(b.config), b.photos?.rule) !== photoSig;
    switcher.switch(plan, apply, photoChange);
  };
  if (!start || !b.config) return go();
  const ready = photos.prepare(start.list, start.idx, b.config.background);
  void Promise.race([ready, new Promise((r) => setTimeout(r, PHOTO_WAIT_MS))]).then(go);
}

// ---------------------------------------------------------------------------------------------
// Navigation on touch screens (web/display/nav.ts, the "Navegación" cards of widgets/canvas/nav.ts): "Ir a pantalla",
// "Pausar carrusel", the progress card and the swipe. Taps need the screen's canvas.taps (touch on, not private, a
// display the server trusts) and never act in the admin's preview. All of it stays on this device: a carousel jump is
// an offset of this display's own rotation, a screen outside it is fetched like a carousel bundle (the server lets a
// display read the screens its own buttons lead to), and the visit or the pause is kept in localStorage only.
// ---------------------------------------------------------------------------------------------
/** The screen a display with no carousel is bound to ('' on a carousel). */
let navHomeScreen = '';
let navIdle: NavIdle | null = null;
const NAV_LS = `marco.nav.${screenNs}`;
/** A switch made by touch: a short fade, whatever the carousel uses. */
const NAV_SWITCH: SwitchInfo = { transition: 'fade', speed: 'fast', n: 0, seed: 'nav' };
/** Bundles of screens shown by touch on a display with no carousel (a carousel keeps its own). */
const navBundles = new Map<string, { b: Bundle; at: number }>();
let navHomeRetry: ReturnType<typeof setTimeout> | null = null;

/** What this display is bound to (its screen or carousel id), whatever screen it shows by touch now. */
function boundTarget(): string | undefined {
  return homeId() || (state.config?.target?.id ?? state.config?.screenId);
}

/**
 * A config of a screen shown by touch on a display with no carousel: never kept as the display's own (an offline
 * boot would start on that screen, with the visit already over).
 */
function visitConfig(c: DisplayConfig | null | undefined): boolean {
  return !carousel && !!navHomeScreen && !!c?.screenId && c.screenId !== navHomeScreen;
}

/** Taps of the navigation cards and the swipe do something now. */
function navLive(): boolean {
  return !isPreview && !!ctx.cfg?.canvas?.taps && !accessDenied;
}

function syncNav(c: DisplayConfig): void {
  // the swipe and the hold of a carousel (the screen's own canvas.swipe counts too)
  syncCarTouch(c.canvas);
  if (navIdle || !homeId()) return;
  navHomeScreen = (c.target?.kind ?? 'screen') === 'screen' ? c.screenId || '' : '';
  navIdle = new NavIdle(homeId(), {
    now: () => Date.now(),
    load: () => {
      if (state.demo) return null;
      try {
        return JSON.parse(localStorage.getItem(NAV_LS) || 'null');
      } catch {
        return null;
      }
    },
    save: (m: NavMemo | null) => {
      if (state.demo) return;
      try {
        if (m) localStorage.setItem(NAV_LS, JSON.stringify(m));
        else localStorage.removeItem(NAV_LS);
      } catch { /* storage off: the visit ends with the page */ }
    },
    // "Volver solo tras X min sin tocar": the display's own screen or carousel again
    expire: () => void navGoHome(),
  });
  const m = navIdle.restore();
  if (m?.mode === 'visit') void navVisit(m.screenId, m.returnMin, true);
  else if (m?.mode === 'pause' && carousel) carousel.pause(true);
  else if (m) navIdle.clear();
}

/** A short line at the bottom of the screen (a tap that could not go anywhere). Text as text. */
let navToastTimer: ReturnType<typeof setTimeout> | null = null;
function navToast(text: string): void {
  let el = document.getElementById('nav-toast');
  if (!el) {
    el = Object.assign(document.createElement('div'), { id: 'nav-toast' });
    el.setAttribute('role', 'status');
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.classList.add('show');
  if (navToastTimer) clearTimeout(navToastTimer);
  navToastTimer = setTimeout(() => el!.classList.remove('show'), 2600);
}

/** The bundle of a screen for a display with no carousel (fresh for a minute), or null when it cannot be read. */
async function navBundle(id: string): Promise<Bundle | null> {
  const hit = navBundles.get(id);
  if (hit && Date.now() - hit.at < 60_000 && hit.b.config) return hit.b;
  try {
    const gen = privacyGen;
    const got = await fetchBundle(id, ['config', 'events', 'countdowns', 'photos'], null);
    if (gen !== privacyGen) return navBundle(id);
    if (!got.config || !got.events) return null;
    const b = { ...emptyBundle(), ...got, configAt: Date.now(), eventsAt: Date.now(), countdownsAt: Date.now(), photosAt: Date.now() };
    navBundles.set(id, { b, at: Date.now() });
    return b;
  } catch {
    return null;
  }
}

/** True when this tap only wakes a dimmed screen (night mode), as the Home Assistant controls do. */
function navWakes(): boolean {
  const dimmed = nightNow && Date.now() >= wakeUntil;
  wakeFromTap();
  return dimmed;
}

/**
 * "Ir a pantalla" with `target` (a screen id or 'home'). `menu`: from the quick menu, which needs no navigation card's
 * permission of a Personalizado screen and is read on a dimmed screen too: a tap in it goes there, and wakes it.
 */
async function navGo(target: string, returnMin: number, menu = false): Promise<void> {
  if (!(menu ? !isPreview && !accessDenied : navLive()) || !navIdle || (navWakes() && !menu)) return;
  const w = carousel?.where();
  const plan = planNav(target, {
    homeScreen: navHomeScreen,
    steps: carousel ? carousel.carousel.steps.map((st) => st.screenId) : null,
    rotating: !!carousel?.rotates(),
    current: getActiveScreen() || state.config?.screenId || '',
    index: w?.index ?? -1,
  });
  if (plan.do === 'home') return navGoHome();
  if (plan.do === 'jump') {
    navIdle.clear();
    carousel!.jumpTo(plan.index);
    return;
  }
  if (plan.do === 'visit') return navVisit(plan.screenId, returnMin);
}

/** Show a screen that is not this display's own (or not in its carousel) and stay there, until the idle rule. */
async function navVisit(id: string, returnMin: number, restoring = false): Promise<void> {
  if (!navIdle) return;
  if (carousel) {
    const b = await carousel.ensure(id);
    if (!b?.config || !b.events || b.dirty) {
      if (restoring) navIdle.clear();
      else navToast(ctx.t('navUnavailable'));
      return;
    }
    // after a reload the memo is armed already, with the end it had: a reload never starts the idle time again
    if (!restoring) navIdle.start('visit', id, returnMin);
    else if (navIdle.current?.mode !== 'visit' || navIdle.current.screenId !== id) return;
    carousel.visitScreen(id);
    return;
  }
  const b = await navBundle(id);
  if (!b) {
    if (restoring) navIdle.clear();
    else navToast(ctx.t('navUnavailable'));
    return;
  }
  if (!restoring) navIdle.start('visit', id, returnMin);
  // (restoring: the visit ended or was left while its screen loaded)
  else if (navIdle.current?.mode !== 'visit' || navIdle.current.screenId !== id) return;
  showScreen(id, b, NAV_SWITCH);
  canvasView.onData('nav');
}

/** Back to this display's own screen or carousel (Inicio, or the idle time passed). */
async function navGoHome(): Promise<void> {
  navIdle?.clear();
  if (navHomeRetry) clearTimeout(navHomeRetry);
  navHomeRetry = null;
  if (carousel) return carousel.home();
  const on = getActiveScreen();
  if (!navHomeScreen || !on || on === navHomeScreen) return;
  navBundles.delete(navHomeScreen);
  const b = await navBundle(navHomeScreen);
  // offline: try again in a while (the screen shown by touch stays meanwhile)
  if (!b) {
    navHomeRetry = setTimeout(() => void navGoHome(), 30_000);
    return;
  }
  showScreen(navHomeScreen, b, NAV_SWITCH);
  canvasView.onData('nav');
}

/** "Pausar carrusel": pause the rotation on this display, or go on. */
function navPause(returnMin: number): void {
  if (!navLive() || !navIdle || !carousel || navWakes()) return;
  // on a screen shown by touch, the button takes the display back into its carousel, paused
  if (carousel.visit) carousel.home();
  const on = !carousel.paused;
  carousel.pause(on);
  if (on) navIdle.start('pause', '', returnMin);
  else navIdle.clear();
}

/** The carousel's steps and where it is now (the progress card), or null on a display with no carousel. */
function navProgress(): NavProgress | null {
  if (!carousel) return null;
  const w = carousel.where();
  return {
    steps: carousel.carousel.steps.map((st) => ({ name: st.name })),
    index: w.index,
    startsAt: w.startsAt,
    endsAt: w.endsAt,
    paused: w.paused,
    visiting: !!w.visiting,
    now: serverNow(),
  };
}

// every touch pushes the "Volver solo tras" time forward
document.addEventListener('pointerdown', () => navIdle?.touched(), { capture: true, passive: true });
// ---------------------------------------------------------------------------------------------
// Touch on a carousel (#40, web/display/nav.ts carouselTouch and CarouselGesture): a sideways swipe moves to the next
// or previous step (on every layout with the carousel's "Deslizar", on a Personalizado screen also with its own),
// press and hold keeps the step while the finger is down, and the position dots. All of it on this device only: a
// swipe is a jumpTo (this display's own offset), a hold is a pause that ends with the finger, nothing is saved.
// ---------------------------------------------------------------------------------------------
let carTouch: CarouselTouch = { swipe: false, hold: false, dots: false };
/** What a hold did: paused the carousel ('press'), only woke a dimmed screen ('wake'), or nothing. */
let heldBy: 'press' | 'wake' | null = null;
/** Where the finger went down (the press ring shows there) and with what. */
let pressAt = { x: 0, y: 0, type: '' };

/** A touch screen on this device: decides the dots set to "Solo en pantallas táctiles". */
function touchDevice(): boolean {
  try {
    return matchMedia('(any-pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  } catch {
    return false;
  }
}

/** Recompute what is on (a new config, a switch, another step list). */
function syncCarTouch(canvas = ctx.cfg?.canvas): void {
  const off = { swipe: false, hold: false, dots: false };
  carTouch = carousel && !accessDenied ? carouselTouch(carousel.carousel, canvas, { preview: isPreview, touchDevice: touchDevice() }) : off;
  const html = document.documentElement;
  // styles: touch-action for the swipe; no text selection or callout for the hold
  html.classList.toggle('nav-swipe', carTouch.swipe);
  html.classList.toggle('car-hold', carTouch.hold);
  if (!carTouch.hold && heldBy) carGesture.cancel();
  renderCarDots();
}

/** One dot per step, the one on screen lit; hidden outside the steps (a visit, the night hold, off schedule). */
function renderCarDots(): void {
  const el = document.getElementById('car-dots');
  if (!el) return;
  const w = carousel?.where();
  const show = !!carousel && !!w && carTouch.dots && w.index >= 0 && carousel.rotates() && !accessDenied;
  el.classList.toggle('show', show);
  if (!show || !carousel || !w) {
    if (el.firstChild) el.replaceChildren();
    return;
  }
  el.classList.toggle('is-paused', w.paused);
  const n = carousel.carousel.steps.length;
  if (el.children.length !== n) el.replaceChildren(...Array.from({ length: n }, () => document.createElement('i')));
  for (let i = 0; i < n; i++) el.children[i].classList.toggle('is-on', i === w.index);
}

function carPressRing(on: boolean): void {
  const el = document.getElementById('car-press');
  if (!el) return;
  if (on) {
    el.style.left = `${pressAt.x}px`;
    el.style.top = `${pressAt.y}px`;
    // it grows over what is left of the hold, so the finger sees it coming
    el.style.setProperty('--car-press-ms', `${HOLD_MS - PRESS_RING_DELAY_MS}ms`);
  }
  el.classList.toggle('show', on);
}

function carHoldBadge(on: boolean): void {
  const el = document.getElementById('car-hold');
  if (!el) return;
  if (on) el.title = ctx.t('navPaused');
  el.classList.toggle('show', on);
}

const carGesture = new CarouselGesture({
  now: () => Date.now(),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
  swipe: () => carTouch.swipe && !accessDenied,
  hold: () => carTouch.hold && !accessDenied,
  act: (a) => {
    if (a.do === 'press') return carPressRing(true);
    carPressRing(false);
    if (a.do === 'release') {
      // the step on screen starts its full time again
      if (heldBy === 'press' && carousel?.paused) carousel.pause(false);
      heldBy = null;
      carHoldBadge(false);
      return;
    }
    if (!carousel || accessDenied) return;
    if (a.do === 'hold') {
      heldBy = null;
      // the first touch on a dimmed screen only wakes it
      if (navWakes()) {
        heldBy = 'wake';
        return;
      }
      // a nav-card pause, a visit, the night hold or the off-schedule screen: nothing to hold
      if (!carousel.where().rotating) return;
      carousel.pause(true);
      heldBy = 'press';
      carHoldBadge(true);
      return;
    }
    if (navWakes()) return;
    // the night hold, outside the schedule, turned off, or an alert holding the step: the swipe does nothing
    if (!carousel.rotates() || (carousel.carousel.holdOnAlert && (doorbell.active || announcements.expandedCount > 0))) return;
    // a visit or a nav-card pause ends, as a tap on a step does
    navIdle?.clear();
    carousel.stepBy(a.dir);
  },
});

// the doorbell's window (#85) keeps the touches inside it: they do nothing but wake a dimmed or black screen, as any other
$('#doorbell').addEventListener('pointerdown', () => {
  care.touched();
  if (calTouchOn() || carTouch.swipe || carTouch.hold || navLive() || haFeed.touch()) wakeFromTap();
});

const gestureSkip = (t: EventTarget | null): boolean => !!(t as Element | null)?.closest?.(GESTURE_SKIP);
document.addEventListener('pointerdown', (e) => {
  pressAt = { x: e.clientX, y: e.clientY, type: e.pointerType };
  carGesture.down({ id: e.pointerId, x: e.clientX, y: e.clientY, type: e.pointerType, skip: gestureSkip(e.target) });
}, { capture: true, passive: true });
document.addEventListener('pointermove', (e) => carGesture.move({ id: e.pointerId, x: e.clientX, y: e.clientY }), { capture: true, passive: true });
// (a stroke a Rotativa took, #59, or the calendar, a photo or the quick menu (strokes.ts), is its own: the carousel does not step with it)
document.addEventListener('pointerup', (e) => (rotatorTakes(e.pointerId) || strokeOwns(e.pointerId) ? carGesture.cancel() : carGesture.up({ id: e.pointerId, x: e.clientX, y: e.clientY }, window.innerWidth)), { capture: true, passive: true });
// the browser took the stroke (a vertical scroll) or the finger left: no step, a hold ends
document.addEventListener('pointercancel', () => carGesture.cancel(), { capture: true, passive: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) carGesture.cancel();
});
// a long press on Android opens a menu or selects text: not while it pauses the carousel
document.addEventListener('contextmenu', (e) => {
  if (document.documentElement.classList.contains('car-hold') && pressAt.type !== 'mouse') e.preventDefault();
}, { capture: true });

// ---------------------------------------------------------------------------------------------
// Touch on the calendar (#51, calTouch.ts; screen.touch): the range a moved grid needs is read for the screen on
// display (the demo makes it up), and while a sheet is open or a grid is away from today the carousel holds the
// screen, going on when it closes or the grid is back (after two minutes without a touch at the latest).
// ---------------------------------------------------------------------------------------------
/** What holds the carousel now; it was paused here for the first of them, and goes on after the last. */
const holders = new Set<'calendar' | 'menu'>();
function holdCarousel(by: 'calendar' | 'menu', on: boolean): void {
  if (on) {
    if (!holders.size) {
      if (!carousel || carousel.paused || !carousel.where().rotating) return;
      carousel.pause(true);
    }
    holders.add(by);
    return;
  }
  if (holders.delete(by) && !holders.size && carousel?.paused) carousel.pause(false);
}
setCalTouchHost({
  load: async (from, to) => {
    if (state.demo) return mockEvents(new Date(`${addDays(from, 14)}T12:00:00Z`)).events;
    try {
      const r = await api.events(from, to);
      addStrips(r.strips);
      return r.events;
    } catch (e) {
      console.warn('[events]', (e as Error).message);
      return null;
    }
  },
  hold: (on) => holdCarousel('calendar', on),
  gen: () => `${state.events?.hash ?? ''}|${state.config?.revision ?? ''}|${state.config?.privacy?.active ? 1 : 0}`,
  wakes: () => navWakes(),
});

// Adding and changing events on this screen (B1, eventEdit.ts): never in the admin's preview nor the demo.
setEventEditHost({
  edit: () => {
    const e = ctx.cfg.calendarEdit;
    return e?.calendars.length && calTouchOn() && !isPreview && !state.demo && !state.config?.privacy?.active ? e : null;
  },
  now: () => ({ today: current().dayKey, hour: current().parts.hour }),
  detail: (id, start) => api.calendarEvent(id, start),
  send: (c) => api.calendarChange(c),
  undo: (id) => api.undo(id),
  commit: (id) => api.commit(id),
  refresh: () => void fetchEvents(),
});

// ---------------------------------------------------------------------------------------------
// What else people do by touch (B9, screen.touchMore; server/core/touchCore.js): the strokes of the calendar and the
// photos, moving events, the quick menu, meals, Undo and the kitchen timers.
// ---------------------------------------------------------------------------------------------
setStrokeHost({ ring: (on) => carPressRing(on), taken: () => carGesture.cancel() });
setUndoToast(navToast);
initCalDrag({ say: navToast });
initTimers({ alerts: announcements, toast: navToast });
// the photo of the Photo frame layout: its clock and events let the stroke through
swipeArea($('#view'), {
  setting: 'swipePhotos',
  can: () => app.classList.contains('preset-photoFrame') && photos.several,
  go: (dir) => void (dir > 0 ? photos.next() : photos.prev()),
});
initMealEdit({
  meals: () => (state.config?.privacy?.active || isPreview || !(state.online || state.demo) || !calTouchOn() ? null : state.family?.meals ?? null),
  today: () => current().dayKey,
  ideas: async (slot) => (state.demo ? [...new Set((state.family?.meals?.days ?? []).map((d) => Object.values(d.meals)).flat())] : (await api.mealIdeas(slot)).items),
  save: async (date, slot, text) => {
    if (!state.demo) return api.meal(date, slot, text);
    const f = state.family;
    if (f?.meals) set('family', { ...f, meals: { ...f.meals, days: f.meals.days.map((d) => (d.date === date ? { ...d, meals: { ...d.meals, [slot]: text || undefined } } : d)) } });
    return { code: null };
  },
  undo: (id) => api.undo(id),
  refresh: () => { if (!state.demo) void fetchFamily(); },
  toast: navToast,
});
initQuick({
  hold: (on) => holdCarousel('menu', on),
  night: () => ({ command: nightOverride, on: nightNow }),
  setNight: (m) => {
    // (a tap woke it for a minute: what is asked for now counts at once)
    wakeUntil = 0;
    setNightCommand(m);
    heartbeat.soon();
  },
  privacy: () => ({ on: !!state.config?.privacy?.active, until: state.config?.privacy?.until ?? null }),
  setPrivacy: async (mode, hours) => {
    if (state.demo) return null;
    const r = await withPin('menu', () => withPin(mode === 'off' ? 'private' : 'menu', () => api.privacy(mode, hours)).then((x) => x ?? { code: 'given_up' }));
    if (!r || r.code === 'given_up') return null;
    if (!r.code) {
      // (the other screens of the carousel are private too, or no longer)
      if (mode === 'on') for (const id of [...(carousel?.bundles.keys() ?? []), onDisplay()]) goPrivate(id);
      carousel?.invalidate();
      void refreshForPrivacy();
    }
    return r.code ? ctx.t(r.code === 'network' ? 'eeErrNetwork' : 'qmFailed') : null;
  },
  volume: () => (ctx.cfg.alerts?.sound === false && !videosSound() ? null : ctx.cfg.alerts?.volume ?? 0.6),
  volumeChanged: () => {
    if (ctx.cfg.alerts) ctx.cfg.alerts.volume = quickVolume() ?? ctx.cfg.alerts.volume;
    setVideoVolume(quickVolume());
  },
  black: () => care.blackUntilTouched(),
  screens: () => {
    const now = getActiveScreen() || state.config?.screenId || '';
    const list = [...(carousel?.carousel.steps ?? []).map((s) => ({ id: s.screenId, name: s.name })), ...menuScreens()];
    return [...new Map(list.map((x) => [x.id, { ...x, on: x.id === now }])).values()].filter((x) => carousel || !x.on);
  },
  away: () => navIdle?.current?.mode === 'visit',
  go: (id) => void navGo(id, Math.max(5, ctx.cfg.screen.touchBack ?? 2), true),
  home: () => {
    wakeFromTap();
    void navGoHome();
  },
  timers: () => timersTouch(),
  openTimers: () => openTimers(),
  minute: () => { const p = current().parts; return p.hour * 60 + p.minute; },
  toast: navToast,
});
setVideoVolume(quickVolume());

// ---------------------------------------------------------------------------------------------
// Privacy mode: the server already filtered the events; the display shows a small lock and asks again when the
// period ends (or a schedule rule starts) in case the live event is missed (offline, poll delay).
// ---------------------------------------------------------------------------------------------
const privacyLock = $('#privacy-lock');
let privacyTimer: ReturnType<typeof setTimeout> | null = null;
function applyPrivacy(p: DisplayConfig['privacy']): void {
  const on = !!p?.active;
  if (on) {
    closeKeyboard();
    closePin();
  }
  document.documentElement.classList.toggle('is-private', on);
  privacyLock.classList.toggle('show', on && p?.lock !== false);
  privacyLock.title = on ? ctx.t('privateMode') : '';
  renderDecor();
  if (privacyTimer) clearTimeout(privacyTimer);
  privacyTimer = null;
  if (state.demo) return;
  const at = [p?.next, on ? p?.until : null].map((x) => (x ? Date.parse(x) : NaN)).filter((x) => Number.isFinite(x));
  if (!at.length) return;
  // a few seconds after the boundary, at most a day ahead (setTimeout limits, clock changes)
  const ms = Math.min(Math.max(Math.min(...at) - Date.now() + 3000, 3000), 24 * 3600_000);
  privacyTimer = setTimeout(() => void refreshForPrivacy(), ms);
}
// Personalizado: a card with a schedule ("Horario") appears or goes when its window starts or ends. The server sends
// only the cards shown now and when that changes next; the display asks for its config again a few seconds after.
let canvasTimer: ReturnType<typeof setTimeout> | null = null;
function armCanvasSchedule(next: string | undefined): void {
  if (canvasTimer) clearTimeout(canvasTimer);
  canvasTimer = null;
  const at = next ? Date.parse(next) : NaN;
  if (state.demo || isPreview || !Number.isFinite(at)) return;
  const ms = Math.min(Math.max(at - Date.now() + 3000, 3000), 24 * 3600_000);
  canvasTimer = setTimeout(() => void fetchConfig(), ms);
}
/** What the screen on display may show now, asked for; when it does not all come and it went private, only the time shows. */
async function refreshForPrivacy(): Promise<void> {
  const id = onDisplay();
  const gen = privacyGen;
  const config = await fetchConfig();
  const open = (): boolean => config && !state.config?.privacy?.active;
  // private mode ended already: what is on stays, however long the events take
  if (open() && !covered && id === onDisplay() && gen === privacyGen) uncover();
  const [events, countdowns, family] = config ? await Promise.all([fetchEvents(), fetchCountdowns(), fetchFamily()]) : [];
  if (config) timersNews();
  if (accessDenied || id !== onDisplay()) return;
  // private mode began again meanwhile: the config may be from before
  if (gen !== privacyGen) return refreshForPrivacy();
  if (config && (events || open())) carousel?.settle(id);
  if (!covered && !coverTimer) return;
  // (not private any more, and only its events do not come: the rest of the screen shows)
  if (!config || (!events && !open())) return cover();
  // (a carousel still has those of a screen that did not go private)
  const last = events ? null : carousel?.bundles.get(id);
  if (last?.events) set('events', last.events);
  if (!countdowns) set('countdowns', last?.countdowns ?? null);
  if (!family) set('family', null);
  uncover();
}
on('events', (s) => {
  setStrips(s.events?.strips);
  canvasView.onData('events');
  checkBgRule();
  renderCalendar(current());
  renderCountdowns(current());
  fitSide();
});
on('weather', () => {
  canvasView.onData('weather');
  renderWeather(current());
  fitSide();
});
on('news', (s) => {
  canvasView.onData('news');
  news.setData(effectivePreset(ctx.cfg) === 'canvas' ? null : s.news);
});
on('countdowns', () => {
  canvasView.onData('countdowns');
  renderCountdowns(current());
  fitSide();
});
on('photos', (s) => {
  canvasView.onData('photos');
  if (s.photos) {
    photos.setEvery(s.photos.intervalSec ?? null);
    photos.setList(s.photos.photos || []);
  }
});
on('family', () => {
  canvasView.onData('family');
  renderKids(current());
  if (effectivePreset(ctx.cfg) === 'simpleDay') renderView(current());
});
photos.onExhausted = () => fetchPhotos();
// (not canvasLow: a Raspberry Pi counts there, and it plays a video well)
clipEnv.low = () => switchLight || ctx.cfg?.canvas?.perf === 'low';
loopEnv.light = () => lowPower;
clipEnv.behind = ambientMoves;
// this browser cannot open the videos of a folder: lists without them
window.addEventListener('marco:clips-off', () => {
  void fetchPhotos();
  ownPhotos.refresh();
});
// a carousel switch and a new photo at the same moment look like a glitch: the slideshow steps around switches
photos.switchAt = () => {
  const at = carousel?.nextSwitchAt() ?? null;
  return at === null ? null : at - serverNow() + Date.now();
};

// ---------------------------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------------------------
const intervals: ReturnType<typeof setInterval>[] = [];
function startPolling(): void {
  intervals.forEach(clearInterval);
  intervals.length = 0;
  intervals.push(setInterval(fetchEvents, 60_000));
  intervals.push(setInterval(fetchWeather, 10 * 60_000));
  intervals.push(setInterval(fetchNews, 15 * 60_000));
  intervals.push(setInterval(() => {
    void fetchPhotos();
    ownPhotos.refresh();
  }, 60 * 60_000));
  intervals.push(setInterval(fetchCountdowns, 30 * 60_000));
  intervals.push(setInterval(fetchFamily, 5 * 60_000));
}

onTick((tick) => {
  clock.update(tick);
  views.tick(tick);
  canvasView.tick(tick);
  if (tick.minuteChanged) {
    syncQuick();
    // a new day may bring another special background: a few seconds after midnight, so the server sees the new day too
    if (ruleDay && ruleDay !== tick.dayKey) setTimeout(checkBgRule, 5_000 + Math.random() * 20_000);
    ruleDay = tick.dayKey;
    renderCalendar(tick);
    renderWeather(tick);
    renderCountdowns(tick);
    announcements.minute();
    schedules.render(tick);
    syncOfflinePrivacy();
    updateNight(tick);
    care.minute(tick);
    placeQuiet();
    carousel?.tick(); // night mode may have started or ended
    renderCarDots(); // the night hold hides the dots
    renderDecor(tick.dayKey); // a new day may start or end the overlay's dates or a season
  }
  if (tick.dayChanged) {
    void fetchFamily();
    void fetchEvents();
    void fetchWeather();
    void fetchCountdowns();
    renderAll();
  }
});

// Chip line-wrapping measures text on a canvas: re-plan once the bundled fonts are really available.
try {
  void document.fonts?.ready.then(() => {
    if (state.config) {
      renderCalendar(current());
      fitSide();
      // Personalizado cards fit their content to the real text sizes too
      canvasView.relayout();
    }
  });
} catch { /* old browser */ }

// Re-layout the grid when the calendar's available height changes (news appearing, fonts loading, …)
let lastWeeksH = 0;
let roT: ReturnType<typeof setTimeout> | null = null;
try {
  const weeksEl = document.querySelector('#calendar .cal-weeks');
  if (weeksEl && 'ResizeObserver' in window) {
    new ResizeObserver((entries) => {
      const h = Math.round(entries[0].contentRect.height);
      if (Math.abs(h - lastWeeksH) < 2) return;
      lastWeeksH = h;
      if (roT) clearTimeout(roT);
      roT = setTimeout(() => renderCalendar(current()), 60);
    }).observe(weeksEl);
  }
} catch { /* ignore */ }

// The agenda's automatic days fill the room it has: lay it out again when its size changes (news appearing, …).
// Rendering never changes the agenda's own size, so this cannot loop.
let lastAgendaSize = '';
let agT: ReturnType<typeof setTimeout> | null = null;
try {
  const agendaEl = document.getElementById('agenda');
  if (agendaEl && 'ResizeObserver' in window) {
    new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      const size = `${Math.round(r.width)}x${Math.round(r.height)}`;
      if (size === lastAgendaSize) return;
      lastAgendaSize = size;
      if (!r.width || !r.height || !state.config || !app.classList.contains('view-agenda')) return;
      if (agT) clearTimeout(agT);
      agT = setTimeout(() => {
        renderCalendar(current());
        fitSide();
      }, 80);
    }).observe(agendaEl);
  }
} catch { /* ignore */ }

let resizeT: ReturnType<typeof setTimeout> | null = null;
window.addEventListener('resize', () => {
  if (resizeT) clearTimeout(resizeT);
  resizeT = setTimeout(() => {
    // the week-row caps depend on the shape of the screen: when it turns (or a landscape window gets small or big), start again from the saved config
    if (state.config && frameKey() !== lastFrameKey) {
      applyConfig(state.config);
      photos.reframe();
      return;
    }
    applyLayout();
    renderAll();
    photos.reframe();
  }, 150);
});

// ---------------------------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------------------------
function enterDemo(): void {
  state.demo = true;
  videoEnv.demo = true;
  haFeed.demo = true;
  // the photo cards' own lists, for the tests (display-canvas-photo-source.test.js)
  (window as unknown as { __ownPhotos: OwnPhotos }).__ownPhotos = ownPhotos;
  valuesFeed.demo = () => demoValues(state.config);
  dataFeed.demo = (cfg) => demoData(cfg);
  nowPlayingFeed.demo = (accounts) => demoNowPlaying(accounts, params.get('np') === 'idle');
  commuteFeed.demo = (props) => demoCommuteFor(props);
  houseFeed.demo = (cfg) => demoHouse(cfg);
  statusDot.classList.remove('show');
  // &carousel=1: the demo screens in a loop (web/display/mock.ts mockCarouselConfigs)
  set('config', params.get('carousel') === '1' ? mockCarouselConfigs()[0] : mockConfig());
  void fetchEvents();
  void fetchWeather();
  void fetchNews();
  void fetchPhotos();
  void fetchCountdowns();
  void fetchFamily();
  // ?demo=1&announce=1|info|success|warning|urgent|all → sample announcements; &identify=1 → identify overlay
  const an = params.get('announce');
  if (an) setTimeout(() => mockAnnouncements(an).forEach((a: Announcement) => announcements.show(a)), 900);
  if (params.get('identify') === '1') {
    setTimeout(() => identify.show({ durationSec: 600 }, { name: ctx.cfg.screen.name, slug: ctx.cfg.slug || 'living-room', clientId }), 900);
  }
  // &accesscode=1 → a family access code for a made-up person, with its QR code
  if (params.get('accesscode') === '1') {
    setTimeout(() => accessCode.show({ id: 'demo', code: 'K7M2QX', name: 'Ana', expiresAt: new Date(serverNow() + 115_000).toISOString(), url: `${location.origin}/my` }), 900);
  }
  // &doorbell=1 → doorbell ring with a drawn camera picture; &doorbell=nocam → a ring without a picture;
  // &doorbell=window,motion,tl → a motion alert in a window, top left (mockDoorbell.ts)
  const db = params.get('doorbell');
  if (db) setTimeout(() => doorbell.show(mockDoorbellRing(db)), lessMotion() ? 0 : 900);
  // &play=touch|event|list → a finger does it by itself; &play=motion → somebody moves in the hall (demoPlay.ts)
  const act = params.get('play');
  if (act) void import('./demoPlay').then((m) => m.play(act));
}

/**
 * Without a page bootstrap, the answers that do not depend on the config are asked for together with it (api.ts
 * prefetchJSON): goLive takes them when it asks for the same paths. Nothing is drawn before the config came.
 */
function prefetchFirstData(): void {
  prefetchJSON(paths.weather());
  prefetchJSON(paths.news());
  prefetchJSON(paths.countdowns());
  prefetchJSON(paths.photos(20, photos.lastKey));
}

async function boot(): Promise<void> {
  // The page bootstrap (boot.ts): the server wrote the config and the first answers of this screen into the page.
  const booted = !forceDemo && loadBoot();
  startTicker();
  // (not the demo in a frame of the admin: what is new is told without asking anything to the internet)
  if (!(forceDemo && isPreview)) void healthOnce().then((h) => loadEmojiWebFont(h));
  // ?demo=1&pair=1|invalid (&pairLen=6|8) → preview of the pairing / invalid-link screen with a sample code
  const demoPair = forceDemo ? params.get('pair') : null;
  if (demoPair) {
    heartbeat.stop();
    showPairing(demoPair === 'invalid' ? 'invalid' : 'pair', pairingLang(params), { length: Number(params.get('pairLen')) || 6 });
    return;
  }
  if (forceDemo) {
    enterDemo();
    startPolling();
    return;
  }
  const pairing = ownPath() === '/pair' && !credential;
  // A display with a credential is on its way to its screen: the clock and the date meanwhile (bootShell.ts), in the
  // settings of the config it has (bootstrap) or of the last visit. Nothing of the family's is drawn from storage.
  if ((booted || credential) && !isWidgetOnly) armBootShell(peekBoot<DisplayConfig>('/api/display/config') ?? loadCache<DisplayConfig>('config'));
  // The setup check, the config and (with a credential) the first data go out together. A bootstrapped page needs
  // no setup check: the server only writes one for a screen of a set up server.
  if (!booted && credential) prefetchFirstData();
  const setupAsked = booted ? Promise.resolve(null) : checkSetup();
  const firstAsked = pairing ? null : api.configQuick().then((c) => ({ c }), (e: unknown) => ({ e }));
  // Fresh install: welcome screen with the admin URL + QR until the setup wizard is completed.
  const setup = await setupAsked;
  if (setup) {
    const pl = params.get('lang');
    heartbeat.stop();
    hideBootShell();
    showWelcome(setup, LANGS.includes(pl as Lang) ? (pl as Lang) : setup.suggestedLanguage);
    waitForSetup();
    return;
  }
  // /pair always shows the pairing screen for a browser without a key (also in open mode).
  if (!firstAsked) {
    heartbeat.stop();
    showPairing('pair', pairingLang(params));
    return;
  }
  // Ask the server first (short timeout): a revoked link or a private install without a key must never flash
  // cached family data. Offline → last known data (offline tolerance), then go live.
  let first: DisplayConfig | null = null;
  const answer = await firstAsked;
  if ('e' in answer) {
    if (deniedBy(answer.e)) return;
  } else first = answer.c;
  if (first) {
    setOnline(true);
    notePrivacy(first, performance.timeOrigin);
    saveCache('config', first);
    set('config', first);
    keepScreen(first);
    void goLive();
    return;
  }
  const cached = loadCache<DisplayConfig>('config');
  if (cached) {
    offlineBoot = true;
    useOldAnswers(true);
    state.online = false;
    covered = !!(cached as KeptConfig).bare;
    if (covered) coverTimer = setTimeout(() => void refreshForPrivacy(), COVER_RETRY_MS);
    syncOfflinePrivacy(cached);
    // on a carousel, take the copy kept for that screen, so its events never come from another step
    const own = cached.target?.kind === 'carousel' && cached.screenId ? cached.screenId : '';
    set('events', own ? loadScreenCache<EventsResponse>(own, 'events') : loadCache<EventsResponse>('events'));
    set('weather', loadCache<WeatherResponse>('weather'));
    set('news', loadCache<NewsResponse>('news'));
    set('countdowns', own ? loadScreenCache<CountdownsResponse>(own, 'countdowns') : loadCache<CountdownsResponse>('countdowns'));
    set('family', cached.screenId ? loadScreenCache<FamilyDisplayState>(cached.screenId, 'family') : null);
    set('config', cached);
    setOnline(false);
    void fetchConfig();
    void goLive();
    return;
  }
  const ok = await fetchConfig();
  if (accessDenied) return;
  if (ok && state.config) keepScreen(state.config);
  if (!ok) {
    if (import.meta.env.DEV) {
      console.info('[display] /api unreachable, running with the built-in demo dataset');
      enterDemo();
      startPolling();
      // keep probing the real API; switch over without a reload when it appears
      const probe = setInterval(async () => {
        try {
          const c = await api.config();
          clearInterval(probe);
          state.demo = false;
          set('config', c);
          state.events = null;
          void goLive();
        } catch { /* still down */ }
      }, 30_000);
      return;
    }
    // Production without any data yet: defaults + keep retrying.
    set('config', normalizeConfig({}) as DisplayConfig);
    const retry = setInterval(async () => {
      if (accessDenied) return clearInterval(retry);
      if (await fetchConfig()) {
        clearInterval(retry);
        void goLive();
      }
    }, 10_000);
  }
  void goLive();
}

let streamStarted = false;
async function goLive(): Promise<void> {
  if (accessDenied) return;
  startPolling();
  void fetchEvents();
  void fetchWeather();
  void fetchNews();
  void fetchPhotos();
  ownPhotos.refresh();
  void fetchCountdowns();
  void fetchFamily();
  if (streamStarted) return;
  streamStarted = true;
  // A server without SSE (live: 'poll' in /api/health) gets the poll channel instead of the stream.
  const mode = await detectLiveMode({
    health: () => api.health(),
    answered: (e) => e instanceof ApiError && e.status > 0,
    cancelled: () => accessDenied,
  });
  if (!mode || accessDenied) return;
  if (mode === 'poll') {
    haFeed.setPollMode(true);
    valuesFeed.setPollMode(true);
    // The poll answer carries the server time and revision, so the heartbeat only reports what the screen runs.
    heartbeat.start(10 * 60_000);
    liveStream = startPoll({
      poll: (cursor, rev, hidden) => api.poll(pollUrl(cursor, rev, hidden)),
      revision: () => state.config?.revision,
      // what the display is bound to: the carousel itself while it rotates through its screens, and its own screen
      // while it shows another one by touch (that config names the other screen: it is no moved display)
      screenId: () => boundTarget(),
      handlers: {
        ...liveHandlers,
        first: onHello,
        screenChanged: () => location.reload(),
        now: (iso) => setServerNow(iso),
        sync: (ids) => announcements.sync(ids),
      },
      // the poll always asks for what the display opened (withTarget): a 404 screen_not_found there is never one
      // screen of a carousel, so it is the "Screen not found" page and not the 90 s fallback below
      denied: (e) => deniedBy(e) || targetMissing(e),
      status: (e) => (e instanceof ApiError ? e.status : 0),
      hidden: () => document.hidden,
      // A server that says 'poll' but has no /api/display/poll: check the config revision every 90 s.
      fallback: () => {
        liveStream = startConfigPoll({
          revision: () => state.config?.revision,
          fetchConfig,
          changed: () => {
            void fetchEvents();
            void fetchCountdowns();
          },
        });
      },
    });
    heartbeat.soon();
    return;
  }
  heartbeat.start();
  liveStream = connectStream({
    ...liveHandlers,
    hello: onHello,
    webrtc: (d) => (d.itemId === 'doorbell' ? doorbell : canvasView).webrtc(d),
    down: () => {
      streamToken = '';
      setOnline(false);
      void checkTarget();
    },
  });
}

let helloed = false;
/** SSE `hello`, and the first answer (or a reset) of the poll channel. */
function onHello(d: Partial<StreamHello>): void {
  // back after a cut: an event may have been missed, private mode of any screen among them
  const again = helloed;
  helloed = true;
  if (again) carousel?.invalidate();
  setOnline(true);
  streamToken = typeof d.streamToken === 'string' ? d.streamToken : '';
  setServerNow(d.now);
  if (Array.isArray(d.activeAnnouncementIds)) announcements.sync(d.activeAnnouncementIds);
  doorbell.sync(d.doorbellId);
  // the own lists change without a new revision: what was ticked while this display was away
  if (again) void refreshForPrivacy();
  else if ((typeof d.revision === 'number' && d.revision !== state.config?.revision) || (d.listsRev && d.listsRev !== state.config?.todo?.rev)) void fetchConfig();
  void fetchEvents();
  void fetchCountdowns();
  void fetchFamily();
  timersNews();
  haFeed.refresh();
  valuesFeed.refresh();
  dataFeed.refresh();
  nowPlayingFeed.refresh();
  commuteFeed.refresh();
  houseFeed.refresh();
  heartbeat.soon();
  if (d.serverVersion) void maybeReloadForVersion(d.serverVersion);
}

/** What each live event does, whichever transport brought it (live.ts dispatch). */
const liveHandlers: StreamHandlers = {
  // Config can change the event range (weeks/weekStart), colours, icons and countdowns → refetch them too.
  config: (d) => {
    if (typeof d?.revision === 'number') carousel?.revisionSeen(d.revision);
    void fetchConfig().then((ok) => (ok ? Promise.all([fetchEvents(), fetchCountdowns()]) : undefined));
  },
  // gallery changed in the admin (upload, replace, delete, focal point, shown / hidden) → fresh list;
  // a photo taken out of the rotation while on screen is replaced right away
  photos: (d) => {
    ownPhotos.refresh();
    void (carousel?.invalidate(null, ['photos']), fetchPhotos()).then(() => {
      if (photos.currentFile && d.hidden?.includes(photos.currentFile)) void photos.next();
    });
  },
  events: (d) => {
    carousel?.invalidate(null, ['events', 'countdowns']);
    if (!state.events || d.hash !== state.events.hash) void fetchEvents();
    void fetchCountdowns();
    houseFeed.calendars();
  },
  // the household cards: a note written on another screen, the guest wifi, the bins
  cards: () => houseFeed.refresh(),
  // a routine ticked (here, on a phone or in the admin), stars, a new family link
  family: () => void fetchFamily(),
  // a kitchen timer set, changed or stopped somewhere
  timers: timersNews,
  // a video added, replaced or removed in the admin: the players ask for their lists again (videoPlayer.ts)
  videos: () => void window.dispatchEvent(new Event('marco:videos')),
  // the tasks of the Microsoft To Do lists changed (they come in the config's to-do items)
  todo: () => {
    carousel?.invalidate(null, ['config']);
    void fetchConfig();
  },
  // the weather warnings changed: they come with the weather
  weather: () => void fetchWeather(),
  // Home Assistant states of a Personalizado screen (aliases only)
  ha: (d) => haFeed.apply(d),
  // pushed values of a Personalizado screen (only the keys it shows)
  values: (d) => valuesFeed.apply(d),
  reload: () => location.reload(),
  announce: (a) => announcements.show(a),
  announceClear: (d) => announcements.clear(d.id),
  identify: (d) => {
    const car = carousel?.carousel;
    // on a carousel: "Kitchen loop · now: Photos"
    const shown = car ? { ...d, name: ctx.t('carouselShowing', { name: d.name || car.name, screen: ctx.cfg.screen.name }), slug: car.slug } : d;
    identify.show(shown, { name: ctx.cfg.screen.name, slug: state.config?.slug || screenKey, clientId });
    heartbeat.soon();
  },
  night: (d) => {
    setNightCommand(d.mode);
    heartbeat.soon();
  },
  // screen care's "Try now" (the admin's preview gets it too)
  sweep: (d) => care.sweep(d.seconds),
  accessCode: (d) => accessCode.show(d),
  accessCodeClear: (id) => accessCode.clear(id),
  // privacy mode turned on or off: new config (lock, photo source), filtered events and countdowns
  // (a carousel only refetches now when it is the screen on display; the others before they show)
  privacy: (d) => {
    const id = d.screenId || onDisplay();
    if (d.active) goPrivate(id);
    if (carousel && id !== onDisplay()) {
      const { steps, offScreenId } = carousel.carousel;
      const own = offScreenId === id || steps.some((s) => s.screenId === id);
      // (one that a menu leads to changes what the menus offer, and one shown by touch may not be open any more)
      if (own) carousel.invalidate(id);
      else carousel.recheck();
      if (own && !carousel.visit) return;
    }
    navBundles.clear();
    void refreshForPrivacy();
  },
  // Doorbell: full screen above the night layer while it lasts (it wakes a dimmed screen, see widgets/doorbell.ts).
  doorbell: (d) => doorbell.show(d),
  doorbellEnd: (d) => doorbell.end(d.id),
  // Link regenerated / device revoked → "no longer valid"; switched to private without a key → pairing.
  revoked: (d) => denyAccess(d.code === 'key_required' ? 401 : 403),
  open: () => setOnline(true),
  down: () => setOnline(false),
};

// Back on screen after being hidden: poll right away instead of waiting for the hidden-page delay.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void liveStream?.tick?.();
  // Personalizado: its clocks and slideshows rest while the page is hidden
  if (document.hidden) canvasView.pause();
  else canvasView.resume();
});

/**
 * The server runs a newer build than this page (hello.serverVersion ≠ __APP_VERSION__): reload once, but never
 * more than once per 10 min (sessionStorage guard) and only when /api/health answers.
 */
async function maybeReloadForVersion(serverVersion: string): Promise<void> {
  if (!serverVersion || serverVersion === __APP_VERSION__ || import.meta.env.DEV) return;
  const KEY = 'cs.versionReloadAt';
  try {
    const last = Number(sessionStorage.getItem(KEY) || 0);
    if (Date.now() - last < 10 * 60_000) return;
    const h = await api.health();
    if (!h?.ok) return;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return;
  }
  console.info(`[display] server ${serverVersion} ≠ page ${__APP_VERSION__} → reloading`);
  location.reload();
}

const heartbeat = new Heartbeat(
  {
    screenId: () => state.config?.screenId || '',
    webgl: () => !!engine,
    lite: () => lite,
    night: () => nightNow,
    nightOverride: () => nightOverride,
    demo: () => state.demo,
    photoFrame: () => photos.frame,
    layouts: () => PRESETS,
  },
  (now) => {
    setServerNow(now);
    if (!offlineBoot) serverSeen();
  },
);
// a video that cannot be shown here: the server knows soon; the admin's preview tells the page around it
const tellVideoProblems = () => {
  if (isPreview) window.parent.postMessage({ type: 'marco:video-problems', problems: videoProblems() }, '*');
  else heartbeat.soon(1500);
};
onVideoProblems(tellVideoProblems);
if (isPreview) tellVideoProblems();
// The admin preview shows unsaved settings: the admin posts this screen's config as it would be once saved, and it is
// laid over what the server sends until the admin takes it back (null) or reloads the preview after a save. Only the
// page that frames this preview (frame-ancestors keeps that to the admin) is listened to. What only the server knows
// (privacy right now, the carousel) stays as the server says.
if (isPreview) {
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'marco:preview-draft') return;
    // the Widgets page previews one widget: where it is on screen goes back to the admin, which zooms in on it
    previewFocus(typeof e.data.focus === 'string' ? e.data.focus : null);
    const draft = e.data.config as DisplayConfig | null;
    if (!draft || typeof draft !== 'object') return setConfigOverlay(null);
    // the tasks of the lists of other apps only come from the server, those of every list since the draft may pick another
    // one: they stay after the draft's own items (a server without previewTasks: those the saved screen shows)
    const tasks = (c: DisplayConfig) => c.previewTasks ?? (c.todo?.items ?? []).filter((i) => isListTask(i.id));
    setConfigOverlay((c) =>
      c.screenId !== draft.screenId
        ? c
        : {
            ...draft, revision: c.revision, privacy: c.privacy, target: c.target, carousel: c.carousel,
            todo: { ...draft.todo, items: [...(draft.todo?.items ?? []).filter((i) => !isListTask(i.id)), ...tasks(c)], touch: false },
          },
    );
  });
}

/**
 * Admin preview of one widget (Widgets page): its box on this page, sent to the admin whenever it changes
 * ({ type: 'marco:preview-focus', rect: { x, y, w, h } | null }; null while it shows nothing). Checked a few times a
 * second: images load, cards grow and the layout settles on their own time.
 */
let focusId: string | null = null;
let focusTimer: ReturnType<typeof setInterval> | null = null;
let focusSent = '';
function previewFocus(id: string | null): void {
  if (id === focusId) return;
  focusId = id;
  focusSent = '';
  if (focusTimer) clearInterval(focusTimer);
  focusTimer = null;
  if (!id) return;
  const report = () => {
    const el = [...document.querySelectorAll<HTMLElement>('[data-widget]')].find((x) => x.dataset.widget === focusId);
    const r = el && !el.classList.contains('uw-wait') ? el.getBoundingClientRect() : null;
    const rect = r && r.width > 4 && r.height > 4 ? { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) } : null;
    // a price card: the view it draws there (a list or a chart falls back to the price now in too little room)
    const card = el?.querySelector<HTMLElement>('.pw');
    const mode = card?.dataset.mode ?? null;
    const cramped = !!card?.classList.contains('pw-cramped');
    // the room it has there: the whole side column, or the box of its corner (its size and the corner's margin)
    let room: typeof rect = null;
    const parent = el?.parentElement;
    if (rect && parent) {
      if (parent.id === 'uw-side') {
        const c = (parent.closest('.side') ?? parent).getBoundingClientRect();
        room = { x: Math.round(c.left), y: Math.round(c.top), w: Math.round(c.width), h: Math.round(c.height) };
      } else if (parent.classList.contains('uw-c')) {
        const [rw, rh] = (el!.dataset.room ?? '').split('x').map(Number);
        if (rw > 0 && rh > 0) {
          const p = parent.getBoundingClientRect();
          const pad = parseFloat(getComputedStyle(parent).paddingLeft) || 0;
          const right = parent.classList.contains('tr') || parent.classList.contains('br');
          const bottom = parent.classList.contains('bl') || parent.classList.contains('br');
          const w = Math.min(rw, innerWidth - 2 * pad);
          const h = Math.min(rh, innerHeight - 2 * pad);
          room = { x: Math.round(right ? p.right - pad - w : p.left + pad), y: Math.round(bottom ? p.bottom - pad - h : p.top + pad), w: Math.round(w), h: Math.round(h) };
        }
      }
    }
    const key = JSON.stringify([rect, mode, cramped, room]);
    if (key === focusSent) return;
    focusSent = key;
    // only a box on this page and a view name go out: nothing in them is private
    window.parent.postMessage({ type: 'marco:preview-focus', id: focusId, rect, mode, cramped, room, screen: { w: innerWidth, h: innerHeight } }, '*');
  };
  report();
  focusTimer = setInterval(report, 250);
}

// The admin's screen builder (Personalizado, web/admin/builder/) frames this page with builder=1 and draws its own
// cells, handles and badges over it: where the grids and the cards are, and which cards do not fit, go back to it
// ({ type: 'marco:canvas-rects', ... }) whenever they change. Only boxes and item ids: nothing private.
if (isPreview && params.get('builder') === '1') {
  document.documentElement.classList.add('cv-builder');
  let sent = '';
  setInterval(() => {
    const info = canvasView.layoutInfo();
    const msg = { type: 'marco:canvas-rects', screen: { w: innerWidth, h: innerHeight }, ...(info ?? { portrait: false, main: null, side: null, row: false, items: [] }) };
    const key = JSON.stringify(msg);
    if (key === sent) return;
    sent = key;
    window.parent.postMessage(msg, '*');
  }, 250);
  // while a card is dragged or sized in the editor, the animated backdrop (the photo's slow zoom, the aurora) holds
  // still: each frame it draws makes every glass card above it blur again, which the drag would wait for
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'marco:builder-busy') return;
    if (e.data.on === true) engine?.stop();
    else engine?.start();
  });
  // the editor is changing one card of a Rotativa: that card shows and stays until it is done (null: it turns again)
  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || e.data?.type !== 'marco:rotator-pin') return;
    rotatorPins.clear();
    const { item, card } = e.data;
    if (typeof item === 'string' && typeof card === 'string') rotatorPins.set(item, card);
  });
}

// The admin's focal-point editor previews the photo with this display's real free band.
// On a carousel the frame changes with every layout: report it at most every 5 minutes there.
let frameSentAt = 0;
photos.onFrameChange = () => {
  if (carousel && Date.now() - frameSentAt < 5 * 60_000) return;
  frameSentAt = Date.now();
  heartbeat.soon(3000);
};

// Nightly soft reload (~04:00 local, page older than 12 h) to reclaim leaked renderer/browser memory on
// long-running kiosks. Only when the server answers, so an offline display never reloads into a blank page.
const bootAt = Date.now();
setInterval(async () => {
  if (state.demo || Date.now() - bootAt < 12 * 3600_000) return;
  const t = current();
  if (t.parts.hour !== 4 || t.parts.minute > 10) return;
  try {
    const r = await fetch('/api/health', { cache: 'no-store' });
    if (r.ok) location.reload();
  } catch { /* offline: try again later */ }
}, 5 * 60_000);

// Never let an unexpected error blank the screen.
window.addEventListener('error', (e) => {
  console.error('[display] error', e.error || e.message);
  noteError(e.error || e.message);
});
window.addEventListener('unhandledrejection', (e) => {
  console.error('[display] rejection', e.reason);
  noteError(e.reason);
});

void boot();
