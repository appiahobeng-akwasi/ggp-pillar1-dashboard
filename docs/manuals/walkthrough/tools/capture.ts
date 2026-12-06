// Takes every screenshot of the walkthrough guide, in the order a new user meets the app.
// It sends real updates and approves them, so it only runs against the private guide database
// (tools/setup.sh) and an app started with the pretend sign-in described in README.md.
//   npx tsx docs/manuals/walkthrough/tools/capture.ts            every stage, in order
//   npx tsx docs/manuals/walkthrough/tools/capture.ts signin     one stage (later stages need the earlier ones)
import { close, saveManifest } from './lib';

const STAGES = ['signin', 'shell', 'update', 'approve', 'views', 'records', 'secretariat', 'account', 'admin', 'others', 'refresh'] as const;
const wanted = process.argv[2]?.split(',') ?? [...STAGES];
try {
  for (const name of STAGES) {
    if (!wanted.includes(name)) continue;
    console.log(name);
    const stage = (await import(`./stages/${name}.ts`)) as { default: () => Promise<void> };
    await stage.default();
  }
} finally {
  await close();
  saveManifest();
}
