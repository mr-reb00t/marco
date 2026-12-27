# Marco

## Install and set up

1. Install the app and start it. Turn on **Start on boot**, **Watchdog** and **Show in sidebar**.
2. Open **Marco** in the sidebar. The first time a short wizard asks for the language, the place and your calendars.
   The password is optional: inside Home Assistant you get in without one.
3. Put it on a screen: in Marco, **Screens** shows a private link and a QR code for each screen. Open that link on the TV
   or tablet. It looks like `http://192.168.1.50:3000/d/...`: the screens use the app's own port, not Home Assistant's.

Marco is connected to your Home Assistant from the start. In Marco:

- **Calendars > Home Assistant** adds any `calendar.*` entity.
- **To-dos and lists > Home Assistant lists** adds any `todo.*` entity. Tasks can be ticked on a touch screen when you allow it.
- **Screens > Editor** (the *Custom* layout) puts entities, charts, cameras and controls on a screen.

## Marco's screens in Home Assistant

The **Marco integration** adds each screen as a device: whether it is connected, what it shows, night mode, privacy mode,
buttons to reload and identify it, and messages from your automations. It is a separate install, from HACS or by hand:
see [Marco inside Home Assistant](https://github.com/mr-reb00t/marco/blob/main/docs/INTEGRATIONS.md#marco-inside-home-assistant).
Once it is there, Home Assistant finds this app on its own and asks for one confirmation.

## Options

Everything has a default and nothing is needed at home. The settings of Marco itself are in Marco.

| Option | What it is for |
| --- | --- |
| `public_url` | Marco's https address when you publish it under your own domain, for example `https://marco.example.com` |
| `allowed_hosts` | More host names Marco answers to. Local names and addresses always work |
| `trust_proxy` | The address your reverse proxy connects from. For a proxy that is also a Home Assistant app: `172.30.33.0/24` |
| `google_client_id`, `google_client_secret` | Your own Google Cloud project, to link Google accounts in Marco |
| `microsoft_client_id`, `microsoft_client_secret` | Your own Entra app, to link Microsoft accounts in Marco |

If your Google or Outlook calendars are already in Home Assistant you do not need the last four: add them from there.

**Network:** the port on the right is the one your screens open. Change it if 3000 is taken. The links in Marco follow it;
screens that were already set up need the new link.

## Who can open it

- In the sidebar: administrators of Home Assistant only. Other users are refused, also with a direct link.
- On the app's port: screens with their private link, and the admin with Marco's password. Until you set one (Marco >
  Security) the admin does not open there at all.

If you turned on two-step sign-in for the app's port and lost the phone, turn it off in the sidebar: Marco > **System** >
**Security**. It asks for no code there.

Marco uses the Supervisor's connection to Home Assistant, which allows everything an administrator can do. It reads the
entities, calendars and lists you pick, calls the services of the controls you put on a screen, and checks who is an
administrator. It keeps no Home Assistant token.

## Backups

Marco's data is in the app's own folder and goes into Home Assistant's backups: settings, passwords and links included.
Marco also makes its own copies of its settings (**Backups**), and can bring in an export of another Marco.

## Limits

- Google, Microsoft and Spotify accounts are linked at Marco's own address (they do not open inside Home Assistant), so
  they need a password set in Marco.
- The live picture of a Home Assistant camera is two pictures a second here. Cameras with WebRTC play as video.
- 64-bit systems only (`aarch64`, `amd64`), like Home Assistant itself.

## Help

Questions and bugs: [github.com/mr-reb00t/marco/issues](https://github.com/mr-reb00t/marco/issues). Include the version
and the app's log. Marco is under the MIT license.
