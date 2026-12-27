// "De la comunidad" of the template picker: the screen designs published on marcohome.app. Opening it is what makes
// this server ask for the list (server/designs.js); the pictures come through the server too. Using one goes through
// the editor's own import of a screen file, so it asks, marks and undoes the same way.
import { useCallback, useEffect, useState } from 'preact/hooks';
import type { CommunityDesign, DesignNeed } from '../../shared/types';
import { ApiError, api } from '../api';
import { toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Segmented, ToggleRow } from '../components/ui';
import { getLang, t } from '../i18n';

const NEED_TEXT: Record<DesignNeed, string> = {
  'home-assistant': 'Necesita Home Assistant',
  touch: 'Para una pantalla táctil',
  keys: 'Alguna tarjeta necesita una clave gratuita',
};

const ERROR_TEXT: Record<string, string> = {
  designs_offline: 'No se ha podido conectar con marcohome.app. Comprueba que el servidor tiene internet y vuelve a intentarlo.',
  designs_invalid: 'marcohome.app ha respondido algo que Marco no entiende. Prueba más tarde.',
  newer_version: 'Este diseño está hecho para una versión más nueva de Marco. Actualiza Marco para usarlo.',
  not_found: 'Ese diseño ya no está en marcohome.app.',
};

const errorText = (e: unknown): string => {
  const code = e instanceof ApiError ? (e.body as { error?: unknown } | null)?.error : '';
  return typeof code === 'string' && ERROR_TEXT[code] ? t(ERROR_TEXT[code]) : e instanceof Error ? e.message : String(e);
};

const inLang = (texts: CommunityDesign['name']): string => texts[getLang()] ?? texts.en ?? '';

type Shape = 'all' | 'landscape' | 'portrait';

export function CommunityDesigns(props: {
  /** the orientation the editor shows: designs that fit it come first */
  portrait: boolean;
  /** Home Assistant is on for this server */
  ha: boolean;
  /** the editor's import: resolves when the owner has said yes or no */
  onUse: (file: unknown) => Promise<void>;
}) {
  const [list, setList] = useState<CommunityDesign[] | null>(null);
  const [error, setError] = useState('');
  const [shape, setShape] = useState<Shape>('all');
  const [noHa, setNoHa] = useState(!props.ha);
  const [busy, setBusy] = useState('');
  const load = useCallback(async () => {
    setError('');
    try {
      setList((await api.communityDesigns()).designs);
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => void load(), []);

  const use = async (d: CommunityDesign) => {
    setBusy(d.slug);
    try {
      await props.onUse((await api.communityDesign(d.slug)).file);
    } catch (e) {
      toast(errorText(e), 'error');
    } finally {
      setBusy('');
    }
  };

  const fits = (d: CommunityDesign, s: 'landscape' | 'portrait') => d.orientation === 'both' || d.orientation === s;
  const now = props.portrait ? 'portrait' : 'landscape';
  const shown = (list ?? [])
    .filter((d) => (shape === 'all' || fits(d, shape)) && !(noHa && d.needs.includes('home-assistant')))
    .sort((a, b) => Number(fits(b, now)) - Number(fits(a, now)));

  return (
    <div class="bld-com">
      <p class="muted small bld-com__note">
        {t('Pantallas ya hechas que se publican en marcohome.app. Marco solo se conecta a esa web mientras usas esta parte, y no envía nada tuyo.')}{' '}
        <a href="https://marcohome.app/designs/" target="_blank" rel="noopener noreferrer">
          {t('Ver la web y cómo enviar la tuya')} <Icon name="external" size={12} />
        </a>
      </p>
      {error && (
        <>
          <Callout kind="error">{error}</Callout>
          <Button size="sm" icon="refresh" onClick={() => void load()}>
            {t('Reintentar')}
          </Button>
        </>
      )}
      {!error && !list && <p class="muted" role="status">{t('Cargando…')}</p>}
      {list && (
        <>
          <div class="bld-com__filter">
            <Segmented
              size="sm"
              value={shape}
              onChange={setShape}
              options={[{ value: 'all', label: t('Todos') }, { value: 'landscape', label: t('Horizontal') }, { value: 'portrait', label: t('Vertical') }]}
            />
            <ToggleRow label={t('Sin Home Assistant')} checked={noHa} onChange={setNoHa} />
          </div>
          {!shown.length && <p class="muted">{t('Ningún diseño cumple esos filtros.')}</p>}
          <ul class="bld-com__list">
            {shown.map((d) => (
              <li key={d.slug} class="bld-com__item">
                <div class="bld-com__shot">
                  <img src={`/api/admin/designs/${d.slug}/preview`} width={d.preview.width} height={d.preview.height} loading="lazy" decoding="async" alt="" />
                </div>
                <h5>{inLang(d.name)}</h5>
                <p class="small">{inLang(d.description)}</p>
                <p class="muted small">
                  {[
                    d.orientation === 'both' ? t('Horizontal y vertical') : d.orientation === 'portrait' ? t('Vertical') : t('Horizontal'),
                    ...d.needs.map((n) => t(NEED_TEXT[n])),
                    ...(d.author.name ? [t('De {name}', { name: d.author.name })] : []),
                  ].join(' · ')}
                </p>
                {d.newer ? (
                  <p class="small bld-com__newer">{t('Necesita Marco {v} o posterior. Actualiza Marco para usarlo.', { v: d.minVersion })}</p>
                ) : (
                  <Button size="sm" loading={busy === d.slug} disabled={!!busy} onClick={() => void use(d)}>
                    {t('Usar este')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
