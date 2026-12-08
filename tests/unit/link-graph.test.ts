// The Connections graph (decision 213): building dots and lines from rows, the filters, "near
// this", folding a crowded graph, and a layout that is the same every time.
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_KINDS,
  FRAME,
  MAX_DOTS,
  buildGraph,
  capGraph,
  filterGraph,
  foldLeaves,
  layoutGraph,
  nearTo,
  nodeLabel,
  nodeTitle,
  recordHref,
  shorten,
  type Graph,
  type GraphRows,
  type NodeKind,
} from '../../src/lib/link-graph';

type Item = GraphRows['items'][number];
const item = (object_type: Item['object_type'], object_id: string, parent_type: string | null, parent_id: string | null, reform_id: string | null, extra: Partial<Item> = {}): Item => ({
  object_type,
  object_id,
  name: `Name of ${object_id}`,
  status: 'on_track',
  reform_id,
  parent_type,
  parent_id,
  owner_institution: null,
  is_sample: false,
  ...extra,
});

/** Two reforms. RA1 has a full chain; evidence EV-001 and decision DC-001 reach across both. */
function rows(): GraphRows {
  return {
    reforms: [
      { reform_id: 'RA1', name_en: 'Agricultural Finance', name_fr: 'Financement agricole' },
      { reform_id: 'RA2', name_en: 'Agricultural Insurance', name_fr: null },
    ],
    items: [
      item('workstream', 'WS-RA1-01', 'reform', 'RA1', 'RA1', { owner_institution: 'BCC' }),
      item('deliverable', 'DL-RA1-001', 'workstream', 'WS-RA1-01', 'RA1'),
      item('deliverable', 'DL-RA1-002', 'workstream', 'WS-RA1-01', 'RA1', { owner_institution: 'BCC / relevant public institutions to confirm' }),
      item('activity', 'AC-RA1-0001', 'deliverable', 'DL-RA1-001', 'RA1'),
      item('milestone', 'MS-001', 'deliverable', 'DL-RA1-001', 'RA1'),
      item('milestone', 'MS-002', 'reform', 'RA1', 'RA1'),
      // Programme-wide: no reform, no parent.
      item('milestone', 'MS-090', null, null, null),
      item('workstream', 'WS-RA2-01', 'reform', 'RA2', 'RA2'),
    ],
    evidence: [
      { evidence_id: 'EV-001', title: 'Diagnostic report', validation_status: 'pending', link_count: 5 },
      { evidence_id: 'EV-002', title: 'Meeting record', validation_status: 'validated', link_count: 0 },
    ],
    risks: [{ risk_id: 'RK-001', description: 'Sequencing depends on coordination', status: 'open', link_count: 1, beyond_reform: 0 }],
    decisions: [{ decision_id: 'DC-001', summary: 'Advance the reform', status: 'open', link_count: 3, beyond_reform: 1 }],
    indicators: [{ indicator_code: 'O1.1', name_en: 'Reforms adopted', name_fr: 'Réformes adoptées' }],
    links: [
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'deliverable', to_id: 'DL-RA1-001' },
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'reform', to_id: 'RA1' },
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'reform_stage', to_id: 'PT-001' },
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'reform', to_id: 'RA2' },
      // The other end is a record this person may not read, so it is not in the rows.
      { kind: 'supports', from_type: 'evidence', from_id: 'EV-001', to_type: 'deliverable', to_id: 'DL-RA3-001' },
      { kind: 'threatens', from_type: 'risk', from_id: 'RK-001', to_type: 'reform', to_id: 'RA1' },
      { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'reform', to_id: 'RA1' },
      { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'reform', to_id: 'RA2' },
      { kind: 'decided', from_type: 'decision', from_id: 'DC-001', to_type: 'deliverable', to_id: 'DL-RA1-001' },
      { kind: 'measures', from_type: 'indicator', from_id: 'O1.1', to_type: 'reform', to_id: 'RA1' },
      { kind: 'waits', from_type: 'milestone', from_id: 'MS-002', to_type: 'milestone', to_id: 'MS-001' },
    ],
    stages: [{ stage_record_id: 'PT-001', reform_id: 'RA1', label_en: 'Consultation', label_fr: 'Consultation publique' }],
  };
}

