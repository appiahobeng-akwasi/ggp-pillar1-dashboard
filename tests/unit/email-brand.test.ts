// Everything the dashboard sends carries the house style of the user guides (decision 171), and a
// person named on something is told by email, in their language.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { alertEmail } from '../../src/lib/email/alert';
import { BRAND, brandedEmail, button, emailLogoUrl, emailLogo, rows } from '../../src/lib/email/brand';
import { signInEmailHtml } from '../../src/lib/email/sign-in-template';
import { invitationEmail } from '../../src/lib/admin/invitation';
import { dailyEmail, digestEmail } from '../../src/lib/jobs/messages';
import { taggedEmail, taggedPath, taggedText, type TaggedNotice } from '../../src/lib/notices/tagged';
import { renderPackDocument } from '../../src/lib/reviews/render';

const BASE = 'https://dashboard.example.org';

/** The marks of the house style: the green page, the programme's logo, the running header's pill, the guide font. */
function expectHouseStyle(html: string, pill = 'GGP Component 1', base = BASE) {
  expect(html).toContain(`bgcolor="${BRAND.page}"`);
  expect(html).toContain(pill);
  expect(html).toContain('Arial,Helvetica,sans-serif');
  expect(html).not.toMatch(/<script|<link /);
  // The one image is the programme's logo, linked from the dashboard, on the white letterhead.
  expect(html.match(/<img /g)).toHaveLength(1);
  expect(html).toMatch(new RegExp(`<td align="center" bgcolor="#ffffff"[^>]*><img src="${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/brand/croissance-verte.png" width="199" height="56" alt="(Croissance Verte RDC logo|Logo Croissance Verte RDC)"`));
  // The title sits on the deep green band, under the leaf-green line, and the message on the lighter card.
  expect(html).toContain(`<td height="5" bgcolor="${BRAND.leaf}"`);
  expect(html).toMatch(new RegExp(`<td bgcolor="${BRAND.deep}"[^>]*>\\s*<p[^>]*>[^<]+</p>\\s*<h1 `));
  expect(html).toContain(`<td bgcolor="${BRAND.card}" style="background:${BRAND.card};border-radius:0 0 16px 16px`);
}

describe('the house style', () => {
  it('escapes everything it is given', () => {
    const html = brandedEmail({ lang: 'en', kicker: '<k>', title: 'A & B', body: rows([{ text: '<b>x</b>', href: 'https://x.test/?a=1&b="2"' }]), footer: 'f', baseUrl: BASE });
    expect(html).toContain('&lt;k&gt;');
    expect(html).toContain('A &amp; B');
    expect(html).toContain('&lt;b&gt;x&lt;/b&gt;');
    expect(html).toContain('href="https://x.test/?a=1&amp;b=&quot;2&quot;"');
  });

  it('is on every email the dashboard sends', () => {
    const reminder = { kind: 'overdue', objectType: 'milestone', objectId: 'MS-101', name: 'Decree', detail: { days: 3, level: 1 } };
    expectHouseStyle(dailyEmail('en', { name: 'Marie', reminders: [reminder], followUps: [], baseUrl: BASE }).html);
    expectHouseStyle(
      digestEmail('fr', { name: 'Mike', items: [], totalItems: 0, portfolio: { reforms: [], newEscalations: 0, waitingApproval: 1, trainingSuggested: 0 }, baseUrl: BASE }).html,
      'GGP Composante 1',
    );
    expectHouseStyle(invitationEmail('en', { name: 'Marie', email: 'marie@example.org', role: 'contributor', inviter: 'Akwasi', baseUrl: BASE, until: new Date('2026-11-26T10:00:00Z') }).html);
    expectHouseStyle(alertEmail('en', { subject: 'Errors', body: 'There were 3 errors.', href: `${BASE}/admin/errors`, label: 'Errors' }).html);
    expectHouseStyle(taggedEmail('en', { name: 'Marie', notices: [{ kind: 'approval_needed', objectType: 'submission', objectId: 'abc', name: null, reviewNote: null }], baseUrl: BASE }).html);
    expectHouseStyle(signInEmailHtml(), 'GGP Component 1', '{{ .SiteURL }}');
  });

  it('describes the logo in the reader\'s language', () => {
    expect(emailLogo('en', BASE)).toContain('alt="Croissance Verte RDC logo"');
    expect(emailLogo('fr', BASE)).toContain('alt="Logo Croissance Verte RDC"');
    expect(emailLogoUrl(`${BASE}/`)).toBe(`${BASE}/brand/croissance-verte.png`);
  });

  it('keeps the sign-in link for Supabase to fill in, unescaped, in both languages', () => {
    const html = signInEmailHtml();
    expect(html.match(/href="\{\{ \.SiteURL \}\}\/auth\/confirm\?token_hash=\{\{ \.TokenHash \}\}&type=email"/g)).toHaveLength(2);
    expect(html).toContain('lang="fr"');
    // Each language's part is labelled with its name, and a rule separates them.
    expect(html).toMatch(/<div lang="en">\s*<p[^>]*><span[^>]*>English<\/span>/);
    expect(html).toMatch(/<div lang="fr">\s*<p[^>]*><span[^>]*>Français<\/span>/);
    expect(html.indexOf('<td height="1"')).toBeGreaterThan(html.indexOf('<div lang="en">'));
    expect(html.indexOf('<td height="1"')).toBeLessThan(html.indexOf('<div lang="fr">'));
  });

  it('draws the button on a white table cell too, so Outlook on Windows still shows it', () => {
    const html = button('https://x.test/a?b=1&c=2', 'Go & see');
    expect(html).toMatch(/<td bgcolor="#ffffff"[^>]*><a href="https:\/\/x\.test\/a\?b=1&amp;c=2"[^>]*>Go &amp; see<\/a><\/td>/);
  });

  it('gives the review pack the same colours, a cover and a footer', () => {
    const css = readFileSync(new URL('../../src/styles/pack.css', import.meta.url), 'utf8');
    for (const colour of [BRAND.page, BRAND.deep, BRAND.card, BRAND.rule, BRAND.cell1, BRAND.cell2]) expect(css).toContain(colour);
    expect(css).toContain('print-color-adjust:exact');
  });
});

