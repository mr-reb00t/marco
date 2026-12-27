// Imported right after base.ts by the display's entry file: inside another page the display runs only as the admin's own
// preview. A web widget's page can send its frame to this server's address, and the headers do not stop that everywhere
// (server/app.js frameGuard: browsers send no Sec-Fetch-Dest over plain http), so the page looks for itself.
//   - the preview (?preview=1): framed by a page of /admin (the setup wizard too) that is itself not inside a screen.
//     When the admin is on another origin than the screens (Marco Cloud), its address cannot be read: that page is the one
//     the server named in frame-ancestors, or the browser would have refused the frame.
//   - Home Assistant's sidebar (base.ts BASE): framed by a page of Home Assistant, outside the path Marco has there.
//   - the demo (?demo=1): anywhere, it has made-up data only (the website shows it in a frame).
import { BASE } from './base';

/** The path of `w` when it is a page of this origin, else null. */
function pathOf(w: Window): string | null {
  try {
    return w.location.pathname;
  } catch {
    return null;
  }
}

/** Nothing of Marco is around `w`: it is the top page, or Home Assistant's own page has it. */
function outermost(w: Window, base: string): boolean {
  if (w.parent === w) return true;
  const p = base ? pathOf(w.parent) : null;
  return p !== null && !p.startsWith(`${base}/`);
}

/** The display may run where it is. */
export function mayRun(w: Window = window, base = BASE): boolean {
  if (outermost(w, base)) return true;
  const q = new URLSearchParams(w.location.search);
  if (q.get('demo') === '1') return true;
  if (q.get('preview') !== '1') return false;
  const path = pathOf(w.parent);
  if (path === null) return true;
  // (the frame of a web widget is always sandboxed, the preview's never)
  return /^\/admin(?:\/|$)/.test(path.slice(path.startsWith(`${base}/`) ? base.length : 0)) && !w.frameElement?.hasAttribute('sandbox') && outermost(w.parent, base);
}

if (typeof document !== 'undefined' && !mayRun()) {
  document.body.replaceChildren();
  // nothing after this import runs
  throw new Error('[display] Marco does not start inside another page');
}
