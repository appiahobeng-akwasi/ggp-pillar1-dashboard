// The invitation a new user gets by email, and what the list of users says about an account
// (decision 157). The email holds no link that signs anyone in: it asks the person to open the
// dashboard and enter their email address, which sends the usual one-time link. An invitation
// that is not used within INVITE_HOURS lapses (migration 0040) until an administrator sends it
// again. Pure: the page that adds the user sends the email.
import { formatDateTime, t, type Lang, type MessageKey } from '../../i18n';
import { brandedEmail, button, callout, escapeHtml as escape, link, para } from '../email/brand';
import type { Email } from '../email/mailer';
import type { Role } from './access-choice';

/** How long a new person has to sign in for the first time. */
export const INVITE_HOURS = 48;

export type AccountStatus = 'off' | 'active' | 'invited' | 'lapsed' | 'not_signed_in';

/**
 * Where an account stands. "not_signed_in" is an account with no invitation date (added before
 * invitations, or from the command line): it has no limit.
 */
export function accountStatus(account: { isActive: boolean; lastSignInAt: string | null; inviteExpiresAt: string | null }, now: Date): AccountStatus {
  if (!account.isActive) return 'off';
  if (account.lastSignInAt) return 'active';
  if (!account.inviteExpiresAt) return 'not_signed_in';
  return new Date(account.inviteExpiresAt).getTime() > now.getTime() ? 'invited' : 'lapsed';
}

/** The invitation, in the person's language. `until` is when it lapses. */
export function invitationEmail(lang: Lang, input: { name: string; email: string; role: Role; inviter: string; baseUrl: string; until: Date }): Email {
  const signIn = `${input.baseUrl}/sign-in`;
  const subject = t(lang, 'invite.subject');
  const greeting = t(lang, 'invite.greeting', { name: input.name });
  const intro = t(lang, 'invite.intro', { inviter: input.inviter });
  const role = t(lang, 'invite.role', { role: t(lang, `roles.${input.role}` as MessageKey) });
  const steps = [t(lang, 'invite.step_open', { url: signIn }), t(lang, 'invite.step_email', { email: input.email }), t(lang, 'invite.step_link')];
  const deadline = t(lang, 'invite.deadline', { hours: INVITE_HOURS, until: formatDateTime(input.until.toISOString(), lang) });
  const noPassword = t(lang, 'invite.no_password');
  const tourHint = t(lang, 'invite.tour_hint');
  const footer = t(lang, 'invite.footer');
  const text = [greeting, '', intro, role, '', ...steps.map((s, i) => `${i + 1}. ${s}`), '', tourHint, '', deadline, noPassword, '', footer].join('\n');
  const li = (html: string) => `<li style="margin:0 0 8px">${html}</li>`;
  const body = [
    para(greeting),
    para(`${intro} ${role}`),
    `<ol style="margin:0 0 16px;padding-left:22px;color:#e6eee9">${li(`${escape(t(lang, 'invite.step_open_html'))} ${link(signIn, signIn)}`)}${li(escape(steps[1]!))}${li(escape(steps[2]!))}</ol>`,
    button(signIn, t(lang, 'invite.button')),
    para(tourHint),
    callout(`${escape(deadline)} ${escape(noPassword)}`),
  ].join('');
  const html = brandedEmail({ lang, kicker: t(lang, 'email.kicker_invite'), title: subject, body, footer, baseUrl: input.baseUrl });
  return { to: input.email, subject, text, html };
}
