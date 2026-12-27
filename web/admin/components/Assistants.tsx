// API y webhooks > Assistants (MCP): access for an assistant (Claude, ChatGPT, Home Assistant…) with a token of its own, and
// what to paste in each one. The server is POST /mcp (server/routes/mcp.js).
import { useState } from 'preact/hooks';
import type { ApiTokenCreated, ApiTokenInfo, TokenScope } from '../../shared/types';
import { api, ApiError } from '../api';
import { relTime, t } from '../i18n';
import { noAddress, serverOrigin } from '../origin';
import { CodeBlock, isLanHost } from '../sections/Api';
import { toast } from './feedback';
import { Icon } from './icons';
import { Button, Callout, Card, Field, Modal, Segmented, TextInput } from './ui';

export const isAssistant = (tk: ApiTokenInfo) => Boolean(tk.scopes?.some((s) => s.startsWith('mcp:')));
const canWrite = (tk: ApiTokenInfo) => Boolean(tk.scopes?.includes('mcp:write'));

type Client = 'claude' | 'code' | 'chatgpt' | 'ha' | 'other';
const CLIENTS: { value: Client; label: string; name: string }[] = [
  { value: 'claude', label: 'Claude', name: 'Claude' },
  { value: 'code', label: 'Claude Code', name: 'Claude Code' },
  { value: 'chatgpt', label: 'ChatGPT', name: 'ChatGPT' },
  { value: 'ha', label: 'Home Assistant', name: 'Home Assistant' },
  { value: 'other', label: 'Otros', name: 'Asistente' },
];

/** What to do and to paste in each assistant. */
function Setup({ client, token }: { client: Client; token: string }) {
  const origin = serverOrigin();
  if (!origin) {
    return (
      <div class="stack">
        <Callout kind="warn">{noAddress()}</Callout>
        <CodeBlock lang="token" code={token} />
      </div>
    );
  }
  const { protocol, hostname } = new URL(origin);
  const url = `${origin}/mcp`;
  const inside = `${url}/${token}`;
  const reachable = protocol === 'https:' && !isLanHost(hostname);
  const outside = !reachable && (
    <Callout kind="warn">{t('Desde Internet no llegan a esta dirección. Hace falta entrar en Marco con un dominio propio y https, y que el proxy deje pasar /mcp.')}</Callout>
  );
  const secret = <p class="muted small">{t('La dirección lleva la clave dentro: quien la tenga puede hacer lo mismo que el asistente. No la compartas.')}</p>;
  if (client === 'claude') {
    return (
      <div class="stack">
        <p>{t('En la web o en la app: Ajustes > Conectores > Añadir conector personalizado, con esta dirección y sin autenticación.')}</p>
        <CodeBlock lang="URL" code={inside} />
        {secret}
        {outside}
        <p>{t('En la app de ordenador, dentro de casa: Ajustes > Desarrollador > Editar configuración. Necesita Node.js.')}</p>
        <CodeBlock lang="json" code={JSON.stringify({ mcpServers: { marco: { command: 'npx', args: ['-y', 'mcp-remote', url, '--header', 'Authorization:${MARCO}', ...(protocol === 'http:' ? ['--allow-http'] : [])], env: { MARCO: `Bearer ${token}` } } } }, null, 2)} />
      </div>
    );
  }
  if (client === 'code') return <CodeBlock lang="bash" code={`claude mcp add --transport http marco ${url} \\\n  --header "Authorization: Bearer ${token}"`} />;
  if (client === 'chatgpt') {
    return (
      <div class="stack">
        <p>{t('En ChatGPT, activa el modo de desarrollador y crea un conector con esta dirección y sin autenticación.')}</p>
        <CodeBlock lang="URL" code={inside} />
        {secret}
        {outside}
      </div>
    );
  }
  if (client === 'ha') {
    return (
      <div class="stack">
        <p>{t('En Home Assistant: Ajustes > Dispositivos y servicios > Añadir integración > Model Context Protocol, con esta dirección. Después elige Marco en las herramientas de tu asistente de voz.')}</p>
        <CodeBlock lang="URL" code={inside} />
        {secret}
      </div>
    );
  }
  return (
    <div class="stack">
      <p>{t('Para cualquier programa que hable MCP por HTTP (Streamable HTTP):')}</p>
      <CodeBlock lang="json" code={JSON.stringify({ mcpServers: { marco: { type: 'http', url, headers: { Authorization: `Bearer ${token}` } } } }, null, 2)} />
      <p class="muted small">{t('Si solo admite una dirección, pon la clave al final: {url}', { url: `${url}/cs_…` })}</p>
    </div>
  );
}

