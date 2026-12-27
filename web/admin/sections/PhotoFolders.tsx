// "Carpetas de fotos" (server/photoFolders.js): the card of the Galería page where the folders are set up (one of this
// server, or a WebDAV one: Nextcloud, Synology, QNAP), and the pickers of the photo settings and special backgrounds.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { FolderPick, PhotoFolder, PhotoFolderBrowse, PhotoFoldersStatus, PhotoFolderStatus, TestPhotoFolderResponse } from '../../shared/types';
import { RESCAN_DEFAULT, RESCAN_HOURS, davUrl } from '../../../server/core/folderCore.js';
import { api, ApiError } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Field, Modal, NOT_A_LOGIN, Segmented, Select, TextInput, ToggleRow } from '../components/ui';
import { relTime, t } from '../i18n';
import { formatBytes, uid } from '../util';
import type { SectionProps } from './common';

const MAX = 10;
const MAX_PICKS = 20;

/** Why a folder cannot be read (codes of server/webdav.js and photoFolders.js). */
export function folderErrorText(code: string | null | undefined): string {
  const text: Record<string, string> = {
    not_allowed: 'Esa carpeta no existe o Marco no tiene permiso para usarla.',
    denied: 'Marco no tiene permiso para leer esa carpeta.',
    not_found: 'La carpeta no existe.',
    auth: 'El servidor no acepta el usuario o la contraseña.',
    unreachable: 'No se puede conectar con esa dirección.',
    timeout: 'El servidor no responde a tiempo.',
    tls: 'Falla el certificado TLS. Si es autofirmado, márcalo abajo.',
    redirect: 'La dirección lleva a otra. Escribe la definitiva.',
    not_webdav: 'En esa dirección no hay una carpeta WebDAV.',
    too_large: 'La carpeta tiene demasiados archivos juntos.',
    invalid_url: 'URL no válida',
  };
  return code ? t(text[code] ?? 'No se puede leer la carpeta.') : '';
}

