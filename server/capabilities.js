// Capability block for GET /api/health. The admin and the display read it to decide which sections,
// actions and limits apply. Marco Cloud answers the same shape with its own values; a server that sends
// no `features` field is treated as having every feature on.
import { googleConfigured, googleLoginEnabled } from './google.js';
import { getConfig } from './store.js';
import { microsoftConfigured } from './microsoft.js';
import { CODE_LENGTH } from './pairing.js';
import { runsAsHaApp } from './haApp.js';

/** Every feature key, in the order docs/API.md lists them. */
export const FEATURE_KEYS = Object.freeze([
  'homeassistant', 'news', 'customCss', 'htmlOverlay', 'gallery', 'schedules', 'announcements', 'displayCommands',
  'openDisplayAccess', 'insecureTls', 'googleCalendar', 'googleLogin', 'passwordLogin', 'apiTokens',
  'webhooks', 'backups', 'importExport', 'includeSecrets', 'activity', 'setupWizard', 'status', 'accountMenu',
  'microsoftCalendar', 'updates', 'feedback', 'privacy', 'doorbell', 'doorbellLive', 'carousels', 'immich',
  'family', 'widgets', 'webWidgets', 'priceWidgets', 'familyPhotos', 'twoFactor', 'accountSettings', 'screenBuilder',
  'valueHooks', 'tokenScopes', 'stockQuotes', 'familyAccess', 'spotify', 'sourceRefresh', 'photoSources', 'commute',
  'kioskPower', 'mealie', 'videos', 'eventNotes', 'cameras', 'camerasLan', 'caldav', 'calendarWrite', 'calendarWriteAccounts', 'calendarFeed', 'configHistory', 'ownLists', 'touchActions', 'touchPin', 'timers',
  'designGallery', 'haIntegration', 'haApp', 'guestWifi', 'bins', 'notes', 'shifts',
  'timetable',
  'weatherWarnings', 'airQuality', 'reminders', 'watch',
  'eventImport', 'mcp',
  'photoFolders', 'mqtt', 'eink', 'ambientVideo', 'doorbellWindow',
]);

