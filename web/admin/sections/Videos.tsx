// Vídeos (self-hosted only, features.videos): the video library (upload, list, delete) and the settings a Vídeos
// screen or a Vídeo card plays with (VideoSettingsFields, also used by Layout.tsx and the builder's fields).
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AdminVideo, ImmichAlbum, VideoSettings } from '../../shared/types';
import { api, ApiError, uploadVideo, uploadVideoPoster } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Empty, Field, PageHeader, Segmented, Slider, ToggleRow } from '../components/ui';
import { has } from '../caps';
import { t } from '../i18n';
import { formatBytes } from '../util';
import { VideoWarning, useVideoProblems } from '../videoProblems';
import { AlbumCover } from './Immich';
import type { SectionProps } from './common';

/** The server refuses anything bigger (server/videos.js MAX_VIDEO_BYTES). */
export const MAX_VIDEO_BYTES = 2 * 1024 ** 3;
const VIDEO_NAME = /\.(mp4|m4v|mov|webm)$/i;
const MAX_FILES = 200;
const MAX_ALBUMS = 10;

export const VIDEO_DEFAULTS: VideoSettings = { source: 'local', files: [], immichAlbumIds: [], order: 'name', sound: false, volume: 60, fit: 'contain' };

/** "1:05" or "1:02:03" */
export function formatDuration(s: number | undefined): string {
  if (typeof s !== 'number' || !Number.isFinite(s) || s < 0) return '';
  const n = Math.round(s);
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const sec = String(n % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
}

interface Grab {
  poster: Blob | null;
  duration?: number;
  width?: number;
  height?: number;
}

/** Below this mean brightness (0 to 255) a frame counts as almost black. */
const DARK = 24;

/** Mean brightness of a canvas, from a 16 × 16 copy (0 when it cannot be read). */
function lightness(src: HTMLCanvasElement): number {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  const g = c.getContext('2d');
  if (!g) return 0;
  try {
    g.drawImage(src, 0, 0, 16, 16);
    const px = g.getImageData(0, 0, 16, 16).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
    return sum / 256;
  } catch {
    return 0;
  }
}

/**
 * A frame of the video as a JPEG of at most 640 px, with its length and size, read by this browser. The frame: at 1
 * second (10 % of a shorter video), else at 25 % or 50 % when that one is almost black (a fade-in, a loading screen);
 * the brightest of them when all are dark. A video this browser cannot decode gives what it could read (maybe nothing).
 */
export function grabPoster(file: Blob, timeoutMs = 15000): Promise<Grab> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    const out: Grab = { poster: null };
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
      resolve(out);
    };
    const timer = setTimeout(finish, timeoutMs);
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.onerror = finish;
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration) && v.duration > 0) out.duration = Math.round(v.duration * 10) / 10;
      if (v.videoWidth > 0 && v.videoHeight > 0) {
        out.width = v.videoWidth;
        out.height = v.videoHeight;
      }
      const d = out.duration ?? 0;
      times = d ? [Math.min(1, d * 0.1), d * 0.25, d * 0.5] : [0];
      seek();
    };
    let times: number[] = [];
    let best: { c: HTMLCanvasElement; light: number } | null = null;
    const seek = () => {
      try {
        v.currentTime = times.shift() ?? 0;
      } catch {
        save();
      }
    };
    const save = () => {
      if (!best) return finish();
      best.c.toBlob((b) => {
        out.poster = b && b.size <= 2 * 1024 * 1024 ? b : null;
        finish();
      }, 'image/jpeg', 0.82);
    };
    v.onseeked = () => {
      if (!v.videoWidth || !v.videoHeight) return finish();
      const scale = Math.min(1, 640 / Math.max(v.videoWidth, v.videoHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(v.videoWidth * scale));
      c.height = Math.max(1, Math.round(v.videoHeight * scale));
      try {
        c.getContext('2d')?.drawImage(v, 0, 0, c.width, c.height);
      } catch {
        return save();
      }
      const light = lightness(c);
      if (!best || light > best.light) best = { c, light };
      // a frame that is not almost black is the poster; otherwise try the next time
      if (light >= DARK || !times.length) return save();
      seek();
    };
    v.src = url;
  });
}

type Status = 'waiting' | 'uploading' | 'poster' | 'done' | 'skipped' | 'error';
interface Item {
  id: number;
  name: string;
  status: Status;
  pct: number;
  error?: string;
  /** this browser could not open it */
  closed?: boolean;
}

let seq = 0;

