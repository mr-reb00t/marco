// The rules of the household's own lists (server/core/listsCore.js, aisleWords.js, mealListCore.js): the aisle an item's
// words say in every language, quantities, the same thing twice, changes sent twice, suggestions, and what a recipe or a
// meal typed by hand needs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addQty, applyListOp, byAisle, guessAisle, aisleOf, itemKey, listView, MAX_ITEMS_PER_LIST, parseItem, qtyLabel, sanitizeBoards, splitItems, suggestItems,
} from '../core/listsCore.js';
import { mealieDishes, recipeItems, textItems } from '../core/mealListCore.js';
import { defaultConfig } from '../core/defaults.js';
import { validateConfig } from '../core/validate.js';
import { displayConfig } from '../core/screens.js';
import { AISLES, AISLE_WORDS, STARTERS } from '../core/aisleWords.js';
import { entry, recipeId } from './fakeMealie.js';

/** As people write them: plurals, brands of words, what it is made of. At least 20 per language. */
const TABLE = {
  es: {
    produce: 'plátanos, 3 limones, tomates cherry, Judías verdes, cebollas', bakery: 'panes, pan de molde, magdalenas', meat: 'filetes de salmón, carne picada, jamón york',
    dairy: 'leche semidesnatada, yogures griegos, huevos, queso de cabra', frozen: 'helado de fresa, guisantes congelados', pantry: 'lata de atún, nueces, harina de trigo, tomate frito',
    drinks: 'zumo de naranja, cervezas, agua con gas', cleaning: 'bolsas de basura, papel de cocina', care: 'pasta de dientes, papel higiénico', baby: 'pañales, toallitas bebé', pets: 'arena para gatos',
  },
  en: {
    produce: 'bananas, cherry tomatoes, strawberries, spring onions, potatoes', bakery: 'sliced bread, burger buns', meat: 'chicken breasts, minced beef, smoked salmon',
    dairy: 'semi-skimmed milk, eggs, chocolate milk, greek yogurts', frozen: 'ice cream, frozen peas, fish fingers', pantry: 'peanut butter, olive oil, chicken soup, tomato sauce',
    drinks: 'orange juice, sparkling water, red wine', cleaning: 'bin bags, kitchen roll', care: 'toothpaste, toilet paper', baby: 'nappies, baby wipes', pets: 'dog food, cat litter',
  },
  pt: {
    produce: 'bananas, limões, batatas doces, cenouras, feijão verde', bakery: 'pães, pão de forma', meat: 'peito de frango, carne picada, camarões',
    dairy: 'leite meio gordo, iogurtes, ovos, queijo fresco', frozen: 'gelado de morango, ervilhas congeladas', pantry: 'lata de atum, grão de bico, azeite, batatas fritas',
    drinks: 'sumo de laranja, cervejas', cleaning: 'sacos do lixo, papel de cozinha', care: 'pasta de dentes, papel higiénico', baby: 'fraldas', pets: 'ração para gato',
  },
  nl: {
    produce: 'bananen, aardappelen, cherrytomaten, sperziebonen, uien', bakery: 'volkorenbrood, broodjes', meat: 'kipfilets, rundergehakt, gerookte zalm',
    dairy: 'halfvolle melk, eieren, aardbeienyoghurt, geraspte kaas', frozen: 'vanille-ijs, vissticks', pantry: 'pindakaas, olijfolie, tomatensoep, hagelslag',
    drinks: 'sinaasappelsap, rode wijn, biertjes bier', cleaning: 'vuilniszakken, keukenrol', care: 'tandpasta, wc-papier', baby: 'luiers', pets: 'kattenbakvulling, hondenvoer',
  },
  da: {
    produce: 'æbler, rødløg, kartofler, agurker, gulerødder', bakery: 'rugbrød, boller', meat: 'hakket oksekød, kyllingebryst, røget laks',
    dairy: 'letmælk, æg, revet ost, skovbæryoghurt', frozen: 'vaniljeis, frosne ærter', pantry: 'hvedemel, olivenolie, havregryn, hakkede tomater',
    drinks: 'appelsinjuice, rødvin, solbærsaft', cleaning: 'skraldeposer, køkkenrulle', care: 'tandpasta, toiletpapir', baby: 'bleer', pets: 'kattegrus, hundemad',
  },
  pl: {
    produce: 'jabłka, 1 kg ziemniaków, pomidory, ogórki, banany', bakery: 'bułki, chleb razowy', meat: 'mięso mielone, pierś z kurczaka, parówki',
    dairy: 'mleko, jajka, ser żółty, śmietana', frozen: 'lody waniliowe, mrożone warzywa', pantry: 'makaron, płatki owsiane, oliwa z oliwek, ryż',
    drinks: 'sok pomarańczowy, woda gazowana', cleaning: 'worki na śmieci, płyn do naczyń', care: 'pasta do zębów, papier toaletowy', baby: 'pieluchy', pets: 'żwirek dla kota, karma dla psa',
  },
  de: {
    produce: 'Äpfel, Kirschtomaten, Kartoffeln, Zwiebeln, grüne Bohnen', bakery: 'Brötchen, Vollkornbrot', meat: 'Hähnchenbrust, Rinderhackfleisch, Räucherlachs',
    dairy: 'Vollmilch, Eier, Erdbeerjoghurt, Reibekäse', frozen: 'Vanilleeis, TK-Erbsen', pantry: 'Tomatensoße, Basmatireis, Olivenöl, Nudeln',
    drinks: 'Apfelsaft, Kräutertee, Rotwein', cleaning: 'Müllbeutel, Küchenrolle', care: 'Zahnpasta, Toilettenpapier', baby: 'Windeln, Feuchttücher', pets: 'Katzenfutter, Hundefutter',
  },
  ca: {
    produce: 'plàtans, tomàquets cherry, mongetes verdes, patates, cebes', bakery: 'pa de motlle, magdalenes', meat: 'pit de pollastre, carn picada, pernil dolç',
    dairy: 'llet sencera, ous, iogurts, formatge de cabra', frozen: 'gelat de maduixa, pèsols congelats', pantry: "llauna de tonyina, oli d'oliva, tomàquet fregit, arròs",
    drinks: 'suc de taronja, cerveses', cleaning: "bosses d'escombraries, paper de cuina", care: 'pasta de dents, paper higiènic', baby: 'bolquers', pets: 'menjar per a gats, sorra del gat',
  },
};

