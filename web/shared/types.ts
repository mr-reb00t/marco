// Shared JSON contracts, see docs/API.md and docs/ARCHITECTURE.md. Imported by both the display and the admin panel.
// Keep in sync with the server (server/core/validate.js, server/core/defaults.js).
import type { PhotoFrame } from './focus';

export type Lang = 'es' | 'en' | 'pt' | 'nl' | 'da' | 'pl' | 'de' | 'ca' | 'fr' | 'it';
export type LayoutPreset =
  | 'bigCalendar' | 'leftRight' | 'topBottom' | 'bigTime' | 'agenda'
  | 'today' | 'people' | 'photoFrame' | 'twoWeeks' | 'board' | 'bedside' | 'planner'
  // for older people: the day in very large words and what is next in a sentence (layout.simpleDay)
  | 'simpleDay'
  // one widget fills the screen (layout.widgetId)
  | 'widget'
  // kids layouts (Modern style only; with Classic the display shows bigCalendar)
  | 'kidsRoutines' | 'kidsFamily' | 'kidsMeals'
  // Personalizado: widgets placed on a grid (screen.canvas, server/core/canvasCore.js); Modern style only
  | 'canvas'
  // Vídeos: videos on the whole screen (screen.video, server/core/videoCore.js); self-hosted only
  | 'video';
/** Corner of the clock card in the 'photoFrame' layout: top-left, top-right, bottom-left, bottom-right. */
export type FrameCorner = 'tl' | 'tr' | 'bl' | 'br';
export type SourceKind = 'generic' | 'airbnb' | 'birthdays' | 'holidays';
export type SourceType = 'ics' | 'google' | 'microsoft' | 'caldav' | 'ha';
export type DateFormat = 'weekday_month_d' | 'weekday_d_month' | 'weekday_d_dot_month' | 'weekday_month_d_y' | 'weekday_mdy' | 'weekday_dmy' | 'weekday_iso' | 'custom';
/** Every date format, in the order the admin offers them. */
export const DATE_FORMATS: DateFormat[] = ['weekday_d_month', 'weekday_month_d', 'weekday_d_dot_month', 'weekday_month_d_y', 'weekday_mdy', 'weekday_dmy', 'weekday_iso', 'custom'];

export interface NightMode {
  enabled: boolean;
  from: string; // "HH:MM"
  to: string; // "HH:MM"
  dim: number; // 0..1 (brightness multiplier applied at night)
  /** What night mode does (#38): 'dim' the whole screen to `dim` (default), switch to the 'bedside' view shown at
   *  `dim`, or go 'black'. Older servers: absent (= 'dim'). */
  action?: NightAction;
  /** The bedside view at night (action 'bedside'): the clock (default), the agenda, or `weeks` weeks. Older: absent. */
  view?: NightView;
  /** Weeks of the night bedside calendar when `view` is 'weeks', 1..4 (default 2). Older servers: absent. */
  weeks?: number;
  /** Black at night: a doorbell ring or an announcement still shows, at `dim` (default true). Older servers: absent. */
  wake?: boolean;
}

/** Screen care (server/core/careCore.js): pixel shift strength, and when the refresh sweep runs. */
export type CareShift = 'off' | 'soft' | 'normal' | 'strong';
export type CareSweepMode = 'off' | 'daily' | 'every';
/**
 * "Cuidado de la pantalla": against image retention on screens that are on all day. Stored only when a part is on,
 * and only the parts that are on (absent = all off; older servers: absent). Since 0.60.
 */
export interface ScreenCare {
  /** the whole screen moves a few pixels every few minutes (at most 2, 4 or 8 at 1080p) */
  shift?: Exclude<CareShift, 'off'>;
  /** slow full-screen colours: daily at `at` or every `hours` from midnight (screen time zone), for `seconds` */
  sweep?: { mode: Exclude<CareSweepMode, 'off'>; at: string; hours: 2 | 4 | 6 | 12; seconds: number };
  /** the screen fully black from `from` to `to` (may cross midnight) */
  blackout?: { on: true; from: string; to: string };
  /** the big clocks, the calendar lines and the glass card edges a little dimmer */
  dimStatic?: true;
}

/** Same lists as server/core/defaults.js NIGHT_ACTIONS / NIGHT_VIEWS. */
export const NIGHT_ACTIONS = ['dim', 'bedside', 'black'] as const;
export type NightAction = (typeof NIGHT_ACTIONS)[number];
export const NIGHT_VIEWS = ['clock', 'agenda', 'weeks'] as const;
export type NightView = (typeof NIGHT_VIEWS)[number];

export type DisplayStyle = 'classic' | 'modern';

/** Glass material of the Modern style (like iOS Liquid Glass): ignored by Classic. */
export interface GlassConfig {
  /** 'auto' follows the photo (clearer over dark photos, more tinted over bright ones); 'clear' or 'tinted' fix it. */
  appearance: 'auto' | 'clear' | 'tinted';
  /** 0 = most see-through, 1 = most solid (0.5 = the default Modern look). */
  opacity: number;
  /** Background blur, 0..40 (0 = none). */
  blur: number;
  /** Tint colour: dark, light, or taken from the current photo. */
  tint: 'dark' | 'light' | 'photo';
  /** Thin light ring along the card edge. */
  edge: boolean;
  /** Liquid glass: the cards bend what is behind them (web/display/liquidGlass.ts). Older servers: absent (= off). */
  liquid?: LiquidGlassConfig;
}

/** How the liquid glass is drawn: 'auto' checks the frame rate and steps down by itself; the others fix it. */
export type LiquidGlassMode = 'auto' | 'full' | 'plain' | 'lite';

export interface LiquidGlassConfig {
  /** off by default: nothing changes on a screen until it is turned on */
  enabled: boolean;
  /** full: the lens with colour fringes; plain: without them; lite: the card's own blur with the rim light */
  mode: LiquidGlassMode;
  /** how much the rim bends the picture, 0..145 (%) */
  refraction: number;
  /** colour fringes along the rim, 0..250 (%) */
  dispersion: number;
  /** blur inside the lens, 0..24 (px) */
  blur: number;
  /** rim light, 0..200 (%) */
  highlight: number;
  /** corner radius of the lens, 0..100 px; 0 = each card's own corner radius */
  radius: number;
}

export interface ScreenConfig {
  name: string;
  language: Lang;
  fontScale: number;
  theme: 'dark' | 'light' | string;
  /** Display style, independent of the layout: 'classic' (default) or 'modern' (glass cards, Apple-like). */
  style?: DisplayStyle;
  /** Glass options for the Modern style. Missing = defaults (GLASS_DEFAULTS). */
  glass?: GlassConfig;
  accent: string;
  orientation: 'auto' | 'landscape' | 'portrait' | string;
  customCss: string;
  /** The owner's HTML over the whole screen (#24), up to 4, each drawn in a sandboxed frame that runs no scripts and
   *  shown on its own dates. Older servers: absent (= none; 0.21 had one, `overlay`, which the server migrates). */
  overlays?: ScreenOverlay[];
  /** Built-in seasonal decorations (#24). Older servers: absent (= none). */
  decoration?: ScreenDecoration;
  nightMode: NightMode;
  /** "Cuidado de la pantalla" (pixel shift, refresh sweep, black at night, dimmer fixed parts). Absent = all off. */
  care?: ScreenCare;
  /** what the e-ink image shows, only where it is not the default (server/core/einkCore.js EINK_DEFAULTS) */
  eink?: { design?: 'today' | 'bigCalendar' | 'twoWeeks' | 'agenda' | 'people' | 'board' | 'simpleDay' | 'photoFrame'; weather?: boolean; birthday?: boolean; todo?: boolean; refreshMin?: number };
  /** The pills under the date of the usual designs: next event, happening now, birthdays, check-in/out (default true).
   *  Not the Personalizado "highlights" card. Older servers: absent (= shown). */
  highlights?: boolean;
  /** "Sonando ahora bajo el reloj": the opaque id of a linked Spotify account whose track shows on one line under the
   *  clock of the usual designs ('' or absent = off). Not used by Personalizado (it has its own card). */
  nowPlaying?: string;
  /** "Pantalla táctil" (#51): taps on the calendar open events and days, and its arrows change the month or week. Stored
   *  only when on (absent = off, so TVs and configs saved before it stay as they are). Since 0.56 it turns on every
   *  touch feature of the screen (server/core/touchCore.js). */
  touch?: boolean;
  /** "Volver solo tras" (#51): minutes without a touch before what is open closes and lists and calendars go back
   *  (1, 2, 5 or 10). Stored only when not 2. Since 0.56. */
  touchBack?: 1 | 5 | 10;
  /** "Añadir y editar eventos en esta pantalla" (B1): with touch on, a day offers a new event and the events Marco may
   *  change offer Edit and Delete. Stored only when on. */
  touchEdit?: boolean;
  /** Solid cards and black or white text on every layout, in both themes. Stored only when on. */
  highContrast?: true;
  /** A more legible typeface, no small text, no capitals, and long titles on two lines. Stored only when on. */
  easyReading?: true;
  /** Nothing on the screen moves by itself (effects, transitions, sliding text). Stored only when on. */
  lessMotion?: true;
  /** What else people can do by touch (B9, server/core/touchCore.js): only the switches that are on, only with touch on. */
  touchMore?: TouchMore;
  /** "Temporizadores de cocina" (B9): the household's timers show on this screen and it rings. Stored only when on. */
  timers?: boolean;
}

/** screen.touchMore: each switch is stored only when on. */
export interface TouchMore {
  /** the quick menu: swipe down from the top edge */
  menu?: boolean;
  /** the screens the quick menu leads to, besides those of the carousel */
  screens?: string[];
  /** a sideways swipe on the calendar changes the month, the week or the days (also in a carousel with swipes) */
  swipeCalendar?: boolean;
  /** a sideways swipe on the photos goes to the next or previous one */
  swipePhotos?: boolean;
  /** press and hold: a new event where the finger is, and moving events (needs touchEdit) */
  hold?: boolean;
  /** tapping a meal changes it */
  meals?: boolean;
  /** "Undo" for a few seconds after ticking or redeeming too (moving, deleting and meals always offer it) */
  undo?: boolean;
}
export type TouchSwitch = Exclude<keyof TouchMore, 'screens'>;
/** What the PIN of the touch screens may be asked for (config.security.pinFor). */
export type PinFor = 'events' | 'redeem' | 'ha' | 'private' | 'menu';

/** A kitchen timer: `endsAt` (epoch ms, the server's clock) while it runs, `left` (ms) while it is paused. */
export interface KitchenTimer {
  id: string;
  /** '' = no name (or a private screen) */
  name: string;
  /** how long it was set for */
  ms: number;
  endsAt?: number;
  left?: number;
}
/** GET /api/display/timers, /api/family/timers, /api/member/timers. `now`: the server's clock. */
export interface TimersState {
  rev: number;
  now: number;
  items: KitchenTimer[];
  /** on a phone: no screen of the house uses timers, so there is nothing to show */
  off?: true;
}
/** A change of the timers. `oid`: the same change sent twice counts once. `ago`: ms since it was made. */
export type TimerOp = ({ op: 'start'; id: string; ms: number; name?: string } | { op: 'pause' | 'resume' | 'stop'; id: string } | { op: 'add'; id: string; ms: number }) & { oid?: string; ago?: number };
export interface TimersAnswer {
  ok: true;
  results: ({ ok: true } | { error: string })[];
  state: TimersState;
}
/** GET /api/admin/touch-pin: whether there is a PIN, never the PIN. */
export interface TouchPinInfo {
  set: boolean;
  length: number | null;
  setAt: string | null;
}

/** When the HTML overlay shows: always, or every year from one day to another (MM-DD, may run over New Year). */
export type OverlayWhen = { type: 'always' } | { type: 'range'; from: string; to: string };
/** One of screen.overlays (server/core/decorCore.js): up to 20000 characters of HTML and CSS, no scripts run. */
export interface ScreenOverlay {
  /** the owner's label for it in the admin ("Luces de Navidad"); older servers: absent */
  name?: string;
  html: string;
  when: OverlayWhen;
}
export type DecorMode = 'none' | 'auto' | 'christmas' | 'halloween' | 'newyear';
/** The days of each season for 'auto' (yearly MM-DD, both ends included). */
export type DecorSeasons = Record<'christmas' | 'halloween' | 'newyear', { from: string; to: string }>;
/** screen.decoration: 'auto' follows the date, by `seasons` (by default Christmas 1 Dec to 6 Jan, Halloween 24 to 31
 *  Oct, New Year 31 Dec and 1 Jan); snow falls with the Christmas lights. */
export interface ScreenDecoration {
  mode: DecorMode;
  snow: boolean;
  /** older servers: absent (= the default days) */
  seasons?: DecorSeasons;
}

export interface LayoutConfig {
  preset: LayoutPreset;
  sidePanel: 'left' | 'right';
  sideWidth: number; // 0..1 fraction of the screen width
  /** 'people' layout: calendar ids shown as columns (max 5); null / missing = automatic. */
  people?: string[] | null;
  /** 'photoFrame' layout: corner of the clock card (default 'br'). */
  corner?: FrameCorner;
  /** 'widget' layout: the widget shown full screen (null / missing = none chosen). */
  widgetId?: string | null;
  /** 'planner' layout on a landscape screen: clock and weather in the side column (default), or a strip above / below the month. */
  plannerBar?: PlannerBar;
  /** 'simpleDay' layout: its options, only the ones that are on. Missing = none. */
  simpleDay?: SimpleDayOptions;
}

/** Options of the 'simpleDay' layout (server/core/legibleCore.js). */
export interface SimpleDayOptions {
  /** a clock face next to the time */
  face?: true;
  /** what else there is today, up to three things */
  later?: true;
  /** the family member this screen is for: their own events are said without their name */
  forId?: string;
}

export type PlannerBar = 'side' | 'top' | 'bottom';

// ---- Widgets (server/validate.js sanitizeWidget, server/screens.js displayWidgets) ----

export type WidgetType = 'image' | 'web' | 'prices' | 'currency' | 'value' | 'commute';
export type WidgetPlace = 'corner' | 'side';
export type WidgetSize = 's' | 'm' | 'l';
export type WidgetFit = 'contain' | 'cover';
export interface WidgetOptions {
  /** http(s) address of the image or page (<= 2048 chars, no user:password) */
  url: string;
  /** seconds between reloads; image: 1 .. 86400, web: 0 (never) or 30 .. 86400 */
  refreshSec: number;
  fit: WidgetFit;
  /** image: add _marco=<time> to the address on every reload (off for addresses that change by themselves) */
  bust: boolean;
  /** type 'prices' only (its url is empty) */
  prices?: PriceWidgetOptions;
  /** type 'currency' only (its url is empty) */
  currency?: CurrencyOptions;
  /** type 'value' only (its url is empty) */
  value?: ValueWidgetOptions;
  /** type 'commute' only (its url is empty) */
  commute?: CommuteWidgetOptions;
}
/** One key of a Value widget: the Valor card's options (server/core/canvasCore.js CANVAS_KINDS.value). */
export interface ValueWidgetItem {
  /** a key pushed by POST /api/hooks/values (a-z, 0-9, _ . -) */
  key: string;
  /** '' = the label sent with the value, else the key */
  label: string;
  /** '' = the unit sent with the value */
  unit: string;
  /** 0 .. 3 */
  decimals: number;
  /** an emoji, or '' */
  icon: string;
}
/** A Value widget (#34): 1 to 6 pushed values as a list (server/core/validate.js sanitizeValueOptions). */
export interface ValueWidgetOptions {
  items: ValueWidgetItem[];
  /** minutes after which a value is greyed, 0 = never */
  staleAfterMin: number;
}
/** Exchange rates (the Divisas card's props and the Currency widget's options; server/core/canvasCore.js currencyProps). */
export interface CurrencyOptions {
  /** 1 to 6 pairs of ISO 4217 codes, worked out through the euro (ECB reference rates) */
  pairs: { base: string; quote: string }[];
  layout: 'list' | 'big';
  range: '7d' | '30d' | '1y';
  chart: 'area' | 'line' | 'none';
  chartStyle: 'below' | 'background';
}
export type CommuteMode = 'driving' | 'transit' | 'bicycling' | 'walking';
export type CommuteDirection = 'to' | 'from' | 'auto';
export type CommuteTrafficLevel = 'clear' | 'moderate' | 'heavy';
export interface CommuteRoute {
  id: string; // "cr_xxx"
  /** '' = the display shows "Route 1", "Route 2"... */
  name: string;
  origin: string;
  destination: string;
  mode: CommuteMode;
  direction: CommuteDirection;
  reverseAfter: string; // HH:MM
  days: number[]; // 0..6, [] = every day
  from: string; // HH:MM or ''
  to: string; // HH:MM or ''
}
export interface CommuteWidgetOptions {
  units: 'auto' | 'metric' | 'imperial';
  /** minutes between refreshes; 10 at the least (each one is a paid Google request) */
  refreshMin: 10 | 15 | 30 | 60;
  showRouteSummary: boolean;
  showArrival: boolean;
  routes: CommuteRoute[];
}
/** A commute widget as a display gets it (core/commuteCore.js displayCommuteOptions): no addresses, no schedule. */
export interface DisplayCommuteOptions {
  units: CommuteWidgetOptions['units'];
  refreshMin: number;
  showRouteSummary: boolean;
  showArrival: boolean;
  routes: { id: string; name: string; mode: CommuteMode }[];
}
/** One route of GET /api/display/commute. No addresses: `name` is the saved name ('' = unnamed). */
export interface CommuteRouteResult {
  id: string;
  name: string;
  mode: CommuteMode;
  /** showing the way back (destination to origin) */
  reversed: boolean;
  active: boolean;
  ok: boolean;
  durationSec?: number;
  normalDurationSec?: number;
  delaySec?: number;
  delayMin?: number;
  traffic?: CommuteTrafficLevel;
  distanceMeters?: number;
  summary?: string;
  provider?: string;
  fetchedAt?: string;
  stale?: boolean;
  error?: string | null;
}
export interface CommuteResponse {
  fetchedAt: string;
  keySet: boolean;
  routes: CommuteRouteResult[];
}
/** The designs of a Trayectos card (core/commuteCore.js COMMUTE_LOOKS); 'auto' picks one from the box. */
export type CommuteLook = 'auto' | 'focus' | 'list' | 'line' | 'pill';
/** A Trayectos card of a Personalizado screen (canvas kind 'commute'): its routes and how it looks. */
export type CommuteCardProps = CommuteWidgetOptions & { look: CommuteLook };
/** A Trayectos card as a display gets it (canvasCore projectCanvas): no addresses; `sig` changes with them. */
export type DisplayCommuteCardProps = DisplayCommuteOptions & { look: CommuteLook; sig: string };
export type TestCommuteResponse =
  | { ok: true; durationSec: number; normalDurationSec: number; delaySec: number; traffic: CommuteTrafficLevel; distanceMeters: number; summary: string; provider: string }
  | { ok: false; error: string };
export type PriceView = 'auto' | 'chart' | 'now' | 'cheap' | 'next';
export type PriceAxis = 'simple' | '3h' | '1h';
export type PriceShape = 'columns' | 'rows';
/** Time bands a household pays on top of the market price (server/core/tariffsCore.js). */
export interface PriceBands {
  /** '' (custom), 'es-20td' (Spain 2.0TD), 'es-20td-cm' (Ceuta and Melilla): only fills the hours */
  preset: string;
  /** 1 .. 4 bands: a name and a price per kWh in the main unit, before VAT */
  list: { name: string; price: number }[];
  /** band index of each hour 0..23 on working days */
  weekday: number[];
  /** band index of each hour on Saturdays, Sundays and holidays; null = as on working days */
  weekend: number[] | null;
  /** holidays that take the weekend hours: 'none' | 'ES' (Spain's national fixed-date holidays) */
  holidays: string;
}
/** Electricity price widget (server/core/pricesCore.js, server/core/validate.js sanitizePriceOptions). */
export interface PriceWidgetOptions {
  /** bidding zone id (PRICE_ZONES), e.g. 'DK2', 'ES-PVPC', 'DE-LU' */
  zone: string;
  /** auto: by placement (corner: price now; side: now + chart; full screen: chart, now and cheap stretches) */
  view: PriceView;
  /** main: €/kWh, kr/kWh; sub: c/kWh, øre/kWh */
  unit: 'main' | 'sub';
  /** auto: the zone's own currency where the source gives it (DKK), else EUR */
  currency: 'auto' | 'EUR';
  /** fixed amount per kWh added before VAT (grid fees, taxes, supplier), main unit; -10 .. 100 */
  surcharge: number;
  /** VAT percent on the whole, 0 .. 50 */
  vat: number;
  /** length of the cheap stretches in hours, 1 .. 6 */
  windowHours: number;
  /** chart bars: hourly averages or quarter hours */
  resolution: 'hour' | 'quarter';
  /** hour labels under the chart: 00 06 12 18 ('simple'), every 3 hours, every hour (fewer when they would touch); older widgets: none = simple */
  axis?: PriceAxis;
  /** 'columns': the wide card with bars (the default, also for older widgets); 'rows': the tall card, one row per hour */
  chartShape?: PriceShape;
  /** what is added per hour before VAT: a Danish grid company's tariffs ('grid'), time bands, or nothing */
  tariff?: 'none' | 'grid' | 'bands';
  /** grid company id (server/tariffsCore.js DK_GRID_COMPANIES), of the widget's zone */
  grid?: string;
  bands?: PriceBands;
}
/** GET /api/display/prices?zone= (server/prices.js getPrices) */
export interface PricesResponse {
  zone: string;
  /** the zone's own currency ('DKK', 'EUR') */
  currency: string;
  /** the local prices were converted from euros (the source gave none) */
  converted: boolean;
  source: string | null;
  /** who to credit on screen, e.g. 'Energinet' */
  credit: string;
  fetchedAt: string;
  /** the prices no longer cover now, or the last refreshes failed for a while */
  stale: boolean;
  error: string | null;
  /** [start (unix s), minutes, EUR/MWh, local/MWh?] in time order */
  slots: [number, number, number, number?][];
  /** with &grid=: the grid company's tariffs per hour (server/tariffs.js) */
  grid?: GridTariffs;
}
/** Danish grid tariffs per hour, DKK/kWh before VAT: [start (unix s), company tariff, Energinet tariffs, electricity tax, estimated 0|1] */
export interface GridTariffs {
  id: string;
  name: string;
  credit: string;
  fetchedAt: string | null;
  error: string | null;
  hours: [number, number, number, number, number][];
}
/** POST /api/admin/test/prices { zone } */
export type TestPricesResponse = ({ ok: true } & PricesResponse) | { ok: false; error: string };
/** config.widgets[]: what a widget shows. Where it shows is chosen per screen. */
export interface WidgetDef {
  id: string; // "w_xxx"
  type: WidgetType;
  name: string;
  options: WidgetOptions;
}
/** screen.widgets[]: a widget on one screen, in stacking order. */
export interface WidgetPlacement {
  widgetId: string;
  place: WidgetPlace;
  /** where it goes (also for 'side' on layouts without a side column) */
  corner: FrameCorner;
  size: WidgetSize;
}
/** DisplayConfig.widgets[]: one widget as the display loads it. */
export interface DisplayWidget {
  id: string;
  type: WidgetType;
  name: string;
  place: 'corner' | 'side' | 'full' | 'canvas';
  corner: FrameCorner;
  size: WidgetSize;
  refreshSec: number;
  fit: WidgetFit;
  bust: boolean;
  /** what the display loads: the URL itself (self-hosted) or /api/display/widget/<id> (Marco Cloud) */
  src: string;
  /** 'direct' (img/iframe src = the URL) or 'proxy' (fetched with the display credential, shown as a blob) */
  via: 'direct' | 'proxy';
  /** short hash of type + url + refreshSec + bust: changes when the saved widget changes */
  v: string;
  /** type 'prices': what to draw (the display fetches /api/display/prices?zone=) */
  prices?: PriceWidgetOptions;
  /** type 'currency': what to draw (the display fetches /api/display/currency?pairs=) */
  currency?: CurrencyOptions;
  /** type 'value': what to draw (the display reads its screen's values feed, GET /api/display/values) */
  value?: ValueWidgetOptions;
  /** type 'commute': what to draw (the display fetches /api/display/commute?id=&v=); never the addresses */
  commute?: DisplayCommuteOptions;
}
/** POST /api/admin/test/widget { type, url } */
export interface TestWidgetResponse {
  ok: boolean;
  /** invalid_url, timeout, fetch_failed, http_not_found, http_denied, http_error, too_many_redirects, too_large, not_image… */
  error?: string;
  format?: string;
  width?: number;
  height?: number;
  bytes?: number;
  /** 'http_on_https', 'refuses_framing', 'large_image', 'same_origin' */
  warnings?: string[];
  /** Marco Cloud: admin-only address of the copy the screens get */
  previewUrl?: string;
}

/** Albums a screen plays when its background source is 'immich'. */
/**
 * Photo options of a Personalizado photo card (props.photoSource) or of the sidebar's photo (canvas.sidebar.photoSource),
 * #41: the keys of the screen's Fondo (server/core/photoSource.js). 'screen' (the default, and what a missing block
 * means) shows the screen's photos; 'own' these. weatherFx: the effect over that photo only ('off' unless chosen).
 */
export interface PhotoSource {
  mode: 'screen' | 'own';
  source: BackgroundConfig['source'];
  stockTopic: string;
  order: 'random' | 'newest' | 'name';
  immich: ImmichBackground;
  /** the gallery photos shown with source 'gallery' (#47); none = every photo in rotation */
  files?: string[];
  /** the folders played with source 'folder' (admin only: displays get foldersSig) */
  folders?: FolderPick[];
  clips?: PhotoClips;
  rules: BackgroundRule[];
  weatherFx: 'off' | 'simple' | 'rich';
}

/** A PhotoSource as the display gets it: no rules, only whether there are some and a signature of them. */
export interface DisplayPhotoSource extends Omit<PhotoSource, 'rules' | 'folders'> {
  special: boolean;
  /** with source 'folder': changes with the folders chosen, never their names */
  foldersSig?: string;
  rulesSig: string;
}

/** A photo folder (config.photoFolders) or one folder inside it (`sub`: 'Holidays/2024', '' = all of it). */
export interface FolderPick {
  id: string;
  sub: string;
}

