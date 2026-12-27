// The household's own lists in the admin (web/lists/client.ts on /api/admin/lists): one connection for the page that is
// open, started by the first part that shows them and stopped with the last. They are saved at once, never with the save
// bar; the admin's copy of the config follows them (SectionProps.syncLists), so the pickers and the preview know them.
import { useEffect } from 'preact/hooks';
import type { ListsState } from '../shared/types';
import { ListsClient, type ListsCall, type ListsView } from '../lists/client';
import { useLists } from '../lists/Lists';
import { api, ApiError } from './api';
import { has } from './caps';
import { t } from './i18n';

export const LISTS_BASE = '/api/admin/lists';

/** The code of a failed list request ('' when it has none). */
export const listsErrorCode = (e: unknown) => (e instanceof ApiError ? String((e.body as { code?: unknown } | null)?.code ?? '') : String((e as { code?: unknown } | null)?.code ?? ''));

/** A failed list request in words. */
export function listsErrorText(e: unknown): string {
  const code = listsErrorCode(e);
  if (code === 'too_many_lists') return t('Ya hay 12 listas, que son las que caben.');
  if (code === 'todo_full') return t('La lista está llena: borra las completadas.');
  return t('No se pudo guardar');
}

/** What each request of the shared lists (web/lists) is in the admin's api. */
const ROUTES: Record<string, (body: any, signal?: AbortSignal, rev?: string) => Promise<unknown>> = {
  '': (_, signal, rev) => api.lists(rev, signal),
  '/ops': (body, signal) => api.listOps(body, signal),
  '/meals': () => api.listMeals(),
  '/meals/items': (body) => api.listMealItems(body),
  '/meals/add': (body) => api.addListMeals(body),
};

/** The admin's requests in the shape the shared lists use. */
export const listsCall: ListsCall = async <T>(_method: 'GET' | 'POST', path: string, body?: unknown, signal?: AbortSignal) => {
  const [at, query] = path.split('?');
  try {
    return (await ROUTES[at.slice(LISTS_BASE.length)](body, signal, new URLSearchParams(query).get('rev') ?? '')) as T;
  } catch (e) {
    throw { status: e instanceof ApiError ? e.status : 0, code: listsErrorCode(e) };
  }
};

let sync: (c: NonNullable<ListsState['config']>) => void = () => {};
let users = 0;
export const lists = new ListsClient({
  base: LISTS_BASE,
  call: listsCall,
  synced: (s) => s.config && sync(s.config),
});

/** The lists while the part that calls this is on screen; null on a server without them. */
export function useAdminLists(syncLists: (c: NonNullable<ListsState['config']>) => void): ListsView | null {
  const on = has('ownLists');
  sync = syncLists;
  useEffect(() => {
    if (!on) return;
    if (!users++) lists.start();
    return () => {
      if (!--users) lists.stop();
    };
  }, [on]);
  return useLists(on ? lists : null);
}
