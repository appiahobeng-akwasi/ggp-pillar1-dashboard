# Institutional Ownership and Handover Decision Sheet

Prepared 10 December 2026 for Mike Nkongolo (Project Lead) and Adam Smith International (ASI).
Use this one-page sheet to close the remaining governance, hosting, and handover blockers before
wider DRC counterpart rollout and before March 2027 handover.

---

## 1. Four Governance Decisions Required

| # | Decision | Options | Owner | Target date | Recorded decision |
|---|---|---|---|---|---|
| 1 | **Post-March 2027 service owner** | ASI programme team / Named DRC host institution / Managed transition | Mike Nkongolo & ASI | Before UAT | |
| 2 | **Production host and payer** | Stay on Vercel + Supabase paid tier (organisation accounts) / Migrate to partner host | ASI Operations | Before UAT | |
| 3 | **Counterpart write scope (Phase 2)** | Keep read-only institutional views / Enable institution-scoped updates for named focal points | Mike Nkongolo | After 5 French user sessions | |
| 4 | **Data classification and open-source status** | Confirm UK OFFICIAL vs OFFICIAL-SENSITIVE, privacy notice publication, and whether the public repo stays private | ASI Compliance & FCDO SRO | Before counterpart invites | |

---

## 2. Account Ownership and Operational Safety Checklist

Move all infrastructure out of personal accounts and add at least one named backup administrator
with MFA enabled on every service:

| Service | Current state | Required action | Backup admin named | Done |
|---|---|---|---|---|
| **GitHub** (`ggp-pillar1-dashboard`) | Personal account, `main` unprotected | Enable branch protection requiring CI checks before merge; add org/backup admin | | [ ] |
| **Vercel** (`ggpdashboard.org`) | Personal account | Move to programme team; add backup admin; set `SUPPORT_EMAIL` and `CRON_SECRET` | | [ ] |
| **Supabase** (Postgres + Auth + S3) | Free tier (risk of pause, no PITR) | Upgrade to paid plan with Supabase daily backups; add backup admin; create separate staging project | | [ ] |
| **Resend** (`dashboard@ggpdashboard.org`) | Personal account | Add backup admin; verify SPF/DKIM/DMARC records | | [ ] |
| **Domain registrar** (`ggpdashboard.org`) | Personal account | Transfer or share registrar access with ASI/programme ops | | [ ] |
| **External uptime monitor** | None | Add 5-minute HTTPS monitor on `https://ggpdashboard.org/healthz` alerting both admins | | [ ] |
| **Database role split (OQ 39)** | Shared owner role | Provision least-privilege runtime role, read-only backup role, and migration-only admin role | | [ ] |

---

## 3. Backup, Restore Drill and Baseline Attestation

Complete and sign off before opening accounts to government counterparts:

1. **Second off-platform backup copy:** Confirm monthly copy of `backup.tar.gz.gpg` (plus passphrase
   in the programme password manager) is stored outside GitHub under programme control.
2. **Timed restore drill:** Download a recent encrypted backup from `.github/workflows/backup.yml`,
   decrypt with `gpg`, restore into the staging database using `npm run restore`, and record:
   - Drill date: `____-__-__`
   - Executed by (second maintainer): `________________`
   - Restore duration (minutes): `____`
   - Row-count and evidence-file checksum verified: `[ ] Yes`
3. **Live baseline attestation (`B01`, `B03`):**
   - Disposition any rehearsal or test changes through the normal governed workflow (no test text
     in authoritative outputs).
   - Assign named owners with active email addresses to all 5 open risks and priority active
     milestones so automated reminders reach real people.
   - Verify `/admin/health` shows the North Star readiness baseline and `/admin/jobs` shows all
     active scheduled tasks **On schedule**.
4. **Five moderated French user sessions:**
   - Observe 5 real DRC teammates (counterpart viewer, Secretariat, reform lead, contributor, MERL)
     completing the core tasks in French on their own devices and phones before scoping Phase 2.
