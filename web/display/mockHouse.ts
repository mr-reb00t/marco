// Made-up data of the household cards for the demo (?demo=1, screenshots and tests): the bins of two weeks, two people
// on shifts, two children's timetables, a note with a drawing and a guest wifi that does not exist. Worked out from the
// demo's day, so every screenshot is full. Text in the demo's language: es | en | pt | nl | da | pl | de | ca | fr | it.
import { binDates } from '../../server/core/binsCore.js';
import { canvasCards } from '../../server/core/canvasCore.js';
import { packPoints } from '../../server/core/notesCore.js';
import { shiftOn } from '../../server/core/shiftsCore.js';
import { weekdayOf } from '../../server/core/timetableCore.js';
import { wifiAnswer } from '../../server/core/wifiCore.js';
import { addDays, dateKeyInTz, LANGS, normLang, startOfWeek } from '../shared/i18n';
import type { BinsConfig, DisplayCanvasItem, DisplayConfig, HouseResponse, SchoolLesson, ShiftType } from '../shared/types';
import { now } from './time';

/** The demo's network and note (mockCanvas.ts gives them to the cards). */
export const DEMO_SSID = 'Casa Invitados';
export const DEMO_NOTE = 'nt_demo01';

const heart = (x: number, y: number, r: number): number[] => Array.from({ length: 33 }, (_, i) => (i / 32) * 2 * Math.PI)
  .flatMap((a) => [x + (r * 16 * Math.sin(a) ** 3) / 16, y - (r * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))) / 16]);
const wave = (x0: number, x1: number, y: number): number[] => Array.from({ length: 25 }, (_, i) => i / 24).flatMap((k) => [x0 + (x1 - x0) * k, y + Math.sin(k * 14) * 9]);

