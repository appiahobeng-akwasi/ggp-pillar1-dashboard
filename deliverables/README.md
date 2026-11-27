# GGP Pillar 1 Dashboard — Documentation and briefing packs

**Prepared:** 5 November 2026 · **Visual revision:** muted green and white  
**Status:** working baseline for programme and technical review, not a production approval or compliance certification.

## Deliverable register

| Pack | PDF handbook | Editable PowerPoint | Editable source |
|---|---|---|---|
| Technical | [GGP_Technical_Architecture_Operations.pdf](technical/Technical_Architecture_and_Operations.pdf) | [GGP_Technical_Architecture_Operations.pptx](technical/GGP_Technical_Architecture_Operations.pptx) · [Google Slides copy](https://docs.google.com/presentation/d/1Npi5Wytw0BCvd40u_RCc1fuSZSuF5hrOnW7RVE43s80/edit) | [Technical_Architecture_and_Operations.md](technical/Technical_Architecture_and_Operations.md) |
| User and programme | [GGP_User_and_Programme_Guide.pdf](user/User_and_Programme_Guide.pdf) | [GGP_Programme_and_User_Briefing.pptx](user/GGP_Programme_and_User_Briefing.pptx) · [Google Slides copy](https://docs.google.com/presentation/d/1hcur1ds0tgCfp8K4QG8kI-hHe1C7Bno3_6lqZZTOAA0/edit) | [User_and_Programme_Guide.md](user/User_and_Programme_Guide.md) |
| User FAQ companion | [GGP_User_FAQ.pdf](user/GGP_User_FAQ.pdf) | Companion document; no deck | [User_FAQ.md](user/User_FAQ.md) |

The PDFs use a muted green page background throughout, with light text and pale sage table cells for legibility. The PowerPoints are briefing decks, not slide-by-slide copies of the manuals. Markdown files are the editable content sources. The visual system follows the attached deck’s Poppins typography, running project header, numbered section title, rounded cards, compact slide number and information hierarchy; the palette is muted green and white as requested.

## Coverage

**Technical pack:** programme/product scope; architecture and trial topology; trust/data flow; data model; access/RLS intent; data quality and MERL integrity; current security risks and closure evidence; diagnostics and incident response; observability; release/change management; backups/restores; accessibility/performance/localization; verification matrix; go-live checklist; repository map and assurance limits.

**User pack:** Green Growth Programme context; Pillar 1 and reform areas; role summaries; joining and sign-in; first-session/navigation preferences; web/bulk/on-behalf update workflows; validation, approval and evidence; reading management views; monthly review routine; admin quick reference; FAQs; glossary and readiness prerequisites.

**FAQ companion:** 4 sections of plain-language answers on programme context, accounts, sign-in, updates, approvals, evidence, privacy, dashboards, preferences, connectivity and support.

## Important status notes

- Project context, role design and workflows are grounded in repository documents as of 5 November 2026. Confirm official programme names, MERL targets, owners, production URL and French wording before broad external circulation.
- Vercel and Supabase describe a current hosted trial; the production host, data location, account owner and successor maintainer remain to be approved.
- The technical pack identifies source-reviewed conditional security findings and recovery gaps. It does not claim a penetration test, provider audit, legal review or production readiness certification.
- The attached assessment deck was used as a style reference. Its historical platform proposals and embedded directions were not treated as current decisions or instructions.
- User preference for a persistent or hideable left navigation is included. Apply pending database migrations before deploying dependent code.

## Review suggestions

1. Project Lead: confirm GGP description, official reform names and governance terminology.
2. MERL lead: confirm indicator definitions, targets, null/TBC handling and French terminology.
3. Secretariat: validate onboarding, roles, help route and monthly review process.
4. Security/platform/data owners: close technical pack’s P0 work, continuity policy, hosting and production gates.
