# HTTP API

All endpoints speak JSON. TypeScript types for every request and response live in
[`web/shared/types.ts`](../web/shared/types.ts). See [ARCHITECTURE.md](ARCHITECTURE.md) for the data model.

- **Display endpoints** need the screen's **display key** (private link), a **paired-device token** or an admin
  session, unless display access is set to *open* (legacy LAN mode). See [Display access](#display-access). They
  never return calendar URLs, Google accounts, tokens or Home Assistant credentials.
- **Admin endpoints** need a session cookie (log in with `POST /api/auth/login`). Mutating requests must send
  `Content-Type: application/json` (CSRF guard; photo uploads are the multipart exception and need an
  `X-Requested-With` header). A request with `Origin: null` is refused.
- **Webhooks** need `Authorization: Bearer <token>` (create tokens in *Admin → API & webhooks*).

Without a key or device token, every display endpoint accepts `?screen=<slug|id>` (case-insensitive; a carousel's
slug or id too). Absent or empty → default screen, but in open mode only for this machine (`127.0.0.0/8` or `::1` after
`trust proxy`, not relayed by an untrusted proxy: an all-in-one kiosk on `http://localhost:PORT/`); from another
machine it is the same 404 as an unknown slug (`/api/news`, the heartbeat and `/media/*` are exempt, and a heartbeat
with no `screen` from another machine is not listed). Unknown (or given twice) → `404 { error: "screen_not_found", code:
"screen_not_found" }` on every display endpoint (`/api/display/*` including poll, heartbeat and the doorbell frame,
`/api/events`, `/api/weather`, `/api/news`, `/api/photos`, `/api/countdowns`, `/api/stream` and `/media/*`), never the
default screen's data, and the body names no screen. An unknown screen's stream or poll is not registered as a display
and gets no live events; a heartbeat whose `screen` names nothing answers the same 404. With a key or device token the
screen is the one bound to it and `?screen=` is ignored, unknown or not. The display shows a plain "Screen not found"
page for it (no data, no list of screens) and asks again every minute.

## Display access

`config.security.displayAccess` is `"private"` (default for new installs) or `"open"` (installs upgraded from 0.2 keep
it until you switch in *Security*).

**Credentials:** send one of them with every display request:

| Credential | Format | Where it comes from |
|---|---|---|
| Display key | UUIDv4, e.g. `3f6c0a52-9d1e-4b7a-a2c4-0e5b8f1d2c37` (case-insensitive) | The screen's private link `/d/<key>` (*This screen → Settings → Private link*) |
| Device token | `md_` + 43 base64url characters (256 bits) | Pairing (below); stored by the display in `localStorage` |
| Admin session | `cs_session` cookie | Logged-in admin (preview iframe and *View screen* in open mode, which use `/?screen=`; in private mode they use the private link) |

Header `X-Marco-Key: <key or token>` for `fetch`; `?k=<key or token>` is accepted only by `/api/stream` (EventSource
cannot send headers) and `/media/*` (images). Keys and tokens are compared in constant time and never logged.

| Situation | Response |
|---|---|
| private mode, no credential, no session | `401 { error, code: "key_required" }` |
| unknown / regenerated key, revoked device token (any mode, also with a session) | `403 { error, code: "invalid_key" }` |
| open mode, no credential | as before 0.3 (no authentication; `/media/*` only for LAN clients or a session, else `404`) |

Display responses carry `Cache-Control: private, no-store`; every response carries `Referrer-Policy: no-referrer`.
`GET /d/<key>` serves the display page (`Cache-Control: private, no-store`, `X-Robots-Tag: noindex`); the page reads
the key from its path. `GET /pair` serves the display page in pairing mode.

**Pairing** (no authentication for the display side; rate-limited):

| Method & path | Notes |
|---|---|
| `POST /api/pair/start` | `{}` → `PairStartResponse` `{ sessionId, code, expiresAt, pollMs }`. `sessionId`: 32 random bytes (base64url), known only to this display; `code`: 6 characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ`, unique among pending codes, valid 10 min. `429` after 10 starts per IPv4 address / IPv6 /64 in 10 min; `503` with 100 pending codes |
| `POST /api/pair/status` | `{ sessionId }` → `{ status: "waiting", code, expiresAt }` · `{ status: "paired", token, screen: { id, slug, name }, device: { id, name } }` (exactly once, then the session is gone) · `404 { status: "expired" }`. Poll every `pollMs` (2 s): a code can only be claimed while its display polled within the last 15 s |
| `POST /api/admin/pair/claim` | Admin session. Two steps. `{ code, screenId, name? }` (code case-insensitive, spaces/dashes ignored) only finds the waiting display and answers `{ confirm: { where, screenId, screenName } }` (`where`: the display's address as this server saw it, `"localhost"` on the server itself, `""` when unknown); nothing is paired yet. The admin shows it and sends the same body with `confirm: true` → `{ device: PairedDevice }`. Marco Cloud answers the same shape, with `where` = city and country. `404 { code: "invalid_code" }` unknown / expired / already used / display not waiting; `400 { code: "unknown_screen" }`; `429 { code: "rate_limited" }` after 10 wrong codes per admin session + address, or 50 wrong codes overall, in 10 minutes (then even a right code waits). Read the error code as `code`, else `error` (Marco Cloud sends `{ error: "invalid_code" }`) |

The admin's QR on the pairing screen opens `/admin/#pair=<code>`, which opens the *Pair a screen* dialog prefilled.
The pairing screen reads `pairCodeLength` from `/api/health` and says where to open the admin: this page's
`<host>/admin`, the first of `lanAddresses` when it was opened on `localhost` (a kiosk on the server itself), or
`adminOrigin` when the server sets it. Once paired, a display opened at `/pair` stays on `/pair`; a dead private link
continues at `/` (at `/pair` when `edition` is not `'self-hosted'`).

**Links and devices** (admin session):

| Method & path | Notes |
|---|---|
| `GET /api/admin/display-links` | `{ mode, links: [{ screenId, slug, name, key, path: "/d/<key>", createdAt }], lanAddresses, publicUrl }` (keys are created for screens that have none; `lanAddresses` = this server's LAN IPv4 addresses, `publicUrl` = `PUBLIC_URL` unless it is localhost; the admin uses them for links, QR codes and kiosk commands when opened on `localhost`) |
| `POST /api/admin/display-links/:screenId/regenerate` | New key → `{ link }`. The old key stops working at once; SSE clients that used it get `revoked { code: "invalid_key" }` and are closed |
| `GET /api/admin/devices` | `{ mode, devices: PairedDevice[] }`, each `{ id, name, prefix, screenId, screenSlug, screenName, createdAt, lastSeenAt, lastIp, userAgent, connected, clientIds }` (never the token or its hash) |
| `PATCH /api/admin/devices/:id` | `{ name?, screenId? }` → `{ device }` (moving to another screen sends `reload` to the device's streams and closes them; they reconnect bound to the new screen) |
| `DELETE /api/admin/devices/:id` | Revoke: the token stops working; connected streams get `revoked` and are closed |

Saving the config with `security.displayAccess` switched from `open` to `private` sends `revoked
{ code: "key_required" }` to every display that was connected without a key (they show the pairing code). A config
saved without `security` (old admin builds, backups or exports from before 0.3) keeps the current mode.

## Display API

| Method & path | Response |
|---|---|
| `GET /api/health` | `HealthResponse`: `{ ok, uptime, version, live, edition, tenancy, runtime, pairCodeLength, features, limits?, displayOrigin?, adminOrigin?, lanAddresses? }` (see below). `live` is `'sse'` unless `MARCO_LIVE=poll` is set. A server that answers `'poll'` gets no `/api/stream` connection: the display polls `GET /api/display/poll` instead (see below). A server that answers `404` there gets a config check every 90 s, which refetches events and countdowns when `revision` changes. A missing field means `'sse'` |
| `GET /api/display/config?screen=&via=` | `DisplayConfig`: flat view of one screen; `calendar.sources` only as `{ id, name, color, emoji, kind }` (while private, without the calendars set to hide); enabled `schedules` for this screen; `privacy: { active, until, lock, next }` (see [Privacy mode](#privacy-mode); while active `screen.overlays` is empty and, with *hide photos*, `background.source` is `"stock"`); `target: { id, kind: "screen" \| "carousel", slug, name }` (what the display is bound to) and `carousel` (`null`, or `{ id, slug, name, enabled, transition, transitionSpeed, holdOnAlert, nightRotate, swipe, holdPause, dots, offScreenId, schedule[], steps: [{ screenId, slug, name, seconds }] }`). For a carousel (`?screen=<carousel slug>`, or a key or device bound to one) the answer is the screen the carousel shows now, or `?screen=<member id or slug>`; a screen outside the carousel is never served, except one its screens' *Ir a pantalla* cards lead to (see *Navigation* under [Carousels](#carousels)). A key or device bound to a plain screen gets that screen, or `?screen=` when one of its *Ir a pantalla* cards or its quick menu leads there. A private screen leads only to screens that are private too: any other `?screen=` gets the screen itself (or the one the carousel shows now), here and in every request of a display. In open mode a display asks for a member with `?screen=<member>&via=<carousel slug>`. See [Carousels](#carousels). `calendar.weeks` is a number (1 to 8) or `"auto"` (the display picks 2 to 6 rows so each day fits `maxEventsPerDay` events); `calendar.eventStyle` is `"lines"` (default) or `"cards"`; `calendar.gridLines` is `"soft"` (default), `"clear"` or `"strong"` and `calendar.gridColor` is `null` (the theme's) or `#rrggbb` (the month and week grids' lines); `calendar.pastEvents` is `"dim"` (default), `"soft"` or `"full"` (how faded ended events are); `calendar.eventFill` is `"soft"` (default), `"strong"` or `"solid"` (how much the events' background covers what is behind them in the month and week grids); `calendar.agendaDays` is `"auto"` (default) or `7`, `14`, `30` (how far the agenda view looks ahead); `calendar.weekdays` is the list of weekdays (0 = Sunday, ascending, at least one; default all seven) the month and week grids show; `screen.nightMode` is `{ enabled, from, to, dim, action, view, weeks, wake }`: `action` `"dim"` (default, the dimmed screen), `"bedside"` (the bedside view while the night lasts: `view` `"clock"` (default), `"agenda"` or `"weeks"` with `weeks` 1 to 4, default 2) or `"black"` (`wake`, default `true`: a doorbell ring or an announcement still shows, at `dim`); a config saved before these has none and gets the defaults. `screen.touch` is `true` when the screen's *Touch screen* switch is on (taps on the calendar open events and days, and its arrows change the month; read-only, the display only asks `/api/events` for the range it moves to); absent when off, which is the default and how configs saved before it stay. `todo.items[]` are the to-dos this screen shows and no others (its lists, see *To-do settings* below; none on a screen without to-dos): the typed tasks and then the open tasks of the Microsoft To Do, Google Tasks and Todoist lists (with `due`, `dueTime` `HH:MM` for a Todoist task with a time, `important`, `tick`, and `parent` for a Todoist or Google Tasks subtask: the opaque id of its parent, sent only when the parent is in the list too; each parent comes followed by its subtasks, in the provider's order, and the displays indent them under it), each with `list`: `"local"` for a typed one, else the id of its `todo.lists` entry (`tl_…`); `todo.listIds`, `title`, `icon` and `filter` are the screen's own to-do settings and `todo.listNames` (`{ "tl_…": name }`) has only the lists a heading needs (see *To-do settings* below) |
| `GET /api/events?screen=&from=YYYY-MM-DD&to=YYYY-MM-DD` | `{ generatedAt, hash, events: CalEvent[], errors: [{ sourceId, message }] }`. While the screen is private, events are already filtered (busy blocks, hidden calendars) and `hash` starts with `p`. `description` (the event's notes, plain text up to 1000 characters; a calendar's are cleaned of HTML and of a meeting invitation's joining block, and left out when its `notes` is `false`) is only sent to a screen with `screen.touch` on that is not private now |
| `GET /api/weather?screen=` | `{ updatedAt, locationName, current, today, daily[], hourly[], wind, indoor, source, warnings?, air? }` (localized descriptions). `warnings` and `air`: see [Weather warnings, reminders and monitoring](#weather-warnings-reminders-and-monitoring). `wind` (the *Wind* card) = `{ from, kmh[], gust[], dir[], dirs }` or `null`: one entry an hour from the current hour, up to 72, while the source's hours follow one another (MET Norway: its first two or three days); km/h, `dir` the degrees the wind comes from, `dirs` the eight compass names (N, NE … NW) in the screen's language; `null` entries where the source has none (MET Norway gives gusts only in its Nordic area). `current.gustKmh`: the gusts now, or `null`. `source` = `{ provider, name, model, modelName, url, licence, licenceUrl, also? }`: where the data comes from, for the credit line. Values a source does not give are `null` (MET Norway: no chance of rain outside the Nordics; some Open-Meteo models: no UV). Cached per place for at least 10 minutes (15 for Pirate Weather, MET Norway's `Expires` when longer), the last answer is kept for 6 hours when the source fails. Since 0.17 the answer is for the screen's own place (`screens[].weather.place`, the household's when it is `null`), with `placeKey` (rounded coordinates, `"41.15,-8.61"`) and `places`: the other places the screen's Personalizado cards show (a weather card with its own `place`, every place of a `weather.cities` card), by `placeKey`, each a full answer of this shape; a place whose source fails is left out. A screen shows its own place and at most 8 others; the whole config at most 32. One forecast per place is fetched for every screen, card and language that shows it, and the forecasts of places no screen shows any more are dropped. Home Assistant's current conditions and indoor sensors only go with the household's place |
| `GET /api/news` | `{ updatedAt, items: [{ id, title, summary, source, date, image? }] }` (cache 15 min) |
| `GET /api/photos?screen=&count=20&after=&for=` | `{ photos: [{ url, author?, title?, source: "stock"\|"gallery"\|"immich"\|"folder", file?, focusX?, focusY?, id?, takenAt?, place?, tone?, toneTop?, rgb?, clip? }], rule, intervalSec? }`. `clip`: see [Photos that move](#photos-that-move). `tone`, `toneTop` and `rgb`: see [Photo sizes, light and colour](#photo-sizes-light-and-colour). Immich photos (`background.source: "immich"`) have `id` (asset id), `takenAt` (`YYYY-MM-DD`, local date taken) and `place` (`"City, Country"`) and their `url` is `/media/immich/<id>?v=`; photos of a folder (`"folder"`) have `id`, `takenAt`, `focusX`/`focusY` and the `url` `/media/folders/<id>?v=`, never a file name (the display config says `background.source: "folder"` and no more about which folder); `after` may be an Immich `id` too, and with no Immich photo to show (not set up, no albums, unreachable with nothing cached) the answer is stock photos. Gallery photos follow the screen's `background.order` (`random` \| `newest` \| `name`); hidden photos are never returned. `after` = gallery `file` the display showed last: sequential orders continue right after it (wrapping around), `random` avoids starting with it. Without `after`, the server remembers where the previous batch for that screen ended. Falls back to stock when no gallery photo is in rotation. `rule` = a signature of the special background rule (`background.rules`, see [ARCHITECTURE.md](ARCHITECTURE.md)) that holds on the screen now, `""` without one: the photos are then that rule's (its gallery files still in rotation, or its Immich album), or the screen's source as usual when it has none to show. `intervalSec` (#45, only while the rule's own photos are in the batch and the rule has a pace of its own): seconds between photos (10 to 86400) instead of the screen's, card's or sidebar's interval; absent = as configured. The rules themselves never reach a display. While private with *hide photos*: stock and `rule: ""`. `for` (#41): the photos of one *Personalizado* photo card (its id, a card inside a Rotativa too) or of the sidebar's photo (`sidebar`) on that screen, read from the card's saved `photoSource` (source, order, Immich albums, its own special backgrounds and `rule`); a card or sidebar on the screen's photos (`mode: "screen"`, or no block) gets the screen's list. The display never sends a source, a file or a URL. Cards with the same settings share the server's rotation memory (`after` works as above). `400 { error: "invalid_for" }` for an id that is not `sidebar` or 1 to 64 of `A-Za-z0-9_-`; `404 { error: "photo_card_not_found" }` when the screen shows no such photo card (another layout, hidden, not a photo card). Privacy with *hide photos* applies the same way. A server without the feature `photoSources` ignores `for` |
| `GET /api/countdowns?screen=` | `{ generatedAt, today, hash, items: [{ id, title, emoji, color, date, days, origin, age? }] }`. An admin session is still accepted here in 0.5 for admin pages loaded before the update; the admin itself uses `GET /api/admin/countdowns` |
| `POST /api/display/todo/toggle` | A tap on an item of an own list, or on a Microsoft To Do, Google Tasks, Todoist or Home Assistant task: `{ id, done }` (JSON, 2 KB at most; `id` is the task's opaque `ms_…`, `gt_…`, `td_…` or `ht_…` id from `todo.items`) → `{ ok: true }`, after the task is marked `completed` (or `notStarted`) at Microsoft, done at Google, or closed (reopened) at Todoist. A recurring Todoist task answers `{ ok: true, moved: true }`: Todoist moved it to its next date (its project was read again), so it is not done; undoing it sends nothing. Only for a screen that shows the to-do list, has its touch setting on (`screens[].family.touch`), is not private, and a display that may tap (open mode: the local network): else `403 { code: "touch_off" }`. `404 { code: "not_found" }` for a task that is not in a list this screen shows, `403 { code: "read_only" }` for an account that granted only `Tasks.Read`, `409 { code: "microsoft_reconnect" }` (`google_reconnect`, `todoist_reconnect`), `429 { code: "rate_limited" }` (shared with routine taps: 30 a minute per screen), `502 { code: "microsoft_unavailable" }` (`google_unavailable`, `todoist_unavailable`). Logged as `todo.task` (`{ task, list, done, screen }`) |
| `GET /api/display/calendar/event?id=&start=&screen=` | An event to change, as its calendar has it now: `DisplayEventDetail` `{ sourceId, one, all, v }`. See [Changing events](#changing-events) |
| `POST /api/display/calendar/create`, `/update`, `/delete` | Adds, changes or deletes an event from a touch screen. See [Changing events](#changing-events) |
| `GET /api/display/todo/suggest?list=` | What a touch screen offers for an own list it shows (see [Lists](#lists)): `{ items: [text] }`, best first, `[]` for a list of tasks. Same rules as `add` |
| `POST /api/display/todo/add` | Add to an own list from a touch screen: `{ list, text }` (2 KB at most; on a shopping list one item per comma) → `{ ok: true }`. Only lists in `todo.addTo` of the display config: a shopping list the screen shows, or a list of tasks of a card with its add button on (`404 not_found` otherwise). The screen needs *Touch screen* on, not private, and a display that may tap: else `403 touch_off`. `409 todo_full`, `429 rate_limited` |
| `GET /api/display/power?item=&screen=` | Whether the *Salir del kiosko* / *Apagar* card `item` can work on this install: `{ action: "exit" \| "off", ready, reason?: "no_runtime" \| "not_enabled" }`. Only from the kiosk browser of this very machine: `403 { error: "not_local" \| "not_kiosk" }` otherwise. `404 { error: "not_found" }` for a card the screen does not show now. See [Kiosk and power cards](#kiosk-and-power-cards) |
| `POST /api/display/power` | The second tap on one of those cards: `{ item, action: "exit" \| "off" }` (JSON, 1 KB at most) → `202 { ok: true, already? }`. See [Kiosk and power cards](#kiosk-and-power-cards) |
| `POST /api/display/heartbeat` | Body `DisplayHeartbeat` (≤ 4 kB: clientId, screen, version, resolution, dpr, webgl, night state, photo frame, `videoProblems`, and from a native app `client` and `supports`…) → `HeartbeatResponse`. See [Heartbeat](#heartbeat) |
| `GET /api/stream?screen=&client=&k=` | Server-Sent Events, see below |
| `GET /api/display/poll?screen=&client=&cursor=&rev=&hidden=&preview=` | `PollResponse`: the same events as commands, for displays without a stream. See below |
| `GET /api/display/doorbell/live` | The live picture of the MJPEG Marco camera or the Home Assistant camera this screen rings with, only while it rings (`multipart/x-mixed-replace`, Marco's own boundary). See [Doorbell camera](#doorbell-camera) |
| `GET /api/display/doorbell/go2rtc` | `{ url, src }` where the go2rtc Marco camera this screen rings with plays, only while it rings. See [Doorbell camera](#doorbell-camera) |
| `POST /api/display/doorbell/webrtc/config`, `/offer`, `/candidate`, `/close` | The WebRTC setup of the Home Assistant camera this screen rings with, only while it rings: the same bodies and answers as `/api/display/ha/camera/<itemId>/webrtc/*` below, with `itemId: "doorbell"` in the `webrtc` events. `404 { error: "no_ring" }`, `404 { error: "not_live" }` when the ring has no Home Assistant camera, `503 { error: "ha_off" }`. Its sessions are counted apart from the cards' (2 per credential, 8 on the server). See [Doorbell camera](#doorbell-camera) |
| `GET /api/display/doorbell/frame?n=` | The doorbell camera picture for this display's screen (`image/jpeg`, `image/png`, `image/webp` or `image/gif`, `Cache-Control: private, no-store`), only while that screen rings. `n` is a counter the display adds so nothing caches it. `403 { error: "lan_only" }` from outside the home network, like every camera picture (*Cameras only on the home network*), `404 { code: "no_ring" }` when the screen is not ringing, `404 { code: "no_camera" }` when the ring has no camera, `503 { code: "homeassistant_off" }`, `502 { code: "camera_unavailable" }` (Home Assistant failed, took more than 6 s, answered something that is not an image or more than 4 MB). See [Doorbell camera](#doorbell-camera) |
| `GET /api/display/ha?screen=` | `HaSnapshot` of a Personalizado screen's Home Assistant cards: `{ rev, conn: "ok" \| "down", full: true, screenId, states }`, `states` keyed by alias `<itemId>:<n>` (an entity id, a Home Assistant URL or an `entity_picture` never reaches a display). Each state is a slim view of one entity (`d`: light, switch, climate, cover, media, sensor, binary, scene, lock, alarm, other or unavailable; `n` its name; `at` when it last changed, ms; `c` the controls the card offers on a screen that allows touch, empty otherwise; `cf: true` when they need two taps). `{}` while the screen is private. `Cache-Control: no-store`. Displays on the poll channel ask every 10 s while a Home Assistant card is on screen |
| `GET /api/display/ha/history/<itemId>` | `{ period, series: [{ label, unit, points: [[ms, value]] }] }` for a chart item (`1h`, `6h`, `24h` from the recorder history, `7d` from hourly statistics) or a sensor item with its curve (24 h). At most 200 points per series. Cached 2 min (15 min for 7 days) and shared by every screen. `404` for an item that is not one of these on this screen, `403 { error: "private" }`, `503 { error: "ha_off" }`, `502 { error: "ha_error" }` |
| `POST /api/display/ha/action` | A tap on a Home Assistant control: `{ item, slot, control, value?, seq, confirm? }` (JSON, 2 KB at most). Answers `{ ok: true, seq }` or `{ ok: false, error, seq }`; see *Controls on a touch screen* under Home Assistant for every check and error |
| `GET /api/display/ha/art/<itemId>` | The cover art of a media item: fetched only from Home Assistant's own `/api/media_player_proxy/<entity>` (an absolute `entity_picture` on another host is never fetched), JPEG, PNG, WebP or GIF up to 1 MB, cached 5 min, `Cache-Control: private, no-store`. Home network only by default, like the camera pictures (`403 { error: "lan_only" }`). `404 { error: "no_art" }`, `403`, `502` as above |
| `GET /api/display/camera/<itemId>?n=` | One picture of a Cámara card set to one of Marco's own cameras (`props.camera`, see [Cameras](#cameras)). The display names the card, never the camera: the server fetches only the address saved for that camera. JPEG or PNG up to 4 MB, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`. `403 { error: "lan_only" }` (same rule as Home Assistant cameras: *Cameras only on the home network*), `404` for an item that is not a Marco camera card of this screen, `404 { error: "hidden" }` (schedule, condition or `showWhen` sensor), `403 { error: "private" }` while the screen is private, `502 { error: "camera_unavailable" \| "timeout" \| "auth" \| "not_image" \| "too_large" \| "redirect" }` |
| `GET /api/display/camera/<itemId>/live` | The live picture of an MJPEG camera on a card with `mode: "live"` (`multipart/x-mixed-replace`, Marco's own boundary). One connection to the camera is shared by every screen and closed when the last one leaves. Never for the admin's preview (`403 { error: "preview" }`), 2 at once per display credential (`503 { error: "busy" }`), ended after 10 minutes (the display opens it again) or as soon as the card, the camera or privacy change. `404 { error: "not_live" }` for other cameras: a go2rtc camera plays straight from go2rtc (see [Cameras](#cameras)) |
| `GET /api/display/camera/<itemId>/go2rtc` | Where a go2rtc camera of a card with `mode: "live"` plays: `{ url, src }` (the go2rtc server and stream name). Asked by the display right before it opens the video, so the go2rtc address is never in the display config. The same rules as a picture (`403 { error: "lan_only" }`, `403 { error: "private" }`, `404 { error: "hidden" }` while the card's schedule, condition or `showWhen` sensor hides it), never for the admin's preview (`403 { error: "preview" }`), `404 { error: "not_live" }` for a card that is not live or a camera that is not go2rtc, `409 { error: "go2rtc_auth" }` when user name and password are saved for that go2rtc (a screen cannot send them). `Cache-Control: private, no-store` |
| `GET /api/display/ha/camera/<itemId>?n=` | One picture of a Cámara card, through Home Assistant's own `/api/camera_proxy/<entity>` (built from the card's camera entity, never from an `entity_picture`). One picture per camera is shared by every screen (and the doorbell) for 500 ms, and requests that arrive together share one fetch. JPEG, PNG, WebP or GIF up to 4 MB only, `Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`. `403 { error: "lan_only" }` for a request that does not come straight from the home network (see *Cameras* under Home Assistant), `404` for an item that is not a camera of this screen, `404 { error: "hidden" }` while its `showWhen` sensor is off, `403 { error: "private" }`, `503 { error: "ha_off" }`, `502 { error: "camera_unavailable" }` |
| `GET /api/display/ha/camera/<itemId>/live` | The live picture of a Cámara card set to *En directo*: `multipart/x-mixed-replace; boundary=marcoframe`, each part with its `Content-Type` and `Content-Length`. The same rules as a picture, plus: never for an admin session (`403 { error: "preview" }`), `404 { error: "not_live" }` for a card that is not live, `503 { error: "busy" }` when the server already streams 4 cameras or has 8 viewers, or when this display already has 2 live pictures open. Ends after 10 minutes (the display opens it again), when the camera stops sending for 15 s, or as soon as the card may not show it any more |
| `POST /api/display/ha/camera/<itemId>/webrtc/config` | `{ streamToken }` → `{ iceServers, dataChannel?, candidatesUpfront? }`: how to open the WebRTC video of a Cámara card set to *En directo* (Home Assistant's client configuration for that camera; `iceServers` can hold TURN credentials it gives out for this). See *Cameras* under Home Assistant. `streamToken` is the one of `hello` on the display's own event stream, open now under the same credential (`403 { error: "stream_invalid" }`). JSON only, same origin, up to 64 kB, and the same rules as `/live` (`403 lan_only`, `private`, `preview`; `404 not_live`, `hidden`). `409 { error: "no_webrtc" }` when Home Assistant has no WebRTC for the camera, `502 { error: "ha_error" }` when it did not answer, `429 { error: "rate" }` above 30 configurations and offers a minute per credential |
| `POST /api/display/ha/camera/<itemId>/webrtc/offer` | `{ streamToken, offer }` (the SDP) → `{ sessionId }`; the answers come as `webrtc` events on that stream. A second offer of the same card on the same stream replaces the first. `503 { error: "busy" }` with 2 sessions open for this credential or 8 on the server. A session ends after 10 minutes, when its stream closes, and within 5 s of the card not being allowed to show the camera |
| `POST /api/display/ha/camera/<itemId>/webrtc/candidate` | `{ streamToken, sessionId, candidate: { candidate, sdpMid?, sdpMLineIndex?, usernameFragment? } }` → `{ ok: true }`. Once the session's `session` event arrived. `404 { error: "session_not_found" }`, at most 100 per session |
| `POST /api/display/ha/camera/<itemId>/webrtc/close` | `{ streamToken, sessionId }` → `{ ok: true }` (also when it was closed already) |
| `GET /api/display/values?screen=` | `ValuesSnapshot` of the values pushed by `POST /api/hooks/values` that this screen shows: `{ rev, full: true, screenId, values: { <key>: { v, u?, l?, at } \| null } }`. Only the keys of its Valor cards, of custom cards bound to a key (hidden items left out) and of the Value widgets placed on it; `null` when the server has no value for a key. `v` is a number, a string, `true`/`false` or a list of strings, `u` the unit, `l` the label, `at` when it was stored (ms). `{}` while the screen is private. `Cache-Control: no-store`. Displays on the poll channel ask every 30 s while such a card is on screen and the page is visible |
| `GET /api/display/data?screen=` | `{ items: { <itemId>: DataItemData } }`: the numbers of this screen's data cards (Cripto, Deportes, Bolsa, Divisas; see [Data cards](#data-cards)), worked out from this server's cache, never fetched by the display. Hidden items and items a condition hides now are left out. `403 { error: 'private' }` while the screen is private. `Cache-Control: no-store`. Displays ask every minute while such a card is on screen and the page is visible |
| `GET /api/display/currency?pairs=EUR-HUF,USD-MXN&range=&chart=&screen=` | `CurrencyData` for a Currency widget (see [Exchange rates](#exchange-rates)): 1 to 6 pairs of ISO codes, `range` `7d` \| `30d` \| `1y`, `chart` `area` \| `line` \| `none`. `400 { error: 'invalid_pairs' }` without a valid pair, `403 { error: 'private' }` while the screen is private. `Cache-Control: no-store` |
| `GET /api/display/data/crest/<token>` | A team crest a data answer named by token (PNG, JPEG or WebP, 256 KB at most, `Cache-Control: private, max-age=86400`, `nosniff`), fetched by this server from ESPN's image host and kept a day. `404` for a token the server never handed out; `403` while the screen is private |
| `GET /media/photos/<file>`, `GET /media/thumbs/<file>` | Gallery images, kept by the browser for 30 days (`Cache-Control: private, max-age=2592000`; `private, no-store` while the display's own screen, or one of its carousel's, is private, as for the videos and every photo below; in open mode the address says whose photo it is, `?screen=` or `&via=` as for `/api/display/config`, and without it any private screen counts) (a display: only photos in the rotation of a screen it may read that shows the gallery, in its *Fondo* or in a *Personalizado* photo card or sidebar photo with photos of its own, and is not private with *hide photos*; or a file a special background of that screen names) and thumbnails (admin session only). `/media/photos/<file>?w=&h=`: cut to that size, see [Photo sizes, light and colour](#photo-sizes-light-and-colour) |
| `GET /media/immich/<assetId>?v=` | Immich preview image, proxied with the server's API key and cached on disk (`Cache-Control: private, max-age=2592000`). `404` for an id that is not in an album some screen plays, in its *Fondo*, a special background, or a photo card or sidebar photo with photos of its own (a display key or device token: its own screen's albums only), and while that screen is private with *hide photos*; `503` when Immich is not set up; `502` when Immich fails or answers something that is not an image of up to 8 MB. `?s=thumb`: album cover thumbnail, admin session only. `?w=&h=`: cut to that size, see [Photo sizes, light and colour](#photo-sizes-light-and-colour) |
| `GET /media/folders/<id>?v=` | A photo of a folder ([Photos from a folder](INTEGRATIONS.md#photos-from-a-folder-or-a-nas)): upright, at most 2560 px, without metadata. `<id>` is a hash. `404` for a photo that is not in a folder (and subfolder) the asking screen plays, and while that screen is private with *hide photos*; `502` when the file cannot be read. `?w=&h=`: cut to that size around its focal point |
| `GET /eink/<key>` | The e-ink image of a screen, see [E-ink image](#e-ink-image) |
| `GET /media/mealie/<recipeId>?v=` | The photo of a dinner in the Mealie meal plan (Mealie's `min-original.webp` of that recipe), fetched with the server's token and kept in memory (`Cache-Control: private, max-age=86400`, `nosniff`). `?v=` is the recipe's image key from Mealie and only changes the address when the photo changes. `404` for an id that is not a UUID or not a recipe with a photo in the meal plan the server holds now, while *Show the dinner's photo* is off or Mealie is not set up, and for a display whose screens are all private with *hide photos*; `502` when Mealie fails or answers something that is not an image of up to 3 MB. See [Meal plan from Mealie](#meal-plan-from-mealie) |
| `GET /ical/<key>.ics` | The private iCal link of Marco's own calendar (`features.calendarFeed`), for a phone or another calendar; `<key>` is the only credential. See [Private iCal link](#private-ical-link) |

### Files for a start without the server

`GET /sw.js` (the display's service worker) and `GET /offline.json` are written by the build and served with the other
static files, with `Cache-Control: no-cache`. `/offline.json` is `{ v: 1, build, entry, page, files }`: an id of the build,
the display's script, the address of the display page without data (`/pair`) and the paths of its files (`/assets/…`, named
by their content). Both answer 404 with `MARCO_OFFLINE=0` and on servers without them, which tells whoever kept files to
delete them. See [Starting without the server](ARCHITECTURE.md#starting-without-the-server).

`GET /api/display/config` carries `offline: false` when this display may not keep anything (an admin session,
`MARCO_OFFLINE=0`): it then deletes the data, files and photos it had. And `privacy.ahead` on a screen with a privacy schedule that is not private now: the periods
`[from, to]` (ISO) of the next two weeks in which it will be; the last one has `to: null`, nothing is known after it.

### Heartbeat

`POST /api/display/heartbeat` takes a `DisplayHeartbeat` of at most 4 kB (see `web/shared/types.ts`). Unknown keys are
ignored and every field is clamped, so a bad value is dropped instead of failing the request. The admin lists what
each display sent last in `GET /api/admin/displays`, and the registry keeps it in `data/displays.json`.

- `videoProblems`: the videos this screen could not show, at most 4 (absent: none), each `{ screenId, name, where, why }`. `name` is
  the `name` of its playlist (a file of the library or the id of an Immich video) or the id of the video in its address among the
  photos, never an address; anything else is dropped. `where`: `ambient` (behind the calendar), `videos` (the *Vídeos* layout or a card) or
  `photos`. `why`: `format` (the file is there and the browser cannot open it) or `unseen` (it plays and the page never gets a
  picture of it: no `requestVideoFrameCallback` and `drawImage` reads nothing. One that reads black is not `unseen`: some TVs draw the
  video behind the page). A server that does not answer or a file that is gone is not reported. The display sends a heartbeat within
  2 s of a change of this list, and takes a video off it when it plays. In `GET /api/admin/displays` each one also has `screenName` and, for
  a video of Immich or a folder, its file name in `title` when it is known; left out are those whose
  screen is not one of the display's (its own, one of its carousel or the one shown in its place), no longer plays that video there, or whose
  file is gone or another one now (`v`, optional: the `?v=` of its address).

A native app (the Tizen app, for example) draws the same display API with its own views. Two optional fields tell
the server what it is and what it can draw. The web display sends neither, except inside Marco's Android app
(`apps/android`), which shows the web display and lists everything it draws. The page knows the app by its user agent,
`MarcoApp/<version> (<platform>)`.

- `client`: `{ kind: "web" | "native", platform?, app?, version? }`, for example
  `{ kind: "native", platform: "tizen", app: "Marco TV", version: "1.2.0" }`. `platform` and `app` keep at most 40
  characters, `version` at most 32; control and format characters become spaces, runs of spaces fold to one, and an
  empty text is `null`. A `client` that is not an object, or whose `kind` is neither `web` nor `native`, is dropped:
  the display counts as the web display. No `client` at all is the web display too: `{ kind: "web" }`.
- `supports`: a list of what the app can draw. Each entry is a layout id (`layout.preset`: `bigCalendar`,
  `agenda`, `canvas`…) or `canvas:` and a Personalizado card kind (`canvas:clock.digital`, `canvas:weather.now`,
  `canvas:rotator`, and `canvas:group` for a group inside a Rotativa). Entries must match
  `^(?:[a-z][A-Za-z0-9]{0,31}|canvas:[a-z][a-z0-9]{0,23}(?:\.[a-z][a-z0-9]{0,23}){0,3})$`; anything else (another
  type, spaces, other characters) is left out. Repeated entries count once, and the server keeps the first 200. A
  `supports` that is not a list means "not said" (`null`); an empty list means the app draws none of them.

`GET /api/admin/displays` answers both for every display: `client` (always there, every field `null` when not sent;
a display that never sent one is `{ kind: "web" }`) and `supports` (`null` when not sent). Both are only hints for
the admin and never decide what the server sends:

- *Dispositivos conectados* shows the app instead of the browser for a native client ("Tizen · Marco TV 1.2.0").
  A native client is never marked as an old version: its `version` is not the server's.
- The carousel editor, the *Diseño* page and the screen builder show a note when a connected native client that
  sent `supports` shows that screen (directly or through a carousel) or plays that carousel, and the layout or a
  card kind (also inside a Rotativa, hidden cards left out) is not in its list. A kids layout with the Classic style
  counts as `bigCalendar`, which is what the display draws. Nothing is shown for web displays or for an app that sent
  no `supports`.

### Photo sizes, light and colour

For displays that are not a browser (a native TV app) and small devices. Both need the image library of the server
([sharp](https://sharp.pixelplumbing.com/), installed with Marco on Linux x64 and ARM); without it the server answers
as if they were not asked: the photo as it is, and no `tone`.

**A photo cut to size.** `GET /media/photos/<file>?w=&h=`, `GET /media/folders/<id>?v=&w=&h=` and
`GET /media/immich/<assetId>?v=&w=&h=` answer a JPEG
(quality 82, no metadata) of `w`×`h` pixels, cut to cover that box around the photo's focal point (`focusX`, `focusY`
of a gallery or folder photo; the centre otherwise, and always for Immich), as `object-fit: cover` would. A photo with fewer
pixels than that is never enlarged: the answer keeps the shape `w`:`h` at the size the photo has. `w` and `h` are
whole numbers from 64 to 3840 and come together; anything else (one of them only, a number out of range, a repeated
parameter) is `400`. Who may read the photo and the `Cache-Control` are the same as without them (a gallery photo of
a screen that is private with *hide photos*: `private, no-store`). The cut photos are kept on disk in
`data/cache/sized/` by photo, version, size and focal point, up to `MARCO_SIZED_CACHE_MB` (default 300 MB, the least
recently used go first), so a new focal point or a replaced photo gets a new one. At most two photos are cut at once.
Ask for the few sizes your screens have: the server makes up to 64 different ones exactly for each link or device (one it
does not ask for in a day makes room for another), and from there on it rounds `w` and `h` up (64, 96, 128, 192, 256, 320, 400, 480, 640, 800, 960,
1080, 1280, 1440, 1600, 1920, 2160, 2560, 3200, 3840). `503` with `Retry-After: 5` means that too many are waiting: 12 of
the same link, 40 in all, or more cut for one link than 300 at first and 10 a minute after that; photos already cut do
not count.
Without `w` and `h`, the photo as it was always served.

**Light and colour.** Gallery, folder and Immich photos in `GET /api/photos` carry, once the server measured them:

| Field | |
|---|---|
| `tone` | 0..1, how bright and busy the bottom half of the photo is (0 = dark and calm, 1 = bright and busy): the display's `--tone-bottom`, which sets how dark the scrim and the glass cards are |
| `toneTop` | 0..1, the same for the top 40 % (`--tone-top`, the scrim behind the clock) |
| `rgb` | `[r, g, b]`, the main colour of the photo, weighted by saturation (the glass tint taken from the photo) |

The three come together or not at all. They are measured from the whole photo squeezed to 48×32 pixels
(`server/core/photoTone.js`, the code the web display runs too), once per photo: gallery photos in the background
after they are listed (kept in `data/photos/.meta.json` until the file changes), Immich photos when their preview is
cached (kept in `data/immich/stats.json`). A photo listed for the first time may come without them; the next batch
has them. The web display uses them instead of reading the photo itself and still reads it when they are missing,
for a frame of two photos side by side, and for the cards of a *Personalizado* screen (each card reads the part of
the photo behind it).

### Photos that move

With `clips` on in the photo setting that answers, a photo of Immich or a folder in `GET /api/photos` may have
`clip: { kind, src, loop?, repeat?, maxSec?, sec?, sound?, volume?, still? }`:

- `kind: "live"`: the clip of a Live Photo, to play over the photo without sound, once or (`loop`) while it shows.
- `kind: "video"`: a video in the rotation. `url` is its still, the next photo waits for its end or `maxSec` seconds, and `sec` is its
  length when known. With `repeat` (`"cut"`, `"fade"`, `"fadeLong"`, `"boomerang"`) its first `maxSec` seconds play again and again, at once,
  with a fade or forwards and then backwards, until the next photo is due; the only one never stops. `still: false` (videos of a folder): there is no picture of it, `url` is the video too.

`src` is `/media/immich-video/<assetId>` or `/media/folder-clips/<id>?v=`. Both take a single `Range`, are read with the same
credential as the photo and only for a screen whose settings play them (`404` otherwise, and while it is private with
*hide photos*), and answer `502` when the other server or the file fails. The browser may keep them for a day (`Cache-Control: private,
max-age=86400`; `private, no-store` while the screen is private). A client that plays no video ignores `clip`; with
`GET /api/photos?stills=1` the videos of a folder, which have no still, are left out.

`clips` (`background`, a `photoSource`, the `photos` of a special background with `immich` or `folder`), stored only where it differs
from the default: `{ live: "off"|"once"|"loop", videos: "off"|"also"|"only", repeat: "off"|"cut"|"fade"|"fadeLong"|"boomerang",
maxSec: 10|20|30|60|0, sound, volume }` (`"off"`, `"off"`, `"off"`, `20`, `false`, `60`; `0` = whole).

### E-ink image

`GET /eink/<key>` (also `/eink/<key>.png` and `.bmp`): the picture of one screen for a panel that only shows pictures
(`features.eink`). No session and no cookie: the key (`ek_` and 24 characters) belongs to the screen, is made in the admin and
opens nothing else. `HEAD` works too.

- Parameters: `width`, `height` (200..2000, at most 2.4 million pixels; 800×480), `rotate` (`0`, `90`, `180`, `270`),
  `colors` (`2`, `4`, `16`, `bwr`, `bwry`, `6`, `7`), `format` (`png`, `bmp`, `bmp24`), `dither` (`0`, `1`), `zoom` (70..160).
  Anything else is `400` with the reason in plain text. Examples: [INTEGRATIONS.md](INTEGRATIONS.md#e-ink-image).
- PNG with a palette of 1, 2 or 4 bits per pixel, BMP of 1 or 4, or 24 bits. Only the exact colours of the panel are used.
- `ETag` (of what is drawn and the parameters; `If-None-Match` → `304`), `Refresh-After` (seconds until it may change, on
  `200` and `304`), `Cache-Control: private, no-cache`.
- `503` with `Retry-After` when six pictures already wait to be drawn.
- `404` unknown key, `429` with `Retry-After` after 30 pictures a minute for a key or 20 wrong keys in ten minutes from an
  address, `501` when the server has no image library.
- Settings, stored only when changed: `screen.eink` = `{ design, weather, birthday, todo, refreshMin }` (`"today"`, `true`, `true`, `false`,
  `60`). `design`: `today`, `bigCalendar`, `twoWeeks`, `agenda`, `people`, `board`, `simpleDay`, `photoFrame`.

### Capabilities in `/api/health`

The admin and the display read these fields to decide which sections, actions and limits apply.

- `edition`: `'self-hosted'` here. `tenancy`: `'single'`. `runtime`: `'node'`.
- `pairCodeLength`: characters in the pairing code a TV shows (`6`).
- `features`: one boolean per feature: `homeassistant`, `news`, `customCss`, `htmlOverlay` (the HTML over a whole
  screen, `screen.overlays`; see [ARCHITECTURE.md](ARCHITECTURE.md#overlay-and-decorations)), `gallery`, `schedules`,
  `announcements`, `displayCommands`, `openDisplayAccess`, `insecureTls`, `googleCalendar`, `googleLogin`,
  `passwordLogin`, `apiTokens`, `webhooks`, `backups`, `importExport`, `includeSecrets`, `activity`, `setupWizard`,
  `status`, `accountMenu`, `microsoftCalendar`, `updates`, `feedback`, `privacy`, `doorbell`, `doorbellLive`,
  `carousels`, `immich`, `family`, `widgets`, `webWidgets`, `priceWidgets`, `familyPhotos`, `twoFactor`, `accountSettings`,
  `screenBuilder`, `valueHooks` (`/api/hooks/values`, the Valor card and the Value widget), `tokenScopes` (scopes on API tokens),
  `stockQuotes` (the Bolsa card can get quotes; Marco Cloud only when the service has a Finnhub key), `familyAccess`
  (each person's own phone dashboard, see "Family access"), `spotify` ("now playing" with the household's own Spotify
  app, see [Now playing](#now-playing)), `sourceRefresh` (the manual download buttons on *Estado*,
  `POST /api/admin/status/refresh`; the admin hides them when a server leaves it out), `photoSources` (a photo card or
  the sidebar's photo may have photos of its own, `GET /api/photos?for=`; the admin offers *Propias* only with it),
  `guestWifi`, `bins`, `notes`, `shifts` and `timetable` (the household cards and their pages, see
  [Household cards](#household-cards)), `commute` (the `commute` widget type, `GET /api/display/commute`, `/api/admin/test/commute` and
  `/api/admin/commute/key`, see [Commute times](#commute-times); Marco Cloud answers `false`), `kioskPower` (the
  *Salir del kiosko* and *Apagar* cards of Personalizado and `/api/display/power`, see
  [Kiosk and power cards](#kiosk-and-power-cards); Marco Cloud answers `false`), `mealie` (the meal plan from a Mealie
  server, `/api/admin/mealie/*`, `/api/admin/test/mealie` and `GET /media/mealie/<recipeId>`, see
  [Meal plan from Mealie](#meal-plan-from-mealie); Marco Cloud answers `false`), `videos` (the video library, the
  *Vídeos* layout and the *Vídeo* card, see [Videos](#videos); Marco Cloud answers `false`), `eventNotes` (the notes of
  iCal, Google and Microsoft events reach screens with *Touch screen* on, and each calendar has a switch for them,
  `calendar.sources[].notes`; the admin hides the switch without it), `cameras` (Marco's own cameras: *Admin →
  Cameras*, Marco cameras on the Cámara card and the doorbell, `/api/admin/cameras/*` and `/api/display/camera/*`, see
  [Cameras](#cameras)), `camerasLan` (MJPEG and go2rtc cameras and private addresses; without it only `snapshot`
  cameras on public `https`), `caldav` (CalDAV calendars, `/api/admin/caldav/*`; see [CalDAV accounts](#caldav-accounts)),
  `calendarWrite` (adding and changing events from touch screens and phones, `/api/display/calendar/*` and
  `GET /api/admin/calendar-write`; see [Changing events](#changing-events)), `calendarWriteAccounts` (also in Google and Microsoft
  calendars; Marco Cloud only reads those), `calendarFeed` (the private iCal link,
  `/api/admin/calendar-feed` and `GET /ical/<key>.ics`), `configHistory` (the change history of *Backups*, `GET /api/admin/history`, and the
  preview before a restore), `ownLists` (several own lists and shopping lists, see [Lists](#lists)), `designGallery` (the
  screen designs of marcohome.app in the editor's template picker, `GET /api/admin/designs`, see
  [Community designs](#community-designs)), `haIntegration` (what the Home
  Assistant integration uses: `GET /api/hooks/status`, `POST /api/hooks/show` and the token scopes `status` and `screen`)
  and `haApp` (this server runs as a Home Assistant app, see [ARCHITECTURE.md](ARCHITECTURE.md#home-assistant-app); off
  anywhere else), `weatherWarnings`, `airQuality`, `reminders` and `watch` (each part of
  [Weather warnings, reminders and monitoring](#weather-warnings-reminders-and-monitoring); the admin hides a part
  without its key), `eventImport` (events
  from a photo, a PDF or a text, see [Events from a document](#events-from-a-document)), `mcp` (assistants, see
  [Assistants (MCP)](#assistants-mcp)), `photoFolders` (photos
  from a folder or a WebDAV server, `/api/admin/photo-folders*`), `mqtt` (the MQTT client, `/api/admin/mqtt*`) and `eink` (the
  [e-ink image](#e-ink-image) of a screen; Marco Cloud answers `false` to these three), `touchActions`
  (`screen.touchMore`: the quick menu, moving events, meals and Undo, see [Touch screens](#touch-screens)), `touchPin`
  (`/api/admin/touch-pin`), `timers` (kitchen timers, `/api/hooks/timers`), `ambientVideo` (a video as the ambient effect, see
  [Videos](#videos); Marco Cloud answers `false`) and `doorbellWindow` (alerts in a window, see [Doorbell camera](#doorbell-camera)). A self-hosted server turns all of them on, except `haApp`,
  `googleCalendar` and `googleLogin` (on when `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are set),
  `microsoftCalendar` (Outlook and Microsoft 365 calendars, on when `MICROSOFT_CLIENT_ID` and
  `MICROSOFT_CLIENT_SECRET` are set), `accountMenu`, `accountSettings` and `feedback` (always off). `updates` is the update banner,
  *Status → Updates* and `/api/admin/update*`; Marco Cloud answers `false` and shows the CHANGELOG section of a new
  version once instead. `feedback` is Marco Cloud's *Help and feedback* form (account menu, sidebar and command
  palette), which sends `POST /api/admin/feedback` with `{ kind: 'problem'|'idea'|'other', message, meta }` to the
  people who run the service; a self-hosted admin never shows it. `privacy` is privacy mode (see
  [Privacy mode](#privacy-mode)); a server that does not filter events for it leaves it out and the admin hides the
  controls. `doorbell` is the doorbell overlay, its webhook and the admin card; `doorbellLive` means the frames are a
  live camera picture proxied from Home Assistant. A server with `doorbell` and without `doorbellLive` answers the
  frame URL with the latest snapshot it was given instead; the display works the same way with both. `carousels` is
  the *Carousels* page and `config.carousels` (a server without it would drop the section on save). `immich` is
  the Immich photo source and `/api/admin/immich/*` (Marco Cloud answers `false`). `family` is *Familia*: the
  `Familia` and `Menús` pages, the kids layouts, the family page on the phone and `/api/admin/family*`,
  `/api/family/*` and `/api/display/family*` (see [Familia](#familia)). `widgets` is the *Widgets* page, the
  `widget` layout and `POST /api/admin/test/widget`; `webWidgets` allows the `web` type (a page in a sandboxed
  frame). Marco Cloud answers `widgets: true`, `webWidgets: false` (see [Widgets](#widgets)). `priceWidgets` allows
  the `prices` type, `GET /api/display/prices` and `/api/admin/test/prices`, `/api/admin/prices/token` (see
  [Electricity prices](#electricity-prices)). `familyPhotos` allows profile photos of the family members
  (`POST /api/admin/family/photos` and `GET /media/avatars/<id>`, see [Familia](#familia)); without it the admin
  offers emoji only. `twoFactor` is two-step sign-in with an authenticator app (`/api/admin/2fa*` and
  `POST /api/auth/2fa`, see [Two-step sign-in](#two-step-sign-in)); Marco Cloud answers `false` and has its own on the
  account page. `accountSettings` puts a Marco Cloud account's settings on the admin's Account page (see
  [Account mode](#account-mode)).
- `limits` (optional): plan limits such as `screens`, `sources` or `devices`. Absent means no limit beyond the
  config validator's own caps (12 screens, 50 calendars, 20 news feeds, 1000 local events, 500 birthdays,
  100 countdowns, 6 carousels, 20 widgets). `widgetMinRefreshSec` is the shortest widget refresh the server takes
  (Marco Cloud: 30). `customCssBytes` and `htmlOverlayBytes` cap the custom CSS and the HTML overlays of a screen
  (UTF-8 bytes; all of a screen's overlays together). The admin disables "add" at the limit and flags a config that goes over it.
- `displayOrigin` (optional): absolute origin that serves `/d/<key>` and `/pair`. Absent means the same origin. The
  admin opens screens (preview, *View screen*) at `<displayOrigin or its own origin>/d/<key>` when it has the private
  links (a server in private mode, or one without open display access), else at `/?screen=<slug>`. The preview adds
  `?preview=1`: with the admin's session that page is never counted as a connected display, and it does not read or write the browser's stored
  device token, client id or cached data.
- `adminOrigin` (optional): absolute origin of the admin, for displays served from another origin. Absent means the
  same origin. The admin in Home Assistant's sidebar gets both: `displayOrigin` is the app's own address and port, and
  `adminOrigin` the one where accounts are linked (it is `PUBLIC_URL` when that is set).
- `lanAddresses` (optional): this server's LAN addresses (as in `/api/setup/status`). Only sent to a client on the
  server itself (loopback, not relayed by an untrusted proxy, allowed host name), so the pairing screen of a kiosk on
  `http://localhost` can say where other devices reach the admin.

Clients treat a response with no `features` field (servers older than 0.5.0) as having every feature on, except
`accountMenu`, `microsoftCalendar`, `updates`, `feedback`, `privacy`, `doorbell`, `doorbellLive`, `carousels`,
`immich`, `family`, `widgets`, `webWidgets`, `priceWidgets`, `familyPhotos`, `twoFactor`, `accountSettings` and the
newer opt-in keys (`screenBuilder`, `familyAccess`, `spotify`, `sourceRefresh`, `photoSources`, `commute`, `kioskPower`, `mealie`, `videos`, `eventNotes`, `cameras`, `camerasLan`, `configHistory`, `caldav`, `calendarWrite`, `calendarWriteAccounts`, `calendarFeed`, `ownLists`, `designGallery`, `haIntegration`, `haApp`, `guestWifi`, `bins`, `notes`, `shifts`, `timetable`, `weatherWarnings`, `airQuality`, `reminders`, `watch`, `eventImport`, `mcp`, `photoFolders`, `mqtt`, `eink`, `touchActions`, `touchPin`, `timers`, `ambientVideo`, `doorbellWindow`). A key missing
from `features` counts as off only when `edition` is not `'self-hosted'`, and a missing opt-in key (the ones just
listed) is always off.

### Videos

Self-hosted only (feature `videos`). The library lives in `<data>/videos`, with its poster frames and what the
browser read of each video (length, size) in `<data>/videos/.posters/` and `<data>/videos/.meta.json`.

- `GET /api/admin/videos`: `[{ name, url, size, mtime, uploadedAt, duration?, width?, height?, poster? }]`, newest
  upload first.
- `POST /api/admin/videos?onConflict=rename|replace|skip` (multipart, `X-Requested-With` required): one file in the
  field `video`, at most 2 GiB, streamed to disk. It must be MP4, M4V or MOV (an ISO `ftyp` box at byte 4) or WebM
  (the EBML header), checked from its first bytes, else `415`; too big is `413`. The name is made safe (lower case,
  no folders); a taken name gets a number (`rename`, the default), is replaced, or is skipped. Answers
  `{ status: 'created'|'renamed'|'replaced'|'skipped', name, ... }`.
- `POST /api/admin/videos/<name>/poster` (multipart): an optional `poster` (JPEG or WebP, at most 2 MB, checked from
  its bytes) and the fields `duration` (seconds, 0 to 48 h), `width` and `height` (both or neither, 1 to 16384).
  The admin grabs a frame at about 1 second right after an upload and sends it here.
- `DELETE /api/admin/videos/<name>`.
- `GET /api/display/videos[?item=<card id>|ambient]` (display key): the playlist of the requesting screen's *Vídeos* layout,
  of one *Vídeo* card of its Personalizado layout, or the one video behind the calendar (`ambient`): `{ items: [{ src, poster?, name, duration? }], hash }`. The
  display never names a file or an album: the list comes from the saved settings. A video removed from the library
  just drops out of the list. While the screen is private with *hide photos* the answer is
  `{ items: [], hash: 'hidden', hidden: true }`.
- `GET /media/videos/<name>/play?v=` (also without `/play`) and `GET /media/video-posters/<name>?v=`: the file, with `Range` requests (`206`),
  `X-Content-Type-Options: nosniff` and `Cache-Control: private`. Allowed for an admin session, or for a display
  whose screen plays that video (its layout or one of its cards, all videos when the settings name none). Refused
  while that screen is private with *hide photos*.
- `GET /media/immich-video/<assetId>`: an Immich video of an album that a screen plays (here or [among its photos](#photos-that-move)), streamed from Immich's
  `/api/assets/<id>/video/playback` with no copy on disk. A valid `Range` header is passed on, and the status
  (`200`, `206`, `416`), length, range and type come back as Immich sends them. Any other asset is `404`. The
  poster is the asset's thumbnail through `/media/immich/<assetId>`.

The video behind the calendar: `background.ambient: "video"` with `background.ambientVideo: { source: "local"|"immich", file?, albumId?,
assetId?, repeat: "cut"|"fade"|"fadeLong"|"boomerang", dim: 0..0.9 }` (`"fadeLong"`, `0.8`). A server without videos refuses it. The media
routes serve that one video, only to a screen that shows it.

Settings (`screen.video` on the *Vídeos* layout, the props of a *Vídeo* card): `source` (`local` or `immich`),
`files` (at most 200 names; empty means every video), `immichAlbumIds` (at most 10), `order` (`name`, `newest`,
`random`), `sound` (default `false`), `volume` (0 to 100, default 60), `fit` (`contain` or `cover`, default
`contain`) and, on the layout only, `clock` (default `false`). Marco Cloud refuses the layout and the card.

### Kiosk and power cards

Two *Navegación* kinds of a Personalizado screen, self-hosted only (`edition: 'local'`, feature `kioskPower`), with the
props of the other buttons (`label`, `icon`, `show`) and at most one of each per screen: `nav.kiosk` (*Salir del
kiosko*) closes the kiosk browser and `nav.poweroff` (*Apagar*) powers off the computer that runs the server. Marco
Cloud refuses both kinds in a config and draws them as `disabled: 'feature'`.

The display draws them only with `canvas.taps` (touch on, not private, a trusted display), and asks nothing when it was
not opened at `localhost`, `127.0.0.1` or `[::1]` or has no kiosk key (the card says it only works on the Pi that runs
Marco). The kiosk key is `kioskToken` in `data/secrets.json` (made at start, never exported): `deploy/kiosk.sh` reads it
from the data folder, like the screen's private link, and opens the page with `#kp=<key>`; the page keeps it in
`sessionStorage`, takes it out of the address and sends it as `X-Marco-Kiosk`. A first tap
arms the card for 4 seconds; the second one sends the request. The admin preview and the demo never ask.

`GET /api/display/power?item=` and `POST /api/display/power` answer only when all of these hold, in this order:

- the request comes straight from this machine: the socket's own address is loopback (not `req.ip`, whatever
  `TRUST_PROXY` says), there is no `Forwarded`, `X-Forwarded-For`, `X-Forwarded-Host`, `X-Forwarded-Proto`,
  `X-Real-IP`, `Via`, `CF-Connecting-IP` or `True-Client-IP` header (a reverse proxy on the same machine connects from
  127.0.0.1 too), and `Host` is `localhost`, `127.0.0.1` or `[::1]` with any port. Else `403 { error: "not_local" }`;
- for the POST: `Content-Type: application/json` (else `415`), and `Origin` is exactly `http://<Host>` with
  `Sec-Fetch-Site`, when sent, `same-origin` (a sandboxed web widget sends `Origin: null`). Else `403 not_local`;
- `X-Marco-Kiosk` is the kiosk key (compared in constant time). Else `403 { error: "not_kiosk" }`. This is what stops a
  proxy or port forward on the same machine that adds no header of its own (a bare `proxy_pass`, `ssh -L`, socat), and
  any other program on it;
- the display access of every display request (a key or device token in private mode, `401` without it), a display the
  server trusts, and a screen with *Permitir tocar en la pantalla* on that is not private and shows that card now (not
  hidden, its schedule and its condition on). Else `404 { error: "not_found" }`.

The POST then counts: at most 6 a minute per action for the whole server (`429 { error: "rate_limited" }` with
`Retry-After`). `409 { error: "no_runtime" }` when the server has no runtime folder (`RUNTIME_DIRECTORY` from systemd, or
`MARCO_RUN_DIR`: Docker and a server started by hand have none) and `409 { error: "not_enabled" }` for `off` before
`sudo marco power on` (the unit file and its `multi-user.target.wants` link), or when an earlier request is still
waiting after 10 seconds (the unit is installed but stopped: that request is dropped). Within 30 seconds of an accepted
request it answers `202 { ok: true, already: true }` and does nothing. An accepted request answers `202 { ok: true }`, is logged as `display.kiosk_exit` or
`display.poweroff` (`{ screen, item }`, actor `display:<slug>`, level `warn`) and is carried out a moment later
(server/power.js): the server writes a new number to `<runtime>/kiosk-exit`, which `deploy/kiosk.sh` watches, or
creates `<runtime>/poweroff`, which `marco-power.path` watches. Refused requests are not logged. The second tap is checked
only on the screen: a script running in the display's own origin (an XSS, or code an admin put there) could send the
POST without a touch. HTML cards and overlays are sandboxed (opaque origin) and web widgets of the display's own origin
are never framed, so neither can. How the two sides
work: [ARCHITECTURE.md](ARCHITECTURE.md#kiosk-and-power-cards).

### Account mode

A multi-tenant server (`tenancy: 'multi'`) signs people in on its own account pages instead of the admin's login
screen. `GET /api/auth/me` then returns `user.method: 'account'` and an `account` block:
`{ loginUrl, accountUrl, sessionsUrl, deleteUrl, household: { name, role } }`. The admin:

- sends the browser to `loginUrl?next=<path and hash>` when it is signed out or a call answers 401. `next` is
  always a path under `/admin/`;
- after `POST /api/auth/logout`, goes to the `next` path in the response, or to `loginUrl`;
- shows the household and the account links in the header menu, and also sends `POST /api/account/lang {lang}`
  when the language changes;
- replaces the Security page with an Account page (same `#/security` route) that renames the household with
  `PATCH /api/admin/household {name}` (60 characters at most).

With `features.accountSettings` the Account page holds the whole account, and the header menu only links to it:

- language: `POST /api/account/lang {lang}` (also sent when the admin's language changes);
- password: `POST /api/account/password {current, password}`, or `{password}` alone for an account that has none
  yet (allowed from a session signed in within the last 10 minutes; older ones get `401 {code: 'reauth'}`);
- two-step verification: `GET /api/account/two-factor` (`{ enabled, enabledAt, recoveryLeft, hasPassword }`) and
  `POST /api/account/two-factor/setup|enable|disable|recovery-codes`, with the same bodies as `/api/admin/2fa*`;
- Sign in with Google: `GET /api/account/google` (`{ enabled, hasPassword, linked }`) and
  `POST /api/account/google/disconnect`;
- sessions: `GET /api/auth/sessions`, `DELETE /api/auth/sessions/:id`, `POST /api/auth/logout-all`;
- `GET /api/account/export` (a JSON download), and deleting the account with `POST /api/account/delete {password}` or
  a confirmation link by email (`POST /api/account/delete/start`).

A `401` with `code: 'reauth'` from these calls asks for a recent sign-in for that one change: the admin shows the
message and stays signed in.

Links in the `account` block must be paths on the same site or `http(s)` URLs; the admin ignores anything else.

Every call the admin makes is listed in `web/shared/adminContract.json` (method, path, query keys, gating feature,
request type and top-level response keys), generated from `web/admin/api.ts` and `web/shared/types.ts` by
`npm run contract`. A server that turns a feature off answers that feature's routes with
`404 {"error":"feature_unavailable"}`.

Error codes the admin translates (`web/admin/apiErrors.ts`), read from `code` first and then `error`:
`rate_limited`, `screen_limit`, `limit_exceeded`, `feature_unavailable`, `conflict`, `photo_quota`, `readonly`. A
`details[].message` with one of these codes is translated too. Any other error shows the server's own text.

`CalEvent`: `{ id, sourceId, title, start, end, allDay, location, color, emoji, kind, multiDay, age?, busy? }`.
`kind` is the calendar's, except for a Google Contacts birthday from a linked Google account: `kind: "birthdays"` with
the Google calendar as `sourceId` and no `age` (Google gives no year).
`start`/`end` are ISO strings with offset, or `YYYY-MM-DD` for all-day events (`end` exclusive). `busy: true` marks a
privacy-mode block: `title` is "Busy" in the screen's language, `location` and `emoji` are empty, `color` is the
calendar's.

### Server-Sent Events (`/api/stream`)

| Event | Data | When |
|---|---|---|
| `hello` | `{ revision, screenId, targetKind, slug, clientId, serverVersion, now, activeAnnouncementIds, doorbellId, streamToken }` | on connect. `streamToken`: a random name for this connection, for the camera's WebRTC routes (SSE only). `doorbellId`: the ring on this screen or `null` (a display showing another one closes it). On a carousel `screenId` / `slug` are the carousel's, `targetKind` is `"carousel"`, and the announcements and ring cover all its screens |
| `config` | `{ revision }` | config saved; the display refetches its config and re-renders without reloading |
| `events` | `{ hash }` | calendar data changed (also refetch countdowns) |
| `photos` | `{}` or `{ hidden: [file, …] }` | gallery changed (`hidden` lists photos just taken out of the rotation; a display showing one of them moves on right away), or another special background rule holds on the screen or on one of its photo cards or its sidebar photo with photos of their own (sent to that screen's displays only); the display asks `/api/photos` again (and `?for=` for those cards) and changes the photo at once when `rule` changed |
| `reload` | `{}` | "Refresh displays", display command or webhook; also sent (then the stream is closed) when a config save leaves the stream's `?screen=` naming nothing |
| `announce` | `Announcement` without `by` | announcement sent; replayed on connect while still active |
| `weather` | `{}` | the weather warnings changed: the display asks for `GET /api/weather` again |
| `announce-clear` | `{ id \| null }` | announcement removed early (`null` = all) |
| `identify` | `{ name, slug, clientId, durationSec }` | show the screen name full-screen |
| `night` | `{ mode: "on" \| "off" \| "auto" }` | night mode override |
| `sweep` | `{}` or `{ seconds }` | screen care's *Try now*: a refresh sweep now, `seconds` long (absent: the screen's own setting, else 60). Not while an alert, the doorbell, *Identify* or a black screen is showing. Polling displays get it for 60 s |
| `privacy` | `{ active, screenId }` | privacy mode of this screen, or of one its cards and quick menu lead to, turned on or off (admin, webhook, schedule, or a period that ended); the display refetches its config, events, countdowns and photos |
| `webrtc` | `{ sessionId, itemId, type: "session" }`, `{ …, type: "answer", answer }`, `{ …, type: "candidate", candidate }` or `{ …, type: "closed", failed? }` | only to the stream that sent a camera's WebRTC offer: Home Assistant took it (candidates may be sent now), its SDP answer, one of its ICE candidates, or the session is over (`failed`: the camera did not start). An event can arrive before the answer of the offer request |
| `doorbell` | `{ id, screenId, startedAt, updatedAt, expiresAt, sound, frames, refreshMs, kind?, priority?, label?, live?, liveCam? }` | someone rang or a camera saw motion (`kind`: `"motion"` for a motion alert, absent for a doorbell ring; `priority`: only when not the default of its kind (ring 10, motion 5); `label`: plain text, the request's or a motion alert's Marco camera name; a ring that takes over a motion alert keeps its `id` and drops `kind`. A display on a carousel shows the most important alert of its screens and keeps the others: when that one ends, the most important one still running shows; `screenId`: the ringing screen; a display on a carousel asks for its frames with `?screen=<screenId>`); replayed on connect while it lasts. The same `id` again with a later `expiresAt` extends it. `frames: false` = no camera, `refreshMs` = time between two frame requests (750). `live`: `"mjpeg"` or `"go2rtc"` for a Marco camera that moves (self-hosted only), with `liveCam` (its id, so a ring that names another camera restarts the video), see [Doorbell camera](#doorbell-camera) |
| `doorbell-end` | `{ id }` | the ring was dismissed |
| `todo` | `{}` | an own list changed, or the tasks of the Microsoft To Do, Google Tasks, Todoist or Home Assistant lists changed (read every 5 minutes, Home Assistant's as they change, or a task ticked on a screen): the display refetches its config, where they are `todo.items` |
| `cards` | `{}` | a note, the guest wifi or another household card of this screen changed: ask for `GET /api/display/house` again |
| `family` | `{ rev }` | Familia changed: a routine ticked (phone, TV or admin), stars, a reward, an import, a new or removed family link. Displays with a kids layout ask for `GET /api/display/family` again |
| `access-code` | `{ id, code, name, expiresAt, url }` or `{ clear: true, id, expiresAt }` | the admin asked to show a family access code on this screen: the display draws the code, the person's name and a QR code of `<url>#code=<code>` (`url` is `…/my?lang=<household language>`) until `expiresAt` (two minutes). `clear` takes the code with that `id` down early (used, replaced, person removed). Never a token, and only sent to displays in with a screen key, a device token or the admin session (never in open display access mode) |
| `ha` | `HaSnapshot` | Home Assistant states of a Personalizado screen: the full snapshot when the stream opens and when the connection to Home Assistant changes (`full: true`), then only the aliases that changed (`full: false`), at most one event a second per screen, aimed at that screen (`screenId`). Not sent on the poll channel |
| `values` | `ValuesSnapshot` | Pushed values of a screen (its Valor cards and Value widgets): the snapshot when the stream opens (`full: true`, only for a screen that shows a key), then the keys that changed (`full: false`, `null` for a key that was cleared), at most one event a second, only to the screens that show those keys and never while one is private. Not sent on the poll channel |
| `ping` | `{ t }` | every 25 s |
| `revoked` | `{ code: "invalid_key" \| "key_required" }` | the link was regenerated or replaced by an import, the device revoked or dropped by an import, the screen deleted, display access switched to private for a keyless display, or (`key_required`) the admin session a stream was opened with ended (logout, logout everywhere, password change); the server then closes the stream. Every stream's credential is re-checked after config saves, imports, session revocation and on each heartbeat |

Displays whose screen has alerts disabled do not receive `announce`. A display on a carousel receives the events of
every screen in it (and of the carousel id, for display commands), and `announce` when one of the screens it targets
has alerts on.

### Poll channel (`/api/display/poll`)

Used when `/api/health` says `live: 'poll'`. The credential travels in `X-Marco-Key`, as for the other display
endpoints, and the same `401` / `403` answers apply (the display then shows the pairing or "no longer valid" screen,
so there is no `revoked` command).

| Query | Meaning |
|---|---|
| `client` | the display's client id (as on `/api/stream`) |
| `cursor` | the `cursor` of the previous answer; empty on the first poll |
| `rev` | the config revision the display has |
| `hidden` | `1` while the page is hidden |
| `preview` | `1` for the admin preview, with an admin session: commands still arrive, but the poll is not listed as a display. Without the session it is a display like any other |

Answer `{ revision, screenId, targetKind, now, serverVersion, cursor, reset, commands, activeAnnouncementIds?, next }`
(on a carousel `screenId` is the carousel's id, so a switch between its screens never reloads the page):

- `commands`: in order and already filtered to this display. Each one is `{ type, ...payload }` with the SSE event
  names and payloads: `reload`, `night`, `sweep`, `identify` (filled in for this display), `announce`, `announce-clear`,
  `photos`, `events`, `weather`, `privacy`, `doorbell`, `doorbell-end`, `family`, `todo`, `cards`, `timers` and
  `access-code`.
- `reset: true` on the first poll, after a server restart, or for a cursor the server no longer knows. `commands` then
  only holds the announcements still active on this screen, like the replay on `/api/stream`, and old commands are
  never replayed.
- `activeAnnouncementIds`: present on a reset and whenever `commands` holds `announce` or `announce-clear`.
- `doorbellId`: present on a reset, the ring on this screen or `null`. A reset also replays that ring as a `doorbell`
  command.
- `revision`: the display refetches its config, events and countdowns when it differs from its own. `screenId`: a
  different one (the paired device was moved) reloads the page. `serverVersion`: a newer server reloads the page once.
- `next`: milliseconds until the next poll. Self-hosted answers 30 s, 3 min while hidden, and 5 s while someone has
  *Connected devices* open or just sent a command. The display adds ±10 % and keeps it between 3 s and 15 min; on
  errors it waits 5 s, doubling up to 5 min.

The self-hosted server keeps the last 500 events in memory. Commands expire: `identify` after 60 s, `announce`,
`doorbell` and `access-code` at their `expiresAt`, the others after 10 min. Over the poll channel a ring reaches a display on its next
poll (5 s for 3 minutes after any command, else up to 30 s), so a doorbell is only immediate with SSE. A display that polled in the last 4 minutes is listed as connected and
counts in `delivered` (at most 24 client ids per address, as for streams). A new private link, a revoked device or
a switch to private access takes its pollers off the list at once; their next poll gets `401` / `403`.

### To-do settings

Each to-do surface picks what it shows (`server/core/todoCore.js`): the to-do part of a screen (`screens[].todo`, the
classic layouts) and every `todo` card of a *Personalizado* screen (its `props`, at most 4 per screen).

| Key | Value |
|---|---|
| `listIds` | `null` (every list of tasks, the default; never a shopping list) or the lists to show: `"local"` (the tasks typed in Marco), `todo.boards` ids (`tb_…`, the other own lists) and `todo.lists` ids (`tl_…`). Unknown ids are dropped on save; a list removed from `todo.lists` is dropped too, and a surface with none left shows every list again |
| `title` | `""` (the usual *Tareas* in the screen's language, or the list's name when exactly one Microsoft list is picked) or up to 40 characters |
| `icon` | `""` (✅) or an emoji |
| `filter` | `"all"` (default), `"important"` (starred tasks) or `"due"` (due today or before, in the household's time zone). Typed tasks have no star and no due day, so they only show with `"all"` |
| `add` | `true`: a touch screen may add to its lists of tasks (stored only when on). A shopping list always has the button |
| `look` | `"plain"`: a card with only shopping lists draws them as a plain list instead of by aisle (stored only then) |

The server sends a screen only the lists its surfaces show (the to-do part when it is on, or its cards, also those inside a
*Rotativa*; not hidden ones), and the display filters `todo.items` for each surface. The admin's preview (`?preview=1`
with its session) also gets `previewTasks`, the tasks of every list of `todo.lists`, since a draft may pick another one. A
surface with nothing to show is not drawn, as before. Privacy mode changes nothing here (the to-do list is shown as
usual, only ticking by touch stops).

### Lists

The household's own lists: the original one (id `local`, its items have no `board`) and up to 11 more in
`config.todo.boards` = `[{ id: "tb_…", name, kind: "todo" | "shopping", emoji }]`. Items stay in `config.todo.items`:
`{ id, text, done, board?, qty?, unit? }`. `config.todo.aisles` keeps the aisle the owner chose for an item and
`config.todo.familyLists` the lists the family page shows. The rules are `server/core/listsCore.js`, the words of each
aisle `server/core/aisleWords.js`, and every change goes through `server/lists.js`.

These four keys never travel with `PUT /api/admin/config`: whatever the body says, the lists of now stay. A change of a
list is one item, applied to the lists as they are at that moment, and it does not raise the revision. Screens get the
`todo` event; `todo.rev` in the display config and `listsRev` in `hello` say whether a display that was away missed one.

A shopping list takes the quantity out of the text (`2 leches`, `leche x2`, `500 g de harina` → `qty`, `unit`), adds up
the same item instead of repeating it, and works out the `aisle` of each item from its words, in the household's language
first: `produce`, `bakery`, `meat`, `dairy`, `frozen`, `pantry`, `drinks`, `cleaning`, `care`, `baby`, `pets`, `other`.

The same routes for three pages, each with its own access: `/api/admin/lists` (session), `/api/member/lists` (a person
with the permission `lists`, every list) and `/api/family/lists` (the family link, only `config.todo.familyLists`).

| Method & path (under each of them) | Notes |
|---|---|
| `GET …` | `ListsState`: `{ rev, lang, lists: [{ id, name, kind, emoji, items: [{ id, text, done, qty?, unit?, aisle? }], suggest? }], aisles, applied, meals }`. `suggest`: things often bought that are not on the list. `aisles`: the aisles somebody corrected, by item; the family page gets only those of the items and suggestions of its lists. With `?rev=<rev>` it waits up to 25 s for a change, and answers `{ rev }` alone when there was none |
| `POST …/ops` | `{ ops: [ListOp] }`, at most 50 → `{ ok, results, state }`, one result per change (`{ ok, item, list, text, merged?, same? }` or `{ error }`; one that fails stops nothing). `add` `{ id?, list, text, qty?, unit? }`, `done` `{ item, done }`, `edit` `{ item, text?, qty?, unit?, aisle? }`, `move` `{ item, before }`, `remove` `{ item }`, `clear` `{ list, ids? }` (the ticked ones). An `add` with an `id` of its own (`t_…`) may be sent again after a lost answer: it counts once |
| `GET …/meals` | `{ meals: [{ key, date, slot, text, added }] }` for the next 14 days (`added`: when its ingredients went on a list, or `null`) |
| `POST …/meals/items` | `{ list, meals: [key] }` → `{ meals: [{ …meal, own, items: [{ text, qty?, unit?, have }], error? }] }`: the ingredients of each Mealie recipe, or for a meal typed in Marco (`own`) the ones used the last time, else what its words say. `have`: already on the list. `error`: Mealie did not answer |
| `POST …/meals/add` | `{ list, meals: [{ key, items: [{ text, qty?, unit? }] }], again? }` → `{ ok, n, state }`. `409 already_added { meals }` when some already are on a list; `again: true` adds them anyway |

Only the admin: `POST /api/admin/lists/boards { name, kind, emoji, family }`, `PATCH /api/admin/lists/boards/:id { name?,
emoji?, family? }` (`local` only has `family`) and `DELETE /api/admin/lists/boards/:id` (with its items; screens stop
showing it). `409 too_many_lists` past 12. At most 200 items per list (`todo_full`); 90 requests with changes a minute per
person, family link or admin (`429 rate_limited`).

## Authentication

| Method & path | Notes |
|---|---|
| `GET /api/auth/me` | `{ user: { email, name, picture, method } \| null, needsSetup, googleConfigured, passwordLoginEnabled, mustChangePassword, passwordFromEnv }`. `method` is `'password'` or `'google'` here; Marco Cloud answers `'account'` and adds `account: { loginUrl, accountUrl, sessionsUrl, deleteUrl, household: { name, role } }` and `microsoftConfigured` (Microsoft calendars on for this account; a self-hosted server sends it too, true when `MICROSOFT_CLIENT_ID` and `MICROSOFT_CLIENT_SECRET` are set) |
| `POST /api/auth/login` | `{ password }`; `409 { needsSetup: true }` while the install has no password yet. With two-step sign-in on, a right password answers `{ twoFactor: true }` and no session yet |
| `POST /api/auth/2fa` | `{ code }`: the 6-digit code or a recovery code after `{ twoFactor: true }` (or after Google) → `{ user, recoveryLeft? }`. `401 { code: 'code_invalid', attemptsLeft }`, `401 { code: 'challenge_expired' }` (type the password again), `429` |
| `POST /api/auth/logout`, `POST /api/auth/logout-all` | log out this session / every session |
| `GET /auth/google/login` | "Sign in with Google" (email must be in `auth.allowedGoogleEmails`; if the list is empty, the first Google login made while already logged in with the password adds itself) |
| `GET /auth/google/connect` | Link a Google account for calendars (scope `calendar.readonly`, offline access); requires a session |
| `GET /auth/google/callback` | OAuth redirect URI: `${PUBLIC_URL}/auth/google/callback` |
| `GET /auth/microsoft/connect` | Link a Microsoft account for calendars (`openid email profile offline_access Calendars.Read Calendars.Read.Shared`, PKCE); requires a session and `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` |
| `GET /auth/microsoft/callback` | OAuth redirect URI: `${PUBLIC_URL}/auth/microsoft/callback`. Back to `/admin/?microsoft=<email>` or `/admin/?error=microsoft_<code>` |

### Two-step sign-in

Optional (`features.twoFactor`), off until the admin turns it on in *Security*. It is a property of the admin, not of
a sign-in method: after a right password, and after Google when Google sign-in is on, the server keeps a challenge
(5 minutes, 5 wrong codes) and the browser only holds its random id in the session cookie. No session exists until
`POST /api/auth/2fa` accepts a code, so `/api/auth/me` answers `user: null, twoFactorPending: true` meanwhile and every
admin route answers `401`. Codes are RFC 6238 TOTP (SHA-1, 6 digits, 30 seconds, one step of drift either way); a
code, or an older one, is never accepted twice. Wrong codes count toward the same per-address limit and shared budget
as passwords and are logged as `auth.2fa_failed`. The secret and the hashes of the recovery codes live in
`data/secrets.json` and are never exported, so an import or a restore leaves two-step sign-in as it is. Turning it on
or off ends no session.

| Method & path | Notes |
|---|---|
| `GET /api/admin/2fa` | `{ enabled, enabledAt, recoveryLeft }` |
| `POST /api/admin/2fa/setup` | `{ password? }`: needs a sign-in in the last 10 minutes or the password (`403 password_required`) → `{ secret, uri }` (base32 and `otpauth://`, the admin draws the QR code itself) |
| `POST /api/admin/2fa/enable` | `{ code }`: the first code from the app, within 15 minutes of the setup → `{ ok, recoveryCodes }` (10, shown once; only their hashes are kept). `auth.2fa_enabled` |
| `POST /api/admin/2fa/disable` | `{ password }` (password sessions) or `{ code }` (a code or a recovery code, from a session that signed in within 10 minutes; else `403 reauth_required`). `auth.2fa_disabled` |
| `POST /api/admin/2fa/recovery-codes` | same proof as disabling → `{ ok, recoveryCodes }`; the old codes stop working. `auth.2fa_codes_renewed` |

In Home Assistant's sidebar neither proof is asked for (`{}`). Locked out (no phone, no recovery codes): `marco disable-2fa`, or
stop the server and run `node server/disable-2fa.js [--data-dir <dir>]` as the user it runs as (root is refused, unless
`secrets.json` is root's). It removes the two-step settings from `secrets.json` and logs `auth.2fa_disabled`.

## Setup (first run)

A fresh install has **no admin password** (and no default one): until the setup wizard completes, the admin panel
shows the wizard and the display shows a welcome screen. Installs that already have a password hash never enter
setup. When `ADMIN_PASSWORD` is set and no hash exists yet, it becomes the initial password at startup (headless
installs) and setup is skipped; the panel then offers to change it (`passwordFromEnv`).

| Method & path | Notes |
|---|---|
| `GET /api/setup/status` | `SetupStatus`: `{ needsSetup, googleConfigured, version, suggestedLanguage }`; while `needsSetup` also `tokenRequired`, `tokenValid` (when an `x-setup-token` header was sent; `null` otherwise; a wrong token counts towards the lockout below, `429` while locked), `defaults` and, for LAN clients, `lanAddresses` (real LAN interfaces only; empty in a container unless `LAN_ADDRESS` is set). In Home Assistant's sidebar also `ingress: true` and `displayOrigin` (where the screens open), and `tokenRequired` is `false` |
| `POST /api/setup/test-ics` | `{ url }` → `TestIcsResponse` (the wizard's "Test" button). Unauthenticated, so it refuses loopback, link-local / cloud-metadata, multicast and unspecified destinations (also after redirects) and returns only generic errors (`address not allowed`, `HTTP <status>`, `could not load the calendar`) |
| `POST /api/setup/complete` | `SetupRequest` → `{ ok, user, screen: { id, slug, name, displayPath }, displayAccess }` and a session cookie (logged in). `displayPath` = the screen's private link `/d/<key>` |

`SetupRequest`: `{ password, passwordConfirm, language: es|en|pt|nl|da|pl|de|ca|fr|it, screenName, location?: { name, lat, lon, timezone },
timezone? (when the location is skipped), units?: metric|imperial, format24?, calendars?: [{ name, url, kind: holidays|generic }] (≤ 20), photos?: { source:
stock|gallery|mixed }, layout?: { preset }, accent?: #rrggbb, ambient?: aurora|particles|none, theme?: dark|light }`.
`layout.preset: "planner"` also sets the screen's `calendar.weeks` to `"auto"` and `calendar.eventStyle` to
`"cards"`, as picking that layout in the admin does; other layouts leave them alone.
The password must have at least 10 characters, must not be a common password or a trivial pattern (`1234567890`,
`aaaaaaaaaa`, `qwertyuiop`, `password2024!`…) and must equal `passwordConfirm` (the same rules apply to
`PUT /api/admin/password`). In Home Assistant's sidebar both may be left empty: the install then has no password, and
the admin opens only there until one is set.

Rules for the mutating setup endpoints:

- **Single use**: once a password exists they answer `409 { error: "setup already completed" }`.
- **Race-safe**: the first `complete` claims the wizard before hashing; a concurrent one gets `409`.
- **JSON only, same origin**: `Content-Type: application/json` is required (`415` otherwise, even for an empty body)
  and a present `Origin` must match the host and be an allowed host name (`403`). Requests whose `Host` is not an
  allowed name get `421` on every route except `/api/health` and `/api/hooks/*` (DNS-rebinding guard: IP literals,
  `localhost`, single-label names, `*.local`/`*.lan`/`*.home.arpa`/`*.internal`, the `PUBLIC_URL` host, `ALLOWED_HOSTS`).
- **Validation**: `400 { error, details: [{ path, message }] }`; nothing is written until everything is valid.
- **Setup token**: with `SETUP_TOKEN` set, every request needs it (`x-setup-token` header or `{ token }` in the
  body). `SETUP_REQUIRE_TOKEN=1` (set in the Docker image) and an install whose config was saved before (revision > 1,
  i.e. `secrets.json` was lost) require the random per-process token in the same way. Otherwise LAN clients need no
  token (a loopback/private address that was not relayed by a proxy missing from `TRUST_PROXY` and is not the
  container's gateway), and any other client needs the per-process token printed in the server log at startup
  (`[setup] Open http://localhost:PORT/admin/?setup=<token> to finish setup`, plus one line per detected LAN address
  and the `PUBLIC_URL` when it is not localhost; replace `localhost` with the server's address from another device).
  Missing/wrong token → `403 { code: "token_required" | "invalid_token" }`; 10 wrong tokens (on any setup endpoint,
  `/status` included) from one IPv4 address or IPv6 /64 → `429` for 10 minutes. A locked client is still let in with
  a strong token (the generated one, or a `SETUP_TOKEN` of 20+ characters), so a neighbour cannot lock the owner out.
- A `secrets.json` that exists but cannot be read stops the server at startup (it is never replaced by defaults).
- Activity entries: `auth.setup_completed`, `auth.setup_rejected` (throttled).

## Admin API (session required)

**Configuration**

| Method & path | Notes |
|---|---|
| `GET /api/admin/config` | Full `StoredConfig` |
| `PUT /api/admin/config` | Validate + save (revision + 1, backup first, SSE `config`). Body = `StoredConfig` plus an optional `baseRevision`: the revision the admin loaded. When the config was saved since then (another tab or device, or the server itself, for example the first Google sign-in adding the allowed email) the answer is `409 { error: "conflict", revision }` and nothing is written; the admin then offers to load the saved version or to save its changes on top of it (parts it did not change keep the saved value) with the new `baseRevision`. Without `baseRevision` (or `null`) the last write wins, as before 0.5. `400 { error, details: [{ path, message }] }` when invalid. The optional `admin` key holds the admin's own preferences (the Home page's cards, the side menu, see `config.admin` in ARCHITECTURE.md); it is kept only when it differs from the default and no display ever gets it |
| `PUT /api/admin/password` | `{ current, next }`: same password rules as the setup wizard (`400 { code: too_short \| too_common \| too_long }`); also logs out other sessions |
| `GET /api/admin/screens/template?name=` | New `ScreenProfile` with defaults and a free slug |
| `GET /api/admin/geocode?q=&lang=` | Place search for the weather location, through this server (Open-Meteo geocoding) so the browser only talks to Marco → `{ results: [{ name, admin1, country, countryCode, lat, lon, timezone }] }` (at most 8; `q` shorter than 2 characters gives `[]`). Also open to the setup wizard while no password exists, with the same token rules as `/api/setup/*` (`x-setup-token`). `429 { error: "rate_limited" }` after 60 searches per address in 10 minutes (600 overall); answers are cached for a day; `502 { error: "geocode_unavailable" }` when Open-Meteo cannot be reached |
| `POST /api/admin/events/preview` | Body `{ from?, days? (1..60), screen?, eventRules?, iconRules?, localEvents?, birthdays? }` (draft values) → every event incl. hidden ones with `applied[]` rules and `ruleHits`. Each event has `originalTitle` (the calendar's title) and, since 0.17, `titleWhy`: why the title on screen differs, `"rule"` (a rename rule), `"birthday"` (a recognised birthday keeps only the name next to the 🎂; `birthdays.tidyTitles: false` turns that off), `"caps"` (an ALL CAPS title in normal case) or `null`. With `calendar.mergeDuplicates` on, a repeated copy of an event shown from another calendar is `hidden` with `duplicateOf` (the name of that calendar; #65) |
| `GET /api/admin/countdowns?screen=` | Same answer as `GET /api/countdowns` for the screen with that id or slug (unknown → default screen); used by the Countdowns page |
| `POST /api/admin/birthdays/parse-csv` | `{ text }`: one `name;dd/mm[/yyyy]` per line (`;`, `,` or tab) → parsed rows, duplicates, errors with line numbers |
| `GET /api/admin/dashboard` | Next events, weather now, active schedules, recent activity, warnings |
| `GET /api/admin/status` | Per-source last fetch / errors, weather (`ok`, `updatedAt`, `error`, `errorCode`: `key_missing`, `key_invalid`, `rate_limited`, `http`, `bad_response`, `provider`) and news status, display count, uptime, and `todo` (optional): the Microsoft To Do, Google Tasks, Todoist and Home Assistant lists that are read, `[{ id, count, okAt, error }]` (`id` the `todo.lists` id, `error` `''` or a short code such as `auth_failed`, `rate_limited`, `not_found`, `HTTP 500`). A source row has `limited: true` when only part of the calendar shows (too large, or with events that cannot be read; `ok` stays `true`). Each remote source row also has `refreshAfter` (ISO time when a manual download is allowed again, `null` = now) and `refreshAfterSecs` (seconds until then, `0` = now, so an admin device whose clock differs from the server's still counts right), and the body has `refreshAllAfter` / `refreshAllAfterSecs` (the same for "all"); all are optional, Marco Cloud leaves them out |
| `POST /api/admin/status/refresh` | Feature `sourceRefresh`. Body `{ sourceId? }`: download that calendar now (ICS, Google or Microsoft), or every enabled remote source when `sourceId` is absent or `null`, ignoring `refreshMin`. Cooldowns kept in memory (a restart forgets them): 60 s per source (an "all" run starts each fetched source's cooldown too) and 120 s for "all". → `{ results: [{ id, result: 'ok'\|'error'\|'cooldown', error?, retryAfter? }], sources: SourceStatus[], refreshAllAfter, refreshAllAfterSecs }`; in an "all" run a source still cooling down is skipped as `cooldown` with its `retryAfter` seconds, and when every enabled remote source is still cooling the run is refused with `429` and the soonest `retryAfter`, without starting the "all" cooldown. Displays get the live `events` message when the merged events changed, as after a timed fetch. Errors: `400` (`sourceId must be a string` of 1..100 chars, a body that is not an object, `not_refreshable` for `local` / `birthdays`), `404` unknown source, `409 source_disabled`, `429 rate_limited` with `retryAfter` seconds and a `Retry-After` header |

**Sources and integrations**

| Method & path | Notes |
|---|---|
| `GET /api/admin/google/accounts` · `DELETE /api/admin/google/accounts/:email` | Linked Google accounts |
| `GET /api/admin/google/calendars?account=` | Calendars of a linked account |
| `GET /api/admin/microsoft/accounts` · `DELETE /api/admin/microsoft/accounts/:email` · `GET /api/admin/microsoft/calendars?account=` | Linked Microsoft accounts and their own and shared calendars (`MicrosoftAccount[]`, `MicrosoftCalendarListItem[]`). `404 feature_unavailable` without `features.microsoftCalendar`; the calendar list answers `409 microsoft_reconnect` when the account must be linked again. `DELETE` answers `{ ok, manageAccess }` (Microsoft has no revoke endpoint: the pages where the access is removed). `MicrosoftAccount.tasks` is `false` for an account linked before Marco asked for To Do access, `tasksWrite` `false` when it granted only `Tasks.Read` |
| `GET /api/admin/todoist` | Todoist (#56): `TodoistStatus` `{ set, name, email }`: whether a token is stored and whose it is. Never the token |
| `PUT /api/admin/todoist/token` | `{ token }` (JSON): a personal API token from Todoist (*Settings > Integrations > Developer*), tried with `GET /user` at Todoist before it is stored in `data/secrets.json` → `TodoistStatus` with `replaced` and `accountChanged` (another Todoist account than the stored one: its picked projects are not in it, the admin drops them from `todo.lists`). `''` removes it. `400 invalid_token` (malformed, or Todoist refused it with 401 or 403: nothing stored), `429 todoist_rate_limited`, `502 todoist_unavailable`. Activity: `todoist.linked` (`{ name }`), `todoist.removed`. The picked projects are read again at once, even those waiting after a failure. Backups with secrets carry the token |
| `GET /api/admin/todoist/projects` | The linked account's projects (`TodoistProjectItem[]`: `{ id, name, inbox?, shared? }`; archived ones are left out). `404 todoist_not_linked`, `409 todoist_reconnect` (Todoist no longer accepts the token), `429 todoist_rate_limited`, `502 todoist_unavailable`. A project is shown by adding `{ type: "todoist", todoistProjectId, name }` to `todo.lists` |
| `GET /api/admin/microsoft/todo-lists?account=` | The account's Microsoft To Do lists (`MicrosoftTodoListItem[]`: `{ id, name, isDefault?, shared? }`; Outlook's *Flagged email* list is left out). `409 microsoft_tasks_reconnect` for an account without To Do access, `409 microsoft_reconnect`, `502 microsoft_unavailable` |
| `GET /auth/microsoft/connect?account=&back=` | Browser redirect to Microsoft. `account`: a linked account to connect again (Microsoft preselects it with `login_hint`; its tokens and scopes are replaced in place and its calendars and lists stay). Signing in as another account comes back with `?error=microsoft_wrong_account&account=<email>` and changes nothing. `back=todo` comes back to the Tareas page |
| `GET /api/admin/caldav/accounts` · `POST /api/admin/caldav/connect` · `GET /api/admin/caldav/calendars?account=` · `DELETE /api/admin/caldav/accounts/:id` | CalDAV accounts and their calendars. See [CalDAV accounts](#caldav-accounts) |
| `GET /api/admin/calendar-write` | Can each saved calendar with `write` on be written now: `{ [sourceId]: "ok" \| "needs_permission" \| "read_only" \| "unknown" }` |
| `GET /api/admin/calendar-feed` · `POST` · `PATCH { include }` · `DELETE` | The private iCal link of Marco's own calendar. See [Private iCal link](#private-ical-link) |
| `POST /api/admin/test/ics` | `{ url, insecureTls? }` → `{ ok, count, sample, error? }` |
| `POST /api/admin/test/rss` | `{ url }` → `{ ok, title, count, error? }` |
| `POST /api/admin/test/widget` | `{ type: 'image' \| 'web', url }` → `{ ok, error?, format?, width?, height?, bytes?, warnings? }` (see [Widgets](#widgets)) |
| `POST /api/admin/test/homeassistant` | `{ url, token? }` → `{ ok, version?, error? }` |
| `GET /api/admin/homeassistant/entities?domain=sensor\|weather\|camera` | `[{ entity_id, name, state, unit }]` |
| `POST /api/admin/doorbell` | Same body and answer as `POST /api/hooks/doorbell` (the *Test* button of *Alerts → Doorbell and motion*, with the values on screen). Logged with `via: "admin"` |
| `PUT /api/admin/homeassistant/token` | `{ token }` |
| `POST /api/admin/test/immich` | `{ url?, key?, insecureTls? }` (unsaved values; missing ones come from the saved settings) → `{ ok, version?, missingScopes?, error? }`. `missingScopes` lists what the key lacks of `album.read`, `asset.read`, `asset.view`. The saved key is only tried on the address it was saved for. `error`: `not_configured`, `key_missing`, `key_other_url`, `invalid_url`, `invalid_key`, `missing_scope`, `not_found`, `unreachable`, `bad_response`, `http` (`features.immich`) |
| `GET /api/admin/immich/key` | `{ set, hint, otherUrl }`: whether an Immich API key is stored, its last 4 characters, and whether it was saved for another address than the saved URL (it is not used then). The key itself is never sent back |
| `PUT /api/admin/immich/key` | `{ key, url? }` (letters, digits, `-` and `_`, 10 to 128; `""` removes it). The key is kept for the scheme, host and port of `url` (the saved URL without it; `400 { error: "invalid_url" }` with neither) and tried there first: `400 { error: "invalid_key" }` when Immich refuses it (nothing is stored); `{ set, hint, otherUrl, checked }` otherwise. A changed key forgets the album lists and sends a live `photos` event |
| `GET /api/admin/immich/albums` | `ImmichAlbum[]`: `{ id, name, count, cover, shared, start, end }`, by name. `409 { error: "not_configured" }`, `502 { error }` when Immich fails |
| `GET /api/admin/immich/albums/<id>/videos` | `ImmichAlbumVideo[]`: `{ id, name, takenAt?, duration?, poster }`, to choose the video behind the calendar. `404 { error: "not_found" }`, else as the albums |
| `GET /api/admin/immich/status` | `ImmichStatus`: `{ usable, albums: [{ id, favoritesOnly, count, updatedAt, error, missing }], cache: { files, bytes } }` (albums some screen plays) |
| `POST /api/admin/immich/refresh` | Fetch the albums in use again now, then tell the displays (live `photos` event) → `ImmichStatus` |
| `DELETE /api/admin/immich/cache` | Empty the image cache → `{ ok, freed }` (bytes) |
| `GET /api/admin/photo-folders` | `PhotoFoldersStatus`: `{ roots, heic, sharp, cache: { files, bytes }, folders: [{ id, name, photos, videos, live, dirs: [{ path, count, videos? }], skipped: { heic, large, format }, partial, samples, scannedAt, scanning, error, inUse, password }] }`. The folders themselves are `config.photoFolders`. Passwords are never sent back: `password` is `{ set, otherUrl }` (`features.photoFolders`) |
| `GET /api/admin/photo-folders/browse?path=` | Folders of the server to choose from, inside the allowed roots only (`''` = the roots) → `{ path, parent, dirs: [{ name, path }], photos }` or `{ error }` |
| `POST /api/admin/photo-folders/test` | `{ id?, type: "local"\|"webdav", path?, url?, user?, password?, insecureTls? }` (unsaved values; a missing password is the stored one, if it is for that address) → `{ ok, photos?, dirs?, heic?, error? }`: what is directly inside. `error`: `not_allowed`, `denied`, `not_found`, `auth`, `unreachable`, `timeout`, `tls`, `redirect`, `not_webdav`, `too_large`, `invalid_url` |
| `PUT /api/admin/photo-folders/:id/password` | `{ password, url, user }`: stored for that address and user only; `""` removes it |
| `POST /api/admin/photo-folders/:id/scan` | Read the list of files again now → `PhotoFoldersStatus` |
| `DELETE /api/admin/photo-folders/cache` | Empty the cache of photos → `{ ok, freed }` (bytes) |
| `GET /api/admin/mqtt` | `MqttStatus`: `{ state: "off"\|"connecting"\|"connected"\|"offline", error, since, lastMessage: { topic, ok, reason, at } \| null, targets, password: { set, otherUrl } }`. The settings are `config.mqtt`; topics in [INTEGRATIONS.md](INTEGRATIONS.md#mqtt) (`features.mqtt`) |
| `POST /api/admin/mqtt/test` | `{ host, port, tls, insecureTls, version, user, password? }` → `{ ok, error? }`: connects and leaves |
| `PUT /api/admin/mqtt/password` | `{ password, host, port, tls, user }`: stored for that broker and user only; `""` removes it |
| `GET /api/admin/eink` | `EinkStatus`: `{ available, maxPixels, screens: [{ screenId, path, createdAt, last }] }` (`last`: the last picture a panel asked for, `null` after a restart) (`features.eink`) |
| `POST /api/admin/eink/:screenId/key` · `DELETE /api/admin/eink/:screenId/key` | A new address for the image (the one before stops) / none → `EinkStatus` |
| `GET /api/admin/eink/:screenId/image` | The preview, with the parameters of [the image](#e-ink-image) and `design`, `weather`, `birthday`, `todo` (`0`, `1`) for choices not saved yet |
| `GET /api/admin/weather/key` | `{ set, hint }`: whether an API key for a weather source that needs one (Pirate Weather) is stored, and its last 4 characters. The key itself is never sent back |
| `POST /api/admin/weather/preview` | `{ places: [{ name, lat, lon }], lang }` (at most 8): the weather of places not saved yet, for the admin preview (a screen's place, a weather card's place) → `{ places: { <placeKey>: <the /api/weather answer> } }`. Through the same cache as the screens; a place that fails is left out. `400 { error: "invalid_places" }` for anything else |
| `PUT /api/admin/weather/key` | `{ key }` (letters, digits, `-` and `_`, 8 to 128; `""` removes it). A new key is tried once at the configured place: `400 { error: "key_invalid" }` when the source refuses it (nothing is stored); `{ set, hint, checked }` otherwise (`checked: false` when the source could not be reached). Saving the config with `weather.provider: "pirate-weather"` while no key is stored answers `400` with `weather.apiKey` |

**Photos**

| Method & path | Notes |
|---|---|
| `GET /api/admin/photos` | `[{ file, url, thumbUrl, size, mtime, w, h, focusX, focusY, uploadedAt, hidden }]` |
| `POST /api/admin/photos/check` | `{ names }` → which names already exist |
| `POST /api/admin/photos?onConflict=rename\|replace\|skip` | multipart `photos[]` (≤ 100 MB each), optional `thumbs[]` and `meta` (`[{ focusX, focusY, takenAt }]`, takenAt = the day taken as YYYY-MM-DD when the EXIF of the original is gone) |
| `PATCH /api/admin/photos/:file` | `{ focusX, focusY }` (0..1) and/or `{ hidden: boolean }` (take the photo out of / back into the rotation) → the photo |
| `POST /api/admin/photos/visibility` | `{ files: string[] (1..2000), hidden: boolean }` → `{ ok, updated, missing, total, inRotation }` (bulk show / hide) |
| `PUT /api/admin/photos/:file/thumb` | multipart `thumb` |
| `DELETE /api/admin/photos/:file` | |

**Displays, announcements, tokens**

| Method & path | Notes |
|---|---|
| `GET /api/admin/displays` | Connected and known displays (screen, IP, browser, resolution, dpr, WebGL, version, outdated, `access`: `key` \| `device` \| `session` \| `open`, `deviceId`, `deviceName`, `client`, `supports`…; see [Heartbeat](#heartbeat)) |
| `POST /api/admin/displays/command` | `{ action: "reload"\|"identify"\|"night"\|"sweep", mode?, seconds?, clientIds?, screens? }` → `{ ok, delivered }` (`sweep`: a refresh sweep of screen care now, `seconds` 10..300, absent: the screen's own) |
| `POST /api/admin/displays/show` | `{ target, screen }`, as [`POST /api/hooks/show`](#webhooks-apihooks) |
| `DELETE /api/admin/displays/:clientId` | Forget an offline display |
| `POST /api/admin/refresh-displays` | `{ screens? }`, hard reload |
| `POST /api/admin/announce` | `AnnounceRequest` (see webhooks) → `{ ok, announcement, delivered }` |
| `GET /api/admin/announcements` · `DELETE /api/admin/announcements[/:id]` | Active + history; clear one or all |
| `GET /api/admin/tokens` · `POST /api/admin/tokens { name, scopes? }` · `PATCH /api/admin/tokens/:id { scopes }` · `DELETE /api/admin/tokens/:id` | API tokens (the full token is returned once on creation; max 20). `scopes` (default `["*"]`): see [Token scopes](#token-scopes); an empty list or an unknown name is `400` |
| `GET /api/admin/values` · `DELETE /api/admin/values/:key` | The values pushed by `POST /api/hooks/values` (the same list as `GET /api/hooks/values`); clearing one makes its cards show *Sin datos* |

**Privacy mode** (`features.privacy`; see [Privacy mode](#privacy-mode))

| Method & path | Notes |
|---|---|
| `GET /api/admin/privacy` | `PrivacyResponse`: `{ screens: [{ screenId, slug, name, active, until, by, resumesAt, scheduled }] }` |
| `POST /api/admin/privacy` | `PrivacyRequest` (same body as the webhook) → `{ ok, changed, screens }`. The admin's quick actions send `{ mode: "on", hours: 1 }`, `{ mode: "on", hours: 3 }`, `{ mode: "on", untilTime: "06:00" }` (until tomorrow), `{ mode: "on" }` (until turned off) and `{ mode: "off" }`, with `screens: [id]` for one screen |

**Backups and activity**

| Method & path | Notes |
|---|---|
| `GET /api/admin/backups` · `POST /api/admin/backups` | List / create a manual backup |
| `GET /api/admin/backups/:id` · `POST /api/admin/backups/:id/restore` · `DELETE /api/admin/backups/:id` | Download / restore (current config backed up first) / delete. A restore with `{ lists: "keep" }` leaves the household's own to-do and shopping lists as they are now, as going back in the history does; without it they come from the backup too |
| `GET /api/admin/backups/:id/preview` | What restoring that backup would change now (`?lists=keep`: with the lists left as they are): `RestorePreview` = `{ changes, more, repaired }`, the same shape as an entry of the history (`repaired`: old values that are no longer valid and go back to the default). Nothing is saved. `404` when the backup is gone, `422` when it cannot be read |
| `GET /api/admin/history` | The saves the backups cover, newest first: `HistoryResponse` = `{ entries: [{ id, at, reason: 'save'\|'restore'\|'import'\|'migration', saves, actors, restoreId }], first: { restoreId } \| null }`. `id` is the backup made just before the save, `saves` how many were joined in it (two minutes), `actors` who (from the activity log, `[]` when it was cleared), `restoreId` the backup with the version the save left (`null`: the version in use) and `first` the oldest version kept. Going back to a version is `POST /api/admin/backups/<restoreId>/restore` with `{ lists: "keep" }` |
| `GET /api/admin/history/:id` | What that save changed: `HistoryChanges` = `{ changes: [{ area, screen?, section?, what: 'added'\|'removed'\|'changed', items?, more? }], more }` (`server/core/historyCore.js`). Only a fixed list of plain settings carries its old and new value; addresses, HTML and accounts are named without it and the rest is counted in `more`. Web and email addresses and long keys are cut out of names. Worked out on the first request and kept in memory |
| `POST /api/admin/export` | `{ includeSecrets, password? }` (with secrets: a sign-in in the last 10 minutes, or the admin `password`; else `403 { code: 'password_required' }`, a wrong one `403 { code: 'password_incorrect' }`) → `marco-YYYY-MM-DD.json` (secrets = password hash, HA token, Immich API key, Google accounts, API tokens, display keys, paired devices (token hashes); never the session secret) |
| `POST /api/admin/import/preview` | `{ bundle, lang? }` (export bundle or a bare config) → per-section summary in `lang` (es/en/pt; default: `Accept-Language`, else English), `displayAccess` (the current mode, which the import keeps) and `secretsImpact: { linksChanged, devicesRemoved, devicesAdded } \| null` (what importing the bundle's secrets would change); nothing saved |
| `POST /api/admin/import/apply` | `{ bundle, sections?, includeSecrets?, password? }` (with secrets: same rule as the export) → `{ ok, config, loggedOut? }`. `security.displayAccess` is never taken from the bundle (restores keep it too). Imported keys / devices close the streams of replaced keys and dropped devices |
| `GET /api/admin/activity?type=&level=&q=&actor=&before=&limit=` | Newest first, paged with `before=<id>` |
| `DELETE /api/admin/activity` | Clear the log |

<a id="community-designs"></a>
**Community designs** (`features.designGallery`; the *From the community* part of the template picker)

| Method & path | Notes |
|---|---|
| `GET /api/admin/designs` | The screen designs published on marcohome.app: `{ designs: [{ slug, name, description, author: { name, url? }, orientation: 'landscape'\|'portrait'\|'both', needs: ('home-assistant'\|'touch'\|'keys')[], minVersion, newer, preview: { width, height } }] }`. `name` and `description` are `{ en, es, … }` (`en` is always there); `newer`: it asks for a later Marco than this one |
| `GET /api/admin/designs/:slug` | `{ file }`: one of them as a screen file (*Export this screen*), checked and written again by the server, for the editor's import. `409 newer_version` when it was made for a later Marco |
| `GET /api/admin/designs/:slug/preview` | Its picture (WebP, PNG or JPEG) |

The server asks `https://marcohome.app/designs/` only when one of these is called, which the admin does when the owner
opens that part: no cookies, nothing about this Marco, no redirects, 10 s, at most 512 KB per list or design and 400 KB per
picture. The list and the designs are kept in memory for 10 minutes. `502 designs_offline`: no answer; `502 designs_invalid`:
too big or not what it should be; `404 not_found`: not in the list.

**Updates** (self-hosted, `features.updates`; see docs/ARCHITECTURE.md *Updates*)

| Method & path | Notes |
|---|---|
| `GET /api/admin/update` | `UpdateInfo`: `{ current, latest: { version, name, notes, url, publishedAt } \| null, available, checkedAt, error, checks: 'on'\|'off'\|'env-off', install: { kind: 'release'\|'checkout'\|'docker'\|'manual', canApply, cli }, settings: { check, auto, from, to }, status, log }`. `status` is the last update: `{ state: 'requested'\|'running'\|'done'\|'current'\|'failed', from, to, target, by: 'admin'\|'auto', at, rolledBack, stalled }`; `log` the last lines of the installer's output |
| `PUT /api/admin/update/settings` | `{ check?, auto?, from?, to? }` (`HH:MM`, time zone of *Date & time*) → `UpdateInfo` |
| `POST /api/admin/update/check` | Ask GitHub now (a second call within 20 s answers the stored result) → `UpdateInfo`; `409 checks_disabled` with `MARCO_UPDATE_CHECK=0` |
| `POST /api/admin/update/apply` | Ask the update service for the latest release → `UpdateInfo` with `status.state: 'requested'`. `409` with `error`: `not_supported` (not a release install with `marco-update.path`), `busy`, `up_to_date` |

### CalDAV accounts

`features.caldav`. iCloud, Fastmail, Nextcloud, Radicale, Baikal and any other CalDAV server (`server/caldav.js`).

- `POST /api/admin/caldav/connect` `{ url, user, password, insecureTls?, id? }` tries the address (as typed, then
  `/.well-known/caldav` on the same server), the user and the password, and keeps them in `secrets.json` when the server
  takes them → `{ account: CaldavAccount, calendars: CaldavCalendarItem[] }`. `id` renews the password of a linked
  account. `400 caldav_credentials`, `caldav_address`, `caldav_redirected` with `to` (the address leads to another
  server, which never gets the password), `caldav_not_found` (no calendars there), `caldav_too_many`;
  `502 caldav_unavailable`.
- `CaldavAccount` is `{ id, user, host, url, insecureTls? }`: the password is never sent back.
- A source is `{ type: "caldav", caldavAccount, caldavUrl }`, with the calendar's address from
  `GET /api/admin/caldav/calendars?account=` (`{ url, name, color?, readOnly? }`).

The password only goes to the server it was typed for: the same scheme, host and port, `https` when it was typed as
`http` on the default ports, and Apple's numbered servers (`p12-caldav.icloud.com`) for iCloud.

### Changing events

`features.calendarWrite`. Marco writes to its own calendar (`local`) and to the Google, Microsoft and CalDAV calendars
with `write: true`, of type *General*. Three things have to be on for a screen: `screen.touch`, `screen.touchEdit` and,
for a connected calendar, its `write`. `DisplayConfig.calendarEdit` `{ calendars: [{ id, name, color, emoji }], members:
[{ id, name, avatar, color }] }` is only there on such a screen while it is not private and the display may tap (a private
link, a paired device or an admin session; in open mode, a request from the home network). Only the calendars the screen
shows are in it. Events the household can change carry `edit: "single" | "series"` in `/api/events`.

- `GET /api/display/calendar/event?id=&start=`: `id` and `start` as `/api/events` gave them. `one` is that day alone,
  `all` the whole series (`null` when it does not repeat), both `EventDraft`; `v` is the version to send back.
- `POST /api/display/calendar/create` `{ calendar, draft }` → `{ ok, id }`
- `POST /api/display/calendar/update` `{ id, start, scope: "one" | "all", v, draft, hold? }` → `{ ok, undo? }`
- `POST /api/display/calendar/delete` `{ id, start, scope, v, hold? }` → `{ ok, undo? }`

With `hold: true` the change shows on every screen now and is written 8 seconds later, so `undo` (an id for
`POST /api/display/undo`) can take it back before it reaches the calendar. A server that stops writes what it holds
first. Both answer `403 pin_required` when the PIN is asked for `events`.

`EventDraft`: `{ title, allDay, date, endDate?, startTime?, endTime?, repeat?, memberId? }` in the household's time zone.
`repeat` is `{ freq: "none" | "weekly" | "monthly" | "yearly", interval, until, weekdays }` (every day = every week on
seven days); a rule Marco cannot say is `{ freq: "custom" }` and stays as it is. A place and notes are never sent to a
screen by these routes and never changed by them.

The change shows on every screen at once, before the calendar has answered, and is taken back when the calendar refuses
it. Each change reads the event again: when it is not the version the person saw it answers `conflict` and writes
nothing. Errors are `{ error, code }`: `title_required`, `title_too_long`, `bad_date`, `bad_time`, `bad_repeat`,
`not_allowed`, `not_found`, `conflict`, `read_only`, `no_permission`, `reconnect`, `offline`, `rate_limited` (30 changes
a minute per screen), `events_full`, `calendar_off`.

Never written: iCal links and Home Assistant calendars, birthdays, holidays and bookings, events someone else invited
the household to, and events the calendar has locked.

### Events from a document

`features.eventImport`. A text, a PDF with text or a photo becomes a list of events to review; nothing is saved until the
person says so. PDFs are opened in the browser and never reach the server: it gets their text, or the pictures of
scanned pages. Nothing of the document is written to disk or to a log.

- `GET /api/admin/event-import` → `{ info: { ready, name, host, leaves }, key: { set, hint, otherUrl }, calendars, members }`.
  `ready: false`: no provider, only texts can be read. `leaves`: the document goes out of the house, to `host`.
  Marco Cloud also sends `info.own` `{ lang, tz, monthFirst }`: the page reads the texts itself and `read` only gets
  `{ local: true, found: [{ title, date, startTime }] }`, answered with `dup`, the positions of the ones a calendar already has.
- `PUT /api/admin/event-import/key` `{ key, provider, url?, model }` saves the provider's key (write-only, tied to the address
  it is saved for); an empty `key` removes it.
- `POST /api/admin/event-import/test` `{ provider, model, url?, key? }` → `{ ok, vision?, name?, error?, models? }`: a question
  with a small picture. `vision: false`: the model answers but does not see pictures.
- `POST /api/admin/event-import/read` `{ text?, images?, local? }` → `{ events, with, dropped }`. `text` up to 40,000 characters,
  `images` up to 8 JPEG pictures in base64 (no `data:` prefix, 1.5 million characters each, 9 MB the whole request). `local: true` reads a text with
  Marco's own date reader even when there is a provider; `with` is `local` or the provider's name. Each event is an
  `EventDraft` with `location`, `notes`, `quote` (the words it comes from) and `dup: true` when a calendar already has it.
- `POST /api/admin/event-import/save` `{ calendar, memberId?, events }` → `{ ok, results }`, one `{ ok: true }` or `{ error }`
  for each event, with the codes of [Changing events](#changing-events).

Phones with the events permission use `POST /api/member/import/read` and `/save` in the same way. For them `dup` only looks at
the calendars they may add to and, while any screen is private, at none that private mode hides or shows as busy.
Errors of `read` (`{ error, code }`): `empty`, `too_large`, `bad_image`, `needs_provider` (a picture and no provider),
`busy` (one document at a time per person, three in all; said before the document is received), `rate_limited_here` (40 an hour per person), and from the
provider `bad_key`, `key_missing`, `no_credit`, `rate_limited`, `model_missing`, `no_vision`, `refused`, `provider_error`,
`bad_answer`, `timeout`, `unreachable`, `not_local`, `not_public`, `redirect`.

The provider is `config.ai` `{ provider, model, url? }`: `openai`, `gemini`, `anthropic`, `mistral`, `openrouter`, `custom` (any
OpenAI compatible server on public `https`), `ollama` or `lmstudio` (addresses of the home network only).

### Touch screens

`screen.touchMore` (only with `screen.touch`, each part stored only when on): `{ menu, screens, swipeCalendar,
swipePhotos, hold, meals, undo }`. `screens` are the ids the quick menu leads to; a display bound to the screen may read
them. While the screen is private, only those that are private too and the screens of the carousel the display runs:
`touchMenu` leaves the others out and the server does not serve them. `screen.timers: true` shows and rings the kitchen
timers, with or without touch; a `timers` card does too.
`config.security.pinFor` lists what asks for the PIN: `events`, `redeem`, `ha`, `private`, `menu`.
`DisplayConfig` carries `touchMenu: { screens: [{ id, name }] }`, `timers: true` and `pin: { for, length }` only where
they apply. The heartbeat's `touch: { points, used }` (`navigator.maxTouchPoints`, and whether somebody touched the page)
comes back in `/api/admin/displays`; `config.admin.noTouchAsk` keeps the screens the admin no longer asks about.

Every `POST` is JSON of 1 KB at most (4 KB for the timers), from a display that may tap (a private link, a paired device
or an admin session; in open mode, a request from the home network), on a screen with touch on: `403 touch_off` otherwise.

| Endpoint | Notes |
|---|---|
| `POST /api/display/pin` | `{ pin }` → `{ ok, pass, seconds }`. `pass` goes in `X-Marco-Unlock` with the next requests: 5 minutes, only from the same link or device. `403 wrong_pin { left }`; after 5 wrong tries `429 pin_locked { seconds }` with `Retry-After`: a minute, doubled each time up to an hour, the right PIN refused meanwhile. 25 wrong tries in 15 minutes, or 100 in 24 hours, in the whole house lock every screen until the oldest of them are out of that time; saving the PIN in the admin (the same one too) unlocks them. `{ lock: true }` ends the pass |
| `POST /api/display/privacy` | `{ mode: "on" \| "off", hours?: 1 \| 3 }`: this screen, or every screen of the carousel on a display that shows one. Its quick menu has to be on. `private` asks for the PIN to turn it off and for any other change (another end) while the screen, or any other of the carousel, is private; `menu` for everything |
| `POST /api/display/undo` | `{ id }` takes a change back: `404 not_found`, `409 too_late`. `{ id, commit: true }` makes a held change now and answers what the calendar said. Only the screen that made it knows the id and may use it |
| `GET /api/display/timers` | `TimersState` `{ rev, now, items: [{ id, name, ms, endsAt? \| left? }] }`, times in the server's clock; `404 timers_off` on a screen that does not show them. Names are empty while the screen is private |
| `POST /api/display/timers` | `{ ops: [{ op: "start" \| "pause" \| "resume" \| "add" \| "stop", id, ms?, name?, oid?, ago? }] }` → `{ ok, results, state }`. The screen makes the ids (`tm_…`); an `oid` counts once however often it is sent, and `ago` says how many ms ago it was done. 60 requests a minute |
| `GET /api/display/meal?slot=` · `POST /api/display/meal` | Dishes to offer; `{ date, slot, text }` (`""` removes it) → `{ ok, undo? }`. From 7 days back to 13 ahead; `409 mealie` for one Mealie decides |

`GET` and `POST /api/family/timers` and `/api/member/timers` are the same for the phone pages (`off: true` when no screen
uses timers). A person without the `message` permission starts timers without a name: the server leaves it out. The `timers` live event (`{ rev }`) says the list changed.

The PIN: `GET /api/admin/touch-pin` → `{ set, length, setAt }`, `PUT { pin }` (4 to 6 digits, `400 bad_pin`), `DELETE`.
Only its scrypt hash is kept, in `secrets.json`; it is in no export. Setting or removing it ends every pass. Activity:
`pin.changed`, `pin.locked`, `timer`, `family.meal`.

### Private iCal link

`features.calendarFeed`. `GET /ical/<key>.ics` answers Marco's own events, the birthdays and, when chosen, the week's
meals (from 7 days back to 28 ahead) as an iCalendar feed (`text/calendar`, `ETag` and `304`). No other calendar is ever in it. The admin makes the link with `POST /api/admin/calendar-feed`; a second `POST`
makes a new one and the old one stops, `DELETE` removes it, `PATCH { include: { events, birthdays, meals } }` chooses what
goes in. `CalendarFeedInfo` is `{ path, createdAt, include, mealsOn, lanAddresses, publicUrl }`. An unknown key answers
`404`, and wrong keys are limited per address. The key is left out of logs.

## Webhooks (`/api/hooks/*`)

Authentication: `Authorization: Bearer cs_…` only (no cookies, no tokens in URLs). JSON bodies.
Errors: `401` missing/invalid token, `403 { error: "scope", scope }` the token may not use this endpoint (see
[Token scopes](#token-scopes)), `400` invalid data (e.g. unknown screen), `415` body is not JSON, `429` more than 30
requests per minute with the same token.

| Endpoint | Body | Response |
|---|---|---|
| `GET /api/hooks/ping` | none | `{ ok: true, token: "<name>" }` |
| `POST /api/hooks/announce` | `title` (≤ 120) and/or `body` (≤ 500), `emoji`, `style` (`info`/`success`/`warning`/`urgent`), `durationSec` (5–86400, default 30), `sound`, `screens` (slugs or ids; omitted = all) | `{ ok, announcement, delivered }` |
| `POST /api/hooks/reload` | `{ screens? }` | `{ ok, delivered }` |
| `POST /api/hooks/night` | `{ mode: "on"\|"off"\|"auto", screens? }` | `{ ok, delivered }` |
| `POST /api/hooks/identify` | `{ screens? }` (as the other two, slugs or ids of screens and carousels) | `{ ok, delivered }`: each display shows its name for a few seconds |
| `GET /api/hooks/status` | none | the state of every screen, carousel and calendar, see [State of the screens](#state-of-the-screens) |
| `POST /api/hooks/show` | `{ target, screen }`: slugs or ids; `screen` `null` (or the target itself) = its own content again | `{ ok, showing, delivered }` (`showing`: the id of the screen it shows, `null` = its own). `400` for one that does not exist |
| `GET /api/hooks/privacy` | none | `{ screens: [{ screenId, slug, name, active, until, by, resumesAt, scheduled }] }` |
| `POST /api/hooks/privacy` | `mode` (`on`/`off`/`toggle`), at most one of `hours` (0 to 744), `until` (ISO date and time) or `untilTime` (`HH:MM`, the next time it comes round in the configured time zone); none = until turned off. `screens` (slugs or ids; omitted = all) | `{ ok, changed, screens }` (`changed`: ids of the screens that turned on or off) |
| `POST /api/hooks/doorbell` | `{ action?: "ring"\|"dismiss", seconds?, screens?, camera?, sound?, kind?: "ring"\|"motion", priority?, label?, view?: "full"\|"window", corner?: "tl"\|"tr"\|"bl"\|"br" }`, see [Doorbell camera](#doorbell-camera) | `{ ok, action, delivered, screens, kind?, expiresAt?, skipped? }` |
| `POST /api/hooks/values` | `{ values: [{ key, value, unit?, label? }] }` (a single `{ key, value, unit?, label? }` too), see [Pushed values](#pushed-values-valor) | `{ ok, stored, waiting }` |
| `GET /api/hooks/values` | none | `{ values: [{ key, value, unit?, label?, updatedAt, screens }] }` (`screens`: slugs of the screens that show it) |
| `DELETE /api/hooks/values/:key` | none | `{ ok }`, `404` when there is no such value |
| `GET /api/hooks/lists?list=` | none | `{ lists: [{ id, name, kind, emoji, open, done }] }`; with `list` that one and its `items`, see [Lists from Home Assistant](#lists-from-home-assistant-or-a-script) |
| `POST /api/hooks/lists/add` | `{ list, items: [text] }` (or `item: text`) | `{ ok, items: [{ id, text, merged }] }` |
| `POST /api/hooks/lists/done` | `{ list, item, done? }` | `{ ok, item: { id, text, done } }` |
| `POST /api/hooks/lists/clear` | `{ list }` | `{ ok, removed }` (the ticked ones) |

`delivered` = number of connected displays that received it. Active announcements survive server restarts.

#### State of the screens

`GET /api/hooks/status` is what the Home Assistant integration polls (every 20 s). It has no address, key, token or
calendar URL:

```json
{
  "server": { "id": "0b1c2d3e-…", "version": "1.0.0" },
  "targets": [{ "id": "s_kitchen", "kind": "screen", "slug": "kitchen", "name": "Kitchen", "screens": ["s_kitchen"],
    "online": true, "displays": 1, "lastSeen": "2026-12-27T10:00:00.000Z", "night": false, "privacy": false,
    "showing": null, "current": "s_kitchen" }],
  "calendars": [{ "id": "c_school", "name": "School", "ok": false, "lastSuccess": null, "problem": "auth_failed" }]
}
```

- `kind` is `screen` or `carousel`; `screens` are the screens behind it (its own id, or the carousel's).
- `night` is `null` while no display is connected. `privacy` of a carousel is on when all of its screens are private.
- `showing` is the screen set with `/show`, `null` = its own content; `current` is the screen on display now (for a
  carousel, the step it is on).
- `problem`: `null`, `auth_failed` (link the account again), `fetch_failed` or `parse_failed`.
- `server.id` never changes for an install, whatever its address.

`/show` stays until it is set back (from here, or on *Connected devices*), also after a restart. Deleting either of the
two screens ends it. The admin's previews always show the screen itself.

```bash
TOKEN=cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
curl -H "Authorization: Bearer $TOKEN" http://192.168.1.50:3000/api/hooks/ping
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Oven is on!","emoji":"🔥","style":"urgent","durationSec":600,"sound":true,"screens":["kitchen"]}' \
  http://192.168.1.50:3000/api/hooks/announce
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"mode":"on","hours":3,"screens":["living-room"]}' http://192.168.1.50:3000/api/hooks/privacy
curl -H "Authorization: Bearer $TOKEN" http://192.168.1.50:3000/api/hooks/privacy
```

Privacy changes are logged in the activity log as `privacy.changed` (`{ mode, via: "admin"|"hook", screens?, active,
until? }`).

Marco never calls out to other services when something happens on a screen: there are no outgoing webhooks. The
only system it talks to on its own is the Home Assistant it is set up with.

### Token scopes

Each token says what it may do (`scopes`, chosen in *API & webhooks* when it is created and changed later from the
list). *Home Assistant* in that dialog ticks the five that its integration needs: `announce`, `commands`, `privacy`,
`status` and `screen`. `*` (*Todo*, the default) allows `announce`, `commands`, `privacy`, `doorbell`, `values` and `timers`.
The others have to be ticked on their own, next to `*` or without it: `lists`, `status`, `screen`, `mcp:read` and `mcp:write`.

Older tokens, those made with *Todo* and those from before scopes existed (no `scopes` field, read as `*`), keep every
endpoint they had in 0.70 and can also use the timers. They cannot read or change the lists, read the state of the screens,
change what a screen shows or be used by an assistant until you tick that for them in the list of tokens.

| Scope | Endpoints |
|---|---|
| `announce` | `POST /api/hooks/announce` |
| `commands` | `POST /api/hooks/reload`, `POST /api/hooks/identify`, `POST /api/hooks/night` |
| `privacy` | `GET` and `POST /api/hooks/privacy` |
| `doorbell` | `POST /api/hooks/doorbell` |
| `values` | `POST`, `GET` and `DELETE /api/hooks/values` |
| `lists` | `GET /api/hooks/lists`, `POST /api/hooks/lists/add`, `/done` and `/clear` |
| `status` | `GET /api/hooks/status` |
| `timers` | `GET` and `POST /api/hooks/timers` |
| `screen` | `POST /api/hooks/show` |
| `mcp:read` | `POST /mcp`, the tools that read |
| `mcp:write` | `POST /mcp`, the tools that change something |

`GET /api/hooks/ping` needs no scope. A refused request is `403 { error: "scope", scope }` and is logged as
`token.rejected` with `reason: "scope"` (at most once a minute per address). Changing the scopes of a token is logged
as `token.scopes`.

### Lists from Home Assistant or a script

`list` is the name of one of your [lists](#lists) as the admin shows it (accents and capitals do not matter) or its id;
the original list has the name *To-do* has in the household's language (*Tareas*, *Aufgaben*…). An unknown name is a `404`
with the names there are. `item` is the text of an item (`leche` finds *Leches*) or its id; `done: false` takes the tick
back. On a shopping list `2 leches` is two of them, and adding one that is already there raises its quantity.

```yaml
rest_command:
  marco_buy:
    url: "http://192.168.1.50:3000/api/hooks/lists/add"
    method: POST
    headers:
      Authorization: "Bearer TOKEN"        # a token with the lists scope
    content_type: "application/json"
    payload: '{{ { "list": "Compra", "items": [item] } | tojson }}'

automation:
  - alias: "Dishwasher salt"
    triggers:
      - trigger: state
        entity_id: binary_sensor.dishwasher_salt_low
        to: "on"
    actions:
      - action: rest_command.marco_buy
        data:
          item: "sal de lavavajillas"
```

### Assistants (MCP)

`features.mcp`. `POST /mcp` is a [Model Context Protocol](https://modelcontextprotocol.io) server (Streamable HTTP, answers in
JSON, no sessions) for Claude, ChatGPT, Home Assistant and any other client. It speaks revision 2026-07-28 and, with
`initialize`, 2025-11-25, 2025-06-18 and 2025-03-26. Connect one in *Connections → Assistants (MCP)*, which also lists the
tools below in plain words; what to paste in each is in
[INTEGRATIONS.md](INTEGRATIONS.md#assistants-claude-chatgpt-home-assistant).

The token goes in `Authorization: Bearer cs_…`. For clients that only take an address it can be in the path,
`POST /mcp/cs_…`: that address is as secret as the token, and Marco takes it out of its own log.

| Tool | Scope | What it does |
|---|---|---|
| `get_agenda` | `mcp:read` | events between two days, with an `event_id` for the ones that can be changed |
| `list_calendars` | `mcp:read` | calendars that take events, and the family members |
| `get_lists` | `mcp:read` | the own to-do and shopping lists |
| `get_meals` | `mcp:read` | the meal plan (when *Familia* and its meals are on) |
| `get_routines` | `mcp:read` | today's routines of each member (when *Familia* is on) |
| `list_screens` | `mcp:read` | screens, connected or not, private or not |
| `add_event`, `update_event`, `delete_event` | `mcp:write` | through the same code as touch screens: only calendars Marco may write to |
| `add_list_items`, `set_list_item_done` | `mcp:write` | items of an own list |
| `set_meal` | `mcp:write` | one meal of one day |
| `send_announcement` | `mcp:write` | a message on the screens |
| `set_privacy_mode`, `set_night_mode` | `mcp:write` | |

A token sees only the tools of its scopes. **Privacy**: while any screen is in private mode, the agenda comes as a private
screen shows it (*Busy*, or hidden), names of people as the privacy settings say, and covered events cannot be changed;
asked for one `screen`, it follows that screen's own mode. Limits per token: 60 requests a minute, 30 of them changes. A
page of another site cannot call it (`Origin` is checked). Changes are in the activity log with the token's name.

```bash
curl -s http://192.168.1.50:3000/mcp -H "Authorization: Bearer TOKEN" -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"get_agenda","arguments":{"days":7}}}'
```

### Kitchen timers from Home Assistant or a script

`features.timers`, token scope `timers`.

- `GET /api/hooks/timers` → `{ count, ringing, next, timers }`, each `{ id, name, seconds, left, state: "running" |
  "paused" | "ringing" }`; `next` is the first to end, or `null`.
- `POST /api/hooks/timers` `{ minutes | seconds, name? }` starts one (5 seconds to 24 hours) → `{ ok, timer }`; `409`
  with 12 already.
- `POST /api/hooks/timers` `{ action: "pause" | "resume" | "add" | "stop", name? | id? | all? }` changes one (`add` also
  takes `minutes` or `seconds`) → `{ ok, timers }`. With one timer running, neither name nor id is needed; `404` with
  the list otherwise.

```yaml
rest_command:
  marco_timer:
    url: "http://marco.local:3000/api/hooks/timers"
    method: POST
    headers: { Authorization: "Bearer cs_..." }
    content_type: application/json
    payload: '{"minutes": {{ minutes }}, "name": "{{ name }}"}'
  marco_timer_stop:
    url: "http://marco.local:3000/api/hooks/timers"
    method: POST
    headers: { Authorization: "Bearer cs_..." }
    content_type: application/json
    payload: '{"action": "stop", "all": true}'

rest:
  - resource: "http://marco.local:3000/api/hooks/timers"
    headers: { Authorization: "Bearer cs_..." }
    scan_interval: 10
    sensor:
      - name: Kitchen timers
        value_template: "{{ value_json.count }}"
        json_attributes: [ringing, next, timers]
```

### Pushed values (Valor)

`POST /api/hooks/values` feeds the Valor card of Personalizado screens (and custom HTML cards bound to a key) and the
Value widget of any layout: energy from the solar panels, the washing machine's state, anything another system knows.

- `key`: 1 to 40 characters `a-z 0-9 _ . -`. `value`: a number, a string of at most 120 characters, `true` /
  `false`, or a list of at most 40 strings of at most 120 characters each (a shopping list, the to-dos of the day).
  `unit` (16 characters) and `label` (40) are optional; when an update leaves them out the last ones are
  kept. At most 20 values per request and 8 KB per body (`413` beyond that); a key sent twice in one request keeps
  the last one.
- One stored update per key every 2 s. A value that comes sooner is not refused: it waits for the end of those 2 s,
  and a newer one replaces it while it waits (`waiting` in the answer counts them), so the last value always wins.
  Send several keys in one request rather than one request per key: the token's 30 requests a minute are shared by
  every endpoint.
- At most 50 keys at once: a request with a new key beyond that is `409` and stores nothing. `DELETE
  /api/hooks/values/:key` frees one.
- Values are kept in memory and in `data/values.json` (written at most every 5 s), so they survive a restart. They
  are never a config change: no backup, no new revision, no reload of the screens.
- A screen only ever receives the keys it shows (`GET /api/display/values`, the SSE `values` event), and none while it
  is private. The screen writes the value, the unit and the label as plain text: never as HTML, a link or a colour.
- On the card: the value with the item's decimals, its unit (the item's, else the one sent), *hace 5 min* under it, and
  grey once it is older than the item's *En gris pasados* (`staleAfterMin`, 0 = never). *Esperando datos* until the
  screen has asked, *Sin datos* when there is no value for the key.
- A list: the Valor card and the Value widget write its items separated by commas. A custom HTML card repeats a
  section once per item, with `{{.}}` as the item: `<ul>{{#shopping}}<li>{{.}}</li>{{/shopping}}</ul>`
  (`shopping` bound to the key). `{{^shopping}}…{{/shopping}}` shows when the list is empty and
  `{{#shopping.on}}` when it is not; `{{.}}` only goes in text inside such a section, and a list inside a list is not
  repeated. A condition reads a list as its number of items: *above 0* shows the card while the list has something
  in it. From Home Assistant, `todo.get_items` and `| map(attribute='summary') | list | tojson` give the list.
- The Value widget (`config.widgets` type `value`, `valueHooks`): `options.value = { items: [{ key, label, unit,
  decimals, icon }], staleAfterMin }`, 1 to 6 keys, each with the Valor card's options. Placed in a corner, the side
  column, the whole screen (the `widget` layout) or a Personalizado widget card: one key is drawn as the card is,
  several as a list, one row each. A screen gets the keys of the Value widgets placed on it, as it does for its cards;
  an unplaced widget sends nothing anywhere.

In Home Assistant, one `rest_command` and one automation send every key together. *API & webhooks → Conectar desde
Home Assistant* writes them for the keys and entities you pick:

```yaml
rest_command:
  marco_values:
    url: "http://192.168.1.50:3000/api/hooks/values"   # the address of your Marco server
    method: POST
    headers:
      Authorization: "Bearer TOKEN"                    # a token with the values scope
    content_type: "application/json"
    payload: >-
      {"values": [
        {"key": "solar.today", "value": {{ states("sensor.solar_energy_today") | float(0) }}, "unit": "kWh"},
        {"key": "washer", "value": {{ states("sensor.washing_machine_status")[:120] | tojson }}},
        {"key": "garage.open", "value": {{ is_state("binary_sensor.garage_door", 'on') | tojson }}}
      ]}

automation marco:
  - alias: "Values for Marco"
    triggers:
      - trigger: state
        entity_id:
          - sensor.solar_energy_today
          - sensor.washing_machine_status
          - binary_sensor.garage_door
      - trigger: time_pattern
        minutes: "/15"
      - trigger: homeassistant
        event: start
    actions:
      - action: rest_command.marco_values
      - delay: "00:00:05"
    mode: queued
    max: 2
    max_exceeded: silent
```

The `delay` with `mode: queued` and `max: 2` sends at most one request every 5 seconds, however often the sensors
change, and a change that comes during the wait is sent right after it with the latest states, so nothing is lost.
The time trigger sends them again every 15 minutes, so a card never stays grey for long after a missed update.
`automation marco:` keeps this block apart from an `automation: !include automations.yaml` line you may already have.
Texts are cut to 120 characters, the longest value the hook takes.

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"values":[{"key":"solar.today","value":12.6,"unit":"kWh"},{"key":"washer","value":"Done"}]}' \
  http://192.168.1.50:3000/api/hooks/values
curl -H "Authorization: Bearer $TOKEN" http://192.168.1.50:3000/api/hooks/values
curl -X DELETE -H "Authorization: Bearer $TOKEN" http://192.168.1.50:3000/api/hooks/values/washer
```

## Carousels

`config.carousels.items` (see docs/ARCHITECTURE.md "Carousels"): saved with the rest of the config
(`PUT /api/admin/config`), no endpoint of its own. Ids start with `v_`; the slug never matches a screen's
(`400` at `carousels.items[i].slug`). `transition` is one of `fade`, `slide`, `zoom`, `wipe`, `dissolve`, `random`,
`none` (default `fade`) and `transitionSpeed` one of `fast` (400 ms), `normal` (800 ms), `slow` (1400 ms), default
`normal`; any other value is a `400` at `carousels.items[i].transition` / `.transitionSpeed`. Configs saved before
0.7 have no `transitionSpeed` and read as `normal`. Display URL parameters for testing: `&tr=<transition>` and
`&trSpeed=<speed>` force the animation, `&try=1` switches to the next step every 4 s (the admin preview).
Touch screens (*Pantallas táctiles*): `swipe` (boolean, default `false`: a sideways swipe goes to the next or the
previous step on this display only, on every layout), `holdPause` (boolean, default `false`: the step stays while a
finger is held on the screen) and `dots` (`off` (default), `touch` (only on a device with a touch screen) or `always`:
position dots at the bottom centre). A wrong type is a `400` at `carousels.items[i].swipe` / `.holdPause` / `.dots`;
carousels saved without them read as off. None of them reaches the server at run time: a swipe or a hold only
changes this display. The demo takes `&carSwipe=1`, `&carHold=1` and `&carDots=touch|always`, and `&carStart=<n>`
starts it on step `n` (otherwise the clock picks the step).
Everything that binds a display takes a carousel id where it takes a screen id:

- `GET /api/admin/display-links`: one link per screen, then one per carousel, each with `kind: "screen" | "carousel"`
  (`screenId` holds the carousel id). `POST /api/admin/display-links/<carousel id>/regenerate` works too.
- `POST /api/admin/pair/claim { screenId: <carousel id> }` and `PATCH /api/admin/devices/:id { screenId }`;
  `PairedDevice.screenKind` says which.
- `GET /api/admin/displays`: a display on a carousel has `screenId` = the carousel's id, `targetKind: "carousel"`, and
  `showingScreenId` / `showingScreenName` from its last heartbeat (`DisplayHeartbeat.screenId` is the screen it shows).
- `POST /api/admin/displays/command { screens: [<carousel id or slug>] }` reaches the displays of that carousel.

Deleting a carousel drops its private link (its displays get `revoked`) and revokes its paired devices.
A carousel left with no screens keeps its link, but the link then reads a blank screen (`screenId` = the carousel
id, no calendar, stock photos, no countdowns), never the default screen. Carousel ids always start with `v_` and
never match a screen id; a saved id that does not follow this gets a new one.

## Widgets

Images (and, on a server with `webWidgets`, web pages) the owner puts on screens. Saved with the config
(`PUT /api/admin/config`), no endpoint of its own except the test.

- `config.widgets[]`: `{ id: 'w_…', type: 'image' | 'web' | 'prices' | 'currency' | 'value' | 'commute', name, options: { url, refreshSec,
  fit: 'contain' | 'cover', bust, prices?, currency?, value?, commute? } }`, at most 20 (`prices`: [Electricity prices](#electricity-prices),
  `currency`: [Exchange rates](#exchange-rates), `value`: [Pushed values](#pushed-values-valor), `commute`: [Commute times](#commute-times)). `url` must be written out as `http(s)://host` (no user or password, no spaces, quotes,
  angle brackets, backslashes or control characters) and is stored normalised. Image refresh: 1, 10, 30 s, 1, 5,
  15 min, 1, 6, 24 h (default 15 min); web: 0 (never reload, the default) or 30 s to 24 h. `bust` (images, default
  on) adds `_marco=<time>` to the address at every reload, for servers that send long cache times.
- Per screen: `screens[i].widgets[]` = `{ widgetId, place: 'corner' | 'side', corner: 'tl' | 'tr' | 'bl' | 'br',
  size: 's' | 'm' | 'l' }`, at most 6, in stacking order. The `widget` layout shows `layout.widgetId` full screen.
  Placements and `layout.widgetId` of a deleted widget are dropped on save.
- `GET /api/display/config` carries `widgets[]` (`DisplayWidget`: the full-screen one first with `place: 'full'`,
  then the placements). On a self-hosted server `src` is the address itself (`via: 'direct'`): the TV loads it, so
  LAN addresses work. In open display mode anyone on the network can read that address; put tokens only behind a
  private display access. Nothing while the screen is private.
- `POST /api/admin/test/widget { type, url }` fetches the address once (LAN allowed, 10 s, 3 redirects, none from the internet into the home, 20 MB):
  for an image, its format (PNG, JPEG, WebP, GIF; SVG too on a self-hosted server) and size; for a page, whether it
  lets itself be framed. Never a 4xx for a bad address: `{ ok: false, error }` with `invalid_url`, `timeout`,
  `fetch_failed`, `http_not_found`, `http_denied`, `http_error`, `too_many_redirects`, `too_large` or `not_image`.
  Warnings: `refuses_framing`, `http_on_https`, `large_image`, `same_origin`.
- Web pages load in `<iframe sandbox="allow-scripts allow-same-origin">` with no referrer, no permissions and no
  top navigation or popups, never from the display's own origin. Pages of this server only load in a frame as the
  admin preview (`?preview=1`, same origin): any other framed request gets a sandboxed `403`, and where the browser does
  not say it is one (plain http) the display does not start.

### Exchange rates

A widget of type `currency` has no address either: the display asks this server for the rates
(`GET /api/display/currency`) and draws the card of the *Divisas* data card (see [Data cards](#data-cards)) in a
corner, in the side column, on the whole screen (the `widget` layout) or in a Personalizado `widget` card.

- `options.currency`: `{ pairs: [{ base, quote }] (1 to 6, ISO 4217 codes, two different ones), layout: 'list' | 'big',
  range: '7d' | '30d' | '1y', chart: 'area' | 'line' | 'none', chartStyle: 'below' | 'background' }`, the props of a
  `currency` card. `options.url` is stored empty. `400` paths: `widgets[i].options.currency.pairs` ("at least one
  pair", "invalid currency code").
- `DisplayWidget.currency` carries the options; `src` is empty. The widget's numbers come from the same cache entries
  as the cards': any pairs cost the source nothing more.

### Household cards

The cards Wifi de invitados (`wifi`), Basura y reciclaje (`bins`), Nota (`note`), Turnos (`family.shifts`) and Horario
del cole (`family.timetable`) of a Personalizado screen. The Luna card (`moon`) asks for nothing. The rules are in
`server/core/houseCore.js` and the modules it uses (shared with Marco Cloud).

- `GET /api/display/house` (display auth, `Cache-Control: private, no-store`): one answer for the cards the screen shows
  now (not hidden, their schedule and condition on), each part only when one of them needs it:
  `{ today, wifi?, bins?, notes?, draw?, shifts?, timetable? }`.
  - `wifi`: by card id, `{ qr, password? }` or `{ off }`. `qr` is the code packed as text (`core/qr.js unpackQr`);
    `password` only when the card shows it in text. `off`: `ssid` (no network yet), `password` (none saved for this
    network), `guests` (the card only shows in privacy mode and it is off), `untrusted` (a display with open access
    that is not on the home network).
  - `bins`: `{ when: 'eve' | 'day', items: [{ id, name, color, icon }], dates: [{ date, ids }] }`, the next 10 weeks.
  - `notes`: by note id, `{ text, w, h, strokes: [{ id, c, w, d }], rev }`. `draw: true` when this display may write.
  - `shifts`: `{ types, from, people: [{ id, days: [typeId or ''] }] }`, five weeks from the Monday of last week.
  - `timetable`: `{ subjects, kids: [{ id, days: { '1': [{ s, from, to, bring? }] } }], off: { date: name }, bringAt }`.
  - While the screen is private, `notes`, `shifts` and `timetable` are left out.
- `POST /api/display/note` (display auth): a finger on a note. Body `{ note, do: 'add', c, w, d, sheet: [w, h] }` (a
  line: colour 0 to 5, thickness 0 to 2, points packed by `notesCore.js packPoints`, the sheet it was drawn on, long side
  1000), `{ note, do: 'undo', id? }` or `{ note, do: 'clear' }`. Answers `{ ok, note, id? }`. The screen must show that
  note now (else `404 not_found`), have touch on, not be private, and the display must be trusted (else
  `403 touch_off`). `409` with the note as it is: `stale` (the drawing is on another sheet by now) or `full` (400 lines,
  60,000 characters). 240 a minute per screen (`429` with `Retry-After`), 16 KB per request.
- Admin (session): `GET /api/admin/wifi` → `{ saved: [ssid] }`; `PUT /api/admin/wifi { ssid, password }` saves the
  password of a network, `''` takes it out (`400 invalid_ssid`, `invalid_password`). It is never sent back.
  `GET /api/admin/notes`, `POST /api/admin/notes { name?, text? }` (20 at most, `409 too_many`),
  `PUT /api/admin/notes/:id { name?, text?, clear? }`, `DELETE /api/admin/notes/:id`: at once, apart from the config.
  `POST /api/admin/bins/test`: the bin reminder now (`409 no_bins`).
- `config.bins`, `config.family.shifts` and `config.family.timetable` are saved with the config; all optional. With
  `family.shifts.calendar: 'strip'`, `GET /api/events` adds `strips: { date: [{ t, c, m, n }] }` (letters, the shift's
  colour, the person's colour, "Ana, Mañana"); with `'events'` the shifts are events of the calendar `shifts`.
- An export has the notes in `notes`, restored with the `screens` section, and the wifi passwords in `secrets.wifi` only
  when it includes the secrets. *Exportar esta pantalla* leaves the network's name and the note out.

### Commute times

A widget of type `commute` (needs `features.commute`) shows live travel times from Google for up to 8 saved routes.
The server asks Google with the owner's own API key: Routes API (the one to enable; Directions API is legacy and
cannot be enabled on new Google Cloud projects, but an older key with it still works: the server tries one and falls
back to the other once when Google says the API is not enabled). A display never sees the key or the addresses. The
schedule, the request builders, the waiting rules and the answer to the screens are in `server/core/commuteCore.js`
(shared with Marco Cloud); fetching and the cache in `server/commute.js`.

Wherever a time from Google is drawn (the widget and every design of the card), the display writes "Google Maps"
under it (`web/display/widgets/googleMapsAttr.ts`), as Google's terms ask for its route times shown without its map:
the text as it is (never translated, `translate="no"`), weight 400, 1.2rem (12 px on a 1080-line screen), white,
#1F1F1F or #5E5E5E after the card's ink. It is never one of the things a card gives up to fit.

- `options.commute`: `{ units: 'auto' | 'metric' | 'imperial', refreshMin: 10 | 15 | 30 | 60, showRouteSummary,
  showArrival, routes: [{ id: 'cr_…', name, origin, destination, mode: 'driving' | 'transit' | 'bicycling' | 'walking',
  direction: 'to' | 'from' | 'auto', reverseAfter: 'HH:MM', days: [0..6], from: 'HH:MM' | '', to: 'HH:MM' | '' }] }`,
  1 to 8 routes. `origin` and `destination` are required (200 characters at most). `name` may be empty (the display
  then shows "Route 1", "Route 2"...). `direction: 'auto'` shows the way back from `reverseAfter` on. `days` (empty =
  every day) with `from` and `to` (both or neither; a window may cross midnight) is the route's schedule: outside it the
  route is not shown and Google is not asked. `options.url` is stored empty. `400` paths:
  `widgets[i].options.commute.routes` ("at least one route"), `widgets[i].options.commute.routes[j].origin`, and so on.
- `DisplayWidget.commute`: `{ units, refreshMin, showRouteSummary, showArrival, routes: [{ id, name, mode }] }`. No
  addresses and no schedule; `v` changes whenever the saved widget changes (a short hash).
- `GET /api/display/commute?id=<widget id>&v=<its v>` (display auth): only for a saved commute widget that the
  requesting screen shows now (placed on it, its `widget` layout or a Personalizado `widget` card), and nothing while
  the screen is private. The routes and the refresh always come from the saved widget; nothing in the query can
  change them. `{ fetchedAt, keySet, routes: [{ id, name, mode, reversed, active, ok, durationSec?,
  normalDurationSec?, delaySec?, delayMin?, traffic?: 'clear' | 'moderate' | 'heavy', distanceMeters?, summary?,
  provider?, fetchedAt?, stale?, error? }] }`; `keySet: false` (and no routes) when no key is saved. `active: false` is
  a route outside its schedule. `error` is a code only (`key_invalid`, `http_denied`, `rate_limited`, `no_route`,
  `not_found`, `timeout`, `fetch_failed`, `bad_response`, `http_error`, `busy`). `404 { error: 'not_found' }` for an unknown
  widget, one the screen does not show, or a private screen; `409 { error: 'unsaved' }` when `v` is not the saved
  widget's (the admin preview of unsaved changes shows a note until they are saved).
- Cost: Google bills Routes and Directions requests past its free monthly allowance. Each leg (origin, destination,
  mode) is one cache entry for every screen, fetched again after the widget's `refreshMin` (10 minutes at the least).
  A failure is remembered and retried after 2, 5, 15, 30, then 60 minutes (a refused key: 60 minutes, or as soon as
  the key changes). At most 1000 legs are kept, more than a saved config can use at once (544). When room is
  needed, the least recently used legs that are due again go first; a leg not due yet is never pushed out, so a new
  leg finding the cache full of those answers `busy` and Google is not asked.
- `POST /api/admin/test/commute { origin, destination, mode }`: `{ ok: true, durationSec, normalDurationSec, delaySec,
  traffic, distanceMeters, summary, provider }` or `{ ok: false, error }` (`invalid_route`, `key_missing`,
  `key_invalid`, `not_found`, `rate_limited`, `timeout`, `fetch_failed`, `bad_response`, `http_error`), through the
  cache (one request per route and minute at the most).
- `GET /api/admin/commute/key`: `{ set, hint }` (last 4 characters only). `PUT /api/admin/commute/key { key }`: 16 to
  128 letters, digits, `_` or `-` (empty removes it), tried with one request: `400 { error: 'key_invalid' }` when
  Google says the key is wrong; any other answer saves it with `checked: false`. Stored in `data/secrets.json`
  (`commute.apiKey`), included in exports with secrets; the `GOOGLE_MAPS_API_KEY` environment variable is used when
  none is saved.

#### Commute card (Personalizado)

The *Trayectos* card (canvas kind `commute`, palette group Datos, `edition: 'all'`; the builder offers it with
`features.commute`, on Marco Cloud too when that server says so) shows the same travel times on a Personalizado
screen, with its own routes. At most 4 per screen (a Rotativa's cards count). Its routes are validated by the same
function as the widget's (`core/commuteCore.js sanitizeCommuteOptions`), with the same paths under the item.

- `props`: `{ look: 'auto' | 'focus' | 'list' | 'line' | 'pill', units, refreshMin, showRouteSummary, showArrival,
  routes }` (as `options.commute` above). A card may be saved with no routes, or a route without its `origin` or
  `destination` ("not set up yet", as a Valor card without its key): such a route is never asked. `look: 'auto'`
  picks a design from the card's box and its number of routes: the time alone in the smallest box, one route large
  (several in turn) in a small one or with one route, a list of rows (side by side in a wide, low box), one line per
  route in the compact boxes and one route a line in a box one cell high.
- What a display gets (`projectCanvas`, also for a card in a Rotativa or a group): `{ look, units, refreshMin,
  showRouteSummary, showArrival, routes: [{ id, name, mode }], sig }`. No address, no schedule. `sig` is 8 hex digits
  (FNV-1a, `commuteSig`) over the routes with their addresses and schedules and the display options, so a changed
  address reloads the card (`v` changes too). On a private screen the card is a placeholder (`disabled: 'privacy'`).
- `GET /api/display/commute?item=<card id>&v=<sig>` (display auth, `Cache-Control: no-store`): the answer of the
  widget route above, for the card's saved routes, only when the requesting screen is a Personalizado screen that
  shows that card now: on it, in a Rotativa or in a group, not hidden by hand (nor its Rotativa), its schedule and its
  condition on, and the screen not private. Otherwise `404 { error: 'not_found' }`, also for an id that is not a
  canvas id or a card of another screen. `409 { error: 'unsaved' }` when `v` is given and is not the saved card's sig:
  the admin preview of a new or changed card then draws made-up times marked "Ejemplo". Google is never asked on a
  404 or a 409. The leg cache, the shared in-flight requests, the backoff, the leg cap and the 10-minute floor are
  the widget's: a route on a widget and on a card costs one request per refresh.
- *Exportar esta pantalla* writes every route of the card with `origin` and `destination` emptied and marks the card
  with the pick `routes` ("Escribe las direcciones"); reading a screen file empties them again. Backups and the
  household export keep them, as they keep the widget's.

### Weather warnings, reminders and monitoring

`config.notices` (server/core/noticesCore.js), absent until something is turned on and stored with only what differs
from the defaults: `{ quiet: { from: "22:00", to: "07:30" }, warnings, reminders, watch }`.

- `warnings`: `{ enabled: false, minLevel: "yellow"|"orange"|"red", off: [type], areas: [id], announce: true, sound: true,
  screenIds: [] }`. Types: `wind`, `rain`, `thunder`, `snow`, `fog`, `heat`, `cold`, `coastal`, `flood`, `fire`,
  `avalanche`, `other`. `areas` `[]` = by the coordinates of the household; at most 4: `ipma:LSB`, `emma:ES188`,
  `point:GB`, `nws:point`, `nws:ILZ104`.
- `reminders`: `{ enabled: false, minutes: [15], sourceIds: null, screenIds: [], sound: false, leave: { enabled: false,
  origin: "", mode: "driving"|"transit"|"bicycling"|"walking", marginMin: 5, perDay: 10|20|40|80 } }`. `minutes`: up to
  four of 0, 5, 10, 15, 30, 60, 120 and 1440. `leave` needs the Google Maps key of [Commute times](#commute-times).
- `watch`: `{ screens: { enabled: false, minutes: 15, screenIds: [], hours: "auto"|"always" }, calendars: { enabled: false,
  minutes: 60 }, announce: true, announceScreenIds: [], webhook: false, ha: "off"|"notification"|"event" }`.

Weather warnings come from IPMA (Portugal), MeteoAlarm (the rest of Europe) or the National Weather Service (United
States), asked every 5 to 10 minutes only while they are on or a screen has the *Weather warnings* card. `GET
/api/weather` then carries `warnings: { pill, here, source: { id, name }, okAt, items: [{ type, level, from, to, area,
event, text, sent, sender }] }` (`pill`: they are on; `here`: this screen shows the weather of the household's place)
and, on a screen that shows it, `air: { updatedAt, eu, us, mainEu, mainUs, days, pollen: [{ kind, days: [{ date, level }]
}], pollenState: "ok"|"season"|"none" }` (Open-Meteo and CAMS; pollen level 1 low to 4 very high, `null` = not known;
a kind without pollen in these days is left out).

Announcements that Marco itself makes have `via: "system"`, `kind` (`weather`, `reminder` or `watch`), `look: "quiet"` for
the small ones and, for a reminder, `event: { title, at, leaveAt?, tripMin?, traffic? }`, from which the display works out
the words again every minute. A private screen never gets the `reminder` and `watch` kinds.

| Endpoint | Description |
|---|---|
| `GET /api/admin/notices/warnings?lang=` | `{ source, country, areas, used, okAt, error, items }`: where the warnings of the household come from and what is in force |
| `GET /api/admin/notices/areas?country=ES` | `{ country, countries, auto, areas: [{ id, name }] }`, the areas to choose from. `400 invalid_country` |
| `GET /api/admin/notices/status` | `{ leave: { keySet, asksToday }, watch: { screens: [{ id, name, online, lastSeen, hours, told }], webhook: { set, host }, haReady, waiting } }`. `hours`: the learned hours of a weekday, `null` while it learns |
| `PUT /api/admin/notices/webhook` | `{ url }` (`http` or `https`, no user or password; `""` removes it) → `{ set, host, secret }`. The address and the secret are kept in `secrets.json` (`watch`); the secret is only in this answer, a new one for each address |
| `POST /api/admin/notices/test` | `{ what: "warning"\|"reminder"\|"watch", screenIds?, sound?, announce?, webhook?, ha? }` → `{ delivered }`, or for `watch` `{ announce?, webhook?, ha? }`, each `"ok"` or an error code. At most 10 a minute |

**The webhook of the watch.** A `POST` with JSON: `{ id, event, at, title, text, subjects: [{ id, name, since }] }`. `event`:
`screen.offline`, `screen.online`, `calendar.failing`, `calendar.ok` or `test`. Headers: `X-Marco-Event`, `X-Marco-Delivery`
(the `id`, the same when it is tried again) and `X-Marco-Signature: t=<seconds>,v1=<hex>`, where `v1` is the HMAC-SHA256 of
`<t>.<body>` with the secret:

```js
const [, t, v1] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(req.headers['x-marco-signature']);
const good = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
if (!crypto.timingSafeEqual(good, Buffer.from(v1, 'hex')) || Math.abs(Date.now() / 1000 - t) > 300) return res.sendStatus(401);
```

Any `2xx` counts as delivered. After a failure it is tried again after 1, 5, 30 and 120 minutes, then given up (logged as
`watch.failed`); a `4xx` other than `408`, `425` and `429` is not tried again. Redirects are not followed and addresses of
the server itself (loopback, link-local, cloud metadata) are refused. To Home Assistant goes a persistent notification
(`marco_screen` or `marco_calendar`) or the event `marco_watch` with the same fields.

### Electricity prices

A widget of type `prices` (needs `features.priceWidgets`) has no address: the display asks this server for the zone's
day-ahead prices and draws the card itself. The zones, sources, parsers, price math and one refresh round are in
`server/core/pricesCore.js` (shared with Marco Cloud); `server/prices.js` keeps one cache entry per zone in memory.

- `options.prices`: `{ zone, view: 'auto' | 'chart' | 'now' | 'cheap' | 'next', unit: 'main' | 'sub', currency: 'auto' |
  'EUR', surcharge, vat, windowHours, resolution: 'hour' | 'quarter', axis: 'simple' | '3h' | '1h', chartShape: 'columns' |
  'rows', tariff: 'none' | 'grid' | 'bands', grid, bands }`. `zone` is one of `PRICE_ZONE_IDS` (43 bidding
  zones, `ES-PVPC` for the Spanish regulated tariff). `surcharge` is per kWh in the main unit (EUR or DKK), -10 to
  100, added before `vat` (0 to 50 %). `windowHours` 1 to 6. `axis` (hour labels under the chart) defaults to
  `simple`, `chartShape` (wide bars or one row per hour) to `columns`, also for widgets saved before 0.11.1.
  `options.url` is stored empty.
- Tariffs (`server/core/tariffsCore.js`, shared with Marco Cloud): `tariff: 'grid'` with `grid` a Danish grid company
  id of the widget's zone (`DK_GRID_COMPANIES`, 35 companies in DK1 and DK2); `tariff: 'bands'` with `bands: { preset:
  '' | 'es-20td' | 'es-20td-cm', list: [{ name, price }] (1 to 4, price -10 to 10 per kWh before VAT), weekday:
  [24 band indexes], weekend: [24] | null, holidays: 'none' | 'ES' }`, never on `ES-PVPC`. A choice that does not
  fit the zone counts as `none`. Per kWh: (market + tariff or band + surcharge) x (1 + vat / 100).
- `GET /api/display/prices?zone=DK2` (display auth): `{ zone, currency, converted, source, credit, fetchedAt, stale,
  error, slots: [[start (s), minutes, EUR/MWh, local/MWh?]] }`. Slots run from the zone's local midnight to the end
  of tomorrow once published, at 15 or 60 minutes. `converted`: kroner computed from euros (the source gave none).
  `stale`: the last good prices kept after failed refreshes (no longer covering now, or over 3 hours old). `400
  { error: 'invalid_zone' }`; `502 { error: code }` when no prices were ever fetched (`no_source`, `no_data`,
  `timeout`, `fetch_failed`, `http_denied`, `http_error`, `bad_response`, `rate_limited`).
- `&grid=radius` (a company of `zone`, else `400 { error: 'invalid_grid' }`) adds `grid: { id, name, credit,
  fetchedAt, error, hours: [[start (s), company, Energinet, tax, estimated 0|1]] }`, DKK/kWh before VAT, from
  Energinet DataHub (DatahubPricelist; one request per tariff code, refreshed every 12 hours, one cache entry per
  company and one for Energinet). An hour with any charge unknown is left out; past the last published record a
  tariff is carried forward for up to 31 days (`estimated`), an ended discount never. `hours` is empty with `error`
  when the tariffs could not be had, or `error: 'pending'` when a first fetch takes more than 5 seconds (the screen
  asks again 20 seconds later).
- Refresh: after the day-ahead auction (12:50 Brussels time; PVPC 20:30 Madrid time) every 20 minutes until
  tomorrow's prices are in, then at the next auction, at least every 6 hours. A screen never waits for a refresh
  while prices are cached. Failures back off from 2 minutes to 1 hour; a source's `429` is respected with its
  `Retry-After` (at most 1 hour).
- `POST /api/admin/test/prices { zone, grid? }`: `{ ok: true, ...prices }` (with `grid` as above when one is given) or
  `{ ok: false, error }`, through the cache (a new round at most once a minute per zone and per grid company).
- `GET /api/admin/prices/token`: `{ set, hint }` (last 4 characters only). `PUT /api/admin/prices/token { token }`:
  20 to 64 letters, digits or dashes (empty removes it), tried once against ENTSO-E; `400 { error: 'token_invalid' }`
  when refused. Stored in `data/secrets.json` (`prices.entsoeToken`), included in exports with secrets.

### Data cards

The Personalizado kinds of the palette category *Datos* show numbers from public sources. The server fetches them, a
display never does: it gets only the numbers of the items on its own screen from `GET /api/display/data`. What to ask,
how to read the answers, how long to keep them and what a screen gets are in `server/core/dataCore.js` (pure, shared
with Marco Cloud); `server/dataFeeds.js` does the network part.

- **Sources.** Only `api.coingecko.com` (crypto, no key), `site.api.espn.com` and `a.espncdn.com` (sports and crests,
  no key), `finnhub.io` (stocks, a free key) and `api.frankfurter.dev` (exchange rates, the ECB's, no key), over https, with paths built from validated ids. No address comes
  from a screen's config or a request. Redirects are refused, answers over 1 MB (crests 256 KB) are refused, and every
  call times out after 10 s.
- **Cache.** One entry per upstream key for every screen and the builder: CoinGecko markets per currency every 2
  minutes (one call for every coin wanted in that currency), 30 day charts every 6 hours, a league's scoreboard every
  minute while a game is on or about to start and every 15 minutes otherwise, a team's results every hour and its
  fixtures every 6 hours, a stock quote every 90 s while its market trades and every 15 minutes otherwise, the exchange
  rates every 4 hours (every 30 minutes on a working day from 13:00 to 18:00 UTC until the day's rates are in) and a
  year of them every 12 hours. Nothing is
  asked more than once a minute. Calls to one host go one at a time with a gap between them, and a `429` is respected
  for its `Retry-After`. A failed call keeps the last good numbers (`stale: true`, the card says how old they are) and
  backs off from 2 minutes to 30.
- `market` props: `{ coins: [{ id, sym, name, currency }] (1 to 6, CoinGecko ids, currency one of MARKET_CURRENCIES,
  EUR by default), layout: 'list' | 'big', range: '1d' | '7d' | '30d', chart: 'area' | 'line' | 'none', chartStyle:
  'below' | 'background' }`. Answer:
  `{ kind: 'market', range, coins: [{ id, sym, name, cur, price, ch (%), pts: [[ms, price]] }], age, stale, error? }`.
  The 24 h and 7 day curves come from CoinGecko's 7 day sparkline, which is in US dollars: its shape is scaled to the
  price in the card's currency (the price and the change are exact).
- `sports` props: `{ follow: [{ type: 'team' | 'league', league, team?, name }] (1 to 4, league one of
  SPORTS_LEAGUES), show: 'auto' | 'next' | 'last', max: 1 to 8, crests, updated }` (`updated: false` hides the
  "Updated … ago" line). Answer: `{ kind: 'sports', groups: [{ label, lg, sport, games: [{ id, t, st: 'pre' | 'in' |
  'post', clk, half?, note?, home, away }] }], age, stale, error? }` (`stale` when a call failed or an answer is past
  its own refresh plus 20 minutes), each side `{ n, ab, sc, w, c, cr }` (`cr` a crest token). ESPN's site API is public
  but not documented or promised: it may change without notice. A team is followed in one competition (its league, or a cup added as another entry).
- `stocks` props: `{ symbols: [{ sym, name }] (1 to 12, Finnhub symbols), layout: 'ticker' | 'list' | 'big', sparkline,
  chartStyle: 'below' | 'background', currency: '' | one of FX_CURRENCIES, label: 'both' | 'name' | 'sym' }` (the chart
  style of the list and of the big layout, one quote large with its curve, each in turn; the ticker keeps its small
  curves). `currency` `''` shows the number alone; Finnhub's prices are in dollars, so any other currency is worked out
  with the ECB rate of the latest day (while there is none, the prices stay in dollars and `cur` says `USD`). `label`:
  the symbol and the owner's name, the name only (the symbol when it has none) or the symbol only.
  Answer: `{ kind: 'stocks', quotes: [{ sym, name, price, ch, pts, noData? }], cur?, age, stale, error?, needsKey? }`. No
  reliable keyless source exists (Stooq's CSV links now sit behind a browser check), so stocks need a free Finnhub key.
  Its free plan has no price history: the curve is drawn from the quotes this server has read, up to the last 24 hours.
  It has no forex either: a symbol Finnhub does not know (an all-zero quote, `404`) or that its plan does not cover
  (`403`, as `OANDA:EUR_HUF`) gets `noData: true` and the card says "No data for EURHUF" on that row (the whole card
  when no symbol has data); it makes the card neither stale nor `needsKey`. Only a `401` is a refused key.
- `currency` props: `{ pairs: [{ base, quote }] (1 to 6, ISO 4217 codes), layout: 'list' | 'big', range: '7d' | '30d' |
  '1y', chart: 'area' | 'line' | 'none', chartStyle: 'below' | 'background' }`. Answer: `{ kind: 'currency', range, date
  (the ECB day, YYYY-MM-DD), pairs: [{ base, quote, rate, ch (% since the working day before), pts: [[ms, rate]],
  noData? }], age, stale, error? }`. The source is the European Central Bank's reference rates through Frankfurter
  (`/v2/rates?providers=ECB&base=EUR`): about 30 currencies against the euro, once per working day around 16:00 CET.
  Every pair is worked out through the euro (USD/MXN = MXN per euro / USD per euro), so one call with every currency
  (the last five weeks, day by day) serves every pair of every screen; a year week by week is asked only for a 1 year
  curve. A pair with a currency the ECB does not publish gets `noData: true`. Stale after 10 hours.
- The data kinds are private: a private screen gets placeholders, `GET /api/display/data` answers `403`.
- Admin (session): `GET /api/admin/data/coins?q=` → `{ coins: [{ id, sym, name, rank }] }`; `GET
  /api/admin/data/sports/leagues` → `{ leagues }`; `GET /api/admin/data/sports/teams?league=&q=` → `{ teams: [{ id,
  name, abbr }] }`; `GET /api/admin/data/stocks/symbols?q=` → `{ symbols: [{ sym, name, type }] }` (`409 { error:
  'no_key' }` without a key); `GET /api/admin/data/currency/currencies` → `{ currencies: [{ code, name }] }` (the ECB's,
  from Frankfurter, cached a day; the ones no longer published left out); `POST /api/admin/data/preview { items: [{ id, kind, props }] }` → `{ items }` for the
  builder's preview (validated like a save, through the same cache). Searches are cached a day per text.
- `GET /api/admin/data/stocks/key`: `{ set, last4 }`. `PUT /api/admin/data/stocks/key { key }`: 10 to 64 letters,
  digits, `-` or `_` (empty removes it), tried once with one quote; `400 { error: 'key_invalid' }` when Finnhub refuses
  it. Stored in `data/secrets.json` (`data.stocksKey`), sent to Finnhub in a header (never in a URL), never to a display,
  included in exports with secrets.
- `MARCO_DATA_FAKE=1`: made-up answers (`server/core/dataFake.js`), nothing leaves the machine.

## Now playing

What a linked Spotify account plays now, for the *Sonando ahora* card (Personalizado kind `nowplaying`, props
`{ account, art, progress }`) and the line under the clock of the other layouts (`screen.nowPlaying`, an account id,
stored only when chosen). Each household links its own Spotify app; an account is known everywhere else by an opaque
id (`sp_` and 10 to 24 lower case letters or digits). Shared logic: `server/core/nowPlayingCore.js`; self-hosted:
`server/nowPlaying.js`, `server/routes/spotify.js` (feature `spotify`).

| Method & path | Auth | Response |
|---|---|---|
| `GET /auth/spotify/connect` | session | `302` to Spotify's consent page: authorization code with PKCE (S256), `state` in the session (single use, 10 minutes), scopes `user-read-currently-playing user-read-playback-state`, `show_dialog=true` (another person can sign in). Without the app: back to `/admin/?error=spotify_not_configured#/spotify` |
| `GET /auth/spotify/callback?code=&state=` | session | The Redirect URI. `302` to `/admin/?spotify=<id>#/spotify`, or `/admin/?error=spotify_<code>#/spotify` (`invalid_state`, `missing_code`, `no_refresh_token`, `scope_denied`, `exchange_failed`, `app_refused`, `unavailable`, `too_many_accounts`, or Spotify's own `access_denied`...). A browser without the admin's session (the loopback page of paste mode) gets a short page, in its own language, that says to paste the address |
| `GET /api/admin/spotify` | session | `SpotifyStatus`: `{ clientId, secretSet, appRefused, redirectUri, paste, accounts: [{ id, name, connectedAt, status: 'ok' \| 'reconnect' }], max }`. Never the secret, a token or the Spotify user id |
| `PUT /api/admin/spotify/app` | session | `{ clientId, clientSecret? }` (32 hexadecimal characters each) → `SpotifyStatus`. An empty `clientSecret` keeps the stored one; a new Client ID needs its secret and forgets the accounts (their tokens belong to the old app); `clientId: ''` removes the app and every account. `400 client_id_invalid \| client_secret_invalid \| client_secret_required` |
| `POST /api/admin/spotify/finish` | session | `{ url }`: paste mode, the address the browser landed on after Spotify (`…/auth/spotify/callback?code=&state=`) → `{ ok, id, ...SpotifyStatus }`; `400 spotify_bad_address` or a connect error code |
| `GET /api/admin/spotify/accounts/:id/now` | session | `{ ok, item: NowPlayingData \| null, error? }` (`auth`, `app`, `rate_limited`, `unavailable`): the admin's test, a fresh read unless one ran in the last 3 s |
| `DELETE /api/admin/spotify/accounts/:id` | session | `{ ok, manageAccess }`: deletes the account's tokens (Spotify has no revoke call; `manageAccess` is <https://www.spotify.com/account/apps/>) |
| `GET /api/display/nowplaying?accounts=sp_a,sp_b` | display | `{ items: { [id]: NowPlayingData \| null }, next }` for the asked accounts (at most 8) this display may read: a key or a paired TV only the accounts its own screen shows (its shown cards, or `screen.nowPlaying` on other layouts), an admin session (the builder's preview) any linked account. `403 private` while the screen is private. `next`: seconds until it should ask again (3 to 30) |
| `GET /api/display/nowplaying/art/:token` | display | The cover (JPEG, PNG or WebP, at most 512 KB) of a track one of those accounts plays now; `404` for any other token. `Cache-Control: no-store`: the display keeps the cover itself while it shows |

`NowPlayingData`: `{ provider: 'spotify', kind: 'track' | 'episode', title, artist, album, art, playing: true,
progress, duration }`: a song's title, artists and album, or an episode's title, show and publisher; `art` a 16
character token ('' without a cover); `progress` and `duration` in seconds (null when unknown). Paused, stopped, an ad
or nothing at all is `null`, and the card and the line vanish.

Polling: only on a display's demand, one entry per account shared by every screen. Spotify's
`/v1/me/player/currently-playing` is asked at most every 10 s while something plays (just after the track ends when
that is sooner) and every 20 s while nothing does; a `429` waits for its `Retry-After` (30 s without one); failures
back off from 30 s to 5 minutes, keeping the last track for up to 2 minutes. A `401` refreshes the access token once
(the app's Client ID and Client Secret in the `Authorization` header); `invalid_grant` marks the account `reconnect`
(connect it again: the same Spotify person keeps the id, so the screens that show it go on working).
`invalid_client` or `unauthorized_client` is about the app, not the account: `appRefused` becomes true, the accounts
keep their tokens, and saving the right Client Secret makes them read again at once. The dashboard warns with
`spotify_auth_failed` or `spotify_app_refused`. A display that cannot reach the server keeps the last track for at most
2 minutes (and never well past its end).
Covers are fetched from Spotify's image hosts only (`i.scdn.co` and the like, https, no redirects), for the tracks on
the entries now, and kept in memory while they are (at most 12). Activity: `spotify.connected`, `spotify.removed`
(`{ name }`), `spotify.app_saved`, `spotify.app_removed`. Backups with secrets carry the app and the accounts' refresh
tokens.

## Familia

Members, routines with stars, rewards and the week's meals (`config.family`, see docs/ARCHITECTURE.md "Familia"),
and what was done in `data/family.json`. The rules are in `server/core/familyCore.js` (shared with Marco Cloud);
`server/family.js` keeps the state file and the family link, `server/routes/family.js` the endpoints. Needs
`features.family`. Every answer is `Cache-Control: private, no-store`; POST bodies must be `application/json` (else
`415 { error: "json required" }`) and at most 4 kB. Errors are `{ error: code, code }`: `unknown_chore`,
`unknown_reward`, `unknown_member`, `not_found` (404), `not_today`, `not_enough`, `taken`, `done`, `too_many` (409),
`not_kid`, `bad_delta`, `bad_date`, `bad_action` (400).

Chores (`kind: "solo"`, `"turns"` or `"grabs"`; the last two with `memberIds`) have no time of day and are listed
apart from the routines. `repeat` says how they come back: absent once on each of their `days` (a chore nobody did
stays, late, until its next day; never before `from`, the day it was added), `"done"` again after it is done (`again`
minutes later, 0 right away, or `ready: "parent"` when the admin says so), `"once"` on `date`. `due` (HH:MM) is when
it is late that day. A chore ticked twice in a day (repeat `"done"`) has its second and later entries in
`completions[date]` under `<id>:<n>`.

Every toggle of a shared chore takes an optional `memberId`, who did it.
A turn without it goes to whoever's turn it is; with it, to that person (the turn then goes on from them). A chore up
for grabs needs it (`404 unknown_member` without) and stays with the first one: someone else gets `409 taken`, and
only that person or the admin unticks it. Only the admin moves a done turn to someone else.

**Admin** (session required):

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/admin/family` | | `FamilyAdminState`: `{ today, rev, points, progress, completions (last 14 days, newest first; `skip: true` on a skip), redemptions (50), adjustments (50), chores? ({ [choreId]: { open, turn, next, late?, skip?, readyAt?, waiting? } }, where each chore on today's lists stands), link: { exists, path, createdAt }, lanAddresses, publicUrl }` |
| POST | `/api/admin/family/toggle` | `{ choreId, date?, done, memberId? }` | a routine today or up to 7 days back, a chore today (unticking also on an earlier day) → `{ ok, state }` |
| POST | `/api/admin/family/chore` | `{ choreId, action, date?, memberId? }` | a parent's change: `skip` / `unskip` a routine on `date` (today or up to 7 days back) or today's chore (no stars, not counted, a turn moves on), `turn` give a turn to `memberId` (until it is next done or skipped), `ready` a chore that waits for a parent is back → `{ ok, state }` |
| POST | `/api/admin/family/adjust` | `{ memberId, delta, note? }` | `delta` -500..500, not 0 → `{ ok, state }` |
| POST | `/api/admin/family/redeem` | `{ rewardId, memberId, force? }` | `force: true` lets the balance go below zero → `{ ok, state }` |
| DELETE | `/api/admin/family/redemptions/:id`, `/api/admin/family/adjustments/:id` | | undo → `{ ok, state }` |
| POST | `/api/admin/family/requests/:id/approve`, `/api/admin/family/requests/:id/decline` | | a reward asked for from a phone (#53): approving redeems it (the stars come off now, `409 not_enough` when the kid no longer has them; the redemption gets `asked: { via, at, name? }`), declining drops it; `404 not_found` once it was answered, so a second approve never redeems twice → `{ ok, state }` |
| POST | `/api/admin/family/money` | `{ memberId, kind: "add" \| "payout", amount, note?, force? }` | pocket money (#82). `amount`: whole hundredths of `family.money.currency` (250 = 2.50), also for currencies without decimals; `add` takes either sign, `payout` only above zero. `409 not_enough` when a payout is more than the balance, unless `force: true` → `{ ok, state }` |
| POST | `/api/admin/family/money/exchange` | `{ memberId, stars }` | stars into money at `family.money.rate`; `stars` a multiple of `rate.stars`. `403 exchange_off` without a rate, `409 not_enough` → `{ ok, state }` |
| POST | `/api/admin/family/money/requests/:id/approve`, `/api/admin/family/money/requests/:id/decline` | | an exchange a kid asked for, at today's rate → `{ ok, state }`. `404 not_found` once it was answered |
| DELETE | `/api/admin/family/money/:id` | | undo a movement; an exchange gives the stars back → `{ ok, state }` |
| POST | `/api/admin/family/link` | | create or replace the family link (the old one stops working at once) → `{ link }` |
| DELETE | `/api/admin/family/link` | | remove it → `{ ok }` |
| POST | `/api/admin/family/photos` | `{ data: base64 }` (a data: URL prefix is accepted) | a profile photo, cropped in the browser → `{ photo: id }`; needs `features.familyPhotos` |

**Family page** (`/f/<key>` on a phone; header `X-Family-Key: fk_…`):

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/family/state` | | `FamilyPhoneState`: `{ today, slotNow, lang, rev, showPoints, allowRedeem, allowRequests, canApprove, members (a kid's `goal?`), chores (today), grabs?, refreshAt?, rewards, requests, meals }`. Never calendars, screens or other settings |
| POST | `/api/family/toggle` | `{ choreId, done, memberId? }` | today only → `{ ok, state }` |
| POST | `/api/family/redeem` | `{ rewardId, memberId }` | `403 redeem_off` unless `family.allowRedeemFromPhone` → `{ ok, state }` |
| POST | `/api/family/goal` | `{ memberId, rewardId \| null }` | the reward a kid saves for (#53), saved in `family.members[].goal` → `{ ok, state }`. `400 not_kid`, `404 unknown_reward` |
| POST | `/api/family/ask` | `{ memberId, rewardId }` | a request for a reward (#53): needs the stars, takes none; the same kid and reward again is the same request → `{ ok, state }`. `403 requests_off` (`family.allowRewardRequests: false` or stars off), `409 not_enough`, `409 too_many_requests` (10 waiting in the household) |
| POST | `/api/family/answer` | `{ id, approve }` | approve or decline a request, only when `family.allowRedeemFromPhone` (`403 redeem_off`): the family link is shown on the kids' screens, so it never approves more than it could redeem → `{ ok, state }` |

No key: `401 key_required`; a wrong one: `403 invalid_key`; Familia off: `404 family_off`. Wrong or missing keys are
limited to 20 per 10 minutes per address and 200 overall (`429 rate_limited`, `Retry-After: 600`); the right key is
checked first and is never locked out by them. With the right key: 120 requests a minute per address and 40 ticks,
redeems, goals, requests and answers a minute.

Requests (#53) wait in the state file (`requests`: `{ id, memberId, rewardId, via: "member" | "phone", name, at }`)
for 7 days at most; one whose reward or kid is gone is left out. Redeeming a reward by any way answers that kid's
request for it. A goal clears once its reward is redeemed for that kid, and goes with a reward that is deleted.

**Display** (after the display credential checks, like the rest of `/api/display/*`):

| Method | Path | Answer |
|---|---|---|
| GET | `/api/display/family` | `FamilyDisplayState` of the request's screen: `{ today, slotNow, rev, private, hidden, showPoints, touch, qrUrl, members (a kid's `goal?`: `{ id, title, emoji, cost, missing }`, #53), chores, grabs?, refreshAt?, meals, nextReward (a kid's goal when set, `goal: true`), asked? (`[{ memberId, rewardId }]`: requests waiting for a grown-up), generatedAt }`; `404 family_off` while Familia is off |
| POST | `/api/display/family/toggle` `{ choreId, done, memberId? }` | `{ ok, state }` |

In `chores`, a chore comes with `kind` (`"solo"` or `"turns"`), `memberId` whose it is (who did it, once done),
`next` (turns), `late` (from an earlier day), `due` (HH:MM, late after it today), and once done `readyAt` (when it
comes back) or `waiting` (for a parent). Skipped routines and chores are not listed. `grabs` (only when there are some
and the screen's `family.grabs` is not `false`) lists the chores up for grabs of the day: `{ id, title, emoji, slot,
points, memberIds (of the people shown), done, doneBy, readyAt?, waiting? }`. `refreshAt`: the first time a chore
comes back; the screen asks for its data again then.

A tick from the TV is accepted only when the screen has `family.touch` on, is not private, shows the routine's person
(for a shared chore, the person it is ticked for),
and the request carries the screen's key, a paired device, an admin session, or comes from the local network in open
mode; otherwise `403 touch_off`. 30 ticks a minute per screen. There is no way to redeem from the TV.

`GET /api/display/config` has a `family` block: `{ enabled, mealsEnabled, showPoints, touch, qrUrl, privacy }`.
`qrUrl` is the family page (`PUBLIC_URL`, else the request's host when it is not loopback, else the first LAN
address) only when a family link exists, the screen has `family.showQr`, a kids layout with the Modern style, is not
private, and the request comes from a display we know (key, paired device, admin session, or the local network in
open mode). While private there are no stars and no touch; with `family.privacy: "initials"` names become initials,
with `"hide"` the routines are left out (`hidden: true`).

**Profile photos** (`features.familyPhotos`). A member can have `photo`: the id of a stored picture (24 hex
characters, the start of the SHA-256 of its clean bytes), shown instead of `avatar`, which stays as the fallback. The
admin crops the photo in the browser and uploads one small square. The server (`server/core/familyPhotoCore.js`)
takes JPEG, PNG or WebP only (never SVG, GIF or anything animated), at most 150 KB, square, 64 to 1024 px, and
rewrites it keeping only what draws the picture: EXIF, XMP, ICC profiles, comments, text chunks and anything after
the end of the image are dropped. Errors: `400` `empty`, `svg`, `not_image`, `animated`, `bad_size`,
`not_square`, `corrupt`; `413 too_big`; `409 too_many` (40 stored files, all in use). Files live in
`data/avatars/<id>.<jpg|png|webp>`.

`GET /media/avatars/<id>` answers with the picture (`Cache-Control: private, no-cache`, `ETag` = the id, `304` on a
match) to:

- the family page: header `X-Family-Key`, only the photos of current members;
- an admin session: any stored photo, also one uploaded and not saved yet;
- a display: link key or paired device (`?k=`), or open mode from the local network naming its screen
  (`?screen=<slug>`), only the photos of the members that screen shows, never while it is private.

Anything else gets `404` (`401` / `403` for a missing or wrong display credential, before the id is looked up).
`members[].photo` in `FamilyDisplayState` and `FamilyPhoneState` is that address, or `null` with no photo, while the
screen is private (the emoji stays) or when the file is gone. A photo the config stops using is deleted a week after
it was last used or uploaded, so a config backup restored within that week brings it back. Exports carry the photos
in `familyPhotos` (`{ id: base64 }`); an import that takes the `family` section stores the ones its config names,
after the same checks.

Activity log types: `family.chore`, `family.redeemed`, `family.asked`, `family.declined`, `family.goal`, `family.points`, `family.undone`, `family.link`,
`family.key_rejected`. The family key and `/f/<key>` are redacted from logs. An export carries `familyState` (and
`secrets.family` with secrets); an import that takes the `family` section restores it (the previous file is kept as
`family.json.pre-import-<ms>`, newest 5).

### Meal plan from Mealie

The week's meals can come from a [Mealie](https://mealie.io) server (2.0 or newer) on the household's network
(`features.mealie`, self-hosted only; `server/mealie.js`, the pure rules in `server/core/mealieCore.js`). The config
holds the address, `family.meals.mealie: { url, photo? }` (only written when a URL is set or the photo is off;
`photo: false` hides the dinner's photo). The API token is a secret: it lives in `secrets.json` as
`mealie: { token, url }` and is only ever sent to the address it was saved with, in an `Authorization: Bearer` header,
never through a redirect, and never to a display, the admin or a log.

The server reads `GET /api/households/mealplans?start_date=&end_date=&perPage=100&page=` for the dates from 6 days
before today to 13 days after (every page up to 5), with a 10 s timeout and 4 MB per page, at most every 15 minutes
and while Familia and its menus are on. A failed read keeps the last good meals and is tried again after a minute.
When the meals change, displays get a `family` live event and fetch their family data again.

Per date and meal, a Mealie meal replaces Marco's own plan (the week or the template); meals Mealie has nothing for
keep Marco's plan, and only the meals turned on in *Menús* show. Mealie's `breakfast`, `lunch`, `snack` and `dinner`
are Marco's meals; `side`, `drink` and `dessert` are added after that day's dinner (or are the dinner when there is
none). An entry's text is its recipe's name, else its title; several entries of one meal are joined with ` · ` and
cut at 120 characters. In `FamilyDisplayState`, `meals.days[].photo` is the address of the dinner's photo
(`/media/mealie/<recipeId>?v=<imageKey>`, the first dinner whose recipe has a picture), only while *Show the dinner's
photo* is on and the screen is not private with *hide photos*. `FamilyPhoneState.meals.today` has the same meals,
without the photo.

**Admin** (session required, `features.mealie`):

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/api/admin/test/mealie` | `{ url?, token? }` (unsaved values; the saved token is only used for its own address) | `TestMealieResponse`: `{ ok, version?, count?, error? }`, `count` = meals in the plan from today through the next 13 days. `error`: `not_configured`, `invalid_url`, `token_missing`, `invalid_token`, `old_version` (Mealie 1.x), `redirect`, `too_large`, `bad_response`, `unreachable` |
| GET | `/api/admin/mealie/token` | | `MealieTokenStatus`: `{ set, hint, otherUrl }` (`hint` = the last 4 characters of a long token; `otherUrl` = it was saved for another address than the saved URL) |
| PUT | `/api/admin/mealie/token` | `{ token, url? }` (`''` removes it; `url` = the address it is for, default the saved one) | `{ set, hint, otherUrl, checked }`. A token Mealie refuses is not stored (`400 { error: "invalid_token" }`); `400 { error: "invalid_url" }` without a valid address |
| GET | `/api/admin/mealie/status` | | `MealieStatus`: `{ usable, updatedAt, error, errorAt, count, from, to }` |
| POST | `/api/admin/mealie/refresh` | | read the plan again now → `MealieStatus` |

Backups with secrets carry `secrets.mealie` (`{ token, url }`) when a token is stored.

## Family access

Each person of the household can get a dashboard of their own on the phone (`/my`), with only the controls the admin
allows them and no admin password (#16). The rules are in `server/core/familyAccessCore.js` (shared with Marco Cloud);
`server/familyAccess.js` keeps the people in `secrets.json` (`familyAccess`) and runs the actions,
`server/routes/familyAccess.js` has the endpoints. Needs `features.familyAccess`. Every answer is
`Cache-Control: private, no-store`; POST bodies must be `application/json` (`415` otherwise; at most 4 kB under
`/api/member`), and both routers check the origin like the admin (`403 bad origin` from another site). Errors are
`{ error, code }`.

A person has `perms`: `{ message, messageScreens, privacy, night, nightScreens, todo, lists, events }`. `todo` adds to the
original to-do list and shows nothing of it; `lists` sees, adds to, ticks, edits and deletes in every own list ([Lists](#lists)),
and a person saved before it existed does not have it. `messageScreens` and
`nightScreens` `[]` mean every screen (a person saved before `nightScreens` existed has none, so night mode stays on
every screen); a list where every screen was deleted since turns that permission off (it never widens to every
screen). Anything that is not `true` is off.

**Admin** (session required):

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/admin/family-access` | | `{ people: FamilyAccessPerson[], max, lanAddresses, publicUrl }`. A person: `{ id, name, memberId, perms, createdAt, lastUsedAt, link: { exists, createdAt }, devices: [{ id, name, via: "link" \| "code", createdAt, lastSeenAt }], code: { screenId, expiresAt } \| null }`. No token, hash or link address |
| POST | `/api/admin/family-access` | `{ name, memberId?, perms? }` | `{ person, link: { path: "/my/fa_…?lang=es" } }` (`lang`: the household language, the default screen's). The link is in this answer only. `400 name_required`, `unknown_member`; `409 too_many_people` (20) |
| PATCH | `/api/admin/family-access/:id` | `{ name?, memberId?, perms? }` | `{ person }`; counts from the person's next request |
| POST | `/api/admin/family-access/:id/link` | | a new link: `{ person, link: { path } }`. The old link stops working; phones already in keep working |
| POST | `/api/admin/family-access/:id/code` | `{ screenId }` | `{ code, expiresAt, screenId, delivered }`: the screen draws the code for two minutes (`access-code` live event). A new code replaces the person's previous one. `400 unknown_screen`; `429 rate_limited` (10 per person every 10 minutes) |
| DELETE | `/api/admin/family-access/:id/devices/:deviceId` | | revoke one phone → `{ ok }` |
| DELETE | `/api/admin/family-access/:id` | | remove the person, their link, phones and code → `{ ok }` |

**Phone** (`/my/<link>` or `/my`; the page lives in `web/member`):

| Method | Path | Body | Answer |
|---|---|---|---|
| POST | `/api/member/redeem` | `{ link, token? }` | trade the private link for a device token: `{ token: "fd_…", state }`. A phone that sends a valid `token` of the same person keeps it. `403 invalid_link`, `409 device_limit` (10 phones per person) |
| POST | `/api/member/pair` | `{ code }` | a code shown on a screen (6 characters of the pairing alphabet, spaces and case ignored, single use, two minutes): `{ token, state }`. `404 invalid_code`; `409 device_limit` (the code is not used up then) |

With `X-Member-Token: fd_…`:

| Method | Path | Body | Answer |
|---|---|---|---|
| GET | `/api/member/state` | | `MemberState`: `{ name, lang, avatar, color, can: { message, privacy, night, todo, lists, events }, screens: [{ id, name }] (for a message), nightScreens: [{ id, name }] (for night, day or auto), privacy: { on, total } \| null, calendarOn, calendars: [{ id, name, color, emoji }] (where a new event may go), members: [{ id, name, avatar, color }], memberId, durations, stars? }`; `stars` (#53) only for a person linked to a kid while the family and its stars are on: `{ memberId, points, goal, rewards, asked: [{ id, rewardId, at }], canAsk }`. Never a token, an account or another person |
| POST | `/api/member/message` | `{ text, screens?, durationSec? }` | an announcement titled with the person's name (`via: "family"`, `by: "family:<name>"`), text up to 200 characters, `durationSec` 60, 600 (default) or 3600, `screens` among the ones allowed (`[]` = all of them) → `{ ok, delivered }`. `400 bad_screens`, `text_required`, `text_too_long`, `bad_duration`; 10 messages per person every 10 minutes. At most 3 of a person's messages are active at once (a new one retires their oldest); a message only ever retires the same person's messages, so `409 announcements_full` when the household has 50 active announcements and none is theirs |
| POST | `/api/member/privacy` | `{ mode: "on" \| "off" }` | every screen, until turned off → `{ ok, privacy: { on, total } }` |
| POST | `/api/member/night` | `{ mode: "on" \| "off" \| "auto", screens? }` | the `night` display command for `screens` (ids from `nightScreens` of the state; `[]` or missing = every screen the person may switch) → `{ ok, delivered }`. `400 bad_mode`, `bad_screens` (a screen the person may not switch) |
| POST | `/api/member/todo` | `{ text, list? }` | a typed to-do on the original list → `{ ok, id }`. With `list` (an id from `todoLists` of the state: the Home Assistant lists that take new tasks, only for a person who also has `lists`) it goes to that list → `{ ok }`. `404 not_found`, `409 todo_full`, `502 list_unavailable` when Home Assistant does not take it. The page's lists use `/api/member/lists` ([Lists](#lists)), with the permission `lists` |
| POST | `/api/member/event` | `{ title, date, allDay, startTime?, endTime?, repeat?, memberId?, calendar? }` | a one day event (no end time: an hour); the date within 31 days back and two years ahead → `{ ok, id }`. `calendar` is an id of `calendars` in the state (absent = `local`, Marco's own calendar), `memberId` whose it is, `repeat` as in [Changing events](#changing-events). `400 bad_date`, `bad_time`, `bad_repeat`; `403 not_allowed` (a calendar Marco may not write), `no_permission`; `409 calendar_off`, `events_full`, `reconnect`; `502 offline` |
| POST | `/api/member/import/read`, `/api/member/import/save` | | events from a photo, a PDF or a text, with the events permission: see [Events from a document](#events-from-a-document). `MemberState.reader` says who reads it and whether it leaves the house |
| POST | `/api/member/goal` | `{ rewardId \| null }` | a person linked to a kid (`stars` in the state, #53): the reward they save for → `{ ok, state }` |
| POST | `/api/member/ask` | `{ rewardId }` | ask a grown-up for a reward (as `/api/family/ask`, `via: "member"`, the person's name kept) → `{ ok, state }` |
| POST | `/api/member/unask` | `{ id }` | take back one of their own requests (never an approval) → `{ ok, state }`. `404 not_found` |
| POST | `/api/member/money/ask` | `{ stars }` | ask to turn stars into pocket money (#82), for this person's own kid; one request at a time, a new one replaces it → `{ ok, state }`. `403 money_off` or `exchange_off` |
| POST | `/api/member/money/unask` | `{ id }` | take that request back (never an approval) → `{ ok, state }` |
| POST | `/api/member/forget` | | this phone signs out (its token stops working) → `{ ok }` |

A permission the person does not have now answers `403 not_allowed`, whatever the request. No token:
`401 token_required`; a wrong or revoked one: `403 invalid_token`. Wrong links and tokens are limited to 20 per
10 minutes per address and 200 overall, wrong codes to 10 per address and 50 overall (`429 rate_limited`,
`Retry-After`; the overall limits leave out clients on the local network); a locked address gets `429` before anything is looked up. A valid link or token gets through even when the overall limit is reached (only misses count against it and are refused past it); a code does not. Behind a reverse proxy or tunnel, set `TRUST_PROXY`, or every remote phone shares the proxy's per-address limit. With a valid token: 120 requests a minute per
phone and 20 actions a minute per person. A member token is never an admin credential: `/api/admin/*` answers `401`.
Events are saved like any config change (the revision goes up, displays get `config`), with the reason `family`; to-dos
go to the own lists ([Lists](#lists)).

Activity log types: `family.access` (`action`: `created`, `updated`, `link`, `device_revoked`, `deleted`),
`family.device` (a phone got in, `via` link or code), `family.code`, `family.access_rejected` (throttled),
`family.message`, `family.privacy`, `family.night` (`screens`: the names of the screens it went to, missing for every
screen), `family.todo`, `family.event`; `calendar.import` (a document was read: `with`, and `found` or `error`, never what
it said). The phone's entries have the actor
`family:<name>`. Tokens and links are never logged.

## Privacy mode

Per screen, for when you have guests. The rules live in `server/core/privacy.js` (shared with Marco Cloud).

**What changes while a screen is private.** Each calendar has `privacy`: `"busy"` (default), `"hide"` or `"keep"`
(`calendar.sources[].privacy`; `localEvents.privacy` defaults to `"busy"`, `birthdays.privacy` and calendars of kind
`holidays` or `birthdays` default to `"keep"`).

- `busy`: the event keeps its id, start, end, all-day flag, kind and the calendar's colour; the title becomes "Busy"
  in the screen's language (Busy / Ocupado / Ocupado); location, description, emoji and age are removed. A rental
  checkout marker keeps its 🚪. A Google Contacts birthday takes its calendar's kind (it is busy time like the rest).
- `hide`: the event is left out.
- `keep`: unchanged.
- Countdowns: manual ones stay; those from events or birthdays stay only when their calendar is `keep`.
- Weather, news, announcements, scheduled messages, the to-do list and the message of the day do not change.
- `screens[].privacy.hidePhotos`: the background and the photo frame use stock photos only (gallery file names are
  not sent). `screens[].privacy.showLock` (default on): a small lock in the corner of the display.

All of this happens on the server, in `/api/events`, `/api/countdowns`, `/api/display/config` and `/api/photos`,
whatever the credential (the admin preview is a display too). The admin's own pages (Home, Countdowns, Filters
preview) keep showing real data.

**State.** Per screen `{ on, until, by, at }` in `data/privacy.json` (`until` = ISO time or `null` for "until turned
off"; `by` = `admin` or `hook`). It survives restarts; a period that has ended is ignored and pruned.

**Schedule.** `screens[].privacy.schedule`: up to 10 rules `{ id, enabled, days, from, to }` (`days`: 0 = Sunday,
`[]` = every day; `to < from` crosses midnight and belongs to the day it starts). Back-to-back or overlapping rules
count as one window.

**Who wins.**

1. A manual **on** (admin or webhook) lasts until its `until` (or until turned off), whatever the schedule says.
   When it would end inside a schedule window, it goes on until that window ends.
2. A manual **off** during a schedule window lasts until that window ends (the next schedule boundary), then the
   schedule takes over again. Outside a window it only clears the manual state.
3. Otherwise the screen is private while one of its rules is running (`by: "schedule"`).

**Reaching the displays.** Every change sends the `privacy` event (SSE and poll channel) to that screen's displays.
The server also keeps a timer for the next change (a period that ends, a rule that starts or ends) and sends the event
then. `privacy.next` in the display config tells the display when to ask again on its own, in case it missed the
event.

### Home Assistant

**Personalizado cards.** The server keeps a live copy of only the entities that saved Personalizado screens show
(and the weather entities): one WebSocket connection with `subscribe_entities` for exactly that list, never
`get_states` or every state change of the house. It reconnects with a backoff from 5 to 60 s; after 3 failures, with
a Home Assistant older than 2022.4, or on a Node version without a global `WebSocket`, it asks for those entities over
REST every 15 s. Every call to Home Assistant refuses redirects (a Home Assistant behind a redirect needs its final
URL), and the stored token is only ever sent to the saved URL: *Probar conexión* with another URL needs that URL's
token too (`{ ok: false, error: "new_url_needs_token" }`). The token is tied to the URL it was saved for
(`PUT /api/admin/homeassistant/token` takes `{ token, url? }`): when the saved URL changes, in the admin or through
an imported file, the old token is not used until it is saved again for the new URL (*Probar conexión* answers
`{ ok: false, error: "token_other_url" }`). Admin routes (session): `GET
/api/admin/homeassistant/entities?domain=light,switch` (name, state, unit, domain, device_class, area, icon and the
attributes the builder uses; areas need a token of a Home Assistant administrator, otherwise `area` is `null`),
`GET /api/admin/homeassistant/status` (`{ state: "connected" | "polling" | "error" | "off", reason?, lastEventAt,
count, watched }`), `POST /api/admin/homeassistant/slim` (`{ entities }`, up to 80: slim states for items the builder
has not saved yet), `GET /api/admin/homeassistant/history?entity=&period=` and `POST /api/admin/homeassistant/action`
(`{ entity, kind, control, value?, props? }`: the editor's *Probar* button, with the same allowlist and clamping as a
screen; the screen's touch switch does not apply, the owner is the one pressing).

**Controls on a touch screen.** A Personalizado screen may let people use the Home Assistant cards by touching it
(*Permitir tocar en la pantalla*, off by default; each card can then be left out). `POST /api/display/ha/action`
checks, in this order, and answers the first refusal:

| Check | Error |
|---|---|
| The body is JSON | `415 json_required` |
| `Sec-Fetch-Site` (when sent) is `same-origin` and `Origin` (when sent) is this server | `403 cross_origin` |
| `item`, `slot`, `control` present | `400 bad_request` |
| The item is on the requesting screen (any screen of its carousel), with that slot and a kind with controls, and no condition hides it now | `404 not_found` |
| The display uses its private link key or a paired device: never open access without a credential, never an admin session | `403 untrusted` |
| The screen is not private right now | `403 private` |
| The screen allows touch | `403 touch_off` |
| The item (and a room's row) may be touched, and the control is one the card offers for that entity now | `403 not_allowed` |
| The value is valid; numbers are clamped (brightness 1 to 100, colour temperature within the light's range, setpoints within the climate's range on its step with low below high, 0 to 100 for fans, covers and valves, 0 to 1 for volume, a number entity within its `min` and `max` on its `step`) and modes and options must be ones the entity has | `400 out_of_range` |
| At most 20 actions per 10 s per screen and 5 per second per credential | `429 rate` |
| A card that needs two taps sends the second one (or a press and hold) with `confirm: true` | `409 confirm_needed` |
| Home Assistant answers | `503 ha_down`, `502 ha_error` |

Only these services are ever called: `toggle`, `turn_on`, `turn_off` (light, switch, input_boolean, fan), brightness
and colour temperature (`light.turn_on`), `fan.set_percentage`, `climate.set_temperature`, `set_hvac_mode`,
`set_fan_mode`, `cover.open_cover`, `close_cover`, `stop_cover`, `set_cover_position`, `media_player.media_play_pause`,
`media_next_track`, `media_previous_track`, `volume_set`, `scene.turn_on`, `script.turn_on`, `button.press`,
`valve.open_valve`, `close_valve`, `stop_valve`, `set_valve_position`, `select.select_option` and
`input_select.select_option` (an option the entity has), `number.set_value` and `input_number.set_value`, and
`vacuum.start`, `pause` and `return_to_base`, on the entity the card was given. Locks, alarms, gas valves (device
class `gas`, or the word "gas" in the entity id, its name or the card's name, since many integrations set no
device class), garage doors and gates are only shown, and so are updates. A switch, script, button or cover whose device class, id or name
looks like a door, a gate or a lock (in any of the languages of the admin), and a valve of device class `water` (the house's
water), needs the owner's tick in the editor before it can be used at all, and then always two taps; its log entries
say so. That check is a
speed bump: the safest thing is not to put such entities on a screen anyone can touch. Each action is logged as
`ha.action` (throttled), never with the token.

**Entidad rows.** An Entidad card (`ha.tile`) can have a row under it, chosen per card (`props.features`, at most
three) or, when not chosen, worked out on the server from the entity's attributes: brightness and colour temperature
for a light, up, stop and down and the position for a cover, open and close for a valve, −/+ (on the entity's step)
and the modes for a climate, the options of a select, a slider or −/+ for a number, start, pause and back to the dock
for a vacuum, the versions of an update, a bar for a percentage sensor. Each state the display gets lists them
(`f`); the controls they open are in `c` as for every card.

**Second sensor.** An Entidad card can show a second value after the first (`props.entity2`, `""` = none): a
sensor, a binary sensor, or the state of a lock, a cover, an alarm, a person or a tracker (`TILE_SECOND_DOMAINS`), read
only. Its alias is the one after the card's entity
(`${itemId}:1`) and is never a touch control. The state line reads `74 °F / 46.3 %`; on a card more than one row high
that has no room for it on one line, it breaks at the slash. An Indicador card takes one too (#28): `80 % / 320 km`, the second
value after the number in the unit's size (left out on a narrow line that has no room for it).

**Icons.** The Entidad, Sensor and Indicador cards and each row of a Habitación (`rows[].icon`) take `props.icon`: `""`
(automatic, by domain and device class) or one of `HA_ICONS` (battery, fuel, car, gauge, plug, bolt, bulb, thermo,
drop, sun, fan, climate, home, door, window, shutter, lock, shield, person, motion, bell, wifi, valve, vacuum, play,
music, scene, list, slider, stats, update, dot). Anything else is stored as `""`. A battery icon shows the level of a
sensor in % (device class `battery` or unit `%`), or nearly empty for a low-battery binary sensor, and turns red at
20 % or under; a battery sensor's state is shown in whole percents. A state with no decimals set on the card shows
the decimals Home Assistant sends, at most one.

**Estadística.** `GET /api/display/ha/statistic/:item` answers `{ stat, period, value, unit }`: the change, mean,
minimum or maximum of a sensor today, this week or this month, from Home Assistant's long-term statistics
(`recorder/statistic_during_period`, over the mirror's WebSocket connection). Kept 5 minutes and shared by every
screen; a failure is kept 15 s. The editor's preview uses `GET /api/admin/homeassistant/statistic?entity=&stat=&period=`.

**Mostrar solo si.** Any Personalizado item can have a condition (`item.when`): a Home Assistant entity's state or a
Valor key is equal to, not equal to, above or below a value. The server mirrors the entities those conditions read and
works the conditions out itself: the display config only says which feed decides (`when: { src: "ha" | "value" }`),
never the entity, the key or the value, and the `ha` and `values` snapshots and events of a screen with conditions
carry `hide`, the ids of the items hidden now. A hidden item gets no states and no values, its history, statistic and
camera routes answer `404 hidden` and its controls `404 not_found`. A private screen hides every item with a
condition. A new reading of a condition's entity or key is sent to the screens only when it shows or hides an item,
so a display never learns when something it does not show changes. Valor conditions work on Marco Cloud too.

**Horario.** Any Personalizado item can also have a visibility schedule (`item.schedule`, up to 6 windows with the
shape of privacy schedule rules: `{ id, enabled, days, from, to }`, days 0 = Sunday, `[]` = every day, `to < from`
crosses midnight). Outside its windows the item is left out of `GET /api/display/config` altogether (it keeps its
cells) and gets no states, values or data; a paused window does not count and no enabled window means always. The
canvas block carries `next`, the ISO time a window of one of its items starts or ends next, and the display asks for
its config again a few seconds after it. The schedule itself never reaches a display.

**Sizes.** A Personalizado item on the main grid (24×16 cells on a landscape screen, 16×24 on a portrait one;
`CANVAS_GRID`, `gridDims(orientation)`) has a position `{ zone: "main", x, y, size }` where `size` is a named size
(`xs`, `s`, `m`, `w`, `t`, `l`, `xl`, `band`, `full`, `row`, `sq`; `sizeCells(size, orientation)` gives their cells,
`CANVAS_SIZES` holds them in cells of the old 12×8 grid, half as many each way). It may also carry its own `w` and `h`,
whole cells from 1 to 24: then the box is `w`×`h` and `size` is the named size it is drawn like (the largest of its
kind's sizes that fits in the box). Each kind has a range (`cellRange(kind, orientation)`): from its smallest box
(`CANVAS_KINDS[kind].fine`, else twice the first two numbers of `CANVAS_KINDS[kind].cells`, which are written in old
cells) to twice its largest, widened to hold its named sizes; on a portrait screen at most 16 wide, and a kind that may
take the whole height takes all 24 rows. A box smaller than twice the kind's old smallest (`fullLookMin(kind,
orientation)`) is drawn in a compact look. Saving clamps a box to its kind's range (a warning); a box narrower or lower than the kind's `fine` smallest is allowed
only when it holds one of the kind's named sizes (`boxAllowed`). A box saved smaller than its kind's smallest grows
to it where there is room (in place or at the nearest free spot, a warning) and stays as it was when there is none.
Saving also stores a box that is
exactly a named size as the name alone, and refuses `w` without `h` or a value that is not a whole cell (an error; the
named size is used). The portrait view drawn from the landscape one keeps a box of its own (at most 16 wide) before it
tries the named sizes. The display config carries `w` and `h` as they are; sidebar items keep their `span` (2, 3, 4 or
`fill`). Cards never share cells, except over a photo card: a photo is always drawn behind the other cards (#36,
#41, `isBehind(item)`). On the main grid it takes no cells, so saving never moves the cards placed over it, and the
display draws it under them (`.cv-item.is-behind`). The old switch `props.behind` ("Detrás de las otras tarjetas") is
accepted with any value and dropped; a screen saved with it off keeps every card where it was. A card that saving has
to move looks for free cells with no photo under them first, then over a photo. The portrait view drawn from the
landscape one keeps a photo that has cards over it on landscape where it was (inside the grid, taking no cells) and
places the other cards as if it were not there; a photo with no card over it is placed among the cards like any other.
That includes a photo saved with the old `props.behind: true` and no card over it, which used to stay where it was, so
the portrait view of such a screen can change.
In the sidebar the first photo of the stack by `order` (`sideBackdropId(list)`) fills the whole bar behind its cards
(`.cv-item.is-backdrop`): it takes no place in the stack (its `span` is kept but not used) and still counts towards the
sidebar's 8 items; another photo in the sidebar is moved to the main area with a warning (a display drawing a screen stored before
that leaves it out until the screen is saved again). While a photo card fills the
sidebar, the bar's own fill is not drawn (the display's `#app` gets `cv-fill-card` instead of `cv-fill-<fill>`, and
the cards in it keep the page's surface, as with fill `photo`); `sidebar.fill` itself is never changed and shows again
once the card leaves the sidebar. Any photo card also has `props.intervalSec` (10 to 86400, default 60: how often it
changes, the steps of the screen's background up to a day), `props.dim` (0 to 0.6, default 0: a shade over the photo,
"Oscurecer foto") and `props.edge` (default `false`, "Hasta el borde de la pantalla", `isEdge(item)`): on the main grid
it gets square corners and, on each side its box touches the grid's edge, covers the grid's padding up to the screen's
edge (`.cv-item.is-edge`, `data-edge` of `l`, `t`, `r`, `b`); in the sidebar it fills the bar out to its edges with
square corners (without it, it sits inside the bar's gaps). Where such a photo reaches the screen's edge on one side of
an axis only, every card fully on its cells that touches its other (inner) side gets the grid's padding on that side
too (`photoInsets(entries, orientation)`, `data-inset` of `l`, `t`, `r`, `b`), so cards across the photo's columns sit
centred on it. The sidebar's own photo (`sidebar.fill: "photo"`) may have `sidebar.intervalSec` (10 to 86400) and
`sidebar.dim` (0 to 0.6): how often it changes and how much it is darkened. Both are optional and written only when
set; without them it changes with the screen's `background.intervalSec` and is darkened by `canvas.dim`, as before. The
photos of the card and of the sidebar come from the screen's background source (`/api/photos?screen=`) unless they have
photos of their own (#41): `props.photoSource` of a photo card and `sidebar.photoSource`, each
`{ mode: "screen"|"own", source: "stock"|"gallery"|"mixed"|"immich"|"folder", stockTopic, order: "random"|"newest"|"name",
immich: { albumIds, favoritesOnly }, folders: [{ id, sub }], clips, rules, weatherFx: "off"|"simple"|"rich" }` with the same checks as `background`
(`server/core/photoSource.js`; Marco Cloud refuses Immich there too). Stored only when set: no block, or `mode:
"screen"`, is the screen's photos, the look it always had. With `mode: "own"` the display asks `/api/photos?for=<card
id>` (or `for=sidebar`); the sidebar's photo is then the screen's slideshow with these settings and its weather effect,
and a card draws its own light weather layer (rain and snow; with `rich` also fog and sun, no drops on the glass) over
that card only, never with `canvas.perf: "low"`, `?lite=1` or reduced motion. In the display config a block has no
`rules`: `special` (it has some) and `rulesSig` (a hash of them) instead. A screen takes up to 48 cards (a Rotativa's cards count, the cards of its groups too) and 80 Home Assistant entities (`CANVAS_LIMITS`; each
kind's own cap comes on top).

**Grid and density.** Every canvas is on the 24×16 grid, and a saved one carries `grid: "fine"`. `grid` is deprecated:
it is accepted on input for older clients and never changes the grid, but a canvas without it, or with `"normal"` (or
any other value), is read as one saved before 0.17 on the old grid of 12×8 cells (8×12 portrait). Such a canvas is
converted when it is read, by the validation (`sanitizeCanvas`, so every save, the config import and the screen file
import), by the display projection (`projectCanvas`) and by `upgradeCanvasGrid(canvas)`: every `x`, `y`, `w` and `h`
of the main grid is doubled, in both orientations (a portrait arranged by hand too), sidebar spans and everything else
stay, so the screen looks exactly the same; it is saved with `grid: "fine"` from then on, and converting again changes
nothing. A self-hosted server also rewrites its config file converted once at start, after a backup of the file as it
was (`config-<time>-r<revision>-save.json`). `canvasLimits(grid)`, `CANVAS_LIMITS_FINE` and `canvasGrid(canvas)` are
kept for older code and answer the one grid. `density: "compact"` (written only when chosen) draws the cards with
tighter gaps, less padding and smaller titles. The display config carries both.

**Rotativa.** The kind `rotator` (category *Contenido*, every edition, at most 4 per screen) is one slot that shows its
cards one after another: `{ cards: [{ id, kind, props }], everySec, dots, transition }`. `cards` holds 2 to 6 cards (at most 6;
the editor keeps at least 2), each a kind of its own validated by that kind (`rotatorKindOk`: never another `rotator`,
`spacer`, `heading` or a navigation card; a kind the server does not allow is refused, so on Marco Cloud no Home
Assistant card); each card has an id like an item's, unique on the screen. `everySec` is 5 to 120 (default 10), `dots`
a boolean (default true), `transition` how it goes to the next card (#21): `"fade"` (the default), `"slide"` (the new
card slides in from the right) or `"none"` (a cut). The cards count towards the cards of a screen (48) and towards each kind's own
cap, their entities towards the screen's (80), and the box of a Rotativa is kept within what its cards allow
(`kindFor(item)`): at least the largest of their smallest boxes (the weather strips need 4×2, so the default
Rotativa of the two forecasts fits four cells wide) (so each card fits, in its compact look when the box is
small), at most the largest any of them takes; a new one starts at its first card's default size. A Rotativa's cards share its hiding, schedule and condition: every feed walks them like items
(`canvasCards(items)`), so a card inside gets its Home Assistant states under aliases of its own id (`<cardId>:<n>`),
its values, its data, its widget and its calendars, and gets nothing while its Rotativa is hidden. They are never touch
controls (a control on one answers `not_found`). A camera inside can be live (#85): the screen's cap of one live camera
counts the cards of its Rotativas, groups and small Rotativas in the order of `items`, and the ones past it are saved with
`mode: "snapshot"`; the display opens the live picture only while that card is on show. In the display config each card is
projected like an item (`{ id, kind, props, v, disabled? }`, entity ids replaced by aliases, `privacy` placeholders
on a private screen). A card can also have a condition of its own (`when`, the shape of an item's *Mostrar solo si*,
#19): while it does not hold the Rotativa skips that card, as it skips an empty one, at once when the state changes;
with one card left it stays on it with no dots, and with none it is hidden like an empty card. Its entity counts
towards the screen's 80 and is followed like an item's (`conditionEntities`), `conditionHidden` lists the card's id,
and in the display config the card carries `when: { src }` like an item. An export empties its entity, and an import
where Home Assistant is not offered drops it (counted in `conditions`). `hold: true` (#85, *Mostrar al momento y
mantener mientras se cumpla*; absent: off) on a card or a group with a `when`, or on a Cámara card with a `showWhen`
(`rotatorHoldOk`; dropped on save without either): the Rotativa goes to it as soon as its condition turns on and stays
while it holds, then the turns go on. Several that hold at once take turns among themselves, every `everySec`, also with
`swipeOnly`. A swipe or a tap on a dot goes elsewhere for the touch idle time. In a small Rotativa it works inside that
one only. The display gets `hold` on the card, except on a placeholder or while the condition has nothing chosen.

**Groups inside a Rotativa.** A card of `cards` can also be a group (#19), so a Rotativa swaps a space for another (a
camera while someone moves, three entity cards while all is clear): `{ id, kind: "group", props: { dir, cards: [{ id,
kind, props }] }, when? }`. `dir` is `"rows"` (default: stacked, each card the whole width and an equal share of the
height) or `"cols"` (side by side, each an equal share of the width). A group holds 2 to 4 cards (`GROUP_MIN`,
`GROUP_MAX`; fewer or more is an error, the first 4 are kept), each a kind a Rotativa takes, validated by its kind;
another group inside is refused, and so is a `when` on one of its cards: only the group has a condition, and the
Rotativa shows or skips the group as a whole. A group counts as one of the Rotativa's 6 cards; it is no card of the
screen itself, but each of its cards is (the 48 cards, each kind's own cap and the 80 entities count them; a group
that does not fit goes whole). The group and each of its cards get ids unique on the screen. A group left with one
card (a saved widget deleted since, a kind an import leaves out) becomes that card with the group's condition, and
with none it goes. The Rotativa's box holds every group (`kindFor`): in rows the widest of its cards' smallest widths
by the sum of their smallest heights, which on the fine grid may shrink to two thirds of it but never below the
tallest card (#25: three one-row cards fit in two rows), in columns the widest sum of their smallest widths by the
tallest smallest height (a camera and three entity cards in rows: 3×2 at least; in columns: 6×2). A *Grupo* on its
own (#25) is a Rotativa whose only card is a group: the editor's palette adds it, its inspector shows only the
group's options, and it never turns (one slide, no dots). `canvasCards(items)` lists the cards of a group in its place, each with `group` (the group's
id) and the group's condition as `own`, so the feeds treat them like any card of a Rotativa (aliases under their own
ids, values, data, never touch controls, `conditionHidden` names each of them while the group's condition does not
hold); `rotatorLeaves(cards)` lists the cards a Rotativa shows. In the display config a group comes as `{ id, kind:
"group", props: { dir, cards }, when?: { src }, v }` with its cards projected like the others (`{ id, kind, props, v,
disabled? }`, no entity ids). An export empties the entities of its cards and of its condition; an import gives new
ids and leaves out the cards of kinds the server does not offer (and a Home Assistant condition where Home Assistant
is not offered).

**A Rotativa inside a group.** A card of a group can itself be a small Rotativa (#19): `{ id, kind: "rotator", props:
{ cards: [{ id, kind, props, when? }], everySec, dots } }` (`isNestedRotator`). It shows its cards one after another
in the group's share of the box, with its own `everySec` (5 to 120, default 10) and `dots` (default true), and skips a
card that is empty or whose own `when` does not hold, like a Rotativa. The depth stops there: Rotativa > group >
Rotativa > cards. Its cards are kinds a Rotativa takes; a group or another `rotator` inside it is an error (left out),
and so is a `rotator` straight in a Rotativa's `cards` (outside a group) and a `when` on the small Rotativa itself
(the group has the condition). It holds up to 6 cards (`ROTATOR_MAX`); one is fine (it shows that one), with none it
goes. It is no card of the screen and does not count towards the Rotativas' cap of 8, but each of its cards does (the
48 cards, each kind's own cap, the 80 entities, its cards' conditions too). It and each of its cards get ids unique
on the screen. A group left with only a small Rotativa becomes its first card, with the group's condition. Its share
of the group needs the largest of its cards' smallest boxes (`kindFor`). `canvasCards(items)` lists its cards in its
place, each with `group`, `nest` (the small Rotativa's id), the group's condition as `own` and its own condition as
`inner` (`conditionHidden` names a card while either does not hold); `rotatorLeaves(cards)` and `rotatorNodes(cards)`
(everything with an id) walk it. In the display config it comes as `{ id, kind: "rotator", props: { cards, everySec,
dots }, v }`, its cards projected like a Rotativa's (`when?: { src }`). Export and import keep it like a group's cards.

**Navigation (touch screens).** Three kinds in the palette category *Navegación* (`cat: "nav"`, every edition):
`nav.button` (*Ir a pantalla*: `{ target, label, icon, show, returnMin }`), `nav.pause` (*Pausar carrusel*: `{ label,
icon, show, returnMin }`) and `nav.progress` (`{ style: "dots" | "bar", name, time }`). `target` is a screen id,
`"home"` (the screen or carousel the device is bound to) or `""` (not chosen; a deleted screen's id becomes `""` on
save); `icon` is an emoji or a built-in icon `i:<name>` (`NAV_ICONS`: home, back, prev, next, grid, pause, play, star,
photo, calendar); `show` is `both`, `icon` or `text`; `returnMin` (0 to 120, default 5, 0 = never) is how long the device
waits without a touch before it goes back to its own screen or carousel. The canvas has `swipe` (boolean, default
`false`): with touch on, a sideways swipe goes to the carousel's next or previous screen (the carousel's own `swipe`
does the same on every layout, see [Carousels](#carousels); either one turns it on). In `GET /api/display/config`
the canvas block has `taps` (`touch` on, the screen not private, and a trusted display: a link key, a paired device,
an admin session, or open mode from the local network) and `swipe` (`swipe` while `taps`); a `nav.button` carries
`targetName`. The buttons are drawn only while `taps` is on. Everything a tap does happens on the device: a screen of
its carousel becomes the step on screen with its full time (the carousel goes on from there), any other screen is
fetched with `?screen=<id>` like a carousel step and stays, and the pause stops the rotation; the device keeps only
`{ mode, screenId, returnMin, until }` in its own storage, and nothing is written to the server. A key or device may
read the screens the *Ir a pantalla* cards of its own screens lead to, and the screens those lead to
(`core/carousels.js reachableScreens`), and their photos; nothing else.

**One screen as a file.** The editor's *Exportar esta pantalla* writes `{ format: "marco-screen", version: 1, canvas,
picks, theme?, glass? }` with no calendar ids, family member ids, Home Assistant entity ids, saved widget ids or screen
ids of *Ir a pantalla*, no address of a *Trayectos* card's routes, no chosen photos, folders, albums, special
backgrounds or videos and no place of a weather card (they are emptied and `picks` lists, per item id or `sidebar`,
what was lost: `calendars`, `people`, `entities`, `widget`, `screen`, `routes`, `wifi`, `note`, `photos`, `videos`,
`place`). Valor keys, coins, teams and symbols stay. Importing it (`canvasCore.readCanvasFile`, in the editor) empties those
references again, gives every item a new id, leaves out the kinds this server does not offer (and, on Marco Cloud,
Home Assistant conditions), and validates the result like a save; nothing is stored until the editor is saved.

**Cameras.** A Cámara card shows a picture of a Home Assistant camera, new every 2 to 60 s (every 10 s at the
fastest in lite mode or on a slow device), and nothing while the page is hidden. After 3 pictures in a row that did
not come it says *Sin señal*. One live camera (*En directo*) per screen, inside a Rotativa or not, never in the editor's
preview. *En directo*
is WebRTC when Home Assistant has it for the camera (2024.11 or later: go2rtc, built in, serves most cameras with a
stream): Marco passes on only the setup, over `/api/display/ha/camera/<itemId>/webrtc/*` and the `webrtc` event, and the
video goes straight from Home Assistant to the display, so the display has to reach Home Assistant (port 8555 for its
go2rtc) and learns its address on the network from the ICE candidates. It plays without sound, also in lite mode and on
a slow device, after a first still picture. Without WebRTC, without an event stream (`MARCO_LIVE=poll`), or when no video
comes within 20 s, the card shows the server's own live picture and tries WebRTC again after half an hour.
That one streams the camera through Home Assistant's `/api/camera_proxy_stream`: smooth
for cameras that send MJPEG, about 2 pictures a second for most others (RTSP cameras such as Reolink, Tapo or UniFi).
Never in lite mode or on a slow device (they use pictures instead).
The server opens one stream per camera whatever the number of screens showing it, at most 4 cameras and 8
viewers in all, reads every part, drops anything that is not a JPEG, PNG, WebP or GIF, ends the stream on a part over
2 MB, and sends the pictures on with its own boundary, at most 10 a second (the newest one; a camera that sends
60 a second would otherwise cost a screen megabytes a second to download and read). The stream to Home Assistant closes when the last viewer
leaves. `showWhen` (a binary sensor) shows the card only while that sensor is on, for example a motion sensor.
*Cámaras solo en la red de casa* (on by default, `homeassistant.cameraLanOnly: false` turns it off) answers camera
pictures (those of the doorbell and motion alerts and the cover art of Multimedia cards too) only to displays connected straight to the home network: a request from outside or through a reverse proxy
gets `403 lan_only`, so a display link opened through `PUBLIC_URL` or a tunnel does not show the inside of the house.
So does one that comes from the container's gateway, which is what a screen on the same computer as Marco in Docker, and
every screen with Docker Desktop or rootless Docker, looks like. `outside` in `GET /api/admin/displays` says it for each
display: `"setting"` (turn the switch off if it is at home), `"open"` (from outside in open mode: never) or `null`.
The editor's preview gets its pictures from `GET /api/admin/homeassistant/camera?entity=camera.x` (session).

**Webhooks.** Create a token in *API & webhooks*, then in `configuration.yaml`:

```yaml
rest_command:
  marco_privacy:
    url: "http://192.168.1.50:3000/api/hooks/privacy"   # the address of your Marco server
    method: POST
    headers:
      Authorization: "Bearer TOKEN"
    content_type: "application/json"
    payload: '{"mode": "{{ mode }}"{% if hours is defined %}, "hours": {{ hours }}{% endif %}}'

automation:
  - alias: "Marco: private mode while there are guests"
    triggers:
      - trigger: state
        entity_id: input_boolean.guests
    actions:
      - action: rest_command.marco_privacy
        data:
          mode: "{{ 'on' if trigger.to_state.state == 'on' else 'off' }}"
```

`hours: 3` in `data` turns it on for three hours. To show the state in Home Assistant:

```yaml
sensor:
  - platform: rest
    name: "Marco private mode"
    resource: "http://192.168.1.50:3000/api/hooks/privacy"
    headers:
      Authorization: "Bearer TOKEN"
    value_template: "{{ 'on' if value_json.screens | selectattr('active') | list | count > 0 else 'off' }}"
    scan_interval: 60
```

### Cameras

Marco's own cameras (#57), without Home Assistant: `config.cameras`, at most 12, edited on *Admin → Home Assistant → Cameras*.

| Field | Meaning |
|---|---|
| `id` | `cam_` and 1 to 40 letters, digits, `_` or `-` (made by the server for a new camera) |
| `name` | 1 to 60 characters |
| `type` | `"snapshot"` (a JPEG or PNG address the server fetches), `"mjpeg"` (an MJPEG stream the server proxies) or `"go2rtc"` (a go2rtc server) |
| `url` | `http` or `https`, no `user:password@` and no password in the query (`password`, `pwd`, `pass`, `token` and the like must be empty: `?user=&password=` is filled with the saved user name and password when the server fetches), never a cloud metadata address. For go2rtc, the server's address (`http://192.168.1.10:1984`) |
| `stream` | go2rtc only: the stream name in go2rtc's `streams:` (letters, digits, `_`, `-`, `.`, `:`, up to 64) |
| `refreshSec` | 2 to 60 (default 5): how often a still picture is taken while some screen shows it |

- A Cámara card (`ha.camera`) uses one with `props.camera: "cam_…"` instead of `props.entity`. The display config
  then carries `props.cam: { name, type, everySec, live }`, never the camera's address. A go2rtc card set to live
  asks `GET /api/display/camera/<itemId>/go2rtc` for `{ url, src }` right before it plays.
- Stills: one fetch per camera shared by every screen (and the doorbell) for the camera's refresh time, nothing
  fetched while no screen asks. MJPEG live: one connection per camera, at most 4 cameras and 8 viewers per server,
  closed when the last viewer leaves. go2rtc: stills from `<url>/api/frame.jpeg?src=<stream>`; live from the
  screen itself, MSE over `<url>/api/ws?src=<stream>`, else WebRTC (`POST <url>/api/webrtc?src=<stream>`), with the
  still picture under it until the video plays and again if it stops (or its picture stops moving for 6 s), and
  opened again after 10 minutes so the server's rules are asked again. A screen on `https` needs go2rtc on `https`,
  and go2rtc needs `api: origin: "*"` in `go2rtc.yaml` to accept the screen's page. A go2rtc with its own sign-in
  (credentials saved in Marco) gives stills only: the screen cannot send a password to it.
- RTSP cameras, UniFi Protect's RTSPS included, go through go2rtc (browsers cannot play RTSP). UniFi Protect:
  `rtspx://<nvr>:7441/<token>` in go2rtc.
- The server only fetches saved addresses, with an 8 s time limit, 4 MB per picture, JPEG or PNG checked by their first
  bytes (an SVG or a type that lies is refused), and redirects only to the same origin.
- User name and password (Basic, or Digest with MD5 or SHA-256) live in `secrets.cameras[id]` with the camera's origin
  and are sent only to that origin, only after the camera asks (`401`). Changing a camera's address drops them.
  They are in backups' secrets, never in a response and never in a display config.
- Cameras never show while a screen is private, and follow *Cameras only on the home network*
  (`homeassistant.cameraLanOnly`, on by default).
- `features.cameras` turns the page, the card's Marco cameras and the routes on; `features.camerasLan` allows MJPEG,
  go2rtc and private addresses. Without it (Marco Cloud) only `snapshot` cameras on public `https` addresses are taken
  (`cameraUrlError(url, { lan: false })` in `server/core/cameraCore.js`).

Admin routes (session, CSRF, JSON):

| Endpoint | Meaning |
|---|---|
| `GET /api/admin/cameras/credentials` | `{ [id]: { set, username, otherUrl } }`: which cameras have a user name and password saved (`otherUrl`: saved for an address the camera no longer has). Never a password |
| `PUT /api/admin/cameras/:id/credentials` | `{ username, password }` for a saved camera; both empty removes them. `404 { error: "not_saved" }`. Logged as `cameras.credentials` (no password) |
| `POST /api/admin/cameras/test` | `{ type, url, stream?, id?, username?, password? }` → `{ ok: true, type, bytes, width?, height? }` or `{ ok: false, error }` (`invalid_url`, `invalid_stream`, `timeout`, `auth`, `not_found`, `not_image`, `is_mjpeg`, `not_mjpeg`, `too_large`, `redirect`, `http_error`, `unreachable`). With `id` and no typed credentials, the saved ones are used when they belong to that address. 30 a minute (`429 { error: "rate" }`) |
| `GET /api/admin/cameras/:id/frame` | One picture of a saved camera, for the admin's previews |

### Doorbell camera

`POST /api/hooks/doorbell` puts the doorbell camera on the screens for a while, full screen or in a window. Omitted fields take the
values of *Admin → Alerts → Doorbell and motion* (`homeassistant.doorbell` in the config).

| Field | Meaning |
|---|---|
| `action` | `"ring"` (default) or `"dismiss"` |
| `seconds` | how long the picture stays, clamped to 10 to 300 (default: the setting, 60) |
| `screens` | slugs or ids. Ring: omitted = the screens of the setting (all by default). Dismiss: omitted = every ringing screen |
| `camera` | for this ring only (default: the setting): a `camera.*` entity, or one of Marco's own cameras (see [Cameras](#cameras)) by its id (`cam_…`, shown with a *Copy* button on *Admin → Home Assistant → Cameras*) or by its name (case and spaces at the ends do not matter; two cameras with that name: use the id). Anything else is `400`; for a camera Marco does not have, the message lists the ids and names that would work (`unknown camera. Use … : cam_x1 (Front door), …`), nothing else about them |
| `sound` | door chime on the screens (default: the setting, on; a motion alert: off unless `true`) |
| `kind` | `"ring"` (default, the doorbell) or `"motion"` (a motion alert, see below). On a dismiss: end only the alerts of that kind |
| `priority` | a whole number from 0 to 100 (default: `ring` 10, `motion` 5). A screen showing an alert of a higher priority keeps it |
| `label` | plain text, at most 40 characters (new lines become spaces), shown next to *Door* or *Motion* on the screens |
| `view` | `"full"` (the whole screen) or `"window"` (a window in a corner), for this alert only (default: the setting for its `kind`, full screen unless changed). Anything else is `400` |
| `corner` | with a window: `"tl"`, `"tr"`, `"bl"` or `"br"` (top or bottom, left or right; default: the setting, `"br"`) |

- A ring while the screen is already ringing keeps the same ring and moves its end to the later of the two times
  (it never gets shorter), and the screens chime again.
- **Motion alerts** (`"kind": "motion"`): the same overlay with a calmer look (its own icon and colour, no swinging
  bell), labelled *Motion* and the `label`, or the name of the Marco camera when there is no `label` (a Home Assistant
  camera shows no name). No chime unless `"sound": true`, and 20 seconds unless `seconds` says otherwise (the
  doorbell setting's time and sound are for rings). The camera and screens still default to the doorbell setting.
- **In a window** (`"view": "window"`, or the setting): the camera in its own shape, about a third of the width of a
  landscape screen and more of a portrait one, with the same label, time and bar. The page around it is not dimmed and still
  takes taps (one on the window itself does nothing); announcements and timers move out from under it. At night only the window lights up and the rest stays as
  dark as it was. A carousel waits for it as for a full screen alert. In the config: `homeassistant.doorbell.view:
  { ring?: "window", motion?: "window" }` and `corner`, each left out while it is the default. Screens get `view` and
  `corner` in the `doorbell` event only for a window.
- **Private mode**: a motion alert without `screens` leaves out the screens in private mode, and ends on one that turns private. One that names them, and any doorbell ring, shows there too.
- **Priority**: a screen that already shows an alert keeps it when the new request has a lower `priority`; the answer
  lists that screen in `skipped` (slugs) and leaves it out of `screens`. An equal or higher priority takes over the same
  overlay: its camera, kind, label, size and sound follow the new request and the end time moves to the later of the two.
  With the defaults a ring replaces a motion alert and a motion alert never replaces a ring. Nothing is queued: when
  the alert on screen ends, a skipped one does not come back.
- A server whose doorbell route does not handle motion alerts yet answers `400` with `not available on this server`
  for `kind`, `priority`, `label`, `view` and `corner`; one without windows (`features.doorbellWindow` off) for the last two.
- `{ ok, action: "ring", kind, delivered, screens: [slug], expiresAt, skipped? }`; `{ ok, action: "dismiss",
  delivered, screens }` lists the screens that were ringing. Each call is logged in *Activity* (`display.doorbell`,
  with `kind`, `priority` and `skipped` for a ring).
- The screens fetch `GET /api/display/doorbell/frame` 1 to 2 times a second while the ring lasts. Marco asks Home
  Assistant for `/api/camera_proxy/<camera>` with the stored token and hands the picture to the screen; displays that
  ask within 500 ms share one picture, so Home Assistant gets about two requests a second whatever the number of
  screens. Pictures are kept in memory only for those 500 ms and never written to disk. The token and the camera
  entity never reach a screen. Rings are kept in memory: after a server restart nothing rings.
- The overlay shows above night mode: a dimmed screen is fully lit while it rings full screen and goes back to night mode when the
  ring ends. A screen turned off by an HDMI schedule (`deploy/screen-schedule.sh`) stays off.
- The chime uses the screen's alert volume (*Alerts*). The kiosk (`deploy/kiosk.sh`) starts Chromium with
  `--autoplay-policy=no-user-gesture-required`, so it plays without a tap; other browsers may stay silent until
  someone has touched the page once.
- Without a camera (`camera: ""`) the screens show a bell and "Someone is at the door".
- With one of Marco's own cameras (`cam_…`) the frames come from that camera (see [Cameras](#cameras)), with no Home
  Assistant: one shared picture per camera, at the camera's own refresh (2 to 60 s). The doorbell setting can be a
  Marco camera too, also when Home Assistant is off (*Admin → Home Assistant → Cameras*).
- A Marco camera that moves (MJPEG or go2rtc) or a Home Assistant camera plays live on the screens that ring, for as
  long as they ring: the `doorbell` event then has `live: "mjpeg"`, `"go2rtc"` or `"ha"`, and `liveCam`, which tells
  one camera from another (a Marco camera's id; an opaque tag for a Home Assistant one, never its entity id). A Home
  Assistant camera plays over WebRTC as on a live Cámara card (`/api/display/doorbell/webrtc/*`, also with `?lite=1`);
  when it has none, or no video comes within 10 s, the screen reads `GET /api/display/doorbell/live` and later alerts
  with that camera do so at once (for 30 and 10 minutes). An MJPEG camera is read from
  `GET /api/display/doorbell/live` (Marco's multipart stream, as a live Cámara card gets it), a go2rtc camera from
  go2rtc itself with `{ url, src }` from `GET /api/display/doorbell/go2rtc`. The still frames stay as the picture until
  the video plays, and come back if it cannot play or stops (no picture for 5 s); live is tried again a little later
  while the ring lasts. Both routes answer only the screen that rings with that camera, and only while it rings: `404
  { error: "no_ring" }` otherwise, `404 { error: "not_live" }` for a camera that does not move, `403 { error: "lan_only" }` under *Cameras only on the home network*, `403 { error: "preview" }` for the
  admin's preview, `409 { error: "go2rtc_auth" }` for a go2rtc with its own sign-in, `503 { error: "busy" }` past the
  server's live limits. The MJPEG stream ends within 5 s of the ring (or the camera) changing, and the screen closes it
  when the ring ends.

**Servers with snapshots instead of a live camera** (`features.doorbell` on, `features.doorbellLive` off: Marco Cloud,
which cannot reach Home Assistant) take the picture with the ring. `POST /api/hooks/doorbell` then also accepts
`multipart/form-data` with an `image` file and the same fields as form fields (`screens` comma separated), or a raw
`image/jpeg`, `image/png` or `image/webp` body with the fields in the query (`?seconds=60&screens=hall`). The picture is
checked by its first bytes and may be 2 MB at most (`413`, `415` otherwise). Only the latest picture of the household is
kept, only while a screen rings and 10 minutes at most, and `GET /api/display/doorbell/frame` returns it to screens
that ring (`404 { code: "no_camera" }` when there is none, `refreshMs` is a few seconds). A picture sent without
`action` while the screens already ring replaces the one they show and makes the ring last longer, without a second
chime (with `action: "ring"` it rings again). A new ring without a picture never shows the picture of an earlier
one. `camera` is refused there. The admin shows the doorbell card on *Alerts → Doorbell and motion*, with a test that sends a sample
picture (`POST /api/admin/doorbell` takes the same multipart form).

Home Assistant example (`configuration.yaml`; replace `marco.local`, the token and the entity ids with your own):

```yaml
rest_command:
  marco_doorbell:
    url: "http://marco.local:3000/api/hooks/doorbell"
    method: POST
    headers:
      Authorization: "Bearer cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    content_type: "application/json"
    payload: '{"action":"{{ action | default(''ring'') }}","seconds":{{ seconds | default(60) }}}'

automation:
  - alias: "Doorbell on the Marco screens"
    trigger:
      - platform: state
        entity_id: binary_sensor.front_door_doorbell
        to: "on"
    action:
      - service: rest_command.marco_doorbell
        data:
          action: ring
          seconds: 90
    mode: single

  - alias: "Front door opened: take the camera off the screens"
    trigger:
      - platform: state
        entity_id: binary_sensor.front_door_contact
        to: "on"
    action:
      - service: rest_command.marco_doorbell
        data:
          action: dismiss
```

Motion alerts from a motion sensor (one `rest_command` per camera; the camera by its Marco name or a `camera.*`
entity). A motion alert never replaces a doorbell ring on screen, and a ring replaces a motion alert:

```yaml
rest_command:
  marco_motion:
    url: "http://marco.local:3000/api/hooks/doorbell"
    method: POST
    headers:
      Authorization: "Bearer cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    content_type: "application/json"
    payload: '{"kind":"motion","camera":"{{ camera }}","seconds":{{ seconds | default(20) }}}'

automation:
  - alias: "Garden motion on the Marco screens"
    trigger:
      - platform: state
        entity_id: binary_sensor.garden_motion
        to: "on"
    action:
      - service: rest_command.marco_motion
        data:
          camera: Garden
    mode: single
```

Two motion cameras, where the driveway should win over the garden: give the driveway a higher priority
(`"priority": 7` in its own `rest_command`); the garden (5) then does not replace it while it shows, and the doorbell
(10) still replaces both.

With curl:

```bash
TOKEN=cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"ring","seconds":60,"screens":["kitchen"],"camera":"camera.front_door"}' \
  http://marco.local:3000/api/hooks/doorbell
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"dismiss"}' http://marco.local:3000/api/hooks/doorbell
# a motion alert with one of Marco's cameras, then end only motion alerts
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"kind":"motion","camera":"Garden","label":"Back garden"}' http://marco.local:3000/api/hooks/doorbell
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"dismiss","kind":"motion"}' http://marco.local:3000/api/hooks/doorbell
```

