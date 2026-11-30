// The invitation email and the status shown for an account (decision 157).
import { describe, expect, it } from 'vitest';
import { accountStatus, INVITE_HOURS, invitationEmail } from '../../src/lib/admin/invitation';

const NOW = new Date('2026-11-19T10:00:00Z');
const input = { name: 'Marie Example', email: 'marie@example.org', role: 'contributor' as const, inviter: 'Sample administrator', baseUrl: 'https://dashboard.example.org', until: new Date('2026-11-21T10:00:00Z') };

describe('where an account stands', () => {
  const account = { isActive: true, lastSignInAt: null as string | null, inviteExpiresAt: null as string | null };

  it('is invited until the time runs out, then lapsed', () => {
    expect(accountStatus({ ...account, inviteExpiresAt: '2026-11-21T10:00:00Z' }, NOW)).toBe('invited');
    expect(accountStatus({ ...account, inviteExpiresAt: '2026-11-19T09:59:59Z' }, NOW)).toBe('lapsed');
  });

  it('is active once the person has signed in, whatever the invitation says', () => {
    expect(accountStatus({ ...account, lastSignInAt: '2026-11-18T08:00:00Z', inviteExpiresAt: '2026-11-01T00:00:00Z' }, NOW)).toBe('active');
  });

  it('has no limit when it has no invitation date', () => {
    expect(accountStatus(account, NOW)).toBe('not_signed_in');
  });

  it('is turned off before anything else', () => {
    expect(accountStatus({ isActive: false, lastSignInAt: '2026-11-18T08:00:00Z', inviteExpiresAt: null }, NOW)).toBe('off');
  });
});

describe('the invitation email', () => {
  it('gives people 48 hours', () => {
    expect(INVITE_HOURS).toBe(48);
  });

  it('says who added them, their role, where to go and by when, in Kinshasa time', () => {
    const email = invitationEmail('en', input);
    expect(email.to).toBe('marie@example.org');
    expect(email.subject).toBe('You have been added to the Component 1 Policy Reform Dashboard');
    expect(email.text).toContain('Hello Marie Example,');
    expect(email.text).toContain('Sample administrator has added you');
    expect(email.text).toContain('Your role is Contributor.');
    expect(email.text).toContain('1. Open the dashboard: https://dashboard.example.org/sign-in');
    expect(email.text).toContain('2. Enter this email address: marie@example.org');
    // 10:00 UTC is 11:00 in Kinshasa.
    expect(email.text).toMatch(/within 48 hours, by 21 Nov 2026,? 11:00 \(Kinshasa time\)/);
    expect(email.html).toContain('<a href="https://dashboard.example.org/sign-in" style=');
  });

  it('holds no link that signs anyone in, and no token', () => {
    for (const lang of ['en', 'fr'] as const) {
      const email = invitationEmail(lang, input);
      for (const body of [email.text, email.html]) {
        expect(body).not.toMatch(/token|auth\/confirm|otp|code=/i);
        // The only other address is the government's emblem at the top, an image and not a link.
        expect(body.match(/https?:\/\/[^\s"<]+/g)?.every((url) => ['https://dashboard.example.org/sign-in', 'https://dashboard.example.org/brand/gov-emblem-white.png'].includes(url))).toBe(true);
      }
    }
  });

  it('is written in French for a French speaker', () => {
    const email = invitationEmail('fr', input);
    expect(email.subject).toContain('tableau de bord');
    expect(email.text).toContain('Bonjour Marie Example,');
    // French as written in the DRC: "endéans" for within, a contributor is a "point focal".
    expect(email.text).toContain('endéans 48 heures');
    expect(email.text).toContain('Point focal');
  });

  it('escapes a name so it cannot add markup to the email', () => {
    const email = invitationEmail('en', { ...input, name: '<b>Bold</b>', inviter: 'A & B' });
    expect(email.html).toContain('&lt;b&gt;Bold&lt;/b&gt;');
    expect(email.html).toContain('A &amp; B');
    expect(email.html).not.toContain('<b>Bold</b>');
  });
});
