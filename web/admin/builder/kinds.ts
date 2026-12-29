// What the builder's palette shows for each kind: its Spanish name (a t() key), a one-line help, an icon, search
// words and whether this server can use it yet. Sizes, options and editions come from server/core/canvasCore.js.
import type { CanvasCategory, CanvasKind, FeatureName } from '../../shared/types';
import { CANVAS_KINDS, isRotatorGroup } from '../../../server/core/canvasCore.js';
import type { IconName } from '../components/icons';

/** Palette groups, in order: the registry's categories plus the owner's saved widgets ("Mis widgets"). */
export type PaletteGroup = CanvasCategory | 'mine';
export const GROUPS: { id: PaletteGroup; name: string; icon: IconName }[] = [
  { id: 'time', name: 'Reloj y fecha', icon: 'clock' },
  { id: 'calendar', name: 'Calendario', icon: 'calendar' },
  { id: 'weather', name: 'Tiempo', icon: 'cloud' },
  { id: 'home', name: 'Casa (Home Assistant)', icon: 'home' },
  { id: 'content', name: 'Contenido', icon: 'news' },
  { id: 'nav', name: 'Navegación', icon: 'monitor' },
  { id: 'family', name: 'Familia y hogar', icon: 'users' },
  { id: 'data', name: 'Datos', icon: 'trend' },
  { id: 'mine', name: 'Mis widgets', icon: 'widget' },
  { id: 'adv', name: 'Avanzado', icon: 'code' },
];

export interface KindMeta {
  name: string;
  help: string;
  icon: IconName;
  /** extra search words (Spanish keys are translated too) */
  words?: string;
  /** search tags in every admin language at once (es, en, pt, nl, da, pl, de, ca, fr, it), on top of the group's GROUP_TAGS */
  tags?: string;
  /** not drawn by this version yet: shown locked */
  soon?: boolean;
  /** palette group when it is not the registry's category */
  group?: PaletteGroup;
}

