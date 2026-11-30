// The stage glossary on the Help page (decisions 176 and 184) and the decision statuses (decision 175).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { t, type MessageKey } from '../../src/i18n';
import { DECISION_STATUSES, isDecisionStatus, OPEN_DECISION_SQL, OPEN_DECISION_STATUSES } from '../../src/lib/decisions';
import { helpAccess, helpSections, PATHWAY_STAGES } from '../../src/lib/help';

const ROOT = join(import.meta.dirname, '..', '..');
const seed = readFileSync(join(ROOT, 'db', 'seed', '0100_seed_from_source_workbooks.sql'), 'utf8');
const merge = readFileSync(join(ROOT, 'db', 'migrations', '0047_seven_stage_pathway.sql'), 'utf8');

describe('the stage glossary', () => {
  it('names each stage exactly as the dashboard does, in English and French, in order', () => {
    const seeded = [...seed.matchAll(/\('(\w+)','([^']+)','([^']+)',(\d+)\)/g)]
      .filter((m) => (PATHWAY_STAGES as readonly string[]).includes(m[1]!))
      .sort((a, b) => Number(a[4]) - Number(b[4]));
    expect(seeded.map((m) => m[1])).toEqual([...PATHWAY_STAGES]);
    // Stage 7 takes its new names in migration 0047; the others keep the seed's.
    const renamed = /set label_en = '([^']+)', label_fr = '([^']+)'\s+where code = 'implementation'/.exec(merge)!;
    for (const m of seeded) {
      const [en, fr] = m[1] === 'implementation' ? [renamed[1], renamed[2]] : [m[2], m[3]];
      expect(t('en', `help_page.stage_${m[1]}_name` as MessageKey)).toBe(en);
      expect(t('fr', `help_page.stage_${m[1]}_name` as MessageKey)).toBe(fr);
    }
  });

  it('has seven stages, the last one implementation and institutionalisation (decision 184)', () => {
    expect(PATHWAY_STAGES).toHaveLength(7);
    expect(PATHWAY_STAGES.at(-1)).toBe('implementation');
    expect(t('en', 'help_page.stage_implementation_name' as MessageKey)).toBe('Implementation and institutionalisation');
    expect(t('fr', 'help_page.stage_implementation_name' as MessageKey)).toBe('Mise en œuvre et institutionnalisation');
  });

  it('gives every stage its meaning and evidence in both languages, and is on everyone’s Help page', () => {
    for (const s of PATHWAY_STAGES) for (const lang of ['en', 'fr'] as const) for (const part of ['means', 'evidence']) expect(t(lang, `help_page.stage_${s}_${part}` as MessageKey).length).toBeGreaterThan(10);
    for (const role of ['viewer_counterpart', 'contributor', 'programme_admin']) expect(helpSections(helpAccess(role))).toContain('stages');
  });
});

describe('decision statuses', () => {
  it('match the database check and keep the review pack’s "implemented"', () => {
    const migration = readFileSync(join(ROOT, 'db', 'migrations', '0043_decision_statuses.sql'), 'utf8');
    const check = /check \(status in \(([^)]+)\)\)/.exec(migration)![1]!.split(',').map((s) => s.trim().replace(/'/g, ''));
    expect(check).toEqual([...DECISION_STATUSES]);
    expect(DECISION_STATUSES).toContain('implemented');
  });

  it('counts open, in progress and on hold as still open', () => {
    expect([...OPEN_DECISION_STATUSES]).toEqual(['open', 'in_progress', 'on_hold']);
    expect(OPEN_DECISION_SQL).toBe("('open', 'in_progress', 'on_hold')");
    expect(isDecisionStatus('on_hold')).toBe(true);
    expect(isDecisionStatus("open') or true --")).toBe(false);
  });
});
