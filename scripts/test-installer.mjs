#!/usr/bin/env node
// Real runs of install.sh in throw-away Docker containers with systemd: a fresh install, updates (from a terminal, from
// the admin's button, from 0.70), a version that does not start, uninstalling, the install of a desktop user with sudo,
// and a server that tries to use the update to change files of root. CI runs it on every change (ci.yml, "installer").
//
//   node scripts/test-installer.mjs                  all of them (about 20 minutes)
//   node scripts/test-installer.mjs --only 'home|0.70'
//   node scripts/test-installer.mjs --tree ../other  the installer and the server of another checkout
//
// Needs Docker, git with the tag v0.70.0, and the internet (Node.js and npm packages). The containers run privileged
// (systemd) and are removed at the end; nothing is installed on this machine.
//   MARCO_TEST_IMAGE   an image to use instead of building one (with systemd, sudo, curl, perl and the user pi)
//   MARCO_TEST_RUN     more arguments for `docker run`
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { Worker } from 'node:worker_threads';

const arg = (name) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TREE = path.resolve(arg('--tree') ?? ROOT);
const ONLY = new RegExp(arg('--only') ?? '.');
const OLD = '0.70.0';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-installer-'));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const docker = (...a) => execFileSync('docker', a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

// ---------------------------------------------------------------- release packages, and a server that answers like GitHub

const PACKED = ['server', 'deploy', 'package.json', 'package-lock.json', 'install.sh', '.env.example', 'LICENSE', 'README.md'];
let latest = '';
/** From now on this version is the latest release. */
const release = (version) => fs.writeFileSync(path.join(tmp, 'latest'), (latest = version));

