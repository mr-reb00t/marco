// Types for qr.js.
export interface QrCode {
  size: number;
  /** modules[y][x]: true = dark */
  modules: boolean[][];
}
/** Encode `text` (UTF-8). Throws when it does not fit in version 20 (about 666 bytes). */
export function encodeQr(text: string): QrCode;
type SvgOpts = { dark?: string; light?: string; title?: string };
export function qrSvgOf(code: QrCode, opts?: SvgOpts): string;
export function qrSvg(text: string, opts?: SvgOpts): string;
export function packQr(code: QrCode): string;
export function unpackQr(text: unknown): QrCode | null;
