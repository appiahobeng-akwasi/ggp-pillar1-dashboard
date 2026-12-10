# Compliance drafts

Drafts prepared on 2 December 2026 (decision 198) and updated on 10 December 2026 for Adam Smith
International (ASI) to review. None is published on the dashboard. Each names, in **[brackets]**,
what only ASI (or FCDO, or a local adviser) can confirm. Nothing in them is invented: what the
dashboard holds, where and for how long comes from the code and the hosting set-up.

A one-page institutional ownership and handover decision sheet for the Project Lead and ASI is in
`docs/manuals/sops/institutional-handover-decisions.md`.

| Document | What it is | Who it is for |
|---|---|---|
| `privacy-notice.en.md`, `privacy-notice.fr.md` | What personal data the dashboard holds, why, who handles it, for how long, cookies and rights | Everyone who uses or is named in the dashboard; to publish on the dashboard once confirmed |
| `dpia.md` | Data protection impact assessment: the processing, risks and measures | ASI (and FCDO if asked); internal |
| `accessibility-statement.en.md`, `accessibility-statement.fr.md` | How accessible the dashboard is, what is known not to be, and how to report a problem | Everyone; to publish on the dashboard once confirmed |

## Questions for ASI

1. **Controller and contact.** Who is the data controller (ASI, FCDO, or both), what is TBI's role,
   and what contact (or Data Protection Officer) do the notices name?
2. **Lawful basis.** Legitimate interests or the FCDO contract; and the basis under the DRC Code du
   numérique.
3. **Processors and transfers.** Are data processing agreements in place with Supabase, Vercel,
   Resend and GitHub; and for each US company, a UK Data Privacy Framework listing or an IDTA?
4. **Retention.** How long accounts, emails and notices, error records, programme records and the
   audit trail are kept, including after the programme ends.
5. **DRC law.** Local advice on declaration or authorisation, and on keeping data outside the DRC,
   before handover to counterparts.
6. **Accounts.** Moving GitHub, Vercel, Supabase and the domain to organisation-owned accounts with
   at least two administrators.
7. **Hosting plan.** Moving Supabase from the free plan to one with its own daily backups, as a
   second copy beside the dashboard's daily encrypted export.
8. **Open-source copy.** Written confirmation of whether the code may be published as open source,
   and under which licence and copyright holder (decision 95 made publishing conditional on this;
   decision 96 records the Project Lead's confirmation, not the contract owner's). Until then the
   public copy is private and the dashboard does not say it is open source (decision 199); both can
   be switched back without a code change.
9. **Branding.** An exception from the UK International Development logo, or adding it.
10. **Cyber Essentials, digital spend controls, AI tools.** Whether the contract requires Cyber
    Essentials of the delivery chain; whether the dashboard is under FCDO's digital spend
    thresholds; whether the use of AI tools in building it fits ASI's and FCDO's policies.
11. **Accessibility.** Whether to commission an independent WCAG 2.2 AA audit, and the contact and
    reply time the statement gives.

## Publishing, once confirmed

The privacy notice and the accessibility statement become pages of the dashboard in English and
French, linked from the sign-in page and the footer, with their text in the message catalogues
(CLAUDE.md rule 8). The DPIA stays an internal document, reviewed at least yearly and before
handover.
