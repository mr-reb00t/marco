// The texts of the lists on the phone pages and in the admin (web/lists/Lists.tsx), keyed by the Spanish string, as
// the admin's t(). Each row is [es, en, pt, nl, da, pl, de, ca, fr, it]. Its own table, so a phone page stays small.
import type { Lang } from '../shared/types';

export const ROWS: [string, string, string, string, string, string, string, string, string, string][] = [
  ['Listas', 'Lists', 'Listas', 'Lijsten', 'Lister', 'Listy', 'Listen', 'Llistes', 'Listes', 'Liste'],
  ['Añadir a la lista', 'Add to the list', 'Adicionar à lista', 'Toevoegen aan de lijst', 'Føj til listen', 'Dodaj do listy', 'Zur Liste hinzufügen', 'Afegeix a la llista', 'Ajouter à la liste', 'Aggiungi alla lista'],
  ['Nueva tarea', 'New task', 'Nova tarefa', 'Nieuwe taak', 'Ny opgave', 'Nowe zadanie', 'Neue Aufgabe', 'Tasca nova', 'Nouvelle tâche', 'Nuova attività'],
  ['Añadir', 'Add', 'Adicionar', 'Toevoegen', 'Tilføj', 'Dodaj', 'Hinzufügen', 'Afegeix', 'Ajouter', 'Aggiungi'],
  ['No hay nada que comprar', 'Nothing to buy', 'Nada para comprar', 'Niets te kopen', 'Intet at købe', 'Nic do kupienia', 'Nichts einzukaufen', 'No hi ha res per comprar', 'Rien à acheter', 'Niente da comprare'],
  ['Nada pendiente', 'Nothing to do', 'Nada pendente', 'Niets te doen', 'Intet at gøre', 'Nic do zrobienia', 'Nichts zu tun', 'Res pendent', 'Rien à faire', 'Niente da fare'],
  ['Por comprar: {n}', 'To buy: {n}', 'Por comprar: {n}', 'Te kopen: {n}', 'Skal købes: {n}', 'Do kupienia: {n}', 'Einzukaufen: {n}', 'Per comprar: {n}', 'À acheter : {n}', 'Da comprare: {n}'],
  ['Pendientes: {n}', 'To do: {n}', 'Pendentes: {n}', 'Te doen: {n}', 'Mangler: {n}', 'Do zrobienia: {n}', 'Offen: {n}', 'Pendents: {n}', 'À faire : {n}', 'Da fare: {n}'],
  ['En el carro: {n}', 'In the basket: {n}', 'No carrinho: {n}', 'In het mandje: {n}', 'I kurven: {n}', 'W koszyku: {n}', 'Im Korb: {n}', 'Al carretó: {n}', 'Dans le panier : {n}', 'Nel carrello: {n}'],
  ['Hechas: {n}', 'Done: {n}', 'Feitas: {n}', 'Klaar: {n}', 'Færdige: {n}', 'Zrobione: {n}', 'Erledigt: {n}', 'Fetes: {n}', 'Faites : {n}', 'Fatte: {n}'],
  ['Quitar las marcadas', 'Clear ticked', 'Limpar marcados', 'Afgevinkte wissen', 'Fjern afkrydsede', 'Usuń zaznaczone', 'Abgehakte entfernen', 'Treu les marcades', 'Retirer les articles cochés', 'Togli le voci spuntate'],
  ['Sin conexión. Los cambios se envían al volver.', 'No connection. Changes are sent when it is back.', 'Sem ligação. As alterações são enviadas quando voltar.', 'Geen verbinding. Wijzigingen worden later verstuurd.', 'Ingen forbindelse. Ændringer sendes, når den er tilbage.', 'Brak połączenia. Zmiany zostaną wysłane później.', 'Keine Verbindung. Änderungen werden später gesendet.', 'Sense connexió. Els canvis s\'envien quan torni.', 'Pas de connexion. Les changements partent dès son retour.', 'Nessuna connessione. Le modifiche partono appena torna.'],
  ['Por enviar: {n}', 'To send: {n}', 'Por enviar: {n}', 'Te versturen: {n}', 'Skal sendes: {n}', 'Do wysłania: {n}', 'Zu senden: {n}', 'Per enviar: {n}', 'À envoyer : {n}', 'Da inviare: {n}'],
  ['Cargando…', 'Loading…', 'A carregar…', 'Laden…', 'Indlæser…', 'Wczytywanie…', 'Lädt…', 'S\'està carregant…', 'Chargement…', 'Caricamento…'],
  ['Editar {item}', 'Edit {item}', 'Editar {item}', '{item} bewerken', 'Rediger {item}', 'Edytuj: {item}', '{item} bearbeiten', 'Edita {item}', 'Modifier {item}', 'Modifica {item}'],
  ['Texto', 'Text', 'Texto', 'Tekst', 'Tekst', 'Tekst', 'Text', 'Text', 'Texte', 'Testo'],
  ['Cantidad', 'Quantity', 'Quantidade', 'Hoeveelheid', 'Antal', 'Ilość', 'Menge', 'Quantitat', 'Quantité', 'Quantità'],
  ['Unidad', 'Unit', 'Unidade', 'Eenheid', 'Enhed', 'Jednostka', 'Einheit', 'Unitat', 'Unité', 'Unità'],
  ['Menos', 'Less', 'Menos', 'Minder', 'Færre', 'Mniej', 'Weniger', 'Menys', 'Moins', 'Meno'],
  ['Más', 'More', 'Mais', 'Meer', 'Flere', 'Więcej', 'Mehr', 'Més', 'Plus', 'Più'],
  ['uds.', 'pcs', 'un.', 'st.', 'stk.', 'szt.', 'Stk.', 'u.', 'pcs', 'pz'],
  ['Pasillo', 'Aisle', 'Corredor', 'Afdeling', 'Afdeling', 'Dział', 'Abteilung', 'Passadís', 'Rayon', 'Reparto'],
  ['Se recuerda para la próxima vez.', 'Remembered for next time.', 'Fica guardado para a próxima vez.', 'Wordt onthouden voor de volgende keer.', 'Huskes til næste gang.', 'Zapamiętane na następny raz.', 'Wird für das nächste Mal gemerkt.', 'Es recorda per a la pròxima vegada.', 'Retenu pour la prochaine fois.', 'Viene ricordato per la prossima volta.'],
  ['Mover {item}', 'Move {item}', 'Mover {item}', '{item} verplaatsen', 'Flyt {item}', 'Przesuń: {item}', '{item} verschieben', 'Mou {item}', 'Déplacer {item}', 'Sposta {item}'],
  ['Arrastra para mover, o usa las flechas', 'Drag to move, or use the arrow keys', 'Arrasta para mover, ou usa as setas', 'Sleep om te verplaatsen, of gebruik de pijltjestoetsen', 'Træk for at flytte, eller brug piletasterne', 'Przeciągnij, aby przesunąć, albo użyj strzałek', 'Ziehen zum Verschieben, oder nutze die Pfeiltasten', 'Arrossega per moure, o fes servir les fletxes', 'Glissez pour déplacer, ou utilisez les flèches', 'Trascina per spostare, o usa le frecce'],
  ['{item}: posición {n} de {total}', '{item}: position {n} of {total}', '{item}: posição {n} de {total}', '{item}: positie {n} van {total}', '{item}: plads {n} af {total}', '{item}: pozycja {n} z {total}', '{item}: Position {n} von {total}', '{item}: posició {n} de {total}', '{item} : position {n} sur {total}', '{item}: posizione {n} di {total}'],
  ['Guardar', 'Save', 'Guardar', 'Opslaan', 'Gem', 'Zapisz', 'Speichern', 'Desa', 'Enregistrer', 'Salva'],
  ['Cancelar', 'Cancel', 'Cancelar', 'Annuleren', 'Annuller', 'Anuluj', 'Abbrechen', 'Cancel·la', 'Annuler', 'Annulla'],
  ['Cerrar', 'Close', 'Fechar', 'Sluiten', 'Luk', 'Zamknij', 'Schließen', 'Tanca', 'Fermer', 'Chiudi'],
  ['Volver', 'Back', 'Voltar', 'Terug', 'Tilbage', 'Wstecz', 'Zurück', 'Torna', 'Retour', 'Indietro'],
  ['Quitar de la lista', 'Remove from the list', 'Tirar da lista', 'Van de lijst halen', 'Fjern fra listen', 'Usuń z listy', 'Von der Liste nehmen', 'Treu de la llista', 'Retirer de la liste', 'Togli dalla lista'],
  ['{item}: ahora {qty}', '{item}: now {qty}', '{item}: agora {qty}', '{item}: nu {qty}', '{item}: nu {qty}', '{item}: teraz {qty}', '{item}: jetzt {qty}', '{item}: ara {qty}', '{item} : maintenant {qty}', '{item}: ora {qty}'],
  ['Ya estaba en la lista: {item}', 'Already on the list: {item}', 'Já estava na lista: {item}', 'Stond al op de lijst: {item}', 'Var allerede på listen: {item}', 'Już na liście: {item}', 'Schon auf der Liste: {item}', 'Ja era a la llista: {item}', 'Déjà dans la liste : {item}', 'Era già nella lista: {item}'],
  ['La lista está llena. Quita las marcadas.', 'The list is full. Clear the ticked ones.', 'A lista está cheia. Limpe os marcados.', 'De lijst is vol. Wis de afgevinkte.', 'Listen er fuld. Fjern de afkrydsede.', 'Lista jest pełna. Usuń zaznaczone.', 'Die Liste ist voll. Entferne die abgehakten.', 'La llista és plena. Treu les marcades.', 'La liste est pleine. Retirez les articles cochés.', 'La lista è piena. Togli le voci spuntate.'],
  ['No se pudo guardar un cambio.', 'A change could not be saved.', 'Não foi possível guardar uma alteração.', 'Een wijziging kon niet worden opgeslagen.', 'En ændring kunne ikke gemmes.', 'Nie udało się zapisać zmiany.', 'Eine Änderung konnte nicht gespeichert werden.', 'No s\'ha pogut desar un canvi.', 'Un changement n’a pas pu être enregistré.', 'Non è stato possibile salvare una modifica.'],
  ['Añadir ingredientes a la compra', 'Add ingredients to the shopping', 'Adicionar ingredientes às compras', 'Ingrediënten op de boodschappenlijst', 'Føj ingredienser til indkøb', 'Dodaj składniki do zakupów', 'Zutaten auf die Einkaufsliste', 'Afegeix ingredients a la compra', 'Ajouter les ingrédients aux courses', 'Aggiungi gli ingredienti alla spesa'],
  ['¿De qué días?', 'Which days?', 'De que dias?', 'Van welke dagen?', 'Fra hvilke dage?', 'Z których dni?', 'Von welchen Tagen?', 'De quins dies?', 'Pour quels jours ?', 'Di quali giorni?'],
  ['¿En qué lista?', 'On which list?', 'Em que lista?', 'Op welke lijst?', 'På hvilken liste?', 'Na którą listę?', 'Auf welche Liste?', 'A quina llista?', 'Dans quelle liste ?', 'In quale lista?'],
  ['Hoy', 'Today', 'Hoje', 'Vandaag', 'I dag', 'Dziś', 'Heute', 'Avui', 'Aujourd’hui', 'Oggi'],
  ['Mañana', 'Tomorrow', 'Amanhã', 'Morgen', 'I morgen', 'Jutro', 'Morgen', 'Demà', 'Demain', 'Domani'],
  ['No hay menú para los próximos días.', 'There is no menu for the coming days.', 'Não há ementa para os próximos dias.', 'Er is geen menu voor de komende dagen.', 'Der er ingen madplan for de næste dage.', 'Brak menu na najbliższe dni.', 'Für die nächsten Tage gibt es keinen Speiseplan.', 'No hi ha menú per als pròxims dies.', 'Pas de menu pour les prochains jours.', 'Non c’è un menu per i prossimi giorni.'],
  ['Primero crea una lista de la compra en la sección Tareas del panel.', 'First create a shopping list on the To-do page of the admin.', 'Primeiro crie uma lista de compras na secção Tarefas do painel.', 'Maak eerst een boodschappenlijst op de pagina Taken van het beheer.', 'Opret først en indkøbsliste på siden Opgaver i administrationen.', 'Najpierw utwórz listę zakupów na stronie Zadania w panelu.', 'Lege zuerst auf der Seite Aufgaben im Admin-Bereich eine Einkaufsliste an.', 'Primer crea una llista de la compra a la secció Tasques del panell.', 'Créez d’abord une liste de courses dans la section Tâches du panneau.', 'Prima crea una lista della spesa nella sezione Attività del pannello.'],
  ['Ver ingredientes', 'See ingredients', 'Ver ingredientes', 'Ingrediënten bekijken', 'Se ingredienser', 'Pokaż składniki', 'Zutaten ansehen', 'Mostra els ingredients', 'Voir les ingrédients', 'Vedi gli ingredienti'],
  ['Buscando los ingredientes…', 'Looking up the ingredients…', 'A procurar os ingredientes…', 'Ingrediënten zoeken…', 'Finder ingredienserne…', 'Szukam składników…', 'Zutaten werden gesucht…', 'S\'estan buscant els ingredients…', 'Recherche des ingrédients…', 'Cerco gli ingredienti…'],
  ['Ya añadido', 'Already added', 'Já adicionado', 'Al toegevoegd', 'Allerede tilføjet', 'Już dodane', 'Schon hinzugefügt', 'Ja afegit', 'Déjà ajouté', 'Già aggiunto'],
  ['ya en la lista', 'already on the list', 'já na lista', 'staat al op de lijst', 'allerede på listen', 'już na liście', 'schon auf der Liste', 'ja a la llista', 'déjà dans la liste', 'già nella lista'],
  ['Mealie no responde. Escribe lo que haga falta.', 'Mealie does not answer. Type what you need.', 'O Mealie não responde. Escreva o que for preciso.', 'Mealie antwoordt niet. Typ wat je nodig hebt.', 'Mealie svarer ikke. Skriv, hvad du mangler.', 'Mealie nie odpowiada. Wpisz, czego potrzebujesz.', 'Mealie antwortet nicht. Schreib auf, was du brauchst.', 'El Mealie no respon. Escriu el que calgui.', 'Mealie ne répond pas. Écrivez ce qu’il faut.', 'Mealie non risponde. Scrivi quello che serve.'],
  ['Escribe qué lleva y se recordará para otra vez.', 'Type what it needs and it is remembered for next time.', 'Escreva o que leva e fica guardado para outra vez.', 'Typ wat erin gaat, dan wordt het onthouden.', 'Skriv, hvad der skal i, så huskes det til næste gang.', 'Wpisz składniki, a zostaną zapamiętane.', 'Schreib die Zutaten auf, sie werden für das nächste Mal gemerkt.', 'Escriu què porta i es recordarà per a una altra vegada.', 'Écrivez ce qu’il y a dedans : ce sera retenu pour la prochaine fois.', 'Scrivi cosa ci va e verrà ricordato per la prossima volta.'],
  ['Otro ingrediente', 'Another ingredient', 'Outro ingrediente', 'Nog een ingrediënt', 'En ingrediens mere', 'Kolejny składnik', 'Weitere Zutat', 'Un altre ingredient', 'Un autre ingrédient', 'Un altro ingrediente'],
  ['Añadir a {list}: {n}', 'Add to {list}: {n}', 'Adicionar a {list}: {n}', 'Naar {list}: {n}', 'Føj til {list}: {n}', 'Dodaj do {list}: {n}', 'Auf {list}: {n}', 'Afegeix a {list}: {n}', 'Ajouter à {list} : {n}', 'Aggiungi a {list}: {n}'],
  ['Añadidos a {list}: {n}', 'Added to {list}: {n}', 'Adicionados a {list}: {n}', 'Toegevoegd aan {list}: {n}', 'Føjet til {list}: {n}', 'Dodano do {list}: {n}', 'Auf {list} gesetzt: {n}', 'Afegits a {list}: {n}', 'Ajoutés à {list} : {n}', 'Aggiunti a {list}: {n}'],
  ['Los ingredientes de {meals} ya se añadieron. ¿Añadirlos otra vez?', 'The ingredients of {meals} were already added. Add them again?', 'Os ingredientes de {meals} já foram adicionados. Adicionar outra vez?', 'De ingrediënten van {meals} zijn al toegevoegd. Nog een keer toevoegen?', 'Ingredienserne til {meals} er allerede tilføjet. Tilføj dem igen?', 'Składniki do {meals} zostały już dodane. Dodać je ponownie?', 'Die Zutaten von {meals} sind schon auf der Liste. Noch einmal hinzufügen?', 'Els ingredients de {meals} ja s\'han afegit. Vols afegir-los una altra vegada?', 'Les ingrédients de {meals} sont déjà ajoutés. Les ajouter encore ?', 'Gli ingredienti di {meals} sono già stati aggiunti. Aggiungerli di nuovo?'],
  ['Añadir otra vez', 'Add again', 'Adicionar outra vez', 'Nog een keer', 'Tilføj igen', 'Dodaj ponownie', 'Noch einmal', 'Afegeix-los', 'Ajouter encore', 'Aggiungi di nuovo'],
  ['No se pudo hacer. Inténtalo otra vez.', 'That did not work. Try again.', 'Não foi possível. Tente outra vez.', 'Dat lukte niet. Probeer het opnieuw.', 'Det virkede ikke. Prøv igen.', 'Nie udało się. Spróbuj ponownie.', 'Das hat nicht geklappt. Versuch es noch einmal.', 'No s\'ha pogut fer. Torna-ho a provar.', 'Cela n’a pas marché. Réessayez.', 'Non ha funzionato. Riprova.'],
  ['Desayuno', 'Breakfast', 'Pequeno-almoço', 'Ontbijt', 'Morgenmad', 'Śniadanie', 'Frühstück', 'Esmorzar', 'Petit-déjeuner', 'Colazione'],
  ['Comida', 'Lunch', 'Almoço', 'Lunch', 'Frokost', 'Obiad', 'Mittagessen', 'Dinar', 'Déjeuner', 'Pranzo'],
  ['Merienda', 'Snack', 'Lanche', 'Tussendoortje', 'Mellemmåltid', 'Podwieczorek', 'Snack', 'Berenar', 'Goûter', 'Merenda'],
  ['Cena', 'Dinner', 'Jantar', 'Avondeten', 'Aftensmad', 'Kolacja', 'Abendessen', 'Sopar', 'Dîner', 'Cena'],
];

const COLUMN: Record<Lang, number> = { es: 0, en: 1, pt: 2, nl: 3, da: 4, pl: 5, de: 6, ca: 7, fr: 8, it: 9 };
const BY_KEY = new Map(ROWS.map((r) => [r[0], r]));

export type Tr = (key: string, vars?: Record<string, string | number>) => string;

/** The texts in `lang`: tr('Por comprar: {n}', { n: 3 }). */
export const listTexts = (lang: Lang): Tr => (key, vars) => {
  const row = BY_KEY.get(key);
  const s = row ? row[COLUMN[lang] ?? 1] : key;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
};
