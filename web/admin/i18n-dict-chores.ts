// Chores (#53): routines copied to other people, chores taken in turns and up for grabs (admin and the family page). Admin text keyed by the Spanish string t() takes. Each row is
// [es, en, pt, nl, da, pl, de]. ROWS_CHORES feeds EN and PT (i18n-dict.ts); NL_CHORES, DA_CHORES, PL_CHORES and
// DE_CHORES are spread into NL, DA, PL and DE.
const ROWS: [string, string, string, string, string, string, string][] = [
  ['Copiar a otras personas', 'Copy to other people', 'Copiar para outras pessoas', 'Kopiëren naar anderen', 'Kopiér til andre', 'Kopiuj dla innych osób', 'Für andere kopieren'],
  ['Copiar “{title}”', 'Copy “{title}”', 'Copiar “{title}”', '“{title}” kopiëren', 'Kopiér “{title}”', 'Kopiuj „{title}”', '„{title}“ kopieren'],
  [
    'Con el mismo horario, días y estrellas. Cada copia es independiente: luego puedes cambiarla sin tocar las demás.',
    'With the same time of day, days and stars. Each copy stands on its own: you can change it later without touching the others.',
    'Com o mesmo horário, dias e estrelas. Cada cópia é independente: depois pode alterá-la sem mexer nas outras.',
    'Met hetzelfde dagdeel, dezelfde dagen en sterren. Elke kopie staat op zichzelf: je kunt hem later aanpassen zonder de andere te veranderen.',
    'Med samme tidspunkt, dage og stjerner. Hver kopi er selvstændig: du kan ændre den senere uden at røre de andre.',
    'Z tą samą porą dnia, dniami i gwiazdkami. Każda kopia jest osobna: później możesz ją zmienić bez ruszania pozostałych.',
    'Mit derselben Tageszeit, denselben Tagen und Sternen. Jede Kopie ist eigenständig: Du kannst sie später ändern, ohne die anderen anzufassen.',
  ],
  [
    'Copiada. Cada copia se cambia por separado; guarda para que se vea en las pantallas.',
    'Copied. Each copy changes on its own; save to show it on the screens.',
    'Copiada. Cada cópia muda em separado; guarde para aparecer nos ecrãs.',
    'Gekopieerd. Elke kopie verander je los; sla op om hem op de schermen te zien.',
    'Kopieret. Hver kopi ændres for sig; gem for at vise den på skærmene.',
    'Skopiowano. Każdą kopię zmieniasz osobno; zapisz, aby pojawiła się na ekranach.',
    'Kopiert. Jede Kopie änderst du für sich; speichere, damit sie auf den Bildschirmen erscheint.',
  ],
  ['Tareas compartidas', 'Shared chores', 'Tarefas partilhadas', 'Gedeelde klusjes', 'Delte opgaver', 'Wspólne obowiązki', 'Gemeinsame Aufgaben'],
  ['Por turnos: le toca a cada uno por orden y el turno pasa cuando alguien la hace. Para quien quiera: opcional, las estrellas son para el primero que la hace.', 'Take turns: each one in order, and the turn moves on when someone does it. Up for grabs: optional, the stars go to whoever does it first.', 'Por turnos: cada um pela sua ordem, e a vez passa quando alguém a faz. Para quem quiser: opcional, as estrelas são para quem a fizer primeiro.', 'Om de beurt: ieder op volgorde, en de beurt gaat door als iemand het doet. Voor wie wil: niet verplicht, de sterren zijn voor wie het als eerste doet.', 'På skift: én ad gangen i rækkefølge, og turen går videre, når nogen har gjort det. Til den der vil: frivillig, stjernerne går til den, der gør det først.', 'Na zmianę: każdy po kolei, a kolejka przechodzi dalej, gdy ktoś to zrobi. Dla chętnych: nieobowiązkowe, gwiazdki dostaje ten, kto zrobi to pierwszy.', 'Abwechselnd: jeder der Reihe nach, und wer es erledigt, gibt den Zug weiter. Für alle: freiwillig, die Sterne bekommt, wer es zuerst macht.'],
  ['Por turnos', 'Take turns', 'Por turnos', 'Om de beurt', 'På skift', 'Na zmianę', 'Abwechselnd'],
  ['Para quien quiera', 'Up for grabs', 'Para quem quiser', 'Voor wie wil', 'Til den der vil', 'Dla chętnych', 'Für alle'],
  ['Ninguna todavía. Por ejemplo: vaciar el lavavajillas por turnos, o regar las plantas para quien quiera.', 'None yet. For example: emptying the dishwasher in turns, or watering the plants up for grabs.', 'Nenhuma ainda. Por exemplo: esvaziar a máquina da loiça por turnos, ou regar as plantas para quem quiser.', 'Nog geen. Bijvoorbeeld: om de beurt de vaatwasser uitruimen, of de planten water geven voor wie wil.', 'Ingen endnu. For eksempel: tømme opvaskemaskinen på skift, eller vande blomsterne til den der vil.', 'Jeszcze żadnych. Na przykład: rozładowanie zmywarki na zmianę albo podlewanie kwiatów dla chętnych.', 'Noch keine. Zum Beispiel: abwechselnd die Spülmaschine ausräumen, oder die Pflanzen gießen für alle.'],
  ['Ej.: Vaciar el lavavajillas', 'E.g. Empty the dishwasher', 'Ex.: Esvaziar a máquina da loiça', 'Bijv. De vaatwasser uitruimen', 'F.eks. Tøm opvaskemaskinen', 'Np. Rozładuj zmywarkę', 'z. B. Spülmaschine ausräumen'],
  ['Ej.: Regar las plantas', 'E.g. Water the plants', 'Ex.: Regar as plantas', 'Bijv. De planten water geven', 'F.eks. Vand blomsterne', 'Np. Podlej kwiaty', 'z. B. Pflanzen gießen'],
  ['Tarea compartida', 'Shared chore', 'Tarefa partilhada', 'Gedeeld klusje', 'Delt opgave', 'Wspólny obowiązek', 'Gemeinsame Aufgabe'],
  ['Por orden:', 'In order:', 'Por ordem:', 'Op volgorde:', 'I rækkefølge:', 'Po kolei:', 'Reihenfolge:'],
  ['Pueden hacerla:', 'Who can do it:', 'Quem a pode fazer:', 'Wie mag het doen:', 'Hvem må gøre det:', 'Kto może to zrobić:', 'Wer darf es machen:'],
  ['Empieza', 'Starts', 'Começa', 'Begint', 'Starter', 'Zaczyna', 'Beginnt'],
  ['Elige al menos dos personas.', 'Pick at least two people.', 'Escolha pelo menos duas pessoas.', 'Kies minstens twee personen.', 'Vælg mindst to personer.', 'Wybierz co najmniej dwie osoby.', 'Wähle mindestens zwei Personen.'],
  ['Elige al menos una persona.', 'Pick at least one person.', 'Escolha pelo menos uma pessoa.', 'Kies minstens één persoon.', 'Vælg mindst én person.', 'Wybierz co najmniej jedną osobę.', 'Wähle mindestens eine Person.'],
  ['Hecha por {name} · ahora le toca a {next}', 'Done by {name} · {next}\'s turn next', 'Feita por {name} · a seguir é a vez de {next}', 'Gedaan door {name} · daarna is {next} aan de beurt', 'Klaret af {name} · derefter er det {next}s tur', 'Zrobione przez: {name} · następna kolej: {next}', 'Erledigt von {name} · danach ist {next} dran'],
  ['Le toca a {name}', '{name}\'s turn', 'É a vez de {name}', '{name} is aan de beurt', 'Det er {name}s tur', 'Kolej: {name}', '{name} ist dran'],
  ['Hecha por {name}', 'Done by {name}', 'Feita por {name}', 'Gedaan door {name}', 'Klaret af {name}', 'Zrobione przez: {name}', 'Erledigt von {name}'],
  ['Ahora le toca a {name}', '{name}\'s turn next', 'A seguir é a vez de {name}', 'Daarna is {name} aan de beurt', 'Derefter er det {name}s tur', 'Następna kolej: {name}', 'Danach ist {name} dran'],
  ['Ya la ha hecho otra persona.', 'Someone else already did it.', 'Outra pessoa já a fez.', 'Iemand anders heeft het al gedaan.', 'En anden har allerede gjort det.', 'Ktoś inny już to zrobił.', 'Jemand anderes hat es schon gemacht.'],
];

export const ROWS_CHORES: [string, string, string][] = ROWS.map(([es, en, pt]) => [es, en, pt]);
export const NL_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[3]]));
export const DA_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[4]]));
export const PL_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[5]]));
export const DE_CHORES: Record<string, string> = Object.fromEntries(ROWS.map((r) => [r[0], r[6]]));
