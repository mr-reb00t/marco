# Using Marco

What Marco shows and how to set it up in the admin panel: layouts, calendars, the family features, custom screens,
photos, several screens, alerts and backups. Connecting outside services (Google, Microsoft, iCloud, Home Assistant,
Spotify, Mealie, weather, electricity prices...) is in [INTEGRATIONS.md](INTEGRATIONS.md); installing is in
[INSTALL.md](INSTALL.md).

**Contents:** [How it works](#how-it-works) · [The display](#the-display) · [The admin panel](#the-admin-panel) ·
[Planner](#a-planner-for-a-busy-family) · [Family](#family-routines-stars-and-meals) ·
[Family access](#family-access-a-dashboard-on-each-phone) · [Custom screens](#custom-screens) ·
[Data cards](#data-cards) · [Private links & pairing](#private-display-links--pairing) · [Photos](#photos) ·
[Several screens](#screens-and-connected-devices) · [Alerts](#alerts-and-scheduled-messages) ·
[Backups](#backups-and-activity)

## How it works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="media/how-it-works-dark.webp">
  <img src="media/how-it-works-light.webp" width="100%" alt="How Marco works: Google Calendar, iCal feeds, Open-Meteo weather, RSS news and Home Assistant (webhook in) feed the Marco server at home (Raspberry Pi, NAS or mini PC), which keeps calendars, photos and alerts. It sends live updates to a living room TV and a Raspberry Pi kiosk through private links and to a kitchen tablet through a pairing code. You manage it from a phone or laptop.">
</picture>

- One small **Node.js server** (no database, no native modules) fetches and caches your calendars, weather and news,
  stores your settings and photos in a `data/` folder and serves two web apps.
- **Displays** are just browsers: a Raspberry Pi in kiosk mode, an old tablet, a smart-TV browser. Each one opens its
  screen's **private link** (`/d/<key>`) or is **paired** with a code. They receive changes right away through
  Server-Sent Events.
- The **admin panel** at `/admin/` works from any phone or computer on your network.
- Home Assistant can push alerts and night mode through webhooks, and Marco can read its weather and sensors.

More detail: [ARCHITECTURE.md](ARCHITECTURE.md) and [API.md](API.md).

## The display

![Marco on a 1920x1080 display in the Modern style: clock, highlights, countdowns, weather and a month calendar with events, birthdays and vacation-rental stays](screenshots/display-1920x1080.webp)

| | |
|---|---|
| ![Agenda layout with the next days listed in two columns](screenshots/display-agenda.webp) | ![Big clock layout over a full-screen photo](screenshots/display-bigtime.webp) |
| ![Week view](screenshots/display-week.webp) | ![Light theme with the calendar on the left and the photo on the right](screenshots/display-light.webp) |
| ![Announcement overlay sent from Home Assistant](screenshots/display-announcement.webp) | ![Analog clock, rain effect over the photo and a scheduled message](screenshots/display-rain.webp) |

**Layouts for every room.** *Today*, *Per person*, *Photo frame*, *Two weeks*, *Board* and *Bedside*:

| | |
|---|---|
| ![Today layout: the day hour by hour with a line for now, the next event in large type and the hourly weather](screenshots/display-today.webp) | ![Per person layout: one column per calendar with today and tomorrow](screenshots/display-people.webp) |
| ![Photo frame layout: the photo with a small clock card in a corner](screenshots/display-photoframe.webp) | ![Two weeks layout: the month grid with two roomy rows](screenshots/display-twoweeks.webp) |
| ![Board layout: agenda, message of the day, countdowns, to-dos and birthdays](screenshots/display-board.webp) | ![Bedside layout: a large, dim clock with the next event and the temperature](screenshots/display-bedside.webp) |

**Modern or Classic, per screen.** Modern is the default; Classic keeps the original look:

![The same screen in the Modern style (left) and the Classic style (right)](screenshots/display-modern-vs-classic.webp)

**Or build your own.** *Custom* screens put any cards, at any size, wherever you want them: the calendar, the
family's routines, your Home Assistant lights, heating and blinds, crypto, sports and stocks. Several screens can take
turns on one TV in a carousel. See [Custom screens](#custom-screens).

**Glass options** (Modern style): automatic, clear or tinted glass, with a dark, light or photo-coloured tint,
transparency, blur and a light edge:

![The side panel with five glass settings: automatic (the default), clear, tinted, light tint and photo tint](screenshots/display-glass.webp)

*Liquid glass* (off by default, per screen) makes the edges of each card bend the photo behind them, like a lens. Its
*Automatic* mode drops the colour fringes or switches to *Light* when the screen is slow; Safari, the iPad and Firefox
always get *Light*.

<img src="screenshots/display-portrait-1080x1920.webp" width="280" align="right" alt="Portrait layout at 1080x1920">

- **Calendar:** month (a number of weeks, or *Auto*), agenda and week views; thirteen layouts (*big calendar*,
  *two weeks*, *left/right*, *top/bottom*, *agenda*, *today*, *per person*, *board*, *big time*, *photo frame*,
  *bedside*, *planner*, *simple day*) plus three for kids (*routines*, *family*, *meals of the week*), landscape or portrait, each
  calendar with its own colour.
- **Busy days:** a day with more events than fit lists them as small one-line entries, and weeks with more events get
  more height; what still does not fit takes turns.
- **Planner for busy families:** events can show as *cards* (the time on top, the title below on up to two lines,
  stacked in each day) instead of one-line chips, and *Auto* weeks picks 2 to 6 rows so every day fits its events at a
  readable size. The *Planner* layout puts the clock, the date and the weather on top and the month below; see
  [A planner for a busy family](#a-planner-for-a-busy-family).
- **Layouts for every room:** *Today* shows the day hour by hour with a line for now, the next event in large type and
  the weather for the coming hours (the kitchen in the morning). *Per person* gives each calendar its own column with
  today and tomorrow (pick up to five in *Layout*). *Board* is a family organisation board: to-dos, countdowns, the
  message of the day, upcoming birthdays and a short agenda. *Photo frame* leaves the photo alone with a small clock
  card in the corner you choose. *Bedside* is a huge, very dim clock with the next event and the temperature that
  dims further at night. *Two weeks* is the month grid with two roomy rows.
- **For older people, or someone with memory loss:** the *Simple day* layout says the day of the week, the part of the
  day, the time and the date in very large type, and what comes next in a sentence: *At 17:30, Dentist, with Ana. In 2
  hours.* At night it says it is night. Add a photo, a clock face, a note (the message of the day) or up to three more
  things of today. It needs no touching.
- **Easier to see:** per screen, in *Layout → Appearance*: *High contrast* (solid cards, black or white text, calendar
  colours as bars), *Easier reading* (a clearer typeface, larger small text, titles on two lines) and *Less motion*.
- **Two styles per screen:** *Modern* (the default), a minimal Apple-like look with glass cards over the photo,
  a Lock Screen clock and an iOS-style month grid, or *Classic*. The style is independent of the layout. A third
  card, *Kids*, is the Modern style with the kids layouts: soft colours on a plain background.
- **Family routines, stars and meals:** up to six people with an emoji or a photo and a colour, morning, afternoon and evening
  routines that earn stars, rewards to spend them on, and the meals of the week. Kids tick their routines on the TV
  (touch screens) or on a phone, from a QR code on the screen; see [Family: routines, stars and meals](#family-routines-stars-and-meals).
- **A dashboard on each phone:** each person of the household can send a message to the screens, turn privacy mode
  on or off, switch night or day mode, and add to-dos and events from their own phone, with only what you allow and
  no admin password. They get in with a private link or a code shown on a screen; see
  [Family access](#family-access-a-dashboard-on-each-phone).
- **Glass options** for the Modern style, per screen: automatic (adapts to each photo), clear or tinted; transparency,
  blur, a dark, light or photo-coloured tint and a light edge, with a live preview in *Layout*.
- **Automatic emoji:** 🎂 birthdays, ✈️ flights, 🩺 doctor, 🎒 school, ⚽ sports, 🍽️ dinners, 💼 meetings, 🏖️
  holidays, 🚗 car, 🐾 vet and more, from editable keyword rules (35 categories with about 1,700 keywords in English,
  Spanish, Portuguese, Dutch, Danish, Polish, German, Catalan, French and Italian out of the box).
- **Birthdays with age:** "🎂 Grandma Isabel (72)", from a birthdays calendar, entered in the admin, imported from a
  contacts file (.vcf from Google Contacts, iCloud or Outlook) or from Google Contacts through a linked Google
  account. Titles from your calendars are tidied to just the name ("Astrid's Birthday" shows as "🎂 Astrid"); turn off *Tidy birthday
  titles* to keep them as they are.
- **Vacation-rental feeds** (Airbnb "Reserved", Booking, or property-management tools that publish titles like
  `🏠 Guest - 4p+1m` and `Adults/Children/Infants` description lines): check-in → check-out bars across the days,
  guests as 🧑🏻🧒🏻👶🏻🐶 icons, 🚪 check-outs, "Check-in today" highlights and blocked dates you can hide
  ([setup](INTEGRATIONS.md#vacation-rentals)).
- **Highlights and countdowns:** "In 18 min · Client call", "Check-out · Tomorrow", "🎃 Halloween party · Tomorrow!",
  "✈️ Trip to Madeira · In 12 days".
- **Weather:** current conditions, hourly and daily forecast from a free source of your choice:
  [Open-Meteo](https://open-meteo.com/) (no API key, with a choice of forecast model: ECMWF, DWD ICON, NOAA GFS,
  Météo-France, UK Met Office and more), [MET Norway](https://api.met.no/) (no API key) or
  [Pirate Weather](https://pirateweather.net/) (your own free key). The screens credit the source in small type.
  Each screen can show the weather of its own place, and a Custom screen can show several places at once.
  Add your own [Home Assistant](https://www.home-assistant.io/) weather entity and indoor sensors; animated rain/snow, or an optional
  realistic effect with drops on the glass, layered snow and sun rays on clear days (the photo is never blurred).
  Sources and settings: [Weather](INTEGRATIONS.md#weather).
- **News ticker** from any RSS/Atom feed, a to-do list and a message of the day. Each to-do card picks its lists, its
  title, an icon and which tasks (all, the important ones, or those due today), so one screen can show *Shopping* and
  *Chores* side by side; classic screens set the same on the To-do page. Lists can also come from Microsoft To Do,
  Google Tasks, Todoist ([Todoist](INTEGRATIONS.md#todoist): paste its API token on the To-do page) or
  [Home Assistant](INTEGRATIONS.md#home-assistant-calendars-and-to-do-lists).
- **Your own lists, and the shopping:** up to 12 lists, of tasks or shopping. A shopping list groups by aisle, understands
  *2 milk* and *500 g flour*, offers what you buy often and adds up what is typed twice. See
  [Lists and shopping](#lists-and-shopping).
- **Electricity price:** a widget with the day-ahead price of your bidding zone (most of Europe): a chart of today
  and tomorrow, the price now, the cheapest hours ahead or the next 24 hours, with your own grid fees and VAT (in
  Denmark, your grid company's tariff hour by hour; in any country, your own time bands). See
  [Electricity prices](INTEGRATIONS.md#electricity-prices).
- **Photo background:** stock photos, your own gallery, a folder or NAS, or albums from your [Immich](https://immich.app/) library,
  WebGL transitions, slow zoom, a soft "aurora" ambient effect, and **smart cropping** that keeps the subject (faces,
  pets) in the part of the screen not covered by the clock or the weather. Portrait photos can be shown whole over a
  blurred copy of themselves. See [Photos](#photos).
- **Easy to read:** panel blur and shade adapt to the photo; small screens get larger relative type; night mode dims
  the screen on a schedule.
- **Live updates:** changes saved in the admin appear within a second through Server-Sent Events; data refreshes
  in place without reloading the page, and the screen keeps showing the last data if the server goes away.
- **Announcements:** full-screen cards with a chime ("🧺 The washing machine is done"), and **scheduled
  messages** ("🗑️ Take out the bins", Tue and Fri 20:00 to 22:00).
- **Private mode** per screen for when you have guests: events show as "Busy" (or are hidden), by hand, on a
  schedule or from Home Assistant, and the server filters them before they reach the screen.
- **Built for the Pi:** 30 fps cap, pauses when hidden, `?lite=1` turns off WebGL entirely.

<br clear="right">

### Lists and shopping

*To-do* > *Your lists* > *New list*. Changes are saved at once and show on every screen and phone.

- **On a screen:** choose the list in a *To-do list* card of a Custom screen, or under *On this screen* on the To-do page.
  A card with only shopping lists is drawn by aisle, in the largest type that fits, in columns when it is wide.
- **On the phone:** a person with *See and change the lists* on (*Family → Access → Family access*) has every list on their
  own page (`/my`). The family page shows the lists with *On the family page* on. In a shop without signal the page keeps
  working and sends the changes later.
- **On a touch screen:** a tap ticks, and "+" offers what you often buy and a keyboard.
- **An item in the wrong aisle:** the three dots next to it, then the right aisle. It is remembered for that item.
- **From the menu:** *Menus* > *Add ingredients to the shopping*, also on the phone. Choose the days, untick what you have
  at home and add the rest. Mealie recipes bring their ingredients; for a meal typed in Marco you complete them once and
  they are offered the next time.
- **From Home Assistant or a script:** [`/api/hooks/lists`](API.md#lists-from-home-assistant-or-a-script).

### Touch screens

On a tablet or a touch screen, turn on *Touch screen* in the screen's settings (*Screen settings* > *Touch screen*). It is
off by default, so a TV with no touch never changes; when a screen that takes fingers has it off, Marco asks on *Home*
whether to turn it on. Everything below that could surprise has its own switch in the same card. With *Touch screen* on, routines, chores and to-dos (Marco's own, Microsoft
To Do, Google Tasks, Todoist and Home Assistant) can be ticked on the screen. Turning it on also turns on the buttons and Home Assistant
controls of a Custom screen, which can then be turned off in the screen's Custom settings. The month, two weeks and week calendars (also the calendar cards of a Custom screen), the agenda and
the other lists of events work like this:

- **Tap an event** to see it in large type: the title, the day or days and the time, its calendar and colour, and the
  place and notes when the event has them. Notes come with Marco's own events and with Google, iCal and Outlook
  events, as plain text without the "join the meeting" part of an invitation, up to 1000 characters. To keep a
  calendar's notes off the screens (a work calendar), turn off *Show notes on touch screens* next to it in
  *Calendars*. While the screen is private, a "Busy" event shows only "Busy" and its time, and no event shows notes.
- **Tap a day** (its number, an empty part of it or its *+N more*) to list all of its events, and tap one to open it.
- **Change month:** the arrows next to the month name go to the previous or next month (in *Two weeks* and the week
  view, by two weeks or a week), and *Today* comes back. While the calendar shows another month, the month name is in
  the accent colour.
- **Move the agenda:** on the *Agenda* layout, the arrows over the days move it a week back or ahead, and *Today*
  comes back. *Today* is in the accent colour while the agenda shows other days.
- **Lists open too:** tap an event in the agenda (the *Agenda* layout or view, the agenda next to the clock of *Left /
  right* and *Big time*), on the *Today* layout (the next event, the all-day chips and every block of the hour by hour
  line), in the *Per person* columns, on the *Board* and the next event of *Photo frame*, and it opens the same way. A
  day's heading in these lists (and *Today* on the *Today* layout) lists all of that day's events. The pills under the
  clock ("In 3 h · Dentist") open their event. The Custom cards do the same: *Agenda*, *Today hour by hour*, *Per
  person*, *Next event*, *Today’s highlights* and *Upcoming birthdays*.
- **Countdowns:** tap a countdown (next to the calendar, on the *Board* or in the *Countdowns* card) to see its day and
  the days left; a birthday also shows the age it turns, when the year of birth is known.
- **Long lists scroll:** what does not fit is not dropped any more. The middle of the side panel (the message, the
  to-dos, the countdowns and the small agenda), the *Per person* and *Board* columns, and the Custom *Agenda* and
  *To-do* cards scroll up and down with a finger, faded at the end that has more.
- **Weather:** tap a day of the forecast (next to the clock or the Custom *Forecast* card) to see it in large type
  with its hours, every 3 hours. MET Norway and Pirate Weather only give hours for the next two or three days, so the
  days after that do not open.
- **News:** tap the headline to read it whole with its summary, and use the arrows for the others.
- **Photos:** on the *Photo frame* layout or a Custom *Photo* card, tap the photo to see all of it (not cropped to the
  screen), with its day and place when the gallery or Immich has them.
- **Custom cards open large:** a card that has more than fits (rows left out, words cut, a list that scrolls, coins
  shown one at a time) opens large with a tap: the message or announcement, the to-do list, countdowns, upcoming
  birthdays, the agenda, *Today*, *Per person* and *Next event*, the meals, today's chores, the family, the stars,
  the rewards, a value and the crypto, currency and stocks cards. An event, a countdown or a birthday in it opens as
  on the card. A tap on something the card already uses (a routine or to-do to tick, a reward to redeem, a Home
  Assistant control, a button) does what it did before.
- **Back by itself:** after 2 minutes without a touch, the open event closes, the calendar is on today again and the
  lists are back at the top. *Back by itself after*, under *Touch screen*, changes the 2 minutes to 1, 5 or 10. A carousel holds the screen while an event is open, the calendar shows another month or
  a list is scrolled.

#### Add and change events

With *Add and change events* on, under *Touch screen*, the calendar can also be changed on the screen (off by default):

- **Add:** tap a day (its number or an empty part of it) and then *Add event*. Type the title, and tap a line to pick the
  day, the time, whether it repeats, whose it is and which calendar it goes in. A new event is for the day you tapped.
- **Change or delete:** tap an event, then *Edit* or *Delete*. For one that repeats, Marco asks: *Only this day* or *All of
  them*.
- **Whose it is:** with the people of *Family* set up, an event can be for one of them. It shows with their avatar and
  colour, and in their column of the *Per person* views.
- **The keyboard** is on the screen, with the letters of the screen's language: keep a letter pressed for its accents. A
  keyboard plugged into the screen works too, and the key with a small keyboard uses the device's own instead.
- **If you leave it half done,** the form closes by itself like everything else, and *Continue with…* brings back what you
  had typed for a minute.

Events go in Marco's own calendar (*Local events*) or in a Google, Outlook or CalDAV calendar where you let Marco write:
see [Letting Marco write](INTEGRATIONS.md#letting-marco-write-to-a-calendar). The change shows on every screen at once. If
the calendar does not take it, it is undone and the screen says why, with *Try again*. A private screen offers none of
this, nor does a screen opened without a private link from outside your home. Every change is in *Activity*.

**Press, hold and drag** (its own switch, under *Add and change events*):

- **A new event where you touch:** keep a finger still on an empty day of the month, or on an hour of *Today* or of the
  week view. Slide to choose another one and let go: the form opens with that day and hour.
- **Move an event:** keep a finger on it until it lifts, and take it to another day (month, two weeks, week) or another
  hour (*Today*; in the week view, up and down moves the time in steps of 15 minutes). Let go outside the calendar to
  leave it as it was. One that repeats asks *Only this day* or *All of them*.
- **What does not move:** birthdays, holidays, stays and calendars Marco can only read. The screen says why.

#### Swipe the calendar and the photos

*Swipe the calendar*: a finger moving sideways on the month, two weeks, week or *Agenda* layout goes to the next or
previous ones, like the arrows. *Swipe the photos*: on *Photo frame* and the Custom *Photos* card, the next or previous
photo.

With a carousel that is swiped too, who gets the stroke is always the same: a stroke that starts on the calendar (or the
photo) is for the calendar when its switch is on, and for the carousel when it is off. A stroke that starts anywhere
else is for the carousel. Inside a *Rotating card*, the *Rotating card* always gets it.

#### Quick menu

With *Quick menu* on, swipe down from the top edge, or tap the small handle that shows at the top for three seconds after
a touch. Everything in it changes this screen only, but for private mode on a carousel. A carousel stays on its screen
while the menu is open.

- **Brightness**, until the morning (6:00) or until you change it. It darkens the picture, never below 20 %.
- **Volume** of alerts, timers and videos on this screen.
- **Night mode**: automatic, on or off.
- **Private mode** for 1 hour, 3 hours or until it is turned off, on every screen of the carousel if this is one. Turning
  it off here needs no permission unless you ask for the PIN.
- **Black screen** until somebody touches it, **Timers**, and **Reload**.
- **Screens**: the ones of its carousel and those you pick for it. The screen comes back by itself after 5 minutes
  without a touch, or with *Home* in the same menu.

#### Kitchen timers

Turn on *Kitchen timers* in the screen's settings, or add the *Timers* card to a Custom screen. Several can run at once.

- **Set one** from the quick menu, the card, the family page or a person's page on the phone: 1 to 30 minutes with one
  tap or any time up to 24 hours, with a name if you like. From a person's page the name needs the permission to send
  messages, since every screen shows it.
- **While they run**, they show in a corner that keeps off the clock. A tap opens them: +1 minute, pause and stop.
- **At the end**, every screen that shows timers rings, with *+1 min* and *Stop* on touch screens. A screen without touch
  shows it for a minute. The sound follows the volume of the screen's alerts and stays quiet when they are muted.
- They are the household's: one set in the kitchen can be stopped in the living room or on a phone. They go on after a
  restart, and a screen that loses the server goes on counting and rings by itself.
- From Home Assistant or a script: [`/api/hooks/timers`](API.md#kitchen-timers-from-home-assistant-or-a-script).

#### Change the week's meals

With *Change the week's meals* on, tap a meal in the *Week menu* and *Family* layouts or the meals cards. Type another
dish or pick one of those you have had. Meals that come from Mealie are changed in Mealie.

#### Undo

After moving or deleting an event or changing a meal, *Undo* shows at the bottom for 6 seconds. *Undo after ticking and
redeeming* adds it to routines, to-dos and rewards. A moved or deleted event only reaches its calendar when the 6 seconds
are over, so undoing leaves no trace there. A repeating Todoist task that moved on to its next date cannot be undone.

#### A PIN for what not everyone should touch

*PIN for touch screens*, in the screen's settings, is one PIN for the whole house, 4 to 6 digits. Choose what asks for it:
changing or deleting events, redeeming rewards, Home Assistant controls, leaving private mode (or changing when it ends) and the quick menu. The
screen shows a number pad, and once it is typed that screen stays open for 5 minutes (*Lock* in the quick menu closes it
sooner). After 5 wrong tries the screen waits a minute, then longer each time. The server checks it, so it cannot be
skipped from the screen's browser. Setting a new PIN locks every screen.

A swipe never opens an event, and moves a carousel unless the calendar or the photos take it. A swipe on a Custom *Rotating card* changes its card
instead (see [Custom screens](#custom-screens)). The night view (*Bedside*) takes no taps: a tap only wakes
the screen. While the screen is private, a "Busy" event shows only its time, and countdowns the privacy hides are not
there to open. Without *Touch screen*, the switches of the *Family* section, the to-do list and a Custom screen
still turn on only their own part, for a screen that should take some taps and not others.

### Screen care (image retention and burn-in)

A screen that shows the same clock and lines all day can keep a faint ghost of them: image retention on IPS and VA
panels, burn-in on OLED. *Screen care*, in the screen's settings, has four helpers, all off by default:

- **Pixel shift** (*Soft*, *Normal*, *Strong*): every 3 minutes the whole screen moves a few pixels (at most 2, 4 or
  8 on a 1080p screen, more on a 4K one), gliding slowly along a small grid so every position gets the same time.
  Nothing is rearranged and nothing important is cut: the layouts keep their margins, and taps follow what moved.
- **Refresh sweep**: solid black, white, red, green and blue fade into each other over the whole screen, 2 seconds
  each with soft fades (far below anything that flashes), for 10 seconds to 5 minutes. *Daily* runs it at a time of
  day, *Every few hours* every 2, 4, 6 or 12 hours from midnight, in the screen's time zone. It never starts over an
  alert, the doorbell or *Identify* and stops when one arrives; on a touch screen a tap stops it. With night mode
  dimming the screen, the sweep is dimmed too. *Try now* runs one at once on the screens showing this screen (and in
  the preview).
- **Black at night**: the screen is fully black between two times (it may cross midnight), with the animated
  background slowed right down and videos paused. Alerts and the doorbell still show over it. On a touch screen a tap
  wakes it for the time of *Back by itself after*, then it goes black again. If night mode overlaps, black wins.
- **Dim fixed parts**: the big clocks, the lines of the calendar grid and the light edges of the glass cards are a
  little dimmer.

The preview in the admin shows the pixel shift and the dimming, but never the black screen or a scheduled sweep.

## The admin panel

| | |
|---|---|
| ![Admin home: quick actions, send an alert, screens, weather, upcoming events and calendar health](screenshots/admin-home.webp) | ![Calendars with a linked Google account and the calendars picked from it](screenshots/admin-calendars-google.webp) |
| ![Filters and overrides: hide, rename and restyle events by keyword](screenshots/admin-filters.webp) | ![Birthdays: upcoming birthdays, calendar settings and the list of people](screenshots/admin-birthdays.webp) |
| ![Photo gallery: upload area, rotation counter, filters and per-photo eye toggles](screenshots/admin-photos.webp) | ![Focal point editor with previews for the photo panel and full screen](screenshots/admin-photos-focus.webp) |
| ![Connected devices with browser, resolution, heartbeat and night mode controls](screenshots/admin-displays.webp) | ![API tokens and a Home Assistant example for the webhook](screenshots/admin-api.webp) |

- **Menu:** *Home*, *This screen* (layout, background, settings, date and time and message of the screen picked at the
  top) and, for the whole house, *Screens*, *Calendar*, *To-dos and lists*, *Family*, *Meals*, *Photos and videos*,
  *Alerts*, *Weather and news*, *Widgets*, *Home Assistant* (with the cameras), *Connections* and *System*. Entries with
  several pages show them as tabs, and what is switched off is dimmed. On a phone, a bar at the bottom has *Home*,
  *Alerts*, *Family* and *More* (the whole menu).
- **Your own menu:** *System → Menu* (or the pencil at the foot of the menu) moves the entries by dragging or with the
  arrows and hides the ones you do not use: the search still finds them, and one shows again while it is open or has
  something to fix. Add up to 20 entries of your own, under your own headings: a page, a tab or a card (also of one
  screen, like the background of the living room), an action (refresh the screens, night mode, private mode, a backup...)
  or a link to any address, such as your router. The pin beside a page's title adds that page. The three shortcuts of the
  phone's bar are chosen there too. It is the same in every browser, and *Back to the usual menu* undoes it all.
- **First steps:** a new install shows a short list on Home (connect a calendar, put Marco on a screen, choose a layout,
  add your family). Each step ticks itself when it is done, can be skipped, and the list goes away at the end.
- **Connections:** every service Marco can connect, what it gives and how it is now (connected, not connected, or what
  is wrong), with one button to connect it, fix it or open its settings.
- **Home dashboard:** connected screens, next events, calendar health, weather, active alerts, recent activity and
  quick actions (refresh, identify, night mode, send an alert).
  **Customize** (at the bottom of Home) changes it: drag the cards by their handle (mouse or finger) or move them
  with the arrows, make each one half or a full row, hide the ones you do not use and add new ones: **Shortcuts**
  (big buttons to the pages you open most), **Redeem a reward**, **Give or take stars**, **Add a to-do** (Marco's
  own list, saved at once) and **Rewards asked for** (approve or decline). The family cards show only while Family
  is on. **Done** saves it on the server, so Home looks the same on your phone and your computer; **Reset** brings
  back the usual Home.
- **Calendars:** iCal/ICS URLs (including `webcal://` and self-signed HTTPS), **Google Calendar** through OAuth,
  **Outlook / Microsoft 365**, **CalDAV** (iCloud, Fastmail, Nextcloud…), **Apple iCloud** by its public link too, public holiday presets,
  per-calendar colour, emoji, type (general / vacation rental / birthdays / holidays) and refresh rate. How to connect
  each one: [INTEGRATIONS.md](INTEGRATIONS.md).
- **Local events** (one-off or repeating weekly / monthly / yearly, with exceptions) and **birthdays** (with CSV and contacts-file import).
  Both can be read from a phone or Google Calendar with a [private link](INTEGRATIONS.md#marcos-own-calendar-on-your-phone).
- **Changing the calendar from the screen or a phone:** add, change and delete events on a
  [touch screen](#add-and-change-events), and add them from the family's phones, in Marco's own calendar and in the
  Google, Outlook and CalDAV calendars where you let Marco write.
- **Filters and overrides:** hide ("Not available"), rename, or force emoji/colour for a series, with a live preview of
  the next 14 days. **Icon rules** with a tester. **Countdowns**.
- **Photo gallery:** drag and drop, in-browser optimisation (EXIF rotation, resize, thumbnails), iPhone **HEIC**
  conversion, automatic focal point with a manual editor, duplicate-name handling.
- **Custom CSS** per screen, for the changes the settings do not cover, and your own **HTML over the whole screen**
  (shown always or between two dates each year; it runs no scripts).
- **Seasonal decorations:** Christmas lights with a little snow, Halloween lights and bats, New Year confetti, by the
  date or always.
- **Multiple screens** (living room, kitchen, hallway) each with its own layout, background, calendars and widgets,
  and a **Connected devices** page (resolution, browser, version, reload / identify / night mode per device).
- **Private display links and pairing:** every screen has an unguessable link (`/d/<key>`, QR code, one-click
  regenerate) and new devices can be paired with a 6-character code; paired devices can be renamed or revoked.
- **Alerts:** send now or schedule; **API tokens and webhooks** for Home Assistant and scripts.
- **Doorbell camera:** when someone rings, Home Assistant tells Marco and the screens show the camera full screen for
  a while, with a door chime (it also wakes screens in night mode). See
  [Doorbell camera](INTEGRATIONS.md#doorbell-camera).
- **Cameras without Home Assistant:** add IP cameras by their picture address, an MJPEG video or a go2rtc stream (for
  RTSP and UniFi Protect) and show them on the *Camera* card or when someone rings. See
  [Cameras without Home Assistant](INTEGRATIONS.md#cameras-without-home-assistant).
- **Backups** (automatic, export/import with preview), **activity log**, **command palette** (Ctrl/Cmd + K),
  phone-friendly layout, English / Spanish / Portuguese / Dutch / Danish / Polish / German / Catalan / French / Italian (native speakers welcome to
  review, see [Adding a language](../CONTRIBUTING.md#adding-a-language)).

| | | |
|---|---|---|
| ![Command palette searching for night mode actions and settings](screenshots/admin-home-palette.webp) | ![Local event editor: date, time, repeat, location and countdown](screenshots/admin-local-edit.webp) | ![Upload conflict dialog: replace, keep both or skip](screenshots/admin-photos-conflict.webp) |
| ![Screens: one profile per room with its own layout and private link](screenshots/admin-screens.webp) | ![Alerts page: send an alert now](screenshots/admin-alerts.webp) | ![Activity log with filters](screenshots/admin-activity.webp) |
| ![Backups: export, import and automatic backups with restore](screenshots/admin-backups.webp) | ![Countdowns: manual dates and automatic countdowns](screenshots/admin-countdowns.webp) | ![Icon rules with a live tester for event titles](screenshots/admin-icons.webp) |
| ![Layout page: Modern, Classic, Kids or Custom style, the appearance settings and the live preview of the screen](screenshots/admin-layout.webp) | ![Local events list with upcoming appointments](screenshots/admin-local.webp) | ![Sign-in page of the admin panel](screenshots/admin-login.webp) |

| | |
|---|---|
| ![Layout page: the eleven layouts with thumbnails](screenshots/admin-layouts.webp) | ![Glass settings with a preview over a dark and a bright photo](screenshots/admin-layout-glass.webp) |

<p align="center">
  <img src="screenshots/mobile-home.webp" width="230" alt="Admin on a phone: home">
  <img src="screenshots/mobile-home-menu.webp" width="230" alt="Admin on a phone: menu">
  <img src="screenshots/mobile-calendars.webp" width="230" alt="Admin on a phone: calendars">
</p>

## A planner for a busy family

When a family has several events a day, the month grid with one-line chips fills up and days end up with "+3". For
a screen in portrait (a TV on its side, a tablet), Marco has a planner setup:

1. In *Layout*, pick **Planner**. The clock, the date and the weather (with the next days) go on top and the month
   fills the rest of the screen. Picking it also turns on *Auto* weeks and *Cards*.
2. In *Calendars → Calendar view*, adjust if you like:
   - **Weeks to show: Auto** picks 2 to 6 weeks, as many as fit with *Max. visible events per day* at a readable size
     (with 6 you get about 3 weeks on a portrait 1080×1920 screen). It is worked out again when the screen turns.
   - **Event style: Cards** shows each event as a small card: the time on top (and the end time if you turned it on),
     the title below on up to two lines. Events of several days stay as bars across the week.
   - A day with more cards than fit takes turns (*Rotate busy days*) or shows "+N". Titles longer than two lines
     scroll up when *Slide long titles* is on.
3. On a landscape screen, *Time and weather* in the Planner card of *Layout* chooses where the clock and the weather
   go: in a side column (the default), or in a low strip at the top or the bottom. With the strip the month takes the
   whole width (at most 4 weeks) and the weather is one row: now, the next hours and the next days, hiding what does
   not fit. Portrait screens always have them on top.

Nothing changes for screens that do not use these options: the default is still one-line chips and a fixed number of
weeks. *Cards* and *Auto* also work with the other layouts, in the month and week views. With cards, *Compact busy
days* is not used (cards already stack up in each day).

## Family: routines, stars and meals

*Family* (turn it on at the top of the page) has four tabs:

- **Members:** up to six people, each with a name, an emoji or a photo, a colour and, if you like, their own calendar
  (their avatar then shows on its events). Mark the kids: only kids earn stars. Tap the avatar to pick an emoji or
  *Upload photo*: drag the photo to frame the face, zoom with the slider (or the mouse wheel, or two fingers), and
  save. The crop happens in the browser and only a small square is sent; the server keeps it without its camera data
  (location, date, device).
- **Routines:** what each person does and when (morning, afternoon, evening or any time), on which days and for how
  many stars (0 to 20). *Add example routines* fills in a few to start with. The copy button on a routine gives other
  people their own copy, with the same time of day, days and stars; each copy is changed and ticked on its own.
  Today's routines can be ticked here too.
- **Chores** (under the routines): jobs apart from the routines, with no time of day. Three kinds:
  - *One person*: one kid's job, like tidying their room.
  - *Take turns*: the people in order and who starts. Whoever's turn it is sees it in their list and gets the stars;
    once it is done, the turn goes to the next person. The turn follows who did it, not the calendar: if nobody empties
    the dishwasher on Monday, it is still the same kid's turn on Tuesday. If someone else did it this time, tick it for
    them in *Today* and the turn goes on from them.
  - *Up for grabs*: optional chores and who may do them. The first kid to do one gets the stars, and it is gone for
    the others. It never counts toward anyone's progress. On a Custom screen they have a card of their own, *Up for
    grabs* (in *Family and home*), and *Today's chores* then leaves them out.

  On a touch screen the *Routines* layout has buttons on top for each time of day and the chores: a tap shows or
  hides that group on every card. When the whole day does not fit, the groups that are not for now hide by
  themselves, and a list that is still too long scrolls. The last button is a filter: hide the done ones, show what
  a grown-up skipped today (greyed, it cannot be ticked), or show only some people's cards. The Custom *Routines*
  card has the same filter. After a while without a touch it all goes back.

  And how each one comes back (*Repeats*):
  - *On its days*: once on each of its days, with an optional time it is due by. One nobody did stays on the list,
    marked late, until its next day.
  - *When it's done*: it comes back once it is done, right away, after a while (15 minutes to a week), or when a
    grown-up says so. With *Right away*, a dishwasher taken in turns can come up twice in a day: the next kid's turn
    is there as soon as the first one ticks it.
  - *Once*: on one day, and late after that until it is done (at most 30 days).

  The *Today* line of each chore says whose turn it is and what comes next, and has the parent controls: tick it for
  someone, *Skip this turn* (no stars, it does not count, and the turn moves on), give the turn to someone else, and
  *It can be done again* for one that waits for a grown-up. The routines of *Today* can be skipped for the day too.
- **Rewards:** what the stars buy ("Pick Friday's film 🎬, 10 stars"), whether stars are shown at all and whether
  rewards can be redeemed from a phone or on a touch screen. Each kid's balance, +1 / -1 or a custom adjustment with
  a note, and the history with *Undo*.

  The Custom *Rewards* card (in *Family and home*) shows each kid's next reward, or with *Show: All rewards* every
  reward once with a thin bar per kid, and a check when a kid has enough. With *Allow redeeming rewards on the
  screen* on and *Touch screen* on, a tap on a reward of that card asks who it is for (kids without enough stars are
  greyed out) and asks again before taking the stars. Anyone in front of the screen can do it, so it is off unless
  you turn it on; the history shows which screen it was, and *Undo* gives the stars back.
- **Access:** the family link (`/f/<key>`) with its QR code, to create, copy, replace or remove. For the screen chosen
  in the admin: allow ticking by touching it, show the QR code, who appears on it, and what privacy mode does
  (initials only, or hide the routines).

*Meals* plans breakfast, lunch, snack and dinner (pick which ones) for each week, with a template for the
weeks you do not plan: *Copy last week*, *Save as template* and *Clear this week*. If you plan meals in Mealie, see
[Meal plan from Mealie](INTEGRATIONS.md#meal-plan-from-mealie).

In *Layout*, the **Kids** style card shows three layouts:

- **Routines:** a card per person with today's routines grouped by time of day (the current one open and
  highlighted), their chores in a section of their own, a progress bar and the stars. "All done!" when everything is
  ticked. A late chore says so in red, one due later today says by when, and a turn that is done says who did it and
  whose turn is next. The chores up for grabs have a card of their own, first; one that is done moves to the card of
  whoever did it. *Show the up for grabs chores* in *Access* turns them off for a screen.
- **Family:** a greeting, today's and tomorrow's events, everyone's routines (and the chores up for grabs still
  open), today's meals, the to-do list and how far each kid is from the next reward.
- **Meals of the week:** seven days of meals with today highlighted, the time and what is next today.

The kids layouts need the Modern style (with Classic the screen shows the big calendar) and turn off the photo
background so the colours stay soft and readable. They work in landscape and portrait.

**On a phone:** the family link opens a small page (no login) with everyone's progress, each person's routines with
big tick buttons, their rewards (redeeming only when you allowed it) and today's meals. Add it to the home screen. The
link only gives access to the family page, never to calendars or settings; replacing it in *Access* stops the old one
at once. The QR code only shows on screens that open their private link, are paired, or are on the local network, so
it never reaches a screen opened through `PUBLIC_URL` in open mode.

**On a touch screen:** with *Allow ticking by touching this screen* on, kids tap a routine on the TV. A chore up for
grabs asks "Who did it?" and shows the people of that screen. It is off while the screen is in privacy mode, and inside
the admin's preview.

On the family page, each person's routines include their turns, and the chores up for grabs they may do are at the
end: tap one to do it.

What was done (routines ticked, rewards redeemed, adjustments) is kept in `data/family.json` for 90 days; older entries
are folded into each kid's balance, so stars never change. *Export* includes it, and importing the *Family* section
brings it back.

Profile photos are stored in `data/avatars` and only reach the family page (with its link), the admin and the
screens that show that person. A screen in privacy mode keeps the emoji. Exports include the photos. A photo you
replace or remove, or the photo of someone you remove, is deleted a week later, so restoring a recent backup brings
it back.

### Family access: a dashboard on each phone

*Family → Access → Family access* gives a person their own dashboard on the phone (`/my`), without the admin
password. *Add person*, give a name (and pick the family member it is, for the avatar and colour) and tick what they
may do:

- send a message to the screens (all of them, or only the ones you choose); it shows as an announcement with their
  name for 1 minute, 10 minutes or an hour
- turn private mode on or off, on every screen at once
- switch night, day or auto mode on every screen
- add to-dos to the list typed in Marco, without seeing what is on it
- see and change the lists: every one, the shopping list too, to add, tick, edit and delete. It is off until you turn it on,
  also for the people who could already add to-dos
- add events to the local calendar (a day, all day or at a time)

Two ways in: the private link the admin shows once when the person is added (copy it or scan its QR code; *Create a
new link* replaces it), or *Show a code*: pick a screen and it draws a 6 character code for two minutes, with a QR
code (only on a screen opened with its private link or paired, never on one in open display access mode). The person
types the code at `/my` or scans the QR code. Either way the phone gets a token of its own, listed under the person,
so one phone can be removed alone. *Remove person* stops their link, phones and codes at once.

The phone only ever gets the person's name and the controls you allowed. Each action is checked again on the server,
so a permission you take away counts from the next tap. Nobody with this access gets into the admin or sees
calendars, photos or passwords. Messages, private mode changes, night mode, to-dos and events are in the activity log
with the person's name. Tokens and links are stored as hashes in `secrets.json` (a code is only on its screen for its
two minutes, and goes away once used); wrong links, tokens and codes are rate limited per address, and overall for
clients outside your network (a valid link or phone still gets in then; codes wait until the count goes down). Behind
a reverse proxy or a tunnel, set `TRUST_PROXY`: otherwise every phone from outside has the proxy's address and they
all share one limit. A person has at most 3 messages on the screens at once (a new one replaces their oldest), and a
message never takes down an announcement someone else sent. An export with private data keeps the people, their
permissions and their phones.

## Custom screens

*Layout → Custom* lets you build a screen yourself. Pick a template (or *Copy my current design* to start from the one
you have, or *Calendar only* for one big calendar), then drag cards from the palette onto a 24×16 grid (16×24 on a
portrait screen): clocks, the month, the week, the agenda, the weather, photos, countdowns, the family cards, your
Home Assistant devices, crypto, sports and stocks, a value you send from anywhere, or a bit of your own HTML.

Sizes are free: a card can be any width and height in whole cells, from a small tile to the whole screen, within
what each kind of card can show well. Pull the corner handle to resize it; a tag shows its size in cells as you
drag, and cards never overlap. Set its content, size and look (glass, a solid colour or no card) in the panel on the
right. *Preview* shows the real screen before you save, and *Cancel* leaves it as it was.

Cards can also be very small. Nearly every card has a compact look for a tiny box: a light, a switch or a sensor on
one line, the clock or the next event as a strip, the forecast as a row of icons, a sparkline for a chart. A screen
takes up to 48 cards, and *Density → Compact* puts them closer together, for the dense dashboards people bring over
from Home Assistant.

![A dense Custom screen in Compact density: the clock in a warm colour, the date, a rotating weather card, birthdays, countdowns, the weather in five places along the top, and Living room, Kitchen and Outside with lights, thermostat, music, blinds, sensors with their curves, a gauge, energy, a chart, a camera, scenes and the front door lock](screenshots/display-custom-dense.webp)

![A Custom screen with Home Assistant by room: lights, thermostat, blind, camera, door, music, an energy chart and sensors](screenshots/display-custom-home.webp)

| | |
|---|---|
| ![Family screen: each child's routine with stars, rewards, countdowns, the week's meals, chores and birthdays](screenshots/display-custom-family.webp) | ![Data screen: the time, a headline, the weather, Bitcoin and Ethereum in large cards with their 30 day charts behind them, live Premier League and NBA scores, a stocks list and four coins](screenshots/display-custom-data.webp) |
| ![Bento screen: cards of many sizes, an analogue clock, a photo, the heating, a to-do list and music](screenshots/display-custom-bento.webp) | ![Cinematic screen: a large clock over the photo with the weather, what is next and the music playing](screenshots/display-custom-cinematic.webp) |
| ![Light screen in the morning: the clock, the weather, the week, the to-do list, the heating, a blind and two lights](screenshots/display-custom-light.webp) | ![Everyday wall screen: a sidebar with the clock and the week's weather, the month, today and tomorrow, what is next and a note](screenshots/display-custom-everyday.webp) |

The editor:

| | |
|---|---|
| ![Templates: copy the current design, templates to start with (Calendar only among them) and one per usual design](screenshots/admin-builder-templates.webp) | ![The palette: cards grouped by kind, here the family cards and the Data group with crypto, sports and stocks](screenshots/admin-builder-palette.webp) |
| ![Dragging the Countdowns card from the palette: the free cells light up where it will land](screenshots/admin-builder-drag.webp) | ![Resizing a card with its corner handle: its size now and the new one in cells](screenshots/admin-builder-resize.webp) |
| ![Style tab: like the rest, glass, solid or no card, a card colour, corners and accent colour](screenshots/admin-builder-inspector-style.webp) | ![Size tab: named sizes, width and height in cells and the text size](screenshots/admin-builder-inspector-size.webp) |

A few things worth knowing:

- Each card can show only while something is true (a Home Assistant state or a value you send) or only at certain
  hours, and can be hidden without deleting it. The editor marks why a card is hidden right now.
- Each calendar card picks which of the screen's calendars it shows, so one screen can have the school calendar on
  the left and the family's on the right.
- **Rotating card:** one spot that shows 2 to 6 cards in turn, every few seconds, with a soft fade. Any card can go
  in it; the next days and the next hours sharing one box is where it starts. On a touch screen it can also be swiped
  left or right with a finger (or dragged with a mouse) to the next or previous card, and a tap on one of its dots
  goes to that card. Up and down still scrolls a list inside it, and a tap on a card still does what it does. After a
  swipe the card stays for the *Back by itself after* time, then it carries on. *Change only by swiping* leaves the
  timer out, so a to-do list, the birthdays and the message can share one spot and change only when someone swipes.
  A screen without *Touch screen* keeps the timer, so it never gets stuck on one card.
- **Weather in several places:** each screen can show the weather of its own place (*Weather → Location of this
  screen*), each weather card can have a place of its own, and the *Weather in several cities* card shows 2 to 8
  places at once, as a list, a grid or a single row. Every place is fetched once and shared by all the screens.
- **Wind:** the *Wind* card shows the wind now, its gusts and where it comes from, then hour by hour for one to
  three days: an arrow to where it blows, the strength and the gusts on colours from calm blue to storm purple. The
  hours that fit the card are shown, every hour or every few hours, each column with the strongest wind and gust until
  the next one, in two or three rows on a tall card. A small card, from 6×4, shows fewer hours rather than smaller
  ones, with the alert under the wind now. In km/h, m/s, knots, mph or Beaufort. *Gust alert* outlines the
  hours whose gusts reach that value and says on top when the first one comes. For official warnings and phone
  notifications use Home Assistant, and set a card's *Show* to only while its sensor is on.
- **Household cards:** *Guest wifi*, *Rubbish and recycling*, *Moon*, *Note*, *Shifts* and *School timetable*, see
  [Household cards](#household-cards).
- **Touch screens:** the *Navigation* cards are buttons to another screen of the house (*Go to screen*, or *Home*),
  *Pause carousel* and *Carousel progress*. With touch on, a swipe left or right moves the carousel to the next or
  the previous screen. After a few minutes without a touch the screen goes back to what it usually shows. On an
  all-in-one Pi, *Exit kiosk* and *Shut down* close the full screen browser or power the Pi off from the screen itself
  ([Exit kiosk and Shut down](INSTALL.md#exit-kiosk-and-shut-down)).
  Every carousel also has its own *Touch screens* settings, for any layout: *Swipe to change screen* (the screen
  you swipe to gets its full time, and only the TV you touch changes), *Press and hold to pause* (the screen stays
  while your finger does) and *Position dots* at the bottom, always or only on touch screens. A TV with no touch is
  not affected.
- The clocks and the date card take their own *Time colour* and *Date colour*, and charts (a sensor's curve, crypto,
  electricity prices) sit *Below* the numbers or in the *Background* behind them.
- Landscape and portrait: the portrait view is worked out from the landscape one until you change it yourself.
- *Export this screen* saves the layout as a file without anything personal (no calendars, people, entities or
  photos); after an import you pick those again.
- *Templates → From the community* lists the screens published on [marcohome.app/designs](https://marcohome.app/designs/),
  with what each one needs. *Use this one* opens it in the editor like an imported file: nothing changes until you save,
  and *Undo* brings your screen back. Marco connects to that website only while you use that part.
- **Carousels** put several screens in a loop on the same TV, each for as long as you choose, with an animation
  between them (*System → Carousels*). A home screen, the family's morning and the data screen can take turns on one
  wall; every TV on the same carousel switches at the same moment.
- Custom is a Modern design. Modern, Classic, Kids and their layouts stay exactly as they were.
- Home Assistant cards (lights, climate, blinds, cameras and more) and the *Now playing* card for Spotify are set up
  in [INTEGRATIONS.md](INTEGRATIONS.md#home-assistant).

| | |
|---|---|
| ![Weather in several places: the screen's own weather, a card for the beach house, the next days at the lake cabin and the ski lodge, and the Weather in several cities card as a list and as a grid](screenshots/display-custom-places.webp) | ![A touch screen with navigation cards: buttons to the Today, Photos, Agenda and Kitchen screens, Pause, Home and the carousel's progress bar next to the clock, the weather and the agenda](screenshots/display-custom-nav.webp) |

<img src="screenshots/display-custom-portrait.webp" width="280" align="right" alt="Custom screen in portrait: a kitchen tablet with the clock, the weather, today's meals, the shopping list, today, an oven timer and two lights">

### Household cards

| Card | What it shows | Where it is filled in |
|---|---|---|
| **Guest wifi** | The network's name and a QR code a phone joins it with (WPA, WPA2, WPA3, open and hidden networks) | The card's settings in the editor |
| **Rubbish and recycling** | The bins that go out next, large (*Tonight: Paper*), then the following days | *Family → Bins* |
| **Moon** | Today's phase as it looks from your side of the equator, how much is lit, the next full and new moon | Nothing to fill in; the side comes from *Weather → Location* |
| **Note** | A text, and what somebody drew on it with a finger | The card's settings in the editor |
| **Shifts** | Who works each day of the week, the next days, or who is home tonight | *Family → Shifts* |
| **School timetable** | Today's lessons or the week, and what to bring tomorrow | *Family → Timetable* |

- **Guest wifi:** the password is saved on the server with the name of its network and never shown again. A screen gets
  the drawn code, and only while the card is on it. The code itself holds the password, so anyone who can see the
  screen can join. *Only when there are guests* shows the card while private mode is on and hides it the rest of the
  time. *Show the password in text too* is for people whose phone cannot read the code.
- **Bins:** each bin has a name, a colour and an emoji, and goes out on fixed days of the week, every few weeks counted
  from a date, or on the days a calendar has an event with one of its words (many towns publish such a calendar). Say
  whether the days are the collection's (the bins go out the evening before) or the evenings they go out. The
  *Reminder* sends an alert to the screens you pick that evening.
- **Note:** the text is written in the editor and changes on the screens as you type. On a screen with touch on, a tap
  opens the note large: pick a colour and a thickness and draw, with undo and clear. Several screens can show the same
  note and all of them follow. A note keeps up to 400 lines; there can be 20 notes.
- **Shifts:** make the kinds of shift (name, colour, letters, hours), then paint: pick one and tap or drag over the days
  of the cycle that repeats, or over single days of the month that differ from it. *In the calendars* can also show
  them as small marks by each day's number, or as events of a calendar named *Shifts*.
- **School timetable:** write the subjects once with their colour and what to bring, then tap them to fill a day and
  copy that day to others. Days off are date ranges, or the days with events in a calendar. In the morning the card says
  what to bring today, and from the hour you choose (17:00 to begin with) what to bring tomorrow.

*Shifts* and *School timetable* need *Family* turned on. On a screen in private mode the note, the shifts and the
timetable are not shown.

### Data cards

The *Data* group of the palette has three cards. Your Marco server fetches the numbers, caches them and shares them
with every screen; a screen never talks to these services itself.

| Card | Source | Key |
|---|---|---|
| **Crypto:** 1 to 6 coins with price, change and a 24 h, 7 day or 30 day curve, as a list or one large card | [CoinGecko](https://www.coingecko.com/) public API | none |
| **Sports:** live scores, next games and results for up to four teams or competitions, with crests | ESPN's public site API (unofficial and undocumented, so it may change without notice) | none |
| **Stocks:** up to 12 symbols as a scrolling line or a list | [Finnhub](https://finnhub.io/) | your own, free: paste it in the Stocks card's settings in the editor |

Prices are asked for every couple of minutes at most (scores every minute while a game is on), and a failed call
keeps the last numbers and says how old they are.

![The Data group of the palette and the Crypto card's settings: a list or one large card, the period, the curve and the chart style, here behind the price](screenshots/admin-builder-data.webp)

**Values from anywhere.** The *Value* card shows a number or a short text you push to Marco: the solar panels'
production, the washing machine's state, the bin day. Send it with an API token that has the `values` scope:

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"values":[{"key":"solar.today","value":12.6,"unit":"kWh"},{"key":"washer","value":"Done"}]}' \
  http://homeserver.lan:3000/api/hooks/values
```

A screen only receives the keys its own cards show. Details, limits and a Home Assistant automation are in
[API.md](API.md#pushed-values-valor).

<br clear="right">

## Private display links & pairing

Since 0.3 every screen is **private** by default: a browser only shows the calendar once it has opened the screen's
**private link** or has been **paired** from the admin. Without one it shows a pairing code and nothing else. That
makes Marco safe on shared networks (flat-share Wi-Fi, office) and lets you reach it from the Internet behind HTTPS.

| | |
|---|---|
| ![Screen settings with the private link, QR code, regenerate button and Raspberry Pi command](screenshots/admin-private-link.webp) | ![Pairing a screen: code, screen to show and device name](screenshots/admin-pairing-dialog.webp) |
| ![A new screen without a key shows a pairing code and a QR code](screenshots/display-pairing.webp) | ![Regenerated link or revoked device: the screen says the link is no longer valid and shows a new pairing code](screenshots/display-invalid-link.webp) |

- **Private link:** *This screen → Settings → Private link* shows the selected screen's link, e.g.
  `http://homeserver.lan:3000/d/3f6c0a52-9d1e-4b7a-a2c4-0e5b8f1d2c37`, with **Copy**, a **QR code**, **Open**,
  **Regenerate link** and the ready-to-paste Raspberry Pi command. Bookmark it on a tablet, use it as the kiosk URL, or
  scan the QR with the device. The link is the key: whoever has it sees that screen (and only that one, since
  `?screen=` is ignored), so keep it to your own devices.
- **Pairing:** no long links to type on a TV. Open the plain address (`http://homeserver.lan:3000/` or `/pair`) on the
  new device and it shows a big **6-character code** and a QR code. On your phone open *Connected devices → Pair a
  screen* (or scan the QR: it opens the admin with the code filled in), type the code, pick the screen and a name.
  The admin then shows the address of the screen that is waiting with that code; confirm it is the one in front of
  you. The device starts within two seconds and keeps its own device token in the browser's storage. This suits tablets, TVs
  and browsers you keep using. The Raspberry Pi kiosk runs Chromium in incognito mode (nothing survives a restart),
  so give it the private link instead.
- **Paired devices:** *Connected devices* lists them with the screen they show and when they were last seen; **Edit**
  renames or moves one to another screen, **Revoke** cuts it off.
- **Regenerate / revoke:** *Regenerate link* replaces the key at once; screens using the old link (or a revoked
  device) switch to “This link is no longer valid”, wipe their cached data and offer a new pairing code.
- **Display access mode** (*Security → Display access*): **Private** (default for new installs) or **Open (local
  network)**, the 0.2 behaviour, where `/` and `/?screen=<slug>` work without a key. **Upgrading from 0.2 keeps Open**
  so no kiosk goes blank, and the admin recommends switching: open each display's private link (or pair it) first;
  when you save Private, keyless displays show a pairing code (switching back to Open brings them back by themselves
  within about 30 s). The admin preview and *View screen* keep working with your admin session either way. Restoring
  a backup or importing a file never changes this mode.

| | |
|---|---|
| ![Security: private display access, Google sign-in and password](screenshots/admin-security.webp) | ![Connected devices: how each screen got in and the paired devices](screenshots/admin-displays-paired.webp) |

The key is a random **UUIDv4** (122 random bits): easy to read and type on a Pi (lower-case hex, no ambiguous
letters) and impossible to guess. Brute-force math, what is logged (nothing secret) and the full threat model are in
[SECURITY.md](../SECURITY.md#private-display-links-and-pairing-threat-model).

## Photos

- **Stock** photos come from [picsum.photos](https://picsum.photos/) (free, no key). **Gallery** uses your own photos;
  **Mixed** alternates both. Set interval, brightness, transition and ambient effect in *Background*. Albums from
  Immich: see [Immich](INTEGRATIONS.md#immich-photo-albums). The photos of a folder or a NAS, without copying them:
  see [Photos from a folder](INTEGRATIONS.md#photos-from-a-folder-or-a-nas).
- **Weather effect** (*Background*, `background.weatherFx`): *Off*, *Simple* (light rain/snow particles, the default)
  or *Realistic* (drops on the glass that bend the photo, faint rain streaks, layered snow, soft sun rays on clear
  days). Both draw only over the photo and need WebGL (Realistic also needs the WebGL photo transition);
  `?lite=1` turns them off.
- **Special backgrounds** (*Background*): other photos on some days. A rule says when (*Event today with…* a word of
  the title, accents and capitals ignored, on the screen's calendars or the ones you pick; *Between two dates*, every
  year, also across New Year; *A single day*; *A birthday* from *Birthdays*), which photos (picked from the
  gallery, an Immich album or a folder) and how often they change (*As usual*, the background's interval, or its own, for
  example every hour, counted from when the rule began or the screen loaded, not on the hour). The first rule that
  matches wins; with none, the normal background. The server checks the rules every minute in the server's time
  zone, so the screen changes at midnight or soon after an event is added or removed. Privacy mode with *hide photos* still shows stock photos.
- **Live Photos and videos** (*Background*, a photo card, the sidebar's photo and each special background, with Immich or a
  folder): off by default. Live Photos move once or while they are on screen, exactly over their still; videos take their
  turn, up to the length you choose. See [Immich](INTEGRATIONS.md#immich-photo-albums). Nothing moves at night, with
  `?lite=1`, with *Performance: Low* on a Custom screen, or while private mode hides the photos. On a touch screen, the photo
  opened with a tap plays too, with a button to see it again.
- **Photo order** (*Background*): *Random* (shuffled, without repeating the previous batch), *Newest first* or
  *By name*. The sequential orders continue where the screen left off and start over at the end.
- **Choose which photos are shown**: every photo in the gallery has an eye toggle to take it out of the rotation (or
  put it back) without deleting it. The counter shows how many are in rotation; filter by *In rotation* / *Hidden*
  and use *Select* to show or hide many photos at once. If every gallery photo is hidden, the screen falls back to
  stock photos.
- Upload in **Admin → Gallery** by drag and drop (JPG, PNG, WebP, AVIF, GIF and iPhone **HEIC**, up to 100 MB each).
  Photos are optimised **in your browser** before upload (rotated according to EXIF, resized to max 2560 px, saved as
  JPEG, with a 480 px thumbnail), so neither the server nor the Pi has to process images.
- A **focal point** is detected automatically (saliency + skin tones). Click a photo to adjust it: the editor shows
  exactly what the side panel and full-screen layouts will crop, including the bands covered by the clock and weather.
- Tip: **portrait photos** fit the side panel of the *big calendar* layout best; landscape photos work best in
  *big time* and *left/right*.
- Uploading a file with an existing name asks whether to replace it, keep both or skip it. Photos copied by hand
  into `data/photos/` can be optimised later with *Optimize and frame existing photos*.

## Videos

Self-hosted only. Upload videos in **Admin → Vídeos** by dragging them in (MP4, MOV or WebM, up to 2 GB each).
Right after an upload your browser takes a frame at about one second as the thumbnail. **MP4 (H.264) plays on every
TV**; WebM and MOV work in many browsers, but not in all of them. A very big file over a slow link may take longer
than the server waits for one request (30 minutes).

- The **Vídeos** layout (*Diseño*) plays the screen's videos one after another on the whole screen, on black, with an
  optional small clock in a corner. A single video loops.
- The **Vídeo** card of a Custom screen does the same inside the card.
- Each picks **all videos** or some of them (or Immich albums: only their videos play), the **order** (by name,
  newest first, random), the **fit** (whole video, or fill the space) and **Sound**: off by default, with the volume
  when on. Some TVs block sound until someone touches the screen; until then the video plays muted.
- A video that fails or stops for 20 seconds is skipped. If none can play, the screen says so and tries again later.
- Deleting a video takes it out of every screen. A screen that is private with *hide photos* shows no videos.

## Screens and connected devices

Create several **screens** in *Screens* ("Living room", "Kitchen", "Hallway"). Each has its own layout,
theme, background, widgets and set of calendars; calendars, rules and integrations are shared. A device shows a screen
through that screen's [private link](#private-display-links--pairing) or by being paired to it (in open mode also
`http://<server-ip>:3000/?screen=<slug>`; without `?screen` the default one ★, but only on the server itself, such as
`http://localhost:3000/` on an all-in-one kiosk: from another device the bare address only says "Open a screen's link").
The **Editing: Living room ▾** switcher in the admin header selects which screen the per-screen pages edit.

*System → Connected devices* lists every browser showing a screen (IP, browser, resolution, pixel ratio, WebGL,
version, last heartbeat, and how it got in: private link, paired device or no key) with **Reload**, **Identify**
(shows the screen name in big letters for 10 s) and **Night / Day / Auto** buttons, plus **Pair a screen** and the
list of paired devices. Outdated displays are flagged; *Reload* fixes them.

### A screen on electronic ink

Each screen can also be a picture for an e-ink panel, with its day, events and weather. See
[E-ink image](INTEGRATIONS.md#e-ink-image).

### Android tablets and TVs

There is a small [app for Android, Android TV, Google TV and Fire TV](../apps/android/README.md): it finds the server,
keeps the screen on, can open when the device turns on, and is set up with the remote. It shows the same page as a
browser, so it needs no settings of its own. *Connected devices* shows it as "Android TV · Marco 1.0.0".

### When the server is down

A screen that is on keeps showing what it had. A screen that is turned on, or reloads, while the server is down starts
with the last data and photos it had if it was opened:

- over **https** (your own domain, Marco Cloud) or on **the server itself** (`http://localhost:3000`), in any browser
- in the **Android app**, also over plain http at home

A browser that opens Marco as `http://192.168.x.x:3000` cannot do that: browsers only let a page keep itself over https.
It shows its error page until the server is back.

A small note in the corner says how old the data is, and goes when the server answers again; nothing has to be reloaded.
Taps that need the server (lights, routines) do nothing meanwhile. The *Guest wifi* card says that its code needs Marco:
the password is not kept on the screen. If the screen has a private-mode schedule and one of its periods begins, it shows
only the time and the date. When you regenerate a link or revoke a device, the screen deletes all of it the next time it
reaches the server. To keep nothing on the screens, set `MARCO_OFFLINE=0`
([environment variables](CONFIGURATION.md#environment-variables-env)).

## Alerts and scheduled messages

*Alerts → Send an alert now*: title, text, emoji, style (*info*, *success*, *warning*, *urgent*), duration, sound and
target screens. Active alerts survive a server restart. *Scheduled messages* appear at fixed times on chosen weekdays
(windows can cross midnight). For the bins, *Family → Bins* works out the days and has its own reminder.

Alerts, night mode, reloads and values can also come from Home Assistant or a script: see
[API tokens and webhooks](INTEGRATIONS.md#api-tokens-and-webhooks).

## Backups and activity

- Every save keeps the previous configuration in `data/backups/` (the 20 newest; quick successive saves count as one).
  *System → Backups* downloads, restores or deletes them and makes manual backups.
- *Change history*, on the same page, goes back to an earlier version of the settings and leaves the to-do and shopping
  lists as they are now. *Restore* on a backup brings its lists back too.
- **Export** downloads everything as one JSON file, optionally with secrets (password hash, Home Assistant token,
  Google accounts, API tokens; keep it safe). **Import** shows what changes per section before applying.
- **Download photos (.zip)** puts every gallery photo in one archive, made in your browser. Photos are not part of
  the JSON export, so upload them again in *Photos* when you move to another installation.
- Moving between Marco Cloud and a self-hosted Marco works both ways with the same file. Marco Cloud never exports
  or imports secrets, and it leaves out what it does not offer (Home Assistant, the admin password, open display
  access); the import preview lists what it left out. After a move, pair the screens again and reconnect Google
  Calendar.
- *System → Activity* records sign-ins (and failed attempts), saves, restores, alerts, API usage, displays connecting
  and calendar errors. Passwords, tokens and calendar URLs are never logged.

What is in the `data/` folder: [CONFIGURATION.md](CONFIGURATION.md#data-directory).
