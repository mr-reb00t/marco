// The names a family would give its own rooms and devices on the showcase screens, in the demo's language.
import { normLang } from '../../shared/i18n';

const EN = ['Living room', 'Kitchen', 'Outside', 'Thermostat', 'TV backlight', 'Bookshelf speaker', 'Pendants', 'Coffee', 'Fridge', 'Window blind', 'Humidity', 'Kitchen energy', 'Driveway', 'Garden', 'Back door', 'Solar', 'Usage', 'Lunchboxes are in the fridge!'];
const BY_LANG: Record<string, string[]> = {
  pt: ['Sala', 'Cozinha', 'Lá fora', 'Termóstato', 'Luz da TV', 'Coluna da sala', 'Candeeiros', 'Café', 'Frigorífico', 'Estore', 'Humidade', 'Energia da cozinha', 'Entrada', 'Jardim', 'Porta das traseiras', 'Solar', 'Consumo', 'As lancheiras estão no frigorífico'],
  es: ['Salón', 'Cocina', 'Fuera', 'Termostato', 'Luz de la tele', 'Altavoz del salón', 'Lámparas', 'Cafetera', 'Nevera', 'Persiana', 'Humedad', 'Energía de la cocina', 'Entrada', 'Jardín', 'Puerta trasera', 'Solar', 'Consumo', 'Los táperes están en la nevera'],
  nl: ['Woonkamer', 'Keuken', 'Buiten', 'Thermostaat', 'Tv-verlichting', 'Luidspreker', 'Hanglampen', 'Koffie', 'Koelkast', 'Raamgordijn', 'Vochtigheid', 'Energie keuken', 'Oprit', 'Tuin', 'Achterdeur', 'Zon', 'Verbruik', 'De broodtrommels staan in de koelkast'],
  da: ['Stue', 'Køkken', 'Udenfor', 'Termostat', 'Tv-lys', 'Højttaler', 'Pendler', 'Kaffe', 'Køleskab', 'Rullegardin', 'Fugtighed', 'Energi, køkken', 'Indkørsel', 'Have', 'Bagdør', 'Sol', 'Forbrug', 'Madpakkerne er i køleskabet'],
  pl: ['Salon', 'Kuchnia', 'Na zewnątrz', 'Termostat', 'Światło TV', 'Głośnik', 'Lampy', 'Ekspres', 'Lodówka', 'Roleta', 'Wilgotność', 'Energia w kuchni', 'Podjazd', 'Ogród', 'Tylne drzwi', 'Słońce', 'Zużycie', 'Śniadaniówki są w lodówce'],
  de: ['Wohnzimmer', 'Küche', 'Draußen', 'Thermostat', 'TV-Licht', 'Lautsprecher', 'Pendelleuchten', 'Kaffee', 'Kühlschrank', 'Rollo', 'Feuchtigkeit', 'Energie Küche', 'Einfahrt', 'Garten', 'Hintertür', 'Solar', 'Verbrauch', 'Die Brotdosen sind im Kühlschrank'],
  fr: ['Salon', 'Cuisine', 'Dehors', 'Thermostat', 'Lumière télé', 'Enceinte du salon', 'Suspensions', 'Cafetière', 'Frigo', 'Store', 'Humidité', 'Énergie cuisine', 'Allée', 'Jardin', 'Porte arrière', 'Solaire', 'Conso', 'Les goûters sont dans le frigo'],
  it: ['Soggiorno', 'Cucina', 'Fuori', 'Termostato', 'Luce TV', 'Cassa del soggiorno', 'Lampadari', 'Caffè', 'Frigo', 'Tenda', 'Umidità', 'Energia cucina', 'Vialetto', 'Giardino', 'Porta sul retro', 'Solare', 'Consumi', 'Le merende sono in frigo'],
  ca: ['Sala', 'Cuina', 'Fora', 'Termòstat', 'Llum de la tele', 'Altaveu de la sala', 'Llums', 'Cafetera', 'Nevera', 'Persiana', 'Humitat', 'Energia de la cuina', 'Entrada', 'Jardí', 'Porta del darrere', 'Solar', 'Consum', 'Les carmanyoles són a la nevera'],
};
const own = BY_LANG[normLang(new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('lang'))];
const byEn = new Map(own ? EN.map((w, i) => [w, own[i]]) : []);

/** `text` in the demo's language when it is one of these names; otherwise as it is. */
export const showName = (text: string): string => byEn.get(text) ?? text;