const ALL = new Set<NodeKind>([...DEFAULT_KINDS, 'indicator']);
const keys = (graph: Graph) => graph.nodes.map((n) => n.key).sort();
const node = (graph: Graph, key: string) => graph.nodes.find((n) => n.key === key)!;
const has = (graph: Graph, from: string, to: string, kind: string) => graph.links.some((l) => l.from === from && l.to === to && l.kind === kind);

describe('building the graph', () => {
  const graph = buildGraph(rows(), 'en');

  it('draws one dot per record', () => {
    const count = (kind: NodeKind) => graph.nodes.filter((n) => n.kind === kind).length;
    expect({ reform: count('reform'), workstream: count('workstream'), deliverable: count('deliverable'), activity: count('activity'), milestone: count('milestone') }).toEqual({
      reform: 2,
      workstream: 2,
      deliverable: 2,
      activity: 1,
      milestone: 3,
    });
    expect({ evidence: count('evidence'), risk: count('risk'), decision: count('decision'), indicator: count('indicator') }).toEqual({ evidence: 2, risk: 1, decision: 1, indicator: 1 });
  });

  it('draws one decision with three links as one dot with three lines', () => {
    expect(graph.nodes.filter((n) => n.kind === 'decision')).toHaveLength(1);
    expect(graph.links.filter((l) => l.from === 'decision:DC-001')).toHaveLength(3);
  });

  it('joins the delivery chain: reform, workstream, deliverable, activity and milestone', () => {
    expect(has(graph, 'reform:RA1', 'workstream:WS-RA1-01', 'chain')).toBe(true);
    expect(has(graph, 'workstream:WS-RA1-01', 'deliverable:DL-RA1-001', 'chain')).toBe(true);
    expect(has(graph, 'deliverable:DL-RA1-001', 'activity:AC-RA1-0001', 'chain')).toBe(true);
    expect(has(graph, 'deliverable:DL-RA1-001', 'milestone:MS-001', 'chain')).toBe(true);
    // A milestone under no deliverable hangs from its reform.
    expect(has(graph, 'reform:RA1', 'milestone:MS-002', 'chain')).toBe(true);
  });

  it('joins a programme-wide milestone to no reform', () => {
    expect(node(graph, 'milestone:MS-090').reformId).toBeNull();
    expect(graph.links.filter((l) => l.from === 'milestone:MS-090' || l.to === 'milestone:MS-090')).toEqual([]);
  });

  it('draws a link to a pathway stage as a link to that reform, and keeps the name of the stage', () => {
    const toRa1 = graph.links.filter((l) => l.from === 'evidence:EV-001' && l.to === 'reform:RA1');
    // The direct link and the link through the stage are one line.
    expect(toRa1).toHaveLength(1);
    expect(toRa1[0]!.stages).toEqual(['Consultation']);
    expect(buildGraph(rows(), 'fr').links.find((l) => l.from === 'evidence:EV-001' && l.to === 'reform:RA1')!.stages).toEqual(['Consultation publique']);
  });

  it('leaves out a link whose other end the person may not read', () => {
    expect(graph.links.some((l) => l.to === 'deliverable:DL-RA3-001')).toBe(false);
    expect(graph.nodes.some((n) => n.id === 'DL-RA3-001')).toBe(false);
  });

  it('keeps two spellings of an institution as two dots, and joins each to what it owns', () => {
    expect(graph.nodes.filter((n) => n.kind === 'institution').map((n) => n.id).sort()).toEqual(['BCC', 'BCC / relevant public institutions to confirm']);
    expect(has(graph, 'institution:BCC', 'workstream:WS-RA1-01', 'owns')).toBe(true);
    expect(has(graph, 'institution:BCC / relevant public institutions to confirm', 'deliverable:DL-RA1-002', 'owns')).toBe(true);
    expect(graph.links.filter((l) => l.kind === 'owns')).toHaveLength(2);
  });

  it('gives an item with no owner the nearest owner above it', () => {
    expect(node(graph, 'deliverable:DL-RA1-001').owner).toBe('BCC');
    expect(node(graph, 'activity:AC-RA1-0001').owner).toBe('BCC');
    expect(node(graph, 'deliverable:DL-RA1-002').owner).toBe('BCC / relevant public institutions to confirm');
    expect(node(graph, 'workstream:WS-RA2-01').owner).toBeNull();
    expect(node(graph, 'milestone:MS-090').owner).toBeNull();
  });

  it('marks evidence that is not validated, whether it waits for review or was rejected', () => {
    expect(node(graph, 'evidence:EV-001').pending).toBe(true);
    expect(node(graph, 'evidence:EV-002').pending).toBe(false);
    // Rejected evidence must not look validated: it is hollow too.
    const withRejected = rows();
    withRejected.evidence[1]!.validation_status = 'rejected';
    expect(node(buildGraph(withRejected, 'en'), 'evidence:EV-002').pending).toBe(true);
  });

  it('names reforms and indicators in the reader’s language, falling back to English', () => {
    const fr = buildGraph(rows(), 'fr');
    expect(node(fr, 'reform:RA1').name).toBe('Financement agricole');
    expect(node(fr, 'reform:RA2').name).toBe('Agricultural Insurance');
    expect(node(fr, 'indicator:O1.1').name).toBe('Réformes adoptées');
  });

  it('draws a dependency from the item that waits to the item it waits for', () => {
    expect(has(graph, 'milestone:MS-002', 'milestone:MS-001', 'waits')).toBe(true);
  });
});

