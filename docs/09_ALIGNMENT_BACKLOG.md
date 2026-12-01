# Configuration backlog after the alignment meeting of 24 November 2026

The consolidated backlog asked for in action A15 of the minutes (Mike Nkongolo, 24 Nov 2026), for the ASI walkthrough on 2 December 2026. One line per action and agreement, with where it stands. Updated 26 November 2026, after the release of pull requests 27 and 28.

**Status:** Live = on the hosted dashboard. In review = built, in a pull request. Waiting = needs a decision or data from someone else (named). Later = agreed for after the walkthrough.

## Action log (section 9 of the minutes)

| ID | Action | Owner | Status | Notes |
|---|---|---|---|---|
| A01 | Confirm a compliant hosting option, DRC-based or cloud | Mike | Waiting: Mike | The one-page hosting specification and 90-day transition plan (EN and FR) went to Mike on 24 Nov. |
| A02 | "Component One" instead of "Pillar One" everywhere | Mike / Akwasi | Live | Labels, emails, review packs, guides and the installed app say Component 1 (Composante 1). Codes and web addresses are unchanged. Decision 173. |
| A03 | Branding and landing page; clarify the sector scope | Mike / Akwasi | Waiting: Mike | Needs the agreed programme and government branding, logo and scope wording. Note: the minutes mention a wording "Green Growth Programme, DRC Republic of Nkongolo"; the dashboard does not contain it (it says "Green Growth Programme, DRC" and "Democratic Republic of the Congo"). |
| A04 | Executive progress label | Mike / Akwasi | Live | Executive shows "x of y milestones completed" beside the percentage. |
| A05 | Value-chain naming and its link to fisheries and aquaculture, cassava, rice and coffee | Mike / Akwasi | Waiting: Component 1 | Names come from the revised seed workbook (regenerated, never hand-edited). Send the agreed names, for example "Fisheries and Aquaculture Professionalisation". |
| A06 | English and French for "stalled" | Mike / Akwasi | Live, French to confirm | "Stale" is now "Stalled"; French used two terms and now uses one, "au point mort". Mike to confirm before user testing. Decision 173. |
| A07 | Department or unit ownership in the example data | Mike / Akwasi | Waiting: Component 1 | Needs the departments or units per stage and item; they go in through the seed workbook or an update. |
| A08 | Implementation and institutionalisation wording; stage glossary | Mike / Akwasi | Built, waiting for the hosted migration | Mike asked on 30 Nov for seven stages, the seventh "Mise en œuvre et institutionnalisation". Implementation and Institutionalised are one stage, "Implementation and institutionalisation", everywhere; the glossary has seven stages. Decision 184 (migration 0047, after a backup). Mike to confirm the definitions. |
| A09 | Risk heat-map legend | Akwasi | Live | Definitions beside the heatmap, likelihood up and impact across. |
| A10 | Replace illustrative value-chain and reform data where validated | Component 1 / Akwasi | Waiting: Component 1 | Through the seed workbook (`npm run seed:revised`). |
| A11 | Bulk upload controls around IDs | Akwasi | Live | A pre-filled template per person: ID, reform, parent and name locked; a New_IDs sheet; only the cells a person changed are sent, checked against the file as downloaded; the README no longer says a blank ID is allowed. Decision 177. |
| A12 | Downloadable executive report (PDF and PowerPoint) | Akwasi | Live | Executive report under Views: a page, a PDF, a file and PowerPoint slides. Decision 178. |
| A13 | Tester profiles and access | Mike / Akwasi | Waiting: Mike | Send names and email addresses; an administrator adds each on People and access and the invitation goes by itself. |
| A14 | Bilingual user guide, visible in the dashboard | Mike / Akwasi | Live | Help in the menu: Tour (getting-started tour with a narrated video) and User guide (PDF in English and French). Decision 174. |
| A15 | Backlog and a stable build for the walkthrough | Mike / Akwasi | This document | Proposed: freeze main on 1 December after the last merge; demonstrate from the hosted site. |

## Agreements and other points

| Point | Status | Notes |
|---|---|---|
| Decision statuses Open, In progress, Closed, On hold | Live | In progress and On hold added; Implemented and Cancelled kept. Migration 0043 applied on the hosted database on 26 Nov. Decision 175. |
| "Governance" renamed "Decisions and actions" | Live | Decision 173. |
| Bottlenecks from the monthly meeting, with owner, description and follow-up | Waiting: decision | Today the Bottlenecks tab lists blocked and overdue items automatically. Proposal: keep it as a watch list and record agreed bottlenecks as decisions with a follow-up action (no new record type). Needs Mike's agreement. |
| Amendments as decisions tagged to the earlier decision, not a separate "adaptation" | Waiting: decision | Agreed in principle. Changing the data model needs a firm decision first. |
| Reform-relevant indicators for government users | Live in effect | Government counterparts do not see MERL at all (decision 149, proposed). Showing them selected reform indicators, such as named focal points, needs the list of indicators. |
| The provinces section | Waiting: team | The team will decide whether it stays, and where. |
| Five user profiles | Waiting: decision | The dashboard also has MERL officer and the government counterpart viewer (decision 149). Keep, or fold into the five? |
| Institution names in full | Waiting: Component 1 | The data stores most institutions by their acronym as their name (BCC, ARCA, FEC, MINAGRI ...). Proposed full names to confirm, below. |
| Work on a later stage before an earlier one is validated | Live | Several stages can be in progress at once; a stage counts as passed only when marked complete. Stated in the glossary. |
| Interactive getting-started experience | Live | The tour and video (decision 174). |
| Self-service support (documentation and FAQs) | Live | Help page, tour, user guide in both languages. |

### Proposed full institution names, to confirm

Proposed from common usage; **not in the source data**. Nothing changes in the dashboard until Component 1 confirms them.

| Stored as | Proposed full name |
|---|---|
| BCC | Banque Centrale du Congo |
| ARCA | Autorité de Régulation et de Contrôle des Assurances |
| FEC | Fédération des Entreprises du Congo |
| ANAPI | Agence Nationale pour la Promotion des Investissements |
| MINAGRI | Ministère de l'Agriculture |
| SENASEM | Service National des Semences |
| IFC | International Finance Corporation |
| AfDB | African Development Bank (Banque africaine de développement) |
| FAO | Food and Agriculture Organization of the United Nations |
| ANAT | To confirm |
| PAGDC-PTA | To confirm |

## Waiting on Akwasi

- Run `npm run hosted:email-template` so the live sign-in email uses the current design (programme green, Croissance Verte logo).
- Decide whether the tour's narration is good enough for the walkthrough, or record a voice over the same script.
