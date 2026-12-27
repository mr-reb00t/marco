// An emoji for a routine or chore from the words of its title (#53): while a routine still has the ⭐ it starts with
// (or the emoji guessed before), typing its title picks one, so the wall shows 🪥 or 🛏️ and not a column of stars.
// Words of the languages of the admin, without accents; the first match wins.
const RULES: [string, RegExp][] = [
  ['🪥', /dents\b|dent[ie]\b|dient|teeth|tooth|dentes|tanden|taender|tander|zeby|zab|zahn|zaehn|zahne/],
  ['🛏️', /\blit\b|\bletto|cama|\bbed|\bbett|seng|lozk|łozk|redd|opmak|make.*bed/],
  ['🚿', /doccia|duch|shower|douche|brus|prysznic|dusch/],
  ['🛁', /\bbain|\bbagno|bano|bath|banho|\bbad\b|kapiel|wann/],
  ['👕', /habill|vetement|vest|dress|roupa|aankled|tøj|toj|ubier|anzieh|clothes|ropa/],
  ['🎒', /cartable|sac a dos|zaino|cartella|mochil|backpack|schoolbag|\btas\b|taske|plecak|ranzen|rucksack|school bag/],
  ['📚', /devoirs|compiti|debere|homework|deveres|huiswerk|lekti|lektie|lekcj|zadanie dom|hausaufg/],
  ['📖', /\blire\b|lecture|leggere|\blee[rs]?\b|\bleer|read|\bler\b|lezen|\blaes|czyta|lesen/],
  ['🎹', /piano|klavier|pianin|fortepian/],
  ['🎸', /chitarra|guitar|gitar/],
  ['🎻', /violon|violin|viool|skrzyp|geige/],
  ['🍽️', /vaisselle|couvert|piatti|stoviglie|tavola|lavavajil|dishwasher|maquina da loica|vaatwas|opvask|zmywark|spuelmasch|spulmasch|dish|plato|pratos|afwas|naczyn|geschirr|mesa|table|tafel|bord|stol|tisch/],
  ['🗑️', /poubelle|dechets|spazzatura|rifiuti|immondizia|basura|trash|garbage|rubbish|lixo|vuilnis|afval|skrald|smiec|muell|mull|abfall/],
  ['🧺', /lessive|linge|bucato|ropa sucia|laundry|colada|roupa suja|was\b|wasgoed|vasketoj|vasketøj|pranie|waesche|wasche/],
  ['🥪', /gouter|merenda|lunch|almuerzo|merienda|lancheira|lanche|madpakk|broodtrommel|sniadaniow|brotdose|pausenbrot/],
  ['🧽', /\blaver|lavare|wash|lavar|fregar|scrub|wassen|vask|myc|myj|wasch|abwisch|wipe/],
  ['🧸', /jouets|chambre|giocattoli|giochi|cameretta|jugue|toys|brinqued|speelgoed|legetoj|legetøj|zabawk|spielzeug|cuarto|habitacion|room|quarto|kamer|vaerelse|pokoj|zimmer/],
  ['🧹', /menage|balai|ranger|pulire|scopare|riordin|barre|sweep|varrer|veg|feje|zamiat|fegen|limpi|clean|tidy|limpar|arrum|opruim|schoon|ryd|sprzat|aufraeum|aufraum|putz|toilet|bater|wc\b|aspir|vacuum|stofzuig|stoevsug|stovsug|odkurz|staubsaug/],
  ['🌱', /arroser|annaffi|innaffi|piante|planta|plant|regar|water|rega|gieten|vand|podlew|giess|gies/],
  ['🐕', /chien|\bcane\b|perro|dog|cao|hond|hund|\bpies|psa\b|gassi|pasear/],
  ['🐱', /\bchat\b|gatto|gato|\bcat\b|kat\b|kot\b|katze/],
  ['🐟', /poisson|pesce|pez|fish|peixe|vis\b|fisk|ryb|fisch/],
  ['🥣', /petit.dejeuner|colazione|desayun|breakfast|pequeno-almoco|ontbijt|morgenmad|sniadan|fruehst|fruhst/],
  ['🥕', /legumes|verdura|vegetable|legume|groente|groent|warzyw|gemuese|gemuse/],
  ['💊', /medicin|pastill|vitamin|pill|medicament|pil\b|lek\b|tablet/],
  ['🙏', /reza|pray|orar|bid\b|bede|modli|beten/],
  ['🦶', /chaussure|scarpe|zapato|shoe|sapato|schoen|sko\b|buty|schuh/],
  ['💤', /sieste|dormire|nanna|dormir|sleep|slapen|sove|spac|schlaf|siesta/],
  ['🏃', /esercizi|deporte|exercise|sport|exercicio|ćwicz|cwicz|bewegen|motion/],
];

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ł/g, 'l').replace(/ß/g, 'ss');

/** The emoji the words of `title` suggest, or null. */
export function guessEmoji(title: string): string | null {
  const t = norm(title);
  if (!t.trim()) return null;
  return RULES.find(([, re]) => re.test(t))?.[0] ?? null;
}

/** The emoji after the title changed from `before` to `after`: a new guess while the emoji is ⭐ or the last guess. */
export function emojiForTitle(emoji: string, before: string, after: string): string {
  if (emoji !== '⭐' && emoji !== guessEmoji(before)) return emoji;
  return guessEmoji(after) ?? '⭐';
}