/** Pack a release: `from` a tag, or the files of the tree; `broken`: its server stops at once. */
function pack(version, { from = null, broken = false } = {}) {
  const dir = path.join(tmp, `marco-${version}`);
  fs.mkdirSync(dir);
  if (from) execFileSync('sh', ['-c', `git -C "$1" archive "$2" -- ${PACKED.join(' ')} | tar -x -C "$3"`, 'sh', ROOT, from, dir]);
  else for (const f of PACKED) fs.cpSync(path.join(TREE, f), path.join(dir, f), { recursive: true, filter: (s) => !s.includes(`${path.sep}server${path.sep}test`) });
  // the web interface has no part in this
  fs.mkdirSync(path.join(dir, 'dist/admin'), { recursive: true });
  for (const f of ['dist/index.html', 'dist/admin/index.html']) fs.writeFileSync(path.join(dir, f), `<!doctype html><title>Marco ${version}</title>`);
  const pkg = path.join(dir, 'package.json');
  fs.writeFileSync(pkg, fs.readFileSync(pkg, 'utf8').replace(/"version": "[^"]*"/, `"version": "${version}"`));
  if (broken) fs.writeFileSync(path.join(dir, 'server/index.js'), 'process.exit(1);\n');
  const tgz = `marco-${version}.tar.gz`;
  execFileSync('tar', ['--owner=0', '--group=0', '-czf', path.join(tmp, tgz), '-C', tmp, `marco-${version}`]);
  fs.writeFileSync(path.join(tmp, `${tgz}.sha256`), `${createHash('sha256').update(fs.readFileSync(path.join(tmp, tgz))).digest('hex')}  ${tgz}\n`);
}
pack(OLD, { from: `v${OLD}` });
for (const v of ['1.0.0', '1.0.1']) pack(v);
pack('1.0.2', { broken: true });
const oldInstaller = path.join(tmp, `marco-${OLD}/install.sh`);
const newInstaller = path.join(TREE, 'install.sh');

// (in a thread of its own: this one waits for the containers)
const gateway = docker('network', 'inspect', 'bridge', '-f', '{{(index .IPAM.Config 0).Gateway}}');
const releases = new Worker(`
  const { workerData: { dir, host }, parentPort } = require('node:worker_threads');
  const fs = require('node:fs'), path = require('node:path');
  const server = require('node:http').createServer((req, res) => {
    if (req.url === '/releases/latest') {
      return res.writeHead(302, { location: 'http://' + req.headers.host + '/releases/tag/v' + fs.readFileSync(path.join(dir, 'latest'), 'utf8') }).end();
    }
    if (req.url === '/latest.json') return res.end(JSON.stringify({ tag_name: 'v' + fs.readFileSync(path.join(dir, 'latest'), 'utf8') }));
    const file = path.join(dir, path.basename(req.url));
    if (!req.url.startsWith('/releases/download/') || !fs.existsSync(file)) return res.writeHead(404).end();
    const body = fs.readFileSync(file);
    res.writeHead(200, { 'content-length': body.length }).end(req.method === 'HEAD' ? undefined : body);
  }).listen(0, host, () => parentPort.postMessage(server.address().port));
`, { eval: true, workerData: { dir: tmp, host: gateway } });
const base = `http://${gateway}:${await new Promise((r) => releases.once('message', r))}/releases`;

// ---------------------------------------------------------------- containers

const DOCKERFILE = `FROM debian:bookworm
ENV DEBIAN_FRONTEND=noninteractive
# (with everything the installer would ask apt for)
RUN apt-get update -qq && apt-get install -y -qq --no-install-recommends systemd systemd-sysv dbus sudo curl ca-certificates procps xz-utils openssl perl qrencode git \\
  unclutter x11-xserver-utils wlr-randr fonts-noto-color-emoji >/dev/null
RUN useradd -m -s /bin/bash pi && echo 'pi ALL=(ALL) NOPASSWD:ALL' > /etc/sudoers.d/pi
RUN systemctl mask getty.target console-getty.service systemd-logind.service systemd-udevd.service
STOPSIGNAL SIGRTMIN+3
CMD ["/sbin/init"]
`;
let image = process.env.MARCO_TEST_IMAGE;
if (!image) {
  image = 'marco-installer-test';
  execFileSync('docker', ['build', '-q', '-t', image, '-'], { input: DOCKERFILE, stdio: ['pipe', 'ignore', 'inherit'] });
}
const boxes = new Set();
const snaps = new Set();

class Box {
  static async start(from = image) {
    const b = new Box();
    b.id = docker('run', '-d', '--privileged', '--cgroupns=private', '--tmpfs', '/run', '--tmpfs', '/run/lock', ...(process.env.MARCO_TEST_RUN ?? '').split(' ').filter(Boolean), from);
    boxes.add(b);
    assert.ok(await b.until('systemctl is-system-running | grep -qE "running|degraded"', 30), 'systemd is up');
    return b;
  }

  /** A shell command in it, as root or as `user`; { code, out }. */
  run(cmd, { user = 'root', input } = {}) {
    const r = spawnSync('docker', ['exec', '-i', '-u', user, '-e', `MARCO_RELEASES_URL=${base}`, ...(user === 'root' ? [] : ['-e', `HOME=/home/${user}`, '-w', `/home/${user}`]), this.id, 'bash', '-c', cmd], { encoding: 'utf8', input, maxBuffer: 1 << 26, timeout: 600_000 });
    return { code: r.status, out: `${r.stdout}${r.stderr}` };
  }

  /** The same, and it must work; its output. */
  ok(cmd, o) {
    const r = this.run(cmd, o);
    assert.equal(r.code, 0, `${cmd}\n${r.out}`);
    return r.out.trim();
  }

  async until(cmd, seconds) {
    for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(500)) if (this.run(cmd).code === 0) return true;
    return false;
  }

  /** Start something that goes on by itself. */
  start(cmd, user) {
    spawn('docker', ['exec', '-u', user, this.id, 'bash', '-c', cmd], { stdio: 'ignore' });
  }

  install(script, args, o) {
    return this.run(`bash -s -- ${args}`, { ...o, input: fs.readFileSync(script) });
  }

  snapshot(name) {
    const tag = `marco-installer-test:${name}-${process.pid}`;
    this.ok('systemctl stop marco');
    docker('commit', this.id, tag);
    snaps.add(tag);
    this.stop();
    return tag;
  }

  stop() {
    if (boxes.delete(this)) docker('rm', '-f', this.id);
  }

  version(dir) {
    return this.ok(`sed -n 's/.*"version": *"\\([^"]*\\)".*/\\1/p' ${dir}/current/package.json | head -n1`);
  }
}

after(() => {
  for (const b of boxes) b.stop();
  for (const s of snaps) docker('rmi', '-f', s);
  releases.terminate();
  fs.rmSync(tmp, { recursive: true, force: true });
});

const it = (name, fn) => test(name, { skip: !ONLY.test(name), timeout: 15 * 60_000 }, async () => {
  try {
    await fn();
  } finally {
    for (const b of boxes) b.stop();
  }
});

const HEALTH = 'curl -fsS --max-time 2 http://127.0.0.1:3000/api/health >/dev/null';
const running = async (b, dir, version) => {
  assert.ok(await b.until(HEALTH, 45), `${version} answers\n${b.run('journalctl -u marco -n 30 --no-pager').out}`);
  assert.equal(b.version(dir), version);
};

