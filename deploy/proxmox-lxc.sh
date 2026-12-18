#!/usr/bin/env bash
# Marco in a Proxmox LXC container: run this on the Proxmox VE host, as root, in the host's shell.
#
#   bash -c "$(curl -fsSL https://github.com/mr-reb00t/marco/releases/latest/download/proxmox-lxc.sh)"
#
# It creates a small unprivileged Debian container, starts it and runs the Marco installer inside it
# (server mode, the same release as this script). At the end it prints the admin address.
# With a terminal it shows the settings and lets you change them; with --yes, or without a terminal, it uses the
# defaults and the environment variables below.
#
# Options:
#   --yes, -y             Do not ask; use the defaults and the environment variables
#   --dry-run             Print the commands that would change something and run none of them
#   --version <x.y.z>     Marco version to install (default: the release this script comes from, or the latest)
#   -h, --help            Show this help
#
# Environment variables (all optional):
#   CTID                  Container ID (default: the next free ID, pvesh get /cluster/nextid)
#   CT_HOSTNAME           Hostname (default marco)
#   CT_CORES              CPU cores (default 1)
#   CT_MEMORY             Memory in MB (default 1024)
#   CT_SWAP               Swap in MB (default 512)
#   CT_DISK               Disk size in GB (default 8)
#   CT_STORAGE            Storage for the container disk (default local-lvm, else the first active one)
#   TEMPLATE_STORAGE      Storage for the Debian template (default local, else the first active one)
#   CT_DEBIAN             Debian release of the template: 13 or 12 (default: the newest one available)
#   CT_BRIDGE             Network bridge (default vmbr0)
#   CT_IP                 dhcp, or a static IPv4 address with its prefix, like 192.168.1.50/24 (default dhcp)
#   CT_GATEWAY            Gateway for a static address, like 192.168.1.1
#   CT_VLAN               VLAN tag (default none)
#   CT_UNPRIVILEGED       1 for an unprivileged container, 0 for a privileged one (default 1)
#   CT_ONBOOT             1 to start the container when the host starts (default 1)
#   CT_PASSWORD           Root password for the container (default none: open a shell with pct enter <ctid>)
#   CT_SSH_KEY            A public key file for root logins over SSH (default none)
#   MARCO_PORT            Marco's port (default 3000)
#   MARCO_VERSION         Same as --version
#
# Nothing else is downloaded: the Debian template (pveam), the Marco installer from GitHub (checked against its
# .sha256) and, inside the container, the Debian packages and what the Marco installer itself downloads.
set -euo pipefail

MARCO_REPO="${MARCO_REPO:-mr-reb00t/marco}"
RELEASES_URL="https://github.com/${MARCO_REPO}/releases"
# The release this copy belongs to: set by scripts/package-release.sh in the copy attached to a release.
RELEASE_VERSION=""

# ---- Options ---------------------------------------------------------------------------------------------
YES=0
DRY=0
WANT_VERSION="${MARCO_VERSION:-$RELEASE_VERSION}"
CTID="${CTID:-}"
CT_HOSTNAME="${CT_HOSTNAME:-marco}"
CT_CORES="${CT_CORES:-1}"
CT_MEMORY="${CT_MEMORY:-1024}"
CT_SWAP="${CT_SWAP:-512}"
CT_DISK="${CT_DISK:-8}"
CT_STORAGE="${CT_STORAGE:-}"
TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-}"
CT_DEBIAN="${CT_DEBIAN:-}"
CT_BRIDGE="${CT_BRIDGE:-vmbr0}"
CT_IP="${CT_IP:-dhcp}"
CT_GATEWAY="${CT_GATEWAY:-}"
CT_VLAN="${CT_VLAN:-}"
CT_UNPRIVILEGED="${CT_UNPRIVILEGED:-1}"
CT_ONBOOT="${CT_ONBOOT:-1}"
CT_PASSWORD="${CT_PASSWORD:-}"
CT_SSH_KEY="${CT_SSH_KEY:-}"
MARCO_PORT="${MARCO_PORT:-3000}"

# ---- Output ----------------------------------------------------------------------------------------------
if [ -t 1 ]; then
  C_B=$'\033[1m'; C_DIM=$'\033[2m'; C_CY=$'\033[1;36m'; C_GR=$'\033[1;32m'; C_YE=$'\033[1;33m'; C_RE=$'\033[1;31m'; C_0=$'\033[0m'
