// School letters, appointments and club notices, made up, and the events a person would take from each
// (event-text.test.js). Read on Monday 5 October 2026.
//
// events: [when, title, place?]; when: 'date', 'first..last', with ' 17:30' or ' 17:30-18:30', and ' weekly' or
// ' weekly>last day' (' weekly:2,4' names the weekdays).
export const TODAY = '2026-10-05';

export const LETTERS = [
  // ---------------------------------------------------------------- Spanish
  {
    lang: 'es', name: 'parents meeting', text: `CEIP Los Olivos
Sevilla, 2 de octubre de 2026

Estimadas familias:

Les informamos de que la reunión de padres de 3.º B tendrá lugar el martes 13 de octubre a las 17:30 en el salón de actos.
Rogamos puntualidad.

Atentamente,
La dirección`,
    events: [['2026-10-13 17:30', /reunión de padres/i, /salón de actos/]],
  },
  {
    lang: 'es', name: 'trip with labels', text: `EXCURSIÓN A LA GRANJA ESCUELA

Fecha: 22/10/2026
Hora de salida: 9:00
Lugar: puerta principal del colegio
Precio: 12,50 €

Entreguen la autorización firmada antes del viernes 16 de octubre.`,
    events: [['2026-10-16', /autorización/i], ['2026-10-22 09:00', /granja/i, /puerta principal/]],
  },
  {
    lang: 'es', name: 'dentist SMS', text: 'Recordatorio: tiene cita con la Dra. Molina el 14/10/2026 a las 10:15 h en Clínica Dental Sonrisa. Para anularla llame al 954 12 34 56.',
    events: [['2026-10-14 10:15', /dra\. molina/i, /Clínica Dental Sonrisa/]],
  },
  {
    lang: 'es', name: 'days off in a list', text: `Calendario escolar: días no lectivos

- 12 de octubre: Fiesta Nacional
- 2 de noviembre: Todos los Santos
- 7 y 8 de diciembre: puente de la Constitución
- Del 23 de diciembre al 7 de enero: vacaciones de Navidad`,
    events: [['2026-10-12', /fiesta nacional/i], ['2026-11-02', /todos los santos/i], ['2026-12-07', /puente/i], ['2026-12-08', /puente/i], ['2026-12-23..2027-01-07', /navidad/i]],
  },
  {
    lang: 'es', name: 'club, every week', text: `Escuela de natación
Las clases son todos los martes y jueves de 17:00 a 18:00 en la piscina municipal.
La cuota se paga en secretaría.`,
    events: [['2026-10-06 17:00-18:00 weekly:2,4', /clases/i, /piscina municipal/]],
  },
  {
    lang: 'es', name: 'festival programme', text: `Fiesta de fin de trimestre
Viernes 18 de diciembre de 2026

10:00 Actuación de infantil
11:30 Actuación de primaria
13:00 Comida en el patio`,
    events: [['2026-12-18 10:00', /infantil/i], ['2026-12-18 11:30', /primaria/i], ['2026-12-18 13:00', /comida/i]],
  },
  {
    lang: 'es', name: 'afternoon in words', text: 'Hola! El cumple de Martina es el sábado 24 de octubre, de 5 a 8 de la tarde en Parque Bolas. Confirmad antes del 20 de octubre, gracias.',
    events: [['2026-10-20', /confirmad/i], ['2026-10-24 17:00-20:00', /cumple de martina/i, /Parque Bolas/]],
  },
  // ---------------------------------------------------------------- English
  {
    lang: 'en', name: 'concert letter', text: `St Mary's Primary School
2nd October 2026

Dear parents and carers,

We are pleased to invite you to our Harvest Assembly on Friday 16th October at 9.15 am in the school hall. Please bring tinned food for the food bank.

Kind regards,
Mrs Hughes`,
    events: [['2026-10-16 09:15', /harvest assembly/i, /school hall/]],
  },
  {
    lang: 'en', name: 'hospital appointment', text: `OUTPATIENT APPOINTMENT

Patient: Tom Baker
Date of birth: 12/03/2017
Clinic: Paediatric Allergy
Date: Wednesday 21 October 2026
Time: 2:40 pm
Location: Level 3, Children's Outpatients

If you cannot attend call 020 7946 0123.`,
    events: [['2026-10-21 14:40', /paediatric allergy/i, /Level 3/]],
  },
  {
    lang: 'en', name: 'american school', monthFirst: true, text: `Lincoln Elementary - Upcoming dates

10/12/2026 No school (Columbus Day)
10/23/2026 Fall Festival, 5:00 PM - 8:00 PM
11/3/2026 Teacher workday
November 25-27, 2026: Thanksgiving break`,
    events: [['2026-10-12', /no school/i], ['2026-10-23 17:00-20:00', /fall festival/i], ['2026-11-03', /teacher workday/i], ['2026-11-25..2026-11-27', /thanksgiving/i]],
  },
  {
    lang: 'en', name: 'half term and deadline', text: `A reminder that half term is from Monday 26th October to Friday 30th October. School reopens on Monday 2 November.
Please return the photo order form by 14 October.`,
    events: [['2026-10-14', /photo order form/i], ['2026-10-26..2026-10-30', /half term/i], ['2026-11-02', /school reopens/i]],
  },
  {
    lang: 'en', name: 'football every Saturday', text: 'Under 9s training is every Saturday from 9:30 to 11am at Victoria Park. Bring shin pads and water.',
    events: [['2026-10-10 09:30-11:00 weekly', /training/i, /Victoria Park/]],
  },
  {
    lang: 'en', name: 'message for tomorrow', text: 'Hi! Vet appointment for Luna tomorrow at 4:30pm, can you take her?',
    events: [['2026-10-06 16:30', /vet appointment/i]],
  },
  // ---------------------------------------------------------------- Portuguese
  {
    lang: 'pt', name: 'parents meeting', text: `Agrupamento de Escolas de Benfica
Lisboa, 1 de outubro de 2026

Exmos. Encarregados de Educação,

Informamos que a reunião de pais do 2.º ano terá lugar no dia 15 de outubro, quinta-feira, às 18h30, no auditório da escola.

Com os melhores cumprimentos,
A Direção`,
    events: [['2026-10-15 18:30', /reunião de pais/i, /auditório/]],
  },
  {
    lang: 'pt', name: 'doctor appointment', text: `Marcação de consulta
Especialidade: Oftalmologia
Data: 20/10/2026
Hora: 11h15
Local: Hospital da Luz, piso 2
Traga o cartão de cidadão.`,
    events: [['2026-10-20 11:15', /oftalmologia/i, /Hospital da Luz/]],
  },
  {
    lang: 'pt', name: 'holidays', text: `Férias e interrupções letivas
Natal: de 21 de dezembro a 3 de janeiro
Carnaval: de 8 a 10 de fevereiro
Páscoa: de 22 de março a 2 de abril`,
    events: [['2026-12-21..2027-01-03', /natal/i], ['2027-02-08..2027-02-10', /carnaval/i], ['2027-03-22..2027-04-02', /páscoa/i]],
  },
  {
    lang: 'pt', name: 'judo', text: 'As aulas de judo são todas as segundas e quartas-feiras das 17h30 às 18h30 no ginásio.',
    events: [['2026-10-07 17:30-18:30 weekly:1,3', /judo/i, /ginásio/]],
  },
  {
    lang: 'pt', name: 'school trip', text: `Visita de estudo ao Oceanário
No dia 6 de novembro os alunos do 4.º ano vão ao Oceanário de Lisboa. Partida às 8h45 e regresso às 16h00.
A autorização deve ser entregue até 23 de outubro.`,
    events: [['2026-10-23', /autorização/i], ['2026-11-06 08:45', /alunos|oceanário/i]],
  },
  {
    lang: 'pt', name: 'birthday', text: 'Olá! A festa de anos do Tomás é no sábado, dia 17 de outubro, das 15h às 18h no Parque da Paz.',
    events: [['2026-10-17 15:00-18:00', /festa de anos do tomás/i, /Parque da Paz/]],
  },
  // ---------------------------------------------------------------- Dutch
  {
    lang: 'nl', name: 'information evening', text: `Basisschool De Regenboog
Utrecht, 1 oktober 2026

Beste ouders,

Graag nodigen wij u uit voor de informatieavond op donderdag 15 oktober om 19.30 uur in de aula.

Met vriendelijke groet,
Team De Regenboog`,
    events: [['2026-10-15 19:30', /informatieavond/i, /aula/]],
  },
  {
    lang: 'nl', name: 'hospital', text: `Bevestiging van uw afspraak
Afspraak: controle orthodontist
Datum: dinsdag 27 oktober 2026
Tijd: 14.10 uur
Locatie: Kerkstraat 12, Amersfoort
Geboortedatum: 04-05-2015`,
    events: [['2026-10-27 14:10', /orthodontist/i, /Kerkstraat 12/]],
  },
  {
    lang: 'nl', name: 'holidays', text: `Vakantierooster
Herfstvakantie: 17 t/m 25 oktober 2026
Kerstvakantie: 19 december 2026 t/m 3 januari 2027
Studiedag (kinderen vrij): woensdag 11 november`,
    events: [['2026-10-17..2026-10-25', /herfstvakantie/i], ['2026-11-11', /studiedag/i], ['2026-12-19..2027-01-03', /kerstvakantie/i]],
  },
  {
    lang: 'nl', name: 'hockey', text: 'Hockeytraining is elke woensdag van 16.00 tot 17.15 uur op veld 2. Neem een bitje mee.',
    events: [['2026-10-07 16:00-17:15 weekly', /hockeytraining/i, /veld 2/]],
  },
  {
    lang: 'nl', name: 'form deadline', text: 'Wilt u het formulier voor het schoolreisje uiterlijk 12 oktober inleveren? Het schoolreisje is op vrijdag 6 november en we vertrekken om 8.45 uur.',
    events: [['2026-10-12', /formulier/i], ['2026-11-06 08:45', /schoolreisje/i]],
  },
  // ---------------------------------------------------------------- Danish
  {
    lang: 'da', name: 'parents meeting', text: `Kære forældre i 2.B

Vi inviterer jer til forældremøde tirsdag den 20. oktober kl. 17.00-19.00 i personalerummet.
Tilmelding senest den 14. oktober.

Venlig hilsen
Mette og Søren`,
    events: [['2026-10-14', /tilmelding/i], ['2026-10-20 17:00-19:00', /forældremøde/i, /personalerummet/]],
  },
  {
    lang: 'da', name: 'dentist', text: `Indkaldelse til tandlæge
Dato: 29.10.2026
Tid: kl. 13.45
Sted: Tandplejen, Skolegade 4`,
    events: [['2026-10-29 13:45', /tandlæge/i, /Tandplejen/]],
  },
  {
    lang: 'da', name: 'holidays', text: `Ferieplan
Efterårsferie: 10.-18. oktober 2026
Juleferie: 19. december 2026 til 3. januar 2027
Skolefest fredag den 13. november kl. 18`,
    events: [['2026-10-10..2026-10-18', /efterårsferie/i], ['2026-11-13 18:00', /skolefest/i], ['2026-12-19..2027-01-03', /juleferie/i]],
  },
  {
    lang: 'da', name: 'football', text: 'Fodboldtræning hver torsdag kl. 16.30-17.30 på bane 3. Husk vand og benskinner.',
    events: [['2026-10-08 16:30-17:30 weekly', /fodboldtræning/i, /bane 3/]],
  },
  {
    lang: 'da', name: 'birthday invitation', text: 'Hej! Alma fylder 7 år, og vi holder fødselsdag lørdag den 24. oktober fra kl. 11 til 14 hjemme hos os.',
    events: [['2026-10-24 11:00-14:00', /fødselsdag|alma/i]],
  },
  // ---------------------------------------------------------------- Polish
  {
    lang: 'pl', name: 'parents meeting', text: `Szkoła Podstawowa nr 12
Kraków, 2 października 2026 r.

Szanowni Rodzice,

zapraszamy na zebranie rodziców klasy 3a, które odbędzie się w środę 14 października o godz. 17:30 w sali 105.

Z poważaniem
Wychowawczyni`,
    events: [['2026-10-14 17:30', /zebranie rodziców/i, /sali 105/]],
  },
  {
    lang: 'pl', name: 'doctor', text: `Potwierdzenie wizyty
Wizyta: pediatra, dr Nowak
Data: 19.10.2026
Godzina: 9:20
Miejsce: ul. Długa 8, gabinet 4
Data urodzenia: 03.02.2018`,
    events: [['2026-10-19 09:20', /pediatra/i, /Długa 8/]],
  },
  {
    lang: 'pl', name: 'days off', text: `Dni wolne od zajęć
14 października - Dzień Edukacji Narodowej
11 listopada - Święto Niepodległości
Od 23 grudnia do 3 stycznia - przerwa świąteczna`,
    events: [['2026-10-14', /edukacji narodowej/i], ['2026-11-11', /niepodległości/i], ['2026-12-23..2027-01-03', /przerwa świąteczna/i]],
  },
  {
    lang: 'pl', name: 'swimming', text: 'Zajęcia na basenie odbywają się w każdy piątek od 16:00 do 17:00.',
    events: [['2026-10-09 16:00-17:00 weekly', /basenie/i]],
  },
  {
    lang: 'pl', name: 'trip', text: `Wycieczka do Wieliczki
Dnia 23 października jedziemy do kopalni soli. Zbiórka o godz. 7:45 przed szkołą.
Zgody prosimy oddać do 16 października.`,
    events: [['2026-10-16', /zgody/i], ['2026-10-23 07:45', /wieliczki|kopalni/i]],
  },
  // ---------------------------------------------------------------- German
  {
    lang: 'de', name: 'parents evening', text: `Grundschule am Stadtpark
Freiburg, den 1. Oktober 2026

Liebe Eltern,

der Elternabend der Klasse 2b findet am Dienstag, den 13. Oktober 2026, um 19:30 Uhr in der Aula statt.

Mit freundlichen Grüßen
K. Berger`,
    events: [['2026-10-13 19:30', /elternabend/i, /Aula/]],
  },
  {
    lang: 'de', name: 'doctor', text: `Terminbestätigung
Untersuchung: U9 bei Dr. Weiß
Datum: 22.10.2026
Uhrzeit: 8.40 Uhr
Ort: Praxis am Markt, 2. OG
Geburtsdatum: 14.11.2021`,
    events: [['2026-10-22 08:40', /U9/, /Praxis am Markt/]],
  },
  {
    lang: 'de', name: 'dates of the term', text: `Termine im Herbst

12.10. Wandertag
19.-30.10. Herbstferien
11.11. St. Martin, Laternenumzug um 17 Uhr
24.12.2026 bis 6.1.2027 Weihnachtsferien`,
    events: [['2026-10-12', /wandertag/i], ['2026-10-19..2026-10-30', /herbstferien/i], ['2026-11-11 17:00', /martin/i], ['2026-12-24..2027-01-06', /weihnachtsferien/i]],
  },
  {
    lang: 'de', name: 'sports club', text: 'Das Kinderturnen ist jeden Montag von 15:30 bis 16:30 Uhr in der Turnhalle. Bitte Hallenschuhe mitbringen.',
    events: [['2026-10-12 15:30-16:30 weekly', /kinderturnen/i, /Turnhalle/]],
  },
  {
    lang: 'de', name: 'form deadline', text: 'Bitte geben Sie den Rücklaufzettel bis spätestens Freitag, 9. Oktober ab. Der Ausflug in den Zoo ist am 15. Oktober, Abfahrt 8:15 Uhr.',
    events: [['2026-10-09', /rücklaufzettel/i], ['2026-10-15 08:15', /ausflug in den zoo/i]],
  },
  // ---------------------------------------------------------------- Catalan
  {
    lang: 'ca', name: 'parents meeting', text: `Escola Els Pins
Girona, 2 d'octubre de 2026

Benvolgudes famílies,

Us informem que la reunió d'inici de curs de 4t tindrà lloc el dimecres 14 d'octubre a les 17.30 h a la sala d'actes.

Atentament,
L'equip directiu`,
    events: [['2026-10-14 17:30', /reunió d'inici de curs/i, /sala d'actes/]],
  },
  {
    lang: 'ca', name: 'doctor', text: `Recordatori de visita
Especialitat: Dermatologia
Data: 28/10/2026
Hora: 12:05
Lloc: CAP Santa Clara, planta 1`,
    events: [['2026-10-28 12:05', /dermatologia/i, /CAP Santa Clara/]],
  },
  {
    lang: 'ca', name: 'days off', text: `Dies de lliure disposició i festius
Dilluns 12 d'octubre: el Pilar
Dilluns 7 de desembre: lliure disposició
Vacances de Nadal: del 22 de desembre al 7 de gener`,
    events: [['2026-10-12', /pilar/i], ['2026-12-07', /lliure disposició/i], ['2026-12-22..2027-01-07', /nadal/i]],
  },
  {
    lang: 'ca', name: 'chess', text: 'Els escacs es fan cada divendres de 16.30 a 17.30 h a la biblioteca.',
    events: [['2026-10-09 16:30-17:30 weekly', /escacs/i, /biblioteca/]],
  },
  {
    lang: 'ca', name: 'chestnut party', text: `La Castanyada
Divendres 30 d'octubre de 2026

9:30 Tallers de tardor
15:15 Castanyes al pati`,
    events: [['2026-10-30 09:30', /tallers/i], ['2026-10-30 15:15', /castanyes/i]],
  },
  // ---------------------------------------------------------------- French
  {
    lang: 'fr', name: 'parents meeting', text: `École élémentaire Les Tilleuls
Nantes, le 2 octobre 2026

Chers parents,

Nous vous informons que la réunion de rentrée de la classe de CE2 aura lieu le mardi 13 octobre à 17h30 dans la salle polyvalente.
Merci de votre présence.

Cordialement,
La directrice`,
    events: [['2026-10-13 17:30', /réunion de rentrée/i, /salle polyvalente/]],
  },
  {
    lang: 'fr', name: 'trip with labels', text: `SORTIE SCOLAIRE À LA FERME PÉDAGOGIQUE

Date : jeudi 22 octobre 2026
Heure de départ : 8 h 45
Lieu : devant le portail de l’école
Prix : 12,50 €

Merci de rendre l’autorisation signée avant le vendredi 16 octobre.`,
    events: [['2026-10-16', /autorisation/i], ['2026-10-22 08:45', /ferme/i, /portail/]],
  },
  {
    lang: 'fr', name: 'dentist SMS', text: 'Rappel : vous avez rendez-vous avec le Dr Morel le 14/10/2026 à 10h15 au cabinet dentaire des Halles. Pour annuler, appelez le 02 40 12 34 56.',
    events: [['2026-10-14 10:15', /rendez-vous avec le dr morel|dr morel/i, /cabinet dentaire/]],
  },
  {
    lang: 'fr', name: 'school holidays', text: `Calendrier des vacances et des jours sans école

- Vacances de la Toussaint : du 17 octobre au 1er novembre
- Mercredi 11 novembre : Armistice
- Vacances de Noël : du samedi 19 décembre 2026 au dimanche 3 janvier 2027`,
    events: [['2026-10-17..2026-11-01', /toussaint/i], ['2026-11-11', /armistice/i], ['2026-12-19..2027-01-03', /noël/i]],
  },
  {
    lang: 'fr', name: 'club, every week', text: `Club de judo
Les cours ont lieu tous les mardis et jeudis de 17h à 18h15 au gymnase Pasteur.
Le certificat médical est à donner au bureau.`,
    events: [['2026-10-06 17:00-18:15 weekly:2,4', /cours/i, /gymnase Pasteur/]],
  },
  {
    lang: 'fr', name: 'hospital appointment', text: `CONVOCATION
Patient : Jean Petit
Date de naissance : 12/03/1984
Service : Cardiologie
Date : 09/11/2026
Heure : 08h20
Lieu : Hôpital Saint-Louis, bâtiment B`,
    events: [['2026-11-09 08:20', /cardiologie/i, /Hôpital Saint-Louis/]],
  },
  {
    lang: 'fr', name: 'fair programme', text: `Kermesse de l’école
Samedi 19 juin 2027

10h00 Spectacle des maternelles
11h30 Spectacle des grands
12h30 Repas dans la cour`,
    events: [['2027-06-19 10:00', /maternelles/i], ['2027-06-19 11:30', /grands/i], ['2027-06-19 12:30', /repas/i]],
  },
  {
    lang: 'fr', name: 'one weekday and next week', text: 'Bonjour, l’atelier poterie se tient le mercredi de 14h à 15h30 à la maison de quartier.',
    events: [['2026-10-07 14:00-15:30 weekly', /atelier poterie/i, /maison de quartier/]],
  },
  // ---------------------------------------------------------------- Italian
  {
    lang: 'it', name: 'parents meeting', text: `Istituto Comprensivo Giovanni Pascoli
Bologna, 2 ottobre 2026

Gentili famiglie,

si comunica che l’assemblea dei genitori della classe 3ª B si terrà martedì 13 ottobre alle ore 17.30 nell’aula magna.
Si raccomanda la puntualità.

Cordiali saluti,
La dirigente scolastica`,
    events: [['2026-10-13 17:30', /assemblea dei genitori/i, /aula magna/]],
  },
  {
    lang: 'it', name: 'trip with labels', text: `GITA ALLA FATTORIA DIDATTICA

Data: 22/10/2026
Ora di partenza: 8:45
Luogo: ingresso principale della scuola
Costo: 12,50 €

Consegnare l’autorizzazione firmata entro venerdì 16 ottobre.`,
    events: [['2026-10-16', /autorizzazione/i], ['2026-10-22 08:45', /fattoria/i, /ingresso principale/]],
  },
  {
    lang: 'it', name: 'dentist SMS', text: 'Promemoria: ha un appuntamento con la Dott.ssa Ferri il 14/10/2026 alle 10:15 presso Studio Dentistico Sorriso. Per disdire chiami lo 051 123456.',
    events: [['2026-10-14 10:15', /dott\.ssa ferri/i, /Studio Dentistico Sorriso/]],
  },
  {
    lang: 'it', name: 'days off in a list', text: `Calendario scolastico: sospensione delle lezioni

- 2 novembre: commemorazione dei defunti
- 7 e 8 dicembre: ponte dell’Immacolata
- Dal 23 dicembre al 6 gennaio: vacanze di Natale`,
    events: [['2026-11-02', /defunti/i], ['2026-12-07', /immacolata/i], ['2026-12-08', /immacolata/i], ['2026-12-23..2027-01-06', /natale/i]],
  },
  {
    lang: 'it', name: 'swimming, every week', text: `Corso di nuoto
Le lezioni si svolgono ogni martedì e giovedì dalle 17.00 alle 18.00 presso la piscina comunale.
La quota si paga in segreteria.`,
    events: [['2026-10-06 17:00-18:00 weekly:2,4', /lezioni/i, /piscina comunale/]],
  },
  {
    lang: 'it', name: 'clinic booking', text: `PRENOTAZIONE VISITA
Paziente: Mario Bianchi
Data di nascita: 12/03/1984
Prestazione: Visita cardiologica
Giorno: 9 novembre 2026
Ora: 08.20
Sede: Ospedale Maggiore, piano 2`,
    events: [['2026-11-09 08:20', /cardiologica/i, /Ospedale Maggiore/]],
  },
  {
    lang: 'it', name: 'party programme', text: `Festa di fine anno
Sabato 5 giugno 2027

10:00 Recita dei piccoli
11:30 Saggio di musica
13:00 Pranzo in cortile`,
    events: [['2027-06-05 10:00', /recita/i], ['2027-06-05 11:30', /saggio/i], ['2027-06-05 13:00', /pranzo/i]],
  },
  {
    lang: 'it', name: 'one weekday', text: 'Ciao a tutti, il laboratorio di ceramica è il mercoledì dalle 16 alle 17.30 in biblioteca.',
    events: [['2026-10-07 16:00-17:30 weekly', /laboratorio di ceramica/i, /biblioteca/]],
  },
  // ---------------------------------------------------------------- shorter, messier ones in every language
  {
    lang: 'es', name: 'exam timetable', text: `Horario de exámenes 1.ª evaluación
Lunes 23/11: Matemáticas (9:00)
Martes 24/11: Lengua (9:00)
Miércoles 25/11: Inglés (11:30)
Jueves 26/11: Ciencias Naturales`,
    events: [['2026-11-23 09:00', /matemáticas/i], ['2026-11-24 09:00', /lengua/i], ['2026-11-25 11:30', /inglés/i], ['2026-11-26', /ciencias/i]],
  },
  {
    lang: 'es', name: 'clinic form', text: `CITA MÉDICA
Paciente: Juan Pérez
Nº tarjeta: 1234567890
Día: 9 de noviembre de 2026  Hora: 08:20
Consulta: Traumatología
Centro: Hospital General, consulta 14`,
    events: [['2026-11-09 08:20', /traumatología/i, /Hospital General/]],
  },
  {
    lang: 'es', name: 'training and a match', text: 'Fútbol sala: entrenamientos lunes y miércoles de 18:30 a 19:45. Primer partido sábado 17 octubre 10:00 polideportivo norte.',
    events: [['2026-10-07 18:30-19:45 weekly:1,3', /entrenamientos/i], ['2026-10-17 10:00', /primer partido/i]],
  },
  {
    lang: 'en', name: 'class picnic', text: 'Hi all, the class picnic has moved to Sunday 11th October, 12-3pm at Greenwich Park (by the bandstand). Bring a blanket!',
    events: [['2026-10-11 12:00-15:00', /class picnic/i, /Greenwich Park/]],
  },
  {
    lang: 'en', name: 'term dates', text: `Term dates 2026/27
Autumn term: 2 September - 18 December 2026
Spring term: 5 January - 26 March 2027
INSET days: 5 October and 27 November
Parents' evening: Tues 10 Nov 4.30-7pm, Thurs 12 Nov 4-6.30pm`,
    events: [['2026-09-02..2026-12-18', /autumn term/i], ['2026-10-05', /inset/i], ['2026-11-10 16:30-19:00', /parents' evening/i], ['2026-11-12 16:00-18:30', /parents' evening/i], ['2026-11-27', /inset/i], ['2027-01-05..2027-03-26', /spring term/i]],
  },
  {
    lang: 'pt', name: 'christmas party', text: `Caros pais,
A festa de Natal realiza-se no dia 16 de dezembro, pelas 10h00, no pavilhão. As crianças devem vir de pijama.
No dia 17 de dezembro as aulas terminam às 13h.`,
    events: [['2026-12-16 10:00', /festa de natal/i, /pavilhão/], ['2026-12-17 13:00', /aulas/i]],
  },
  {
    lang: 'nl', name: 'book week', text: `Beste ouders,
Op maandag 12 oktober start de Kinderboekenweek. De opening is om 8.30 uur op het schoolplein.
Vrijdag 16 oktober sluiten we af met een boekenmarkt van 14.00 tot 15.00 uur.`,
    events: [['2026-10-12 08:30', /kinderboekenweek/i], ['2026-10-16 14:00-15:00', /boekenmarkt/i]],
  },
  {
    lang: 'da', name: 'eye doctor', text: 'Du har tid hos øjenlægen onsdag den 4. november 2026 kl. 10.20. Afbud senest dagen før.',
    events: [['2026-11-04 10:20', /øjenlægen/i]],
  },
  {
    lang: 'pl', name: 'after-school club', text: `Uwaga! W dniach 26-30 października nie ma zajęć świetlicy.
Jasełka: 17.12.2026, godz. 16.30, aula szkolna.`,
    events: [['2026-10-26..2026-10-30', /nie ma zajęć/i], ['2026-12-17 16:30', /jasełka/i]],
  },
  {
    lang: 'de', name: 'birthday', text: `Hallo zusammen,
Kindergeburtstag von Jonas am Samstag, 17.10., 14-17 Uhr im Kletterpark. Bitte bis 10.10. Bescheid geben!`,
    events: [['2026-10-10', /bescheid geben/i], ['2026-10-17 14:00-17:00', /kindergeburtstag von jonas/i, /Kletterpark/]],
  },
  {
    lang: 'ca', name: 'outing', text: `Sortida al Montseny
El divendres 23 d'octubre anirem d'excursió. Sortida a les 8.45 h i tornada a les 17 h.
Cal portar esmorzar i dinar.`,
    events: [['2026-10-23 08:45', /excursió|montseny/i]],
  },
  {
    lang: 'en', name: 'until a date', text: 'Choir practice is every Thursday until 10 December, 3.30 to 4.15 pm in the music room.',
    events: [['2026-10-08 15:30-16:15 weekly>2026-12-10', /choir practice/i, /music room/]],
  },
];

/** Texts with dates and numbers in which there is nothing to put in a calendar. */
export const NOTHING = [
  { lang: 'es', text: 'Factura 2026/1045\nImporte: 12.30 €\nTeléfono 91 555 12 12\nFecha de emisión: 01/09/2026' },
  { lang: 'en', text: 'Born on 12 March 1984. The recipe needs 3-4 eggs and 1/2 cup of milk, bake for 35 minutes at 180.' },
  { lang: 'de', text: 'Der Pullover kostet 19.90 € und ist in den Größen 98-104 da. Kontakt: 0761 123 45 67.' },
  { lang: 'fr', text: 'Facture n° 2026/1045\nMontant : 12.30 €\nTéléphone : 01 55 12 12 12\nDate d’émission : 01/09/2026' },
  { lang: 'it', text: 'Data di nascita: 12/10/2015. Altezza 135 cm, peso 30.5 kg. Costa 19.90 €.' },
  { lang: 'pl', text: 'Data urodzenia: 12.10.2015. Wzrost 135 cm, waga 30.5 kg.' },
];