/** Movement among the photos of an album or a folder (server/core/clipsCore.js); only what differs from "off" is stored. */
export interface PhotoClips {
  /** Live Photos: 'once' = the clip plays once over the photo, 'loop' = while the photo is on screen */
  live?: 'off' | 'once' | 'loop';
  /** videos take their turn among the photos ('also'), or only videos show ('only') */
  videos?: 'off' | 'also' | 'only';
  /** what a video does at its end: the next photo comes ('off'), or it starts again until that is due: at once, with a fade, or
   *  forwards and then backwards */
  repeat?: 'off' | 'cut' | 'fade' | 'fadeLong' | 'boomerang';
  /** the longest a video plays, or the part of it that repeats, in seconds: 10, 20 (default), 30, 60, or 0 = whole */
  maxSec?: number;
  /** the videos' sound (default off) and its volume, 0..100 */
  sound?: boolean;
  volume?: number;
}

/** What moves over a photo on a display. */
export interface PhotoClip {
  kind: 'live' | 'video';
  src: string;
  loop?: boolean;
  repeat?: 'cut' | 'fade' | 'fadeLong' | 'boomerang';
  maxSec?: number;
  /** its length, when known */
  sec?: number;
  sound?: boolean;
  volume?: number;
  /** false: there is no picture of it (`url` is the video's); its first frame is taken here */
  still?: false;
}

export interface ImmichBackground {
  /** Immich album ids (UUIDs), at most 20; [] = stock photos */
  albumIds: string[];
  /** only photos marked as favourite in Immich */
  favoritesOnly: boolean;
}

/** Photos whose orientation differs from the screen: blurred copy behind the whole photo, or the usual crop.
 *  'auto' = blurred fill for Immich and folder photos, crop for the gallery and stock (the look screens had before). */
export type PortraitFit = 'auto' | 'blur' | 'crop';

/** Where the background photo goes: the side area of the layout (the original look) or the whole screen, with the
 *  calendar and the other panels drawn over it as glass (web/shared/glass.ts). */
export type BackgroundScope = 'side' | 'screen';

/** One video behind the calendar, again and again (server/core/ambientCore.js); self-hosted only. */
export interface AmbientVideo {
  source: 'local' | 'immich';
  /** a file of the video library */
  file?: string;
  /** a video of an Immich album */
  albumId?: string;
  assetId?: string;
  repeat: Exclude<Required<PhotoClips>['repeat'], 'off'>;
  /** the veil over it, 0..0.9: dark, or light with the light theme */
  dim: number;
}

/** GET /api/admin/immich/albums/<id>/videos */
export interface ImmichAlbumVideo {
  id: string;
  name: string;
  takenAt?: string;
  duration?: number;
  poster: string;
}

export interface BackgroundConfig {
  enabled: boolean;
  source: 'stock' | 'gallery' | 'mixed' | 'immich' | 'folder';
  stockTopic: string;
  /** gallery rotation order: shuffled (no immediate repeats), newest upload first, or by file name */
  order?: 'random' | 'newest' | 'name';
  intervalSec: number;
  brightness: number;
  showMeta: boolean;
  /** the day each photo was taken in the caption (gallery: from its EXIF or file name; Immich), #49 */
  showDate?: boolean;
  cover: boolean;
  transition: 'webgl' | 'fade' | 'none';
  ambient: 'aurora' | 'particles' | 'video' | 'none';
  /** the video of ambient 'video' (it stays while another effect is chosen) */
  ambientVideo?: AmbientVideo;
  /** frosted weather card: backdrop blur (px at 1080p, 0 = off) and darkness (0..1, 0.5 = default) */
  panelBlur?: number;
  panelShade?: number;
  /** effect over the photo for the current weather: none, light rain/snow particles, or drops on the glass with sun rays */
  weatherFx?: 'off' | 'simple' | 'rich';
  portraitFit?: PortraitFit;
  immich?: ImmichBackground;
  /** the gallery photos shown with source 'gallery' (#47); none = every photo in rotation */
  files?: string[];
  /** the folders played with source 'folder' (admin only: displays get foldersSig) */
  folders?: FolderPick[];
  foldersSig?: string;
  /** with an album or a folder: Live Photos that move, videos in turn */
  clips?: PhotoClips;
  /** 'side' (default) or 'screen': one photo behind the whole screen */
  scope?: BackgroundScope;
  /** with scope 'screen': how solid the calendar glass is, 0 = most see-through, 1 = almost opaque (default 0.5) */
  calendarOpacity?: number;
  /** Blur of the photo behind that calendar glass, 0..40 (0 = none). */
  calendarBlur?: number;
  /** "Fondos especiales" (#14): other photos on some days, the first rule that matches wins (server/core/bgRules.js).
   *  Admin only: the display config never carries them, /api/photos applies them. */
  rules?: BackgroundRule[];
  /** Display config only: the screen has special background rules (never the rules themselves), so the display asks for
   *  its photos again when the events, the config or the day change (Marco Cloud pushes no `photos` event for them). */
  special?: boolean;
  /** Display only (web/shared/glass.ts effectiveBackground): the slideshow is the Personalizado sidebar's photo with
   *  photos of its own, asked for with GET /api/photos?for=sidebar. */
  own?: 'sidebar';
}

/** When a special background rule holds: an event today whose title has `text` (accents and case ignored; in
 *  `calendars`, [] = the calendars the screen shows), a yearly range of days (MM-DD to MM-DD, `to < from` wraps the
 *  year end), one yearly day, or someone's birthday today (the Cumpleaños list). */
export type BackgroundRuleWhen =
  | { type: 'event'; text: string; calendars: string[] }
  | { type: 'range'; from: string; to: string }
  | { type: 'date'; on: string }
  | { type: 'birthday' };

/** The photos of a special background rule: gallery files (at most 50), one Immich album or one folder. */
export type BackgroundRulePhotos = { source: 'gallery'; files: string[] } | { source: 'immich'; albumId: string; clips?: PhotoClips } | { source: 'folder'; folderId: string; sub: string; clips?: PhotoClips };

export interface BackgroundRule {
  id: string;
  when: BackgroundRuleWhen;
  photos: BackgroundRulePhotos;
  /** Seconds between its photos (10 to 86400, #45); absent = the pace of the screen, card or sidebar. */
  intervalSec?: number;
}

export interface CalendarSource {
  id: string;
  type: SourceType;
  name: string;
  url?: string; // ics only
  /** Sent by multi-tenant servers instead of the URL when the session has not signed in recently. The URL comes back
   *  empty, and saving a known calendar with an empty URL keeps the stored one. Never stored. */
  urlHidden?: boolean;
  googleCalendarId?: string; // google only
  googleAccount?: string; // google only
  /** Microsoft Graph calendar id (Outlook.com, Hotmail, Microsoft 365). Marco Cloud only for now. */
  microsoftCalendarId?: string; // microsoft only
  microsoftAccount?: string; // microsoft only
  /** calendar.* entity of the household's Home Assistant (self-hosted). Never sent to a display. */
  haEntity?: string; // ha only
  /** CalDAV (C4): the linked account (an opaque id, GET /api/admin/caldav/accounts) and the calendar's own address */
  caldavAccount?: string; // caldav only
  caldavUrl?: string; // caldav only
  /** "Marco puede escribir en este calendario" (B1): events may be created, changed and deleted in it from the touch
   *  screens and phones the owner allows. Stored only when on; never for iCal, holidays, birthdays or bookings. */
  write?: boolean;
  color: string;
  emoji?: string;
  kind: SourceKind;
  enabled: boolean;
  refreshMin: number;
  /** what privacy mode does to its events (missing = 'busy', or 'keep' for holidays and birthdays) */
  privacy?: PrivacyMode;
  /** false: its events' notes never reach a screen (#51). Missing = they go to the screens with touch on. */
  notes?: boolean;
}

/** Per calendar, while a screen is private: 'busy' = shown as "Busy" (time and colour only), 'hide' = left out,
 *  'keep' = shown as it is. */
export type PrivacyMode = 'busy' | 'hide' | 'keep';

/** A rule that turns privacy mode on by itself (same days / from / to rules as scheduled messages). */
export interface PrivacyRule {
  id: string; // "p_xxx"
  enabled: boolean;
  /** 0 = Sunday … 6; [] = every day. A window that crosses midnight belongs to the day it starts. */
  days: number[];
  from: string; // HH:MM
  to: string; // HH:MM; `to < from` crosses midnight
}

/** One step of a carousel: a screen and how long it stays (10..3600 s). The same screen may come back later. */
export interface CarouselStep {
  screenId: string;
  seconds: number;
}

/** Animation between two screens of a carousel; 'random' picks another one at each switch, the same on every TV. */
export type CarouselTransition = 'fade' | 'slide' | 'zoom' | 'wipe' | 'dissolve' | 'random' | 'none';
/** How long that animation lasts: fast 400 ms, normal 800 ms, slow 1400 ms. */
export type CarouselSpeed = 'fast' | 'normal' | 'slow';
/** Position dots at the bottom of a carousel: never, only on touch screens (decided by each device), always. */
export type CarouselDots = 'off' | 'touch' | 'always';

/**
 * A carousel (StoredConfig.carousels.items, server/core/carousels.js): screens shown one after another on the same
 * TV, in a loop. Displays point at it like at a screen (slug, private link, paired device). Every TV on the same
 * carousel changes screen at the same moment.
 */
export interface Carousel {
  id: string; // "v_xxx"
  enabled: boolean;
  name: string; // ≤ 40
  /** URL address (/?screen=<slug>); never the slug of a screen */
  slug: string;
  transition: CarouselTransition;
  /** absent in configs saved before speeds existed (= 'normal') */
  transitionSpeed?: CarouselSpeed;
  /** a doorbell ring or an announcement on screen keeps the current step until it is gone */
  holdOnAlert: boolean;
  /** night mode: keep rotating (each screen with its own night settings) or hold `offScreenId` (false) */
  nightRotate: boolean;
  /** touch screens: a horizontal swipe moves to the next or previous step (absent in configs saved before it = off) */
  swipe?: boolean;
  /** touch screens: pressing and holding keeps the current step while the finger is down (absent = off) */
  holdPause?: boolean;
  /** position dots at the bottom centre (absent = 'off') */
  dots?: CarouselDots;
  /** shown outside the schedule and held at night; null = the first step's screen */
  offScreenId: string | null;
  /** when it rotates (same rule shape as privacy schedules); [] = always */
  schedule: PrivacyRule[];
  steps: CarouselStep[]; // ≤ 12
}

/** `carousel` of GET /api/display/config: valid steps only (with slug and name), off screen resolved. */
export interface CarouselBlock {
  id: string;
  slug: string;
  name: string;
  enabled: boolean;
  transition: CarouselTransition;
  /** absent from servers older than 0.7 (= 'normal') */
  transitionSpeed?: CarouselSpeed;
  holdOnAlert: boolean;
  nightRotate: boolean;
  /** the touch settings of Carousel; absent from older servers (= off) */
  swipe?: boolean;
  holdPause?: boolean;
  dots?: CarouselDots;
  offScreenId: string;
  schedule: PrivacyRule[];
  steps: (CarouselStep & { slug: string; name: string })[];
}

export type DisplayTargetKind = 'screen' | 'carousel';

/** What a display is bound to (DisplayConfig.target). */
export interface DisplayTarget {
  id: string;
  kind: DisplayTargetKind;
  slug: string;
  name: string;
}

/** Per-screen privacy settings (ScreenProfile.privacy). */
export interface ScreenPrivacyConfig {
  /** while private, the background and photo frame use stock photos only */
  hidePhotos: boolean;
  /** small lock on the display while private */
  showLock: boolean;
  schedule: PrivacyRule[];
}

/** `privacy` of GET /api/display/config. */
export interface DisplayPrivacy {
  active: boolean;
  /** when it ends (ISO); null while active = until someone turns it off */
  until: string | null;
  /** show the lock */
  lock: boolean;
  /** ask again at this time even without a live event (a period ends, a rule starts); null = nothing planned */
  next: string | null;
  /**
   * only on a screen with a privacy schedule that is not private now: the coming periods [from, to] (ISO) in which it
   * will be, for a display that cannot ask the server; the last one has no end (nothing is known after it)
   */
  ahead?: [string, string | null][];
}

/** One screen in GET /api/admin/privacy (and /api/hooks/privacy). */
export interface PrivacyScreenState {
  screenId: string;
  slug: string;
  name: string;
  active: boolean;
  until: string | null;
  /** who turned it on (or paused the schedule): 'admin', 'hook', 'schedule'; null when off and nothing set */
  by: 'admin' | 'hook' | 'schedule' | null;
  /** a manual "off" pauses the schedule until then */
  resumesAt: string | null;
  /** the screen has schedule rules */
  scheduled: boolean;
}

export interface PrivacyResponse {
  screens: PrivacyScreenState[];
}

/** POST /api/admin/privacy and /api/hooks/privacy. Use at most one of hours, until and untilTime; none = until
 *  turned off. */
export interface PrivacyRequest {
  mode: 'on' | 'off' | 'toggle';
  hours?: number;
  /** ISO date and time */
  until?: string;
  /** HH:MM: the next time it comes round in the configured time zone */
  untilTime?: string;
  /** slugs or ids; omitted or [] = every screen */
  screens?: string[];
}

export interface PrivacyChangeResponse {
  ok: boolean;
  /** screens whose privacy turned on or off */
  changed: string[];
  screens: PrivacyScreenState[];
}

/** Public projection of a source sent to the display (no urls / account info). */
export interface PublicCalendarSource {
  id: string;
  name: string;
  color: string;
  emoji?: string;
  kind: SourceKind;
}

export interface IconRule {
  id: string;
  match: string[];
  emoji: string;
  color: string | null;
}

export type CalendarWeeks = number | 'auto';
export type EventStyle = 'lines' | 'cards';
/** calendar.gridLines: how much the month / week grid's lines show. */
export type GridLines = 'soft' | 'clear' | 'strong';
/** calendar.pastEvents: how faded the events that have ended are (#32). */
export type PastEvents = 'dim' | 'soft' | 'full';
/** calendar.eventFill: how much the events' background covers what is behind them (#32). */
export type EventFill = 'soft' | 'strong' | 'solid';
/** calendar.startOn: the grid starts on the first day of this week (weekStart) or on today. */
export type CalendarStartOn = 'week' | 'today';
/** Days the agenda view looks ahead, or 'auto': Today and Tomorrow, then the next days with events until it is full. */
export type AgendaDays = 'auto' | 7 | 14 | 30;

export interface CalendarConfig<S = CalendarSource> {
  enabled: boolean;
  view: 'month' | 'agenda' | 'week';
  /** Week rows of the month view, or 'auto': 2 to 6 rows, as many as fit maxEventsPerDay events per day. */
  weeks: CalendarWeeks;
  weekStart: number; // 0 = Sunday, 1 = Monday
  /**
   * Month / week grid: 'week' (default) starts on the first day of this week (weekStart); 'today' shows no past days,
   * the first cell is today and the rows run on 7 days at a time (the column headers follow).
   */
  startOn: CalendarStartOn;
  /**
   * Month / week grid (#39): the days of the week it shows (0 = Sunday, unique, ascending; all seven by default). The
   * others take no column and their events are not drawn; the columns keep the grid's own order.
   */
  weekdays: number[];
  showLocation: boolean;
  showEndTime: boolean;
  showDayXofY: boolean;
  showLegend: boolean;
  /** The month and year over the month grid; false hides them (a Personalizado card, #48). Unset: shown. */
  showMonth?: boolean;
  hidePast: boolean;
  /** Events that have ended: 'dim' (default, the look it always had), 'soft' (a little faded) or 'full' (not faded). */
  pastEvents: PastEvents;
  maxEventsPerDay: number;
  /** Titles cut short in bars and lists slide slowly to show the rest (default true). */
  marquee: boolean;
  /** A day with more events than fit in the month grid pages through them every few seconds (default true). */
  rotateBusyDays: boolean;
  /**
   * Month / week grid: a day that cannot fit its events at normal size shows them as small one-line entries, and week
   * rows share the height by how many events they have (on for new screens, off for screens saved before it).
   */
  compactBusyDays: boolean;
  /**
   * Month / week grid: 'lines' (one-line chips, the original look) or 'cards' (time on top, title below on up to two
   * lines, stacked in the day; multi-day events stay bars). Cards take precedence over compactBusyDays inside a day.
   */
  eventStyle: EventStyle;
  /** Month / week grid: how much its lines show, 'soft' (default, the look it always had), 'clear' or 'strong'. */
  gridLines: GridLines;
  /** Month / week grid: its lines' own colour (#rrggbb), or null for the theme's (default). */
  gridColor: string | null;
  /**
   * Month / week grid: how much the events' background covers what is behind them, 'soft' (default, the look it always
   * had), 'strong' (more opaque, the time in the text colour) or 'solid' (filled with the calendar colour).
   */
  eventFill: EventFill;
  /**
   * Agenda view: how many days ahead it looks (7, 14 or 30), or 'auto' (default): Today and Tomorrow, then the next days
   * with events, as many as fit (never fewer than 14 days would show). The compact side agenda always shows 3 days.
   */
  agendaDays: AgendaDays;
  /** v2, per screen: null = every enabled source (incl. 'local' + 'birthdays'); array = only these ids. */
  sourceIds?: string[] | null;
  sources: S[];
  iconRules: IconRule[];
  /** Global: the same event in several calendars shows once, the copy of the calendar listed first (#65). */
  mergeDuplicates?: boolean;
}

export interface DateTimeConfig {
  enabled: boolean;
  timezone: string;
  clock: 'digital' | 'analog';
  format24: boolean;
  showSeconds: boolean;
  showAmPm: boolean;
  dateFormat: DateFormat;
  /** pattern for dateFormat 'custom': {dddd} {ddd} {d} {dd} {mmmm} {mmm} {m} {mm} {yyyy} {yy} plus any text */
  dateCustom?: string;
  /** where the layouts put the clock and the date: their own place ('auto'), or left, centre or right (#36) */
  clockAlign: ClockAlign;
  /** how large the layouts draw the clock: 0.6 to 1.6 times their own size (#36) */
  clockSize: number;
}

export const CLOCK_ALIGNS = ['auto', 'left', 'center', 'right'] as const;
export type ClockAlign = (typeof CLOCK_ALIGNS)[number];

/** Weather data sources (server/core/weather.js). 'homeassistant' = Open-Meteo plus a Home Assistant entity (self-hosted). */
export type WeatherProvider = 'open-meteo' | 'met-norway' | 'pirate-weather' | 'homeassistant';
/** Open-Meteo forecast models offered in the admin ('best_match' = Open-Meteo picks). */
export type OpenMeteoModel = 'best_match' | 'ecmwf_ifs' | 'icon_seamless' | 'gfs_seamless' | 'meteofrance_seamless' | 'ukmo_seamless' | 'gem_seamless' | 'jma_seamless';

export interface WeatherConfig {
  enabled: boolean;
  provider: WeatherProvider;
  /** forecast model when the data comes from Open-Meteo (open-meteo, homeassistant) */
  model: OpenMeteoModel;
  locationName: string;
  lat: number;
  lon: number;
  units: 'metric' | 'imperial';
  forecastDays: number;
  showHourly: boolean;
  showPrecipChance: boolean;
  /**
   * Per screen ("Ubicación de esta pantalla", #11): null = the household's place (locationName, lat, lon), or another
   * place for every layout of this screen. Since 0.17; missing = null.
   */
  place?: WeatherPlace | null;
  /** Per screen: air quality and pollen in the weather's details (off when missing). */
  showAir?: boolean;
  haWeatherEntity: string;
  haIndoorTempEntity: string;
  haIndoorHumidityEntity: string;
}

// ---- weather warnings, air, reminders and the watch (config.notices, server/core/noticesCore.js)

export type WarningLevel = 'yellow' | 'orange' | 'red';
export type WarningType = 'wind' | 'rain' | 'thunder' | 'snow' | 'fog' | 'heat' | 'cold' | 'coastal' | 'flood' | 'fire' | 'avalanche' | 'other';
export type PollenKind = 'grass' | 'olive' | 'birch' | 'alder' | 'mugwort' | 'ragweed';

/** config.notices with every default filled in (noticesCore.js noticesOf). */
export interface NoticesSettings {
  /** no announcement (but red weather warnings) and no message of the watch between these times; equal = none */
  quiet: { from: string; to: string };
  warnings: {
    enabled: boolean;
    minLevel: WarningLevel;
    /** types left out */
    off: WarningType[];
    /** area ids (core/warningPlaces.js); [] = by the household's coordinates */
    areas: string[];
    /** an announcement when an orange or red one starts or gets worse */
    announce: boolean;
    sound: boolean;
    /** [] = every screen */
    screenIds: string[];
  };
  reminders: {
    enabled: boolean;
    minutes: number[];
    /** null = every calendar */
    sourceIds: string[] | null;
    screenIds: string[];
    sound: boolean;
    leave: { enabled: boolean; origin: string; mode: CommuteMode; marginMin: number; perDay: number };
  };
  watch: {
    screens: { enabled: boolean; minutes: number; screenIds: string[]; hours: 'auto' | 'always' };
    calendars: { enabled: boolean; minutes: number };
    announce: boolean;
    announceScreenIds: string[];
    /** to the address saved with PUT /api/admin/notices/webhook */
    webhook: boolean;
    ha: 'off' | 'notification' | 'event';
  };
}
type Sparse<T> = { [K in keyof T]?: T[K] extends unknown[] | string | number | boolean | null ? T[K] : T[K] extends object ? Sparse<T[K]> : T[K] };
/** config.notices as stored: only what differs from the defaults (everything off). */
export type NoticesConfig = Sparse<NoticesSettings>;

/** An official weather warning as a screen gets it. */
export interface WeatherWarning {
  type: WarningType;
  level: WarningLevel;
  from: string;
  to: string;
  area: string;
  /** the service's own name for it */
  event: string;
  text: string;
  /** when it was issued (null: the source does not say) */
  sent: string | null;
  /** the service that issued it */
  sender: string;
}

export interface WeatherWarnings {
  /** the owner turned the warnings on: the pill by the weather */
  pill: boolean;
  /** the screen's weather is the household's, whose warnings these are */
  here: boolean;
  source: { id: 'ipma' | 'meteoalarm' | 'nws'; name: string };
  okAt: string | null;
  items: WeatherWarning[];
}

/** Air quality and pollen of a place (server/core/airCore.js). */
export interface AirData {
  updatedAt: string;
  /** European and US air quality index now */
  eu: number | null;
  us: number | null;
  /** the pollutant that makes each index */
  mainEu: AirPollutant | null;
  mainUs: AirPollutant | null;
  days: { date: string; eu: number | null; us: number | null }[];
  /** the kinds in season, the strongest today first; level 0 (under a grain) to 4 (very high), null = not known */
  pollen: { kind: PollenKind; days: { date: string; level: number | null }[] }[];
  /** 'season': Europe, but no pollen these days; 'none': no pollen data for this place */
  pollenState: 'ok' | 'season' | 'none';
}
export type AirPollutant = 'pm25' | 'pm10' | 'o3' | 'no2' | 'so2';

/** GET /api/admin/notices/warnings */
export interface WarningsStatus {
  /** null: no source covers the household's place */
  source: { id: 'ipma' | 'meteoalarm' | 'nws'; name: string; url: string } | null;
  country: string | null;
  areas: WarningArea[];
  /** something shows them, so they are read */
  used: boolean;
  okAt: string | null;
  error: string | null;
  items: (WeatherWarning & { title: string })[];
}
/** `name` '' = by the coordinates */
export interface WarningArea {
  id: string;
  name: string;
}
/** GET /api/admin/notices/areas?country= */
export interface WarningAreasResponse {
  country: string;
  countries: string[];
  auto: { country: string; source: string; areas: WarningArea[] } | null;
  areas: WarningArea[];
}
/** GET /api/admin/notices/status */
export interface NoticesStatus {
  leave: { keySet: boolean; asksToday: number };
  watch: {
    screens: { id: string; name: string; online: boolean; lastSeen: string | null; hours: [string, string][] | null; told: boolean }[];
    webhook: WebhookStatus;
    haReady: boolean;
    /** messages waiting for another try */
    waiting: number;
  };
}
export interface WebhookStatus {
  set: boolean;
  host: string;
  /** the signing secret: only in the answer that saves the address */
  secret?: string;
}
/** POST /api/admin/notices/test */
export type NoticesTestRequest =
  | { what: 'warning' | 'reminder'; screenIds?: string[]; sound?: boolean }
  | { what: 'watch'; announce?: boolean; screenIds?: string[]; webhook?: boolean; ha?: 'off' | 'notification' | 'event' };
export interface NoticesTestResponse {
  delivered?: number;
  /** 'ok' or an error code */
  announce?: string;
  webhook?: string;
  ha?: string;
}

/** What a reminder on screen is about: the display words it again every minute (core/noticeWords.js reminderWords). */
export interface ReminderEvent {
  title: string;
  at: string;
  /** when to leave, with the trip in minutes (`traffic`: by car, with the traffic of now) */
  leaveAt?: string;
  tripMin?: number;
  traffic?: boolean;
}

/** A place for the weather: a name as the screen shows it and its coordinates (server/core/weatherPlaces.js). */
export interface WeatherPlace {
  name: string;
  lat: number;
  lon: number;
}

export interface NewsFeed {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
}

export interface NewsConfig {
  enabled: boolean;
  feeds: NewsFeed[];
  rotateSec: number;
  maxItems: number;
}

export interface TodoItem {
  id: string;
  text: string;
  done: boolean;
  /** Display config only, tasks of a Microsoft To Do list (id ms_..., opaque): the due day, YYYY-MM-DD */
  due?: string;
  /** Display config only: the due time, HH:MM in the household's zone (Todoist tasks with a time) */
  dueTime?: string;
  /** Display config only: the task is marked important in Microsoft To Do, or priority 1 in Todoist (a star) */
  important?: boolean;
  /** Display config only: a touch screen may tick it (POST /api/display/todo/toggle) */
  tick?: boolean;
  /** Stored: the own list it is on, a todo.boards id (tb_...); absent = the original list */
  board?: string;
  /** Shopping lists: how many or how much (absent = one of it) and its unit (g, kg, ml, cl, dl, l) */
  qty?: number;
  unit?: string;
  /** Display config only, items of a shopping list: the aisle its words say (server/core/listsCore.js) */
  aisle?: AisleId;
  /** Display config only: the list it comes from, 'local' (typed in Marco), a todo.boards id (tb_...) or a todo.lists id (tl_...) */
  list?: string;
  /**
   * Display config only (#60): a subtask of a Todoist or Google Tasks task, the opaque id of its parent (another item of
   * the same list). Sent only when the parent is in the list too; the items come with each parent followed by its
   * subtasks.
   */
  parent?: string;
  /** Display only, never in a config: how deep the display draws it under its parents (core todoCore.js todoNested, 1 to 4) */
  depth?: number;
}

