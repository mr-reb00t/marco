export type EinkDesign = 'today' | 'bigCalendar' | 'twoWeeks' | 'agenda' | 'people' | 'board' | 'simpleDay' | 'photoFrame';
export interface EinkOptions { design: EinkDesign; weather: boolean; birthday: boolean; todo: boolean; refreshMin: number }
export interface EinkParams { width: number; height: number; rotate: number; colors: string; format: string; dither: boolean; zoom: number }
export const EINK_REFRESH: number[];
export const EINK_DEFAULTS: Readonly<EinkOptions>;
export const EINK_DESIGNS: readonly { id: EinkDesign; parts: ('weather' | 'birthday' | 'todo')[] }[];
export function isEinkDesign(id: unknown): id is EinkDesign;
export const EINK_COLORS: string[];
export const EINK_FORMATS: string[];
export const EINK_ROTATIONS: number[];
export const EINK_SIZE: Readonly<{ min: number; max: number; pixels: number }>;
export const EINK_ZOOM: Readonly<{ min: number; max: number }>;
export const EINK_PANELS: { id: string; width: number; height: number; colors: string }[];
export function sanitizeEink(raw: unknown, err?: (path: string, message: string) => void, path?: string): Partial<EinkOptions> | undefined;
export function parseEinkQuery(q?: Record<string, unknown>, format?: string): { value: EinkParams; error?: undefined } | { error: string; value?: undefined };
export function einkQuery(p: Partial<EinkParams> & { width: number; height: number }): string;
