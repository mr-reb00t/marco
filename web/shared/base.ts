// The path this page is served under. '' everywhere, except in Home Assistant's sidebar (server/ingress.js), where
// Marco lives under a path of Home Assistant ("/api/hassio_ingress/<id>") and the server writes it in <html data-base>.
//
// Marco's addresses all start at the root ("/api/…", "/media/…", "/d/<key>"), written in many places and also sent by
// the server. Rather than each one knowing about that path, it is added where an address leaves the page: requests, live
// events, and the src, href and poster of elements. The admin's and the display's entry files import this one first. With
// no path nothing here is touched, so every other install runs exactly the browser's own functions.

export const BASE: string = (() => {
  const v = (typeof document !== 'undefined' && document.documentElement.dataset.base) || '';
  return /^\/api\/hassio_ingress\/[\w-]+$/.test(v) ? v : '';
})();

/** An address of this server with the path before it ("/x" or "http://<this host>/x"); any other as it is. */
export function withBase(url: string): string {
  if (!BASE) return url;
  if (url.startsWith('/') && !url.startsWith('//')) return url === BASE || url.startsWith(`${BASE}/`) ? url : BASE + url;
  const root = `${location.origin}/`;
  return url.startsWith(root) ? location.origin + withBase(url.slice(root.length - 1)) : url;
}

/**
 * The address of another program for an <a>, as it is. In Home Assistant's sidebar this page's origin is Home Assistant's,
 * so a link to Home Assistant itself would get the path above: without its "http:" it is the same address and is left alone.
 */
export const outsideHref = (url: string): string => (BASE && url.startsWith(`${location.origin}/`) ? url.slice(location.protocol.length) : url);

/** location.pathname as Marco's own addresses are written ("/d/<key>"). */
export const ownPath = (): string => (BASE && location.pathname.startsWith(`${BASE}/`) ? location.pathname.slice(BASE.length) : location.pathname);

/** The addresses inside a piece of HTML. */
const inHtml = (html: string): string => html.replace(/(\s(?:src|href|poster)=")([^"]*)"/g, (_, head: string, url: string) => `${head}${withBase(url)}"`);

const ATTRS = new Set(['src', 'href', 'poster']);

function install(): void {
  const request = window.fetch.bind(window);
  window.fetch = (input, init) => request(typeof input === 'string' ? withBase(input) : input, init);
  const Source = window.EventSource;
  window.EventSource = class extends Source {
    constructor(url: string | URL, init?: EventSourceInit) {
      super(withBase(String(url)), init);
    }
  };
  const open = XMLHttpRequest.prototype.open as (...args: unknown[]) => void;
  XMLHttpRequest.prototype.open = function (this: XMLHttpRequest, method: string, url: string | URL, ...rest: unknown[]) {
    open.call(this, method, withBase(String(url)), ...(rest.length ? rest : [true]));
  } as typeof XMLHttpRequest.prototype.open;
  const openWindow = window.open.bind(window);
  window.open = (url, ...rest) => openWindow(url === undefined ? url : withBase(String(url)), ...rest);

  /** Every value written to `name` of `proto` goes through `map`. */
  const wrap = (proto: object, name: string, map: (v: string) => string) => {
    const d = Object.getOwnPropertyDescriptor(proto, name);
    if (d?.set) Object.defineProperty(proto, name, { ...d, set(v) { d.set!.call(this, typeof v === 'string' ? map(v) : v); } });
  };
  for (const el of [HTMLImageElement, HTMLIFrameElement, HTMLMediaElement, HTMLSourceElement, HTMLScriptElement]) wrap(el.prototype, 'src', withBase);
  for (const el of [HTMLAnchorElement, HTMLLinkElement]) wrap(el.prototype, 'href', withBase);
  wrap(HTMLVideoElement.prototype, 'poster', withBase);
  wrap(Element.prototype, 'innerHTML', inHtml);
  const setAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function (name, value) {
    // an SVG's href="#id" and the page's own "#/…" links have no root address: withBase leaves them
    setAttribute.call(this, name, ATTRS.has(name) ? withBase(String(value)) : value);
  };
  const insert = Element.prototype.insertAdjacentHTML;
  Element.prototype.insertAdjacentHTML = function (where, html) {
    insert.call(this, where, inHtml(String(html)));
  };
}

if (BASE) install();
