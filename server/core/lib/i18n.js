// Server-side strings (weather descriptions, Airbnb titles, wind labels). Default language: en.
export const LANGS = ['es', 'en', 'pt', 'nl', 'da', 'pl', 'de', 'ca', 'fr', 'it'];
export const lang = (l) => (LANGS.includes(l) ? l : 'en');

// WMO weather interpretation codes (Open-Meteo; 68 and 69 for the other providers' sleet).
const WMO = {
  0: ['Despejado', 'Clear sky', 'Céu limpo', 'Onbewolkt', 'Klart vejr', 'Bezchmurnie', 'Klar', 'Cel serè', 'Ciel dégagé', 'Sereno'],
  1: ['Mayormente despejado', 'Mainly clear', 'Céu pouco nublado', 'Licht bewolkt', 'Overvejende klart', 'Przeważnie bezchmurnie', 'Überwiegend klar', 'Majoritàriament serè', 'Plutôt dégagé', 'Prevalentemente sereno'],
  2: ['Parcialmente nublado', 'Partly cloudy', 'Parcialmente nublado', 'Half bewolkt', 'Delvis skyet', 'Częściowe zachmurzenie', 'Teilweise bewölkt', 'Parcialment ennuvolat', 'Partiellement nuageux', 'Parzialmente nuvoloso'],
  3: ['Nublado', 'Overcast', 'Encoberto', 'Zwaar bewolkt', 'Overskyet', 'Pochmurno', 'Bedeckt', 'Ennuvolat', 'Couvert', 'Coperto'],
  45: ['Niebla', 'Fog', 'Nevoeiro', 'Mist', 'Tåge', 'Mgła', 'Nebel', 'Boira', 'Brouillard', 'Nebbia'],
  48: ['Niebla con escarcha', 'Depositing rime fog', 'Nevoeiro com geada', 'Mist met rijp', 'Rimtåge', 'Mgła osadzająca szadź', 'Nebel mit Reif', 'Boira amb gebre', 'Brouillard givrant', 'Nebbia con brina'],
  51: ['Llovizna ligera', 'Light drizzle', 'Chuvisco fraco', 'Lichte motregen', 'Let støvregn', 'Lekka mżawka', 'Leichter Nieselregen', 'Plugim feble', 'Bruine légère', 'Pioviggine leggera'],
  53: ['Llovizna', 'Drizzle', 'Chuvisco', 'Motregen', 'Støvregn', 'Mżawka', 'Nieselregen', 'Plugim', 'Bruine', 'Pioviggine'],
  55: ['Llovizna intensa', 'Dense drizzle', 'Chuvisco forte', 'Zware motregen', 'Kraftig støvregn', 'Gęsta mżawka', 'Starker Nieselregen', 'Plugim intens', 'Bruine dense', 'Pioviggine intensa'],
  56: ['Llovizna helada', 'Freezing drizzle', 'Chuvisco gelado', 'Aanvriezende motregen', 'Frysende støvregn', 'Marznąca mżawka', 'Gefrierender Nieselregen', 'Plugim gelat', 'Bruine verglaçante', 'Pioviggine gelata'],
  57: ['Llovizna helada intensa', 'Dense freezing drizzle', 'Chuvisco gelado forte', 'Zware aanvriezende motregen', 'Kraftig frysende støvregn', 'Gęsta marznąca mżawka', 'Starker gefrierender Nieselregen', 'Plugim gelat intens', 'Forte bruine verglaçante', 'Pioviggine gelata intensa'],
  61: ['Lluvia ligera', 'Light rain', 'Chuva fraca', 'Lichte regen', 'Let regn', 'Lekki deszcz', 'Leichter Regen', 'Pluja feble', 'Pluie faible', 'Pioggia leggera'],
  63: ['Lluvia', 'Rain', 'Chuva', 'Regen', 'Regn', 'Deszcz', 'Regen', 'Pluja', 'Pluie', 'Pioggia'],
  65: ['Lluvia intensa', 'Heavy rain', 'Chuva forte', 'Zware regen', 'Kraftig regn', 'Ulewny deszcz', 'Starker Regen', 'Pluja intensa', 'Forte pluie', 'Pioggia intensa'],
  66: ['Lluvia helada', 'Freezing rain', 'Chuva gelada', 'IJzel', 'Frysende regn', 'Marznący deszcz', 'Gefrierender Regen', 'Pluja gelada', 'Pluie verglaçante', 'Pioggia gelata'],
  67: ['Lluvia helada intensa', 'Heavy freezing rain', 'Chuva gelada forte', 'Zware ijzel', 'Kraftig frysende regn', 'Silny marznący deszcz', 'Starker gefrierender Regen', 'Pluja gelada intensa', 'Forte pluie verglaçante', 'Pioggia gelata intensa'],
  // 68, 69: rain and snow mixed (WMO 4677); MET Norway and Pirate Weather "sleet"
  68: ['Aguanieve', 'Sleet', 'Água-neve', 'Natte sneeuw', 'Slud', 'Deszcz ze śniegiem', 'Schneeregen', 'Aiguaneu', 'Pluie et neige mêlées', 'Nevischio'],
  69: ['Aguanieve intensa', 'Heavy sleet', 'Água-neve forte', 'Zware natte sneeuw', 'Kraftig slud', 'Silny deszcz ze śniegiem', 'Starker Schneeregen', 'Aiguaneu intensa', 'Fortes pluies et neige mêlées', 'Nevischio intenso'],
  71: ['Nevada ligera', 'Light snow', 'Neve fraca', 'Lichte sneeuw', 'Let sne', 'Lekki śnieg', 'Leichter Schneefall', 'Nevada feble', 'Neige faible', 'Neve leggera'],
  73: ['Nevada', 'Snow', 'Neve', 'Sneeuw', 'Sne', 'Śnieg', 'Schneefall', 'Nevada', 'Neige', 'Neve'],
  75: ['Nevada intensa', 'Heavy snow', 'Neve forte', 'Zware sneeuw', 'Kraftig sne', 'Intensywny śnieg', 'Starker Schneefall', 'Nevada intensa', 'Forte neige', 'Neve intensa'],
  77: ['Granizo fino', 'Snow grains', 'Grãos de neve', 'Motsneeuw', 'Kornsne', 'Ziarna śniegu', 'Schneegriesel', 'Neu granulada', 'Neige en grains', 'Neve granulosa'],
  80: ['Chubascos ligeros', 'Light showers', 'Aguaceiros fracos', 'Lichte buien', 'Lette byger', 'Lekkie przelotne opady', 'Leichte Schauer', 'Ruixats febles', 'Averses faibles', 'Rovesci leggeri'],
  81: ['Chubascos', 'Showers', 'Aguaceiros', 'Buien', 'Byger', 'Przelotne opady', 'Schauer', 'Ruixats', 'Averses', 'Rovesci'],
  82: ['Chubascos fuertes', 'Violent showers', 'Aguaceiros fortes', 'Zware buien', 'Kraftige byger', 'Silne przelotne opady', 'Heftige Schauer', 'Ruixats forts', 'Fortes averses', 'Rovesci violenti'],
  85: ['Chubascos de nieve', 'Snow showers', 'Aguaceiros de neve', 'Sneeuwbuien', 'Snebyger', 'Przelotne opady śniegu', 'Schneeschauer', 'Ruixats de neu', 'Averses de neige', 'Rovesci di neve'],
  86: ['Chubascos de nieve fuertes', 'Heavy snow showers', 'Aguaceiros de neve fortes', 'Zware sneeuwbuien', 'Kraftige snebyger', 'Silne przelotne opady śniegu', 'Starke Schneeschauer', 'Ruixats de neu forts', 'Fortes averses de neige', 'Forti rovesci di neve'],
  95: ['Tormenta', 'Thunderstorm', 'Trovoada', 'Onweer', 'Tordenvejr', 'Burza', 'Gewitter', 'Tempesta', 'Orage', 'Temporale'],
  96: ['Tormenta con granizo', 'Thunderstorm with hail', 'Trovoada com granizo', 'Onweer met hagel', 'Torden med hagl', 'Burza z gradem', 'Gewitter mit Hagel', 'Tempesta amb calamarsa', 'Orage avec grêle', 'Temporale con grandine'],
  99: ['Tormenta con granizo fuerte', 'Thunderstorm with heavy hail', 'Trovoada com granizo forte', 'Onweer met zware hagel', 'Torden med kraftigt hagl', 'Burza z silnym gradem', 'Gewitter mit starkem Hagel', 'Tempesta amb calamarsa forta', 'Orage avec forte grêle', 'Temporale con forte grandine'],
};

