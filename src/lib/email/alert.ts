// The short alerts that go to super administrators (errors, a stopped job), in the house style.
// The body may hold what an administrator typed, so it is escaped like everything else. Pure.
import { t, type Lang } from '../../i18n';
import { brandedEmail, button, callout, escapeHtml } from './brand';

export function alertEmail(lang: Lang, input: { subject: string; body: string; href: string; label: string }): { subject: string; text: string; html: string } {
  return {
    subject: input.subject,
    text: `${input.body}\n\n${input.href}`,
    html: brandedEmail({
      lang,
      kicker: t(lang, 'email.kicker_alert'),
      title: input.subject,
      body: `${callout(escapeHtml(input.body))}${button(input.href, input.label)}`,
      footer: t(lang, 'email.footer_alert'),
      baseUrl: new URL(input.href).origin,
    }),
  };
}
