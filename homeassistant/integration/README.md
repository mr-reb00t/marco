# Marco for Home Assistant

Makes each screen of [Marco](https://github.com/mr-reb00t/marco), the family wall calendar, a device of Home Assistant:

- **Connected**: whether a display has the screen open.
- **Shows**: what the screen shows, its own content or any other screen.
- **Night mode** and **Privacy mode**.
- **Reload** and **Identify** buttons.
- **Message**: a notify entity per screen and one for all of them. The action `marco.announce` adds an icon, a level, a
  time on screen and a sound.
- **Calendars with a problem**: how many calendars Marco cannot read, and which.

It needs Home Assistant 2026.8 or later and Marco 0.71 or later, on your own server.

## Install

With [HACS](https://hacs.xyz): *menu → Custom repositories*, add this repository as an *Integration*, download **Marco** and
restart Home Assistant. By hand: copy `custom_components/marco` into the `custom_components` folder next to
`configuration.yaml` and restart.

## Connect

If Marco runs as an app of the same Home Assistant, it is under *Settings → Devices & services* as discovered: press
*Add*. Otherwise press *Add integration → Marco* and give it:

- Marco's address, for example `http://192.168.1.50:3000`.
- A token from Marco: *API & webhooks → New token*, with *Home Assistant* ticked.

The token can show messages, switch the two modes, reload and identify screens, read their state and change what they
show. It cannot read your calendars or change Marco's settings.

More, with examples: [Marco inside Home Assistant](https://github.com/mr-reb00t/marco/blob/main/docs/INTEGRATIONS.md#marco-inside-home-assistant).

## Development

This folder is a complete HACS repository, kept in Marco's own. Its tests need Python 3.14:

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements_test.txt
.venv/bin/python -m pytest
docker run --rm -v "$PWD":/github/workspace ghcr.io/home-assistant/hassfest
```

MIT license.