export function wmoDescription(code, l) {
  const row = WMO[code];
  if (!row) return '';
  return row[LANGS.indexOf(lang(l))];
}

const DIRS = {
  es: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
  en: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  pt: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
  nl: ['N', 'NO', 'O', 'ZO', 'Z', 'ZW', 'W', 'NW'],
  da: ['N', 'NØ', 'Ø', 'SØ', 'S', 'SV', 'V', 'NV'],
  pl: ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'],
  de: ['N', 'NO', 'O', 'SO', 'S', 'SW', 'W', 'NW'],
  ca: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
  fr: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
  it: ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'],
};

/** The eight compass names, N, NE ... NW, in a language (the Viento card names each hour's wind from them). */
export const windDirNames = (l) => DIRS[lang(l)].slice();

export function windDirLabel(deg, l) {
  if (deg == null || Number.isNaN(+deg)) return '';
  const i = Math.round((((+deg % 360) + 360) % 360) / 45) % 8;
  return DIRS[lang(l)][i];
}

const STRINGS = {
  reservation: { es: 'Reserva', en: 'Reservation', pt: 'Reserva', nl: 'Reservering', da: 'Reservation', pl: 'Rezerwacja', de: 'Reservierung', ca: 'Reserva', fr: 'Réservation', it: 'Prenotazione' },
  busy: { es: 'Ocupado', en: 'Busy', pt: 'Ocupado', nl: 'Bezet', da: 'Optaget', pl: 'Zajęte', de: 'Belegt', ca: 'Ocupat', fr: 'Occupé', it: 'Occupato' },
  blocked: { es: 'No disponible', en: 'Not available', pt: 'Indisponível', nl: 'Niet beschikbaar', da: 'Ikke ledig', pl: 'Niedostępne', de: 'Nicht verfügbar', ca: 'No disponible', fr: 'Indisponible', it: 'Non disponibile' },
  // the name of the household's original list where every list has one (server/lists.js)
  todoList: { es: 'Tareas', en: 'To-do', pt: 'Tarefas', nl: 'Taken', da: 'Opgaver', pl: 'Zadania', de: 'Aufgaben', ca: 'Tasques', fr: 'À faire', it: 'Da fare' },
  // the calendar of the family's shifts (family.shifts.calendar 'events')
  shifts: { es: 'Turnos', en: 'Shifts', pt: 'Turnos', nl: 'Diensten', da: 'Vagter', pl: 'Zmiany', de: 'Schichten', ca: 'Torns', fr: 'Horaires de travail', it: 'Turni' },
  // the reminder of the bins (server/house.js); {bins} is a list of names
  binsTonight: { es: 'Esta noche: {bins}', en: 'Tonight: {bins}', pt: 'Esta noite: {bins}', nl: 'Vanavond: {bins}', da: 'I aften: {bins}', pl: 'Dziś wieczorem: {bins}', de: 'Heute Abend: {bins}', ca: 'Aquesta nit: {bins}', fr: 'Ce soir : {bins}', it: 'Stasera: {bins}' },
  binsOut: { es: 'Hay que sacar la basura.', en: 'Time to put the bins out.', pt: 'É preciso pôr o lixo na rua.', nl: 'De bakken moeten naar buiten.', da: 'Spandene skal stilles ud.', pl: 'Trzeba wystawić śmieci.', de: 'Die Tonnen müssen raus.', ca: 'Cal treure les escombraries.', fr: 'Il faut sortir les poubelles.', it: 'È ora di portare fuori i rifiuti.' },
  and: { es: 'y', en: 'and', pt: 'e', nl: 'en', da: 'og', pl: 'i', de: 'und', ca: 'i', fr: 'et', it: 'e' },
  untitled: { es: '(Sin título)', en: '(No title)', pt: '(Sem título)', nl: '(Geen titel)', da: '(Uden titel)', pl: '(Bez tytułu)', de: '(Ohne Titel)', ca: '(Sense títol)', fr: '(Sans titre)', it: '(Senza titolo)' },
  // the private iCal link of Marco's own calendar (core/icsFeed.js)
  meal_breakfast: { es: 'Desayuno', en: 'Breakfast', pt: 'Pequeno-almoço', nl: 'Ontbijt', da: 'Morgenmad', pl: 'Śniadanie', de: 'Frühstück', ca: 'Esmorzar', fr: 'Petit-déjeuner', it: 'Colazione' },
  meal_lunch: { es: 'Comida', en: 'Lunch', pt: 'Almoço', nl: 'Lunch', da: 'Frokost', pl: 'Obiad', de: 'Mittagessen', ca: 'Dinar', fr: 'Déjeuner', it: 'Pranzo' },
  meal_snack: { es: 'Merienda', en: 'Snack', pt: 'Lanche', nl: 'Tussendoortje', da: 'Mellemmåltid', pl: 'Podwieczorek', de: 'Snack', ca: 'Berenar', fr: 'Goûter', it: 'Merenda' },
  meal_dinner: { es: 'Cena', en: 'Dinner', pt: 'Jantar', nl: 'Avondeten', da: 'Aftensmad', pl: 'Kolacja', de: 'Abendessen', ca: 'Sopar', fr: 'Dîner', it: 'Cena' },
  // the e-ink image of a screen (server/eink/layout.js)
  einkToday: { es: 'Hoy', en: 'Today', pt: 'Hoje', nl: 'Vandaag', da: 'I dag', pl: 'Dziś', de: 'Heute', ca: 'Avui', fr: 'Aujourd’hui', it: 'Oggi' },
  einkTomorrow: { es: 'Mañana', en: 'Tomorrow', pt: 'Amanhã', nl: 'Morgen', da: 'I morgen', pl: 'Jutro', de: 'Morgen', ca: 'Demà', fr: 'Demain', it: 'Domani' },
  einkNoEvents: { es: 'Sin eventos', en: 'No events', pt: 'Sem eventos', nl: 'Geen afspraken', da: 'Ingen begivenheder', pl: 'Brak wydarzeń', de: 'Keine Termine', ca: 'Sense esdeveniments', fr: 'Aucun événement', it: 'Nessun evento' },
  einkMore: { es: '+{n} más', en: '+{n} more', pt: '+{n} mais', nl: '+{n} meer', da: '+{n} mere', pl: '+{n} więcej', de: '+{n} weitere', ca: '+{n} més', fr: '+{n} autres', it: '+{n} altri' },
  einkInDays: { es: 'en {n} días', en: 'in {n} days', pt: 'daqui a {n} dias', nl: 'over {n} dagen', da: 'om {n} dage', pl: 'za {n} dni', de: 'in {n} Tagen', ca: "d'aquí a {n} dies", fr: 'dans {n} jours', it: 'tra {n} giorni' },
  einkUntil: { es: 'hasta el {d}', en: 'until {d}', pt: 'até {d}', nl: 't/m {d}', da: 'til {d}', pl: 'do {d}', de: 'bis {d}', ca: 'fins al {d}', fr: 'jusqu’au {d}', it: 'fino al {d}' },
  // an event whose title is in letters the image does not have (Arabic, Chinese...)
  einkEvent: { es: 'Evento', en: 'Event', pt: 'Evento', nl: 'Afspraak', da: 'Begivenhed', pl: 'Wydarzenie', de: 'Termin', ca: 'Esdeveniment', fr: 'Événement', it: 'Evento' },
  // the names of the MQTT entities in Home Assistant (core/mqttCore.js discovery)
  mqttOnline: { es: 'En línea', en: 'Online', pt: 'Online', nl: 'Online', da: 'Online', pl: 'Online', de: 'Online', ca: 'En línia', fr: 'En ligne', it: 'Online' },
  mqttNight: { es: 'De noche', en: 'At night', pt: 'De noite', nl: 'Nachtstand', da: 'Nattilstand', pl: 'Noc', de: 'Nachts', ca: 'De nit', fr: 'Nuit', it: 'Di notte' },
  mqttNightMode: { es: 'Modo noche', en: 'Night mode', pt: 'Modo noite', nl: 'Nachtmodus kiezen', da: 'Vælg nattilstand', pl: 'Tryb nocny', de: 'Nachtmodus', ca: 'Mode nit', fr: 'Mode nuit', it: 'Modalità notte' },
  mqttPrivacy: { es: 'Modo privado', en: 'Private mode', pt: 'Modo privado', nl: 'Privémodus', da: 'Privat tilstand', pl: 'Tryb prywatny', de: 'Privatmodus', ca: 'Mode privat', fr: 'Mode privé', it: 'Modalità privata' },
  mqttScreen: { es: 'Pantalla', en: 'Screen', pt: 'Ecrã', nl: 'Scherm', da: 'Skærm', pl: 'Ekran', de: 'Bildschirm', ca: 'Pantalla', fr: 'Écran', it: 'Schermo' },
  mqttCarousel: { es: 'Carrusel', en: 'Carousel', pt: 'Carrossel', nl: 'Carrousel', da: 'Karrusel', pl: 'Karuzela', de: 'Karussell', ca: 'Carrusel', fr: 'Carrousel', it: 'Carosello' },
  mqttBrightness: { es: 'Brillo', en: 'Brightness', pt: 'Brilho', nl: 'Helderheid', da: 'Lysstyrke', pl: 'Jasność', de: 'Helligkeit', ca: 'Brillantor', fr: 'Luminosité', it: 'Luminosità' },
  mqttNextEvent: { es: 'Próximo evento', en: 'Next event', pt: 'Próximo evento', nl: 'Volgende afspraak', da: 'Næste begivenhed', pl: 'Następne wydarzenie', de: 'Nächster Termin', ca: 'Pròxim esdeveniment', fr: 'Prochain événement', it: 'Prossimo evento' },
  mqttShow: { es: 'Ir a pantalla', en: 'Go to screen', pt: 'Ir para o ecrã', nl: 'Ga naar scherm', da: 'Gå til skærm', pl: 'Przejdź do ekranu', de: 'Zu Bildschirm wechseln', ca: 'Ves a la pantalla', fr: 'Aller à l’écran', it: 'Vai allo schermo' },
  mqttReload: { es: 'Recargar', en: 'Reload', pt: 'Recarregar', nl: 'Opnieuw laden', da: 'Genindlæs', pl: 'Odśwież', de: 'Neu laden', ca: 'Recarrega', fr: 'Recharger', it: 'Ricarica' },
  mqttIdentify: { es: 'Identificar', en: 'Identify', pt: 'Identificar', nl: 'Identificeren', da: 'Identificer', pl: 'Zidentyfikuj', de: 'Identifizieren', ca: 'Identifica', fr: 'Identifier', it: 'Identifica' },
  mqttAnnounce: { es: 'Aviso', en: 'Alert', pt: 'Aviso', nl: 'Melding', da: 'Besked', pl: 'Powiadomienie', de: 'Hinweis', ca: 'Avís', fr: 'Message', it: 'Avviso' },
  // the Spotify callback opened on the server itself in paste mode (routes/spotify.js)
  spotifyPaste: {
    es: 'Copia la dirección de esta página y pégala en la página Spotify del panel de Marco.',
    en: 'Copy the address of this page and paste it on the Spotify page of the Marco admin.',
    pt: 'Copie o endereço desta página e cole-o na página Spotify da administração do Marco.',
    nl: 'Kopieer het adres van deze pagina en plak het op de Spotify-pagina van het Marco-beheer.',
    da: 'Kopiér adressen på denne side, og indsæt den på Spotify-siden i Marcos administration.',
    pl: 'Skopiuj adres tej strony i wklej go na stronie Spotify w panelu administracyjnym Marco.',
    de: 'Kopiere die Adresse dieser Seite und füge sie im Admin-Bereich von Marco auf der Spotify-Seite ein.',
    ca: "Copia l'adreça d'aquesta pàgina i enganxa-la a la pàgina Spotify del panell de Marco.",
    fr: 'Copiez l’adresse de cette page et collez-la dans la page Spotify du panneau de Marco.',
    it: 'Copia l’indirizzo di questa pagina e incollalo nella pagina Spotify del pannello di Marco.',
  },
};