/** Where an item of a shopping list is in the shop (server/core/aisleWords.js AISLES, in this order). */
export type AisleId = 'produce' | 'bakery' | 'meat' | 'dairy' | 'frozen' | 'pantry' | 'drinks' | 'cleaning' | 'care' | 'baby' | 'pets' | 'other';
export type ListKind = 'todo' | 'shopping';
/** One of the household's own lists besides the original one (config todo.boards; server/lists.js). */
export interface OwnList {
  id: string; // tb_...
  name: string;
  kind: ListKind;
  emoji: string;
}
/** An item of an own list as the phone and the admin get it. */
export interface ListItem {
  id: string;
  text: string;
  done: boolean;
  qty?: number;
  unit?: string;
  /** shopping lists only */
  aisle?: AisleId;
}
/** A list with its items; `suggest`: things often bought that are not on it now (shopping lists). */
export interface ListWithItems extends OwnList {
  items: ListItem[];
  suggest?: string[];
}
/** GET /api/{admin,member,family}/lists. With ?rev= it waits for a change, and answers only `rev` when there was none. */
export interface ListsState {
  rev: string;
  lang: Lang;
  /** the original list first (id 'local') */
  lists: ListWithItems[];
  /** the aisle the owner chose for an item */
  aisles: Record<string, AisleId>;
  /** adds the server already has: the id each one was sent with and the item it is on */
  applied: Record<string, string>;
  /** the household has menus: their ingredients can go on a shopping list */
  meals: boolean;
  /** the admin only: what its copy of config.todo must follow */
  config?: Pick<TodoConfig, 'items' | 'boards' | 'aisles' | 'familyLists'>;
}
/** One change of an own list (POST .../lists/ops, server/core/listsCore.js applyListOp). `id` (t_...) of an add makes sending it twice harmless. */
export type ListOp =
  | { op: 'add'; id?: string; list: string; text: string; qty?: number; unit?: string }
  | { op: 'done'; item: string; done: boolean }
  | { op: 'edit'; item: string; text?: string; qty?: number | null; unit?: string; aisle?: AisleId }
  | { op: 'move'; item: string; before: string | null }
  | { op: 'remove'; item: string }
  | { op: 'clear'; list: string; ids?: string[] };
export interface ListOpResult {
  ok?: true;
  error?: string;
  item?: string;
  list?: string;
  text?: string;
  /** an add that raised the quantity of an item already there */
  merged?: boolean;
  same?: boolean;
  n?: number;
}
export interface ListOpsResponse {
  ok: true;
  results: ListOpResult[];
  state: ListsState;
}
/** A meal of the coming days whose ingredients can go on a list (GET .../lists/meals). `added`: when they already did. */
export interface MealChoice {
  key: string;
  date: string;
  slot: MealSlot;
  text: string;
  added: string | null;
}
/** POST .../lists/meals/items: `own` = typed in Marco (no recipe); `have` = the list already has it; `error` = Mealie did not answer. */
export interface MealIngredients extends MealChoice {
  own: boolean;
  items: { text: string; qty?: number; unit?: string; have: boolean }[];
  error?: string;
}

/** Which tasks a to-do surface shows (server/core/todoCore.js): all, the starred ones, the ones due today or before. */
export type TodoFilter = 'all' | 'important' | 'due';

/**
 * What one to-do surface shows (#15): the to-do part of a screen (screen.todo) or a to-do card on a Personalizado
 * screen (its props). server/core/todoCore.js validates and applies it.
 */
export interface TodoView {
  /** 'local' (the typed tasks), todo.boards ids and todo.lists ids; null = every list of tasks (no shopping list) */
  listIds: string[] | null;
  /** '' = "Tareas", or the list's name when there is one list */
  title: string;
  /** an emoji before the title ('' = the usual one) */
  icon: string;
  filter: TodoFilter;
  /** a touch screen may add to its lists of tasks too (a shopping list always has the button) */
  add?: boolean;
  /** 'plain': a shopping list without aisles, as a list of tasks */
  look?: 'plain';
}

/** A Microsoft To Do, Google Tasks or Todoist list shown on the to-do list (config todo.lists). Its tasks are read by the server. */
export type TodoList = MicrosoftTodoList | GoogleTaskList | TodoistList | HaTodoList;

export interface MicrosoftTodoList {
  id: string; // tl_...
  type: 'microsoft';
  microsoftAccount: string;
  microsoftListId: string;
  name: string;
  enabled: boolean;
}

/** A Google Tasks list (self-hosted, with a Google account linked from the To-do page). */
export interface GoogleTaskList {
  id: string; // tl_...
  type: 'google';
  googleAccount: string;
  googleListId: string;
  name: string;
  enabled: boolean;
}

/** A Todoist project (#56). One Todoist account per household: its token is a server secret (PUT /api/admin/todoist/token). */
export interface TodoistList {
  id: string; // tl_...
  type: 'todoist';
  todoistProjectId: string;
  name: string;
  enabled: boolean;
}

/** A to-do list of the household's Home Assistant (a todo.* entity). Self-hosted only. */
export interface HaTodoList {
  id: string; // tl_...
  type: 'ha';
  haEntity: string;
  name: string;
  enabled: boolean;
}

export interface TodoConfig extends Partial<TodoView> {
  enabled: boolean;
  items: TodoItem[];
  /** Microsoft To Do lists (admin config; never in the display config, which gets their tasks in `items`) */
  lists?: TodoList[];
  /** The household's own lists besides the original one, at most 11 (server/lists.js changes them, never a config save) */
  boards?: OwnList[];
  /** the aisle the owner chose for an item, by its words */
  aisles?: Record<string, AisleId>;
  /** own lists the family page shows ('local' or todo.boards ids) */
  familyLists?: string[];
  /** Display config only: tasks with `tick` may be ticked by touching this screen */
  touch?: boolean;
  /** Display config only: own lists a tap may add to, the shopping ones on this screen, their emojis, and the version of the own lists */
  addTo?: string[];
  shopping?: string[];
  listIcons?: Record<string, string>;
  rev?: string;
  /** Display config only: the names of the lists this screen's headings use (todo.lists id → name) */
  listNames?: Record<string, string>;
}

export interface MessageConfig {
  enabled: boolean;
  text: string;
  emoji: string;
}

/** Immich photo library (one server per install). The API key is stored on the server only. */
export interface ImmichConfig {
  enabled: boolean;
  /** e.g. http://immich.local:2283 (no trailing /api) */
  url: string;
  /** accept a self-signed HTTPS certificate */
  insecureTls: boolean;
}

/** POST /api/admin/test/immich. `error`: not_configured, key_missing, invalid_url, invalid_key, missing_scope,
 *  not_found, unreachable, bad_response, http. */
export interface TestImmichResponse {
  ok: boolean;
  version?: string;
  /** required scopes the key lacks (album.read, asset.read, asset.view) */
  missingScopes?: string[];
  error?: string;
}

/** GET /api/admin/immich/albums item. */
export interface ImmichAlbum {
  id: string;
  name: string;
  count: number;
  /** cover asset id (thumbnail at /media/immich/<cover>?s=thumb, admin session only) */
  cover: string | null;
  shared: boolean;
  start: string | null;
  end: string | null;
}

/** GET /api/admin/immich/status (also the answer of POST /api/admin/immich/refresh). */
export interface ImmichStatus {
  usable: boolean;
  /** albums some screen plays: photos cached (null = not fetched yet), last fetch, last error code, deleted / unshared */
  albums: { id: string; favoritesOnly: boolean; count: number | null; updatedAt: string | null; error: string | null; missing: boolean }[];
  cache: { files: number; bytes: number };
}

/** GET/PUT /api/admin/immich/key: the key itself is never sent back. */
export interface ImmichKeyStatus {
  set: boolean;
  hint: string;
  /** the stored key was saved for another address than the saved one: it is not used until it is entered again */
  otherUrl: boolean;
  /** PUT only: Immich accepted the key on a test call */
  checked?: boolean;
}

/** Photos of a folder of this server or of a WebDAV server (server/photoFolders.js). The password is on the server only. */
export type PhotoFolder = { id: string; name: string; /** hours between two readings of its list (default 6) */ rescanHours?: number } & (
  | { type: 'local'; path: string }
  | { type: 'webdav'; url: string; user: string; insecureTls?: boolean }
);

/** GET /api/admin/photo-folders (and POST .../:id/scan) */
export interface PhotoFoldersStatus {
  /** folders of the server a local one may be in (MARCO_PHOTO_ROOTS and the one with Marco's data) */
  roots: string[];
  /** this server opens HEIC photos / has the image library */
  heic: boolean;
  sharp: boolean;
  cache: { files: number; bytes: number };
  folders: PhotoFolderStatus[];
}
export interface PhotoFolderStatus {
  id: string;
  name: string;
  photos: number;
  /** its videos (without those of Live Photos), and how many of its photos are Live Photos with their clip */
  videos: number;
  live: number;
  /** its folders, each with the photos in it and below */
  dirs: { path: string; count: number; videos?: number }[];
  /** left out: HEIC this server cannot open, over 80 MB, a format that needs the image library */
  skipped: { heic: number; large: number; format: number };
  /** some folder could not be read, or a limit was reached */
  partial: boolean;
  /** a few of its photos (admin session only) */
  samples: string[];
  scannedAt: string | null;
  scanning: boolean;
  /** not_allowed, denied, not_found, auth, unreachable, timeout, tls, redirect, not_webdav, too_large */
  error: string | null;
  inUse: boolean;
  password: { set: boolean; otherUrl: boolean };
}
/** GET /api/admin/photo-folders/browse */
export interface PhotoFolderBrowse {
  path: string;
  /** '' = the list of roots, null = this is it */
  parent: string | null;
  dirs: { name: string; path: string }[];
  photos?: number;
}
/** POST /api/admin/photo-folders/test: what is directly inside; `error`: as PhotoFolderStatus.error, or invalid_url */
export interface TestPhotoFolderResponse {
  ok: boolean;
  photos?: number;
  dirs?: number;
  /** HEIC photos among them that this server cannot open */
  heic?: number;
  error?: string;
}

/** config.mqtt (server/mqtt.js), absent while nothing is set. The password is on the server only. */
export interface MqttConfig {
  enabled: boolean;
  host: string;
  port: number;
  tls: boolean;
  insecureTls: boolean;
  user: string;
  /** MQTT 3.1.1 (4) or 5 */
  version: 4 | 5;
  /** base topic: 'marco' */
  base: string;
  /** take orders from the broker */
  commands: boolean;
  /** publish the next event of each screen (personal) */
  nextEvent: boolean;
  /** Home Assistant MQTT discovery, and its prefix */
  discovery: boolean;
  discoveryPrefix: string;
}
/** GET /api/admin/mqtt */
export interface MqttStatus {
  state: 'off' | 'connecting' | 'connected' | 'offline';
  /** auth, version, client_id, refused, host, unreachable, tls, timeout, protocol, closed, taken, subscribe */
  error: string | null;
  since: string | null;
  /** the last order: done, or why not */
  lastMessage: { topic: string; ok: boolean; reason: string; at: string } | null;
  targets: { slug: string; name: string; kind: 'screen' | 'carousel' }[];
  password: { set: boolean; otherUrl: boolean };
}

/** GET /api/admin/eink: the screens that have an image address (server/eink.js) */
export interface EinkStatus {
  /** false: no image library on this server, there is no picture */
  available: boolean;
  maxPixels: number;
  screens: { screenId: string; /** '/eink/ek_…' */ path: string; createdAt: string; last: { at: string; width: number; height: number; colors: string } | null }[];
}

/** POST /api/admin/test/mealie */
export interface TestMealieResponse {
  ok: boolean;
  /** Mealie's version ('3.31.0') */
  version?: string;
  /** meals in Mealie's plan from today through the next 13 days */
  count?: number;
  /** not_configured, invalid_url, token_missing, invalid_token, old_version, bad_response, unreachable */
  error?: string;
}

/** GET/PUT /api/admin/mealie/token: the token itself is never sent back. */
export interface MealieTokenStatus {
  set: boolean;
  /** last 4 characters of a long token */
  hint: string;
  /** a token is stored for another Mealie address than the one saved now (it is only ever sent to its own) */
  otherUrl?: boolean;
  /** PUT only: Mealie accepted the token on a test call */
  checked?: boolean;
}

/** GET /api/admin/mealie/status, POST /api/admin/mealie/refresh */
export interface MealieStatus {
  /** Familia and the menus are on, and a URL and a token are saved */
  usable: boolean;
  /** last good read of the meal plan (ISO time) */
  updatedAt: string | null;
  /** error code of the last read when it failed (the last good meals stay meanwhile) */
  error: string | null;
  errorAt: string | null;
  /** meals read for the dates from..to */
  count: number | null;
  from: string | null;
  to: string | null;
}

export interface HomeAssistantConfig {
  enabled: boolean;
  url: string;
  /** Doorbell camera settings (POST /api/hooks/doorbell). */
  doorbell: DoorbellSettings;
  /**
   * Cámara cards of Personalizado screens answer only displays on the home network (default, absent = true). false:
   * a display opened through PUBLIC_URL or a tunnel shows them too.
   */
  cameraLanOnly?: boolean;
}

/** config.cameras[]: one of Marco's own cameras (#57, server/core/cameraCore.js). */
export type CameraType = 'snapshot' | 'mjpeg' | 'go2rtc';
export interface CameraDef {
  /** cam_… */
  id: string;
  name: string;
  type: CameraType;
  /** snapshot: a JPEG or PNG address; mjpeg: the stream's address; go2rtc: the go2rtc server */
  url: string;
  /** go2rtc: the stream name */
  stream?: string;
  /** a new still picture every 2..60 seconds */
  refreshSec: number;
}

/** GET /api/admin/cameras/credentials: per camera id, never a password. */
export type CameraCredentialsStatus = Record<string, { set: boolean; username: string; otherUrl: boolean }>;

/** POST /api/admin/cameras/test */
export interface TestCameraRequest {
  type: CameraType;
  url: string;
  stream?: string;
  /** a saved camera: its stored credentials are used when they were saved for this same address */
  id?: string;
  username?: string;
  password?: string;
}
export interface TestCameraResponse {
  ok: boolean;
  type?: string;
  bytes?: number;
  width?: number | null;
  height?: number | null;
  /** invalid_type, invalid_url, invalid_stream, invalid_credentials, rate, timeout, unreachable, auth, not_found,
   *  http_error, not_image, is_mjpeg, not_mjpeg, too_large, redirect */
  error?: string;
}

/** A Marco camera as a Cámara card gets it (canvasCore projectCanvas, cameraCore displayCamera): no snapshot or MJPEG
 *  address. */
export interface DisplayCameraInfo {
  name: string;
  type: CameraType;
  everySec: number;
  live: boolean;
}

export interface DoorbellSettings {
  /** camera.* entity or a Marco camera (cam_…) whose picture is shown; '' = no picture, only the label and the chime */
  camera: string;
  /** how long a ring stays on screen, 10..300 */
  seconds: number;
  /** screens that show it; [] = every screen */
  screenIds: string[];
  /** door chime on the displays */
  sound: boolean;
  /** #85: the alerts that show in a window in a corner; one left out shows full screen */
  view?: { ring?: DoorbellView; motion?: DoorbellView };
  /** the window's corner (absent = 'br') */
  corner?: FrameCorner;
}

/** How a doorbell ring or a motion alert shows: over the whole screen, or the camera in a window (#85). */
export type DoorbellView = 'full' | 'window';

export interface AuthConfig {
  allowedGoogleEmails: string[];
  passwordLoginEnabled: boolean;
}

// ---- display access: private links + paired devices (docs/API.md "Display access") ----

/** 'private': displays need their private link (/d/<key>) or a paired-device token. 'open': legacy LAN mode. */
export type DisplayAccessMode = 'private' | 'open';
export type DisplayAccessVia = 'key' | 'device' | 'session' | 'open';

export interface SecurityConfig {
  displayAccess: DisplayAccessMode;
  /** what asks for the PIN on touch screens (B9). Absent = nothing; the PIN itself is never in the config */
  pinFor?: PinFor[];
}

/** GET /api/admin/display-links item: one private link per saved screen, then one per carousel. */
export interface DisplayLink {
  /** the screen's id, or the carousel's id for a carousel link */
  screenId: string;
  /** absent on servers without carousels (= 'screen') */
  kind?: DisplayTargetKind;
  slug: string;
  name: string;
  /** UUIDv4 */
  key: string;
  /** "/d/<key>" */
  path: string;
  createdAt: string;
}

export interface DisplayLinksResponse {
  mode: DisplayAccessMode;
  links: DisplayLink[];
  /** this server's LAN IPv4 addresses (LAN_ADDRESS overrides; empty inside a container) */
  lanAddresses?: string[];
  /** PUBLIC_URL origin when set to something else than localhost */
  publicUrl?: string | null;
  /** Absolute origin that serves /d/<key> when it is not the admin's own (Marco Cloud) */
  displayOrigin?: string;
}

export interface PairedDevice {
  id: string;
  name: string;
  /** first characters of the token ("md_abcd"), for recognising it */
  prefix: string;
  /** screen or carousel id */
  screenId: string;
  /** absent on servers without carousels (= 'screen') */
  screenKind?: DisplayTargetKind;
  screenSlug: string;
  screenName: string;
  createdAt: string;
  lastSeenAt: string | null;
  lastIp: string | null;
  userAgent: string;
  connected: boolean;
  clientIds: string[];
}

export interface DevicesResponse {
  mode: DisplayAccessMode;
  devices: PairedDevice[];
}

/** POST /api/pair/start */
export interface PairStartResponse {
  /** secret: only this display knows it; the token is handed out to it alone */
  sessionId: string;
  /** 6 characters, shown on the screen and typed in the admin */
  code: string;
  expiresAt: string;
  pollMs: number;
}

/** POST /api/pair/status { sessionId } */
export type PairStatusResponse =
  | { status: 'waiting'; code: string; expiresAt: string }
  | { status: 'paired'; token: string; screen: { id: string; slug: string; name: string }; device: { id: string; name: string } }
  | { status: 'expired' };

export interface PairClaimRequest {
  code: string;
  screenId: string;
  name?: string;
  /** Second step: pair now. Without it the server only answers `confirm` (which display is waiting). */
  confirm?: boolean;
}

/** First step of POST /api/admin/pair/claim: the display that shows this code, for the owner to confirm. */
export interface PairConfirm {
  /** Where the waiting display is: its LAN address (self-hosted) or "City, Country" (Marco Cloud); '' = unknown. */
  where: string;
  screenId: string;
  screenName: string;
}

/** POST /api/admin/pair/claim: `confirm` without `confirm: true` in the request, else `device`. */
export interface PairClaimResponse {
  confirm?: PairConfirm;
  device?: PairedDevice;
}

/** GET /api/admin/geocode?q=&lang= (Open-Meteo geocoding through the server). */
export interface GeocodeResult {
  name: string;
  /** region / state; '' when unknown */
  admin1: string;
  country: string;
  /** ISO 3166-1 alpha-2, upper case; '' when unknown */
  countryCode: string;
  lat: number;
  lon: number;
  /** IANA time zone; '' when unknown */
  timezone: string;
}

export interface GeocodeResponse {
  results: GeocodeResult[];
}

/**
 * FLAT per-screen VIEW of the v2 config (docs/ARCHITECTURE.md): global sections merged with ONE screen's sections,
 * in the historical v1 shape (+ the new global keys). This is what admin sections edit (`SectionProps.cfg`);
 * build it with `projectScreen()` and write it back with `applyScreen()` from web/shared/screens.ts.
 * NOT the stored/wire format any more: GET/PUT /api/admin/config use `StoredConfig`.
 */
export interface AppConfig {
  version: number;
  revision: number;
  /** id of the screen this view was projected from */
  screenId: string;
  slug: string;
  defaultScreen: string;
  screen: ScreenConfig;
  layout: LayoutConfig;
  background: BackgroundConfig;
  calendar: CalendarConfig<CalendarSource>;
  datetime: DateTimeConfig;
  weather: WeatherConfig;
  news: NewsConfig;
  todo: TodoConfig;
  message: MessageConfig;
  countdowns: CountdownsConfig & ScreenCountdownsConfig;
  alerts: ScreenAlertsConfig;
  localEvents: LocalEventsConfig;
  birthdays: BirthdaysConfig;
  eventRules: { items: EventRule[] };
  schedules: { items: ScheduledMessage[] };
  homeassistant: HomeAssistantConfig;
  immich: ImmichConfig;
  photoFolders?: PhotoFolder[];
  mqtt?: MqttConfig;
  auth: AuthConfig;
  security: SecurityConfig;
  privacy: ScreenPrivacyConfig;
  /** global (servers without carousels leave it out) */
  carousels?: { items: Carousel[] };
  /** global family block + this screen's part */
  family: FamilyConfig & ScreenFamilyConfig;
  /** the widgets placed on this screen (the global list is StoredConfig.widgets) */
  widgets?: WidgetPlacement[];
  /** this screen's Personalizado layout (older servers: absent) */
  canvas?: CanvasConfig;
  /** the Vídeos layout's settings (only while it is the layout) */
  video?: VideoSettings;
  /** global: weather warnings, reminders, the watch (only what differs from the defaults) */
  notices?: NoticesConfig;
}

// ---- Vídeos (self-hosted only, server/core/videoCore.js, server/videos.js) ----

/** What a Vídeos screen (with `clock`) or a Vídeo card plays, and how. */
export interface VideoSettings {
  source: 'local' | 'immich';
  /** local videos by name; [] = every video of the library */
  files: string[];
  immichAlbumIds: string[];
  order: 'name' | 'newest' | 'random';
  /** play with sound (muted when false, or when the browser refuses sound) */
  sound: boolean;
  /** 0..100 */
  volume: number;
  fit: 'contain' | 'cover';
  /** a small clock in a corner (the Vídeos screen only) */
  clock?: boolean;
}

/** GET /api/admin/videos: one video of the library. */
export interface AdminVideo {
  name: string;
  url: string;
  size: number;
  mtime: string;
  uploadedAt: string;
  /** seconds */
  duration?: number;
  width?: number;
  height?: number;
  /** URL of the poster frame */
  poster?: string;
}

/** POST /api/admin/videos */
export interface VideoUploadResult extends Partial<AdminVideo> {
  status: 'created' | 'renamed' | 'replaced' | 'skipped';
  name: string;
}

/** One video of a playlist (GET /api/display/videos). */
export interface VideoItem {
  src: string;
  poster?: string;
  name: string;
  duration?: number;
}

/** GET /api/display/videos[?item=]: `hidden` while the screen is private with "hide photos". */
export interface VideoPlaylist {
  items: VideoItem[];
  hash: string;
  hidden?: boolean;
}

// ---- Personalizado (layout 'canvas', server/core/canvasCore.js; docs/CANVAS.md) ----

export type CanvasSize = 'xs' | 's' | 'm' | 'w' | 't' | 'l' | 'xl' | 'band' | 'full' | 'row' | 'sq';
export type SideSpan = 2 | 3 | 4 | 'fill';
export type CanvasSurface = 'glass' | 'solid' | 'none';
export type CanvasCategory = 'time' | 'calendar' | 'weather' | 'content' | 'nav' | 'family' | 'home' | 'data' | 'adv';

export type CanvasKind =
  | 'clock.digital' | 'clock.analog' | 'clock.flip' | 'clock.world' | 'date'
  | 'calendar.month' | 'calendar.week' | 'calendar.agenda' | 'calendar.today' | 'calendar.next' | 'calendar.people' | 'countdowns'
  | 'weather.now' | 'weather.hourly' | 'weather.forecast' | 'weather.cities' | 'weather.wind' | 'moon' | 'weather.alerts' | 'weather.air'
  | 'message' | 'todo' | 'news' | 'photo' | 'widget' | 'value' | 'spacer' | 'heading' | 'wifi' | 'note'
  // the household's kitchen timers (B9)
  | 'timers'
  // Rotativa: one slot that shows its cards one after another (RotatorProps)
  | 'rotator'
  // Navegación: touch screens go to another screen, pause the carousel or show where it is
  | 'nav.button' | 'nav.pause' | 'nav.progress'
  // "Salir del kiosko" and "Apagar": the computer that runs Marco (self-hosted only, feature kioskPower)
  | 'nav.kiosk' | 'nav.poweroff'
  // Familia y hogar: the family data the display already has (GET /api/display/family)
  | 'family.members' | 'family.routines' | 'family.points' | 'family.money' | 'family.rewards' | 'family.chores' | 'family.grabs'
  | 'family.shifts' | 'family.timetable' | 'bins'
  | 'meals.today' | 'meals.week' | 'birthdays' | 'highlights' | 'announcement'
  | 'ha.tile' | 'ha.light' | 'ha.switch' | 'ha.climate' | 'ha.cover' | 'ha.sensor'
  | 'ha.room' | 'ha.chart' | 'ha.camera' | 'ha.media' | 'ha.scene' | 'ha.gauge' | 'ha.statistic'
  // Datos: numbers the server fetches from public sources (server/core/dataCore.js)
  | 'market' | 'sports' | 'stocks' | 'currency'
  // Sonando ahora: what a linked Spotify account plays (server/core/nowPlayingCore.js, NowPlayingData)
  | 'nowplaying'
  // Trayectos: live travel times of the card's own routes (server/commute.js, CommuteCardProps), self-hosted only
  | 'commute'
  | 'html'
  // Vídeo: videos inside a card (VideoSettings), self-hosted only
  | 'video'
  // reserved for a later version (a declarative card), refused today
  | 'card';

/** Where an item sits: a cell origin and a size name on the main grid, or a place in the sidebar stack. */
export type CanvasPos =
  /** w, h: a box of its own in whole cells (within the kind's range); without them the named size's cells */
  | { zone: 'main'; x: number; y: number; size: CanvasSize; w?: number; h?: number }
  | { zone: 'side'; order: number; span: SideSpan };

