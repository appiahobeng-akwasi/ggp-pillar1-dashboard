// The single-record forms (decisions 152 to 154): the pure code that says which fields each form
// has and turns answers into one submission row. Also the inventory behind the user guide's table
// "what you can do without a workbook": every column of the four delivery sheets is either on a
// form or on the short list of columns that stay with the workbook.
import { describe, expect, it } from 'vitest';
import { firstItemTitle, inRecordOrder, PARENT_FIELDS } from '../../src/lib/approvals';
import { SHEETS } from '../../src/lib/bulk/map';
import { ENTITY_SPECS } from '../../src/lib/gate/entities';
import { TEMPLATE_SHEETS } from '../../src/lib/gate/template';
import { cardFields } from '../../src/lib/item-rows';
import {
  ADD_SECTIONS,
  ADDABLE,
  DETAIL_FIELDS,
  fieldsOf,
  isAddable,
  parentFields,
  parentValue,
  readSingle,
  REFORM_SECTIONS,
  singleCreateRow,
  singleRowFromForm,
  singleUpdateRow,
  singleValue,
  type Addable,
  type Parent,
} from '../../src/lib/single-record';
import { mayAssignOwner, mayPropose } from '../../src/lib/single-record-server';

const PARENTS: Parent[] = [
  { value: parentValue('reform', 'RA1'), reform: 'RA1', label: 'RA1 · Agricultural Finance' },
  { value: parentValue('workstream', 'WS-RA1-01'), reform: 'RA1', label: 'WS-RA1-01 · Credit guarantees' },
  { value: parentValue('deliverable', 'DL-RA1-001'), reform: 'RA1', label: 'DL-RA1-001 · Reform note' },
];
const SHEET_OF: Record<Addable, string> = { workstream: 'Workstreams', deliverable: 'Deliverables', activity: 'Activities', milestone: 'Milestones' };

describe('who is offered the forms', () => {
  it('administrators, reform leads and contributors may propose; viewers, counterparts and the MERL officer may not', () => {
    for (const role of ['super_admin', 'programme_admin', 'reform_lead', 'contributor']) expect(mayPropose({ role }), role).toBe(true);
    for (const role of ['viewer_internal', 'viewer_counterpart', 'merl_officer']) expect(mayPropose({ role }), role).toBe(false);
  });

  it('only administrators and reform leads name the person who updates an item (decision 23)', () => {
    for (const role of ['super_admin', 'programme_admin', 'reform_lead']) expect(mayAssignOwner({ role }), role).toBe(true);
    expect(mayAssignOwner({ role: 'contributor' })).toBe(false);
    for (const entity of ADDABLE) {
      expect(fieldsOf(ADD_SECTIONS[entity], false).map((f) => f.name), entity).not.toContain('owner_person_id');
      expect(fieldsOf(ADD_SECTIONS[entity], true).map((f) => f.name), entity).toContain('owner_person_id');
    }
  });
});

describe('the fields of each form', () => {
  it('a reform: its two names, lead institutions and scope note, exactly what a submission may change', () => {
    expect(fieldsOf(REFORM_SECTIONS, true).map((f) => f.name).sort()).toEqual([...ENTITY_SPECS['reform']!.writable].sort());
  });

  it.each(ADDABLE)('a new %s: every field is one a submission may write, with the list its choices come from', (entity) => {
    const spec = ENTITY_SPECS[entity]!;
    for (const field of fieldsOf(ADD_SECTIONS[entity], true)) {
      expect(spec.writable, field.name).toContain(field.name);
      if (field.kind === 'select') expect(field.list, field.name).toBe(spec.controlled[field.name]);
      if (field.kind === 'yes_no') expect(spec.booleans, field.name).toContain(field.name);
      if (field.kind === 'date') expect(spec.dates, field.name).toContain(field.name);
    }
  });

  it.each(ADDABLE)('the update card for a %s gained fields a submission may write, each once', (entity) => {
    const card = cardFields(entity, true);
    for (const field of DETAIL_FIELDS[entity]) {
      expect(ENTITY_SPECS[entity]!.writable, field.name).toContain(field.name);
      expect(card.filter((name) => name === field.name), field.name).toHaveLength(1);
    }
  });

  // The inventory (user guide, "Changing one record without a workbook"). A sheet column that
  // writes a field is on the add form and, unless it places the record, on the update card.
  // What is left is listed here, with the reason, and nowhere else.
  const WORKBOOK_ONLY: Record<Addable, string[]> = {
    workstream: ['rag_override', 'rag_override_reason'],
    deliverable: [],
    activity: [],
    milestone: [],
  };
  const PLACES = ['reform_id', 'workstream_id', 'deliverable_id'];

  it.each(ADDABLE)('%s: every column of its template sheet is on screen, or on the list that stays with the workbook', (entity) => {
    const sheet = SHEETS[SHEET_OF[entity]]!;
    const columns = TEMPLATE_SHEETS[SHEET_OF[entity]]!;
    const written = columns.flatMap((column) => {
      const map = sheet.columns[column]!;
      return 'field' in map ? [map.field] : 'person' in map ? [map.person] : 'yesNo' in map ? [map.yesNo] : [];
    }).filter((field) => field !== sheet.idColumn);
    const onAddForm = fieldsOf(ADD_SECTIONS[entity], true).map((f) => f.name);
    const onCard = cardFields(entity, true);
    const missingFromAdd = written.filter((field) => !PLACES.includes(field) && !onAddForm.includes(field));
    const missingFromCard = written.filter((field) => !PLACES.includes(field) && !onCard.includes(field));
    expect(missingFromAdd, 'add form').toEqual(WORKBOOK_ONLY[entity]);
    expect(missingFromCard, 'update card').toEqual(WORKBOOK_ONLY[entity]);
    // The parent is chosen once, when the record is added; moving a record stays with the workbook.
    expect(written.filter((field) => PLACES.includes(field)).length).toBeGreaterThan(0);
    // Columns that point at other records by ID are not fields of the record.
    const lists = columns.filter((column) => 'list' in sheet.columns[column]!);
    expect(lists.sort()).toEqual(entity === 'workstream' ? [] : entity === 'activity' ? ['depends_on'] : entity === 'milestone' ? ['evidence_ids'] : ['depends_on', 'evidence_ids']);
  });
});