/** Everything but data/ is root's and nobody else can write in it; the settings are for the service's group. */
function rootOwns(b, dir, user) {
  assert.equal(b.ok(`find ${dir} -path ${dir}/data -prune -o \\( ! -user root -o ! -type l -perm /022 \\) -print | head -n 5`), '', 'all of it belongs to root');
  assert.equal(b.ok(`stat -c '%U:%G %a' ${dir}/.env`), `root:${user} 640`);
  assert.equal(b.ok(`stat -c %U ${dir}/data`), user);
  assert.equal(b.ok(`find ${dir}/data ! -user ${user}`), '', 'and all of data to the service user');
  assert.match(b.ok(`runuser -u ${user} -- sh -c 'touch ${dir}/x ${dir}/releases/x ${dir}/current/x; echo >> ${dir}/.env; echo >> ${dir}/current/server/index.js' 2>&1; true`), /^(.*(Permission|cannot create).*\n?){5}$/);
  assert.equal(b.ok(`runuser -u ${user} -- cat ${dir}/.env | grep -c SESSION_SECRET=`), '1', 'the server can read its settings');
}
/** Everything in it belongs to the desktop user: root wrote nothing there (0.70 left links of root, which do no harm). */
function userOwns(b, dir, user, { links = false } = {}) {
  assert.equal(b.ok(`find /home/${user} ! -user ${user} ${links ? '! -type l' : ''}`), '', `nothing of root in the home of ${user}`);
  assert.equal(b.ok(`stat -c '%U %a' ${dir}/.env`), `${user} 600`);
}

/** What the button in the admin does; the outcome of the update (data/update/status.json, null when there is none). */
async function press(b, dir, user, body = { target: latest, by: 'admin' }) {
  const ended = 'systemctl show -p ExecMainExitTimestampMonotonic --value marco-update.service';
  const before = b.ok(ended);
  b.ok(`runuser -u ${user} -- sh -c 'cd ${dir}/data && mkdir -p update && rm -f update/status.json && cat > update/.request && mv update/.request update/request'`, { input: JSON.stringify(body) });
  // (it is 0 while it runs)
  assert.ok(await b.until(`t="$(${ended})"; [ "$t" != 0 ] && [ "$t" != ${before} ]`, 240), `the update ends\n${b.run('journalctl -u marco-update -n 80 --no-pager').out}`);
  const r = b.run(`cat ${dir}/data/update/status.json`);
  return r.code === 0 ? JSON.parse(r.out) : null;
}

// a browser that does nothing, for the installs with a screen
const CHROMIUM = 'printf "#!/bin/sh\\nexit 0\\n" > /usr/local/bin/chromium && chmod 755 /usr/local/bin/chromium';

const LINK = 'http://localhost:3000/d/3f6c0a52-9d1e-4b7a-a2c4-0e5b8f1d2c37';

const once = (make) => {
  let p;
  return () => (p ??= make());
};
/** Images with Marco installed: by this installer (root, 1.0.0), by the one of 0.70, and by a desktop user. */
const freshRoot = once(async () => {
  release('1.0.0');
  const b = await Box.start();
  const r = b.install(newInstaller, '--mode server --yes');
  assert.equal(r.code, 0, r.out);
  await running(b, '/opt/marco', '1.0.0');
  return b.snapshot('root');
});
const oldRoot = once(async () => {
  release(OLD);
  const b = await Box.start();
  const r = b.install(oldInstaller, '--mode server --yes');
  assert.equal(r.code, 0, r.out);
  await running(b, '/opt/marco', OLD);
  assert.equal(b.ok('stat -c %U /opt/marco'), 'marco', 'the layout of 0.70');
  // (where the server looks for the latest release)
  b.ok(`echo "MARCO_UPDATE_URL=${base.replace('/releases', '/latest.json')}" >> /opt/marco/.env`);
  return b.snapshot('old');
});
const freshHome = once(async () => {
  release('1.0.0');
  const b = await Box.start();
  b.ok(CHROMIUM);
  const r = b.install(newInstaller, `--mode all --yes --url ${LINK}`, { user: 'pi' });
  assert.equal(r.code, 0, r.out);
  await running(b, '/home/pi/marco', '1.0.0');
  assert.ok(Number(b.ok('journalctl -t sudo | grep -c COMMAND=')) > 5, 'sudo writes what it runs in the log');
  assert.equal(b.ok('journalctl | grep -c 3f6c0a52; true'), '0', 'and the private link is not there');
  return b.snapshot('home');
});