export function t(key, l) {
  return STRINGS[key]?.[lang(l)] ?? key;
}

// Weather warnings, reminders of events and the watch over screens and calendars (server/core/warningsCore.js,
// remindersCore.js, watchCore.js; the display reads the same words): [es, en, pt, nl, da, pl, de, ca, fr, it]
const NOTICES = {
  level_yellow: ['amarillo', 'yellow', 'amarelo', 'geel', 'gult', 'żółte', 'Gelb', 'groc', 'jaune', 'gialla'],
  level_orange: ['naranja', 'orange', 'laranja', 'oranje', 'orange', 'pomarańczowe', 'Orange', 'taronja', 'orange', 'arancione'],
  level_red: ['rojo', 'red', 'vermelho', 'rood', 'rødt', 'czerwone', 'Rot', 'vermell', 'rouge', 'rossa'],
  type_wind: ['viento', 'wind', 'vento', 'wind', 'vind', 'wiatr', 'Wind', 'vent', 'vent', 'vento'],
  type_rain: ['lluvia', 'rain', 'chuva', 'regen', 'regn', 'deszcz', 'Regen', 'pluja', 'pluie', 'pioggia'],
  type_thunder: ['tormentas', 'thunderstorms', 'trovoada', 'onweer', 'torden', 'burze', 'Gewitter', 'tempestes', 'orages', 'temporali'],
  type_snow: ['nieve y hielo', 'snow and ice', 'neve e gelo', 'sneeuw en gladheid', 'sne og is', 'śnieg i lód', 'Schnee und Eis', 'neu i gel', 'neige et verglas', 'neve e ghiaccio'],
  type_fog: ['niebla', 'fog', 'nevoeiro', 'mist', 'tåge', 'mgła', 'Nebel', 'boira', 'brouillard', 'nebbia'],
  type_heat: ['calor', 'heat', 'calor', 'hitte', 'varme', 'upał', 'Hitze', 'calor', 'forte chaleur', 'caldo'],
  type_cold: ['frío', 'cold', 'frio', 'kou', 'kulde', 'mróz', 'Kälte', 'fred', 'grand froid', 'freddo'],
  type_coastal: ['costa y mar', 'coast and sea', 'costa e mar', 'kust en zee', 'kyst og hav', 'wybrzeże i morze', 'Küste und See', 'costa i mar', 'littoral et mer', 'coste e mare'],
  type_flood: ['inundaciones', 'flooding', 'inundações', 'overstromingen', 'oversvømmelse', 'powódź', 'Hochwasser', 'inundacions', 'inondations', 'alluvioni'],
  type_fire: ['incendios forestales', 'wildfire', 'incêndios florestais', 'natuurbranden', 'skovbrand', 'pożary lasów', 'Waldbrand', 'incendis forestals', 'feux de forêt', 'incendi boschivi'],
  type_avalanche: ['aludes', 'avalanches', 'avalanches', 'lawines', 'laviner', 'lawiny', 'Lawinen', 'allaus', 'avalanches', 'valanghe'],
  type_other: ['tiempo adverso', 'severe weather', 'tempo adverso', 'gevaarlijk weer', 'farligt vejr', 'groźna pogoda', 'Unwetter', 'temps advers', 'intempéries', 'maltempo'],
  warning: ['Aviso {level}: {type}', '{level} warning: {type}', 'Aviso {level}: {type}', 'Code {level}: {type}', '{level} varsel: {type}', 'Ostrzeżenie {level}: {type}', 'Warnstufe {level}: {type}', 'Avís {level}: {type}', 'Vigilance {level} : {type}', 'Allerta {level}: {type}'],
  warning_worse: ['El aviso sube a {level}: {type}', 'Warning raised to {level}: {type}', 'O aviso sobe para {level}: {type}', 'Waarschuwing verhoogd naar {level}: {type}', 'Varslet er hævet til {level}: {type}', 'Podniesione ostrzeżenie {level}: {type}', 'Warnung erhöht auf {level}: {type}', "L'avís puja a {level}: {type}", 'La vigilance passe à {level} : {type}', 'L’allerta diventa {level}: {type}'],
  until: ['Hasta las {time}', 'Until {time}', 'Até às {time}', 'Tot {time}', 'Indtil {time}', 'Do {time}', 'Bis {time}', 'Fins a les {time}', 'Jusqu’à {time}', 'Fino alle {time}'],
  until_day: ['Hasta el {time}', 'Until {time}', 'Até {time}', 'Tot {time}', 'Indtil {time}', 'Do {time}', 'Bis {time}', 'Fins {time}', 'Jusqu’au {time}', 'Fino a {time}'],
  from: ['Desde las {time}', 'From {time}', 'A partir das {time}', 'Vanaf {time}', 'Fra {time}', 'Od {time}', 'Ab {time}', 'Des de les {time}', 'À partir de {time}', 'Dalle {time}'],
  from_day: ['Desde el {time}', 'From {time}', 'A partir de {time}', 'Vanaf {time}', 'Fra {time}', 'Od {time}', 'Ab {time}', 'Des de {time}', 'À partir du {time}', 'Da {time}'],
  remind_now: ['Ahora: {title}', 'Now: {title}', 'Agora: {title}', 'Nu: {title}', 'Nu: {title}', 'Teraz: {title}', 'Jetzt: {title}', 'Ara: {title}', 'Maintenant : {title}', 'Adesso: {title}'],
  remind_minute: ['En 1 minuto: {title}', 'In 1 minute: {title}', 'Daqui a 1 minuto: {title}', 'Over 1 minuut: {title}', 'Om 1 minut: {title}', 'Za minutę: {title}', 'In 1 Minute: {title}', "D'aquí a 1 minut: {title}", 'Dans 1 minute : {title}', 'Tra 1 minuto: {title}'],
  remind_minutes: ['En {n} minutos: {title}', 'In {n} minutes: {title}', 'Daqui a {n} minutos: {title}', 'Over {n} minuten: {title}', 'Om {n} minutter: {title}', 'Za {n} min: {title}', 'In {n} Minuten: {title}', "D'aquí a {n} minuts: {title}", 'Dans {n} minutes : {title}', 'Tra {n} minuti: {title}'],
  remind_hour: ['En 1 hora: {title}', 'In 1 hour: {title}', 'Daqui a 1 hora: {title}', 'Over 1 uur: {title}', 'Om 1 time: {title}', 'Za godzinę: {title}', 'In 1 Stunde: {title}', "D'aquí a 1 hora: {title}", 'Dans 1 heure : {title}', 'Tra 1 ora: {title}'],
  remind_hours: ['En {n} horas: {title}', 'In {n} hours: {title}', 'Daqui a {n} horas: {title}', 'Over {n} uur: {title}', 'Om {n} timer: {title}', 'Za {n} godz.: {title}', 'In {n} Stunden: {title}', "D'aquí a {n} hores: {title}", 'Dans {n} heures : {title}', 'Tra {n} ore: {title}'],
  remind_day: ['Mañana: {title}', 'Tomorrow: {title}', 'Amanhã: {title}', 'Morgen: {title}', 'I morgen: {title}', 'Jutro: {title}', 'Morgen: {title}', 'Demà: {title}', 'Demain : {title}', 'Domani: {title}'],
  leave_at: ['Sal a las {time} para llegar', 'Leave at {time} to be on time', 'Saia às {time} para chegar a horas', 'Vertrek om {time} om op tijd te zijn', 'Tag afsted kl. {time} for at nå det', 'Wyjdź o {time}, żeby zdążyć', 'Um {time} losfahren, um pünktlich zu sein', "Surt a les {time} per arribar-hi a l'hora", 'Partir à {time} pour être à l’heure', 'Parti alle {time} per arrivare in tempo'],
  leave_now: ['Sal ya para llegar', 'Leave now to be on time', 'Saia já para chegar a horas', 'Vertrek nu om op tijd te zijn', 'Tag afsted nu for at nå det', 'Wyjdź teraz, żeby zdążyć', 'Jetzt losfahren, um pünktlich zu sein', "Surt ja per arribar-hi a l'hora", 'Partir maintenant pour être à l’heure', 'Parti adesso per arrivare in tempo'],
  leave_for: ['{title}, a las {time}', '{title}, at {time}', '{title}, às {time}', '{title}, om {time}', '{title}, kl. {time}', '{title}, o {time}', '{title}, um {time}', '{title}, a les {time}', '{title}, à {time}', '{title}, alle {time}'],
  leave_trip: ['{n} min de camino', '{n} min on the way', '{n} min de caminho', '{n} min onderweg', '{n} min undervejs', '{n} min drogi', '{n} Min. Fahrt', '{n} min de camí', '{n} min de trajet', '{n} min di strada'],
  leave_traffic: ['{n} min con el tráfico de ahora', '{n} min in current traffic', '{n} min com o trânsito de agora', '{n} min met het verkeer van nu', '{n} min med trafikken lige nu', '{n} min przy obecnym ruchu', '{n} Min. bei aktuellem Verkehr', "{n} min amb el trànsit d'ara", '{n} min avec la circulation actuelle', '{n} min con il traffico di adesso'],
  watch_problem_screen: ['Pantalla sin conexión: {names}', 'Screen offline: {names}', 'Ecrã sem ligação: {names}', 'Scherm offline: {names}', 'Skærm offline: {names}', 'Ekran offline: {names}', 'Bildschirm offline: {names}', 'Pantalla sense connexió: {names}', 'Écran hors ligne : {names}', 'Schermo offline: {names}'],
  watch_problem_screenMany: ['Pantallas sin conexión: {names}', 'Screens offline: {names}', 'Ecrãs sem ligação: {names}', 'Schermen offline: {names}', 'Skærme offline: {names}', 'Ekrany offline: {names}', 'Bildschirme offline: {names}', 'Pantalles sense connexió: {names}', 'Écrans hors ligne : {names}', 'Schermi offline: {names}'],
  watch_recovered_screen: ['Pantalla conectada otra vez: {names}', 'Screen back online: {names}', 'Ecrã ligado de novo: {names}', 'Scherm weer online: {names}', 'Skærm online igen: {names}', 'Ekran znów online: {names}', 'Bildschirm wieder online: {names}', 'Pantalla connectada de nou: {names}', 'Écran de nouveau en ligne : {names}', 'Schermo di nuovo online: {names}'],
  watch_recovered_screenMany: ['Pantallas conectadas otra vez: {names}', 'Screens back online: {names}', 'Ecrãs ligados de novo: {names}', 'Schermen weer online: {names}', 'Skærme online igen: {names}', 'Ekrany znów online: {names}', 'Bildschirme wieder online: {names}', 'Pantalles connectades de nou: {names}', 'Écrans de nouveau en ligne : {names}', 'Schermi di nuovo online: {names}'],
  watch_problem_calendar: ['Calendario que no se actualiza: {names}', 'Calendar not updating: {names}', 'Calendário sem atualizar: {names}', 'Agenda wordt niet bijgewerkt: {names}', 'Kalender opdateres ikke: {names}', 'Kalendarz się nie odświeża: {names}', 'Kalender wird nicht aktualisiert: {names}', "Calendari que no s'actualitza: {names}", 'Calendrier qui ne se met plus à jour : {names}', 'Calendario che non si aggiorna: {names}'],
  watch_problem_calendarMany: ['Calendarios que no se actualizan: {names}', 'Calendars not updating: {names}', 'Calendários sem atualizar: {names}', "Agenda's worden niet bijgewerkt: {names}", 'Kalendere opdateres ikke: {names}', 'Kalendarze się nie odświeżają: {names}', 'Kalender werden nicht aktualisiert: {names}', "Calendaris que no s'actualitzen: {names}", 'Calendriers qui ne se mettent plus à jour : {names}', 'Calendari che non si aggiornano: {names}'],
  watch_recovered_calendar: ['Calendario al día otra vez: {names}', 'Calendar updating again: {names}', 'Calendário a atualizar de novo: {names}', 'Agenda wordt weer bijgewerkt: {names}', 'Kalender opdateres igen: {names}', 'Kalendarz znów się odświeża: {names}', 'Kalender wird wieder aktualisiert: {names}', 'Calendari al dia de nou: {names}', 'Calendrier de nouveau à jour : {names}', 'Calendario di nuovo aggiornato: {names}'],
  watch_recovered_calendarMany: ['Calendarios al día otra vez: {names}', 'Calendars updating again: {names}', 'Calendários a atualizar de novo: {names}', "Agenda's worden weer bijgewerkt: {names}", 'Kalendere opdateres igen: {names}', 'Kalendarze znów się odświeżają: {names}', 'Kalender werden wieder aktualisiert: {names}', 'Calendaris al dia de nou: {names}', 'Calendriers de nouveau à jour : {names}', 'Calendari di nuovo aggiornati: {names}'],
  watch_since: ['Desde: {time}', 'Since {time}', 'Desde: {time}', 'Sinds {time}', 'Siden {time}', 'Od {time}', 'Seit {time}', 'Des de: {time}', 'Depuis : {time}', 'Da: {time}'],
  test: ['Mensaje de prueba', 'Test message', 'Mensagem de teste', 'Testbericht', 'Testbesked', 'Wiadomość testowa', 'Testnachricht', 'Missatge de prova', 'Message d’essai', 'Messaggio di prova'],
  test_body: ['Los avisos de Marco llegan aquí.', "Marco's messages arrive here.", 'Os avisos do Marco chegam aqui.', 'De meldingen van Marco komen hier aan.', 'Marcos beskeder kommer frem her.', 'Tu docierają wiadomości od Marco.', 'Die Meldungen von Marco kommen hier an.', 'Els avisos de Marco arriben aquí.', 'Les messages de Marco arrivent ici.', 'I messaggi di Marco arrivano qui.'],
};
export const NOTICE_KEYS = Object.freeze(Object.keys(NOTICES));

