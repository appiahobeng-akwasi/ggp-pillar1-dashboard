// Sends every hosted email through Resend (decision 93): sign-in emails from Supabase Auth, and
// reminders and digests from the app.
//   npm run hosted:email
// Run it yourself in a terminal. It asks for the Resend API key and a Supabase access token,
// hides what you type and checks each one straight away. It never prints a secret. It:
//   1. checks the Resend key by logging in to Resend's mail server;
//   2. tells Supabase Auth to send through Resend with the app's own sign-in email, whose link
//      opens the "Finish signing in" page (a button press) so email scanners cannot use it up;
//   3. saves the app's email settings in .env.hosted and sends them to Vercel;
//   4. sends you a test email.
// Safe to run again, for example to move from Resend's test sender to your own domain.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import { ROOT } from './lib/db';
import { appEmailEnv, authEmailProblems, checkSettings, RESEND_SMTP, RESEND_TEST_SENDER, supabaseAuthEmailConfig, type EmailSettings } from './lib/hosted-email';
import { cleanPasted, readEnvFile, updateEnvFile } from './lib/hosted';
import { ask, askHidden } from './lib/prompt';

const PROJECT_REF = 'cndckebrjjqzwwxuzafv';
const VERCEL_PROJECT = 'ggp-pillar1-dashboard';
const VERCEL_SCOPE = 'akwasi-appiahs-projects-f9505fd0';
const ENV_PATH = join(ROOT, '.env.hosted');
const AUTH_CONFIG = `https://api.supabase.com/v1/projects/${PROJECT_REF}/config/auth`;
const SECRET_ONLY = new Set(['SMTP_PASS']);

if (!process.stdin.isTTY) {
  console.error('Run this yourself in a terminal window: it needs to ask you for values.');
  process.exit(1);
}
if (!existsSync(ENV_PATH)) {
  console.error('.env.hosted is missing. Run npm run hosted:setup first (docs/04 section 6b).');
  process.exit(1);
}
if (spawnSync('sh', ['-c', 'command -v vercel']).status !== 0) {
  console.error('The vercel command-line tool is not installed.');
  process.exit(1);
}

let fileText = readFileSync(ENV_PATH, 'utf8');
const env = () => readEnvFile(fileText);
const siteUrl = env()['APP_BASE_URL'];
if (!siteUrl) fail('APP_BASE_URL is empty in .env.hosted.');

console.log('\nEmail set-up for the Pillar 1 dashboard (Resend). Nothing you type is shown or stored anywhere but .env.hosted, Supabase and Vercel.\n');

// 0. Who the emails come from. Enter keeps what is saved, or Resend's test sender.
const saved = /^(.*?)\s*<([^>]+)>$/.exec(env()['EMAIL_FROM'] ?? '');
const savedAddress = saved && !saved[2]!.includes('YOUR-DOMAIN') ? saved[2]! : RESEND_TEST_SENDER;
const senderName = await ask('Sender name', saved?.[1] && savedAddress !== RESEND_TEST_SENDER ? saved[1] : 'Green Growth Programme');
const senderAddress = await ask('Sender address (onboarding@resend.dev until your domain is verified in Resend)', savedAddress);
const emailsPerHour = Number(await ask('Sign-in emails allowed per hour, across the whole site', '100'));
const testTo = await ask('Send the test email to (with the test sender, use the email you signed up to Resend with)', 'appiahk4@gmail.com');

// 1. Resend API key, checked by logging in to Resend's mail server.
step(1, 'Resend API key');
console.log('   In Resend open https://resend.com/api-keys, click "Create API key", name it "dashboard",');
console.log('   choose "Sending access", then copy the key (it starts with re_). Resend shows it only once.');
let settings: EmailSettings;
for (;;) {
  const apiKey = cleanPasted(await askHidden('   Paste the API key and press Enter: '));
  settings = { apiKey, senderName, senderAddress, siteUrl, emailsPerHour };
  try {
    checkSettings(settings);
  } catch (error) {
    console.log(`   ${(error as Error).message} Paste it again.`);
    continue;
  }
  if (await resendAccepts(apiKey)) break;
  console.log('   Resend did not accept that key. Check you copied all of it, or make a new key, then paste again.');
}
ok('Resend accepted it.');

