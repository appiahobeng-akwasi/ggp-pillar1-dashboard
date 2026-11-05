// What the open-source export leaves out, what it replaces, and what its scan refuses
// (decision 95). Pure functions: tested in tests/unit/public-export.test.ts. Private only.

/** Programme-only files: Restricted data, internal reviews, screenshots of real data, the build kit. */
const EXCLUDED = [
  /^seed\//,
  /^source\//,
  /^db\/seed\/0100_seed_from_source_workbooks\.sql$/,
  /^docs\/0[15679]_[^/]*$/,
  /^docs\/prototype-note\.md$/,
  /^docs\/screenshots\//,
  /^docs\/design\//,
  /^scripts\/public\//,
  /^tests\/unit\/public-export\.test\.ts$/,
  /^\.claude\//,
  /^\.public-export\//,
  /^\.env(?!\.example$)/,
  /^(CLAUDE|README)\.md$/,
];

export function isExcluded(path: string): boolean {
  return EXCLUDED.some((re) => re.test(path));
}

export const TEXT_FILE = /\.(ts|tsx|astro|js|mjs|cjs|json|md|sql|css|html|yml|yaml|toml|txt|crt|svg|csv|example)$|^\.(editorconfig|gitignore|nvmrc)$|\/\.gitignore$/;

/** People, partners and hosting IDs, replaced everywhere (code comments and docs included). */
export const IDENTITY: [string | RegExp, string][] = [
  ['Akwasi Appiah Obeng', 'the product owner'],
  ['Akwasi Appiah', 'the product owner'],
  ['appiahk4@gmail.com', 'admin@example.org'],
  ['appiah.obeng@icloud.com', 'admin@example.org'],
  ['Mike Nkongolo', 'the project lead'],
  [/\bMike's\b/g, "the project lead's"],
  [/\bMike\b/g, 'the project lead'],
  [/\bAkwasi's\b/g, "the product owner's"],
  [/\bAkwasi\b/g, 'the product owner'],
  ['appiahobeng-akwasi/ggp-pillar1-dashboard', 'your-org/your-repo'],
  // The public repository's own address stays: the About page links to it (decision 97).
  [/appiahobeng-akwasi(?!\/policy-reform-dashboard)/g, 'your-github-account'],
  ['akwasi-appiahs-projects-f9505fd0', 'your-vercel-team'],
  ['team_ecPsuatuJFeozOJlarppRqM4', 'team_yourteamid'],
  ['cndckebrjjqzwwxuzafv', 'your-project-ref'],
  ['ggp-pillar1-dashboard.vercel.app', 'your-app.example.org'],
  ['ggpdashboard.org', 'example.org'],
  ['AkwasiAppiah', 'your'],
  ['Tony Blair Institute', 'Delivery Partner A'],
  ['Adam Smith International', 'Delivery Partner B'],
  [/\bTBI's\b/g, "Delivery Partner A's"],
  [/\bTBI\b/g, 'Delivery Partner A'],
  [/\bASI\b/g, 'Delivery Partner B'],
  [/\bFCDO\b/g, 'Funding Partner'],
  [/\bMOCTI\b/g, 'an earlier project'],
  ['0100_seed_from_source_workbooks', '0100_demo_seed'],
];

export function applyReplacements(text: string, pairs: [string | RegExp, string][]): string {
  let out = text;
  for (const [from, to] of pairs) out = typeof from === 'string' ? out.split(from).join(to) : out.replace(from, to);
  return out;
}

export type Finding = { file: string; term: string };

/** Test addresses that are fictional on purpose. */
const ALLOWED_EMAILS = new Set(['name@gmail.com', 'nom@gmail.com', 'marie.k@gmail.com', 'someone@gmail.com']);

const SECRETS: [string, RegExp][] = [
  ['Supabase secret key', /sb_secret_[A-Za-z0-9_-]{10,}/],
  ['Resend API key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{10,}/],
  ['JWT', /eyJhbGciOi[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['private key', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['AWS-style key', /\bAKIA[0-9A-Z]{16}\b/],
  ['filled-in secret', /^(?:SMTP_PASS|SUPABASE_SECRET_KEY|S3_SECRET_ACCESS_KEY|JOBS_SECRET|BACKUP_PASSPHRASE)=(?!\s*$)(?!your|change-me|<).+$/m],
];

/** Passwords in database addresses that are clearly placeholders (test fixtures, examples). */
const PLACEHOLDER_PASSWORDS = /^(postgres|secret|password|PASSWORD|p%40ss%3Aw%2Frd%23%3F|change-me|\[?YOUR[-_]PASSWORD\]?|\$\{?[A-Z_]+\}?)$/;

const words = (s: string) => s.toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];

/** Every run of five words in the longer original sentences, to catch quoted fragments too. */
export function leakPhrases(leaks: string[]): Set<string> {
  const out = new Set<string>();
  for (const sentence of leaks) {
    const w = words(sentence);
    if (w.length < 6) continue;
    for (let i = 0; i + 5 <= w.length; i += 1) out.add(w.slice(i, i + 5).join(' '));
  }
  return out;
}

/** Everything in one file that must not be published. */
export function scanText(file: string, text: string, leaks: string[], phrases: Set<string> = new Set()): Finding[] {
  const out: Finding[] = [];
  if (phrases.size > 0) {
    const w = words(text);
    for (let i = 0; i + 5 <= w.length; i += 1) {
      const phrase = w.slice(i, i + 5).join(' ');
      if (phrases.has(phrase)) {
        out.push({ file, term: `source wording fragment "${phrase}"` });
        break;
      }
    }
  }
  for (const term of leaks) {
    const found = /^[A-Z]{3,}$/.test(term) ? new RegExp(`\\b${term}\\b`).test(text) : text.includes(term);
    if (found) out.push({ file, term: `source wording "${term.slice(0, 60)}"` });
  }
  for (const [from] of IDENTITY) {
    if (from === '0100_seed_from_source_workbooks') continue;
    const re = typeof from === 'string' ? new RegExp(from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) : new RegExp(from.source);
    if (re.test(text)) out.push({ file, term: `name or ID ${String(from)}` });
  }
  if (text.includes('0100_seed_from_source_workbooks')) out.push({ file, term: 'reference to the real seed file' });
  for (const email of text.match(/[A-Za-z0-9._%+-]+@(?:gmail|yahoo|outlook|hotmail|icloud)\.com/gi) ?? []) {
    if (!ALLOWED_EMAILS.has(email.toLowerCase())) out.push({ file, term: `personal email ${email}` });
  }
  for (const [label, re] of SECRETS) if (re.test(text)) out.push({ file, term: `possible ${label}` });
  for (const m of text.matchAll(/postgres(?:ql)?:\/\/[^:\s/'"`]+:([^@\s'"`]+)@/g)) {
    const password = m[1]!;
    if (password.length >= 10 && !PLACEHOLDER_PASSWORDS.test(password) && !password.startsWith('${')) out.push({ file, term: 'possible database password' });
  }
  return out;
}
