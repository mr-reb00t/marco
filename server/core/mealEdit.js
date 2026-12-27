// One meal of one day written into the meal plan (config.family.meals), the way the admin's Menús page does it: the first
// change to a week that shows the template starts from the template. Pure: changes the `meals` it is given.
import { dayOfWeek, isoWeekKey } from './familyCore.js';

const filled = (days) => Object.values(days).some((d) => Object.values(d ?? {}).some((x) => x));

export function writeMeal(meals, date, slot, text) {
  const key = isoWeekKey(date);
  const dow = String(dayOfWeek(date));
  const days = structuredClone(meals.weeks?.[key] ?? (meals.useTemplate ? meals.template ?? {} : {}));
  const day = { ...(days[dow] ?? {}) };
  if (text) day[slot] = text;
  else delete day[slot];
  if (Object.keys(day).length) days[dow] = day;
  else delete days[dow];
  meals.weeks ??= {};
  if (filled(days)) meals.weeks[key] = days;
  else delete meals.weeks[key];
}
