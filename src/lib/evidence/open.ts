// Sends a stored file to someone the database has already said may open it (decision 214).
//
// Two ways only. **Download** is a link to the file store that works for 60 seconds and always
// saves the file (CLAUDE.md: restricted data by short-lived signed URLs). **In the page** is for a
// photo or a PDF: the file passes through the app, which checks who may open it on every request
// (decision 82), so the page never loads anything from the file store's own address.
//
// An uploaded file is not trusted. It is shown in the page only when its own first bytes say it
// is the photo or PDF its name claims, under that exact type with sniffing off, so a browser can
// never read it as a page or run anything from it as this site.
import { storage } from '../platform/s3-storage';
import { FRAME_SAME_SITE } from '../security/headers';
import { documentPreview, fileExtension, fileKind, sheetPreview, type DocumentPreview, type SheetPreview } from './preview';
import { MAX_EVIDENCE_BYTES, sniff } from './sniff';

/** Enough of a file to tell a PDF, a JPEG and a PNG apart. */
const SIGNATURE_BYTES = 16;

function safeFileName(label: string, path: string): string {
  const extension = fileExtension(path);
  const name = extension && !label.toLowerCase().endsWith(`.${extension}`) ? `${label}.${extension}` : label;
  return name.replace(/[^\w.\- ]+/g, '_');
}

/** A redirect to a link that saves the file and works for 60 seconds. */
export async function downloadResponse(path: string, label: string): Promise<Response> {
  return new Response(null, { status: 302, headers: { location: await storage.signedDownloadUrl(path, safeFileName(label, path)), 'cache-control': 'no-store' } });
}

/** The headers for a photo or PDF shown in the page. Kept apart from the storage call so they can be tested. */
export function inlineHeaders(kind: 'image' | 'pdf', mime: string, fileName: string, size: number): Record<string, string> {
  return {
    'content-type': mime,
    'content-length': String(size),
    'content-disposition': `inline; filename="${fileName}"`,
    'cache-control': 'private, no-store',
    'x-content-type-options': 'nosniff',
    // A PDF is shown in a frame of this site and nowhere else. A photo is never framed, and if it
    // is opened on its own it may load and run nothing.
    ...(kind === 'pdf'
      ? { 'x-frame-options': FRAME_SAME_SITE, 'content-security-policy': "frame-ancestors 'self'" }
      : { 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" }),
  };
}

/**
 * The file itself, to show in the page: a photo or a PDF only, and only when its bytes are what
 * its name says. Null for anything else (a Word or Excel file, a file that is too large or not
 * what it claims): the caller then offers the download.
 */
export async function inlineResponse(path: string, label: string): Promise<Response | null> {
  const kind = fileKind(path);
  if (kind !== 'image' && kind !== 'pdf') return null;
  const { size, bytes } = await storage.start(path, SIGNATURE_BYTES);
  if (size === 0 || size > MAX_EVIDENCE_BYTES) return null;
  const sniffed = sniff(bytes);
  if (!sniffed.ok || fileKind(`x.${sniffed.kind.ext}`) !== kind) return null;
  return new Response(await storage.stream(path), { status: 200, headers: inlineHeaders(kind, sniffed.kind.mime, safeFileName(label, path), size) });
}

/** What `?inline=1` or a plain request for a file gets: the file in the page when that is possible and asked for, else the download. */
export async function fileResponse(path: string, label: string, inline: boolean): Promise<Response> {
  return (inline ? await inlineResponse(path, label) : null) ?? (await downloadResponse(path, label));
}

// --- What the page shows ------------------------------------------------------------------------

export type Preview =
  | { kind: 'image' | 'pdf' }
  | { kind: 'sheet'; sheet: SheetPreview }
  | { kind: 'document'; document: DocumentPreview }
  /** Nothing to show: a type with no preview, a file that could not be read, or one that is no longer stored. */
  | { kind: 'none'; reason: 'type' | 'unreadable' | 'missing' };

/**
 * What to show for a stored file. Call it only with a path the database returned for this reader
 * (`reviewFile`, `evidenceFile` in ./access): this function does not check who is asking. A photo
 * or a PDF costs nothing here, since the browser asks for it afterwards; a workbook or a Word
 * document is read now, so call this only when the reader asked for the preview. It never throws
 * for what is inside a file: a file that cannot be read has no preview.
 */
export async function loadPreview(path: string, sheet = 0): Promise<Preview> {
  const kind = fileKind(path);
  if (kind === null) return { kind: 'none', reason: 'type' };
  if (kind === 'image' || kind === 'pdf') return { kind };
  let bytes: Uint8Array;
  try {
    bytes = await storage.read(path, MAX_EVIDENCE_BYTES);
  } catch (error) {
    if (error instanceof RangeError) return { kind: 'none', reason: 'unreadable' };
    const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (status === 404) return { kind: 'none', reason: 'missing' };
    throw error;
  }
  // A reader that fails on a file it should have read is our fault, not the reviewer's: the page
  // still loads, says the file has no preview and offers the download, and the failure is logged.
  try {
    if (kind === 'sheet') {
      const read = sheetPreview(bytes, sheet);
      return read.ok ? { kind, sheet: read.value } : { kind: 'none', reason: 'unreadable' };
    }
    const read = documentPreview(bytes);
    return read.ok ? { kind, document: read.value } : { kind: 'none', reason: 'unreadable' };
  } catch (error) {
    const err = error instanceof Error ? error : new Error(String(error));
    // The file's address in the store and the kind of failure: nothing from inside the file.
    console.error(JSON.stringify({ level: 'error', source: 'preview', at: new Date().toISOString(), path, name: err.name, message: err.message.slice(0, 200) }));
    return { kind: 'none', reason: 'unreadable' };
  }
}
