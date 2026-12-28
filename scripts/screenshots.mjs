#!/usr/bin/env node
// Takes every picture of docs/screenshots again, from the demo (scripts/demo.js) and the display's sample data (?demo=1),
// in English and with a clock that stands on 9 October 2026, so two runs give the same dates. Everything in them is made up.
//
//   npm run build && node scripts/screenshots.mjs             all of them (about 10 minutes)
//   node scripts/screenshots.mjs --only admin-home,setup-     those whose name starts with one of these
//   node scripts/screenshots.mjs --out /tmp/shots             to another folder, to look before replacing
//   node scripts/screenshots.mjs --list                       the names and sizes
//   node scripts/screenshots.mjs --check                      every picture and anchor the docs link to exists, and
//                                                             every picture is linked (takes no pictures)
//
// A new picture is one more row of SHOTS: its name, the view (its size) and what to do before taking it. It needs Chrome
// or Chromium (CHROME_PATH) and the internet, for the sample photos of picsum.photos and one public holidays calendar.
import { EINK_DESIGNS } from '../server/core/einkCore.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, def = '') => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] ?? def : def;
};
const PORT = Number(opt('port', '4640'));
const OUT = path.resolve(opt('out', path.join(ROOT, 'docs', 'screenshots')));
const HOST = 'homeserver.lan:3000'; // what the pictures show; Chrome takes it to the demo's port
const BASE = `http://${HOST}`;
const PASSWORD = 'demo-calendar';
/** The demo's clock when the script starts: Friday 9 October 2026, 15:20 in Lisbon. */
const START = Date.parse('2026-10-09T14:20:00Z');
const HA_TOKEN = 'demo-home-assistant';

// ------------------------------------------------------------------ the pictures

const VIEWS = {
  admin: { width: 1440, height: 900, scale: 2, quality: 80 },
  adminTall: { width: 1440, height: 1090, scale: 2, quality: 80 },
  phone: { width: 390, height: 844, scale: 3, quality: 80 },
  tv: { width: 1920, height: 1080, scale: 1, quality: 84 },
  small: { width: 1280, height: 720, scale: 2, quality: 80 },
  tablet: { width: 1280, height: 800, scale: 2, quality: 80 },
  panel: { width: 848, height: 528, scale: 1, quality: 90 },
  portrait: { width: 1080, height: 1920, scale: 1, quality: 84 },
};

const NOW = 'now=2026-10-09T16:12Z';
const EVENING = 'now=2026-10-15T17:42Z';
/** The display with its sample data: nothing slides or takes turns, so no title is caught half way. */
const demo = (query, view = 'tv') => ({ view, url: `/?demo=1&lang=en&soft=0&lite=0&transition=fade&marquee=0&rotate=0&${query}`, settle: 5000 });
/** A screen of the demo's household, as its TV shows it. */
const tv = (screen, more = {}) => ({ view: 'tv', screen, settle: 7000, ...more });
/** A page of the admin: `top` is the card to put at the top. */
const admin = (at, more = {}) => ({ view: 'admin', url: `/admin/#/${at}`, preview: false, ...more });
const phone = (at, more = {}) => ({ ...admin(at, more), view: 'phone' });
/** A step of the setup wizard, on a server with nothing in it. */
const wizard = (step, more = {}) => ({ view: 'admin', fresh: true, url: '/admin/', settle: 800, do: (p) => walk(p, step), ...more });
/** The screen editor, on the living room unless `on` says another screen. */
const editor = (act, { canvas = () => wallCanvas() } = {}) => admin('layout', {
  config: (c) => { living(c).layout.preset = 'canvas'; living(c).canvas = { ...living(c).canvas, ...canvas() }; },
  do: async (p) => { await openEditor(p); await act(p); },
});

