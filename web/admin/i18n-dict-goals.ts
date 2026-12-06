// Goals and asking for a reward (#53): the reward a kid saves for, and a reward asked for from a phone that a grown-up
// approves. Used by the admin (Familia), the family page (web/family) and a kid's own phone page (web/member). Each row
// is [es, en, pt, nl, da, pl, de, ca]. ROWS_GOALS feeds EN and PT (i18n-dict.ts); NL_GOALS, DA_GOALS, PL_GOALS,
// DE_GOALS and CA_GOALS are spread into NL, DA, PL, DE and CA.
export const ROWS_GOALS_ALL: [string, string, string, string, string, string, string, string][] = [
  // the admin: a kid's goal
  ['Ahorra para', 'Saving for', 'Poupa para', 'Spaart voor', 'Sparer op til', 'Zbiera na', 'Spart auf', 'Estalvia per'],
  ['Sin meta', 'No goal', 'Sem objetivo', 'Geen doel', 'Intet mål', 'Bez celu', 'Kein Ziel', 'Sense objectiu'],
  ['Ahorra para {reward}', 'Saving for {reward}', 'Poupa para {reward}', 'Spaart voor {reward}', 'Sparer op til {reward}', 'Zbiera na {reward}', 'Spart auf {reward}', 'Estalvia per {reward}'],
  ['{n} ⭐ para conseguirlo', '{n} ⭐ to go', '{n} ⭐ para lá chegar', 'Nog {n} ⭐', '{n} ⭐ mere', 'Jeszcze {n} ⭐', 'Noch {n} ⭐', '{n} ⭐ per aconseguir-ho'],
  ['Ya tiene bastantes', 'Has enough', 'Já tem que chegue', 'Heeft er genoeg', 'Har nok', 'Ma już dość', 'Hat genug', 'Ja en té prou'],
  // the admin: asking for a reward
  ['Permitir pedir premios desde el móvil', 'Let kids ask for a reward from a phone', 'Permitir pedir prémios pelo telemóvel', 'Kinderen een beloning laten vragen vanaf een telefoon', 'Lad børn bede om en belønning fra en telefon', 'Pozwól dzieciom prosić o nagrodę z telefonu', 'Kinder dürfen eine Belohnung vom Handy aus wünschen', 'Permet demanar premis des del mòbil'],
  [
    'Un niño con estrellas suficientes pide un premio desde su móvil o la página familiar. No se quita nada hasta que un adulto lo aprueba aquí, o en la página familiar si allí se puede canjear.',
    'A kid with enough stars asks for a reward from their phone or the family page. Nothing is taken until a grown-up approves it here, or on the family page when rewards can be redeemed there.',
    'Uma criança com estrelas suficientes pede um prémio no seu telemóvel ou na página da família. Nada é descontado até um adulto o aprovar aqui, ou na página da família se lá se puder trocar.',
    'Een kind met genoeg sterren vraagt een beloning aan vanaf de eigen telefoon of de gezinspagina. Er gaat niets af tot een volwassene het hier goedkeurt, of op de gezinspagina als daar ingewisseld mag worden.',
    'Et barn med nok stjerner beder om en belønning fra sin telefon eller familiesiden. Der trækkes intet, før en voksen godkender det her, eller på familiesiden hvis man kan indløse der.',
    'Dziecko z wystarczającą liczbą gwiazdek prosi o nagrodę ze swojego telefonu lub ze strony rodziny. Nic nie jest odejmowane, dopóki dorosły tego nie zatwierdzi tutaj albo na stronie rodziny, jeśli można tam odbierać nagrody.',
    'Ein Kind mit genug Sternen wünscht sich eine Belohnung vom eigenen Handy oder von der Familienseite. Abgezogen wird erst, wenn ein Erwachsener zustimmt: hier oder auf der Familienseite, wenn dort eingelöst werden darf.',
    "Un infant amb prou estrelles demana un premi des del seu mòbil o la pàgina familiar. No es treu res fins que un adult ho aprova aquí, o a la pàgina familiar si s'hi pot bescanviar.",
  ],
  ['Premios pedidos', 'Rewards asked for', 'Prémios pedidos', 'Gevraagde beloningen', 'Ønskede belønninger', 'Nagrody, o które poproszono', 'Gewünschte Belohnungen', 'Premis demanats'],
  ['Premios pedidos: {n}', 'Rewards asked for: {n}', 'Prémios pedidos: {n}', 'Gevraagde beloningen: {n}', 'Ønskede belønninger: {n}', 'Nagrody, o które poproszono: {n}', 'Gewünschte Belohnungen: {n}', 'Premis demanats: {n}'],
  ['Revisar', 'Review', 'Rever', 'Bekijken', 'Gennemse', 'Przejrzyj', 'Ansehen', 'Revisa'],
  [
    'Al aprobar se quitan las estrellas; al rechazar no cambia nada. Se borran solos a los 7 días.',
    'Approving takes the stars, declining changes nothing. They go by themselves after 7 days.',
    'Ao aprovar descontam-se as estrelas; ao recusar nada muda. Desaparecem sozinhos ao fim de 7 dias.',
    'Goedkeuren haalt de sterren eraf, afwijzen verandert niets. Na 7 dagen verdwijnen ze vanzelf.',
    'Godkender du, trækkes stjernerne; afviser du, ændres intet. De forsvinder af sig selv efter 7 dage.',
    'Zatwierdzenie odejmuje gwiazdki, odrzucenie niczego nie zmienia. Po 7 dniach znikają same.',
    'Zustimmen zieht die Sterne ab, Ablehnen ändert nichts. Nach 7 Tagen verschwinden sie von selbst.',
    "En aprovar es treuen les estrelles; en rebutjar no canvia res. S'esborren sols al cap de 7 dies.",
  ],
  ['Aprobar', 'Approve', 'Aprovar', 'Goedkeuren', 'Godkend', 'Zatwierdź', 'Zustimmen', 'Aprova'],
  ['Rechazar', 'Decline', 'Recusar', 'Afwijzen', 'Afvis', 'Odrzuć', 'Ablehnen', 'Rebutja'],
  ['Aprobado: {reward}', 'Approved: {reward}', 'Aprovado: {reward}', 'Goedgekeurd: {reward}', 'Godkendt: {reward}', 'Zatwierdzono: {reward}', 'Zugestimmt: {reward}', 'Aprovat: {reward}'],
  ['Rechazado: {reward}', 'Declined: {reward}', 'Recusado: {reward}', 'Afgewezen: {reward}', 'Afvist: {reward}', 'Odrzucono: {reward}', 'Abgelehnt: {reward}', 'Rebutjat: {reward}'],
  ['tiene {n} ⭐', 'has {n} ⭐', 'tem {n} ⭐', 'heeft {n} ⭐', 'har {n} ⭐', 'ma {n} ⭐', 'hat {n} ⭐', 'en té {n} ⭐'],
  ['Hay demasiados premios pedidos.', 'Too many rewards asked for.', 'Há demasiados prémios pedidos.', 'Er zijn te veel beloningen gevraagd.', 'Der er bedt om for mange belønninger.', 'Za dużo próśb o nagrody.', 'Zu viele gewünschte Belohnungen.', 'Hi ha massa premis demanats.'],
  ['pedido desde el móvil de {name}', "asked from {name}'s phone", 'pedido no telemóvel de {name}', 'gevraagd vanaf de telefoon van {name}', 'ønsket fra {name}s telefon', 'prośba z telefonu: {name}', 'gewünscht vom Handy von {name}', 'demanat des del mòbil de {name}'],
  ['pedido desde la página familiar', 'asked from the family page', 'pedido na página da família', 'gevraagd vanaf de gezinspagina', 'ønsket fra familiesiden', 'prośba ze strony rodziny', 'gewünscht über die Familienseite', 'demanat des de la pàgina familiar'],
  ['aprobado en el panel', 'approved in the admin', 'aprovado no painel', 'goedgekeurd in het beheer', 'godkendt i administrationen', 'zatwierdzono w panelu', 'zugestimmt im Admin-Bereich', 'aprovat al panell'],
  ['aprobado en la página familiar', 'approved on the family page', 'aprovado na página da família', 'goedgekeurd op de gezinspagina', 'godkendt på familiesiden', 'zatwierdzono na stronie rodziny', 'zugestimmt auf der Familienseite', 'aprovat a la pàgina familiar'],
  // the activity log
  ['pedido desde un móvil', 'asked from a phone', 'pedido num telemóvel', 'gevraagd vanaf een telefoon', 'ønsket fra en telefon', 'prośba z telefonu', 'vom Handy aus gewünscht', 'demanat des d’un mòbil'],
  ['Premio pedido: {reward} ({member})', 'Reward asked for: {reward} ({member})', 'Prémio pedido: {reward} ({member})', 'Beloning gevraagd: {reward} ({member})', 'Belønning ønsket: {reward} ({member})', 'Prośba o nagrodę: {reward} ({member})', 'Belohnung gewünscht: {reward} ({member})', 'Premi demanat: {reward} ({member})'],
  ['Petición rechazada: {reward} ({member})', 'Request declined: {reward} ({member})', 'Pedido recusado: {reward} ({member})', 'Verzoek afgewezen: {reward} ({member})', 'Ønske afvist: {reward} ({member})', 'Prośba odrzucona: {reward} ({member})', 'Wunsch abgelehnt: {reward} ({member})', 'Petició rebutjada: {reward} ({member})'],
  ['Petición retirada: {reward} ({member})', 'Request taken back: {reward} ({member})', 'Pedido retirado: {reward} ({member})', 'Verzoek ingetrokken: {reward} ({member})', 'Ønske trukket tilbage: {reward} ({member})', 'Prośba wycofana: {reward} ({member})', 'Wunsch zurückgezogen: {reward} ({member})', 'Petició retirada: {reward} ({member})'],
  ['Meta de {member}: {reward}', "{member}'s goal: {reward}", 'Objetivo de {member}: {reward}', 'Doel van {member}: {reward}', '{member}s mål: {reward}', 'Cel: {member}, {reward}', 'Ziel von {member}: {reward}', 'Objectiu de {member}: {reward}'],
  ['Meta de {member} quitada', "{member}'s goal cleared", 'Objetivo de {member} removido', 'Doel van {member} gewist', '{member}s mål fjernet', 'Cel usunięty: {member}', 'Ziel von {member} entfernt', 'Objectiu de {member} tret'],

  // the family page and a kid's own page
  ['Un adulto los aprueba en el panel.', 'A grown-up approves them in the admin.', 'Um adulto aprova-os no painel.', 'Een volwassene keurt ze goed in het beheer.', 'En voksen godkender dem i administrationen.', 'Dorosły zatwierdza je w panelu.', 'Ein Erwachsener stimmt im Admin-Bereich zu.', 'Un adult els aprova al panell.'],
  ['Pide el premio y un adulto lo aprueba.', 'Ask for the reward and a grown-up approves it.', 'Pede o prémio e um adulto aprova-o.', 'Vraag de beloning en een volwassene keurt hem goed.', 'Bed om belønningen, så godkender en voksen den.', 'Poproś o nagrodę, a dorosły ją zatwierdzi.', 'Wünsch dir die Belohnung, ein Erwachsener stimmt zu.', "Demana el premi i un adult l'aprova."],
  ['Mi meta', 'My goal', 'O meu objetivo', 'Mijn doel', 'Mit mål', 'Mój cel', 'Mein Ziel', 'El meu objectiu'],
  ['Que sea mi meta', 'Make it my goal', 'Tornar o meu objetivo', 'Maak het mijn doel', 'Gør det til mit mål', 'Ustaw jako mój cel', 'Zu meinem Ziel machen', 'Que sigui el meu objectiu'],
  ['Quitar la meta', 'Remove goal', 'Tirar o objetivo', 'Doel weghalen', 'Fjern mål', 'Usuń cel', 'Ziel entfernen', "Treu l'objectiu"],
  ['Meta: {reward}', 'Goal: {reward}', 'Objetivo: {reward}', 'Doel: {reward}', 'Mål: {reward}', 'Cel: {reward}', 'Ziel: {reward}', 'Objectiu: {reward}'],
  ['Meta quitada', 'Goal removed', 'Objetivo tirado', 'Doel weggehaald', 'Mål fjernet', 'Cel usunięty', 'Ziel entfernt', 'Objectiu tret'],
  ['Pedirlo', 'Ask for it', 'Pedir', 'Vragen', 'Bed om den', 'Poproś', 'Wünschen', 'Demana-ho'],
  ['Pedido, espera a un adulto', 'Waiting for a grown-up', 'Pedido, à espera de um adulto', 'Gevraagd, wacht op een volwassene', 'Ønsket, venter på en voksen', 'Poproszono, czeka na dorosłego', 'Gewünscht, wartet auf einen Erwachsenen', 'Demanat, espera un adult'],
  ['Pedido: {reward}', 'Asked for: {reward}', 'Pedido: {reward}', 'Gevraagd: {reward}', 'Ønsket: {reward}', 'Poproszono: {reward}', 'Gewünscht: {reward}', 'Demanat: {reward}'],
  ['¿Pedir {reward}?', 'Ask for {reward}?', 'Pedir {reward}?', '{reward} vragen?', 'Bed om {reward}?', 'Poprosić o {reward}?', '{reward} wünschen?', 'Demanar {reward}?'],
  [
    'Un adulto tiene que aprobarlo. Las {n} ⭐ se quitan entonces.',
    'A grown-up has to approve it. The {n} ⭐ come off then.',
    'Um adulto tem de o aprovar. As {n} ⭐ são descontadas nessa altura.',
    'Een volwassene moet het goedkeuren. Dan gaan de {n} ⭐ eraf.',
    'En voksen skal godkende det. Så trækkes de {n} ⭐.',
    'Dorosły musi to zatwierdzić. Wtedy zostanie odjęte {n} ⭐.',
    'Ein Erwachsener muss zustimmen. Dann werden die {n} ⭐ abgezogen.',
    "Un adult ho ha d'aprovar. Llavors es treuen les {n} ⭐.",
  ],
  ['Hay demasiados premios pedidos. Espera a que un adulto responda.', 'Too many rewards asked for. Wait for a grown-up to answer.', 'Há demasiados prémios pedidos. Espera que um adulto responda.', 'Er zijn te veel beloningen gevraagd. Wacht tot een volwassene antwoordt.', 'Der er bedt om for mange belønninger. Vent på, at en voksen svarer.', 'Za dużo próśb o nagrody. Poczekaj, aż dorosły odpowie.', 'Zu viele gewünschte Belohnungen. Warte, bis ein Erwachsener antwortet.', 'Hi ha massa premis demanats. Espera que un adult respongui.'],
  ['Pedir premios está apagado.', 'Asking for rewards is off.', 'Pedir prémios está desligado.', 'Beloningen vragen staat uit.', 'At bede om belønninger er slået fra.', 'Proszenie o nagrody jest wyłączone.', 'Belohnungen wünschen ist ausgeschaltet.', 'Demanar premis està desactivat.'],
  ['Ya está respondido.', 'Already answered.', 'Já foi respondido.', 'Al beantwoord.', 'Allerede besvaret.', 'Już odpowiedziano.', 'Schon beantwortet.', 'Ja està respost.'],
  // a kid's own page
  ['Mis estrellas', 'My stars', 'As minhas estrelas', 'Mijn sterren', 'Mine stjerner', 'Moje gwiazdki', 'Meine Sterne', 'Les meves estrelles'],
  ['Tienes {n} ⭐', 'You have {n} ⭐', 'Tens {n} ⭐', 'Je hebt {n} ⭐', 'Du har {n} ⭐', 'Masz {n} ⭐', 'Du hast {n} ⭐', 'Tens {n} ⭐'],
  ['Ya tienes bastantes', 'You have enough', 'Já tens que chegue', 'Je hebt er genoeg', 'Du har nok', 'Masz już dość', 'Du hast genug', 'Ja en tens prou'],
  ['Todavía no hay premios.', 'No rewards yet.', 'Ainda não há prémios.', 'Nog geen beloningen.', 'Ingen belønninger endnu.', 'Nie ma jeszcze nagród.', 'Noch keine Belohnungen.', 'Encara no hi ha premis.'],
  ['Todavía te faltan estrellas.', 'You need more stars first.', 'Ainda te faltam estrelas.', 'Je hebt nog niet genoeg sterren.', 'Du mangler stadig stjerner.', 'Brakuje ci jeszcze gwiazdek.', 'Dir fehlen noch Sterne.', 'Encara et falten estrelles.'],
  ['Ese premio ya no está.', 'That reward is gone.', 'Esse prémio já não existe.', 'Die beloning is er niet meer.', 'Den belønning findes ikke længere.', 'Tej nagrody już nie ma.', 'Diese Belohnung gibt es nicht mehr.', 'Aquest premi ja no hi és.'],
  ['Retirar', 'Take back', 'Retirar', 'Intrekken', 'Træk tilbage', 'Wycofaj', 'Zurückziehen', 'Retira'],
  ['Petición retirada', 'Request taken back', 'Pedido retirado', 'Verzoek ingetrokken', 'Ønske trukket tilbage', 'Prośba wycofana', 'Wunsch zurückgezogen', 'Petició retirada'],
];

export const ROWS_GOALS: [string, string, string][] = ROWS_GOALS_ALL.map(([es, en, pt]) => [es, en, pt]);
export const NL_GOALS: Record<string, string> = Object.fromEntries(ROWS_GOALS_ALL.map((r) => [r[0], r[3]]));
export const DA_GOALS: Record<string, string> = Object.fromEntries(ROWS_GOALS_ALL.map((r) => [r[0], r[4]]));
export const PL_GOALS: Record<string, string> = Object.fromEntries(ROWS_GOALS_ALL.map((r) => [r[0], r[5]]));
export const DE_GOALS: Record<string, string> = Object.fromEntries(ROWS_GOALS_ALL.map((r) => [r[0], r[6]]));
export const CA_GOALS: Record<string, string> = Object.fromEntries(ROWS_GOALS_ALL.map((r) => [r[0], r[7]]));
