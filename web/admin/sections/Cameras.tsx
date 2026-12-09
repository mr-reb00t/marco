// Cámaras (#57): Marco's own cameras, without Home Assistant (config.cameras, server/cameras.js). The cameras are
// saved with the normal save bar; the user name and password of each one are write-only and saved on their own, for
// the address the camera has (the server only ever sends them there). A camera shows in the Cámara card of Custom
// screens and on the doorbell.
import { useEffect, useState } from 'preact/hooks';
import type { CameraCredentialsStatus, CameraDef, CameraType, StoredConfig, TestCameraResponse } from '../../shared/types';
import { api, ApiError } from '../api';
import { toast } from '../components/feedback';
import { copyText } from '../components/share';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Field, NumberInput, PageHeader, Segmented, TextInput, ToggleRow } from '../components/ui';
import { has } from '../caps';
import { t } from '../i18n';
import { formatBytes } from '../util';
import { CodeBlock } from './Api';
import { DoorbellCard } from './HomeAssistant';
import type { SectionProps } from './common';
import { go2rtcBase } from '../../../server/core/cameraCore.js';
import { go2rtcWsUrl } from '../../display/widgets/canvas/go2rtc';

const MAX_CAMERAS = 12;
const THUMB_MS = 15_000;

/** Text for a camera error code (routes/cameras.js, server/cameras.js). */
export function cameraErrorText(code: string | null | undefined): string {
  switch (code) {
    case 'invalid_url':
      return t('URL no válida');
    case 'invalid_stream':
      return t('Escribe el nombre del stream de go2rtc');
    case 'invalid_credentials':
      return t('Usuario o contraseña no válidos');
    case 'rate':
      return t('Demasiadas pruebas seguidas. Espera un minuto.');
    case 'timeout':
      return t('La cámara no contesta');
    case 'auth':
      return t('La cámara pide usuario y contraseña, o no acepta los que tiene');
    case 'not_found':
      return t('No existe esa dirección en la cámara (o ese stream en go2rtc)');
    case 'not_image':
      return t('La dirección no da una imagen JPEG o PNG');
    case 'is_mjpeg':
      return t('Esa dirección es un vídeo MJPEG: elige el tipo MJPEG');
    case 'not_mjpeg':
      return t('Esa dirección no es un vídeo MJPEG');
    case 'too_large':
      return t('La imagen es demasiado grande (más de 4 MB)');
    case 'redirect':
      return t('La cámara redirige a otra dirección: usa la dirección final');
    case 'http_error':
      return t('La cámara respondió con un error');
    default:
      return t('No se pudo conectar con la cámara');
  }
}

const TYPE_LABEL: Record<CameraType, string> = { snapshot: 'Foto', mjpeg: 'MJPEG', go2rtc: 'go2rtc' };
const URL_HINT: Record<CameraType, string> = {
  snapshot: 'La dirección de una foto JPEG de la cámara, por ejemplo http://192.168.1.20/cgi-bin/snapshot.jpg',
  mjpeg: 'La dirección del vídeo MJPEG de la cámara, por ejemplo http://192.168.1.20/video.mjpg',
  go2rtc: 'La dirección de tu go2rtc, por ejemplo http://192.168.1.10:1984',
};
const URL_PLACEHOLDER: Record<CameraType, string> = { snapshot: 'http://192.168.1.20/snapshot.jpg', mjpeg: 'http://192.168.1.20/video.mjpg', go2rtc: 'http://192.168.1.10:1984' };

const GO2RTC_EXAMPLE = `# go2rtc.yaml
api:
  origin: "*"
streams:
  puerta: rtspx://192.168.1.1:7441/XXXXXXXXXXXXXXXX
  jardin: rtsp://usuario:contraseña@192.168.1.21:554/stream1`;

const CAM_FIELDS = ['url', 'name', 'stream', 'type'];

/**
 * Whether this page can open go2rtc's WebSocket, as a screen does to play: false when go2rtc refuses other pages
 * (no api origin "*"), it is http while this page is https, or it cannot be reached from here.
 */
