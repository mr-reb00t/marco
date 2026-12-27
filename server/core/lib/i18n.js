// Server-side strings (weather descriptions, Airbnb titles, wind labels). Default language: en.
export const LANGS = ['es', 'en', 'pt', 'nl', 'da', 'pl', 'de', 'ca'];
export const lang = (l) => (LANGS.includes(l) ? l : 'en');

// WMO weather interpretation codes (Open-Meteo; 68 and 69 for the other providers' sleet).
const WMO = {
  0: ['Despejado', 'Clear sky', 'Céu limpo', 'Onbewolkt', 'Klart vejr', 'Bezchmurnie', 'Klar', 'Cel serè'],
  1: ['Mayormente despejado', 'Mainly clear', 'Céu pouco nublado', 'Licht bewolkt', 'Overvejende klart', 'Przeważnie bezchmurnie', 'Überwiegend klar', 'Majoritàriament serè'],
  2: ['Parcialmente nublado', 'Partly cloudy', 'Parcialmente nublado', 'Half bewolkt', 'Delvis skyet', 'Częściowe zachmurzenie', 'Teilweise bewölkt', 'Parcialment ennuvolat'],
  3: ['Nublado', 'Overcast', 'Encoberto', 'Zwaar bewolkt', 'Overskyet', 'Pochmurno', 'Bedeckt', 'Ennuvolat'],
  45: ['Niebla', 'Fog', 'Nevoeiro', 'Mist', 'Tåge', 'Mgła', 'Nebel', 'Boira'],
  48: ['Niebla con escarcha', 'Depositing rime fog', 'Nevoeiro com geada', 'Mist met rijp', 'Rimtåge', 'Mgła osadzająca szadź', 'Nebel mit Reif', 'Boira amb gebre'],
  51: ['Llovizna ligera', 'Light drizzle', 'Chuvisco fraco', 'Lichte motregen', 'Let støvregn', 'Lekka mżawka', 'Leichter Nieselregen', 'Plugim feble'],
  53: ['Llovizna', 'Drizzle', 'Chuvisco', 'Motregen', 'Støvregn', 'Mżawka', 'Nieselregen', 'Plugim'],
  55: ['Llovizna intensa', 'Dense drizzle', 'Chuvisco forte', 'Zware motregen', 'Kraftig støvregn', 'Gęsta mżawka', 'Starker Nieselregen', 'Plugim intens'],
  56: ['Llovizna helada', 'Freezing drizzle', 'Chuvisco gelado', 'Aanvriezende motregen', 'Frysende støvregn', 'Marznąca mżawka', 'Gefrierender Nieselregen', 'Plugim gelat'],
  57: ['Llovizna helada intensa', 'Dense freezing drizzle', 'Chuvisco gelado forte', 'Zware aanvriezende motregen', 'Kraftig frysende støvregn', 'Gęsta marznąca mżawka', 'Starker gefrierender Nieselregen', 'Plugim gelat intens'],
  61: ['Lluvia ligera', 'Light rain', 'Chuva fraca', 'Lichte regen', 'Let regn', 'Lekki deszcz', 'Leichter Regen', 'Pluja feble'],
  63: ['Lluvia', 'Rain', 'Chuva', 'Regen', 'Regn', 'Deszcz', 'Regen', 'Pluja'],
  65: ['Lluvia intensa', 'Heavy rain', 'Chuva forte', 'Zware regen', 'Kraftig regn', 'Ulewny deszcz', 'Starker Regen', 'Pluja intensa'],
  66: ['Lluvia helada', 'Freezing rain', 'Chuva gelada', 'IJzel', 'Frysende regn', 'Marznący deszcz', 'Gefrierender Regen', 'Pluja gelada'],
  67: ['Lluvia helada intensa', 'Heavy freezing rain', 'Chuva gelada forte', 'Zware ijzel', 'Kraftig frysende regn', 'Silny marznący deszcz', 'Starker gefrierender Regen', 'Pluja gelada intensa'],
  // 68, 69: rain and snow mixed (WMO 4677); MET Norway and Pirate Weather "sleet"
  68: ['Aguanieve', 'Sleet', 'Água-neve', 'Natte sneeuw', 'Slud', 'Deszcz ze śniegiem', 'Schneeregen', 'Aiguaneu'],
  69: ['Aguanieve intensa', 'Heavy sleet', 'Água-neve forte', 'Zware natte sneeuw', 'Kraftig slud', 'Silny deszcz ze śniegiem', 'Starker Schneeregen', 'Aiguaneu intensa'],
  71: ['Nevada ligera', 'Light snow', 'Neve fraca', 'Lichte sneeuw', 'Let sne', 'Lekki śnieg', 'Leichter Schneefall', 'Nevada feble'],
  73: ['Nevada', 'Snow', 'Neve', 'Sneeuw', 'Sne', 'Śnieg', 'Schneefall', 'Nevada'],
  75: ['Nevada intensa', 'Heavy snow', 'Neve forte', 'Zware sneeuw', 'Kraftig sne', 'Intensywny śnieg', 'Starker Schneefall', 'Nevada intensa'],
  77: ['Granizo fino', 'Snow grains', 'Grãos de neve', 'Motsneeuw', 'Kornsne', 'Ziarna śniegu', 'Schneegriesel', 'Neu granulada'],
  80: ['Chubascos ligeros', 'Light showers', 'Aguaceiros fracos', 'Lichte buien', 'Lette byger', 'Lekkie przelotne opady', 'Leichte Schauer', 'Ruixats febles'],
  81: ['Chubascos', 'Showers', 'Aguaceiros', 'Buien', 'Byger', 'Przelotne opady', 'Schauer', 'Ruixats'],
  82: ['Chubascos fuertes', 'Violent showers', 'Aguaceiros fortes', 'Zware buien', 'Kraftige byger', 'Silne przelotne opady', 'Heftige Schauer', 'Ruixats forts'],
  85: ['Chubascos de nieve', 'Snow showers', 'Aguaceiros de neve', 'Sneeuwbuien', 'Snebyger', 'Przelotne opady śniegu', 'Schneeschauer', 'Ruixats de neu'],
  86: ['Chubascos de nieve fuertes', 'Heavy snow showers', 'Aguaceiros de neve fortes', 'Zware sneeuwbuien', 'Kraftige snebyger', 'Silne przelotne opady śniegu', 'Starke Schneeschauer', 'Ruixats de neu forts'],
  95: ['Tormenta', 'Thunderstorm', 'Trovoada', 'Onweer', 'Tordenvejr', 'Burza', 'Gewitter', 'Tempesta'],
  96: ['Tormenta con granizo', 'Thunderstorm with hail', 'Trovoada com granizo', 'Onweer met hagel', 'Torden med hagl', 'Burza z gradem', 'Gewitter mit Hagel', 'Tempesta amb calamarsa'],
  99: ['Tormenta con granizo fuerte', 'Thunderstorm with heavy hail', 'Trovoada com granizo forte', 'Onweer met zware hagel', 'Torden med kraftigt hagl', 'Burza z silnym gradem', 'Gewitter mit starkem Hagel', 'Tempesta amb calamarsa forta'],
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
};

