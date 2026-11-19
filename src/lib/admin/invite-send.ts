// Sends the invitation email for an account (decision 157). The pages that add a user, give a
// person access or send an invitation again call this after the account is saved, so a mail
// server that is down never stops the account being added: the page says the email did not go
// and the administrator can send it again or tell the person themselves.
import type { AuthClaims } from '../auth';
import { env } from '../env';
import { createMailer } from '../platform/smtp-email';
import { invitationEmail } from './invitation';
import { getUser } from './users';

/** sent: the mail server took it. none: this copy sends no email. failed: the mail server refused it. */
export type Delivery = 'sent' | 'none' | 'failed';

export async function deliverInvitation(claims: AuthClaims, userId: string, inviter: string): Promise<Delivery> {
  const mailer = createMailer();
  if (!mailer) return 'none';
  const account = await getUser(claims, userId);
  if (!account || !account.inviteExpiresAt) return 'failed';
  try {
    await mailer.send(
      invitationEmail(account.language, {
        name: account.name,
        email: account.email,
        role: account.role,
        inviter,
        baseUrl: env.appBaseUrl,
        until: new Date(account.inviteExpiresAt),
      }),
    );
    return 'sent';
  } catch (error) {
    console.error(JSON.stringify({ level: 'error', at: new Date().toISOString(), message: 'an invitation email was not sent', cause: error instanceof Error ? error.message : String(error) }));
    return 'failed';
  }
}