export const KIND_META: Partial<Record<CanvasKind, KindMeta>> = {
  'clock.digital': { name: 'Reloj digital', help: 'La hora en grande, con la fecha si quieres.', icon: 'clock', tags: 'digital números numbers cijfers tal cyfrowy cyfry digital ziffern zahlen digital xifres nombres numérique chiffres digitale numeri cifre' },
  'clock.analog': { name: 'Reloj analógico', help: 'Un reloj de agujas, con varias esferas.', icon: 'clock', tags: 'agujas esfera analog hands face ponteiros wijzers visere wskazówki tarcza analogowy zeiger zifferblatt analog agulles esfera analògic aiguilles cadran analogique lancette quadrante analogico' },
  'clock.flip': { name: 'Reloj de paletas', help: 'Las cifras giran como en un reloj antiguo de estación.', icon: 'clock', tags: 'flip paletas retro estación station klapki retro dworzec klappzahlen fallblatt bahnhof retro paletes estació retro palettes rétro gare palette retrò stazione' },
  'clock.world': { name: 'Relojes del mundo', help: 'La hora de hasta cuatro ciudades.', icon: 'globe', tags: 'mundo ciudades zonas horarias world cities time zones cidades fusos wereld steden tijdzones verden byer tidszoner świat miasta strefy czasowe weltuhr städte zeitzonen món ciutats fusos horaris monde villes fuseaux horaires mondo città fusi orari' },
  date: { name: 'Fecha', help: 'El día de hoy, con la semana y la salida y puesta del sol.', icon: 'calendar', tags: 'fecha día hoy semana date day today week data dia hoje datum dag vandaag dato i dag sol sun data dzień dziś tydzień słońce datum tag heute woche sonne data dia avui setmana sol date jour aujourd\'hui semaine soleil data giorno oggi settimana sole' },
  'calendar.month': { name: 'Mes', help: 'El calendario del mes, o de las semanas que elijas.', icon: 'calendar', tags: 'mes month mês maand måned miesiąc monat mes mois mese' },
  'calendar.week': { name: 'Semana', help: 'Siete días en columnas, desde hoy o desde el lunes.', icon: 'calendar', tags: 'semana week uge tydzień woche setmana semaine settimana' },
  'calendar.agenda': { name: 'Agenda', help: 'Los próximos eventos agrupados por día.', icon: 'list', tags: 'lista próximos list upcoming lijst liste lista nadchodzące liste demnächst termine llista propers liste prochains elenco prossimi' },
  'calendar.today': { name: 'Hoy hora a hora', help: 'El día de hoy con una línea que marca la hora.', icon: 'clock', tags: 'hoy horas today hours hoje vandaag uren i dag timer dziś godziny heute stunden avui hores aujourd\'hui heures oggi ore' },
  'calendar.next': { name: 'Próximo evento', help: 'Lo siguiente que toca, y cuánto falta.', icon: 'bell', tags: 'siguiente próximo next upcoming volgende næste następne najbliższe nächster termin als nächstes següent proper esdeveniment suivant prochain événement successivo prossimo evento' },
  'calendar.people': { name: 'Por persona', help: 'Una columna por persona de la familia.', icon: 'users', tags: 'personas familia columnas people family columns pessoas personen mensen personer osoby rodzina kolumny personen familie spalten persones família columnes personnes famille colonnes persone famiglia colonne' },
  timers: { name: 'Temporizadores', help: 'Los temporizadores de cocina de casa, con botones para poner uno si la pantalla es táctil. Suena al acabar.', icon: 'hourglass', words: 'cocina minutos alarma', tags: 'temporizador cocina horno minutos alarma timer kitchen oven minutes alarm temporizador cozinha forno wekker kookwekker keuken timer køkken minutur minutnik kuchnia piekarnik timer küche kurzzeitwecker eieruhr temporitzador cuina forn minuteur cuisine four timer cucina forno contaminuti' },
  countdowns: { name: 'Cuentas atrás', help: 'Los días que faltan para lo que esperáis.', icon: 'hourglass', tags: 'cuenta atrás días faltan countdown days contagem decrescente aftellen nedtælling odliczanie dni countdown tage compte enrere dies falten compte à rebours jours conto alla rovescia giorni' },
  'weather.now': { name: 'Tiempo ahora', help: 'La temperatura y el cielo de este momento.', icon: 'sun', tags: 'ahora actual now current agora nu teraz bieżąca jetzt aktuell ara actual maintenant actuel adesso attuale' },
  'weather.hourly': { name: 'Próximas horas', help: 'El tiempo de las próximas horas.', icon: 'cloud', tags: 'horas por hora hourly hours uur per uur time for time godziny godzinowa stündlich stunden hores per hores heures prochaines prévisions ore prossime previsioni' },
  'weather.forecast': { name: 'Próximos días', help: 'La previsión de los próximos días.', icon: 'cloud', tags: 'días semana previsión forecast days previsão dagen dage dni prognoza tage vorhersage dies previsió jours semaine prévisions giorni settimana previsioni' },
  'weather.wind': { name: 'Viento', help: 'El viento de ahora y hora a hora: fuerza, rachas y de dónde viene.', icon: 'cloud', tags: 'viento rachas ráfagas windy wind gusts vento rajadas wind windstoten vind vindstød wiatr porywy böen vent ràfegues vent rafales boussole vento raffiche bussola' },
  moon: { name: 'Luna', help: 'La fase de la luna de hoy y cuándo es la próxima llena y la próxima nueva.', icon: 'moon', tags: 'luna fase llena nueva moon phase full new lua fase maan maanstand måne månefase księżyc pełnia faza mond mondphase vollmond lluna fase plena lune phase pleine lune luna fase luna piena' },
  'weather.cities': { name: 'Tiempo en varias ciudades', help: 'El tiempo de ahora en dos a ocho lugares.', icon: 'globe', tags: 'ciudades lugares varias mundo cities places world cidades lugares steden plaatsen byer steder miasta miejsca świat städte orte welt ciutats llocs món villes plusieurs endroits città diversi luoghi' },
  'weather.alerts': { name: 'Avisos del tiempo', help: 'Los avisos oficiales de tu zona, con su color, hasta cuándo duran y el texto del servicio meteorológico.', icon: 'alert', words: 'aemet ipma meteoalarm nws', tags: 'avisos alerta temporal amarillo naranja rojo weather warnings alerts severe storm avisos alertas weerwaarschuwing code vejrvarsel ostrzeżenia pogodowe burza wetterwarnung unwetter avisos temps alerta aemet ipma meteoalarm nws dwd alertes vigilance météo allerta avvisi meteo' },
  'weather.air': { name: 'Aire y polen', help: 'La calidad del aire de ahora y el polen de hoy: gramíneas, olivo, abedul, aliso, artemisa y ambrosía.', icon: 'cloud', words: 'alergia contaminación aqi', tags: 'aire polen alergia contaminación calidad air quality pollen allergy pollution aqi ar pólen alergia poluição lucht luchtkwaliteit stuifmeel allergie luft luftkvalitet allergi powietrze pyłki alergia smog luft luftqualität allergie aire pol·len al·lèrgia qualité de l\'air pollen pollution qualità dell\'aria polline inquinamento' },
  message: { name: 'Mensaje', help: 'El mensaje de esta pantalla.', icon: 'message', tags: 'mensaje texto nota message text note mensagem bericht tekst besked komunikat tekst notatka nachricht text notiz missatge text nota message texte messaggio testo' },
  wifi: { name: 'Wifi de invitados', help: 'El nombre de la red y un código QR para que las visitas se conecten con la cámara del móvil.', icon: 'wifi', words: 'qr contraseña red visitas', tags: 'wifi wi-fi wlan qr invitados visitas red contraseña guest guests network password convidados rede palavra-passe gasten netwerk wachtwoord gæster netværk adgangskode goście sieć hasło gäste netzwerk passwort convidats xarxa contrasenya wifi invités mot de passe ospiti password rete' },
  note: { name: 'Nota', help: 'Un texto que escribes aquí. En una pantalla táctil también se puede dibujar encima con el dedo.', icon: 'edit', words: 'dibujo pizarra texto dedo', tags: 'nota dibujo dibujar pizarra texto escribir note drawing draw whiteboard text write desenho quadro escrever notitie tekening tekenen schrijven tegning tegne tavle skrive notatka rysunek tablica pisać notiz zeichnung zeichnen tafel schreiben dibuix pissarra escriure note mot dessin nota appunto disegno' },
  todo: { name: 'Lista de tareas', help: 'Las tareas de la lista de esta pantalla.', icon: 'checklist', tags: 'tareas pendientes lista compra todo tasks list shopping tarefas taken lijst opgaver liste zadania lista zakupy aufgaben liste einkaufsliste tasques llista compra pendents tâches liste courses à faire attività lista spesa da fare' },
  news: { name: 'Noticias', help: 'Los titulares de tus fuentes de noticias.', icon: 'news', tags: 'noticias titulares rss news headlines notícias nieuws nyheder wiadomości nagłówki nachrichten schlagzeilen notícies titulars actualités journal titres notizie giornale titoli' },
  photo: { name: 'Fotos', help: 'Un pase de fotos dentro de una tarjeta.', icon: 'photos', tags: 'fotos imágenes galería photos pictures gallery imagens foto’s billeder zdjęcia obrazy galeria fotos bilder galerie fotos imatges galeria photo image cadre foto immagine cornice' },
  video: { name: 'Vídeo', help: 'Tus vídeos uno tras otro dentro de una tarjeta, con sonido o sin él.', icon: 'play', tags: 'vídeo video vídeos videos película clip film filme filmy wideo sonido sound som geluid lyd dźwięk ton vídeos pel·lícula clip so vidéo film video filmato' },
  value: { name: 'Valor', help: 'Un número o un texto que envías desde Home Assistant u otro programa.', icon: 'activity', words: 'webhook api clave sensor', tags: 'valor webhook api número sensor value number waarde værdi home assistant ha hass domótica smart home wartość liczba czujnik wert zahl sensor smarthome valor nombre sensor domòtica valeur nombre donnée valore numero dato' },
  nowplaying: { name: 'Sonando ahora', help: 'Lo que suena en una cuenta de Spotify: la canción, el artista y la portada. Si no suena nada, no se ve.', icon: 'music', words: 'spotify música canción', tags: 'spotify música music canción song canção nummer sang podcast sonando playing a tocar speelt afspilles muzyka piosenka utwór teraz gra odtwarzane musik lied läuft gerade música cançó sonant ara musique lecture en cours morceau musica in ascolto brano' },
  rotator: { name: 'Rotativa', help: 'Varias tarjetas en un mismo hueco, una tras otra cada pocos segundos. En una pantalla táctil también se pasan con el dedo.', icon: 'repeat', words: 'carrusel rotar alternar', tags: 'rotativa carrusel rotar alternar deslizar carousel rotate rotating cycle slideshow swipe carrossel rotativo roterend wisselend karrusel skiftende rotująca karuzela zmiana wechselkarte karussell wechselnd rotativa carrusel alternar rotation plusieurs cartes rotazione più schede' },
  spacer: { name: 'Espacio', help: 'Un hueco vacío, por ejemplo para dejar ver la foto.', icon: 'layout', group: 'adv', tags: 'espacio hueco vacío space gap empty espaço ruimte plads odstęp przerwa puste abstand lücke leer espai buit espace vide spazio vuoto' },
  'family.members': { name: 'Familia', help: 'Las caras de la familia, con sus estrellas y lo que llevan hecho hoy.', icon: 'users', tags: 'familia miembros caras family members faces membros gezinsleden familiemedlemmer rodzina członkowie twarze familie mitglieder gesichter família membres cares famille membres famiglia membri' },
  'family.routines': { name: 'Rutinas', help: 'Las rutinas de hoy de una persona o de todos. Se pueden marcar tocando la pantalla si lo permites en Familia.', icon: 'checklist', tags: 'rutinas mañana noche routines morning evening rotinas rutiner rutyny rano wieczór routinen morgen abend rutines matí vespre routines habitudes enfants routine abitudini bambini' },
  'family.shifts': { name: 'Turnos', help: 'Quién trabaja cada día y con qué turno, o quién está en casa esta noche. Se rellenan en Familia.', icon: 'clock', words: 'trabajo turno noche', tags: 'turnos trabajo guardias mañana tarde noche shifts work rota roster night turnos trabalho escala diensten werk rooster nacht vagter arbejde nat zmiany praca grafik noc schichten arbeit dienstplan nacht torns feina nit horaires de travail postes roulement garde turni lavoro' },
  'family.timetable': { name: 'Horario del cole', help: 'Las clases de hoy o de la semana, y qué hay que llevar mañana. Se rellena en Familia.', icon: 'calendar', words: 'colegio clases mochila asignaturas', tags: 'horario cole colegio escuela clases asignaturas mochila timetable school lessons classes subjects bag horário escola aulas mochila rooster school lessen tas skema skole timer taske plan lekcji szkoła lekcje plecak stundenplan schule fächer ranzen horari escola classes motxilla emploi du temps école cours orario scolastico scuola lezioni' },
  bins: { name: 'Basura y reciclaje', help: 'Qué contenedor toca sacar y cuándo son los siguientes. Se rellena en Familia, Basura.', icon: 'trash', words: 'contenedores cubos reciclar', tags: 'basura reciclaje contenedores cubos orgánico papel vidrio bins rubbish trash garbage recycling waste collection lixo reciclagem contentores afval vuilnis bakken recycling affald skrald genbrug śmieci odpady recykling pojemniki müll abfall tonne recycling brossa reciclatge contenidors poubelles déchets recyclage tri rifiuti spazzatura riciclo differenziata' },
  'family.points': { name: 'Estrellas', help: 'Quién lleva más estrellas.', icon: 'star', tags: 'estrellas puntos ranking stars points estrelas pontos sterren punten stjerner point gwiazdki punkty ranking sterne punkte rangliste estrelles punts rànquing étoiles points stelle punti' },
  'family.money': { name: 'Paga', help: 'El dinero de cada niño y su próxima paga.', icon: 'coins', words: 'dinero saldo semanada', tags: 'paga dinero saldo ahorros semanada pocket money allowance balance savings mesada semanada dinheiro saldo zakgeld geld saldo lommepenge penge saldo kieszonkowe pieniądze saldo taschengeld geld guthaben paga diners saldo setmanada argent de poche solde économies paghetta soldi saldo' },
  'family.rewards': { name: 'Premios', help: 'El próximo premio de cada uno, o todos los premios, y cuánto le falta a cada uno.', icon: 'target', tags: 'premios recompensas rewards prizes prémios beloningen belønninger nagrody belohnungen preise premis recompenses récompenses cadeaux premi ricompense' },
  'family.chores': { name: 'Tareas de hoy', help: 'Todo lo que queda por hacer hoy, con la cara de quién lo hace.', icon: 'check', tags: 'tareas casa chores tasks tarefas klusjes taken pligter opgaver obowiązki zadania aufgaben hausarbeit haushalt tasques casa feines tâches ménage aujourd\'hui faccende compiti oggi' },
  'family.grabs': { name: 'Para quien quiera', help: 'Las tareas de hoy que puede hacer cualquiera: quien la hace primero se lleva las estrellas.', icon: 'check', tags: 'para quien quiera tareas up for grabs chores anyone qualquer iedereen hvem som helst ktokolwiek jeder per a qui vulgui tasques qualsevol pour qui veut tâches libres per chi vuole faccende libere' },
  'meals.today': { name: 'Menú de hoy', help: 'El desayuno, la comida y la cena de hoy.', icon: 'utensils', tags: 'menú comida cena desayuno meals food lunch dinner refeições ementa maaltijden eten måltider mad posiłki jedzenie obiad kolacja śniadanie essen mahlzeiten frühstück mittagessen abendessen menú àpats esmorzar dinar sopar repas menu aujourd\'hui dîner pasti menu oggi cena' },
  'meals.week': { name: 'Semana de comidas', help: 'Los menús de la semana, con hoy resaltado.', icon: 'utensils', tags: 'menú semana comidas meals week food ementa maaltijden madplan posiłki tydzień jadłospis essensplan essenswoche woche mahlzeiten menú setmana àpats repas menu semaine pasti menu settimana' },
  birthdays: { name: 'Cumpleaños próximos', help: 'Los cumpleaños del próximo mes, del calendario Cumpleaños.', icon: 'cake', tags: 'cumpleaños birthdays aniversários verjaardagen fødselsdage urodziny geburtstage aniversaris anniversaires gâteau compleanni torta' },
  highlights: { name: 'Lo destacado de hoy', help: 'El próximo evento, lo que pasa ahora, entradas y salidas y los cumpleaños de hoy.', icon: 'sparkles', tags: 'destacado resumen highlights summary destaques hoogtepunten højdepunkter najważniejsze podsumowanie highlights zusammenfassung überblick destacat resum à retenir résumé aujourd\'hui in evidenza riassunto oggi' },
  announcement: { name: 'Aviso en pantalla', help: 'El aviso que esté en pantalla. Si no hay ninguno, la tarjeta no se ve.', icon: 'megaphone', tags: 'aviso anuncio announcement notice melding meddelelse ogłoszenie komunikat meldung ankündigung avís anunci annonce avis message annuncio avviso' },
  'ha.tile': { name: 'Entidad', help: 'Cualquier cosa de Home Assistant, con su estado y, si quieres, sus controles debajo.', icon: 'home', words: 'válvula aspirador robot selector número actualización', tags: 'entidad dispositivo entity device entidade entiteit apparaat enhed encja urządzenie entität gerät entitat dispositiu entité appareil tuile entità dispositivo riquadro' },
  'ha.light': { name: 'Luz', help: 'Encender, apagar y regular una luz.', icon: 'zap', tags: 'luz luces lámpara light lights lamp luzes lampen lys lampe światło lampa oświetlenie licht lampe leuchte llum llums làmpada lumière lampe luce lampada' },
  'ha.switch': { name: 'Interruptor', help: 'Un enchufe, un interruptor o un ventilador.', icon: 'zap', tags: 'interruptor enchufe ventilador switch plug fan tomada ventoinha schakelaar stekker ventilator kontakt stik przełącznik gniazdko wentylator schalter steckdose ventilator interruptor endoll ventilador interrupteur prise interruttore presa' },
  'ha.climate': { name: 'Clima', help: 'La calefacción o el aire, con su temperatura.', icon: 'sun', tags: 'clima calefacción aire acondicionado termostato climate heating air conditioning thermostat aquecimento ar condicionado klimaat verwarming airco thermostaat klima varme aircondition termostat klimat ogrzewanie klimatyzacja termostat heizung klimaanlage thermostat clima calefacció aire condicionat termòstat climat chauffage thermostat climatisation clima riscaldamento termostato condizionatore' },
  'ha.cover': { name: 'Persiana', help: 'Subir, parar y bajar una persiana.', icon: 'layout', tags: 'persiana estor cortina toldo cover blind shutter curtain estore rolluik gordijn rullegardin persienne roleta żaluzja zasłona markiza rollladen jalousie vorhang markise persiana estor cortina tendal volet store rideau tapparella tenda serranda' },
  'ha.sensor': { name: 'Sensor', help: 'Un valor en grande: temperatura, humedad, consumo.', icon: 'activity', tags: 'sensor temperatura humedad consumo temperature humidity humidade vochtigheid fugtighed czujnik temperatura wilgotność zużycie temperatur luftfeuchtigkeit verbrauch sensor temperatura humitat consum capteur température humidité consommation sensore temperatura umidità consumo' },
  'ha.room': { name: 'Habitación', help: 'Varias cosas de una habitación en una tarjeta.', icon: 'home', tags: 'habitación sala room quarto kamer rum værelse pomieszczenie pokój raum zimmer habitació sala pièce chambre stanza camera' },
  'ha.chart': { name: 'Gráfica', help: 'Cómo ha cambiado un sensor en las últimas horas.', icon: 'activity', tags: 'gráfica historial chart graph history gráfico histórico grafiek geschiedenis graf historik wykres historia diagramm verlauf gràfica historial graphique historique courbe grafico storico' },
  'ha.camera': { name: 'Cámara', help: 'La imagen de una cámara, renovada cada pocos segundos.', icon: 'eye', tags: 'cámara vídeo timbre camera video doorbell câmara campainha deurbel kamera dørklokke kamera wideo dzwonek kamera video türklingel càmera vídeo timbre caméra vidéo sonnette telecamera video campanello' },
  'ha.media': { name: 'Multimedia', help: 'Lo que suena en un altavoz o una tele.', icon: 'play', tags: 'multimedia música altavoz tele media music speaker tv coluna muziek musik højttaler multimedia muzyka głośnik telewizor musik lautsprecher fernseher multimèdia música altaveu tele multimédia musique enceinte télé musica cassa televisore' },
  'ha.scene': { name: 'Escenas', help: 'Botones para lanzar escenas o scripts.', icon: 'sparkles', tags: 'escenas scripts botones scenes buttons cenas botões scènes knoppen scener knapper sceny skrypty przyciski szenen skripte tasten escenes scripts botons scènes scripts boutons scene script pulsanti' },
  'ha.gauge': { name: 'Indicador', help: 'Un valor sobre una barra de mínimo a máximo, con colores según lo alto que esté.', icon: 'target', words: 'gauge barra nivel porcentaje', tags: 'indicador gauge barra nivel porcentaje medidor meter niveau måler wskaźnik pasek poziom procent anzeige messer füllstand prozent indicador barra nivell percentatge jauge niveau pourcentage indicatore livello percentuale' },
  'ha.statistic': { name: 'Estadística', help: 'Lo gastado hoy, esta semana o este mes, o la media, el mínimo o el máximo de un sensor.', icon: 'activity', words: 'energía consumo media estadística', tags: 'estadística energía consumo media statistic energy usage average estatística energia statistiek energie statistik energi statystyka energia zużycie średnia statistik energie verbrauch durchschnitt estadística energia consum mitjana statistique énergie consommation moyenne statistica energia consumo media' },
  market: { name: 'Cripto', help: 'El precio de hasta seis criptomonedas, con lo que han subido o bajado y su curva de 1, 7 o 30 días.', icon: 'coins', words: 'bitcoin ethereum cripto mercado precio coingecko', tags: 'cripto bitcoin crypto mercado market kripto kryptowaluty rynek krypto markt cripto mercat crypto marché cripto mercato' },
  sports: { name: 'Deportes', help: 'Resultados en directo, próximos partidos y últimos resultados de tus equipos o competiciones.', icon: 'trophy', words: 'fútbol liga partido marcador nba equipo resultados', tags: 'fútbol deportes partidos resultados football soccer sports scores futebol desporto voetbal sport fodbold sport piłka mecze wyniki fußball sport spiele ergebnisse futbol esports partits resultats sport matchs résultats foot partite risultati calcio' },
  stocks: { name: 'Bolsa', help: 'Cotizaciones de acciones y fondos, en una línea que se desplaza o en lista.', icon: 'trend', words: 'acciones cotización mercado índice ticker finnhub', tags: 'bolsa acciones stocks shares ações beurs aandelen aktier børs giełda akcje notowania aktien börse kurse borsa accions cotització bourse actions cours borsa azioni quotazioni' },
  currency: { name: 'Divisas', help: 'El cambio de hasta seis pares de monedas del Banco Central Europeo, con lo que ha variado desde el día anterior y su curva de 7 días, 30 días o un año.', icon: 'exchange', words: 'divisas cambio moneda euro dólar forinto bce frankfurter', tags: 'divisas cambio moneda currency exchange rate forex câmbio moeda valuta wisselkoers valuta veksling waluty kurs euro dolar złoty währungen wechselkurs devisen divises canvi moneda devises change monnaie valute cambio moneta' },
  commute: { name: 'Trayectos', help: 'Cuánto se tarda ahora en llegar a tus sitios en coche, en transporte público, en bici o a pie, con el tráfico de Google Maps.', icon: 'pin', words: 'tráfico coche ruta google maps llegada', tags: 'trayectos tráfico ruta viaje desplazamiento commute traffic route travel trajetos trânsito rota reistijd verkeer route rejsetid trafik rute dojazd ruch trasa korki google maps arbeitsweg verkehr route fahrzeit trajectes trànsit ruta viatge trajets circulation itinéraire tragitti traffico percorso' },
  heading: { name: 'Sección', help: 'Un título con emoji para agrupar las tarjetas que tiene debajo.', icon: 'tag', words: 'título encabezado grupo', tags: 'sección título section heading title secção kop sectie sektion overskrift home assistant ha hass domótica smart home sekcja tytuł nagłówek abschnitt überschrift titel secció títol encapçalament section titre sezione titolo' },
  'nav.button': { name: 'Ir a pantalla', help: 'Un botón que lleva a otra pantalla de casa, o de vuelta a la de siempre del dispositivo. Necesita tocar la pantalla.', icon: 'right', words: 'botón navegar pantalla inicio volver carrusel', tags: 'ir pantalla botón navegar inicio go screen button navigate home ir ecrã botão navegar início ga naar scherm knop navigeren start gå til skærm knap naviger przejdź ekran nawigacja przycisk zu bildschirm taste navigieren start anar pantalla botó navegar inici aller écran bouton accueil vai schermo pulsante inizio' },
  'nav.pause': { name: 'Pausar carrusel', help: 'Un botón que para el carrusel en esta pantalla y lo deja seguir con otro toque.', icon: 'play', words: 'pausa parar carrusel', tags: 'pausar pausa parar carrusel pause stop carousel pausar carrossel pauzeren carrousel pause karrusel wstrzymaj pauza karuzela pausieren pause karussell pausar pausa aturar carrusel pause carrousel arrêter pausa carosello ferma' },
  'nav.kiosk': { name: 'Salir del kiosko', help: 'Dos toques cierran el navegador de pantalla completa del Pi que ejecuta Marco.', icon: 'logout', words: 'salir cerrar kiosko navegador escritorio', tags: 'salir kiosko cerrar navegador escritorio exit kiosk close browser desktop sair quiosque fechar navegador kiosk afsluiten browser sluiten bureaublad afslut kiosk luk browser skrivebord wyjdź kiosk zamknij przeglądarkę pulpit kiosk beenden browser schließen desktop sortir quiosc tancar navegador escriptori quitter kiosque fermer navigateur bureau esci kiosk chiudi browser desktop' },
  'nav.poweroff': { name: 'Apagar', help: 'Dos toques apagan el Pi que ejecuta Marco, si lo activas en el Pi.', icon: 'power', words: 'apagar pi raspberry energía', tags: 'apagar pi raspberry energía shut down power off pi raspberry desligar encerrar uitschakelen afsluiten zet uit sluk luk ned wyłącz zamknij system herunterfahren ausschalten apagar energia éteindre arrêter énergie spegni arresta energia' },
  'nav.progress': { name: 'Progreso del carrusel', help: 'Qué pantalla del carrusel se ve y cuánto le queda, con puntos o una barra fina.', icon: 'more', words: 'puntos barra tiempo carrusel', tags: 'progreso puntos barra carrusel progress dots bar carousel progresso pontos barra carrossel voortgang punten balk carrousel fremskridt prikker bjælke karrusel postęp kropki pasek karuzela fortschritt punkte balken karussell progrés punts barra carrusel progression points barre carrousel avanzamento punti barra carosello' },
  html: { name: 'HTML propio', help: 'Una tarjeta con tu propio HTML y CSS.', icon: 'code', words: 'css plantilla código', tags: 'html css plantilla código template code modelo sjabloon skabelon home assistant ha hass domótica smart home szablon kod vorlage code plantilla codi modèle code modello codice' },
};

