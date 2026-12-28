# Installing and running Marco

Everything about installing Marco on your own hardware, keeping it up to date and running it as a Raspberry Pi
kiosk. For the settings in `.env` see [CONFIGURATION.md](CONFIGURATION.md); for using the app see
[GUIDE.md](GUIDE.md).

| | |
|---|---|
| **Install** | [Ways to install](#ways-to-install) · [One-line installer](#one-line-installer) · [Docker](#docker) · [Home Assistant app](#home-assistant-app) · [Proxmox](#proxmox-lxc-container) · [By hand](#manual-install-nodejs) · [Just try it](#try-it-in-one-minute) |
| **Set up** | [Setup wizard](#first-steps-the-setup-wizard) · [Raspberry Pi kiosk](#raspberry-pi-kiosk) · [Remote access with HTTPS](#remote-access-with-https) |
| **Look after it** | [Updates](#updates) · [From 0.70 to 1.0](#from-070-to-10) · [The `marco` command](#the-marco-command) · [Troubleshooting](#troubleshooting) |

## Ways to install

| Way | Good for |
|---|---|
| [One-line installer](#one-line-installer) | A Raspberry Pi, home server or any Debian / Ubuntu machine. Prebuilt release, systemd service, kiosk and the `marco` command |
| [Docker](#docker) | A NAS or a machine that already runs containers |
| [Home Assistant app](#home-assistant-app) | You run Home Assistant OS or Supervised: Marco in its sidebar, no token to create |
| [Proxmox LXC](#proxmox-lxc-container) | A Proxmox host: one command on the host creates a small Debian container with Marco |
| [Manual install](#manual-install-nodejs) | macOS, Windows, other Linux systems, or if you want to see every step |
| [Try it](#try-it-in-one-minute) | A throw-away demo with a fictional family, nothing to set up |

If you would rather not run a server at all, [Marco Cloud](https://app.marcohome.app/signup) hosts the same app.

## One-line installer

```bash
curl -fsSL https://marcohome.app/install | bash
```

If `marcohome.app` does not answer, use the same script straight from GitHub:

```bash
curl -fsSL https://raw.githubusercontent.com/mr-reb00t/marco/main/install.sh | bash
```

Run it as your normal user (it asks for `sudo` when it needs it). It works on Debian 12/13, Raspberry Pi OS
(Bookworm or Trixie) and Ubuntu 22.04 or newer, on x86_64, arm64 and armv7. It asks what this device should do:

```
What should this device do?
  1) Server only: other screens and browsers connect to it
  2) All in one: the server and the screen on this device
  3) Screen only (kiosk): show a Marco server that runs on another machine
```

Then it shows what it found (system, Raspberry Pi model, desktop, read-only overlay, existing install) and asks before
changing anything. It:

- installs Node.js 22 when Node is missing, older than 20 or not for the user that runs the server, as one under `/root` (the
  official build, checked against `SHASUMS256.txt`, in `/usr/local/lib/nodejs`; a `node` you already have is never replaced);
- downloads the latest release (`marco-<version>.tar.gz`) and checks its SHA-256 before unpacking it;
- creates `.env` (mode 600, or `root:<group>` 640 in `/opt/marco`) with a random `SESSION_SECRET`, installs the `marco` systemd service and starts it;
- for the screen: installs Chromium, adds the kiosk to the desktop autostart, turns off screen blanking and hides the
  cursor;
- installs the [`marco` command](#the-marco-command);
- ends with the admin address and a QR code to scan with your phone, which opens the
  [setup wizard](#first-steps-the-setup-wizard).

Running it again updates the install and keeps the mode you chose. It never touches your data.

### Read it before you run it

Piping a script from the Internet into `bash` means trusting it. To read it first, download it, check it and run the
file instead. Each GitHub release has `install.sh` and its checksum next to the release package:

```bash
curl -fsSLO https://github.com/mr-reb00t/marco/releases/latest/download/install.sh
curl -fsSLO https://github.com/mr-reb00t/marco/releases/latest/download/install.sh.sha256
sha256sum -c install.sh.sha256      # must print: install.sh: OK
less install.sh                     # read it
bash install.sh --dry-run           # shows every command and file it would write, changes nothing
bash install.sh
```

`--dry-run` works with the one-liner too: `curl -fsSL https://marcohome.app/install | bash -s -- --dry-run`.

### Installer options

Pass options after `bash -s --`, for example
`curl -fsSL https://marcohome.app/install | bash -s -- --mode server --port 8080 --yes`.

| Option | Meaning |
|---|---|
| `--mode all\|server\|kiosk` | What to install (asked when omitted and a terminal is available) |
| `--url <link>` | The screen's private link for the kiosk (*This screen → Settings → Private link* in the admin) |
| `--port <n>` | Server port (default `3000`) |
| `--dir <path>` | Install folder (default `~/marco`, or `/opt/marco` when run as root) |
| `--user <name>` | User that runs the server and the desktop session (default: you, or `$SUDO_USER`) |
| `--version <x.y.z>` | Install this version instead of the latest release |
| `--yes`, `-y` | Do not ask, use the defaults |
| `--dry-run` | Print every action and change nothing |
| `--update` | Update an existing install (the same as running the installer again) |
| `--force` | Reinstall the same version, or install an older one |
| `--uninstall [--purge]` | Remove Marco; `--purge` also deletes the data folder (config, photos, backups) |
| `--skip-apt` | Do not install system packages |
| `--power-button`, `--no-power-button` | Let the *Shut down* card on a screen of this device power it off, or not (an all-in-one install asks; off by default). Later: `sudo marco power on\|off` |
| `-h`, `--help` | Show the help |

Run as root without `--user`, the server runs as `$SUDO_USER`; failing that, as the desktop auto-login user (modes
with a screen) or as a new `marco` system user (server only).

### Where things go

```
~/marco/                  (or /opt/marco)
├── current -> releases/1.0.0   the running version, switched in one step on update
├── releases/                   the current version and the previous one (for rollback)
├── data/                       config, secrets, photos, backups (kept on update and uninstall)
└── .env                        port and other settings, see .env.example
/etc/marco.conf                 what was installed and where (read by the marco command)
/usr/local/bin/marco            the marco command
/etc/systemd/system/marco-update.path, marco-update.service   the admin's Update button (see Updates below)
/etc/systemd/system/marco-power.path, marco-power.service     only with --power-button: the Shut down card
/run/marco/                     where the Exit kiosk and Shut down cards leave their requests (emptied at every boot)
~/.config/marco/kiosk.env       kiosk settings (screen and all-in-one modes)
```

In `/opt/marco` all of it belongs to root except `data/`, which is the service user's: edit the settings with
`sudo nano /opt/marco/.env`. In a home folder it is all yours. [SECURITY.md](../SECURITY.md#installer-and-updates) says why.

## The `marco` command

| Command | What it does |
|---|---|
| `marco status` | Service state, version and address |
| `marco logs [-f]` | Server log (`-f` follows it); on a kiosk-only device, the kiosk log |
| `marco restart` | Restart the server |
| `marco update [--force]` | Install the latest release: checksum verified, switched in one step and rolled back if the new version does not start. It stops if GitHub cannot be reached and never installs an older version; `--force` reinstalls the same version or allows an older one |
| `marco url` | Admin address and the private link of every screen, with QR codes |
| `marco version` | Installed version and the latest release |
| `marco power on\|off\|status` | Whether the *Shut down* card on a screen of this device may power it off (see [Exit kiosk and Shut down](#exit-kiosk-and-shut-down)) |
| `marco disable-2fa` | Turn off the two-step sign-in of the admin, when the phone and the recovery codes are lost. Restarts the server |
| `marco kiosk [start\|stop]` | Open the kiosk again in the desktop session, after *Exit kiosk* or when it was closed; `stop` closes it. Works from a terminal on the Pi or over SSH while the desktop is logged in |
| `marco uninstall [--purge]` | Remove Marco; your data is kept unless you add `--purge`. It asks first (the default answer is no); without a terminal it needs `--yes` |

## Updates

Once a day the server asks GitHub which release is the latest. When there is a newer one, the admin shows a banner,
*Marco 1.0.1 is available*, with the release notes. How you update depends on how Marco was installed:

| Install | How to update |
|---|---|
| One-line installer | **Update now** in the admin (or `marco update` on the server). The new version is downloaded, its checksum checked, switched in one step and rolled back if it does not start. The admin follows the progress and reloads itself, and the screens reload on their own |
| Docker | `docker compose pull && docker compose up -d` in the folder with `docker-compose.yml` (the admin shows it) |
| Git checkout | `marco update` when it was set up with `deploy/install.sh`, otherwise `git pull && npm ci && npm run build` and a restart |

### Before you update, and going back to an older version

Download a copy first: *System → Backups → Export*, with *Include secrets* on, and keep the file somewhere safe. You only need
it to go back: an older version does not know what a newer one added.

To go back to 0.70:

1. Install it over the new one. With the one-line installer,
   `curl -fsSL https://marcohome.app/install | bash -s -- --version 0.70.0 --force`. With Docker, put `MARCO_VERSION=0.70.0` in the
   `.env` next to `docker-compose.yml` and run `docker compose up -d`. Turn automatic updates off, or it will come forward again.
2. Import the copy you downloaded in *System → Backups → Import*.

Without that copy, 0.70 or earlier starts with the settings of the newer version, and then:

- it cannot save anything while there is a CalDAV or Home Assistant calendar, until you delete those calendars
- its first save drops what it does not know: bins, shifts, weather warnings and reminders, photo folders, MQTT and your
  extra lists, whose items end up together in one. Your own tasks are cut to 100

The settings of the newer version are not lost either: that first save leaves them in `data/backups`, and the newer version can
restore them from *System → Backups* once you update again.

### From 0.70 to 1.0

1. **Make the copy** described above, before anything else. On Docker or Proxmox, a copy of the volume or the container also does.
2. **Update** as always (the table above). Nothing has to be converted by hand: screens, private links, paired devices, calendars,
   accounts, photos, family and lists are as they were, and the icon rules get the new French and Italian words once.
3. **Tick what stays closed until you say so:**

   | Who | What they can do after the update | What to tick |
   |---|---|---|
   | A person with *Add to-dos* on their phone | The same as before: add to the household's list, without seeing it | *See and change the lists*, in *Family → Access → Family access*, to see, tick and edit every list |
   | An API token with *All*, or one from before tokens had permissions | What it could do in 0.70, and the kitchen timers | The lists, the state of the screens, changing what a screen shows and the assistants, each on its own, in *Connections → API & webhooks* |
   | The Marco integration of Home Assistant | It needs a token of its own: *All* is not enough | *New token*, with *Home Assistant* on |

4. **Look around.** The menu has fewer entries and the old pages are tabs of them ([The admin](GUIDE.md#the-admin)); addresses you
   had saved still open. The doorbell and the motion alerts are now in *Alerts → Doorbell and motion*, and Todoist and the other
   lists in *To-dos and lists*. Almost everything new is off until you turn it on: touch actions, warnings, reminders, writing to your
   calendars, Live Photos, MQTT.

In `/opt/marco`, Marco restarts once more a few minutes after this update: it installs the same version again, so that the
program belongs to root from now on (the installer of 0.70 left it to the service user). It does not do this by itself when the
update checks are off, when there is already a newer version, or after three days without an answer: then run
`sudo marco update` once, which always puts it right. The settings and the data stay as they are, and the version before is not
kept, so to go back use the steps above.

A Raspberry Pi kiosk picks up the new version by itself. If you change the address of Immich later, Marco asks for its key again.

### Automatic updates

Automatic updates are off by default. Turn them on in *System → Status → Updates* (installs made with the one-line
installer) and choose the hours, by default between 03:00 and 05:00 in the time zone of *This screen → Date & time*. A version that
fails to start is rolled back and not tried again; the next release is.

### How the Update button works

The server runs as a normal user and cannot update itself. It writes `data/update/request`; a systemd path unit
installed by the installer (`marco-update.path`) sees it and starts `marco-update.service`, which runs
`marco update --requested` as root, the same as `sudo marco update`. Nothing in the request is used except that it
exists, so all the server can ask for is "the latest release". Progress and the installer's output go to
`data/update/` for the admin. If the admin asks for it, run
`sudo marco update` once on the server: it adds those units.

Privacy: the check is one `GET` to `api.github.com` a day, with no identifier or version in it (an unchanged answer is
not even downloaded again). Turn it off in *System → Status → Updates*, or for good with `MARCO_UPDATE_CHECK=0` in `.env`.

## Docker

```bash
mkdir marco && cd marco
curl -fsSLO https://raw.githubusercontent.com/mr-reb00t/marco/main/docker-compose.yml
docker compose up -d        # downloads the image and starts it on port 3000
docker compose logs marco | grep setup   # the one-time setup URL
```

Then open that setup URL (replace `localhost` with the server's address if you are on another device) and follow
the [setup wizard](#first-steps-the-setup-wizard). There is **no default password**: the wizard creates it. In Docker
the wizard **always** asks for this one-time code (the image sets `SETUP_REQUIRE_TOKEN=1`), because inside a container
every client can look like a LAN client. Data lives in the `marco-data` volume (`/data` in the container).
The image runs as a non-root user and has a health check on `/api/health`. Without Compose:
`docker run -d --name marco --restart unless-stopped -p 3000:3000 -v marco-data:/data ghcr.io/mr-reb00t/marco`.
To update: `docker compose pull && docker compose up -d`.

Every release publishes `ghcr.io/mr-reb00t/marco` for amd64, arm64 (a Raspberry Pi with a 64-bit system) and arm/v7.
`latest` is the newest release, `1.0` the newest 1.0.x and `1.0.0` exactly that one. To stay on a version, put
`MARCO_VERSION=1.0.0` in the `.env` next to `docker-compose.yml`. To run your own changes, clone the repository, run
`docker build -t marco .` in it and set `image: marco` and `pull_policy: never` in `docker-compose.yml`.

**From 0.68 or older**, where Compose built the image from a clone: run `git pull && docker compose up -d` once. The data
stays in the same `marco-data` volume, as long as the folder keeps its name (Compose puts it in front of the volume's).

> **Exposed or remote installs** (a VPS, a port forward, a reverse proxy): put `SETUP_TOKEN=<long random value>` in
> the `.env` next to `docker-compose.yml` (e.g. `echo "SETUP_TOKEN=$(openssl rand -hex 16)" >> .env`) *before* the
> first start. The wizard then refuses to run without it, so nobody else can claim your fresh install; open
> `http://<server-address>:3000/admin/?setup=<token>`. Headless installs that cannot use a browser can set `ADMIN_PASSWORD`
> instead (the wizard is skipped and the panel offers to change it later).
>
> **Docker behind a reverse proxy** (Caddy, nginx, cloudflared, on the same host or not): the proxy reaches the
> container through the Docker bridge, so set `TRUST_PROXY=172.16.0.0/12` (or the proxy's address) in that `.env`.
> Otherwise the server cannot see the real client address: proxied visitors are treated as remote and the session
> cookie is not marked `Secure`. **Compose only passes the variables listed in `docker-compose.yml`** to the
> container (`SETUP_TOKEN`, `SETUP_REQUIRE_TOKEN`, `ADMIN_PASSWORD`, `PUBLIC_URL`, `ALLOWED_HOSTS`, `TRUST_PROXY`,
> `COOKIE_SECURE`, `SESSION_SECRET`, `LAN_ADDRESS`, `MARCO_LIVE`, `MARCO_OFFLINE`, `MARCO_PHOTO_ROOTS`,
> `MARCO_FOLDER_CACHE_MB` and the Google keys). For any other, such as the Microsoft ones, add its line there.

## Home Assistant app

For Home Assistant OS and Supervised installs (apps were called add-ons before 2026), on 64-bit systems. In Home Assistant:

1. *Settings → Apps → Install app → menu → Repositories*, and add `https://github.com/mr-reb00t/marco`.
2. Install **Marco**, turn on *Start on boot* and *Show in sidebar*, and start it.
3. Open **Marco** in the sidebar and follow the short wizard. The password is optional: from Home Assistant you get in
   without one, as an administrator.
4. Open each screen's private link (*Screens → Screens*) on its TV or tablet. The links use the app's own port, 3000 unless you
   change it under *Network*.

Marco is connected to that Home Assistant from the start, and its calendars, lists and entities can be picked straight
away. The options (your own domain, Google and Microsoft apps) and the limits are in the app's *Documentation* tab
([DOCS.md](../homeassistant/app/marco/DOCS.md)). Updates come through Home Assistant, not through the admin's *Update
now*. To move an existing Marco there, make an export with secrets in *System → Backups* and import it in the new one.

This app has been tried with a simulated Supervisor, not yet on many real installs. If something fails, its *Log* tab and an
[issue](https://github.com/mr-reb00t/marco/issues) help.

To try a change before it is released, `npm run build && scripts/ha-app-local.sh /tmp/marco` makes a folder to copy to
`/addons`, which Home Assistant offers under *Local apps*.

## Proxmox LXC container

On Proxmox VE, Marco runs well in a small Debian container. There is no special image: a Debian 12 (or 13)
container runs the [one-line installer](#one-line-installer). One command on the host does it all for you, or you
can create the container yourself. You get the same install as on any Debian
machine: a systemd service, the `marco` command and the admin's **Update now** button. The screens are other devices
(a TV, a tablet, a Raspberry Pi kiosk) that open the container's address.

### Quick: one line on the Proxmox host

Open the host's shell (in the web interface: select the node, then **Shell**) and run, as root:

```bash
bash -c "$(curl -fsSL https://marcohome.app/proxmox)"
```

`marcohome.app/proxmox` sends you to the script of the latest release, the same as
`https://github.com/mr-reb00t/marco/releases/latest/download/proxmox-lxc.sh`.

The script ([deploy/proxmox-lxc.sh](../deploy/proxmox-lxc.sh)) does the steps of
[the same with `pct`](#the-same-with-pct-on-the-proxmox-host) below:

1. Checks that it runs as root on a Proxmox VE host and picks the defaults: the next free container ID, the
   `local-lvm` storage for the disk and `local` for the template (or the first active storage of each kind).
2. In a terminal, when the host has more than one storage for container disks (or for templates), it lists them
   with their free space and asks which one to use. It also asks whether to set a root password for the container
   (without one you open it with `pct enter <id>` from the host). Then it shows the settings, and you can change any
   of them before anything happens. With `--yes`, or without a terminal, it goes ahead with the defaults and the
   environment variables below.
3. Downloads the newest `debian-13-standard` template (`debian-12-standard` when there is no 13) if the storage
   does not have it yet.
4. Downloads the Marco installer of the same release and checks it against its `.sha256`. Nothing is created when
   the check fails.
5. Creates an unprivileged container with nesting on, 1 core, 1 GB of memory, 512 MB of swap, an 8 GB disk,
   `vmbr0` with DHCP, the host's time zone and *Start at boot* on, then starts it.
6. Waits for the network, installs `curl` and `ca-certificates` in it and runs the installer there with
   `--mode server --yes`.
7. Prints the admin address (`http://<container address>:3000/admin/`) and the commands for later.

If a step fails after the container exists, the script stops, leaves the container as it is and prints how to look
inside (`pct enter <ctid>`) and how to remove it (`pct stop <ctid>; pct destroy <ctid>`). It never removes it.
`--dry-run` prints the commands that would change something and runs none of them (it also works on a machine
without Proxmox, with example values). It sends nothing anywhere: the only downloads are the template, the installer
and, inside the container, the Debian packages and what the installer needs (Node.js and the Marco release).

Settings, all optional, as environment variables in front of the command (`CT_MEMORY=2048 bash -c "$(curl ...)"`):

| Variable | Default | |
|---|---|---|
| `CTID` | next free ID | Container ID |
| `CT_HOSTNAME` | `marco` | Hostname |
| `CT_CORES`, `CT_MEMORY`, `CT_SWAP` | `1`, `1024`, `512` | Cores, memory and swap in MB |
| `CT_DISK` | `8` | Disk in GB |
| `CT_STORAGE` | `local-lvm` | Storage for the disk |
| `TEMPLATE_STORAGE` | `local` | Storage for the template |
| `CT_DEBIAN` | newest | `13` or `12` |
| `CT_BRIDGE` | `vmbr0` | Network bridge |
| `CT_IP`, `CT_GATEWAY` | `dhcp` | Or a static address: `CT_IP=192.168.1.50/24 CT_GATEWAY=192.168.1.1` |
| `CT_VLAN` | none | VLAN tag |
| `CT_UNPRIVILEGED` | `1` | `0` for a privileged container (not needed) |
| `CT_ONBOOT` | `1` | Start with the host |
| `CT_PASSWORD` | none | Root password (otherwise `pct enter <ctid>` opens a root shell) |
| `CT_SSH_KEY` | none | A public key file for root over SSH |
| `MARCO_PORT` | `3000` | Marco's port |
| `MARCO_VERSION` | this release | Another Marco version (or `--version x.y.z`) |

To read the script before running it, download `proxmox-lxc.sh` and `proxmox-lxc.sh.sha256` from the
[latest release](https://github.com/mr-reb00t/marco/releases/latest), run `sha256sum -c proxmox-lxc.sh.sha256`,
then `bash proxmox-lxc.sh` (add `--dry-run` to see the commands first).

If you prefer to do it by hand, the next two sections show the same steps in the web interface and with `pct`.

**Size.** Marco itself is small: Node.js 22 (the installer downloads it) and Marco take less than 200 MB on disk,
and the server uses about 50 to 150 MB of memory (its heap is capped at 256 MB). A good starting point:

| Setting | Value |
|---|---|
| Template | `debian-12-standard` (or `debian-13-standard`) |
| Unprivileged | yes |
| Nesting | on (`--features nesting=1`) |
| Cores | 1 |
| Memory | 512 MB, swap 512 MB (1 GB if you use many calendars and photos) |
| Disk | 8 GB; photos and videos you upload go to `/opt/marco/data`, so add what your gallery needs |
| Network | `vmbr0`, IPv4 DHCP (better a DHCP reservation or a static address: the screens keep the address) |

### Create the container in the web interface

1. **Download the template:** select the storage that holds templates (usually `local`), open **CT Templates**,
   press **Templates** and download `debian-12-standard`.
2. Press **Create CT** and fill in:
   - **General:** a hostname (`marco`), a root password, **Unprivileged container** ticked, **Nesting** ticked.
   - **Template:** the `debian-12-standard` you downloaded.
   - **Disks:** 8 GB.
   - **CPU:** 1 core. **Memory:** 512 MB, swap 512 MB.
   - **Network:** bridge `vmbr0`, IPv4 **DHCP** (or a static address), IPv6 as on your network.
   - **DNS:** use the host settings.
   - **Confirm:** tick **Start after created**.
3. In the container's **Options**, set **Start at boot** to *Yes*.
4. Open the container's **Console**, log in as root and run:

   ```bash
   apt update && apt install -y curl ca-certificates
   curl -fsSL https://marcohome.app/install | bash -s -- --mode server
   ```

### The same with `pct` on the Proxmox host

```bash
pveam update
TEMPLATE=$(pveam available --section system | awk '/debian-12-standard/ {print $2}' | tail -n1)
pveam download local "$TEMPLATE"

CTID=$(pvesh get /cluster/nextid)
pct create "$CTID" "local:vztmpl/$TEMPLATE" \
  --hostname marco --unprivileged 1 --features nesting=1 --onboot 1 \
  --cores 1 --memory 512 --swap 512 --rootfs local-lvm:8 \
  --net0 name=eth0,bridge=vmbr0,ip=dhcp
pct start "$CTID"

pct exec "$CTID" -- bash -c 'apt-get update && apt-get install -y curl ca-certificates'
pct exec "$CTID" -- bash -c 'curl -fsSL https://marcohome.app/install | bash -s -- --mode server --yes'
```

Change `local` (templates) and `local-lvm` (container disks) if your storages have other names (`pvesm status`
lists them). The container has no root password this way: `pct enter "$CTID"` opens a root shell, where
`passwd` sets one. Without a terminal (`pct exec`), the installer needs `--yes` and uses the
defaults: server only, port 3000, folder `/opt/marco`, a system user `marco`.

At the end the installer prints the admin address, for example `http://192.168.1.50:3000/admin/`. Open it on a phone
or computer on your network and follow the [setup wizard](#first-steps-the-setup-wizard). The container sits on your
network bridge, so the wizard sees your devices as local clients, as on any home server (in Docker it cannot tell).

### Updates and backups

- **Marco:** **Update now** in the admin, automatic updates in *System → Status → Updates*, or `marco update` in the
  container (`pct exec <ctid> -- marco update` from the host). Each update checks the checksum and rolls back if
  the new version does not start. See [Updates](#updates).
- **Debian:** `apt update && apt full-upgrade` in the container from time to time, or install
  `unattended-upgrades`. Node.js is not a Debian package here: the installer keeps its own copy in
  `/usr/local/lib/nodejs`.
- **Backups:** a Proxmox backup of the container (*Datacenter → Backup*, or `vzdump <ctid> --mode snapshot`)
  keeps everything: system, Marco, settings and photos. Everything of Marco's own is in `/opt/marco/data` plus
  `/opt/marco/.env`. Inside Marco, *System → Backups* exports the settings as one file and
  *Download photos (.zip)* saves the gallery (see [Backups](GUIDE.md#backups-and-activity)).

### Notes for containers

- **Nesting:** keep it on. Marco's service uses systemd's `PrivateTmp` and `ProtectSystem`, which need it in an
  unprivileged container; without it the service can fail to start with `status=226/NAMESPACE`
  (`marco logs` shows it). For a container that exists already: *Options → Features → Nesting*, then restart it.
- **No kiosk here:** a container has no screen, so use `--mode server` (it is also the default when no desktop is
  found). The *Shut down* card stays off: it would only power off the container.
- **Time zone:** Marco uses the zone you choose in *This screen → Date & time*, not the container's. Set the container's zone only
  if you want the logs in local time: `timedatectl set-timezone Europe/Madrid`.
- **Locale:** the template has no locale set, so `apt` may print `perl: warning: Setting locale failed`. It is
  harmless; `dpkg-reconfigure locales` silences it.
- **Network:** the installer downloads from `deb.debian.org`, `nodejs.org` and `github.com`. If it hangs there, check
  DNS and the route in the container (`curl -I https://github.com`). A common cause is IPv6 set to SLAAC or DHCP on a
  network without working IPv6: set IPv6 to *Static* with no address, or fix the IPv6 route.
- **Remote access:** to reach the admin from outside your home, see [Remote access with HTTPS](#remote-access-with-https).
  Put the reverse proxy in this container or in another one.

## Manual install (Node.js)

Requirements: **Node.js 20 or newer** (22 LTS recommended) on Linux, macOS or Windows.

```bash
git clone https://github.com/mr-reb00t/marco.git
cd marco
npm ci
cp .env.example .env        # optional: PORT, PUBLIC_URL, Google keys, SETUP_TOKEN
npm run build
npm start                   # http://localhost:3000/  and  http://localhost:3000/admin/
```

To update: `git pull && npm ci && npm run build`, then restart `npm start`. On a Debian-based machine,
`./deploy/install.sh` turns such a checkout into a systemd service (and a kiosk) in place; it runs the same installer
with this folder as the source, and `marco update` then does a `git pull` and a rebuild. Its options: `--no-kiosk`
(server only), `--kiosk-only --url <link>`, `--url <link>`, `--user <name>`, `--skip-apt`, `--dry-run`.

## First steps: the setup wizard

A fresh install has no admin password and no settings to speak of. The first time you open
`http://<server-ip>:3000/admin/` a **setup wizard** walks you through everything in about two minutes, and the
display (`http://<server-ip>:3000/`) shows a welcome screen with the admin address and a QR code until you are done.

| | |
|---|---|
| ![Setup wizard, step 1: welcome and language](screenshots/setup-1-welcome.webp) | ![Step 2: admin password with a strength meter](screenshots/setup-2-password.webp) |
| ![Step 3: city search, time zone, units and time format](screenshots/setup-3-location.webp) | ![Step 4: holidays by country and iCal sources with a Test button](screenshots/setup-4-calendars.webp) |
| ![Step 5: screen name, layout, accent colour, photos and ambient effect](screenshots/setup-5-look.webp) | ![Step 6: the screen's private link with copy button and QR code, summary and tips](screenshots/setup-6-done.webp) |

1. **Welcome:** pick the language (English, Español, Português, Nederlands, Dansk, Polski, Deutsch, Català, Français, Italiano).
2. **Admin password:** at least 10 characters, nothing obvious (`password123`, `1234567890`, `qwertyuiop`), typed
   twice; a strength meter helps. The display itself never needs a password.
3. **Location:** search your city (Open-Meteo, no API key); the time zone comes with it (or from your browser),
   then choose °C/°F and a 24 h or 12 h clock. No Internet from the browser? Type the coordinates, or skip the
   location and add it later (weather needs it; the time zone is saved either way).
4. **Calendars:** tick your country's public holidays (preselected from the city), paste iCal (`.ics`) addresses
   and press **Test** to check them. Google Calendar: paste the calendar's *secret address in iCal format*, or link
   the account after setup when the server has
   [a Google OAuth client](INTEGRATIONS.md#connecting-google-calendar).
5. **Look:** screen name, layout, accent colour, light/dark theme, background photos (stock now, your gallery
   later) and the ambient effect.
6. **Done:** the screen's **private link** to open on the TV or Raspberry Pi (copy button and QR code; when you ran
   the wizard on the server itself as `localhost`, it uses the server's LAN address), a summary and tips (`?lite=1`
   for slow devices, the one-line kiosk command with the private link). You are logged in and land in the panel.
   A display that was showing the welcome screen switches to a
   [pairing code](GUIDE.md#private-display-links--pairing).

<img src="screenshots/setup-mobile.webp" alt="The setup wizard on a phone" width="260" align="right">

The wizard works on a phone too, and everything it sets can be changed later in the panel.

**Who can run it.** The setup endpoints only work while no password exists (afterwards they answer `409`), only
one browser can complete them, and:

- from your **local network** the wizard just works: the client address is loopback or private, the request was not
  relayed by a reverse proxy that is missing from `TRUST_PROXY`, and (in a container) it is not the container's
  gateway address;
- from **anywhere else** it needs the one-time setup URL that the server prints at startup:
  `[setup] Open http://localhost:3000/admin/?setup=<token> to finish setup` (`marco logs | grep setup`,
  `journalctl -u marco | grep setup`, `docker compose logs marco | grep setup`, or the terminal running `npm start`).
  The log lists `localhost` with the real port plus the LAN addresses it can see; from another device use the
  server's address instead of `localhost` (and, in Docker, the published port);
- with **`SETUP_TOKEN`** set, the token is required from everywhere. This is recommended for VPSs, reverse proxies and
  anything reachable from the Internet. `SETUP_REQUIRE_TOKEN=1` (default in the Docker image) does the same with the
  generated token from the log. An install that was configured before but lost `data/secrets.json` also asks for it.

The server only answers to host names it knows (protection against DNS rebinding, where a malicious website points
its own name at your server): IP addresses, `localhost`, single-label names (`raspberrypi`), `*.local`, `*.lan`,
`*.home.arpa`, `*.internal`, the `PUBLIC_URL` host and anything in `ALLOWED_HOSTS`. Others get `421`.

Upgrading an existing install never shows the wizard: if a password is already saved, nothing changes. With
`ADMIN_PASSWORD` set and no saved password, that password is used (headless installs) and the panel suggests
changing it.

![Welcome screen on a fresh install with the admin address and a QR code](screenshots/display-welcome.webp)

<br clear="right">

## Try it in one minute

```bash
git clone https://github.com/mr-reb00t/marco.git
cd marco
npm ci
npm run demo
```

`npm run demo` builds the web UI if needed and starts a server with a **throw-away data directory** filled with a
fictional family: three screens ("Living room", "Kitchen" and "Household"), local events, shifts, a timetable, birthdays, countdowns, filters, a
vacation-rental feed and a school calendar (served locally), sample photos from picsum.photos with focal points, an API
token and some activity history. Your real `data/` folder is never touched.

- Display: the demo prints each screen's **private link** (`http://localhost:3000/d/<key>`); <http://localhost:3000/pair>
  shows a pairing code to try *Screens → Connected devices → Pair a screen*
- Admin: <http://localhost:3000/admin/>, password **`demo-calendar`**
- Options: `--port 3080`, `--lang es` (or `pt`, `nl`, `da`, `pl`, `de`, `ca`, `fr`, `it`), `--no-photos`, `--data ./demo-data --keep`

![The kitchen screen of the demo: light theme, agenda, to-do list and the weather](screenshots/display-kitchen-live.webp)

Just want to see the display? Any running instance shows a built-in sample dataset at `/?demo=1`
(add `&lang=es`, `&preset=agenda`, `&theme=light`, `&style=classic`, `&announce=success`, `&sched=1`, `&now=2026-10-09T10:42`,
`&wx=rain|snow|clear` with `&wxfx=rich` to see the weather effect, `&pair=1` for the pairing screen). All the
parameters are in [CONFIGURATION.md](CONFIGURATION.md#display-url-parameters).

**Demo video** (1:40), recorded with an earlier version: the screens are the same, the admin's menu has changed since.

[![Demo video: a Custom screen with Home Assistant cards (thermostat, lights, blind, camera and energy chart), the drag and drop editor, family, data and calendar screens](media/poster.webp)](https://github.com/mr-reb00t/marco/releases/download/media/marco-demo.mp4)

## Raspberry Pi kiosk

Made for Raspberry Pi OS **Bookworm** or **Trixie** (64-bit, with desktop) on a Pi 4 or 5; a Pi 3 works with `?lite=1`.
The kiosk is Chromium in full screen, started by the desktop session. The installer sets it up for labwc and Wayfire
(Raspberry Pi OS with desktop) and for X11 with LXDE.

![Big calendar layout on a 1280x720 Raspberry Pi screen](screenshots/display-1280x720.webp)

<img src="screenshots/mobile-private-link.webp" alt="Admin on a phone: the screen's private link and QR code" width="230" align="right">

### A. Server and screen on the same Pi (all in one)

```bash
curl -fsSL https://marcohome.app/install | bash -s -- --mode all
sudo reboot
```

After the reboot the screen shows the welcome screen with a QR code: scan it with your phone to run the
[setup wizard](#first-steps-the-setup-wizard). When you finish, the screen shows a **pairing code**: pair it from the
phone to start right away, or just reboot. On an all-in-one install the kiosk opens the **default screen's private
link by itself**. It reads the link from the local data folder each time Chromium starts, so a regenerated link is
picked up on the next restart. `--url "http://localhost:3000/?screen=kitchen"` picks another screen the same way.
Pairings alone do not survive a restart there, because the kiosk browser runs in incognito mode.

### B. Server elsewhere, the Pi only shows it (kiosk only)

Run the server on a home server, NAS or Docker host ([Ways to install](#ways-to-install)), then copy the command from
*This screen → Settings → Private link* (or `marco url` on the server) and run it on the Pi:

```bash
curl -fsSL https://marcohome.app/install | bash -s -- --mode kiosk --url http://homeserver.lan:3000/d/3f6c0a52-9d1e-4b7a-a2c4-0e5b8f1d2c37
sudo reboot
```

Without `--url` the installer asks for the link, so that it stays out of the command history. The link decides which screen
this Pi shows. Pairing is not an option here: the kiosk browser runs in incognito mode
and would forget it at the next restart. This installs only Chromium and the kiosk autostart (no Node.js, no
server), puts the kiosk scripts in `~/.local/bin/`, saves the link in `~/.config/marco/kiosk.env` (mode 600), turns
off screen blanking and hides the cursor. The link is never printed in full: the installer and the kiosk log show
`/d/<private link>`. In **open** display-access mode `--url "http://homeserver.lan:3000/?screen=kitchen"` still works.

<br clear="right">

### Desktop and system notes

- **Desktop auto-login:** the kiosk needs a desktop session that starts on boot. When the Pi uses lightdm, the
  installer turns on desktop auto-login with `raspi-config`.
- **Console login plus `startx`:** if the Pi logs in on the console and starts X from `~/.xinitrc` (no display
  manager), the installer does not edit that file. It prints the one line to put at the end of it:
  `exec ~/.local/bin/marco-kiosk >/tmp/marco-kiosk.log 2>&1` (the exact path is in the installer output).
- **Read-only file system (overlay):** if you protect the SD card with Raspberry Pi OS's overlay file system, every
  change is lost on reboot. The installer detects it and stops with these steps (`--dry-run` shows them without
  stopping):

  ```bash
  sudo raspi-config nonint disable_overlayfs && sudo reboot
  curl -fsSL https://marcohome.app/install | bash -s -- --mode kiosk --url <private link>
  sudo raspi-config nonint enable_overlayfs && sudo reboot
  ```

  With the overlay on, keep the *server* (and its `data/` folder) on another machine (topology B).

### Kiosk tips

- Kiosk settings live in `~/.config/marco/kiosk.env` (`KIOSK_URL`, `KIOSK_CLIENT`, `KIOSK_EXTRA_ARGS`). After
  *Regenerate link*, run the installer again with `--url <new link>` (or put the new link in `KIOSK_URL`). The log is
  `/tmp/marco-kiosk.log` (`marco logs` on a kiosk-only Pi). The script waits for the server, restarts Chromium if it
  exits and adds `client=<hostname>` so the device keeps its name in *Screens → Connected devices*. After editing `kiosk.env`,
  `marco kiosk stop` and then `marco kiosk` apply it without a reboot.
- **Too big or too small?** Chromium starts at scale 1, whatever the desktop zoom is. Add
  `KIOSK_EXTRA_ARGS="--force-device-scale-factor=0.8"` (or `1.25`) to `kiosk.env`. The display also has a font-scale
  setting per screen.
- **Translate bubble:** the page declares `translate="no"` and the kiosk starts Chromium with translation turned off,
  so Chromium should not offer to translate the calendar.
- **Turn the screen off at night:** run `marco-schedule off` and `marco-schedule on` from cron on a screen-only Pi
  (installed in `~/.local/bin`), or `~/marco/current/deploy/screen-schedule.sh off|on` on an all-in-one install
  (`/opt/marco/current/...` when installed as root). The script header has crontab examples. Or just use the dimming
  night mode from the admin.
- **Slow Pi:** set the ambient effect to *none* and transition to *fade*, or use `?lite=1` in `KIOSK_URL`.

Useful commands: `marco status`, `marco logs -f`, `marco restart`, `marco update`, `marco url`, `marco kiosk`.

### Exit kiosk and Shut down

Two *Navigation* cards of a custom screen let a touch screen leave the kiosk or power off the Pi without opening the
admin. Both need *Allow touch on the screen* (in the editor's *Page*), and both ask for a second tap within a few seconds (the card turns
amber and a bar runs out), so a hand brushing the screen does nothing.

- **Exit kiosk** closes Chromium. The kiosk comes back after a reboot, at the next desktop login, from the Pi's
  menu (the *Marco* entry), or with the command `marco kiosk` in a terminal (on the Pi, or over SSH while the desktop
  is logged in). The command is lowercase: `marco kiosk`, not `Marco`.
- **Shut down** powers the Pi off. It is off until you allow it on the Pi:

  ```bash
  sudo marco power on      # or install with --power-button; sudo marco power off to take it back
  marco power status
  ```

  Until then the card says how to turn it on.

They only work on an **all-in-one** Pi, in the kiosk browser the installer sets up, which opens
`http://localhost:<port>/` (the default; keep `KIOSK_URL` on `localhost`). The kiosk script hands that browser a key
the server keeps in its data folder, and the server only answers requests that carry it, come straight from that
machine (not through a reverse proxy) and are for a card that screen shows now. A phone, another screen, a desktop
browser, the Pi showing the server by its network address, or someone using a copy of the display link through a
proxy or port forward get nothing; the card says it only works on the Pi that runs Marco. Each use is in the activity
log. After updating from an older version, restart the Pi once so the kiosk picks this up. They are
not in Marco Cloud, and not available in Docker (the server there cannot reach the host). After *Exit kiosk* the screen
does not blank by itself until the next login, because the kiosk turned that off when it started.

## Remote access with HTTPS

Marco is made for a home network. To reach it from outside, or to link a Google account under your own domain, put
a reverse proxy with a valid certificate in front, set `PUBLIC_URL=https://calendar.example.com` (and, if you use
other names, `ALLOWED_HOSTS`). Security notes are in [CONFIGURATION.md](CONFIGURATION.md#security).

- **Caddy** (automatic Let's Encrypt): see [`deploy/Caddyfile.example`](../deploy/Caddyfile.example). It explains what to
  expose in each display-access mode: in private mode the displays can go through the proxy with their keys; in open
  mode only the admin, login and first-run setup routes (plus `/assets` and `/media`) should be reachable from the
  Internet. Gallery photos under `/media/` are only sent to LAN clients, valid display keys or a signed-in admin.

  ```bash
  sudo apt install caddy
  sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile   # edit the domain
  sudo systemctl reload caddy
  ```

- **Cloudflare Tunnel** (no open ports): `cloudflared tunnel create calendar`, route
  `calendar.example.com` to `http://localhost:3000` in the tunnel config, and protect it with Cloudflare Access if you
  like. Server-Sent Events work through the tunnel. `cloudflared` sends `X-Forwarded-For`, so visitors keep their own
  address; a tunnel that does not (`ssh -R`, a TCP tunnel) makes everyone look like this machine, which open mode
  trusts. Use private display access with such a tunnel.
- The proxy must send **`X-Forwarded-For`** (Caddy, cloudflared and the nginx example do). Without it, every visitor is treated as remote, even on the LAN.
- Set **`TRUST_PROXY`** whenever the proxy does not connect from `127.0.0.1`: a proxy on **another machine**
  (`TRUST_PROXY=<proxy-ip>`) or **any proxy in front of the Docker container** (`TRUST_PROXY=172.16.0.0/12`, the
  Docker bridge). Without it the server sees the proxy's address instead of the visitor's: everyone coming through it
  is treated as remote (the setup token is required, LAN-only things are refused) and the session cookie is not
  marked `Secure`. The log warns about an untrusted proxy when this happens.
- A proxy that buffers Server-Sent Events delays live updates; `MARCO_LIVE=poll` makes the displays poll instead
  (see [CONFIGURATION.md](CONFIGURATION.md#environment-variables-env)).

## Troubleshooting

Most problems have an answer somewhere above; this is the short list.

- **Where is the setup URL?** `marco logs | grep setup`, `journalctl -u marco | grep setup` or
  `docker compose logs marco | grep setup`. See [Who can run it](#first-steps-the-setup-wizard).
- **Lost the phone for two-step sign-in, and the recovery codes?** With the one-line installer, `sudo marco disable-2fa` turns
  it off and restarts Marco. Docker: `docker compose stop && docker compose run --rm marco npm run disable-2fa`, then
  `docker compose up -d`. In the Home Assistant app, open Marco in the sidebar and turn it off in *System → Security*: it asks for no
  code there. Any other install: stop Marco and run `npm run disable-2fa` in its folder as the user it runs as, never with
  `sudo`.
- **A host name gets `421`:** add it with `PUBLIC_URL` or `ALLOWED_HOSTS` ([CONFIGURATION.md](CONFIGURATION.md)).
- **Everyone behind the proxy is treated as remote:** set `TRUST_PROXY` and make sure the proxy sends
  `X-Forwarded-For` ([Remote access](#remote-access-with-https)).
- **Google says `redirect_uri_mismatch`:** see
  [the redirect URI problem](INTEGRATIONS.md#2-the-redirect-uri-problem-and-three-ways-around-it).
- **Google calendars stop updating after a week:** the OAuth app is still in *Testing*
  ([Testing vs. production](INTEGRATIONS.md#1-create-a-google-cloud-project-and-oauth-client)).
- **A calendar feed fails:** open it in *Calendar → Calendars → More options* and press *Test*; the row says what fails, and so
  do *System → Status* and *Activity*. For a self-signed
  certificate see [iCal / ICS feeds](INTEGRATIONS.md#ical--ics-feeds).
- **The kiosk shows a pairing code after a restart:** give it the private link instead of pairing it
  ([Kiosk only](#b-server-elsewhere-the-pi-only-shows-it-kiosk-only)).
- **The kiosk is too big, too small or slow:** see [Kiosk tips](#kiosk-tips). The kiosk log is
  `/tmp/marco-kiosk.log`.
- **A display is outdated:** *Reload* it in *Screens → Connected devices*.
- **A screen shows a browser error after a power cut:** it started before the server and was opened over plain http,
  where a browser cannot keep the page. It works again when it is reloaded with the server up; the
  [Android app](../apps/android/README.md) starts without it ([When the server is down](GUIDE.md#when-the-server-is-down)).
- **Live updates are late or missing behind a proxy:** try `MARCO_LIVE=poll`.
- **An automation says `403` with `scope`:** its token lacks a permission. Open *Connections → API & webhooks* and tick it
  ([Token scopes](API.md#token-scopes)).