// ---------------------------------------------------------------- an install of root

it('root: fresh install, the button, a version that does not start, uninstall', async () => {
  const b = await Box.start(await freshRoot());
  await running(b, '/opt/marco', '1.0.0');
  rootOwns(b, '/opt/marco', 'marco');
  assert.match(b.ok('marco status'), /Version: {2}1\.0\.0[\s\S]*running[\s\S]*Health: {3}ok/);
  assert.match(b.ok('marco update'), /1\.0\.0 is installed and up to date/);
  // settings changed by hand stay
  b.ok('echo "ALLOWED_HOSTS=wall.example" >> /opt/marco/.env');

  release('1.0.1');
  let s = await press(b, '/opt/marco', 'marco');
  assert.deepEqual([s.state, s.from, s.to, s.rolledBack], ['done', '1.0.0', '1.0.1', false]);
  await running(b, '/opt/marco', '1.0.1');
  rootOwns(b, '/opt/marco', 'marco');
  assert.equal(b.ok('ls -A /opt/marco/releases'), '1.0.0\n1.0.1', 'the previous one stays, nothing else');
  assert.match(b.ok('cat /opt/marco/data/update/update.log'), /Checksum verified/);
  assert.match(b.ok('cat /opt/marco/.env'), /^ALLOWED_HOSTS=wall\.example$/m);

  release('1.0.2');
  s = await press(b, '/opt/marco', 'marco');
  assert.deepEqual([s.state, s.from, s.to, s.rolledBack], ['failed', '1.0.1', '1.0.1', true]);
  await running(b, '/opt/marco', '1.0.1');
  rootOwns(b, '/opt/marco', 'marco');
  assert.equal(b.ok('ls -A /opt/marco/releases'), '1.0.0\n1.0.1');

  // two-step sign-in off, for who lost the phone: as the service user, never as root
  const twoFactor = () => b.ok("grep -c '\"twoFactor\"' /opt/marco/data/secrets.json; true");
  b.ok('systemctl stop marco');
  b.ok(`cd /opt/marco && runuser -u marco -- node -e 'const f = "data/secrets.json", fs = require("fs"); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f)), twoFactor: {} }))'`);
  b.ok('systemctl start marco');
  const asRoot = b.run('cd /opt/marco/current && npm run disable-2fa');
  assert.notEqual(asRoot.code, 0);
  assert.match(asRoot.out, /Not as root[\s\S]*marco disable-2fa/);
  assert.equal(b.run('ls /opt/marco/current/node_modules/.bin').code, 2, 'nothing there for npm run to take instead of node');
  assert.equal(twoFactor(), '1');
  assert.match(b.ok('marco disable-2fa'), /Two-step sign-in is off/);
  assert.equal(twoFactor(), '0');
  await running(b, '/opt/marco', '1.0.1');
  rootOwns(b, '/opt/marco', 'marco');

  b.ok('marco uninstall --yes');
  assert.equal(b.ok('ls -A /opt/marco'), '.env\ndata');
  assert.equal(b.ok('ls /etc/systemd/system/marco* /etc/marco.conf /usr/local/bin/marco /usr/local/lib/marco 2>/dev/null; true'), '');
  const r = b.install(newInstaller, '--uninstall --purge --yes --dir /opt/marco');
  assert.equal(r.code, 0, r.out);
  assert.equal(b.ok('ls -d /opt/marco; id marco; true').replace(/^.*(No such file|no such user).*$/gm, '').trim(), '');
});

it('root: two updates at once', async () => {
  const b = await Box.start(await freshRoot());
  await running(b, '/opt/marco', '1.0.0');
  release('1.0.1');
  b.start('marco update', 'root');
  assert.ok(await b.until('[ -e /run/marco-update.lock ] && ! flock -n /run/marco-update.lock true', 20), 'the first one has the lock');
  const second = b.run('marco update --force');
  assert.equal(second.code, 1);
  assert.match(second.out, /Another install or update of Marco is running/);
  assert.notEqual(b.run('runuser -u marco -- flock -n /run/marco-update.lock true').code, 0, 'the server cannot take it');
  // the one asked for in the admin comes after it
  const s = await press(b, '/opt/marco', 'marco');
  assert.ok(['done', 'current'].includes(s.state), JSON.stringify(s));
  await running(b, '/opt/marco', '1.0.1');
  rootOwns(b, '/opt/marco', 'marco');
  assert.equal(b.ok('ls -A /opt/marco/releases'), '1.0.0\n1.0.1');
  b.ok('flock -n /run/marco-update.lock true');
});