const SHOTS = {
  // ---- the display
  'display-1920x1080': demo(`preset=bigCalendar&shot=1&photoId=1018&${NOW}`),
  'display-1280x720': demo(`preset=bigCalendar&shot=1&photoId=1015&${NOW}`, 'small'),
  'display-portrait-1080x1920': demo(`preset=topBottom&shot=1&photoId=1039&${NOW}`, 'portrait'),
  'display-agenda': demo(`preset=agenda&shot=1&photoId=1015&${NOW}`),
  'display-bigtime': demo(`preset=bigTime&shot=1&photoId=1011&${NOW}`),
  'display-week': demo(`preset=bigCalendar&view=week&cards=1&shot=1&photoId=1016&${NOW}`),
  'display-light': demo(`preset=leftRight&theme=light&shot=1&photoId=1036&${NOW}`),
  'display-announcement': demo(`preset=bigCalendar&announce=success&photoId=1015&${NOW}`),
  'display-rain': demo(`preset=bigCalendar&clock=analog&wx=rain&wxfx=rich&photoId=1039&sched=1&${NOW}`),
  'display-today': demo(`preset=today&shot=1&photoId=1015&${NOW}`),
  'display-people': demo(`preset=people&shot=1&photoId=1015&${NOW}`),
  'display-photoframe': demo(`preset=photoFrame&shot=1&photoId=1011&${NOW}`),
  'display-twoweeks': demo(`preset=twoWeeks&shot=1&photoId=1018&${NOW}`),
  'display-board': demo(`preset=board&shot=1&todo=1&msg=1&photoId=1036&${NOW}`),
  'display-bedside': demo('preset=bedside&shot=1&night=1&now=2026-10-09T21:40Z'),
  'display-simple-day': demo(`preset=simpleDay&shot=1&dayLater=1&dayFace=1&photoId=1043&${NOW}`),
  'display-high-contrast': demo(`preset=bigCalendar&contrast=1&easy=1&shot=1&photoId=1015&${NOW}`),
  'display-warning': demo(`preset=today&shot=1&warn=orange&air=1&photoId=1016&${NOW}`),
  'display-pairing': demo('pair=1', 'tablet'),
  'display-invalid-link': demo('pair=invalid'),
  'display-glass': { side: ['', '&glass=clear', '&glass=tinted', '&glass=tinted&glassTint=light', '&glass=tinted&glassTint=photo'].map((g) => demo(`preset=bigCalendar&shot=1&photoId=1016${g}&${NOW}`)), crop: 0.375 },
  'display-modern-vs-classic': { side: ['modern', 'classic'].map((x) => demo(`preset=bigCalendar&style=${x}&shot=1&photoId=1018&${NOW}`)), crop: 1 },
  'display-custom-family': demo('preset=canvas&shot=show.family&touch=0&now=2026-10-27T07:40Z'),
  'display-custom-home': demo(`preset=canvas&shot=show.home&${EVENING}`),
  'display-custom-data': demo(`preset=canvas&shot=show.data&${EVENING}`),
  'display-custom-everyday': demo('preset=canvas&shot=show.everyday&now=2026-10-15T07:20Z'),
  'display-custom-bento': demo(`preset=canvas&shot=show.bento&${EVENING}`),
  'display-custom-cinematic': demo(`preset=canvas&shot=show.cinematic&${EVENING}`),
  'display-custom-light': demo('preset=canvas&shot=show.light&theme=light&now=2026-10-15T08:40Z'),
  'display-custom-portrait': demo(`preset=canvas&shot=show.portrait&${EVENING}`, 'portrait'),
  'display-custom-places': demo(`preset=canvas&shot=places&${EVENING}`),
  'display-custom-dense': tv('dense', { config: (c) => c.screens.push(denseScreen()), settle: 9000 }),
  'display-custom-nav': tv('entrance', { config: (c) => c.screens.push(navScreen()) }),
  'display-custom-household': tv('house', { config: houseScreen }),
  'display-kitchen-live': tv('kitchen', { view: 'tablet' }),
  'display-quick-menu': tv('living-room', { do: async (p) => { await swipeDown(p); await until(p, `document.querySelector('.qm-card')`); }, after: 1500 }),
  'display-add-event': tv('living-room', { do: addEventOnScreen, after: 1200 }),
  // the picture itself, as a panel asks for it, on a grey mount
  'display-eink': { view: 'panel', panel: 'living-room' },
  'display-eink-layouts': { view: 'panel', panel: 'living-room', layouts: true },
  'display-welcome': { view: 'tv', fresh: true, url: '/', settle: 2500 },

  // ---- the admin: the whole menu, page by page
  'admin-login': admin('home', { signedOut: true }),
  'admin-home': admin('home', { displays: true, preview: true, settle: 6000 }),
  'admin-home-palette': admin('home', { do: async (p) => { await p.eval(`window.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }))`); await type(p, '[role="dialog"] input', 'night'); } }),
  'admin-layout': admin('layout', { preview: true, settle: 6000 }),
  'admin-layouts': admin('layout', { preview: true, settle: 6000, top: '#layout-presets' }),
  'admin-layout-glass': admin('layout', { preview: true, settle: 6000, top: '#layout-glass' }),
  'admin-private-link': admin('screen', { top: '#scr-link' }),
  'admin-eink': admin('eink', { settle: 4000 }),
  'admin-screens': admin('screens', { displays: true }),
  'admin-displays': admin('displays', { displays: true }),
  'admin-pairing-dialog': admin('displays', { do: async (p) => { await click(p, 'main button', 'Pair a screen'); await type(p, '[role="dialog"] input', 'K7M3QX'); } }),
  'admin-calendars-google': admin('calendars'),
  'admin-local': admin('local'),
  'admin-local-edit': admin('local', { do: (p) => click(p, '.lev__main', 'Dentist') }),
  'admin-birthdays': admin('birthdays'),
  'admin-countdowns': admin('countdowns'),
  'admin-filters': admin('filters'),
  'admin-icons': admin('icons'),
  'admin-photos': admin('photos'),
  'admin-photos-focus': admin('photos', { do: (p) => click(p, '.photo__open', 'pug-in-a-blanket.jpg'), after: 1500 }),
  'admin-photos-conflict': admin('photos', { do: uploadAgain, after: 1500 }),
  'admin-live-photos': admin('background', { config: (c) => { c.immich = { enabled: true, url: 'http://immich.local:2283', insecureTls: false }; Object.assign(living(c).background, { source: 'immich', immich: { albumIds: ALBUMS.slice(0, 2).map((a) => a.id), favoritesOnly: false }, clips: { live: 'once', videos: 'also' } }); } }),
  'admin-alerts': admin('alerts'),
  'admin-homeassistant': admin('homeassistant'),
  'admin-connections': admin('connections'),
  'admin-api': admin('api'),
  'admin-assistants': admin('assistants'),
  'admin-menu': admin('menu', { config: (c) => { c.admin = { ...c.admin, menu: OWN_MENU }; } }),
  'admin-history': admin('backups', { top: '#bk-history' }),
  'admin-backups': admin('backups', { top: '#bk-export' }),
  'admin-activity': admin('activity'),
  'admin-security': admin('security'),

  // ---- the screen editor
  'admin-builder-templates': editor((p) => click(p, 'button', 'Templates')),
  'admin-builder-palette': editor((p) => toTile(p, 'Routines')),
  'admin-builder-drag': editor(async (p) => {
    await toTile(p, 'Countdowns');
    await drag(p, center(await box(p, find('.bld-tile', 'Countdowns'))), await cell(p, 5, 4));
  }),
  'admin-builder-resize': editor(async (p) => {
    await pick(p, 'countdowns');
    const at = center(await box(p, `document.querySelector('.bld-handle')`));
    await drag(p, at, [at[0] + 110, at[1] + 70]);
  }),
  'admin-builder-inspector-style': editor(async (p) => { await pick(p, 'countdowns'); await click(p, '.bld-inspector button', 'Style'); }),
  'admin-builder-inspector-size': editor(async (p) => { await pick(p, 'countdowns'); await click(p, '.bld-inspector button', 'Size'); }),
  'admin-builder-data': editor(async (p) => { await toTile(p, 'Crypto'); await pick(p, 'market'); }, { canvas: () => dataCanvas() }),
  'admin-builder-homeassistant': editor(async (p) => { await toTile(p, 'Light'); await pick(p, 'ha.light'); }, { canvas: () => homeCanvas() }),

  // ---- on a phone
  'mobile-home': phone('home', { displays: true }),
  'mobile-home-menu': phone('home', { do: (p) => click(p, '.botbar button, nav button', 'More') }),
  'mobile-calendars': phone('calendars'),
  'mobile-private-link': phone('screen', { top: '#scr-link' }),
  'mobile-shopping': { view: 'phone', member: true, settle: 1500, do: (p) => click(p, '.l-links button, .l-links a', 'Shopping'), after: 1200 },

  // ---- the setup wizard
  'setup-1-welcome': wizard(1),
  'setup-2-password': wizard(2),
  'setup-3-location': wizard(3),
  'setup-4-calendars': wizard(4),
  'setup-5-look': wizard(5, { view: 'adminTall' }),
  'setup-6-done': wizard(6, { view: 'adminTall' }),
  'setup-mobile': wizard(3, { view: 'phone' }),
};

// ------------------------------------------------------------------ the household of the pictures, over the demo's

const living = (c) => c.screens[0];
const chore = (id, memberId, slot, emoji, title, points, days = []) => ({ id: `h_${id}`, memberId, title, emoji, days, slot, points, enabled: true });
const meal = (breakfast, lunch, dinner) => ({ breakfast, lunch, dinner });
const FAMILY_ADDRESS = 'family@example.com';
let haUrl = '';

/** What the demo leaves out: the routines, the meals, a linked Google account, Home Assistant, touch on the living room. */
function household(c) {
  const l = living(c);
  Object.assign(l.screen, { touch: true, touchEdit: true, touchMore: { menu: true, swipeCalendar: true, hold: true, meals: true } });
  Object.assign(l.background, { source: 'gallery', order: 'name', transition: 'fade', ambient: 'none' });
  l.screen.timers = true;
  c.news.feeds[0].name = 'City Herald';
  l.weather.forecastDays = 5;
  Object.assign(c.family, {
    chores: [
      chore('bed', 'm_lucia', 'morning', '🛏️', 'Make the bed', 1), chore('bag', 'm_lucia', 'morning', '🎒', 'Pack the school bag', 1), chore('home', 'm_lucia', 'afternoon', '📚', 'Homework', 3), chore('table', 'm_lucia', 'evening', '🍽️', 'Set the table', 2),
      chore('dress', 'm_mateo', 'morning', '👕', 'Get dressed', 2), chore('luna', 'm_mateo', 'morning', '🐶', 'Feed Luna', 1), chore('toys', 'm_mateo', 'evening', '🧸', 'Tidy up the toys', 2), chore('teeth', 'm_mateo', 'evening', '🪥', 'Brush teeth', 1),
    ],
    rewards: [{ id: 'w_film', title: 'Pick the Friday film', emoji: '🎬', cost: 10 }, { id: 'w_ice', title: 'Ice cream', emoji: '🍦', cost: 15 }, { id: 'w_park', title: 'Afternoon at the ball park', emoji: '🎈', cost: 40 }],
    meals: {
      ...c.family.meals, enabled: true, template: {
        1: meal('Toast with tomato', 'Lentil stew', 'Potato omelette'), 2: meal('Cereal and milk', 'Roast chicken', 'Pumpkin soup'), 3: meal('Yoghurt and fruit', 'Pasta with tomato', 'Baked salmon'),
        4: meal('Porridge', 'Chickpea curry', 'Noodle soup'), 5: meal('Pancakes', 'Rice salad', 'Homemade pizza'), 6: meal('Waffles', 'Paella', 'Fish and chips'), 0: meal('Fruit and toast', 'Roast beef', 'Croquettes'),
      },
    },
  });
  const google = (id, name, color, emoji, kind, googleCalendarId) => ({ id, type: 'google', name, googleAccount: FAMILY_ADDRESS, googleCalendarId, color, emoji, kind, enabled: true, refreshMin: 5 });
  c.calendar.sources.unshift(google('c_gfamily', 'Our plans', '#7c6cff', '🏡', 'generic', FAMILY_ADDRESS), google('c_gwork', 'Work', '#4c8dff', '💼', 'generic', 'work@group.calendar.google.com'));
  c.homeassistant = { ...c.homeassistant, enabled: true, url: haUrl };
  c.admin = { ...c.admin, firstSteps: { done: ['calendar', 'screen', 'layout', 'family'] } };
  c.todo.boards = [{ id: 'tb_shop0001', name: 'Shopping', kind: 'shopping', emoji: '🛒' }, { id: 'tb_trip0001', name: 'Madeira trip', kind: 'todo', emoji: '✈️' }];
  c.todo.items.push(...SHOPPING.map(([text, qty, unit, done = false], i) => ({ id: `t_shop${i}`, text, done, board: 'tb_shop0001', ...(qty ? { qty } : {}), ...(unit ? { unit } : {}) })), { id: 't_trip', text: 'Print the boarding passes', done: false, board: 'tb_trip0001' });
}

