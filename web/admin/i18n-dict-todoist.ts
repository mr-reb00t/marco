// Todoist on the Tareas page (#56), its activity entries and the to-do lists on the Estado page. Admin text keyed by
// the Spanish string t() takes. Each row is [es, en, pt, nl, da, pl, de, ca]. ROWS_TODOIST feeds EN and PT
// (i18n-dict.ts); NL_TODOIST, DA_TODOIST, PL_TODOIST, DE_TODOIST and CA_TODOIST are spread into NL, DA, PL, DE and CA.
export const ROWS_TODOIST_ALL: [string, string, string, string, string, string, string, string][] = [
  // the activity log
  ['Cuenta de Todoist vinculada: {name}', 'Todoist account linked: {name}', 'Conta Todoist associada: {name}', 'Todoist-account gekoppeld: {name}', 'Todoist-konto tilknyttet: {name}', 'Połączono konto Todoist: {name}', 'Todoist-Konto verknüpft: {name}', 'Compte de Todoist vinculat: {name}'],
  ['Cuenta de Todoist vinculada', 'Todoist account linked', 'Conta Todoist associada', 'Todoist-account gekoppeld', 'Todoist-konto tilknyttet', 'Połączono konto Todoist', 'Todoist-Konto verknüpft', 'Compte de Todoist vinculat'],
  ['Cuenta de Todoist desvinculada', 'Todoist account unlinked', 'Conta Todoist desassociada', 'Todoist-account ontkoppeld', 'Todoist-konto frakoblet', 'Odłączono konto Todoist', 'Todoist-Konto getrennt', 'Compte de Todoist desvinculat'],
  // the Todoist card
  ['Vincular Todoist', 'Link Todoist', 'Associar Todoist', 'Todoist koppelen', 'Tilknyt Todoist', 'Połącz Todoist', 'Todoist verknüpfen', 'Vincula Todoist'],
  [
    'Las tareas pendientes de los proyectos que elijas salen junto a las de aquí, con su fecha, su hora y una estrella si tienen prioridad 1. Se actualizan cada 5 minutos.',
    'The open tasks of the projects you pick show next to the ones here, with their date, their time and a star when they are priority 1. They update every 5 minutes.',
    'As tarefas pendentes dos projetos que escolheres aparecem junto às daqui, com a data, a hora e uma estrela se tiverem prioridade 1. Atualizam-se a cada 5 minutos.',
    'De open taken van de projecten die je kiest staan naast die van hier, met hun datum, hun tijd en een ster als ze prioriteit 1 hebben. Ze worden elke 5 minuten bijgewerkt.',
    'De åbne opgaver fra de projekter, du vælger, vises sammen med dem her, med dato, klokkeslæt og en stjerne, hvis de har prioritet 1. De opdateres hvert 5. minut.',
    'Otwarte zadania z wybranych projektów pojawiają się obok tych stąd, z datą, godziną i gwiazdką, gdy mają priorytet 1. Odświeżają się co 5 minut.',
    'Die offenen Aufgaben der Projekte, die du auswählst, erscheinen neben denen von hier, mit Datum, Uhrzeit und einem Stern bei Priorität 1. Sie werden alle 5 Minuten aktualisiert.',
    "Les tasques pendents dels projectes que triïs surten al costat de les d'aquí, amb la data, l'hora i una estrella si tenen prioritat 1. S'actualitzen cada 5 minuts.",
  ],
  ['Abre Todoist en el navegador:', 'Open Todoist in your browser:', 'Abre o Todoist no navegador:', 'Open Todoist in je browser:', 'Åbn Todoist i din browser:', 'Otwórz Todoist w przeglądarce:', 'Öffne Todoist im Browser:', 'Obre Todoist al navegador:'],
  ['Configuración > Integraciones > Desarrollador', 'Settings > Integrations > Developer', 'Definições > Integrações > Programador', 'Instellingen > Integraties > Ontwikkelaar', 'Indstillinger > Integrationer > Udvikler', 'Ustawienia > Integracje > Deweloper', 'Einstellungen > Integrationen > Entwickler', 'Configuració > Integracions > Desenvolupador'],
  ['Pulsa «Copiar token de API» y pégalo aquí.', 'Click "Copy API token" and paste it here.', 'Carrega em «Copiar token de API» e cola-o aqui.', 'Klik op "API-token kopiëren" en plak het hier.', 'Klik på "Kopiér API-token", og indsæt det her.', 'Kliknij „Kopiuj token API” i wklej go tutaj.', 'Klicke auf „API-Token kopieren“ und füge ihn hier ein.', "Prem «Copia el testimoni d'API» i enganxa'l aquí."],
  [
    'Usa la cuenta cuyos proyectos quieres ver: los compartidos con ella también salen.',
    'Use the account whose projects you want to see: projects shared with it show too.',
    'Usa a conta cujos projetos queres ver: os partilhados com ela também aparecem.',
    'Gebruik het account waarvan je de projecten wilt zien: projecten die ermee gedeeld zijn, verschijnen ook.',
    'Brug den konto, hvis projekter du vil se: projekter, der er delt med den, vises også.',
    'Użyj konta, którego projekty chcesz widzieć: projekty mu udostępnione też się pojawią.',
    'Nimm das Konto, dessen Projekte du sehen willst: mit ihm geteilte Projekte erscheinen auch.',
    'Fes servir el compte els projectes del qual vols veure: els compartits amb ell també surten.',
  ],
  ['Todoist no acepta este token. Cópialo otra vez desde Todoist.', 'Todoist does not accept this token. Copy it again from Todoist.', 'O Todoist não aceita este token. Copia-o outra vez do Todoist.', 'Todoist accepteert dit token niet. Kopieer het opnieuw uit Todoist.', 'Todoist accepterer ikke dette token. Kopiér det igen fra Todoist.', 'Todoist nie akceptuje tego tokenu. Skopiuj go ponownie z Todoist.', 'Todoist akzeptiert diesen Token nicht. Kopiere ihn noch einmal aus Todoist.', 'Todoist no accepta aquest testimoni. Torna a copiar-lo de Todoist.'],
  ['Todoist pide esperar un poco. Inténtalo en unos minutos.', 'Todoist asks to wait a little. Try again in a few minutes.', 'O Todoist pede para esperar um pouco. Tenta daqui a uns minutos.', 'Todoist vraagt even te wachten. Probeer het over een paar minuten opnieuw.', 'Todoist beder dig vente lidt. Prøv igen om et par minutter.', 'Todoist prosi o chwilę cierpliwości. Spróbuj za kilka minut.', 'Todoist bittet, kurz zu warten. Versuche es in ein paar Minuten noch einmal.', 'Todoist demana esperar una mica. Torna-ho a provar d’aquí a uns minuts.'],
  ['Todoist no responde. Inténtalo más tarde.', 'Todoist does not answer. Try again later.', 'O Todoist não responde. Tenta mais tarde.', 'Todoist reageert niet. Probeer het later opnieuw.', 'Todoist svarer ikke. Prøv igen senere.', 'Todoist nie odpowiada. Spróbuj później.', 'Todoist antwortet nicht. Versuche es später noch einmal.', 'Todoist no respon. Torna-ho a provar més tard.'],
  ['¿Desvincular Todoist?', 'Unlink Todoist?', 'Desassociar o Todoist?', 'Todoist ontkoppelen?', 'Frakoble Todoist?', 'Odłączyć Todoist?', 'Todoist trennen?', 'Vols desvincular Todoist?'],
  [
    'Marco borra el token y deja de mostrar sus tareas. Si quieres, puedes crear un token nuevo en Todoist para que este deje de valer.',
    'Marco deletes the token and stops showing its tasks. If you like, you can make a new token in Todoist so this one stops working.',
    'O Marco apaga o token e deixa de mostrar as tarefas. Se quiseres, podes criar um token novo no Todoist para que este deixe de funcionar.',
    'Marco wist het token en toont de taken niet meer. Als je wilt, maak je in Todoist een nieuw token zodat dit niet meer werkt.',
    'Marco sletter tokenet og holder op med at vise opgaverne. Hvis du vil, kan du lave et nyt token i Todoist, så dette holder op med at virke.',
    'Marco usuwa token i przestaje pokazywać zadania. Jeśli chcesz, utwórz nowy token w Todoist, aby ten przestał działać.',
    'Marco löscht den Token und zeigt die Aufgaben nicht mehr an. Wenn du willst, erstellst du in Todoist einen neuen Token, damit dieser nicht mehr gilt.',
    "Marco esborra el testimoni i deixa de mostrar-ne les tasques. Si vols, pots crear un testimoni nou a Todoist perquè aquest deixi de valer.",
  ],
  [
    'Todoist ya no acepta el token guardado. Copia el nuevo desde Todoist y pulsa «Reemplazar».',
    'Todoist no longer accepts the saved token. Copy the new one from Todoist and click "Replace".',
    'O Todoist já não aceita o token guardado. Copia o novo do Todoist e carrega em «Substituir».',
    'Todoist accepteert het opgeslagen token niet meer. Kopieer het nieuwe uit Todoist en klik op "Vervangen".',
    'Todoist accepterer ikke længere det gemte token. Kopiér det nye fra Todoist, og klik på "Erstat".',
    'Todoist nie akceptuje już zapisanego tokenu. Skopiuj nowy z Todoist i kliknij „Zastąp”.',
    'Todoist akzeptiert den gespeicherten Token nicht mehr. Kopiere den neuen aus Todoist und klicke auf „Ersetzen“.',
    'Todoist ja no accepta el testimoni desat. Copia el nou de Todoist i prem «Substitueix».',
  ],
  ['No se pudieron leer los proyectos de Todoist. Inténtalo más tarde.', 'Could not read the Todoist projects. Try again later.', 'Não foi possível ler os projetos do Todoist. Tenta mais tarde.', 'De Todoist-projecten konden niet worden gelezen. Probeer het later opnieuw.', 'Todoist-projekterne kunne ikke læses. Prøv igen senere.', 'Nie udało się odczytać projektów Todoist. Spróbuj później.', 'Die Todoist-Projekte konnten nicht gelesen werden. Versuche es später noch einmal.', "No s'han pogut llegir els projectes de Todoist. Torna-ho a provar més tard."],
  ['Esta cuenta no tiene proyectos.', 'This account has no projects.', 'Esta conta não tem projetos.', 'Dit account heeft geen projecten.', 'Denne konto har ingen projekter.', 'To konto nie ma projektów.', 'Dieses Konto hat keine Projekte.', 'Aquest compte no té projectes.'],
  [
    'Una tarea de Todoist tocada en la pantalla se marca como hecha también en Todoist. Es el mismo ajuste que el de las rutinas de Familia. No funciona en modo privado.',
    'A Todoist task tapped on the screen is marked done in Todoist too. It is the same setting as for the Family routines. It does not work in private mode.',
    'Uma tarefa do Todoist tocada no ecrã fica concluída também no Todoist. É a mesma definição das rotinas da Família. Não funciona no modo privado.',
    'Een Todoist-taak die je op het scherm aantikt, wordt ook in Todoist afgevinkt. Het is dezelfde instelling als voor de routines van Gezin. Werkt niet in privémodus.',
    'En Todoist-opgave, der trykkes på skærmen, markeres også som udført i Todoist. Det er samme indstilling som for Familiens rutiner. Virker ikke i privat tilstand.',
    'Zadanie Todoist dotknięte na ekranie zostaje odhaczone także w Todoist. To to samo ustawienie co dla rutyn Rodziny. Nie działa w trybie prywatnym.',
    'Eine auf dem Bildschirm angetippte Todoist-Aufgabe wird auch in Todoist als erledigt markiert. Es ist dieselbe Einstellung wie für die Routinen der Familie. Im privaten Modus geht es nicht.',
    'Una tasca de Todoist tocada a la pantalla es marca com a feta també a Todoist. És el mateix ajust que el de les rutines de Família. No funciona en mode privat.',
  ],
  ['Ya no está en esta cuenta', 'No longer in this account', 'Já não está nesta conta', 'Niet meer in dit account', 'Ikke længere på denne konto', 'Nie ma go już na tym koncie', 'Nicht mehr in diesem Konto', 'Ja no és en aquest compte'],
  // the "tick from the screen" hint when To Do or Google Tasks cards are on the page too
  [
    'Una tarea de To Do o de Todoist tocada en la pantalla se marca como hecha también allí. Es el mismo ajuste que el de las rutinas de Familia. No funciona en modo privado.',
    'A To Do or Todoist task tapped on the screen is marked done there too. It is the same setting as for the Family routines. It does not work in private mode.',
    'Uma tarefa do To Do ou do Todoist tocada no ecrã fica concluída também lá. É a mesma definição das rotinas da Família. Não funciona no modo privado.',
    'Een To Do- of Todoist-taak die je op het scherm aantikt, wordt daar ook afgevinkt. Het is dezelfde instelling als voor de routines van Gezin. Werkt niet in privémodus.',
    'En To Do- eller Todoist-opgave, der trykkes på skærmen, markeres også som udført dér. Det er samme indstilling som for Familiens rutiner. Virker ikke i privat tilstand.',
    'Zadanie z To Do lub Todoist dotknięte na ekranie zostaje odhaczone także tam. To to samo ustawienie co dla rutyn Rodziny. Nie działa w trybie prywatnym.',
    'Eine auf dem Bildschirm angetippte To-Do- oder Todoist-Aufgabe wird auch dort als erledigt markiert. Es ist dieselbe Einstellung wie für die Routinen der Familie. Im privaten Modus geht es nicht.',
    "Una tasca de To Do o de Todoist tocada a la pantalla es marca com a feta també allà. És el mateix ajust que el de les rutines de Família. No funciona en mode privat.",
  ],
  [
    'Una tarea de Google Tasks o de Todoist tocada en la pantalla se marca como hecha también allí. Es el mismo ajuste que el de las rutinas de Familia. No funciona en modo privado.',
    'A Google Tasks or Todoist task tapped on the screen is marked done there too. It is the same setting as for the Family routines. It does not work in private mode.',
    'Uma tarefa do Google Tasks ou do Todoist tocada no ecrã fica concluída também lá. É a mesma definição das rotinas da Família. Não funciona no modo privado.',
    'Een Google Tasks- of Todoist-taak die je op het scherm aantikt, wordt daar ook afgevinkt. Het is dezelfde instelling als voor de routines van Gezin. Werkt niet in privémodus.',
    'En Google Tasks- eller Todoist-opgave, der trykkes på skærmen, markeres også som udført dér. Det er samme indstilling som for Familiens rutiner. Virker ikke i privat tilstand.',
    'Zadanie z Google Tasks lub Todoist dotknięte na ekranie zostaje odhaczone także tam. To to samo ustawienie co dla rutyn Rodziny. Nie działa w trybie prywatnym.',
    'Eine auf dem Bildschirm angetippte Google-Tasks- oder Todoist-Aufgabe wird auch dort als erledigt markiert. Es ist dieselbe Einstellung wie für die Routinen der Familie. Im privaten Modus geht es nicht.',
    "Una tasca de Google Tasks o de Todoist tocada a la pantalla es marca com a feta també allà. És el mateix ajust que el de les rutines de Família. No funciona en mode privat.",
  ],
  [
    'Una tarea de To Do, Google Tasks o Todoist tocada en la pantalla se marca como hecha también allí. Es el mismo ajuste que el de las rutinas de Familia. No funciona en modo privado.',
    'A To Do, Google Tasks or Todoist task tapped on the screen is marked done there too. It is the same setting as for the Family routines. It does not work in private mode.',
    'Uma tarefa do To Do, do Google Tasks ou do Todoist tocada no ecrã fica concluída também lá. É a mesma definição das rotinas da Família. Não funciona no modo privado.',
    'Een To Do-, Google Tasks- of Todoist-taak die je op het scherm aantikt, wordt daar ook afgevinkt. Het is dezelfde instelling als voor de routines van Gezin. Werkt niet in privémodus.',
    'En To Do-, Google Tasks- eller Todoist-opgave, der trykkes på skærmen, markeres også som udført dér. Det er samme indstilling som for Familiens rutiner. Virker ikke i privat tilstand.',
    'Zadanie z To Do, Google Tasks lub Todoist dotknięte na ekranie zostaje odhaczone także tam. To to samo ustawienie co dla rutyn Rodziny. Nie działa w trybie prywatnym.',
    'Eine auf dem Bildschirm angetippte To-Do-, Google-Tasks- oder Todoist-Aufgabe wird auch dort als erledigt markiert. Es ist dieselbe Einstellung wie für die Routinen der Familie. Im privaten Modus geht es nicht.',
    "Una tasca de To Do, Google Tasks o Todoist tocada a la pantalla es marca com a feta també allà. És el mateix ajust que el de les rutines de Família. No funciona en mode privat.",
  ],
  // the to-do lists on the Estado page
  ['Listas de tareas', 'To-do lists', 'Listas de tarefas', 'Takenlijsten', 'Opgavelister', 'Listy zadań', 'Aufgabenlisten', 'Llistes de tasques'],
  ['Última lectura', 'Last read', 'Última leitura', 'Laatst gelezen', 'Sidst læst', 'Ostatni odczyt', 'Zuletzt gelesen', 'Última lectura'],
  ['Vuelve a vincular la cuenta', 'Link the account again', 'Volta a associar a conta', 'Koppel het account opnieuw', 'Tilknyt kontoen igen', 'Połącz konto ponownie', 'Verknüpfe das Konto erneut', 'Torna a vincular el compte'],
  ['Demasiadas peticiones: se reintenta sola', 'Too many requests: it tries again by itself', 'Demasiados pedidos: tenta outra vez sozinha', 'Te veel verzoeken: het wordt vanzelf opnieuw geprobeerd', 'For mange forespørgsler: prøver igen af sig selv', 'Za dużo zapytań: ponowi się samo', 'Zu viele Anfragen: wird von selbst wiederholt', 'Massa peticions: es torna a provar sola'],
  ['La lista ya no existe', 'The list no longer exists', 'A lista já não existe', 'De lijst bestaat niet meer', 'Listen findes ikke længere', 'Lista już nie istnieje', 'Die Liste gibt es nicht mehr', 'La llista ja no existeix'],
  ['No se pudo leer ({code})', 'Could not read it ({code})', 'Não foi possível ler ({code})', 'Kon niet worden gelezen ({code})', 'Kunne ikke læses ({code})', 'Nie udało się odczytać ({code})', 'Konnte nicht gelesen werden ({code})', "No s'ha pogut llegir ({code})"],
];

export const ROWS_TODOIST: [string, string, string][] = ROWS_TODOIST_ALL.map(([es, en, pt]) => [es, en, pt]);
export const NL_TODOIST: Record<string, string> = Object.fromEntries(ROWS_TODOIST_ALL.map((r) => [r[0], r[3]]));
export const DA_TODOIST: Record<string, string> = Object.fromEntries(ROWS_TODOIST_ALL.map((r) => [r[0], r[4]]));
export const PL_TODOIST: Record<string, string> = Object.fromEntries(ROWS_TODOIST_ALL.map((r) => [r[0], r[5]]));
export const DE_TODOIST: Record<string, string> = Object.fromEntries(ROWS_TODOIST_ALL.map((r) => [r[0], r[6]]));
export const CA_TODOIST: Record<string, string> = Object.fromEntries(ROWS_TODOIST_ALL.map((r) => [r[0], r[7]]));