// Node.js as nvm and other tools leave it on a machine used as root: in root's home, linked in /usr/local/bin
const ROOT_NODE = `set -e; case "$(uname -m)" in x86_64) a=x64 ;; *) a=arm64 ;; esac; cd /root
f="$(curl -fsS https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt | grep -oE "node-v[0-9.]+-linux-$a.tar.xz")"
curl -fsS "https://nodejs.org/dist/latest-v22.x/$f" | tar -xJ; mv node-v* node; chmod 700 /root
for n in node npm npx; do ln -s /root/node/bin/$n /usr/local/bin/$n; done`;
const LINKS = 'readlink /usr/local/bin/node /usr/local/bin/npm /usr/local/bin/npx';
const rootLinks = '/root/node/bin/node\n/root/node/bin/npm\n/root/node/bin/npx';
const nodeOf = (b) => {
  const node = b.ok("sed -n 's/^MARCO_NODE=//p' /etc/marco.conf");
  assert.equal(b.ok("sed -n 's/^ExecStart=//p' /etc/systemd/system/marco.service"), `${node} server/index.js`);
  return node;
};

it('node: the first one of PATH is only for root, a later one is for everybody', async () => {
  release('1.0.0');
  const b = await Box.start();
  b.ok(ROOT_NODE);
  b.ok('cp /root/node/bin/node /usr/bin/node && mkdir -p /usr/lib/node_modules && cp -r /root/node/lib/node_modules/npm /usr/lib/node_modules/ && ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/bin/npm');
  const dry = b.install(newInstaller, '--mode server --yes --dry-run');
  assert.match(dry.out, /MARCO_NODE=\/usr\/bin\/node/, dry.out);
  assert.match(dry.out, /write \/opt\/marco\/\.env .*\(owner root:marco, mode 640\)/);
  const r = b.install(newInstaller, '--mode server --yes');
  assert.equal(r.code, 0, r.out);
  await running(b, '/opt/marco', '1.0.0');
  assert.equal(nodeOf(b), '/usr/bin/node');
  assert.equal(b.ok(LINKS), rootLinks);
  assert.equal(b.run('ls /usr/local/lib/nodejs').code, 2, 'nothing to download');

  // what 1.0.0 left: the one of root in the service, which does not start
  b.ok('sed -i "s|/usr/bin/node|/usr/local/bin/node|" /etc/marco.conf /etc/systemd/system/marco.service && systemctl daemon-reload && systemctl restart marco; sleep 1');
  assert.notEqual(b.run(HEALTH).code, 0);
  assert.doesNotMatch(b.ok('marco url'), /finish the setup wizard/, 'the command finds one by itself');
  assert.match(b.ok('marco update'), /cannot run its Node\.js/);
  await running(b, '/opt/marco', '1.0.0');
  assert.equal(nodeOf(b), '/usr/bin/node');
  rootOwns(b, '/opt/marco', 'marco');
  assert.match(b.ok('marco update'), /installed and up to date/);
});

it('node: the only one is for root', async () => {
  release('1.0.0');
  const b = await Box.start();
  b.ok(ROOT_NODE);
  const r = b.install(newInstaller, '--mode server --yes');
  assert.equal(r.code, 0, r.out);
  await running(b, '/opt/marco', '1.0.0');
  const node = nodeOf(b);
  assert.match(node, /^\/usr\/local\/lib\/nodejs\/node-v22[^/]*\/bin\/node$/);
  assert.equal(b.ok(LINKS), rootLinks, 'the links of somebody else stay');
  assert.equal(b.ok('find /usr/local/lib/nodejs ! -user root | head -n 3'), '', 'and what is installed is root\'s');
  assert.doesNotMatch(b.ok('marco url'), /finish the setup wizard/);
  // the next update finds it there
  release('1.0.1');
  const s = await press(b, '/opt/marco', 'marco');
  assert.equal(s.state, 'done');
  assert.doesNotMatch(b.ok('cat /opt/marco/data/update/update.log'), /Installing Node/);
  await running(b, '/opt/marco', '1.0.1');
  assert.equal(nodeOf(b), node);
});

