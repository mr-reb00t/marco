// The step of .github/workflows/release.yml that publishes a release, run with a gh that only writes down what it is
// asked: which tags become the latest release, the one that homes install (install.sh and server/updates.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const hasTools = spawnSync('bash', ['-c', 'command -v sha256sum']).status === 0;

/** The commands of the step "Publish". */
const script = (() => {
  const lines = fs.readFileSync(path.join(ROOT, '.github/workflows/release.yml'), 'utf8').split('\n');
  const from = lines.indexOf('        run: |', lines.indexOf('      - name: Publish')) + 1;
  const to = lines.findIndex((l, i) => i > from && l && !l.startsWith('          '));
  return lines.slice(from, to).join('\n');
})();

function publish(tag, { exists = false } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marco-publish-'));
  try {
    const v = tag.slice(1);
    fs.mkdirSync(path.join(dir, 'release'));
    for (const f of [`marco-${v}.tar.gz`, 'install.sh', 'proxmox-lxc.sh']) {
      fs.writeFileSync(path.join(dir, 'release', f), f);
      fs.writeFileSync(path.join(dir, 'release', `${f}.sha256`), `${crypto.createHash('sha256').update(f).digest('hex')}  ${f}\n`);
    }
    fs.mkdirSync(path.join(dir, 'bin'));
    fs.writeFileSync(path.join(dir, 'bin/gh'), `#!/bin/sh\necho "$*" >> "${dir}/log"\n[ "$2" != view ] || exit ${exists ? 0 : 1}\n`, { mode: 0o755 });
    // (as GitHub runs it: bash -e)
    const r = spawnSync('bash', ['-e', '-c', script], { cwd: dir, encoding: 'utf8', env: { PATH: `${dir}/bin:${process.env.PATH}`, GITHUB_REF_NAME: tag } });
    assert.equal(r.status, 0, r.stderr);
    return fs.readFileSync(path.join(dir, 'log'), 'utf8').trim().split('\n').filter((l) => !l.startsWith('release view'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

test('publish: a tag with a "-" is a pre-release and never the latest one', { skip: !hasTools && 'needs bash and sha256sum' }, () => {
  const [final, ...rest] = publish('v1.0.0');
  assert.equal(rest.length, 0);
  assert.match(final, /^release create v1\.0\.0 .*release\/marco-1\.0\.0\.tar\.gz /);
  assert.doesNotMatch(final, /prerelease|latest/);
  const [rc] = publish('v1.1.0-rc.1');
  assert.match(rc, /^release create v1\.1\.0-rc\.1 /);
  assert.match(rc, / --prerelease --latest=false$/);
  // published again: what somebody had marked as latest stops being it before the files change
  assert.deepEqual(publish('v1.1.0-rc.1', { exists: true }).map((l) => l.split(' ').slice(0, 3).join(' ')), ['release edit v1.1.0-rc.1', 'release upload v1.1.0-rc.1']);
  assert.match(publish('v1.1.0-rc.1', { exists: true })[0], / --prerelease --latest=false$/);
  assert.deepEqual(publish('v1.0.0', { exists: true }).map((l) => l.split(' ')[1]), ['upload']);
});
