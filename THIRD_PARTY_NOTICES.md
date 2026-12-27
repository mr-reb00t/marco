# Third-party notices

Marco itself is released under the [MIT License](LICENSE). It depends on open-source packages that keep
their own licenses. Most are MIT, ISC, BSD or Apache-2.0; the ones below deserve a specific note.

## Shipped in the built web UI (`dist/`)

| Package | License | Notes |
|---|---|---|
| [heic-to](https://github.com/hoppergee/heic-to) | **LGPL-3.0** | Converts iPhone HEIC/HEIF photos to JPEG in the admin's browser. It bundles [libheif](https://github.com/strukturag/libheif) and [libde265](https://github.com/strukturag/libde265) (both LGPL-3.0) compiled to WebAssembly. It is used **unmodified** and built into a **separate, lazily loaded chunk** (`dist/assets/heic-to-*.js`) that is only downloaded when a HEIC photo is selected, so it can be replaced with any compatible version (update `package.json` and rebuild). Its source code is available from the links above. |
| [@fontsource-variable/inter](https://fontsource.org/fonts/inter), [@fontsource-variable/outfit](https://fontsource.org/fonts/outfit) | SIL Open Font License 1.1 | Inter and Outfit typefaces, self-hosted so displays render correctly without Internet access. |
| [@fontsource-variable/atkinson-hyperlegible-next](https://fontsource.org/fonts/atkinson-hyperlegible-next) | SIL Open Font License 1.1 | Atkinson Hyperlegible Next, the typeface of *Easier reading* and the *Simple day* layout (Copyright 2020-2024 The Atkinson Hyperlegible Next Project Authors). |
| [Noto Color Emoji](https://github.com/googlefonts/noto-emoji) | SIL Open Font License 1.1 | A subset with the emoji the admin offers (`web/shared/fonts/marco-emoji.woff2`, built by `scripts/build-emoji-font.mjs`; license in `web/shared/fonts/OFL.txt`), so the admin and the screens show the same emoji without loading fonts from other sites. Self-hosted displays may also load the full font from Google Fonts as before, when the device has no emoji font installed. |
| [three.js](https://threejs.org/) | MIT | WebGL photo transitions and ambient effects. |
| [Preact](https://preactjs.com/) | MIT | Admin panel UI. |

## Shipped with the server

| Font | License | Notes |
|---|---|---|
| [Inter](https://github.com/rsms/inter), [Noto Emoji](https://github.com/googlefonts/noto-emoji) (one colour) | SIL Open Font License 1.1 | Outlines of their characters in `server/eink/font.json`, built by `scripts/build-eink-font.py`, for the e-ink image. |

## Server runtime dependencies

| Package | License |
|---|---|
| [express](https://expressjs.com/), [cookie-session](https://github.com/expressjs/cookie-session), [multer](https://github.com/expressjs/multer), [fast-xml-parser](https://github.com/NaturalIntelligence/fast-xml-parser) | MIT |
| [node-ical](https://github.com/jens-maus/node-ical) | Apache-2.0 |
| [rrule](https://github.com/jkbrzt/rrule) | BSD-3-Clause |
| [dotenv](https://github.com/motdotla/dotenv) | BSD-2-Clause |
| [sharp](https://sharp.pixelplumbing.com/) (optional: photos cut to size, their light and colour), with its prebuilt [libvips](https://www.libvips.org/) | Apache-2.0; libvips LGPL-3.0-or-later |

## Build-time only (not shipped)

Vite, TypeScript (Apache-2.0), lightningcss (MPL-2.0, used unmodified by the build tool), caniuse-lite (CC-BY-4.0)
and their dependencies are only used to build the web UI and are not part of the running application.

## Services (not bundled)

Weather data by the source chosen in *Weather*: [Open-Meteo](https://open-meteo.com/) (CC BY 4.0),
[MET Norway](https://api.met.no/) (CC BY 4.0 and NLOD) or [Pirate Weather](https://pirateweather.net/) (the user's own
key, under its terms). The display credits the source next to the weather and the admin links to it and its licence.
Air quality and pollen: [Open-Meteo](https://open-meteo.com/en/docs/air-quality-api) (CC BY 4.0), from the CAMS ENSEMBLE
data provider (Copernicus Atmosphere Monitoring Service). Pollen classes after MeteoSwiss (2024).

Weather warnings, when they are turned on:

- Portugal: [IPMA](https://www.ipma.pt/), Instituto Português do Mar e da Atmosfera. Free for personal and non-profit
  use, naming the source.
- The rest of Europe: EUMETNET - [MeteoAlarm](https://www.meteoalarm.org/) and the national services that issue each
  warning (CC BY 4.0, plus its terms of use). Time delays between this product and the www.meteoalarm.org website are
  possible. For the most up-to-date awareness information as published by the participating National Meteorological and
  Hydrological Services, please refer to www.meteoalarm.org.
- United States: [National Weather Service](https://www.weather.gov/) (public domain). It does not endorse Marco.

`server/core/warningAreas.js` holds simplified outlines of MeteoAlarm's warning areas (EUMETNET - MeteoAlarm, CC BY 4.0,
simplified) and of some countries from [Natural Earth](https://www.naturalearthdata.com/) (public domain).

Stock photos by [Lorem Picsum](https://picsum.photos/) (photos from Unsplash under the Unsplash license).

To list every installed package with its license: `npx license-checker --summary`.
