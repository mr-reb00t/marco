<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/logo-lockup-dark.svg">
  <img src="docs/logo-lockup-light.svg" width="240" alt="marco. Two arches, one with the sun and one with the moon, next to the word marco">
</picture>

**The family wall calendar you host yourself.**<br>
Calendars, weather, photos, kids' routines and Home Assistant on any TV, tablet or Raspberry Pi screen.

[![Latest release](https://img.shields.io/github/v/release/mr-reb00t/marco?label=release&color=ff5a4e)](https://github.com/mr-reb00t/marco/releases/latest)
[![Docker image: amd64, arm64, arm/v7](https://img.shields.io/badge/docker-amd64%20%C2%B7%20arm64%20%C2%B7%20armv7-2496ED?logo=docker&logoColor=white)](https://github.com/mr-reb00t/marco/pkgs/container/marco)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

**English** · [Español](README.es.md)

<a href="https://github.com/mr-reb00t/marco/releases/download/media/marco-demo.mp4"><img src="docs/media/hero.webp" width="100%" alt="Marco on a living room screen: the Modern calendar with clock, weather and month view; a Home Assistant alert says the washing machine is done, then a Home Assistant screen, a card dragged into the screen builder and live data cards"></a>

[▶ Watch the video (1:40)](https://github.com/mr-reb00t/marco/releases/download/media/marco-demo.mp4) · [Try the live demo](https://marcohome.app/#demo) · [Website](https://marcohome.app)

</div>

You set it up from your phone and the screen just shows it. No account, no subscription, and your data stays at home.

## Install

**Raspberry Pi OS, Debian or Ubuntu** (it asks before changing anything)

```bash
curl -fsSL https://marcohome.app/install | bash
```

**Docker**

```bash
mkdir marco && cd marco
curl -fsSLO https://raw.githubusercontent.com/mr-reb00t/marco/main/docker-compose.yml
docker compose up -d
docker compose logs marco | grep setup   # your one-time setup link
```

**Proxmox VE** (in the host's shell; it creates a small LXC container)

```bash
bash -c "$(curl -fsSL https://marcohome.app/proxmox)"
```

**Raspberry Pi with its own screen** (server and full-screen kiosk on the same Pi, then reboot)

```bash
curl -fsSL https://marcohome.app/install | bash -s -- --mode all
```

Open the setup link you get at the end: it asks for a password, your city and your calendars, and gives you the link for
your screen.

**Update:** *Update now* in the admin or `marco update`. With Docker, `docker compose pull && docker compose up -d`.

[All install options](docs/INSTALL.md) · [Read the script first](docs/INSTALL.md#read-it-before-you-run-it) ·
[A Pi that only shows the screen](docs/INSTALL.md#b-server-elsewhere-the-pi-only-shows-it-kiosk-only) ·
[Troubleshooting](docs/INSTALL.md#troubleshooting)

**Coming from 0.70?** Download a copy of your settings before you update: [From 0.70 to 1.0](docs/INSTALL.md#from-070-to-10).

**No server?** [Marco Cloud](https://app.marcohome.app/signup) (beta) is the same app hosted for you, free for families, with
data kept in the EU. It has no Home Assistant, and you can move to your own server at any time.

## What it looks like

<table>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/display-custom-family.webp" alt="A Custom screen for the family: each child's routine with stars, rewards, countdowns, the week's meals, chores and birthdays"><br><b>Family:</b> routines, stars, rewards and meals</td>
    <td width="50%" valign="top"><img src="docs/screenshots/display-custom-home.webp" alt="A Custom screen with Home Assistant by room: lights, thermostat, blind, camera, door, music, an energy chart and sensors"><br><b>Home Assistant:</b> lights, climate, cameras, energy</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><img src="docs/screenshots/display-photoframe.webp" alt="Photo frame layout: a photo fills the screen, with the time, the weather and the next event in a corner"><br><b>Photo frame:</b> your photos, with the day in a corner</td>
    <td width="50%" valign="top"><img src="docs/screenshots/admin-builder-drag.webp" alt="The screen editor: cards dragged onto a grid over a mountain photo, with the list of cards and the page settings"><br><b>Your own screen:</b> drag cards onto a grid</td>
  </tr>
</table>

[More screenshots in the guide](docs/GUIDE.md)

## What it does

| | |
|---|---|
| **Calendars** | Google, Outlook / Microsoft 365, iCloud, CalDAV, Home Assistant and any iCal link. Birthdays with ages, countdowns, vacation rentals. Marco can write to the calendars you choose. |
| **Lists** | To-dos and shopping by aisle, on the wall and on each phone. Also Todoist, Google Tasks, Microsoft To Do and Home Assistant lists. |
| **Screens** | 16 ready layouts (month, week, agenda, planner, photo frame, a simple one for older people...) or your own, landscape or portrait. High contrast and easier reading. Several screens from one server. |
| **Touch** | Add and move events, change the meals, kitchen timers and a quick menu, with a PIN for what you choose. |
| **Family** | Routines and chores that earn stars, rewards, pocket money, weekly meals (yours or from Mealie), shifts, the school timetable, the bins, and a page on each phone. |
| **Home** | Home Assistant cards and controls, an integration and an app for it, MQTT, live cameras, doorbell and motion alerts on the whole screen or in a corner, messages with a chime. |
| **At a glance** | Weather with official warnings, air and pollen, news, Spotify, commute times, electricity prices, sports, stocks and crypto. |
| **Photos** | Your gallery, a folder or NAS, Immich albums or stock photos, cropped around faces. Live Photos and videos too, also behind the calendar. |
| **Private** | Every screen needs its private link or pairing. Private mode for guests, night mode, a change history and automatic backups. |

It runs on a Raspberry Pi 4 or 5 (a Pi 3 in a lighter mode) and speaks English, Spanish, Portuguese, Dutch, Danish, Polish,
German, Catalan, French and Italian.

**Little tested on real devices so far:** the Android app, Marco as a Home Assistant app, writing to Google, Outlook and CalDAV
calendars, e-ink panels and photos from a NAS. They have automatic tests, but
[here is what each one was tried on](docs/GUIDE.md#what-has-had-little-testing). If you use one, tell us how it goes.

## Documentation

[Guide](docs/GUIDE.md) · [Integrations](docs/INTEGRATIONS.md) · [Install](docs/INSTALL.md) ·
[Configuration](docs/CONFIGURATION.md) · [API and webhooks](docs/API.md) · [Architecture](docs/ARCHITECTURE.md) ·
[Changelog](CHANGELOG.md) · [Security](SECURITY.md) · [Accessibility](ACCESSIBILITY.md)

## Contributing and support

Bug reports, ideas, translations and pull requests are welcome: [open an issue](https://github.com/mr-reb00t/marco/issues) or
read [CONTRIBUTING.md](CONTRIBUTING.md) to run it from source. For questions, or to show your screen, there are the
[discussions](https://github.com/mr-reb00t/marco/discussions).

Marco has no paid features. If you want to chip in, you can [sponsor it on GitHub](https://github.com/sponsors/mr-reb00t): it
goes towards the AI tokens used to develop Marco and the Cloudflare Worker that runs Marco Cloud.

## License

[MIT](LICENSE) © 2026 Marco contributors. Weather data by [Open-Meteo](https://open-meteo.com/) and
[MET Norway](https://api.met.no/) (CC BY 4.0). Third-party components and credits: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
