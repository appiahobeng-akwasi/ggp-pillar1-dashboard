// Helpers for capture.ts: open the app as one of the example accounts and take a screenshot
// with numbered callouts drawn on it.
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE = process.env.GUIDE_BASE_URL ?? 'http://localhost:4391';
export const HERE = dirname(fileURLToPath(import.meta.url));
/** The language of the guide being made: GUIDE_LANG=fr makes the French edition, in shots-fr. */
export const LANG: 'en' | 'fr' = process.env.GUIDE_LANG === 'fr' ? 'fr' : 'en';
export const SHOTS = join(HERE, '..', LANG === 'fr' ? 'shots-fr' : 'shots');

// The dashboard's own words, to find a button or field by its name in the guide's language.
type Catalogue = { [key: string]: string | Catalogue };
const flatten = (o: Catalogue, prefix = ''): [string, string][] =>
  Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[`${prefix}${k}`, v] as [string, string]] : flatten(v, `${prefix}${k}.`)));
const I18N = join(HERE, '..', '..', '..', '..', 'src', 'i18n');
const EN = flatten(JSON.parse(readFileSync(join(I18N, 'en.json'), 'utf8')) as Catalogue);
const FR = new Map(flatten(JSON.parse(readFileSync(join(I18N, 'fr.json'), 'utf8')) as Catalogue));

/**
 * A label on the screen, in the guide's language. Give the English words the dashboard shows;
 * in the French edition this finds them in the English catalogue and returns the French text of
 * the same key. Words that are only the start of a longer message return the whole French message.
 * It stops when the words are not in the catalogue, or mean different things in French.
 */
export function L(english: string, vars: Record<string, string> = {}): string {
  if (LANG === 'en') return english;
  const fill = (text: string) => text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
  const exact = EN.filter(([, v]) => fill(v) === english);
  const found = exact.length > 0 ? exact : EN.filter(([, v]) => fill(v).startsWith(english));
  const french = [...new Set(found.map(([k]) => fill(FR.get(k) ?? '')))].filter(Boolean);
  if (french.length === 1) return french[0]!;
  throw new Error(`L("${english}"): ${french.length === 0 ? 'not in the catalogue' : `means ${french.map((f) => `"${f}"`).join(' or ')} in French; use K()`}`);
}

/** A label by its catalogue key, in the guide's language. */
export function K(key: string, vars: Record<string, string> = {}): string {
  const text = (LANG === 'fr' ? FR.get(key) : EN.find(([k]) => k === key)?.[1]) ?? '';
  if (!text) throw new Error(`K("${key}"): no such key`);
  return text.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** The first sentence of a check's message, in the guide's language (rules/dq_rules.v1.json). */
export function R(ruleId: string): string {
  const rules = JSON.parse(readFileSync(join(HERE, '..', '..', '..', '..', 'rules', 'dq_rules.v1.json'), 'utf8')) as { rules: { id: string; message_en: string; message_fr: string }[] };
  const rule = rules.rules.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`R("${ruleId}"): no such check`);
  const message = LANG === 'fr' ? rule.message_fr : rule.message_en;
  // The longest stretch between placeholders, up to its first full stop: the words always shown.
  const parts = message.split(/\{\w+\}/).map((part) => part.split('.')[0]!.replace(/^[\s:]+/, '').trim());
  return parts.sort((a, b) => b.length - a.length)[0]!;
}

/** Words the guide types into the dashboard (an update, a note): English or French. */
export const X = (text: { en: string; fr: string }): string => text[LANG];

/** The example people the guide's screens show, named in the guide's language (tools/setup.sh). */
export const PEOPLE = {
  focal: X({ en: 'Demo Focal Point', fr: 'Point focal BCC (démo)' }),
};

