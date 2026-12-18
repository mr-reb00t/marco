// deploy/proxmox-lxc.sh, the one-line Proxmox script (run on the host: creates a Debian container and installs Marco
// in it). There is no Proxmox here: pct, pveam, pvesh, pvesm and pveversion are fake commands on PATH that log their
// arguments and answer like Proxmox VE 8, and curl serves a fake install.sh. The tests check which commands run, in
// which order and with which arguments. Skipped without bash.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SCRIPT = path.join(ROOT, 'deploy/proxmox-lxc.sh');
const hasBash = spawnSync('bash', ['-c', 'true']).status === 0;
const hasSetsid = spawnSync('setsid', ['true']).status === 0;
const hasScript = spawnSync('script', ['-qec', 'true', '/dev/null']).status === 0;

const FAKE_INSTALLER = '#!/usr/bin/env bash\necho fake marco installer\n';

const STUB = String.raw`#!/usr/bin/env bash
name="$(basename "$0")"
printf '%s' "$name" >> "$STUB_LOG"; for a in "$@"; do printf ' %s' "$a" >> "$STUB_LOG"; done; printf '\n' >> "$STUB_LOG"
case "$name" in
  pveversion) echo "pve-manager/8.2.4/faa83925c9641325 (running kernel: 6.8.12-1-pve)" ;;
  pvesh)
    if [ "$*" = "get /cluster/nextid" ]; then echo 105; exit 0; fi
    if [ "$1 $2 $3" = "get /cluster/nextid --vmid" ]; then
      for u in $STUB_USED_IDS; do [ "$u" = "$4" ] && { echo "VM $4 already exists" >&2; exit 2; }; done
      echo "$4"; exit 0
    fi ;;
  pvesm)
    echo "Name             Type     Status           Total            Used       Available        %"
    case "$*" in
      "status -content rootdir") printf '%s\n' "${'$'}{STUB_ROOTDIR:-nas nfs active 100 1 99 1%
local-lvm lvmthin active 100 1 99 1%}" ;;
      "status -content vztmpl") printf '%s\n' "nas nfs active 100 1 99 1%" "local dir active 100 1 99 1%" ;;
    esac ;;
  pveam)
    case "$1" in
      update) echo "update successful" ;;
      available) printf 'system          %s\n' debian-11-standard_11.7-1_amd64.tar.zst debian-12-standard_12.2-1_amd64.tar.zst \
        debian-12-standard_12.7-1_amd64.tar.zst debian-13-standard_13.1-2_amd64.tar.zst ubuntu-24.04-standard_24.04-2_amd64.tar.zst ;;
      list) echo "NAME                                                         SIZE"
        for t in $STUB_LOCAL_TEMPLATES; do echo "$2:vztmpl/$t     120.29MB"; done ;;
      download) echo "downloading..." ;;
    esac ;;
  pct)
    case "$1" in
      help) echo "pct create <vmid> <ostemplate> [OPTIONS]"; echo "  -timezone <string>  Time zone to use in the container." ;;
      create) echo "extracting archive" ;;
      exec)
        shift 3
        while [ "$1" = env ] || [[ "$1" == *=* ]]; do shift; done
        case "$1" in
          hostname) echo "192.168.1.50 fd00::50 " ;;
          chpasswd) cat > "$STUB_LOG.stdin" ;;
          bash) exit "${'$'}{STUB_INSTALL_EXIT:-0}" ;;
        esac ;;
    esac ;;
  id) if [ "$1" = -u ]; then echo "${'$'}{STUB_UID:-0}"; else exec /usr/bin/id "$@"; fi ;;
  sleep) ;;
  curl)
    out=""; url=""
    while [ $# -gt 0 ]; do case "$1" in -o) out="$2"; shift ;; -*) ;; *) url="$1" ;; esac; shift; done
    src="$STUB_FILES/$(basename "$url")"
    [ -f "$src" ] || exit 22
    cp "$src" "$out" ;;
esac
exit 0
`;

