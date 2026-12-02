// Touch on the calendar (#51): the "Pantalla táctil" switch of a screen and its search entry. Admin text keyed by the
// Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de]. ROWS_TOUCH feeds EN and PT (i18n-dict.ts);
// NL_TOUCH, DA_TOUCH, PL_TOUCH and DE_TOUCH are spread into NL, DA, PL and DE.
const ROWS: [string, string, string, string, string, string, string][] = [
  ['Pantalla táctil', 'Touch screen', 'Ecrã tátil', 'Touchscreen', 'Touchskærm', 'Ekran dotykowy', 'Touchscreen'],
  [
    'Toca eventos y días, cambia de mes. Vuelve a hoy tras 2 minutos sin tocar.',
    'Tap events and days, change months. Back to today after 2 minutes without a touch.',
    'Toca em eventos e dias, muda de mês. Volta a hoje após 2 minutos sem toques.',
    'Tik op afspraken en dagen, wissel van maand. Terug naar vandaag na 2 minuten zonder aanraking.',
    'Tryk på begivenheder og dage, skift måned. Tilbage til i dag efter 2 minutter uden berøring.',
    'Dotknij wydarzeń i dni, zmieniaj miesiące. Powrót do dziś po 2 minutach bez dotyku.',
    'Tippe auf Termine und Tage, wechsle den Monat. Zurück zu heute nach 2 Minuten ohne Berührung.',
  ],
  [
    'Todo lo de esta pantalla responde al tocarlo: eventos y listas, el tiempo, las noticias y las fotos, marcar rutinas y tareas, y los botones y controles de una pantalla Personalizada. Los controles se pueden apagar luego en su sección.',
    'Everything on this screen responds to touch: events and lists, the weather, the news and the photos, ticking routines and to-dos, and the buttons and controls of a Custom screen. The controls can then be turned off in their own section.',
    'Tudo neste ecrã responde ao toque: eventos e listas, o tempo, as notícias e as fotos, marcar rotinas e tarefas, e os botões e controlos de um ecrã Personalizado. Os controlos podem depois ser desligados na sua secção.',
    'Alles op dit scherm reageert op aanraking: afspraken en lijsten, het weer, het nieuws en de foto\'s, routines en taken afvinken, en de knoppen en bediening van een Aangepast scherm. De bediening kan daarna in zijn eigen onderdeel uit.',
    'Alt på denne skærm reagerer på berøring: begivenheder og lister, vejret, nyhederne og billederne, afkrydsning af rutiner og opgaver, og knapperne og betjeningen på en Tilpasset skærm. Betjeningen kan derefter slås fra i sit eget afsnit.',
    'Wszystko na tym ekranie reaguje na dotyk: wydarzenia i listy, pogoda, wiadomości i zdjęcia, odhaczanie rutyn i zadań oraz przyciski i sterowanie ekranu Własnego. Sterowanie można potem wyłączyć w jego sekcji.',
    'Alles auf diesem Bildschirm reagiert auf Berührung: Termine und Listen, das Wetter, die Nachrichten und die Fotos, Routinen und Aufgaben abhaken und die Knöpfe und Steuerungen eines eigenen Bildschirms. Die Steuerungen lassen sich danach in ihrem eigenen Bereich ausschalten.',
  ],
  [
    'Activado con «Pantalla táctil» en los ajustes de la pantalla.',
    'On with “Touch screen” in the screen\'s settings.',
    'Ativado com «Ecrã tátil» nas definições do ecrã.',
    'Aan met „Touchscreen” in de instellingen van het scherm.',
    'Slået til med „Touchskærm” i skærmens indstillinger.',
    'Włączone przez „Ekran dotykowy” w ustawieniach ekranu.',
    'An mit „Touchscreen“ in den Einstellungen des Bildschirms.',
  ],
  ['Volver solo tras', 'Back by itself after', 'Voltar sozinho após', 'Vanzelf terug na', 'Tilbage af sig selv efter', 'Powrót samoczynnie po', 'Von selbst zurück nach'],
  [
    'Sin tocar durante ese tiempo, se cierra lo abierto y todo vuelve a hoy y al principio de las listas.',
    'With no touch for that long, what is open closes and everything goes back to today and to the top of the lists.',
    'Sem toques durante esse tempo, o que estiver aberto fecha e tudo volta a hoje e ao início das listas.',
    'Zonder aanraking gedurende die tijd sluit wat open is en gaat alles terug naar vandaag en naar het begin van de lijsten.',
    'Uden berøring i så lang tid lukkes det, der er åbent, og alt går tilbage til i dag og til toppen af listerne.',
    'Bez dotyku przez ten czas to, co otwarte, się zamyka, a wszystko wraca do dziś i na początek list.',
    'Ohne Berührung in dieser Zeit schließt sich, was offen ist, und alles geht zurück zu heute und an den Anfang der Listen.',
  ],
];

export const ROWS_TOUCH: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