/** A notice's words in `l`, with its {holes} filled and a capital first letter. */
export function noticeText(key, l, vars = {}) {
  const s = (NOTICES[key]?.[LANGS.indexOf(lang(l))] ?? key).replace(/\{(\w+)\}/g, (m, k) => (vars[k] ?? m));
  return key.startsWith('level_') || key.startsWith('type_') ? s : s.charAt(0).toUpperCase() + s.slice(1);
}

/** First supported language of an Accept-Language header (default en). */
export function langFromHeader(header) {
  for (const part of String(header || '').split(',')) {
    const base = part.trim().slice(0, 2).toLowerCase();
    if (LANGS.includes(base)) return base;
  }
  return 'en';
}

/** Language of an admin request: explicit ?lang= / body.lang, else Accept-Language. */
export const requestLang = (req) => {
  const explicit = req?.query?.lang ?? req?.body?.lang;
  return LANGS.includes(explicit) ? explicit : langFromHeader(req?.get?.('accept-language'));
};

// Import-preview summaries (server/core/backupsCore.js). Nouns: [one, many, grammatical gender ('f'|'m')]; Polish:
// [one, few (2-4, 22-24…), many].
const NOUNS = {
  screen: { es: ['pantalla', 'pantallas', 'f'], en: ['screen', 'screens'], pt: ['ecrã', 'ecrãs', 'm'], nl: ['scherm', 'schermen'], da: ['skærm', 'skærme'], pl: ['ekran', 'ekrany', 'ekranów'], de: ['Bildschirm', 'Bildschirme'], ca: ['pantalla', 'pantalles', 'f'], fr: ['écran', 'écrans', 'm'], it: ['schermo', 'schermi', 'm'] },
  source: { es: ['fuente', 'fuentes', 'f'], en: ['source', 'sources'], pt: ['fonte', 'fontes', 'f'], nl: ['bron', 'bronnen'], da: ['kilde', 'kilder'], pl: ['źródło', 'źródła', 'źródeł'], de: ['Quelle', 'Quellen'], ca: ['font', 'fonts', 'f'], fr: ['source', 'sources', 'f'], it: ['fonte', 'fonti', 'f'] },
  feed: { es: ['feed', 'feeds', 'm'], en: ['feed', 'feeds'], pt: ['feed', 'feeds', 'm'], nl: ['feed', 'feeds'], da: ['feed', 'feeds'], pl: ['kanał', 'kanały', 'kanałów'], de: ['Feed', 'Feeds'], ca: ['feed', 'feeds', 'm'], fr: ['flux', 'flux', 'm'], it: ['feed', 'feed', 'm'] },
  item: { es: ['elemento', 'elementos', 'm'], en: ['item', 'items'], pt: ['elemento', 'elementos', 'm'], nl: ['item', 'items'], da: ['element', 'elementer'], pl: ['element', 'elementy', 'elementów'], de: ['Element', 'Elemente'], ca: ['element', 'elements', 'm'], fr: ['élément', 'éléments', 'm'], it: ['elemento', 'elementi', 'm'] },
  iconRule: { es: ['regla de iconos', 'reglas de iconos', 'f'], en: ['icon rule', 'icon rules'], pt: ['regra de ícones', 'regras de ícones', 'f'], nl: ['pictogramregel', 'pictogramregels'], da: ['ikonregel', 'ikonregler'], pl: ['reguła ikon', 'reguły ikon', 'reguł ikon'], de: ['Symbolregel', 'Symbolregeln'], ca: ["regla d'icones", "regles d'icones", 'f'], fr: ['règle d’icônes', 'règles d’icônes', 'f'], it: ['regola delle icone', 'regole delle icone', 'f'] },
  member: { es: ['miembro', 'miembros', 'm'], en: ['member', 'members'], pt: ['membro', 'membros', 'm'], nl: ['gezinslid', 'gezinsleden'], da: ['medlem', 'medlemmer'], pl: ['członek', 'członków', 'członków'], de: ['Mitglied', 'Mitglieder'], ca: ['membre', 'membres', 'm'], fr: ['membre', 'membres', 'm'], it: ['membro', 'membri', 'm'] },
  chore: { es: ['rutina', 'rutinas', 'f'], en: ['routine', 'routines'], pt: ['rotina', 'rotinas', 'f'], nl: ['routine', 'routines'], da: ['rutine', 'rutiner'], pl: ['rutyna', 'rutyny', 'rutyn'], de: ['Routine', 'Routinen'], ca: ['rutina', 'rutines', 'f'], fr: ['routine', 'routines', 'f'], it: ['routine', 'routine', 'f'] },
  reward: { es: ['premio', 'premios', 'm'], en: ['reward', 'rewards'], pt: ['prémio', 'prémios', 'm'], nl: ['beloning', 'beloningen'], da: ['belønning', 'belønninger'], pl: ['nagroda', 'nagrody', 'nagród'], de: ['Belohnung', 'Belohnungen'], ca: ['premi', 'premis', 'm'], fr: ['récompense', 'récompenses', 'f'], it: ['premio', 'premi', 'm'] },
};
const SUMMARY = {
  modified: { es: 'modificado', en: 'modified', pt: 'modificado', nl: 'gewijzigd', da: 'ændret', pl: 'zmienione', de: 'geändert', ca: 'modificat', fr: 'modifié', it: 'modificato' },
  unchanged: { es: 'sin cambios', en: 'unchanged', pt: 'sem alterações', nl: 'ongewijzigd', da: 'uændret', pl: 'bez zmian', de: 'unverändert', ca: 'sense canvis', fr: 'inchangé', it: 'invariato' },
  settingsModified: { es: 'ajustes modificados', en: 'settings modified', pt: 'definições modificadas', nl: 'instellingen gewijzigd', da: 'indstillinger ændret', pl: 'zmienione ustawienia', de: 'Einstellungen geändert', ca: 'configuració modificada', fr: 'réglages modifiés', it: 'impostazioni modificate' },
  familyState: { es: 'también se sustituyen las estrellas y el historial', en: 'stars and history are replaced too', pt: 'as estrelas e o histórico também são substituídos', nl: 'sterren en geschiedenis worden ook vervangen', da: 'stjerner og historik erstattes også', pl: 'gwiazdki i historia też zostaną zastąpione', de: 'Sterne und Verlauf werden ebenfalls ersetzt', ca: "també se substitueixen les estrelles i l'historial", fr: 'les étoiles et l’historique sont remplacés aussi', it: 'vengono sostituite anche le stelle e la cronologia' },
};

