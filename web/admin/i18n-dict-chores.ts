// Chores (#53): routines copied to other people. Admin text keyed by the Spanish string t() takes. Each row is
// [es, en, pt, nl, da, pl, de]. ROWS_CHORES feeds EN and PT (i18n-dict.ts); NL_CHORES, DA_CHORES, PL_CHORES and
// DE_CHORES are spread into NL, DA, PL and DE.
const ROWS: [string, string, string, string, string, string, string][] = [
  ['Copiar a otras personas', 'Copy to other people', 'Copiar para outras pessoas', 'Kopiëren naar anderen', 'Kopiér til andre', 'Kopiuj dla innych osób', 'Für andere kopieren'],
  ['Copiar “{title}”', 'Copy “{title}”', 'Copiar “{title}”', '“{title}” kopiëren', 'Kopiér “{title}”', 'Kopiuj „{title}”', '„{title}“ kopieren'],
  [
    'Con el mismo horario, días y estrellas. Cada copia es independiente: luego puedes cambiarla sin tocar las demás.',
    'With the same time of day, days and stars. Each copy stands on its own: you can change it later without touching the others.',
    'Com o mesmo horário, dias e estrelas. Cada cópia é independente: depois pode alterá-la sem mexer nas outras.',
    'Met hetzelfde dagdeel, dezelfde dagen en sterren. Elke kopie staat op zichzelf: je kunt hem later aanpassen zonder de andere te veranderen.',
    'Med samme tidspunkt, dage og stjerner. Hver kopi er selvstændig: du kan ændre den senere uden at røre de andre.',
    'Z tą samą porą dnia, dniami i gwiazdkami. Każda kopia jest osobna: później możesz ją zmienić bez ruszania pozostałych.',
    'Mit derselben Tageszeit, denselben Tagen und Sternen. Jede Kopie ist eigenständig: Du kannst sie später ändern, ohne die anderen anzufassen.',
  ],
  [
    'Copiada. Cada copia se cambia por separado; guarda para que se vea en las pantallas.',
    'Copied. Each copy changes on its own; save to show it on the screens.',
    'Copiada. Cada cópia muda em separado; guarde para aparecer nos ecrãs.',
    'Gekopieerd. Elke kopie verander je los; sla op om hem op de schermen te zien.',
    'Kopieret. Hver kopi ændres for sig; gem for at vise den på skærmene.',
    'Skopiowano. Każdą kopię zmieniasz osobno; zapisz, aby pojawiła się na ekranach.',
    'Kopiert. Jede Kopie änderst du für sich; speichere, damit sie auf den Bildschirmen erscheint.',
  ],
];

export const ROWS_CHORES: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