/** A card's own glass: the screen's material plus 'auto', a light or dark tint after the photo right behind the card. */
export interface CanvasGlass extends Omit<GlassConfig, 'tint' | 'liquid'> {
  tint: GlassConfig['tint'] | 'auto';
}

export interface CanvasItemStyle {
  surface: CanvasSurface | 'inherit';
  /** null = the screen's glass (screen.glass) */
  glass: CanvasGlass | null;
  /** custom tint '#rrggbb' (wins over glass.tint; the card colour of a solid card) */
  color: string | null;
  accent: string | null;
  radius: 'inherit' | 'sq' | 'm' | 'l' | 'xl';
  title: string;
  icon: string;
  showTitle: boolean;
  /** text size, 0.7..1.5 */
  scale: number;
  /**
   * "Tamaño de letra fijo" (#63): the big value sized from the card's box alone, never from its text (what does not
   * fit ends in "…"). Only for canvasCore FIXED_TEXT_KINDS (and a Rotativa holding one); absent = off.
   */
  fixedText?: boolean;
}

export interface CanvasItem {
  id: string; // "cv_" + 8 [a-z0-9]
  kind: CanvasKind;
  /** landscape position (or the only one when the screen has a fixed orientation) */
  pos: CanvasPos;
  /** portrait position when canvas.portraitAuto is false; null = left out of the portrait arrangement */
  portrait?: CanvasPos | null;
  style: CanvasItemStyle;
  /** control kinds only (default true) */
  interactive?: boolean;
  /** two taps on the TV (always on for an entity that looks like a door, a gate or a lock) */
  confirm?: boolean;
  /** the owner ticked that anyone in the room may use an entity that looks like a door (without it, no controls) */
  ack?: boolean;
  /** "Ocultar sin borrar": keeps its place, not drawn on the screen */
  hidden?: boolean;
  /** "Mostrar solo si": drawn only while a Home Assistant state or a Valor value matches (worked out on the server) */
  when?: CanvasCondition;
  /** "Horario": drawn only while one of these windows runs (the rule shape of privacy schedules; none = always) */
  schedule?: PrivacyRule[];
  /** validated per kind (canvasCore.js CANVAS_KINDS[kind].props) */
  props: Record<string, unknown>;
}

/** How a condition compares: equals, not equals, above, below. */
export type CanvasConditionOp = 'eq' | 'ne' | 'gt' | 'lt';
/** An item's condition (an entity or a key '' = not chosen yet: the item shows). */
export type CanvasCondition =
  | { src: 'ha'; entity: string; op: CanvasConditionOp; value: string }
  | { src: 'value'; key: string; op: CanvasConditionOp; value: string };
/** The rows an Entidad card can have under it (haCore tileFeatures). */
export type TileFeature = 'brightness' | 'colorTemp' | 'color' | 'cover' | 'position' | 'hvacModes' | 'target' | 'valve' | 'select' | 'number' | 'vacuum' | 'update' | 'gauge';

export interface CanvasConfig {
  v: 1;
  background: 'photo' | 'ambient' | 'solid';
  /** darkens the photo, 0..0.6 */
  dim: number;
  /** where: all over, at the top and bottom, or towards the edges */
  scrim: 'uniform' | 'topBottom' | 'edges';
  /** solid background colour (null = the theme background) */
  color: string | null;
  /**
   * `intervalSec` (10 to 86400) and `dim` (0 to 0.6): the photo of fill 'photo' (#41); absent, the screen's
   * background.intervalSec and canvas.dim
   */
  sidebar: {
    side: 'none' | 'left' | 'right' | 'top' | 'bottom'; size: 'narrow' | 'normal' | 'wide'; fill: 'glass' | 'solid' | 'photo'; intervalSec?: number; dim?: number;
    /** its own photo options (#41); absent = the screen's Fondo. A display gets it as a DisplayPhotoSource. */
    photoSource?: PhotoSource | DisplayPhotoSource;
  };
  defaults: { surface: CanvasSurface; radius: 'sq' | 'm' | 'l' | 'xl' };
  /** "Permitir tocar en la pantalla" (Home Assistant controls, the navigation cards) */
  touch: boolean;
  /** "Deslizar para cambiar de pantalla": with touch on, a swipe goes to the carousel's next or previous screen */
  swipe?: boolean;
  /** 'low' forces the low-power look on this screen */
  perf: 'auto' | 'low';
  /** the portrait arrangement is derived from the landscape one */
  portraitAuto: boolean;
  /**
   * Always 'fine' (24×16, 16×24) once saved. Deprecated: absent or 'normal' marks a screen saved before 0.17 on the
   * legacy 12×8 grid, which the server converts when it reads it (positions and boxes doubled, the same look).
   */
  grid?: CanvasGridId;
  /** "Densidad": 'compact' has tighter gaps, less padding and smaller titles; absent = 'normal' */
  density?: 'normal' | 'compact';
  items: CanvasItem[];
}

/** 'normal': the legacy grid, only in screens saved before 0.17 (read and converted). */
export type CanvasGridId = 'normal' | 'fine';

/** One card of a Rotativa: a kind of its own with its own props (validated by that kind). */
export interface RotatorCard {
  id: string;
  kind: CanvasKind;
  props: Record<string, unknown>;
  /** its own "Mostrar solo si": while it does not hold, the Rotativa skips the card */
  when?: CanvasCondition;
  /**
   * (#85) "Mostrar al momento y mantener mientras se cumpla": the Rotativa goes to it when its condition (`when`, or a
   * Cámara card's `showWhen`) turns on and stays while it holds; several of them take turns. Absent: off.
   */
  hold?: boolean;
}
/** A plain card of a Rotativa's group: a kind of its own with its own props (the group has the condition). */
export type RotatorPlainMember = Omit<RotatorCard, 'when' | 'hold'>;
/**
 * A small Rotativa inside a group (#19): its cards (plain cards, each with its own condition, never a group or another
 * Rotativa) one after another in the group's share of the box, with its own "Cambiar cada" and dots.
 */
export interface RotatorNested {
  id: string;
  kind: 'rotator';
  props: { cards: RotatorCard[]; everySec: number; dots: boolean; transition?: 'fade' | 'slide' | 'none'; swipeOnly?: boolean };
}
/** A card of a Rotativa's group: a plain card or a small Rotativa. */
export type RotatorMember = RotatorPlainMember | RotatorNested;
/**
 * A group of a Rotativa ("Grupo", #19): 2 to 4 cards that share its box in equal parts, stacked in rows or side by
 * side in columns, shown and skipped together by the group's own "Mostrar solo si".
 */
export interface RotatorGroup {
  id: string;
  kind: 'group';
  props: { dir: 'rows' | 'cols'; cards: RotatorMember[] };
  when?: CanvasCondition;
  /** (#85) "Mostrar al momento y mantener mientras se cumpla", only with a condition. Absent: off. */
  hold?: boolean;
}
/** One card of a Rotativa's list: a card or a group of cards. */
export type RotatorEntry = RotatorCard | RotatorGroup;
/** A Rotativa's props: its cards (2 to 6, a group is one), "Cambiar cada" in seconds (5 to 120), the dots and "Transición". */
export interface RotatorProps {
  cards: RotatorEntry[];
  everySec: number;
  dots: boolean;
  /** (#21) a crossfade (the default), the new card sliding in from the right, or a cut */
  transition?: 'fade' | 'slide' | 'none';
  /**
   * (#59) "Cambiar solo al deslizar": on a touch screen (screen.touch) it never changes on its own, only by a swipe or
   * a tap on a dot. A screen without touch keeps the timer, so it never stays on one card. Absent: off.
   */
  swipeOnly?: boolean;
}
/** A Rotativa card as the display gets it (props projected like an item's; a placeholder where it may not show). */
export interface DisplayRotatorCard {
  id: string;
  kind: CanvasKind;
  props: Record<string, unknown>;
  /** it has a condition of its own: the feed of that source says whether it is skipped now */
  when?: { src: 'ha' | 'value' };
  /** (#85) the Rotativa goes to it when its condition turns on and stays while it holds */
  hold?: boolean;
  v: string;
  disabled?: 'feature' | 'privacy' | 'setup';
}
/** A small Rotativa of a group as the display gets it: its cards projected like a Rotativa's. */
export interface DisplayRotatorNested {
  id: string;
  kind: 'rotator';
  props: { cards: DisplayRotatorCard[]; everySec: number; dots: boolean; transition?: 'fade' | 'slide' | 'none'; swipeOnly?: boolean };
  v: string;
  when?: undefined;
  disabled?: undefined;
}
/** A Rotativa's group as the display gets it: its cards projected like the others (no condition of their own). */
export interface DisplayRotatorGroup {
  id: string;
  kind: 'group';
  props: { dir: 'rows' | 'cols'; cards: (DisplayRotatorCard | DisplayRotatorNested)[] };
  when?: { src: 'ha' | 'value' };
  /** (#85) the Rotativa goes to it when its condition turns on and stays while it holds */
  hold?: boolean;
  v: string;
  disabled?: undefined;
}

/** One item as the display gets it (entity ids replaced by aliases, privacy and edition applied). */
export interface DisplayCanvasItem {
  id: string;
  kind: CanvasKind;
  pos: CanvasPos;
  /** portrait position (derived on the server when portraitAuto); null = not shown in portrait */
  portrait: CanvasPos | null;
  style: CanvasItemStyle;
  /** already ANDed with the screen's touch switch */
  interactive: boolean;
  confirm?: boolean;
  /** it has a condition: the feed of that source (haFeed, valuesFeed) says whether it is hidden now */
  when?: { src: 'ha' | 'value' };
  props: Record<string, unknown>;
  /** hash of what the item draws: reconcile key */
  v: string;
  /** drawn as a placeholder card: not allowed on this server, the screen is private, or not set up yet */
  disabled?: 'feature' | 'privacy' | 'setup';
}

/** DisplayConfig.canvas (null unless the screen's layout is 'canvas'). */
export interface DisplayCanvas extends Omit<CanvasConfig, 'items' | 'touch'> {
  orientation: 'landscape' | 'portrait' | 'auto';
  /** canvas.touch, with controls allowed on this server and the screen not private */
  touch: boolean;
  /** canvas.touch for the navigation cards and the swipe: not private, and a display the server trusts (absent: older servers) */
  taps?: boolean;
  /** canvas.swipe, only while `taps` */
  swipe?: boolean;
  items: DisplayCanvasItem[];
  /** when a visibility schedule of an item starts or ends next (ISO): the display asks for its config again then */
  next?: string;
  /** the screen has Home Assistant cards but Home Assistant is switched off: they show a note instead */
  haOff?: boolean;
}

// ---- Home Assistant on Personalizado screens (server/core/haCore.js, server/haLive.js) ----

/** A control a Home Assistant card may offer on a touch screen (haCore.CONTROL_TABLE). */
export type HaControl = 'toggle' | 'on' | 'off' | 'brightness' | 'colorTemp' | 'rgb' | 'fanPct' | 'setpoint' | 'setpointRange'
  | 'hvacMode' | 'fanMode' | 'open' | 'close' | 'stop' | 'position' | 'playPause' | 'next' | 'prev' | 'volume' | 'run'
  | 'selectOption' | 'numberSet' | 'start' | 'pause' | 'dock';

/** Sanitised Alexa Media Player timer data (milliseconds since epoch / milliseconds remaining). */
export interface HaAlexaTimer {
  status: string;
  remainingTime: number | null;
  originalDurationInMillis: number | null;
  triggerTime: number | null;
  timerLabel: string | null;
  alarmLabel: string | null;
  reminderLabel: string | null;
  label: string | null;
}
/** The slim state of one entity, all a display gets (never the entity id, URLs or pictures). `n`: its friendly name. */
export type HaSlim = { n?: string } & (
  | { d: 'light'; on: boolean; bri: number | null; ct: number | null; ctMin?: number; ctMax?: number; rgb: [number, number, number] | null; onoff?: boolean; col?: boolean }
  | { d: 'switch'; on: boolean; pct?: number; dc?: string | null }
  | { d: 'climate'; mode: string; modes: string[]; action: string | null; cur: number | null; target: number | null;
      lo: number | null; hi: number | null; min: number; max: number; step: number; fan?: string; fans?: string[]; hum?: number; unit: 'C' | 'F' }
  | { d: 'cover'; state: string; pos: number | null; readOnly: boolean; dc?: string | null; /** supported_features (open 1, close 2, set position 4, stop 8) when not all four */ sf?: number }
  | { d: 'media'; state: string; title: string | null; artist: string | null; vol: number | null; art: boolean; source?: string;
      /** the track's position and length in seconds, and when Home Assistant read the position (ms since the epoch) */
      pos?: number; dur?: number; posAt?: number }
  | { d: 'sensor'; v: string; num: number | null; unit: string; dc: string | null; min?: number; max?: number; step?: number; box?: boolean; timerSensor?: true; timers?: HaAlexaTimer[] }
  | { d: 'valve'; state: string; pos: number | null; dc: string | null; readOnly: boolean }
  | { d: 'select'; v: string; opts: string[] }
  | { d: 'vacuum'; state: string; bat?: number }
  | { d: 'update'; on: boolean; cur: string | null; next: string | null; busy?: boolean }
  | { d: 'binary'; on: boolean; dc: string | null }
  | { d: 'scene' }
  | { d: 'lock' | 'alarm'; state: string }
  | { d: 'other'; v: string; dom?: string }
  | { d: 'unavailable' }
);
/**
 * One alias's state: the slim state, when it last changed (ms) and the controls it offers (empty unless touch). `cf`:
 * the controls need a second tap (the item asks for it, or the entity looks like a door).
 */
export type HaState = HaSlim & { at: number; c: HaControl[]; cf?: boolean; f?: TileFeature[] };
/** POST /api/display/ha/action (`confirm`: the second tap of an item that needs two). */
export interface HaActionRequest {
  item: string;
  slot: number;
  control: HaControl;
  value?: number | string | [number, number];
  seq: number;
  confirm?: boolean;
}
/** The answer of POST /api/display/ha/action. */
export type HaActionResponse = { ok: true; seq: number } | { ok: false; error: HaActionError; seq: number | null };
export type HaActionError =
  | 'json_required' | 'cross_origin' | 'bad_request' | 'not_found' | 'untrusted' | 'private' | 'touch_off' | 'not_allowed'
  | 'out_of_range' | 'rate' | 'confirm_needed' | 'ha_down' | 'ha_error';
/** POST /api/admin/homeassistant/action: the builder's Probar button. */
export interface HaAdminActionRequest {
  entity: string;
  kind: string;
  control: HaControl;
  value?: number | string | [number, number];
  props?: Record<string, unknown>;
}
/** GET /api/display/ha and the SSE `ha` event (`full:false`: only the aliases that changed). */
export interface HaSnapshot {
  rev: number;
  conn: 'ok' | 'down';
  /** Home Assistant is not set up on this server (switched off, or no URL or token) */
  off?: boolean;
  full: boolean;
  /** the screen these aliases belong to (a display on a carousel gets the events of every screen of it) */
  screenId?: string;
  states: Record<string, HaState>;
  /** screens with "Mostrar solo si": the items a condition hides now (they get no states) */
  hide?: string[];
}
/** GET /api/display/ha/statistic/:item (and the builder's /api/admin/homeassistant/statistic) */
// ---- data cards (Personalizado, palette "Datos"; server/core/dataCore.js dataForItem)

/** What every data item gets: seconds since the oldest answer used, whether to say how old it is, and why. */
interface DataItemBase {
  /** seconds since the answer was read upstream (null: nothing yet) */
  age: number | null;
  /** old or the last call failed: the card says "updated X ago" */
  stale: boolean;
  error?: string;
}
export interface MarketCoinData {
  id: string;
  sym: string;
  name: string;
  /** currency (CoinGecko vs_currency, lower case) */
  cur: string;
  price: number | null;
  /** change in % over the item's range */
  ch: number | null;
  /** [time ms, price] of the item's range ([] without a chart) */
  pts: [number, number][];
}
export interface MarketData extends DataItemBase {
  kind: 'market';
  range: '1d' | '7d' | '30d';
  coins: MarketCoinData[];
}
export interface SportsSide {
  /** short name, abbreviation, score ('' before the start), won, colour (#rrggbb or null), crest token ('' none) */
  n: string;
  ab: string;
  sc: string;
  w: boolean;
  c: string | null;
  cr: string;
  /** the college poll's rank, 1 to 25 (absent: not ranked, or not a college league) */
  rk?: number;
}
export interface SportsGame {
  id: string;
  /** start, ms */
  t: number;
  st: 'pre' | 'in' | 'post';
  /** the minute or the clock while on, ESPN's short status once over ('FT', 'Final', 'AET') */
  clk: string;
  half?: boolean;
  note?: 'postponed' | 'canceled' | 'suspended' | 'delayed';
  home: SportsSide;
  away: SportsSide;
}
export interface SportsData extends DataItemBase {
  kind: 'sports';
  groups: { label: string; lg: string; sport: string; games: SportsGame[] }[];
}
export interface StockQuoteData {
  sym: string;
  name: string;
  price: number | null;
  ch: number | null;
  pts: [number, number][];
  /** Finnhub has nothing for this symbol (unknown, all zeros, or not on the key's plan, like forex on the free one) */
  noData?: boolean;
}
export interface StocksData extends DataItemBase {
  kind: 'stocks';
  quotes: StockQuoteData[];
  /** the currency the prices are in (the card's own, or USD while there is no rate for it yet); absent: no sign */
  cur?: string;
  /** no Finnhub key saved, or it was refused */
  needsKey?: boolean;
}
export interface CurrencyPairData {
  base: string;
  quote: string;
  /** units of `quote` per one `base`, on the latest ECB day */
  rate: number | null;
  /** change in % since the working day before */
  ch: number | null;
  /** [day ms, rate] over the item's range ([] without a chart) */
  pts: [number, number][];
  /** the ECB has no rate for one of the two currencies */
  noData?: boolean;
}
export interface CurrencyData extends DataItemBase {
  kind: 'currency';
  range: '7d' | '30d' | '1y';
  /** the ECB day of the rates (YYYY-MM-DD), '' when none */
  date: string;
  pairs: CurrencyPairData[];
}
export type DataItemData = MarketData | SportsData | StocksData | CurrencyData;
/** GET /api/display/data: the data items of the requesting screen, by item id. */
export interface DisplayDataResponse {
  items: Record<string, DataItemData>;
}
/**
 * What a "now playing" account plays now (GET /api/display/nowplaying, server/core/nowPlayingCore.js displayItem).
 * Paused, stopped, an ad or nothing at all is null: the card and the line under the clock vanish.
 */
export interface NowPlayingData {
  provider: 'spotify';
  /** a song, or a podcast episode (`title` the episode, `artist` the show) */
  kind: 'track' | 'episode';
  title: string;
  artist: string;
  album: string;
  /** the cover's token for GET /api/display/nowplaying/art/:token ('' = no cover) */
  art: string;
  playing: true;
  /** seconds into the track when the answer was made, and its length (null: not known) */
  progress: number | null;
  duration: number | null;
}
/** GET /api/display/nowplaying?accounts=: the accounts asked for that this display may read; `next` = seconds until it asks again. */
export interface DisplayNowPlayingResponse {
  items: Record<string, NowPlayingData | null>;
  next: number;
}
/** POST /api/admin/data/preview */
export interface DataPreviewRequest {
  items: { id: string; kind: string; props: Record<string, unknown> }[];
}
export interface DataPreviewResponse {
  items: Record<string, DataItemData>;
}
/** What a community design needs besides Marco (server/core/designsCore.js). */
export type DesignNeed = 'home-assistant' | 'touch' | 'keys';
/** One screen design of marcohome.app, as the template picker lists it. */
export interface CommunityDesign {
  slug: string;
  /** by language; `en` is always there */
  name: Partial<Record<Lang, string>>;
  description: Partial<Record<Lang, string>>;
  author: { name: string; url?: string };
  orientation: 'landscape' | 'portrait' | 'both';
  needs: DesignNeed[];
  /** the first Marco it works with; `newer`: later than this server */
  minVersion: string;
  newer: boolean;
  preview: { width: number; height: number };
}
/** GET /api/admin/designs */
export interface CommunityDesignsResponse {
  designs: CommunityDesign[];
}
/** GET /api/admin/designs/:slug: a screen file, for the editor's import (canvasCore readCanvasFile) */
export interface CommunityDesignResponse {
  file: unknown;
}
export interface CoinSearchResult {
  coins: { id: string; sym: string; name: string; rank: number | null }[];
}
export interface SportsTeamsResult {
  teams: { id: string; name: string; abbr: string }[];
}
export interface SportsLeaguesResult {
  leagues: { id: string; sport: string; name: string; short: string }[];
}
export interface SymbolSearchResult {
  symbols: { sym: string; name: string; type: string }[];
}
/** GET /api/admin/data/currency/currencies */
export interface CurrencyListResult {
  currencies: { code: string; name: string }[];
}
export interface StocksKeyStatus {
  set: boolean;
  last4: string;
  checked?: boolean;
}

export interface HaStatistic {
  stat: 'change' | 'mean' | 'min' | 'max';
  period: 'today' | 'week' | 'month';
  value: number | null;
  unit: string;
}
/** GET /api/display/ha/history/:item */
export interface HaHistory {
  period: '1h' | '6h' | '24h' | '7d';
  series: { label: string; unit: string; points: [number, number][] }[];
}
/** GET /api/admin/homeassistant/history?entity=a,b&period= (the builder's preview): each series names its entity */
export interface HaAdminHistory {
  period: HaHistory['period'];
  series: { entity: string; label: string; unit: string; points: [number, number][] }[];
}
/** GET /api/admin/homeassistant/status */
export interface HaLiveStatus {
  state: 'connected' | 'polling' | 'error' | 'off';
  /** why it is polling or in error: no_websocket, old_version, auth, unreachable */
  reason?: string;
  lastEventAt: number | null;
  /** entities mirrored now */
  count: number;
  /** entities the saved screens watch */
  watched: number;
  /** a token is saved on the server (the token itself is never sent) */
  tokenSaved?: boolean;
  /** the saved token belongs to another Home Assistant address than the saved one: it is not used until saved again */
  tokenForOtherUrl?: boolean;
  /** Marco runs as a Home Assistant app and is connected through it: no address or token to set up */
  managed?: boolean;
}

/** GET /api/display/config[?screen=<slug|id>] */
export interface DisplayConfig {
  revision: number;
  /** v2 fields below are always sent by the server; optional only because older cached payloads lack them. */
  screenId?: string;
  slug?: string;
  countdowns?: ScreenCountdownsConfig;
  alerts?: ScreenAlertsConfig;
  /** enabled scheduled messages targeting this screen (screenIds stripped) */
  schedules?: Omit<ScheduledMessage, 'screenIds'>[];
  screen: ScreenConfig;
  layout: LayoutConfig;
  background: BackgroundConfig;
  calendar: CalendarConfig<PublicCalendarSource>;
  /** events may be added and changed on this screen now (B1, screen.touchEdit): absent on every other screen */
  calendarEdit?: DisplayCalendarEdit;
  /** the quick menu of this screen (B9): the screens it leads to. Absent: no quick menu */
  touchMenu?: { screens: { id: string; name: string }[] };
  /** kitchen timers show and ring on this screen (B9) */
  timers?: boolean;
  /** what asks for the PIN on this touch screen, and how many digits it has (B9). Absent: nothing does */
  pin?: { for: PinFor[]; length: number };
  datetime: DateTimeConfig;
  weather: WeatherConfig;
  news: { enabled: boolean; rotateSec: number };
  todo: TodoConfig;
  message: MessageConfig;
  /** privacy mode of this screen (servers without it leave it out) */
  privacy?: DisplayPrivacy;
  /** false: this display may not keep files or photos to start without the server (an admin session, MARCO_OFFLINE=0) */
  offline?: false;
  /** the tasks of every list of other apps, only for the admin's preview (?preview=1 with its session): a draft may pick any */
  previewTasks?: TodoItem[];
  /** what the display is bound to: this screen, or a carousel this screen belongs to (older servers: absent) */
  target?: DisplayTarget;
  /** the carousel the display runs (null or absent: a plain screen) */
  carousel?: CarouselBlock | null;
  /** Familia on this screen (older servers: absent) */
  family?: DisplayFamilyBlock;
  /** widgets on this screen, the full-screen one first (older servers: absent; none while private) */
  widgets?: DisplayWidget[];
  /** the Personalizado layout's widgets (null on other layouts; older servers: absent) */
  canvas?: DisplayCanvas | null;
  /** the Vídeos layout's settings (only on that layout) */
  video?: VideoSettings;
}

// ---- Familia (server/core/familyCore.js, server/family.js) ----

export type ChoreSlot = 'morning' | 'afternoon' | 'evening' | 'any';
export type MealSlot = 'breakfast' | 'lunch' | 'snack' | 'dinner';
/** Meals of one week or of the template: { '0'..'6' (0 = Sunday): { slot: text } }. */
export type MealDays = Record<string, Partial<Record<MealSlot, string>>>;

export interface FamilyMember {
  id: string; // "m_xxx"
  name: string;
  color: string; // '#rrggbb'
  avatar: string; // emoji
  /** profile photo id (POST /api/admin/family/photos; GET /media/avatars/<id>), shown instead of the emoji */
  photo?: string | null;
  /** only kids earn stars and redeem rewards */
  kid: boolean;
  /** calendar source id of this person (their events get the avatar on the Familia layout) */
  calendarId: string | null;
  /** the reward this kid saves for (#53): a FamilyReward id, stored only when set; cleared once it is redeemed */
  goal?: string;
}

export interface FamilyChore {
  id: string; // "h_xxx"
  memberId: string;
  title: string;
  emoji: string;
  /** 0 = Sunday … 6; [] = every day */
  days: number[];
  slot: ChoreSlot;
  /** stars, 0..20 */
  points: number;
  enabled: boolean;
  /**
   * Chores (#53), absent for a routine: 'solo' one person's (memberId), 'turns' the people of memberIds in turn
   * (memberId starts), 'grabs' any of them, the first to do it gets the stars. A chore has no time of day (slot 'any').
   */
  kind?: 'solo' | 'turns' | 'grabs';
  /** turn order, or who may grab it (turns and grabs) */
  memberIds?: string[];
  /**
   * chores only, absent = 'days': once on each of its days (late until the next one when nobody did it); 'done' again
   * after it is done (`again` minutes later, or `ready: 'parent'` when a parent says so); 'once' on `date`
   */
  repeat?: 'days' | 'done' | 'once';
  /** minutes, 0..10080 (repeat 'done') */
  again?: number;
  ready?: 'parent';
  /** YYYY-MM-DD (repeat 'once') */
  date?: string;
  /** HH:MM: late after this time on its day (repeat 'days' and 'once') */
  due?: string;
  /** YYYY-MM-DD, the day it was added (repeat 'days'): never late from before */
  from?: string;
}

