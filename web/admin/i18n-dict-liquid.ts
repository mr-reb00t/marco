// Liquid glass (screen.glass.liquid): the part of a screen's "Cristal" card that turns it on and tunes it. Admin text
// keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca]. ROWS_LIQUID feeds EN and PT
// (i18n-dict.ts); NL_LIQUID, DA_LIQUID, PL_LIQUID, DE_LIQUID and CA_LIQUID are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  ['Cristal líquido', 'Liquid glass', 'Vidro líquido', 'Vloeibaar glas', 'Flydende glas', 'Płynne szkło', 'Flüssiges Glas', 'Vidre líquid'],
  [
    'Los bordes de cada tarjeta curvan lo que hay detrás, como una lente. Pide más a la pantalla que el cristal normal.',
    'The edges of each card bend what is behind them, like a lens. It asks more of the screen than the usual glass.',
    'As bordas de cada cartão curvam o que está por trás, como uma lente. Exige mais do ecrã do que o vidro normal.',
    'De randen van elke kaart buigen wat erachter zit, als een lens. Het vraagt meer van het scherm dan het gewone glas.',
    'Kanterne på hvert kort bøjer det, der er bagved, som en linse. Det kræver mere af skærmen end det almindelige glas.',
    'Krawędzie każdej karty zaginają to, co jest za nimi, jak soczewka. Obciąża ekran bardziej niż zwykłe szkło.',
    'Die Ränder jeder Karte krümmen, was dahinter liegt, wie eine Linse. Das fordert den Bildschirm mehr als das normale Glas.',
    'Les vores de cada targeta corben el que hi ha darrere, com una lent. Demana més a la pantalla que el vidre normal.',
  ],
  ['Modo', 'Mode', 'Modo', 'Modus', 'Tilstand', 'Tryb', 'Modus', 'Mode'],
  [
    'Automático mira si la pantalla va fluida y, si no, quita los bordes de color o pasa a Ligero.',
    'Automatic checks whether the screen runs smoothly and, if not, drops the colour fringes or switches to Light.',
    'Automático verifica se o ecrã corre com fluidez e, se não, tira as bordas de cor ou passa a Leve.',
    'Automatisch kijkt of het scherm soepel loopt en haalt anders de kleurranden weg of schakelt naar Licht.',
    'Automatisk ser efter, om skærmen kører jævnt, og fjerner ellers farvekanterne eller skifter til Let.',
    'Automatyczny sprawdza, czy ekran działa płynnie, a jeśli nie, usuwa kolorowe obwódki lub przechodzi na Lekki.',
    'Automatisch prüft, ob der Bildschirm flüssig läuft, und lässt sonst die Farbsäume weg oder wechselt zu Leicht.',
    'Automàtic mira si la pantalla va fluida i, si no, treu les vores de color o passa a Lleuger.',
  ],
  ['Completo', 'Full', 'Completo', 'Volledig', 'Fuld', 'Pełny', 'Voll', 'Complet'],
  ['Sin bordes de color', 'No colour fringes', 'Sem bordas de cor', 'Zonder kleurranden', 'Uden farvekanter', 'Bez kolorowych obwódek', 'Ohne Farbsäume', 'Sense vores de color'],
  ['Ligero', 'Light', 'Leve', 'Licht', 'Let', 'Lekki', 'Leicht', 'Lleuger'],
  ['Refracción', 'Refraction', 'Refração', 'Breking', 'Lysbrydning', 'Załamanie', 'Brechung', 'Refracció'],
  ['Dispersión', 'Dispersion', 'Dispersão', 'Dispersie', 'Spredning', 'Rozszczepienie', 'Dispersion', 'Dispersió'],
  [
    'Los bordes de color en el contorno de la lente.',
    'The colour fringes along the rim of the lens.',
    'As bordas de cor no contorno da lente.',
    'De kleurranden langs de rand van de lens.',
    'Farvekanterne langs linsens kant.',
    'Kolorowe obwódki na brzegu soczewki.',
    'Die Farbsäume am Rand der Linse.',
    'Les vores de color al contorn de la lent.',
  ],
  ['Las de cada tarjeta', 'Each card’s own', 'As de cada cartão', 'Die van elke kaart', 'Hvert korts egne', 'Własne każdej karty', 'Die der jeweiligen Karte', 'Les de cada targeta'],
];

export const ROWS_LIQUID: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_LIQUID: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_LIQUID: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_LIQUID: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_LIQUID: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_LIQUID: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