for (const [lang, aisles] of Object.entries(TABLE)) {
  test(`aisles: what people write in ${lang}`, () => {
    const wrong = [];
    let n = 0;
    for (const [aisle, list] of Object.entries(aisles)) {
      for (const raw of list.split(', ')) {
        n++;
        const got = guessAisle(parseItem(raw).text, lang);
        if (got !== aisle) wrong.push(`${raw}: ${got}, not ${aisle}`);
      }
    }
    assert.deepEqual(wrong, []);
    assert.ok(n >= 20, `${n} words`);
  });
}

test('aisles: another language, nothing known, a correction by the owner, and every word of the table in its own aisle', () => {
  assert.equal(guessAisle('Milch', 'es'), 'dairy');
  assert.equal(guessAisle('pilas AAA', 'es'), 'other');
  assert.equal(guessAisle('', 'es'), 'other');
  assert.equal(guessAisle('constructor', 'en'), 'other');
  assert.equal(aisleOf('Leches', { lech: 'drinks' }, 'es'), 'drinks');
  assert.equal(aisleOf('Leches', { lech: 'nowhere' }, 'es'), 'dairy');
  for (const [lang, table] of Object.entries(AISLE_WORDS)) {
    if (lang !== 'any') for (const s of STARTERS[lang].split(', ')) assert.notEqual(guessAisle(s, lang), 'other', `${lang}: ${s}`);
    assert.deepEqual(Object.keys(table).filter((a) => !AISLES.includes(a)), []);
  }
});

