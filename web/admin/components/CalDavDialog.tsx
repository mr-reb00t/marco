// Linking a CalDAV account (C4): iCloud, Fastmail, Nextcloud or any other server. The password goes to the server once,
// is tried there and never comes back.
import { useState } from 'preact/hooks';
import type { CaldavAccount } from '../../shared/types';
import { api, ApiError } from '../api';
import { has } from '../caps';
import { t } from '../i18n';
import { Button, Callout, Field, Modal, Segmented, TextInput, ToggleRow } from './ui';

export type CaldavPreset = 'icloud' | 'fastmail' | 'nextcloud' | 'other';

/** Where each service keeps its calendars, what it calls the user, and how to get a password for Marco (Spanish keys). */
const PRESETS: Record<CaldavPreset, { url?: string; user: string; placeholder: string; steps: string[] }> = {
  icloud: {
    url: 'https://caldav.icloud.com/',
    user: 'Correo de tu cuenta de Apple',
    placeholder: 'ana@icloud.com',
    steps: [
      'Entra en account.apple.com y abre «Inicio de sesión y seguridad».',
      'En «Contraseñas para apps», crea una y llámala Marco.',
      'Copia aquí la contraseña que aparece. La de tu cuenta de Apple no sirve.',
    ],
  },
  fastmail: {
    url: 'https://caldav.fastmail.com/',
    user: 'Correo de Fastmail',
    placeholder: 'ana@fastmail.com',
    steps: [
      'En Fastmail, abre Settings → Privacy & Security → Manage app passwords and access.',
      'Crea una contraseña nueva con acceso a los calendarios (CalDAV) y cópiala aquí.',
    ],
  },
  nextcloud: {
    user: 'Usuario',
    placeholder: 'ana',
    steps: [
      'En Nextcloud, abre Ajustes → Seguridad → Dispositivos y sesiones.',
      'Escribe Marco como nombre, pulsa «Crear nueva contraseña de aplicación» y cópiala aquí.',
    ],
  },
  other: { user: 'Usuario', placeholder: '', steps: [] },
};

/** The address to try: a Nextcloud is often typed without the path its calendars are under. */
export function caldavUrlOf(preset: CaldavPreset, url: string): string {
  const u = url.trim();
  const full = u && !/^https?:\/\//i.test(u) ? `https://${u}` : u;
  return preset === 'nextcloud' && full && !/\/remote\.php\b/.test(full) ? `${full.replace(/\/+$/, '')}/remote.php/dav` : full;
}

export function CalDavDialog({ preset: first = 'icloud', account, onClose, onDone, onPublicLink }: {
  preset?: CaldavPreset;
  /** the account whose password is asked again */
  account?: CaldavAccount;
  onClose: () => void;
  onDone: () => void;
  /** iCloud: use the calendar's public link instead (no account) */
  onPublicLink?: () => void;
}) {
  const [preset, setPreset] = useState<CaldavPreset>(account ? 'other' : first);
  const [url, setUrl] = useState('');
  const [user, setUser] = useState(account?.user ?? '');
  const [password, setPassword] = useState('');
  const [insecureTls, setInsecureTls] = useState(account?.insecureTls === true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const p = PRESETS[preset];
  const address = account?.url ?? p.url ?? caldavUrlOf(preset, url);
  const ready = !!address && !!user.trim() && !!password;

  const connect = async (e?: Event) => {
    e?.preventDefault();
    if (!ready || busy) return;
    setBusy(true);
    setError('');
    try {
      await api.caldavConnect({ url: address, user: user.trim(), password, ...(insecureTls ? { insecureTls } : {}), ...(account ? { id: account.id } : {}) });
      onDone();
    } catch (err) {
      const to = (err as ApiError).body as { error?: string; to?: string } | undefined;
      setError(to?.error === 'caldav_redirected' && to.to ? t('Esa dirección lleva a {to}. Si es tu servidor, escribe esa.', { to: to.to }) : (err as ApiError).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={account ? t('Volver a conectar {name}', { name: account.user }) : t('Calendarios por CalDAV')}
      icon={preset === 'icloud' ? 'apple' : 'calendar'}
      size="sm"
      autoFocus={!!account}
      dirty={!!(password || url)}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{t('Cancelar')}</Button>
          <Button variant="primary" icon="link" loading={busy} disabled={!ready} onClick={connect}>{t('Conectar')}</Button>
        </>
      }
    >
      <form class="stack" onSubmit={connect}>
        {!account && (
          <Segmented<CaldavPreset>
            full
            value={preset}
            options={[
              { value: 'icloud', label: 'iCloud' },
              { value: 'fastmail', label: 'Fastmail' },
              { value: 'nextcloud', label: 'Nextcloud' },
              { value: 'other', label: t('Otro') },
            ]}
            onChange={(v) => { setPreset(v); setError(''); }}
          />
        )}
        {p.steps.length > 0 && <ol class="howto">{p.steps.map((s) => <li key={s}>{t(s)}</li>)}</ol>}
        {!account && !p.url && (
          <Field label={t('Dirección del servidor')} hint={preset === 'nextcloud' ? undefined : t('La que da tu servicio para CalDAV. También vale solo el nombre del servidor.')}>
            <TextInput mono inputMode="url" autocomplete="off" value={url} placeholder={preset === 'nextcloud' ? 'https://nube.example.com' : 'https://calendario.example.com/dav'} onValue={setUrl} />
          </Field>
        )}
        <Field label={t(p.user)}>
          <TextInput value={user} autocomplete="off" disabled={!!account} placeholder={p.placeholder} onValue={setUser} />
        </Field>
        <Field label={preset === 'other' ? t('Contraseña') : t('Contraseña de aplicación')}>
          <TextInput type="password" autocomplete="off" value={password} onValue={setPassword} />
        </Field>
        {!account && !p.url && has('insecureTls') && (
          <ToggleRow label={t('Certificado autofirmado')} hint={t('Acepta certificados HTTPS autofirmados (solo en tu red local)')} checked={insecureTls} onChange={setInsecureTls} />
        )}
        {error && <Callout kind="error">{error}</Callout>}
        {preset === 'icloud' && onPublicLink && (
          <p class="muted small">
            {t('¿No quieres dar una contraseña?')}{' '}
            <button type="button" class="link-btn" onClick={onPublicLink}>{t('Usar el enlace público de un calendario')}</button>
          </p>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
