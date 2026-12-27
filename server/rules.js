// Icon/colour rules and calendar-kind normalisation (pure functions; unit-tested).
import { fold } from './lib/text.js';
import { t } from './core/lib/i18n.js';
import { keywordMatches } from './lib/keywords.js';

export const KIND_EMOJI = { airbnb: '🏠', birthdays: '🎂', holidays: '🎉' };

// Keyword matching (whole words for short keywords) lives in lib/keywords.js, shared with the admin preview.
export { keywordMatches };

// Google public holiday feeds append "To hide observances, go to … > Holidays in Portugal" to every observance,
// which would otherwise match the "holiday" (vacation) keyword.
const BOILERPLATE_RE = /to hide observances[\s\S]*$/i;
export const cleanDescription = (d) => String(d ?? '').replace(BOILERPLATE_RE, '');

/** First rule (in order) whose keywords match title + description, or null. */
export function matchRule(rules, title, description = '') {
  const text = fold(`${title ?? ''}\n${cleanDescription(description)}`);
  for (const r of rules || []) {
    if ((r.match || []).some((k) => keywordMatches(text, k))) return r;
  }
  return null;
}

/** Emoji: rule > source.emoji > kind default > ''. Color: rule.color > source.color. */
export function decorate(rules, source, title, description) {
  const rule = matchRule(rules, title, description);
  return {
    emoji: (rule && rule.emoji) || source.emoji || KIND_EMOJI[source.kind] || '',
    color: (rule && rule.color) || source.color,
    rule,
  };
}

const BIRTHDAY_PREFIX_RE = /^\s*(?:feliz\s+)?(?:cumplea[ñn]os|cumple|cumpleanos|birthday|b-?day|anivers[aá]rio|aniversario|aniversari|verjaardag|jarig|fødselsdag|geburtstag|(?:joyeux\s+)?anniversaire|(?:buon\s+)?compleanno)\b\s*(?:(?:del?|do|da|of|van|for|von|du|di|della|dello)\s+|d['’](?:(?:en|na)\s+)?|dell['’])?[:\-–·]?\s*/iu;
// Polish puts the name after "Urodziny" in the genitive ("Urodziny Ani"), so the word only goes when a separator follows
// it ("Urodziny: Ania", "Urodziny - Ania").
const BIRTHDAY_PREFIX_PL_RE = /^\s*urodziny\s*[:\-–·]\s*/iu;
const BIRTHDAY_SUFFIX_RE = /^(.+?)(?:'s|’s|'|’)?\s+(?:birthday|b-?day|cumple(?:años)?|anivers[aá]rio|verjaardag|(?:is\s+)?jarig|fødselsdag|geburtstag)\s*$/iu;