function go2rtcReachable(url: string, src: string): Promise<boolean> {
  return new Promise((resolve) => {
    let ws: WebSocket;
    try {
      ws = new WebSocket(go2rtcWsUrl(go2rtcBase(url), src));
    } catch {
      return resolve(false);
    }
    const done = (ok: boolean) => {
      clearTimeout(timer);
      ws.onopen = ws.onerror = ws.onclose = null;
      try {
        ws.close();
      } catch { /* closed */ }
      resolve(ok);
    };
    const timer = setTimeout(() => done(false), 5000);
    ws.onopen = () => done(true);
    ws.onerror = () => done(false);
    ws.onclose = () => done(false);
  });
}

const errorCode = (e: unknown): string => {
  const b = (e as ApiError)?.body as { error?: unknown } | undefined;
  return typeof b?.error === 'string' ? b.error : '';
};

export function CamerasSection(props: SectionProps) {
  const { full, setFull, saved, errors, cfg } = props;
  const cams = full.cameras ?? [];
  const lan = has('camerasLan');
  const [open, setOpen] = useState<string | null>(null);
  const [creds, setCreds] = useState<CameraCredentialsStatus>({});
  const [tick, setTick] = useState(0);
  const savedSig = JSON.stringify((saved.cameras ?? []).map((c) => [c.id, c.url]));
  useEffect(() => {
    api.cameraCredentials().then(setCreds, () => setCreds({}));
  }, [savedSig]);
  useEffect(() => {
    const id = window.setInterval(() => setTick((n) => n + 1), THUMB_MS);
    return () => clearInterval(id);
  }, []);

  const put = (id: string, patch: Partial<CameraDef>) =>
    setFull((d) => {
      d.cameras = (d.cameras ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c));
    });
  const add = () => {
    const id = `cam_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 7)}`;
    setFull((d) => {
      d.cameras = [...(d.cameras ?? []), { id, name: t('Cámara {n}', { n: (d.cameras?.length ?? 0) + 1 }), type: lan ? 'go2rtc' : 'snapshot', url: '', ...(lan ? { stream: '' } : {}), refreshSec: 5 }];
    });
    setOpen(id);
  };
  const remove = (id: string) => {
    setFull((d) => {
      d.cameras = (d.cameras ?? []).filter((c) => c.id !== id);
      // cards and the doorbell that showed it show none (the server does the same on save)
      for (const s of d.screens) for (const it of s.canvas?.items ?? []) if (it.kind === 'ha.camera' && (it.props as { camera?: string }).camera === id) delete (it.props as { camera?: string }).camera;
      if (d.homeassistant.doorbell?.camera === id) d.homeassistant.doorbell.camera = '';
    });
    if (open === id) setOpen(null);
  };
  /** Saved as it is now: its picture and its password belong to this address. */
  const isSaved = (c: CameraDef) => (saved.cameras ?? []).some((x) => x.id === c.id && x.url === c.url && x.type === c.type && (x.stream ?? '') === (c.stream ?? ''));

  return (
    <>
      <PageHeader
        title={t('Cámaras')}
        desc={t('Cámaras sin Home Assistant. Se ven en la tarjeta Cámara de las pantallas Personalizado y cuando llaman al timbre.')}
      />
      <Card
        id="cameras-list"
        scope="global"
        title={t('Tus cámaras')}
        icon="camera"
        actions={
          <Button size="sm" icon="plus" onClick={add} disabled={cams.length >= MAX_CAMERAS}>
            {t('Añadir cámara')}
          </Button>
        }
      >
        {!cams.length && <p class="muted">{t('Todavía no hay ninguna cámara.')}</p>}
        <div class="stack cam-list">
          {cams.map((c, i) => (
            <CameraRow
              key={c.id}
              cam={c}
              index={i}
              open={open === c.id || CAM_FIELDS.some((f) => !!errors[`cameras[${i}].${f}`])}
              onToggle={() => setOpen(open === c.id ? null : c.id)}
              put={(p) => put(c.id, p)}
              remove={() => remove(c.id)}
              saved={isSaved(c)}
              cred={creds[c.id]}
              onCred={(st) => setCreds((x) => {
                const next = { ...x };
                if (st.set) next[c.id] = st;
                else delete next[c.id];
                return next;
              })}
              errors={errors}
              lan={lan}
              tick={tick}
            />
          ))}
        </div>
      </Card>
      {lan ? (
        <Card id="cameras-rtsp" title={t('RTSP y UniFi Protect')} icon="info">
          <div class="stack">
            <p class="muted small">
              {t('Los navegadores no pueden reproducir RTSP. Para una cámara RTSP (también RTSPS de UniFi Protect), añádela a go2rtc y aquí elige go2rtc con su dirección y el nombre del stream. La pantalla ve el vídeo directamente desde go2rtc, en la red de casa, y Marco usa su foto mientras tanto.')}
            </p>
            <p class="muted small">
              {t('En UniFi Protect, activa RTSP en la cámara (Ajustes > Avanzado) y copia su dirección rtsps://. En go2rtc escríbela como rtspx:// y con el puerto 7441.')}
            </p>
            <CodeBlock lang="yaml" code={GO2RTC_EXAMPLE} />
            <p class="muted small">
              {t('La línea origin: "*" deja que las pantallas abran el vídeo de go2rtc desde la página de Marco. Sin ella solo se ven las fotos.')}
            </p>
            <p class="muted small">
              {t('Con go2rtc, el usuario y la contraseña de la cámara van en la configuración de go2rtc. La pantalla abre go2rtc directamente: si las pantallas usan https, go2rtc también tiene que estar en https.')}
            </p>
          </div>
        </Card>
      ) : (
        <Callout>{t('Aquí solo se pueden usar cámaras que dan una foto en una dirección https pública. Para cámaras de casa (RTSP, MJPEG, go2rtc), usa Marco instalado en casa.')}</Callout>
      )}
      {lan && (
        <Card id="cameras-lan" title={t('Dónde se ven')} icon="shield">
          <ToggleRow
            label={t('Cámaras solo en la red de casa')}
            hint={t('Las tarjetas de cámara solo se ven en pantallas conectadas directamente a la red de casa. Una pantalla que llega desde fuera o a través de un proxy no las ve. Si lo desactivas, cualquier pantalla con su enlace privado las ve.')}
            checked={cfg.homeassistant.cameraLanOnly !== false}
            onChange={(v) => setFull((d) => {
              if (v) delete d.homeassistant.cameraLanOnly;
              else d.homeassistant.cameraLanOnly = false;
            })}
          />
          <p class="muted small">{t('Las cámaras nunca se ven en una pantalla en modo privado.')}</p>
        </Card>
      )}
      {/* without Home Assistant there is no Home Assistant page: the doorbell is set up here */}
      {has('doorbell') && has('doorbellLive') && !cfg.homeassistant.enabled && <DoorbellCard {...props} />}
    </>
  );
}

