// The household's own lists on the To-do page: which one is open, its items (web/lists, the same as on the phone), a new
// list, and a list's name, icon and whether the family page shows it. Everything here is saved at once.
import { useState } from 'preact/hooks';
import type { ListKind, ListsState, OwnList } from '../../shared/types';
import { LIST_NAME_MAX, LOCAL_LIST, MAX_LISTS } from '../../../server/core/listsCore.js';
import { ListBody, listEmoji } from '../../lists/Lists';
import { listTexts } from '../../lists/i18n';
import { api } from '../api';
import { has } from '../caps';
import { confirmDialog, toast } from '../components/feedback';
import { Button, Card, EmojiPicker, Field, Modal, ScopeBadge, Segmented, TextInput, ToggleRow } from '../components/ui';
import { getLang, t } from '../i18n';
import { lists, LISTS_BASE, listsCall, listsErrorText, useAdminLists } from '../lists';
import type { SectionProps } from './common';

/** The original list under its name in the admin's language (it has none of its own). */
const nameOf = (l: { id: string; name: string }) => (l.id === LOCAL_LIST ? t('Tareas') : l.name);

export function OwnListsCard({ cfg, set, full, syncLists }: SectionProps) {
  const view = useAdminLists(syncLists);
  const [picked, setPicked] = useState<string>(LOCAL_LIST);
  const [dialog, setDialog] = useState<OwnList | 'new' | null>(null);
  const all = view?.lists ?? [];
  const open = all.find((l) => l.id === picked) ?? all[0];
  const family = new Set(full.todo.familyLists ?? []);
  const lang = getLang();
  return (
    <Card
      id="todo-lists" scope="global" title={t('Tus listas')} icon="checklist"
      desc={t('Tareas y listas de la compra de toda la casa. Se guardan al momento y se ven a la vez en las pantallas y en los móviles.')}
      actions={
        <Button size="sm" icon="plus" disabled={!view?.state || all.length >= MAX_LISTS} onClick={() => setDialog('new')}>
          {t('Nueva lista')}
        </Button>
      }
    >
      {!view?.state ? (
        <span class="spinner" />
      ) : (
        <>
          <div class="own-lists__tabs" role="tablist" aria-label={t('Tus listas')}>
            {all.map((l) => {
              const n = l.items.filter((i) => !i.done).length;
              return (
                <button type="button" key={l.id} role="tab" aria-selected={l.id === open?.id} class={`pill ${l.id === open?.id ? 'is-on' : ''}`} onClick={() => setPicked(l.id)}>
                  {listEmoji(l)} {nameOf(l)} {n > 0 && <span class="own-lists__n">{n}</span>}
                </button>
              );
            })}
          </div>
          {open && (
            <>
              <div class="own-lists__head">
                <strong>{listEmoji(open)} {nameOf(open)}</strong>
                <span class="muted small">
                  {open.kind === 'shopping' ? t('Lista de la compra') : t('Lista de tareas')}
                  {has('family') && family.has(open.id) && ` · ${t('en la página de la familia')}`}
                </span>
                {(open.id !== LOCAL_LIST || has('family')) && (
                  <Button size="sm" variant="ghost" icon="settings" onClick={() => setDialog(open)}>
                    {t('Ajustes de la lista')}
                  </Button>
                )}
              </div>
              <ListBody key={open.id} client={lists} view={view} list={open} call={listsCall} base={LISTS_BASE} tr={listTexts(lang)} lang={lang} at="top" />
            </>
          )}
        </>
      )}
      <ToggleRow label={<>{t('Mostrar tareas')} <ScopeBadge scope="screen" /></>} checked={cfg.todo.enabled} onChange={(v) => set((d) => void (d.todo.enabled = v))} />
      {dialog && (
        <ListDialog
          list={dialog === 'new' ? null : dialog}
          family={dialog === 'new' ? true : family.has(dialog.id)}
          items={dialog === 'new' ? 0 : all.find((l) => l.id === dialog.id)?.items.length ?? 0}
          onClose={() => setDialog(null)}
          onState={(s) => lists.take(s)}
          onCreated={setPicked}
        />
      )}
    </Card>
  );
}