/**
 * Search tags of each palette group in every admin language: every kind of the group gets them, so a new kind is
 * found by them too. The search ignores case and accents.
 */
export const GROUP_TAGS: Record<PaletteGroup, string> = {
  time: 'hora reloj tiempo time clock watch hour horas relógio klok tijd uur ur klokken tid godzina zegar czas uhr zeit stunde hora rellotge temps heure horloge temps ora orologio tempo',
  calendar: 'calendario eventos agenda citas calendar events appointments schedule calendário eventos agenda afspraken kalender begivenheder aftaler kalendarz wydarzenia terminy kalender termine calendari esdeveniments agenda cites calendrier événements agenda rendez-vous calendario eventi appuntamenti',
  weather: 'tiempo clima lluvia temperatura previsión weather forecast rain temperature tempo chuva previsão weer regen voorspelling vejr regn vejrudsigt pogoda deszcz temperatura prognoza wetter regen vorhersage temps clima pluja temperatura previsió météo pluie température prévisions meteo pioggia temperatura previsioni',
  home: 'home assistant ha hass domótica casa inteligente smart home dispositivos devices dispositivos slim huis apparaten smart hjem enheder inteligentny dom urządzenia smarthome geräte domòtica casa intel·ligent dispositius domotique maison connectée appareils domotica casa intelligente dispositivi',
  content: 'contenido content conteúdo inhoud indhold treść inhalt contingut contenu contenuto',
  nav: 'navegación pantallas táctil tocar navigation screens touch navegação ecrãs tátil navigatie schermen aanraken navigation skærme berøring nawigacja ekrany dotyk navigation bildschirme tippen navegació pantalles tàctil tocar navigation écrans tactile toucher navigazione schermi tattile toccare',
  family: 'familia niños hijos kids children family família crianças gezin kinderen familie børn rodzina dzieci familie kinder família nens fills infants famille enfants famiglia bambini figli',
  data: 'datos data dados gegevens dane daten dades données dati',
  mine: 'mis widgets my widgets os meus widgets mijn widgets mine widgets moje widżety meine widgets els meus widgets mes widgets i miei widget',
  adv: 'avanzado advanced avançado geavanceerd avanceret zaawansowane erweitert avançat avancé avanzato',
};

