// The aisles of a shopping list (server/core/aisleWords.js AISLES) as they are written: on a screen, on the phone and in
// the admin. Its own small file, so the phone pages do not load the screens' dictionary.
import type { AisleId, Lang } from './types';

export const AISLE_EMOJI: Record<AisleId, string> = {
  produce: '🥦', bakery: '🥖', meat: '🥩', dairy: '🥛', frozen: '🧊', pantry: '🥫', drinks: '🧃', cleaning: '🧽', care: '🧴', baby: '🍼', pets: '🐾', other: '🛒',
};

const IDS: AisleId[] = ['produce', 'bakery', 'meat', 'dairy', 'frozen', 'pantry', 'drinks', 'cleaning', 'care', 'baby', 'pets', 'other'];
const row = (...names: string[]) => Object.fromEntries(IDS.map((id, i) => [id, names[i]])) as Record<AisleId, string>;

export const AISLE_NAMES: Record<Lang, Record<AisleId, string>> = {
  es: row('Fruta y verdura', 'Panadería', 'Carne y pescado', 'Lácteos y huevos', 'Congelados', 'Despensa', 'Bebidas', 'Limpieza', 'Higiene', 'Bebé', 'Mascotas', 'Otros'),
  en: row('Fruit and vegetables', 'Bakery', 'Meat and fish', 'Dairy and eggs', 'Frozen', 'Pantry', 'Drinks', 'Cleaning', 'Personal care', 'Baby', 'Pets', 'Other'),
  pt: row('Fruta e legumes', 'Padaria', 'Carne e peixe', 'Laticínios e ovos', 'Congelados', 'Despensa', 'Bebidas', 'Limpeza', 'Higiene', 'Bebé', 'Animais', 'Outros'),
  nl: row('Groente en fruit', 'Brood', 'Vlees en vis', 'Zuivel en eieren', 'Diepvries', 'Voorraadkast', 'Dranken', 'Schoonmaak', 'Verzorging', 'Baby', 'Huisdieren', 'Overig'),
  da: row('Frugt og grønt', 'Brød', 'Kød og fisk', 'Mejeri og æg', 'Frost', 'Kolonial', 'Drikkevarer', 'Rengøring', 'Personlig pleje', 'Baby', 'Kæledyr', 'Andet'),
  pl: row('Owoce i warzywa', 'Pieczywo', 'Mięso i ryby', 'Nabiał i jajka', 'Mrożonki', 'Produkty suche', 'Napoje', 'Sprzątanie', 'Higiena', 'Dla dziecka', 'Zwierzęta', 'Inne'),
  de: row('Obst und Gemüse', 'Backwaren', 'Fleisch und Fisch', 'Milch und Eier', 'Tiefkühl', 'Vorrat', 'Getränke', 'Haushalt', 'Körperpflege', 'Baby', 'Haustiere', 'Sonstiges'),
  fr: row('Fruits et légumes', 'Boulangerie', 'Viande et poisson', 'Crémerie et œufs', 'Surgelés', 'Épicerie', 'Boissons', 'Entretien', 'Hygiène', 'Bébé', 'Animaux', 'Autres'),
  it: row('Frutta e verdura', 'Panetteria', 'Carne e pesce', 'Latticini e uova', 'Surgelati', 'Dispensa', 'Bevande', 'Pulizia', 'Igiene', 'Bebè', 'Animali', 'Altro'),
  ca: row('Fruita i verdura', 'Forn', 'Carn i peix', 'Làctics i ous', 'Congelats', 'Rebost', 'Begudes', 'Neteja', 'Higiene', 'Nadó', 'Mascotes', 'Altres'),
};

export const aisleName = (id: AisleId, lang: Lang): string => (AISLE_NAMES[lang] ?? AISLE_NAMES.en)[id];