/** A new list, or the settings of one. The original list only has the family page switch. */
function ListDialog({ list, family, items, onClose, onState, onCreated }: { list: OwnList | null; family: boolean; items: number; onClose: () => void; onState: (s: ListsState) => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState(list?.name ?? '');
  const [kind, setKind] = useState<ListKind>(list?.kind ?? 'shopping');
  const [emoji, setEmoji] = useState(list?.emoji ?? '');
  const [fam, setFam] = useState(family);
  const [busy, setBusy] = useState(false);
  const local = list?.id === LOCAL_LIST;
  const run = async <T extends { state: ListsState }>(fn: () => Promise<T>): Promise<T | null> => {
    setBusy(true);
    try {
      const r = await fn();
      onState(r.state);
      onClose();
      return r;
    } catch (e) {
      toast(listsErrorText(e), 'error');
      setBusy(false);
      return null;
    }
  };
  const save = async () => {
    if (!local && !name.trim()) return;
    if (list) return void run(() => api.updateList(list.id, local ? { family: fam } : { name: name.trim(), emoji, family: fam }));
    const r = await run(() => api.createList({ name: name.trim(), kind, emoji, family: has('family') && fam }));
    if (r) onCreated(r.board.id);
  };
  const remove = async () => {
    if (!list) return;
    const ok = await confirmDialog({
      title: t('¿Borrar la lista {name}?', { name: list.name }),
      body: items ? t('Se borra con todo lo que tiene ({n}) y desaparece de las pantallas que la muestran.', { n: items }) : t('Desaparece de las pantallas que la muestran.'),
      confirm: t('Borrar'), danger: true,
    });
    if (ok) await run(() => api.deleteList(list.id));
  };
  return (
    <Modal
      title={list ? t('Ajustes de la lista') : t('Nueva lista')} icon="checklist" size="sm" onClose={onClose}
      footer={
        <>
          {list && !local && <Button variant="ghost" icon="trash" disabled={busy} onClick={() => void remove()}>{t('Borrar')}</Button>}
          <Button onClick={onClose}>{t('Cancelar')}</Button>
          <Button variant="primary" icon="check" loading={busy} disabled={!local && !name.trim()} onClick={() => void save()}>{list ? t('Guardar') : t('Crear')}</Button>
        </>
      }
    >
      <form class="stack" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {!list && (
          <Field label={t('Tipo de lista')} hint={kind === 'shopping' ? t('Agrupa por pasillos, entiende cantidades («2 leches») y ofrece lo que compras a menudo.') : t('Cosas por hacer, en el orden que quieras.')}>
            <Segmented full value={kind} options={[{ value: 'shopping', label: `🛒 ${t('Compra')}` }, { value: 'todo', label: `✅ ${t('Tareas')}` }]} onChange={(v) => setKind(v as ListKind)} />
          </Field>
        )}
        {!local && (
          <Field label={t('Nombre')}>
            <div class="own-lists__name">
              <EmojiPicker value={emoji} allowNone face={emoji ? undefined : <span>{kind === 'shopping' ? '🛒' : '✅'}</span>} onChange={setEmoji} />
              <TextInput value={name} maxLength={LIST_NAME_MAX} placeholder={kind === 'shopping' ? t('Compra') : t('Casa')} onValue={setName} />
            </div>
          </Field>
        )}
        {has('family') && (
          <ToggleRow label={t('En la página de la familia')} hint={t('Quien tenga el enlace familiar puede verla, añadir y marcar. Las personas con permiso de tareas ven todas las listas en su propia página.')} checked={fam} onChange={setFam} />
        )}
        {!list && (
          <p class="muted small">{t('Para verla en una pantalla, elígela en «En esta pantalla» o en una tarjeta de tareas.')}</p>
        )}
      </form>
    </Modal>
  );
}