export interface FamilyReward {
  id: string; // "w_xxx"
  title: string;
  emoji: string;
  /** stars, 1..500 */
  cost: number;
}

export interface MealsConfig {
  enabled: boolean;
  /** ordered subset of breakfast, lunch, snack, dinner */
  slots: MealSlot[];
  /** a week without its own plan shows the template */
  useTemplate: boolean;
  template: MealDays;
  /** ISO week ('2026-W42') → its plan; the newest 26 are kept */
  weeks: Record<string, MealDays>;
  /** Meals from Mealie (server/mealie.js): per date and meal they replace the plan above. Absent = no Mealie. The
   *  API token is a secret (PUT /api/admin/mealie/token), never in the config. */
  mealie?: MealieConfig;
}

export interface MealieConfig {
  /** http(s) address of the Mealie server, without a trailing slash ('' = not set) */
  url: string;
  /** false = the dinner's photo is not shown (absent = shown) */
  photo?: false;
}

/** Pocket money (#82, server/core/moneyCore.js). Every amount is in whole hundredths of `currency` (250 = 2.50). */
export interface FamilyMoneyConfig {
  enabled: boolean;
  /** ISO 4217, 'EUR' */
  currency: string;
  /** per kid; `day`: 0..6 (0 = Sunday) for a week, 1..31 for a month (a shorter month: its last day) */
  allowances: Record<string, { amount: number; every: 'week' | 'month'; day: number }>;
  /** `stars` are worth `amount`; absent = stars are not turned into money */
  rate?: { stars: number; amount: number };
  /** the family page shows the balances. Stored only when on */
  onFamilyPage?: true;
}

export interface FamilyMoneyEntry {
  id: string;
  memberId: string;
  kind: 'allowance' | 'stars' | 'add' | 'payout';
  /** below zero: taken or paid out */
  amount: number;
  /** kind 'stars' */
  stars?: number;
  note: string;
  by: 'admin' | 'phone' | 'auto';
  at: string;
  /** the day an allowance is for */
  date?: string;
}

/** A kid asks to turn stars into money; gone after 7 days. */
export interface FamilyMoneyRequest {
  id: string;
  memberId: string;
  stars: number;
  via: 'member' | 'phone';
  name?: string;
  at: string;
}

/** A kid's money on a screen or a phone. */
export interface FamilyMoneyView {
  /** may be below zero: an advance */
  balance: number;
  next?: { date: string; amount: number };
  /** newest first */
  last: (Pick<FamilyMoneyEntry, 'id' | 'kind' | 'amount' | 'stars' | 'at' | 'date'> & { note?: string })[];
}

/** MemberState.money */
export interface MemberMoney extends FamilyMoneyView {
  memberId: string;
  currency: string;
  /** stars can be turned into money, with a grown-up's approval */
  rate?: { stars: number; amount: number };
  asked?: { id: string; stars: number; at: string };
}

/** Global `family` block (StoredConfig.family). */
export interface FamilyConfig {
  enabled: boolean;
  members: FamilyMember[];
  chores: FamilyChore[];
  rewards: FamilyReward[];
  showPoints: boolean;
  allowRedeemFromPhone: boolean;
  /** a kid may redeem a reward on a touch screen, with a confirmation (#53). Stored only when on. Since 0.57 */
  allowRedeemOnScreen?: boolean;
  /**
   * false: kids cannot ask for a reward from a phone (#53). Absent = they can: a request takes no stars, a grown-up
   * approves it in the admin (or on the family page when it may redeem). Stored only when off.
   */
  allowRewardRequests?: false;
  /** what privacy mode does on the TV */
  privacy: 'initials' | 'hide';
  meals: MealsConfig;
  /** Turnos (server/core/shiftsCore.js); absent = nobody has shifts */
  shifts?: FamilyShifts;
  /** Horario del cole (server/core/timetableCore.js); absent = none */
  timetable?: FamilyTimetable;
  /** Pocket money (#82); absent = never set up */
  money?: FamilyMoneyConfig;
}

// ---- Turnos, Horario del cole, Basura, Nota (server/core/houseCore.js) ----

/** A kind of shift: its hours are both 'HH:MM' or both '' (a day of holiday). An end at or before the start is the next day's. */
export interface ShiftType {
  id: string;
  name: string;
  /** up to three characters; '' = the first letter of the name */
  code: string;
  color: string;
  from: string;
  to: string;
}
/** A person's shifts: `pattern` repeats from `start` (a type id or null = off per day); `days` are the days that differ. */
export interface FamilyShiftPerson {
  memberId: string;
  start: string;
  pattern: (string | null)[];
  days: Record<string, string | null>;
}
export interface FamilyShifts {
  types: ShiftType[];
  people: FamilyShiftPerson[];
  /** in the calendars: a mark on each day of the month and week grids, or as events; absent = not shown */
  calendar?: 'strip' | 'events';
}
export interface SchoolSubject {
  id: string;
  name: string;
  emoji: string;
  color: string;
  /** what to bring on the days it is on */
  bring: string;
}
export interface SchoolLesson {
  /** subject id */
  s: string;
  from: string;
  to: string;
  /** what to bring this day, instead of the subject's */
  bring?: string;
}
export interface FamilyTimetable {
  subjects: SchoolSubject[];
  /** days: '0' (Sunday) to '6' */
  kids: { memberId: string; days: Record<string, SchoolLesson[]> }[];
  /** days without school: date ranges, and the events of these calendars (only those with one of `words`, when any) */
  holidays?: { ranges: { from: string; to: string; name: string }[]; sourceIds: string[]; words: string[] };
  /** from when "tomorrow, bring" shows ('HH:MM', absent = 17:00) */
  bringAt?: string;
}
/** Which days a bin goes out: days of the week every `every` weeks from the week of `from`, or the events of calendars. */
export type BinRule = { type: 'days'; days: number[]; every: number; from?: string } | { type: 'events'; sourceIds: string[]; words: string[] };
export interface BinItem {
  id: string;
  name: string;
  color: string;
  /** an emoji on it, or '' */
  icon: string;
  rule: BinRule;
}
/** config.bins (server/core/binsCore.js). when 'eve': the days are the collection's, they go out the evening before. */
export interface BinsConfig {
  when: 'eve' | 'day';
  items: BinItem[];
  /** an announcement when they go out; screenIds [] = every screen */
  remind?: { on: boolean; at: string; sound: boolean; screenIds: string[] };
}
/** One line of a drawing: colour and thickness by index (notesCore NOTE_COLORS, NOTE_WIDTHS), points packed (packPoints). */
export interface NoteStroke {
  id: string;
  c: number;
  w: number;
  d: string;
}
/** A note as a screen gets it: w × h is the sheet its lines are on (0 without a drawing). */
export interface DisplayNote {
  text: string;
  w: number;
  h: number;
  strokes: NoteStroke[];
  rev: number;
}
export interface AdminNote extends DisplayNote {
  id: string;
  name: string;
  at: string;
}
/** A guest wifi card's code: packed (server/core/qr.js), or why there is none. */
export interface WifiCardData {
  qr?: string;
  /** only when the card shows it in text */
  password?: string;
  /** ('server': put there by a display that started without it, which keeps no code; web/display/offline/answers.ts) */
  off?: 'ssid' | 'password' | 'guests' | 'untrusted' | 'server';
  /** the admin's preview: the network it is for (wifiCore wifiOf) */
  of?: string;
}
/** GET /api/display/house: only the parts the cards on screen need. */
export interface HouseResponse {
  today: string;
  /** by card id */
  wifi?: Record<string, WifiCardData>;
  bins?: { when: 'eve' | 'day'; items: Pick<BinItem, 'id' | 'name' | 'color' | 'icon'>[]; dates: { date: string; ids: string[] }[] };
  /** by note id */
  notes?: Record<string, DisplayNote>;
  /** a finger may write on the notes here */
  draw?: boolean;
  /** each person's type id a day from `from` ('' = off) */
  shifts?: { types: ShiftType[]; from: string; people: { id: string; days: string[] }[] };
  timetable?: { subjects: SchoolSubject[]; kids: { id: string; days: Record<string, SchoolLesson[]> }[]; off: Record<string, string>; bringAt: string };
}
/** GET and PUT /api/admin/wifi: the networks with a password saved (never the password). */
export interface WifiSavedResponse {
  saved: string[];
}
/** POST /api/display/note, and its answer. */
export type DrawRequest = { note: string } & ({ do: 'add'; c: number; w: number; d: string; sheet: [number, number] } | { do: 'undo'; id?: string } | { do: 'clear' });
export interface DrawResponse {
  ok: true;
  note: DisplayNote;
  id?: string;
}

/** Per-screen part (ScreenProfile.family). */
export interface ScreenFamilyConfig {
  /** null = every member */
  memberIds: string[] | null;
  /** check routines off by touching this screen */
  touch: boolean;
  /** QR card of the family page on the kids layouts */
  showQr: boolean;
  /** false: no up for grabs chores on this screen (#53); absent = shown */
  grabs?: false;
}

/** `family` of GET /api/display/config. */
export interface DisplayFamilyBlock {
  enabled: boolean;
  mealsEnabled: boolean;
  showPoints: boolean;
  touch: boolean;
  qrUrl: string | null;
  privacy: 'initials' | 'hide';
}

export interface FamilyCompletionRow {
  date: string;
  choreId: string;
  memberId: string;
  title: string;
  emoji: string;
  points: number;
  by: 'phone' | 'display' | 'admin';
  at: string;
  /** a parent skipped it (#53): no stars, not counted */
  skip?: boolean;
}

export interface FamilyRedemption {
  id: string;
  rewardId: string;
  memberId: string;
  title: string;
  emoji: string;
  cost: number;
  /** who redeemed it, or who approved the request */
  by: 'phone' | 'display' | 'admin';
  at: string;
  /** asked for from a phone and approved (#53): 'member' the kid's own page (name: that person), 'phone' the family page */
  asked?: { via: 'member' | 'phone'; at: string; name?: string };
}

/** A reward a kid asked for from a phone, waiting for a grown-up (#53). Gone after 7 days. */
export interface FamilyRewardRequest {
  id: string;
  memberId: string;
  rewardId: string;
  /** 'member' the kid's own page (name: the person of that page), 'phone' the family page */
  via: 'member' | 'phone';
  name?: string;
  at: string;
}

/** The reward a kid saves for (#53) as screens and phones see it. */
export interface FamilyGoalView {
  id: string;
  title: string;
  emoji: string;
  cost: number;
  /** stars still missing (0: enough) */
  missing: number;
}

export interface FamilyAdjustment {
  id: string;
  memberId: string;
  delta: number;
  note: string;
  at: string;
}

/** GET /api/admin/family */
export interface FamilyAdminState {
  today: string;
  rev: number;
  points: Record<string, number>;
  progress: Record<string, { done: number; total: number }>;
  /** last 14 days, newest first */
  completions: FamilyCompletionRow[];
  /** newest first */
  redemptions: FamilyRedemption[];
  adjustments: FamilyAdjustment[];
  /** rewards asked for from a phone, waiting for a grown-up (#53), oldest first */
  requests?: FamilyRewardRequest[];
  /**
   * Where each chore stands today (#53), only the ones on today's lists, and only when there are some: `open` to be
   * done, else done (or skipped) today; `turn` whose it is (who did it), `next` whose turn comes after (turns).
   */
  chores?: Record<string, FamilyChoreToday>;
  /** pocket money (#82), only while it is on; entries newest first */
  money?: {
    balances: Record<string, number>;
    entries: FamilyMoneyEntry[];
    requests: FamilyMoneyRequest[];
    next: Record<string, { date: string; amount: number }>;
  };
  link: { exists: boolean; path: string | null; createdAt: string | null };
  lanAddresses?: string[];
  publicUrl?: string | null;
}

/**
 * What a person of the household may do from their own phone dashboard (/my). messageScreens and nightScreens [] =
 * every screen.
 */
export interface FamilyAccessPerms {
  message: boolean;
  messageScreens: string[];
  privacy: boolean;
  night: boolean;
  nightScreens: string[];
  /** adds to the original to-do list, without seeing it */
  todo: boolean;
  /** sees and changes every own list */
  lists: boolean;
  events: boolean;
}

/** A phone authorised for a person (opened the private link, or typed a code shown on a screen). */
export interface FamilyAccessDevice {
  id: string;
  name: string;
  via: 'link' | 'code';
  createdAt: string;
  lastSeenAt: string | null;
}

/** One person with their own dashboard, as the admin sees it (no token, no hash). */
export interface FamilyAccessPerson {
  id: string;
  name: string;
  /** a Familia member this person is (avatar and colour on the phone), or null */
  memberId: string | null;
  perms: FamilyAccessPerms;
  createdAt: string;
  lastUsedAt: string | null;
  /** the private link: only whether there is one; its address is shown once, when it is made */
  link: { exists: boolean; createdAt: string | null };
  devices: FamilyAccessDevice[];
  /** a code on a screen right now */
  code: { screenId: string; expiresAt: string } | null;
}

/** GET /api/admin/family-access */
export interface FamilyAccessListResponse {
  people: FamilyAccessPerson[];
  max: number;
  lanAddresses?: string[];
  publicUrl?: string | null;
}

/** POST /api/admin/family-access, POST /api/admin/family-access/:id/link: the link path is in this answer only. */
export interface FamilyAccessLinkResponse {
  person: FamilyAccessPerson;
  link: { path: string };
}

export interface FamilyAccessPersonRequest {
  name?: string;
  memberId?: string | null;
  perms?: Partial<FamilyAccessPerms>;
}

/** POST /api/admin/family-access/:id/code { screenId } */
export interface FamilyAccessCodeResponse {
  code: string;
  expiresAt: string;
  screenId: string;
  /** displays of that screen that got it now */
  delivered: number;
}

/** Live event / poll command `access-code`: a code for the phone, drawn on the screen for two minutes. */
export interface AccessCodePayload {
  /** this showing of the code, so a later { clear: true, id } takes down only this one ('' from older servers) */
  id: string;
  /** '' once the code was used, replaced or withdrawn */
  code: string;
  name: string;
  expiresAt: string;
  /** where the phone opens its dashboard (the QR code adds the code in the fragment); '' = unknown */
  url: string;
}

/** GET /api/member/state (header X-Member-Token): the person's dashboard. Nothing secret. */
export interface MemberState {
  name: string;
  lang: Lang;
  avatar: string;
  color: string;
  can: { message: boolean; privacy: boolean; night: boolean; todo: boolean; lists: boolean; events: boolean };
  /** the screens a message may go to (messages on) */
  screens: { id: string; name: string }[];
  /** the screens night, day or auto may switch (night mode on) */
  nightScreens: { id: string; name: string }[];
  /** screens private now, out of all of them (privacy allowed), else null */
  privacy: { on: number; total: number } | null;
  /** lists of other apps that take new to-dos, besides Marco's own, for who may add and see the lists (absent: none) */
  todoLists?: { id: string; name: string }[];
  /** the local calendar is on (events are shown) */
  calendarOn: boolean;
  /** where a new event may go (B1), Marco's own first ('local'); older servers: absent (= Marco's own) */
  calendars?: { id: string; name: string; color: string; emoji: string }[];
  /** whose a new event may be, and the member this person is linked to */
  members?: { id: string; name: string; avatar: string; color: string }[];
  memberId?: string | null;
  /** who reads a photo or a PDF for its events (events allowed; absent on older servers: no import there) */
  reader?: DocumentReader;
  /** seconds a message may stay on the screens */
  durations: number[];
  /** a person linked to a kid, with the family and its stars on (#53): their stars, goal and requests */
  stars?: MemberStars;
  /** a person linked to a kid, with pocket money on (#82) */
  money?: MemberMoney;
}

/** MemberState.stars (#53). */
export interface MemberStars {
  memberId: string;
  points: number;
  /** the reward they save for, or null */
  goal: string | null;
  rewards: { id: string; title: string; emoji: string; cost: number }[];
  /** their requests waiting for a grown-up */
  asked: { id: string; rewardId: string; at: string }[];
  /** asking for a reward is on (family.allowRewardRequests) */
  canAsk: boolean;
}

/** POST /api/member/redeem { link, token? } and POST /api/member/pair { code } */
export interface MemberAuthResponse {
  token: string;
  state: MemberState;
}

export interface FamilyMemberView {
  id: string;
  name: string;
  initials?: string;
  color: string;
  avatar: string;
  /** address of the profile photo (/media/avatars/<id>) or null: the emoji. Null on a private screen. */
  photo?: string | null;
  kid: boolean;
  /** TV only: this person's calendar source (FamilyMember.calendarId) */
  calendarId?: string | null;
  points: number | null;
  done: number;
  total: number;
  /** the reward this kid saves for (#53), only with stars shown */
  goal?: FamilyGoalView;
}

export interface FamilyChoreToday {
  open: boolean;
  turn: string;
  next: string;
  late?: boolean;
  skip?: boolean;
  readyAt?: string;
  waiting?: boolean;
}

export interface FamilyChoreView {
  id: string;
  memberId: string;
  title: string;
  emoji: string;
  slot: ChoreSlot;
  points: number;
  done: boolean;
  /**
   * a chore, not a routine (#53): listed apart, without a time of day. A turn: memberId is whose turn it is (who did
   * it, once done), `next` whose turn comes after.
   */
  kind?: 'solo' | 'turns';
  next?: string;
  /** from an earlier day */
  late?: boolean;
  /** HH:MM: late after this time today */
  due?: string;
  /** done, and back at this time (ISO) */
  readyAt?: string;
  /** done, and back when a parent says so */
  waiting?: boolean;
  /** skipped today by a parent (#53): only in FamilyDisplayState.skipped */
  skip?: boolean;
}

/** An up for grabs chore (#53): optional, the first of `memberIds` to do it gets the stars. */
export interface FamilyGrabView {
  id: string;
  title: string;
  emoji: string;
  slot: ChoreSlot;
  points: number;
  memberIds: string[];
  done: boolean;
  doneBy: string | null;
  readyAt?: string;
  waiting?: boolean;
}

/** GET /api/display/family */
export interface FamilyDisplayState {
  today: string;
  slotNow: Exclude<ChoreSlot, 'any'>;
  rev: number;
  private: boolean;
  hidden: boolean;
  showPoints: boolean;
  touch: boolean;
  qrUrl?: string | null;
  members: FamilyMemberView[];
  chores: FamilyChoreView[];
  /** only when there are some */
  grabs?: FamilyGrabView[];
  /** the routines and chores a parent skipped today (#53), for the screen's "Skipped" filter; absent when none */
  skipped?: FamilyChoreView[];
  /** the first time a chore comes back (ISO): the screen asks for its data again then */
  refreshAt?: string;
  /** `photo`: address of the day's dinner photo (a Mealie recipe, /media/mealie/<id>?v=…), only when there is one */
  meals: { slots: MealSlot[]; days: { date: string; dow: number; meals: Partial<Record<MealSlot, string>>; photo?: string }[];
    /** this screen may change them (screen.touchMore.meals), all but those Mealie decides (`fixed`: "YYYY-MM-DD|slot") */
    edit?: boolean; fixed?: string[] } | null;
  /** `goal`: it is the kid's goal (#53), not the cheapest one they cannot afford yet */
  nextReward?: Record<string, { title: string; emoji: string; cost: number; missing: number; goal?: boolean }>;
  /** every reward (#53): only with stars shown and some rewards */
  rewards?: { id: string; title: string; emoji: string; cost: number }[];
  /** a kid may redeem a reward here (family.allowRedeemOnScreen, touch on, not private) */
  redeem?: boolean;
  /** rewards asked for from a phone and waiting for a grown-up (#53), of the kids shown; absent when none */
  asked?: { memberId: string; rewardId: string }[];
  /** pocket money (#82) of the kids shown; absent when off or while the screen is private */
  money?: { currency: string; kids: Record<string, FamilyMoneyView> };
  generatedAt: string | null;
}

/** GET /api/family/state (the family page on a phone). */
export interface FamilyPhoneState {
  /** the page shows own lists too (config.todo.familyLists): GET /api/family/lists */
  lists?: boolean;
  today: string;
  slotNow: Exclude<ChoreSlot, 'any'>;
  lang: Lang;
  rev: number;
  showPoints: boolean;
  allowRedeem: boolean;
  /** a kid may ask for a reward (#53) */
  allowRequests: boolean;
  /** this page may approve or decline requests (only when it may redeem, allowRedeemFromPhone) */
  canApprove: boolean;
  members: FamilyMemberView[];
  chores: FamilyChoreView[];
  /** only when there are some */
  grabs?: FamilyGrabView[];
  refreshAt?: string;
  rewards: { id: string; title: string; emoji: string; cost: number }[];
  /** rewards asked for and waiting for a grown-up (#53), oldest first */
  requests: FamilyRewardRequest[];
  meals: { slots: MealSlot[]; today: Partial<Record<MealSlot, string>> } | null;
  /** pocket money (#82), only when family.money.onFamilyPage */
  money?: { currency: string; kids: Record<string, FamilyMoneyView> };
}

/** CalEvent from GET /api/events */
export interface CalEvent {
  id: string;
  sourceId: string;
  title: string;
  /** ISO with offset, or YYYY-MM-DD for allDay */
  start: string;
  /** exclusive end; ISO with offset, or YYYY-MM-DD for allDay */
  end: string;
  allDay: boolean;
  location?: string | null;
  color: string;
  emoji?: string | null;
  kind: SourceKind;
  multiDay: boolean;
  /** notes (#51), plain text up to 1000 characters; only sent to a screen with touch on that is not private now */
  description?: string | null;
  /** F2: birthdays with a known birth year (and birthdays.showAge) → age turned on that day. Display: "🎂 María (34)" */
  age?: number | null;
  /** privacy mode: a "Busy" block (title already in the screen's language, no location, emoji or description) */
  busy?: boolean;
  /** whose it is (B1), when the event says so: a family member and the calendar they are linked to */
  who?: { id: string; name: string; avatar: string; color: string; calendarId?: string };
  /** this screen may change and delete it (screen.touchEdit): 'series' = it repeats, so the screen asks "only this one
   *  or all". Never sent to other screens. */
  edit?: 'single' | 'series';
}

/** What a person types for an event (server/core/eventDraft.js). Dates and times are the household's. */
export interface EventDraft {
  title: string;
  allDay: boolean;
  date: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD, inclusive
  startTime: string; // 'HH:MM', '' when all day
  endTime: string;
  /** 'custom': a rule another app made that Marco cannot write; it stays as it is */
  repeat: EventDraftRepeat;
  memberId: string | null;
}
export type EventDraftRepeat = LocalEvent['repeat'] | { freq: 'custom' };

/** A provider that reads documents (server/core/eventImportCore.js AI_PROVIDERS). */
export type AiProviderId = 'openai' | 'gemini' | 'anthropic' | 'mistral' | 'openrouter' | 'ollama' | 'lmstudio' | 'custom';
/** StoredConfig.ai: the provider, its model, and its address when the owner writes it (a program at home, 'custom'). */
export interface AiConfig {
  provider: AiProviderId;
  model: string;
  url?: string;
}
/** What a page says before it sends a document: who reads it and whether it leaves the house. */
export interface DocumentReader {
  /** a provider is set up (without one, only texts, read by Marco's own date reader) */
  ready: boolean;
  name: string;
  /** where it goes, '' when it stays at home */
  host: string;
  leaves: boolean;
  /**
   * The page reads texts itself (`local`) and sends only what it found: Marco Cloud, where the server is not at home. The
   * household's language, time zone and order of the dates. Self-hosted servers leave it out and read the text.
   */
  own?: { lang: Lang; tz: string; monthFirst: boolean };
}
/** What a page that reads a text itself sends of each event, to know which ones a calendar already has. */
export interface EventImportFound {
  title: string;
  date: string;
  startTime: string;
}
/** POST …/read: a text or pictures; or `found`, only for a server that says `own`. */
export interface EventImportRequest {
  text?: string;
  images?: string[];
  local?: boolean;
  found?: EventImportFound[];
}
/** An event found in a document, for review. */
export interface ImportedEvent extends EventDraft {
  location: string;
  notes: string;
  /** the words of the document it comes from */
  quote: string;
  /** a calendar already has it */
  dup?: boolean;
}
/** POST …/read */
export interface EventImportResult {
  events: ImportedEvent[];
  /** 'local' (Marco's own date reader) or the provider's name */
  with: string;
  /** entries of the answer that were no events */
  dropped: number;
  /** the answer to `found`: the positions of the ones a calendar already has (`events` is empty) */
  dup?: number[];
}
/** POST …/save: one result per event sent, in order */
export interface EventImportSaved {
  ok: true;
  results: ({ ok: true } | { error: EventWriteError })[];
}
export interface AiKeyStatus {
  set: boolean;
  hint: string;
  /** the saved key is of another provider or address */
  otherUrl: boolean;
}
/** GET /api/admin/event-import */
export interface EventImportState {
  info: DocumentReader;
  key: AiKeyStatus;
  calendars: DisplayCalendarEdit['calendars'];
  members: { id: string; name: string; avatar: string; color: string }[];
}
/** POST /api/admin/event-import/test */
export interface AiTestResult {
  ok: boolean;
  /** it can read pictures */
  vision?: boolean;
  name?: string;
  error?: string;
  /** the models a program at home has, when the one asked for is not there */
  models?: string[];
}

/** DisplayConfig.calendarEdit (B1): only on a screen that may add and change events now. */
export interface DisplayCalendarEdit {
  /** the calendars a new event may go to, Marco's own first ('local') */
  calendars: { id: string; name: string; color: string; emoji: string }[];
  members: { id: string; name: string; avatar: string; color: string; /** their own calendar, when it is one of `calendars` */ calendarId?: string }[];
}

/** GET /api/display/calendar/event: an event to change. */
export interface DisplayEventDetail {
  sourceId: string;
  /** this day only */
  one: EventDraft;
  /** the whole series (null: it does not repeat) */
  all: EventDraft | null;
  /** its version, sent back with the change: a change made elsewhere meanwhile is never written over */
  v: string;
}