// 2. Supabase Auth: our SMTP, our sign-in email, one-hour links, the hourly limit.
step(2, 'Sign-in emails (Supabase Auth)');
console.log('   In Supabase open https://supabase.com/dashboard/account/tokens, click "Generate new token",');
console.log('   name it "dashboard email set-up", choose an expiry of 1 day, then copy it. You can delete it afterwards.');
for (;;) {
  const token = process.env['SUPABASE_ACCESS_TOKEN'] || cleanPasted(await askHidden('   Paste the access token and press Enter: '));
  const update = await fetch(AUTH_CONFIG, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(supabaseAuthEmailConfig(settings)),
  }).catch(() => null);
  if (update?.status === 401 || update?.status === 403) {
    console.log('   Supabase did not accept that token. Make sure you are signed in to the account with the AkwasiAppiah organisation, then paste a new one.');
    if (process.env['SUPABASE_ACCESS_TOKEN']) fail('SUPABASE_ACCESS_TOKEN was refused.');
    continue;
  }
  if (!update?.ok) fail(`Supabase refused the change (HTTP ${update?.status ?? 'no answer'}). Nothing else was changed; run this again in a minute.`);
  const check = await fetch(AUTH_CONFIG, { headers: { Authorization: `Bearer ${token}` } });
  const problems = check.ok ? authEmailProblems((await check.json()) as Record<string, unknown>, settings) : ['Could not read the settings back.'];
  if (problems.length > 0) fail(problems.join(' '));
  break;
}
ok('Supabase now sends sign-in emails through Resend, with the dashboard\'s own link (one hour, needs a button press).');

// 3. The app's own email (reminders and digests): .env.hosted and Vercel.
step(3, 'Reminders and digests (the app on Vercel)');
const appEnv = appEmailEnv(settings);
fileText = updateEnvFile(fileText, appEnv);
writeFileSync(ENV_PATH, fileText, { mode: 0o600 });
const linkFile = join(ROOT, '.vercel', 'project.json');
const linked = existsSync(linkFile) && (JSON.parse(readFileSync(linkFile, 'utf8')) as { projectName?: string }).projectName === VERCEL_PROJECT;
if (!linked) {
  const link = spawnSync('vercel', ['link', '--yes', '--project', VERCEL_PROJECT, '--scope', VERCEL_SCOPE], { cwd: ROOT, encoding: 'utf8' });
  if (link.status !== 0) fail('Could not link this folder to the Vercel project. Run `vercel login`, then this again.');
}
for (const [name, value] of Object.entries(appEnv)) {
  const args = ['env', 'add', name, 'production', '--force', '--yes', ...(SECRET_ONLY.has(name) ? ['--sensitive'] : [])];
  const added = spawnSync('vercel', args, { cwd: ROOT, input: value, encoding: 'utf8' });
  if (added.status !== 0) fail(`Vercel refused ${name}. Run \`vercel login\`, then this again.`);
  console.log(`   ${name}: set`);
}
ok('saved. The app uses them from its next deployment.');

// 4. A test email through the same server the app uses.
step(4, 'Test email');
try {
  await transport(settings.apiKey).sendMail({
    from: appEnv['EMAIL_FROM'],
    to: testTo,
    subject: 'Pillar 1 dashboard: email works | Le courriel fonctionne',
    text: 'This is a test from npm run hosted:email. Sign-in emails, reminders and digests now go through Resend.\n\nCeci est un test de npm run hosted:email.',
  });
  ok(`sent to ${testTo}. Check that inbox (and spam).`);
} catch (error) {
  const message = (error as Error).message;
  console.log(`   The test email was refused: ${message.slice(0, 200)}`);
  if (senderAddress === RESEND_TEST_SENDER) console.log('   With the test sender, Resend only delivers to the email you signed up to Resend with.');
  console.log('   Everything else is set. Fix the address and run this again, or tell Claude.');
}

console.log('\nAll set. Go back to Claude and say "done".\n');
process.exit(0);

// --- helpers ---

function step(n: number, title: string): void {
  console.log(`\n${n}. ${title}`);
}

function ok(message: string): void {
  console.log(`   OK: ${message}`);
}

function fail(message: string): never {
  console.error(`\n   Stopped: ${message}`);
  process.exit(1);
}

function transport(apiKey: string) {
  return nodemailer.createTransport({
    host: RESEND_SMTP.host,
    port: RESEND_SMTP.port,
    secure: RESEND_SMTP.secure,
    auth: { user: RESEND_SMTP.user, pass: apiKey },
    disableFileAccess: true,
    disableUrlAccess: true,
  });
}

async function resendAccepts(apiKey: string): Promise<boolean> {
  const t = transport(apiKey);
  try {
    await t.verify();
    return true;
  } catch {
    return false;
  } finally {
    t.close();
  }
}
