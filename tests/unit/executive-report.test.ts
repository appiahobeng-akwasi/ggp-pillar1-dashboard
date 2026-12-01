// The executive report (decision 178): its figures from the Executive page's rows, the report in
// English and French, the file to download, and the PowerPoint slides built on the server.
import JSZip from 'jszip';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { ExecutiveData } from '../../src/lib/executive-data';
import { buildExecutiveReport } from '../../src/lib/reports/executive';
import { buildReportPptx, fitCell, ROWS_PER_SLIDE, slideCount } from '../../src/lib/reports/pptx';
import { renderReportBody, renderReportDocument, reportFileName, reportTitle } from '../../src/lib/reports/render';

const ms = (over: Partial<ExecutiveData['milestones'][number]>): ExecutiveData['milestones'][number] => ({
  object_id: 'MS-001',
  name: 'A milestone',
  reform_id: 'RA1',
  status: 'on_track',
  due_date: '2026-12-10',
  days_overdue: 0,
  days_to_due: 14,
  is_stale: false,
  is_sample: false,
  rag: 'green',
  workstream_id: null,
  institution: null,
  ...over,
});

const data: ExecutiveData = {
  reforms: [
    { reform_id: 'RA1', name_en: 'Agricultural finance', name_fr: 'Financement agricole', stage_en: 'Technical design', stage_fr: 'Conception technique', rag: 'red', has_sample: false },
    { reform_id: 'RA2', name_en: 'Agricultural insurance', name_fr: 'Assurance agricole', stage_en: null, stage_fr: null, rag: 'green', has_sample: true },
  ],
  asOf: { as_of: '2026-11-18 09:00:00+00' },
  trend: [],
  labels: [
    { code: 'green', label_en: 'Green', label_fr: 'Vert' },
    { code: 'amber', label_en: 'Amber', label_fr: 'Orange' },
    { code: 'red', label_en: 'Red', label_fr: 'Rouge' },
  ],
  pathway: [
    { code: 'diagnosis', label_en: 'Diagnosis', label_fr: 'Diagnostic' },
    { code: 'adoption', label_en: 'Adoption', label_fr: 'Adoption' },
  ],
  stages: [{ reform_id: 'RA1', stage: 'diagnosis', label_en: 'Diagnosis', label_fr: 'Diagnostic', status: 'in_progress', entry_date: '2026-10-01' }],
  escalations: [
    {
      level: 4,
      object_type: 'milestone',
      object_id: 'MS-002',
      reason: 'overdue_14',
      name: 'Decree <signed>',
      name_fr: null,
      reform_id: 'RA1',
      institution: null,
      owner: null,
      owner_person_id: null,
      owner_text: 'MINAGRI / TBI',
      days_overdue: 40,
      is_sample: false,
    },
  ],
  statuses: [
    { code: 'not_started', label_en: 'Not started', label_fr: 'Non démarré' },
    { code: 'on_track', label_en: 'On track', label_fr: 'Dans les temps' },
    { code: 'delayed', label_en: 'Delayed', label_fr: 'En retard' },
    { code: 'complete', label_en: 'Complete', label_fr: 'Achevé' },
  ],
  milestones: [
    ms({ object_id: 'MS-001', status: 'complete', due_date: '2026-10-01', days_to_due: -56 }),
    ms({ object_id: 'MS-002', name: 'Decree <signed>', status: 'delayed', due_date: '2026-10-17', days_overdue: 40, days_to_due: -40, is_stale: true, institution: 'MINAGRI' }),
    ms({ object_id: 'MS-003', name: 'Consultation held', status: 'on_track', days_to_due: 14 }),
    ms({ object_id: 'MS-004', name: 'Too far ahead', status: 'not_started', due_date: '2027-06-01', days_to_due: 187 }),
    ms({ object_id: 'MS-005', name: 'Sample step', reform_id: 'RA2', status: 'on_track', days_to_due: 3, is_sample: true }),
    ms({ object_id: 'MS-006', name: 'First QSR', reform_id: null, status: 'not_started', days_to_due: 20 }),
    ms({ object_id: 'MS-007', name: 'Dropped', status: 'cancelled' }),
  ],
  workstreams: [],
  risks: [{ risk_id: 'RK-001', description: 'Political turnover', mitigation: null, owner: null, reforms: ['RA1'] }],
  decisions: [{ decision_id: 'DC-002', summary: 'Resequence', owner: null, follow_up_due: null, overdue: false, reforms: ['RA1', 'RA2'] }],
  actions: [
    { action_id: 'AC-2', source_type: 'decision', source_id: 'DC-002', description: 'Revise the plan', institution: null, owner: 'Jean Mbala', due_date: '2026-12-20', days_overdue: 0, reforms: ['RA1'] },
    { action_id: 'AC-1', source_type: 'risk', source_id: 'RK-001', description: 'Brief the minister', institution: 'MINAGRI', owner: null, due_date: '2026-11-01', days_overdue: 25, reforms: ['RA1'] },
  ],
};
const meta = { generatedAt: '2026-11-26T08:30:00Z', generatedBy: 'Akwasi <admin>' };
const report = buildExecutiveReport(data);

