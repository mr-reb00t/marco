// Types for i18n.js (the display reads the weather words from it).
export declare const LANGS: string[];
export declare function wmoDescription(code: number | null | undefined, l: string): string;
export declare function windDirLabel(deg: number | null | undefined, l: string): string;
/** The eight compass names, N, NE ... NW, in a language. */
export declare function windDirNames(l: string): string[];
/** Words of the weather warnings, the reminders and the watch (NOTICE_KEYS), with their {holes} filled. */
export declare function noticeText(key: string, l: string, vars?: Record<string, string | number>): string;
export declare const NOTICE_KEYS: readonly string[];
