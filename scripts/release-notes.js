#!/usr/bin/env node
// Prints the CHANGELOG.md section of one version (the GitHub release notes):  node scripts/release-notes.js 0.3.0
import fs from 'node:fs';

const version = String(process.argv[2] || '').replace(/^v/, '');
if (!version) {
  console.error('usage: node scripts/release-notes.js <version>');
  process.exit(2);
}
const lines = fs.readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').split('\n');
const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
if (start < 0) {
  console.error(`CHANGELOG.md has no section for ${version}`);
  process.exit(1);
}
let end = lines.findIndex((l, i) => i > start && /^## \[/.test(l));
if (end < 0) end = lines.length;
// Drop link reference definitions ([0.3.0]: https://...) at the end of the file.
const body = lines.slice(start + 1, end).filter((l) => !/^\[[^\]]+\]: /.test(l)).join('\n').trim();
const install = [
  '',
  '### Install or update',
  '',
  '```sh',
  'curl -fsSL https://marcohome.app/install | bash',
  '```',
  '',
  'Already installed with the one-line installer: `marco update`. Docker: `docker compose pull && docker compose up -d`',
  `(\`ghcr.io/mr-reb00t/marco:${version}\`; up to 0.68 also run \`git pull\` once, for the new docker-compose.yml).`,
  `The tarball \`marco-${version}.tar.gz\` is what the installer downloads; its SHA-256 is in the \`.sha256\` file next to it.`,
  'To read the installer before running it, download `install.sh` and `install.sh.sha256` from this release and run',
  '`sha256sum -c install.sh.sha256`, then `bash install.sh`.',
  '',
  'Proxmox VE: in the host\'s shell, as root, this creates a Debian container with this release of Marco in it:',
  '',
  '```sh',
  `bash -c "$(curl -fsSL https://github.com/mr-reb00t/marco/releases/download/v${version}/proxmox-lxc.sh)"`,
  '```',
];
process.stdout.write(`${body}\n${install.join('\n')}\n`);