/** A whole-text match for a label, for locators that need one. */
export const exactly = (label: string): RegExp => new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`);
mkdirSync(SHOTS, { recursive: true });

export type Who = 'admin' | 'secretariat' | 'lead' | 'contributor' | 'merl' | 'viewer' | 'counterpart' | 'anon';
/** Where the number sits on the box: a corner, or the middle of a side. */
export type Corner = 'tl' | 'tr' | 'bl' | 'br' | 'l' | 'r' | 't' | 'b';
/** `to` stretches the box to take in a second element (the first and last of a row, say). */
export type Mark = { n: number; on: Locator | string; to?: Locator | string; at?: Corner; pad?: number; box?: boolean };

let browser: Browser | undefined;
export async function open(who: Who, options: { width?: number; height?: number; lang?: 'en' | 'fr'; aal?: string; phone?: boolean; script?: boolean; fullScreen?: boolean } = {}): Promise<{ page: Page; ctx: BrowserContext }> {
  browser ??= await chromium.launch();
  const ctx = await browser.newContext({
    viewport: { width: options.width ?? 1280, height: options.height ?? 800 },
    deviceScaleFactor: 2,
    bypassCSP: true,
    locale: (options.lang ?? LANG) === 'fr' ? 'fr-CD' : 'en-GB',
    colorScheme: 'light',
    timezoneId: 'Africa/Kinshasa',
    reducedMotion: 'reduce',
    ...(options.phone ? { isMobile: true, hasTouch: true } : {}),
    javaScriptEnabled: options.script ?? true,
  });
  const cookies: { name: string; value: string; url: string }[] = [{ name: 'lang', value: options.lang ?? LANG, url: BASE }];
  if (who !== 'anon') cookies.push({ name: 'guide_as', value: `${who}@example.org`, url: BASE });
  if (options.aal) cookies.push({ name: 'guide_aal', value: options.aal, url: BASE });
  // The screens show the left menu, as after someone has opened it; sign-in itself opens full screen (decision 161).
  if (!options.fullScreen) cookies.push({ name: 'sidebar_hidden', value: '0', url: BASE });
  await ctx.addCookies(cookies);
  // tsx names the functions it compiles; the page needs the helper those names call.
  await ctx.addInitScript('window.__name = (f) => f');
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  return { page, ctx };
}

export async function close(): Promise<void> {
  await browser?.close();
  browser = undefined;
}

export async function go(page: Page, path: string): Promise<void> {
  await page.goto(BASE + path, { waitUntil: 'networkidle' });
}

const manifest: Record<string, { width: number; height: number; marks: number[] }> = {};

/**
 * Screenshot of the viewport (or of `clip`), with a numbered box around each mark. The marks
 * are drawn in the page just for the picture and removed again.
 */
export async function shot(page: Page, name: string, marks: Mark[] = [], options: { clip?: Locator | string; clipPad?: number; rect?: { x: number; y: number; width: number; height: number } } = {}): Promise<void> {
  const boxes: { n: number; x: number; y: number; w: number; h: number; at: Corner; box: boolean }[] = [];
  for (const mark of marks) {
    const locator = typeof mark.on === 'string' ? page.locator(mark.on).first() : mark.on.first();
    let b = await locator.boundingBox();
    if (!b) throw new Error(`${name}: mark ${mark.n} is not on the page`);
    if (mark.to) {
      const e = await (typeof mark.to === 'string' ? page.locator(mark.to).first() : mark.to.first()).boundingBox();
      if (!e) throw new Error(`${name}: the end of mark ${mark.n} is not on the page`);
      const x = Math.min(b.x, e.x);
      const y = Math.min(b.y, e.y);
      b = { x, y, width: Math.max(b.x + b.width, e.x + e.width) - x, height: Math.max(b.y + b.height, e.y + e.height) - y };
    }
    const pad = mark.pad ?? 4;
    boxes.push({ n: mark.n, x: b.x - pad, y: b.y - pad, w: b.width + pad * 2, h: b.height + pad * 2, at: mark.at ?? 'tl', box: mark.box ?? true });
  }
  await page.evaluate((list) => {
    const dialogs = [...document.querySelectorAll('dialog[open]')];
    const host = dialogs.length ? dialogs[dialogs.length - 1]! : document.body;
    const layer = document.createElement('div');
    layer.id = 'guide-marks';
    const set = (el: HTMLElement, styles: Record<string, string>) => Object.entries(styles).forEach(([k, v]) => el.style.setProperty(k, v));
    set(layer, { position: 'fixed', inset: '0', 'pointer-events': 'none', 'z-index': '2147483647' });
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    for (const m of list) {
      if (m.box) {
        const box = document.createElement('div');
        set(box, {
          position: 'fixed', left: `${m.x}px`, top: `${m.y}px`, width: `${m.w}px`, height: `${m.h}px`, 'box-sizing': 'border-box',
          border: '2.5px solid #f2600c', 'border-radius': '9px', 'box-shadow': '0 0 0 1.5px rgba(255,255,255,.95), 0 2px 10px rgba(242,96,12,.28)',
        });
        layer.appendChild(box);
      }
      const size = 26;
      const cx = m.at.includes('l') ? m.x : m.at.includes('r') ? m.x + m.w : m.x + m.w / 2;
      const cy = m.at === 'l' || m.at === 'r' ? m.y + m.h / 2 : m.at.startsWith('t') ? m.y : m.y + m.h;
      const badge = document.createElement('div');
      badge.textContent = String(m.n);
      set(badge, {
        position: 'fixed', left: `${Math.min(Math.max(cx - size / 2, 3), vw - size - 3)}px`, top: `${Math.min(Math.max(cy - size / 2, 3), vh - size - 3)}px`,
        width: `${size}px`, height: `${size}px`, 'border-radius': '50%', background: '#f2600c', color: '#fff', border: '2px solid #fff', 'box-sizing': 'border-box',
        font: '700 13px/22px Arial, Helvetica, sans-serif', 'text-align': 'center', 'box-shadow': '0 1px 5px rgba(0,0,0,.35)',
      });
      layer.appendChild(badge);
    }
    host.appendChild(layer);
  }, boxes);
  let clip: { x: number; y: number; width: number; height: number } | undefined = options.rect;
  if (options.clip) {
    const c = await (typeof options.clip === 'string' ? page.locator(options.clip).first() : options.clip.first()).boundingBox();
    if (!c) throw new Error(`${name}: clip is not on the page`);
    const pad = options.clipPad ?? 16;
    const view = page.viewportSize()!;
    const x = Math.max(0, c.x - pad);
    const y = Math.max(0, c.y - pad);
    clip = { x, y, width: Math.min(view.width - x, c.width + pad * 2), height: Math.min(view.height - y, c.height + pad * 2) };
  }
  await page.screenshot({ path: join(SHOTS, `${name}.png`), animations: 'disabled', ...(clip ? { clip } : {}) });
  await page.evaluate(() => document.getElementById('guide-marks')?.remove());
  const size = clip ?? page.viewportSize()!;
  manifest[name] = { width: Math.round(size.width), height: Math.round(size.height), marks: marks.map((m) => m.n) };
  console.log(`  shot ${name}`);
}

export function saveManifest(): void {
  // A run of one stage keeps what the other stages recorded.
  const file = join(SHOTS, 'manifest.json');
  const before = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as typeof manifest) : {};
  const all = { ...before, ...manifest };
  writeFileSync(file, `${JSON.stringify(Object.fromEntries(Object.entries(all).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
}

/** Scrolls so the element sits `offset` pixels below the top of the window. */
export async function scrollTo(page: Page, target: Locator | string, offset = 90): Promise<void> {
  const locator = typeof target === 'string' ? page.locator(target).first() : target.first();
  await locator.evaluate((el, off) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - off), offset);
  await page.waitForTimeout(150);
}

/** What is on the page, for working out a new step: the address and the test ids in view. */
export async function dump(page: Page, label: string): Promise<void> {
  const ids = await page.evaluate(() => [...new Set([...document.querySelectorAll('[data-testid]')].filter((e) => (e as HTMLElement).offsetWidth > 0).map((e) => e.getAttribute('data-testid')))].join(' '));
  console.log(`  [${label}] ${page.url().replace(BASE, '')} :: ${ids}`);
}

/**
 * Chooses who approves an update (decision 168): the first person on the "Send to" list, which
 * in the guide database is the demo reform lead. Does nothing where the form has no list.
 */
export async function pickApprover(scope: Page | Locator): Promise<void> {
  const list = scope.getByLabel(K('approver.label'), { exact: true });
  if ((await list.count()) === 0) return;
  // The demo reform lead approves in the guide (stages/approve.ts), so send to them when listed.
  const lead = list.locator('option', { hasText: /Demo Reform Lead|Responsable de réforme \(démo\)/ });
  const pick = (await lead.count()) > 0 ? lead.first() : list.locator('option:not([value=""])').first();
  const value = await pick.getAttribute('value');
  if (value) await list.selectOption(value);
}
