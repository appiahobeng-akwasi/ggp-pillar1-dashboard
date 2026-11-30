// Writes the government's emblem (decision 182) from its source, the emblem as the charte
// graphique shows it (src/lib/brand/gov-emblem-source.png, cut to its circle): the colour and white
// WebP files the pages load, the white PNG emails link to, and src/lib/brand/emblem-data.ts, the white version carried inside the
// report file and the slides. The white version keeps the lines and drops the fill, as the charte's
// monochrome logo on a coloured background (p. 25). Run after replacing the source.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ROOT } from './lib/db';

const SOURCE = join(ROOT, 'src/lib/brand/gov-emblem-source.png');
/** The pages show it at 56 to 80 px: 128 px is sharp on most screens and about 6 KB. */
const SIZE = 128;
/** The slides are larger on a projector. */
const SLIDE_SIZE = 192;
/** Emails show it at 60 px; twice that is sharp on a phone. Email clients read PNG, not WebP. */
const EMAIL_SIZE = 120;

const colour = sharp(SOURCE).resize(SIZE, SIZE);
await colour.clone().webp({ quality: 82, effort: 6 }).toFile(join(ROOT, 'public/brand/gov-emblem.webp'));

// White: how dark each point is becomes how opaque it is, inside the circle only.
const { data, info } = await sharp(SOURCE).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const white = Buffer.alloc(info.width * info.height * 4);
for (let i = 0; i < info.width * info.height; i++) {
  const [r, g, b, a] = [data[i * 4]!, data[i * 4 + 1]!, data[i * 4 + 2]!, data[i * 4 + 3]!];
  const dark = 255 - Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  white.fill(255, i * 4, i * 4 + 3);
  white[i * 4 + 3] = Math.round((Math.min(255, dark * 1.6) * a) / 255);
}
const whiteImage = (size: number) => sharp(white, { raw: { width: info.width, height: info.height, channels: 4 } }).resize(size, size);
const whiteWebp = await whiteImage(SIZE).webp({ quality: 82, effort: 6 }).toBuffer();
const whitePng = await whiteImage(SLIDE_SIZE).png({ compressionLevel: 9 }).toBuffer();
writeFileSync(join(ROOT, 'public/brand/gov-emblem-white.webp'), whiteWebp);
await whiteImage(EMAIL_SIZE).png({ compressionLevel: 9, palette: true }).toFile(join(ROOT, 'public/brand/gov-emblem-white.png'));

writeFileSync(
  join(ROOT, 'src/lib/brand/emblem-data.ts'),
  `// The government's emblem in white, carried inside the report file and the slides, where the charte
// (p. 25) asks for the logo in white on a coloured background. Written by npm run build:gov-emblem
// from src/lib/brand/gov-emblem-source.png; do not edit by hand.
export const EMBLEM_WHITE_PNG = 'data:image/png;base64,${whitePng.toString('base64')}';
export const EMBLEM_WHITE_WEBP = 'data:image/webp;base64,${whiteWebp.toString('base64')}';
`,
);
console.log('Wrote public/brand/gov-emblem.webp, gov-emblem-white.webp, gov-emblem-white.png and src/lib/brand/emblem-data.ts');