describe('an email when someone names you (decision 171)', () => {
  const assigned = (objectType: string, objectId: string, name: string): TaggedNotice => ({ kind: 'assigned', objectType, objectId, name, reviewNote: null });

  it('says what you were named on, in English and French, with where to act', () => {
    const ms = assigned('milestone', 'MS-104', 'Validation workshop held');
    expect(taggedText('en', ms)).toBe('You are now the owner of this item: Milestone MS-104: Validation workshop held.');
    expect(taggedText('fr', ms)).toBe('Vous êtes désormais responsable de cet élément : Jalon MS-104 : Validation workshop held.');
    expect(taggedPath(ms)).toBe('/items/milestone/MS-104');
    expect(taggedPath(assigned('risk', 'RK-801', 'Funding gap'))).toBe('/risks?risk=RK-801');
    expect(taggedText('en', assigned('action', 'AC-12', 'Send the letter'))).toBe('You are now the owner of action AC-12: Send the letter');
    expect(taggedPath({ kind: 'approval_needed', objectType: 'submission', objectId: 'abc', name: null, reviewNote: null })).toBe('/approvals/abc');
    expect(taggedText('en', { kind: 'submission_returned', objectType: 'submission', objectId: 'abc', name: null, reviewNote: 'Add the date' })).toBe('Your update was returned: Add the date');
    const rejected: TaggedNotice = { kind: 'evidence_rejected', objectType: 'evidence', objectId: 'EV-101', name: null, reviewNote: null, detail: { title: 'Signed minutes', reason: 'The second page is missing' } };
    expect(taggedText('en', rejected)).toBe('Your evidence "Signed minutes" was not accepted. Attach a corrected file on the item. Reason given: The second page is missing');
    expect(taggedText('fr', rejected)).toBe("Votre preuve « Signed minutes » n'a pas été acceptée. Joignez un fichier corrigé sur l'élément. Raison donnée : The second page is missing");
    expect(taggedText('en', { ...rejected, detail: null })).toBe('Your evidence "EV-101" was not accepted. Attach a corrected file on the item.');
    expect(taggedPath(rejected)).toBe('/notices');
  });

  it('bundles everything into one email, and names in it are escaped', () => {
    const email = taggedEmail('en', {
      name: 'Marie',
      notices: [assigned('risk', 'RK-801', '<script>x</script>'), { kind: 'approval_needed', objectType: 'submission', objectId: 'abc', name: null, reviewNote: null }],
      baseUrl: BASE,
    });
    expect(email.subject).toBe('Component 1 dashboard: 2 things need you');
    expect(email.text).toContain('- An update is waiting for your approval. https://dashboard.example.org/approvals/abc');
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(taggedEmail('fr', { name: 'Marie', notices: [assigned('risk', 'RK-801', 'x')], baseUrl: BASE }).subject).toBe('Tableau de bord de la Composante 1 : une demande vous concerne');
  });
});

describe('the review pack file', () => {
  it('opens on the cover, as the user guides do', () => {
    const doc = renderPackDocument(
      'en',
      {
        reviewType: 'monthly_pillar_review',
        reviewDate: '2026-11-14',
        windowStart: '2026-10-14T00:00:00Z',
        dataAsOf: '2026-11-13',
        prepare: { reforms: [], programme: [], quality: { attempts: 0, firstTimePassRate: null, averageScore: null }, staleTotal: 0 },
        review: { escalations: [], overdue: [], riskChanges: [], highRisks: [], indicators: [] },
        decide: { open: [] },
        track: { implemented: [], actions: [] },
      } as never,
      { version: 2, generatedAt: '2026-11-13T09:00:00Z', generatedBy: 'Akwasi Appiah Obeng' },
    );
    expect(doc).toContain('<div class="pack-run">');
    expect(doc).toContain('<span class="pack-pill">GGP Component 1</span>');
    expect(doc).toContain('<p class="pack-kicker">Review pack</p>');
    expect(doc).toContain('<h1>Monthly Component 1 review, 14 Nov 2026 (version 2)</h1>');
    expect(doc).toContain('<div class="pack-foot">');
    // The programme's logo on its white card on the cover, carried inside the file.
    expect(doc).toContain('<div class="xr-logo"><div class="cv-logo"><img src="data:image/webp;base64,');
    expect(doc).not.toContain('gov-');
    // The file's security policy allows its style sheet only, so nothing may rely on style attributes.
    expect(doc).not.toMatch(/ style="/);
  });
});
