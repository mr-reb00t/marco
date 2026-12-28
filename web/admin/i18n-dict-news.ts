// Admin texts around "What's new" (news/), keyed by the Spanish string t() takes. Each row is
// [es, en, pt, nl, da, pl, de, ca, fr, it]. The words of each presentation are in its own folder (news/1.0.0/es.json).
const ROWS: [string, string, string, string, string, string, string, string, string, string][] = [
  ['Novedades', 'What’s new', 'Novidades', 'Nieuw', 'Nyheder', 'Nowości', 'Neuigkeiten', 'Novetats', 'Nouveautés', 'Novità'],
  ['Ver luego', 'See it later', 'Ver depois', 'Later bekijken', 'Se det senere', 'Zobacz później', 'Später ansehen', 'Veure-ho després', 'Voir plus tard', 'Vedi più tardi'],
  ['Todos los cambios', 'All the changes', 'Todas as alterações', 'Alle wijzigingen', 'Alle ændringer', 'Wszystkie zmiany', 'Alle Änderungen', 'Tots els canvis', 'Tous les changements', 'Tutte le modifiche'],
  ['La guía', 'The guide', 'O guia', 'De gids', 'Guiden', 'Przewodnik', 'Die Anleitung', 'La guia', 'Le guide', 'La guida'],
  ['Cuéntanos algo', 'Tell us something', 'Conta-nos algo', 'Laat iets weten', 'Fortæl os noget', 'Napisz do nas', 'Schreib uns etwas', "Explica'ns alguna cosa", 'Dites-nous quelque chose', 'Raccontaci qualcosa'],
  ['De versiones anteriores', 'From earlier versions', 'De versões anteriores', 'Uit eerdere versies', 'Fra tidligere versioner', 'Z wcześniejszych wersji', 'Aus früheren Versionen', 'De versions anteriors', 'Des versions précédentes', 'Dalle versioni precedenti'],
  ['Versiones', 'Versions', 'Versões', 'Versies', 'Versioner', 'Wersje', 'Versionen', 'Versions', 'Versions', 'Versioni'],
  // the drawings of 1.1
  ['Leche', 'Milk', 'Leite', 'Melk', 'Mælk', 'Mleko', 'Milch', 'Llet', 'Lait', 'Latte'],
  ['Tomates', 'Tomatoes', 'Tomates', 'Tomaten', 'Tomater', 'Pomidory', 'Tomaten', 'Tomàquets', 'Tomates', 'Pomodori'],
  ['Pan', 'Bread', 'Pão', 'Brood', 'Brød', 'Chleb', 'Brot', 'Pa', 'Pain', 'Pane'],
  ['Regar las plantas', 'Water the plants', 'Regar as plantas', 'Planten water geven', 'Vande planterne', 'Podlać kwiaty', 'Blumen gießen', 'Regar les plantes', 'Arroser les plantes', 'Annaffiare le piante'],
  ['Comprar pilas', 'Buy batteries', 'Comprar pilhas', 'Batterijen kopen', 'Købe batterier', 'Kupić baterie', 'Batterien kaufen', 'Comprar piles', 'Acheter des piles', 'Comprare le pile'],
  ['Llamar al dentista', 'Call the dentist', 'Ligar ao dentista', 'De tandarts bellen', 'Ringe til tandlægen', 'Zadzwonić do dentysty', 'Zahnarzt anrufen', 'Trucar al dentista', 'Appeler le dentiste', 'Chiamare il dentista'],
  ['Novedades vistas', 'What’s new was seen', 'Novidades vistas', 'Nieuws bekeken', 'Nyheder set', 'Nowości obejrzane', 'Neuigkeiten gesehen', 'Novetats vistes', 'Nouveautés vues', 'Novità viste'],
  ['Ver las novedades de la versión {v}', 'See what’s new in version {v}', 'Ver as novidades da versão {v}', 'Bekijk wat er nieuw is in versie {v}', 'Se, hvad der er nyt i version {v}', 'Zobacz nowości w wersji {v}', 'Neuigkeiten der Version {v} ansehen', 'Veure les novetats de la versió {v}', 'Voir les nouveautés de la version {v}', 'Vedi le novità della versione {v}'],
];

export const ROWS_NEWS: [string, string, string][] = ROWS.map((r) => [r[0], r[1], r[2]]);
const col = (i: number): Record<string, string> => Object.fromEntries(ROWS.map((r) => [r[0], r[i]]));
export const NL_NEWS = col(3);
export const DA_NEWS = col(4);
export const PL_NEWS = col(5);
export const DE_NEWS = col(6);
export const CA_NEWS = col(7);
export const FR_NEWS = col(8);
export const IT_NEWS = col(9);
