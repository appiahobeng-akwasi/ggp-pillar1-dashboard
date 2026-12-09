// Reads one file out of a ZIP held in memory (Word and Excel files are ZIPs), with Node's own
// zlib and no library. For the Word preview (decision 214), which needs word/document.xml only.
// Server only. Nothing is unpacked beyond `maxBytes`, so a small file that unpacks to a huge one
// (a ZIP bomb) is refused rather than read.
import { inflateRawSync } from 'node:zlib';

type Entry = { name: string; method: number; packed: number; size: number; offset: number };

function centralDirectory(bytes: Uint8Array): Entry[] | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // End of central directory: signature 0x06054b50, within the last 64 KB + 22 bytes.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65_557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      end = i;
      break;
    }
  }
  if (end < 0) return null;
  const count = view.getUint16(end + 10, true);
  let at = view.getUint32(end + 16, true);
  const entries: Entry[] = [];
  const decoder = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50) return null;
    const nameLength = view.getUint16(at + 28, true);
    entries.push({
      name: decoder.decode(bytes.subarray(at + 46, at + 46 + nameLength)),
      method: view.getUint16(at + 10, true),
      packed: view.getUint32(at + 20, true),
      size: view.getUint32(at + 24, true),
      offset: view.getUint32(at + 42, true),
    });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return entries;
}

export type Unzipped = { ok: true; bytes: Uint8Array } | { ok: false; reason: 'missing' | 'too_large' | 'unreadable' };

/** The unpacked bytes of the file called `name`, refused if it is larger than `maxBytes` unpacked. */
export function unzipFile(zip: Uint8Array, name: string, maxBytes: number): Unzipped {
  const entry = centralDirectory(zip)?.find((e) => e.name === name);
  if (!entry) return { ok: false, reason: 'missing' };
  // The size the ZIP declares is only a claim: checked here to refuse early, enforced below.
  if (entry.size > maxBytes) return { ok: false, reason: 'too_large' };
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  if (entry.offset + 30 > zip.length || view.getUint32(entry.offset, true) !== 0x04034b50) return { ok: false, reason: 'unreadable' };
  const start = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const packed = zip.subarray(start, start + entry.packed);
  if (packed.length !== entry.packed) return { ok: false, reason: 'unreadable' };
  if (entry.method === 0) return packed.length > maxBytes ? { ok: false, reason: 'too_large' } : { ok: true, bytes: packed };
  if (entry.method !== 8) return { ok: false, reason: 'unreadable' };
  try {
    return { ok: true, bytes: inflateRawSync(packed, { maxOutputLength: maxBytes }) };
  } catch (error) {
    const tooLarge = error instanceof RangeError || (error as NodeJS.ErrnoException).code === 'ERR_BUFFER_TOO_LARGE';
    return { ok: false, reason: tooLarge ? 'too_large' : 'unreadable' };
  }
}
