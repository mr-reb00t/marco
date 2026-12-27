// Types for homeCore.js (imported by the admin).
import type { AdminPrefs, DisplayInfo, FirstStepId, HomeCard, HomeCardId, StoredConfig } from '../../web/shared/types';

type Err = (path: string, message: string) => void;

export declare const HOME_CARDS: readonly Readonly<Pick<HomeCard, 'id' | 'width' | 'hidden'>>[];
export declare const HOME_CARD_IDS: HomeCardId[];
export declare const HOME_WIDTHS: readonly ('half' | 'full')[];
export declare const MAX_HOME_SHORTCUTS: number;
export declare function defaultHomeCards(): HomeCard[];
export declare function homeCards(raw: unknown): HomeCard[];
export declare function isDefaultHome(cards: HomeCard[]): boolean;
export declare function sanitizeHome(raw: unknown, err?: Err, path?: string): { cards: HomeCard[] } | undefined;
export declare const FIRST_STEPS: readonly FirstStepId[];
export declare function sanitizeFirstSteps(raw: unknown, err?: Err, path?: string): AdminPrefs['firstSteps'];
export declare function sanitizeAdminPrefs(raw: unknown, err?: Err): AdminPrefs | undefined;
export declare function isVersion(v: unknown): v is string;
export declare function newsSeenAt(admin: AdminPrefs | undefined, version: string): AdminPrefs | undefined;
export declare function keepNewsSeen<T extends Partial<StoredConfig>>(next: T, cur: Partial<StoredConfig> | null): T;
export declare function touchFound(cfg: Pick<StoredConfig, 'screens' | 'carousels' | 'admin'>, displays: Pick<DisplayInfo, 'screenId' | 'touch'>[]): { id: string; name: string }[];
export type HomeRow = { kind: 'full'; card: HomeCard } | { kind: 'pair'; left: HomeCard[]; right: HomeCard[]; all: HomeCard[] };
export declare function homeRows(cards: HomeCard[], shown?: (id: HomeCardId) => boolean): HomeRow[];