function NewAssistant({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [client, setClient] = useState<Client>('claude');
  const [name, setName] = useState('Claude');
  const [typed, setTyped] = useState(false);
  const [write, setWrite] = useState<'read' | 'write'>('read');
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<ApiTokenCreated | null>(null);
  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      const scopes: TokenScope[] = write === 'write' ? ['mcp:read', 'mcp:write'] : ['mcp:read'];
      setMade(await api.createToken(name.trim(), scopes));
      onCreated();
    } catch (err) {
      const e = err as ApiError;
      toast(e.status === 409 ? t('Has llegado al máximo de 20 tokens. Revoca alguno.') : e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const pick = (c: Client) => {
    setClient(c);
    if (!typed) setName(t(CLIENTS.find((x) => x.value === c)!.name));
  };
  const tabs = <Segmented<Client> full size="sm" value={client} options={CLIENTS.map((c) => ({ value: c.value, label: t(c.label) }))} onChange={pick} />;
  return (
    <Modal
      title={made ? t('Acceso para {name}', { name: made.info.name }) : t('Conectar un asistente')} icon="sparkles" autoFocus={false} onClose={onClose}
      footer={made ? <Button variant="primary" icon="check" onClick={onClose}>{t('Ya lo he copiado')}</Button> : (
        <>
          <Button variant="ghost" onClick={onClose}>{t('Cancelar')}</Button>
          <Button variant="primary" icon="key" loading={busy} disabled={!name.trim()} onClick={() => void create()}>{t('Crear acceso')}</Button>
        </>
      )}
    >
      {made ? (
        <div class="stack">
          <Callout kind="warn">{t('Cópialo ahora: por seguridad no se volverá a mostrar.')}</Callout>
          {tabs}
          <Setup client={client} token={made.token} />
        </div>
      ) : (
        <form class="stack" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <Field label={t('Asistente')}>{tabs}</Field>
          <Field label={t('Nombre')} hint={t('Para reconocerlo en la lista y en el registro de actividad.')}>
            <TextInput value={name} maxLength={60} onValue={(v) => { setTyped(true); setName(v); }} />
          </Field>
          <Field
            label={t('Qué puede hacer')}
            hint={write === 'write'
              ? t('Además de leer: añadir, cambiar y borrar eventos, cambiar listas y menús, mandar avisos y poner el modo privado o noche.')
              : t('Leer la agenda, las listas, los menús, las rutinas de hoy y el estado de las pantallas.')}
          >
            <Segmented full value={write} options={[{ value: 'read', label: t('Solo leer'), icon: 'eye' }, { value: 'write', label: t('Leer y cambiar'), icon: 'edit' }]} onChange={setWrite} />
          </Field>
          <Callout kind="info">{t('Lo que el asistente lea aquí llega a la empresa que lo hace. En modo privado solo ve lo que se ve en las pantallas.')}</Callout>
        </form>
      )}
    </Modal>
  );
}

export function AssistantsCard({ tokens, full, reload }: { tokens: ApiTokenInfo[]; full: boolean; reload: () => void }) {
  const [open, setOpen] = useState(false);
  const origin = serverOrigin();
  const list = tokens.filter(isAssistant);
  return (
    <Card
      id="api-mcp" icon="sparkles" title={t('Asistentes (MCP)')}
      desc={t('Pregunta a Claude, a ChatGPT o al asistente de Home Assistant qué hay esta semana, o pídeles que apunten algo. Cada uno entra con su propio token.')}
      actions={<Button size="sm" icon="plus" disabled={full} onClick={() => setOpen(true)}>{t('Conectar')}</Button>}
    >
      {list.length === 0 ? <p class="muted">{t('Ningún asistente tiene acceso.')}</p> : (
        <ul class="mcp-list">
          {list.map((tk) => (
            <li key={tk.id}>
              <Icon name={canWrite(tk) ? 'edit' : 'eye'} size={16} />
              <strong>{tk.name}</strong>
              <span class="muted small">{canWrite(tk) ? t('Leer y cambiar') : t('Solo leer')} · {tk.lastUsedAt ? t('usado {when}', { when: relTime(tk.lastUsedAt) }) : t('sin usar todavía')}</span>
            </li>
          ))}
        </ul>
      )}
      {origin ? <p class="muted small">{t('Para quitarle el acceso a uno, revoca su token arriba. Dirección del servidor: {url}', { url: `${origin}/mcp` })}</p> : <Callout kind="warn">{noAddress()}</Callout>}
      {open && <NewAssistant onClose={() => setOpen(false)} onCreated={reload} />}
    </Card>
  );
}