/** The eight compass names, N, NE ... NW, in a language (the Viento card names each hour's wind from them). */
export const windDirNames = (l) => DIRS[lang(l)].slice();

export function windDirLabel(deg, l) {
  if (deg == null || Number.isNaN(+deg)) return '';
  const i = Math.round((((+deg % 360) + 360) % 360) / 45) % 8;
  return DIRS[lang(l)][i];
}

const STRINGS = {
  reservation: { es: 'Reserva', en: 'Reservation', pt: 'Reserva', nl: 'Reservering', da: 'Reservation', pl: 'Rezerwacja', de: 'Reservierung', ca: 'Reserva' },
  busy: { es: 'Ocupado', en: 'Busy', pt: 'Ocupado', nl: 'Bezet', da: 'Optaget', pl: 'Zajęte', de: 'Belegt', ca: 'Ocupat' },
  blocked: { es: 'No disponible', en: 'Not available', pt: 'Indisponível', nl: 'Niet beschikbaar', da: 'Ikke ledig', pl: 'Niedostępne', de: 'Nicht verfügbar', ca: 'No disponible' },
  // the name of the household's original list where every list has one (server/lists.js)
  todoList: { es: 'Tareas', en: 'To-do', pt: 'Tarefas', nl: 'Taken', da: 'Opgaver', pl: 'Zadania', de: 'Aufgaben', ca: 'Tasques' },
  untitled: { es: '(Sin título)', en: '(No title)', pt: '(Sem título)', nl: '(Geen titel)', da: '(Uden titel)', pl: '(Bez tytułu)', de: '(Ohne Titel)', ca: '(Sense títol)' },
  // the e-ink image of a screen (server/eink/layout.js)
  einkToday: { es: 'Hoy', en: 'Today', pt: 'Hoje', nl: 'Vandaag', da: 'I dag', pl: 'Dziś', de: 'Heute', ca: 'Avui' },
  einkTomorrow: { es: 'Mañana', en: 'Tomorrow', pt: 'Amanhã', nl: 'Morgen', da: 'I morgen', pl: 'Jutro', de: 'Morgen', ca: 'Demà' },
  einkNoEvents: { es: 'Sin eventos', en: 'No events', pt: 'Sem eventos', nl: 'Geen afspraken', da: 'Ingen begivenheder', pl: 'Brak wydarzeń', de: 'Keine Termine', ca: 'Sense esdeveniments' },
  einkMore: { es: '+{n} más', en: '+{n} more', pt: '+{n} mais', nl: '+{n} meer', da: '+{n} mere', pl: '+{n} więcej', de: '+{n} weitere', ca: '+{n} més' },
  einkInDays: { es: 'en {n} días', en: 'in {n} days', pt: 'daqui a {n} dias', nl: 'over {n} dagen', da: 'om {n} dage', pl: 'za {n} dni', de: 'in {n} Tagen', ca: "d'aquí a {n} dies" },
  einkUntil: { es: 'hasta el {d}', en: 'until {d}', pt: 'até {d}', nl: 't/m {d}', da: 'til {d}', pl: 'do {d}', de: 'bis {d}', ca: 'fins al {d}' },
  // an event whose title is in letters the image does not have (Arabic, Chinese...)
  einkEvent: { es: 'Evento', en: 'Event', pt: 'Evento', nl: 'Afspraak', da: 'Begivenhed', pl: 'Wydarzenie', de: 'Termin', ca: 'Esdeveniment' },
  // the names of the MQTT entities in Home Assistant (core/mqttCore.js discovery)
  mqttOnline: { es: 'En línea', en: 'Online', pt: 'Online', nl: 'Online', da: 'Online', pl: 'Online', de: 'Online', ca: 'En línia' },
  mqttNight: { es: 'De noche', en: 'At night', pt: 'De noite', nl: 'Nachtstand', da: 'Nattilstand', pl: 'Noc', de: 'Nachts', ca: 'De nit' },
  mqttNightMode: { es: 'Modo noche', en: 'Night mode', pt: 'Modo noite', nl: 'Nachtmodus kiezen', da: 'Vælg nattilstand', pl: 'Tryb nocny', de: 'Nachtmodus', ca: 'Mode nit' },
  mqttPrivacy: { es: 'Modo privado', en: 'Private mode', pt: 'Modo privado', nl: 'Privémodus', da: 'Privat tilstand', pl: 'Tryb prywatny', de: 'Privatmodus', ca: 'Mode privat' },
  mqttScreen: { es: 'Pantalla', en: 'Screen', pt: 'Ecrã', nl: 'Scherm', da: 'Skærm', pl: 'Ekran', de: 'Bildschirm', ca: 'Pantalla' },
  mqttCarousel: { es: 'Carrusel', en: 'Carousel', pt: 'Carrossel', nl: 'Carrousel', da: 'Karrusel', pl: 'Karuzela', de: 'Karussell', ca: 'Carrusel' },
  mqttBrightness: { es: 'Brillo', en: 'Brightness', pt: 'Brilho', nl: 'Helderheid', da: 'Lysstyrke', pl: 'Jasność', de: 'Helligkeit', ca: 'Brillantor' },
  mqttNextEvent: { es: 'Próximo evento', en: 'Next event', pt: 'Próximo evento', nl: 'Volgende afspraak', da: 'Næste begivenhed', pl: 'Następne wydarzenie', de: 'Nächster Termin', ca: 'Pròxim esdeveniment' },
  mqttShow: { es: 'Ir a pantalla', en: 'Go to screen', pt: 'Ir para o ecrã', nl: 'Ga naar scherm', da: 'Gå til skærm', pl: 'Przejdź do ekranu', de: 'Zu Bildschirm wechseln', ca: 'Ves a la pantalla' },
  mqttReload: { es: 'Recargar', en: 'Reload', pt: 'Recarregar', nl: 'Opnieuw laden', da: 'Genindlæs', pl: 'Odśwież', de: 'Neu laden', ca: 'Recarrega' },
  mqttIdentify: { es: 'Identificar', en: 'Identify', pt: 'Identificar', nl: 'Identificeren', da: 'Identificer', pl: 'Zidentyfikuj', de: 'Identifizieren', ca: 'Identifica' },
  mqttAnnounce: { es: 'Aviso', en: 'Alert', pt: 'Aviso', nl: 'Melding', da: 'Besked', pl: 'Powiadomienie', de: 'Hinweis', ca: 'Avís' },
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
  },
};

