# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.3.0] - 2026-12-31

The door and what moves outside, without losing the calendar: alerts in a corner, and a live camera that comes on when somebody
moves, asked for in [#85](https://github.com/mr-reb00t/marco/issues/85). And a video behind the calendar that is easier to find, with a
word when a screen cannot play it, from [#83](https://github.com/mr-reb00t/marco/issues/83). The window and *Show at once* are off until
you turn them on. Both were tried in Chrome with simulated cameras, not yet with real cameras, on a Raspberry Pi or on a TV: tell us
how it goes.

### Added
- **The camera in a window** ([#85](https://github.com/mr-reb00t/marco/issues/85)): a doorbell ring or a motion alert can show the
  camera in a window in a corner, with the rest of the screen in view and working, instead of on the whole screen. Choose it
  for each of the two, and the corner, in *Alerts → Doorbell and motion*. A webhook can say it for one alert (`"view": "window"`).
  Full screen as before unless you change it.
- **A live camera inside a Rotating card** ([#85](https://github.com/mr-reb00t/marco/issues/85)): *Live* now works there too, also
  in its groups. The video is open only while it is the camera's turn, with a still picture until it starts. Still one live camera
  per screen, and the editor tells you before saving when a second one would show pictures instead. A card or group with a
  condition has a new option, *Show at once and keep while it is met*: with a motion sensor, the camera comes on as soon as
  someone moves and stays until it is quiet, then the other cards go on. If several are on at once, they take turns.
- **A video a screen cannot play is no longer a mystery** ([#83](https://github.com/mr-reb00t/marco/issues/83)): the admin says which
  screen cannot play which video and what to try, in *Connected devices*, next to the video in *Videos* and where you choose the
  video behind the calendar. It also says when a TV plays a video that may not be visible there, and when your own browser cannot
  open one you upload. Behind the calendar you see the video's still picture or the calm look of the aurora, never plain black.

### Changed
- **A video behind a Custom screen is easier to find** ([#83](https://github.com/mr-reb00t/marco/issues/83)): the *Background* of
  the editor has *Video* as an option of its own, next to *Photo*, *Animated* and *Colour*, instead of among the animated
  effects. With no videos yet, it says where to upload them. The admin's search finds it with "video background". Screens that
  have a video already keep it as it was.
- Unsaved work the editor offers to recover now includes the video or effect of the background.
- A motion alert that names no screens no longer shows on a screen in private mode. Name the screen to show it there. Doorbell rings show everywhere, as before.

## [1.2.1] - 2026-12-31

### Fixed
- **Videos you uploaded, on some Samsung TVs and monitors**: MP4 files did not play there, while the ones from Immich did, because
  their address ended in `.mp4`. The video behind the calendar also stayed on its still picture there. Tried on one Samsung
  monitor, in an app that shows Marco; other models may need more.
- **Videos in an app that keeps several pages open** stop while their page is hidden, and go on from where they were when it is
  back, with no still picture first.
- Where the screen does not let a page read a video, nothing black shows between its end and its start.

## [1.2.0] - 2026-12-30

Pocket money for the kids, asked for in [#82](https://github.com/mr-reb00t/marco/issues/82), videos that repeat without a visible
start, which came out of [#83](https://github.com/mr-reb00t/marco/issues/83), and old iPads that work again. What is new is off until you
turn it on.

### Added
- **Pocket money** ([#82](https://github.com/mr-reb00t/marco/issues/82)): a money balance per child, apart from the stars, in
  *Family → Pocket money*. A weekly or monthly allowance that adds itself on its day, money added, taken off and paid out with a
  note, and a history with *Undo*. It is a notebook: no real money moves. Off until you turn it on.
- Stars can be turned into money at a rate you set. A child asks from their own page and nothing moves until you approve it.
- A *Pocket money* card for Custom screens, with each child's balance and next allowance. A screen in private mode never gets the
  amounts, and the family page shows them only if you turn that on.
- **Videos that repeat:** a video of an Immich album or a folder can start again instead of making room for the next, at once or
  with a short or long fade between its end and its beginning. With a single video in the album it never stops, so a clip of
  clouds or the sea can be the background for good. Short clips can also play forwards and backwards (boomerang). *When a video
  ends*, under *Videos*; as before unless you change it.
- **A video behind the calendar:** a fourth *Ambient effect*, next to *Aurora* and *Particles*. Choose a clip of the video library or
  of an Immich album, how it repeats and how much it is darkened, and see it in the preview. The same setting is in the editor
  of a Custom screen. It stops at night, with less motion and in lite mode. Tried in Chrome and in
  the engine of an old Safari, not yet on a real Raspberry Pi: tell us how it goes.

### Fixed
- **Older iPads and iPhones:** the admin stayed white and the screens black in Safari before 16.4, so also on an iPad that cannot
  go beyond iPadOS 15. Both open now.
- Live pictures from Home Assistant: when a camera stopped sending, Marco told the screens but could stay connected to it for a
  few minutes. Seen with Node 20 and 22, which is what the Docker image has.
- Videos of Immich and of a photo folder are not downloaded again each time they come back to the screen.

## [1.1.0] - 2026-12-28

A short version with what you asked for after 1.0. **If you come from 0.70**, the admin now shows what is new in 1.1 and then
everything of 1.0, one after the other. Read the notes of [1.0.0](https://github.com/mr-reb00t/marco/releases/tag/v1.0.0) too:
going back to 0.70 needs a copy made before the update.

### Added
- **The shopping list from the phone** ([#79](https://github.com/mr-reb00t/marco/issues/79)): it was there since 1.0, but hard to
  find, because it needs its own permission, *See and change the lists*. *Family access* now says who can add to-dos but not use
  the shopping list, and one tap gives it to them.
- E-ink: seven more layouts to choose from, named after those of a screen: *Big calendar*, *Two weeks*, *Agenda*, *Per
  person*, *Board*, *Simple day* and *Photo frame*. The one there was is *Today* and stays as it is. The address of the panel
  does not change.

### Changed
- To-do lists: the order is changed by dragging a task by its handle, in the list itself, in the admin and on the phone pages.
  With a keyboard, the arrow keys on the handle. The *Up* and *Down* buttons of the task's window are gone.
- **Assistants (MCP)** have a page of their own in *Connections*: what they are for, how to connect one, the ones that have
  access, with a button to take it away, and everything an assistant can read or change in Marco.
- **What's new** no longer leaves out the versions you skipped: they follow in the same presentation, with a button for each.
  Before, they were only a link on its last page.

### Security
- E-ink: a calendar with thousands of events or endless titles could hold the server for a long time while the image was drawn.
  The drawing now looks at the next 1,500 events, and only a few images wait at the same time.

## [1.0.1] - 2026-12-28

### Fixed
- Installer: the server did not start (`status=203/EXEC`) when the first Node.js of the system was one only root can use, as
  nvm and other tools leave it under `/root` with a link in `/usr/local/bin`. The installer now takes the first one that Marco's
  own user can run, together with its npm, and otherwise installs the official one in `/usr/local/lib/nodejs`. A `node`, `npm`
  or `npx` that is already in `/usr/local/bin` is never replaced.
- **If 1.0.0 did not start for that reason,** run the one-line installer again, as you did the first time:
  `curl -fsSL https://marcohome.app/install | bash`. Your settings and data stay as they are.
- Carousels: during a switch, the screen that leaves could show in another font for a moment.

Questions, or a screen you would like to show? There are [discussions](https://github.com/mr-reb00t/marco/discussions) now. If you
come from 0.70, read the notes of [1.0.0](https://github.com/mr-reb00t/marco/releases/tag/v1.0.0) first.

## [1.0.0] - 2026-12-28

This is a very large version. Marco started as one idea, a family calendar on the kitchen wall, and it kept growing with
what people asked for. With so much in it, the admin had become a bit of a chaos. So this version does two things: it adds
a lot, and it **puts everything in order**. The pages are grouped, each with its tabs, there is one page with every service
Marco connects to, and those who like things their own way can put the menu in order, hide what they do not use and add
their own entries.

Everything new is **off until you turn it on**. After the update your screens look as they did, and the admin shows a short
presentation of what is new. It can be opened again from the version on *Home*, and from now on every version brings one.

**Before you update, download a copy** (*Backups* > *Export*, with the private data): going back to 0.70 needs it. See
[Before you update](https://github.com/mr-reb00t/marco/blob/main/docs/INSTALL.md#before-you-update-and-going-back-to-an-older-version).

New and with little testing on real devices yet: the Android app, the Home Assistant app and integration, writing to Google,
Outlook and CalDAV calendars, the e-ink image, photos from a NAS and MQTT. If something does not work for you,
[tell us](https://github.com/mr-reb00t/marco/issues).

### Added

#### The admin, in order
- **A new menu.** The pages that belong together are tabs of one entry, *This screen* names the screen you are editing, and
  *To-dos and lists*, *Meals*, *Widgets* and *Home Assistant* have their own entry. Every address from before keeps working,
  and the address of a page that edits a screen names it, so it can be saved or shared.
- **Your own menu:** *System* > *Menu*, or the pencil at the foot of the menu. Put it in order, hide what you do not use
  (the search still finds it), and add pages, tabs, cards, actions or links to other sites under your own headings. A pin
  beside the title of every page adds it. On a phone, choose the three shortcuts of the bar at the bottom.
- **Connections:** every service Marco can connect to on one page, with what each one gives, whether it works, what is wrong
  when it does not, and one button to connect it or fix it.
- **First steps** on *Home* for a new install: connect a calendar, put Marco on a screen, choose a layout, add your family.
- **Change history** in *Backups*: every save with who, when and what changed in plain words, and *Go back to this version*,
  which shows what will change before it does and can be undone.
- **What's new:** a short presentation in the admin the first time you open it after an update. *See it later* keeps it for
  the next time, and it opens again from *What's new* in the account menu.
- **French and Italian**, everywhere: ten languages now.

#### Touch screens
- **Quick menu:** swipe down from the top edge for brightness, volume, night mode, private mode, a black screen, timers,
  other screens and reload.
- **Add and change events on the screen:** tap a day, or hold an empty hour. Drag an event to another day or time. For one
  that repeats it asks *Only this day* or *All of them*. With its own on-screen keyboard.
- **Swipe the calendar and the photos**, and change the week's meals with a tap.
- **Undo** after moving or deleting an event or changing a meal.
- **A PIN** (4 to 6 digits) for what not everyone should touch: you choose what asks for it.
- Marco notices when a screen takes fingers and its *Touch screen* is off, and asks on *Home*.

#### Calendars
- **Marco can write to your Google, Outlook and CalDAV calendars**, one by one, only where you allow it. An event somebody
  changed meanwhile is never written over.
- **CalDAV calendars:** iCloud, Fastmail, Nextcloud and other servers, with an app password.
- **Events from a photo, a PDF or a text:** the letter from school, a screenshot, an email. Marco shows what it found, you
  correct it and choose the calendar. It reads texts by itself; photos need a provider with your own key, or a model on a
  computer at home (Ollama, LM Studio).
- **Marco's own calendar on your phone:** a private iCal link with the local events, the birthdays and, if you want, the
  week's menu.
- An event can be for one person of the family, with their avatar and colour.
- Public holidays of Italy among the quick-add calendars.

#### Lists
- **Several lists**, up to 12, of tasks or shopping. Shopping lists group items by aisle, understand quantities (*2 milk*,
  *500 g flour*), add up what is typed twice and offer what you buy often.
- **On the phone, also with no signal:** what you change is sent when it is back. Who may see and change the lists is a
  permission of its own.
- *Add ingredients to the shopping*, from the week's menu and the Mealie recipes.

#### The household
- **School timetable, work shifts and bins:** three tabs in *Family* and three cards. What to bring tomorrow, who is home
  tonight, which bin goes out, with a reminder that evening if you want.
- **Kitchen timers:** several at once, on the screens and phones. They go on after a restart.
- New cards: **guest wifi** with a QR code, **moon**, and a **note** with a text or a drawing made with a finger.

#### Photos
- **Live Photos and videos:** a Live Photo moves over its still, once or while it shows, and videos take their turn among the
  photos, for 10, 20, 30 or 60 seconds or whole. With Immich albums and with folders, in the background, the *Photo frame*,
  photo cards and special backgrounds. Without sound unless you turn it on.
- **Photos from a folder or a NAS:** a folder of the server, or WebDAV (Nextcloud, Synology, QNAP). Marco only reads.

#### Marco tells you
- **Weather warnings** from IPMA, MeteoAlarm and the National Weather Service, beside the weather, in a card, and announced
  when an orange or red one starts.
- **Air quality and pollen**, in a card or beside the weather.
- **Reminders of events**, and *Leave at 17:10 to get there* with your Google Maps key.
- **Monitoring:** a message when a screen goes offline or a calendar stops, on your other screens, a webhook or Home Assistant.

#### For everybody at home
- **Simple day**, a layout for older people or someone with memory loss: the day, the part of the day, the time and what
  comes next, in very large words.
- **High contrast**, **easier reading** and **less motion**, per screen.
- The admin can be used with the keyboard alone and with a screen reader.

#### Home Assistant and other systems
- **Marco as a Home Assistant app** (add `https://github.com/mr-reb00t/marco` under *Settings* > *Apps* > *Repositories*), and an
  **integration**: each screen is a device, with night mode, private mode, what it shows and messages.
- Home Assistant's **calendars and to-do lists** on your screens, and `POST /api/hooks/show` to make a screen show another one.
- **MQTT**, with Home Assistant discovery if you want it.
- **Assistants (MCP):** Claude, ChatGPT and others read the agenda, the lists and the meals and, if you let them, change them.
- API: `/api/hooks/lists`, `/api/hooks/timers`, `/api/hooks/status`, `/api/hooks/show`, `/api/hooks/identify`, and token
  permissions `lists`, `status`, `screen`, `timers`, `mcp:read` and `mcp:write`.

#### Screens and devices
- **E-ink panels:** each screen can also be a picture drawn for paper, with the day, the events, the weather, the next
  birthday and the to-dos in large type. It has an address of its own to put in ESPHome, TRMNL, Inkplate, Waveshare or a
  Kindle (*This screen* > *E-ink*), from black and white to seven colours.
- **Screens start without the server:** they show their last data and photos with a note of how old they are, and go on by
  themselves when it is back. In a browser this needs `https` or the server's own machine; the Android app does it always.
- **Android app** for phones, tablets, Android TV, Google TV and Fire TV (`apps/android`). To build it yourself for now.
- For native apps: the heartbeat says what the app is and what it can draw, and the admin says when it cannot show a layout.
  Photos can be asked for at a size, cut around their subject (`?w=&h=`), when the server has
  [sharp](https://sharp.pixelplumbing.com/), an optional library.
- *Templates* > *From the community* in the editor: ready-made screens published on [marcohome.app](https://marcohome.app/designs/).

### Changed
- *Calendars* and *Automatic icons* show one line for each calendar and each rule, and open to edit.
- The screen editor can be used on a phone: one Undo and Redo, buttons that can be read, and the list of cards under the screen.
- To-dos are saved at once and on their own. A list holds up to 200 items (it was 100).
- The doorbell and the motion alerts have their own page in *Alerts*. Everything about touch is in one card of the screen's
  settings.
- API tokens with *All* keep what they could do in 0.70 and get the timers. The lists, the state of the screens, showing
  another screen and the assistants are ticked on their own.
- On a device that asks for reduced motion, screens and photos change at once.
- Displays work on Chromium 93 and later.
- **The doorbell may show without its picture** on screens that reach Marco through a reverse proxy, or with Docker when the
  screen is on the same computer, with Docker Desktop or with rootless Docker: Marco cannot tell whether those screens are at
  home. *Alerts* > *Doorbell and motion* and *Connected devices* name them, with the switch next to them that brings the
  pictures back (*Cameras on the home network only*).
- **Installs in `/opt/marco`** (made as root, Proxmox): the program and `.env` belong to root now, and Marco's own user has only
  `data/`. To edit the settings: `sudo nano /opt/marco/.env`. One that comes from 0.70 is put right by itself a few minutes
  after the update, with one more restart; with the update checks turned off, run `sudo marco update` once. The previous
  version is not kept that one time. Installs in a home folder (`~/marco`) stay as they are.
- Pairing a screen asks whether the address shown is the one of the screen in front of you.
- `sudo marco disable-2fa` turns off two-step sign-in when the phone and the recovery codes are lost, instead of
  `npm run disable-2fa` with `sudo`. In Docker it stays as it was.
- The data folder can be read only by the user Marco runs as. If another user of that computer copies it, for a backup for
  example, run that copy as Marco's user or as root.
- A calendar on the internet that redirects to an address in your home is refused: type the home address instead.
- `MARCO_OFFLINE=0` also stops the screens from keeping their last data, not only files and photos.
- Calendars with many events that repeat are drawn much faster.
- The words of the icon rules are looked for all at once: with thousands of different events a calendar is drawn more than
  ten times faster, which a Raspberry Pi notices most.

### Fixed
- Carousels on a slow board, a Raspberry Pi short of power for example: a change of screen could go through black for a
  second or two and then jump. The screen that leaves now stays until the new one is drawn, and they fade.
- A carousel could show the screen that leaves in another font for a moment.
- *Restore defaults* in *Automatic icons* brought back an old list of rules.
- Menus and colour panels of the admin always open whole inside the page, and names are no longer cut on a phone.
- "Fußballtraining", "Voetbaltraining" and "Training" get the sports icon, not the train.
- Cameras that sign in with Digest work with user names such as `łukasz`.
- A user and password in a calendar or feed address (`https://user:password@...`) work, and never show in the log.
- One event that cannot be read no longer hides its whole calendar.
- With Docker, the Microsoft keys of `.env` reach the container.
- The Docker image can be built with the optional photo library in it.

### Security
The whole version was reviewed before it was published. Updating is a good idea also if you do not need anything new.
- **What comes from outside has limits.** A calendar, news feed, CalDAV, Immich, WebDAV, MQTT or Home Assistant server made to
  do it, or a broken redirect, can no longer stop Marco or fill its memory. A calendar over the limits shows what fits and
  *Status* says so.
- **Private mode hides more:** while a screen is private it can only open the screens of its carousel and others that are
  private too, it forgets at once what it had, also with the connection cut, and it no longer receives the names of hidden
  calendars or its HTML overlays. With a PIN for private mode, a carousel asks for it while any of its screens is private.
- The pictures of the doorbell and of motion alerts follow *Cameras on the home network only*.
- A screen gets only the to-dos it shows. Screens no longer receive who sent an alert.
- The lists on a phone are deleted when its access is taken away, and signing out of the admin deletes what the screens opened
  in that browser had kept.
- The admin and the phone pages only run Marco's own files, and a page in a web widget cannot open Marco inside itself.
- Importing a configuration with its secrets keeps what each API token may do. Before, a limited token came back able to do
  everything.
- **Updates:** root no longer works inside a folder that Marco's own user can change. The private link of a Raspberry Pi kiosk is
  no longer in its list of processes or in a log. Two updates at once no longer spoil each other.
- Releases are built by a job that can only read the repository, with every action named by commit and the base image by digest.
- The Immich API key is only sent to the address it was saved for.
- *Export this screen* leaves out photos, albums, videos and places of your home. *Export* without the private data says that
  the file has the addresses of your calendars.

## [0.70.0] - 2026-12-27

### Added
- Doorbell and motion alerts play Home Assistant cameras live (#74, thanks @aswormboy): the same smooth WebRTC video as a
  *Camera* card set to *Live*, also in lite mode, with nothing to change in your webhooks. The screen has to reach Home
  Assistant itself (port 8555). When it cannot, or the camera has no WebRTC, the alert shows Home Assistant's own live
  picture, and still pictures until either starts.

### Fixed
- An alert that arrived while another was on screen (a second camera, a sensor that fires again) could freeze the picture
  of the camera, or stop its live video for 5 seconds.
- Carousels on a slow device (`?lowpower=1`, lite mode, a Mali GPU): the photo of the screen that leaves could still show
  for a moment on the new screen, even with the new photo already loaded.

## [0.69.0] - 2026-12-24

### Added
- Live Home Assistant cameras over WebRTC (#72, thanks @mlacroix-cpu): a *Camera* card set to *Live* plays smooth video
  straight from Home Assistant (2024.11 or later), also on a Raspberry Pi and in lite mode. Marco passes on only the
  connection setup, with the same rules as the pictures (home network only by default, private screens, conditions).
  The screen has to reach Home Assistant itself (port 8555). Cameras without WebRTC keep the live picture they had, and
  the card shows a first still while the video connects.
- Docker images on GitHub (#71, thanks @KWottrich): every release publishes `ghcr.io/mr-reb00t/marco` for amd64, arm64 and
  arm/v7, with the tags `latest`, `0.69` and `0.69.0`. No clone and no build any more: download `docker-compose.yml`,
  `docker compose up -d`, and update with `docker compose pull && docker compose up -d`. `MARCO_VERSION` in `.env` keeps
  a version. From a clone of 0.68 or older run `git pull && docker compose up -d` once; the data stays where it is.

### Fixed
- Alexa timers that ended no longer stay on the card at 0:00 when Alexa Media Player keeps them in its list (#73, thanks
  @mlacroix-cpu).
- A live camera over WebRTC (go2rtc's too) that stops sending no longer leaves a frozen picture.

### Security
- Updated body-parser, multer, qs and fast-xml-parser, which had published ways to overload a server with a crafted
  request, upload or feed.

## [0.68.0] - 2026-12-22

### Added
- *Wind* card for Custom screens: the wind now with its gusts and where it comes from, and hour by hour for the
  next one to three days, on colours from calm to storm, in km/h, m/s, knots, mph or Beaufort. From a small 6×4 card,
  which shows fewer hours rather than smaller ones, to the whole width of the screen. *Gust alert* (30 to
  90 km/h) outlines the hours whose gusts reach it and says on top when the first one comes. `GET /api/weather` now
  carries the wind of every hour (`wind`) and the gusts now (`current.gustKmh`) from Open-Meteo, MET Norway and Pirate
  Weather.

### Fixed
- Photos on a page that was hidden (another tab in front, an app that shows several pages in turn): the photo changed
  with its fade right when the page came back. Now the next photo loads while the page is hidden and is already on
  screen when it shows again, with no fade. The *Photos* card of Custom screens does the same. Nothing changes on a
  screen that is always in view.

## [0.67.1] - 2026-12-19

### Fixed
- Weather *Previsión* and *Por horas* cards: with a chance of rain only on the last day or hour shown, the others did
  not keep their empty place, so the temperatures were still out of line (#69). It happened when the row's edge cut
  that day by a few pixels, as with 4 days on a 7×6 card.

## [0.67.0] - 2026-12-19

### Added
- Pushed values can be lists of up to 40 short texts, for a shopping list from Home Assistant's To-do (#70, thanks
  @mlacroix-cpu). A custom HTML card repeats a section once per item: `{{#shopping}}<li>{{.}}</li>{{/shopping}}`.
  The Valor card and the Value widget show the items separated by commas, and a condition counts them (*above 0*:
  the list is not empty). Lists are kept in `data/values.json` across restarts like any other value.

### Changed
- Weather *Previsión* and *Por horas* cards: when some of the days or hours shown have a chance of rain, the others
  keep an empty place of the same size, so every high and low stays on one line (#69, thanks @KWottrich). With no
  rain in sight they look as before.

### Fixed
- Carousel on a Mali GPU (Samsung TVs and monitors), with `?lowpower=1` or in lite mode: when the next screen has
  other photos, the photo of the screen that left no longer shows for a moment on the new screen (for example big,
  behind a whole Custom page, after a calendar with the photo in its side panel). The short fade now takes the
  photo with the page and puts the new photo in at once; when it is not loaded yet, nothing shows there until it fades in.

## [0.66.2] - 2026-12-18

### Fixed
- Proxmox script: the install in the container stopped at "npm: No such file or directory", because `pct exec` gives
  commands a short PATH without `/usr/local/bin`, where the installer puts Node.js. The script now passes a full PATH,
  and the installer adds `/usr/local/bin` itself when it is missing.

## [0.66.1] - 2026-12-18

### Added
- A one-line script for Proxmox VE: run in the host's shell, it creates a small unprivileged Debian container
  (nesting on, 1 core, 1 GB, 8 GB disk, DHCP on `vmbr0`, the next free ID) and installs Marco in it, the same
  release as the script, with the installer checked against its checksum. In a terminal it asks which storage to use
  when there are several and whether to set a root password, then shows the settings and lets you change them; environment variables set them too, and `--dry-run` only prints the commands. If something
  fails it keeps the container and says how to remove it. `proxmox-lxc.sh` and its `.sha256` are now release
  files (#66).

## [0.66.0] - 2026-12-18

### Added
- Sports card: American college football (*College Football*, shown as NCAAF) and men's college basketball
  (*College Basketball*, NCAAB) can be followed, the whole competition or one team. The team search has every team
  ESPN lists, about 760 in football and 365 in basketball. A ranked team shows its place in the poll before its name,
  like "#5 Alabama". Following the competition shows the games ESPN puts on its college scoreboard (the top 25 games
  of the week, or the bowls and the playoff). (#67)
- Install guide for a Proxmox LXC container: creating a small Debian container (in the web interface or with `pct`),
  its size, running the one-line installer inside it, updates, backups and what differs in a container (#66).
- The installer now reads the package index first when the system has none yet, as in a fresh container template.
  Before, it skipped packages such as `qrencode` as "not available".
- Alexa timers on the Home Assistant *Sensor* card (#68, thanks @mlacroix-cpu): add an Echo's `*_next_timer` sensor
  from Alexa Media Player and the card lists its running timers, each with its name, the time left counting down and a
  bar of the time gone. The one-line size shows the next timer. Only the name, length and end time of each timer reach
  the screen.

### Changed
- Slow devices (a Raspberry Pi, a TV or monitor with a Mali GPU): the weather effects over the photo are drawn at half
  resolution and scaled up, and the raindrops show a small copy of the photo instead of copying the whole screen on
  every frame. The photo itself stays sharp. When the screen still stays under 20 frames a second for more than 10
  seconds, it lowers the effect a step at a time (rain without the lens in the drops, then *Simple*, then no animated
  backdrop) and remembers it for that screen. While nothing falls the photo's slow drift is drawn 10 times a second
  instead of 15, and an empty WebGL layer is no longer redrawn. Other devices are unchanged. `?fps=1` shows a frame
  counter for checking a device.
- Carousel switches on a Mali GPU (Samsung monitors and TVs, many Android boxes), or once the weather effects had to
  step down on that device, are a short fade. A Raspberry Pi keeps the carousel's own animation.

## [0.65.1] - 2026-12-16

### Fixed
- Carousel switches: right as a switch started, the screen that was leaving could show for a moment in another font,
  with its text in a different size, before the animation. It now keeps its own font until it is gone. A clock digit
  that was changing at that moment also no longer stays half see-through for the whole animation.
- Carousel switches to a screen with another text size: while the switch waited for that screen's first photo, an
  update could put its text size and settings on the screen still showing. Nothing of the next screen is shown now
  until the switch.
- Admin: the emoji in the small emoji buttons (the *Filters* preview, and a little in every emoji button) slid to the
  right and was cut at the edge. It is centred again.

## [0.65.0] - 2026-12-14

### Added
- *Liquid glass* (*Layout → Glass*, Modern style): the edges of each card bend the photo behind them, like a lens. It is
  set per screen and off by default. With it on you pick a *Mode* (*Automatic*, *Full*, *No colour fringes* or *Light*)
  and set *Refraction*, *Dispersion*, *Blur*, *Brightness* and *Corners*. *Automatic* checks whether the screen runs
  smoothly and, if not, drops the colour fringes or switches to *Light*. Safari, the iPad and Firefox always get the
  *Light* version. Changes show on the screen right away, with no reload.
- *Merge repeated events* in *Calendars* (#65): when the same event is in two calendars, like New Year's Eve in two
  holiday calendars or one invitation in two accounts, it shows only once. The one from the calendar higher in the list
  stays, unless private mode shows the other calendar more. Off by default.

## [0.64.2] - 2026-12-12

### Fixed
- *Go to screen* on Marco Cloud: a tap on the button showed the other screen for a few seconds, then the page reloaded,
  came back to the other screen and reloaded again, over and over. The other screen now stays until the time set in
  *Go back by itself after*, or until someone taps a button back. Self-hosted displays had the same problem when they poll
  (`MARCO_LIVE=poll`).
- A reload during a visit to another screen no longer starts its *Go back by itself after* time again, and if the page reloads
  again within a minute the visit is dropped and the display stays on its own screen, so a reload can never turn into
  a loop.

## [0.64.1] - 2026-12-11

### Fixed
- News under the calendar (#63): on some screens the headline and the summary could come out larger than planned and
  get cut at the bottom of the news bar, more often with long headlines. The bar now grows to fit its three lines
  instead of cutting them, keeps the same height and text size for every headline, and the screen no longer lets the
  browser enlarge some text on its own (Android browsers and Fully Kiosk can do this).

## [0.64.0] - 2026-12-11

### Added
- *Fixed text size* on a Custom screen (#63): the Home Assistant *Sensor*, *Entity*, *Gauge* and *Statistic* cards and
  the *Value* card have a new switch under *Text size*. With it on, the big value keeps the size its card gives it,
  whatever it says, so *Charging* and *Not charging* or *1.2 kW* and *12.45 kW* come out the same size. A value too
  long for the card ends in "…"; lower *Text size* if your longest values get cut. It also works for a *Rotating card*
  that holds one of these cards.

### Fixed
- *Connect from Home Assistant* on *API and webhooks* (#64): the card now says at the top that it only writes the YAML
  to paste in Home Assistant, that nothing needs saving in Marco, and that after a change you paste it again and
  restart Home Assistant (or reload the YAML). The rows are remembered in this browser (per household on Marco Cloud,
  forgotten on sign-out) instead of going back to `solar.today` when you leave the page, and *Reset* starts over. A
  row with no entity, an entity that is not like `sensor.name`, or a unit with `{ } % #` says so and is left out;
  when no row is complete the YAML starts with an *EXAMPLE* line instead of quietly sending `solar.today`. Entities
  pasted in capitals are lowercased. Under *Values received*, a value not received for over a day is marked *Old* and
  one whose key the YAML does not send *Not in the YAML*, with a note that values stay until you clear them.

## [0.63.0] - 2026-12-11

### Added
- Motion alerts on the doorbell webhook (#62): send `"kind": "motion"` to `POST /api/hooks/doorbell` and the screens
  show the camera with a calmer look and the label *Motion* with the camera's name (or your own `label`), with no
  chime and for 20 seconds unless you say otherwise. Each alert has a priority (doorbell 10, motion 5, or your own
  `priority` from 0 to 100): a screen already showing a more important alert keeps it, and the answer lists that screen
  in `skipped`. A `dismiss` with a `kind` ends only that kind. The doorbell card has a *Test motion* button and a Home
  Assistant example. Self-hosted only for now: Marco Cloud answers these fields with a 400.

### Fixed
- *Rotating card* on a touch screen (#59): a quick tap right after a swipe, while the cards were still sliding, could
  open a row of the card that was leaving the screen, mostly on slower TVs and tablets. A tap during the slide now only
  finishes it.
- *Weather now* on a Custom screen (#61): *Feels like* shows on its own when *Wind and humidity* is off. Before, turning
  *Wind and humidity* off hid *Feels like* too.

## [0.62.1] - 2026-12-10

### Fixed
- Doorbell *Test* button (#57): the screens did play the camera live, but the admin's preview next to the button
  rang too and showed still pictures with no word, so the test looked broken. The preview never plays a ring live:
  it now says the screens play this camera live and it shows still pictures, and so does the doorbell card when its
  camera is MJPEG or go2rtc.
- Todoist subtasks now show under their parent task on the to-do lists, indented one step per level (#60). Google
  Tasks subtasks are nested the same way. A subtask whose parent is not shown (for example with the *Important* filter)
  shows as a normal task. Ticking a task on a touch screen also strikes through its subtasks, as Todoist and the Google
  Tasks app do, and the subtasks of a completed Google task no longer show as open.

## [0.62.0] - 2026-12-09

### Added
- Swipe a *Rotating card* on a touch screen (#59). With *Touch screen* on, a finger (or a mouse) moves it left or
  right to the next or previous card, and a tap on a dot goes to that card. Lists inside it still scroll up and down,
  and taps on the cards work as before. A swipe pauses the timer for the *Back by itself after* time. The new *Change
  only by swiping* option drops the timer, so a to-do list, the birthdays and the message can share one spot and change
  only when someone swipes. On a screen without touch nothing changes, and the timer stays.

### Fixed
- *Per person*: on a day with several holidays or birthdays, the shared line above the columns no longer runs past the
  card's edge. The chips that do not fit are left out whole, and the last one shortens its title.
- The *Camera* card's camera list in the screen editor (#57) now keeps the Marco camera you pick, on its own and inside
  a *Rotating card*. Before, it went back to "Choose a camera". The same slip also lost the HTML and CSS of the *Own HTML*
  card's examples.
- The doorbell webhook (#57) takes a Marco camera by its name too (`"camera": "Front door"`, any case), not only by its
  id. A camera it does not know gets an answer that lists the cameras it could use.

### Changed
- *Cameras* shows each camera's id, with a *Copy* button, for the doorbell webhook. The doorbell card shows the
  `"camera"` value of the chosen camera, and *API & webhooks* has a doorbell example with it.
- The doorbell plays an MJPEG or go2rtc Marco camera live on the screens that ring, while they ring, instead of a
  picture every few seconds. The still pictures stay until the video starts and come back if it cannot play. Home
  Assistant cameras and Marco Cloud keep the still pictures.

## [0.61.0] - 2026-12-08

### Added
- Todoist as a to-do source (#56), in every edition: *To-dos → Todoist* links an account with its API token (in
  Todoist: *Settings > Integrations > Developer*, *Copy API token*), then pick the projects to show, on the screen's
  to-do list or on each *To-do* card. Their open tasks show with their date, their time and a star for priority 1
  (the *Important* filter). A touch screen that may tick to-dos closes the task in Todoist too, and a second tap
  reopens it. A repeating task is not ticked: it moves to its next date right away, as in Todoist. The token stays on
  the server; the admin shows whose it is, with *Replace* and *Remove*. Replacing it with another account's token drops
  the old account's projects, and a picked project the account no longer has shows as *No longer in this account* so it
  can be unticked. Microsoft To Do is being retired for personal accounts in June 2027, so this is a place to move
  those lists to.
- *To-dos*: *Allow ticking by touching this screen* now sits on the Todoist card, after the To Do and Google Tasks
  cards, and its hint names every source on the page.
- *Status* lists the Microsoft To Do, Google Tasks and Todoist lists that are read, with the last error of each.
- A Home page you can arrange (#58): *Customize* at the bottom of *Home* lets you drag the cards by their handle (with
  a mouse or a finger), move them with the arrows, make each one half or a full row and hide the ones you never look
  at. New cards to add: *Shortcuts* (big buttons to the pages you use most), *Redeem a reward*, *Give or take stars*,
  *Add a to-do* and *Rewards asked for*, so the everyday things are one tap away. The family cards show only while
  Family is on. *Done* saves it on the server, so Home is the same on your phone and your computer; *Reset* brings
  back the usual Home, which is also what you get until you change it.
- Cameras without Home Assistant (#57): *Admin → Cameras* adds cameras with a name, a type and an address. *Photo*
  takes a JPEG picture every 2 to 60 seconds, *MJPEG* shares one connection to the camera with every screen, and
  *go2rtc* plays the video on the screen straight from go2rtc, which is also how RTSP cameras and UniFi Protect work.
  An optional user name and password stay on the server and go only to that camera. *Test* checks the address. The
  *Camera* card of Custom screens and the doorbell can use these cameras, also with Home Assistant off. Pictures are
  only fetched while a screen shows them, never on a private screen, and by default only for screens on the home
  network, live go2rtc video included. Marco Cloud takes *Photo* cameras on public `https` addresses. go2rtc needs
  `api: origin: "*"` for screens to play its video; *Test* says when your browser cannot open it. Cameras that take
  the password in the address (Reolink) keep it in the password field instead.

## [0.60.0] - 2026-12-08

### Added
- *Screen care* in each screen's settings, for screens that are on all day (image retention on IPS panels, burn-in
  on OLED), all off by default: *Pixel shift* moves the whole screen a few pixels every 3 minutes (*Soft*, *Normal*
  or *Strong*); *Refresh sweep* fades slowly through solid colours for a while, daily or every few hours, with *Try
  now*; *Black at night* turns the screen fully black between two times (a tap wakes a touch screen); *Dim fixed
  parts* lowers the big clocks, the calendar lines and the card edges a little.

## [0.59.0] - 2026-12-06

### Added
- Touch screens, the last part (#51):
  - The notes of Google, iCal and Outlook events now show when an event is opened on a touch screen, as Marco's own
    events' notes already did. They come as plain text: formatting and links are not kept, the "join the meeting"
    part of Teams, Zoom and Google Meet invitations is left out, and long notes are cut at 1000 characters. Each
    calendar has *Show notes on touch screens* in *Calendars* (on), to keep a work calendar's notes off the screens.
    Notes never show while a screen is private, and screens without touch no longer get them at all.
  - A Custom card that has more than fits opens large with a tap: the whole message or announcement, every task of a
    to-do list, every countdown and upcoming birthday, the agenda, *Today*, *Per person* and *Next event* as a list
    of days, today's and the week's meals, today's chores, the family with their stars, the stars, the rewards, a
    value, and the prices of the crypto, currency and stocks cards. In the large view an event, a countdown or a
    birthday opens as on the card. What a card already does with a tap stays as it was: ticking routines, chores and
    to-dos, redeeming rewards, the Home Assistant controls and buttons, the forecast days, the news and the photos.
    Clocks, images, videos and web cards never open. Like everything else, it closes by itself after *Back by itself
    after*.
- A goal for each kid (#53): the reward they are saving for, picked in *Family → Members* (*Saving for*), on the
  family page or on the kid's own phone page (*Make it my goal*). The kids cards and the Custom *Members*, *Points*
  and *Rewards* cards show it with its emoji, a bar and how many stars are still missing (a check once there are
  enough), and *All rewards* marks it with 🎯 on that kid's bar. It clears once the reward is redeemed.
- Asking for a reward from a phone (#53): on the kid's own page, or on the family page when phones may not redeem, a
  kid with enough stars taps *Ask for it*. Nothing is taken until a grown-up approves it in *Family → Rewards →
  Rewards asked for* (or on the family page when it may redeem); declining changes nothing. The history says it was
  asked for and who approved it, the screens show ⏳ on that reward, and a request goes by itself after 7 days. On
  by default, off with *Let kids ask for a reward from a phone*.

### Changed
- *All rewards* on the *Rewards* card (#53): each kid's bar says how many stars are still missing for that reward
  ("12 ⭐ to go") instead of repeating the kid's total, and a tall card with many rewards keeps its columns while it
  grows, so it fills the card instead of leaving space below.

## [0.58.1] - 2026-12-05

### Fixed
- *Vídeos*: the blocks of the section have their space between them, as in the gallery, and a video that starts
  dark (a fade-in, a loading screen) gets a thumbnail from later in the video instead of a black one.

## [0.58.0] - 2026-12-05

### Added
- Catalan (Català) in the admin, the screens, the family and member pages. A Catalan text that is still missing
  shows the Spanish one.
- Videos (self-hosted only): a *Vídeos* section next to the gallery to upload MP4, MOV or WebM files (up to 2 GB
  each, by dragging them in), a new *Vídeos* layout that plays them one after another on the whole screen, and a
  *Vídeo* card for Custom screens. Videos can also come from Immich albums. Each screen or card picks its videos,
  the order and the fit, and whether they play with sound (off by default) and how loud. Some TVs only allow sound
  after someone touches the screen; until then the video plays muted. MP4 (H.264) plays on every TV.

## [0.57.0] - 2026-12-04

### Added
- *All rewards* on the Custom *Rewards* card (#53): every reward once, with a thin bar per kid showing how close
  each one is and a check when they have enough. It grows with its box, scrolls on a touch screen, and on other
  screens shows what fits with "+N more". Pick it under *Show* in the card's settings.
- Redeeming rewards on a touch screen (#53), off unless turned on in *Family → Rewards*: tap a reward on the
  *All rewards* card, pick who it is for and confirm. Only kids with enough stars can be picked, nothing is spent
  before the confirmation, and the history says which screen it was.

## [0.56.1] - 2026-12-02

### Fixed
- To-dos could not be ticked on a screen that had *Touch screen* on from before 0.56 (#51): ticking routines, chores
  and to-dos now follows *Touch screen* by itself, with no need to turn it off and on. The Home Assistant controls
  and buttons of a Custom screen still keep their own switch, so they never start working by surprise.
- Marco's own to-dos (typed in the admin or added from a phone) can be ticked on a touch screen too, not only
  Microsoft To Do and Google Tasks.

## [0.56.0] - 2026-12-02

### Added
- Touch screens, part 5 (#51): turning *Touch screen* on or off in the screen's settings now turns on or off every
  touch feature of that screen with it: ticking routines, chores and to-dos, and the buttons and Home Assistant
  controls of a Custom screen. Each can still be turned off in its own section, and screens set up before stay as
  they are until the switch is changed.
- *Back by itself after* (1, 2, 5 or 10 minutes) under *Touch screen*: how long without a touch before what is open
  closes and the calendars and lists go back. 2 minutes, as before, unless changed.
- A filter on the kids screens (#53): with touch on, a button next to the times of day on the *Routines* layout and
  on the Custom *Routines* card shows or hides the done ones, shows what a grown-up skipped today, and picks whose
  cards show. It goes back to everything after a while without a touch.

### Changed
- What looks pressed under a finger is the same everywhere: routines, chores, to-dos, the time of day buttons, the
  Custom screen's buttons and controls, events, days and the sheets' buttons.

## [0.55.0] - 2026-12-02

### Added
- Touch screens, part 4 (#51), with *Touch screen* on:
  - Long lists scroll instead of being cut: the middle of the side panel (message, to-dos, countdowns, the small
    agenda), the *Per person* and *Board* columns, and the Custom *Agenda* and *To-do* cards. They are faded at the
    end that has more, and go back to the top after 2 minutes without a touch.
  - Tap a day of the forecast to see it in large type with its hours, every 3 hours.
  - Tap the news headline to read it whole with its summary; arrows go to the other headlines.
  - Tap the photo of the *Photo frame* layout or a Custom *Photo* card to see all of it, with its day and place.
- The weather sent to the screens has each forecast day's hours (every 3 hours), for the days the source gives hours.

## [0.54.0] - 2026-12-01

### Added
- Kids screens on a touch screen (#53, after Skylight's Routines): buttons on top show or hide each time of day
  (*Morning*, *Afternoon*, *Evening*, *Any time*) and the *Chores* on every card at once, each with what is left
  (red when a chore is late). When the whole day does not fit, the times of day that are not now hide by themselves.
  What a tap chose stays until nobody has touched the screen for a while.
- Nothing is cut off with "+1 more" on a touch screen any more: a list that is still too long scrolls with a finger,
  faded at the end that has more, and goes back to the top after a while. The same goes for the Custom screen's
  *Today's chores* card.
- The progress of the day as a ring around each kid's face.
- *Family* > *Routines*: typing a name picks an emoji for a routine or chore that still has the default ⭐ (🪥 for
  teeth, 🛏️ for the bed, 🐕 for the dog, in the seven languages), and *Pick an emoji from the name* does it for the
  ones that already exist.

### Changed
- The Custom screen's *Up for grabs* card looks like the one on the *Routines* layout: 🙋 and its name on top, no
  face on each row.
- On a screen without touch, the rows of a busy card move closer together before any of them is dropped.

### Fixed
- A chore up for grabs done by a kid showed an empty label beside it on that kid's card.
- The names on the Custom screen's *Today's chores* card were hard to read on the dark theme.

## [0.53.0] - 2026-11-30

### Added
- An *Up for grabs* card for Custom screens (#53), in *Family and home*: today's chores up for grabs, open ones
  first, done ones with the face of whoever did it. *People* limits it to the chores those people may do, and *Show
  the ones done* hides them. A tap asks "Who did it?". With this card on a screen, *Today's chores* leaves
  them out.

## [0.52.0] - 2026-11-30

### Added
- *Family* > *Routines* > *Chores* (#53, after Skylight and ChoreOps): jobs apart from the routines, with no time of
  day. Besides *Take turns* and *Up for grabs* there is *One person*, and each chore says how it comes back:
  - *On its days*, with an optional time it is due by. One nobody did stays on the list, marked late, until its next
    day.
  - *When it's done*: right away, after a while (15 minutes to a week) or when a grown-up says so. With *Right away*
    a dishwasher taken in turns can come up twice in a day, the next kid's turn ready as soon as the first one ticks it.
  - *Once*, on a day, and late after it until it is done (at most 30 days).
- Parent controls in the *Today* lines: *Skip this turn* (no stars, it does not count, the turn moves on), give the
  turn to someone else, *It can be done again* for a chore that waits for a grown-up, and skipping a routine for the
  day. Unskipping undoes it.
- On the *Routines* layout each person's chores have a section of their own under the routines. A late chore says so
  in red, one due later today says by when, a chore that comes back says when, and a done turn says "Alex finished ·
  Sam's turn next". The *Up for grabs* card comes first, and one that is done moves to the card of whoever did it.
  *Access* has *Show the up for grabs chores* to turn them off for a screen. The family page lists the chores apart
  too.
- The Custom screen's *Today's chores* card shows the chores up for grabs, and a tap asks "Who did it?".

### Changed
- Chores taken in turns or up for grabs no longer have a time of day: they are in the *Chores* section.

## [0.51.0] - 2026-11-30

### Added
- *Family* > *Routines* > *Shared chores* (#53): chores the kids share, in two kinds.
  - *Take turns*: the people in order and who starts. The chore shows in the list of whoever's turn it is and, once
    done, the turn goes to the next one. The turn follows who did it, not the calendar. On the *Routines* layout and the
    family page a done turn says whose turn is next, and the admin's *Today* line says whose turn it is. Ticking it
    there for someone else gives them today's turn and its stars.
  - *Up for grabs*: optional chores and who may do them. The first kid to do one gets the stars and it is gone for the
    others; a second kid gets "Someone else already did it". They never count toward anyone's routines. The *Routines*
    layout shows them in a card of their own and the *Family* layout under the people. On a touch screen a tap asks
    "Who did it?" with the people of that screen, and on the family page they are at the end of each person's list.
- A TV with *Allow ticking by touching this screen* only ticks shared chores for the people it shows.

## [0.50.0] - 2026-11-30

### Added
- *Touch screen*, part 3 (#51): on the *Agenda* layout, arrows over the days move the agenda a week back or ahead and
  *Today* comes back. The events of those days are read when needed, open like today's, and the agenda goes back to
  today by itself after 2 minutes without a touch.
- *Family* > *Routines* (#53): the copy button on a routine gives other people their own copy in one step, with the same
  time of day, days and stars. Each copy is independent: change one later and the others stay as they are.

### Changed
- "TV" and "screen" in the admin now say "device" where they mean the thing that shows a screen (#54, #55): *Carousels*
  says it shows screens in a loop on one connected device, the *Home* page and *Connected devices* say "No device
  connected right now", and the delete dialogs speak of devices paired with the screen or carousel.

## [0.49.1] - 2026-11-26

### Fixed
- *To-dos*: with no Microsoft or Google account linked, the *Microsoft To Do lists* and *Google Tasks lists* cards
  said so in Spanish whatever the admin's language.

## [0.49.0] - 2026-11-26

### Added
- *Touch screen*, part 2 (#51): with it on, the lists open what they show, as the month already did. Tap an event in
  the agenda (the *Agenda* layout or view, the agenda next to the clock of *Left / right* and *Big time*), on the
  *Today* layout (the next event, the all-day chips and the hour by hour line, where short events are now at least a
  finger high), in the *Per person* columns, on the *Board*, the next event of *Photo frame* and the pills under the
  clock to see it in large type. A day's heading in the agenda, *Per person* and the *Board* lists that day's events.
  A countdown opens its day and the days left, and a birthday also the age it turns when it is known. The Custom cards
  *Agenda*, *Today hour by hour*, *Per person*, *Next event*, *Today’s highlights*, *Countdowns* and *Upcoming
  birthdays* do the same. The night view takes no taps, a swipe never opens anything, and a private screen shows
  "Busy" events with their time only. With *Touch screen* off nothing changes.
- *To-dos* > *Google Tasks lists* also shows on Marco Cloud when the server turns it on for the account
  (`features.googleTasks`); self-hosted servers keep showing it with Google Calendar as before.

## [0.48.0] - 2026-11-26

### Added
- *Touch screen* in each screen's settings (*Screen settings* > *General*), off by default so TVs do not change. With
  it on, the month, *Two weeks* and week calendars (also the calendar cards of Custom screens) respond to touch: tap
  an event to see it in large type (title, day and time, its calendar, the place and notes when it has them), tap a
  day or its *+N more* to list all of its events, and use the arrows and *Today* next to the month name to go to
  another month (by two weeks or a week in those views). After 2 minutes without a touch the calendar is back on
  today. A carousel holds the screen meanwhile, a swipe never opens an event, and while the screen is private a
  "Busy" event shows only its time. This is the first part of general touch support (#51, thanks @afernandez2000).

### Fixed
- Polish: three hints still named *Connected devices* by its old name.

## [0.47.0] - 2026-11-26

### Added
- *Meals* > *Mealie*: the week's meals can come from a [Mealie](https://mealie.io) server (2.0 or newer). Per day and
  meal, Mealie's plan replaces Marco's own; meals Mealie has nothing for keep Marco's week or template. Sides, drinks
  and desserts are added after the day's dinner. With *Show the dinner's photo* (on by default) the *Today's meals*
  card and the Family kids layout show the dinner recipe's picture. The API token stays on the server and is only
  sent to the address it was saved for; *Test connection* shows Mealie's version and the meals of the next two weeks
  (#50, thanks @grantwarfield).

### Changed
- *Connected screens* is now *Connected devices*: it lists the TVs, tablets and kiosks that show a screen, while a
  screen is a set of settings that several devices can show and a carousel can rotate. The *Screens* page says so in
  one line (#52, thanks @joshtbernstein).
- The README is a short overview now. The detail moved to [docs/INSTALL.md](docs/INSTALL.md),
  [docs/GUIDE.md](docs/GUIDE.md), [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) and
  [docs/CONFIGURATION.md](docs/CONFIGURATION.md), and the release package includes them.

## [0.46.0] - 2026-11-23

### Added
- German: every admin and family page text, the screen's words, dates and numbers, weather descriptions, private mode
  titles, backup summaries, the pairing and welcome screens, the setup wizard and the demo (`npm run demo -- --lang de`).
  Long dates read "Montag, 12. Oktober". The translation is ours: reviews and corrections from native speakers are
  very welcome (see *Adding a language* in CONTRIBUTING.md).
- Icon rules and the emoji search: German keywords. Existing installs get them once on the next start; rules you
  changed keep your emoji and your own keywords, and nothing is removed. Searches treat "ß" and "ss" alike.
- Holidays: German names for the holidays of the German Google feed, and vacation rental and birthday titles in German
  are recognised.

## [0.45.2] - 2026-11-22

### Changed
- With *Show photo author / title* on, a gallery photo whose name a camera or phone gave it (`IMG_20190812_183012`,
  `PXL_…`, `DSC01234`, `Screenshot_…`) no longer shows that name as its title; names you wrote still show. The day in
  such a name is what *Show the date the photo was taken* shows (#49).

## [0.45.1] - 2026-11-21

### Fixed
- The background photo caption (author, title, and the date from 0.45.0) now shows on *Photo frame* screens and on
  Custom screens with the photo behind the whole screen; those layouts hid it. It is also larger and easier to read,
  and on a Custom screen's *Photo* card with *Caption* on, the date follows the title when *Show the date the photo
  was taken* is on (#49).

## [0.45.0] - 2026-11-21

### Added
- *Background > Background photos* > *Show the date the photo was taken*: the caption shows the day each photo was
  taken, on its own or after the title. Gallery photos are still stored without their metadata, so the day is read
  from the photo's EXIF while it is uploaded (or from a camera-style name such as `IMG_20190812_183012.jpg`) and kept
  apart; photos uploaded before this version only get it from their name. Immich photos use Immich's date (#49,
  thanks to @Szendy).

## [0.44.1] - 2026-11-20

### Fixed
- *To-do > Google Tasks lists* only shows on self-hosted servers (Marco Cloud links Google accounts for calendars only).

## [0.44.0] - 2026-11-20

### Added
- Google Tasks on the to-do list (self-hosted): *To-do > Google Tasks lists* links a Google account with access to
  its task lists (an account already linked for its calendars asks once more), and the lists you tick show their open
  tasks next to the typed ones, with their due date, read every 5 minutes. With *Allow ticking by touching this
  screen* on, a task tapped on a touch screen is marked done in Google Tasks too. It needs the Google Tasks API
  enabled in the server's Google Cloud project; the admin says when it is off (README, *Google Tasks*).

## [0.43.2] - 2026-11-20

### Added
- *News > RSS feeds* > *Test* warns when the feed's newest story is more than 30 days old, so a feed that stopped
  being updated (CNN's old `rss.cnn.com` feeds, for example, last changed in 2023) no longer looks like it works.

## [0.43.1] - 2026-11-17

### Added
- *Month* card on Custom screens: *Month and year at the top* can be turned off, so the calendar fills the whole card.
  With *Calendar legend* on, the legend keeps its line; with both off there is no heading at all (#48, thanks to
  @aswormboy).

## [0.43.0] - 2026-11-16

### Added
- *Background > Background photos* with *My gallery* can show only the photos you pick: *Gallery photos* > *Only the
  chosen ones*. Pick a single photo for a background that never changes, for example as the default when no special
  background applies (#47, thanks to @aswormboy). Photo cards with photos of their own (*Its own*) have the same
  option. A screen's displays can only load the photos it actually shows.
- *Digital clock* on Custom screens: *Date position* > *At the side* puts the date next to the time, so a wide, short
  card holds a much larger time (about 20 % larger in a 12x4 card, 40 % in a full-width one). Where that would make the
  time smaller, the date stays under it (#48).

### Changed
- The digital clock now fills its card: its size is measured against the card instead of estimated, so the time is
  up to 30 % larger in the same box, and with *Card* > *No card* it uses the extra room too (#48).
  *Text size* below 100 % still makes it smaller.

## [0.42.0] - 2026-11-13

### Added
- A special background (*Background > Special backgrounds*) can have its own *Change photo every*, so a date, a date
  range or an event can go through an album or gallery photos every hour, for example, while it lasts (#45, thanks to
  @aswormboy). *As usual* keeps the screen's normal interval. Photo cards on Custom screens follow it too.
- `marco kiosk` opens the kiosk again from a terminal on the Pi or over SSH, after *Exit kiosk* or whenever it is
  closed; `marco kiosk stop` closes it (#44). `marco status` says how to start it when it is not running.
- With three or more special backgrounds or icon rules, a rule's number is a list of positions: pick one and the rule
  moves there in one step, instead of tapping the arrows again and again (#45).

### Fixed
- Installs updated from 0.40 never got the "Marco" entry in the Pi menu that opens the kiosk again. The kiosk now adds
  it at login when it is missing (#44).
- Memory: a calendar's cached event lists are dropped as soon as its feed changes, instead of keeping up to 30 old
  generations, each able to hold the whole downloaded feed. Time zone names from a feed no longer keep that feed in
  memory either. An unchanged feed is not parsed or written to disk again. On a 128 MB heap with a 3 MB feed, memory
  now stays flat where it ran out before (#46, thanks to @emdeex for the analysis).

## [0.41.0] - 2026-11-09

### Added
- *Exit kiosk* and *Shut down* cards in the Navigation group of Custom screens, for a Raspberry Pi that runs Marco and
  shows it on its own touch screen (#44, thanks to @Szendy). Two taps close the full screen browser and leave the Pi's
  desktop (the kiosk comes back at the next login or restart), or power the Pi off. The screen needs *Allow touch on
  the screen*.
- *Shut down* is off by default. Turn it on with `--power-button` when installing or with `sudo marco power on`
  later; until then the card says how. Restart the Pi once after updating so the kiosk picks up the change.
- New health feature `kioskPower`. Marco Cloud does not offer it.

### Security
- The cards only work from the kiosk browser on the computer that runs Marco: the request has to come straight from
  that computer (not through a proxy) and carry a key that only the kiosk script hands to the page. The screen must
  show that card at that moment and not be private. Every accepted request goes to the activity log.
- The server never runs a command itself. It leaves a request in `/run/marco` (emptied at every restart); a root
  systemd unit, installed only when *Shut down* is turned on, runs a fixed power-off. Nothing in the request is read.

## [0.40.0] - 2026-11-08

### Added
- *Birthdays > Import contacts* reads birthdays from a contacts file (.vcf) exported from Google Contacts, iCloud,
  Outlook or a phone (#43, thanks to @emdeex). The file is read in the browser and never uploaded. A preview shows
  who is new, who is already in the list and who has no birthday, and you pick who to add. Years that are missing or
  are placeholders (such as 1604) are left out, and names are matched ignoring case and accents.
- Adding a Google Calendar secret iCal address shows a note: Google leaves the Google Contacts birthdays out of it,
  and the note links to *Import contacts* and, where the server offers it, to linking a Google account.

### Changed
- A linked Google account shows Google Contacts birthdays as birthdays, with the birthday emoji and a tidied name.
  When the same person and day are already in Marco's own list, only one appears. Anniversaries and other dates from
  Contacts stay ordinary events. On a private screen, a calendar shown as busy shows them as busy time like the rest.

## [0.39.0] - 2026-11-07

### Added
- Commute times show "Google Maps" next to them, on the *Trayectos* widget and in every *Trayectos* card design, as
  Google asks when its times are shown without a Google map. It stays legible in light, dark and glass cards.

### Changed
- The Google Maps key hints ask for the Routes API: Google no longer lets new projects turn on the Directions API.
  A key that already has the Directions API keeps working.
- *Probar* says when it was used too often and asks to wait a minute.

## [0.38.0] - 2026-11-06

### Added
- *Trayectos* widget: live travel times from Google Maps by car, public transport, bike or on foot, with the traffic
  delay, the arrival time and the main road (#42, thanks to @mfrederick903). It needs a Google Maps API key, saved
  only on the server and never shown again; the server can also read it from `GOOGLE_MAPS_API_KEY`.
- *Trayectos* card for Personalizado screens, in four designs: one route large, a list (or columns in a wide box),
  one line per route, and the time alone. *Automático* picks one from the card's size and its number of routes. It
  follows the data cards' glass, theme, text size and sidebar looks.
- Each route can have its own days and hours; outside them it is not asked for.
- New opt-in health feature `commute`. Marco Cloud does not offer it.

### Security
- Screens never receive the addresses of a route, only its name, mode and times. A screen asks for the times of a
  widget or card it shows, by id; the routes and the refresh come from the saved settings, so a display link cannot
  spend the owner's Google key on other routes. Nothing is asked while the screen is private.
- Google is asked at most every 10 minutes per route, backs off after errors, and *Probar* can be used once a minute
  per route. The key never appears in answers, errors or logs. A screen file leaves the card's addresses out.

## [0.37.0] - 2026-11-06

### Added
- The Personalizado photo card and the sidebar's photo (*Relleno de la barra: Foto*) can have photos of their own
  (#41). Choose *Fotos: Propias* in the editor to pick the source (Stock, Mi galería, Mezcla or an Immich album), the
  order (random, newest first, by name) and *Fondos especiales* for certain days or birthdays, the same choices as the
  screen's *Fondo*. *Como el Fondo de la pantalla* stays the default, so saved screens look the same. Immich is only
  offered where it is available.
- *Efecto del tiempo* for a photo card and the sidebar photo. On a card it is off by default and draws light rain or
  snow (with *Realista* also fog and sun) over that card only. It is not drawn with *Ahorro*, `?lite=1` or when the
  device asks for less motion. The sidebar photo uses the same effect as the Modern photo.
- `GET /api/photos?for=<card id>|sidebar`: the photos of one photo card or of the sidebar, read from its saved
  settings on the server. New health feature `photoSources`.

### Changed
- Gallery photos and Immich albums used only by a photo card or the sidebar now load on that screen's displays, a
  gallery change reaches those screens, and a special background on a card changes its photo within a minute.
- *Fondo* says when the sidebar or a photo card of the screen has photos of its own.

## [0.36.0] - 2026-11-06

### Changed
- The Personalizado photo card always goes behind the other cards, so any card can be placed over it. The *Detrás de
  las otras tarjetas* switch is gone; screens saved with it off look the same. A new card first looks for room with
  no photo under it.
- A photo card in the sidebar fills the whole sidebar behind its cards and takes no place in the stack, so cards can
  be stacked over it. Only one photo can fill the sidebar; a second one moves to the main area. While it is there,
  the sidebar's own *Relleno* is not drawn, and it comes back when the card leaves.

### Added
- The photo card can change its photo every 10 seconds up to once a day (30 min, 1 h, 3 h, 24 h and more), the same
  steps as the screen's *Fondo* (#41).
- The sidebar's own photo (*Relleno de la barra: Foto*) has its own interval and *Oscurecer foto* (#41).

### Fixed
- Cards over a photo that reaches the edge of the screen now have the same margin on both sides of the photo (#41).
  The cards have to span all of the photo's columns.
- A photo that fails to load is retried within a minute instead of waiting for the next change.

## [0.35.0] - 2026-11-05

### Added
- *Descargar ahora* on each calendar row of *Estado*, and *Descargar todos* in its header (#37). They download iCal,
  Google and Microsoft calendars right away instead of waiting for the next automatic fetch, and the table shows the
  result at once. To protect calendar servers, each calendar can be downloaded by hand once a minute and *Descargar
  todos* once every two minutes; the server enforces it, and the wait shows next to the button. Displays get the
  changed events straight away.
- *Días que se muestran* in *Calendarios > Vista del calendario* (#39): choose which weekdays the month and week grids
  show, with quick buttons *Todos los días*, *Lunes a viernes* and *Fin de semana*. Hidden days take no column, so the
  other days get wider. A multi-day event that crosses a hidden day is one bar over the shown days it touches. It also
  works in the layouts built on the month grid, and the Personalizado month and week cards have their own setting.
  Display URL parameter: `?weekdays=1,2,3,4,5`. All seven days stay the default.
- *Pantallas táctiles* on carousels (#40): *Deslizar para cambiar de pantalla* on every layout (Classic, Modern, Kids,
  Personalizado), *Mantener pulsado para pausar* while a finger is held down, and *Puntos de posición* at the bottom,
  only on touch screens or always. All off by default. The first touch on a dimmed screen only wakes it.
- *Durante el modo noche* per screen (#38): *Atenuar* (as before, the default), *Vista de mesilla* (the clock alone,
  the agenda, or one to four weeks, in dim bedside colours, whatever the screen's layout) or *En negro*. A black screen
  still shows a doorbell ring or an announcement at low brightness with *Despertar con el timbre y los avisos* on.
  The *Mesilla* layout stays in the list.

### Fixed
- A swipe that starts on a To Do task or a chore no longer also ticks it.
- The *Mesilla* layout uses its late-night colours when night mode is turned on by command, so the screen is not
  dimmed twice.

## [0.34.1] - 2026-11-05

### Fixed
- *Mostrar fotos de fondo* (Fondo) on a Personalizado screen now does what it says. The screen follows the editor's
  own *Fondo* (Foto, Animado or Color), so turning the switch off left the photo on. The switch now shows and changes
  that setting: off takes the photo off the screen and out of the sidebar, on puts it behind the whole screen.
- The editor's *Fotos* card no longer disappears from the list and the search when the page's Fondo is Foto. It is
  shown locked, with what to change.

## [0.34.0] - 2026-11-05

### Added
- *Oscurecer foto* for photo cards on Personalizado screens (#36): a shade over the photo, from 0 to 60 %, so the cards
  placed over a bright photo stay easy to read.
- *Hasta el borde de la pantalla* for photo cards (#36): square corners, and the photo reaches the edge of the screen
  on the sides where its box touches it, like the photo of the Modern design. Only in the main area.

## [0.33.0] - 2026-11-05

### Added
- *Detrás de las otras tarjetas* for photo cards on Personalizado screens (#36): the photo takes no room on the grid,
  so the clock, the weather or any other card can be placed over it. Turned off again, the photo moves to the nearest
  free spot, or stays behind when there is none.
- The clock's *Posición* and *Tamaño* in Fecha y hora (#36): on the left, in the centre or on the right of the panel,
  with the date and the notes under it, and from 60 % to 160 % of the layout's size. It never gets wider than its
  panel. *Automática* and 100 % keep the look it always had.

### Fixed
- A custom date pattern (Fecha y hora, *Personalizado*) is now saved. The admin sent it with the household's
  settings, where the server dropped it, so the screen kept the default pattern.

## [0.32.0] - 2026-11-03

### Added
- The *Valor* widget (#34): values pushed to `/api/hooks/values` on the Modern and Classic layouts, not only on
  Personalizado screens. 1 to 6 keys, each with the Valor card's name, unit, decimals and emoji, and *En gris pasados*.
  One key is drawn large and several as a list, for example `🚗 Car 1  43 %` and `🚙 Car 2  23 %`. It goes in a
  corner, the side column, the whole screen or a Personalizado widget card, like the other widgets. A screen only
  receives the keys of the widgets placed on it, and none while it is private.

## [0.31.0] - 2026-11-03

### Added
- *Fondo de los eventos* (#32): how much an event's background covers the photo behind it in the month and week
  grids. *Suave* is the look it always had, *Más opaco* covers more and writes the time in the text colour, and
  *Sólido* fills each event with its calendar colour. It is in Calendarios for the screen's calendar and in the month
  and week cards for each card on its own.

## [0.30.2] - 2026-11-01

### Fixed
- Month view on the 1st of a month: the today mark showed a blank circle. The month name in it (*Nov*) was drawn in
  the accent colour on the accent circle and did not fit. It is now white on a pill wide enough for the name.

## [0.30.1] - 2026-11-01

### Fixed
- A *Foto* card on a screen with no photo slideshow behind it (an *Ambiente* or plain background) went round the same
  twenty photos: only the slideshow asked for the next batch. The card now asks for it once it has shown every photo
  of the batch, so it goes through the whole gallery (in the gallery's order, or shuffled).

## [0.30.0] - 2026-11-01

### Added
- *Eventos pasados* (#32): how faded the events that have already ended are, *Atenuados* (the look it always had),
  *Un poco* or *Normales*. It is in Calendarios for the screen's calendar and in the month, week, agenda and *Hoy*
  cards for each card on its own. Their titles stay easy to read over a photo or a bright background.

### Fixed
- *Próximo evento* in a tall narrow box: a short title (one or two words) was held small by the width and sat as a
  small block in the middle of the card. It now breaks between words, on up to three lines, and grows with the box.

## [0.29.1] - 2026-10-31

### Changed
- The *Segundo sensor* of the Entidad and Indicador cards can also be a lock, a cover, an alarm, a person or a tracker
  (#28), for example the fuel and whether the car is locked (`74 % / Locked`). It is only shown, never a control.

## [0.29.0] - 2026-10-30

### Added
- A *Segundo sensor* on the Indicador card (#28), as on the Entidad card: its value after the number, for example the
  charge and the range left (`80 % / 320 km`). On a narrow line with no room for it, the number keeps its size and
  the second value is left out.

### Changed
- Two cells high, the Reloj digital keeps its date (under the time when it does not fit beside it) and the Tiempo
  ahora, four cells wide or more, keeps the sky, the high and low, the place and the details beside the temperature
  (#31). Before, both showed only the time or the temperature until three cells high.
- The Comidas de hoy and Menú de la semana cards can be three cells wide (#31); they needed four and six.

## [0.28.0] - 2026-10-29

### Changed
- The Cuentas atrás card can be two cells wide (#30); it needed four. Narrow, each countdown takes two lines: the
  name, and under it the days left in short ("12 días").

## [0.27.0] - 2026-10-29

### Added
- *Líneas de la cuadrícula* for the month and week calendars (#29): *Suaves* (as before), *Marcadas* or *Fuertes*,
  and a colour of their own. In the Modern style, *Marcadas* and *Fuertes* also draw the lines between the days. It is
  in Calendarios for the screen's calendar, and on the month and week cards (the colour in the Estilo tab).

## [0.26.0] - 2026-10-29

### Added
- The Bolsa card can show one quote in large, with its curve under it or behind it, like Cripto's *Una en grande*.
  With several quotes they take turns.
- A *Moneda* for Bolsa: the number alone as before, dollars, euros or another ECB currency. Finnhub's prices are in
  dollars, and other currencies use the ECB rate of the day.
- *Mostrar* for Bolsa: the symbol and the name, only the name you gave each quote, or only the symbol.

## [0.25.1] - 2026-10-29

### Fixed
- The editor's widget search finds a card from its first letter: "gr" finds *Grupo*. Before, one or two letters
  had to be a whole word.

## [0.25.0] - 2026-10-29

### Added
- A *Segundo sensor* for the Entidad card (#28): a second value after the first on the same card, such as a
  temperature and a humidity (74 °F / 46.3 %). It is only shown, never switched from the screen.

### Changed
- A Rotativa can be four cells wide (#27). The hourly and daily forecasts now fit four cells wide too and show the
  hours or days that fit, so the Rotativa of the two forecasts no longer needs eight.

## [0.24.2] - 2026-10-28

### Fixed
- *Leyenda de calendarios* now also shows in the agenda view: a line over the days with each calendar's colour and
  name. Before, the switch was on but only the month view drew it. The Agenda card of a canvas screen has its own
  *Leyenda de calendarios* option, off for the cards you already have. The small agenda beside a big clock has none.

## [0.24.1] - 2026-10-28

### Changed
- Smaller Home Assistant cards (#26): an entity two cells wide keeps its icon (beside the name, or above it when the
  card is two cells high), and a small entity card at least two cells high shows the bar under it when you chose it.
  The Gauge on one line shows its icon before the name, and a Room card can be three cells wide.
- A number with no decimals of its own on the card shows as Home Assistant sends it, with at most one decimal
  (137 mi instead of 137.0 mi).

## [0.24.0] - 2026-10-28

### Added
- An *Icono* for the Entidad, Sensor and Indicador cards and for each row of a Habitación (#26): pick one of 32
  icons, among them a fuel pump and a car, or leave it on automatic.
- A battery's icon shows how much charge is left, and turns red at 20 % or under.

### Changed
- A battery sensor now has the battery icon instead of the lightning bolt, and its level is shown without decimals.

## [0.23.0] - 2026-10-27

### Added
- *Grupo* in the editor (#25), under *Content*: 2 to 4 cards in the space of one, in rows or in columns, without a
  Rotativa around it. Three one-row cards such as entities fit in two rows.

### Changed
- The cards of a group in rows may now get a little smaller than on their own, so a group needs less height (three
  one-row cards in two rows). This also applies to groups inside a Rotativa.

## [0.22.0] - 2026-10-27

### Added
- Up to 4 *HTML over the screen* per screen (#24), each with its own name and dates, so one can be for Christmas and
  another for Halloween. Those whose dates meet show together. The one you had becomes the first.
- Your own dates for each *Seasonal decoration* when it is on *Automatic* (#24): Christmas lights all of December
  only, say. The usual dates stay until you change them.

## [0.21.1] - 2026-10-27

### Changed
- *Halloween* decoration: a bigger cobweb in the bottom right corner, with a spider that now and then walks out along
  the bottom of the screen, takes a bite out of it and goes home. The bite heals a few seconds later. Lite mode and
  reduced motion keep the spider at home.

## [0.21.0] - 2026-10-27

### Added
- *HTML over the screen* (#24): your own HTML and CSS drawn over a whole screen, always or every year between two
  dates (1 December to 6 January, say). It sits in a sandboxed frame that runs no scripts, loads nothing but images
  and takes no taps, so the screen keeps working underneath. Private mode hides it. In *Screen → Settings*.
- *Seasonal decorations* (#24): a strand of lights along the top of the screen with a little snow at Christmas, bats
  and orange lights for Halloween, and some confetti for New Year. Pick one, or *Automatic* to follow the date. Lite
  mode and reduced motion keep the lights still. Off for every screen until you choose one.

## [0.20.1] - 2026-10-23

### Added
- *Late results notice* on the *Sports* card (#22): turn it off to hide the "Updated … ago" line.

### Changed
- Up to 8 *Rotating cards* on a screen, not 4 (#21). Their cards still count towards the screen's 48.

### Fixed
- A *Sports* card that follows a team no longer says "Updated … ago" most of the time (#22). Its results are asked
  hourly and its fixtures every few hours, but the card took them for late after 20 minutes; now each answer is late
  only when it is past its own refresh.

## [0.20.0] - 2026-10-23

### Added
- A group inside a *Rotating card* can hold a *Rotating card* of its own (#19). In a group's list of cards, *Add a
  rotating card to the group* adds one that shows its own cards one after another in its part of the space, with its
  own *Change every*, dots and a *Show* setting for each of its cards. So a 3×3 space can show a camera while someone
  moves and, while all is clear, three cards in rows, one of them cycling the forecast and the next hours. It goes
  one level deep: no groups and no other rotating card inside it. Each of its cards counts towards the screen's cards
  and Home Assistant entities, and the space can only be made as small as its largest card needs.
- *Transition* on the *Rotating card* (#21): *Fade* (as before), *Slide* (the new card slides in from the right while
  the old one slides out) or *None* (a cut).

### Changed
- Filters take several words at once (#14). In *Filtros*, the text of a rule can list several alternatives separated
  by commas, like `14u, 15u, 16u`: with *contiene* or *empieza por*, the rule hides, renames or styles an event when
  its title has any of them or starts with one. *Es exactamente* still takes the whole text, commas included. A
  rename with an empty *Replace with* removes each of them from the title. A rule whose whole text, comma included,
  is in the title (like `Smith, John`) works as before. The placeholder of the text says that commas work
  (not for *es exactamente*). A *contiene* or *empieza por* rule saved before with a comma in its text now also
  matches each of its parts.
- The *Gauge* card goes down to 2×1 on the fine grid (#9), as small as the *Sensor* card. At that size it shows the
  number and the thin bar under it in the colours of its thresholds; the unit stays when there is room for it and is
  left out when it would make the number too small, and the name is shown beside the number only when it fits whole.
  A *Rotating card* of a sensor and a gauge can now be 2×1 as well.

### Fixed
- A group of a *Rotating card* left with only its small *Rotating card* (its other card was a saved widget that
  was deleted) keeps it whole, with the *Show* setting of each of its cards, instead of keeping only its first card.
- A *Rotating card* fades again on a Raspberry Pi and other devices found to be slow (#21). The fade and the slide
  are cheap for the device, so only *Saver*, lite mode and a device set to reduce motion make it a cut now.
- A busy day of the calendar that pages through its events no longer flashes its other pages when the grid is drawn
  again (a new minute, an event that ends, a change of size): the page on show stays and keeps fading as it should.

## [0.19.5] - 2026-10-21

### Added
- A *Rotating card* can swap a whole space, not only one card (#19). *Add group* in its list of cards puts 2 to 4
  cards in the space of one, in rows or in columns, each with its own options and an equal part of the box (in its
  compact look when that part is small). The group has its own *Show* setting, so a 3×3 Rotating card can show a
  camera while someone moves and three entity cards while all is clear. The cards of a group count towards the
  cards and Home Assistant entities of the screen, and the Rotating card can only be made as small as its groups
  allow. A new template in the palette, *Swap a space with Home Assistant*, starts with a camera and a group of
  three entity cards.
- Binary sensors say what they mean (#20). Every Home Assistant device class now has its own words, as Home Assistant
  shows them, in every language: a plug *Plugged in* or *Unplugged*, a lock *Locked* or *Unlocked*, a door *Open* or
  *Closed*, presence *Home* or *Away*, smoke, gas and motion *Detected* or *Clear*, a battery *Low* or *Normal*, and so
  on for running, moving, tamper, update and the rest.
- *Text when active* and *Text when not* on the *Entity*, *Sensor* (binary sensors) and *Switch* cards, next to their
  colours: your own words for the two states, up to 24 characters, in every size and look. A *Room* card's binary
  sensor rows take them too. Empty keeps the words Home Assistant uses.

### Changed
- A motion, occupancy, sound or vibration sensor says *Detected* or *Clear*, as Home Assistant does (they said
  *Motion* / *No motion*, *Occupied* / *Clear* and the like before).

## [0.19.4] - 2026-10-21

### Fixed
- A *Photos* card on a *Personalizado* screen stayed black with the gallery as the photo source on every screen but
  the admin's own browser: on a private link or a paired device it asked for the photos without the screen's key, so
  the server refused them. It shows your photos now, like the background does.

## [0.19.3] - 2026-10-21

### Fixed
- Browsers and password managers no longer fill the account's email and password into key fields (the Spotify Client
  ID and Secret, the Home Assistant token, the Immich, weather and quotes keys): those fields are not a sign in
  anymore, and keys show as dots in a text field.
- Marco Cloud: connecting a Spotify account failed with "Spotify is not answering" on every try (#18).

### Added
- The Spotify page, on a server without an https address, has a guide to connect through an SSH tunnel from your
  computer, with the command ready to copy (this server's address and port): Spotify then comes back to the admin on
  its own and nothing has to be pasted.
- Night, day or auto on one screen from a family member's phone (#16). In *Family access*, the permission to switch
  between night, day and auto now has the same choice messages have: every screen or only the ones you pick. The
  phone lists those screens and switches all of them or just one, and the activity log names the screen. People
  saved before keep every screen.

### Changed
- A *Rotating card* is easier to make small, and can grow larger (#19). Its preset sizes now include *Mini* (4×4) when
  its cards allow it, the width and height go down to what its cards need (3×2 with an entity card and a camera, 3×1
  with a sensor and a gauge), with its cards in their compact look in a small box, and up to what the largest of its
  cards allows (it stopped at the smallest card's largest size). *Swap with Home Assistant* starts as small as the
  entity card instead of a wide box, also when dragged from the palette, and adding a card that needs more room grows
  the Rotating card in place, or says so when there is no room around it.

## [0.19.2] - 2026-10-20

### Added
- One card or another in the same place, depending on Home Assistant (#19). Each card inside a *Rotating card* now has
  its own *Show* setting, like any card on the screen: a card whose condition is not met is skipped, the same way an
  empty card is. With a motion sensor, for example, the hall light shows while all is clear and the camera when
  someone moves. When only one card is left the Rotating card stays on it with no dots, when none is left it is hidden,
  and a change of state switches the card at once instead of at the next turn. The Rotating card's settings say how to
  do it, and the *Home (Home Assistant)* group of the palette has *Swap with Home Assistant*: a Rotating card with an
  entity card and a camera, each with a condition ready for you to pick the entity. A condition can also read a value
  sent to Marco (*Depending on a value*), so this works on Marco Cloud too.

### Changed
- *Gauge* goes down to 3×1 on the grid (it stopped at 4×1, #9). At 3×1 the name and the number share one line with the
  thin bar under them, in the colours of its thresholds; when the name does not fit whole, the card shows the number
  and the bar alone, never a name cut to a few letters.

## [0.19.1] - 2026-10-20

### Changed
- The language picker is a menu now: the panel's sidebar and the setup wizard show the current language by its own
  name, and a click (or Enter, Space or the arrow keys) lists all six with the current one checked. It replaces the
  row of six buttons in the sidebar and the six cards on the wizard's first step, which no longer fit well on a phone.

## [0.19.0] - 2026-10-20

### Added
- Polish (#17): every admin and family page text, the screen's words, dates and numbers, weather descriptions, private
  mode titles, backup summaries, the pairing and welcome screens, the setup wizard and the demo, with Polish count
  forms ("1 ekran", "3 ekrany", "5 ekranów"). Long dates read "Poniedziałek, 12 października". The translation is
  ours: reviews and corrections from native speakers are very welcome (see *Adding a language* in CONTRIBUTING.md).
- Icon rules and the emoji search: Polish keywords (about 200 more keywords). Existing installs get them once on the
  next start; rules you changed keep your emoji and your own keywords, and nothing is removed.
- Holidays: a quick-add calendar for Poland, and holiday names from the Polish Google feed shown in every language.
- Vacation rental and birthday titles in Polish are recognised ("Niedostępne", "Rezerwacja", guest lines with "Gość",
  "Urodziny: Ania").
- *Family access* in *Family → Access*: each person of the household can get a dashboard of their own on the phone
  (`/my`), without the admin password. Add a person (optionally one of the family members), tick what they may do
  (send a message to all screens or to chosen ones, turn private mode on or off, switch night, day or auto mode on
  every screen, add to-dos, add events to the local calendar) and send them their private link, or show a code on
  one of the screens for two minutes: they type it on their phone, or scan the QR code next to it. Every phone that
  gets in is listed and can be removed alone; removing the person stops their link, phones and codes at once. Every
  action is checked on the server against what the person may do at that moment, and each one is in the activity log
  with their name. Codes only show on screens opened with their private link or paired, never on one in open display
  access mode. A person has at most 3 messages on the screens at once, and their messages never take down an
  announcement someone else sent. An export with private data keeps the people and their phones (#16).
- *Now playing* with Spotify (#18): a screen can show what someone is listening to on Spotify, the song (or podcast
  episode), the artist and the cover. On a *Custom* screen it is the *Now playing* card, with an optional thin
  progress bar that moves along with the song; on the other layouts it is *Now playing under the clock* in *Layout →
  Appearance*, one line under the date. Both are gone when nothing plays, and each card or screen picks the Spotify
  account it shows. Marco only reads what plays and never controls playback. Each household links its own Spotify app
  in the new *Spotify* page (Client ID and Client Secret from Spotify's developer dashboard, with the exact Redirect URI
  to register and a step-by-step guide); a server on plain http finishes the link with a pasted address. Spotify is
  asked at most every 10 seconds per account and only while a screen shows it, and covers come through the server.
  An account whose access was removed shows *Connect again* (it keeps its place on every screen) and a warning on the
  home page; a rotated Client Secret only asks for the new secret, never for a new sign in.

### Changed
- Search, keyword rules and screen addresses treat "ł" as "l", so "pilka" finds "piłka" and a screen called
  "Łazienka" gets the address "lazienka".
- Home Assistant: a switch or button whose name says door, gate or lock in Polish ("Brama", "Drzwi", "Zamek") asks
  for the owner's tick and two taps, and a valve named "gaz" is a gas valve.

## [0.18.1] - 2026-10-20

### Changed
- *Special backgrounds*: an event rule can look for several words at once, separated by commas (for example
  `14 @, 14u vs`), and matches when the title has any of them. The text can be up to 120 characters (#14).

## [0.18.0] - 2026-10-20

### Added
- Each to-do card has its own settings: which lists (all of them, or some of *Tasks typed in Marco* and the Microsoft
  To Do lists, shown with their account in the editor), a title (the usual one, the list's name when there is one
  list, or your own), an icon, and which tasks (all, only the important ones, or only those due today or overdue).
  A *Personalizado* screen can show up to four to-do cards, for example *Shopping* and *Chores* side by side. Classic
  screens get the same settings on the To-do page (#15).

## [0.17.1] - 2026-10-20

### Fixed
- Microsoft To Do lists showed no tasks: Microsoft refused the way Marco asked for them (HTTP 400). The tasks now load
  (#15). A list that can't be read now logs Microsoft's own error code.

## [0.17.0] - 2026-10-20

### Added
- *Special backgrounds* in *Background*: a screen can show other photos on some days. Each rule says when (an event
  today whose title has a word, for example "Christmas", optionally on some calendars only; a range of days every
  year, such as 1 to 31 December or 20 December to 6 January; a single day; someone's birthday) and which photos
  (some from the gallery, or an Immich album). The first rule that matches wins, and with none the screen keeps its
  normal background. Rules work with every layout, the photo card of *Personalizado* included, and privacy mode with
  *hide photos* still shows stock photos only. The screen changes photos within a minute when another rule takes
  over (#14).
- Microsoft To Do lists on the to-do list: pick one or more lists of a linked Microsoft account on the To-do page and
  their open tasks show on every screen with the to-do list, after the ones typed in Marco, with their due date and
  a star when important. They update every 5 minutes. On a screen where ticking by touch is on, a tap marks a task
  done in To Do as well (a second tap while it is still shown puts it back). Needs the delegated Microsoft Graph
  permission `Tasks.ReadWrite` in your Entra app. Accounts linked before keep their calendars and get a *Reconnect*
  button that signs in to the same account again, keeping its calendars and lists (#15).

## [0.16.10] - 2026-10-19

### Added
- *Colours by state* on Home Assistant cards: an Entidad card, a binary sensor (a door, a window, motion) and a
  switch can show their state in green, yellow or red, one colour when active (open, on, detected) and one when not,
  for example a door red when open and green when closed. *Automatic* keeps Home Assistant's own colours (#13).

## [0.16.9] - 2026-10-19

### Fixed
- *Colours by value* on a Home Assistant sensor now also colours the value in the small look (a row, or a card
  with the name above the value). Before, only the large value took the colour (#13).

## [0.16.8] - 2026-10-19

### Fixed
- The Docker image builds again. 0.16.7 failed with `Could not resolve './scripts/vite-preload.mjs'` on
  `docker compose up -d --build` (#12). Releases now check that the Docker image builds and starts before they go
  out.

## [0.16.7] - 2026-10-18

### Changed
- Screens open faster over a slow connection. A screen's private link now carries its settings (and on Marco Cloud
  its first weather, events, countdowns, photos and news), so it draws without waiting for them, with the same privacy
  rules as before. A paired TV asks for its settings and its first data at the same time instead of one after the
  other. The page also loads the 3D background and the fonts right away.
- While a screen is still on its way, it shows the time and the date instead of a black page.
- *Widgets*: the widget type is now a dropdown (Image, Web page, Electricity price, Currency), so every name reads in
  full in all five languages. Widget cards fold to one line, like the carousels: the name, the type and the screens
  and places that show it. They start folded, each one stays as you left it in this browser, a new widget opens
  unfolded and a widget with an error is always open. With more than 3 widgets a search box filters them by name,
  type or screen.

### Fixed
- The *Currency* widget with its curve behind the numbers: the curve now fills the card from edge to edge and down
  to the bottom, as the *Currency* card of the layout editor draws it. With one pair it shows the large rate with the
  curve behind it and the lowest and highest in the bottom corner (in a place too low for that, one row as before).

## [0.16.6] - 2026-10-18

### Added
- *Currency* (Divisas), a new card in *Data*: the exchange rate of 1 to 6 currency pairs, such as EUR/HUF, EUR/USD,
  USD/MXN or GBP/EUR, from the European Central Bank's reference rates (through Frankfurter, free, no key). Every pair
  is worked out through the euro. Each shows its rate, with as many decimals as its size needs, and how much it moved
  since the working day before, in green or red. As a list or one pair large, with an optional curve over 7 days, 30
  days or a year, under the numbers or behind them, like *Crypto*. On the fine grid a small card is one line: the
  pair, the rate, the change and a small curve. In the editor, pairs are picked from the ECB's currencies, by code,
  name or as written (EURHUF, eur/huf).
- *Currency* is also a widget in *Widgets*, for a corner, the side column or the whole screen of the Modern and
  Classic designs, and for the *Widget* card of a custom screen. It draws the same card.
- The rates are fetched by the server only, a few times a day (every half hour on a working afternoon until the
  ECB's rates of the day are in), in one call for every pair of every screen, and the last ones stay with "Updated
  X ago" when the source fails. Screens never contact it. Marco Cloud too.

### Fixed
- *Stocks*: a symbol the free Finnhub key has no data for (a currency pair like EURHUF or OANDA:EUR_HUF, an unknown
  symbol) no longer looks like it keeps loading or like a wrong key. Its row says "No data", and a card with only such
  symbols says "No data for EURHUF". In the editor, such a symbol is marked, and a currency pair points to the
  *Currency* card.

## [0.16.5] - 2026-10-18

### Changed
- *Gauge* and *Statistic* are at least 4×1 cells, and *Scenes* at least 6×1 (4×4 stays), so the names read next to a
  wide sidebar instead of being cut to a few letters. A card saved smaller grows to its new smallest box where there
  is room, at its place or the nearest free one, never over another card. With no room anywhere it stays as it was.

### Fixed
- *Meals of the week* in a narrow, tall box showed only today late in the week (on a Sunday, one day in a box made
  for seven). Like the wide card, it now fills the box with the earlier days of the week too. In a short box those go
  first, so today always shows.

## [0.16.4] - 2026-10-18

### Changed
- Custom screens always use the fine grid (24×16 cells, 16×24 on a portrait screen). Screens made on the normal grid
  are converted and look the same: every card keeps its place and size, in both orientations, and the sidebar does
  not change. A self-hosted Marco converts its config file once when it starts, after a backup of the file as it was.
- The *Grid* setting is gone from *Page* in the editor, and so are the limits of the normal grid: every custom screen
  takes up to 48 cards and 80 Home Assistant entities. *Density* stays. The status bar of the editor shows how many
  cards the screen has, out of 48.
- The size buttons of a card and the templates are in cells of the 24×16 grid; they look as before.

### Fixed
- *Sensor* keeps its look (the name, the value in large type and today's curve) in boxes three cells high or more,
  like 5×3 or 8×3. Before, those boxes switched to the one-line look and the curve was gone, while 4×4 still had it.
  A line one or two rows high (like the one-row line of the normal grid, 6×2 now) stays a line. A binary sensor is
  still drawn as a line.
- Charts stay on the card at every size, in both chart styles. With *Below* and too little height for a band under the
  numbers, the chart moves behind them instead of being left out: *Sensor*, the large *Crypto* card and the
  electricity prices. In a narrow *Crypto* or *Stocks* list the sparklines move behind their rows instead of going.
- A moving *Blind* can be stopped from cards that only show up and down (the line on the fine grid, an *Entity* line
  of a blind). While it opens, the up button turns into stop; while it closes, the down button does, also right after
  the tap. Only for blinds that can stop. Cards with their own stop button keep it.

## [0.16.3] - 2026-10-17

### Changed
- Smaller cards on the fine grid (#9). Screens saved before keep their layout: only new, smaller boxes are allowed.
  - *Entity*, *Light*, *Switch*, *Climate*, *Blind* and *Sensor* now go down to 2×1 fine cells (they stopped at 4×1,
    3×1 for *Blind*). At 3×1 the card keeps its icon, name and state on one line. At 2×1 the icon is left out and the
    name sits over the state, in the same type size as a wider card, so it still reads from across the room.
  - *Weather now* in a box of 3×3 fine cells or more shows what the bigger card shows (the sky, today's high and
    low, the place, feels like, humidity and wind) in smaller type, instead of only the icon, the temperature and the
    sky. When something does not fit it is left out in this order: the place, the labels, the high and low, the
    details.
- A line card (*Entity*, *Light*, *Switch*, *Climate*, *Sensor*) in a box narrower than its usual line, like 4×2 on
  the fine grid or 2×1 on the normal grid, puts the name over the state and takes its type size from the height, so
  it is as large as on a full line. Before, the type got smaller with the width, and every card of that size took the
  size of the one with the longest name. Lines of the usual width or wider look the same as before.
- *Blind* in a box only the fine grid has, two cells high (3×2, 4×2): drawn as the line, with its name and state in
  readable type and up and down at its end when there is room (from 4×2). Before, the buttons filled the card and the
  name was tiny. Where the buttons do not fit, a tap on the card opens or closes the blind, as before.

### Fixed
- Home Assistant cards of the same type and size share one type size, so they line up. A card with its own *Text
  size* (say 70 %) no longer makes the others smaller, and a *Blind* line with its buttons no longer shrinks the
  lights next to it.
- Tests: the camera card test waits for the first picture instead of a fixed time (it failed on a slow CI runner).

## [0.16.2] - 2026-10-17

### Added
- Weather of more than one place (#11).
  - Each screen can show the weather of its own place: *Weather* > *Location of this screen*, *Home* (as before) or
    *Another place*, found with the same city search. Every layout of that screen uses it (the weather card, the
    forecast, Modern, Classic, the kids layouts and the custom screens), and so do its steps in a carousel.
  - On custom screens every weather card (*Weather now*, *Next hours*, *Next days*) can have a place of its own, or
    stay on *Same as the screen*. A card with a place of its own shows the place's name.
  - New card *Weather in several cities*, in the *Weather* group: 2 to 8 places, each with its sky, the temperature
    now, its name and (optional) today's high and low, as a list or a grid. On the fine grid it also fits in one row,
    showing as many places as there is room for.
  - Every place is fetched once and shared by all the screens and cards that show it, in every language. A screen
    shows its own place and at most 8 others (32 for the whole setup), and places no screen uses any more are dropped
    from the cache. Home Assistant's weather entity and indoor sensors still belong to the home place.
  - The admin preview shows a new place before you save.
- *Birthdays* > *Tidy birthday titles* (on by default, as before): birthdays from your calendars, like "Astrid's
  Birthday" or "Cumpleaños de Ana", show just the name next to the 🎂. Turn it off to keep the calendar's own title.
  The 🎂 stays either way, and ALL CAPS titles are still written in normal case. The age only comes with birthdays you
  add in Marco itself (#10).

### Fixed
- *Filters* preview: a birthday title that Marco tidies no longer looks like something that was removed. Instead of
  "before: ~~Astrid's Birthday~~" it now reads "Birthday recognised · original title: Astrid's Birthday", and a title
  changed by a rename rule says which rule did it (#10).

## [0.16.1] - 2026-10-16

### Added
- Custom screens, for dense dashboards like the ones people bring over from Home Assistant (#9). All three are opt-in
  per screen: a screen saved before keeps its look and its layout exactly.
  - *Grid* in the editor's *Page* settings: *Normal* (12×8 cells, 8×12 in portrait, as before) or *Fine* (24×16 and
    16×24). Switching converts the screen in both orientations: to *Fine* every card keeps its place and size, back to
    *Normal* each card goes to the nearest whole cells (a message says how many had to move, and *Undo* takes it back).
    On the fine grid cards can be smaller: a line card (Entity, Switch, Sensor, Light) can be half a normal row high,
    and small numbers, clocks and gauges a little smaller too. The sizes the editor offers stay the same shapes. The
    status bar shows the grid (*Fine grid · 24×16*) and opens *Page* with a click.
  - *Density*: *Normal* or *Compact*, with tighter gaps between the cards, less padding inside them and slightly
    smaller titles.
  - *Rotating card* (in *Content*): one spot that shows 2 to 6 cards one after another, every 5 to 120 seconds (10 by
    default), with a soft crossfade (none in lite mode or with reduced motion) and optional small dots. No touch
    needed. Each card is any card with its own options, edited inside it, and gets its data like any other (Home
    Assistant, values, crypto, sports and stocks, calendars, widgets); a rotating card cannot hold another one, its
    cards count towards the cards of a screen, and its cards are only shown, never touch controls. The daily and
    the hourly forecast in one spot is its default (#7).
  - On the fine grid nearly every card can now be much smaller, with a compact look made for that box: a line for the
    clock, the date, the next event, countdowns, the weather now, a message, a headline, a value, birthdays, meals,
    the family, crypto, sports and stocks (one coin, game or quote at a time) and the Home Assistant cards (a media
    player with its cover and play/pause, climate with − and +, blinds with up and down, gauges, statistics, scene
    chips); small strips for the hourly and daily forecast and the week's meals; a sparkline for charts; shorter
    lists for the agenda, today, the people view, to-dos, routines and rooms; and smaller month and week grids. A
    screen on the fine grid takes up to 48 cards (24 on the normal one) and 80 Home Assistant entities (40); going
    back to the normal grid asks to remove some first. Nothing changes on the normal grid.

## [0.16.0] - 2026-10-16

### Added
- **Custom screens** (*Layout → Custom*, `layout.preset: canvas`): a drag and drop editor to build your own screen.
  Pick cards from a palette (clocks, the date, every calendar view, weather, news, countdowns, messages, to-do lists,
  photos, your widgets, family and kids cards, Home Assistant, crypto, sports and stocks), drop them on a grid,
  resize them, give each one its own glass, colour, corners and text size, and add a sidebar on any side. Templates
  recreate every Modern and Kids layout (or *Copy my current design*), plus new ones like Bento, Cinematic and
  Calendar only. The editor has undo, a live preview of the real screen, a phone layout and drafts that survive a
  closed tab. Landscape and portrait each get their own arrangement.
- **Home Assistant cards** (self-hosted): entities, lights with brightness and colours, switches, climate with a dial,
  blinds with their position, scenes, media players, sensors with today's curve, binary sensors, gauges, statistics,
  charts, rooms and cameras (snapshots, or live where you allow it). Marco keeps a live connection to Home Assistant
  from your own server and follows only the entities your screens show; the token never leaves the server and
  screens never see entity ids. Touch controls are off until you turn them on per screen, locks, alarms, garage doors
  and gas valves stay read-only, and anything that opens a door needs a tick in the editor and two taps.
- **Custom HTML card** (self-hosted): your own HTML and CSS with `{{placeholders}}` for Home Assistant states, the
  time, the weather and the next event, checked against a list of allowed tags and drawn in a sandbox with no
  scripts and no network.
- **Pushed values**: `POST /api/hooks/values` sends a number or a short text to a *Value* card (from a Home Assistant
  automation, a script or anything that can call a URL). API tokens can now be limited to what they need (announce,
  commands, privacy, doorbell, values).
- Personalizado: *Chart style* on every card that draws a chart (Crypto, Stocks, Sensor and Chart): *Below* keeps the
  chart under the numbers, *Background* fills the card with it edge to edge and down to the bottom edge, behind the
  text (in a list, each coin or quote gets its own behind its row). Every chart now shares one look, the same line and
  a fill that fades from the line's colour, so two charts on one screen match. Saved cards keep their look.
- Personalizado: a *Calendar only* template, one month calendar over the whole screen with no clock or weather.
- *Layout → Appearance*: *Notices under the date* turns off the pills under the date (the next event, birthdays and
  today's check-ins and check-outs) on a screen, and the layout closes the gap (#7).
- Personalizado: cards can now take any width and height in whole cells of the grid, between the smallest and the
  largest that suit each kind (a narrow and tall to-do list, a news line across the whole screen, a switch two cells
  wide and one high). Drag the corner to resize in cell steps (it shows the size and stops at what fits), use Shift
  and the arrows, or the width and height steppers in *Size*, where the usual sizes stay as presets. *Fit the size*
  picks the smallest larger size that should hold the content and has room. Screens you already made look the same.
- Personalizado Home Assistant cards: the icon always sits beside the name (the Mini blind too), the name takes two
  lines only when no state line goes under it, a card in a larger box gets slightly larger text, a light's colours
  look dimmed while it is off, and the thermostat keeps every mode and its dial size at a large text size.
- Personalizado: an *Entity* card can show a row of controls under it, chosen per card or picked for you by the kind
  of entity: brightness and warm to cool light, up, stop and down and the position of a blind, the temperature and
  the modes of a climate, opening and closing a valve, the options of a select, a number, a robot vacuum's start,
  pause and dock, and the version of an update.
- Personalizado: Home Assistant valves, robot vacuums, selects, numbers and updates can be picked in the cards. Gas
  valves are only shown, and the house's water valve needs your tick in the editor first, then two taps.
- Personalizado: a *Gauge* card (a value on a bar with green, yellow and red bands), a *Statistic* card (today's,
  this week's or this month's total, average, lowest or highest of a sensor, from Home Assistant's statistics) and a
  *Section* title to group the cards below it.
- Personalizado: *Show* on every card lets it appear only while a Home Assistant entity or a pushed value is equal to,
  different from, above or below what you write. The server decides, so a hidden card gets no data, and the editor
  marks the cards hidden right now.
- Personalizado: a new *Data* group in the editor. *Crypto* shows up to six coins with their price, how much they went
  up or down and a curve over 24 hours, 7 days or 30 days, as a list or one large coin, in the currency you pick per
  coin (euros by default). Prices come from CoinGecko.
- Personalizado: *Sports* shows live scores with the minute, the next games and the latest results of the teams or
  competitions you follow, with crests: LaLiga, the Premier League, the Champions League and the other main football
  leagues and cups, plus the NBA, WNBA, NFL, NHL and MLB. Results come from ESPN, every minute while a game is on.
- Personalizado: *Stocks* shows shares and funds on a scrolling line or as a list, with the change of the day and an
  optional curve. It needs a free Finnhub key, which you add in the editor and which never reaches the screens.
  Where the server has no key to offer (Marco Cloud until the service has one), the card is locked in the editor
  and says why.
- The server fetches all of these itself, keeps one copy for every screen, and shows the last numbers it had with how
  old they are when a source does not answer. Screens never contact these services.
- Personalizado: *Schedule* on every card shows it only on the days and at the times you choose, with the same time
  slots as privacy mode. Outside them the card is not sent to the screen at all.
- Personalizado: the editor marks every card that is not on the screen right now and says why: hidden by you, outside
  its schedule, its condition, no room in portrait, or not available in this version.
- Personalizado: *Export this screen* saves a screen's layout to a file, and *Import a screen* loads one, on this
  Marco or another. The file has no calendars, people, Home Assistant entities or widgets of yours; after importing,
  the cards that need them ask you to pick them again.
- Personalizado: the editor bar has the screen's orientation (Automatic, Always landscape, Always portrait). It is the
  same setting as in the screen settings. Switching to always portrait keeps the portrait layout so you can edit it.
- Custom screens: the clocks and the date card have their own text colours in the *Style* tab, next to the accent
  colour. *Time colour* paints the digits or the hands and numbers of the dial, *Date colour* the date line (on the
  Date card the day, the month and the weekday, which keeps the accent colour when the card has one). *Automatic*
  keeps the usual look, so saved cards do not change.
- **Navigation cards for touch screens** (Custom screens, new palette group *Navigation*): *Go to screen* is a button
  to any other screen in your home, or *Home* (the screen or carousel the device usually shows), from a one-line or
  icon-only button up to a medium card, with an emoji or a built-in icon, its own text or the screen's name. On a
  device that runs a carousel with that screen, the carousel jumps to it, starts that step's time again and goes on
  from there; any other screen is shown and stays. *Go back by itself after* (5 minutes without a touch by default,
  or never) takes the device back to its usual screen or carousel. The choice is kept on the device only.
- *Pause carousel* button (pauses the rotation on that device until it is tapped again or the idle time passes) and a
  *Carousel progress* card (which screen is on and how long it has left, as dots or a thin bar).
- *Swipe to change screen*: with touch on, swiping left or right on a carousel goes to the next or the previous screen.
- The buttons work only where the screen allows touch, on a display Marco trusts and never while the screen is
  private; without touch they are not drawn and the editor says why. In the editor's preview a tap only lights them.
- The *Animated* background in the editor's page settings now points to where its effect (aurora, particles) is
  chosen: *Background → Ambient effect*.

### Security
- Gallery photos shown on a screen in private mode are no longer kept in the browser cache. Thanks to @scootmandoo.
- Home Assistant: Marco no longer follows redirects when it talks to Home Assistant, so the token is never sent to
  another address. If your Home Assistant URL redirects, enter the final URL. *Test connection* with a new URL now
  needs the token for that URL too.
- Data cards: the server never lines up more than a few dozen calls to one source, so a burst of searches or of new
  cards cannot hold up every screen's numbers. Coins tried in the editor's preview never push a screen's coins out of
  the shared price call, and team crests are fetched one at a time like everything else.

### Fixed
- The next days of the weather fit narrow screens and large text sizes (a phone, for example): the day names no longer spill over the symbols.
- Personalizado: a Gráfica with two or more lines shows the lowest and highest value of each line, each with its
  colour, instead of only those of the first one.
- Personalizado: a Deportes card that follows a whole competition no longer says its name twice in the heading
  (Champions League Champions).
- Personalizado editor: a Sección card no longer offers a second Título field and Mostrar el título, since the
  card is a title already.
- Personalizado: a live camera reaches the screens at 10 pictures a second at most, always the newest one. Some
  cameras send 60 or more a second through Home Assistant, megabytes a second that a Raspberry Pi had to download
  and read only to skip most of them.
- Home Assistant: while Home Assistant cannot be reached at all, the small dot on the screens' cards stays on. It
  used to go away for a few seconds on every new attempt to reconnect, as if everything were fine again.
- Home Assistant: a valve with "gas" in its id or name is treated as a gas valve even when Home Assistant gives it no
  device class, so it is only shown and can never be opened or closed from a screen or with *Test*.
- Personalizado: a card shown only while a Home Assistant entity or a pushed value matches no longer makes the
  screens reload all their Home Assistant cards on every new reading of that entity. They hear about it only when a
  card actually appears or goes away.
- A `TRUST_PROXY` value the server cannot read no longer stops it with an "invalid IP address" stack trace. It now
  says which value it read, which forms work, and when a docker-compose line like `$ { TRUST_PROXY:-}` is written
  wrong (it should be `${TRUST_PROXY:-value}`).
- Carousels on a Raspberry Pi now use the animation chosen for the carousel instead of a short fade. Where the short fade is still used (lite mode, reduced motion), the new screen's photo comes in with the usual crossfade again.
- The tests pass on Node 20 again: the display code no longer reads `navigator` when it loads, and the Home
  Assistant live and camera tests are skipped when Node has no global WebSocket. On Node 20 the server follows Home
  Assistant over REST polling, as before.
- Custom screens: choosing *Photo* as the page background shows a photo at once. A screen that was showing the
  animated background or a colour stayed black until the next photo change (up to two minutes).
- The animated background is never plain black: where WebGL cannot draw it (Chrome without graphics acceleration, lite mode, no WebGL, a lost graphics context) a soft gradient of the chosen effect shows instead, and with WebGL it now fills the whole page of a Custom screen, sidebar included, also in a browser zoomed out below 100 %.

### Changed
- A new Custom screen starts with the animated background. Copying the Left / Right design also gets it behind the
  cards, with the photo still in its wide column. Templates that are a plain colour on purpose (Bedroom, Bedside and
  the kids pages) keep their colour.
- A screen that becomes Custom for the first time gets lighter card glass when its glass was never changed: more
  transparent (a quarter), blur 5, dark tint, automatic appearance and the light edge. Modern and Classic screens
  and any glass you already set stay as they are. *Reset* on a Custom screen goes back to this glass.
- The release workflow runs the tests without the headless Chrome ones (`MARCO_SKIP_BROWSER=1`), which CI already
  runs on every commit, so a release takes a few minutes instead of half an hour.
- Marco Cloud: in the screen builder the Home Assistant cards and the custom HTML card are folded away under
  *Only on the self-hosted version* instead of being shown as cards you cannot use.

## [0.15.0] - 2026-10-13

### Added
- The calendar can start on today (*Calendars → Calendar starts on → Today*): no past days, the first cell is today
  and the weekday headers follow it. It moves on by one day at midnight.

### Changed
- Marco Cloud: everything about your account now lives on the admin's *Account* page, with the same look as the rest
  of the admin: language, password, two-step verification, Sign in with Google, open sessions, your data and deleting
  the account. The old account page sends you there.

## [0.14.1] - 2026-10-13

### Added
- With the photo on the whole screen, a *Calendar blur* slider sits next to the transparency one. Set it to 0 to turn
  the frosted glass off and keep the photo sharp behind the calendar.

## [0.14.0] - 2026-10-13

### Added
- Optional two-step sign-in for the admin with an authenticator app (*Security → Two-step verification*), with ten
  one-time recovery codes. It is off until you turn it on, and turning it on keeps the sessions already open. Locked
  out? Stop Marco and run `npm run disable-2fa`.
- The background photo can now cover the whole screen (*Layout → Appearance → Background photo → Whole screen*), with
  the calendar drawn over it as frosted glass and a slider for how see-through it is. Thanks to @aswormboy for the idea.

## [0.13.1] - 2026-10-13

### Security
- Several security fixes. Please update. After updating you will need to sign in to the admin again.
- If Marco runs behind a reverse proxy, make sure the proxy sends `X-Forwarded-For` (the examples in the README do).
- Thanks to @scootmandoo for reporting issues responsibly.

## [0.13.0] - 2026-10-13

### Added
- Family profile photos with a simple round crop: in *Family → Members*, tap the avatar and choose *Upload photo*.
  Drag to frame the face and zoom with the slider, the mouse wheel or two fingers; the arrow keys and + / - work too.
  The photo is turned upright, HEIC photos open where the browser can read them, and only a small square leaves the
  browser. The server checks it again (JPEG, PNG or WebP only, never SVG or animations) and keeps it without its
  camera data. The photo shows inside the person's colour ring on the routines, family board and rewards, on their
  calendar events, on the phone page and in the admin, with the emoji as the fallback. A screen in privacy mode keeps
  the emoji. Photos are served only to the family page, the admin and the screens that show that person.
- Exports include the profile photos and importing the *Family* section brings them back. A photo that is replaced
  or removed, or the photo of someone removed, is deleted a week later.
- `features.familyPhotos` in `/api/health`, `POST /api/admin/family/photos` and `GET /media/avatars/<id>`
  (docs/API.md, Familia).

## [0.12.0] - 2026-10-13

### Added
- Dutch and Danish for the screen, the admin, the family page and the icon rules: every admin and family page text,
  the screen's words, dates and numbers, weather descriptions and wind directions, private mode titles, backup
  summaries, the pairing and welcome screens, the setup wizard and the demo. Long dates read "Maandag 13 oktober"
  and "Mandag den 13. oktober", short Danish dates "23. okt", and numbers use a decimal comma.
- Icon rules: Dutch and Danish keywords (about 800 keywords in all). Existing installs get the new keywords once on
  the next start; rules you changed keep your emoji and your own keywords, and nothing is removed. A rule can now
  hold up to 100 keywords (was 50).
- Holidays: quick-add calendars for the Netherlands, Belgium and Denmark, and holiday names from the Dutch, Belgian
  and Danish Google feeds shown in every language.
- Vacation rental and birthday titles in Dutch and Danish are recognised ("Verjaardag van Anna", "Annas
  fødselsdag", "Niet beschikbaar", guest lines with "Gast" or "Gæst").
- Admin: the screen language is now a list with each language's own name, and the sidebar switch has five buttons.

### Fixed
- Electricity price widget: the *Shape* field showed "Format" in English, because it shared its text with the date
  format field.
- Holiday names written with a curly apostrophe ("Father’s Day" in some Google feeds) were not translated.
- The demo and the admin preview now pick event icons the same way as the server: short keywords match whole words
  only, so "car" no longer gives "Carmen" a car.
- A screen text missing in a language now falls back to English, then Spanish (it went straight to Spanish).

## [0.11.1] - 2026-10-13

### Added
- Electricity price widget: prices on the chart for the coming hours. Over each bar from the current hour on, its
  price in your unit (0,19 or 3,2 or kr). When they do not all fit, every second or third hour is labelled, and the
  cheapest and the dearest always are, in bold. Past hours stay grey without numbers.
- Electricity price widget: hour labels option for the chart: every 6 hours (as before), every 3 hours or every
  hour. When the labels would touch, fewer are shown.
- Electricity price widget: rows for tall widgets. A new *Shape* setting (24 h chart, Automatic and Next 24 h):
  *Landscape* is the wide card with bars, *Portrait* a tall card with the price now and its level, the lowest,
  average and highest, and one row per hour with its bar and price. In a small room it drops the figures on top
  first; with no room for a few rows it goes back to the wide chart. For *Next 24 h* it picks one column or two.
- Electricity price widget: a loading state. Before the first prices the card shows its title, faint bars or rows
  and *Loading prices…* (still on lite screens). While a grid company's tariffs are fetched for the first time it
  shows the market price with *Loading Cerius tariff…* instead of a total without it. In the admin, *Test*
  says *Loading…* and the grid company list shows a spinner on the company being fetched.
- Widgets: the widget preview outlines the room the widget has: the corner's box or the whole side column, with
  its size in pixels, so a corner and the side column no longer look the same.

## [0.11.0] - 2026-10-13

### Added
- Electricity price widget: hourly grid tariffs for Denmark by grid company (#3). Under *Grid tariff → Grid company*,
  pick your netselskab (35 companies in DK1 and DK2, searchable) and every hour adds its household tariff,
  Energinet's transmission and system tariffs and the electricity tax, from Energinet DataHub. Tariffs are read hour
  by hour, so season changes, tomorrow and the days when the clocks change are right. Past the last published tariff
  the screen says *estimated*; with a part missing it shows the market price and a note instead of a total that is
  too low. Checked against a tester's DK2 card for Radius C on 2026-10-13: 2.78, 2.92, 2.99 and 1.52 kr at 08, 17, 18
  and 23 h with VAT.
- Electricity price widget: time bands for any country, with a Spain 2.0TD preset. Up to 4 bands with a price per kWh
  and their hours, optional other hours on weekends and holidays. *Spain 2.0TD* (and a Ceuta and Melilla version)
  fills in punta, llano and valle and the national holidays, and leaves the prices to you. Not offered on PVPC,
  which already includes the tolls. *Test* now shows the price now part by part.
- Electricity price widget: a *Next 24 h* view. The price now in large type with a *Now: Cheap / Normal / Expensive*
  badge, the lowest, average and highest of the next 24 hours, and one row per hour with a bar, in one or two
  columns. Works full screen, in the side column and in a large corner (with too little room it shows the price now
  card). *Automatic* uses it on a portrait full screen.
- Widgets: the Widgets page shows a preview of the widget you are editing, in its own card under the screen
  preview: only the widget, with your unsaved changes, drawn as on the TV on a plain backdrop of the screen's style
  and theme. Pick the size it has there (corner S, M or L, side column or full screen); it starts where that screen
  has it. Every view of the price widget shows there: one that needs more room than that place has is shown larger,
  with a note. *Test* loads it again. It is only a preview: a note links to *Layout → Widgets on this screen*, where
  you place it. The *Used on* chips open that card too.

### Changed
- Planner: picking it now puts the time and the weather in the strip on top on a landscape screen. *At the side* is
  still one click away.

### Fixed
- Electricity price widget: a screen opened from another device on the network with open display access now shows
  the prices. Their request names no screen, and the server refused it like the bare address, so the card stayed
  empty (and so did the widget preview when the admin is opened by its network address).
- Electricity price widget: in a full side column (a larger text size, for example) the card no longer disappears.
  The room kept for it was a few pixels short of the card at its smallest, so it hid itself.
- Carousel: when the next screen has other photo settings, its photo now comes in with the screen switch. Before,
  the switch played first and the photo crossfaded right after it, so every switch looked like two animations.
- Birthday titles: a name starting with Do, Da or Del (like "CUMPLE DORU") keeps those letters.

## [0.10.0] - 2026-10-12

### Added
- Electricity price widget (#3): a new type in *Widgets*, *Electricity price*, with the day-ahead price of your
  bidding zone. Views: *Automatic* (by placement), *24 h chart* (bars from cheap to expensive, tomorrow added once it
  is published), *Price now* (large, with the trend for the next hour) and *Cheap windows* (the cheapest stretches
  still ahead). Optional fixed extra per kWh and VAT, kroner or øre for Denmark, euros or cents elsewhere. 15-minute
  prices are shown as hourly averages, or as quarter hours if you prefer. The server fetches and keeps the prices,
  so the screens never call the sources. Free sources with no key:
  - Energi Data Service: Denmark (DK1, DK2), SE3, SE4 and NO2.
  - Elering: Estonia, Latvia, Lithuania and Finland.
  - Red Eléctrica: Spain, wholesale market and PVPC. OMIE: Portugal, and Spain as a fallback.
  - Energy-Charts (CC BY): Germany and Luxembourg, Austria, Belgium, the Netherlands, France, Switzerland, Czechia,
    Poland, Hungary, Slovenia and Italy North. aWATTar: Germany and Austria as a fallback.

  The other zones (Norway NO1/3/4/5, Sweden SE1/2, the rest of Italy, Greece, Romania, Bulgaria, Croatia, Slovakia,
  Ireland and more) use ENTSO-E with your own free token, set in the widget's *More options*. On your own server,
  zones Energy-Charts publishes for private use are also shown without a token.

### Fixed
- Widgets in two corners on the same side (top right and bottom right, or top left and bottom left) no longer
  overlap: each corner gets half the height, and widgets stacked in one corner share it instead of being cut.

## [0.9.1] - 2026-10-12

### Added
- Planner on landscape screens can put the time and weather in a strip at the top or bottom (#2). *Layout → Planner →
  Time and weather* offers *At the side* (as before), *Top* or *Bottom*. With the strip the month takes the whole
  width, with up to 4 weeks, and the weather is laid out in one row: now, the next hours and the next days, hiding
  what does not fit. Portrait screens are unchanged.

### Fixed
- *Weeks to show* with the Planner's time and weather at the top or bottom: 5 and 6 are now greyed out, with the
  reason as a tooltip, since the strip leaves room for 4 weeks at most. Picking *Top* or *Bottom* with 5 or 6 weeks
  sets 4. The same applies in *Calendars → Calendar view*.
- Modern style: the circle around today's date was cut at the top by the line above the week in the Planner with the
  strip, the Planner on portrait screens and the *Top / Bottom* layout. It now stays below that line.

## [0.9.0] - 2026-10-12

### Added
- Widgets (#1): images and, on your own server, web pages on your screens (*Content → Widgets*). Each one goes in a
  corner or the side column of any screen (*Layout → Widgets on this screen*), or fills the screen with the new
  *Widget* layout, which works well in carousels. Images reload every 1 s to 24 h and swap only once the new one has
  loaded; a failed reload keeps the last image with a small "not updated" mark. The TV loads the address itself, so
  images from your local network work. Web pages load in an isolated frame. *Test* checks the address first.

### Changed
- *Appearance* (light or dark theme and accent color) moved from *Settings* to *Layout*, right under the display style.
  Picking the *Kids* style switches the screen to the light theme; it can be changed back right there.
- The three style cards in *Layout* share the whole row.

### Fixed
- Month grid: on load, a screen set to fewer weeks showed five rows for half a second before settling on its own
  number. Carousel switches no longer fade the rows of the previous screen out over the new one either.
- Modern style over a photo: the screen now fades in once the background photo is there (1.8 s at most), instead of
  appearing over black and changing a moment later.

### Security
- Pages of the server only load inside a frame as the admin's own preview, so a web page cannot send its frame back
  to the server and run there.

## [0.8.0] - 2026-10-12

### Added
- Family: up to six people, routines for the morning, afternoon and evening that earn stars, rewards to spend them
  on, and the meals of the week (*Content → Family* and *Content → Meals*).
- Three layouts for kids under a new *Kids* style card in *Layout*: *Routines* (a card per person with today's
  routines, progress and stars), *Family* (the day of the whole family: events, routines, meals, to-dos and rewards)
  and *Meals of the week*. They use the Modern style and work in landscape and portrait.
- A family page for phones (`/f/<key>`, also as a QR code on the kids layouts) to tick routines and, when you allow
  it, redeem rewards. On a touch screen kids can tick routines on the TV itself (*Family → Access*).
- Backups and exports include the family history; importing the *Family* section brings it back.

### Changed
- In open mode the bare address (no `?screen=`) only shows the default screen on the server itself, such as an
  all-in-one kiosk on `http://localhost:3000/`. From another device it shows "Open a screen's link" and no data.
  Private links, paired devices and the admin session work as before. The sign-in page no longer links to the display.

### Fixed
- Layout: picking the Planner and then another layout before saving left automatic weeks and cards on, so the other layout could show only two weeks.
- Carousels: screens with different photo settings showed the first photo of each again at every switch. Each
  screen's slideshow now goes on where it was.

## [0.7.1] - 2026-10-12

### Added
- The side preview in the admin shows unsaved changes: theme, layout, colours, font size, widgets and the rest of a
  screen's settings show as you change them. Calendars, photos and new events still show once saved.
- On the *Carousels* page the side preview plays a carousel, and a picker in its bar switches to another carousel or
  to a single screen. There it changes screen every 4 s with the animation and speed chosen now, saved or not.
  *Vista previa* on a carousel card shows that carousel there.
- Carousel cards fold to one line with their screens, times and what is on now (remembered per browser). With more
  than three carousels a search box filters them by name, address or screen.
- In open mode the address field of a screen or a carousel shows the whole address (`http://host:port/?screen=`)
  before the part you edit, so one field says where to point a TV.

### Changed
- The *Probar* button and the preview dialog of a carousel are gone: the side preview does that now.
- Copy buttons only appear where the browser allows copying (HTTPS or localhost). On a plain-http LAN address the
  text is shown in full instead.
- The photo slideshow keeps its own pace across carousel switches, and a new photo that would come within a few
  seconds of a switch moves to the middle of the next screen's turn, so the two never change together.

### Fixed
- Carousel animations: the screen that leaves took the theme, style and font size of the one that comes in during the
  animation (a dark calendar went blank under a light theme, for example). Its copy is now drawn in its own document
  and keeps its look until the end.
- The carousel countdown in the admin no longer reads *0 s*.
- The private mode store no longer fails when no config is loaded yet (tests on Node 20).

## [0.7.0] - 2026-10-11

### Added
- Carousels (*Carruseles*): several screens in a loop on the same TV, each for as long as you choose (10 s to 1 h),
  in the order you set. Every TV on the same carousel switches at the same moment. A
  display opens it like a screen: `/?screen=<address>`, its own private link, or pairing (the pickers list carousels
  after the screens).
- A carousel can rotate only at certain times (the same days and from / to rules as private mode, overnight windows
  too) and show one chosen screen the rest of the time. At night it stays on that screen so the dimming does not
  change, unless *Keep rotating at night* is on. A doorbell ring or a large announcement pauses it.
- The next screen's data is fetched a few seconds before it shows, so switching needs no request; *Connected screens*
  shows which carousel a TV runs and what it shows now. For testing: `?step=<address>`, `?carousel=0`, and
  `?demo=1&carousel=1` for the demo screens in a loop.
- *Animation between screens* for each carousel: fade (a true crossfade), slide, soft zoom, diagonal wipe, ink
  dissolve (WebGL, a fade without it), random (another one at each switch, the same on every TV) or none, at a fast,
  normal or slow speed (0.4, 0.8 or 1.4 s). On a Raspberry Pi, with `?lite=1`, with `?lowpower=1` or with *Reduce
  motion*, every switch is a short fade of the screen, as before (with *Reduce motion* it used to be instant). *Probar*
  plays it in the preview, saved or not. `&tr=<name>` and `&trSpeed=` force one on a display for filming.
- Immich as a fourth background source, next to stock, the gallery and the mix. Set the server URL and an API key
  (scopes `album.read`, `asset.read`, `asset.view`) in the new *Integrations → Immich* page; *Test connection* shows
  the Immich version and any missing scope. Each screen picks one or more albums (merged, duplicates removed), with
  an optional *Favorites only*, and the usual orders (newest = date taken). Only photos are shown. The Marco server
  fetches the images and keeps them in a disk cache, so the API key never reaches a screen and the screens do not need
  to reach Immich. When Immich is down, the photos already in that cache keep playing for up to a day (the album
  lists are kept that long); with nothing to show, the screen uses stock photos. A deleted or unshared album is
  skipped and flagged on the Immich page. Captions show the place and the date taken. Works with Immich 1.1xx, 2.x and 3.x.
- A carousel step can be a screen with the Immich source. The carousel's link or paired device reads the photos of
  the carousel's screens only.
- *Background → Portrait photos*: a portrait photo on a landscape screen (or the other way round) can be shown whole
  over a blurred copy of itself (*Blurred fill*), or cropped as before. *Automatic*, the default, uses the blurred fill
  for Immich photos only, so gallery and stock photos look as they did.
- `features.immich` in `/api/health` (off when missing, and on Marco Cloud). `validateConfig` takes
  `immichAvailable: false` to refuse the Immich source on servers without it.
- Planner for busy families, all opt-in (screens that do not turn it on look exactly as before):
  - *Weeks to show: Auto* (`calendar.weeks: "auto"`): the month view picks 2 to 6 weeks, as many as fit with
    *Max. visible events per day* at a readable size, and works it out again when the screen size or orientation
    changes. `?weeks=auto` on the display does the same.
  - *Event style* (`calendar.eventStyle`, per screen, *Calendars → Calendar view*): *Lines* (the default, one-line
    chips) or *Cards*: the time on top (and the end time when it is on), the title below on up to two lines, stacked in
    each day of the month and week views. Events of several days stay as bars. A day with more cards than fit takes
    turns (*Rotate busy days*) or shows "+N"; titles longer than two lines scroll up with *Slide long titles*. Cards
    take precedence over *Compact busy days*. `?cards=1` on the display.
  - *Planner* layout (`layout.preset: "planner"`): on a portrait screen the clock, the date and the weather with the
    next days on top and the month below, filling the rest; on a landscape screen a side column with the clock and the
    weather. Picking it in *Layout* (or in the setup API) also turns on *Auto* weeks and *Cards*, which can be changed
    afterwards. `?demo=1&planner=1` shows it with the sample data.

- *Days in the agenda* (`calendar.agendaDays`, per screen, *Calendars → Calendar view* when the agenda is used):
  *Automatic* (the default), 7, 14 or 30 days. The agenda view used to look 14 days ahead, so a quiet screen never
  showed events three weeks away. *Automatic* shows Today and Tomorrow, then the next days with events for as long as
  each whole day fits, and works it out again when the screen size or the events change. It never shows less than
  the 14 days did, so a busy agenda looks the same. The compact agenda of the side panel still shows 3 days.
  `?agendaDays=` on the display, and `?demo=1&sparse=1` for a quiet sample calendar.

### Changed
- Security: a display opened with `?screen=<address>` that names no screen or carousel no longer shows the default
  screen. It shows a plain "Screen not found" page (no clock, weather, photos or events, and no list of screens) and
  checks again every minute, starting normally once the screen exists. Every display endpoint answers
  `404 screen_not_found` for it, and its stream or poll is not registered under the default screen. No `?screen=`
  still means the default screen, and private links and paired devices keep their own screen as before. The small
  "Screen «x» not found" notice and `screenFallback` in the display config are gone.
- *Calendars → Calendar view*: *Max. visible events per day* now explains what it does. With *Compact busy days* on it
  is the point where a day switches to short lines (3 or 4 keeps normal days large).
- The weather panel blur and darkness moved from *Background* to *Layout*, in a *Weather panel* card shown next to the
  style when the screen uses the Classic style (they only change the Classic weather panel; Modern uses *Glass*). The
  settings and how the screens look stay the same.

### Fixed
- *Private mode → What each calendar shows* no longer lists the built-in local events or birthdays list when it is
  empty or turned off, like the screen legend. A built-in list with the same name as a calendar (for example an ICS
  calendar called *Cumpleaños*) is shown as "Cumpleaños (Marco list)" there and in the calendar pickers, filters and
  status lists.
- Planner and top / bottom layouts on a portrait screen: a long title in the next-event pill under the clock no longer
  widens the clock column and pushes the weather card off the screen. The pill now ends with an ellipsis (or slides,
  with *Slide long titles*).

## [0.6.1] - 2026-10-11

### Added
- Doorbell on servers without a live camera (`features.doorbellLive` off, Marco Cloud): the ring carries a snapshot
  from Home Assistant (multipart `image` or a raw image body), and the admin shows the doorbell card on *API &
  webhooks* with a Home Assistant example and a test with a sample picture.

### Fixed
- Doorbell: when the picture arrives after the ring has started, screens that are already ringing now show it.

## [0.6.0] - 2026-10-11

### Added
- Private mode per screen, for when you have guests. While it is on, events of each calendar show as "Busy" (time,
  length and calendar colour only), are hidden, or stay as they are (*In private mode*, per calendar; holidays and
  birthdays stay by default). The server filters events and countdowns before they reach the display, so the screen
  never receives the real titles, places or notes. Optional per screen: stock photos instead of the gallery, and a
  small lock in the corner (on by default).
- Private mode can be turned on from Home (1 h, 3 h, until tomorrow, until turned off; one screen or all), on a
  schedule per screen (days and times, may cross midnight), or from Home Assistant with `POST /api/hooks/privacy`
  (`GET` reads the state). The admin shows a banner while it is on, and it turns off by itself when the time is up.
- Doorbell camera. `POST /api/hooks/doorbell` (`{ action: "ring" | "dismiss", seconds?, screens?, camera? }`) puts a
  Home Assistant camera full screen on the chosen screens for 10 to 300 seconds (60 by default), with a door chime.
  Ringing again makes it last longer; `dismiss` (for example when the door opens) takes it away. It shows above night
  mode and private mode, so a dimmed screen wakes up while it lasts and goes back to night mode afterwards.
- *Home Assistant → Doorbell and camera*: the camera entity, time on screen, screens, door chime and a *Test* button.
  The picture goes through Marco (`GET /api/display/doorbell/frame`), only to screens that are ringing at that
  moment, one or two frames a second, shared between screens for half a second. The Home Assistant token never
  reaches a screen and no picture is stored. Rings are logged in *Activity*.
- Compact busy days (`calendar.compactBusyDays`, per screen, *Calendars → Calendar view*): in the month, two weeks and
  week grids, a day that cannot fit its events at normal size lists them as small one-line entries (emoji, time or
  all-day colour, title) below its multi-day bars. Week rows share the height by how many events they have, with
  room for the dates and one event in every row; rows stay equal while every week fits. Only what still does not fit
  takes turns (*Rotate busy days*) or shows "+N". On for new screens, off for existing ones.
- `features.privacy`, `features.doorbell` and `features.doorbellLive` in `/api/health`.
- Display demo: `?demo=1` with `&private=1` (private mode), `&doorbell=1` or `&doorbell=nocam` (a ring with a drawn
  camera picture, or without one) and `&busy=2` (a whole month packed with events). They can be combined. Also
  `?compact=0|1` and `?weeks=1..8` on any screen.

## [0.5.3] - 2026-10-11

### Fixed
- Status: the weather and news cards no longer cut "23 seconds ago" in narrow cards; the text wraps under itself.

## [0.5.2] - 2026-10-11

### Added
- Admin: *Help and feedback* form on servers that offer it (`features.feedback`, Marco Cloud only), with a GitHub link.

### Changed
- The admin sidebar shows the Marco logo and wordmark instead of "Family calendar".
- Installer menu: *Server only* is option 1 and *All in one* option 2 (the default for a device with a desktop is still All in one).
- **Long titles slide in more places**: timed chips in the month, Two weeks and week grids, the pills next to the
  clock ("In 23 min · …", check-outs, birthdays), countdowns, scheduled messages and the news headline. A chip title
  cut after a few lines in a month cell now scrolls up a line at a time, like film credits, and comes back; its box
  keeps its size, and the time stays on top when it has a line to itself. The news headline slides once, within the
  time each item shows.
- An event alone on its day in a month cell can use all the free height of the day instead of stopping at three
  lines; days shared with other events keep about two lines per event.

## [0.5.1] - 2026-10-10

### Added
- **Apple iCloud calendars**: *Calendars → Linked accounts → Link account* now offers Apple iCloud. It opens a short
  guide (iPhone or iPad, Mac, iCloud.com) to get the calendar's public link, then tests the link and adds it as an
  iCal calendar. `webcal://` links are accepted. No server setup needed.
- **Long titles slide**: an all-day or multi-day bar in the month or week grid, or a title in the Agenda, Today,
  Per person and Board views, that does not fit slides slowly to show the rest, waits, and slides back. Titles that
  fit never move, timed chips in month cells keep their "…", and nothing moves when the device asks for reduced
  motion. With `?lite=1` at most six titles move at once.
- **Busy days take turns**: a day in the month or Two weeks grid with more events than fit shows them in turns every
  8 seconds, and the "+N more" label becomes a page count ("1/2"). Bars that cover several days stay where they are;
  when they fill every row of a day, the bottom one leaves that day free so the day's own events still show.
- Both are on by default and can be turned off per screen in *Calendars → Calendar view*; `?marquee=0` and
  `?rotate=0` turn them off for a test, and `?demo=1&busy=1` adds a busy day and long titles to the demo.

### Changed
- New demo video and README animation in the Modern style, with no flicker: layouts, an alert from a phone, weather
  effects, a portrait screen, the admin and the night clock.
- **Sign in with Google is off on self-hosted servers** by default: the admin uses the server's password, and Google
  is for calendars. `MARCO_GOOGLE_LOGIN=1` turns it on; servers that already sign in with Google only (password off,
  allowed emails set) keep it.
- **Google Calendar** leaves out Google Workspace working-location entries ("Home", "Office").
- The linked accounts chooser closes with an X instead of a Cancel button.

### Security
- Every response now sends `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN` and
  `frame-ancestors 'self'`, so no other site can frame the admin. The display and admin pages (also as `/index.html`
  and `/admin/index.html`) are never cached, and admin changes refuse a `Sec-Fetch-Site` other than `same-origin`.
- With Google sign-in off, sessions made with Google before end too, and the Google callback refuses a sign-in.
  The OAuth purpose (sign in or link calendars) is kept in the session instead of being read back from the state
  the browser returns.

### Fixed
- Turning *Rotate busy days* off now brings back the "+N more" label at once; before, a busy day kept its page
  count ("1/2") and kept turning it until the screen reloaded.
- With the Modern style, emoji in text fall back to the bundled emoji font, so an offline device without a color
  emoji font no longer shows empty boxes.
- The activity log names the *Display access* change instead of showing the raw `security` key, and the search
  finds *Download photos (.zip)*.
- The demo in Portuguese (`?demo=1&lang=pt`) is now Portuguese everywhere: to-dos, the message, holidays, places,
  news and the wind direction no longer fall back to English.
- A display that shows the pairing or invalid link screen before it ever loaded its settings no longer keeps asking
  the server for them every 10 seconds.
- Calendar errors in the Home source list and the Home Assistant *Test connection* result are shown in the admin's
  language, like on the Status page, instead of the raw technical text.
- Changing the time zone in *Date & time* now also rebuilds the calendar view from calendars without a time zone
  of their own (floating times), even when a screen asked for its events while the calendars were being reloaded.
- A very long title in the next-event capsule under the clock no longer pushes it past the edge of the side panel.
- Today: when the all-day chips do not fit next to the title, the last ones are left out instead of the first one
  losing the start of its title.
- A large font size (*Screen → Font size*) no longer pushes the clock's last digit onto a second line: the clock
  never wraps and shrinks to the width of its column.
- With the Modern style the screen now fades in once the first photo is ready, so the glass cards never show a
  plain dark background that turns into blur a second later, and the first photo's tone applies at once (the
  glass and the chips no longer fade to a new opacity right after the screen appears).
- Marco Cloud: sign-up goes straight to Inicio, with a welcome card to put Marco on a TV.

### Added
- **Microsoft calendars**: link Outlook.com, Hotmail or Microsoft 365 accounts (read only) and pick their calendars,
  including the ones other people shared with you. Optional on a self-hosted server: it needs your own Microsoft Entra
  app (`MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, see *Connecting Outlook, Hotmail or Microsoft 365* in the
  README); without it the option is not shown. Calendar sources get a new type `microsoft` (`microsoftAccount`,
  `microsoftCalendarId`), `/api/health` a new `features.microsoftCalendar` and `/api/auth/me` a `microsoftConfigured`.
  Tokens are kept in `data/secrets.json` and go into exports with secrets, like Google accounts.
- **Linked accounts** (*Calendars*): one card for Google and Microsoft accounts. *Link account* asks which provider
  when both are set up, and every linked account is listed one below the other with its calendars.

## [0.5.0] - 2026-10-10

A Modern display style with glass options, six new layouts, a choice of free weather sources, alerts and display commands in poll mode, a capability block in `/api/health` that the admin follows, a pairing
confirm step, place search through the server, and the shared logic moved into `server/core`.

### Added
- **Update notices and updates from the admin**: once a day the server asks GitHub which release is the latest (one
  `GET` to the public API, no identifier, `If-None-Match` so an unchanged answer is not downloaded again) and the
  admin shows a banner, *Marco 0.5.1 is available*, with the release notes. On installs made with the one-line
  installer, **Update now** installs it from the admin: the server writes `data/update/request`, a systemd path unit
  (`marco-update.path`, installed by the installer) runs `marco update --requested` as root, and the admin follows
  the progress, shows the log and the result (updated, or rolled back to the previous version) and reloads itself;
  the screens reload on their own. Docker and git installs get the commands to copy instead. *Status → Updates* has
  the daily check switch, *Check now* and **automatic updates** (off by default) inside a time window, 03:00 to
  05:00 by default; a version that fails is not retried. `MARCO_UPDATE_CHECK=0` turns the check off. New feature
  flag `updates` in `/api/health` (self-hosted only) and `GET /api/admin/update`, `PUT /api/admin/update/settings`,
  `POST /api/admin/update/check`, `POST /api/admin/update/apply`. Marco Cloud shows a one-time *What's new* with the
  CHANGELOG section of a new version instead. Installs updated from 0.4 get the button after one more
  `marco update` on the server.
- **More date formats** (*Date & time > Date format*): US style with the year ("Saturday, October 10, 2026"), numeric month/day/year and day/month/year ("Saturday, 10/10/2026", tagged in the admin so the order is clear) and ISO 8601 ("Saturday, 2026-10-10"). The admin preview now uses the display's own renderer. *Custom* takes your own pattern (`datetime.dateCustom`, up to 60 characters) with `{dddd}` `{ddd}` `{d}` `{dd}` `{mmmm}` `{mmm}` `{m}` `{mm}` `{yyyy}` `{yy}` and any text, with clickable variables and a live preview. Date formats are a compact grid.
- **Weather sources** (*Weather → Data source*, `weather.provider`): besides Open-Meteo, the forecast can now come from
  [MET Norway](https://api.met.no/) (Locationforecast 2.0, worldwide, no key) or [Pirate Weather](https://pirateweather.net/)
  (your own free key, 10,000 calls a month; Marco uses about 3,000). With Open-Meteo you can also pick the forecast
  model (`weather.model`): *Automatic* (as before), ECMWF IFS, DWD ICON, NOAA GFS, Météo-France, UK Met Office, GEM
  or JMA. Each source shows a short description and its licence in the admin, and the screens credit it in small type
  next to the weather (*Open-Meteo*, *Open-Meteo · ECMWF IFS*, *MET Norway*), in Classic and Modern, as the CC BY
  licences ask. `GET /api/weather` has a new `source` field. The Pirate Weather key is pasted in *Weather*, tried once
  (`PUT /api/admin/weather/key`), kept in `data/secrets.json`, included in exports with secrets and never sent back.
  Values a source does not give (chance of rain from MET Norway outside the Nordics, UV from some models) are left
  out instead of showing a dash. MET Norway's sleet now has its own description ("Sleet"). The provider code lives in
  `server/core/weather.js`, so Marco Cloud offers the same sources.
- **Display style** (*Layout → Display style*, `screen.style`): every screen can now be *Modern* or *Classic* (the look so far).
  New installs and new screens start Modern; screens saved before this release keep Classic, so nothing changes
  until you pick it. *Modern* is a more minimal, Apple-like look: glass widget
  cards over the photo with a light edge, a Lock Screen clock with the date on top, the month grid in the iOS
  Calendar idiom (no column lines, today as a filled circle, colour dots for timed events), agenda days as list
  cards, a Weather-widget layout, notification-style alerts and scheduled messages. It works with every layout,
  portrait and landscape, the light and dark themes, night mode, the weather effect and `?lite=1` (solid cards
  instead of blur). Modern uses the system font (SF on Apple devices) and falls back to the bundled Inter
  elsewhere. Preview it with `?style=modern` (or `?style=classic`).
- **Glass options for the Modern style** (*Layout → Glass*, `screen.glass`, shown when a screen uses Modern), in the
  spirit of the iPhone's glass settings: *Appearance* (*Clear*, *Tinted*, or *Automatic*, which follows each photo:
  clearer over dark photos, more tinted over bright ones), *Transparency* (from see-through to solid), *Blur*, *Tint*
  (*Dark*, *Light* with dark text, or *From the photo*, a deep version of the current photo's colour) and *Edge
  highlight*. A live preview over a dark and a bright sample photo shows the result. The defaults are the Modern look
  as it was. Everything is a few CSS variables, so it costs nothing extra on the Pi; with `?lite=1` there is still no
  blur and the cards stay solid. Preview with `?glass=clear|tinted|auto`, `&glassOpacity=0..1`, `&glassBlur=0..40`,
  `&glassTint=dark|light|photo`, `&glassEdge=0|1`.
- **Six new layouts** (*Layout*, `layout.preset`), each in landscape and portrait, Classic and Modern, light and dark,
  night mode and `?lite=1`:
  - *Today* (`today`): the day hour by hour with a line for now and past events dimmed, the next event in large type
    and the weather for the coming hours. Made for the kitchen in the morning.
  - *Per person* (`people`): one column per calendar with today and tomorrow. Choose up to five calendars in
    *Layout → Columns per person* (`layout.people`); holidays and birthdays go in a shared line above.
  - *Photo frame* (`photoFrame`): the photo with a small clock, temperature and next event card in a corner of your
    choice (`layout.corner`: `tl`, `tr`, `bl`, `br`). Made for a portrait frame.
  - *Two weeks* (`twoWeeks`): this week and the next as a roomy grid, today highlighted.
  - *Board* (`board`): a family organisation board with the to-do list, countdowns, the message of the day, upcoming
    birthdays and a short agenda.
  - *Bedside* (`bedside`): a huge, very dim clock with the next event and the temperature; deeper and dimmer during
    the night window. No photo and no animation.
  Preview with `?preset=today|people|photoFrame|twoWeeks|board|bedside`, `&people=<ids>` and `&corner=tl|tr|bl|br`.
  The setup wizard still offers the five original layouts; the new ones are in *Layout*.
- Demo URL parameters `?empty=1` (no events, countdowns or to-dos) and `?photos=0` (no background photo) to check
  the empty states of every layout.
- **Poll channel for displays** (`GET /api/display/poll`): with `MARCO_LIVE=poll` (or any server that answers
  `live: 'poll'`), displays get announcements, identify, night mode, refresh, gallery and calendar changes from a
  short poll instead of the stream. The server picks the delay: 30 s, 5 s while *Connected screens* is open or right
  after a command, 3 min while the page is hidden. A server restart or a lost cursor replays the active
  announcements, never old commands. A display that polled in the last 4 minutes is listed as connected and counts
  in "sent to N screens". Version reloads and moved devices work in this mode too, and the heartbeat drops to every
  10 min. A server without the endpoint still gets the 90 s config check. In poll mode the admin's "sent" messages
  say that screens get the command within about 90 s.
- **Capabilities in `GET /api/health`**: `edition`, `tenancy`, `runtime`, `pairCodeLength` and a `features` block
  (plus optional `limits` and `displayOrigin`). The admin reads it at start: sections, palette actions and search
  results for features a server turns off are hidden, and add buttons stop at the server's limits. A server that
  sends no `features` keeps everything on, so older servers look the same as before.
- **Pairing confirm step**: claiming a code first shows which display is waiting (its address) and pairs only after
  the owner confirms. The code length comes from `/api/health`.
- **Place search through the server** (`GET /api/admin/geocode`): the weather location search and the setup wizard
  no longer call Open-Meteo from the browser. Rate limited and cached for a day.
- **Account mode in the admin** for servers that sign users in with their own account pages (`user.method:
  'account'`): sign-in and sign-out follow the server's links, the header menu shows the household and the account
  links, and the Security page becomes *Account* on multi-tenant servers.
- **Save conflicts**: the admin sends the revision it loaded with every save (`baseRevision`). If the settings were
  saved since then, from another tab, another device or the server itself (the first Google sign-in adds the
  allowed email), the server answers `409 conflict` and writes nothing. The admin then offers to load the saved
  version or to save its own changes on top of it; parts it did not change keep the saved value. Saves without
  `baseRevision` (admin pages loaded before the update) still overwrite, as before.
- `GET /api/admin/countdowns?screen=` for the Countdowns page. `GET /api/countdowns` still accepts an admin
  session in this release.
- The admin translates the error codes a server can answer with (`rate_limited`, `screen_limit`,
  `limit_exceeded`, `feature_unavailable`, `conflict`, `photo_quota`, `readonly`) in Spanish, English and
  Portuguese.
- `web/shared/adminContract.json`, generated by `npm run contract` from the admin API client and the shared types,
  and checked in CI.
- Emoji: a Noto Color Emoji subset with the picker's emoji and the default icon rules is served by Marco itself, so
  the admin and the display show the same glyphs.

### Changed
- **Weather cache**: one forecast per place, shared by every language and screen (it was fetched once per language),
  for at least 10 minutes and, with MET Norway, until the `Expires` time it gives (then asked again with
  `If-Modified-Since`). Coordinates are rounded to 2 decimals (about 1 km) before they are sent. When the source
  fails, the last forecast stays for up to 6 hours, and *Status* shows why (for example a refused key).
- **Ambient backdrop**: the *Aurora* now looks like real northern lights: folding curtains with fine vertical rays
  that shimmer slowly, green and teal at the lower edge fading to violet at the top, gentle brightness pulses and a
  dither so the soft gradients never band. In the light theme it is a very faint pastel tint. *Particles* are now
  soft bokeh dust in three depths (small specks far away, larger blurred discs close by, a few big out-of-focus orbs)
  drifting with parallax and a slight twinkle, tinted by the accent colour; on the light theme they are soft pastel
  discs. Same cost as before: the aurora still renders at ¼ resolution and refreshes at 15 fps, at most 150 particles,
  nothing with `?lite=1`.
- **Weather effect**: it now follows how strong the weather is (drizzle and light snow are sparse, heavy rain and
  snow dense). *Rich*: drops on the glass act as small lenses (the photo seen through them flipped, a darker rim and
  a highlight) with a mist of micro droplets, sliding drops stop and go and leave a trail of beads, rain streaks fall
  at three depths, thunderstorms add a slanted downpour and lightning (a flash and a second flicker, never at night;
  plain rain no longer flashes), snow falls at four depths with soft out-of-focus flakes close by, fog shows slow
  banks of mist near the bottom, and clear days get softer sun shafts with a faint lens flare. *Simple*: rain and snow
  particles have depth (size, speed and softness). The photo and the text are never blurred.
- Every screen link in the admin (preview, *View screen*, screen cards, Home, Connected screens) comes from one
  helper. With private links it opens `/d/<key>` (with `?preview=1` for the preview); in open mode it keeps
  `/?screen=<slug>`.
- The pure server logic (config validation, backups and import, announcements, feed parsing, image headers,
  activity redaction, pairing codes, CSV, schedules) lives in `server/core`, with no Node built-ins or file access,
  so Marco Cloud can run the same code. A test keeps it that way.
- The display's SSE client and the poll channel share one event dispatcher, with the same checks for every event.
- `MARCO_LIVE` is passed through in `docker-compose.yml`.

### Fixed
- Pairing and “link no longer valid” screens: the code no longer runs under the QR code. Everything is sized from
  the width as well as the height (a tall browser window no longer makes the text, the code and the QR wider than
  their columns), the code shrinks to fit its column for 6 or 8 characters, and on 1440p, 4K and large desktop
  windows the card stops growing and stays centred. Preview with `?demo=1&pair=1` (or `pair=invalid`, `&pairLen=8`).
- Modern style, *Big time* layout: the agenda card no longer runs under the news bar. It shows whole rows only and
  drops the ones that do not fit (then the countdowns), instead of a faded, cut off last row. In portrait the weather
  card spans the full width again.
- Broken or non-image files in the gallery are read once instead of up to three times (up to 16 MB) each time the
  photo list is rebuilt.
- The admin preview no longer reads or writes the browser's stored device token, client id or cached data, so it
  cannot replace a real display's identity in the same browser or show another display's cached data.
- A pairing page opened at `/pair` stays there after pairing.
- Weather or background settings saved with a feature the server turns off stay visible with a note, so they can be
  changed back.
- Sign-in redirects reject paths with whitespace or control characters.
- Installer: run as a regular user with no terminal (`curl | bash` from a script, `marco update` from cron), it
  stopped at `sudo -v` even when sudo needs no password, as on Raspberry Pi OS. On a 0.4.0 install made as a regular
  user, `marco update` still asks for the sudo password once (it runs the 0.4.0 installer); with no terminal, use
  `sudo marco update` or run the one-line installer again.
- Installer: Raspberry Pi OS 32-bit on a Pi 4 or 5 (64-bit kernel, 32-bit programs) gets the armv7l Node.js build
  instead of an arm64 one that cannot run.
- Kiosk: the log `/tmp/marco-kiosk.log` (`marco logs` on a screen-only device) is written with Wayfire, LXDE-pi and
  other desktops too, not only labwc. Chromium from a snap (Ubuntu) gets a profile folder it is allowed to write to.
- Installer: the files that run as root (the `marco` command, the stored installer, the systemd unit) are taken from
  the release package right after its checksum is checked, not from the install folder that belongs to the service
  user, and a rollback puts the previous systemd unit back as it was. The `marco` command and the stored installer are
  replaced by rename, so a running `marco update` keeps reading its own copy. Links in place of `releases/`,
  `current` or `.env` are refused, and folders are handed to the service user without following links.
- Installer: a kiosk link with no server address is refused; updating a screen-only install shows the saved link;
  an all-in-one install warns when `kiosk.env` still points at another server. `marco help` no longer prints a
  line of code.


## [0.4.0] - 2026-10-09

A realistic weather effect over the photo, a polling mode for hosts without a live stream, and a language fix for
the pairing screen.

### Added
- **Weather effect** (*Background → Weather effect*, `background.weatherFx`): *Off*, *Simple* (the light rain and
  snow particles from earlier versions, still the default) or *Realistic*: drops on the glass that bend the photo
  only inside each drop, faint rain streaks, layered snow and soft sun rays on clear days. No blur or tint, so the
  calendar stays easy to read, and no flashes at night. *Realistic* needs WebGL and the WebGL photo transition;
  `?lite=1` turns the effect off.
- Demo URL parameters `?wx=clear|rain|snow|drizzle|thunder` and `?wxfx=off|simple|rich` to preview the weather and
  the effect without waiting for the forecast.
- **Poll mode for displays**: when `GET /api/health` returns `live: 'poll'`, the display skips the live stream and
  checks the config revision every 90 seconds. Self-hosted servers return `live: 'sse'` and keep the live stream.

### Fixed
- A screen whose private link was regenerated or whose paired device was revoked now keeps the language it was
  showing on the "This link is no longer valid" and pairing screens, instead of switching to the browser's language.

## [0.3.0] - 2026-10-09

Private display links and pairing, a one-line installer with the `marco` command, release packages, more icon
rules, a new logo and new screenshots, diagram and demo video.

### Added
- **Private display links**: every screen gets an unguessable link `/d/<key>` (random UUIDv4, 122 bits) shown in
  *Screen → Settings → Private link* with copy, QR code, open, **Regenerate link** and the ready-made Raspberry Pi
  command. The key binds the screen (`?screen=` is ignored with it).
- **Device pairing**: a display without a key (or at `/pair`) shows a 6-character code (31-symbol alphabet without
  look-alikes) and a QR code to `/admin/#pair=<code>`; *Connected screens → Pair a screen* claims it for a screen and the
  waiting display receives its own revocable device token (256 bits, stored hashed) through a secret pairing session
  id. Codes live 10 minutes, are single use, only valid while the display waits, and claims are rate-limited.
- *Connected screens*: how each display got in (private link, paired device, admin session, no key), **Paired devices**
  with last seen, edit (rename / move to another screen) and **Revoke**.
- **Display access** setting (*Security*): `private` (default for new installs) or `open` (legacy LAN mode). The
  dashboard, *Connected screens* and *Screen → Settings* recommend switching while open.
- Displays with a regenerated link, a revoked device or no key switch live (SSE `revoked`) to a "This link is no longer
  valid" / pairing screen that shows no family data and wipes the display's cached data.
- Setup wizard: the *Done* step shows the screen's private link and QR code (and the kiosk command with it); a display
  showing the welcome screen switches to a pairing code when setup completes.
- API: `GET /api/admin/display-links`, `POST /api/admin/display-links/:screenId/regenerate`, `GET/PATCH/DELETE
  /api/admin/devices[/:id]`, `POST /api/admin/pair/claim`, `POST /api/pair/start`, `POST /api/pair/status`; display
  credentials in `X-Marco-Key` (or `?k=` for the SSE stream and `/media/*`); `access`/`deviceName` in
  `GET /api/admin/displays`; `security.displayAccess` in the config. Exports with secrets carry the display keys and
  paired devices (hashes), so an import on a new server keeps every link and device working.
- `npm run demo` runs in private mode and prints each screen's private link (plus a paired demo device).
- **One-line installer**: `curl -fsSL https://marcohome.app/install | bash` (`install.sh` at the repository root).
  It asks what the device should do (all in one, server only, or screen only for a server elsewhere), or takes
  `--mode all|server|kiosk --url <private link> --port --dir --user --version --yes`. It checks the system (Debian
  12/13, Raspberry Pi OS Bookworm/Trixie, Ubuntu 22.04+; x86_64, arm64, armv7), the Raspberry Pi model, the desktop
  (labwc, Wayfire, X11, or X started from `~/.xinitrc`) and the read-only overlay, installs Node.js 22 when needed
  (checked against `SHASUMS256.txt`), downloads the prebuilt release and verifies its SHA-256, sets up the systemd
  service and the kiosk, and ends with the admin address and a QR code. `--dry-run` prints every action without
  changing anything; `--update` and `--uninstall [--purge]` are built in (uninstall asks first, with no as the
  default answer, and needs `--yes` when there is no terminal). Until a release is published it builds
  from git. A kiosk-only install downloads the four kiosk scripts it needs, so git is not required.
- **`marco` command**: `marco status`, `logs [-f]`, `restart`, `update` (checksum verified, switched in one step,
  rolled back if the new version does not start, never to an older version without `--force`), `url` (admin address and each screen's private link with QR
  codes), `version`, `uninstall` (keeps your data unless `--purge`).
- **Release packages**: tagging `v*` builds `marco-<version>.tar.gz` (server, built web interface, deploy scripts,
  no `node_modules`) with a `.sha256`, and publishes a GitHub release with the notes from this changelog plus
  `install.sh` and `install.sh.sha256`, so the installer can be checked before it runs. CI runs shellcheck on every
  shell script.
- **More icon rules**: 35 categories with about 400 keywords in English, Spanish and Portuguese (train, pharmacy,
  exams, swimming, haircut, coffee, drinks, parties, work, deliveries, repairs, cleaning, bin day, garden,
  deadlines, music lessons, babysitter and more). The list lives in `web/shared/iconRules.json`, shared by the
  server and the web UI. Existing installs get the new keywords and categories once, added after their own rules;
  nothing is removed or reordered, and rules deleted afterwards stay deleted (marker file `data/.iconrules-v2`).
- Gallery: choose which photos are in the rotation: an always-visible eye toggle on each photo (with a confirmation
  toast), an "N of M in rotation" counter, *All / In rotation / Hidden* filters and a selection mode to show or hide
  many photos at once. Hidden photos stay in the gallery (flag stored in `photos/.meta.json`, kept on replace) and
  are skipped by the display immediately; if everything is hidden the screen falls back to stock photos.
- Background → *Photo order*: `random` (default; shuffled without repeating the previous batch), `newest` or `name`.
  Sequential orders continue where the screen left off (`GET /api/photos?after=`) and wrap around.
- API: `PATCH /api/admin/photos/:file` accepts `{ hidden }`; new `POST /api/admin/photos/visibility` for bulk
  changes; `background.order` in the screen config; the `photos` stream event may carry `{ hidden: [...] }`.
- **Docs and media**: new screenshots of every admin page, the setup wizard, the display layouts and the pairing
  flow (WebP, in `docs/screenshots/`), a "How it works" diagram for light and dark themes, an animated preview and a
  poster frame (`docs/media/`). A 48-second demo video (`marco-demo.mp4`) is linked from the READMEs; it is kept in a fixed `media` release on
  GitHub because it is too big for the repository. The
  READMEs (English and Spanish) are rewritten around the one-line installer, with instructions to check it before
  running it.

### Changed
- The display API (`/api/display/*`, `/api/events`, `/api/weather`, `/api/news`, `/api/photos`, `/api/countdowns`,
  `/api/stream`, heartbeat) and `/media/*` require a display key, a device token or an admin session in private mode
  (`401 key_required` / `403 invalid_key`, no data). **Upgrading keeps your displays working**: a config saved by 0.2
  loads with display access `open`; switch to private in *Security* after opening each display's private link (or
  pairing it). Restoring an older backup or importing an older export keeps the current mode.
- Raspberry Pi docs and the setup wizard use the private link as the kiosk URL; on an all-in-one install
  `deploy/kiosk.sh` turns a keyless `http://localhost` URL into the screen's private link (read from the local data
  folder on every Chromium start; the kiosk log shows it redacted). `deploy/Caddyfile.example` explains what to expose
  in each mode.
- The private-link card and the setup wizard show the one-line kiosk command
  (`curl -fsSL https://marcohome.app/install | bash -s -- --mode kiosk --url <link>`).
- `deploy/install.sh` is now a thin wrapper around `install.sh` for git checkouts (same options as before, plus
  `--dry-run`); `marco update` on such an install runs `git pull` and rebuilds.
- `deploy/marco.service` takes the data folder and the `.env` path from the installer.
- Kiosk: Chromium starts with `--force-device-scale-factor=1` (override it in `KIOSK_EXTRA_ARGS`) and
  `--disable-translate`.
- New logo: two arches, one with the sun and one with the moon, inside an M-shaped frame. It replaces the calendar
  badge in the admin sidebar, login, setup wizard and the display's welcome and pairing screens, and comes as a
  favicon set (`favicon.svg`, 32 px PNG, 180 px `apple-touch-icon.png`, 512 px icon). Lockups for light and dark
  backgrounds are in `docs/`. The display page title is now "Marco".
- The server's Express app is built by `server/app.js` (`createApp()`), so the tests exercise the real middleware stack.
- Text clean-up in the docs, the admin and the display: plainer wording, and no em dashes in English, Spanish or
  Portuguese strings. Empty values in the admin show "–".

### Security
- Display keys, device tokens and pairing session ids are compared in constant time and never logged (server log URLs
  and activity-log data are redacted); every response sends `Referrer-Policy: no-referrer`, keyed responses
  `Cache-Control: private, no-store`, and `/d/*` adds `X-Robots-Tag: noindex`. Threat model and brute-force math in
  `SECURITY.md`.
- Open display streams follow every credential change, not only *Regenerate link* / *Revoke*: each stream keeps a hash
  of the key or device token it opened with and is re-checked after config saves, imports, session revocation and on
  every heartbeat. Importing secrets that replace a screen's key or drop a paired device closes the streams still
  using them (`revoked { code: "invalid_key" }`), and the import preview lists the links and devices it would change.
- Live streams opened with an admin session (previews, "View screen") close on *Log out everywhere*, a password change,
  an imported password, a disabled login method, a plain logout of the same browser and after the session lifetime.
- Moving a paired device to another screen closes its stream (after `reload`), so a client that ignores `reload` no
  longer receives the old screen's announcements.
- Restoring a backup or importing a bundle never changes *Display access*. The import preview says the mode is kept.
- The installer writes `.env` and `kiosk.env` with mode 600, never prints a private link in full, and keeps the
  folders it creates in a user's home owned by that user.

## [0.2.0] - 2026-10-09

First public release.

### Display
- Month calendar (configurable weeks), agenda and week views; five layouts (`bigCalendar`, `leftRight`, `topBottom`,
  `bigTime`, `agenda`), portrait and landscape, small-screen sizing and adaptive legibility over photos.
- Automatic emoji icons from editable keyword rules; birthdays with age ("🎂 Grandma Isabel (72)").
- Vacation-rental feeds (Airbnb "Reserved", Booking, property-management tools): check-in → check-out bars, guests as
  🧑🏻/🧒🏻/👶🏻/🐶 icons, 🚪 checkouts, blocked dates.
- Clock with seconds, weather (Open-Meteo or Home Assistant, indoor sensors, rain effect), RSS news ticker, countdowns,
  to-do list, message of the day, highlights ("Check-in today", "Next: …").
- Background photos (stock or your own gallery) with WebGL transitions, focal-point aware cropping and an ambient
  aurora; `?lite=1` for low-power devices; night mode.
- Invisible live refresh via Server-Sent Events, offline tolerance, instant announcements with chime, scheduled
  messages, identify / reload / night commands, multi-screen profiles (`?screen=slug`), built-in demo (`?demo=1`).

### Admin panel
- First-run setup wizard (language, admin password with strength meter, location, calendars with holiday presets and
  iCal test, look, display URL + QR code); no default password, optional `SETUP_TOKEN`; the display shows a welcome
  screen with a QR code until setup is done.
- Password and Google sign-in (allow-list), sessions management.
- Calendars (iCal/ICS and Google Calendar via OAuth), icon rules, local events with recurrence, birthdays (CSV import),
  filters & overrides with live preview, countdowns, weather, news, Home Assistant, photo gallery (in-browser
  optimisation, HEIC conversion, thumbnails, focal-point editor, duplicate handling).
- Multiple screens, connected displays, announcements and scheduled messages, API tokens and webhooks,
  backups / export / import, activity log, home dashboard, command palette (Ctrl/Cmd+K), English / Spanish / Portuguese.

### Deployment
- Raspberry Pi installer (all-in-one, server-only or kiosk-only with `--url`), systemd service, Chromium kiosk script,
  HDMI schedule script, Caddy example, Docker image and Compose file, `npm run demo`.

### Security
- Host-name allowlist against DNS rebinding (LAN names, IP addresses, `PUBLIC_URL`, `ALLOWED_HOSTS`); the CSRF
  guard also checks the `Origin` against it.
- "From the LAN" ignores clients relayed by a proxy missing from `TRUST_PROXY` and, for setup and weak passwords, the
  container gateway; the Docker image always asks for the setup token (`SETUP_REQUIRE_TOKEN=1`).
- Setup-token failures are counted on every setup endpoint (per IPv4 address / IPv6 /64, bounded table); an
  unreadable `secrets.json` stops the server instead of reopening setup; a previously configured install needs the token.
- The unauthenticated setup iCal test refuses loopback / link-local / metadata destinations and returns generic errors.
- Gallery photos (`/media/*`) are served only to LAN clients or a signed-in admin; an `ADMIN_PASSWORD` that breaks the
  password rules is LAN-only.
