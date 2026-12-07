// Screen care (screen.care): the "Cuidado de la pantalla" card of a screen's settings and its search entry. Admin text
// keyed by the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca]. ROWS_CARE feeds EN and PT
// (i18n-dict.ts); NL_CARE, DA_CARE, PL_CARE, DE_CARE and CA_CARE are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  ['Cuidado de la pantalla', 'Screen care', 'Cuidado do ecrã', 'Schermzorg', 'Skærmpleje', 'Ochrona ekranu', 'Bildschirmpflege', 'Cura de la pantalla'],
  [
    'Para pantallas encendidas todo el día: ayuda a evitar que la imagen se quede marcada (y quemaduras en pantallas OLED).',
    'For screens that are on all day: helps them avoid image retention (and burn-in on OLED screens).',
    'Para ecrãs ligados todo o dia: ajuda a evitar que a imagem fique marcada (e queimaduras em ecrãs OLED).',
    'Voor schermen die de hele dag aan staan: helpt inbranden van het beeld te voorkomen (en burn-in op OLED-schermen).',
    'Til skærme, der er tændt hele dagen: hjælper med at undgå, at billedet sætter sig fast (og indbrænding på OLED-skærme).',
    'Dla ekranów włączonych przez cały dzień: pomaga uniknąć utrwalania się obrazu (i wypalenia na ekranach OLED).',
    'Für Bildschirme, die den ganzen Tag an sind: hilft gegen Nachbilder (und Einbrennen bei OLED-Bildschirmen).',
    "Per a pantalles enceses tot el dia: ajuda a evitar que la imatge quedi marcada (i cremades en pantalles OLED).",
  ],
  ['Mover la imagen', 'Pixel shift', 'Mover a imagem', 'Beeld verschuiven', 'Flyt billedet', 'Przesuwanie obrazu', 'Bild verschieben', 'Moure la imatge'],
  [
    'Cada 3 minutos todo se mueve unos píxeles, despacio, sin cambiar nada de sitio.',
    'Every 3 minutes everything moves a few pixels, slowly, without rearranging anything.',
    'A cada 3 minutos tudo se move alguns píxeis, devagar, sem mudar nada de lugar.',
    'Elke 3 minuten schuift alles een paar pixels op, langzaam, zonder iets te verplaatsen.',
    'Hvert 3. minut flytter alt sig et par pixels, langsomt, uden at noget skifter plads.',
    'Co 3 minuty wszystko przesuwa się o kilka pikseli, powoli, bez zmiany układu.',
    'Alle 3 Minuten verschiebt sich alles um ein paar Pixel, langsam, ohne dass sich etwas umordnet.',
    'Cada 3 minuts tot es mou uns quants píxels, a poc a poc, sense canviar res de lloc.',
  ],
  ['Fuerte', 'Strong', 'Forte', 'Sterk', 'Kraftig', 'Silne', 'Stark', 'Fort'],
  ['Barrido de refresco', 'Refresh sweep', 'Varrimento de refrescamento', 'Verversingsronde', 'Opfriskning', 'Odświeżanie ekranu', 'Auffrischen', 'Escombratge de refresc'],
  [
    'Colores lisos que cambian despacio por toda la pantalla durante unos segundos, sin destellos. No interrumpe un aviso ni el timbre, y en una pantalla táctil se para con un toque.',
    'Solid colours that change slowly over the whole screen for a few seconds, with no flashing. It never interrupts an alert or the doorbell, and on a touch screen a tap stops it.',
    'Cores lisas que mudam devagar em todo o ecrã durante alguns segundos, sem piscar. Não interrompe um aviso nem a campainha, e num ecrã tátil para com um toque.',
    'Effen kleuren die een paar seconden langzaam over het hele scherm wisselen, zonder flitsen. Het onderbreekt nooit een melding of de deurbel, en op een touchscreen stopt het met een tik.',
    'Ensfarvede flader, der skifter langsomt over hele skærmen i nogle sekunder, uden blink. Den afbryder aldrig en besked eller dørklokken, og på en touchskærm stopper et tryk den.',
    'Jednolite kolory, które przez kilka sekund powoli zmieniają się na całym ekranie, bez migania. Nie przerywa komunikatu ani dzwonka, a na ekranie dotykowym zatrzymuje się dotknięciem.',
    'Einfarbige Flächen, die für ein paar Sekunden langsam über den ganzen Bildschirm wechseln, ohne Blitzen. Unterbricht nie eine Meldung oder die Türklingel, und auf einem Touchscreen beendet ein Tippen es.',
    "Colors llisos que canvien a poc a poc per tota la pantalla durant uns segons, sense parpelleigs. No interromp cap avís ni el timbre, i en una pantalla tàctil s'atura amb un toc.",
  ],
  ['Cada día', 'Daily', 'Todos os dias', 'Dagelijks', 'Dagligt', 'Codziennie', 'Täglich', 'Cada dia'],
  ['Cada pocas horas', 'Every few hours', 'A cada poucas horas', 'Om de paar uur', 'Med få timers mellemrum', 'Co kilka godzin', 'Alle paar Stunden', 'Cada poques hores'],
  ['A las', 'At', 'Às', 'Om', 'Klokken', 'O godzinie', 'Um', 'A les'],
  ['Probar ahora', 'Try now', 'Experimentar agora', 'Nu proberen', 'Prøv nu', 'Wypróbuj teraz', 'Jetzt testen', 'Prova-ho ara'],
  ['En negro por la noche', 'Black at night', 'Preto à noite', "'s Nachts zwart", 'Sort om natten', 'Czarny w nocy', 'Nachts schwarz', 'En negre a la nit'],
  [
    'La pantalla se queda totalmente negra entre esas horas, gastando lo mínimo. Si el modo noche coincide, manda el negro. En una pantalla táctil, un toque la enciende durante el tiempo de «Volver solo tras».',
    'The screen stays fully black between those times, using as little as it can. Where night mode overlaps, black wins. On a touch screen, a tap wakes it for the time set in “Back by itself after”.',
    'O ecrã fica totalmente preto entre essas horas, gastando o mínimo. Se coincidir com o modo noturno, ganha o preto. Num ecrã tátil, um toque acende-o durante o tempo de «Voltar sozinho após».',
    'Het scherm blijft tussen die tijden helemaal zwart en verbruikt zo min mogelijk. Valt het samen met de nachtmodus, dan wint zwart. Op een touchscreen maakt een tik het wakker voor de tijd van „Vanzelf terug na”.',
    'Skærmen forbliver helt sort mellem de tidspunkter og bruger så lidt som muligt. Hvor nattilstand overlapper, vinder sort. På en touchskærm vækker et tryk den i den tid, der er sat i “Tilbage af sig selv efter”.',
    'Ekran pozostaje całkowicie czarny w tych godzinach i zużywa jak najmniej. Gdy pokrywa się z trybem nocnym, wygrywa czerń. Na ekranie dotykowym dotknięcie budzi go na czas ustawiony w „Wróć sam po”.',
    'Der Bildschirm bleibt zwischen diesen Zeiten ganz schwarz und verbraucht so wenig wie möglich. Überschneidet sich der Nachtmodus, gewinnt Schwarz. Auf einem Touchscreen weckt ein Tippen ihn für die Zeit von „Von selbst zurück nach“.',
    "La pantalla es queda totalment negra entre aquestes hores, gastant el mínim. Si coincideix amb el mode nit, mana el negre. En una pantalla tàctil, un toc l'encén durant el temps de «Tornar sol després de».",
  ],
  ['Atenuar las partes fijas', 'Dim fixed parts', 'Atenuar as partes fixas', 'Vaste delen dimmen', 'Dæmp faste dele', 'Przyciemnij stałe elementy', 'Feste Teile abdunkeln', 'Atenua les parts fixes'],
  [
    'Baja un poco el brillo de los relojes grandes, las líneas del calendario y los bordes de las tarjetas, que nunca cambian de sitio.',
    'Slightly lowers the brightness of the big clocks, the calendar lines and the card edges, which never move.',
    'Baixa um pouco o brilho dos relógios grandes, das linhas do calendário e dos contornos dos cartões, que nunca mudam de lugar.',
    'Maakt de grote klokken, de lijnen van de kalender en de randen van de kaarten iets minder fel, omdat die nooit van plaats veranderen.',
    'Sænker lysstyrken lidt for de store ure, kalenderens linjer og kortenes kanter, som aldrig flytter sig.',
    'Lekko przyciemnia duże zegary, linie kalendarza i krawędzie kart, które nigdy nie zmieniają miejsca.',
    'Macht die großen Uhren, die Linien des Kalenders und die Ränder der Karten etwas dunkler, weil sie sich nie bewegen.',
    "Baixa una mica la brillantor dels rellotges grans, les línies del calendari i les vores de les targetes, que mai no canvien de lloc.",
  ],
  // the activity log: "Order to screens: refresh sweep"
  ['barrido de refresco', 'refresh sweep', 'varrimento de refrescamento', 'verversingsronde', 'opfriskning', 'odświeżanie ekranu', 'auffrischen', 'escombratge de refresc'],
];

export const ROWS_CARE: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_CARE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_CARE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_CARE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_CARE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_CARE: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
