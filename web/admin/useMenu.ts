// The menu's settings while they are being changed: each change is seen at once and saved right away
// (config.admin.menu), one save at a time.
import { createContext } from 'preact';
import { useCallback, useMemo, useRef, useState } from 'preact/hooks';
import type { Menu, StoredConfig } from '../shared/types';
import { menuOf } from '../../server/core/menuCore.js';
import type { ApiError } from './api';
import { toast } from './components/feedback';
import { t } from './i18n';
import { writeMenu, type MenuRow, type MenuWorld } from './menu';

/** A change; it runs again on the newer menu when somebody else saved in between, so it makes no ids of its own. */
export type MenuEdit = (m: Menu) => Menu;

export interface MenuState {
  menu: Menu;
  rows: MenuRow[];
  world: MenuWorld;
  /** resolves to whether it was saved (the reason is said in a toast) */
  edit: (fn: MenuEdit) => Promise<boolean>;
  /** the pin of a page's header */
  pinned: (anchor?: string) => boolean;
  togglePin: (anchor?: string) => void;
}

export const MenuContext = createContext<MenuState | null>(null);

export function useMenu(saved: StoredConfig | null, commit: (fn: (d: StoredConfig) => void) => Promise<StoredConfig>): Pick<MenuState, 'menu' | 'edit'> {
  const stored = useMemo(() => menuOf(saved?.admin?.menu), [saved?.admin?.menu]);
  const [unsaved, setUnsaved] = useState<Menu | null>(null);
  const menu = unsaved ?? stored;
  const now = useRef(menu);
  now.current = menu;
  const queue = useRef<MenuEdit[]>([]);
  const saving = useRef<Promise<boolean> | null>(null);
  const edit = useCallback(
    (fn: MenuEdit) => {
      now.current = fn(now.current);
      setUnsaved(now.current);
      queue.current.push(fn);
      const run = async () => {
        try {
          while (queue.current.length) {
            const batch = queue.current.splice(0);
            await commit((d) => writeMenu(d, batch.reduce((m, f) => f(m), menuOf(d.admin?.menu))));
          }
          return true;
        } catch (e) {
          queue.current = [];
          const { message } = e as ApiError;
          toast(`${t('No se pudo guardar')}: ${message === 'network' ? t('servidor no disponible') : message}`, 'error');
          return false;
        } finally {
          saving.current = null;
          setUnsaved(null);
        }
      };
      return (saving.current ??= run());
    },
    [commit]
  );
  return { menu, edit };
}
