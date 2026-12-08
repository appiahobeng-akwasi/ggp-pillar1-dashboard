# Quick guide: using the dashboard

Status: draft. This is the short version. The [user guide](user-guide.md) has every detail, and the [administrator guide](admin-guide.md) covers set-up and access.

**This guide is in the dashboard.** Select **?** at the top, then **How to use the dashboard** (on a phone: your initials, then **How to use the dashboard**). The page is in English and French, and it shows each person only what their role can do. This file is English only. It lists everything, for every role.

When you change this guide, change the page too. Its words are under `help_page` in `src/i18n/en.json` and `src/i18n/fr.json`, and what each role is shown is in `src/lib/help.ts`. The French follows the usage of the DRC (decision 165; glossary in docs/08 v0.8). A Congolese reader has not yet reviewed it.

## 1. Sign in

1. Open the dashboard and enter your email address. Select **Send me a sign-in link**.
2. Open the email "Your sign-in link" and select **Sign in**, then **Sign in** again on the page that opens.
3. Administrators also enter a 6-digit code from an authenticator app on their phone.

There is no password. The link works once and lasts one hour. Only people an administrator has added can sign in.

**Install it as an app.** On a phone, choose **Install app** or **Add to Home Screen** from the browser menu; on a computer, the install icon in the address bar. It opens in its own window.

## 2. Find your way

- **Executive:** where you land after signing in: the overview of every reform.
- **Home page:** the house at the top of every page opens it. A search box with suggestions as you type, the pages your role uses most, every area of the dashboard with its main links, what needs you, and recent activity. The dashboard's name at the top of the left menu opens it too.
- **Left menu, Work:** My items, Approvals, Bulk upload, Reviews.
- **Left menu, Views:** Executive, Portfolio, Pathway, Gantt chart, Connections, Risks, Monitoring & Evaluation, Decisions and actions.
- **Left menu, Admin:** administrators only.
- **Top bar:** search, **EN | FR**, light or dark, the bell for notices, **+** to start something, **?** for help, and your initials for your account and **Sign out**.

## 3. What do you want to do?

| I want to | Where | Who can |
|---|---|---|
| See how the programme is doing | **Executive** | Everyone |
| See where a reform is on its pathway | **Pathway** | Everyone |
| See when each activity and milestone is planned, month by month | **Gantt chart** | Everyone |
| See how the records link, and where a link is missing | **Connections** | Everyone. Gaps are for programme staff |
| See the risks | **Risks** | Everyone. A counterpart sees their reforms only |
| See decisions and follow-up actions | **Decisions and actions** | Everyone. A counterpart sees their reforms only |
| See indicators | **Monitoring & Evaluation** | Programme staff |
| Find one record | Search at the top. Type an ID such as MS-002, or part of a name | Everyone |
| Change one record | Open it from **Pathway** or search. Under **Update this item**, change what has changed. **Send for approval** | Administrators; reform leads and contributors for their reforms |
| Say a record is still right | Open it. **Nothing changed: confirm it is still accurate** | The same people |
| Add one record | **+**, then **Add a record to a reform** | The same people |
| Attach evidence | On the record's update card, **Attach a file** | The same people |
| Approve a change | **Approvals**. Open the update, read **What would change**, then **Approve** or **Return for changes** | Programme administrators; reform leads where *Approves for* is ticked. Never your own change |
| Add a risk | **Risks**, then **Add a risk** | Reform leads and administrators |
| Record a decision | **Decisions and actions**, then **Record a decision** | Reform leads and administrators |
| Change many records at once | **Bulk upload**, with the Excel template | Administrators, Monitoring & Evaluation officers and reform leads |
| Enter an update someone gave you by phone or letter | **For someone else** | Programme administrators |
| Read a review pack | **Reviews** | Programme staff |
| Add a user or change their access | **Admin**, then **Users and access** | Administrators |
| Switch language | **EN | FR** at the top. Your choice is saved | Everyone |

## 4. How a change becomes real

1. You choose who should approve it under **Send to**, then send a change or confirm nothing changed. A message says who it went to.
2. The checks look at it straight away. Red points must be fixed. Amber points lower the quality score. You need 80 out of 100.
3. The person you chose reads it. They approve it, or return it with a note. A programme administrator can step in if they are away.
4. Once approved, the dashboard shows the change. Until then nothing changes.

If the page says **Not sent yet**, it also says what to fix, beside each field. The most common reason today: a milestone that is a decision gate has no **Acceptance criteria**. Say what must be true for it to count as done, then send again.

## 5. What each role sees and does

| Role | Reads | Changes |
|---|---|---|
| Super administrator | Everything | Everything, including users, rule sets and list values |
| Programme administrator | Everything | Sends and approves changes for any reform. Manages users |
| Reform lead | Everything | Sends changes for their reforms. Approves where *Edit and approve* was chosen |
| Contributor | Everything | Sends changes for their reforms. Cannot approve |
| Monitoring & Evaluation officer | Everything | Sends indicator values and evidence. Approves indicator values |
| Viewer (internal) | Everything | Nothing |
| Viewer (government counterpart) | Their reforms only, with institutions named and no person's name | Nothing |

What a counterpart reads is a proposal and waits for the Project Lead's confirmation.

## 6. Adding a user

Go to **Admin**, **Users and access**, **Add a user**. A panel opens on the right. Enter the email and name, then choose:

1. **Institution.** The organisation they belong to, for example BCC or ARCA. It is a label shown beside their name. It does not change what they can see.
2. **Kind of user.** Programme staff, institution, Monitoring & Evaluation officer or administrator.
3. **What they can do, by reform.** One option for each reform: *No access*, *View only*, *Edit* or *Edit and approve*.

| You want them to | Kind of user | By reform |
|---|---|---|
| Work on one reform only | Programme staff | *Edit* on that reform. Leave the others at *View only* |
| Approve changes for a reform | Programme staff | *Edit and approve* on that reform |
| Read everything, change nothing | Programme staff | *View only* everywhere |
| See their own reform only, as an institution | Institution | *View only* on that reform. *No access* on the others |
| Enter and approve indicator values | Monitoring & Evaluation officer | Nothing to choose |
| Manage users and approve for any reform | Programme administrator | Nothing to choose |

Programme staff read every reform, so *No access* is for institutions only. The line under the grid says which role your choices are saved as.

Select **Send invitation**. The person gets an email telling them how to sign in, and has 48 hours to do it for the first time. The list shows **Invited, until** a date. If it reads **Invitation lapsed**, open the person and select **Send the invitation again**.

Give the lowest role that lets the person do their job. An institution with no reform chosen sees no reform at all. To check, open **Users and access** and read the row: institution, role and reforms.

When someone leaves, open them and select **Turn off account**. Nothing they did is deleted.

## 7. If you are stuck

- **?** at the top, then **How to use the dashboard**, is this guide for your own role.
- **?** at the top, then **All the checks, in plain words**, explains every check.
- **My data quality**, under your initials, shows which checks stopped your own updates.
- Ask your programme administrator.
