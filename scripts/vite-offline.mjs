// Vite plugin: what a display needs to start while the server is down (docs/ARCHITECTURE.md, "Starting without the
// server"):
//   - offline.json: every file of the display page of this build ({ v, build, entry, page, files }), read by the
//     Android app (apps/android), which keeps them itself
//   - sw.js: web/display/offline/worker.js with the same list, for browsers on https or localhost
// The list is found by following the names from the page: the files the page names, those they name, and so on. The
// admin and the family pages are not in it (only what they share with the display).
import crypto from 'node:crypto';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const WORKER = fileURLToPath(new URL('../web/display/offline/worker.js', import.meta.url));
const textOf = (f) => (f.type === 'chunk' ? f.code : typeof f.source === 'string' ? f.source : /\.(?:css|html)$/.test(f.fileName) ? Buffer.from(f.source).toString('utf8') : '');

/** The files of `bundle` the page `html` needs, itself left out: sorted paths from the root of the build. */
export function displayFiles(bundle, html = 'index.html') {
  const out = new Set();
  const names = Object.keys(bundle).filter((n) => n !== html && !n.endsWith('.html') && !n.endsWith('.map'));
  const todo = [html];
  while (todo.length) {
    const text = textOf(bundle[todo.pop()]);
    if (!text) continue;
    for (const n of names) {
      if (out.has(n) || !text.includes(n.split('/').pop())) continue;
      out.add(n);
      todo.push(n);
    }
  }
  return [...out].sort();
}

/** { v, build, entry, page, files } of a bundle, or null when it has no display page. */
export function offlineList(bundle, base = '/') {
  if (!bundle['index.html']) return null;
  const files = displayFiles(bundle).map((f) => base + f);
  const html = textOf(bundle['index.html']);
  const entry = /<script[^>]+type="module"[^>]+src="([^"]+)"/.exec(html)?.[1] ?? '';
  const build = crypto.createHash('sha256').update(html).update(files.join('\n')).digest('hex').slice(0, 16);
  return { v: 1, build, entry, page: '/pair', files };
}

export function offlineDisplay() {
  let base = '/';
  return {
    name: 'marco-offline-display',
    apply: 'build',
    enforce: 'post',
    configResolved(c) {
      base = c.base || '/';
    },
    generateBundle: {
      order: 'post',
      handler(_opts, bundle) {
        const list = offlineList(bundle, base);
        if (!list) return;
        this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(list) });
        this.emitFile({
          type: 'asset',
          fileName: 'sw.js',
          source: fs.readFileSync(WORKER, 'utf8')
            .replace("['__FILES__']", () => JSON.stringify(list.files))
            .replace('__BUILD__', list.build)
            .replace('__ENTRY__', list.entry),
        });
      },
    },
  };
}
