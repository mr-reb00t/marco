import type { AmbientVideo, BackgroundConfig } from '../../web/shared/types';
export const AMBIENTS: BackgroundConfig['ambient'][];
export const AMBIENT_PRESETS: readonly string[];
export const AMBIENT_REPEAT: AmbientVideo['repeat'][];
export const AMBIENT_DIM_MAX: number;
export const AMBIENT_VIDEO_DEFAULTS: Readonly<AmbientVideo>;
export function sanitizeAmbientVideo(raw: unknown, opts?: { err?: (path: string, message: string) => void; path?: string; immichAvailable?: boolean }): AmbientVideo | undefined;
export function ambientVideoBlock(v?: AmbientVideo | null): { source: 'local' | 'immich'; files: string[]; immichAlbumIds: string[]; assetId?: string; order: 'name' } | null;
