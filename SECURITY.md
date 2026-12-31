# Security policy

## Supported versions

Only the latest release receives security fixes.

## Reporting a vulnerability

Please **do not** open a public issue. Use GitHub's private vulnerability reporting
(*Security → Report a vulnerability* on the repository page) and include steps to reproduce and the affected version.
You should get an answer within a week.

## Installer and updates

- `install.sh` downloads release packages from GitHub over HTTPS and checks each one against the `.sha256` file
  published with it before unpacking it; Node.js builds are checked against nodejs.org's `SHASUMS256.txt`. An update
  that does not start within 45 s is rolled back to the previous version.
- **What that checksum proves:** that the package arrived whole and is the one of that release on GitHub. It does not
  prove who made the release, because the `.sha256` comes from the same place as the package: whoever could publish
  there (a stolen account or token) could replace both. The packages are not signed yet. The same goes for
  `install.sh.sha256` and `proxmox-lxc.sh.sha256`.
- Releases are built by GitHub Actions: the job that installs and runs the npm packages can only read the repository, and
  another one, which runs none of them, publishes its files. The actions and the Docker base image are named by commit
  and by digest.
- If you do not want to pipe a script into `bash`, download `install.sh` and `install.sh.sha256` from the release
  page, run `sha256sum -c install.sh.sha256`, read the script and run it (`--dry-run` shows every action first).
- The service runs as a normal user (yours, or a `marco` system user for a server-only install made as root), unless
  you pass `--user root` yourself.
- **Who the files belong to.** In a folder that only root can move or replace, such as `/opt/marco` (installs made as root
  or with `sudo bash`, Proxmox), the program is root's: the folder, `releases/`, `current` and `.env` (mode 640, for the
  service's group to read). The service user has `data/` and nothing else, so a server that somebody else controls can
  neither change the code it runs nor put a link where root is about to write. npm runs as the service user in a folder
  of its own, and what it leaves is copied from there into root's; while that lasts, a server already in other hands could
  still change those libraries, which run as that same user and never as root (`marco disable-2fa` runs as that user too, and
  the script refuses root).
- In a home folder (`~/marco`, installs made by a desktop user with `sudo`) everything is that user's, who could move the
  folder anyway. Root takes no step in it: when an update runs as root, it works there as that user. Two things are
  weaker than in `/opt/marco`: the server can change its own code, and systemd reads `.env` as root, so that user could
  make it a link to another `KEY=value` file and read its values. On a Raspberry Pi whose user has `sudo` without a
  password there is no such line to cross. For a server of its own, install as root.
