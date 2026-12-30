// What moves among the photos of an Immich album or a folder: Live Photos and videos (server/core/clipsCore.js). The
// background, a photo card, the sidebar and each special background have their own.
import { CLIP_REPEAT, CLIP_SECONDS, clipsOf, sanitizeClips } from '../../../server/core/clipsCore.js';
import type { PhotoClips } from '../../shared/types';
import { Field, Segmented, Select, Slider, ToggleRow } from '../components/ui';
import { t } from '../i18n';

const lengthLabel = (sec: number) => (sec === 0 ? t('Enteros') : sec === 60 ? t('{n} min', { n: 1 }) : t('{n} s', { n: sec }));

/** Also of the video behind the calendar (AmbientOptions.tsx). */
export const REPEAT_LABEL: Record<Required<PhotoClips>['repeat'], () => string> = {
  off: () => t('Pasar al siguiente'),
  cut: () => t('Repetir'),
  fade: () => t('Repetir con fundido corto'),
  fadeLong: () => t('Repetir con fundido largo'),
  boomerang: () => t('Ir y volver (boomerang)'),
};

export const BOOMERANG_HINT = () => t('El agua, la lluvia o la gente se ven raros hacia atrás. Con más de 20 segundos, o en una pantalla lenta, se repite con fundido corto.');

/** What a browser keeps of a video that repeats (measured in Chrome: docs/ARCHITECTURE.md). */
export const HEAVY_HINT = () => t('Por encima de unos 80 MB, la pantalla descarga el vídeo otra vez en cada vuelta.');

export function ClipFields({ value, folder, onChange }: { value: PhotoClips | undefined; folder: boolean; onChange: (v: PhotoClips | undefined) => void }) {
  const c = clipsOf(value);
  const put = (v: PhotoClips) => onChange(sanitizeClips({ ...c, ...v }));
  return (
    <>
      <Field
        label={t('Vídeos')}
        hint={c.videos === 'off' ? undefined : folder ? t('Los del iPhone (HEVC) no se ven en todos los navegadores: los que no se puedan ver se saltan.') : [t('Se ven convertidos por Immich.'), c.repeat === 'off' ? t('El siguiente espera a que acaben.') : ''].join(' ').trim()}
      >
        <Segmented full value={c.videos} options={[{ value: 'off', label: t('Solo fotos') }, { value: 'also', label: t('Ambos') }, { value: 'only', label: t('Solo vídeos') }]} onChange={(videos) => put({ videos })} />
      </Field>
      {c.videos !== 'off' && (
        <>
          <Field label={t('Al acabar el vídeo')} hint={c.repeat === 'off' ? undefined : `${c.repeat === 'boomerang'
            ? BOOMERANG_HINT()
            : t('Se repite hasta que toca cambiar de foto. Si es el único, no para.')} ${HEAVY_HINT()}`}>
            <Select value={c.repeat} options={CLIP_REPEAT.map((v) => ({ value: v, label: REPEAT_LABEL[v]() }))} onChange={(repeat) => put({ repeat })} />
          </Field>
          <Field label={t('Duración máxima de los vídeos')} hint={c.repeat !== 'off' && c.maxSec ? t('De un vídeo más largo se repite solo el principio.') : undefined}>
            <Select value={c.maxSec} options={CLIP_SECONDS.map((v) => ({ value: v, label: lengthLabel(v) }))} onChange={(maxSec) => put({ maxSec })} />
          </Field>
          <ToggleRow label={t('Sonido')} hint={t('El navegador puede pedir un toque en la pantalla antes de dejar sonar un vídeo.')} checked={c.sound} onChange={(sound) => put({ sound })} />
          {c.sound && (
            <Field label={t('Volumen')}>
              <Slider value={c.volume} min={0} max={100} step={5} onChange={(volume) => put({ volume })} format={(n) => `${n} %`} />
            </Field>
          )}
        </>
      )}
      {c.videos !== 'only' && (
        <ToggleRow
          label={t('Fotos en movimiento (Live Photos)')}
          hint={folder ? t('Una foto y un vídeo con el mismo nombre: IMG_1234.JPG e IMG_1234.MOV.') : t('Se ve la foto y encima su vídeo corto, sin sonido.')}
          checked={c.live !== 'off'}
          onChange={(on) => put({ live: on ? 'once' : 'off' })}
        />
      )}
      {c.videos !== 'only' && c.live !== 'off' && (
        <Field label={t('Cuántas veces se mueve')}>
          <Segmented full value={c.live} options={[{ value: 'once', label: t('Una vez') }, { value: 'loop', label: t('Mientras se ve la foto') }]} onChange={(live) => put({ live })} />
        </Field>
      )}
    </>
  );
}

/** One line for a folded row: "Fotos y vídeos · Live Photos". */
export function clipsLabel(value: PhotoClips | undefined): string {
  const c = clipsOf(value);
  const parts = [c.videos === 'also' ? t('Fotos y vídeos') : c.videos === 'only' ? t('Solo vídeos') : '', c.videos !== 'only' && c.live !== 'off' ? 'Live Photos' : ''].filter(Boolean);
  return parts.length ? parts.join(' · ') : t('Solo fotos');
}
