// Uploads the dashboard's sign-in email to the hosted Supabase project, for both "Magic link" and
// "Confirm signup", and nothing else (decision 201). Run it after the email's look or wording
// changes and the change is merged:
//   npm run hosted:sign-in-email
// Run it yourself in a terminal. It asks for a Supabase access token, hides what you type, never
// prints it and does not store it. Email sending (Resend) must already be set up by
// npm run hosted:email; this leaves those settings as they are.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/db';
import { RESEND_SMTP, signInTemplateConfig, signInTemplateProblems } from './lib/hosted-email';
import { cleanPasted, readEnvFile } from './lib/hosted';
import { askHidden } from './lib/prompt';

const ENV_PATH = join(ROOT, '.env.hosted');

function fail(message: string): never {
  console.error(`\n   Stopped: ${message}`);
  process.exit(1);
}

if (!process.env['SUPABASE_ACCESS_TOKEN'] && !process.stdin.isTTY) fail('Run this yourself in a terminal window: it needs to ask you for a token.');
if (!existsSync(ENV_PATH)) fail('.env.hosted is missing. Run npm run hosted:setup first (docs/04 section 6b).');
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co\/?$/.exec(readEnvFile(readFileSync(ENV_PATH, 'utf8'))['SUPABASE_URL'] ?? '')?.[1];
if (!ref) fail('SUPABASE_URL in .env.hosted is not a Supabase project address (https://<project-ref>.supabase.co).');
const AUTH_CONFIG = `https://api.supabase.com/v1/projects/${ref}/config/auth`;

console.log('\nUpload the sign-in email to Supabase (both languages, "Magic link" and "Confirm signup").\n');
console.log('   In Supabase open https://supabase.com/dashboard/account/tokens, click "Generate new token",');
console.log('   name it "sign-in email", choose an expiry of 1 day, then copy it. Delete it afterwards.');

for (;;) {
  const token = process.env['SUPABASE_ACCESS_TOKEN'] || cleanPasted(await askHidden('   Paste the access token and press Enter: '));
  const auth = { Authorization: `Bearer ${token}` };
  const current = await fetch(AUTH_CONFIG, { headers: auth }).catch(() => null);
  if (current?.status === 401 || current?.status === 403) {
    console.log('   Supabase did not accept that token. Make sure you are signed in to the account that owns this Supabase project, then paste a new one.');
    if (process.env['SUPABASE_ACCESS_TOKEN']) fail('SUPABASE_ACCESS_TOKEN was refused.');
    continue;
  }
  if (!current?.ok) fail(`Could not read the project's settings (HTTP ${current?.status ?? 'no answer'}). Nothing was changed; run this again in a minute.`);
  // Supabase uses a custom email only with custom sending; without Resend the email would not change.
  if (((await current.json()) as Record<string, unknown>)['smtp_host'] !== RESEND_SMTP.host) {
    fail('Supabase is not sending through Resend yet. Run npm run hosted:email instead: it sets up sending and uploads this email too.');
  }
  const update = await fetch(AUTH_CONFIG, {
    method: 'PATCH',
    headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify(signInTemplateConfig()),
  }).catch(() => null);
  if (!update?.ok) fail(`Supabase refused the change (HTTP ${update?.status ?? 'no answer'}). Nothing was changed; run this again in a minute.`);
  const check = await fetch(AUTH_CONFIG, { headers: auth }).catch(() => null);
  const problems = check?.ok ? signInTemplateProblems((await check.json()) as Record<string, unknown>) : ['Could not read the settings back.'];
  if (problems.length > 0) fail(problems.join(' '));
  break;
}
console.log('\n   OK: the live sign-in email now has the new look. Ask for a sign-in link to see it, then delete the token in Supabase.\n');
