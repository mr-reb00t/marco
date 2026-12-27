// The display itself in demo mode, as the picture of a slide: in the admin's language, only to look at, and loaded only
// while its slide is on. A drawing of a screen shows until it is ready, so nothing jumps; on a small machine it runs in
// its light mode. Nothing in it comes from the house nor from the internet, and it never makes a sound.
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { getLang } from '../i18n';

const W = 1280;
const H = 720;
/** Who only passes by a slide on the way to another loads nothing. */
const REST_MS = 250;

/** A small computer, or one that asked to save data. */
function slow(): boolean {
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  return (n.hardwareConcurrency || 8) <= 4 || (n.deviceMemory ?? 8) <= 2 || !!n.connection?.saveData;
}

function address(query: string, live: boolean): string {
  const d = new Date();
  const day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  // (preview=1: the server lets the admin put it in a frame, and the display does not register as a screen)
  return `/?demo=1&preview=1&lang=${getLang()}${live ? '' : `&now=${day}T17:42`}${slow() ? '&lite=1' : ''}&${query}`;
}

export function NewsScreen({ query, live = false }: { query: string; live?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const [url, setUrl] = useState('');
  const [ready, setReady] = useState(false);
  const timer = useRef(0);
  useLayoutEffect(() => {
    const el = box.current!;
    const fit = () => setScale(el.clientWidth / W);
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    fit();
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const id = setTimeout(() => setUrl(address(query, live)), REST_MS);
    return () => {
      clearTimeout(id);
      clearInterval(timer.current);
    };
  }, []);
  /** The page is there; its first screen is drawn a moment later. */
  const loaded = (frame: HTMLIFrameElement) => {
    clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      if (!frame.contentDocument?.querySelector('#app:not(.booting)')) return;
      clearInterval(timer.current);
      setReady(true);
    }, 100);
  };
  return (
    <div class="news-tv" aria-hidden="true" inert>
      <div class="news-tv__glass" ref={box}>
        <div class="news-tv__still">
          <i />
          <i />
          {Array.from({ length: 21 }, (_, n) => (
            <b key={n} />
          ))}
        </div>
        {url && scale > 0 && <iframe class={ready ? 'is-ready' : ''} src={url} tabIndex={-1} title="Marco" style={{ width: `${W}px`, height: `${H}px`, transform: `scale(${scale})` }} onLoad={(e) => loaded(e.currentTarget)} />}
      </div>
    </div>
  );
}