function CameraRow({
  cam, index, open, onToggle, put, remove, saved, cred, onCred, errors, lan, tick,
}: {
  cam: CameraDef;
  index: number;
  open: boolean;
  onToggle: () => void;
  put: (p: Partial<CameraDef>) => void;
  remove: () => void;
  saved: boolean;
  cred?: { set: boolean; username: string; otherUrl: boolean };
  onCred: (st: { set: boolean; username: string; otherUrl: boolean }) => void;
  errors: Record<string, string>;
  lan: boolean;
  tick: number;
}) {
  const p = `cameras[${index}]`;
  const [user, setUser] = useState('');
  const [pass, setPass] = useState('');
  const [savingCred, setSavingCred] = useState(false);
  const [test, setTest] = useState<{ loading: boolean; res?: TestCameraResponse; live?: boolean }>({ loading: false });
  const [thumbOk, setThumbOk] = useState(true);
  useEffect(() => setThumbOk(true), [tick, saved]);
  const types: CameraType[] = lan ? ['go2rtc', 'snapshot', 'mjpeg'] : ['snapshot'];
  const bad = !!(errors[`${p}.url`] || errors[`${p}.name`] || errors[`${p}.stream`] || errors[`${p}.type`]);

  const runTest = async () => {
    setTest({ loading: true });
    try {
      const body = { type: cam.type, url: cam.url.trim(), ...(cam.type === 'go2rtc' ? { stream: (cam.stream ?? '').trim() } : {}), id: cam.id, ...(user || pass ? { username: user, password: pass } : {}) };
      const r = await api.testCamera(body);
      // go2rtc: the picture came through the server; the screen plays from go2rtc itself, so try that from here too
      const live = r.ok && cam.type === 'go2rtc' ? await go2rtcReachable(body.url, body.stream ?? '') : undefined;
      setTest({ loading: false, res: r, live });
    } catch (e) {
      setTest({ loading: false, res: { ok: false, error: errorCode(e) || 'unreachable' } });
    }
  };
  const saveCred = async (u: string, pw: string) => {
    setSavingCred(true);
    try {
      const st = await api.setCameraCredentials(cam.id, u, pw);
      onCred(st);
      setUser('');
      setPass('');
      toast(u || pw ? t('Usuario y contraseña guardados') : t('Usuario y contraseña quitados'));
    } catch (e) {
      toast(errorCode(e) === 'not_saved' ? t('Guarda primero la cámara') : (e as ApiError).message, 'error');
    } finally {
      setSavingCred(false);
    }
  };
  const res = test.res;

  return (
    <div class={`cam-row ${open ? 'is-open' : ''} ${bad ? 'is-invalid' : ''}`}>
      <div class="cam-row__head">
        <div class="cam-row__thumb" aria-hidden="true">
          {saved && thumbOk && cam.url ? (
            <img src={`/api/admin/cameras/${encodeURIComponent(cam.id)}/frame?n=${tick}`} alt="" loading="lazy" onError={() => setThumbOk(false)} />
          ) : (
            <Icon name="camera" size={22} />
          )}
        </div>
        <div class="cam-row__text">
          <strong>{cam.name || t('Sin nombre')}</strong>
          <span class="muted small">
            <span class="badge badge--soft">{t(TYPE_LABEL[cam.type])}</span> <span class="mono">{cam.type === 'go2rtc' ? `${cam.url} · ${cam.stream ?? ''}` : cam.url}</span>
          </span>
          {/* the id the doorbell webhook takes ("camera": "cam_…"; its name works too) */}
          <span class="cam-row__id muted small" title={t('Para el webhook del timbre: "camera": "{id}" (también vale su nombre).', { id: cam.id })}>
            <span>{t('Id')}</span> <code class="mono">{cam.id}</code>
            <button
              type="button"
              class="link-btn"
              aria-label={t('Copiar el id de {name}', { name: cam.name || cam.id })}
              onClick={async () => {
                if (await copyText(cam.id)) toast(t('Copiado'), 'ok', 1500);
                else toast(cam.id, 'info', 6000);
              }}
            >
              {t('Copiar')}
            </button>
          </span>
        </div>
        <div class="row-actions">
          <Button size="sm" variant="ghost" icon="edit" onClick={onToggle} aria-expanded={open}>
            {open ? t('Cerrar') : t('Editar')}
          </Button>
          <Button size="sm" variant="ghost" icon="trash" onClick={remove} aria-label={t('Quitar')}>
            {t('Quitar')}
          </Button>
        </div>
      </div>
      {open && (
        <div class="stack cam-row__body">
          <div class="grid grid--2">
            <Field label={t('Nombre')} error={errors[`${p}.name`]}>
              <TextInput value={cam.name} maxLength={40} error={!!errors[`${p}.name`]} onValue={(v) => put({ name: v })} />
            </Field>
            <Field label={t('Tipo')} error={errors[`${p}.type`]}>
              <Segmented
                full
                value={cam.type}
                options={types.map((x) => ({ value: x, label: t(TYPE_LABEL[x]) }))}
                onChange={(v) => put(v === 'go2rtc' ? { type: v, stream: cam.stream ?? '' } : { type: v, stream: undefined })}
              />
            </Field>
          </div>
          <Field label={cam.type === 'go2rtc' ? t('Dirección de go2rtc') : t('Dirección')} error={errors[`${p}.url`]} hint={t(URL_HINT[cam.type])}>
            <TextInput mono value={cam.url} placeholder={URL_PLACEHOLDER[cam.type]} error={!!errors[`${p}.url`]} onValue={(v) => put({ url: v })} prefix={<Icon name="link" size={14} />} />
          </Field>
          {cam.type === 'go2rtc' && (
            <Field label={t('Nombre del stream')} error={errors[`${p}.stream`]} hint={t('El nombre que tiene en la lista streams de go2rtc.')}>
              <TextInput mono value={cam.stream ?? ''} maxLength={64} placeholder="puerta" error={!!errors[`${p}.stream`]} onValue={(v) => put({ stream: v })} />
            </Field>
          )}
          <Field label={t('Nueva imagen cada')} hint={cam.type === 'snapshot' ? t('Entre 2 y 60 segundos. Solo mientras alguna pantalla la muestra.') : t('Para la imagen fija, cuando la tarjeta no está en directo. Entre 2 y 60 segundos.')}>
            <NumberInput value={cam.refreshSec} min={2} max={60} suffix="s" onValue={(v) => put({ refreshSec: Number.isFinite(v) ? Math.round(v) : 5 })} />
          </Field>
          <Field
            label={t('Usuario y contraseña')}
            hint={cam.type === 'go2rtc' ? t('Con go2rtc, el usuario y la contraseña de la cámara van en la configuración de go2rtc. Si tu go2rtc pide los suyos, Marco ve las fotos pero las pantallas no pueden verlo en directo.') : t('Si la cámara los pide. Se guardan solo en el servidor, solo se envían a esta dirección y nunca llegan a las pantallas.')}
          >
            {cred?.set && (
              <p class="wx-key-saved small">
                <Icon name="check" size={14} /> {t('Guardados para el usuario {user}', { user: cred.username || '-' })}
                {cred.otherUrl && <span class="err-text"> · {t('para otra dirección: guárdalos otra vez')}</span>}
              </p>
            )}
            <form
              class="cam-cred"
              onSubmit={(e) => {
                e.preventDefault();
                if (user || pass) void saveCred(user, pass);
              }}
            >
              <TextInput value={user} maxLength={128} autocomplete="off" placeholder={t('Usuario')} onValue={setUser} aria-label={t('Usuario')} />
              <TextInput type="password" value={pass} maxLength={256} autocomplete="new-password" placeholder={t('Contraseña')} onValue={setPass} aria-label={t('Contraseña')} />
              <Button type="submit" disabled={!saved || (!user && !pass)} loading={savingCred}>
                {t('Guardar')}
              </Button>
              {cred?.set && (
                <Button variant="danger" disabled={savingCred} onClick={() => void saveCred('', '')}>
                  {t('Quitar')}
                </Button>
              )}
            </form>
            {!saved && <p class="muted small">{t('Guarda la cámara para poder guardar su usuario y contraseña. Puedes probarlos antes con Probar.')}</p>}
          </Field>
          <div class="row-actions">
            <Button icon="play" loading={test.loading} onClick={runTest} disabled={!cam.url.trim()}>
              {t('Probar')}
            </Button>
            {res &&
              (res.ok ? (
                <span class="ok-text">
                  <Icon name="check" size={15} />{' '}
                  {res.width && res.height
                    ? t('Funciona: imagen de {w} × {h} ({size})', { w: res.width, h: res.height, size: formatBytes(res.bytes ?? 0) })
                    : t('Funciona ({size})', { size: formatBytes(res.bytes ?? 0) })}
                </span>
              ) : (
                <span class="err-text">
                  <Icon name="alert" size={15} /> {cameraErrorText(res.error)}
                </span>
              ))}
            {res?.ok && test.live === false && (
              <span class="err-text">
                <Icon name="alert" size={15} /> {t('Pero esta página no puede abrir el vídeo de go2rtc: añade api: origin: "*" en go2rtc.yaml, y usa https en go2rtc si Marco está en https.')}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** The cameras of a draft config, for pickers. */
export const draftCameras = (full: StoredConfig): CameraDef[] => full.cameras ?? [];