test('quantities: before and after the item, units, fractions, and names that start with a number', () => {
  const p = (s) => parseItem(s);
  for (const s of ['2 leches', '2x leches', '2 x leches', 'leches x2', 'leches ×2', 'leches×2', 'leches (2)']) assert.deepEqual(p(s), { text: 'leches', qty: 2 }, s);
  assert.deepEqual(p('leche'), { text: 'leche' });
  assert.deepEqual(p('1 leche'), { text: 'leche' });
  for (const s of ['500 g de harina', '500g harina', 'harina 500 g', 'harina (500 g)', '500 gramos de harina']) assert.deepEqual(p(s), { text: 'harina', qty: 500, unit: 'g' }, s);
  assert.deepEqual(p('1,5 l leche'), { text: 'leche', qty: 1.5, unit: 'l' });
  assert.deepEqual(p('1/2 kg patatas'), { text: 'patatas', qty: 0.5, unit: 'kg' });
  assert.deepEqual(p('1 kg ziemniaków'), { text: 'ziemniaków', qty: 1, unit: 'kg' });
  assert.deepEqual(p("250 g d'arròs"), { text: 'arròs', qty: 250, unit: 'g' });
  // 3 g… is not grams when the word goes on
  assert.deepEqual(p('3 gambas'), { text: 'gambas', qty: 3 });
  for (const s of ['7 up', '3 en 1', '100% zumo', 'coca cola 2', '0 leche', '2', 'x2']) assert.deepEqual(p(s), { text: s }, s);
  assert.equal(qtyLabel({ qty: 1.5, unit: 'kg' }, 'es'), '1,5 kg');
  assert.equal(qtyLabel({ qty: 2 }, 'en'), '×2');
  assert.equal(qtyLabel({}, 'en'), '');
  assert.deepEqual(addQty({ qty: 500, unit: 'g' }, { qty: 1, unit: 'kg' }), { qty: 1.5, unit: 'kg' });
  assert.deepEqual(addQty({}, { qty: 2 }), { qty: 3 });
  assert.equal(addQty({ qty: 2 }, { qty: 500, unit: 'g' }), null);
  assert.deepEqual(splitItems('pan, 1,5 l leche\nhuevos; sal', true), ['pan', '1,5 l leche', 'huevos', 'sal']);
  assert.deepEqual(splitItems('1,5,25 l,agua,,2,ajo 3,', true), ['1,5,25 l', 'agua', '2', 'ajo 3']);
  assert.deepEqual(splitItems('Llamar a Ana, luego a Luis', false), ['Llamar a Ana, luego a Luis']);
});

test('the same item: plurals, accents and links do not matter, other things do', () => {
  for (const [a, b] of [['Leche', 'leches'], ['Yogur', 'yogures'], ['nuez', 'Nueces'], ['pão', 'pães'], ['Tomate', 'Tomaten'], ['egg', 'eggs'], ['banaan', 'bananen'], ['Pomidor', 'pomidory'], ['berry', 'berries'], ['pasta de dientes', 'pasta dientes']]) {
    assert.equal(itemKey(a), itemKey(b), `${a} / ${b}`);
  }
  for (const [a, b] of [['sal', 'salsa'], ['Ei', 'Eis'], ['pan', 'pasta'], ['col', 'cola'], ['leche', 'leche de avena'], ['pera', 'pimiento']]) assert.notEqual(itemKey(a), itemKey(b), `${a} / ${b}`);
});

const SHOP = 'tb_shop';
let ids = 0;
const run = (s, ...ops) => ops.map((op) => applyListOp(s, op, { newId: () => `t_new_${++ids}`, now: 1000 }));
const fresh = () => ({ boards: [{ id: SHOP, name: 'Compra', kind: 'shopping', emoji: '' }], items: [], history: {} });