describe('the executive report figures', () => {
  it('counts the programme as the Executive page does, cancelled milestones left out', () => {
    expect(report.overall).toMatchObject({ total: 6, completed: 1, overdue: 1, due: 3, stale: 1 });
    expect(report.headline).toEqual({ reforms: 2, highRisks: 1, decisionsPending: 1, due: 3, overdue: 1, stale: 1 });
    expect(report.openByStatus.map((s) => [s.code, s.count])).toEqual([
      ['not_started', 2],
      ['on_track', 2],
      ['delayed', 1],
    ]);
    expect(report.byRating.map((r) => [r.code, r.count])).toEqual([
      ['red', 1],
      ['amber', 0],
      ['green', 1],
    ]);
    expect(report.reformStatus).toEqual({ not_started: 1, ongoing: 1, completed: 0 });
  });

  it('gives each reform its figures, and keeps programme-wide milestones apart', () => {
    const [ra1, ra2] = report.reforms;
    expect(ra1).toMatchObject({ reformId: 'RA1', rating: 'red', risksHigh: 1, decisionsPending: 1 });
    expect(ra1!.tally).toMatchObject({ total: 4, completed: 1, overdue: 1, due: 1, stale: 1 });
    expect(ra2).toMatchObject({ stage: null, risksHigh: 0, decisionsPending: 1, hasSample: true });
    expect(report.programme).toMatchObject({ total: 1, due: 1 });
  });

  it('lists the overdue, those due in the next 30 days only, and the open actions most overdue first', () => {
    expect(report.overdue.map((m) => m.id)).toEqual(['MS-002']);
    expect(report.upcoming.map((m) => m.id)).toEqual(['MS-005', 'MS-003', 'MS-006']);
    expect(report.actions.map((a) => [a.id, a.owner])).toEqual([
      ['AC-1', 'MINAGRI'],
      ['AC-2', 'Jean Mbala'],
    ]);
    expect(report.anySample).toBe(true);
  });
});

describe('the executive report in English and French', () => {
  it('has the cover and the five sections in order, with the data escaped', () => {
    const en = renderReportBody('en', report, meta);
    expect(en).toContain('Executive report, 26 Nov 2026');
    expect(en).toContain('GGP Component 1');
    expect(en).toContain('1 of 6 milestones completed');
    const order = ['1. Overview', '2. Each reform', '3. Requires management attention', '4. Milestones overdue', '5. Key management actions'].map((h) => en.indexOf(h));
    expect(order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1]!))).toBe(true);
    expect(en).toContain('RA1: Agricultural finance');
    expect(en).toContain('Technical design');
    expect(en).toContain('Decree &lt;signed&gt;');
    expect(en).not.toContain('Decree <signed>');
    expect(en).toContain('Akwasi &lt;admin&gt;');
    expect(en).toContain('Recorded as: MINAGRI / TBI');
    expect(en).toContain('Level 4');
    expect(en).toContain('Records marked Sample are sample data');
    expect(en).toContain('Jean Mbala');
    expect(en).not.toContain('style=');
  });

  it('reads in French, names included', () => {
    const fr = renderReportBody('fr', report, meta);
    for (const text of ['Rapport de synthèse, 26 nov. 2026', '1. Vue d', 'RA1 : Financement agricole', 'Conception technique', 'Rouge', '1 jalons achevés sur 6', 'Actions clés de gestion', 'GGP Composante 1']) {
      expect(fr).toContain(text);
    }
    expect(fr).not.toContain('Executive report');
  });

  it('is a complete file with one inline style sheet and no script', () => {
    const doc = renderReportDocument('en', report, meta, 'Print me');
    expect(doc.startsWith('<!doctype html>')).toBe(true);
    expect(doc.match(/<style>/g)).toHaveLength(1);
    expect(doc).not.toContain('<script');
    expect(doc).toContain('<title>Executive report, 26 Nov 2026</title>');
    expect(reportFileName(meta.generatedAt, 'fr', 'pptx')).toBe('component1-executive-report-2026-11-26-fr.pptx');
    expect(reportTitle('en', '2026-11-26T23:30:00Z')).toBe('Executive report, 27 Nov 2026');
  });

  it('says so when there is nothing to list', () => {
    const none = buildExecutiveReport({ ...data, milestones: [], escalations: [], actions: [], risks: [], decisions: [], asOf: { as_of: null } });
    const en = renderReportBody('en', none, meta);
    for (const text of ['No milestones yet', 'Nothing is on the Programme Director', 'No milestone is overdue.', 'No open actions.', 'No delivery record has been confirmed yet.']) expect(en).toContain(text);
  });
});

