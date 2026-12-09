import { trainingRefresh } from './training-refresh';
// The words of the walkthrough guide, page by page. One task to a page: what the screen is for,
// the screen with its numbered callouts, what each number is, then the steps.
// The facts follow docs/manuals/user-guide.md and admin-guide.md; when those change, change this.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appIcon, cols, fig, flow, h2, installCards, lead, list, note, p, row, steps, table, who, type Page } from './layout';
import { HERE } from './lib';

// The pass mark comes from the rule set, never from the text (CLAUDE.md rule 3).
const PASS = (JSON.parse(readFileSync(join(HERE, '..', '..', '..', '..', 'rules', 'dq_rules.v1.json'), 'utf8')) as { pass_rule: { quality_score_min: number } }).pass_rule.quality_score_min;
if (typeof PASS !== 'number') throw new Error('The rule set has no pass mark.');

const EVERYONE = 'Everyone';
const SENDERS = ['Programme administrators', 'Reform leads and contributors, for their reforms'];
const RECORDERS = ['Programme administrators', 'Reform leads, for their reforms'];
const ADMINS = 'Programme administrators';
const STAFF = 'Programme staff';

const P1 = 'Part 1 · Signing in';
const P2 = 'Part 2 · Finding your way';
const P3 = 'Part 3 · Keeping your items up to date';
const P4 = 'Part 4 · Approving';
const P5 = 'Part 5 · Reading the views';
const P6 = 'Part 6 · Adding records';
const P7 = 'Part 7 · The Secretariat';
const P8 = 'Part 8 · Your account and help';
const P9 = 'Part 9 · Administrators';
const P10 = 'Part 10 · Reference';

