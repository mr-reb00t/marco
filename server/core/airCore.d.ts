// Types for airCore.js (the display).
import type { PollenKind } from '../../web/shared/types';

export const POLLEN_KINDS: readonly PollenKind[];
export const AIR_INDEXES: readonly ('auto' | 'eu' | 'us')[];
export function aqiStep(index: 'eu' | 'us', v: number): number;
