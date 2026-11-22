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
