// Which language each word of the default icon rules (server/core/iconRules.js) belongs to, so Iconos can show the
// words of the admin's own language first. A word may be in several languages; `all` holds names used everywhere. Every
// default word is listed (server/test/admin-pages.test.js): a word that is not here was typed by the owner.
import type { Lang } from '../shared/types';

const WORDS: Record<Lang | 'all', string> = {
  es:
    'cumple|cumpleaños|aniversario|check-out|salida huésped|reserva|huésped|vuelo|aeropuerto|embarque|tren|' +
    'estación de tren|médico|medico|doctor|dr.|dentista|ortodoncista|pediatra|consulta|hospital|clínica|fisio|' +
    'terapia|vacuna|óptica|farmacia|receta|medicación|colegio|escuela|guardería|tutoría|excursión|examen|deberes|' +
    'natación|piscina|fútbol|futbol|baloncesto|entreno|entrenamiento|gimnasio|padel|pádel|tenis|deporte|partido|' +
    'yoga|pilates|baile|karate|judo|ciclismo|senderismo|peluquería|peluqueria|barbería|café|brunch|desayuno|' +
    'merienda|cena|cenar|restaurante|almuerzo|comida|barbacoa|bar|cañas|copas|fiesta|celebración|bautizo|comunión|' +
    'reunión|reunion|entrevista|conferencia|presentación|trabajo|oficina|turno|guardia|festivo|vacaciones|viaje|' +
    'escapada|playa|camping|acampada|boda|pedida|compra|compras|mercado|supermercado|entrega|paquete|recogida|' +
    'coche|taller|mecánico|itv|inspección|lavado|neumáticos|fontanero|electricista|reparación|técnico|' +
    'mantenimiento|instalación|limpieza|colada|lavandería|basura|reciclaje|jardín|jardinería|plantas|pago|factura|' +
    'alquiler|hipoteca|recibo|impuestos|seguro|plazo|vencimiento|caduca|renovación|veterinario|peluquería canina|' +
    'perro|cachorro|piano|guitarra|violín|clase de música|coro|ensayo|cine|película|teatro|espectáculo|concierto|' +
    'festival|niñera|canguro|musical|fitness|spinning|badminton|hockey',
  en:
    'birthday|bday|b-day|check-out|checkout|check out|departure|reservation|reserved|checkin|guest|guests|flight|' +
    'fly to|airport|boarding|train|railway|doctor|dr.|gp|dentist|orthodontist|pediatrician|appointment|checkup|' +
    'check-up|hospital|clinic|physio|therapy|vaccine|optician|pharmacy|prescription|medication|medicine|school|' +
    'kindergarten|nursery|daycare|parents evening|field trip|exam|quiz|homework|assignment|swim|swimming|pool|' +
    'football|soccer|basketball|gym|workout|training|padel|tennis|sport|sports|match|running|run|yoga|pilates|' +
    'dance|karate|judo|cycling|hiking|haircut|hairdresser|barber|salon|coffee|brunch|breakfast|dinner|restaurant|' +
    'lunch|bbq|barbecue|drinks|beers|pub|bar|happy hour|party|celebration|sleepover|playdate|christening|' +
    'communion|meeting|call|interview|conference|presentation|work|office|shift|on call|public holiday|' +
    'bank holiday|national holiday|holiday|holidays|vacation|trip|getaway|beach|camping|wedding|engagement|' +
    'shopping|groceries|grocery|supermarket|market|delivery|package|parcel|pick up parcel|car|garage|mechanic|mot|' +
    'inspection|car wash|tyres|plumber|electrician|repair|technician|maintenance|installer|cleaning|cleaner|' +
    'housekeeping|laundry|trash|garbage|rubbish|bins|bin day|recycling|garden|gardening|plants|lawn|bill|invoice|' +
    'payment|pay|rent|mortgage|taxes|insurance|deadline|due|expires|renewal|vet|veterinary|grooming|dog|puppy|' +
    'piano|guitar|violin|music lesson|choir|band practice|cinema|movie|movies|film|theatre|theater|show|concert|' +
    'festival|gig|live music|babysitter|babysitting|nanny|fitness|hockey|badminton|spinning|musical|volleyball|' +
    'job|homeoffice',
  pt:
    'aniversário|faz anos|check-out|saída|reserva|hóspede|voo|aeroporto|embarque|comboio|médico|dr.|dentista|' +
    'pediatra|consulta|hospital|clínica|fisio|terapia|vacina|óptica|farmácia|medicação|escola|creche|' +
    'reunião de pais|exame|trabalho de casa|natação|piscina|futebol|basquetebol|treino|ginásio|padel|ténis|' +
    'desporto|jogo|pilates|dança|judo|ciclismo|cabeleireiro|barbearia|café|brunch|pequeno-almoço|lanche|jantar|' +
    'restaurante|almoço|churrasco|bar|festa|celebração|batizado|comunhão|reunião|entrevista|conferência|' +
    'apresentação|trabalho|escritório|turno|feriado|férias|viagem|praia|camping|campismo|casamento|noivado|compra|' +
    'compras|mercado|supermercado|entrega|encomenda|mecânico|inspeção|oficina auto|carro|pneus|canalizador|' +
    'eletricista|reparação|técnico|manutenção|limpeza|lavandaria|lixo|reciclagem|jardim|jardinagem|plantas|fatura|' +
    'renda|hipoteca|recibo|pagamento|impostos|seguro|prazo|vencimento|renovação|veterinário|cão|cachorro|piano|' +
    'guitarra|violino|aula de música|coro|ensaio|cinema|filme|teatro|espetáculo|concerto|festival|ama|baby-sitter|' +
    'fitness|musical|job',
  nl:
    'verjaardag|is jarig|jarige|uitchecken|vertrek gast|vakantieverhuur|verhuurd|vlucht naar|vlucht van|' +
    'heenvlucht|terugvlucht|vliegveld|luchthaven|vliegen naar|schiphol|zaventem|trein|intercity|dokter|huisarts|' +
    'tandarts|kinderarts|oogarts|consultatiebureau|ziekenhuis|fysio|therapie|psycholoog|logopedie|logopedist|' +
    'vaccinatie|griepprik|opticien|apotheek|medicijnen|medicatie|kinderopvang|kinderdagverblijf|kdv|bso|' +
    'peuterspeelzaal|ouderavond|oudergesprek|rapportgesprek|excursie|toets|proefwerk|tentamen|overhoring|huiswerk|' +
    'spreekbeurt|werkstuk|zwemmen|zwemles|zwembad|zwemdiploma|voetbal|hockey|korfbal|handbal|wedstrijd|turnen|' +
    'hardlopen|dansles|kapper|kapsalon|barbier|haar knippen|koffie|ontbijt|high tea|diner|etentje|uit eten|eten|' +
    'avondeten|borrel|biertje|drankje|kroeg|feestje|kinderfeest|logeren|logeerpartij|speelafspraak|doop|communie|' +
    'jubileum|reünie|vergadering|overleg|gesprek|sollicitatie|presentatie|congres|werk|werkdag|kantoor|dagdienst|' +
    'avonddienst|nachtdienst|feestdag|vakantie|op reis|reis naar|reisje|weekendje weg|stedentrip|dagje uit|' +
    'stranddag|naar het strand|kamperen|bruiloft|trouwerij|trouwdag|huwelijk|verloving|boodschappen|winkelen|' +
    'supermarkt|weekmarkt|bezorging|pakket|auto naar|auto wassen|apk|automonteur|wasstraat|winterbanden|' +
    'zomerbanden|bandenwissel|loodgieter|elektricien|monteur|reparatie|repareren|onderhoud|installateur|' +
    'klusjesman|cv-ketel|schoonmaak|schoonmaken|poetshulp|strijken|glazenwasser|afval|vuilnis|kliko|gft|pmd|' +
    'oud papier|glasbak|tuin|tuinieren|tuinman|gras maaien|grasmaaien|planten|tuincentrum|betaling|betalen|' +
    'rekening|factuur|huur|hypotheek|belasting|verzekering|incasso|verloopt|vervalt|vervaldatum|verlengen|' +
    'inleveren|uiterste datum|dierenarts|hond|kat|poes|trimmen|gitaar|viool|muziekles|zangles|drumles|koor|orkest|' +
    'bandrepetitie|koorrepetitie|bioscoop|toneel|voorstelling|musical|schouwburg|optreden|oppas|party|training|' +
    'sport|tennis|yoga|pilates|judo|karate|restaurant|lunch|brunch|bbq|barbecue|meeting|film|festival|concert|' +
    'camping|piano|fitness|babysitter|garage|basketball|theater|deadline|examen|quiz|workout|bar|pub|shoppen|' +
    'badminton|volleyball',
  da:
    'fødselsdag|fødselar|fylder år|udtjekning|tjek ud|afrejse|indtjekning|tjek ind|gæst|fly|flyet|flyrejse|' +
    'flyver til|lufthavn|tog|togrejse|banegård|dsb|læge|til lægen|hos lægen|egen læge|lægevagt|tandlæge|børnelæge|' +
    'øjenlæge|speciallæge|sygehus|skadestue|vaccin|optiker|tandregulering|jordemoder|psykolog|sundhedsplejerske|' +
    'apotek|medicin|skole|børnehave|vuggestue|dagpleje|sfo|forældremøde|forældresamtale|eksamen|lektie|' +
    'terminsprøve|svømning|svømme|badeland|fodbold|håndbold|træning|fitness|idræt|gymnastik|badminton|løb|løbetur|' +
    'kamp|turnering|stævne|dans|cykling|spinning|ridning|ridetime|vandretur|frisør|hårklip|kaffe|morgenmad|' +
    'aftensmad|frokost|fællesspisning|middagsselskab|spise ude|grill|øl|fredagsbar|vinsmagning|ølsmagning|fest|' +
    'festen|sommerfest|julefest|klassefest|havefest|studenterfest|nytårsfest|fejring|jubilæum|barnedåb|dåb|' +
    'konfirmation|legeaftale|fastelavn|møde|mødet|teammøde|personalemøde|bestyrelsesmøde|generalforsamling|' +
    'jobsamtale|medarbejdersamtale|opkald|præsentation|konference|morgenmøde|statusmøde|arbejdsdag|på arbejde|job|' +
    'kontor|vagt|dagvagt|aftenvagt|nattevagt|hjemmearbejde|helligdag|ferie|rejse|sommerhus|weekendtur|stranden|' +
    'strandtur|bryllup|forlovelse|polterabend|indkøb|handle ind|supermarked|loppemarked|julemarked|pakken|' +
    'pakkeshop|pakkeboks|hent pakke|hente pakke|hjemlevering|leveres|bil|bilsyn|synshal|værksted|mekaniker|' +
    'dækskift|vinterdæk|sommerdæk|bilvask|vvs|elektriker|reparation|håndværker|tekniker|montør|vedligehold|' +
    'rengøring|vasketøj|tøjvask|støvsug|skrald|affald|genbrug|havearbejde|havedag|kolonihave|græsslåning|slå græs|' +
    'hækklipning|planter|regning|betal|husleje|faktura|forsikring|årsopgørelse|frist|udløber|forny|dyrlæge|' +
    'dyreklinik|hund|hunden|hvalp|klaver|musikundervisning|musiktime|kor|korprøve|bandøvning|trommer|sangtime|' +
    'biograf|bio|teater|teatret|forestilling|koncert|barnepige|babysitning|party|sport|tennis|yoga|pilates|judo|' +
    'karate|restaurant|brunch|meeting|film|festival|camping|babysitter|garage|basketball|deadline|quiz|workout|' +
    'bar|musical',
  pl:
    'urodzin|imienin|osiemnastka|wymeldowanie|wyjazd gości|rezerwacja|zameldowanie|wynajem|lotnisk|samolot|odlot|' +
    'przylot|wylot|pociąg|dworzec|pkp|lekarz|dentyst|stomatolog|ortodont|przychodni|szpital|klinik|fizjoterap|' +
    'szczepieni|okulist|laryngolog|dermatolog|ginekolog|psycholog|logoped|badanie|badania|rehabilitacj|apteka|' +
    'apteki|recepta|recepty|leki|lekarstw|szkoła|w szkole|do szkoły|przedszkol|żłobek|żłobka|wywiadówka|' +
    'zebranie z rodzicami|wycieczka szkolna|świetlica|egzamin|sprawdzian|kartkówka|klasówka|matura|zadanie domowe|' +
    'basen|pływani|pływalni|piłka nożna|piłki nożnej|trening|mecz|meczu|koszykówk|siatkówk|siłowni|bieganie|rower|' +
    'joga|taniec|tańce|gimnastyk|w-f|fryzjer|strzyżenie|kawa|kawę|kawiarni|śniadanie|kolacj|obiad|restauracj|piwo|' +
    'na piwo|drinki|imprez|przyjęcie|chrzest|chrzciny|komunia|nocowanie|spotkanie|zebranie|rozmowa kwalifikacyjna|' +
    'telekonferencj|prezentacj|konferencj|narada|w pracy|do pracy|pracy|biuro|biurze|dyżur|święto|dzień wolny|' +
    'wakacje|urlop|wyjazd|wycieczk|plaża|plaży|nad morze|kemping|biwak|ślub|ślubu|wesel|zaręczyny|zakupy|zakupów|' +
    'sklep|targ|paczk|paczkomat|kurier|dostawa|samoch|mechanik|warsztat|przegląd auta|wymiana opon|opony|myjnia|' +
    'hydraulik|elektryk|napraw|serwis|instalator|fachowiec|sprząt|pranie|odkurzani|mycie okien|śmieci|odpady|' +
    'wywóz|segregacj|makulatur|ogród|ogrodu|ogrodzie|działk|koszenie|trawnik|kwiaty|podlać|rachun|płatność|' +
    'zapłacić|czynsz|kredyt|raty|podatek|ubezpieczeni|opłata|przelew|termin płatności|ostateczny termin|wygasa|' +
    'ostatni dzień|odnowienie|weteryn|z psem|kota|kotem|pianin|fortepian|gitar|skrzypce|lekcja muzyki|chór|chóru|' +
    'kino|kinie|teatr|spektakl|przedstawienie|seans|festiwal|niania|opiekunka|opieka nad dziećmi|sport|tenis|' +
    'fitness|judo|karate|pilates|film|koncert|festival|brunch|bar|grill|badminton|musical|quiz',
  de:
    'geburtstag|namenstag|abreise|auschecken|anreise|einchecken|buchung|ferienwohnung|gast|gäste|flug|flughafen|' +
    'abflug|hinflug|rückflug|zug|bahnhof|bahnfahrt|deutsche bahn|arzt|arzttermin|zahnarzt|zahnreinigung|' +
    'kinderarzt|hausarzt|augenarzt|frauenarzt|hautarzt|praxis|krankenhaus|physiotherap|ergotherap|logopäd|' +
    'kieferorthop|impfung|vorsorge|untersuchung|hebamme|apotheke|rezept|medikament|schule|schulausflug|kita|' +
    'krippe|hort|tagesmutter|elternabend|elterngespräch|elternsprechtag|klassenfahrt|einschulung|wandertag|' +
    'prüfung|klassenarbeit|klausur|hausaufgabe|referat|abitur|schwimm|hallenbad|freibad|seepferdchen|fußball|' +
    'turnier|joggen|tanzen|tanzkurs|reitstunde|radtour|wandern|turnhalle|leichtathletik|volleyball|friseur|frisör|' +
    'haare schneiden|frühstück|kaffee|abendessen|mittagessen|essen gehen|zum essen|bier|kneipe|biergarten|' +
    'weinprobe|stammtisch|weihnachtsfeier|abschiedsfeier|taufe|kommunion|firmung|jugendweihe|jubiläum|einweihung|' +
    'klassentreffen|abiball|besprechung|telefonat|vorstellungsgespräch|konferenz|präsentation|sitzung|' +
    'mitarbeitergespräch|videocall|zur arbeit|auf arbeit|arbeitstag|homeoffice|home office|büro|frühschicht|' +
    'spätschicht|nachtschicht|frühdienst|spätdienst|bereitschaft|feiertag|brückentag|urlaub|reise nach|ausflug|' +
    'strand|zelten|hochzeit|verlobung|standesamt|junggesellenabschied|einkauf|markt|shoppen|paket|lieferung|' +
    'packstation|auto|werkstatt|tüv|reifenwechsel|winterreifen|sommerreifen|ölwechsel|inspektion|waschanlage|' +
    'autowäsche|handwerker|klempner|reparatur|techniker|wartung|heizung|schornsteinfeger|putzen|putzfrau|' +
    'putzhilfe|hausputz|frühjahrsputz|reinigung|wäsche|bügeln|staubsaugen|müll|müllabfuhr|restmüll|sperrmüll|' +
    'gelber sack|tonne|abfall|altpapier|altglas|wertstoffhof|garten|rasen mähen|rasenmähen|hecke schneiden|' +
    'pflanzen|rechnung|zahlung|miete|überweisung|steuer|versicherung|kredit|nebenkosten|lastschrift|fällig|abgabe|' +
    'läuft ab|verlängern|kündigen|tierarzt|katze|gassi|welpe|klavier|geige|musikunterricht|chorprobe|bandprobe|' +
    'schlagzeug|gesangsunterricht|orchester|flöte|vorstellung|aufführung|schauspiel|kinoabend|filmabend|konzert|' +
    'auftritt|kinderbetreuung|babysitten|party|training|sport|tennis|yoga|pilates|judo|karate|restaurant|brunch|' +
    'meeting|film|kino|festival|camping|babysitter|garage|basketball|theater|deadline|quiz|workout|bar|job|' +
    'fitness|badminton|hockey|musical|grill',
  ca:
    'aniversari|fa anys|sortida hoste|sortida dels hostes|hoste|pis turístic|aeroport|vol cap a|vol de tornada|' +
    "vol d'anada|el prat|rodalies|estació de tren|fgc|renfe|metge|pediatre|psicòleg|infermer|medicació|col·legi|" +
    "llar d'infants|institut|reunió de pares|colònies|excursió|deures|selectivitat|natació|nedar|bàsquet|" +
    'entrenament|partit de|gimnàs|córrer|handbol|ioga|perruqueria|cabells|esmorzar|berenar|sopar|anar a dinar|' +
    'dinar familiar|calçotada|cervesa|copes|vermut|celebració|bateig|comunió|revetlla|reunió|trucada|presentació|' +
    'feina|torn de nit|torn de matí|torn de tarda|festiu|vacances|viatge|platja|casament|noces|compres|mercat|' +
    'paquet|lliurament|missatger|cotxe|mecànic|pneumàtics|lampista|reparació|manteniment|tècnic|caldera|neteja|' +
    "rentadora|bugada|planxar|escombraries|reciclatge|deixalleria|contenidor|jardí|l'hort|plantes|gespa|regar|" +
    'pagament|lloguer|assegurança|rebut|termini|venciment|renovació|data límit|veterinari|gos|gat|gossos|cadell|' +
    'violí|classe de música|assaig|coral|pel·lícula|teatre|espectacle|actuació|cangur|mainadera|reserva|tren|' +
    'hospital|dentista|consulta|clínica|fisio|vacuna|recepta|escola|piscina|futbol|tennis|pilates|judo|karate|' +
    'restaurant|festa|bar|camping|boda|compra|factura|hipoteca|cinema|concert|festival|piano|guitarra|examen|' +
    'entrevista|oficina|taller|brunch|musical|babysitter',
  fr:
    'anniversaire|anniv de|départ voyageur|départ des voyageurs|fin de location|réservation|voyageurs|' +
    'location saisonnière|vol pour|vol vers|vol aller|vol retour|décollage|aéroport|gare de|tgv|sncf|ouigo|' +
    'eurostar|médecin|docteur|dentiste|orthodontiste|pédiatre|généraliste|ophtalmo|dermato|gynéco|sage-femme|' +
    'kiné|orthophoniste|psychologue|hôpital|clinique|échographie|prise de sang|rendez-vous médical|pharmacie|' +
    'ordonnance|médicament|école|collège|lycée|crèche|maternelle|garderie|périscolaire|centre de loisirs|' +
    'sortie scolaire|réunion parents|réunion de parents|kermesse|devoirs|dictée|contrôle de maths|interro|' +
    'brevet|bac blanc|partiels|natation|piscine|aquagym|entraînement|foot|course à pied|vélo|randonnée|danse|' +
    'gymnastique|escalade|équitation|tournoi|coiffeur|coiffeuse|coupe de cheveux|petit-déjeuner|' +
    'petit déjeuner|goûter|dîner|déjeuner|repas de|repas chez|repas en famille|raclette|pique-nique|apéro|' +
    'apéritif|bière|dégustation|fête|soirée pyjama|soirée chez|crémaillère|baptême|réunion|visioconférence|en visio|visio avec|' +
    "entretien d'embauche|entretien professionnel|présentation|conférence|travail|au bureau|télétravail|" +
    'astreinte|jour férié|jours fériés|voyage|plage|mariage|fiançailles|pacs|evjf|evg|courses|au marché|' +
    'supermarché|soldes|brocante|livraison|le colis|un colis|point relais|chronopost|voiture|garagiste|' +
    'contrôle technique|vidange|pneu|plombier|électricien|réparation|dépannage|chauffagiste|chaudière|' +
    'ramonage|serrurier|faire le ménage|femme de ménage|grand ménage|lessive|repassage|nettoyage|poubelle|' +
    'déchets|ordures|encombrants|tri sélectif|déchetterie|bac jaune|jardin|jardinage|pelouse|potager|tondre|' +
    'tailler la haie|arroser|facture|loyer|impôts|assurance auto|assurance habitation|prélèvement|paiement|' +
    'payer|virement|mensualité|échéance|date limite|dernier jour|expire le|renouvellement|à rendre|' +
    'vétérinaire|véto|toilettage|chien|le chat|du chat|chiot|guitare|violon|cours de musique|chorale|solfège|' +
    'répétition|conservatoire|orchestre|flûte|cinéma|ciné|théâtre|spectacle|comédie musicale|concert de|' +
    "baby-sitting|nounou|assistante maternelle|garde d'enfants|check-out|check-in|embarque|train|vaccin|" +
    'dermatolog|excursion|quiz|examen|football|basketball|badminton|volleyball|handbal|hockey|padel|tennis|' +
    'sport|match|yoga|pilates|karate|judo|fitness|spinning|barbier|café|brunch|restaurant|barbecue|bbq|bar|' +
    'pub|party|communion|meeting|job|vacances|camping|noces|garage|inspection|maintenance|installateur|' +
    'technicien|location|pressing|piano|film|musical|concert|festival|baby-sitter|babysitter|deadline',
  it:
    'compleanno|compie gli anni|compie anni|onomastico|partenza ospite|partenza ospiti|partenza degli ospiti|' +
    'prenotazione|ospiti|ospite|casa vacanze|volo|aereo|imbarco|treno|trenitalia|frecciarossa|stazione|' +
    'dottore|dottoressa|visita medica|ospedale|oculista|ortodontista|vaccino|esami del sangue|ecografia|' +
    'ostetrica|logopedista|psicologo|psicologa|ginecologa|ginecologo|ricetta medica|farmaci|medicinali|scuola|' +
    'asilo|liceo|elementari|doposcuola|gita scolastica|riunione genitori|colloqui genitori|colloqui insegnanti|' +
    'consiglio di classe|recita scolastica|mensa scolastica|esame|esami|compiti|verifica di|interrogazione|' +
    'compito in classe|maturità|nuoto|calcio|allenamento|partita|palestra|pallavolo|pallacanestro|basket|' +
    'corsa|danza|ginnastica|atletica|arrampicata|torneo|parrucchiere|parrucchiera|barbiere|taglio capelli|' +
    'colazione|merenda|caffè|pranzo|grigliata|ristorante|pizzeria|pizzata|aperitivo|birra|birreria|enoteca|' +
    'battesimo|cresima|comunione|laurea|inaugurazione|pigiama party|riunione|colloquio di lavoro|' +
    'videochiamata|telefonata|presentazione|conferenza|assemblea|lavoro|ufficio|smart working|reperibilità|' +
    'giorno festivo|festività|vacanza|vacanze|viaggio|al mare|spiaggia|campeggio|in montagna|matrimonio|nozze|' +
    'fidanzamento|addio al nubilato|addio al celibato|spesa|mercato|supermercato|mercatino|pacco|consegna|' +
    'corriere|macchina|officina|cambio gomme|gommista|tagliando|revisione auto|meccanico|carrozziere|' +
    'autolavaggio|idraulico|elettricista|riparazione|manutenzione|tecnico|caldaia|imbianchino|spazzacamino|' +
    'pulizie|pulizia|bucato|lavatrice|stirare|lavanderia|spazzatura|rifiuti|immondizia|differenziata|' +
    "indifferenziata|isola ecologica|ingombranti|giardino|giardinaggio|tagliare l'erba|potatura|annaffiare|" +
    'innaffiare|orto|bolletta|bollette|fattura|affitto|le tasse|mutuo|assicurazione|bonifico|rata|scadenza|' +
    'scade il|scadono|ultimo giorno|rinnovo|disdetta|cane|gatto|cucciolo|toelettatura|chitarra|pianoforte|' +
    'lezione di musica|prove del coro|orchestra|flauto|saggio di musica|spettacolo|musica dal vivo|bambinaia|' +
    'check-out|check-in|aeroporto|medico|dr.|dentista|pediatra|clinica|terapia|fisio|farmacia|piscina|padel|' +
    'tennis|sport|yoga|pilates|karate|judo|fitness|spinning|badminton|hockey|brunch|cena|barbecue|bbq|bar|pub|' +
    'festa|party|meeting|turno|job|festivo|ferie|camping|garage|pagamento|veterinario|piano|violino|coro|' +
    'cinema|film|teatro|musical|concerto|concert|festival|baby-sitter|babysitter|quiz|shopping|deadline',
  all:
    'airbnb|booking|vrbo|check-in|zoom|teams|google meet',
};