/** The older versions of the change history, from the newest back: when they were replaced, and what that save changed. */
const PAST = [
  [42, (c) => { living(c).screen.accent = '#4c8dff'; c.countdowns.items.pop(); }],
  [60 * 5, (c) => { living(c).layout.preset = 'twoWeeks'; living(c).calendar.showEndTime = !living(c).calendar.showEndTime; }],
  [60 * 26, (c) => { c.calendar.sources = c.calendar.sources.filter((x) => x.id !== 'c_school'); }],
  [60 * 29, (c) => { c.screens = c.screens.filter((x) => x.slug !== 'house'); }],
  [60 * 51, (c) => { c.birthdays.items = c.birthdays.items.slice(0, 5); living(c).screen.theme = 'light'; }],
];

/** [item, how many, unit]; the last ones are in the basket already. */
const SHOPPING = [['Milk', 2], ['Eggs', 6], ['Yoghurt', 4], ['Apples', 1.5, 'kg'], ['Tomatoes'], ['Chicken'], ['Pasta', 500, 'g'], ['Olive oil'], ['Washing powder'], ['Toilet paper'], ['Bananas', 0, '', true], ['Bread', 0, '', true]];

const OWN_MENU = {
  items: [
    { kind: 'group', id: 'home' }, { kind: 'heading', id: 'm_every', name: 'Every day' },
    { kind: 'page', id: 'm_week0', page: 'meals', anchor: 'meals-week', name: 'This week’s meals', emoji: '🍝' },
    { kind: 'page', id: 'm_photo', page: 'background', screen: 's_kitchen', name: 'Kitchen background', icon: 'image' },
    { kind: 'action', id: 'm_night', action: 'night-on' }, { kind: 'link', id: 'm_route', url: 'http://192.168.1.1/', name: 'Router', icon: 'wifi' },
    { kind: 'heading', id: 'house' },
    ...['calendar', 'todo', 'family', 'meals', 'media', 'alerts', 'screen', 'screens', 'info'].map((id) => ({ kind: 'group', id })), { kind: 'group', id: 'widgets', hidden: true },
    { kind: 'group', id: 'ha' }, { kind: 'group', id: 'connect' }, { kind: 'group', id: 'system' },
  ],
};

// ---- screens of cards for one picture each

let cardNo = 0;
const card = (kind, x, y, w, h, props = {}, style = undefined) => ({ id: `cv_shot${String(++cardNo).padStart(4, '0')}`, kind, pos: { zone: 'main', x, y, w, h, size: 'm' }, props, ...(style ? { style } : {}) });
const place = (name, lat) => ({ name, lat, lon: 4 });
let blank = null; // a screen with the default settings, read from the demo's config
function cardScreen(slug, name, canvas) {
  const s = structuredClone(blank);
  Object.assign(s, { id: `s_${slug}`, slug, name });
  s.layout.preset = 'canvas';
  Object.assign(s.background, { source: 'gallery', ambient: 'aurora' });
  s.canvas = { ...s.canvas, background: 'ambient', touch: true, ...canvas };
  return s;
}
function denseScreen() {
  const ha = (kind, x, y, w, h, entity, name, more = {}, style = undefined) => card(`ha.${kind}`, x, y, w, h, { entity, name, ...more }, style);
  return cardScreen('dense', 'Hallway', {
    density: 'compact', items: [
      card('clock.digital', 0, 0, 6, 3, { showDate: false, timeColor: '#ffd9a0' }), card('date', 0, 3, 6, 1, { dateColor: '#9cc8ff' }), card('weather.now', 0, 4, 6, 4), card('weather.forecast', 0, 8, 6, 3, { days: 4 }),
      card('birthdays', 0, 11, 6, 2, { max: 2 }), card('countdowns', 0, 13, 6, 3, { max: 3 }),
      card('weather.cities', 6, 0, 18, 2, { layout: 'grid', highLow: false, places: [place('Grandma’s', 41.5), place('Lake cabin', 46.2), place('Uni flat', 52.4), place('Beach house', 37), place('Ski lodge', 63.4)] }),
      card('heading', 6, 2, 6, 1, { title: 'Living room', icon: '🛋️' }), ha('climate', 6, 3, 6, 4, 'climate.living_room', 'Thermostat', { modes: ['off', 'heat', 'auto'] }),
      ha('light', 6, 7, 3, 2, 'light.tv_backlight', 'TV light'), ha('light', 9, 7, 3, 2, 'light.floor_lamp', 'Floor lamp'), ha('media', 6, 9, 6, 2, 'media_player.living_room', 'Speaker'),
      ha('sensor', 6, 11, 3, 3, 'sensor.living_temperature', 'Temperature', { sparkline: true }), ha('sensor', 9, 11, 3, 3, 'sensor.living_co2', 'CO₂', { sparkline: true, decimals: 0 }), ha('switch', 6, 14, 6, 2, 'switch.ceiling_fan', 'Ceiling fan'),
      card('heading', 12, 2, 6, 1, { title: 'Kitchen', icon: '🍳' }), ha('light', 12, 3, 6, 1, 'light.kitchen_pendants', 'Pendants'), ha('light', 12, 4, 6, 1, 'light.under_cabinet', 'Under cabinet'),
      ha('tile', 12, 5, 3, 2, 'switch.coffee_machine', 'Coffee'), ha('sensor', 15, 5, 3, 2, 'sensor.fridge_temperature', 'Fridge'), ha('cover', 12, 7, 6, 3, 'cover.kitchen_blind', 'Window blind'),
      ha('gauge', 12, 10, 3, 3, 'sensor.kitchen_humidity', 'Humidity', { decimals: 0, thresholds: [60, 75] }), ha('sensor', 15, 10, 3, 3, 'sensor.energy_today', 'Energy today'),
      card('ha.chart', 12, 13, 6, 3, { series: [{ entity: 'sensor.solar_power', label: 'Solar', color: '#ffc23d' }, { entity: 'sensor.home_power', label: 'Usage', color: '#5ad1c8' }], period: '24h', type: 'area', chartStyle: 'background' }),
      card('heading', 18, 2, 6, 1, { title: 'Outside', icon: '🌳' }), card('ha.camera', 18, 3, 6, 4, { entity: 'camera.driveway' }), ha('tile', 18, 7, 3, 2, 'binary_sensor.garden_motion', 'Garden'), ha('tile', 21, 7, 3, 2, 'binary_sensor.back_door', 'Gate'),
      ha('light', 18, 9, 3, 2, 'light.porch', 'Porch'), ha('tile', 21, 9, 3, 2, 'switch.sprinkler', 'Sprinkler'), ha('tile', 18, 11, 6, 1, 'lock.front_door', 'Front door'), card('bins', 18, 12, 6, 4),
    ],
  });
}
const navScreen = () => cardScreen('entrance', 'Entrance', {
  items: [
    card('clock.digital', 0, 0, 8, 4), card('weather.now', 8, 0, 8, 4), card('calendar.agenda', 0, 4, 16, 12, { days: 3 }),
    card('nav.button', 16, 0, 8, 4, { target: 's_kitchen', icon: '🍳' }), card('nav.button', 16, 4, 8, 4, { target: 's_house', icon: '🧺' }),
    card('nav.button', 16, 8, 8, 4, { target: living({ screens: [blank] }).id, icon: '🛋️' }), card('nav.button', 16, 12, 8, 4, { target: 'home', icon: 'i:home' }),
  ],
});

