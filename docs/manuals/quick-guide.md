# Quick guide: using the dashboard

Status: draft. This is the short version. The [user guide](user-guide.md) has every detail, and the [administrator guide](admin-guide.md) covers set-up and access.

**This guide is in the dashboard.** Select **?** at the top, then **How to use the dashboard** (on a phone: your initials, then **How to use the dashboard**). The page is in English and French, and it shows each person only what their role can do. This file is English only. It lists everything, for every role.

When you change this guide, change the page too. Its words are under `help_page` in `src/i18n/en.json` and `src/i18n/fr.json`, and what each role is shown is in `src/lib/help.ts`. A French speaker has not yet reviewed the French wording.

## 1. Sign in

1. Open the dashboard and enter your email address. Select **Send me a sign-in link**.
2. Open the email "Your sign-in link" and select **Sign in**, then **Sign in** again on the page that opens.
3. Administrators also enter a 6-digit code from an authenticator app on their phone.

There is no password. The link works once and lasts one hour. Only people an administrator has added can sign in.

## 2. Find your way

- **Left menu, Work:** My items, Approvals, Bulk upload, Reviews.
- **Left menu, Views:** Executive, Portfolio, Pathway, Risks, MERL, Governance.
- **Left menu, Admin:** administrators only.
- **Top bar:** search, **EN | FR**, light or dark, the bell for notices, **+** to start something, **?** for help, and your initials for your account and **Sign out**.

## 3. What do you want to do?

| I want to | Where | Who can |
|---|---|---|
| See how the programme is doing | **Executive** | Everyone |
| See where a reform is on its pathway | **Pathway** | Everyone |
| See the risks | **Risks** | Everyone. A counterpart sees their reforms only |
| See decisions and follow-up actions | **Governance** | Everyone. A counterpart sees their reforms only |
| See indicators | **MERL** | Programme staff |
| Find one record | Search at the top. Type an ID such as MS-002, or part of a name | Everyone |
| Change one record | Open it from **Pathway** or search. Under **Update this item**, change what has changed. **Send for approval** | Administrators; reform leads and contributors for their reforms |
| Say a record is still right | Open it. **Nothing changed: confirm it is still accurate** | The same people |
| Add one record | **+**, then **Add a record to a reform** | The same people |
| Attach evidence | On the record's update card, **Attach a file** | The same people |
| Approve a change | **Approvals**. Open the update, read **What would change**, then **Approve** or **Return for changes** | Programme administrators; reform leads where *Approves for* is ticked. Never your own change |
| Add a risk | **Risks**, then **Add a risk** | Reform leads and administrators |
| Record a decision | **Governance**, then **Record a decision** | Reform leads and administrators |
| Change many records at once | **Bulk upload**, with the Excel template | Administrators, MERL officers and reform leads |
| Enter an update someone gave you by phone or letter | **For someone else** | Programme administrators |
| Read a review pack | **Reviews** | Programme staff |
| Add a user or change their access | **Admin**, then **Users and access** | Administrators |
| Switch language | **EN | FR** at the top. Your choice is saved | Everyone |

## 4. How a change becomes real

1. You send a change, or confirm nothing changed.
2. The checks look at it straight away. Red points must be fixed. Amber points lower the quality score. You need 80 out of 100.
3. Someone else who may approve reads it. They approve it, or return it with a note.
4. Once approved, the dashboard shows the change. Until then nothing changes.

If the page says **Not sent yet**, it also says what to fix, beside each field. The most common reason today: a milestone that is a decision gate has no **Acceptance criteria**. Say what must be true for it to count as done, then send again.

## 5. What each role sees and does

| Role | Reads | Changes |
|---|---|---|
| Super administrator | Everything | Everything, including users, rule sets and list values |
| Programme administrator | Everything | Sends and approves changes for any reform. Manages users |
| Reform lead | Everything | Sends changes for their reforms. Approves where *Approves for* is ticked |
| Contributor | Everything | Sends changes for their reforms. Cannot approve |
| MERL officer | Everything | Sends indicator values and evidence. Approves indicator values |
| Viewer (internal) | Everything | Nothing |
| Viewer (government counterpart) | Their reforms only, with institutions named and no person's name | Nothing |

What a counterpart reads is a proposal and waits for the Project Lead's confirmation.

## 6. Adding a user: three choices decide access

Go to **Admin**, **Users and access**, **Add a user**. Enter the name and email, then choose:

1. **Institution.** The organisation they belong to, for example BCC or ARCA. It is a label shown beside their name. It does not change what they can see.
2. **Role.** This decides whether they read only, send changes, or approve. The form lists what each role may do.
3. **Reforms.** Tick *Works on* for each reform they belong to. Tick *Approves for* where a reform lead approves.

| You want them to | Role | Reforms |
|---|---|---|
| Read everything, change nothing | Viewer (internal) | None needed |
| Read their own reform only, as an institution | Viewer (government counterpart) | *Works on* for each reform they may see |
| Send changes for approval | Contributor | *Works on* for each reform they update |
| Send changes and approve other people's | Reform lead | *Works on*, and *Approves for* where they approve |
| Enter and approve indicator values | MERL officer | None needed |
| Manage users and approve for any reform | Programme administrator | None needed |

Give the lowest role that lets the person do their job. A counterpart with no reform ticked sees no reform at all. To check, open **Users and access** and read the row: institution, role and reforms.

When someone leaves, open them and select **Turn off account**. Nothing they did is deleted.

## 7. If you are stuck

- **?** at the top, then **How to use the dashboard**, is this guide for your own role.
- **?** at the top, then **All the checks, in plain words**, explains every check.
- **My data quality**, under your initials, shows which checks stopped your own updates.
- Ask your programme administrator.
