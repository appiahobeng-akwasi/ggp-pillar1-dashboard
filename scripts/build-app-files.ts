// Writes what a browser needs to install the dashboard as an app (decision 169): the manifest,
// the offline page and the service worker from the i18n catalogues, and the home-screen icons
// from the programme's encircled leaf. Run after changing install.* or app.* strings or the logo.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { MANIFEST_PATH, manifestJson, OFFLINE_PATH, offlineHtml, SERVICE_WORKER_PATH, serviceWorkerJs } from '../src/lib/install/app-files';
import { ROOT } from './lib/db';
import { LOGO_MARK_WEBP } from '../src/lib/brand/logo-data';

for (const [path, content] of [
  [MANIFEST_PATH, manifestJson()],
  [OFFLINE_PATH, offlineHtml()],
  [SERVICE_WORKER_PATH, serviceWorkerJs()],
] as const) {
  writeFileSync(join(ROOT, path), content);
  console.log(`Wrote ${path}`);
}

// Reuse the supplied programme symbol without redrawing or recolouring it. The white backing
// keeps its dark green visible on dark tabs. The SVG contains the original raster artwork.
const mark = Buffer.from(LOGO_MARK_WEBP.split(',')[1]!, 'base64');
const png = await sharp(mark).png().toBuffer();
const favicon = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" width="160" height="160">
  <rect width="160" height="160" rx="24" fill="#ffffff"/>
  <image x="9" y="9" width="142" height="142" href="data:image/png;base64,${png.toString('base64')}"/>
</svg>
`);
writeFileSync(join(ROOT, 'public/favicon.svg'), favicon);

// PNG-backed ICO entries cover small and high-density browser tabs without a separate encoder.
const sizes = [16, 32, 48];
const images = await Promise.all(sizes.map((size) => sharp(favicon).resize(size, size).png().toBuffer()));
const directory = Buffer.alloc(6 + images.length * 16);
directory.writeUInt16LE(1, 2);
directory.writeUInt16LE(images.length, 4);
let offset = directory.length;
for (const [i, image] of images.entries()) {
  const entry = 6 + i * 16;
  directory[entry] = sizes[i]!;
  directory[entry + 1] = sizes[i]!;
  directory.writeUInt16LE(1, entry + 4);
  directory.writeUInt16LE(32, entry + 6);
  directory.writeUInt32LE(image.length, entry + 8);
  directory.writeUInt32LE(offset, entry + 12);
  offset += image.length;
}
writeFileSync(join(ROOT, 'public/favicon.ico'), Buffer.concat([directory, ...images]));

// Home-screen icons use the same symbol. The maskable mark stays within the middle 80% safe zone.
mkdirSync(join(ROOT, 'public/icons'), { recursive: true });
const icon = async (size: number, share: number, file: string) => {
  const inner = Math.round(size * share);
  const drawn = await sharp(favicon).resize(inner, inner).png().toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: '#ffffff' } })
    .composite([{ input: drawn, gravity: 'center' }])
    .png({ palette: true, colours: 64, compressionLevel: 9, effort: 10 })
    .toFile(join(ROOT, 'public', file));
  console.log(`Wrote public/${file}`);
};
await icon(192, 0.9, 'icons/icon-192.png');
await icon(512, 0.9, 'icons/icon-512.png');
await icon(512, 0.8, 'icons/icon-maskable-512.png');
await icon(180, 0.9, 'apple-touch-icon.png');