test('shopping: twice raises the quantity, a ticked one comes back, tasks repeat', () => {
  const s = fresh();
  run(s, { op: 'add', list: SHOP, text: 'leche' }, { op: 'add', list: SHOP, text: '2 Leches' }, { op: 'add', list: SHOP, text: '500 g leche' });
  assert.deepEqual(s.items.map(({ text, qty, unit }) => [text, qty, unit]), [['leche', 3, undefined], ['leche', 500, 'g']], 'a count and a weight do not add up');
  const id = s.items[0].id;
  run(s, { op: 'done', item: id, done: true }, { op: 'add', list: SHOP, text: 'leche' });
  assert.deepEqual(s.items[0], { id, text: 'leche', done: false, board: SHOP }, 'needed again: one');
  run(s, { op: 'add', list: 'local', text: '2 leches' }, { op: 'add', list: 'local', text: '2 leches' });
  assert.deepEqual(s.items.slice(2).map((i) => [i.text, i.qty, i.board]), [['2 leches', undefined, undefined], ['2 leches', undefined, undefined]]);
  assert.equal(run(s, { op: 'add', list: 'tb_gone', text: 'x' })[0].error, 'unknown_list');
  assert.equal(run(s, { op: 'add', list: SHOP, text: '  ' })[0].error, 'text_required');
});

test('a change sent twice counts once, also when it went on an item already there', () => {
  const s = fresh();
  run(s, { op: 'add', id: 't_first00', list: SHOP, text: 'pan' });
  const op = { op: 'add', id: 't_second0', list: SHOP, text: 'pan' };
  const [a, b] = run(s, op, op);
  assert.deepEqual([a.merged, a.item, b.same, b.item], [true, 't_first00', true, 't_first00']);
  assert.equal(s.items[0].qty, 2);
  // the phone that sent it still knows it by its own id
  run(s, { op: 'done', item: 't_second0', done: true });
  assert.equal(s.items[0].done, true);
  // and once it was taken off, sending it again does not bring it back
  run(s, { op: 'remove', item: 't_first00' }, op);
  assert.deepEqual(s.items, []);
});

test('edit, aisle correction, order, clearing only what was seen ticked, lists out of reach, a full list', () => {
  const s = fresh();
  run(s, ...['pan', 'pilas', 'leche'].map((text) => ({ op: 'add', list: SHOP, text })));
  const [pan, pilas, leche] = s.items.map((i) => i.id);
  run(s, { op: 'edit', item: pan, text: '3 barras de pan' }, { op: 'edit', item: leche, qty: 2, unit: 'l' }, { op: 'edit', item: pilas, aisle: 'cleaning' });
  assert.deepEqual(listView(s, SHOP, { lang: 'es' }), [
    { id: pan, text: 'barras de pan', done: false, qty: 3, aisle: 'bakery' }, { id: pilas, text: 'pilas', done: false, aisle: 'cleaning' }, { id: leche, text: 'leche', done: false, qty: 2, unit: 'l', aisle: 'dairy' },
  ]);
  // the correction is for the thing, not for that line
  assert.equal(aisleOf('Pila', s.aisles, 'es'), 'cleaning');
  run(s, { op: 'move', item: leche, before: pan });
  assert.deepEqual(s.items.map((i) => i.id), [leche, pan, pilas]);
  assert.deepEqual(byAisle(listView(s, SHOP, { lang: 'es' })).map((g) => g.aisle), ['bakery', 'dairy', 'cleaning']);
  run(s, { op: 'done', item: pan, done: true }, { op: 'done', item: leche, done: true });
  assert.equal(run(s, { op: 'clear', list: SHOP, ids: [pan, pilas] })[0].n, 1, 'one was ticked and seen, one is open');
  assert.deepEqual(s.items.map((i) => i.id), [leche, pilas]);
  const only = { lists: new Set(['local']) };
  for (const op of [{ op: 'done', item: pilas, done: true }, { op: 'remove', item: pilas }]) assert.equal(applyListOp(s, op, only).error, 'not_found');
  assert.equal(applyListOp(s, { op: 'clear', list: SHOP }, only).error, 'unknown_list');
  for (const bad of [null, {}, { op: 'nope', item: pilas }, { op: 'done', item: '__proto__', done: true }]) assert.ok(applyListOp(s, bad, {}).error);
  while (s.items.length < MAX_ITEMS_PER_LIST) s.items.push({ id: `t_${s.items.length}`, text: `x${s.items.length}`, done: false, board: SHOP });
  assert.equal(run(s, { op: 'add', list: SHOP, text: 'uno más' })[0].error, 'todo_full');
  assert.equal(run(s, { op: 'add', list: SHOP, text: 'pila' })[0].merged, true, 'more of the same still fits');
});

