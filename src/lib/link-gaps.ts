// Gaps on the Connections graph (decision 213): what is not connected. Facts about links, worked
// out in one place. The graph never passes or fails anything: the data quality gate still decides.
// Where the gate has a rule for the same fact, the gap names that rule so the page can point to it.
import type { Graph, GraphNode, NodeKind } from './link-graph';

export const GAP_KINDS = ['no_evidence', 'complete_no_evidence', 'no_owner', 'reform_only', 'unlinked'] as const;
export type GapKind = (typeof GAP_KINDS)[number];

/** The gate rules that check the same facts (rules/dq_rules.v1.json). The rules decide; a gap only points. */
export const GAP_RULE_IDS = { completeNoEvidence: 'B09', evidenceUnlinked: 'B16' } as const;

/** The gate rule for this gap on this kind of record, if there is one. B16 is about evidence only. */
export function gapRule(gap: GapKind, kind: NodeKind): string | null {
  if (gap === 'complete_no_evidence') return GAP_RULE_IDS.completeNoEvidence;
  if (gap === 'unlinked' && kind === 'evidence') return GAP_RULE_IDS.evidenceUnlinked;
  return null;
}

export function isGapKind(value: unknown): value is GapKind {
  return typeof value === 'string' && (GAP_KINDS as readonly string[]).includes(value);
}

const NEEDS_EVIDENCE = new Set(['deliverable', 'activity', 'milestone']);
const NEEDS_OWNER = new Set(['workstream', 'deliverable', 'activity', 'milestone']);
/** Work that is over: nobody will add evidence or an owner to it now. */
const OVER = new Set(['cancelled', 'closed']);

/** The gaps of every record that has one, by the record's key. Give it the whole graph, before any filter. */
export function gapsFor(graph: Graph): Map<string, GapKind[]> {
  const supported = new Set(graph.links.filter((l) => l.kind === 'supports').map((l) => l.to));
  const gaps = new Map<string, GapKind[]>();
  for (const node of graph.nodes) {
    const found = gapsOf(node, supported.has(node.key));
    if (found.length > 0) gaps.set(node.key, found);
  }
  return gaps;
}

function gapsOf(node: GraphNode, hasEvidence: boolean): GapKind[] {
  if (node.status !== null && OVER.has(node.status)) return [];
  const found: GapKind[] = [];
  if (NEEDS_EVIDENCE.has(node.kind) && !hasEvidence) found.push(node.status === 'complete' ? 'complete_no_evidence' : 'no_evidence');
  if (NEEDS_OWNER.has(node.kind) && !node.owner) found.push('no_owner');
  if (node.kind === 'risk' || node.kind === 'decision') {
    if (node.linkCount === 0) found.push('unlinked');
    else if (node.beyondReform === 0) found.push('reform_only');
  }
  if (node.kind === 'evidence' && node.linkCount === 0) found.push('unlinked');
  return found;
}

/** How many records have each gap. */
export function gapCounts(gaps: Map<string, GapKind[]>): Record<GapKind, number> {
  const counts = Object.fromEntries(GAP_KINDS.map((k) => [k, 0])) as Record<GapKind, number>;
  for (const found of gaps.values()) for (const kind of found) counts[kind] += 1;
  return counts;
}

export type GapFixPermissions = {
  /** May send updates on delivery items (workstream, deliverable, activity, milestone). */
  sends: boolean;
  /** May edit risks and decisions on screen. */
  records: boolean;
  /** May validate or review evidence files. */
  validates: boolean;
};

export type GapFixAction = {
  href: string;
  labelKey:
    | 'connections.fix_attach_evidence'
    | 'connections.fix_assign_owner'
    | 'connections.fix_link_record'
    | 'connections.fix_open_evidence';
};

/**
 * Direct governed repair link for a Connections gap (decision 228). Returns null when the
 * signed-in user does not have edit rights for that record kind.
 */
export function gapFixAction(
  gap: GapKind,
  node: Pick<GraphNode, 'kind' | 'id'>,
  perms: GapFixPermissions,
): GapFixAction | null {
  const id = encodeURIComponent(node.id);
  if ((gap === 'no_evidence' || gap === 'complete_no_evidence') && NEEDS_EVIDENCE.has(node.kind)) {
    if (!perms.sends) return null;
    return { href: `/items/${node.kind}/${id}#evidence-uploads`, labelKey: 'connections.fix_attach_evidence' };
  }
  if (gap === 'no_owner' && NEEDS_OWNER.has(node.kind)) {
    if (!perms.sends) return null;
    return { href: `/items/${node.kind}/${id}?focus=owner#update-card`, labelKey: 'connections.fix_assign_owner' };
  }
  if ((gap === 'reform_only' || gap === 'unlinked') && (node.kind === 'risk' || node.kind === 'decision')) {
    if (!perms.records) return null;
    return { href: `/records/${node.kind}/${id}`, labelKey: 'connections.fix_link_record' };
  }
  if (gap === 'unlinked' && node.kind === 'evidence') {
    if (!perms.validates) return null;
    return { href: `/evidence/${id}/view`, labelKey: 'connections.fix_open_evidence' };
  }
  return null;
}
