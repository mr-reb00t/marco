# Integrations

How to connect Marco to calendars and other services. Each one is optional. Unless it says otherwise, the server
does the fetching and keeps any token or key in `data/secrets.json`: screens never talk to these services and never
see the keys.

*Connections*, in the admin, lists them all with how each one is now and a button to connect or fix it.

| | |
|---|---|
| **Calendars** | [iCal / ICS feeds](#ical--ics-feeds) · [Google Calendar](#connecting-google-calendar) · [Outlook / Microsoft 365](#connecting-outlook-hotmail-or-microsoft-365) · [Apple iCloud](#adding-an-apple-icloud-calendar) · [CalDAV](#caldav-icloud-fastmail-nextcloud-and-others) · [Vacation rentals](#vacation-rentals) |
| **More with them** | [Letting Marco write](#letting-marco-write-to-a-calendar) · [Marco's calendar on your phone](#marcos-own-calendar-on-your-phone) · [Events from a photo or a PDF](#events-from-a-photo-a-pdf-or-a-text) |
| **Lists and meals** | [Google Tasks](#4-google-tasks-optional) · [Microsoft To Do](#connecting-outlook-hotmail-or-microsoft-365) · [Todoist](#todoist) · [Mealie](#meal-plan-from-mealie) |
| **Home** | [Home Assistant](#home-assistant) · [Its calendars and lists](#home-assistant-calendars-and-to-do-lists) · [Marco inside Home Assistant](#marco-inside-home-assistant) · [Doorbell camera](#doorbell-camera) · [Cameras](#cameras-without-home-assistant) · [API tokens and webhooks](#api-tokens-and-webhooks) · [MQTT](#mqtt) · [Assistants](#assistants-claude-chatgpt-home-assistant) |
| **Screens** | [Weather](#weather) · [News](#news-rssatom) · [Spotify](#showing-what-plays-on-spotify) · [Immich](#immich-photo-albums) · [Photos from a folder](#photos-from-a-folder-or-a-nas) · [E-ink image](#e-ink-image) · [Electricity prices](#electricity-prices) · [Commute times and exchange rates](#commute-times-and-exchange-rates) |

Crypto, sports, stocks and values you send are cards of a Custom screen: see [Data cards](GUIDE.md#data-cards). Some of what is
here has been tried only against simulated servers: [What has had little testing](GUIDE.md#what-has-had-little-testing).

## Calendars

### iCal / ICS feeds

Any `http(s)://` or `webcal://` URL: school, sports club, work, public holidays (*Quick add* has those of
several countries), vacation-rental platforms. In *Calendar → Calendars → Add iCal URL*, paste it and press *Test*: it says how many
events were read. If the feed uses a **self-signed certificate**, turn on *Self-signed certificate* for that calendar only (or add
your CA with `NODE_EXTRA_CA_CERTS`). A calendar that fails never breaks the others: its row says why, its last events stay on the
screens, and *Home*, *System → Status* and *Activity* show it too.

A server that asks for a user and password takes them in the address: `https://user:password@cloud.example.com/cal.ics`. If the
address sends Marco on to another one in your home network, enter that one: a server on the internet cannot send it there.

Marco reads up to 10 MB and 30,000 events of a calendar; a calendar of 5 MB with 12 years of events is far from that. From a larger
one, or one with events it cannot read, it shows what fits, and *Status* and the calendar's *More options* say so. An event
that repeats more than 96 times a day (every 15 minutes, day and night) is shown once.

### Vacation rentals

In the calendar's *More options*, set the *Type* to *Vacation rental*. Airbnb's "Reserved" / "Not available" entries become "Reservation · Guest" bars
(blocked dates can be hidden with a filter); feeds that already format titles like `🏠 Guest - 4p+1m` keep their
emoji and turn guest counts into icons; `Adults: 2 / Children: 1 / Infants: 1 / Pets: 1` lines in the description
(also `Adultos/Niños/Bebés/Mascotas`) give 🧑🏻🧑🏻 🧒🏻 👶🏻 🐶.

## Connecting Google Calendar

You have two options. **OAuth** (recommended) gives near-real-time updates and lets you pick calendars from a list;
the **secret iCal address** needs no setup at all but updates slowly. Both only read, unless you
[let Marco write](#letting-marco-write-to-a-calendar) to a calendar of a linked account.

### 1. Create a Google Cloud project and OAuth client

1. Go to <https://console.cloud.google.com/>, sign in and **create a project** (e.g. `marco`).
2. **APIs & Services → Library** → search **Google Calendar API** → **Enable**. For Google Tasks on the to-do list,
   enable **Google Tasks API** too.
3. Open **Google Auth Platform** (formerly "OAuth consent screen"):
   - **Branding**: app name (e.g. *Marco*), your support email, developer contact email. Save.
   - **Audience**: user type **External**. Under **Test users** add your own Google address (and the address of
     anyone else whose calendars you want to link).
   - **Data access** (optional): you can add the scopes `openid`, `email`, `profile` and
     `https://www.googleapis.com/auth/calendar.readonly` (and `https://www.googleapis.com/auth/tasks` for Google
     Tasks); Marco requests them anyway.
4. **Clients → Create client → Web application**:
   - **Authorized redirect URI**: `<PUBLIC_URL>/auth/google/callback`, exactly, e.g.
     `http://localhost:3000/auth/google/callback` or `https://calendar.example.com/auth/google/callback`
     (same scheme, host and port, no trailing slash).
   - Create, then copy the **Client ID** and **Client secret**.
5. Put them in `.env` and restart:

   ```ini
   PUBLIC_URL=http://localhost:3000
   GOOGLE_CLIENT_ID=<your-client-id>
   GOOGLE_CLIENT_SECRET=<your-client-secret>
   ```

   `marco restart` (or `docker compose up -d`, or restart `npm start`). With the one-line installer, `.env` is in the
   install folder (`~/marco/.env`, or `/opt/marco/.env`, which you edit with `sudo`).

> **Testing vs. production.** While the app's publishing status is **Testing**, only the test users can sign in and
> Google **expires refresh tokens after 7 days**: the Google calendars stop updating after a week until you press
> *Connect* again. For personal use that is fine if you don't mind reconnecting weekly. To avoid it, **publish** the
> app (*Audience → Publish app*). Google then requires a homepage and privacy-policy URL on an authorized domain, and
> since the app is not verified you will see an "unverified app" screen when you link your account (*Advanced → Go to
> … (unsafe)*). Marco asks for read-only access, and for more only when you
> [let it write](#letting-marco-write-to-a-calendar) to a calendar.

### 2. The redirect URI problem (and three ways around it)

Google only accepts redirect URIs on **`https://` public domains** or **`http://localhost`**. A LAN address like
`http://192.168.1.50:3000/auth/google/callback` is rejected (`redirect_uri_mismatch` / "invalid redirect"). Pick one:

**Option A: `localhost` just for linking (simplest).** Set `PUBLIC_URL=http://localhost:3000` and register
`http://localhost:3000/auth/google/callback`. Then open the admin *as localhost* only when you link an account,
either on the server itself or from your laptop through an SSH tunnel:

```bash
ssh -L 3000:localhost:3000 user@<server-ip>
# then browse to http://localhost:3000/admin/ on your laptop and press "Link account"
```

The refresh token is stored on the server and renewed automatically, so the rest of the time you use the admin
normally at `http://<server-ip>:3000/admin/` (only linking a Google account needs the localhost URL).

**Option B: your own domain with HTTPS.** Put a reverse proxy with a valid certificate in front, set
`PUBLIC_URL=https://calendar.example.com` and register `https://calendar.example.com/auth/google/callback`. How to
set up Caddy or a Cloudflare Tunnel, and the `X-Forwarded-For` and `TRUST_PROXY` rules a proxy needs, are in
[Remote access with HTTPS](INSTALL.md#remote-access-with-https).

**Option C: no OAuth, the secret iCal address.** In Google Calendar on the web → ⚙️ *Settings* → pick the calendar →
*Integrate calendar* → **Secret address in iCal format**. Add that URL as an **iCal** source. No Google Cloud project
needed; however Google refreshes this feed with a delay (minutes to hours) and anyone with the URL can read the
calendar, so treat it like a password. This address leaves out the birthdays from Google Contacts: link the account
(Option A or B) or import your contacts in *Calendar → Birthdays → Import contacts* (a .vcf file exported from
contacts.google.com; it is read in your browser and never uploaded).

### 3. Pick your calendars

*Calendar → Calendars → Linked accounts → Link account → Google*, accept the permissions, then tick the calendars to show.
Each one becomes a source you can rename and give an emoji, colour and **type**: e.g. a calendar that only contains
birthdays → type *Birthdays* (🎂 and ages), a holiday calendar → *Holidays*. You can link several Google accounts.
The birthdays of your Google Contacts come with the primary calendar and show with the birthday emoji. When the same
person and day is also in Marco's own *Birthdays* list, that screen shows only Marco's entry (it has the age).

**Signing in to the admin** uses the server's password. Google is for calendars only: "Sign in with Google" is off
on a home server. If you really want it (for example to turn the password off), set `MARCO_GOOGLE_LOGIN=1` in `.env`,
then add the allowed addresses in *System → Security → Allowed Google emails*. Servers that already sign in with Google only
(password off, allowed emails set) keep it.

### 4. Google Tasks (optional)

*To-dos and lists → Google Tasks lists → Link Google account* asks for access to your task lists (an account already
linked for its calendars asks once more), then tick the lists to show. Their open tasks show on the screen with the
typed ones, with their due date, and are read every 5 minutes. Subtasks show indented under their task. With *Allow ticking by touching this screen* on, a
task tapped on a touch screen is marked done in Google Tasks too. It needs the **Google Tasks API** enabled in the same
Google Cloud project (step 1); the admin tells you when it is off. Marco Cloud offers it to everyone once Google has
verified its access to the tasks scope; until then only to accounts it has turned it on for.

## Connecting Outlook, Hotmail or Microsoft 365

Optional. With your own Microsoft Entra app, *Calendar → Calendars → Linked accounts → Link account* also offers
**Microsoft**: personal accounts (Outlook.com, Hotmail, Live) and work or school accounts (Microsoft 365). Without it
the option is not shown, and the calendar's ICS address (*Outlook → Settings → Calendar → Shared calendars → Publish a
calendar*) still works. Calendars are only read, unless you
[let Marco write](#letting-marco-write-to-a-calendar) to one. The same account also brings its **Microsoft To Do** lists to
*To-dos and lists → Microsoft To Do lists*: their open tasks show on the screen with their due date and a star when important,
and on a screen with *Allow ticking by touching this screen* on, a tap marks a task done in To Do too.

1. Go to <https://entra.microsoft.com/> → **App registrations → New registration**:
   - **Supported account types**: *Accounts in any organizational directory and personal Microsoft accounts*.
   - **Redirect URI**: platform **Web**, `<PUBLIC_URL>/auth/microsoft/callback`, e.g.
     `http://localhost:3000/auth/microsoft/callback` (Microsoft, like Google, accepts `http://` only for
     `localhost`; see [the redirect URI options](#2-the-redirect-uri-problem-and-three-ways-around-it)).
2. **API permissions → Add a permission → Microsoft Graph → Delegated**: `Calendars.Read`, `Calendars.Read.Shared`,
   `Tasks.ReadWrite`, `offline_access`, `openid`, `email`, `profile`. No admin consent is needed for personal
   accounts. `Tasks.ReadWrite` is for the To Do lists (reading them and ticking a task from a touch screen; Marco
   changes nothing else). Accounts linked before you added it keep showing their calendars; the To-do page shows
   *Reconnect* next to them, which signs in to the same account again and keeps its calendars and lists.
3. **Certificates & secrets → New client secret**, copy its **Value**, and the **Application (client) ID** from
   *Overview*. Put them in `.env` and restart:

   ```ini
   MICROSOFT_CLIENT_ID=<application-id>
   MICROSOFT_CLIENT_SECRET=<secret-value>
   ```

Marco keeps each account's tokens in `data/secrets.json` (Microsoft hands out a new refresh token every hour and the
newest one is kept). *Unlink* deletes them; Microsoft has no way to revoke them from here, so to remove the access
itself go to <https://account.live.com/consent/Manage> (personal) or <https://myapps.microsoft.com> (work or school).
Client secrets expire (6 to 24 months): create a new one before that and update `.env`.

## Adding an Apple iCloud calendar

There are two ways. With an **app-specific password** Marco sees all your calendars, also the private ones, and can write
to them: see [CalDAV](#caldav-icloud-fastmail-nextcloud-and-others). With a calendar's **public link** you give no
password, and Marco only reads that calendar: *Calendar → Calendars → Linked accounts → Link account → Apple iCloud → Use a
calendar's public link* opens a short guide to get it:

- **iPhone or iPad:** Calendar app → *Calendars* → ⓘ next to the calendar → turn on *Public Calendar* → *Share Link*
  → *Copy*.
- **Mac:** Calendar app → the share icon next to the calendar (or Control-click → *Share Calendar*) → *Public
  Calendar* → copy the `webcal://` address.
- **iCloud.com:** icloud.com/calendar → the share icon next to the calendar → *Public Calendar* → *Copy*.

Paste the link in the guide: Marco tests it and adds it as an iCal calendar (`webcal://` links work). Nothing to set
up on the server. Anyone who has the link can see the calendar, but it is long and impossible to guess; to withdraw
it, turn off *Public Calendar* in iCloud.

## CalDAV: iCloud, Fastmail, Nextcloud and others

CalDAV is the calendar protocol many services share. *Calendar → Calendars → Linked accounts → Link account* has it for iCloud,
Fastmail, Nextcloud and any other server (Radicale, Baikal, Synology…). Marco finds the account's calendars and you tick
the ones to show. Nothing to set up in `.env`.

| Service | Address | Password |
|---|---|---|
| iCloud | already filled in | An app-specific password: <https://account.apple.com> → *Sign-In and Security* → *App-Specific Passwords*. The password of your Apple Account does not work |
| Fastmail | already filled in | An app password with access to calendars (CalDAV): *Settings → Privacy & Security → Manage app passwords and access* |
| Nextcloud | your Nextcloud's address, e.g. `https://cloud.example.com` | An app password: *Settings → Security → Devices & sessions* |
| Others | the CalDAV address of your service (often just the server's name works) | The one your service asks for |

The user and the password are kept in `data/secrets.json` and only go to that server: when an address leads to another
one, Marco says so and stops. *Unlink* deletes them; to end the access itself, delete the app password at the service.
For a server at home with its own certificate, turn on *Self-signed certificate*. Marco reads only what changed since the
last time. When the password stops working, the last events stay on the screens and *Home* and *Calendars* ask for it
again.

## Letting Marco write to a calendar

Marco's own calendar (*Local events*) can always be changed from a [touch screen](GUIDE.md#add-and-change-events) or a
phone. For a Google, Outlook or CalDAV calendar, open its *More options* in *Calendar → Calendars* and turn on
**Marco can write to this calendar**. It is off until you do, one calendar at a time, and only for calendars of type
*General*. iCal links and Home Assistant calendars are only read. It has been tried with simulated Google, Microsoft and CalDAV
servers, so start with a calendar that does not matter.

**Google.** The first time, Marco asks Google for one more permission: *View and edit events on all your calendars*. In the Google Cloud project
from [step 1](#1-create-a-google-cloud-project-and-oauth-client):

1. *APIs & Services → Library*: **Google Calendar API** is enabled (it already is if your calendars show).
2. *Google Auth Platform → Data access → Add or remove scopes*: add `https://www.googleapis.com/auth/calendar.events` and
   save.
3. *Audience*: while the app is in *Testing*, the account you link has to be one of the **test users**.
4. In Marco, turn on the switch, press **Save and allow**, sign in with the same account and leave the box about editing
   events ticked. The redirect URI does not change; as when linking, open the admin at the address of `PUBLIC_URL`.

**Outlook and Microsoft 365.** In your Entra app:

1. *API permissions → Add a permission → Microsoft Graph → Delegated*: add `Calendars.ReadWrite` and
   `Calendars.ReadWrite.Shared`. A work or school account may need its administrator to approve them (*Grant admin
   consent*).
2. In Marco, turn on the switch, press **Save and allow** and sign in with the same account.

**CalDAV.** Nothing else: the app password already allows it. Some shared calendars are read only, and Marco says so.

What to know:

- An event changed on a phone at the same time is never written over: Marco says it changed and shows it as it is now.
- Events someone invited you to, birthdays, holidays, bookings and events the calendar has locked are only shown.
- An event stays in the calendar it was made in.
- When an event has guests, Google tells the ones outside Google Calendar about a change by mail.
- Whose an event is, is kept with it: hidden in Google and CalDAV, as a category with the person's name in Outlook.

To go back, turn the switch off. To take the permission away as well, remove Marco at
<https://myaccount.google.com/connections> or in your Microsoft account and link the account again.

## Marco's own calendar on your phone

*Calendar → Local events → This calendar on your phone → Create link* makes a private link to Marco's own events, for the calendar of
a phone, Google Calendar, Outlook or anything that takes an iCal address. You choose what goes in: local events,
birthdays and the week's menu. It is read-only and never has your other calendars.

- **iPhone or iPad:** scan the QR code with the camera and accept the subscription.
- **Android:** Google Calendar on the web → *Other calendars → + → From URL*, and paste the link.
- **Outlook:** *Add calendar → Subscribe from web*.

At home the link works with the server's address. Google and Outlook read it from the Internet, so they need Marco to have
a public `https` address (`PUBLIC_URL`, see [Remote access with HTTPS](INSTALL.md#remote-access-with-https)). They read it
every few hours, so a change can take a while to show there.

Anyone who has the link can read those events. *New link* stops the old one at once.

## Events from a photo, a PDF or a text

*Calendar → Local events → From a photo or a text*, and *New event* on the phone page of anyone who may add events: take a photo of the
school letter, choose a PDF or paste a message. Marco shows the events it found with the words each one comes from. You
correct them, untick what you do not want, pick the calendar and only then they are added. The ones that seem to be in a
calendar already come unticked.

**Without any set-up** Marco looks for dates and times in texts and in PDFs with text, in its ten languages. Nothing
leaves your home. It gets less right than a model (titles above all) and it cannot read photos or scans.

**With a provider** it also reads photos and scanned PDFs. Set it up in *Calendar → Local events → Who reads the photos and PDFs* and
press *Test*, which also tells you whether the model can see pictures.

| Provider | What you need | Where the document goes |
|---|---|---|
| Ollama | [Ollama](https://ollama.com) on a computer at home and a model that sees pictures (`ollama pull gemma4`) | stays at home |
| LM Studio | its local server turned on, and the id of the loaded model | stays at home |
| OpenAI, Google Gemini, Anthropic, Mistral, OpenRouter | an API key from your account with them (a chat subscription is not one) | to that company |
| Other, OpenAI compatible | an `https` address up to `/v1` and its key | to that server |

- In Docker, `localhost` is the container: use the IP address of the computer with Ollama or LM Studio, and let that program
  accept connections from the network (`OLLAMA_HOST=0.0.0.0` for Ollama, *Serve on Local Network* in LM Studio).
- Ollama models that run in its cloud (`…:cloud`) do send the document out, and Marco says so.
- Before a document leaves the house for the first time, each phone or browser says where it goes and asks.
- Marco keeps neither the document nor the text. What the provider does with it is in your terms with them.
- Limits: 8 pages or photos and 40,000 characters each time, PDFs up to 15 MB, 40 documents an hour per person. PDFs with a
  password and faxes inside a PDF cannot be opened: take a photo of the page.
- The default model of each provider can be changed. If *Test* says the provider does not have it, type another one.

## Todoist

Optional, in every edition. *To-dos and lists → Todoist* links one Todoist account with its personal API token:

1. Open Todoist in the browser: **Settings → Integrations → Developer**.
2. Click **Copy API token** and paste it into Marco, then **Link Todoist**.

Marco tries the token at Todoist before it keeps it, and keeps it in `data/secrets.json` only: the admin shows whose
it is, with **Replace** and **Remove**. Then tick the projects to show. Their open tasks show on the screen with the
typed ones, with their date, their time when they have one, and a star for priority 1 (the *Important* filter). They
are read every 5 minutes. With *Allow ticking by touching this screen* on, a task tapped on a touch screen is closed
in Todoist too (a second tap reopens it). A repeating task is not ticked: it moves on to its next date at once, as in
Todoist, and a second tap cannot bring it back. Ticking a task closes its subtasks too, as Todoist does. Use the account whose projects you want to see: projects shared with
it show too. Resetting the token in Todoist stops Marco's access; the admin then asks for the new one. **Replace** with
another account's token drops the projects picked from the old one. A picked project the account no longer has
(deleted, archived or no longer shared with it) shows as *No longer in this account*: untick it. Microsoft To Do is being retired for personal accounts in June 2027: Todoist is a
good place to move your lists to.

## Meal plan from Mealie

If you plan meals in [Mealie](https://mealie.io) (2.0 or newer, self-hosted), *Meals → Mealie* puts that
plan on the screens. Type Mealie's address (for example `http://mealie.local:9925`), paste an API token (in Mealie:
your profile → *API Tokens*) and press *Test connection*: it shows Mealie's version and how many meals it found for the
next two weeks.

- Per day and meal, what Mealie has replaces Marco's own plan; the meals Mealie has nothing for keep Marco's week or
  template. Only the meals turned on in *Meals of the day* show.
- Mealie's breakfast, lunch, snack and dinner are Marco's meals. Sides, drinks and desserts are added after that
  day's dinner ("Spaghetti · Green salad"). Several entries for one meal are joined with " · ".
- **Show the dinner's photo** (on by default): when the dinner's recipe has a picture, the *Today's meals* card and
  the Family kids layout show it in the dinner's tile. A screen in privacy mode with *hide photos* does not.

Marco reads the plan at most every 15 minutes (this week and next) and keeps the last good plan when Mealie is
down. The token stays on the server: it never reaches a screen, is never shown again in the admin, and is only sent
to the address it was saved with. Photos go through this server too, and only for the recipes in the plan. Mealie
also offers the plan as an iCal feed, which you can add in *Calendar → Calendars* if you would rather see meals as events.
Marco's own meal planning is in [GUIDE.md](GUIDE.md#meals).

## Home Assistant

Marco connects to your Home Assistant on your own network. In Home Assistant open your **profile → Security →
Long-lived access tokens → Create token**; in Marco, *Home Assistant* → *Enable Home Assistant*, type its local address (for
example `http://homeassistant.local:8123`), paste the token, press *Save token* and *Test connection*, and save. *Weather and
indoors*, on the same page, takes the forecast and the temperature and humidity of your own sensors.

If Marco runs as an [app of your Home Assistant](INSTALL.md#home-assistant-app), skip this: it is connected from the
start, with no token.

| | |
|---|---|
| ![Home Assistant page: local URL, the saved token and the weather and indoor entities](screenshots/admin-homeassistant.webp) | ![A Home Assistant light card picked in the editor, with its entity, what to show and touch options](screenshots/admin-builder-homeassistant.webp) |

- **Only what is on your screens.** The server follows just the entities your Custom screens show, over one
  WebSocket connection, and never downloads the state of the whole house. The screens get a slim copy of those states
  under made-up names, never the entity ids.
- **The token never leaves the server.** It is kept in `data/secrets.json`, sent only to the address it was saved
  for, and never reaches a screen or the browser again.
- **Read-only by default.** Cards for lights, climate, blinds, switches, scenes, media players, sensors, charts,
  gauges and statistics show their state. To control them by touching the screen, turn on *Allow touch on the
  screen* in the editor's *Page* settings; each card can still be left out, and sensitive ones can ask for two taps.
  Locks, alarms, gas valves, garage doors and gates are only ever shown.
- **Cameras** show a fresh picture every few seconds, or live video (*Live*). With Home Assistant 2024.11 or later most
  cameras play over WebRTC: smooth, also on a Raspberry Pi, straight from Home Assistant to the screen. For that the
  screen has to reach Home Assistant itself (port 8555, TCP and UDP). When it cannot, or the camera has no WebRTC, Marco
  sends the live picture through Home Assistant's own proxy instead. By default cameras show only on screens on your
  home network. One camera per screen can be live. Inside a *Rotating card* it plays only on its turn; to see it at once when a
  motion sensor turns on, choose the sensor in the camera's *Show only when* and turn on *Show at once and keep while it is
  met*.
- **Alexa timers.** With the [Alexa Media Player](https://github.com/alandtse/alexa_media_player) integration, add an
  Echo's `sensor.<echo>_next_timer` to a *Sensor* card. It lists the running timers with their names, the time left
  counting down each second and a bar of the time gone; on the one-line size it shows the next timer's time left. A
  timer that ends shows 0:00 and leaves the card once Alexa reports no time left. Only the name, the length and the end time of each timer
  reach the screen, never the Echo's serial number or the rest of what Amazon sends.
- Home Assistant can also send **alerts**, a **doorbell** with the camera, and **values** to Marco; see
  [API tokens and webhooks](#api-tokens-and-webhooks) and [Doorbell camera](#doorbell-camera).

Marco Cloud cannot reach a Home Assistant inside your home, so these cards are for self-hosted servers. The *Value*
card and webhooks work on both.

### Home Assistant calendars and to-do lists

- **Calendars.** *Calendar → Calendars → Home Assistant* lists the `calendar.*` entities of your Home Assistant. One you
  add is a calendar like any other in Marco: colour, icon, rules, filters, privacy. Marco reads it every 5 minutes (you
  can change that) and never writes to it. It is the short way for Google, Outlook, CalDAV or a local calendar that is
  already there.
- **To-do lists.** *To-dos and lists → Home Assistant lists* adds `todo.*` entities: the shopping list, Todoist, Bring!, local
  lists and so on. A change shows on the screens at once. Tasks can be ticked on a screen under the same conditions as
  the other lists: touch allowed on that screen, and not in privacy mode. A person with a phone dashboard and the
  permissions *Add to-dos* and *See and change the lists* can also add to the lists that take new tasks.
- If Home Assistant stops, the last events and tasks stay on screen and *System → Status* says since when. If an entity is
  removed or renamed there, *Status* and the list say so.

### Marco inside Home Assistant

The Marco integration makes each screen and carousel a device of Home Assistant:

| Entity | What it does |
|---|---|
| Connected | On while a display has the screen open; when one was last seen |
| Shows | What the screen shows: its own content, or any other screen until you set it back |
| Night mode, Privacy mode | Night mode follows the screen's own schedule again at its next change. Privacy mode stays until you turn it off |
| Reload, Identify | The same buttons as *Connected devices* |
| Message | A `notify` entity for automations, one per screen and one for all of them |
| Calendars with a problem | How many calendars Marco cannot read, and which |

It needs Home Assistant 2026.8 or later and Marco 1.0 or later.

**Install it:** copy [`homeassistant/integration/custom_components/marco`](../homeassistant/integration/custom_components/marco)
into the `custom_components` folder next to `configuration.yaml` and restart Home Assistant. It can also be a custom repository
of [HACS](https://hacs.xyz): see its [README](../homeassistant/integration/README.md#install).

**Connect it.** If Marco runs as an app of the same Home Assistant, it shows up under *Settings → Devices & services*
as discovered: press *Add*. Otherwise press *Add integration → Marco* and give it Marco's address and a token from
*Connections → API & webhooks → New token*, with *Home Assistant* ticked: that gives it the five permissions it needs and
no more. A token with *All* is not enough: reading the state of the screens is ticked separately. *Create token*, on the *Home
Assistant* page, opens it with the right ones ticked.

**Messages** with an icon and a level go through its action, `marco.announce`:

```yaml
automation:
  - alias: "The washing machine is done"
    triggers:
      - trigger: state
        entity_id: sensor.washing_machine_status
        to: "finished"
    actions:
      - action: marco.announce
        data:
          title: "The washing machine is done"
          icon: "🧺"
          level: success      # info, success, warning, urgent
          duration: 300       # seconds
          device_id: 1a2b3c…  # leave it out for every screen
```

To show the cameras screen in the hall while the alarm is set:

```yaml
      - action: select.select_option
        target: { entity_id: select.hall_shows }
        data: { option: "Cameras" }
```

### Doorbell camera

When someone rings, Home Assistant tells Marco and the screens show the camera for a few seconds, with a
door chime. It also wakes screens in night mode while it lasts. Set it up in *Alerts → Doorbell
and motion*: the camera (`camera.*`; without one the screens only show the notice), the time on screen (10 to 300
seconds; ringing again makes it longer), which screens, the door chime, and a test button. The camera can also be
one of [Marco's own cameras](#cameras-without-home-assistant), and any doorbell or script can ring. Your Home Assistant
automation then calls `POST /api/hooks/doorbell` with an API token; the fields and examples are in
[API.md](API.md#doorbell-camera).

**Full screen or a window.** The camera takes the whole screen unless you choose *Window*: then it shows in a corner and the
rest of the screen stays in view and works; a touch on the window itself does nothing. The doorbell and motion have their own choice, so a ring can fill the screen
and motion stay in the corner; the two test buttons show it. `"view": "window"` or `"view": "full"` in the request changes
it for that alert.

To pick one of Marco's cameras for a single ring, send its id (`"camera": "cam_…"`, shown with a *Copy* button on
*Home Assistant → Cameras*) or its name (`"camera": "Front door"`, any case):

```bash
curl -X POST http://marco.local:3000/api/hooks/doorbell \
  -H "Authorization: Bearer cs_XXXX" -H "Content-Type: application/json" \
  -d '{"action":"ring","seconds":60,"screens":["hall"],"camera":"Front door"}'
```

By default the pictures only reach screens connected straight to your home network, like those of the *Camera* cards. A
screen that comes from outside or through a reverse proxy shows the notice alone; *Home Assistant → Cameras → Cameras on
the home network only* turns that off. The same happens to a screen on the same computer as Marco when Marco runs in
Docker, and to every screen with Docker Desktop or rootless Docker, because Marco cannot see their real address. *Alerts →
Doorbell and motion* and *Connected devices* name the screens this happens to, with the switch next to them.

A Home Assistant camera, or an MJPEG or go2rtc one of Marco's, plays live on the screens that ring, with still pictures
until the video starts and if it cannot play. With Home Assistant 2024.11
or later most cameras play smoothly over WebRTC, as on a *Camera* card set to *Live*: the screen has to reach Home
Assistant itself (port 8555, TCP and UDP). When it cannot, Marco sends the live picture through Home Assistant's own
proxy, about 2 pictures a second for most cameras. A *Photo* camera shows still pictures, refreshed every few seconds.

**Motion alerts.** The same webhook can show a camera when a motion sensor fires: add `"kind": "motion"`. The screens
then show *Motion* and the camera's name (or your own `"label"`, up to 40 characters) with a calmer look, no chime
(unless `"sound": true`) and for 20 seconds unless you send `seconds`. Each alert has a priority: a doorbell ring is
10, a motion alert 5, and you can send your own `"priority"` from 0 to 100. A screen already showing an alert of a
higher priority keeps it, and the answer lists that screen in `"skipped"`; an equal or higher priority takes over the
screen. Skipped alerts are not kept for later. `{"action": "dismiss", "kind": "motion"}` ends only motion alerts. The
doorbell card has a *Test motion* button. A screen in private mode shows a motion alert only when the request names it in `"screens"`; doorbell rings always show.

```yaml
# configuration.yaml in Home Assistant
rest_command:
  marco_motion:
    url: "http://marco.local:3000/api/hooks/doorbell"
    method: POST
    headers:
      Authorization: "Bearer cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    content_type: "application/json"
    payload: '{"kind":"motion","camera":"{{ camera }}","priority":{{ priority | default(5) }}}'

automation:
  - alias: "Driveway motion on the Marco screens"
    triggers:
      - trigger: state
        entity_id: binary_sensor.driveway_motion
        to: "on"
    actions:
      - action: rest_command.marco_motion
        data:
          camera: Driveway
          priority: 7
    mode: single
```

With a second automation for the garden camera at the default priority, the driveway wins while it shows, and the
doorbell still wins over both.

## Cameras without Home Assistant

*Home Assistant → Cameras* adds cameras Marco reaches by itself, for the *Camera* card of Custom screens and for the doorbell.
Each camera has a name, a type and an address:

- **Photo**: an address that gives a JPEG picture (most IP cameras have one, often `/cgi-bin/snapshot.jpg` or
  `/snapshot.jpg`). Marco takes a new one every 2 to 60 seconds, only while a screen shows it.
- **MJPEG**: an MJPEG video address. With the card on *Live*, every screen shares one connection to the camera.
- **go2rtc**: the address of your [go2rtc](https://github.com/AlexxIT/go2rtc) and the stream name. The screen plays
  the video straight from go2rtc and Marco takes still pictures from it in the meantime.

RTSP cameras, UniFi Protect included, go through go2rtc, because browsers cannot play RTSP. In UniFi Protect turn on
RTSP for the camera (*Settings → Advanced*), copy its `rtsps://` address and add it to `go2rtc.yaml` as `rtspx://`
on port 7441:

```yaml
api:
  origin: "*"
streams:
  door: rtspx://192.168.1.1:7441/XXXXXXXXXXXXXXXX
  garden: rtsp://user:password@192.168.1.21:554/stream1
```

A user name and password, when the camera asks for them, are kept on the server, sent only to that camera's address
and never to the screens. *Test* fetches one picture so you know the address works. Cameras never show on a private
screen, and by default only on screens on your home network. If your screens use `https`, go2rtc needs `https` too.

The screen opens go2rtc from Marco's page, which go2rtc refuses unless `go2rtc.yaml` has `api: origin: "*"` (as
above). Without it the card shows still pictures only. *Test* also tries to open the go2rtc video from your browser
and says so when it cannot. A go2rtc with its own user name and password (`api: username`) gives still pictures
only, because a screen cannot send them.

Cameras that take the password in the address (`?user=admin&password=...`, for example Reolink) keep those fields
empty in the address (`?cmd=Snap&channel=0&user=&password=`) and the user name and password in their own fields.
Marco fills them in when it fetches, so the password is never in the config or in backups without secrets.

On Marco Cloud only *Photo* cameras on a public `https` address work; cameras at home need Marco installed at home.

## API tokens and webhooks

Create a token in *Connections → API & webhooks → New token* (shown once; only a hash is stored) and choose what it may do
([Token scopes](API.md#token-scopes)). *All* leaves out the lists, the state of the screens, changing what they show and the
assistants: tick those on their own.

![API & webhooks: the tokens with what each may do and the examples](screenshots/admin-api.webp)

In Home Assistant the [integration](#marco-inside-home-assistant) does this for you. Without it (the page has these examples with
your own address filled in):

```yaml
# configuration.yaml
rest_command:
  marco_alert:
    url: "http://homeserver.lan:3000/api/hooks/announce"
    method: POST
    headers:
      Authorization: "Bearer cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX"
    content_type: "application/json"
    payload: >-
      {"title": {{ title | tojson }}, "body": {{ (body | default('')) | tojson }},
       "emoji": {{ (emoji | default('🔔')) | tojson }}, "style": "{{ style | default('info') }}",
       "durationSec": {{ duration | default(120) }}, "sound": true}

automation:
  - alias: "Alert: washing machine finished"
    triggers:
      - trigger: state
        entity_id: sensor.washing_machine_status
        to: "finished"
    actions:
      - action: rest_command.marco_alert
        data:
          title: "The washing machine is done 🧺"
          emoji: "🧺"
          style: "success"
          duration: 300
```

Or with `curl`:

```bash
TOKEN=cs_XXXXXXXXXXXXXXXXXXXXXXXXXXXXXXXX
curl -H "Authorization: Bearer $TOKEN" http://homeserver.lan:3000/api/hooks/ping
# urgent alert on the kitchen screen for 10 minutes
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
  -d '{"title":"Oven is on!","emoji":"🔥","style":"urgent","durationSec":600,"sound":true,"screens":["kitchen"]}' \
  http://homeserver.lan:3000/api/hooks/announce
# reload every screen / night mode on|off|auto
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{}' http://homeserver.lan:3000/api/hooks/reload
curl -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" -d '{"mode":"on"}' http://homeserver.lan:3000/api/hooks/night
```

Limits: 30 requests/minute per token; errors `401` (bad token), `400` (invalid data), `415` (not JSON), `429`
(rate limit). Pushing values for the *Value* card is in [Data cards](GUIDE.md#data-cards). Full reference:
[API.md](API.md).

On Marco Cloud the same calls work against `https://app.marcohome.app/api/hooks/...` with a token made in its admin
(*Connections → API & webhooks*), so the same scripts, automations and iPhone Shortcuts keep working after a move. There a household
can also send at most 500 alerts and commands a day through its tokens.

## MQTT

Marco can say how its screens are on your own MQTT broker (Mosquitto, the Home Assistant add-on, EMQX...) and take orders
from it. In *Connections → API & webhooks → MQTT*: the address of the broker, the port (`1883`, or `8883` with *TLS*), a user
and password if it asks for them, and *Test*. Then switch it on and save. The card shows whether it is connected, the
last error and the last order received.

`marco` below is the *base topic*, which you can change. `kitchen` is the short name of a screen or carousel (the one in
its address).

**What Marco says** (retained, so a client that connects later gets it at once)

| Topic | Payload |
|---|---|
| `marco/status` | `online`, or `offline` when Marco stops or its connection is lost (last will) |
| `marco/kitchen/state` | JSON: `online`, `displays` (how many are connected), `night` (night mode now), `night_mode` (`auto`, `on`, `off`), `private`, `screen` (what is on show), `showing` (another screen shown on purpose, or `null`), `brightness` (%), `last_seen` |
| `marco/kitchen/next_event` | JSON: `title`, `start`, `end`, `all_day`, `location`. Only with *Publish the next event*, which is off by default because anyone who can read the broker can read it. Private mode applies as soon as it starts or ends |

`brightness` is what night mode does to the page (100 by day). A web page cannot read the backlight of a panel.

**Orders** (switch *Take commands* off to refuse them all)

| Topic | Payload |
|---|---|
| `marco/kitchen/night/set` | `on`, `off`, `auto` |
| `marco/kitchen/privacy/set` | `on`, `off`, or JSON such as `{"mode":"on","hours":2}` |
| `marco/kitchen/reload/set` | anything |
| `marco/kitchen/identify/set` | anything |
| `marco/kitchen/show/set` | the short name of another screen; `home` to go back |
| `marco/kitchen/announce/set` | a text, or JSON with the fields of the [alerts webhook](API.md#webhooks-apihooks) |
| `marco/value/<key>/set` | a number, a text, `true`/`false`, or `{"value":12.6,"unit":"kWh"}`, for the *Value* card |

Without the screen (`marco/night/set`, `marco/announce/set`...) an order is for all of them, except `show`. Orders have the
checks and limits of the webhooks: 30 a minute, 600 a minute for values, 16 KB each, and they are in *Activity* as `MQTT`.
A **retained** order is refused, because the broker would repeat it at every connection. A retained value is taken.

With `mosquitto-clients`:

```bash
B="-h broker.lan -u marco -P password"
mosquitto_sub $B -v -t 'marco/#'
mosquitto_pub $B -t marco/kitchen/night/set -m on
mosquitto_pub $B -t marco/kitchen/announce/set -m '{"title":"Dinner is ready","emoji":"🍝","style":"success","durationSec":120}'
mosquitto_pub $B -t marco/value/solar.today/set -m '{"value":12.6,"unit":"kWh"}'
```

From Home Assistant without anything else installed:

```yaml
automation:
  - alias: "Marco: washing machine finished"
    triggers:
      - trigger: state
        entity_id: sensor.washing_machine_status
        to: "finished"
    actions:
      - action: mqtt.publish
        data:
          topic: marco/announce/set
          payload: '{"title":"The washing machine is done","emoji":"🧺","durationSec":300}'
```

With *Show up by itself in Home Assistant* on (off by default), each screen appears in Home Assistant as a device with its sensors, a
switch for private mode, selectors for night mode and the screen on show, two buttons and an alert entity. Turning it off,
renaming a screen or deleting it takes the retained messages back.

Anyone who can write on the broker can give these orders, so use a broker with users and passwords. A Mosquitto access list
for Marco:

```
user marco
topic readwrite marco/#
# only with Home Assistant discovery
topic write homeassistant/#
```

The password is only sent to the broker and user it was saved for: change either and Marco asks for it again.

## Assistants (Claude, ChatGPT, Home Assistant)

Marco is an MCP server: an assistant can read the week, the lists and the meals and, if you let it, add events, write on
the shopping list or show a message on the screens. *Connections → Assistants (MCP) → Connect an assistant* makes a token for one
assistant, *Read only* or *Read and change*, and shows what to paste. The same page lists the assistants with access, with when
each was last used and *Remove access*, and everything an assistant can do.

![Assistants (MCP): what it is for, with things to ask, how to connect one and the server address](screenshots/admin-assistants.webp)

**Claude Code**

```bash
claude mcp add --transport http marco http://192.168.1.50:3000/mcp --header "Authorization: Bearer TOKEN"
```

**Claude (desktop app), at home**: *Settings → Developer → Edit config*. It needs Node.js.

```json
{
  "mcpServers": {
    "marco": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://192.168.1.50:3000/mcp", "--header", "Authorization:${MARCO}", "--allow-http"],
      "env": { "MARCO": "Bearer TOKEN" }
    }
  }
}
```

**Claude (web and phone) and ChatGPT**: add a custom connector with the address `https://calendar.example.com/mcp/TOKEN` and no
authentication (in ChatGPT, with developer mode on). These run on the company's servers, so Marco needs a public `https`
address ([Remote access with HTTPS](INSTALL.md#remote-access-with-https)) and the proxy has to let `/mcp` through.

**Home Assistant**: *Settings → Devices & services → Add integration → Model Context Protocol*, with
`http://192.168.1.50:3000/mcp/TOKEN`. Then choose Marco in the tools of your voice assistant.

**Others** that speak MCP over HTTP:

```json
{ "mcpServers": { "marco": { "type": "http", "url": "http://192.168.1.50:3000/mcp", "headers": { "Authorization": "Bearer TOKEN" } } } }
```

An address with the token inside is a key: anyone who has it can do what the assistant can. Whatever an assistant reads
reaches the company that runs it. While a screen is in private mode the assistant gets the agenda as that screen shows it.
The tools and the limits are in [API.md](API.md#assistants-mcp).

## Weather

Set the location (search by name or coordinates) and units in *Weather and news → Weather*, then pick the source under
*Data source* on the same page. All of them are free:

| Source | Key | Notes |
|---|---|---|
| [Open-Meteo](https://open-meteo.com/) (default) | none | Picks the best model for your area, or the one you choose in *Forecast model* (ECMWF, DWD ICON, NOAA GFS, Météo-France, UK Met Office...). Some models have no chance of rain or UV index, or fewer days; those values are left out. Free for non-commercial use; data under CC BY 4.0. |
| [MET Norway](https://api.met.no/) | none | Locationforecast 2.0 of the Norwegian Meteorological Institute, worldwide. Chance of rain only in the Nordic countries; sunrise and sunset are computed. Marco identifies itself with its User-Agent and waits for the `Expires` time the service gives (about 30 minutes). Data under CC BY 4.0 and NLOD. |
| [Pirate Weather](https://pirateweather.net/) | your own, free | Create a key at [pirate-weather.apiable.io](https://pirate-weather.apiable.io/) and paste it in *Weather*. The free plan allows 10,000 calls a month; Marco asks at most every 15 minutes (about 3,000). The key is checked once and kept in `data/secrets.json`. |

Every source is cached per place for at least 10 minutes and shared by all the screens and languages; if the
source fails, the screens keep the last forecast for up to 6 hours. The screens show the source's name in small
type next to the weather (*Open-Meteo*, *Open-Meteo · ECMWF IFS*, *MET Norway*), as the CC BY licence asks. Indoor
sensors and a `weather.*` entity can come from [Home Assistant](#home-assistant).

The official weather warnings and the air quality need no set-up: see
[Weather, news and widgets](GUIDE.md#weather-news-and-widgets).

## News (RSS/Atom)

Add any feed in *Weather and news → News*. Some sites block non-browser clients; the server already uses a desktop browser User-Agent.
Use *Test* to check a feed.

## Showing what plays on Spotify

A screen can show what someone is listening to on Spotify: the song (or the podcast episode), the artist and the
cover. Marco only reads what plays; it never controls playback. Pausing or stopping hides it. There are two ways to
show it:

- the **Now playing** card of a *Custom* screen (*Content* group of the builder), with or without the cover and a
  thin progress bar that moves along with the song;
- **Now playing under the clock** in *This screen → Layout → Appearance* for the other layouts: one line under the date, which
  slides when it is long and is gone when nothing plays.

Each card and each screen picks the account it shows, so the kitchen can show one person and the living room another.
Spotify asks every household to create its own app, which is free, but the account that creates it has to have Spotify Premium:

1. Open <https://developer.spotify.com/dashboard> and **Create app** (any name and description).
2. Under **Redirect URIs** add exactly the address *Connections → Spotify* shows, with its copy button. Spotify accepts
   `https://` addresses, and `http://` only for `127.0.0.1` or `[::1]` ("localhost" is refused).
   - With an https address of your own (set `PUBLIC_URL`, for example behind Caddy), it is
     `<PUBLIC_URL>/auth/spotify/callback` and Spotify comes back to the admin by itself.
   - On plain `http://` in the home network the page shows `http://127.0.0.1:<port>/auth/spotify/callback`. After
     you allow access, your browser opens that address and the page does not load: copy its address and paste it in
     the field under *Connected accounts*. Marco finishes the link from there.
3. Tick **Web API**, save, and copy the **Client ID** and **Client Secret** (*Settings*) into *Connections → Spotify*.
4. While the app is in *Development mode*, add everyone who will connect an account under **User Management**.
5. **Connect a Spotify account**, once per person. Marco asks only for `user-read-currently-playing` and
   `user-read-playback-state`.

The Client Secret and the tokens stay in `data/secrets.json`; the admin only says a secret is saved, and screens only
know an account by an opaque id. Marco asks Spotify at most every 10 seconds per account, and only while a screen
showing it is on (sooner when a song is about to end), waits for Spotify's `Retry-After` when it asks for a pause and
backs off after errors. Covers come through the server, so screens never load anything from Spotify. *Disconnect*
deletes an account's tokens; to remove Marco's access on Spotify's side too, go to
<https://www.spotify.com/account/apps/>.

## Immich photo albums

Albums from your [Immich](https://immich.app/) library can be the background photos. In *Photos and videos → Immich*, *Enable
Immich*, enter the *Immich server URL* (a local address, e.g. `http://immich.local:2283`; tick *Self-signed
certificate* if it uses one) and an *API key* created in Immich (*Account settings > API keys*) with `album.read`,
`asset.read` and `asset.view`. Then choose which albums each screen shows in *This screen → Background → Source → Immich*, or use
an album in a special background rule ([Photos](GUIDE.md#photos)). The photos go through this server: the key never
reaches the screens, and it is only sent to the address it was saved with. After changing the URL, or importing a file
with another one, enter the key again.

**Live Photos and videos.** Under the albums, in each place that shows them, choose whether they take part. Both are off
until you ask for them:

- *Moving photos (Live Photos)*: the photo shows as always and its short clip plays over it, without sound, once or for as
  long as the photo is on screen.
- *Videos*: *Only photos*, *Both* or *Only videos*. The next photo waits for the end of a video, or for the longest time
  you set (20 seconds unless you change it; *Whole* for no limit). *Sound* is off by default, and a browser may want a touch
  on the screen before a video may sound.
- *When a video ends*: *Go to the next* (the default), *Repeat* (back to the start at once), or *Repeat with a short fade* or
  *a long fade*, where the end goes over into the beginning while both move, 2 or 3.5 seconds and never more than a third of the
  clip. A video that repeats stays until *Change photo every* is over, and then until it gets to its end; the only video of an
  album never stops, so one clip of clouds or the sea can be the background for good. Of a video longer than the longest time
  you set, the beginning is what repeats. On a Raspberry Pi or a TV stick, which play one video well but not two at once, a
  still picture of the end fades away instead (1 or 1.5 seconds). At night, on a hidden page and with less motion it stops, and
  it goes on by itself afterwards. A video over about 80 MB is downloaded again, in part or whole, each time round; a smaller one is not.
- *Forwards and backwards (boomerang)*: the same clip to its end and back, without sound on the way back. The browser cannot play
  a video backwards, so the screen keeps the pictures of the first time round (up to 1280×720 and 30 a second, 64 MB at most) and
  draws them in reverse. Clouds, smoke or a light look right; water, rain or people look odd. Clips over 20 seconds, a Raspberry Pi, a
  TV stick or a device that does not keep up repeat with the short fade instead.

![Background with Immich: two albums, photos and videos, and Live Photos that move once](screenshots/admin-live-photos.webp)

Marco asks Immich for its converted copy. When Immich has none that the browser of the screen can play (HEVC from an iPhone,
for example), the still picture stays: in Immich, *Administration → Settings → Video transcoding* decides what is converted.

## Photos from a folder or a NAS

The photos of a folder, with all its subfolders, can be the background, a photo card, the *Photo frame* or a special
background. Marco only reads: it never writes, renames or deletes anything there. In *Photos and videos → Gallery → Photo folders*,
*Add folder*:

- **A folder of this server.** With the installer, any folder next to the one of Marco's data is allowed; for others, set
  `MARCO_PHOTO_ROOTS` (`/mnt/photos:/srv/nas`). A NAS mounted on the server (SMB or NFS) is a folder too. In Docker,
  mount it read-only in `docker-compose.yml` and choose `/photos`:

  ```yaml
      volumes:
        - marco-data:/data
        - /path/to/photos:/photos:ro
  ```

  The user Marco runs as must be able to read it. Links that lead out of the folder are not followed.
- **WebDAV**, for a NAS or a cloud of your own:

  | | Address |
  |---|---|
  | Nextcloud | `https://cloud.example.com/remote.php/dav/files/<user>/Photos/`, with an app password (*Settings → Security*) |
  | Synology | `https://nas.lan:5006/photo/`, with the *WebDAV Server* package |
  | QNAP | `https://nas.lan:8081/Multimedia/`, with WebDAV on in *Web Server* and on the shared folder |

  *Self-signed certificate* is for a NAS with its own. The password stays on this server and only goes to the address it was
  saved for. A subfolder with so many files together that their list is over 24 MB (tens of thousands) is left out, and
  the rest shows.

Press *Test*, save, and choose *Folders* as the source of the photos in *This screen → Background* (or in the card), with one or more
folders or subfolders.

The list of files is read when you save and every 1, 6 or 24 hours, up to 50,000 photos per folder. A photo is only opened when
it is about to be shown: it is turned upright by its EXIF, made smaller (2560 px), stripped of its metadata and kept in
`data/folders/cache/`, 500 MB at most (`MARCO_FOLDER_CACHE_MB`). JPG, PNG, WebP, AVIF, GIF and TIFF are shown. Files over 80 MB
are left out, and so is **HEIC**, which the image library of this server cannot open: the card says how many there are. To
show them, convert them to JPG or upload them to the gallery, where the browser converts them. (An iPhone can take JPG
photos: *Settings → Camera → Formats → Most compatible*, which also records videos any browser can play.) While the NAS is off, the
copies already made keep being shown.

*Moving photos* and *Videos* work as for [Immich](#immich-photo-albums), with MOV, MP4, M4V and WebM files. A Live Photo is a photo and a
video with the same name in the same folder (`IMG_1234.JPG` and `IMG_1234.MOV`); that video never counts as one of its own. Marco does
not convert videos: one the browser of the screen cannot play is skipped, and when it can play none of them, the photos
of the folder show instead.

Screens only get a code for each photo: no path, file name, address or password.

## E-ink image

For a panel that only shows a picture (ESPHome, TRMNL, Inkplate, Waveshare, a Kindle), each screen can have an image made for
electronic ink, in black on white and in large type. In *This screen → E-ink*: choose the panel and the layout, look at the
preview and press *Create address*. *New address* makes the old one stop at once. Whoever has the address sees the picture and nothing else, so treat
it as a private link.

![The eight layouts of the e-ink picture on an 800x480 panel, in black and white](screenshots/display-eink-layouts.webp)

| Layout | |
|---|---|
| Today | the day, today's and the next events, the weather, the next birthday and, if you want, the to-dos |
| Big calendar | the month, with the weeks, the first day and the days of the week of this screen's calendar |
| Two weeks | this week and the next; on an upright panel, side by side |
| Agenda | the next days that have something, in two columns on a wide panel |
| Per person | a column per calendar, the ones chosen for the *Per person* layout or the first five |
| Board | the to-dos of this screen, birthdays, countdowns, the message of the day and a short agenda |
| Simple day | the day and what is next, in very large type |
| Photo frame | a photo of this screen's background as dots of the panel's colours, with the date and what is next on a card. Another one each time the picture is due |

A change of layout is on the panel the next time it asks: the address stays the same. None of them says the time, because the
paper keeps it until the panel wakes up.

```
http://marco.lan:3000/eink/ek_XXXXXXXXXXXXXXXXXXXXXXXX?width=800&height=480
```

| Parameter | |
|---|---|
| `width`, `height` | the size of the panel, 200 to 2000 (default 800×480). The design turns upright on its own |
| `rotate` | `90`, `180`, `270`: turn the finished picture, for a panel hung the other way. `width` and `height` are those of the panel |
| `colors` | `2` (black and white, default), `4` or `16` greys, `bwr` (and red), `bwry` (red and yellow), `6` (Spectra 6), `7` (ACeP) |
| `format` | `png` (default), `bmp` (1 or 4 bits), `bmp24`. `/eink/<key>.bmp` works too |
| `dither` | `1`: mix dots instead of the nearest colour. Text is sharper without it |
| `zoom` | `70` to `160`: size of the letters, in % |

The answer has an `ETag`: send it back as `If-None-Match` and an unchanged picture is an empty `304`, so the panel need not
flash. `Refresh-After` says for how many seconds the panel may sleep: the interval you chose, less when an event ends or the
day changes before, and until the morning during night mode. The picture uses the calendars, language and private mode of its screen.

**ESPHome** (2026.x; older versions write `online_image:` on its own instead of `image: - platform:`). Use a board with PSRAM:

```yaml
http_request:
  timeout: 20s
  # verify_ssl: false   # Marco behind https with a certificate of its own

image:
  - platform: online_image
    id: marco
    url: "http://marco.lan:3000/eink/ek_XXXXXXXXXXXXXXXXXXXXXXXX?width=800&height=480"
    format: PNG
    type: BINARY            # RGB565 for a colour panel, GRAYSCALE for greys
    update_interval: 60min
    on_download_finished:
      - if:
          condition:
            lambda: 'return !cached;'   # the same picture: leave the panel alone
          then:
            - component.update: panel

display:
  - platform: epaper_spi
    id: panel
    model: ...              # your panel, and its pins
    update_interval: never
    lambda: |-
      it.image(0, 0, id(marco), Color::WHITE, Color::BLACK);   // colour panel: it.image(0, 0, id(marco));
```

**TRMNL.** With a server of your own that takes the address of a picture, give it
`/eink/<key>.bmp?width=800&height=480`: a BMP of one bit per pixel.

**Kindle** (with jailbreak) or any Linux with a panel, from `cron`:

```bash
curl -sf -o /tmp/marco.png "http://marco.lan:3000/eink/ek_XXXX?width=600&height=800&colors=16" && eips -f -g /tmp/marco.png
```

**Inkplate** (Arduino), sleeping as long as Marco says:

```cpp
#include <Inkplate.h>
#include <HTTPClient.h>
Inkplate display(INKPLATE_3BIT);
const char *URL = "http://marco.lan:3000/eink/ek_XXXX?width=1200&height=825&colors=16";
RTC_DATA_ATTR char etag[40] = "";

void setup() {
  display.begin();
  long sleepSec = 3600;
  if (display.connectWiFi("ssid", "password")) {
    HTTPClient http;
    const char *keep[] = {"ETag", "Refresh-After"};
    http.begin(URL);
    http.collectHeaders(keep, 2);
    if (etag[0]) http.addHeader("If-None-Match", etag);
    int code = http.GET();
    if (code == 200 || code == 304) sleepSec = http.header("Refresh-After").toInt();
    String tag = http.header("ETag");
    http.end();
    if (code == 200 && display.drawImage(URL, 0, 0, false, false)) {
      display.display();
      strlcpy(etag, tag.c_str(), sizeof etag);
    }
  }
  esp_sleep_enable_timer_wakeup(max(300L, sleepSec) * 1000000ULL);
  esp_deep_sleep_start();
}
void loop() {}
```

The picture needs the image library [sharp](https://sharp.pixelplumbing.com/), which exists for x64 and 64-bit ARM. On other servers the
address answers `501` and the admin says so.

## Electricity prices

In *Widgets → Add widget → Electricity price* pick your zone (grouped by country). The server fetches the day-ahead
market price and keeps it: the screens never call any website, and screens showing the same zone share one copy.

- **View:** *Automatic* (a small or medium corner shows the price now; a large corner or the side column adds the
  chart; full screen shows everything), *24 h chart* (bars from cheap to expensive with the price over the coming
  hours, tomorrow added once it is published, around 13:00 CET), *Price now*, *Cheap windows* (for example "02:00 to 05:00") and
  *Next 24 h* (the price now in large type with its level, the lowest, average and highest, and one row per hour with
  a bar from the current hour, in one or two columns, as many as fit). On a portrait screen in full screen,
  *Automatic* uses *Next 24 h*: a list fits the height better than a wide chart.
- **Shape** (24 h chart, Automatic and Next 24 h): *Landscape* is the wide card with a bar per hour; *Portrait* is a
  tall card with the price now, the lowest, average and highest, and one row per hour with its bar and price. For
  *Next 24 h* it picks one column or two.
- **Hour labels** (the wide chart): every 6 hours, every 3 hours or every hour. When they would touch, fewer are shown.
  Over the bars, the price of each coming hour; with no room for all, every second or third one, always with the
  cheapest and the dearest in bold.
- **Grid tariff:** what is added to the market price by the hour.
  - *Grid company* (Denmark, DK1 and DK2): pick your netselskab (Radius, Cerius, N1, TREFOR, Konstant, Dinel and
    more, 35 companies) and Marco adds every hour its household (C) tariff, Energinet's transmission and system
    tariffs and the electricity tax (elafgift), from Energinet DataHub (dataset DatahubPricelist, no key). They
    change by season and some by day, so they are read hour by hour, tomorrow too. If a company has not yet
    published the next ones, the last known tariff is used for up to 31 days and the screen says *estimated*; if a
    part is missing, the screen shows the market price with a note instead of a total that is too low. Picking a
    company sets VAT to 25 %.
  - *Time bands* (any country): up to 4 bands, each with a price per kWh without VAT and its hours (tap an hour to
    move it to the next band), with other hours on weekends and holidays if you like. *Spain 2.0TD* fills in punta
    (10-14 and 18-22), llano (8-10, 14-18 and 22-24) and valle (0-8, and all day on Saturdays, Sundays and the
    fixed-date national holidays: 1 and 6 January, 1 May, 15 August, 12 October, 1 November, 6, 8 and 25 December);
    there is one for Ceuta and Melilla too. You type the prices, as they appear on your bill. PVPC has no bands: it
    already includes the tolls.
  - The order: (market + tariff or band + fixed extra) x (1 + VAT). The screen says "Incl. grid tariff" or "Incl.
    time bands" at the bottom, and credits Energinet DataHub.
- **Fixed extra per kWh** and **VAT**, to see what you actually pay. The extra (grid fees, taxes, your supplier's
  margin; with a grid company only your supplier's margin) is added before VAT. With 0 and 0 you see the market
  price.
- Many zones publish a price every 15 minutes; the chart shows the average of each hour (or the quarter hours, in
  *More options*). Days when the clocks change have 23 or 25 hours.
- **Test** shows the price now part by part (market, company tariff, Energinet, elafgift or band, extra, VAT and
  total), and whether tomorrow's prices are out.

| Zone | Source | Key |
| --- | --- | --- |
| Denmark (DK1, DK2), SE3, SE4, NO2 | [Energi Data Service](https://www.energidataservice.dk/) (Energinet), in kroner or euros | none |
| Estonia, Latvia, Lithuania, Finland | [Elering](https://dashboard.elering.ee/) | none |
| Spain (wholesale market or PVPC) | [Red Eléctrica](https://www.ree.es/es/datos/apidatos), OMIE if it fails | none |
| Portugal | [OMIE](https://www.omie.es/) | none |
| Germany, Austria, Belgium, Netherlands, France, Switzerland, Czechia, Poland, Hungary, Slovenia, Italy North | [Energy-Charts](https://www.energy-charts.info/) (SMARD data, CC BY 4.0), aWATTar for Germany and Austria | none |
| The rest (Norway NO1/3/4/5, Sweden SE1/2, the rest of Italy, Greece, Romania, Bulgaria, Croatia, Slovakia, Ireland...) | [ENTSO-E](https://transparency.entsoe.eu/) with your own free token; without one, on your own server, Energy-Charts (private use only) | optional |

Get an ENTSO-E token for free at transparency.entsoe.eu (create an account, then ask for "Restful API access" by
email) and paste it in *More options*. It is kept in `data/secrets.json` and never shown again. If a source fails,
Marco tries the next one; if all fail, the screen keeps the last prices and marks them as *not updated*. Prices are
asked again after each day's auction until tomorrow's are in, and never more often than the sources allow.

## Commute times and exchange rates

- **Commute times:** a widget with live travel times from Google for up to 8 saved routes, asked with your own
  Google Maps API key (Routes API) saved in *Connections → Google Maps* (or `GOOGLE_MAPS_API_KEY` in `.env`). A screen never
  sees the key or the addresses. Details: [API.md](API.md#commute-times).
- **Exchange rates:** a currency widget, or a card of the *Data* group, with 1 to 6 currency pairs and a 7 day, 30 day
  or 1 year chart. Details: [API.md](API.md#exchange-rates).
