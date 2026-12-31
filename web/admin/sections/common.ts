import type { AppConfig, AuthMeResponse, FrameCorner, Lang, ListsState, StoredConfig } from '../../shared/types';
import type { Errors } from '../util';

export interface SectionProps {
  /** Flat view of the selected screen (global sections merged with that screen's sections). */
  cfg: AppConfig;
  /** Mutate a cloned draft of the flat view (written back to the selected screen + globals). */
  set: (fn: (d: AppConfig) => void) => void;
  /** Visible errors for the selected screen + global lists. */
  errors: Errors;
  me: AuthMeResponse;
  /** Save the draft immediately (used before leaving the page, e.g. Google connect). */
  save: () => Promise<boolean>;
  /**
   * Save one change at once on top of the saved config, without saving the rest of the draft (the Home page's
   * layout, a to-do added from Home). The draft gets the change too and keeps its other edits. Throws ApiError.
   * `fn` runs more than once (on the saved config, on each retry after a conflict, on the draft), so it must give the
   * same result each time: make new ids or timestamps before calling, not inside it.
   */
  commit: (fn: (d: StoredConfig) => void) => Promise<StoredConfig>;
  dirty: boolean;
  /** The own lists changed on the server (web/admin/lists.ts): the saved config and the draft follow, neither gets dirty. */
  syncLists: (lists: NonNullable<ListsState['config']>) => void;
  /** The server changed the config on its own (events added from a document): take it, keeping the draft's edits. */
  syncConfig: () => Promise<void>;
  /** Full v2 draft (screens[], global lists). */
  full: StoredConfig;
  /** Mutate the full v2 draft (screens CRUD, defaultScreen…). */
  setFull: (fn: (d: StoredConfig) => void) => void;
  /** Saved (server) version of the config, for "what is live" comparisons. */
  saved: StoredConfig;
  /** Replace the saved + draft config (after restore/import). */
  replaceConfig: (c: StoredConfig) => void;
  screenId: string;
  setScreenId: (id: string) => void;
  /** Navigate to a route (hash) */
  go: (route: string) => void;
  /** Bump the preview iframe. */
  reloadPreview: () => void;
  /** Replace the signed-in user's /api/auth/me data (account page after renaming the household). */
  updateMe?: (m: AuthMeResponse) => void;
  /** Change the admin's language (and the account's, on servers with an account menu). */
  setLang?: (l: Lang) => void;
}

/** The corners of the screen, with their labels (the Spanish key of t()). */
export const CORNERS: { value: FrameCorner; label: string }[] = [
  { value: 'tl', label: 'Arriba izquierda' },
  { value: 'tr', label: 'Arriba derecha' },
  { value: 'bl', label: 'Abajo izquierda' },
  { value: 'br', label: 'Abajo derecha' },
];