/** The demo's household screen with more room for the names of the timetable. */
function houseScreen(c) {
  const at = { 'family.shifts': [0, 0, 8, 8], 'family.timetable': [8, 0, 11, 8], moon: [19, 0, 5, 8] };
  for (const it of c.screens.find((x) => x.slug === 'house').canvas.items) if (at[it.kind]) [it.pos.x, it.pos.y, it.pos.w, it.pos.h] = at[it.kind];
}

// ---- the living room in the editor's pictures

const wallCanvas = () => ({
  background: 'photo', dim: 0.25, items: [
    card('clock.digital', 0, 0, 10, 6, {}, { surface: 'none' }), card('weather.now', 16, 0, 8, 4), card('countdowns', 16, 4, 8, 6, { max: 4 }), card('calendar.agenda', 0, 8, 8, 8, { days: 2 }), card('calendar.next', 16, 12, 8, 4),
  ],
});
const dataCanvas = () => ({
  background: 'photo', dim: 0.25, items: [
    card('market', 0, 0, 12, 8, { coins: [{ id: 'bitcoin', sym: 'BTC', name: 'Bitcoin', currency: 'eur' }], layout: 'big', chart: 'area', chartStyle: 'background', range: '30d' }), card('clock.digital', 0, 9, 10, 6, {}, { surface: 'none' }), card('weather.now', 16, 0, 8, 4), card('calendar.next', 16, 12, 8, 4),
  ],
});
const homeCanvas = () => {
  const ha = (kind, x, y, w, h, entity, name, more = {}) => card(`ha.${kind}`, x, y, w, h, { entity, name, ...more });
  return {
    background: 'ambient', touch: true, items: [
      ha('climate', 0, 0, 8, 8, 'climate.living_room', 'Thermostat', { modes: ['off', 'heat', 'auto'] }), ha('light', 8, 0, 8, 4, 'light.tv_backlight', 'TV backlight'), ha('cover', 16, 0, 8, 6, 'cover.kitchen_blind', 'Window blind'),
      ha('media', 8, 4, 8, 4, 'media_player.living_room', 'Bookshelf speaker'), card('ha.chart', 0, 8, 12, 8, { series: [{ entity: 'sensor.solar_power', label: 'Solar', color: '#ffc23d' }, { entity: 'sensor.home_power', label: 'Usage', color: '#5ad1c8' }], period: '24h', type: 'area' }),
      ha('sensor', 16, 6, 4, 4, 'sensor.living_temperature', 'Temperature', { sparkline: true }), ha('tile', 20, 6, 4, 4, 'switch.coffee_machine', 'Coffee'), card('ha.camera', 12, 10, 12, 6, { entity: 'camera.driveway' }),
    ],
  };
};

// ---- its Home Assistant (server/test/fakeHa.js)

const DAY = 24 * 3600_000;
/** One day of a value every half hour, ending now. */
const curve = (f) => Array.from({ length: 49 }, (_, i) => [Date.now() - DAY + i * 1800_000, Math.round(f((15.3 + i / 2) % 24, i) * 100) / 100]);
const sun = (h) => Math.max(0, Math.sin(((h - 7) / 12) * Math.PI));
const homeStates = () => Object.entries({
  'climate.living_room': ['heat', { friendly_name: 'Thermostat', hvac_modes: ['off', 'heat', 'cool', 'auto'], hvac_action: 'heating', current_temperature: 20.4, temperature: 21.5, min_temp: 7, max_temp: 30, target_temp_step: 0.5, supported_features: 1 }],
  'light.tv_backlight': ['on', { friendly_name: 'TV backlight', brightness: 204, rgb_color: [175, 82, 222], color_mode: 'rgb', supported_color_modes: ['rgb', 'color_temp'] }],
  'light.floor_lamp': ['on', { friendly_name: 'Floor lamp', brightness: 140, color_temp_kelvin: 2700, color_mode: 'color_temp', supported_color_modes: ['color_temp'], min_color_temp_kelvin: 2200, max_color_temp_kelvin: 6500, rgb_color: [255, 180, 107] }],
  'light.kitchen_pendants': ['on', { friendly_name: 'Pendants', brightness: 184, color_mode: 'brightness', supported_color_modes: ['brightness'] }], 'light.under_cabinet': ['off', { friendly_name: 'Under cabinet', supported_color_modes: ['brightness'] }],
  'light.porch': ['on', { friendly_name: 'Porch', brightness: 153, color_mode: 'brightness', supported_color_modes: ['brightness'] }],
  'media_player.living_room': ['playing', { friendly_name: 'Bookshelf speaker', media_title: 'Harbour Lights', media_artist: 'The Low Tides', volume_level: 0.32, supported_features: 152461 }],
  'switch.ceiling_fan': ['off', { friendly_name: 'Ceiling fan' }], 'switch.coffee_machine': ['on', { friendly_name: 'Coffee machine', device_class: 'outlet' }], 'switch.sprinkler': ['off', { friendly_name: 'Sprinkler' }],
  'cover.kitchen_blind': ['open', { friendly_name: 'Window blind', current_position: 70, supported_features: 15, device_class: 'blind' }], 'lock.front_door': ['locked', { friendly_name: 'Front door' }],
  'binary_sensor.garden_motion': ['on', { friendly_name: 'Garden', device_class: 'motion' }], 'binary_sensor.back_door': ['off', { friendly_name: 'Back door', device_class: 'door' }],
  'sensor.living_temperature': [21.4, { friendly_name: 'Living room temperature', unit_of_measurement: '°C', device_class: 'temperature', state_class: 'measurement' }], 'sensor.living_co2': [612, { friendly_name: 'CO₂', unit_of_measurement: 'ppm', device_class: 'carbon_dioxide', state_class: 'measurement' }],
  'sensor.living_humidity': [46, { friendly_name: 'Living room humidity', unit_of_measurement: '%', device_class: 'humidity', state_class: 'measurement' }],
  'sensor.fridge_temperature': [3.8, { friendly_name: 'Fridge', unit_of_measurement: '°C', device_class: 'temperature' }],
  'sensor.kitchen_humidity': [52, { friendly_name: 'Kitchen humidity', unit_of_measurement: '%', device_class: 'humidity' }], 'sensor.energy_today': [7.4, { friendly_name: 'Energy today', unit_of_measurement: 'kWh', device_class: 'energy' }],
  'sensor.solar_power': [1.6, { friendly_name: 'Solar power', unit_of_measurement: 'kW', device_class: 'power', state_class: 'measurement' }], 'sensor.home_power': [0.8, { friendly_name: 'Home power', unit_of_measurement: 'kW', device_class: 'power', state_class: 'measurement' }],
  'camera.driveway': ['idle', { friendly_name: 'Driveway' }], 'weather.home': ['partlycloudy', { friendly_name: 'Home', temperature: 22.4, humidity: 58, temperature_unit: '°C' }],
  'calendar.family': ['off', { friendly_name: 'Family' }], 'todo.shopping': ['4', { friendly_name: 'Shopping list' }],
}).map(([entity_id, [state, attributes]]) => ({ entity_id, state, attributes }));
const homeHistory = () => ({
  'sensor.living_temperature': curve((h) => 20.6 + 1.1 * Math.sin(((h - 11) / 24) * 2 * Math.PI)), 'sensor.living_co2': curve((h, i) => 520 + 160 * sun(h) + 30 * Math.sin(i)),
  'sensor.solar_power': curve((h) => 3.4 * sun(h)), 'sensor.home_power': curve((h) => 0.5 + 1.4 * Math.exp(-((h - 8) ** 2) / 2) + 1.8 * Math.exp(-((h - 20) ** 2) / 4)),
});

