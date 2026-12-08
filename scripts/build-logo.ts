// Writes the programme's logo, Croissance Verte | RDC (decision 186), from its source
// (src/lib/brand/croissance-verte-source.jpg, as the Project Lead sent it): the light grey
// background becomes transparent, then it is saved as the WebP the pages load, the PNG emails link
// to (some email clients cannot show WebP) and src/lib/brand/logo-data.ts, the copies carried
// inside the report and review pack files, the slides and the user guides. The logo is never
// recoloured: on a green background it sits on a white card. Run after replacing the source.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib/db';

const SOURCE = join(ROOT, 'src/lib/brand/croissance-verte-source.jpg');
/** The source's background, a light grey. */
const BG = 247;

const { data, info } = await sharp(SOURCE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
const out = Buffer.alloc(info.width * info.height * 4);
for (let i = 0; i < info.width * info.height; i++) {
  const rgb = [data[i * 3]!, data[i * 3 + 1]!, data[i * 3 + 2]!];
  // How far a point is from the background decides how opaque it is; its colour is then what it
  // would have been on its own, so the edges stay clean on any background.
  // Faint specks left by the JPEG's compression (under 12 levels from the background) are dropped.
  const d = Math.max(...rgb.map((c) => Math.abs(c - BG)));
  const a = d < 12 ? 0 : Math.min(1, (d - 12) / 40);
  for (let k = 0; k < 3; k++) out[i * 4 + k] = a === 0 ? 255 : Math.max(0, Math.min(255, Math.round((rgb[k]! - BG * (1 - a)) / a)));
  out[i * 4 + 3] = Math.round(a * 255);
}
// Sixteen colours are enough for a logo of flat greens and a flag, and keep it under 5 KB, so it
// costs a page on a slow line little (the Executive page has a 150 KB budget).
const quantised = await sharp(out, { raw: { width: info.width, height: info.height, channels: 4 } }).png({ palette: true, colours: 16, compressionLevel: 9, effort: 10 }).toBuffer();
const logo = () => sharp(quantised);
const webp = await logo().webp({ lossless: true, effort: 6 }).toBuffer();
const png = quantised;
// The round mark alone (the leaves, the ring and the flag), for small places such as a running header
// and the menu when it is narrowed to icons. The menu loads it as a file: inside the page it would
// cost every page its weight, on every width (decision 41).
const mark = await logo().extract({ left: 0, top: 0, width: info.height, height: info.height }).webp({ lossless: true, effort: 6 }).toBuffer();
writeFileSync(join(ROOT, 'public/brand/croissance-verte.webp'), webp);
writeFileSync(join(ROOT, 'public/brand/croissance-verte.png'), png);
// The mark as a file too: the menu shows it at tablet width, and a file is fetched only there,
// where a copy inside the page would be sent to every phone and laptop as well.
writeFileSync(join(ROOT, 'public/brand/croissance-verte-mark.webp'), mark);
writeFileSync(
  join(ROOT, 'src/lib/brand/logo-data.ts'),
  `// The programme's logo carried inside files (report, review pack, slides, user guides). Written by
// npm run build:logo from src/lib/brand/croissance-verte-source.jpg; do not edit by hand.
export const LOGO_SIZE = { width: ${info.width}, height: ${info.height} } as const;
export const LOGO_WEBP = 'data:image/webp;base64,${webp.toString('base64')}';
export const LOGO_PNG = 'data:image/png;base64,${png.toString('base64')}';
export const LOGO_MARK_WEBP = 'data:image/webp;base64,${mark.toString('base64')}';
`,
);
console.log(`Wrote public/brand/croissance-verte.webp (${webp.length} bytes), croissance-verte.png (${png.length} bytes), croissance-verte-mark.webp (${mark.length} bytes) and src/lib/brand/logo-data.ts`);
