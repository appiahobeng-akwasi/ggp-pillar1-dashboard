// The picture for the tour's "Install it" step and the video's closing card: the guide's install
// page (its device cards and the app icon) on the green page, at the tour's picture size, with no
// heading, because the tour and the video put their own title above it. There is
// no dashboard screen to capture for this, because installing happens in the browser's own menus.
//   npx tsx docs/manuals/walkthrough/tools/install-picture.ts
//   GUIDE_LANG=fr npx tsx docs/manuals/walkthrough/tools/install-picture.ts
import { join } from 'node:path';
import { chromium } from 'playwright';
import { pages as pagesEn } from './content';
import { pages as pagesFr } from './content-fr';
import { CSS } from './layout';
import { HERE, LANG } from './lib';

const ROOT = join(HERE, '..', '..', '..', '..');
const page = (LANG === 'fr' ? pagesFr() : pagesEn()).find((p) => p.blocks.some((b) => b.startsWith('<div class="install">')));
if (!page) throw new Error('The guide has no install page.');
const blocks = page.blocks.filter((b) => b.startsWith('<div class="install">') || b.startsWith('<div class="appicon">'));

const html = `<!doctype html><html lang="${LANG}"><head><meta charset="utf-8"><style>${CSS}
body { width: 1280px; height: 800px; position: relative; overflow: hidden; }
.wrap { position: absolute; left: 50%; top: 50%; width: 174mm; transform: translate(-50%, -50%) scale(1.75); }
.wrap .appicon { margin-bottom: 0; }
</style></head><body><div class="wrap">${blocks.join('')}</div></body></html>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await tab.setContent(html, { waitUntil: 'load' });
const out = join(ROOT, 'public', 'tour', LANG, 'install.jpg');
await tab.screenshot({ path: out, type: 'jpeg', quality: 86 });
await browser.close();
console.log(`Wrote ${out}`);
