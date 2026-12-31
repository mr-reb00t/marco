// The videos a screen could not show: what each device said in its heartbeat (DisplayInfo.videoProblems), and what the admin's own
// preview says of this browser ('marco:video-problems', web/display/main.ts).
import { useEffect, useState } from 'preact/hooks';
import type { DisplayInfo, VideoProblem } from '../shared/types';
import { api } from './api';
import { Icon } from './components/icons';
import { Callout } from './components/ui';
import { t } from './i18n';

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

/** What every device could not show, asked for again while the page is open. */
export function useVideoProblems(): Problems {
  const [list, setList] = useState<Problems>([]);
  useEffect(() => {
    let live = true;
    const load = () => api.displays().then((r) => live && setList(r.displays.flatMap((d) => d.videoProblems ?? [])), () => undefined);
    void load();
    const id = setInterval(() => document.visibilityState === 'visible' && void load(), 10_000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);
  return list;
}

/** Next to the video `name`: the screens that cannot show it. */
export function VideoWarning({ problems, name }: { problems: Problems; name: string }) {
  const on = (why: VideoProblem['why']) => [...new Set(problems.filter((p) => p.name === name && p.why === why).map((p) => p.screenName))].join(', ');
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
const listeners = new Set<() => void>();
window.addEventListener('message', (e) => {
  if (e.data?.type !== 'marco:video-problems' || !Array.isArray(e.data.problems) || !e.source) return;
  const frames = new Set([...document.querySelectorAll('iframe')].map((f) => f.contentWindow as MessageEventSource | null));
  if (!frames.has(e.source)) return;
  for (const w of previews.keys()) if (!frames.has(w)) previews.delete(w);
  previews.set(e.source, e.data.problems);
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
  const failed = [...previews.values()].some((l) => l.some((p) => p?.name === name));
  return failed ? <Callout kind="info">{t('Este navegador no puede mostrar el vídeo. Puede que las pantallas sí.')}</Callout> : null;
}
