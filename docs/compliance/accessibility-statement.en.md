# Accessibility statement: Component 1 Policy Reform Dashboard

**Status: DRAFT for Adam Smith International (ASI) to review. Not published.** Points marked
**[To be confirmed by ASI]** need an answer first. The dashboard has not yet been audited
independently, so this draft does not claim it meets any standard in full.

---

This statement applies to the Component 1 Policy Reform Dashboard at ggpdashboard.org, including
its sign-in pages, the user guides and the tour.

We want as many people as possible to be able to use it. You should be able to:

- use it in English or French, and switch at any time
- zoom in without having to scroll sideways: pages reflow down to the width of a phone
- move through every page with a keyboard alone, starting with a "Skip to main content" link
- use it with a screen reader: pages have headings and landmarks, buttons and links are named, and
  most charts have a text description
- choose light or dark colours, and turn off moving effects by setting your device to reduce motion
- use it without JavaScript: forms, approvals and search still work
- use it on a slow mobile connection: pages are kept small

## How we test it

Every change to the dashboard runs automated checks, including:

- colour contrast of text against its background, at least 4.5 to 1, in both light and dark
- about 470 checks that buttons, links and fields have names a screen reader can announce
- keyboard use of the menus, side panels and forms; focus moves into a panel when it opens and
  stays there until it closes
- that pages work without JavaScript and within a size budget on a slow connection
- that moving effects stop when the device asks for reduced motion

These checks do not replace a full test against the Web Content Accessibility Guidelines (WCAG) 2.2
at level AA by an accessibility specialist, which has not been done yet.
**[To be confirmed by ASI: whether and when an independent audit will be commissioned.]**

## What we know is not fully accessible

- **The user guides (PDF)** are not tagged for screen readers, so their reading order and headings
  may not be announced. A lightweight HTML quick task guide is available directly on `/guide`
  alongside the full Help pages on `/help` (under 50 KB, accessible to screen readers). We plan to
  produce tagged PDFs.
- **The tour video** has captions in English and French. Two short cards (the home page and
  installing the app) have no narration: their words are on screen and in the captions. There is no
  audio description.
- **The bulk upload template (Excel)** can be hard to use with a screen reader. Every change it
  makes can also be made one record at a time in the dashboard.
- **Some charts** (for example the risk heatmap and the stage marks) show meaning with colour as
  well as text; we have not yet checked each one with a screen reader.

## Feedback and contact

If you find something hard to use, or need information in another format, contact
**[To be confirmed by ASI: email address]**. We will reply within
**[To be confirmed by ASI: number]** working days.

## Technical information

The Tony Blair Institute for Global Change runs the dashboard for the Green Growth Programme,
which Adam Smith International leads with funding from the UK Foreign, Commonwealth and
Development Office.

**Compliance status.** Not yet assessed against WCAG 2.2 AA in full. The known issues are listed
above. **[To be updated after the audit.]**

## Preparation of this statement

This statement was prepared on **[date when published]**, from the dashboard's automated checks
and a review by the dashboard team. It will be reviewed after the independent audit, and at least
once a year.
