// Tareas > Todoist (#56): one Todoist account per household, linked with its personal API token. The token is
// write-only and saved on its own (the server tries it at Todoist first and only says whose it is); the projects
// picked go into todo.lists and are saved with the normal save bar, like the Microsoft To Do and Google Tasks lists.
import { useEffect, useState } from 'preact/hooks';
import type { TodoistProjectItem, TodoistStatus } from '../../shared/types';
import { api, ApiError } from '../api';
import { confirmDialog, toast } from '../components/feedback';
import { Icon } from '../components/icons';
import { Button, Callout, Card, Field, ScopeBadge, TextInput, ToggleRow } from '../components/ui';
import { t } from '../i18n';
import { uid } from '../util';
import type { SectionProps } from './common';

/** Where Todoist shows the token (Settings > Integrations > Developer). */
const TOKEN_HELP = 'https://app.todoist.com/app/settings/integrations/developer';
/** Most Microsoft To Do, Google Tasks and Todoist lists together (server/core/validate.js MAX_TODO_LISTS). */
const MAX_TODO_LISTS = 10;

type Projects = TodoistProjectItem[] | 'reconnect' | 'error' | undefined;

const errorCode = (e: unknown): string => {
  const b = (e as ApiError)?.body as { error?: unknown } | undefined;
  return typeof b?.error === 'string' ? b.error : '';
};

/** Text for what PUT /api/admin/todoist/token answered when it did not work. */
function tokenErrorText(code: string): string {
  if (code === 'invalid_token') return t('Todoist no acepta este token. Cópialo otra vez desde Todoist.');
  if (code === 'todoist_rate_limited') return t('Todoist pide esperar un poco. Inténtalo en unos minutos.');
  return t('Todoist no responde. Inténtalo más tarde.');
}

/**
 * The page's "tick from the screen" setting is on this card (always the last source). `touchHint`: its hint when To Do
 * or Google Tasks cards are on the page too (the same setting ticks them).
 */