/** Why a calendar change was not saved (server/calendarWrite.js; the display and the phone say it in words). */
export type EventWriteError =
  | 'title_required' | 'title_too_long' | 'bad_date' | 'bad_time' | 'bad_repeat' | 'text_too_long' | 'invalid'
  | 'not_allowed' | 'not_found' | 'conflict' | 'read_only' | 'no_permission' | 'reconnect' | 'offline' | 'rate_limited'
  | 'events_full' | 'calendar_off';

export interface EventsResponse {
  generatedAt: string;
  hash: string;
  events: CalEvent[];
  errors: { sourceId: string; message: string }[];
  /** marks of the family's shifts by day (family.shifts.calendar 'strip'): code, colour, the person's colour, "Ana, Mañana" */
  strips?: Record<string, { t: string; c: string; m: string; n: string }[]>;
}

export interface WeatherCurrent {
  temp: number;
  feelsLike: number | null;
  humidity: number | null;
  windKmh: number | null;
  windDir: number | null; // degrees
  windDirLabel: string;
  /** km/h, when the source has gusts */
  gustKmh?: number | null;
  code: number; // WMO
  isDay: boolean;
  description: string;
  pressure?: number | null;
  uv?: number | null;
}

export interface WeatherToday {
  sunrise: string | null;
  sunset: string | null;
  min: number;
  max: number;
  precipChance: number | null;
}

export interface WeatherDaily {
  date: string; // YYYY-MM-DD
  code: number;
  min: number;
  max: number;
  precipChance: number | null;
  windKmh: number | null;
  /** its hours every 3 hours (local time; today's from the current one), when the source has them; since 0.55 */
  hours?: WeatherHourly[];
}

export interface WeatherHourly {
  time: string;
  temp: number;
  code: number;
  precipChance: number | null;
  isDay: boolean;
}

/**
 * The wind hour by hour from the current hour (the Viento card), up to 72 hours: parallel lists, one entry an hour from
 * `from`. `kmh` and `gust` in km/h, `dir` the degrees the wind comes from; `dirs` the eight compass names (N, NE ... NW)
 * in the screen's language. A value the source does not have is null.
 */
export interface WeatherWind {
  from: string;
  kmh: (number | null)[];
  gust: (number | null)[];
  dir: (number | null)[];
  dirs: string[];
}

/** Where the weather comes from: the display shows `name` (and `modelName`) small, as the licences ask. */
export interface WeatherSource {
  provider: Exclude<WeatherProvider, 'homeassistant'>;
  name: string;
  model: OpenMeteoModel | null;
  modelName: string | null;
  url: string;
  /** e.g. 'CC BY 4.0'; empty when the provider names none */
  licence: string;
  licenceUrl: string;
  /** another source on top (current conditions from Home Assistant) */
  also?: string;
}

/**
 * Fields a source does not have are null (MET Norway has no precipitation probability outside the Nordics,
 * some Open-Meteo models have no UV index): the display leaves them out.
 */
export interface WeatherResponse {
  updatedAt: string;
  locationName: string;
  current: WeatherCurrent;
  today: WeatherToday;
  daily: WeatherDaily[];
  hourly: WeatherHourly[];
  /** null or missing: the source gives no wind for its hours */
  wind?: WeatherWind | null;
  indoor: { temp: number | null; humidity: number | null } | null;
  /** since 0.5; missing from older servers (then it is Open-Meteo) */
  source?: WeatherSource;
  /** the place this answer is for (weatherPlaces.js placeKey); since 0.17 */
  placeKey?: string;
  /**
   * The other places the screen shows (its weather cards with a place of their own, its cities cards), by placeKey.
   * A place whose source failed is left out. Since 0.17.
   */
  places?: Record<string, WeatherResponse>;
  /** the household's weather warnings (missing: off, or no source for its place) */
  warnings?: WeatherWarnings;
  /** air quality and pollen of this place, where the screen shows them (null: not known now) */
  air?: AirData | null;
}

/** POST /api/admin/weather/preview: at most 8 places and the language of the answer. */
export interface WeatherPreviewRequest {
  places: WeatherPlace[];
  lang: Lang;
  /** with the air quality of the places too */
  air?: boolean;
}

/** POST /api/admin/weather/preview: the weather of unsaved places (the admin preview), by placeKey. */
export interface WeatherPreviewResponse {
  places: Record<string, WeatherResponse>;
}

/** GET /api/admin/weather/key: the key itself is never sent back. */
export interface WeatherKeyStatus {
  set: boolean;
  /** last 4 characters of the stored key, to recognise it */
  hint: string;
  /** PUT only: the provider accepted the key on a test call (false when that could not be tried) */
  checked?: boolean;
}

/** GET/PUT /api/admin/commute/key: the Google Maps key in use. */
export interface CommuteKeyStatus extends WeatherKeyStatus {
  /** nothing is saved here and the key in use comes from GOOGLE_MAPS_API_KEY (removing it means changing the environment) */
  fromEnv?: boolean;
}

export interface NewsItem {
  id: string;
  title: string;
  summary: string;
  source: string;
  date: string;
  image?: string;
}

export interface NewsResponse {
  updatedAt: string;
  items: NewsItem[];
}

export interface Photo {
  url: string;
  author?: string;
  title?: string;
  source: 'stock' | 'gallery' | 'immich' | 'folder';
  /** gallery file name (gallery photos only) */
  file?: string;
  /** Immich asset id, or the id of a photo of a folder (those two only) */
  id?: string;
  /** Gallery and Immich: local day taken (YYYY-MM-DD); Immich: place ("City, Country"). For the caption. */
  takenAt?: string;
  place?: string;
  /** Focal point (0..1 of width / height, from the top-left) the cover crop is kept around. Gallery and folders. */
  focusX?: number;
  focusY?: number;
  /**
   * Gallery and Immich, once the server measured the photo (server/core/photoTone.js; all three or none): how bright
   * and busy its bottom half (tone, the display's --tone-bottom) and its top 40 % (toneTop, --tone-top) are, 0 = dark
   * and calm, 1 = bright and busy, and its main colour weighted by saturation (rgb, 0..255 each).
   */
  tone?: number;
  toneTop?: number;
  rgb?: [number, number, number];
  /** a Live Photo or a video, only where they were asked for */
  clip?: PhotoClip;
}

export interface PhotosResponse {
  photos: Photo[];
  /** Signature of the special background rule that holds on the screen ('' or absent = none). It changes when another
   *  rule takes over or the rule is edited, so the display replaces the photo on screen at once. Never the rule itself. */
  rule?: string;
  /** Seconds between photos while the rule's own photos show and it sets its own pace (#45); absent = as configured. */
  intervalSec?: number;
}

/** Feature flags in GET /api/health. A self-hosted server turns them all on except googleCalendar and googleLogin
 *  (on when Google credentials are set), accountMenu and microsoftCalendar. No `features` field at all (older servers) means every
 *  feature is on except accountMenu; a missing key counts as off only when `edition` is not 'self-hosted'. */
export interface Features {
  homeassistant: boolean;
  news: boolean;
  customCss: boolean;
  /** The HTML overlay of a screen (screen.overlay). */
  htmlOverlay: boolean;
  gallery: boolean;
  schedules: boolean;
  announcements: boolean;
  displayCommands: boolean;
  openDisplayAccess: boolean;
  insecureTls: boolean;
  googleCalendar: boolean;
  googleLogin: boolean;
  passwordLogin: boolean;
  apiTokens: boolean;
  webhooks: boolean;
  backups: boolean;
  importExport: boolean;
  includeSecrets: boolean;
  activity: boolean;
  setupWizard: boolean;
  status: boolean;
  accountMenu: boolean;
  /** Outlook.com, Hotmail and Microsoft 365 calendars (read only, Microsoft Graph). Off unless the server says so. */
  microsoftCalendar: boolean;
  /** Update banner, settings and the update button (self-hosted only; absent on older servers = off). */
  updates: boolean;
  /** Help and feedback form that reaches the people who run the server (Marco Cloud only; absent = off). */
  feedback: boolean;
  /** Privacy mode per screen (/api/admin/privacy, /api/hooks/privacy). Absent = off. */
  privacy: boolean;
  /** Doorbell ring overlay, POST /api/hooks/doorbell and the admin card (absent = off). */
  doorbell: boolean;
  /** Doorbell frames are a live camera picture proxied from Home Assistant (self-hosted). Off: the frame URL returns
   *  the latest uploaded snapshot (absent = off). */
  doorbellLive: boolean;
  /** Carousels: several screens in a loop on one TV (StoredConfig.carousels; absent = off). */
  carousels: boolean;
  /** Immich albums as a background source, proxied by this server (self-hosted; absent = off). */
  immich: boolean;
  /** Familia: members, routines with stars, rewards, meals, the kids layouts and the family page (absent = off). */
  family: boolean;
  /** Widgets: images the owner places on screens (config.widgets, the 'widget' layout; absent = off). */
  widgets: boolean;
  /** Web page widgets (a sandboxed iframe on the TV). Self-hosted only; absent = off. */
  webWidgets: boolean;
  /** Electricity price widgets (type 'prices': GET /api/display/prices, POST /api/admin/test/prices); absent = off. */
  priceWidgets: boolean;
  /** Profile photos of the family members (POST /api/admin/family/photos and where the photos are served); absent = off. */
  familyPhotos: boolean;
  /** Two-step sign-in with an authenticator app for the admin (/api/admin/2fa*, POST /api/auth/2fa); absent = off. */
  twoFactor: boolean;
  /** Account settings inside the admin's account page (Marco Cloud): language, password, two-step verification,
   *  Google sign-in, sessions, data export and deleting the account (/api/account/*, /api/auth/sessions*). Absent = off:
   *  the account page links out to the server's own account pages instead. */
  accountSettings: boolean;
  /** Personalizado: the screen builder (layout 'canvas'). */
  screenBuilder: boolean;
  /** POST /api/hooks/values, GET /api/display/values and the Valor card; absent = off (not self-hosted). */
  valueHooks: boolean;
  /** API tokens with scopes (ApiTokenInfo.scopes, PATCH /api/admin/tokens/:id); absent = off (not self-hosted). */
  tokenScopes: boolean;
  /** The Bolsa card can get quotes (a self-hosted server: the owner's own Finnhub key; Marco Cloud: only when the
   *  service has a key). Absent = on self-hosted, off elsewhere. */
  stockQuotes: boolean;
  /** Family access: each person's own phone dashboard (/my) with the controls the admin allows
   *  (/api/admin/family-access, /api/member/*). Absent = off. */
  familyAccess: boolean;
  /** "Sonando ahora": Spotify accounts linked with the household's own Spotify app, the Sonando ahora card and the
   *  line under the clock (/api/admin/spotify*, GET /api/display/nowplaying). Absent = off. */
  spotify: boolean;
  /** Manual "Descargar ahora" / "Descargar todos" on Admin > Estado (POST /api/admin/status/refresh). Absent = off. */
  sourceRefresh: boolean;
  /** A Personalizado photo card or the sidebar's photo may have photos of its own (canvas photoSource, GET
   *  /api/photos?for=). Absent = off. */
  photoSources: boolean;
  /** The commute widget (type 'commute'): live travel times from Google with the owner's own key (server/commute.js,
   *  GET /api/display/commute, /api/admin/commute/key, /api/admin/test/commute). Absent = off. */
  commute: boolean;
  /** The "Salir del kiosko" and "Apagar" cards of Personalizado: close the kiosk browser or power off the computer that
   *  runs the server, from a screen on that computer (GET/POST /api/display/power). Absent = off. */
  kioskPower: boolean;
  /** The week's meals from a Mealie server on the household's network (family.meals.mealie, server/mealie.js,
   *  /api/admin/mealie/*, /api/admin/test/mealie, GET /media/mealie/<recipeId>). Self-hosted; absent = off. */
  mealie: boolean;
  /** Marco Cloud: Google Tasks lists on the To-do page for this account (a second Google consent with the tasks scope,
   *  GET /api/admin/google/task-lists). Self-hosted servers leave it out: they offer the lists with googleCalendar. */
  googleTasks?: boolean;
  /** Videos: the library (/api/admin/videos, /media/videos/<name>), Immich videos, the Vídeos layout and the Vídeo card
   *  of Personalizado (GET /api/display/videos). Self-hosted only; absent = off. */
  videos: boolean;
  /** A video behind the calendar as an ambient effect (background.ambientVideo). Self-hosted only; absent = off. */
  ambientVideo: boolean;
  /** Doorbell rings and motion alerts in a window in a corner (homeassistant.doorbell.view and corner, #85). Absent = off. */
  doorbellWindow: boolean;
  /** Notes of iCal, Google and Microsoft events on touch screens (#51) and the per-calendar switch for them
   *  (calendar.sources[].notes). Absent = off: the admin hides the switch. */
  eventNotes: boolean;
  /** Marco's own cameras (#57): config.cameras, /api/admin/cameras/*, the Cámara card and the doorbell with them.
   *  Absent = off. */
  cameras: boolean;
  /** Every camera type (MJPEG, go2rtc) and home network addresses. Absent = off: snapshot cameras on public https
   *  addresses only (Marco Cloud). */
  camerasLan: boolean;
  /** CalDAV calendars (C4): /api/admin/caldav/*, source type 'caldav'. Self-hosted; absent = off. */
  caldav: boolean;
  /** Adding and changing events from touch screens (screen.touchEdit) and phones, also in the Google, Microsoft and
   *  CalDAV calendars with `write` on (/api/display/calendar/*, GET /api/admin/calendar-write). Absent = off. */
  calendarWrite: boolean;
  /** also in Google and Microsoft calendars (Marco Cloud only reads those) */
  calendarWriteAccounts: boolean;
  /** The private iCal link of Marco's own calendar (B6): /api/admin/calendar-feed, GET /ical/<key>.ics. Absent = off. */
  calendarFeed: boolean;
  /** The change history (GET /api/admin/history) and the preview before a restore. Absent = off. */
  configHistory: boolean;
  /** Several own lists, shopping lists with aisles and their own API (/api/{admin,member,family}/lists, hooks, adding from
   *  a touch screen). Absent = off: the admin edits the one original list with the rest of the config. */
  ownLists: boolean;
  /** The screen designs of marcohome.app in the editor's template picker (GET /api/admin/designs*). Absent = off. */
  designGallery: boolean;
  /** What the Home Assistant integration uses: GET /api/hooks/status, POST /api/hooks/show and their token scopes. */
  haIntegration: boolean;
  /** The server runs as a Home Assistant app: connected to Home Assistant on its own. */
  haApp: boolean;
  /** The Wifi de invitados card and its saved passwords (/api/admin/wifi). Absent = off, as for the next four. */
  guestWifi: boolean;
  /** config.bins, the Basura y reciclaje card and its reminder. */
  bins: boolean;
  /** The Nota card (/api/admin/notes, POST /api/display/note). */
  notes: boolean;
  /** family.shifts, the Turnos card and the shifts in the calendars. */
  shifts: boolean;
  /** family.timetable and the Horario del cole card. */
  timetable: boolean;
  /** Official weather warnings (config.notices.warnings, server/warnings.js) and their card. Absent = off. */
  weatherWarnings: boolean;
  /** Air quality and pollen (server/air.js): the card and the lines in the weather. Absent = off. */
  airQuality: boolean;
  /** Reminders of events on screen (config.notices.reminders, server/reminders.js). Absent = off. */
  reminders: boolean;
  /** The watch over screens and calendars (config.notices.watch, server/watch.js). Absent = off. */
  watch: boolean;
  /** Events from a photo, a PDF or a text: /api/admin/event-import*, /api/member/import/*, StoredConfig.ai. Absent = off. */
  eventImport: boolean;
  /** The Model Context Protocol server for assistants (POST /mcp) and the token scopes mcp:read and mcp:write. Absent = off. */
  mcp: boolean;
  /** Photos from a folder of the server or WebDAV, MQTT, and the e-ink image (self-hosted; absent = off). */
  photoFolders: boolean;
  mqtt: boolean;
  eink: boolean;
  /** what people do by touch besides opening things: the quick menu, moving events, meals, Undo (screen.touchMore, B9) */
  touchActions: boolean;
  /** a PIN for what the owner chooses on touch screens (/api/admin/touch-pin, B9) */
  touchPin: boolean;
  /** kitchen timers on screens, phones and through the hooks (B9) */
  timers: boolean;
}

export type FeatureName = keyof Features;

/** Plan limits in GET /api/health. Absent (self-hosted) = no limit. */
export interface Limits {
  screens?: number;
  sources?: number;
  devices?: number;
  photos?: number;
  /** bytes per photo */
  photoBytes?: number;
  /** bytes for all photos together */
  totalPhotoBytes?: number;
  newsFeeds?: number;
  apiTokens?: number;
  backups?: number;
  /** webhook commands per day */
  hookCommandsPerDay?: number;
  /** bytes of custom CSS per screen */
  customCssBytes?: number;
  /** bytes of the HTML overlay per screen (screen.overlay.html) */
  htmlOverlayBytes?: number;
  /** list caps; absent = the config validator's own caps (web/admin/caps.ts BUILTIN_LIMITS) */
  localEvents?: number;
  birthdays?: number;
  countdowns?: number;
  carousels?: number;
  widgets?: number;
  /** shortest widget refresh this server allows, in seconds (absent = every choice) */
  widgetMinRefreshSec?: number;
  /** Personalizado: items per screen, cameras and custom HTML cards per screen (absent = the validator's caps) */
  canvasItems?: number;
  canvasCameras?: number;
  canvasHtml?: number;
  /** keys of POST /api/hooks/values kept at once, and stored values per day (absent = no daily cap) */
  valueKeys?: number;
  valuePushesPerDay?: number;
}

export interface HealthResponse {
  ok: boolean;
  /** seconds since the server started; null where there is no long-running process */
  uptime: number | null;
  version: string;
  /**
   * How displays get live updates: 'sse' = /api/stream, 'poll' = GET /api/display/poll (the display falls back to a
   * config revision poll when that answers 404). Absent (old servers) = 'sse'.
   */
  live?: 'sse' | 'poll';
  /** Absent on servers older than 0.5.0. */
  edition?: 'self-hosted' | 'cloud';
  tenancy?: 'single' | 'multi';
  runtime?: 'node' | 'workers';
  /** Characters in a pairing code shown on a TV (6 when absent). */
  pairCodeLength?: number;
  features?: Partial<Features>;
  limits?: Limits;
  /** Absolute origin that serves the display pages (/d/<key>, /pair). Absent = same origin as the admin. */
  displayOrigin?: string;
  /** Absolute origin of the admin, for a display served from another origin. Absent = same origin as the display. */
  adminOrigin?: string;
  /** This server's LAN addresses; only sent to a client on the server itself (a kiosk on http://localhost). */
  lanAddresses?: string[];
}

// ---- Feedback (Marco Cloud, features.feedback) ----

export type FeedbackKind = 'problem' | 'idea' | 'other';

/** Technical details the person chose to send with a message (every field optional, all shown before sending). */
export interface FeedbackMeta {
  version?: string;
  /** admin page the form was opened from, e.g. 'calendars' */
  page?: string;
  screens?: number;
  userAgent?: string;
  lang?: string;
  timeZone?: string;
}

/** POST /api/admin/feedback */
export interface FeedbackRequest {
  kind: FeedbackKind;
  message: string;
  /** null or absent: no technical details */
  meta?: FeedbackMeta | null;
}

export interface FeedbackResponse {
  ok: true;
  id: string;
}

// ---- Updates (self-hosted, features.updates) ----

/** How the server was installed: what the admin offers to update it (server/updates.js detectInstall). */
export interface UpdateInstall {
  kind: 'release' | 'checkout' | 'docker' | 'manual';
  /** The update button works (install.sh release install with the marco-update units). */
  canApply: boolean;
  /** The `marco` command manages this install. */
  cli: boolean;
}

export interface UpdateRelease {
  version: string;
  name: string;
  /** Markdown from the CHANGELOG section of that version */
  notes: string;
  url: string | null;
  publishedAt: string | null;
}

export interface UpdateSettings {
  /** Check for a new version once a day */
  check: boolean;
  /** Install it on its own inside the window (release installs) */
  auto: boolean;
  /** HH:MM, server time zone (Date & time) */
  from: string;
  to: string;
}

export interface UpdateStatus {
  state: 'requested' | 'running' | 'done' | 'current' | 'failed';
  from: string;
  to: string;
  target: string;
  by: 'admin' | 'auto';
  at: string | null;
  rolledBack: boolean;
  /** Requested, but no update service picked it up */
  stalled: boolean;
}

/** GET /api/admin/update */
export interface UpdateInfo {
  current: string;
  latest: UpdateRelease | null;
  available: boolean;
  checkedAt: string | null;
  error: 'network' | 'http' | 'rate_limited' | 'bad_response' | null;
  /** 'env-off' = MARCO_UPDATE_CHECK=0 on the server */
  checks: 'on' | 'off' | 'env-off';
  install: UpdateInstall;
  settings: UpdateSettings;
  status: UpdateStatus | null;
  /** Last lines of the installer's output for the last update */
  log: string[];
}

/** SSE /api/stream?screen=&client= event payloads (docs/ARCHITECTURE.md) */
export type StreamEvent =
  | ({ type: 'hello' } & StreamHello)
  | { type: 'config'; revision: number }
  | { type: 'reload' }
  | { type: 'events'; hash: string }
  | ({ type: 'announce' } & Announcement)
  | { type: 'announce-clear'; id: string | null }
  | ({ type: 'identify' } & IdentifyPayload)
  | { type: 'night'; mode: NightCommand }
  /** screen care's "Try now": a refresh sweep of `seconds` right away */
  | { type: 'sweep'; seconds?: number }
  | { type: 'privacy'; active: boolean; screenId?: string }
  | ({ type: 'doorbell' } & DoorbellRing)
  | { type: 'doorbell-end'; id: string }
  | { type: 'family'; rev: number }
  /** the tasks of the Microsoft To Do lists changed: refetch the config */
  | { type: 'todo' }
  /** a note, the guest wifi or another household card changed: fetch GET /api/display/house again */
  | { type: 'cards' }
  /** a code for a person's phone (family access), on this screen for two minutes */
  | ({ type: 'access-code' } & AccessCodePayload)
  | { type: 'access-code'; clear: true; id: string; expiresAt: string }
  | { type: 'ping'; t: number };

// ---- Admin API ----

export interface AuthUser {
  email: string;
  name: string;
  picture?: string;
  method: 'password' | 'google' | 'account' | 'ingress';
  /** Marco Cloud accounts: the account's language (emails), whether it has a password, and when it was made (epoch ms) */
  lang?: Lang;
  hasPassword?: boolean;
  createdAt?: number;
}

/** Marco Cloud: where the account pages live and which household the admin edits. */
export interface AccountInfo {
  loginUrl: string;
  accountUrl: string;
  sessionsUrl: string;
  deleteUrl: string;
  household: HouseholdInfo;
}

export interface HouseholdInfo {
  name: string;
  role: 'owner' | 'member';
}

export interface AuthMeResponse {
  user: AuthUser | null;
  googleConfigured: boolean;
  /** Sign in with Google is offered (self-hosted: off unless the server relies on it or MARCO_GOOGLE_LOGIN=1). */
  googleLoginEnabled?: boolean;
  passwordLoginEnabled: boolean;
  /** Logged in with the initial/default password: it must be changed (only accepted from the LAN until then). */
  mustChangePassword?: boolean;
  /** Fresh install: no admin password yet → the admin shows the setup wizard. */
  needsSetup?: boolean;
  /** The initial password came from ADMIN_PASSWORD (headless install): the panel offers to change it. */
  passwordFromEnv?: boolean;
  /** Only when user.method is 'account' (Marco Cloud). */
  account?: AccountInfo;
  /** Marco Cloud: the admin shows the Microsoft accounts card when it is true (Microsoft calendars on for this account). */
  microsoftConfigured?: boolean;
  /** Marco Cloud: Google Tasks lists are on for this account (the same answer as features.googleTasks). */
  googleTasks?: boolean;
  /** Two-step sign-in: the password (or Google) was right and this browser still has to send the code (POST /api/auth/2fa). */
  twoFactorPending?: boolean;
  /** Only in Home Assistant's sidebar: signed in by Home Assistant, and whether Marco has a password for its own address. */
  ingress?: boolean;
  passwordSet?: boolean;
}

/** GET /api/admin/2fa */
export interface TwoFactorStatus {
  enabled: boolean;
  /** when it was turned on (ISO time; Marco Cloud: epoch ms), or null */
  enabledAt: string | number | null;
  /** unused recovery codes */
  recoveryLeft: number;
  /** Marco Cloud (GET /api/account/two-factor): the account has a password, so changes can be confirmed with it */
  hasPassword?: boolean;
}

/** GET /api/auth/sessions (features.accountSettings): where the account is signed in. Times are epoch ms. */
export interface AccountSession {
  id: string;
  createdAt: number;
  lastSeenAt: number;
  expiresAt: number;
  /** browser and system, e.g. "Firefox on Linux"; null when unknown */
  label: string | null;
  /** two-letter country code, or null */
  country: string | null;
  current: boolean;
}

export interface AccountSessionsResponse {
  sessions: AccountSession[];
}

/** GET /api/account/google (features.accountSettings): Sign in with Google for this account. */
export interface AccountGoogleStatus {
  /** the server offers Sign in with Google */
  enabled: boolean;
  hasPassword: boolean;
  /** the Google account that signs in to this one, or null */
  linked: { email: string; linkedAt: number; lastUsedAt: number | null } | null;
}

/** POST /api/admin/2fa/setup: the new secret (base32) and its otpauth:// URI for the QR code. */
export interface TwoFactorSetup {
  secret: string;
  uri: string;
}

/** POST /api/admin/2fa/enable and /api/admin/2fa/recovery-codes: the codes, shown once. */
export interface RecoveryCodesResponse {
  ok: true;
  recoveryCodes: string[];
}

/** POST /api/auth/login: { user } when signed in, { twoFactor: true } when the code comes next. */
export interface LoginResponse {
  user?: AuthUser;
  twoFactor?: boolean;
}

/** POST /api/auth/2fa */
export interface TwoFactorLoginResponse {
  user: AuthUser;
  /** only when a recovery code was used: how many are left */
  recoveryLeft?: number;
}