else
  C_B=""; C_DIM=""; C_CY=""; C_GR=""; C_YE=""; C_RE=""; C_0=""
fi
info() { printf '%s==>%s %s\n' "$C_CY" "$C_0" "$*"; }
ok()   { printf '%s ok%s %s\n' "$C_GR" "$C_0" "$*"; }
warn() { printf '%s  !%s %s\n' "$C_YE" "$C_0" "$*" >&2; }
die()  { printf '%sError:%s %s\n' "$C_RE" "$C_0" "$*" >&2; exit 1; }
plan() { printf '%s[dry-run]%s %s\n' "$C_DIM" "$C_0" "$*"; }

usage() {
  if [ -f "${BASH_SOURCE[0]:-}" ]; then
    sed -n '2,/^set -euo/p' "${BASH_SOURCE[0]}" | sed -e '/^set -euo/d' -e 's/^# \{0,1\}//'
  else
    echo "Usage: proxmox-lxc.sh [--yes] [--dry-run] [--version <x.y.z>]"
    echo "Settings come from environment variables: CTID, CT_HOSTNAME, CT_CORES, CT_MEMORY, CT_SWAP, CT_DISK,"
    echo "CT_STORAGE, TEMPLATE_STORAGE, CT_DEBIAN, CT_BRIDGE, CT_IP, CT_GATEWAY, CT_VLAN, CT_UNPRIVILEGED, CT_ONBOOT,"
    echo "CT_PASSWORD, CT_SSH_KEY, MARCO_PORT, MARCO_VERSION. See docs/INSTALL.md (Proxmox LXC container)."
  fi
}

# ---- Running commands (everything that changes the system goes through run) ------------------------------
q() { local out="" a; for a in "$@"; do out+="$(printf '%q' "$a") "; done; printf '%s' "${out% }"; }
run() {
  if [ "$DRY" = 1 ]; then plan "$(q "$@")"; return 0; fi
  "$@"
}
# quiet <cmd...>: like run, without the command's own output (errors still show)
quiet() {
  if [ "$DRY" = 1 ]; then plan "$(q "$@")"; return 0; fi
  "$@" >/dev/null
}
have() { command -v "$1" >/dev/null 2>&1; }
fetch() { curl -fsSL --retry 3 --connect-timeout 15 "$@"; }
# in_ct <cmd...>: a command inside the container, with a plain environment
# a full PATH: pct exec passes a short one, without /usr/local/bin where the installer puts Node.js
CT_PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
in_ct() { run pct exec "$CTID" -- env PATH="$CT_PATH" DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 LC_ALL=C.UTF-8 "$@"; }

# ---- Prompts (work when the script arrives through bash -c "$(curl ...)" or a pipe) ----------------------
TTY=""
if [ -r /dev/tty ] && { : </dev/tty; } 2>/dev/null; then TTY=/dev/tty; fi
interactive() { [ "$YES" = 0 ] && [ -n "$TTY" ]; }
ask() { # ask <question> <default> -> REPLY
  local def="$2"
  if ! interactive; then REPLY="$def"; return 0; fi
  printf '%s' "$1" > "$TTY"
  IFS= read -r REPLY < "$TTY" || REPLY=""
  REPLY="${REPLY:-$def}"
}
ask_value() { # ask_value <VAR> <label>: shows the current value as the default
  local var="$1" cur="${!1}"
  ask "  $2 [${cur:-none}]: " "$cur"
  [ "$REPLY" = none ] && REPLY=""
  printf -v "$var" '%s' "$REPLY"
}
confirm() { # confirm <question> (default yes)
  ask "$1 [Y/n] " y
  case "$REPLY" in [Nn]*) return 1 ;; *) return 0 ;; esac
}
confirm_no() { # confirm_no <question> (default no)
  ask "$1 [y/N] " n
  case "$REPLY" in [Yy]|[Yy][Ee][Ss]) return 0 ;; *) return 1 ;; esac
}