test('suggestions: often and lately first, not what is on the list, a new list starts with the usual', () => {
  const day = 86_400_000;
  const h = { [SHOP]: { pan: { t: 'Pan', n: 9, at: 0 }, caf: { t: 'Café', n: 3, at: 100 * day }, lech: { t: 'Leche', n: 5, at: 100 * day } } };
  const s = suggestItems(h, SHOP, [{ id: 'x', text: 'leche', done: false, board: SHOP }], { lang: 'es', now: 100 * day });
  assert.deepEqual(s.slice(0, 2), ['Café', 'Pan']);
  assert.ok(s.includes('Huevos') && !s.includes('Leche'), String(s));
  assert.equal(s.filter((x) => itemKey(x) === 'pan').length, 1);
});

test('config: lists are checked, an item of a deleted list goes with it, a config without own lists stays as it was', () => {
  const c = defaultConfig();
  c.todo.items = [{ id: 't_a', text: 'Vieja', done: false }];
  assert.deepEqual(validateConfig(c).value.todo, { items: [{ id: 't_a', text: 'Vieja', done: false }], lists: [] });
  c.todo.boards = [{ id: SHOP, name: ' Compra ', kind: 'shopping', emoji: '🛒' }];
  c.todo.items.push({ id: 't_b', text: 'leche', done: false, board: SHOP, qty: 2, unit: 'l' }, { id: 't_c', text: 'huérfana', done: false, board: 'tb_gone' }, { id: 't_d', text: 'x', done: false, board: SHOP, qty: -4, unit: 'stone' });
  c.todo.familyLists = [SHOP, 'local', 'tb_gone'];
  c.todo.aisles = { lech: 'drinks', mal: 'nowhere' };
  c.screens[0].todo.listIds = [SHOP, 'tb_gone'];
  const r = validateConfig(c);
  assert.equal(r.ok, true, JSON.stringify(r.errors));
  assert.deepEqual(r.value.todo.items.slice(1), [{ id: 't_b', text: 'leche', done: false, board: SHOP, qty: 2, unit: 'l' }, { id: 't_d', text: 'x', done: false, board: SHOP }]);
  assert.deepEqual([r.value.todo.boards[0].name, r.value.todo.familyLists, r.value.todo.aisles, r.value.screens[0].todo.listIds], ['Compra', [SHOP, 'local'], { lech: 'drinks' }, [SHOP]]);
  const errs = [];
  sanitizeBoards([{ id: 'x', name: '', kind: 'other' }, ...Array(12).fill({ name: 'a', kind: 'todo' })], (p) => errs.push(p), () => `tb_${errs.length}${Math.random()}`.replace('.', ''));
  assert.deepEqual(errs, ['todo.boards', 'todo.boards[0].name', 'todo.boards[0].kind']);
});