describe('filters', () => {
  const graph = buildGraph(rows(), 'en');

  it('leaves indicators out until they are asked for', () => {
    const shown = filterGraph(graph, { reform: null, kinds: new Set(DEFAULT_KINDS) });
    expect(shown.nodes.some((n) => n.kind === 'indicator')).toBe(false);
    expect(shown.links.some((l) => l.kind === 'measures')).toBe(false);
    expect(filterGraph(graph, { reform: null, kinds: ALL }).nodes.some((n) => n.kind === 'indicator')).toBe(true);
  });

  it('takes a record type and its lines away, but never the reforms', () => {
    const shown = filterGraph(graph, { reform: null, kinds: new Set<NodeKind>(['workstream']) });
    expect(keys(shown)).toEqual(['reform:RA1', 'reform:RA2', 'workstream:WS-RA1-01', 'workstream:WS-RA2-01']);
    expect(shown.links.every((l) => l.kind === 'chain')).toBe(true);
  });

  it('shows one reform with whatever is linked into it', () => {
    const shown = filterGraph(graph, { reform: 'RA1', kinds: ALL });
    const shownKeys = keys(shown);
    for (const key of ['reform:RA1', 'workstream:WS-RA1-01', 'milestone:MS-002', 'evidence:EV-001', 'risk:RK-001', 'decision:DC-001', 'institution:BCC', 'indicator:O1.1']) expect(shownKeys).toContain(key);
    // Not the other reform, not programme-wide milestones, not evidence linked to nothing here.
    for (const key of ['reform:RA2', 'workstream:WS-RA2-01', 'milestone:MS-090', 'evidence:EV-002']) expect(shownKeys).not.toContain(key);
    expect(shown.links.some((l) => l.to === 'reform:RA2')).toBe(false);
  });
});

describe('near this', () => {
  const graph = buildGraph(rows(), 'en');

  it('keeps a record and everything within two links of it', () => {
    const near = nearTo(graph, 'activity:AC-RA1-0001')!;
    expect(keys(near)).toEqual(['activity:AC-RA1-0001', 'decision:DC-001', 'deliverable:DL-RA1-001', 'evidence:EV-001', 'milestone:MS-001', 'workstream:WS-RA1-01']);
  });

  it('is null for a record that is not on the graph', () => {
    expect(nearTo(graph, 'deliverable:DL-RA9-999')).toBeNull();
  });
});

