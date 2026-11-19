// Signing in: the page, the email, the second page, and the administrators' second step.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { go, HERE, open, shot } from '../lib';

export default async function signin(): Promise<void> {
  const { page, ctx } = await open('anon');
  await go(page, '/sign-in');
  await page.getByLabel('Email address').fill('contributor@example.org');
  await shot(page, '01-sign-in', [
    { n: 1, on: 'form[aria-label="Language"]', at: 'bl' },
    { n: 2, on: page.getByLabel('Email address'), at: 'l' },
    { n: 3, on: page.getByRole('button', { name: 'Send me a sign-in link' }), at: 'l' },
  ]);

  // The sign-in email as the programme's email service sends it (the English half).
  const html = readFileSync(join(HERE, '..', '..', '..', '..', 'supabase', 'templates', 'sign_in.html'), 'utf8')
    .replaceAll('{{ .SiteURL }}', 'https://dashboard.example')
    .replaceAll('{{ .TokenHash }}', 'example');
  const dir = mkdtempSync(join(tmpdir(), 'guide-'));
  writeFileSync(join(dir, 'email.html'), html);
  await page.setViewportSize({ width: 640, height: 400 });
  await page.goto(pathToFileURL(join(dir, 'email.html')).href);
  await shot(page, '02-sign-in-email', [{ n: 1, on: page.getByRole('link', { name: 'Sign in' }).first(), at: 'r' }], { clip: 'div[lang="en"]', clipPad: 22 });

  await page.setViewportSize({ width: 1280, height: 800 });
  await go(page, '/auth/confirm?token_hash=example&type=email');
  await shot(page, '03-sign-in-confirm', [{ n: 1, on: page.getByRole('button', { name: 'Sign in' }), at: 'l' }]);
  await ctx.close();

  // An administrator who has not yet given the 6-digit code is sent to the second step.
  const admin = await open('admin', { aal: 'aal1' });
  await go(admin.page, '/executive');
  await shot(admin.page, '04-sign-in-mfa', [{ n: 1, on: admin.page.getByRole('button', { name: 'Start set-up' }), at: 'l' }]);
  await admin.ctx.close();
}