test('a screen gets only the own lists it shows; "every list" never brings a shopping list; adding needs touch', () => {
  const c = defaultConfig();
  c.todo.boards = [{ id: SHOP, name: 'Compra', kind: 'shopping', emoji: '🛍️' }, { id: 'tb_home', name: 'Casa', kind: 'todo', emoji: '' }];
  c.todo.items = [{ id: 't_a', text: 'Vieja', done: false }, { id: 't_b', text: 'leche', done: false, board: SHOP }, { id: 't_c', text: 'Barrer', done: false, board: 'tb_home' }];
  const s = c.screens[0];
  s.todo = { ...s.todo, enabled: true };
  s.screen.language = 'es';
  const of = (o = {}) => displayConfig(c, s, { listsRev: 'a.1', ...o }).todo;
  assert.deepEqual(of().items.map((i) => i.text), ['Vieja', 'Barrer']);
  assert.deepEqual([of().addTo, of().shopping], [undefined, []]);
  s.todo.listIds = [SHOP];
  assert.deepEqual(of().items.find((i) => i.list === SHOP), { id: 't_b', text: 'leche', done: false, aisle: 'dairy', list: SHOP, tick: true });
  assert.deepEqual([of().listNames, of().listIcons, of().shopping, of().addTo], [{ [SHOP]: 'Compra' }, { [SHOP]: '🛍️' }, [SHOP], undefined]);
  s.screen.touch = true;
  assert.deepEqual(of().addTo, [SHOP]);
  assert.equal(of({ trusted: false }).addTo, undefined, 'a display from outside the network');
  assert.equal(of({ privacy: { status: { active: true } } }).addTo, undefined, 'a private screen');
  assert.equal(of({ listsRev: null }).addTo, undefined, 'a server that cannot add');
  s.todo.listIds = ['local', 'tb_home'];
  assert.equal(of().addTo, undefined, 'a list of tasks only when the owner turned the button on');
  s.todo.add = true;
  assert.deepEqual(of().addTo, ['local', 'tb_home']);
});

test('meals: Mealie dishes, a recipe as shopping items, and what a meal typed by hand says', () => {
  const plan = [entry('2026-10-20', 'dinner', { recipe: { n: 1, name: 'Lentejas' } }), entry('2026-10-20', 'dessert', { title: 'Fruta' }), entry('2026-10-21', 'other', { title: 'x' })];
  assert.deepEqual(mealieDishes(plan), { '2026-10-20|dinner': [{ id: recipeId(1), text: 'Lentejas' }, { id: '', text: 'Fruta' }] });
  const items = recipeItems({
    recipeIngredient: [
      { quantity: 500, unit: { name: 'gram', abbreviation: 'g' }, food: { name: 'lentejas' } },
      { quantity: 1.5, unit: null, food: { name: 'cebolla' } },
      { quantity: 2, unit: { name: 'tablespoon', abbreviation: 'tbsp' }, food: { name: 'aceite <b>virgen</b>' } },
      { quantity: 0, unit: null, food: null, note: '2 zanahorias' },
      { quantity: 0, food: null, note: '', display: '<p>1 l caldo</p>' },
      { quantity: 0, food: null, note: '', title: 'Para el sofrito' },
      { quantity: 500, unit: { abbreviation: 'g' }, food: { name: 'Lentejas' } }, null, 'x',
    ],
  });
  assert.deepEqual(items, [{ text: 'lentejas', qty: 500, unit: 'g' }, { text: 'cebolla', qty: 2 }, { text: 'aceite virgen' }, { text: 'zanahorias', qty: 2 }, { text: 'caldo', qty: 1, unit: 'l' }]);
  assert.deepEqual(recipeItems(null), []);
  assert.deepEqual(recipeItems({ recipeIngredient: [{ quantity: 2, unit: { name: 'constructor' }, food: { name: 'arroz' } }] }), [{ text: 'arroz' }], 'a unit nobody knows');
  const said = (t, l) => textItems(t, l).map((i) => i.text);
  assert.deepEqual(said('Pollo al horno con patatas y ensalada', 'es'), ['Pollo', 'Patatas', 'Ensalada']);
  assert.deepEqual(said('Nudeln mit Tomatensoße', 'de'), ['Nudeln', 'Tomatensoße']);
  assert.deepEqual(said('Sobras', 'es'), []);
});