/** GET /api/setup/status */
export interface SetupStatus {
  needsSetup: boolean;
  googleConfigured: boolean;
  version: string;
  suggestedLanguage: Lang;
  /** only while needsSetup: a setup token is needed (SETUP_TOKEN set, or the browser is not on the LAN) */
  tokenRequired?: boolean;
  /** only while needsSetup and when a token was sent (x-setup-token): whether it is right */
  tokenValid?: boolean | null;
  defaults?: { timezone: string; location: string };
  /** only while needsSetup, for LAN clients: this machine's LAN IPv4 addresses (kiosk / wizard opened on localhost → QR code).
   *  Empty in a container unless LAN_ADDRESS is set. */
  lanAddresses?: string[];
  /** only in Home Assistant's sidebar: no setup code, the password may be left out, and where the screens open Marco */
  ingress?: boolean;
  displayOrigin?: string;
}

/** POST /api/setup/complete */
export interface SetupRequest {
  token?: string;
  password: string;
  passwordConfirm: string;
  language: Lang;
  screenName: string;
  location?: { name: string; lat: number; lon: number; timezone: string | null };
  /** time zone without a location (location skipped) */
  timezone?: string;
  units?: 'metric' | 'imperial';
  format24?: boolean;
  calendars?: { name: string; url: string; kind: 'holidays' | 'generic'; color?: string }[];
  photos?: { source: 'stock' | 'gallery' | 'mixed' };
  layout?: { preset: LayoutPreset };
  accent?: string;
  ambient?: 'aurora' | 'particles' | 'none';
  theme?: 'dark' | 'light';
}

export interface SetupCompleteResponse {
  ok: true;
  user: AuthUser;
  /** displayPath: the screen's private link ("/d/<key>") */
  screen: { id?: string; slug: string; name: string; displayPath?: string | null };
  displayAccess?: DisplayAccessMode;
}

export interface GoogleAccount {
  email: string;
  name?: string;
  picture?: string;
  /** the account lets Marco read its Google Tasks lists (false: linked for its calendars only; connect it from To-do) */
  tasks?: boolean;
  /** the account lets Marco tick its Google tasks from a touch screen */
  tasksWrite?: boolean;
  /** the account lets Marco create and change events (B1; asked for by a calendar's own switch) */
  calendarWrite?: boolean;
}

/** One Google Tasks list of a linked account (GET /api/admin/google/task-lists). */
export interface GoogleTaskListItem {
  id: string;
  name: string;
}

export interface GoogleCalendarListItem {
  id: string;
  summary: string;
  backgroundColor?: string;
  primary?: boolean;
}

export interface MicrosoftAccount {
  email: string;
  /** the account lets Marco read its Microsoft To Do lists (false: linked before Marco asked; connect it again) */
  tasks?: boolean;
  /** the account lets Marco tick its To Do tasks from a touch screen (Tasks.ReadWrite) */
  tasksWrite?: boolean;
  /** the account lets Marco create and change events (Calendars.ReadWrite, B1) */
  calendarWrite?: boolean;
}

/** GET /api/admin/caldav/accounts (C4). The password is never sent. */
export interface CaldavAccount {
  id: string;
  user: string;
  /** the server, without the path */
  host: string;
  url: string;
  insecureTls?: boolean;
}

/** One calendar of a CalDAV account (GET /api/admin/caldav/calendars?account=). */
export interface CaldavCalendarItem {
  url: string;
  name: string;
  color?: string;
  readOnly?: boolean;
}

/** POST /api/admin/caldav/connect */
export interface CaldavConnectRequest {
  url: string;
  user: string;
  password: string;
  insecureTls?: boolean;
  /** the account whose password this renews */
  id?: string;
}
export interface CaldavConnectResponse {
  account: CaldavAccount;
  calendars: CaldavCalendarItem[];
}

/** GET /api/admin/calendar-write (B1): can each calendar with `write` on be written now? */
export type CalendarWriteState = 'ok' | 'needs_permission' | 'read_only' | 'unknown';

/** GET /api/admin/calendar-feed (B6): the private iCal link of Marco's own calendar. */
export interface CalendarFeedInfo {
  /** '/ical/ic_….ics', null while there is no link */
  path: string | null;
  createdAt: string | null;
  include: { events: boolean; birthdays: boolean; meals: boolean };
  /** the meals page is on, so meals can go in */
  mealsOn: boolean;
  lanAddresses: string[];
  publicUrl: string | null;
}

/** One Spotify account linked for "now playing" (GET /api/admin/spotify). No email, no token: a name and an opaque id. */
export interface SpotifyAccount {
  id: string;
  /** the account's display name on Spotify (else its user id) */
  name: string;
  connectedAt: string;
  /** 'reconnect': Spotify refused its refresh token (access was removed at spotify.com or it expired); connect it again */
  status: 'ok' | 'reconnect';
}
/** GET /api/admin/spotify: the household's own Spotify app (the secret is never sent back) and its linked accounts. */
export interface SpotifyStatus {
  clientId: string;
  secretSet: boolean;
  /**
   * Spotify refused the app's keys on the last token refresh (a rotated or mistyped Client Secret). The accounts keep
   * their own tokens: saving the right secret is enough.
   */
  appRefused: boolean;
  /** the exact Redirect URI to add to the app in Spotify's developer dashboard */
  redirectUri: string;
  /**
   * Spotify only sends people back to an https address or to http://127.0.0.1 (never "localhost"). A server reached
   * over plain http on the home network gets a loopback Redirect URI instead: after allowing access the browser shows
   * an error page, and its address is pasted into the admin (POST /api/admin/spotify/finish).
   */
  paste: boolean;
  /**
   * Paste mode on a self-hosted server: this server's network addresses and the loopback port, for the guide to an
   * SSH tunnel (ssh -L port:127.0.0.1:port user@host), which lets Spotify come back on its own. Absent otherwise.
   */
  tunnel?: { hosts: string[]; port: number };
  accounts: SpotifyAccount[];
  /** most accounts per household */
  max: number;
}
/** PUT /api/admin/spotify/app: the Client ID and, when changed, the Client Secret ('' clientId removes the app and its accounts). */
export interface SpotifyAppRequest {
  clientId: string;
  clientSecret?: string;
}
/** POST /api/admin/spotify/finish: the address the browser landed on after allowing access (paste mode). */
export interface SpotifyFinishRequest {
  url: string;
}
/** POST /api/admin/spotify/finish: the account linked, and the status after it. */
export interface SpotifyFinishResponse extends SpotifyStatus {
  ok: true;
  id: string;
}
/** DELETE /api/admin/spotify/accounts/:id: Spotify has no revoke call, so where the owner removes Marco's access. */
export interface SpotifyRemoveResponse {
  ok: true;
  manageAccess: string;
}
/** GET /api/admin/spotify/accounts/:id/now: what the account plays now (the admin's test). */
export interface SpotifyNowResponse {
  ok: boolean;
  item: NowPlayingData | null;
  error?: string;
}

/** GET /api/admin/todoist and PUT /api/admin/todoist/token: whether a Todoist token is stored and whose it is (never the token). */
export interface TodoistStatus {
  set: boolean;
  /** the Todoist account's name and email ('' when not set) */
  name: string;
  email: string;
  /** PUT only: a token was already stored and this one took its place */
  replaced?: boolean;
  /** PUT only: the new token is of another Todoist account (the projects picked from the old one should go) */
  accountChanged?: boolean;
}
/** PUT /api/admin/todoist/token: a new token ('' removes it). It is tried at Todoist first: 400 invalid_token when refused. */
export interface TodoistTokenRequest {
  token: string;
}
/** One Todoist project of the linked account (GET /api/admin/todoist/projects). */
export interface TodoistProjectItem {
  id: string;
  name: string;
  /** the account's Inbox */
  inbox?: boolean;
  shared?: boolean;
}

/** GET /api/admin/microsoft/todo-lists?account= */
export interface MicrosoftTodoListItem {
  id: string;
  name: string;
  /** the account's default list ("Tasks") */
  isDefault?: boolean;
  /** shared with other people */
  shared?: boolean;
}

export interface MicrosoftCalendarListItem {
  id: string;
  name: string;
  /** #rrggbb, when the calendar has a colour */
  color?: string;
  /** the account's default calendar */
  isDefault?: boolean;
  /** owner address when the calendar is shared with the account by someone else */
  owner?: string;
}

export interface TestIcsResponse {
  ok: boolean;
  count?: number;
  sample?: string[];
  error?: string;
}

export interface TestRssResponse {
  ok: boolean;
  title?: string;
  count?: number;
  /** The date of the feed's newest story (ISO), null when no story has one. */
  newest?: string | null;
  error?: string;
}

export interface TestHomeAssistantResponse {
  ok: boolean;
  version?: string;
  error?: string;
}

export interface HaEntity {
  entity_id: string;
  name: string;
  state: string;
  unit?: string;
  domain?: string;
  device_class?: string | null;
  /** area name from the area registry (null: none, or the token is not an admin's) */
  area?: string | null;
  icon?: string | null;
  supported_features?: number;
  /** the attributes the builder uses (hvac_modes, min_temp, supported_color_modes…) */
  attrs?: Record<string, unknown>;
}

export interface AdminPhoto {
  file: string;
  /** includes a ?v=<mtime> cache-busting version */
  url: string;
  /** small JPEG preview for the grid (falls back to `url` until one exists) */
  thumbUrl?: string;
  hasThumb?: boolean;
  size: number;
  mtime: string | number;
  /** pixel size as displayed (EXIF orientation applied) */
  w?: number;
  h?: number;
  focusX?: number;
  focusY?: number;
  uploadedAt?: string;
  /** day taken (YYYY-MM-DD), read from the photo before its metadata was removed or from its name (#49) */
  takenAt?: string;
  /** excluded from the background rotation */
  hidden?: boolean;
}

export type PhotoConflictPolicy = 'replace' | 'rename' | 'skip';

export interface PhotoNameCheck {
  name: string;
  /** the name the server will store it under */
  sanitized: string;
  exists: boolean;
  /** name it would get with "keep both" */
  renamed?: string;
}

export interface PhotoUploadResult {
  ok: true;
  files: (AdminPhoto & { status: 'created' | 'replaced' | 'renamed'; requested: string })[];
  skipped: string[];
}

export interface SourceStatus {
  id: string;
  name: string;
  enabled?: boolean;
  lastFetch: string | null;
  lastSuccess?: string | null;
  ok: boolean;
  count: number;
  error?: string | null;
  /** a short code of the last failure: auth_failed, fetch_failed or parse_failed */
  errorCode?: string;
  /** it is too large, or has events that cannot be read: a part of it shows */
  limited?: boolean;
  /** ISO time when a manual refresh is allowed again; null or absent = now (absent on Marco Cloud). */
  refreshAfter?: string | null;
  /** Seconds until then (0 = now), counted from the server's clock so a device with another time waits right. */
  refreshAfterSecs?: number;
}

export type WeatherErrorCode = 'key_missing' | 'key_invalid' | 'rate_limited' | 'http' | 'bad_response';

export interface AdminStatus {
  sources: SourceStatus[];
  weather: { ok: boolean; updatedAt: string | null; error?: string | null; errorCode?: WeatherErrorCode | null; provider?: WeatherProvider | null };
  news: { ok: boolean; updatedAt: string | null; count?: number; error?: string | null };
  /** Microsoft To Do, Google Tasks and Todoist lists that are read (todo.lists ids), with their last error code */
  todo?: TodoListStatus[];
  displays: number;
  /** seconds; null where there is no long-running process (Marco Cloud) */
  uptime: number | null;
  /** ISO time when "Descargar todos" is allowed again; null or absent = now. */
  refreshAllAfter?: string | null;
  /** Seconds until then (0 = now). */
  refreshAllAfterSecs?: number;
}

export interface TodoListStatus {
  /** the todo.lists id (tl_...) */
  id: string;
  /** tasks shown from it */
  count: number;
  /** last good read (ISO), null before the first */
  okAt: string | null;
  /** '' when the last read worked, else a short code (auth_failed, rate_limited, HTTP 500...) */
  error: string;
}

/** Outcome of one source in POST /api/admin/status/refresh. */
export type SourceRefreshOutcome = 'ok' | 'error' | 'cooldown';

export interface SourceRefreshResult {
  id: string;
  result: SourceRefreshOutcome;
  /** the source's error text when result is 'error' */
  error?: string | null;
  /** seconds left of the source's own cooldown when result is 'cooldown' */
  retryAfter?: number;
}

/** POST /api/admin/status/refresh body: one source, or every enabled remote source when sourceId is absent or null. */
export interface SourceRefreshRequest {
  sourceId?: string | null;
}

export interface SourceRefreshResponse {
  results: SourceRefreshResult[];
  sources: SourceStatus[];
  refreshAllAfter: string | null;
  refreshAllAfterSecs?: number;
}

// =================================================================================================
// v2 admin management (docs/ARCHITECTURE.md). 
// =================================================================================================

/** Built-in pseudo-source ids (F2). */
export const LOCAL_SOURCE_ID = 'local';
export const BIRTHDAYS_SOURCE_ID = 'birthdays';
/** The family's shifts as events (family.shifts.calendar 'events'). */
export const SHIFTS_SOURCE_ID = 'shifts';

export type AlertStyle = 'info' | 'success' | 'warning' | 'urgent';
export type NightCommand = 'on' | 'off' | 'auto';

// ---- §2 stored config (data/config.json, GET/PUT /api/admin/config) ----

export interface ScreenCountdownsConfig {
  enabled: boolean;
  /** max chips shown (display may show fewer if space is short) 1..12 */
  max: number;
}

export interface ScreenAlertsConfig {
  /** show announcements + scheduled messages on this screen */
  enabled: boolean;
  /** play the WebAudio chime when an alert asks for it */
  sound: boolean;
  /** 0..1 */
  volume: number;
}

/** One screen profile (F1). `screen.name` lives in `name`. */
export interface ScreenProfile {
  id: string; // "s_xxx", stable, never changes
  slug: string; // URL key for ?screen=, unique, ^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$
  name: string;
  screen: Omit<ScreenConfig, 'name'>;
  layout: LayoutConfig;
  background: BackgroundConfig;
  calendar: Pick<CalendarConfig, 'enabled' | 'view' | 'weeks' | 'weekStart' | 'startOn' | 'weekdays' | 'showLocation' | 'showEndTime' | 'showDayXofY' | 'showLegend' | 'hidePast' | 'pastEvents' | 'eventFill' | 'maxEventsPerDay' | 'marquee' | 'rotateBusyDays' | 'compactBusyDays' | 'eventStyle' | 'gridLines' | 'gridColor' | 'agendaDays'> & { sourceIds: string[] | null };
  datetime: Omit<DateTimeConfig, 'timezone'>;
  weather: Pick<WeatherConfig, 'enabled' | 'forecastDays' | 'showHourly' | 'showPrecipChance' | 'place' | 'showAir'>;
  news: { enabled: boolean; rotateSec: number };
  /** older servers: only `enabled` */
  todo: { enabled: boolean } & Partial<TodoView>;
  message: MessageConfig;
  countdowns: ScreenCountdownsConfig;
  alerts: ScreenAlertsConfig;
  privacy: ScreenPrivacyConfig;
  family: ScreenFamilyConfig;
  /** widgets on this screen (older servers: absent) */
  widgets?: WidgetPlacement[];
  /** the Personalizado layout (older servers: absent) */
  canvas?: CanvasConfig;
  /** the Vídeos layout's settings (only while it is the layout) */
  video?: VideoSettings;
}

export type RepeatFreq = 'none' | 'weekly' | 'monthly' | 'yearly';

/** F2 local event (dates/times are local to datetime.timezone). */
export interface LocalEvent {
  id: string; // "l_xxx"
  title: string;
  emoji: string; // '' → icon rules / localEvents.emoji
  color: string | null; // null → localEvents.color
  location: string;
  notes: string;
  allDay: boolean;
  date: string; // YYYY-MM-DD first day
  endDate: string; // YYYY-MM-DD last day, INCLUSIVE (= date for single-day)
  startTime: string; // 'HH:MM' when !allDay, else ''
  endTime: string; // 'HH:MM' when !allDay (on endDate), else ''
  repeat: {
    freq: RepeatFreq;
    interval: number; // every N weeks/months/years, 1..99
    until: string | null; // YYYY-MM-DD inclusive (last occurrence start), null = forever
    weekdays: number[]; // weekly only, 0 = Sunday … 6; [] = weekday of `date`
  };
  /** occurrence start dates (YYYY-MM-DD) that are skipped */
  exceptions: string[];
  /** also show as a countdown chip (F4) */
  countdown: boolean;
  /** whose it is (family.members[].id); absent = nobody in particular */
  memberId?: string;
}

export interface LocalEventsConfig {
  enabled: boolean;
  name: string; // legend name of the 'local' source
  color: string;
  emoji: string;
  /** privacy mode for local events (default 'busy') */
  privacy?: PrivacyMode;
  items: LocalEvent[];
}

/** F2 birthday → yearly all-day event of kind 'birthdays' on source 'birthdays'. */
export interface Birthday {
  id: string; // "b_xxx"
  name: string;
  month: number; // 1..12
  day: number; // 1..31 (29/02 → 28/02 on non-leap years)
  year: number | null; // birth year → age
  emoji: string; // '' → birthdays.emoji
}

export interface BirthdaysConfig {
  enabled: boolean;
  name: string;
  color: string;
  emoji: string;
  showAge: boolean;
  /**
   * Birthday titles from any calendar ("Astrid's Birthday") show only the name next to the 🎂 (default true). Off: the
   * calendar's own title stays (ALL CAPS titles are still written in normal case). Since 0.17; missing = true.
   */
  tidyTitles?: boolean;
  /** privacy mode for birthdays (default 'keep') */
  privacy?: PrivacyMode;
  items: Birthday[];
}

export type EventRuleAction = 'hide' | 'rename' | 'style';

/** F3 filter / override rule. Evaluated: hide → rename (in order, chained) → style (first match). */
export interface EventRule {
  id: string; // "f_xxx"
  enabled: boolean;
  action: EventRuleAction;
  /** accent/case-insensitive text */
  match: string;
  matchMode: 'contains' | 'exact' | 'startsWith';
  /** 'title' or 'any' (title + description + location) */
  field: 'title' | 'any';
  /** [] = every source (ids may include 'local' / 'birthdays') */
  sourceIds: string[];
  /** rename: replacement for the matched text (contains/startsWith) or the whole title (exact) */
  replaceWith: string;
  /** style: '' = unchanged */
  emoji: string;
  /** style: null = unchanged */
  color: string | null;
  /** style: also show matching events as countdown chips (F4) */
  countdown: boolean;
  note: string;
}

/** F4 manual countdown. */
export interface Countdown {
  id: string; // "k_xxx"
  title: string;
  emoji: string;
  color: string | null;
  date: string; // YYYY-MM-DD
  yearly: boolean; // repeats every year on the same month/day
}

/** Global countdown settings (per-screen enabled/max live in ScreenCountdownsConfig). */
export interface CountdownsConfig {
  items: Countdown[];
  includeBirthdays: boolean;
  /** birthdays are included when they are ≤ N days away */
  birthdayDays: number;
  /** include events flagged `countdown` (local events, style rules) */
  includeFlagged: boolean;
  /** ignore anything further than N days */
  horizonDays: number;
}

/** F5 scheduled message (recurring time window). */
export interface ScheduledMessage {
  id: string; // "m_xxx"
  enabled: boolean;
  title: string;
  body: string;
  emoji: string;
  style: AlertStyle;
  /** 0 = Sunday … 6; [] = every day. The day refers to the START of the window. */
  days: number[];
  from: string; // HH:MM
  to: string; // HH:MM; to < from → window crosses midnight
  startDate: string | null; // YYYY-MM-DD inclusive
  endDate: string | null;
  /** screen ids; [] = all screens */
  screenIds: string[];
  /** chime when the window starts */
  sound: boolean;
}

/** v2 stored config: GET/PUT /api/admin/config, backups, export. */
export interface StoredConfig {
  version: 2;
  revision: number;
  defaultScreen: string;
  screens: ScreenProfile[];
  /** mergeDuplicates (#65): the same event in several calendars shows once (off by default). */
  calendar: { sources: CalendarSource[]; iconRules: IconRule[]; mergeDuplicates?: boolean };
  datetime: { timezone: string };
  weather: Omit<WeatherConfig, 'enabled' | 'forecastDays' | 'showHourly' | 'showPrecipChance' | 'place' | 'showAir'>;
  news: { feeds: NewsFeed[]; maxItems: number };
  todo: { items: TodoItem[]; lists: TodoList[]; boards?: OwnList[]; aisles?: Record<string, AisleId>; familyLists?: string[] };
  localEvents: LocalEventsConfig;
  birthdays: BirthdaysConfig;
  eventRules: { items: EventRule[] };
  countdowns: CountdownsConfig;
  schedules: { items: ScheduledMessage[] };
  /** servers without carousels leave it out */
  carousels?: { items: Carousel[] };
  /** images and web pages shown on screens (older servers leave it out) */
  widgets?: WidgetDef[];
  /** Marco's own cameras (#57; servers without them leave it out) */
  cameras?: CameraDef[];
  /** photo folders and MQTT, only once set up (servers without them leave them out) */
  photoFolders?: PhotoFolder[];
  mqtt?: MqttConfig;
  homeassistant: HomeAssistantConfig;
  immich: ImmichConfig;
  auth: AuthConfig;
  security: SecurityConfig;
  family: FamilyConfig;
  /** rubbish and recycling (server/core/binsCore.js); absent = no bins */
  bins?: BinsConfig;
  /** the admin's own preferences (#58), stored only when they differ from the default; never sent to screens */
  admin?: AdminPrefs;
  /** weather warnings, reminders, the watch: only what differs from the defaults (off); never sent to screens */
  notices?: NoticesConfig;
  /** who reads photos and PDFs for their events; absent until the owner picks one */
  ai?: AiConfig;
}

/** A card of the admin's Home page (#58, server/core/homeCore.js). */
export type HomeCardId = 'quick' | 'screens' | 'weather' | 'events' | 'health' | 'activity' | 'alerts' | 'shortcuts' | 'redeem' | 'stars' | 'todo' | 'requests';
export interface HomeCard {
  id: HomeCardId;
  /** half: one of two columns; full: the whole row */
  width: 'half' | 'full';
  hidden: boolean;
  /** the Shortcuts card: admin pages (nav ids), at most 12 */
  sections?: string[];
}
/** The steps of "Primeros pasos" on the admin's Home (server/core/homeCore.js FIRST_STEPS). */
export type FirstStepId = 'calendar' | 'screen' | 'layout' | 'family';
/** config.admin: the Home page's cards (every known card once, in order) and its "first steps". */
export interface AdminPrefs {
  home?: { cards: HomeCard[] };
  /** present once the list was started (the setup wizard does); done: settled elsewhere, skip: dismissed */
  firstSteps?: { done?: FirstStepId[]; skip?: FirstStepId[] };
  /** the screens Marco does not ask about any more ("turn touch on?", B9) */
  noTouchAsk?: string[];
  /** the side menu, only what differs from the usual one (server/core/menuCore.js) */
  menu?: Partial<Menu>;
  /** the version whose "What's new" was seen or closed (web/admin/news); absent on an install from before 1.0 */
  newsSeen?: string;
}

/** What an own entry of the menu may run: actions of the command palette (`view` opens a screen). */
export type MenuActionId = 'announce' | 'refresh' | 'night-on' | 'night-off' | 'night-auto' | 'private-hour' | 'private-open' | 'private-off' | 'view' | 'backup';
interface MenuOwn {
  id: string;
  /** absent: the name of what it opens, which follows it */
  name?: string;
  /** a name of the admin's icon set; absent: the icon of what it opens */
  icon?: string;
  emoji?: string;
}
/** An own entry of the admin's menu. `screen`: the id of one screen; absent on a page = the one chosen at the top. */
export type MenuEntry =
  | (MenuOwn & { kind: 'page'; page: string; anchor?: string; screen?: string })
  | (MenuOwn & { kind: 'action'; action: MenuActionId; screen?: string })
  | (MenuOwn & { kind: 'link'; url: string });
export type MenuItem =
  | { kind: 'group'; id: string; hidden?: boolean }
  /** `house` is Marco's own heading (no name, can be hidden); the others are the household's */
  | { kind: 'heading'; id: string; name?: string; hidden?: boolean }
  | MenuEntry;
export interface Menu {
  /** every group once, with the own headings and entries between them */
  items: MenuItem[];
  /** the phone's bar: ids of groups or own entries, at most three */
  bar: string[];
}

/** PUT /api/admin/config body: the whole config plus the revision the admin loaded it at. A stale `baseRevision`
 *  gets 409 {error:'conflict', revision}; without it the last write wins. */
export type SaveConfigRequest = StoredConfig & { baseRevision?: number };

export interface ValidationError {
  path: string;
  message: string;
}

// ---- §3 events: preview, CSV, countdowns ----

export interface EventsPreviewRequest {
  /** default today (server tz) */
  from?: string;
  /** 1..60, default 14 */
  days?: number;
  /** screen id/slug to filter sources; omitted → all enabled sources */
  screen?: string;
  /** draft calendar settings of that screen (which sources it shows) instead of the saved ones */
  screenCalendar?: { enabled: boolean; sourceIds: string[] | null };
  /** draft values to preview instead of the saved ones (all optional) */
  eventRules?: EventRule[];
  iconRules?: IconRule[];
  localEvents?: LocalEventsConfig;
  birthdays?: BirthdaysConfig;
}

export interface PreviewEvent extends CalEvent {
  hidden: boolean;
  /** title before rename rules (after kind normalisation, e.g. Airbnb) */
  originalTitle: string;
  /**
   * Why the title on screen differs from originalTitle: 'rule' (a rename rule), 'birthday' (a recognised birthday:
   * only the name is kept, birthdays.tidyTitles), 'caps' (an ALL CAPS title in normal case), null (it does not).
   * Since 0.17; older servers leave it out.
   */
  titleWhy?: 'rule' | 'birthday' | 'caps' | null;
  sourceName: string;
  /** rules that changed this event, in evaluation order */
  applied: { ruleId: string; action: EventRuleAction }[];
  /** icon rule that set emoji/color (null = none / overridden) */
  iconRuleId: string | null;
  /** "Juntar eventos repetidos" (#65): hidden because the same event shows from this calendar (its name) */
  duplicateOf?: string;
}

export interface EventsPreviewResponse {
  from: string;
  to: string;
  events: PreviewEvent[];
  /** ruleId → number of events affected in the window */
  ruleHits: Record<string, number>;
  errors: { sourceId: string; message: string }[];
}

