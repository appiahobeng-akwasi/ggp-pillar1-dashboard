// Performance indexes (migration 0050) and Executive loader parity + query-flight verification.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connect, databaseUrl } from '../../scripts/lib/db';
import { loadExecutiveData } from '../../src/lib/executive-data';

let client: pg.Client;

beforeAll(async () => {
  client = await connect(databaseUrl());
});

afterAll(async () => {
  await client?.end();
});

const REQUIRED_INDEXES = [
  'submissions_proposed_created_idx',
  'submissions_submitted_by_status_created_idx',
  'submissions_reviewer_idx',
  'submissions_previous_submission_id_idx',
  'submissions_assigned_approver_idx',
  'submissions_batch_id_idx',
  'notification_log_unread_in_app_idx',
  'notification_log_person_in_app_sent_idx',
  'notification_log_email_pending_idx',
  'escalations_open_level_idx',
  'milestones_deliverable_stage_active_idx',
  'actions_status_due_idx',
  'actions_source_idx',
  'risks_status_score_idx',
  'decisions_status_due_idx',
  'evidence_items_validation_status_idx',
  'audit_log_at_idx',
];

describe('performance indexes (migration 0050)', () => {
  it('installs all targeted hot-path indexes', async () => {
    const { rows } = await client.query<{ indexname: string }>(
      `select indexname from pg_indexes where schemaname = 'public' and indexname = any ($1)`,
      [REQUIRED_INDEXES],
    );
    const present = new Set(rows.map((r) => r.indexname));
    expect(REQUIRED_INDEXES.filter((name) => !present.has(name))).toEqual([]);
  });
});

describe('loadExecutiveData() parity and single-query execution', () => {
  it('matches v_reform_summary and executes in a single SQL query', async () => {
    const origQuery = client.query.bind(client);
    let queries = 0;
    const proxy = new Proxy(client, {
      get(target, prop) {
        if (prop === 'query') {
          return (...args: unknown[]) => {
            queries++;
            return (origQuery as (...a: unknown[]) => Promise<unknown>)(...args);
          };
        }
        return (target as unknown as Record<string | symbol, unknown>)[prop];
      },
    });

    const data = await loadExecutiveData(proxy as unknown as pg.ClientBase);
    expect(queries).toBe(1);

    const ref = await client.query<{
      reform_id: string;
      name_en: string;
      stage_en: string | null;
      stage_fr: string | null;
      rag: string;
      has_sample: boolean;
    }>(
      `select s.reform_id, s.name_en,
              (select string_agg(ps.label_en, ' + ' order by ps.sort_order) from unnest(s.current_stages) c join pathway_stages ps on ps.code = c) as stage_en,
              (select string_agg(coalesce(ps.label_fr, ps.label_en), ' + ' order by ps.sort_order) from unnest(s.current_stages) c join pathway_stages ps on ps.code = c) as stage_fr,
              s.rag,
              exists (select 1 from v_delivery_items i where i.reform_id = s.reform_id and i.is_sample) as has_sample
         from v_reform_summary s
        order by s.reform_id`,
    );

    expect(
      data.reforms.map(({ reform_id, name_en, stage_en, stage_fr, rag, has_sample }) => ({
        reform_id,
        name_en,
        stage_en,
        stage_fr,
        rag,
        has_sample,
      })),
    ).toEqual(ref.rows);
  });
});
