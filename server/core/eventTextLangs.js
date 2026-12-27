// The words the local date reader (eventText.js) knows in each language. Everything is written folded: lower case, no
// accents, ł → l, ø → o, œ → o, æ → a, ß → s (eventText.js foldSame). Values are regular expression sources.
//
//   months      January to December, full names and abbreviations (genitive and nominative in Polish)
//   days        Sunday to Saturday: [the full name, its abbreviations]; an abbreviation only counts right before a date
//   to          between the two ends of a range ("del 12 al 16", "10:00 to 12:00")
//   and         the last of a list of days ("12, 19 y 26 de octubre")
//   between     opens a range whose ends are joined by `and`
//   of          between the day and the month
//   every       a weekday after it repeats every week
//   next        a weekday after it is a date on its own
//   today, tomorrow, after (the day after tomorrow)
//   at          before an hour, enough to read a bare number as one ("a las 5")
//   from        before the first hour of a range
//   pm, am      the part of the day after an hour
//   date, time, place, what   labels of a form ("Lugar: …"); `not`: words that say a date is not an event (birth, print)
//   where       the preposition of a place right after the date or the hour ("en el salón de actos")
//   tell        "les informamos de que", "you are invited to": cut from a title with all that goes before it
//   verb        at the end of a title, before the date ("tendrá lugar"), or alone at its start
//   lead        at the start of a title (articles, "tiene cita")
//   prep        at the end of a title, before the date ("el", "antes del")
//   hello       salutations and closings, never a title
//   stop        frequent words, to tell the language of a text
export const LANG_WORDS = Object.freeze({
  es: {
    months: ['enero|ene', 'febrero|feb', 'marzo|mar', 'abril|abr', 'mayo|may', 'junio|jun', 'julio|jul', 'agosto|ago', 'septiembre|setiembre|sept|sep|set', 'octubre|oct', 'noviembre|nov', 'diciembre|dic'],
    days: [['domingos?', 'dom'], ['lunes', 'lun'], ['martes', 'mar'], ['miercoles', 'mier|mie|mi'], ['jueves', 'jue|jue'], ['viernes', 'vie'], ['sabados?', 'sab']],
    to: 'al?(?: dia)?|hasta(?: el| las?)?', and: 'y', between: 'entre', of: 'del?', every: 'todos los|cada|los', next: 'proximo|proxima|este|siguiente',
    today: 'hoy', tomorrow: '(?<!la |esta )manana', after: 'pasado manana',
    at: 'a las?|sobre las?|desde las?|a partir de las?|hasta las?', from: 'de|desde|entre|las?', pm: 'de la tarde|de la noche|tarde', am: 'de la manana|de la madrugada',
    date: 'fecha(?: y hora)?|dia|cuando|fechas', time: 'hora(?:rio)?(?: de (?:inicio|comienzo|salida))?|salida|regreso|inicio', place: 'lugar|ubicacion|donde|direccion|punto de encuentro|centro', what: 'asunto|motivo|cita|evento|actividad|consulta|especialidad|servicio|prueba|que',
    not: 'nacimiento|nacid[oa]|nac|emision|expedicion|impres[oa]|emitid[oa]|caduca|caducidad|carta del?|firmado', where: 'en',
    tell: '(?:inform\\w*|comunic\\w*|record\\w*|avis\\w*|anunci\\w*)[^.;:]{0,60}?\\bque|(?:invit\\w*|convoc\\w*)(?: a [^.;:]{3,30}?)? (?:al?|para)|(?:le|les|os|te) recordamos|nos complace (?!invit|inform|comunic|convoc|anunc)\\w+',
    verb: 'tendra lugar|tendran lugar|se celebrara[n]?|celebraremos|se realizara[n]?|realizaremos|se hara[n]?|haremos|sera[n]?|es|son|queda fijad[oa]|esta previst[oa]|empieza[n]?|empezara[n]?|comienza[n]?|comenzara[n]?|hay|habra|tenemos|tendremos|vamos|iremos|estan? citad[oa]s?|ha sido programad[oa]',
    lead: 'el|la|los|las|un|una|que|y|tambien|ademas|usted|tiene(?:s|n)?(?: una?)?|su|sus|tu|para|recordatorio(?: de)?|proxim[oa]|hay|habra|sera|es|a|al|de|del|nuestr[oa]', prep: 'el|la|los|las|del?|al?|en|para|dia|dias|antes|antes del?|hasta|desde|proximo|este|mismo|y|con fecha|siendo|fecha limite|se|a partir',
    hello: 'estimad\\w*|querid\\w*|hola|buen[oa]s|atentamente|un saludo|saludos|gracias|cordialmente|un abrazo|familias', stop: 'los las una por con lugar y hasta para dia del el su se horas lunes que',
  },
  en: {
    months: ['january|jan', 'february|feb', 'march|mar', 'april|apr', 'may', 'june|jun', 'july|jul', 'august|aug', 'september|sept|sep', 'october|oct', 'november|nov', 'december|dec'],
    days: [['sundays?', 'sun'], ['mondays?', 'mon'], ['tuesdays?', 'tues|tue'], ['wednesdays?', 'weds|wed'], ['thursdays?', 'thurs|thur|thu'], ['fridays?', 'fri'], ['saturdays?', 'sat']],
    to: 'to|until|till|through|thru', and: 'and|&', between: 'between', of: 'of', every: 'every|each|on(?= \\w+days\\b)', next: 'next|this|coming',
    today: 'today|tonight', tomorrow: 'tomorrow', after: 'the day after tomorrow',
    at: 'at|from|by|until|starts?|starting|begins?', from: 'from|between', pm: 'in the (?:afternoon|evening)|at night|afternoon|evening', am: 'in the morning|morning',
    date: 'date(?: (?:and|&) time)?|day|when|dates', time: 'times?|hours|starts?|start time|departure|return|doors|arrival', place: 'place|where|venue|location|address|meeting point|room', what: 'subject|re|event|appointment|activity|what|reason|service|visit|clinic',
    not: 'birth|born|dob|issued|printed|expires?|expiry|letter of|letter dated|dated|signed', where: 'at|in',
    tell: '(?:inform|remind|let you know|note|announce|confirm)\\w*[^.;:]{0,60}?\\bthat|invit\\w*(?: [^.;:]{2,40}?)? to(?: (?:attend|join us (?:for|at)))?|(?:looking forward|welcome) to|(?:reminder|remind\\w*)[^.;:]{0,20}? (?:of|about)|join us (?:for|at)|pleased to (?!invit|inform|announc|confirm|remind)\\w+',
    verb: 'will take place|takes? place|will be held|is being held|is held|will be|is|are|has been (?:booked|scheduled|arranged)(?: for)?|have been booked(?: for)?|is (?:booked|scheduled|due|planned)(?: for)?|starts?|begins?|will (?:start|begin)|has (?:been )?moved|we are holding|we will be holding|there will be|there is|we have|happening',
    lead: 'the|an?|that|and|also|your|you have(?: an?)?|our|reminder(?: of| that)?|please|to|there will be(?: an?)?|there is(?: an?)?|we will be holding(?: an?)?|we are holding(?: an?)?|we have(?: an?)?|of|for|is|will be', prep: 'on|the|by|before|from|for|until|at|in|of|this|next|to|no later than|and|day|dated|deadline',
    hello: 'dear|hi|hello|yours|kind regards|regards|sincerely|thank you|thanks|best wishes', stop: 'the of and to for on at is will be your with we you please',
  },
  pt: {
    months: ['janeiro|jan', 'fevereiro|fev', 'marco|mar', 'abril|abr', 'maio|mai', 'junho|jun', 'julho|jul', 'agosto|ago', 'setembro|set', 'outubro|out', 'novembro|nov', 'dezembro|dez'],
    days: [['domingos?', 'dom'], ['segundas?(?:-feiras?)?|2.? ?-?feira', 'seg'], ['tercas?(?:-feiras?)?|3.? ?-?feira', 'ter'], ['quartas?(?:-feiras?)?|4.? ?-?feira', 'qua'], ['quintas?(?:-feiras?)?|5.? ?-?feira', 'qui'], ['sextas?(?:-feiras?)?|6.? ?-?feira', 'sex'], ['sabados?', 'sab']],
    to: 'ao?(?: dia)?|ate(?: ao?| as)?|as', and: 'e', between: 'entre', of: 'd[eo]', every: 'todas as|todos os|cada|as', next: 'proxim[oa]|est[ea]|n[oa] proxim[oa]',
    today: 'hoje', tomorrow: 'amanha', after: 'depois de amanha',
    at: 'as|pelas|a partir das|desde as|ate as', from: 'das|entre as|de|da', pm: 'da tarde|da noite', am: 'da manha',
    date: 'data(?: e hora)?|dia|quando|datas', time: 'hora(?:rio)?(?: de (?:inicio|saida))?|saida|regresso|inicio', place: 'local|onde|morada|endereco|ponto de encontro', what: 'assunto|motivo|consulta|evento|atividade|actividade|marcacao|especialidade|o que|exame',
    not: 'nascimento|nascid[oa]|emissao|emitid[oa]|impress[oa]|validade|carta de|assinado', where: 'n[oa]s?|em',
    tell: '(?:inform\\w*|comunic\\w*|record\\w*|lembr\\w*|relembr\\w*|avis\\w*)[^.;:]{0,60}?\\bque|convid\\w*[^.;:]{0,50}? (?:para|a)(?: [oa]s?)?|temos o prazer de (?!convid|inform|comunic|anunc)\\w+',
    verb: 'tera lugar|terao lugar|realiza-se|realizar-se-a|vai realizar-se|sera realizad[oa]|decorre|decorrera|sera|serao|e|sao|esta marcad[oa](?: para)?|foi marcad[oa](?: para)?|esta agendad[oa](?: para)?|comeca|tem inicio|ha|havera|temos|teremos|vamos',
    lead: 'o|a|os|as|um|uma|que|e|tambem|tem(?: uma?)?|a sua|o seu|sua|seu|lembrete(?: de| da)?|havera|ha|nao se esqueca d[aoe]|para|d[aoe]', prep: 'o|a|no|na|de|do|da|em|para|dia|dias|antes|antes d[eo]|ate|ate ao?|ate ao? dia|desde|proxim[oa]|n[oa] proxim[oa]|dos dias|nos dias|e|ao|com data|se',
    hello: 'car[oa]s?|exm\\w*|ola|bom dia|boa tarde|cumprimentos|com os melhores|atenciosamente|obrigad[oa]|encarregados', stop: 'os as com em e no na ao dos das nao uma para que sera um pelas do da',
  },
  nl: {
    months: ['januari|jan', 'februari|feb', 'maart|mrt', 'april|apr', 'mei', 'juni|jun', 'juli|jul', 'augustus|aug', 'september|sept|sep', 'oktober|okt', 'november|nov', 'december|dec'],
    days: [['zondagen|zondag', 'zo'], ['maandagen|maandag', 'ma'], ['dinsdagen|dinsdag', 'di'], ['woensdagen|woensdag', 'wo'], ['donderdagen|donderdag', 'do'], ['vrijdagen|vrijdag', 'vr'], ['zaterdagen|zaterdag', 'za']],
    to: 'tot(?: en met)?|t/m|tm', and: 'en', between: 'tussen', of: 'van', every: 'elke|iedere', next: 'aanstaande|volgende|deze|komende',
    today: 'vandaag|vanavond', tomorrow: 'morgen(?!s)', after: 'overmorgen',
    at: 'om|vanaf|tegen|tot', from: 'van|tussen', pm: '\'s middags|\'s avonds|in de middag|in de avond', am: '\'s ochtends|\'s morgens|in de ochtend',
    date: 'datum(?: en tijd)?|wanneer|dag|data', time: 'tijd(?:stip|en)?|aanvang|vertrek|terugkomst|start|inloop', place: 'plaats|waar|locatie|adres|verzamelpunt|lokaal', what: 'onderwerp|betreft|afspraak|activiteit|wat|reden|specialisme|evenement',
    not: 'geboortedatum|geboren|geb|afgedrukt|geldig tot|brief van|ondertekend', where: 'in|op|bij',
    tell: '(?:laten [^.;:]{0,20}?weten|herinner\\w*|deel\\w* [^.;:]{0,20}?mee|meld\\w*|informeren)[^.;:]{0,50}?\\bdat|nodigen [^.;:]{2,40}? uit voor|uitnodiging voor|herinnering(?: aan| voor)?|van harte welkom (?:op|bij)',
    verb: 'vindt plaats|vindt|vinden|is|zijn|wordt gehouden|wordt|worden|begint|start|staat gepland|is gepland|houden we|hebben we|organiseren we|gaan we|gaat|er is',
    lead: 'wilt u|wil je|de|het|een|dat|en|ook|er is(?: een)?|u heeft(?: een)?|je hebt(?: een)?|bevestigen wij(?: uw)?|uw|jouw|onze|voor|is|wordt|graag|wij|we', prep: 'op|de|het|van|voor|uiterlijk|uiterlijk op|vanaf|tot|om|in|aanstaande|volgende|deze|en|plaats|dag',
    hello: 'beste|geachte|hallo|hoi|met vriendelijke groet\\w*|vriendelijke groet\\w*|groet\\w*|bedankt|alvast bedankt', stop: 'de het een van voor op en met is wordt om uur bij naar wij u graag',
  },
  da: {
    months: ['januar|jan', 'februar|feb', 'marts|mar', 'april|apr', 'maj', 'juni|jun', 'juli|jul', 'august|aug', 'september|sept|sep', 'oktober|okt', 'november|nov', 'december|dec'],
    days: [['sondage|sondag', 'son'], ['mandage|mandag', 'man'], ['tirsdage|tirsdag', 'tirs|tir'], ['onsdage|onsdag', 'ons'], ['torsdage|torsdag', 'tors|tor'], ['fredage|fredag', 'fre'], ['lordage|lordag', 'lor']],
    to: 'til(?: og med)?|t\\.?o\\.?m\\.?', and: 'og', between: 'mellem', of: 'i', every: 'hver', next: 'naste|pa|denne|forstkommende|kommende',
    today: 'i dag|i aften', tomorrow: 'i morgen', after: 'i overmorgen',
    at: 'kl\\.?|klokken|fra kl\\.?|ved', from: 'fra|mellem', pm: 'om eftermiddagen|om aftenen|eftermiddag|aften', am: 'om morgenen|om formiddagen',
    date: 'dato(?: og tid)?|hvornar|dag|datoer', time: 'tid(?:spunkt)?|klokkeslat|klokken|kl|afgang|hjemkomst|start', place: 'sted|hvor|adresse|modested|lokale', what: 'emne|vedr(?:orende)?|aftale|aktivitet|hvad|arsag|arrangement|undersogelse|begivenhed',
    not: 'fodselsdato|fodt|udskrevet|gyldig til|brev af|underskrevet', where: 'i|pa|hos|ved',
    tell: '(?:minder|informer\\w*|oplys\\w*|gor opmarksom|meddel\\w*)[^.;:]{0,50}?\\bat|inviter\\w*[^.;:]{0,40}? til|indbyd\\w*[^.;:]{0,40}? til|indkald\\w*[^.;:]{0,40}? til|invitation til|pamindelse om|husk',
    verb: 'finder sted|afholdes|afholder vi|holdes|holder vi|er|bliver|begynder|starter|foregar|er planlagt(?: til)?|har vi|tager vi|der er',
    lead: 'sa er der|den|det|de|en|et|at|og|ogsa|der er(?: en| et)?|du har(?: en)?|din|dit|jeres|vores|til|er|vi|i har(?: en| et)?', prep: 'den|d\\.?|pa|fra|til|senest|senest den|inden|for|om|i|naste|og|dag|der|fra og med',
    hello: 'kare|hej|med venlig hilsen|venlig hilsen|de bedste hilsner|mange hilsner|hilsen|tak', stop: 'og i den det til for pa er med kl af vi der jeres at som',
  },
  pl: {
    months: ['stycznia|styczen|sty', 'lutego|luty|lut', 'marca|marzec|mar', 'kwietnia|kwiecien|kwi', 'maja|maj', 'czerwca|czerwiec|cze', 'lipca|lipiec|lip', 'sierpnia|sierpien|sie', 'wrzesnia|wrzesien|wrz', 'pazdziernika|pazdziernik|paz', 'listopada|listopad|lis', 'grudnia|grudzien|gru'],
    days: [['niedziel[aei]', 'niedz|nd'], ['poniedzialek|poniedzialku|poniedzialki', 'pon|pn'], ['wtorek|wtorku|wtorki', 'wt'], ['srod[aey]', 'sr'], ['czwartek|czwartku|czwartki', 'czw|cz'], ['piatek|piatku|piatki', 'pt'], ['sobot[aey]', 'sob|sb']],
    to: 'do(?: godz\\.?| dnia)?', and: 'i|oraz', between: 'miedzy|pomiedzy', of: '', every: 'w kazd[yae]|kazd[yae]|we?(?= \\w+ki\\b)|co', next: 'najblizsz[yae]|w najblizsz[yae]|przyszl[yae]|w przyszl[yae]|t[ea]n?',
    today: 'dzis(?:iaj)?', tomorrow: 'jutro', after: 'pojutrze',
    at: 'o godz(?:\\.|inie)?|o|godz(?:\\.|inie|ina)?|od godz(?:\\.|iny)?|od|do godz(?:\\.|iny)?|g\\.', from: 'od(?: godz\\.?| godziny)?|miedzy|w godz(?:\\.|inach)?|godz\\.?', pm: 'po poludniu|wieczorem', am: 'rano',
    date: 'data(?: i godzina)?|kiedy|dzien|termin(?: wizyty)?|daty', time: 'godzina|godz|godziny|czas|wyjazd|powrot|rozpoczecie|zbiorka', place: 'miejsce|gdzie|adres|sala|gabinet|miejsce zbiorki', what: 'temat|dotyczy|wizyta|wydarzenie|co|powod|badanie|sprawa',
    not: 'urodzenia|urodz\\w*|ur|wydruku|wystawieni[ae]|waznosci|wazn[ey] do|pismo z|podpisano', where: 'w|we|na|przy',
    tell: '(?:informuje\\w*|przypomin\\w*|zawiadami\\w*|oglasza\\w*)[^.;:]{0,60}?\\bze|zaprasza\\w*[^.;:]{0,40}? na|zaproszenie na|(?:przypominamy|przypomnienie) o',
    verb: 'ktor[aeyi]|odbedzie sie|odbeda sie|odbywa sie|odbywaja sie|odbywaja|jest|sa|bedzie|beda|rozpocznie sie|rozpoczyna sie|zaczyna sie|zostal[ao]? umowion[ay]|zostal[ao]? zaplanowan[ay]|jest zaplanowan[ay]|mamy|organizujemy|jedziemy|planowan[ayie]+',
    lead: 'ze|i|oraz|takze|masz|ma pan(?:i)?|maja panstwo|twoja|twoj|nasz[ae]?|na|o|przypomnienie:?|jest|bedzie|prosimy o|prosimy', prep: 'w|we|dnia|dniu|w dniu|w dniach|dniach|do|do dnia|od|od dnia|na|przed|najpozniej|najpozniej do|o|z|i|najblizsz[yae]|sie|w terminie|termin',
    hello: 'szanown\\w*|drodzy|drogi|dzien dobry|z powazaniem|pozdrawiam\\w*|z wyrazami|dziekuj\\w*|rodzice', stop: 'w z na do i dla sie o jest godz oraz przy ze dnia prosimy od nie',
  },
  de: {
    months: ['januar|janner|jan', 'februar|feb', 'marz|maerz|mrz', 'april|apr', 'mai', 'juni|jun', 'juli|jul', 'august|aug', 'september|sept|sep', 'oktober|okt', 'november|nov', 'dezember|dez'],
    days: [['sonntags?', 'so'], ['montags?', 'mo'], ['dienstags?', 'di'], ['mittwochs?', 'mi'], ['donnerstags?', 'do'], ['freitags?', 'fr'], ['samstags?|sonnabends?', 'sa']],
    to: 'bis(?: zum| einschlieslich)?', and: 'und', between: 'zwischen', of: '', every: 'jeden|jede[mrn]?|immer', next: 'nachste[nr]?|kommende[nr]?|diese[nr]?',
    today: 'heute', tomorrow: 'morgen(?!s)', after: 'ubermorgen',
    at: 'um|ab|gegen|bis', from: 'von|zwischen', pm: 'nachmittags?|abends?|am nachmittag|am abend', am: 'morgens|vormittags?|am vormittag|am morgen|fruh',
    date: 'datum(?: und uhrzeit)?|wann|tag|termin', time: 'uhrzeit|zeit|beginn|abfahrt|ruckkehr|einlass|start|ankunft', place: 'ort|wo|treffpunkt|adresse|raum|veranstaltungsort', what: 'betreff|anlass|thema|was|veranstaltung|grund|untersuchung|behandlung',
    not: 'geburtsdatum|geboren|geb|gedruckt|ausgestellt|erstellt|gultig bis|schreiben vom|unterschrieben', where: 'im|in|am|bei|beim|auf|an',
    tell: '(?:hiermit )?bestatigen wir(?: ihnen)?(?: ihre?n?)?|(?:informier\\w*|erinner\\w*|teil\\w* [^.;:]{0,20}?mit|weisen [^.;:]{0,30}?hin|mitteilen)[^.;:]{0,60}?,? \\bdas[s]?|(?:laden|lade)\\b[^.;:]{0,50}? z(?:u[mr]?) |einladung zu[mr]?|erinnerung(?: an)?|willkommen (?:zu[mr]?|beim)|wir freuen uns auf',
    verb: 'findet statt|finden statt|findet|finden|ist|sind|wird|werden|beginnt|beginnen|startet|ist geplant|haben wir|veranstalten wir|feiern wir|fahren wir|es gibt|gibt es|wurde vereinbart|statt',
    lead: 'der|die|das|den|dem|ein|eine[nr]?|dass|und|auch|sie haben(?: einen?)?|du hast(?: einen?)?|ihr(?:e[nr]?)?|unser(?:e[nr]?)?|zu[mr]?|fur|es gibt|ist|wir|bitte|statt', prep: 'am|den|dem|der|vom|von|bis|bis zum|zum|spatestens|spatestens am|spatestens bis(?: zum)?|ab|ab dem|vor|vor dem|im|um|fur|nachste[nr]?|kommende[nr]?|und|dieses?|tag|statt',
    hello: 'liebe\\w*|sehr geehrte\\w*|hallo|guten tag|mit freundlichen grusen|freundliche gruse|viele gruse|herzliche gruse|gruse|vielen dank|danke', stop: 'der die das und am um uhr mit fur von im ist wir bitte sie den findet zum',
  },
  ca: {
    months: ['gener|gen', 'febrer|febr|feb', 'marc', 'abril|abr', 'maig', 'juny', 'juliol|jul', 'agost|ag', 'setembre|set', 'octubre|oct', 'novembre|nov', 'desembre|des'],
    days: [['diumenges?', 'dg'], ['dilluns', 'dl'], ['dimarts', 'dt'], ['dimecres', 'dc'], ['dijous', 'dj'], ['divendres', 'dv'], ['dissabtes?', 'ds']],
    to: 'al?(?: dia)?|fins(?: al?| a les?)?', and: 'i', between: 'entre', of: 'del?|d\'', every: 'cada|tots els|els', next: 'proper|propera|vinent|aquest',
    today: 'avui', tomorrow: 'dema(?!s)', after: 'dema passat',
    at: 'a les?|cap a les?|des de les?|a partir de les?|a la|fins a les?', from: 'de les?|des de les?|entre les?|de', pm: 'de la tarda|del vespre|de la nit|del migdia', am: 'del mati|de la matinada',
    date: 'data(?: i hora)?|dia|quan|dates', time: 'hora(?:ri)?(?: d\'inici)?|sortida|tornada|inici', place: 'lloc|on|adreca|ubicacio|punt de trobada', what: 'assumpte|motiu|cita|activitat|esdeveniment|visita|especialitat|que|prova',
    not: 'naixement|nascu[td]a?|emissio|expedicio|impres|caduca|carta del?|signat', where: 'al?s?(?: la)?|en',
    tell: '(?:inform\\w*|comunic\\w*|record\\w*|avis\\w*|anunci\\w*)[^.;:]{0,60}?\\bque|convid\\w*[^.;:]{0,40}? (?:al?s?|a la|a l\')|convoc\\w*[^.;:]{0,40}? (?:al?s?|a la|a l\')|us recordem|ens complau (?!convid|inform|comunic|convoc|anunc)\\w+',
    verb: 'tindra lloc|tindran lloc|se celebrara|celebrarem|es fara|es faran|farem|es realitzara|sera|seran|es|son|esta previst[a]?|comenca|comencara|es fan|es fa|hi ha|hi haura|tenim|tindrem|anirem|ha estat programad[oa]',
    lead: 'el|la|els|les|l\'|un|una|que|i|tambe|te(?:ns)?(?: una?)?|teniu(?: una?)?|la seva|el seu|recordatori(?: de)?|hi haura|hi ha|sera|a|al|de|del|per(?: a)?', prep: 'el|la|els|les|del?|al?|en|per|per al?|dia|dies|abans|abans del?|fins|fins al?|des del?|proper|aquest|i|es|data limit|a partir',
    hello: 'benvolgu\\w*|estimad\\w*|hola|bon dia|bona tarda|atentament|salutacions|cordialment|una abracada|gracies|families', stop: 'els les amb per i dels fins es una al hi ha del el vostre us que',
  },
  fr: {
    months: ['janvier|janv|jan', 'fevrier|fevr|fev', 'mars', 'avril|avr', 'mai', 'juin', 'juillet|juil', 'aout', 'septembre|sept|sep', 'octobre|oct', 'novembre|nov', 'decembre|dec'],
    days: [['dimanches?', 'dim'], ['lundis?', 'lun'], ['mardis?', 'mar'], ['mercredis?', 'mer'], ['jeudis?', 'jeu'], ['vendredis?', 'ven'], ['samedis?', 'sam']],
    to: 'au|a|jusqu\'(?:au|a)', and: 'et', between: 'entre', of: '', every: 'tous les|chaque|les?', next: 'prochain|ce',
    today: 'aujourd\'hui|ce soir', tomorrow: 'demain', after: 'apres-demain',
    at: 'a|des|a partir de|vers|jusqu\'a', from: 'de|entre|des', pm: 'de l\'apres-midi|du soir|apres-midi|soir', am: 'du matin|matin',
    date: 'date(?: et heure)?|jour|quand|dates', time: 'heures?(?: de (?:debut|depart|rendez-vous|convocation))?|horaires?|depart|retour|debut|accueil', place: 'lieu(?: de rendez-vous)?|ou|adresse|salle|point de rendez-vous', what: 'objet|motif|rendez-vous|evenement|activite|consultation|specialite|examen|quoi|service',
    not: 'naissance|nee?|edite|imprime|emission|delivre|expire|expiration|signe|courrier du|facture du', where: 'au(?! matin)|aux|a|dans|en|chez|sur',
    tell: '(?:inform\\w*|rappel\\w*|signal\\w*|annonc\\w*)[^.;:]{0,60}?\\bqu(?:e|(?=\'))|(?:invit\\w*|convi\\w*|convoqu\\w*)(?: [^.;:]{2,40}?)? (?:aux?|a)|rappel(?: de| du)|(?:avons le plaisir|sommes heureux) de (?:vous )?(?!invit|inform|annonc|convi)\\w+',
    verb: 'aura lieu|auront lieu|a lieu|ont lieu|se fera|se feront|se tiendra|se tiendront|se deroulera|se derouleront|est prevue?|sont prevue?s|est fixee?|est confirmee?|sera|seront|est|sont|commence(?:nt|ra|ront)?|debute(?:nt|ra|ront)?|reprend(?:ra|ront)?|il y aura|il y a|nous organisons|nous aurons|nous avons',
    lead: 'le|la|les|un|une|que|et|aussi|egalement|vous avez(?: une?)?|votre|vos|notre|nos|rappel(?: de| du)?|il y aura|il y a|sera|est|a|aux?|de|du|des|pour|ne pas oublier|n\'oubliez pas|merci de', prep: 'le|la|les|du|de|des|au|a|en|pour|jours?|avant|jusqu\'aux?|jusqu\'a|a partir|prochain|ce|cette|et|en date|date limite|se',
    hello: 'cher\\w*|bonjour|bonsoir|madame|monsieur|mesdames|messieurs|cordialement|bien cordialement|salutations|merci|sincerement|familles', stop: 'les le la des du aux est sera une pour avec dans vous votre nous que sur et au avant',
  },
  it: {
    months: ['gennaio|genn|gen', 'febbraio|febbr|feb', 'marzo|mar', 'aprile|apr', 'maggio|mag', 'giugno|giu', 'luglio|lug', 'agosto|ago', 'settembre|sett|set', 'ottobre|ott', 'novembre|nov', 'dicembre|dic'],
    days: [['domeniche|domenica', 'dom'], ['lunedi', 'lun'], ['martedi', 'mar'], ['mercoledi', 'mer'], ['giovedi', 'gio'], ['venerdi', 'ven'], ['sabati|sabato', 'sab']],
    to: 'al|alle|all(?=\')|a|fino al(?:le)?|sino al(?:le)?', and: 'ed?', between: 'tra|fra', of: 'di|del', every: 'ogni|tutti i|tutte le|il?|la', next: 'prossim[oa]|quest[oa]',
    today: 'oggi|stasera', tomorrow: 'domani', after: 'dopodomani',
    at: 'alle(?: ore)?|all\'|ore|dalle(?: ore)?|verso le|entro le|fino alle|a partire dalle', from: 'dalle(?: ore)?|tra le|fra le|ore', pm: 'del pomeriggio|di sera|di pomeriggio|pomeriggio|sera', am: 'del mattino|di mattina|mattina',
    date: 'data(?: e ora)?|giorno|quando|date', time: 'ora(?:rio)?(?: di (?:inizio|partenza|ritrovo))?|ore|partenza|ritorno|inizio|ritrovo', place: 'luogo|dove|sede|indirizzo|punto di ritrovo|aula', what: 'oggetto|motivo|visita|appuntamento|evento|attivita|prestazione|specialita|esame|cosa|reparto|ambulatorio',
    not: 'nascita|nat[oa] il|rilasciat[oa]|emissione|stampat[oa]|scadenza tessera|lettera del|prot', where: 'in|presso|nell(?=\')|nell[ao]|nel|alla|all(?=\')|al|a|da|dal',
    tell: '(?:inform\\w*|comunic\\w*|ricord\\w*|avvis\\w*)[^.;:]{0,60}?\\bche|(?:invit\\w*|convoc\\w*)(?: [^.;:]{2,40}?)? (?:all[ao]?|al|a|per)|promemoria(?: per| di)|siamo lieti di (?!invit|inform|comunic|annunc)\\w+',
    verb: 'avra luogo|avranno luogo|si terra|si terranno|si tiene|si tengono|si svolgera|si svolgeranno|si svolge|si svolgono|e previst[oa]|sono previst[ie]|e fissat[oa]|e confermat[oa]|e stat[oa] (?:fissat|prenotat|programmat)[oa]|sara|saranno|e|sono|inizia|iniziano|iniziera|inizieranno|comincia|cominciano|c\'e|ci sara|ci saranno|abbiamo|avremo',
    lead: 'il|lo|la|i|gli|le|un|uno|una|che|e|anche|hai?(?: una?)?|su[oa]|tu[oa]|nostr[oa]|promemoria(?: di| per)?|ci sara|sara|a|al|all[ao]?|del|dell[ao]?|di|per|(?:[lv]i|le|ti) ricordiamo|si ricorda|si prega di', prep: 'il|lo|la|i|gli|le|di|del|dal|dalle|al|alle|a|in|per|giorn[oi]|nei|nel|nella|entro|non oltre|prima|fino|prossim[oa]|questo|ed?|in data|scadenza|si|ore',
    hello: 'gentil\\w*|car[oaie]|buongiorno|buonasera|ciao|cordiali|cordialmente|distinti|saluti|un saluto|grazie|egregi\\w*|spett\\w*|famiglie', stop: 'il lo gli di del della che per con una sono si alle dal nel sara e non al i ore presso',
  },
});