let plRules = null;
/** Polish count form: 0 one ("1 ekran"), 1 few ("3 ekrany", "22 ekrany"), 2 many ("5 ekranów", "12 ekranów"). */
const plForm = (n) => {
  plRules ??= new Intl.PluralRules('pl-PL');
  const c = plRules.select(n);
  return c === 'one' ? 0 : c === 'few' ? 1 : 2;
};

/** "3 pantallas" / "1 screen" / "5 ekranów" */
export function countNoun(n, noun, l) {
  const L = lang(l);
  if (L === 'pl') return `${n} ${NOUNS[noun].pl[plForm(n)]}`;
  const [one, many] = NOUNS[noun][L];
  // French: "0 écran", "1 écran", "2 écrans"
  return `${n} ${n === 1 || (L === 'fr' && n === 0) ? one : many}`;
}

/**
 * "1 modificada" / "2 modified" / "2 modificados" / "2 gewijzigd" / "2 ændret" / "2 geändert" / "2 modificades" / "zmienione: 2" (agrees
 * with the noun's gender in es/pt/ca/fr/it; Polish puts the count after a colon, so the word does not change with it).
 */
export function countChanged(n, noun, l) {
  const L = lang(l);
  if (L === 'en') return `${n} modified`;
  if (L === 'pl') return `zmienione: ${n}`;
  if (L === 'nl') return `${n} gewijzigd`;
  if (L === 'da') return `${n} ændret`;
  if (L === 'de') return `${n} geändert`;
  const f = NOUNS[noun][L][2] === 'f';
  // Catalan: "1 modificada", "2 modificades", "1 modificat", "2 modificats"
  if (L === 'ca') return `${n} ${f ? (n === 1 ? 'modificada' : 'modificades') : n === 1 ? 'modificat' : 'modificats'}`;
  if (L === 'fr') return `${n} modifié${f ? 'e' : ''}${n > 1 ? 's' : ''}`;
  if (L === 'it') return `${n} modificat${f ? (n === 1 ? 'a' : 'e') : n === 1 ? 'o' : 'i'}`;
  const g = f ? 'a' : 'o';
  return `${n} modificad${g}${n === 1 ? '' : 's'}`;
}

export const summaryWord = (key, l) => SUMMARY[key][lang(l)];
