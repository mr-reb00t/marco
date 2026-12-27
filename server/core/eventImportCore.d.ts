// Types for eventImportCore.js (the admin's provider form).
import type { AiConfig, AiProviderId } from '../../web/shared/types';

export const AI_PROVIDERS: Readonly<Record<AiProviderId, { name: string; api: string; url: string; own?: boolean; local?: boolean; key: 'yes' | 'maybe' | 'no'; model: string }>>;
export const AI_PROVIDER_IDS: readonly AiProviderId[];
export const AI_KEY_RE: RegExp;
export const IMPORT_LIMITS: Readonly<{ textChars: number; images: number; imageChars: number; events: number }>;
export function aiUrlError(provider: AiProviderId, url: string): string;
export function aiSettings(ai: AiConfig | null | undefined): { provider: AiProviderId; name: string; host: string; url: string; model: string; local: boolean; leaves: boolean; key: 'yes' | 'maybe' | 'no' } | null;