// ------------------------------------------------------------------ helpers of the steps

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(p, expr, what = expr, ms = 20000) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await p.eval(expr).catch((e) => {
      if (/navigated|closed|context|destroyed/i.test(String(e?.message))) return null;
      throw e;
    });
    if (v) return v;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await wait(60);
  }
}
/** The element `sel` whose text (or label) is, or starts with, `text`. */
const find = (sel, text = '') => `(() => { const n = (x) => (x.getAttribute('aria-label') || x.textContent).trim().replace(/\\s+/g, ' '); const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((x) => x.getClientRects().length); const s = ${JSON.stringify(text)}; return s ? all.find((x) => n(x) === s || x.textContent.trim() === s) ?? all.find((x) => n(x).startsWith(s) || x.textContent.trim().startsWith(s)) ?? all.find((x) => n(x).includes(s)) : all[0]; })()`;
async function click(p, sel, text = '') {
  await until(p, `!!${find(sel, text)}`, `${sel} "${text}"`);
  await p.eval(`${find(sel, text)}.click()`);
  await wait(250);
}
async function type(p, sel, text) {
  await until(p, `!!document.querySelector(${JSON.stringify(sel)})`, sel);
  await p.eval(`(() => { const i = document.querySelector(${JSON.stringify(sel)}); const set = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(i), 'value').set; set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wait(150);
}
/** Put a card at the top of the page, under the bar. */
const toTop = (p, sel, gap = 84) => p.eval(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) throw new Error('no ' + ${JSON.stringify(sel)}); window.scrollBy({ top: e.getBoundingClientRect().top - ${gap}, behavior: 'instant' }); })()`);
const mouse = (p, type, x, y, more = {}) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, ...more });
const box = (p, expr) => p.eval(`(() => { const b = (${expr}).getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })()`);
async function openEditor(p) {
  await click(p, 'button', 'Open editor');
  await until(p, `document.querySelector('.bld-frame')`);
  await wait(4500);
}
/** A card of the editor by its kind: the overlay has them in the order of the canvas. */
async function pick(p, kind) {
  const id = await p.eval(`fetch('/api/admin/config').then((r) => r.json()).then((c) => c.screens[0].canvas.items.find((x) => x.kind === ${JSON.stringify(kind)}).id)`);
  const [x, y] = center(await box(p, `document.querySelector('.bld-it[data-id="${id}"]')`));
  await mouse(p, 'mousePressed', x, y);
  await mouse(p, 'mouseReleased', x, y);
  await until(p, `document.querySelector('.bld-item')`);
  await wait(500);
}
/** Bring a tile of the palette into sight. */
async function toTile(p, name) {
  await until(p, `!!${find('.bld-tile', name)}`, name);
  await p.eval(`${find('.bld-tile', name)}.scrollIntoView({ block: 'center', behavior: 'instant' })`);
  await wait(300);
}
/** The middle of a cell of the editor's grid. */
async function cell(p, col, row) {
  const b = await box(p, `document.querySelector('.bld-screen')`);
  return [b.x + (b.w * (col + 0.5)) / 24, b.y + (b.h * (row + 0.5)) / 16];
}
/** Drag and stay there, with the button down. */
async function drag(p, [x0, y0], [x1, y1]) {
  await mouse(p, 'mousePressed', x0, y0);
  for (let i = 1; i <= 12; i++) {
    await mouse(p, 'mouseMoved', x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12);
    await wait(30);
  }
  await wait(500);
}
/** Upload a photo the gallery already has. */
async function uploadAgain(p) {
  await p.eval(`(async () => {
    const [photo] = await (await fetch('/api/admin/photos')).json().then((r) => r.photos ?? r);
    const blob = await (await fetch(photo.url)).blob();
    const dt = new DataTransfer();
    dt.items.add(new File([blob], photo.file, { type: 'image/jpeg' }));
    const input = document.querySelector('.dropzone input[type="file"], input[type="file"]');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  })()`);
  await until(p, `document.querySelector('[role="dialog"]')`);
}
const center = (b) => [b.x + b.w / 2, b.y + b.h / 2];
const touch = (p, type, x, y) => p.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
async function tap(p, expr) {
  await until(p, `!!(${expr})`, expr);
  const [x, y] = center(await box(p, expr));
  await touch(p, 'touchStart', x, y);
  await touch(p, 'touchEnd', x, y);
  await wait(700);
}
async function swipeDown(p) {
  await touch(p, 'touchStart', 960, 4);
  for (let y = 40; y <= 640; y += 40) {
    await touch(p, 'touchMove', 960, y);
    await wait(16);
  }
  await touch(p, 'touchEnd', 960, 640);
}
/** A new event on the screen, half typed. */
async function addEventOnScreen(p) {
  await tap(p, `[...document.querySelectorAll('[data-tday="2026-10-14"]')].find((x) => x.getClientRects().length)`);
  await tap(p, find('#cal-sheet button', 'Add event'));
  await until(p, `document.querySelector('.ee-title input')`);
  await p.eval(`document.querySelector('.ee-title input').focus()`);
  await p.send('Input.insertText', { text: 'Judo with Mateo' });
}