describe('reading a form', () => {
  it('blank is nothing, progress is a whole number, yes and no are true and false', () => {
    expect(singleValue({ kind: 'text' }, '  ')).toBeNull();
    expect(singleValue({ kind: 'text' }, ' BCC ')).toBe('BCC');
    expect(singleValue({ kind: 'percent' }, '40')).toBe(40);
    expect(singleValue({ kind: 'percent' }, 'forty')).toBe('forty');
    expect(singleValue({ kind: 'yes_no' }, 'true')).toBe(true);
    expect(singleValue({ kind: 'yes_no' }, 'false')).toBe(false);
    expect(singleValue({ kind: 'yes_no' }, 'perhaps')).toBe('perhaps');
    expect(singleValue({ kind: 'date' }, null)).toBeNull();
  });

  it('reads only the fields of the form', () => {
    const answers: Record<string, string> = { name_en: 'Agricultural Finance', scope_note: '', reform_id: 'RA9', rag_override: 'green' };
    expect(readSingle(fieldsOf(REFORM_SECTIONS, true), (name) => answers[name])).toEqual({ name_en: 'Agricultural Finance', name_fr: null, lead_institutions: null, scope_note: null });
  });
});

describe('a change to a stored record', () => {
  const stored = { reform_id: 'RA1', name_en: 'Agricultural Finance', name_fr: null, lead_institutions: 'BCC', scope_note: 'Credit and guarantees', current_stage: 'technical_design' };
  const fields = fieldsOf(REFORM_SECTIONS, true);

  it('sends only what changed, with the version the person saw', () => {
    const row = singleUpdateRow('reform', 'RA1', stored, { name_en: 'Agricultural Finance', name_fr: null, lead_institutions: 'BCC', scope_note: 'Credit, guarantees and warehouse receipts' }, fields, 'v7');
    expect(row).toEqual({ entity: 'reform', op: 'update', id: 'RA1', fields: { scope_note: 'Credit, guarantees and warehouse receipts' }, base_updated_at: 'v7' });
  });

  it('one field changed is one field sent', () => {
    expect(singleUpdateRow('reform', 'RA1', stored, { ...stored, name_fr: 'Finance agricole' }, fields, 'v7').fields).toEqual({ name_fr: 'Finance agricole' });
  });

  it('nothing changed is no fields', () => {
    expect(singleUpdateRow('reform', 'RA1', stored, { name_en: 'Agricultural Finance', name_fr: '', lead_institutions: 'BCC', scope_note: 'Credit and guarantees' }, fields, 'v7').fields).toEqual({});
  });

  it('a required field left blank is not a change; an optional one is cleared', () => {
    expect(singleUpdateRow('reform', 'RA1', stored, { name_en: null, scope_note: null }, fields, 'v7').fields).toEqual({ scope_note: null });
  });

  it('never sends a field that is not on the form, whatever is posted', () => {
    expect(singleUpdateRow('reform', 'RA1', stored, { reform_id: 'RA9', current_stage: 'adopted', rag_override: 'green' }, fields, 'v7').fields).toEqual({});
  });
});

