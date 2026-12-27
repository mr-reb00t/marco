// Eventos locales > events from a photo, a PDF or a text: the dialog (web/import, the same as on the phone) and the card
// where the owner says who reads the documents. The provider and its model are config.ai, the key is write-only and saved for
// its address (server/eventImport.js); both are saved at once with the button of the card, not with the save bar.
import { useEffect, useState } from 'preact/hooks';
import { AI_PROVIDER_IDS, AI_PROVIDERS, aiSettings, aiUrlError } from '../../../server/core/eventImportCore.js';
import type { AiConfig, AiProviderId, AiTestResult, EventImportState, StoredConfig } from '../../shared/types';
import { ImportFlow } from '../../import/Import';
import { api, ApiError } from '../api';
import { isSelfHosted } from '../caps';
import { locale, t } from '../i18n';
import type { SectionProps } from '../sections/common';
import { toast } from './feedback';
import { Icon } from './icons';
import { Button, Callout, Card, Field, Modal, Select, TextInput } from './ui';

const codeOf = (e: unknown): string => {
  const b = (e as ApiError)?.body as { code?: unknown } | null | undefined;
  return typeof b?.code === 'string' ? b.code : (e as ApiError)?.message === 'network' ? 'network' : '';
};

/** Text of a failed test or save, for the person who can fix it (server/eventImport.js codes). */
export function readerErrorText(code: string | undefined): string {
  switch (code) {
    case 'invalid_url': return t('URL no válida');
    case 'https_required': return t('Esa dirección tiene que empezar por https://');
    case 'not_public': return isSelfHosted() ? t('Es una dirección de la red de casa: elige Ollama o LM Studio.') : t('Tiene que ser una dirección pública de internet');
    case 'not_local': return t('Esa dirección no es de la red de casa. Para un servidor de fuera, elige «Otro compatible con OpenAI».');
    case 'key_missing': return t('Falta la clave');
    case 'invalid_key': return t('Eso no parece una clave');
    case 'bad_key': return t('El proveedor no acepta la clave');
    case 'no_credit': return t('La cuenta del proveedor no tiene saldo o ha llegado a su límite.');
    case 'rate_limited': return t('El proveedor pide esperar un poco. Prueba dentro de un minuto.');
    case 'model_missing': return t('El proveedor no tiene ese modelo');
    case 'timeout': return t('No ha contestado a tiempo');
    case 'redirect': return t('Redirige a otra dirección: escribe la final.');
    case 'bad_answer': return t('Contesta, pero no se entiende. Prueba con otro modelo.');
    case 'refused': return t('No acepta la petición. Revisa el modelo.');
    case 'provider_error': return t('El proveedor ha fallado. Prueba dentro de un rato.');
    default: return t('No se pudo conectar. Revisa la dirección y que esté encendido.');
  }
}

/** Where each provider gives its keys. */
const KEY_PAGES: Partial<Record<AiProviderId, string>> = {
  openai: 'https://platform.openai.com/api-keys', gemini: 'https://aistudio.google.com/apikey', anthropic: 'https://platform.claude.com/settings/keys',
  mistral: 'https://console.mistral.ai/api-keys', openrouter: 'https://openrouter.ai/settings/keys',
};
/** A program at home needs a server at home. */
const providers = () => (isSelfHosted() ? AI_PROVIDER_IDS : AI_PROVIDER_IDS.filter((id) => !AI_PROVIDERS[id].local));
const nameOf = (id: AiProviderId) => (id === 'custom' ? t('Otro compatible con OpenAI') : AI_PROVIDERS[id].name);

export function ImportDialog({ onClose, onSaved, onSetup }: { onClose: () => void; onSaved: () => void; onSetup: () => void }) {
  const [st, setSt] = useState<EventImportState | null>(null);
  const [err, setErr] = useState(false);
  const [dirty, setDirty] = useState(false);
  useEffect(() => void api.eventImport().then(setSt, () => setErr(true)), []);
  return (
    <Modal title={t('Eventos de una foto, un PDF o un texto')} icon="sparkles" size="lg" autoFocus={false} onClose={onClose} dirty={dirty} discard={{ title: t('¿Cerrar sin añadirlos?'), body: t('Los eventos encontrados se perderán.') }}>
      {err ? <Callout kind="error">{t('No se pudo cargar. Cierra y vuelve a intentarlo.')}</Callout> : !st ? <span class="spinner" /> : (
        <ImportFlow
          tr={t} locale={locale()} reader={st.info} calendars={st.calendars} members={st.members} onClose={onClose} onSaved={onSaved} onDirty={setDirty} onSetup={onSetup}
          calls={{ read: (body, signal) => api.readDocument(body, signal), save: (body) => api.saveImport(body), codeOf }}
        />
      )}
    </Modal>
  );
}