# ---- Arguments -------------------------------------------------------------------------------------------
while [ $# -gt 0 ]; do
  case "$1" in
    -y|--yes) YES=1 ;;
    --dry-run) DRY=1 ;;
    --version) WANT_VERSION="${2:-}"; shift ;;
    --version=*) WANT_VERSION="${1#*=}" ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown option: $1 (see --help)" ;;
  esac
  shift
done
WANT_VERSION="${WANT_VERSION#v}"

# ---- Checks ----------------------------------------------------------------------------------------------
PVE=1
for tool in pct pveam pvesh pvesm pveversion; do
  if ! have "$tool"; then PVE=0; MISSING="$tool"; break; fi
done
if [ "$PVE" = 0 ]; then
  if [ "$DRY" = 1 ]; then
    warn "$MISSING not found: this is not a Proxmox host. The dry run uses example values."
  else
    die "$MISSING not found. Run this on the Proxmox VE host (in its shell, as root), not inside a container or VM."
  fi
fi
if [ "$(id -u)" -ne 0 ] && [ "$DRY" = 0 ]; then
  die "Run this as root on the Proxmox host (the host's shell in the web interface is root)."
fi
have curl || [ "$DRY" = 1 ] || die "curl is missing on the host: apt install curl"
have sha256sum || [ "$DRY" = 1 ] || die "sha256sum is missing on the host"

PVE_VERSION="(dry run)"
if [ "$PVE" = 1 ]; then
  PVE_VERSION="$(pveversion 2>/dev/null | sed -n 's|^pve-manager/\([0-9][0-9.]*\).*|\1|p' | head -n1)"
  [ -n "$PVE_VERSION" ] || die "Could not read the Proxmox VE version (pveversion). Is this a Proxmox VE host?"
  if [ "${PVE_VERSION%%.*}" -lt 7 ]; then
    warn "Proxmox VE $PVE_VERSION is old; this script is meant for Proxmox VE 7 or newer."
  fi
fi

# ---- Defaults from the host ------------------------------------------------------------------------------
# active storages that can hold <content>, one name per line
storages() { pvesm status -content "$1" 2>/dev/null | awk 'NR > 1 && $3 == "active" { print $1 }'; }
pick_storage() { # pick_storage <content> <preferred>
  local list
  list="$(storages "$1")"
  if printf '%s\n' "$list" | grep -qx -- "$2"; then printf '%s' "$2"; else printf '%s' "$list" | head -n1; fi
}
STORAGE_GIVEN="$CT_STORAGE"; TEMPLATE_STORAGE_GIVEN="$TEMPLATE_STORAGE"
if [ "$PVE" = 1 ]; then
  [ -n "$CTID" ] || CTID="$(pvesh get /cluster/nextid 2>/dev/null | tr -d '"[:space:]')"
  [ -n "$CT_STORAGE" ] || CT_STORAGE="$(pick_storage rootdir local-lvm)"
  [ -n "$TEMPLATE_STORAGE" ] || TEMPLATE_STORAGE="$(pick_storage vztmpl local)"
  [ -n "$CT_STORAGE" ] || die "No active storage can hold container disks (pvesm status -content rootdir). Set CT_STORAGE."
  [ -n "$TEMPLATE_STORAGE" ] || die "No active storage can hold templates (pvesm status -content vztmpl). Set TEMPLATE_STORAGE."
else
  CTID="${CTID:-100}"; CT_STORAGE="${CT_STORAGE:-local-lvm}"; TEMPLATE_STORAGE="${TEMPLATE_STORAGE:-local}"
fi

