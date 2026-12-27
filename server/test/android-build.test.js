// What guards the Android app's signing key and a screen's private link, in files no other test runs: the workflow that
// signs the app and the rules for moving the app's data to another device.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (p) => fs.readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

test('signing: actions by commit, the key in one job that writes nothing, dependencies checked', () => {
  const text = read('.github/workflows/android.yml');
  const uses = [...text.matchAll(/^\s*- uses: (\S+)/gm)].map((m) => m[1]);
  assert.ok(uses.length > 5);
  assert.deepEqual(uses.filter((u) => !/^[\w./-]+@[0-9a-f]{40}$/.test(u)), []);
  const jobs = Object.fromEntries(text.slice(text.indexOf('\njobs:\n') + 7).split(/^ {2}(?=[a-z]+:\n)/m).filter(Boolean).map((j) => [j.slice(0, j.indexOf(':')), j]));
  assert.deepEqual(Object.keys(jobs), ['debug', 'release', 'publish']);
  assert.deepEqual(Object.keys(jobs).filter((k) => jobs[k].includes('secrets.')), ['release']);
  assert.match(jobs.release, /^ {4}environment: android-release$/m);
  assert.deepEqual(Object.keys(jobs).filter((k) => /: write$/m.test(jobs[k])), ['publish']);
  for (const k of ['debug', 'release']) assert.match(jobs[k], /persist-credentials: false/);
  const checks = read('apps/android/gradle/verification-metadata.xml');
  assert.match(checks, /<verify-metadata>true</);
  assert.equal(/<trusted-artifacts>/.test(checks), false);
});

test('another device gets nothing of the app: every kind of storage is left out, the preferences too', () => {
  const rules = read('apps/android/app/src/main/res/xml/no_backup.xml');
  for (const way of ['cloud-backup', 'device-transfer']) {
    const block = new RegExp(`<${way}>(.*?)</${way}>`, 's').exec(rules)[1];
    assert.deepEqual([...block.matchAll(/<exclude domain="(\w+)" \/>/g)].map((m) => m[1]).sort(), ['database', 'external', 'file', 'root', 'sharedpref'], way);
    assert.equal(block.includes('<include'), false);
  }
});