/** Go to step `n` of the setup wizard, filling in the ones before it (and this one). */
async function walk(p, n) {
  await until(p, `document.querySelector('.wz-progress')`);
  const next = async () => {
    await wait(400);
    await click(p, '.wz-actions button, .wz-foot button, button', 'Next');
    await wait(900);
  };
  for (let i = 1; i < n; i++) {
    await fill(p, i);
    if (i === 5) await click(p, 'button', 'Finish');
    else await next();
  }
  await fill(p, n);
  await wait(900);
}
async function fill(p, step) {
  if (step === 2) {
    await type(p, 'input[autocomplete="new-password"]', 'sunny-kitchen-lemon');
    await p.eval(`(() => { const i = document.querySelectorAll('input[autocomplete="new-password"]')[1]; const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(i, 'sunny-kitchen-lemon'); i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  } else if (step === 3) {
    await type(p, '.search-row input', 'Lisbon');
    await click(p, '.search-row button', 'Search');
    await click(p, '.geo-result');
    await click(p, 'button', '°C');
  }
}

// ------------------------------------------------------------------ the servers

/** The clock on START, for the servers, the pages and this process (its Home Assistant). It goes on from there. */
const CLOCK = `(() => { const off = ${START} - ${Date.now()}; const R = Date; globalThis.Date = class Date extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + off); } static now() { return R.now() + off; } }; })();`;

/**
 * What every server of the script starts with (NODE_OPTIONS --import): the clock on START, a made-up forecast and headlines
 * instead of today's, and session cookies without a date, which Chrome (on the real clock) would throw away.
 */
const PRELOAD = `
${CLOCK}
const { OutgoingMessage } = await import('node:http');
const setHeader = OutgoingMessage.prototype.setHeader;
OutgoingMessage.prototype.setHeader = function (k, v) {
  return setHeader.call(this, k, /^set-cookie$/i.test(k) ? [v].flat().map((c) => c.replace(/;\\s*(expires|max-age)=[^;]*/gi, '')) : v);
};
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const json = (x) => new Response(JSON.stringify(x), { headers: { 'content-type': 'application/json' } });
const temp = (h) => 18.5 + 4.5 * Math.sin(((h - 9) / 24) * 2 * Math.PI);
// further north it is colder, and the sky another
const warmer = (lat, w) => {
  const d = Math.round((lat - 38.7) * 0.9);
  if (!d) return w;
  for (const part of [w.current, w.hourly, w.daily]) for (const k of Object.keys(part)) if (/temperature/.test(k)) part[k] = [part[k]].flat().map((x) => x - d);
  w.current = Object.fromEntries(Object.entries(w.current).map(([k, v]) => [k, [v].flat()[0]]));
  w.current.weather_code = [2, 3, 61, 1, 45][Math.abs(d) % 5];
  return w;
};
const CODES = [2, 1, 0, 61, 3, 1, 2, 0], H = Array.from({ length: 8 * 24 }, (_, i) => i);
const forecast = (u) => json(warmer(Number(new URL(u).searchParams.get('latitude')), {
  utc_offset_seconds: 3600, timezone: 'Europe/Lisbon',
  current: { temperature_2m: 22.4, relative_humidity_2m: 58, apparent_temperature: 22.1, is_day: 1, weather_code: 2, wind_speed_10m: 14, wind_direction_10m: 310, wind_gusts_10m: 26, pressure_msl: 1017, uv_index: 3.4 },
  hourly: {
    time: H.map((h) => day(Math.floor(h / 24)) + 'T' + String(h % 24).padStart(2, '0') + ':00'), temperature_2m: H.map((h) => temp(h % 24)), weather_code: H.map((h) => CODES[Math.floor(h / 24)]),
    precipitation_probability: H.map((h) => (Math.floor(h / 24) === 3 ? 70 : 5)), is_day: H.map((h) => +(h % 24 > 7 && h % 24 < 19)), wind_speed_10m: H.map((h) => 9 + (h % 12)), wind_gusts_10m: H.map((h) => 18 + (h % 14)), wind_direction_10m: H.map(() => 310),
  },
  daily: {
    time: CODES.map((_, i) => day(i)), weather_code: CODES, temperature_2m_max: [23, 24, 26, 19, 20, 22, 23, 25], temperature_2m_min: [14, 15, 16, 14, 13, 13, 14, 15], precipitation_probability_max: [5, 0, 0, 75, 20, 5, 10, 0],
    wind_speed_10m_max: [22, 18, 15, 34, 25, 20, 18, 16], sunrise: CODES.map((_, i) => day(i) + 'T07:36'), sunset: CODES.map((_, i) => day(i) + 'T19:09'), uv_index_max: [4, 4, 5, 2, 3, 4, 4, 5],
  },
}));
const NEWS = ['City expands metro network with four new stations', 'Hundreds join the weekend beach clean-up', 'New reading rooms open at the central library'];
const news = () => new Response('<?xml version="1.0"?><rss version="2.0"><channel><title>City Herald</title>' + NEWS.map((x, i) => '<item><title>' + x + '</title><guid>n' + i + '</guid><pubDate>' + new Date(Date.now() - i * 36e5).toUTCString() + '</pubDate></item>').join('') + '</channel></rss>', { headers: { 'content-type': 'application/rss+xml' } });
const at = (d, h) => ({ dateTime: day(d) + 'T' + h + ':00+01:00' });
const GOOGLE = { 'family%40example.com': [['Parents evening', 4, '18:00', '19:00'], ['Swimming gala', 9, '10:00', '12:30']], work: [['Client call', 0, '11:00', '11:30'], ['Quarterly review', 6, '15:00', '16:00']] };
const google = (u) => json(u.includes('calendarList') ? { items: [{ id: 'family@example.com', summary: 'Our plans', primary: true, accessRole: 'owner', backgroundColor: '#7c6cff' }, { id: 'work@group.calendar.google.com', summary: 'Work', accessRole: 'owner', backgroundColor: '#4c8dff' }, { id: 'club@group.calendar.google.com', summary: 'Climbing club', accessRole: 'reader', backgroundColor: '#ff9f1c' }] }
  : { timeZone: 'Europe/Lisbon', items: (GOOGLE[u.includes('work') ? 'work' : 'family%40example.com']).map(([summary, d, a, b], i) => ({ id: 'g' + i, status: 'confirmed', summary, start: at(d, a), end: at(d, b) })) });
const get = globalThis.fetch;
globalThis.fetch = (url, init) => {
  const u = String(url?.url ?? url);
  return u.startsWith('https://api.open-meteo.com/') ? Promise.resolve(forecast(u)) : u.startsWith('https://www.googleapis.com/calendar/') ? Promise.resolve(google(u)) : u.includes('nasa.gov/') ? Promise.resolve(news()) : get(url, init);
};
`;
const env = {
  ...process.env, NODE_OPTIONS: `--import=data:text/javascript,${encodeURIComponent(PRELOAD)}`,
  MARCO_UPDATE_CHECK: '0', LAN_ADDRESS: '192.168.1.50',
  GOOGLE_CLIENT_ID: 'demo.apps.googleusercontent.com', GOOGLE_CLIENT_SECRET: 'demo', MICROSOFT_CLIENT_ID: 'demo', MICROSOFT_CLIENT_SECRET: 'demo',
};
const children = new Set();
process.once('exit', () => children.forEach((c) => c.kill('SIGKILL')));
async function serve(script, argv, port, more = {}) {
  const child = spawn(process.execPath, [path.join(ROOT, script), ...argv], { cwd: ROOT, env: { ...env, ...more }, stdio: ['ignore', 'pipe', 'inherit'] });
  children.add(child);
  let log = '';
  child.stdout.on('data', (d) => (log += d));
  const end = Date.now() + 120_000;
  for (;;) {
    if (child.exitCode !== null) throw new Error(`${script} ended:\n${log}`);
    if (await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false)) break;
    if (Date.now() > end) throw new Error(`${script} did not start:\n${log}`);
    await wait(200);
  }
  return {
    log: () => log,
    close: () => new Promise((r) => {
      child.once('exit', () => { children.delete(child); r(); });
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 4000).unref();
    }),
  };
}

// ------------------------------------------------------------------ the browser

/** Addresses of this machine as a home would have them. */
const REWRITE = [
  [/http:\/\/127\.0\.0\.1:\d+\/(\w+)\.ics/g, 'https://calendars.example.com/$1.ics'],
  [/http:\/\/127\.0\.0\.1:\d+/g, 'http://homeassistant.local:8123'],
  [/127\.0\.0\.1/g, '192.168.1.42'],
];
/** What services that are not there would answer. */
const ALBUMS = [['Summer 2026', 214, '2026-07-01', '2026-08-31'], ['Family', 1280, '2019-01-02', '2026-10-04'], ['Luna', 96, '2023-05-02', '2026-09-20']]
  .map(([name, count, start, end], i) => ({ id: `0f0f0f0f-0000-4000-8000-00000000000${i}`, name, count, cover: null, shared: false, start, end }));
const MOCK = {
  '/immich/albums': ALBUMS,
  '/immich/key': { saved: true, last4: '7Qx2', otherUrl: false },
};

async function openPage(browser, shot) {
  const v = VIEWS[shot.view];
  const p = await browser.page('about:blank', v);
  await p.send('Emulation.setDeviceMetricsOverride', { width: v.width, height: v.height, deviceScaleFactor: v.scale, mobile: shot.view === 'phone', screenWidth: v.width, screenHeight: v.height });
  if (shot.view === 'phone' || (shot.screen && !shot.device)) await p.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await p.send('Emulation.setTimezoneOverride', { timezoneId: 'Europe/Lisbon' });
  await p.send('Emulation.setLocaleOverride', { locale: 'en-GB' });
  await p.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
  await p.send('Emulation.setFocusEmulationEnabled', { enabled: true });
  await p.send('Network.enable');
  await p.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `${CLOCK} try { localStorage.setItem('calendar-admin.lang', 'en'); localStorage.setItem('calendar-admin.theme', 'dark'); localStorage.setItem('calendar-admin.preview', '${shot.preview ? 1 : 0}'); } catch {}`,
  });
  // this machine's addresses, as a home would have them
  await p.send('Fetch.enable', { patterns: [{ urlPattern: '*/api/admin/*', requestStage: 'Response' }] });
  p.on(async ({ method, params }) => {
    if (method !== 'Fetch.requestPaused') return;
    const { requestId, request, responseStatusCode: responseCode, responseHeaders = [] } = params;
    try {
      const mock = Object.entries(MOCK).find(([k]) => request.method === 'GET' && request.url.includes(k));
      const type = responseHeaders.find((h) => /^content-type$/i.test(h.name))?.value ?? '';
      if (!mock && !type.includes('json')) return await p.send('Fetch.continueResponse', { requestId });
      let text = JSON.stringify(mock?.[1]);
      if (!mock) {
        const b = await p.send('Fetch.getResponseBody', { requestId });
        text = b.base64Encoded ? Buffer.from(b.body, 'base64').toString() : b.body;
        for (const [re, to] of REWRITE) text = text.replace(re, to);
        // the TV and the tablet that Connected devices lists each have an address of their own
        if (/\/api\/admin\/displays$/.test(request.url)) {
          const x = JSON.parse(text);
          x.displays?.forEach((d) => { d.ip = d.clientId === 'living-room-pi' ? '192.168.1.51' : '192.168.1.52'; });
          text = JSON.stringify(x);
        }
      }
      await p.send('Fetch.fulfillRequest', {
        requestId, responseCode: mock ? 200 : responseCode, body: Buffer.from(text).toString('base64'),
        responseHeaders: [...responseHeaders.filter((h) => !/^content-(length|encoding|type)$/i.test(h.name)), { name: 'Content-Type', value: 'application/json' }],
      });
    } catch (err) {
      if (args.includes('--debug')) console.error(request.url, err.message);
    }
  });
  return p;
}

/** Fonts and pictures are in and nothing is loading. */
const READY = `document.readyState === 'complete' && document.fonts.status === 'loaded' && [...document.images].filter((i) => i.getClientRects().length && i.loading !== 'lazy').every((i) => i.complete) && ![...document.querySelectorAll('.boot, .spinner, .shimmer, .skeleton')].some((e) => e.getClientRects().length)`;

/** A client of the server's API that is signed in to the admin (from this process, with its own cookie). */
async function connect(base) {
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(`${base}${url}`, { method, headers: { 'content-type': 'application/json', 'x-requested-with': 'fetch', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
    const set = r.headers.getSetCookie();
    if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${url}: ${r.status} ${text.slice(0, 800)}`);
    return text ? JSON.parse(text) : null;
  };
  await call('POST', '/api/auth/login', { password: PASSWORD });
  return { call, cookies: () => cookie.split('; ').map((c) => ({ name: c.slice(0, c.indexOf('=')), value: c.slice(c.indexOf('=') + 1), url: BASE })) };
}