const errorCode = (e: unknown): string => ((e as ApiError)?.body as { error?: string } | undefined)?.error || 'unreachable';
const nPhotos = (n: number) => t('{n} fotos', { n });
/** "8 fotos · vídeos: 2", only what there is */
const counts = (photos: number, videos = 0) => [photos || !videos ? nPhotos(photos) : '', videos ? t('vídeos: {n}', { n: videos }) : ''].filter(Boolean).join(' · ');
const placeOf = (f: PhotoFolder) => {
  if (f.type === 'local') return f.path;
  const url = f.url.replace(/^https?:\/\//, '');
  try { return decodeURI(url); } catch { return url; }
};

/** What was left out of a folder and why, one sentence each. */
function skippedText(s: PhotoFolderStatus): string[] {
  return [
    s.skipped.heic ? t('Fotos HEIC que no se muestran: {n}. Este servidor no puede abrir ese formato; guárdalas como JPG.', { n: s.skipped.heic }) : '',
    s.skipped.large ? t('Fotos de más de 80 MB, que no se muestran: {n}.', { n: s.skipped.large }) : '',
    s.skipped.format ? t('Fotos en un formato que este servidor no puede abrir: {n}.', { n: s.skipped.format }) : '',
    s.partial ? t('Hay subcarpetas que no se han podido leer, o demasiadas fotos.') : '',
  ].filter(Boolean);
}

export function PhotoFoldersCard({ cfg, set, saved }: SectionProps) {
  const list = cfg.photoFolders ?? [];
  const [status, setStatus] = useState<PhotoFoldersStatus | null>(null);
  const [editing, setEditing] = useState<PhotoFolder | 'new' | null>(null);
  const [busy, setBusy] = useState('');
  const timer = useRef<number | undefined>(undefined);
  const savedSig = JSON.stringify(saved.photoFolders ?? []);

  const take = (s: PhotoFoldersStatus) => {
    setStatus(s);
    clearTimeout(timer.current);
    if (s.folders.some((f) => f.scanning)) timer.current = window.setTimeout(load, 2000);
  };
  const load = () => api.photoFolders().then(take, () => undefined);
  const scan = async (id: string) => {
    setBusy(id);
    try {
      take(await api.scanPhotoFolder(id));
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy('');
    }
  };
  // a folder that was just saved is read at once, so its photos are there when it is chosen
  useEffect(() => {
    void api.photoFolders().then((s) => {
      take(s);
      for (const f of s.folders) if (!f.scannedAt && !f.scanning) void scan(f.id);
    }, () => undefined);
    return () => clearTimeout(timer.current);
  }, [savedSig]);

  const remove = async (f: PhotoFolder) => {
    const ok = await confirmDialog({ title: t('¿Quitar «{name}»?', { name: f.name }), body: t('Las pantallas dejan de mostrar sus fotos. En la carpeta no se borra nada.'), confirm: t('Quitar'), danger: true });
    if (ok) set((d) => void (d.photoFolders = (d.photoFolders ?? []).filter((x) => x.id !== f.id)));
  };
  const clear = async () => {
    setBusy('cache');
    try {
      const r = await api.clearPhotoFolderCache();
      toast(t('Copias borradas: {size}', { size: formatBytes(r.freed) }));
      load();
    } catch (e) {
      toast((e as ApiError).message, 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <Card
      id="photos-folders"
      scope="global"
      title={t('Carpetas de fotos')}
      icon="folder"
      desc={t('Fotos que ya tienes en un NAS o en este servidor. Marco solo las lee: no cambia ni borra nada.')}
      actions={
        <Button size="sm" icon="plus" disabled={list.length >= MAX} onClick={() => setEditing('new')}>
          {t('Añadir carpeta')}
        </Button>
      }
    >
      {!list.length ? (
        <p class="muted small">{t('Una carpeta de este servidor, o una de Nextcloud, Synology o QNAP por WebDAV. Después se elige en Fondo, en una tarjeta de foto o en un fondo especial.')}</p>
      ) : (
        <ul class="pf-list">
          {list.map((f) => {
            const s = status?.folders.find((x) => x.id === f.id);
            const live = saved.photoFolders?.some((x) => x.id === f.id);
            const problem = s?.password.otherUrl ? t('La contraseña guardada es de otra dirección. Escríbela otra vez.') : folderErrorText(s?.error);
            return (
              <li class="pf">
                <span class="pf__pics" aria-hidden="true">
                  {s?.samples.length ? s.samples.map((u) => <img src={`${u}&w=128&h=128`} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />) : <Icon name="folder" size={22} />}
                </span>
                <div class="pf__text">
                  <strong>{f.name}</strong>
                  <span class="muted small pf__place">{placeOf(f)}</span>
                  {!live ? (
                    <span class="muted small">{t('Guarda los cambios para leer la carpeta.')}</span>
                  ) : s ? (
                    <span class="small">
                      {s.scanning ? t('Leyendo la carpeta…') : s.scannedAt ? `${[counts(s.photos, s.videos), s.live ? `Live Photos: ${s.live}` : ''].filter(Boolean).join(' · ')} · ${t('leída {when}', { when: relTime(s.scannedAt) })}` : t('Sin leer todavía')}
                      {!s.inUse && !!s.photos && <span class="muted"> · {t('ninguna pantalla la usa')}</span>}
                    </span>
                  ) : null}
                  {problem && !s?.scanning && (
                    <span class="err-text small">
                      <Icon name="alert" size={14} /> {problem}
                    </span>
                  )}
                  {s && skippedText(s).map((x) => <span class="muted small">{x}</span>)}
                </div>
                <div class="pf__acts">
                  <Button size="sm" variant="ghost" icon="refresh" loading={busy === f.id || !!s?.scanning} disabled={!live} title={t('Leer otra vez')} onClick={() => void scan(f.id)}>
                    {t('Leer otra vez')}
                  </Button>
                  <Button size="sm" icon="edit" onClick={() => setEditing(f)}>
                    {t('Editar')}
                  </Button>
                  <button type="button" class="icon-btn icon-btn--danger" aria-label={t('Quitar')} title={t('Quitar')} onClick={() => void remove(f)}>
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {!!status?.cache.files && (
        <div class="row-actions">
          <span class="muted small">{t('Copias reducidas en este servidor: {n} ({size})', { n: status.cache.files, size: formatBytes(status.cache.bytes) })}</span>
          <Button size="sm" variant="ghost" icon="trash" loading={busy === 'cache'} onClick={() => void clear()}>
            {t('Borrar copias')}
          </Button>
        </div>
      )}
      {editing && (
        <FolderDialog
          folder={editing === 'new' ? null : editing}
          status={status}
          onClose={() => setEditing(null)}
          onDone={(f) => {
            set((d) => {
              const l = d.photoFolders ?? [];
              d.photoFolders = l.some((x) => x.id === f.id) ? l.map((x) => (x.id === f.id ? f : x)) : [...l, f];
            });
            setEditing(null);
          }}
        />
      )}
    </Card>
  );
}

type Draft = { id: string; name: string; type: 'local' | 'webdav'; path: string; url: string; user: string; insecureTls: boolean; rescanHours: number };
const toDraft = (f: PhotoFolder | null): Draft => ({
  id: f?.id ?? uid('pf'), name: f?.name ?? '', type: f?.type ?? 'local', path: f?.type === 'local' ? f.path : '', url: f?.type === 'webdav' ? f.url : '',
  user: f?.type === 'webdav' ? f.user : '', insecureTls: f?.type === 'webdav' && f.insecureTls === true, rescanHours: f?.rescanHours ?? RESCAN_DEFAULT,
});
const toFolder = (d: Draft): PhotoFolder => ({
  id: d.id, name: d.name.trim(),
  ...(d.type === 'local' ? { type: 'local' as const, path: d.path.trim() } : { type: 'webdav' as const, url: davUrl(d.url), user: d.user.trim(), ...(d.insecureTls ? { insecureTls: true } : {}) }),
  ...(d.rescanHours === RESCAN_DEFAULT ? {} : { rescanHours: d.rescanHours }),
});

function FolderDialog({ folder, status, onClose, onDone }: { folder: PhotoFolder | null; status: PhotoFoldersStatus | null; onClose: () => void; onDone: (f: PhotoFolder) => void }) {
  const [d, setD] = useState<Draft>(() => toDraft(folder));
  const [password, setPassword] = useState('');
  const [test, setTest] = useState<{ loading: boolean; res?: TestPhotoFolderResponse }>({ loading: false });
  const [browsing, setBrowsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const start = useRef(JSON.stringify(d));
  const upd = (p: Partial<Draft>) => {
    setD((x) => ({ ...x, ...p }));
    setTest({ loading: false });
  };
  const st = status?.folders.find((x) => x.id === d.id);
  const url = davUrl(d.url);
  // the stored password only goes to the address and user it was saved for
  const same = folder?.type === 'webdav' && d.type === 'webdav' && folder.user === d.user.trim() && !!url && new URL(folder.url).origin === new URL(url).origin;
  const kept = !!st?.password.set && !st.password.otherUrl && same;
  const ready = d.type === 'local' ? !!d.path.trim() : !!url;
  const run = async () => {
    setTest({ loading: true });
    try {
      setTest({ loading: false, res: await api.testPhotoFolder({ ...toFolder(d), ...(password ? { password } : {}) }) });
    } catch (e) {
      setTest({ loading: false, res: { ok: false, error: errorCode(e) } });
    }
  };
  const done = async () => {
    setSaving(true);
    try {
      if (d.type === 'webdav' && password) await api.setPhotoFolderPassword(d.id, { password, url, user: d.user.trim() });
      else if (d.type === 'local' && st?.password.set) await api.setPhotoFolderPassword(d.id, { password: '', url: '', user: '' });
      onDone(toFolder({ ...d, name: d.name.trim() || suggested }));
    } catch (e) {
      toast((e as ApiError).message, 'error');
      setSaving(false);
    }
  };
  // a name nobody typed: the last part of the address
  const tail = (d.type === 'local' ? d.path : url).split(/[\\/]/).filter(Boolean).at(-1) ?? '';
  let suggested = tail;
  try { suggested = decodeURIComponent(tail); } catch { /* as it is */ }
  const res = test.res;
  return (
    <Modal
      title={folder ? t('Editar carpeta') : t('Añadir carpeta')}
      icon="folder"
      size="md"
      onClose={onClose}
      dirty={start.current !== JSON.stringify(d) || !!password}
      footer={
        <>
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button variant="primary" loading={saving} disabled={!ready || !(d.name.trim() || suggested)} onClick={() => void done()}>
            {folder ? t('Listo') : t('Añadir')}
          </Button>
        </>
      }
    >
      <div class="stack">
        <Field label={t('Dónde están las fotos')}>
          <Segmented
            full
            value={d.type}
            options={[
              { value: 'local' as const, label: t('En este servidor'), icon: 'folder' },
              { value: 'webdav' as const, label: t('NAS o nube'), icon: 'cloud' },
            ]}
            onChange={(type) => upd({ type })}
          />
        </Field>
        {d.type === 'local' ? (
          <>
            <Field label={t('Carpeta')} hint={status?.roots.length ? t('Dentro de: {roots}', { roots: status.roots.join(', ') }) : undefined}>
              <div class="search-row">
                <TextInput mono value={d.path} onValue={(path) => upd({ path })} placeholder={status?.roots[0] ? `${status.roots[0]}/…` : '/photos'} />
                <Button icon="search" disabled={!status?.roots.length} onClick={() => setBrowsing(!browsing)}>
                  {t('Buscar')}
                </Button>
              </div>
            </Field>
            {browsing && <Browser start={d.path} onPick={(path) => upd({ path })} />}
            {status && !status.roots.length && <Callout kind="warn">{t('Este servidor no permite ninguna carpeta todavía. Pon la ruta en la variable MARCO_PHOTO_ROOTS y reinicia Marco. Con Docker, monta antes la carpeta como volumen de solo lectura.')}</Callout>}
          </>
        ) : (
          <>
            <Field label={t('Dirección WebDAV')} error={d.url && !url ? t('URL no válida') : undefined} hint={t('Nextcloud: https://nube.example.com/remote.php/dav/files/USUARIO/Fotos')}>
              <TextInput mono inputMode="url" value={d.url} error={!!d.url && !url} onValue={(v) => upd({ url: v })} placeholder="https://nas.local:5006/photo" prefix={<Icon name="link" size={14} />} />
            </Field>
            <div class="grid grid--2">
              <Field label={t('Usuario')}>
                <TextInput value={d.user} autocomplete="off" {...NOT_A_LOGIN} onValue={(user) => upd({ user })} />
              </Field>
              <Field label={t('Contraseña de aplicación')} hint={kept ? t('Hay una guardada. Déjala vacía para no cambiarla.') : undefined}>
                <TextInput type="password" value={password} autocomplete="new-password" {...NOT_A_LOGIN} placeholder={kept ? '••••••••' : ''} onValue={(v) => { setPassword(v); setTest({ loading: false }); }} />
              </Field>
            </div>
            <p class="muted small">{t('Mejor una contraseña de aplicación que la tuya: en Nextcloud, Ajustes > Seguridad. En Synology y QNAP, crea un usuario que solo pueda leer las fotos.')}</p>
            {/^http:/i.test(url) && <Callout kind="warn">{t('Con http la contraseña viaja sin cifrar por tu red.')}</Callout>}
            {/^https:/i.test(url) && <ToggleRow label={t('Certificado autofirmado')} hint={t('Acepta certificados HTTPS autofirmados (solo en tu red local)')} checked={d.insecureTls} onChange={(insecureTls) => upd({ insecureTls })} />}
          </>
        )}
        <div class="grid grid--2">
          <Field label={t('Nombre')}>
            <TextInput value={d.name} maxLength={60} placeholder={suggested} onValue={(name) => setD((x) => ({ ...x, name }))} />
          </Field>
          <Field label={t('Buscar fotos nuevas')}>
            <Select value={d.rescanHours} options={RESCAN_HOURS.map((h) => ({ value: h, label: h === 1 ? t('Cada hora') : h === 24 ? t('Cada día') : t('Cada 6 horas') }))} onChange={(rescanHours) => setD((x) => ({ ...x, rescanHours }))} />
          </Field>
        </div>
        <div class="row-actions">
          <Button icon="play" loading={test.loading} disabled={!ready} onClick={() => void run()}>
            {t('Probar')}
          </Button>
          {res && (
            <span class={res.ok ? 'ok-text' : 'err-text'} role="status">
              <Icon name={res.ok ? 'check' : 'alert'} size={15} /> {res.ok ? t('Se puede leer. En el primer nivel: {photos}, carpetas: {dirs}.', { photos: nPhotos(res.photos ?? 0), dirs: res.dirs ?? 0 }) : folderErrorText(res.error)}
            </span>
          )}
        </div>
        {!!res?.heic && <Callout kind="warn">{t('Fotos HEIC que no se muestran: {n}. Este servidor no puede abrir ese formato; guárdalas como JPG.', { n: res.heic })}</Callout>}
      </div>
    </Modal>
  );
}

/** Folders of the server, one level at a time, inside the allowed ones. */
function Browser({ start, onPick }: { start: string; onPick: (path: string) => void }) {
  const [at, setAt] = useState<PhotoFolderBrowse | null>(null);
  const [err, setErr] = useState('');
  const go = (path: string): Promise<void> =>
    api.browsePhotoFolder(path).then(
      (b) => {
        setAt(b);
        setErr('');
        if (b.path) onPick(b.path);
      },
      (e) => (path ? go('') : setErr(folderErrorText(errorCode(e))))
    );
  useEffect(() => void go(start.trim()), []);
  if (err) return <Callout kind="error">{err}</Callout>;
  if (!at) return <p class="muted small">{t('Cargando…')}</p>;
  return (
    <div class="pf-browse">
      {at.path && (
        <button type="button" class="pf-browse__row" onClick={() => void go(at.parent ?? '')}>
          <Icon name="left" size={15} /> <span>{t('Subir un nivel')}</span>
          {at.photos !== undefined && <small class="muted">{t('Aquí: {photos}', { photos: nPhotos(at.photos) })}</small>}
        </button>
      )}
      {at.dirs.map((x) => (
        <button type="button" class="pf-browse__row" onClick={() => void go(x.path)}>
          <Icon name="folder" size={15} /> <span>{x.name}</span>
          <Icon name="right" size={14} />
        </button>
      ))}
      {at.path && !at.dirs.length && <p class="muted small">{t('No tiene más carpetas dentro.')}</p>}
    </div>
  );
}

/** The folders and what is in them, once for the page. */
function useFolders() {
  const [status, setStatus] = useState<PhotoFoldersStatus | null>(null);
  useEffect(() => void api.photoFolders().then(setStatus, () => setStatus({ roots: [], heic: false, sharp: false, cache: { files: 0, bytes: 0 }, folders: [] })), []);
  return status;
}
const keyOf = (p: FolderPick) => `${p.id}|${p.sub}`;
const leaf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

function SetUpNote() {
  return (
    <Callout kind="warn">
      {t('Todavía no hay ninguna carpeta de fotos.')}{' '}
      <a href="#/photos/photos-folders">
        <strong>{t('Añadir carpeta')}</strong>
      </a>
    </Callout>
  );
}

/** Which folders, or folders inside them, a photo setting plays. */
export function FolderPicker({ value, onChange, error, privacy }: { value: FolderPick[]; onChange: (v: FolderPick[]) => void; error?: string; privacy: boolean }) {
  const status = useFolders();
  // what is chosen inside a folder is in sight from the start
  const [open, setOpen] = useState<Set<string>>(() => new Set(value.filter((p) => p.sub).flatMap((p) => p.sub.split('/').map((_, i, a) => `${p.id}|${a.slice(0, i).join('/')}`))));
  const [q, setQ] = useState('');
  const picked = new Set(value.map(keyOf));
  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (status?.folders ?? []).flatMap((f) => {
      const parents = new Set(f.dirs.map((x) => x.path.slice(0, Math.max(0, x.path.lastIndexOf('/')))));
      const subs = f.dirs.filter((x) => {
        if (needle) return x.path.toLowerCase().includes(needle);
        // a closed folder hides what is in it
        const up = x.path.split('/').slice(0, -1);
        return up.every((_, i) => open.has(`${f.id}|${up.slice(0, i + 1).join('/')}`)) && open.has(`${f.id}|`);
      });
      const top = { id: f.id, sub: '', count: f.photos, videos: f.videos, depth: 0, more: f.dirs.length > 0, label: f.name, error: f.error };
      return [
        ...(needle && !subs.length && !top.label.toLowerCase().includes(needle) ? [] : [top]),
        ...subs.slice(0, 200).map((x) => ({ id: f.id, sub: x.path, count: x.count, videos: x.videos, depth: needle ? 1 : x.path.split('/').length, more: !needle && parents.has(x.path), label: needle ? x.path : leaf(x.path), error: null })),
      ];
    });
  }, [status, open, q]);
  if (!status) return <p class="muted small">{t('Cargando…')}</p>;
  if (!status.folders.length) return <SetUpNote />;
  const known = new Set(status.folders.flatMap((f) => [`${f.id}|`, ...f.dirs.map((x) => `${f.id}|${x.path}`)]));
  const gone = value.filter((p) => !known.has(keyOf(p)));
  const toggle = (p: FolderPick) => {
    const k = keyOf(p);
    if (picked.has(k)) return onChange(value.filter((x) => keyOf(x) !== k));
    // the whole of a folder takes the place of its parts
    const rest = value.filter((x) => !(x.id === p.id && (p.sub === '' || x.sub.startsWith(`${p.sub}/`))));
    onChange([...rest, p].slice(-MAX_PICKS));
  };
  const flip = (k: string) => setOpen((s) => { const n = new Set(s); if (!n.delete(k)) n.add(k); return n; });
  const inside = (r: FolderPick) => r.sub !== '' && value.some((v) => v.id === r.id && keyOf(v) !== keyOf(r) && (v.sub === '' || r.sub.startsWith(`${v.sub}/`)));
  return (
    <>
      <Field label={t('Carpetas')} hint={t('Cada carpeta incluye las que tiene dentro.')} error={error}>
        {status.folders.some((f) => f.dirs.length > 12) && <TextInput value={q} onValue={setQ} placeholder={t('Buscar')} prefix={<Icon name="search" size={14} />} />}
        <ul class="pf-pick" role="group">
          {rows.map((r) => {
            const k = keyOf(r);
            const on = picked.has(k);
            const implied = inside(r);
            return (
              <li class={`pf-pick__row ${on || implied ? 'is-active' : ''}`} style={{ '--depth': r.depth } as any}>
                {r.more ? (
                  <button type="button" class={`pf-pick__more ${open.has(k) ? 'is-open' : ''}`} aria-expanded={open.has(k)} aria-label={t('Ver sus carpetas')} onClick={() => flip(k)}>
                    <Icon name="right" size={14} />
                  </button>
                ) : (
                  <span class="pf-pick__more" />
                )}
                <button type="button" class="pf-pick__name" aria-pressed={on || implied} disabled={implied} onClick={() => toggle({ id: r.id, sub: r.sub })}>
                  <Icon name="folder" size={16} />
                  <span>{r.label}</span>
                  <small class={r.error ? 'err-text' : 'muted'}>{r.error ? folderErrorText(r.error) : counts(r.count, r.videos)}</small>
                  {(on || implied) && <Icon name="check" size={16} />}
                </button>
              </li>
            );
          })}
        </ul>
      </Field>
      {gone.length > 0 && (
        <Callout kind="warn">
          {t('Ya no existe: {names}', { names: gone.map((p) => p.sub || status.folders.find((f) => f.id === p.id)?.name || t('una carpeta quitada')).join(', ') })}{' '}
          <Button size="sm" variant="ghost" onClick={() => onChange(value.filter((p) => known.has(keyOf(p))))}>
            {t('Quitar')}
          </Button>
        </Callout>
      )}
      {!value.length && <Callout kind="warn">{t('Sin carpetas elegidas: se muestran fotos de stock')}</Callout>}
      {privacy && <Callout>{t('En modo privado se usan fotos de stock')}</Callout>}
    </>
  );
}

/** One folder, for a special background. */
export function FolderSelect({ value, onChange, error }: { value: FolderPick; onChange: (v: FolderPick) => void; error?: boolean }) {
  const status = useFolders();
  const options = (status?.folders ?? []).flatMap((f) => {
    const group = f.name;
    return [{ value: `${f.id}|`, label: `${t('Toda la carpeta')} (${f.photos + f.videos})`, group }, ...f.dirs.slice(0, 300).map((x) => ({ value: `${f.id}|${x.path}`, label: `${x.path} (${x.count + (x.videos ?? 0)})`, group }))];
  });
  const now = value.id ? keyOf(value) : '';
  return (
    <Select
      error={error}
      value={now}
      options={[
        { value: '', label: status ? t('Elige una carpeta') : t('Cargando…') },
        ...(now && status && !options.some((o) => o.value === now) ? [{ value: now, label: `${value.sub || status.folders.find((f) => f.id === value.id)?.name || ''} · ${t('ya no existe')}` }] : []),
        ...options,
      ]}
      onChange={(v) => {
        const i = v.indexOf('|');
        onChange(i < 0 ? { id: '', sub: '' } : { id: v.slice(0, i), sub: v.slice(i + 1) });
      }}
    />
  );
}
