// What an old browser cannot even load: one regular expression with a lookbehind stops the whole file in Safari before
// 16.4, and an iPad that stays on iPadOS 15 shows a white admin and a black screen.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { needsConfirm } from '../core/canvasCore.js';
import { isGasValve } from '../core/haCore.js';
import { parseItem } from '../core/listsCore.js';
import { sanitizeFilename } from '../core/imageInfo.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
// loaded only to read the events of a pasted text, never when a page opens
const LATER = new Set(['server/core/eventText.js', 'server/core/eventTextLangs.js']);

test('no file a page loads has a lookbehind', () => {
  const bad = [];
  for (const dir of ['web', 'server/core']) {
    for (const f of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      const file = path.join(dir, f);
      if (!/\.(js|ts|tsx)$/.test(f) || LATER.has(file)) continue;
      const code = fs.readFileSync(path.join(root, file), 'utf8').replace(/^\s*(\/\/|\*).*$/gm, '');
      if (/\(\?<[=!]/.test(code)) bad.push(file);
    }
  }
  assert.deepEqual(bad, []);
});

test("the doorbell's window needs nothing newer than Chromium 93: it would cover the keyboard, the sheets and the announcements", () => {
  const css = fs.readFileSync(path.join(root, 'web/display/styles.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = (css.match(/[^{}]+\{[^{}]*\}/g) ?? []).filter((r) => /db-?win|--dbw-/.test(r));
  assert.ok(rules.length > 20);
  // :has() 105, translate / rotate / scale as properties 104, dvh 108, color-mix() 111, container queries 105
  assert.deepEqual(rules.filter((r) => /:has\(|[{;\s](translate|rotate|scale)\s*:|\d[dsl]v[hw]\b|color-mix\(|\dcq[wh]\b/.test(r)), []);
});

test('the words of doors, locks and gas are still told apart from those that only look like them', () => {
  const door = (name) => needsConfirm('switch', {}, '', name);
  for (const w of ['door', 'Front door', 'front-door', 'Lock', 'my lock', 'Schloss', 'Haustür', 'Tor', 'hof tor', 'Porta', 'La porta', 'Pany', 'brama', 'port 1', 'slot']) assert.equal(door(w), true, w);
  for (const w of ['outdoor light', 'Clock', 'block', 'geschlossen', 'Motor', 'Temperatur', 'Sports', 'Transport', 'Aportació', 'companys']) assert.equal(door(w), false, w);
  for (const w of ['Gas', 'el gas', 'Gashahn', 'gás', 'zawór gazu']) assert.equal(isGasValve('valve', {}, '', w), true, w);
  for (const w of ['Las Vegas', 'gasto', 'magas']) assert.equal(isGasValve('valve', {}, '', w), false, w);
});

test('hundred grams in Italian, and the names of uploaded files', () => {
  assert.deepEqual(parseItem('3 etti di prosciutto'), { text: 'prosciutto', qty: 300, unit: 'g' });
  assert.deepEqual(parseItem('prosciutto 1,5 etti'), { text: 'prosciutto', qty: 150, unit: 'g' });
  assert.equal(sanitizeFilename('..--Mi foto--.JPG'), 'mi-foto.jpg');
  assert.equal(sanitizeFilename('---.png'), 'foto.png');
});