/** Palette group of a kind. */
export const groupOf = (k: CanvasKind): PaletteGroup => KIND_META[k]?.group ?? (CANVAS_KINDS[k]?.cat as PaletteGroup);

/** Kinds the palette lists (every kind but the reserved one and `widget`, which is listed per saved widget). */
export const PALETTE_KINDS: CanvasKind[] = (Object.keys(CANVAS_KINDS) as CanvasKind[]).filter((k) => !CANVAS_KINDS[k].reserved && k !== 'widget' && KIND_META[k]);

/** What the palette says of the kinds this edition does not have (a t() key). */
export const AWAY_NOTE = 'Solo en la versión instalada en casa';

/**
 * Whether a kind is not part of this edition at all (Marco Cloud: the Home Assistant cards, Trayectos and HTML propio): the
 * palette shows no tile for it, only its name muted with AWAY_NOTE, and a group with nothing else stays folded.
 */
export const outOfEdition = (k: CanvasKind, env: { cloud: boolean; cameras?: boolean }): boolean => env.cloud && CANVAS_KINDS[k]?.edition === 'local' && !(k === 'ha.camera' && env.cameras);

/** The household cards (server/core/houseCore.js) a server may not have, by the feature that says so. */
export const HOUSE_FEATURE: Partial<Record<string, FeatureName>> = { wifi: 'guestWifi', note: 'notes', bins: 'bins', 'family.shifts': 'shifts', 'family.timetable': 'timetable' };