export function t(key, l) {
  return STRINGS[key]?.[lang(l)] ?? key;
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
  screen: { es: ['pantalla', 'pantallas', 'f'], en: ['screen', 'screens'], pt: ['ecrã', 'ecrãs', 'm'], nl: ['scherm', 'schermen'], da: ['skærm', 'skærme'], pl: ['ekran', 'ekrany', 'ekranów'], de: ['Bildschirm', 'Bildschirme'], ca: ['pantalla', 'pantalles', 'f'] },
  source: { es: ['fuente', 'fuentes', 'f'], en: ['source', 'sources'], pt: ['fonte', 'fontes', 'f'], nl: ['bron', 'bronnen'], da: ['kilde', 'kilder'], pl: ['źródło', 'źródła', 'źródeł'], de: ['Quelle', 'Quellen'], ca: ['font', 'fonts', 'f'] },
  feed: { es: ['feed', 'feeds', 'm'], en: ['feed', 'feeds'], pt: ['feed', 'feeds', 'm'], nl: ['feed', 'feeds'], da: ['feed', 'feeds'], pl: ['kanał', 'kanały', 'kanałów'], de: ['Feed', 'Feeds'], ca: ['feed', 'feeds', 'm'] },
  item: { es: ['elemento', 'elementos', 'm'], en: ['item', 'items'], pt: ['elemento', 'elementos', 'm'], nl: ['item', 'items'], da: ['element', 'elementer'], pl: ['element', 'elementy', 'elementów'], de: ['Element', 'Elemente'], ca: ['element', 'elements', 'm'] },
  iconRule: { es: ['regla de iconos', 'reglas de iconos', 'f'], en: ['icon rule', 'icon rules'], pt: ['regra de ícones', 'regras de ícones', 'f'], nl: ['pictogramregel', 'pictogramregels'], da: ['ikonregel', 'ikonregler'], pl: ['reguła ikon', 'reguły ikon', 'reguł ikon'], de: ['Symbolregel', 'Symbolregeln'], ca: ["regla d'icones", "regles d'icones", 'f'] },
  member: { es: ['miembro', 'miembros', 'm'], en: ['member', 'members'], pt: ['membro', 'membros', 'm'], nl: ['gezinslid', 'gezinsleden'], da: ['medlem', 'medlemmer'], pl: ['członek', 'członków', 'członków'], de: ['Mitglied', 'Mitglieder'], ca: ['membre', 'membres', 'm'] },
  chore: { es: ['rutina', 'rutinas', 'f'], en: ['routine', 'routines'], pt: ['rotina', 'rotinas', 'f'], nl: ['routine', 'routines'], da: ['rutine', 'rutiner'], pl: ['rutyna', 'rutyny', 'rutyn'], de: ['Routine', 'Routinen'], ca: ['rutina', 'rutines', 'f'] },
  reward: { es: ['premio', 'premios', 'm'], en: ['reward', 'rewards'], pt: ['prémio', 'prémios', 'm'], nl: ['beloning', 'beloningen'], da: ['belønning', 'belønninger'], pl: ['nagroda', 'nagrody', 'nagród'], de: ['Belohnung', 'Belohnungen'], ca: ['premi', 'premis', 'm'] },
};
const SUMMARY = {
  modified: { es: 'modificado', en: 'modified', pt: 'modificado', nl: 'gewijzigd', da: 'ændret', pl: 'zmienione', de: 'geändert', ca: 'modificat' },
  unchanged: { es: 'sin cambios', en: 'unchanged', pt: 'sem alterações', nl: 'ongewijzigd', da: 'uændret', pl: 'bez zmian', de: 'unverändert', ca: 'sense canvis' },
  settingsModified: { es: 'ajustes modificados', en: 'settings modified', pt: 'definições modificadas', nl: 'instellingen gewijzigd', da: 'indstillinger ændret', pl: 'zmienione ustawienia', de: 'Einstellungen geändert', ca: 'configuració modificada' },
  familyState: { es: 'también se sustituyen las estrellas y el historial', en: 'stars and history are replaced too', pt: 'as estrelas e o histórico também são substituídos', nl: 'sterren en geschiedenis worden ook vervangen', da: 'stjerner og historik erstattes også', pl: 'gwiazdki i historia też zostaną zastąpione', de: 'Sterne und Verlauf werden ebenfalls ersetzt', ca: "també se substitueixen les estrelles i l'historial" },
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
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * "1 modificada" / "2 modified" / "2 modificados" / "2 gewijzigd" / "2 ændret" / "2 geändert" / "2 modificades" / "zmienione: 2" (agrees
 * with the noun's gender in es/pt/ca; Polish puts the count after a colon, so the word does not change with it).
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
  const g = f ? 'a' : 'o';
  return `${n} modificad${g}${n === 1 ? '' : 's'}`;
}

export const summaryWord = (key, l) => SUMMARY[key][lang(l)];
