// Types for noticesCore.js (the admin).
import type { NoticesConfig, NoticesSettings } from '../../web/shared/types';

export const NOTICES_DEFAULTS: NoticesSettings;
export const HA_NOTICE_MODES: readonly NoticesSettings['watch']['ha'][];
export const REMINDER_MINUTES: readonly number[];
export const MAX_REMINDER_MINUTES: number;
export const LEAVE_PER_DAY: readonly number[];
export const WATCH_SCREEN_MINUTES: readonly number[];
export const WATCH_CALENDAR_MINUTES: readonly number[];
export function noticesOf(cfg: { notices?: NoticesConfig } | null | undefined): NoticesSettings;