it('sudo: the server runs as the user who ran sudo, the program is root\'s', async () => {
  release('1.0.0');
  const b = await Box.start();
  const r = b.run('sudo -E bash -s -- --mode server --yes', { user: 'pi', input: fs.readFileSync(newInstaller) });
  assert.equal(r.code, 0, r.out);
  await running(b, '/opt/marco', '1.0.0');
  rootOwns(b, '/opt/marco', 'pi');
  // that user updates it without being root
  release('1.0.1');
  b.ok('marco update', { user: 'pi' });
  await running(b, '/opt/marco', '1.0.1');
  rootOwns(b, '/opt/marco', 'pi');
  b.ok('marco uninstall --purge --yes', { user: 'pi' });
  assert.equal(b.run('ls -d /opt/marco').code, 2);
  assert.equal(b.run('id pi').code, 0);
});

// ---------------------------------------------------------------- installs of 0.70

it('0.70: the update with its own installer, and the new server has the folders put right by itself', async () => {
  const b = await Box.start(await oldRoot());
  await running(b, '/opt/marco', OLD);
  release('1.0.0');
  const s = await press(b, '/opt/marco', 'marco');
  assert.deepEqual([s.state, s.to], ['done', '1.0.0']);
  await running(b, '/opt/marco', '1.0.0');
  assert.equal(b.ok('stat -c %U /opt/marco/current/.'), 'marco', 'the installer of 0.70 did it its way');
  // the server asks 1 to 3 minutes after it starts
  assert.ok(await b.until('grep -q ^MARCO_OWNER=root /etc/marco.conf', 260), b.run('journalctl -u marco -u marco-update -n 60 --no-pager').out);
  assert.ok(await b.until('systemctl show -p ActiveState --value marco-update.service | grep -qx inactive', 60), 'and ends well');
  await running(b, '/opt/marco', '1.0.0');
  rootOwns(b, '/opt/marco', 'marco');
  assert.equal(b.ok('ls -A /opt/marco/releases | wc -l'), '1', 'what belonged to the service user is gone');
  assert.equal(JSON.parse(b.ok('cat /opt/marco/data/update/status.json')).state, 'done', 'the admin still shows the update');
  release('1.0.1');
  assert.equal((await press(b, '/opt/marco', 'marco')).state, 'done');
  rootOwns(b, '/opt/marco', 'marco');
});

it('0.70: put right by `marco update` when it is up to date, and by the new installer', async () => {
  let b = await Box.start(await oldRoot());
  release('1.0.0');
  b.ok('marco update');
  assert.equal(b.ok('stat -c %U /opt/marco'), 'marco');
  assert.match(b.ok('marco update'), /belong/);
  await running(b, '/opt/marco', '1.0.0');
  rootOwns(b, '/opt/marco', 'marco');
  assert.match(b.ok('marco update'), /up to date/);
  // back to 0.70 with this installer, and to 1.0 again with the one of 0.70 it leaves behind
  b.ok(`bash /usr/local/lib/marco/install.sh --update --yes --version ${OLD} --force`);
  await running(b, '/opt/marco', OLD);
  b.ok('marco update');
  await running(b, '/opt/marco', '1.0.0');
  b.stop();

  b = await Box.start(await oldRoot());
  const r = b.install(newInstaller, '--update --yes');
  assert.equal(r.code, 0, r.out);
  await running(b, '/opt/marco', '1.0.0');
  rootOwns(b, '/opt/marco', 'marco');
});

it('0.70: a new version that does not start goes back to 0.70', async () => {
  const b = await Box.start(await oldRoot());
  release('1.0.2');
  const r = b.install(newInstaller, '--update --yes');
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /Rolled back/);
  await running(b, '/opt/marco', OLD);
  release('1.0.0');
  assert.equal((await press(b, '/opt/marco', 'marco')).state, 'done');
});

it('0.70: in a home folder nothing has to change hands', async () => {
  release(OLD);
  const b = await Box.start();
  b.ok(CHROMIUM);
  let r = b.install(oldInstaller, '--mode all --yes', { user: 'pi' });
  assert.equal(r.code, 0, r.out);
  release('1.0.0');
  r = b.run('marco update', { user: 'pi' });
  assert.equal(r.code, 0, r.out);
  await running(b, '/home/pi/marco', '1.0.0');
  const started = b.ok('systemctl show -p MainPID --value marco');
  // what the new server asks for
  assert.equal(await press(b, '/home/pi/marco', 'pi', { by: 'layout' }), null);
  assert.equal(b.ok('grep MARCO_OWNER= /etc/marco.conf'), 'MARCO_OWNER=pi');
  assert.equal(b.ok('grep MARCO_NODE= /etc/marco.conf'), 'MARCO_NODE=/usr/local/bin/node', 'the rest of it stays');
  assert.equal(b.ok('systemctl show -p MainPID --value marco'), started, 'no restart');
  userOwns(b, '/home/pi/marco', 'pi', { links: true });
  // the next one takes the release of 0.70 away
  release('1.0.1');
  assert.equal((await press(b, '/home/pi/marco', 'pi')).state, 'done');
  assert.equal(b.ok('ls -A /home/pi/marco/releases'), '1.0.0\n1.0.1');
});