/** Why a kind cannot be added here (null: it can). Spanish t() keys. */
export function lockOf(k: CanvasKind, env: { cloud: boolean; allowed: readonly string[]; stocks?: boolean; spotify?: boolean; commute?: boolean; kioskPower?: boolean; photoBg?: boolean; videos?: boolean; cameras?: boolean; warnings?: boolean; air?: boolean }): string | null {
  const d = CANVAS_KINDS[k];
  if (!d) return 'No disponible en este servidor';
  // (the Cámara card: Marco Cloud shows Marco's own cameras in it, #57)
  if (env.cloud && d.edition === 'local' && !(k === 'ha.camera' && env.cameras)) return 'Solo en Marco instalado en casa';
  if (!env.allowed.includes(k)) return 'No disponible en este servidor';
  // Bolsa needs a Finnhub key: a server that has none to offer (Marco Cloud without one) says so (feature stockQuotes)
  if (k === 'stocks' && env.stocks === false) return 'Bolsa necesita una clave de Finnhub que este servidor no tiene todavía.';
  // Sonando ahora reads Spotify accounts linked on this server (feature spotify)
  if (k === 'nowplaying' && env.spotify === false) return 'No disponible en este servidor';
  // Trayectos asks Google with the owner's own key from the server (feature commute)
  if (k === 'commute' && env.commute === false) return 'No disponible en este servidor';
  // Avisos del tiempo and Aire y polen are read by the server (features weatherWarnings, airQuality)
  if ((k === 'weather.alerts' && env.warnings === false) || (k === 'weather.air' && env.air === false)) return 'No disponible en este servidor';
  // Salir del kiosko and Apagar act on the computer that runs the server (feature kioskPower)
  if ((k === 'nav.kiosk' || k === 'nav.poweroff') && env.kioskPower === false) return 'No disponible en este servidor';
  // Vídeo plays the server's own video library (feature videos, self-hosted only)
  if (k === 'video' && env.videos === false) return 'No disponible en este servidor';
  if (KIND_META[k]?.soon) return 'Llega en una próxima versión';
  // a photo card over the page's photo makes no sense (photoBg: the page's Fondo is Foto)
  if (k === 'photo' && env.photoBg) return 'Con el Fondo en Foto no se puede añadir. Cambia el Fondo de la pantalla a Animado o Color.';
  return null;
}

