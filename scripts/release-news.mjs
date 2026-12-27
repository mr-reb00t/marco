// The presentation of a version ("What's new", web/admin/news/<version>), as check-release.js and the tests ask for it:
// x.y.0 needs one, a patch has one or is listed in none.json; and each one is whole, in every language, with the list of
// changes that Marco Cloud shows (cloud/<language>.json).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGS } from '../server/core/lib/i18n.js';

const DIR = fileURLToPath(new URL('../web/admin/news/', import.meta.url));
/** Where the texts are and what kind each one is: two languages with the same shape have the same texts. */
const shape = (v) => (Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, shape(v[k])])) : typeof v);
const texts = (v) => (v && typeof v === 'object' ? Object.values(v).flatMap(texts) : [v]);

/** What is wrong with the presentation of `version`, in words ([] = nothing). */
export function newsProblems(version, dir = DIR) {
  const [x, y, patch] = version.split('-')[0].split('.');
  const own = path.join(dir, `${x}.${y}.${patch}`);
  const where = `web/admin/news/${x}.${y}.${patch}`;
  if (!fs.existsSync(own)) {
    if (patch === '0') return [`version ${version} has no presentation: add ${where} (CONTRIBUTING.md, "What's new")`];
    return JSON.parse(fs.readFileSync(path.join(dir, 'none.json'), 'utf8')).includes(`${x}.${y}.${patch}`)
      ? [] : [`version ${version} has no presentation: add ${where}, or write "${x}.${y}.${patch}" in web/admin/news/none.json if there is nothing to tell`];
  }
  // a patch may have only the list of changes of Marco Cloud
  const listOnly = patch !== '0' && fs.readdirSync(own).join() === 'cloud';
  if (listOnly) return textProblems(path.join(own, 'cloud'), `${where}/cloud`);
  const out = [];
  if (!fs.existsSync(path.join(own, 'slides.tsx'))) out.push(`${where}/slides.tsx is missing`);
  return [...out, ...textProblems(own, where), ...textProblems(path.join(own, 'cloud'), `${where}/cloud`)];
}

/** A file per language in `dir`, with the same texts in each. */
function textProblems(dir, where) {
  const out = [];
  let first = null;
  for (const lang of LANGS) {
    const file = path.join(dir, `${lang}.json`);
    if (!fs.existsSync(file)) {
      out.push(`${where}/${lang}.json is missing`);
      continue;
    }
    let v;
    try {
      v = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      out.push(`${where}/${lang}.json is not valid JSON: ${err.message}`);
      continue;
    }
    first ??= { lang, shape: JSON.stringify(shape(v)) };
    if (JSON.stringify(shape(v)) !== first.shape) out.push(`${where}/${lang}.json does not have the same texts as ${first.lang}.json`);
    if (texts(v).some((s) => typeof s !== 'string' || !s.trim())) out.push(`${where}/${lang}.json has an empty text`);
  }
  return out;
}