export function demoHouse(cfg: DisplayConfig): HouseResponse {
  // (LANGS is in the order of the rows)
  const col = LANGS.indexOf(normLang(cfg.screen.language));
  const x = (row: string) => row.split('|')[col];
  const today = dateKeyInTz(now(), cfg.datetime.timezone);
  const from = addDays(startOfWeek(today, 1), -7);
  const cards = canvasCards(cfg.canvas?.items) as DisplayCanvasItem[];
  const priv = !!cfg.privacy?.active;

  const dow = (n: number) => weekdayOf(addDays(today, n));
  const bin = (id: string, name: string, color: string, icon: string, n: number, every = 1) => ({ id, name, color, icon, rule: { type: 'days' as const, days: [dow(n)], every, ...(every > 1 ? { from: addDays(today, n) } : {}) } });
  const bins: BinsConfig = {
    when: 'eve',
    items: [
      bin('bn_plastic', x('Amarillo|Recycling|Embalagens|Plastic|Plast|Plastik|Gelbe Tonne|Groc|Emballages|Plastica'), '#f5c518', '♻️', 1),
      bin('bn_paper', x('Papel|Paper|Papel|Papier|Papir|Papier|Papier|Paper|Papier|Carta'), '#2f7fe0', '📦', 3, 2),
      bin('bn_organic', x('Orgánico|Food waste|Orgânico|Gft|Madaffald|Bio|Biotonne|Orgànic|Biodéchets|Umido'), '#8a5a33', '🍎', 5),
      bin('bn_rest', x('Resto|Rubbish|Indiferenciado|Restafval|Restaffald|Zmieszane|Restmüll|Rebuig|Ordures|Indifferenziato'), '#6b7280', '🗑️', 5),
      bin('bn_glass', x('Vidrio|Glass|Vidro|Glas|Glas|Szkło|Altglas|Vidre|Verre|Vetro'), '#2e9e5b', '🍾', 10, 2),
    ],
  };

  const types: ShiftType[] = [
    { id: 'st_m', name: x('Mañana|Early|Manhã|Vroeg|Dag|Ranna|Früh|Matí|Matin|Mattina'), code: x('M|E|M|V|D|R|F|M|M|M'), color: '#f5a524', from: '07:00', to: '15:00' },
    { id: 'st_t', name: x('Tarde|Late|Tarde|Laat|Aften|Popołudnie|Spät|Tarda|Après-midi|Pomeriggio'), code: x('T|L|T|L|A|P|S|T|A|P'), color: '#3b82f6', from: '15:00', to: '23:00' },
    { id: 'st_n', name: x('Noche|Night|Noite|Nacht|Nat|Noc|Nacht|Nit|Nuit|Notte'), code: 'N', color: '#7058d6', from: '23:00', to: '07:00' },
  ];
  const person = (id: string, pattern: (string | null)[], shift: number) => {
    const p = { memberId: id, start: addDays(from, -shift), pattern, days: {} };
    return { id, days: Array.from({ length: 35 }, (_, i) => shiftOn(p, addDays(from, i)) ?? '') };
  };

  const subject = (id: string, name: string, emoji: string, color: string, bring = '') => ({ id, name, emoji, color, bring });
  const subjects = [
    subject('sj_lang', x('Lengua|English|Português|Nederlands|Dansk|Polski|Deutsch|Català|Français|Italiano'), '📖', '#e5484d'),
    subject('sj_math', x('Mates|Maths|Matemática|Rekenen|Matematik|Matematyka|Mathe|Mates|Maths|Matematica'), '➗', '#3b82f6'),
    subject('sj_engl', x('Inglés|French|Inglês|Engels|Engelsk|Angielski|Englisch|Anglès|Anglais|Inglese'), '💬', '#a855f7'),
    subject('sj_scie', x('Ciencias|Science|Ciências|Natuur|Natur|Przyroda|Sachkunde|Ciències|Sciences|Scienze'), '🔬', '#30a46c'),
    subject('sj_gymm', x('Educación física|PE|Educação física|Gym|Idræt|WF|Sport|Educació física|Sport|Educazione fisica'), '🤸', '#f5a524', x('ropa de deporte|gym kit|roupa de ginástica|gymspullen|idrætstøj|strój na WF|Sportsachen|roba d\'esport|tenue de sport|tuta da ginnastica')),
    subject('sj_musi', x('Música|Music|Música|Muziek|Musik|Muzyka|Musik|Música|Musique|Musica'), '🎵', '#ec4899', x('flauta|recorder|flauta|blokfluit|blokfløjte|flet|Blockflöte|flauta|flûte à bec|flauto')),
    subject('sj_arts', x('Plástica|Art|Artes|Tekenen|Billedkunst|Plastyka|Kunst|Plàstica|Arts plastiques|Arte'), '🎨', '#14b8a6'),
    subject('sj_ball', x('Fútbol|Football|Futebol|Voetbal|Fodbold|Piłka nożna|Fußball|Futbol|Foot|Calcio'), '⚽', '#65a30d', x('botas|boots|chuteiras|voetbalschoenen|støvler|korki|Fußballschuhe|botes|crampons|scarpe da calcio')),
  ];
  const slots: [string, string][] = [['09:00', '10:00'], ['10:00', '11:00'], ['11:30', '12:30'], ['12:30', '13:30']];
  const day = (ids: string[], late?: string): SchoolLesson[] => [...ids.map((s, i) => ({ s: `sj_${s}`, from: slots[i][0], to: slots[i][1] })), ...(late ? [{ s: `sj_${late}`, from: '17:00', to: '18:00' }] : [])];

  return {
    today,
    wifi: Object.fromEntries(cards.filter((c) => c.kind === 'wifi').map((c) => [c.id, wifiAnswer(c.props, [{ ssid: String(c.props.ssid ?? ''), password: 'girasol-2026' }], { isPrivate: priv })])),
    bins: { when: bins.when, items: bins.items.map(({ id, name, color, icon }) => ({ id, name, color, icon })), dates: binDates(bins, today) },
    // (as on a real screen: nothing of these while it is private)
    ...(priv ? {} : { notes: {
      [DEMO_NOTE]: {
        text: x('Llegamos a las ocho. ¡Hay lasaña en el horno!|Home by eight. Lasagne is in the oven!|Chegamos às oito. Há lasanha no forno!|We zijn om acht uur thuis. Er staat lasagne in de oven!|Vi er hjemme klokken otte. Der er lasagne i ovnen!|Będziemy o ósmej. W piekarniku jest lazania!|Wir sind um acht da. Lasagne ist im Ofen!|Arribem a les vuit. Hi ha lasanya al forn!|On rentre à huit heures. Il y a des lasagnes au four !|Torniamo alle otto. Ci sono le lasagne in forno!'),
        w: 1000, h: 625, rev: 1,
        strokes: [
          { id: 'k_demo01', c: 1, w: 1, d: packPoints(heart(900, 540, 48)) },
          { id: 'k_demo02', c: 4, w: 1, d: packPoints(wave(40, 420, 585)) },
        ],
      },
    } }),
    draw: !priv && (cfg.canvas?.taps === true || cfg.screen.touch === true),
    ...(cfg.family?.enabled && !priv ? {
      shifts: {
        types, from,
        people: [person('m_mama', ['st_m', 'st_m', 'st_t', 'st_t', 'st_n', 'st_n', null, null], 1), person('m_papa', ['st_m', 'st_m', 'st_m', 'st_m', 'st_m', null, null], 0)],
      },
      timetable: {
        subjects,
        kids: [
          { id: 'm_lucia', days: { 1: day(['lang', 'math', 'engl', 'scie'], 'musi'), 2: day(['math', 'lang', 'gymm', 'arts']), 3: day(['engl', 'scie', 'math', 'lang'], 'ball'), 4: day(['lang', 'musi', 'math', 'engl']), 5: day(['math', 'gymm', 'lang', 'arts']) } },
          { id: 'm_mateo', days: { 1: day(['math', 'lang', 'arts', 'musi']), 2: day(['lang', 'engl', 'math', 'scie'], 'ball'), 3: day(['gymm', 'math', 'lang', 'arts']), 4: day(['math', 'scie', 'lang', 'musi'], 'ball'), 5: day(['lang', 'gymm', 'math', 'engl']) } },
        ],
        off: {},
        bringAt: '17:00',
      },
    } : {}),
  };
}