/** Feature flags of a self-hosted server: all on (`updates` too: the update banner and settings), Google and
 *  Microsoft follow their credentials, no account menu and no feedback form (that one reaches Marco Cloud's team).
 *  `doorbell` is the ring overlay and its hook; `doorbellLive` says the frames are a live camera picture proxied
 *  from Home Assistant (a server without it serves the latest uploaded snapshot instead). `carousels`: several
 *  screens in a loop on one TV (config.carousels, server/core/carousels.js). `immich` is the Immich
 *  photo source (server/immich.js), which needs a server on the same network as the library. `family` is Familia:
 *  members, routines with stars, rewards, meals, the kids layouts and the family page on the phone (server/family.js).
 *  `widgets` are images on screens (config.widgets); `webWidgets` adds web pages in a sandboxed frame;
 *  `priceWidgets` the electricity price card (server/prices.js). `familyPhotos`: profile photos of the family members
 *  (POST /api/admin/family/photos, GET /media/avatars/<id>; server/familyPhotos.js). `twoFactor`: two-step sign-in
 *  with an authenticator app for the admin (server/twofactor.js; Marco Cloud has its own on the account page).
 *  `accountSettings` (always off here): the account settings of a Marco Cloud account on the admin's account page.
 *  `screenBuilder`: Personalizado, the screen builder (layout 'canvas', server/core/canvasCore.js). `valueHooks`:
 *  POST /api/hooks/values and the Valor card (server/values.js); `tokenScopes`: what each API token may do
 *  (core/valuesCore.js TOKEN_SCOPES); `stockQuotes`: the Bolsa card can get quotes (here with the owner's own Finnhub
 *  key, saved from the card). `familyAccess`: each person's own dashboard on the phone (/my) with the controls the
 *  admin allows (server/familyAccess.js). `spotify`: "now playing" with the household's own Spotify app
 *  (server/nowPlaying.js). `htmlOverlay`: the owner's HTML drawn over a whole screen (screen.overlays, core/decorCore.js). `sourceRefresh`: manual calendar
 *  downloads on Admin > Estado with server-side cooldowns (POST /api/admin/status/refresh, calendars.js refreshNow).
 *  `photoSources`: a Personalizado photo card or sidebar photo may have its own photos (GET /api/photos?for=,
 *  core/photoSource.js).
 *  `commute`: the commute widget, live travel times from Google with the owner's own Maps key (server/commute.js).
 *  `kioskPower`: the "Salir del kiosko" and "Apagar" cards of Personalizado, for a screen on the computer that runs the
 *  server (routes/power.js; whether this install can do them is GET /api/display/power's answer).
 *  `mealie`: the week's meals from a Mealie server on the same network (server/mealie.js), like Immich.
 *  `videos`: the video library, the Vídeos layout and the Vídeo card (server/videos.js; Marco Cloud has none).
 *  `eventNotes`: the notes of iCal, Google and Microsoft events reach touch screens, with a switch per calendar
 *  (calendar.sources[].notes, core/eventNotes.js).
 *  `cameras`: Marco's own cameras (#57, config.cameras, /api/admin/cameras/*, server/cameras.js) for the Cámara card
 *  and the doorbell. `camerasLan`: every camera type and address (MJPEG, go2rtc, the home network); without it only
 *  snapshot cameras on public https addresses (Marco Cloud).
 *  `guestWifi`, `bins`, `notes`, `shifts`, `timetable`: the household cards (GET /api/display/house, server/house.js,
 *  core/houseCore.js) and their pages: the guest wifi's QR, the bins and their reminder, the notes a finger draws on,
 *  the work shifts and the school timetable. Nothing in them needs the home network. `caldav`: CalDAV calendars (server/caldav.js).
 *  `calendarWrite`: adding and changing events from touch screens and phones, also in the connected calendars the owner
 *  allows (server/calendarWrite.js). `calendarWriteAccounts`: also in Google and
 *  Microsoft calendars (Marco Cloud only reads those). `calendarFeed`: the private iCal link of Marco's own calendar (server/calendarFeed.js).
 *  `photoFolders`: photos from a folder of this machine or a WebDAV server (server/photoFolders.js). `mqtt`: the state of
 *  the screens on the household's MQTT broker, and orders from it (server/mqtt.js). `eink`: a picture of a screen for
 *  e-ink panels at an address of its own (server/eink.js).
 *  `ambientVideo`: a video behind the calendar as an ambient effect (background.ambientVideo, core/ambientCore.js).
 *  `doorbellWindow`: a ring or a motion alert may show in a window in a corner (homeassistant.doorbell.view and corner, #85).
 *  `ownLists`: several own lists, shopping lists with aisles, and their own API for the admin, phones, screens and
 *  hooks (server/lists.js). Without it the admin edits the one original list with the rest of the config.
 *  `touchActions`: the quick menu, moving events with a finger, changing meals and Undo on touch screens
 *  (routes/touch.js; screen.touchMore). `touchPin`: a PIN for what the owner chooses on touch screens (server/touchPin.js).
 *  `timers`: kitchen timers on screens, phones and through the hooks (server/timers.js).
 *  `configHistory`: the list of saves with what each one changed, and the preview before going back to one
 *  (GET /api/admin/history, history.js). `designGallery`: the screen designs of marcohome.app in the editor's template
 *  picker (GET /api/admin/designs, server/designs.js), asked for only when the owner opens that part.
 *  `haIntegration`: what the Home Assistant integration uses (GET /api/hooks/status, POST /api/hooks/show, the `status`
 *  and `screen` scopes). `haApp`: this server runs as a Home Assistant app (haApp.js), connected to it on its own.
 *  `weatherWarnings`: official weather warnings (server/warnings.js) and their card; `airQuality`: air quality and
 *  pollen (server/air.js); `reminders`: reminders of events on screen (server/reminders.js); `watch`: messages when a
 *  screen or a calendar stops working (server/watch.js, POSTs to a webhook and Home Assistant). `eventImport`: events from a photo, a PDF or a text in the admin and on the
 *  phones (server/eventImport.js), with the owner's own provider or a model at home. `mcp`: the Model Context Protocol
 *  server for assistants at /mcp and its token scopes (server/routes/mcp.js). */
export function selfHostedFeatures() {
  const google = googleConfigured();
  const out = {};
  for (const k of FEATURE_KEYS) out[k] = true;
  out.googleCalendar = google;
  out.googleLogin = googleLoginEnabled(getConfig());
  out.accountMenu = false;
  out.accountSettings = false;
  out.feedback = false;
  out.microsoftCalendar = microsoftConfigured();
  out.haApp = runsAsHaApp();
  return out;
}

/** Live update channel for displays: 'sse' unless MARCO_LIVE=poll. */
export const liveMode = (env = process.env) => (String(env.MARCO_LIVE || '').trim().toLowerCase() === 'poll' ? 'poll' : 'sse');

/**
 * Body of GET /api/health. `lanAddresses` is only passed for a client on this machine (routes/public.js): the
 * pairing screen of a kiosk opened on http://localhost shows them instead of "localhost". `displayOrigin`: where the
 * screens open Marco and `adminOrigin` where the admin opens outside, for the admin in Home Assistant's sidebar (its
 * own address is Home Assistant's).
 */
export function healthBody({ version, env = process.env, lanAddresses, displayOrigin, adminOrigin }) {
  const body = {
    ok: true,
    uptime: Math.round(process.uptime()),
    version,
    live: liveMode(env),
    edition: 'self-hosted',
    tenancy: 'single',
    runtime: 'node',
    pairCodeLength: CODE_LENGTH,
    features: selfHostedFeatures(),
  };
  if (displayOrigin) body.displayOrigin = displayOrigin;
  if (adminOrigin) body.adminOrigin = adminOrigin;
  if (Array.isArray(lanAddresses) && lanAddresses.length) body.lanAddresses = lanAddresses.slice(0, 3);
  return body;
}
