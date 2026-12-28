// Conexiones > Asistentes (MCP): what it is for, how to connect an assistant (Claude, ChatGPT, Home Assistant…) with a token of
// its own, the ones that have access, and every tool they get. The server is POST /mcp (server/routes/mcp.js) and the tools
// are its own list (server/core/mcpTools.js).
import { useState } from 'preact/hooks';
import type { ApiTokenCreated, ApiTokenInfo, TokenScope } from '../../shared/types';
import { MCP_SCOPES, MCP_TOOLS, partOn, type McpScope } from '../../../server/core/mcpTools.js';
import { api, ApiError } from '../api';
import { atLimit } from '../caps';
import { toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { LimitNote } from '../components/LimitNote';
import { CopyField } from '../components/share';
import { Button, Callout, Card, Empty, Field, Modal, PageHeader, Segmented, TextInput } from '../components/ui';
import { relTime, t } from '../i18n';
import { MCP_TOOL_WORDS } from '../mcpToolWords';
import { noAddress, serverOrigin } from '../origin';
import { CodeBlock, isLanHost, revokeToken, useTokens } from './Api';
import type { SectionProps } from './common';

export const isAssistant = (tk: ApiTokenInfo) => Boolean(tk.scopes?.some((s) => s.startsWith('mcp:')));
const canWrite = (tk: ApiTokenInfo) => Boolean(tk.scopes?.includes('mcp:write'));
/** What an assistant may do, in the words of the dialog (a token made by hand may have only the second scope). */
const accessName = (tk: ApiTokenInfo) => (!canWrite(tk) ? t('Solo leer') : tk.scopes?.includes('mcp:read') ? t('Leer y cambiar') : t('Solo cambiar'));

/** Claude on the web and ChatGPT can get to this address: they come from the Internet. */
const reachable = (origin: string): boolean => {
  const { protocol, hostname } = new URL(origin);
  return protocol === 'https:' && !isLanHost(hostname);
};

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
  const { protocol } = new URL(origin);
  const url = `${origin}/mcp`;
  const inside = `${url}/${token}`;
  const outside = !reachable(origin) && (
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

const ASKS = ['¿Qué tenemos este fin de semana?', 'Apunta dentista para Lucía el martes a las cinco y media.', 'Añade leche y pan a la lista de la compra.', 'Avisa en las pantallas de que la cena está lista.'];

/** The tools of one permission, as the server offers them; those of a part that is off say so. */
function Tools({ scope, family }: { scope: McpScope; family: SectionProps['full']['family'] | undefined }) {
  const reads = scope === 'mcp:read';
  return (
    <section class="mcp-tools" aria-labelledby={`mcp-tools-${reads ? 'read' : 'write'}`}>
      <h4 id={`mcp-tools-${reads ? 'read' : 'write'}`}>
        {reads ? t('Con el acceso «{a}» o «{b}».', { a: t('Solo leer'), b: t('Leer y cambiar') }) : t('Solo con el acceso «{a}».', { a: t('Leer y cambiar') })}
      </h4>
      <p class="muted small">
        {t('Permiso del token: {name}', { name: t(reads ? 'Asistentes: leer' : 'Asistentes: cambiar') })} · <code class="mono">{scope}</code>
      </p>
      <ul>
        {MCP_TOOLS.filter((x) => x.scope === scope).map((x) => {
          const on = !x.needs || partOn(family, x.needs);
          const only = x.annotations.readOnlyHint;
          return (
            <li key={x.name}>
              <div class="mcp-tool__head">
                <strong>{t(MCP_TOOL_WORDS[x.name].name)}</strong>
                <span class={`mcp-tag ${only ? '' : 'mcp-tag--write'}`}>
                  <Icon name={only ? 'eye' : 'edit'} size={12} />
                  {only ? t('Lee') : t('Cambia')}
                </span>
              </div>
              <code class="mono">{x.name}</code>
              <p>{t(MCP_TOOL_WORDS[x.name].desc)}</p>
              {!on && <p class="muted">{t('Ahora no lo ve: hay que activar «{page}».', { page: t(x.needs === 'meals' ? 'Menús' : 'Familia') })}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function AssistantsSection({ full }: SectionProps) {
  const [open, setOpen] = useState(false);
  const { tokens, err, load } = useTokens();
  const origin = serverOrigin();
  const list = tokens?.filter(isAssistant) ?? [];
  const count = tokens?.length ?? 0;
  const button = t('Conectar un asistente');
  const remove = async (tk: ApiTokenInfo) => {
    const gone = await revokeToken(tk, {
      title: t('Quitar el acceso a “{name}”', { name: tk.name }),
      body: [t('El asistente dejará de entrar en Marco al momento. Para volver a conectarlo tendrás que crear otro acceso.'), tk.scopes?.some((s) => !s.startsWith('mcp:')) && t('Su token también sirve para la API y los webhooks: las automatizaciones que lo usen también dejarán de funcionar.')].filter(Boolean).join(' '),
      confirm: t('Quitar acceso'),
      done: t('Acceso quitado'),
    });
    if (gone) load();
  };
  return (
    <>
      <PageHeader title={t('Asistentes (MCP)')} desc={t('Pregunta a Claude, a ChatGPT o al asistente de Home Assistant qué hay esta semana, o pídeles que apunten algo. Cada uno entra con su propio token.')}>
        <Button variant="primary" icon="plus" disabled={atLimit('apiTokens', count)} onClick={() => setOpen(true)}>{button}</Button>
      </PageHeader>

      <Card id="mcp-about" icon="help" title={t('Para qué sirve')}>
        <p>{t('MCP es la forma en que un asistente de IA usa otros programas. Conecta aquí el que ya tengas y podrá mirar lo que hay en Marco para contestarte y, si le dejas, apuntar y cambiar cosas.')}</p>
        <p>{t('Se lo pides como siempre, escribiendo o hablando. Por ejemplo:')}</p>
        <ul class="mcp-asks">
          {ASKS.map((a) => <li key={a}><Icon name="message" size={15} /><span>{t(a)}</span></li>)}
        </ul>
        <p class="muted small">{t('Para apuntar, cambiar o avisar necesita el acceso «{name}».', { name: t('Leer y cambiar') })}</p>
        <Callout kind="info">{t('Lo que el asistente lea aquí llega a la empresa que lo hace. En modo privado solo ve lo que se ve en las pantallas.')}</Callout>
      </Card>

      <Card id="mcp-connect" icon="link" title={t('Cómo conectarlo')}>
        <ol class="mcp-steps">
          <li>{t('Pulsa «{button}» y elige cuál es.', { button })}</li>
          <li>{t('Decide si solo puede leer o también cambiar cosas.')}</li>
          <li>{t('Copia lo que te enseña Marco y pégalo en el asistente. La clave solo se ve esa vez.')}</li>
        </ol>
        {origin ? (
          <Field label={t('Dirección del servidor')} hint={t('Es la misma para todos. Cada asistente entra además con su propia clave, que se crea al conectarlo.')}>
            <CopyField value={`${origin}/mcp`} />
          </Field>
        ) : <Callout kind="warn">{noAddress()}</Callout>}
        {origin && !reachable(origin) && <Callout kind="info">{t('Claude en la web o en el móvil y ChatGPT llegan desde Internet: para ellos Marco tiene que estar en un dominio propio con https, y el proxy debe dejar pasar /mcp. En casa funcionan la app de ordenador de Claude, Claude Code y Home Assistant.')}</Callout>}
      </Card>

      <Card id="mcp-access" icon="key" title={t('Asistentes con acceso')}>
        <LimitNote name="apiTokens" count={count} />
        {err ? <Callout kind="error">{err}</Callout> : !tokens ? <div class="skeleton-list"><div class="skeleton" /></div> : list.length === 0 ? <Empty icon="sparkles" title={t('Ningún asistente tiene acceso.')} /> : (
          <ul class="mcp-list">
            {list.map((tk) => (
              <li key={tk.id}>
                <Icon name={canWrite(tk) ? 'edit' : 'eye'} size={16} />
                <div>
                  <strong>{tk.name}</strong>
                  <span class="muted small">{accessName(tk)} · {tk.lastUsedAt ? t('usado {when}', { when: relTime(tk.lastUsedAt) }) : t('sin usar todavía')}</span>
                </div>
                <Button size="sm" variant="ghost" icon="trash" aria-label={t('Quitar el acceso a “{name}”', { name: tk.name })} onClick={() => void remove(tk)}>{t('Quitar acceso')}</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card id="mcp-tools" icon="checklist" title={t('Lo que puede hacer un asistente')} desc={t('Todo lo que Marco le ofrece, según el acceso que le des.')}>
        {MCP_SCOPES.map((s) => <Tools key={s} scope={s} family={full.family} />)}
      </Card>

      {open && <NewAssistant onClose={() => setOpen(false)} onCreated={load} />}
    </>
  );
}
