// Types for menuCore.js (imported by the admin).
import type { AdminPrefs, Menu, MenuActionId } from '../../web/shared/types';

export declare const MENU_GROUPS: readonly string[];
export declare const MENU_PAGES: readonly string[];
export declare const MENU_ACTIONS: readonly MenuActionId[];
export declare const MENU_FIXED: readonly string[];
export declare const MAX_MENU_ENTRIES: number;
export declare const MAX_MENU_HEADINGS: number;
export declare const MAX_MENU_NAME: number;
export declare const DEFAULT_MENU_BAR: readonly string[];
export declare const HOUSE_HEADING: 'house';
export declare function menuUrl(raw: unknown): string | null;
export declare function defaultMenu(): Menu;
export declare function menuOf(raw: unknown): Menu;
export declare function sanitizeMenu(raw: unknown, err?: (path: string, message: string) => void, path?: string): AdminPrefs['menu'];
