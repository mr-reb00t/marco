# Using Marco

How to set Marco up in its admin and what every part of it does. Installing is in [INSTALL.md](INSTALL.md); connecting
Google, Outlook, Home Assistant, Immich and the rest is in [INTEGRATIONS.md](INTEGRATIONS.md).

| | |
|---|---|
| **Start here** | [How it works](#how-it-works) · [First steps](#first-steps) · [The admin](#the-admin) · [Your own menu](#your-own-menu) |
| **Screens** | [Private links & pairing](#private-display-links--pairing) · [Several screens](#screens-and-connected-devices) · [Carousels](#carousels) · [Android and e-ink](#android-tablets-and-tvs) · [When the server is down](#when-the-server-is-down) |
| **How they look** | [Layouts](#layouts) · [Style and glass](#style-and-glass) · [Easier to see](#easier-to-see) · [Planner](#a-planner-for-a-busy-family) · [Custom screens](#custom-screens) |
| **What they show** | [Calendars and events](#calendars-and-events) · [Lists and shopping](#lists-and-shopping) · [Family](#family-routines-stars-and-meals) · [Meals](#meals) · [Photos](#photos) · [Videos](#videos) · [Weather, news and widgets](#weather-news-and-widgets) |
| **Using them** | [Touch screens](#touch-screens) · [Phones](#family-access-a-dashboard-on-each-phone) · [Alerts and reminders](#alerts-and-reminders) · [Guests and nights](#guests-and-nights) · [Screen care](#screen-care-image-retention-and-burn-in) |
| **Looking after it** | [Monitoring](#monitoring) · [Backups](#backups-and-activity) · [What has had little testing](#what-has-had-little-testing) |

*This screen → Settings → Touch screen* means: the menu entry, its tab, and the card on that page. The search
(Ctrl/Cmd + K, or the magnifier) finds any of them by its name.

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/how-it-works-dark.webp">
  <img src="media/how-it-works-light.webp" width="100%" alt="How Marco works: Google Calendar, iCal feeds, Open-Meteo weather, RSS news and Home Assistant (webhook in) feed the Marco server at home (Raspberry Pi, NAS or mini PC), which keeps calendars, photos and alerts. It sends live updates to a living room TV and a Raspberry Pi kiosk through private links and to a kitchen tablet through a pairing code. You manage it from a phone or laptop.">
</picture>

- A small **server** at home reads your calendars, the weather and the news, and keeps your settings and photos in one
  folder. There is no database.
- A **screen** is a browser: a Raspberry Pi in kiosk mode, an old tablet, a TV. It opens its private link or is paired
  with a code. It never talks to Google or Home Assistant itself.
- The **admin**, at `/admin/`, is where you set everything up, from any phone or computer at home. What you save shows on
  the screens within a second.

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) and [API.md](API.md).

## First steps

After the [setup wizard](INSTALL.md#first-steps-the-setup-wizard), *Home* has a short list. Each step ticks itself when it is
done and can be skipped.

1. **Connect a calendar:** *Calendar → Calendars*. An iCal address works at once; Google and Outlook accounts need a
   [short set-up](INTEGRATIONS.md#connecting-google-calendar) the first time. You can also type events in *Local events*.
2. **Put Marco on a screen:** open Marco's address on the TV or tablet. It shows a code; type it in *Screens → Connected
   devices → Pair a screen*. A Raspberry Pi kiosk uses the [private link](#private-display-links--pairing) instead.
3. **Choose a layout:** *This screen → Layout*. The preview shows the change before you save.
4. **Add your family:** *Family → Members*, for routines, shifts, the school timetable and events with a face.

![Marco on a 1920x1080 display in the Modern style: clock, what is next, countdowns, the weather and a month calendar with events, birthdays and vacation rental stays](screenshots/display-1920x1080.webp)

## The admin

![Home page of the admin: the side menu, quick actions, private mode, send an alert, the screens, the weather now and the preview of the living room screen](screenshots/admin-home.webp)

| Menu entry | Pages |
|---|---|
| **Home** | Quick actions, screens, next events, alerts, recent activity |
| **This screen** | *Layout*, *Background*, *Settings*, *Date & time*, *Message* and *E-ink* of the screen chosen at the top |
| **Screens** | *Screens*, *Carousels*, *Connected devices* |
| **Calendar** | *Calendars*, *Local events*, *Birthdays*, *Countdowns*, *Filters & overrides*, *Icons* |
| **To-dos and lists** | Your lists, Todoist, Google Tasks, Microsoft To Do, Home Assistant lists |
| **Family** | *Members*, *Routines*, *Rewards*, *Pocket money*, *Timetable*, *Shifts*, *Bins*, *Access* |
| **Meals** | The week, the template, Mealie |
| **Photos and videos** | *Gallery* (with the photo folders), *Videos*, *Immich* |
| **Alerts** | *Alerts* (send, scheduled, event reminders), *Doorbell and motion* |
| **Weather and news** | *Weather* (with the warnings), *News* |
| **Widgets** | Pictures, web pages, electricity prices, commute times, currencies, values |
| **Home Assistant** | The connection, *Cameras* |
| **Connections** | Every service Marco can connect and how it is now, *Spotify*, *API & webhooks* (with MQTT), *Assistants (MCP)* |
| **System** | *Backups*, *Activity*, *Security*, *Status* (with the updates and the monitoring), *Menu* |

- **One screen or all of them:** the picker at the top says which screen you are editing. Each card says if it is for that
  screen only or for *All screens*. Calendars, birthdays, rules and the family belong to the whole house; the layout, the
  background, the language and the touch settings are each screen's own.
- **Saving:** the bar at the bottom appears when something has changed. Lists, stars, the menu and *Home* save at once.
- **Home:** *Customize*, at the bottom, moves, hides and adds cards (shortcuts, *Redeem a reward*, *Give or take stars*,
  *Add a to-do*, *Rewards asked for*).
- **Connections** says what each service gives, whether it is connected and, when it is not working, why. One button
  connects it, fixes it or opens its settings.
- **Languages:** English, Spanish, Portuguese, Dutch, Danish, Polish, German, Catalan, French and Italian. The admin and
  each screen have their own.

| | |
|---|---|
| ![Connections: a card for each service with what it gives and whether it is connected](screenshots/admin-connections.webp) | ![The search with the word night: actions, settings and events](screenshots/admin-home-palette.webp) |

<p align="center">
  <img src="screenshots/mobile-home.webp" width="230" alt="The admin on a phone: Home, with the bar at the bottom">
  <img src="screenshots/mobile-home-menu.webp" width="230" alt="The admin on a phone: the whole menu, opened with More">
  <img src="screenshots/mobile-calendars.webp" width="230" alt="The admin on a phone: the calendars, each with its last read and its switch">
</p>

### Your own menu

*System → Menu*, or the pencil at the foot of the menu:

- **Order and hide:** drag the entries by their handle or move them with the arrows, and hide the ones you do not use. The
  search still finds them, and a hidden entry shows again while it is open or has something to fix.
- **Add entries of your own**, up to 20, under up to 5 headings of yours: a page or a card (also of one screen, like the
  kitchen's background), an action (refresh the screens, night mode, private mode, a backup) or a link to any address,
  such as your router.
- **The pin** beside the title of a page adds that page, or takes it out.
- **On the phone**, the three shortcuts of the bar at the bottom can be chosen; *More* opens the whole menu.

It is the same in every browser. *Back to the usual menu* undoes it all.

![The Menu page: a heading called Every day with the week's meals, the kitchen background, night mode and a link to the router, which the side menu shows too](screenshots/admin-menu.webp)

## Private display links & pairing

Every screen is **private**: a browser only shows the calendar once it has opened the screen's private link or has been
paired. Without one it shows a pairing code and nothing else, so Marco is safe on a shared network or behind your own
domain.

| | |
|---|---|
| ![The private link card: QR code, the link, Regenerate link and the Raspberry Pi command](screenshots/admin-private-link.webp) | ![Pair a screen: the code, the screen to show and the name of the device](screenshots/admin-pairing-dialog.webp) |
| ![A new screen without a key shows a pairing code and a QR code](screenshots/display-pairing.webp) | ![A screen whose link was regenerated or whose device was revoked: it says that the link is no longer valid and shows a new code](screenshots/display-invalid-link.webp) |

- **Private link:** *This screen → Settings → Private link*, such as
  `http://homeserver.lan:3000/d/3f6c0a52-9d1e-4b7a-a2c4-0e5b8f1d2c37`, with a QR code and the command for a Raspberry Pi.
  Whoever has the link sees that screen and nothing else.
- **Pairing:** open the plain address (or `/pair`) on the new device. It shows a code of 6 characters and a QR code. In the
  admin, *Screens → Connected devices → Pair a screen*: type the code, choose the screen and confirm that the address
  shown is the device in front of you. It starts within two seconds. This suits TVs and tablets; the Raspberry Pi kiosk
  forgets a pairing when it restarts, so give it the link.
- **Taking it back:** *Regenerate link* replaces the link at once. *Revoke*, next to a paired device, cuts it off. Either
  way the screen deletes what it had kept and shows a new pairing code.
- **Open mode:** *System → Security → Display access → Open (local network)* lets anyone who reaches the server see the
  calendar without a key. Only for a home network you trust. Installs that began before 0.3 may still be in this mode; the
  admin recommends the switch.

How links are made and what is logged: [SECURITY.md](../SECURITY.md#private-display-links-and-pairing-threat-model).

![Security: private or open display access, sign-in with Google and the password](screenshots/admin-security.webp)

![Sign-in page of the admin](screenshots/admin-login.webp)

*System → Security* also has the password, *Two-step verification* (a code from an app on your phone after the password) and
*Sign out everywhere*.

## Screens and connected devices

*Screens → New screen* adds one, up to 12: "Living room", "Kitchen", "Hall". Each has its own layout, theme, background,
calendars and private link. A screen is a set of settings, not a device: two TVs can show the same one.

*Screens → Connected devices* lists every browser that shows a screen, with its address, size, version and how it got in,
and has *Reload*, *Identify* (the name in large letters for 10 seconds) and *Night / Day / Auto*. *Paired devices*, on the
same page, renames, moves and revokes them.

| | |
|---|---|
| ![Screens: living room, kitchen and household, each with its private link](screenshots/admin-screens.webp) | ![Connected devices: two screens online with their browser, size and night mode, and a paired tablet](screenshots/admin-displays.webp) |

### Carousels

*Screens → Carousels* shows several screens one after another on the same TV, each for as long as you choose (30 seconds to
begin with), with an animation between them. Every TV on the same carousel changes at the same moment. A carousel has its
own private link and can be paired like a screen.

It can rotate only at certain hours, wait while the doorbell or a large alert is on screen, and stay on one screen at night.
On a touch screen it can be swiped, held with a finger to pause it, and show small dots with its place.

### Android tablets and TVs

A small [app for Android, Android TV, Google TV and Fire TV](../apps/android/README.md) finds the server, keeps the screen on,
can open when the device turns on and is set up with the remote. It shows the same page as a browser. *Connected devices*
names it "Android TV · Marco" with its version.

### A screen on electronic ink

Each screen can also be a picture for an e-ink panel, in large type and in one of eight layouts: today, the month, two weeks,
the agenda, a column per person, the family board, the simple day or a photo. *This screen → E-ink*. See
[E-ink image](INTEGRATIONS.md#e-ink-image).

| | |
|---|---|
| ![The picture Marco draws for an 800x480 e-ink panel: the day, the next events, the weather and the next birthday, in black on white](screenshots/display-eink.webp) | ![The E-ink page: the preview of the picture, the panel, its size and its colours](screenshots/admin-eink.webp) |

### When the server is down

A screen that is on keeps showing what it had. One that is turned on or reloads while the server is down starts with its
last data and photos if it was opened:

- over **https** (your own domain, Marco Cloud) or on **the server itself** (`http://localhost:3000`), in any browser
- in the **Android app**, also over plain http at home

A browser that opens Marco as `http://192.168.x.x:3000` cannot: browsers only let a page keep itself over https. It shows its
error page until the server is back.

A small note says how old the data is and goes when the server answers again; nothing has to be reloaded. Taps that need the
server (lights, routines) do nothing meanwhile, and the *Guest wifi* card says that its code needs Marco. If a period of the
screen's private mode schedule begins, only the time and the date stay. To keep nothing on the screens, set `MARCO_OFFLINE=0`
([environment variables](CONFIGURATION.md#environment-variables-env)).

## Layouts

*This screen → Layout → Layout template*. They all work in landscape and portrait.

| Layout | For |
|---|---|
| **Big calendar** (the default) | The month, with the clock, what is next and the weather at the side |
| **Two weeks** | The same with two roomy rows |
| **Left / Right**, **Top / Bottom** | The photo and the calendar side by side, or one above the other |
| **Agenda** | The next days as a list that reads from afar |
| **Today** | The day hour by hour, the next event in large type and the weather of the coming hours |
| **Per person** | A column for each of up to five calendars, with today and tomorrow |
| **Board** | To-dos, countdowns, the message of the day, birthdays and a short agenda |
| **Planner** | [A full month for a busy family](#a-planner-for-a-busy-family) |
| **Big time** | A large clock over the photo |
| **Photo frame** | The photo, with a small clock card in the corner you choose |
| **Bedside** | A huge, very dim clock |
| **Simple day** | The day and what is next in a sentence, [for older people](#easier-to-see) |
| **Widget**, **Videos** | One widget, or your [videos](#videos), on the whole screen |
| **Routines**, **Family**, **Meals of the week** | The [kids layouts](#family-routines-stars-and-meals), in the *Kids* style |
| **Custom** | [Cards you place yourself](#custom-screens) |

| | |
|---|---|
| ![Agenda layout: the next days in two columns](screenshots/display-agenda.webp) | ![Big time layout: a large clock over a photo](screenshots/display-bigtime.webp) |
| ![Today layout: the next event in large type and the day hour by hour](screenshots/display-today.webp) | ![Per person layout: a column for each calendar with today and tomorrow](screenshots/display-people.webp) |
| ![Photo frame layout: the photo with a small clock card in a corner](screenshots/display-photoframe.webp) | ![Two weeks layout: the calendar with two roomy rows](screenshots/display-twoweeks.webp) |
| ![Board layout: agenda, message of the day, countdowns, to-dos and birthdays](screenshots/display-board.webp) | ![Bedside layout: a large, dim clock with the next event and the temperature](screenshots/display-bedside.webp) |
| ![The week view, with events as cards](screenshots/display-week.webp) | ![Left / Right layout with the light theme](screenshots/display-light.webp) |

<img src="screenshots/display-portrait-1080x1920.webp" width="260" align="right" alt="Top / Bottom layout on a portrait screen">

**What the calendar shows** is in *Calendar → Calendars → Calendar view*, for the screen chosen at the top: month, week or
agenda, how many weeks (or *Auto*), the days of the week, end times, places, and what happens on a day with too many
events: smaller lines, taking turns or "+N". Titles that do not fit slide.

**The message** under the clock is in *This screen → Message*; the clock, seconds, 12 or 24 hours and the time zone in
*Date & time*.

**On a slow device** (an old Raspberry Pi, some TVs), set *Photo transition* to *Fade* and *Ambient effect* to *None* in
*Background*, or add `?lite=1` to the address of the screen.

<br clear="right">

### Style and glass

*This screen → Layout → Display style*. *Modern* is the default: glass cards over the photo and few lines. *Classic* is the
original look. Both have every layout but the kids' and *Custom*, which are always Modern.

![The same screen in the Modern style (left) and the Classic style (right)](screenshots/display-modern-vs-classic.webp)

The glass can be automatic, clear or tinted, with a dark, light or photo-coloured tint, transparency, blur and a bright edge.
*Liquid glass*, off by default, makes the edges of each card bend the photo behind them; its *Automatic* mode does less when
the screen is slow, and Safari and Firefox always get the *Light* one.

![The side panel with five kinds of glass: automatic, clear, tinted, light tint and photo tint](screenshots/display-glass.webp)

| | | |
|---|---|---|
| ![Layout page: Modern, Classic, Kids or Custom, and the preview](screenshots/admin-layout.webp) | ![The layouts with their thumbnails](screenshots/admin-layouts.webp) | ![Glass settings over a dark and a bright photo](screenshots/admin-layout-glass.webp) |

*This screen → Settings* also has *Seasonal decorations* (Christmas lights, Halloween, New Year), *HTML over the screen* (it
runs no scripts) and *Custom CSS*.

### Easier to see

- **For everyone**, in *This screen → Layout → Appearance*: *High contrast* (solid cards, black or white text, the calendars'
  colours as bars), *Easier reading* (a clearer typeface, nothing in small letters, titles on two lines; the month shows fewer
  weeks to make room) and *Less motion*. Night mode still dims the screen.
- **For an older person, or someone with memory loss**, the *Simple day* layout says the day of the week, the part of the day,
  the time and the date in very large type, and what comes next in a sentence. At night it goes dark and says that it is
  night. Its options add a clock face, a photo, a note from the family, up to three more things of today and who uses the
  screen. Nothing has to be touched.

| | |
|---|---|
| ![Simple day: Friday, Afternoon, 17:12, 9 October 2026, and At 17:30, Dentist - Lucía. In 20 minutes.](screenshots/display-simple-day.webp) | ![High contrast and easier reading: solid black cards, white text and events with a coloured edge](screenshots/display-high-contrast.webp) |

### A planner for a busy family

With several events a day, the usual month fills up with "+3". *Planner* puts the clock and the weather on top and gives the
rest to the month, with automatic weeks and events as cards:

- **Weeks to show: Auto** picks 2 to 6 weeks, as many as fit with *Max. visible events per day* at a readable size.
- **Event style: Cards** shows the time on top and the title below, on up to two lines.
- On a landscape screen, *Time and weather* chooses where the clock and the weather go: at the side, or in a low strip at the
  top or the bottom, which leaves the whole width to the month.

Both options are in *Calendar → Calendars → Calendar view* and also work with the other layouts.

## Custom screens

*This screen → Layout → Custom → Open editor*. Start from a template (or *Copy my current design*) and drag cards onto a
grid of 24×16 cells (16×24 in portrait): clocks, calendars, the weather, photos, countdowns, the family, Home Assistant,
crypto, sports and stocks, a value you send from anywhere, or your own HTML. Up to 48 cards.

| | |
|---|---|
| ![Family screen: each child's routines with stars, rewards, countdowns, the week's meals, chores and birthdays](screenshots/display-custom-family.webp) | ![Home Assistant by room: lights, thermostat, blind, camera, door, music, an energy chart and sensors](screenshots/display-custom-home.webp) |
| ![Data screen: Bitcoin and Ethereum with their charts, live scores, stocks and coins](screenshots/display-custom-data.webp) | ![Everyday screen: a sidebar with the clock and the week's weather, the month, today and a note](screenshots/display-custom-everyday.webp) |
| ![Bento screen: cards of many sizes, an analogue clock, a photo, the heating, a to-do list and music](screenshots/display-custom-bento.webp) | ![Cinematic screen: a large clock over the photo, the weather, what is next and the music](screenshots/display-custom-cinematic.webp) |
| ![Light screen: the clock, the weather, the week, the to-do list, the heating, a blind and two lights](screenshots/display-custom-light.webp) | ![A dense hall screen in Compact density: the clock, the weather in five places, and the living room, the kitchen and outside with lights, sensors, a chart, a camera and the bins](screenshots/display-custom-dense.webp) |

The editor:

| | |
|---|---|
| ![Templates to start from](screenshots/admin-builder-templates.webp) | ![The cards by group on the left, here the family ones, and the page's settings on the right](screenshots/admin-builder-palette.webp) |
| ![Dragging the Countdowns card: the cells light up where it will land](screenshots/admin-builder-drag.webp) | ![Resizing a card with its corner: its new size in cells](screenshots/admin-builder-resize.webp) |
| ![Style tab of a card: glass, solid or no card, corners and accent colour](screenshots/admin-builder-inspector-style.webp) | ![Size tab: named sizes, width and height in cells and the text size](screenshots/admin-builder-inspector-size.webp) |

- **Content, Size and Style** of the chosen card are on the right. Nearly every card has a compact look for a tiny box, and
  *Page → Density → Compact* puts them closer together. *Preview* shows the real screen before you save.
- **When it shows:** each card can show only while something is true (a Home Assistant state, a value) or at certain hours, and
  can be hidden without deleting it. A small mark in the editor says why a card is not showing now.
- **Each calendar card** picks its calendars, and each photo card can have photos of its own.
- **Rotating card:** 2 to 6 cards in one spot, in turns. On a touch screen it can be swiped; *Change only by swiping* leaves
  the timer out. A card that shows only while something is true can also come on at once and stay while it is (*Show at once and
  keep while it is met*), for example a live camera while a motion sensor is on. If several are on, they take turns.
- **Weather in several places:** a weather card can have a place of its own, and *Weather in several cities* shows 2 to 8.
  *Wind* shows hour by hour the strength, the gusts and the direction, with a *Gust alert* if you want.
- **Navigation cards**, on a touch screen: go to another screen, back home, pause the carousel. On an all-in-one Raspberry Pi,
  also [Exit kiosk and Shut down](INSTALL.md#exit-kiosk-and-shut-down).
- **Portrait** is worked out from landscape until you change it.
- **Export this screen** saves the design without calendars, people, devices or photos. *Templates → From the community* lists
  the ones published on [marcohome.app/designs](https://marcohome.app/designs/): *Use this one* opens it like an imported file
  and nothing changes until you save. Marco connects to that website only while you use that part.

<img src="screenshots/display-custom-portrait.webp" width="240" align="right" alt="A portrait kitchen tablet: the clock, the weather, today's meals, the shopping list, an oven timer and two lights">

| | |
|---|---|
| ![Weather in several places, as cards, a list and a grid](screenshots/display-custom-places.webp) | ![A touch screen with buttons to the kitchen, the household and the living room, next to the clock, the weather and the agenda](screenshots/display-custom-nav.webp) |

<br clear="right">

### Household cards

![A screen with who works each day, both children's lessons, the moon, tonight's bin, a yellow note and the guest wifi code](screenshots/display-custom-household.webp)

| Card | What it shows | Where it is filled in |
|---|---|---|
| **Shifts** | Who works each day, the next days, or who is home tonight | *Family → Shifts* |
| **School timetable** | Today's lessons or the week, and what to bring | *Family → Timetable* |
| **Rubbish and recycling** | The bins that go out next, then the following days | *Family → Bins* |
| **Guest wifi** | A QR code phones join the network with | The card, in the editor |
| **Note** | A text, and what somebody drew on it with a finger | The card, in the editor |
| **Moon** | Tonight's phase and the next full and new moon | Nothing to fill in |

- **Shifts:** make the kinds of shift (name, colour, letters, hours), then tap or drag over the days of the cycle that repeats,
  and over the single days that differ. *In the calendars* can also show them as small marks or as events.
- **School timetable:** write the subjects once with their colour and what to bring, tap them to fill a day and copy it to
  others. Days off are dates or the days with events in a calendar. From the hour you choose (17:00 to begin with) the card
  says what to bring tomorrow.
- **Bins** go out on fixed days, every few weeks, or on the days a calendar has an event with one of their words. *Reminder*
  sends an alert that evening.
- **Guest wifi:** the password is saved on the server and never shown again, but the code itself contains it: anyone who can see
  the screen can join. *Only when there are guests* shows the card while private mode is on.
- **Note:** on a touch screen, a tap opens it large to draw. Several screens can show the same note.

*Shifts* and *School timetable* need *Family* turned on. A screen in private mode hides both, and the notes.

### Data cards

| Card | Source | Key |
|---|---|---|
| **Crypto:** up to 6 coins with their curve | [CoinGecko](https://www.coingecko.com/) | none |
| **Sports:** live scores, next games and results of up to four teams or competitions | ESPN's public site (undocumented, so it may change without notice) | none |
| **Stocks:** up to 12 symbols | [Finnhub](https://finnhub.io/) | your own, free: in the card's settings |
| **Currency:** up to 6 pairs | see [API.md](API.md#exchange-rates) | none |

![The Data group and the Crypto card's settings](screenshots/admin-builder-data.webp)

The server asks for the numbers and shares them with every screen. A failed call keeps the last ones and says how old they are.

**Values from anywhere.** The *Value* card shows a number or a short text you send with an [API token](INTEGRATIONS.md#api-tokens-and-webhooks)
that has the *Values* permission: solar production, the washing machine, a battery.

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"values":[{"key":"solar.today","value":12.6,"unit":"kWh"},{"key":"washer","value":"Done"}]}' \
  http://homeserver.lan:3000/api/hooks/values
```

A screen only receives the keys its cards show. Details and a Home Assistant automation: [API.md](API.md#pushed-values-valor).

## Calendars and events

![Calendars: two Google calendars, the public holidays, a holiday let and the school, each on one line with its last read and its switch](screenshots/admin-calendars-google.webp)

- **Calendars** come from iCal addresses, Google, Outlook and Microsoft 365, iCloud and other CalDAV servers, and Home
  Assistant: [how to connect each one](INTEGRATIONS.md#calendars). *More options* on each has its address, type, what it shows
  in private mode and whether Marco can write to it. *Merge repeated events* shows once an event that is in several calendars.
- **Local events** are Marco's own: once, or every so many weeks, months or years, with exceptions. An event can be for one
  person of the family. They can be read from a phone with a [private link](INTEGRATIONS.md#marcos-own-calendar-on-your-phone),
  and *From a photo or a text* takes them [out of a school letter](INTEGRATIONS.md#events-from-a-photo-a-pdf-or-a-text).
- **Birthdays** show with the age when you give the year. Import them from a CSV or a contacts file (.vcf), or let Google bring
  those of your contacts. *Tidy birthday titles* turns "Astrid's Birthday" into "🎂 Astrid".
- **Countdowns** to dates, birthdays and the events you flag.
- **Filters & overrides** hide events by a word ("Not available"), rename them, or give them an emoji and a colour.
- **Icons** adds an emoji by itself: 35 rules with words in the ten languages, that you can edit and test.
- **Vacation rentals** (Airbnb, Booking...) show as bars from check-in to check-out, with the guests as faces
  ([set-up](INTEGRATIONS.md#vacation-rentals)).

| | | |
|---|---|---|
| ![Local events, with the next ones first](screenshots/admin-local.webp) | ![An event: day and time, repeat, whose it is, place and countdown](screenshots/admin-local-edit.webp) | ![Birthdays: the next ones, the calendar and the people](screenshots/admin-birthdays.webp) |
| ![Countdowns: how many show, the dates and the automatic ones](screenshots/admin-countdowns.webp) | ![Filters: hide, rename and restyle events](screenshots/admin-filters.webp) | ![Automatic icons: a title to test and the rules](screenshots/admin-icons.webp) |

**Changing events from a screen or a phone.** Marco always writes to its own calendar. For a Google, Outlook or CalDAV calendar,
turn on *Marco can write to this calendar* in its *More options* ([what it needs](INTEGRATIONS.md#letting-marco-write-to-a-calendar)).
Then events are added and changed on a [touch screen](#add-and-change-events), and added from the family's
[phones](#family-access-a-dashboard-on-each-phone).

## Lists and shopping

*To-dos and lists → Your lists → New list*, up to 12, of to-dos or of shopping. They save at once and every screen and phone
follows.

<img src="screenshots/mobile-shopping.webp" width="230" align="right" alt="The shopping list on a phone, by aisle, with quantities and a box to add more">

- **A shopping list** groups by aisle, understands *2 milk* and *500 g flour*, adds up what is typed twice and offers what you
  buy often. An item in the wrong aisle is moved with the three dots next to it, and Marco remembers.
- **The order of a to-do list:** drag a task by the handle on its right, in the admin or on a phone. With a keyboard, use the
  arrow keys on the handle.
- **On a screen:** choose the lists under *On this screen*, or in a *To-do list* card of a Custom screen. A card with only
  shopping is drawn by aisle in large type.
- **On a phone:** a person with *See and change the lists* has every list on their own page
  ([Family access](#family-access-a-dashboard-on-each-phone)). A list with *On the family page* on is also on the family link.
  In a shop without signal an open page keeps working and sends the changes later.
- **On a touch screen:** a tap ticks, and "+" adds with a keyboard and suggestions.
- **From the meals:** *Meals → Add ingredients to the shopping*, also on the phone. Choose the days, untick what you have and
  add the rest. Mealie recipes bring their ingredients; those of a meal you typed are filled in once and offered the next time.
- **From other services:** [Todoist](INTEGRATIONS.md#todoist), [Google Tasks](INTEGRATIONS.md#4-google-tasks-optional),
  [Microsoft To Do](INTEGRATIONS.md#connecting-outlook-hotmail-or-microsoft-365) and
  [Home Assistant](INTEGRATIONS.md#home-assistant-calendars-and-to-do-lists).
- **From a script:** [`/api/hooks/lists`](API.md#lists-from-home-assistant-or-a-script).

<br clear="right">

## Family: routines, stars and meals

Turn on *Show the family on the screens* at the top of *Family*. Up to six people, each with a name, an emoji or a photo, a
colour and, if you like, their own calendar. Only the ones marked *Is a child* earn stars.

- **Routines:** what each person does in the morning, afternoon, evening or any time, on which days and for how many stars (0 to
  20). *Add example routines* fills in a few.
- **Chores**, on the same tab, have no time of day: *One person*; *Take turns*, where the turn goes to the next one when someone
  does it, not by the calendar; or *Up for grabs*, optional, with the stars for whoever does it first. They repeat *On its days*,
  *When it's done* (right away, after a while, or when a grown-up says so) or *Once*. *Today* has the parent controls: tick it
  for someone, *Skip this turn*, give the turn to another.
- **Rewards:** what the stars buy. Each child's balance, adjustments with a note, and the history with *Undo*. A child can ask for
  a reward from a phone, and nothing is taken until a grown-up approves.
- **On the screen:** the *Kids* style in *Layout* has *Routines* (a card per person), *Family* (today for everyone) and *Meals of
  the week*. The same things are cards for a Custom screen.
- **Ticking:** in *Family → Access*, *Allow ticking by touching this screen*; or from a phone with the *Family link*, a small page
  without a login that shows the routines, the rewards and the meals, never the calendars. *Create a new link* stops the old one.
  Its QR code shows on the screens that have a kids layout.
- **With guests:** *Family → Access → In private mode* shows only initials or hides the routines.

What was done is kept for 90 days; older entries are added to each balance, so the stars never change.

### Pocket money

*Family → Pocket money* keeps a money balance per child, apart from the stars. It is a notebook: Marco writes down what you give,
and never moves real money. Off until you turn it on.

- **Allowance:** an amount for each child, every week or every month, on the day you choose. It adds itself that day, once. If
  Marco was off, it is added when it is back. The 31st is the last day of a shorter month. The first one is the next time the day
  comes.
- **Pay:** when you hand over the money, note it here. Paying more than there is asks first and leaves the balance below zero: an
  advance.
- **Add or take off:** a present, or something broken. With a note if you like.
- **Stars into money:** optional, at a rate you set, such as 20 ⭐ = 1.00 €. A child asks from their own page, and nothing moves
  until you approve it in *Family* or on *Home*.
- **History:** the last movements, each with *Undo*. Undoing an exchange gives the stars back. An allowance you undo is not added
  again. After 90 days only the balance is kept.
- **Who sees it:** you, each child on their own page (only theirs), and the screens with the *Pocket money* card. Never a screen in
  private mode. The family page shows it only with *Show on the family page*, because whoever has that link sees every child's.

Changing the currency converts nothing: the amounts stay the same in the new one.

### Family access: a dashboard on each phone

*Family → Access → Family access → Add person* gives somebody their own page on the phone (`/my`), without the admin password. Tick
what they may do:

| Permission | |
|---|---|
| *Send messages to the screens* | with their name, for 1 minute, 10 minutes or an hour |
| *Turn private mode on and off* | on every screen at once |
| *Switch between night, day and auto* | on every screen or just one |
| *Add to-dos* | to the household's list, without seeing what is on it |
| *See and change the lists* | every list, the shopping too: this is the one to add to the shopping from a phone |
| *Add events to the local calendar* | also in the calendars Marco can write to |

They get in with a link, shown once, or with *Show a code*: the code is on a screen for two minutes. Each phone is listed under its
person and can be removed alone. What you take away counts from the next tap. Nobody with this access sees the admin, the
calendars, the photos or the passwords, and what they do is in *Activity* with their name.

If Marco is behind a proxy or a tunnel, set `TRUST_PROXY` ([Remote access](INSTALL.md#remote-access-with-https)): otherwise every
phone from outside shares one limit of wrong tries.

## Meals

*Meals* plans breakfast, lunch, snack and dinner (choose which) for each week. A week without a plan shows the *Template*. *Copy
last week*, *Save as template* and *Clear this week* save typing. If you plan in Mealie, Marco
[can read it](INTEGRATIONS.md#meal-plan-from-mealie).

## Photos

*This screen → Background → Source* chooses where the photos of a screen come from:

| Source | |
|---|---|
| *Stock* (the default) | free photos from [picsum.photos](https://picsum.photos/), by topic |
| *My gallery* | the ones you upload in *Photos and videos → Gallery* |
| *Mixed* | both |
| *Immich* | [albums of your library](INTEGRATIONS.md#immich-photo-albums) |
| *Folders* | [a folder of the server or a NAS](INTEGRATIONS.md#photos-from-a-folder-or-a-nas), without copying it |

| | |
|---|---|
| ![Gallery: the place to drop photos, the photo folders and the photos in rotation](screenshots/admin-photos.webp) | ![Frame photo: the point that must always be seen and how each layout crops it](screenshots/admin-photos-focus.webp) |

- **Uploading:** drag them in (JPG, PNG, WebP, AVIF, GIF and iPhone HEIC, up to 100 MB each). Your browser turns them upright and
  makes them smaller first. A name that exists already asks whether to replace, keep both or skip.
- **Framing:** Marco looks for faces and what stands out, so the clock does not cover them. Click a photo to change it.
- **The eye** on each photo takes it out of the rotation without deleting it.
- **Order:** random, newest first or by name. *Change photo every*, *Brightness* and the transition are on the same card.
- **Special backgrounds:** other photos on some days: an event today with a word, between two dates, a single day or a birthday.
  The first rule that matches wins.
- **Live Photos and videos:** with Immich and with folders, a Live Photo can move over its still and videos can take their turn.
  Off until you choose it, under the albums. A video can also repeat, at once or with a fade between its end and its beginning:
  with a single video in the album, it is the background for good ([how](INTEGRATIONS.md#immich-photo-albums)). On a touch
  screen a photo opened with a tap plays too.
- **A video behind the calendar:** *Ambient effect → Video* plays one short clip (clouds, the sea, a fire) in the place of the aurora,
  again and again; on a Custom screen it is *Background → Video* in the editor. See [below](#a-video-behind-the-calendar).
- **Effects:** *Ambient effect* behind the calendar, and *Weather effect* over the photo: *Simple* (the default), *Realistic* (drops
  on the glass, snow, sun rays) or *Disabled*.

| | |
|---|---|
| ![Background with Immich: the albums, whether videos show, and Live Photos once](screenshots/admin-live-photos.webp) | ![A photo with a name that already exists: replace, keep both or skip](screenshots/admin-photos-conflict.webp) |

![Realistic rain over the photo, an analogue clock and a scheduled message](screenshots/display-rain.webp)

## Videos

Upload them in *Photos and videos → Videos* (MP4, MOV or WebM, up to 2 GB each). MP4 with H.264 plays on every TV; the others, in
many browsers. The *Videos* layout plays them on the whole screen, and the *Video* card of a Custom screen does the same inside a
card. Each picks all of them or some, the order, the fit and the sound, which is off by default. Many TVs do not play sound
until somebody touches the screen.

When a screen cannot play a video, the admin says so: on that device in *Screens → Connected devices*, and next to the video in
*Photos and videos → Videos* and where the video behind the calendar is chosen. Try an MP4 with H.264 at 1080p and 30 fps: videos of
an iPhone are often HEVC, which many screens do not open. Some TVs play a video and tell Marco nothing of its picture; then it says that it may
not be visible there, and only looking at the screen tells. An upload that your own browser cannot open is kept, with a note next to it.

### A video behind the calendar

*This screen → Background → Ambient effect → Video*. Under the tiles, choose one video of this server or of an Immich album, how it
repeats (at once, with a short or long fade, or [forwards and backwards](INTEGRATIONS.md#immich-photo-albums)) and how much it is
darkened; the preview shows it before you save. It starts at 80 %, where the events can be read over the brightest clip. With the
light theme it is made lighter instead.
On a Custom screen the same setting is in its editor: with no card selected, *Background → Video*. There the video is always darkened,
and it starts at 50 % because the cards have a surface of their own, or at 80 % when one has none.

- It shows where the aurora does: not in *Photo frame*, *Big time*, *Simple day*, *Bedside* or the kids layouts, nor with a photo behind
  the whole screen.
- When it has no picture to show (it cannot play, or it takes more than a few seconds), its still picture is there, or the calm look of
  the aurora until it plays.
- It has no sound. Its last picture stays still at night, in lite mode, with less motion and on a page nobody sees. In private mode with
  the photos hidden it is gone.
- A Raspberry Pi or a TV stick moves one video at a time: with this one, the clips among the photos stay still, and next to a *Video*
  card this one does. Its cards are plain there, without glass.
- A clip of 10 to 30 seconds at 1080p or less is enough. H.264 plays everywhere. Keep it under about 80 MB: the screen has a clip like
  that whole after its second round and does not download it again, a larger one is read again, in part or whole, each time round.

## Weather, news and widgets

- **Weather:** the place, the units and [where the forecast comes from](INTEGRATIONS.md#weather) are in *Weather and news →
  Weather*. *Location of this screen* gives one screen the weather of another place.
- **Weather warnings:** *Show the official warnings* puts the most important one next to the weather, with its colour. IPMA in
  Portugal, MeteoAlarm in the rest of Europe, the National Weather Service in the United States. Choose from which colour and
  which types. When an orange or red one starts, the screens say so once; in the quiet hours, only the red ones. Off by default.
- **Air and pollen:** the air quality and today's highest pollen, next to the wind. Pollen has data only in Europe and in season.
- **News:** headlines of any RSS feed.
- **Widgets:** a picture or a web page, [electricity prices](INTEGRATIONS.md#electricity-prices),
  [commute times and currencies](INTEGRATIONS.md#commute-times-and-exchange-rates) or values, in a corner or the side column of
  any layout. They do not show in private mode.
- **Now playing:** [the song on Spotify](INTEGRATIONS.md#showing-what-plays-on-spotify), under the clock or in a card.

![Today layout with an orange wind warning, the air quality and the pollen under the weather](screenshots/display-warning.webp)

## Touch screens

*This screen → Settings → Touch screen → Responds to touch*. It is off by default; when a screen takes fingers and has it off, Marco
asks on *Home*. With it on:

- **Tap an event** to read it in large type with its place and notes, or **a day** to see all of its events. The arrows next to the
  month move it and *Today* comes back. To keep the notes of a calendar off the screens, turn off *Show notes on touch screens* in
  its *More options*.
- **Tap** a day of the forecast to see its hours, a headline to read it whole, a photo to see all of it, a countdown, a card with
  more than fits. Long lists scroll.
- **Tick** routines, chores and to-dos, and use the buttons and the Home Assistant controls of a Custom screen.
- **It comes back by itself** after 2 minutes without a touch (*Go back by itself after*: 1, 2, 5 or 10).

A screen in private mode shows only "Busy" and the time. Everything below has its own switch in the same card and is off until you
turn it on.

### Add and change events

![A new event on the screen: the title, day, time, repeat and whose it is on the left, and a keyboard on the right](screenshots/display-add-event.webp)

- **Add:** tap a day, then *Add event*. **Change or delete:** tap an event, then *Edit* or *Delete*. One that repeats asks *Only
  this day* or *All of them*.
- The keyboard on the screen has the letters of its language: keep one pressed for its accents. A real keyboard works too.
- A form left half done closes by itself, and *Continue with…* brings it back for a minute.
- **Press, hold and drag** (its own switch): hold a finger on an empty day or hour to add an event there, or on an event to take it
  to another day or time.
- If the calendar does not take the change, it is undone and the screen says why. Birthdays, holidays, stays and calendars Marco
  can only read do not move.

### Swipe the calendar and the photos

*Swipe the calendar* goes to the next or previous month, week or days; *Swipe the photos*, to the next photo on *Photo frame* and the
*Photos* card. In a carousel that is swiped too, a stroke that starts on the calendar or the photo is for them, and one that starts
anywhere else is for the carousel.

### Quick menu

![The quick menu over the calendar: brightness, volume, night mode, private mode, black screen, timers and reload](screenshots/display-quick-menu.webp)

Swipe down from the top edge, or tap the small handle that shows after a touch: brightness (until the morning or until you change
it), volume, night mode, private mode for 1 hour, 3 hours or until it is turned off, black screen, timers, reload and other screens.
It changes this screen only, except private mode, which covers every screen of its carousel. While a screen is private, its menu
only offers the screens of its carousel and others that are private too.

### Kitchen timers

Several at once, with a name. Set them from the quick menu, the *Timers* card, the family page or a person's phone: the usual times
with one tap, or any up to 24 hours. They run in a corner, ring on every screen that shows them, and have *+1 min*, pause and stop.
They go on after a restart. From Home Assistant or a script: [`/api/hooks/timers`](API.md#kitchen-timers-from-home-assistant-or-a-script).

### Change the week's meals

Tap a meal in the *Meals of the week* and *Family* layouts or the meals cards, and type another or pick one you have had. Meals from
Mealie are changed in Mealie.

### Undo

After moving or deleting an event or changing a meal, *Undo* shows for 6 seconds. *Undo after ticking and redeeming* adds it to
routines, to-dos and rewards. A moved or deleted event only reaches its calendar when those seconds are over.

### A PIN for what not everyone should touch

*This screen → Settings → PIN for touch screens*: 4 to 6 digits, one for the whole house. Choose what asks for it: changing or
deleting events, redeeming rewards, Home Assistant controls, leaving private mode, the quick menu. Once typed, that screen stays open
for 5 minutes. After 5 wrong tries it waits, longer each time; after 100 in a day in the whole house, every screen waits. Save the
PIN again to go on at once. In a carousel, leaving private mode asks for it while any of its screens is private.

Without a PIN, anyone in front of the screen can turn private mode off from the quick menu.

## Alerts and reminders

![A message over the calendar: The washing machine is done, time to hang the laundry](screenshots/display-announcement.webp)

- **Send an alert now**, in *Alerts*: title, text, emoji, style, how long, sound and which screens.
- **Scheduled messages** show at fixed hours on the days you choose ("Take out the bins", Tuesday and Friday from 20:00 to 22:00).
- **Event reminders:** "In 15 minutes: Dentist", in a small message that does not cover the calendar. Choose up to four times, which
  calendars and which screens. Never for all-day events or on a screen in private mode.
- **When to leave:** with *Say when it is time to leave* and your [Google Maps key](INTEGRATIONS.md#commute-times-and-exchange-rates),
  an event with a place says "Leave at 17:10 to get there".
- **Doorbell and motion:** the camera on the whole screen, or in a window in a corner, when somebody rings or something moves
  ([set-up](INTEGRATIONS.md#doorbell-camera)).
- **From outside:** [Home Assistant, a script](INTEGRATIONS.md#api-tokens-and-webhooks) or [MQTT](INTEGRATIONS.md#mqtt).

*Alerts on this screen* has the sound and the volume of each screen.

![Alerts: a message with its style, time on screen, sound and screens, and a preview](screenshots/admin-alerts.webp)

## Guests and nights

- **Private mode** hides what is yours when there are guests: events show as "Busy" or not at all, and notes, shifts, reminders and
  cameras go. Turn it on from *Home* or the search, on the phone, from a touch screen or from Home Assistant, for 1 hour, 3 hours,
  until tomorrow or until you turn it off. *This screen → Settings → Private mode* has a schedule and whether your photos hide too.
  Each calendar says in *More options* what it shows.
- **Night mode** (*This screen → Settings → Night mode*, off by default) dims the screen, shows the bedside view or turns it black
  between two hours, 23:00 and 07:00 to begin with. *Connected devices*, the quick menu and Home Assistant can change it by hand.

### Screen care (image retention and burn-in)

A screen that shows the same clock all day can keep a faint ghost of it. *This screen → Settings → Screen care*, all off by default:

- **Pixel shift:** every 3 minutes everything moves a few pixels, slowly.
- **Refresh sweep:** solid colours fade over the whole screen for a few seconds, once a day or every few hours. It never flashes nor
  covers an alert.
- **Black at night:** fully black between two times. Alerts and the doorbell still show, and a tap wakes a touch screen.
- **Dim fixed parts:** the big clocks and the lines of the calendar, a little dimmer.

## Monitoring

*System → Status → Monitoring* sends a message when a screen goes offline or a calendar stops updating, and another when it is back: on
your other screens, to an address of yours (ntfy, n8n...) or to Home Assistant. Marco learns in about three days at what hours each
screen is usually on, so a TV turned off at night is not a problem. If Marco itself is off, no message leaves it.

*Status* also says what is failing now and has the [updates](INSTALL.md#updates).

## Backups and activity

- **Change history**, in *System → Backups*: what each save changed, by whom, and *Go back to this version*, which first shows what
  will change. Going back is one more entry, so it can be undone. Your lists stay as they are now.
- **Automatic backups:** each save keeps the settings from before, the last 20. *Restore* also brings back the lists.
- **Export** downloads the settings as one file. With *Include secrets* it has the passwords, links and tokens too: keep it somewhere
  safe. **Import** shows what will change and lets you choose the parts.
- **Photos** are not in the export: *Download photos (.zip)* saves the gallery.
- **To another Marco**, Marco Cloud included, take the export and import it there. Without secrets, the screens are paired again and
  the accounts connected again; the preview says what cannot come.

| | |
|---|---|
| ![Change history: each save with its changes in words and a button to go back](screenshots/admin-history.webp) | ![Backups: export, import, the photos and the automatic copies](screenshots/admin-backups.webp) |

*System → Activity* has the sign-ins, the saves, the alerts, what each person and token did, and the errors. Passwords, tokens and
addresses are never written there.

![Activity log with its filters](screenshots/admin-activity.webp)

Before you update to a new version, see [Before you update](INSTALL.md#before-you-update-and-going-back-to-an-older-version). What
is in the `data/` folder: [CONFIGURATION.md](CONFIGURATION.md#data-directory).

## What has had little testing

Everything here has automatic tests, but some parts have been tried only against simulated servers or on an emulator. They should
work; if one does not, please [open an issue](https://github.com/mr-reb00t/marco/issues) with your device and version.

| Part | Tried so far |
|---|---|
| The Android app | An Android 13 emulator and partly Android 11. Not on a real TV, tablet or Fire TV |
| Marco as a Home Assistant app | A simulated Supervisor. The integration, the calendars and the lists, on a real Home Assistant |
| Writing to Google, Outlook and CalDAV calendars | Simulated servers. Try it first on a calendar that does not matter |
| E-ink panels | The picture, not a real panel |
| Photos from a NAS (Nextcloud, Synology, QNAP) and MQTT | Simulated servers. A folder of the server itself, for real |
| Live Photos and videos | A real Immich library, one album with 33 Live Photos and 7 videos. From a folder, only sample files |
| Alerts in a window, and a live camera inside a *Rotating card* | Chrome with simulated cameras. Not a real camera, a Raspberry Pi or a TV |
| Carousels on a slow board | The fade between screens, on a real Raspberry Pi |
| Touch gestures | Touches sent by Chrome, not every panel |
| When to leave, and reading photos with an online provider | Simulated answers, not a real key |
