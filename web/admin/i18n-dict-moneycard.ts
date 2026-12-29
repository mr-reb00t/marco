// The Paga card of a Custom screen (#82) in the builder, keyed by the Spanish string t() takes. Each row is
// [es, en, pt, nl, da, pl, de, ca, fr, it].
const ROWS: [string, string, string, string, string, string, string, string, string, string][] = [
  ['Paga', 'Pocket money', 'Mesada', 'Zakgeld', 'Lommepenge', 'Kieszonkowe', 'Taschengeld', 'Paga', 'Argent de poche', 'Paghetta'],
  [
    'El dinero de cada niño y su próxima paga.',
    'How much each child has and their next pocket money.',
    'O dinheiro de cada criança e a próxima mesada.',
    'Hoeveel elk kind heeft en wanneer er weer zakgeld komt.',
    'Hvor meget hvert barn har, og hvornår der kommer lommepenge igen.',
    'Ile ma każde dziecko i kiedy będzie następne kieszonkowe.',
    'Wie viel jedes Kind hat und wann es wieder Taschengeld gibt.',
    'Els diners de cada infant i la seva pròxima paga.',
    'Ce que chaque enfant a et son prochain argent de poche.',
    'I soldi di ogni bambino e la prossima paghetta.',
  ],
  ['Mostrar la próxima paga', 'Show the next pocket money', 'Mostrar a próxima mesada', 'Toon het volgende zakgeld', 'Vis de næste lommepenge', 'Pokaż następne kieszonkowe', 'Nächstes Taschengeld anzeigen', 'Mostra la pròxima paga', 'Afficher le prochain argent de poche', 'Mostra la prossima paghetta'],
  ['Mostrar los últimos movimientos', 'Show the latest changes', 'Mostrar os últimos movimentos', 'Toon de laatste wijzigingen', 'Vis de seneste ændringer', 'Pokaż ostatnie zmiany', 'Letzte Buchungen anzeigen', 'Mostra els últims moviments', 'Afficher les derniers mouvements', 'Mostra gli ultimi movimenti'],
  [
    'La paga se activa en Familia.',
    'Pocket money is turned on in Family.',
    'A mesada ativa-se em Família.',
    'Zakgeld zet je aan bij Gezin.',
    'Lommepenge slås til i Familie.',
    'Kieszonkowe włącza się w sekcji Rodzina.',
    'Taschengeld schaltest du unter Familie ein.',
    "La paga s'activa a Família.",
    'L’argent de poche s’active dans Famille.',
    'La paghetta si attiva in Famiglia.',
  ],
];

export const ROWS_MONEYCARD: [string, string, string][] = ROWS.map((r) => [r[0], r[1], r[2]]);
const col = (i: number): Record<string, string> => Object.fromEntries(ROWS.map((r) => [r[0], r[i]]));
export const NL_MONEYCARD = col(3);
export const DA_MONEYCARD = col(4);
export const PL_MONEYCARD = col(5);
export const DE_MONEYCARD = col(6);
export const CA_MONEYCARD = col(7);
export const FR_MONEYCARD = col(8);
export const IT_MONEYCARD = col(9);