const blank = (provider: AiProviderId): AiConfig => ({ provider, model: AI_PROVIDERS[provider].model, ...(AI_PROVIDERS[provider].own ? { url: AI_PROVIDERS[provider].url } : {}) });

export function ReaderCard({ saved, commit }: Pick<SectionProps, 'commit'> & { saved: StoredConfig }) {
  const [ai, setAi] = useState<AiConfig | null>(saved.ai ?? null);
  const [st, setSt] = useState<EventImportState | null>(null);
  const [key, setKey] = useState('');
  const [editKey, setEditKey] = useState(false);
  const [busy, setBusy] = useState<'' | 'test' | 'save'>('');
  const [test, setTest] = useState<AiTestResult | null>(null);
  const sig = JSON.stringify(saved.ai ?? null);
  useEffect(() => setAi(saved.ai ?? null), [sig]);
  useEffect(() => void api.eventImport().then(setSt, () => undefined), [sig]);

  const p = ai ? AI_PROVIDERS[ai.provider] : null;
  const s = aiSettings(ai);
  // the key the server has is of the saved provider's address: another one needs its own
  const here = aiSettings(saved.ai);
  const keySaved = Boolean(st?.key.set && !st.key.otherUrl && s && here && s.url && here.url && new URL(s.url).origin === new URL(here.url).origin);
  const urlError = ai && p?.own && ai.url !== undefined && ai.url !== '' ? aiUrlError(ai.provider, ai.url) : '';
  const missing = !ai ? false : !ai.model.trim() || (p?.own && !ai.url?.trim()) || Boolean(urlError) || (p?.key === 'yes' && !keySaved && !key.trim());
  const changed = JSON.stringify(ai) !== sig || Boolean(key.trim());
  const put = (patch: Partial<AiConfig>) => {
    setTest(null);
    setAi((x) => (x ? { ...x, ...patch } : x));
  };
  const pick = (v: string) => {
    setTest(null);
    setKey('');
    setEditKey(false);
    setAi(v ? (saved.ai?.provider === v ? saved.ai : blank(v as AiProviderId)) : null);
  };
  const clean = (): AiConfig => ({ ...ai!, model: ai!.model.trim(), ...(p?.own ? { url: ai!.url?.trim() } : {}) });

  const runTest = async () => {
    setBusy('test');
    setTest(null);
    try {
      setTest(await api.testAi({ ...clean(), ...(key.trim() ? { key: key.trim() } : {}) }));
    } catch (e) {
      setTest({ ok: false, error: codeOf(e) });
    } finally {
      setBusy('');
    }
  };
  const save = async () => {
    setBusy('save');
    try {
      const next = ai ? clean() : null;
      if (next && key.trim()) await api.setAiKey(key.trim(), next);
      if (!next && st?.key.set) await api.setAiKey('', blank('openai'));
      if (JSON.stringify(next) !== sig) {
        await commit((d) => {
          if (next) d.ai = next;
          else delete d.ai;
        });
      }
      setKey('');
      setEditKey(false);
      setSt(await api.eventImport());
      toast(next ? t('Guardado') : t('Proveedor quitado'));
    } catch (e) {
      toast(readerErrorText(codeOf(e)) || t('No se pudo guardar'), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <Card
      id="local-reader" scope="global" icon="sparkles" title={t('Quién lee las fotos y los PDF')}
      desc={isSelfHosted()
        ? t('Un modelo de IA, con tu clave o en un ordenador de casa, saca los eventos de una circular o de una cita. Marco los propone y tú decides cuáles se añaden.')
        : t('Un modelo de IA, con tu clave, saca los eventos de una circular o de una cita. Marco los propone y tú decides cuáles se añaden.')}
    >
      <div class="stack">
        <Field label={t('Proveedor')}>
          <Select
            value={ai?.provider ?? ''}
            options={[
              { value: '', label: t('Ninguno: solo textos, sin IA') },
              ...providers().map((id) => ({ value: id as string, label: nameOf(id), group: AI_PROVIDERS[id].local ? t('En casa') : t('En Internet, con tu clave') })),
            ]}
            onChange={pick}
          />
        </Field>
        {!ai && <p class="muted small">{t('Sin proveedor, Marco busca fechas y horas en los textos que pegues y en los PDF con texto. Acierta menos y no lee fotos.')}</p>}
        {ai && p && s && (
          <>
            {s.leaves ? (
              <Callout kind="warn">
                {t('Cada documento que alguien lea aquí o en su móvil se envía a {name}. Sus condiciones y sus precios son los de tu cuenta con ellos. Marco no guarda el documento.', { name: s.name || t('ese servidor') })}
              </Callout>
            ) : (
              <Callout kind="ok">{t('Los documentos no salen de casa: los lee un programa de tu red. Marco no los guarda.')}</Callout>
            )}
            {p.own && (
              <Field
                label={t('Dirección')} error={urlError ? readerErrorText(urlError) : undefined}
                hint={p.local ? t('Si Marco está en Docker o en otro equipo, pon la IP del ordenador donde está el programa, no localhost.') : t('La de su API, hasta /v1.')}
              >
                <TextInput mono value={ai.url ?? ''} error={!!urlError} placeholder={p.url || 'https://api.example.com/v1'} onValue={(v) => put({ url: v })} prefix={<Icon name="link" size={14} />} />
              </Field>
            )}
            {p.key !== 'no' && (
              <Field
                label={p.key === 'yes' ? t('Clave de API') : t('Clave de API (si la pide)')}
                hint={<>{KEY_PAGES[ai.provider] && <><a href={KEY_PAGES[ai.provider]} target="_blank" rel="noreferrer">{t('Consigue la tuya aquí')}</a>. </>}{t('Se guarda solo en el servidor y nunca se vuelve a mostrar.')}</>}
              >
                {keySaved && !editKey ? (
                  <div class="search-row">
                    <span class="wx-key-saved"><Icon name="check" size={14} /> {t('Clave guardada')} {st?.key.hint && <span class="mono muted">…{st.key.hint}</span>}</span>
                    <Button onClick={() => setEditKey(true)}>{t('Cambiar')}</Button>
                  </div>
                ) : (
                  <TextInput type="password" mono autocomplete="off" value={key} onValue={(v) => { setTest(null); setKey(v); }} placeholder={t('Pega aquí la clave')} prefix={<Icon name="key" size={14} />} />
                )}
              </Field>
            )}
            <Field label={t('Modelo')} hint={t('Tiene que poder ver imágenes para leer fotos. Uno pequeño y barato basta.')}>
              <TextInput mono value={ai.model} placeholder={p.model || 'google/gemma-4-e4b'} onValue={(v) => put({ model: v })} />
            </Field>
            {test && (test.ok
              ? test.vision ? <Callout kind="ok">{t('Funciona, y puede leer fotos.')}</Callout> : <Callout kind="warn">{t('Funciona, pero este modelo no ve imágenes: solo servirá para textos y PDF con texto.')}</Callout>
              : (
                <Callout kind="error">
                  {readerErrorText(test.error)}
                  {!!test.models?.length && <div class="pill-row">{test.models.map((m) => <button type="button" class="pill" onClick={() => put({ model: m })}>{m}</button>)}</div>}
                </Callout>
              ))}
          </>
        )}
        <div class="row-actions">
          {ai && <Button icon="play" loading={busy === 'test'} disabled={busy !== '' || (missing && !(p?.local && ai.url && !urlError))} onClick={() => void runTest()}>{t('Probar')}</Button>}
          <Button variant="primary" icon="check" loading={busy === 'save'} disabled={busy !== '' || !changed || missing} onClick={() => void save()}>{t('Guardar')}</Button>
        </div>
      </div>
    </Card>
  );
}
