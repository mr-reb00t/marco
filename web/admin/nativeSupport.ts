// What a connected native app (the Tizen app, for example) cannot draw of a screen or a carousel: the layout or the
// Personalizado cards it left out of the `supports` list of its heartbeat (DisplayInfo.supports). The carousel editor,
// the Diseño page and the screen builder show it as a note. Web displays, and apps that sent no list, never count.
import type { DisplayClient, DisplayInfo } from '../shared/types';
import { rotatorNodes } from '../../server/core/canvasCore.js';

/** The parts of a screen this needs. */
export interface SupportScreen {
  id: string;
  layout: { preset: string };
  screen?: { style?: string | null };
  canvas?: { items?: { kind: string; hidden?: boolean; props?: Record<string, unknown> }[] } | null;
}
export interface SupportConfig {
  screens: SupportScreen[];
  carousels?: { items: { id: string; offScreenId?: string | null; steps: { screenId: string }[] }[] };
}
export type SupportTarget = { kind: 'screen' | 'carousel'; id: string };
/** One device and what it cannot draw, as `supports` entries ("agenda", "canvas:clock.flip"). */
export interface SupportGap {
  clientId: string;
  device: string;
  missing: string[];
}

/**
 * What a client must draw to show screen `s`, as `supports` entries: its layout id (a kids layout with the Classic
 * style is drawn as the big calendar) and, on a Personalizado screen, "canvas:" + the kind of every card that is not
 * hidden, with the cards, groups ("canvas:group") and small Rotativas inside a Rotativa.
 */
export function screenNeeds(s: SupportScreen): string[] {
  const preset = s.layout.preset.startsWith('kids') && s.screen?.style !== 'modern' ? 'bigCalendar' : s.layout.preset;
  const out = new Set([preset]);
  if (preset !== 'canvas') return [...out];
  for (const it of s.canvas?.items ?? []) {
    if (it.hidden) continue;
    out.add(`canvas:${it.kind}`);
    const cards = it.props?.cards;
    if (it.kind === 'rotator' && Array.isArray(cards)) for (const cd of rotatorNodes(cards)) out.add(`canvas:${cd.kind}`);
  }
  return [...out];
}

/** "Tizen · Marco TV 1.2.0" for a native app; '' for the web display or an app that said nothing about itself. */
export function clientLabel(c: DisplayClient | null | undefined): string {
  if (c?.kind !== 'native') return '';
  const platform = c.platform ? c.platform[0].toUpperCase() + c.platform.slice(1) : '';
  return [platform, [c.app, c.version].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
}

/** How a note names a device: its paired name with the app, else the app, else its id. */
export function deviceLabel(d: Pick<DisplayInfo, 'clientId' | 'client' | 'deviceName'>): string {
  const app = clientLabel(d.client);
  if (d.deviceName) return app ? `${d.deviceName} (${app})` : d.deviceName;
  return app || d.clientId;
}

/**
 * Connected native displays on `target` (a screen, also through a carousel that has it as a step or as its screen
 * outside the schedule; or a carousel, with all of its screens) that did not list everything those screens need.
 * Each display once, with what is missing in the order the screens need it.
 */
export function supportGaps(displays: readonly DisplayInfo[], cfg: SupportConfig, target: SupportTarget): SupportGap[] {
  const carousels = cfg.carousels?.items ?? [];
  const membersOf = (id: string): string[] => {
    const c = carousels.find((x) => x.id === id);
    if (!c) return [id];
    return [...c.steps.map((st) => st.screenId), ...(c.offScreenId ? [c.offScreenId] : [])];
  };
  const out: SupportGap[] = [];
  for (const d of displays) {
    if (!d.connected || d.client?.kind !== 'native' || !Array.isArray(d.supports)) continue;
    const members = membersOf(d.screenId);
    const ids = target.kind === 'carousel' ? (d.screenId === target.id ? members : []) : members.includes(target.id) ? [target.id] : [];
    if (!ids.length) continue;
    const has = new Set(d.supports);
    const missing = new Set<string>();
    for (const id of ids) {
      const s = cfg.screens.find((x) => x.id === id);
      if (s) for (const n of screenNeeds(s)) if (!has.has(n)) missing.add(n);
    }
    if (missing.size) out.push({ clientId: d.clientId, device: deviceLabel(d), missing: [...missing] });
  }
  return out;
}
