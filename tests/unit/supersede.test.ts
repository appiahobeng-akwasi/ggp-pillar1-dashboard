// Decision 208: a newer change to an item replaces the sender's change to it still waiting for
// approval, so the approver sees one request and nobody withdraws anything by hand.
import { describe, expect, it } from 'vitest';
import { replaceWaiting, sameRows, type Waiting } from '../../src/lib/supersede';
import type { GateRow } from '../../src/lib/gate/types';

const base = '2026-12-02 10:33:25.573015+00';
const update = (id: string, fields: Record<string, unknown>, entity = 'activity'): GateRow => ({ entity, op: 'update', id, fields, base_updated_at: base });
const evidence: GateRow = { entity: 'evidence', op: 'create', fields: { title: 'Signed minutes', upload_id: 'u-1' }, links: [{ object_type: 'activity', object_id: 'AC-RA1-0002' }] };
const card = (fields: Record<string, unknown>) => update('AC-RA1-0002', fields);
const waiting = (submissionId: string, rows: GateRow[], approver: string | null = 'mike'): Waiting => ({ submissionId, rows, approver });

describe('replaceWaiting', () => {
  it('sends the change as it is when nothing of the sender is waiting for the item', () => {
    const rows = [card({ due_date: '2026-12-11' })];
    expect(replaceWaiting(rows, [], { keepFields: false, approver: 'mike' })).toEqual({ rows, replaces: [], sameAs: null });
    // A waiting change to another item is left alone.
    const other = waiting('w1', [update('AC-RA1-0003', { due_date: '2027-01-31' })]);
    expect(replaceWaiting(rows, [other], { keepFields: false, approver: 'mike' }).replaces).toEqual([]);
  });

  it('replaces a waiting change to the same item, the card sending the whole change', () => {
    const before = waiting('w1', [card({ blocker: 'admin delays', due_date: '2026-12-11', date_change_reason: 'just wanted to change' })]);
    const rows = [card({ blocker: 'admin delays', due_date: '2026-12-11', date_change_reason: 'admin delays' })];
    const plan = replaceWaiting(rows, [before], { keepFields: false, approver: 'mike' });
    expect(plan.replaces).toEqual(['w1']);
    expect(plan.sameAs).toBeNull();
    expect(plan.rows).toEqual(rows);
  });

  it('on the card, a field put back as it was is not carried over from the waiting change', () => {
    const before = waiting('w1', [card({ blocker: 'admin delays', due_date: '2026-12-11' })]);
    const plan = replaceWaiting([card({ due_date: '2026-12-11' })], [before], { keepFields: false, approver: 'mike' });
    expect(plan.rows[0]!.fields).toEqual({ due_date: '2026-12-11' });
  });

  it('on the chart, keeps the other details of the waiting change, the new dates on top', () => {
    const before = waiting('w1', [card({ blocker: 'admin delays', owner_person_id: 'p-1', due_date: '2026-12-11', date_change_reason: 'admin delays' })]);
    const plan = replaceWaiting([card({ due_date: '2026-12-18', date_change_reason: 'one more week' })], [before], { keepFields: true, approver: 'mike' });
    expect(plan.rows).toHaveLength(1);
    expect(plan.rows[0]!.fields).toEqual({ blocker: 'admin delays', owner_person_id: 'p-1', due_date: '2026-12-18', date_change_reason: 'one more week' });
    expect(plan.replaces).toEqual(['w1']);
  });

  it('on the card, a waiting change it did not show keeps its details: sent from another tab meanwhile', () => {
    // The card opened with w1 waiting; another tab then sent w2, with a next action.
    const one = waiting('w1', [card({ due_date: '2026-12-11' })]);
    const two = waiting('w2', [card({ due_date: '2026-12-11', next_action: 'Call the ministry' })]);
    const plan = replaceWaiting([card({ blocker: 'admin delays' })], [one, two], { keepFields: false, seen: ['w1'], approver: 'mike' });
    expect(plan.rows[0]!.fields).toEqual({ due_date: '2026-12-11', next_action: 'Call the ministry', blocker: 'admin delays' });
    expect(plan.replaces).toEqual(['w1', 'w2']);
    // A card that showed no waiting change keeps everything waiting.
    const blind = replaceWaiting([card({ blocker: 'admin delays' })], [one], { keepFields: false, seen: [], approver: 'mike' });
    expect(blind.rows[0]!.fields).toEqual({ due_date: '2026-12-11', blocker: 'admin delays' });
  });

  it('keeps what else was waiting with it: other items and evidence travel with the new change', () => {
    const before = waiting('w1', [card({ due_date: '2026-12-11' }), update('DL-RA1-002', { due_date: '2027-01-31' }, 'deliverable'), evidence]);
    const rows = [card({ due_date: '2026-12-18', date_change_reason: 'one more week' })];
    const plan = replaceWaiting(rows, [before], { keepFields: false, approver: 'mike' });
    expect(plan.rows.map((r) => `${r.entity}:${r.id ?? ''}`)).toEqual(['activity:AC-RA1-0002', 'deliverable:DL-RA1-002', 'evidence:']);
    expect(plan.rows[0]).toEqual(rows[0]);
  });

  it('on the card that listed its files, sends the files the card still has, and no other file for the item', () => {
    const file = (title: string, upload: string, id = 'AC-RA1-0002'): GateRow => ({ entity: 'evidence_item', op: 'create', fields: { title }, links: [{ object_type: 'activity', object_id: id }], upload_id: upload });
    const other = file('Minutes for another activity', 'u-9', 'AC-RA1-0003');
    const before = waiting('w1', [card({ status: 'complete' }), file('Closing report', 'u-1'), file('Wrong file', 'u-2'), other]);
    // The card kept the closing report, took the wrong file off and added a letter.
    const rows = [card({ status: 'complete' }), file('Closing report', 'u-1'), file('Handover letter', 'u-3')];
    const plan = replaceWaiting(rows, [before], { keepFields: false, seen: ['w1'], files: true, approver: 'mike' });
    expect(plan.rows.map((r) => r.upload_id ?? r.id)).toEqual(['AC-RA1-0002', 'u-1', 'u-3', 'u-9']);
    expect(plan.replaces).toEqual(['w1']);
    // A page that did not list the files keeps them all; so does the Gantt chart, which shows none.
    const older = replaceWaiting(rows, [before], { keepFields: false, seen: ['w1'], approver: 'mike' });
    expect(older.rows.map((r) => r.upload_id ?? r.id)).toEqual(['AC-RA1-0002', 'u-1', 'u-3', 'u-2', 'u-9']);
    const chart = replaceWaiting([card({ due_date: '2026-12-18' })], [before], { keepFields: true, files: true, seen: ['w1'], approver: 'mike' });
    expect(chart.rows.map((r) => r.upload_id ?? r.id)).toEqual(['AC-RA1-0002', 'u-1', 'u-2', 'u-9']);
    // A waiting request the card did not show keeps its files too.
    const unseen = replaceWaiting(rows, [before], { keepFields: false, seen: [], files: true, approver: 'mike' });
    expect(unseen.rows.map((r) => r.upload_id ?? r.id)).toEqual(['AC-RA1-0002', 'u-1', 'u-3', 'u-2', 'u-9']);
  });

  it('on the card, a waiting change that only attached a file is redone, not sent a second time', () => {
    const file = (title: string, upload: string): GateRow => ({ entity: 'evidence_item', op: 'create', fields: { title }, links: [{ object_type: 'activity', object_id: 'AC-RA1-0002' }], upload_id: upload });
    const before = waiting('w1', [card({}), file('Closing report', 'u-1')]);
    const opts = { keepFields: false, seen: ['w1'], files: true, approver: 'mike' };
    // Sent again as the card shows it: it is already waiting, so nothing new goes.
    const again = replaceWaiting([card({}), file('Closing report', 'u-1')], [before], opts);
    expect(again.sameAs).toBe('w1');
    // With a field changed, or the file's title, the new change replaces it and carries the file once.
    const changed = replaceWaiting([card({ blocker: 'admin delays' }), file('Closing report', 'u-1')], [before], opts);
    expect(changed.replaces).toEqual(['w1']);
    expect(changed.rows.map((r) => r.upload_id ?? r.id)).toEqual(['AC-RA1-0002', 'u-1']);
    const retitled = replaceWaiting([card({}), file('Final closing report', 'u-1')], [before], opts);
    expect(retitled.replaces).toEqual(['w1']);
    expect(retitled.sameAs).toBeNull();
    expect(retitled.rows).toEqual([card({}), file('Final closing report', 'u-1')]);
    // "Nothing changed" (the card says nothing of files) and a page that did not list them replace nothing.
    expect(replaceWaiting([card({})], [before], { keepFields: false, seen: ['w1'], approver: 'mike' }).replaces).toEqual([]);
    expect(replaceWaiting([card({}), file('Closing report', 'u-1')], [before], { ...opts, seen: [] }).replaces).toEqual([]);
  });

  it('replaces every waiting copy, and takes along a row only once', () => {
    const one = waiting('w1', [card({ due_date: '2026-12-11' }), evidence]);
    const two = waiting('w2', [card({ due_date: '2026-12-11' }), evidence]);
    const plan = replaceWaiting([card({ due_date: '2026-12-11', blocker: 'admin delays' })], [one, two], { keepFields: false, approver: 'mike' });
    expect(plan.replaces).toEqual(['w1', 'w2']);
    expect(plan.rows.filter((r) => r.entity === 'evidence')).toHaveLength(1);
  });

  it('finds the same change already waiting, to the same person: nothing new to send', () => {
    const fields = { blocker: 'admin delays', due_date: '2026-12-11' };
    const before = waiting('w1', [card({ due_date: '2026-12-11', blocker: 'admin delays' })]);
    expect(replaceWaiting([card(fields)], [before], { keepFields: false, approver: 'mike' }).sameAs).toBe('w1');
    // Sent to someone else this time: a new request, which replaces the first.
    const elsewhere = replaceWaiting([card(fields)], [before], { keepFields: false, approver: 'marie' });
    expect(elsewhere.sameAs).toBeNull();
    expect(elsewhere.replaces).toEqual(['w1']);
  });

  it('"Nothing changed" never replaces a change that is waiting', () => {
    const before = waiting('w1', [card({ due_date: '2026-12-11' })]);
    expect(replaceWaiting([card({})], [before], { keepFields: false, approver: null }).replaces).toEqual([]);
  });
});

describe('sameRows', () => {
  it('ignores the order of rows and of fields', () => {
    expect(sameRows([card({ a: 1, b: 2 }), evidence], [evidence, card({ b: 2, a: 1 })])).toBe(true);
    expect(sameRows([card({ a: 1 })], [card({ a: 2 })])).toBe(false);
    expect(sameRows([card({ a: 1 })], [card({ a: 1 }), evidence])).toBe(false);
  });
});