async function picture(browser, name, shot, house) {
  const p = await openPage(browser, shot);
  try {
    if (/^\/admin/.test(shot.url) && !shot.fresh && !shot.signedOut) await p.send('Network.setCookies', { cookies: house.cookies() });
    const url = shot.screen ? `${house.link(shot.screen)}?soft=0&lite=0&marquee=0&rotate=0` : shot.member ? house.member : shot.url;
    await p.send('Page.navigate', { url: `${shot.fresh ? 'http://marco.local:3000' : BASE}${url}` });
    await wait(500);
    await until(p, READY, `${name} to load`, 45000);
    await wait(shot.settle ?? 1500);
    if (shot.top) await toTop(p, shot.top);
    await shot.do?.(p);
    await until(p, READY, `${name} to be ready`, 30000);
    // what a script pressed keeps a focus ring that a mouse or a finger would not leave
    await p.eval(`(() => { const e = document.activeElement; if (e && !e.matches('input, textarea, select, iframe')) e.blur(); })()`);
    await wait(shot.after ?? 500);
    const bad = p.errors().map((e) => e.params?.exceptionDetails?.exception?.description ?? '').filter(Boolean);
    if (bad.length) console.warn(`${name}: ${bad[0].slice(0, 300)}`);
    return await p.screenshot();
  } catch (err) {
    // what it was looking at, to fix the row
    const file = path.join(os.tmpdir(), `${name}.failed.png`);
    fs.writeFileSync(file, await p.screenshot());
    throw new Error(`${err.message} (${file})`);
  } finally {
    await p.close();
  }
}

/** The demo's data as the pictures want it, for a server of our own beside the demo's (which goes on serving its calendars). */
function prepare(dir) {
  const file = (f) => path.join(dir, f);
  const read = (f) => JSON.parse(fs.readFileSync(file(f), 'utf8'));
  const c = read('config.json');
  blank = structuredClone(c.screens[0]);
  household(c);
  fs.writeFileSync(file('config.json'), JSON.stringify(c));
  fs.rmSync(file('backups'), { recursive: true, force: true });
  fs.mkdirSync(file('backups'));
  const old = structuredClone(c);
  PAST.forEach(([min, undo], i) => {
    undo(old);
    old.revision = c.revision - i - 1;
    fs.writeFileSync(file(`backups/config-${new Date(START - min * 60_000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}-r${old.revision}-save.json`), JSON.stringify(old));
  });
  fs.readdirSync(file('photos')).filter((f) => f.endsWith('.jpg')).forEach((f, i) => fs.utimesSync(file(`photos/${f}`), new Date(START - i * DAY), new Date(START - i * DAY)));
  const s = read('secrets.json');
  const scope = 'https://www.googleapis.com/auth/calendar.readonly';
  s.google.accounts[FAMILY_ADDRESS] = { name: 'The family', picture: '', access_token: 'demo', refresh_token: 'demo', expiry: START + 30 * DAY, scope };
  s.homeassistant = { token: HA_TOKEN, url: haUrl };
  fs.writeFileSync(file('secrets.json'), JSON.stringify(s));
}