describe('folding a crowded graph', () => {
  const graph = buildGraph(rows(), 'en');

  it('leaves a small graph as it is', () => {
    expect(foldLeaves(graph)).toBe(graph);
  });

  it('folds activities and milestones into their deliverable, with their count and their lines', () => {
    const folded = foldLeaves(graph, 3);
    expect(folded.nodes.some((n) => n.key === 'activity:AC-RA1-0001' || n.key === 'milestone:MS-001')).toBe(false);
    expect(node(folded, 'deliverable:DL-RA1-001').folded).toBe(2);
    // A milestone under no deliverable stays, and its dependency now points at the deliverable.
    expect(folded.nodes.some((n) => n.key === 'milestone:MS-002')).toBe(true);
    expect(has(folded, 'milestone:MS-002', 'deliverable:DL-RA1-001', 'waits')).toBe(true);
    // The first graph is not changed.
    expect(node(graph, 'deliverable:DL-RA1-001').folded).toBe(0);
  });

  it('never folds away the record that must show (the open one, or the centre of "near this")', () => {
    const folded = foldLeaves(graph, 3, 'milestone:MS-001');
    expect(folded.nodes.some((n) => n.key === 'milestone:MS-001')).toBe(true);
    expect(folded.nodes.some((n) => n.key === 'activity:AC-RA1-0001')).toBe(false);
    expect(node(folded, 'deliverable:DL-RA1-001').folded).toBe(1);
    expect(has(folded, 'deliverable:DL-RA1-001', 'milestone:MS-001', 'chain')).toBe(true);
  });

  it('thins a drawing of more than 80 dots', () => {
    expect(MAX_DOTS).toBe(80);
  });
});

describe('the most one drawing holds', () => {
  const graph = buildGraph(rows(), 'en');

  it('leaves a graph within the limit as it is', () => {
    expect(capGraph(graph)).toBe(graph);
    expect(capGraph(graph, graph.nodes.length)).toBe(graph);
  });

  it('keeps the reforms, then the records with the most links, and drops the lines of the rest', () => {
    const capped = capGraph(graph, 5);
    // Both reforms, then the deliverable and the workstream (the most links), then DC-001, which
    // ties with EV-001 on three links and comes first by key.
    expect(keys(capped)).toEqual(['decision:DC-001', 'deliverable:DL-RA1-001', 'reform:RA1', 'reform:RA2', 'workstream:WS-RA1-01']);
    const kept = new Set(keys(capped));
    expect(capped.links.every((l) => kept.has(l.from) && kept.has(l.to))).toBe(true);
    expect(has(capped, 'decision:DC-001', 'deliverable:DL-RA1-001', 'decided')).toBe(true);
    expect(capped.links.some((l) => l.from === 'evidence:EV-001')).toBe(false);
  });

  it('keeps the records it is told to keep before better connected ones', () => {
    const capped = capGraph(graph, 5, new Set(['evidence:EV-002', 'milestone:MS-090']));
    expect(keys(capped)).toEqual(['deliverable:DL-RA1-001', 'evidence:EV-002', 'milestone:MS-090', 'reform:RA1', 'reform:RA2']);
  });

  it('always keeps the record that must show, even when more records than fit are told to stay', () => {
    // In the Gaps view every record with a gap is told to stay. When there are more of them than
    // the drawing holds, the open record must not be the one that is left out.
    const others = new Set(keys(graph).filter((k) => !k.startsWith('reform:')));
    const without = new Set(keys(capGraph(graph, 5, others)));
    const leftOut = keys(graph).filter((k) => !without.has(k));
    const mustShow = leftOut[leftOut.length - 1]!;
    const capped = capGraph(graph, 5, others, mustShow);
    expect(keys(capped)).toHaveLength(5);
    expect(keys(capped)).toContain(mustShow);
    expect(keys(capped)).toEqual(expect.arrayContaining(['reform:RA1', 'reform:RA2']));
    // With no such record the choice is as before.
    expect(keys(capGraph(graph, 5, others, null))).toEqual([...without].sort());
  });

  it('chooses the same records whatever order they arrive in', () => {
    const reversed = { nodes: [...graph.nodes].reverse(), links: [...graph.links].reverse() };
    expect(keys(capGraph(reversed, 6))).toEqual(keys(capGraph(graph, 6)));
  });
});