export function VideosSection(_: SectionProps) {
  const [videos, setVideos] = useState<AdminVideo[] | null>(null);
  const [loadError, setLoadError] = useState('');
  const [queue, setQueue] = useState<Item[]>([]);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const problems = useVideoProblems();
  const busy = queue.some((i) => i.status === 'waiting' || i.status === 'uploading' || i.status === 'poster');

  const load = () =>
    api.videos().then(
      (v) => {
        setVideos(v);
        setLoadError('');
      },
      (e) => setLoadError((e as Error).message || t('No se pudo cargar')),
    );
  useEffect(() => void load(), []);

  const patch = (id: number, p: Partial<Item>) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...p } : i)));

  async function handleFiles(list: FileList | File[]) {
    const files = [...list];
    const items: Item[] = files.map((f) => ({ id: ++seq, name: f.name, status: 'waiting', pct: 0 }));
    setQueue(items);
    for (const [n, f] of files.entries()) {
      const id = items[n].id;
      if (!VIDEO_NAME.test(f.name)) {
        patch(id, { status: 'error', error: t('No es un vídeo MP4, MOV o WebM') });
        continue;
      }
      if (f.size > MAX_VIDEO_BYTES) {
        patch(id, { status: 'error', error: t('Demasiado grande (máximo 2 GB)') });
        continue;
      }
      patch(id, { status: 'uploading' });
      try {
        const r = await uploadVideo(f, 'rename', (pct) => patch(id, { pct }));
        if (r.status === 'skipped') {
          patch(id, { status: 'skipped', pct: 1 });
          continue;
        }
        patch(id, { status: 'poster', pct: 1, name: r.name });
        const g = await grabPoster(f);
        if (g.poster || g.duration || g.width) {
          await uploadVideoPoster(r.name, g.poster, { duration: g.duration, width: g.width, height: g.height }).catch(() => undefined);
        }
        patch(id, { status: 'done', closed: !g.poster && !g.width });
      } catch (e) {
        const err = e as ApiError;
        patch(id, { status: 'error', error: err.status === 415 ? t('No es un vídeo MP4, MOV o WebM') : err.status === 413 ? t('Demasiado grande (máximo 2 GB)') : err.message });
      }
    }
    await load();
  }

  async function remove(v: AdminVideo) {
    const ok = await confirmDialog({
      title: t('¿Borrar este vídeo?'),
      body: `${v.name}. ${t('Las pantallas que lo ponen dejarán de mostrarlo.')}`,
      confirm: t('Borrar'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.deleteVideo(v.name);
      toast(t('Vídeo borrado'));
      await load();
    } catch (e) {
      toast((e as Error).message, 'error');
    }
  }

  return (
    <>
      <PageHeader title={t('Vídeos')} desc={t('Tus vídeos, para una pantalla de Vídeos o una tarjeta Vídeo de una pantalla Personalizada.')} scope="global" />
      <Callout kind="info">{t('MP4 (H.264) se reproduce en todas las teles. WebM y MOV funcionan en muchos navegadores, pero no en todos.')}</Callout>
      <div
        class={`dropzone ${drag ? 'is-drag' : ''} ${busy ? 'is-busy' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          if (e.dataTransfer?.files?.length && !busy) void handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !busy && input.current?.click()}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && !busy && (e.preventDefault(), input.current?.click())}
        role="button"
        tabIndex={0}
        aria-disabled={busy}
      >
        <input
          ref={input}
          type="file"
          accept="video/mp4,video/quicktime,video/webm,.mp4,.m4v,.mov,.webm"
          multiple
          hidden
          onChange={(e) => {
            const f = e.currentTarget.files;
            if (f?.length) void handleFiles([...f]);
            e.currentTarget.value = '';
          }}
        />
        <span class="dropzone__icon">{busy ? <span class="spinner" /> : <Icon name="upload" size={26} />}</span>
        <strong>{busy ? t('Subiendo vídeos…') : t('Arrastra vídeos aquí o haz clic para elegir')}</strong>
        <span class="muted small">{t('MP4, MOV o WebM · hasta 2 GB cada uno')}</span>
      </div>

      {queue.length > 0 && (
        <Card
          class="upload-queue"
          title={t('Subida de vídeos')}
          icon="upload"
          actions={
            !busy && (
              <Button size="sm" variant="ghost" icon="x" onClick={() => setQueue([])}>
                {t('Cerrar')}
              </Button>
            )
          }
        >
          <ul class="upload-queue__list">
            {queue.map((i) => (
              <li class={`uq uq--${i.status}`} key={i.id}>
                <span class="uq__thumb">
                  <Icon name={i.status === 'error' ? 'alert' : i.status === 'skipped' ? 'x' : 'play'} size={16} />
                </span>
                <span class="uq__body">
                  <span class="uq__name" title={i.name}>
                    {i.name}
                  </span>
                  <span class="uq__status">
                    {(i.status === 'uploading' || i.status === 'poster') && <span class="spinner spinner--xs" />}
                    {i.status === 'done' && <Icon name="check" size={13} />}
                    {i.status === 'waiting'
                      ? t('En espera')
                      : i.status === 'uploading'
                        ? `${t('Subiendo')} ${Math.round(i.pct * 100)} %`
                        : i.status === 'poster'
                          ? t('Preparando la miniatura')
                          : i.status === 'done'
                            ? t('Listo')
                            : i.status === 'skipped'
                              ? t('Omitido')
                              : i.error}
                  </span>
                  {i.closed && (
                    <span class="uq__note">
                      <Icon name="alert" size={13} /> {t('Este navegador no puede abrir el vídeo, y puede que las pantallas tampoco. Prueba con un MP4 (H.264) a 1080p y 30 fps.')}
                    </span>
                  )}
                  {i.status === 'uploading' && (
                    <span class="progress progress--thin">
                      <span style={{ transform: `scaleX(${i.pct})` }} />
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {loadError ? (
        <Callout kind="error">{loadError}</Callout>
      ) : videos === null ? (
        <p class="muted small">{t('Cargando…')}</p>
      ) : videos.length === 0 ? (
        <Empty icon="play" title={t('Aún no hay vídeos')}>
          {t('Sube uno arriba. Luego elige el diseño Vídeos en una pantalla, o añade una tarjeta Vídeo.')}
        </Empty>
      ) : (
        <Card title={`${t('Vídeos')} · ${videos.length}`} icon="play">
          <ul class="video-list">
            {videos.map((v) => (
              <li class="video-row" key={v.name}>
                <VideoThumb video={v} />
                <span class="video-row__text">
                  <strong title={v.name}>{v.name}</strong>
                  <small class="muted">
                    {[formatDuration(v.duration), v.width && v.height ? `${v.width}×${v.height}` : '', formatBytes(v.size)].filter(Boolean).join(' · ')}
                  </small>
                  <VideoWarning problems={problems} name={v.name} />
                </span>
                <Button size="sm" variant="ghost" icon="trash" iconOnly aria-label={t('Borrar')} title={t('Borrar')} onClick={() => void remove(v)} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

export function VideoThumb({ video }: { video: Pick<AdminVideo, 'poster'> }) {
  const [failed, setFailed] = useState(false);
  if (!video.poster || failed)
    return (
      <span class="video-thumb video-thumb--empty">
        <Icon name="play" size={18} />
      </span>
    );
  return <img class="video-thumb" src={video.poster} alt="" loading="lazy" onError={() => setFailed(true)} />;
}

/**
 * What a Vídeos screen (`clock`: with the corner clock) or a Vídeo card plays: the source (this server or Immich),
 * the videos or albums, the order, the fit, and the sound ("Sonido", off by default, with the volume when on).
 */
export function VideoSettingsFields({ value, onChange, clock }: { value: VideoSettings | undefined; onChange: (v: VideoSettings) => void; clock?: boolean }) {
  const v: VideoSettings = { ...VIDEO_DEFAULTS, ...(value ?? {}) };
  const put = (p: Partial<VideoSettings>) => onChange({ ...v, ...p });
  const immich = has('immich');
  return (
    <div class="video-settings">
      {immich && (
        <Field label={t('Origen')}>
          <Segmented
            value={v.source}
            onChange={(source) => put({ source })}
            options={[
              { value: 'local', label: t('Este servidor') },
              { value: 'immich', label: 'Immich' },
            ]}
          />
        </Field>
      )}
      {v.source === 'immich' && immich ? <ImmichVideoAlbums ids={v.immichAlbumIds} onChange={(immichAlbumIds) => put({ immichAlbumIds })} /> : <LocalVideoPicker files={v.files} onChange={(files) => put({ files })} />}
      <Field label={t('Orden')}>
        <Segmented
          value={v.order}
          onChange={(order) => put({ order })}
          options={[
            { value: 'name', label: t('Por nombre') },
            { value: 'newest', label: t('Más recientes') },
            { value: 'random', label: t('Aleatorio') },
          ]}
        />
      </Field>
      <Field label={t('Encaje')}>
        <Segmented
          value={v.fit}
          onChange={(fit) => put({ fit })}
          options={[
            { value: 'contain', label: t('Entero') },
            { value: 'cover', label: t('Llenar') },
          ]}
        />
      </Field>
      <ToggleRow
        label={t('Sonido')}
        hint={t('Algunas teles no dejan sonar un vídeo hasta que alguien toca la pantalla. Mientras tanto se reproduce sin sonido.')}
        checked={v.sound}
        onChange={(sound) => put({ sound })}
      />
      {v.sound && (
        <Field label={t('Volumen')}>
          <Slider value={v.volume} min={0} max={100} step={5} onChange={(volume) => put({ volume })} format={(n) => `${n} %`} />
        </Field>
      )}
      {clock && <ToggleRow label={t('Reloj en una esquina')} checked={!!v.clock} onChange={(c) => put({ clock: c })} />}
    </div>
  );
}

function LocalVideoPicker({ files, onChange }: { files: string[]; onChange: (f: string[]) => void }) {
  const [videos, setVideos] = useState<AdminVideo[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.videos().then(setVideos, (e) => setError((e as Error).message || 'error'));
  }, []);
  const all = files.length === 0;
  const toggle = (name: string) => onChange(files.includes(name) ? files.filter((x) => x !== name) : [...files, name].slice(0, MAX_FILES));
  const known = new Set((videos ?? []).map((x) => x.name));
  const gone = videos ? files.filter((f) => !known.has(f)) : [];
  return (
    <>
      <Field label={t('Vídeos')}>
        <Segmented
          value={all ? 'all' : 'some'}
          onChange={(m) => onChange(m === 'all' ? [] : (videos ?? []).slice(0, 1).map((x) => x.name))}
          options={[
            { value: 'all', label: t('Todos') },
            { value: 'some', label: t('Elegir'), off: !videos?.length },
          ]}
        />
      </Field>
      {error ? (
        <Callout kind="error">{error}</Callout>
      ) : videos === null ? (
        <p class="muted small">{t('Cargando…')}</p>
      ) : videos.length === 0 ? (
        <Callout kind="info">
          {t('Aún no hay vídeos')}.{' '}
          <a href="#/videos">
            <strong>{t('Súbelos en Fotos y vídeos → Vídeos')}</strong>
          </a>
        </Callout>
      ) : (
        !all && (
          <ul class="video-pick" role="group">
            {videos.map((x) => {
              const on = files.includes(x.name);
              return (
                <li key={x.name}>
                  <button type="button" class={`video-pick__item ${on ? 'is-active' : ''}`} aria-pressed={on} onClick={() => toggle(x.name)}>
                    <VideoThumb video={x} />
                    <span class="video-row__text">
                      <strong title={x.name}>{x.name}</strong>
                      <small class="muted">{formatDuration(x.duration)}</small>
                    </span>
                    {on && <Icon name="check" size={16} />}
                  </button>
                </li>
              );
            })}
          </ul>
        )
      )}
      {gone.length > 0 && (
        <Callout kind="warn">
          {t('Vídeos que ya no están')}: {gone.length}{' '}
          <Button size="sm" variant="ghost" onClick={() => onChange(files.filter((f) => known.has(f)))}>
            {t('Quitar')}
          </Button>
        </Callout>
      )}
    </>
  );
}

function ImmichVideoAlbums({ ids, onChange }: { ids: string[]; onChange: (ids: string[]) => void }) {
  const [albums, setAlbums] = useState<ImmichAlbum[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.immichAlbums().then(setAlbums, (e) => {
      const b = (e as ApiError).body as { error?: unknown } | undefined;
      setError(typeof b?.error === 'string' ? b.error : 'unreachable');
      setAlbums([]);
    });
  }, []);
  const toggle = (id: string) => onChange(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(0, MAX_ALBUMS));
  if (error === 'not_configured')
    return (
      <Callout kind="warn">
        {t('Immich no está configurado')}.{' '}
        <a href="#/immich">
          <strong>{t('Configura Immich')}</strong>
        </a>
      </Callout>
    );
  if (error) return <Callout kind="error">{t('No se pudo conectar con Immich')}</Callout>;
  return (
    <Field label={t('Álbumes')} hint={t('Solo se ponen los vídeos de estos álbumes.')}>
      {albums === null ? (
        <p class="muted small">{t('Cargando…')}</p>
      ) : (
        <ul class="immich-albums immich-albums--pick" role="group">
          {albums.map((a) => {
            const on = ids.includes(a.id);
            return (
              <li key={a.id}>
                <button type="button" class={`immich-album ${on ? 'is-active' : ''}`} aria-pressed={on} onClick={() => toggle(a.id)}>
                  <AlbumCover album={a} />
                  <span class="immich-album__text">
                    <strong>{a.name || a.id}</strong>
                  </span>
                  {on && <Icon name="check" size={16} />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Field>
  );
}