async function main() {
  const names = Object.keys(SHOTS).filter((n) => !opt('only') || opt('only').split(',').some((x) => n.startsWith(x)));
  if (args.includes('--list')) {
    for (const n of names) {
      const v = VIEWS[(SHOTS[n].side?.[0] ?? SHOTS[n]).view];
      console.log(`${n.padEnd(34)}${v.width * v.scale}x${v.height * v.scale}`);
    }
    return;
  }
  const { default: sharp } = await import('sharp');
  const { launchChrome } = await import('../server/test/browser.js');
  const { fakeHa } = await import('../server/test/fakeHa.js');
  fs.mkdirSync(OUT, { recursive: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-shots-'));
  const [demoData, data] = [path.join(dir, 'demo'), path.join(dir, 'data')];
  (0, eval)(CLOCK);
  const demoServer = await serve('scripts/demo.js', ['--port', String(PORT), '--data', demoData], PORT);
  fs.cpSync(demoData, data, { recursive: true });
  const ha = await fakeHa({ token: HA_TOKEN, states: homeStates(), history: homeHistory() });
  haUrl = ha.url;
  prepare(data);
  ha.state.cameraJpeg = ha.state.picture = await sharp(path.join(data, 'photos', 'canoe.jpg')).resize(960, 540).jpeg().toBuffer();
  /** The household's server on a copy of its data, so what one picture needs leaves no trace in the next one. */
  const start = async (change) => {
    const mine = path.join(dir, 'now');
    fs.rmSync(mine, { recursive: true, force: true });
    fs.cpSync(data, mine, { recursive: true, preserveTimestamps: true });
    if (change) {
      const file = path.join(mine, 'config.json');
      const c = JSON.parse(fs.readFileSync(file, 'utf8'));
      change(c);
      fs.writeFileSync(file, JSON.stringify(c));
    }
    const server = await serve('server/index.js', [], PORT + 1, { DATA_DIR: mine, PORT: String(PORT + 1), NODE_ENV: 'production' });
    const { call, cookies } = await connect(`http://127.0.0.1:${PORT + 1}`);
    for (const [memberId, delta] of [['m_lucia', 12], ['m_mateo', 8]]) await call('POST', '/api/admin/family/adjust', { memberId, delta, note: 'Last week' });
    for (const choreId of ['h_bed', 'h_bag', 'h_dress']) await call('POST', '/api/admin/family/toggle', { choreId, done: true });
    const dad = await call('POST', '/api/admin/family-access', { name: 'Dad', memberId: 'm_dad', perms: { message: true, privacy: true, night: true, todo: true, lists: true, events: true } });
    const { links } = await call('GET', '/api/admin/display-links');
    const ink = async (slug, layouts = false) => {
      const { screenId } = links.find((x) => x.slug === slug);
      if (layouts) {
        // every layout of the e-ink image, two by two, on the same grey
        const cookie = cookies().map((c) => `${c.name}=${c.value}`).join('; ');
        const tiles = [];
        for (const [i, { id }] of EINK_DESIGNS.entries()) {
          const r = await fetch(`http://127.0.0.1:${PORT + 1}/api/admin/eink/${screenId}/image?width=800&height=480&design=${id}`, { headers: { cookie } });
          if (!r.ok) throw new Error(`e-ink ${id}: ${r.status}`);
          tiles.push({ input: await sharp(Buffer.from(await r.arrayBuffer())).png().toBuffer(), left: 24 + (i % 2) * 824, top: 24 + Math.floor(i / 2) * 504 });
        }
        return sharp({ create: { width: 1672, height: 24 + Math.ceil(tiles.length / 2) * 504, channels: 3, background: '#8a8d92' } }).composite(tiles).png().toBuffer();
      }
      const { screens } = await call('POST', `/api/admin/eink/${screenId}/key`, {});
      const r = await fetch(`http://127.0.0.1:${PORT + 1}${screens.find((x) => x.screenId === screenId).path}?width=800&height=480`);
      if (!r.ok) throw new Error(`e-ink: ${r.status}`);
      return sharp(Buffer.from(await r.arrayBuffer())).extend({ top: 24, bottom: 24, left: 24, right: 24, background: '#8a8d92' }).png().toBuffer();
    };
    return { close: server.close, cookies, ink, member: dad.link.path, link: (slug) => links.find((x) => x.slug === slug).path };
  };
  process.env.LANGUAGE = 'en_GB'; // the date fields of the admin are drawn by Chrome in its own language
  const browser = await launchChrome(undefined, { gl: true, online: true, args: [`--host-resolver-rules=MAP ${HOST} 127.0.0.1:${PORT + 1}, MAP marco.local:3000 127.0.0.1:${PORT + 2}`, '--lang=en-GB'] });
  const failed = [];
  let server = null; // the one of the household nobody changed
  try {
    for (const name of names) {
      const shot = SHOTS[name];
      const own = shot.config || shot.displays || /history|activity/.test(name);
      const open = [];
      let house = null, fresh = null;
      try {
        if (own || !server) {
          await server?.close();
          server = house = await start(shot.config);
          if (own) server = null;
        } else house = server;
        if (shot.displays) {
          for (const [screen, client] of [['living-room', 'living-room-pi'], ['kitchen', 'kitchen-tablet']]) {
            const p = await openPage(browser, { view: 'tv', screen, device: true });
            open.push(p);
            await p.send('Page.navigate', { url: `${BASE}${house.link(screen)}?lite=1&client=${client}` });
          }
          await wait(9000); // their first heartbeat
        }
        if (shot.fresh) {
          const empty = path.join(dir, 'fresh');
          fs.rmSync(empty, { recursive: true, force: true });
          fresh = await serve('server/index.js', [], PORT + 2, { DATA_DIR: empty, PORT: String(PORT + 2), NODE_ENV: 'production' });
        }
        const png = [];
        for (const one of shot.side ?? [shot]) png.push(one.panel ? await house.ink(one.panel, one.layouts) : await picture(browser, name, one, house));
        const { quality } = VIEWS[(shot.side?.[0] ?? shot).view];
        const file = path.join(OUT, `${name}.webp`);
        await (shot.side ? await sideBySide(sharp, png, shot.crop) : sharp(png[0])).webp({ quality, effort: 6 }).toFile(file);
        console.log(`${name}.webp  ${Math.round(fs.statSync(file).size / 1024)} KB`);
      } catch (err) {
        failed.push(name);
        console.error(`${name}: ${err.message}`);
      } finally {
        for (const p of open) await p.close();
        await fresh?.close();
        if (own) await house?.close();
      }
    }
  } finally {
    await browser.close();
    await server?.close();
    await demoServer.close();
    await ha.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  if (failed.length) {
    console.error(`\nNot taken: ${failed.join(', ')}`);
    process.exitCode = 1;
  }
}

/** Several screens in one picture, 1920 wide: the left `crop` of each, side by side. */
async function sideBySide(sharp, pngs, crop) {
  const gap = 24, w = Math.floor((1920 - gap * (pngs.length - 1)) / pngs.length);
  const parts = [];
  for (const [i, png] of pngs.entries()) {
    const m = await sharp(png).metadata();
    parts.push({ input: await sharp(png).extract({ left: 0, top: 0, width: Math.round(m.width * crop), height: m.height }).resize(w).png().toBuffer(), left: i * (w + gap), top: 0 });
  }
  const { height } = await sharp(parts[0].input).metadata();
  return sharp(await sharp({ create: { width: 1920, height, channels: 3, background: '#101014' } }).composite(parts).png().toBuffer());
}

// ------------------------------------------------------------------ --check

/** Pictures that comments on GitHub show: no page of the docs links to them, and they have to stay. */
const ON_GITHUB = ['docs/media/changes/', 'docs/screenshots/prices/'];

/** The anchors GitHub gives the headings of a Markdown text. */
function anchors(text) {
  const seen = new Map(), out = new Set();
  for (const [, title] of text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/^#{1,6} +(.+?)\s*$/gm)) {
    const slug = title.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().replace(/[^\p{L}\p{N}\p{M}_ -]/gu, '').replace(/ /g, '-');
    const n = seen.get(slug) ?? 0;
    seen.set(slug, n + 1);
    out.add(n ? `${slug}-${n}` : slug);
  }
  for (const [, id] of text.matchAll(/<a id="([^"]+)">/g)) out.add(id);
  return out;
}

function check() {
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter((f) => f && fs.existsSync(path.join(ROOT, f)));
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const heads = Object.fromEntries(files.filter((f) => f.endsWith('.md')).map((f) => [f, anchors(read(f))]));
  const problems = [], used = new Set();
  for (const f of files.filter((x) => /\.(md|tsx?|m?js|ya?ml|sh|example|kt|py|json)$/.test(x))) {
    const text = read(f);
    // relative links of the docs, and the whole addresses of the docs that the app, the scripts and the docs give
    const links = f.endsWith('.md') ? [...text.replace(/^```[\s\S]*?^```/gm, '').matchAll(/\]\(<?([^)\s>]+)>?\)|(?:src|srcset|href)="([^"]+)"/g)].map((m) => m[1] ?? m[2]).filter((l) => !/^[a-z]+:/i.test(l)).map((l) => [l, path.posix.dirname(f)]) : [];
    for (const m of text.matchAll(/github(?:usercontent)?\.com\/mr-reb00t\/marco\/(?:(?:blob|raw)\/)?main\/([\w./-]+(?:#[\w-]+)?)/g)) links.push([m[1].replace(/\.$/, ''), '.']);
    for (const [link, from] of links) {
      const [file, hash] = link.split('#');
      const to = file ? path.posix.normalize(path.posix.join(from, file)) : f;
      if (!fs.existsSync(path.join(ROOT, to))) problems.push(`${f}: ${link} does not exist`);
      else if (hash && heads[to] && !heads[to].has(hash)) problems.push(`${f}: ${link} has no such heading`);
      used.add(to);
    }
    for (const m of text.matchAll(/docs\/(?:media|screenshots)\/[\w./-]+\.\w+/g)) used.add(m[0]);
  }
  for (const f of files) if (/^docs\/(media|screenshots)\//.test(f) && !used.has(f) && !ON_GITHUB.some((d) => f.startsWith(d))) problems.push(`${f}: nothing links to it`);
  const made = new Set(Object.keys(SHOTS).map((n) => `docs/screenshots/${n}.webp`));
  for (const f of files) if (/^docs\/screenshots\/[^/]+$/.test(f) && !made.has(f)) problems.push(`${f}: this script does not take it`);
  for (const p of problems) console.error(p);
  console.log(problems.length ? `${problems.length} problems` : `The ${used.size} files and headings the docs link to exist, and every picture is linked.`);
  process.exitCode = problems.length ? 1 : 0;
}

if (args.includes('--check')) check();
else await main();
