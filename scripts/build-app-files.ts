// Writes what a browser needs to install the dashboard as an app (decision 169): the manifest,
// the offline page and the service worker from the i18n catalogues, and the home-screen icons
// from the leaf (public/favicon.svg). Run after changing install.* or app.* strings or the leaf.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { MANIFEST_PATH, manifestJson, OFFLINE_PATH, offlineHtml, SERVICE_WORKER_PATH, serviceWorkerJs } from '../src/lib/install/app-files';
import { ROOT } from './lib/db';

for (const [path, content] of [
  [MANIFEST_PATH, manifestJson()],
  [OFFLINE_PATH, offlineHtml()],
  [SERVICE_WORKER_PATH, serviceWorkerJs()],
] as const) {
  writeFileSync(join(ROOT, path), content);
  console.log(`Wrote ${path}`);
}

// The leaf on white. "any" icons fill most of the square; the maskable one keeps the leaf inside
// the safe zone (the middle 80%), because phones crop it to a circle or a rounded square.
const leaf = readFileSync(join(ROOT, 'public/favicon.svg'));
mkdirSync(join(ROOT, 'public/icons'), { recursive: true });
const icon = async (size: number, leafShare: number, file: string) => {
  const inner = Math.round(size * leafShare);
  const drawn = await sharp(leaf, { density: 600 }).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: '#ffffff' } })
    .composite([{ input: drawn, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(join(ROOT, 'public/icons', file));
  console.log(`Wrote public/icons/${file}`);
};
await icon(192, 0.78, 'icon-192.png');
await icon(512, 0.78, 'icon-512.png');
await icon(512, 0.6, 'icon-maskable-512.png');

// The browser-tab and iPhone icons, from the same leaf (decision 183): the ICO holds 16, 32 and
// 48 px PNGs on a transparent background; the iPhone icon is the leaf on white.
const tab = await Promise.all([16, 32, 48].map((size) => sharp(leaf, { density: 600 }).resize(size, size).png().toBuffer()));
const header = Buffer.alloc(6 + 16 * tab.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(tab.length, 4);
let offset = header.length;
tab.forEach((png, i) => {
  const size = [16, 32, 48][i]!;
  const at = 6 + 16 * i;
  header.writeUInt8(size, at);
  header.writeUInt8(size, at + 1);
  header.writeUInt16LE(1, at + 4);
  header.writeUInt16LE(32, at + 6);
  header.writeUInt32LE(png.length, at + 8);
  header.writeUInt32LE(offset, at + 12);
  offset += png.length;
});
writeFileSync(join(ROOT, 'public/favicon.ico'), Buffer.concat([header, ...tab]));
console.log('Wrote public/favicon.ico');
const apple = await sharp(leaf, { density: 600 }).resize(140, 140).png().toBuffer();
await sharp({ create: { width: 180, height: 180, channels: 3, background: '#ffffff' } })
  .composite([{ input: apple, gravity: 'center' }])
  .flatten({ background: '#ffffff' })
  .png({ compressionLevel: 9 })
  .toFile(join(ROOT, 'public/apple-touch-icon.png'));
console.log('Wrote public/apple-touch-icon.png');