export function TodoistCard({ cfg, set, touchHint }: SectionProps & { touchHint?: string }) {
  const [status, setStatus] = useState<TodoistStatus | null>(null);
  const [projects, setProjects] = useState<Projects>(undefined);
  const [token, setToken] = useState('');
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const chosen = cfg.todo.lists ?? [];

  const loadProjects = () => {
    setProjects(undefined);
    api.todoistProjects().then(setProjects, (e) => setProjects(errorCode(e) === 'todoist_reconnect' ? 'reconnect' : 'error'));
  };
  useEffect(() => {
    api.todoist().then(
      (st) => {
        setStatus(st);
        if (st.set) loadProjects();
      },
      () => setStatus({ set: false, name: '', email: '' }),
    );
  }, []);

  const saveToken = async (value: string): Promise<boolean> => {
    setSaving(true);
    try {
      const st = await api.setTodoistToken({ token: value });
      setStatus(st);
      // another account: the projects picked from the old one are not in it (saved with the save bar)
      if (st.accountChanged) set((d) => void (d.todo.lists = (d.todo.lists ?? []).filter((l) => l.type !== 'todoist')));
      setToken('');
      setEditing(false);
      toast(value ? t('Cuenta de Todoist vinculada') : t('Cuenta de Todoist desvinculada'));
      if (st.set) loadProjects();
      else setProjects(undefined);
      return true;
    } catch (e) {
      toast(tokenErrorText(errorCode(e)), 'error');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const remove = async () => {
    const ok = await confirmDialog({
      title: t('¿Desvincular Todoist?'),
      body: t('Marco borra el token y deja de mostrar sus tareas. Si quieres, puedes crear un token nuevo en Todoist para que este deje de valer.'),
      confirm: t('Desvincular'),
      danger: true,
    });
    if (!ok) return;
    if (!(await saveToken(''))) return;
    // its projects leave the to-do list too (saved with the save bar)
    set((d) => void (d.todo.lists = (d.todo.lists ?? []).filter((l) => l.type !== 'todoist')));
  };

  // picked projects this account does not list any more (deleted, archived, unshared): shown so they can be unticked
  const missing = Array.isArray(projects) ? chosen.filter((l) => l.type === 'todoist' && !projects.some((x) => x.id === l.todoistProjectId)) : [];
  const isOn = (id: string) => chosen.some((l) => l.type === 'todoist' && l.todoistProjectId === id);
  const toggle = (p: TodoistProjectItem, on: boolean) =>
    set((d) => {
      d.todo.lists ??= [];
      if (on) {
        if (isOn(p.id) || d.todo.lists.length >= MAX_TODO_LISTS) return;
        d.todo.lists.push({ id: uid('tl'), type: 'todoist', todoistProjectId: p.id, name: p.name, enabled: true });
      } else {
        d.todo.lists = d.todo.lists.filter((x) => !(x.type === 'todoist' && x.todoistProjectId === p.id));
      }
    });

  const tokenForm = (
    <form
      class="search-row"
      onSubmit={(e) => {
        e.preventDefault();
        if (token.trim()) saveToken(token.trim());
      }}
    >
      <TextInput type="password" mono autocomplete="off" value={token} onValue={setToken} placeholder={t('Pega aquí tu token')} prefix={<Icon name="key" size={14} />} />
      <Button type="submit" variant="primary" disabled={!token.trim()} loading={saving}>
        {t('Vincular Todoist')}
      </Button>
      {editing && (
        <Button variant="ghost" onClick={() => setEditing(false)}>
          {t('Cancelar')}
        </Button>
      )}
    </form>
  );

  return (
    <Card
      id="todo-todoist"
      title="Todoist"
      icon="checklist"
      scope="global"
      desc={t('Las tareas pendientes de los proyectos que elijas salen junto a las de aquí, con su fecha, su hora y una estrella si tienen prioridad 1. Se actualizan cada 5 minutos.')}
    >
      {status === null ? (
        <div class="skeleton" />
      ) : !status.set || editing ? (
        <div class="stack">
          <ol class="todoist-steps small">
            <li>
              {t('Abre Todoist en el navegador:')}{' '}
              <a href={TOKEN_HELP} target="_blank" rel="noopener noreferrer">
                {t('Configuración > Integraciones > Desarrollador')}
              </a>
              .
            </li>
            <li>{t('Pulsa «Copiar token de API» y pégalo aquí.')}</li>
          </ol>
          <Field label={t('Token de API')} hint={`${t('Usa la cuenta cuyos proyectos quieres ver: los compartidos con ella también salen.')} ${t('Se guarda solo en el servidor y nunca se vuelve a mostrar.')}`}>
            {tokenForm}
          </Field>
        </div>
      ) : (
        <div class="gaccount">
          <div class="gaccount__head">
            <span class="avatar avatar--letter">{(status.name || status.email || 'T')[0].toUpperCase()}</span>
            <div class="gaccount__who">
              <strong>{status.name || status.email || 'Todoist'}</strong>
              {status.name && status.email && <span class="muted small">{status.email}</span>}
            </div>
            <Button size="sm" onClick={() => setEditing(true)}>
              {t('Reemplazar')}
            </Button>
            <Button size="sm" variant="danger" loading={saving} onClick={remove}>
              {t('Quitar')}
            </Button>
          </div>
          {projects === undefined ? (
            <div class="skeleton" />
          ) : projects === 'reconnect' ? (
            <Callout kind="warn">{t('Todoist ya no acepta el token guardado. Copia el nuevo desde Todoist y pulsa «Reemplazar».')}</Callout>
          ) : projects === 'error' ? (
            <Callout kind="error">
              {t('No se pudieron leer los proyectos de Todoist. Inténtalo más tarde.')}{' '}
              <Button size="sm" variant="ghost" icon="refresh" onClick={loadProjects}>
                {t('Reintentar')}
              </Button>
            </Callout>
          ) : projects.length === 0 && !missing.length ? (
            <p class="muted small">{t('Esta cuenta no tiene proyectos.')}</p>
          ) : (
            <ul class="gcal-list">
              {projects.map((x) => {
                const on = isOn(x.id);
                return (
                  <li>
                    <label class={`gcal ${on ? 'is-on' : ''}`}>
                      <input type="checkbox" checked={on} disabled={!on && chosen.length >= MAX_TODO_LISTS} onChange={(e) => toggle(x, e.currentTarget.checked)} />
                      <span class="check-box">
                        <Icon name="check" size={12} />
                      </span>
                      <span class="gcal__name">{x.name}</span>
                      {x.shared && <span class="badge badge--soft">{t('Compartida')}</span>}
                    </label>
                  </li>
                );
              })}
              {missing.map((l) => (
                <li>
                  <label class="gcal is-on">
                    <input type="checkbox" checked onChange={() => set((d) => void (d.todo.lists = (d.todo.lists ?? []).filter((x) => x.id !== l.id)))} />
                    <span class="check-box">
                      <Icon name="check" size={12} />
                    </span>
                    <span class="gcal__name">{l.name || 'Todoist'}</span>
                    <span class="badge badge--soft">{t('Ya no está en esta cuenta')}</span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ToggleRow
        label={<>{t('Permitir marcar tocando esta pantalla')} <ScopeBadge scope="screen" /></>}
        hint={t(cfg.screen.touch === true ? 'Activado con «Pantalla táctil» en los ajustes de la pantalla.' : touchHint || 'Una tarea de Todoist tocada en la pantalla se marca como hecha también en Todoist. Es el mismo ajuste que el de las rutinas de Familia. No funciona en modo privado.')}
        checked={!!cfg.family.touch || cfg.screen.touch === true}
        disabled={cfg.screen.touch === true}
        onChange={(v) => set((d) => void (d.family.touch = v))}
      />
    </Card>
  );
}
