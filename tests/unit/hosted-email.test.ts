// npm run hosted:email (decision 93): the settings it sends to Supabase Auth and to Vercel.
import { describe, expect, it } from 'vitest';
import { appEmailEnv, authEmailProblems, checkSettings, emailFrom, RESEND_TEST_SENDER, supabaseAuthEmailConfig, type EmailSettings } from '../../scripts/lib/hosted-email';

const settings: EmailSettings = {
  apiKey: 're_test_1234567890abcdef',
  senderName: 'Green Growth Programme',
  senderAddress: RESEND_TEST_SENDER,
  siteUrl: 'https://ggp-pillar1-dashboard.vercel.app',
  emailsPerHour: 100,
};

describe('Supabase Auth email settings', () => {
  const config = supabaseAuthEmailConfig(settings);

  it('send through Resend from the chosen sender, with the chosen hourly limit', () => {
    expect(config).toMatchObject({
      smtp_host: 'smtp.resend.com',
      smtp_port: '465',
      smtp_user: 'resend',
      smtp_pass: settings.apiKey,
      smtp_admin_email: 'onboarding@resend.dev',
      smtp_sender_name: 'Green Growth Programme',
      rate_limit_email_sent: 100,
      mailer_otp_exp: 3600,
      site_url: 'https://ggp-pillar1-dashboard.vercel.app',
    });
  });

  it("use the app's own sign-in link for new and returning people, never Supabase's link that signs in on open", () => {
    for (const key of ['mailer_templates_magic_link_content', 'mailer_templates_confirmation_content']) {
      const html = String(config[key]);
      expect(html).toContain('{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email');
      expect(html).not.toContain('ConfirmationURL');
      expect(html).toContain('lang="fr"');
    }
    expect(config['mailer_subjects_magic_link']).toBe('Your sign-in link | Votre lien de connexion');
  });

  it('are checked once read back: a default Supabase template or old limit is reported', () => {
    expect(authEmailProblems(config, settings)).toEqual([]);
    const reverted = { ...config, mailer_templates_magic_link_content: '<a href="{{ .ConfirmationURL }}">Log in</a>', rate_limit_email_sent: 2 };
    expect(authEmailProblems(reverted, settings)).toEqual([
      'The hourly email limit did not change.',
      'Supabase still uses its own sign-in link, which email scanners can use up.',
    ]);
  });
});

describe('the settings are refused when', () => {
  it.each([
    ['the key is not a Resend key', { apiKey: 'sk_live_abc' }, 'starts with re_'],
    ['the sender is not an address', { senderAddress: 'dashboard' }, 'Not an email address'],
    ['the name could break the header', { senderName: 'GGP <x@y.z>' }, 'plain text'],
    ['the site is not https', { siteUrl: 'http://ggp.example.org' }, 'https'],
    ['the limit is not a sensible number', { emailsPerHour: Number.NaN }, 'between 1 and 1000'],
  ])('%s', (_label, change, message) => {
    expect(() => checkSettings({ ...settings, ...change })).toThrow(message);
  });
});

describe("the app's own email settings", () => {
  it('use the same Resend server and sender; only SMTP_PASS is the key', () => {
    expect(appEmailEnv(settings)).toEqual({
      SMTP_HOST: 'smtp.resend.com',
      SMTP_PORT: '465',
      SMTP_SECURE: 'true',
      SMTP_USER: 'resend',
      SMTP_PASS: settings.apiKey,
      EMAIL_FROM: 'Green Growth Programme <onboarding@resend.dev>',
    });
    expect(emailFrom({ senderName: ' GGP ', senderAddress: 'dashboard@example.org' })).toBe('GGP <dashboard@example.org>');
  });
});