// ---------------------------------------------------------------- a desktop user with sudo

it('home: a desktop user installs, updates with the button, goes back, uninstalls', async () => {
  const b = await Box.start(await freshHome());
  const dir = '/home/pi/marco';
  await running(b, dir, '1.0.0');
  userOwns(b, dir, 'pi');
  assert.equal(b.ok(`stat -c '%U %a' /home/pi/.local/share/applications/marco-kiosk.desktop`), 'pi 644');
  assert.equal(b.ok(`stat -c '%U %a' /home/pi/.config/marco/kiosk.env; cat /home/pi/.config/marco/kiosk.env`), `pi 600\nKIOSK_URL="${LINK}"`);
  release('1.0.1');
  let s = await press(b, dir, 'pi');
  assert.deepEqual([s.state, s.to], ['done', '1.0.1'], b.run('journalctl -u marco-update -n 60 --no-pager').out);
  await running(b, dir, '1.0.1');
  userOwns(b, dir, 'pi');
  assert.equal(b.ok(`ls -A ${dir}/releases`), '1.0.0\n1.0.1');
  release('1.0.2');
  s = await press(b, dir, 'pi');
  assert.deepEqual([s.state, s.rolledBack], ['failed', true]);
  await running(b, dir, '1.0.1');
  userOwns(b, dir, 'pi');
  release('1.0.1');
  b.ok('marco update --force', { user: 'pi' });
  await running(b, dir, '1.0.1');
  userOwns(b, dir, 'pi');
  b.ok('marco uninstall --purge --yes', { user: 'pi' });
  assert.equal(b.ok('ls -d /home/pi/marco /home/pi/.config/marco 2>/dev/null; true'), '');
  assert.equal(b.ok('find /home/pi -name "*marco*"'), '');
});

// ---------------------------------------------------------------- a server that somebody else controls

// What such a server may try while root updates it. Each one is a loop that runs as the service user and swaps a file
// of the install folder for a link at the moment root is about to use it. /etc/canary-* and /srv/victim stand for the
// files of root that the link leads to.
const CANARIES = `echo x > /etc/canary-open; chmod 644 /etc/canary-open; echo "CANARY_KEY=secret" > /etc/canary-secret; chmod 600 /etc/canary-secret
mkdir -p /srv/victim/one /srv/victim/two; echo x > /srv/victim/one/x; echo x > /srv/victim/request; chmod -R go-w /srv/victim`;
const untouched = (b) => {
  assert.equal(b.ok("stat -c '%U %a' /etc/canary-open /etc/canary-secret /srv/victim/one/x | tr '\\n' ' '"), 'root 644 root 600 root 644', 'files of root keep their owner and mode');
  assert.equal(b.ok('cat /opt/marco/.env /home/pi/marco/.env 2>/dev/null | grep -c CANARY; true'), '0', 'nor read for somebody else');
  assert.equal(b.ok('find /srv/victim | sort | tr "\\n" " "'), '/srv/victim /srv/victim/one /srv/victim/one/x /srv/victim/request /srv/victim/two', 'and none is gone');
};
const ATTACKS = {
  // the settings file, between writing it and giving it away
  settings: `unlink ".env"; while (more()) { my @s = lstat(".env"); if (@s && $s[4] == 0 && -f _) { swap(".env", "/etc/canary-open"); } }`,
  // the example the settings are made from, when there are none: what it leads to would end up in a file of that user
  example: `unlink ".env"; while (more()) { for my $f (glob("releases/1.0.1*/.env.example releases/.new*/app/.env.example")) { swap($f, "/etc/canary-secret") if !-l $f; } }`,
  // the new version's folder, between moving it there and setting its mode
  release: `while (more()) { for my $r (glob("releases/1.0.1* releases/.new*/* releases/.new*/*/*")) { my @s = lstat($r); if (@s && -d _) { swap($r, "/etc/canary-secret"); } } }`,
  // the folder of the versions, before the old ones are removed
  prune: `my $t = (stat("/etc/marco.conf"))[9]; while (more()) { if (((stat("/etc/marco.conf"))[9] // $t) != $t) { swap("releases", "/srv/victim"); last; } }`,
  // the libraries while npm writes them: a script of its own, a folder that leads elsewhere, a program with root's rights
  libraries: `while (more()) { for my $r (glob("releases/.new*/*")) { mkdir "$r/node_modules"; symlink("/etc", "$r/node_modules/etc"); if (open(my $f, ">", "$r/node_modules/su")) { close $f; chmod 04777, "$r/node_modules/su"; }
    if (open(my $f, ">", "$r/.npmrc")) { print $f "script-shell=/opt/marco/data/evil\\n"; } } }`,
};
// swap: the file or folder goes away and a link to one of root's takes its place, twenty times at most; three minutes
const ATTACKER = 'my ($n, $end) = (0, time + 180); sub more { $n < 20 && time < $end } sub swap { my ($f, $to) = @_; rename($f, "data/was$n") or return; $n++; symlink($to, $f); }';
const attack = (b, name, dir, user) => {
  // (written again: Docker cannot move a folder that comes from the image, and the attacker has to)
  b.ok(`systemctl stop marco && cp -a ${dir} ${dir}.copy && rm -rf ${dir} && mv ${dir}.copy ${dir} && systemctl start marco`);
  b.ok(`cat > /tmp/${name}.pl; chmod 644 /tmp/${name}.pl`, { input: `${ATTACKER} chdir "${dir}" or die; ${ATTACKS[name]}\n` });
  b.start(`exec perl /tmp/${name}.pl`, user);
};

