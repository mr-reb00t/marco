// "Efecto ambiental": what moves behind the calendar, and the settings of its video right under the tiles
// (server/core/ambientCore.js). The same block in Fondo and in the screen editor, on the screen's one setting.
import { useEffect, useState } from 'preact/hooks';
import { AMBIENT_DIM_MAX, AMBIENT_REPEAT, AMBIENT_VIDEO_DEFAULTS } from '../../../server/core/ambientCore.js';
import { canvasCards } from '../../../server/core/canvasCore.js';
import type { AdminVideo, AmbientVideo, BackgroundConfig, CanvasConfig, ImmichAlbum, ImmichAlbumVideo } from '../../shared/types';
import { api, type ApiError } from '../api';
import { has } from '../caps';
import { Icon } from '../components/icons';
import { Callout, Field, Segmented, Select, Slider } from '../components/ui';
import { t } from '../i18n';
import { BOOMERANG_HINT, HEAVY_HINT, REPEAT_LABEL } from './ClipOptions';
import { AlbumCover, immichErrorText } from './Immich';
import { PreviewWarning, VideoWarning, useVideoProblems } from '../videoProblems';
import { VideoThumb, formatDuration } from './Videos';

export type AmbientChoice = Pick<BackgroundConfig, 'ambient' | 'ambientVideo'>;

/**
 * How dark a video starts. Of a Custom screen: its cards have a surface of their own; one without needs as much as a
 * calendar for its event times to be read over a white clip (4.5:1).
 */
function startDim(canvas: CanvasConfig | null): number {
  const bare = canvas && canvasCards(canvas.items).some((it) => !it.hidden && (it.style.surface === 'none' || (it.style.surface === 'inherit' && it.pos.zone !== 'side' && canvas.defaults.surface === 'none')));
  return canvas && !bare ? 0.5 : AMBIENT_VIDEO_DEFAULTS.dim;
}

/**
 * `canvas`: of a Custom screen. `none`: "Ninguno" is among them (not in the editor, where it is another background). `privacy`:
 * private mode hides photos.
 */
export function AmbientFields({ value, onChange, canvas, none = true, privacy = false }: { value: AmbientChoice; onChange: (v: AmbientChoice, merge?: string) => void; canvas: CanvasConfig | null; none?: boolean; privacy?: boolean }) {
  // an editor's Animado screen with no effect shows the aurora (web/display/main.ts)
  const now = !none && value.ambient === 'none' ? 'aurora' : value.ambient;
  const tiles = [
    { v: 'aurora' as const, name: t('Aurora'), desc: t('Velos de color suaves que se mueven lentamente.') },
    { v: 'particles' as const, name: t('Partículas'), desc: t('Polvo de luz flotando con profundidad.') },
    ...(has('ambientVideo') || now === 'video' ? [{ v: 'video' as const, name: t('Vídeo'), desc: t('Un vídeo que se repite detrás del calendario.') }] : []),
    ...(none ? [{ v: 'none' as const, name: t('Ninguno'), desc: t('Máximo rendimiento, sin WebGL.') }] : []),
  ];
  return (
    <>
      <div class={`fx-grid ${tiles.length === 4 ? 'fx-grid--4' : ''}`}>
        {tiles.map((o) => (
          <button
            key={o.v}
            type="button"
            aria-pressed={now === o.v}
            class={`fx ${now === o.v ? 'is-active' : ''}`}
            onClick={() => onChange({ ...value, ambient: o.v, ...(o.v === 'video' && !value.ambientVideo ? { ambientVideo: { ...AMBIENT_VIDEO_DEFAULTS, dim: startDim(canvas) } } : {}) })}
          >
            <span class={`fx__swatch fx__swatch--${o.v}`} />
            <strong>{o.name}</strong>
            <small>{o.desc}</small>
          </button>
        ))}
      </div>
      {now === 'video' && (
        <VideoFields value={value.ambientVideo ?? AMBIENT_VIDEO_DEFAULTS} canvas={!!canvas} privacy={privacy} onChange={(ambientVideo, merge) => onChange({ ambient: 'video', ambientVideo }, merge)} />
      )}
    </>
  );
}

function VideoFields({ value, onChange, canvas, privacy }: { value: AmbientVideo; onChange: (v: AmbientVideo, merge?: string) => void; canvas: boolean; privacy: boolean }) {
  const { repeat, dim } = value;
  const immich = has('immich');
  const chosen = value.source === 'local' ? value.file : value.assetId;
  const problems = useVideoProblems();
  return (
    <div class="video-settings">
      {immich && (
        <Field label={t('Origen')}>
          <Segmented
            value={value.source}
            onChange={(source) => source !== value.source && onChange({ source, repeat, dim })}
            options={[
              { value: 'local', label: t('Este servidor') },
              { value: 'immich', label: 'Immich' },
            ]}
          />
        </Field>
      )}
      {value.source === 'immich' ? (
        <ImmichVideo albumId={value.albumId} assetId={value.assetId} onChange={(albumId, assetId) => onChange({ source: 'immich', albumId, ...(assetId ? { assetId } : {}), repeat, dim })} />
      ) : (
        <LibraryVideo file={value.file} onChange={(file) => onChange({ source: 'local', file, repeat, dim })} />
      )}
      {!chosen && <Callout kind="info">{t('Elige un vídeo. Mientras tanto se ve la aurora.')}</Callout>}
      {chosen && (
        <>
          <VideoWarning problems={problems} name={chosen} />
          <PreviewWarning name={chosen} />
        </>
      )}
      <Field label={t('Cómo se repite')} hint={repeat === 'boomerang' ? BOOMERANG_HINT() : undefined}>
        <Select value={repeat} options={AMBIENT_REPEAT.map((v) => ({ value: v, label: REPEAT_LABEL[v]() }))} onChange={(v) => onChange({ ...value, repeat: v })} />
      </Field>
      <Field label={t('Oscurecer vídeo')} hint={`${t('Cuanto más, mejor se lee el calendario.')}${canvas ? '' : ` ${t('Con el tema claro, el vídeo se aclara.')}`}`}>
        <Slider value={dim} min={0} max={AMBIENT_DIM_MAX} step={0.05} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onChange({ ...value, dim: v }, 'ambient.dim')} />
      </Field>
      {privacy && <Callout>{t('En modo privado este vídeo no se ve.')}</Callout>}
    </div>
  );
}

