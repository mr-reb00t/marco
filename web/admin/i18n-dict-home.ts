// The Home page's Customize mode and its new cards (#58). Admin text keyed by the Spanish string t() takes. Each row
// is [es, en, pt, nl, da, pl, de, ca]. ROWS_HOME feeds EN and PT (i18n-dict.ts); NL_HOME, DA_HOME, PL_HOME, DE_HOME
// and CA_HOME are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  ['Personalizar', 'Customize', 'Personalizar', 'Aanpassen', 'Tilpas', 'Dostosuj', 'Anpassen', 'Personalitza'],
  ['Personalizar Inicio', 'Customize Home', 'Personalizar o Início', 'Start aanpassen', 'Tilpas Start', 'Dostosuj stronę główną', 'Start anpassen', "Personalitza l'Inici"],
  [
    'Arrastra las tarjetas por el asa para ordenarlas, o usa las flechas. Se guarda igual en el móvil y en el ordenador.',
    'Drag the cards by their handle to reorder them, or use the arrows. It is saved the same on your phone and your computer.',
    'Arrasta os cartões pela pega para os ordenar, ou usa as setas. Fica igual no telemóvel e no computador.',
    'Sleep de kaarten aan de greep om ze te ordenen, of gebruik de pijlen. Het wordt hetzelfde bewaard op je telefoon en je computer.',
    'Træk kortene i håndtaget for at ordne dem, eller brug pilene. Det gemmes ens på telefonen og computeren.',
    'Przeciągnij karty za uchwyt, aby zmienić ich kolejność, albo użyj strzałek. Układ jest taki sam na telefonie i na komputerze.',
    'Zieh die Karten am Griff, um sie zu ordnen, oder nutze die Pfeile. Es wird auf dem Handy und am Computer gleich gespeichert.',
    "Arrossega les targetes per la nansa per ordenar-les, o fes servir les fletxes. Es desa igual al mòbil i a l'ordinador.",
  ],
  ['Inicio guardado', 'Home saved', 'Início guardado', 'Start bewaard', 'Start gemt', 'Strona główna zapisana', 'Start gespeichert', 'Inici desat'],
  ['Tarjetas que puedes añadir', 'Cards you can add', 'Cartões que podes adicionar', 'Kaarten die je kunt toevoegen', 'Kort, du kan tilføje', 'Karty, które możesz dodać', 'Karten, die du hinzufügen kannst', 'Targetes que pots afegir'],
  ['No hay ninguna tarjeta. Añade alguna de abajo.', 'There are no cards. Add some from below.', 'Não há nenhum cartão. Adiciona algum dos de baixo.', 'Er zijn geen kaarten. Voeg er hieronder een toe.', 'Der er ingen kort. Tilføj nogle nedenfor.', 'Nie ma żadnej karty. Dodaj którąś z poniższych.', 'Es gibt keine Karten. Füge unten welche hinzu.', "No hi ha cap targeta. Afegeix-ne alguna de les de sota."],
  ['Añadir {card}', 'Add {card}', 'Adicionar {card}', '{card} toevoegen', 'Tilføj {card}', 'Dodaj: {card}', '{card} hinzufügen', 'Afegeix {card}'],
  ['{card} añadida', '{card} added', '{card} adicionado', '{card} toegevoegd', '{card} tilføjet', 'Dodano: {card}', '{card} hinzugefügt', '{card} afegida'],
  ['Quitar {card}', 'Remove {card}', 'Remover {card}', '{card} verwijderen', 'Fjern {card}', 'Usuń: {card}', '{card} entfernen', 'Treu {card}'],
  ['Quitar de Inicio', 'Remove from Home', 'Remover do Início', 'Verwijderen van Start', 'Fjern fra Start', 'Usuń ze strony głównej', 'Von Start entfernen', "Treu de l'Inici"],
  ['Mover {card}', 'Move {card}', 'Mover {card}', '{card} verplaatsen', 'Flyt {card}', 'Przesuń: {card}', '{card} verschieben', 'Mou {card}'],
  ['Arrastra para mover, o usa las flechas', 'Drag to move, or use the arrow keys', 'Arrasta para mover, ou usa as setas', 'Sleep om te verplaatsen, of gebruik de pijltjestoetsen', 'Træk for at flytte, eller brug piletasterne', 'Przeciągnij, aby przesunąć, albo użyj strzałek', 'Ziehen zum Verschieben, oder nutze die Pfeiltasten', 'Arrossega per moure, o fes servir les fletxes'],
  ['{card}: posición {n} de {total}', '{card}: position {n} of {total}', '{card}: posição {n} de {total}', '{card}: positie {n} van {total}', '{card}: plads {n} af {total}', '{card}: pozycja {n} z {total}', '{card}: Position {n} von {total}', '{card}: posició {n} de {total}'],
  ['Media fila', 'Half row', 'Meia linha', 'Halve rij', 'Halv række', 'Pół rzędu', 'Halbe Zeile', 'Mitja fila'],
  ['Fila entera', 'Full row', 'Linha inteira', 'Hele rij', 'Hel række', 'Cały rząd', 'Ganze Zeile', 'Fila sencera'],
  ['La mitad del ancho, junto a otra tarjeta', 'Half the width, next to another card', 'Metade da largura, ao lado de outro cartão', 'De halve breedte, naast een andere kaart', 'Halvdelen af bredden, ved siden af et andet kort', 'Połowa szerokości, obok innej karty', 'Die halbe Breite, neben einer anderen Karte', "La meitat de l'amplada, al costat d'una altra targeta"],
  ['Todo el ancho', 'The whole width', 'Toda a largura', 'De hele breedte', 'Hele bredden', 'Cała szerokość', 'Die ganze Breite', "Tota l'amplada"],
  // what each card is, in Customize
  ['Refrescar, modo noche, modo privado y avisos.', 'Refresh, night mode, private mode and announcements.', 'Atualizar, modo noturno, modo privado e avisos.', 'Verversen, nachtmodus, privémodus en meldingen.', 'Genindlæs, nattilstand, privat tilstand og meddelelser.', 'Odświeżanie, tryb nocny, tryb prywatny i ogłoszenia.', 'Neu laden, Nachtmodus, Privatmodus und Durchsagen.', 'Actualitzar, mode nit, mode privat i avisos.'],
  ['Cada pantalla, si está conectada y su modo privado.', 'Each screen, whether it is connected and its private mode.', 'Cada ecrã, se está ligado e o seu modo privado.', 'Elk scherm, of het verbonden is en de privémodus.', 'Hver skærm, om den er forbundet, og dens private tilstand.', 'Każdy ekran, czy jest połączony i jego tryb prywatny.', 'Jeder Bildschirm, ob er verbunden ist, und sein Privatmodus.', 'Cada pantalla, si està connectada i el seu mode privat.'],
  ['La temperatura y el tiempo de ahora.', 'The temperature and the weather now.', 'A temperatura e o tempo agora.', 'De temperatuur en het weer van nu.', 'Temperaturen og vejret lige nu.', 'Temperatura i pogoda teraz.', 'Die Temperatur und das Wetter jetzt.', 'La temperatura i el temps ara.'],
  ['Lo que viene en los próximos 7 días.', 'What is coming in the next 7 days.', 'O que vem nos próximos 7 dias.', 'Wat er de komende 7 dagen aankomt.', 'Det, der kommer de næste 7 dage.', 'Co nas czeka w ciągu najbliższych 7 dni.', 'Was in den nächsten 7 Tagen kommt.', 'El que ve els propers 7 dies.'],
  ['Si cada calendario se descarga bien.', 'Whether each calendar downloads fine.', 'Se cada calendário é descarregado bem.', 'Of elke agenda goed wordt opgehaald.', 'Om hver kalender hentes, som den skal.', 'Czy każdy kalendarz pobiera się poprawnie.', 'Ob jeder Kalender richtig geladen wird.', 'Si cada calendari es descarrega bé.'],
  ['Lo último que ha pasado.', 'The latest things that happened.', 'O que aconteceu por último.', 'Wat er het laatst is gebeurd.', 'Det seneste, der er sket.', 'Ostatnie zdarzenia.', 'Was zuletzt passiert ist.', "L'últim que ha passat."],
  ['Avisos activos y mensajes programados.', 'Active announcements and scheduled messages.', 'Avisos ativos e mensagens programadas.', 'Actieve meldingen en geplande berichten.', 'Aktive meddelelser og planlagte beskeder.', 'Aktywne ogłoszenia i zaplanowane wiadomości.', 'Aktive Durchsagen und geplante Nachrichten.', 'Avisos actius i missatges programats.'],
  ['Botones grandes a las páginas que más usas.', 'Big buttons to the pages you use most.', 'Botões grandes para as páginas que mais usas.', 'Grote knoppen naar de pagina’s die je het meest gebruikt.', 'Store knapper til de sider, du bruger mest.', 'Duże przyciski do stron, z których korzystasz najczęściej.', 'Große Knöpfe zu den Seiten, die du am meisten nutzt.', 'Botons grans a les pàgines que més fas servir.'],
  ['Elige un niño y un premio, y confirma.', 'Pick a kid and a reward, and confirm.', 'Escolhe uma criança e um prémio, e confirma.', 'Kies een kind en een beloning, en bevestig.', 'Vælg et barn og en belønning, og bekræft.', 'Wybierz dziecko i nagrodę, i potwierdź.', 'Wähle ein Kind und eine Belohnung und bestätige.', 'Tria un infant i un premi, i confirma.'],
  ['Para un niño, con un motivo si quieres.', 'For a kid, with a reason if you like.', 'Para uma criança, com um motivo se quiseres.', 'Voor een kind, met een reden als je wilt.', 'Til et barn, med en begrundelse, hvis du vil.', 'Dla dziecka, z powodem, jeśli chcesz.', 'Für ein Kind, mit einem Grund, wenn du willst.', 'Per a un infant, amb un motiu si vols.'],
  ['Apunta una tarea en la lista de Marco.', 'Jot down a to-do on Marco’s list.', 'Aponta uma tarefa na lista do Marco.', 'Zet een taak op de lijst van Marco.', 'Skriv en opgave på Marcos liste.', 'Zapisz zadanie na liście Marco.', 'Schreib eine Aufgabe auf Marcos Liste.', "Apunta una tasca a la llista de Marco."],
  ['Aprueba o rechaza lo que piden los niños.', 'Approve or decline what the kids ask for.', 'Aprova ou rejeita o que as crianças pedem.', 'Keur goed of wijs af wat de kinderen vragen.', 'Godkend eller afvis det, børnene beder om.', 'Zatwierdź lub odrzuć to, o co proszą dzieci.', 'Genehmige oder lehne ab, was die Kinder sich wünschen.', 'Aprova o rebutja el que demanen els infants.'],
  // the new cards
  ['Accesos directos', 'Shortcuts', 'Atalhos', 'Snelkoppelingen', 'Genveje', 'Skróty', 'Verknüpfungen', 'Dreceres'],
  ['Elegir páginas', 'Choose pages', 'Escolher páginas', 'Pagina’s kiezen', 'Vælg sider', 'Wybierz strony', 'Seiten wählen', 'Tria pàgines'],
  [
    'Elige las páginas que más usas y tendrás un botón para cada una aquí.',
    'Choose the pages you use most and each one gets a button here.',
    'Escolhe as páginas que mais usas e terás aqui um botão para cada uma.',
    'Kies de pagina’s die je het meest gebruikt en elk krijgt hier een knop.',
    'Vælg de sider, du bruger mest, så får hver af dem en knap her.',
    'Wybierz strony, z których korzystasz najczęściej, a każda dostanie tu przycisk.',
    'Wähle die Seiten, die du am meisten nutzt, und jede bekommt hier einen Knopf.',
    'Tria les pàgines que més fas servir i tindràs un botó per a cada una aquí.',
  ],
  ['Hasta {n} páginas.', 'Up to {n} pages.', 'Até {n} páginas.', 'Tot {n} pagina’s.', 'Op til {n} sider.', 'Limit stron: {n}.', 'Bis zu {n} Seiten.', 'Fins a {n} pàgines.'],
  ['Niño', 'Kid', 'Criança', 'Kind', 'Barn', 'Dziecko', 'Kind', 'Infant'],
  ['Canjear un premio', 'Redeem a reward', 'Trocar um prémio', 'Beloning inwisselen', 'Indløs en belønning', 'Odbierz nagrodę', 'Belohnung einlösen', 'Bescanviar un premi'],
  ['¿Canjear {reward} para {name}?', 'Redeem {reward} for {name}?', 'Trocar {reward} para {name}?', '{reward} inwisselen voor {name}?', 'Indløs {reward} for {name}?', 'Odebrać {reward} dla: {name}?', '{reward} für {name} einlösen?', 'Bescanviar {reward} per a {name}?'],
  ['Se quitan {cost} ⭐ y le quedan {left} ⭐.', '{cost} ⭐ come off and {left} ⭐ are left.', 'Saem {cost} ⭐ e ficam {left} ⭐.', 'Er gaan {cost} ⭐ af en er blijven {left} ⭐ over.', '{cost} ⭐ trækkes fra, og der er {left} ⭐ tilbage.', 'Odejmie się {cost} ⭐ i zostanie {left} ⭐.', '{cost} ⭐ werden abgezogen und {left} ⭐ bleiben übrig.', "Es treuen {cost} ⭐ i n'hi queden {left} ⭐."],
  ['Dar o quitar estrellas', 'Give or take stars', 'Dar ou tirar estrelas', 'Sterren geven of afnemen', 'Giv eller tag stjerner', 'Daj lub odbierz gwiazdki', 'Sterne geben oder abziehen', 'Donar o treure estrelles'],
  ['Dar', 'Give', 'Dar', 'Geven', 'Giv', 'Daj', 'Geben', 'Dona'],
  ['Restar', 'Take', 'Tirar', 'Afnemen', 'Tag', 'Odbierz', 'Abziehen', 'Treu'],
  ['Dar {n} ⭐ a {name}', 'Give {n} ⭐ to {name}', 'Dar {n} ⭐ a {name}', 'Geef {name} {n} ⭐', 'Giv {name} {n} ⭐', 'Daj {n} ⭐: {name}', 'Gib {name} {n} ⭐', 'Dona {n} ⭐ a {name}'],
  ['Quitar {n} ⭐ a {name}', 'Take {n} ⭐ from {name}', 'Tirar {n} ⭐ a {name}', 'Neem {n} ⭐ af van {name}', 'Tag {n} ⭐ fra {name}', 'Odbierz {n} ⭐: {name}', 'Zieh {name} {n} ⭐ ab', 'Treu {n} ⭐ a {name}'],
  ['{name}: +{n} ⭐', '{name}: +{n} ⭐', '{name}: +{n} ⭐', '{name}: +{n} ⭐', '{name}: +{n} ⭐', '{name}: +{n} ⭐', '{name}: +{n} ⭐', '{name}: +{n} ⭐'],
  ['{name}: −{n} ⭐', '{name}: −{n} ⭐', '{name}: −{n} ⭐', '{name}: −{n} ⭐', '{name}: −{n} ⭐', '{name}: −{n} ⭐', '{name}: −{n} ⭐', '{name}: −{n} ⭐'],
  ['Nadie ha pedido ningún premio.', 'Nobody has asked for a reward.', 'Ninguém pediu nenhum prémio.', 'Niemand heeft om een beloning gevraagd.', 'Ingen har bedt om en belønning.', 'Nikt nie poprosił o nagrodę.', 'Niemand hat sich eine Belohnung gewünscht.', 'Ningú no ha demanat cap premi.'],
  ['Añadir una tarea', 'Add a to-do', 'Adicionar uma tarefa', 'Taak toevoegen', 'Tilføj en opgave', 'Dodaj zadanie', 'Aufgabe hinzufügen', 'Afegeix una tasca'],
  ['La lista está llena: borra las completadas.', 'The list is full: clear the completed ones.', 'A lista está cheia: apaga as concluídas.', 'De lijst is vol: wis de afgevinkte taken.', 'Listen er fuld: slet de udførte.', 'Lista jest pełna: usuń wykonane.', 'Die Liste ist voll: lösche die erledigten.', 'La llista és plena: esborra les completades.'],
  ['{n} más', '{n} more', 'mais {n}', 'nog {n}', '{n} mere', 'jeszcze {n}', '{n} weitere', '{n} més'],
];

export const ROWS_HOME: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_HOME: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_HOME: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_HOME: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_HOME: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_HOME: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
