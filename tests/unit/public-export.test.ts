// The open-source export (decision 95): the demo seed keeps the skeleton and replaces the words,
// programme-only files stay out, and the scan refuses names, source wording and secrets.
// Private only: this test and scripts/public/ are never exported.
import { describe, expect, it } from 'vitest';
import { buildDemoSeed, parseStatement, serialise, splitStatements } from '../../scripts/public/demo-seed';
import { applyReplacements, IDENTITY, isExcluded, leakPhrases, scanText } from '../../scripts/public/rules';

const REAL = `-- Generated from seed/*.csv by the kit build.
begin;
insert into lookup_values (list_name, code, label_en, label_fr, sort_order) values
  ('rag','green','Green','Vert',1);
insert into institutions (name, priority, role_in_programme, engagement_status, notes) values ('MINAGRI','high','Leads the land reform with the governor''s office','documented','Stakeholder tracker');
insert into institutions (name, priority, role_in_programme, engagement_status, notes) values ('ANAPI','high','Investment climate work in the Kongo Central pilot','documented',null);
insert into risks (risk_id,category,description,likelihood,impact,mitigation,trigger,owner_text,residual_likelihood,residual_impact,treatment,review_date,status,source,last_confirmed_at) values ('RK-001','political','Ministerial reshuffles disrupt reform momentum',5,5,'Anchor MoUs with the ARTWG secretariat',null,'TBI / MINAGRI',3,4,'treat','2026-09-30','open','Master v1.0','2026-07-29');
insert into risk_links values ('RK-001','reform','RA1');
commit;
`;

describe('the seed parser', () => {
  it('reads strings with quotes, nulls and numbers, and writes them back the same', () => {
    const st = parseStatement(splitStatements(REAL)[2]!.trim());
    expect(st.kind).toBe('insert');
    if (st.kind !== 'insert') return;
    expect(st.table).toBe('institutions');
    expect(st.rows[0]![2]).toEqual({ kind: 'str', value: "Leads the land reform with the governor's office", suffix: '' });
    expect(parseStatement(serialise(st).trim())).toEqual(st);
  });
});

describe('the demo seed', () => {
  const demo = buildDemoSeed(REAL);

  it('keeps IDs, codes, dates, scores and lookups', () => {
    expect(demo.sql).toContain("('RK-001','political',");
    expect(demo.sql).toContain(",5,5,");
    expect(demo.sql).toContain("'2026-09-30','open'");
    expect(demo.sql).toContain("('rag','green','Green','Vert',1)");
    expect(demo.sql).toContain("('RK-001','reform','RA1')");
  });

  it('replaces every name and sentence, partners included, and says it is fictional', () => {
    for (const real of ['MINAGRI', 'ANAPI', 'Kongo Central', 'Ministerial reshuffles', 'ARTWG', 'TBI', 'governor']) expect(demo.sql).not.toContain(real);
    expect(demo.sql).toContain("'Ministry of Agriculture'");
    expect(demo.sql).toContain('Delivery Partner A / Ministry of Agriculture');
    expect(demo.sql.startsWith('-- Fictional demo data')).toBe(true);
  });

  it('lists the original wording, acronyms inside sentences included, for the scan', () => {
    expect(demo.leaks).toEqual(expect.arrayContaining(['MINAGRI', 'ANAPI', 'Ministerial reshuffles disrupt reform momentum', 'ARTWG']));
    expect(demo.leaks).not.toContain('Stakeholder tracker'.slice(0, 5));
  });
});

describe('what is published', () => {
  it('leaves out the real seed, the source files, internal docs and screenshots, and this tooling', () => {
    for (const path of ['seed/risks.csv', 'source/MasterData.xlsx', 'db/seed/0100_seed_from_source_workbooks.sql', 'docs/07_DECISIONS_AND_OPEN_QUESTIONS.md',
      'docs/09_PRODUCT_REVIEW_SWOT_2026-11-04.md', 'docs/screenshots/views/risks-desktop.png', 'scripts/public/export.ts', '.env.hosted', 'CLAUDE.md']) {
      expect(isExcluded(path), path).toBe(true);
    }
    for (const path of ['src/pages/risks.astro', 'docs/02_DATA_MODEL.md', 'db/migrations/0001_core_schema.sql', '.env.example', 'tests/unit/charts.test.ts']) {
      expect(isExcluded(path), path).toBe(false);
    }
  });

  it('replaces people, partners and hosting IDs', () => {
    const text = 'Decided with Akwasi and Mike Nkongolo; TBI delivers for FCDO on project cndckebrjjqzwwxuzafv; mail appiahk4@gmail.com.';
    expect(applyReplacements(text, IDENTITY)).toBe(
      'Decided with the product owner and the project lead; Delivery Partner A delivers for Funding Partner on project your-project-ref; mail admin@example.org.',
    );
  });
});

describe('the scan', () => {
  it('finds source wording, names, personal emails and secrets', () => {
    const terms = scanText(
      'x.md',
      'ARTWG met. Ask Akwasi. Write to jean.m@gmail.com. Key sb_secret_abcdefghijklmnop. URL postgresql://postgres:Xk29fjQp1Lm7@db.example.org:5432/x',
      ['ARTWG'],
    ).map((f) => f.term);
    expect(terms).toEqual(
      expect.arrayContaining(['source wording "ARTWG"', expect.stringContaining('Akwasi'), 'personal email jean.m@gmail.com', 'possible Supabase secret key', 'possible database password']),
    );
  });

  it('finds five words in a row quoted from a longer source sentence', () => {
    const phrases = leakPhrases(['Ministerial reshuffles disrupt reform momentum across the three areas']);
    expect(scanText('x.ts', "expect(text).toContain('reshuffles disrupt reform momentum across')", [], phrases)).toEqual([
      { file: 'x.ts', term: 'source wording fragment "reshuffles disrupt reform momentum across"' },
    ]);
    expect(scanText('x.ts', 'reform momentum', [], phrases)).toEqual([]);
  });

  it('allows placeholders and fictional test addresses', () => {
    const text = "postgresql://postgres:postgres@localhost:5432/postgres postgresql://user:secret@10.0.0.5/x `postgres://u:${password}@h` marie.k@gmail.com SMTP_PASS=";
    expect(scanText('x.ts', text, [])).toEqual([]);
  });
});
