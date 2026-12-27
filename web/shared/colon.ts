/** What joins a word and what it introduces ("Goal: bike"): French puts a no-break space before the colon. `lang` or a locale. */
export const colon = (lang: string): string => (lang.startsWith('fr') ? '\u00a0: ' : ': ');
