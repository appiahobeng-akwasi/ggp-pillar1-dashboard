// Builds what the getting-started tour (/start, decision 174) shows, from the guide's screenshots:
//   - public/tour/<lang>/<shot>.jpg, the pictures of each step, small enough for a slow line;
//   - public/tour/tour-<lang>.mp4, a narrated video of the same steps, with
//     public/tour/tour-<lang>.vtt (captions) and public/tour/<lang>/poster.jpg.
// The words are the tour's own (tour.* in src/i18n), so the page, the video and the captions say
// the same thing. The voice is the Mac's built-in speech (Daniel in English, Thomas in French):
// a machine voice, good enough for a first look; a recorded voice can replace the audio later.
//   npx tsx docs/manuals/walkthrough/tools/tour.ts          English
//   GUIDE_LANG=fr npx tsx docs/manuals/walkthrough/tools/tour.ts   French
// Needs ffmpeg and the Mac `say` command, and the screenshots in shots/ (or shots-fr/).
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { tourSteps } from '../../../../src/lib/tour';
import { HERE, LANG, SHOTS } from './lib';

const ROOT = join(HERE, '..', '..', '..', '..');
const OUT = join(ROOT, 'public', 'tour');
const PICS = join(OUT, LANG);
const WORK = join(ROOT, 'node_modules', '.cache', `tour-${LANG}`);
const VOICE = LANG === 'fr' ? 'Thomas' : 'Daniel';
const W = 1280;
const H = 720;

type Catalogue = { [key: string]: string | Catalogue };
const cat = JSON.parse(readFileSync(join(ROOT, 'src', 'i18n', `${LANG}.json`), 'utf8')) as Catalogue;
const text = (key: string): string => key.split('.').reduce<string | Catalogue>((o, k) => (o as Catalogue)[k]!, cat) as string;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const run = (cmd: string, args: string[]) => execFileSync(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] }).toString();

rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });
mkdirSync(PICS, { recursive: true });

// Every step a person could meet: an administrator's tour has them all.
const steps = tourSteps('programme_admin');
const appName = text('app.name');
const pill = text('app.short_name');

/** One 1280 x 720 frame in the user guides' look: running header, step title, the screen. */
// No step count: the page's tour follows the person's role and may have fewer steps than the video.
function frame(title: string, shot: string | null): string {
  // The picture goes in as data: a page made in memory may not read files from disk.
  const img = shot
    ? `<div class="shot"><img src="data:image/jpeg;base64,${readFileSync(join(SHOTS, `${shot}.jpg`)).toString('base64')}"></div>`
    : `<p class="lead">${esc(text('tour.title'))}</p>`;
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    *{box-sizing:border-box;margin:0}
    body{width:${W}px;height:${H}px;background:#174899;color:#eef3fb;font-family:Arial,Helvetica,sans-serif;padding:26px 44px;display:flex;flex-direction:column}
    .run{display:flex;align-items:center;gap:10px;padding-bottom:8px;border-bottom:1px solid #7d9fd6;font-size:15px;color:#c5d5ef}
    .dot{width:12px;height:12px;border-radius:50%;background:#e6edf8}.step{margin-left:auto}
    .pill{background:#e6edf8;color:#0f2d63;font-weight:bold;border-radius:999px;padding:3px 12px}
    h1{font-weight:normal;color:#fff;font-size:${shot ? 34 : 52}px;line-height:1.15;margin:${shot ? '16px 0 14px' : '150px 0 18px'}}
    .lead{font-size:20px;letter-spacing:.12em;text-transform:uppercase;color:#c5d5ef}
    .shot{flex:1;min-height:0;display:flex;justify-content:center;align-items:flex-start}
    .shot img{max-width:100%;max-height:100%;border-radius:10px;border:1px solid #7d9fd6;box-shadow:0 10px 30px rgb(0 0 0/30%)}
  </style></head><body>
    <div class="run"><span class="dot"></span>${esc(appName)}<span class="step">${esc(text('tour.kicker'))}</span><span class="pill">${esc(pill)}</span></div>
    <h1>${esc(title)}</h1>${img}</body></html>`;
}

const seconds = (file: string) => Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]).trim());
const stamp = (t: number) => {
  const ms = Math.round(t * 1000);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms % 1000).padStart(3, '0')}`;
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: W, height: H } });
const cues: string[] = ['WEBVTT', ''];
const parts: string[] = [];
let clock = 0;
const PAUSE = 0.7;

for (const [i, step] of steps.entries()) {
  const title = text(step.title);
  const body = text(step.body);
  // The picture for the page itself.
  if (step.shot) run('ffmpeg', ['-y', '-v', 'error', '-i', join(SHOTS, `${step.shot}.jpg`), '-vf', 'scale=min(1280\\,iw):-2', '-q:v', '6', join(PICS, `${step.shot}.jpg`)]);
  // The frame, the voice and the clip.
  const png = join(WORK, `${i}.png`);
  await page.setContent(frame(title, step.shot), { waitUntil: 'load' });
  await page.screenshot({ path: png });
  if (i === 0) run('ffmpeg', ['-y', '-v', 'error', '-i', png, '-q:v', '5', join(PICS, 'poster.jpg')]);
  const aiff = join(WORK, `${i}.aiff`);
  run('say', ['-v', VOICE, '-r', LANG === 'fr' ? '170' : '172', '-o', aiff, `${title}. ${body}`]);
  const spoken = seconds(aiff);
  const length = spoken + PAUSE * 2;
  const frames = Math.ceil(length * 25);
  const clip = join(WORK, `${i}.mp4`);
  // A slow zoom towards the top of the screen keeps the still from looking frozen.
  run('ffmpeg', [
    '-y', '-v', 'error', '-loop', '1', '-i', png, '-i', aiff,
    '-filter_complex', `[0:v]scale=${W * 2}:${H * 2},zoompan=z='min(1+on/${frames}*0.05,1.05)':x='iw/2-(iw/zoom/2)':y='0':d=${frames}:s=${W}x${H}:fps=25[v];[1:a]adelay=${Math.round(PAUSE * 1000)}|${Math.round(PAUSE * 1000)},apad[a]`,
    '-map', '[v]', '-map', '[a]', '-t', length.toFixed(2), '-c:v', 'libx264', '-preset', 'medium', '-crf', '28', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-ar', '44100', clip,
  ]);
  parts.push(clip);
  // Captions: the title, then the body a sentence or two at a time, timed by length.
  const chunks = [title, ...body.split(/(?<=[.!?])\s+/)];
  const letters = chunks.reduce((n, c) => n + c.length, 0);
  let at = clock + PAUSE;
  for (const c of chunks) {
    const span = (c.length / letters) * spoken;
    cues.push(`${stamp(at)} --> ${stamp(at + span)}`, c, '');
    at += span;
  }
  clock += length;
  console.log(`${step.id}: ${length.toFixed(1)} s`);
}
await browser.close();

const list = join(WORK, 'list.txt');
writeFileSync(list, parts.map((p) => `file '${p}'`).join('\n'));
const mp4 = join(OUT, `tour-${LANG}.mp4`);
run('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', mp4]);
writeFileSync(join(OUT, `tour-${LANG}.vtt`), cues.join('\n'));
console.log(`tour-${LANG}.mp4: ${(clock / 60).toFixed(1)} min, ${(Number(run('stat', ['-f', '%z', mp4])) / 1_048_576).toFixed(1)} MB`);
