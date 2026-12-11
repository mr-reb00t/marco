// "Conectar desde Home Assistant" on the API page (#64): the note that it only writes YAML, why a row is left out, the
// example comment, and the old values under "Valores recibidos". Admin text keyed by the Spanish string t() takes. Each
// row is [es, en, pt, nl, da, pl, de, ca]. ROWS_VALUES feeds EN and PT (i18n-dict.ts); NL_VALUES, DA_VALUES, PL_VALUES,
// DE_VALUES and CA_VALUES are spread into NL, DA, PL, DE and CA.
const ROWS: [string, string, string, string, string, string, string, string][] = [
  [
    'Esto solo escribe el YAML que pegas en Home Assistant: en Marco no hay nada que guardar, y estas filas se recuerdan en este navegador. Si cambias algo, copia el YAML de nuevo, pégalo en Home Assistant y reinícialo (o recarga el YAML) para que use el nuevo rest_command.',
    'This only writes the YAML you paste in Home Assistant: there is nothing to save in Marco, and these rows are remembered in this browser. If you change something, copy the YAML again, paste it in Home Assistant and restart it (or reload the YAML) so it uses the new rest_command.',
    'Isto só escreve o YAML que colas no Home Assistant: no Marco não há nada para guardar, e estas linhas ficam lembradas neste navegador. Se mudares algo, copia o YAML de novo, cola-o no Home Assistant e reinicia-o (ou recarrega o YAML) para que use o novo rest_command.',
    'Dit schrijft alleen de YAML die je in Home Assistant plakt: in Marco hoef je niets op te slaan, en deze rijen worden in deze browser onthouden. Verander je iets, kopieer de YAML dan opnieuw, plak hem in Home Assistant en herstart het (of herlaad de YAML) zodat het de nieuwe rest_command gebruikt.',
    'Dette skriver kun den YAML, du indsætter i Home Assistant: der er intet at gemme i Marco, og rækkerne huskes i denne browser. Hvis du ændrer noget, så kopiér YAML igen, indsæt den i Home Assistant og genstart den (eller genindlæs YAML), så den nye rest_command bruges.',
    'To tylko tworzy YAML do wklejenia w Home Assistant: w Marco nie trzeba niczego zapisywać, a te wiersze są zapamiętywane w tej przeglądarce. Jeśli coś zmienisz, skopiuj YAML ponownie, wklej go w Home Assistant i uruchom go ponownie (albo przeładuj YAML), aby używał nowego rest_command.',
    'Das schreibt nur das YAML, das du in Home Assistant einfügst: In Marco gibt es nichts zu speichern, und diese Zeilen merkt sich dieser Browser. Wenn du etwas änderst, kopiere das YAML erneut, füge es in Home Assistant ein und starte es neu (oder lade das YAML neu), damit der neue rest_command verwendet wird.',
    "Això només escriu el YAML que enganxes a Home Assistant: a Marco no cal desar res, i aquestes files es recorden en aquest navegador. Si canvies alguna cosa, torna a copiar el YAML, enganxa'l a Home Assistant i reinicia'l (o recarrega el YAML) perquè faci servir el nou rest_command.",
  ],
  [
    'EJEMPLO: completa una clave y una entidad arriba. Así todavía no envía tus sensores.',
    'EXAMPLE: fill in a key and an entity above. As it is, it does not send your sensors yet.',
    'EXEMPLO: preenche uma chave e uma entidade acima. Assim ainda não envia os teus sensores.',
    'VOORBEELD: vul hierboven een sleutel en een entiteit in. Zo stuurt het je sensoren nog niet.',
    'EKSEMPEL: udfyld en nøgle og en enhed ovenfor. Sådan sender det ikke dine sensorer endnu.',
    'PRZYKŁAD: wpisz powyżej klucz i encję. W tej postaci nie wysyła jeszcze twoich czujników.',
    'BEISPIEL: Trag oben einen Schlüssel und eine Entität ein. So sendet es deine Sensoren noch nicht.',
    'EXEMPLE: omple una clau i una entitat a dalt. Així encara no envia els teus sensors.',
  ],
  ['Falta la clave.', 'The key is missing.', 'Falta a chave.', 'De sleutel ontbreekt.', 'Nøglen mangler.', 'Brakuje klucza.', 'Der Schlüssel fehlt.', 'Falta la clau.'],
  [
    'Clave no válida: solo letras minúsculas sin acentos, números, guion bajo, punto y guion.',
    'Invalid key: only lowercase letters without accents, numbers, underscore, dot and dash.',
    'Chave inválida: só letras minúsculas sem acentos, números, sublinhado, ponto e hífen.',
    'Ongeldige sleutel: alleen kleine letters zonder accenten, cijfers, underscore, punt en streepje.',
    'Ugyldig nøgle: kun små bogstaver uden accenter, tal, understregning, punktum og bindestreg.',
    'Nieprawidłowy klucz: tylko małe litery bez znaków diakrytycznych, cyfry, podkreślnik, kropka i myślnik.',
    'Ungültiger Schlüssel: nur Kleinbuchstaben ohne Akzente, Ziffern, Unterstrich, Punkt und Bindestrich.',
    'Clau no vàlida: només lletres minúscules sense accents, números, guió baix, punt i guió.',
  ],
  ['Falta la entidad.', 'The entity is missing.', 'Falta a entidade.', 'De entiteit ontbreekt.', 'Enheden mangler.', 'Brakuje encji.', 'Die Entität fehlt.', "Falta l'entitat."],
  [
    'La entidad debe ser como sensor.nombre, en minúsculas: letras, números y _.',
    'The entity must look like sensor.name, in lowercase: letters, numbers and _.',
    'A entidade deve ser como sensor.nome, em minúsculas: letras, números e _.',
    'De entiteit moet eruitzien als sensor.naam, in kleine letters: letters, cijfers en _.',
    'Enheden skal se ud som sensor.navn, med små bogstaver: bogstaver, tal og _.',
    'Encja musi wyglądać jak sensor.nazwa, małymi literami: litery, cyfry i _.',
    'Die Entität muss wie sensor.name aussehen, kleingeschrieben: Buchstaben, Ziffern und _.',
    "L'entitat ha de ser com sensor.nom, en minúscules: lletres, números i _.",
  ],
  ['Esta fila se deja fuera del YAML.', 'This row is left out of the YAML.', 'Esta linha fica fora do YAML.', 'Deze rij blijft buiten de YAML.', 'Denne række udelades fra YAML.', 'Ten wiersz jest pomijany w YAML.', 'Diese Zeile wird im YAML weggelassen.', 'Aquesta fila es deixa fora del YAML.'],
  [
    'Un valor se queda aquí hasta que lo borres, aunque Home Assistant ya no lo envíe. Los marcados como antiguos o fuera del YAML probablemente sobran.',
    'A value stays here until you delete it, even when Home Assistant no longer sends it. The ones marked old or not in the YAML are probably leftovers.',
    'Um valor fica aqui até o apagares, mesmo que o Home Assistant já não o envie. Os marcados como antigos ou fora do YAML provavelmente sobram.',
    'Een waarde blijft hier staan tot je hem wist, ook als Home Assistant hem niet meer stuurt. Die gemarkeerd als oud of niet in de YAML zijn waarschijnlijk overblijfsels.',
    'En værdi bliver her, til du sletter den, også når Home Assistant ikke længere sender den. Dem, der er markeret som gamle eller ikke i YAML, er nok rester.',
    'Wartość zostaje tutaj, dopóki jej nie usuniesz, nawet gdy Home Assistant już jej nie wysyła. Te oznaczone jako stare lub spoza YAML to pewnie pozostałości.',
    'Ein Wert bleibt hier, bis du ihn löschst, auch wenn Home Assistant ihn nicht mehr sendet. Die als alt oder nicht im YAML markierten sind wahrscheinlich Reste.',
    "Un valor es queda aquí fins que l'esborris, encara que Home Assistant ja no l'enviï. Els marcats com a antics o fora del YAML probablement sobren.",
  ],
  ['No recibido desde hace más de un día', 'Not received for over a day', 'Não recebido há mais de um dia', 'Al meer dan een dag niet ontvangen', 'Ikke modtaget i over et døgn', 'Nie odebrano od ponad doby', 'Seit über einem Tag nicht empfangen', "No rebut des de fa més d'un dia"],
  ['La unidad no puede tener { } % ni #.', 'The unit cannot contain { } % or #.', 'A unidade não pode ter { } % nem #.', 'De eenheid mag geen { } % of # bevatten.', 'Enheden må ikke indeholde { } % eller #.', 'Jednostka nie może zawierać { } % ani #.', 'Die Einheit darf kein { } % oder # enthalten.', 'La unitat no pot tenir { } % ni #.'],
  ['Antiguo', 'Old', 'Antigo', 'Oud', 'Gammel', 'Stary', 'Alt', 'Antic'],
  ['Esta clave no está en las filas de arriba', 'This key is not in the rows above', 'Esta chave não está nas linhas acima', 'Deze sleutel staat niet in de rijen hierboven', 'Denne nøgle er ikke i rækkerne ovenfor', 'Tego klucza nie ma w wierszach powyżej', 'Dieser Schlüssel steht nicht in den Zeilen oben', 'Aquesta clau no és a les files de dalt'],
  ['Fuera del YAML', 'Not in the YAML', 'Fora do YAML', 'Niet in de YAML', 'Ikke i YAML', 'Poza YAML', 'Nicht im YAML', 'Fora del YAML'],
];

export const ROWS_VALUES: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_VALUES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_VALUES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_VALUES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_VALUES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
export const CA_VALUES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[7]]));