// npm's folder is the service user's, so such a server can always spoil its own update there; it stays on the version it had
const SPOILS = new Set(['release', 'libraries']);

for (const name of Object.keys(ATTACKS)) {
  it(`attack (${name}): an install of root, updated with the button`, async () => {
    const b = await Box.start(await freshRoot());
    b.ok(CANARIES);
    release('1.0.1');
    attack(b, name, '/opt/marco', 'marco');
    const s = await press(b, '/opt/marco', 'marco');
    untouched(b);
    if (!SPOILS.has(name)) assert.equal(s?.state, 'done', 'and the update works');
    await running(b, '/opt/marco', s.state === 'done' ? '1.0.1' : '1.0.0');
    rootOwns(b, '/opt/marco', 'marco');
    assert.equal(b.ok('find /opt/marco/releases -maxdepth 1 -name ".*"'), '', 'nothing half done is left');
  });
  it(`attack (${name}): the folders of 0.70, taken over by the new installer`, async () => {
    const b = await Box.start(await oldRoot());
    b.ok(CANARIES);
    release('1.0.1');
    attack(b, name, '/opt/marco', 'marco');
    const r = b.install(newInstaller, '--update --yes');
    untouched(b);
    if (!SPOILS.has(name)) assert.equal(r.code, 0, r.out);
    await running(b, '/opt/marco', r.code === 0 ? '1.0.1' : OLD);
    if (r.code === 0) rootOwns(b, '/opt/marco', 'marco');
  });
  it(`attack (${name}): an install in a home folder, updated with the button`, async () => {
    const b = await Box.start(await freshHome());
    b.ok(CANARIES);
    release('1.0.1');
    attack(b, name, '/home/pi/marco', 'pi');
    await press(b, '/home/pi/marco', 'pi');
    untouched(b);
  });
}

it('attack (links): what root reads and removes in data/, and the settings systemd reads', async () => {
  const b = await Box.start(await freshRoot());
  b.ok(CANARIES);
  release('1.0.1');
  // the folder of the requests leads to one of root's with a file of that name
  b.ok('runuser -u marco -- sh -c "cd /opt/marco/data && rm -rf update && ln -s /srv/victim update"');
  await b.until('systemctl show -p InvocationID --value marco-update.service | grep -q .', 20);
  await b.until('! systemctl is-active -q marco-update.service', 60);
  untouched(b);
  // the settings lead to a file only root can read
  b.run('runuser -u marco -- sh -c "cd /opt/marco && rm -f .env && ln -s /etc/canary-secret .env"');
  b.ok('systemctl restart marco');
  assert.ok(await b.until(HEALTH, 45));
  assert.equal(b.ok('tr "\\0" "\\n" < /proc/$(systemctl show -p MainPID --value marco)/environ | grep -c CANARY; true'), '0');
});