describe('where a new record goes', () => {
  it('each kind of record under its own kind of parent', () => {
    expect(parentFields('workstream', 'reform:RA1', PARENTS)).toEqual({ reform_id: 'RA1' });
    expect(parentFields('deliverable', 'workstream:WS-RA1-01', PARENTS)).toEqual({ workstream_id: 'WS-RA1-01' });
    expect(parentFields('activity', 'deliverable:DL-RA1-001', PARENTS)).toEqual({ deliverable_id: 'DL-RA1-001' });
    expect(parentFields('milestone', 'deliverable:DL-RA1-001', PARENTS)).toEqual({ scope: 'reform', reform_id: 'RA1', deliverable_id: 'DL-RA1-001' });
    expect(parentFields('milestone', 'reform:RA1', PARENTS)).toEqual({ scope: 'reform', reform_id: 'RA1' });
  });

  it('refuses a place that was not offered, a parent of the wrong kind, and no choice at all', () => {
    expect(parentFields('deliverable', 'workstream:WS-RA2-01', PARENTS)).toBeNull();
    expect(parentFields('workstream', 'workstream:WS-RA1-01', PARENTS)).toBeNull();
    expect(parentFields('activity', 'reform:RA1', PARENTS)).toBeNull();
    expect(parentFields('milestone', '', PARENTS)).toBeNull();
    expect(parentFields('milestone', null, PARENTS)).toBeNull();
  });

  it('a new record carries its place and the answers given, and no ID', () => {
    const row = singleCreateRow('deliverable', { workstream_id: 'WS-RA1-01' }, { name: 'Warehouse receipt regulation', description: null, status: 'not_started', progress_pct: 0 });
    expect(row).toEqual({ entity: 'deliverable', op: 'create', fields: { workstream_id: 'WS-RA1-01', name: 'Warehouse receipt regulation', status: 'not_started', progress_pct: 0 } });
  });

  it('only the four kinds of delivery record can be added', () => {
    for (const entity of ADDABLE) expect(isAddable(entity)).toBe(true);
    for (const other of ['reform', 'risk', 'decision', 'new', undefined]) expect(isAddable(other)).toBe(false);
  });
});

describe('the row the browser builds for live hints is the row the server builds', () => {
  it('for a change to a reform', () => {
    const answers: Record<string, string> = { name_en: 'Agricultural Finance', name_fr: 'Finance agricole', lead_institutions: 'BCC', scope_note: 'Credit' };
    const stored = { name_en: 'Agricultural Finance', name_fr: null, lead_institutions: 'BCC', scope_note: 'Credit' };
    const fields = fieldsOf(REFORM_SECTIONS, true);
    expect(singleRowFromForm({ op: 'update', entity: 'reform', id: 'RA1', fields }, (name) => answers[name], stored, 'v1')).toEqual(
      singleUpdateRow('reform', 'RA1', stored, readSingle(fields, (name) => answers[name]), fields, 'v1'),
    );
  });

  it('for a new activity, placed by the choice on the form', () => {
    const answers: Record<string, string> = { parent: 'deliverable:DL-RA1-001', name: 'Consult the banks', status: 'not_started', progress_pct: '0' };
    const fields = fieldsOf(ADD_SECTIONS.activity, false);
    expect(singleRowFromForm({ op: 'create', entity: 'activity', fields, parents: PARENTS }, (name) => answers[name], {}, '').fields).toEqual({
      deliverable_id: 'DL-RA1-001',
      name: 'Consult the banks',
      status: 'not_started',
      progress_pct: 0,
    });
  });
});

describe('what the approver reads for a new record', () => {
  it('its fields come in the order of the record, where it belongs first, whatever order they were stored in', () => {
    const stored = ['name', 'status', 'due_date', 'start_date', 'description', 'next_action', 'progress_pct', 'workstream_id', 'instrument_type'].map((field) => ({ field }));
    expect(inRecordOrder('deliverable', stored).map((c) => c.field)).toEqual(['workstream_id', 'name', 'description', 'start_date', 'due_date', 'status', 'progress_pct', 'next_action', 'instrument_type']);
  });

  it('a field the record does not know goes last, and an unknown kind of record is left as it is', () => {
    expect(inRecordOrder('milestone', [{ field: 'made_up' }, { field: 'name' }]).map((c) => c.field)).toEqual(['name', 'made_up']);
    expect(inRecordOrder('nothing', [{ field: 'b' }, { field: 'a' }]).map((c) => c.field)).toEqual(['b', 'a']);
  });

  it('the inbox names an update by its first item: ID and name, or the name alone for a record that has no ID yet', () => {
    expect(firstItemTitle({ type: 'milestone', id: 'MS-008', name: 'Working group set up' })).toBe('MS-008: Working group set up');
    expect(firstItemTitle({ type: 'reform', id: 'RA1', name: 'Agricultural Finance' })).toBe('RA1: Agricultural Finance');
    expect(firstItemTitle({ type: 'deliverable', id: null, name: 'Warehouse receipt regulation' })).toBe('Warehouse receipt regulation');
    expect(firstItemTitle({ type: 'milestone', id: 'MS-008', name: null })).toBe('MS-008');
  });

  it('the fields that say where a record belongs are shown with the name of what they point at', () => {
    expect(PARENT_FIELDS).toEqual({ reform_id: 'reform', workstream_id: 'workstream', deliverable_id: 'deliverable' });
  });
});
