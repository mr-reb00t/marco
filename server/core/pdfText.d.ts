// Types for pdfText.js (web/import reads a PDF in the browser with it).
export const PDF_MAX_BYTES: number;
export const PDF_MAX_PAGES: number;
export class PdfError extends Error {
  code: 'not_pdf' | 'locked' | 'broken';
}
export type PdfImage = { kind: 'jpeg'; bytes: Uint8Array } | { kind: 'raw'; width: number; height: number; channels: 1 | 3; bytes: Uint8Array };
export function readPdf(bytes: Uint8Array, o: { inflate: (bytes: Uint8Array, max: number) => Promise<Uint8Array>; maxPages?: number }): Promise<{
  pages: number;
  read: number;
  text: string;
  images: PdfImage[];
  unread: number;
}>;
