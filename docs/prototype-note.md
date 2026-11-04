# Pillar 1 Policy Reform Dashboard: prototype note for 13 November 2026

For Mike Nkongolo (Project Lead, Pillar 1). From Akwasi Appiah Obeng.

## What this is

A working prototype of the reform-delivery dashboard. It runs today on a laptop with a local database; it is not hosted anywhere yet. The data is the programme's own, loaded from the Master Data workbook and last confirmed on 29 July 2026, so most items show red as stale or overdue. That is correct, not a fault.

## What works now

- **Sign-in** by a one-time link to any email address; only listed people get in; administrators also use an authenticator app.
- **English and French** everywhere, chosen per person.
- **Updating items** on a phone or computer, with checks as you type, drafts kept on the device, evidence photos made smaller and uploads that resume after a break.
- **Bulk upload** of the Excel template, with a preview of red and amber cells, fixes in place and a downloadable list of problems.
- **Entering updates for someone else**, with how and when they were received; items then show "entered by A for B".
- **Approval** by a second person, with current and proposed values side by side, the quality score and the evidence. Nothing reaches the dashboard without it, and every change is in the audit log.
- **Six management views**: Executive, Portfolio, Pathway, Risk and bottleneck, MERL, and Governance and adaptation. Each loads in about 4 seconds on a phone over a slow 3G connection.
- **Data quality page** for administrators: first-time pass rates, the checks that fail most, time to fix, stale items by owner and every attempt, with training suggestions. Everyone sees their own figures.
- **Reminders and escalations** every day, a summary every Monday and a frozen snapshot each month end, run by scheduled jobs. Overdue items climb the escalation ladder at 1, 7 and 14 days; owners without an account go on the Secretariat's follow-up list.
- **Review packs** for the monthly Pillar 1 review and the QSR, in four parts (Prepare, Review, Decide, Track), saved as fixed versions, printable to PDF and downloadable in English or French.
- **Security and running it**: strict security headers, limits on repeated tries, an error log with alerts, a health check, backups with a restore checked on every change, and a load test (50 people at once, 95% of pages within 0.35 seconds on a laptop).
- **Users and access** for administrators: add people, set roles and reforms, turn accounts off, and reset a lost authenticator app. Every change is in the audit log.

## What is prototype, or not built yet

- No hosting yet. Backups and a tested restore work, but the host's own daily backups come with hosting. Reminder emails work but are caught by a test mailbox; a real email provider is still to be chosen.
- The French text was written during the build and needs a check by a French speaker.
- If RA1's real workstreams are not provided in time, RA1 shows a sample structure, marked "Sample" on every screen.

## How it has been checked

Every change runs about 560 automated checks: every data quality rule passes and fails as it should; each role sees only what it may; the full path from update to approval to audit; and a real browser goes through sign-in, updates, uploads and approvals, including on a slow connection and without JavaScript, and an administrator managing users.

## Decisions needed

| Decision | From | By |
|---|---|---|
| Hosting: where, on whose account, who pays; whether DRC data rules apply | Mike, ASI legal | Hosting talk 6 Nov; decision before UAT in January |
| Who maintains the system after March 2027 | Mike | Before go-live |
| One agreed name for RA2 and RA3, in English and French | Pillar 1 Lead | 13 Nov |
| Year 1 and life-of-programme targets for each indicator | MERL lead | End Nov |
| The readiness scoring method (a proposed method is shown, marked as not agreed) | Mike | 13 Nov |
| RA1 workstreams, deliverables, activities and owners | RA1 lead | 7 Nov |
| Named owners for every open milestone, stage and risk (the system requires one) | Reform leads | 12 Nov for RA1 |
| Who approves for each reform (reform lead, Secretariat, Programme Director) | Mike | Before UAT |
| Whether bulk uploads may leave the ID blank on new items, as the template says (the rules do not yet allow it) | Mike | Before bulk loading |
| Sign-in is by email link, not Google, so no Google Cloud account is needed: confirm | Mike | 13 Nov |
| Which email provider sends reminders from the hosted system, from which address, on whose account | Mike | Before UAT |

The full list is in `docs/07_DECISIONS_AND_OPEN_QUESTIONS.md`.
