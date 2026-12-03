// Sends the app's sign-in email (its subject and look) to hosted Supabase Auth, and nothing
// else: for when the email's design changes (decisions 183, 186 and 201) but sending does not. The full set-up,
// with Resend, the sender and the limits, is npm run hosted:email.
//   npm run hosted:email-template
//   npm run hosted:email-template -- --env /path/to/.env.hosted
// Run it yourself in a terminal. It asks for a Supabase access token, hides what you type and
// never prints it. It changes the four template fields, reads them back and says if they match.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './lib/db';
import { hostingTarget, cleanPasted, readEnvFile } from './lib/hosted';
import { authTemplateProblems, supabaseAuthTemplateConfig } from './lib/hosted-email';
import { askHidden } from './lib/prompt';

const fail = (message: string): never => {
  console.error(`\n${message}`);
  process.exit(1);
};

if (!process.stdin.isTTY) fail('Run this yourself in a terminal window: it needs to ask you for a token.');
const flag = process.argv.indexOf('--env');
const ENV_PATH = flag > 0 && process.argv[flag + 1] ? process.argv[flag + 1]! : join(ROOT, '.env.hosted');
if (!existsSync(ENV_PATH)) fail(`${ENV_PATH} is missing. Give its place with --env, or run npm run hosted:setup first.`);

let projectRef = '';
try {
  projectRef = hostingTarget(readEnvFile(readFileSync(ENV_PATH, 'utf8'))).projectRef;
} catch (error) {
  fail((error as Error).message);
}
const AUTH_CONFIG = `https://api.supabase.com/v1/projects/${projectRef}/config/auth`;

console.log(`\nThe sign-in email for Supabase project ${projectRef}: its subject and look only.`);
console.log('In Supabase open https://supabase.com/dashboard/account/tokens, click "Generate new token",');
console.log('name it "dashboard email template", choose an expiry of 1 day, then copy it. Delete it afterwards.\n');
for (;;) {
  const token = process.env['SUPABASE_ACCESS_TOKEN'] || cleanPasted(await askHidden('Paste the access token and press Enter: '));
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
  const update = await fetch(AUTH_CONFIG, { method: 'PATCH', headers, body: JSON.stringify(supabaseAuthTemplateConfig()) }).catch(() => null);
  if (update?.status === 401 || update?.status === 403) {
    // Supabase's own reason, cut short; it never contains the token.
    const reason = (await update.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300);
    if (process.env['SUPABASE_ACCESS_TOKEN']) fail(`SUPABASE_ACCESS_TOKEN was refused (HTTP ${update.status}): ${reason}`);
    console.log(`Supabase did not accept that token (HTTP ${update.status}${reason ? `: ${reason}` : ''}).`);
    console.log('A token needs this project and, under Application services, Auth config set to Read and write. Make a new one and paste it.');
    continue;
  }
  if (!update?.ok) fail(`Supabase refused the change (HTTP ${update?.status ?? 'no answer'}). Nothing was changed; try again in a minute.`);
  const check = await fetch(AUTH_CONFIG, { headers }).catch(() => null);
  if (!check?.ok) fail(`The change was sent, but Supabase did not let us read it back (HTTP ${check?.status ?? 'no answer'}).`);
  const problems = authTemplateProblems((await check!.json()) as Record<string, unknown>);
  if (problems.length > 0) fail(problems.join(' '));
  console.log('\nDone: hosted sign-in emails now use the app\'s current subject and look. Nothing else was changed.');
  break;
}