export function pages(): Page[] {
  return trainingRefresh([
    {
      part: 'Before you start',
      title: 'About this guide',
      blocks: [
        lead('This guide walks you through the whole dashboard, screen by screen. Follow it from the start on your first day, or go straight to the task you need.'),
        h2('What the dashboard is for'),
        p(
          'The dashboard follows the three reform areas of Component 1 of the Green Growth Programme: <b>RA1 Agricultural Finance</b>, <b>RA2 Agricultural Insurance</b> and <b>RA3 Agricultural Value Chain Professionalisation</b>. For each reform it shows the workstreams, the reform instruments being developed (a law, a decree, a ministerial order, a standard, a framework), their activities and milestones, and the risks, decisions, evidence and indicators around them.',
        ),
        p('It supports the programme’s reviews. It does not take decisions: programme leaders and the governance bodies do.'),
        h2('How to read a page of this guide'),
        cols(
          list([
            'Each page covers one task and shows the real screen.',
            'An <b>orange number</b> on a screen marks something to look at or select. The list under the picture says what each number is.',
            'Words in <b>bold</b> are the words on the screen: a button, a menu or a field.',
            'The line <i>Who can do this</i> names the roles that have the task. If a button is not on your screen, your role does not have it.',
          ]),
          note(
            'About the screens',
            '<p>The screens show the programme’s records as revised on 18 November 2026. IDs and dates in that revision are provisional.</p><p>The people are example accounts made for this guide (Demo Contributor, Demo Reform Lead, Demo Administrator and so on). The updates they type are examples, not programme facts.</p>',
          ),
        ),
        h2('One rule to remember'),
        flow([
          ['You send', 'A change, or a note that nothing changed.'],
          ['The checks run', `Red points must be fixed. Amber points lower the score. You need ${PASS} out of 100.`],
          ['Someone else approves', 'They approve it, or return it with a note. Never your own.'],
          ['The dashboard changes', 'Only now. Until then, nothing changes.'],
        ]),
        p('Every change follows these four steps, whether you type it on screen, upload a workbook or enter it for someone else.'),
      ],
    },

    // ---- Part 1 -----------------------------------------------------------------------------------
    {
      part: P1,
      title: 'Sign in with a link sent to your email',
      blocks: [
        lead('There is no password. You ask for a link, and the link signs you in.'),
        who(EVERYONE),
        fig('01-sign-in', 'The sign-in page.', {
          legend: [
            ['EN | FR.', 'Choose English or French before you start. The moon beside it turns the page dark.'],
            ['Email address.', 'Type the address the programme registered for you. Any service works: Gmail, Yahoo, Outlook or a work address.'],
            ['Send me a sign-in link.', 'The dashboard emails you a link.'],
          ],
        }),
        steps([
          'Open the dashboard and type your email address.',
          'Select <b>Send me a sign-in link</b>.',
          'Open your email. The next page shows what to do there.',
        ]),
        note(
          'Only registered addresses work',
          'If the page says your address is not registered, ask the programme administrator to add you, or use the address they added. A personal address is fine if that is the one registered.',
        ),
      ],
    },
    {
      part: P1,
      title: 'Open the email and finish signing in',
      blocks: [
        lead('The email is called “Your sign-in link”. It is written in English and French.'),
        row(
          fig('02-sign-in-email', 'The sign-in email.', { legend: [['Sign in.', 'Select it. You can open the email on your phone even if you asked on a laptop.']], one: true }),
          fig('03-sign-in-confirm', 'The page the email opens.', { legend: [['Sign in.', 'Select it once more. This second step stops email scanners from using your link before you do.']], one: true }),
        ),
        h2('Good to know'),
        list([
          'The link works <b>once</b> and lasts <b>one hour</b>. If it has expired, ask for a new one and open the newest email.',
          'No email after five minutes? Look in your spam folder, then check the address you typed.',
          'To leave, open the menu under your initials and select <b>Sign out</b>. Do this on any shared computer.',
          'If you do not use the dashboard for 14 days you are signed out and asked for a new link. Administrators are signed out after 24 hours.',
        ]),
        note('Keep the link to yourself', 'A sign-in link is personal. Do not forward it or post it in a group.'),
      ],
    },
    {
      part: P1,
      title: 'Administrators: the second step',
      blocks: [
        lead('Programme administrators and super administrators also confirm with an authenticator app on their phone, for example Google Authenticator or Microsoft Authenticator.'),
        who(ADMINS, 'Super administrators'),
        fig('04-sign-in-mfa', 'The first time, the dashboard asks you to set up your authenticator app.', {
          w: 86,
          legend: [['Start set-up.', 'Shows a code to scan with the app, and a key to type in if you cannot scan.']],
          one: true,
        }),
        cols(
          h2('The first time') + steps(['Select <b>Start set-up</b>.', 'Scan the code with your authenticator app, or type in the key shown.', 'Type the 6-digit code the app shows.']),
          h2('Every time after that') + steps(['Sign in with the email link as usual.', 'Type the newest 6-digit code from the app.']),
        ),
        note(
          'If a code is refused',
          'Wait for the next code: they change every 30 seconds. Check that your phone sets its time automatically. Lost your phone? Ask a super administrator to reset your authenticator app. You set up a new one the next time you sign in. Until you finish this step you cannot see any data.',
        ),
      ],
    },

    // ---- Part 2 -----------------------------------------------------------------------------------
    {
      part: P2,
      title: 'The screen: a menu on the left, a bar at the top',
      blocks: [
        lead('Every page has the same frame. Learn it once and you can find anything.'),
        fig('05-shell', 'The frame of every page, here on My items.', {
          legend: [
            ['Work.', 'What you do: My items, and for some roles Approvals, Bulk upload, For someone else and Reviews.'],
            ['Views.', 'What you read: Executive, Portfolio, Pathway, Gantt chart, Connections, Risks, Monitoring & Evaluation and Decisions and actions.'],
            ['Search.', 'Type an ID such as MS-002, or part of a name. Ctrl + K (Cmd + K on a Mac) or / jumps here.'],
            ['EN | FR.', 'Switches language. Your choice is saved to your profile.'],
            ['Light or dark.', 'The moon turns the site dark. The sun turns it light again.'],
            ['Notices.', 'The bell. A red number says how many you have not read.'],
            ['New (+).', 'Everything you can start: update an item, add a record, and more for some roles.'],
            ['Help (?).', 'The short guide for your role, the keyboard shortcuts and the checks in plain words.'],
            ['Your initials.', 'My account, My data quality and Sign out.'],
          ],
        }),
        p(
          'On tablets and desktops a horizontal pill bar across the top switches directly between your main pages, while the button at the far left hides or shows the full left menu. Each sign-in opens full screen with the menu hidden. While you are new, a <b>Getting started</b> note at the top of the menu shows your next step; administrators also have an <b>Admin</b> group at the bottom.',
        ),
      ],
    },
    {
      part: P2,
      title: 'The three menus and search',
      blocks: [
        row(
          fig('06-new-menu', 'New (+): what you can start.'),
          fig('07-help-menu', 'Help (?): the guide and the shortcuts.'),
          fig('08-account-menu', 'Your initials: account and sign out.'),
        ),
        p(
          'The <b>New</b> menu lists only what your role can start. A contributor sees two entries. A reform lead also sees <b>Add a risk</b>, <b>Record a decision</b> and <b>Upload a workbook</b>. An administrator sees them all.',
        ),
        fig('45-search', 'Search results for “guarantee”.', {
          w: 78,
          legend: [
            ['The search box.', 'Type and press Enter.'],
            ['A result.', 'Select it to open the record. Each row says what kind of record it is and its reform.'],
          ],
        }),
        h2('Keyboard shortcuts'),
        table(
          ['Keys', 'What they do'],
          [
            ['Ctrl + K, or /', 'Jump to search'],
            ['J and K', 'Next and previous update in Approvals'],
            ['Ctrl + Enter', 'Approve the open update'],
            ['Esc', 'Close the panel or menu'],
          ],
          [30, 70],
        ),
      ],
    },
    {
      part: P2,
      title: 'French, the dark theme and your phone',
      blocks: [
        row(
          fig('95-french', 'The same page in French.', { legend: [['EN | FR.', 'Select <b>FR</b>. The page reloads in French and your choice follows you to any device.']], one: true }),
          fig('96-dark', 'The dark theme.', { legend: [['Moon or sun.', 'Your choice is remembered on that device for a year. Printed pages and emails are always light.']], one: true }),
        ),
        p('Dates read 14 Nov 2026 in English and 14 nov. 2026 in French, in Kinshasa time. On your first visit the site follows your browser’s language if it is English or French.'),
        h2('On a phone'),
        row(
          fig('92-phone', 'My items on a phone.'),
          fig('94-phone-menu', 'The menu, opened.'),
          list([
            'The bar at the bottom has <b>My items</b>, <b>Approvals</b> (if you approve), <b>Views</b> and <b>Menu</b>.',
            '<b>Menu</b>, or the icon at the top left, opens the left menu as a drawer.',
            'The language switch, light or dark and <b>How to use the dashboard</b> are under your initials.',
            'Tables turn into stacked rows, and pathway steps run down the screen.',
            'Pages are small on purpose, so they open on a slow line. What you type is kept on the phone until it is sent.',
          ]),
        ),
      ],
    },
    {
      part: P2,
      title: 'Install the dashboard on your phone or computer',
      blocks: [
        who(EVERYONE),
        lead('You can install the dashboard like an app. It gets its own icon on your phone’s home screen or in your computer’s list of apps, and opens in its own window, without the browser’s address bar.'),
        installCards([
          ['Android phone or tablet (Chrome)', ['Open the dashboard in Chrome.', 'Open the menu (⋮) at the top right.', 'Select <b>Install app</b> or <b>Add to home screen</b>, then <b>Install</b>.']],
          ['iPhone or iPad (Safari)', ['Open the dashboard in Safari.', 'Select the share button: a square with an arrow.', 'Select <b>Add to Home Screen</b>, then <b>Add</b>.']],
          ['Computer (Chrome or Edge)', ['Open the dashboard.', 'Select the install icon at the right of the address bar: a screen with an arrow.', 'Select <b>Install</b>. The dashboard opens in its own window and is added to your apps.']],
        ]),
        appIcon('GGP Component 1', 'This is the icon you will see. Open the dashboard from it as you would any other app. The first time, sign in as usual.'),
        h2('What stays the same'),
        list([
          'It is the same dashboard, at the same address, with the same data. There is nothing to download or update: you always have the latest version.',
          'You still sign in with your email, and every change still needs approval.',
          'Nothing you see in the dashboard is kept on the device. With no connection, a short page says you are offline and offers to try again.',
          'To remove it, remove it as you would any app: hold the icon on a phone, or open the app’s menu on a computer and choose to uninstall.',
        ]),
        note('No install option?', 'Use Chrome or Edge on a computer or an Android phone, or Safari on an iPhone or iPad. Some work computers do not allow apps to be installed: keep the dashboard as a bookmark instead.'),
      ],
    },

    // ---- Part 3 -----------------------------------------------------------------------------------
    {
      part: P3,
      title: 'My items: what you are responsible for',
      blocks: [
        lead('Start here. My items lists the open items you update, the most urgent first.'),
        who(EVERYONE),
        fig('10-my-items', 'My items for a contributor with four open items.', {
          legend: [
            ['The ring.', 'Your items by state: overdue, stalled, waiting for approval and up to date. The number in the middle is how many need you now.'],
            ['Four boxes.', 'Overdue, due in 30 days, stalled and waiting for approval. Select a box to show only those items. Select it again to show all.'],
            ['An item.', 'Its reform, name and ID, status, due date with a bar for the time left, rating and the date it was last confirmed. Select it to open it.'],
          ],
          one: true,
        }),
        cols(
          h2('The words') +
            list([
              '<b>Overdue:</b> past its due date and not complete.',
              '<b>Stalled:</b> nobody has confirmed it for over 30 days.',
              '<b>Waiting for approval:</b> sent, not yet approved.',
            ]),
          h2('The order') + p('Overdue items come first, then stalled ones, then by due date. The list shows 20 items a page. <b>Next page</b> under the table shows the rest.') + p('Reform leads and administrators also have <b>My reforms</b> and <b>Exceptions</b> tabs.'),
        ),
      ],
    },
    {
      part: P3,
      title: 'Open an item',
      blocks: [
        lead('Select an item. It opens in a panel on the right, without leaving the list.'),
        fig('11-side-panel', 'An item open in the side panel.', {
          legend: [
            ['Due.', 'The date, a bar for the time left, and how many days are left or late.'],
            ['Update this item.', 'Opens the update card, where you change what has changed.'],
            ['Nothing changed.', 'Confirms the item is still accurate, in one step.'],
            ['Actions.', 'Open the full update card, see the item on its pathway and, for administrators, enter an update for someone else.'],
            ['Activity.', 'Every update sent about the item, and who approved or returned it. The owner, the reform’s leads and administrators see this tab.'],
          ],
        }),
        p(
          'Below the buttons, <b>What is attached</b> lists the evidence linked to the item. Evidence from the source workbooks shows as <b>Pending</b> until a file is attached and validated. Close the panel with the cross or the Esc key.',
        ),
        note('The owner is an institution', 'Readers see the institution responsible for an item. The named person is whoever updates it and gets the reminders.'),
      ],
    },
    {
      part: P3,
      title: 'The update card: what the item says now',
      blocks: [
        lead('The update card opens on its own page, without the menu, so you can concentrate. The cross at the top right takes you back.'),
        who(...SENDERS),
        fig('12-update-card-head', 'The top of the update card for milestone MS-002.', {
          w: 86,
          legend: [
            ['Institutional owner.', 'The institution responsible. Start typing a name, acronym or institution type to see register suggestions, or enter another organisation. Leave blank to inherit the item’s instrument or workstream; the card says where it comes from.'],
            ['Person who updates this.', 'The named person. Reform leads and administrators can change it.'],
            ['Evidence.', 'What is linked to the item today.'],
          ],
          one: true,
        }),
        p('Under these are the fields, in sections you can fold away:'),
        table(
          ['Section', 'What it holds'],
          [
            ['Name and details', 'The name, type, pathway stage and whether it is a decision gate. Closed until you open it.'],
            ['Who is responsible', 'The institutional owner and the person who updates the item.'],
            ['Status and dates', 'Status, a new expected date, and the date completed.'],
            ['Change the planned date', 'Only when the plan itself must move. It needs a reason.'],
            ['Next action and blockers', 'What happens next, what is in the way, and a comment.'],
            ['Evidence', 'Acceptance criteria, confidence in the evidence, and files.'],
          ],
          [30, 70],
        ),
      ],
    },
    {
      part: P3,
      title: 'Change what has changed',
      blocks: [
        lead('Change only what is different. The card checks your update as you type.'),
        fig('13-update-card-form', 'Status changed to At risk, with a new expected date.', {
          w: 92,
          legend: [
            ['The chips.', `One for each field. Green is fine, amber lowers the score, red must be fixed. The line above gives your score so far: you need ${PASS}.`],
            ['Status and dates.', 'Pick the status. If the item will be late, give a <b>New expected date</b>.'],
            ['Send for approval.', 'Always in reach at the bottom of the page.'],
            ['Nothing changed.', 'Use this instead if the item is still accurate.'],
          ],
        }),
        h2('Planned date and expected date'),
        p(
          'The <b>planned date</b> is the plan. The <b>expected date</b> is your forecast. Most of the time you change the forecast. Open <b>Change the planned date</b> only when the plan itself moves, and say why it changes and what it affects. The original date is never lost.',
        ),
        note(
          'An overdue item cannot stay “on track”',
          'If the due date has passed, change the status (for example to Delayed), give a new expected date and say what is blocking it. The card will not send it as it is.',
        ),
      ],
    },
    {
      part: P3,
      title: 'Next action, blockers and evidence',
      blocks: [
        fig('14-update-card-evidence', 'The lower half of the update card.', {
          w: 88,
          legend: [
            ['Next action.', 'Say what will be done, by whom and by when. “Continue work” helps nobody.'],
            ['What is blocking or delaying it.', 'Give enough for a reviewer to act. Leave it empty if nothing is in the way.'],
            ['Acceptance criteria.', 'What must be true for the item to count as done. Expected on instruments and on milestones that are decision gates.'],
            ['Attach a file.', 'Take a photo or choose a file: PDF, JPG, PNG, Word or Excel, up to 10 MB.'],
          ],
        }),
        h2('Attaching evidence'),
        cols(
          list([
            'Give each file a clear title, its type, the date of the document and the institution it came from.',
            'Photos are made smaller on your phone before sending, to save data.',
            'On a poor connection the file carries on from where it stopped.',
          ]),
          list([
            'An item marked <b>Complete</b> needs evidence and the date it was completed.',
            'Word or Excel files with macros are refused.',
            'Do not upload passwords, identity documents or unrelated personal data.',
          ]),
        ),
        p('Evidence files are private. They open through a link that works for one minute, for people allowed to see them.'),
      ],
    },
    {
      part: P3,
      title: 'Send it for approval',
      blocks: [
        lead('Select <b>Send for approval</b>. The checks run again on the server, and the update goes to an approver.'),
        fig('15-update-sent', 'The update has been sent.', {
          w: 84,
          legend: [['Sent for approval.', 'You get a notice when it is approved or returned. Nothing on the dashboard changes until then.']],
          one: true,
        }),
        h2('What happens next'),
        flow([
          ['You sent it', 'It shows as <b>Awaiting approval</b> on My items.'],
          ['The checks passed', `No red points and a score of ${PASS} or more.`],
          ['An approver reads it', 'A reform lead who approves for the reform, or a programme administrator.'],
          ['Approved or returned', 'Approved: the dashboard shows the change. Returned: you get the approver’s note.'],
        ]),
        list([
          'What you type is kept on your phone or computer until it is sent. A dropped connection or a closed page loses nothing.',
          'If the connection fails while sending, the card tries again by itself.',
          'If someone else’s update to the same item is approved first, yours is returned so you can check it against the new version.',
        ]),
      ],
    },
    {
      part: P3,
      title: 'When the checks stop your update',
      blocks: [
        lead('If needed details are empty, choose <b>Fill them in</b> in the warning. Sending anyway does not bypass the checks: a refusal says <b>Not sent yet</b> and shows what to fix beside the fields.'),
        fig('16-update-stopped', 'An item marked Complete with no completion date and no evidence.', {
          w: 88,
          legend: [
            ['Not sent yet.', `The banner gives the score and the blocking findings; ${PASS} is needed and red findings must be fixed.`],
            ['What to fix.', 'In plain words. Here: attach the evidence and give the date completed.'],
            ['An amber chip.', 'A point that lowers the score without stopping the update. Here the milestone has no acceptance criteria.'],
          ],
          one: true,
        }),
        cols(
          h2('Red points') + p('They must be fixed before the update can be sent. Fix them and select <b>Send for approval</b> again.'),
          h2('Amber points') + p(`They lower the quality score. Several together can take you under ${PASS}, and then the update is not sent.`),
        ),
        note(
          'To read any check in plain words',
          'Select <b>?</b> at the top, then <b>All the checks, in plain words</b>. A rule number shown anywhere in the dashboard, such as B09, opens that rule. <b>My data quality</b>, under your initials, shows which checks stop your own updates most.',
        ),
      ],
    },
    {
      part: P3,
      title: 'Nothing changed? Confirm it',
      blocks: [
        lead('If an item is still accurate, say so. It takes one step and stops the item from showing as out of date.'),
        row(
          fig('17-nothing-changed', 'After selecting Nothing changed.', { legend: [['Sent for approval.', 'A confirmation goes to the approver like any update.']], one: true }),
          h2('How') +
            steps(['Open the item from <b>My items</b>.', 'Select <b>Nothing changed: confirm it is still accurate</b>, in the panel or on the card.']) +
            p('Do not invent a change to make an item look current. A confirmation is the honest update.'),
        ),
        fig('18-my-items-waiting', 'My items after one update, one confirmation and one update the checks stopped.', {
          w: 72,
          legend: [
            ['Needs your action.', 'What is waiting for you, each with one button. Here the checks stopped one update: select <b>Fix</b>.'],
            ['Waiting for approval.', 'Two items are with the approver.'],
            ['Awaiting approval.', 'The label on each item that has been sent.'],
          ],
          one: true,
        }),
      ],
    },
    {
      part: P3,
      title: 'When an update comes back',
      blocks: [
        lead('An approver cannot edit your update. If something needs fixing they return it with a note.'),
        row(
          fig('24-my-items-returned', 'My items after a return.', {
            legend: [
              ['The bell.', 'A red number: you have notices to read.'],
              ['Needs your action.', '<b>Updates returned to you</b>. Select <b>Fix</b>.'],
            ],
            one: true,
          }),
          fig('25-update-returned', 'The card shows the approver’s note.', {
            legend: [
              ['Returned for changes.', 'The note, in the approver’s words.'],
              ['Send for approval.', 'Fix what the note asks, then send again.'],
            ],
            one: true,
          }),
        ),
        fig('26-notices', 'Notices: one update approved, one returned.', { w: 82 }),
        h2('What sends you a notice'),
        cols(
          list(['Your update is approved or returned.', 'An update is waiting for your approval.', 'An item is due in 3 days.', 'An item is 1, 7 or 14 days overdue.']),
          list(['An item has not been confirmed for 30 days, then weekly.', 'A risk you own is past its review date.', 'Every Monday, a summary of your open items.']),
        ),
        p('Reminders also come by email when the administrator has turned email on: at most one a day. To stop the daily email, open <b>My account</b>.'),
      ],
    },

    // ---- Part 4 -----------------------------------------------------------------------------------
    {
      part: P4,
      title: 'Approvals: what is waiting for you',
      blocks: [
        lead('Approvals lists the updates you may approve. Never your own, and never one entered for you.'),
        who(ADMINS, 'Reform leads who approve for the reform', 'Monitoring & Evaluation officers, for indicator values'),
        fig('20-approvals', 'Approvals for the RA1 reform lead.', {
          legend: [
            ['Approvals.', 'The red number says how many updates wait for you.'],
            ['The list.', 'Grouped by who sent them, oldest first. Each shows the item, its reform, how it was sent and how long it has waited.'],
            ['Updates to review.', '<b>Start with the oldest</b> opens the first one.'],
            ['Confirmations.', '“Nothing changed” notes can be approved together.'],
          ],
        }),
        note('Nothing is approved automatically', 'The checks only say what they found. A person always decides. A waiting time turns red after a week.'),
        h2('What to check before you approve'),
        list([
          'Does the change match what you know of the item?',
          'Is the next action specific, with a date?',
          'If it is marked complete, does the evidence show it?',
          'Is it within the reform you look after?',
        ]),
      ],
    },
    {
      part: P4,
      title: 'Read an update',
      blocks: [
        lead('Open an update from the list. The middle of the page says what would change.'),
        fig('21-approval-detail', 'An update to milestone MS-002, ready to decide.', {
          legend: [
            ['The checks.', 'Green when they passed, amber when there are points to look at, red when there is a problem. The quality score is shown.'],
            ['What would change.', 'Each field with its value now and the value proposed. A new record shows all its values.'],
            ['Files.', 'Evidence, proof of an instruction, or the original upload. <b>Show preview</b> loads a photo only when you ask, to save data.'],
            ['The decision bar.', 'Return for changes, Add a note, Approve. The arrows move to the previous and next update.'],
          ],
        }),
        p('The line under the title says who sent the update, when, and how: the update card, a bulk upload, or entered for someone else.'),
        note(
          'The dashboard checks again when you approve',
          'If the record changed after the update was sent, the dashboard says what changed and approves nothing. Return the update so it can be redone.',
        ),
      ],
    },
    {
      part: P4,
      title: 'Approve, or return with a note',
      blocks: [
        row(
          fig('22-approval-return', 'Returning an update.', {
            legend: [
              ['What needs fixing.', 'Required. Write what to change, plainly.'],
              ['Return with this note.', 'The sender is told, with your note.'],
              ['Approve.', 'Or Ctrl + Enter. <b>Add a note</b> first if you want to.'],
            ],
            one: true,
          }),
          h2('To approve') +
            steps(['Read <b>What would change</b> and open the files.', 'Select <b>Approve</b>. The change is applied and the sender gets a notice.', 'The next update opens straight away.']) +
            h2('To return') +
            steps(['Select <b>Return for changes</b>.', 'Write what needs fixing.', 'Select <b>Return with this note</b>.']),
        ),
        fig('23-approval-confirmations', 'Approving confirmations together.', {
          w: 84,
          legend: [
            ['Confirmations.', 'The tab for “nothing changed” notes.'],
            ['The list.', 'Each one says its item is still accurate. Untick any you want to open first.'],
            ['Approve the selected confirmations.', 'Approves all the ticked ones at once.'],
          ],
          one: true,
        }),
        p('Super administrators approve only in an emergency: open <b>Note and break-glass</b>, tick break-glass and give a reason. The reason is recorded.'),
      ],
    },

    // ---- Part 5 -----------------------------------------------------------------------------------
    {
      part: P5,
      title: 'Executive: how the programme is doing',
      blocks: [
        lead('Executive is the overview, and the page you land on after signing in. It answers: what has moved, what is late, and what needs a decision?'),
        who(EVERYONE),
        fig('30-executive', 'The top of the Executive view.', {
          w: 86,
          legend: [
            ['Latest confirmed update.', 'The last day anyone confirmed a milestone or had an update approved. It is not today\'s date.'],
            ['Filters.', 'Reform, workstream, reform stage, milestone status, institutional owner and reporting period. Select <b>Apply</b>. They change everything below.'],
            ['Tiles.', 'Reforms tracked, open high risks, milestones due in 30 days, milestones overdue, decisions pending, and overall progress as a ring. Select a tile to go to its records.'],
            ['Reform progress.', 'One row per reform: its rating, the share of milestones completed, where it is on the seven pathway stages, and a link to its pathway.'],
          ],
        }),
        note(
          'What the numbers mean',
          '<p><b>Progress</b> is the milestones completed divided by all milestones counted. Every milestone counts the same. A <b>high risk</b> scores 15 or more (likelihood times impact) and is not closed. A green rating is a management signal from the data and the rules. It is not proof that a reform has succeeded.</p>',
        ),
      ],
    },
    {
      part: P5,
      title: 'Executive: delivery, attention and what is next',
      blocks: [
        fig('31-executive-lower', 'Further down the Executive view.', {
          w: 88,
          legend: [
            ['Milestone delivery (by reform).', 'Milestones due, overdue, completed and stalled, for each reform. Programme-wide milestones have their own row.'],
            ['Requires management attention.', 'The open high risks and the pending decisions, up to five of each. Select an ID to open the record.'],
            ['Milestones overdue and next due.', 'The longest overdue first, then the soonest due. Each row names the institution and counts the days.'],
          ],
          one: true,
        }),
        p(
          'Below these are <b>Key management actions</b> (open actions, overdue first) and the <b>Update quality score, by month</b>. Programme staff also see the Programme Director’s list while any item is on it: items 14 days or more overdue.',
        ),
        cols(
          h2('Fold a panel away') + p('Select a panel’s green heading to fold it. <b>Expand all</b> and <b>Collapse all</b> are above the first panel. Your choice is remembered.'),
          h2('Open a record') + p('Select any underlined ID, such as MS-002. It opens the record, with its owner, dates, evidence and last update.'),
        ),
      ],
    },
    {
      part: P5,
      title: 'Pathway: where each reform is',
      blocks: [
        lead('Pathway shows each reform’s journey through seven stages, from <b>Problem identified</b> to <b>Implementation</b>, and what it is developing.'),
        who(EVERYONE),
        fig('32-pathway', 'Pathway for RA1, Agricultural Finance.', {
          w: 78,
          legend: [
            ['All, RA1, RA2, RA3.', 'Pick one reform, or see all three. Filters for rating, status and institutional owner are on the right.'],
            ['The reform’s details.', 'Its lead institutions and scope note. <b>Edit reform details</b> sends a change for approval.'],
            ['Stages.', 'Seven numbered steps with dates. A stage in progress gets a card. The line runs to the furthest stage reached; a stage on the way still recorded as not started says <b>Not marked done</b>, with a note below.'],
            ['Reform instruments.', 'What the reform is developing, by workstream: the institution that owns each one, the stage it has reached, milestones complete, and the next milestone.'],
          ],
        }),
        p(
          'The seven small marks beside an instrument are its stages: a filled disc is done, a ring with a dot is under way, a hollow ring is planned, a dash means no milestone. Nobody types the stage. It is worked out from the instrument’s milestones and changes when a milestone’s update is approved.',
        ),
      ],
    },
    {
      part: P5,
      title: 'Pathway: a stage, and the items under an instrument',
      blocks: [
        row(
          fig('33-pathway-stage', 'A stage, opened.', {
            legend: [
              ['Stage gate.', 'Five checks on whether the reform is ready to leave the stage. Programme staff see them.'],
              ['Record the gate decision.', 'Go, hold or stop, with who decided and why. For reform leads and administrators. It goes for approval.'],
            ],
            one: true,
          }),
          fig('34-pathway-items', 'Workstreams, instruments, activities and milestones.', {
            legend: [
              ['A folder.', 'Workstreams and instruments open and close like folders.'],
              ['The ⋯ menu.', '<b>Update</b> opens the item’s update card.'],
              ['Add a milestone.', 'Adds one under this instrument.'],
            ],
            one: true,
          }),
        ),
        h2('The five stage gate checks'),
        list([
          'The stage’s evidence is validated.',
          'The reform’s risks are reviewed: no open risk is past its review date.',
          'Every open item has a named owner.',
          'The next stage has a named responsible person.',
          'The gate decision is recorded.',
        ]),
        p('Stages must be completed in order. Open a stage to attach stage evidence (a file or web link) directly on screen, record the gate decision, clear missing requirements and send progression for approval. Requirements are checked again when approved.'),
        p('<b>Gantt chart</b> shows the same items month by month: activities as bars from start to due date, milestones as diamonds, and a line for today. Choose a reform at the top, or the programme-wide milestones.'),
        note('Ratings always carry their name', 'Blue is complete, green on track, amber at risk, red off track or stalled, grey not started. Colour is never the only signal.'),
      ],
    },
    {
      part: P5,
      title: 'Risks and bottlenecks',
      blocks: [
        lead('Risks answers: what could stop delivery?'),
        who(EVERYONE, 'A counterpart sees their reforms only'),
        fig('35-risks', 'The risk register.', {
          w: 68,
          legend: [
            ['Add a risk.', 'For reform leads and administrators.'],
            ['Four tiles.', 'Open risks that are high (15 and over), medium (8 to 14) and low (under 8), and reviews overdue.'],
            ['Three tabs.', 'Register, Heatmap and Bottlenecks.'],
            ['A risk.', 'Its ID, category and reforms, the score before and after mitigation, the owner and the review date. Select it to open it.'],
          ],
        }),
        row(
          fig('36-risk-panel', 'A risk, opened.', { legend: [['Update.', 'Change what has changed and send it for approval.']], one: true }),
          fig('37-risk-heatmap', 'The heatmap.'),
        ),
        p(
          'On the <b>Heatmap</b>, likelihood rises upwards and impact to the right. Switch between <b>Inherent risk</b> and <b>Residual risk</b>. Select a square to list its risks. <b>Bottlenecks</b> lists the items that are blocked or overdue, by owner and by institution.',
        ),
      ],
    },
    {
      part: P5,
      title: 'Monitoring & Evaluation: indicators and learning',
      blocks: [
        lead('Monitoring & Evaluation answers: what are we achieving and learning?'),
        who(STAFF),
        fig('38-merl', 'The indicators.', {
          w: 70,
          legend: [
            ['Four tiles.', 'How many indicators there are, how many have an approved number, how many have reached their Year 1 target, and how many wait for a number.'],
            ['Three tabs.', 'Indicators, Breakdowns and Learning log.'],
            ['An indicator.', 'Its code and name, the Year 1 target, the latest approved value with its date and confidence, and progress towards the target. Select it for more.'],
          ],
          one: true,
        }),
        row(
          fig('39-merl-indicator', 'An indicator, opened.'),
          fig('40-merl-breakdowns', 'Breakdowns, on one scale.'),
        ),
        note(
          'Blank does not mean zero',
          'An indicator with no approved number shows “No approved value yet”. A note, TBC or N/A is not a number either. The life-of-programme target shows only once it is confirmed. Until then, read the Year 1 target.',
        ),
      ],
    },
    {
      part: P5,
      title: 'Decisions and actions, and Portfolio',
      blocks: [
        who(EVERYONE + ' for Decisions and actions (a counterpart sees their reforms only)', STAFF + ' for Portfolio'),
        fig('41-governance', 'Decisions and actions: the decision log.', {
          w: 70,
          legend: [
            ['Record a decision.', 'For reform leads and administrators.'],
            ['Four tiles.', 'Open decisions, follow-ups overdue, adaptations approved and the next review.'],
            ['Five tabs.', 'Decisions, Follow-up actions, Adaptations, Who does what and Reviews.'],
          ],
          one: true,
        }),
        p('The list opens on open decisions. Choose a decision status and select <b>Apply</b> to see implemented, closed or cancelled ones. Select a decision to read why it was taken, the tier, the follow-up and its owner.'),
        row(
          fig('42-governance-actions', 'Follow-up actions: what was agreed, who owns it, when it is due.'),
          fig('44-portfolio', 'Portfolio: readiness, and what each reform delivers and needs.'),
        ),
        p(
          '<b>Portfolio</b> shows each reform’s readiness once an assessment is recorded, then the outcome indicators it contributes to, the risks that constrain it and its stakeholders. The readiness score uses a proposed method that is not yet agreed. The page says so.',
        ),
      ],
    },

    // ---- Part 6 -----------------------------------------------------------------------------------
    {
      part: P6,
      title: 'Add one record to a reform',
      blocks: [
        lead('You do not need a workbook to add one workstream, instrument, activity or milestone.'),
        who(...SENDERS),
        fig('50-add-record', 'Adding a milestone to RA1.', {
          w: 72,
          legend: [
            ['The kind of record.', 'Workstream, Deliverable (a reform instrument), Activity or Milestone.'],
            ['Where it belongs.', 'You are offered only the reforms you work on, and their workstreams and instruments.'],
            ['Name.', 'Required. Fill in what else you know.'],
            ['Institutional owner.', 'Leave it empty if the workstream or instrument above already names one.'],
          ],
        }),
        steps([
          'Select <b>+</b> at the top, then <b>Add a record to a reform</b>. Or use the <b>Add</b> links on a reform’s own Pathway view, where the record will sit.',
          'Choose the kind of record and check <b>Where it belongs</b>.',
          'Give it a name. A new record starts as <b>Not started</b>.',
          'Select <b>Send for approval</b> at the bottom of the form.',
        ]),
        note(
          'You do not type an ID',
          'The system gives the record its ID when it is approved. It then appears on Pathway. Every open record needs an owner: an institution or a named person.',
        ),
      ],
    },
    {
      part: P6,
      title: 'Add a risk',
      blocks: [
        who(...RECORDERS),
        row(
          fig('52-add-risk', 'The risk: what and whose.', {
            legend: [
              ['Reforms it concerns.', 'Tick at least one. Administrators can leave all unticked for a programme-wide risk.'],
              ['Description.', 'What could go wrong.'],
              ['Category, owner, status.', 'A risk needs a named person as its owner.'],
            ],
            one: true,
          }),
          fig('53-add-risk-lower', 'How serious, and what is done.', {
            legend: [
              ['Likelihood and impact.', 'From 1 to 5, before and after mitigation.'],
              ['What is done about it.', 'Mitigation, trigger, treatment and the next review date.'],
              ['Send for approval.', ''],
            ],
            one: true,
          }),
        ),
        steps([
          'On <b>Risks</b>, select <b>Add a risk</b>. Or select <b>+</b> at the top, then <b>Add a risk</b>.',
          'Tick the reforms, describe the risk and pick its category, owner and status.',
          'Score how likely it is and how serious it would be.',
          'Say what is done about it and when it is next reviewed.',
          'Select <b>Send for approval</b>.',
        ]),
        p('The score is likelihood times impact. To update a risk later, open it on <b>Risks</b> and select <b>Update</b> in the panel. To change which reforms a risk concerns, ask the Secretariat.'),
      ],
    },
    {
      part: P6,
      title: 'Record a decision',
      blocks: [
        who(...RECORDERS),
        row(
          fig('54-record-decision', 'The decision.', {
            legend: [
              ['Reforms it concerns.', 'Tick the reforms.'],
              ['The decision.', 'What was decided, the date and the type. Add the forum, who decided and why if you know them.'],
            ],
            one: true,
          }),
          fig('55-record-decision-lower', 'The follow-up.', {
            legend: [
              ['Main follow-up.', 'Who does what, by when.'],
              ['More follow-up actions.', 'Each needs an owner.'],
              ['Add another action.', 'Up to 10.'],
            ],
            one: true,
          }),
        ),
        steps([
          'On <b>Decisions and actions</b>, select <b>Record a decision</b>. Or select <b>+</b> at the top, then <b>Record a decision</b>.',
          'Tick the reforms. Write what was decided, the date and the type of decision.',
          'Under <b>Main follow-up</b>, say who does what, by when. A decision without a follow-up loses quality score.',
          'Select <b>Send for approval</b>.',
        ]),
        p('Once approved, the decision shows on <b>Decisions and actions</b> under <b>Decisions</b>, and its actions under <b>Follow-up actions</b>. A decision cannot be changed on screen once recorded.'),
      ],
    },
    {
      part: P6,
      title: 'Change a reform’s own details',
      blocks: [
        who(...SENDERS),
        row(
          fig('56-reform-details', 'The details of RA1.', {
            legend: [
              ['The fields.', 'Name in English, name in French, lead institutions and scope note.'],
              ['Send for approval.', 'Only what you changed goes to the approver.'],
            ],
            one: true,
          }),
          steps([
            'Open <b>Pathway</b> and select the reform’s code at the top.',
            'Select <b>Edit reform details</b>.',
            'Change what has changed.',
            'Select <b>Send for approval</b>.',
          ]) + p('A reform’s code, stage and rating are never typed. The stage comes from its stage records and the rating is worked out. A new reform cannot be added on screen: the programme’s scope fixes the three reforms.'),
        ),
        h2('What you can do on screen, and what still needs a workbook'),
        table(
          ['Record', 'Add one on screen', 'Change one on screen', 'Still needs the workbook or the Secretariat'],
          [
            ['Workstream, instrument, activity, milestone', 'Yes', 'Yes, every field', 'Moving it to another parent; a programme-wide milestone'],
            ['Risk', 'Yes', 'Yes', 'Changing which reforms it concerns'],
            ['Decision', 'Yes, with its follow-up actions', 'No', 'Changing a decision once recorded'],
            ['Action', 'Only with a new decision', 'No', 'An action on its own; marking one done'],
            ['Evidence', 'A file, on an update card', 'No', 'Evidence that is a web link; its title or type'],
            ['Stage record', 'No', 'No. The stage panel records a go, hold or stop decision', 'Everything else'],
            ['Indicator value', 'No', 'No', 'Everything'],
          ],
          [26, 20, 22, 32],
        ),
      ],
    },

    // ---- Part 7 -----------------------------------------------------------------------------------
    {
      part: P7,
      title: 'Bulk upload: many records at once',
      blocks: [
        lead('The Excel template is for large batches. To change or add one record, use the update card or <b>New</b> instead.'),
        who(ADMINS, 'Monitoring & Evaluation officers', 'Reform leads'),
        fig('60-bulk-upload', 'The upload page.', {
          w: 80,
          legend: [
            ['Download the template.', 'The dashboard gives you version 1.1.0. Older copies are refused.'],
            ['The file.', 'Excel (.xlsx) or CSV, up to 5 MB.'],
            ['Upload and check.', 'The file is checked straight away.'],
          ],
          one: true,
        }),
        h2('Filling the template'),
        cols(
          list([
            'Fill only the sheets you need.',
            'Yellow cells are yours to fill in. Grey cells are locked, and so are the sheets.',
            'Pick values from the drop-down lists. Type dates as dates. Do not use formulas.',
          ]),
          list([
            'To update an item, give its ID and only the cells that change. <b>A blank cell leaves the stored value as it is.</b>',
            'Every open item needs an owner. In template 1.1.0 that is a person, by email address in <b>owner_email</b>.',
          ]),
        ),
        note('For now, new items in an upload need an ID', 'The template says to leave the ID blank on a new workstream, deliverable, activity or action, but the checks do not yet allow it. To add a record without an ID, add it on screen.'),
      ],
    },
    {
      part: P7,
      title: 'Bulk upload: fix what the preview shows',
      blocks: [
        lead('After the upload you see a preview. Nothing has changed on the dashboard yet.'),
        fig('61-bulk-preview', 'A file with two rows: one passes, one has a status the lists do not have.', {
          w: 76,
          legend: [
            ['The summary.', `Whether the file passed, its quality score (${PASS} is needed) and how many cells are red and amber.`],
            ['Rows to fix.', '<b>Show them</b> jumps to the rows.'],
            ['Two ways out.', '<b>Download the list of problems (CSV)</b> to work through in Excel, or <b>Upload a corrected file</b>.'],
            ['A problem.', 'Red cells must be fixed. Amber cells lower the score. The message is in the Problems column, with the rule’s number.'],
            ['Save fixes and check again.', 'Fix cells right here, then check again.'],
          ],
        }),
        p(
          `When there are no red cells and the score is ${PASS} or more, the upload goes to the approver as one package. In an upload by the Secretariat, each row is recorded as entered for the person named in <b>reported_by_email</b>, and that person is told. Nobody named on a row can approve the file.`,
        ),
      ],
    },
    {
      part: P7,
      title: 'Convert a work plan',
      blocks: [
        lead('Turn a partner’s work plan, in the programme’s Excel template, into a filled bulk upload file.'),
        who('Super administrators', ADMINS, 'Monitoring & Evaluation officers', 'Reform leads'),
        steps([
          'Open <b>Bulk upload</b>. Under <b>Get your template</b>, follow the work plan link to open <b>Convert a work plan</b>.',
          'Choose the workbook under <b>Work plan file (.xlsx)</b>. If every row with an empty <b>Livrable</b> cell belongs to the same deliverable, choose it under <b>Deliverable for rows with an empty Livrable column</b>. A filled <b>Livrable</b> cell must give the deliverable’s ID or its exact name.',
          'Select <b>Convert</b>. The download uses bulk upload template 1.2.0. It opens on <b>Work_plan_check</b>, which shows what happened to each row and what to fill in.',
          'Make the changes it asks for in <b>Activities</b> and <b>Milestones</b>. Fill in missing deliverables and IDs. For a missing owner, give the person’s registered email in <b>owner_email</b> or the institution that owns the item in <b>owner_institution</b>. For a new milestone, choose <b>milestone_type</b> and <b>pathway_stage</b>. Fix flagged dates. For an item at 100 %, put the completion date in <b>actual_date</b> and make sure it has evidence.',
          'Save the file and upload it through <b>Bulk upload</b>. The <b>Work_plan_check</b> sheet can stay in the file. Fix any problems the checks find. Someone else must approve the file before the dashboard changes.',
        ]),
        p('The converter reads the <b>Calendrier</b> sheet. A row with an activity name and the same start and end date becomes a milestone. Other named rows become activities. Rows without an activity name are skipped.'),
        p('Next month, keep the same names, deliverables and item types to update the same items. Read <b>On the dashboard but not in the work plan</b>, especially if the partner renamed an activity. Converting changes nothing on the dashboard.'),
      ],
    },
    {
      part: P7,
      title: 'Enter an update for someone else',
      blocks: [
        lead('Use this when someone gives you an update by phone, WhatsApp, in a meeting or by letter, and does not enter it themselves.'),
        who(ADMINS + ' (the Secretariat)'),
        fig('63-on-behalf', 'Choosing the person.', {
          w: 80,
          legend: [
            ['For someone else.', 'In the left menu, under Work.'],
            ['Person.', 'Everyone who owns items, including people who do not sign in.'],
            ['Show their items.', 'Their open items are listed, overdue first.'],
            ['An item.', 'Select it to open its update card.'],
          ],
        }),
        row(
          fig('64-on-behalf-card', 'The card says who the update is for.', {
            legend: [
              ['How you received it, and when.', 'Required.'],
              ['Note.', 'Optional.'],
              ['Proof of the instruction.', 'Optional: a photo of the minute or a screenshot of the message. It is for the approver. It is not evidence that the work was done.'],
            ],
            one: true,
          }),
          steps(['Choose the person and open the item.', 'Say how you received the update, and when.', 'Fill in the update as usual.', 'Select <b>Send for approval</b>.']) +
            p('The update goes through the same checks and approval. The person is told an update was entered for them, so they can say if it is wrong. Once approved, the item shows “entered by you for them”. They cannot approve it themselves.'),
        ),
      ],
    },
    {
      part: P7,
      title: 'Review packs',
      blocks: [
        lead('A review pack gathers what a review needs, as the data stood on the day it was prepared.'),
        who(ADMINS + ' prepare packs', STAFF + ' read them'),
        fig('65-reviews', 'Preparing a pack.', {
          w: 57,
          legend: [
            ['Review, and review date.', 'The monthly Component 1 review or the Quarterly Strategy Review.'],
            ['Prepare the pack.', 'Preparing again makes a new version. Earlier versions stay as they were.'],
          ],
          one: true,
        }),
        fig('66-review-pack', 'A prepared pack.', {
          w: 57,
          legend: [
            ['Pack prepared.', 'It is saved as a numbered version.'],
            ['Print or save as PDF, Download the file.', 'A printable copy, or a copy to keep or email.'],
            ['Four parts.', 'Prepare, Review, Decide and Track. Read it in your language.'],
          ],
          one: true,
        }),
        p(
          'Prepare the pack after the monthly cut-off, two working days before the review. In part 2, <b>Exceptions</b> lists what needs a decision rather than a report: open items with no named owner, items beyond tolerance, planned dates changed since the last review, and the stage gate checks.',
        ),
      ],
    },

    // ---- Part 8 -----------------------------------------------------------------------------------
    {
      part: P8,
      title: 'My account',
      blocks: [
        lead('Select your initials at the top right, then <b>My account</b>.'),
        who(EVERYONE),
        fig('70-account', 'My account.', {
          w: 84,
          legend: [
            ['Profile.', 'What the programme has on record for you, with the reforms you work on. Ask a programme administrator to change any of it.'],
            ['Preferences.', 'Your language, and whether you get the daily email. Select <b>Save preferences</b>.'],
            ['Sign-in and security.', 'How you sign in, whether two-step sign-in is on for you, when you last signed in, and <b>Sign out</b>.'],
          ],
          one: true,
        }),
        note('Signing out ends your session everywhere', 'On a shared computer nobody can carry on as you. Changes you typed but did not send are cleared from that browser.'),
      ],
    },
    {
      part: P8,
      title: 'My data quality, the checks and the guide in the dashboard',
      blocks: [
        row(
          fig('71-my-data-quality', 'My data quality.'),
          h2('My data quality') +
            p(`Under your initials. It shows how your own updates did in the checks: your average score against the pass mark of ${PASS}, how often they passed first time, your attempts, and the checks that stopped you most.`) +
            p('Only you and the administrators can see these figures. They are there to help you send cleaner updates, not to rate you.'),
        ),
        row(
          fig('72-rules', 'The checks, in plain words.', { legend: [['Search.', 'By a rule’s number, such as B09, or by words.']], one: true }),
          fig('73-help', 'How to use the dashboard.', {
            legend: [
              ['Your role.', 'The page shows what your role can do.'],
              ['On this page.', 'Jump to a section.'],
            ],
            one: true,
          }),
        ),
        p(
          'Both pages are under <b>?</b> at the top. <b>All the checks, in plain words</b> groups every check: <b>Must pass to send</b>, <b>Counts towards the score</b>, <b>File checks</b> for bulk uploads, and <b>Fixed for you</b>. <b>How to use the dashboard</b> is the short guide for your own role, in English and French. On a phone it is under your initials.',
        ),
      ],
    },

    // ---- Part 9 -----------------------------------------------------------------------------------
    {
      part: P9,
      title: 'The Admin pages, and who has access',
      blocks: [
        lead('Administrators have an <b>Admin</b> group at the bottom of the left menu.'),
        who(ADMINS, 'Super administrators'),
        fig('80-admin', 'The Admin page.', {
          w: 78,
          legend: [['Admin.', 'Data quality, People and access (the page is titled <b>Users and access</b>), Tasks and Errors.']],
          one: true,
        }),
        fig('81-users', 'Users and access.', {
          w: 78,
          legend: [
            ['Add a user.', 'Opens a panel on the right. <b>People without accounts</b> is for owners who do not sign in.'],
            ['A user.', 'Their institution, role, reforms, whether the account is active, their authenticator app and their last sign-in. Select the name to open them.'],
          ],
          one: true,
        }),
        p('Filter the list by name or email, role and status, then select <b>Apply</b>. To check someone’s access, read their row: institution, role and reforms.'),
      ],
    },
    {
      part: P9,
      title: 'Add a user',
      blocks: [
        row(
          fig('82-add-user', 'Who they are.', {
            legend: [
              ['Email and full name.', 'The address they will sign in with. Personal addresses are fine.'],
              ['Institution.', 'A label shown beside their name. It does not change what they can see.'],
              ['Kind of user.', 'Programme staff, institution, Monitoring & Evaluation officer or programme administrator.'],
            ],
            one: true,
          }),
          fig('83-add-user-access', 'What they can do.', {
            legend: [
              ['By reform.', 'No access, View only, Edit, or Edit and approve.'],
              ['Saved as.', 'The role your choices are saved as.'],
              ['Send invitation.', 'They get an email and have 48 hours to sign in for the first time.'],
            ],
            one: true,
          }),
        ),
        table(
          ['You want them to', 'Kind of user', 'By reform'],
          [
            ['Work on one reform only', 'Programme staff', '<b>Edit</b> on that reform. Leave the others at <b>View only</b>'],
            ['Approve changes for a reform', 'Programme staff', '<b>Edit and approve</b> on that reform'],
            ['Read everything, change nothing', 'Programme staff', '<b>View only</b> everywhere'],
            ['See their own reform only, as an institution', 'Institution', '<b>View only</b> on that reform. <b>No access</b> on the others'],
            ['Enter and approve indicator values', 'Monitoring & Evaluation officer', 'Nothing to choose'],
            ['Manage users and approve for any reform', 'Programme administrator', 'Nothing to choose'],
          ],
          [38, 24, 38],
        ),
        note(
          'Give the lowest role that lets the person do their job',
          'An institution with no reform chosen sees no reform at all. If the list reads <b>Invitation lapsed</b>, open the person and select <b>Send the invitation again</b>.',
        ),
      ],
    },
    {
      part: P9,
      title: 'Change a user, turn off an account, and people who do not sign in',
      blocks: [
        fig('84-user', 'A user’s page.', {
          w: 66,
          legend: [
            ['What they can do, by reform.', 'Change the choices here.'],
            ['Save changes.', 'Saves the new access.'],
            ['Turn off account.', 'Stops the person signing in. Nothing they did is deleted.'],
            ['Changes to this account.', 'Every change, with its date.'],
          ],
        }),
        row(
          fig('85-people', 'People without accounts.', { legend: [['Add a person.', 'So they can own items and be reported for.']], one: true }),
          h2('When someone leaves') +
            steps(['Open <b>Users and access</b> and select the person.', 'Select <b>Turn off account</b>.', 'Give their open items to someone else.']) +
            h2('People who will not sign in') +
            p('Add them under <b>People without accounts</b>. The Secretariat then enters their updates with <b>For someone else</b>. You can give any of them an account later.'),
        ),
      ],
    },
    {
      part: P9,
      title: 'Data quality, scheduled tasks and errors',
      blocks: [
        row(
          fig('86-data-quality', 'Data quality, for all updates.'),
          h2('Data quality') +
            p('How well updates pass the checks: the average score, the first-time pass rate, attempts and rejected attempts, then who may need help and which checks fail most. Use it to fix unclear rules and offer training. Figures for each person are for administrators only.'),
        ),
        fig('87-jobs', 'Scheduled tasks.', {
          w: 70,
          legend: [
            ['Email status.', 'Whether reminders and summaries go out by email as well as in Notices.'],
            ['State.', 'On schedule, paused or stopped.'],
            ['Run now, Pause, Stop, Change schedule.', 'Running a task twice in a day sends nothing twice.'],
          ],
          one: true,
        }),
        cols(
          h2('The four tasks') + list(['<b>Nightly check for stalled items:</b> marks items not confirmed for 30 days as stalled.', '<b>Daily reminders and escalations.</b>', '<b>Weekly summary</b>, on Monday at 07:00 Kinshasa time.', '<b>Month-end snapshot.</b>']),
          h2('Errors') +
            p('When something goes wrong, the person sees a reference such as E-7K2Q9X. Ask them for it, with the page and the time, and search for it on <b>Errors</b>. Never ask for a sign-in link or a screenshot that shows private data.'),
        ),
      ],
    },

    // ---- Part 10 ----------------------------------------------------------------------------------
    {
      part: P10,
      title: 'If you are a government counterpart',
      blocks: [
        lead('An institution’s account reads its own reforms, and changes nothing.'),
        fig('90-counterpart', 'Executive for a counterpart of RA1.', {
          w: 74,
          legend: [['Your views.', 'Executive, Pathway, Gantt chart, Risks and Decisions and actions. The Work group has no entries to send or approve.']],
          one: true,
        }),
        fig('91-counterpart-note', 'The line at the foot of each page.', {
          w: 74,
          legend: [['Limited to your reforms.', 'The pages name institutions, not people.']],
          one: true,
        }),
        cols(
          h2('What you see') +
            list([
              '<b>Executive</b>, <b>Pathway</b> and <b>Gantt chart:</b> your reforms’ instruments, milestones, stages and timeline.',
              '<b>Risks:</b> your reforms’ risks, as a register and a heatmap.',
              '<b>Decisions and actions:</b> your reforms’ decisions and follow-up actions.',
              'An item’s evidence is listed. A file opens only when it has been marked for sharing with you.',
            ]),
          h2('What you do not see') +
            list(['Other reforms.', 'Portfolio, Monitoring & Evaluation, adaptations, who does what and review packs.', 'Anyone’s data quality.']) +
            p('To correct a record, tell your reform lead or the Secretariat. If a page shows no reform, none has been set for your account yet: ask the programme administrator.'),
        ),
        note('This is a proposal', 'What a counterpart reads waits for the Project Lead’s confirmation.'),
      ],
    },
    {
      part: P10,
      title: 'What each role sees and does',
      blocks: [
        table(
          ['Role', 'Reads', 'Changes'],
          [
            ['Super administrator', 'Everything', 'Everything, including users, rule sets and list values. Approves only in an emergency, with a recorded reason'],
            ['Programme administrator', 'Everything', 'Sends and approves changes for any reform. Manages users. Enters updates for someone else. Prepares review packs'],
            ['Reform lead', 'Everything', 'Sends changes for their reforms. Approves where <b>Edit and approve</b> was chosen. Adds risks and records decisions. Uploads workbooks'],
            ['Contributor', 'Everything', 'Sends changes for their reforms. Cannot approve'],
            ['Monitoring & Evaluation officer', 'Everything', 'Sends indicator values and evidence. Approves indicator values. Uploads workbooks'],
            ['Viewer (internal)', 'Everything', 'Nothing'],
            ['Viewer (government counterpart)', 'Their reforms only, with institutions named and no person’s name', 'Nothing'],
          ],
          [24, 26, 50],
        ),
        h2('Where to go for each task'),
        table(
          ['I want to', 'Where', 'See'],
          [
            ['See how the programme is doing', '<b>Executive</b>', 'Part 5'],
            ['See where a reform is on its pathway', '<b>Pathway</b>', 'Part 5'],
            ['See a reform’s plan month by month', '<b>Gantt chart</b>', 'Part 5'],
            ['See the risks, or decisions and actions', '<b>Risks</b>, <b>Decisions and actions</b>', 'Part 5'],
            ['See indicators', '<b>Monitoring & Evaluation</b>', 'Part 5'],
            ['Find one record', 'Search, at the top', 'Part 2'],
            ['Change one record, or say it is still right', '<b>My items</b>, then the update card', 'Part 3'],
            ['Attach evidence', 'The update card, <b>Attach a file</b>', 'Part 3'],
            ['Approve a change', '<b>Approvals</b>', 'Part 4'],
            ['Add one record, a risk or a decision', '<b>+</b> at the top', 'Part 6'],
            ['Change many records at once', '<b>Bulk upload</b>', 'Part 7'],
            ['Enter an update someone gave you', '<b>For someone else</b>', 'Part 7'],
            ['Read a review pack', '<b>Reviews</b>', 'Part 7'],
            ['Add a user or change their access', '<b>Admin</b>, then <b>People and access</b>', 'Part 9'],
          ],
          [44, 40, 16],
        ),
      ],
    },
    {
      part: P10,
      title: 'If you are stuck',
      blocks: [
        table(
          ['What you see', 'What to do'],
          [
            ['The page says your address is not registered', 'Use the address the programme registered, or ask the programme administrator to add you.'],
            ['No sign-in email arrives', 'Wait five minutes, look in spam, check the address, then ask for a new link. If it keeps happening, tell the Secretariat.'],
            ['The link says it has expired', 'Links work once and last one hour. Ask for a new one and open the newest email.'],
            ['Your 6-digit code is refused', 'Wait for the next code. Check that your phone sets its time automatically.'],
            ['You can sign in but an item or reform is missing', 'Your role or reforms may not include it. Ask the programme administrator. Do not use someone else’s account.'],
            ['“Not sent yet”', 'Read the message beside each field, fix the red points and send again. Select the rule number to read the check in plain words.'],
            ['Your update is not on the dashboard', 'It is waiting for approval, was returned, or was stopped by the checks. Look at <b>My items</b> and <b>Notices</b>.'],
            ['A button in this guide is not on your screen', 'Your role does not have that task. The role table on the page before says who does.'],
            ['An item shows as stalled', 'Nobody has confirmed it for over 30 days. Update it, or confirm nothing changed.'],
            ['An error page with a reference', 'Send the reference, the page and the time to the Secretariat. Never send a sign-in link.'],
            ['You see data you should not see', 'Stop, note the page and the time, and tell the Secretariat straight away. Do not download or forward it.'],
          ],
          [38, 62],
        ),
        h2('Words used in the dashboard'),
        table(
          ['Word', 'Meaning'],
          [
            ['Reform instrument', 'What a reform is developing: a law, a decree, a ministerial order, a standard or a framework. The dashboard also calls it a deliverable.'],
            ['Milestone', 'A dated point on the way to an instrument. A <b>decision gate</b> is a milestone where a decision is taken.'],
            ['Rating (RAG)', 'Blue complete, green on track, amber at risk, red off track or stalled, grey not started. Worked out from the data, not typed.'],
            ['Stalled', 'Not confirmed for over 30 days.'],
            ['Tolerance', 'How far an item may slip from its original plan before the Programme Director decides: 30 days.'],
            ['Monitoring & Evaluation', 'The programme’s indicators, evidence and learning. The programme’s own documents call it Monitoring & Evaluation (monitoring, evaluation, research and learning).'],
          ],
          [24, 76],
        ),
      ],
    },
    {
      part: P10,
      title: 'Source and status of this guide',
      blocks: [
        p(
          'This guide describes the dashboard as it stood on 9 December 2026, after the Revised Scope of Work of 18 November 2026 and the December 2026 interface, stage-evidence, file-preview and Connections graph updates. Every screen in it was taken from the running application.',
        ),
        h2('What to confirm before wide circulation'),
        list([
          '<b>French.</b> The dashboard and this guide are published in both English and DRC French. A Congolese reader has not yet reviewed the French wording.',
          '<b>Counterpart access.</b> What a government counterpart reads is a proposal and waits for the Project Lead’s confirmation.',
          '<b>Readiness score.</b> The method on Portfolio is proposed and not yet agreed.',
          '<b>Provisional records.</b> IDs and dates in the revised records of 18 November 2026 are provisional. Life-of-programme targets show only once confirmed.',
          '<b>Address and contacts.</b> Add the dashboard’s address and the Secretariat’s contact details before you send this guide out.',
        ]),
        h2('About the screens'),
        list([
          'The screens were taken on a private copy of the dashboard holding the revised records of 18 November 2026, so that nothing in the shared or hosted data was changed.',
          'The people shown are example accounts. The updates, the note from the approver and the uploaded file were typed for this guide.',
          'The dashboard is marked <b>Prototype</b>. Screens may change. The guide inside the dashboard, under <b>?</b>, is always the current short version for your role.',
        ]),
        note('Help', 'Ask your reform lead or the Programme Secretariat. Inside the dashboard, <b>?</b> at the top opens the short guide and the checks in plain words.'),
      ],
    },
  ], 'en');
}
