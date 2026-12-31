// The videos a screen could not show: what each device said in its heartbeat (DisplayInfo.videoProblems), and what the admin's own
// preview says of this browser ('marco:video-problems', web/display/main.ts).
import { useEffect, useState } from 'preact/hooks';
import type { DisplayInfo, VideoProblem } from '../shared/types';
import { MAX_VIDEO_PROBLEMS, VIDEO_PLACES, VIDEO_PROBLEMS } from '../../server/core/videoProblems.js';
import { api } from './api';
import { Icon } from './components/icons';
import { Callout } from './components/ui';
import { t } from './i18n';
import { clientLabel } from './nativeSupport';

type Problems = NonNullable<DisplayInfo['videoProblems']>;

const PLACE: Record<VideoProblem['where'], () => string> = {
  ambient: () => t('Vídeo detrás del calendario'),
  videos: () => t('Vídeos'),
  photos: () => t('Vídeo entre las fotos'),
};

/** Of one device, in its card. */
export function DisplayVideoProblems({ problems }: { problems: Problems | undefined }) {
  return (
    <>
      {problems?.map((p) => {
        // (an Immich video whose name is not known: its id says nothing to anybody)
        const name = p.title ?? (p.name.includes('.') ? p.name : '');
        return (
          <Callout kind="warn" key={`${p.screenId} ${p.where} ${p.name}`}>
            <strong>{PLACE[p.where]()}</strong>
            <br />
            {(p.why === 'format' ? t('No puede reproducir el vídeo {name}. Prueba con un MP4 (H.264) a 1080p y 30 fps.', { name }) : t('Reproduce el vídeo {name}, pero puede que no se vea en esta pantalla.', { name })).replace(/ +([.,])/, '$1')}
          </Callout>
        );
      })}
    </>
  );
}

/** The devices that are connected now, asked for again while the page is open: what one that is gone could not show says nothing. */
export function useLiveDevices(): DisplayInfo[] {
  const [list, setList] = useState<DisplayInfo[]>([]);
  useEffect(() => {
    let live = true;
    const load = () => api.displays().then((r) => live && setList(r.displays.filter((d) => d.connected)), () => undefined);
    void load();
    const id = setInterval(() => document.visibilityState === 'visible' && void load(), 10_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  return list;
}

/** Next to the video `name`: the screens that cannot show it, and which device when a screen has several. */
export function VideoWarning({ devices, name }: { devices: DisplayInfo[]; name: string }) {
  const shows = (d: DisplayInfo, id: string) => d.screenId === id || d.showingScreenId === id || !!d.videoProblems?.some((p) => p.screenId === id);
  const on = (why: VideoProblem['why']) => {
    const names = devices.flatMap((d) => (d.videoProblems ?? []).filter((p) => p.name === name && p.why === why).map((p) => {
      const device = d.deviceName || clientLabel(d.client) || d.uaShort;
      return device && devices.filter((x) => shows(x, p.screenId)).length > 1 ? `${p.screenName} (${device})` : p.screenName;
    }));
    return [...new Set(names)].join(', ');
  };
  const [format, unseen] = [on('format'), on('unseen')];
  return (
    <>
      {format && (
        <span class="video-warn">
          <Icon name="alert" size={14} /> {t('No se puede reproducir en {screens}. Prueba con un MP4 (H.264) a 1080p y 30 fps.', { screens: format })}
        </span>
      )}
      {unseen && (
        <span class="video-warn">
          <Icon name="alert" size={14} /> {t('Puede que no se vea en {screens}.', { screens: unseen })}
        </span>
      )}
    </>
  );
}

// ---------------------------------------------------------------- the preview

/** What the previews on this page could not show, by their frame. */
const previews = new Map<MessageEventSource, VideoProblem[]>();
/** The frames of the preview (Preview.tsx, builder/Stage.tsx): never those of a web widget or of the owner's HTML. */
const PREVIEW_FRAMES = '.preview__frame iframe, iframe.bld-frame';
const isProblem = (p: Partial<VideoProblem> | null): p is VideoProblem => typeof p?.name === 'string' && p.name.length <= 255
  && VIDEO_PLACES.includes(p.where as VideoProblem['where']) && VIDEO_PROBLEMS.includes(p.why as VideoProblem['why']);
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') window.addEventListener('message', (e) => {
  if (e.data?.type !== 'marco:video-problems' || !Array.isArray(e.data.problems) || !e.source) return;
  const list = [...document.querySelectorAll<HTMLIFrameElement>(PREVIEW_FRAMES)];
  const from = list.find((f) => f.contentWindow === e.source);
  // (its own address: this origin, or the one that serves the screens)
  if (!from || e.origin !== new URL(from.src, location.href).origin) return;
  const frames = new Set(list.map((f) => f.contentWindow as MessageEventSource | null));
  for (const w of previews.keys()) if (!frames.has(w)) previews.delete(w);
  // (as the server takes them from a screen, server/displays.js)
  previews.set(e.source, e.data.problems.slice(0, 50).filter(isProblem).slice(0, MAX_VIDEO_PROBLEMS));
  for (const fn of listeners) fn();
});

/** The preview could not show the video `name`: it is this browser that cannot, the screens may. */
export function PreviewWarning({ name }: { name: string }) {
  const [, again] = useState(0);
  useEffect(() => {
    const fn = () => again((n) => n + 1);
    listeners.add(fn);
    return () => void listeners.delete(fn);
  }, []);
  const failed = [...previews.values()].some((l) => l.some((p) => p.name === name));
  return failed ? <Callout kind="info">{t('Este navegador no puede mostrar el vídeo. Puede que las pantallas sí.')}</Callout> : null;
}
