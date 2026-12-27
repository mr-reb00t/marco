// The household cards of Personalizado: Luna, Wifi de invitados, Basura, Nota, Turnos and Horario del cole.
import type { CanvasAdapter } from './types';
import { binsCard } from './bins';
import { moonCard } from './moon';
import { noteCard } from './note';
import { shiftsCard } from './shifts';
import { timetableCard } from './timetable';
import { wifiCard } from './wifi';

export const HOUSE_ADAPTERS: Record<string, () => CanvasAdapter> = {
  moon: moonCard,
  wifi: wifiCard,
  bins: binsCard,
  note: noteCard,
  'family.shifts': shiftsCard,
  'family.timetable': timetableCard,
};
