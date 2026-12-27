#!/usr/bin/env node
// Pre-release check: fails while a repository URL placeholder (an OWNER account in a github.com URL) is still present in
// tracked files, while the Home Assistant app names another version (it starts from the image of that version), or while
// the version has no "What's new" for the admin or it lacks a language (release-news.mjs). Run before publishing a
// release or a fork:  npm run check:release
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { newsProblems } from './release-news.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const APP = 'homeassistant/app/marco/config.yaml';
const version = JSON.parse(read('package.json')).version;
const appVersion = /^version: "?([^"\s]+)"?$/m.exec(read(APP))?.[1];
if (appVersion !== version) {
  console.error(`check:release: ${APP} has version ${appVersion}, package.json has ${version}. Set both to the same.`);
  process.exit(1);
}

const news = newsProblems(version);
if (news.length) {
  console.error(`check:release: ${news.join('\ncheck:release: ')}`);
  process.exit(1);
}

const PLACEHOLDER = 'OWNER';
const PATTERN = `github\\.com/${PLACEHOLDER}/`;
let out = '';
try {
  out = execFileSync('git', ['grep', '-n', '-E', PATTERN, '--', '.', ':!scripts/check-release.js'], { encoding: 'utf8' });
} catch (err) {
  if (err.status === 1) {
    console.log('check:release: no placeholders left.');
    process.exit(0);
  }
  throw err;
}
console.error('check:release: replace the OWNER placeholder with the real GitHub owner in:\n');
console.error(out.trimEnd());
process.exit(1);