- Installs made before 1.0 gave the whole folder to the service user. The first update to 1.0 is still done by the
  installer they had; the new server then asks for the folders to be put right within minutes (the same version is
  installed again as root's and what the service user could change before is deleted), and so does the next
  `marco update`, also when there is nothing newer.
- A git checkout set up with `deploy/install.sh` belongs to its user, installer included: there `sudo marco update` runs
  what that user's folder says.
- The kiosk's `kiosk.env` has mode 600, the installer never prints a private link in full, and Chromium is started with a
  private file that leads to the screen, so the link and the kiosk key are not in the list of processes.
- Updates started from the admin (release installs): the server only creates `<data>/update/request`. A systemd path
  unit written by the installer (`marco-update.path`) starts `marco-update.service`, which runs
  `marco update --requested` as root. It uses nothing of the request except that it exists, reads, writes and deletes in
  the data folder as the service user (so a link planted there cannot lead root to another file) and
  always installs the latest release, checksum checked. The files that run as root (the `marco` command, the stored
  installer, the systemd units) come from the verified package or the installer itself, never from the install
  folder.
- The daily update check is a single `GET` to the GitHub API with no identifier; `MARCO_UPDATE_CHECK=0` turns it off.

## Deployment model (what is and is not protected)

Marco was designed for a **home network (LAN)**. Since 0.3 the displays are **private by default**, so it can also be
used on shared networks or behind an HTTPS reverse proxy on the Internet:

- **Display access** (`config.security.displayAccess`, *Admin → Security → Display access*):
  - `private` (default for new installs): the display API (`/api/display/*` incl. the heartbeat, `/api/events`,
    `/api/weather`, `/api/news`, `/api/photos`, `/api/countdowns`, `/api/stream`) and `/media/*` answer only to a
    request carrying the screen's **display key** (private link `/d/<key>`), a **paired-device token**, or a signed-in
    admin. Otherwise `401` (no key) / `403` (unknown, regenerated or revoked key/token) and no data.
  - `open` (installs upgraded from 0.2 keep it so no kiosk goes blank; the admin recommends switching): the display API
    has **no authentication**, as before, and must stay on your LAN. Gallery photos (`/media/*`) are still only sent
    to LAN clients, valid keys or a signed-in admin.
  - A key or a device reads its own screen or carousel and the screens its cards and quick menu lead to. While a screen
    is private it leads only to screens that are private too, and the photos and videos of a display are not stored by
    its browser while its screen, or one of its carousel, is private. In open mode anyone on the network can ask for any
    screen by its address: private mode there hides what each private screen shows, not the other screens.
  - Pictures of the inside of the house (camera cards, the doorbell, motion alerts, cover art) go only to displays
    connected straight to the LAN, not through a proxy nor from the container's gateway (Docker Desktop, rootless Docker,
    a screen on the same machine), unless *Cameras on the home network only* is turned off; in open mode never to a
    client from outside. The admin names the connected displays this leaves without pictures.
  - The PIN of the touch screens stops guests, not a determined attacker: 5 tries per link, device or (open mode) address
    before it waits, and for the whole house 25 in 15 minutes and 100 in a day.
  - Either way the display API never returns calendar URLs, tokens, passwords or Home Assistant credentials, but it
    does return your events, names and photos, which is what the keys protect.
- **Host names**: the server only answers to IP addresses, `localhost`, single-label names, `*.local` / `*.lan` /
  `*.home.arpa` / `*.internal`, the `PUBLIC_URL` host and `ALLOWED_HOSTS` (`421` otherwise; `/api/health` and the
  bearer-token webhooks are exempt). This stops DNS-rebinding attacks, where a website a LAN user visits points its
  own name at your server to read the display API or run the setup wizard from the victim's browser.
- **"From the LAN"** means: a loopback/private client address after `TRUST_PROXY` resolution, *not* relayed by a proxy
  that is missing from `TRUST_PROXY` (forwarding headers from an untrusted hop make the client remote) and not
  relayed without `X-Forwarded-For` (a proxy that sends only `X-Real-IP`, `Forwarded` or `X-Forwarded-Proto` makes the
  client remote too), and for the setup wizard and weak passwords also a direct connection (any forwarding header
  means the token is required) that is not the container's default gateway (in Docker Desktop / rootless setups
  every client looks like that address). Set `TRUST_PROXY` whenever your reverse proxy does not connect from loopback
  (another host, or any proxy in front of the Docker container: `172.16.0.0/12`).