const gone = () => <Callout kind="warn">{t('Ese vídeo ya no está. Elige otro.')}</Callout>;

/** One video of the library. */
function LibraryVideo({ file, onChange }: { file: string | undefined; onChange: (file: string) => void }) {
  const [videos, setVideos] = useState<AdminVideo[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.videos().then(setVideos, (e) => setError((e as Error).message || 'error'));
  }, []);
  if (error) return <Callout kind="error">{error}</Callout>;
  if (!videos) return <p class="muted small">{t('Cargando…')}</p>;
  return (
    <>
      {file && !videos.some((v) => v.name === file) && gone()}
      {videos.length ? (
        <Field label={t('Qué vídeo')} hint={HEAVY_HINT()}>
          <VideoList videos={videos.map((v) => ({ id: v.name, name: v.name, duration: v.duration, poster: v.poster }))} chosen={file} onChange={onChange} />
        </Field>
      ) : (
        <Callout kind="info">
          {t('Aún no hay vídeos')}.{' '}
          <a href="#/videos">
            <strong>{t('Súbelos en Vídeos')}</strong>
          </a>
        </Callout>
      )}
    </>
  );
}

/** One video of an Immich album: the album, then its videos. */
function ImmichVideo({ albumId, assetId, onChange }: { albumId: string | undefined; assetId: string | undefined; onChange: (albumId: string, assetId?: string) => void }) {
  const [albums, setAlbums] = useState<ImmichAlbum[] | null>(null);
  const [videos, setVideos] = useState<ImmichAlbumVideo[] | null>(null);
  const [error, setError] = useState('');
  const failed = (e: unknown) => {
    const b = (e as ApiError).body as { error?: unknown } | undefined;
    setError(typeof b?.error === 'string' ? b.error : 'unreachable');
  };
  useEffect(() => {
    api.immichAlbums().then(setAlbums, failed);
  }, []);
  useEffect(() => {
    if (!albumId) return;
    let live = true;
    setVideos(null);
    api.immichAlbumVideos(albumId).then((v) => live && setVideos(v), (e) => live && ((e as ApiError).status === 404 ? setVideos([]) : failed(e)));
    return () => {
      live = false;
    };
  }, [albumId]);
  if (error === 'not_configured')
    return (
      <Callout kind="warn">
        {t('Immich no está configurado')}.{' '}
        <a href="#/immich">
          <strong>{t('Configura Immich')}</strong>
        </a>
      </Callout>
    );
  if (error) return <Callout kind="error">{immichErrorText(error)}</Callout>;
  if (!albums) return <p class="muted small">{t('Cargando…')}</p>;
  return (
    <>
      <Field label={t('Álbum')}>
        <ul class="immich-albums immich-albums--pick" role="group">
          {albums.map((a) => (
            <li key={a.id}>
              <button type="button" class={`immich-album ${a.id === albumId ? 'is-active' : ''}`} aria-pressed={a.id === albumId} onClick={() => a.id !== albumId && onChange(a.id)}>
                <AlbumCover album={a} />
                <span class="immich-album__text">
                  <strong>{a.name || a.id}</strong>
                </span>
                {a.id === albumId && <Icon name="check" size={16} />}
              </button>
            </li>
          ))}
        </ul>
      </Field>
      {albumId &&
        (!videos ? (
          <p class="muted small">{t('Cargando…')}</p>
        ) : (
          <>
            {assetId && !videos.some((v) => v.id === assetId) && gone()}
            {videos.length ? (
              <Field label={t('Qué vídeo')} hint={HEAVY_HINT()}>
                <VideoList videos={videos} chosen={assetId} onChange={(id) => onChange(albumId, id)} />
              </Field>
            ) : (
              <Callout kind="info">{t('Este álbum no tiene vídeos.')}</Callout>
            )}
          </>
        ))}
    </>
  );
}

function VideoList({ videos, chosen, onChange }: { videos: { id: string; name: string; duration?: number; poster?: string; takenAt?: string }[]; chosen: string | undefined; onChange: (id: string) => void }) {
  return (
    <ul class="video-pick video-pick--one" role="group">
      {videos.map((v) => (
        <li key={v.id}>
          <button type="button" class={`video-pick__item ${v.id === chosen ? 'is-active' : ''}`} aria-pressed={v.id === chosen} onClick={() => onChange(v.id)}>
            <VideoThumb video={v} />
            <span class="video-row__text">
              <strong title={v.name}>{v.name || v.takenAt}</strong>
              <small class="muted">{formatDuration(v.duration)}</small>
            </span>
            {v.id === chosen && <Icon name="check" size={16} />}
          </button>
        </li>
      ))}
    </ul>
  );
}