/** "MARÍA LÓPEZ" → "María López" (all-caps titles are much wider on screen). Short words stay lowercase. */
export function unshout(title) {
  const letters = title.replace(/[^\p{L}]/gu, '');
  if (letters.length < 4 || letters !== letters.toUpperCase() || letters === letters.toLowerCase()) return title;
  return title.toLowerCase().replace(/(^|[\s\-/(·])(\p{L})(\p{L}*)/gu, (m, sep, a, rest, off) =>
    (off > 0 && rest.length < 3 && /^(de|do|da|y|e|o|a|van|der|den|het|ten|ter|von|und|zu|du|et|le|la|di|il)$/.test(a + rest)) ? m : sep + a.toUpperCase() + rest);
}

/**
 * Display title clean-up: un-shout ALL-CAPS titles and, when the emoji already says it (🎂 rules or
 * birthday-kind sources), drop the redundant "Cumple de"/"Birthday" words so only the name remains.
 * `birthdayNames: false` (config birthdays.tidyTitles off) keeps the birthday words: only the un-shouting is left.
 * Returns { title, why }: why = 'birthday' (the birthday words went), 'caps' (only un-shouted) or null (unchanged).
 */
export function tidyTitleWhy(title, { rule, source, emoji, birthdayNames = true } = {}) {
  // (one space between words: the expressions below try every space of a run)
  const raw = String(title ?? '').trim().replace(/\s+/g, ' ');
  let out = unshout(raw);
  const caps = out !== raw;
  const isBirthday = emoji === '🎂' || source?.kind === 'birthdays' || (rule && rule.emoji === '🎂');
  let birthday = false;
  if (isBirthday && birthdayNames) {
    const before = out;
    const stripped = out.replace(BIRTHDAY_PREFIX_RE, '').replace(BIRTHDAY_PREFIX_PL_RE, '');
    if (stripped !== out && /\p{L}/u.test(stripped)) out = stripped;
    else {
      const m = BIRTHDAY_SUFFIX_RE.exec(out);
      if (m && /\p{L}/u.test(m[1])) out = m[1];
    }
    out = out.charAt(0).toUpperCase() + out.slice(1);
    birthday = out !== before;
  }
  return { title: out, why: birthday ? 'birthday' : caps ? 'caps' : null };
}

export function tidyTitle(title, opts = {}) {
  return tidyTitleWhy(title, opts).title;
}

const BLOCKED_RE = /not available|unavailable|no disponible|indispon[ií]vel|bloque|blocked|closed|cerrado|fechado|niet beschikbaar|geblokkeerd|gesloten|ikke tilgængelig|ikke ledig|blokeret|niedostępn|zablokowan|nicht verf[üu]gbar|blockiert|gesperrt|tancat|bloquejat|indisponible|fermé|non disponibile|occupato|chiuso|bloccato/i;
const KEYWORD_RE = /\b(airbnb|reserved|reservation|reserva(?:do|da)?|booking(?:\.com)?|booked|vrbo|check[- ]?in|stay|reservering|gereserveerd|boeking|geboekt|reserveret|booket|rezerwacja|zarezerwowan[eya]|reserviert|reservierung|buchung|gebucht|reservat|r[ée]servation|r[ée]serv[ée]e?(?![\p{L}\p{N}])|prenotazione|prenotato)(?![\p{L}\p{N}])/giu;
const GUEST_LINE_RE = /^[^\S\r\n\u2028\u2029]*(?:guest(?:\s*name)?|hu[eé]sped(?:es)?|h[oó]spede|name|nombre|nome|cliente|gast(?:en)?|naam|gæst(?:er)?|navn|go[śs][ćc]|go[śs]cie|imi[ęe]|g[äa]ste|hostes?|nom|voyageurs?|invit[ée]s?|clients?|ospit[ei])\s*[:=-]\s*(\S.*)$/im;

/**
 * Normalise Airbnb / vacation-rental titles: "Reserved" → "Reserva", "Airbnb (Not available)" → "No disponible",
 * keeping the guest name when the feed provides it (in the title or a "Guest: …" description line).
 * Returns { title, blocked }.
 */
const LEADING_EMOJI_RE = /^\s*((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\uFE0F|\u200D\p{Extended_Pictographic}|\p{Regional_Indicator})*)\s*/u;

const icons = (n, em, max = 4) => (n <= 0 ? '' : n <= max ? em.repeat(n) : `${em}×${n}`);

/** "Adultos: 2 / Niños: 1 / Bebés: 0 / Mascotas: 1" lines in an AL-app event description (any of es/en/pt/nl/da/pl/de/ca/fr/it). */
export function guestBreakdown(description) {
  const d = String(description ?? '');
  const num = (re) => { const m = re.exec(d); return m ? Number(m[1]) : null; };
  return {
    adults: num(/^[^\S\r\n\u2028\u2029]*(?:adultos|adults|volwassenen|voksne|doro[śs]li|erwachsene|adultes|adulti)\s*:\s*(\d+)/im),
    children: num(/^[^\S\r\n\u2028\u2029]*(?:ni[ñn]os|children|crian[çc]as|kinderen|børn|dzieci|kinder|nens|enfants|bambini)\s*:\s*(\d+)/im),
    infants: num(/^[^\S\r\n\u2028\u2029]*(?:beb[eé]s|infants|baby['’]?s|babyer|niemowl[ęe]ta|kleinkinder|nadons|b[ée]b[ée]s|neonati)\s*:\s*(\d+)/im),
    pets: num(/^[^\S\r\n\u2028\u2029]*(?:mascotas|pets|animais|huisdieren|kæledyr|zwierz[ęe]ta|haustiere|mascotes|animaux|animali)\s*:\s*(\d+)/im),
  };
}

/**
 * Guest counts as icons (format used by some property-management tools): "4p+1m" (p = personas, m = mascotas) → "🧑🧑🧑🧑 🐶". When the description
 * carries the breakdown (Adultos/Niños/Bebés), adults 🧑🏻, children 🧒🏻 and babies 👶🏻 (light skin tone) are told apart.
 * More than 4 of a kind → "🧑×6".
 */
export function petsToEmoji(text, description = '') {
  const b = guestBreakdown(description);
  const people = b.adults != null
    ? [icons(b.adults, '🧑🏻'), icons(b.children ?? 0, '🧒🏻'), icons(b.infants ?? 0, '👶🏻')].filter(Boolean).join(' ')
    : null;
  return String(text)
    .replace(/\s+/g, ' ')
    .replace(/\b(\d+)\s*p\b/gi, (_, n) => people ?? icons(Number(n), '🧑🏻'))
    .replace(/\s*\+?\s*\b(\d+)\s*m\b/gi, (_, n) => { const k = icons(Number(n), '🐶', 3); return k ? ' ' + k : ''; })
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeAirbnbTitle(title, description, lang) {
  let raw = String(title ?? '').trim().replace(/\s+/g, ' ');
  if (BLOCKED_RE.test(raw)) return { title: t('blocked', lang), blocked: true, emoji: '' };
  // Some property-management tools already format titles as "🏠 Guest Name - 2p" / "🚪 Guest Name":
  // keep their emoji as the event emoji and the rest of the title verbatim.
  const em = LEADING_EMOJI_RE.exec(raw);
  const emoji = em ? em[1] : '';
  if (em) raw = raw.slice(em[0].length).trim();
  if (emoji && raw && !KEYWORD_RE.test(raw)) {
    KEYWORD_RE.lastIndex = 0;
    return { title: petsToEmoji(raw.replaceAll(' - ', ' · '), description).slice(0, 120), blocked: false, emoji };
  }
  KEYWORD_RE.lastIndex = 0;
  let guest = '';
  const m = GUEST_LINE_RE.exec(String(description ?? ''));
  if (m && /\p{L}/u.test(m[1])) guest = m[1].trim();
  if (!guest) {
    guest = raw
      .replace(KEYWORD_RE, ' ')
      .replace(/\b(HM[A-Z0-9]{6,}|[A-Z0-9]{10,})\b/g, ' ') // confirmation codes
      .replace(/\(\s*\)|\[\s*\]/g, ' ')
      .replace(/^[\s:·|/,\u2013\u2014-]+|(?<![\s:·|/,\u2013\u2014-])[\s:·|/,\u2013\u2014-]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  guest = guest.replace(/https?:\/\/\S+/g, '').trim().slice(0, 60);
  const base = t('reservation', lang);
  return { title: guest && /\p{L}/u.test(guest) ? `${base} · ${guest}` : base, blocked: false, emoji };
}

// Google's public holiday ICS feeds ignore the language prefix and always return English titles.
// Translate the common ones (Portugal, Spain, the Netherlands, Belgium, Denmark, Poland, Germany, France, Italy and general; Catalan too) for
// holiday-kind sources. Columns: [es, pt, nl, da, pl, de, ca, fr, it].
const HOLIDAYS = {
  "new year's day": ['Año Nuevo', 'Ano Novo', 'Nieuwjaarsdag', 'Nytårsdag', 'Nowy Rok', 'Neujahr', "Cap d'Any", 'Jour de l’An', 'Capodanno'],
  "new year's eve": ['Nochevieja', 'Véspera de Ano Novo', 'Oudejaarsavond', 'Nytårsaften', 'Sylwester', 'Silvester', "Nit de Cap d'Any", 'Saint-Sylvestre', 'San Silvestro'],
  'carnival': ['Carnaval', 'Carnaval', 'Carnaval', 'Fastelavn', 'Karnawał', 'Karneval', 'Carnaval', 'Carnaval', 'Carnevale'],
  'carnival / shrove tuesday / pancake day': ['Carnaval', 'Carnaval', 'Carnaval', 'Fastelavn', 'Karnawał', 'Karneval', 'Carnaval', 'Mardi gras', 'Martedì grasso'],
  'shrove tuesday': ['Martes de Carnaval', 'Terça-feira de Carnaval', 'Vastenavond', 'Fastelavnstirsdag', 'Ostatki', 'Faschingsdienstag', 'Dimarts de Carnaval', 'Mardi gras', 'Martedì grasso'],
  'good friday': ['Viernes Santo', 'Sexta-feira Santa', 'Goede Vrijdag', 'Langfredag', 'Wielki Piątek', 'Karfreitag', 'Divendres Sant', 'Vendredi saint', 'Venerdì Santo'],
  'maundy thursday': ['Jueves Santo', 'Quinta-feira Santa', 'Witte Donderdag', 'Skærtorsdag', 'Wielki Czwartek', 'Gründonnerstag', 'Dijous Sant', 'Jeudi saint', 'Giovedì Santo'],
  'easter sunday': ['Domingo de Pascua', 'Domingo de Páscoa', 'Eerste paasdag', 'Påskedag', 'Wielkanoc', 'Ostersonntag', 'Diumenge de Pasqua', 'Pâques', 'Pasqua'],
  'easter monday': ['Lunes de Pascua', 'Segunda-feira de Páscoa', 'Tweede paasdag', '2. påskedag', 'Poniedziałek Wielkanocny', 'Ostermontag', 'Dilluns de Pasqua', 'Lundi de Pâques', 'Lunedì dell’Angelo'],
  'liberty day': ['Día de la Libertad', 'Dia da Liberdade', 'Dag van de Vrijheid', 'Frihedsdagen', 'Dzień Wolności', 'Tag der Freiheit', 'Dia de la Llibertat', 'Jour de la Liberté', 'Festa della Libertà'],
  'labor day': ['Día del Trabajo', 'Dia do Trabalhador', 'Dag van de Arbeid', 'Arbejdernes kampdag', 'Święto Pracy', 'Tag der Arbeit', 'Dia del Treball', 'Fête du Travail', 'Festa del Lavoro'],
  'labour day': ['Día del Trabajo', 'Dia do Trabalhador', 'Dag van de Arbeid', 'Arbejdernes kampdag', 'Święto Pracy', 'Tag der Arbeit', 'Dia del Treball', 'Fête du Travail', 'Festa del Lavoro'],
  'portugal day': ['Día de Portugal', 'Dia de Portugal', 'Dag van Portugal', 'Portugals nationaldag', 'Dzień Portugalii', 'Portugals Nationalfeiertag', 'Dia de Portugal', 'Fête du Portugal', 'Festa del Portogallo'],
  'corpus christi': ['Corpus Christi', 'Corpo de Deus', 'Sacramentsdag', 'Kristi legemsfest', 'Boże Ciało', 'Fronleichnam', 'Corpus', 'Fête-Dieu', 'Corpus Domini'],
  'assumption of mary': ['Asunción de la Virgen', 'Assunção de Nossa Senhora', 'Maria-Tenhemelopneming', 'Marias himmelfart', 'Wniebowzięcie NMP', 'Mariä Himmelfahrt', "L'Assumpció", 'Assomption', 'Ferragosto'],
  'assumption day': ['Asunción de la Virgen', 'Assunção de Nossa Senhora', 'Maria-Tenhemelopneming', 'Marias himmelfart', 'Wniebowzięcie NMP', 'Mariä Himmelfahrt', "L'Assumpció", 'Assomption', 'Ferragosto'],
  'republic day': ['Día de la República', 'Implantação da República', 'Dag van de Republiek', 'Republikkens dag', 'Dzień Republiki', 'Tag der Republik', 'Dia de la República', 'Fête de la République', 'Festa della Repubblica'],
  "all saints' day": ['Todos los Santos', 'Dia de Todos os Santos', 'Allerheiligen', 'Allehelgensdag', 'Wszystkich Świętych', 'Allerheiligen', 'Tots Sants', 'Toussaint', 'Ognissanti'],
  'restoration of independence': ['Restauración de la Independencia', 'Restauração da Independência', 'Herstel van de Onafhankelijkheid', 'Genoprettelse af uafhængigheden', 'Dzień Przywrócenia Niepodległości', 'Wiederherstellung der Unabhängigkeit', 'Restauració de la Independència', 'Restauration de l’Indépendance', 'Restaurazione dell’Indipendenza'],
  'feast of the immaculate conception': ['Inmaculada Concepción', 'Imaculada Conceição', 'Onbevlekte Ontvangenis', 'Marias ubesmittede undfangelse', 'Niepokalane Poczęcie', 'Mariä Empfängnis', 'La Puríssima', 'Immaculée Conception', 'Immacolata Concezione'],
  'immaculate conception': ['Inmaculada Concepción', 'Imaculada Conceição', 'Onbevlekte Ontvangenis', 'Marias ubesmittede undfangelse', 'Niepokalane Poczęcie', 'Mariä Empfängnis', 'La Puríssima', 'Immaculée Conception', 'Immacolata Concezione'],
  'christmas eve': ['Nochebuena', 'Véspera de Natal', 'Kerstavond', 'Juleaften', 'Wigilia', 'Heiligabend', 'Nit de Nadal', 'Réveillon de Noël', 'Vigilia di Natale'],
  'christmas day': ['Navidad', 'Natal', 'Eerste kerstdag', 'Juledag', 'Boże Narodzenie', '1. Weihnachtstag', 'Nadal', 'Noël', 'Natale'],
  "st. anthony's day": ['San Antonio', 'Santo António', 'Sint-Antonius', 'Sankt Antonius’ dag', 'Dzień św. Antoniego', 'Antoniustag', 'Sant Antoni', 'Saint-Antoine', 'Sant’Antonio'],
  "st. john's day": ['San Juan', 'São João', 'Sint-Jan', 'Sankthansdag', 'Dzień św. Jana', 'Johannistag', 'Sant Joan', 'Saint-Jean', 'San Giovanni'],
  "mother's day": ['Día de la Madre', 'Dia da Mãe', 'Moederdag', 'Mors dag', 'Dzień Matki', 'Muttertag', 'Dia de la Mare', 'Fête des Mères', 'Festa della mamma'],
  "father's day": ['Día del Padre', 'Dia do Pai', 'Vaderdag', 'Fars dag', 'Dzień Ojca', 'Vatertag', 'Dia del Pare', 'Fête des Pères', 'Festa del papà'],
  "valentine's day": ['San Valentín', 'Dia dos Namorados', 'Valentijnsdag', 'Valentinsdag', 'Walentynki', 'Valentinstag', 'Sant Valentí', 'Saint-Valentin', 'San Valentino'],
  'epiphany': ['Reyes', 'Dia de Reis', 'Driekoningen', 'Helligtrekonger', 'Trzech Króli', 'Heilige Drei Könige', 'Reis', 'Épiphanie', 'Epifania'],
  'daylight saving time starts': ['Cambio a horario de verano', 'Início da hora de verão', 'Zomertijd gaat in', 'Sommertid begynder', 'Zmiana czasu na letni', 'Beginn der Sommerzeit', "Canvi a l'horari d'estiu", 'Passage à l’heure d’été', 'Inizio dell’ora legale'],
  'daylight saving time ends': ['Cambio a horario de invierno', 'Fim da hora de verão', 'Wintertijd gaat in', 'Sommertid slutter', 'Zmiana czasu na zimowy', 'Ende der Sommerzeit', "Canvi a l'horari d'hivern", 'Passage à l’heure d’hiver', 'Ritorno all’ora solare'],
  'national day of spain': ['Fiesta Nacional de España', 'Dia Nacional de Espanha', 'Nationale feestdag van Spanje', 'Spaniens nationaldag', 'Święto Narodowe Hiszpanii', 'Spaniens Nationalfeiertag', "Festa Nacional d'Espanya", 'Fête nationale de l’Espagne', 'Festa nazionale della Spagna'],
  'constitution day': ['Día de la Constitución', 'Dia da Constituição', 'Dag van de Grondwet', 'Grundlovsdag', 'Święto Konstytucji', 'Tag der Verfassung', 'Dia de la Constitució', 'Jour de la Constitution', 'Giorno della Costituzione'],
  // Netherlands (en.dutch) and Belgium (en.be) feeds
  'ascension day': ['Día de la Ascensión', 'Dia da Ascensão', 'Hemelvaartsdag', 'Kristi himmelfartsdag', 'Wniebowstąpienie', 'Christi Himmelfahrt', "Dia de l'Ascensió", 'Ascension', 'Ascensione'],
  'day after ascension day': ['Día después de la Ascensión', 'Dia a seguir à Ascensão', 'Dag na Hemelvaart', 'Dagen efter Kristi himmelfart', 'Dzień po Wniebowstąpieniu', 'Tag nach Christi Himmelfahrt', "Dia després de l'Ascensió", 'Lendemain de l’Ascension', 'Giorno dopo l’Ascensione'],
  "king's birthday": ['Día del Rey', 'Dia do Rei', 'Koningsdag', 'Kongens fødselsdag', 'Dzień Króla', 'Königstag', 'Dia del Rei', 'Fête du Roi', 'Festa del Re'],
  'liberation day': ['Día de la Liberación', 'Dia da Libertação', 'Bevrijdingsdag', 'Befrielsesdagen', 'Dzień Wyzwolenia', 'Tag der Befreiung', "Dia de l'Alliberament", 'Fête de la Libération', 'Festa della Liberazione'],
  'keti koti': ['Keti Koti', 'Keti Koti', 'Keti Koti', 'Keti Koti', 'Keti Koti', 'Keti Koti', 'Keti Koti', 'Keti Koti', 'Keti Koti'],
  'whit sunday': ['Domingo de Pentecostés', 'Domingo de Pentecostes', 'Eerste pinksterdag', 'Pinsedag', 'Zielone Świątki', 'Pfingstsonntag', 'Diumenge de Pentecosta', 'Pentecôte', 'Pentecoste'],
  'whit monday': ['Lunes de Pentecostés', 'Segunda-feira de Pentecostes', 'Tweede pinksterdag', '2. pinsedag', 'Drugi dzień Zielonych Świątek', 'Pfingstmontag', 'Segona Pasqua', 'Lundi de Pentecôte', 'Lunedì di Pentecoste'],
  "st nicholas' eve/sinterklaas": ['Víspera de San Nicolás', 'Véspera de São Nicolau', 'Sinterklaasavond', 'Sinterklaas', 'Wigilia św. Mikołaja', 'Sinterklaasabend', 'Vigília de Sant Nicolau', 'Veille de la Saint-Nicolas', 'Vigilia di San Nicola'],
  'st. nicholas day': ['San Nicolás', 'São Nicolau', 'Sinterklaas', 'Sankt Nikolaus’ dag', 'Mikołajki', 'Nikolaustag', 'Sant Nicolau', 'Saint-Nicolas', 'San Nicola'],
  'second day of christmas': ['San Esteban', 'Segundo dia de Natal', 'Tweede kerstdag', '2. juledag', 'Drugi dzień świąt', '2. Weihnachtstag', 'Sant Esteve', 'Lendemain de Noël', 'Santo Stefano'],
  'boxing day': ['San Esteban', 'Segundo dia de Natal', 'Tweede kerstdag', '2. juledag', 'Drugi dzień świąt', '2. Weihnachtstag', 'Sant Esteve', 'Lendemain de Noël', 'Santo Stefano'],
  'belgian national day': ['Fiesta Nacional de Bélgica', 'Dia Nacional da Bélgica', 'Nationale feestdag van België', 'Belgiens nationaldag', 'Święto Narodowe Belgii', 'Belgiens Nationalfeiertag', 'Festa Nacional de Bèlgica', 'Fête nationale belge', 'Festa nazionale del Belgio'],
  'armistice day': ['Día del Armisticio', 'Dia do Armistício', 'Wapenstilstand', 'Våbenstilstandsdagen', 'Dzień Zawieszenia Broni', 'Waffenstillstandstag', "Dia de l'Armistici", 'Armistice', 'Giorno dell’Armistizio'],
  'halloween': ['Halloween', 'Halloween', 'Halloween', 'Halloween', 'Halloween', 'Halloween', 'Halloween', 'Halloween', 'Halloween'],
  // Denmark (en.danish) feed
  '2nd christmas day': ['San Esteban', 'Segundo dia de Natal', 'Tweede kerstdag', '2. juledag', 'Drugi dzień świąt', '2. Weihnachtstag', 'Sant Esteve', 'Lendemain de Noël', 'Santo Stefano'],
  'great prayer day': ['Gran Día de Oración', 'Grande Dia de Oração', 'Grote Gebedsdag', 'Store bededag', 'Wielki Dzień Modlitwy', 'Großer Gebetstag', 'Gran Dia de Pregària', 'Grand jour de prière', 'Grande giorno di preghiera'],
  'palm sunday': ['Domingo de Ramos', 'Domingo de Ramos', 'Palmzondag', 'Palmesøndag', 'Niedziela Palmowa', 'Palmsonntag', 'Diumenge de Rams', 'Dimanche des Rameaux', 'Domenica delle Palme'],
  'bank holiday': ['Festivo bancario', 'Feriado bancário', 'Bankfeestdag', 'Bankhelligdag', 'Dzień wolny od pracy', 'Bankfeiertag', 'Festiu bancari', 'Jour férié bancaire', 'Festa bancaria'],
  'accession of king frederik x': ['Subida al trono de Federico X', 'Subida ao trono de Frederico X', 'Troonsbestijging van koning Frederik X', "Kong Frederik X's tronbestigelse", 'Wstąpienie na tron króla Fryderyka X', 'Thronbesteigung von König Frederik X.', 'Pujada al tron de Frederic X', 'Accession au trône de Frederik X', 'Salita al trono di Federico X'],
  // Poland (en.polish) feed
  'independence day': ['Día de la Independencia', 'Dia da Independência', 'Onafhankelijkheidsdag', 'Uafhængighedsdag', 'Święto Niepodległości', 'Unabhängigkeitstag', 'Dia de la Independència', 'Fête de l’Indépendance', 'Festa dell’Indipendenza'],
  'national independence day': ['Día de la Independencia', 'Dia da Independência', 'Onafhankelijkheidsdag', 'Uafhængighedsdag', 'Narodowe Święto Niepodległości', 'Nationaler Unabhängigkeitstag', 'Dia Nacional de la Independència', 'Fête nationale de l’Indépendance', 'Festa nazionale dell’Indipendenza'],
  'may 3rd constitution day': ['Día de la Constitución de Polonia', 'Dia da Constituição da Polónia', 'Poolse Grondwetsdag', 'Polens grundlovsdag', 'Święto Konstytucji 3 Maja', 'Polnischer Verfassungstag', 'Dia de la Constitució de Polònia', 'Fête de la Constitution polonaise', 'Festa della Costituzione polacca'],
  'pentecost sunday': ['Domingo de Pentecostés', 'Domingo de Pentecostes', 'Eerste pinksterdag', 'Pinsedag', 'Zielone Świątki', 'Pfingstsonntag', 'Diumenge de Pentecosta', 'Pentecôte', 'Pentecoste'],
  'pentecost': ['Domingo de Pentecostés', 'Domingo de Pentecostes', 'Eerste pinksterdag', 'Pinsedag', 'Zielone Świątki', 'Pfingstsonntag', 'Diumenge de Pentecosta', 'Pentecôte', 'Pentecoste'],
  'polish armed forces day': ['Día de las Fuerzas Armadas de Polonia', 'Dia das Forças Armadas da Polónia', 'Dag van de Poolse strijdkrachten', 'Polens forsvarsdag', 'Święto Wojska Polskiego', 'Tag der polnischen Streitkräfte', 'Dia de les Forces Armades de Polònia', 'Fête des forces armées polonaises', 'Festa delle forze armate polacche'],
  'armed forces day': ['Día de las Fuerzas Armadas', 'Dia das Forças Armadas', 'Dag van de strijdkrachten', 'Forsvarets dag', 'Dzień Sił Zbrojnych', 'Tag der Streitkräfte', 'Dia de les Forces Armades', 'Fête des forces armées', 'Festa delle forze armate'],
  "all souls' day": ['Día de Difuntos', 'Dia de Finados', 'Allerzielen', 'Allesjælesdag', 'Zaduszki', 'Allerseelen', 'Dia dels Difunts', 'Jour des défunts', 'Commemorazione dei defunti'],
  'fat thursday': ['Jueves Lardero', 'Quinta-feira Gorda', 'Vette Donderdag', 'Fede torsdag', 'Tłusty czwartek', 'Weiberfastnacht', 'Dijous Gras', 'Jeudi gras', 'Giovedì grasso'],
  "women's day": ['Día de la Mujer', 'Dia da Mulher', 'Vrouwendag', 'Kvindernes internationale kampdag', 'Dzień Kobiet', 'Frauentag', 'Dia de la Dona', 'Journée des femmes', 'Festa della donna'],
  "international women's day": ['Día de la Mujer', 'Dia da Mulher', 'Vrouwendag', 'Kvindernes internationale kampdag', 'Dzień Kobiet', 'Frauentag', 'Dia de la Dona', 'Journée des femmes', 'Festa della donna'],
  "children's day": ['Día del Niño', 'Dia da Criança', 'Kinderdag', 'Børnenes dag', 'Dzień Dziecka', 'Kindertag', "Dia de l'Infant", 'Fête des enfants', 'Festa dei bambini'],
  "grandmother's day": ['Día de la Abuela', 'Dia da Avó', 'Grootmoedersdag', 'Bedstemors dag', 'Dzień Babci', 'Tag der Großmutter', "Dia de l'Àvia", 'Fête des grands-mères', 'Festa della nonna'],
  "grandfather's day": ['Día del Abuelo', 'Dia do Avô', 'Grootvadersdag', 'Bedstefars dag', 'Dzień Dziadka', 'Tag des Großvaters', "Dia de l'Avi", 'Fête des grands-pères', 'Festa del nonno'],
  "st. andrew's eve": ['Víspera de San Andrés', 'Véspera de Santo André', 'Sint-Andriesavond', 'Sankt Andreas’ aften', 'Andrzejki', 'Andreasnacht', 'Vigília de Sant Andreu', 'Veille de la Saint-André', 'Vigilia di Sant’Andrea'],
  // Germany (en.german / de.german) feed
  'day of german unity': ['Día de la Unidad Alemana', 'Dia da Unidade Alemã', 'Dag van de Duitse Eenheid', 'Tysklands genforeningsdag', 'Dzień Jedności Niemiec', 'Tag der Deutschen Einheit', 'Dia de la Unitat Alemanya', 'Jour de l’Unité allemande', 'Giorno dell’Unità tedesca'],
  'german unity day': ['Día de la Unidad Alemana', 'Dia da Unidade Alemã', 'Dag van de Duitse Eenheid', 'Tysklands genforeningsdag', 'Dzień Jedności Niemiec', 'Tag der Deutschen Einheit', 'Dia de la Unitat Alemanya', 'Jour de l’Unité allemande', 'Giorno dell’Unità tedesca'],
  'reformation day': ['Día de la Reforma', 'Dia da Reforma', 'Hervormingsdag', 'Reformationsdag', 'Święto Reformacji', 'Reformationstag', 'Dia de la Reforma', 'Fête de la Réformation', 'Festa della Riforma'],
  'day of repentance and prayer': ['Día de Penitencia y Oración', 'Dia de Penitência e Oração', 'Boete- en Gebedsdag', 'Bods- og bededag', 'Dzień Pokuty i Modlitwy', 'Buß- und Bettag', 'Dia de Penitència i Pregària', 'Jour de pénitence et de prière', 'Giorno di penitenza e preghiera'],
  'repentance and prayer day': ['Día de Penitencia y Oración', 'Dia de Penitência e Oração', 'Boete- en Gebedsdag', 'Bods- og bededag', 'Dzień Pokuty i Modlitwy', 'Buß- und Bettag', 'Dia de Penitència i Pregària', 'Jour de pénitence et de prière', 'Giorno di penitenza e preghiera'],
  "world children's day": ['Día Mundial de la Infancia', 'Dia Mundial da Criança', 'Wereldkinderdag', 'Verdens børnedag', 'Światowy Dzień Dziecka', 'Weltkindertag', 'Dia Mundial de la Infància', 'Journée mondiale de l’enfance', 'Giornata mondiale dell’infanzia'],
  'augsburg peace festival': ['Fiesta de la Paz de Augsburgo', 'Festa da Paz de Augsburgo', 'Vredesfeest van Augsburg', 'Augsburgs fredsfest', 'Święto Pokoju w Augsburgu', 'Augsburger Friedensfest', "Festa de la Pau d'Augsburg", 'Fête de la paix d’Augsbourg', 'Festa della pace di Augusta'],
  'peace festival in augsburg': ['Fiesta de la Paz de Augsburgo', 'Festa da Paz de Augsburgo', 'Vredesfeest van Augsburg', 'Augsburgs fredsfest', 'Święto Pokoju w Augsburgu', 'Augsburger Friedensfest', "Festa de la Pau d'Augsburg", 'Fête de la paix d’Augsbourg', 'Festa della pace di Augusta'],
  'may day': ['Día del Trabajo', 'Dia do Trabalhador', 'Dag van de Arbeid', 'Arbejdernes kampdag', 'Święto Pracy', 'Tag der Arbeit', 'Dia del Treball', 'Fête du Travail', 'Festa del Lavoro'],
  'ash wednesday': ['Miércoles de Ceniza', 'Quarta-feira de Cinzas', 'Aswoensdag', 'Askeonsdag', 'Środa Popielcowa', 'Aschermittwoch', 'Dimecres de Cendra', 'Mercredi des Cendres', 'Mercoledì delle Ceneri'],
  'holy saturday': ['Sábado Santo', 'Sábado de Aleluia', 'Stille Zaterdag', 'Påskelørdag', 'Wielka Sobota', 'Karsamstag', 'Dissabte Sant', 'Samedi saint', 'Sabato Santo'],
  'carnival monday': ['Lunes de Carnaval', 'Segunda-feira de Carnaval', 'Rozenmaandag', 'Rosenmandag', 'Różany Poniedziałek', 'Rosenmontag', 'Dilluns de Carnaval', 'Lundi gras', 'Lunedì grasso'],
  'rose monday': ['Lunes de Carnaval', 'Segunda-feira de Carnaval', 'Rozenmaandag', 'Rosenmandag', 'Różany Poniedziałek', 'Rosenmontag', 'Dilluns de Carnaval', 'Lundi gras', 'Lunedì grasso'],
  "st. martin's day": ['San Martín', 'São Martinho', 'Sint-Maarten', 'Mortensdag', 'Dzień św. Marcina', 'Martinstag', 'Sant Martí', 'Saint-Martin', 'San Martino'],
  'first sunday of advent': ['Primer domingo de Adviento', 'Primeiro Domingo do Advento', 'Eerste advent', '1. søndag i advent', 'Pierwsza niedziela Adwentu', '1. Advent', "Primer diumenge d'Advent", '1er dimanche de l’Avent', 'Prima domenica di Avvento'],
  'second sunday of advent': ['Segundo domingo de Adviento', 'Segundo Domingo do Advento', 'Tweede advent', '2. søndag i advent', 'Druga niedziela Adwentu', '2. Advent', "Segon diumenge d'Advent", '2e dimanche de l’Avent', 'Seconda domenica di Avvento'],
  'third sunday of advent': ['Tercer domingo de Adviento', 'Terceiro Domingo do Advento', 'Derde advent', '3. søndag i advent', 'Trzecia niedziela Adwentu', '3. Advent', "Tercer diumenge d'Advent", '3e dimanche de l’Avent', 'Terza domenica di Avvento'],
  'fourth sunday of advent': ['Cuarto domingo de Adviento', 'Quarto Domingo do Advento', 'Vierde advent', '4. søndag i advent', 'Czwarta niedziela Adwentu', '4. Advent', "Quart diumenge d'Advent", '4e dimanche de l’Avent', 'Quarta domenica di Avvento'],
  'national day of mourning': ['Día Nacional de Luto', 'Dia Nacional de Luto', 'Nationale rouwdag', 'Folkesorgedag', 'Narodowy Dzień Żałoby', 'Volkstrauertag', 'Dia Nacional de Dol', 'Jour de deuil national', 'Giornata nazionale di lutto'],
  // France (en.french) and Italy (en.italian) feeds
  'bastille day': ['Fiesta Nacional de Francia', 'Dia Nacional da França', 'Franse nationale feestdag', 'Frankrigs nationaldag', 'Święto Narodowe Francji', 'Französischer Nationalfeiertag', 'Festa Nacional de França', 'Fête nationale', 'Festa nazionale della Francia'],
  'victory in europe day': ['Día de la Victoria en Europa', 'Dia da Vitória na Europa', 'Dag van de Overwinning in Europa', 'Sejrsdagen i Europa', 'Dzień Zwycięstwa', 'Tag des Sieges in Europa', 'Dia de la Victòria a Europa', 'Victoire 1945', 'Giorno della vittoria in Europa'],
  've day': ['Día de la Victoria en Europa', 'Dia da Vitória na Europa', 'Dag van de Overwinning in Europa', 'Sejrsdagen i Europa', 'Dzień Zwycięstwa', 'Tag des Sieges in Europa', 'Dia de la Victòria a Europa', 'Victoire 1945', 'Giorno della vittoria in Europa'],
  "st. stephen's day": ['San Esteban', 'Santo Estêvão', 'Tweede kerstdag', '2. juledag', 'Drugi dzień świąt', '2. Weihnachtstag', 'Sant Esteve', 'Saint-Étienne', 'Santo Stefano'],
  'easter': ['Domingo de Pascua', 'Domingo de Páscoa', 'Eerste paasdag', 'Påskedag', 'Wielkanoc', 'Ostersonntag', 'Diumenge de Pasqua', 'Pâques', 'Pasqua'],
};

const HOLIDAY_COL = { es: 0, pt: 1, nl: 2, da: 3, pl: 4, de: 5, ca: 6, fr: 7, it: 8 };

export function translateHoliday(title, lang) {
  const col = HOLIDAY_COL[lang];
  if (col === undefined) return title;
  // en.be and en.danish write "Father’s Day" with a curly apostrophe; the keys use a straight one.
  let key = String(title).trim().toLowerCase().replace(/[‘’]/g, "'");
  if (key.endsWith(')') && key.includes('(')) key = key.slice(0, key.indexOf('(')).trim();
  const hit = HOLIDAYS[key];
  return hit ? hit[col] : title;
}
