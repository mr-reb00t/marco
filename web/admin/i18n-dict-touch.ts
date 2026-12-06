// Touch on the calendar (#51): the "Pantalla táctil" switch of a screen and its search entry. Admin text keyed by the
// Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca]. ROWS_TOUCH feeds EN and PT (i18n-dict.ts);
// NL_TOUCH, DA_TOUCH, PL_TOUCH, DE_TOUCH and CA_TOUCH are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  ['Pantalla táctil', 'Touch screen', 'Ecrã tátil', 'Touchscreen', 'Touchskærm', 'Ekran dotykowy', 'Touchscreen', 'Pantalla tàctil'],
  [
    'Toca eventos y días, cambia de mes. Vuelve a hoy tras 2 minutos sin tocar.',
    'Tap events and days, change months. Back to today after 2 minutes without a touch.',
    'Toca em eventos e dias, muda de mês. Volta a hoje após 2 minutos sem toques.',
    'Tik op afspraken en dagen, wissel van maand. Terug naar vandaag na 2 minuten zonder aanraking.',
    'Tryk på begivenheder og dage, skift måned. Tilbage til i dag efter 2 minutter uden berøring.',
    'Dotknij wydarzeń i dni, zmieniaj miesiące. Powrót do dziś po 2 minutach bez dotyku.',
    'Tippe auf Termine und Tage, wechsle den Monat. Zurück zu heute nach 2 Minuten ohne Berührung.',
    'Toca esdeveniments i dies, canvia de mes. Torna a avui després de 2 minuts sense tocar.',
  ],
  [
    'Todo lo de esta pantalla responde al tocarlo: eventos y listas, el tiempo, las noticias y las fotos, marcar rutinas y tareas, y los botones y controles de una pantalla Personalizada. Los controles se pueden apagar luego en su sección.',
    'Everything on this screen responds to touch: events and lists, the weather, the news and the photos, ticking routines and to-dos, and the buttons and controls of a Custom screen. The controls can then be turned off in their own section.',
    'Tudo neste ecrã responde ao toque: eventos e listas, o tempo, as notícias e as fotos, marcar rotinas e tarefas, e os botões e controlos de um ecrã Personalizado. Os controlos podem depois ser desligados na sua secção.',
    'Alles op dit scherm reageert op aanraking: afspraken en lijsten, het weer, het nieuws en de foto\'s, routines en taken afvinken, en de knoppen en bediening van een Aangepast scherm. De bediening kan daarna in zijn eigen onderdeel uit.',
    'Alt på denne skærm reagerer på berøring: begivenheder og lister, vejret, nyhederne og billederne, afkrydsning af rutiner og opgaver, og knapperne og betjeningen på en Tilpasset skærm. Betjeningen kan derefter slås fra i sit eget afsnit.',
    'Wszystko na tym ekranie reaguje na dotyk: wydarzenia i listy, pogoda, wiadomości i zdjęcia, odhaczanie rutyn i zadań oraz przyciski i sterowanie ekranu Własnego. Sterowanie można potem wyłączyć w jego sekcji.',
    'Alles auf diesem Bildschirm reagiert auf Berührung: Termine und Listen, das Wetter, die Nachrichten und die Fotos, Routinen und Aufgaben abhaken und die Knöpfe und Steuerungen eines eigenen Bildschirms. Die Steuerungen lassen sich danach in ihrem eigenen Bereich ausschalten.',
    "Tot el que hi ha en aquesta pantalla respon quan ho toques: esdeveniments i llistes, el temps, les notícies i les fotos, marcar rutines i tasques, i els botons i controls d'una pantalla Personalitzat. Els controls es poden apagar després a la seva secció.",
  ],
  [
    'Activado con «Pantalla táctil» en los ajustes de la pantalla.',
    'On with “Touch screen” in the screen\'s settings.',
    'Ativado com «Ecrã tátil» nas definições do ecrã.',
    'Aan met „Touchscreen” in de instellingen van het scherm.',
    'Slået til med „Touchskærm” i skærmens indstillinger.',
    'Włączone przez „Ekran dotykowy” w ustawieniach ekranu.',
    'An mit „Touchscreen“ in den Einstellungen des Bildschirms.',
    'Activat amb «Pantalla tàctil» a la configuració de la pantalla.',
  ],
  ['El próximo de cada uno', 'Each one\'s next', 'O próximo de cada um', 'Ieders volgende', 'Hver enkelts næste', 'Następna dla każdego', 'Die nächste für jeden', 'El proper de cadascú'],
  ['Todos los premios', 'All rewards', 'Todos os prémios', 'Alle beloningen', 'Alle belønninger', 'Wszystkie nagrody', 'Alle Belohnungen', 'Tots els premis'],
  [
    'El próximo premio de cada uno, o todos los premios, y cuánto le falta a cada uno.',
    'Each one\'s next reward, or all the rewards, and how far each one is.',
    'O próximo prémio de cada um, ou todos os prémios, e quanto falta a cada um.',
    'Ieders volgende beloning, of alle beloningen, en hoe ver ieder is.',
    'Hver enkelts næste belønning, eller alle belønninger, og hvor langt hver er.',
    'Następna nagroda dla każdego albo wszystkie nagrody i ile każdemu brakuje.',
    'Die nächste Belohnung für jeden oder alle Belohnungen und wie weit jeder ist.',
    'El proper premi de cadascú, o tots els premis, i quant li falta a cadascú.',
  ],
  [
    'Si está apagado, los premios se canjean aquí, en el panel.',
    'When off, rewards are redeemed here in the admin.',
    'Desligado, os prémios são trocados aqui, no painel.',
    'Uit: beloningen worden hier in het beheer ingewisseld.',
    'Slået fra: belønninger indløses her i administrationen.',
    'Wyłączone: nagrody wymienia się tutaj, w panelu.',
    'Aus: Belohnungen werden hier in der Verwaltung eingelöst.',
    'Si està apagat, els premis es bescanvien aquí, al panell.',
  ],
  ['Permitir canjear premios en la pantalla', 'Allow redeeming rewards on the screen', 'Permitir trocar prémios no ecrã', 'Beloningen inwisselen op het scherm toestaan', 'Tillad at indløse belønninger på skærmen', 'Zezwalaj na wymianę nagród na ekranie', 'Belohnungen auf dem Bildschirm einlösen erlauben', 'Permet bescanviar premis a la pantalla'],
  [
    'En una pantalla táctil con la tarjeta Premios en «Todos los premios»: se toca un premio, se elige quién y se confirma. Cualquiera que esté delante de la pantalla puede hacerlo.',
    'On a touch screen with the Rewards card on “All rewards”: tap a reward, pick who, and confirm. Anyone in front of the screen can do it.',
    'Num ecrã tátil com o cartão Prémios em «Todos os prémios»: toca-se num prémio, escolhe-se quem e confirma-se. Qualquer pessoa em frente ao ecrã o pode fazer.',
    'Op een touchscreen met de kaart Beloningen op „Alle beloningen”: tik op een beloning, kies wie en bevestig. Iedereen voor het scherm kan dit doen.',
    'På en touchskærm med kortet Belønninger på „Alle belønninger”: tryk på en belønning, vælg hvem og bekræft. Alle foran skærmen kan gøre det.',
    'Na ekranie dotykowym z kartą Nagrody ustawioną na „Wszystkie nagrody”: dotknij nagrody, wybierz kto i potwierdź. Może to zrobić każdy przed ekranem.',
    'Auf einem Touchscreen mit der Karte Belohnungen auf „Alle Belohnungen“: Belohnung antippen, auswählen wer, bestätigen. Jeder vor dem Bildschirm kann das tun.',
    'En una pantalla tàctil amb la targeta Premis a «Tots els premis»: es toca un premi, es tria qui i es confirma. Qualsevol que sigui davant de la pantalla ho pot fer.',
  ],
  ['Volver solo tras', 'Back by itself after', 'Voltar sozinho após', 'Vanzelf terug na', 'Tilbage af sig selv efter', 'Powrót samoczynnie po', 'Von selbst zurück nach', 'Tornar sol després de'],
  [
    'Sin tocar durante ese tiempo, se cierra lo abierto y todo vuelve a hoy y al principio de las listas.',
    'With no touch for that long, what is open closes and everything goes back to today and to the top of the lists.',
    'Sem toques durante esse tempo, o que estiver aberto fecha e tudo volta a hoje e ao início das listas.',
    'Zonder aanraking gedurende die tijd sluit wat open is en gaat alles terug naar vandaag en naar het begin van de lijsten.',
    'Uden berøring i så lang tid lukkes det, der er åbent, og alt går tilbage til i dag og til toppen af listerne.',
    'Bez dotyku przez ten czas to, co otwarte, się zamyka, a wszystko wraca do dziś i na początek list.',
    'Ohne Berührung in dieser Zeit schließt sich, was offen ist, und alles geht zurück zu heute und an den Anfang der Listen.',
    'Sense tocar durant aquest temps, es tanca el que està obert i tot torna a avui i al principi de les llistes.',
  ],
  ['Mostrar notas en pantallas táctiles', 'Show notes on touch screens', 'Mostrar notas em ecrãs táteis', 'Notities tonen op touchscreens', 'Vis noter på touchskærme', 'Pokazuj notatki na ekranach dotykowych', 'Notizen auf Touchscreens zeigen', 'Mostra les notes a les pantalles tàctils'],
  [
    'Al tocar un evento en una pantalla táctil se ven sus notas. Nunca en modo privado.',
    'Tapping an event on a touch screen shows its notes. Never in private mode.',
    'Ao tocar num evento num ecrã tátil veem-se as suas notas. Nunca em modo privado.',
    'Tik op een afspraak op een touchscreen om de notities te zien. Nooit in privémodus.',
    'Tryk på en begivenhed på en touchskærm for at se dens noter. Aldrig i privat tilstand.',
    'Dotknięcie wydarzenia na ekranie dotykowym pokazuje jego notatki. Nigdy w trybie prywatnym.',
    'Ein Tipp auf einen Termin auf einem Touchscreen zeigt seine Notizen. Nie im Privatmodus.',
    'En tocar un esdeveniment en una pantalla tàctil es veuen les seves notes. Mai en mode privat.',
  ],
];

export const ROWS_TOUCH: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_TOUCH: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
