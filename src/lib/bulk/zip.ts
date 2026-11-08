import { inflateRawSync } from 'node:zlib';

const MAX_UNPACKED_BYTES = 50 * 1024 * 1024;
const MAX_ZIP_ENTRIES = 1000;

function supportedExtraFields(view: DataView, start: number, end: number): boolean {
  while (start < end) {
    if (start + 4 > end || view.getUint16(start, true) === 1) return false; // ZIP64
    start += 4 + view.getUint16(start + 2, true);
  }
  return start === end;
}

/** Validate the byte ranges and actual expansion SheetJS will see before handing it the ZIP. */
export function workbookZip(bytes: Uint8Array): { hasMacros: boolean } | null {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.length < 22 || view.getUint32(0, true) !== 0x04034b50) return null;
  // SheetJS uses the last end-of-directory signature. Require that record to describe this ZIP.
  const end = data.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (end < 0 || end + 22 > data.length || end + 22 + view.getUint16(end + 20, true) !== data.length) return null;
  const count = view.getUint16(end + 10, true);
  const directory = view.getUint32(end + 16, true);
  if (view.getUint32(end + 4, true) !== 0 || count !== view.getUint16(end + 8, true)
      || count > MAX_ZIP_ENTRIES || directory + view.getUint32(end + 12, true) !== end) return null;

  const names = new Set<string>();
  let remaining = MAX_UNPACKED_BYTES;
  let central = directory;
  for (let index = 0; index < count; index++) {
    if (central + 46 > end || view.getUint32(central, true) !== 0x02014b50) return null;
    const flags = view.getUint16(central + 8, true);
    const method = view.getUint16(central + 10, true);
    const compressed = view.getUint32(central + 20, true);
    const size = view.getUint32(central + 24, true);
    const nameStart = central + 46;
    const nameEnd = nameStart + view.getUint16(central + 28, true);
    const extraEnd = nameEnd + view.getUint16(central + 30, true);
    const next = extraEnd + view.getUint16(central + 32, true);
    const local = view.getUint32(central + 42, true);
    if (next > end || !supportedExtraFields(view, nameEnd, extraEnd) || view.getUint16(central + 34, true) !== 0
        || size > remaining || (flags & ~0x080e) !== 0 || (method !== 0 && method !== 8)) return null;
    if (local + 30 > directory || view.getUint32(local, true) !== 0x04034b50
        || view.getUint16(local + 6, true) !== flags || view.getUint16(local + 8, true) !== method) return null;
    const localCompressed = view.getUint32(local + 18, true);
    const localSize = view.getUint32(local + 22, true);
    const descriptor = (flags & 8) !== 0;
    if ((localCompressed !== compressed && !(descriptor && localCompressed === 0))
        || (localSize !== size && !(descriptor && localSize === 0))) return null;
    const localNameEnd = local + 30 + view.getUint16(local + 26, true);
    const start = localNameEnd + view.getUint16(local + 28, true);
    if (start + compressed > directory || !supportedExtraFields(view, localNameEnd, start)) return null;
    const name = data.subarray(nameStart, nameEnd);
    if (!name.equals(data.subarray(local + 30, localNameEnd))) return null;
    const normalizedName = name.toString('utf8').toLowerCase().replaceAll('\\', '/').replace(/^\/+/, '');
    if (['meta-inf/manifest.xml', 'objectdata.xml', 'index/document.iwa'].includes(normalizedName)) return null;
    names.add(normalizedName);

    if (method === 0) {
      // SheetJS uses the local size to read stored entries.
      if (compressed !== size || localCompressed !== compressed) return null;
    } else {
      const inflated = inflateRawSync(data.subarray(start, start + compressed), { maxOutputLength: Math.max(1, size) });
      if (inflated.length !== size) return null;
    }
    remaining -= size;
    central = next;
  }
  if (central !== end || !names.has('[content_types].xml') || !names.has('xl/workbook.xml')) return null;
  return { hasMacros: [...names].some((name) => /vbaProject\.bin$/i.test(name)) };
}