/** Display name of a kind (a t() key). */
export const kindName = (k: CanvasKind | string): string => KIND_META[k as CanvasKind]?.name ?? k;

/**
 * A "Grupo" on its own (#25): a Rotativa whose only card is a group, so it never turns. The palette adds it and the
 * inspector shows only the group's options; the server and the display take it as any Rotativa.
 */
export const isLoneGroup = (it: { kind: string; props: Record<string, unknown> }): boolean =>
  it.kind === 'rotator' && Array.isArray(it.props.cards) && it.props.cards.length === 1 && isRotatorGroup(it.props.cards[0]);
/** What a "Grupo" is, under its name in the palette and the inspector (#25). */
export const GROUP_HELP = 'De 2 a 4 tarjetas en el hueco de una, en filas o en columnas.';
/** Display name of an item's kind (a t() key): a lone group is "Grupo". */
export const itemKindName = (it: { kind: string; props: Record<string, unknown> }): string => (isLoneGroup(it) ? 'Grupo' : kindName(it.kind));
/** Icon of an item's kind: a lone group has the group's. */
export const itemIcon = (it: { kind: string; props: Record<string, unknown> }): IconName => (isLoneGroup(it) ? 'layout' : KIND_META[it.kind as CanvasKind]?.icon ?? 'widget');