export interface BirthdayCsvResult {
  items: Birthday[]; // parsed, with fresh ids (not saved)
  errors: { line: number; text: string; message: string }[];
  duplicates: number; // lines matching an existing birthday (same name + day + month), skipped
}

export interface CountdownItem {
  id: string;
  title: string;
  emoji: string;
  color: string | null;
  date: string; // YYYY-MM-DD (next occurrence)
  /** days from server "today" at generation time (0 = today); display recomputes at midnight from `date` */
  days: number;
  origin: 'manual' | 'birthday' | 'event';
  age?: number | null;
}

export interface CountdownsResponse {
  generatedAt: string;
  today: string; // YYYY-MM-DD server tz
  hash: string;
  items: CountdownItem[];
}

// ---- §4 displays ----

/** What sends heartbeats: Marco's web display, or a native app (the Tizen app, for example). */
export type DisplayClientKind = 'web' | 'native';

/** DisplayHeartbeat.client. The web display sends none: it counts as { kind: 'web' }. */
export interface DisplayClient {
  kind: DisplayClientKind;
  /** e.g. "tizen" (≤ 40 characters) */
  platform?: string | null;
  /** e.g. "Marco TV" (≤ 40 characters) */
  app?: string | null;
  /** the app's own version, e.g. "1.2.0" (≤ 32 characters) */
  version?: string | null;
}

/** Sent by the display: POST /api/display/heartbeat (on SSE open, every 60 s, after a command). */
export interface DisplayHeartbeat {
  clientId: string; // [A-Za-z0-9_-]{8,64}, persisted in localStorage
  screen: string; // ?screen= value as requested ('' = default)
  screenId: string; // resolved screen id from DisplayConfig
  version: string; // __APP_VERSION__
  build: string; // __APP_BUILD__ (ISO build time)
  viewport: { w: number; h: number }; // innerWidth/innerHeight
  screenRes: { w: number; h: number }; // screen.width/height
  dpr: number;
  webgl: boolean; // three.js layers actually running
  lite: boolean;
  night: boolean; // dimmed right now
  nightOverride: NightCommand; // 'auto' = following the schedule
  uptimeSec: number; // since page load
  lastError: string | null; // last uncaught error message (≤ 200 chars)
  /** photo panel geometry and the part not covered by text (focal-point editor preview) */
  photoFrame?: PhotoFrame | null;
  /** a native app says what it is (absent: the web display) */
  client?: DisplayClient;
  /**
   * what a native app can draw: layout ids ("bigCalendar", "canvas") and "canvas:" + card kind ("canvas:clock.digital",
   * "canvas:group"), at most 200. Only a hint for the admin.
   */
  supports?: string[];
  /** how many fingers the screen says it takes, and whether somebody touched it since the page loaded */
  touch?: DisplayTouchReport;
  /** videos this screen could not show, at most 4 (absent: none) */
  videoProblems?: VideoProblem[];
}
/** A video a screen could not show. */
export interface VideoProblem {
  /** the screen that plays it */
  screenId: string;
  /** a file of the video library, or the id of a video of Immich or of a photo folder */
  name: string;
  /** behind the calendar; the Vídeos layout or a Vídeo card; among the photos */
  where: 'ambient' | 'videos' | 'photos';
  /** 'format': the browser cannot open the file; 'unseen': it plays, and the page never gets a picture of it */
  why: 'format' | 'unseen';
  /** the version of the file (`?v=` of its address), when it has one: another file with the same name is another video */
  v?: string;
}
export interface DisplayTouchReport { points: number; used: boolean }


export interface HeartbeatResponse {
  ok: true;
  now: string; // server ISO time
  revision: number;
}

export interface DisplayInfo {
  clientId: string;
  /** screen id, or the carousel id for a display on a carousel */
  screenId: string;
  /** absent on servers without carousels (= 'screen') */
  targetKind?: DisplayTargetKind;
  /** a display on a carousel: the screen it reported last in its heartbeat */
  showingScreenId?: string | null;
  showingScreenName?: string | null;
  screenSlug: string;
  screenName: string;
  connected: boolean; // SSE stream open now
  ip: string;
  userAgent: string;
  uaShort: string; // "Chromium 128 · Linux aarch64"
  connectedAt: string | null; // current SSE connection start
  firstSeen: string;
  lastSeen: string; // last heartbeat or SSE activity
  viewport: { w: number; h: number } | null;
  screenRes: { w: number; h: number } | null;
  dpr: number | null;
  webgl: boolean | null;
  lite: boolean | null;
  version: string | null;
  build: string | null;
  /** version !== server version → display runs an old build */
  outdated: boolean;
  night: boolean | null;
  nightOverride: NightCommand | null;
  uptimeSec: number | null;
  lastError: string | null;
  photoFrame?: PhotoFrame | null;
  /** what sent the heartbeats (older servers: absent = the web display); every field is there, null when not sent */
  client?: DisplayClient;
  /** what a native app said it can draw (DisplayHeartbeat.supports); null = it said nothing (older servers: absent) */
  supports?: string[] | null;
  /** whether it has a touch screen, as far as it knows (older servers and builds: absent or null) */
  touch?: DisplayTouchReport | null;
  /** videos it could not show and its screens still play; `title`: the file name of a video of Immich or a folder (older servers and Marco Cloud: absent) */
  videoProblems?: (VideoProblem & { screenName: string; title?: string })[];
  /** how the display got in: private link, paired device, admin session or open mode (no key) */
  access?: DisplayAccessVia;
  deviceId?: string | null;
  deviceName?: string | null;
  /** its address looks like one from outside the home, so it gets no picture of the house (cameras, doorbell, motion,
   *  cover art): 'setting' = "Cameras on the home network only" keeps them from it, 'open' = outside in open mode,
   *  never; null = it gets them. Absent on Marco Cloud */
  outside?: 'setting' | 'open' | null;
}

export interface DisplaysResponse {
  displays: DisplayInfo[];
  serverVersion: string;
  /** screens and carousels that show another screen instead of their own (POST /api/hooks/show); absent on Marco Cloud */
  showing?: { id: string; name: string; screenId: string; screenName: string }[];
}

/** POST /api/admin/displays/show (and /api/hooks/show): `screen` null = back to its own. Ids or slugs. */
export interface DisplayShowRequest {
  target: string;
  screen: string | null;
}

export interface DisplayCommandRequest {
  action: 'reload' | 'identify' | 'night' | 'sweep';
  mode?: NightCommand; // required for 'night'
  /** 'sweep' (screen care's "Try now"): how long it lasts, 10..300 (absent: the screen's own setting, else 60) */
  seconds?: number;
  clientIds?: string[];
  /** screen ids or slugs */
  screens?: string[];
}

export interface StreamHello {
  revision: number;
  /** version of the household's own lists (DisplayConfig todo.rev): they change without a new revision */
  listsRev?: string;
  /** the screen, or the carousel id for a display on a carousel */
  screenId: string;
  targetKind?: DisplayTargetKind;
  slug: string;
  clientId: string | null;
  serverVersion: string;
  now: string; // server ISO time (clock-offset for announcement expiry)
  /** announcements still active for this screen; the display drops any other it is showing (missed clears) */
  activeAnnouncementIds: string[];
  /** doorbell ring on this screen right now, null = none (older servers: absent) */
  doorbellId?: string | null;
  /** a random name for this connection, only on the SSE stream: a camera's WebRTC requests name it to get their answers on it */
  streamToken?: string;
}

/**
 * A live command for one display, as GET /api/display/poll returns it. Names and payloads are the SSE event names
 * and payloads (StreamEvent), so one dispatcher (web/display/live.ts) serves both transports.
 */
export type DisplayCommand =
  | { type: 'reload' }
  | { type: 'night'; mode: NightCommand }
  /** screen care's "Try now": a refresh sweep of `seconds` right away */
  | { type: 'sweep'; seconds?: number }
  | ({ type: 'identify' } & IdentifyPayload)
  | ({ type: 'announce' } & Announcement)
  | { type: 'announce-clear'; id: string | null }
  | { type: 'photos'; hidden?: string[] }
  /** self-hosted only: calendar data changed */
  | { type: 'events'; hash: string }
  /** privacy mode turned on or off for `screenId`: refetch config, events, countdowns and photos */
  | { type: 'privacy'; active: boolean; screenId?: string }
  | ({ type: 'doorbell' } & DoorbellRing)
  | { type: 'doorbell-end'; id: string }
  /** Familia changed (a routine ticked, stars, the family link): fetch the family state again */
  | { type: 'family'; rev?: number }
  /** the tasks of the Microsoft To Do lists changed: fetch the config again */
  | { type: 'todo' }
  /** a note, the guest wifi or another household card changed: fetch GET /api/display/house again */
  | { type: 'cards' }
  /** a code for a person's phone (family access), on this screen for two minutes */
  | ({ type: 'access-code' } & AccessCodePayload)
  | { type: 'access-code'; clear: true; id: string; expiresAt: string };

/** GET /api/display/poll?client=&cursor=&rev=&hidden=&preview= (docs/API.md) */
export interface PollResponse {
  /** config revision; a different one makes the display refetch its config, events and countdowns */
  revision: number;
  /** with a reset: version of the own lists, as StreamHello.listsRev */
  listsRev?: string;
  /** screen (or carousel) bound to this display now; a different one (device moved) reloads the page */
  screenId: string;
  /** absent on servers without carousels (= 'screen') */
  targetKind?: DisplayTargetKind;
  /** server ISO time (clock offset for announcement expiry) */
  now: string;
  serverVersion: string;
  /** opaque; send it back on the next poll */
  cursor: string;
  /** true on the first poll or after an unknown cursor: `commands` only replays the active announcements */
  reset: boolean;
  /** in order, already filtered to this display */
  commands: DisplayCommand[];
  /** present on a reset and whenever `commands` holds announce or announce-clear */
  activeAnnouncementIds?: string[];
  /** present on a reset: the doorbell ring on this screen, null = none */
  doorbellId?: string | null;
  /** ms until the next poll, chosen by the server */
  next: number;
}

/** SSE `doorbell` / poll command: a ring on this screen (a later one with the same id extends it). */
export interface DoorbellRing {
  id: string;
  startedAt: string;
  updatedAt: string;
  expiresAt: string;
  /** play the door chime */
  sound: boolean;
  /** false: no camera picture (no camera chosen), only the label and the time */
  frames: boolean;
  /** ms between two frame requests to GET /api/display/doorbell/frame */
  refreshMs: number;
  /** the screen that rings (a display on a carousel asks for that screen's frames); older servers: absent */
  screenId?: string;
  /**
   * a camera that moves (#57): the display may play it live (GET /api/display/doorbell/live for MJPEG,
   * /api/display/doorbell/go2rtc for go2rtc; 'ha', a Home Assistant camera (#74): /api/display/doorbell/webrtc/*, else
   * /api/display/doorbell/live), with the frames until it plays and whenever it cannot. Absent: frames only
   */
  live?: 'mjpeg' | 'go2rtc' | 'ha';
  /** with `live`: which camera (a Marco camera's id, an opaque tag for a Home Assistant one), so a ring that names another one restarts the video */
  liveCam?: string;
  /** 'ring' (the doorbell, the chime) or 'motion' (a quieter alert, #62); older servers: absent (a ring) */
  kind?: 'ring' | 'motion';
  /** plain text shown next to the kind (the request's label, or the Marco camera's name for motion), at most 40 characters */
  label?: string;
  /** 0..100, only when not the default of its kind (ring 10, motion 5): a display on a carousel keeps the more important alert */
  priority?: number;
  /** #85: the camera in a window in a corner; absent (older servers too): full screen */
  view?: 'window';
  /** with `view`: its corner (absent = 'br') */
  corner?: FrameCorner;
}

/** POST /api/hooks/doorbell, POST /api/admin/doorbell. Omitted fields take homeassistant.doorbell. */
export interface DoorbellRequest {
  action?: 'ring' | 'dismiss';
  /** 10..300 (clamped) */
  seconds?: number;
  /** slugs or ids; omitted = the configured screens (ring) or every ringing screen (dismiss) */
  screens?: string[];
  /** for this ring only: a camera.* entity, or one of Marco's cameras by id (cam_…) or name */
  camera?: string;
  /** motion: off unless true */
  sound?: boolean;
  /** 'ring' (default) or 'motion' (#62: no chime unless `sound: true`, 20 s unless `seconds`, its own label). On a dismiss: only that kind */
  kind?: 'ring' | 'motion';
  /** 0..100 (default: ring 10, motion 5). A screen showing an alert of a higher priority keeps it */
  priority?: number;
  /** plain text, at most 40 characters, shown next to "Motion" or "Door" */
  label?: string;
  /** #85: full screen or in a window (default: the setting of its kind) */
  view?: DoorbellView;
  /** the window's corner (default: the setting) */
  corner?: FrameCorner;
}

export interface DoorbellResponse {
  ok: true;
  action: 'ring' | 'dismiss';
  delivered: number;
  /** slugs of the screens it reached */
  screens: string[];
  /** ring only: the kind it rang with */
  kind?: 'ring' | 'motion';
  /** ring only: slugs of the screens that kept an alert of a higher priority (absent when none) */
  skipped?: string[];
  /** ring only: when the last of the rings ends */
  expiresAt?: string | null;
  /** servers that show uploaded snapshots (features.doorbellLive off): the ring has a picture */
  picture?: boolean;
}

export interface IdentifyPayload {
  name: string;
  slug: string;
  clientId: string | null;
  durationSec: number; // 10
}

// ---- §5 announcements, tokens ----

export interface AnnounceRequest {
  title?: string; // ≤120; title or body required
  body?: string; // ≤500
  emoji?: string;
  style?: AlertStyle; // default 'info'
  durationSec?: number; // 5..86400, default 30
  sound?: boolean; // default false
  /** screen ids or slugs; omitted/[] = all */
  screens?: string[];
}

export interface Announcement {
  id: string; // "a_xxx"
  title: string;
  body: string;
  emoji: string;
  style: AlertStyle;
  durationSec: number;
  sound: boolean;
  /** screen ids; [] = all */
  screenIds: string[];
  createdAt: string;
  expiresAt: string;
  via: 'admin' | 'hook' | 'family' | 'system';
  by: string; // admin email, "token:<name>", "family:<name>" (a person's phone dashboard); 'system': 'weather', 'reminder' or 'watch'. Never sent to the screens
  /** what Marco itself says ('system'): a weather warning, a reminder, a message of the watch */
  kind?: 'weather' | 'reminder' | 'watch';
  /** a small notice in the corner from the start, nothing darkened */
  look?: 'quiet';
  /** a reminder: the display words it itself, title and body are for clients that do not */
  event?: ReminderEvent;
  /** set when removed before expiry */
  clearedAt?: string | null;
}

export interface AnnounceResponse {
  ok: true;
  announcement: Announcement;
  delivered: number; // SSE clients that received it
}

export interface AnnouncementsResponse {
  active: Announcement[];
  history: Announcement[]; // newest first, ≤ 50
}

export interface ApiTokenInfo {
  id: string; // "tk_xxx"
  name: string;
  prefix: string; // first 8 chars of the token, e.g. "cs_Ab3x"
  createdAt: string;
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  useCount: number;
  /** what it may do: '*' (everything but 'lists', 'status', 'screen' and the assistants' 'mcp:…') and/or single scopes; absent on servers without tokenScopes */
  scopes?: TokenScope[];
}

export type TokenScope = '*' | 'announce' | 'commands' | 'privacy' | 'doorbell' | 'values' | 'lists' | 'status' | 'timers' | 'screen' | 'mcp:read' | 'mcp:write';

/** A value pushed by POST /api/hooks/values (GET /api/hooks/values, GET /api/admin/values). */
export interface HookValueInfo {
  key: string;
  value: number | string | boolean | string[];
  unit?: string;
  label?: string;
  updatedAt: string;
  /** slugs of the screens that show it */
  screens: string[];
}

/** A pushed value as a display gets it (GET /api/display/values, the SSE `values` event). `at` in ms. */
export interface DisplayValue {
  v: number | string | boolean | string[];
  u?: string;
  l?: string;
  at: number;
}

/** GET /api/display/values and the SSE `values` event: only the keys the screen shows (null: no value now). */
export interface ValuesSnapshot {
  rev: number;
  full: boolean;
  screenId?: string;
  values: Record<string, DisplayValue | null>;
  /** screens with "Mostrar solo si": the items a condition hides now */
  hide?: string[];
}

export interface ApiTokenCreated {
  token: string; // shown ONCE
  info: ApiTokenInfo;
}

// ---- §6 backups, export/import, activity ----

export type BackupReason = 'save' | 'manual' | 'restore' | 'import' | 'migration';

export interface BackupInfo {
  id: string; // file name
  createdAt: string;
  revision: number;
  reason: BackupReason;
  size: number;
  screens: number;
  sources: number;
}

/** A save in the change history (GET /api/admin/history, server/history.js). */
export interface HistoryEntry {
  /** the backup made just before the save */
  id: string;
  at: string;
  reason: Exclude<BackupReason, 'manual'>;
  /** saves joined in this entry (several within two minutes) */
  saves: number;
  /** who saved, as in the activity log; [] = not known */
  actors: string[];
  /** the backup with the version this save left; null = the version in use */
  restoreId: string | null;
}
export interface HistoryResponse {
  /** newest first */
  entries: HistoryEntry[];
  /** the oldest version kept, from before every entry */
  first: { restoreId: string } | null;
}
export type HistoryValue = string | number | boolean | null;
/** A line of a change. Fields and lists are config paths ('*.color': of a thing in a list). */
export type HistoryItem =
  | { op: 'value'; field: string; from: HistoryValue; to: HistoryValue }
  | { op: 'set'; field: string }
  | { op: 'added' | 'removed' | 'changed'; list: string; name: string; kind?: string; fields?: { field: string; from?: HistoryValue; to?: HistoryValue }[] }
  | { op: 'order'; list: string };
/** What changed in a section, in a section of a screen, or a screen that came or went (server/core/historyCore.js). */
export interface HistoryChange {
  area: string;
  screen?: string;
  /** area 'screens': the screen's section ('' = its name or address) */
  section?: string;
  what: 'added' | 'removed' | 'changed';
  items?: HistoryItem[];
  /** other settings that changed */
  more?: number;
}
/** GET /api/admin/history/:id */
export interface HistoryChanges {
  changes: HistoryChange[];
  /** changes left out of a very long list */
  more: number;
  /** the backup could not be read */
  unreadable?: boolean;
}
/** GET /api/admin/backups/:id/preview: from the config in use to that backup's */
export interface RestorePreview extends HistoryChanges {
  /** old values that are no longer valid and go back to the default */
  repaired: number;
}

export interface ExportSecrets {
  passwordHash?: string;
  homeassistant?: { token?: string };
  /** API key of a weather source that needs one (Pirate Weather) */
  weather?: { apiKey?: string };
  immich?: { apiKey?: string; origin?: string };
  google?: { accounts: Record<string, unknown> };
  apiTokens?: unknown[];
}

export interface ExportBundle {
  format: 'marco-backup';
  formatVersion: 1;
  exportedAt: string;
  appVersion: string;
  config: StoredConfig;
  secrets?: ExportSecrets;
}

export interface ImportPreview {
  ok: boolean;
  errors: ValidationError[];
  fromVersion: number; // config version found (1 or 2)
  appVersion: string | null;
  exportedAt: string | null;
  hasSecrets: boolean;
  /** what importing the secrets would change in display access (null: the bundle has no links / devices) */
  secretsImpact?: { linksChanged: string[]; devicesRemoved: string[]; devicesAdded: number } | null;
  /** current display access mode: imports and restores always keep it */
  displayAccess?: 'private' | 'open';
  sections: { key: string; changed: boolean; summary: string }[];
  screens: { added: string[]; removed: string[]; changed: string[] };
  sources: { added: string[]; removed: string[]; changed: string[] };
  /** enabled scheduled messages that a partial import would leave without target screens (they get disabled) */
  orphanSchedules: { screensOnly: string[]; schedulesOnly: string[] };
  counts: { localEvents: number; birthdays: number; eventRules: number; countdowns: number; schedules: number };
  /** Marco Cloud: settings this server does not offer, left out of the import (absent on self-hosted servers). */
  notes?: ImportNote[];
  /** Marco Cloud: sections that go over a plan limit; importing one of them is refused (400 limit_exceeded). */
  overLimit?: { section: string; path: string; max: number }[];
}

/**
 * Something an import leaves out on this server, and why:
 *   secrets            the file has secrets (they are not imported here)
 *   homeassistant      Home Assistant (and its weather) cannot be reached
 *   signIn             admin password and Google sign-in (the account signs in instead)
 *   openDisplayAccess  open display access (screens use private links and pairing)
 *   insecureTls        calendars imported with certificate checks on (items)
 *   google             Google calendars of accounts not connected here (items)
 *   microsoft          Microsoft calendars of accounts not connected here, or on a server without them (items)
 *   blockedUrl         calendars, feeds and image widgets on an address this server cannot fetch (items)
 *   refreshMin         calendars refreshed every 30 minutes at most (items)
 *   news               news feeds, while this server offers no news
 *   photos             screens show the gallery: photos are not in the file
 *   webWidgets         web page widgets (this server shows images only; their placements go too) (items)
 *   widgetHttps        image widgets on a plain http address (items)
 *   widgetRefresh      image widgets refreshed more often than this server allows, now at its shortest (items)
 *   haWidgets          Home Assistant cards and cameras on Personalizado screens, left out (items: the screens)
 *   customWidgets      custom HTML cards on Personalizado screens, left out (items: the screens)
 */
export interface ImportNote {
  code:
    | 'secrets' | 'homeassistant' | 'signIn' | 'openDisplayAccess' | 'insecureTls' | 'google' | 'microsoft' | 'blockedUrl' | 'refreshMin' | 'news' | 'photos'
    | 'webWidgets' | 'widgetHttps' | 'widgetRefresh' | 'haWidgets' | 'customWidgets';
  items?: string[];
}

export interface ImportApplyRequest {
  bundle: unknown;
  includeSecrets: boolean;
  /** the admin password, when the session did not sign in within the last 10 minutes (with includeSecrets) */
  password?: string;
  /** top-level config keys to take from the bundle; omitted = all */
  sections?: string[];
}

export type ActivityType =
  | 'auth.login'
  | 'auth.login_failed'
  | 'auth.logout'
  | 'auth.logout_all'
  | 'auth.password_changed'
  | 'auth.setup_completed'
  | 'auth.setup_rejected'
  | 'auth.2fa_enabled'
  | 'auth.2fa_disabled'
  | 'auth.2fa_failed'
  | 'auth.2fa_codes_renewed'
  | 'google.connected'
  | 'google.removed'
  | 'microsoft.connected'
  | 'microsoft.removed'
  | 'spotify.connected'
  | 'spotify.removed'
  | 'spotify.app_saved'
  | 'spotify.app_removed'
  | 'todoist.linked'
  | 'todoist.removed'
  | 'config.saved'
  | 'config.restored'
  | 'config.imported'
  | 'config.exported'
  | 'config.migrated'
  | 'backup.created'
  | 'backup.deleted'
  | 'source.error'
  | 'calendar.event'
  | 'calendar.feed'
  | 'calendar.import'
  | 'caldav.connected'
  | 'caldav.removed'
  | 'source.recovered'
  | 'note.changed'
  | 'wifi.password'
  | 'watch.problem'
  | 'watch.recovered'
  | 'watch.failed'
  | 'watch.webhook'
  | 'announce.sent'
  | 'announce.cleared'
  | 'token.created'
  | 'token.revoked'
  | 'token.scopes'
  | 'token.used'
  | 'token.rejected'
  | 'display.connected'
  | 'display.command'
  | 'display.show'
  | 'privacy.changed'
  | 'display.link_regenerated'
  | 'display.paired'
  | 'display.pair_failed'
  | 'display.device_updated'
  | 'display.device_revoked'
  | 'display.doorbell'
  | 'cameras.credentials'
  | 'display.eink_key'
  | 'photos.folder_password'
  | 'mqtt.password'
  | 'mqtt.connected'
  | 'mqtt.offline'
  | 'mqtt.refused'
  | 'display.kiosk_exit'
  | 'display.poweroff'
  | 'family.chore'
  | 'family.redeemed'
  | 'family.asked'
  | 'family.declined'
  | 'family.goal'
  | 'family.money'
  | 'family.points'
  | 'family.undone'
  | 'family.meal'
  | 'timer'
  | 'pin.changed'
  | 'pin.locked'
  | 'family.link'
  | 'family.key_rejected'
  | 'family.access'
  | 'family.device'
  | 'family.code'
  | 'family.access_rejected'
  | 'family.message'
  | 'family.privacy'
  | 'family.night'
  | 'family.todo'
  | 'family.event'
  | 'todo.task'
  | 'list.changed'
  | 'ha.action'
  | 'activity.cleared'
  | 'update.requested'
  | 'update.finished'
  | 'update.failed'
  | 'update.settings';

export interface ActivityEntry {
  id: string; // sortable (time-based)
  ts: string;
  type: ActivityType;
  level: 'info' | 'warn' | 'error';
  actor: string; // email | "password" | "token:<name>" | "system" | "anonymous"
  ip: string | null;
  data?: Record<string, unknown>;
}

export interface ActivityResponse {
  items: ActivityEntry[]; // newest first
  hasMore: boolean;
}

// ---- §7 dashboard ----

export interface DashboardResponse {
  version: string;
  /** seconds; null where there is no long-running process (Marco Cloud) */
  uptime: number | null;
  revision: number;
  screens: { id: string; slug: string; name: string; isDefault: boolean; displaysOnline: number }[];
  displays: DisplayInfo[];
  nextEvents: CalEvent[];
  sources: SourceStatus[];
  /** `source` since 0.5 (Marco Cloud copies the dashboard shape, so it may be missing) */
  weather: (WeatherCurrent & { locationName: string; updatedAt: string; min: number; max: number; source?: WeatherSource }) | null;
  announcements: Announcement[];
  schedulesNow: { id: string; title: string; emoji: string; screenIds: string[]; until: string }[];
  activity: ActivityEntry[];
  /**
   * codes: default_password | source_errors | no_displays | outdated_displays | google_auth_failed | microsoft_auth_failed
   * | caldav_auth_failed | spotify_auth_failed | spotify_app_refused
   */
  warnings: string[];
}
