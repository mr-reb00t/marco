// "Primeros pasos" on Inicio: which steps there are, which are done and whether the list shows at all. Pure (type-only
// imports), for components/FirstSteps.tsx and the tests.
//
// A new install starts the list in the setup wizard (config.admin.firstSteps, server/setup.js). An install without that
// field (Marco Cloud, or one from before the list existed) gets it only while it has no calendar or no screen yet, so a
// household that already works never sees it.
import type { FirstStepId, StoredConfig } from '../shared/types';

export interface FirstStep {
  id: FirstStepId;
  done: boolean;
}

/** A public holiday feed (also the example one of a new config) is not the household's calendar. */
const hasCalendar = (c: StoredConfig) => c.calendar.sources.some((s) => s.kind !== 'holidays') || c.localEvents.items.length > 0;

/** The layout of a new screen (server/core/defaults.js defaultScreenProfile): any other one was picked by someone. */
const hasLayout = (c: StoredConfig) => c.screens.length > 1 || c.screens.some((s) => s.layout.preset !== 'bigCalendar' || s.screen.style !== 'modern');

/** Every step that applies and was not dismissed. `screen`: some display has connected or was paired. */
export function firstSteps(c: StoredConfig, f: { screen: boolean; family: boolean }): FirstStep[] {
  const mark = c.admin?.firstSteps;
  const real: Record<FirstStepId, boolean> = {
    calendar: hasCalendar(c),
    screen: f.screen,
    layout: hasLayout(c),
    family: (c.family?.members.length ?? 0) > 0,
  };
  return (Object.keys(real) as FirstStepId[])
    .filter((id) => (id !== 'family' || f.family) && !mark?.skip?.includes(id))
    .map((id) => ({ id, done: real[id] || !!mark?.done?.includes(id) }));
}

/** Whether the list shows. `started`: this browser has shown it before (installs without the config field). */
export function showFirstSteps(c: StoredConfig, steps: readonly FirstStep[], f: { screen: boolean; started: boolean }): boolean {
  if (!steps.some((s) => !s.done)) return false;
  return !!c.admin?.firstSteps || f.started || !hasCalendar(c) || !f.screen;
}

/** Dismiss steps in a config (the same on every device). */
export function skipSteps(d: StoredConfig, ids: readonly FirstStepId[]) {
  const mark = d.admin?.firstSteps;
  d.admin = { ...d.admin, firstSteps: { ...mark, skip: [...new Set([...(mark?.skip ?? []), ...ids])] } };
}