# ---- Settings --------------------------------------------------------------------------------------------
is_uint() { case "$1" in ''|*[!0-9]*) return 1 ;; *) return 0 ;; esac; }
# num_in <value> <min> <max>: a whole number in the range
num_in() { is_uint "$1" && [ "${#1}" -le 10 ] && [ "$1" -ge "$2" ] && [ "$1" -le "$3" ]; }
is_ipv4() {
  local IFS=. a b c d
  [[ "$1" =~ ^[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}$ ]] || return 1
  read -r a b c d <<< "$1"
  [ "$a" -le 255 ] && [ "$b" -le 255 ] && [ "$c" -le 255 ] && [ "$d" -le 255 ]
}
is_cidr() { [[ "$1" == */* ]] && is_ipv4 "${1%/*}" && num_in "${1#*/}" 1 32; }
validate() {
  num_in "$CTID" 100 999999999 || die "CTID must be a number from 100 up: $CTID"
  [[ "$CT_HOSTNAME" =~ ^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$ ]] || die "Not a valid hostname: $CT_HOSTNAME"
  num_in "$CT_CORES" 1 1024 || die "CT_CORES must be a number from 1 up: $CT_CORES"
  num_in "$CT_MEMORY" 256 9999999 || die "CT_MEMORY must be at least 256 (MB): $CT_MEMORY"
  num_in "$CT_SWAP" 0 9999999 || die "CT_SWAP must be a number (MB): $CT_SWAP"
  num_in "$CT_DISK" 2 999999 || die "CT_DISK must be at least 2 (GB): $CT_DISK"
  [[ "$CT_STORAGE" =~ ^[A-Za-z][A-Za-z0-9_.-]*$ ]] || die "Not a valid storage name: $CT_STORAGE"
  [[ "$TEMPLATE_STORAGE" =~ ^[A-Za-z][A-Za-z0-9_.-]*$ ]] || die "Not a valid storage name: $TEMPLATE_STORAGE"
  case "$CT_DEBIAN" in ''|12|13) ;; *) die "CT_DEBIAN must be 12 or 13: $CT_DEBIAN" ;; esac
  [[ "$CT_BRIDGE" =~ ^[A-Za-z][A-Za-z0-9_.-]*$ ]] || die "Not a valid bridge name: $CT_BRIDGE"
  if [ "$CT_IP" != dhcp ]; then
    is_cidr "$CT_IP" || die "CT_IP must be dhcp or an IPv4 address with its prefix, like 192.168.1.50/24: $CT_IP"
    [ -n "$CT_GATEWAY" ] || warn "A static address without CT_GATEWAY: the container may not reach the internet."
  fi
  [ -z "$CT_GATEWAY" ] || is_ipv4 "$CT_GATEWAY" || die "CT_GATEWAY is not an IPv4 address: $CT_GATEWAY"
  [ -z "$CT_VLAN" ] || num_in "$CT_VLAN" 1 4094 || die "CT_VLAN must be 1 to 4094: $CT_VLAN"
  case "$CT_UNPRIVILEGED" in 0|1) ;; *) die "CT_UNPRIVILEGED must be 0 or 1: $CT_UNPRIVILEGED" ;; esac
  case "$CT_ONBOOT" in 0|1) ;; *) die "CT_ONBOOT must be 0 or 1: $CT_ONBOOT" ;; esac
  [ -z "$CT_SSH_KEY" ] || [ -r "$CT_SSH_KEY" ] || die "CT_SSH_KEY: cannot read $CT_SSH_KEY"
  num_in "$MARCO_PORT" 1 65535 || die "MARCO_PORT must be 1 to 65535: $MARCO_PORT"
  [ -z "$WANT_VERSION" ] || [[ "$WANT_VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]] || die "Not a version: $WANT_VERSION"
}

show_settings() {
  printf '\n%sMarco in a Proxmox LXC container%s (Proxmox VE %s)\n' "$C_B" "$C_0" "$PVE_VERSION"
  printf '  Container ID     %s\n' "$CTID"
  printf '  Hostname         %s\n' "$CT_HOSTNAME"
  printf '  Unprivileged     %s, nesting on\n' "$([ "$CT_UNPRIVILEGED" = 1 ] && echo yes || echo no)"
  printf '  CPU / memory     %s core(s), %s MB, swap %s MB\n' "$CT_CORES" "$CT_MEMORY" "$CT_SWAP"
  printf '  Disk             %s GB on %s\n' "$CT_DISK" "$CT_STORAGE"
  printf '  Template         Debian %s from %s\n' "${CT_DEBIAN:-13 or 12, the newest}" "$TEMPLATE_STORAGE"
  printf '  Network          %s, %s%s%s\n' "$CT_BRIDGE" "$CT_IP" "${CT_GATEWAY:+, gateway $CT_GATEWAY}" "${CT_VLAN:+, VLAN $CT_VLAN}"
  printf '  Start at boot    %s\n' "$([ "$CT_ONBOOT" = 1 ] && echo yes || echo no)"
  printf '  Root password    %s\n' "$([ -n "$CT_PASSWORD" ] && echo set || echo "none (pct enter $CTID opens a root shell)")"
  [ -z "$CT_SSH_KEY" ] || printf '  SSH key          %s\n' "$CT_SSH_KEY"
  local ver="latest release"
  [ -z "$WANT_VERSION" ] || ver="v$WANT_VERSION"
  printf '  Marco            %s, port %s\n\n' "$ver" "$MARCO_PORT"
}

edit_settings() {
  echo "Press Enter to keep a value."
  ask_value CTID "Container ID"
  ask_value CT_HOSTNAME "Hostname"
  ask_value CT_CORES "CPU cores"
  ask_value CT_MEMORY "Memory (MB)"
  ask_value CT_SWAP "Swap (MB)"
  ask_value CT_DISK "Disk (GB)"
  ask_value CT_STORAGE "Storage for the disk ($(storages rootdir | tr '\n' ' ' | sed 's/ $//'))"
  ask_value TEMPLATE_STORAGE "Storage for the template ($(storages vztmpl | tr '\n' ' ' | sed 's/ $//'))"
  ask_value CT_BRIDGE "Bridge"
  ask_value CT_IP "IPv4: dhcp or address/prefix"
  if [ "$CT_IP" != dhcp ]; then ask_value CT_GATEWAY "Gateway"; fi
  ask_value CT_VLAN "VLAN tag"
  ask_value MARCO_PORT "Marco port"
}

# choose_storage <VAR> <content> <label>: with more than one active storage, a numbered list with the free space
choose_storage() {
  local var="$1" names n i choice
  names="$(storages "$2")"
  n="$(printf '%s\n' "$names" | grep -c .)"
  [ "$n" -gt 1 ] || return 0
  printf '%s\n' "$3" > "$TTY"
  i=0
  while IFS= read -r name; do
    i=$((i + 1))
    local free mark=""
    free="$(pvesm status -content "$2" 2>/dev/null | awk -v n="$name" '$1 == n { printf "%.0f GB free", $6 / 1048576 }')"
    [ "$name" != "${!var}" ] || mark=" (default)"
    printf '  %d) %s, %s%s\n' "$i" "$name" "${free:-free space unknown}" "$mark" > "$TTY"
  done <<< "$names"
  ask "  Number or name [${!var}]: " "${!var}"
  choice="$REPLY"
  if is_uint "$choice" && [ "$choice" -ge 1 ] && [ "$choice" -le "$n" ]; then
    choice="$(printf '%s\n' "$names" | sed -n "${choice}p")"
  fi
  printf '%s\n' "$names" | grep -qx -- "$choice" || die "Unknown storage: $choice"
  printf -v "$var" '%s' "$choice"
}

ask_password() {
  [ -z "$CT_PASSWORD" ] || return 0
  confirm_no "Set a root password for the container? (without one, open it with pct enter from the host)" || return 0
  local p1 p2
  printf '  Password: ' > "$TTY"; IFS= read -rs p1 < "$TTY"; printf '\n' > "$TTY"
  printf '  Again: ' > "$TTY"; IFS= read -rs p2 < "$TTY"; printf '\n' > "$TTY"
  [ "$p1" = "$p2" ] || die "The passwords do not match"
  CT_PASSWORD="$p1"
}

validate
if interactive; then
  if [ "$PVE" = 1 ]; then
    [ -n "$STORAGE_GIVEN" ] || choose_storage CT_STORAGE rootdir "Where should the container's disk go?"
    [ -n "$TEMPLATE_STORAGE_GIVEN" ] || choose_storage TEMPLATE_STORAGE vztmpl "Where should the Debian template be kept?"
  fi
  ask_password
  validate
  show_settings
  if confirm_no "Change these settings?"; then edit_settings; validate; show_settings; fi
  confirm "Create the container and install Marco?" || { echo "Nothing was changed."; exit 0; }
else
  show_settings
fi

# An ID that was given (or typed) must be free in the whole cluster; nextid only returns free ones.
if [ "$PVE" = 1 ]; then
  if ! pvesh get /cluster/nextid --vmid "$CTID" >/dev/null 2>&1; then
    die "ID $CTID is already used by a container or VM. Choose another one: CTID=<id> or pvesh get /cluster/nextid"
  fi
fi

# ---- Template --------------------------------------------------------------------------------------------
TEMPLATE=""
newest_template() { # newest_template <debian major> <list of template names>
  printf '%s\n' "$2" | grep -E "^debian-$1-standard_[0-9][^ ]*_amd64\.tar\.(zst|gz|xz)$" | sort -V | tail -n1
}
find_template() {
  local available local_list majors m
  if [ -n "$CT_DEBIAN" ]; then majors="$CT_DEBIAN"; else majors="13 12"; fi
  available="$(pveam available --section system 2>/dev/null | awk '{ print $2 }' || true)"
  local_list="$(pveam list "$TEMPLATE_STORAGE" 2>/dev/null | awk 'NR > 1 { sub(/^.*vztmpl\//, "", $1); print $1 }' || true)"
  for m in $majors; do
    TEMPLATE="$(newest_template "$m" "$available")"
    [ -n "$TEMPLATE" ] || TEMPLATE="$(newest_template "$m" "$local_list")"
    [ -z "$TEMPLATE" ] || break
  done
  [ -n "$TEMPLATE" ] || die "No debian-${CT_DEBIAN:-13 or 12}-standard template found (pveam available --section system)."
  if printf '%s\n' "$local_list" | grep -qxF -- "$TEMPLATE"; then
    ok "Template $TEMPLATE is on $TEMPLATE_STORAGE"
  else
    info "Downloading the template $TEMPLATE to $TEMPLATE_STORAGE..."
    quiet pveam download "$TEMPLATE_STORAGE" "$TEMPLATE" || die "Could not download $TEMPLATE"
  fi
}

if [ "$PVE" = 1 ]; then
  info "Updating the template list (pveam update)..."
  quiet pveam update || warn "pveam update failed; using the template list the host has."
  find_template
else
  TEMPLATE="debian-13-standard_13.1-2_amd64.tar.zst"
  plan "pveam update"
  plan "pveam download $TEMPLATE_STORAGE $TEMPLATE   (only when the template is not there yet)"
fi

# ---- The Marco installer (from the release, checked against its .sha256) --------------------------------
WORK="$(mktemp -d)"
CREATED=0
cleanup() {
  local code=$?
  rm -rf "$WORK"
  if [ "$code" -ne 0 ] && [ "$CREATED" = 1 ]; then
    printf '\n%sThe install did not finish.%s Container %s (%s) was created and is left as it is, so you can look:\n' \
      "$C_RE" "$C_0" "$CTID" "$CT_HOSTNAME" >&2
    printf '  pct enter %s             a root shell inside it\n' "$CTID" >&2
    printf '  pct exec %s -- marco logs   the Marco log, if Marco got installed\n' "$CTID" >&2
    printf 'Run this script again after a fix with another ID, or remove the container first:\n' >&2
    printf '  pct stop %s; pct destroy %s\n' "$CTID" "$CTID" >&2
  fi
}
trap cleanup EXIT

if [ -n "$WANT_VERSION" ]; then
  INSTALLER_BASE="$RELEASES_URL/download/v$WANT_VERSION"
else
  INSTALLER_BASE="$RELEASES_URL/latest/download"
fi
if [ "$DRY" = 1 ]; then
  plan "curl -fsSL -o install.sh $INSTALLER_BASE/install.sh   (and install.sh.sha256, checked with sha256sum)"
else
  info "Downloading the Marco installer ($INSTALLER_BASE/install.sh)..."
  fetch -o "$WORK/install.sh" "$INSTALLER_BASE/install.sh" || die "Could not download $INSTALLER_BASE/install.sh"
  fetch -o "$WORK/install.sh.sha256" "$INSTALLER_BASE/install.sh.sha256" || die "Could not download install.sh.sha256"
  (cd "$WORK" && sha256sum -c --status install.sh.sha256) || die "install.sh does not match its .sha256: not installing"
  ok "Installer checksum verified"
fi

# ---- Container -------------------------------------------------------------------------------------------
net="name=eth0,bridge=$CT_BRIDGE,ip=$CT_IP${CT_GATEWAY:+,gw=$CT_GATEWAY}${CT_VLAN:+,tag=$CT_VLAN}"
create=(pct create "$CTID" "$TEMPLATE_STORAGE:vztmpl/$TEMPLATE"
  --hostname "$CT_HOSTNAME" --unprivileged "$CT_UNPRIVILEGED" --features nesting=1 --onboot "$CT_ONBOOT"
  --cores "$CT_CORES" --memory "$CT_MEMORY" --swap "$CT_SWAP" --rootfs "$CT_STORAGE:$CT_DISK"
  --net0 "$net" --ostype debian)
# the host's time zone, where pct knows it (Proxmox VE 7 and newer)
if [ "$PVE" = 0 ] || pct help create 2>/dev/null | grep -q -- '-timezone'; then create+=(--timezone host); fi
[ -z "$CT_SSH_KEY" ] || create+=(--ssh-public-keys "$CT_SSH_KEY")

info "Creating container $CTID ($CT_HOSTNAME)..."
quiet "${create[@]}"
CREATED=1
run pct start "$CTID"
ok "Container $CTID started"

if [ -n "$CT_PASSWORD" ]; then
  if [ "$DRY" = 1 ]; then plan "pct exec $CTID -- chpasswd   (root password from stdin)"
  else printf 'root:%s\n' "$CT_PASSWORD" | pct exec "$CTID" -- chpasswd || die "Could not set the root password"; fi
fi

info "Waiting for the network in the container..."
if [ "$DRY" = 1 ]; then
  plan "pct exec $CTID -- getent hosts deb.debian.org   (every 2 s, up to 2 minutes)"
else
  online=0
  for _ in $(seq 1 60); do
    if pct exec "$CTID" -- getent hosts deb.debian.org >/dev/null 2>&1; then online=1; break; fi
    sleep 2
  done
  [ "$online" = 1 ] || die "The container has no network after 2 minutes (no DNS answer for deb.debian.org). Check the bridge ($CT_BRIDGE), DHCP and DNS."
  ok "Network is up"
fi

info "Installing curl and ca-certificates in the container..."
in_ct apt-get update -qq || die "apt-get update failed in the container"
in_ct apt-get install -y -qq curl ca-certificates || die "Could not install curl in the container"

info "Running the Marco installer in the container..."
run pct push "$CTID" "$WORK/install.sh" /root/marco-install.sh --perms 0755
args=(--mode server --yes --port "$MARCO_PORT")
[ -z "$WANT_VERSION" ] || args+=(--version "$WANT_VERSION")
in_ct bash /root/marco-install.sh "${args[@]}" || die "The Marco installer failed in the container"
in_ct rm -f /root/marco-install.sh || true

# ---- Done ------------------------------------------------------------------------------------------------
if [ "$DRY" = 1 ]; then
  plan "pct exec $CTID -- hostname -I   (the container's address)"
  plan "pct set $CTID --description 'Marco: http://<address>:$MARCO_PORT/admin/'"
  printf '\nDry run: nothing was changed.\n'
  exit 0
fi
IP=""
for _ in $(seq 1 15); do
  IP="$(pct exec "$CTID" -- hostname -I 2>/dev/null | tr ' ' '\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | head -n1 || true)"
  [ -z "$IP" ] || break
  sleep 2
done
IP="${IP:-<address>}"
run pct set "$CTID" --description "Marco: http://$IP:$MARCO_PORT/admin/" >/dev/null 2>&1 || true

printf '\n%sMarco is installed in container %s (%s).%s\n\n' "$C_GR" "$CTID" "$CT_HOSTNAME" "$C_0"
printf '  Admin:     %shttp://%s:%s/admin/%s   (open it to start the setup wizard)\n' "$C_B" "$IP" "$MARCO_PORT" "$C_0"
printf '  Shell:     pct enter %s\n' "$CTID"
printf '  Update:    pct exec %s -- marco update   (or Update now in the admin)\n' "$CTID"
printf '  Status:    pct exec %s -- marco status\n' "$CTID"
printf '  Data:      /opt/marco/data in the container (settings, photos, backups); settings file /opt/marco/.env\n'
printf '  Backup:    vzdump %s --mode snapshot, or Datacenter > Backup in the web interface\n' "$CTID"
if [ "$CT_IP" = dhcp ]; then
  printf '\nThe address comes from DHCP: give the container a DHCP reservation so the screens keep finding it.\n'
fi