describe('layout', () => {
  const graph = filterGraph(buildGraph(rows(), 'en'), { reform: null, kinds: ALL });
  const placed = layoutGraph(graph);

  it('puts the same records in the same places every time, whatever order they arrive in', () => {
    expect(layoutGraph(graph)).toEqual(placed);
    expect(layoutGraph({ nodes: [...graph.nodes].reverse(), links: [...graph.links].reverse() })).toEqual(placed);
  });

  it('keeps every dot inside the frame, with room to follow the pointer', () => {
    for (const n of placed.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(FRAME.pad);
      expect(n.x).toBeLessThanOrEqual(FRAME.width - FRAME.pad);
      expect(n.y).toBeGreaterThanOrEqual(FRAME.pad);
      expect(n.y).toBeLessThanOrEqual(FRAME.height - FRAME.pad);
    }
  });

  it('puts no two dots on the same spot', () => {
    const spots = new Set(placed.nodes.map((n) => `${n.x},${n.y}`));
    expect(spots.size).toBe(placed.nodes.length);
  });

  it('draws a reform larger than an activity, and counts each dot’s lines', () => {
    const reform = placed.nodes.find((n) => n.key === 'reform:RA1')!;
    const activity = placed.nodes.find((n) => n.key === 'activity:AC-RA1-0001')!;
    expect(reform.r).toBeGreaterThan(activity.r);
    expect(activity.degree).toBe(1);
  });

  it('points each line at its two dots', () => {
    for (const l of placed.links) {
      expect(placed.nodes[l.a]!.key).toBe(l.from);
      expect(placed.nodes[l.b]!.key).toBe(l.to);
    }
  });

  it('lays out a graph with one dot, or none', () => {
    expect(layoutGraph({ nodes: [], links: [] }).nodes).toEqual([]);
    const one = layoutGraph({ nodes: [graph.nodes.find((n) => n.key === 'reform:RA1')!], links: [] });
    expect(one.nodes[0]).toMatchObject({ x: FRAME.width / 2, y: FRAME.height / 2 });
  });
});

describe('names and addresses', () => {
  it('opens each kind of record on its own page', () => {
    expect(recordHref({ kind: 'deliverable', id: 'DL-RA1-001' })).toBe('/items/deliverable/DL-RA1-001');
    expect(recordHref({ kind: 'milestone', id: 'MS-001' })).toBe('/items/milestone/MS-001');
    expect(recordHref({ kind: 'reform', id: 'RA1' })).toBe('/pathway?reform=RA1');
    expect(recordHref({ kind: 'risk', id: 'RK-001' })).toBe('/risks?risk=RK-001');
    expect(recordHref({ kind: 'decision', id: 'DC-001' })).toBe('/governance?decision=DC-001');
    expect(recordHref({ kind: 'indicator', id: 'O1.1' })).toBe('/merl?indicator=O1.1');
  });

  it('has no page to open for evidence or an institution', () => {
    expect(recordHref({ kind: 'evidence', id: 'EV-001' })).toBeNull();
    expect(recordHref({ kind: 'institution', id: 'BCC' })).toBeNull();
  });

  it('titles a record with its ID and name, and an institution with its name', () => {
    expect(nodeTitle({ kind: 'risk', id: 'RK-001', name: 'Sequencing depends on coordination' })).toBe('RK-001: Sequencing depends on coordination');
    expect(nodeTitle({ kind: 'institution', id: 'BCC', name: 'BCC' })).toBe('BCC');
  });

  it('labels a dot with its ID, and cuts a long institution name short', () => {
    expect(nodeLabel({ id: 'DL-RA1-001' })).toBe('DL-RA1-001');
    expect(nodeLabel({ id: 'BCC / relevant public institutions to confirm' })).toBe('BCC / relevant public i…');
  });

  it('cuts a long text to a length, and leaves a short one alone', () => {
    expect(shorten('Agricultural Finance', 20)).toBe('Agricultural Finance');
    expect(shorten('Agricultural Finance', 12)).toBe('Agricultura…');
  });
});
