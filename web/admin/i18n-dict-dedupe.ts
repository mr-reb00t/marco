// "Juntar eventos repetidos" (#65): the switch in Calendarios, its search entry and the badge of the Filtros preview.
// Admin text keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca]. ROWS_DEDUPE feeds EN
// and PT (i18n-dict.ts); NL_DEDUPE, DA_DEDUPE, PL_DEDUPE, DE_DEDUPE and CA_DEDUPE are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  ['Juntar eventos repetidos', 'Merge repeated events', 'Juntar eventos repetidos', 'Dubbele afspraken samenvoegen', 'Saml gentagne begivenheder', 'Łącz powtórzone wydarzenia', 'Doppelte Termine zusammenführen', 'Ajunta els esdeveniments repetits'],
  [
    'Si el mismo evento está en varios calendarios, sale una sola vez. Se queda el del calendario que va primero en la lista.',
    'When the same event is in several calendars, it shows only once. The one from the calendar higher in the list stays.',
    'Se o mesmo evento estiver em vários calendários, aparece só uma vez. Fica o do calendário que está primeiro na lista.',
    'Staat dezelfde afspraak in meerdere agenda\'s, dan verschijnt hij maar één keer. Die van de agenda die het hoogst in de lijst staat blijft.',
    'Står den samme begivenhed i flere kalendere, vises den kun én gang. Den fra kalenderen øverst på listen bliver.',
    'Jeśli to samo wydarzenie jest w kilku kalendarzach, pojawia się tylko raz. Zostaje to z kalendarza, który jest wyżej na liście.',
    'Steht derselbe Termin in mehreren Kalendern, erscheint er nur einmal. Es bleibt der aus dem Kalender, der weiter oben in der Liste steht.',
    "Si el mateix esdeveniment és a diversos calendaris, surt una sola vegada. Es queda el del calendari que va primer a la llista.",
  ],
  ['repetido', 'repeated', 'repetido', 'dubbel', 'gentaget', 'powtórzone', 'doppelt', 'repetit'],
  [
    'Ya sale en «{name}»',
    'Already shown in “{name}”',
    'Já aparece em «{name}»',
    'Staat al in „{name}”',
    'Vises allerede i „{name}”',
    'Już widoczne w „{name}”',
    'Wird schon in „{name}“ gezeigt',
    'Ja surt a «{name}»',
  ],
];

export const ROWS_DEDUPE: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_DEDUPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_DEDUPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_DEDUPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_DEDUPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_DEDUPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
