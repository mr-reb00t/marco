// The search of the Home Assistant entity pickers (components/HaEntityPicker.tsx): plain TypeScript so the tests
// can run it.
import type { HaEntity } from '../shared/types';

/**
 * Words for each domain in every admin language, so "luz" or "persiana" finds lights or covers by kind. The search
 * matches substrings, so a word that hides another language's word stays out ("żaluzja" holds "luz").
 */
export const DOMAIN_WORDS: Record<string, string> = {
  light: 'luz luces lámpara light lights lamp luzes licht lamp lys lampe światło lampa oświetlenie leuchte llum llums làmpada lumière lampe luce lampada',
  switch: 'interruptor enchufe switch plug tomada schakelaar stekker kontakt stik przełącznik gniazdko schalter steckdose endoll interrupteur prise interruttore presa',
  input_boolean: 'interruptor switch toggle',
  climate: 'clima calefacción aire termostato climate heating thermostat aquecimento klimaat verwarming klima varme klimatyzacja ogrzewanie heizung calefacció termòstat climat chauffage climatisation riscaldamento termostato condizionatore',
  cover: 'persiana estor cortina cover blind shutter estore rolluik gordijn rullegardin persienne roleta zasłona rollladen jalousie vorhang tendal volet store rideau tapparella tenda',
  sensor: 'sensor capteur sensore', binary_sensor: 'sensor capteur sensore',
  media_player: 'multimedia altavoz tele media speaker tv coluna muziek højttaler głośnik telewizor lautsprecher fernseher multimèdia altaveu multimédia enceinte télé musique cassa televisore musica',
  camera: 'cámara camera câmara kamera caméra telecamera',
  fan: 'ventilador fan ventoinha ventilator blæser wentylator lüfter ventilateur ventilatore',
  scene: 'escena scene cena scène scena szene scène scena', script: 'script skrypt', button: 'botón botó button botão knop knap przycisk taste knopf bouton pulsante',
  lock: 'cerradura lock fechadura slot lås zamek schloss pany serrure verrou serratura', vacuum: 'aspirador robot vacuum stofzuiger støvsuger odkurzacz staubsauger saugroboter aspiradora aspirateur aspirapolvere',
  valve: 'válvula valve klep ventil zawór vanne valvola', select: 'selector select wybór sélecteur selettore', input_select: 'selector select wybór',
  number: 'número number liczba nombre numero', input_number: 'número number liczba', weather: 'tiempo weather tempo weer vejr pogoda wetter temps météo meteo',
  person: 'persona person pessoa persoon osoba personne persona', update: 'actualización update atualização aktualizacja aktualisierung actualització mise à jour aggiornamento',
};
const fold = (x: string) => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/ß/g, 'ss').replace(/l[·‧]l/g, 'll');

/** An entity matches a search: every word in its name, id, area or domain words, ignoring case and accents. */
export function haEntityMatches(e: HaEntity, q: string): boolean {
  const words = fold(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const domain = e.domain || e.entity_id.split('.')[0];
  const hay = fold([e.name, e.entity_id, e.entity_id.replace(/[._]/g, ' '), e.area ?? '', domain, DOMAIN_WORDS[domain] ?? ''].join(' '));
  return words.every((w) => hay.includes(w));
}

/**
 * The entities that match a search, sorted for the picker: by area (the ones with no area last, under `other`), by
 * name inside an area. When Home Assistant gives no areas at all (a token of a user who is not an administrator), by
 * domain instead.
 */
export function haEntityGroups(list: readonly HaEntity[], q: string, other: string): { e: HaEntity; group: string }[] {
  const all = list.filter((e) => haEntityMatches(e, q));
  const areas = all.some((e) => e.area);
  const groupOf = (e: HaEntity) => (areas ? e.area || other : e.domain || e.entity_id.split('.')[0]);
  return all
    .map((e) => ({ e, group: groupOf(e) }))
    .sort((a, b) => {
      if (a.group !== b.group) return a.group === other ? 1 : b.group === other ? -1 : a.group.localeCompare(b.group);
      return a.e.name.localeCompare(b.e.name);
    });
}
