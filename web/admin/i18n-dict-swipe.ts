// A Rotativa swiped on a touch screen (#59): "Cambiar solo al deslizar" and its notes, and the Rotativa's palette
// help. Admin text keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca]. ROWS_SWIPE
// feeds EN and PT (i18n-dict.ts); NL_SWIPE, DA_SWIPE, PL_SWIPE, DE_SWIPE and CA_SWIPE are spread into NL, DA, PL, DE
// and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  [
    'Varias tarjetas en un mismo hueco, una tras otra cada pocos segundos. En una pantalla táctil también se pasan con el dedo.',
    'Several cards in one spot, one after another every few seconds. On a touch screen you can also swipe through them.',
    'Vários cartões no mesmo espaço, um após outro a cada poucos segundos. Num ecrã tátil também se passam com o dedo.',
    'Meerdere kaarten op één plek, na elkaar om de paar seconden. Op een touchscreen kun je er ook doorheen vegen.',
    'Flere kort på samme plads, det ene efter det andet med få sekunders mellemrum. På en touchskærm kan du også stryge mellem dem.',
    'Kilka kart w jednym miejscu, jedna po drugiej co kilka sekund. Na ekranie dotykowym można je też przesuwać palcem.',
    'Mehrere Karten an einer Stelle, eine nach der anderen alle paar Sekunden. Auf einem Touchscreen kannst du auch zwischen ihnen wischen.',
    "Diverses targetes en un mateix espai, una darrere l'altra cada pocs segons. En una pantalla tàctil també es passen amb el dit.",
  ],
  ['Cambiar solo al deslizar', 'Change only by swiping', 'Mudar só ao deslizar', 'Alleen wisselen door te vegen', 'Skift kun ved at stryge', 'Zmieniaj tylko przesunięciem', 'Nur durch Wischen wechseln', 'Canviar només en lliscar'],
  [
    'Sin tiempo: cambia de tarjeta solo cuando alguien la desliza con el dedo o toca uno de los puntos. Solo en pantallas táctiles.',
    'No timer: it changes card only when someone swipes it or taps one of the dots. Touch screens only.',
    'Sem tempo: muda de cartão só quando alguém o desliza com o dedo ou toca num dos pontos. Só em ecrãs táteis.',
    'Geen timer: de kaart wisselt alleen als iemand veegt of op een van de puntjes tikt. Alleen op touchscreens.',
    'Ingen timer: kortet skifter kun, når nogen stryger det eller trykker på en af prikkerne. Kun på touchskærme.',
    'Bez odliczania: karta zmienia się tylko, gdy ktoś przesunie ją palcem albo dotknie jednej z kropek. Tylko na ekranach dotykowych.',
    'Ohne Zeit: Die Karte wechselt nur, wenn jemand wischt oder auf einen der Punkte tippt. Nur auf Touchscreens.',
    'Sense temps: canvia de targeta només quan algú la llisca amb el dit o toca un dels punts. Només en pantalles tàctils.',
  ],
  [
    'Esta pantalla no es táctil, así que la Rotativa sigue cambiando sola para no quedarse siempre en la misma tarjeta. Activa «Pantalla táctil» en los ajustes de la pantalla.',
    'This screen is not a touch screen, so the rotating card keeps changing on its own and never gets stuck on one card. Turn on “Touch screen” in the screen\'s settings.',
    'Este ecrã não é tátil, por isso o rotativo continua a mudar sozinho para não ficar sempre no mesmo cartão. Ativa «Ecrã tátil» nas definições do ecrã.',
    'Dit scherm is geen touchscreen, dus de wisselkaart blijft vanzelf wisselen en blijft nooit op één kaart hangen. Zet „Touchscreen” aan in de instellingen van het scherm.',
    'Denne skærm er ikke en touchskærm, så skiftekortet bliver ved med at skifte af sig selv og sidder aldrig fast på ét kort. Slå „Touchskærm” til i skærmens indstillinger.',
    'Ten ekran nie jest dotykowy, więc karta rotująca dalej zmienia się sama i nigdy nie zatrzyma się na jednej karcie. Włącz „Ekran dotykowy” w ustawieniach ekranu.',
    'Dieser Bildschirm ist kein Touchscreen, also wechselt die Wechselkarte weiter von selbst und bleibt nie auf einer Karte stehen. Schalte „Touchscreen“ in den Einstellungen des Bildschirms ein.',
    "Aquesta pantalla no és tàctil, així que la Rotativa continua canviant sola per no quedar-se sempre a la mateixa targeta. Activa «Pantalla tàctil» a la configuració de la pantalla.",
  ],
  [
    'En esta pantalla táctil la Rotativa también se pasa con el dedo, a un lado o al otro, y tocando sus puntos.',
    'On this touch screen the rotating card can also be swiped either way, and its dots tapped.',
    'Neste ecrã tátil o rotativo também se passa com o dedo, para um lado ou para o outro, e tocando nos seus pontos.',
    'Op dit touchscreen kun je de wisselkaart ook naar links of rechts vegen en op de puntjes tikken.',
    'På denne touchskærm kan skiftekortet også stryges til begge sider, og du kan trykke på prikkerne.',
    'Na tym ekranie dotykowym kartę rotującą można też przesuwać palcem w obie strony i dotykać jej kropek.',
    'Auf diesem Touchscreen lässt sich die Wechselkarte auch in beide Richtungen wischen, und die Punkte lassen sich antippen.',
    "En aquesta pantalla tàctil la Rotativa també es passa amb el dit, cap a un costat o cap a l'altre, i tocant-ne els punts.",
  ],
];

export const ROWS_SWIPE: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_SWIPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_SWIPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_SWIPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_SWIPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_SWIPE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