describe('the executive report as PowerPoint', () => {
  it('is a valid presentation with one slide per section', async () => {
    const file = await buildReportPptx('en', report, meta);
    expect(file.subarray(0, 2).toString()).toBe('PK');
    const zip = await JSZip.loadAsync(file);
    const slides = Object.keys(zip.files).filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name));
    expect(slideCount(report)).toBe(7);
    expect(slides).toHaveLength(slideCount(report));
    expect(zip.file('[Content_Types].xml')).not.toBeNull();
    const cover = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(cover).toContain('Executive report, 26 Nov 2026');
    const reform = await zip.file('ppt/slides/slide3.xml')!.async('string');
    expect(reform).toContain('RA1: Agricultural finance');
  });

  it('is in French for a French reader, and cuts long lists to one slide', async () => {
    const many = { ...report, actions: Array.from({ length: ROWS_PER_SLIDE + 3 }, (_, i) => ({ ...report.actions[0]!, id: `AC-${i}` })) };
    const zip = await JSZip.loadAsync(await buildReportPptx('fr', many, meta));
    const cover = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(cover).toContain('Rapport de synthèse');
    const actions = await zip.file(`ppt/slides/slide${slideCount(many)}.xml`)!.async('string');
    expect(actions).toContain('Et 3 de plus');
    expect(actions).not.toContain(`AC-${ROWS_PER_SLIDE}<`);
  });
});

describe('slide table cells', () => {
  it('keep short text as it is, on one line', () => {
    expect(fitCell('Send the draft decree', 4.6, 10, 1)).toBe('Send the draft decree');
    expect(fitCell('Two\nlines  here', 4.6, 10, 2)).toBe('Two lines here');
  });

  it('cut long or multi-line text to what fits, ending in an ellipsis', () => {
    const long = `${'A long description of an action '.repeat(20)}\nwith a second line`;
    const oneLine = fitCell(long, 4.6, 10, 1);
    const twoLines = fitCell(long, 4.6, 10, 2);
    // 4.6 inches less padding, at 10 point: about 58 characters a line.
    expect(oneLine.length).toBeLessThanOrEqual(58);
    expect(twoLines.length).toBeLessThanOrEqual(117);
    expect(twoLines.length).toBeGreaterThan(oneLine.length);
    for (const text of [oneLine, twoLines]) {
      expect(text.endsWith('…')).toBe(true);
      expect(text).not.toContain('\n');
    }
  });
});

describe("the programme's logo on the report (decision 186)", () => {
  it('the page loads the logo; the file carries it inside, on its white card', () => {
    const page = renderReportBody('en', report, meta);
    expect(page).toContain('<div class="xr-logo"><div class="cv-logo"><img src="/brand/croissance-verte.webp" alt="Croissance Verte RDC logo"');
    const file = renderReportDocument('en', report, meta);
    expect(file).toMatch(/<div class="cv-logo"><img src="data:image\/webp;base64,[A-Za-z0-9+/=]+"/);
    expect(file).not.toContain('src="/brand/');
    expect(file).not.toContain('gov-');
  });

  it('describes the logo in the reader\'s language', () => {
    expect(renderReportBody('fr', report, meta)).toContain('alt="Logo Croissance Verte RDC"');
  });

  it('the first slide has the logo, and no slide has the government\'s strip', async () => {
    const zip = await JSZip.loadAsync(await buildReportPptx('en', report, meta));
    expect(Object.keys(zip.files).some((name) => /^ppt\/media\/.+\.png$/.test(name))).toBe(true);
    const cover = await zip.file('ppt/slides/slide1.xml')!.async('string');
    expect(cover).toContain('Croissance Verte RDC logo');
    const master = (await Promise.all(Object.keys(zip.files).filter((n) => /^ppt\/slideLayouts\/slideLayout\d+\.xml$/.test(n)).map((n) => zip.file(n)!.async('string')))).join('');
    for (const colour of ['0095C9', 'FFF24B', 'DB3832']) expect(master.toUpperCase()).not.toContain(colour);
  });
});

describe('the PowerPoint library on the deployed server', () => {
  // On Vercel the download returned 500 ("Cannot find module 'pptxgenjs'"): the library was loaded
  // at run time through createRequire(), which the function's file tracing cannot see, so it was
  // left out. It is now bundled into the server code, which needs no node_modules at run time.
  it('is bundled into the server build, not loaded at run time', () => {
    const config = readFileSync('astro.config.mjs', 'utf8');
    expect(config).toMatch(/ssr:\s*\{\s*noExternal:\s*\[[^\]]*'pptxgenjs'/);
    const source = readFileSync('src/lib/reports/pptx.ts', 'utf8');
    expect(source).not.toMatch(/createRequire\(import\.meta\.url\)|require\('pptxgenjs'\)/);
    expect(source).toContain("import PptxGenJS from 'pptxgenjs';");
  });
});