/** Names of the sizes (t() keys). */
export const SIZE_LABEL: Record<string, string> = {
  xs: 'Mini', s: 'Pequeño', m: 'Mediano', w: 'Ancho', t: 'Alto', l: 'Grande', xl: 'Muy grande', band: 'Banda', full: 'Pantalla completa', row: 'Línea', sq: 'Cuadrado',
};
/** Names of the sidebar spans. */
export const SPAN_LABEL: Record<string, string> = { 2: 'Pequeño', 3: 'Mediano', 4: 'Grande', fill: 'Lo que quede' };

const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/l[·‧]l/g, 'll');

/**
 * Whether a palette entry matches a search: every word of `q` is in its name, help, extra words, tags, kind id or its
 * group's name and tags, in Spanish or translated (`tr`), ignoring case and accents.
 */
export function matchesSearch(q: string, entry: { kind: string; name: string; help: string; group: PaletteGroup }, tr: (s: string) => string = (x) => x): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const m = KIND_META[entry.kind as CanvasKind];
  const g = GROUPS.find((x) => x.id === entry.group);
  const parts = [entry.name, entry.help, m?.words ?? '', g?.name ?? ''];
  const hay = fold([...parts, ...parts.map(tr), m?.tags ?? '', GROUP_TAGS[entry.group] ?? '', entry.kind].join(' '));
  // a short word ("ha") must be a whole word, or it would match half the list; or the start of a word of the card's
  // or its group's name, so the first letters typed find it ("gr": Grupo)
  const spaced = (x: string) => ` ${x.replace(/[^a-z0-9\u00c0-\u024f]+/g, ' ')} `;
  const whole = spaced(hay);
  const names = spaced(fold([entry.name, tr(entry.name), g?.name ?? '', g ? tr(g.name) : ''].join(' ')));
  return words.every((w) => (w.length <= 2 ? whole.includes(` ${w} `) || names.includes(` ${w}`) : hay.includes(w)));
}
