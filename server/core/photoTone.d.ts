// Types for photoTone.js (the light and colour of a photo: the display and the server).
export interface ToneStats {
  tone: number;
  toneTop: number;
  rgb: [number, number, number];
}
type Pixels = ArrayLike<number>;
export declare const TONE_W: number;
export declare const TONE_H: number;
export declare function regionTone(px: Pixels, w: number, h: number, ch: number, y0: number, y1: number): number;
export declare function dominantRgb(px: Pixels, ch: number): [number, number, number];
export declare function sampleStats(px: Pixels, w: number, h: number, ch: number): ToneStats;
export declare function validStats(v: unknown): ToneStats | null;