- The admin panel (`/admin/`, `/api/admin/*`) requires a session (password and/or Google sign-in with an allow-list).
  Passwords are stored as scrypt hashes; the session cookie is `HttpOnly` + `SameSite=Lax` and mutating routes require
  JSON (CSRF guard; `Origin: null` is refused, photo uploads need the admin's `X-Requested-With` header). Sessions are
  kept on the server (only a hash of the random session id is stored): logging out ends the session for every copy
  of the cookie, and a session ends after 14 days, or after 7 days without use. Exports and imports with private
  data need a sign-in in the last 10 minutes or the password. Password checks (sign-in, current password) are
  limited per address and, from outside the LAN, also in total across all addresses. There is no default password: a fresh install runs a first-run setup wizard that creates it
  (≥ 10 characters, common passwords refused). The setup endpoints work only until a password exists, only one
  request can complete them, and they accept requests from LAN clients only, unless the one-time token printed in
  the server log (or `SETUP_TOKEN`, which then is always required) is given. The token is always required with
  `SETUP_REQUIRE_TOKEN=1` (the Docker image's default) and for an install that was configured before but lost its
  `secrets.json`; an unreadable `secrets.json` stops the server instead of silently reopening setup. Wrong tokens are
  counted on every setup endpoint (10 per IPv4 address / IPv6 /64 → 10-minute lockout). An `ADMIN_PASSWORD` that
  breaks the same rules (headless installs) is only accepted from LAN clients and the panel forces a change.
- Every response carries `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`,
  `Content-Security-Policy: frame-ancestors 'self'` (only the admin's own preview can frame a page) and
  `Referrer-Policy: no-referrer`; the display and admin pages are sent with `Cache-Control: no-store`. Admin changes
  also refuse a `Sec-Fetch-Site` other than `same-origin`.
- The display page also gets `script-src 'self'; worker-src 'self' blob:; object-src 'none'; base-uri 'none';
  form-action 'none'` (no inline or outside script). The admin (`/admin`), the family page (`/f`) and each person's page
  (`/my`) get the same without `form-action`. While a screen has a custom HTML card, `frame-src` limits its
  frames to the server itself and the saved web widgets. Custom HTML cards (self-hosted only) never run code: the
  HTML goes through an allowlist (elements, attributes, where `{{placeholders}}` may stand) and is drawn in an
  `<iframe sandbox="">` with its own `default-src 'none'` policy and `pointer-events: none`, so it cannot run a
  script, load anything from the network or navigate.
- The display does not start inside another page. Over https and on localhost the server refuses the request; over plain
  http browsers do not say that a page is for a frame, so the page checks it itself: it runs only in the previews of
  `/admin`, in Home Assistant's sidebar and, with made-up data, as the demo.
- Webhooks (`/api/hooks/*`) only accept `Authorization: Bearer <token>`; tokens are stored as SHA-256 hashes and
  rate-limited (30 requests/minute per token). A token made with *Todo*, or before tokens had scopes, neither reads nor
  changes the lists, nor reads the state of the screens: each of those is ticked on its own.
- Assistants (`POST /mcp`) need a token with the `mcp:read` or `mcp:write` scope, which *Todo* does not include. The token may
  be in the address (`/mcp/cs_…`) for clients that cannot send a header: treat that address as a password. The agenda
  follows privacy mode, and pages of other sites are refused by their `Origin`.
- Documents read for their events (photos, PDFs, texts) are kept in memory only while they are read. With a provider set
  up they are sent to it; Ollama and LM Studio must resolve to a private address, every other provider to a public one.
  What a model answers is data: it only becomes events a person reviews.
- Secrets (`data/secrets.json`, `.env`, exports that include secrets, `data/backups/`) must be kept private. An export
  without secrets still has the addresses of your calendars, feeds and widgets, and some of those are private.
- The data folder is only for the user Marco runs as (mode 700): the server sets it when it starts, also on installs from
  before, if the folder is its own. A folder that belongs to another user, or a disk without permissions, stays as it is.
- **Outbound requests (SSRF)**: calendar (iCal), RSS and Home Assistant URLs entered in the admin, and the admin's
  *Test* buttons, are fetched **from the server**, including LAN and loopback addresses (that is how Nextcloud or
  Home Assistant on your network work). Anyone with an admin session can therefore make the
  server request internal URLs; treat admin access accordingly. The server of a calendar or feed cannot: when it is on
  the internet, a redirect of it to a private, loopback or link-local address is refused, checked on what the name
  resolves to when it connects. Whether it is on the internet is the address it answered from, so changing its name
  meanwhile does not help it. What an address you typed resolves to is up to whoever runs its DNS. The only
  unauthenticated fetch, the setup wizard's iCal test (`/api/setup/test-ics`), also refuses loopback, link-local /
  cloud-metadata, multicast and unspecified destinations on every hop and returns only generic errors.
- A user and password in a calendar or feed address (`https://user:password@…`) go as a sign-in to that server only, and
  no error, log line or status shows them. They are part of the address in the settings, backups and exports.
- **What other servers send is limited**, so none of them can stop Marco or fill the memory of a small computer:
  - Text is read in a time that grows with its length (`server/test/hostile-text.test.js` tries every reader with long
    runs of what it looks for).
  - A calendar: 10 MB, 30,000 events, 20,000 repetitions in the days asked for (2,000 of one event), rules of at most 96
    times a day, 8 seconds of work on repetitions and 8 to read again what is next to a broken event. Past them, an
    event that repeats keeps its times near today. CalDAV: 5,000 events and 16 MB without the files in them, 8 MB for one
    event with its files. What fits is shown and *Status* says that there is more.
  - Photos: 20,000 of an Immich album, one list read at a time; 50,000 of a WebDAV folder, 10,000 subfolders and 1 GB of
    lists. These lists and the CalDAV ones are read as they come, never whole in memory: 200 MB at the very most, and
    less than 60 for an ordinary one. A picture that has to be opened whole (a progressive JPEG, WebP, HEIC, AVIF) has at most 60 million pixels; an
    ordinary JPEG, 268 million.
  - MQTT: a broker that does not read, or leaves 10,000 messages without confirming, is disconnected and tried again.
  - Home Assistant: a message over 32 million characters closes the connection.

If you need remote access, put an HTTPS reverse proxy in front (see `deploy/Caddyfile.example`), use a strong
password, set `PUBLIC_URL` to your domain, and set `TRUST_PROXY` whenever the proxy does not connect from loopback
(another host, or Docker). Expose the display routes (`/`, `/d/*`, `/pair`, `/api/display/*`, `/api/stream`…) only in
**private** display-access mode; in open mode expose only the admin, login and setup routes. Open mode trusts this machine
(loopback): a tunnel that connects from the same machine without sending `X-Forwarded-For` (`ssh -R`, a TCP tunnel)
makes every client on the other end look local, so it would get the default screen, the family QR code and taps on
the TV. Never put open mode behind such a tunnel.

## Private display links and pairing: threat model

**What is protected**: the family's calendar, names, birthdays, photos, to-dos and messages shown on the screens.

**Credentials**

| Credential | Entropy | Stored as | Lifetime |
|---|---|---|---|
| Display key (private link `/d/<key>`) | UUIDv4 from the OS CSPRNG (`crypto.randomUUID`): **122 random bits** | plain, in `data/secrets.json` (mode 600), because the admin must be able to show the link again | until *Regenerate link* or the screen is deleted |
| Device token (pairing) | `md_` + 32 random bytes: **256 bits** | SHA-256 hash only | until revoked |
| Pairing session id | 32 random bytes: **256 bits** | SHA-256 hash, memory only | ≤ 10 minutes |
| Pairing code | 6 symbols from a 31-symbol alphabet: 31⁶ ≈ **8.9 × 10⁸** | memory only | ≤ 10 minutes, single use |

Why a UUIDv4 for the key: it is the format people expect in such links, lower-case hex is easy to read and type on a
Raspberry Pi with a keyboard (no ambiguous upper/lower case), it validates with a strict pattern, and 122 random bits
are far beyond guessing (base64url with 128 bits would only be slightly shorter). Comparisons hash both sides
(SHA-256) and use `crypto.timingSafeEqual` over every stored entry, so timing reveals neither which key matched nor
how much of it.

**Brute force**

- *Display keys*: 2¹²² ≈ 5.3 × 10³⁶ values. Even at 10 000 requests/second for a whole year (3.2 × 10¹¹ guesses, far
  more than a Pi can answer) against 20 screens, the chance of hitting any key is about 1.2 × 10⁻²⁴. No rate limit is
  needed (and none would help an attacker with a botnet anyway); device tokens (2²⁵⁶) even less.
- *Pairing codes*: the code only labels a waiting display; **it never yields a token**. The token is handed to whoever
  polls with the 256-bit session id that `/api/pair/start` returned to that display, so reading a code over someone's
  shoulder gives nothing. Claiming a code needs an **admin session** (and passes the CSRF guard). Claims are limited to
  10 wrong codes per admin session + address and 50 wrong codes overall per 10 minutes (after that every claim gets
  `429`, even with a right code, so there is no oracle), codes are single use, live 10 minutes and can only be claimed
  while their display polled within the last 15 s. With at most 100 pending codes, one guess succeeds with probability
  ≤ 100 / 31⁶ ≈ 1.1 × 10⁻⁷, and the global cap (7 200 wrong guesses per day) bounds it to ≈ 0.08 % per day, and a
  "success" would only pair a stranger's waiting display to the guesser's own calendar.
- *Starting pairing sessions* is unauthenticated: 10 per IPv4 address / IPv6 /64 per 10 minutes and at most 100
  pending in total. Flooding it can delay pairing (`503`, the display retries), never grant access; private links keep
  working.

**Attackers and mitigations**

- *Someone else on the same network* (shared Wi-Fi, guest network, flat share, office): private mode answers nothing
  without a key. Use HTTPS on networks you do not control: on plain HTTP anyone who can sniff the traffic can read the
  key (WPA2-Personal users with the same passphrase can decrypt each other's traffic).
- *Internet scanners* (when exposed): same as above; the host-name allowlist (`PUBLIC_URL` / `ALLOWED_HOSTS`) and
  `X-Robots-Tag: noindex` on `/d/*` apply, and nothing on `/`, `/pair` or the API reveals data without a key.
- *A leaked link* (shared screenshot, photo of the kiosk's address bar, browser history on a shared computer): the
  link shows that one screen only. *Regenerate link* revokes it at once: connected displays using it receive
  `revoked` over SSE, wipe their cached data and show "This link is no longer valid".
- *A lost or given-away tablet*: revoke its paired device (each device has its own token; the activity log records
  pairings and revocations).
- *Revocation reaches open connections*: the SSE stream remembers a hash of the credential it was opened with and is
  re-checked whenever keys, devices, sessions or the access mode can change (regenerate, revoke, move a device, config
  save, import with secrets, logout / logout everywhere / password change) and on every 25 s heartbeat. A stream whose
  credential no longer resolves to the same screen is closed (`revoked`, or `reload` for a device moved to another
  screen), so neither a misbehaving client nor a forgotten admin tab keeps receiving announcements. Live camera
  pictures end the same way, those of the doorbell and motion too: at once in those cases, and they check their
  credential every 5 s. (A go2rtc camera plays straight from your go2rtc: a revoked display gets no address any more, but
  Marco cannot stop a video it already has open there.)
- *Restore and import* never change the display access mode (private / open): only *Security* does. Importing a
  bundle's secrets can bring back that bundle's private links: the import preview lists the screens whose link would
  change and the paired devices it would drop.
- *Leaking through referrers, caches and logs*: every response sends `Referrer-Policy: no-referrer`; keyed responses
  are `Cache-Control: private, no-store`; keys, device tokens and pairing session ids never enter the activity log or
  the server log (URLs are redacted, the activity log redacts any `/d/…`, `?k=` or `md_…` it would otherwise store).
  `?k=` appears in URLs only for the SSE stream and photos, where browsers cannot send headers: if your reverse proxy
  writes access logs, leave out the query string (Caddy logs nothing by default; for nginx use a `log_format` without
  `$request_uri`/`$args`, or `access_log off` for `/api/stream` and `/media/`).
- *Social engineering of the pairing dialog* ("type this code to fix your screen"): pairing gives the code's display a
  token for the screen the admin picks. The claim has two steps: the admin first shows the address of the display
  that is waiting with that code and asks whether it is the address of the screen in front of you (it is in the network
  settings of the screen); only the second request pairs. That also uncovers a device on your network that answers the
  Android app's search like Marco and shows a code of its own. Only type codes shown on your own screens; the new device appears in *Connected screens → Paired
  devices*, where it can be revoked.
- *Malicious websites in a family member's browser* (CSRF, DNS rebinding): admin actions (claim, regenerate, revoke)
  need the session cookie (`SameSite=Lax`), JSON bodies and a matching `Origin` (never `null`); unknown host names
  get `421`. The
  pairing status endpoint needs the secret session id.

- *Family access* (each person's dashboard on the phone, `/my`): the person's private link and each phone's token
  are bearer secrets stored as SHA-256 digests only; the link is shown to the admin once. A code shown on a screen
  (6 characters, two minutes, single use) is kept as a digest too, except in the command to that screen for its two
  minutes; once it is used, replaced or the person removed, the screen is told to take it down. That command only
  goes to displays in with a screen key, a device token or the admin session, never to one in open display access
  mode (no credential). Wrong codes are limited to 10 per address and 50 overall per 10 minutes, wrong links and
  tokens to 20 and 200; the overall limits only count and stop clients from outside the local network, so a flood
  from the Internet cannot lock out the phones at home. A valid link or token is looked up first and gets in past
  the overall limit; a code does not (6 characters guessed from many addresses at once is what that limit stops), so
  while it is reached, phones outside the LAN wait to use a code. Behind a reverse proxy or tunnel, set `TRUST_PROXY`:
  otherwise every remote phone has the proxy's address and shares one per-address limit. A person's messages never
  take down announcements sent by someone else, and at most 3 of them are on the screens at once. The token travels in a header, POST bodies must be JSON and the `Origin` must
  match, so another site cannot act for the phone. Every action is checked against the person's permissions of that
  moment, the token never opens an admin route, and the phone gets nothing but the person's name and their controls.
  Anyone who can read a screen while a code is on it can use the code: show codes only on screens in front of the
  person, and remove a phone you do not know from the person's list.

**Residual risks**: the private link is a bearer secret: whoever has it sees that screen until it is regenerated.
**What a display keeps for a start without the server** ([how](docs/ARCHITECTURE.md#starting-without-the-server)): its last
data in `localStorage`, and over https or on localhost the display's own files and last photos in the browser's cache,
written by a service worker that only answers for display pages, talks only to this server (`default-src 'none';
connect-src 'self'`) and never sees the admin or `/api`. Neither holds the link's key: the files are the public ones, and
photos are stored without it. Anyone who can use that browser can see what its screen showed last, as they could on the
screen itself. All of it is deleted when the display next reaches the server and its link or device is no longer valid.
When private mode begins, what its screen had is deleted from the browser and from the page's memory before the filtered
data comes, on every screen of a carousel; when the server does not answer then, that screen shows only the time and the date.
A screen opened with the admin session and no key (`/?screen=…`) keeps none of this, and deletes what it finds. *View
screen* in private mode opens the screen's private link: that is a screen like any other and keeps its data, until somebody
signs out of the admin in that browser, which deletes what every screen opened there kept. `MARCO_OFFLINE=0` turns all of it
off, data, files and photos: a screen deletes what it had the next time it loads, and its worker removes itself. The browser
always keeps what is not the household's data: its paired-device token, a random id, the brightness and volume chosen on it
and similar settings.

**What a phone keeps**: `/my` and `/f` keep the lists and the changes not sent yet in `localStorage`, for a shop without
signal. They are deleted when somebody signs out there, and the next time the page opens once its access, or its permission
to see the lists, is gone. They belong to the link or phone access they came with: another person who signs in on that phone
neither sees them nor sends them.

Device tokens live in the display browser's `localStorage`, readable by scripts on the same origin (custom CSS is the
only user-supplied content the display injects, and it is CSS only). Anybody standing in front of the screen sees
what it shows. In open mode none of the above applies to the display API.

