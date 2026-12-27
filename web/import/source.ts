// What a person picks for "events from a document", made ready to send (web/import/Import.tsx): a photo becomes a JPEG
// small enough to read, a PDF gives its text or the pictures of its pages. All of it in this browser: a PDF never goes
// anywhere, only what was read from it.
import type { PdfImage } from '../../server/core/pdfText.js';

/** The longest side of a picture: the small print of an A4 page can still be read. */
const SIDE = 1800;
/** base64 characters the server takes for one picture (server/core/eventImportCore.js IMPORT_LIMITS). */
const MAX_CHARS = 1_500_000;
const TEXT_MAX = 40_000;

export type SourceError = 'not_document' | 'bad_picture' | 'pdf_locked' | 'pdf_broken' | 'pdf_large' | 'pdf_scan' | 'pdf_old_browser';
export class SourceProblem extends Error {
  constructor(public code: SourceError) {
    super(code);
  }
}

export interface Picked {
  id: number;
  name: string;
  kind: 'photo' | 'pdf' | 'text';
  text: string;
  /** base64 JPEG, without its data: prefix */
  images: string[];
  pages?: number;
  /** pages of a PDF that were left out: past the limit, or a scan this browser cannot open */
  skipped?: number;
}

const base64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
    r.onerror = () => reject(new SourceProblem('bad_picture'));
    r.readAsDataURL(blob);
  });

/** A drawable as a JPEG of at most SIDE pixels; smaller when it still weighs too much. */
async function shrink(src: CanvasImageSource, w: number, h: number): Promise<string> {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  if (!g || !w || !h) throw new SourceProblem('bad_picture');
  let side = SIDE;
  for (let quality = 0.82; ; ) {
    const k = Math.min(1, side / Math.max(w, h));
    c.width = Math.max(1, Math.round(w * k));
    c.height = Math.max(1, Math.round(h * k));
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', quality));
    if (!blob) throw new SourceProblem('bad_picture');
    const out = await base64(blob);
    if (out.length <= MAX_CHARS) {
      c.width = c.height = 0;
      return out;
    }
    if (quality > 0.6) quality -= 0.12;
    else side = Math.round(side * 0.8);
  }
}

async function photo(file: Blob): Promise<string> {
  // turned upright, and HEIC when the browser has no decoder of its own (its code only loads then)
  const { decodeImage } = await import('../admin/photoTools');
  const img = await decodeImage(file as File).catch(() => {
    throw new SourceProblem('bad_picture');
  });
  const [w, h] = 'naturalWidth' in img ? [img.naturalWidth, img.naturalHeight] : [img.width, img.height];
  try {
    return await shrink(img, w, h);
  } finally {
    if ('close' in img) img.close();
  }
}

/** Unpacks a stream of a PDF. Many have loose bytes after their end: what came out before the complaint is good. */
async function inflate(bytes: Uint8Array, max: number): Promise<Uint8Array> {
  const ds = new DecompressionStream('deflate');
  const w = ds.writable.getWriter();
  w.write(bytes as Uint8Array<ArrayBuffer>).catch(() => undefined);
  w.close().catch(() => undefined);
  const r = ds.readable.getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await r.read();
      if (done) break;
      parts.push(value);
      size += value.length;
      if (size > max) {
        r.cancel().catch(() => undefined);
        break;
      }
    }
  } catch {
    /* what was read stays */
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function pdfPicture(p: PdfImage): Promise<string> {
  if (p.kind === 'jpeg') return photo(new Blob([p.bytes as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }));
  const c = document.createElement('canvas');
  c.width = p.width;
  c.height = p.height;
  const g = c.getContext('2d');
  if (!g) throw new SourceProblem('bad_picture');
  const data = g.createImageData(p.width, p.height);
  for (let i = 0, k = 0; i < data.data.length; i += 4, k += p.channels) {
    data.data[i] = p.bytes[k];
    data.data[i + 1] = p.bytes[p.channels === 3 ? k + 1 : k];
    data.data[i + 2] = p.bytes[p.channels === 3 ? k + 2 : k];
    data.data[i + 3] = 255;
  }
  g.putImageData(data, 0, 0);
  return shrink(c, p.width, p.height);
}

async function pdf(file: File): Promise<Pick<Picked, 'text' | 'images' | 'pages' | 'skipped'>> {
  if (!('DecompressionStream' in window)) throw new SourceProblem('pdf_old_browser');
  const { readPdf, PdfError, PDF_MAX_BYTES } = await import('../../server/core/pdfText.js');
  if (file.size > PDF_MAX_BYTES) throw new SourceProblem('pdf_large');
  try {
    const r = await readPdf(new Uint8Array(await file.arrayBuffer()), { inflate });
    if (!r.text && !r.images.length) throw new SourceProblem('pdf_scan');
    const images: string[] = [];
    for (const i of r.images) images.push(await pdfPicture(i));
    return { text: r.text.slice(0, TEXT_MAX), images, pages: r.pages, skipped: r.pages - r.read + r.unread };
  } catch (e) {
    if (e instanceof SourceProblem) throw e;
    throw new SourceProblem(e instanceof PdfError && e.code === 'locked' ? 'pdf_locked' : 'pdf_broken');
  }
}

let seq = 0;
/** Reads a picked file. Throws SourceProblem. */
export async function readFile(file: File): Promise<Picked> {
  const base = { id: ++seq, name: file.name };
  const head = new TextDecoder('latin1').decode(await file.slice(0, 5).arrayBuffer());
  if (head === '%PDF-' || file.type === 'application/pdf') return { ...base, kind: 'pdf', ...(await pdf(file)) };
  if (file.type.startsWith('text/') || /\.(txt|md|eml)$/i.test(file.name)) return { ...base, kind: 'text', text: (await file.text()).slice(0, TEXT_MAX), images: [] };
  if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif|gif|bmp|avif)$/i.test(file.name)) return { ...base, kind: 'photo', text: '', images: [await photo(file)] };
  throw new SourceProblem('not_document');
}