function setup({ omit = [], badSum = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-pve-'));
  const bin = path.join(dir, 'bin');
  const files = path.join(dir, 'files');
  fs.mkdirSync(bin);
  fs.mkdirSync(files);
  const stub = path.join(dir, 'stub');
  fs.writeFileSync(stub, STUB, { mode: 0o755 });
  for (const n of ['pct', 'pveam', 'pvesh', 'pvesm', 'pveversion', 'id', 'sleep', 'curl']) {
    if (!omit.includes(n)) fs.symlinkSync(stub, path.join(bin, n));
  }
  fs.writeFileSync(path.join(files, 'install.sh'), FAKE_INSTALLER);
  const sum = badSum ? '0'.repeat(64) : crypto.createHash('sha256').update(FAKE_INSTALLER).digest('hex');
  fs.writeFileSync(path.join(files, 'install.sh.sha256'), `${sum}  install.sh\n`);
  return { dir, bin, files, log: path.join(dir, 'log') };
}

function runScript(t, args = [], env = {}, { noTty = false, input } = {}) {
  const fullEnv = {
    PATH: `${t.bin}:/usr/local/bin:/usr/bin:/bin`, HOME: t.dir, STUB_LOG: t.log, STUB_FILES: t.files, ...env,
  };
  const cmd = noTty ? 'setsid' : 'bash';
  const argv = noTty ? ['bash', SCRIPT, ...args] : [SCRIPT, ...args];
  const r = spawnSync(cmd, argv, { env: fullEnv, encoding: 'utf8', input, timeout: 30000 });
  const log = fs.existsSync(t.log) ? fs.readFileSync(t.log, 'utf8').trim().split('\n') : [];
  return { ...r, log, out: r.stdout + r.stderr };
}

const changing = (log) => log.filter((l) => /^(pct (create|start|exec|push|set|destroy|stop)|pveam (update|download))/.test(l)
  && !/^pct exec \d+ -- getent|hostname -I/.test(l));

const skip = !hasBash && 'needs bash';

test('proxmox-lxc: defaults, the commands in order, the same release of Marco, the address at the end', { skip }, () => {
  const t = setup();
  try {
    const r = runScript(t, ['--yes'], { MARCO_VERSION: '0.66.0' });
    assert.equal(r.status, 0, r.out);
    const create = r.log.find((l) => l.startsWith('pct create '));
    assert.equal(create, 'pct create 105 local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst --hostname marco'
      + ' --unprivileged 1 --features nesting=1 --onboot 1 --cores 1 --memory 1024 --swap 512 --rootfs local-lvm:8'
      + ' --net0 name=eth0,bridge=vmbr0,ip=dhcp --ostype debian --timezone host');
    const env = 'env PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin DEBIAN_FRONTEND=noninteractive LANG=C.UTF-8 LC_ALL=C.UTF-8';
    assert.deepEqual(changing(r.log), [
      'pveam update',
      'pveam download local debian-13-standard_13.1-2_amd64.tar.zst',
      create,
      'pct start 105',
      `pct exec 105 -- ${env} apt-get update -qq`,
      `pct exec 105 -- ${env} apt-get install -y -qq curl ca-certificates`,
      `pct push 105 ${r.log.find((l) => l.startsWith('pct push')).split(' ')[3]} /root/marco-install.sh --perms 0755`,
      `pct exec 105 -- ${env} bash /root/marco-install.sh --mode server --yes --port 3000 --version 0.66.0`,
      `pct exec 105 -- ${env} rm -f /root/marco-install.sh`,
      'pct set 105 --description Marco: http://192.168.1.50:3000/admin/',
    ]);
    // the free-ID check, the network wait before apt, and the installer from that release
    assert.ok(r.log.includes('pvesh get /cluster/nextid --vmid 105'));
    assert.ok(r.log.indexOf('pct exec 105 -- getent hosts deb.debian.org') < r.log.indexOf(`pct exec 105 -- ${env} apt-get update -qq`));
    assert.ok(r.log.includes('curl -fsSL --retry 3 --connect-timeout 15 -o '
      + `${r.log.find((l) => l.startsWith('pct push')).split(' ')[3]} https://github.com/mr-reb00t/marco/releases/download/v0.66.0/install.sh`));
    assert.match(r.out, /Marco {12}v0\.66\.0, port 3000\n/);
    assert.match(r.out, /Installer checksum verified/);
    assert.match(r.out, /Admin: {5}http:\/\/192\.168\.1\.50:3000\/admin\//);
    assert.match(r.out, /pct exec 105 -- marco update/);
    assert.match(r.out, /\/opt\/marco\/data/);
    assert.doesNotMatch(r.out, /extracting archive/);
    assert.doesNotMatch(r.out, /\u2014/, 'no em dashes');
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: environment variables, a template already there, no version means the latest installer', { skip }, () => {
  const t = setup();
  try {
    const r = runScript(t, ['-y'], {
      CTID: '230', CT_HOSTNAME: 'family-screen', CT_CORES: '2', CT_MEMORY: '2048', CT_SWAP: '0', CT_DISK: '16',
      CT_STORAGE: 'nas', TEMPLATE_STORAGE: 'nas', CT_DEBIAN: '12', CT_BRIDGE: 'vmbr1', CT_IP: '192.168.1.60/24',
      CT_GATEWAY: '192.168.1.1', CT_VLAN: '20', CT_ONBOOT: '0', MARCO_PORT: '8080', CT_PASSWORD: 'secret pw',
      STUB_LOCAL_TEMPLATES: 'debian-12-standard_12.7-1_amd64.tar.zst',
    });
    assert.equal(r.status, 0, r.out);
    assert.ok(!r.log.some((l) => l.startsWith('pveam download')), 'the template is not downloaded again');
    assert.match(r.out, /Template debian-12-standard_12\.7-1_amd64\.tar\.zst is on nas/);
    assert.ok(!r.log.includes('pvesh get /cluster/nextid'), 'a given ID is used as it is');
    assert.ok(r.log.includes('pvesh get /cluster/nextid --vmid 230'));
    assert.equal(r.log.find((l) => l.startsWith('pct create ')), 'pct create 230 nas:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst'
      + ' --hostname family-screen --unprivileged 1 --features nesting=1 --onboot 0 --cores 2 --memory 2048 --swap 0'
      + ' --rootfs nas:16 --net0 name=eth0,bridge=vmbr1,ip=192.168.1.60/24,gw=192.168.1.1,tag=20 --ostype debian --timezone host');
    assert.ok(r.log.some((l) => l.endsWith('bash /root/marco-install.sh --mode server --yes --port 8080')));
    assert.ok(r.log.some((l) => l.endsWith('https://github.com/mr-reb00t/marco/releases/latest/download/install.sh')));
    // the password goes in on stdin, never on a command line
    assert.ok(!r.log.some((l) => l.includes('secret pw')));
    assert.equal(fs.readFileSync(`${t.log}.stdin`, 'utf8'), 'root:secret pw\n');
    assert.match(r.out, /Marco {12}latest release, port 8080\n/);
    assert.doesNotMatch(r.out, /DHCP reservation/);
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: --dry-run changes nothing and prints what it would run', { skip }, () => {
  const t = setup();
  try {
    const r = runScript(t, ['--dry-run', '--yes', '--version', 'v0.66.0']);
    assert.equal(r.status, 0, r.out);
    assert.deepEqual(changing(r.log), [], 'no state-changing command ran');
    assert.ok(!r.log.some((l) => l.startsWith('curl')), 'nothing downloaded');
    assert.match(r.out, /\[dry-run\] pveam update/);
    assert.match(r.out, /\[dry-run\] pveam download local debian-13-standard_13\.1-2_amd64\.tar\.zst/);
    assert.match(r.out, /\[dry-run\] pct create 105 local:vztmpl\/debian-13-standard_13\.1-2_amd64\.tar\.zst --hostname marco/);
    assert.match(r.out, /\[dry-run\] pct start 105/);
    assert.match(r.out, /releases\/download\/v0\.66\.0\/install\.sh/);
    assert.match(r.out, /bash \/root\/marco-install\.sh --mode server --yes --port 3000 --version 0\.66\.0/);
    assert.match(r.out, /Dry run: nothing was changed\./);
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: the dry run works on a machine without Proxmox, a real run says where to run it', { skip }, () => {
  const t = setup({ omit: ['pct', 'pveam', 'pvesh', 'pvesm', 'pveversion'] });
  try {
    let r = runScript(t, ['--dry-run', '--yes']);
    assert.equal(r.status, 0, r.out);
    assert.match(r.out, /not a Proxmox host\. The dry run uses example values/);
    assert.match(r.out, /\[dry-run\] pct create 100 local:vztmpl\/debian-13-standard_[^ ]+ --hostname marco/);
    r = runScript(t, ['--yes']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /pct not found\. Run this on the Proxmox VE host/);
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: refuses to run as a normal user, with a used ID, a bad value or a wrong checksum', { skip }, () => {
  const t = setup();
  try {
    let r = runScript(t, ['--yes'], { STUB_UID: '1000' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Run this as root on the Proxmox host/);
    r = runScript(t, ['--yes'], { CTID: '120', STUB_USED_IDS: '120' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ID 120 is already used/);
    for (const [k, v, msg] of [
      ['CT_HOSTNAME', 'bad;name', /Not a valid hostname/], ['CTID', '12', /CTID must be/], ['CT_IP', '10.0.0.300/24', /CT_IP must be/],
      ['CT_STORAGE', 'a b', /Not a valid storage/], ['CT_BRIDGE', 'vmbr0,ip=1.2.3.4', /Not a valid bridge/],
      ['MARCO_PORT', '70000', /MARCO_PORT must be/], ['MARCO_VERSION', '1.0; rm -rf /', /Not a version/], ['CT_DEBIAN', '11', /CT_DEBIAN/],
    ]) {
      fs.rmSync(t.log, { force: true });
      r = runScript(t, ['--yes'], { [k]: v });
      assert.equal(r.status, 1, `${k}=${v}`);
      assert.match(r.stderr, msg);
      assert.ok(!r.log.some((l) => l.startsWith('pct create')), `${k}=${v}: nothing created`);
    }
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
  const b = setup({ badSum: true });
  try {
    const r = runScript(b, ['--yes']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /does not match its \.sha256/);
    assert.ok(!r.log.some((l) => l.startsWith('pct create')), 'no container without a good installer');
  } finally {
    fs.rmSync(b.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: a failed install leaves the container and says how to remove it', { skip }, () => {
  const t = setup();
  try {
    const r = runScript(t, ['--yes'], { STUB_INSTALL_EXIT: '3' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /The Marco installer failed in the container/);
    assert.match(r.stderr, /Container 105 \(marco\) was created and is left as it is/);
    assert.match(r.stderr, /pct stop 105; pct destroy 105/);
    assert.ok(!r.log.some((l) => /^pct (destroy|stop)/.test(l)), 'never removed on its own');
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: without a terminal and without --yes it uses the defaults', { skip: skip || (!hasSetsid && 'needs setsid') }, () => {
  const t = setup();
  try {
    const r = runScript(t, [], {}, { noTty: true });
    assert.equal(r.status, 0, r.out);
    assert.ok(r.log.some((l) => l.startsWith('pct create 105 local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst --hostname marco')));
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: in a terminal the settings can be changed before anything is created', { skip: skip || (!hasScript && 'needs script') }, () => {
  const t = setup();
  try {
    // Two storages each: disk storage by number (1 = nas), template storage (Enter = local), password? n;
    // Change? y; then: ID, hostname, cores, memory, swap, disk, disk storage, template storage, bridge, IP, gateway,
    // VLAN, port; then Create? (Enter = yes)
    const answers = ['1', '', 'n', 'y', '140', 'kitchen', '', '512', '', '12', '', '', '', '10.0.0.9/24', '10.0.0.1', '', '', ''];
    const env = { PATH: `${t.bin}:/usr/local/bin:/usr/bin:/bin`, HOME: t.dir, STUB_LOG: t.log, STUB_FILES: t.files };
    const r = spawnSync('script', ['-qec', `bash ${SCRIPT}`, '/dev/null'], {
      env, encoding: 'utf8', input: `${answers.join('\n')}\n`, timeout: 30000,
    });
    const log = fs.readFileSync(t.log, 'utf8').trim().split('\n');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.equal(log.find((l) => l.startsWith('pct create ')), 'pct create 140 local:vztmpl/debian-13-standard_13.1-2_amd64.tar.zst'
      + ' --hostname kitchen --unprivileged 1 --features nesting=1 --onboot 1 --cores 1 --memory 512 --swap 512'
      + ' --rootfs nas:12 --net0 name=eth0,bridge=vmbr0,ip=10.0.0.9/24,gw=10.0.0.1 --ostype debian --timezone host');
    assert.ok(log.includes('pvesh get /cluster/nextid --vmid 140'));
    assert.match(r.stdout, /Where should the container's disk go\?[\s\S]*1\) nas[\s\S]*2\) local-lvm, .* \(default\)/);
  } finally {
    fs.rmSync(t.dir, { recursive: true, force: true });
  }
});

test('proxmox-lxc: the release copy installs its own version', () => {
  const src = fs.readFileSync(SCRIPT, 'utf8');
  assert.match(src, /^RELEASE_VERSION=""$/m, 'the copy in the repository has no version');
  assert.match(src, /^WANT_VERSION="\$\{MARCO_VERSION:-\$RELEASE_VERSION\}"$/m);
  const pkg = fs.readFileSync(path.join(ROOT, 'scripts/package-release.sh'), 'utf8');
  assert.match(pkg, /sed "s\/\^RELEASE_VERSION=\\"\\"\\\$\/RELEASE_VERSION=\\"\$VERSION\\"\/" deploy\/proxmox-lxc\.sh > "\$OUT\/proxmox-lxc\.sh"/);
  assert.match(pkg, /sha256sum proxmox-lxc\.sh > proxmox-lxc\.sh\.sha256/);
  const rel = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8');
  assert.match(rel, /release\/proxmox-lxc\.sh release\/proxmox-lxc\.sh\.sha256\)/);
});