const langs = new Map<string, Set<string>>();
for (const [lang, list] of Object.entries(WORDS)) {
  for (const w of list.split('|')) {
    const s = langs.get(w);
    if (s) s.add(lang);
    else langs.set(w, new Set([lang]));
  }
}

/** Languages of a default word, or null for one the owner typed. */
export const wordLangs = (word: string): ReadonlySet<string> | null => langs.get(word.trim().toLowerCase()) ?? null;

/** Whether a word counts as the admin's own: in `lang`, used in every language, or not one of the defaults. */
export const isOwnWord = (word: string, lang: Lang): boolean => {
  const l = wordLangs(word);
  return !l || l.has(lang) || l.has('all');
};

/** A rule's words in two groups, each in the rule's own order: the admin's own and those of other languages. */
export function splitWords(words: readonly string[], lang: Lang): { own: string[]; other: string[] } {
  const own: string[] = [];
  const other: string[] = [];
  for (const w of words) (isOwnWord(w, lang) ? own : other).push(w);
  return { own, other };
}

/** The words after one of the two groups was edited: removed words go, new ones are added at the end, the rest keep their place. */
export function mergeWords(all: readonly string[], before: readonly string[], after: readonly string[]): string[] {
  const gone = new Set(before.filter((w) => !after.includes(w)));
  const has = new Set(all.map((w) => w.toLowerCase()));
  return [...all.filter((w) => !gone.has(w)), ...after.filter((w) => !before.includes(w) && !has.has(w.toLowerCase()))];
}
