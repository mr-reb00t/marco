// Types for i18n.js (the display reads the weather words from it).
export declare const LANGS: string[];
export declare function wmoDescription(code: number | null | undefined, l: string): string;
export declare function windDirLabel(deg: number | null | undefined, l: string): string;
/** The eight compass names, N, NE ... NW, in a language. */
export declare function windDirNames(l: string): string[];
