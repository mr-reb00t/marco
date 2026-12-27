// The texts of the lists on the phone pages and in the admin (web/lists/Lists.tsx), keyed by the Spanish string, as
// the admin's t(). Each row is [es, en, pt, nl, da, pl, de, ca]. Its own table, so a phone page stays small.
import type { Lang } from '../shared/types';

export const ROWS: [string, string, string, string, string, string, string, string][] = [
  ['Listas', 'Lists', 'Listas', 'Lijsten', 'Lister', 'Listy', 'Listen', 'Llistes'],
  ['Añadir a la lista', 'Add to the list', 'Adicionar à lista', 'Toevoegen aan de lijst', 'Føj til listen', 'Dodaj do listy', 'Zur Liste hinzufügen', 'Afegeix a la llista'],
  ['Nueva tarea', 'New task', 'Nova tarefa', 'Nieuwe taak', 'Ny opgave', 'Nowe zadanie', 'Neue Aufgabe', 'Tasca nova'],
  ['Añadir', 'Add', 'Adicionar', 'Toevoegen', 'Tilføj', 'Dodaj', 'Hinzufügen', 'Afegeix'],
  ['No hay nada que comprar', 'Nothing to buy', 'Nada para comprar', 'Niets te kopen', 'Intet at købe', 'Nic do kupienia', 'Nichts einzukaufen', 'No hi ha res per comprar'],
  ['Nada pendiente', 'Nothing to do', 'Nada pendente', 'Niets te doen', 'Intet at gøre', 'Nic do zrobienia', 'Nichts zu tun', 'Res pendent'],
  ['Por comprar: {n}', 'To buy: {n}', 'Por comprar: {n}', 'Te kopen: {n}', 'Skal købes: {n}', 'Do kupienia: {n}', 'Einzukaufen: {n}', 'Per comprar: {n}'],
  ['Pendientes: {n}', 'To do: {n}', 'Pendentes: {n}', 'Te doen: {n}', 'Mangler: {n}', 'Do zrobienia: {n}', 'Offen: {n}', 'Pendents: {n}'],
  ['En el carro: {n}', 'In the basket: {n}', 'No carrinho: {n}', 'In het mandje: {n}', 'I kurven: {n}', 'W koszyku: {n}', 'Im Korb: {n}', 'Al carretó: {n}'],
  ['Hechas: {n}', 'Done: {n}', 'Feitas: {n}', 'Klaar: {n}', 'Færdige: {n}', 'Zrobione: {n}', 'Erledigt: {n}', 'Fetes: {n}'],
  ['Quitar las marcadas', 'Clear ticked', 'Limpar marcados', 'Afgevinkte wissen', 'Fjern afkrydsede', 'Usuń zaznaczone', 'Abgehakte entfernen', 'Treu les marcades'],
  ['Sin conexión. Los cambios se envían al volver.', 'No connection. Changes are sent when it is back.', 'Sem ligação. As alterações são enviadas quando voltar.', 'Geen verbinding. Wijzigingen worden later verstuurd.', 'Ingen forbindelse. Ændringer sendes, når den er tilbage.', 'Brak połączenia. Zmiany zostaną wysłane później.', 'Keine Verbindung. Änderungen werden später gesendet.', 'Sense connexió. Els canvis s\'envien quan torni.'],
  ['Por enviar: {n}', 'To send: {n}', 'Por enviar: {n}', 'Te versturen: {n}', 'Skal sendes: {n}', 'Do wysłania: {n}', 'Zu senden: {n}', 'Per enviar: {n}'],
  ['Cargando…', 'Loading…', 'A carregar…', 'Laden…', 'Indlæser…', 'Wczytywanie…', 'Lädt…', 'S\'està carregant…'],
  ['Editar {item}', 'Edit {item}', 'Editar {item}', '{item} bewerken', 'Rediger {item}', 'Edytuj: {item}', '{item} bearbeiten', 'Edita {item}'],
  ['Texto', 'Text', 'Texto', 'Tekst', 'Tekst', 'Tekst', 'Text', 'Text'],
  ['Cantidad', 'Quantity', 'Quantidade', 'Hoeveelheid', 'Antal', 'Ilość', 'Menge', 'Quantitat'],
  ['Unidad', 'Unit', 'Unidade', 'Eenheid', 'Enhed', 'Jednostka', 'Einheit', 'Unitat'],
  ['Menos', 'Less', 'Menos', 'Minder', 'Færre', 'Mniej', 'Weniger', 'Menys'],
  ['Más', 'More', 'Mais', 'Meer', 'Flere', 'Więcej', 'Mehr', 'Més'],
  ['uds.', 'pcs', 'un.', 'st.', 'stk.', 'szt.', 'Stk.', 'u.'],
  ['Pasillo', 'Aisle', 'Corredor', 'Afdeling', 'Afdeling', 'Dział', 'Abteilung', 'Passadís'],
  ['Se recuerda para la próxima vez.', 'Remembered for next time.', 'Fica guardado para a próxima vez.', 'Wordt onthouden voor de volgende keer.', 'Huskes til næste gang.', 'Zapamiętane na następny raz.', 'Wird für das nächste Mal gemerkt.', 'Es recorda per a la pròxima vegada.'],
  ['Subir', 'Move up', 'Subir', 'Omhoog', 'Flyt op', 'W górę', 'Nach oben', 'Puja'],
  ['Bajar', 'Move down', 'Descer', 'Omlaag', 'Flyt ned', 'W dół', 'Nach unten', 'Baixa'],
  ['Guardar', 'Save', 'Guardar', 'Opslaan', 'Gem', 'Zapisz', 'Speichern', 'Desa'],
  ['Cancelar', 'Cancel', 'Cancelar', 'Annuleren', 'Annuller', 'Anuluj', 'Abbrechen', 'Cancel·la'],
  ['Cerrar', 'Close', 'Fechar', 'Sluiten', 'Luk', 'Zamknij', 'Schließen', 'Tanca'],
  ['Volver', 'Back', 'Voltar', 'Terug', 'Tilbage', 'Wstecz', 'Zurück', 'Torna'],
  ['Quitar de la lista', 'Remove from the list', 'Tirar da lista', 'Van de lijst halen', 'Fjern fra listen', 'Usuń z listy', 'Von der Liste nehmen', 'Treu de la llista'],
  ['{item}: ahora {qty}', '{item}: now {qty}', '{item}: agora {qty}', '{item}: nu {qty}', '{item}: nu {qty}', '{item}: teraz {qty}', '{item}: jetzt {qty}', '{item}: ara {qty}'],
  ['Ya estaba en la lista: {item}', 'Already on the list: {item}', 'Já estava na lista: {item}', 'Stond al op de lijst: {item}', 'Var allerede på listen: {item}', 'Już na liście: {item}', 'Schon auf der Liste: {item}', 'Ja era a la llista: {item}'],
  ['La lista está llena. Quita las marcadas.', 'The list is full. Clear the ticked ones.', 'A lista está cheia. Limpe os marcados.', 'De lijst is vol. Wis de afgevinkte.', 'Listen er fuld. Fjern de afkrydsede.', 'Lista jest pełna. Usuń zaznaczone.', 'Die Liste ist voll. Entferne die abgehakten.', 'La llista és plena. Treu les marcades.'],
  ['No se pudo guardar un cambio.', 'A change could not be saved.', 'Não foi possível guardar uma alteração.', 'Een wijziging kon niet worden opgeslagen.', 'En ændring kunne ikke gemmes.', 'Nie udało się zapisać zmiany.', 'Eine Änderung konnte nicht gespeichert werden.', 'No s\'ha pogut desar un canvi.'],
  ['Añadir ingredientes a la compra', 'Add ingredients to the shopping', 'Adicionar ingredientes às compras', 'Ingrediënten op de boodschappenlijst', 'Føj ingredienser til indkøb', 'Dodaj składniki do zakupów', 'Zutaten auf die Einkaufsliste', 'Afegeix ingredients a la compra'],
  ['¿De qué días?', 'Which days?', 'De que dias?', 'Van welke dagen?', 'Fra hvilke dage?', 'Z których dni?', 'Von welchen Tagen?', 'De quins dies?'],
  ['¿En qué lista?', 'On which list?', 'Em que lista?', 'Op welke lijst?', 'På hvilken liste?', 'Na którą listę?', 'Auf welche Liste?', 'A quina llista?'],
  ['Hoy', 'Today', 'Hoje', 'Vandaag', 'I dag', 'Dziś', 'Heute', 'Avui'],
  ['Mañana', 'Tomorrow', 'Amanhã', 'Morgen', 'I morgen', 'Jutro', 'Morgen', 'Demà'],
  ['No hay menú para los próximos días.', 'There is no menu for the coming days.', 'Não há ementa para os próximos dias.', 'Er is geen menu voor de komende dagen.', 'Der er ingen madplan for de næste dage.', 'Brak menu na najbliższe dni.', 'Für die nächsten Tage gibt es keinen Speiseplan.', 'No hi ha menú per als pròxims dies.'],
  ['Primero crea una lista de la compra en la sección Tareas del panel.', 'First create a shopping list on the To-do page of the admin.', 'Primeiro crie uma lista de compras na secção Tarefas do painel.', 'Maak eerst een boodschappenlijst op de pagina Taken van het beheer.', 'Opret først en indkøbsliste på siden Opgaver i administrationen.', 'Najpierw utwórz listę zakupów na stronie Zadania w panelu.', 'Lege zuerst auf der Seite Aufgaben im Admin-Bereich eine Einkaufsliste an.', 'Primer crea una llista de la compra a la secció Tasques del panell.'],
  ['Ver ingredientes', 'See ingredients', 'Ver ingredientes', 'Ingrediënten bekijken', 'Se ingredienser', 'Pokaż składniki', 'Zutaten ansehen', 'Mostra els ingredients'],
  ['Buscando los ingredientes…', 'Looking up the ingredients…', 'A procurar os ingredientes…', 'Ingrediënten zoeken…', 'Finder ingredienserne…', 'Szukam składników…', 'Zutaten werden gesucht…', 'S\'estan buscant els ingredients…'],
  ['Ya añadido', 'Already added', 'Já adicionado', 'Al toegevoegd', 'Allerede tilføjet', 'Już dodane', 'Schon hinzugefügt', 'Ja afegit'],
  ['ya en la lista', 'already on the list', 'já na lista', 'staat al op de lijst', 'allerede på listen', 'już na liście', 'schon auf der Liste', 'ja a la llista'],
  ['Mealie no responde. Escribe lo que haga falta.', 'Mealie does not answer. Type what you need.', 'O Mealie não responde. Escreva o que for preciso.', 'Mealie antwoordt niet. Typ wat je nodig hebt.', 'Mealie svarer ikke. Skriv, hvad du mangler.', 'Mealie nie odpowiada. Wpisz, czego potrzebujesz.', 'Mealie antwortet nicht. Schreib auf, was du brauchst.', 'El Mealie no respon. Escriu el que calgui.'],
  ['Escribe qué lleva y se recordará para otra vez.', 'Type what it needs and it is remembered for next time.', 'Escreva o que leva e fica guardado para outra vez.', 'Typ wat erin gaat, dan wordt het onthouden.', 'Skriv, hvad der skal i, så huskes det til næste gang.', 'Wpisz składniki, a zostaną zapamiętane.', 'Schreib die Zutaten auf, sie werden für das nächste Mal gemerkt.', 'Escriu què porta i es recordarà per a una altra vegada.'],
  ['Otro ingrediente', 'Another ingredient', 'Outro ingrediente', 'Nog een ingrediënt', 'En ingrediens mere', 'Kolejny składnik', 'Weitere Zutat', 'Un altre ingredient'],
  ['Añadir a {list}: {n}', 'Add to {list}: {n}', 'Adicionar a {list}: {n}', 'Naar {list}: {n}', 'Føj til {list}: {n}', 'Dodaj do {list}: {n}', 'Auf {list}: {n}', 'Afegeix a {list}: {n}'],
  ['Añadidos a {list}: {n}', 'Added to {list}: {n}', 'Adicionados a {list}: {n}', 'Toegevoegd aan {list}: {n}', 'Føjet til {list}: {n}', 'Dodano do {list}: {n}', 'Auf {list} gesetzt: {n}', 'Afegits a {list}: {n}'],
  ['Los ingredientes de {meals} ya se añadieron. ¿Añadirlos otra vez?', 'The ingredients of {meals} were already added. Add them again?', 'Os ingredientes de {meals} já foram adicionados. Adicionar outra vez?', 'De ingrediënten van {meals} zijn al toegevoegd. Nog een keer toevoegen?', 'Ingredienserne til {meals} er allerede tilføjet. Tilføj dem igen?', 'Składniki do {meals} zostały już dodane. Dodać je ponownie?', 'Die Zutaten von {meals} sind schon auf der Liste. Noch einmal hinzufügen?', 'Els ingredients de {meals} ja s\'han afegit. Vols afegir-los una altra vegada?'],
  ['Añadir otra vez', 'Add again', 'Adicionar outra vez', 'Nog een keer', 'Tilføj igen', 'Dodaj ponownie', 'Noch einmal', 'Afegeix-los'],
  ['No se pudo hacer. Inténtalo otra vez.', 'That did not work. Try again.', 'Não foi possível. Tente outra vez.', 'Dat lukte niet. Probeer het opnieuw.', 'Det virkede ikke. Prøv igen.', 'Nie udało się. Spróbuj ponownie.', 'Das hat nicht geklappt. Versuch es noch einmal.', 'No s\'ha pogut fer. Torna-ho a provar.'],
  ['Desayuno', 'Breakfast', 'Pequeno-almoço', 'Ontbijt', 'Morgenmad', 'Śniadanie', 'Frühstück', 'Esmorzar'],
  ['Comida', 'Lunch', 'Almoço', 'Lunch', 'Frokost', 'Obiad', 'Mittagessen', 'Dinar'],
  ['Merienda', 'Snack', 'Lanche', 'Tussendoortje', 'Mellemmåltid', 'Podwieczorek', 'Snack', 'Berenar'],
  ['Cena', 'Dinner', 'Jantar', 'Avondeten', 'Aftensmad', 'Kolacja', 'Abendessen', 'Sopar'],
];

const COLUMN: Record<Lang, number> = { es: 0, en: 1, pt: 2, nl: 3, da: 4, pl: 5, de: 6, ca: 7 };
const BY_KEY = new Map(ROWS.map((r) => [r[0], r]));

export type Tr = (key: string, vars?: Record<string, string | number>) => string;

/** The texts in `lang`: tr('Por comprar: {n}', { n: 3 }). */
export const listTexts = (lang: Lang): Tr => (key, vars) => {
  const row = BY_KEY.get(key);
  const s = row ? row[COLUMN[lang] ?? 1] : key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
};
