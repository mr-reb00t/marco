// "Efecto ambiental": what moves behind the calendar, and the settings of its video right under the tiles
// (server/core/ambientCore.js). The same block in Fondo and in the screen editor, on the screen's one setting.
import { useEffect, useState } from 'preact/hooks';
import { AMBIENT_DIM_MAX, AMBIENT_REPEAT, AMBIENT_VIDEO_DEFAULTS } from '../../../server/core/ambientCore.js';
import type { AdminVideo, AmbientVideo, CanvasConfig, ImmichAlbum, ImmichAlbumVideo } from '../../shared/types';
import { withVideo, type AmbientChoice, type DrawnEffect } from '../ambient';
import { api, type ApiError } from '../api';
import { has } from '../caps';
import { Icon } from '../components/icons';
import { Callout, Field, Segmented, Select, Slider } from '../components/ui';
import { t } from '../i18n';
import { BOOMERANG_HINT, HEAVY_HINT, REPEAT_LABEL } from './ClipOptions';
import { AlbumCover, immichErrorText } from './Immich';
import { PreviewWarning, VideoWarning, useVideoProblems } from '../videoProblems';
import { VideoThumb, formatDuration } from './Videos';

interface EffectTile<V extends AmbientChoice['ambient']> {
  v: V;
  name: string;
  desc: string;
}
const drawnEffects = (): EffectTile<DrawnEffect>[] => [
  { v: 'aurora', name: t('Aurora'), desc: t('Velos de color suaves que se mueven lentamente.') },
  { v: 'particles', name: t('Partículas'), desc: t('Polvo de luz flotando con profundidad.') },
];

function EffectTiles<V extends AmbientChoice['ambient']>({ tiles, value, onChange }: { tiles: EffectTile<V>[]; value: AmbientChoice['ambient']; onChange: (v: V) => void }) {
  return (
    <div class={`fx-grid ${tiles.length === 4 ? 'fx-grid--4' : ''}`}>
      {tiles.map((o) => (
        <button key={o.v} type="button" aria-pressed={value === o.v} class={`fx ${value === o.v ? 'is-active' : ''}`} onClick={() => onChange(o.v)}>
          <span class={`fx__swatch fx__swatch--${o.v}`} />
          <strong>{o.name}</strong>
          <small>{o.desc}</small>
        </button>
      ))}
    </div>
  );
}

/** The ambient effect in Fondo. `canvas`: of a Custom screen. `privacy`: private mode hides photos. */
export function AmbientFields({ value, onChange, canvas, privacy = false }: { value: AmbientChoice; onChange: (v: AmbientChoice) => void; canvas: CanvasConfig | null; privacy?: boolean }) {
  const tiles: EffectTile<AmbientChoice['ambient']>[] = [
    ...drawnEffects(),
    ...(has('ambientVideo') || value.ambient === 'video' ? [{ v: 'video' as const, name: t('Vídeo'), desc: t('Un vídeo que se repite detrás del calendario.') }] : []),
    { v: 'none', name: t('Ninguno'), desc: t('Máximo rendimiento, sin WebGL.') },
  ];
  return (
    <>
      <EffectTiles tiles={tiles} value={value.ambient} onChange={(v) => onChange(v === 'video' ? withVideo(value, canvas) : { ...value, ambient: v })} />
      {value.ambient === 'video' && (
        <VideoFields value={value.ambientVideo ?? AMBIENT_VIDEO_DEFAULTS} canvas={!!canvas} privacy={privacy} onChange={(ambientVideo) => onChange({ ambient: 'video', ambientVideo })} />
      )}
    </>
  );
}

/** Animado in the editor: the effects alone, a video is a Fondo of its own there. With none, the screen shows the aurora (web/display/main.ts). */
export function DrawnEffectFields({ value, onChange }: { value: AmbientChoice['ambient']; onChange: (v: DrawnEffect) => void }) {
  return <EffectTiles tiles={drawnEffects()} value={value === 'none' ? 'aurora' : value} onChange={onChange} />;
}

/** Which video goes behind, and how. `go`: how a link leaves the page (the editor keeps its unsaved work first). */
export function VideoFields({ value, onChange, canvas, privacy, go }: { value: AmbientVideo; onChange: (v: AmbientVideo, merge?: string) => void; canvas: boolean; privacy: boolean; go?: (route: string) => void }) {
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
        <ImmichVideo go={go} albumId={value.albumId} assetId={value.assetId} onChange={(albumId, assetId) => onChange({ source: 'immich', albumId, ...(assetId ? { assetId } : {}), repeat, dim })} />
      ) : (
        <LibraryVideo go={go} file={value.file} onChange={(file) => onChange({ source: 'local', file, repeat, dim })} />
      )}
      {value.source === 'immich' && !value.assetId && pickOne()}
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

const pickOne = () => <Callout kind="info">{t('Elige un vídeo. Mientras tanto se ve la aurora.')}</Callout>;
const gone = () => <Callout kind="warn">{t('Ese vídeo ya no está. Elige otro.')}</Callout>;

/** A link to another page of the admin. */
function PageLink({ route, go, label }: { route: string; go?: (route: string) => void; label: string }) {
  return (
    <a
      href={`#/${route}`}
      onClick={(e) => {
        if (!go) return;
        e.preventDefault();
        go(route);
      }}
    >
      <strong>{label}</strong>
    </a>
  );
}

/** One video of the library. */
function LibraryVideo({ file, onChange, go }: { file: string | undefined; onChange: (file: string) => void; go?: (route: string) => void }) {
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
        <>
          <Field label={t('Qué vídeo')} hint={HEAVY_HINT()}>
            <VideoList videos={videos.map((v) => ({ id: v.name, name: v.name, duration: v.duration, poster: v.poster }))} chosen={file} onChange={onChange} />
          </Field>
          {!file && pickOne()}
        </>
      ) : (
        <Callout kind="info">
          {t('Aún no hay vídeos')}. <PageLink route="videos" go={go} label={t('Súbelos en Fotos y vídeos → Vídeos')} />
        </Callout>
      )}
    </>
  );
}

/** One video of an Immich album: the album, then its videos. */
function ImmichVideo({ albumId, assetId, onChange, go }: { go?: (route: string) => void; albumId: string | undefined; assetId: string | undefined; onChange: (albumId: string, assetId?: string) => void }) {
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
        {t('Immich no está configurado')}. <PageLink route="immich" go={go} label={t('Configura Immich')} />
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
